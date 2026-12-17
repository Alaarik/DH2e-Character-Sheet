import { useState, useEffect, useMemo } from 'react';
import { parseChoiceString, resolveAptitudeDuplicate, hasPickOne, ALL_APTITUDES, PRIMARY_CHARACTERISTICS, PRIMARY_TO_SECONDARY, SECONDARY_TO_PRIMARIES, CHAR_ABBREVS, CHAR_FULL } from '../data/chargenData';
import { CHARACTERISTIC_APTITUDES, SKILL_APTITUDES } from '../data/advancementData';
import { parseDivinationEffect, ParsedDivination } from '../data/divinationParser';
import { createMagazine, getDefaultMagWeight } from '../data/magazineUtils';
import { SPECIALIST_SKILL_OPTIONS } from '../data/specialistSkills';

interface Props {
  onComplete: (data: any) => void;
  onCancel: () => void;
}

// Skill name → characteristic abbreviation mapping
const SKILL_CHAR_MAP: Record<string, [string, string]> = {
  'Acrobatics': ['AG', 'General'], 'Athletics': ['S', 'General'], 'Augury': ['INT', 'General'], 'Awareness': ['PER', 'General'],
  'Charm': ['FEL', 'General'], 'Command': ['FEL', 'General'], 'Commerce': ['INT', 'General'],
  'Deceive': ['FEL', 'General'], 'Dodge': ['AG', 'General'], 'Inquiry': ['FEL', 'General'],
  'Interrogation': ['WP', 'General'], 'Intimidate': ['S', 'General'], 'Logic': ['INT', 'General'],
  'Medicae': ['INT', 'General'], 'Navigate': ['INT', 'General'], 'Operate': ['AG', 'General'],
  'Parry': ['WS', 'General'], 'Psyniscience': ['PER', 'General'], 'Scrutiny': ['PER', 'General'],
  'Security': ['INT', 'General'], 'Sleight of Hand': ['AG', 'General'], 'Stealth': ['AG', 'General'],
  'Survival': ['PER', 'General'], 'Tech-Use': ['INT', 'General'],
};

function resolveSkill(name: string): { name: string; characteristic: string; category: string } {
  const trimmed = name.trim();
  // Direct match
  if (SKILL_CHAR_MAP[trimmed]) return { name: trimmed, characteristic: SKILL_CHAR_MAP[trimmed][0], category: SKILL_CHAR_MAP[trimmed][1] };
  // Specialist skills
  for (const [base, [char]] of Object.entries(SKILL_CHAR_MAP)) {
    if (trimmed.startsWith(base)) return { name: trimmed, characteristic: char, category: base.includes('Lore') ? base : 'General' };
  }
  // Lore skills
  if (trimmed.startsWith('Common Lore')) return { name: trimmed, characteristic: 'INT', category: 'Common Lore' };
  if (trimmed.startsWith('Scholastic Lore')) return { name: trimmed, characteristic: 'INT', category: 'Scholastic Lore' };
  if (trimmed.startsWith('Forbidden Lore')) return { name: trimmed, characteristic: 'INT', category: 'Forbidden Lore' };
  if (trimmed.startsWith('Linguistics')) return { name: trimmed, characteristic: 'INT', category: 'Language' };
  if (trimmed.startsWith('Navigate')) return { name: trimmed, characteristic: 'INT', category: 'General' };
  if (trimmed.startsWith('Operate')) return { name: trimmed, characteristic: 'AG', category: 'General' };
  if (trimmed.startsWith('Trade')) return { name: trimmed, characteristic: 'INT', category: 'Trade' };
  if (trimmed.startsWith('Trade')) return { name: trimmed, characteristic: 'INT', category: 'Trade' };
  return { name: trimmed, characteristic: 'INT', category: 'General' };
}

const BASE_SKILLS = Object.keys(SKILL_CHAR_MAP).map(name => ({
  name,
  characteristic: SKILL_CHAR_MAP[name][0],
  category: SKILL_CHAR_MAP[name][1]
}));

const CHAR_FULL_NAMES: Record<string, string> = {
  WS: 'Weapon Skill', BS: 'Ballistic Skill', S: 'Strength', T: 'Toughness',
  AG: 'Agility', INT: 'Intelligence', PER: 'Perception', WP: 'Willpower', FEL: 'Fellowship'
};

// Gene-Enhanced "Enhanced for a Purpose": only WS, BS, S, T, WP gain direct Characteristic score bonuses/penalties (+5/+10 or -5/-10)
const GE_SCORE_BONUS_CHARS = new Set(['WS', 'BS', 'S', 'T', 'WP']);

// Passion's 2.5E "The Regiment and You" — Associated Characteristic Aptitudes
// Fieldcraft -> Perception; Finesse -> Agility, Ballistic Skill
const REGIMENT_ASSOCIATED_APTITUDES: Record<'Fieldcraft' | 'Finesse', string[]> = {
  Fieldcraft: ['Perception'],
  Finesse: ['Agility', 'Ballistic Skill'],
};

function resolveRegimentAptitude(
  existingAptitudes: string[],
  primaryChoice: 'Fieldcraft' | 'Finesse',
  preferredAssoc: string,
  forbidden: Set<string> = new Set(),
): {
  grantedAptitude: string | null;
  xpBonus: number;
  assocOptions: string[];
  assocSource: 'Fieldcraft' | 'Finesse' | null;
  note: string | null;
} {
  const has = (a: string) => existingAptitudes.includes(a);
  const isAllowed = (a: string) => !forbidden.has(a.toLowerCase());
  const effectivePrimary: 'Fieldcraft' | 'Finesse' = isAllowed(primaryChoice)
    ? primaryChoice
    : (primaryChoice === 'Fieldcraft' ? 'Finesse' : 'Fieldcraft');
  const other: 'Fieldcraft' | 'Finesse' = effectivePrimary === 'Fieldcraft' ? 'Finesse' : 'Fieldcraft';
  const switchedNote = effectivePrimary !== primaryChoice ? `${primaryChoice} forbidden → ` : '';

  // 1. Primary choice not yet owned -> grant it directly
  if (!has(effectivePrimary) && isAllowed(effectivePrimary)) {
    return {
      grantedAptitude: effectivePrimary,
      xpBonus: 0,
      assocOptions: [],
      assocSource: null,
      note: switchedNote ? `${switchedNote}grants ${effectivePrimary}` : null,
    };
  }

  // 2. Primary choice already owned -> check its associated Characteristic Aptitudes
  const primaryMissingAssoc = REGIMENT_ASSOCIATED_APTITUDES[effectivePrimary].filter(a => !has(a) && isAllowed(a));
  if (primaryMissingAssoc.length > 0) {
    const chosen = primaryMissingAssoc.includes(preferredAssoc) ? preferredAssoc : primaryMissingAssoc[0];
    return {
      grantedAptitude: chosen,
      xpBonus: 0,
      assocOptions: primaryMissingAssoc,
      assocSource: effectivePrimary,
      note: `${switchedNote}Already have ${effectivePrimary} → grants associated ${chosen}`,
    };
  }

  // 3. Already have primary + all its associated aptitudes -> check the other Regiment choice
  if (!has(other) && isAllowed(other)) {
    return {
      grantedAptitude: other,
      xpBonus: 0,
      assocOptions: [],
      assocSource: null,
      note: `Already have ${effectivePrimary} & associated → grants ${other}`,
    };
  }

  // 4. Already have other choice too -> check other's associated Characteristic Aptitudes
  const otherMissingAssoc = isAllowed(other)
    ? REGIMENT_ASSOCIATED_APTITUDES[other].filter(a => !has(a) && isAllowed(a))
    : [];
  if (otherMissingAssoc.length > 0) {
    const chosen = otherMissingAssoc.includes(preferredAssoc) ? preferredAssoc : otherMissingAssoc[0];
    return {
      grantedAptitude: chosen,
      xpBonus: 0,
      assocOptions: otherMissingAssoc,
      assocSource: other,
      note: `Already have ${effectivePrimary}, ${other} & ${REGIMENT_ASSOCIATED_APTITUDES[effectivePrimary].join('/')} → grants associated ${chosen}`,
    };
  }

  // 5. Already possess all non-forbidden Regiment & associated aptitudes -> +400 XP
  return { grantedAptitude: null, xpBonus: 400, assocOptions: [], assocSource: null, note: null };
}

const WEAPON_TRAINING_GROUPS = [
  'Bolt', 'Chain', 'Flame', 'Heavy', 'Las', 'Launcher',
  'Melta', 'Power', 'Low-Tech', 'Shock', 'Solid Projectile'
];

const TALENT_PICK_ONE_FALLBACKS: Record<string, string[]> = {
  'weapon training': WEAPON_TRAINING_GROUPS,
  'exotic weapon training': ['Force', 'Needle', 'Web', 'Graviton', 'Volkite', 'Digital', 'Chain-Glaive', 'Whip'],
  'resistance': ['Cold', 'Fear', 'Heat', 'Poisons', 'Psychic Powers', 'Radiation', 'Vacuum', 'Exhaustion', 'Interrogation'],
  'peer': [
    'Academics', 'Adeptus Administratum', 'Adeptus Arbites', 'Adeptus Astra Telepathica',
    'Adeptus Mechanicus', 'Adeptus Ministorum', 'Adepta Sororitas', 'Astropaths', 'Chartist Captains',
    'Ecclesiarchy', 'Feral Worlders', 'Government', 'Imperial Guard', 'Imperial Navy', 'Inquisition',
    'Mercantile', 'Middle Classes', 'Military', 'Mutants', 'Nobility', 'Outcasts', 'Planetary Defence Force',
    'Schola Progenium', 'Underworld', 'Void Born', 'Workers',
  ],
  'enemy': [
    'Academics', 'Adeptus Administratum', 'Adeptus Arbites', 'Adeptus Astra Telepathica',
    'Adeptus Mechanicus', 'Adeptus Ministorum', 'Adepta Sororitas', 'Chaos', 'Ecclesiarchy',
    'Government', 'Heretics', 'Imperial Guard', 'Imperial Navy', 'Inquisition', 'Mutants',
    'Nobility', 'Outcasts', 'Planetary Defence Force', 'Psykers', 'Underworld', 'Xenos',
  ],
  'hatred': [
    'Chaos', 'Criminals', 'Daemons', 'Eldar', 'Heretics', 'Mutants', 'Orks',
    'Psykers', 'Traitors', 'Tyranids', 'Underworld', 'Xenos', 'Adeptus Arbites', 'Adeptus Mechanicus',
    'Ecclesiarchy', 'Imperial Guard', 'Inquisition', 'Nobility',
  ],
  'mechadendrite use': ['Utility', 'Weapon', 'Medicae', 'Optical', 'Manipulator', 'Ballistic'],
};

const ABHUMAN_FORBIDDEN_APTITUDES: Record<string, string[]> = {
  Ogryn: ['Knowledge', 'Finesse'],
  Ratling: ['Willpower', 'Psyker'],
  Felinid: ['Leadership'],
  Beastman: ['Ballistic Skill', 'Social'],
};

function getAssociatedAptitudes(apt: string): string[] {
  if (PRIMARY_TO_SECONDARY[apt]) return [PRIMARY_TO_SECONDARY[apt]];
  if (SECONDARY_TO_PRIMARIES[apt]) return [...SECONDARY_TO_PRIMARIES[apt]];
  return [];
}

function resolveAbhumanAptitude(
  existingAptitudes: string[],
  eaOpts: string[],
  primaryChoice: string,
  preferredAssoc: string,
  forbidden: Set<string>,
): {
  grantedAptitude: string | null;
  xpBonus: number;
  assocOptions: string[];
  assocSource: string | null;
  note: string | null;
} {
  if (eaOpts.length === 0) {
    return { grantedAptitude: null, xpBonus: 0, assocOptions: [], assocSource: null, note: null };
  }
  const has = (a: string) => existingAptitudes.includes(a);
  const isAllowed = (a: string) => !forbidden.has(a.toLowerCase());
  const primary = eaOpts.includes(primaryChoice) ? primaryChoice : eaOpts[0];
  const other = eaOpts.find(o => o !== primary) || null;

  // 1. Primary granted aptitude not yet owned
  if (!has(primary) && isAllowed(primary)) {
    return { grantedAptitude: primary, xpBonus: 0, assocOptions: [], assocSource: null, note: null };
  }

  // 2. Primary already owned -> check its associated aptitudes
  const primaryMissingAssoc = getAssociatedAptitudes(primary).filter(a => !has(a) && isAllowed(a));
  if (primaryMissingAssoc.length > 0) {
    const chosen = primaryMissingAssoc.includes(preferredAssoc) ? preferredAssoc : primaryMissingAssoc[0];
    return {
      grantedAptitude: chosen,
      xpBonus: 0,
      assocOptions: primaryMissingAssoc,
      assocSource: primary,
      note: `Already have ${primary} → grants associated ${chosen}`,
    };
  }

  // 3. Check the other granted option (if 2 options)
  if (other && !has(other) && isAllowed(other)) {
    return {
      grantedAptitude: other,
      xpBonus: 0,
      assocOptions: [],
      assocSource: null,
      note: `Already have ${primary} & associated → grants ${other}`,
    };
  }

  // 4. Check the other option's associated aptitudes
  if (other) {
    const otherMissingAssoc = getAssociatedAptitudes(other).filter(a => !has(a) && isAllowed(a));
    if (otherMissingAssoc.length > 0) {
      const chosen = otherMissingAssoc.includes(preferredAssoc) ? preferredAssoc : otherMissingAssoc[0];
      return {
        grantedAptitude: chosen,
        xpBonus: 0,
        assocOptions: otherMissingAssoc,
        assocSource: other,
        note: `Already have ${primary}, ${other} & ${getAssociatedAptitudes(primary).join('/')} → grants associated ${chosen}`,
      };
    }
  }

  // 5. Already possess granted aptitude(s) AND all associated aptitudes -> +400 XP (Abhuman rule)
  if (eaOpts.length > 1) {
    return { grantedAptitude: null, xpBonus: 400, assocOptions: [], assocSource: null, note: null };
  }
  return { grantedAptitude: null, xpBonus: 0, assocOptions: [], assocSource: null, note: `Already have ${primary}` };
}

function getEaAptitudeOptions(ea: any): string[] {
  if (!ea) return [];
  const raw = [ea.aptitude1, ea.aptitude2]
    .map((v: any) => String(v || '').trim())
    .filter((v: string) => v && v !== '-' && v.toLowerCase() !== 'none');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of raw) {
    const low = a.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(a);
    }
  }
  return out;
}

const REGIMENT_SPECIAL_RULES: { name: string; description: string }[] = [
  {
    name: 'Prepared Contingency',
    description: "Once per encounter, when a commander or subordinate fails a test against an anticipated danger or complication, he may re-roll it at –10, at the GM's discretion."
  },
  {
    name: 'Independent Execution',
    description: "Before each Mission, or whenever an element is detached, a commander may assign its subordinate leader a declared objective. While pursuing it beyond the commander's immediate supervision, that leader may once per encounter re-roll a failed skill test made directly in pursuit of it at –10. Increase the Difficulty of tests made to coordinate his element with another independently operating regimental element by one step."
  },
  {
    name: 'Hive Acclimation',
    description: 'Gain a +10 bonus to Navigate (Surface) tests made within hive environments. This bonus is not cumulative with Home World bonuses applying to the same tests.'
  },
  {
    name: 'War Without Fronts',
    description: "While operating as part of a detached minor formation beyond the immediate support of G-1289's main body, gain +10 to Awareness, Stealth, and Tech-Use (Demolitions) tests. This benefit does not apply while holding a fixed position or fighting as part of a conventional battle line."
  },
  {
    name: 'Psycho-Indoctrination Trauma',
    description: 'Gain 1d10+5 Insanity Points.'
  },
  {
    name: 'Expendable Attachment',
    description: 'Each Mission assigned by the Task Force includes one additional General Order requiring the formation to precede, screen, draw fire for, clear a route for, test enemy defences for, or otherwise assume disproportionate danger on behalf of the supported force. This General Order grants no additional reward.'
  },
  {
    name: 'Presumption of Fault',
    description: 'Increase the Debriefing Intensity of each Mission by one step, to a maximum of Thorough.'
  },
  {
    name: 'Outstanding Debt',
    description: 'Each Mission in which House von Vitriol can reasonably intervene includes one additional Secondary Objective serving its interests. Before the Mission begins, a representative may make an Opposed Influence test against the patron during an appropriate social scene to have the objective waived, deferred, or renegotiated. On a failure, it remains; refusing it or knowingly allowing it to fail provokes an appropriate political consequence.'
  }
];

function pointBuyCostForValue(val: number): number {
  let cost = 0;
  for (let v = 23; v <= val; v++) {
    if (v <= 25) cost += 1;
    else if (v <= 30) cost += 2;
    else if (v <= 35) cost += 3;
    else cost += 4;
  }
  return cost;
}

const DEFAULT_POINT_BUY_STATS: Record<string, number> = {
  WS: 22, BS: 22, S: 22, T: 22, AG: 22, INT: 22, PER: 22, WP: 22, FEL: 22, INF: 22
};

