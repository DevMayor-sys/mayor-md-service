const config = require("../config");
const { handleViewOnce } = require("./viewonce");
const { handleChatbot } = require("./chatbot");
const { checkFollow } = require("./channel");

const helpCommand = require("../commands/help");
const groupCommands = require("../commands/group");
const viewonceCommand = require("../commands/viewonce");
const tiktokCommand = require("../commands/tiktok");
const chatbotCommand = require("../commands/chatbot");
const welcomeModule = require("../commands/welcome");
const settingsCmd = require("../commands/settings");

// Detect if body starts with any of the accepted prefixes
function parseCommand(body) {
  if (!body || body.length < 2) return null;
  const first = body[0];
  if (!config.prefixes.includes(first)) return null;
  const rest = body.slice(1).trim();
  if (!rest) return null;
  const parts = rest.split(/\s+/);
  return { prefix: first, cmd: parts.shift().toLowerCase(), args: parts };
}

// Soft hint when user types something that LOOKS like an attempted command
// but uses the wrong prefix or just random text
function looksLikeAttempt(body) {
  if (!body || body.length < 2 || body.length > 30) return false;
  // single word, alphanumeric — looks like they tried to type a command name
  return /^[a-zA-Z]{2,15}$/.test(body.trim());
}

async function handler(sock, m, entry) {
  const msg = m.messages?.[0];
  if (!msg || !msg.message) return;
  if (msg.key.remoteJid === "status@broadcast") return;

  const jid = msg.key.remoteJid;
  const isGroup = jid.endsWith("@g.us");
  const sender = isGroup ? msg.key.participant : jid;
  const fromMe = msg.key.fromMe;
  const senderJid = isGroup ? sender : jid;

  const body =
    msg.message.conversation ||
    msg.message.extendedTextMessage?.text ||
    msg.message.imageMessage?.caption ||
    msg.message.videoMessage?.caption ||
    "";

  // anti view-once (per-user setting)
  if (entry.settings.antiViewOnce) {
    await handleViewOnce(sock, msg).catch(() => {});
  }

  // ─── ANTI-LINK: auto-delete + warn non-admins who share links ───
  if (
    isGroup &&
    !fromMe &&
    body &&
    groupCommands._antiLinkGroups.has(jid) &&
    /https?:\/\/|wa\.me\/|chat\.whatsapp\.com|\.com\/|\.net\/|\.org\/|t\.me\//i.test(body)
  ) {
    // check if sender is admin (admins exempt)
    try {
      const meta = await sock.groupMetadata(jid);
      const senderP = meta.participants.find((p) => p.id === sender);
      const isSenderAdmin = senderP?.admin === "admin" || senderP?.admin === "superadmin";
      if (!isSenderAdmin) {
        // delete the message
        await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});

        // increment warn
        if (!groupCommands._groupWarns.has(jid)) groupCommands._groupWarns.set(jid, new Map());
        const warns = groupCommands._groupWarns.get(jid);
        const count = (warns.get(sender) || 0) + 1;
        warns.set(sender, count);

        if (count >= groupCommands._MAX_WARNS) {
          try {
            await sock.groupParticipantsUpdate(jid, [sender], "remove");
            warns.delete(sender);
          } catch (_) {}
          await sock.sendMessage(jid, {
            text: `🚫 @${sender.split("@")[0]} kicked — link spam (${groupCommands._MAX_WARNS}/${groupCommands._MAX_WARNS} warns).`,
            mentions: [sender],
          });
        } else {
          await sock.sendMessage(jid, {
            text: `🔗 No links allowed!\n@${sender.split("@")[0]} — warn *${count}/${groupCommands._MAX_WARNS}*.`,
            mentions: [sender],
          });
        }
        return; // stop processing — message was deleted
      }
    } catch (_) {}
  }

  const sendTyping = async () => {
    if (entry.settings.autoTyping) {
      await sock.sendPresenceUpdate("composing", jid).catch(() => {});
    }
  };

  const parsed = parseCommand(body);
  const state = entry.state;

  // ─── NOT A COMMAND ─────────────────────────────────────
  if (!parsed) {
    if (fromMe) return; // never auto-reply to ourselves

    // ── CHATBOT TRIGGER LOGIC ──
    const chatbotOn = state.chatbotEnabled.has(jid);
    const chaosMode = state.chatbotAllMode?.has?.(jid);

    let shouldReplyAI = false;

    if (chatbotOn) {
      if (!isGroup) {
        // DMs — always reply when toggled on
        shouldReplyAI = true;
      } else if (chaosMode) {
        // Group chaos mode — reply to every message
        shouldReplyAI = true;
      } else {
        // Group normal mode — only reply if bot is mentioned or message is a reply to bot
        const botJid = sock.user?.id?.split(":")[0] + "@s.whatsapp.net";
        const botPhone = entry.phone;

        // Check @mentions
        const mentions =
          msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        const mentioned = mentions.some(
          (m) => m === botJid || m.split("@")[0] === botPhone,
        );

        // Check if this is a reply to a message the bot sent
        const quotedSender =
          msg.message?.extendedTextMessage?.contextInfo?.participant;
        const repliedToBot =
          quotedSender &&
          (quotedSender === botJid || quotedSender.split("@")[0] === botPhone);

        // Also trigger if body mentions "bot" or bot name (loose match)
        const nameTrigger = /\b(bot|mayor|mayormd|mayor[\s-]?md)\b/i.test(body);

        shouldReplyAI = mentioned || repliedToBot || nameTrigger;
      }
    }

    if (shouldReplyAI) {
      await sendTyping();
      await handleChatbot(sock, msg, body).catch(() => {});
      return;
    }

    // Wrong-prefix hint — ONLY in DMs to avoid group spam,
    // and only when message looks like an attempted command
    if (
      !fromMe &&
      !isGroup &&
      config.features.hintOnWrongPrefix &&
      looksLikeAttempt(body) &&
      !state.lastHintAt?.[jid] // don't spam
    ) {
      state.lastHintAt = state.lastHintAt || {};
      const lastHint = state.lastHintAt[jid] || 0;
      if (Date.now() - lastHint > 30000) {
        state.lastHintAt[jid] = Date.now();
        const examples = config.prefixes.slice(0, 4).map((p) => `${p}help`).join(", ");
        await sock.sendMessage(
          jid,
          {
            text:
`⚠️ *Wrong prefix or unknown command*

Try one of these to see the menu:
${examples}

${config.watermark}`,
          },
          { quoted: msg }
        ).catch(() => {});
      }
    }
    return;
  }

  // ─── COMMAND PATH ──────────────────────────────────────
  const { cmd, args } = parsed;
  const text = args.join(" ");

  const senderNum = sender?.split("@")[0];
  const isOwner =
    fromMe ||
    senderNum === entry.phone ||
    config.masterOwner.includes(senderNum);

  const ctx = {
    sock, msg, jid, sender, isGroup, isOwner, fromMe,
    args, text, body, state, config, entry, cmd,
    reply: (txt) => sock.sendMessage(jid, { text: txt }, { quoted: msg }),
  };

  // ─── PRIVATE MODE GATE ────────────────────────────────
  // If bot is in private mode AND sender isn't owner, silently ignore
  if (!entry.settings.isPublic && !isOwner) {
    return; // silent — don't even hint, that's the point of private
  }

  // ─── CHANNEL GATE ─────────────────────────────────────
  // Gate everything except .help (which has its own gate with a nice message)
  // and a few harmless commands like ping
  const gatedCommands = new Set([
    "tagall", "everyone", "kick", "remove", "ban", "unban", "banlist",
    "add", "promote", "demote", "groupinfo", "ginfo", "setname", "setdesc",
    "open", "close", "unmute", "mute", "invite", "link", "revoke", "leave",
    "hidetag", "ht", "listadmins", "admins", "vv", "viewonce", "tiktok", "tt",
    "ttmp3", "ttaudio", "ai", "chatbot", "welcome",
  ]);

  if (config.forceChannelFollow && gatedCommands.has(cmd) && !isOwner) {
    const check = await checkFollow(sock, entry.phone, senderJid);
    if (!check.error && !check.follows) {
      await ctx.reply(
`🔒 *Follow our channel to use this command*

➤ ${config.channelLink}

Tap the link, hit Follow, then try again.

${config.watermark}`
      );
      return;
    }
  }

  await sendTyping();

  try {
    switch (cmd) {
      case "help": case "menu": return await helpCommand(ctx);
      case "tagall": case "everyone": return await groupCommands.tagAll(ctx);
      case "kick": case "remove": return await groupCommands.kick(ctx);
      case "add": return await groupCommands.add(ctx);
      case "promote": return await groupCommands.promote(ctx);
      case "demote": return await groupCommands.demote(ctx);
      case "groupinfo": case "ginfo": return await groupCommands.groupInfo(ctx);
      case "setname": return await groupCommands.setName(ctx);
      case "setdesc": return await groupCommands.setDesc(ctx);
      case "open": return await groupCommands.openGroup(ctx);
      case "close": return await groupCommands.closeGroup(ctx);
      case "invite": case "link": return await groupCommands.inviteLink(ctx);
      case "revoke": return await groupCommands.revoke(ctx);
      case "ban": return await groupCommands.ban(ctx);
      case "unban": return await groupCommands.unban(ctx);
      case "banlist": return await groupCommands.banList(ctx);
      case "hidetag": case "ht": return await groupCommands.hideTag(ctx);
      case "listadmins": case "admins": return await groupCommands.listAdmins(ctx);
      case "leave": return await groupCommands.leave(ctx);

      // ─── EXTENDED GROUP COMMANDS ──────────────────
      case "warn": return await groupCommands.warn(ctx);
      case "warnings": case "warns": return await groupCommands.warnings(ctx);
      case "unwarn": case "resetwarn": return await groupCommands.unwarn(ctx);
      case "antilink": return await groupCommands.antiLink(ctx);
      case "lock": return await groupCommands.lockTimer(ctx);
      case "unlock": return await groupCommands.unlock(ctx);
      case "mute": return await groupCommands.mute(ctx);
      case "unmute": return await groupCommands.unmute(ctx);
      case "kickall": return await groupCommands.kickAll(ctx);
      case "gcdesc": case "desc": return await groupCommands.gcDesc(ctx);
      case "totag": return await groupCommands.toTag(ctx);
      case "vv": case "viewonce": return await viewonceCommand(ctx);
      case "tiktok": case "tt": return await tiktokCommand.video(ctx);
      case "ttmp3": case "ttaudio": return await tiktokCommand.audio(ctx);
      case "chatbot": case "ai": return await chatbotCommand(ctx);
      case "welcome": return await welcomeModule.welcomeCmd(ctx);

      // ─── SETTINGS COMMANDS ────────────────────────
      case "private":
      case "public":
      case "mode":
        return await settingsCmd.modeCmd(ctx);
      case "autoonline":
        return await settingsCmd.autoOnlineCmd(ctx);
      case "autotyping":
        return await settingsCmd.autoTypingCmd(ctx);
      case "autoview":
      case "autoviewstatus":
        return await settingsCmd.autoViewCmd(ctx);
      case "antiviewonce":
      case "antivv":
        return await settingsCmd.antiViewOnceCmd(ctx);
      case "settings":
      case "config":
        return await settingsCmd.showAllSettings(ctx);

      case "ping":
        return ctx.reply(
          `🏓 *Pong!*\n` +
          `${config.botName} is online.\n\n` +
          `${config.watermark}`
        );

      case "owner":
        // No user phone number — just brand info
        return ctx.reply(
`╭━━━〔 👑 *${config.brandName}* 〕━━━╮
│
│ 🏢 *Brand:* ${config.brandName}
│ 🤖 *Bot:* ${config.botName}
│ 📢 *Channel:* ${config.channelLink}
│
╰━━━━━━━━━━━━━━━━━━━━━━━╯

${config.watermark}`
        );

      default:
        // Unknown command — show short hint pointing to help
        return ctx.reply(
          `❓ Unknown command: *${cmd}*\n\n` +
          `Type *${parsed.prefix}help* to see all commands.\n\n` +
          `${config.watermark}`
        );
    }
  } catch (e) {
    console.error(`[${entry.phone}] cmd "${cmd}" error:`, e.message);
    await ctx.reply(`⚠️ Error: ${e.message || "Something went wrong."}\n\n${config.watermark}`).catch(() => {});
  }
}

module.exports = handler;
