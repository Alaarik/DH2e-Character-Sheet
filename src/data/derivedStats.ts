import { Characteristic, Talent, Armor, InventoryItem, Weapon } from '../hooks/useCharacter';
import {
  CharacterTraitEntry,
  computeCustomFeatureFatigueBonus,
  computeCustomFeatureInitBonus,
} from './customFeatures';

// DH2e Core Rulebook Table 7-8: Carrying Weight by (SB + TB)
const CARRY_TABLE: number[] = [
  0.9, 2.25, 4.5, 9, 18, 27, 36, 45, 56, 67,
  78, 90, 112, 225, 337, 450, 675, 900, 1350, 1800, 2250,
];

function getTalentStrings(talents: Talent[] = []): string[] {
  return talents.map(t =>
    (t.specialisation ? `${t.name} (${t.specialisation})` : t.name).toLowerCase()
  );
}

function hasTalent(list: string[], name: string, spec?: string): boolean {
  const n = name.toLowerCase();
  if (!spec) return list.some(t => t.includes(n));
  const s = spec.toLowerCase();
  return list.some(t => t.includes(n) && t.includes(s));
}

function getCharBonus(characteristics: Characteristic[], abbrev: string): number {
  const c = characteristics.find(x => x.abbrev.toUpperCase() === abbrev.toUpperCase());
  if (!c) return 0;
  return c.bonus ?? (Math.floor(c.total / 10) + (c.unnatural || 0));
}

export function computeFatigueSummary(
  characteristics: Characteristic[],
  talents: Talent[] = [],
  currentFatigue: number = 0,
  traits: CharacterTraitEntry[] = []
): {
  ignoredLevels: number;
  threshold: number;
  isIgnored: boolean;
  isUnconscious: boolean;
  sourceLabel: string;
} {
  const tb = getCharBonus(characteristics, 'T');
  const wpb = getCharBonus(characteristics, 'WP');
  const list = getTalentStrings(talents);
  const hasBeast = hasTalent(list, 'beast of burden');
  const hasTireless = hasTalent(list, 'tireless');
  const customFat = computeCustomFeatureFatigueBonus(traits);

  // 2.5E Tireless: ignores ceil(max(TB, WPB) / 2) levels & adds +1 to both TB and WPB (+2) for Fatigue Threshold
  const tirelessIgnored = hasTireless ? Math.ceil(Math.max(tb, wpb) / 2) : 0;
  const beastIgnored = hasBeast ? 1 : 0;
  const ignoredLevels = Math.max(tirelessIgnored, beastIgnored) + customFat.extraIgnored;
  const threshold = tb + wpb + (hasTireless ? 2 : 0) + customFat.extraThreshold;
  const baseSource = hasTireless ? 'Tireless' : (hasBeast ? 'Beast of Burden' : '');
  const sourceLabel = [baseSource, ...customFat.sources].filter(Boolean).join(' + ');

  return {
    ignoredLevels,
    threshold,
    isIgnored: currentFatigue > 0 && currentFatigue <= ignoredLevels,
    isUnconscious: threshold > 0 && currentFatigue >= threshold,
    sourceLabel,
  };
}

export function computeCarryCapacity(characteristics: Characteristic[], talents: Talent[] = []): {
  effectiveSum: number;
  maxCarryKg: number;
  hasBeastOfBurden: boolean;
} {
  const sb = getCharBonus(characteristics, 'S');
  const tb = getCharBonus(characteristics, 'T');
  const list = getTalentStrings(talents);
  const hasBeastOfBurden = hasTalent(list, 'beast of burden');
  // 2.5E Beast of Burden: counts BOTH SB and TB as 1 higher (+2 total)
  const effectiveSum = Math.max(0, sb + tb + (hasBeastOfBurden ? 2 : 0));
  const maxCarryKg =
    effectiveSum < CARRY_TABLE.length
      ? CARRY_TABLE[effectiveSum]
      : CARRY_TABLE[CARRY_TABLE.length - 1] + (effectiveSum - (CARRY_TABLE.length - 1)) * 450;

  return { effectiveSum, maxCarryKg, hasBeastOfBurden };
}

