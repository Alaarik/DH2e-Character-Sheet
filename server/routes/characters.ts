import { Router, Request, Response } from 'express';
import db, { syncSoundConstitutionWounds } from '../db.js';
import { authMiddleware, isGmOrAdmin } from '../middleware/auth.js';
import { importFromGoogleSheet } from '../import.js';
import { normalizeCharacterTraits } from '../traitUtils.js';
import { computeDowntimeAllowance } from '../downtimeUtils.js';
import {
  decodeAndValidateImageDataUrl,
  deletePortraitFiles,
  MAX_FULL_BYTES,
  MAX_THUMB_BYTES,
  sanitizePortraitUrlForCharacter,
  savePortraitPair,
  validateExternalPortraitUrl,
} from '../portraitStorage.js';

const router = Router();

// All routes require auth
router.use(authMiddleware);

// GET /api/characters — List characters (own by default; ?scope=all for GM/Admin)
router.get('/', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const wantAll = req.query.scope === 'all' && isGmOrAdmin(req.user!.role);

  if (wantAll) {
    const characters = (db.prepare(`
      SELECT c.id, c.name, c.discord_user_id, u.username AS owner_username,
             c.portrait_url, c.theme_color, c.psy_rating, c.wounds,
             c.fate_points_current, c.fate_points_max, c.influence, c.elite_advances, c.chargen_log
      FROM characters c
      LEFT JOIN users u ON u.discord_id = c.discord_user_id
      ORDER BY COALESCE(u.username, c.discord_user_id), c.name
    `).all() as any[]).map(c => {
      let chargen_has_manual: boolean | null = null;
      let chargen_is_migration = false;
      if (c.chargen_log) {
        try {
          const parsed = JSON.parse(c.chargen_log);
          chargen_has_manual = !!parsed.hasManualEntry;
          chargen_is_migration = !!parsed.isMigration;
        } catch {}
      }
      let elite_advances: string[] = [];
      if (typeof c.elite_advances === 'string') {
        try {
          const parsed = JSON.parse(c.elite_advances);
          if (Array.isArray(parsed)) elite_advances = parsed;
        } catch {}
      }
      const { chargen_log: _omit, ...rest } = c;
      return { ...rest, elite_advances, chargen_has_manual, chargen_is_migration };
    });
    res.json(characters);
    return;
  }

  const characters = (db.prepare(`
    SELECT c.id, c.name, c.discord_user_id, u.username AS owner_username,
           c.portrait_url, c.theme_color, c.psy_rating, c.wounds,
           c.fate_points_current, c.fate_points_max, c.influence, c.elite_advances
    FROM characters c
    LEFT JOIN users u ON u.discord_id = c.discord_user_id
    WHERE c.discord_user_id = ?
    ORDER BY c.name
  `).all(userId) as any[]).map(c => {
    let elite_advances: string[] = [];
    if (typeof c.elite_advances === 'string') {
      try {
        const parsed = JSON.parse(c.elite_advances);
        if (Array.isArray(parsed)) elite_advances = parsed;
      } catch {}
    }
    return { ...c, elite_advances };
  });
  res.json(characters);
});

