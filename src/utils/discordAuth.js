// Public Discord Application IDs (safe for frontend use; ZERO secrets or bot tokens)
export const DISCORD_CLIENT_ID = "1586600844160139387";
export const DISCORD_GUILD_ID = "1583066541346263163";
export const DISCORD_INVITE_URL = "https://discord.com/invite/KjMvJYnnM8";

const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const DISCORD_ME_URL = "https://discord.com/api/v10/users/@me";
const DISCORD_GUILDS_URL = "https://discord.com/api/v10/users/@me/guilds";
const DISCORD_SCOPE = "identify email guilds";
const STATE_STORAGE_KEY = "kd_discord_oauth_state";
const USER_STORAGE_KEY = "kd_discord_user";
const TOKEN_STORAGE_KEY = "kd_discord_session_token";
const MEMBER_STORAGE_KEY = "kd_discord_guild_member";
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function isTrustedOAuthOrigin(origin) {
  return origin === window.location.origin;
}

function generateStateToken() {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function buildDiscordAvatarUrl(id, avatar) {
  if (!avatar) return "";
  const ext = avatar.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(id)}/${encodeURIComponent(avatar)}.${ext}?size=128`;
}

function getRedirectUri() {
  return `${window.location.origin}/`;
}

function saveStoredDiscordUser(user) {
  try {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredDiscordUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.provider !== "discord" || !parsed.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSessionAccessToken(token) {
  if (!token) return;
  try {
    // Keep token tab-scoped in sessionStorage (and localStorage only while tab sync finishes via opener polling)
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

function getSessionAccessToken() {
  try {
    return (
      localStorage.getItem(TOKEN_STORAGE_KEY) ||
      sessionStorage.getItem(TOKEN_STORAGE_KEY) ||
      ""
    );
  } catch {
    return "";
  }
}

function clearSessionAccessToken() {
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function saveGuildMemberStatus(isMember) {
  try {
    localStorage.setItem(MEMBER_STORAGE_KEY, isMember ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}

function consumeExpectedState(incomingState) {
  if (!incomingState) return { valid: false, mode: "signin" };
  let stored = null;
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY); // Single-use
    if (raw) stored = JSON.parse(raw);
  } catch {
    return { valid: false, mode: "signin" };
  }
  if (
    !stored ||
    typeof stored.state !== "string" ||
    typeof stored.createdAt !== "number"
  ) {
    return { valid: false, mode: "signin" };
  }
  if (Date.now() - stored.createdAt > STATE_TTL_MS) {
    return { valid: false, mode: stored.mode === "verify" ? "verify" : "signin" };
  }
  return {
    valid: constantTimeEqual(incomingState, stored.state),
    mode: stored.mode === "verify" ? "verify" : "signin",
  };
}

export function createDiscordAuthorizeUrl(mode = "signin") {
  const safeMode = mode === "verify" ? "verify" : "signin";
  const state = generateStateToken();
  try {
    localStorage.setItem(
      STATE_STORAGE_KEY,
      JSON.stringify({ state, mode: safeMode, createdAt: Date.now() }),
    );
  } catch {
    throw new Error(
      "Browser storage is unavailable. Please enable local storage and try again.",
    );
  }

  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    response_type: "token",
    redirect_uri: getRedirectUri(),
    scope: DISCORD_SCOPE,
    state,
  });
  return `${DISCORD_AUTHORIZE_URL}?${params.toString()}`;
}

/**
 * Checks in real time whether the logged-in Discord user is currently inside DISCORD_GUILD_ID
 * using Discord's GET /users/@me/guilds endpoint (zero Bot Token / zero Vercel env vars needed).
 */
export async function checkDiscordMembership(explicitToken = "") {
  const token = explicitToken || getSessionAccessToken();
  if (!token) {
    saveGuildMemberStatus(false);
    return {
      isMember: false,
      needsReauth: true,
      error: null,
    };
  }

  try {
    const res = await fetch(DISCORD_GUILDS_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (res.status === 401 || res.status === 403) {
      clearSessionAccessToken();
      saveGuildMemberStatus(false);
      return {
        isMember: false,
        needsReauth: true,
        error: "Discord verification expired. Click Verify with Discord to check again.",
      };
    }

    if (res.status === 429) {
      return {
        isMember: false,
        needsReauth: false,
        error: "Discord is rate-limiting checks right now. Wait a few seconds and click Verify Membership.",
      };
    }

    if (!res.ok) {
      return {
        isMember: false,
        needsReauth: false,
        error: `Could not verify Discord server membership (HTTP ${res.status}).`,
      };
    }

    const guilds = await res.json();
    const isMember =
      Array.isArray(guilds) &&
      guilds.some((g) => g && String(g.id) === DISCORD_GUILD_ID);
    saveGuildMemberStatus(isMember);
    return {
      isMember,
      needsReauth: false,
      error: null,
    };
  } catch {
    return {
      isMember: false,
      needsReauth: false,
      error: "Unable to reach Discord right now. Please try again.",
    };
  }
}

export function hasDiscordCallbackHash() {
  if (typeof window === "undefined") return false;
  const hash = window.location.hash;
  if (!hash || hash.length < 2) return false;
  const params = new URLSearchParams(hash.slice(1));
  return (
    params.has("access_token") || (params.has("error") && params.has("state"))
  );
}

export async function consumeDiscordCallbackHash() {
  if (!hasDiscordCallbackHash()) return { handled: false };

  const params = new URLSearchParams(window.location.hash.slice(1));
  // Immediately scrub the token/error fragment from the URL bar
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );

  const error = params.get("error");
  const errorDesc = params.get("error_description");
  const accessToken = params.get("access_token");
  const incomingState = params.get("state");

  const { valid: validState, mode } = consumeExpectedState(incomingState);
  if (error) {
    return {
      handled: true,
      mode,
      user: null,
      error:
        error === "access_denied"
          ? "Discord sign-in was cancelled."
          : errorDesc || "Discord sign-in failed.",
    };
  }
  if (!accessToken || !validState) {
    return {
      handled: true,
      mode,
      user: null,
      error:
        "Discord sign-in check failed (invalid or expired state). Please try again.",
    };
  }

  try {
    const resp = await fetch(DISCORD_ME_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
    if (!resp.ok) {
      throw new Error("Could not load your Discord profile.");
    }
    const profile = await resp.json();
    if (!profile?.id) {
      throw new Error("Invalid Discord profile response.");
    }

    saveSessionAccessToken(accessToken);
    const membership = await checkDiscordMembership(accessToken);

    const user = {
      uid: `discord_${profile.id}`,
      discordId: profile.id,
      email: profile.email || "",
      displayName: profile.global_name || profile.username || "Discord User",
      photoURL: buildDiscordAvatarUrl(profile.id, profile.avatar),
      provider: "discord",
    };

    saveStoredDiscordUser(user);

    return {
      handled: true,
      mode,
      user,
      isMember: membership.isMember,
      error: null,
    };
  } catch (err) {
    return {
      handled: true,
      mode,
      user: null,
      error: err?.message || "Discord sign-in failed. Please try again.",
    };
  }
}

export async function fetchDiscordSession() {
  return getStoredDiscordUser();
}

export async function logoutDiscordSession() {
  clearSessionAccessToken();
  try {
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY);
    localStorage.removeItem(MEMBER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
