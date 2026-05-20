const { downloadContentFromMessage } = require("@whiskeysockets/baileys");

// reply to a view-once message with .vv to unlock it
module.exports = async function viewonce(ctx) {
  const { sock, msg, jid, reply } = ctx;

  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quoted) {
    return reply("👉 Reply to a *view-once* message with this command.");
  }

  const vo =
    quoted?.viewOnceMessage?.message ||
    quoted?.viewOnceMessageV2?.message ||
    quoted?.viewOnceMessageV2Extension?.message ||
    quoted; // sometimes quoted is already the inner media

  const type = Object.keys(vo).find((k) =>
    ["imageMessage", "videoMessage", "audioMessage"].includes(k)
  );

  if (!type) return reply("❌ That message isn't a view-once media.");

  const mediaMsg = vo[type];
  const mediaType = type.replace("Message", "");
  const stream = await downloadContentFromMessage(mediaMsg, mediaType);

  let buffer = Buffer.from([]);
  for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);

  if (type === "imageMessage") {
    await sock.sendMessage(jid, {
      image: buffer,
      caption: `👁️ Unlocked view-once\n${mediaMsg.caption || ""}`,
    }, { quoted: msg });
  } else if (type === "videoMessage") {
    await sock.sendMessage(jid, {
      video: buffer,
      caption: `👁️ Unlocked view-once\n${mediaMsg.caption || ""}`,
    }, { quoted: msg });
  } else if (type === "audioMessage") {
    await sock.sendMessage(jid, {
      audio: buffer,
      mimetype: "audio/mp4",
      ptt: !!mediaMsg.ptt,
    }, { quoted: msg });
  }
};
