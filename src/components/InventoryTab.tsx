import { useState, useEffect } from 'react';
import { CharacterFull, InventoryItem, Weapon, Armor, WeaponMagazine } from '../hooks/useCharacter';
import { computeCarryCapacity, computeEffectiveMagazine, getEquippableGearAutoEffectBadge } from '../data/derivedStats';
import { lookupArmorSetComponents, lookupArmorSetPiece } from '../data/armorSets';
import {
  createMagazine,
  ensureInitializedMagazines,
  tacticalSwapToMagazine,
  canConsolidateMagazines,
  consolidatePartialMagazines,
  resupplyAllMagazines,
  computeMagazinesWeight,
  getDefaultMagWeight,
  getActiveAmmoLabel,
  isLasWeaponFamily,
  isStackableOrdnanceWeapon,
  getMagazineSummary,
} from '../data/magazineUtils';
import EditModal from './EditModal';

interface Props {
  character: CharacterFull;
  update: (updates: Record<string, unknown>) => Promise<void>;
  setEditingWeapon: (w: Partial<Weapon> | null) => void;
  onUpdateMagazines?: (weaponId: number, magazines: WeaponMagazine[]) => Promise<void> | void;
}

const CATEGORIES = ['Gear', 'Tool', 'Consumable', 'Ammo', 'Weapon Mod', 'Armor Mod', 'Misc', 'Armor', 'Melee', 'Ranged'];