export function computeInitiativeSummary(
  characteristics: Characteristic[],
  talents: Talent[] = [],
  useCombatFormation: boolean = false,
  traits: CharacterTraitEntry[] = []
): {
  formula: string;
  charAbbrev: 'AG' | 'INT' | 'PER';
  totalBonus: number;
  rollTwoKeepHighest: boolean;
  notes: string[];
  hasCombatFormation: boolean;
} {
  const list = getTalentStrings(talents);
  const agB = getCharBonus(characteristics, 'AG');
  const intB = getCharBonus(characteristics, 'INT');
  const perB = getCharBonus(characteristics, 'PER');

  const hasParanoia = hasTalent(list, 'paranoia');
  const hasLightningReflexes = hasTalent(list, 'lightning reflexes');
  const hasCombatFormation = hasTalent(list, 'combat formation');
  const applyFormation = hasCombatFormation && useCombatFormation;
  const hasCombatSenseInt = hasTalent(list, 'combat sense', 'intelligence') || hasTalent(list, 'combat sense', 'int');
  const hasCombatSensePer = hasTalent(list, 'combat sense', 'perception') || hasTalent(list, 'combat sense', 'per');
  const hasConstVigInt = hasTalent(list, 'constant vigilance', 'intelligence') || hasTalent(list, 'constant vigilance', 'int');
  const hasConstVigPer = hasTalent(list, 'constant vigilance', 'perception') || hasTalent(list, 'constant vigilance', 'per');

  const candidates: { char: 'AG' | 'INT' | 'PER'; bonus: number; rollTwo: boolean; label: string }[] = [
    { char: 'AG', bonus: agB, rollTwo: hasLightningReflexes, label: hasLightningReflexes ? 'Lightning Reflexes' : '' },
  ];
  if (hasConstVigInt) {
    candidates.push({ char: 'INT', bonus: intB, rollTwo: true, label: 'Constant Vigilance (INT)' });
  } else if (hasCombatSenseInt || applyFormation) {
    candidates.push({ char: 'INT', bonus: intB, rollTwo: false, label: hasCombatSenseInt ? 'Combat Sense (INT)' : 'Combat Formation (INT)' });
  }
  if (hasConstVigPer) {
    candidates.push({ char: 'PER', bonus: perB, rollTwo: true, label: 'Constant Vigilance (PER)' });
  } else if (hasCombatSensePer) {
    candidates.push({ char: 'PER', bonus: perB, rollTwo: false, label: 'Combat Sense (PER)' });
  }

  candidates.sort((a, b) => (b.bonus + (b.rollTwo ? 1.65 : 0)) - (a.bonus + (a.rollTwo ? 1.65 : 0)));
  const best = candidates[0];

  let flatMod = 0;
  const notes: string[] = [];
  if (best.label) notes.push(best.label);
  if (hasParanoia) {
    flatMod += 2;
    notes.push('Paranoia +2');
  }
  if (useCombatFormation) {
    flatMod += 1;
    notes.push(hasCombatFormation ? 'Combat Formation +1' : 'Combat Formation +1 (ally)');
  }
  const customInit = computeCustomFeatureInitBonus(traits);
  if (customInit.flatBonus !== 0) {
    flatMod += customInit.flatBonus;
  }
  if (customInit.notes.length > 0) {
    notes.push(...customInit.notes);
  }

  const totalBonus = best.bonus + flatMod;
  const rollTwo = best.rollTwo || customInit.rollTwoKeepHighest;
  const dieStr = rollTwo ? '2d10kh1' : '1d10';
  const formula = `${dieStr} + ${totalBonus}`;

  return {
    formula,
    charAbbrev: best.char,
    totalBonus,
    rollTwoKeepHighest: rollTwo,
    notes,
    hasCombatFormation,
  };
}

