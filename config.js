// Mayor-MD Service config — env-var driven for production
module.exports = {
  // Branding
  botName: "Mayor-MD",
  brandName: "MAYOR TECH INC",
  watermark: "𝙿𝙾𝚆𝙴𝚁𝙴𝙳 𝙱𝚈 𝙼𝙰𝚈𝙾𝚁 𝚃𝙴𝙲𝙷 𝙸𝙽𝙲",

  // Accepted prefixes — any single one of these triggers the bot
  prefixes: ["/", ".", "!", "#", "?", ",", ";", "*", "$", "+", "&", "-", "%", ":"],

  // WhatsApp Channel
  channelInviteCode: process.env.CHANNEL_INVITE || "0029Vb84NAUFXUui0ueD3H1O",
  channelLink: process.env.CHANNEL_LINK || "https://whatsapp.com/channel/0029Vb84NAUFXUui0ueD3H1O",
  forceChannelFollow: process.env.FORCE_CHANNEL !== "false",

  // Master owner — your number(s), comma-separated, country code, no +
  masterOwner: (process.env.MASTER_OWNER || "").split(",").map((s) => s.trim()).filter(Boolean),

  // Admin panel
  adminUser: process.env.ADMIN_USER || "admin",
  adminPass: process.env.ADMIN_PASS || "changeme",
  sessionSecret: process.env.SESSION_SECRET || "mayor-md-default-secret-change-this",

  // Service
  port: process.env.PORT || 3000,
  publicUrl: process.env.PUBLIC_URL || "",
  maxBots: parseInt(process.env.MAX_BOTS || "100", 10),
  acceptSignups: process.env.ACCEPT_SIGNUPS !== "false",

  // AI — Groq (https://console.groq.com/keys)
  groqApiKey: process.env.GROQ_API_KEY || "",
  groqModel: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",

  // Features
  features: {
    autoOnline: true,
    autoReadStatus: false,
    autoTypingOnReply: true,
    antiViewOnce: true,
    chatbot: false,
    hintOnWrongPrefix: true, // DMs only
  },

  chatbotGroups: [],
};
