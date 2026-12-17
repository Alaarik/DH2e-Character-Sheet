import { useState, useRef, useEffect } from 'react';
import { CharacterFull, Cybernetic, AppliedBonuses } from '../hooks/useCharacter';
import { AuthUser } from '../hooks/useAuth';
import EditModal from './EditModal';
import OperativeFlairBadge from './OperativeFlairBadge';
import { resolveOperativeFlair } from '../data/operativeFlair';
import { CYBERNETICS_DATA, CYBERNETICS_BY_NAME, IMPL_LOC } from '../data/cybernetics';
import {
  CustomFeatureEffect,
  CustomFeatureEffectType,
  CANONICAL_STATUS_CONDITIONS,
  CANONICAL_SELF_CONDITIONS,
  formatCustomFeatureEffect,
  parseCustomFeatureJson,
  sanitizeCustomFeatureEffects,
} from '../data/customFeatures';

interface Props {
  character: CharacterFull;
  update: (updates: Record<string, unknown>) => Promise<void>;
  currentUser?: AuthUser;
}

export default function FeaturesTab({ character, update, currentUser }: Props) {
  const isGmOrAdmin = currentUser?.role === 'gm' || currentUser?.role === 'admin';
  const [talentTemplates, setTalentTemplates] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/talents/templates', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(setTalentTemplates)
      .catch(() => {});
  }, []);

  const operativeFlair = resolveOperativeFlair(character.elite_advances, character.traits);
  const currentEliteAdvances = Array.isArray(character.elite_advances) ? character.elite_advances : [];

  const [expandedTraits, setExpandedTraits] = useState<Set<number>>(new Set());
  const [expandedDivinations, setExpandedDivinations] = useState<Set<number>>(new Set());
  const [expandedTalents, setExpandedTalents] = useState<Set<number>>(new Set());
  const [expandedFeatures, setExpandedFeatures] = useState<Set<number>>(new Set());
  const [expandedCyberIds, setExpandedCyberIds] = useState<Set<number>>(new Set());
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    rank: true,
    features: true,
    divination: false,
    traits: false,
    cybernetics: false,
    talents: false,
  });
  const toggleSection = (key: string) =>
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));
  const [editingEntry, setEditingEntry] = useState<{
    origIndex: number | null;
    kind: 'feature' | 'trait';
    name: string;
    source: string;
    description: string;
    effects: CustomFeatureEffect[];
  } | null>(null);
  const [effectsJsonMode, setEffectsJsonMode] = useState(false);
  const [effectsJsonDraft, setEffectsJsonDraft] = useState('');
  const [effectsJsonError, setEffectsJsonError] = useState<string | null>(null);
  const [newEffectType, setNewEffectType] = useState<CustomFeatureEffectType>('skill_bonus');
  const [savingEntry, setSavingEntry] = useState(false);
  const [editingCyber, setEditingCyber] = useState<Partial<Cybernetic> | null>(null);
  const [savingCyber, setSavingCyber] = useState(false);
  const [cyberSearch, setCyberSearch] = useState('');
  const [cyberDropdownOpen, setCyberDropdownOpen] = useState(false);
  const cyberSearchRef = useRef<HTMLInputElement>(null);

  const CYBER_LOCATIONS = ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg', 'Neural', 'Other'];
  const CYBER_CRAFTSMANSHIP: Cybernetic['craftsmanship'][] = ['Poor', 'Common', 'Good', 'Best'];
  const CYBER_CRAFT_COLOR: Record<string, string> = {
    Poor: 'rgba(239,68,68,0.18)', Common: 'rgba(255,255,255,0.08)',
    Good: 'rgba(34,197,94,0.15)', Best: 'rgba(168,85,247,0.2)',
  };
  const CYBER_CRAFT_TEXT: Record<string, string> = {
    Poor: '#ef4444', Common: 'var(--text-secondary)', Good: '#22c55e', Best: '#a855f7',
  };
  const CYBER_LOC_ICON: Record<string, string> = {
    Head: '◉', Torso: '▣', 'Left Arm': '◁', 'Right Arm': '▷',
    'Left Leg': '◿', 'Right Leg': '◺', Neural: '⌬', Other: '◈',
  };

  // Filtered autocomplete list
  const cyberMatches = CYBERNETICS_DATA.filter(t =>
    t.name.toLowerCase().includes(cyberSearch.toLowerCase())
  ).slice(0, 10);

  const selectCyberTemplate = (name: string) => {
    const tmpl = CYBERNETICS_BY_NAME.get(name);
    const craft = (editingCyber?.craftsmanship || 'Common') as Cybernetic['craftsmanship'];
    const bonusEffect = tmpl?.craftsmanship[craft!];
    setEditingCyber(prev => ({
      ...prev,
      name,
      location: prev?.location || tmpl?.defaultLocation || null,
      description: prev?.description || bonusEffect?.description || null,
    }));
    setCyberSearch(name);
    setCyberDropdownOpen(false);
  };

  /** Compute what bonuses the currently selected template+craftsmanship would apply */
  const getPreviewBonuses = () => {
    if (!editingCyber?.name) return null;
    const tmpl = CYBERNETICS_BY_NAME.get(editingCyber.name);
    if (!tmpl) return null;
    const craft = editingCyber.craftsmanship || 'Common';
    return tmpl.craftsmanship[craft] ?? null;
  };

  const applyAndSaveCyber = async () => {
    if (!editingCyber || !editingCyber.name?.trim()) return;
    setSavingCyber(true);

    const cyberneticId = editingCyber.id ?? Date.now();
    const source = `cyber:${cyberneticId}`;
    const template = CYBERNETICS_BY_NAME.get(editingCyber.name.trim());
    const craft = (editingCyber.craftsmanship || 'Common') as Cybernetic['craftsmanship'];
    const bonusEffect = template?.craftsmanship[craft!] ?? null;

    // --- Start from current character state ---
    let newChars = character.characteristics.map(c => ({ ...c }));
    let newTalents = character.talents.map(t => ({ ...t }));
    let newArmor = character.armor.map(a => ({ ...a }));

    // --- Reverse old bonuses if editing an existing cybernetic ---
    const oldCyber = editingCyber.id != null
      ? (character.cybernetics || []).find(c => c.id === editingCyber.id)
      : null;

    if (oldCyber?.appliedBonuses) {
      const ob = oldCyber.appliedBonuses;
      if (ob.unnatural) {
        for (const [abbrev, delta] of Object.entries(ob.unnatural)) {
          newChars = newChars.map(c =>
            c.abbrev === abbrev ? { ...c, unnatural: Math.max(0, (c.unnatural || 0) - delta) } : c
          );
        }
      }
      if (ob.talentSource) {
        newTalents = newTalents.filter(t => t.source !== ob.talentSource);
      }
      if (ob.armorIds) {
        newArmor = newArmor.filter(a => !ob.armorIds!.includes(a.id));
      }
    }

    // --- Apply new bonuses ---
    const appliedBonuses: AppliedBonuses = {};

    if (bonusEffect) {
      if (bonusEffect.unnatural) {
        appliedBonuses.unnatural = {};
        for (const [abbrev, delta] of Object.entries(bonusEffect.unnatural)) {
          newChars = newChars.map(c =>
            c.abbrev === abbrev ? { ...c, unnatural: (c.unnatural || 0) + (delta || 0) } : c
          );
          appliedBonuses.unnatural[abbrev] = delta || 0;
        }
      }

      if (bonusEffect.talents?.length) {
        appliedBonuses.talentSource = source;
        const newTalentEntries = bonusEffect.talents.map((name, i) => ({
          id: cyberneticId * 100 + i + 1,
          name,
          specialisation: null as null,
          tier: 1 as const,
          description: null as null,
          prerequisites: null as null,
          source,
        }));
        newTalents = [...newTalents, ...newTalentEntries];
      }

      if (bonusEffect.armor?.length) {
        const armorIds: number[] = [];
        bonusEffect.armor.forEach((entry, i) => {
          let loc = entry.location === IMPL_LOC ? (editingCyber.location || '') : entry.location;
          if (!loc || loc === IMPL_LOC) return;
          const id = cyberneticId * 100 + 50 + i;
          armorIds.push(id);
          newArmor.push({ id, name: `⌬ ${editingCyber.name!.trim()}`, location: loc, ap: entry.ap, mods: [] });
        });
        if (armorIds.length) appliedBonuses.armorIds = armorIds;
      }
    }

    // --- Build new cybernetics list ---
    const existingCyber = character.cybernetics || [];
    const newCybernetic: Cybernetic = {
      ...(editingCyber as Cybernetic),
      id: cyberneticId,
      name: editingCyber.name!.trim(),
      appliedBonuses,
    };
    
    // Check for custom armor fields added on the fly
    if ((editingCyber as any).armorName && (editingCyber as any).armorLocation && (editingCyber as any).armorAp) {
        const newArmorItem = { id: Date.now(), name: (editingCyber as any).armorName, location: (editingCyber as any).armorLocation, ap: (editingCyber as any).armorAp, mods: [] };
        newArmor = [...newArmor, newArmorItem as any];
    }

    const newCyber = editingCyber.id != null
      ? existingCyber.map(c => c.id === editingCyber.id ? newCybernetic : c)
      : [...existingCyber, newCybernetic];

    await update({
      characteristics: newChars,
      talents: newTalents,
      armor: newArmor,
      cybernetics: newCyber,
    });

    setSavingCyber(false);
    setEditingCyber(null);
    setCyberSearch('');
  };

  const handleCyberDelete = async () => {
    if (editingCyber?.id == null) return;
    setSavingCyber(true);

    const oldCyber = (character.cybernetics || []).find(c => c.id === editingCyber.id);
    let newChars = character.characteristics.map(c => ({ ...c }));
    let newTalents = character.talents.map(t => ({ ...t }));
    let newArmor = character.armor.map(a => ({ ...a }));

    if (oldCyber?.appliedBonuses) {
      const ob = oldCyber.appliedBonuses;
      if (ob.unnatural) {
        for (const [abbrev, delta] of Object.entries(ob.unnatural)) {
          newChars = newChars.map(c =>
            c.abbrev === abbrev ? { ...c, unnatural: Math.max(0, (c.unnatural || 0) - delta) } : c
          );
        }
      }
      if (ob.talentSource) newTalents = newTalents.filter(t => t.source !== ob.talentSource);
      if (ob.armorIds) newArmor = newArmor.filter(a => !ob.armorIds!.includes(a.id));
    }

    const newCyber = (character.cybernetics || []).filter(c => c.id !== editingCyber.id);
    await update({ characteristics: newChars, talents: newTalents, armor: newArmor, cybernetics: newCyber });
    setSavingCyber(false);
    setEditingCyber(null);
    setCyberSearch('');
  };

  // Keep original array indices so Add / Edit / Move / Stack / Delete always target the exact item
  const allTraitEntries = (character.traits || []).map((t: any, origIndex: number) => ({
    item: typeof t === 'string' ? { name: t, description: '' } : t,
    origIndex,
  }));
  const features = allTraitEntries.filter(e => e.item.type === 'ability' || e.item.type === 'feature');
  const MANDATORY_G1289_FEATURES = new Set([
    'prepared contingency',
    'independent execution',
    'hive acclimation',
    'war without fronts',
    'expendable attachment',
    'presumption of fault',
    'outstanding debt',
  ]);
  const isEditingMandatoryFeature = Boolean(
    editingEntry &&
    editingEntry.origIndex !== null &&
    MANDATORY_G1289_FEATURES.has(
      String((character.traits || [])[editingEntry.origIndex]?.name || editingEntry.name || '').trim().toLowerCase()
    )
  );
  const divinations = allTraitEntries.filter(e => e.item.type === 'divination');
  const traits = allTraitEntries.filter(e => e.item.type !== 'ability' && e.item.type !== 'feature' && e.item.type !== 'divination');
  const talents = (character.talents || []).filter(t => !t.source?.startsWith('cyber:'));

  const toggleTrait = (idx: number) => { setExpandedTraits(prev => { const next = new Set(prev); next.has(idx) ? next.delete(idx) : next.add(idx); return next; }); };
  const toggleDivination = (idx: number) => { setExpandedDivinations(prev => { const next = new Set(prev); next.has(idx) ? next.delete(idx) : next.add(idx); return next; }); };
  const toggleTalent = (idx: number) => { setExpandedTalents(prev => { const next = new Set(prev); next.has(idx) ? next.delete(idx) : next.add(idx); return next; }); };
  const toggleFeature = (idx: number) => { setExpandedFeatures(prev => { const next = new Set(prev); next.has(idx) ? next.delete(idx) : next.add(idx); return next; }); };
  const toggleCyber = (id: number) => { setExpandedCyberIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; }); };

  const adjustTraitStack = async (origIndex: number, delta: number) => {
    const rawList = [...(character.traits || [])];
    const current = rawList[origIndex];
    if (!current) return;
    const obj = typeof current === 'string' ? { name: current, description: '' } : { ...current };
    const m = String(obj.name || '').trim().match(/^(.+?)\s*\((\d+)\)$/);
    if (!m) return;
    const baseName = m[1].trim();
    const nextVal = Math.max(1, parseInt(m[2], 10) + delta);
    obj.name = `${baseName} (${nextVal})`;
    rawList[origIndex] = obj;
    await update({ traits: rawList });
  };

  const handleSaveEntry = async (overrideKind?: 'feature' | 'trait') => {
    if (!editingEntry) return;
    const jsonMetaName = isGmOrAdmin && effectsJsonMode
      ? parseCustomFeatureJson(effectsJsonDraft).featureMeta?.name
      : undefined;
    if (!editingEntry.name.trim() && !jsonMetaName) return;
    setSavingEntry(true);
    try {
      const targetKind = overrideKind || editingEntry.kind;
      let finalName = editingEntry.name.trim() || jsonMetaName || '';
      let finalDesc = editingEntry.description.trim();

      // Normalize Not Quite Human to always carry a stack number, and auto-stack with existing if adding new
      const nqhMatch = finalName.match(/^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i);
      const rawList = [...(character.traits || [])];
      const NQH_VERBATIM_DESC =
        'The character suffers a –10 penalty to all Fellowship-based tests when dealing with humans, imposes the same penalty on humans who interact with him, and increases the Difficulty of all Scrutiny tests made by humans against him by one level. These penalties may be reduced or removed when dealing with individuals or groups who have become familiar with or who trust him, for whatever reason (at GM discretion). Note as Not Quite Human increases, the character becomes progressively more difficult for baseline humans to intuitively understand and relate to, even when outwardly composed.';

      if (targetKind === 'trait' && nqhMatch) {
        const addCount = nqhMatch[1] ? Math.max(1, parseInt(nqhMatch[1], 10)) : 1;
        finalName = `Not Quite Human (${addCount})`;
        if (!finalDesc) {
          finalDesc = NQH_VERBATIM_DESC;
        }
        // If creating a new Not Quite Human and one already exists, stack onto the existing entry!
        if (editingEntry.origIndex === null) {
          const existingIdx = rawList.findIndex((x: any) =>
            /^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i.test(String(typeof x === 'string' ? x : x?.name || '').trim())
          );
          if (existingIdx >= 0) {
            const ex: any = typeof rawList[existingIdx] === 'string'
              ? { name: rawList[existingIdx], description: '' }
              : { ...rawList[existingIdx] };
            const exM = String(ex.name).match(/\(\+?(\d+)\)/);
            const exCount = exM ? parseInt(exM[1], 10) : 1;
            ex.name = `Not Quite Human (${exCount + addCount})`;
            if (!ex.description) ex.description = finalDesc;
            const addedSrc = editingEntry.source.trim();
            if (addedSrc) {
              const tagged = `${addedSrc} (+${addCount})`;
              ex.source = ex.source ? `${ex.source}, ${tagged}` : tagged;
            }
            rawList[existingIdx] = ex;
            await update({ traits: rawList });
            setEditingEntry(null);
            return;
          }
        }
      }

      let finalEffects = editingEntry.effects || [];
      let resolvedName = finalName;
      let resolvedDesc = finalDesc;
      let resolvedSource = editingEntry.source.trim();

      if (isGmOrAdmin && effectsJsonMode) {
        const parsedRes = parseCustomFeatureJson(effectsJsonDraft);
        if (parsedRes.error) {
          setEffectsJsonError(parsedRes.error);
          setSavingEntry(false);
          return;
        }
        finalEffects = parsedRes.effects;
        if (!resolvedName && parsedRes.featureMeta?.name) resolvedName = parsedRes.featureMeta.name;
        if (!resolvedDesc && parsedRes.featureMeta?.description) resolvedDesc = parsedRes.featureMeta.description;
        if ((!resolvedSource || resolvedSource === 'GM Granted') && parsedRes.featureMeta?.source) {
          resolvedSource = parsedRes.featureMeta.source;
        }
      } else {
        finalEffects = sanitizeCustomFeatureEffects(finalEffects);
      }

      const nextObj: any = targetKind === 'feature'
        ? {
            name: resolvedName,
            description: resolvedDesc,
            type: 'ability',
            source: resolvedSource || 'Unique / GM Granted',
            ...(finalEffects.length > 0 ? { effects: finalEffects } : {}),
          }
        : {
            name: resolvedName,
            description: resolvedDesc,
            ...(resolvedSource ? { source: resolvedSource } : {}),
            ...(finalEffects.length > 0 ? { effects: finalEffects } : {}),
          };

      if (editingEntry.origIndex !== null && editingEntry.origIndex >= 0 && editingEntry.origIndex < rawList.length) {
        rawList[editingEntry.origIndex] = nextObj;
      } else {
        rawList.push(nextObj);
      }

      await update({ traits: rawList });
      setEditingEntry(null);
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async () => {
    if (!editingEntry || editingEntry.origIndex === null) return;
    setSavingEntry(true);
    try {
      const rawList = (character.traits || []).filter((_: any, i: number) => i !== editingEntry.origIndex);
      await update({ traits: rawList });
      setEditingEntry(null);
    } finally {
      setSavingEntry(false);
    }
  };


  // Group talents by tier
  const talentsByTier: Record<number, typeof talents> = { 1: [], 2: [], 3: [] };
  for (const t of talents) {
    const tier = t.tier || 1;
    if (!talentsByTier[tier]) talentsByTier[tier] = [];
    talentsByTier[tier].push(t);
  }
  for (const tier of Object.keys(talentsByTier)) {
    talentsByTier[Number(tier)].sort((a, b) => a.name.localeCompare(b.name));
  }

  const tierLabels: Record<number, string> = { 1: 'Tier 1', 2: 'Tier 2', 3: 'Tier 3' };
  const tierColors: Record<number, string> = {
    1: 'rgba(34, 197, 94, 0.15)',
    2: 'rgba(59, 130, 246, 0.15)',
    3: 'rgba(168, 85, 247, 0.15)'
  };

  const sectionStyle = {
    marginBottom: 'var(--space-lg)',
  };

  const headerStyle = {
    display: 'flex' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginBottom: 'var(--space-sm)',
    fontSize: '0.9rem',
    fontWeight: 700 as const,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.04em',
    color: 'var(--text-primary)',
  };

  const cardStyle = (expanded: boolean) => ({
    padding: '8px 12px',
    borderRadius: 'var(--radius-md, 8px)',
    border: '1px solid var(--border-color)',
    background: expanded ? 'var(--bg-tertiary, rgba(255,255,255,0.04))' : 'var(--bg-card, rgba(255,255,255,0.02))',
    cursor: 'pointer',
    transition: 'background 0.15s, border-color 0.15s',
    marginBottom: 4,
  });

  const countBadge = (count: number) => (
    <span style={{
      fontSize: '0.7rem', padding: '1px 6px', borderRadius: 10,
      background: 'var(--bg-tertiary, rgba(255,255,255,0.08))',
      color: 'var(--text-secondary)',
    }}>{count}</span>
  );

  return (
    <div style={{ paddingBottom: 32 }}>

      {/* Operative Standing & Elite Advances */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggleSection('rank')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.rank ? '▼' : '▶'}</span>
            <span>Operative Rank &amp; Elite Advances ({currentEliteAdvances.length})</span>
          </div>
        </div>
        {expandedSections.rank && (
        <div
          className="glass-card"
          style={{
            marginTop: 6,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            borderLeft: `3px solid ${operativeFlair.accentColor}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <OperativeFlairBadge flair={operativeFlair} showClearance />
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Manage in <strong>Advancement</strong> tab
            </span>
          </div>
          {currentEliteAdvances.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {currentEliteAdvances.map(ea => (
                <span
                  key={ea}
                  className="badge"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 9px', fontSize: '0.75rem' }}
                >
                  <span>✦ {ea}</span>
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              No Elite Advances applied yet — character displays default <strong>Reprobate-Class Operative</strong> flair. Purchase Elite Advances in the <strong>Advancement</strong> tab to upgrade.
            </div>
          )}
        </div>
        )}
      </div>

      {/* Features Section (formerly Abilities — Homeworld/Background/Role & Unique GM-Granted Features) */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={() => toggleSection('features')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.features ? '▼' : '▶'}</span>
            <span>Features ({features.length})</span>
          </div>
          <button
            className="btn btn--primary"
            onClick={(e) => {
              e.stopPropagation();
              setEffectsJsonMode(false);
              setEffectsJsonError(null);
              setEffectsJsonDraft('[]');
              setEditingEntry({ origIndex: null, kind: 'feature', name: '', source: 'GM Granted', description: '', effects: [] });
            }}
            id="add-feature-btn"
            style={{ fontSize: '0.72rem', padding: '2px 9px', textTransform: 'none', letterSpacing: 0 }}
          >
            + Add Feature
          </button>
        </div>
        {expandedSections.features && (
        <div style={{ marginTop: 6 }}>
        {features.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
            No features yet. Use <strong>+ Add Feature</strong> to add unique GM-granted abilities or traits.
          </div>
        ) : (
          features.map(({ item: feat, origIndex }) => {
            const isOpen = expandedFeatures.has(origIndex);
            return (
              <div key={origIndex} style={cardStyle(isOpen)} onClick={() => toggleFeature(origIndex)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{feat.name}</div>
                    {feat.source && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {feat.source}
                      </div>
                    )}
                    {Array.isArray(feat.effects) && feat.effects.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                        {feat.effects.map((eff: CustomFeatureEffect, idx: number) => (
                          <span
                            key={idx}
                            style={{
                              fontSize: '0.64rem',
                              padding: '1px 6px',
                              borderRadius: 10,
                              background: eff.condition || eff.type === 'reminder' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(139, 92, 246, 0.18)',
                              color: eff.condition || eff.type === 'reminder' ? '#fcd34d' : '#c4b5fd',
                              border: eff.condition || eff.type === 'reminder' ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(139, 92, 246, 0.4)',
                              fontWeight: 600,
                            }}
                          >
                            ⚡ {formatCustomFeatureEffect(eff)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={e => {
                        e.stopPropagation();
                        const effs = Array.isArray(feat.effects) ? feat.effects : [];
                        setEffectsJsonMode(false);
                        setEffectsJsonError(null);
                        setEffectsJsonDraft(JSON.stringify(effs, null, 2));
                        setEditingEntry({
                          origIndex,
                          kind: 'feature',
                          name: feat.name || '',
                          source: feat.source || '',
                          description: feat.description || '',
                          effects: effs,
                        });
                      }}
                      style={{ fontSize: '0.68rem', padding: '2px 7px' }}
                    >Edit</button>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                  </div>
                </div>
                {isOpen && (
                  <div style={{
                    marginTop: 8, paddingTop: 8,
                    borderTop: '1px solid var(--border-color)',
                    fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5,
                    fontStyle: feat.description ? 'normal' : 'italic',
                  }}>
                    {feat.description || 'No description.'}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
        )}
      </div>

      {/* Divinations Section */}
      {divinations.length > 0 && (
        <div style={{ marginBottom: 'var(--space-sm)' }}>
          <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggleSection('divination')}>
            <div className="skill-category">
              <span className="skill-category__arrow">{expandedSections.divination ? '▼' : '▶'}</span>
              <span>Divination ({divinations.length})</span>
            </div>
          </div>
          {expandedSections.divination && (
          <div style={{ marginTop: 6 }}>
          {divinations.map(({ item: div, origIndex }) => {
            const isOpen = expandedDivinations.has(origIndex);
            return (
              <div key={origIndex} style={cardStyle(isOpen)} onClick={() => toggleDivination(origIndex)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{div.name}</div>
                  <span style={{ fontSize: '0.7rem', opacity: 0.5, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                </div>
                {isOpen && div.description && (
                  <div style={{
                    marginTop: 8, paddingTop: 8,
                    borderTop: '1px solid var(--border-color)',
                    fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5
                  }}>
                    {div.description}
                  </div>
                )}
              </div>
            );
          })}
          </div>
          )}
        </div>
      )}

      {/* Traits Section */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={() => toggleSection('traits')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.traits ? '▼' : '▶'}</span>
            <span>Traits ({traits.length})</span>
          </div>
          <button
            className="btn btn--primary"
            onClick={(e) => {
              e.stopPropagation();
              setEffectsJsonMode(false);
              setEffectsJsonError(null);
              setEffectsJsonDraft('[]');
              setEditingEntry({ origIndex: null, kind: 'trait', name: '', source: '', description: '', effects: [] });
            }}
            id="add-trait-btn"
            style={{ fontSize: '0.72rem', padding: '2px 9px', textTransform: 'none', letterSpacing: 0 }}
          >
            + Add Trait
          </button>
        </div>
        {expandedSections.traits && (
        <div style={{ marginTop: 6 }}>
        {traits.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
            No traits.
          </div>
        ) : (
          traits.map(({ item: trait, origIndex }) => {
            const isOpen = expandedTraits.has(origIndex);
            const stackMatch = String(trait.name || '').trim().match(/^(.+?)\s*\((\d+)\)$/);
            const stackVal = stackMatch ? parseInt(stackMatch[2], 10) : null;
            return (
              <div key={origIndex} style={cardStyle(isOpen)} onClick={() => toggleTrait(origIndex)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{trait.name}</div>
                    {trait.source && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 1 }}>
                        {trait.source}
                      </div>
                    )}
                    {Array.isArray(trait.effects) && trait.effects.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                        {trait.effects.map((eff: CustomFeatureEffect, eIdx: number) => (
                          <span
                            key={eIdx}
                            style={{
                              fontSize: '0.68rem',
                              padding: '1px 7px',
                              borderRadius: 10,
                              background: eff.condition ? 'rgba(245,158,11,0.14)' : 'rgba(139,92,246,0.16)',
                              color: eff.condition ? '#fbbf24' : '#c4b5fd',
                              border: eff.condition ? '1px solid rgba(245,158,11,0.35)' : '1px solid rgba(139,92,246,0.35)',
                              fontWeight: 600,
                            }}
                          >
                            ⚡ {formatCustomFeatureEffect(eff)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    {stackVal !== null && (
                      <>
                        <button
                          type="button"
                          className="btn"
                          disabled={stackVal <= 1}
                          onClick={e => { e.stopPropagation(); adjustTraitStack(origIndex, -1); }}
                          style={{ fontSize: '0.68rem', padding: '1px 6px', minWidth: 22 }}
                          title="Decrease stack rank"
                        >−</button>
                        <button
                          type="button"
                          className="btn"
                          onClick={e => { e.stopPropagation(); adjustTraitStack(origIndex, 1); }}
                          style={{ fontSize: '0.68rem', padding: '1px 6px', minWidth: 22 }}
                          title="Increase stack rank"
                        >+</button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn"
                      onClick={e => {
                        e.stopPropagation();
                        const effs = Array.isArray(trait.effects) ? trait.effects : [];
                        setEffectsJsonMode(false);
                        setEffectsJsonError(null);
                        setEffectsJsonDraft(JSON.stringify(effs, null, 2));
                        setEditingEntry({
                          origIndex,
                          kind: 'trait',
                          name: trait.name || '',
                          source: trait.source || '',
                          description: trait.description || '',
                          effects: effs,
                        });
                      }}
                      style={{ fontSize: '0.68rem', padding: '2px 7px' }}
                    >Edit</button>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                  </div>
                </div>
                {isOpen && (
                  <div style={{
                    marginTop: 8, paddingTop: 8,
                    borderTop: '1px solid var(--border-color)',
                    fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5,
                    fontStyle: trait.description ? 'normal' : 'italic',
                  }}>
                    {trait.description || 'No description.'}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
        )}
      </div>

      {/* Add / Edit Feature or Trait Modal */}
      {editingEntry && (
        <EditModal
          title={
            editingEntry.origIndex !== null
              ? (editingEntry.kind === 'feature' ? 'Edit Feature' : 'Edit Trait')
              : (editingEntry.kind === 'feature' ? 'Add Unique Feature' : 'Add Trait')
          }
          onClose={() => setEditingEntry(null)}
        >
          <div className="stat-edit-form" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            <label className="stat-edit-form__label">
              Name
              <input
                className="input"
                value={editingEntry.name}
                onChange={e => setEditingEntry({ ...editingEntry, name: e.target.value })}
                placeholder={editingEntry.kind === 'feature' ? 'e.g. Prepared Contingency' : 'e.g. Not Quite Human (1)'}
                autoFocus
              />
            </label>

            <label className="stat-edit-form__label">
              Source (optional)
              <input
                className="input"
                value={editingEntry.source}
                onChange={e => setEditingEntry({ ...editingEntry, source: e.target.value })}
                placeholder={
                  editingEntry.kind === 'feature'
                    ? 'e.g. GM Granted, Unique, Homeworld, Background, Role'
                    : 'e.g. Cybernetics, Mutation, Elite Advance, Homeworld'
                }
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                {(editingEntry.kind === 'feature'
                  ? ['GM Granted', 'Unique', 'Homeworld', 'Background', 'Role']
                  : ['Cybernetics', 'Mutation', 'Elite Advance', 'Homeworld', 'Background']
                ).map(src => (
                  <button
                    key={src}
                    type="button"
                    className={`btn ${editingEntry.source === src ? 'btn--primary' : ''}`}
                    style={{ fontSize: '0.68rem', padding: '2px 7px' }}
                    onClick={() => setEditingEntry({ ...editingEntry, source: src })}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </label>

            <label className="stat-edit-form__label">
              Effect / Description
              <textarea
                className="input"
                value={editingEntry.description}
                onChange={e => setEditingEntry({ ...editingEntry, description: e.target.value })}
                placeholder="Describe mechanical effects, bonuses, or drawbacks…"
                rows={4}
                style={{ resize: 'vertical', fontFamily: 'inherit', fontSize: '0.85rem' }}
              />
            </label>

            {/* GM / Admin-only Data-Driven Mechanical Automation Rules (stored on character sheet — zero code bloat!) */}
            {isGmOrAdmin && (
              <div style={{
                marginTop: 4,
                padding: '10px',
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(139, 92, 246, 0.08)',
                border: '1px solid rgba(139, 92, 246, 0.3)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 6 }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#c4b5fd', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    ⚙️ Automated Rules (GM / Admin)
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '0.66rem', padding: '2px 7px' }}
                    onClick={() => {
                      if (!effectsJsonMode) {
                        setEffectsJsonDraft(JSON.stringify(editingEntry.effects || [], null, 2));
                        setEffectsJsonError(null);
                        setEffectsJsonMode(true);
                      } else {
                        const parsedRes = parseCustomFeatureJson(effectsJsonDraft);
                        if (parsedRes.error) {
                          setEffectsJsonError(parsedRes.error);
                        } else {
                          setEditingEntry({
                            ...editingEntry,
                            name: editingEntry.name.trim() ? editingEntry.name : (parsedRes.featureMeta?.name || editingEntry.name),
                            description: editingEntry.description.trim() ? editingEntry.description : (parsedRes.featureMeta?.description || editingEntry.description),
                            source: (!editingEntry.source.trim() || editingEntry.source.trim() === 'GM Granted') && parsedRes.featureMeta?.source
                              ? parsedRes.featureMeta.source
                              : editingEntry.source,
                            effects: parsedRes.effects,
                          });
                          setEffectsJsonError(null);
                          setEffectsJsonMode(false);
                        }
                      }
                    }}
                  >
                    {effectsJsonMode ? '← Builder View' : '📋 Paste / Edit JSON'}
                  </button>
                </div>

                {effectsJsonMode ? (() => {
                  const liveParsed = parseCustomFeatureJson(effectsJsonDraft);
                  const displayError = effectsJsonError || liveParsed.error;
                  return (
                    <div>
                      <textarea
                        className="input"
                        rows={6}
                        value={effectsJsonDraft}
                        onChange={e => { setEffectsJsonDraft(e.target.value); setEffectsJsonError(null); }}
                        placeholder='[{"type":"power_bonus","dmgBonus":2,"targetCondition":"On Fire"}]'
                        style={{ fontFamily: 'monospace', fontSize: '0.74rem', resize: 'vertical' }}
                      />
                      {displayError && (
                        <div style={{ color: '#f87171', fontSize: '0.7rem', marginTop: 4 }}>❌ {displayError}</div>
                      )}
                      {!displayError && liveParsed.warnings.length > 0 && (
                        <div style={{ color: '#fbbf24', fontSize: '0.68rem', marginTop: 4 }}>
                          ⚠️ {liveParsed.warnings.join(' · ')}
                        </div>
                      )}
                      {!displayError && liveParsed.effects.length > 0 && (
                        <div style={{
                          marginTop: 6,
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: 'rgba(34, 197, 94, 0.1)',
                          border: '1px solid rgba(34, 197, 94, 0.35)',
                        }}>
                          <div style={{ fontSize: '0.68rem', color: '#86efac', fontWeight: 600, marginBottom: 4 }}>
                            ✅ {liveParsed.effects.length} automated rule{liveParsed.effects.length === 1 ? '' : 's'} ready — click Save to apply directly (no manual Builder rule needed):
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {liveParsed.effects.map((eff, i) => (
                              <span key={i} style={{
                                fontSize: '0.66rem',
                                padding: '1px 6px',
                                borderRadius: 10,
                                background: 'rgba(139, 92, 246, 0.22)',
                                color: '#ddd6fe',
                                border: '1px solid rgba(139, 92, 246, 0.45)',
                                fontWeight: 600,
                              }}>
                                ⚡ {formatCustomFeatureEffect(eff)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        Accepts an effect object, an array of effects, or a full feature JSON with <code>"effects": [...]</code>. Saving automatically creates the rules.
                      </div>
                    </div>
                  );
                })() : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(editingEntry.effects || []).map((eff, idx) => {
                      const updateEff = (patch: Partial<CustomFeatureEffect>) => {
                        const next = [...editingEntry.effects];
                        next[idx] = { ...next[idx], ...patch };
                        setEditingEntry({ ...editingEntry, effects: next });
                      };
                      const removeEff = () => {
                        setEditingEntry({ ...editingEntry, effects: editingEntry.effects.filter((_, i) => i !== idx) });
                      };
                      return (
                        <div key={idx} style={{
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: 'rgba(0,0,0,0.22)',
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: '0.72rem', color: '#c4b5fd' }}>⚡ {formatCustomFeatureEffect(eff)}</strong>
                            <button type="button" className="btn btn--danger" style={{ padding: '1px 6px', fontSize: '0.65rem' }} onClick={removeEff}>✕</button>
                          </div>

                          {eff.type === 'skill_bonus' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Skills (comma, or *)" value={(eff.skills || []).join(', ')} onChange={e => updateEff({ skills: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Mod (±)" value={eff.value ?? 0} onChange={e => updateEff({ value: parseInt(e.target.value, 10) || 0 })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="+DoS" value={eff.dosBonus ?? ''} onChange={e => updateEff({ dosBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                              </div>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <input className="input" list="cf-self-conds" style={{ flex: 1, fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Auto self status (opt: Injured, Fatigued, Prone…)" value={eff.selfCondition || ''} onChange={e => updateEff({ selfCondition: e.target.value || undefined })} />
                                <label style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                                  <input type="checkbox" checked={Boolean(eff.reroll)} onChange={e => updateEff({ reroll: e.target.checked || undefined })} />
                                  ↻ Reroll note
                                </label>
                              </div>
                            </div>
                          )}
                          {eff.type === 'char_bonus' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Chars (WP, PER, or *)" value={(eff.chars || []).join(', ')} onChange={e => updateEff({ chars: e.target.value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Mod (±)" value={eff.value ?? 0} onChange={e => updateEff({ value: parseInt(e.target.value, 10) || 0 })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="+DoS" value={eff.dosBonus ?? ''} onChange={e => updateEff({ dosBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                              </div>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <input className="input" list="cf-self-conds" style={{ flex: 1, fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Auto self status (opt: Injured, Fatigued, Prone…)" value={eff.selfCondition || ''} onChange={e => updateEff({ selfCondition: e.target.value || undefined })} />
                                <label style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                                  <input type="checkbox" checked={Boolean(eff.reroll)} onChange={e => updateEff({ reroll: e.target.checked || undefined })} />
                                  ↻ Reroll note
                                </label>
                              </div>
                            </div>
                          )}
                          {eff.type === 'attack_bonus' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Scope (all/melee/ranged/las)" value={eff.scope || 'all'} onChange={e => updateEff({ scope: e.target.value })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Hit ±" value={eff.hitMod ?? ''} onChange={e => updateEff({ hitMod: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Dmg ±" value={eff.dmgBonus ?? ''} onChange={e => updateEff({ dmgBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Pen ±" value={eff.penBonus ?? ''} onChange={e => updateEff({ penBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr 1.3fr', gap: 4 }}>
                                <input className="input" type="number" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="+DoS" value={eff.dosBonus ?? ''} onChange={e => updateEff({ dosBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Add Quality (e.g. Reliable)" value={eff.addQuality || ''} onChange={e => updateEff({ addQuality: e.target.value || undefined })} />
                                <input className="input" list="cf-target-conds" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Target status (On Fire, Stunned…)" value={eff.targetCondition || ''} onChange={e => updateEff({ targetCondition: e.target.value || undefined })} />
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Range (Point Blank, Long…)" value={eff.rangeBand || ''} onChange={e => updateEff({ rangeBand: e.target.value || undefined })} />
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Mode (semi, full, aim, charge)" value={eff.fireMode || ''} onChange={e => updateEff({ fireMode: e.target.value || undefined })} />
                                <input className="input" list="cf-self-conds" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Self status (opt)" value={eff.selfCondition || ''} onChange={e => updateEff({ selfCondition: e.target.value || undefined })} />
                              </div>
                            </div>
                          )}
                          {eff.type === 'power_bonus' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Focus ±" value={eff.focusMod ?? ''} onChange={e => updateEff({ focusMod: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="PR ±" value={eff.prAdjust ?? ''} onChange={e => updateEff({ prAdjust: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Dmg ±" value={eff.dmgBonus ?? ''} onChange={e => updateEff({ dmgBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Pen ±" value={eff.penBonus ?? ''} onChange={e => updateEff({ penBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.3fr 1.3fr', gap: 4 }}>
                                <input className="input" type="number" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="+DoS" value={eff.dosBonus ?? ''} onChange={e => updateEff({ dosBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" type="number" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Phenom ±" value={eff.phenomenaMod ?? ''} onChange={e => updateEff({ phenomenaMod: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Discipline (Pyromancy…)" value={eff.discipline || ''} onChange={e => updateEff({ discipline: e.target.value || undefined })} />
                                <input className="input" list="cf-target-conds" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Target status (On Fire…)" value={eff.targetCondition || ''} onChange={e => updateEff({ targetCondition: e.target.value || undefined })} />
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Power name filter (opt)" value={eff.powerName || ''} onChange={e => updateEff({ powerName: e.target.value || undefined })} />
                                <input className="input" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Focus (fettered/push)" value={eff.focusMode || ''} onChange={e => updateEff({ focusMode: e.target.value || undefined })} />
                                <input className="input" list="cf-self-conds" style={{ fontSize: '0.7rem', padding: '2px 6px' }} placeholder="Self status (opt)" value={eff.selfCondition || ''} onChange={e => updateEff({ selfCondition: e.target.value || undefined })} />
                              </div>
                            </div>
                          )}
                          {eff.type === 'init_bonus' && (
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px', width: 90 }} placeholder="Init ±" value={eff.value ?? 0} onChange={e => updateEff({ value: parseInt(e.target.value, 10) || 0 })} />
                              <label style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                                <input type="checkbox" checked={Boolean(eff.rollTwoKeepHighest)} onChange={e => updateEff({ rollTwoKeepHighest: e.target.checked })} />
                                Roll 2d10 keep highest
                              </label>
                            </div>
                          )}
                          {eff.type === 'fatigue_bonus' && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                              <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Ignore Fatigue lvls" value={eff.ignoreLevels ?? ''} onChange={e => updateEff({ ignoreLevels: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                              <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Threshold +" value={eff.thresholdBonus ?? ''} onChange={e => updateEff({ thresholdBonus: e.target.value ? parseInt(e.target.value, 10) : undefined })} />
                            </div>
                          )}
                          {eff.type === 'ap_bonus' && (
                            <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.6fr 1.2fr', gap: 4 }}>
                              <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="AP ±" value={eff.value ?? 1} onChange={e => updateEff({ value: parseInt(e.target.value, 10) || 0 })} />
                              <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Locations (blank = All)" value={(eff.locations || []).join(', ')} onChange={e => updateEff({ locations: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                              <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="vs Type (Energy, Flame…)" value={eff.damageType || ''} onChange={e => updateEff({ damageType: e.target.value || undefined })} />
                            </div>
                          )}
                          {eff.type === 'req_bonus' && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 4 }}>
                              <input className="input" type="number" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Req Mod ±" value={eff.value ?? 10} onChange={e => updateEff({ value: parseInt(e.target.value, 10) || 0 })} />
                              <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Category (blank = All)" value={eff.category || ''} onChange={e => updateEff({ category: e.target.value || undefined })} />
                            </div>
                          )}
                          {eff.type === 'reminder' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <input className="input" style={{ fontSize: '0.72rem', padding: '3px 6px' }} placeholder="Reminder text shown on rolls…" value={eff.text || ''} onChange={e => updateEff({ text: e.target.value })} />
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: '0.68rem' }}>
                                {(['test', 'attack', 'power', 'init', 'req', 'damage'] as const).map(trig => {
                                  const active = (eff.triggers || []).includes(trig);
                                  return (
                                    <label key={trig} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                      <input
                                        type="checkbox"
                                        checked={active}
                                        onChange={e => {
                                          const cur = eff.triggers || [];
                                          const next = e.target.checked ? [...cur, trig] : cur.filter(t => t !== trig);
                                          updateEff({ triggers: next.length ? next : ['test'] });
                                        }}
                                      />
                                      {trig}
                                    </label>
                                  );
                                })}
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                                <input className="input" style={{ fontSize: '0.68rem', padding: '2px 6px' }} placeholder="Filter skills (opt: Stealth, Awareness)" value={(eff.skills || []).join(', ')} onChange={e => updateEff({ skills: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                                <input className="input" style={{ fontSize: '0.68rem', padding: '2px 6px' }} placeholder="Filter discipline/scope (opt)" value={eff.discipline || eff.scope || ''} onChange={e => {
                                  const v = e.target.value || undefined;
                                  if ((eff.triggers || []).includes('power')) updateEff({ discipline: v });
                                  else updateEff({ scope: v });
                                }} />
                              </div>
                            </div>
                          )}

                          {eff.type !== 'reminder' && eff.type !== 'fatigue_bonus' && (
                            <input
                              className="input"
                              style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                              placeholder="Optional free-text condition (always reminds instead of blind flat mod — e.g. 'vs Fear', 'in darkness')"
                              value={eff.condition || ''}
                              onChange={e => updateEff({ condition: e.target.value || undefined })}
                            />
                          )}
                        </div>
                      );
                    })}

                    <datalist id="cf-target-conds">
                      {CANONICAL_STATUS_CONDITIONS.map(c => <option key={c} value={c} />)}
                    </datalist>
                    <datalist id="cf-self-conds">
                      {CANONICAL_SELF_CONDITIONS.map(c => <option key={c} value={c} />)}
                    </datalist>

                    {(editingEntry.effects || []).length === 0 && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        No automated rules yet — pick a rule type below and click <strong>+ Add Rule</strong> before saving.
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                      <select
                        className="input"
                        style={{ flex: 1, fontSize: '0.74rem', padding: '3px 6px' }}
                        value={newEffectType}
                        onChange={e => setNewEffectType(e.target.value as CustomFeatureEffectType)}
                      >
                        <option value="skill_bonus">Skill Bonus (±Mod / +DoS / Reroll)</option>
                        <option value="char_bonus">Characteristic Bonus (±Mod / +DoS / Reroll)</option>
                        <option value="attack_bonus">Attack Bonus (Hit / Dmg / Pen / Quality / Status)</option>
                        <option value="power_bonus">Psyker Bonus (Focus / PR / Dmg / Pen / Status)</option>
                        <option value="init_bonus">Initiative Bonus (± / 2d10kh1)</option>
                        <option value="fatigue_bonus">Fatigue (Ignore / Threshold)</option>
                        <option value="ap_bonus">Armour Points (+AP / vs Type)</option>
                        <option value="req_bonus">Requisition Bonus (±Mod)</option>
                        <option value="reminder">Scoped Roll Reminder Note</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn--primary"
                        style={{ fontSize: '0.72rem', padding: '3px 10px' }}
                        onClick={() => {
                          const defaults: Record<CustomFeatureEffectType, CustomFeatureEffect> = {
                            skill_bonus: { type: 'skill_bonus', skills: ['Awareness'], value: 10 },
                            char_bonus: { type: 'char_bonus', chars: ['WP'], value: 10 },
                            attack_bonus: { type: 'attack_bonus', scope: 'all' },
                            power_bonus: { type: 'power_bonus' },
                            init_bonus: { type: 'init_bonus', value: 2 },
                            fatigue_bonus: { type: 'fatigue_bonus', ignoreLevels: 1 },
                            ap_bonus: { type: 'ap_bonus', value: 1 },
                            req_bonus: { type: 'req_bonus', value: 10 },
                            reminder: { type: 'reminder', triggers: ['test'], text: 'Once per session: ...' },
                          };
                          setEditingEntry({
                            ...editingEntry,
                            effects: [...(editingEntry.effects || []), defaults[newEffectType]],
                          });
                        }}
                      >
                        + Add Rule
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)', flexWrap: 'wrap', gap: 6 }}>
            {editingEntry.origIndex !== null && (
              isEditingMandatoryFeature ? (
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', alignSelf: 'center' }}>
                  🔒 Mandatory G-1289 Feature
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--danger"
                    onClick={handleDeleteEntry}
                    disabled={savingEntry}
                    style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                  >Delete</button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleSaveEntry(editingEntry.kind === 'feature' ? 'trait' : 'feature')}
                    disabled={savingEntry || !editingEntry.name.trim()}
                    style={{ fontSize: '0.75rem', padding: '6px 10px' }}
                  >
                    {editingEntry.kind === 'feature' ? '→ Move to Traits' : '→ Move to Features'}
                  </button>
                </>
              )
            )}
            <div style={{ flex: 1 }} />
            <button type="button" className="btn" onClick={() => setEditingEntry(null)} disabled={savingEntry}>Cancel</button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => handleSaveEntry()}
              disabled={savingEntry || (!editingEntry.name.trim() && !(isGmOrAdmin && effectsJsonMode && parseCustomFeatureJson(effectsJsonDraft).featureMeta?.name))}
            >
              {savingEntry ? 'Saving…' : 'Save'}
            </button>
          </div>
        </EditModal>
      )}

      {/* Cybernetics Section */}
      {(() => {
        const cybernetics: Cybernetic[] = character.cybernetics || [];
        return (
          <div style={{ marginBottom: 'var(--space-sm)' }}>
            <div className="skill-category-bar" style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={() => toggleSection('cybernetics')}>
              <div className="skill-category">
                <span className="skill-category__arrow">{expandedSections.cybernetics ? '▼' : '▶'}</span>
                <span>Cybernetics ({cybernetics.length})</span>
              </div>
              <button
                className="btn btn--primary"
                onClick={(e) => { e.stopPropagation(); setEditingCyber({ name: '', description: null, location: null, craftsmanship: 'Common' }); setCyberSearch(''); }}
                id="add-cybernetic-btn"
                style={{ fontSize: '0.72rem', padding: '2px 9px', textTransform: 'none', letterSpacing: 0 }}
              >
                + Add
              </button>
            </div>
            {expandedSections.cybernetics && (
            <div style={{ marginTop: 6 }}>
            {cybernetics.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
                No cybernetic implants.
              </div>
            ) : (
              cybernetics.map(c => {
                const isOpen = expandedCyberIds.has(c.id);
                const craft = c.craftsmanship || 'Common';
                return (
                  <div key={c.id} style={cardStyle(isOpen)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onClick={() => toggleCyber(c.id)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                        {c.location && (
                          <span style={{ opacity: 0.65, flexShrink: 0 }}>{CYBER_LOC_ICON[c.location] || '◈'}</span>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</div>
                          {c.location && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 1 }}>{c.location}</div>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span style={{
                          fontSize: '0.62rem', padding: '1px 6px', borderRadius: 6, fontWeight: 700,
                          background: CYBER_CRAFT_COLOR[craft], color: CYBER_CRAFT_TEXT[craft],
                        }}>{craft}</span>
                        <button
                          className="btn"
                          onClick={e => { e.stopPropagation(); setEditingCyber({ ...c }); setCyberSearch(c.name); }}
                          style={{ fontSize: '0.68rem', padding: '2px 7px' }}
                          id={`edit-cybernetic-${c.id}`}
                        >Edit</button>
                        <span style={{ fontSize: '0.7rem', opacity: 0.5, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                      </div>
                    </div>
                    {isOpen && (
                      <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-color)', fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5, fontStyle: c.description ? 'normal' : 'italic' }}>
                        {c.description || 'No description.'}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            </div>
            )}
          </div>
        );
      })()}

      {/* Cybernetics Modal */}
      {editingCyber && (() => {
        const preview = getPreviewBonuses();
        const CHAR_NAMES: Record<string, string> = { WS: 'Weapon Skill', BS: 'Ballistic Skill', S: 'Strength', T: 'Toughness', AG: 'Agility', INT: 'Intelligence', PER: 'Perception', WP: 'Willpower', FEL: 'Fellowship' };
        const hasPreview = preview && (preview.unnatural || preview.talents?.length || preview.armor?.length);
        return (
          <EditModal
            title={editingCyber.id != null ? 'Edit Cybernetic' : 'Add Cybernetic'}
            onClose={() => { setEditingCyber(null); setCyberSearch(''); }}
          >
            <div className="stat-edit-form" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>

              {/* Autocomplete Name */}
              <label className="stat-edit-form__label">
                Name
                <div style={{ position: 'relative' }}>
                  <input
                    ref={cyberSearchRef}
                    className="input"
                    value={cyberSearch}
                    onChange={e => {
                      setCyberSearch(e.target.value);
                      setEditingCyber(prev => ({ ...prev, name: e.target.value }));
                      setCyberDropdownOpen(true);
                    }}
                    onFocus={() => setCyberDropdownOpen(true)}
                    onBlur={() => setTimeout(() => setCyberDropdownOpen(false), 150)}
                    placeholder="Search cybernetics…"
                    autoFocus
                    id="cybernetic-name-input"
                  />
                  {cyberDropdownOpen && cyberMatches.length > 0 && (
                    <div style={{
                      position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
                      background: 'var(--bg-secondary, #1a1a2e)', border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md, 8px)', maxHeight: 220, overflowY: 'auto',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.4)', marginTop: 2,
                    }}>
                      {cyberMatches.map(tmpl => (
                        <div
                          key={tmpl.name}
                          onMouseDown={() => selectCyberTemplate(tmpl.name)}
                          style={{
                            padding: '8px 12px', cursor: 'pointer', fontSize: '0.85rem',
                            borderBottom: '1px solid var(--border-color)',
                            transition: 'background 0.1s',
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-tertiary, rgba(255,255,255,0.06))')}
                          onMouseLeave={e => (e.currentTarget.style.background = '')}
                        >
                          <div style={{ fontWeight: 600 }}>{tmpl.name}</div>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 1 }}>
                            {tmpl.availability} · {tmpl.reference}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </label>

              {/* Location */}
              <label className="stat-edit-form__label">
                Location
                <select className="input" value={editingCyber.location || ''} onChange={e => setEditingCyber({ ...editingCyber, location: e.target.value || null })} id="cybernetic-location-select">
                  <option value="">— None —</option>
                  {CYBER_LOCATIONS.map(loc => <option key={loc} value={loc}>{loc}</option>)}
                </select>
              </label>

              {/* Craftsmanship */}
              <label className="stat-edit-form__label">
                Craftsmanship
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  {CYBER_CRAFTSMANSHIP.map(q => (
                    <button key={q} type="button"
                      onClick={() => {
                        const tmpl = CYBERNETICS_BY_NAME.get(editingCyber.name || '');
                        const effect = tmpl?.craftsmanship[q!];
                        setEditingCyber(prev => ({
                          ...prev,
                          craftsmanship: q,
                          description: effect?.description || prev?.description || null,
                        }));
                      }}
                      style={{
                        flex: 1, padding: '5px 0', borderRadius: 6, cursor: 'pointer', transition: 'all 0.15s', fontSize: '0.7rem', fontWeight: 700,
                        border: editingCyber.craftsmanship === q ? `2px solid ${CYBER_CRAFT_TEXT[q!]}` : '1px solid var(--border-color)',
                        background: editingCyber.craftsmanship === q ? CYBER_CRAFT_COLOR[q!] : 'var(--bg-card)',
                        color: editingCyber.craftsmanship === q ? CYBER_CRAFT_TEXT[q!] : 'var(--text-secondary)',
                      }}
                    >{q}</button>
                  ))}
                </div>
              </label>

              {/* Bonus Preview */}
              <div style={{
                padding: '8px 12px', borderRadius: 6,
                background: hasPreview ? 'rgba(139,92,246,0.1)' : 'var(--bg-card)',
                border: `1px solid ${hasPreview ? 'rgba(139,92,246,0.3)' : 'var(--border-color)'}`,
                fontSize: '0.78rem',
              }}>
                <div style={{ fontWeight: 700, marginBottom: hasPreview ? 6 : 0, color: hasPreview ? '#a78bfa' : 'var(--text-muted)', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {hasPreview ? '⚡ Bonuses Applied on Save' : 'ℹ No auto-apply bonuses for this selection'}
                </div>
                {hasPreview && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {preview!.unnatural && Object.entries(preview!.unnatural).map(([abbrev, val]) => (
                      <div key={abbrev} style={{ color: 'var(--text-secondary)' }}>
                        • Unnatural {CHAR_NAMES[abbrev] || abbrev} +{val}
                      </div>
                    ))}
                    {preview!.talents?.map(t => (
                      <div key={t} style={{ color: 'var(--text-secondary)' }}>• Talent: {t}</div>
                    ))}
                    {preview!.armor?.map((a, i) => {
                      const loc = a.location === IMPL_LOC ? (editingCyber.location || '[set location]') : a.location;
                      return <div key={i} style={{ color: 'var(--text-secondary)' }}>• +{a.ap} AP → {loc}</div>;
                    })}
                    {editingCyber.id != null && (
                      <div style={{ marginTop: 4, fontSize: '0.68rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        Old bonuses will be reversed before applying new ones.
                      </div>
                    )}
                  </div>
                )}
                {preview?.description && (
                  <div style={{ marginTop: 6, color: 'var(--text-muted)', fontSize: '0.72rem', lineHeight: 1.5, borderTop: hasPreview ? '1px solid rgba(255,255,255,0.06)' : 'none', paddingTop: hasPreview ? 6 : 0 }}>
                    {preview.description}
                  </div>
                )}
              </div>

              {/* Notes */}
              <label className="stat-edit-form__label">
                Notes (optional)
                <textarea className="input" value={editingCyber.description || ''} onChange={e => setEditingCyber({ ...editingCyber, description: e.target.value || null })} placeholder="Custom notes or additional rules…" rows={3} style={{ resize: 'vertical', fontFamily: 'inherit', fontSize: '0.85rem' }} id="cybernetic-description-input" />
              </label>
            </div>

            <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
              {editingCyber.id != null && (
                <button className="btn btn--danger" onClick={handleCyberDelete} disabled={savingCyber} style={{ fontSize: '0.8rem', padding: '6px 10px' }} id="cybernetic-delete-btn">Delete</button>
              )}
              <div style={{ flex: 1 }} />
              <button className="btn" onClick={() => { setEditingCyber(null); setCyberSearch(''); }} disabled={savingCyber}>Cancel</button>
              <button className="btn btn--primary" onClick={applyAndSaveCyber} disabled={savingCyber || !editingCyber.name?.trim()} id="cybernetic-save-btn">
                {savingCyber ? 'Saving…' : 'Save'}
              </button>
            </div>
          </EditModal>
        );
      })()}

      {/* Talents Section */}
      <div style={{ marginBottom: 'var(--space-sm)' }}>
        <div className="skill-category-bar" style={{ cursor: 'pointer' }} onClick={() => toggleSection('talents')}>
          <div className="skill-category">
            <span className="skill-category__arrow">{expandedSections.talents ? '▼' : '▶'}</span>
            <span>Talents ({talents.length})</span>
          </div>
        </div>
        {expandedSections.talents && (
        <div style={{ marginTop: 6 }}>
        {talents.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
            No talents.
          </div>
        ) : (
          Object.entries(talentsByTier).map(([tier, tierTalents]) => {
            if (tierTalents.length === 0) return null;
            const tierNum = Number(tier);
            return (
              <div key={tier} style={{ marginBottom: 'var(--space-md)' }}>
                <div style={{
                  fontSize: '0.72rem', fontWeight: 600,
                  color: 'var(--text-secondary)', marginBottom: 4,
                  textTransform: 'uppercase', letterSpacing: '0.03em'
                }}>
                  {tierLabels[tierNum] || `Tier ${tier}`}
                </div>
                {tierTalents.map((talent, idx) => {
                  const globalIdx = talents.indexOf(talent);
                  const isOpen = expandedTalents.has(globalIdx);
                  return (
                    <div key={globalIdx} style={cardStyle(isOpen)} onClick={() => toggleTalent(globalIdx)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                            {talent.name}
                            {talent.specialisation && ` (${talent.specialisation})`}
                          </span>
                          <span style={{
                            fontSize: '0.62rem', padding: '1px 5px', borderRadius: 6,
                            background: tierColors[tierNum] || 'rgba(255,255,255,0.08)',
                            fontWeight: 600
                          }}>T{tier}</span>
                        </div>
                        <span style={{ fontSize: '0.7rem', opacity: 0.5, transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                      </div>
                      {isOpen && (
                        <div style={{
                          marginTop: 8, paddingTop: 8,
                          borderTop: '1px solid var(--border-color)',
                          fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5
                        }}>
                          {talent.description || talentTemplates.find(t => t.name === talent.name)?.description || <span style={{ fontStyle: 'italic', opacity: 0.6 }}>No description available.</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
        </div>
        )}
      </div>
    </div>
  );
}