// GET /api/characters/:id — Full character data (owner, GM, or Admin)
router.get('/:id', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const canAccessAll = isGmOrAdmin(req.user!.role);
  const charId = parseInt(req.params.id as string);

  const character = (canAccessAll
    ? db.prepare(`
        SELECT c.*, u.username AS owner_username
        FROM characters c
        LEFT JOIN users u ON u.discord_id = c.discord_user_id
        WHERE c.id = ?
      `).get(charId)
    : db.prepare(`
        SELECT c.*, u.username AS owner_username
        FROM characters c
        LEFT JOIN users u ON u.discord_id = c.discord_user_id
        WHERE c.id = ? AND c.discord_user_id = ?
      `).get(charId, userId)) as Record<string, unknown> | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  if (typeof character.insanity_tests === 'string') {
    try {
      character.insanity_tests = JSON.parse(character.insanity_tests);
    } catch {
      character.insanity_tests = [];
    }
  } else {
    character.insanity_tests = Array.isArray(character.insanity_tests) ? character.insanity_tests : [];
  }

  if (typeof character.aptitudes === 'string') {
    try {
      character.aptitudes = JSON.parse(character.aptitudes);
    } catch {
      character.aptitudes = [];
    }
  } else {
    character.aptitudes = Array.isArray(character.aptitudes) ? character.aptitudes : [];
  }

  if (typeof character.traits === 'string') {
    try {
      character.traits = JSON.parse(character.traits);
    } catch {
      character.traits = [];
    }
  } else {
    character.traits = Array.isArray(character.traits) ? character.traits : [];
  }

  if (typeof character.elite_advances === 'string') {
    try {
      character.elite_advances = JSON.parse(character.elite_advances);
    } catch {
      character.elite_advances = [];
    }
  } else {
    character.elite_advances = Array.isArray(character.elite_advances) ? character.elite_advances : [];
  }

  if (typeof character.cybernetics === 'string') {
    try {
      character.cybernetics = JSON.parse(character.cybernetics);
    } catch {
      character.cybernetics = [];
    }
  } else {
    character.cybernetics = Array.isArray(character.cybernetics) ? character.cybernetics : [];
  }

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

  const weapons = db.prepare(`
    SELECT * FROM weapons WHERE character_id = ? ORDER BY category, name
  `).all(charId) as any[];
  weapons.forEach(w => {
    w.mods = w.mods ? (() => { try { return JSON.parse(w.mods); } catch { return []; } })() : [];
    w.ammo = w.ammo ? (() => { try { return JSON.parse(w.ammo); } catch { return []; } })() : [];
    w.magazines = w.magazines ? (() => { try { const parsed = JSON.parse(w.magazines); return Array.isArray(parsed) ? parsed : []; } catch { return []; } })() : [];
  });

  const powers = db.prepare(`
    SELECT * FROM powers WHERE character_id = ? ORDER BY discipline, name
  `).all(charId);

  const armor = db.prepare(`
    SELECT * FROM character_armor WHERE character_id = ? ORDER BY location
  `).all(charId) as any[];
  armor.forEach(a => {
    a.mods = a.mods ? (() => { try { return JSON.parse(a.mods); } catch { return []; } })() : [];
  });

  const inventoryRaw = db.prepare(`
    SELECT * FROM inventory_items WHERE character_id = ? ORDER BY category, name
  `).all(charId) as any[];

  const normalizeContainer = (v: unknown): 'backpack' | 'combat_vest' | 'stashed' | null =>
    v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null;

  const inventory = inventoryRaw.map((item: any) => ({
    ...item,
    is_equipped: Boolean(item.is_equipped),
    container: normalizeContainer(item.container),
    effects: item.effects ? JSON.parse(item.effects) : undefined,
    usedWith: item.used_with || undefined,
  }));

  const talents = db.prepare(`
    SELECT * FROM talents WHERE character_id = ? ORDER BY tier, name
  `).all(charId);

  const xp_purchases = db.prepare(`
    SELECT * FROM xp_purchases WHERE character_id = ? ORDER BY created_at DESC
  `).all(charId);

  const slip_log = db.prepare(`
    SELECT * FROM requisition_slip_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(charId);

  const xp_log = db.prepare(`
    SELECT * FROM xp_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(charId);

  const influence_log = db.prepare(`
    SELECT * FROM influence_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(charId);

  const downtime_log = db.prepare(`
    SELECT * FROM downtime_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(charId);

  const social_log = db.prepare(`
    SELECT * FROM social_log WHERE character_id = ? ORDER BY id DESC LIMIT 100
  `).all(charId);

  const downtime_allowance = computeDowntimeAllowance(db, charId);
  const downtime_actions =
    character.downtime_actions !== null && character.downtime_actions !== undefined
      ? Number(character.downtime_actions)
      : downtime_allowance.cycleDowntime;
  const social_actions =
    character.social_actions !== null && character.social_actions !== undefined
      ? Number(character.social_actions)
      : downtime_allowance.cycleSocial;

  let parsedChargenLog: any = null;
  if (typeof character.chargen_log === 'string') {
    try {
      parsedChargenLog = JSON.parse(character.chargen_log);
    } catch {
      parsedChargenLog = null;
    }
  }
  if (parsedChargenLog) {
    if (!character.background && parsedChargenLog.background) character.background = parsedChargenLog.background;
    if (!character.role && parsedChargenLog.role) character.role = parsedChargenLog.role;
  }
  if (canAccessAll) {
    character.chargen_log = parsedChargenLog;
  } else {
    delete character.chargen_log;
  }

  res.json({
    ...character,
    req_slips_reprobate: Number(character.req_slips_reprobate ?? 0) || 0,
    req_slips_auric: Number(character.req_slips_auric ?? 0) || 0,
    req_slips_exemplar: Number(character.req_slips_exemplar ?? 0) || 0,
    characteristics,
    skills,
    weapons,
    powers,
    armor,
    inventory,
    talents,
    xp_purchases,
    slip_log,
    xp_log,
    influence_log,
    downtime_actions,
    downtime_allowance,
    downtime_log,
    social_actions,
    social_log,
  });
});

// POST /api/characters — Create new character
router.post('/', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const { name, portrait_url, theme_color, characteristics, aptitudes, skills, talents, weapons, armor, inventory, total_xp, homeworld, background, role, fate_points_max, wounds, wounds_max, psy_rating, psychic_potential, traits, elite_advances, influence } = req.body;

  if (!name) {
    res.status(400).json({ error: 'Character name is required' });
    return;
  }

  let safePortraitUrl: string | null = null;
  if (portrait_url !== undefined && portrait_url !== null && portrait_url !== '') {
    try {
      safePortraitUrl = validateExternalPortraitUrl(portrait_url);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Invalid portrait_url' });
      return;
    }
  }

  try {
    const canAuthorEffects = isGmOrAdmin(req.user!.role);
    const incomingTraits = Array.isArray(traits)
      ? (canAuthorEffects
          ? traits
          : traits.map((t: any) => {
              if (!t || typeof t !== 'object') return t;
              const { effects: _stripped, ...rest } = t;
              return rest;
            }))
      : [];
    const initWounds = wounds ?? null;
    const initWoundsMax = wounds_max ?? initWounds;
    const initPsychicPotential = psychic_potential !== undefined && psychic_potential !== null && Number.isFinite(Number(psychic_potential))
      ? Math.max(1, Math.min(10, Math.trunc(Number(psychic_potential))))
      : 4;
    const result = db.prepare(`
      INSERT INTO characters (discord_user_id, name, portrait_url, theme_color, total_xp, aptitudes, fate_points_current, fate_points_max, wounds, wounds_max, psy_rating, psychic_potential, traits, elite_advances, influence, insanity_points, corruption, chargen_log)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId, name, safePortraitUrl, theme_color || '#8b5cf6',
      total_xp || 0,
      JSON.stringify(aptitudes || []),
      fate_points_max || 0,
      fate_points_max || 0,
      initWounds,
      initWoundsMax,
      psy_rating || null,
      initPsychicPotential,
      JSON.stringify(normalizeCharacterTraits(incomingTraits).traits),
      JSON.stringify(elite_advances || []),
      influence || 0,
      req.body.insanity_points || 0,
      req.body.corruption || 0,
      req.body.chargen_log ? JSON.stringify(req.body.chargen_log) : null
    );

    const charId = result.lastInsertRowid;

    // Parse any Unnatural <Characteristic> (X) traits so characteristics.unnatural & bonus start accurate
    const unnatByAbbrev: Record<string, number> = {};
    const unnatNameToAbbrev: Record<string, string> = {
      'weapon skill': 'WS', 'ballistic skill': 'BS', 'strength': 'S',
      'toughness': 'T', 'agility': 'AG', 'intelligence': 'INT',
      'perception': 'PER', 'willpower': 'WP', 'fellowship': 'FEL',
    };
    for (const t of incomingTraits) {
      const tName = typeof t === 'string' ? t : String(t?.name || '');
      const m = tName.match(/unnatural\s+(weapon skill|ballistic skill|strength|toughness|agility|intelligence|perception|willpower|fellowship)\s*\(\+?(\d+)\)/i);
      if (m) {
        const abbrev = unnatNameToAbbrev[m[1].toLowerCase()];
        const rank = parseInt(m[2], 10) || 0;
        if (abbrev && rank > 0) {
          unnatByAbbrev[abbrev] = (unnatByAbbrev[abbrev] || 0) + rank;
        }
      }
    }

    // Initialize 9 characteristics
    const insertChar = db.prepare(`
      INSERT INTO characteristics (character_id, abbrev, base, total, unnatural, bonus) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const charValues = characteristics || {};
    for (const abbrev of ['WS', 'BS', 'S', 'T', 'AG', 'INT', 'PER', 'WP', 'FEL']) {
      const val = parseInt(charValues[abbrev]) || 0;
      const unnat = unnatByAbbrev[abbrev] || 0;
      insertChar.run(charId, abbrev, val, val, unnat, Math.floor(val / 10) + unnat);
    }

    // Insert skills if provided
    if (skills && Array.isArray(skills)) {
      const insertSkill = db.prepare(`
        INSERT INTO skills (character_id, name, characteristic, category, trained, plus_10, plus_20, plus_30, total) VALUES (?, ?, ?, ?, 1, ?, ?, 0, ?)
      `);
      for (const s of skills) {
        const charStat = parseInt(charValues[s.characteristic]) || 0;
        const isPlus20 = s.plus_20 ? 1 : 0;
        const isPlus10 = (s.plus_10 || s.plus_20) ? 1 : 0;
        const total = charStat + (isPlus20 ? 20 : isPlus10 ? 10 : 0);
        insertSkill.run(charId, s.name, s.characteristic, s.category || 'General', isPlus10, isPlus20, total);
      }
    }

    // Insert talents if provided
    if (talents && Array.isArray(talents)) {
      const insertTalent = db.prepare(`
        INSERT INTO talents (character_id, name, specialisation, tier, description, prerequisites, source)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of talents) {
        insertTalent.run(charId, t.name, t.specialisation || null, t.tier || 1, t.description || null, t.prerequisites || null, null);
      }
    }

    // Insert weapons if provided
    if (weapons && Array.isArray(weapons)) {
      const insertWeapon = db.prepare(`
        INSERT INTO weapons (character_id, name, alias, display_name, category, family, weapon_class, range, rof, damage, type, pen, magazine, current_ammo, qualities, weight, mods, ammo, magazines, image_url, is_equipped, quality, req_mod)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const w of weapons) {
        const reqModVal = w.req_mod !== undefined && w.req_mod !== null && Number.isFinite(Number(w.req_mod)) ? Math.trunc(Number(w.req_mod)) : null;
        const initAmmo = w.current_ammo !== undefined && w.current_ammo !== null ? Number(w.current_ammo) : (w.magazine || null);
        insertWeapon.run(charId, w.name, w.alias || null, w.display_name || w.name,
          w.category, w.family || null, w.weapon_class || null, w.range || null,
          w.rof || null, w.damage || null, w.type || null, w.pen || null,
          w.magazine || null, initAmmo, w.qualities ? JSON.stringify(w.qualities) : null,
          w.weight || null,
          Array.isArray(w.mods) ? JSON.stringify(w.mods) : '[]',
          Array.isArray(w.ammo) ? JSON.stringify(w.ammo) : '[]',
          Array.isArray(w.magazines) ? JSON.stringify(w.magazines) : '[]',
          w.image_url || null, w.is_equipped ? 1 : 0, w.quality || 'Common', reqModVal);
      }
    }

    // Insert armor if provided
    if (armor && Array.isArray(armor)) {
      const insertArmor = db.prepare(`
        INSERT INTO character_armor (character_id, location, name, ap, mods, quality, req_mod)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of armor) {
        const reqModVal = a.req_mod !== undefined && a.req_mod !== null && Number.isFinite(Number(a.req_mod)) ? Math.trunc(Number(a.req_mod)) : null;
        insertArmor.run(charId, a.location, a.name, a.ap || 0,
          Array.isArray(a.mods) ? JSON.stringify(a.mods) : '[]',
          a.quality || 'Common', reqModVal);
      }
    }

    // Insert inventory if provided
    if (inventory && Array.isArray(inventory)) {
      const insertItem = db.prepare(`
        INSERT INTO inventory_items (character_id, name, description, quantity, weight, category, quality, effects, used_with, req_mod, is_equipped, container)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of inventory) {
        const reqModVal = item.req_mod !== undefined && item.req_mod !== null && Number.isFinite(Number(item.req_mod)) ? Math.trunc(Number(item.req_mod)) : null;
        const containerVal = item.container === 'backpack' || item.container === 'combat_vest' || item.container === 'stashed' ? item.container : null;
        insertItem.run(charId, item.name, item.description || null, item.quantity || 1,
          item.weight || null, item.category || 'Gear', item.quality || 'Common',
          item.effects ? JSON.stringify(item.effects) : null,
          item.usedWith || item.used_with || null, reqModVal, item.is_equipped ? 1 : 0, containerVal);
      }
    }

    syncSoundConstitutionWounds(Number(charId));

    res.status(201).json({ id: charId, name });
  } catch (err: any) {
    if (err.message?.includes('UNIQUE constraint')) {
      res.status(409).json({ error: 'Character with this name already exists' });
    } else {
      throw err;
    }
  }
});

// PUT /api/characters/:id — Update character (owner, GM, or Admin)
router.put('/:id', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const canAccessAll = isGmOrAdmin(req.user!.role);
  const charId = parseInt(req.params.id as string);

  // Verify ownership (or GM/Admin privilege)
  const existing = (canAccessAll
    ? db.prepare(`SELECT id, portrait_url, traits FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, portrait_url, traits FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, userId)) as
    | { id: number; portrait_url: string | null; traits: string | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const {
    name, portrait_url, theme_color, psy_rating, psyker_type, psy_focus, main_discipline,
    psychic_potential, armour_monger_maintained,
    wounds, wounds_max, fate_points_current, fate_points_max, fatigue, corruption, insanity_points, influence,
    current_focus, current_push_amount,
    heretic_pips, corr_khorne, corr_nurgle, corr_slaanesh, corr_tzeentch, corr_scorn,
    corr_test_30, corr_test_60, corr_test_90, insanity_tests,
    total_xp, aptitudes,
    characteristics, skills, weapons, powers, armor,
    inventory, talents, xp_purchases, traits, elite_advances, cybernetics
  } = req.body;

  let sanitizedPortraitUrl: string | null | undefined = undefined;
  if (portrait_url !== undefined) {
    try {
      sanitizedPortraitUrl = sanitizePortraitUrlForCharacter(portrait_url, existing.id);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Invalid portrait_url' });
      return;
    }
  }

  // Security: only GM/Admin accounts may author or edit automated `effects[]` on Features/Traits.
  // Non-GM saves preserve any existing GM-authored `effects[]` (matched by feature name) and strip unauthorized edits.
  let sanitizedTraitsJson: string | undefined = undefined;
  if (Array.isArray(traits)) {
    let incoming = traits;
    if (!canAccessAll) {
      const priorEffectsByName = new Map<string, unknown[]>();
      if (existing.traits) {
        try {
          const priorArr = JSON.parse(existing.traits);
          if (Array.isArray(priorArr)) {
            for (const p of priorArr) {
              if (p && typeof p === 'object' && p.name && Array.isArray(p.effects) && p.effects.length > 0) {
                priorEffectsByName.set(String(p.name).trim().toLowerCase(), p.effects);
              }
            }
          }
        } catch {}
      }
      incoming = traits.map((t: any) => {
        if (!t || typeof t !== 'object') return t;
        const { effects: _stripped, ...rest } = t;
        const key = String(t.name || '').trim().toLowerCase();
        const priorEff = priorEffectsByName.get(key);
        return priorEff ? { ...rest, effects: priorEff } : rest;
      });
    }
    sanitizedTraitsJson = JSON.stringify(normalizeCharacterTraits(incoming).traits);
  }

  // Update character base fields
  const updates: string[] = [];
  const values: any[] = [];

  const fields: Record<string, any> = {
    name, portrait_url: sanitizedPortraitUrl, theme_color, psy_rating, psyker_type, psy_focus, main_discipline,
    psychic_potential,
    armour_monger_maintained: armour_monger_maintained === true || armour_monger_maintained === 1 ? 1 : (armour_monger_maintained === false || armour_monger_maintained === 0 ? 0 : undefined),
    wounds, wounds_max, fate_points_current, fate_points_max, fatigue, corruption, insanity_points, influence,
    current_focus, current_push_amount,
    heretic_pips, corr_khorne, corr_nurgle, corr_slaanesh, corr_tzeentch, corr_scorn,
    corr_test_30: corr_test_30 === true || corr_test_30 === 1 ? 1 : (corr_test_30 === false || corr_test_30 === 0 ? 0 : undefined),
    corr_test_60: corr_test_60 === true || corr_test_60 === 1 ? 1 : (corr_test_60 === false || corr_test_60 === 0 ? 0 : undefined),
    corr_test_90: corr_test_90 === true || corr_test_90 === 1 ? 1 : (corr_test_90 === false || corr_test_90 === 0 ? 0 : undefined),
    insanity_tests: Array.isArray(insanity_tests) ? JSON.stringify(insanity_tests) : undefined,
    total_xp,
    aptitudes: Array.isArray(aptitudes) ? JSON.stringify(aptitudes) : undefined,
    traits: sanitizedTraitsJson,
    elite_advances: Array.isArray(elite_advances) ? JSON.stringify(elite_advances) : undefined,
    cybernetics: Array.isArray(cybernetics) ? JSON.stringify(cybernetics) : undefined
  };

  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined) {
      updates.push(`${field} = ?`);
      values.push(value);
    }
  }

  const saveTransaction = db.transaction(() => {
    if (updates.length > 0) {
      updates.push(`updated_at = datetime('now')`);
      values.push(charId);
      db.prepare(`UPDATE characters SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    }

    // Update characteristics if provided
    if (characteristics && Array.isArray(characteristics)) {
      const upsertChar = db.prepare(`
        INSERT INTO characteristics (character_id, abbrev, base, modifier, talent, advances, total, unnatural, bonus, temp_damage, perm_damage)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(character_id, abbrev) DO UPDATE SET
          base=excluded.base, modifier=excluded.modifier, talent=excluded.talent, advances=excluded.advances,
          total=excluded.total, unnatural=excluded.unnatural, bonus=excluded.bonus,
          temp_damage=excluded.temp_damage, perm_damage=excluded.perm_damage
      `);
      for (const c of characteristics) {
        upsertChar.run(charId, c.abbrev, c.base || 0, c.modifier || 0, c.talent || 0, c.advances || 0, c.total || 0, c.unnatural || 0, c.bonus || 0, c.temp_damage || 0, c.perm_damage || 0);
      }
    }

    // Update skills if provided (replace all)
    if (skills && Array.isArray(skills)) {
      db.prepare(`DELETE FROM skills WHERE character_id = ?`).run(charId);
      const insertSkill = db.prepare(`
        INSERT INTO skills (character_id, name, characteristic, category, talent, trained, plus_10, plus_20, plus_30, total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of skills) {
        insertSkill.run(charId, s.name, s.characteristic, s.category || 'General', s.talent || 0,
          s.trained ? 1 : 0, s.plus_10 ? 1 : 0, s.plus_20 ? 1 : 0, s.plus_30 ? 1 : 0, s.total || 0);
      }
    }

    // Whenever characteristics are updated (Stats tab or Advancement checkout), recalculate stored
    // skill totals from the new characteristic values. Manual overrides from SkillList send only
    // `{ skills }` without `characteristics`, so they remain untouched.
    if (characteristics && Array.isArray(characteristics)) {
      const charTotals = new Map<string, number>();
      for (const c of characteristics) {
        if (c.abbrev) {
          charTotals.set(String(c.abbrev).toUpperCase(), Number(c.total) || 0);
        }
      }
      const existingSkills = db.prepare(
        `SELECT id, characteristic, talent, trained, plus_10, plus_20, plus_30 FROM skills WHERE character_id = ?`
      ).all(charId) as { id: number; characteristic: string; talent: number; trained: number; plus_10: number; plus_20: number; plus_30: number }[];
      const updateSkillTotal = db.prepare(`UPDATE skills SET total = ? WHERE id = ?`);
      for (const s of existingSkills) {
        const key = String(s.characteristic || '').toUpperCase();
        if (!charTotals.has(key)) continue;
        const baseStat = charTotals.get(key)!;
        const advBonus = s.plus_30 ? 30 : s.plus_20 ? 20 : s.plus_10 ? 10 : s.trained ? 0 : -20;
        const newTotal = Math.max(0, baseStat + (s.talent || 0) + advBonus);
        updateSkillTotal.run(newTotal, s.id);
      }
    }

    // Update weapons if provided (replace all)
    if (weapons && Array.isArray(weapons)) {
      // current_ammo, magazines, and req_mod are owned by the live session / bot flow. Preserve server values
      // for weapons that still exist so a browser holding stale data can't roll back spent rounds, mag swaps, or wipe req_mod.
      const priorAmmo = new Map<string, number | null>();
      const priorMagazines = new Map<string, string>();
      const priorWeaponReqModById = new Map<number, number | null>();
      const priorWeaponReqModByKey = new Map<string, number | null>();
      const priorWeaponContainerById = new Map<number, string | null>();
      for (const row of db.prepare(`SELECT id, name, alias, current_ammo, magazines, req_mod, container FROM weapons WHERE character_id = ?`).all(charId) as any[]) {
        const key = `${String(row.name).toLowerCase()}|${String(row.alias || '').toLowerCase()}`;
        priorAmmo.set(key, row.current_ammo);
        if (typeof row.magazines === 'string' && row.magazines.trim()) {
          priorMagazines.set(key, row.magazines);
        }
        const rm = row.req_mod !== undefined && row.req_mod !== null ? Number(row.req_mod) : null;
        if (row.id) {
          priorWeaponReqModById.set(Number(row.id), rm);
          priorWeaponContainerById.set(Number(row.id), row.container === 'stashed' ? 'stashed' : null);
        }
        if (rm !== null && !priorWeaponReqModByKey.has(key)) {
          priorWeaponReqModByKey.set(key, rm);
        }
      }
      db.prepare(`DELETE FROM weapons WHERE character_id = ?`).run(charId);
      const insertWeapon = db.prepare(`
        INSERT INTO weapons (character_id, name, alias, display_name, category, family, weapon_class, range, rof, damage, type, pen, magazine, current_ammo, qualities, weight, mods, ammo, magazines, image_url, is_equipped, quality, req_mod, container)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const w of weapons) {
        const mag = w.magazine ?? null;
        const ammoKey = `${String(w.name).toLowerCase()}|${String(w.alias || '').toLowerCase()}`;
        const prior = priorAmmo.has(ammoKey) ? priorAmmo.get(ammoKey) : undefined;
        // Stackable ordnance (magazine === null) lets client update quantity directly; guns preserve live server current_ammo.
        let curAmmo: number | null = mag === null && w.current_ammo !== undefined && w.current_ammo !== null
          ? Number(w.current_ammo)
          : (prior !== undefined && prior !== null
            ? prior
            : (w.current_ammo !== undefined && w.current_ammo !== null ? Number(w.current_ammo) : mag));
        if (curAmmo !== null && curAmmo < 0) curAmmo = 0;
        const magsStr = priorMagazines.has(ammoKey)
          ? priorMagazines.get(ammoKey)!
          : (Array.isArray(w.magazines) ? JSON.stringify(w.magazines) : (typeof w.magazines === 'string' ? w.magazines : '[]'));
        let reqModVal: number | null;
        if (w.req_mod !== undefined) {
          reqModVal = w.req_mod !== null && Number.isFinite(Number(w.req_mod)) ? Math.trunc(Number(w.req_mod)) : null;
        } else if (w.id && priorWeaponReqModById.has(Number(w.id))) {
          reqModVal = priorWeaponReqModById.get(Number(w.id)) ?? null;
        } else {
          reqModVal = priorWeaponReqModByKey.has(ammoKey) ? priorWeaponReqModByKey.get(ammoKey)! : null;
        }
        const containerVal: string | null = w.container !== undefined
          ? (w.container === 'stashed' || w.container === 'backpack' || w.container === 'combat_vest' ? w.container : null)
          : (w.id && priorWeaponContainerById.has(Number(w.id)) ? priorWeaponContainerById.get(Number(w.id))! : null);
        const qualitiesStr = typeof w.qualities === 'string'
          ? w.qualities
          : (w.qualities ? JSON.stringify(w.qualities) : null);
        insertWeapon.run(charId, w.name, w.alias || null, w.display_name || w.name,
          w.category, w.family || null, w.weapon_class || null, w.range || null,
          w.rof || null, w.damage || null, w.type || null, w.pen || null,
          mag, curAmmo, qualitiesStr,
          w.weight || null,
          Array.isArray(w.mods) ? JSON.stringify(w.mods) : (typeof w.mods === 'string' ? w.mods : '[]'),
          Array.isArray(w.ammo) ? JSON.stringify(w.ammo) : (typeof w.ammo === 'string' ? w.ammo : '[]'),
          magsStr,
          w.image_url || null, w.is_equipped ? 1 : 0, w.quality || 'Common', reqModVal, containerVal);
      }
    }

    // Update powers if provided (replace all)
    if (powers && Array.isArray(powers)) {
      db.prepare(`DELETE FROM powers WHERE character_id = ?`).run(charId);
      const insertPower = db.prepare(`
        INSERT INTO powers (character_id, name, discipline, technique)
        VALUES (?, ?, ?, ?)
      `);
      for (const p of powers) {
        insertPower.run(charId, p.name, p.discipline || null, p.technique || null);
      }
    }

    // Update armor if provided
    if (armor && Array.isArray(armor)) {
      const priorArmorReqModById = new Map<number, number | null>();
      const priorArmorReqModByKey = new Map<string, number | null>();
      const priorArmorContainerById = new Map<number, string | null>();
      for (const row of db.prepare(`SELECT id, location, name, req_mod, container FROM character_armor WHERE character_id = ?`).all(charId) as any[]) {
        const rm = row.req_mod !== undefined && row.req_mod !== null ? Number(row.req_mod) : null;
        if (row.id) {
          priorArmorReqModById.set(Number(row.id), rm);
          priorArmorContainerById.set(Number(row.id), row.container === 'stashed' ? 'stashed' : null);
        }
        const k = `${String(row.location).toLowerCase()}|${String(row.name).toLowerCase()}`;
        if (rm !== null && !priorArmorReqModByKey.has(k)) {
          priorArmorReqModByKey.set(k, rm);
        }
      }
      db.prepare(`DELETE FROM character_armor WHERE character_id = ?`).run(charId);
      const insertArmor = db.prepare(`
        INSERT INTO character_armor (character_id, location, name, ap, mods, quality, req_mod, container)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of armor) {
        const aKey = `${String(a.location).toLowerCase()}|${String(a.name).toLowerCase()}`;
        let reqModVal: number | null;
        if (a.req_mod !== undefined) {
          reqModVal = a.req_mod !== null && Number.isFinite(Number(a.req_mod)) ? Math.trunc(Number(a.req_mod)) : null;
        } else if (a.id && priorArmorReqModById.has(Number(a.id))) {
          reqModVal = priorArmorReqModById.get(Number(a.id)) ?? null;
        } else {
          reqModVal = priorArmorReqModByKey.has(aKey) ? priorArmorReqModByKey.get(aKey)! : null;
        }
        const containerVal: string | null = a.container !== undefined
          ? (a.container === 'stashed' || a.container === 'backpack' || a.container === 'combat_vest' ? a.container : null)
          : (a.id && priorArmorContainerById.has(Number(a.id)) ? priorArmorContainerById.get(Number(a.id))! : null);
        insertArmor.run(charId, a.location, a.name, a.ap || 0, Array.isArray(a.mods) ? JSON.stringify(a.mods) : (typeof a.mods === 'string' ? a.mods : '[]'), a.quality || 'Common', reqModVal, containerVal);
      }
    }

    // Update inventory if provided (replace all)
    if (inventory && Array.isArray(inventory)) {
      const priorInvReqModById = new Map<number, number | null>();
      const priorInvReqModByKey = new Map<string, number | null>();
      const priorInvEquippedById = new Map<number, number>();
      const priorInvEquippedByKey = new Map<string, number>();
      const priorInvContainerById = new Map<number, string | null>();
      const priorInvContainerByKey = new Map<string, string | null>();
      for (const row of db.prepare(`SELECT id, name, category, req_mod, is_equipped, container FROM inventory_items WHERE character_id = ?`).all(charId) as any[]) {
        const rm = row.req_mod !== undefined && row.req_mod !== null ? Number(row.req_mod) : null;
        const eq = row.is_equipped ? 1 : 0;
        const cont = row.container === 'backpack' || row.container === 'combat_vest' || row.container === 'stashed' ? row.container : null;
        if (row.id) {
          priorInvReqModById.set(Number(row.id), rm);
          priorInvEquippedById.set(Number(row.id), eq);
          priorInvContainerById.set(Number(row.id), cont);
        }
        const k = `${String(row.name).toLowerCase()}|${String(row.category || 'Gear').toLowerCase()}`;
        if (rm !== null && !priorInvReqModByKey.has(k)) {
          priorInvReqModByKey.set(k, rm);
        }
        if (eq === 1 && !priorInvEquippedByKey.has(k)) {
          priorInvEquippedByKey.set(k, eq);
        }
        if (cont !== null && !priorInvContainerByKey.has(k)) {
          priorInvContainerByKey.set(k, cont);
        }
      }
      db.prepare(`DELETE FROM inventory_items WHERE character_id = ?`).run(charId);
      const insertItem = db.prepare(`
        INSERT INTO inventory_items (character_id, name, description, quantity, weight, category, quality, effects, used_with, req_mod, is_equipped, container)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of inventory) {
        const iKey = `${String(item.name).toLowerCase()}|${String(item.category || 'Gear').toLowerCase()}`;
        let reqModVal: number | null;
        if (item.req_mod !== undefined) {
          reqModVal = item.req_mod !== null && Number.isFinite(Number(item.req_mod)) ? Math.trunc(Number(item.req_mod)) : null;
        } else if (item.id && priorInvReqModById.has(Number(item.id))) {
          reqModVal = priorInvReqModById.get(Number(item.id)) ?? null;
        } else {
          reqModVal = priorInvReqModByKey.has(iKey) ? priorInvReqModByKey.get(iKey)! : null;
        }
        const equippedVal = item.is_equipped !== undefined
          ? (item.is_equipped ? 1 : 0)
          : (item.id && priorInvEquippedById.has(Number(item.id))
              ? priorInvEquippedById.get(Number(item.id))!
              : (priorInvEquippedByKey.get(iKey) ?? 0));
        const containerVal: string | null = item.container !== undefined
          ? (item.container === 'backpack' || item.container === 'combat_vest' || item.container === 'stashed' ? item.container : null)
          : (item.id && priorInvContainerById.has(Number(item.id))
              ? (priorInvContainerById.get(Number(item.id)) ?? null)
              : (priorInvContainerByKey.get(iKey) ?? null));
        insertItem.run(
          charId, item.name, item.description || null, item.quantity || 1,
          item.weight || null, item.category || 'Gear', item.quality || 'Common',
          typeof item.effects === 'string' ? item.effects : (item.effects ? JSON.stringify(item.effects) : null),
          item.usedWith || item.used_with || null, reqModVal, equippedVal, containerVal
        );
      }
    }

    // Update talents if provided (replace all)
    if (talents && Array.isArray(talents)) {
      db.prepare(`DELETE FROM talents WHERE character_id = ?`).run(charId);
      const insertTalent = db.prepare(`
        INSERT INTO talents (character_id, name, specialisation, tier, description, prerequisites, source)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of talents) {
        insertTalent.run(charId, t.name, t.specialisation || null, t.tier || 1, t.description || null, t.prerequisites || null, t.source || null);
      }
    }

    // Update xp_purchases if provided (replace all)
    if (xp_purchases && Array.isArray(xp_purchases)) {
      db.prepare(`DELETE FROM xp_purchases WHERE character_id = ?`).run(charId);
      const insertXp = db.prepare(`
        INSERT INTO xp_purchases (character_id, category, name, advance_level, xp_cost)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const xp of xp_purchases) {
        insertXp.run(charId, xp.category, xp.name, xp.advance_level, xp.xp_cost || 0);
      }
    }

    // Dynamically recalculate 2.5E Sound Constitution (+TB Wounds) whenever talents or Toughness change
    syncSoundConstitutionWounds(Number(charId));
  });

  saveTransaction();

  // If portrait_url changed away from a previously uploaded local file, clean up the replaced files
  if (sanitizedPortraitUrl !== undefined && existing.portrait_url && existing.portrait_url !== sanitizedPortraitUrl) {
    deletePortraitFiles(existing.portrait_url, existing.id);
  }

  res.json({ ok: true });
});

