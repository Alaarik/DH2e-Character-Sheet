import { Armor, CharacterFull, InventoryItem, Talent, Weapon } from '../hooks/useCharacter';
import {
  getCharAdvanceTierIndex,
  getSkillAdvanceTierIndex,
} from './advancementData';
import { isCharacterPsyker } from './eliteAdvanceKits';

export type SkillTierKey = 'trained' | 'plus_10' | 'plus_20' | 'plus_30';

export type CartItem =
  | {
      id: number;
      category: 'Characteristic';
      abbrev: string;
      name: string;
      tierIndex: number; // 0..4 (+5..+25)
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    }
  | {
      id: number;
      category: 'Skill';
      skillName: string;
      characteristic: string;
      skillCategory: string;
      tierIndex: number; // 0..3 (Known..Veteran)
      tierKey: SkillTierKey;
      name: string;
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    }
  | {
      id: number;
      category: 'Talent';
      talentName: string;
      specialisation: string | null;
      tier: 1 | 2 | 3;
      description: string | null;
      prerequisites: string | null;
      name: string;
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    }
  | {
      id: number;
      category: 'Power';
      powerName: string;
      discipline: string;
      technique: string;
      prerequisites: string | null;
      name: string;
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    }
  | {
      id: number;
      category: 'Psy Rating';
      targetPR: number;
      name: string;
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    }
  | {
      id: number;
      category: 'Elite Advance';
      eliteAdvanceName: string;
      requiresEliteAdvance?: string | null;
      fateBonus?: number;
      kitWeapons?: Partial<Weapon>[];
      kitArmor?: Partial<Armor>[];
      kitInventory?: Partial<InventoryItem>[];
      kitSummary?: string;
      name: string;
      level: string;
      cost: number;
      isFree: boolean;
      freeReason: string;
    };

export interface PrereqCatalog {
  talentNames: Set<string>;
  powerNames: Set<string>;
  skillNames: Set<string>;
  powerTemplates: { name: string; discipline: string; technique: string }[];
}

export interface CascadeRemovedItem {
  name: string;
  level: string;
  category: CartItem['category'];
  reason: string;
}

const CHAR_ALIASES: Record<string, string> = {
  'weapon skill': 'WS', ws: 'WS',
  'ballistic skill': 'BS', bs: 'BS',
  strength: 'S', str: 'S', s: 'S',
  toughness: 'T', tou: 'T', t: 'T',
  agility: 'AG', agi: 'AG', ag: 'AG',
  intelligence: 'INT', int: 'INT',
  perception: 'PER', per: 'PER',
  willpower: 'WP', wilpower: 'WP', wp: 'WP',
  fellowship: 'FEL', fel: 'FEL',
};

const KNOWN_TRAITS_AND_EAS = new Set([
  'not quite human',
  'abhor the mutant',
  'mechanicus implants',
  'space marine implants',
  'daemonic',
  'psyker',
  'sanctioned',
  'sanctioned psyker',
  'soul bound',
  'unbound psyker',
  'ferric lure implants',
  'auto sanguine implants',
  'swift attack',
  'shielding faith',
  'ogryn',
  'ratling',
  'felinid',
  'untouchable',
  'biomancer',
  'diviner',
  'pyromancer',
  'telekinetic',
  'telepath',
  'daemonologist',
  'sanctic',
  'malefic',
]);

const COMMA_PROTECTED_NAMES = [
  'Look Out, Sir!',
  'Hip Shooting, Dual Shot',
];

