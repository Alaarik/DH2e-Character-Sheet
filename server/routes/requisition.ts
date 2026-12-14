import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../db.js';
import { authMiddleware, isGmOrAdmin } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.basename(path.dirname(path.dirname(__dirname))) === 'dist'
  ? path.resolve(__dirname, '..', '..', '..')
  : path.resolve(__dirname, '..', '..');

const AVAIL_NAMES = [
  'Extremely Rare', 'Very Rare', 'Near Unique',
  'Ubiquitous', 'Abundant', 'Plentiful', 'Common', 'Average', 'Scarce', 'Rare', 'Unique',
];

function cleanAvailName(raw: unknown): string {
  const s = String(raw || '').replace(/\([^)]*\)/g, '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return 'Average';
  for (const name of AVAIL_NAMES) {
    const key = name.toLowerCase().replace(/[^a-z]/g, '');
    if (s === key || s.includes(key)) return name;
  }
  return 'Average';
}

function buildCatalogFromCacheObj(cache: any): Record<string, Record<string, unknown>[]> {
  const parseQuals = (raw: unknown): string[] =>
    raw ? String(raw).split(/[,;]/).map(s => s.trim()).filter(s => s && s !== '-' && s !== '—') : [];
  const mapItems = (arr: any[], category: string) =>
    (Array.isArray(arr) ? arr : [])
      .filter(i => i && i.Name && String(i.Name).trim())
      .map(i => {
        const base: Record<string, unknown> = {
          name: String(i.Name).trim(),
          category,
          availability: cleanAvailName(i.Availability),
          weight: i.Weight ? String(i.Weight).trim() : undefined,
        };
        if (category === 'RangedWeapon') {
          base.family = i.Family ? String(i.Family).trim() : undefined;
          base.weaponClass = i.Class ? String(i.Class).trim() : undefined;
          base.rof = i.RoF ? String(i.RoF).trim() : undefined;
          const mag = parseInt(String(i.Magazine ?? ''), 10);
          base.magazine = Number.isFinite(mag) ? mag : null;
          base.damageType = i.Type ? String(i.Type).trim() : undefined;
          base.range = i.Range ? String(i.Range).trim() : undefined;
          base.qualities = parseQuals(i['Special Qualities'] || i.WeaponQualities);
          base.notes = i.Notes ? String(i.Notes).trim() : undefined;
        } else if (category === 'MeleeWeapon') {
          base.family = i.Family ? String(i.Family).trim() : undefined;
          base.range = i.Range ? String(i.Range).trim() : undefined;
          base.damageType = i.Type ? String(i.Type).trim() : undefined;
          base.qualities = parseQuals(i['Special Qualities'] || i.WeaponQualities);
          base.notes = i.Notes ? String(i.Notes).trim() : undefined;
        } else if (category === 'Armor') {
          base.armorType = i.Type ? String(i.Type).trim() : undefined;
          base.armorLocation = i.Location ? String(i.Location).trim() : undefined;
          base.notes = i.Note ? String(i.Note).trim() : (i.Notes ? String(i.Notes).trim() : undefined);
        }
        return base;
      });
  return {
    RangedWeapon: mapItems(cache?.lookupRanged, 'RangedWeapon'),
    MeleeWeapon: mapItems(cache?.lookupMelee, 'MeleeWeapon'),
    Armor: mapItems(cache?.lookupArmor, 'Armor'),
    WeaponMod: mapItems(cache?.lookupWeaponMods, 'WeaponMod'),
    ArmorMod: mapItems(cache?.lookupArmorMods, 'ArmorMod'),
    Tools: mapItems(cache?.lookupTools, 'Tools'),
    Consumable: mapItems(cache?.lookupConsumables, 'Consumable'),
    Ammo: mapItems(cache?.lookupAmmo, 'Ammo'),
  };
}

let cachedCatalog: { data: Record<string, any[]>; fetchedAt: number; ttlMs: number } | null = null;
const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const DISK_FALLBACK_TTL_MS = 30 * 1000;

function loadCatalogFromSiblingDisk(): Record<string, any[]> | null {
  const candidates = [
    process.env.BOT_DATA_CACHE_PATH,
    path.resolve(REPO_ROOT, '..', 'DH2e-Discord-Bot', 'data', 'game_data_cache.json'),
    path.resolve(REPO_ROOT, 'data', 'game_data_cache.json'),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
        const cat = buildCatalogFromCacheObj(parsed);
        const total = Object.values(cat).reduce((s, a) => s + a.length, 0);
        if (total > 0) return cat;
      }
    } catch {}
  }
  return null;
}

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

const DEFAULT_REQ_CHANNEL_NAME = 'requisitions-tests';