// POST /api/characters/:id/portrait — Upload compressed portrait pair (full + 256x256 thumb) or set external URL
router.post('/:id/portrait', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const canEditAll = isGmOrAdmin(req.user!.role);
  const charId = parseInt(req.params.id as string, 10);
  if (Number.isNaN(charId)) {
    res.status(400).json({ error: 'Invalid character id' });
    return;
  }

  const existing = (canEditAll
    ? db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, userId)) as
    | { id: number; portrait_url: string | null }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const { fullDataUrl, thumbDataUrl, externalUrl } = req.body as {
    fullDataUrl?: unknown;
    thumbDataUrl?: unknown;
    externalUrl?: unknown;
  };

  try {
    let nextPortraitUrl: string;
    if (fullDataUrl !== undefined || thumbDataUrl !== undefined) {
      const full = decodeAndValidateImageDataUrl(fullDataUrl, MAX_FULL_BYTES, 'Full portrait');
      const thumb = decodeAndValidateImageDataUrl(thumbDataUrl, MAX_THUMB_BYTES, 'Thumbnail');
      nextPortraitUrl = savePortraitPair(charId, full.buffer, full.ext, thumb.buffer, thumb.ext);
    } else if (externalUrl !== undefined) {
      nextPortraitUrl = validateExternalPortraitUrl(externalUrl);
    } else {
      res.status(400).json({ error: 'Provide either an uploaded portrait or an image URL.' });
      return;
    }

    db.prepare(`UPDATE characters SET portrait_url = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(nextPortraitUrl, charId);

    // Delete replaced local portrait files (if different from the newly written hash)
    if (existing.portrait_url && existing.portrait_url !== nextPortraitUrl) {
      deletePortraitFiles(existing.portrait_url, charId);
    }

    res.json({ ok: true, portrait_url: nextPortraitUrl });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to save portrait' });
  }
});

// DELETE /api/characters/:id/portrait — Remove character portrait and delete local files
router.delete('/:id/portrait', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const canEditAll = isGmOrAdmin(req.user!.role);
  const charId = parseInt(req.params.id as string, 10);
  if (Number.isNaN(charId)) {
    res.status(400).json({ error: 'Invalid character id' });
    return;
  }

  const existing = (canEditAll
    ? db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, userId)) as
    | { id: number; portrait_url: string | null }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  db.prepare(`UPDATE characters SET portrait_url = NULL, updated_at = datetime('now') WHERE id = ?`).run(charId);
  if (existing.portrait_url) {
    deletePortraitFiles(existing.portrait_url, charId);
  }
  res.json({ ok: true, portrait_url: null });
});

// PATCH /api/characters/:id/weapons/:weaponId/ammo — Live-synced ammo & magazine adjustment / tactical swap from Web Sheet
router.patch('/:id/weapons/:weaponId/ammo', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const canEditAll = isGmOrAdmin(req.user!.role);
  const charId = parseInt(req.params.id as string, 10);
  const weaponId = parseInt(req.params.weaponId as string, 10);
  const { current_ammo, magazines } = req.body;

  const hasMags = Array.isArray(magazines);
  const hasAmmoNum = typeof current_ammo === 'number' && !Number.isNaN(current_ammo);
  if (!hasAmmoNum && !hasMags) {
    res.status(400).json({ error: 'current_ammo (number) or magazines (array) is required' });
    return;
  }

  const existing = canEditAll
    ? db.prepare(`SELECT id FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, userId);

  if (!existing) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const weapon = db.prepare(`SELECT id, name, family, weapon_class, magazine, magazines FROM weapons WHERE id = ? AND character_id = ?`).get(weaponId, charId) as
    | { id: number; name?: string; family?: string | null; weapon_class?: string | null; magazine?: number | null; magazines?: string | null }
    | undefined;
  if (!weapon) {
    res.status(404).json({ error: 'Weapon not found' });
    return;
  }

  const isOrdnance = (() => {
    const n = (weapon.name || '').toLowerCase();
    if (/\b(launcher|bolter|rifle|gun|pistol|cannon|mortar|carbine|shotgun)\b/i.test(n)) return false;
    const c = (weapon.weapon_class || '').toLowerCase();
    const f = (weapon.family || '').toLowerCase();
    return c === 'thrown' || f === 'thrown' || f === 'grenade' || f === 'grenades' || f === 'explosive' || f === 'explosives' || f === 'missile' || f === 'missiles' || /\b(grenade|missile|mine|det-?charge|demolition charge|melta bomb|fire bomb|smoke bomb)\b/i.test(n);
  })();

  let sanitizedMags: Array<{ id: string; rounds: number; capacity: number; ammoType: string; loaded: boolean; weight?: number }> | null = null;
  if (isOrdnance) {
    // Stackable ordnance (grenades, missiles, mines) never uses gun magazines
    sanitizedMags = [];
  } else if (hasMags) {
    let seenLoaded = false;
    sanitizedMags = (magazines as any[]).slice(0, 60).map((m, idx) => {
      const cap = Math.max(1, Math.min(9999, Math.floor(Number(m?.capacity) || 1)));
      const rounds = Math.max(0, Math.min(cap, Math.floor(Number(m?.rounds) || 0)));
      const isLoaded = Boolean(m?.loaded) && !seenLoaded;
      if (isLoaded) seenLoaded = true;
      const weightNum = m?.weight !== undefined && m?.weight !== null && m?.weight !== '' && Number.isFinite(Number(m.weight))
        ? Math.max(0, Math.round(Number(m.weight) * 100) / 100)
        : undefined;
      return {
        id: typeof m?.id === 'string' && m.id.trim() ? m.id.trim().substring(0, 64) : `mag_${Date.now()}_${idx}`,
        rounds,
        capacity: cap,
        ammoType: typeof m?.ammoType === 'string' && m.ammoType.trim() ? m.ammoType.trim().substring(0, 80) : 'Standard',
        loaded: isLoaded,
        ...(weightNum !== undefined ? { weight: weightNum } : {}),
      };
    });
    if (sanitizedMags.length > 0 && !seenLoaded) {
      sanitizedMags[0].loaded = true;
    }
  } else if (hasAmmoNum && weapon.magazines) {
    // Keep existing loaded magazine's rounds in sync on legacy current_ammo-only PATCH
    try {
      const parsed = JSON.parse(weapon.magazines);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clampedLegacy = Math.max(0, Math.floor(current_ammo));
        const loadedIdx = parsed.findIndex((m: any) => m?.loaded);
        const idx = loadedIdx >= 0 ? loadedIdx : 0;
        const cap = Math.max(1, Math.floor(Number(parsed[idx]?.capacity) || 1));
        parsed[idx] = { ...parsed[idx], loaded: true, rounds: Math.min(cap, clampedLegacy) };
        sanitizedMags = parsed;
      }
    } catch {}
  }

  const loadedMag = sanitizedMags?.find(m => m.loaded);
  const clamped = loadedMag !== undefined
    ? loadedMag.rounds
    : Math.max(0, Math.floor(current_ammo));

  if (sanitizedMags !== null) {
    db.prepare(`UPDATE weapons SET current_ammo = ?, magazines = ? WHERE id = ?`).run(clamped, JSON.stringify(sanitizedMags), weapon.id);
  } else {
    db.prepare(`UPDATE weapons SET current_ammo = ? WHERE id = ?`).run(clamped, weapon.id);
  }
  db.prepare(`UPDATE characters SET updated_at = datetime('now') WHERE id = ?`).run(charId);
  res.json({ ok: true, weaponId: weapon.id, current_ammo: clamped, ...(sanitizedMags !== null ? { magazines: sanitizedMags } : {}) });
});

