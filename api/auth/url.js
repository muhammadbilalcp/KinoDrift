const crypto = require("node:crypto");
const {
  STATE_COOKIE_NAME,
  STATE_TTL_MS,
  getEnv,
  signPayload,
  appendSetCookie,
  formatCookie,
  getDiscordRedirectUri,
} = require("../_lib/oauth");

const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const DISCORD_SCOPE = "identify email";

module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const clientId = getEnv("DISCORD_CLIENT_ID");
  const clientSecret = getEnv("DISCORD_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        "Discord OAuth credentials (DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET) are not configured on the server.",
    });
    return;
  }

  const state = crypto.randomBytes(32).toString("hex");
  const redirectUri = getDiscordRedirectUri(req);
  const signedState = signPayload(
    {
      s: state,
      r: redirectUri,
      e: Date.now() + STATE_TTL_MS,
    },
    "state",
  );

  if (!signedState) {
    res.status(500).json({ error: "Failed to initialize OAuth state." });
    return;
  }

  appendSetCookie(
    res,
    formatCookie(STATE_COOKIE_NAME, signedState, Math.floor(STATE_TTL_MS / 1000)),
  );
  res.setHeader("Cache-Control", "no-store");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DISCORD_SCOPE,
    state,
  });

  res.status(200).json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
};
