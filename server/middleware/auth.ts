import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../db.js';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';
const DEV_MODE = process.env.DEV_MODE === 'true';

export type UserRole = 'player' | 'gm' | 'admin';

export interface AuthUser {
  discord_id: string;
  username: string;
  avatar_url?: string;
  role: UserRole;
}

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function getEnvAdminIds(): Set<string> {
  const raw = process.env.ADMIN_DISCORD_IDS || process.env.ADMIN_USER_IDS || '';
  return new Set(
    raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  );
}

export function syncEnvAdminsToDb(): void {
  const envAdmins = getEnvAdminIds();
  if (envAdmins.size === 0) return;

  const upsert = db.prepare(`
    INSERT INTO users (discord_id, username, role, last_login)
    VALUES (?, ?, 'admin', NULL)
    ON CONFLICT(discord_id) DO UPDATE SET role = 'admin'
  `);
  for (const discordId of envAdmins) {
    upsert.run(discordId, `Admin ${discordId.slice(-4)}`);
  }
}

export function resolveUserRole(discordId: string): UserRole {
  if (DEV_MODE && discordId === 'dev-user-001') {
    return 'admin';
  }
  if (getEnvAdminIds().has(discordId)) {
    return 'admin';
  }
  const row = db.prepare(`SELECT role FROM users WHERE discord_id = ?`).get(discordId) as { role?: string } | undefined;
  if (row?.role === 'admin' || row?.role === 'gm') {
    return row.role;
  }
  return 'player';
}

export function isGmOrAdmin(role?: UserRole): boolean {
  return role === 'gm' || role === 'admin';
}

export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function generateToken(user: Omit<AuthUser, 'role'> & { role?: UserRole }): string {
  return jwt.sign(
    { discord_id: user.discord_id, username: user.username, avatar_url: user.avatar_url },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Dev mode: auto-authenticate as mock admin user
  if (DEV_MODE) {
    db.prepare(`
      INSERT OR IGNORE INTO users (discord_id, username, avatar_url, role, last_login)
      VALUES (?, ?, ?, 'admin', datetime('now'))
    `).run('dev-user-001', 'DevUser', null);

    req.user = {
      discord_id: 'dev-user-001',
      username: 'DevUser',
      avatar_url: undefined,
      role: 'admin',
    };
    return next();
  }

  const token = req.cookies?.token || req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Omit<AuthUser, 'role'>;
    req.user = {
      ...decoded,
      role: resolveUserRole(decoded.discord_id),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}
