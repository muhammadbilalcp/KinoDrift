const {
  SESSION_COOKIE_NAME,
  appendSetCookie,
  clearCookieHeader,
  isAllowedOrigin,
} = require("../_lib/oauth");

module.exports = function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: "Forbidden origin" });
    return;
  }

  appendSetCookie(res, clearCookieHeader(SESSION_COOKIE_NAME));
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ ok: true });
};
