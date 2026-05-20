const { handleChatbot, askGroq } = require("../lib/chatbot");
const config = require("../config");

// .ai <message>           — one-off AI reply (works anywhere)
// .chatbot on             — auto-reply in this chat (DMs: all msgs, groups: only when mentioned/replied)
// .chatbot all            — group chaos mode: reply to EVERY message (owner only)
// .chatbot off            — disable in current chat
// .chatbot status         — show current state
module.exports = async function chatbotCmd(ctx) {
  const { text, jid, state, reply, isGroup, isOwner, args } = ctx;
  const sub = (args[0] || "").toLowerCase();

  // Toggle subcommands
  if (sub === "on") {
    state.chatbotEnabled.add(jid);
    state.chatbotAllMode?.delete?.(jid); // turn off chaos mode if it was on
    return reply(
      isGroup
        ? `🤖 Chatbot *enabled* for this group.\n` +
          `I'll reply when *mentioned (@${ctx.entry.phone})* or when someone *replies to me*.\n\n` +
          `For chaos mode (reply to EVERY message), use *.chatbot all* (owner only).\n\n${config.watermark}`
        : `🤖 Chatbot *enabled* in this chat.\nJust type and I'll reply.\n\n${config.watermark}`,
    );
  }

  if (sub === "all" || sub === "chaos") {
    if (!isOwner) {
      return reply(`⛔ Chaos mode is owner-only (it can get loud).\n\n${config.watermark}`);
    }
    if (!isGroup) {
      return reply(`💡 Chaos mode is only for groups. Use *.chatbot on* in DMs.\n\n${config.watermark}`);
    }
    state.chatbotEnabled.add(jid);
    if (!state.chatbotAllMode) state.chatbotAllMode = new Set();
    state.chatbotAllMode.add(jid);
    return reply(
      `💀 *CHAOS MODE ACTIVATED* 💀\n` +
      `I'll reply to *every single message* in this group.\n` +
      `Use *.chatbot off* to stop me.\n\n${config.watermark}`,
    );
  }

  if (sub === "off") {
    state.chatbotEnabled.delete(jid);
    state.chatbotAllMode?.delete?.(jid);
    return reply(`🛑 Chatbot *disabled* for this chat.\n\n${config.watermark}`);
  }

  if (sub === "status") {
    const on = state.chatbotEnabled.has(jid);
    const chaos = state.chatbotAllMode?.has?.(jid);
    return reply(
      `🤖 Chatbot here: *${on ? (chaos ? "CHAOS MODE 💀" : "ON") : "OFF"}*\n\n${config.watermark}`,
    );
  }

  // Default — treat as one-off .ai question (.ai <message>)
  if (!text) {
    return reply(
      `❓ *Usage:*\n` +
      `• *.ai <your question>* — quick reply\n` +
      `• *.chatbot on* — auto-reply in this chat\n` +
      `• *.chatbot all* — group chaos mode (owner)\n` +
      `• *.chatbot off* — stop\n` +
      `• *.chatbot status* — check\n\n` +
      `Example: *.ai who's your daddy?*\n\n${config.watermark}`
    );
  }

  if (!config.groqApiKey) {
    return reply(
      `⚠️ AI is not configured.\nBot owner: set GROQ_API_KEY env var.\n\n${config.watermark}`,
    );
  }

  try {
    const ans = await askGroq(text, jid);
    await reply(`🤖 ${ans}\n\n_${config.watermark}_`);
  } catch (e) {
    await reply(`⚠️ AI error: ${e.message}\n\n${config.watermark}`);
  }
};