/**
 * Compute innate AP from Machine (X) and Natural Armour / Natural Armor (X) traits.
 * Per DH2e/2.5E: both stack with worn armour, but NOT with each other (take highest).
 */
export function computeTraitArmorBonus(
  traits: { name: string; description?: string }[] = [],
  talents: Talent[] = []
): { bonusAp: number; sourceLabel: string } {
  const entries: string[] = [
    ...traits.map(t => (t?.name || '').trim()),
    ...talents.map(t => (t.specialisation ? `${t.name} (${t.specialisation})` : t.name).trim()),
  ].filter(Boolean);

  let machineAp = 0;
  let naturalAp = 0;

  for (const entry of entries) {
    const mMatch = entry.match(/\bmachine\s*\((\d+)\)/i);
    if (mMatch) {
      machineAp = Math.max(machineAp, parseInt(mMatch[1], 10) || 0);
    }
    const nMatch = entry.match(/\bnatural\s+armou?r\s*\((\d+)\)/i);
    if (nMatch) {
      naturalAp = Math.max(naturalAp, parseInt(nMatch[1], 10) || 0);
    }
  }

  if (machineAp >= naturalAp && machineAp > 0) {
    return { bonusAp: machineAp, sourceLabel: `Machine (${machineAp})` };
  }
  if (naturalAp > 0) {
    return { bonusAp: naturalAp, sourceLabel: `Natural Armour (${naturalAp})` };
  }
  return { bonusAp: 0, sourceLabel: '' };
}

function bumpCraftsmanshipTier(craft: string): 'poor' | 'common' | 'good' | 'best' {
  const c = craft.toLowerCase();
  if (c === 'poor') return 'common';
  if (c === 'common') return 'good';
  return 'best';
}

/**
 * Compute 2.5E Armor Mod flat AP bonuses, conditional AP badges, and effective Max Agility for an equipped armor piece.
 * Note: Best Craftsmanship armour's +1 AP is already baked into armor.ap when created in InventoryTab, so we do NOT double-add it here
 * unless Armour-Monger promotes Good -> Best.
 */
