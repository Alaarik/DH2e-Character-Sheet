import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { generateToken, resolveUserRole, getEnvAdminIds, AuthUser, SESSION_MAX_AGE_MS } from './middleware/auth.js';
import db from './db.js';
import dotenv from 'dotenv';

dotenv.config();

const router = Router();
const DEV_MODE = process.env.DEV_MODE === 'true';
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const DISCORD_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI || 'http://localhost:5173/auth/discord/callback';
const IS_HTTPS = DISCORD_REDIRECT_URI.startsWith('https://');

function getBaseCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: IS_HTTPS,
  };
}

function getSessionCookieOptions() {
  return {
    ...getBaseCookieOptions(),
    maxAge: SESSION_MAX_AGE_MS,
  };
}

/**
 * Fetch wrapper for Discord OAuth2 APIs that automatically retries transient 5xx / 429 / network
 * errors (such as Discord Envoy "upstream connect error") with short exponential backoff.
 */
async function fetchDiscordWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<{ ok: boolean; status: number; text: string; json: any | null }> {
  let lastStatus = 0;
  let lastText = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timeout);

      const text = await res.text();
      let json: any | null = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }

      if (res.ok && json) {
        return { ok: true, status: res.status, text, json };
      }

      lastStatus = res.status;
      lastText = text.slice(0, 300);

      // Retry transient 5xx upstream errors or short 429 rate limits
      const isTransient = res.status >= 500 || res.status === 429;
      if (isTransient && attempt < maxAttempts) {
        const retryAfterSec = res.status === 429 ? Number(res.headers.get('retry-after') || 0) : 0;
        const delayMs = retryAfterSec > 0 && retryAfterSec <= 3
          ? Math.ceil(retryAfterSec * 1000)
          : attempt * 500;
        console.warn(`[Auth] Discord API ${res.status} on attempt ${attempt}/${maxAttempts} — retrying in ${delayMs}ms`);
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }

      return { ok: false, status: res.status, text: lastText, json };
    } catch (err: any) {
      lastStatus = 0;
      lastText = err?.message || String(err);
      if (attempt < maxAttempts) {
        const delayMs = attempt * 500;
        console.warn(`[Auth] Discord API network error on attempt ${attempt}/${maxAttempts} (${lastText}) — retrying in ${delayMs}ms`);
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
    }
  }

  return { ok: false, status: lastStatus, text: lastText, json: null };
}

// GET /auth/me — Current user info (with rolling 30-day session refresh)
router.get('/me', (req: Request, res: Response) => {
  if (DEV_MODE) {
    const devUser: AuthUser = {
      discord_id: 'dev-user-001',
      username: 'DevUser',
      avatar_url: undefined,
      role: 'admin',
    };
    // Ensure dev user exists in DB
    db.prepare(`
      INSERT OR IGNORE INTO users (discord_id, username, avatar_url, role, last_login)
      VALUES (?, ?, ?, 'admin', datetime('now'))
    `).run(devUser.discord_id, devUser.username, devUser.avatar_url || null);

    res.json({ user: devUser });
    return;
  }

  const token = req.cookies?.token;
  if (!token) {
    res.json({ user: null });
    return;
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret') as Omit<AuthUser, 'role'> & { iat?: number };
    const role = resolveUserRole(decoded.discord_id);
    const user: AuthUser = {
      discord_id: decoded.discord_id,
      username: decoded.username,
      avatar_url: decoded.avatar_url,
      role,
    };

    // Rolling session renewal: refresh cookie once per 24h so active players stay logged in
    const ageSec = decoded.iat ? (Math.floor(Date.now() / 1000) - decoded.iat) : 0;
    if (ageSec > 24 * 60 * 60) {
      res.cookie('token', generateToken(user), getSessionCookieOptions());
    }

    res.json({ user });
  } catch {
    res.clearCookie('token', getBaseCookieOptions());
    res.json({ user: null });
  }
});

// GET /auth/discord — Redirect to Discord OAuth
router.get('/discord', (req: Request, res: Response) => {
  if (DEV_MODE) {
    // In dev mode, just create a session immediately
    const devUser: AuthUser = {
      discord_id: 'dev-user-001',
      username: 'DevUser',
      role: 'admin',
    };
    db.prepare(`
      INSERT OR IGNORE INTO users (discord_id, username, avatar_url, role, last_login)
      VALUES (?, ?, ?, 'admin', datetime('now'))
    `).run(devUser.discord_id, devUser.username, null);

    const token = generateToken(devUser);
    res.cookie('token', token, getSessionCookieOptions());
    res.redirect('/');
    return;
  }

  // Generate CSRF state token (bound to short-lived httpOnly cookie)
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, {
    ...getBaseCookieOptions(),
    maxAge: 10 * 60 * 1000, // 10 minutes
  });

  const forceConsent = String(req.query.prompt || '') === 'consent';
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: DISCORD_REDIRECT_URI,
    response_type: 'code',
    scope: 'identify',
    state,
  });
  // Returning users skip Discord's consent screen via prompt=none; first-time users automatically fall back to consent
  if (!forceConsent) {
    params.set('prompt', 'none');
  }
  res.redirect(`https://discord.com/api/oauth2/authorize?${params}`);
});

