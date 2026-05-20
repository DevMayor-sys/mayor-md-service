const axios = require("axios");

// Free public TikTok scraper API — no key required
const TIKWM_API = "https://www.tikwm.com/api/";

async function fetchTikTok(url) {
  const res = await axios.post(
    TIKWM_API,
    { url, hd: 1 },
    { timeout: 20000, headers: { "Content-Type": "application/json" } }
  );
  if (res.data?.code !== 0) throw new Error(res.data?.msg || "TikTok API error");
  return res.data.data;
}

function extractUrl(text) {
  const match = text?.match(/https?:\/\/[^\s]*tiktok[^\s]*/i);
  return match ? match[0] : null;
}

module.exports = {
  // .tiktok <url>  — sends the no-watermark video
  video: async (ctx) => {
    const url = extractUrl(ctx.text) || extractUrl(ctx.body);
    if (!url) return ctx.reply(`👉 Usage: ${ctx.config.prefix}tiktok <tiktok url>`);

    await ctx.reply("⏳ Downloading TikTok video...");
    try {
      const data = await fetchTikTok(url);
      const videoUrl = data.hdplay || data.play;
      const videoRes = await axios.get(videoUrl, { responseType: "arraybuffer", timeout: 30000 });
      const buffer = Buffer.from(videoRes.data);

      const caption =
        `🎬 *TikTok Download*\n` +
        `👤 @${data.author?.unique_id || data.author?.nickname || "unknown"}\n` +
        `📝 ${data.title || ""}\n` +
        `❤️ ${data.digg_count || 0}  💬 ${data.comment_count || 0}  🔁 ${data.share_count || 0}`;

      await ctx.sock.sendMessage(
        ctx.jid,
        { video: buffer, caption, mimetype: "video/mp4" },
        { quoted: ctx.msg }
      );
    } catch (e) {
      await ctx.reply(`❌ Download failed: ${e.message}`);
    }
  },

  // .ttmp3 <url>  — sends just the audio
  audio: async (ctx) => {
    const url = extractUrl(ctx.text) || extractUrl(ctx.body);
    if (!url) return ctx.reply(`👉 Usage: ${ctx.config.prefix}ttmp3 <tiktok url>`);

    await ctx.reply("⏳ Extracting TikTok audio...");
    try {
      const data = await fetchTikTok(url);
      const audioUrl = data.music || data.music_info?.play;
      if (!audioUrl) return ctx.reply("❌ No audio found in that TikTok.");
      const audioRes = await axios.get(audioUrl, { responseType: "arraybuffer", timeout: 30000 });
      const buffer = Buffer.from(audioRes.data);

      await ctx.sock.sendMessage(
        ctx.jid,
        { audio: buffer, mimetype: "audio/mp4", ptt: false },
        { quoted: ctx.msg }
      );
    } catch (e) {
      await ctx.reply(`❌ Download failed: ${e.message}`);
    }
  },
};
