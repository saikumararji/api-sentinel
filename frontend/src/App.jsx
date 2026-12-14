
import { useEffect, useState } from "react";
import axios from "axios";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";
import {
  Activity, AlertTriangle, CheckCircle2, Clock3, Plus, Play,
  Pause, LogOut, RefreshCw, Trash2, X, Server, ShieldCheck,
  Pencil, History, RotateCcw
} from "lucide-react";
import "./App.css";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("api_sentinel_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const emptyForm = {
  name: "", url: "", method: "GET", intervalMinutes: 1,
  timeoutMs: 10000, expectedStatus: 200, body: ""
};

function App() {
  const [token, setToken] = useState(localStorage.getItem("api_sentinel_token"));
  const [authMode, setAuthMode] = useState("login");
  const [auth, setAuth] = useState({ name: "", email: "", password: "" });
  const [user, setUser] = useState(null);
  const [endpoints, setEndpoints] = useState([]);
  const [dashboard, setDashboard] = useState({});
  const [incidents, setIncidents] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [testResult, setTestResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyEndpoint, setHistoryEndpoint] = useState(null);
  const [historyFilter, setHistoryFilter] = useState("all");

  const notifyError = (err) => {
    setError(err.response?.data?.message || err.response?.data?.error || err.message || "Something went wrong");
    setMessage("");
  };

  const loadDashboard = async () => {
    try {
      const [endpointRes, dashboardRes, incidentRes] = await Promise.all([
        api.get("/endpoints"),
        api.get("/dashboard"),
        api.get("/incidents"),
      ]);

      const endpointData = endpointRes.data;
      setEndpoints(Array.isArray(endpointData) ? endpointData : endpointData.endpoints || []);
      setDashboard(dashboardRes.data.dashboard || dashboardRes.data);

      const incidentData = incidentRes.data;
      setIncidents(Array.isArray(incidentData) ? incidentData : incidentData.incidents || []);
      setError("");
    } catch (err) {
      notifyError(err);
    }
  };

  useEffect(() => {
    if (!token) return;

    const initialize = async () => {
      try {
        const response = await api.get("/auth/me");
        setUser(response.data.user || response.data);
        await loadDashboard();
      } catch {
        localStorage.removeItem("api_sentinel_token");
        setToken(null);
        setUser(null);
      }
    };

    initialize();
  }, [token]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const path = authMode === "login" ? "/auth/login" : "/auth/register";
      const payload = authMode === "login"
        ? { email: auth.email, password: auth.password }
        : auth;

      const response = await api.post(path, payload);
      const newToken = response.data.token;
      if (!newToken) throw new Error("No authentication token returned.");

      localStorage.setItem("api_sentinel_token", newToken);
      setToken(newToken);
      setUser(response.data.user || null);
      setMessage("Welcome to API Sentinel.");
    } catch (err) {
      notifyError(err);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem("api_sentinel_token");
    setToken(null);
    setUser(null);
    setEndpoints([]);
    setIncidents([]);
    setDashboard({});
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEditForm = (endpoint) => {
    setEditingId(endpoint._id);
    setForm({
      name: endpoint.name || "",
      url: endpoint.url || "",
      method: endpoint.method || "GET",
      intervalMinutes: endpoint.interval || 1,
      timeoutMs: endpoint.timeout || 10000,
      expectedStatus: endpoint.expectedStatus || 200,
      body: endpoint.body ? JSON.stringify(endpoint.body, null, 2) : ""
    });
    setShowForm(true);
  };

  const saveEndpoint = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const payload = {
        name: form.name,
        url: form.url,
        method: form.method,
        interval: Number(form.intervalMinutes),
        timeout: Number(form.timeoutMs),
        expectedStatus: Number(form.expectedStatus),
        body: form.method === "POST" && form.body.trim()
          ? JSON.parse(form.body)
          : null
      };

      if (editingId) {
        await api.put(`/endpoints/${editingId}`, payload);
        setMessage("Endpoint updated successfully.");
      } else {
        await api.post("/endpoints", payload);
        setMessage("Endpoint added successfully.");
      }

      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      await loadDashboard();
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError("POST body must contain valid JSON.");
      } else {
        notifyError(err);
      }
    } finally {
      setLoading(false);
    }
  };

  const runTest = async (endpointId) => {
    setLoading(true);
    setError("");
    setTestResult(null);

    try {
      const response = await api.post(`/endpoints/${endpointId}/test`);
      setTestResult(response.data.result || response.data);
      setMessage("Manual API test completed.");
      await loadDashboard();
    } catch (err) {
      setTestResult(err.response?.data || { error: err.message });
      notifyError(err);
    } finally {
      setLoading(false);
    }
  };

  const toggleEndpoint = async (endpoint) => {
    setLoading(true);
    try {
      const action = endpoint.paused ? "resume" : "pause";
      await api.patch(`/endpoints/${endpoint._id}/${action}`);
      setMessage(`Monitoring ${action}d.`);
      await loadDashboard();
    } catch (err) {
      notifyError(err);
    } finally {
      setLoading(false);
    }
  };

  const deleteEndpoint = async (id) => {
    if (!window.confirm("Delete this endpoint, its check history and incidents?")) return;

    try {
      await api.delete(`/endpoints/${id}`);
      setMessage("Endpoint deleted.");
      await loadDashboard();
    } catch (err) {
      notifyError(err);
    }
  };

  const openHistory = async (endpoint) => {
    setHistoryEndpoint(endpoint);
    setHistory([]);
    setHistoryFilter("all");

    try {
      const response = await api.get(`/endpoints/${endpoint._id}/history`);
      setHistory(Array.isArray(response.data) ? response.data : response.data.checks || []);
    } catch (err) {
      notifyError(err);
    }
  };

  const changeHistoryFilter = async (filter) => {
    setHistoryFilter(filter);
    if (!historyEndpoint) return;

    try {
      const params = filter === "all" ? {} : { status: filter };
      const response = await api.get(`/endpoints/${historyEndpoint._id}/history`, { params });
      setHistory(Array.isArray(response.data) ? response.data : response.data.checks || []);
    } catch (err) {
      notifyError(err);
    }
  };

  const statValue = (keys, fallback = 0) => {
    for (const key of keys) {
      if (dashboard[key] !== undefined && dashboard[key] !== null) return dashboard[key];
    }
    return fallback;
  };

  if (!token) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="brand-mark"><Activity size={25} /></div>
          <p className="eyebrow">API MONITORING PLATFORM</p>
          <h1>API Sentinel</h1>
          <p className="muted">Know when your APIs fail. Before your users do.</p>

          <div className="auth-tabs">
            <button className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Login</button>
            <button className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")}>Create account</button>
          </div>

          <form onSubmit={handleAuth}>
            {authMode === "register" && (
              <label>Full name
                <input required value={auth.name} onChange={(e) => setAuth({ ...auth, name: e.target.value })} />
              </label>
            )}
            <label>Email address
              <input required type="email" value={auth.email} onChange={(e) => setAuth({ ...auth, email: e.target.value })} />
            </label>
            <label>Password
              <input required type="password" minLength="6" value={auth.password} onChange={(e) => setAuth({ ...auth, password: e.target.value })} />
            </label>
            {error && <p className="alert error">{error}</p>}
            <button className="primary-btn full" disabled={loading}>
              {loading ? "Please wait..." : authMode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
          <p className="auth-foot">Secure API monitoring · Scheduled checks</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand">
          <div className="brand-mark small"><Activity size={20} /></div>
          <span>API Sentinel</span>
        </div>
        <div className="side-label">WORKSPACE</div>
        <div className="side-link selected"><Activity size={17} /> Overview</div>
        <div className="side-link"><Server size={17} /> Monitored APIs</div>
        <div className="side-link"><AlertTriangle size={17} /> Incidents</div>
        <div className="sidebar-bottom">
          <div className="user-chip">
            <div className="avatar">{(user?.name || user?.email || "U").charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <strong>{user?.name || "User"}</strong>
              <span>{user?.email || "API Sentinel account"}</span>
            </div>
          </div>
          <button className="logout-btn" onClick={logout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">MONITORING CENTER</p>
            <h1>Overview</h1>
            <p className="muted">Monitor endpoint health and detect failures.</p>
          </div>
          <div className="top-actions">
            <button className="secondary-btn" onClick={loadDashboard}><RefreshCw size={16} /> Refresh</button>
            <button className="primary-btn" onClick={openAddForm}><Plus size={17} /> Add endpoint</button>
          </div>
        </header>

        {message && <div className="alert success"><CheckCircle2 size={16} />{message}<button onClick={() => setMessage("")}><X size={15} /></button></div>}
        {error && <div className="alert error">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}

        <section className="stats-grid">
          <StatCard icon={<Server />} label="Total endpoints" value={statValue(["totalEndpoints", "total"], endpoints.length)} />
          <StatCard icon={<CheckCircle2 />} label="Operational" value={statValue(["operational", "up", "upEndpoints"])} tone="green" />
          <StatCard icon={<AlertTriangle />} label="Down endpoints" value={statValue(["down", "downEndpoints"])} tone="red" />
          <StatCard icon={<Clock3 />} label="Open incidents" value={statValue(["openIncidents"], incidents.filter((i) => i.status === "open").length)} />
        </section>


        {Array.isArray(dashboard.recentChecks) && dashboard.recentChecks.length > 0 && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>API Response Time</h2>
                <p className="muted">Recent scheduled check performance.</p>
              </div>
            </div>

            <div style={{ width: "100%", height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={dashboard.recentChecks.slice().reverse().map((check) => ({
                    time: new Date(check.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit"
                    }),
                    responseTime: check.responseTime ?? 0
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="responseTime"
                    stroke="#6366f1"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}


        <section className="panel">
          <div className="panel-heading">
            <div><h2>Monitored endpoints</h2><p className="muted">Manage your registered APIs and their latest status.</p></div>
            <span className="count-pill">{endpoints.length} endpoints</span>
          </div>

          {endpoints.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><ShieldCheck size={28} /></div>
              <h3>No endpoints yet</h3>
              <p>Add an API endpoint to start monitoring its availability.</p>
              <button className="primary-btn" onClick={openAddForm}><Plus size={16} /> Add your first endpoint</button>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>ENDPOINT</th><th>METHOD</th><th>STATUS</th><th>INTERVAL</th><th>ACTIONS</th></tr></thead>
                <tbody>
                  {endpoints.map((endpoint) => (
                    <tr key={endpoint._id}>
                      <td><strong>{endpoint.name}</strong><span className="url-text">{endpoint.url}</span></td>
                      <td><span className="method-pill">{endpoint.method || "GET"}</span></td>
                      <td>
                        <span className={`status-pill ${endpoint.paused ? "paused" : endpoint.lastStatus === "DOWN" ? "down" : "up"}`}>
                          <span className="status-dot" />
                          {endpoint.paused ? "Paused" : (endpoint.status || endpoint.lastStatus || "Monitoring")}
                        </span>
                      </td>
                      <td>{endpoint.interval || 1} min</td>
                      <td>
                        <div className="action-buttons">
                          <button title="Run manual test" onClick={() => runTest(endpoint._id)}><Play size={15} /></button>
                          <button title="View check history" onClick={() => openHistory(endpoint)}><History size={15} /></button>
                          <button title="Edit endpoint" onClick={() => openEditForm(endpoint)}><Pencil size={15} /></button>
                          <button title={endpoint.paused ? "Resume" : "Pause"} onClick={() => toggleEndpoint(endpoint)}>{endpoint.paused ? <Play size={15} /> : <Pause size={15} />}</button>
                          <button title="Delete endpoint" className="danger-icon" onClick={() => deleteEndpoint(endpoint._id)}><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel incidents-panel">
          <div className="panel-heading">
            <div><h2>Recent incidents</h2><p className="muted">Incidents resolve automatically after a successful scheduled check.</p></div>
            <span className="count-pill">{incidents.length} incidents</span>
          </div>
          {incidents.length === 0 ? (
            <div className="simple-empty"><CheckCircle2 size={18} /> No incidents recorded.</div>
          ) : incidents.slice(0, 10).map((incident) => (
            <div className="incident-row" key={incident._id}>
              <AlertTriangle size={18} />
              <div>
                <strong>{incident.endpoint?.name || incident.reason || "Endpoint failure detected"}</strong>
                <span>{incident.reason || "Three consecutive scheduled checks failed"}</span>
                <span>{incident.startedAt ? new Date(incident.startedAt).toLocaleString() : ""}</span>
              </div>
              <span className={`incident-state ${incident.status === "resolved" ? "resolved" : ""}`}>
                {incident.status === "resolved" ? "Resolved" : "Open"}
              </span>
            </div>
          ))}
        </section>

        <footer className="footer"><span>API Sentinel</span><span>API health monitoring dashboard</span></footer>
      </main>

      {showForm && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading">
              <div><p className="eyebrow">{editingId ? "EDIT MONITOR" : "NEW MONITOR"}</p><h2>{editingId ? "Edit API endpoint" : "Add API endpoint"}</h2></div>
              <button className="close-btn" onClick={() => setShowForm(false)}><X /></button>
            </div>
            <form onSubmit={saveEndpoint}>
              <label>Endpoint name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>API URL<input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></label>
              <div className="form-row">
                <label>HTTP method<select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}><option>GET</option><option>POST</option></select></label>
                <label>Check interval<select value={form.intervalMinutes} onChange={(e) => setForm({ ...form, intervalMinutes: e.target.value })}><option value="1">1 minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option></select></label>
              </div>
              <div className="form-row">
                <label>Timeout (ms)<input type="number" min="1000" max="60000" value={form.timeoutMs} onChange={(e) => setForm({ ...form, timeoutMs: e.target.value })} /></label>
                <label>Expected status<input type="number" min="100" max="599" value={form.expectedStatus} onChange={(e) => setForm({ ...form, expectedStatus: e.target.value })} /></label>
              </div>
              {form.method === "POST" && <label>JSON request body<textarea rows="4" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={'{\n  "sample": true\n}'} /></label>}
              <div className="modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="primary-btn" disabled={loading}>{loading ? "Saving..." : editingId ? "Update endpoint" : "Save endpoint"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyEndpoint && (
        <div className="modal-backdrop" onClick={() => setHistoryEndpoint(null)}>
          <div className="modal history-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading">
              <div><p className="eyebrow">MONITORING RECORDS</p><h2>Check history</h2><p className="muted">{historyEndpoint.name}</p></div>
              <button className="close-btn" onClick={() => setHistoryEndpoint(null)}><X /></button>
            </div>
            <div className="history-filters">
              <button className={historyFilter === "all" ? "active" : ""} onClick={() => changeHistoryFilter("all")}>All</button>
              <button className={historyFilter === "success" ? "active" : ""} onClick={() => changeHistoryFilter("success")}>Successful</button>
              <button className={historyFilter === "failed" ? "active" : ""} onClick={() => changeHistoryFilter("failed")}>Failed</button>
            </div>
            {history.length === 0 ? <p className="muted">No checks found for this filter.</p> : (
              <div className="history-list">
                {history.map((item) => (
                  <div className="history-item" key={item._id}>
                    <span className={`history-status ${item.success ? "good" : "bad"}`}>{item.success ? "SUCCESS" : "FAILED"}</span>
                    <div>
                      <strong>{item.type || "check"} check · HTTP {item.statusCode || "—"}</strong>
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      {item.error && <span className="history-error">{item.error}</span>}
                    </div>
                    <span>{item.responseTime ?? "—"} ms</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {testResult && (
        <div className="modal-backdrop" onClick={() => setTestResult(null)}>
          <div className="modal result-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading"><div><p className="eyebrow">MANUAL CHECK</p><h2>Test result</h2></div><button className="close-btn" onClick={() => setTestResult(null)}><X /></button></div>
            <pre>{JSON.stringify(testResult, null, 2)}</pre>
            <button className="primary-btn full" onClick={() => setTestResult(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, tone = "" }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div><span>{label}</span><strong>{value}</strong></div>
    </div>
  );
}

export default App;
