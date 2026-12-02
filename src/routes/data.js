const router = require("express").Router();
const db = require("../db");
const { auth, allowRoles } = require("../middleware/auth");

router.use(auth);
function getAccessFilter(user, alias = "u") {
  if (user.role === "admin") {
    return { condition: "1=1", values: [] };
  }

  if (user.role === "manager") {
    return {
      condition: "b.manager_id = ?",
      values: [user.id]
    };
  }

  return {
    condition: `${alias}.resident_id = ?`,
    values: [user.id]
  };
}

// Dashboard summary and recent readings
router.get("/dashboard", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);

    const [totals] = await db.query(`
      SELECT m.utility_type, COALESCE(SUM(r.reading_value),0) AS total
      FROM meters m
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      LEFT JOIN readings r ON r.meter_id=m.id
      WHERE ${filter.condition}
      GROUP BY m.utility_type
    `, filter.values);

    const [recent] = await db.query(`
      SELECT r.id,r.reading_value,r.reading_date,m.utility_type,m.meter_code,
             u.unit_name,b.name AS building_name
      FROM readings r
      JOIN meters m ON r.meter_id=m.id
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      WHERE ${filter.condition}
      ORDER BY r.reading_date DESC,r.id DESC LIMIT 10
    `, filter.values);

    const [alerts] = await db.query(`
      SELECT COUNT(*) AS count
      FROM alerts a
      JOIN meters m ON a.meter_id=m.id
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      WHERE a.status='open' AND ${filter.condition}
    `, filter.values);

    res.json({ totals, recent, openAlerts: alerts[0].count });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load dashboard" });
  }
});

// Dropdown data for reading form
router.get("/meters", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);

    const [rows] = await db.query(`
      SELECT m.id,m.meter_code,m.utility_type,
             u.unit_name,b.name AS building_name
      FROM meters m
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      WHERE ${filter.condition}
      ORDER BY b.name,u.unit_name
    `, filter.values);

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load meters" });
  }
});

// Add a reading; readings are cumulative meter values
router.post("/readings", allowRoles("manager","admin"), async (req, res) => {
  const connection = await db.getConnection();
  try {
    const { meter_id, reading_value, reading_date } = req.body;
    if (!meter_id || reading_value === undefined || !reading_date)
      return res.status(400).json({ message: "Meter, value and date are required" });

    const value = Number(reading_value);
    if (!Number.isFinite(value) || value < 0)
      return res.status(400).json({ message: "Reading must be a non-negative number" });

    await connection.beginTransaction();
    const [previous] = await connection.query(
      "SELECT reading_value FROM readings WHERE meter_id=? ORDER BY reading_date DESC,id DESC LIMIT 1",
      [meter_id]
    );
    if (previous.length && value < Number(previous[0].reading_value)) {
      await connection.rollback();
      return res.status(400).json({ message: "New cumulative reading cannot be lower than previous reading" });
    }

    const [insert] = await connection.query(
      "INSERT INTO readings(meter_id,reading_value,reading_date,recorded_by) VALUES(?,?,?,?)",
      [meter_id, value, reading_date, req.user.id]
    );

    const [limits] = await connection.query("SELECT * FROM thresholds WHERE meter_id=?", [meter_id]);
    if (limits.length && value - (previous.length ? Number(previous[0].reading_value) : 0) > Number(limits[0].limit_value)) {
      await connection.query(
        "INSERT INTO alerts(meter_id,reading_id,message) VALUES(?,?,?)",
        [meter_id, insert.insertId, `Usage exceeded configured ${limits[0].period_type} threshold`]
      );
    }
    await connection.commit();
    res.status(201).json({ message: "Reading saved" });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ message: "Could not save reading" });
  } finally {
    connection.release();
  }
});

// CSV import: CSV columns meter_id,reading_value,reading_date
router.post("/readings/import", allowRoles("manager","admin"), async (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows) || !rows.length) return res.status(400).json({ message: "CSV rows are required" });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    for (const row of rows) {
      const meterId = Number(row.meter_id);
      const value = Number(row.reading_value);
      if (!meterId || !Number.isFinite(value) || value < 0 || !row.reading_date)
        throw new Error("Invalid CSV row");
      await connection.query(
        "INSERT INTO readings(meter_id,reading_value,reading_date,recorded_by) VALUES(?,?,?,?)",
        [meterId, value, row.reading_date, req.user.id]
      );
    }
    await connection.commit();
    res.json({ message: `${rows.length} readings imported` });
  } catch (err) {
    await connection.rollback();
    res.status(400).json({ message: err.message || "Import failed" });
  } finally {
    connection.release();
  }
});

