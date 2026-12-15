import { useState, useEffect, useMemo, useRef } from 'react';
import { CharacterFull } from '../hooks/useCharacter';
import EditModal from './EditModal';
import ResourceLogModal from './ResourceLogModal';
import { BASE_SKILLS } from './SkillList';
import { SPECIALIST_SKILL_OPTIONS } from '../data/specialistSkills';
import {
  APTITUDE_LIST, CHARACTERISTIC_APTITUDES, CHAR_XP_COSTS, CHAR_ADVANCE_TIERS,
  SKILL_XP_COSTS, SKILL_ADVANCE_TIERS, SKILL_APTITUDES, TALENT_XP_COSTS,
  countMatchingAptitudes, getCharAdvanceTierIndex, getSkillAdvanceTierIndex,
  getSkillAptitudes, CHAR_FULL_NAMES
} from '../data/advancementData';
import {
  CartItem,
  CascadeRemovedItem,
  PrereqCatalog,
  SkillTierKey,
  applyCartToCharacter,
  buildCheckoutPayload,
  checkPowerRootPrereq,
  getEffectiveMainDiscipline,
  getKnownTechniqueTrees,
  getMaxBasePsyRating,
  isCountedTechniqueTree,
  meetsPrerequisites,
  removeCartItemWithCascade,
} from '../data/advancementEngine';
import {
  AURIC_RANGED_CHOICES,
  buildAuricKitItems,
  getAuricMeleeOptions,
  isAuricEliteAdvanceName,
  isCharacterPsyker,
} from '../data/eliteAdvanceKits';

interface TalentTemplate {
  name: string;
  tier: number;
  aptitude1: string | null;
  aptitude2: string | null;
  prerequisites: string | null;
  description: string | null;
  specialisations: string[];
  limited: string | null;
}

export interface PowerTemplate {
  name: string;
  discipline: string;
  technique: string;
  xp_cost: number;
  prerequisite: string;
  test: string;
  mod: string;
  opposed: string;
  action: string;
  sustain: string;
  effect: string;
  range: string;
  radius: string;
  damage: string;
  damage_type: string;
  pen: string;
  special: string;
}

export interface EliteAdvanceTemplate {
  name: string;
  cost: number;
  creationOnly: boolean;
  requirements: string;
  otherChanges?: string;
}

interface ToastAPI {
  success: (msg: string) => void;
  error: (msg: string) => void;
  info: (msg: string) => void;
}

interface Props {
  character: CharacterFull;
  update: (updates: Record<string, unknown>) => Promise<void>;
  isGmOrAdmin?: boolean;
  onReload?: () => Promise<void>;
  toast?: ToastAPI;
}

type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;
type PendingCartDraft = DistributiveOmit<CartItem, 'id' | 'isFree' | 'freeReason'>;

const STACKABLE_TALENT_RE = /^(infused knowledge|jaded|undisciplined psyker|armour-monger)/i;