export default function InventoryTab({ character, update, setEditingWeapon, onUpdateMagazines }: Props) {
  const [editingItem, setEditingItem] = useState<Partial<InventoryItem> | null>(null);
  const [editingGearWeapon, setEditingGearWeapon] = useState<{
    id: number;
    name: string;
    quality: string;
    category: string;
    damage: string | null;
    pen: number | null;
    range: string | null;
    weight: string | null;
    is_equipped: boolean;
    container: 'stashed' | null;
    isOrdnance: boolean;
    quantity: number;
    mods: { name: string; quality?: string }[];
  } | null>(null);
  const [editingGearArmor, setEditingGearArmor] = useState<{
    id: number;
    name: string;
    quality: string;
    ap: number;
    location: string;
    isEquipped: boolean;
    container: 'stashed' | null;
    mods: { name: string; quality?: string }[];
  } | null>(null);
  const [isNew, setIsNew] = useState(false);

  // Inline "+ Add Mag" form state keyed by weapon.id
  const [addingMagForWeaponId, setAddingMagForWeaponId] = useState<number | null>(null);
  const [newMagAmmoType, setNewMagAmmoType] = useState('Standard');
  const [newMagCapacity, setNewMagCapacity] = useState<number>(30);
  const [newMagWeight, setNewMagWeight] = useState<string>('0.5');
  const [newMagQty, setNewMagQty] = useState<number>(1);

  // Template fetching
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [gearTemplates, setGearTemplates] = useState<any[]>([]);
  const [weaponTemplates, setWeaponTemplates] = useState<any[]>([]);
  const [armorTemplates, setArmorTemplates] = useState<any[]>([]);
  const [selectedQuality, setSelectedQuality] = useState('Common');

  const fetchTemplates = async () => {
    setLoadingTemplates(true);
    try {
      const [gRes, wRes, aRes] = await Promise.all([
        fetch('/api/gear/templates', { credentials: 'include' }),
        fetch('/api/weapons/templates', { credentials: 'include' }),
        fetch('/api/armor/templates', { credentials: 'include' })
      ]);
      setGearTemplates(await gRes.json());
      setWeaponTemplates(await wRes.json());
      setArmorTemplates(await aRes.json());
    } catch (e) {
      console.error(e);
    }
    setLoadingTemplates(false);
  };

  useEffect(() => {
    if (showTemplateModal && gearTemplates.length === 0) {
      fetchTemplates();
    }
  }, [showTemplateModal]);

  // Fetch armor templates once so Equip on Armor rows knows covered hit locations
  useEffect(() => {
    if (armorTemplates.length > 0) return;
    fetch('/api/armor/templates', { credentials: 'include' })
      .then(res => res.json())
      .then(data => { if (Array.isArray(data)) setArmorTemplates(data); })
      .catch(() => {});
  }, []);

  const inventory = character.inventory || [];
  const weapons = character.weapons || [];
  const armor = character.armor || [];

  const isContainerGear = (name?: string | null): boolean => {
    const low = (name || '').toLowerCase();
    return /\b(backpack|rucksack|combat vest|tactical vest)\b/.test(low);
  };

  const hasBackpack = inventory.some(i => /\b(backpack|rucksack)\b/i.test(i.name || ''));
  const hasCombatVest = inventory.some(i => /\b(combat vest|tactical vest)\b/i.test(i.name || ''));

  const backpackItems = inventory.filter(i => i.container === 'backpack').map(i => ({ ...i, _type: 'item' }));
  const combatVestItems = inventory.filter(i => i.container === 'combat_vest').map(i => ({ ...i, _type: 'item' }));
  const stashedInventory = inventory.filter(i => i.container === 'stashed').map(i => ({ ...i, _type: 'item' }));
  const looseInventory = inventory.filter(i => i.container !== 'backpack' && i.container !== 'combat_vest' && i.container !== 'stashed');

  // Collapse multi-slot equipped armor rows (e.g. Left Arm + Right Arm for Gauntlets, Left Leg + Right Leg for Greaves)
  // into 1 single display & weight unit while keeping separate unequipped pieces distinct.
  const groupedArmor = (() => {
    const equippedMap = new Map<string, any & { _locs: string[] }>();
    const out: any[] = [];
    const formatLocSummary = (locs: string[]): string => {
      const set = new Set(locs);
      if (set.size >= 6) return 'All';
      const parts: string[] = [];
      if (set.has('Head')) parts.push('Head');
      if (set.has('Body')) parts.push('Body');
      if (set.has('Left Arm') && set.has('Right Arm')) parts.push('Arms');
      else {
        if (set.has('Left Arm')) parts.push('Left Arm');
        if (set.has('Right Arm')) parts.push('Right Arm');
      }
      if (set.has('Left Leg') && set.has('Right Leg')) parts.push('Legs');
      else {
        if (set.has('Left Leg')) parts.push('Left Leg');
        if (set.has('Right Leg')) parts.push('Right Leg');
      }
      return parts.join(', ') || locs.join(', ');
    };
    for (const a of armor) {
      const loc = a.location || '';
      const isEq = Boolean(loc && loc !== 'Unequipped');
      if (!isEq) {
        out.push({ ...a, _type: 'armor' });
        continue;
      }
      const key = `${(a.name || '').trim().toLowerCase()}|${(a.quality || 'common').trim().toLowerCase()}`;
      const existing = equippedMap.get(key);
      if (existing) {
        if (!existing._locs.includes(loc)) existing._locs.push(loc);
        existing.location = formatLocSummary(existing._locs);
      } else {
        const entry = { ...a, _type: 'armor', _locs: [loc], location: formatLocSummary([loc]) };
        equippedMap.set(key, entry);
        out.push(entry);
      }
    }
    return out;
  })();

  const stashedWeapons = weapons
    .filter(w => w.container === 'stashed')
    .map(w => ({
      ...w,
      _type: 'weapon',
      quantity: isStackableOrdnanceWeapon(w) ? Math.max(0, w.current_ammo ?? 1) : 1,
    }));
  const carriedWeapons = weapons
    .filter(w => w.container !== 'stashed')
    .map(w => ({
      ...w,
      _type: 'weapon',
      quantity: isStackableOrdnanceWeapon(w) ? Math.max(0, w.current_ammo ?? 1) : 1,
    }));
  const stashedArmor = groupedArmor.filter(a => a.container === 'stashed');
  const carriedArmor = groupedArmor.filter(a => a.container !== 'stashed');
  const stashedAll: any[] = [...stashedInventory, ...stashedWeapons, ...stashedArmor];

  // Carried items only (Not on Person / Stashed items do not count toward Encumbrance)
  const items: any[] = [
    ...inventory.filter(i => i.container !== 'stashed').map(i => ({ ...i, _type: 'item' })),
    ...carriedWeapons,
    ...carriedArmor
  ];

  // Loose items grouped by category (stowed items live in Backpack / Combat Vest / Not on Person sections)
  const looseItems: any[] = [
    ...looseInventory.map(i => ({ ...i, _type: 'item' })),
    ...carriedWeapons,
    ...carriedArmor
  ];

  const groups: Record<string, any[]> = {};
  for (const item of looseItems) {
    const cat = item._type === 'weapon' ? item.category :
                item._type === 'armor' ? 'Armor' :
                (item.category || 'Misc');
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(item);
  }

  const calcContainerWeight = (list: any[]) =>
    list.reduce((s, it) => s + (parseFloat(it.weight || '0') || 0) * (it.quantity || 1), 0);
  const backpackWeight = calcContainerWeight(backpackItems);
  const combatVestWeight = calcContainerWeight(combatVestItems);
  const stashedWeight = calcContainerWeight(stashedAll);

  // Calculate total weight (including tracked weapon magazines) and DH2e Carry Capacity
  // (with Beast of Burden +1 SB/TB, Compact half weight, Good/Best Suspensors half weight rounded down)
  const itemsWeight = items.reduce((sum, item) => {
    let w = parseFloat(item.weight || '0') || 0;
    if (item._type === 'weapon' && Array.isArray(item.mods)) {
      const hasGoodOrBestSuspensors = item.mods.some((m: any) => {
        const nameStr = String(m?.name || '');
        if (!/suspensor/i.test(nameStr)) return false;
        const linkedInv = m?.inventoryItemId !== undefined
          ? inventory.find((inv: any) => inv.id === m.inventoryItemId)
          : undefined;
        const craft = (linkedInv?.quality || (nameStr.match(/\((poor|common|good|best)\)/i)?.[1]) || 'Common').toLowerCase();
        return craft === 'good' || craft === 'best';
      });
      const hasCompact = item.mods.some((m: any) => /\bcompact\b/i.test(m?.name || ''));
      if (hasCompact) w *= 0.5;
      if (hasGoodOrBestSuspensors) w = Math.floor(w * 0.5);
    }
    const q = item.quantity || 1;
    return sum + w * q;
  }, 0);
  const carriedWeaponList = weapons.filter(w => w.container !== 'stashed');
  const magsWeight = computeMagazinesWeight(carriedWeaponList);
  const totalMagCount = carriedWeaponList.reduce((sum, w) => sum + (Array.isArray(w.magazines) ? w.magazines.length : 0), 0);
  const totalWeight = itemsWeight + magsWeight;
  const carryCap = computeCarryCapacity(character.characteristics, character.talents);
  const isOverEncumbered = totalWeight > carryCap.maxCarryKg;

  const rangedWeaponsWithMag = weapons.filter(
    w => w.category === 'Ranged' && !isStackableOrdnanceWeapon(w) && (computeEffectiveMagazine(w, inventory) || 0) > 0
  );

  const openAddMagForm = (w: Weapon, effMag: number) => {
    setAddingMagForWeaponId(w.id);
    setNewMagAmmoType(getActiveAmmoLabel(w));
    setNewMagCapacity(effMag);
    setNewMagWeight(String(getDefaultMagWeight(w)));
    setNewMagQty(1);
  };

  const handleConfirmAddMag = async (w: Weapon, effMag: number) => {
    if (!onUpdateMagazines) return;
    const base = Array.isArray(w.magazines) && w.magazines.length > 0
      ? w.magazines.map(m => ({ ...m }))
      : ensureInitializedMagazines(w, effMag);
    const cap = Math.max(1, Math.floor(Number(newMagCapacity) || effMag));
    const wt = parseFloat(newMagWeight);
    const weightVal = Number.isFinite(wt) && wt >= 0 ? wt : undefined;
    const qty = Math.max(1, Math.min(10, Math.floor(Number(newMagQty) || 1)));
    const added: WeaponMagazine[] = [];
    for (let i = 0; i < qty; i++) {
      added.push(createMagazine(cap, newMagAmmoType || 'Standard', cap, false, weightVal));
    }
    await onUpdateMagazines(w.id, [...base, ...added]);
    setAddingMagForWeaponId(null);
  };

  const handleAddCustom = () => {
    setIsNew(true);
    setEditingItem({ name: '', category: 'Gear', quantity: 1, weight: '', description: '', quality: 'Common' });
  };

  const handleEdit = (item: any) => {
    if (item._type === 'weapon') {
      const isOrd = isStackableOrdnanceWeapon(item);
      setEditingGearWeapon({
        id: item.id,
        name: item.display_name || item.name,
        quality: item.quality || 'Common',
        category: item.category || 'Ranged',
        damage: item.damage || null,
        pen: item.pen ?? null,
        range: item.range || null,
        weight: item.weight || null,
        is_equipped: Boolean(item.is_equipped),
        container: item.container === 'stashed' ? 'stashed' : null,
        isOrdnance: isOrd,
        quantity: isOrd ? Math.max(0, item.current_ammo ?? 1) : 1,
        mods: Array.isArray(item.mods) ? item.mods : [],
      });
      return;
    }
    if (item._type === 'armor') {
      const isEq = Boolean(item.location && item.location !== 'Unequipped');
      setEditingGearArmor({
        id: item.id,
        name: item.name,
        quality: item.quality || 'Common',
        ap: item.ap || 0,
        location: item.location || 'Unequipped',
        isEquipped: isEq,
        container: item.container === 'stashed' ? 'stashed' : null,
        mods: Array.isArray(item.mods) ? item.mods : [],
      });
      return;
    }
    setIsNew(false);
    setEditingItem(item);
  };

  const handleToggleEquipWeapon = async (weaponId: number) => {
    const updated = weapons.map(w => {
      if (w.id !== weaponId) return w;
      const nextEq = !w.is_equipped;
      // Equipping pulls weapon back On Person
      return { ...w, is_equipped: nextEq, ...(nextEq ? { container: null } : {}) };
    });
    await update({ weapons: updated });
  };

  const handleMoveWeaponContainer = async (weaponId: number, container: 'stashed' | null) => {
    const updated = weapons.map(w =>
      w.id === weaponId
        ? { ...w, container, ...(container === 'stashed' ? { is_equipped: false } : {}) }
        : w
    );
    await update({ weapons: updated });
  };

  const handleSaveGearWeapon = async () => {
    if (!editingGearWeapon) return;
    const updated = weapons.map(w => {
      if (w.id !== editingGearWeapon.id) return w;
      const nextContainer = editingGearWeapon.container;
      const nextEquipped = nextContainer === 'stashed' ? false : editingGearWeapon.is_equipped;
      return {
        ...w,
        container: nextContainer,
        is_equipped: nextEquipped,
        ...(editingGearWeapon.isOrdnance
          ? { current_ammo: Math.max(0, editingGearWeapon.quantity), magazine: null, magazines: [] }
          : {}),
      };
    });
    await update({ weapons: updated });
    setEditingGearWeapon(null);
  };

  const handleMoveArmorContainer = async (armorId: number, container: 'stashed' | null) => {
    const target = armor.find(a => a.id === armorId);
    if (!target) return;
    const isEq = Boolean(target.location && target.location !== 'Unequipped');
    if (container === 'stashed' && isEq) {
      // Unequip all sibling slots and collapse to 1 stashed Unequipped row
      const targetNameLow = (target.name || '').trim().toLowerCase();
      const targetQualLow = (target.quality || 'common').trim().toLowerCase();
      let kept = false;
      const updated = armor.reduce<Armor[]>((acc, a) => {
        const matchesEquipped =
          Boolean(a.location && a.location !== 'Unequipped') &&
          (a.name || '').trim().toLowerCase() === targetNameLow &&
          (a.quality || 'common').trim().toLowerCase() === targetQualLow;
        if (matchesEquipped) {
          if (!kept) {
            kept = true;
            acc.push({ ...a, location: 'Unequipped', container: 'stashed' });
          }
        } else {
          acc.push(a);
        }
        return acc;
      }, []);
      await update({ armor: updated });
      return;
    }
    const updated = armor.map(a => (a.id === armorId ? { ...a, container } : a));
    await update({ armor: updated });
  };

  const handleSaveGearArmor = async () => {
    if (!editingGearArmor) return;
    const target = armor.find(a => a.id === editingGearArmor.id);
    if (!target) {
      setEditingGearArmor(null);
      return;
    }
    if (editingGearArmor.container === 'stashed') {
      await handleMoveArmorContainer(editingGearArmor.id, 'stashed');
    } else {
      // Ensure container is cleared to On Person first, then apply equip state if toggled
      const wasEq = Boolean(target.location && target.location !== 'Unequipped');
      if (editingGearArmor.isEquipped !== wasEq) {
        await handleToggleEquipArmor(editingGearArmor.id);
      } else {
        await handleMoveArmorContainer(editingGearArmor.id, null);
      }
    }
    setEditingGearArmor(null);
  };

  const handleDeleteWeapon = async (weaponId: number, label: string) => {
    if (!window.confirm(`Delete weapon "${label}" from your character?`)) return;
    await update({ weapons: weapons.filter(w => w.id !== weaponId) });
  };

  const handleDeleteArmor = async (armorId: number, label: string) => {
    const target = armor.find(a => a.id === armorId);
    if (!target) return;
    if (!window.confirm(`Delete armor "${label}" from your character?`)) return;
    const isEq = Boolean(target.location && target.location !== 'Unequipped');
    if (isEq) {
      // Remove all equipped hit-location rows belonging to this worn piece/suit
      const targetNameLow = (target.name || '').trim().toLowerCase();
      const targetQualLow = (target.quality || 'common').trim().toLowerCase();
      const updated = armor.filter(a => !(
        Boolean(a.location && a.location !== 'Unequipped') &&
        (a.name || '').trim().toLowerCase() === targetNameLow &&
        (a.quality || 'common').trim().toLowerCase() === targetQualLow
      ));
      await update({ armor: updated });
    } else {
      await update({ armor: armor.filter(a => a.id !== armorId) });
    }
  };

  const getArmorCoveredLocations = (armorName: string): string[] => {
    const allLocs = ['Head', 'Left Arm', 'Body', 'Right Arm', 'Left Leg', 'Right Leg'];
    const setPiece = lookupArmorSetPiece(armorName);
    if (setPiece) {
      if (setPiece.location === 'Head') return ['Head'];
      if (setPiece.location === 'Body') return ['Body'];
      if (setPiece.location === 'Arms') return ['Left Arm', 'Right Arm'];
      if (setPiece.location === 'Legs') return ['Left Leg', 'Right Leg'];
    }
    const parseLocs = (str: string): string[] => {
      const s = str.toLowerCase();
      if (s.includes('all')) return [...allLocs];
      const res: string[] = [];
      if (s.includes('head')) res.push('Head');
      if (s.includes('body') || s.includes('torso')) res.push('Body');
      if (s.includes('l.arm') || s.includes('left arm')) res.push('Left Arm');
      if (s.includes('r.arm') || s.includes('right arm')) res.push('Right Arm');
      if (s.includes('arms')) {
        if (!res.includes('Left Arm')) res.push('Left Arm');
        if (!res.includes('Right Arm')) res.push('Right Arm');
      }
      if (s.includes('l.leg') || s.includes('left leg')) res.push('Left Leg');
      if (s.includes('r.leg') || s.includes('right leg')) res.push('Right Leg');
      if (s.includes('legs')) {
        if (!res.includes('Left Leg')) res.push('Left Leg');
        if (!res.includes('Right Leg')) res.push('Right Leg');
      }
      return res;
    };
    const suffixMatch = armorName.match(/\(([^)]+)\)\s*$/);
    const suffixRaw = suffixMatch ? suffixMatch[1].toLowerCase() : '';
    if (suffixRaw && /(?:head|body|torso|arms|legs|l\.arm|r\.arm|l\.leg|r\.leg|left arm|right arm|left leg|right leg)/.test(suffixRaw)) {
      const parsed = parseLocs(suffixRaw);
      if (parsed.length > 0) return parsed;
    }
    const clean = armorName
      .replace(/\s*\((?:(?:head|body|arms|legs|left arm|right arm|left leg|right leg|l\.arm|r\.arm|l\.leg|r\.leg)(?:\s*\/\s*)?)+\)\s*$/i, '')
      .trim()
      .toLowerCase();
    const tmpl = armorTemplates.find((t: any) => String(t.name || '').toLowerCase() === armorName.toLowerCase())
      || armorTemplates.find((t: any) => String(t.name || '').toLowerCase() === clean);
    if (tmpl?.location) {
      const parsed = parseLocs(String(tmpl.location));
      if (parsed.length > 0) return parsed;
    }
    return ['Body'];
  };

  const handleToggleEquipArmor = async (armorId: number) => {
    const target = armor.find(a => a.id === armorId);
    if (!target) return;
    const isEquipped = Boolean(target.location && target.location !== 'Unequipped');
    if (isEquipped) {
      // Collapse all equipped sibling hit-location rows of this piece/suit (e.g. Left Arm + Right Arm for Gauntlets)
      // into ONE single Unequipped row so unequipping never duplicates items or leaves half equipped.
      const targetNameLow = (target.name || '').trim().toLowerCase();
      const targetQualLow = (target.quality || 'common').trim().toLowerCase();
      const updated = armor
        .filter(a => {
          if (a.id === armorId) return true;
          const isSiblingEq =
            Boolean(a.location && a.location !== 'Unequipped') &&
            (a.name || '').trim().toLowerCase() === targetNameLow &&
            (a.quality || 'common').trim().toLowerCase() === targetQualLow;
          return !isSiblingEq;
        })
        .map(a => (a.id === armorId ? { ...a, location: 'Unequipped' } : a));
      await update({ armor: updated });
      return;
    }

    const coveredLocations = getArmorCoveredLocations(target.name);
    let newArmorList = armor.map(a =>
      a.id !== armorId && a.location && coveredLocations.includes(a.location)
        ? { ...a, location: 'Unequipped' }
        : a
    );
    newArmorList = newArmorList.map(a =>
      a.id === armorId ? { ...a, location: coveredLocations[0], container: null } : a
    );
    for (let i = 1; i < coveredLocations.length; i++) {
      const loc = coveredLocations[i];
      const alreadySame = newArmorList.some(a => a.location === loc && a.name === target.name);
      if (!alreadySame) {
        newArmorList.push({
          ...target,
          id: Date.now() + i,
          location: loc,
          container: null,
          mods: target.mods ? [...target.mods] : [],
        });
      }
    }
    await update({ armor: newArmorList });
  };

  const handleSaveItem = async () => {
    if (!editingItem || !editingItem.name?.trim()) return;

    let updated: InventoryItem[];
    if (isNew) {
      const newItem = { ...editingItem, id: Date.now() } as InventoryItem;
      updated = [...inventory, newItem];
    } else {
      updated = inventory.map(i => i.id === editingItem.id ? { ...i, ...editingItem } as InventoryItem : i);
    }

    await update({ inventory: updated });
    setEditingItem(null);
  };

  const handleDeleteItem = async () => {
    if (!editingItem?.id) return;
    const updated = inventory.filter(i => i.id !== editingItem.id);
    await update({ inventory: updated });
    setEditingItem(null);
  };

  const isInventoryItemEquippable = (item: InventoryItem): boolean => {
    const cat = (item.category || 'Gear').trim().toLowerCase();
    return !['ammo', 'consumable', 'weapon mod', 'armor mod', 'armor', 'melee', 'ranged'].includes(cat);
  };

  const handleToggleEquipItem = async (itemId: number) => {
    const updated = inventory.map(i => {
      if (i.id !== itemId) return i;
      const nextEq = !i.is_equipped;
      // Equipping pulls the item out of a stowed container onto your person
      return { ...i, is_equipped: nextEq, ...(nextEq ? { container: null } : {}) };
    });
    await update({ inventory: updated });
  };

  const handleMoveItemContainer = async (itemId: number, container: 'backpack' | 'combat_vest' | 'stashed' | null) => {
    const updated = inventory.map(i =>
      i.id === itemId
        ? { ...i, container, ...(container ? { is_equipped: false } : {}) }
        : i
    );
    await update({ inventory: updated });
  };

  const handleAddFromTemplate = async (template: any, type: 'gear' | 'weapon' | 'armor') => {
    if (type === 'gear') {
      // Determine the correct description based on selected quality (for Armor Mods with effects)
      let description = template.description || null;
      if (template.effects) {
        const qualityKey = selectedQuality.toLowerCase() as 'poor' | 'common' | 'good' | 'best';
        description = template.effects[qualityKey] || template.effects.common || description;
      }

      await update({
        inventory: [...inventory, {
          id: Date.now(),
          name: template.name,
          description,
          category: template.category || 'Gear',
          weight: template.weight || null,
          quantity: 1,
          quality: selectedQuality,
          effects: template.effects || undefined,
          usedWith: template.usedWith || undefined
        }]
      });
    } else if (type === 'weapon') {
      let modifiedWeapon = { ...template };
      
      const addQualityProp = (existing: any, newQ: string) => {
        let q: string[] = [];
        if (Array.isArray(existing)) q = [...existing];
        else if (typeof existing === 'string') {
          try { q = JSON.parse(existing); } catch { if (existing) q = [existing]; }
        }
        if (!q.includes(newQ)) q.push(newQ);
        return JSON.stringify(q);
      };

      if (selectedQuality === 'Poor') {
        if (modifiedWeapon.category === 'Melee') {
          modifiedWeapon.mods = [...(modifiedWeapon.mods || []), { name: 'Poor Quality: -10 to WS tests' }];
        } else {
          modifiedWeapon.qualities = addQualityProp(modifiedWeapon.qualities, 'Unreliable');
        }
      } else if (selectedQuality === 'Good') {
        if (modifiedWeapon.category === 'Melee') {
          modifiedWeapon.mods = [...(modifiedWeapon.mods || []), { name: 'Good Quality: +5 to WS tests' }];
        } else {
          modifiedWeapon.qualities = addQualityProp(modifiedWeapon.qualities, 'Reliable');
        }
      } else if (selectedQuality === 'Best') {
        if (modifiedWeapon.category === 'Melee') {
          modifiedWeapon.mods = [...(modifiedWeapon.mods || []), { name: 'Best Quality: +10 to WS tests' }];
          if (modifiedWeapon.damage) {
             modifiedWeapon.damage = `${modifiedWeapon.damage}+1`;
          }
        } else {
          modifiedWeapon.qualities = addQualityProp(modifiedWeapon.qualities, 'Never Jams');
        }
      }

      const isOrdnance = isStackableOrdnanceWeapon(modifiedWeapon);
      if (isOrdnance) {
        const matchIdx = weapons.findIndex(
          w =>
            w.name.toLowerCase() === String(modifiedWeapon.name || '').toLowerCase() &&
            (w.quality || 'Common').toLowerCase() === selectedQuality.toLowerCase()
        );
        if (matchIdx >= 0) {
          const updated = weapons.map((w, idx) =>
            idx === matchIdx
              ? { ...w, current_ammo: Math.max(0, w.current_ammo ?? 1) + 1, magazine: null, magazines: [] }
              : w
          );
          await update({ weapons: updated });
          return;
        }
      }

      await update({
        weapons: [...weapons, {
          ...modifiedWeapon,
          id: Date.now(),
          is_equipped: false,
          quality: selectedQuality,
          ...(isOrdnance ? { magazine: null, current_ammo: 1, magazines: [] } : {}),
        }]
      });
    } else if (type === 'armor') {
      let modifiedArmor = { ...template };
      let finalAp = modifiedArmor.ap || 0;
      let armorMods = modifiedArmor.mods || [];

      if (selectedQuality === 'Poor') {
        armorMods = [...armorMods, { name: 'Poor Quality: Max Agility reduced by 10' }];
      } else if (selectedQuality === 'Good') {
        armorMods = [...armorMods, { name: 'Good Quality: Weight reduced by half' }];
      } else if (selectedQuality === 'Best') {
        armorMods = [...armorMods, { name: 'Best Quality: Weight halved' }];
        finalAp += 1;
      }

      const modularPieces = lookupArmorSetComponents(modifiedArmor.name);
      if (modularPieces && modularPieces.length > 0) {
        const baseId = Date.now();
        const newPieces = modularPieces.map((mp, idx) => ({
          id: baseId + idx,
          name: mp.name,
          ap: mp.ap + (selectedQuality === 'Best' ? 1 : 0),
          location: 'Unequipped',
          quality: selectedQuality,
          mods: [...armorMods],
        }));
        await update({ armor: [...armor, ...newPieces] });
      } else {
        await update({
          armor: [...armor, {
            id: Date.now(),
            name: modifiedArmor.name,
            ap: finalAp,
            location: 'Unequipped',
            quality: selectedQuality,
            mods: armorMods
          }]
        });
      }
    }
    setShowTemplateModal(false);
    setSelectedQuality('Common'); // Reset
  };

  const extraCategories = Object.keys(groups).filter(c => !CATEGORIES.includes(c));
  const sortedCategories = [...CATEGORIES.filter(c => groups[c]), ...extraCategories];

  return (
    <div style={{ paddingBottom: '32px' }}>
      {/* Weight Summary */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px',
        padding: 'var(--space-sm) var(--space-md)',
        background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)',
        marginBottom: 'var(--space-md)', border: '1px solid var(--border-color)'
      }}>
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Total Weight {isOverEncumbered && <span style={{ color: 'var(--color-red)', marginLeft: '6px' }}>· OVERENCUMBERED</span>}
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: isOverEncumbered ? 'var(--color-red)' : 'var(--text-primary)' }}>
            {totalWeight.toFixed(1)} kg <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-secondary)' }}>/ {carryCap.maxCarryKg} kg max</span>
          </div>
          {magsWeight > 0 && (
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Includes {magsWeight.toFixed(1)} kg across {totalMagCount} carried magazine{totalMagCount !== 1 ? 's' : ''}
            </div>
          )}
          {carryCap.hasBeastOfBurden && (
            <div style={{ fontSize: '0.7rem', color: 'var(--theme-color)', marginTop: '2px' }}>
              Beast of Burden (+1 SB &amp; +1 TB → Carry Rating {carryCap.effectiveSum})
            </div>
          )}
        </div>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {items.length} item{items.length !== 1 ? 's' : ''}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 'var(--space-sm)', marginBottom: 'var(--space-md)' }}>
        <button className="btn btn--primary" style={{ flex: 1 }} onClick={() => setShowTemplateModal(true)}>
          + Add Gear
        </button>
        <button className="btn" onClick={handleAddCustom}>
          + Custom Item
        </button>
      </div>

      {/* Dedicated Ammo & Magazines Pouch Section (tracks loaded + spare clips & weight) */}
      {rangedWeaponsWithMag.length > 0 && (
        <div style={{ marginBottom: 'var(--space-md)' }}>
          <div className="skill-category">Ammo &amp; Magazines</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            {rangedWeaponsWithMag.map(w => {
              const effMag = computeEffectiveMagazine(w, inventory) || w.magazine || 1;
              const mags = Array.isArray(w.magazines) ? w.magazines : [];
              const hasTracked = mags.length > 0;
              const summary = getMagazineSummary(mags);
              const isLasOrEnergy = isLasWeaponFamily(w);
              const canConsolidate = hasTracked && canConsolidateMagazines(mags, isLasOrEnergy);
              const hasAnySpent = hasTracked && mags.some(m => m.rounds < m.capacity);
              const hasSpareWithAmmo = summary.spareMags.some(m => m.rounds > 0);
              const curLegacyAmmo = w.current_ammo !== null && w.current_ammo !== undefined
                ? Math.min(Math.max(0, w.current_ammo), effMag)
                : effMag;

              // Collect known ammo type suggestions for this weapon
              const ammoSuggestions = Array.from(new Set([
                'Standard',
                ...(w.ammo || []).map(a => a.quality && a.quality !== 'Common' ? `${a.name} (${a.quality})` : a.name),
                ...inventory
                  .filter(i => (i.category || '').toLowerCase() === 'ammo')
                  .map(i => i.quality && i.quality !== 'Common' ? `${i.name} (${i.quality})` : i.name),
              ]));

              return (
                <div
                  key={`mags-${w.id}`}
                  className="glass-card"
                  style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}
                >
                  {/* Weapon header row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        🔫 {w.display_name || w.name}
                      </span>
                      {Boolean(w.is_equipped) && (
                        <span style={{ fontSize: '0.7rem', color: 'var(--theme-color)', fontWeight: 600 }}>[Equipped]</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.76rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                      {hasTracked ? (
                        <>
                          <span>
                            <strong style={{ color: summary.totalRounds > 0 ? 'var(--text-primary)' : '#f87171' }}>
                              {summary.totalRounds}
                            </strong> / {summary.totalCapacity} rds ({mags.length} mag{mags.length !== 1 ? 's' : ''})
                          </span>
                          {summary.totalWeight > 0 && (
                            <span style={{ color: 'var(--text-muted)' }}>{summary.totalWeight.toFixed(1)} kg</span>
                          )}
                        </>
                      ) : (
                        <span>{curLegacyAmmo} / {effMag} rds (single mag)</span>
                      )}
                    </div>
                  </div>

                  {/* Magazine pills or quick-start button */}
                  {!hasTracked ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        Enable magazine tracking to track partial mags, spare clips &amp; mag weight.
                      </span>
                      {onUpdateMagazines && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '3px 10px', fontSize: '0.72rem' }}
                          onClick={() => {
                            const initial = ensureInitializedMagazines(w, effMag);
                            const spare = createMagazine(effMag, getActiveAmmoLabel(w), effMag, false, getDefaultMagWeight(w));
                            onUpdateMagazines(w.id, [...initial, spare]);
                          }}
                        >
                          + Start Tracking Mags
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Mag pills */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                        {mags.map((m, idx) => {
                          const isLoaded = m.id === summary.loadedMag?.id;
                          const isFull = m.rounds >= m.capacity;
                          const isEmpty = m.rounds <= 0;
                          const color = isLoaded
                            ? '#4ade80'
                            : isEmpty
                              ? '#f87171'
                              : isFull
                                ? '#86efac'
                                : '#fbbf24';
                          const bg = isLoaded
                            ? 'rgba(74, 222, 128, 0.18)'
                            : isEmpty
                              ? 'rgba(239, 68, 68, 0.12)'
                              : isFull
                                ? 'rgba(34, 197, 94, 0.1)'
                                : 'rgba(245, 158, 11, 0.14)';
                          return (
                            <div
                              key={m.id || idx}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                background: bg,
                                border: `1px solid ${color}${isLoaded ? 'aa' : '55'}`,
                                fontSize: '0.72rem',
                                color,
                                fontWeight: isLoaded ? 700 : 600,
                              }}
                            >
                              <button
                                type="button"
                                disabled={isLoaded || !onUpdateMagazines}
                                onClick={() => {
                                  if (!onUpdateMagazines) return;
                                  const res = tacticalSwapToMagazine(mags, m.id);
                                  if (res.ok) onUpdateMagazines(w.id, res.magazines);
                                }}
                                title={isLoaded
                                  ? `Loaded in weapon (${m.rounds}/${m.capacity} ${m.ammoType})`
                                  : `Swap into weapon — stows current mag (${summary.loadedMag?.rounds}/${summary.loadedMag?.capacity})`}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'inherit',
                                  font: 'inherit',
                                  cursor: isLoaded || !onUpdateMagazines ? 'default' : 'pointer',
                                }}
                              >
                                {isLoaded ? '● ' : ''}{m.rounds}/{m.capacity}
                                {m.ammoType && m.ammoType !== 'Standard' ? ` · ${m.ammoType}` : ''}
                                {m.weight !== undefined && m.weight > 0 ? ` (${m.weight}kg)` : ''}
                              </button>
                              {onUpdateMagazines && (!isLoaded || mags.length === 1) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = mags.filter(x => x.id !== m.id);
                                    onUpdateMagazines(w.id, next);
                                  }}
                                  title={mags.length === 1 ? 'Disable magazine tracking for this weapon' : 'Remove this spare magazine'}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: '0 2px',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    fontSize: '0.78rem',
                                    lineHeight: 1,
                                  }}
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Trust-based Action Bar */}
                      {onUpdateMagazines && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '2px 9px', fontSize: '0.7rem' }}
                            onClick={() => addingMagForWeaponId === w.id ? setAddingMagForWeaponId(null) : openAddMagForm(w, effMag)}
                          >
                            + Add Mag
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '2px 9px', fontSize: '0.7rem' }}
                            disabled={!hasSpareWithAmmo}
                            onClick={() => {
                              const res = tacticalSwapToMagazine(mags);
                              if (res.ok) onUpdateMagazines(w.id, res.magazines);
                            }}
                            title="Tactical swap: stow loaded mag (keeping partial rounds) and load fullest spare mag"
                          >
                            🔄 Swap Fullest
                          </button>
                          {canConsolidate && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '2px 9px', fontSize: '0.7rem' }}
                              onClick={() => onUpdateMagazines(w.id, consolidatePartialMagazines(mags, isLasOrEnergy))}
                              title="Combine loose rounds from partial magazines of the same ammo type"
                            >
                              ♻️ Consolidate
                            </button>
                          )}
                          {hasAnySpent && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '2px 9px', fontSize: '0.7rem' }}
                              onClick={() => onUpdateMagazines(w.id, resupplyAllMagazines(mags))}
                              title="Refill all magazines for this weapon to full capacity"
                            >
                              ⚡ Resupply All
                            </button>
                          )}
                        </div>
                      )}

                      {/* Inline Add Mag Mini-Form */}
                      {addingMagForWeaponId === w.id && (
                        <div
                          style={{
                            padding: '8px',
                            borderRadius: '8px',
                            background: 'rgba(0,0,0,0.28)',
                            border: '1px solid var(--border-color)',
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
                            gap: '8px',
                            alignItems: 'end',
                          }}
                        >
                          <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.7rem', color: 'var(--text-secondary)', gridColumn: 'span 2' }}>
                            Ammo Type
                            <input
                              className="input"
                              list={`ammo-list-${w.id}`}
                              value={newMagAmmoType}
                              onChange={e => setNewMagAmmoType(e.target.value)}
                              placeholder="Standard"
                              style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                            />
                            <datalist id={`ammo-list-${w.id}`}>
                              {ammoSuggestions.map(s => <option key={s} value={s} />)}
                            </datalist>
                          </label>
                          <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                            Capacity
                            <input
                              className="input"
                              type="number"
                              min={1}
                              value={newMagCapacity}
                              onChange={e => setNewMagCapacity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                              style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                            />
                          </label>
                          <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                            Weight (kg)
                            <input
                              className="input"
                              type="number"
                              step="0.05"
                              min={0}
                              value={newMagWeight}
                              onChange={e => setNewMagWeight(e.target.value)}
                              style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                            />
                          </label>
                          <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                            Qty
                            <input
                              className="input"
                              type="number"
                              min={1}
                              max={10}
                              value={newMagQty}
                              onChange={e => setNewMagQty(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1)))}
                              style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                            />
                          </label>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              className="btn btn--primary"
                              style={{ padding: '4px 10px', fontSize: '0.72rem', flex: 1 }}
                              onClick={() => handleConfirmAddMag(w, effMag)}
                            >
                              Add
                            </button>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                              onClick={() => setAddingMagForWeaponId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stowed Containers: Backpack & Combat Vest */}
      {(hasBackpack || backpackItems.length > 0 || hasCombatVest || combatVestItems.length > 0) && (
        <div style={{ marginBottom: 'var(--space-md)', display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          {(hasBackpack || backpackItems.length > 0) && (
            <div className="glass-card" style={{ padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: backpackItems.length > 0 ? 6 : 0 }}>
                <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  🎒 Backpack <span style={{ fontWeight: 500, color: 'var(--text-secondary)', fontSize: '0.76rem' }}>({backpackItems.length} item{backpackItems.length !== 1 ? 's' : ''} · {backpackWeight.toFixed(1)} kg)</span>
                </span>
                {!hasBackpack && (
                  <span style={{ fontSize: '0.68rem', color: '#fbbf24' }}>No Backpack item in gear</span>
                )}
              </div>
              {backpackItems.length === 0 ? (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  Empty — use the storage dropdown on any item below to stow it here.
                </div>
              ) : (
                backpackItems.map(item => (
                  <div key={item.id} className="skill-row gear-row" onClick={() => handleEdit(item)} style={{ cursor: 'pointer' }}>
                    <div className="gear-row__main">
                      <span className="gear-row__title">{item.name}</span>
                      {item.quality && item.quality !== 'Common' && (
                        <span className="gear-row__tag">[{item.quality}]</span>
                      )}
                      {item.description && (
                        <span className="gear-row__desc">
                          — {item.description.length > 36 ? item.description.slice(0, 36) + '…' : item.description}
                        </span>
                      )}
                    </div>
                    <div className="gear-row__controls">
                      <select
                        className="input gear-row__select"
                        value={item.container || ''}
                        onClick={e => e.stopPropagation()}
                        onChange={e => {
                          e.stopPropagation();
                          const v = e.target.value;
                          handleMoveItemContainer(item.id, v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null);
                        }}
                        title="Move item storage location"
                      >
                        <option value="">On Person</option>
                        <option value="backpack">🎒 Backpack</option>
                        <option value="combat_vest">🦺 Combat Vest</option>
                        <option value="stashed">📦 Not on Person</option>
                      </select>
                      <span className="gear-row__meta">
                        <span className="gear-row__qty">×{item.quantity || 1}</span>
                        <span className="skill-row__value gear-row__weight">
                          {item.weight ? (item.weight.toString().includes('kg') ? item.weight : `${item.weight} kg`) : '—'}
                        </span>
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {(hasCombatVest || combatVestItems.length > 0) && (
            <div className="glass-card" style={{ padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: combatVestItems.length > 0 ? 6 : 0 }}>
                <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  🦺 Combat Vest <span style={{ fontWeight: 500, color: 'var(--text-secondary)', fontSize: '0.76rem' }}>({combatVestItems.length} item{combatVestItems.length !== 1 ? 's' : ''} · {combatVestWeight.toFixed(1)} kg)</span>
                </span>
                {!hasCombatVest && (
                  <span style={{ fontSize: '0.68rem', color: '#fbbf24' }}>No Combat Vest item in gear</span>
                )}
              </div>
              {combatVestItems.length === 0 ? (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  Empty — use the storage dropdown on any item below to stow it here.
                </div>
              ) : (
                combatVestItems.map(item => (
                  <div key={item.id} className="skill-row gear-row" onClick={() => handleEdit(item)} style={{ cursor: 'pointer' }}>
                    <div className="gear-row__main">
                      <span className="gear-row__title">{item.name}</span>
                      {item.quality && item.quality !== 'Common' && (
                        <span className="gear-row__tag">[{item.quality}]</span>
                      )}
                      {item.description && (
                        <span className="gear-row__desc">
                          — {item.description.length > 36 ? item.description.slice(0, 36) + '…' : item.description}
                        </span>
                      )}
                    </div>
                    <div className="gear-row__controls">
                      <select
                        className="input gear-row__select"
                        value={item.container || ''}
                        onClick={e => e.stopPropagation()}
                        onChange={e => {
                          e.stopPropagation();
                          const v = e.target.value;
                          handleMoveItemContainer(item.id, v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null);
                        }}
                        title="Move item storage location"
                      >
                        <option value="">On Person</option>
                        <option value="backpack">🎒 Backpack</option>
                        <option value="combat_vest">🦺 Combat Vest</option>
                        <option value="stashed">📦 Not on Person</option>
                      </select>
                      <span className="gear-row__meta">
                        <span className="gear-row__qty">×{item.quantity || 1}</span>
                        <span className="skill-row__value gear-row__weight">
                          {item.weight ? (item.weight.toString().includes('kg') ? item.weight : `${item.weight} kg`) : '—'}
                        </span>
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Items by Category */}
      {items.length === 0 && stashedAll.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">⬡</div>
          <p className="empty-state__text">No gear acquired yet.</p>
        </div>
      ) : (
        sortedCategories.map(category => (
          <div key={category} style={{ marginBottom: 'var(--space-md)' }}>
            <div className="skill-category">{category}</div>
            {groups[category].map(item => {
              const attachedMods: { name: string; quality?: string }[] =
                (item._type === 'weapon' || item._type === 'armor') && Array.isArray(item.mods)
                  ? item.mods.filter((m: any) => m && m.name)
                  : [];
              const activeAmmo = item._type === 'weapon' && Array.isArray(item.ammo)
                ? item.ammo.find((a: any) => a?.active && a?.name)
                : null;
              return (
              <div
                key={`${item._type}-${item.id}`}
                className="skill-row gear-row"
                onClick={() => handleEdit(item)}
                style={{ cursor: 'pointer' }}
                title={
                  item._type === 'weapon'
                    ? 'Click to quick-edit quantity & storage · Full stats/mods in Weapons tab'
                    : item._type === 'armor'
                      ? 'Click to quick-edit storage & equip · Full AP/mods in Armor tab'
                      : 'Click to edit item'
                }
              >
                <div className="gear-row__main">
                  <span className="gear-row__title">{item.name || item.display_name}</span>
                  {item.quality && item.quality !== 'Common' && (
                    <span className="gear-row__tag">[{item.quality}]</span>
                  )}
                  {item._type === 'weapon' && Boolean(item.is_equipped) && (
                    <span className="gear-row__tag gear-row__tag--active">[Equipped]</span>
                  )}
                  {item._type === 'item' && Boolean(item.is_equipped) && (
                    <span className="gear-row__tag gear-row__tag--active">[Equipped]</span>
                  )}
                  {item._type === 'item' && (() => {
                    const effectBadge = getEquippableGearAutoEffectBadge(item, character.psy_rating || 0);
                    if (!effectBadge) return null;
                    return (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          padding: '1px 6px',
                          borderRadius: 10,
                          background: item.is_equipped ? 'rgba(139, 92, 246, 0.22)' : 'rgba(255, 255, 255, 0.06)',
                          color: item.is_equipped ? '#c4b5fd' : 'var(--text-muted)',
                          border: item.is_equipped ? '1px solid rgba(139, 92, 246, 0.45)' : '1px solid var(--border-color)',
                          fontWeight: 600,
                        }}
                        title={item.is_equipped ? 'Active while equipped' : 'Equip this item to auto-apply its effect'}
                      >
                        {item.is_equipped ? '⚡ ' : ''}{effectBadge}
                      </span>
                    );
                  })()}
                  {item._type === 'armor' && item.location !== 'Unequipped' && item.location && (
                    <span className="gear-row__tag gear-row__tag--active">[{item.location}]</span>
                  )}
                  {(attachedMods.length > 0 || activeAmmo) && (
                    <span
                      style={{
                        flexBasis: '100%',
                        fontSize: '0.7rem',
                        color: '#93c5fd',
                        marginTop: 2,
                      }}
                    >
                      {attachedMods.length > 0 && (
                        <>🔧 {attachedMods.map(m => m.quality && m.quality !== 'Common' ? `${m.name} (${m.quality})` : m.name).join(', ')}</>
                      )}
                      {attachedMods.length > 0 && activeAmmo ? ' · ' : ''}
                      {activeAmmo && <>🔸 {activeAmmo.name}</>}
                    </span>
                  )}
                  {item.description && (
                    <span className="gear-row__desc">
                      — {item.description.length > 40 ? item.description.slice(0, 40) + '…' : item.description}
                    </span>
                  )}
                </div>
                <div className="gear-row__controls">
                  {item._type === 'item' && (
                    <select
                      className="input gear-row__select"
                      value={item.container || ''}
                      onClick={e => e.stopPropagation()}
                      onChange={e => {
                        e.stopPropagation();
                        const v = e.target.value;
                        handleMoveItemContainer(item.id, v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null);
                      }}
                      title="Move item storage location"
                    >
                      <option value="">On Person</option>
                      {!isContainerGear(item.name) && <option value="backpack">🎒 Backpack</option>}
                      {!isContainerGear(item.name) && <option value="combat_vest">🦺 Combat Vest</option>}
                      <option value="stashed">📦 Not on Person</option>
                    </select>
                  )}
                  {item._type === 'weapon' && (
                    <>
                      <button
                        type="button"
                        className="btn gear-row__btn"
                        style={{
                          borderColor: item.is_equipped ? 'var(--theme-color)' : undefined,
                          color: item.is_equipped ? 'var(--theme-color)' : undefined,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleEquipWeapon(item.id);
                        }}
                      >
                        {item.is_equipped ? 'Unequip' : 'Equip'}
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger"
                        style={{ padding: '3px 6px', fontSize: '0.72rem', minHeight: 26, flexShrink: 0 }}
                        title="Delete weapon"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteWeapon(item.id, item.display_name || item.name);
                        }}
                      >
                        🗑️
                      </button>
                    </>
                  )}
                  {item._type === 'armor' && (() => {
                    const isArmorEq = Boolean(item.location && item.location !== 'Unequipped');
                    return (
                      <>
                        <button
                          type="button"
                          className="btn gear-row__btn"
                          style={{
                            borderColor: isArmorEq ? 'var(--theme-color)' : undefined,
                            color: isArmorEq ? 'var(--theme-color)' : undefined,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleEquipArmor(item.id);
                          }}
                        >
                          {isArmorEq ? 'Unequip' : 'Equip'}
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger"
                          style={{ padding: '3px 6px', fontSize: '0.72rem', minHeight: 26, flexShrink: 0 }}
                          title="Delete armor"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteArmor(item.id, item.name);
                          }}
                        >
                          🗑️
                        </button>
                      </>
                    );
                  })()}
                  {item._type === 'item' && isInventoryItemEquippable(item) && (
                    <button
                      type="button"
                      className="btn gear-row__btn"
                      style={{
                        borderColor: item.is_equipped ? 'var(--theme-color)' : undefined,
                        color: item.is_equipped ? 'var(--theme-color)' : undefined,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleEquipItem(item.id);
                      }}
                    >
                      {item.is_equipped ? 'Unequip' : 'Equip'}
                    </button>
                  )}
                  <span className="gear-row__meta">
                    <span className="gear-row__qty">×{item.quantity || 1}</span>
                    <span className="skill-row__value gear-row__weight">
                      {item.weight ? (item.weight.toString().includes('kg') ? item.weight : `${item.weight} kg`) : '—'}
                    </span>
                  </span>
                </div>
              </div>
              );
            })}
          </div>
        ))
      )}

      {/* Not on Person (Stashed in Quarters / Ship — excluded from Encumbrance) */}
      {stashedAll.length > 0 && (
        <div className="glass-card" style={{ padding: '10px 12px', marginTop: 'var(--space-md)', borderColor: 'rgba(148, 163, 184, 0.35)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
              📦 Not on Person (Stashed){' '}
              <span style={{ fontWeight: 500, color: 'var(--text-secondary)', fontSize: '0.76rem' }}>
                ({stashedAll.length} item{stashedAll.length !== 1 ? 's' : ''} · {stashedWeight.toFixed(1)} kg — excluded from carry weight)
              </span>
            </span>
          </div>
          {stashedAll.map(item => {
            const attachedMods: { name: string; quality?: string }[] =
              (item._type === 'weapon' || item._type === 'armor') && Array.isArray(item.mods)
                ? item.mods.filter((m: any) => m && m.name)
                : [];
            return (
              <div
                key={`stashed-${item._type}-${item.id}`}
                className="skill-row gear-row"
                onClick={() => handleEdit(item)}
                style={{ cursor: 'pointer', opacity: 0.88 }}
              >
                <div className="gear-row__main">
                  <span className="gear-row__title">{item.name || item.display_name}</span>
                  {item.quality && item.quality !== 'Common' && (
                    <span className="gear-row__tag">[{item.quality}]</span>
                  )}
                  <span className="gear-row__tag" style={{ opacity: 0.75 }}>
                    [{item._type === 'weapon' ? item.category : item._type === 'armor' ? 'Armor' : (item.category || 'Gear')}]
                  </span>
                  {attachedMods.length > 0 && (
                    <span style={{ flexBasis: '100%', fontSize: '0.7rem', color: '#93c5fd', marginTop: 2 }}>
                      🔧 {attachedMods.map(m => m.quality && m.quality !== 'Common' ? `${m.name} (${m.quality})` : m.name).join(', ')}
                    </span>
                  )}
                </div>
                <div className="gear-row__controls">
                  <select
                    className="input gear-row__select"
                    value="stashed"
                    onClick={e => e.stopPropagation()}
                    onChange={e => {
                      e.stopPropagation();
                      const v = e.target.value;
                      if (item._type === 'item') {
                        handleMoveItemContainer(item.id, v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null);
                      } else if (item._type === 'weapon') {
                        handleMoveWeaponContainer(item.id, v === 'stashed' ? 'stashed' : null);
                      } else if (item._type === 'armor') {
                        handleMoveArmorContainer(item.id, v === 'stashed' ? 'stashed' : null);
                      }
                    }}
                    title="Move back On Person"
                  >
                    <option value="">On Person</option>
                    {item._type === 'item' && !isContainerGear(item.name) && <option value="backpack">🎒 Backpack</option>}
                    {item._type === 'item' && !isContainerGear(item.name) && <option value="combat_vest">🦺 Combat Vest</option>}
                    <option value="stashed">📦 Not on Person</option>
                  </select>
                  <span className="gear-row__meta">
                    <span className="gear-row__qty">×{item.quantity || 1}</span>
                    <span className="skill-row__value gear-row__weight">
                      {item.weight ? (item.weight.toString().includes('kg') ? item.weight : `${item.weight} kg`) : '—'}
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add from Template Modal */}
      {showTemplateModal && (
        <EditModal title="Add from Master Data Sheet" onClose={() => setShowTemplateModal(false)}>
          {loadingTemplates ? (
            <div style={{ padding: 'var(--space-lg)', textAlign: 'center' }}>Loading templates...</div>
          ) : (
            <div style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: '8px' }}>
              
              <div style={{ marginBottom: 'var(--space-md)' }}>
                <label className="stat-edit-form__label">
                  Select Quality (Applies to next added item)
                  <select
                    className="input"
                    value={selectedQuality}
                    onChange={e => setSelectedQuality(e.target.value)}
                  >
                    <option value="Poor">Poor</option>
                    <option value="Common">Common</option>
                    <option value="Good">Good</option>
                    <option value="Best">Best</option>
                  </select>
                </label>
              </div>

              <div className="skill-category" style={{ marginTop: 0 }}>Weapons</div>
              <select className="input" onChange={e => {
                const tmpl = weaponTemplates.find(t => t.name === e.target.value);
                if (tmpl) handleAddFromTemplate(tmpl, 'weapon');
              }} defaultValue="">
                <option value="" disabled>Select Weapon...</option>
                {weaponTemplates.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
              </select>

              <div className="skill-category">Armor</div>
              <select className="input" onChange={e => {
                const tmpl = armorTemplates.find(t => t.name === e.target.value);
                if (tmpl) handleAddFromTemplate(tmpl, 'armor');
              }} defaultValue="">
                <option value="" disabled>Select Armor...</option>
                {armorTemplates.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
              </select>

              <div className="skill-category">Gear (Tools, Consumables, Ammo)</div>
              <select className="input" onChange={e => {
                const tmpl = gearTemplates.find(t => t.name === e.target.value);
                if (tmpl) handleAddFromTemplate(tmpl, 'gear');
              }} defaultValue="">
                <option value="" disabled>Select Gear...</option>
                {gearTemplates.filter(t => t.category !== 'Armor Mod').map(t => <option key={t.name} value={t.name}>{t.name} ({t.category})</option>)}
              </select>

              <div className="skill-category">Armor Mods</div>
              {(() => {
                const armorModTemplates = gearTemplates.filter(t => t.category === 'Armor Mod');
                const qualityKey = selectedQuality.toLowerCase() as 'poor' | 'common' | 'good' | 'best';
                return (
                  <>
                    <select className="input" onChange={e => {
                      const tmpl = armorModTemplates.find(t => t.name === e.target.value);
                      if (tmpl) handleAddFromTemplate(tmpl, 'gear');
                      e.target.value = '';
                    }} defaultValue="">
                      <option value="" disabled>Select Armor Mod...</option>
                      {armorModTemplates.map(t => {
                        const hasEffect = t.effects?.[qualityKey];
                        return (
                          <option key={t.name} value={t.name} disabled={!hasEffect && qualityKey !== 'common'}>
                            {t.name}{t.usedWith ? ` — ${t.usedWith}` : ''}{!hasEffect && qualityKey !== 'common' ? ' (N/A at this quality)' : ''}
                          </option>
                        );
                      })}
                    </select>
                    {armorModTemplates.length > 0 && (
                      <div style={{ marginTop: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                        Effect preview based on <strong>{selectedQuality}</strong> quality. Change quality above to see different effects.
                      </div>
                    )}
                  </>
                );
              })()}

            </div>
          )}
        </EditModal>
      )}

      {/* Edit Custom Item Modal */}
      {editingItem && (
        <EditModal title={isNew ? 'Add Custom Item' : 'Edit Item'} onClose={() => setEditingItem(null)}>
          <div className="stat-edit-form">
            <label className="stat-edit-form__label">
              Name *
              <input
                className="input"
                value={editingItem.name || ''}
                onChange={e => setEditingItem({ ...editingItem, name: e.target.value })}
                autoFocus
              />
            </label>
            <label className="stat-edit-form__label">
              Description
              <input
                className="input"
                value={editingItem.description || ''}
                onChange={e => setEditingItem({ ...editingItem, description: e.target.value })}
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-sm)' }}>
              <label className="stat-edit-form__label">
                Quantity
                <input
                  className="input"
                  type="number"
                  value={editingItem.quantity || 1}
                  onChange={e => setEditingItem({ ...editingItem, quantity: parseInt(e.target.value) || 1 })}
                  min={1}
                />
              </label>
              <label className="stat-edit-form__label">
                Weight (kg)
                <input
                  className="input"
                  value={editingItem.weight || ''}
                  onChange={e => setEditingItem({ ...editingItem, weight: e.target.value })}
                />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-sm)' }}>
              <label className="stat-edit-form__label">
                Category
                <select
                  className="input"
                  value={editingItem.category || 'Gear'}
                  onChange={e => setEditingItem({ ...editingItem, category: e.target.value })}
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="stat-edit-form__label">
                Quality
                <select
                  className="input"
                  value={editingItem.quality || 'Common'}
                  onChange={e => {
                    const newQuality = e.target.value;
                    const qualityKey = newQuality.toLowerCase() as 'poor' | 'common' | 'good' | 'best';
                    // Auto-update description if this is an Armor Mod with effects
                    const newDescription = editingItem.effects?.[qualityKey] || editingItem.description;
                    setEditingItem({ ...editingItem, quality: newQuality, description: newDescription || editingItem.description });
                  }}
                >
                  <option value="Poor">Poor</option>
                  <option value="Common">Common</option>
                  <option value="Good">Good</option>
                  <option value="Best">Best</option>
                </select>
              </label>
            </div>
            <label className="stat-edit-form__label">
              Storage Location
              <select
                className="input"
                value={editingItem.container || ''}
                onChange={e => {
                  const v = e.target.value;
                  const nextCont = v === 'backpack' || v === 'combat_vest' || v === 'stashed' ? v : null;
                  setEditingItem({
                    ...editingItem,
                    container: nextCont,
                    ...(nextCont ? { is_equipped: false } : {}),
                  });
                }}
              >
                <option value="">On Person (Carried)</option>
                {!isContainerGear(editingItem.name) && <option value="backpack">🎒 Backpack</option>}
                {!isContainerGear(editingItem.name) && <option value="combat_vest">🦺 Combat Vest</option>}
                <option value="stashed">📦 Not on Person (Stashed)</option>
              </select>
            </label>
            {/* Show quality-specific effects for Armor Mods */}
            {editingItem.effects && editingItem.category === 'Armor Mod' && (
              <div style={{ marginTop: 'var(--space-sm)', padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px', fontWeight: 600 }}>Effect at {editingItem.quality || 'Common'} quality:</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                  {editingItem.effects[(editingItem.quality || 'Common').toLowerCase() as 'poor' | 'common' | 'good' | 'best'] || 'No specific effect at this quality level.'}
                </div>
              </div>
            )}
          </div>
          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
            {!isNew && (
              <button className="btn btn--danger" style={{ marginRight: 'auto' }} onClick={handleDeleteItem}>Delete</button>
            )}
            <button className="btn" onClick={() => setEditingItem(null)}>Cancel</button>
            <button className="btn btn--primary" onClick={handleSaveItem} disabled={!editingItem.name?.trim()}>Save</button>
          </div>
        </EditModal>
      )}
      {/* Quick Edit Weapon Modal (Gear Tab) */}
      {editingGearWeapon && (
        <EditModal title={`⚔️ ${editingGearWeapon.name}`} onClose={() => setEditingGearWeapon(null)}>
          <div className="stat-edit-form" style={{ gap: '10px' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <span><strong>Category:</strong> {editingGearWeapon.category}</span>
              <span><strong>Quality:</strong> {editingGearWeapon.quality}</span>
              {editingGearWeapon.damage && <span><strong>Dmg:</strong> {editingGearWeapon.damage}</span>}
              {editingGearWeapon.pen !== null && <span><strong>Pen:</strong> {editingGearWeapon.pen}</span>}
              {editingGearWeapon.weight && <span><strong>Wt:</strong> {editingGearWeapon.weight}</span>}
            </div>

            {editingGearWeapon.mods.length > 0 && (
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>🔧 Attached Mods</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)' }}>
                  {editingGearWeapon.mods.map(m => m.quality && m.quality !== 'Common' ? `${m.name} (${m.quality})` : m.name).join(', ')}
                </div>
              </div>
            )}

            {editingGearWeapon.isOrdnance && (
              <label className="stat-edit-form__label">
                Quantity
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={editingGearWeapon.quantity}
                  onChange={e => setEditingGearWeapon({ ...editingGearWeapon, quantity: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                />
              </label>
            )}

            <label className="stat-edit-form__label">
              Carried / Storage
              <select
                className="input"
                value={editingGearWeapon.container || ''}
                onChange={e => {
                  const nextCont = e.target.value === 'stashed' ? 'stashed' : null;
                  setEditingGearWeapon({
                    ...editingGearWeapon,
                    container: nextCont,
                    ...(nextCont === 'stashed' ? { is_equipped: false } : {}),
                  });
                }}
              >
                <option value="">On Person (Carried)</option>
                <option value="stashed">📦 Not on Person (Stashed — excluded from weight)</option>
              </select>
            </label>

            {editingGearWeapon.container !== 'stashed' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editingGearWeapon.is_equipped}
                  onChange={e => setEditingGearWeapon({ ...editingGearWeapon, is_equipped: e.target.checked })}
                />
                <span>Equipped</span>
              </label>
            )}

            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Full weapon stats, mods, and magazines are edited in the <strong>Weapons</strong> tab.
            </div>
          </div>
          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
            <button
              className="btn btn--danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                const target = editingGearWeapon;
                setEditingGearWeapon(null);
                await handleDeleteWeapon(target.id, target.name);
              }}
            >
              Delete
            </button>
            <button className="btn" onClick={() => setEditingGearWeapon(null)}>Cancel</button>
            <button className="btn btn--primary" onClick={handleSaveGearWeapon}>Save</button>
          </div>
        </EditModal>
      )}

      {/* Quick Edit Armor Modal (Gear Tab) */}
      {editingGearArmor && (
        <EditModal title={`🛡️ ${editingGearArmor.name}`} onClose={() => setEditingGearArmor(null)}>
          <div className="stat-edit-form" style={{ gap: '10px' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <span><strong>AP:</strong> {editingGearArmor.ap}</span>
              <span><strong>Quality:</strong> {editingGearArmor.quality}</span>
              <span><strong>Status:</strong> {editingGearArmor.location}</span>
            </div>

            {editingGearArmor.mods.length > 0 && (
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>🔧 Attached Mods</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)' }}>
                  {editingGearArmor.mods.map(m => m.quality && m.quality !== 'Common' ? `${m.name} (${m.quality})` : m.name).join(', ')}
                </div>
              </div>
            )}

            <label className="stat-edit-form__label">
              Carried / Storage
              <select
                className="input"
                value={editingGearArmor.container || ''}
                onChange={e => {
                  const nextCont = e.target.value === 'stashed' ? 'stashed' : null;
                  setEditingGearArmor({
                    ...editingGearArmor,
                    container: nextCont,
                    ...(nextCont === 'stashed' ? { isEquipped: false } : {}),
                  });
                }}
              >
                <option value="">On Person (Carried)</option>
                <option value="stashed">📦 Not on Person (Stashed — excluded from weight)</option>
              </select>
            </label>

            {editingGearArmor.container !== 'stashed' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editingGearArmor.isEquipped}
                  onChange={e => setEditingGearArmor({ ...editingGearArmor, isEquipped: e.target.checked })}
                />
                <span>Equipped</span>
              </label>
            )}

            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Full AP and armor mods are edited in the <strong>Armor</strong> tab.
            </div>
          </div>
          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
            <button
              className="btn btn--danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                const target = editingGearArmor;
                setEditingGearArmor(null);
                await handleDeleteArmor(target.id, target.name);
              }}
            >
              Delete
            </button>
            <button className="btn" onClick={() => setEditingGearArmor(null)}>Cancel</button>
            <button className="btn btn--primary" onClick={handleSaveGearArmor}>Save</button>
          </div>
        </EditModal>
      )}
    </div>
  );
}