export function computeArmorSlotEffects(
  armor: Armor | undefined,
  baseMaxAg: number | null,
  inventory: InventoryItem[] = [],
  armourMongerMaintained: boolean = false
): {
  modFlatAp: number;
  conditionalBadges: string[];
  effectiveMaxAg: number | null;
} {
  if (!armor) {
    return { modFlatAp: 0, conditionalBadges: [], effectiveMaxAg: null };
  }

  let modFlatAp = 0;
  const conditionalBadges: string[] = [];
  let maxAgAdjust = 0;
  let overloadedFallbackMaxAg = false;

  // 2.5E Armour Craftsmanship Max Ag adjustment: Poor -10, Good +5, Best +10
  // Armour-Monger (maintained): treat armour + mods as one Craftsmanship tier higher (max Best); if already Best, +1 Positive Feature
  const rawArmorCraft = (armor.quality || 'Common').toLowerCase();
  const armorCraft = armourMongerMaintained ? bumpCraftsmanshipTier(rawArmorCraft) : rawArmorCraft;
  if (armourMongerMaintained) {
    if (rawArmorCraft === 'good' && armorCraft === 'best') {
      modFlatAp += 1; // Promoted to Best grants +1 AP
    } else if (rawArmorCraft === 'best') {
      conditionalBadges.push('Armour-Monger (+1 Positive Feature)');
    }
  }
  if (armorCraft === 'poor') maxAgAdjust -= 10;
  else if (armorCraft === 'good') maxAgAdjust += 5;
  else if (armorCraft === 'best') maxAgAdjust += 10;

  for (const mod of armor.mods || []) {
    const nameLower = (mod.name || '').toLowerCase();

    // 2.5E Variant Pattern Features attached via Requisition ("Pattern (+): ..." / "Pattern (-): ...")
    if (nameLower.startsWith('pattern (+):') || nameLower.startsWith('pattern (-):')) {
      if (nameLower.includes('perfected ergonomics')) {
        maxAgAdjust += 10;
      } else if (nameLower.includes('partial pattern')) {
        maxAgAdjust += 10;
        conditionalBadges.push('Partial Pattern (Called Shots Half –10)');
      } else if (nameLower.includes('chem-sealed pattern')) {
        maxAgAdjust -= 10;
        conditionalBadges.push('+20 vs Toxic · +40 Toxic Env');
      } else if (nameLower.includes('cryo pattern')) {
        maxAgAdjust -= 10;
        conditionalBadges.push('+40 Extreme Cold');
      } else if (nameLower.includes('infernus pattern')) {
        maxAgAdjust -= 10;
        conditionalBadges.push('+2 vs Flame · +20 Fire · +40 Heat');
      } else if (nameLower.includes('overloaded frame')) {
        if (baseMaxAg !== null) maxAgAdjust -= 10;
        else overloadedFallbackMaxAg = true;
      } else if (nameLower.includes('flak lining')) {
        conditionalBadges.push('+2 vs Blast (indirect)');
      } else if (nameLower.includes('assault pattern')) {
        conditionalBadges.push('Assault Pattern (Rear AP ½)');
      } else if (nameLower.includes('martyr pattern')) {
        conditionalBadges.push('Martyr Pattern (Rear AP 0)');
      } else if (nameLower.includes('auto-stabilised')) {
        conditionalBadges.push('Auto-stabilised');
      } else if (nameLower.includes('servo-powered')) {
        conditionalBadges.push('Unnatural Strength (1) · +10 Hearing');
      } else if (nameLower.includes('servo-stabilised')) {
        conditionalBadges.push('Sturdy · +10 Hearing');
      } else if (nameLower.includes('iron jaw pattern')) {
        conditionalBadges.push('+20 Toughness vs Stun');
      } else if (nameLower.includes('trauma padding')) {
        conditionalBadges.push('+10 vs Stun · –2 Critical Dmg');
      } else if (nameLower.includes('zero padding')) {
        conditionalBadges.push('–5/AP (max –10) vs Stun');
      } else if (nameLower.includes('awkwardly weighted')) {
        conditionalBadges.push('–10 Acro / Athl / Dodge');
      } else if (nameLower.includes('occluding face shield')) {
        conditionalBadges.push('–10 Awareness (Sight)');
      } else if (nameLower.includes('small weakpoints')) {
        conditionalBadges.push('–30 Body Called Shots');
      } else if (nameLower.includes('bio-monitor')) {
        conditionalBadges.push('Auto Stimm-Injector on Crit');
      } else if (nameLower.includes('savior pattern')) {
        conditionalBadges.push('Savior (½ Lethal Hit on Breach)');
      } else if (nameLower.includes('primitive pattern')) {
        conditionalBadges.push('Counts as Primitive Armour');
      } else if (nameLower.includes('noisy fit')) {
        conditionalBadges.push('+10 Hearing to Detect');
      } else if (nameLower.includes('quiet fit')) {
        conditionalBadges.push('Quiet Fit (–10 Hearing)');
      } else if (nameLower.includes('glaring finish')) {
        conditionalBadges.push('+10/+20 Sight to Detect');
      }
      continue;
    }

    // Resolve mod craftsmanship from linked inventory item if available, else fall back to armor quality
    const linkedInv = mod.inventoryItemId !== undefined
      ? inventory.find(i => i.id === mod.inventoryItemId)
      : undefined;
    const rawModCraft = (linkedInv?.quality || armor.quality || 'Common').toLowerCase();
    const modCraft = armourMongerMaintained ? bumpCraftsmanshipTier(rawModCraft) : rawModCraft;

    if (nameLower.includes('up-armour') || nameLower.includes('up armour')) {
      modFlatAp += modCraft === 'best' ? 3 : 2;
      maxAgAdjust += (modCraft === 'good' || modCraft === 'best') ? -5 : -10;
    } else if (nameLower.includes('ceramite laminate') || nameLower.includes('ceramite lining')) {
      modFlatAp += modCraft === 'best' ? 2 : 1;
      if (modCraft === 'common') {
        conditionalBadges.push('+1 vs Flame/Las/Melta/Plasma/Power/Shock');
      } else if (modCraft === 'good' || modCraft === 'best') {
        conditionalBadges.push('+2 vs Flame/Las/Melta/Plasma/Power/Shock');
      }
    } else if (nameLower.includes('chains of duty') || nameLower.includes('adamantine chainguard')) {
      conditionalBadges.push(modCraft === 'best' ? '+2 vs Melee' : '+1 vs Melee');
      maxAgAdjust += modCraft === 'poor' ? -10 : -5;
    } else if (nameLower.includes('chainmail reinforcement')) {
      conditionalBadges.push(modCraft === 'best' ? '+2 vs Melee' : '+1 vs Melee');
      if (modCraft === 'poor') maxAgAdjust -= 10;
      else if (modCraft === 'common') maxAgAdjust -= 5;
    } else if (nameLower.includes('refractory coating')) {
      const lasAp = modCraft === 'best' ? 4 : modCraft === 'good' ? 3 : 2;
      conditionalBadges.push(`+${lasAp} vs Las`);
    } else if (nameLower.includes('cut-down plating') || nameLower.includes('cut down plating')) {
      maxAgAdjust += modCraft === 'common' ? 5 : 10;
    } else if (nameLower.includes('auto-senses') || nameLower.includes('auto senses')) {
      const awBonus = modCraft === 'best' ? 20 : modCraft === 'good' ? 15 : modCraft === 'poor' ? 5 : 10;
      conditionalBadges.push(`+${awBonus} Awareness (Sight/Hearing)`);
    } else if (nameLower.includes('hexagramm')) {
      conditionalBadges.push('Hexagrammatic Wards');
    } else if (nameLower.includes('chameleoline')) {
      const brackets = modCraft === 'best' ? 3 : modCraft === 'good' ? 2 : 1;
      conditionalBadges.push(`Chameleoline (+${brackets} Range Bracket${brackets > 1 ? 's' : ''})`);
    }
  }

  const effectiveBaseMaxAg = baseMaxAg !== null ? baseMaxAg : (overloadedFallbackMaxAg ? 60 : null);
  const effectiveMaxAg = effectiveBaseMaxAg !== null ? Math.max(0, effectiveBaseMaxAg + maxAgAdjust) : null;
  return { modFlatAp, conditionalBadges, effectiveMaxAg };
}

