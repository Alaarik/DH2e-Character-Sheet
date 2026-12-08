/**
 * Data-Driven Custom GM Background Feature Effects (DH 2.5E)
 * Stored as JSON directly on each character's Feature entry (`characters.traits[].effects`),
 * so retiring or deleting a character leaves zero orphaned code in the codebase.
 */

export type CustomFeatureEffectType =
  | 'skill_bonus'
  | 'char_bonus'
  | 'attack_bonus'
  | 'power_bonus'
  | 'init_bonus'
  | 'fatigue_bonus'
  | 'ap_bonus'
  | 'req_bonus'
  | 'reminder';

export type CustomFeatureTrigger = 'test' | 'attack' | 'power' | 'init' | 'req' | 'damage';

export const CANONICAL_STATUS_CONDITIONS = [
  'On Fire',
  'Stunned',
  'Surprised',
  'Prone',
  'Pinned',
  'Blood Loss',
  'Helpless',
  'Unconscious',
  'Blinded',
  'Deafened',
  'Grappled',
  'Cold Exposure',
  'Heat Exposure',
  'Delayed',
] as const;

export const CANONICAL_SELF_CONDITIONS = [
  ...CANONICAL_STATUS_CONDITIONS,
  'Injured',
  'Lightly Injured',
  'Heavily Injured',
  'Critically Injured',
  'Fatigued',
] as const;

export interface CustomFeatureEffect {
  type: CustomFeatureEffectType;
  /** Optional free-text condition (e.g. "Sight only", "vs Fear"). Always renders as a reminder instead of blindly adding flat mods. */
  condition?: string;
  /** Optional Combat Tracker target status matcher (e.g. "On Fire", "Stunned, Prone"). Auto-applies when target has status; reminds if no target selected. */
  targetCondition?: string;
  /** Optional acting character status/health matcher (e.g. "Injured", "Heavily Injured", "Fatigued", "On Fire", "Prone"). */
  selfCondition?: string;
  // skill_bonus (and optional reminder filter)
  skills?: string[];         // e.g. ['Awareness', 'Scrutiny'] or ['*']
  // char_bonus (and optional reminder filter)
  chars?: string[];          // e.g. ['WP', 'PER']
  // shared numeric value (skill_bonus, char_bonus, init_bonus, ap_bonus, req_bonus)
  value?: number;
  dosBonus?: number;
  /** Optional reroll reminder flag on skill_bonus / char_bonus (e.g. once-per-encounter reroll). */
  reroll?: boolean;
  // attack_bonus (and optional reminder filter)
  scope?: string;            // 'all' | 'melee' | 'ranged' | weapon family/name (e.g. 'las', 'bolt', 'force')
  hitMod?: number;
  dmgBonus?: number;
  penBonus?: number;
  addQuality?: string;
  /** Optional damage type filter on attack_bonus / ap_bonus (e.g. 'Energy', 'Impact', 'Rending', 'Explosive', 'Flame'). */
  damageType?: string;
  /** Optional range band filter on attack_bonus (e.g. 'Point Blank', 'Short', 'Standard', 'Long', 'Extreme'; comma-separated). */
  rangeBand?: string;
  /** Optional fire/action mode filter on attack_bonus (e.g. 'standard', 'semi', 'full', 'aim', 'called_shot', 'charge', 'all_out'). */
  fireMode?: string;
  // power_bonus (and optional reminder filter)
  focusMod?: number;
  prAdjust?: number;
  phenomenaMod?: number;
  discipline?: string;
  /** Optional specific power name substring filter (e.g. 'Molten Beam', 'Flame Breath'). */
  powerName?: string;
  /** Optional psychic focus filter ('fettered' | 'unfettered' | 'push'; comma-separated). */
  focusMode?: string;
  // init_bonus
  rollTwoKeepHighest?: boolean;
  // fatigue_bonus
  ignoreLevels?: number;
  thresholdBonus?: number;
  // ap_bonus
  locations?: string[];      // empty/omitted = all locations; e.g. ['Head', 'Body']
  // req_bonus
  category?: string;         // optional requisition category filter
  // reminder
  triggers?: CustomFeatureTrigger[];
  text?: string;
}

