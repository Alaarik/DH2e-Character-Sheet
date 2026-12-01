import { Router, Request, Response } from 'express';
import db from '../db.js';
import { authMiddleware, requireAdmin, getEnvAdminIds, resolveUserRole, UserRole } from '../middleware/auth.js';
import { clearWeaponsCache } from './weapons.js';
import { clearPowersCache } from './powers.js';
import { clearTalentsCache } from './talents.js';
import { clearArmorCache } from './armor.js';
import { clearGearCache } from './gear.js';
import { clearChargenCache } from './chargen.js';

const router = Router();
router.use(authMiddleware);
router.use(requireAdmin);

const VALID_ROLES: UserRole[] = ['player', 'gm', 'admin'];

// GET /api/admin/users — List all known users, their roles, and character counts
router.get('/users', (_req: Request, res: Response) => {
  const envAdmins = getEnvAdminIds();
  const rows = db.prepare(`
    SELECT u.discord_id, u.username, u.avatar_url, u.role, u.last_login,
           COUNT(c.id) AS character_count
    FROM users u
    LEFT JOIN characters c ON c.discord_user_id = u.discord_id
    GROUP BY u.discord_id
    ORDER BY
      CASE WHEN u.role = 'admin' THEN 1 WHEN u.role = 'gm' THEN 2 ELSE 3 END,
      LOWER(u.username)
  `).all() as any[];

  const users = rows.map(r => {
    const isEnvAdmin = envAdmins.has(r.discord_id) || (process.env.DEV_MODE === 'true' && r.discord_id === 'dev-user-001');
    return {
      discord_id: r.discord_id,
      username: r.username,
      avatar_url: r.avatar_url,
      role: resolveUserRole(r.discord_id),
      last_login: r.last_login,
      character_count: r.character_count || 0,
      is_env_admin: isEnvAdmin,
    };
  });

  res.json(users);
});

// PATCH /api/admin/users/:discordId/role — Update a user's role ('player' | 'gm' | 'admin')
router.patch('/users/:discordId/role', (req: Request, res: Response) => {
  const { discordId } = req.params;
  const { role } = req.body as { role?: UserRole };

  if (!role || !VALID_ROLES.includes(role)) {
    res.status(400).json({ error: 'Invalid role. Must be player, gm, or admin.' });
    return;
  }

  const envAdmins = getEnvAdminIds();
  if ((envAdmins.has(discordId as string) || (process.env.DEV_MODE === 'true' && discordId === 'dev-user-001')) && role !== 'admin') {
    res.status(400).json({ error: 'Cannot demote a server-configured Admin (ADMIN_DISCORD_IDS).' });
    return;
  }

  if (discordId === req.user!.discord_id && role !== 'admin') {
    res.status(400).json({ error: 'You cannot demote yourself from Admin.' });
    return;
  }

  const existing = db.prepare(`SELECT discord_id FROM users WHERE discord_id = ?`).get(discordId);
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  db.prepare(`UPDATE users SET role = ? WHERE discord_id = ?`).run(role, discordId);
  res.json({ ok: true, discord_id: discordId, role });
});

// POST /api/admin/users/preassign — Pre-assign a role to a Discord ID before their first login
router.post('/users/preassign', (req: Request, res: Response) => {
  const { discord_id, username, role } = req.body as {
    discord_id?: string;
    username?: string;
    role?: UserRole;
  };

  const trimmedId = (discord_id || '').trim();
  if (!trimmedId || !/^\d{15,22}$/.test(trimmedId)) {
    res.status(400).json({ error: 'Valid numeric Discord User ID is required.' });
    return;
  }

  const targetRole: UserRole = role && VALID_ROLES.includes(role) ? role : 'gm';
  const displayName = (username || '').trim() || `User ${trimmedId.slice(-4)}`;

  db.prepare(`
    INSERT INTO users (discord_id, username, role, last_login)
    VALUES (?, ?, ?, NULL)
    ON CONFLICT(discord_id) DO UPDATE SET role = excluded.role
  `).run(trimmedId, displayName, targetRole);

  res.json({ ok: true, discord_id: trimmedId, username: displayName, role: targetRole });
});

// PATCH /api/admin/characters/:id/owner — Transfer a character sheet to another Discord user
router.patch('/characters/:id/owner', (req: Request, res: Response) => {
  const charId = parseInt(req.params.id as string);
  const { target_discord_id } = req.body as { target_discord_id?: string };

  if (Number.isNaN(charId)) {
    res.status(400).json({ error: 'Invalid character ID' });
    return;
  }

  const trimmedTarget = (target_discord_id || '').trim();
  if (!trimmedTarget) {
    res.status(400).json({ error: 'target_discord_id is required' });
    return;
  }

  const character = db.prepare(`SELECT id, name, discord_user_id FROM characters WHERE id = ?`).get(charId) as
    | { id: number; name: string; discord_user_id: string }
    | undefined;
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const targetUser = db.prepare(`SELECT discord_id, username FROM users WHERE discord_id = ?`).get(trimmedTarget) as
    | { discord_id: string; username: string }
    | undefined;
  if (!targetUser) {
    res.status(404).json({ error: 'Target user not found. Pre-assign or have them log in first.' });
    return;
  }

  if (character.discord_user_id === trimmedTarget) {
    res.json({ ok: true, character_id: charId, discord_user_id: trimmedTarget, owner_username: targetUser.username });
    return;
  }

  const conflict = db.prepare(
    `SELECT id FROM characters WHERE discord_user_id = ? AND LOWER(name) = LOWER(?) AND id != ?`
  ).get(trimmedTarget, character.name, charId);
  if (conflict) {
    res.status(409).json({
      error: `${targetUser.username} already has a character named "${character.name}". Rename one before transferring.`,
    });
    return;
  }

  db.prepare(`UPDATE characters SET discord_user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
    trimmedTarget,
    charId
  );

  res.json({
    ok: true,
    character_id: charId,
    name: character.name,
    discord_user_id: trimmedTarget,
    owner_username: targetUser.username,
  });
});

// POST /api/admin/refresh-data — Clear all Sheet Google Sheets caches and trigger Discord Bot /internal/refresh
router.post('/refresh-data', async (_req: Request, res: Response) => {
  clearWeaponsCache();
  clearPowersCache();
  clearTalentsCache();
  clearArmorCache();
  clearGearCache();
  clearChargenCache();

  const botUrl = (process.env.BOT_INTERNAL_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.BOT_API_KEY) {
    headers['x-bot-api-key'] = process.env.BOT_API_KEY;
  }

  let botRefreshed = false;
  let botMessage = 'Bot internal server unreachable (run /refresh in Discord)';
  let botCounts: Record<string, number> | null = null;

  try {
    const botRes = await fetch(`${botUrl}/internal/refresh`, {
      method: 'POST',
      headers,
    });
    const botData = (await botRes.json().catch(() => ({}))) as any;
    if (botRes.ok && botData.ok) {
      botRefreshed = true;
      botMessage = `Refreshed at ${botData.lastUpdated || 'now'}`;
      botCounts = botData.counts || null;
    } else {
      botMessage = botData.error || `Bot returned HTTP ${botRes.status}`;
    }
  } catch (err: any) {
    botMessage = err?.message || botMessage;
  }

  res.json({
    ok: true,
    sheetRefreshed: true,
    botRefreshed,
    botMessage,
    botCounts,
  });
});

export default router;