async function resolveDefaultRequisitionChannelId(): Promise<string | null> {
  if (process.env.DEFAULT_REQUISITION_CHANNEL_ID) {
    return process.env.DEFAULT_REQUISITION_CHANNEL_ID.trim() || null;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const chRes = await fetch(`${getBotInternalUrl()}/internal/channels`, {
      headers: getBotHeaders(),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (chRes.ok) {
      const data = (await chRes.json()) as { channels?: { id: string; name: string }[] };
      const list = Array.isArray(data?.channels) ? data.channels : [];
      const reqChannel = list.find(
        c => String(c?.name || '').trim().toLowerCase() === DEFAULT_REQ_CHANNEL_NAME
      );
      if (reqChannel?.id) return reqChannel.id;
    }
  } catch {
    // Fall back to default roll channel below
  }
  return getDefaultRollChannelId();
}

// GET /api/requisition/catalog — Fetch unified 8-category item catalog with Availability (bot proxy + disk cache fallback)
router.get('/catalog', async (_req: Request, res: Response) => {
  if (cachedCatalog && Date.now() - cachedCatalog.fetchedAt < cachedCatalog.ttlMs) {
    res.json({ catalog: cachedCatalog.data });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const botRes = await fetch(`${getBotInternalUrl()}/internal/requisition/catalog`, {
      headers: getBotHeaders(),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (botRes.ok) {
      const data = (await botRes.json()) as { catalog?: Record<string, any[]> };
      const rawCat = data?.catalog || {};
      const total = Object.values(rawCat).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
      if (total > 0) {
        // Normalize all Availability names cleanly
        const normalized: Record<string, any[]> = {};
        for (const [k, arr] of Object.entries(rawCat)) {
          normalized[k] = (Array.isArray(arr) ? arr : []).map(item => ({
            ...item,
            availability: cleanAvailName(item?.availability),
          }));
        }
        cachedCatalog = { data: normalized, fetchedAt: Date.now(), ttlMs: CATALOG_CACHE_TTL_MS };
        res.json({ catalog: normalized });
        return;
      }
    }
  } catch {
    // Fall through to sibling disk cache fallback
  }

  const diskCat = loadCatalogFromSiblingDisk();
  if (diskCat) {
    cachedCatalog = { data: diskCat, fetchedAt: Date.now(), ttlMs: DISK_FALLBACK_TTL_MS };
    res.json({ catalog: diskCat, source: 'disk_fallback' });
    return;
  }

  res.status(503).json({ error: 'Could not load Armory catalog from Discord bot', catalog: {}, botOnline: false });
});

const SLIP_COLUMN_MAP = {
  reprobate: 'req_slips_reprobate',
  auric: 'req_slips_auric',
  exemplar: 'req_slips_exemplar',
} as const;
type SlipClassKey = keyof typeof SLIP_COLUMN_MAP;

function normalizeSlipClassKey(raw: unknown): SlipClassKey | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'reprobate' || s === 'auric' || s === 'exemplar') return s;
  return null;
}

// GET /api/requisition/slips/:characterId — Get current Requisition Slips & chronological log
router.get('/slips/:characterId', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.characterId), 10);
  if (!Number.isFinite(charId)) {
    res.status(400).json({ error: 'Invalid characterId' });
    return;
  }
  const canAccessAll = isGmOrAdmin(user.role);
  const character = (canAccessAll
    ? db.prepare(`SELECT id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; req_slips_reprobate?: number; req_slips_auric?: number; req_slips_exemplar?: number }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const slip_log = db.prepare(`
    SELECT * FROM requisition_slip_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(character.id);

  res.json({
    slips: {
      reprobate: Number(character.req_slips_reprobate ?? 0) || 0,
      auric: Number(character.req_slips_auric ?? 0) || 0,
      exemplar: Number(character.req_slips_exemplar ?? 0) || 0,
    },
    slip_log,
  });
});

// POST /api/requisition/slips/:characterId — Record mission slips gained or manual/transfer adjustments
router.post('/slips/:characterId', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.characterId), 10);
  if (!Number.isFinite(charId)) {
    res.status(400).json({ error: 'Invalid characterId' });
    return;
  }
  const canAccessAll = isGmOrAdmin(user.role);
  const character = (canAccessAll
    ? db.prepare(`SELECT id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; req_slips_reprobate?: number; req_slips_auric?: number; req_slips_exemplar?: number }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const body = req.body || {};
  const slipClass = normalizeSlipClassKey(body.slipClass);
  if (!slipClass) {
    res.status(400).json({ error: 'slipClass must be reprobate, auric, or exemplar' });
    return;
  }
  const delta = Math.trunc(Number(body.delta));
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 50) {
    res.status(400).json({ error: 'delta must be a non-zero integer between -50 and +50' });
    return;
  }

  const rawAction = String(body.action || 'mission').trim().toLowerCase();
  const action = ['mission', 'adjust', 'transfer'].includes(rawAction) ? rawAction : 'adjust';
  const missionName = String(body.missionName || '').trim().substring(0, 120) || null;
  const note = String(body.note || '').trim().substring(0, 240) || null;
  if ((action === 'adjust' || action === 'transfer') && !note) {
    res.status(400).json({ error: 'A reason is required for manual slip adjustments or transfers.' });
    return;
  }
  const col = SLIP_COLUMN_MAP[slipClass];

  try {
    const tx = db.transaction(() => {
      const fresh = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(character.id) as any;
      const current = Number(fresh?.[col] ?? 0) || 0;
      const next = current + delta;
      if (next < 0) {
        throw new Error(`Cannot reduce ${slipClass} slips below 0 (currently ${current}).`);
      }
      db.prepare(`UPDATE characters SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
      const ins = db.prepare(`
        INSERT INTO requisition_slip_log (character_id, slip_class, delta, action, mission_name, note)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(character.id, slipClass, delta, action, missionName, note);

      const updated = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(character.id) as any;
      const slip_log = db.prepare(`SELECT * FROM requisition_slip_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
      const logEntry = db.prepare(`SELECT * FROM requisition_slip_log WHERE id = ?`).get(Number(ins.lastInsertRowid));
      return {
        slips: {
          reprobate: Number(updated.req_slips_reprobate ?? 0) || 0,
          auric: Number(updated.req_slips_auric ?? 0) || 0,
          exemplar: Number(updated.req_slips_exemplar ?? 0) || 0,
        },
        logEntry,
        slip_log,
      };
    });
    res.json({ ok: true, ...tx() });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to update slips' });
  }
});

