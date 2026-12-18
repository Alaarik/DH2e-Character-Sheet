import { useState, useEffect, useMemo } from 'react';
import EditModal from './EditModal';
import ChannelSearchSelect, { DiscordChannelOption } from './ChannelSearchSelect';
import { resolveOperativeFlair } from '../data/operativeFlair';
import { lookupArmorSetPiece } from '../data/armorSets';
import { CYBERNETICS_DATA } from '../data/cybernetics';
import {
  AVAILABILITY_LADDER,
  CRAFTSMANSHIP_MODS,
  SLIP_CLASSES,
  SLIP_CLASS_META,
  CraftsmanshipTier,
  QuantityBucket,
  SlipClass,
  SlipWallet,
  TradeInEntry,
  normalizeAvailability,
  getQuantityModifier,
  getTradeInBonus,
  computeSheetItemTradeInValue,
  getTotalSlips,
  getRecommendedSlipClass,
  calculateRequisition,
  detectSheetRequisitionAbilities,
  resolvePaperworkTestOption,
  PaperworkTestResult,
} from '../data/requisitionRules';
import {
  PATTERN_FEATURE_TABLES,
  PatternItemContext,
  getPatternTableForCategory,
  getPatternFeatureEligibility,
} from '../data/patternFeatures';

interface CatalogItem {
  name: string;
  category: string;
  availability: string;
  weight?: string;
  family?: string;
  weaponClass?: string;
  rof?: string;
  magazine?: number | null;
  damageType?: string;
  range?: string;
  qualities?: string[];
  notes?: string;
  armorType?: string;
  armorLocation?: string;
}

interface DiscordChannel {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
}

interface Props {
  character: any;
  onClose: () => void;
  onOpenSlipTracker?: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

const CATEGORIES = [
  { value: 'RangedWeapon', label: 'Ranged Weapon' },
  { value: 'MeleeWeapon', label: 'Melee Weapon' },
  { value: 'Armor', label: 'Armor' },
  { value: 'WeaponMod', label: 'Weapon Mod' },
  { value: 'ArmorMod', label: 'Armor Mod' },
  { value: 'Cybernetic', label: 'Cybernetic' },
  { value: 'Tools', label: 'Tools & Gear' },
  { value: 'Consumable', label: 'Consumable' },
  { value: 'Ammo', label: 'Special Ammo' },
  { value: 'Custom', label: 'Custom Item' },
];

const CRAFTSMANSHIPS: CraftsmanshipTier[] = ['Poor', 'Common', 'Good', 'Best'];
const QUANTITY_BUCKETS: QuantityBucket[] = ['1', '2-4', '5-10', '11-100', '100+'];

export default function RequisitionModal({ character, onClose, onOpenSlipTracker, toast }: Props) {
  const [catalog, setCatalog] = useState<Record<string, CatalogItem[]>>({});
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [defaultChannelId, setDefaultChannelId] = useState<string>('');
  const [channelId, setChannelId] = useState<string>('');
  const [botOnline, setBotOnline] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{
    channelName: string;
    finalTarget: number;
    exceedsCap: boolean;
    paperworkTest?: PaperworkTestResult;
    paperworkDenied?: boolean;
    slipConsumed?: boolean;
    slipsRemaining?: number;
  } | null>(null);
  const [slips, setSlips] = useState<SlipWallet>({
    reprobate: Number(character?.req_slips_reprobate ?? 0) || 0,
    auric: Number(character?.req_slips_auric ?? 0) || 0,
    exemplar: Number(character?.req_slips_exemplar ?? 0) || 0,
  });
  const [selectedSlipClass, setSelectedSlipClass] = useState<SlipClass | ''>('');

  // Step 1: Item + Craftsmanship + Quantity
  const [category, setCategory] = useState<string>('RangedWeapon');
  const [itemSearch, setItemSearch] = useState<string>('');
  const [itemDropdownOpen, setItemDropdownOpen] = useState<boolean>(false);
  const [itemName, setItemName] = useState<string>('');
  const [itemWeight, setItemWeight] = useState<string>('');
  const [availability, setAvailability] = useState<string>('Average');
  const [craftsmanship, setCraftsmanship] = useState<CraftsmanshipTier>('Common');
  const [quantityBucket, setQuantityBucket] = useState<QuantityBucket>('1');

  // Step 2: Patterns
  const [patternMode, setPatternMode] = useState<'none' | 'choose' | 'table11'>('none');
  const [positiveFeatures, setPositiveFeatures] = useState<string[]>([]);
  const [negativeFeatures, setNegativeFeatures] = useState<string[]>([]);
  const [randomPositiveCount, setRandomPositiveCount] = useState<number>(0);
  const [randomNegativeCount, setRandomNegativeCount] = useState<number>(0);

  // Step 3: Talents, Trade-Ins, Commerce & Justification
  const [useFellowship, setUseFellowship] = useState<boolean>(false);
  const [selectedAvailIds, setSelectedAvailIds] = useState<string[]>([]);
  const [tradeIns, setTradeIns] = useState<TradeInEntry[]>([]);
  const [tradeSearch, setTradeSearch] = useState<string>('');
  const [tradeName, setTradeName] = useState<string>('');
  const [tradeAvail, setTradeAvail] = useState<string>('Common');
  const [commerceMod, setCommerceMod] = useState<number>(0);
  const [justification, setJustification] = useState<string>('');
  const [fpPreRollBonus, setFpPreRollBonus] = useState<boolean>(false);

  const flair = useMemo(
    () => resolveOperativeFlair(character?.elite_advances, character?.traits),
    [character?.elite_advances, character?.traits]
  );

  const felStat = useMemo(() => {
    const ch = (character?.characteristics || []).find((c: any) => String(c.abbrev || '').toUpperCase() === 'FEL');
    return ch ? Number(ch.total ?? ch.base_value ?? 0) : 0;
  }, [character?.characteristics]);

  const paperworkOption = useMemo(() => {
    const intCh = (character?.characteristics || []).find((c: any) => String(c.abbrev || '').toUpperCase() === 'INT');
    const intVal = intCh ? Number(intCh.total ?? intCh.base_value ?? 0) : 0;
    const skillInputs = (character?.skills || []).map((s: any) => {
      let rank = -20;
      if (s.plus_30) rank = 30;
      else if (s.plus_20) rank = 20;
      else if (s.plus_10) rank = 10;
      else if (s.trained) rank = 0;
      const isTrained = Boolean(s.trained || s.plus_10 || s.plus_20 || s.plus_30);
      const total = Math.max(0, intVal + rank + Number(s.talent || 0));
      return {
        name: String(s.name || ''),
        total,
        trained: isTrained,
      };
    });
    return resolvePaperworkTestOption({ intValue: intVal, skills: skillInputs });
  }, [character?.characteristics, character?.skills]);

  const sheetAbilities = useMemo(() => {
    const names = [
      ...((character?.talents || []).map((t: any) => String(t.name || ''))),
      ...((character?.traits || []).map((t: any) => String(typeof t === 'string' ? t : t?.name || ''))),
    ];
    return detectSheetRequisitionAbilities({
      talentAndTraitNames: names,
      background: character?.background,
      role: character?.role,
    });
  }, [character]);

  const activeAvailAbilities = useMemo(
    () => sheetAbilities.availAbilities.filter(a => selectedAvailIds.includes(a.id)),
    [sheetAbilities.availAbilities, selectedAvailIds]
  );
  const totalAvailShiftSteps = activeAvailAbilities.reduce((sum, a) => sum + a.steps, 0);
  const activeAvailLabels = activeAvailAbilities.map(a => `${a.name} (+${a.steps})`);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [catRes, chRes, slipRes] = await Promise.all([
          fetch('/api/requisition/catalog', { credentials: 'include' }),
          fetch('/api/rolls/channels', { credentials: 'include' }),
          fetch(`/api/requisition/slips/${character.id}`, { credentials: 'include' }),
        ]);
        if (!active) return;
        if (catRes.ok) {
          const catData = await catRes.json();
          const loaded = catData.catalog || {};
          if (!Array.isArray(loaded.Cybernetic) || loaded.Cybernetic.length === 0) {
            loaded.Cybernetic = CYBERNETICS_DATA.map(c => ({
              name: c.name,
              category: 'Cybernetic',
              availability: normalizeAvailability(c.availability || 'Average').name,
              notes: c.craftsmanship.Common?.description
                || c.craftsmanship.Good?.description
                || c.craftsmanship.Best?.description
                || c.craftsmanship.Poor?.description
                || undefined,
            }));
          }
          setCatalog(loaded);
        } else {
          setBotOnline(false);
        }
        if (chRes.ok) {
          const chData = await chRes.json();
          const chList: DiscordChannelOption[] = (Array.isArray(chData.channels) ? chData.channels : [])
            .filter((c: DiscordChannelOption) => !c.isThread);
          setChannels(chList);
          const reqChannel = chList.find(c => c.name.trim().toLowerCase() === 'requisitions-tests');
          const defId = reqChannel?.id || chData.defaultChannelId || '';
          setDefaultChannelId(defId);
          if (!defId && chList.length > 0) {
            setChannelId(chList[0].id);
          }
          setBotOnline(Boolean(chData.botOnline));
        }
        if (slipRes.ok) {
          const slipData = await slipRes.json();
          if (slipData?.slips) setSlips(slipData.slips);
        }
      } catch {
        if (active) setBotOnline(false);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [character.id]);