// DELETE /api/characters/:id (owner or Admin)
router.delete('/:id', (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const isAdmin = req.user!.role === 'admin';
  const charId = req.params.id as string;

  const existing = (isAdmin
    ? db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, portrait_url FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, userId)) as
    | { id: number; portrait_url: string | null }
    | undefined;

  const result = isAdmin
    ? db.prepare(`DELETE FROM characters WHERE id = ?`).run(charId)
    : db.prepare(`DELETE FROM characters WHERE id = ? AND discord_user_id = ?`).run(charId, userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }
  if (existing?.portrait_url) {
    deletePortraitFiles(existing.portrait_url, existing.id);
  }
  res.json({ ok: true });
});

// POST /api/characters/import — Import from Google Sheet
router.post('/import', async (req: Request, res: Response) => {
  const userId = req.user!.discord_id;
  const { sheetUrl } = req.body;

  if (!sheetUrl) {
    res.status(400).json({ error: 'Google Sheet URL is required' });
    return;
  }

  try {
    const character = await importFromGoogleSheet(sheetUrl, userId);
    res.status(201).json(character);
  } catch (error: any) {
    console.error('Import error:', error);
    res.status(400).json({ error: error.message || 'Failed to import character' });
  }
});

// POST /api/characters/:id/xp-log — Adjust total_xp by delta with a required reason and log it
router.post('/:id/xp-log', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const delta = Math.trunc(Number(req.body?.delta));
  const reason = String(req.body?.reason || '').trim().substring(0, 240);

  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'A non-zero XP amount is required.' });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: 'A reason is required to adjust XP.' });
    return;
  }

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, total_xp FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, total_xp FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; total_xp?: number }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'manual';
  const result = db.transaction(() => {
    const cur = Number(character.total_xp ?? 0) || 0;
    const next = Math.max(0, cur + delta);
    db.prepare(`UPDATE characters SET total_xp = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO xp_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const xp_log = db.prepare(`SELECT * FROM xp_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { total_xp: next, xp_log };
  })();

  res.json(result);
});

