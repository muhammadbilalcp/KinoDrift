const crypto = require("node:crypto");

const STATE_COOKIE_NAME = "kd_oauth_state";
const SESSION_COOKIE_NAME = "kd_oauth_session";
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getEnv(name) {
  return typeof process.env[name] === "string" ? process.env[name].trim() : "";
}

function getSigningKey(purpose) {
  const secret = getEnv("SESSION_SECRET") || getEnv("DISCORD_CLIENT_SECRET");
  if (!secret) return null;
  return crypto
    .createHash("sha256")
    .update(`kinodrift:${purpose}:${secret}`, "utf8")
    .digest();
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(str) {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64").toString("utf8");
}

function signPayload(payload, purpose) {
  const key = getSigningKey(purpose);
  if (!key) return null;
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(
    crypto.createHmac("sha256", key).update(encoded, "utf8").digest(),
  );
  return `${encoded}.${sig}`;
}

function verifyPayload(token, purpose) {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const key = getSigningKey(purpose);
  if (!key) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac("sha256", key).update(encoded, "utf8").digest(),
  );
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const actualBuf = Buffer.from(sig, "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded));
    if (!parsed || typeof parsed.e !== "number" || parsed.e <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function appendSetCookie(res, cookieValue) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", [cookieValue]);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, cookieValue]);
  } else {
    res.setHeader("Set-Cookie", [String(existing), cookieValue]);
  }
}

function formatCookie(name, value, maxAgeSeconds) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Max-Age=${maxAgeSeconds}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=None",
  ].join("; ");
}

function clearCookieHeader(name) {
  return formatCookie(name, "", 0);
}

function getRequestOrigin(req) {
  const configuredAppUrl = getEnv("APP_URL");
  if (configuredAppUrl) {
    try {
      return new URL(configuredAppUrl).origin;
    } catch {
      // Fall through to forwarded host header
    }
  }
  const rawHost = String(
    req.headers["x-forwarded-host"] || req.headers.host || "",
  )
    .split(",")[0]
    .trim();
  const rawProto = String(req.headers["x-forwarded-proto"] || "https")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (!rawHost) return "";
  const isLocal =
    rawHost.startsWith("localhost") || rawHost.startsWith("127.0.0.1");
  const proto = isLocal && rawProto === "http" ? "http" : "https";
  try {
    return new URL(`${proto}://${rawHost}`).origin;
  } catch {
    return "";
  }
}

function getDiscordRedirectUri(req) {
  const explicit = getEnv("DISCORD_REDIRECT_URI");
  if (explicit) return explicit;
  const origin = getRequestOrigin(req);
  if (!origin) return "https://kinodrift.vercel.app/";
  const host = new URL(origin).hostname.toLowerCase();
  if (host === "kinodrift.vercel.app") {
    return "https://kinodrift.vercel.app/";
  }
  return `${origin}/auth/callback`;
}

function isAllowedOrigin(req) {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== "string") return false;
  const expected = getRequestOrigin(req);
  if (expected && originHeader === expected) return true;
  if (originHeader === "https://kinodrift.vercel.app") return true;
  return false;
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function buildDiscordAvatarUrl(id, avatar) {
  if (!avatar) return "";
  const ext = avatar.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(id)}/${encodeURIComponent(avatar)}.${ext}?size=128`;
}

function renderOAuthCallbackHtml(success, errorMessage) {
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS" }
    : { type: "OAUTH_AUTH_ERROR", error: errorMessage || "Authentication failed" };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText = success
    ? "Authentication successful. This window will close automatically."
    : "Authentication failed. You can close this window and try again.";

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Discord Sign-In</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#090b10;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

module.exports = {
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  STATE_TTL_MS,
  SESSION_TTL_MS,
  getEnv,
  signPayload,
  verifyPayload,
  parseCookies,
  appendSetCookie,
  formatCookie,
  clearCookieHeader,
  getDiscordRedirectUri,
  isAllowedOrigin,
  timingSafeStringEqual,
  buildDiscordAvatarUrl,
  renderOAuthCallbackHtml,
};
