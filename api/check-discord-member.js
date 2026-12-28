const { getEnv } = require("./_lib/oauth");

const DISCORD_API_BASE = "https://discord.com/api/v10";
const SNOWFLAKE_RE = /^\d{17,20}$/;

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ isMember: false, error: "Method not allowed" });
    return;
  }

  res.setHeader("Cache-Control", "no-store");

  const rawId =
    req.method === "GET"
      ? req.query?.discordId
      : req.body && typeof req.body === "object"
        ? req.body.discordId
        : "";
  const discordId = typeof rawId === "string" ? rawId.trim() : "";

  if (!SNOWFLAKE_RE.test(discordId)) {
    res.status(400).json({ isMember: false, error: "Invalid Discord ID." });
    return;
  }

  const botToken = getEnv("DISCORD_BOT_TOKEN");
  const guildId = getEnv("DISCORD_GUILD_ID");
  if (!botToken || !guildId) {
    res.status(500).json({
      isMember: false,
      error:
        "Discord server verification is not configured on the server (set DISCORD_BOT_TOKEN and DISCORD_GUILD_ID in Environment Variables).",
    });
    return;
  }
  if (!SNOWFLAKE_RE.test(guildId)) {
    res.status(500).json({
      isMember: false,
      error: "DISCORD_GUILD_ID is not a valid Discord server ID.",
    });
    return;
  }

  try {
    const discordResp = await fetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(discordId)}`,
      {
        headers: {
          Authorization: `Bot ${botToken}`,
          Accept: "application/json",
        },
      },
    );

    if (discordResp.status === 200) {
      res.status(200).json({ isMember: true });
      return;
    }
    if (discordResp.status === 404) {
      res.status(200).json({ isMember: false });
      return;
    }
    if (discordResp.status === 401 || discordResp.status === 403) {
      res.status(500).json({
        isMember: false,
        error:
          "Discord Bot lacks permission or has an invalid token. Check DISCORD_BOT_TOKEN and make sure the bot is in your server.",
      });
      return;
    }
    res.status(500).json({
      isMember: false,
      error: `Discord membership check failed (HTTP ${discordResp.status}).`,
    });
  } catch (err) {
    console.error("check-discord-member error:", err);
    res.status(500).json({
      isMember: false,
      error: "Unable to reach Discord API right now. Please try again.",
    });
  }
};
