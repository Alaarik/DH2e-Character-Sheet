import { Router, Request, Response } from 'express';
import db from '../db.js';
import { authMiddleware, isGmOrAdmin } from '../middleware/auth.js';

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

// GET /api/requisition/catalog — Fetch unified 8-category item catalog with Availability from bot cache
router.get('/catalog', async (_req: Request, res: Response) => {
  try {
    const botRes = await fetch(`${getBotInternalUrl()}/internal/requisition/catalog`, {
      headers: getBotHeaders(),
    });
    if (!botRes.ok) {
      res.status(502).json({ error: 'Bot catalog unavailable', catalog: {} });
      return;
    }
    const data = await botRes.json();
    res.json(data);
  } catch {
    res.status(503).json({ error: 'Could not reach Discord bot', catalog: {}, botOnline: false });
  }
});

// POST /api/requisition — Create and post a live 2.5E Requisition Panel to Discord
router.post('/', async (req: Request, res: Response) => {
  const user = req.user!;
  const body = req.body || {};

  const targetChannelId = String(body.channelId || '').trim() || getDefaultRollChannelId();
  if (!targetChannelId) {
    res.status(400).json({ error: 'No Discord channel selected and no default roll channel is configured.' });
    return;
  }

  const charId = parseInt(String(body.characterId), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const character = (canAccessAll
    ? db.prepare(`SELECT id, name, discord_user_id FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, name, discord_user_id FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; name: string; discord_user_id: string }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  try {
    const botRes = await fetch(`${getBotInternalUrl()}/internal/requisition/create`, {
      method: 'POST',
      headers: getBotHeaders(),
      body: JSON.stringify({
        channelId: targetChannelId,
        discordUserId: user.discord_id,
        ownerDiscordId: character.discord_user_id,
        isGmOrAdmin: canAccessAll,
        characterName: character.name,
        category: body.category || 'Custom',
        itemName: body.itemName,
        itemWeight: body.itemWeight || undefined,
        availabilityRaw: body.availabilityRaw,
        craftsmanship: body.craftsmanship || 'Common',
        quantityBucket: body.quantityBucket || '1',
        quantityCount: body.quantityCount !== undefined ? Number(body.quantityCount) : undefined,
        overrideInfluence: canAccessAll && body.overrideInfluence !== undefined && body.overrideInfluence !== '' ? Number(body.overrideInfluence) : null,
        useFellowship: Boolean(body.useFellowship),
        applyAvailShiftTalent: Boolean(body.applyAvailShiftTalent),
        selectedAvailAbilityIds: Array.isArray(body.selectedAvailAbilityIds) ? body.selectedAvailAbilityIds : undefined,
        positiveFeatures: Array.isArray(body.positiveFeatures) ? body.positiveFeatures : [],
        negativeFeatures: Array.isArray(body.negativeFeatures) ? body.negativeFeatures : [],
        randomPositiveCount: body.randomPositiveCount !== undefined ? Number(body.randomPositiveCount) : 0,
        randomNegativeCount: body.randomNegativeCount !== undefined ? Number(body.randomNegativeCount) : 0,
        rollPatternTable11: Boolean(body.rollPatternTable11),
        tradeIns: Array.isArray(body.tradeIns) ? body.tradeIns : [],
        commerceMod: body.commerceMod !== undefined ? Number(body.commerceMod) : 0,
        specialJustificationText: body.specialJustificationText || undefined,
        fpPreRollBonus: Boolean(body.fpPreRollBonus),
      }),
    });

    const data = (await botRes.json().catch(() => ({}))) as any;
    if (!botRes.ok) {
      res.status(botRes.status).json({ error: data.error || 'Bot rejected requisition' });
      return;
    }
    res.json(data);
  } catch (err: any) {
    res.status(503).json({ error: `Could not reach Discord bot: ${err?.message || 'offline'}` });
  }
});

export default router;
