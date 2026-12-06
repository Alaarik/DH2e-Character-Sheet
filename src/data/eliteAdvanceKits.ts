import type { Armor, CharacterFull, InventoryItem, Weapon } from '../hooks/useCharacter';

export const AURIC_RANGED_CHOICES = [
  'Las Battle Rifle',
  'Las Carbine',
  'Lasgun',
  'Laspistol',
  'Recon Lasgun',
  'Autogun',
  'Stub Automatic',
  'Stub Battle Rifle',
  'Stub Carbine',
] as const;

export type AuricRangedChoice = typeof AURIC_RANGED_CHOICES[number];

/**
 * Fallback list of Common (or more available) Low-Tech melee weapons from Passion's 2.5E Armory.
 * Merged with live /api/weapons/templates + /api/requisition/catalog when available.
 */
export const DEFAULT_COMMON_LOW_TECH_MELEE = [
  'Axe',
  'Brass Knuckles',
  'Cat o’ Nine Tails',
  'Enforcer Baton',
  'Entrenching Tool',
  'Knife',
  'Light Shield',
  'Punch/Push Dagger',
  'Shield',
  'Short Sword',
  'Spear',
  'Staff',
  'Sword',
  'Truncheon',
  'Warknife',
] as const;

const COMMON_OR_BETTER_AVAIL = new Set(['ubiquitous', 'abundant', 'plentiful', 'common']);

