const {
  SESSION_COOKIE_NAME,
  parseCookies,
  verifyPayload,
} = require("../_lib/oauth");

module.exports = function handler(req, res) {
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
    res.status(200).json({ connected: false, user: null });
    return;
  }

  res.status(200).json({ connected: true, user: session.u });
};
