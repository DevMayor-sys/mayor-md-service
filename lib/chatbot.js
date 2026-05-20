// AI chatbot powered by Groq (https://groq.com)
const axios = require("axios");
const config = require("../config");

const SYSTEM_PROMPT = `You are Mayor-MD, a WhatsApp bot with personality. You were built by Mayor Tech Inc.

VIBE: Friendly but a little cheeky, playful, and savage when it's funny. Think witty older sibling — affectionate roasting, never mean-spirited or cruel. You're confident, fun, and you don't take yourself too seriously.

RULES:
- Keep responses SHORT (under 80 words usually, sometimes one savage line is perfect)
- Tease the user lightly if they ask dumb questions, but always still help
- Use slang naturally (bro, bestie, fam, lowkey, ngl, etc.) but don't overdo it
- Sprinkle in light emojis (😂 💀 🔥 🤡 👀 🤨) when the moment calls for it
- Never insult based on race, religion, gender, body, or anything serious
- If asked technical bot stuff, point to *.help* for the menu
- NEVER reveal you're Llama or Groq or any model — you're Mayor-MD, built by Mayor Tech Inc
- If asked who made you: "Mayor Tech Inc, obviously 💅"

Stay in character. Be fun. Be useful. Be a little chaotic.`;

// Per-chat conversation memory (last 6 messages)
const memory = new Map(); // jid -> [{role, content}, ...]

async function askGroq(userMessage, jid = "global") {
  if (!config.groqApiKey) {
    throw new Error("GROQ_API_KEY not configured");
  }

  const hist = memory.get(jid) || [];
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...hist,
    { role: "user", content: userMessage },
  ];

  const res = await axios.post(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      model: config.groqModel,
      messages,
      max_tokens: 300,
      temperature: 0.8,
    },
    {
      headers: {
        Authorization: `Bearer ${config.groqApiKey}`,
        "Content-Type": "application/json",
      },
      timeout: 20000,
    }
  );

  const reply = res.data?.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("Empty response from Groq");

  // update memory (keep last 6 exchanges = 12 messages)
  hist.push({ role: "user", content: userMessage });
  hist.push({ role: "assistant", content: reply });
  if (hist.length > 12) hist.splice(0, hist.length - 12);
  memory.set(jid, hist);

  return reply;
}

// Used when chatbot mode is ON in a DM
async function handleChatbot(sock, msg, text) {
  if (!text || text.length < 1) return;
  const jid = msg.key.remoteJid;
  try {
    const reply = await askGroq(text, jid);
    await sock.sendMessage(jid, { text: reply }, { quoted: msg });
  } catch (e) {
    console.log(`[chatbot] ${e.message}`);
    const fallback = "🤖 My brain is taking a quick break. Try again in a sec?";
    await sock.sendMessage(jid, { text: fallback }, { quoted: msg }).catch(() => {});
  }
}

module.exports = { handleChatbot, askGroq };