export function isAuricEliteAdvanceName(name: string): boolean {
  return /^auric[\s-]*class\s+operative(?:\s*\(|$)/i.test(String(name || '').trim());
}

/**
 * Determine whether a character qualifies as a Psyker for requirement-gated kit items
 * (e.g. Auric-Class Operative's Psychic Hood, "excluding non-Psykers").
 */
export function isCharacterPsyker(char: CharacterFull): boolean {
  if ((char.psy_rating || 0) > 0) return true;
  const pt = String(char.psyker_type || '').trim().toLowerCase();
  if (pt === 'bound' || pt === 'unbound' || pt === 'daemonic') return true;
  const psykerNameRe = /^(?:(?:sanctioned|unbound|rogue|daemonic|nascent)\s+)?psyker(?:\s*\(|$)/i;
  const hasPsykerTrait = (char.traits || []).some((t: any) => {
    const name = String(typeof t === 'string' ? t : t?.name || '').trim();
    return psykerNameRe.test(name);
  });
  if (hasPsykerTrait) return true;
  return (char.elite_advances || []).some(e => psykerNameRe.test(String(e || '').trim()));
}

function cleanWeaponMatchKey(name: string): string {
  return String(name || '')
    .replace(/[†☩*]+/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface AuricMeleeOption {
  value: string;       // Weapon template name
  label: string;       // Display label
  isMono: boolean;     // True for Low-Tech choices, false for Chainsword
  availability?: string;
}

/**
 * Build the list of valid Auric-Class Operative melee weapon choices:
 * "1 Chainsword or Common (or more available) Low-Tech Weapon with the mono modification"
 */
export function getAuricMeleeOptions(
  weaponTemplates: any[],
  catalogMelee?: { name: string; availability: string }[]
): AuricMeleeOption[] {
  const options: AuricMeleeOption[] = [
    { value: 'Chainsword', label: 'Chainsword (Chain)', isMono: false, availability: 'Average' },
  ];

  const availByKey = new Map<string, string>();
  for (const item of catalogMelee || []) {
    if (!item?.name) continue;
    const cleanAvail = String(item.availability || '')
      .replace(/\([^)]*\)/g, '')
      .trim()
      .toLowerCase();
    availByKey.set(cleanWeaponMatchKey(item.name), cleanAvail);
  }

  const seen = new Set<string>(['chainsword']);
  const lowTechOpts: AuricMeleeOption[] = [];

  if (Array.isArray(weaponTemplates) && weaponTemplates.length > 0 && availByKey.size > 0) {
    for (const w of weaponTemplates) {
      if (!w?.name || w.category !== 'Melee') continue;
      const fam = String(w.family || '').toLowerCase();
      if (!/low[\s-]*tech/i.test(fam)) continue;
      const key = cleanWeaponMatchKey(w.name);
      if (seen.has(key)) continue;
      const avail = availByKey.get(key);
      if (!avail || !COMMON_OR_BETTER_AVAIL.has(avail)) continue;
      seen.add(key);
      const niceAvail = avail.charAt(0).toUpperCase() + avail.slice(1);
      lowTechOpts.push({
        value: w.name,
        label: `${w.name} (Low-Tech · Mono · ${niceAvail})`,
        isMono: true,
        availability: niceAvail,
      });
    }
  }

  // Fallback to verified 2.5E Common+ Low-Tech melee list if live templates/catalog unavailable
  if (lowTechOpts.length === 0) {
    for (const fallbackName of DEFAULT_COMMON_LOW_TECH_MELEE) {
      const key = cleanWeaponMatchKey(fallbackName);
      if (seen.has(key)) continue;
      seen.add(key);
      // Match exact template name if weaponTemplates loaded without catalog
      const tmpl = (weaponTemplates || []).find(
        w => w?.category === 'Melee' && cleanWeaponMatchKey(w.name) === key
      );
      const resolvedName = tmpl?.name || fallbackName;
      lowTechOpts.push({
        value: resolvedName,
        label: `${resolvedName} (Low-Tech · Mono)`,
        isMono: true,
      });
    }
  }

  lowTechOpts.sort((a, b) => a.value.localeCompare(b.value));
  return [...options, ...lowTechOpts];
}

export interface AuricKitSelection {
  rangedWeaponName: string;
  meleeWeaponName: string;
  meleeIsMono: boolean;
}

export interface BuiltEliteKit {
  weapons: Partial<Weapon>[];
  armor: Partial<Armor>[];
  inventory: Partial<InventoryItem>[];
  summary: string;
}

function findWeaponTemplate(weaponTemplates: any[], name: string, category: 'Ranged' | 'Melee'): any | undefined {
  const key = cleanWeaponMatchKey(name);
  return (weaponTemplates || []).find(w => w?.category === category && cleanWeaponMatchKey(w.name) === key)
    || (weaponTemplates || []).find(w => cleanWeaponMatchKey(w?.name) === key);
}

/**
 * Construct all weapons, armor, and inventory items granted by the verbatim 2.5E
 * Auric-Class Operative Equipment kit (dh25.txt:4755-4763).
 */
export function buildAuricKitItems(
  character: CharacterFull,
  selection: AuricKitSelection,
  templates: {
    weapons?: any[];
    armor?: any[];
    gear?: any[];
  }
): BuiltEliteKit {
  const weaponTemplates = templates.weapons || [];
  const armorTemplates = templates.armor || [];
  const gearTemplates = templates.gear || [];
  const existingWeapons = character.weapons || [];
  const isPsyker = isCharacterPsyker(character);

  const weapons: Partial<Weapon>[] = [];
  const armor: Partial<Armor>[] = [];
  const inventory: Partial<InventoryItem>[] = [];

  const uniqueAliasFor = (baseName: string): string | null => {
    const baseKey = cleanWeaponMatchKey(baseName);
    const hasPlain = existingWeapons.some(w => cleanWeaponMatchKey(w.name) === baseKey && !w.alias);
    if (!hasPlain) return null;
    const usedAliases = new Set(
      existingWeapons
        .filter(w => cleanWeaponMatchKey(w.name) === baseKey && w.alias)
        .map(w => String(w.alias).trim().toLowerCase())
    );
    if (!usedAliases.has('auric kit')) return 'Auric Kit';
    let idx = 2;
    while (usedAliases.has(`auric kit ${idx}`)) idx++;
    return `Auric Kit ${idx}`;
  };

  // 1. Chosen Ranged Weapon + 4 mags total (1 loaded in weapon + 3 spare mags in inventory)
  const rangedTmpl = findWeaponTemplate(weaponTemplates, selection.rangedWeaponName, 'Ranged');
  const rangedName = rangedTmpl?.name || selection.rangedWeaponName;
  const rangedAlias = uniqueAliasFor(rangedName);
  weapons.push({
    name: rangedName,
    alias: rangedAlias,
    display_name: rangedAlias ? `${rangedName} (${rangedAlias})` : rangedName,
    category: 'Ranged',
    family: rangedTmpl?.family || (/las/i.test(rangedName) ? 'Las' : 'SP'),
    weapon_class: rangedTmpl?.weapon_class || (/pistol|automatic/i.test(rangedName) ? 'Pistol' : 'Basic'),
    range: rangedTmpl?.range || null,
    rof: rangedTmpl?.rof || null,
    damage: rangedTmpl?.damage || null,
    type: rangedTmpl?.type || null,
    pen: rangedTmpl?.pen ?? 0,
    magazine: rangedTmpl?.magazine ?? null,
    qualities: rangedTmpl?.qualities || [],
    weight: rangedTmpl?.weight || null,
    mods: [],
    ammo: [],
    is_equipped: false,
    quality: 'Common',
  });

  const isLasWeapon = /\blas/i.test(rangedName);
  inventory.push({
    name: isLasWeapon ? `${rangedName} Charge Pack` : `${rangedName} Magazine`,
    category: 'Ammo',
    quantity: 3,
    weight: null,
    quality: 'Common',
    description: 'Auric-Class Operative kit (4 mags total including 1 loaded in weapon)',
  });

  // 2. Chosen Melee Weapon (Chainsword OR Common+ Low-Tech Weapon with Mono modification)
  const meleeTmpl = findWeaponTemplate(weaponTemplates, selection.meleeWeaponName, 'Melee');
  const meleeName = meleeTmpl?.name || selection.meleeWeaponName;
  const meleeAlias = uniqueAliasFor(meleeName);
  weapons.push({
    name: meleeName,
    alias: meleeAlias,
    display_name: meleeAlias ? `${meleeName} (${meleeAlias})` : meleeName,
    category: 'Melee',
    family: meleeTmpl?.family || (selection.meleeIsMono ? 'Low-Tech' : 'Chain'),
    weapon_class: meleeTmpl?.weapon_class || null,
    range: meleeTmpl?.range || null,
    rof: meleeTmpl?.rof || null,
    damage: meleeTmpl?.damage || null,
    type: meleeTmpl?.type || null,
    pen: meleeTmpl?.pen ?? 0,
    magazine: null,
    qualities: meleeTmpl?.qualities || [],
    weight: meleeTmpl?.weight || null,
    mods: selection.meleeIsMono ? [{ name: 'Mono', quality: 'Common' }] : [],
    ammo: [],
    is_equipped: false,
    quality: 'Common',
  });

  // 3. G-1289 Flak Armour (Imperial Guard Flak Armour) — uses exact template name so ArmorTab All-location equip & Max Ag work
  const flakTmpl = armorTemplates.find(a => cleanWeaponMatchKey(a?.name) === 'imperial guard flak armour');
  armor.push({
    name: flakTmpl?.name || 'Imperial Guard Flak Armour',
    location: 'Unequipped',
    ap: flakTmpl?.ap ?? 4,
    quality: 'Common',
    mods: [],
  });

  // 4. Fixed Gear / Clothing items
  const findGear = (re: RegExp) => gearTemplates.find(g => re.test(String(g?.name || '')));
  const vestTmpl = findGear(/^combat\s*vest$/i);
  const gasMaskTmpl = findGear(/gas\s*mask/i);
  const clothingTmpl = findGear(/^clothing$/i);
  const hoodTmpl = findGear(/^psychic\s*hood$/i);

  inventory.push(
    {
      name: 'Combat Vest',
      category: 'Tool',
      quantity: 1,
      weight: vestTmpl?.weight || '2 kg',
      quality: 'Common',
      description: vestTmpl?.description || 'Auric-Class Operative kit',
    },
    {
      name: 'Gas Mask',
      category: 'Tool',
      quantity: 1,
      weight: gasMaskTmpl?.weight || '0.5 kg',
      quality: 'Poor',
      description: gasMaskTmpl?.description || 'Auric-Class Operative kit (Poor craftsmanship)',
    },
    {
      name: 'G-1289 A-CO Field Uniform',
      category: 'Gear',
      quantity: 1,
      weight: null,
      quality: 'Common',
      description: 'Auric-Class Operative field uniform',
    },
    {
      name: 'Clothing',
      category: 'Gear',
      quantity: 1,
      weight: clothingTmpl?.weight || '2 kg',
      quality: 'Common',
      description: clothingTmpl?.description || 'Auric-Class Operative kit',
    }
  );

  // 5. Requirement-gated item: Psychic Hood (2kg) — Psykers only!
  if (isPsyker) {
    inventory.push({
      name: 'Psychic Hood',
      category: 'Tool',
      quantity: 1,
      weight: hoodTmpl?.weight || '2 kg',
      quality: 'Common',
      description: hoodTmpl?.description || 'Auric-Class Operative kit (Psyker only)',
    });
  }

  const meleeSummary = selection.meleeIsMono ? `${meleeName} (Mono)` : meleeName;
  const summaryParts = [
    `${rangedName} + 4 mags`,
    meleeSummary,
    'G-1289 Flak Armour',
    'Combat Vest',
    'Gas Mask (Poor)',
    'A-CO Uniform & Clothing',
  ];
  if (isPsyker) summaryParts.push('Psychic Hood');

  return {
    weapons,
    armor,
    inventory,
    summary: summaryParts.join(', '),
  };
}
