// Checks if a user follows the Mayor-MD WhatsApp channel
const config = require("../config");

// Per-bot cache: { phone: { channelJid, lastCheck, follows: Set<jid> } }
const cache = new Map();
const CACHE_TTL = 60 * 1000; // re-check every 60s

// Get the channel JID from the invite code (called once per bot, then cached)
async function resolveChannelJid(sock, phone) {
  let entry = cache.get(phone);
  if (entry?.channelJid) return entry.channelJid;

  try {
    const meta = await sock.newsletterMetadata("invite", config.channelInviteCode);
    const jid = meta?.id;
    if (!jid) throw new Error("No channel ID returned");
    cache.set(phone, { channelJid: jid, follows: new Set(), lastCheck: 0 });
    return jid;
  } catch (e) {
    console.log(`[${phone}] couldn't resolve channel JID: ${e.message}`);
    return null;
  }
}

// Check if a user is currently following the channel.
// Returns: { follows: bool, channelLink: string, error: string|null }
async function checkFollow(sock, phone, userJid) {
  if (!config.forceChannelFollow) {
    return { follows: true, channelLink: config.channelLink, error: null };
  }

  const channelJid = await resolveChannelJid(sock, phone);
  if (!channelJid) {
    // can't check — soft fail (let them use the bot anyway)
    return { follows: true, channelLink: config.channelLink, error: "check_failed" };
  }

  let entry = cache.get(phone);
  if (!entry) entry = { channelJid, follows: new Set(), lastCheck: 0 };

  // refresh follower list if cache stale
  if (Date.now() - entry.lastCheck > CACHE_TTL) {
    try {
      // Baileys API: get subscribers/followers of a newsletter
      const subs = await sock.newsletterFetchSubscribers?.(channelJid, 1000).catch(() => null);
      if (subs && Array.isArray(subs)) {
        entry.follows = new Set(subs.map((s) => s.id || s));
      }
      entry.lastCheck = Date.now();
      cache.set(phone, entry);
    } catch (e) {
      // API unavailable — soft fail
      return { follows: true, channelLink: config.channelLink, error: "api_unavailable" };
    }
  }

  const userPhone = userJid.split("@")[0];
  const follows =
    entry.follows.has(userJid) ||
    [...entry.follows].some((j) => j.split("@")[0] === userPhone);

  return { follows, channelLink: config.channelLink, error: null };
}

module.exports = { checkFollow, resolveChannelJid };
