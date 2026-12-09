import React, { useState, useEffect, useMemo } from 'react';
import { CharacterFull } from '../hooks/useCharacter';
import PowerCard from './PowerCard';
import EditModal from './EditModal';
import { getKnownTechniqueTrees } from '../data/advancementEngine';
import { computePsykerEquippedGear, computeForceWeaponEffectivePR } from '../data/derivedStats';
import { computeCustomFeaturePowerBonus } from '../data/customFeatures';

interface Props {
  character: CharacterFull;
  update: (updates: Record<string, unknown>) => Promise<void>;
  onManifestPower?: (opts: { powerName: string; tn: number; defaultFocus: 'fettered' | 'unfettered' | 'push'; defaultPush: number; maxPush: number }) => void;
}

export interface PowerTemplate {
  name: string;
  discipline: string;
  technique: string;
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

export default function PowersTab({ character, update, onManifestPower }: Props) {
  const [templates, setTemplates] = useState<PowerTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  useEffect(() => {
    fetch('/api/powers/templates', { credentials: 'include' })
      .then(res => res.json())
      .then(data => {
        setTemplates(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to load power templates', err);
        setLoading(false);
      });
  }, []);



  const handleSaveField = async () => {
    if (!editingField) return;
    const isNum = ['psy_rating', 'psy_focus'].includes(editingField);
    const val = isNum ? parseInt(editValue) || 0 : editValue;
    try {
      await update({ [editingField]: val });
    } catch (e) {
      console.error(e);
    }
    setEditingField(null);
  };

  const handleFocusChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await update({ current_focus: e.target.value as 'Fettered' | 'Unfettered' | 'Push' });
  };

  const handlePushChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await update({ current_push_amount: parseInt(e.target.value) || 1 });
  };



  const handleDeletePower = async (id: number) => {
    if (!window.confirm('Are you sure you want to forget this power?')) return;
    const newPowers = character.powers.filter(p => p.id !== id);
    await update({ powers: newPowers });
  };

  const basePR = character.psy_rating || 0;
  const equippedGearFocus = useMemo(
    () => computePsykerEquippedGear(character.inventory || [], character.weapons || [], basePR),
    [character.inventory, character.weapons, basePR]
  );
  let effectivePR = basePR;
  if (character.current_focus === 'Fettered') {
    effectivePR = Math.ceil(basePR / 2);
  } else if (character.current_focus === 'Push') {
    effectivePR = basePR + (character.current_push_amount || 0);
  }
  if (basePR > 0) {
    effectivePR += equippedGearFocus.psychicHoodPrBonus;
  }

  const psykerType = character.psyker_type || 'Bound';
  const maxPush = psykerType === 'Bound' ? 3 : (psykerType === 'Daemonic' ? 4 : 5);

