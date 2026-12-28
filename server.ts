import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
} from './server/oauthHelpers.ts';
import type { DiscordSessionUser } from './server/oauthHelpers.ts';

const require = createRequire(import.meta.url);
const {
  isFirebaseAdminConfigured,
  upsertDiscordFirebaseUser,
} = require('./api/_lib/firebaseAdmin.js') as {
  isFirebaseAdminConfigured: () => boolean;
  upsertDiscordFirebaseUser: (user: DiscordSessionUser) => Promise<string>;
};
const checkDiscordMemberHandler = require('./api/check-discord-member.js') as express.RequestHandler;
const joinDiscordServerHandler = require('./api/join-discord-server.js') as express.RequestHandler;

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_ME_URL = 'https://discord.com/api/users/@me';
const DISCORD_SCOPE = 'identify email';

const app = express();
// Trust upstream reverse proxy so Secure cookies work behind TLS termination
app.set('trust proxy', 1);
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function buildDiscordAvatarUrl(
  id: string,
  avatar: string | null | undefined,
): string {
  if (!avatar) return '';
  const ext = avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(id)}/${encodeURIComponent(avatar)}.${ext}?size=128`;
}

// 1. Return Discord's authorization URL and set browser-bound state nonce cookie
app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['DISCORD_CLIENT_ID'];
  const clientSecret = process.env['DISCORD_CLIENT_SECRET'];
  if (!clientId || !clientSecret) {
    res.status(500).json({
      error:
        'Discord OAuth credentials (DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET) are not configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: DISCORD_SCOPE,
    state,
  });
  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. Callback handler - register BOTH with and without trailing slash
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error =
    typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code =
    typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state =
    typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  const clientId = process.env['DISCORD_CLIENT_ID'] || '';
  const clientSecret = process.env['DISCORD_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Discord OAuth credentials are not configured on the server.',
        ),
      );
    return;
  }

  try {
    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || 'Token exchange failed',
      );
    }

    const meResp = await fetch(DISCORD_ME_URL, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });
    const profile = (await meResp.json()) as {
      id?: string;
      username?: string;
      global_name?: string | null;
      email?: string | null;
      verified?: boolean;
      avatar?: string | null;
    };
    if (!meResp.ok || !profile.id) {
      throw new Error('Failed to fetch Discord user profile');
    }

    const user: DiscordSessionUser = {
      uid: `discord_${profile.id}`,
      discordId: profile.id,
      email: profile.email || '',
      emailVerified: Boolean(profile.verified),
      displayName: profile.global_name || profile.username || 'Discord User',
      photoURL: buildDiscordAvatarUrl(profile.id, profile.avatar),
      provider: 'discord',
    };

    if (isFirebaseAdminConfigured()) {
      await upsertDiscordFirebaseUser(user);
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSession(sessionId, tokenData.access_token, user);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Discord OAuth callback error:', err);
    // Avoid 502/503/504 so upstream proxy does not drop headers
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Discord sign-in failed'));
  }
});

// 3. Check current server-side Discord session status
app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.json({ connected: false, user: null });
    return;
  }
  res.json({ connected: true, user: session.user });
});

// 3b. Mint a real Firebase custom token for the verified Discord session cookie
app.get('/api/auth/firebase-token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'No active Discord session.' });
    return;
  }
  if (!isFirebaseAdminConfigured()) {
    res.status(500).json({
      error:
        'FIREBASE_SERVICE_ACCOUNT_KEY is not configured in Settings > Secrets.',
    });
    return;
  }
  try {
    const customToken = await upsertDiscordFirebaseUser(session.user);
    res.json({ customToken, user: session.user });
  } catch (err) {
    console.error('Failed to mint Firebase custom token:', err);
    res.status(500).json({
      error: 'Failed to link Discord account with Firebase.',
    });
  }
});

// 4. Logout endpoint with exact Origin CSRF verification
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 5. Real-time Discord server membership check & auto-join routes
app.all('/api/check-discord-member', checkDiscordMemberHandler);
app.post('/api/join-discord-server', joinDiscordServerHandler);

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