export default function ChargenWizard({ onComplete, onCancel }: Props) {
  const [step, setStep] = useState(0);

  // Characteristics Rolling State
  const [showRollModal, setShowRollModal] = useState(false);
  const [rollStep, setRollStep] = useState<'roll' | 'choose' | 'swap'>('roll');
  const [statBlocks, setStatBlocks] = useState<Record<string, number>[]>([]);
  const [chosenBlockIndex, setChosenBlockIndex] = useState<number | null>(null);
  const [swapAssignments, setSwapAssignments] = useState<Record<string, number>>({});
  const [swapSource, setSwapSource] = useState<string | null>(null);
  const [rannicksMercyUsed, setRannicksMercyUsed] = useState(false);
  const [rannicksMercyMessage, setRannicksMercyMessage] = useState<string | null>(null);
  const [rannicksMercyLog, setRannicksMercyLog] = useState<{ blockIndex: number; abbrev: string; oldRoll: number; newRoll: number; keptRoll: number } | null>(null);
  const [rannicksMercyPending, setRannicksMercyPending] = useState<{ blockIndex: number; abbrev: string; oldRoll: number; newRoll: number } | null>(null);
  const [initialRolledBlocks, setInitialRolledBlocks] = useState<Record<string, number>[]>([]);
  const [rollerAppliedStats, setRollerAppliedStats] = useState<Record<string, number> | null>(null);
  const [keptRolledStats, setKeptRolledStats] = useState(false);

  // Point Allocation State (Burn 1 Fate Point, 160 pts from base 22)
  const [showPointBuyModal, setShowPointBuyModal] = useState(false);
  const [pointBuyStats, setPointBuyStats] = useState<Record<string, number>>({ ...DEFAULT_POINT_BUY_STATS });
  const [burnedFateForPointBuy, setBurnedFateForPointBuy] = useState(false);

  // "The Regiment and You" choices & Starting Weapon Training Swaps
  const [regimentAptChoice, setRegimentAptChoice] = useState<'Fieldcraft' | 'Finesse'>('Fieldcraft');
  const [regimentAssocAptChoice, setRegimentAssocAptChoice] = useState<string>('Agility');
  const [regimentTalentChoice, setRegimentTalentChoice] = useState<'Beast of Burden' | 'Resistance (Exhaustion)'>('Beast of Burden');
  const [wtSwaps, setWtSwaps] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [homeworlds, setHomeworlds] = useState<any[]>([]);
  const [backgrounds, setBackgrounds] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [eliteAdvancesData, setEliteAdvancesData] = useState<any[]>([]);
  const [traitsData, setTraitsData] = useState<any[]>([]);
  const [divinationsData, setDivinationsData] = useState<any[]>([]);
  const [weaponFamilies, setWeaponFamilies] = useState<string[]>([]);
  const [talentsData, setTalentsData] = useState<any[]>([]);
  const [weaponTemplates, setWeaponTemplates] = useState<any[]>([]);
  const [armorTemplates, setArmorTemplates] = useState<any[]>([]);
  const [kitData, setKitData] = useState<any[]>([]);

  // Kit step state
  const [kitRangedChoice, setKitRangedChoice] = useState('');
  const [kitMeleeChoice, setKitMeleeChoice] = useState('');
  const [kitGrenadeChoice, setKitGrenadeChoice] = useState<'Frag' | 'Stun' | ''>('');
  const [kitIncludeRanged, setKitIncludeRanged] = useState(true);
  const [kitIncludeMelee, setKitIncludeMelee] = useState(true);
  const [kitIncludeGrenades, setKitIncludeGrenades] = useState(true);
  const [kitSelectedItems, setKitSelectedItems] = useState<Record<string, boolean>>({});

  // Wizard state
  const [isMigrationMode, setIsMigrationMode] = useState(false);
  const [migrationModeLocked, setMigrationModeLocked] = useState(false);
  const [migrationTotalXp, setMigrationTotalXp] = useState<string>('');

  useEffect(() => {
    if (step > 0 && !migrationModeLocked) {
      setMigrationModeLocked(true);
    }
  }, [step, migrationModeLocked]);
  const [charName, setCharName] = useState('');
  const [selHomeworld, setSelHomeworld] = useState<any>(null);
  const [hwAptChoice, setHwAptChoice] = useState<string>('');
  const [hwSkillChoices, setHwSkillChoices] = useState<Record<number, string>>({});
  const [hwTalentChoices, setHwTalentChoices] = useState<Record<number, string>>({});
  const [hwMixedChoices, setHwMixedChoices] = useState<Record<number, string>>({});
  const [hwPickOneInputs, setHwPickOneInputs] = useState<Record<string, string>>({});
  const [selBackground, setSelBackground] = useState<any>(null);
  const [bgAptChoice, setBgAptChoice] = useState<string>('');
  const [bgSkillChoices, setBgSkillChoices] = useState<Record<number, string>>({});
  const [bgTalentChoices, setBgTalentChoices] = useState<Record<number, string>>({});
  const [bgTraitChoice, setBgTraitChoice] = useState<string>('');
  const [bgPickOneInputs, setBgPickOneInputs] = useState<Record<string, string>>({});
  const [selRole, setSelRole] = useState<any>(null);
  const [roleTalentChoice, setRoleTalentChoice] = useState('');
  const [roleAptChoices, setRoleAptChoices] = useState<Record<number, string>>({});
  const [roleAptManual, setRoleAptManual] = useState<Record<number, string>>({});
  const [charStats, setCharStats] = useState<Record<string, number>>({});

  const [gender, setGender] = useState<string>('');
  const [genderChoice1, setGenderChoice1] = useState<string>('');
  const [genderChoice2, setGenderChoice2] = useState<string>('');

  const [rolledFate, setRolledFate] = useState<number | null>(null);
  const [fateRollDetails, setFateRollDetails] = useState<{ d10: number; threshold: number; blessed: boolean; base: number; total: number } | null>(null);
  const [rolledWounds, setRolledWounds] = useState<number | null>(null);
  const [woundsRollDetails, setWoundsRollDetails] = useState<{ die: number; roll: number; base: number; total: number } | null>(null);
  const [woundsManual, setWoundsManual] = useState<string>('');
  const [fateManual, setFateManual] = useState<string>('');
  const [rolledInsanity, setRolledInsanity] = useState<number | null>(null);
  const [insanityManual, setInsanityManual] = useState<string>('');
  const [divinationRollValue, setDivinationRollValue] = useState<number | null>(null);
  
  // Rogue Psyker & Psychic Potential state
  const [rolledRogueCorruption, setRolledRogueCorruption] = useState<number | null>(null);
  const [rogueCorruptionManual, setRogueCorruptionManual] = useState<string>('');
  const [psychicPotential, setPsychicPotential] = useState<number>(4);

  // Elite Advance state
  const [selectedEliteAdvances, setSelectedEliteAdvances] = useState<string[]>([]);
  const [eaAptChoices, setEaAptChoices] = useState<Record<string, string>>({});
  const [eaAptManual, setEaAptManual] = useState<Record<string, string>>({});
  const [eaSkillChoices, setEaSkillChoices] = useState<Record<string, Record<number, string>>>({});
  const [eaTalentChoices, setEaTalentChoices] = useState<Record<string, Record<number, string>>>({});
  const [hwAltChosen, setHwAltChosen] = useState(false); // User explicitly chose the homeworld's alternate path

  // Divination state
  const [divinationRolled, setDivinationRolled] = useState<any>(null);
  
  
  const [burnedFateForDivination, setBurnedFateForDivination] = useState<boolean>(false);
  const [divinationChoicesState, setDivinationChoicesState] = useState<Record<string, number>>({});
  
  
  
  

  // Gene-Enhanced background state
  const [geUnnatural1, setGeUnnatural1] = useState('');
  const [geUnnatural2, setGeUnnatural2] = useState('');
  const [gePenaltyChar, setGePenaltyChar] = useState('');
  const [geSkillChoices, setGeSkillChoices] = useState<Record<number, string>>({});
  const [geTalentChoices, setGeTalentChoices] = useState<Record<number, string>>({});
  const isGeneEnhanced = selBackground?.name === 'Gene-Enhanced';

  useEffect(() => {
    Promise.all([
      fetch('/api/chargen/data', { credentials: 'include' }).then(r => r.json()),
      fetch('/api/weapons/templates', { credentials: 'include' }).then(r => r.json()),
      fetch('/api/talents/templates', { credentials: 'include' }).then(r => r.json()),
      fetch('/api/armor/templates', { credentials: 'include' }).then(r => r.json())
    ])
      .then(([chargenData, weaponsData, talentsRes, armorData]) => {
        setHomeworlds(chargenData.homeworlds || []);
        setBackgrounds(chargenData.backgrounds || []);
        setRoles(chargenData.roles || []);
        setEliteAdvancesData(chargenData.eliteAdvances || []);
        setTraitsData(chargenData.traits || []);
        setDivinationsData(chargenData.divinations || []);
        setKitData(chargenData.kit || []);
        setTalentsData(Array.isArray(talentsRes) ? talentsRes : []);
        setWeaponTemplates(Array.isArray(weaponsData) ? weaponsData : []);
        setArmorTemplates(Array.isArray(armorData) ? armorData : []);
        
        const families = new Set<string>();
        if (Array.isArray(weaponsData)) {
          weaponsData.forEach((w: any) => { if (w.family) families.add(w.family); });
        }
        setWeaponFamilies(Array.from(families).sort());
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Auto-select Psyker elite advance for Mystic and Psi-Hound roles
  useEffect(() => {
    if (selRole?.name === 'Mystic' || selRole?.name === 'Psi-Hound') {
      if (!selectedEliteAdvances.includes('Psyker')) {
        setSelectedEliteAdvances(prev => [...prev, 'Psyker']);
      }
    }
  }, [selRole]);

  // Reset background trait choice when background changes
  useEffect(() => {
    setBgTraitChoice('');
  }, [selBackground]);

  // Auto-select the homeworld's alternate advance when hwAltChosen is toggled on
  useEffect(() => {
    if (hwAltChosen && selHomeworld?.eliteAdvanceAlternative) {
      if (!selectedEliteAdvances.includes(selHomeworld.eliteAdvanceAlternative.advanceName)) {
        setSelectedEliteAdvances(prev => [...prev, selHomeworld.eliteAdvanceAlternative.advanceName]);
      }
    }
  }, [hwAltChosen, selHomeworld]);

  // Reset characteristic rolls if homeworld changes
  useEffect(() => {
    setStatBlocks([]);
    setInitialRolledBlocks([]);
    setRollerAppliedStats(null);
    setChosenBlockIndex(null);
    setRannicksMercyUsed(false);
    setRannicksMercyMessage(null);
    setRannicksMercyLog(null);
    setRannicksMercyPending(null);
    setBurnedFateForPointBuy(false);
    setPointBuyStats({ ...DEFAULT_POINT_BUY_STATS });
    setCharStats({});
    setRolledFate(null);
    setFateManual('');
    setRolledWounds(null);
    setWoundsManual('');
    setRolledInsanity(null);
    setInsanityManual('');
  }, [selHomeworld]);

  // Reset hwAltChosen and talent/skill choices when homeworld changes
  useEffect(() => {
    setHwAltChosen(false);
    setHwSkillChoices({});
    setHwTalentChoices({});
    setHwMixedChoices({});
  }, [selHomeworld]);

  // Computed aptitudes, Arrested Development advisories, and Elite Advance XP bonuses
  const computeAptitudeResolution = () => {
    const forbidden = new Set<string>();
    const forbiddenOwners: string[] = [];
    for (const eaName of selectedEliteAdvances) {
      const list = ABHUMAN_FORBIDDEN_APTITUDES[eaName];
      if (list && list.length > 0) {
        forbiddenOwners.push(eaName);
        list.forEach(a => forbidden.add(a.toLowerCase()));
      }
    }
    const isForbidden = (a?: string) => !!a && forbidden.has(a.trim().toLowerCase());
    const ownerLabel = forbiddenOwners.join(' / ');

    const apts: string[] = ['General'];
    const advisories: string[] = [];

    // Homeworld aptitude (usually a choice of aptitude1 vs aptitude2)
    if (selHomeworld && hwAptChoice) {
      const hwOpts = [selHomeworld.aptitude1, selHomeworld.aptitude2].filter((x: any) => x && x !== '-');
      let effectiveHw = hwAptChoice;
      if (isForbidden(effectiveHw)) {
        const alt = hwOpts.find((o: string) => o !== effectiveHw && !isForbidden(o));
        if (alt) {
          advisories.push(`${ownerLabel} Arrested Development: Homeworld choice "${effectiveHw}" is forbidden — switched to "${alt}".`);
          effectiveHw = alt;
        } else {
          advisories.push(`${ownerLabel} Arrested Development: Lost Homeworld aptitude "${effectiveHw}".`);
          effectiveHw = '';
        }
      }
      if (effectiveHw) {
        const resolved = resolveAptitudeDuplicate(effectiveHw, apts);
        if (resolved && !isForbidden(resolved)) apts.push(resolved);
      }
    }

    // Background aptitude (choice of aptitude1 vs aptitude2)
    if (selBackground && bgAptChoice) {
      const bgOpts = [selBackground.aptitude1, selBackground.aptitude2].filter((x: any) => x && x !== '-');
      let effectiveBg = bgAptChoice;
      if (isForbidden(effectiveBg)) {
        const alt = bgOpts.find((o: string) => o !== effectiveBg && !isForbidden(o));
        if (alt) {
          advisories.push(`${ownerLabel} Arrested Development: Background choice "${effectiveBg}" is forbidden — switched to "${alt}".`);
          effectiveBg = alt;
        } else {
          advisories.push(`${ownerLabel} Arrested Development: Lost Background aptitude "${effectiveBg}".`);
          effectiveBg = '';
        }
      }
      if (effectiveBg) {
        const resolved = resolveAptitudeDuplicate(effectiveBg, apts);
        if (resolved && !isForbidden(resolved)) apts.push(resolved);
      }
    }

    // Role aptitudes (fixed slots + "X or Y" choice slots)
    if (selRole) {
      const roleAptsRaw = selRole.aptitudes || [];
      for (let i = 0; i < roleAptsRaw.length; i++) {
        const slot = roleAptsRaw[i].replace(/,\s*$/, '').trim();
        if (!slot) continue;
        const options = slot.split(' or ').map((s: string) => s.trim()).filter(Boolean);
        let chosen = options.length > 1 ? roleAptChoices[i] : options[0];
        if (chosen && isForbidden(chosen)) {
          if (options.length > 1) {
            const alt = options.find((o: string) => o !== chosen && !isForbidden(o));
            if (alt) {
              advisories.push(`${ownerLabel} Arrested Development: Role choice "${chosen}" is forbidden — switched to "${alt}".`);
              chosen = alt;
            } else {
              advisories.push(`${ownerLabel} Arrested Development: Lost Role aptitude "${chosen}".`);
              chosen = '';
            }
          } else {
            advisories.push(`${ownerLabel} Arrested Development: Lost fixed Role aptitude "${chosen}".`);
            chosen = '';
          }
        }
        if (chosen) {
          const resolved = resolveAptitudeDuplicate(chosen, apts);
          if (resolved && !isForbidden(resolved)) apts.push(resolved);
          else if (roleAptManual[i] && !isForbidden(roleAptManual[i])) apts.push(roleAptManual[i]);
        }
      }
    }

    // Selected Elite Advance aptitudes (Abhuman associated aptitude resolution + 400 XP fallback)
    let eaXpBonus = 0;
    const eaOutcomes: Record<string, ReturnType<typeof resolveAbhumanAptitude>> = {};
    for (const eaName of selectedEliteAdvances) {
      const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
      const opts = getEaAptitudeOptions(ea);
      if (opts.length === 0) continue;
      const primary = opts.length === 1 ? opts[0] : (eaAptChoices[eaName] || opts[0]);
      const outcome = resolveAbhumanAptitude(apts, opts, primary, eaAptManual[eaName] || '', forbidden);
      eaOutcomes[eaName] = outcome;
      if (outcome.grantedAptitude && !apts.includes(outcome.grantedAptitude)) {
        apts.push(outcome.grantedAptitude);
      } else if (outcome.xpBonus > 0) {
        eaXpBonus += outcome.xpBonus;
      }
    }

    return { apts, advisories, eaXpBonus, eaOutcomes, forbidden };
  };

  const getAptitudes = () => computeAptitudeResolution().apts;

  const getPickOneOptions = (rawName: string): string[] | null => {
    const trimmed = String(rawName || '').trim();
    const specTypes: Array<keyof typeof SPECIALIST_SKILL_OPTIONS> = [
      'Common Lore', 'Scholastic Lore', 'Forbidden Lore', 'Linguistics', 'Trade', 'Navigate', 'Operate'
    ];
    for (const st of specTypes) {
      if (trimmed.toLowerCase().startsWith(st.toLowerCase())) {
        return [...SPECIALIST_SKILL_OPTIONS[st]];
      }
    }
    const baseName = trimmed.split('(')[0].trim().toLowerCase();
    const talentMatch = talentsData.find((t: any) => String(t?.name || '').trim().toLowerCase() === baseName);
    if (talentMatch && Array.isArray(talentMatch.specialisations) && talentMatch.specialisations.length > 0) {
      const cleaned = talentMatch.specialisations
        .map((s: any) => String(s || '').trim())
        .filter((s: string) => s && !/^(any|varies|pick one|see text)$/i.test(s));
      if (cleaned.length > 0) return cleaned;
    }
    if (TALENT_PICK_ONE_FALLBACKS[baseName]) {
      return TALENT_PICK_ONE_FALLBACKS[baseName];
    }
    return null;
  };

  const renderPickOneControl = (
    rawName: string,
    value: string,
    onChange: (val: string) => void,
    style: React.CSSProperties = {}
  ) => {
    const options = getPickOneOptions(rawName);
    if (options && options.length > 0) {
      return (
        <select
          className="input"
          style={{ fontSize: '0.75rem', padding: '2px 6px', minWidth: 165, ...style }}
          value={value}
          onChange={e => onChange(e.target.value)}
        >
          <option value="">Select specialisation…</option>
          {options.map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }
    return (
      <input
        className="input"
        style={{ fontSize: '0.75rem', padding: '2px 6px', width: 160, ...style }}
        placeholder="type specialisation"
        list={rawName.toLowerCase().includes('weapon training') ? 'weapon-families' : undefined}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    );
  };

  const getTalentDescription = (talentStr: string): string => {
    const baseName = talentStr.split('(')[0].trim();
    const talent = talentsData.find(t => t.name.toLowerCase() === baseName.toLowerCase());
    return talent ? talent.description : '';
  };

  // Helper to replace "Pick One" in a name with the user's typed value
  const applyPickOne = (name: string, key: string): string => {
    if (!hasPickOne(name)) return name;
    const userVal = key.startsWith('hw-') ? hwPickOneInputs[key]?.trim() : bgPickOneInputs[key]?.trim();
    if (userVal) return name.replace(/Pick One/i, userVal);
    return name; // Leave as-is if not filled
  };

  
  const parsedDiv = useMemo(() => {
    if (!divinationRolled) return null;
    const base = parseDivinationEffect(divinationRolled.effect);
    
    // Quick recalculate of possessed skills for conditionals
    const possessedSkills = new Set<string>();
    const possessedTalents = new Set<string>();
    
    const addS = (str: string) => parseChoiceString(str).auto.forEach(x => possessedSkills.add(x.toLowerCase()));
    const addT = (str: string) => parseChoiceString(str).auto.forEach(x => possessedTalents.add(x.toLowerCase()));
    
    if (selHomeworld) { addS(selHomeworld.skills); addT(selHomeworld.talents); }
    if (selBackground) { addS(selBackground.skills); addT(selBackground.talents); }
    if (selRole) { addT(selRole.talent); }
    
    Object.values(geSkillChoices).forEach(s => possessedSkills.add(s.toLowerCase()));
    Object.values(hwSkillChoices).forEach(s => possessedSkills.add(s.toLowerCase()));
    Object.values(bgSkillChoices).forEach(s => possessedSkills.add(s.toLowerCase()));
    
    Object.values(geTalentChoices).forEach(t => possessedTalents.add(t.toLowerCase()));
    Object.values(hwTalentChoices).forEach(t => possessedTalents.add(t.toLowerCase()));
    Object.values(bgTalentChoices).forEach(t => possessedTalents.add(t.toLowerCase()));

    selectedEliteAdvances.forEach(eaName => {
      const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
      if (ea && ea.skills) addS(ea.skills);
      if (ea && ea.talents) addT(ea.talents);
    });

    for (const cond of base.conditionalAdditions) {
       let matched = false;
       if (cond.requireSkill) matched = cond.requireSkill.some(s => possessedSkills.has(s.toLowerCase()));
       if (cond.requireTalent) matched = cond.requireTalent.some(t => possessedTalents.has(t.toLowerCase()));
       
       const branch = matched ? cond.yes : cond.no;
       if (branch.statMods) {
          for (const [k, v] of Object.entries(branch.statMods)) {
             base.statMods[k] = (base.statMods[k] || 0) + v;
          }
       }
       if (branch.skills) base.skills.push(...branch.skills);
       if (branch.talents) base.talents.push(...branch.talents);
       if (branch.choices) base.choices.push(...branch.choices);
    }
    return base;
  }, [divinationRolled, selHomeworld, selBackground, selRole, geSkillChoices, hwSkillChoices, bgSkillChoices, geTalentChoices, hwTalentChoices, bgTalentChoices, selectedEliteAdvances, eliteAdvancesData]);

  const handleFinish = () => {

    const aptResolution = computeAptitudeResolution();
    const aptitudes = [...aptResolution.apts];
    // Collect skills — use expanded list
    const skillSet = new Map<string, { name: string; characteristic: string; category: string; plus_10?: boolean }>();
    if (isGeneEnhanced) {
      // For Gene-Enhanced, 4 skill picks (max Trained / Rank 2 per skill: 1 pick = Known, 2 picks = Trained +10)
      const pickCounts: Record<string, number> = {};
      for (let i = 0; i < 4; i++) {
        const skillName = geSkillChoices[i];
        if (skillName) pickCounts[skillName] = (pickCounts[skillName] || 0) + 1;
      }
      for (const [skillName, count] of Object.entries(pickCounts)) {
        const resolved = resolveSkill(skillName);
        skillSet.set(resolved.name, count >= 2 ? { ...resolved, plus_10: true } : resolved);
      }
    } else if (selBackground) {
      for (let idx = 0; idx < expandedBgSkills.length; idx++) {
        const s = applyPickOne(expandedBgSkills[idx], `skill-auto-${idx}`);
        const resolved = resolveSkill(s);
        skillSet.set(resolved.name, resolved);
      }
      const parsed = parseChoiceString(selBackground.skills);
      for (let i = 0; i < parsed.choices.length; i++) {
        let chosen = bgSkillChoices[i];
        if (chosen) {
          chosen = applyPickOne(chosen, `skill-choice-${i}`);
          const resolved = resolveSkill(chosen);
          skillSet.set(resolved.name, resolved);
        }
      }
    }

    // Collect talents — use expanded list
    const talentList: { name: string; specialisation: string | null; tier: number }[] = [];
    if (isGeneEnhanced) {
      const geT0 = geTalentChoices[0];
      const geT1 = geTalentChoices[1];
      const t0Tier = talentsData.find((x: any) => x.name === geT0)?.tier;
      const t1Tier = talentsData.find((x: any) => x.name === geT1)?.tier;
      const bonusT1Eligible = (t0Tier === 1) !== (t1Tier === 1);
      const pickedGeTalents = [geT0, geT1, ...(bonusT1Eligible ? [geTalentChoices[2]] : [])].filter(Boolean);
      for (const talentName of pickedGeTalents) {
        if (!talentList.find(x => x.name.toLowerCase() === talentName.toLowerCase())) {
          talentList.push({ name: talentName, specialisation: null, tier: 1 });
        }
      }
    } else if (selBackground) {
      for (let idx = 0; idx < expandedBgTalents.length; idx++) {
        const t = applyPickOne(expandedBgTalents[idx], `talent-auto-${idx}`);
        talentList.push({ name: t, specialisation: null, tier: 1 });
      }
      for (let i = 0; i < expandedBgTalentChoices.length; i++) {
        let chosen = bgTalentChoices[i];
        if (chosen) {
          chosen = applyPickOne(chosen, `talent-choice-${i}`);
          talentList.push({ name: chosen, specialisation: null, tier: 1 });
        }
      }
    }
    if (roleTalentChoice) talentList.push({ name: roleTalentChoice, specialisation: null, tier: 1 });

    if (selHomeworld) {
      for (let idx = 0; idx < expandedHwSkills.length; idx++) {
        const s = applyPickOne(expandedHwSkills[idx], `hw-skill-auto-${idx}`);
        const resolved = resolveSkill(s);
        skillSet.set(resolved.name, resolved);
      }
      for (let i = 0; i < expandedHwSkillChoices.length; i++) {
        let chosen = hwSkillChoices[i];
        if (chosen) {
          chosen = applyPickOne(chosen, `hw-skill-choice-${i}`);
          const resolved = resolveSkill(chosen);
          skillSet.set(resolved.name, resolved);
        }
      }
      for (let idx = 0; idx < expandedHwTalents.length; idx++) {
        const t = applyPickOne(expandedHwTalents[idx], `hw-talent-auto-${idx}`);
        talentList.push({ name: t, specialisation: null, tier: 1 });
      }
      for (let i = 0; i < expandedHwTalentChoices.length; i++) {
        let chosen = hwTalentChoices[i];
        if (chosen) {
          chosen = applyPickOne(chosen, `hw-talent-choice-${i}`);
          talentList.push({ name: chosen, specialisation: null, tier: 1 });
        }
      }
      for (let i = 0; i < expandedHwMixedChoices.length; i++) {
        let chosen = hwMixedChoices[i];
        if (chosen) {
          if (chosen.startsWith('Skill: ')) {
            const clean = chosen.substring(7).trim();
            const resolved = resolveSkill(clean);
            skillSet.set(resolved.name, resolved);
          } else if (chosen.startsWith('Talent: ')) {
            const clean = chosen.substring(8).trim();
            talentList.push({ name: clean, specialisation: null, tier: 1 });
          }
        }
      }
    }

    const isPsykerSelected = selectedEliteAdvances.includes('Psyker');
    const isSanctionedStart = isPsykerSelected && Boolean(selBackground?.name?.includes('Telepathica'));
    const minStartingPotential = isPsykerSelected
      ? (isSanctionedStart ? 2 : 1) + (hwAltActive && hwAlt?.psyRatingBonus ? hwAlt.psyRatingBonus : 0)
      : 4;
    const effectivePsychicPotential = isPsykerSelected ? Math.max(minStartingPotential, psychicPotential) : 4;
    const burnedFateForPr5 = isPsykerSelected && effectivePsychicPotential === 5 && !(isMigrationMode && fateManual.trim() !== '');
    const finalFate = Math.max(
      0,
      (fateManual ? parseInt(fateManual) : (rolledFate ?? (parseInt(selHomeworld?.fate) || 0)))
        + (burnedFateForDivination && !isMigrationMode ? -1 : 0)
        + (burnedFateForPointBuy && !isMigrationMode ? -1 : 0)
        + (burnedFateForPr5 ? -1 : 0)
        + (isMigrationMode && fateManual.trim() !== '' ? 0 : (parsedDiv?.fate || 0))
    );
    const finalWounds = (woundsManual ? parseInt(woundsManual) : (rolledWounds ?? 10))
      + (isMigrationMode && woundsManual.trim() !== '' ? 0 : (parsedDiv?.wounds || 0));
    const finalInsanity = (insanityManual ? parseInt(insanityManual) : (rolledInsanity ?? 0))
      + (isMigrationMode && insanityManual.trim() !== '' ? 0 : (parsedDiv?.insanity || 0));
    
    // Calculate Corruption
    let baseCorruption = 0;
    if (selectedEliteAdvances.includes('Psyker') && !selBackground?.name?.includes('Telepathica')) {
      baseCorruption = rogueCorruptionManual ? parseInt(rogueCorruptionManual) : (rolledRogueCorruption ?? 0);
    }
    const finalCorruption = baseCorruption + (parsedDiv?.corruption || 0);
    
    // Helper: add N ranks to a skill, stacking up to maxRank (Rank 1=Trained, Rank 2=+10, Rank 3=+20)
    const addSkillRanks = (skillName: string, ranksToAdd: number, maxRank = 3) => {
      const resolved = resolveSkill(skillName);
      const existing = skillSet.get(resolved.name) as any;
      let currentRank = 0;
      if (existing) {
        if (existing.plus_20) currentRank = 3;
        else if (existing.plus_10) currentRank = 2;
        else currentRank = 1;
      }
      const nextRank = Math.min(maxRank, currentRank + ranksToAdd);
      skillSet.set(resolved.name, {
        ...resolved,
        plus_10: nextRank >= 2,
        plus_20: nextRank >= 3,
      } as any);
    };

    // Gender skills (Sexual Dimorphism — skipped if Opt Out)
    if (gender === 'Male') {
      addSkillRanks('Athletics', 1, 2);
      if (genderChoice1) addSkillRanks(genderChoice1, 1, 2);
    } else if (gender === 'Female') {
      if (genderChoice1) addSkillRanks(genderChoice1, 1, 2);
      if (genderChoice2) addSkillRanks(genderChoice2, 1, 2);
    }

    // Standard Skills for all characters
    skillSet.set('Linguistics (Low Gothic)', resolveSkill('Linguistics (Low Gothic)'));

    // "The Regiment and You" (Reprobate-Class Operative Package)
    // Starting Skills: Athletics, Awareness (2 Ranks), Navigate (Surface), Stealth (max Experienced / Rank 3)
    addSkillRanks('Athletics', 1, 3);
    addSkillRanks('Awareness', 2, 3);
    addSkillRanks('Navigate (Surface)', 1, 3);
    addSkillRanks('Stealth', 1, 3);

    // Starting Talents: Beast of Burden or Resistance (Exhaustion), Combat Formation, Takedown, Weapon Training (Solid Projectile, Low-Tech)
    const regimentTalents = [
      regimentTalentChoice,
      'Combat Formation',
      'Takedown',
      'Weapon Training (Solid Projectile)',
      'Weapon Training (Low-Tech)',
    ];
    for (const t of regimentTalents) {
      if (!talentList.find(x => x.name.toLowerCase() === t.toLowerCase())) {
        talentList.push({ name: t, specialisation: null, tier: 1 });
      }
    }

    // Apply any player-requested Starting Weapon Training swaps (GM approval)
    const appliedWtSwaps: { from: string; to: string }[] = [];
    for (let i = 0; i < talentList.length; i++) {
      const origName = talentList[i].name;
      const swapTo = wtSwaps[origName];
      if (swapTo && swapTo !== origName) {
        const newName = `Weapon Training (${swapTo})`;
        talentList[i] = { ...talentList[i], name: newName };
        appliedWtSwaps.push({ from: origName, to: newName });
      }
    }

    // Starting Aptitude: Fieldcraft (assoc: Perception) or Finesse (assoc: Agility, Ballistic Skill).
    // Only awards +400 XP if the character already possesses Fieldcraft, Finesse, AND all associated Characteristic Aptitudes.
    let finalTotalXp = 1000 + (keptRolledStats ? 400 : 0) + aptResolution.eaXpBonus;
    const regOutcome = resolveRegimentAptitude(aptitudes, regimentAptChoice, regimentAssocAptChoice, aptResolution.forbidden);
    if (regOutcome.grantedAptitude && !aptResolution.forbidden.has(regOutcome.grantedAptitude.toLowerCase())) {
      if (!aptitudes.includes(regOutcome.grantedAptitude)) aptitudes.push(regOutcome.grantedAptitude);
    } else if (regOutcome.xpBonus > 0) {
      finalTotalXp += regOutcome.xpBonus;
    }
    
    // Characteristic Modifiers: +3 WS, +3 BS, +5 S, +3 AG, +3 INT
    // Skipped in Migration Mode since Roll20 stats already include Regiment bonuses
    const finalStats = { ...charStats };
    if (!isMigrationMode) {
      finalStats.WS = (finalStats.WS || 0) + 3;
      finalStats.BS = (finalStats.BS || 0) + 3;
      finalStats.S = (finalStats.S || 0) + 5;
      finalStats.AG = (finalStats.AG || 0) + 3;
      finalStats.INT = (finalStats.INT || 0) + 3;
    }
    
    // Apply Divination Stats & Skills/Talents (stat mods skipped in Migration Mode since Roll20 stats already include them)
    if (parsedDiv) {
      if (!isMigrationMode) {
        for (const [abbrev, mod] of Object.entries(parsedDiv.statMods)) {
          if (finalStats[abbrev] !== undefined) finalStats[abbrev] += mod;
        }
      }
      for (const s of parsedDiv.skills) skillSet.set(s, resolveSkill(s));
      for (const t of parsedDiv.talents) {
        if (!talentList.find(x => x.name.toLowerCase() === t.toLowerCase())) {
          talentList.push({ name: t, specialisation: null, tier: 1 });
        }
      }
      for (const choice of parsedDiv.choices) {
        const selectedIdx = divinationChoicesState[choice.id] || 0;
        const opt = choice.options[selectedIdx];
        if (opt) {
          if (opt.statMods && !isMigrationMode) {
            for (const [abbrev, mod] of Object.entries(opt.statMods)) {
              if (finalStats[abbrev] !== undefined) finalStats[abbrev] += mod;
            }
          }
          if (opt.skills) {
             for (const s of opt.skills) skillSet.set(s, resolveSkill(s));
          }
          if (opt.talents) {
             for (const t of opt.talents) {
               if (!talentList.find(x => x.name.toLowerCase() === t.toLowerCase())) {
                 talentList.push({ name: t, specialisation: null, tier: 1 });
               }
             }
          }
        }
      }
    }

    
    // Apply Gene-Enhanced Characteristic score modifiers (skipped in Migration Mode)
    // Per "Enhanced for a Purpose": only WS, BS, S, T, WP receive +5/-5 (Split) or +10/-10 (Doubled) to Characteristic score
    if (isGeneEnhanced && !isMigrationMode) {
      const isDoubled = geUnnatural1 === geUnnatural2;
      const scoreDelta = isDoubled ? 10 : 5;
      if (isDoubled) {
        if (GE_SCORE_BONUS_CHARS.has(geUnnatural1)) {
          finalStats[geUnnatural1] = (finalStats[geUnnatural1] || 0) + scoreDelta;
        }
      } else {
        if (GE_SCORE_BONUS_CHARS.has(geUnnatural1)) {
          finalStats[geUnnatural1] = (finalStats[geUnnatural1] || 0) + scoreDelta;
        }
        if (GE_SCORE_BONUS_CHARS.has(geUnnatural2)) {
          finalStats[geUnnatural2] = (finalStats[geUnnatural2] || 0) + scoreDelta;
        }
      }
      if (gePenaltyChar && GE_SCORE_BONUS_CHARS.has(gePenaltyChar)) {
        finalStats[gePenaltyChar] = (finalStats[gePenaltyChar] || 0) - scoreDelta;
      }
    }
    
    let adjustedWounds = finalWounds;
    if (gender === 'Female') {
      if (!isMigrationMode) {
        finalStats.FEL += 5;
        finalStats.S = (finalStats.S || 0) - 5;
      }
      if (!(isMigrationMode && woundsManual.trim() !== '')) {
        adjustedWounds -= 1;
      }
    }

    // Apply Elite Advance effects + Inquisitorial Task Force G-1289 Special Rules
    const charTraits: { name: string; description: string; type?: string; source?: string }[] = REGIMENT_SPECIAL_RULES.map(r => ({
      ...r,
      type: 'ability',
      source: 'Inquisitorial Task Force G-1289',
    }));
    let finalPsyRating: number | null = null;
    let finalInfluence = finalStats.INF || 0;

    for (const eaName of selectedEliteAdvances) {
      const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
      if (!ea) continue;

      // Deduct XP cost (Mystic gets free Psyker)
      const isMysticFreePsyker = eaName === 'Psyker' && selRole?.name === 'Mystic';
      if (!isMysticFreePsyker) {
        finalTotalXp -= ea.cost;
      }

      // Apply stat mods (skipped in Migration Mode since Roll20 stats already include them)
      if (ea.statMods && !isMigrationMode) {
        for (const [abbrev, mod] of Object.entries(ea.statMods)) {
          if (mod && typeof mod === 'number') {
            finalStats[abbrev] = (finalStats[abbrev] || 0) + mod;
          }
        }
      }

      // Apply wounds mod (skipped in Migration Mode if manual Wounds were entered)
      if (ea.woundsMod && !(isMigrationMode && woundsManual.trim() !== '')) adjustedWounds += ea.woundsMod;

      // Apply influence mod (skipped in Migration Mode since Roll20 INF already includes it)
      if (ea.inflMod && !isMigrationMode) finalInfluence += ea.inflMod;

      // Note: Elite Advance aptitudes (Ogryn, Ratling, Felinid, Psyker, etc.) are already resolved via getAptitudes()

      // Parse and add skills
      if (ea.skills) {
        const parsedEaSkills = parseChoiceString(ea.skills);
        for (const s of parsedEaSkills.auto) {
          const resolved = resolveSkill(s);
          skillSet.set(resolved.name, resolved);
        }
        const choices = eaSkillChoices[eaName] || {};
        for (let i = 0; i < parsedEaSkills.choices.length; i++) {
          if (choices[i]) {
            const resolved = resolveSkill(choices[i]);
            skillSet.set(resolved.name, resolved);
          }
        }
      }

      // Parse and add talents
      if (ea.talents) {
        const parsedEaTalents = parseChoiceString(ea.talents);
        for (const t of parsedEaTalents.auto) {
          if (!talentList.find(x => x.name.toLowerCase() === t.toLowerCase())) {
            talentList.push({ name: t, specialisation: null, tier: 1 });
          }
        }
        const choices = eaTalentChoices[eaName] || {};
        for (let i = 0; i < parsedEaTalents.choices.length; i++) {
          const picked = choices[i];
          if (!picked) continue;
          // Expand bundled multi-spec choices like "Heightened Senses (Sight, Smell, Taste)" into all 3 individual talents
          const bundleMatch = picked.match(/^(.+?)\s*\((.+)\)\s*$/);
          const expandedNames = bundleMatch && bundleMatch[2].includes(',') && !/\bor\b/i.test(bundleMatch[2])
            ? bundleMatch[2].split(',').map((s: string) => `${bundleMatch[1].trim()} (${s.trim()})`).filter(Boolean)
            : [picked];
          for (const tName of expandedNames) {
            if (!talentList.find(x => x.name.toLowerCase() === tName.toLowerCase())) {
              talentList.push({ name: tName, specialisation: null, tier: 1 });
            }
          }
        }
      }

      // Parse and add traits
      if (ea.traits) {
        const traitNames = ea.traits.split(',').map((s: string) => s.trim()).filter(Boolean);
        for (const tName of traitNames) {
          const baseName = tName.replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
          const traitDef = traitsData.find((t: any) => {
            const dn = t.name.toLowerCase();
            return dn === tName.toLowerCase() || dn.replace(/\s*\([^)]*\)$/, '').trim() === baseName;
          });
          charTraits.push({
            name: tName,
            description: traitDef?.description || '',
            source: `Elite Advance: ${eaName}`,
          } as any);
        }
      }

      // Handle Psyker elite advance specifically
      if (eaName === 'Psyker') {
        // Sanctioned trait only with Adeptus Astra Telepathica background
        const isSanctioned = selBackground?.name?.includes('Telepathica');
        if (isSanctioned) {
          finalPsyRating = (finalPsyRating || 0) + 2; // +1 from Psyker, +1 from Sanctioned
          const sanctionedTrait = traitsData.find((t: any) => t.name === 'Sanctioned');
          charTraits.push({ name: 'Sanctioned', description: sanctionedTrait?.description || 'Grants +1 PR (already factored in).' });
          const soulboundTrait = traitsData.find((t: any) => t.name === 'Soul Bound');
          charTraits.push({ name: 'Soul Bound', description: soulboundTrait?.description || 'Bound to the Emperor of Mankind.' });
        } else {
          finalPsyRating = (finalPsyRating || 0) + 1; // Rogue psykers get PR +1
          const rogueCor = rogueCorruptionManual ? parseInt(rogueCorruptionManual) : (rolledRogueCorruption ?? 0);
          charTraits.push({ name: 'Rogue Psyker', description: `Not sanctioned. Began with an additional ${rogueCor} Corruption points as their mind abruptly opened to the Warp.` });
        }
      }
    }

    // Apply homeworld elite advance alternative psy rating bonus (e.g., Black Ship + Psyker → PR +1)
    if (hwAltActive && hwAlt.psyRatingBonus) {
      finalPsyRating = (finalPsyRating || 0) + hwAlt.psyRatingBonus;
    }

    // Add abilities from Homeworld, Background, and Role specials
    if (selHomeworld?.special) {
      const parts = selHomeworld.special.split(':');
      const abilityName = parts[0]?.trim() || 'Homeworld Ability';
      const abilityDesc = parts.slice(1).join(':').trim() || selHomeworld.special;
      const hwLabel = selHomeworld.variant === '-' ? selHomeworld.name : `${selHomeworld.name} — ${selHomeworld.variant}`;
      charTraits.push({
        name: abilityName,
        description: abilityDesc,
        type: 'ability',
        source: `Homeworld: ${hwLabel}`,
      } as any);
    }
    if (selBackground?.special) {
      const parts = selBackground.special.split(':');
      const abilityName = parts[0]?.trim() || 'Background Ability';
      const abilityDesc = parts.slice(1).join(':').trim() || selBackground.special;
      charTraits.push({
        name: abilityName,
        description: abilityDesc,
        type: 'ability',
        source: `Background: ${selBackground.name}`,
      } as any);
    }
    if (selRole?.ability) {
      const abilityName = selRole.ability.split(':')[0]?.trim() || 'Role Ability';
      charTraits.push({
        name: abilityName,
        description: selRole.ability,
        type: 'ability',
        source: `Role: ${selRole.name}`,
      } as any);
    }

    // Homeworld-granted Not Quite Human (Catachan, Krieg, Necromunda, Voidborn, Black Ship [!hwAltActive], Darkholder, Half-born)
    if (selHomeworld?.special && !(selHomeworld.variant === 'Black Ship' && hwAltActive)) {
      const hwNqhMatch = selHomeworld.special.match(/not\s+quite\s+human\s*\(\+?(\d+)\)/i);
      if (hwNqhMatch) {
        const hwNqhRank = Math.max(1, parseInt(hwNqhMatch[1], 10));
        const hwLabel = selHomeworld.variant === '-' ? selHomeworld.name : `${selHomeworld.name} — ${selHomeworld.variant}`;
        charTraits.push({
          name: `Not Quite Human (${hwNqhRank})`,
          description: '',
          source: `Homeworld: ${hwLabel}`,
        } as any);
      }
    }

    // Add Gene-Enhanced traits (Unnatural Characteristic, Not Quite Human (1)/(2), and Enhanced for a Purpose)
    if (isGeneEnhanced) {
      const penName = CHAR_FULL_NAMES[gePenaltyChar] || gePenaltyChar;
      if (geUnnatural1 === geUnnatural2) {
        const charName = CHAR_FULL_NAMES[geUnnatural1] || geUnnatural1;
        const scoreBonusNote = GE_SCORE_BONUS_CHARS.has(geUnnatural1) ? ` (+10 ${charName} score)` : '';
        const scorePenNote = GE_SCORE_BONUS_CHARS.has(gePenaltyChar) ? ` (−10 ${penName} score)` : '';
        charTraits.push({
          name: `Unnatural ${charName} (2)`,
          description: `Automatically gained from Gene-Enhanced background. Increases ${charName} Bonus by +2.`,
          source: 'Background: Gene-Enhanced',
        } as any);
        charTraits.push({
          name: 'Not Quite Human (2)',
          description: '',
          source: 'Background: Gene-Enhanced (Doubled)',
        } as any);
        charTraits.push({
          name: 'Enhanced for a Purpose',
          type: 'ability',
          description: `+20 to all ${charName} Skill tests${scoreBonusNote}; –20 to all ${penName} Skill tests${scorePenNote}. Whenever gaining a disorder, also gains Delusion (I. Am. Superior.).`,
          source: 'Background: Gene-Enhanced',
        } as any);
      } else {
        const charName1 = CHAR_FULL_NAMES[geUnnatural1] || geUnnatural1;
        const charName2 = CHAR_FULL_NAMES[geUnnatural2] || geUnnatural2;
        const bonusScoreChars = [geUnnatural1, geUnnatural2].filter(c => GE_SCORE_BONUS_CHARS.has(c)).map(c => CHAR_FULL_NAMES[c]);
        const scoreBonusNote = bonusScoreChars.length > 0 ? ` (+5 ${bonusScoreChars.join(' & ')} score)` : '';
        const scorePenNote = GE_SCORE_BONUS_CHARS.has(gePenaltyChar) ? ` (−5 ${penName} score)` : '';
        charTraits.push({
          name: `Unnatural ${charName1} (1)`,
          description: `Automatically gained from Gene-Enhanced background. Increases ${charName1} Bonus by +1.`,
          source: 'Background: Gene-Enhanced',
        } as any);
        charTraits.push({
          name: `Unnatural ${charName2} (1)`,
          description: `Automatically gained from Gene-Enhanced background. Increases ${charName2} Bonus by +1.`,
          source: 'Background: Gene-Enhanced',
        } as any);
        charTraits.push({
          name: 'Not Quite Human (1)',
          description: '',
          source: 'Background: Gene-Enhanced',
        } as any);
        charTraits.push({
          name: 'Enhanced for a Purpose',
          type: 'ability',
          description: `+10 to all ${charName1} and ${charName2} Skill tests${scoreBonusNote}; –10 to all ${penName} Skill tests${scorePenNote}. Whenever gaining a disorder, also gains Delusion (I. Am. Superior.).`,
          source: 'Background: Gene-Enhanced',
        } as any);
      }
    }

    // Divination trait (and any Not Quite Human granted by Divination, e.g. 49–52 "Dark dreams lie upon the heart.")
    if (divinationRolled) {
      charTraits.push({
        name: `Divination: ${divinationRolled.prophecy}`,
        description: divinationRolled.effect,
        type: 'divination',
        source: 'Divination',
      } as any);
      const divNqhMatch = divinationRolled.effect?.match(/not\s+quite\s+human\s*\(\+?(\d+)\)/i);
      if (divNqhMatch) {
        const divNqhRank = Math.max(1, parseInt(divNqhMatch[1], 10));
        charTraits.push({
          name: `Not Quite Human (${divNqhRank})`,
          description: '',
          source: 'Divination',
        } as any);
      }
    }

    // Add background-granted traits & features (do NOT comma-split prose "Name: Description" entries like Tested on Terra!)
    if (!isGeneEnhanced && selBackground?.traits && selBackground.traits.trim()) {
      const rawBgTraits = selBackground.traits.trim();
      if (rawBgTraits.includes(':')) {
        // Named background feature (e.g., "Tested on Terra: If the character takes the Psyker elite advance..., he also gains the Sanctioned trait.")
        const colonIdx = rawBgTraits.indexOf(':');
        const featName = rawBgTraits.slice(0, colonIdx).trim();
        const featDesc = rawBgTraits.slice(colonIdx + 1).trim();
        charTraits.push({
          name: featName,
          description: featDesc || rawBgTraits,
          type: 'ability',
          source: `Background: ${selBackground.name}`,
        } as any);
      } else {
        const bgTraitNames = rawBgTraits.split(',').map((s: string) => s.trim()).filter(Boolean);
        for (const rawTName of bgTraitNames) {
          // Handle "A or B" trait choices (e.g., Mutant: "Abhor the Mutant or Not Quite Human (1)")
          const tName = (/\s+or\s+/i.test(rawTName) && bgTraitChoice) ? bgTraitChoice : rawTName;
          const isNqh = /^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i.test(tName);
          // Never deduplicate Not Quite Human — every source must contribute to the stacked total!
          if (isNqh || !charTraits.find((ct: any) => ct.name.toLowerCase() === tName.toLowerCase() && ct.type !== 'ability')) {
            const baseName = tName.replace(/\s*\([^)]*\)$/, '').trim().toLowerCase();
            const traitDef = traitsData.find((t: any) => {
              const dn = t.name.toLowerCase();
              return dn === tName.toLowerCase() || dn.replace(/\s*\([^)]*\)$/, '').trim() === baseName;
            });
            charTraits.push({
              name: tName,
              description: traitDef?.description || '',
              source: `Background: ${selBackground.name}`,
            } as any);
          }
        }
      }
    }

    // Normalize & stack all Not Quite Human entries from every source into a single "Not Quite Human (N)" trait
    {
      const NQH_VERBATIM_DESC =
        'The character suffers a –10 penalty to all Fellowship-based tests when dealing with humans, imposes the same penalty on humans who interact with him, and increases the Difficulty of all Scrutiny tests made by humans against him by one level. These penalties may be reduced or removed when dealing with individuals or groups who have become familiar with or who trust him, for whatever reason (at GM discretion). Note as Not Quite Human increases, the character becomes progressively more difficult for baseline humans to intuitively understand and relate to, even when outwardly composed.';
      let nqhCount = 0;
      let nqhDesc = '';
      const nqhSources: string[] = [];
      const otherTraits: typeof charTraits = [];
      for (const ct of charTraits) {
        const m = ct.name.trim().match(/^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i);
        if (m) {
          const rank = m[1] ? Math.max(1, parseInt(m[1], 10)) : 1;
          nqhCount += rank;
          const src = (ct as any).source ? String((ct as any).source).trim() : '';
          if (src) {
            const tagged = rank > 1 ? `${src} (+${rank})` : `${src} (+1)`;
            if (!nqhSources.includes(tagged)) nqhSources.push(tagged);
          }
          if (ct.description && ct.description.trim().length > nqhDesc.length) {
            nqhDesc = ct.description.trim();
          }
        } else {
          otherTraits.push(ct);
        }
      }
      if (nqhCount > 0) {
        const nqhDef = traitsData.find((t: any) => /^not\s+quite\s+human/i.test(t.name));
        otherTraits.unshift({
          name: `Not Quite Human (${nqhCount})`,
          description: nqhDef?.description || nqhDesc || NQH_VERBATIM_DESC,
          ...(nqhSources.length > 0 ? { source: nqhSources.join(', ') } : {}),
        } as any);
      }
      charTraits.length = 0;
      charTraits.push(...otherTraits);
    }

    const dedupApts = Array.from(new Set(aptitudes));
    
    const enrichedTalents = talentList.map(t => {
      const dbTalent = talentsData.find((db: any) => db.name.toLowerCase() === t.name.toLowerCase());
      if (dbTalent) {
        return { ...t, description: dbTalent.description, tier: dbTalent.tier };
      }
      return t;
    });

    // Build Kit Equipment
    const isOgryn = selectedEliteAdvances.includes('Ogryn');
    const isPsyker = selectedEliteAdvances.includes('Psyker');
    const kitWeapons: any[] = [];
    const kitArmor: any[] = [];
    const kitInventory: any[] = [];

    // Helper: create 4 full magazines (1 loaded in weapon + 3 spare in pouch) for Reprobate Kit ranged weapons
    const buildKitMagazines = (weapon: { name: string; family?: string | null; weapon_class?: string | null; magazine?: number | null }) => {
      const cap = Number(weapon.magazine || 0);
      if (!Number.isFinite(cap) || cap <= 0) return [];
      const magW = getDefaultMagWeight({
        name: weapon.name,
        family: weapon.family || null,
        weapon_class: weapon.weapon_class || null,
      });
      return [
        createMagazine(cap, 'Standard', cap, true, magW),
        createMagazine(cap, 'Standard', cap, false, magW),
        createMagazine(cap, 'Standard', cap, false, magW),
        createMagazine(cap, 'Standard', cap, false, magW),
      ];
    };

    const includeKitItem = (name: string) => !isMigrationMode || kitSelectedItems[name] !== false;

    // Ranged weapon
    if (!isMigrationMode || kitIncludeRanged) {
      if (isOgryn) {
        // Ogryn gets Ripper Gun
        const ripperTemplate = weaponTemplates.find((w: any) => w.name === 'Melee Attached Ripper Gun');
        const ripperMag = ripperTemplate?.magazine || null;
        const ripperMags = buildKitMagazines({
          name: 'Melee Attached Ripper Gun',
          family: ripperTemplate?.family || null,
          weapon_class: ripperTemplate?.weapon_class || null,
          magazine: ripperMag,
        });
        kitWeapons.push({
          name: 'Melee Attached Ripper Gun',
          display_name: 'Melee Attached Ripper Gun',
          category: ripperTemplate?.category || 'Ranged',
          family: ripperTemplate?.family || null,
          weapon_class: ripperTemplate?.weapon_class || null,
          range: ripperTemplate?.range || null,
          rof: ripperTemplate?.rof || null,
          damage: ripperTemplate?.damage || null,
          type: ripperTemplate?.type || null,
          pen: ripperTemplate?.pen || 0,
          magazine: ripperMag,
          current_ammo: ripperMag || null,
          magazines: ripperMags,
          qualities: ripperTemplate?.qualities || [],
          weight: ripperTemplate?.weight || null,
          mods: [],
          ammo: [],
          is_equipped: false,
          quality: 'Common',
        });
      } else if (kitRangedChoice) {
        const rangedTemplate = weaponTemplates.find((w: any) => w.name === kitRangedChoice);
        const quality = kitRangedChoice === 'Heavy Stubber' ? 'Poor' : 'Common';
        const rangedMag = rangedTemplate?.magazine || null;
        const rangedMags = buildKitMagazines({
          name: kitRangedChoice,
          family: rangedTemplate?.family || null,
          weapon_class: rangedTemplate?.weapon_class || null,
          magazine: rangedMag,
        });
        kitWeapons.push({
          name: kitRangedChoice,
          display_name: kitRangedChoice,
          category: 'Ranged',
          family: rangedTemplate?.family || null,
          weapon_class: rangedTemplate?.weapon_class || null,
          range: rangedTemplate?.range || null,
          rof: rangedTemplate?.rof || null,
          damage: rangedTemplate?.damage || null,
          type: rangedTemplate?.type || null,
          pen: rangedTemplate?.pen || 0,
          magazine: rangedMag,
          current_ammo: rangedMag || null,
          magazines: rangedMags,
          qualities: rangedTemplate?.qualities || [],
          weight: rangedTemplate?.weight || null,
          mods: [{ name: 'Red Dot Laser Sight' }, { name: 'Silencer' }],
          ammo: [],
          is_equipped: false,
          quality,
        });
      }
    }

    // Melee weapon
    if ((!isMigrationMode || kitIncludeMelee) && kitMeleeChoice) {
      const isMonoKnife = kitMeleeChoice === 'Knife (Mono)';
      const meleeName = isMonoKnife ? 'Knife' : kitMeleeChoice;
      const meleeTemplate = weaponTemplates.find((w: any) => w.name === meleeName && w.category === 'Melee');
      kitWeapons.push({
        name: meleeName,
        display_name: meleeName,
        category: 'Melee',
        family: meleeTemplate?.family || 'Low-Tech',
        weapon_class: meleeTemplate?.weapon_class || null,
        range: meleeTemplate?.range || null,
        rof: meleeTemplate?.rof || null,
        damage: meleeTemplate?.damage || null,
        type: meleeTemplate?.type || null,
        pen: meleeTemplate?.pen || 0,
        magazine: meleeTemplate?.magazine || null,
        qualities: meleeTemplate?.qualities || [],
        weight: meleeTemplate?.weight || null,
        mods: isMonoKnife ? [{ name: 'Mono' }] : [],
        ammo: [],
        is_equipped: false,
        quality: 'Common',
      });
    }

    // Grenades (non-Ogryn only — Reprobate Kit grants x2 as 1 stackable ordnance entry)
    if ((!isMigrationMode || kitIncludeGrenades) && !isOgryn && kitGrenadeChoice) {
      const grenadeName = kitGrenadeChoice === 'Frag' ? 'Frag Grenade' : 'Stun Grenade';
      const grenadeTemplate = weaponTemplates.find((w: any) => w.name === grenadeName);
      kitWeapons.push({
        name: grenadeName,
        display_name: grenadeName,
        category: 'Ranged',
        family: grenadeTemplate?.family || null,
        weapon_class: grenadeTemplate?.weapon_class || 'Thrown',
        range: grenadeTemplate?.range || null,
        rof: grenadeTemplate?.rof || null,
        damage: grenadeTemplate?.damage || null,
        type: grenadeTemplate?.type || null,
        pen: grenadeTemplate?.pen || 0,
        magazine: null,
        current_ammo: 2,
        magazines: [],
        qualities: grenadeTemplate?.qualities || [],
        weight: grenadeTemplate?.weight || null,
        mods: [],
        ammo: [],
        is_equipped: false,
        quality: 'Common',
      });
    }

    // Armor — Flak Helmet + Flak Vest
    const helmetTemplate = armorTemplates.find((a: any) => a.name === 'Flak Helmet');
    const vestTemplate = armorTemplates.find((a: any) => a.name === 'Flak Vest');
    if (includeKitItem('Flak Helmet')) {
      kitArmor.push({
        name: 'Flak Helmet',
        location: 'Unequipped',
        ap: helmetTemplate?.ap || 2,
        quality: 'Common',
        mods: [],
      });
    }
    if (includeKitItem('Flak Vest')) {
      kitArmor.push({
        name: 'Flak Vest',
        location: 'Unequipped',
        ap: vestTemplate?.ap || 3,
        quality: 'Common',
        mods: [],
      });
    }

    // Inventory items — auto-granted Reprobate gear
    const autoItems: { name: string; category: string; quantity: number; quality: string; description?: string }[] = [
      { name: 'Cognomen Barcode', category: 'Other', quantity: 1, quality: 'Common', description: 'Micro-embedded underneath right wrist' },
      { name: 'Backpack', category: 'Tool', quantity: 1, quality: 'Common' },
      { name: 'Field Suture', category: 'Tool', quantity: 1, quality: 'Common' },
      { name: 'Filtration Plugs', category: 'Tool', quantity: 1, quality: 'Poor' },
      { name: 'Injector with Stimm', category: 'Tool', quantity: 1, quality: 'Common' },
      { name: 'Photo-visor', category: 'Tool', quantity: 1, quality: 'Common' },
      { name: 'G-1289 Shock Collar', category: 'Tool', quantity: 1, quality: 'Common' },
      { name: 'G-1289 Field Uniform', category: 'Other', quantity: 1, quality: 'Common' },
      { name: 'Micro-bead', category: 'Tool', quantity: 1, quality: 'Poor' },
      { name: "Prisoners' Jumpsuit", category: 'Tool', quantity: 1, quality: 'Poor', description: 'Color-coated for crime' },
      { name: 'Ration Packs', category: 'Consumable', quantity: 3, quality: 'Common' },
      { name: 'Stablight', category: 'Tool', quantity: 1, quality: 'Common' },
    ];

    // Non-Ogryn only items
    if (!isOgryn) {
      autoItems.push({ name: 'G-1289 Munitorum Manual', category: 'Other', quantity: 1, quality: 'Common' });
      autoItems.push({ name: "G-1289 Operative's Uplifting Primer", category: 'Other', quantity: 1, quality: 'Common' });
    }

    // Psyker only
    if (isPsyker) {
      autoItems.push({ name: 'Psy Focus', category: 'Tool', quantity: 1, quality: 'Common' });
    }

    for (const item of autoItems) {
      if (!includeKitItem(item.name)) continue;
      kitInventory.push({
        name: item.name,
        description: item.description || null,
        category: item.category,
        quantity: item.quantity,
        weight: null,
        quality: item.quality,
      });
    }

    // Build GM/Admin Chargen Audit Log
    const submittedBase: Record<string, number> = {};
    const manualOverrides: { abbrev: string; expected: number; entered: number }[] = [];
    for (const a of CHAR_ABBREVS) {
      const entered = charStats[a] || 0;
      submittedBase[a] = entered;
      if (rollerAppliedStats) {
        const expected = rollerAppliedStats[a] || 0;
        if (entered !== expected) {
          manualOverrides.push({ abbrev: a, expected, entered });
        }
      }
    }

    const rolledBlocksDisplay = (initialRolledBlocks.length > 0 ? initialRolledBlocks : statBlocks).map(b => {
      const out: Record<string, number> = {};
      for (const a of CHAR_ABBREVS) {
        out[a] = a === 'INF' ? (b[a] || 0) : (b[a] || 0) + 20;
      }
      return out;
    });

    const charMethod: 'kept' | 'swapped' | 'point_buy' | 'manual' = burnedFateForPointBuy
      ? 'point_buy'
      : !rollerAppliedStats
        ? 'manual'
        : keptRolledStats
          ? 'kept'
          : 'swapped';

    const fateMethod: 'rolled' | 'manual' | 'default' = fateManual.trim() !== ''
      ? 'manual'
      : rolledFate !== null
        ? 'rolled'
        : 'default';
    const woundsMethod: 'rolled' | 'manual' | 'default' = woundsManual.trim() !== ''
      ? 'manual'
      : rolledWounds !== null
        ? 'rolled'
        : 'default';
    const insanityMethod: 'rolled' | 'manual' | 'default' = insanityManual.trim() !== ''
      ? 'manual'
      : rolledInsanity !== null
        ? 'rolled'
        : 'default';
    const corruptionMethod: 'rolled' | 'manual' | 'default' = rogueCorruptionManual.trim() !== ''
      ? 'manual'
      : rolledRogueCorruption !== null
        ? 'rolled'
        : 'default';

    const hasManualEntry =
      charMethod === 'manual' ||
      manualOverrides.length > 0 ||
      fateMethod === 'manual' ||
      woundsMethod === 'manual' ||
      insanityMethod === 'manual' ||
      corruptionMethod === 'manual';

    const chargenLog = {
      createdAt: new Date().toISOString(),
      isMigration: isMigrationMode,
      ...(isMigrationMode ? {
        migrationKitSelection: {
          ranged: kitIncludeRanged,
          melee: kitIncludeMelee,
          grenades: !isOgryn && kitIncludeGrenades,
          armorCount: kitArmor.length,
          inventoryCount: kitInventory.length,
        },
      } : {}),
      homeworld: selHomeworld ? (selHomeworld.variant === '-' ? selHomeworld.name : `${selHomeworld.name} — ${selHomeworld.variant}`) : null,
      background: selBackground?.name || null,
      role: selRole?.name || null,
      characteristics: {
        method: charMethod,
        burnedFateForPointBuy,
        rolledBlocks: rolledBlocksDisplay,
        chosenBlockIndex,
        rannicksMercy: rannicksMercyLog,
        appliedFromRoller: rollerAppliedStats,
        submittedBase,
        manualOverrides,
      },
      weaponTrainingSwaps: appliedWtSwaps,
      resources: {
        fate: { method: fateMethod, rolled: rolledFate, entered: fateManual.trim() || null, final: finalFate },
        wounds: { method: woundsMethod, rolled: rolledWounds, entered: woundsManual.trim() || null, final: adjustedWounds },
        insanity: { method: insanityMethod, rolled: rolledInsanity, entered: insanityManual.trim() || null, final: finalInsanity },
        corruption: { method: corruptionMethod, rolled: rolledRogueCorruption, entered: rogueCorruptionManual.trim() || null, final: finalCorruption },
        ...(isPsykerSelected ? { psychicPotential: { value: effectivePsychicPotential, burnedFate: burnedFateForPr5 } } : {}),
      },
      hasManualEntry,
    };

    const resolvedFinalXp =
      isMigrationMode && migrationTotalXp.trim() !== '' && Number.isFinite(parseInt(migrationTotalXp, 10))
        ? Math.max(0, parseInt(migrationTotalXp, 10))
        : finalTotalXp;

    onComplete({
      name: charName,
      characteristics: finalStats,
      aptitudes: dedupApts,
      skills: Array.from(skillSet.values()),
      talents: enrichedTalents,
      total_xp: resolvedFinalXp,
      fate_points_max: finalFate,
      wounds: adjustedWounds,
      insanity_points: finalInsanity,
      corruption: finalCorruption,
      psy_rating: finalPsyRating,
      psychic_potential: effectivePsychicPotential,
      traits: charTraits,
      elite_advances: selectedEliteAdvances,
      influence: finalInfluence,
      weapons: kitWeapons,
      armor: kitArmor,
      inventory: kitInventory,
      chargen_log: chargenLog,
    });
  };

  // Compute parsed values (must be before any early returns to preserve hook order)
  // Check if the homeworld has an elite advance alternative that's currently active
  const hwAlt = selHomeworld?.eliteAdvanceAlternative;
  const hwAltActive = hwAlt && hwAltChosen;

  const hwSkillsStr = hwAltActive ? (hwAlt.skills || '') : (selHomeworld?.skills || '');
  const hwTalentsStr = hwAltActive ? (hwAlt.talents || '') : (selHomeworld?.talents || '');
  const hwMixedStr = hwAltActive ? '' : (selHomeworld?.mixedChoices || ''); // No mixed choices in alt mode

  const parsedHwSkills = selHomeworld ? parseChoiceString(hwSkillsStr) : { auto: [], choices: [] };
  const parsedHwTalents = selHomeworld ? parseChoiceString(hwTalentsStr) : { auto: [], choices: [] };
  const parsedHwMixed = selHomeworld ? parseChoiceString(hwMixedStr) : { auto: [], choices: [] };

  const parsedBgSkills = selBackground ? parseChoiceString(selBackground.skills) : { auto: [], choices: [] };
  const parsedBgTalents = selBackground ? parseChoiceString(selBackground.talents) : { auto: [], choices: [] };
  const parsedRoleTalent = selRole ? parseChoiceString(selRole.talent) : { auto: [], choices: [] };
  const roleTalentOptions = [...parsedRoleTalent.auto, ...parsedRoleTalent.choices.flat()];

  const expandedHwSkills = parsedHwSkills.auto;
  const expandedHwSkillChoices = parsedHwSkills.choices;
  const expandedHwTalents = parsedHwTalents.auto;
  const expandedHwTalentChoices = parsedHwTalents.choices;
  const expandedHwMixedChoices = parsedHwMixed.choices;

  const expandedBgTalents = parsedBgTalents.auto;
  const expandedBgSkills = parsedBgSkills.auto;
  const expandedBgTalentChoices = parsedBgTalents.choices;
  const expandedRoleTalentOptions = roleTalentOptions;

  // Step validation: ensure all choices are made before proceeding
  const allHwSkillChoicesMade = expandedHwSkillChoices.every((_: string[], i: number) => !!hwSkillChoices[i]);
  const allHwTalentChoicesMade = expandedHwTalentChoices.every((_: string[], i: number) => !!hwTalentChoices[i]);
  const allHwMixedChoicesMade = expandedHwMixedChoices.every((_: string[], i: number) => !!hwMixedChoices[i]);
  const step1Valid = !!selHomeworld && !!hwAptChoice && allHwSkillChoicesMade && allHwTalentChoicesMade && allHwMixedChoicesMade;

  const geAptitudeOptions = useMemo(() => {
    if (!isGeneEnhanced || !geUnnatural1 || !geUnnatural2) return [] as string[];
    const full1 = CHAR_FULL_NAMES[geUnnatural1];
    const full2 = CHAR_FULL_NAMES[geUnnatural2];
    if (geUnnatural1 === geUnnatural2) {
      const assoc = full1 ? PRIMARY_TO_SECONDARY[full1] : '';
      return [full1, assoc].filter(Boolean);
    }
    return [full1, full2].filter(Boolean);
  }, [isGeneEnhanced, geUnnatural1, geUnnatural2]);

  const bgTraitChoiceOptions = (!isGeneEnhanced && selBackground?.traits && !selBackground.traits.includes(':') && /\s+or\s+/i.test(selBackground.traits))
    ? selBackground.traits.split(/\s+or\s+/i).map((s: string) => s.trim()).filter(Boolean)
    : [];
  const allBgSkillChoicesMade = parsedBgSkills.choices.every((_: string[], i: number) => !!bgSkillChoices[i]);
  const allBgTalentChoicesMade = parsedBgTalents.choices.every((_: string[], i: number) => !!bgTalentChoices[i]);
  const bgTraitChoiceMade = bgTraitChoiceOptions.length === 0 || !!bgTraitChoice;
  const step2Valid = isGeneEnhanced
    ? (!!selBackground && !!geUnnatural1 && !!geUnnatural2 && !!gePenaltyChar
      && [0, 1, 2, 3].every(i => !!geSkillChoices[i])
      && !!geTalentChoices[0] && !!geTalentChoices[1]
      && !!bgAptChoice && geAptitudeOptions.includes(bgAptChoice))
    : (!!selBackground && !!bgAptChoice && allBgSkillChoicesMade && allBgTalentChoicesMade && bgTraitChoiceMade);

  const step3Valid = (() => {
    if (!selRole) return false;
    if (roleTalentOptions.length > 0 && !roleTalentChoice) return false;

    const priorApts: string[] = ['General'];
    if (selHomeworld && hwAptChoice) priorApts.push(hwAptChoice);
    if (selBackground && bgAptChoice) priorApts.push(bgAptChoice);
    
    const roleAptsRaw = selRole.aptitudes || [];
    for (let j = 0; j < roleAptsRaw.length; j++) {
      const slot = roleAptsRaw[j].replace(/,\s*$/, '').trim();
      if (!slot) continue;
      const options = slot.split(' or ').map((s: string) => s.trim());
      
      let chosen = options[0];
      if (options.length > 1) {
        if (!roleAptChoices[j]) return false; // Needs choice
        chosen = roleAptChoices[j];
      }
      
      const resolved = resolveAptitudeDuplicate(chosen, priorApts);
      if (resolved === null) {
        if (!roleAptManual[j]) return false; // Needs manual replacement
        priorApts.push(roleAptManual[j]);
      } else {
        priorApts.push(resolved);
      }
    }
    return true;
  })();

  // Step 4: all skill/talent choices for SELECTED elite advances
  const step4Valid = selectedEliteAdvances.every(eaName => {
    const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
    if (!ea) return true;
    
    let skillsStr = ea.skills;
    let talentsStr = ea.talents;
    if (hwAlt && hwAltChosen && eaName === hwAlt.advanceName) {
      skillsStr = hwAlt.skills;
      talentsStr = hwAlt.talents;
    }
    
    const parsedSkills = skillsStr ? parseChoiceString(skillsStr) : { auto: [], choices: [] };
    const parsedTalents = talentsStr ? parseChoiceString(talentsStr) : { auto: [], choices: [] };
    
    const skChoices = eaSkillChoices[eaName] || {};
    const tlChoices = eaTalentChoices[eaName] || {};
    const allSkills = parsedSkills.choices.every((_: string[], i: number) => !!skChoices[i]);
    const allTalents = parsedTalents.choices.every((_: string[], i: number) => !!tlChoices[i]);
    const aptOpts = getEaAptitudeOptions(ea);
    const aptOk = aptOpts.length <= 1 || Boolean(eaAptChoices[eaName]);
    return allSkills && allTalents && aptOk;
  });

  // Step 5: all stats entered + WP >= 40 if Psyker without Mystic/Psi-Hound + all resource rolls when not migrating
  const allStatsEntered = CHAR_ABBREVS.every(a =>
    a === 'INF'
      ? (charStats[a] !== undefined && charStats[a] >= 0)
      : (charStats[a] !== undefined && charStats[a] > 0)
  );
  const psykerWithoutMystic = selectedEliteAdvances.includes('Psyker') && selRole?.name !== 'Mystic' && selRole?.name !== 'Psi-Hound';
  const wpMeetsRequirement = !psykerWithoutMystic || (charStats['WP'] || 0) >= 40;
  const isRoguePsykerStep5 = selectedEliteAdvances.includes('Psyker') && !selBackground?.name?.includes('Telepathica');
  const resourcesRolled = isMigrationMode || (
    rolledFate !== null &&
    rolledWounds !== null &&
    rolledInsanity !== null &&
    (!isRoguePsykerStep5 || rolledRogueCorruption !== null)
  );
  const step5Valid = allStatsEntered && wpMeetsRequirement && resourcesRolled;

  // Step 7: Kit validation
  const isOgryn = selectedEliteAdvances.includes('Ogryn');
  const step7Valid = isMigrationMode
    ? ((!kitIncludeRanged || isOgryn || !!kitRangedChoice)
      && (!kitIncludeMelee || !!kitMeleeChoice)
      && (!kitIncludeGrenades || isOgryn || !!kitGrenadeChoice))
    : (isOgryn
      ? !!kitMeleeChoice
      : (!!kitRangedChoice && !!kitMeleeChoice && !!kitGrenadeChoice));


  const rollCharacteristics = () => {
    if (statBlocks.length > 0) {
      setShowRollModal(true);
      return;
    }

    const plusStats = [selHomeworld?.charPlus1, selHomeworld?.charPlus2].filter(Boolean);
    const minusStats = [selHomeworld?.charMinus].filter(Boolean);

    // Map the full names back to abbreviations for internal use
    const getAbbrev = (fullName: string | undefined) => {
      const match = Object.entries(CHAR_FULL).find(([_, v]) => v === fullName);
      return match ? match[0] : null;
    };
    const plusAbbrevs = plusStats.map(getAbbrev).filter(Boolean);
    const minusAbbrevs = minusStats.map(getAbbrev).filter(Boolean);

    const rollDice = (count: number, keep: number, keepHigh: boolean) => {
      const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * 10) + 1);
      rolls.sort((a, b) => a - b);
      let kept = [];
      if (keepHigh) kept = rolls.slice(-keep);
      else kept = rolls.slice(0, keep);
      return kept.reduce((a, b) => a + b, 0);
    };

    const generateBlock = () => {
      const block: Record<string, number> = {};
      CHAR_ABBREVS.forEach(abbrev => {
        if (plusAbbrevs.includes(abbrev)) block[abbrev] = rollDice(3, 2, true);
        else if (minusAbbrevs.includes(abbrev)) block[abbrev] = rollDice(3, 2, false);
        else block[abbrev] = rollDice(2, 2, true);
      });
      return block;
    };

    const generated = [generateBlock(), generateBlock()];
    setStatBlocks(generated);
    setInitialRolledBlocks(generated.map(b => ({ ...b })));
    setRollerAppliedStats(null);
    setChosenBlockIndex(null);
    setRannicksMercyUsed(false);
    setRannicksMercyMessage(null);
    setRannicksMercyLog(null);
    setRannicksMercyPending(null);
    setRollStep('choose');
    setShowRollModal(true);
  };

  const handleKeepRolls = () => {
    setKeptRolledStats(true);
    setBurnedFateForPointBuy(false);
    const block = statBlocks[chosenBlockIndex!];
    const newStats = { ...charStats };
    CHAR_ABBREVS.forEach(a => {
      newStats[a] = a === 'INF' ? block[a] : block[a] + 20;
    });
    setRollerAppliedStats({ ...newStats });
    setCharStats(newStats as any);
    setShowRollModal(false);
  };

  const handleStartSwap = () => {
    setKeptRolledStats(false);
    setSwapAssignments({ ...statBlocks[chosenBlockIndex!] });
    setSwapSource(null);
    setRollStep('swap');
  };

  const handleSwapClick = (abbrev: string) => {
    const plusStats = [selHomeworld?.charPlus1, selHomeworld?.charPlus2].filter(Boolean);
    const minusStats = [selHomeworld?.charMinus].filter(Boolean);
    
    const getAbbrev = (fullName: string | undefined) => {
      const match = Object.entries(CHAR_FULL).find(([_, v]) => v === fullName);
      return match ? match[0] : null;
    };
    const plusAbbrevs = plusStats.map(getAbbrev).filter(Boolean) as string[];
    const minusAbbrevs = minusStats.map(getAbbrev).filter(Boolean) as string[];

    if (minusAbbrevs.includes(abbrev)) return; // Cannot swap minus stat

    if (!swapSource) {
      setSwapSource(abbrev);
    } else {
      if (swapSource === abbrev) {
        setSwapSource(null);
        return;
      }
      
      const isSourcePlus = plusAbbrevs.includes(swapSource);
      const isTargetPlus = plusAbbrevs.includes(abbrev);
      
      if ((isSourcePlus && !isTargetPlus) || (!isSourcePlus && isTargetPlus)) {
        setSwapSource(null);
        return;
      }
      
      const newAssignments = { ...swapAssignments };
      const temp = newAssignments[swapSource];
      newAssignments[swapSource] = newAssignments[abbrev];
      newAssignments[abbrev] = temp;
      setSwapAssignments(newAssignments);
      setSwapSource(null);
    }
  };

  const handleConfirmSwap = () => {
    setBurnedFateForPointBuy(false);
    const newStats = { ...charStats };
    CHAR_ABBREVS.forEach(a => {
      newStats[a] = a === 'INF' ? swapAssignments[a] : swapAssignments[a] + 20;
    });
    setRollerAppliedStats({ ...newStats });
    setCharStats(newStats as any);
    setShowRollModal(false);
  };

  if (loading) return <div className="page" style={{ textAlign: 'center', padding: '60px 20px' }}><div className="skeleton skeleton--title" /></div>;

  const stepTitles = ['Name', 'Homeworld', 'Background', 'Role', 'Elite Advances', 'Characteristics', 'Divination', 'Kit', 'Review'];

  // Group homeworlds by base name
  const hwGroups: Record<string, any[]> = {};
  for (const hw of homeworlds) {
    const base = hw.name || 'Unknown';
    if (!hwGroups[base]) hwGroups[base] = [];
    hwGroups[base].push(hw);
  }

  return (
    <div className="page" style={{ maxWidth: 600, margin: '0 auto' }}>
      <datalist id="weapon-families">
        {weaponFamilies.map(f => <option key={f} value={f} />)}
      </datalist>
      
      {/* Progress */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 'var(--space-md)' }}>
        {stepTitles.map((t, i) => (
          <div key={t} style={{
            flex: 1, height: 4, borderRadius: 2,
            background: i <= step ? 'var(--theme-color, #8b5cf6)' : 'var(--border-color)',
            transition: 'background 0.3s'
          }} />
        ))}
      </div>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Step {step + 1} of {stepTitles.length}: {stepTitles[step]}
      </div>

      {/* Running selections summary */}
      {step > 0 && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 'var(--space-md)',
          padding: '8px 10px', borderRadius: 'var(--radius-md, 8px)',
          background: 'var(--bg-card, rgba(255,255,255,0.03))',
          border: '1px solid var(--border-color)',
          fontSize: '0.72rem', alignItems: 'center'
        }}>
          {charName && (
            <span style={{ cursor: 'pointer', opacity: step === 0 ? 1 : 0.85 }} onClick={() => setStep(0)}
              title="Click to edit">
              <strong>{charName}</strong>{gender ? ` (${gender.charAt(0)})` : ''}
            </span>
          )}
          {selHomeworld && (
            <>
              <span style={{ opacity: 0.3 }}>›</span>
              <span className="badge" style={{ fontSize: '0.68rem', padding: '1px 6px', cursor: 'pointer' }}
                onClick={() => setStep(1)} title="Click to edit homeworld">
                {selHomeworld.variant === '-' ? selHomeworld.name : `${selHomeworld.name} — ${selHomeworld.variant}`}
                {hwAltChosen && hwAlt ? ` ⚡` : ''}
              </span>
            </>
          )}
          {selBackground && step > 2 && (
            <>
              <span style={{ opacity: 0.3 }}>›</span>
              <span className="badge" style={{ fontSize: '0.68rem', padding: '1px 6px', cursor: 'pointer' }}
                onClick={() => setStep(2)} title="Click to edit background">
                {selBackground.name}
              </span>
            </>
          )}
          {selRole && step > 3 && (
            <>
              <span style={{ opacity: 0.3 }}>›</span>
              <span className="badge" style={{ fontSize: '0.68rem', padding: '1px 6px', cursor: 'pointer' }}
                onClick={() => setStep(3)} title="Click to edit role">
                {selRole.name}
              </span>
            </>
          )}
          {selectedEliteAdvances.length > 0 && step > 4 && (
            <>
              <span style={{ opacity: 0.3 }}>›</span>
              <span className="badge" style={{ fontSize: '0.68rem', padding: '1px 6px', cursor: 'pointer',
                background: 'rgba(139, 92, 246, 0.15)' }}
                onClick={() => setStep(4)} title="Click to edit elite advances">
                {selectedEliteAdvances.join(', ')}
              </span>
            </>
          )}
        </div>
      )}

      {/* Step 0: Name & Gender */}
      {step === 0 && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Character Info</h2>
          <div className="stat-edit-form__label">Name</div>
          <input className="input" placeholder="Enter character name" value={charName}
            onChange={e => setCharName(e.target.value)} autoFocus
            style={{ marginBottom: 'var(--space-md)' }} />
            
          <div className="stat-edit-form__label">Sexual Dimorphism (Optional)</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 'var(--space-md)' }}>
            <button className={`btn ${gender === 'Male' ? 'btn--primary' : ''}`} onClick={() => { setGender('Male'); setGenderChoice1(''); setGenderChoice2(''); }}>Male</button>
            <button className={`btn ${gender === 'Female' ? 'btn--primary' : ''}`} onClick={() => { setGender('Female'); setGenderChoice1(''); setGenderChoice2(''); }}>Female</button>
            <button className={`btn ${gender === 'Opt Out' ? 'btn--primary' : ''}`} onClick={() => { setGender('Opt Out'); setGenderChoice1(''); setGenderChoice2(''); }}>Opt Out (Generic)</button>
          </div>
          {gender === 'Opt Out' && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>
              Generic representation of humanity — no dimorphism skill or stat modifiers applied.
            </div>
          )}
          
          {gender === 'Male' && (
            <div style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Male bonuses: +Athletics. Choose 1:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {['Command', 'Intimidate', 'Logic'].map(opt => (
                  <button key={opt} className={`btn ${genderChoice1 === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }} onClick={() => setGenderChoice1(opt)}>{opt}</button>
                ))}
              </div>
            </div>
          )}
          {gender === 'Female' && (
            <div style={{ marginBottom: 'var(--space-md)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)' }}>
                Female bonuses: +5 FEL, -5 S, -1 Wounds.
              </div>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose 1:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 'var(--space-sm)' }}>
                {['Charm', 'Deceive'].map(opt => (
                  <button key={opt} className={`btn ${genderChoice1 === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }} onClick={() => setGenderChoice1(opt)}>{opt}</button>
                ))}
              </div>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose 1:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {['Inquiry', 'Scrutiny'].map(opt => (
                  <button key={opt} className={`btn ${genderChoice2 === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }} onClick={() => setGenderChoice2(opt)}>{opt}</button>
                ))}
              </div>
            </div>
          )}

          {/* Roll20 / Existing Character Migration Toggle */}
          <div
            style={{
              marginTop: 'var(--space-md)',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md, 8px)',
              border: `1px solid ${isMigrationMode ? 'rgba(56, 189, 248, 0.55)' : 'var(--border-color)'}`,
              background: isMigrationMode ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255,255,255,0.02)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: migrationModeLocked ? 'not-allowed' : 'pointer', opacity: migrationModeLocked ? 0.7 : 1 }}>
              <input
                type="checkbox"
                checked={isMigrationMode}
                disabled={migrationModeLocked}
                onChange={e => {
                  if (migrationModeLocked) return;
                  const next = e.target.checked;
                  setIsMigrationMode(next);
                  if (next) {
                    setBurnedFateForDivination(false);
                    setBurnedFateForPointBuy(false);
                  } else {
                    setKitIncludeRanged(true);
                    setKitIncludeMelee(true);
                    setKitIncludeGrenades(true);
                    setKitSelectedItems({});
                    setMigrationTotalXp('');
                    setFateManual('');
                    setWoundsManual('');
                    setInsanityManual('');
                    setRogueCorruptionManual('');
                    setCharStats(rollerAppliedStats ? { ...rollerAppliedStats } : {});
                  }
                }}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', color: isMigrationMode ? '#38bdf8' : 'var(--text-primary)' }}>
                  🔄 Migrating an Existing Character (e.g. from Roll20)
                  {migrationModeLocked && (
                    <span style={{ marginLeft: 8, fontSize: '0.7rem', fontWeight: 600, color: '#fbbf24' }}>
                      🔒 Locked (cancel &amp; restart to change)
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.4 }}>
                  Pick your existing Divination freely (no Fate Point burn), enter your current stats/Fate/XP directly (without auto-adding Regiment stat bonuses), and select which pieces of the Reprobate starter kit you still have. Flagged as Migrated for GM audit.
                </div>
              </div>
            </label>
          </div>
        </div>
      )}

      {/* Step 1: Homeworld */}
      {step === 1 && !selHomeworld && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Choose Homeworld</h2>
          {(() => {
            const res = computeAptitudeResolution();
            if (res.advisories.length === 0) return null;
            return (
              <div style={{
                marginBottom: 'var(--space-sm)',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                background: 'rgba(245, 158, 11, 0.1)',
                fontSize: '0.75rem',
                color: '#fcd34d',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}>
                {res.advisories.map((msg, idx) => (
                  <div key={idx}>⚠️ {msg}</div>
                ))}
              </div>
            );
          })()}
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {Object.entries(hwGroups).map(([base, variants]) => (
              <div key={base} style={{ marginBottom: 'var(--space-sm)' }}>
                <div className="skill-category">{base}</div>
                {variants.map((hw, i) => (
                  <div key={i} className="skill-row" style={{ cursor: 'pointer' }}
                onClick={() => {
                  setSelHomeworld(hw);
                  setHwAptChoice(hw.aptitude1);
                  setHwSkillChoices({});
                  setHwTalentChoices({});
                  setHwMixedChoices({});
                  if (fateRollDetails) {
                    const base = parseInt(String(hw.fate ?? ''), 10) || 0;
                    const threshold = parseInt(String(hw.blessing ?? '').replace(/\D/g, ''), 10) || 8;
                    const blessed = fateRollDetails.d10 >= threshold;
                    const total = base + (blessed ? 1 : 0);
                    setRolledFate(total);
                    setFateRollDetails({ d10: fateRollDetails.d10, threshold, blessed, base, total });
                  }
                  if (woundsRollDetails) {
                    const wStr = String(hw.wounds || '8+1d5').trim();
                    const match = wStr.match(/(\d+)\s*\+\s*1d(\d+)/i);
                    const base = match ? parseInt(match[1], 10) : (parseInt(wStr, 10) || 8);
                    const die = match ? parseInt(match[2], 10) : 5;
                    const clampedRoll = Math.min(woundsRollDetails.roll, die);
                    const total = base + clampedRoll;
                    setRolledWounds(total);
                    setWoundsRollDetails({ die, roll: clampedRoll, base, total });
                  }
                }}>
                    <span className="skill-row__name" style={{ flex: 1 }}>
                      {hw.variant === '-' ? base : `${base} — ${hw.variant}`}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      +{hw.charPlus1}/+{hw.charPlus2} –{hw.charMinus}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {step === 1 && selHomeworld && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-sm)' }}>
            {selHomeworld.variant === '-' ? selHomeworld.name : `${selHomeworld.name} — ${selHomeworld.variant}`}
          </h2>
          <div style={{ fontSize: '0.85rem', marginBottom: 'var(--space-sm)' }}>
            <span style={{ color: 'var(--color-success, #22c55e)' }}>+{selHomeworld.charPlus1}, +{selHomeworld.charPlus2}</span>
            {' · '}
            <span style={{ color: 'var(--color-danger, #ef4444)' }}>–{selHomeworld.charMinus}</span>
            {' · '}Fate: {selHomeworld.fate} ({selHomeworld.blessing})
            {' · '}Wounds: {selHomeworld.wounds}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)', maxHeight: 150, overflowY: 'auto' }}>
            {selHomeworld.special}
          </div>

          {selHomeworld.special && !(selHomeworld.variant === 'Black Ship' && hwAltChosen) && /not\s+quite\s+human\s*\(\+?(\d+)\)/i.test(selHomeworld.special) && (
            <div style={{ marginBottom: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Bonus Trait:</div>
              <span className="badge" style={{ fontSize: '0.75rem', background: 'rgba(139, 92, 246, 0.2)' }}>
                Not Quite Human ({selHomeworld.special.match(/not\s+quite\s+human\s*\(\+?(\d+)\)/i)?.[1] || '1'})
              </span>
            </div>
          )}

          {/* Alternate path toggle for homeworlds with elite advance alternatives */}
          {hwAlt && (
            <div style={{
              marginBottom: 'var(--space-md)', padding: 'var(--space-sm)',
              borderRadius: 'var(--radius-md, 8px)',
              border: `1px solid ${hwAltChosen ? 'var(--theme-color, #8b5cf6)' : 'var(--color-warning, #f59e0b)'}`,
              background: hwAltChosen ? 'rgba(139, 92, 246, 0.08)' : 'rgba(245, 158, 11, 0.06)'
            }}>
              <div style={{ fontWeight: 600, marginBottom: 6, fontSize: '0.85rem' }}>
                ⚡ Do you intend to take the <strong>{hwAlt.advanceName}</strong> Elite Advance?
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                This changes which skills and talents your homeworld grants.
                {hwAlt.psyRatingBonus > 0 && ` Also grants +${hwAlt.psyRatingBonus} Psy Rating.`}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className={`btn ${hwAltChosen ? '' : 'btn--primary'}`}
                  style={{ fontSize: '0.75rem', padding: '4px 16px' }}
                  onClick={() => { setHwAltChosen(false); setHwTalentChoices({}); setHwSkillChoices({}); setHwMixedChoices({}); }}>
                  No
                </button>
                <button className={`btn ${hwAltChosen ? 'btn--primary' : ''}`}
                  style={{ fontSize: '0.75rem', padding: '4px 16px' }}
                  onClick={() => { setHwAltChosen(true); setHwTalentChoices({}); setHwSkillChoices({}); setHwMixedChoices({}); }}>
                  Yes — Use Alternate Path
                </button>
              </div>
              {hwAltChosen && (
                <div style={{ marginTop: 8, fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  <strong>Alternate Talents:</strong> {hwAlt.talents || '(same)'}
                  {hwAlt.skills && <><br/><strong>Alternate Skills:</strong> {hwAlt.skills}</>}
                </div>
              )}
            </div>
          )}

          <div className="stat-edit-form__label">Choose Aptitude</div>
          <div style={{ display: 'flex', gap: 'var(--space-sm)', marginBottom: 'var(--space-sm)', flexWrap: 'wrap', alignItems: 'center' }}>
            {[selHomeworld.aptitude1, selHomeworld.aptitude2].map(apt => (
              <button key={apt} className={`btn ${hwAptChoice === apt ? 'btn--primary' : ''}`}
                style={{ flex: 1 }} onClick={() => setHwAptChoice(apt)}>
                {apt}
              </button>
            ))}
            {hwAptChoice && (() => {
              const priorApts = ['General'];
              const resolved = resolveAptitudeDuplicate(hwAptChoice, priorApts);
              const isDuplicate = resolved !== hwAptChoice;
              if (!isDuplicate) return null;
              return (
                <div style={{ width: '100%', fontSize: '0.75rem', marginTop: 4 }}>
                  {resolved ? (
                    <span style={{ color: 'var(--color-warning, #f59e0b)' }}>
                      {hwAptChoice} already owned → granting <strong>{resolved}</strong> instead
                    </span>
                  ) : (
                    <span style={{ color: 'var(--color-danger, #ef4444)' }}>
                      {hwAptChoice} and its secondary are both already owned
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
          
          {/* Homeworld Auto skills */}
          {expandedHwSkills.length > 0 && (
            <div style={{ marginBottom: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Skills (Auto)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                {expandedHwSkills.map((s, idx) => hasPickOne(s) ? (
                  <div key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap', maxWidth: '100%', padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{s.replace(/\s*\(Pick One\)/i, '')}:</span>
                    {renderPickOneControl(
                      s,
                      hwPickOneInputs[`hw-skill-auto-${idx}`] || '',
                      val => setHwPickOneInputs({ ...hwPickOneInputs, [`hw-skill-auto-${idx}`]: val }),
                      { minWidth: 140, width: 'auto', maxWidth: '100%' }
                    )}
                  </div>
                ) : (
                  <span key={idx} className="badge" style={{ fontSize: '0.75rem' }}>{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Homeworld Skill choices */}
          {expandedHwSkillChoices.map((opts, i) => (
            <div key={`hw-sk-${i}`} style={{ marginBottom: 'var(--space-xs)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose skill:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {opts.map(opt => (
                  <button key={opt} className={`btn ${hwSkillChoices[i] === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    onClick={() => setHwSkillChoices({ ...hwSkillChoices, [i]: opt })}>
                    {opt}
                  </button>
                ))}
              </div>
              {hwSkillChoices[i] && hasPickOne(hwSkillChoices[i]) && (
                <div style={{ marginTop: 4 }}>
                  {renderPickOneControl(
                    hwSkillChoices[i],
                    hwPickOneInputs[`hw-skill-choice-${i}`] || '',
                    val => setHwPickOneInputs({ ...hwPickOneInputs, [`hw-skill-choice-${i}`]: val }),
                    { width: 220 }
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Homeworld Auto talents */}
          {expandedHwTalents.length > 0 && (
            <div style={{ marginBottom: 'var(--space-sm)', marginTop: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Talents (Auto)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                {expandedHwTalents.map((t, idx) => hasPickOne(t) ? (
                  <div key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap', maxWidth: '100%', padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{t.replace(/\s*\(Pick One\)/i, '')}:</span>
                    {renderPickOneControl(
                      t,
                      hwPickOneInputs[`hw-talent-auto-${idx}`] || '',
                      val => setHwPickOneInputs({ ...hwPickOneInputs, [`hw-talent-auto-${idx}`]: val }),
                      { minWidth: 140, width: 'auto', maxWidth: '100%' }
                    )}
                  </div>
                ) : (
                  <span key={idx} className="badge" style={{ fontSize: '0.75rem' }}>{t}</span>
                ))}
              </div>
            </div>
          )}

          {/* Homeworld Talent choices */}
          {expandedHwTalentChoices.map((opts, i) => (
            <div key={`hw-tal-${i}`} style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose talent:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {opts.map(opt => (
                  <button key={opt} className={`btn ${hwTalentChoices[i] === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    title={getTalentDescription(opt)}
                    onClick={() => setHwTalentChoices({ ...hwTalentChoices, [i]: opt })}>
                    {opt}
                  </button>
                ))}
              </div>
              {hwTalentChoices[i] && getTalentDescription(hwTalentChoices[i]) && (
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                  {getTalentDescription(hwTalentChoices[i])}
                </div>
              )}
              {hwTalentChoices[i] && hasPickOne(hwTalentChoices[i]) && (
                <div style={{ marginTop: 4 }}>
                  {renderPickOneControl(
                    hwTalentChoices[i],
                    hwPickOneInputs[`hw-talent-choice-${i}`] || '',
                    val => setHwPickOneInputs({ ...hwPickOneInputs, [`hw-talent-choice-${i}`]: val }),
                    { width: 220 }
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Homeworld Mixed choices (Skill OR Talent) */}
          {expandedHwMixedChoices.map((opts, i) => (
            <div key={`hw-mix-${i}`} style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose Skill or Talent:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {opts.map(opt => (
                  <button key={opt} className={`btn ${hwMixedChoices[i] === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    title={opt.startsWith('Talent:') ? getTalentDescription(opt.substring(8).trim()) : ''}
                    onClick={() => setHwMixedChoices({ ...hwMixedChoices, [i]: opt })}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <button className="btn" style={{ fontSize: '0.8rem' }} onClick={() => setSelHomeworld(null)}>← Change Homeworld</button>
        </div>
      )}

      {/* Step 2: Background */}
      {step === 2 && !selBackground && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Choose Background</h2>
          {(() => {
            const res = computeAptitudeResolution();
            if (res.advisories.length === 0) return null;
            return (
              <div style={{
                marginBottom: 'var(--space-sm)',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                background: 'rgba(245, 158, 11, 0.1)',
                fontSize: '0.75rem',
                color: '#fcd34d',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}>
                {res.advisories.map((msg, idx) => (
                  <div key={idx}>⚠️ {msg}</div>
                ))}
              </div>
            );
          })()}
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {backgrounds.map((bg: any) => {
              const aptParts = [bg.aptitude1, bg.aptitude2]
                .map((v: any) => String(v || '').trim())
                .filter((v: string) => v && v !== '-');
              const rawAptLabel = aptParts.join('/');
              const displayAptLabel =
                bg.name === 'Gene-Enhanced' || rawAptLabel.length > 36
                  ? 'Unnatural Char. Aptitude'
                  : rawAptLabel;
              return (
                <div
                  key={bg.name}
                  className="skill-row"
                  style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
                  onClick={() => {
                    setSelBackground(bg);
                    setBgAptChoice(bg.name === 'Gene-Enhanced' ? '' : bg.aptitude1);
                    setBgSkillChoices({});
                    setBgTalentChoices({});
                  }}
                >
                  <span className="skill-row__name" style={{ flexShrink: 0 }}>{bg.name}</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textAlign: 'right', lineHeight: 1.3 }}>
                    {displayAptLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {step === 2 && selBackground && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-sm)' }}>{selBackground.name}</h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)', maxHeight: 110, overflowY: 'auto' }}>
            {String(selBackground.special || '').replace(/appropriate\s+Aptitude/gi, 'associated Aptitude')}
          </div>

          {/* Aptitude choice (standard backgrounds; Gene-Enhanced chooses below after Unnatural Characteristics) */}
          {!isGeneEnhanced && (
            <>
              <div className="stat-edit-form__label">Choose Aptitude</div>
              <div style={{ display: 'flex', gap: 'var(--space-sm)', marginBottom: 'var(--space-md)', flexWrap: 'wrap', alignItems: 'center' }}>
                {[selBackground.aptitude1, selBackground.aptitude2].filter((a: string) => a && a !== '-').map((apt: string) => (
                  <button key={apt} className={`btn ${bgAptChoice === apt ? 'btn--primary' : ''}`}
                    style={{ flex: 1 }} onClick={() => setBgAptChoice(apt)}>
                    {apt}
                  </button>
                ))}
                {bgAptChoice && (() => {
                  const priorApts = ['General'];
                  if (selHomeworld && hwAptChoice) {
                    const hwResolved = resolveAptitudeDuplicate(hwAptChoice, priorApts);
                    if (hwResolved) priorApts.push(hwResolved);
                  }
                  const resolved = resolveAptitudeDuplicate(bgAptChoice, priorApts);
                  const isDuplicate = resolved !== bgAptChoice;
                  if (!isDuplicate) return null;
                  return (
                    <div style={{ width: '100%', fontSize: '0.75rem', marginTop: 4 }}>
                      {resolved ? (
                        <span style={{ color: 'var(--color-warning, #f59e0b)' }}>
                          {bgAptChoice} already owned → granting <strong>{resolved}</strong> instead
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-danger, #ef4444)' }}>
                          {bgAptChoice} and its secondary are both already owned
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>
            </>
          )}



          {isGeneEnhanced ? (
            <div className="gene-enhanced-section">
              <div style={{ padding: '12px', background: 'var(--bg-tertiary)', borderRadius: '8px', marginBottom: '16px' }}>
                <p style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                  Gene-Enhanced characters choose <strong>Two Unnatural Characteristics</strong> and <strong>One Penalty Characteristic</strong>.
                </p>
                
                <div style={{ display: 'grid', gap: '8px', marginBottom: '12px' }}>
                  <label className="stat-edit-form__label">
                    Unnatural Characteristic 1
                    <select className="input" value={geUnnatural1} onChange={e => {
                      const val = e.target.value;
                      setGeUnnatural1(val);
                      if (gePenaltyChar === val) setGePenaltyChar('');
                      setBgAptChoice('');
                      setGeSkillChoices({});
                      setGeTalentChoices({});
                    }}>
                      <option value="">-- Select --</option>
                      {['WS', 'BS', 'S', 'T', 'AG', 'INT', 'PER', 'WP', 'FEL'].map(c => (
                        <option key={c} value={c}>{CHAR_FULL_NAMES[c]} ({c})</option>
                      ))}
                    </select>
                  </label>
                  
                  <label className="stat-edit-form__label">
                    Unnatural Characteristic 2
                    <select className="input" value={geUnnatural2} onChange={e => {
                      const val = e.target.value;
                      setGeUnnatural2(val);
                      if (gePenaltyChar === val) setGePenaltyChar('');
                      setBgAptChoice('');
                      setGeSkillChoices({});
                      setGeTalentChoices({});
                    }}>
                      <option value="">-- Select --</option>
                      {['WS', 'BS', 'S', 'T', 'AG', 'INT', 'PER', 'WP', 'FEL'].map(c => (
                        <option key={c} value={c}>{CHAR_FULL_NAMES[c]} ({c})</option>
                      ))}
                    </select>
                  </label>
                </div>
                
                {geUnnatural1 && geUnnatural2 && (
                  <div style={{ marginBottom: '12px', padding: '8px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', fontSize: '0.8rem', lineHeight: 1.45 }}>
                    {geUnnatural1 === geUnnatural2 ? (
                      <span style={{ color: 'var(--color-warning)' }}>
                        <strong>Doubled:</strong> Unnatural {CHAR_FULL_NAMES[geUnnatural1]} (2), <strong>+20</strong> to {CHAR_FULL_NAMES[geUnnatural1]} Skill tests
                        {GE_SCORE_BONUS_CHARS.has(geUnnatural1) ? ` & +10 ${geUnnatural1} score` : ''};{' '}
                        <strong>−20</strong> to Penalty Skill tests{gePenaltyChar && GE_SCORE_BONUS_CHARS.has(gePenaltyChar) ? ` & −10 ${gePenaltyChar} score` : ''};{' '}
                        gain <strong>Not Quite Human (2)</strong>.
                      </span>
                    ) : (
                      <span style={{ color: 'var(--color-success)' }}>
                        <strong>Split:</strong> Unnatural {CHAR_FULL_NAMES[geUnnatural1]} (1) &amp; {CHAR_FULL_NAMES[geUnnatural2]} (1), <strong>+10</strong> to their Skill tests
                        {[geUnnatural1, geUnnatural2].some(c => GE_SCORE_BONUS_CHARS.has(c))
                          ? ` (+5 score to ${[geUnnatural1, geUnnatural2].filter(c => GE_SCORE_BONUS_CHARS.has(c)).join('/')})`
                          : ''};{' '}
                        <strong>−10</strong> to Penalty Skill tests{gePenaltyChar && GE_SCORE_BONUS_CHARS.has(gePenaltyChar) ? ` & −5 ${gePenaltyChar} score` : ''};{' '}
                        gain <strong>Not Quite Human (1)</strong>.
                      </span>
                    )}
                  </div>
                )}
                
                <label className="stat-edit-form__label">
                  Penalty Characteristic
                  <select className="input" value={gePenaltyChar} onChange={e => setGePenaltyChar(e.target.value)}>
                    <option value="">-- Select --</option>
                    {['WS', 'BS', 'S', 'T', 'AG', 'INT', 'PER', 'WP', 'FEL']
                      .filter(c => c !== geUnnatural1 && c !== geUnnatural2)
                      .map(c => (
                      <option key={c} value={c}>{CHAR_FULL_NAMES[c]} ({c})</option>
                    ))}
                  </select>
                </label>
              </div>

              {geUnnatural1 && geUnnatural2 && (
                <>
                  {/* Gene-Enhanced Aptitude Choice */}
                  <div style={{ marginBottom: '16px' }}>
                    <div className="stat-edit-form__label">Choose Aptitude</div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      One Characteristic-based Aptitude for your Unnatural Characteristic(s); if you chose the same Characteristic twice, you may gain the <strong>associated Aptitude</strong> instead.
                    </p>
                    <div style={{ display: 'flex', gap: 'var(--space-sm)', flexWrap: 'wrap', alignItems: 'center' }}>
                      {geAptitudeOptions.map(apt => (
                        <button
                          key={apt}
                          type="button"
                          className={`btn ${bgAptChoice === apt ? 'btn--primary' : ''}`}
                          style={{ flex: 1 }}
                          onClick={() => setBgAptChoice(apt)}
                        >
                          {apt}
                          {geUnnatural1 === geUnnatural2 && apt !== CHAR_FULL_NAMES[geUnnatural1] ? ' (Associated)' : ''}
                        </button>
                      ))}
                      {bgAptChoice && (() => {
                        const priorApts = ['General'];
                        if (selHomeworld && hwAptChoice) {
                          const hwResolved = resolveAptitudeDuplicate(hwAptChoice, priorApts);
                          if (hwResolved) priorApts.push(hwResolved);
                        }
                        const resolved = resolveAptitudeDuplicate(bgAptChoice, priorApts);
                        const isDuplicate = resolved !== bgAptChoice;
                        if (!isDuplicate) return null;
                        return (
                          <div style={{ width: '100%', fontSize: '0.75rem', marginTop: 4 }}>
                            {resolved ? (
                              <span style={{ color: 'var(--color-warning, #f59e0b)' }}>
                                {bgAptChoice} already owned → granting <strong>{resolved}</strong> instead
                              </span>
                            ) : (
                              <span style={{ color: 'var(--color-danger, #ef4444)' }}>
                                {bgAptChoice} and its secondary are both already owned
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Skills: 4 picks, max Trained (Rank 2) per skill */}
                  <div style={{ marginBottom: '16px' }}>
                    <div className="stat-edit-form__label">Choose 4 Skill Ranks (Max Trained / Rank 2 per skill)</div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      Pick 4 skills matching your Unnatural Characteristic(s) or chosen Aptitude. Selecting the same skill twice raises it to Trained (Rank 2, +10).
                    </p>
                    {(() => {
                      const geSkillApts = new Set<string>(
                        [
                          CHAR_FULL_NAMES[geUnnatural1],
                          CHAR_FULL_NAMES[geUnnatural2],
                          bgAptChoice,
                          PRIMARY_TO_SECONDARY[CHAR_FULL_NAMES[geUnnatural1]],
                          PRIMARY_TO_SECONDARY[CHAR_FULL_NAMES[geUnnatural2]],
                        ].filter(Boolean)
                      );
                      const candidateSkills = BASE_SKILLS.filter(s => s.name !== 'Navigate' && s.name !== 'Operate');
                      const skillMatchesApts = (skillName: string, charAbbrev: string, aptSet: Set<string>) => {
                        if (charAbbrev === geUnnatural1 || charAbbrev === geUnnatural2) return true;
                        const groups = SKILL_APTITUDES[skillName] || [];
                        return groups.some(grp => grp.some(a => aptSet.has(a)));
                      };
                      let availableSkills = candidateSkills.filter(s => skillMatchesApts(s.name, s.characteristic, geSkillApts));
                      // Fallback for characteristic combos with < 2 DH2e skills (e.g., BS + BS): include Homeworld aptitude, then General
                      if (availableSkills.length < 2 && hwAptChoice) {
                        const withHw = new Set([...geSkillApts, hwAptChoice]);
                        availableSkills = candidateSkills.filter(s => skillMatchesApts(s.name, s.characteristic, withHw));
                      }
                      if (availableSkills.length < 2) {
                        const withGen = new Set([...geSkillApts, ...(hwAptChoice ? [hwAptChoice] : []), 'General']);
                        availableSkills = candidateSkills.filter(s => skillMatchesApts(s.name, s.characteristic, withGen));
                      }
                      return Array.from({ length: 4 }).map((_, i) => {
                        const currentVal = geSkillChoices[i] || '';
                        return (
                          <select key={i} className="input" value={currentVal}
                            onChange={e => setGeSkillChoices(prev => ({ ...prev, [i]: e.target.value }))}
                            style={{ marginBottom: '4px' }}>
                            <option value="">-- Choose Skill Pick {i + 1} --</option>
                            {availableSkills.map(s => {
                              const otherCount = [0, 1, 2, 3].filter(idx => idx !== i && geSkillChoices[idx] === s.name).length;
                              return (
                                <option key={s.name} value={s.name} disabled={otherCount >= 2}>
                                  {s.name} ({s.characteristic}{otherCount === 1 ? ' — 2nd pick: Rank 2 Trained' : ''})
                                </option>
                              );
                            })}
                          </select>
                        );
                      });
                    })()}
                  </div>

                  {/* Talents: 2 picks (Tier 1 or 2), +1 bonus Tier 1 if one pick is Tier 1 & one is Tier 2 */}
                  <div style={{ marginBottom: '16px' }}>
                    <div className="stat-edit-form__label">Choose 2 Talents (Max Tier 2; Tier 1 grants +1 bonus Tier 1, max two Tier 1)</div>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      Must share your Unnatural Characteristic Aptitude or chosen associated Aptitude.
                    </p>
                    {(() => {
                      const validApts = Array.from(new Set([
                        CHAR_FULL_NAMES[geUnnatural1],
                        CHAR_FULL_NAMES[geUnnatural2],
                        ...(bgAptChoice ? [bgAptChoice] : []),
                        ...(CHARACTERISTIC_APTITUDES[geUnnatural1] || []),
                        ...(CHARACTERISTIC_APTITUDES[geUnnatural2] || []),
                      ].filter(Boolean)));
                      const availableTalents = talentsData.filter(t =>
                        t.tier <= 2 &&
                        (validApts.includes(t.aptitude1) || validApts.includes(t.aptitude2))
                      );
                      const t0Tier = talentsData.find(t => t.name === geTalentChoices[0])?.tier;
                      const t1Tier = talentsData.find(t => t.name === geTalentChoices[1])?.tier;
                      const bonusT1Eligible = (t0Tier === 1) !== (t1Tier === 1);
                      const tier1Talents = availableTalents.filter(t => t.tier === 1);

                      return (
                        <>
                          {[0, 1].map(i => {
                            const currentVal = geTalentChoices[i] || '';
                            return (
                              <select key={i} className="input" value={currentVal}
                                onChange={e => setGeTalentChoices(prev => ({ ...prev, [i]: e.target.value }))}
                                style={{ marginBottom: '4px' }}>
                                <option value="">-- Choose Talent {i + 1} --</option>
                                {availableTalents.map(t => {
                                  const isChosenElsewhere = [0, 1, 2].some(idx => idx !== i && geTalentChoices[idx] === t.name);
                                  return <option key={t.name} value={t.name} disabled={isChosenElsewhere}>{t.name} (T{t.tier})</option>;
                                })}
                              </select>
                            );
                          })}
                          {bonusT1Eligible && (
                            <div style={{ marginTop: 6 }}>
                              <div style={{ fontSize: '0.74rem', color: '#86efac', marginBottom: 4 }}>
                                ✨ Bonus Tier 1 Talent (optional — max two Tier 1 talents total):
                              </div>
                              <select
                                className="input"
                                value={geTalentChoices[2] || ''}
                                onChange={e => setGeTalentChoices(prev => ({ ...prev, 2: e.target.value }))}
                              >
                                <option value="">-- Optional Bonus Tier 1 Talent --</option>
                                {tier1Talents.map(t => {
                                  const isChosenElsewhere = geTalentChoices[0] === t.name || geTalentChoices[1] === t.name;
                                  return <option key={t.name} value={t.name} disabled={isChosenElsewhere}>{t.name} (T1)</option>;
                                })}
                              </select>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Auto skills */}
          {expandedBgSkills.length > 0 && (
            <div style={{ marginBottom: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Skills (Auto)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                {expandedBgSkills.map((s, idx) => hasPickOne(s) ? (
                  <div key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap', maxWidth: '100%', padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{s.replace(/\s*\(Pick One\)/i, '')}:</span>
                    {renderPickOneControl(
                      s,
                      bgPickOneInputs[`skill-auto-${idx}`] || '',
                      val => setBgPickOneInputs({ ...bgPickOneInputs, [`skill-auto-${idx}`]: val }),
                      { minWidth: 140, width: 'auto', maxWidth: '100%' }
                    )}
                  </div>
                ) : (
                  <span key={idx} className="badge" style={{ fontSize: '0.75rem' }}>{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Skill choices */}
          {parsedBgSkills.choices.map((opts, i) => (
            <div key={i} style={{ marginBottom: 'var(--space-xs)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose skill:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {opts.map(opt => (
                  <button key={opt} className={`btn ${bgSkillChoices[i] === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    onClick={() => setBgSkillChoices({ ...bgSkillChoices, [i]: opt })}>
                    {opt}
                  </button>
                ))}
              </div>
              {bgSkillChoices[i] && hasPickOne(bgSkillChoices[i]) && (
                <div style={{ marginTop: 4 }}>
                  {renderPickOneControl(
                    bgSkillChoices[i],
                    bgPickOneInputs[`skill-choice-${i}`] || '',
                    val => setBgPickOneInputs({ ...bgPickOneInputs, [`skill-choice-${i}`]: val }),
                    { width: 220 }
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Auto talents */}
          {expandedBgTalents.length > 0 && (
            <div style={{ marginBottom: 'var(--space-sm)', marginTop: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Talents (Auto)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                {expandedBgTalents.map((t, idx) => hasPickOne(t) ? (
                  <div key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap', maxWidth: '100%', padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{t.replace(/\s*\(Pick One\)/i, '')}:</span>
                    {renderPickOneControl(
                      t,
                      bgPickOneInputs[`talent-auto-${idx}`] || '',
                      val => setBgPickOneInputs({ ...bgPickOneInputs, [`talent-auto-${idx}`]: val }),
                      { minWidth: 140, width: 'auto', maxWidth: '100%' }
                    )}
                  </div>
                ) : (
                  <span key={idx} className="badge" style={{ fontSize: '0.75rem' }}>{t}</span>
                ))}
              </div>
            </div>
          )}

          {/* Talent choices */}
          {expandedBgTalentChoices.map((opts, i) => (
            <div key={i} style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose talent:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {opts.map(opt => (
                  <button key={opt} className={`btn ${bgTalentChoices[i] === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    title={getTalentDescription(opt)}
                    onClick={() => setBgTalentChoices({ ...bgTalentChoices, [i]: opt })}>
                    {opt}
                  </button>
                ))}
              </div>
              {bgTalentChoices[i] && getTalentDescription(bgTalentChoices[i]) && (
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                  {getTalentDescription(bgTalentChoices[i])}
                </div>
              )}
              {bgTalentChoices[i] && hasPickOne(bgTalentChoices[i]) && (
                <div style={{ marginTop: 4 }}>
                  {renderPickOneControl(
                    bgTalentChoices[i],
                    bgPickOneInputs[`talent-choice-${i}`] || '',
                    val => setBgPickOneInputs({ ...bgPickOneInputs, [`talent-choice-${i}`]: val }),
                    { width: 220 }
                  )}
                </div>
              )}
            </div>
          ))}
            </>
          )}

          {/* Background Trait Choice (e.g., Mutant: Abhor the Mutant or Not Quite Human (1)) */}
          {bgTraitChoiceOptions.length > 1 && (
            <div style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose Starting Trait:</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {bgTraitChoiceOptions.map((opt: string) => (
                  <button
                    key={opt}
                    type="button"
                    className={`btn ${bgTraitChoice === opt ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    onClick={() => setBgTraitChoice(opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button className="btn" style={{ fontSize: '0.8rem', marginTop: 'var(--space-sm)' }}
            onClick={() => setSelBackground(null)}>← Change Background</button>
        </div>
      )}

      {/* Step 3: Role */}
      {step === 3 && !selRole && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Choose Role</h2>
          {(() => {
            const res = computeAptitudeResolution();
            if (res.advisories.length === 0) return null;
            return (
              <div style={{
                marginBottom: 'var(--space-sm)',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                background: 'rgba(245, 158, 11, 0.1)',
                fontSize: '0.75rem',
                color: '#fcd34d',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}>
                {res.advisories.map((msg, idx) => (
                  <div key={idx}>⚠️ {msg}</div>
                ))}
              </div>
            );
          })()}
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {roles.map((rl: any) => (
              <div key={rl.name} className="skill-row" style={{ cursor: 'pointer' }}
                onClick={() => { setSelRole(rl); setRoleTalentChoice(''); setRoleAptChoices({}); setRoleAptManual({}); }}>
                <span className="skill-row__name" style={{ flex: 1 }}>{rl.name}</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{rl.type}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {step === 3 && selRole && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-sm)' }}>{selRole.name}</h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)', maxHeight: 120, overflowY: 'auto' }}>
            {selRole.ability}
          </div>

          {/* Role talent */}
          {roleTalentOptions.length > 1 ? (
            <div style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label">Choose Talent</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {roleTalentOptions.map(t => (
                  <button key={t} className={`btn ${roleTalentChoice === t ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                    title={getTalentDescription(t)}
                    onClick={() => setRoleTalentChoice(t)}>
                    {t}
                  </button>
                ))}
              </div>
              {roleTalentChoice && getTalentDescription(roleTalentChoice) && (
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                  {getTalentDescription(roleTalentChoice)}
                </div>
              )}
            </div>
          ) : roleTalentOptions.length === 1 ? (
            <div style={{ marginBottom: 'var(--space-md)' }}>
              <div className="stat-edit-form__label">Talent</div>
              <span className="badge">{roleTalentOptions[0]}</span>
              {!roleTalentChoice && setTimeout(() => setRoleTalentChoice(roleTalentOptions[0]), 0) && null}
            </div>
          ) : null}

          {/* Role aptitudes */}
          <div style={{ marginBottom: 'var(--space-sm)' }}>
            <div className="stat-edit-form__label">Aptitudes (Auto)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(selRole.aptitudes || []).map((slot: string, i: number) => {
                const cleaned = slot.replace(/,\s*$/, '').trim();
                if (!cleaned) return null;
                const options = cleaned.split(' or ').map((s: string) => s.trim());
                if (options.length > 1) return null;

                // Build the list of aptitudes acquired chronologically BEFORE this slot
                const priorApts: string[] = ['General'];
                if (selHomeworld && hwAptChoice) priorApts.push(hwAptChoice);
                if (selBackground && bgAptChoice) priorApts.push(bgAptChoice);
                const roleAptsRaw = selRole.aptitudes || [];
                for (let j = 0; j < i; j++) {
                  const priorSlot = roleAptsRaw[j].replace(/,\s*$/, '').trim();
                  if (!priorSlot) continue;
                  const priorOptions = priorSlot.split(' or ').map((s: string) => s.trim());
                  let priorChosen = priorOptions.length > 1 ? roleAptChoices[j] : priorOptions[0];
                  if (priorChosen) {
                    const priorResolved = resolveAptitudeDuplicate(priorChosen, priorApts);
                    if (priorResolved) priorApts.push(priorResolved);
                    else if (roleAptManual[j]) priorApts.push(roleAptManual[j]);
                  }
                }

                const resolved = resolveAptitudeDuplicate(options[0], priorApts);
                const isNoDuplicate = resolved === options[0];
                const autoSwapped = resolved !== null && resolved !== options[0];
                const needsManualPick = resolved === null;

                return (
                  <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {isNoDuplicate && (
                      <span className="badge" style={{ fontSize: '0.75rem' }}>{options[0]}</span>
                    )}
                    {autoSwapped && (
                      <span className="badge" style={{ fontSize: '0.75rem' }}>
                        <span style={{ opacity: 0.5, textDecoration: 'line-through' }}>{options[0]}</span>
                        {' → '}{resolved}
                      </span>
                    )}
                    {needsManualPick && (
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <span className="badge" style={{ fontSize: '0.75rem', opacity: 0.5 }}>
                          {options[0]} (duplicate)
                        </span>
                        <select className="input" style={{ fontSize: '0.75rem', padding: '2px 6px', width: 'auto' }}
                          value={roleAptManual[i] || ''} onChange={e => setRoleAptManual({ ...roleAptManual, [i]: e.target.value })}>
                          <option value="">Pick replacement...</option>
                          {PRIMARY_CHARACTERISTICS.filter(a => !priorApts.includes(a)).map(a => <option key={a} value={a}>{a}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Choice Aptitudes */}
          {(selRole.aptitudes || []).map((slot: string, i: number) => {
            const cleaned = slot.replace(/,\s*$/, '').trim();
            if (!cleaned) return null;
            const options = cleaned.split(' or ').map((s: string) => s.trim());
            if (options.length <= 1) return null;

            // Build the list of aptitudes acquired chronologically BEFORE this slot
            const priorApts: string[] = ['General'];
            if (selHomeworld && hwAptChoice) priorApts.push(hwAptChoice);
            if (selBackground && bgAptChoice) priorApts.push(bgAptChoice);
            const roleAptsRaw = selRole.aptitudes || [];
            for (let j = 0; j < i; j++) {
              const priorSlot = roleAptsRaw[j].replace(/,\s*$/, '').trim();
              if (!priorSlot) continue;
              const priorOptions = priorSlot.split(' or ').map((s: string) => s.trim());
              let priorChosen = priorOptions.length > 1 ? roleAptChoices[j] : priorOptions[0];
              if (priorChosen) {
                const priorResolved = resolveAptitudeDuplicate(priorChosen, priorApts);
                if (priorResolved) priorApts.push(priorResolved);
                else if (roleAptManual[j]) priorApts.push(roleAptManual[j]);
              }
            }

            return (
              <div key={i} style={{ marginBottom: 'var(--space-sm)' }}>
                <div className="stat-edit-form__label" style={{ fontSize: '0.75rem' }}>Choose from these Aptitudes:</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  {options.map(opt => {
                    const chosen = roleAptChoices[i];
                    return (
                      <button key={opt} className={`btn ${chosen === opt ? 'btn--primary' : ''}`}
                        style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                        onClick={() => setRoleAptChoices({ ...roleAptChoices, [i]: opt })}>
                        {opt}
                      </button>
                    );
                  })}

                  {/* Feedback for the CHOSEN option */}
                  {roleAptChoices[i] && (() => {
                    const chosen = roleAptChoices[i];
                    const resolved = resolveAptitudeDuplicate(chosen, priorApts);
                    const autoSwapped = resolved !== null && resolved !== chosen;
                    const needsManualPick = resolved === null;
                    
                    return (
                      <>
                        {autoSwapped && (
                          <span style={{ fontSize: '0.75rem', marginLeft: 8 }}>
                            → <span className="badge" style={{ padding: '2px 6px' }}>{resolved}</span>
                          </span>
                        )}
                        {needsManualPick && (
                          <div style={{ marginLeft: 8, display: 'flex', gap: 4, alignItems: 'center' }}>
                            <span style={{ fontSize: '0.75rem', opacity: 0.5 }}>(duplicate)</span>
                            <select className="input" style={{ fontSize: '0.75rem', padding: '2px 6px', width: 'auto' }}
                              value={roleAptManual[i] || ''} onChange={e => setRoleAptManual({ ...roleAptManual, [i]: e.target.value })}>
                              <option value="">Pick replacement...</option>
                              {PRIMARY_CHARACTERISTICS.filter(a => !priorApts.includes(a)).map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })}

          <button className="btn" style={{ fontSize: '0.8rem', marginTop: 'var(--space-sm)' }}
            onClick={() => setSelRole(null)}>← Change Role</button>
        </div>
      )}

      {/* Step 4: Elite Advances */}
      {step === 4 && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-sm)' }}>Elite Advances</h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>
            Select any Elite Advances for your character. Some are restricted by origin.
            {selRole?.name === 'Mystic' && (
              <span style={{ color: 'var(--color-success, #22c55e)', fontWeight: 600 }}>
                {' '}The Mystic role grants the Psyker advance for free.
              </span>
            )}
            {selRole?.name === 'Psi-Hound' && (
              <span style={{ color: 'var(--color-warning, #f59e0b)', fontWeight: 600 }}>
                {' '}The Psi-Hound role requires starting with the Psyker elite advance.
              </span>
            )}
          </p>
          {hwAltActive && (
            <div style={{
              fontSize: '0.8rem', padding: '6px var(--space-sm)', marginBottom: 'var(--space-sm)',
              borderRadius: 'var(--radius-md, 8px)', border: '1px solid var(--theme-color, #8b5cf6)',
              background: 'rgba(139, 92, 246, 0.06)'
            }}>
              ⚡ <strong>{hwAlt.advanceName}</strong> advance pre-selected (alternate homeworld path).
              {hwAlt.psyRatingBonus > 0 && ` PR +${hwAlt.psyRatingBonus} will be applied.`}
            </div>
          )}
          {(() => {
            const res = computeAptitudeResolution();
            if (res.advisories.length === 0) return null;
            return (
              <div style={{
                marginBottom: 'var(--space-sm)',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                background: 'rgba(245, 158, 11, 0.1)',
                fontSize: '0.75rem',
                color: '#fcd34d',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}>
                {res.advisories.map((msg, idx) => (
                  <div key={idx}>⚠️ {msg}</div>
                ))}
              </div>
            );
          })()}
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {eliteAdvancesData
              .filter((ea: any) => {
                const n = String(ea?.name || '').trim();
                // Exclude post-creation progression Elite Advances from character creation
                return !/^(sister|auric[\s-]*class|exemplar[\s-]*class|veteran|rogue\s+trader|inquisitor)/i.test(n);
              })
              .map((ea: any) => {
                const isSelected = selectedEliteAdvances.includes(ea.name);
                const isMysticFreePsyker = ea.name === 'Psyker' && selRole?.name === 'Mystic';
                const isRoleRequiredPsyker = isMysticFreePsyker || (ea.name === 'Psyker' && selRole?.name === 'Psi-Hound');
                const parsedEaSkills = ea.skills ? parseChoiceString(ea.skills) : { auto: [], choices: [] };
                const parsedEaTalents = ea.talents ? parseChoiceString(ea.talents) : { auto: [], choices: [] };
                // Limited origins is informational only (GM approval)
                const hasOriginNote = ea.limitedOrigins && ea.limitedOrigins.trim() && ea.limitedOrigins.trim().toLowerCase() !== 'yes';

                return (
                  <div key={ea.name} style={{
                    marginBottom: 'var(--space-md)',
                    padding: 'var(--space-sm)',
                    borderRadius: 'var(--radius-md, 8px)',
                    border: `1px solid ${isSelected ? 'var(--theme-color, #8b5cf6)' : 'var(--border-color)'}`,
                    background: isSelected ? 'rgba(139, 92, 246, 0.08)' : 'transparent',
                    transition: 'all 0.2s'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-xs)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.95rem' }}>{ea.name}</strong>
                        <span className="badge" style={{ fontSize: '0.7rem' }}>
                          {isMysticFreePsyker ? 'FREE (Mystic)' : `${ea.cost} XP`}
                        </span>
                        {ea.creationOnly && (
                          <span className="badge" style={{ fontSize: '0.65rem', background: 'var(--color-warning, #f59e0b)', color: '#000' }}>Creation Only</span>
                        )}
                        {hasOriginNote && (
                          <span className="badge" style={{ fontSize: '0.65rem', opacity: 0.7 }}>Origin: {ea.limitedOrigins}</span>
                        )}
                        {hwAlt && hwAltChosen && ea.name === hwAlt.advanceName && (
                          <span className="badge" style={{ fontSize: '0.65rem', background: 'rgba(0, 0, 0, 0.55)', color: 'var(--theme-color, #c5a059)', border: '1px solid var(--theme-color, #c5a059)', fontWeight: 700 }}>Homeworld Alt Path</span>
                        )}
                      </div>
                      <button
                        className={`btn ${isSelected ? 'btn--primary' : ''}`}
                        style={{ fontSize: '0.75rem', padding: '2px 12px' }}
                        disabled={
                          isRoleRequiredPsyker ||
                          (!isSelected && ea.name === 'Psyker' && selectedEliteAdvances.includes('Ratling')) ||
                          (!isSelected && ea.name === 'Ratling' && selectedEliteAdvances.includes('Psyker'))
                        }
                        title={
                          (!isSelected && ea.name === 'Psyker' && selectedEliteAdvances.includes('Ratling')) ||
                          (!isSelected && ea.name === 'Ratling' && selectedEliteAdvances.includes('Psyker'))
                            ? 'Ratlings may never gain the Psyker aptitude (Arrested Development)'
                            : undefined
                        }
                        onClick={() => {
                          if (isSelected) {
                            setSelectedEliteAdvances(selectedEliteAdvances.filter(n => n !== ea.name));
                            // If deselecting a homeworld-alt advance, reset the alt choice
                            if (hwAlt && hwAltChosen && ea.name === hwAlt.advanceName) {
                              setHwAltChosen(false);
                            }
                          } else {
                            setSelectedEliteAdvances([...selectedEliteAdvances, ea.name]);
                            const aptOpts = getEaAptitudeOptions(ea);
                            if (aptOpts.length > 0 && !eaAptChoices[ea.name]) {
                              setEaAptChoices(prev => ({ ...prev, [ea.name]: aptOpts[0] }));
                            }
                          }
                        }}
                      >
                        {isSelected ? '✓ Selected' : 'Select'}
                      </button>
                    </div>

                    {/* GM Guidance / flavour */}
                    {ea.gmGuidance && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 'var(--space-xs)', maxHeight: 60, overflowY: 'auto' }}>
                        {ea.gmGuidance}
                      </div>
                    )}

                    {/* Requirements (informational) */}
                    {ea.requirements && ea.requirements.trim() && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-warning, #f59e0b)', marginBottom: 'var(--space-xs)' }}>
                        ⚠ Requirements: {ea.requirements}
                      </div>
                    )}

                    {/* Stat modifications preview */}
                    {ea.statMods && Object.values(ea.statMods).some((v: any) => v !== 0) && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 'var(--space-xs)' }}>
                        {Object.entries(ea.statMods).map(([abbrev, mod]: [string, any]) => {
                          if (!mod) return null;
                          return (
                            <span key={abbrev} style={{
                              fontSize: '0.7rem', fontWeight: 600,
                              color: mod > 0 ? 'var(--color-success, #22c55e)' : 'var(--color-danger, #ef4444)'
                            }}>
                              {abbrev} {mod > 0 ? '+' : ''}{mod}
                            </span>
                          );
                        })}
                        {ea.woundsMod !== 0 && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 600, color: ea.woundsMod > 0 ? 'var(--color-success, #22c55e)' : 'var(--color-danger, #ef4444)' }}>
                            Wounds {ea.woundsMod > 0 ? '+' : ''}{ea.woundsMod}
                          </span>
                        )}
                        {ea.inflMod !== 0 && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 600, color: ea.inflMod > 0 ? 'var(--color-success, #22c55e)' : 'var(--color-danger, #ef4444)' }}>
                            INFL {ea.inflMod > 0 ? '+' : ''}{ea.inflMod}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Aptitudes */}
                    {(() => {
                      const aptOpts = getEaAptitudeOptions(ea);
                      if (aptOpts.length === 0) return null;
                      const res = isSelected ? computeAptitudeResolution() : null;
                      const outcome = res?.eaOutcomes[ea.name];
                      return (
                        <div style={{ fontSize: '0.7rem', marginBottom: 'var(--space-xs)' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Aptitude: </span>
                          {aptOpts.join(' or ')}
                          {isSelected && aptOpts.length > 1 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                {aptOpts.map(opt => (
                                  <button
                                    key={opt}
                                    type="button"
                                    className={`btn ${(eaAptChoices[ea.name] || aptOpts[0]) === opt ? 'btn--primary' : ''}`}
                                    style={{ fontSize: '0.72rem', padding: '2px 9px' }}
                                    onClick={() => setEaAptChoices(prev => ({ ...prev, [ea.name]: opt }))}
                                  >
                                    {opt}
                                  </button>
                                ))}
                                {outcome && outcome.xpBonus > 0 ? (
                                  <span style={{ color: '#86efac', fontWeight: 600 }}>
                                    (Already have {aptOpts.join(' & ')} + all associated Aptitudes → +{outcome.xpBonus} XP!)
                                  </span>
                                ) : outcome?.note ? (
                                  <span style={{ color: '#fcd34d' }}>({outcome.note})</span>
                                ) : null}
                              </div>
                              {outcome && outcome.assocOptions.length > 1 && (
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', paddingLeft: 10 }}>
                                  <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                                    Associated Aptitude ({outcome.assocSource}):
                                  </span>
                                  {outcome.assocOptions.map(assoc => (
                                    <button
                                      key={assoc}
                                      type="button"
                                      className={`btn ${outcome.grantedAptitude === assoc ? 'btn--primary' : ''}`}
                                      style={{ fontSize: '0.72rem', padding: '2px 9px' }}
                                      onClick={() => setEaAptManual(prev => ({ ...prev, [ea.name]: assoc }))}
                                    >
                                      {assoc}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Traits */}
                    {ea.traits && (
                      <div style={{ fontSize: '0.7rem', marginBottom: 'var(--space-xs)' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Traits: </span>
                        {ea.traits}
                      </div>
                    )}

                    {/* Other Changes */}
                    {ea.otherChanges && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-xs)' }}>
                        {ea.otherChanges}
                      </div>
                    )}

                    {/* Arrested Development */}
                    {ea.arrestedDevelopment && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-danger, #ef4444)', marginBottom: 'var(--space-xs)' }}>
                        ⛔ {ea.arrestedDevelopment}
                      </div>
                    )}

                    {/* Expanded skill/talent choices (only when selected) */}
                    {isSelected && (
                      <div style={{ marginTop: 'var(--space-xs)', paddingTop: 'var(--space-xs)', borderTop: '1px solid var(--border-color)' }}>
                        {/* Auto skills */}
                        {parsedEaSkills.auto.length > 0 && (
                          <div style={{ marginBottom: 'var(--space-xs)' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Skills (Auto):</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {parsedEaSkills.auto.map((s, idx) => (
                                <span key={idx} className="badge" style={{ fontSize: '0.7rem' }}>{s}</span>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Skill choices */}
                        {parsedEaSkills.choices.map((opts, i) => (
                          <div key={`ea-sk-${i}`} style={{ marginBottom: 'var(--space-xs)' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Choose skill:</div>
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              {opts.map(opt => (
                                <button key={opt}
                                  className={`btn ${(eaSkillChoices[ea.name] || {})[i] === opt ? 'btn--primary' : ''}`}
                                  style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                                  onClick={() => setEaSkillChoices({
                                    ...eaSkillChoices,
                                    [ea.name]: { ...(eaSkillChoices[ea.name] || {}), [i]: opt }
                                  })}>
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                        {/* Auto talents */}
                        {parsedEaTalents.auto.length > 0 && (
                          <div style={{ marginBottom: 'var(--space-xs)' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Talents (Auto):</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {parsedEaTalents.auto.map((t, idx) => (
                                <span key={idx} className="badge" style={{ fontSize: '0.7rem' }}>{t}</span>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Talent choices */}
                        {parsedEaTalents.choices.map((opts, i) => (
                          <div key={`ea-tal-${i}`} style={{ marginBottom: 'var(--space-xs)' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Choose talent:</div>
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              {opts.map(opt => (
                                <button key={opt}
                                  className={`btn ${(eaTalentChoices[ea.name] || {})[i] === opt ? 'btn--primary' : ''}`}
                                  style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                                  title={getTalentDescription(opt)}
                                  onClick={() => setEaTalentChoices({
                                    ...eaTalentChoices,
                                    [ea.name]: { ...(eaTalentChoices[ea.name] || {}), [i]: opt }
                                  })}>
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Step 5: Characteristics */}
      {step === 5 && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Enter Characteristics</h2>
          <p style={{ fontSize: '0.8rem', color: isMigrationMode ? '#38bdf8' : 'var(--text-secondary)', marginBottom: 'var(--space-sm)' }}>
            {isMigrationMode
              ? '🔄 Migration Mode: Enter your current Roll20 characteristic values directly. Automatic Regiment, Divination, Gender, Gene-Enhanced, and Elite Advance stat modifiers are NOT added.'
              : 'Roll characteristics or allocate 160 points (burning 1 Fate Point). Regiment modifiers (+3 WS/BS/AG/INT, +5 S) are applied automatically.'}
          </p>
          
          <div style={{ display: 'flex', gap: 'var(--space-sm)', marginBottom: 'var(--space-md)', flexWrap: 'wrap' }}>
            <button className="btn btn--secondary" style={{ flex: 1, minWidth: 160 }} onClick={rollCharacteristics}>
              {statBlocks.length > 0 ? "🎲 View / Edit Rolls" : "🎲 Roll Characteristics"}
            </button>
            <button
              className={`btn ${burnedFateForPointBuy ? 'btn--primary' : 'btn--secondary'}`}
              style={{ flex: 1, minWidth: 160 }}
              onClick={() => {
                // Ensure homeworld minus stat starts at >= 25 so final is >= 22
                const getAbbrev = (fullName: string | undefined) => {
                  const match = Object.entries(CHAR_FULL).find(([_, v]) => v === fullName);
                  return match ? match[0] : null;
                };
                const minusAbbrev = getAbbrev(selHomeworld?.charMinus);
                const plusAbbrevs = [selHomeworld?.charPlus1, selHomeworld?.charPlus2].map(getAbbrev).filter(Boolean) as string[];
                setPointBuyStats(prev => {
                  const next = { ...prev };
                  CHAR_ABBREVS.forEach(a => {
                    const minVal = minusAbbrev === a ? 25 : 22;
                    const maxVal = plusAbbrevs.includes(a) ? 37 : 40;
                    next[a] = Math.max(minVal, Math.min(maxVal, next[a] || 22));
                  });
                  return next;
                });
                setShowPointBuyModal(true);
              }}
            >
              {burnedFateForPointBuy ? '🔥 Edit Point Allocation (-1 Fate)' : '🔥 Allocate Points (Burn 1 Fate)'}
            </button>
          </div>

          {psykerWithoutMystic && !wpMeetsRequirement && (
            <div style={{
              fontSize: '0.8rem', padding: 'var(--space-sm)', marginBottom: 'var(--space-sm)',
              borderRadius: 'var(--radius-md, 8px)', border: '1px solid var(--color-danger, #ef4444)',
              background: 'rgba(239, 68, 68, 0.08)', color: 'var(--color-danger, #ef4444)'
            }}>
              ⚠ <strong>Psyker Requirement:</strong> Willpower must be at least 40 (currently {charStats['WP'] || 0})
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-sm)', marginBottom: 'var(--space-lg)' }}>
            {CHAR_ABBREVS.map(abbrev => (
              <label key={abbrev} className="stat-edit-form__label" style={{ textAlign: 'center' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{abbrev}</span>
                <input
                  className="input"
                  type="number"
                  disabled={!isMigrationMode}
                  title={!isMigrationMode ? 'Use Roll Characteristics or Allocate Points above (manual entry is only enabled in Migration Mode)' : undefined}
                  style={{
                    textAlign: 'center',
                    opacity: !isMigrationMode ? 0.85 : 1,
                    cursor: !isMigrationMode ? 'not-allowed' : undefined,
                  }}
                  value={charStats[abbrev] !== undefined ? charStats[abbrev] : ''}
                  placeholder="00"
                  onChange={e => {
                    if (!isMigrationMode) return;
                    const raw = e.target.value;
                    setCharStats(prev => {
                      const next = { ...prev };
                      if (raw === '') delete next[abbrev];
                      else next[abbrev] = parseInt(raw, 10) || 0;
                      return next;
                    });
                  }}
                />
              </label>
            ))}
          </div>

          <h2 style={{ marginBottom: 'var(--space-sm)' }}>Fate & Wounds</h2>
          <div style={{ display: 'flex', gap: 'var(--space-md)', marginBottom: 'var(--space-sm)', flexWrap: 'wrap' }}>
            {/* Fate */}
            <div style={{ flex: 1, minWidth: 190 }}>
              <div className="stat-edit-form__label">Fate (Base: {selHomeworld?.fate}, Blessing on {selHomeworld?.blessing})</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn" disabled={rolledFate !== null} onClick={() => {
                  if (rolledFate !== null) return;
                  const base = parseInt(String(selHomeworld?.fate ?? ''), 10) || 0;
                  const threshold = parseInt(String(selHomeworld?.blessing ?? '').replace(/\D/g, ''), 10) || 8;
                  const d10 = Math.floor(Math.random() * 10) + 1;
                  const blessed = d10 >= threshold;
                  const total = base + (blessed ? 1 : 0);
                  setRolledFate(total);
                  setFateRollDetails({ d10, threshold, blessed, base, total });
                  setFateManual('');
                }}>{fateRollDetails ? `d10: ${fateRollDetails.d10}` : (rolledFate !== null ? `Total: ${rolledFate}` : 'Roll 1d10')}</button>
                <input
                  className="input"
                  type="number"
                  disabled={!isMigrationMode}
                  title={!isMigrationMode ? 'Use Roll 1d10 (manual entry is only enabled in Migration Mode)' : undefined}
                  style={{
                    width: 92,
                    minWidth: 84,
                    flexShrink: 0,
                    textAlign: 'center',
                    opacity: !isMigrationMode ? 0.85 : 1,
                    cursor: !isMigrationMode ? 'not-allowed' : undefined,
                  }}
                  placeholder={isMigrationMode ? 'Manual' : '—'}
                  value={fateManual !== '' ? fateManual : (rolledFate ?? '')}
                  onChange={e => { if (!isMigrationMode) return; setFateManual(e.target.value); }}
                />
              </div>
              {fateRollDetails && fateManual === '' && (
                <div style={{ fontSize: '0.72rem', marginTop: 4, color: fateRollDetails.blessed ? '#86efac' : 'var(--text-secondary)' }}>
                  {fateRollDetails.blessed
                    ? `✨ d10 (${fateRollDetails.d10} vs ${fateRollDetails.threshold}+) — Emperor's Blessing! Base ${fateRollDetails.base} + 1 = ${fateRollDetails.total} Total Fate`
                    : `🎲 d10 (${fateRollDetails.d10} vs ${fateRollDetails.threshold}+) — No bonus → Base ${fateRollDetails.base} Total Fate`}
                </div>
              )}
            </div>

            {/* Wounds */}
            <div style={{ flex: 1, minWidth: 180 }}>
              <div className="stat-edit-form__label">Wounds ({selHomeworld?.wounds})</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn" disabled={rolledWounds !== null} onClick={() => {
                  if (rolledWounds !== null) return;
                  const wStr = String(selHomeworld?.wounds || '8+1d5').trim();
                  const match = wStr.match(/(\d+)\s*\+\s*1d(\d+)/i);
                  const base = match ? parseInt(match[1], 10) : (parseInt(wStr, 10) || 8);
                  const die = match ? parseInt(match[2], 10) : 5;
                  const roll = Math.floor(Math.random() * die) + 1;
                  const total = base + roll;
                  setRolledWounds(total);
                  setWoundsRollDetails({ die, roll, base, total });
                  setWoundsManual('');
                }}>{woundsRollDetails ? `1d${woundsRollDetails.die}: ${woundsRollDetails.roll}` : (rolledWounds !== null ? `Total: ${rolledWounds}` : 'Roll 1d5')}</button>
                <input
                  className="input"
                  type="number"
                  disabled={!isMigrationMode}
                  title={!isMigrationMode ? 'Use Roll 1d5 (manual entry is only enabled in Migration Mode)' : undefined}
                  style={{
                    width: 92,
                    minWidth: 84,
                    flexShrink: 0,
                    textAlign: 'center',
                    opacity: !isMigrationMode ? 0.85 : 1,
                    cursor: !isMigrationMode ? 'not-allowed' : undefined,
                  }}
                  placeholder={isMigrationMode ? 'Manual' : '—'}
                  value={woundsManual !== '' ? woundsManual : (rolledWounds ?? '')}
                  onChange={e => { if (!isMigrationMode) return; setWoundsManual(e.target.value); }}
                />
              </div>
              {woundsRollDetails && woundsManual === '' && (
                <div style={{ fontSize: '0.72rem', marginTop: 4, color: 'var(--text-secondary)' }}>
                  🎲 Base {woundsRollDetails.base} + 1d{woundsRollDetails.die} ({woundsRollDetails.roll}) = <strong>{woundsRollDetails.total} Total Wounds</strong>
                  {!isMigrationMode && gender === 'Female' && ` (−1 Female at Review → ${woundsRollDetails.total - 1})`}
                </div>
              )}
            </div>

            {/* Insanity (Psycho-Indoctrination Trauma 1d10+5 for all characters, cumulative) */}
            <div style={{ flex: 1, minWidth: 210 }}>
              <div className="stat-edit-form__label">
                Insanity (1d10+5 Psycho-Indoctrination{selHomeworld?.special?.toLowerCase().includes('insanity') ? ' + Homeworld' : ''}, cumulative)
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn" onClick={() => {
                  const roll = Math.floor(Math.random() * 10) + 1;
                  setRolledInsanity(prev => (prev ?? 0) + 5 + roll);
                  setInsanityManual('');
                }}>{rolledInsanity !== null ? '+ Roll 1d10+5' : 'Roll 1d10+5'}</button>
                <input
                  className="input"
                  type="number"
                  disabled={!isMigrationMode}
                  title={!isMigrationMode ? 'Use Roll 1d10+5 (manual entry is only enabled in Migration Mode)' : undefined}
                  style={{
                    width: 92,
                    minWidth: 84,
                    flexShrink: 0,
                    textAlign: 'center',
                    opacity: !isMigrationMode ? 0.85 : 1,
                    cursor: !isMigrationMode ? 'not-allowed' : undefined,
                  }}
                  placeholder={isMigrationMode ? 'Manual' : '—'}
                  value={insanityManual !== '' ? insanityManual : (rolledInsanity ?? '')}
                  onChange={e => { if (!isMigrationMode) return; setInsanityManual(e.target.value); }}
                />
              </div>
            </div>

            {/* Psyker Psychic Potential (PR Potential) */}
            {selectedEliteAdvances.includes('Psyker') && (() => {
              const isSanctionedPreview = Boolean(selBackground?.name?.includes('Telepathica'));
              const minPot = (isSanctionedPreview ? 2 : 1) + (hwAltActive && hwAlt?.psyRatingBonus ? hwAlt.psyRatingBonus : 0);
              const curPot = Math.max(minPot, psychicPotential);
              const baseFatePreview = (fateManual ? parseInt(fateManual, 10) : (rolledFate ?? (parseInt(selHomeworld?.fate) || 0)))
                + (burnedFateForDivination ? -1 : 0)
                + (burnedFateForPointBuy ? -1 : 0);
              const fateAfterPr5 = baseFatePreview - 1;
              return (
                <div style={{ flex: 1, minWidth: 190 }}>
                  <div className="stat-edit-form__label" style={{ color: '#c4b5fd' }}>
                    PR Potential (Max Base PR)
                  </div>
                  <select
                    className="input"
                    value={curPot}
                    onChange={e => setPsychicPotential(Math.max(minPot, parseInt(e.target.value, 10) || 4))}
                  >
                    {[1, 2, 3, 4, 5].map(p => (
                      <option key={p} value={p} disabled={p < minPot}>
                        {p === 4
                          ? 'PR Potential 4 (Standard Max)'
                          : p === 5
                            ? 'PR Potential 5 (Burns 1 Fate Point)'
                            : `PR Potential ${p}${p < minPot ? ` (below starting PR ${minPot})` : ''}`}
                      </option>
                    ))}
                  </select>
                  {curPot === 5 && (
                    <div style={{ fontSize: '0.7rem', color: (isMigrationMode && fateManual.trim() !== '') ? '#38bdf8' : (fateAfterPr5 < 1 ? '#f87171' : '#fbbf24'), marginTop: 4 }}>
                      {isMigrationMode && fateManual.trim() !== ''
                        ? '🔄 Migration Mode: Manual Fate Points will be saved as entered (no additional PR5 Fate burn).'
                        : fateAfterPr5 < 1
                          ? `⚠️ Burning 1 Fate Point leaves ${Math.max(0, fateAfterPr5)} Max Fate (check Fate roll/burns).`
                          : `🔥 PR Potential 5 burns 1 Fate Point (${baseFatePreview} → ${fateAfterPr5} Max Fate).`}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Rogue Psyker Corruption (conditionally shown) */}
            {selectedEliteAdvances.includes('Psyker') && !selBackground?.name?.includes('Telepathica') && (
              <div style={{ flex: 1, minWidth: 190 }}>
                <div className="stat-edit-form__label" style={{ color: 'var(--color-danger, #ef4444)' }}>Corruption (3d5, cumulative)</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button className="btn btn--danger" style={{ padding: '0.4rem 0.6rem' }} onClick={() => {
                    const roll = (Math.floor(Math.random() * 5) + 1) + (Math.floor(Math.random() * 5) + 1) + (Math.floor(Math.random() * 5) + 1);
                    setRolledRogueCorruption(prev => (prev ?? 0) + roll);
                    setRogueCorruptionManual('');
                  }}>{rolledRogueCorruption !== null ? '+ Roll 3d5' : 'Roll 3d5'}</button>
                  <input
                    className="input"
                    type="number"
                    disabled={!isMigrationMode}
                    title={!isMigrationMode ? 'Use Roll 3d5 (manual entry is only enabled in Migration Mode)' : undefined}
                    style={{
                      width: 92,
                      minWidth: 84,
                      flexShrink: 0,
                      textAlign: 'center',
                      opacity: !isMigrationMode ? 0.85 : 1,
                      cursor: !isMigrationMode ? 'not-allowed' : undefined,
                    }}
                    placeholder={isMigrationMode ? 'Manual' : '—'}
                    value={rogueCorruptionManual !== '' ? rogueCorruptionManual : (rolledRogueCorruption ?? '')}
                    onChange={e => { if (!isMigrationMode) return; setRogueCorruptionManual(e.target.value); }}
                  />
                </div>
              </div>
            )}
          </div>

          {!isMigrationMode && !resourcesRolled && (
            <div style={{ fontSize: '0.76rem', color: '#fbbf24', marginTop: 6 }}>
              ⚠ Roll required before continuing:{' '}
              {[
                rolledFate === null ? 'Fate' : null,
                rolledWounds === null ? 'Wounds' : null,
                rolledInsanity === null ? 'Insanity' : null,
                isRoguePsykerStep5 && rolledRogueCorruption === null ? 'Corruption' : null,
              ].filter(Boolean).join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Step 6: Divination */}
      {step === 6 && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-sm)' }}>Divination</h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>
            {isMigrationMode
              ? '🔄 Migration Mode: Select your existing Divination from Roll20 below — no Fate Point will be burned.'
              : 'Roll 1d100 to receive your prophecy. You may choose to burn 1 Fate Point to select your divination instead.'}
          </p>

          {!divinationRolled ? (
            <div style={{ display: 'flex', gap: 'var(--space-sm)', alignItems: 'center', flexWrap: 'wrap' }}>
              {!isMigrationMode && (
                <button className="btn btn--primary" onClick={() => {
                  const roll = Math.floor(Math.random() * 100) + 1;
                  const div = divinationsData.find(d => roll >= d.min && roll <= d.max);
                  if (div) {
                    setDivinationRolled(div);
                    setDivinationRollValue(roll);
                  }
                }}>Roll 1d100</button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: isMigrationMode ? 1 : undefined }}>
                <select className="input" onChange={e => {
                  if (!e.target.value) return;
                  const div = divinationsData.find(d => d.rangeString === e.target.value);
                  if (div) {
                    setDivinationRolled(div);
                    setBurnedFateForDivination(!isMigrationMode);
                  }
                }} value="">
                  <option value="">
                    {isMigrationMode ? 'Select your existing Divination (free)...' : 'Burn 1 Fate Point to choose...'}
                  </option>
                  {divinationsData.map(d => (
                    <option key={d.rangeString} value={d.rangeString}>{d.rangeString}: {d.prophecy}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div style={{ padding: 'var(--space-md)', background: 'rgba(139, 92, 246, 0.08)', borderRadius: 'var(--radius-md)', border: '1px solid var(--theme-color)' }}>
              <h3 style={{ marginBottom: 'var(--space-xs)', color: 'var(--theme-color)' }}>{divinationRolled.rangeString} - {divinationRolled.prophecy}</h3>
              <p style={{ fontSize: '0.85rem', marginBottom: 'var(--space-md)' }}>{divinationRolled.effect}</p>
              
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-md)', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: '0.8rem', color: burnedFateForDivination ? 'var(--color-warning, #f59e0b)' : 'var(--text-secondary)', fontWeight: 600 }}>
                  {burnedFateForDivination
                    ? '⚠ You burned 1 Fate Point to choose this divination.'
                    : divinationRollValue !== null
                      ? `🎲 Rolled 1d100: ${divinationRollValue} (locked)`
                      : isMigrationMode
                        ? '🔄 Selected for Migration Mode'
                        : '🔒 Divination locked'}
                </div>
                {isMigrationMode && (
                  <button className="btn" style={{ fontSize: '0.75rem' }} onClick={() => {
                    setDivinationRolled(null);
                    setDivinationRollValue(null);
                    setBurnedFateForDivination(false);
                    setDivinationChoicesState({});
                  }}>Change Selection</button>
                )}
              </div>

              <div style={{ marginTop: 'var(--space-md)', paddingTop: 'var(--space-md)', borderTop: '1px solid var(--border-color)' }}>
                <h4 style={{ marginBottom: 'var(--space-sm)' }}>Automated Mechanical Effects</h4>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)' }}>
                  This divination's mechanics have been automatically applied to your character sheet.
                </p>
                {parsedDiv && parsedDiv.choices.length > 0 && (
                  <div style={{ marginTop: 'var(--space-md)' }}>
                    <h5 style={{ marginBottom: 'var(--space-xs)' }}>Make a Choice:</h5>
                    {parsedDiv.choices.map((choice: any) => (
                      <div key={choice.id} style={{ marginBottom: 'var(--space-sm)' }}>
                        <select 
                          className="input" 
                          value={divinationChoicesState[choice.id] || 0}
                          onChange={(e) => setDivinationChoicesState(prev => ({ ...prev, [choice.id]: parseInt(e.target.value) }))}
                        >
                          {choice.options.map((opt: any, idx: number) => (
                            <option key={idx} value={idx}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 7: Kit */}
      {step === 7 && (() => {
        const standardKitItems: { name: string; label: string }[] = [
          { name: 'Flak Helmet', label: 'Flak Helmet (Common)' },
          { name: 'Flak Vest', label: 'Flak Vest (Common)' },
          { name: 'Backpack', label: 'Backpack' },
          { name: 'Field Suture', label: 'Field Suture' },
          { name: 'Filtration Plugs', label: 'Filtration Plugs (Poor)' },
          { name: 'Injector with Stimm', label: 'Injector with Stimm' },
          { name: 'Photo-visor', label: 'Photo-visor' },
          { name: 'G-1289 Shock Collar', label: 'G-1289 Shock Collar' },
          { name: 'G-1289 Field Uniform', label: 'G-1289 Field Uniform' },
          { name: 'Micro-bead', label: 'Micro-bead (Poor)' },
          { name: "Prisoners' Jumpsuit", label: "Prisoners' Jumpsuit (Poor)" },
          { name: 'Ration Packs', label: 'Ration Packs (x3)' },
          { name: 'Stablight', label: 'Stablight' },
          { name: 'Cognomen Barcode', label: 'Cognomen Barcode' },
          ...(!isOgryn ? [
            { name: 'G-1289 Munitorum Manual', label: 'G-1289 Munitorum Manual' },
            { name: "G-1289 Operative's Uplifting Primer", label: "G-1289 Operative's Uplifting Primer" },
          ] : []),
          ...(selectedEliteAdvances.includes('Psyker') ? [
            { name: 'Psy Focus', label: 'Psy Focus' },
          ] : []),
        ];

        const selectAllKit = () => {
          setKitIncludeRanged(true);
          setKitIncludeMelee(true);
          setKitIncludeGrenades(true);
          const next: Record<string, boolean> = {};
          for (const item of standardKitItems) next[item.name] = true;
          setKitSelectedItems(next);
        };

        const deselectAllKit = () => {
          setKitIncludeRanged(false);
          setKitIncludeMelee(false);
          setKitIncludeGrenades(false);
          const next: Record<string, boolean> = {};
          for (const item of standardKitItems) next[item.name] = false;
          setKitSelectedItems(next);
        };

        return (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Kit Assignment</h2>
          {isMigrationMode && (
            <div
              style={{
                marginBottom: 'var(--space-md)',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: 'rgba(56, 189, 248, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#38bdf8' }}>
                  🔄 Select which pieces will go to your kit
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  Keep the Reprobate starter pieces you still own and uncheck anything you&apos;ve replaced or lost.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn--secondary" style={{ fontSize: '0.72rem', padding: '4px 10px' }} onClick={selectAllKit}>
                  Select All
                </button>
                <button type="button" className="btn btn--secondary" style={{ fontSize: '0.72rem', padding: '4px 10px' }} onClick={deselectAllKit}>
                  Deselect All
                </button>
              </div>
            </div>
          )}
          {!isMigrationMode && (
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>
              As a newly minted Reprobate, you are issued standard gear. Choose your preferred weapons below.
            </p>
          )}

          <div style={{ marginBottom: 'var(--space-lg)' }}>
            <label className="stat-edit-form__label" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: isMigrationMode ? 'pointer' : undefined }}>
              {isMigrationMode && (
                <input
                  type="checkbox"
                  checked={kitIncludeRanged}
                  onChange={e => setKitIncludeRanged(e.target.checked)}
                />
              )}
              <span>Ranged Weapon</span>
            </label>
            {isOgryn ? (
              <div style={{ fontSize: '0.85rem', padding: '12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', opacity: isMigrationMode && !kitIncludeRanged ? 0.45 : 1 }}>
                <strong>Melee Attached Ripper Gun</strong> <span style={{ opacity: 0.6 }}>(Ogryn Standard Issue)</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: isMigrationMode && !kitIncludeRanged ? 0.45 : 1 }}>
                {['Stub Automatic', 'Stub Carbine', 'Double Barrel Shotgun', 'Shotgun', 'Heavy Stubber'].map(w => (
                  <label key={w} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: isMigrationMode && !kitIncludeRanged ? 'not-allowed' : 'pointer' }}>
                    <input
                      type="radio"
                      name="kitRanged"
                      value={w}
                      disabled={isMigrationMode && !kitIncludeRanged}
                      checked={kitRangedChoice === w}
                      onChange={(e) => setKitRangedChoice(e.target.value)}
                    />
                    {w} <span style={{ opacity: 0.6 }}>{w === 'Heavy Stubber' ? '(Poor, w/ Red Dot Laser, Silencer)' : '(Common, w/ Red Dot Laser, Silencer)'}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div style={{ marginBottom: 'var(--space-lg)' }}>
            <label className="stat-edit-form__label" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: isMigrationMode ? 'pointer' : undefined }}>
              {isMigrationMode && (
                <input
                  type="checkbox"
                  checked={kitIncludeMelee}
                  onChange={e => setKitIncludeMelee(e.target.checked)}
                />
              )}
              <span>Melee Weapon</span>
            </label>
            <select
              className="input"
              value={kitMeleeChoice}
              disabled={isMigrationMode && !kitIncludeMelee}
              onChange={(e) => setKitMeleeChoice(e.target.value)}
              style={{ width: '100%', maxWidth: 300, opacity: isMigrationMode && !kitIncludeMelee ? 0.45 : 1 }}
            >
              <option value="">-- Choose Melee Weapon --</option>
              <option value="Knife (Mono)">Knife (Mono)</option>
              {['Axe', 'Brass Knuckles', "Cat o' Nine Tails", 'Entrenching Tool', 'Knife', 'Light Shield', 'Punch/Push Dagger', 'Shield', 'Short Sword', 'Spear', 'Staff', 'Sword', 'Truncheon', 'Warknife'].map(w => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </div>

          {!isOgryn && (
            <div style={{ marginBottom: 'var(--space-lg)' }}>
              <label className="stat-edit-form__label" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: isMigrationMode ? 'pointer' : undefined }}>
                {isMigrationMode && (
                  <input
                    type="checkbox"
                    checked={kitIncludeGrenades}
                    onChange={e => setKitIncludeGrenades(e.target.checked)}
                  />
                )}
                <span>Grenades</span>
              </label>
              <div style={{ display: 'flex', gap: 16, opacity: isMigrationMode && !kitIncludeGrenades ? 0.45 : 1 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: isMigrationMode && !kitIncludeGrenades ? 'not-allowed' : 'pointer' }}>
                  <input
                    type="radio"
                    name="kitGrenade"
                    value="Frag"
                    disabled={isMigrationMode && !kitIncludeGrenades}
                    checked={kitGrenadeChoice === 'Frag'}
                    onChange={() => setKitGrenadeChoice('Frag')}
                  />
                  Frag Grenades (x2)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: isMigrationMode && !kitIncludeGrenades ? 'not-allowed' : 'pointer' }}>
                  <input
                    type="radio"
                    name="kitGrenade"
                    value="Stun"
                    disabled={isMigrationMode && !kitIncludeGrenades}
                    checked={kitGrenadeChoice === 'Stun'}
                    onChange={() => setKitGrenadeChoice('Stun')}
                  />
                  Stun Grenades (x2)
                </label>
              </div>
            </div>
          )}

          <div>
            <div className="stat-edit-form__label">
              {isMigrationMode ? 'Standard Issue Armor & Gear (Check items to include)' : 'Standard Issue Gear (Auto-Granted)'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px', fontSize: '0.8rem', opacity: isMigrationMode ? 1 : 0.8 }}>
              {standardKitItems.map(item => {
                const checked = kitSelectedItems[item.name] !== false;
                return isMigrationMode ? (
                  <label key={item.name} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', opacity: checked ? 1 : 0.45 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={e => setKitSelectedItems(prev => ({ ...prev, [item.name]: e.target.checked }))}
                    />
                    <span>{item.label}</span>
                  </label>
                ) : (
                  <div key={item.name}>✓ {item.label}</div>
                );
              })}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Step 8: Review */}
      {step === 8 && (
        <div>
          <h2 style={{ marginBottom: 'var(--space-md)' }}>Review</h2>
          <div style={{ fontSize: '0.85rem' }}>
            <div className="skill-row"><strong>Name:</strong> <span style={{ marginLeft: 8 }}>{charName}</span></div>
            <div className="skill-row"><strong>Homeworld:</strong> <span style={{ marginLeft: 8 }}>
              {selHomeworld?.variant === '-' ? selHomeworld?.name : `${selHomeworld?.name} — ${selHomeworld?.variant}`}
            </span></div>
            <div className="skill-row"><strong>Background:</strong> <span style={{ marginLeft: 8 }}>{selBackground?.name}</span></div>
            <div className="skill-row"><strong>Role:</strong> <span style={{ marginLeft: 8 }}>{selRole?.name}</span></div>
            {selectedEliteAdvances.length > 0 && (
              <div className="skill-row"><strong>Elite Advances:</strong> <span style={{ marginLeft: 8 }}>
                {selectedEliteAdvances.join(', ')}
              </span></div>
            )}
            {hwAltActive && (
              <div className="skill-row" style={{ color: 'var(--color-warning, #f59e0b)' }}>
                <strong>⚡ Alternate Path:</strong> <span style={{ marginLeft: 8 }}>
                  {hwAlt.advanceName} — Talents: {hwAlt.talents || 'None'}
                  {hwAlt.psyRatingBonus > 0 && ` · PR +${hwAlt.psyRatingBonus}`}
                </span>
              </div>
            )}
            {(() => {
              let previewNqh = 0;
              const previewSources: string[] = [];
              if (selHomeworld?.special && !(selHomeworld.variant === 'Black Ship' && hwAltActive)) {
                const m = selHomeworld.special.match(/not\s+quite\s+human\s*\(\+?(\d+)\)/i);
                if (m) {
                  const n = Math.max(1, parseInt(m[1], 10));
                  previewNqh += n;
                  previewSources.push(`Homeworld (+${n})`);
                }
              }
              if (isGeneEnhanced) {
                const n = geUnnatural1 && geUnnatural1 === geUnnatural2 ? 2 : 1;
                previewNqh += n;
                previewSources.push(`Gene-Enhanced (+${n})`);
              } else if (selBackground?.traits) {
                const bgParts = selBackground.traits.split(',').map((s: string) => s.trim());
                for (const rawP of bgParts) {
                  const p = (/\s+or\s+/i.test(rawP) && bgTraitChoice) ? bgTraitChoice : rawP;
                  const m = p.match(/^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i);
                  if (m) {
                    const n = m[1] ? Math.max(1, parseInt(m[1], 10)) : 1;
                    previewNqh += n;
                    previewSources.push(`${selBackground.name} (+${n})`);
                  }
                }
              }
              for (const eaName of selectedEliteAdvances) {
                const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
                if (ea?.traits) {
                  for (const p of ea.traits.split(',').map((s: string) => s.trim())) {
                    const m = p.match(/^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i);
                    if (m) {
                      const n = m[1] ? Math.max(1, parseInt(m[1], 10)) : 1;
                      previewNqh += n;
                      previewSources.push(`${eaName} (+${n})`);
                    }
                  }
                }
              }
              if (divinationRolled?.effect) {
                const m = divinationRolled.effect.match(/not\s+quite\s+human\s*\(\+?(\d+)\)/i);
                if (m) {
                  const n = Math.max(1, parseInt(m[1], 10));
                  previewNqh += n;
                  previewSources.push(`Divination (+${n})`);
                }
              }
              return previewNqh > 0 ? (
                <div className="skill-row">
                  <strong>Stacked Trait:</strong>{' '}
                  <span style={{ marginLeft: 8 }}>
                    Not Quite Human ({previewNqh})
                    <span style={{ opacity: 0.7, fontSize: '0.78rem', marginLeft: 6 }}>
                      [{previewSources.join(', ')}]
                    </span>
                  </span>
                </div>
              ) : null;
            })()}
            {(() => {
              const isPsykerReview = selectedEliteAdvances.includes('Psyker');
              const isSanctionedReview = Boolean(selBackground?.name?.includes('Telepathica'));
              const minPotReview = (isSanctionedReview ? 2 : 1) + (hwAltActive && hwAlt?.psyRatingBonus ? hwAlt.psyRatingBonus : 0);
              const effPotReview = isPsykerReview ? Math.max(minPotReview, psychicPotential) : 4;
              const burnedPr5Review = isPsykerReview && effPotReview === 5 && !(isMigrationMode && fateManual.trim() !== '');
              const baseFateVal = fateManual.trim() !== ''
                ? (parseInt(fateManual, 10) || 0)
                : (rolledFate ?? (parseInt(String(selHomeworld?.fate ?? ''), 10) || 0));
              const divFateMod = (isMigrationMode && fateManual.trim() !== '') ? 0 : (parsedDiv?.fate || 0);
              const reviewFinalFate = Math.max(0,
                baseFateVal
                + (burnedFateForDivination && !isMigrationMode ? -1 : 0)
                + (burnedFateForPointBuy && !isMigrationMode ? -1 : 0)
                + (burnedPr5Review ? -1 : 0)
                + divFateMod
              );
              const fateNotes: string[] = [];
              if (fateManual.trim() !== '') fateNotes.push(`Manual ${baseFateVal}`);
              else if (fateRollDetails) fateNotes.push(fateRollDetails.blessed ? `Base ${fateRollDetails.base} + 1 Blessing` : `Base ${fateRollDetails.base}`);
              else fateNotes.push(`Base ${baseFateVal}`);
              if (burnedFateForPointBuy && !isMigrationMode) fateNotes.push('−1 Point Buy');
              if (burnedFateForDivination && !isMigrationMode) fateNotes.push('−1 Divination');
              if (burnedPr5Review) fateNotes.push('−1 PR5');
              if (divFateMod !== 0) fateNotes.push(`${divFateMod > 0 ? '+' : ''}${divFateMod} Divination`);

              const manualWoundsActive = isMigrationMode && woundsManual.trim() !== '';
              const baseWoundsVal = woundsManual.trim() !== ''
                ? (parseInt(woundsManual, 10) || 0)
                : (rolledWounds ?? 10);
              const divWoundsMod = manualWoundsActive ? 0 : (parsedDiv?.wounds || 0);
              const femaleWoundsMod = (!manualWoundsActive && gender === 'Female') ? -1 : 0;
              let eaWoundsMod = 0;
              const eaWoundsNotes: string[] = [];
              if (!manualWoundsActive) {
                for (const eaName of selectedEliteAdvances) {
                  const ea = eliteAdvancesData.find((e: any) => e.name === eaName);
                  if (ea?.woundsMod) {
                    eaWoundsMod += ea.woundsMod;
                    eaWoundsNotes.push(`${ea.woundsMod > 0 ? '+' : ''}${ea.woundsMod} ${eaName}`);
                  }
                }
              }
              const reviewTotalWounds = baseWoundsVal + divWoundsMod + femaleWoundsMod + eaWoundsMod;
              const woundsNotes: string[] = [];
              if (woundsManual.trim() !== '') woundsNotes.push(`Manual ${baseWoundsVal}`);
              else if (woundsRollDetails) woundsNotes.push(`Base ${woundsRollDetails.base} + 1d${woundsRollDetails.die}: ${woundsRollDetails.roll}`);
              else woundsNotes.push(`Rolled ${baseWoundsVal}`);
              if (femaleWoundsMod !== 0) woundsNotes.push('−1 Female');
              if (divWoundsMod !== 0) woundsNotes.push(`${divWoundsMod > 0 ? '+' : ''}${divWoundsMod} Divination`);
              woundsNotes.push(...eaWoundsNotes);

              return (
                <>
                  <div className="skill-row">
                    <strong>Fate:</strong>{' '}
                    <span style={{ marginLeft: 8 }}>
                      {reviewFinalFate}
                      <span style={{ opacity: 0.65, fontSize: '0.78rem', marginLeft: 6 }}>({fateNotes.join(', ')})</span>
                    </span>
                  </div>
                  <div className="skill-row">
                    <strong>Wounds:</strong>{' '}
                    <span style={{ marginLeft: 8 }}>
                      {reviewTotalWounds}
                      <span style={{ opacity: 0.65, fontSize: '0.78rem', marginLeft: 6 }}>({woundsNotes.join(', ')})</span>
                    </span>
                  </div>
                </>
              );
            })()}
            {(insanityManual || rolledInsanity) && (
              <div className="skill-row"><strong>Insanity:</strong> <span style={{ marginLeft: 8 }}>{insanityManual || rolledInsanity}</span></div>
            )}
            {(rogueCorruptionManual || rolledRogueCorruption) && (
              <div className="skill-row" style={{ color: 'var(--color-danger)' }}><strong>Corruption:</strong> <span style={{ marginLeft: 8 }}>{rogueCorruptionManual || rolledRogueCorruption}</span></div>
            )}

            <div style={{ marginTop: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">Aptitudes</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {getAptitudes().map((a, i) => <span key={i} className="badge" style={{ fontSize: '0.75rem' }}>{a}</span>)}
              </div>
            </div>

            <div style={{ marginTop: 'var(--space-sm)' }}>
              <div className="stat-edit-form__label">
                {isMigrationMode
                  ? 'Characteristics (Migration Mode — no Regiment bonuses added)'
                  : 'Characteristics (including Regiment modifiers)'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CHAR_ABBREVS.map(a => {
                  let regMod = 0;
                  let geMod = 0;
                  if (!isMigrationMode) {
                    if (a === 'WS' || a === 'BS' || a === 'AG' || a === 'INT') regMod = 3;
                    if (a === 'S') regMod = 5;
                    if (isGeneEnhanced && GE_SCORE_BONUS_CHARS.has(a)) {
                      const isDoubled = geUnnatural1 === geUnnatural2;
                      const delta = isDoubled ? 10 : 5;
                      if (a === geUnnatural1 || (!isDoubled && a === geUnnatural2)) geMod += delta;
                      if (a === gePenaltyChar) geMod -= delta;
                    }
                  }
                  const totalMod = regMod + geMod;
                  return (
                    <span key={a} style={{ fontSize: '0.85rem' }}>
                      <strong>{a}</strong> {(charStats[a] || 0) + totalMod}
                      {totalMod !== 0 && (
                        <span style={{ opacity: 0.6, fontSize: '0.75rem', marginLeft: 4 }}>
                          ({totalMod > 0 ? `+${totalMod}` : totalMod})
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>

            {burnedFateForPointBuy && (
              <div className="skill-row" style={{ color: '#fcd34d', marginTop: 'var(--space-xs)' }}>
                <strong>🔥 Point Allocation:</strong> <span style={{ marginLeft: 8 }}>1 Fate Point burned for 160-point allocation</span>
              </div>
            )}

            {isMigrationMode && (
              <div
                style={{
                  marginTop: 'var(--space-md)',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md, 8px)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#38bdf8' }}>
                    🔄 Migration Mode — Current Total XP
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    Enter your character&apos;s current Total XP from Roll20 (leave blank for default starting XP).
                  </div>
                </div>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={50}
                  style={{ width: 120 }}
                  placeholder="e.g. 4500"
                  value={migrationTotalXp}
                  onChange={e => setMigrationTotalXp(e.target.value)}
                />
              </div>
            )}

            {/* "The Regiment and You" Package */}
            <div style={{ marginTop: 'var(--space-md)', padding: 'var(--space-md)', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.3)', borderRadius: 'var(--radius-md)' }}>
              <div className="stat-edit-form__label" style={{ color: 'var(--color-success, #22c55e)' }}>The Regiment and You (Reprobate-Class Operative Package)</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <strong style={{ color: 'var(--text-color)' }}>Characteristics:</strong>{' '}
                  {isMigrationMode
                    ? <span style={{ color: '#38bdf8' }}>Skipped in Migration Mode (current stats entered directly)</span>
                    : '+3 WS, +3 BS, +5 S, +3 AG, +3 INT'}
                </div>
                <div><strong style={{ color: 'var(--text-color)' }}>Skills (stack up to Rank 3 / +20):</strong> Athletics, Awareness (2 Ranks), Navigate (Surface), Stealth</div>

                {/* Regiment Aptitude Choice */}
                {(() => {
                  const aptRes = computeAptitudeResolution();
                  const curApts = aptRes.apts;
                  const regOutcome = resolveRegimentAptitude(curApts, regimentAptChoice, regimentAssocAptChoice, aptRes.forbidden);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {aptRes.advisories.length > 0 && (
                        <div style={{ fontSize: '0.74rem', color: '#fcd34d', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.4)', borderRadius: 6, padding: '6px 8px' }}>
                          {aptRes.advisories.map((msg, idx) => <div key={idx}>⚠️ {msg}</div>)}
                        </div>
                      )}
                      {aptRes.eaXpBonus > 0 && (
                        <div style={{ fontSize: '0.75rem', color: '#86efac', fontWeight: 600 }}>
                          ✨ Abhuman Duplicate Aptitude Bonus: +{aptRes.eaXpBonus} XP
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ color: 'var(--text-color)' }}>Starting Aptitude:</strong>
                        {(['Fieldcraft', 'Finesse'] as const).map(opt => {
                          const optForbidden = aptRes.forbidden.has(opt.toLowerCase());
                          return (
                            <button
                              key={opt}
                              className={`btn ${regimentAptChoice === opt && !optForbidden ? 'btn--primary' : ''}`}
                              style={{ fontSize: '0.75rem', padding: '3px 10px', opacity: optForbidden ? 0.45 : 1 }}
                              disabled={optForbidden}
                              title={optForbidden ? `${opt} is forbidden by Arrested Development` : undefined}
                              onClick={() => setRegimentAptChoice(opt)}
                            >
                              {opt}{optForbidden ? ' (Forbidden)' : ''}
                            </button>
                          );
                        })}
                        {regOutcome.xpBonus > 0 ? (
                          <span style={{ color: '#86efac', fontSize: '0.75rem' }}>
                            (Already have Fieldcraft, Finesse &amp; all associated Aptitudes: Perception, Agility, Ballistic Skill → +{regOutcome.xpBonus} XP!)
                          </span>
                        ) : regOutcome.note ? (
                          <span style={{ color: '#fcd34d', fontSize: '0.75rem' }}>({regOutcome.note})</span>
                        ) : null}
                      </div>
                      {regOutcome.assocOptions.length > 1 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingLeft: 12 }}>
                          <strong style={{ color: 'var(--text-color)', fontSize: '0.75rem' }}>
                            Associated Aptitude ({regOutcome.assocSource}):
                          </strong>
                          {regOutcome.assocOptions.map(assoc => (
                            <button
                              key={assoc}
                              className={`btn ${regOutcome.grantedAptitude === assoc ? 'btn--primary' : ''}`}
                              style={{ fontSize: '0.74rem', padding: '2px 9px' }}
                              onClick={() => setRegimentAssocAptChoice(assoc)}
                            >
                              {assoc}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Regiment Talent Choice */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--text-color)' }}>Starting Talent Choice:</strong>
                  {(['Beast of Burden', 'Resistance (Exhaustion)'] as const).map(opt => (
                    <button
                      key={opt}
                      className={`btn ${regimentTalentChoice === opt ? 'btn--primary' : ''}`}
                      style={{ fontSize: '0.75rem', padding: '3px 10px' }}
                      onClick={() => setRegimentTalentChoice(opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                <div><strong style={{ color: 'var(--text-color)' }}>Other Talents:</strong> Combat Formation, Takedown, Weapon Training (Solid Projectile, Low-Tech)</div>
                <div>
                  <strong style={{ color: 'var(--text-color)' }}>Gear:</strong>{' '}
                  {(() => {
                    const regGear = [
                      'G-1289 Shock Collar',
                      'G-1289 Field Uniform',
                      ...(!selectedEliteAdvances.includes('Ogryn') ? ['G-1289 Munitorum Manual', "G-1289 Operative's Uplifting Primer"] : []),
                    ].filter(name => !isMigrationMode || kitSelectedItems[name] !== false);
                    return regGear.length > 0 ? regGear.join(', ') : <span style={{ opacity: 0.6 }}>None selected</span>;
                  })()}
                </div>
                <div>
                  <strong style={{ color: 'var(--text-color)' }}>Special Rules (added as Traits):</strong>{' '}
                  {REGIMENT_SPECIAL_RULES.map(r => r.name).join(', ')}
                </div>
              </div>
            </div>

            {/* Optional Starting Weapon Training Swaps (GM Approval) */}
            {(() => {
              const allStartingWT = new Set<string>([
                'Weapon Training (Solid Projectile)',
                'Weapon Training (Low-Tech)',
              ]);
              const scanForWT = (val?: string) => {
                if (!val) return;
                const m = val.match(/Weapon Training\s*\([^)]+\)/gi);
                if (m) m.forEach(x => allStartingWT.add(x));
              };
              expandedBgTalents.forEach(scanForWT);
              Object.values(bgTalentChoices).forEach(scanForWT);
              expandedHwTalents.forEach(scanForWT);
              Object.values(hwTalentChoices).forEach(scanForWT);
              scanForWT(roleTalentChoice);

              const wtList = Array.from(allStartingWT);
              return (
                <div style={{ marginTop: 'var(--space-md)', padding: 'var(--space-md)', background: 'rgba(245, 158, 11, 0.06)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 'var(--radius-md)' }}>
                  <div className="stat-edit-form__label" style={{ color: '#fcd34d' }}>
                    Starting Weapon Training Swaps (Optional — GM Approval Required)
                  </div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                    Players may request to change one or more starting Weapon Trainings for narrative reasons with GM approval. Any swaps are logged in the Chargen Audit Log.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {wtList.map(wtName => (
                      <div key={wtName} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                        <span style={{ minWidth: 210 }}>{wtName}</span>
                        <span>→</span>
                        <select
                          className="input"
                          style={{ width: 'auto', minWidth: 160, padding: '4px 8px', fontSize: '0.78rem' }}
                          value={wtSwaps[wtName] || ''}
                          onChange={e => setWtSwaps(prev => ({ ...prev, [wtName]: e.target.value }))}
                        >
                          <option value="">Keep Original</option>
                          {WEAPON_TRAINING_GROUPS.map(g => (
                            <option key={g} value={g}>Weapon Training ({g})</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'var(--space-lg)' }}>
        <button className="btn" onClick={step === 0 ? onCancel : () => setStep(step - 1)}>
          {step === 0 ? 'Cancel' : '← Back'}
        </button>
        {step < 8 ? (
          <button className="btn btn--primary" onClick={() => setStep(step + 1)}
            disabled={
              (step === 0 && (!charName.trim() || !gender || (gender === 'Male' && !genderChoice1) || (gender === 'Female' && (!genderChoice1 || !genderChoice2)))) ||
              (step === 1 && !step1Valid) ||
              (step === 2 && !step2Valid) ||
              (step === 3 && !step3Valid) ||
              (step === 4 && !step4Valid) ||
              (step === 5 && !step5Valid) ||
              (step === 6 && !divinationRolled) ||
              (step === 7 && !step7Valid)
            }>
            Next →
          </button>
        ) : (
          <button className="btn btn--primary" onClick={handleFinish}>
            Create Character
          </button>
        )}
      </div>

      {/* Point Allocation Modal (Burn 1 Fate Point, 160 pts, base 22, +/-3 Homeworld) */}
      {showPointBuyModal && (() => {
        const getAbbrev = (fullName: string | undefined) => {
          const match = Object.entries(CHAR_FULL).find(([_, v]) => v === fullName);
          return match ? match[0] : null;
        };
        const plusAbbrevs = [selHomeworld?.charPlus1, selHomeworld?.charPlus2].map(getAbbrev).filter(Boolean) as string[];
        const minusAbbrev = getAbbrev(selHomeworld?.charMinus);
        const allocStats = CHAR_ABBREVS;

        const totalSpent = allocStats.reduce((sum, a) => sum + pointBuyCostForValue(pointBuyStats[a] || 22), 0);
        const remaining = 160 - totalSpent;

        const nextStepCost = (cur: number) => {
          const next = cur + 1;
          if (next <= 25) return 1;
          if (next <= 30) return 2;
          if (next <= 35) return 3;
          return 4;
        };

        return (
          <div className="modal-overlay">
            <div className="modal-sheet" style={{ width: 640, maxWidth: '94vw' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-sm)' }}>
                <h2>🔥 Allocate Points (Burn 1 Fate Point)</h2>
                <button className="btn" onClick={() => setShowPointBuyModal(false)}>Cancel</button>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)' }}>
                Start at 22 in each characteristic with <strong>160 points</strong> (22–25: 1 pt · 26–30: 2 pts · 31–35: 3 pts · 36–40: 4 pts).
                Homeworld modifiers (+3 / –3) apply after allocation (22–40); <strong>INF</strong> then suffers the <strong>–20 Penal Soldier</strong> penalty.
              </p>

              <div style={{
                padding: '8px 12px',
                marginBottom: 'var(--space-md)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: remaining < 0 ? 'rgba(239, 68, 68, 0.14)' : 'rgba(34, 197, 94, 0.1)',
                border: `1px solid ${remaining < 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(34, 197, 94, 0.4)'}`,
              }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                  Points Remaining: <span style={{ color: remaining < 0 ? '#fca5a5' : '#86efac' }}>{remaining}</span> / 160
                </span>
                <span style={{ fontSize: '0.75rem', color: '#fcd34d' }}>Cost: Burn 1 Fate Point</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: 'var(--space-md)' }}>
                {allocStats.map(a => {
                  const isPlus = plusAbbrevs.includes(a);
                  const isMinus = minusAbbrev === a;
                  const hwMod = isPlus ? 3 : isMinus ? -3 : 0;
                  const minAlloc = isMinus ? 25 : 22;
                  const maxAlloc = isPlus ? 37 : 40;
                  const cur = pointBuyStats[a] || minAlloc;
                  const finalVal = a === 'INF' ? Math.max(0, cur + hwMod - 20) : cur + hwMod;
                  const upCost = nextStepCost(cur);
                  const canDec = cur > minAlloc;
                  const canInc = cur < maxAlloc && remaining >= upCost;

                  return (
                    <div key={a} style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      fontSize: '0.82rem',
                    }}>
                      <div style={{ minWidth: 135 }}>
                        <strong>{a}</strong>{' '}
                        {isPlus && <span style={{ color: '#86efac', fontSize: '0.72rem' }}>(+3 HW)</span>}
                        {isMinus && <span style={{ color: '#fca5a5', fontSize: '0.72rem' }}>(-3 HW)</span>}
                        {a === 'INF' && <span style={{ color: '#fca5a5', fontSize: '0.72rem' }}>(-20 Penal)</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          className="btn"
                          style={{ padding: '2px 10px', fontSize: '0.85rem' }}
                          disabled={!canDec}
                          onClick={() => setPointBuyStats(prev => ({ ...prev, [a]: cur - 1 }))}
                        >
                          −
                        </button>
                        <span style={{ minWidth: 28, textAlign: 'center', opacity: 0.8 }}>{cur}</span>
                        <button
                          className="btn"
                          style={{ padding: '2px 10px', fontSize: '0.85rem' }}
                          disabled={!canInc}
                          onClick={() => setPointBuyStats(prev => ({ ...prev, [a]: cur + 1 }))}
                          title={`Costs ${upCost} pt${upCost > 1 ? 's' : ''}`}
                        >
                          +
                        </button>
                      </div>
                      <div style={{ minWidth: 95, textAlign: 'right' }}>
                        Final: <strong>{finalVal}</strong>{' '}
                        <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>({pointBuyCostForValue(cur)} pts)</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-sm)' }}>
                <button className="btn" onClick={() => {
                  const reset: Record<string, number> = {};
                  allocStats.forEach(a => { reset[a] = minusAbbrev === a ? 25 : 22; });
                  setPointBuyStats(reset);
                }}>Reset</button>
                <button
                  className="btn btn--primary"
                  disabled={remaining < 0}
                  onClick={() => {
                    const applied: Record<string, number> = { ...charStats };
                    allocStats.forEach(a => {
                      const hwMod = plusAbbrevs.includes(a) ? 3 : minusAbbrev === a ? -3 : 0;
                      const val = (pointBuyStats[a] || 22) + hwMod;
                      applied[a] = a === 'INF' ? Math.max(0, val - 20) : val;
                    });
                    setCharStats(applied);
                    setRollerAppliedStats({ ...applied });
                    setBurnedFateForPointBuy(true);
                    setKeptRolledStats(false);
                    setShowPointBuyModal(false);
                  }}
                >
                  Confirm &amp; Burn 1 Fate Point
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showRollModal && (
        <div className="modal-overlay">
          <div className="modal-sheet" style={{ width: 800, maxWidth: '90vw' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-md)' }}>
              <h2>Roll Characteristics</h2>
              <button className="btn" onClick={() => setShowRollModal(false)}>Cancel</button>
            </div>

            {rollStep === 'choose' && (
              <div>
                <p style={{ marginBottom: 'var(--space-md)', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  Two stat-blocks have been generated. Select the one you prefer.
                </p>
                <div style={{ display: 'flex', gap: 'var(--space-md)' }}>
                  {statBlocks.map((block, i) => (
                    <div key={i} style={{ flex: 1, padding: 'var(--space-sm)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: 'var(--bg-card)', cursor: 'pointer', outline: chosenBlockIndex === i ? '2px solid var(--theme-color)' : 'none' }} onClick={() => setChosenBlockIndex(i)}>
                      <h3 style={{ textAlign: 'center', marginBottom: 'var(--space-sm)' }}>Stat Block {i + 1}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 8px' }}>
                        {CHAR_ABBREVS.map(a => {
                          const fullName = CHAR_FULL[a];
                          const isMinus = selHomeworld?.charMinus === fullName;
                          const isPlus = selHomeworld?.charPlus1 === fullName || selHomeworld?.charPlus2 === fullName;
                          return (
                            <div key={a} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', padding: '2px 4px', borderRadius: '4px', background: isPlus ? 'rgba(34, 197, 94, 0.1)' : isMinus ? 'rgba(239, 68, 68, 0.1)' : 'transparent' }}>
                              <span style={{ color: isPlus ? 'var(--color-success, #22c55e)' : isMinus ? 'var(--color-danger, #ef4444)' : 'inherit', fontWeight: isPlus || isMinus ? 600 : 'normal' }}>
                                {a} {isPlus ? '(+)' : isMinus ? '(-)' : ''}
                              </span>
                              <strong>{a === 'INF' ? block[a] : block[a] + 20} <span style={{ opacity: 0.5 }}>({block[a]})</span></strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                
                {chosenBlockIndex !== null && (() => {
                  const chosenBlock = statBlocks[chosenBlockIndex];
                  // INF is not a rolled characteristic (it's derived), so exclude it
                  const eligibleStats = CHAR_ABBREVS.filter(a => a !== 'INF');
                  return (
                    <>
                      {!rannicksMercyUsed && (
                        <div style={{
                          marginTop: 'var(--space-md)', padding: 'var(--space-md)',
                          background: 'rgba(180, 140, 20, 0.08)', border: '1px solid rgba(180, 140, 20, 0.4)',
                          borderRadius: 'var(--radius-md)'
                        }}>
                          <p style={{ fontSize: '0.85rem', marginBottom: 'var(--space-sm)', textAlign: 'center', color: 'rgba(220, 180, 50, 0.9)' }}>
                            <strong>⚜ Rannick&apos;s Mercy ⚜</strong>
                          </p>
                          {!rannicksMercyPending ? (
                            <>
                              <p style={{ fontSize: '0.8rem', marginBottom: 'var(--space-sm)', textAlign: 'center', color: 'var(--text-secondary)' }}>
                                You may re-roll ONE characteristic and keep whichever result you prefer. Select a characteristic to re-roll:
                              </p>
                              <div style={{ display: 'flex', justifyContent: 'center', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
                                {eligibleStats.map(a => (
                                  <button key={a} className="btn" style={{
                                    borderColor: 'rgba(180, 140, 20, 0.5)',
                                    color: 'rgba(220, 180, 50, 0.9)',
                                  }} onClick={() => {
                                    const plusStats = [selHomeworld?.charPlus1, selHomeworld?.charPlus2].filter(Boolean);
                                    const minusStats = [selHomeworld?.charMinus].filter(Boolean);
                                    const getAbbrev = (fullName: string | undefined) => {
                                      const match = Object.entries(CHAR_FULL).find(([_, v]) => v === fullName);
                                      return match ? match[0] : null;
                                    };
                                    const plusAbbrevs = plusStats.map(getAbbrev).filter(Boolean) as string[];
                                    const minusAbbrevs = minusStats.map(getAbbrev).filter(Boolean) as string[];
                                    
                                    let count = 2, keep = 2, keepHigh = true;
                                    if (plusAbbrevs.includes(a)) { count = 3; keepHigh = true; }
                                    else if (minusAbbrevs.includes(a)) { count = 3; keepHigh = false; }
                                    
                                    const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * 10) + 1);
                                    rolls.sort((x, y) => x - y);
                                    const kept = keepHigh ? rolls.slice(-keep) : rolls.slice(0, keep);
                                    const newRoll = kept.reduce((sum, val) => sum + val, 0);
                                    const oldRoll = chosenBlock[a];

                                    setRannicksMercyPending({ blockIndex: chosenBlockIndex, abbrev: a, oldRoll, newRoll });
                                  }}>
                                    {a} ({chosenBlock[a] + 20})
                                  </button>
                                ))}
                              </div>
                            </>
                          ) : (
                            <div style={{ textAlign: 'center' }}>
                              <p style={{ fontSize: '0.82rem', marginBottom: 'var(--space-sm)', color: 'var(--text-primary)' }}>
                                Re-rolled <strong>{rannicksMercyPending.abbrev}</strong>: Original <strong>{rannicksMercyPending.oldRoll + 20}</strong> ({rannicksMercyPending.oldRoll}) vs. New Roll <strong>{rannicksMercyPending.newRoll + 20}</strong> ({rannicksMercyPending.newRoll}). Choose which value to keep:
                              </p>
                              <div style={{ display: 'flex', justifyContent: 'center', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
                                <button className="btn" style={{ borderColor: 'rgba(180, 140, 20, 0.5)', color: 'rgba(220, 180, 50, 0.95)' }} onClick={() => {
                                  const { blockIndex, abbrev, oldRoll, newRoll } = rannicksMercyPending;
                                  setRannicksMercyUsed(true);
                                  setRannicksMercyLog({ blockIndex, abbrev, oldRoll, newRoll, keptRoll: oldRoll });
                                  setRannicksMercyMessage(`⚜ Rannick's Mercy on ${abbrev}: Re-rolled ${newRoll} (${newRoll + 20}) — kept original ${oldRoll} (${oldRoll + 20}).`);
                                  setRannicksMercyPending(null);
                                }}>
                                  Keep Original: {rannicksMercyPending.oldRoll + 20} ({rannicksMercyPending.oldRoll})
                                </button>
                                <button className="btn btn--primary" onClick={() => {
                                  const { blockIndex, abbrev, oldRoll, newRoll } = rannicksMercyPending;
                                  const updatedBlocks = [...statBlocks];
                                  updatedBlocks[blockIndex] = { ...updatedBlocks[blockIndex], [abbrev]: newRoll };
                                  setStatBlocks(updatedBlocks);
                                  setRannicksMercyUsed(true);
                                  setRannicksMercyLog({ blockIndex, abbrev, oldRoll, newRoll, keptRoll: newRoll });
                                  setRannicksMercyMessage(`⚜ Rannick's Mercy on ${abbrev}: Re-rolled ${newRoll} (${newRoll + 20}) — kept new roll!`);
                                  setRannicksMercyPending(null);
                                }}>
                                  Keep New Roll: {rannicksMercyPending.newRoll + 20} ({rannicksMercyPending.newRoll})
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {rannicksMercyUsed && (
                        <div style={{
                          marginTop: 'var(--space-md)', padding: 'var(--space-sm) var(--space-md)',
                          background: 'rgba(180, 140, 20, 0.06)', border: '1px solid rgba(180, 140, 20, 0.2)',
                          borderRadius: 'var(--radius-md)', textAlign: 'center',
                          fontSize: '0.8rem', color: 'rgba(220, 180, 50, 0.7)'
                        }}>
                          {rannicksMercyMessage || "⚜ Rannick's Mercy has been invoked."}
                        </div>
                      )}

                      <div style={{ marginTop: 'var(--space-lg)', padding: 'var(--space-md)', background: 'rgba(0,0,0,0.2)', borderRadius: 'var(--radius-md)' }}>
                        <p style={{ marginBottom: 'var(--space-md)', fontSize: '0.9rem', textAlign: 'center' }}>
                          Do you wish to keep these Characteristics as rolled (+400 XP), or re-assign them freely (0 XP)?
                        </p>
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 'var(--space-md)' }}>
                          <button className="btn btn--primary" onClick={handleKeepRolls}>Keep As Rolled (+400 XP)</button>
                          <button className="btn btn--secondary" onClick={handleStartSwap}>Re-Assign (0 XP)</button>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {rollStep === 'swap' && (
              <div>
                <p style={{ marginBottom: 'var(--space-md)', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  Click two characteristics to swap their dice rolls. The (-) stat cannot be swapped. The two (+) stats can only swap with each other.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px', marginBottom: 'var(--space-lg)' }}>
                  {CHAR_ABBREVS.map(a => {
                    const fullName = CHAR_FULL[a];
                    const isMinus = selHomeworld?.charMinus === fullName;
                    const isPlus = selHomeworld?.charPlus1 === fullName || selHomeworld?.charPlus2 === fullName;
                    const isSelected = swapSource === a;
                    
                    return (
                      <div key={a} 
                        style={{ 
                          padding: '8px', 
                          border: `1px solid ${isSelected ? 'var(--theme-color)' : isPlus ? 'rgba(34, 197, 94, 0.5)' : isMinus ? 'rgba(239, 68, 68, 0.5)' : 'var(--border-color)'}`, 
                          borderRadius: '4px', 
                          background: isMinus ? 'rgba(239, 68, 68, 0.1)' : isSelected ? 'rgba(139, 92, 246, 0.3)' : isPlus ? 'rgba(34, 197, 94, 0.15)' : 'var(--bg-card)',
                          cursor: isMinus ? 'not-allowed' : 'pointer',
                          opacity: isMinus ? 0.7 : 1,
                          textAlign: 'center',
                          boxShadow: isPlus && !isSelected ? '0 0 8px rgba(34, 197, 94, 0.2)' : 'none'
                        }}
                        onClick={() => handleSwapClick(a)}
                      >
                        <div style={{ fontSize: '0.75rem', color: isPlus ? 'var(--color-success, #22c55e)' : isMinus ? 'var(--color-danger, #ef4444)' : 'var(--text-muted)', fontWeight: isPlus || isMinus ? 600 : 'normal' }}>{a} {isPlus ? '(+)' : isMinus ? '(-)' : ''}</div>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{a === 'INF' ? swapAssignments[a] : swapAssignments[a] + 20}</div>
                        <div style={{ fontSize: '0.7rem', opacity: 0.7 }}>Roll: {swapAssignments[a]}</div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button className="btn btn--primary" onClick={handleConfirmSwap}>Confirm Stats</button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

    </div>
  );
}
