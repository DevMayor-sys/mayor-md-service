// User settings commands: private/public, auto-online, auto-typing, auto-view, anti-viewonce
const config = require("../config");
const db = require("../lib/db");

function applyAndSave(ctx, key, value) {
  ctx.entry.settings[key] = value;
  db.saveSettings(ctx.entry.phone, ctx.entry.settings);
}

function parseOnOff(arg) {
  const a = (arg || "").toLowerCase();
  if (["on", "true", "1", "yes", "enable"].includes(a)) return true;
  if (["off", "false", "0", "no", "disable"].includes(a)) return false;
  return null;
}

// .private / .public — restrict bot to owner only, or open to everyone
async function modeCmd(ctx) {
  // owner-only setting
  if (!ctx.isOwner) {
    return ctx.reply(`⛔ Only the bot owner can change this.\n\n${config.watermark}`);
  }
  const sub = (ctx.args[0] || "").toLowerCase();
  if (sub === "private" || ctx.cmd === "private") {
    applyAndSave(ctx, "isPublic", false);
    return ctx.reply(`🔒 *Private mode enabled*\nOnly you can use this bot now.\n\n${config.watermark}`);
  }
  if (sub === "public" || ctx.cmd === "public") {
    applyAndSave(ctx, "isPublic", true);
    return ctx.reply(`🌐 *Public mode enabled*\nAnyone can use your bot.\n\n${config.watermark}`);
  }
  return ctx.reply(
    `⚙️ Current mode: *${ctx.entry.settings.isPublic ? "PUBLIC" : "PRIVATE"}*\n\n` +
    `Use:\n• *.public* — let everyone use\n• *.private* — owner only\n\n${config.watermark}`,
  );
}

// .autoonline on/off
async function autoOnlineCmd(ctx) {
  if (!ctx.isOwner) return ctx.reply(`⛔ Owner only.\n\n${config.watermark}`);
  const val = parseOnOff(ctx.args[0]);
  if (val === null) {
    return ctx.reply(
      `🟢 Auto-online is *${ctx.entry.settings.autoOnline ? "ON" : "OFF"}*\n\n` +
      `Use: *.autoonline on* or *.autoonline off*\n\n${config.watermark}`,
    );
  }
  applyAndSave(ctx, "autoOnline", val);
  return ctx.reply(
    `🟢 Auto-online is now *${val ? "ON" : "OFF"}*\n` +
    `${val ? "You'll appear online while bot is connected." : "Bot will not force you online."}\n\n` +
    `_Restart needed for full effect (or wait until next reconnect)_\n\n${config.watermark}`,
  );
}

// .autotyping on/off
async function autoTypingCmd(ctx) {
  if (!ctx.isOwner) return ctx.reply(`⛔ Owner only.\n\n${config.watermark}`);
  const val = parseOnOff(ctx.args[0]);
  if (val === null) {
    return ctx.reply(
      `⌨️ Auto-typing is *${ctx.entry.settings.autoTyping ? "ON" : "OFF"}*\n\n` +
      `Use: *.autotyping on* or *.autotyping off*\n\n${config.watermark}`,
    );
  }
  applyAndSave(ctx, "autoTyping", val);
  return ctx.reply(
    `⌨️ Auto-typing is now *${val ? "ON" : "OFF"}*\n\n${config.watermark}`,
  );
}

// .autoview on/off  — auto-view contacts' status updates
async function autoViewCmd(ctx) {
  if (!ctx.isOwner) return ctx.reply(`⛔ Owner only.\n\n${config.watermark}`);
  const val = parseOnOff(ctx.args[0]);
  if (val === null) {
    return ctx.reply(
      `👀 Auto-view status is *${ctx.entry.settings.autoViewStatus ? "ON" : "OFF"}*\n\n` +
      `Use: *.autoview on* or *.autoview off*\n\n${config.watermark}`,
    );
  }
  applyAndSave(ctx, "autoViewStatus", val);
  return ctx.reply(
    `👀 Auto-view status is now *${val ? "ON" : "OFF"}*\n` +
    `${val ? "I'll automatically view your contacts' status updates." : "Status updates will be ignored."}\n\n${config.watermark}`,
  );
}

// .antiviewonce on/off
async function antiViewOnceCmd(ctx) {
  if (!ctx.isOwner) return ctx.reply(`⛔ Owner only.\n\n${config.watermark}`);
  const val = parseOnOff(ctx.args[0]);
  if (val === null) {
    return ctx.reply(
      `🔓 Anti view-once is *${ctx.entry.settings.antiViewOnce ? "ON" : "OFF"}*\n\n` +
      `Use: *.antiviewonce on* or *.antiviewonce off*\n\n${config.watermark}`,
    );
  }
  applyAndSave(ctx, "antiViewOnce", val);
  return ctx.reply(
    `🔓 Anti view-once is now *${val ? "ON" : "OFF"}*\n\n${config.watermark}`,
  );
}

// .settings — show all current settings at once
async function showAllSettings(ctx) {
  const s = ctx.entry.settings;
  const fmt = (b) => (b ? "🟢 ON" : "🔴 OFF");
  return ctx.reply(
`╭━━━〔 ⚙️ *YOUR SETTINGS* 〕━━━╮
│
│ 🔒 Mode: *${s.isPublic ? "PUBLIC" : "PRIVATE"}*
│ 🟢 Auto-online: ${fmt(s.autoOnline)}
│ ⌨️ Auto-typing: ${fmt(s.autoTyping)}
│ 👀 Auto-view status: ${fmt(s.autoViewStatus)}
│ 🔓 Anti view-once: ${fmt(s.antiViewOnce)}
│
╰━━━━━━━━━━━━━━━━━━━━━━━╯

*Commands to change them:*
• *.public* / *.private*
• *.autoonline on/off*
• *.autotyping on/off*
• *.autoview on/off*
• *.antiviewonce on/off*

${config.watermark}`,
  );
}

module.exports = {
  modeCmd,
  autoOnlineCmd,
  autoTypingCmd,
  autoViewCmd,
  antiViewOnceCmd,
  showAllSettings,
};
