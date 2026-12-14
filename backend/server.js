
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const cron = require("node-cron");
const dns = require("dns").promises;
const net = require("net");

const app = express();

app.use(cors());
app.use(express.json({ limit: "100kb" }));

// -------------------- DATABASE MODELS --------------------

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: { type: String, required: true, select: false }
}, { timestamps: true });

const endpointSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  name: { type: String, required: true, trim: true },
  url: { type: String, required: true },
  method: { type: String, enum: ["GET", "POST"], default: "GET" },
  interval: { type: Number, enum: [1, 5, 10], default: 5 },
  timeout: { type: Number, default: 10000, min: 1000, max: 30000 },
  expectedStatus: { type: Number, default: 200 },
  body: { type: mongoose.Schema.Types.Mixed, default: null },
  paused: { type: Boolean, default: false },
  lastCheckedAt: { type: Date, default: null }
}, { timestamps: true });

const checkSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  endpoint: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Endpoint",
    required: true,
    index: true
  },
  type: { type: String, enum: ["manual", "scheduled"], required: true },
  success: { type: Boolean, required: true },
  statusCode: { type: Number, default: null },
  responseTime: { type: Number, default: null },
  responseBody: { type: mongoose.Schema.Types.Mixed, default: null },
  error: { type: String, default: null }
}, { timestamps: true });

const incidentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  endpoint: { type: mongoose.Schema.Types.ObjectId, ref: "Endpoint", required: true },
  status: { type: String, enum: ["open", "resolved"], default: "open" },
  startedAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
  reason: { type: String, default: "Three consecutive scheduled checks failed" }
}, { timestamps: true });

incidentSchema.index(
  { endpoint: 1, status: 1 },
  { partialFilterExpression: { status: "open" } }
);

const User = mongoose.model("User", userSchema);
const Endpoint = mongoose.model("Endpoint", endpointSchema);
const Check = mongoose.model("Check", checkSchema);
const Incident = mongoose.model("Incident", incidentSchema);

// -------------------- AUTHENTICATION --------------------

function authenticate(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.id;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// -------------------- URL SECURITY --------------------

function isPrivateIPv4(ip) {
  const parts = ip.split(".").map(Number);

  if (parts.length !== 4 || parts.some(n => n < 0 || n > 255)) {
    return true;
  }

  const [a, b] = parts;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isPrivateIP(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);

  if (net.isIPv6(ip)) {
    const value = ip.toLowerCase();

    return (
      value === "::1" ||
      value === "::" ||
      value.startsWith("fc") ||
      value.startsWith("fd") ||
      value.startsWith("fe8") ||
      value.startsWith("fe9") ||
      value.startsWith("fea") ||
      value.startsWith("feb") ||
      value.startsWith("::ffff:")
    );
  }

  return true;
}

async function validateTargetUrl(value) {
  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Enter a valid URL");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are allowed");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs containing credentials are not allowed");
  }

  const hostname = parsed.hostname.toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname === "metadata.google.internal"
  ) {
    throw new Error("Local and internal URLs are not allowed");
  }

  if (net.isIP(hostname)) {
    if (isPrivateIP(hostname)) {
      throw new Error("Private IP addresses are not allowed");
    }
    return parsed;
  }

  let addresses;

  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("Unable to resolve the target hostname");
  }

  if (!addresses.length || addresses.some(item => isPrivateIP(item.address))) {
    throw new Error("Private or internal network destinations are not allowed");
  }

  return parsed;
}

// -------------------- API REQUEST EXECUTION --------------------

async function executeCheck(endpoint, type) {
  const started = Date.now();

  const result = {
    user: endpoint.user,
    endpoint: endpoint._id,
    type,
    success: false,
    statusCode: null,
    responseTime: null,
    responseBody: null,
    error: null
  };

  try {
    await validateTargetUrl(endpoint.url);

    const response = await axios({
      url: endpoint.url,
      method: endpoint.method,
      data: endpoint.method === "POST" ? endpoint.body : undefined,
      timeout: endpoint.timeout,
      maxRedirects: 0,
      maxContentLength: 100000,
      maxBodyLength: 100000,
      validateStatus: () => true,
      headers: { "Content-Type": "application/json" }
    });

    result.statusCode = response.status;
    result.responseTime = Date.now() - started;
    result.responseBody =
      typeof response.data === "string"
        ? response.data.slice(0, 5000)
        : JSON.stringify(response.data).slice(0, 5000);

    result.success = response.status === endpoint.expectedStatus;

    if (!result.success) {
      result.error = `Expected HTTP ${endpoint.expectedStatus}, received HTTP ${response.status}`;
    }
  } catch (error) {
    result.responseTime = Date.now() - started;
    result.error = error.code === "ECONNABORTED"
      ? "Request timed out"
      : error.message || "Request failed";
  }

  return Check.create(result);
}

