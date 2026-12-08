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

export function sanitizeCustomFeatureEffects(raw: unknown): CustomFeatureEffect[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomFeatureEffect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = String(obj.type || '').trim() as CustomFeatureEffectType;
    if (!VALID_TYPES.has(type)) continue;

    const clean: CustomFeatureEffect = { type };
    if (typeof obj.condition === 'string' && obj.condition.trim()) {
      clean.condition = obj.condition.trim();
    }
    if (typeof obj.targetCondition === 'string' && obj.targetCondition.trim()) {
      clean.targetCondition = obj.targetCondition.trim();
    }
    if (typeof obj.selfCondition === 'string' && obj.selfCondition.trim()) {
      clean.selfCondition = obj.selfCondition.trim();
    }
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

    switch (type) {
      case 'skill_bonus':
        clean.skills = strArr(obj.skills) || ['*'];
        clean.value = num(obj.value) ?? 0;
        if (num(obj.dosBonus)) clean.dosBonus = num(obj.dosBonus);
        if (obj.reroll) clean.reroll = true;
        break;
      case 'char_bonus':
        clean.chars = (strArr(obj.chars) || ['*']).map(c => c.toUpperCase());
        clean.value = num(obj.value) ?? 0;
        if (num(obj.dosBonus)) clean.dosBonus = num(obj.dosBonus);
        if (obj.reroll) clean.reroll = true;
        break;
      case 'attack_bonus':
        clean.scope = typeof obj.scope === 'string' && obj.scope.trim() ? obj.scope.trim() : 'all';
        if (num(obj.hitMod)) clean.hitMod = num(obj.hitMod);
        if (num(obj.dmgBonus)) clean.dmgBonus = num(obj.dmgBonus);
        if (num(obj.penBonus)) clean.penBonus = num(obj.penBonus);
        if (num(obj.dosBonus)) clean.dosBonus = num(obj.dosBonus);
        if (typeof obj.addQuality === 'string' && obj.addQuality.trim()) clean.addQuality = obj.addQuality.trim();
        if (typeof obj.damageType === 'string' && obj.damageType.trim()) clean.damageType = obj.damageType.trim();
        if (typeof obj.rangeBand === 'string' && obj.rangeBand.trim()) clean.rangeBand = obj.rangeBand.trim();
        if (typeof obj.fireMode === 'string' && obj.fireMode.trim()) clean.fireMode = obj.fireMode.trim();
        break;
      case 'power_bonus':
        if (num(obj.focusMod)) clean.focusMod = num(obj.focusMod);
        if (num(obj.prAdjust)) clean.prAdjust = num(obj.prAdjust);
        if (num(obj.phenomenaMod)) clean.phenomenaMod = num(obj.phenomenaMod);
        if (num(obj.dmgBonus)) clean.dmgBonus = num(obj.dmgBonus);
        if (num(obj.penBonus)) clean.penBonus = num(obj.penBonus);
        if (num(obj.dosBonus)) clean.dosBonus = num(obj.dosBonus);
        if (typeof obj.discipline === 'string' && obj.discipline.trim()) clean.discipline = obj.discipline.trim();
        if (typeof obj.powerName === 'string' && obj.powerName.trim()) clean.powerName = obj.powerName.trim();
        if (typeof obj.focusMode === 'string' && obj.focusMode.trim()) clean.focusMode = obj.focusMode.trim();
        break;
      case 'init_bonus':
        if (num(obj.value)) clean.value = num(obj.value);
        if (obj.rollTwoKeepHighest) clean.rollTwoKeepHighest = true;
        break;
      case 'fatigue_bonus':
        if (num(obj.ignoreLevels)) clean.ignoreLevels = num(obj.ignoreLevels);
        if (num(obj.thresholdBonus)) clean.thresholdBonus = num(obj.thresholdBonus);
        break;
      case 'ap_bonus':
        clean.value = num(obj.value) ?? 0;
        if (strArr(obj.locations)) clean.locations = strArr(obj.locations);
        if (typeof obj.damageType === 'string' && obj.damageType.trim()) clean.damageType = obj.damageType.trim();
        break;
      case 'req_bonus':
        clean.value = num(obj.value) ?? 0;
        if (typeof obj.category === 'string' && obj.category.trim()) clean.category = obj.category.trim();
        break;
      case 'reminder': {
        const validTrig = new Set<CustomFeatureTrigger>(['test', 'attack', 'power', 'init', 'req', 'damage']);
        const trigs = (strArr(obj.triggers) || ['test', 'attack', 'power'])
          .map(t => t.toLowerCase())
          .filter(t => validTrig.has(t as CustomFeatureTrigger)) as CustomFeatureTrigger[];
        clean.triggers = trigs.length ? trigs : ['test'];
        clean.text = typeof obj.text === 'string' ? obj.text.trim() : '';
        if (strArr(obj.skills)) clean.skills = strArr(obj.skills);
        if (strArr(obj.chars)) clean.chars = strArr(obj.chars)!.map(c => c.toUpperCase());
        if (typeof obj.scope === 'string' && obj.scope.trim()) clean.scope = obj.scope.trim();
        if (typeof obj.discipline === 'string' && obj.discipline.trim()) clean.discipline = obj.discipline.trim();
        if (typeof obj.powerName === 'string' && obj.powerName.trim()) clean.powerName = obj.powerName.trim();
        if (!clean.text) continue;
        break;
      }
    }
    out.push(clean);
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
