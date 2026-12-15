import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import db from '../db.js';
import { resolveUserRole } from '../middleware/auth.js';
import { computeDowntimeAllowance } from '../downtimeUtils.js';

const router = Router();

/**
 * Authenticate requests from DH2e-Discord-Bot using a shared BOT_API_KEY.
 * Accepts either `x-bot-api-key` header or `Authorization: Bearer <key>`.
 */
function botAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const configuredKey = process.env.BOT_API_KEY;
  if (!configuredKey) {
    if (process.env.DEV_MODE === 'true') {
      return next();
    }
    res.status(503).json({ error: 'BOT_API_KEY is not configured on the server' });
    return;
  }

  const headerKey =
    (req.headers['x-bot-api-key'] as string | undefined) ||
    req.headers.authorization?.replace(/^Bearer\s+/i, '');

  const a = Buffer.from(headerKey || '');
  const b = Buffer.from(configuredKey);
  if (!headerKey || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Invalid bot API key' });
    return;
  }
  next();
}

router.use(botAuthMiddleware);

function safeJsonParse<T>(val: unknown, fallback: T): T {
  if (typeof val !== 'string') return Array.isArray(val) ? (val as unknown as T) : fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function loadFullCharacter(charId: number, character: Record<string, unknown>) {
  const characteristics = db.prepare(`
    SELECT * FROM characteristics WHERE character_id = ? ORDER BY
      CASE abbrev
        WHEN 'WS' THEN 1 WHEN 'BS' THEN 2 WHEN 'S' THEN 3
        WHEN 'T' THEN 4 WHEN 'AG' THEN 5 WHEN 'INT' THEN 6
        WHEN 'PER' THEN 7 WHEN 'WP' THEN 8 WHEN 'FEL' THEN 9
      END
  `).all(charId);

  const skills = db.prepare(`
    SELECT * FROM skills WHERE character_id = ? ORDER BY category, name
  `).all(charId);

  const weapons = (db.prepare(`
    SELECT * FROM weapons WHERE character_id = ? ORDER BY category, name
  `).all(charId) as any[]).map(w => ({
    ...w,
    mods: safeJsonParse(w.mods, []),
    ammo: safeJsonParse(w.ammo, []),
    magazines: safeJsonParse(w.magazines, []),
    qualities: safeJsonParse(w.qualities, w.qualities ? [w.qualities] : []),
  }));

  const powers = db.prepare(`
    SELECT * FROM powers WHERE character_id = ? ORDER BY discipline, name
  `).all(charId);

  const talents = db.prepare(`
    SELECT * FROM talents WHERE character_id = ? ORDER BY tier, name
  `).all(charId);

  const inventory = db.prepare(`
    SELECT id, name, quantity, category, quality, description, req_mod, is_equipped FROM inventory_items WHERE character_id = ? ORDER BY name
  `).all(charId);

  const armor = (db.prepare(`
    SELECT * FROM character_armor WHERE character_id = ? ORDER BY location
  `).all(charId) as any[]).map(a => ({
    ...a,
    mods: safeJsonParse(a.mods, []),
  }));

  let parsedLog: any = null;
  if (typeof character.chargen_log === 'string') {
    try { parsedLog = JSON.parse(character.chargen_log); } catch {}
  }

  return {
    ...character,
    background: character.background || parsedLog?.background || undefined,
    role: character.role || parsedLog?.role || undefined,
    aptitudes: safeJsonParse(character.aptitudes, []),
    traits: safeJsonParse(character.traits, []),
    elite_advances: safeJsonParse(character.elite_advances, []),
    characteristics,
    skills,
    weapons,
    powers,
    talents,
    armor,
    inventory,
  };
}

// GET /api/bot/users/:discordId/role — Authoritative role ('player' | 'gm' | 'admin')
router.get('/users/:discordId/role', (req: Request, res: Response) => {
  const discordId = String(req.params.discordId || '');
  res.json({ discordId, role: resolveUserRole(discordId) });
});

// GET /api/bot/users/:discordId/characters — List characters for a Discord user
router.get('/users/:discordId/characters', (req: Request, res: Response) => {
  const { discordId } = req.params;
  const rows = db.prepare(`
    SELECT id, name, portrait_url, psy_rating, wounds, wounds_max, fate_points_current, fate_points_max, fatigue, influence, updated_at
    FROM characters
    WHERE discord_user_id = ?
    ORDER BY name
  `).all(discordId);
  res.json(rows);
});

// GET /api/bot/users/:discordId/characters/:name — Full character data by name (case-insensitive)
router.get('/users/:discordId/characters/:name', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const character = db.prepare(`
    SELECT * FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as Record<string, unknown> | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  res.json(loadFullCharacter(character.id as number, character));
});

// PATCH /api/bot/users/:discordId/characters/:name/state — Update live session resources
router.patch('/users/:discordId/characters/:name/state', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const allowedFields = [
    'fate_points_current',
    'fate_points_max',
    'fatigue',
    'wounds',
    'insanity_points',
    'corruption',
    'influence',
  ];

  const updates: string[] = [];
  const values: unknown[] = [];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined && typeof req.body[field] === 'number' && !Number.isNaN(req.body[field])) {
      updates.push(`${field} = ?`);
      values.push(req.body[field]);
    }
  }

  if (updates.length === 0) {
    res.status(400).json({ error: 'No valid numeric state fields provided' });
    return;
  }

  updates.push(`updated_at = datetime('now')`);
  values.push(character.id);

  db.prepare(`UPDATE characters SET ${updates.join(', ')} WHERE id = ?`).run(...values);

  const updated = db.prepare(`
    SELECT id, name, fate_points_current, fate_points_max, fatigue, wounds, insanity_points, corruption, influence
    FROM characters WHERE id = ?
  `).get(character.id);

  res.json(updated);
});

// PATCH /api/bot/users/:discordId/characters/:name/ammo — Update current_ammo for a character's weapon
router.patch('/users/:discordId/characters/:name/ammo', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  // Only the loaded round count is writable by the bot. The weapon's magazine stat is owned by
  // the web sheet; ammo-type effects (Hot-Shot, etc.) are applied by the bot at roll time.
  const { weaponName, alias, currentAmmo, magazines } = req.body as {
    weaponName?: string;
    alias?: string;
    currentAmmo?: number;
    magazines?: unknown[];
  };

  if (!weaponName || typeof currentAmmo !== 'number' || Number.isNaN(currentAmmo)) {
    res.status(400).json({ error: 'weaponName and numeric currentAmmo are required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const weapon = (alias
    ? db.prepare(`
        SELECT id FROM weapons
        WHERE character_id = ? AND LOWER(name) = LOWER(?) AND LOWER(COALESCE(alias, '')) = LOWER(?)
        LIMIT 1
      `).get(character.id, weaponName, alias)
    : db.prepare(`
        SELECT id FROM weapons
        WHERE character_id = ? AND (LOWER(name) = LOWER(?) OR LOWER(display_name) = LOWER(?))
        ORDER BY CASE WHEN alias IS NULL OR alias = '' THEN 0 ELSE 1 END, id
        LIMIT 1
      `).get(character.id, weaponName, weaponName)) as { id: number } | undefined;

  if (!weapon) {
    res.status(404).json({ error: 'Weapon not found on character sheet' });
    return;
  }

  const value = Math.max(0, Math.floor(currentAmmo));
  if (Array.isArray(magazines)) {
    db.prepare(`UPDATE weapons SET current_ammo = ?, magazines = ? WHERE id = ?`).run(value, JSON.stringify(magazines), weapon.id);
  } else {
    db.prepare(`UPDATE weapons SET current_ammo = ? WHERE id = ?`).run(value, weapon.id);
  }
  db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(character.id);
  res.json({ ok: true, weaponId: weapon.id, current_ammo: value });
});

/**
 * POST /api/bot/users/:discordId/characters/:name/inventory
 * Append an acquired item directly into a character's inventory_items table (HTTP bridge mode).
 */
router.post('/users/:discordId/characters/:name/inventory', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const body = req.body || {};
  const itemName = String(body.name || '').trim().substring(0, 150);
  if (!itemName) {
    res.status(400).json({ error: 'Item name is required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const quantity = Math.max(1, Math.trunc(Number(body.quantity ?? 1) || 1));
  const effectsJson = body.effects ? JSON.stringify(body.effects) : null;
  const usedWith = body.used_with ? String(body.used_with).trim() : null;
  const reqMod = body.req_mod !== undefined && body.req_mod !== null && Number.isFinite(Number(body.req_mod))
    ? Math.trunc(Number(body.req_mod))
    : null;
  const result = db.prepare(`
    INSERT INTO inventory_items (character_id, name, description, quantity, weight, category, quality, effects, used_with, req_mod)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    character.id,
    itemName,
    String(body.description || '').trim() || null,
    quantity,
    body.weight ? String(body.weight).trim() : null,
    body.category ? String(body.category).trim() : 'Gear',
    body.quality ? String(body.quality).trim() : 'Common',
    effectsJson,
    usedWith,
    reqMod
  );
  db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(character.id);
  res.json({ ok: true, id: result.lastInsertRowid });
});