// -------------------- INCIDENT MANAGEMENT --------------------

async function updateIncident(check) {
  if (check.type !== "scheduled") return;

  if (check.success) {
    await Incident.updateMany(
      { endpoint: check.endpoint, status: "open" },
      { $set: { status: "resolved", resolvedAt: new Date() } }
    );
    return;
  }

  const recentChecks = await Check.find({
    endpoint: check.endpoint,
    type: "scheduled"
  })
    .sort({ createdAt: -1 })
    .limit(3)
    .select("success");

  if (
    recentChecks.length === 3 &&
    recentChecks.every(item => !item.success)
  ) {
    const openIncident = await Incident.findOne({
      endpoint: check.endpoint,
      status: "open"
    });

    if (!openIncident) {
      await Incident.create({
        user: check.user,
        endpoint: check.endpoint,
        reason: check.error || "Three consecutive scheduled checks failed"
      });
    }
  }
}

// -------------------- AUTH ROUTES --------------------

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body;


  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email and password are required" });
  }

  if (password.length < 8) {
    return res.status(400).json({ message: "Password must contain at least 8 characters" });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }

  const existing = await User.findOne({ email: normalizedEmail });

  if (existing) {
    return res.status(409).json({ message: "Email already registered" });
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await User.create({
    name,
    email: normalizedEmail,
    password: hashedPassword
  });

  const token = jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );

  res.status(201).json({
    message: "Registration successful",
    token,
    user: { id: user._id, name: user.name, email: user.email }
  });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const user = await User.findOne({
    email: String(email).trim().toLowerCase()
  }).select("+password");

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const token = jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );

  res.json({
    message: "Login successful",
    token,
    user: { id: user._id, name: user.name, email: user.email }
  });
});

app.get("/api/auth/me", authenticate, async (req, res) => {
  const user = await User.findById(req.userId).select("name email");

  if (!user) return res.status(404).json({ message: "User not found" });

  res.json(user);
});

// -------------------- ENDPOINT ROUTES --------------------

app.post("/api/endpoints", authenticate, async (req, res) => {
  const {
    name, url, method, interval, timeout, expectedStatus, body
  } = req.body;

  if (!name || !url) {
    return res.status(400).json({ message: "Endpoint name and URL are required" });
  }

  try {
    await validateTargetUrl(url);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  const endpoint = await Endpoint.create({
    user: req.userId,
    name,
    url,
    method: method || "GET",
    interval: interval || 5,
    timeout: timeout || 10000,
    expectedStatus: expectedStatus || 200,
    body: body || null
  });

  res.status(201).json(endpoint);
});

app.get("/api/endpoints", authenticate, async (req, res) => {
  const endpoints = await Endpoint.find({ user: req.userId })
    .sort({ createdAt: -1 });

  res.json(endpoints);
});

app.get("/api/endpoints/:id", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOne({
    _id: req.params.id,
    user: req.userId
  });

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  res.json(endpoint);
});

app.put("/api/endpoints/:id", authenticate, async (req, res) => {
  const allowed = [
    "name", "url", "method", "interval",
    "timeout", "expectedStatus", "body"
  ];

  const updates = {};

  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  if (updates.url) {
    try {
      await validateTargetUrl(updates.url);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  }

  const endpoint = await Endpoint.findOneAndUpdate(
    { _id: req.params.id, user: req.userId },
    { $set: updates },
    { new: true, runValidators: true }
  );

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  res.json(endpoint);
});

app.delete("/api/endpoints/:id", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOneAndDelete({
    _id: req.params.id,
    user: req.userId
  });

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  await Check.deleteMany({ endpoint: endpoint._id, user: req.userId });
  await Incident.deleteMany({ endpoint: endpoint._id, user: req.userId });

  res.json({ message: "Endpoint deleted successfully" });
});

app.patch("/api/endpoints/:id/pause", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOneAndUpdate(
    { _id: req.params.id, user: req.userId },
    { paused: true },
    { new: true }
  );

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  res.json(endpoint);
});

app.patch("/api/endpoints/:id/resume", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOneAndUpdate(
    { _id: req.params.id, user: req.userId },
    { paused: false, lastCheckedAt: null },
    { new: true }
  );

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  res.json(endpoint);
});

