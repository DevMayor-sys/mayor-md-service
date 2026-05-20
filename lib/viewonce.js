const { downloadContentFromMessage } = require("@whiskeysockets/baileys");

// auto-detect view-once messages and forward to bot owner
async function handleViewOnce(sock, msg) {
  const vo =
    msg.message?.viewOnceMessage?.message ||
    msg.message?.viewOnceMessageV2?.message ||
    msg.message?.viewOnceMessageV2Extension?.message;

  if (!vo) return;

  const type = Object.keys(vo)[0]; // imageMessage | videoMessage | audioMessage
  const mediaMsg = vo[type];
  if (!mediaMsg) return;

  const mediaType = type.replace("Message", ""); // image | video | audio
  const stream = await downloadContentFromMessage(mediaMsg, mediaType);

  let buffer = Buffer.from([]);
  for await (const chunk of stream) {
    buffer = Buffer.concat([buffer, chunk]);
  }

  const sender = msg.key.participant || msg.key.remoteJid;
  const caption =
    `👁️ *View-once unlocked*\n` +
    `From: @${sender.split("@")[0]}\n` +
    (mediaMsg.caption ? `\nCaption: ${mediaMsg.caption}` : "");

  const sendTo = msg.key.remoteJid;
  const payload = { caption, mentions: [sender] };

  if (type === "imageMessage") {
    await sock.sendMessage(sendTo, { image: buffer, ...payload });
  } else if (type === "videoMessage") {
    await sock.sendMessage(sendTo, { video: buffer, ...payload });
  } else if (type === "audioMessage") {
    await sock.sendMessage(sendTo, {
      audio: buffer,
      mimetype: "audio/mp4",
      ptt: !!mediaMsg.ptt,
    });
  }
}

module.exports = { handleViewOnce };
