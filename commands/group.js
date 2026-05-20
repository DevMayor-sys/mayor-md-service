// Group / GC commands — kick, ban, add, promote, tagall, hidetag, warns, antilink, timed-lock etc.

// per-group ban lists (in-memory; persists until restart)
const groupBans = new Map(); // jid -> Set<userJid>

// per-group warn counts: jid -> Map<userJid, count>
const groupWarns = new Map();

// per-group anti-link flag: Set<jid>
const antiLinkGroups = new Set();

// active timed locks: jid -> { unlockAt, timer }
const timedLocks = new Map();

const MAX_WARNS = 3; // 3 warns = auto kick

// helpers
async function isAdmin(sock, jid, user) {
  const meta = await sock.groupMetadata(jid);
  const participant = meta.participants.find((p) => p.id === user);
  return participant?.admin === "admin" || participant?.admin === "superadmin";
}

function getBanSet(jid) {
  if (!groupBans.has(jid)) groupBans.set(jid, new Set());
  return groupBans.get(jid);
}

function getMentioned(msg) {
  return (
    msg.message?.extendedTextMessage?.contextInfo?.mentionedJid ||
    (msg.message?.extendedTextMessage?.contextInfo?.participant
      ? [msg.message.extendedTextMessage.contextInfo.participant]
      : [])
  );
}

function requireGroup(ctx) {
  if (!ctx.isGroup) {
    ctx.reply("❌ This command only works inside groups.");
    return false;
  }
  return true;
}

async function requireAdmin(ctx) {
  if (!ctx.isOwner) {
    const sock = ctx.sock;
    const meAmAdmin = await isAdmin(sock, ctx.jid, sock.user.id.split(":")[0] + "@s.whatsapp.net");
    const senderAdmin = await isAdmin(sock, ctx.jid, ctx.sender);
    if (!senderAdmin) {
      ctx.reply("⛔ You need to be a group admin to use this.");
      return false;
    }
    if (!meAmAdmin) {
      ctx.reply("⛔ I need to be a group admin to do this.");
      return false;
    }
  }
  return true;
}

