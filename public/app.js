let token = localStorage.getItem("enersave_token");
let currentUser = JSON.parse(localStorage.getItem("enersave_user") || "null");
let registerMode = false;
let chart;

const $ = (id) => document.getElementById(id);
const authScreen = $("authScreen"), app = $("app");

function notify(message) {
  const el = $("toast"); el.textContent = message; el.style.display = "block";
  setTimeout(() => el.style.display = "none", 2800);
}
async function api(url, options = {}) {
  const response = await fetch("/api" + url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Something went wrong");
  return data;
}
function setMode(mode) {
  registerMode = mode;
  $("loginTab").classList.toggle("active", !mode);
  $("registerTab").classList.toggle("active", mode);
  $("nameField").classList.toggle("hidden", !mode);
  $("authSubmit").textContent = mode ? "Create account" : "Login";
  $("authMessage").textContent = "";
}
$("loginTab").onclick = () => setMode(false);
$("registerTab").onclick = () => setMode(true);

$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const payload = { email: $("email").value.trim(), password: $("password").value };
    if (registerMode) payload.name = $("name").value.trim();
    const result = await api("/auth/" + (registerMode ? "register" : "login"), { method: "POST", body: JSON.stringify(payload) });
    if (registerMode) {
      $("authMessage").textContent = result.message;
      setMode(false);
      return;
    }
    token = result.token; currentUser = result.user;
    localStorage.setItem("enersave_token", token);
    localStorage.setItem("enersave_user", JSON.stringify(currentUser));
    showApp();
  } catch (err) { $("authMessage").textContent = err.message; }
};

function showApp() {
  authScreen.classList.add("hidden"); app.classList.remove("hidden");
  $("userInfo").innerHTML = `<strong>${escapeHtml(currentUser.name)}</strong><br><small>${escapeHtml(currentUser.role)}</small>`;
  const canManage = ["manager","admin"].includes(currentUser.role);
  $("readingForm").classList.toggle("hidden", !canManage);
  $("targetForm").classList.toggle("hidden", !canManage);
  loadDashboard(); loadMeters(); loadAlerts(); loadTargets(); loadReports();
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function navigate(page) {
  document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
  $(page + "Page").classList.remove("hidden");
  document.querySelectorAll(".nav").forEach(n => n.classList.toggle("active", n.dataset.page === page));
  $("pageTitle").textContent = ({dashboard:"Dashboard",readings:"Add Reading",alerts:"Alerts",targets:"Saving Targets",reports:"Reports"})[page];
  if (page === "dashboard") loadDashboard();
  if (page === "alerts") loadAlerts();
  if (page === "targets") loadTargets();
  if (page === "reports") loadReports();
}
document.querySelectorAll(".nav").forEach(n => n.onclick = () => navigate(n.dataset.page));
$("logout").onclick = () => {
  localStorage.removeItem("enersave_token"); localStorage.removeItem("enersave_user");
  token = null; currentUser = null; app.classList.add("hidden"); authScreen.classList.remove("hidden");
};
function renderTable(target, rows, columns) {
  $(target).innerHTML = rows.length ? rows.map(row => `<tr>${columns.map(c => `<td>${escapeHtml(c(row))}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${columns.length}">No records yet</td></tr>`;
}
async function loadDashboard() {
  try {
    const data = await api("/dashboard");
    const electricity = data.totals.find(x => x.utility_type === "electricity");
    const water = data.totals.find(x => x.utility_type === "water");
    $("electricTotal").textContent = Number(electricity?.total || 0).toLocaleString();
    $("waterTotal").textContent = Number(water?.total || 0).toLocaleString();
    $("alertTotal").textContent = data.openAlerts;
    renderTable("recentRows", data.recent, [
      r=>r.reading_date, r=>`${r.building_name} / ${r.unit_name}`, r=>r.meter_code, r=>r.utility_type, r=>r.reading_value
    ]);
    await loadChart();
  } catch (err) { notify(err.message); }
}
async function loadChart() {
  const rows = await api("/usage?period=" + $("period").value);
  const labels = [...new Set(rows.map(r => r.label))];
  const electricity = labels.map(label => Number(rows.find(r => r.label === label && r.utility_type === "electricity")?.total || 0));
  const water = labels.map(label => Number(rows.find(r => r.label === label && r.utility_type === "water")?.total || 0));
  if (chart) chart.destroy();
  chart = new Chart($("usageChart"), {
    type: "bar",
    data: { labels, datasets: [
      { label: "Electricity", data: electricity, backgroundColor: "#ff7a18", borderRadius: 5 },
      { label: "Water", data: water, backgroundColor: "#55a9d8", borderRadius: 5 }
    ]},
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: "#e8d9cc" } } },
      scales: { x: { ticks: { color: "#bba99a" }, grid: { color: "#38291f" } }, y: { beginAtZero: true, ticks: { color: "#bba99a" }, grid: { color: "#38291f" } } } }
  });
}
$("period").onchange = loadChart;