/**
 * Compute effective magazine size for a ranged weapon on the Web Sheet, matching Bot 2.5E rules:
 * - Expanded Magazine: x2 (Common/Good), x3 (Best)
 * - Backpack Ammo Supply: x5
 * - Hot-Shot Charge Packs: overrides magazine to 1 (Poor/Common), 10 (Good), or 20 (Best)
 * - Ultraviolet Charge Pack: halves magazine on Poor/Common (full capacity on Good/Best)
 */
export function computeEffectiveMagazine(
  weapon: { magazine: number | null; mods?: { inventoryItemId?: number; name: string; quality?: string }[]; ammo?: { inventoryItemId?: number; name: string; quality?: string; active: boolean }[] },
  inventory: InventoryItem[] = []
): number | null {
  if (weapon.magazine === null || weapon.magazine === undefined || weapon.magazine <= 0) {
    return null;
  }

  const resolveQuality = (item: { inventoryItemId?: number; name: string; quality?: string }): string => {
    if (item.quality) return item.quality.toLowerCase();
    const linked = item.inventoryItemId !== undefined
      ? inventory.find(i => i.id === item.inventoryItemId)
      : undefined;
    if (linked?.quality) return linked.quality.toLowerCase();
    const m = item.name.match(/\((poor|common|good|best)\)/i);
    return m ? m[1].toLowerCase() : 'common';
  };

  let magOverride: number | null = null;
  let ammoMult = 1;
  const activeAmmo = (weapon.ammo || []).find(a => a.active);
  if (activeAmmo) {
    const an = activeAmmo.name.toLowerCase();
    const ac = resolveQuality(activeAmmo);
    if (an.includes('hot-shot') || an.includes('hot shot')) {
      magOverride = ac === 'best' ? 20 : ac === 'good' ? 10 : 5;
    } else if (an.includes('ultraviolet') || an.includes('infernus')) {
      if (ac === 'poor' || ac === 'common') ammoMult = 0.5;
    } else if (an.includes('ammunition belt') || an.includes('ammo belt')) {
      if (ac === 'good' || ac === 'best') ammoMult = 2;
    }
  }

  let modMult = 1;
  if (magOverride === null) {
    for (const m of weapon.mods || []) {
      const mn = (m.name || '').toLowerCase();
      const mc = resolveQuality(m);
      if (mn.includes('expanded magazine')) {
        modMult *= mc === 'best' ? 3 : 2;
      } else if (mn.includes('backpack ammo')) {
        modMult *= 5;
      }
    }
  }

  const base = magOverride !== null ? magOverride : weapon.magazine;
  return Math.max(1, Math.floor(base * modMult * ammoMult));
}