  const categoryItems = useMemo(() => {
    const list = catalog[category] || [];
    const q = itemSearch.trim().toLowerCase();
    return list.filter(i => !q || i.name.toLowerCase().includes(q)).slice(0, 250);
  }, [catalog, category, itemSearch]);

  // Match the selected item against the authoritative Armory catalog when category !== 'Custom'
  const matchedCatalogItem = useMemo(() => {
    if (category === 'Custom' || !itemName.trim()) return null;
    const list = catalog[category] || [];
    const q = itemName.trim().toLowerCase();
    return list.find(i => i.name.trim().toLowerCase() === q) || null;
  }, [catalog, category, itemName]);

  // Availability is ALWAYS pulled directly from the catalog item (only manually chosen for Custom items)
  const resolvedBaseAvailability = category === 'Custom'
    ? availability
    : (matchedCatalogItem?.availability || 'Average');

  const patternTableType = getPatternTableForCategory(category);
  const patternTable = PATTERN_FEATURE_TABLES[patternTableType];
  const totalPatternCount = positiveFeatures.length + negativeFeatures.length + randomPositiveCount + randomNegativeCount;

  const patternItemContext = useMemo<PatternItemContext>(() => ({
    category,
    craftsmanship,
    name: matchedCatalogItem?.name || itemName.trim() || undefined,
    family: matchedCatalogItem?.family,
    weaponClass: matchedCatalogItem?.weaponClass,
    rof: matchedCatalogItem?.rof,
    magazine: matchedCatalogItem?.magazine,
    damageType: matchedCatalogItem?.damageType,
    range: matchedCatalogItem?.range,
    qualities: matchedCatalogItem?.qualities,
    notes: matchedCatalogItem?.notes,
    armorType: matchedCatalogItem?.armorType,
    armorLocation: matchedCatalogItem?.armorLocation,
  }), [category, craftsmanship, matchedCatalogItem, itemName]);

  const posEligibilityList = useMemo(
    () => patternTable.positive.map(f => ({
      feature: f,
      ...getPatternFeatureEligibility(patternTableType, 'positive', f.name, patternItemContext),
    })),
    [patternTable, patternTableType, patternItemContext]
  );

  const negEligibilityList = useMemo(
    () => patternTable.negative.map(f => ({
      feature: f,
      ...getPatternFeatureEligibility(patternTableType, 'negative', f.name, patternItemContext),
    })),
    [patternTable, patternTableType, patternItemContext]
  );

  const eligiblePosCount = posEligibilityList.filter(x => x.eligible).length;
  const eligibleNegCount = negEligibilityList.filter(x => x.eligible).length;

  // Reset pattern picks if category switches to a different pattern table type
  useEffect(() => {
    setPositiveFeatures([]);
    setNegativeFeatures([]);
    setRandomPositiveCount(0);
    setRandomNegativeCount(0);
  }, [patternTableType]);

  // Automatically drop any previously chosen feature that becomes ineligible when item or Craftsmanship changes
  useEffect(() => {
    const nextPos = positiveFeatures.filter(name => getPatternFeatureEligibility(patternTableType, 'positive', name, patternItemContext).eligible);
    const nextNeg = negativeFeatures.filter(name => getPatternFeatureEligibility(patternTableType, 'negative', name, patternItemContext).eligible);
    if (nextPos.length !== positiveFeatures.length) {
      setPositiveFeatures(nextPos);
    }
    if (nextNeg.length !== negativeFeatures.length) {
      setNegativeFeatures(nextNeg);
    }
    setRandomPositiveCount(c => Math.min(c, Math.max(0, eligiblePosCount - nextPos.length)));
    setRandomNegativeCount(c => Math.min(c, Math.max(0, eligibleNegCount - nextNeg.length)));
  }, [patternTableType, patternItemContext, eligiblePosCount, eligibleNegCount, positiveFeatures, negativeFeatures]);