async function loadMeters() {
  try {
    const meters = await api("/meters");
    $("meterId").innerHTML = meters.map(m => `<option value="${m.id}">${escapeHtml(m.meter_code)} — ${escapeHtml(m.utility_type)} (${escapeHtml(m.building_name)} / ${escapeHtml(m.unit_name)})</option>`).join("");
  } catch (err) { console.error(err); }
}
$("readingDate").value = new Date().toISOString().slice(0,10);
$("readingForm").onsubmit = async e => {
  e.preventDefault();
  try {
    await api("/readings", { method:"POST", body:JSON.stringify({
      meter_id:$("meterId").value, reading_value:$("readingValue").value, reading_date:$("readingDate").value
    })});
    $("readingMessage").textContent = "Reading saved successfully.";
    $("readingForm").reset(); $("readingDate").value = new Date().toISOString().slice(0,10);
    loadDashboard(); notify("Reading saved");
  } catch(err) { $("readingMessage").textContent = err.message; }
};
async function loadAlerts() {
  try {
    const rows = await api("/alerts");
    $("alertsList").innerHTML = rows.length ? rows.map(a => `<div class="list-item"><div><strong>${escapeHtml(a.meter_code)}</strong><br><span class="muted">${escapeHtml(a.message)} · ${escapeHtml(a.created_at)}</span></div><span class="tag ${a.status}">${escapeHtml(a.status)}</span>${a.status === "open" && ["manager","admin"].includes(currentUser.role) ? `<button class="primary" onclick="resolveAlert(${a.id})">Resolve</button>` : ""}</div>`).join("") : "<p class='muted'>No alerts yet.</p>";
  } catch(err) { notify(err.message); }
}
async function resolveAlert(id) { try { await api(`/alerts/${id}/resolve`,{method:"PATCH"}); loadAlerts(); loadDashboard(); } catch(e){notify(e.message);} }
$("targetForm").onsubmit = async e => {
  e.preventDefault();
  try {
    await api("/targets",{method:"POST",body:JSON.stringify({
      building_id:$("targetBuilding").value,utility_type:$("targetUtility").value,target_value:$("targetValue").value,
      period_type:$("targetPeriod").value,start_date:$("targetStart").value,end_date:$("targetEnd").value
    })});
    $("targetMessage").textContent = "Target saved."; e.target.reset(); loadTargets();
  } catch(err) { $("targetMessage").textContent = err.message; }
};
async function loadTargets() {
  try {
    const rows = await api("/targets");
    $("targetsList").innerHTML = rows.length ? rows.map(t => `<div class="list-item"><div><strong>${escapeHtml(t.building_name)} · ${escapeHtml(t.utility_type)}</strong><br><span class="muted">${escapeHtml(t.period_type)} · ${escapeHtml(t.start_date)} to ${escapeHtml(t.end_date)}</span></div><span class="tag">${escapeHtml(t.target_value)}</span></div>`).join("") : "<p class='muted'>No targets created yet.</p>";
  } catch(err) { console.error(err); }
}
let reportCache = [];
async function loadReports() {
  try {
    reportCache = await api("/reports/readings");
    renderTable("reportRows",reportCache,[r=>r.reading_date,r=>r.building,r=>r.unit_name,r=>r.meter_code,r=>r.utility_type,r=>r.reading_value]);
  } catch(err) { console.error(err); }
}
$("exportCsv").onclick = () => {
  const header = ["reading_date","building","unit_name","meter_code","utility_type","reading_value"];
  const csv = [header.join(","),...reportCache.map(r=>header.map(k=>`"${String(r[k] ?? "").replace(/"/g,'""')}"`).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
  const a = document.createElement("a"); a.href=url; a.download="enersave-report.csv"; a.click(); URL.revokeObjectURL(url);
};

if (token && currentUser) showApp();