function focusBonusForCraft(quality?: string): number {
  const q = (quality || 'Common').trim().toLowerCase();
  if (q === 'poor') return 3;
  if (q === 'good') return 7;
  if (q === 'best') return 10;
  return 5;
}

function isSpecialisedForceConduit(weapon: Weapon): boolean {
  const hay = [
    weapon.name || '',
    weapon.display_name || '',
    ...(weapon.mods || []).map(m => `${m.name || ''} ${m.effect || ''}`),
  ].join(' ').toLowerCase();
  return /force\s+staff/i.test(weapon.name || '') && /(?:speciali[sz]ed\s+)?(?:psychic\s+)?conduit|attuned/i.test(hay);
}

/**
 * Passion's 2.5E Equipped Psyker Gear Bonuses:
 * - Psy Focus (equipped): +3 Poor / +5 Common / +7 Good / +10 Best to Focus Power tests
 *   (non-cumulative across foci / Force Staff conduit)
 * - Psychic Hood (equipped, Psykers only): +1 effective PR (Poor/Common/Good) or +2 effective PR (Best);
 *   Poor imposes +10 to Psychic Phenomena rolls; Nullification range 5× base PR m (10× for Good/Best).
 */
export function computePsykerEquippedGear(
  inventory: InventoryItem[] = [],
  weapons: Weapon[] = [],
  psyRating: number = 0
): {
  psyFocusBonus: number;
  psyFocusLabel: string | null;
  psychicHoodPrBonus: number;
  psychicHoodPhenomenaMod: number;
  psychicHoodNullifyRange: number;
  psychicHoodLabel: string | null;
  totalEquippedFocusBonus: number;
  breakdown: { label: string; value: number }[];
} {
  if (!psyRating || psyRating <= 0) {
    return {
      psyFocusBonus: 0,
      psyFocusLabel: null,
      psychicHoodPrBonus: 0,
      psychicHoodPhenomenaMod: 0,
      psychicHoodNullifyRange: 0,
      psychicHoodLabel: null,
      totalEquippedFocusBonus: 0,
      breakdown: [],
    };
  }

  let psyFocusBonus = 0;
  let psyFocusLabel: string | null = null;
  let psychicHoodPrBonus = 0;
  let psychicHoodPhenomenaMod = 0;
  let psychicHoodNullifyRange = 0;
  let psychicHoodLabel: string | null = null;
  let bestHoodRank = 0;

  for (const item of inventory) {
    if (!item.is_equipped) continue;
    const n = (item.name || '').trim().toLowerCase();
    const q = item.quality || 'Common';
    const qLow = q.trim().toLowerCase();
    if (/\bpsy[\s-]*focus\b/i.test(n) || /\bpsy[\s-]*foci\b/i.test(n)) {
      const bonus = focusBonusForCraft(q);
      if (bonus > psyFocusBonus) {
        psyFocusBonus = bonus;
        psyFocusLabel = q !== 'Common' ? `Psy Focus [${q}]` : 'Psy Focus';
      }
    } else if (/\bpsychic[\s-]*hood\b/i.test(n)) {
      const rank = qLow === 'best' ? 4 : qLow === 'good' ? 3 : qLow === 'common' ? 2 : 1;
      if (rank > bestHoodRank) {
        bestHoodRank = rank;
        psychicHoodPrBonus = qLow === 'best' ? 2 : 1;
        psychicHoodPhenomenaMod = qLow === 'poor' ? 10 : 0;
        psychicHoodNullifyRange = psyRating * (qLow === 'good' || qLow === 'best' ? 10 : 5);
        psychicHoodLabel = q !== 'Common' ? `Psychic Hood [${q}]` : 'Psychic Hood';
      }
    }
  }

  // Specialised Force Staff Psychic Conduit counts as a Psy Focus of equivalent Craftsmanship (non-cumulative)
  for (const w of weapons) {
    if (!w.is_equipped) continue;
    if (isSpecialisedForceConduit(w)) {
      const q = w.quality || 'Common';
      const bonus = focusBonusForCraft(q);
      if (bonus > psyFocusBonus) {
        psyFocusBonus = bonus;
        psyFocusLabel = q !== 'Common' ? `Force Staff Conduit [${q}]` : 'Force Staff Conduit';
      }
    }
  }

  const breakdown: { label: string; value: number }[] = [];
  if (psyFocusBonus > 0 && psyFocusLabel) {
    breakdown.push({ label: psyFocusLabel, value: psyFocusBonus });
  }

  return {
    psyFocusBonus,
    psyFocusLabel,
    psychicHoodPrBonus,
    psychicHoodPhenomenaMod,
    psychicHoodNullifyRange,
    psychicHoodLabel,
    totalEquippedFocusBonus: psyFocusBonus,
    breakdown,
  };
}