  const totalSlips = getTotalSlips(slips);
  const effectiveSlipClass: SlipClass = useMemo(() => {
    if (selectedSlipClass && (slips[selectedSlipClass] || 0) > 0) return selectedSlipClass;
    const firstOwned = SLIP_CLASSES.find(c => (slips[c] || 0) > 0);
    return firstOwned || flair.tier;
  }, [selectedSlipClass, slips, flair.tier]);

  const activeSlipMeta = SLIP_CLASS_META[effectiveSlipClass];

  const baseInf = Number(character?.influence || 0);
  const baseStatValue = useFellowship && sheetAbilities.hasContactNetwork && felStat > 0 ? felStat : baseInf;
  const baseStatLabel: 'Influence' | 'Fellowship' = useFellowship && sheetAbilities.hasContactNetwork && felStat > 0 ? 'Fellowship' : 'Influence';

  const pendingManualTradeIn = useMemo<TradeInEntry | null>(() => {
    const clean = tradeName.trim();
    if (!clean || tradeIns.length >= 10) return null;
    const avail = normalizeAvailability(tradeAvail);
    return {
      name: `${clean} (${avail.name})`,
      bonus: getTradeInBonus(avail.mod),
      availability: avail.name,
      sourceType: 'manual',
    };
  }, [tradeName, tradeAvail, tradeIns.length]);

  const effectiveTradeIns = useMemo(
    () => (pendingManualTradeIn ? [...tradeIns, pendingManualTradeIn] : tradeIns),
    [tradeIns, pendingManualTradeIn]
  );

  const calc = useMemo(
    () =>
      calculateRequisition({
        baseStatValue,
        baseStatLabel,
        operativeTier: flair.tier,
        slipClass: effectiveSlipClass,
        availabilityRaw: resolvedBaseAvailability,
        availabilityShiftSteps: totalAvailShiftSteps,
        availabilityShiftLabels: activeAvailLabels,
        craftsmanship,
        quantityBucket,
        positiveFeatures: patternMode === 'choose' ? positiveFeatures : [],
        negativeFeatures: patternMode === 'choose' ? negativeFeatures : [],
        positiveCountOverride: patternMode === 'choose' ? (positiveFeatures.length + randomPositiveCount) : undefined,
        negativeCountOverride: patternMode === 'choose' ? (negativeFeatures.length + randomNegativeCount) : undefined,
        usedPatternTable11: patternMode === 'table11',
        tradeIns: effectiveTradeIns,
        commerceMod,
        sacrificeCount: 0,
        fpPreRollBonus,
      }),
    [
      baseStatValue,
      baseStatLabel,
      flair.tier,
      effectiveSlipClass,
      resolvedBaseAvailability,
      totalAvailShiftSteps,
      activeAvailLabels,
      craftsmanship,
      quantityBucket,
      patternMode,
      positiveFeatures,
      negativeFeatures,
      randomPositiveCount,
      randomNegativeCount,
      effectiveTradeIns,
      commerceMod,
      fpPreRollBonus,
    ]
  );

  // If current slip class cap is exceeded, check whether the character owns a higher-class slip that covers this mod
  const suggestedUpgradeSlip = useMemo(() => {
    if (!calc.exceedsCap || totalSlips <= 0) return null;
    const rec = getRecommendedSlipClass(slips, calc.preCapModifier);
    if (!rec || rec === effectiveSlipClass) return null;
    const recCap = SLIP_CLASS_META[rec].cap;
    return (recCap === null || calc.preCapModifier >= recCap) ? rec : null;
  }, [calc.exceedsCap, calc.preCapModifier, totalSlips, slips, effectiveSlipClass]);

  const effectiveChannelId = channelId || defaultChannelId;
  const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

  const handleAddTradeIn = () => {
    const clean = tradeName.trim();
    if (!clean || tradeIns.length >= 10) return;
    const avail = normalizeAvailability(tradeAvail);
    const bonus = getTradeInBonus(avail.mod);
    setTradeIns(prev => [...prev, {
      name: `${clean} (${avail.name})`,
      bonus,
      availability: avail.name,
      sourceType: 'manual',
    }]);
    setTradeName('');
  };

