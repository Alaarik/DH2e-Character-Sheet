import { useState, useEffect, useCallback, useRef } from 'react';
import type { CustomFeatureEffect } from '../data/customFeatures';

export interface ChargenResourceLog {
  method: 'rolled' | 'manual' | 'default';
  rolled: number | null;
  entered: string | null;
  final: number;
}

export interface ChargenLog {
  createdAt: string;
  homeworld: string | null;
  background: string | null;
  role: string | null;
  characteristics: {
    method: 'kept' | 'swapped' | 'point_buy' | 'manual';
    burnedFateForPointBuy?: boolean;
    rolledBlocks: Record<string, number>[];
    chosenBlockIndex: number | null;
    rannicksMercy: {
      blockIndex?: number;
      abbrev: string;
      oldRoll: number;
      newRoll: number;
      keptRoll: number;
    } | null;
    appliedFromRoller: Record<string, number> | null;
    submittedBase: Record<string, number>;
    manualOverrides: { abbrev: string; expected: number; entered: number }[];
  };
  weaponTrainingSwaps?: { from: string; to: string }[];
  resources: {
    fate: ChargenResourceLog;
    wounds: ChargenResourceLog;
    insanity: ChargenResourceLog;
    corruption: ChargenResourceLog;
  };
  hasManualEntry: boolean;
}

export interface CharacterSummary {
  id: number;
  name: string;
  discord_user_id?: string;
  owner_username?: string | null;
  chargen_has_manual?: boolean | null;
  chargen_is_migration?: boolean;
  portrait_url: string | null;
  theme_color: string;
  psy_rating: number | null;
  wounds: number | null;
  wounds_max?: number | null;
  sound_const_wounds?: number | null;
  fate_points_current: number | null;
  fate_points_max: number | null;
  influence: number | null;
  elite_advances?: string[];
}

export interface Characteristic {
  abbrev: string;
  base: number;
  modifier: number;
  talent: number;
  advances: number;
  total: number;
  unnatural: number;
  bonus: number;
  temp_damage: number;
  perm_damage: number;
}

export interface Skill {
  id: number;
  name: string;
  characteristic: string;
  category: string;
  talent: number;
  trained: boolean;
  plus_10: boolean;
  plus_20: boolean;
  plus_30: boolean;
  total: number;
  advances?: number;
  modifier?: number;
  is_custom?: number;
  aptitude_1?: string | null;
  aptitude_2?: string | null;
}

export interface AttachedMod {
  inventoryItemId?: number;
  name: string;
  quality?: string;
  effect?: string;
}

export interface LoadedAmmo {
  inventoryItemId: number;
  name: string;
  quality?: string;
  active: boolean;
}

export interface WeaponMagazine {
  id: string;
  rounds: number;
  capacity: number;
  ammoType: string;
  loaded: boolean;
  weight?: number;
}

export interface Weapon {
  id: number;
  name: string;
  alias: string | null;
  display_name: string;
  category: 'Melee' | 'Ranged';
  quality?: string;
  family: string | null;
  weapon_class: string | null;
  range: string | null;
  rof: string | null;
  damage: string | null;
  type: string | null;
  pen: number | null;
  magazine: number | null;
  current_ammo?: number | null;
  magazines?: WeaponMagazine[];
  qualities: string | null; // JSON string
  weight: string | null;
  mods: AttachedMod[];
  ammo: LoadedAmmo[];
  image_url: string | null;
  is_equipped: boolean;
  req_mod?: number | null;
  container?: 'backpack' | 'combat_vest' | 'stashed' | null;
}

export interface Power {
  id: number;
  name: string;
  discipline: string | null;
  technique: string | null;
}

export interface Armor {
  id: number;
  location: 'Head' | 'Body' | 'Left Arm' | 'Right Arm' | 'Left Leg' | 'Right Leg' | 'Unequipped' | null | string;
  name: string;
  ap: number;
  quality?: string;
  mods: AttachedMod[];
  req_mod?: number | null;
  container?: 'backpack' | 'combat_vest' | 'stashed' | null;
}

export interface InventoryItem {
  id: number;
  name: string;
  description: string | null;
  quantity: number;
  weight: string | null;
  category: string;
  quality?: string;
  req_mod?: number | null;
  is_equipped?: boolean;
  container?: 'backpack' | 'combat_vest' | 'stashed' | null;
  // Quality-specific effects (for Armor Mods)
  effects?: {
    poor: string | null;
    common: string | null;
    good: string | null;
    best: string | null;
  };
  usedWith?: string | null;
}

export interface Talent {
  id: number;
  name: string;
  specialisation: string | null;
  tier: 1 | 2 | 3;
  description: string | null;
  prerequisites: string | null;
  source?: string | null;
}

export interface XpPurchase {
  id: number;
  category: 'Characteristic' | 'Skill' | 'Talent' | 'Power' | 'Psy Rating' | 'Elite Advance';
  name: string;
  advance_level: string;
  xp_cost: number;
}

