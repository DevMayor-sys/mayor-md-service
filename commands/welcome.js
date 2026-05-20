const fs = require("fs");
const path = require("path");

// per-group welcome on/off (in-memory)
const welcomeGroups = new Set();

const logoPath = path.join(__dirname, "..", "assets", "mayor-md.jpg");

// .welcome on/off
async function welcomeCmd(ctx) {
  if (!ctx.isGroup) return ctx.reply("❌ Group-only command.");
  if (!ctx.isOwner) {
    // require admin
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const sender = meta.participants.find((p) => p.id === ctx.sender);
    if (!sender?.admin) return ctx.reply("⛔ Admins only.");
  }
  const sub = (ctx.args[0] || "").toLowerCase();
  if (sub === "on") {
    welcomeGroups.add(ctx.jid);
    return ctx.reply("👋 Welcome messages *enabled* for this group.");
  }
  if (sub === "off") {
    welcomeGroups.delete(ctx.jid);
    return ctx.reply("🛑 Welcome messages *disabled* for this group.");
  }
  return ctx.reply(
    `👋 Welcome is *${welcomeGroups.has(ctx.jid) ? "ON" : "OFF"}*.\n` +
    `Use *${ctx.config.prefix}welcome on* or *${ctx.config.prefix}welcome off*.`,
  );
}

// Called by index.js on group-participants.update (action === "add")
async function autoWelcome(sock, update) {
  if (!welcomeGroups.has(update.id)) return;

  let groupName = "the group";
  let memberCount = "?";
  try {
    const meta = await sock.groupMetadata(update.id);
    groupName = meta.subject;
    memberCount = meta.participants.length;
  } catch (_) {}

  for (const user of update.participants) {
    const text =
      `╭───「 👑 *Welcome!* 」───\n` +
      `│ Hey @${user.split("@")[0]} 👋\n` +
      `│ \n` +
      `│ Welcome to *${groupName}*!\n` +
      `│ You're member #${memberCount}\n` +
      `│ \n` +
      `│ Type *.help* to see what I can do.\n` +
      `╰────────────────────\n` +
      `⚡ *Powered by Mayor-MD* ⚡`;

    try {
      if (fs.existsSync(logoPath)) {
        const logo = fs.readFileSync(logoPath);
        await sock.sendMessage(update.id, {
          image: logo,
          caption: text,
          mentions: [user],
        });
      } else {
        await sock.sendMessage(update.id, { text, mentions: [user] });
      }
    } catch (e) {
      console.error("Welcome send failed:", e.message);
    }
  }
}

module.exports = { welcomeCmd, autoWelcome, _welcomeGroups: welcomeGroups };