  // Build live list of the character's sheet items (Weapons, Armour, Inventory) with auto-resolved Availability
  const ownedTradeables = useMemo(() => {
    const allCatalog: CatalogItem[] = Object.values(catalog).flat();
    const lookupAvail = (rawName: string): string => {
      const clean = rawName
        .replace(/\s*\((?:poor|common|good|best)(?:\s+craftsmanship)?\)\s*$/i, '')
        .replace(/\s*\((?:(?:head|body|arms|legs|left arm|right arm|left leg|right leg|l\.arm|r\.arm|l\.leg|r\.leg)(?:\s*\/\s*)?)+\)\s*$/i, '')
        .trim()
        .toLowerCase();
      const found = allCatalog.find(i => i.name.trim().toLowerCase() === clean);
      if (found?.availability) return found.availability;
      const setPiece = lookupArmorSetPiece(rawName);
      return setPiece?.availability || 'Average';
    };

    const items: {
      key: string;
      sourceType: 'weapon' | 'armor' | 'inventory';
      sourceId: number;
      name: string;
      tag: string;
      availability: string;
      availMod: number;
      bonus: number;
      maxQty: number;
    }[] = [];

    for (const w of (character?.weapons || [])) {
      if (!w?.id || !w?.name) continue;
      const avail = normalizeAvailability(lookupAvail(w.name));
      const tiVal = computeSheetItemTradeInValue({
        baseAvailName: avail.name,
        baseAvailMod: avail.mod,
        reqMod: w.req_mod,
        quality: w.quality,
        mods: w.mods,
      });
      items.push({
        key: `weapon:${w.id}`,
        sourceType: 'weapon',
        sourceId: Number(w.id),
        name: String(w.display_name || w.name),
        tag: 'Weapon',
        availability: tiVal.label,
        availMod: tiVal.effectiveMod,
        bonus: tiVal.bonus,
        maxQty: 1,
      });
    }
    const seenEquippedArmor = new Set<string>();
    for (const a of (character?.armor || [])) {
      if (!a?.id || !a?.name) continue;
      const isEq = Boolean(a.location && String(a.location).toLowerCase() !== 'unequipped');
      if (isEq) {
        const dedupKey = `${String(a.name).trim().toLowerCase()}|${String(a.quality || 'common').trim().toLowerCase()}`;
        if (seenEquippedArmor.has(dedupKey)) continue;
        seenEquippedArmor.add(dedupKey);
      }
      const avail = normalizeAvailability(lookupAvail(a.name));
      const tiVal = computeSheetItemTradeInValue({
        baseAvailName: avail.name,
        baseAvailMod: avail.mod,
        reqMod: a.req_mod,
        quality: a.quality,
        mods: a.mods,
      });
      items.push({
        key: `armor:${a.id}`,
        sourceType: 'armor',
        sourceId: Number(a.id),
        name: String(a.name),
        tag: 'Armour',
        availability: tiVal.label,
        availMod: tiVal.effectiveMod,
        bonus: tiVal.bonus,
        maxQty: 1,
      });
    }
    for (const inv of (character?.inventory || [])) {
      if (!inv?.id || !inv?.name) continue;
      const avail = normalizeAvailability(lookupAvail(inv.name));
      const tiVal = computeSheetItemTradeInValue({
        baseAvailName: avail.name,
        baseAvailMod: avail.mod,
        reqMod: inv.req_mod,
        quality: inv.quality,
        description: inv.description,
      });
      items.push({
        key: `inventory:${inv.id}`,
        sourceType: 'inventory',
        sourceId: Number(inv.id),
        name: String(inv.name),
        tag: String(inv.category || 'Gear'),
        availability: tiVal.label,
        availMod: tiVal.effectiveMod,
        bonus: tiVal.bonus,
        maxQty: Math.max(1, Number(inv.quantity ?? 1) || 1),
      });
    }
    items.sort((a, b) => b.bonus - a.bonus || a.name.localeCompare(b.name));
    return items;
  }, [catalog, character?.weapons, character?.armor, character?.inventory]);

  const filteredOwnedTradeables = useMemo(() => {
    const q = tradeSearch.trim().toLowerCase();
    if (!q) return ownedTradeables;
    return ownedTradeables.filter(
      o => o.name.toLowerCase().includes(q) || o.tag.toLowerCase().includes(q) || o.availability.toLowerCase().includes(q)
    );
  }, [ownedTradeables, tradeSearch]);

  const handleAddOwnedTradeIn = (key: string) => {
    if (!key || tradeIns.length >= 10) return;
    const item = ownedTradeables.find(o => o.key === key);
    if (!item) return;
    const used = tradeIns.filter(t => t.sourceType === item.sourceType && t.sourceId === item.sourceId).length;
    if (used >= item.maxQty) return;
    setTradeIns(prev => [...prev, {
      name: `${item.name} (${item.availability})`,
      bonus: item.bonus,
      availability: item.availability,
      sourceType: item.sourceType,
      sourceId: item.sourceId,
    }]);
  };

