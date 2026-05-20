// Multi-tenant bot manager — runs many Baileys connections in one process
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");

const config = require("../config");
const db = require("./db");
const { packAuth, unpackAuth } = require("./session-string");
const handler = require("./handler");

const logger = pino({ level: "silent" });
const AUTH_BASE = process.env.AUTH_BASE || "./data/auth";
if (!fs.existsSync(AUTH_BASE)) fs.mkdirSync(AUTH_BASE, { recursive: true });

// Active bot map: phone -> { sock, status, pairingCode, qr, sessionString, dir }
const bots = new Map();

let cachedVersion = null;
async function getWAVersion() {
  if (!cachedVersion) {
    const v = await fetchLatestBaileysVersion();
    cachedVersion = v.version;
  }
  return cachedVersion;
}

function getAuthDir(phone) {
  return path.join(AUTH_BASE, phone);
}

// Start a bot for a phone number. If sessionString is provided, restore from it.
// Otherwise, set up pairing flow.
async function startBot(phone, options = {}) {
  const { restore = true, requestPairingFor = null, useQR = false } = options;

  if (bots.has(phone)) {
    return bots.get(phone);
  }

  // capacity check
  if (bots.size >= config.maxBots) {
    throw new Error(`Service at capacity (${config.maxBots} bots).`);
  }

  // restore session from DB if exists
  const user = db.get(phone);
  if (user?.banned) throw new Error("This number is banned from the service.");

  const dir = getAuthDir(phone);
  if (restore && user?.session && !fs.existsSync(path.join(dir, "creds.json"))) {
    unpackAuth(user.session, dir);
  }

  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const version = await getWAVersion();

  const userSettings = db.getSettings(phone);

  const sock = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.macOS("Safari"),
    markOnlineOnConnect: userSettings.autoOnline,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
  });

  const entry = {
    phone,
    sock,
    status: state.creds.registered ? "connecting" : "pairing",
    pairingCode: null,
    qr: null,
    sessionString: null,
    channelJid: null,
    error: null,
    settings: db.getSettings(phone),
    state: { chatbotEnabled: new Set(), lastHintAt: {} },
  };
  bots.set(phone, entry);

  sock.ev.on("creds.update", saveCreds);

  // request a pairing code if needed (and not using QR)
  if (!state.creds.registered && requestPairingFor && !useQR) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(requestPairingFor);
        entry.pairingCode = code?.match(/.{1,4}/g)?.join("-") || code;
        console.log(`[${phone}] pairing code: ${entry.pairingCode}`);
      } catch (e) {
        entry.error = e.message;
        entry.status = "error";
      }
    }, 3000);
  }

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && useQR) {
      entry.qr = await QRCode.toDataURL(qr).catch(() => null);
      entry.status = "qr_ready";
    }

    if (connection === "close") {
      const code = new Boom(lastDisconnect?.error)?.output?.statusCode;
      console.log(`[${phone}] disconnected (${code})`);
      if (entry._onlineTimer) clearInterval(entry._onlineTimer);

      // Reconnect for most errors, NOT for logged out
      if (code === DisconnectReason.loggedOut) {
        entry.status = "logged_out";
        db.setStatus(phone, "disconnected");
        bots.delete(phone);
        // wipe the auth directory
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
      } else {
        entry.status = "reconnecting";
        bots.delete(phone);
        setTimeout(() => startBot(phone, { restore: true }).catch(console.error), 3000);
      }
    } else if (connection === "open") {
      entry.status = "connected";
      console.log(`[${phone}] connected ✅`);

      // auto-online ping (every 30s while connected)
      if (entry.settings.autoOnline) {
        sock.sendPresenceUpdate("available").catch(() => {});
        if (entry._onlineTimer) clearInterval(entry._onlineTimer);
        entry._onlineTimer = setInterval(() => {
          sock.sendPresenceUpdate("available").catch(() => {});
        }, 30_000);
      }

      // wait for creds to flush, then save session string
      setTimeout(() => {
        try {
          const ss = packAuth(dir);
          entry.sessionString = ss;
          if (ss) db.saveSession(phone, ss);
        } catch (e) {
          console.log("Failed to pack session for", phone, e.message);
        }
      }, 3000);

      db.setStatus(phone, "connected");
    }
  });

  sock.ev.on("messages.upsert", async (m) => {
    try {
      // auto-view contacts' statuses if user enabled it
      if (entry.settings.autoViewStatus) {
        for (const msg of m.messages) {
          if (msg.key?.remoteJid === "status@broadcast" && !msg.key.fromMe) {
            await sock.readMessages([msg.key]).catch(() => {});
          }
        }
      }
      await handler(sock, m, entry);
      db.incrMsgCount(phone);
    } catch (e) {
      console.error(`[${phone}] handler error:`, e.message);
    }
  });

  return entry;
}

async function stopBot(phone, logout = false) {
  const entry = bots.get(phone);
  if (!entry) return false;
  try {
    if (logout) {
      await entry.sock.logout().catch(() => {});
      const dir = getAuthDir(phone);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
      db.setStatus(phone, "disconnected");
    } else {
      entry.sock.end();
    }
  } catch (_) {}
  bots.delete(phone);
  return true;
}

function getBot(phone) {
  return bots.get(phone);
}

function listBots() {
  return Array.from(bots.entries()).map(([phone, e]) => ({
    phone, status: e.status, error: e.error,
  }));
}

// On boot: restore all previously connected users
async function restoreAll() {
  const users = db.listConnected();
  console.log(`🔄 Restoring ${users.length} previously connected bots…`);
  let ok = 0, fail = 0;
  for (const u of users) {
    try {
      await startBot(u.phone, { restore: true });
      ok++;
      // small stagger to avoid hammering WhatsApp at once
      await new Promise((r) => setTimeout(r, 800));
    } catch (e) {
      console.log(`  failed ${u.phone}: ${e.message}`);
      fail++;
    }
  }
  console.log(`✅ Restored ${ok}, failed ${fail}`);
}

module.exports = { startBot, stopBot, getBot, listBots, restoreAll, bots };
