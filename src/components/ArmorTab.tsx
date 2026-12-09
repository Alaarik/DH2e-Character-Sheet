import { useState, useEffect, useMemo } from 'react';
import { CharacterFull, Armor } from '../hooks/useCharacter';
import { computeTraitArmorBonus, computeArmorSlotEffects } from '../data/derivedStats';
import { computeCustomFeatureArmorBonus } from '../data/customFeatures';

interface Props {
  character: CharacterFull;
  update: (updates: Record<string, unknown>) => Promise<void>;
}

interface ArmorTemplate {
  name: string;
  location: string;
  ap: number;
  maxAg?: number | null;
}

const LOCATIONS = ['Head', 'Left Arm', 'Body', 'Right Arm', 'Left Leg', 'Right Leg'] as const;
type Location = typeof LOCATIONS[number];

export default function ArmorTab({ character, update }: Props) {
  const [templates, setTemplates] = useState<ArmorTemplate[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);

  useEffect(() => {
    fetch('/api/armor/templates', { credentials: 'include' })
      .then(res => res.json())
      .then(data => setTemplates(Array.isArray(data) ? data : []))
      .catch(err => console.error('Failed to load armor templates', err))
      .finally(() => setTemplatesLoaded(true));
  }, []);

  // Calculate Toughness Bonus + innate Trait AP (Machine (X) / Natural Armour (X))
  const tStat = character.characteristics.find(c => c.abbrev === 'T');
  const tb = tStat ? Math.floor(tStat.total / 10) + tStat.unnatural : 0;
  const traitArmor = useMemo(
    () => computeTraitArmorBonus(character.traits, character.talents),
    [character.traits, character.talents]
  );

  const equipped = useMemo(() => {
    const map = new Map<Location, Armor>();
    if (character.armor) {
      character.armor.forEach(a => {
        if (a.location && a.location !== 'Unequipped') {
          map.set(a.location as Location, a);
        }
      });
    }
    return map;
  }, [character.armor]);

  const findArmorTemplate = (armorName: string): ArmorTemplate | undefined => {
    const clean = armorName
      .replace(/\s*\((?:(?:head|body|arms|legs|left arm|right arm|left leg|right leg|l\.arm|r\.arm|l\.leg|r\.leg)(?:\s*\/\s*)?)+\)\s*$/i, '')
      .trim()
      .toLowerCase();
    return templates.find(t => t.name.toLowerCase() === armorName.toLowerCase())
      || templates.find(t => t.name.toLowerCase() === clean);
  };

  const parseLocationsFromStr = (locStr: string): Location[] => {
    const s = locStr.toLowerCase();
    if (s.includes('all')) return [...LOCATIONS];
    const res: Location[] = [];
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

  const getCoveredLocations = (armorName: string): Location[] => {
    const locSuffixMatch = armorName.match(/\(([^)]+)\)\s*$/);
    const locSuffixRaw = locSuffixMatch ? locSuffixMatch[1].toLowerCase() : '';
    const hasLocationSuffix = Boolean(
      locSuffixRaw && /(?:head|body|arms|legs|l\.arm|r\.arm|l\.leg|r\.leg|left arm|right arm|left leg|right leg)/.test(locSuffixRaw)
    );
    if (hasLocationSuffix) {
      return parseLocationsFromStr(locSuffixRaw);
    }
    const tmpl = findArmorTemplate(armorName);
    return tmpl ? parseLocationsFromStr(tmpl.location || '') : [];
  };

  // Surface any Armor items sitting in inventory_items (e.g. legacy requisitions or custom Armor items)
  // so they are immediately selectable on the Armor tab and cleanly promoted to character_armor on equip.
  const inventoryArmorItems = useMemo(() => {
    return (character.inventory || []).filter(i => (i.category || '').trim().toLowerCase() === 'armor');
  }, [character.inventory]);

  const resolveInventoryArmorStats = (invItem: NonNullable<CharacterFull['inventory']>[number]) => {
    const tmpl = findArmorTemplate(invItem.name);
    const quality = invItem.quality || 'Common';
    const qLower = quality.toLowerCase();
    let ap = tmpl?.ap ?? 0;
    const mods: Armor['mods'] = [];
    if (qLower === 'poor') {
      mods.push({ name: 'Poor Quality: Max Agility reduced by 10', quality: 'Poor' });
    } else if (qLower === 'good') {
      mods.push({ name: 'Good Quality: Weight reduced by half', quality: 'Good' });
    } else if (qLower === 'best') {
      ap += 1;
      mods.push({ name: 'Best Quality: Weight halved', quality: 'Best' });
    }
    return { tmpl, ap, quality, mods };
  };

  const handleSelectArmor = async (loc: Location, armorIdStr: string) => {
    let newArmorList = character.armor ? [...character.armor] : [];
    let newInventoryList: CharacterFull['inventory'] | undefined = undefined;
    
    // First, unequip whatever is currently in this slot
    const existingIndex = newArmorList.findIndex(a => a.location === loc);
    if (existingIndex >= 0) {
      newArmorList[existingIndex] = { ...newArmorList[existingIndex], location: 'Unequipped' };
    }

    if (armorIdStr !== '') {
      let targetIndex = -1;

      if (armorIdStr.startsWith('inv:')) {
        if (!templatesLoaded) return;
        const invId = parseInt(armorIdStr.slice(4), 10);
        const invItem = (character.inventory || []).find(i => i.id === invId);
        if (invItem) {
          const { ap, quality, mods } = resolveInventoryArmorStats(invItem);
          const promoted: Armor = {
            id: Date.now(),
            name: invItem.name,
            ap,
            location: 'Unequipped',
            quality,
            mods,
            req_mod: invItem.req_mod ?? null,
          };
          newArmorList.push(promoted);
          targetIndex = newArmorList.length - 1;

          // Remove 1 copy from inventory_items so it isn't duplicated for weight/listing
          newInventoryList = (character.inventory || [])
            .map(i => (i.id === invId ? { ...i, quantity: (i.quantity || 1) - 1 } : i))
            .filter(i => (i.quantity || 0) > 0);
        }
      } else {
        const targetId = parseInt(armorIdStr, 10);
        targetIndex = newArmorList.findIndex(a => a.id === targetId);
      }

      if (targetIndex >= 0) {
        const selectedArmor = newArmorList[targetIndex];
        let applyToAll = false;
        let coveredLocations: Location[] = [loc];

        const candidateLocations = getCoveredLocations(selectedArmor.name);

        if (candidateLocations.length > 1) {
          applyToAll = window.confirm(`Would you like to deploy this armor to all its covered locations (${candidateLocations.join(', ')})?`);
          if (applyToAll) {
            coveredLocations = candidateLocations;
          }
        }

        if (applyToAll) {
          // Unassign any existing armor in the covered locations
          newArmorList = newArmorList.map(a => 
            (a.location && coveredLocations.includes(a.location as Location) && a.id !== selectedArmor.id)
              ? { ...a, location: 'Unequipped' } 
              : a
          );
          
          // Assign the selected armor to the primary location
          newArmorList[targetIndex] = { ...selectedArmor, location: coveredLocations[0] };

          // Clone it for the remaining locations (preserving inherent craftsmanship & Variant Pattern mods)
          const inherentMods = (selectedArmor.mods || []).filter(m => m.inventoryItemId === undefined);
          for (let i = 1; i < coveredLocations.length; i++) {
            newArmorList.push({
              id: Date.now() + i, // Temp ID
              name: selectedArmor.name,
              ap: selectedArmor.ap,
              location: coveredLocations[i],
              quality: selectedArmor.quality,
              mods: inherentMods.map(m => ({ ...m })),
              req_mod: selectedArmor.req_mod ?? null
            });
          }
        } else {
          newArmorList[targetIndex] = { ...selectedArmor, location: loc };
        }
      }
    }

    try {
      const payload: Record<string, unknown> = { armor: newArmorList };
      if (newInventoryList !== undefined) {
        payload.inventory = newInventoryList;
      }
      await update(payload);
    } catch (err) {
      console.error('Failed to save armor', err);
    }
  };

  const handleRemoveArmorMod = async (armorId: number, modIndex: number) => {
    let newArmorList = character.armor ? [...character.armor] : [];
    const idx = newArmorList.findIndex(a => a.id === armorId);
    if (idx >= 0) {
      newArmorList[idx].mods = newArmorList[idx].mods?.filter((_, i) => i !== modIndex) || [];
      await update({ armor: newArmorList });
    }
  };

  const handleAddArmorMod = async (armorId: number, itemId: number) => {
    const item = character.inventory?.find(i => i.id === itemId);
    if (!item) return;

    // Resolve quality-specific effect based on the ARMOR MOD's own quality (not the armor piece's quality!)
    const modQualityRaw = item.quality || 'Common';
    const modQuality = modQualityRaw.toLowerCase() as 'poor' | 'common' | 'good' | 'best';
    const effect = item.effects?.[modQuality] || item.effects?.common || item.description || undefined;

    let newArmorList = character.armor ? [...character.armor] : [];
    
    // Remove from other armors
    newArmorList = newArmorList.map(a => {
      if (a.id === armorId) return a;
      return {
        ...a,
        mods: (a.mods || []).filter(m => m.inventoryItemId !== itemId)
      };
    });

    const idx = newArmorList.findIndex(a => a.id === armorId);
    if (idx >= 0) {
      newArmorList[idx].mods = [...(newArmorList[idx].mods || []), { inventoryItemId: item.id, name: item.name, quality: modQualityRaw, effect }];
      await update({ armor: newArmorList });
    }
  };

  const hasArmourMonger = useMemo(
    () => (character.talents || []).some(t => /armou?r[\s-]*monger/i.test(t.name)),
    [character.talents]
  );
  const armourMongerActive = hasArmourMonger && Boolean(character.armour_monger_maintained);

  const renderSlot = (loc: Location, areaName: string) => {
    const eq = equipped.get(loc);
    const tmpl = eq ? findArmorTemplate(eq.name) : undefined;
    const slotEffects = computeArmorSlotEffects(eq, tmpl?.maxAg ?? null, character.inventory || [], armourMongerActive);
    const customFeatAp = computeCustomFeatureArmorBonus(character.traits, loc);
    const apValue = (eq?.ap || 0) + slotEffects.modFlatAp + customFeatAp.flatAp + tb + traitArmor.bonusAp;
    const allSlotBadges = [...slotEffects.conditionalBadges, ...customFeatAp.badges];
    
    const canFitSlot = (armorName: string): boolean => {
      const covered = getCoveredLocations(armorName);
      // If armor has known covered locations, only show it for matching slots (e.g. Flak Vest -> Body only).
      // Unknown/custom homebrew armor with no template/location suffix remains selectable anywhere.
      return covered.length === 0 || covered.includes(loc);
    };

    // Available armors: currently equipped in THIS exact slot, or unequipped AND covers this location
    const available = character.armor
      ? character.armor.filter(a => a.location === loc || ((!a.location || a.location === 'Unequipped') && canFitSlot(a.name)))
      : [];
    const slotInventoryArmorItems = inventoryArmorItems.filter(inv => canFitSlot(inv.name));

    return (
      <div className="armor-slot glass-card" style={{ gridArea: areaName, display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', textAlign: 'center' }}>
        <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{loc}</div>
        <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--theme-color, var(--color-accent))' }}>
          {apValue} <span style={{fontSize: '0.8rem', fontWeight: 'normal', color: 'var(--text-secondary)'}}>AP</span>
        </div>
        {(slotEffects.modFlatAp > 0 || customFeatAp.flatAp !== 0 || slotEffects.effectiveMaxAg !== null) && (
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '-4px' }}>
            {slotEffects.modFlatAp > 0 && <span>Mod +{slotEffects.modFlatAp} AP</span>}
            {slotEffects.modFlatAp > 0 && customFeatAp.flatAp !== 0 && <span> · </span>}
            {customFeatAp.flatAp !== 0 && <span>Feature {customFeatAp.flatAp > 0 ? `+${customFeatAp.flatAp}` : customFeatAp.flatAp} AP</span>}
            {(slotEffects.modFlatAp > 0 || customFeatAp.flatAp !== 0) && slotEffects.effectiveMaxAg !== null && <span> · </span>}
            {slotEffects.effectiveMaxAg !== null && <span>Max Ag {slotEffects.effectiveMaxAg}</span>}
          </div>
        )}
        {allSlotBadges.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', justifyContent: 'center' }}>
            {allSlotBadges.map((badge, idx) => (
              <span key={idx} style={{ fontSize: '0.6rem', padding: '2px 6px', borderRadius: 10, background: 'rgba(99,102,241,0.16)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)' }}>
                {badge}
              </span>
            ))}
          </div>
        )}
        <select 
          className="input" 
          style={{ padding: '6px', fontSize: '0.8rem', width: '100%' }}
          value={eq?.id?.toString() || ''} 
          onChange={e => handleSelectArmor(loc, e.target.value)}
        >
          <option value="">None</option>
          {available.map(a => (
            <option key={a.id} value={a.id}>{a.quality && a.quality !== 'Common' ? `[${a.quality}] ` : ''}{a.name} (+{a.ap})</option>
          ))}
          {slotInventoryArmorItems.map(inv => {
            const { ap, quality } = resolveInventoryArmorStats(inv);
            return (
              <option key={`inv-${inv.id}`} value={`inv:${inv.id}`} disabled={!templatesLoaded}>
                {quality && quality !== 'Common' ? `[${quality}] ` : ''}{inv.name} {templatesLoaded ? `(+${ap})` : '(loading...)'} [Inventory]
              </option>
            );
          })}
        </select>
        
        {eq && (
          <div style={{ marginTop: '2px', borderTop: '1px solid var(--border-color)', paddingTop: '4px' }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Armor Mods</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {eq.mods?.map((m, i) => {
                const linkedInv = m.inventoryItemId !== undefined
                  ? character.inventory?.find(inv => inv.id === m.inventoryItemId)
                  : undefined;
                const mq = m.quality || linkedInv?.quality;
                const isPosPattern = /^pattern\s*\(\+\):/i.test(m.name || '') || mq === 'Positive';
                const isNegPattern = /^pattern\s*\(-\):/i.test(m.name || '') || mq === 'Negative';
                const isWeightNote = /^effective weight:/i.test(m.name || '');
                const bg = isPosPattern
                  ? 'rgba(74, 222, 128, 0.12)'
                  : isNegPattern
                    ? 'rgba(248, 113, 113, 0.12)'
                    : isWeightNote
                      ? 'rgba(255, 255, 255, 0.05)'
                      : 'rgba(251, 191, 36, 0.12)';
                const color = isPosPattern ? '#4ade80' : isNegPattern ? '#f87171' : isWeightNote ? 'var(--text-secondary)' : '#fbbf24';
                const border = isPosPattern
                  ? '1px solid rgba(74, 222, 128, 0.35)'
                  : isNegPattern
                    ? '1px solid rgba(248, 113, 113, 0.35)'
                    : isWeightNote
                      ? '1px solid var(--border-color)'
                      : '1px solid rgba(251, 191, 36, 0.25)';
                const label = (isPosPattern || isNegPattern)
                  ? `${isPosPattern ? '➕ ' : '➖ '}${m.name.replace(/^pattern\s*\([+-]\):\s*/i, '')}`
                  : `${m.name}${!isWeightNote && mq && mq !== 'Common' ? ` [${mq}]` : ''}`;
                return (
                <div key={i} title={m.effect || m.name} style={{ fontSize: '0.65rem', background: bg, color, padding: '4px 6px', borderRadius: 8, border, textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <strong>{label}</strong>
                    <button type="button" onClick={() => handleRemoveArmorMod(eq.id, i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', padding: '0 2px', fontSize: '0.8rem', lineHeight: 1 }}>×</button>
                  </div>
                  {m.effect && (
                    <div style={{ marginTop: '2px', color: 'var(--text-secondary)', fontSize: '0.6rem', lineHeight: 1.3 }}>
                      {m.effect.length > 120 ? m.effect.slice(0, 120) + '…' : m.effect}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
            <select className="input" style={{ fontSize: '0.7rem', padding: '4px 2px', marginTop: '4px', width: '100%' }} value="" onChange={e => handleAddArmorMod(eq.id, Number(e.target.value))}>
              <option value="">+ Add Mod...</option>
              {character.inventory?.filter(i => i.category === 'Armor Mod').map(i => {
                const attachedArmor = character.armor?.find(a => a.id !== eq.id && a.mods?.some(m => m.inventoryItemId === i.id));
                const attachedText = attachedArmor ? ` (${attachedArmor.name})` : '';
                return <option key={i.id} value={i.id}>{i.name}{i.quality && i.quality !== 'Common' ? ` [${i.quality}]` : ''}{attachedText}</option>;
              })}
            </select>
          </div>
        )}
      </div>
    );
  };

  const agStat = character.characteristics.find(c => c.abbrev === 'AG');
  const currentAg = agStat?.total || 0;
  const overallMaxAg = useMemo(() => {
    let minMaxAg: number | null = null;
    for (const loc of LOCATIONS) {
      const eq = equipped.get(loc);
      if (!eq) continue;
      const tmpl = findArmorTemplate(eq.name);
      const eff = computeArmorSlotEffects(eq, tmpl?.maxAg ?? null, character.inventory || [], armourMongerActive).effectiveMaxAg;
      if (eff !== null) {
        minMaxAg = minMaxAg === null ? eff : Math.min(minMaxAg, eff);
      }
    }
    return minMaxAg;
  }, [equipped, templates, character.inventory, armourMongerActive]);

  return (
    <div className="armor-tab">
      <div style={{ marginBottom: 'var(--space-md)', textAlign: 'center', color: 'var(--text-secondary)', padding: 'var(--space-sm)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', alignItems: 'center' }}>
        <span>Toughness Bonus (TB): <strong style={{color: 'var(--text-primary)', fontSize: '1.2rem'}}>{tb}</strong></span>
        {traitArmor.bonusAp > 0 && (
          <span style={{ fontSize: '0.85rem', color: 'var(--theme-color, var(--color-accent))', fontWeight: 600 }}>
            + {traitArmor.sourceLabel} (+{traitArmor.bonusAp} AP all locations)
          </span>
        )}
        {overallMaxAg !== null && (
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: currentAg > overallMaxAg ? 'var(--color-red, #f87171)' : 'var(--text-secondary)' }}>
            Max Agility: <strong>{overallMaxAg}</strong>
            {currentAg > overallMaxAg && ` (capped from ${currentAg})`}
          </span>
        )}
        {hasArmourMonger && (
          <button
            type="button"
            onClick={() => update({ armour_monger_maintained: armourMongerActive ? 0 : 1 })}
            style={{
              padding: '4px 10px',
              fontSize: '0.75rem',
              borderRadius: 8,
              cursor: 'pointer',
              border: '1px solid var(--border-color)',
              background: armourMongerActive ? 'rgba(99,102,241,0.22)' : 'transparent',
              color: armourMongerActive ? '#a5b4fc' : 'var(--text-secondary)',
              fontWeight: 600,
            }}
            title="2.5E Armour-Monger: Downtime maintenance treats worn armour & mods as +1 Craftsmanship tier (max Best)"
          >
            🛠️ Armour-Monger: {armourMongerActive ? 'Maintained (ON)' : 'OFF'}
          </button>
        )}
      </div>
      {inventoryArmorItems.length > 0 && (
        <div style={{
          marginBottom: 'var(--space-sm)',
          padding: '6px 12px',
          borderRadius: 'var(--radius-sm)',
          background: 'rgba(99, 102, 241, 0.12)',
          border: '1px solid rgba(99, 102, 241, 0.3)',
          color: '#c7d2fe',
          fontSize: '0.78rem',
          textAlign: 'center',
        }}>
          🛡️ Armour in Inventory ready to equip: <strong>{inventoryArmorItems.map(i => i.name).join(', ')}</strong> — select it from any location dropdown below.
        </div>
      )}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)', 
        gridTemplateRows: 'auto auto auto',
        gap: 'var(--space-sm)',
        gridTemplateAreas: `
          ". head ."
          "larm body rarm"
          "lleg . rleg"
        `
      }}>
        {renderSlot('Head', 'head')}
        {renderSlot('Left Arm', 'larm')}
        {renderSlot('Body', 'body')}
        {renderSlot('Right Arm', 'rarm')}
        {renderSlot('Left Leg', 'lleg')}
        {renderSlot('Right Leg', 'rleg')}
      </div>
    </div>
  );
}