export interface CharacterTraitEntry {
  name: string;
  description: string;
  type?: string;
  source?: string;
  effects?: CustomFeatureEffect[];
}

const VALID_TYPES = new Set<CustomFeatureEffectType>([
  'skill_bonus',
  'char_bonus',
  'attack_bonus',
  'power_bonus',
  'init_bonus',
  'fatigue_bonus',
  'ap_bonus',
  'req_bonus',
  'reminder',
]);

const TYPE_ALIASES: Record<string, CustomFeatureEffectType | 'damage_bonus_auto'> = {
  skill_bonus: 'skill_bonus',
  skill: 'skill_bonus',
  skills: 'skill_bonus',
  char_bonus: 'char_bonus',
  characteristic_bonus: 'char_bonus',
  characteristic: 'char_bonus',
  stat_bonus: 'char_bonus',
  attack_bonus: 'attack_bonus',
  weapon_bonus: 'attack_bonus',
  combat_bonus: 'attack_bonus',
  attack: 'attack_bonus',
  power_bonus: 'power_bonus',
  psyker_bonus: 'power_bonus',
  psychic_bonus: 'power_bonus',
  power: 'power_bonus',
  psyker: 'power_bonus',
  damage_bonus: 'damage_bonus_auto',
  dmg_bonus: 'damage_bonus_auto',
  damage: 'damage_bonus_auto',
  init_bonus: 'init_bonus',
  initiative_bonus: 'init_bonus',
  initiative: 'init_bonus',
  fatigue_bonus: 'fatigue_bonus',
  fatigue: 'fatigue_bonus',
  ap_bonus: 'ap_bonus',
  armor_bonus: 'ap_bonus',
  armour_bonus: 'ap_bonus',
  ap: 'ap_bonus',
  req_bonus: 'req_bonus',
  requisition_bonus: 'req_bonus',
  requisition: 'req_bonus',
  reminder: 'reminder',
  note: 'reminder',
};

function firstDefined(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  return undefined;
}

function firstString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  const v = firstDefined(obj, keys);
  if (typeof v === 'string' && v.trim()) return v.trim();
  return undefined;
}

function hasEffectiveFields(eff: CustomFeatureEffect): boolean {
  switch (eff.type) {
    case 'skill_bonus':
    case 'char_bonus':
      return Boolean(eff.value || eff.dosBonus || eff.reroll);
    case 'attack_bonus':
      return Boolean(eff.hitMod || eff.dmgBonus || eff.penBonus || eff.dosBonus || eff.addQuality);
    case 'power_bonus':
      return Boolean(eff.focusMod || eff.prAdjust || eff.phenomenaMod || eff.dmgBonus || eff.penBonus || eff.dosBonus);
    case 'init_bonus':
      return Boolean(eff.value || eff.rollTwoKeepHighest);
    case 'fatigue_bonus':
      return Boolean(eff.ignoreLevels || eff.thresholdBonus);
    case 'ap_bonus':
    case 'req_bonus':
      return Boolean(eff.value);
    case 'reminder':
      return Boolean(eff.text);
  }
}

export interface ParsedCustomFeatureJson {
  effects: CustomFeatureEffect[];
  warnings: string[];
  error: string | null;
  featureMeta?: { name?: string; description?: string; source?: string };
}

/**
 * Parse GM-pasted JSON into validated CustomFeatureEffect[] rules.
 * Supports:
 *  - Markdown ```json ... ``` fenced blocks
 *  - Array of effect objects: `[ { "type": "power_bonus", ... } ]`
 *  - Single effect object: `{ "type": "power_bonus", ... }`
 *  - Full feature object (or array of feature objects): `{ "name": "...", "description": "...", "effects": [ ... ] }`
 *  - Common field & type aliases (e.g. `damageBonus`, `target_condition`, `type: "damage_bonus"`)
 */
