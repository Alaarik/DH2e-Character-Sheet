import type { Weapon, WeaponMagazine } from '../hooks/useCharacter';

export function createMagazine(
  capacity: number,
  ammoType = 'Standard',
  rounds?: number,
  loaded = false,
  weight?: number
): WeaponMagazine {
  const cap = Math.max(1, Math.floor(capacity || 1));
  const r = rounds !== undefined ? Math.max(0, Math.min(cap, Math.floor(rounds))) : cap;
  const w = weight !== undefined && Number.isFinite(weight) && weight >= 0
    ? Math.round(weight * 100) / 100
    : undefined;
  return {
    id: `mag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    rounds: r,
    capacity: cap,
    ammoType: ammoType.trim() || 'Standard',
    loaded,
    ...(w !== undefined ? { weight: w } : {}),
  };
}

export function isStackableOrdnanceWeapon(weapon: Pick<Weapon, 'name' | 'family' | 'weapon_class'>): boolean {
  const cls = (weapon.weapon_class || '').toLowerCase();
  const fam = (weapon.family || '').toLowerCase();
  const name = (weapon.name || '').toLowerCase();
  const isLauncherOrGun = /\b(launcher|bolter|rifle|gun|pistol|cannon|mortar|carbine|shotgun)\b/i.test(name);
  if (isLauncherOrGun) return false;
  return (
    cls === 'thrown' ||
    fam === 'thrown' ||
    fam === 'grenade' ||
    fam === 'grenades' ||
    fam === 'explosive' ||
    fam === 'explosives' ||
    fam === 'missile' ||
    fam === 'missiles' ||
    /\b(grenade|missile|mine|det-?charge|demolition charge|melta bomb|fire bomb|smoke bomb|choke bomb|blind bomb|photon flash)\b/i.test(name)
  );
}

export function isLasWeaponFamily(weapon: Pick<Weapon, 'name' | 'family' | 'weapon_class'>): boolean {
  const fam = (weapon.family || '').toLowerCase();
  const name = (weapon.name || '').toLowerCase();
  return (
    fam === 'las' ||
    fam === 'plasma' ||
    fam === 'melta' ||
    fam === 'flame' ||
    /\b(lasgun|laspistol|lascarbine|long-las|hot-shot|hellgun|hellpistol|lascannon|multi-laser|plasma|melta|flamer)\b/i.test(name)
  );
}

export function getDefaultMagWeight(weapon: Pick<Weapon, 'name' | 'family' | 'weapon_class'>): number {
  const cls = (weapon.weapon_class || '').toLowerCase();
  const fam = (weapon.family || '').toLowerCase();
  if (cls === 'heavy') return 2.0;
  if (cls === 'pistol') return fam === 'las' ? 0.2 : 0.25;
  if (fam === 'las') return 0.4;
  if (fam === 'bolt') return 0.8;
  return 0.5;
}

export function getActiveAmmoLabel(weapon: Weapon): string {
  const active = (weapon.ammo || []).find(a => a.active);
  if (!active?.name) return 'Standard';
  return active.quality && active.quality !== 'Common' && !/\((poor|common|good|best)\)\s*$/i.test(active.name)
    ? `${active.name} (${active.quality})`
    : active.name;
}

export function ensureInitializedMagazines(weapon: Weapon, effectiveMag: number): WeaponMagazine[] {
  const existing = Array.isArray(weapon.magazines) ? weapon.magazines : [];
  if (existing.length > 0) {
    const cloned = existing.map(m => ({ ...m }));
    if (!cloned.some(m => m.loaded)) {
      cloned[0].loaded = true;
    }
    return cloned;
  }
  const cap = Math.max(1, Math.floor(effectiveMag || weapon.magazine || 1));
  const cur = weapon.current_ammo !== null && weapon.current_ammo !== undefined
    ? Math.max(0, Math.min(cap, Math.floor(weapon.current_ammo)))
    : cap;
  return [createMagazine(cap, getActiveAmmoLabel(weapon), cur, true, getDefaultMagWeight(weapon))];
}

export function adjustLoadedMagRounds(mags: WeaponMagazine[], newRounds: number): WeaponMagazine[] {
  if (mags.length === 0) return mags;
  const loadedIdx = mags.findIndex(m => m.loaded);
  const idx = loadedIdx >= 0 ? loadedIdx : 0;
  return mags.map((m, i) => {
    if (i !== idx) return { ...m, loaded: false };
    const clamped = Math.max(0, Math.min(m.capacity, Math.floor(newRounds)));
    return { ...m, loaded: true, rounds: clamped };
  });
}

export interface WebTacticalSwapResult {
  ok: boolean;
  magazines: WeaponMagazine[];
  loadedMag?: WeaponMagazine;
  stowedMag?: WeaponMagazine;
  error?: string;
}

/**
 * Tactical Magazine Swap:
 * - Stows the currently loaded magazine with its exact remaining rounds intact.
 * - If targetMagId is provided, loads that specific magazine.
 * - Otherwise, automatically picks the fullest spare magazine with rounds > 0.
 */
export function tacticalSwapToMagazine(
  mags: WeaponMagazine[],
  targetMagId?: string
): WebTacticalSwapResult {
  if (mags.length === 0) {
    return { ok: false, magazines: [], error: 'No magazines tracked' };
  }
  const cloned = mags.map(m => ({ ...m }));
  let loadedIdx = cloned.findIndex(m => m.loaded);
  if (loadedIdx < 0) {
    loadedIdx = 0;
    cloned[0].loaded = true;
  }

  let targetIdx = -1;
  if (targetMagId) {
    targetIdx = cloned.findIndex(m => m.id === targetMagId);
    if (targetIdx < 0) {
      return { ok: false, magazines: cloned, error: 'Magazine not found' };
    }
    if (targetIdx === loadedIdx) {
      return { ok: true, magazines: cloned, loadedMag: cloned[loadedIdx] };
    }
  } else {
    const candidates = cloned
      .map((m, idx) => ({ m, idx }))
      .filter(({ m, idx }) => idx !== loadedIdx && m.rounds > 0);
    if (candidates.length === 0) {
      return { ok: false, magazines: cloned, error: 'No loaded spare magazines remaining' };
    }
    candidates.sort((a, b) => {
      if (b.m.rounds !== a.m.rounds) return b.m.rounds - a.m.rounds;
      const ratioA = a.m.capacity > 0 ? a.m.rounds / a.m.capacity : 0;
      const ratioB = b.m.capacity > 0 ? b.m.rounds / b.m.capacity : 0;
      return ratioB - ratioA;
    });
    targetIdx = candidates[0].idx;
  }

  const stowedMag = { ...cloned[loadedIdx], loaded: false };
  const nextMags = cloned.map((m, idx) => ({
    ...m,
    loaded: idx === targetIdx,
  }));

  return {
    ok: true,
    magazines: nextMags,
    loadedMag: nextMags[targetIdx],
    stowedMag,
  };
}

/**
 * Checks whether at least 2 partial magazines of the same ammoType can be consolidated
 * (strictly disabled for sealed charge packs like Las / Plasma / Melta / Flame).
 */
export function canConsolidateMagazines(mags: WeaponMagazine[], isLasOrEnergy: boolean): boolean {
  if (isLasOrEnergy || mags.length < 2) return false;
  const countsByType = new Map<string, number>();
  for (const m of mags) {
    if (m.rounds > 0 && m.rounds < m.capacity) {
      const key = (m.ammoType || 'Standard').trim().toLowerCase();
      countsByType.set(key, (countsByType.get(key) || 0) + 1);
      if (countsByType.get(key)! >= 2) return true;
    }
  }
  return false;
}

/**
 * Consolidates loose ballistic/bolt rounds across partial magazines of the same ammoType.
 * Priority: tops up the loaded magazine first (if partial), then fullest spare partials,
 * drawing rounds from the emptiest partial mags so total round count is strictly conserved.
 */
export function consolidatePartialMagazines(mags: WeaponMagazine[], isLasOrEnergy: boolean): WeaponMagazine[] {
  if (isLasOrEnergy || mags.length < 2) return mags.map(m => ({ ...m }));
  const cloned = mags.map(m => ({ ...m }));

  const groups = new Map<string, number[]>();
  cloned.forEach((m, idx) => {
    if (m.rounds > 0 && m.rounds < m.capacity) {
      const key = (m.ammoType || 'Standard').trim().toLowerCase();
      const arr = groups.get(key) || [];
      arr.push(idx);
      groups.set(key, arr);
    }
  });

  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    // Sort receivers: loaded mag first, then highest rounds
    const ordered = [...indices].sort((a, b) => {
      if (cloned[a].loaded !== cloned[b].loaded) return cloned[a].loaded ? -1 : 1;
      return cloned[b].rounds - cloned[a].rounds;
    });

    let left = 0;
    let right = ordered.length - 1;
    while (left < right) {
      const receiver = cloned[ordered[left]];
      const donor = cloned[ordered[right]];
      const space = receiver.capacity - receiver.rounds;
      if (space <= 0) {
        left++;
        continue;
      }
      if (donor.rounds <= 0) {
        right--;
        continue;
      }
      const transfer = Math.min(space, donor.rounds);
      receiver.rounds += transfer;
      donor.rounds -= transfer;
      if (receiver.rounds >= receiver.capacity) left++;
      if (donor.rounds <= 0) right--;
    }
  }

  return cloned;
}

export function resupplyAllMagazines(mags: WeaponMagazine[]): WeaponMagazine[] {
  return mags.map(m => ({ ...m, rounds: m.capacity }));
}

export function computeMagazinesWeight(weapons: Weapon[]): number {
  let total = 0;
  for (const w of weapons || []) {
    if (!Array.isArray(w.magazines)) continue;
    for (const m of w.magazines) {
      const wt = Number(m?.weight);
      if (Number.isFinite(wt) && wt > 0) {
        total += wt;
      }
    }
  }
  return Math.round(total * 100) / 100;
}

export function getMagazineSummary(mags: WeaponMagazine[]) {
  const loadedMag = mags.find(m => m.loaded) || mags[0] || null;
  const spareMags = loadedMag ? mags.filter(m => m.id !== loadedMag.id) : [];
  const totalRounds = mags.reduce((s, m) => s + (m.rounds || 0), 0);
  const totalCapacity = mags.reduce((s, m) => s + (m.capacity || 0), 0);
  const totalWeight = Math.round(mags.reduce((s, m) => s + (Number(m.weight) > 0 ? Number(m.weight) : 0), 0) * 100) / 100;
  const fullSpareCount = spareMags.filter(m => m.rounds >= m.capacity && m.capacity > 0).length;
  const partialSpareCount = spareMags.filter(m => m.rounds > 0 && m.rounds < m.capacity).length;
  const emptySpareCount = spareMags.filter(m => m.rounds <= 0).length;
  return {
    loadedMag,
    spareMags,
    totalRounds,
    totalCapacity,
    totalWeight,
    fullSpareCount,
    partialSpareCount,
    emptySpareCount,
  };
}