  const mainDisc = character.main_discipline || 'None';
  const knownTrees = getKnownTechniqueTrees(character, templates);
  const customPowerFocus = useMemo(
    () => computeCustomFeaturePowerBonus(character.traits || []),
    [character.traits]
  );
  const manualFocus = character.psy_focus || 0;
  const combinedAutoFocus = equippedGearFocus.totalEquippedFocusBonus + customPowerFocus.focusMod;
  const combinedFocusBreakdown = [...equippedGearFocus.breakdown, ...customPowerFocus.breakdown];
  const totalFocusBonus = combinedAutoFocus + manualFocus;
  const equippedForceWeapon = useMemo(
    () => (character.weapons || []).find(w => w.is_equipped && computeForceWeaponEffectivePR(w, basePR).isForce),
    [character.weapons, basePR]
  );
  const hasExoticForce = useMemo(
    () => (character.talents || []).some(t => {
      const s = (t.specialisation ? `${t.name} (${t.specialisation})` : t.name).toLowerCase();
      return (s.includes('exotic weapon training') && s.includes('force')) || s.includes('weapon training (force)');
    }),
    [character.talents]
  );

  
  return (
    <div className="powers-tab">
      <div className="glass-card" style={{ marginBottom: 'var(--space-md)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 'var(--space-sm)', textAlign: 'center' }}>
          
          <div style={{ cursor: 'default' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Psy Rating</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--color-purple)' }}>{basePR}</div>
          </div>

          <div style={{ cursor: 'default' }} title={knownTrees.length > 0 ? `Known Techniques: ${knownTrees.join(', ')} (Root & Minor don't count)` : 'Allowed Psychic Technique Trees = Psy Rating (Root & Minor don\'t count)'}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Techniques</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: knownTrees.length < basePR ? 'var(--color-success, #22c55e)' : 'var(--text-primary)' }}>
              {knownTrees.length} / {basePR}
            </div>
          </div>

          <div onClick={() => { setEditingField('psyker_type'); setEditValue(psykerType); }} style={{ cursor: 'pointer' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Type</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>{psykerType}</div>
          </div>

          <div onClick={() => { setEditingField('main_discipline'); setEditValue(mainDisc); }} style={{ cursor: 'pointer' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Discipline</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--color-primary)' }}>{mainDisc}</div>
          </div>

          <div
            onClick={() => { setEditingField('psy_focus'); setEditValue(String(manualFocus)); }}
            style={{ cursor: 'pointer' }}
            title={
              combinedFocusBreakdown.length > 0
                ? `Auto Bonuses: ${combinedFocusBreakdown.map(b => `${b.label} (${b.value >= 0 ? '+' : ''}${b.value})`).join(', ')}${manualFocus !== 0 ? ` · Manual Misc: ${manualFocus >= 0 ? '+' : ''}${manualFocus}` : ''}\nClick to edit Manual Misc Focus bonus.`
                : 'Click to edit Manual Misc Focus bonus. Equip a Psy Focus in Inventory (or Force Staff Conduit) to auto-apply +3/+5/+7/+10; Psychic Hood adds +1/+2 Effective PR.'
            }
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Focus Bonus</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: totalFocusBonus > 0 ? 'var(--theme-color, var(--color-primary))' : undefined }}>
              {totalFocusBonus >= 0 ? `+${totalFocusBonus}` : totalFocusBonus}
            </div>
            {combinedFocusBreakdown.length > 0 && (
              <div style={{ fontSize: '0.65rem', color: '#c4b5fd', marginTop: 2, lineHeight: 1.25 }}>
                {combinedFocusBreakdown.map(b => `${b.label} ${b.value >= 0 ? '+' : ''}${b.value}`).join(' · ')}
                {manualFocus !== 0 ? ` · Misc ${manualFocus >= 0 ? '+' : ''}${manualFocus}` : ''}
              </div>
            )}
          </div>

        </div>

        {equippedGearFocus.totalEquippedFocusBonus > 0 && manualFocus > 0 && (
          <div style={{
            marginTop: 'var(--space-xs)',
            padding: '6px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#fcd34d',
            fontSize: '0.72rem',
            textAlign: 'center',
          }}>
            ⚠️ Equipped gear (+{equippedGearFocus.totalEquippedFocusBonus}) and manual Misc Focus (+{manualFocus}) are both active (+{totalFocusBonus} total). Click <strong>Focus Bonus</strong> above to set Misc Focus to 0 if your equipped gear replaces it.
          </div>
        )}

        {equippedForceWeapon && hasExoticForce && (
          <div style={{
            marginTop: 'var(--space-xs)',
            padding: '5px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(139, 92, 246, 0.14)',
            border: '1px solid rgba(139, 92, 246, 0.35)',
            color: '#c4b5fd',
            fontSize: '0.72rem',
            textAlign: 'center',
          }}>
            ⚡ <strong>Exotic Weapon Training (Force)</strong> + <strong>{equippedForceWeapon.display_name || equippedForceWeapon.name}</strong>: Unfettered never triggers Phenomena · Push only triggers Phenomena on doubles.
          </div>
        )}

        <hr style={{ margin: 'var(--space-sm) 0', borderTop: '1px solid rgba(255,255,255,0.1)' }} />

        <div style={{ display: 'flex', gap: 'var(--space-md)', alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Focus Level</label>
            <select className="input" value={character.current_focus || 'Unfettered'} onChange={handleFocusChange}>
              <option value="Fettered">Fettered (PR/2)</option>
              <option value="Unfettered">Unfettered (PR)</option>
              <option value="Push">Push (PR + Bonus)</option>
            </select>
          </div>
          
          {character.current_focus === 'Push' && (
            <div style={{ width: '100px' }}>
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Push Amt</label>
              <select className="input" value={character.current_push_amount || 1} onChange={handlePushChange}>
                {Array.from({ length: maxPush }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>+{n}</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ textAlign: 'center', minWidth: '80px', background: 'rgba(0,0,0,0.2)', padding: 'var(--space-xs)', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Effective PR</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: 'var(--color-primary)' }}>{effectivePR}</div>
            {equippedGearFocus.psychicHoodPrBonus > 0 && (
              <div style={{ fontSize: '0.62rem', color: '#c4b5fd', marginTop: 1 }}>
                +{equippedGearFocus.psychicHoodPrBonus} Hood · Nullify {equippedGearFocus.psychicHoodNullifyRange}m
                {equippedGearFocus.psychicHoodPhenomenaMod > 0 ? ` · +${equippedGearFocus.psychicHoodPhenomenaMod} Phenom` : ''}
              </div>
            )}
          </div>
        </div>

      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 'var(--space-xl)' }}>Loading powers...</div>
      ) : character.powers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">☸</div>
          <p className="empty-state__text">No powers known.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
          {character.powers.map(p => {
             const tmpl = templates.find(t => t.name.toLowerCase() === p.name.toLowerCase());
             const focusLower = (character.current_focus || 'Unfettered').toLowerCase() as 'fettered' | 'unfettered' | 'push';
             return (
               <PowerCard
                 key={p.id}
                 power={p}
                 template={tmpl}
                 effectivePR={Math.max(basePR > 0 ? 1 : 0, effectivePR + customPowerFocus.prAdjust)}
                 equippedFocusBonus={combinedAutoFocus}
                 character={character}
                 onDelete={() => handleDeletePower(p.id)}
                 onManifest={onManifestPower ? (tn) => onManifestPower({
                   powerName: tmpl?.name || p.name,
                   tn,
                   defaultFocus: focusLower,
                   defaultPush: character.current_push_amount || 1,
                   maxPush,
                 }) : undefined}
               />
             );
          })}
        </div>
      )}

      {editingField && (
        <EditModal title={editingField === 'psy_focus' ? 'Edit Manual Misc Focus Bonus' : `Edit ${editingField.replace(/_/g, ' ')}`} onClose={() => setEditingField(null)}>
          {editingField === 'psyker_type' ? (
            <select className="input" value={editValue} onChange={e => setEditValue(e.target.value)} autoFocus>
              <option value="Bound">Bound</option>
              <option value="Unbound">Unbound</option>
              <option value="Daemonic">Daemonic</option>
            </select>
          ) : editingField === 'main_discipline' ? (
            <select className="input" value={editValue} onChange={e => setEditValue(e.target.value)} autoFocus>
              <option value="None">None</option>
              <option value="Biomancy">Biomancy</option>
              <option value="Daemonology">Daemonology</option>
              <option value="Divination">Divination</option>
              <option value="Pyromancy">Pyromancy</option>
              <option value="Telekinesis">Telekinesis</option>
              <option value="Telepathy">Telepathy</option>
            </select>
          ) : (
            <input className="input" type="number" value={editValue} onChange={e => setEditValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSaveField()} autoFocus />
          )}
          <div className="modal-sheet__actions" style={{ marginTop: 'var(--space-md)' }}>
            <button className="btn" onClick={() => setEditingField(null)}>Cancel</button>
            <button className="btn btn--primary" onClick={handleSaveField}>Save</button>
          </div>
        </EditModal>
      )}
    </div>
  );
}