// -------------------- MANUAL CHECK --------------------

app.post("/api/endpoints/:id/test", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOne({
    _id: req.params.id,
    user: req.userId
  });

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  const check = await executeCheck(endpoint, "manual");

  res.status(201).json(check);
});

// -------------------- CHECK HISTORY --------------------

app.get("/api/endpoints/:id/history", authenticate, async (req, res) => {
  const endpoint = await Endpoint.findOne({
    _id: req.params.id,
    user: req.userId
  });

  if (!endpoint) return res.status(404).json({ message: "Endpoint not found" });

  const filter = {
    endpoint: endpoint._id,
    user: req.userId
  };

  if (req.query.status === "success") filter.success = true;
  if (req.query.status === "failed") filter.success = false;
  if (req.query.type === "manual" || req.query.type === "scheduled") {
    filter.type = req.query.type;
  }

  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
  }

  const checks = await Check.find(filter)
    .sort({ createdAt: -1 })
    .limit(200);

  res.json(checks);
});

// -------------------- DASHBOARD --------------------

app.get("/api/dashboard", authenticate, async (req, res) => {
  const endpoints = await Endpoint.find({ user: req.userId });
  const endpointIds = endpoints.map(item => item._id);

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const scheduledChecks = await Check.find({
    user: req.userId,
    endpoint: { $in: endpointIds },
    type: "scheduled",
    createdAt: { $gte: since }
  });

  const successful = scheduledChecks.filter(item => item.success).length;

  const averageResponseTime = scheduledChecks.length
    ? Math.round(
        scheduledChecks.reduce((sum, item) => sum + (item.responseTime || 0), 0)
        / scheduledChecks.length
      )
    : 0;

  const incidents = await Incident.find({ user: req.userId })
    .populate("endpoint", "name url")
    .sort({ startedAt: -1 })
    .limit(10);

  const latestChecks = await Check.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(req.userId), endpoint: { $in: endpointIds }, type: "scheduled" } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$endpoint", latest: { $first: "$$ROOT" } } }
  ]);

  const operational = latestChecks.filter(item => item.latest.success).length;
  const down = latestChecks.filter(item => !item.latest.success).length;

  res.json({
    totalEndpoints: endpoints.length,
    operational,
    down,
    averageResponseTime,
    uptime: scheduledChecks.length
      ? Number((successful / scheduledChecks.length * 100).toFixed(2))
      : 0,
    uptimePeriod: "Last 24 hours",
    recentChecks: scheduledChecks.slice(-20).map(item => ({
      createdAt: item.createdAt,
      responseTime: item.responseTime,
      success: item.success
    })),
    recentIncidents: incidents
  });
});

app.get("/api/incidents", authenticate, async (req, res) => {
  const incidents = await Incident.find({ user: req.userId })
    .populate("endpoint", "name url")
    .sort({ startedAt: -1 });

  res.json(incidents);
});

// -------------------- SCHEDULED MONITORING --------------------

let schedulerStarted = false;

function startScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  cron.schedule("* * * * *", async () => {
    try {
      const now = new Date();

      const endpoints = await Endpoint.find({ paused: false });

      for (const endpoint of endpoints) {
        const due =
          !endpoint.lastCheckedAt ||
          now - endpoint.lastCheckedAt >= endpoint.interval * 60 * 1000;

        if (!due) continue;

        // Save the time before executing to avoid duplicate runs.
        await Endpoint.updateOne(
          { _id: endpoint._id },
          { $set: { lastCheckedAt: now } }
        );

        const check = await executeCheck(endpoint, "scheduled");
        await updateIncident(check);
      }
    } catch (error) {
      console.error("Monitoring scheduler error:", error.message);
    }
  });

  console.log("API Sentinel scheduler started");
}

// -------------------- HEALTH AND ERROR HANDLING --------------------

app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    service: "API Sentinel Backend",
    timestamp: new Date()
  });
});

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

app.use((error, req, res, next) => {
  console.error(error);

  if (error.name === "ValidationError") {
    return res.status(400).json({ message: error.message });
  }

  if (error.name === "CastError") {
    return res.status(400).json({ message: "Invalid ID" });
  }

  res.status(500).json({ message: "Internal server error" });
});

// -------------------- START SERVER --------------------

const PORT = process.env.PORT || 5000;

async function startServer() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    throw new Error("MONGODB_URI and JWT_SECRET must be configured in .env");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected successfully");

  startScheduler();

  app.listen(PORT, () => {
    console.log(`API Sentinel backend running on port ${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch(error => {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  });
}

module.exports = app;
