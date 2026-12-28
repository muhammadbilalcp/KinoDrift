const {
  SESSION_COOKIE_NAME,
  parseCookies,
  verifyPayload,
} = require("../_lib/oauth");
const {
  isFirebaseAdminConfigured,
  upsertDiscordFirebaseUser,
} = require("../_lib/firebaseAdmin");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  res.setHeader("Cache-Control", "no-store");
  const cookies = parseCookies(req.headers.cookie);
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  const session = verifyPayload(sessionCookie, "session");

  if (!session || !session.u || !session.u.uid) {
    res.status(401).json({ error: "No active Discord session." });
    return;
  }

  if (!isFirebaseAdminConfigured()) {
    res.status(500).json({
      error:
        "FIREBASE_SERVICE_ACCOUNT_KEY is not configured in environment variables.",
    });
    return;
  }

  try {
    const customToken = await upsertDiscordFirebaseUser(session.u);
    res.status(200).json({ customToken, user: session.u });
  } catch (err) {
    console.error("Failed to mint Firebase custom token:", err);
    res.status(500).json({
      error: "Failed to link Discord account with Firebase.",
    });
  }
};