export default function AdvancementTab({ character, update, isGmOrAdmin = false, onReload, toast }: Props) {
  const notify = (msg: string) => {
    if (toast) toast.info(msg);
  };
  const [cart, setCart] = useState<CartItem[]>([]);
  const [advisory, setAdvisory] = useState<{
    removedSource: string;
    dependents: CascadeRemovedItem[];
  } | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  const [editingXp, setEditingXp] = useState(false);
  const [xpValue, setXpValue] = useState(0);
  const [addingAptitude, setAddingAptitude] = useState(false);
  const [talentTemplates, setTalentTemplates] = useState<TalentTemplate[]>([]);
  const [powerTemplates, setPowerTemplates] = useState<PowerTemplate[]>([]);
  const [eliteAdvanceTemplates, setEliteAdvanceTemplates] = useState<EliteAdvanceTemplate[]>([]);
  const [addingTalent, setAddingTalent] = useState(false);
  const [talentSearch, setTalentSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<TalentTemplate | null>(null);
  const [selectedSpec, setSelectedSpec] = useState('');
  const [specSkillType, setSpecSkillType] = useState<string>('Common Lore');
  const [specSkillValue, setSpecSkillValue] = useState<string>('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    chars: true, psyRating: true, skills: false, talents: false, powers: false, elite: false, ledger: false
  });
  const [confirmPurchase, setConfirmPurchase] = useState<PendingCartDraft | null>(null);
  const [isFree, setIsFree] = useState(false);
  const [freeReason, setFreeReason] = useState('');

  // Auric-Class Operative kit choices & lazy-loaded equipment templates
  const kitFetchStartedRef = useRef(false);
  const [kitTemplatesLoading, setKitTemplatesLoading] = useState(false);
  const [kitWeaponTemplates, setKitWeaponTemplates] = useState<any[]>([]);
  const [kitArmorTemplates, setKitArmorTemplates] = useState<any[]>([]);
  const [kitGearTemplates, setKitGearTemplates] = useState<any[]>([]);
  const [kitCatalogMelee, setKitCatalogMelee] = useState<{ name: string; availability: string }[]>([]);
  const [auricRangedChoice, setAuricRangedChoice] = useState('');
  const [auricMeleeChoice, setAuricMeleeChoice] = useState('');

  const isConfirmingAuric = Boolean(
    confirmPurchase &&
    confirmPurchase.category === 'Elite Advance' &&
    isAuricEliteAdvanceName(confirmPurchase.eliteAdvanceName)
  );

  // Lazy-load weapon/armor/gear/catalog templates once when selecting Auric-Class Operative
  useEffect(() => {
    if (!isConfirmingAuric || kitFetchStartedRef.current) return;
    kitFetchStartedRef.current = true;
    setKitTemplatesLoading(true);
    Promise.all([
      fetch('/api/weapons/templates', { credentials: 'include' }).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch('/api/armor/templates', { credentials: 'include' }).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch('/api/gear/templates', { credentials: 'include' }).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch('/api/requisition/catalog', { credentials: 'include' }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
    ]).then(([w, a, g, cat]) => {
      if (Array.isArray(w)) setKitWeaponTemplates(w);
      if (Array.isArray(a)) setKitArmorTemplates(a);
      if (Array.isArray(g)) setKitGearTemplates(g);
      if (Array.isArray((cat as any)?.catalog?.MeleeWeapon)) setKitCatalogMelee((cat as any).catalog.MeleeWeapon);
    }).finally(() => {
      setKitTemplatesLoading(false);
    });
  }, [isConfirmingAuric]);

  const auricMeleeOptions = useMemo(
    () => getAuricMeleeOptions(kitWeaponTemplates, kitCatalogMelee),
    [kitWeaponTemplates, kitCatalogMelee]
  );

  // Reset cart & modals if user switches to a different character
  useEffect(() => {
    setCart([]);
    setAdvisory(null);
    setConfirmPurchase(null);
    setAuricRangedChoice('');
    setAuricMeleeChoice('');
  }, [character.id]);

  // Pure replay of all cart deltas onto base character (always recalculates all skill totals!)
  const previewCharacter = useMemo(
    () => applyCartToCharacter(character, cart),
    [character, cart]
  );

  const previewIsPsyker = useMemo(
    () => isCharacterPsyker(previewCharacter),
    [previewCharacter]
  );

  // Build ruleset catalog for exact prerequisite evaluation (Talents, Powers, Skills)
  const prereqCatalog = useMemo<PrereqCatalog>(() => {
    const talentNames = new Set<string>();
    for (const t of talentTemplates) {
      if (t.name) talentNames.add(t.name.trim().toLowerCase());
    }
    const powerNames = new Set<string>();
    for (const p of powerTemplates) {
      if (p.name) powerNames.add(p.name.trim().toLowerCase());
    }
    const skillNames = new Set<string>();
    for (const b of BASE_SKILLS) skillNames.add(b.name.toLowerCase());
    for (const k of Object.keys(SKILL_APTITUDES)) skillNames.add(k.toLowerCase());
    for (const s of character.skills || []) skillNames.add(s.name.toLowerCase());
    return {
      talentNames,
      powerNames,
      skillNames,
      powerTemplates: powerTemplates.map(p => ({
        name: p.name,
        discipline: p.discipline,
        technique: p.technique,
      })),
    };
  }, [talentTemplates, powerTemplates, character.skills]);

  const aptitudes = previewCharacter.aptitudes || [];
  const savedPurchases = character.xp_purchases || [];
  const totalXp = previewCharacter.total_xp || 0;
  const savedXpUsed = savedPurchases.reduce((s, p) => s + p.xp_cost, 0);
  const cartXpUsed = cart.reduce((s, c) => s + (c.isFree ? 0 : c.cost), 0);
  const xpUsed = savedXpUsed + cartXpUsed;
  const xpRemaining = totalXp - xpUsed;

  useEffect(() => {
    fetch('/api/talents/templates', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(setTalentTemplates)
      .catch(() => {});

    fetch('/api/powers/templates', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(data => setPowerTemplates(Array.isArray(data) ? data : []))
      .catch(() => {});

    fetch('/api/chargen/data', { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && Array.isArray(data.eliteAdvances)) {
          setEliteAdvanceTemplates(data.eliteAdvances.filter((ea: EliteAdvanceTemplate) => !ea.creationOnly));
        }
      })
      .catch(() => {});
  }, []);

  const toggle = (key: string) => setExpandedSections(s => ({ ...s, [key]: !s[key] }));

  // Remove a specific cart item and cascade-remove any items whose prerequisites are no longer met
  const handleRemoveCartItem = (item: CartItem) => {
    const { nextCart, removedDependents } = removeCartItemWithCascade(
      character,
      cart,
      item.id,
      prereqCatalog
    );
    setCart(nextCart);
    if (removedDependents.length > 0) {
      setAdvisory({
        removedSource: `${item.name} (${item.level})`,
        dependents: removedDependents,
      });
    }
  };

  const removeXpPurchase = async (purchaseId: number) => {
    if (cart.length > 0) {
      notify('Please checkout or clear your Pending Advances cart before refunding a saved purchase.');
      return;
    }
    const purchase = savedPurchases.find(p => p.id === purchaseId);
    if (!purchase) return;

    const refundExtra = purchase.category === 'Elite Advance' && isAuricEliteAdvanceName(purchase.name)
      ? ' (Any Auric kit items already added to Inventory can be removed from the Gear tab if desired.)'
      : '';
    if (!window.confirm(`Are you sure you want to refund ${purchase.name}? This will remove the advance from your sheet.${refundExtra}`)) return;

    const updates: Record<string, unknown> = {
      xp_purchases: savedPurchases.filter(p => p.id !== purchaseId)
    };

    if (purchase.category === 'Characteristic') {
      const char = character.characteristics.find(c => (CHAR_FULL_NAMES[c.abbrev] || c.abbrev) === purchase.name);
      if (char) {
        const newAdvances = Math.max(0, char.advances - 5);
        const newTotal = char.base + char.modifier + char.talent + newAdvances - char.temp_damage - char.perm_damage;
        updates.characteristics = character.characteristics.map(c =>
          c.abbrev === char.abbrev ? { ...c, advances: newAdvances, total: newTotal, bonus: Math.floor(newTotal / 10) + c.unnatural } : c
        );
      }
    } else if (purchase.category === 'Skill') {
      const skill = character.skills.find(s => s.name === purchase.name);
      if (skill) {
        const updated = { ...skill };
        if (purchase.advance_level.includes('+30')) updated.plus_30 = false;
        else if (purchase.advance_level.includes('+20')) updated.plus_20 = false;
        else if (purchase.advance_level.includes('+10')) updated.plus_10 = false;
        else if (purchase.advance_level.includes('+0')) updated.trained = false;

        const baseStat = character.characteristics.find(c => c.abbrev === skill.characteristic)?.total || 0;
        let bonus = -20;
        if (updated.plus_30) bonus = 30;
        else if (updated.plus_20) bonus = 20;
        else if (updated.plus_10) bonus = 10;
        else if (updated.trained) bonus = 0;
        updated.total = Math.max(0, baseStat + updated.talent + bonus);

        updates.skills = character.skills.map(s => s.id === skill.id ? updated : s);
      }
    } else if (purchase.category === 'Talent') {
      let removed = false;
      updates.talents = (character.talents || []).filter(t => {
        if (removed) return true;
        const displayName = t.specialisation ? `${t.name} (${t.specialisation})` : t.name;
        if (displayName === purchase.name) {
          removed = true;
          return false;
        }
        return true;
      });
    } else if (purchase.category === 'Power') {
      updates.powers = (character.powers || []).filter(p => p.name !== purchase.name);
    } else if (purchase.category === 'Psy Rating') {
      updates.psy_rating = Math.max(0, (character.psy_rating || 0) - 1);
    } else if (purchase.category === 'Elite Advance') {
      if (
        /^auric[\s-]*class\s+operative(?:\s*\(|$)/i.test(purchase.name) &&
        (character.elite_advances || []).some(e => /^exemplar[\s-]*class\s+operative(?:\s*\(|$)/i.test(e))
      ) {
        notify('Please refund Exemplar-Class Operative first before refunding Auric-Class Operative.');
        return;
      }
      updates.elite_advances = (character.elite_advances || []).filter(
        e => e.toLowerCase() !== purchase.name.toLowerCase()
      );
      if (/^(auric|exemplar)[\s-]*class\s+operative(?:\s*\(|$)/i.test(purchase.name)) {
        const nextMax = Math.max(0, (character.fate_points_max || 0) - 1);
        updates.fate_points_max = nextMax;
        updates.fate_points_current = Math.min(nextMax, Math.max(0, (character.fate_points_current || 0) - 1));
      }
    }

    await update(updates);
  };

  // --- Characteristic purchase ---
  const buyCharAdvance = (abbrev: string) => {
    const char = previewCharacter.characteristics.find(c => c.abbrev === abbrev);
    if (!char) return;
    const tierIdx = getCharAdvanceTierIndex(char.advances);
    if (tierIdx >= 5) return;
    const tier = CHAR_ADVANCE_TIERS[tierIdx];
    const slots = CHARACTERISTIC_APTITUDES[abbrev];
    const matches = countMatchingAptitudes(aptitudes, slots);
    const cost = CHAR_XP_COSTS[matches][tier.index];

    setConfirmPurchase({
      category: 'Characteristic',
      abbrev,
      name: CHAR_FULL_NAMES[abbrev] || abbrev,
      tierIndex: tierIdx,
      level: tier.label,
      cost,
    });
  };

  // --- Psy Rating purchase (2.5E Psychic Potential cap + Transcend the Potential +1 cap + 200/300/400 XP bands) ---
  const basePotential = previewCharacter.psychic_potential || 4;
  const hasTranscendPotential = (previewCharacter.talents || []).some(t =>
    t.name.toLowerCase().includes('transcend the potential')
  );
  const maxBasePR = getMaxBasePsyRating(previewCharacter);
  const getPsyRatingCost = (targetPR: number): number => {
    const band1 = Math.floor(basePotential / 3);
    const band2 = Math.floor((2 * basePotential) / 3);
    if (targetPR <= band1) return 200;
    if (targetPR <= band2) return 300;
    return 400;
  };

  const buyPsyRating = () => {
    const currentPR = previewCharacter.psy_rating || 0;
    const nextPR = currentPR + 1;
    if (nextPR > maxBasePR) return;
    const cost = getPsyRatingCost(nextPR);

    setConfirmPurchase({
      category: 'Psy Rating',
      targetPR: nextPR,
      name: 'Psy Rating',
      level: `PR ${nextPR}`,
      cost,
    });
  };

  // --- Skill purchase ---
  const buySkillAdvance = (skillName: string) => {
    let skill = previewCharacter.skills.find(s => s.name === skillName);
    if (!skill) {
      const base = BASE_SKILLS.find(b => b.name === skillName);
      if (!base) return;
      skill = {
        ...base,
        id: -1,
        trained: false,
        plus_10: false,
        plus_20: false,
        plus_30: false,
        talent: 0,
        total: 0,
        advances: 0,
        modifier: 0,
        is_custom: 0,
        aptitude_1: null,
        aptitude_2: null,
      };
    }
    const tierIdx = getSkillAdvanceTierIndex(skill);
    if (tierIdx >= 4) return;
    const tier = SKILL_ADVANCE_TIERS[tierIdx];
    const slots = getSkillAptitudes(skillName);
    const matches = slots ? countMatchingAptitudes(aptitudes, slots) : 0;
    const cost = SKILL_XP_COSTS[matches][tier.index];

    setConfirmPurchase({
      category: 'Skill',
      skillName,
      characteristic: skill.characteristic,
      skillCategory: skill.category || 'General',
      tierIndex: tierIdx,
      tierKey: tier.key as SkillTierKey,
      name: skillName,
      level: tier.label,
      cost,
    });
  };

  // --- Talent purchase ---
  const buyTalent = (template: TalentTemplate, spec: string) => {
    const slots = [
      template.aptitude1 ? template.aptitude1.split(' or ').map(s => s.trim()) : [],
      template.aptitude2 ? template.aptitude2.split(' or ').map(s => s.trim()) : [],
    ].filter(s => s.length > 0);
    const matches = countMatchingAptitudes(aptitudes, slots);
    const tierIdx = Math.max(0, Math.min(template.tier - 1, 2));
    const cost = TALENT_XP_COSTS[matches][tierIdx];
    const displayName = spec ? `${template.name} (${spec})` : template.name;

    setConfirmPurchase({
      category: 'Talent',
      talentName: template.name,
      specialisation: spec || null,
      tier: template.tier as 1 | 2 | 3,
      description: template.description,
      prerequisites: template.prerequisites,
      name: displayName,
      level: `Tier ${template.tier}`,
      cost,
    });
  };

  const filteredTemplates = talentTemplates.filter(t =>
    t.name.toLowerCase().includes(talentSearch.toLowerCase()) ||
    (t.description || '').toLowerCase().includes(talentSearch.toLowerCase())
  );

  const removeTalent = async (talentId: number) => {
    if (cart.length > 0) {
      notify('Please checkout or clear your Pending Advances cart before removing a saved talent.');
      return;
    }
    const talent = (character.talents || []).find(t => t.id === talentId);
    if (!talent) return;
    const displayName = talent.specialisation ? `${talent.name} (${talent.specialisation})` : talent.name;
    const updatedTalents = (character.talents || []).filter(t => t.id !== talentId);
    const updatedPurchases = savedPurchases.filter(p => !(p.category === 'Talent' && p.name === displayName));
    await update({ talents: updatedTalents, xp_purchases: updatedPurchases });
  };

  const basePR = previewCharacter.psy_rating || 0;
  const knownTreesList = getKnownTechniqueTrees(previewCharacter, powerTemplates);
  const knownTreesLower = new Set(knownTreesList.map(t => t.toLowerCase()));
  const canLearnNewTree = knownTreesList.length < basePR;
  const isUnboundPsyker = (previewCharacter.psyker_type || 'Bound').toLowerCase() !== 'bound';
  const effectiveMainDiscipline = getEffectiveMainDiscipline(previewCharacter);

  const addablePowers = powerTemplates.filter(t => {
    const discLower = (t.discipline || '').trim().toLowerCase();
    const isMinor = discLower === 'minor' || (t.technique || '').trim().toLowerCase() === 'minor';
    // Bound psykers stick to their main discipline (+ Minor Manifestations); Unbound/Daemonic are unrestricted
    if (!isUnboundPsyker && !isMinor && effectiveMainDiscipline && discLower !== effectiveMainDiscipline.toLowerCase()) {
      return false;
    }
    if ((previewCharacter.powers || []).some(p => p.name.toLowerCase() === t.name.toLowerCase())) return false;
    // Root & Minor powers never consume a Technique Tree slot
    if (!canLearnNewTree && isCountedTechniqueTree(t.technique) && !knownTreesLower.has(t.technique.trim().toLowerCase())) {
      return false;
    }
    return true;
  }).map(t => {
    const check = meetsPrerequisites(previewCharacter, t.prerequisite, prereqCatalog);
    const rootCheck = checkPowerRootPrereq(
      previewCharacter,
      { discipline: t.discipline, technique: t.technique, prerequisites: t.prerequisite },
      powerTemplates
    );
    const meetsAll = check.meets && rootCheck.meets;
    const reason = !check.meets ? check.reason : rootCheck.reason;

    const baseCheck = cart.length > 0 ? meetsPrerequisites(character, t.prerequisite, prereqCatalog) : check;
    const baseRootCheck = cart.length > 0
      ? checkPowerRootPrereq(character, { discipline: t.discipline, technique: t.technique, prerequisites: t.prerequisite }, powerTemplates)
      : rootCheck;
    const viaCart = meetsAll && !(baseCheck.meets && baseRootCheck.meets);
    return { ...t, disabled: !meetsAll, reason, viaCart };
  });

  const handleLearnPower = (selectionKey: string) => {
    if (!selectionKey) return;
    const [disc, tech, ...nameParts] = selectionKey.split('|');
    const targetName = nameParts.join('|');
    const tmpl = powerTemplates.find(
      t => t.name === targetName && (t.discipline || '') === disc && (t.technique || '') === tech
    ) || powerTemplates.find(t => t.name === selectionKey);
    if (!tmpl) return;

    const cost = tmpl.xp_cost || 0;
    setConfirmPurchase({
      category: 'Power',
      powerName: tmpl.name,
      discipline: tmpl.discipline,
      technique: tmpl.technique,
      prerequisites: tmpl.prerequisite || null,
      name: tmpl.name,
      level: 'Learned',
      cost,
    });
  };

  return (
    <div style={{ paddingBottom: '32px' }}>
      {/* XP Summary */}
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-sm)',
        marginBottom: 'var(--space-md)'
      }}>
        {[
          { label: 'Total XP', value: totalXp, editable: true },
          { label: 'XP Used', value: xpUsed, editable: false },
          { label: 'XP Remaining', value: xpRemaining, editable: false, warn: xpRemaining < 0 },
        ].map(item => (
          <div key={item.label}
            onClick={item.editable ? () => { setXpValue(totalXp); setEditingXp(true); } : undefined}
            style={{
              padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-color)', textAlign: 'center',
              cursor: item.editable ? 'pointer' : 'default',
              ...(item.warn ? { borderColor: 'var(--color-danger, #ef4444)' } : {})
            }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{item.label}</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 700, color: item.warn ? 'var(--color-danger, #ef4444)' : 'var(--text-primary)' }}>{item.value.toLocaleString()}</div>
          </div>
        ))}
      </div>

      {/* Prerequisite Cascade Removal Advisory Banner */}
      {advisory && (
        <div style={{
          marginBottom: 'var(--space-md)',
          padding: '10px 12px',
          background: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid var(--color-warning, #f59e0b)',
          borderRadius: 'var(--radius-md)',
          fontSize: '0.8rem',
          color: 'var(--text-primary)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--color-warning, #f59e0b)', marginBottom: 4 }}>
                ⚠ Removed Dependent Advance{advisory.dependents.length === 1 ? '' : 's'} From Cart
              </div>
              <div style={{ color: 'var(--text-secondary)', marginBottom: 4 }}>
                Removing <strong>{advisory.removedSource}</strong> caused the following pending advance{advisory.dependents.length === 1 ? '' : 's'} to no longer meet requirements:
              </div>
              <ul style={{ margin: '4px 0 0 16px', padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {advisory.dependents.map((d, i) => (
                  <li key={i}>
                    <strong>{d.name}</strong> <span style={{ color: 'var(--text-secondary)' }}>({d.level})</span> — {d.reason}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => setAdvisory(null)}
              style={{ padding: '1px 7px', fontSize: '0.72rem', flexShrink: 0 }}
              title="Dismiss advisory"
            >✕</button>
          </div>
        </div>
      )}

      {/* Shopping Cart */}
      {cart.length > 0 && (
        <div style={{ marginBottom: 'var(--space-md)', padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', border: '2px solid var(--theme-color, #8b5cf6)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-sm)' }}>
            <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--theme-color, #8b5cf6)' }}>Pending Advances ({cart.length})</div>
            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>Cart Total: {cartXpUsed} xp</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: 'var(--space-sm)' }}>
            {cart.map((item) => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', color: 'var(--text-primary)' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ color: 'var(--text-muted)', marginRight: '6px' }}>[{item.category}]</span>
                  <strong>{item.name}</strong> <span style={{ color: 'var(--text-secondary)' }}>{item.level}</span>
                  {item.isFree && <span style={{ color: 'var(--color-success, #22c55e)', marginLeft: '6px' }}>(Free{item.freeReason ? `: ${item.freeReason}` : ''})</span>}
                  {item.category === 'Elite Advance' && item.kitSummary && (
                    <div style={{ fontSize: '0.7rem', color: '#fcd34d', marginTop: 2 }}>
                      🎒 Kit: {item.kitSummary}
                    </div>
                  )}
                </span>
                <span style={{ color: 'var(--text-primary)', flexShrink: 0 }}>{item.isFree ? 0 : item.cost} xp</span>
                <button
                  type="button"
                  className="btn btn--danger"
                  style={{ padding: '1px 6px', fontSize: '0.68rem', lineHeight: 1.2, flexShrink: 0 }}
                  onClick={() => handleRemoveCartItem(item)}
                  title={`Remove ${item.name} from cart`}
                >✕</button>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn--danger"
                style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                disabled={checkingOut}
                onClick={() => {
                  const last = cart[cart.length - 1];
                  if (last) handleRemoveCartItem(last);
                }}
              >Undo Last</button>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                disabled={checkingOut}
                onClick={() => { setCart([]); setAdvisory(null); }}
              >Clear Cart</button>
            </div>
            <button
              type="button"
              className="btn btn--primary"
              style={{ padding: '6px 16px', fontWeight: 600 }}
              disabled={checkingOut || xpRemaining < 0}
              onClick={async () => {
                if (cart.length === 0 || checkingOut) return;
                setCheckingOut(true);
                try {
                  const payload = buildCheckoutPayload(character, cart);
                  await update(payload);
                  setCart([]);
                  setAdvisory(null);
                } finally {
                  setCheckingOut(false);
                }
              }}
            >
              {checkingOut ? 'Saving…' : 'Checkout'}
            </button>
          </div>
        </div>
      )}

      {/* Aptitudes */}
      <div style={{ marginBottom: 'var(--space-md)', padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 'var(--space-xs)' }}>Aptitudes</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {aptitudes.map(apt => (
            <span key={apt} className="badge" style={{ cursor: 'pointer', fontSize: '0.8rem' }}
              onClick={() => {
                if (cart.length > 0) {
                  notify('Please checkout or clear your Pending Advances cart before changing Aptitudes.');
                  return;
                }
                update({ aptitudes: aptitudes.filter(a => a !== apt) });
              }}
              title="Click to remove">
              {apt} ✕
            </span>
          ))}
          <button className="btn" style={{ padding: '2px 10px', fontSize: '0.8rem', borderStyle: 'dashed' }}
            onClick={() => {
              if (cart.length > 0) {
                notify('Please checkout or clear your Pending Advances cart before changing Aptitudes.');
                return;
              }
              setAddingAptitude(true);
            }}>+</button>
        </div>
      </div>

      {/* Characteristic Advances */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('chars')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.chars ? '▼' : '▶'}</span>
            <span>Characteristic Advances</span>
          </div>
        </div>
        {expandedSections.chars && previewCharacter.characteristics.map(char => {
          const tierIdx = getCharAdvanceTierIndex(char.advances);
          const maxed = tierIdx >= 5;
          const nextTier = maxed ? null : CHAR_ADVANCE_TIERS[tierIdx];
          const slots = CHARACTERISTIC_APTITUDES[char.abbrev];
          const matches = slots ? countMatchingAptitudes(aptitudes, slots) : 0;
          const cost = nextTier ? CHAR_XP_COSTS[matches][nextTier.index] : 0;
          const unaffordable = cost > xpRemaining;
          return (
            <div key={char.abbrev} className="skill-row" style={{ justifyContent: 'space-between' }}>
              <span className="skill-row__name" style={{ minWidth: '100px' }}>
                {CHAR_FULL_NAMES[char.abbrev] || char.abbrev}
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '6px', fontVariantNumeric: 'tabular-nums' }}>
                  {char.total} (+{char.advances})
                </span>
              </span>
              {maxed ? (
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '132px', textAlign: 'right' }}>Maxed</span>
              ) : (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '2px 8px', fontSize: '0.75rem', minWidth: '132px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', opacity: unaffordable ? 0.55 : 1 }}
                  onClick={() => buyCharAdvance(char.abbrev)}
                  title={unaffordable ? 'Insufficient XP (click to mark as Free Advance)' : undefined}
                >
                  {nextTier!.label} — {cost} xp
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Psy Rating Advance */}
      {(previewCharacter.psy_rating || 0) > 0 && (() => {
        const currentPR = previewCharacter.psy_rating || 0;
        const nextPR = currentPR + 1;
        const atMaxPR = currentPR >= maxBasePR;
        const nextCost = getPsyRatingCost(nextPR);
        const unaffordable = nextCost > xpRemaining;
        return (
          <div style={{ marginBottom: 'var(--space-sm)' }}>
            <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('psyRating')}>
              <div className="skill-category">
                <span className="skill-category__arrow">{expandedSections.psyRating ? '▼' : '▶'}</span>
                <span>Psy Rating</span>
              </div>
              <label
                className="skill-category-bar__meta"
                onClick={e => e.stopPropagation()}
              >
                <span>Potential:</span>
                <select
                  className="input"
                  style={{ padding: '1px 6px', fontSize: '0.7rem', width: 'auto', minHeight: 0 }}
                  value={basePotential}
                  onChange={e => {
                    if (cart.some(c => c.category === 'Psy Rating' || c.category === 'Talent')) {
                      notify('Please checkout or clear pending Psy Rating / Talent advances from your cart before changing Psychic Potential.');
                      return;
                    }
                    update({ psychic_potential: parseInt(e.target.value, 10) || 4 });
                  }}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>
            </div>
            {expandedSections.psyRating && (
              <div className="skill-row" style={{ justifyContent: 'space-between' }}>
                <span className="skill-row__name">
                  Psy Rating
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '6px', fontVariantNumeric: 'tabular-nums' }}>
                    PR {currentPR} / {maxBasePR}{hasTranscendPotential ? ' (Transcended +1)' : ''}
                  </span>
                </span>
                {atMaxPR ? (
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '132px', textAlign: 'right' }}>Max PR</span>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '2px 8px', fontSize: '0.75rem', minWidth: '132px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', opacity: unaffordable ? 0.55 : 1 }}
                    onClick={buyPsyRating}
                    title={unaffordable ? 'Insufficient XP (click to mark as Free Advance)' : undefined}
                  >
                    PR {nextPR} — {nextCost} xp
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Skill Advances */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('skills')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.skills ? '▼' : '▶'}</span>
            <span>Skill Advances</span>
          </div>
        </div>
        {expandedSections.skills && (() => {
          const mergedSkills = [...previewCharacter.skills];
          for (const base of BASE_SKILLS) {
            if (!mergedSkills.find(s => s.name === base.name)) {
              mergedSkills.push({
                id: -Math.random(),
                name: base.name,
                characteristic: base.characteristic,
                category: base.category,
                advances: 0,
                modifier: 0,
                is_custom: 0,
                aptitude_1: null,
                aptitude_2: null,
                talent: 0,
                trained: false,
                plus_10: false,
                plus_20: false,
                plus_30: false,
                total: 0
              });
            }
          }
          mergedSkills.sort((a, b) => a.name.localeCompare(b.name));

          return (
            <>
              {mergedSkills.map(skill => {
                const tierIdx = getSkillAdvanceTierIndex(skill);
                const maxed = tierIdx >= 4;
                const nextTier = maxed ? null : SKILL_ADVANCE_TIERS[tierIdx];
                const slots = getSkillAptitudes(skill.name);
                const matches = slots ? countMatchingAptitudes(aptitudes, slots) : 0;
                const cost = nextTier ? SKILL_XP_COSTS[matches][nextTier.index] : 0;
                const currentLabel = tierIdx === 0 ? 'Untrained' : SKILL_ADVANCE_TIERS[tierIdx - 1]?.label || 'Known';
                const unaffordable = cost > xpRemaining;
                return (
                  <div key={skill.name} className="skill-row" style={{ justifyContent: 'space-between' }}>
                    <span className="skill-row__name" style={{ minWidth: '100px' }}>
                      {skill.name}
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '6px' }}>{currentLabel}</span>
                    </span>
                    {maxed ? (
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '132px', textAlign: 'right' }}>Maxed</span>
                    ) : (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '2px 8px', fontSize: '0.75rem', minWidth: '132px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', opacity: unaffordable ? 0.55 : 1 }}
                        onClick={() => buySkillAdvance(skill.name)}
                        title={unaffordable ? 'Insufficient XP (click to mark as Free Advance)' : undefined}
                      >
                        {nextTier!.label} — {cost} xp
                      </button>
                    )}
                  </div>
                );
              })}
              <div style={{ marginTop: 'var(--space-md)', padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: '4px' }}>
                <div style={{ fontSize: '0.8rem', marginBottom: '8px' }}>Add Specialist Skill</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    id="custom-skill-select"
                    className="input"
                    style={{ width: '165px' }}
                    value={specSkillType}
                    onChange={e => {
                      setSpecSkillType(e.target.value);
                      setSpecSkillValue('');
                    }}
                  >
                    <option value="Common Lore">Common Lore ()</option>
                    <option value="Scholastic Lore">Scholastic Lore ()</option>
                    <option value="Forbidden Lore">Forbidden Lore ()</option>
                    <option value="Linguistics">Linguistics ()</option>
                    <option value="Trade">Trade ()</option>
                    <option value="Navigate">Navigate ()</option>
                    <option value="Operate">Operate ()</option>
                  </select>
                  {SPECIALIST_SKILL_OPTIONS[specSkillType] ? (
                    <select
                      id="custom-skill-spec"
                      className="input"
                      style={{ flex: 1, minWidth: '180px' }}
                      value={specSkillValue}
                      onChange={e => setSpecSkillValue(e.target.value)}
                    >
                      <option value="">— Select {specSkillType} —</option>
                      {SPECIALIST_SKILL_OPTIONS[specSkillType].map(opt => {
                        const fullName = `${specSkillType} (${opt})`;
                        const alreadyOwned = character.skills.some(s => s.name.toLowerCase() === fullName.toLowerCase());
                        return (
                          <option key={opt} value={opt} disabled={alreadyOwned}>
                            {opt}{alreadyOwned ? ' (Owned)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <input
                      id="custom-skill-spec"
                      className="input"
                      placeholder="e.g. Armourer, Surface, Voidship..."
                      style={{ flex: 1, minWidth: '180px' }}
                      value={specSkillValue}
                      onChange={e => setSpecSkillValue(e.target.value)}
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={!specSkillValue.trim()}
                    onClick={() => {
                      const spec = specSkillValue.trim();
                      if (!spec) return;
                      const newName = `${specSkillType} (${spec})`;
                      if (!character.skills.find(s => s.name.toLowerCase() === newName.toLowerCase())) {
                        const charAbbrev = specSkillType === 'Operate' && !/voidship/i.test(spec) ? 'AG' : 'INT';
                        const baseStat = character.characteristics.find(c => c.abbrev === charAbbrev)?.total || 0;
                        const catMap: Record<string, string> = {
                          'Common Lore': 'Common Lore',
                          'Scholastic Lore': 'Scholastic Lore',
                          'Forbidden Lore': 'Forbidden Lore',
                          Linguistics: 'Language',
                          Trade: 'Trade',
                          Navigate: 'General',
                          Operate: 'General',
                        };
                        const newSkill = {
                          id: -Math.random(),
                          name: newName,
                          characteristic: charAbbrev,
                          category: catMap[specSkillType] || 'General',
                          advances: 0,
                          modifier: 0,
                          is_custom: 1,
                          aptitude_1: null,
                          aptitude_2: null,
                          talent: 0,
                          trained: false,
                          plus_10: false,
                          plus_20: false,
                          plus_30: false,
                          total: Math.max(0, baseStat - 20)
                        };
                        update({ skills: [...character.skills, newSkill] });
                      }
                      setSpecSkillValue('');
                    }}
                  >Add</button>
                </div>
              </div>
            </>
          );
        })()}
      </div>

      {/* Talent Advances */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('talents')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.talents ? '▼' : '▶'}</span>
            <span>Talents ({(previewCharacter.talents || []).length})</span>
          </div>
        </div>
        {expandedSections.talents && (
          <>
            {(previewCharacter.talents || []).map(talent => {
              const isPending = !(character.talents || []).some(t => t.id === talent.id);
              return (
                <div key={talent.id} className="skill-row" style={{ justifyContent: 'space-between' }}>
                  <span className="skill-row__name" style={{ flex: 1 }}>
                    {talent.name}{talent.specialisation ? ` (${talent.specialisation})` : ''}
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '6px' }}>T{talent.tier}</span>
                  </span>
                  {isPending ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--theme-color)' }}>Pending</span>
                  ) : (
                    <button className="btn btn--danger" style={{ padding: '2px 8px', fontSize: '0.7rem' }} onClick={() => removeTalent(talent.id)}>✕</button>
                  )}
                </div>
              );
            })}
            <button className="btn" style={{ width: '100%', marginTop: 'var(--space-xs)', borderStyle: 'dashed' }}
              onClick={() => { setAddingTalent(true); setTalentSearch(''); setSelectedTemplate(null); }}>
              + Add Talent
            </button>
          </>
        )}
      </div>

      {/* Powers */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('powers')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.powers ? '▼' : '▶'}</span>
            <span>Powers ({(previewCharacter.powers || []).length})</span>
          </div>
          {basePR > 0 && (
            <span
              className="skill-category-bar__meta"
              style={{ color: canLearnNewTree ? 'var(--color-success, #22c55e)' : 'var(--text-muted)' }}
            >
              Techniques: {knownTreesList.length} / {basePR}
            </span>
          )}
        </div>
        {expandedSections.powers && (
          <>
            {basePR > 0 && (
              <div style={{
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                padding: '6px 8px',
                marginBottom: '6px',
                borderRadius: '4px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
              }}>
                <strong>Allowed Technique Trees:</strong> {knownTreesList.length} / {basePR} (matches PR {basePR}; Root &amp; Minor powers don’t count)
                {knownTreesList.length > 0 && (
                  <div style={{ marginTop: 3, color: 'var(--theme-color)' }}>
                    Active: {knownTreesList.join(', ')}
                  </div>
                )}
              </div>
            )}
            {(previewCharacter.powers || []).map(power => {
              const isPending = !(character.powers || []).some(p => p.id === power.id);
              const hasPurchase = savedPurchases.some(p => p.category === 'Power' && p.name === power.name);
              return (
                <div key={power.id} className="skill-row" style={{ justifyContent: 'space-between' }}>
                  <span className="skill-row__name">{power.name}</span>
                  {hasPurchase ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>✓ Purchased</span>
                  ) : (
                    isPending ? <span style={{ fontSize: '0.75rem', color: 'var(--theme-color)' }}>Pending</span> : <span style={{ fontSize: '0.75rem', color: 'var(--color-warning, #f59e0b)' }}>No XP entry</span>
                  )}
                </div>
              );
            })}

            <div style={{ marginTop: 'var(--space-sm)' }}>
              {(() => {
                const isRoot = (p: typeof addablePowers[number]) => (p.technique || '').trim().toLowerCase() === 'root';
                const isMinor = (p: typeof addablePowers[number]) =>
                  (p.discipline || '').trim().toLowerCase() === 'minor' || (p.technique || '').trim().toLowerCase() === 'minor';
                const availRoot = addablePowers.filter(p => !p.disabled && isRoot(p));
                const availTech = addablePowers.filter(p => !p.disabled && !isRoot(p) && !isMinor(p));
                const availMinor = addablePowers.filter(p => !p.disabled && isMinor(p));
                const locked = addablePowers.filter(p => p.disabled);
                const fmtOpt = (t: typeof addablePowers[number]) => {
                  const cost = t.xp_cost || 0;
                  const techLabel = t.technique && t.technique !== '-' ? ` - ${t.technique}` : '';
                  return `${t.name} (${t.discipline}${techLabel}) ${t.disabled ? `[${t.reason}]` : `- ${cost} xp${t.viaCart ? ' ✓ via Cart' : ''}`}`;
                };
                return (
                  <select className="input" defaultValue="" onChange={(e) => {
                    handleLearnPower(e.target.value);
                    e.target.value = '';
                  }}>
                    <option value="" disabled>+ Learn New Power...</option>
                    {availRoot.length > 0 && (
                      <optgroup label="Available — Root Powers">
                        {availRoot.map(t => {
                          const val = `${t.discipline || ''}|${t.technique || ''}|${t.name}`;
                          return <option key={val} value={val}>{fmtOpt(t)}</option>;
                        })}
                      </optgroup>
                    )}
                    {availTech.length > 0 && (
                      <optgroup label="Available — Technique Powers">
                        {availTech.map(t => {
                          const val = `${t.discipline || ''}|${t.technique || ''}|${t.name}`;
                          return <option key={val} value={val}>{fmtOpt(t)}</option>;
                        })}
                      </optgroup>
                    )}
                    {availMinor.length > 0 && (
                      <optgroup label="Available — Minor Manifestations">
                        {availMinor.map(t => {
                          const val = `${t.discipline || ''}|${t.technique || ''}|${t.name}`;
                          return <option key={val} value={val}>{fmtOpt(t)}</option>;
                        })}
                      </optgroup>
                    )}
                    {locked.length > 0 && (
                      <optgroup label="Locked — Prerequisites Not Met">
                        {locked.map(t => {
                          const val = `${t.discipline || ''}|${t.technique || ''}|${t.name}`;
                          return <option key={val} value={val} disabled>{fmtOpt(t)}</option>;
                        })}
                      </optgroup>
                    )}
                  </select>
                );
              })()}
            </div>
          </>
        )}
      </div>

      {/* Elite Advances (Auric-Class, Exemplar-Class, Psyker, Sister, Veteran, etc.) */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('elite')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.elite ? '▼' : '▶'}</span>
            <span>Elite Advances ({(previewCharacter.elite_advances || []).length})</span>
          </div>
        </div>
        {expandedSections.elite && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
            {(eliteAdvanceTemplates.length > 0 ? eliteAdvanceTemplates : [
              { name: 'Auric-Class Operative', cost: 0, creationOnly: false, requirements: 'Accomplished Penance; WS/BS 35; Stats 30; Influence 30; Athletics & Dodge/Parry +0' },
              { name: 'Exemplar-Class Operative (Martial Competency)', cost: 300, creationOnly: false, requirements: 'Auric-Class Operative; WS/BS 50; Influence 60; Martial skills' },
              { name: 'Exemplar-Class Operative (Investigative Competency)', cost: 300, creationOnly: false, requirements: 'Auric-Class Operative; INT/PER/FEL 50; Influence 60; Investigative skills' },
            ]).map(ea => {
              const eaLower = ea.name.toLowerCase();
              const owned = (previewCharacter.elite_advances || []).some(e => e.toLowerCase() === eaLower);
              const inCart = cart.some(c => c.category === 'Elite Advance' && c.eliteAdvanceName.toLowerCase() === eaLower);
              const isExemplarRow = /^exemplar[\s-]*class\s+operative(?:\s*\(|$)/i.test(ea.name);
              const hasAnyExemplar = (previewCharacter.elite_advances || []).some(e => /^exemplar[\s-]*class\s+operative(?:\s*\(|$)/i.test(e));
              const blockedByOtherExemplar = isExemplarRow && hasAnyExemplar && !owned;
              const needsAuric = /^exemplar[\s-]*class\s+operative|rogue\s+trader\s+house\s+von\s+vitriol/i.test(ea.name);
              const hasAuric = (previewCharacter.elite_advances || []).some(e => /^auric[\s-]*class\s+operative(?:\s*\(|$)/i.test(e));
              const blockedByAuric = needsAuric && !hasAuric;
              const isBlocked = blockedByAuric || blockedByOtherExemplar;
              const isOperativePromo = /^(auric|exemplar)[\s-]*class\s+operative(?:\s*\(|$)/i.test(ea.name);
              const fateBonus = isOperativePromo ? 1 : 0;
              const flairNote = /^exemplar[\s-]*class\s+operative/i.test(ea.name)
                ? 'Unlocks Exemplar-Class Flair · +1 Fate Point'
                : /^auric[\s-]*class\s+operative/i.test(ea.name)
                  ? 'Unlocks Auric-Class Flair · +1 Fate Point · Auto-adds Auric Equipment Kit'
                  : null;

              return (
                <div
                  key={ea.name}
                  className="glass-card"
                  style={{
                    padding: '10px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    opacity: isBlocked ? 0.6 : 1,
                    borderLeft: isOperativePromo
                      ? `3px solid ${/^exemplar/i.test(ea.name) ? '#dc2626' : '#fbbf24'}`
                      : undefined,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                      {ea.name}
                    </div>
                    {flairNote && (
                      <div style={{ fontSize: '0.72rem', color: /^exemplar/i.test(ea.name) ? '#fca5a5' : '#fcd34d', marginTop: 2 }}>
                        ✦ {flairNote}
                      </div>
                    )}
                    {ea.requirements && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        Req: {ea.requirements}
                      </div>
                    )}
                    {blockedByAuric && (
                      <div style={{ fontSize: '0.7rem', color: '#f87171', marginTop: 2 }}>
                        Requires Auric-Class Operative first
                      </div>
                    )}
                    {blockedByOtherExemplar && (
                      <div style={{ fontSize: '0.7rem', color: '#f87171', marginTop: 2 }}>
                        Already an Exemplar-Class Operative (only one Competency allowed)
                      </div>
                    )}
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    {owned ? (
                      <span className="badge" style={{ fontSize: '0.7rem' }}>
                        {inCart ? 'In Cart' : '✓ Applied'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--primary"
                        disabled={isBlocked}
                        style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                        onClick={() => {
                          setAuricRangedChoice('');
                          setAuricMeleeChoice('');
                          setConfirmPurchase({
                            category: 'Elite Advance',
                            eliteAdvanceName: ea.name,
                            requiresEliteAdvance: needsAuric ? 'Auric-Class Operative' : null,
                            fateBonus,
                            name: ea.name,
                            level: 'Elite Advance',
                            cost: ea.cost,
                          });
                        }}
                      >
                        {ea.cost === 0 ? 'Apply (0 xp)' : `Buy (${ea.cost} xp)`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* XP Ledger */}
      <div>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggle('ledger')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.ledger ? '▼' : '▶'}</span>
            <span>XP Ledger ({savedPurchases.length})</span>
          </div>
        </div>
        {expandedSections.ledger && (
          <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
            {savedPurchases.length === 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: 'var(--space-sm)' }}>No purchases yet.</p>
            ) : savedPurchases.map(p => (
              <div key={p.id} className="skill-row" style={{ justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ flex: 1 }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', marginRight: '6px' }}>[{p.category}]</span>
                  {p.name}
                  <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>{p.advance_level}</span>
                </span>
                <span style={{ fontWeight: 600, marginRight: '8px' }}>{p.xp_cost} xp</span>
                <button className="btn btn--danger" style={{ padding: '1px 6px', fontSize: '0.65rem' }}
                  onClick={() => removeXpPurchase(p.id)} title="Refund">↩</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* XP Ledger Modal */}
      {editingXp && (
        <ResourceLogModal
          mode="xp"
          characterId={character.id}
          characterName={character.name}
          currentValue={character.total_xp || 0}
          secondaryNote={`Spent: ${xpUsed.toLocaleString()} XP · Remaining: ${xpRemaining.toLocaleString()} XP`}
          entries={character.xp_log || []}
          isGmOrAdmin={Boolean(isGmOrAdmin)}
          onClose={() => setEditingXp(false)}
          onUpdated={async () => {
            if (onReload) await onReload();
          }}
        />
      )}

      {/* Add Aptitude Modal */}
      {addingAptitude && (
        <EditModal title="Add Aptitude" onClose={() => setAddingAptitude(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '50vh', overflowY: 'auto' }}>
            {APTITUDE_LIST.filter(a => !aptitudes.includes(a)).map(apt => (
              <button key={apt} className="btn" style={{ textAlign: 'left' }}
                onClick={async () => { await update({ aptitudes: [...aptitudes, apt] }); setAddingAptitude(false); }}>
                {apt}
              </button>
            ))}
          </div>
        </EditModal>
      )}

      {/* Add Talent Modal */}
      {addingTalent && !selectedTemplate && (
        <EditModal title="Add Talent" onClose={() => setAddingTalent(false)}>
          <input className="input" placeholder="Search talents..." value={talentSearch}
            onChange={e => setTalentSearch(e.target.value)} autoFocus style={{ marginBottom: 'var(--space-sm)' }} />
          <div style={{ maxHeight: '50vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {filteredTemplates.slice(0, 50).map((t, i) => {
              const slots = [
                t.aptitude1 ? t.aptitude1.split(' or ').map(s => s.trim()) : [],
                t.aptitude2 ? t.aptitude2.split(' or ').map(s => s.trim()) : [],
              ].filter(s => s.length > 0);
              const matches = countMatchingAptitudes(aptitudes, slots);
              const cost = TALENT_XP_COSTS[matches][Math.max(0, Math.min(t.tier - 1, 2))];
              const prereqCheck = meetsPrerequisites(previewCharacter, t.prerequisites, prereqCatalog);
              const baseCheck = cart.length > 0 ? meetsPrerequisites(character, t.prerequisites, prereqCatalog) : prereqCheck;
              const viaCart = prereqCheck.meets && !baseCheck.meets;
              const alreadyOwned =
                t.specialisations.length === 0 &&
                !STACKABLE_TALENT_RE.test(t.name) &&
                (previewCharacter.talents || []).some(owned => owned.name.toLowerCase() === t.name.toLowerCase());
              return (
                <button key={`${t.name}-${i}`} className="skill-row" style={{ cursor: 'pointer', textAlign: 'left', border: 'none', background: 'none', width: '100%', color: 'var(--text-primary)', opacity: (prereqCheck.meets && !alreadyOwned) ? 1 : 0.5 }}
                  onClick={() => { setSelectedTemplate(t); setSelectedSpec(''); }}>
                  <span style={{ flex: 1 }}>
                    <strong>{t.name}</strong>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '6px' }}>T{t.tier} — {cost} xp</span>
                    {alreadyOwned && <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', marginLeft: '6px' }}>✓ Owned</span>}
                    {!alreadyOwned && viaCart && <span style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.7rem', marginLeft: '6px' }}>✔ via Cart</span>}
                    {!alreadyOwned && !prereqCheck.meets && <span style={{ color: 'var(--color-danger, #ef4444)', fontSize: '0.7rem', marginLeft: '6px' }}>✖ {prereqCheck.reason}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </EditModal>
      )}

      {/* Talent Detail / Confirm Modal */}
      {addingTalent && selectedTemplate && (() => {
        const prereqCheck = meetsPrerequisites(previewCharacter, selectedTemplate.prerequisites, prereqCatalog);
        const baseCheck = cart.length > 0 ? meetsPrerequisites(character, selectedTemplate.prerequisites, prereqCatalog) : prereqCheck;
        const viaCart = prereqCheck.meets && !baseCheck.meets;
        const alreadyOwned =
          !STACKABLE_TALENT_RE.test(selectedTemplate.name) &&
          (previewCharacter.talents || []).some(owned => {
            if (selectedTemplate.specialisations.length > 0) {
              return selectedSpec && owned.name.toLowerCase() === selectedTemplate.name.toLowerCase() && (owned.specialisation || '').toLowerCase() === selectedSpec.toLowerCase();
            }
            return owned.name.toLowerCase() === selectedTemplate.name.toLowerCase();
          });
        return (
          <EditModal title={selectedTemplate.name} onClose={() => setSelectedTemplate(null)}>
            <div className="stat-edit-form">
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)' }}>
                <strong>Tier {selectedTemplate.tier}</strong> · {selectedTemplate.aptitude1} / {selectedTemplate.aptitude2}
              </div>
              {selectedTemplate.prerequisites && (
                <div style={{ fontSize: '0.8rem', color: prereqCheck.meets ? 'var(--color-success, #22c55e)' : 'var(--color-danger, #ef4444)', marginBottom: 'var(--space-xs)' }}>
                  <strong>Prerequisites:</strong> {selectedTemplate.prerequisites}{' '}
                  {prereqCheck.meets ? (viaCart ? '✔ (met via Cart)' : '✔') : `✖ ${prereqCheck.reason || 'Not met'}`}
                </div>
              )}
              {alreadyOwned && (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-warning, #f59e0b)', marginBottom: 'var(--space-xs)' }}>
                  ✓ You already have this talent{selectedSpec ? ` (${selectedSpec})` : ''}.
                </div>
              )}
              {selectedTemplate.description && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-sm)', maxHeight: '200px', overflowY: 'auto' }}>
                  {selectedTemplate.description}
                </div>
              )}
              {selectedTemplate.specialisations.length > 0 && (
                <label className="stat-edit-form__label">
                  Specialisation
                  <select className="input" value={selectedSpec} onChange={e => setSelectedSpec(e.target.value)}>
                    <option value="">— Select —</option>
                    {selectedTemplate.specialisations.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
              <button className="btn" onClick={() => setSelectedTemplate(null)}>Back</button>
              <button className="btn btn--primary"
                disabled={(selectedTemplate.specialisations.length > 0 && !selectedSpec) || !prereqCheck.meets || alreadyOwned}
                onClick={() => buyTalent(selectedTemplate, selectedSpec)}>
                Purchase
              </button>
            </div>
          </EditModal>
        );
      })()}

      {/* Confirm Purchase Modal */}
      {confirmPurchase && (() => {
        const selectedMeleeOpt = auricMeleeOptions.find(o => o.value === auricMeleeChoice);
        const auricIncomplete = isConfirmingAuric && (!auricRangedChoice || !auricMeleeChoice || kitTemplatesLoading);
        const closeConfirm = () => {
          setConfirmPurchase(null);
          setIsFree(false);
          setFreeReason('');
          setAuricRangedChoice('');
          setAuricMeleeChoice('');
        };
        return (
          <EditModal title={isConfirmingAuric ? 'Auric-Class Operative — Kit & Confirm' : 'Confirm Purchase'} onClose={closeConfirm}>
            <div style={{ textAlign: 'center', padding: 'var(--space-sm) 0', maxHeight: '72vh', overflowY: 'auto' }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{confirmPurchase.category}</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, margin: 'var(--space-xs) 0' }}>{confirmPurchase.name}</div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{confirmPurchase.level}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--theme-color, #8b5cf6)', margin: 'var(--space-sm) 0' }}>
                {isFree ? '0 XP' : `${confirmPurchase.cost} XP`}
              </div>
              {!isFree && confirmPurchase.cost > xpRemaining && (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-danger, #ef4444)' }}>
                  ⚠ Not enough XP remaining ({xpRemaining} xp available). Check "Mark as Free Advance" if GM-granted.
                </div>
              )}

              {/* Auric-Class Operative Kit Selector & Auto-Granted Equipment Preview */}
              {isConfirmingAuric && (
                <div
                  style={{
                    marginTop: 'var(--space-sm)',
                    textAlign: 'left',
                    background: 'var(--bg-secondary)',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid rgba(251, 191, 36, 0.45)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fcd34d' }}>
                    🎖️ Auric-Class Operative Kit (Auto-Added to Inventory on Checkout)
                  </div>
                  {kitTemplatesLoading && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Loading Armory weapon &amp; gear stats…</div>
                  )}

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
                      1. Ranged Weapon Choice (+ 4 mags total) *
                    </label>
                    <select
                      className="input"
                      value={auricRangedChoice}
                      onChange={e => setAuricRangedChoice(e.target.value)}
                    >
                      <option value="">— Choose Ranged Weapon —</option>
                      {AURIC_RANGED_CHOICES.map(name => {
                        const tmpl = kitWeaponTemplates.find(
                          w => w?.category === 'Ranged' && String(w.name || '').toLowerCase() === name.toLowerCase()
                        );
                        const statHint = tmpl?.damage
                          ? ` (${tmpl.damage}${tmpl.type ? ` ${tmpl.type}` : ''}, Pen ${tmpl.pen ?? 0}${tmpl.magazine ? `, Mag ${tmpl.magazine}` : ''})`
                          : '';
                        return (
                          <option key={name} value={name}>
                            {name}{statHint}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
                      2. Melee Weapon Choice (Chainsword or Common+ Low-Tech with Mono) *
                    </label>
                    <select
                      className="input"
                      value={auricMeleeChoice}
                      onChange={e => setAuricMeleeChoice(e.target.value)}
                    >
                      <option value="">— Choose Melee Weapon —</option>
                      {auricMeleeOptions.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {selectedMeleeOpt?.isMono && (
                      <div style={{ fontSize: '0.71rem', color: '#4ade80', marginTop: 3 }}>
                        ✦ Includes <strong>Mono</strong> modification (loses Primitive, +2 Pen).
                      </div>
                    )}
                  </div>

                  <div style={{ fontSize: '0.74rem', borderTop: '1px solid var(--border-color)', paddingTop: 8 }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
                      Auto-Granted Equipment:
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 2, color: 'var(--text-primary)' }}>
                      <li><strong>G-1289 Flak Armour</strong> <span style={{ color: 'var(--text-muted)' }}>(Imperial Guard Flak Armour · AP 4 All)</span></li>
                      <li><strong>Combat Vest</strong> <span style={{ color: 'var(--text-muted)' }}>(2 kg)</span></li>
                      <li><strong>Gas Mask</strong> <span style={{ color: '#f87171' }}>[Poor]</span> <span style={{ color: 'var(--text-muted)' }}>(0.5 kg)</span></li>
                      <li><strong>G-1289 A-CO Field Uniform</strong> &amp; <strong>Clothing</strong> <span style={{ color: 'var(--text-muted)' }}>(2 kg)</span></li>
                      <li style={{ color: previewIsPsyker ? '#4ade80' : 'var(--text-muted)' }}>
                        {previewIsPsyker ? (
                          <><strong>✓ Psychic Hood</strong> (2 kg) — <em>Included (Psyker requirement met)</em></>
                        ) : (
                          <><span>✕ Psychic Hood (2 kg)</span> — <em>Excluded (Requires Psyker)</em></>
                        )}
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 'var(--space-md)', textAlign: 'left', background: 'var(--bg-secondary)', padding: 'var(--space-sm)', borderRadius: 'var(--radius-md)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: isFree ? '8px' : '0' }}>
                  <input type="checkbox" checked={isFree} onChange={e => setIsFree(e.target.checked)} />
                  <span style={{ fontSize: '0.85rem' }}>Mark as Free Advance / Grant</span>
                </label>
                {isFree && (
                  <input className="input" placeholder="Reason (e.g. Starting Skill, Background)" value={freeReason} onChange={e => setFreeReason(e.target.value)} style={{ padding: '6px' }} />
                )}
              </div>
            </div>
            <div className="modal-sheet__actions">
              <button className="btn" onClick={closeConfirm}>Cancel</button>
              <button
                className="btn btn--primary"
                disabled={(!isFree && confirmPurchase.cost > xpRemaining) || auricIncomplete}
                onClick={() => {
                  let kitExtras: Partial<Extract<CartItem, { category: 'Elite Advance' }>> = {};
                  if (isConfirmingAuric && auricRangedChoice && auricMeleeChoice) {
                    const built = buildAuricKitItems(
                      previewCharacter,
                      {
                        rangedWeaponName: auricRangedChoice,
                        meleeWeaponName: auricMeleeChoice,
                        meleeIsMono: Boolean(selectedMeleeOpt?.isMono),
                      },
                      {
                        weapons: kitWeaponTemplates,
                        armor: kitArmorTemplates,
                        gear: kitGearTemplates,
                      }
                    );
                    kitExtras = {
                      kitWeapons: built.weapons,
                      kitArmor: built.armor,
                      kitInventory: built.inventory,
                      kitSummary: built.summary,
                    };
                  }
                  const nextItem: CartItem = {
                    ...confirmPurchase,
                    ...kitExtras,
                    id: Date.now() + Math.random(),
                    isFree,
                    freeReason: freeReason.trim(),
                  } as CartItem;
                  setCart(prev => [...prev, nextItem]);
                  setAdvisory(null);
                  setAddingTalent(false);
                  setSelectedTemplate(null);
                  setTalentSearch('');
                  closeConfirm();
                }}
              >
                {auricIncomplete ? 'Select Kit Choices First' : 'Add to Cart'}
              </button>
            </div>
          </EditModal>
        );
      })()}
    </div>
  );
}