/**
 * Passion's 2.5E Force Weapon Effective PR (dh25.txt:1571-1576):
 * Craftsmanship adjusts effective PR for all effects of the Force quality: Poor -1, Common 0, Good +1, Best +2.
 */
export function computeForceWeaponEffectivePR(
  weapon: Pick<Weapon, 'qualities' | 'quality' | 'family' | 'mods'>,
  basePR: number
): { isForce: boolean; basePR: number; craftAdj: number; effectivePR: number } {
  let quals: string[] = [];
  if (Array.isArray(weapon.qualities)) {
    quals = weapon.qualities.map(String);
  } else if (typeof weapon.qualities === 'string' && weapon.qualities.trim()) {
    try {
      let parsed: any = JSON.parse(weapon.qualities);
      while (typeof parsed === 'string') {
        try {
          const next = JSON.parse(parsed);
          if (next === parsed) break;
          parsed = next;
        } catch {
          break;
        }
      }
      quals = Array.isArray(parsed) ? parsed.map(String) : [weapon.qualities];
    } catch {
      quals = weapon.qualities.split(',').map(s => s.trim());
    }
  }

  const isForce =
    (weapon.family || '').trim().toLowerCase() === 'force' ||
    quals.some(q => /^force(?:\s*\([^)]*\))?$/i.test(q.trim()));

  if (!isForce || !basePR || basePR <= 0) {
    return { isForce, basePR: Math.max(0, basePR || 0), craftAdj: 0, effectivePR: 0 };
  }

  const qLower = (weapon.quality || 'Common').trim().toLowerCase();
  const craftAdj = qLower === 'best' ? 2 : qLower === 'good' ? 1 : qLower === 'poor' ? -1 : 0;
  return {
    isForce: true,
    basePR,
    craftAdj,
    effectivePR: Math.max(0, basePR + craftAdj),
  };
}

