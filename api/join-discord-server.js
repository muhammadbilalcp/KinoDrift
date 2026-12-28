const { getEnv, isAllowedOrigin } = require("./_lib/oauth");

const DISCORD_API_BASE = "https://discord.com/api/v10";
const SNOWFLAKE_RE = /^\d{17,20}$/;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ joined: false, error: "Method not allowed" });
    return;
  }

  res.setHeader("Cache-Control", "no-store");

  if (!isAllowedOrigin(req)) {
    res.status(403).json({ joined: false, error: "Forbidden origin" });
    return;
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const discordId = typeof body.discordId === "string" ? body.discordId.trim() : "";
  const accessToken =
    typeof body.accessToken === "string" ? body.accessToken.trim() : "";

  if (!SNOWFLAKE_RE.test(discordId) || !accessToken) {
    res.status(400).json({
      joined: false,
      error: "Missing valid discordId or access token.",
    });
    return;
  }

  const botToken = getEnv("DISCORD_BOT_TOKEN");
  const guildId = getEnv("DISCORD_GUILD_ID");
  if (!botToken || !guildId) {
    res.status(500).json({
      joined: false,
      error:
        "Discord auto-join is not configured on the server (set DISCORD_BOT_TOKEN and DISCORD_GUILD_ID in Environment Variables).",
    });
    return;
  }
  if (!SNOWFLAKE_RE.test(guildId)) {
    res.status(500).json({
      joined: false,
      error: "DISCORD_GUILD_ID is not a valid Discord server ID.",
    });
    return;
  }

  try {
    // Verify the access token genuinely belongs to discordId before adding to the server
    const meResp = await fetch(`${DISCORD_API_BASE}/users/@me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    if (!meResp.ok) {
      res.status(401).json({
        joined: false,
        error: "Invalid Discord access token.",
      });
      return;
    }
    const me = await meResp.json().catch(() => ({}));
    if (!me || me.id !== discordId) {
      res.status(403).json({
        joined: false,
        error: "Discord token does not match the provided Discord user ID.",
      });
      return;
    }

    const joinResp = await fetch(
      `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(discordId)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${botToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ access_token: accessToken }),
      },
    );

    if (joinResp.status === 201 || joinResp.status === 204) {
      res.status(200).json({
        joined: true,
        alreadyMember: joinResp.status === 204,
      });
      return;
    }

    if (joinResp.status === 401 || joinResp.status === 403) {
      res.status(500).json({
        joined: false,
        error:
          "Discord Bot cannot add members. Make sure it is in your server with Create Instant Invite permission and a valid DISCORD_BOT_TOKEN.",
      });
      return;
    }

    res.status(500).json({
      joined: false,
      error: `Could not add user to Discord server (HTTP ${joinResp.status}).`,
    });
  } catch (err) {
    console.error("join-discord-server error:", err);
    res.status(500).json({
      joined: false,
      error: "Unable to reach Discord API right now. Please try again.",
    });
  }
};