export function parseCustomFeatureJson(rawText: string): ParsedCustomFeatureJson {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { effects: [], warnings: [], error: null };
  }
  // Strip optional markdown code fences (```json ... ```)
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch (err: any) {
    return {
      effects: [],
      warnings: [],
      error: `Invalid JSON syntax: ${err?.message || 'Parse error'}`,
    };
  }

  let featureMeta: { name?: string; description?: string; source?: string } | undefined;
  let rawItems: unknown[] = [];

  const extractFeatureMeta = (obj: Record<string, unknown>) => {
    const meta: { name?: string; description?: string; source?: string } = {};
    if (typeof obj.name === 'string' && obj.name.trim()) meta.name = obj.name.trim();
    if (typeof obj.description === 'string' && obj.description.trim()) meta.description = obj.description.trim();
    if (typeof obj.source === 'string' && obj.source.trim()) meta.source = obj.source.trim();
    if (meta.name || meta.description || meta.source) return meta;
    return undefined;
  };

  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const rec = entry as Record<string, unknown>;
        const nested = rec.effects ?? rec.rules ?? rec.bonuses;
        if (Array.isArray(nested)) {
          if (!featureMeta) featureMeta = extractFeatureMeta(rec);
          rawItems.push(...nested);
          continue;
        }
      }
      rawItems.push(entry);
    }
  } else if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    const nested = rec.effects ?? rec.rules ?? rec.bonuses;
    if (Array.isArray(nested)) {
      featureMeta = extractFeatureMeta(rec);
      rawItems = nested;
    } else {
      rawItems = [rec];
    }
  } else {
    return {
      effects: [],
      warnings: [],
      error: 'JSON must be an effect object, an array of effects, or a feature object containing "effects": [...].',
    };
  }

  const warnings: string[] = [];
  const effects = sanitizeCustomFeatureEffects(rawItems, warnings);

  if (rawItems.length > 0 && effects.length === 0) {
    return {
      effects: [],
      warnings,
      featureMeta,
      error: warnings[0] || 'No valid automation rules found in JSON. Check "type" (e.g. power_bonus, attack_bonus, skill_bonus) and bonus fields.',
    };
  }

  return { effects, warnings, error: null, featureMeta };
}