/**
 * POST /api/bot/users/:discordId/characters/:name/weapons
 * Append one or more acquired weapons directly into a character's weapons table (HTTP bridge mode).
 */
router.post('/users/:discordId/characters/:name/weapons', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const rawWeapons = Array.isArray(req.body?.weapons) ? req.body.weapons : (req.body?.name ? [req.body] : []);
  if (rawWeapons.length === 0) {
    res.status(400).json({ error: 'At least one weapon is required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const insert = db.prepare(`
    INSERT INTO weapons (
      character_id, name, alias, display_name, category, family, weapon_class,
      range, rof, damage, type, pen, magazine, current_ammo, qualities, weight, mods, ammo, is_equipped, quality, req_mod
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?)
  `);
  const insertedIds: number[] = [];
  const tx = db.transaction(() => {
    for (const w of rawWeapons.slice(0, 10)) {
      const wName = String(w?.name || '').trim().substring(0, 150);
      if (!wName) continue;
      const reqMod = w.req_mod !== undefined && w.req_mod !== null && Number.isFinite(Number(w.req_mod))
        ? Math.trunc(Number(w.req_mod))
        : null;
      const r = insert.run(
        character!.id,
        wName,
        w.alias ? String(w.alias).trim().substring(0, 120) : null,
        String(w.display_name || wName).trim().substring(0, 180),
        w.category === 'Melee' ? 'Melee' : 'Ranged',
        w.family ? String(w.family).trim() : null,
        w.weapon_class ? String(w.weapon_class).trim() : null,
        w.range ? String(w.range).trim() : null,
        w.rof ? String(w.rof).trim() : null,
        w.damage ? String(w.damage).trim() : null,
        w.type ? String(w.type).trim() : null,
        w.pen !== undefined && w.pen !== null ? Math.trunc(Number(w.pen) || 0) : 0,
        w.magazine !== undefined && w.magazine !== null ? Math.trunc(Number(w.magazine)) : null,
        w.current_ammo !== undefined && w.current_ammo !== null ? Math.trunc(Number(w.current_ammo)) : null,
        JSON.stringify(Array.isArray(w.qualities) ? w.qualities : []),
        w.weight ? String(w.weight).trim() : null,
        JSON.stringify(Array.isArray(w.mods) ? w.mods : []),
        w.is_equipped ? 1 : 0,
        w.quality ? String(w.quality).trim() : 'Common',
        reqMod
      );
      insertedIds.push(Number(r.lastInsertRowid));
    }
    db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(character!.id);
  });
  tx();
  res.json({ ok: insertedIds.length > 0, ids: insertedIds });
});

/**
 * POST /api/bot/users/:discordId/characters/:name/armor
 * Append one or more acquired armor pieces directly into a character's character_armor table (HTTP bridge mode).
 */
router.post('/users/:discordId/characters/:name/armor', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const rawArmors = Array.isArray(req.body?.armors) ? req.body.armors : (req.body?.name ? [req.body] : []);
  if (rawArmors.length === 0) {
    res.status(400).json({ error: 'At least one armor piece is required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }
  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const insert = db.prepare(`
    INSERT INTO character_armor (character_id, location, name, ap, quality, mods, req_mod)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertedIds: number[] = [];
  const tx = db.transaction(() => {
    for (const a of rawArmors.slice(0, 30)) {
      const aName = String(a?.name || '').trim().substring(0, 150);
      if (!aName) continue;
      const reqMod = a.req_mod !== undefined && a.req_mod !== null && Number.isFinite(Number(a.req_mod))
        ? Math.trunc(Number(a.req_mod))
        : null;
      const r = insert.run(
        character!.id,
        a.location ? String(a.location).trim() : 'Unequipped',
        aName,
        Math.max(0, Math.trunc(Number(a.ap) || 0)),
        a.quality ? String(a.quality).trim() : 'Common',
        JSON.stringify(Array.isArray(a.mods) ? a.mods : []),
        reqMod
      );
      insertedIds.push(Number(r.lastInsertRowid));
    }
    db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(character!.id);
  });
  tx();
  res.json({ ok: insertedIds.length > 0, ids: insertedIds });
});

/**
 * DELETE /api/bot/users/:discordId/characters/:name/trade-item
 * Remove (or decrement quantity by 1) a sheet item traded away on a successful Requisition.
 */
router.delete('/users/:discordId/characters/:name/trade-item', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const body = req.body || {};
  const sourceType = String(body.sourceType || '').trim();
  const sourceId = parseInt(String(body.sourceId), 10);

  if (!['inventory', 'weapon', 'armor'].includes(sourceType) || !Number.isFinite(sourceId) || sourceId <= 0) {
    res.status(400).json({ error: 'Valid sourceType (inventory|weapon|armor) and numeric sourceId are required' });
    return;
  }

  const character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  let removed = false;
  if (sourceType === 'inventory') {
    const row = db.prepare(`SELECT id, quantity FROM inventory_items WHERE id = ? AND character_id = ?`).get(sourceId, character.id) as { id: number; quantity?: number } | undefined;
    if (row) {
      const qty = Number(row.quantity ?? 1);
      if (qty > 1) {
        db.prepare(`UPDATE inventory_items SET quantity = ? WHERE id = ? AND character_id = ?`).run(qty - 1, row.id, character.id);
      } else {
        db.prepare(`DELETE FROM inventory_items WHERE id = ? AND character_id = ?`).run(row.id, character.id);
      }
      removed = true;
    }
  } else if (sourceType === 'weapon') {
    const info = db.prepare(`DELETE FROM weapons WHERE id = ? AND character_id = ?`).run(sourceId, character.id);
    removed = info.changes > 0;
  } else if (sourceType === 'armor') {
    const target = db.prepare(
      `SELECT id, name, location, quality FROM character_armor WHERE id = ? AND character_id = ?`
    ).get(sourceId, character.id) as { id: number; name: string; location: string; quality: string } | undefined;
    if (target) {
      const isEquipped = Boolean(target.location && target.location.toLowerCase() !== 'unequipped');
      if (isEquipped) {
        const info = db.prepare(
          `DELETE FROM character_armor WHERE character_id = ? AND lower(name) = lower(?) AND lower(coalesce(quality, 'common')) = lower(coalesce(?, 'common')) AND lower(location) != 'unequipped'`
        ).run(character.id, target.name, target.quality || 'Common');
        removed = info.changes > 0;
      } else {
        const info = db.prepare(`DELETE FROM character_armor WHERE id = ? AND character_id = ?`).run(sourceId, character.id);
        removed = info.changes > 0;
      }
    }
  }

  if (removed) {
    db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(character.id);
  }
  res.json({ ok: removed, removed });
});

const BOT_SLIP_COL: Record<string, string> = {
  reprobate: 'req_slips_reprobate',
  auric: 'req_slips_auric',
  exemplar: 'req_slips_exemplar',
};

/**
 * POST /api/bot/users/:discordId/characters/:name/slips/consume
 * Atomically expend 1 Requisition Slip of the chosen class and log the Requisition test.
 */
router.post('/users/:discordId/characters/:name/slips/consume', (req: Request, res: Response) => {
  const { discordId, name } = req.params;
  const body = req.body || {};
  const slipClass = String(body.slipClass || '').trim().toLowerCase();
  const col = BOT_SLIP_COL[slipClass];
  if (!col) {
    res.status(400).json({ error: 'Valid slipClass (reprobate|auric|exemplar) is required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const itemName = String(body.itemName || 'Requisition').trim().substring(0, 140);
  const outcome = String(body.outcome || '').trim().substring(0, 140) || null;
  const note = String(body.note || '').trim().substring(0, 240) || null;
  const reqId = String(body.reqId || '').trim().substring(0, 80) || null;

  try {
    const tx = db.transaction(() => {
      const row = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(character!.id) as any;
      const current = Number(row?.[col] ?? 0) || 0;
      if (reqId) {
        const existing = db.prepare(`SELECT id FROM requisition_slip_log WHERE character_id = ? AND req_id = ? LIMIT 1`).get(character!.id, reqId) as { id: number } | undefined;
        if (existing) {
          return {
            remaining: current,
            logId: existing.id,
            alreadyConsumed: true,
            slips: {
              reprobate: Number(row?.req_slips_reprobate ?? 0) || 0,
              auric: Number(row?.req_slips_auric ?? 0) || 0,
              exemplar: Number(row?.req_slips_exemplar ?? 0) || 0,
            },
          };
        }
      }
      if (current <= 0) {
        throw new Error(`No ${slipClass}-class Requisition Slips remaining.`);
      }
      const next = current - 1;
      db.prepare(`UPDATE characters SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character!.id);
      const ins = db.prepare(`
        INSERT INTO requisition_slip_log (character_id, slip_class, delta, action, item_name, outcome, note, req_id)
        VALUES (?, ?, -1, 'requisition', ?, ?, ?, ?)
      `).run(character!.id, slipClass, itemName, outcome, note, reqId);
      const updated = db.prepare(`SELECT req_slips_reprobate, req_slips_auric, req_slips_exemplar FROM characters WHERE id = ?`).get(character!.id) as any;
      return {
        remaining: next,
        logId: Number(ins.lastInsertRowid),
        slips: {
          reprobate: Number(updated.req_slips_reprobate ?? 0) || 0,
          auric: Number(updated.req_slips_auric ?? 0) || 0,
          exemplar: Number(updated.req_slips_exemplar ?? 0) || 0,
        },
      };
    });
    res.json({ ok: true, ...tx() });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || 'Could not consume Requisition Slip' });
  }
});

/**
 * PATCH /api/bot/users/:discordId/characters/:name/slips/log/:reqId
 * Update the logged outcome when a Fate Point reroll or +1 DoS changes the Requisition test result.
 */
router.patch('/users/:discordId/characters/:name/slips/log/:reqId', (req: Request, res: Response) => {
  const { discordId, name, reqId } = req.params;
  const outcome = String(req.body?.outcome || '').trim().substring(0, 140);
  if (!reqId || !outcome) {
    res.status(400).json({ error: 'reqId and outcome are required' });
    return;
  }

  let character = db.prepare(`
    SELECT id FROM characters
    WHERE discord_user_id = ? AND LOWER(name) = LOWER(?)
  `).get(discordId, name) as { id: number } | undefined;
  if (!character) {
    const callerRole = resolveUserRole(String(discordId));
    if (callerRole === 'gm' || callerRole === 'admin') {
      character = db.prepare(`SELECT id FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(name) as { id: number } | undefined;
    }
  }

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const info = db.prepare(`
    UPDATE requisition_slip_log SET outcome = ? WHERE character_id = ? AND req_id = ?
  `).run(outcome, character.id, reqId);
  res.json({ ok: info.changes > 0, updated: info.changes });
});

/**
 * POST /api/bot/mission-rewards
 * Atomically distribute Mission Rewards (XP, Influence, and Requisition Slips) to participating characters.
 * Idempotent per (missionId, character_id) so retries or duplicate clicks never double-award.
 */
router.post('/mission-rewards', (req: Request, res: Response) => {
  const missionId = String(req.body?.missionId || '').trim().substring(0, 80);
  const missionTitle = String(req.body?.missionTitle || 'Mission').trim().substring(0, 140);
  const gmDiscordId = String(req.body?.gmDiscordId || '').trim() || null;
  const gmName = String(req.body?.gmName || 'GM').trim().substring(0, 80);
  const rewards = Array.isArray(req.body?.rewards) ? req.body.rewards : [];

  if (!missionId || rewards.length === 0) {
    res.status(400).json({ error: 'missionId and non-empty rewards array are required' });
    return;
  }

  const slipCols: Record<string, string> = {
    reprobate: 'req_slips_reprobate',
    auric: 'req_slips_auric',
    exemplar: 'req_slips_exemplar',
  };

  const results: Array<{
    characterName: string;
    discordUserId: string;
    status: 'applied' | 'already_applied' | 'not_found';
    xpDelta: number;
    xpAfter?: number;
    influenceDelta: number;
    influenceAfter?: number;
    slipClass?: string;
    slipDelta?: number;
    slipsAfter?: number;
    downtimeAfter?: number;
    socialAfter?: number;
  }> = [];

  for (const r of rewards) {
    const discordUserId = String(r?.discordUserId || '').trim();
    const characterName = String(r?.characterName || '').trim();
    const xpDelta = Math.trunc(Number(r?.xpDelta || 0)) || 0;
    const influenceDelta = Math.trunc(Number(r?.influenceDelta || 0)) || 0;
    const slipDelta = Math.max(0, Math.trunc(Number(r?.slipDelta || 0)) || 0);
    const slipClassRaw = String(r?.slipClass || '').trim().toLowerCase();
    const slipCol = slipCols[slipClassRaw] || null;
    const note = String(r?.note || '').trim().substring(0, 160);
    const reason = note ? `Mission: ${missionTitle} — ${note}` : `Mission: ${missionTitle}`;

    let character = (discordUserId
      ? db.prepare(`
          SELECT id, name, discord_user_id, total_xp, influence, downtime_actions, social_actions, req_slips_reprobate, req_slips_auric, req_slips_exemplar
          FROM characters WHERE discord_user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1
        `).get(discordUserId, characterName)
      : undefined) as any;

    if (!character && characterName) {
      character = db.prepare(`
        SELECT id, name, discord_user_id, total_xp, influence, downtime_actions, social_actions, req_slips_reprobate, req_slips_auric, req_slips_exemplar
        FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1
      `).get(characterName) as any;
    }

    if (!character) {
      results.push({
        characterName: characterName || 'Unknown',
        discordUserId,
        status: 'not_found',
        xpDelta,
        influenceDelta,
        slipClass: slipCol ? slipClassRaw : undefined,
        slipDelta,
      });
      continue;
    }

    // Idempotency check across xp_log, influence_log, requisition_slip_log, and downtime_log
    const dupXp = db.prepare(`SELECT id FROM xp_log WHERE character_id = ? AND mission_id = ? LIMIT 1`).get(character.id, missionId);
    const dupInf = db.prepare(`SELECT id FROM influence_log WHERE character_id = ? AND mission_id = ? LIMIT 1`).get(character.id, missionId);
    const dupSlip = db.prepare(`SELECT id FROM requisition_slip_log WHERE character_id = ? AND req_id = ? LIMIT 1`).get(character.id, `mission:${missionId}`);
    const dupDt = db.prepare(`SELECT id FROM downtime_log WHERE character_id = ? AND mission_id = ? LIMIT 1`).get(character.id, missionId);
    if (dupXp || dupInf || dupSlip || dupDt) {
      results.push({
        characterName: character.name,
        discordUserId: character.discord_user_id,
        status: 'already_applied',
        xpDelta,
        xpAfter: Number(character.total_xp ?? 0) || 0,
        influenceDelta,
        influenceAfter: Number(character.influence ?? 0) || 0,
        slipClass: slipCol ? slipClassRaw : undefined,
        slipDelta,
      });
      continue;
    }

    const applied = db.transaction(() => {
      const curXp = Number(character.total_xp ?? 0) || 0;
      const curInf = Number(character.influence ?? 0) || 0;
      const nextXp = Math.max(0, curXp + xpDelta);
      const nextInf = Math.max(0, curInf + influenceDelta);

      if (xpDelta !== 0) {
        db.prepare(`UPDATE characters SET total_xp = ?, updated_at = datetime('now') WHERE id = ?`).run(nextXp, character.id);
        db.prepare(`
          INSERT INTO xp_log (character_id, delta, balance_after, source, reason, mission_id, actor_discord_id, actor_name)
          VALUES (?, ?, ?, 'mission', ?, ?, ?, ?)
        `).run(character.id, xpDelta, nextXp, reason, missionId, gmDiscordId, gmName);
      }

      if (influenceDelta !== 0) {
        db.prepare(`UPDATE characters SET influence = ?, updated_at = datetime('now') WHERE id = ?`).run(nextInf, character.id);
        db.prepare(`
          INSERT INTO influence_log (character_id, delta, balance_after, source, reason, mission_id, actor_discord_id, actor_name)
          VALUES (?, ?, ?, 'mission', ?, ?, ?, ?)
        `).run(character.id, influenceDelta, nextInf, reason, missionId, gmDiscordId, gmName);
      }

      let slipsAfter: number | undefined;
      if (slipDelta > 0 && slipCol) {
        const curSlips = Number(character[slipCol] ?? 0) || 0;
        slipsAfter = curSlips + slipDelta;
        db.prepare(`UPDATE characters SET ${slipCol} = ?, updated_at = datetime('now') WHERE id = ?`).run(slipsAfter, character.id);
        db.prepare(`
          INSERT INTO requisition_slip_log (character_id, slip_class, delta, action, mission_name, note, req_id)
          VALUES (?, ?, ?, 'mission', ?, ?, ?)
        `).run(character.id, slipClassRaw, slipDelta, missionTitle, note || `Awarded by ${gmName}`, `mission:${missionId}`);
      }

      // Automatically reset Downtime & Social Actions to the character's 5-day Narrative Cycle allowances
      const dtAllowance = computeDowntimeAllowance(db, character.id);
      const curDt =
        character.downtime_actions !== null && character.downtime_actions !== undefined
          ? Number(character.downtime_actions)
          : dtAllowance.cycleDowntime;
      const nextDt = dtAllowance.cycleDowntime;
      const dtDelta = nextDt - curDt;

      const curSoc =
        character.social_actions !== null && character.social_actions !== undefined
          ? Number(character.social_actions)
          : dtAllowance.cycleSocial;
      const nextSoc = dtAllowance.cycleSocial;
      const socDelta = nextSoc - curSoc;

      db.prepare(`UPDATE characters SET downtime_actions = ?, social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(nextDt, nextSoc, character.id);
      db.prepare(`
        INSERT INTO downtime_log (character_id, delta, balance_after, source, reason, mission_id, actor_discord_id, actor_name)
        VALUES (?, ?, ?, 'mission', ?, ?, ?, ?)
      `).run(character.id, dtDelta, nextDt, `Mission Cycle Reset: ${missionTitle}`, missionId, gmDiscordId, gmName);
      db.prepare(`
        INSERT INTO social_log (character_id, delta, balance_after, source, reason, mission_id, actor_discord_id, actor_name)
        VALUES (?, ?, ?, 'mission', ?, ?, ?, ?)
      `).run(character.id, socDelta, nextSoc, `Mission Cycle Reset: ${missionTitle}`, missionId, gmDiscordId, gmName);

      return { nextXp, nextInf, slipsAfter, downtimeAfter: nextDt, socialAfter: nextSoc };
    })();

    results.push({
      characterName: character.name,
      discordUserId: character.discord_user_id,
      status: 'applied',
      xpDelta,
      xpAfter: applied.nextXp,
      influenceDelta,
      influenceAfter: applied.nextInf,
      slipClass: slipCol ? slipClassRaw : undefined,
      slipDelta,
      slipsAfter: applied.slipsAfter,
      downtimeAfter: applied.downtimeAfter,
      socialAfter: applied.socialAfter,
    });
  }

  res.json({ ok: true, missionId, results });
});

/**
 * POST /api/bot/downtime
 * View, adjust (+/-), or reset a character's Downtime & Social Actions from Discord /downtime.
 */
router.post('/downtime', (req: Request, res: Response) => {
  const action = String(req.body?.action || 'status').toLowerCase();
  const resource = String(req.body?.resource || (action === 'reset' ? 'both' : 'downtime')).toLowerCase() as 'downtime' | 'social' | 'both';
  const discordUserId = String(req.body?.discordUserId || '').trim();
  const characterName = String(req.body?.characterName || '').trim();
  const delta = Math.trunc(Number(req.body?.delta ?? 0));
  const reason = String(req.body?.reason || '').trim().substring(0, 240);
  const actorDiscordId = String(req.body?.actorDiscordId || discordUserId).trim();
  const actorName = String(req.body?.actorName || '').trim() || null;
  const isGm = Boolean(req.body?.isGm);

  if (!characterName) {
    res.status(400).json({ error: 'characterName is required.' });
    return;
  }

  let character = (discordUserId
    ? db.prepare(`SELECT id, name, discord_user_id, downtime_actions, social_actions FROM characters WHERE discord_user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`).get(discordUserId, characterName)
    : undefined) as { id: number; name: string; discord_user_id: string; downtime_actions?: number | null; social_actions?: number | null } | undefined;

  if (!character && isGm) {
    character = db.prepare(`SELECT id, name, discord_user_id, downtime_actions, social_actions FROM characters WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(characterName) as
      | { id: number; name: string; discord_user_id: string; downtime_actions?: number | null; social_actions?: number | null }
      | undefined;
  }

  if (!character) {
    res.status(404).json({ error: `Character "${characterName}" not found.` });
    return;
  }

  if (!isGm && character.discord_user_id !== actorDiscordId) {
    res.status(403).json({ error: 'You can only manage Downtime/Social Actions for your own characters (unless you are a GM).' });
    return;
  }

  const allowance = computeDowntimeAllowance(db, character.id);
  const currentDt =
    character.downtime_actions !== null && character.downtime_actions !== undefined
      ? Number(character.downtime_actions)
      : allowance.cycleDowntime;
  const currentSoc =
    character.social_actions !== null && character.social_actions !== undefined
      ? Number(character.social_actions)
      : allowance.cycleSocial;

  if (action === 'status') {
    const recentLog = db.prepare(`SELECT * FROM downtime_log WHERE character_id = ? ORDER BY id DESC LIMIT 5`).all(character.id);
    const recentSocialLog = db.prepare(`SELECT * FROM social_log WHERE character_id = ? ORDER BY id DESC LIMIT 5`).all(character.id);
    res.json({
      ok: true,
      characterName: character.name,
      downtime_actions: currentDt,
      social_actions: currentSoc,
      downtime_allowance: allowance,
      recentLog,
      recentSocialLog,
    });
    return;
  }

  if (action === 'reset') {
    const resetReason = reason || 'Narrative Cycle Reset (via /downtime)';
    const source = isGm && character.discord_user_id !== actorDiscordId ? 'gm' : 'reset';
    const result = db.transaction(() => {
      let nextDt = currentDt;
      let nextSoc = currentSoc;
      if (resource === 'downtime' || resource === 'both') {
        nextDt = allowance.cycleDowntime;
        const diffDt = nextDt - currentDt;
        db.prepare(`UPDATE characters SET downtime_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(nextDt, character!.id);
        db.prepare(`
          INSERT INTO downtime_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(character!.id, diffDt, nextDt, source, resetReason, actorDiscordId, actorName);
      }
      if (resource === 'social' || resource === 'both') {
        nextSoc = allowance.cycleSocial;
        const diffSoc = nextSoc - currentSoc;
        db.prepare(`UPDATE characters SET social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(nextSoc, character!.id);
        db.prepare(`
          INSERT INTO social_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(character!.id, diffSoc, nextSoc, source, resetReason, actorDiscordId, actorName);
      }
      return { beforeDt: currentDt, afterDt: nextDt, beforeSoc: currentSoc, afterSoc: nextSoc };
    })();
    res.json({
      ok: true,
      resource,
      characterName: character.name,
      downtime_actions: result.afterDt,
      previous: result.beforeDt,
      social_actions: result.afterSoc,
      previousSocial: result.beforeSoc,
      downtime_allowance: allowance,
    });
    return;
  }

  if (action === 'adjust') {
    if (!Number.isFinite(delta) || delta === 0) {
      res.status(400).json({ error: 'A non-zero amount is required.' });
      return;
    }
    const isSocial = resource === 'social';
    const adjustReason = reason || (delta < 0 ? `${isSocial ? 'Social' : 'Downtime'} Action spent (via /downtime)` : `${isSocial ? 'Social' : 'Downtime'} Action adjusted (via /downtime)`);
    const source = isGm && character.discord_user_id !== actorDiscordId ? 'gm' : 'bot';
    const result = db.transaction(() => {
      if (isSocial) {
        const nextSoc = Math.max(0, currentSoc + delta);
        db.prepare(`UPDATE characters SET social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(nextSoc, character!.id);
        db.prepare(`
          INSERT INTO social_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(character!.id, delta, nextSoc, source, adjustReason, actorDiscordId, actorName);
        return { before: currentSoc, after: nextSoc };
      }
      const nextDt = Math.max(0, currentDt + delta);
      db.prepare(`UPDATE characters SET downtime_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(nextDt, character!.id);
      db.prepare(`
        INSERT INTO downtime_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(character!.id, delta, nextDt, source, adjustReason, actorDiscordId, actorName);
      return { before: currentDt, after: nextDt };
    })();
    res.json({
      ok: true,
      resource: isSocial ? 'social' : 'downtime',
      characterName: character.name,
      downtime_actions: isSocial ? currentDt : result.after,
      social_actions: isSocial ? result.after : currentSoc,
      previous: result.before,
      delta,
      downtime_allowance: allowance,
    });
    return;
  }

  res.status(400).json({ error: `Unknown action "${action}". Expected status, adjust, or reset.` });
});

export default router;