// DELETE /api/characters/:id/xp-log/:logId — GM/Admin only: delete a log row and reverse its delta
router.delete('/:id/xp-log/:logId', (req: Request, res: Response) => {
  const user = req.user!;
  if (!isGmOrAdmin(user.role)) {
    res.status(403).json({ error: 'Only GMs or Admins can delete XP log entries.' });
    return;
  }
  const charId = parseInt(String(req.params.id), 10);
  const logId = parseInt(String(req.params.logId), 10);
  const row = db.prepare(`SELECT id, delta FROM xp_log WHERE id = ? AND character_id = ?`).get(logId, charId) as
    | { id: number; delta: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'XP log entry not found' });
    return;
  }

  const result = db.transaction(() => {
    const ch = db.prepare(`SELECT total_xp FROM characters WHERE id = ?`).get(charId) as { total_xp?: number } | undefined;
    const cur = Number(ch?.total_xp ?? 0) || 0;
    const next = Math.max(0, cur - row.delta);
    db.prepare(`DELETE FROM xp_log WHERE id = ? AND character_id = ?`).run(logId, charId);
    db.prepare(`UPDATE characters SET total_xp = ?, updated_at = datetime('now') WHERE id = ?`).run(next, charId);
    const xp_log = db.prepare(`SELECT * FROM xp_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(charId);
    return { total_xp: next, xp_log };
  })();

  res.json(result);
});

// POST /api/characters/:id/influence-log — Adjust influence by delta with a required reason and log it
router.post('/:id/influence-log', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const delta = Math.trunc(Number(req.body?.delta));
  const reason = String(req.body?.reason || '').trim().substring(0, 240);

  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'A non-zero Influence amount is required.' });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: 'A reason is required to adjust Influence.' });
    return;
  }

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, influence FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, influence FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; influence?: number }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'manual';
  const result = db.transaction(() => {
    const cur = Number(character.influence ?? 0) || 0;
    const next = Math.max(0, cur + delta);
    db.prepare(`UPDATE characters SET influence = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO influence_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const influence_log = db.prepare(`SELECT * FROM influence_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { influence: next, influence_log };
  })();

  res.json(result);
});

// DELETE /api/characters/:id/influence-log/:logId — GM/Admin only: delete a log row and reverse its delta
router.delete('/:id/influence-log/:logId', (req: Request, res: Response) => {
  const user = req.user!;
  if (!isGmOrAdmin(user.role)) {
    res.status(403).json({ error: 'Only GMs or Admins can delete Influence log entries.' });
    return;
  }
  const charId = parseInt(String(req.params.id), 10);
  const logId = parseInt(String(req.params.logId), 10);
  const row = db.prepare(`SELECT id, delta FROM influence_log WHERE id = ? AND character_id = ?`).get(logId, charId) as
    | { id: number; delta: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Influence log entry not found' });
    return;
  }

  const result = db.transaction(() => {
    const ch = db.prepare(`SELECT influence FROM characters WHERE id = ?`).get(charId) as { influence?: number } | undefined;
    const cur = Number(ch?.influence ?? 0) || 0;
    const next = Math.max(0, cur - row.delta);
    db.prepare(`DELETE FROM influence_log WHERE id = ? AND character_id = ?`).run(logId, charId);
    db.prepare(`UPDATE characters SET influence = ?, updated_at = datetime('now') WHERE id = ?`).run(next, charId);
    const influence_log = db.prepare(`SELECT * FROM influence_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(charId);
    return { influence: next, influence_log };
  })();

  res.json(result);
});

