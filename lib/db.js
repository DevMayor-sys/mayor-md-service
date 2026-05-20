// SQLite database for storing users and their auth sessions
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const DB_DIR = process.env.DB_DIR || "./data";
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = new Database(path.join(DB_DIR, "mayor-md.db"));
db.pragma("journal_mode = WAL");

// Schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    phone        TEXT PRIMARY KEY,
    session      TEXT,
    status       TEXT DEFAULT 'pending',
    created_at   INTEGER NOT NULL,
    connected_at INTEGER,
    last_seen    INTEGER,
    msg_count    INTEGER DEFAULT 0,
    banned       INTEGER DEFAULT 0,
    notes        TEXT,
    settings     TEXT DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_status ON users(status);
`);

// Migration — add settings column if it doesn't exist (for older DBs)
try {
  db.exec("ALTER TABLE users ADD COLUMN settings TEXT DEFAULT '{}'");
} catch (_) { /* already exists */ }

const stmts = {
  getUser:        db.prepare("SELECT * FROM users WHERE phone = ?"),
  upsertUser:     db.prepare(`
    INSERT INTO users (phone, status, created_at, last_seen)
    VALUES (?, 'pending', ?, ?)
    ON CONFLICT(phone) DO UPDATE SET last_seen = excluded.last_seen
  `),
  saveSession:    db.prepare(`
    UPDATE users SET session = ?, status = 'connected',
    connected_at = COALESCE(connected_at, ?), last_seen = ?
    WHERE phone = ?
  `),
  setStatus:      db.prepare("UPDATE users SET status = ?, last_seen = ? WHERE phone = ?"),
  incrMsgCount:   db.prepare("UPDATE users SET msg_count = msg_count + 1, last_seen = ? WHERE phone = ?"),
  banUser:        db.prepare("UPDATE users SET banned = 1, status = 'banned' WHERE phone = ?"),
  unbanUser:      db.prepare("UPDATE users SET banned = 0, status = 'disconnected' WHERE phone = ?"),
  deleteUser:     db.prepare("DELETE FROM users WHERE phone = ?"),
  listUsers:      db.prepare("SELECT * FROM users ORDER BY created_at DESC"),
  listConnected:  db.prepare("SELECT * FROM users WHERE status = 'connected' AND banned = 0"),
  countByStatus:  db.prepare("SELECT status, COUNT(*) as count FROM users GROUP BY status"),
  saveSettings:   db.prepare("UPDATE users SET settings = ? WHERE phone = ?"),
};

// Default per-user settings
const DEFAULT_SETTINGS = {
  isPublic: true,         // public = anyone can use bot; private = only owner
  autoOnline: true,
  autoTyping: true,
  autoViewStatus: false,  // auto-view contacts' status updates
  antiViewOnce: true,     // auto-unlock view-once messages
};

module.exports = {
  DEFAULT_SETTINGS,
  get(phone) {
    return stmts.getUser.get(phone);
  },
  register(phone) {
    const now = Date.now();
    stmts.upsertUser.run(phone, now, now);
    return stmts.getUser.get(phone);
  },
  saveSession(phone, sessionString) {
    const now = Date.now();
    stmts.saveSession.run(sessionString, now, now, phone);
  },
  setStatus(phone, status) {
    stmts.setStatus.run(status, Date.now(), phone);
  },
  incrMsgCount(phone) {
    stmts.incrMsgCount.run(Date.now(), phone);
  },
  getSettings(phone) {
    const u = stmts.getUser.get(phone);
    if (!u) return { ...DEFAULT_SETTINGS };
    try {
      const parsed = JSON.parse(u.settings || "{}");
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  },
  saveSettings(phone, settings) {
    stmts.saveSettings.run(JSON.stringify(settings), phone);
  },
  ban(phone) { stmts.banUser.run(phone); },
  unban(phone) { stmts.unbanUser.run(phone); },
  remove(phone) { stmts.deleteUser.run(phone); },
  list() { return stmts.listUsers.all(); },
  listConnected() { return stmts.listConnected.all(); },
  stats() {
    const rows = stmts.countByStatus.all();
    const stats = { pending: 0, connected: 0, disconnected: 0, banned: 0, total: 0 };
    for (const r of rows) {
      stats[r.status] = r.count;
      stats.total += r.count;
    }
    return stats;
  },
};
