import { Router, Request, Response } from 'express';
import db from '../db.js';
import { authMiddleware, isGmOrAdmin, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware);

function getBotInternalUrl(): string {
  return (process.env.BOT_INTERNAL_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
}

function getBotHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.BOT_API_KEY) {
    headers['x-bot-api-key'] = process.env.BOT_API_KEY;
  }
  return headers;
}

function getDefaultRollChannelId(): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = 'default_roll_channel_id'`).get() as
    | { value?: string }
    | undefined;
  return row?.value || process.env.DEFAULT_ROLL_CHANNEL_ID || null;
}

// GET /api/rolls/channels — List Discord channels the bot can post to + server default channel
router.get('/channels', async (_req: Request, res: Response) => {
  const defaultChannelId = getDefaultRollChannelId();
  try {
    const botRes = await fetch(`${getBotInternalUrl()}/internal/channels`, {
      headers: getBotHeaders(),
    });
    if (!botRes.ok) {
      res.json({ channels: [], defaultChannelId, botOnline: false });
      return;
    }
    const data = (await botRes.json()) as { channels?: any[] };
    res.json({
      channels: Array.isArray(data.channels) ? data.channels : [],
      defaultChannelId,
      botOnline: true,
    });
  } catch {
    res.json({ channels: [], defaultChannelId, botOnline: false });
  }
});

// PUT /api/rolls/default-channel — Admin sets the default Discord channel for web-sheet rolls
router.put('/default-channel', requireAdmin, (req: Request, res: Response) => {
  const { channelId } = req.body as { channelId?: string | null };
  const val = (channelId || '').trim();
  if (!val) {
    db.prepare(`DELETE FROM settings WHERE key = 'default_roll_channel_id'`).run();
    res.json({ ok: true, defaultChannelId: null });
    return;
  }
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('default_roll_channel_id', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(val);
  res.json({ ok: true, defaultChannelId: val });
});

// POST /api/rolls — Execute a roll and send it to Discord via the bot
// Accepts optional `channelId` as a ONE-TIME override for this roll (never mutates defaultChannelId)
router.post('/', async (req: Request, res: Response) => {
  const user = req.user!;
  const {
    characterId,
    channelId,
    type,
    label,
    targetNumber,
    modifier,
    unnatural,
    weaponName,
    weaponCategory,
    damageFormula,
    strengthBonus,
    pen,
    damageType,
    qualities,
    notes,
  } = req.body;

  const targetChannelId = (channelId || '').trim() || getDefaultRollChannelId();
  if (!targetChannelId) {
    res.status(400).json({ error: 'No Discord channel selected and no default roll channel is configured.' });
    return;
  }

  // Verify character access (owner, GM, or Admin)
  const charId = parseInt(String(characterId), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const character = (canAccessAll
    ? db.prepare(`SELECT id, name, portrait_url, discord_user_id FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, name, portrait_url, discord_user_id FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; name: string; portrait_url: string | null; discord_user_id: string }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  try {
    const botRes = await fetch(`${getBotInternalUrl()}/internal/roll`, {
      method: 'POST',
      headers: getBotHeaders(),
      body: JSON.stringify({
        channelId: targetChannelId,
        discordUserId: user.discord_id,
        username: user.username,
        characterName: character.name,
        portraitUrl: character.portrait_url,
        type,
        label,
        targetNumber: Number(targetNumber),
        modifier: Number(modifier || 0),
        unnatural: Number(unnatural || 0),
        weaponName,
        weaponCategory,
        damageFormula,
        strengthBonus: Number(strengthBonus || 0),
        pen: pen !== undefined ? pen : null,
        damageType: damageType || null,
        qualities: Array.isArray(qualities) ? qualities : [],
        notes: notes || undefined,
      }),
    });

    const data = await botRes.json();
    if (!botRes.ok) {
      res.status(botRes.status).json(data);
      return;
    }

    res.json(data);
  } catch (err) {
    console.error('[Rolls] Failed to reach bot internal API:', err);
    res.status(502).json({ error: 'Discord bot is currently unreachable. Is dh2e-bot running?' });
  }
});

export default router;