// POST /api/characters/:id/downtime-log — Adjust downtime_actions by delta with a required reason and log it
router.post('/:id/downtime-log', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const delta = Math.trunc(Number(req.body?.delta));
  const reason = String(req.body?.reason || '').trim().substring(0, 240);

  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'A non-zero Downtime amount is required.' });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: 'A reason is required to adjust Downtime Actions.' });
    return;
  }

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, downtime_actions FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, downtime_actions FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; downtime_actions?: number | null }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'manual';
  const allowance = computeDowntimeAllowance(db, character.id);
  const result = db.transaction(() => {
    const cur =
      character.downtime_actions !== null && character.downtime_actions !== undefined
        ? Number(character.downtime_actions)
        : allowance.cycleDowntime;
    const next = Math.max(0, cur + delta);
    db.prepare(`UPDATE characters SET downtime_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO downtime_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const downtime_log = db.prepare(`SELECT * FROM downtime_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { downtime_actions: next, downtime_allowance: allowance, downtime_log };
  })();

  res.json(result);
});

// POST /api/characters/:id/downtime-reset — Reset downtime_actions to the character's 5-day Narrative Cycle allowance
router.post('/:id/downtime-reset', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const reason = String(req.body?.reason || '').trim().substring(0, 240) || 'Narrative Cycle Reset (5-day allowance)';

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, downtime_actions FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, downtime_actions FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; downtime_actions?: number | null }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'reset';
  const allowance = computeDowntimeAllowance(db, character.id);
  const result = db.transaction(() => {
    const cur =
      character.downtime_actions !== null && character.downtime_actions !== undefined
        ? Number(character.downtime_actions)
        : allowance.cycleDowntime;
    const next = allowance.cycleDowntime;
    const delta = next - cur;
    db.prepare(`UPDATE characters SET downtime_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO downtime_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const downtime_log = db.prepare(`SELECT * FROM downtime_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { downtime_actions: next, downtime_allowance: allowance, downtime_log };
  })();

  res.json(result);
});