module.exports = {
  // .tagall <optional message>
  tagAll: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const mentions = meta.participants.map((p) => p.id);
    const message = ctx.text || "📣 Attention everyone!";
    let body = `╭─「 *Tag All* 」\n│ ${message}\n├──────────\n`;
    for (const p of mentions) body += `│ • @${p.split("@")[0]}\n`;
    body += "╰──────────";
    await ctx.sock.sendMessage(ctx.jid, { text: body, mentions }, { quoted: ctx.msg });
  },

  // .kick @user  (or reply to a user's message)
  kick: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag or reply to a user to kick.");
    await ctx.sock.groupParticipantsUpdate(ctx.jid, targets, "remove");
    await ctx.reply(`👢 Removed: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}`);
  },

  // .add <number>
  add: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const number = ctx.text.replace(/[^0-9]/g, "");
    if (!number) return ctx.reply(`👉 Usage: ${ctx.config.prefix}add <number>`);
    const jid = `${number}@s.whatsapp.net`;
    try {
      const res = await ctx.sock.groupParticipantsUpdate(ctx.jid, [jid], "add");
      if (res[0]?.status === "200") await ctx.reply(`✅ Added ${number}`);
      else await ctx.reply(`⚠️ Could not add ${number} (privacy settings or already a member).`);
    } catch (e) {
      await ctx.reply(`❌ Failed: ${e.message}`);
    }
  },

  // .promote @user
  promote: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag a user to promote.");
    await ctx.sock.groupParticipantsUpdate(ctx.jid, targets, "promote");
    await ctx.reply(`⬆️ Promoted: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}`);
  },

  // .demote @user
  demote: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag a user to demote.");
    await ctx.sock.groupParticipantsUpdate(ctx.jid, targets, "demote");
    await ctx.reply(`⬇️ Demoted: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}`);
  },

  // .groupinfo
  groupInfo: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const admins = meta.participants.filter((p) => p.admin).length;
    const info =
      `📊 *Group Info*\n\n` +
      `📛 Name: ${meta.subject}\n` +
      `👥 Members: ${meta.participants.length}\n` +
      `👑 Admins: ${admins}\n` +
      `🆔 ID: ${meta.id}\n` +
      `📝 Description:\n${meta.desc || "_none_"}`;
    await ctx.reply(info);
  },

  // .setname <new name>
  setName: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    if (!ctx.text) return ctx.reply("👉 Provide a new name.");
    await ctx.sock.groupUpdateSubject(ctx.jid, ctx.text);
    await ctx.reply(`✏️ Group name updated to: *${ctx.text}*`);
  },

  // .setdesc <new description>
  setDesc: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    if (!ctx.text) return ctx.reply("👉 Provide a new description.");
    await ctx.sock.groupUpdateDescription(ctx.jid, ctx.text);
    await ctx.reply("✏️ Group description updated.");
  },

  // .open  (anyone can send)
  openGroup: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    await ctx.sock.groupSettingUpdate(ctx.jid, "not_announcement");
    await ctx.reply("🔓 Group opened — everyone can send messages.");
  },

  // .close  (admins only)
  closeGroup: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    await ctx.sock.groupSettingUpdate(ctx.jid, "announcement");
    await ctx.reply("🔒 Group closed — only admins can send messages.");
  },

  // .invite — get group link
  inviteLink: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const code = await ctx.sock.groupInviteCode(ctx.jid);
    await ctx.reply(`🔗 Group invite link:\nhttps://chat.whatsapp.com/${code}`);
  },

  // .revoke — reset link
  revoke: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const code = await ctx.sock.groupRevokeInvite(ctx.jid);
    await ctx.reply(`♻️ Link revoked. New link:\nhttps://chat.whatsapp.com/${code}`);
  },

  // .ban @user — kick + add to ban list (auto-kicked if they rejoin)
  ban: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag or reply to a user to ban.");
    const bans = getBanSet(ctx.jid);
    for (const t of targets) bans.add(t);
    try {
      await ctx.sock.groupParticipantsUpdate(ctx.jid, targets, "remove");
    } catch (_) {}
    await ctx.reply(
      `🚫 Banned: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}\n` +
      `They will be auto-removed if they rejoin.`,
    );
  },

  // .unban @user OR .unban <number>
  unban: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const mentioned = getMentioned(ctx.msg);
    const numFromText = ctx.text.replace(/[^0-9]/g, "");
    const targets = mentioned.length
      ? mentioned
      : numFromText
      ? [`${numFromText}@s.whatsapp.net`]
      : [];
    if (!targets.length) return ctx.reply("👉 Tag a user or pass a number to unban.");
    const bans = getBanSet(ctx.jid);
    for (const t of targets) bans.delete(t);
    await ctx.reply(
      `✅ Unbanned: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}`,
    );
  },

  // .banlist — show banned users in this group
  banList: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const bans = getBanSet(ctx.jid);
    if (!bans.size) return ctx.reply("📋 No banned users in this group.");
    const list = [...bans].map((j, i) => `${i + 1}. @${j.split("@")[0]}`).join("\n");
    await ctx.sock.sendMessage(
      ctx.jid,
      { text: `🚫 *Ban list (${bans.size})*\n\n${list}`, mentions: [...bans] },
      { quoted: ctx.msg },
    );
  },

  // .hidetag <message> — tag everyone silently (no visible @ mentions)
  hideTag: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const mentions = meta.participants.map((p) => p.id);
    await ctx.sock.sendMessage(
      ctx.jid,
      { text: ctx.text || "📣", mentions },
      { quoted: ctx.msg },
    );
  },

  // .listadmins — show all group admins
  listAdmins: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const admins = meta.participants.filter((p) => p.admin);
    if (!admins.length) return ctx.reply("No admins found.");
    const list = admins
      .map((a) => `• @${a.id.split("@")[0]} ${a.admin === "superadmin" ? "👑" : "⭐"}`)
      .join("\n");
    await ctx.sock.sendMessage(
      ctx.jid,
      { text: `👮 *Group Admins*\n\n${list}`, mentions: admins.map((a) => a.id) },
      { quoted: ctx.msg },
    );
  },

  // .leave — bot leaves the group (owner only)
  leave: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!ctx.isOwner) return ctx.reply("⛔ Owner only.");
    await ctx.reply("👋 Goodbye!");
    await ctx.sock.groupLeave(ctx.jid);
  },

  // ─── WARN SYSTEM ──────────────────────────────────────
  // .warn @user [reason] — 3 warns auto-kicks
  warn: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag a user to warn.");
    if (!groupWarns.has(ctx.jid)) groupWarns.set(ctx.jid, new Map());
    const warns = groupWarns.get(ctx.jid);
    const target = targets[0];
    const count = (warns.get(target) || 0) + 1;
    warns.set(target, count);
    const reason = ctx.args.slice(1).join(" ") || "no reason given";

    if (count >= MAX_WARNS) {
      try {
        await ctx.sock.groupParticipantsUpdate(ctx.jid, [target], "remove");
        warns.delete(target);
      } catch (_) {}
      return ctx.sock.sendMessage(
        ctx.jid,
        {
          text: `⚠️ @${target.split("@")[0]} reached *${MAX_WARNS}* warns — *kicked out*.\nReason: ${reason}`,
          mentions: [target],
        },
        { quoted: ctx.msg },
      );
    }
    await ctx.sock.sendMessage(
      ctx.jid,
      {
        text: `⚠️ Warning *${count}/${MAX_WARNS}* for @${target.split("@")[0]}\nReason: *${reason}*\n(At ${MAX_WARNS} warns, auto-kick.)`,
        mentions: [target],
      },
      { quoted: ctx.msg },
    );
  },

  // .warnings @user OR .warnings (list all)
  warnings: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const warns = groupWarns.get(ctx.jid);
    if (!warns || !warns.size) return ctx.reply("📋 No warns in this group.");
    const mentioned = getMentioned(ctx.msg);
    if (mentioned.length) {
      const t = mentioned[0];
      const c = warns.get(t) || 0;
      return ctx.sock.sendMessage(
        ctx.jid,
        {
          text: `⚠️ @${t.split("@")[0]} has *${c}/${MAX_WARNS}* warns.`,
          mentions: [t],
        },
        { quoted: ctx.msg },
      );
    }
    const list = [...warns.entries()]
      .map(([j, c]) => `• @${j.split("@")[0]} — ${c}/${MAX_WARNS}`)
      .join("\n");
    await ctx.sock.sendMessage(
      ctx.jid,
      { text: `⚠️ *Warn list*\n\n${list}`, mentions: [...warns.keys()] },
      { quoted: ctx.msg },
    );
  },

  // .unwarn @user — remove ALL warns from a user
  unwarn: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const targets = getMentioned(ctx.msg);
    if (!targets.length) return ctx.reply("👉 Tag a user to clear warns.");
    const warns = groupWarns.get(ctx.jid);
    if (warns) for (const t of targets) warns.delete(t);
    await ctx.reply(`✅ Warns cleared for: ${targets.map((t) => "@" + t.split("@")[0]).join(", ")}`);
  },

  // ─── ANTI-LINK ────────────────────────────────────────
  // .antilink on/off — auto-delete + warn anyone sharing links (admins exempt)
  antiLink: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const sub = (ctx.args[0] || "").toLowerCase();
    if (sub === "on") {
      antiLinkGroups.add(ctx.jid);
      return ctx.reply("🔗 Anti-link *enabled*.\nNon-admins sharing links will be warned + message deleted.");
    }
    if (sub === "off") {
      antiLinkGroups.delete(ctx.jid);
      return ctx.reply("🔓 Anti-link *disabled*.");
    }
    return ctx.reply(
      `🔗 Anti-link is *${antiLinkGroups.has(ctx.jid) ? "ON" : "OFF"}*.\n\n` +
      `Use *.antilink on* or *.antilink off*.`,
    );
  },

  // ─── TIMED GROUP LOCK ─────────────────────────────────
  // .lock <minutes> — close group, then auto-reopen after N minutes
  // .lock — close indefinitely (alias for .close)
  // .unlock — reopen now and cancel any timer
  lockTimer: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const mins = parseInt(ctx.args[0], 10);

    // close group
    await ctx.sock.groupSettingUpdate(ctx.jid, "announcement");

    if (!mins || isNaN(mins) || mins <= 0) {
      // cancel any existing timer
      if (timedLocks.has(ctx.jid)) {
        clearTimeout(timedLocks.get(ctx.jid).timer);
        timedLocks.delete(ctx.jid);
      }
      return ctx.reply("🔒 Group closed indefinitely.\nUse *.unlock* to reopen.");
    }

    // cap at 7 days
    const safeMins = Math.min(mins, 60 * 24 * 7);

    // cancel any previous timer
    if (timedLocks.has(ctx.jid)) clearTimeout(timedLocks.get(ctx.jid).timer);

    const timer = setTimeout(async () => {
      try {
        await ctx.sock.groupSettingUpdate(ctx.jid, "not_announcement");
        await ctx.sock.sendMessage(ctx.jid, {
          text: `🔓 Auto-unlock: group is open again. Welcome back!`,
        });
      } catch (_) {}
      timedLocks.delete(ctx.jid);
    }, safeMins * 60 * 1000);

    timedLocks.set(ctx.jid, { unlockAt: Date.now() + safeMins * 60_000, timer });

    await ctx.reply(
      `🔒 Group locked for *${safeMins} minute${safeMins > 1 ? "s" : ""}*.\n` +
      `Will auto-reopen at ${new Date(Date.now() + safeMins * 60_000).toLocaleTimeString()}.\n` +
      `Use *.unlock* to reopen sooner.`,
    );
  },

  unlock: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    if (timedLocks.has(ctx.jid)) {
      clearTimeout(timedLocks.get(ctx.jid).timer);
      timedLocks.delete(ctx.jid);
    }
    await ctx.sock.groupSettingUpdate(ctx.jid, "not_announcement");
    await ctx.reply("🔓 Group unlocked. Everyone can chat again.");
  },

  // ─── KICK ALL / BULK ACTIONS ──────────────────────────
  // .kickall <reason> — kick everyone except admins (DESTRUCTIVE, owner only)
  kickAll: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!ctx.isOwner) return ctx.reply("⛔ Owner only — this is destructive.");
    if (!(await requireAdmin(ctx))) return;

    if (ctx.args[0] !== "confirm") {
      return ctx.reply(
        `⚠️ *DESTRUCTIVE ACTION*\nThis will kick EVERYONE except admins from this group.\n\n` +
        `To confirm, type: *.kickall confirm*`,
      );
    }

    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const me = ctx.sock.user.id.split(":")[0] + "@s.whatsapp.net";
    const targets = meta.participants
      .filter((p) => !p.admin && p.id !== me)
      .map((p) => p.id);

    await ctx.reply(`👢 Kicking ${targets.length} members...`);
    let kicked = 0;
    for (const t of targets) {
      try {
        await ctx.sock.groupParticipantsUpdate(ctx.jid, [t], "remove");
        kicked++;
        await new Promise((r) => setTimeout(r, 500)); // throttle
      } catch (_) {}
    }
    await ctx.reply(`✅ Kicked ${kicked}/${targets.length} members.`);
  },

  // ─── GROUP UTILITIES ──────────────────────────────────
  // .gcdesc — show full group description
  gcDesc: async (ctx) => {
    if (!requireGroup(ctx)) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    await ctx.reply(`📝 *${meta.subject}* — description:\n\n${meta.desc || "_no description_"}`);
  },

  // .totag <message> — tag everyone with their numbers visible (alternative to tagall)
  toTag: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    const meta = await ctx.sock.groupMetadata(ctx.jid);
    const mentions = meta.participants.map((p) => p.id);
    const numbers = mentions.map((j) => `+${j.split("@")[0]}`).join(", ");
    const message = ctx.text || "📣";
    await ctx.sock.sendMessage(
      ctx.jid,
      { text: `${message}\n\n${numbers}`, mentions },
      { quoted: ctx.msg },
    );
  },

  // .mute — close the group temporarily and notify (admins still can speak)
  // (same as close but with friendlier message)
  mute: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    await ctx.sock.groupSettingUpdate(ctx.jid, "announcement");
    await ctx.reply("🔇 Group muted. Only admins can speak now.");
  },

  // .unmute
  unmute: async (ctx) => {
    if (!requireGroup(ctx)) return;
    if (!(await requireAdmin(ctx))) return;
    await ctx.sock.groupSettingUpdate(ctx.jid, "not_announcement");
    await ctx.reply("🔊 Group unmuted. Everyone can speak.");
  },

  // ─── exports for hooks ────────────────────────────────
  _groupBans: groupBans,
  _antiLinkGroups: antiLinkGroups,
  _groupWarns: groupWarns,
  _timedLocks: timedLocks,
  _MAX_WARNS: MAX_WARNS,
};
