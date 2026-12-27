// Public Discord Application Client ID (safe for client-side use; no Client Secret is ever used here)
export const DISCORD_CLIENT_ID = "1586600844160139387";

const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const DISCORD_ME_URL = "https://discord.com/api/users/@me";
const DISCORD_SCOPE = "identify email";
const STATE_STORAGE_KEY = "kd_discord_oauth_state";
const USER_STORAGE_KEY = "kd_discord_user";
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

function consumeExpectedState(incomingState) {
  if (!incomingState) return false;
  let stored = null;
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY); // Single-use
    if (raw) stored = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!stored || typeof stored.state !== "string" || typeof stored.createdAt !== "number") {
    return false;
  }
  if (Date.now() - stored.createdAt > STATE_TTL_MS) return false;
  return constantTimeEqual(incomingState, stored.state);
}

export function createDiscordAuthorizeUrl() {
  const state = generateStateToken();
  try {
    localStorage.setItem(
      STATE_STORAGE_KEY,
      JSON.stringify({ state, createdAt: Date.now() }),
    );
  } catch {
    throw new Error("Browser storage is unavailable. Please enable local storage and try again.");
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

export function hasDiscordCallbackHash() {
  if (typeof window === "undefined") return false;
  const hash = window.location.hash;
  if (!hash || hash.length < 2) return false;
  const params = new URLSearchParams(hash.slice(1));
  return params.has("access_token") || (params.has("error") && params.has("state"));
}

export async function consumeDiscordCallbackHash() {
  if (!hasDiscordCallbackHash()) return { handled: false };

  const params = new URLSearchParams(window.location.hash.slice(1));
  // Scrub the token/error fragment from the URL bar immediately
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );

  const error = params.get("error");
  const errorDesc = params.get("error_description");
  const accessToken = params.get("access_token");
  const incomingState = params.get("state");

  const validState = consumeExpectedState(incomingState);
  if (error) {
    return {
      handled: true,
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
      user: null,
      error: "Discord sign-in check failed (invalid or expired state). Please try again.",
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

    const user = {
      uid: `discord_${profile.id}`,
      discordId: profile.id,
      email: profile.email || "",
      displayName: profile.global_name || profile.username || "Discord User",
      photoURL: buildDiscordAvatarUrl(profile.id, profile.avatar),
      provider: "discord",
    };

    // Persist only minimal safe profile info (never store the Discord access token)
    saveStoredDiscordUser(user);
    return { handled: true, user, error: null };
  } catch (err) {
    return {
      handled: true,
      user: null,
      error: err?.message || "Discord sign-in failed. Please try again.",
    };
  }
}

export async function fetchDiscordSession() {
  return getStoredDiscordUser();
}

export async function logoutDiscordSession() {
  try {
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(STATE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
