export function isTrustedOAuthOrigin(origin) {
  return origin === window.location.origin;
}

export async function fetchDiscordAuthUrl() {
  const res = await fetch('/api/auth/url', { credentials: 'include' });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `Discord auth endpoint unavailable (HTTP ${res.status}). Make sure the latest backend changes and Discord environment variables are deployed.`,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || `Could not start Discord sign-in (HTTP ${res.status}).`);
  }
  return data.url;
}

export async function fetchDiscordSession() {
  try {
    const res = await fetch('/api/auth/status', { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.connected && data?.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function logoutDiscordSession() {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Could not sign out of Discord session.');
  }
}