// Usage trend grouped by date
router.get("/usage", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);
    const period = ["day","week","month"].includes(req.query.period)
      ? req.query.period : "day";

    const group = period === "month"
      ? "%Y-%m"
      : period === "week" ? "%x-W%v" : "%Y-%m-%d";

    const [rows] = await db.query(`
      SELECT DATE_FORMAT(r.reading_date, ?) AS label,
             m.utility_type,
             SUM(r.reading_value) AS total
      FROM readings r
      JOIN meters m ON r.meter_id=m.id
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      WHERE ${filter.condition}
      GROUP BY label,m.utility_type
      ORDER BY MIN(r.reading_date)
    `, [group, ...filter.values]);

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load usage data" });
  }
});

// Configure a meter threshold
router.post("/thresholds", allowRoles("manager","admin"), async (req, res) => {
  const { meter_id, limit_value, period_type = "daily" } = req.body;
  if (!meter_id || Number(limit_value) <= 0 || !["daily","weekly","monthly"].includes(period_type))
    return res.status(400).json({ message: "Valid meter, positive limit and period are required" });
  try {
    await db.query(
      `INSERT INTO thresholds(meter_id,limit_value,period_type) VALUES(?,?,?)
       ON DUPLICATE KEY UPDATE limit_value=VALUES(limit_value),period_type=VALUES(period_type)`,
      [meter_id, Number(limit_value), period_type]
    );
    res.json({ message: "Threshold saved" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not save threshold" });
  }
});
router.get("/alerts", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);

    const [rows] = await db.query(`
      SELECT a.*,m.meter_code,m.utility_type
      FROM alerts a
      JOIN meters m ON a.meter_id=m.id
      JOIN units u ON m.unit_id=u.id
      JOIN buildings b ON u.building_id=b.id
      WHERE ${filter.condition}
      ORDER BY a.created_at DESC
      LIMIT 100
    `, filter.values);

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load alerts" });
  }
});

// Building and unit setup
router.post("/buildings", allowRoles("admin"), async (req, res) => {
  const { name, address } = req.body;
  if (!name) return res.status(400).json({ message: "Building name is required" });
  const [result] = await db.query("INSERT INTO buildings(name,address) VALUES(?,?)", [name,address || null]);
  res.status(201).json({ id: result.insertId, message: "Building created" });
});

router.post("/units", allowRoles("admin"), async (req, res) => {
  const { building_id, unit_name, floor_name } = req.body;
  if (!building_id || !unit_name) return res.status(400).json({ message: "Building and unit name are required" });
  const [result] = await db.query("INSERT INTO units(building_id,unit_name,floor_name) VALUES(?,?,?)", [building_id,unit_name,floor_name || null]);
  res.status(201).json({ id: result.insertId, message: "Unit created" });
});

router.post("/meters", allowRoles("admin"), async (req, res) => {
  const { unit_id, utility_type, meter_code } = req.body;
  if (!unit_id || !meter_code || !["electricity","water"].includes(utility_type))
    return res.status(400).json({ message: "Unit, meter code and utility type are required" });
  const [result] = await db.query("INSERT INTO meters(unit_id,utility_type,meter_code) VALUES(?,?,?)", [unit_id,utility_type,meter_code]);
  res.status(201).json({ id: result.insertId, message: "Meter created" });
});

// Saving target
router.post("/targets", allowRoles("manager","admin"), async (req, res) => {
  const { building_id, utility_type, target_value, period_type="monthly", start_date, end_date } = req.body;
  if (!building_id || !["electricity","water"].includes(utility_type) || Number(target_value) <= 0 || !start_date || !end_date)
    return res.status(400).json({ message: "Complete valid target details are required" });
  await db.query(
    "INSERT INTO targets(building_id,utility_type,target_value,period_type,start_date,end_date,created_by) VALUES(?,?,?,?,?,?,?)",
    [building_id,utility_type,Number(target_value),period_type,start_date,end_date,req.user.id]
  );
  res.status(201).json({ message: "Target created" });
});

router.get("/targets", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);

    const [rows] = await db.query(`
      SELECT DISTINCT t.*, b.name AS building_name
      FROM targets t
      JOIN buildings b ON t.building_id = b.id
      LEFT JOIN units u ON u.building_id = b.id
      WHERE ${filter.condition}
      ORDER BY t.id DESC
    `, filter.values);

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load targets" });
  }
});

// Report data (CSV export can be done in browser from readings table)
router.get("/reports/readings", async (req, res) => {
  try {
    const filter = getAccessFilter(req.user);

    const [rows] = await db.query(`
      SELECT r.id, r.reading_value, r.reading_date,
             m.meter_code, m.utility_type,
             u.unit_name, b.name AS building_name
      FROM readings r
      JOIN meters m ON r.meter_id = m.id
      JOIN units u ON m.unit_id = u.id
      JOIN buildings b ON u.building_id = b.id
      WHERE ${filter.condition}
      ORDER BY r.reading_date DESC, r.id DESC
    `, filter.values);

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load reports" });
  }
});

module.exports = router;