function normText(s: string): string {
  return s
    .replace(/[’‘`]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\bfavored\b/gi, 'favoured')
    .replace(/\bpsynisicence\b/gi, 'psyniscience')
    .replace(/\bwilpower\b/gi, 'willpower')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParens(s: string): string {
  return s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Split a string on a top-level delimiter (outside parentheses).
 */
function splitTopLevel(str: string, delimiter: 'comma_semi' | 'or' | 'and'): string[] {
  const results: string[] = [];
  let depth = 0;
  let current = '';

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (depth === 0) {
      if (delimiter === 'comma_semi' && (ch === ',' || ch === ';')) {
        if (current.trim()) results.push(current.trim());
        current = '';
        continue;
      }
      if (delimiter === 'or' && /^ or /i.test(str.slice(i, i + 4))) {
        if (current.trim()) results.push(current.trim());
        current = '';
        i += 3;
        continue;
      }
      if (delimiter === 'and' && /^ and /i.test(str.slice(i, i + 5))) {
        if (current.trim()) results.push(current.trim());
        current = '';
        i += 4;
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) results.push(current.trim());
  return results.filter(Boolean);
}

/**
 * Returns true if a power's Technique Tree counts toward a psyker's Technique Tree limit (equal to PR).
 * Per Passion 2.5E rules, Root powers and Minor Manifestations do NOT consume a Technique Tree slot.
 */
export function isCountedTechniqueTree(technique: string | null | undefined): boolean {
  if (!technique) return false;
  const clean = technique.trim().toLowerCase();
  return Boolean(clean && clean !== '-' && clean !== 'root' && clean !== 'minor' && clean !== 'none');
}

/**
 * Compute the distinct counted Psychic Technique trees known by a character (excluding Root & Minor).
 */
export function getKnownTechniqueTrees(
  char: CharacterFull,
  powerTemplates: { name: string; technique?: string | null }[] = []
): string[] {
  const byLower = new Map<string, string>();
  for (const p of char.powers || []) {
    const tmpl = powerTemplates.find(t => normText(t.name).toLowerCase() === normText(p.name).toLowerCase());
    const rawTech = (p.technique || tmpl?.technique || '').trim();
    if (!isCountedTechniqueTree(rawTech)) continue;
    const key = rawTech.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, rawTech);
  }
  return Array.from(byLower.values());
}

/**
 * Compute max base Psy Rating for a character state (2.5E Psychic Potential + Transcend the Potential).
 */
export function getMaxBasePsyRating(char: CharacterFull): number {
  const basePotential = char.psychic_potential || 4;
  const hasTranscend = (char.talents || []).some(t =>
    t.name.toLowerCase().includes('transcend the potential')
  );
  return basePotential + (hasTranscend ? 1 : 0);
}

/**
 * Purely replay a list of CartItem deltas onto a base CharacterFull.
 * Always recalculates ALL skill totals from the final characteristic values so
 * buying Characteristic + Skill advances in any order produces exact totals.
 */
/**
 * Resolve a Bound Psyker's effective Main Discipline:
 * uses `main_discipline` if explicitly set (and not 'None'), otherwise infers it from
 * the character's first non-Minor power so existing sheets with powers don't leak other disciplines.
 */
export function getEffectiveMainDiscipline(char: CharacterFull): string | null {
  const explicit = (char.main_discipline || '').trim();
  if (explicit && explicit.toLowerCase() !== 'none') return explicit;
  for (const p of char.powers || []) {
    const d = (p.discipline || '').trim();
    const tech = (p.technique || '').trim().toLowerCase();
    if (d && d.toLowerCase() !== 'minor' && d.toLowerCase() !== 'none' && tech !== 'minor') {
      return d;
    }
  }
  return null;
}

export function applyCartToCharacter(baseCharacter: CharacterFull, cart: CartItem[]): CharacterFull {
  const characteristics = (baseCharacter.characteristics || []).map(c => ({ ...c }));
  const skills = (baseCharacter.skills || []).map(s => ({ ...s }));
  const talents = (baseCharacter.talents || []).map(t => ({ ...t }));
  const powers = (baseCharacter.powers || []).map(p => ({ ...p }));
  const elite_advances = [...(baseCharacter.elite_advances || [])];
  const weapons = (baseCharacter.weapons || []).map(w => ({ ...w }));
  const armor = (baseCharacter.armor || []).map(a => ({ ...a }));
  const inventory = (baseCharacter.inventory || []).map(i => ({ ...i }));
  let psy_rating = baseCharacter.psy_rating ?? null;
  let main_discipline = baseCharacter.main_discipline ?? null;
  let fate_points_max = baseCharacter.fate_points_max ?? 0;
  let fate_points_current = baseCharacter.fate_points_current ?? 0;

  for (const item of cart) {
    if (item.category === 'Characteristic') {
      const target = characteristics.find(c => c.abbrev === item.abbrev);
      if (target) {
        target.advances = (target.advances || 0) + 5;
        target.total =
          (target.base || 0) +
          (target.modifier || 0) +
          (target.talent || 0) +
          target.advances -
          (target.temp_damage || 0) -
          (target.perm_damage || 0);
        target.bonus = Math.floor(target.total / 10) + (target.unnatural || 0);
      }
    } else if (item.category === 'Skill') {
      let target = skills.find(s => s.name.toLowerCase() === item.skillName.toLowerCase());
      if (!target) {
        target = {
          id: -Math.abs(item.id),
          name: item.skillName,
          characteristic: item.characteristic,
          category: item.skillCategory || 'General',
          talent: 0,
          trained: false,
          plus_10: false,
          plus_20: false,
          plus_30: false,
          total: 0,
          advances: 0,
          modifier: 0,
          is_custom: 0,
          aptitude_1: null,
          aptitude_2: null,
        };
        skills.push(target);
      }
      if (item.tierKey === 'trained') {
        target.trained = true;
      } else if (item.tierKey === 'plus_10') {
        target.trained = true;
        target.plus_10 = true;
      } else if (item.tierKey === 'plus_20') {
        target.trained = true;
        target.plus_10 = true;
        target.plus_20 = true;
      } else if (item.tierKey === 'plus_30') {
        target.trained = true;
        target.plus_10 = true;
        target.plus_20 = true;
        target.plus_30 = true;
      }
    } else if (item.category === 'Talent') {
      const newTalent: Talent = {
        id: item.id,
        name: item.talentName,
        specialisation: item.specialisation || null,
        tier: item.tier,
        description: item.description,
        prerequisites: item.prerequisites,
      };
      talents.push(newTalent);
    } else if (item.category === 'Power') {
      powers.push({
        id: item.id,
        name: item.powerName,
        discipline: item.discipline,
        technique: item.technique,
      });
      // Auto-select main_discipline on first non-Minor power purchase if unset
      const discTrim = (item.discipline || '').trim();
      const techLow = (item.technique || '').trim().toLowerCase();
      if (
        (!main_discipline || main_discipline === 'None') &&
        discTrim &&
        discTrim.toLowerCase() !== 'minor' &&
        discTrim.toLowerCase() !== 'none' &&
        techLow !== 'minor'
      ) {
        main_discipline = discTrim;
      }
    } else if (item.category === 'Psy Rating') {
      psy_rating = item.targetPR;
    } else if (item.category === 'Elite Advance') {
      if (!elite_advances.some(e => e.toLowerCase() === item.eliteAdvanceName.toLowerCase())) {
        elite_advances.push(item.eliteAdvanceName);
      }
      if (item.fateBonus && item.fateBonus > 0) {
        fate_points_max += item.fateBonus;
        fate_points_current += item.fateBonus;
      }
      if (item.kitWeapons?.length) {
        item.kitWeapons.forEach((w, idx) => {
          weapons.push({ ...(w as Weapon), id: -Math.abs(Math.trunc(item.id * 100)) - idx - 1 });
        });
      }
      if (item.kitArmor?.length) {
        item.kitArmor.forEach((a, idx) => {
          armor.push({ ...(a as Armor), id: -Math.abs(Math.trunc(item.id * 100)) - 20 - idx - 1 });
        });
      }
      if (item.kitInventory?.length) {
        const psykerNow = isCharacterPsyker({
          ...baseCharacter,
          characteristics,
          skills,
          talents,
          powers,
          elite_advances,
          psy_rating,
        });
        item.kitInventory.forEach((inv, idx) => {
          if (/^psychic\s+hood$/i.test(String(inv.name || '').trim()) && !psykerNow) return;
          inventory.push({ ...(inv as InventoryItem), id: -Math.abs(Math.trunc(item.id * 100)) - 40 - idx - 1 });
        });
      }
    }
  }

  // Always recalculate skill totals from the final characteristic totals
  const charTotalMap = new Map<string, number>();
  for (const c of characteristics) {
    charTotalMap.set(c.abbrev.toUpperCase(), c.total);
  }
  for (const s of skills) {
    const baseStat = charTotalMap.get(String(s.characteristic || '').toUpperCase());
    if (baseStat !== undefined) {
      const advBonus = s.plus_30 ? 30 : s.plus_20 ? 20 : s.plus_10 ? 10 : s.trained ? 0 : -20;
      s.total = Math.max(0, baseStat + (s.talent || 0) + advBonus);
    }
  }

  return {
    ...baseCharacter,
    characteristics,
    skills,
    talents,
    powers,
    elite_advances,
    weapons,
    armor,
    inventory,
    psy_rating,
    main_discipline,
    fate_points_max,
    fate_points_current,
  };
}

/**
 * Build a minimal PUT payload containing ONLY fields actually modified by the cart,
 * so live-session fields (wounds, fatigue, fate, ammo, weapons, armor, inventory) are never clobbered.
 */
export function buildCheckoutPayload(
  baseCharacter: CharacterFull,
  cart: CartItem[]
): Record<string, unknown> {
  const finalChar = applyCartToCharacter(baseCharacter, cart);
  const newPurchases = cart.map(item => ({
    id: item.id,
    category: item.category,
    name: item.name,
    advance_level: item.isFree
      ? `${item.level} (Free${item.freeReason ? `: ${item.freeReason}` : ''})`
      : item.level,
    xp_cost: item.isFree ? 0 : item.cost,
  }));

  const payload: Record<string, unknown> = {
    xp_purchases: [...(baseCharacter.xp_purchases || []), ...newPurchases],
  };

  const hasChar = cart.some(c => c.category === 'Characteristic');
  const hasSkill = cart.some(c => c.category === 'Skill');
  const hasTalent = cart.some(c => c.category === 'Talent');
  const hasPower = cart.some(c => c.category === 'Power');
  const hasPR = cart.some(c => c.category === 'Psy Rating');
  const hasEA = cart.some(c => c.category === 'Elite Advance');
  const hasFateBonus = cart.some(c => c.category === 'Elite Advance' && (c.fateBonus || 0) > 0);
  const hasKitWeapons = cart.some(c => c.category === 'Elite Advance' && (c.kitWeapons?.length || 0) > 0);
  const hasKitArmor = cart.some(c => c.category === 'Elite Advance' && (c.kitArmor?.length || 0) > 0);
  const hasKitInventory = cart.some(c => c.category === 'Elite Advance' && (c.kitInventory?.length || 0) > 0);

  if (hasChar) payload.characteristics = finalChar.characteristics;
  if (hasSkill) payload.skills = finalChar.skills;
  if (hasTalent) payload.talents = finalChar.talents;
  if (hasPower) {
    payload.powers = finalChar.powers;
    if (finalChar.main_discipline && finalChar.main_discipline !== baseCharacter.main_discipline) {
      payload.main_discipline = finalChar.main_discipline;
    }
  }
  if (hasPR) payload.psy_rating = finalChar.psy_rating;
  if (hasEA) payload.elite_advances = finalChar.elite_advances;
  if (hasFateBonus) {
    payload.fate_points_max = finalChar.fate_points_max;
    payload.fate_points_current = finalChar.fate_points_current;
  }
  if (hasKitWeapons) payload.weapons = finalChar.weapons;
  if (hasKitArmor) payload.armor = finalChar.armor;
  if (hasKitInventory) payload.inventory = finalChar.inventory;

  return payload;
}

// ==================== PREREQUISITE EVALUATOR ====================

function hasSkillRank(char: CharacterFull, nameRaw: string, minRankBonus: number = 0): boolean {
  const target = normText(nameRaw).toLowerCase();
  const baseTarget = stripParens(target);

  // Handle parenthesized options e.g. "Forbidden Lore (Daemonology or Imperial Creed or Tech)"
  const parenMatch = target.match(/^(.+?)\s*\((.+)\)$/);
  if (parenMatch) {
    const base = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    const isAny = /\bany\b|pick one|selected/i.test(inner);
    if (isAny) {
      // Handle "Xenos-Any" -> match "Forbidden Lore (Xenos" prefix, else match any specialisation of base
      const prefixSpec = inner.replace(/-?\s*any.*$/i, '').trim();
      return (char.skills || []).some(s => {
        const sn = normText(s.name).toLowerCase();
        if (!sn.startsWith(base)) return false;
        if (prefixSpec && !sn.includes(prefixSpec)) return false;
        return skillMeetsRank(s, minRankBonus);
      });
    }
    // Split inner alternatives by ", or ", " or ", or ","
    const specs = inner
      .split(/,\s*or\s+|\s+or\s+|,\s*/i)
      .map(x => x.trim())
      .filter(Boolean);
    return specs.some(spec =>
      (char.skills || []).some(s => {
        const sn = normText(s.name).toLowerCase();
        return (sn === `${base} (${spec})` || (sn.startsWith(base) && sn.includes(spec))) && skillMeetsRank(s, minRankBonus);
      })
    );
  }

  // Exact match or any specialisation of base skill (e.g. "Command", "Psyniscience", "Common Lore")
  return (char.skills || []).some(s => {
    const sn = normText(s.name).toLowerCase();
    const sBase = stripParens(sn);
    return (sn === target || sBase === baseTarget) && skillMeetsRank(s, minRankBonus);
  });
}

function skillMeetsRank(
  s: { trained: boolean; plus_10: boolean; plus_20: boolean; plus_30: boolean },
  minRankBonus: number
): boolean {
  if (minRankBonus >= 30) return Boolean(s.plus_30);
  if (minRankBonus >= 20) return Boolean(s.plus_20 || s.plus_30);
  if (minRankBonus >= 10) return Boolean(s.plus_10 || s.plus_20 || s.plus_30);
  return Boolean(s.trained || s.plus_10 || s.plus_20 || s.plus_30);
}

function hasTalentMatch(char: CharacterFull, nameRaw: string): boolean {
  const target = normText(nameRaw).toLowerCase();

  // "Weapon Training (any two)" -> needs >= 2 Weapon Training talents
  const wtCountMatch = target.match(/^weapon training\s*\(\s*any\s+(two|2|three|3)\s*\)$/i);
  if (wtCountMatch) {
    const needed = wtCountMatch[1] === 'three' || wtCountMatch[1] === '3' ? 3 : 2;
    const count = (char.talents || []).filter(t => normText(t.name).toLowerCase() === 'weapon training').length;
    return count >= needed;
  }

  // Ranked talent e.g. "Jaded (1)" -> matches Jaded or Jaded (1+)
  const rankedTalent = target.match(/^(.+?)\s*\((\d+)\)$/);
  if (rankedTalent) {
    const base = rankedTalent[1].trim();
    const minLvl = parseInt(rankedTalent[2], 10);
    return (char.talents || []).some(t => {
      const tn = normText(t.name).toLowerCase();
      const disp = normText(t.specialisation ? `${t.name} (${t.specialisation})` : t.name).toLowerCase();
      if (tn === base) return true;
      const m = disp.match(/^(.+?)\s*\((\d+)\)$/);
      return Boolean(m && m[1].trim() === base && parseInt(m[2], 10) >= minLvl);
    });
  }

  // Parenthesized talent e.g. "Hatred (Any)", "Precision Killer (Ranged or Melee)", "Weapon Training (Bolt or Las, Heavy)"
  const parenMatch = target.match(/^(.+?)\s*\((.+)\)$/);
  if (parenMatch) {
    const base = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    if (/\bany\b|pick one|selected/i.test(inner)) {
      return (char.talents || []).some(t => normText(t.name).toLowerCase() === base);
    }
    const specs = inner
      .split(/,\s*or\s+|\s+or\s+|,\s*/i)
      .map(x => x.trim())
      .filter(Boolean);
    return (char.talents || []).some(t => {
      const tn = normText(t.name).toLowerCase();
      const disp = normText(t.specialisation ? `${t.name} (${t.specialisation})` : t.name).toLowerCase();
      if (disp === target) return true;
      if (tn !== base) return false;
      const specVal = normText(t.specialisation || '').toLowerCase();
      return specs.some(sp => specVal.includes(sp));
    });
  }

  return (char.talents || []).some(t => {
    const tn = normText(t.name).toLowerCase();
    const disp = normText(t.specialisation ? `${t.name} (${t.specialisation})` : t.name).toLowerCase();
    return disp === target || tn === target || stripParens(tn) === target;
  });
}

function hasPowerMatch(char: CharacterFull, nameRaw: string): boolean {
  const target = normText(nameRaw).toLowerCase();
  return (char.powers || []).some(p => normText(p.name).toLowerCase() === target);
}

function hasTraitOrEaMatch(char: CharacterFull, nameRaw: string): boolean {
  const target = normText(nameRaw).toLowerCase();
  const baseTarget = stripParens(target);
  const targetAlpha = baseTarget.replace(/[-\s]+/g, ' ').replace(/\s+implants?$/, '').trim();
  if (baseTarget === 'psyker' && (char.psy_rating || 0) > 0) return true;

  const traits = (char.traits || []).map((t: any) =>
    normText(typeof t === 'string' ? t : t?.name || '').toLowerCase()
  );
  if (baseTarget === 'sanctioned psyker') {
    const isPsyker = (char.psy_rating || 0) > 0 || traits.some(tr => stripParens(tr) === 'psyker');
    const isSanctioned = traits.some(tr => stripParens(tr) === 'sanctioned' || tr === 'sanctioned psyker');
    return isPsyker && isSanctioned;
  }
  if (traits.some(tr => tr === target || stripParens(tr) === baseTarget)) return true;

  const eas = (char.elite_advances || []).map(e => normText(e).toLowerCase());
  if (eas.some(e => e === target || e === baseTarget)) return true;

  // Check installed cybernetics (e.g. "Ferric Lure Implants", "Auto-Sanguine" <-> "Auto Sanguine Implants")
  const cybers = (char.cybernetics || []).map(c => normText(c.name || '').toLowerCase());
  if (cybers.some(cy => {
    const cyAlpha = stripParens(cy).replace(/[-\s]+/g, ' ').replace(/\s+implants?$/, '').trim();
    return cy === target || stripParens(cy) === baseTarget || (targetAlpha.length >= 4 && cyAlpha === targetAlpha);
  })) return true;

  // Also check talents in case a trait/implant was stored as a talent (e.g. Ferric Lure Implants)
  return hasTalentMatch(char, nameRaw);
}

function isKnownCatalogEntry(nameRaw: string, catalog?: PrereqCatalog): boolean {
  const clean = normText(nameRaw).toLowerCase();
  const base = stripParens(clean);
  if (KNOWN_TRAITS_AND_EAS.has(clean) || KNOWN_TRAITS_AND_EAS.has(base)) return true;
  if (!catalog) return false;
  // Also check US spelling variant ("favored" vs "favoured") against raw catalog sets
  const cleanUs = clean.replace(/\bfavoured\b/g, 'favored');
  const baseUs = base.replace(/\bfavoured\b/g, 'favored');
  if (catalog.talentNames.has(clean) || catalog.talentNames.has(base) || catalog.talentNames.has(cleanUs) || catalog.talentNames.has(baseUs)) return true;
  if (catalog.powerNames.has(clean) || catalog.powerNames.has(base) || catalog.powerNames.has(cleanUs) || catalog.powerNames.has(baseUs)) return true;
  if (catalog.skillNames.has(clean) || catalog.skillNames.has(base)) return true;
  return false;
}

/**
 * Evaluate a single atomic prerequisite clause against `char`.
 */
function meetsAtomicRequirement(
  char: CharacterFull,
  rawReq: string,
  catalog?: PrereqCatalog
): boolean {
  const req = normText(rawReq);
  if (!req) return true;
  const lower = req.toLowerCase();

  // Ignored / GM-discretion / flavor clauses
  if (
    lower === 'none' ||
    lower === '-' ||
    lower.includes('gm discretion') ||
    lower.includes('actual friend') ||
    lower.includes('appropriate item') ||
    lower.includes('proficient in selected') ||
    lower.includes('characteristic score of') ||
    lower.includes('selected specialisation') ||
    lower.includes('rank 4 in selected')
  ) {
    return true;
  }

  // "Psy Rating equal to Psychic Potential" (Transcend the Potential)
  if (/psy\s+rating\s+equal\s+to\s+psychic\s+potential/i.test(req)) {
    const potential = char.psychic_potential || 4;
    return (char.psy_rating || 0) >= potential;
  }

  // "Psy Rating N" / "Psy Rating N+" / bare "Psy Rating"
  const prNum = req.match(/^psy\s+rating\s*(\d+)\+?$/i);
  if (prNum) return (char.psy_rating || 0) >= parseInt(prNum[1], 10);
  if (/^psy\s+rating$/i.test(req)) return (char.psy_rating || 0) > 0;

  // "N or more psychic powers ..."
  const powCountMatch = req.match(/^(\d+)\s+or\s+more\s+psychic\s+powers(?:\s+(?:in\s+a\s+psychic\s+technique|belonging\s+to\s+the\s+(.+?)\s+psychic\s+technique))?/i);
  if (powCountMatch) {
    const needed = parseInt(powCountMatch[1], 10);
    const filterText = powCountMatch[2]?.toLowerCase() || '';
    const powers = char.powers || [];
    if (!filterText) {
      // Any single technique with >= needed powers
      const counts = new Map<string, number>();
      for (const p of powers) {
        const tmpl = catalog?.powerTemplates.find(t => normText(t.name).toLowerCase() === normText(p.name).toLowerCase());
        const tech = (p.technique || tmpl?.technique || '').trim();
        if (isCountedTechniqueTree(tech)) {
          const key = tech.toLowerCase();
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
      return Array.from(counts.values()).some(c => c >= needed);
    }
    const matching = powers.filter(p => {
      const tmpl = catalog?.powerTemplates.find(t => normText(t.name).toLowerCase() === normText(p.name).toLowerCase());
      const disc = (p.discipline || tmpl?.discipline || '').toLowerCase();
      const tech = (p.technique || tmpl?.technique || '').toLowerCase();
      return (tech && filterText.includes(tech)) || (disc && filterText.includes(disc) && tech && filterText.includes(tech));
    });
    return matching.length >= needed;
  }

  // Insanity / Corruption points (0 Corruption means === 0, not >= 0!)
  const ipMatch = req.match(/^(\d+)\s+insanity(?:\s+points?)?$/i);
  if (ipMatch) return (char.insanity_points || 0) >= parseInt(ipMatch[1], 10);
  const cpMatch = req.match(/^(\d+)\s+corruption(?:\s+points?)?$/i);
  if (cpMatch) {
    const needed = parseInt(cpMatch[1], 10);
    return needed === 0 ? (char.corruption || 0) === 0 : (char.corruption || 0) >= needed;
  }

  // Bare characteristic name without threshold (defensive: never pass as unknown flavor text)
  if (CHAR_ALIASES[lower]) return false;

  // Characteristic requirement: "Strength 40", "WS 35", "Ag 30", "40 Willpower"
  const charFirst = req.match(/^([a-zA-Z\s]+?)\s+(\d+)$/);
  if (charFirst) {
    const abbrev = CHAR_ALIASES[charFirst[1].trim().toLowerCase()];
    if (abbrev) {
      const stat = (char.characteristics || []).find(c => c.abbrev === abbrev);
      return stat ? stat.total >= parseInt(charFirst[2], 10) : false;
    }
  }
  const numFirst = req.match(/^(\d+)\s+([a-zA-Z\s]+)$/);
  if (numFirst) {
    const abbrev = CHAR_ALIASES[numFirst[2].trim().toLowerCase()];
    if (abbrev) {
      const stat = (char.characteristics || []).find(c => c.abbrev === abbrev);
      return stat ? stat.total >= parseInt(numFirst[1], 10) : false;
    }
  }

  // "Rank N (Trained) in [the] <Skill> [skill]"
  const rankInMatch = req.match(/^rank\s+(\d+)\s*(?:\([^)]*\))?\s+in\s+(?:the\s+)?(.+?)(?:\s+skill)?$/i);
  if (rankInMatch) {
    const rankNum = parseInt(rankInMatch[1], 10);
    const minBonus = rankNum >= 4 ? 30 : rankNum === 3 ? 20 : rankNum === 2 ? 10 : 0;
    const skillExpr = rankInMatch[2].trim();
    const alts = splitTopLevel(skillExpr, 'or');
    return alts.some(alt => hasSkillRank(char, alt, minBonus));
  }

  // Ranked skill: "Trade (Armourer) +10", "Augury+20", "Tech-Use +0"
  const rankedSkillMatch = req.match(/^(.+?)\s*\+(\d+)$/);
  if (rankedSkillMatch) {
    const skillName = rankedSkillMatch[1].trim();
    const rankBonus = parseInt(rankedSkillMatch[2], 10);
    if (!CHAR_ALIASES[skillName.toLowerCase()]) {
      return hasSkillRank(char, skillName, rankBonus);
    }
  }

  // Elite Advance mention e.g. "Untouchable elite advance" / "Auric-Class Operative Elite Advance"
  const eaSuffixMatch = req.match(/^(.+?)\s+elite\s+advance$/i);
  if (eaSuffixMatch) {
    const eaName = eaSuffixMatch[1].trim().toLowerCase();
    const eas = (char.elite_advances || []).map(e => e.toLowerCase());
    return eas.some(e => e === eaName || e.startsWith(`${eaName} (`) || e.includes(eaName));
  }

  // Direct matches against Powers, Talents, Skills, Traits/EAs
  if (hasPowerMatch(char, req)) return true;
  if (hasTalentMatch(char, req)) return true;
  if (hasSkillRank(char, req, 0)) return true;
  if (hasTraitOrEaMatch(char, req)) return true;

  // If this requirement is a known Talent / Power / Skill / Trait / EA in the ruleset and NOT met -> FALSE!
  if (isKnownCatalogEntry(req, catalog)) return false;

  // Also reject unrecognized "Name (Spec)" if base name is a known Talent/Skill
  const baseName = stripParens(req);
  if (baseName !== req && isKnownCatalogEntry(baseName, catalog)) return false;

  // Unknown narrative/edge-case text -> treat as met to avoid false-locking obscure talents
  return true;
}

/**
 * Evaluate a single top-level requirement chunk (may contain `or` / `and` with shared trailing numbers or `+10` ranks).
 */
function meetsRequirementClause(
  char: CharacterFull,
  rawClause: string,
  catalog?: PrereqCatalog
): boolean {
  const clause = normText(rawClause);
  if (!clause) return true;

  // Do not split "N or more ..." on the word "or"!
  if (/^\d+\s+or\s+more\b/i.test(clause)) {
    return meetsAtomicRequirement(char, clause, catalog);
  }

  // Split top-level " or " first
  const orAlts = splitTopLevel(clause, 'or');

  // Detect shared trailing characteristic threshold, e.g. "Willpower or Fellowship 35" or "Weapon Skill or Intelligence 35 and Tech-Use +0"
  let sharedCharNum: string | null = null;
  for (let i = orAlts.length - 1; i >= 0; i--) {
    const firstChunk = splitTopLevel(orAlts[i], 'and')[0]?.trim() || '';
    const m = firstChunk.match(/^([a-zA-Z\s]+?)\s+(\d+)$/);
    if (m && CHAR_ALIASES[m[1].trim().toLowerCase()]) {
      sharedCharNum = m[2];
      break;
    }
  }

  // Detect shared trailing skill rank, e.g. "Dodge or Parry +10"
  const lastAlt = orAlts[orAlts.length - 1] || '';
  const trailingSkillRank = lastAlt.match(/^(.+?)\s*\+(\d+)$/);
  const sharedSkillRank = trailingSkillRank ? `+${trailingSkillRank[2]}` : null;

  // Detect leading "Rank N in " prefix distributed across "or" (e.g. "Rank 1 in Dodge or Parry")
  const leadingRankMatch = orAlts[0]?.match(/^(rank\s+\d+\s*(?:\([^)]*\))?\s+in\s+)(.+)$/i);
  const sharedRankPrefix = leadingRankMatch ? leadingRankMatch[1] : null;

  return orAlts.some((alt, idx) => {
    let expr = alt.trim();
    if (sharedRankPrefix && idx > 0 && !/^rank\s+\d+/i.test(expr)) {
      expr = `${sharedRankPrefix}${expr}`;
    }

    // Handle top-level " and " inside an alternative (e.g. "Weapon Skill and Ballistic Skill 40", "Command and Stealth +10")
    const andParts = splitTopLevel(expr, 'and');
    if (andParts.length > 1) {
      const lastAnd = andParts[andParts.length - 1].trim();
      const andCharNum = lastAnd.match(/^([a-zA-Z\s]+?)\s+(\d+)$/);
      const localCharNum =
        andCharNum && CHAR_ALIASES[andCharNum[1].trim().toLowerCase()]
          ? andCharNum[2]
          : sharedCharNum;
      const andSkillRank = lastAnd.match(/^(.+?)\s*\+(\d+)$/);
      const localSkillRank = andSkillRank ? `+${andSkillRank[2]}` : sharedSkillRank;

      return andParts.every(part => {
        let p = part.trim();
        if (localCharNum && CHAR_ALIASES[p.toLowerCase()]) {
          p = `${p} ${localCharNum}`;
        } else if (localSkillRank && !/\+\d+$/.test(p) && isKnownCatalogEntry(p, catalog)) {
          p = `${p} ${localSkillRank}`;
        }
        return meetsAtomicRequirement(char, p, catalog);
      });
    }

    // Apply shared trailing characteristic number or skill rank if this alt omitted it
    if (sharedCharNum && CHAR_ALIASES[expr.toLowerCase()]) {
      expr = `${expr} ${sharedCharNum}`;
    } else if (
      sharedSkillRank &&
      idx < orAlts.length - 1 &&
      !/\+\d+$/.test(expr) &&
      !CHAR_ALIASES[expr.toLowerCase()] &&
      (catalog?.skillNames.has(stripParens(expr.toLowerCase())) || /^(common|scholastic|forbidden)\s+lore|operate|trade|linguistics|navigate/i.test(expr))
    ) {
      expr = `${expr} ${sharedSkillRank}`;
    }

    return meetsAtomicRequirement(char, expr, catalog);
  });
}

/**
 * Evaluate a full prerequisite string (supporting commas, semicolons, `or`, `and`, parens,
 * characteristics, skills, talents, powers, traits, PR, Insanity, Corruption).
 * Note: clauses appearing AFTER a semicolon (`;`) are strictly evaluated as Psychic Power prerequisites
 * so e.g. `; Augury` requires the Augury power rather than the Augury skill.
 */
export function meetsPrerequisites(
  char: CharacterFull,
  prereqStr: string | undefined | null,
  catalog?: PrereqCatalog
): { meets: boolean; reason?: string } {
  if (!prereqStr || prereqStr === '-' || prereqStr.trim() === '' || prereqStr.trim().toLowerCase() === 'none') {
    return { meets: true };
  }

  let safeStr = normText(prereqStr);
  const placeholders: Record<string, string> = {};
  COMMA_PROTECTED_NAMES.forEach((name, idx) => {
    const ph = `__COMMA_NAME_${idx}__`;
    if (safeStr.includes(name)) {
      safeStr = safeStr.split(name).join(ph);
      placeholders[ph] = name;
    }
  });

  const restore = (s: string) => {
    let out = s;
    for (const [ph, name] of Object.entries(placeholders)) {
      out = out.split(ph).join(name);
    }
    return out.trim();
  };

  // Split first on top-level semicolons: segment 0 = standard prereqs, segments 1+ = parent Power prereqs
  const semiSegments: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of safeStr) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) {
      semiSegments.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  semiSegments.push(cur.trim());

  // 1. Evaluate standard comma-separated prerequisites (before any ';')
  const standardSegment = semiSegments[0] || '';
  if (standardSegment) {
    const parts = splitTopLevel(standardSegment, 'comma_semi').map(restore);
    for (const part of parts) {
      if (!part || part.toLowerCase() === 'none' || part === '-') continue;
      if (!meetsRequirementClause(char, part, catalog)) {
        return { meets: false, reason: `Requires ${part}` };
      }
    }
  }

  // 2. Evaluate parent Power prerequisites (after ';', e.g. "; Influence", "; Foreordain or Turning Point", "; Augury")
  for (let sIdx = 1; sIdx < semiSegments.length; sIdx++) {
    const powerSeg = semiSegments[sIdx];
    if (!powerSeg) continue;
    const powerClauses = splitTopLevel(powerSeg, 'comma_semi').map(restore);
    for (const clause of powerClauses) {
      if (!clause || clause.toLowerCase() === 'none' || clause === '-') continue;
      const alts = splitTopLevel(clause, 'or');
      const met = alts.some(alt => hasPowerMatch(char, alt));
      if (!met) {
        return { meets: false, reason: `Requires ${clause}` };
      }
    }
  }

  return { meets: true };
}

/**
 * Check Discipline Root Power requirement for a Psychic Technique power.
 * If a power belongs to a counted Psychic Technique (not Root/Minor) and its prerequisite string does not
 * already specify a parent power after `;`, verify the character knows at least one Root power in that Discipline.
 */
export function checkPowerRootPrereq(
  char: CharacterFull,
  power: { discipline?: string | null; technique?: string | null; prerequisites?: string | null },
  powerTemplates: { name: string; discipline: string; technique: string }[] = []
): { meets: boolean; reason?: string } {
  if (!isCountedTechniqueTree(power.technique)) return { meets: true };
  if (power.prerequisites && power.prerequisites.includes(';')) return { meets: true };

  const disc = (power.discipline || '').trim().toLowerCase();
  if (!disc || disc === 'minor') return { meets: true };

  const discRoots = powerTemplates.filter(
    t => (t.discipline || '').trim().toLowerCase() === disc && (t.technique || '').trim().toLowerCase() === 'root'
  );
  if (discRoots.length === 0) return { meets: true };

  const knowsAnyRoot = discRoots.some(r => hasPowerMatch(char, r.name));
  if (!knowsAnyRoot) {
    return {
      meets: false,
      reason: `Requires a ${power.discipline} Root Power (${discRoots.map(r => r.name).join(' / ')})`,
    };
  }
  return { meets: true };
}

/**
 * Remove an item from the cart by ID (or index) and cascade-remove ANY remaining cart items
 * whose prerequisites, tier chains, Psy Rating cap, or Psychic Technique tree limit are no longer satisfied!
 */
export function removeCartItemWithCascade(
  baseCharacter: CharacterFull,
  cart: CartItem[],
  removeId: number,
  catalog?: PrereqCatalog
): {
  nextCart: CartItem[];
  removedDependents: CascadeRemovedItem[];
} {
  let working = cart.filter(c => c.id !== removeId);
  const removedDependents: CascadeRemovedItem[] = [];

  // Iterate until fixed point so multi-hop chains (e.g. PR -> Power A -> Power B) cascade completely
  let changed = true;
  while (changed) {
    changed = false;
    const kept: CartItem[] = [];

    for (const item of working) {
      const runningChar = applyCartToCharacter(baseCharacter, kept);
      let valid = true;
      let reason = '';

      if (item.category === 'Characteristic') {
        const ch = runningChar.characteristics.find(c => c.abbrev === item.abbrev);
        const expectedTier = ch ? getCharAdvanceTierIndex(ch.advances) : -1;
        if (expectedTier !== item.tierIndex) {
          valid = false;
          reason = `Requires earlier ${item.name} advance tier`;
        }
      } else if (item.category === 'Skill') {
        const sk = runningChar.skills.find(s => s.name.toLowerCase() === item.skillName.toLowerCase());
        const expectedTier = sk ? getSkillAdvanceTierIndex(sk) : 0;
        if (expectedTier !== item.tierIndex) {
          valid = false;
          reason = `Requires earlier ${item.skillName} rank`;
        }
      } else if (item.category === 'Psy Rating') {
        const curPR = runningChar.psy_rating || 0;
        const maxPR = getMaxBasePsyRating(runningChar);
        if (curPR + 1 !== item.targetPR) {
          valid = false;
          reason = `Requires PR ${item.targetPR - 1}`;
        } else if (item.targetPR > maxPR) {
          valid = false;
          reason = `Exceeds max Psy Rating (${maxPR}; requires Transcend the Potential)`;
        }
      } else if (item.category === 'Talent') {
        const check = meetsPrerequisites(runningChar, item.prerequisites, catalog);
        if (!check.meets) {
          valid = false;
          reason = check.reason || 'Prerequisites no longer met';
        }
      } else if (item.category === 'Power') {
        const check = meetsPrerequisites(runningChar, item.prerequisites, catalog);
        const rootCheck = checkPowerRootPrereq(runningChar, item, catalog?.powerTemplates || []);
        if (!check.meets) {
          valid = false;
          reason = check.reason || 'Prerequisites no longer met';
        } else if (!rootCheck.meets) {
          valid = false;
          reason = rootCheck.reason || 'Requires Discipline Root Power';
        } else if (isCountedTechniqueTree(item.technique)) {
          // Verify Psychic Technique tree cap (knownTrees.length < runningPR unless tree already known; Root/Minor don't count!)
          const knownTrees = getKnownTechniqueTrees(runningChar, catalog?.powerTemplates || []);
          const knownLower = new Set(knownTrees.map(t => t.toLowerCase()));
          const curPR = runningChar.psy_rating || 0;
          if (!knownLower.has(item.technique.trim().toLowerCase()) && knownLower.size >= curPR) {
            valid = false;
            reason = `Requires Psy Rating ${knownLower.size + 1} to unlock a new Psychic Technique (${item.technique})`;
          }
        }
      } else if (item.category === 'Elite Advance') {
        if (item.requiresEliteAdvance) {
          const reqLower = item.requiresEliteAdvance.toLowerCase();
          const hasReq = (runningChar.elite_advances || []).some(e => e.toLowerCase().includes(reqLower));
          if (!hasReq) {
            valid = false;
            reason = `Requires ${item.requiresEliteAdvance}`;
          }
        }
      }

      if (valid) {
        kept.push(item);
      } else {
        changed = true;
        removedDependents.push({
          name: item.name,
          level: item.level,
          category: item.category,
          reason,
        });
      }
    }

    working = kept;
  }

  return { nextCart: working, removedDependents };
}
