const config = require("../config");
const { checkFollow } = require("../lib/channel");
const fs = require("fs");
const path = require("path");

module.exports = async function help(ctx) {
  const { sock, jid, sender, isGroup, msg, reply } = ctx;
  const senderJid = isGroup ? sender : jid;

  // Channel follow check
  if (config.forceChannelFollow) {
    const check = await checkFollow(sock, ctx.entry.phone, senderJid);

    // If check works AND they don't follow → block
    if (!check.error && !check.follows) {
      const blockMsg =
`╭━━━〔 🔒 *JOIN REQUIRED* 〕━━━╮
│
│ 👑 *Welcome to ${config.botName}!*
│
│ To use my commands, you must
│ first join our official channel:
│
│ ➤ ${config.channelLink}
│
│ Tap the link above, hit *Follow*,
│ then send *.help* again.
│
╰━━━━━━━━━━━━━━━━━━━━━━━╯

${config.watermark}`;
      return reply(blockMsg);
    }
  }

  // Show menu
  const exPrefix = config.prefixes[0]; // use first prefix in examples
  const menu =
`╭━━━〔 👑 *${config.botName}* 👑 〕━━━╮
│
│ 🏢 *Brand:* ${config.brandName}
│ 🔗 *Channel:* Join below ⤵️
│ ⚡ *Prefix:* Any (${config.prefixes.slice(0, 7).join(" ")})
│ 🟢 *Status:* Online
│
╰━━━━━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *⚙️ GENERAL* 〕━━━╮
│ ${exPrefix}help / ${exPrefix}menu
│ ${exPrefix}ping
│ ${exPrefix}owner
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *👥 GROUP* 〕━━━╮
│ ${exPrefix}tagall <msg>
│ ${exPrefix}hidetag <msg>
│ ${exPrefix}totag <msg>
│ ${exPrefix}kick @user
│ ${exPrefix}kickall confirm  (owner only ⚠️)
│ ${exPrefix}ban @user / ${exPrefix}unban @user
│ ${exPrefix}banlist
│ ${exPrefix}warn @user [reason]
│ ${exPrefix}warnings / ${exPrefix}unwarn @user
│ ${exPrefix}add <number>
│ ${exPrefix}promote @user / ${exPrefix}demote @user
│ ${exPrefix}listadmins
│ ${exPrefix}groupinfo / ${exPrefix}gcdesc
│ ${exPrefix}setname / ${exPrefix}setdesc
│ ${exPrefix}open / ${exPrefix}close
│ ${exPrefix}mute / ${exPrefix}unmute
│ ${exPrefix}lock <minutes>  (timer!)
│ ${exPrefix}unlock
│ ${exPrefix}antilink on/off
│ ${exPrefix}invite / ${exPrefix}revoke
│ ${exPrefix}leave
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *🤖 AI* 〕━━━╮
│ ${exPrefix}ai <question>     (works in groups!)
│ ${exPrefix}chatbot on / off  (DM auto-reply)
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *⚙️ MY SETTINGS* 〕━━━╮
│ ${exPrefix}settings         (show all)
│ ${exPrefix}public / ${exPrefix}private
│ ${exPrefix}autoonline on/off
│ ${exPrefix}autotyping on/off
│ ${exPrefix}autoview on/off  (status views)
│ ${exPrefix}antiviewonce on/off
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *👁️ VIEW-ONCE* 〕━━━╮
│ ${exPrefix}vv (reply to view-once)
│ Auto-unlock: ON
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *🎵 TIKTOK* 〕━━━╮
│ ${exPrefix}tiktok <url>
│ ${exPrefix}ttmp3 <url>
╰━━━━━━━━━━━━━━━━━━━╯

╭━━━〔 *🔧 EXTRAS* 〕━━━╮
│ ${exPrefix}welcome on / off
│ ${exPrefix}pair <number>
╰━━━━━━━━━━━━━━━━━━━╯

📢 *Follow our channel:*
${config.channelLink}

${config.watermark}`;

  // Try sending with logo
  const logoPath = path.join(__dirname, "..", "assets", "mayor-md.jpg");
  if (fs.existsSync(logoPath)) {
    try {
      const logo = fs.readFileSync(logoPath);
      await sock.sendMessage(
        jid,
        {
          image: logo,
          caption: menu,
          contextInfo: {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
              newsletterJid: ctx.entry.channelJid || "",
              newsletterName: config.brandName,
              serverMessageId: -1,
            },
            externalAdReply: {
              title: config.botName,
              body: config.watermark,
              thumbnailUrl: "",
              sourceUrl: config.channelLink,
              mediaType: 1,
              renderLargerThumbnail: false,
            },
          },
        },
        { quoted: msg }
      );
      return;
    } catch (e) {
      // fall through to text
    }
  }
  await reply(menu);
};
