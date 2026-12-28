const {
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  getEnv,
  signPayload,
  verifyPayload,
  parseCookies,
  appendSetCookie,
  formatCookie,
  clearCookieHeader,
  timingSafeStringEqual,
  buildDiscordAvatarUrl,
  renderOAuthCallbackHtml,
} = require("../_lib/oauth");
const {
  isFirebaseAdminConfigured,
  upsertDiscordFirebaseUser,
} = require("../_lib/firebaseAdmin");

const DISCORD_TOKEN_URL = "https://discord.com/api/oauth2/token";
const DISCORD_ME_URL = "https://discord.com/api/users/@me";

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).send("Method not allowed");
    return;
  }

  const query = req.query || {};
  const error = typeof query.error === "string" ? query.error : "";
  const code = typeof query.code === "string" ? query.code : "";
  const incomingState = typeof query.state === "string" ? query.state : "";

  const cookies = parseCookies(req.headers.cookie);
  const stateCookie = cookies[STATE_COOKIE_NAME];
  appendSetCookie(res, clearCookieHeader(STATE_COOKIE_NAME));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  const statePayload = verifyPayload(stateCookie, "state");
  if (
    error ||
    !code ||
    !statePayload ||
    !timingSafeStringEqual(incomingState, statePayload.s)
  ) {
    res
      .status(400)
      .send(renderOAuthCallbackHtml(false, error || "Invalid OAuth state"));
    return;
  }

  const clientId = getEnv("DISCORD_CLIENT_ID");
  const clientSecret = getEnv("DISCORD_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .send(
        renderOAuthCallbackHtml(
          false,
          "Discord OAuth credentials are not configured on the server.",
        ),
      );
    return;
  }

  try {
    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: statePayload.r,
      }),
    });

    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || "Token exchange failed",
      );
    }

    const meResp = await fetch(DISCORD_ME_URL, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: "application/json",
      },
    });
    const profile = await meResp.json().catch(() => ({}));
    if (!meResp.ok || !profile.id) {
      throw new Error("Failed to fetch Discord user profile");
    }

    const user = {
      uid: `discord_${profile.id}`,
      discordId: profile.id,
      email: profile.email || "",
      emailVerified: Boolean(profile.verified),
      displayName: profile.global_name || profile.username || "Discord User",
      photoURL: buildDiscordAvatarUrl(profile.id, profile.avatar),
      provider: "discord",
    };

    if (isFirebaseAdminConfigured()) {
      await upsertDiscordFirebaseUser(user);
    }

    const signedSession = signPayload(
      {
        u: user,
        e: Date.now() + SESSION_TTL_MS,
      },
      "session",
    );

    if (!signedSession) {
      throw new Error("Failed to create session");
    }

    appendSetCookie(
      res,
      formatCookie(
        SESSION_COOKIE_NAME,
        signedSession,
        Math.floor(SESSION_TTL_MS / 1000),
      ),
    );
    res.status(200).send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error("Discord OAuth callback error:", err);
    res
      .status(500)
      .send(renderOAuthCallbackHtml(false, "Discord sign-in failed"));
  }
};