export interface AppliedBonuses {
  unnatural?: Record<string, number>;
  talentSource?: string;
  armorIds?: number[];
}

export interface Cybernetic {
  id: number;
  name: string;
  description: string | null;
  location: string | null;
  craftsmanship: 'Poor' | 'Common' | 'Good' | 'Best' | null;
  appliedBonuses?: AppliedBonuses;
}

export interface CharacterFull {
  id: number;
  discord_user_id: string;
  owner_username?: string | null;
  name: string;
  portrait_url: string | null;
  theme_color: string;
  psy_rating: number | null;
  psyker_type: string | null;
  main_discipline: string | null;
  psy_focus: number;
  psychic_potential?: number | null;
  armour_monger_maintained?: number | boolean | null;
  wounds: number | null;
  wounds_max?: number | null;
  sound_const_wounds?: number | null;
  fate_points_current: number | null;
  fate_points_max: number | null;
  fatigue: number;
  corruption: number;
  insanity_points: number;
  influence: number;
  req_slips_reprobate?: number;
  req_slips_auric?: number;
  req_slips_exemplar?: number;
  slip_log?: any[];
  xp_log?: any[];
  influence_log?: any[];
  downtime_actions?: number;
  downtime_allowance?: {
    tier: 'reprobate' | 'auric' | 'exemplar';
    intBonus: number;
    wpBonus: number;
    felBonus: number;
    dailyNarrative: number;
    dailyDowntime: number;
    cycleDowntime: number;
    dailySocial: number;
    cycleSocial: number;
    reprobateTrainActions: number;
  };
  downtime_log?: any[];
  social_actions?: number;
  social_log?: any[];
  current_focus: 'Fettered' | 'Unfettered' | 'Push';
  current_push_amount: number;
  heretic_pips: number;
  corr_khorne: number;
  corr_nurgle: number;
  corr_slaanesh: number;
  corr_tzeentch: number;
  corr_scorn: number;
  corr_test_30: boolean;
  corr_test_60: boolean;
  corr_test_90: boolean;
  insanity_tests: number[];
  characteristics: Characteristic[];
  skills: Skill[];
  weapons: Weapon[];
  powers: Power[];
  armor: Armor[];
  inventory: InventoryItem[];
  talents: Talent[];
  xp_purchases: XpPurchase[];
  total_xp: number;
  aptitudes: string[];
  traits: { name: string; description: string; type?: string; source?: string; effects?: CustomFeatureEffect[] }[];
  cybernetics: Cybernetic[];
  elite_advances: string[];
  chargen_log?: ChargenLog | null;
}

export function useCharacterList(scope: 'own' | 'all' = 'own') {
  const [characters, setCharacters] = useState<CharacterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);
  const latestListReqRef = useRef(0);

  const refresh = useCallback(async (silent?: boolean | unknown) => {
    const reqSeq = ++latestListReqRef.current;
    const isSilent = typeof silent === 'boolean' ? silent : hasLoadedRef.current;
    if (!isSilent) setLoading(true);
    try {
      const url = scope === 'all' ? '/api/characters?scope=all' : '/api/characters';
      const res = await fetch(url, { credentials: 'include' });
      const data = await res.json();
      if (reqSeq === latestListReqRef.current) {
        setCharacters(Array.isArray(data) ? data : []);
        hasLoadedRef.current = true;
      }
    } catch (err) {
      console.error('Failed to load characters:', err);
    }
    if (reqSeq === latestListReqRef.current) setLoading(false);
  }, [scope]);

  useEffect(() => {
    hasLoadedRef.current = false;
    refresh(false);
  }, [refresh]);

  return { characters, loading, refresh };
}

export function useCharacter(id: number | null) {
  const [character, setCharacter] = useState<CharacterFull | null>(null);
  const [loading, setLoading] = useState(false);
  const latestReqRef = useRef(0);

  const load = useCallback(async (charId: number, silent = false) => {
    const reqSeq = ++latestReqRef.current;
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/characters/${charId}`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (reqSeq === latestReqRef.current) {
          setCharacter(data);
        }
      }
    } catch (err) {
      console.error('Failed to load character:', err);
    }
    if (reqSeq === latestReqRef.current) setLoading(false);
  }, []);

  useEffect(() => {
    if (id !== null) load(id, false);
  }, [id, load]);

  // Pick up changes made from Discord (Fate Points, fatigue, ammo) when the user returns to the tab
  useEffect(() => {
    if (id === null) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') load(id, true);
    };
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [id, load]);

  const update = useCallback(async (updates: Record<string, unknown>) => {
    if (!character) return;
    try {
      const res = await fetch(`/api/characters/${character.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        // Silently sync full data in-place without flashing skeletons or unmounting the sheet
        await load(character.id, true);
      }
    } catch (err) {
      console.error('Failed to update character:', err);
    }
  }, [character, load]);

  const reload = useCallback(async () => {
    if (id !== null) await load(id, true);
  }, [id, load]);

  return { character, loading, update, reload };
}
