const express = require("express");
const session = require("express-session");
const path = require("path");
const fs = require("fs");

const config = require("./config");
const db = require("./lib/db");
const botManager = require("./lib/bot-manager");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(
  session({
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 }, // 1 day
  })
);

app.use(express.static(path.join(__dirname, "public")));
app.use("/assets", express.static(path.join(__dirname, "assets")));

// ────────────────────────────────────────────────────────────────────
// PUBLIC API
// ────────────────────────────────────────────────────────────────────

function cleanPhone(input) {
  return String(input || "").replace(/[^0-9]/g, "");
}

// Start a pairing-code flow
app.post("/api/connect", async (req, res) => {
  if (!config.acceptSignups) {
    return res.status(503).json({ error: "Service is not accepting new signups right now." });
  }
  const phone = cleanPhone(req.body.phone);
  if (!phone || phone.length < 8) {
    return res.status(400).json({ error: "Invalid phone number." });
  }

  try {
    db.register(phone);
    const existing = botManager.getBot(phone);
    if (existing && existing.status === "connected") {
      return res.json({ status: "already_connected", phone });
    }
    if (existing) await botManager.stopBot(phone);

    await botManager.startBot(phone, { restore: false, requestPairingFor: phone });
    res.json({ status: "ok", phone });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Start a QR-code flow
app.post("/api/qr", async (req, res) => {
  if (!config.acceptSignups) {
    return res.status(503).json({ error: "Service is not accepting new signups right now." });
  }
  const phone = cleanPhone(req.body.phone);
  if (!phone || phone.length < 8) {
    return res.status(400).json({ error: "Invalid phone number." });
  }

  try {
    db.register(phone);
    const existing = botManager.getBot(phone);
    if (existing && existing.status === "connected") {
      return res.json({ status: "already_connected", phone });
    }
    if (existing) await botManager.stopBot(phone);

    await botManager.startBot(phone, { restore: false, useQR: true });
    res.json({ status: "ok", phone });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Poll status
app.get("/api/status/:phone", (req, res) => {
  const phone = cleanPhone(req.params.phone);
  const bot = botManager.getBot(phone);
  if (!bot) {
    const user = db.get(phone);
    if (user?.status === "connected") {
      // user exists but bot died; try to restore
      botManager.startBot(phone, { restore: true }).catch(() => {});
    }
    return res.json({ status: user?.status || "not_found" });
  }
  res.json({
    status: bot.status,
    pairingCode: bot.pairingCode,
    qr: bot.qr,
    error: bot.error,
  });
});

// User disconnect
app.post("/api/disconnect", async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: "Invalid phone" });
  await botManager.stopBot(phone, true);
  res.json({ status: "disconnected" });
});

// ────────────────────────────────────────────────────────────────────
// ADMIN PANEL — protected with basic session auth
// ────────────────────────────────────────────────────────────────────

function requireAdmin(req, res, next) {
  if (req.session?.admin) return next();
  res.redirect("/admin/login");
}

app.get("/admin/login", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin-login.html"));
});

app.post("/admin/login", (req, res) => {
  const { user, pass } = req.body;
  if (user === config.adminUser && pass === config.adminPass) {
    req.session.admin = true;
    return res.redirect("/admin");
  }
  res.redirect("/admin/login?error=1");
});

app.get("/admin/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/admin/login"));
});

app.get("/admin", requireAdmin, (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Admin API
app.get("/admin/api/stats", requireAdmin, (_req, res) => {
  const stats = db.stats();
  const live = botManager.listBots();
  const liveByStatus = {};
  for (const b of live) liveByStatus[b.status] = (liveByStatus[b.status] || 0) + 1;
  res.json({
    db: stats,
    live: { total: live.length, byStatus: liveByStatus },
    capacity: config.maxBots,
    acceptSignups: config.acceptSignups,
    memory: process.memoryUsage(),
    uptime: process.uptime(),
  });
});

app.get("/admin/api/users", requireAdmin, (_req, res) => {
  const users = db.list();
  const live = new Map(botManager.listBots().map((b) => [b.phone, b.status]));
  res.json(
    users.map((u) => ({
      ...u,
      session: u.session ? "stored" : null, // don't leak sessions
      liveStatus: live.get(u.phone) || "offline",
    }))
  );
});

app.post("/admin/api/user/:phone/ban", requireAdmin, async (req, res) => {
  const phone = cleanPhone(req.params.phone);
  db.ban(phone);
  await botManager.stopBot(phone, true);
  res.json({ ok: true });
});

app.post("/admin/api/user/:phone/unban", requireAdmin, (req, res) => {
  db.unban(cleanPhone(req.params.phone));
  res.json({ ok: true });
});

app.post("/admin/api/user/:phone/kick", requireAdmin, async (req, res) => {
  await botManager.stopBot(cleanPhone(req.params.phone), true);
  res.json({ ok: true });
});

app.post("/admin/api/user/:phone/delete", requireAdmin, async (req, res) => {
  const phone = cleanPhone(req.params.phone);
  await botManager.stopBot(phone, true);
  db.remove(phone);
  res.json({ ok: true });
});

app.post("/admin/api/toggle-signups", requireAdmin, (req, res) => {
  config.acceptSignups = !config.acceptSignups;
  res.json({ acceptSignups: config.acceptSignups });
});

// ────────────────────────────────────────────────────────────────────
// Health & startup
// ────────────────────────────────────────────────────────────────────

app.get("/health", (_req, res) => res.send("OK"));

app.listen(config.port, async () => {
  console.log(`\n👑 Mayor-MD Service running on :${config.port}`);
  if (config.publicUrl) console.log(`🌐 Public URL: ${config.publicUrl}`);
  console.log(`📊 Admin panel: /admin (user: ${config.adminUser})`);
  console.log(`📦 Max bots: ${config.maxBots}, signups accepting: ${config.acceptSignups}\n`);

  // Restore previously connected bots after a short delay
  setTimeout(() => {
    botManager.restoreAll().catch((e) => console.error("Restore failed:", e));
  }, 2000);
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("\n🛑 SIGTERM received, shutting down…");
  for (const phone of botManager.bots.keys()) {
    await botManager.stopBot(phone).catch(() => {});
  }
  process.exit(0);
});