// DELETE /api/requisition/slips/:characterId/log/:logId — GM/Admin only: delete a slip log entry and reverse its delta
router.delete('/slips/:characterId/log/:logId', (req: Request, res: Response) => {
  const user = req.user!;
  if (!isGmOrAdmin(user.role)) {
    res.status(403).json({ error: 'Only GMs or Admins can delete Requisition Slip log entries.' });
    return;
  }
  const charId = parseInt(String(req.params.characterId), 10);
  const logId = parseInt(String(req.params.logId), 10);
  if (isNaN(charId) || isNaN(logId)) {
    res.status(400).json({ error: 'Invalid characterId or logId' });
    return;
  }

  const result = db.transaction(() => {
    const row = db.prepare(`SELECT id, slip_class, delta FROM requisition_slip_log WHERE id = ? AND character_id = ?`).get(logId, charId) as
      | { id: number; slip_class: SlipClassKey; delta: number }
      | undefined;
    if (!row) return { status: 404 as const, error: 'Slip log entry not found' };

    const col = SLIP_COLUMN_MAP[row.slip_class];
    if (!col) return { status: 400 as const, error: 'Invalid slip class on log entry' };

    const del = db.prepare(`DELETE FROM requisition_slip_log WHERE id = ? AND character_id = ?`).run(logId, charId);
    if (del.changes === 0) return { status: 404 as const, error: 'Slip log entry not found' };

    const fresh = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(charId) as any;
    const current = Number(fresh?.[col] ?? 0) || 0;
    const next = Math.max(0, current - row.delta);
    db.prepare(`UPDATE characters SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`).run(next, charId);
    const updated = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(charId) as any;
    const slip_log = db.prepare(`SELECT * FROM requisition_slip_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(charId);
    return {
      status: 200 as const,
      slips: {
        reprobate: Number(updated?.req_slips_reprobate ?? 0) || 0,
        auric: Number(updated?.req_slips_auric ?? 0) || 0,
        exemplar: Number(updated?.req_slips_exemplar ?? 0) || 0,
      },
      slip_log,
    };
  })();

  if (result.status !== 200) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({ ok: true, slips: result.slips, slip_log: result.slip_log });
});

// POST /api/requisition — Create and post a live 2.5E Requisition Panel to Discord
router.post('/', async (req: Request, res: Response) => {
  const user = req.user!;
  const body = req.body || {};

  const targetChannelId = String(body.channelId || '').trim() || (await resolveDefaultRequisitionChannelId());
  if (!targetChannelId) {
    res.status(400).json({ error: 'No Discord channel selected and no default roll channel is configured.' });
    return;
  }

  const charId = parseInt(String(body.characterId), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const character = (canAccessAll
    ? db.prepare(`SELECT id, name, discord_user_id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, name, discord_user_id, req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; name: string; discord_user_id: string; req_slips_reprobate?: number; req_slips_auric?: number; req_slips_exemplar?: number }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const slips = {
    reprobate: Number(character.req_slips_reprobate ?? 0) || 0,
    auric: Number(character.req_slips_auric ?? 0) || 0,
    exemplar: Number(character.req_slips_exemplar ?? 0) || 0,
  };
  const requestedSlipClass = normalizeSlipClassKey(body.slipClass);
  const totalSlips = slips.reprobate + slips.auric + slips.exemplar;
  if (totalSlips <= 0) {
    res.status(400).json({ error: 'No Requisition Slips remaining. Log your mission slips in the 🎫 Slip Tracker before making a Requisition test.' });
    return;
  }
  if (requestedSlipClass && slips[requestedSlipClass] <= 0) {
    res.status(400).json({ error: `No ${requestedSlipClass}-class Requisition Slips remaining on this sheet.` });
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
        slipClass: requestedSlipClass || undefined,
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
        paperworkMod: body.paperworkMod !== undefined ? Number(body.paperworkMod) : 0,
        paperworkLoA: Boolean(body.paperworkLoA),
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
