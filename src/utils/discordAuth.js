export function isTrustedOAuthOrigin(origin) {
  return origin === window.location.origin;
}

export async function fetchDiscordAuthUrl() {
  const res = await fetch("/api/auth/url", { credentials: "include" });
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      `Discord auth server route unavailable (HTTP ${res.status}). Make sure the latest code and environment variables are deployed.`,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(
      data?.error || `Could not start Discord sign-in (HTTP ${res.status}).`,
    );
  }
  return data.url;
}

export async function fetchDiscordFirebaseToken() {
  const res = await fetch("/api/auth/firebase-token", {
    credentials: "include",
  });
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return { customToken: null, user: null, error: "Server route unavailable." };
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    return { customToken: null, user: null, error: null };
  }
  if (!res.ok || !data?.customToken) {
    return {
      customToken: null,
      user: null,
      error: data?.error || "Could not link Discord account with Firebase.",
    };
  }
  return { customToken: data.customToken, user: data.user || null, error: null };
}

export async function fetchDiscordSession() {
  try {
    const res = await fetch("/api/auth/status", { credentials: "include" });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;
    const data = await res.json();
    return data?.connected && data?.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function logoutDiscordSession() {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  }).catch(() => {});
}