/**
 * Short display badge for equippable inventory gear with automatic mechanical effects (2.5E).
 */
export function getEquippableGearAutoEffectBadge(
  item: Pick<InventoryItem, 'name' | 'quality'>,
  psyRating: number = 0
): string | null {
  const n = (item.name || '').trim().toLowerCase();
  const q = (item.quality || 'Common').trim().toLowerCase();
  if (/\bpsy[\s-]*focus\b/i.test(n) || /\bpsy[\s-]*foci\b/i.test(n)) {
    return psyRating > 0 ? `+${focusBonusForCraft(q)} Focus Power` : 'Psykers only';
  }
  if (/\bpsychic[\s-]*hood\b/i.test(n)) {
    if (psyRating <= 0) return 'Psykers only';
    const prBonus = q === 'best' ? 2 : 1;
    const poorNote = q === 'poor' ? ' · +10 Phenom.' : '';
    return `+${prBonus} Eff. PR${poorNote}`;
  }
  if (/\brecoil[\s-]*glove\b/i.test(n)) {
    if (q === 'poor') return 'Unwieldy 1H –10';
    if (q === 'good') return 'Unwieldy 1H · Semi +10 / Full +0';
    if (q === 'best') return 'Unwieldy 1H · Grants Recoilless';
    return 'Negates Unwieldy 1H';
  }
  if (/\bvoid[\s-]*suit\b/i.test(n)) {
    if (q === 'best') return 'No Ag Penalty (24h air)';
    if (q === 'good') return '–5 Ag Tests (12h air)';
    return q === 'poor' ? '–10 Ag Tests (6h air)' : '–10 Ag Tests (12h air)';
  }
  return null;
}

const CHAR_NAME_TO_ABBREV: Record<string, string> = {
  'weapon skill': 'WS',
  'ballistic skill': 'BS',
  'strength': 'S',
  'toughness': 'T',
  'agility': 'AG',
  'intelligence': 'INT',
  'perception': 'PER',
  'willpower': 'WP',
  'fellowship': 'FEL',
};

/**
 * Parse Gene-Enhanced "Enhanced for a Purpose" trait descriptions into per-characteristic
 * Skill test modifiers (e.g., +10 / +20 on Unnatural Characteristic(s), -10 / -20 on Penalty Characteristic).
 */
export function getGeneEnhancedSkillMods(traits?: Array<{ name?: string; description?: string }> | null): Record<string, number> {
  const mods: Record<string, number> = {};
  if (!Array.isArray(traits)) return mods;

  for (const t of traits) {
    const name = String(t?.name || '').toLowerCase();
    const desc = String(t?.description || '');
    if (!name.includes('enhanced for a purpose')) continue;

    // Match clauses like "+10 to all Strength and Toughness Skill tests" or "–20 to all Perception Skill tests"
    const re = /([+\-–−]\d+)\s+to\s+all\s+([A-Za-z ]+?)\s+Skill\s+tests/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(desc)) !== null) {
      const val = parseInt(m[1].replace(/[–−]/g, '-'), 10);
      if (!Number.isFinite(val)) continue;
      const targets = m[2].split(/\s+and\s+/i).map(s => s.trim().toLowerCase());
      for (const target of targets) {
        const abbrev = CHAR_NAME_TO_ABBREV[target];
        if (abbrev) {
          mods[abbrev] = (mods[abbrev] || 0) + val;
        }
      }
    }
  }
  return mods;
}