// GET /auth/discord/callback — Exchange code for token
router.get('/discord/callback', async (req: Request, res: Response) => {
  const expectedState = req.cookies?.oauth_state;
  const returnedState = typeof req.query.state === 'string' ? req.query.state : '';
  res.clearCookie('oauth_state', getBaseCookieOptions());

  if (req.query.error) {
    const errRaw = String(req.query.error);
    // First-time user hit prompt=none -> seamlessly fall back to standard Discord Authorize screen
    if (errRaw === 'consent_required' || errRaw === 'interaction_required' || errRaw === 'login_required') {
      res.redirect('/auth/discord?prompt=consent');
      return;
    }
    const errCode = errRaw === 'access_denied' ? 'cancelled' : 'discord_unavailable';
    res.redirect(`/?auth_error=${errCode}`);
    return;
  }

  if (!expectedState || !returnedState || expectedState !== returnedState) {
    res.redirect('/?auth_error=expired_code');
    return;
  }

  const { code } = req.query;
  if (!code || typeof code !== 'string') {
    res.redirect('/?auth_error=missing_code');
    return;
  }

  try {
    // Exchange code for access token (with automatic retry on Discord 5xx upstream errors)
    const tokenRes = await fetchDiscordWithRetry('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
        redirect_uri: DISCORD_REDIRECT_URI,
      }),
    });

    if (!tokenRes.ok || !tokenRes.json?.access_token) {
      console.error('[Auth] Discord token exchange failed:', tokenRes.status, tokenRes.text);
      const errTag = tokenRes.status >= 500 || tokenRes.status === 0
        ? 'discord_unavailable'
        : tokenRes.json?.error === 'invalid_grant'
          ? 'expired_code'
          : 'failed';
      res.redirect(`/?auth_error=${errTag}`);
      return;
    }

    const accessToken = String(tokenRes.json.access_token);

    // Fetch user info (with retry on transient 5xx)
    const userRes = await fetchDiscordWithRetry('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userRes.ok || !userRes.json?.id) {
      console.error('[Auth] Discord /users/@me failed:', userRes.status, userRes.text);
      res.redirect('/?auth_error=discord_unavailable');
      return;
    }

    const userData = userRes.json as { id: string; username: string; avatar: string | null };

    const avatarUrl = userData.avatar
      ? `https://cdn.discordapp.com/avatars/${userData.id}/${userData.avatar}.png`
      : null;

    // Upsert user in DB (persist env-configured admins directly into users.role so Discord Bot SQLite reads match)
    const isEnvAdmin = getEnvAdminIds().has(userData.id);
    if (isEnvAdmin) {
      db.prepare(`
        INSERT INTO users (discord_id, username, avatar_url, role, last_login)
        VALUES (?, ?, ?, 'admin', datetime('now'))
        ON CONFLICT(discord_id) DO UPDATE SET
          username = excluded.username,
          avatar_url = excluded.avatar_url,
          role = 'admin',
          last_login = datetime('now')
      `).run(userData.id, userData.username, avatarUrl);
    } else {
      db.prepare(`
        INSERT INTO users (discord_id, username, avatar_url, last_login)
        VALUES (?, ?, ?, datetime('now'))
        ON CONFLICT(discord_id) DO UPDATE SET
          username = excluded.username,
          avatar_url = excluded.avatar_url,
          last_login = datetime('now')
      `).run(userData.id, userData.username, avatarUrl);
    }

    const user: AuthUser = {
      discord_id: userData.id,
      username: userData.username,
      avatar_url: avatarUrl || undefined,
      role: resolveUserRole(userData.id),
    };

    const jwtToken = generateToken(user);
    res.cookie('token', jwtToken, getSessionCookieOptions());
    res.redirect('/');
  } catch (error) {
    console.error('OAuth callback error:', error);
    res.redirect('/?auth_error=failed');
  }
});

// POST /auth/logout
router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('token', getBaseCookieOptions());
  res.json({ ok: true });
});

export default router;