// DELETE /api/characters/:id/downtime-log/:logId — GM/Admin only: delete a log row and reverse its delta
router.delete('/:id/downtime-log/:logId', (req: Request, res: Response) => {
  const user = req.user!;
  if (!isGmOrAdmin(user.role)) {
    res.status(403).json({ error: 'Only GMs or Admins can delete Downtime log entries.' });
    return;
  }
  const charId = parseInt(String(req.params.id), 10);
  const logId = parseInt(String(req.params.logId), 10);
  const row = db.prepare(`SELECT id, delta FROM downtime_log WHERE id = ? AND character_id = ?`).get(logId, charId) as
    | { id: number; delta: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Downtime log entry not found' });
    return;
  }

  const allowance = computeDowntimeAllowance(db, charId);
  const result = db.transaction(() => {
    const ch = db.prepare(`SELECT downtime_actions FROM characters WHERE id = ?`).get(charId) as { downtime_actions?: number | null } | undefined;
    const cur = ch?.downtime_actions !== null && ch?.downtime_actions !== undefined ? Number(ch.downtime_actions) : allowance.cycleDowntime;
    const next = Math.max(0, cur - row.delta);
    db.prepare(`DELETE FROM downtime_log WHERE id = ? AND character_id = ?`).run(logId, charId);
    db.prepare(`UPDATE characters SET downtime_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, charId);
    const downtime_log = db.prepare(`SELECT * FROM downtime_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(charId);
    return { downtime_actions: next, downtime_allowance: allowance, downtime_log };
  })();

  res.json(result);
});

// POST /api/characters/:id/social-log — Adjust social_actions by delta with a required reason and log it
router.post('/:id/social-log', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const delta = Math.trunc(Number(req.body?.delta));
  const reason = String(req.body?.reason || '').trim().substring(0, 240);

  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'A non-zero Social Actions amount is required.' });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: 'A reason is required to adjust Social Actions.' });
    return;
  }

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, social_actions FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, social_actions FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; social_actions?: number | null }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'manual';
  const allowance = computeDowntimeAllowance(db, character.id);
  const result = db.transaction(() => {
    const cur =
      character.social_actions !== null && character.social_actions !== undefined
        ? Number(character.social_actions)
        : allowance.cycleSocial;
    const next = Math.max(0, cur + delta);
    db.prepare(`UPDATE characters SET social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO social_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const social_log = db.prepare(`SELECT * FROM social_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { social_actions: next, downtime_allowance: allowance, social_log };
  })();

  res.json(result);
});