export function sanitizeCustomFeatureEffects(raw: unknown, warnings?: string[]): CustomFeatureEffect[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomFeatureEffect[] = [];

  const num = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : undefined;
  };
  const strArr = (v: unknown): string[] | undefined => {
    if (Array.isArray(v)) {
      const list = v.map(x => String(x || '').trim()).filter(Boolean);
      return list.length ? list : undefined;
    }
    if (typeof v === 'string' && v.trim()) {
      const list = v.split(',').map(s => s.trim()).filter(Boolean);
      return list.length ? list : undefined;
    }
    return undefined;
  };

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') {
      warnings?.push(`Entry #${i + 1} is not an object and was skipped.`);
      continue;
    }
    const obj = item as Record<string, unknown>;
    const rawTypeKey = String(obj.type || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    let mappedType = TYPE_ALIASES[rawTypeKey];

    // If `type` was omitted, infer it cleanly from the fields present
    if (!mappedType && !rawTypeKey) {
      if (firstDefined(obj, ['focusMod', 'focus_mod', 'prAdjust', 'pr_adjust', 'phenomenaMod', 'discipline', 'powerName', 'power_name', 'focusMode'])) {
        mappedType = 'power_bonus';
      } else if (firstDefined(obj, ['hitMod', 'hit_mod', 'scope', 'addQuality', 'rangeBand', 'fireMode'])) {
        mappedType = 'attack_bonus';
      } else if (firstDefined(obj, ['dmgBonus', 'damageBonus', 'damage_bonus', 'dmg_bonus', 'damage', 'dmg', 'penBonus', 'pen_bonus', 'pen'])) {
        mappedType = 'damage_bonus_auto';
      } else if (firstDefined(obj, ['skills', 'skill'])) {
        mappedType = 'skill_bonus';
      } else if (firstDefined(obj, ['chars', 'char', 'characteristics'])) {
        mappedType = 'char_bonus';
      } else if (firstDefined(obj, ['text', 'note', 'message', 'reminder'])) {
        mappedType = 'reminder';
      }
    }

    if (!mappedType) {
      warnings?.push(`Entry #${i + 1}: unrecognized type "${String(obj.type || '')}". Valid types: power_bonus, attack_bonus, skill_bonus, char_bonus, init_bonus, fatigue_bonus, ap_bonus, req_bonus, reminder.`);
      continue;
    }

    const buildForType = (type: CustomFeatureEffectType, fromGenericDmg = false): CustomFeatureEffect | null => {
      const clean: CustomFeatureEffect = { type };
      const cond = firstString(obj, ['condition', 'manualCondition', 'manual_condition']);
      if (cond) clean.condition = cond;
      const targetCond = firstString(obj, ['targetCondition', 'target_condition', 'targetStatus', 'target_status', 'vsCondition', 'vsStatus']);
      if (targetCond) clean.targetCondition = targetCond;
      const selfCond = firstString(obj, ['selfCondition', 'self_condition', 'selfStatus', 'self_status']);
      if (selfCond) clean.selfCondition = selfCond;

      switch (type) {
        case 'skill_bonus':
          clean.skills = strArr(firstDefined(obj, ['skills', 'skill'])) || ['*'];
          clean.value = num(firstDefined(obj, ['value', 'bonus', 'mod', 'modifier'])) ?? 0;
          if (num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']))) clean.dosBonus = num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']));
          if (obj.reroll) clean.reroll = true;
          break;
        case 'char_bonus':
          clean.chars = (strArr(firstDefined(obj, ['chars', 'char', 'characteristics', 'characteristic'])) || ['*']).map(c => c.toUpperCase());
          clean.value = num(firstDefined(obj, ['value', 'bonus', 'mod', 'modifier'])) ?? 0;
          if (num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']))) clean.dosBonus = num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']));
          if (obj.reroll) clean.reroll = true;
          break;
        case 'attack_bonus': {
          clean.scope = firstString(obj, ['scope', 'weaponScope', 'weapon_scope']) || 'all';
          const hitMod = num(firstDefined(obj, ['hitMod', 'hit_mod', 'hitBonus', 'hit_bonus', 'hit', 'toHit']));
          const dmgBonus = num(firstDefined(obj, fromGenericDmg
            ? ['dmgBonus', 'damageBonus', 'damage_bonus', 'dmg_bonus', 'extraDamage', 'extra_damage', 'bonusDamage', 'bonus_damage', 'damage', 'dmg', 'value', 'bonus']
            : ['dmgBonus', 'damageBonus', 'damage_bonus', 'dmg_bonus', 'extraDamage', 'extra_damage', 'bonusDamage', 'bonus_damage', 'damage', 'dmg']));
          const penBonus = num(firstDefined(obj, ['penBonus', 'pen_bonus', 'extraPen', 'extra_pen', 'pen', 'penetration', 'penetrationBonus']));
          const dosBonus = num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']));
          if (hitMod) clean.hitMod = hitMod;
          if (dmgBonus) clean.dmgBonus = dmgBonus;
          if (penBonus) clean.penBonus = penBonus;
          if (dosBonus) clean.dosBonus = dosBonus;
          const addQuality = firstString(obj, ['addQuality', 'add_quality', 'quality']);
          if (addQuality) clean.addQuality = addQuality;
          const damageType = firstString(obj, ['damageType', 'damage_type']);
          if (damageType) clean.damageType = damageType;
          const rangeBand = firstString(obj, ['rangeBand', 'range_band', 'range']);
          if (rangeBand) clean.rangeBand = rangeBand;
          const fireMode = firstString(obj, ['fireMode', 'fire_mode', 'mode']);
          if (fireMode) clean.fireMode = fireMode;
          break;
        }
        case 'power_bonus': {
          const focusMod = num(firstDefined(obj, ['focusMod', 'focus_mod', 'focusBonus', 'focus_bonus', 'focus']));
          const prAdjust = num(firstDefined(obj, ['prAdjust', 'pr_adjust', 'prBonus', 'pr_bonus', 'pr', 'psyRating']));
          const phenomenaMod = num(firstDefined(obj, ['phenomenaMod', 'phenomena_mod', 'phenomMod', 'phenomena']));
          const dmgBonus = num(firstDefined(obj, fromGenericDmg
            ? ['dmgBonus', 'damageBonus', 'damage_bonus', 'dmg_bonus', 'extraDamage', 'extra_damage', 'bonusDamage', 'bonus_damage', 'damage', 'dmg', 'value', 'bonus']
            : ['dmgBonus', 'damageBonus', 'damage_bonus', 'dmg_bonus', 'extraDamage', 'extra_damage', 'bonusDamage', 'bonus_damage', 'damage', 'dmg']));
          const penBonus = num(firstDefined(obj, ['penBonus', 'pen_bonus', 'extraPen', 'extra_pen', 'pen', 'penetration', 'penetrationBonus']));
          const dosBonus = num(firstDefined(obj, ['dosBonus', 'dos_bonus', 'dos']));
          if (focusMod) clean.focusMod = focusMod;
          if (prAdjust) clean.prAdjust = prAdjust;
          if (phenomenaMod) clean.phenomenaMod = phenomenaMod;
          if (dmgBonus) clean.dmgBonus = dmgBonus;
          if (penBonus) clean.penBonus = penBonus;
          if (dosBonus) clean.dosBonus = dosBonus;
          const discipline = firstString(obj, ['discipline']);
          if (discipline) clean.discipline = discipline;
          const powerName = firstString(obj, ['powerName', 'power_name', 'power']);
          if (powerName) clean.powerName = powerName;
          const focusMode = firstString(obj, ['focusMode', 'focus_mode']);
          if (focusMode) clean.focusMode = focusMode;
          break;
        }
        case 'init_bonus': {
          const val = num(firstDefined(obj, ['value', 'bonus', 'mod', 'modifier']));
          if (val) clean.value = val;
          if (obj.rollTwoKeepHighest || obj.roll_two_keep_highest || obj.advantage) clean.rollTwoKeepHighest = true;
          break;
        }
        case 'fatigue_bonus': {
          const ign = num(firstDefined(obj, ['ignoreLevels', 'ignore_levels', 'ignore']));
          const thr = num(firstDefined(obj, ['thresholdBonus', 'threshold_bonus', 'threshold']));
          if (ign) clean.ignoreLevels = ign;
          if (thr) clean.thresholdBonus = thr;
          break;
        }
        case 'ap_bonus':
          clean.value = num(firstDefined(obj, ['value', 'bonus', 'ap', 'mod'])) ?? 0;
          if (strArr(firstDefined(obj, ['locations', 'location']))) clean.locations = strArr(firstDefined(obj, ['locations', 'location']));
          {
            const damageType = firstString(obj, ['damageType', 'damage_type']);
            if (damageType) clean.damageType = damageType;
          }
          break;
        case 'req_bonus':
          clean.value = num(firstDefined(obj, ['value', 'bonus', 'mod', 'modifier'])) ?? 0;
          {
            const category = firstString(obj, ['category']);
            if (category) clean.category = category;
          }
          break;
        case 'reminder': {
          const validTrig = new Set<CustomFeatureTrigger>(['test', 'attack', 'power', 'init', 'req', 'damage']);
          const trigs = (strArr(obj.triggers) || ['test', 'attack', 'power'])
            .map(t => t.toLowerCase())
            .filter(t => validTrig.has(t as CustomFeatureTrigger)) as CustomFeatureTrigger[];
          clean.triggers = trigs.length ? trigs : ['test'];
          clean.text = firstString(obj, ['text', 'note', 'message', 'reminder']) || '';
          if (strArr(firstDefined(obj, ['skills', 'skill']))) clean.skills = strArr(firstDefined(obj, ['skills', 'skill']));
          if (strArr(firstDefined(obj, ['chars', 'char']))) clean.chars = strArr(firstDefined(obj, ['chars', 'char']))!.map(c => c.toUpperCase());
          const scope = firstString(obj, ['scope']);
          if (scope) clean.scope = scope;
          const discipline = firstString(obj, ['discipline']);
          if (discipline) clean.discipline = discipline;
          const powerName = firstString(obj, ['powerName', 'power_name', 'power']);
          if (powerName) clean.powerName = powerName;
          if (!clean.text) return null;
          break;
        }
      }
      return clean;
    };

    if (mappedType === 'damage_bonus_auto') {
      const hasPowerHints = Boolean(firstDefined(obj, ['discipline', 'powerName', 'power_name', 'power', 'focusMode', 'focus_mode']));
      const hasAttackHints = Boolean(firstDefined(obj, ['scope', 'weaponScope', 'rangeBand', 'range_band', 'fireMode', 'fire_mode', 'addQuality']));
      const targets: CustomFeatureEffectType[] = hasPowerHints && !hasAttackHints
        ? ['power_bonus']
        : hasAttackHints && !hasPowerHints
          ? ['attack_bonus']
          : ['power_bonus', 'attack_bonus'];
      let addedAny = false;
      for (const t of targets) {
        const built = buildForType(t, true);
        if (built && hasEffectiveFields(built)) {
          out.push(built);
          addedAny = true;
        }
      }
      if (!addedAny) {
        warnings?.push(`Entry #${i + 1}: no numeric bonus field found (expected e.g. "dmgBonus": 2).`);
      }
      continue;
    }

    if (!VALID_TYPES.has(mappedType)) continue;
    const built = buildForType(mappedType);
    if (!built) {
      warnings?.push(`Entry #${i + 1} (${mappedType}): missing required field (e.g. "text" for reminder).`);
      continue;
    }
    if (warnings && !hasEffectiveFields(built)) {
      warnings.push(`Entry #${i + 1} (${mappedType}): no bonus value set (e.g. dmgBonus, penBonus, focusMod, hitMod, value).`);
      continue;
    }
    out.push(built);
  }
  return out;
}

