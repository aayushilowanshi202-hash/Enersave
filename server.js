require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const pool = require("./src/db");
const authRoutes = require("./src/routes/auth");
const dataRoutes = require("./src/routes/data");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => res.json({ status: "ok", app: "Enersave" }));
app.use("/api/auth", authRoutes);
app.use("/api", dataRoutes);

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Enersave running at http://localhost:${PORT}`));