  const handleSubmit = async () => {
    if (totalSlips <= 0 || (slips[effectiveSlipClass] || 0) <= 0) {
      setError('No Requisition Slips available! Log your mission slips in the 🎫 Slip Tracker before making a Requisition test.');
      return;
    }
    if (!itemName.trim()) {
      setError('Select or enter an Item Name first.');
      return;
    }
    if (category !== 'Custom' && !matchedCatalogItem) {
      setError('Pick an item from the Armory list (so Availability is pulled automatically), or switch Category to Custom Item.');
      return;
    }
    if (!effectiveChannelId) {
      setError('Select a Discord channel first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/requisition', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          characterId: character.id,
          channelId: effectiveChannelId,
          slipClass: effectiveSlipClass,
          category,
          itemName: matchedCatalogItem ? matchedCatalogItem.name : itemName.trim(),
          itemWeight: matchedCatalogItem?.weight || itemWeight || undefined,
          availabilityRaw: resolvedBaseAvailability,
          craftsmanship,
          quantityBucket,
          useFellowship: useFellowship && sheetAbilities.hasContactNetwork,
          selectedAvailAbilityIds: activeAvailAbilities.map(a => a.id),
          positiveFeatures: patternMode === 'choose' ? positiveFeatures : [],
          negativeFeatures: patternMode === 'choose' ? negativeFeatures : [],
          randomPositiveCount: patternMode === 'choose' ? randomPositiveCount : 0,
          randomNegativeCount: patternMode === 'choose' ? randomNegativeCount : 0,
          rollPatternTable11: patternMode === 'table11',
          tradeIns: effectiveTradeIns,
          commerceMod,
          specialJustificationText: justification.trim() || undefined,
          fpPreRollBonus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to send requisition to Discord.');
        return;
      }
      if (pendingManualTradeIn) {
        setTradeIns(effectiveTradeIns);
        setTradeName('');
      }
      setSentInfo({
        channelName: data.channelName,
        finalTarget: data.finalTarget,
        exceedsCap: Boolean(data.exceedsCap),
        paperworkTest: data.paperworkTest,
        paperworkDenied: Boolean(data.paperworkDenied),
        slipConsumed: Boolean(data.slipConsumed),
        slipsRemaining: data.slipsRemaining,
      });
      if (data.paperworkDenied) {
        if (data.slipConsumed && effectiveSlipClass) {
          setSlips(prev => ({
            ...prev,
            [effectiveSlipClass]: typeof data.slipsRemaining === 'number'
              ? Math.max(0, data.slipsRemaining)
              : Math.max(0, (prev[effectiveSlipClass] || 0) - 1),
          }));
        }
        toast?.error?.(`Paperwork Test failed — Requisition auto-denied & 1 ${activeSlipMeta.shortLabel} Slip consumed.`);
      } else {
        toast?.success(`Posted Requisition for ${itemName} to #${data.channelName}!`);
      }
    } catch {
      setError('Network error reaching server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <EditModal title={`📜 Requisition Test — ${character.name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '76vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* Requisition Slip Gate & Selector */}
        {totalSlips <= 0 ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(248, 113, 113, 0.12)',
              border: '1px solid rgba(248, 113, 113, 0.55)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: '#fca5a5' }}>
              <strong>🚫 No Requisition Slips Remaining (0)</strong>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Enter the slips you gained from your last mission before making a Requisition test.
              </div>
            </div>
            {onOpenSlipTracker && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  onClose();
                  onOpenSlipTracker();
                }}
              >
                🎫 Open Slip Tracker
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              🎫 Requisition Slip to Spend:
            </span>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {SLIP_CLASSES.map(cls => {
                const meta = SLIP_CLASS_META[cls];
                const cnt = slips[cls] || 0;
                const active = effectiveSlipClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    className={`btn btn--sm ${active ? 'btn--primary' : ''}`}
                    disabled={cnt <= 0}
                    style={cnt <= 0 ? { opacity: 0.4 } : undefined}
                    onClick={() => setSelectedSlipClass(cls)}
                  >
                    {meta.shortLabel} ({cnt}) · {meta.cap !== null ? `Cap ${meta.cap}` : 'No Cap'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Preview Summary Card */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-secondary)',
            border: `1px solid ${calc.exceedsCap || calc.quantityBlocked ? 'rgba(248, 113, 113, 0.55)' : 'var(--border-color)'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {activeSlipMeta.label} · {calc.operativeCap !== null ? `Cap ${calc.operativeCap}` : 'Unrestricted'}
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                {itemName ? `${craftsmanship} ${itemName}${quantityBucket !== '1' ? ` ×${quantityBucket}` : ''}` : 'Select an item below…'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Pre-GM Target ({baseStatLabel})
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--theme-color)' }}>
                {calc.finalTarget}{' '}
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  ({baseStatValue} {fmt(calc.totalModifier)}{calc.modifierClamped ? `, clamped from ${fmt(calc.rawTotalModifier)}` : ''})
                </span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 6, fontSize: '0.75rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ color: calc.exceedsCap || calc.quantityBlocked ? '#f87171' : '#4ade80', fontWeight: 600 }}>
              {calc.quantityBlocked
                ? `🔒 Quantity ${quantityBucket} is N/A for ${calc.effectiveAvail.name} (GM Special Approval needed)`
                : calc.exceedsCap
                  ? `⚠️ Slip Cap Exceeded: Pre-trade mod (${fmt(calc.preCapModifier)}) exceeds ${activeSlipMeta.label} limit (${calc.operativeCap}) — ${suggestedUpgradeSlip ? 'use a higher-class slip or request GM Special Requisition' : 'requires GM Special Requisition approval & justification'}`
                  : `✓ Pre-cap mod ${fmt(calc.preCapModifier)} within ${activeSlipMeta.label} limit`}
            </span>
            {suggestedUpgradeSlip && (
              <button
                type="button"
                className="btn btn--sm"
                style={{ borderColor: '#f59e0b', color: '#fbbf24' }}
                onClick={() => setSelectedSlipClass(suggestedUpgradeSlip)}
              >
                Switch to {SLIP_CLASS_META[suggestedUpgradeSlip].shortLabel} Slip ({SLIP_CLASS_META[suggestedUpgradeSlip].cap !== null ? `Cap ${SLIP_CLASS_META[suggestedUpgradeSlip].cap}` : 'Unrestricted'})
              </button>
            )}
          </div>
          {calc.tradeInTotal > 0 && (
            <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: 3 }}>
              🤝 Trade-Ins applied: <strong>+{calc.tradeInTotal}</strong> ({effectiveTradeIns.length} item{effectiveTradeIns.length === 1 ? '' : 's'})
            </div>
          )}
          {calc.requiresDowntimeAction && (
            <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginTop: 3 }}>
              ⏱️ Pre-trade modifier is –30 or worse: Negotiation may require 1 Downtime Action (GM discretion).
            </div>
          )}
          <div
            style={{
              fontSize: '0.72rem',
              color: 'var(--text-secondary)',
              marginTop: 6,
              borderTop: '1px dashed var(--border-color)',
              paddingTop: 6,
            }}
          >
            📋 <strong>Step 1 on Discord — Paperwork Form:</strong> {paperworkOption.label} — Target <strong>{paperworkOption.target}</strong>{' '}
            <span style={{ color: 'var(--text-muted)' }}>(Click 📋 Paperwork on the Discord card to choose Skill/Stat, LoA &amp; Assist mods · Failure auto-denies &amp; consumes 1 slip)</span>
          </div>
        </div>

        {sentInfo && (
          sentInfo.paperworkDenied ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(248, 113, 113, 0.12)',
                border: '1px solid rgba(248, 113, 113, 0.55)',
                fontSize: '0.82rem',
              }}
            >
              <strong style={{ color: '#fca5a5' }}>🚫 Requisition Auto-Denied — Improperly Completed Form</strong>
              {sentInfo.paperworkTest && (
                <div style={{ color: 'var(--text-primary)', marginTop: 3 }}>
                  📋 <strong>{sentInfo.paperworkTest.label}:</strong> Rolled <code>{sentInfo.paperworkTest.roll}</code> vs <code>{sentInfo.paperworkTest.target}</code>{sentInfo.paperworkTest.isLoA ? ' (Law of Averages)' : ''} — <strong>{sentInfo.paperworkTest.outcomeStr}</strong>
                </div>
              )}
              <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
                Posted to <strong>#{sentInfo.channelName}</strong>. <strong>1× {activeSlipMeta.label}</strong> was consumed &amp; logged on your sheet.
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(74, 222, 128, 0.1)',
                border: '1px solid rgba(74, 222, 128, 0.45)',
                fontSize: '0.82rem',
              }}
            >
              <strong style={{ color: '#4ade80' }}>✓ Sent to #{sentInfo.channelName}!</strong>
              {sentInfo.paperworkTest && (
                <div style={{ color: 'var(--text-primary)', marginTop: 3 }}>
                  📋 <strong>Paperwork Passed:</strong> {sentInfo.paperworkTest.label} — Rolled <code>{sentInfo.paperworkTest.roll}</code> vs <code>{sentInfo.paperworkTest.target}</code>{sentInfo.paperworkTest.isLoA ? ' (Law of Averages)' : ''} ({sentInfo.paperworkTest.outcomeStr})
                </div>
              )}
              <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
                Reserved <strong>1× {activeSlipMeta.label}</strong>. Next on Discord: click <strong>📋 Paperwork</strong> to complete the form → GM reviews &amp; <strong>🏛️ Approves</strong> → <strong>🎲 Roll Requisition</strong>.
              </div>
            </div>
          )
        )}

        {/* Step 1: Category & Item */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Category
            </label>
            <select
              className="input"
              value={category}
              onChange={e => {
                setCategory(e.target.value);
                setItemSearch('');
                setItemName('');
                setItemWeight('');
                setAvailability('Average');
                setItemDropdownOpen(false);
              }}
            >
              {CATEGORIES.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Availability {category !== 'Custom' ? '(from item)' : '(custom)'}
            </label>
            {category === 'Custom' ? (
              <select className="input" value={availability} onChange={e => setAvailability(e.target.value)}>
                {AVAILABILITY_LADDER.map(a => (
                  <option key={a.name} value={a.name}>
                    {a.name} ({fmt(a.mod)})
                  </option>
                ))}
              </select>
            ) : (
              <div
                className="input"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  opacity: matchedCatalogItem ? 1 : 0.65,
                  background: 'rgba(255,255,255,0.03)',
                  cursor: 'default',
                  fontSize: '0.8rem',
                }}
              >
                {matchedCatalogItem ? (
                  <>
                    <strong>
                      {calc.effectiveAvail.name} ({fmt(calc.effectiveAvail.mod)})
                    </strong>
                    {totalAvailShiftSteps > 0 && (
                      <span style={{ fontSize: '0.7rem', color: '#4ade80' }}>
                        +{totalAvailShiftSteps} from {calc.baseAvail.name}
                      </span>
                    )}
                  </>
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>Select an item below…</span>
                )}
              </div>
            )}
          </div>
        </div>

        {category !== 'Custom' ? (
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Search Item ({(catalog[category] || []).length} in Armory)
            </label>
            <div style={{ position: 'relative' }}>
              <input
                className="input"
                style={{ paddingRight: itemName ? 28 : undefined }}
                placeholder={loading ? 'Loading Armory catalog…' : 'Click or type to search Armory items…'}
                value={itemDropdownOpen ? itemSearch : (itemName || itemSearch)}
                onFocus={() => {
                  setItemDropdownOpen(true);
                  if (matchedCatalogItem) setItemSearch('');
                }}
                onBlur={() => {
                  setItemDropdownOpen(false);
                }}
                onKeyDown={e => {
                  if (e.key === 'Escape') setItemDropdownOpen(false);
                }}
                onChange={e => {
                  const val = e.target.value;
                  setItemSearch(val);
                  setItemName(val);
                  setItemDropdownOpen(true);
                  const exact = (catalog[category] || []).find(
                    i => i.name.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) {
                    setItemWeight(exact.weight || '');
                    setAvailability(normalizeAvailability(exact.availability).name);
                  }
                }}
              />
              {(itemName || itemSearch) && (
                <button
                  type="button"
                  title="Clear item"
                  onMouseDown={e => {
                    e.preventDefault();
                    setItemName('');
                    setItemSearch('');
                    setItemWeight('');
                    setAvailability('Average');
                    setItemDropdownOpen(true);
                  }}
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    padding: '2px 5px',
                  }}
                >
                  ×
                </button>
              )}
            </div>
            {itemDropdownOpen && categoryItems.length > 0 && (
              <div
                onMouseDown={e => e.preventDefault()}
                style={{
                  maxHeight: 180,
                  overflowY: 'auto',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-primary)',
                  marginTop: 4,
                }}
              >
                {categoryItems.map(it => {
                  const availDef = normalizeAvailability(it.availability);
                  const isSelected = matchedCatalogItem?.name === it.name;
                  return (
                    <button
                      key={`${it.category}_${it.name}`}
                      type="button"
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        background: isSelected ? 'rgba(212, 175, 55, 0.14)' : 'transparent',
                        border: 'none',
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        color: 'var(--text-primary)',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                      onMouseDown={e => {
                        e.preventDefault();
                        setItemName(it.name);
                        setItemSearch('');
                        setItemWeight(it.weight || '');
                        setAvailability(availDef.name);
                        setItemDropdownOpen(false);
                      }}
                    >
                      <strong>{isSelected ? '✓ ' : ''}{it.name}</strong>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                        {availDef.name} ({fmt(availDef.mod)})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {itemDropdownOpen && !loading && categoryItems.length === 0 && (
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
                {(catalog[category] || []).length === 0
                  ? 'Armory catalog is empty — check bot connection or switch Category to Custom Item.'
                  : `No items matching "${itemSearch}" in this category.`}
              </div>
            )}
          </div>
        ) : (
          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Custom Item Name
            </label>
            <input
              className="input"
              placeholder="e.g. Forged Administratum Seal"
              value={itemName}
              onChange={e => setItemName(e.target.value)}
            />
          </div>
        )}

        {/* Craftsmanship & Tiered Quantity */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
              Craftsmanship (2.5E)
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {CRAFTSMANSHIPS.map(cr => (
                <button
                  key={cr}
                  type="button"
                  className={`btn btn--sm ${craftsmanship === cr ? 'btn--primary' : ''}`}
                  onClick={() => setCraftsmanship(cr)}
                >
                  {cr} ({fmt(CRAFTSMANSHIP_MODS[cr])})
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
              Quantity (Tiered by Avail)
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {QUANTITY_BUCKETS.map(qb => {
                const qr = getQuantityModifier(qb, calc.effectiveAvail.mod);
                const label = qr.allowed ? `${qb} (${fmt(qr.mod || 0)})` : `${qb} (N/A)`;
                return (
                  <button
                    key={qb}
                    type="button"
                    className={`btn btn--sm ${quantityBucket === qb ? 'btn--primary' : ''}`}
                    style={!qr.allowed ? { opacity: 0.6 } : undefined}
                    onClick={() => setQuantityBucket(qb)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step 2: Variant Pattern Features */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--theme-color)' }}>
              🔧 Variant Pattern Features ({patternTableType.toUpperCase()} · {patternMode === 'choose' ? `${totalPatternCount}/4` : 'Max 4'})
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={`btn btn--sm ${patternMode === 'none' ? 'btn--primary' : ''}`}
                onClick={() => setPatternMode('none')}
              >
                Standard (None)
              </button>
              <button
                type="button"
                className={`btn btn--sm ${patternMode === 'choose' ? 'btn--primary' : ''}`}
                onClick={() => setPatternMode('choose')}
              >
                Choose / Roll
              </button>
              <button
                type="button"
                className={`btn btn--sm ${patternMode === 'table11' ? 'btn--primary' : ''}`}
                onClick={() => setPatternMode('table11')}
              >
                🎲 Table 1–1 (+20)
              </button>
            </div>
          </div>

          {patternMode === 'table11' && (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              The bot will roll <strong>1d20 on Table 1–1</strong> when posted, granting <strong>+20</strong> and rolling random Positive/Negative features from the <strong>{patternTableType}</strong> table!
            </div>
          )}

          {patternMode === 'choose' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select
                  className="input"
                  value=""
                  disabled={totalPatternCount >= 4 || eligiblePosCount === 0}
                  onChange={e => {
                    const val = e.target.value;
                    if (
                      val &&
                      totalPatternCount < 4 &&
                      !positiveFeatures.some(x => x.toLowerCase() === val.toLowerCase()) &&
                      getPatternFeatureEligibility(patternTableType, 'positive', val, patternItemContext).eligible
                    ) {
                      setPositiveFeatures(prev => [...prev, val]);
                    }
                  }}
                >
                  <option value="">➕ Choose Positive Feature ({eligiblePosCount}/{patternTable.positive.length} eligible, –20)…</option>
                  {posEligibilityList.map(({ feature: f, eligible, reason }) => {
                    const chosen = positiveFeatures.some(x => x.toLowerCase() === f.name.toLowerCase());
                    return (
                      <option
                        key={f.name}
                        value={f.name}
                        disabled={chosen || !eligible}
                        title={eligible ? f.effect : `Ineligible: ${reason}`}
                      >
                        {!eligible ? `✗ ${f.roll}. ${f.name} (${reason})` : `${chosen ? '✓ ' : ''}${f.roll}. ${f.name}`}
                      </option>
                    );
                  })}
                </select>
                <select
                  className="input"
                  value=""
                  disabled={totalPatternCount >= 4 || eligibleNegCount === 0}
                  onChange={e => {
                    const val = e.target.value;
                    if (
                      val &&
                      totalPatternCount < 4 &&
                      !negativeFeatures.some(x => x.toLowerCase() === val.toLowerCase()) &&
                      getPatternFeatureEligibility(patternTableType, 'negative', val, patternItemContext).eligible
                    ) {
                      setNegativeFeatures(prev => [...prev, val]);
                    }
                  }}
                >
                  <option value="">➖ Choose Negative Feature ({eligibleNegCount}/{patternTable.negative.length} eligible, +20)…</option>
                  {negEligibilityList.map(({ feature: f, eligible, reason }) => {
                    const chosen = negativeFeatures.some(x => x.toLowerCase() === f.name.toLowerCase());
                    return (
                      <option
                        key={f.name}
                        value={f.name}
                        disabled={chosen || !eligible}
                        title={eligible ? f.effect : `Ineligible: ${reason}`}
                      >
                        {!eligible ? `✗ ${f.roll}. ${f.name} (${reason})` : `${chosen ? '✓ ' : ''}${f.roll}. ${f.name}`}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Repeatable Random-Rolled Positive / Negative Feature slots (rolled by bot on send, filtered to eligible features) */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={totalPatternCount >= 4 || positiveFeatures.length + randomPositiveCount >= eligiblePosCount}
                  onClick={() => setRandomPositiveCount(c => (totalPatternCount < 4 ? c + 1 : c))}
                >
                  🎲 + Random Positive (–20)
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={totalPatternCount >= 4 || negativeFeatures.length + randomNegativeCount >= eligibleNegCount}
                  onClick={() => setRandomNegativeCount(c => (totalPatternCount < 4 ? c + 1 : c))}
                >
                  🎲 + Random Negative (+20)
                </button>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  2.5E limit: max 4 total · ineligible features &amp; duplicates are automatically excluded when rolling
                </span>
              </div>

              {totalPatternCount > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {positiveFeatures.map((f, idx) => (
                    <button
                      key={`p_${idx}_${f}`}
                      type="button"
                      className="combat-cond-chip"
                      style={{ borderColor: 'rgba(74, 222, 128, 0.5)', background: 'rgba(74, 222, 128, 0.12)' }}
                      onClick={() => setPositiveFeatures(prev => prev.filter((_, i) => i !== idx))}
                    >
                      ➕ {f} (–20) ×
                    </button>
                  ))}
                  {Array.from({ length: randomPositiveCount }).map((_, idx) => (
                    <button
                      key={`rp_${idx}`}
                      type="button"
                      className="combat-cond-chip"
                      style={{ borderColor: 'rgba(74, 222, 128, 0.5)', borderStyle: 'dashed', background: 'rgba(74, 222, 128, 0.08)' }}
                      onClick={() => setRandomPositiveCount(c => Math.max(0, c - 1))}
                    >
                      🎲 Random Positive (–20) ×
                    </button>
                  ))}
                  {negativeFeatures.map((f, idx) => (
                    <button
                      key={`n_${idx}_${f}`}
                      type="button"
                      className="combat-cond-chip"
                      style={{ borderColor: 'rgba(248, 113, 113, 0.5)', background: 'rgba(248, 113, 113, 0.12)' }}
                      onClick={() => setNegativeFeatures(prev => prev.filter((_, i) => i !== idx))}
                    >
                      ➖ {f} (+20) ×
                    </button>
                  ))}
                  {Array.from({ length: randomNegativeCount }).map((_, idx) => (
                    <button
                      key={`rn_${idx}`}
                      type="button"
                      className="combat-cond-chip"
                      style={{ borderColor: 'rgba(248, 113, 113, 0.5)', borderStyle: 'dashed', background: 'rgba(248, 113, 113, 0.08)' }}
                      onClick={() => setRandomNegativeCount(c => Math.max(0, c - 1))}
                    >
                      🎲 Random Negative (+20) ×
                    </button>
                  ))}
                </div>
              )}
              {calc.exceptionalPatternBonus > 0 && (
                <div style={{ fontSize: '0.73rem', color: '#4ade80' }}>
                  ✨ Exceptional Pattern active: +30 Requisition bonus applied for {craftsmanship} Craftsmanship!
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sheet-Gated Talents / Abilities & Pre-Roll Fate Point (+10) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {sheetAbilities.hasContactNetwork && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={useFellowship} onChange={e => setUseFellowship(e.target.checked)} />
              <span><strong>Contact Network:</strong> Use Fellowship ({felStat}) instead of Influence ({baseInf})</span>
            </label>
          )}
          {sheetAbilities.availAbilities.map(ab => {
            const checked = selectedAvailIds.includes(ab.id);
            return (
              <label key={ab.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => {
                    if (e.target.checked) {
                      setSelectedAvailIds(prev => (prev.includes(ab.id) ? prev : [...prev, ab.id]));
                    } else {
                      setSelectedAvailIds(prev => prev.filter(x => x !== ab.id));
                    }
                  }}
                />
                <span>
                  <strong>{ab.name} ({ab.source}):</strong> +{ab.steps} Availability {ab.steps === 1 ? 'Step' : 'Steps'}{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({ab.scopeNote})</span>
                </span>
              </label>
            );
          })}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={fpPreRollBonus} onChange={e => setFpPreRollBonus(e.target.checked)} />
            <span>
              <strong>⚡ Pre-Roll Fate Point (+10):</strong> Spend 1 FP on Roll for +10 mod{' '}
              <span style={{ color: 'var(--text-muted)' }}>(disables Law of Averages; also toggleable on Discord panel)</span>
            </span>
          </label>
        </div>

        <div className="req-trade-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block' }}>
              Trade-In Items (2.5E: Req Mod –10 or harder = |Mod|/2, +0 or easier = +5 · Removed on Success)
            </label>
            {ownedTradeables.length > 0 && (
              <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 6, padding: 6, background: 'rgba(255,255,255,0.02)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    className="input"
                    style={{ fontSize: '0.78rem', padding: '4px 8px', flex: 1 }}
                    placeholder={`🔍 Filter ${character.name}'s ${ownedTradeables.length} sheet items (Weapons, Armour, Gear)…`}
                    value={tradeSearch}
                    onChange={e => setTradeSearch(e.target.value)}
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {filteredOwnedTradeables.length}/{ownedTradeables.length}
                  </span>
                </div>
                <div style={{ maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {filteredOwnedTradeables.length === 0 ? (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '6px 4px' }}>
                      No sheet items match "{tradeSearch}".
                    </div>
                  ) : (
                    filteredOwnedTradeables.map(o => {
                      const used = tradeIns.filter(t => t.sourceType === o.sourceType && t.sourceId === o.sourceId).length;
                      const rem = o.maxQty - used;
                      const qtyLabel = o.maxQty > 1 ? ` (×${rem}/${o.maxQty})` : '';
                      const disabled = rem <= 0 || tradeIns.length >= 10;
                      return (
                        <div
                          key={o.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            padding: '4px 6px',
                            borderRadius: 4,
                            background: 'rgba(255,255,255,0.025)',
                            border: '1px solid rgba(255,255,255,0.05)',
                            fontSize: '0.75rem',
                            opacity: rem <= 0 ? 0.55 : 1,
                          }}
                        >
                          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <span style={{ color: 'var(--text-muted)', marginRight: 4 }}>[{o.tag}]</span>
                            <strong>{o.name}</strong>
                            {qtyLabel && <span style={{ color: 'var(--text-secondary)' }}>{qtyLabel}</span>}
                            <span style={{ color: 'var(--text-muted)', marginLeft: 5 }}>— {o.availability}</span>
                          </div>
                          <button
                            type="button"
                            className="btn btn--sm"
                            style={{ padding: '2px 7px', fontSize: '0.7rem', flexShrink: 0 }}
                            disabled={disabled}
                            onClick={() => handleAddOwnedTradeIn(o.key)}
                          >
                            {rem <= 0 ? 'Offered' : `+ Offer (+${o.bonus})`}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 5 }}>
              <input
                className="input"
                placeholder="Or custom item / service offered…"
                value={tradeName}
                onChange={e => setTradeName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTradeIn();
                  }
                }}
              />
              <select className="input" style={{ width: 120 }} value={tradeAvail} onChange={e => setTradeAvail(e.target.value)}>
                {AVAILABILITY_LADDER.map(a => (
                  <option key={a.name} value={a.name}>
                    {a.name} (+{getTradeInBonus(a.mod)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`btn btn--sm ${tradeName.trim() ? 'btn--primary' : ''}`}
                disabled={tradeIns.length >= 10 || !tradeName.trim()}
                onClick={handleAddTradeIn}
              >
                + Add
              </button>
            </div>
            {pendingManualTradeIn && (
              <div style={{ fontSize: '0.7rem', color: '#fbbf24' }}>
                ✓ "{pendingManualTradeIn.name}" (+{pendingManualTradeIn.bonus}) will be included when sent (or click + Add to offer another).
              </div>
            )}
            {tradeIns.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {tradeIns.map((ti, idx) => (
                  <button
                    key={`${ti.name}_${idx}`}
                    type="button"
                    className="combat-cond-chip"
                    style={ti.sourceType && ti.sourceType !== 'manual' ? { borderColor: 'rgba(212, 175, 55, 0.6)', background: 'rgba(212, 175, 55, 0.12)' } : undefined}
                    onClick={() => setTradeIns(prev => prev.filter((_, i) => i !== idx))}
                  >
                    {ti.sourceType && ti.sourceType !== 'manual' ? '🎒 ' : ''}{ti.name}: +{ti.bonus} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Commerce Mod (+/-)
            </label>
            <input
              type="number"
              className="input"
              value={commerceMod}
              onChange={e => setCommerceMod(parseInt(e.target.value, 10) || 0)}
            />
          </div>
        </div>

        {/* Special Requisition Justification */}
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 600, color: calc.exceedsCap ? '#f87171' : 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
            {calc.exceedsCap ? '⚠️ Special Requisition Justification (required to waive Operative Cap)' : 'Justification / Notes (optional)'}
          </label>
          <input
            className="input"
            placeholder="Explain why Task Force Command should authorize this requisition…"
            value={justification}
            onChange={e => setJustification(e.target.value)}
          />
        </div>

        {/* Discord Channel Selector (defaults to #requisitions-tests, searchable) */}
        <div>
          <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
            Post to Discord Channel
          </label>
          <ChannelSearchSelect
            channels={channels}
            value={channelId}
            onChange={setChannelId}
            defaultChannelId={defaultChannelId || null}
            defaultLabelSuffix={
              channels.find(c => c.id === defaultChannelId)?.name.trim().toLowerCase() === 'requisitions-tests'
                ? 'Requisitions Default'
                : 'Default'
            }
            placeholder="Search Discord channels (defaults to #requisitions-tests)…"
            disabled={!botOnline && channels.length === 0}
          />
        </div>

        {error && (
          <div style={{ fontSize: '0.8rem', color: '#f87171', fontWeight: 600 }}>❌ {error}</div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={submitting || !botOnline || !itemName.trim() || totalSlips <= 0}
            onClick={handleSubmit}
          >
            {submitting ? 'Sending…' : totalSlips <= 0 ? '🚫 No Slips Remaining' : '📜 Send Requisition to Discord'}
          </button>
        </div>
      </div>
    </EditModal>
  );
}