function fmtSigned(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Human-readable badge label for displaying a CustomFeatureEffect on the Features tab.
 */
export function formatCustomFeatureEffect(eff: CustomFeatureEffect): string {
  const condParts: string[] = [];
  if (eff.targetCondition) condParts.push(`target: ${eff.targetCondition}`);
  if (eff.selfCondition) condParts.push(`self: ${eff.selfCondition}`);
  if (eff.rangeBand) condParts.push(`range: ${eff.rangeBand}`);
  if (eff.fireMode) condParts.push(`mode: ${eff.fireMode}`);
  if (eff.focusMode) condParts.push(`focus: ${eff.focusMode}`);
  if (eff.damageType) condParts.push(`vs/type: ${eff.damageType}`);
  if (eff.condition) condParts.push(eff.condition);
  const cond = condParts.length > 0 ? ` (${condParts.join('; ')})` : '';
  switch (eff.type) {
    case 'skill_bonus': {
      const target = (eff.skills || ['*']).includes('*') ? 'All Skills' : (eff.skills || []).join(', ');
      const parts: string[] = [];
      if (eff.value) parts.push(`${fmtSigned(eff.value)} ${target}`);
      if (eff.dosBonus) parts.push(`${fmtSigned(eff.dosBonus)} DoS ${target}`);
      if (eff.reroll) parts.push(`↻ Reroll ${target}`);
      return `${parts.join(' · ') || target}${cond}`;
    }
    case 'char_bonus': {
      const target = (eff.chars || ['*']).includes('*') ? 'All Characteristics' : (eff.chars || []).join(', ');
      const parts: string[] = [];
      if (eff.value) parts.push(`${fmtSigned(eff.value)} ${target}`);
      if (eff.dosBonus) parts.push(`${fmtSigned(eff.dosBonus)} DoS ${target}`);
      if (eff.reroll) parts.push(`↻ Reroll ${target}`);
      return `${parts.join(' · ') || target}${cond}`;
    }
    case 'attack_bonus': {
      const scope = eff.scope && eff.scope !== 'all' ? `${eff.scope} ` : '';
      const parts: string[] = [];
      if (eff.hitMod) parts.push(`${fmtSigned(eff.hitMod)} Hit`);
      if (eff.dmgBonus) parts.push(`${fmtSigned(eff.dmgBonus)} Dmg`);
      if (eff.penBonus) parts.push(`${fmtSigned(eff.penBonus)} Pen`);
      if (eff.dosBonus) parts.push(`${fmtSigned(eff.dosBonus)} DoS`);
      if (eff.addQuality) parts.push(eff.addQuality);
      return `${scope}Attack: ${parts.join(', ') || 'Bonus'}${cond}`;
    }
    case 'power_bonus': {
      const scope = [eff.discipline, eff.powerName].filter(Boolean).join(' · ');
      const prefix = scope ? `${scope} ` : '';
      const parts: string[] = [];
      if (eff.focusMod) parts.push(`${fmtSigned(eff.focusMod)} Focus`);
      if (eff.prAdjust) parts.push(`${fmtSigned(eff.prAdjust)} PR`);
      if (eff.dmgBonus) parts.push(`${fmtSigned(eff.dmgBonus)} Dmg`);
      if (eff.penBonus) parts.push(`${fmtSigned(eff.penBonus)} Pen`);
      if (eff.dosBonus) parts.push(`${fmtSigned(eff.dosBonus)} DoS`);
      if (eff.phenomenaMod) parts.push(`${fmtSigned(eff.phenomenaMod)} Phenom`);
      return `${prefix}Psyker: ${parts.join(', ') || 'Bonus'}${cond}`;
    }
    case 'init_bonus': {
      const parts: string[] = [];
      if (eff.value) parts.push(`${fmtSigned(eff.value)} Init`);
      if (eff.rollTwoKeepHighest) parts.push('2d10kh1 Init');
      return `${parts.join(' · ') || 'Init'}${cond}`;
    }
    case 'fatigue_bonus': {
      const parts: string[] = [];
      if (eff.ignoreLevels) parts.push(`Ignore ${eff.ignoreLevels} Fatigue`);
      if (eff.thresholdBonus) parts.push(`${fmtSigned(eff.thresholdBonus)} Fatigue Cap`);
      return parts.join(' · ') || 'Fatigue';
    }
    case 'ap_bonus': {
      const locs = eff.locations && eff.locations.length > 0 ? eff.locations.join('/') : 'All';
      return `${fmtSigned(eff.value || 0)} AP (${locs})${cond}`;
    }
    case 'req_bonus': {
      const cat = eff.category ? ` [${eff.category}]` : '';
      return `${fmtSigned(eff.value || 0)} Requisition${cat}${cond}`;
    }
    case 'reminder': {
      const scopeBits = [
        eff.skills?.length ? eff.skills.join('/') : '',
        eff.chars?.length ? eff.chars.join('/') : '',
        eff.discipline || '',
        eff.powerName || '',
        eff.scope && eff.scope !== 'all' ? eff.scope : '',
      ].filter(Boolean);
      const scopeTag = scopeBits.length ? ` (${scopeBits.join(', ')})` : '';
      return `Note [${(eff.triggers || []).join('/')}${scopeTag}]: ${eff.text || ''}${cond}`;
    }
  }
}

function iterFeatureEffects(traits: CharacterTraitEntry[] = []): { featureName: string; effect: CustomFeatureEffect }[] {
  const out: { featureName: string; effect: CustomFeatureEffect }[] = [];
  for (const t of traits || []) {
    if (!t || typeof t !== 'object' || !Array.isArray(t.effects)) continue;
    for (const eff of t.effects) {
      if (eff && eff.type) {
        out.push({ featureName: t.name || 'Custom Feature', effect: eff });
      }
    }
  }
  return out;
}

export function computeCustomFeatureArmorBonus(
  traits: CharacterTraitEntry[] = [],
  location: string
): { flatAp: number; badges: string[] } {
  let flatAp = 0;
  const badges: string[] = [];
  const locLow = location.trim().toLowerCase();
  for (const { featureName, effect } of iterFeatureEffects(traits)) {
    if (effect.type !== 'ap_bonus' || !effect.value) continue;
    const locs = effect.locations || [];
    const matchesLoc = locs.length === 0 || locs.some(l => l.toLowerCase() === 'all' || l.toLowerCase() === locLow);
    if (!matchesLoc) continue;
    if (effect.condition || effect.damageType || effect.selfCondition) {
      const why = [effect.damageType ? `vs ${effect.damageType}` : '', effect.selfCondition ? `while ${effect.selfCondition}` : '', effect.condition || ''].filter(Boolean).join('; ');
      badges.push(`${featureName}: ${fmtSigned(effect.value)} AP (${why})`);
    } else {
      flatAp += effect.value;
    }
  }
  return { flatAp, badges };
}

export function computeCustomFeatureInitBonus(traits: CharacterTraitEntry[] = []): {
  flatBonus: number;
  rollTwoKeepHighest: boolean;
  notes: string[];
} {
  let flatBonus = 0;
  let rollTwoKeepHighest = false;
  const notes: string[] = [];
  for (const { featureName, effect } of iterFeatureEffects(traits)) {
    if (effect.type !== 'init_bonus' || effect.condition) continue;
    if (effect.value) {
      flatBonus += effect.value;
      notes.push(`${featureName} ${fmtSigned(effect.value)}`);
    }
    if (effect.rollTwoKeepHighest) {
      rollTwoKeepHighest = true;
      notes.push(`${featureName} (2d10kh1)`);
    }
  }
  return { flatBonus, rollTwoKeepHighest, notes };
}

export function computeCustomFeatureFatigueBonus(traits: CharacterTraitEntry[] = []): {
  extraIgnored: number;
  extraThreshold: number;
  sources: string[];
} {
  let extraIgnored = 0;
  let extraThreshold = 0;
  const sources: string[] = [];
  for (const { featureName, effect } of iterFeatureEffects(traits)) {
    if (effect.type !== 'fatigue_bonus' || effect.condition) continue;
    if (effect.ignoreLevels) {
      extraIgnored += effect.ignoreLevels;
      if (!sources.includes(featureName)) sources.push(featureName);
    }
    if (effect.thresholdBonus) {
      extraThreshold += effect.thresholdBonus;
      if (!sources.includes(featureName)) sources.push(featureName);
    }
  }
  return { extraIgnored, extraThreshold, sources };
}

export function computeCustomFeaturePowerBonus(
  traits: CharacterTraitEntry[] = [],
  discipline?: string
): { focusMod: number; prAdjust: number; breakdown: { label: string; value: number }[] } {
  let focusMod = 0;
  let prAdjust = 0;
  const breakdown: { label: string; value: number }[] = [];
  const discLow = (discipline || '').trim().toLowerCase();
  for (const { featureName, effect } of iterFeatureEffects(traits)) {
    if (effect.type !== 'power_bonus' || effect.condition || effect.targetCondition || effect.selfCondition || effect.focusMode || effect.powerName) continue;
    if (effect.discipline && discLow && effect.discipline.trim().toLowerCase() !== discLow) continue;
    if (effect.discipline && !discLow) continue;
    if (effect.focusMod) {
      focusMod += effect.focusMod;
      breakdown.push({ label: featureName, value: effect.focusMod });
    }
    if (effect.prAdjust) {
      prAdjust += effect.prAdjust;
    }
  }
  return { focusMod, prAdjust, breakdown };
}

export function computeCustomFeatureReqBonus(
  traits: CharacterTraitEntry[] = [],
  category?: string
): { flatBonus: number; breakdown: string[]; reminders: string[] } {
  let flatBonus = 0;
  const breakdown: string[] = [];
  const reminders: string[] = [];
  const catLow = (category || '').trim().toLowerCase();
  for (const { featureName, effect } of iterFeatureEffects(traits)) {
    if (effect.type === 'reminder' && effect.triggers?.includes('req') && effect.text) {
      reminders.push(`${featureName}: ${effect.text}`);
      continue;
    }
    if (effect.type !== 'req_bonus' || !effect.value) continue;
    if (effect.category && catLow && effect.category.trim().toLowerCase() !== catLow) continue;
    if (effect.condition) {
      reminders.push(`${featureName}: ${fmtSigned(effect.value)} (${effect.condition})`);
    } else {
      flatBonus += effect.value;
      breakdown.push(`${featureName} (${fmtSigned(effect.value)})`);
    }
  }
  return { flatBonus, breakdown, reminders };
}