// POST /api/characters/:id/social-reset — Reset social_actions to the character's 5-day Narrative Cycle allowance
router.post('/:id/social-reset', (req: Request, res: Response) => {
  const user = req.user!;
  const charId = parseInt(String(req.params.id), 10);
  const canAccessAll = isGmOrAdmin(user.role);
  const reason = String(req.body?.reason || '').trim().substring(0, 240) || 'Narrative Cycle Reset (5-day Social allowance)';

  const character = (canAccessAll
    ? db.prepare(`SELECT id, discord_user_id, social_actions FROM characters WHERE id = ?`).get(charId)
    : db.prepare(`SELECT id, discord_user_id, social_actions FROM characters WHERE id = ? AND discord_user_id = ?`).get(charId, user.discord_id)) as
    | { id: number; discord_user_id: string; social_actions?: number | null }
    | undefined;

  if (!character) {
    res.status(404).json({ error: 'Character not found' });
    return;
  }

  const source = canAccessAll && character.discord_user_id !== user.discord_id ? 'gm' : 'reset';
  const allowance = computeDowntimeAllowance(db, character.id);
  const result = db.transaction(() => {
    const cur =
      character.social_actions !== null && character.social_actions !== undefined
        ? Number(character.social_actions)
        : allowance.cycleSocial;
    const next = allowance.cycleSocial;
    const delta = next - cur;
    db.prepare(`UPDATE characters SET social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, character.id);
    db.prepare(`
      INSERT INTO social_log (character_id, delta, balance_after, source, reason, actor_discord_id, actor_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(character.id, delta, next, source, reason, user.discord_id, user.username || null);
    const social_log = db.prepare(`SELECT * FROM social_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(character.id);
    return { social_actions: next, downtime_allowance: allowance, social_log };
  })();

  res.json(result);
});

// DELETE /api/characters/:id/social-log/:logId — GM/Admin only: delete a log row and reverse its delta
router.delete('/:id/social-log/:logId', (req: Request, res: Response) => {
  const user = req.user!;
  if (!isGmOrAdmin(user.role)) {
    res.status(403).json({ error: 'Only GMs or Admins can delete Social log entries.' });
    return;
  }
  const charId = parseInt(String(req.params.id), 10);
  const logId = parseInt(String(req.params.logId), 10);
  const row = db.prepare(`SELECT id, delta FROM social_log WHERE id = ? AND character_id = ?`).get(logId, charId) as
    | { id: number; delta: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Social log entry not found' });
    return;
  }

  const allowance = computeDowntimeAllowance(db, charId);
  const result = db.transaction(() => {
    const ch = db.prepare(`SELECT social_actions FROM characters WHERE id = ?`).get(charId) as { social_actions?: number | null } | undefined;
    const cur = ch?.social_actions !== null && ch?.social_actions !== undefined ? Number(ch.social_actions) : allowance.cycleSocial;
    const next = Math.max(0, cur - row.delta);
    db.prepare(`DELETE FROM social_log WHERE id = ? AND character_id = ?`).run(logId, charId);
    db.prepare(`UPDATE characters SET social_actions = ?, updated_at = datetime('now') WHERE id = ?`).run(next, charId);
    const social_log = db.prepare(`SELECT * FROM social_log WHERE character_id = ? ORDER BY id DESC LIMIT 100`).all(charId);
    return { social_actions: next, downtime_allowance: allowance, social_log };
  })();

  res.json(result);
});

export default router;
