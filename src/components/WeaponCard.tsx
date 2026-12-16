import { Weapon, AttachedMod, LoadedAmmo, InventoryItem, WeaponMagazine } from '../hooks/useCharacter';
import { computeEffectiveMagazine, computeForceWeaponEffectivePR } from '../data/derivedStats';
import {
  ensureInitializedMagazines,
  createMagazine,
  adjustLoadedMagRounds,
  tacticalSwapToMagazine,
  getDefaultMagWeight,
  getActiveAmmoLabel,
  isStackableOrdnanceWeapon,
} from '../data/magazineUtils';

interface Props {
  weapon: Weapon;
  inventory?: InventoryItem[];
  psyRating?: number;
  onClick?: () => void;
  onToggleEquip?: () => void;
  onRollAttack?: () => void;
  onUpdateAmmo?: (newAmmo: number) => void;
  onUpdateMagazines?: (magazines: WeaponMagazine[]) => void;
}

export default function WeaponCard({ weapon, inventory = [], psyRating = 0, onClick, onToggleEquip, onRollAttack, onUpdateAmmo, onUpdateMagazines }: Props) {
  let qualities: string[] = [];
  if (weapon.qualities) {
    try {
      let parsed = JSON.parse(weapon.qualities);
      while (typeof parsed === 'string') {
        try { 
          const next = JSON.parse(parsed); 
          if (next === parsed) break;
          parsed = next;
        } catch { break; }
      }
      if (Array.isArray(parsed)) {
        qualities = parsed;
      } else {
        qualities = [weapon.qualities];
      }
    } catch {
      qualities = [weapon.qualities];
    }
  }

  const isMelee = weapon.category === 'Melee';

  return (
    <div 
      className="glass-card weapon-card" 
      id={`weapon-${weapon.id}`}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default', display: 'flex', flexDirection: 'column' }}
    >
      <div className="weapon-card__header">
        <span className="weapon-card__icon">{isMelee ? '🗡️' : '🔫'}</span>
        <span className="weapon-card__name" style={{ flex: 1 }}>
          {weapon.display_name}
          {weapon.quality && weapon.quality !== 'Common' && (
            <span style={{ marginLeft: '8px', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 'normal' }}>[{weapon.quality}]</span>
          )}
        </span>
        {onRollAttack && (
          <button
            type="button"
            className="btn btn--primary"
            style={{ padding: '2px 8px', fontSize: '0.7rem', marginRight: '6px' }}
            onClick={(e) => { e.stopPropagation(); onRollAttack(); }}
            title={`Roll ${weapon.display_name} attack to Discord`}
          >
            🎲 Attack
          </button>
        )}
        {onToggleEquip && (
          <button 
            className="btn" 
            style={{ padding: '2px 8px', fontSize: '0.7rem', marginRight: '8px' }}
            onClick={(e) => { e.stopPropagation(); onToggleEquip(); }}
          >
            {weapon.is_equipped ? 'Unequip' : 'Equip'}
          </button>
        )}
        <span className="weapon-card__category">{weapon.category}</span>
      </div>

      {weapon.image_url && (
        <div style={{ margin: 'var(--space-sm) 0', borderRadius: 'var(--radius-sm)', overflow: 'hidden', background: 'rgba(0,0,0,0.2)' }}>
          <img 
            src={weapon.image_url} 
            alt={weapon.display_name} 
            style={{ width: '100%', height: 'auto', display: 'block', maxHeight: '150px', objectFit: 'contain' }}
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        </div>
      )}

      <div className="weapon-card__stats">
        {weapon.damage && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">Damage</div>
            <div className="weapon-card__stat-value">{weapon.damage}</div>
          </div>
        )}
        {weapon.type && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">Type</div>
            <div className="weapon-card__stat-value">{weapon.type}</div>
          </div>
        )}
        {weapon.pen !== null && weapon.pen !== undefined && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">Pen</div>
            <div className="weapon-card__stat-value">{weapon.pen}</div>
          </div>
        )}
        {weapon.range && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">Range</div>
            <div className="weapon-card__stat-value">{weapon.range}</div>
          </div>
        )}
        {weapon.rof && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">RoF</div>
            <div className="weapon-card__stat-value">{weapon.rof}</div>
          </div>
        )}
        {weapon.weapon_class && (
          <div className="weapon-card__stat">
            <div className="weapon-card__stat-label">Class</div>
            <div className="weapon-card__stat-value">{weapon.weapon_class}</div>
          </div>
        )}
      </div>

      {qualities.length > 0 && (
        <div className="weapon-card__qualities">
          {qualities.join(', ')}
        </div>
      )}

      {/* Live 2.5E Force Weapon effective PR summary */}
      {(() => {
        const forceInfo = computeForceWeaponEffectivePR(weapon, psyRating);
        if (!forceInfo.isForce || forceInfo.effectivePR <= 0) return null;
        const craftNote = forceInfo.craftAdj !== 0
          ? ` (${forceInfo.basePR}${forceInfo.craftAdj > 0 ? `+${forceInfo.craftAdj}` : forceInfo.craftAdj} ${weapon.quality || 'Common'} matrix)`
          : '';
        return (
          <div style={{
            marginTop: '6px',
            padding: '5px 8px',
            borderRadius: '8px',
            background: 'rgba(139, 92, 246, 0.14)',
            border: '1px solid rgba(139, 92, 246, 0.35)',
            color: '#c4b5fd',
            fontSize: '0.72rem',
            fontWeight: 600,
          }}>
            ⚡ Force Active — Effective PR {forceInfo.effectivePR}{craftNote}: +{forceInfo.effectivePR} Dmg, +{forceInfo.effectivePR} Pen, Energy, +10 WS, loses Primitive
          </div>
        );
      })()}

      {/* Live synced magazine / ammo counter & tactical mag pouch (Ranged) — Stackable Ordnance uses simple Qty counter */}
      {!isMelee && (() => {
        if (isStackableOrdnanceWeapon(weapon)) {
          const qty = Math.max(0, weapon.current_ammo ?? 1);
          const qtyColor = qty === 0 ? '#ef4444' : qty === 1 ? '#f59e0b' : '#4ade80';
          const qtyBg = qty === 0 ? 'rgba(239,68,68,0.12)' : qty === 1 ? 'rgba(245,158,11,0.12)' : 'rgba(74,222,128,0.1)';
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap',
                marginTop: '8px', padding: '6px 8px', borderRadius: '8px',
                background: qtyBg, border: `1px solid ${qtyColor}44`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontWeight: 700, color: qtyColor }}>
                <span>💣 Qty:</span>
                <span>{qty}</span>
                {qty === 0 && <span style={{ fontSize: '0.68rem', letterSpacing: '0.04em' }}>NONE LEFT</span>}
              </div>
              {onUpdateAmmo && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '1px 7px', fontSize: '0.72rem', minWidth: 24 }}
                    disabled={qty <= 0}
                    onClick={() => onUpdateAmmo(Math.max(0, qty - 1))}
                    title="Use 1"
                  >−</button>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '1px 7px', fontSize: '0.72rem', minWidth: 24 }}
                    onClick={() => onUpdateAmmo(qty + 1)}
                    title="Add 1"
                  >+</button>
                </div>
              )}
            </div>
          );
        }

        const effMag = computeEffectiveMagazine(weapon, inventory);
        if (!effMag) return null;

        const mags = Array.isArray(weapon.magazines) ? weapon.magazines : [];
        const hasTrackedMags = mags.length > 0;
        const loadedMag = hasTrackedMags ? (mags.find(m => m.loaded) || mags[0]) : null;
        const displayCap = loadedMag ? loadedMag.capacity : effMag;
        const curAmmo = loadedMag
          ? Math.min(Math.max(0, loadedMag.rounds), displayCap)
          : (weapon.current_ammo !== null && weapon.current_ammo !== undefined
            ? Math.min(Math.max(0, weapon.current_ammo), effMag)
            : effMag);

        const pct = displayCap > 0 ? curAmmo / displayCap : 0;
        const ammoColor = curAmmo === 0 ? '#ef4444' : pct <= 0.25 ? '#f59e0b' : '#4ade80';
        const ammoBg = curAmmo === 0 ? 'rgba(239,68,68,0.12)' : pct <= 0.25 ? 'rgba(245,158,11,0.12)' : 'rgba(74,222,128,0.1)';

        const spareWithRounds = hasTrackedMags
          ? mags.filter(m => m.id !== loadedMag!.id && m.rounds > 0)
          : [];
        const fullestSpare = spareWithRounds.length > 0
          ? [...spareWithRounds].sort((a, b) => b.rounds - a.rounds)[0]
          : null;

        const handleSetRounds = (nextRounds: number) => {
          if (hasTrackedMags && onUpdateMagazines) {
            onUpdateMagazines(adjustLoadedMagRounds(mags, nextRounds));
          } else if (onUpdateAmmo) {
            onUpdateAmmo(nextRounds);
          }
        };

        const handleInitMags = () => {
          if (!onUpdateMagazines) return;
          const initial = ensureInitializedMagazines(weapon, effMag);
          const spare = createMagazine(effMag, getActiveAmmoLabel(weapon), effMag, false, getDefaultMagWeight(weapon));
          onUpdateMagazines([...initial, spare]);
        };

        const handleSwapTo = (targetId?: string) => {
          if (!onUpdateMagazines || !hasTrackedMags) return;
          const res = tacticalSwapToMagazine(mags, targetId);
          if (res.ok) onUpdateMagazines(res.magazines);
        };

        return (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'flex', flexDirection: 'column', gap: '6px',
              marginTop: '8px', padding: '6px 8px', borderRadius: '8px',
              background: ammoBg, border: `1px solid ${ammoColor}44`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontWeight: 700, color: ammoColor }}>
                <span>🔫 {hasTrackedMags ? 'Mag:' : 'Ammo:'}</span>
                <span>{curAmmo} / {displayCap}</span>
                {loadedMag && loadedMag.ammoType && loadedMag.ammoType !== 'Standard' && (
                  <span style={{ fontSize: '0.68rem', color: '#fde68a', fontWeight: 600 }}>· {loadedMag.ammoType}</span>
                )}
                {curAmmo === 0 && <span style={{ fontSize: '0.68rem', letterSpacing: '0.04em' }}>EMPTY</span>}
              </div>
              {(onUpdateAmmo || onUpdateMagazines) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '1px 7px', fontSize: '0.72rem', minWidth: 24 }}
                    disabled={curAmmo <= 0}
                    onClick={() => handleSetRounds(Math.max(0, curAmmo - 1))}
                    title="Spend 1 round"
                  >−</button>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '1px 7px', fontSize: '0.72rem', minWidth: 24 }}
                    disabled={curAmmo >= displayCap}
                    onClick={() => handleSetRounds(Math.min(displayCap, curAmmo + 1))}
                    title="Add 1 round"
                  >+</button>
                  {hasTrackedMags && onUpdateMagazines ? (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '1px 8px', fontSize: '0.7rem' }}
                      disabled={!fullestSpare}
                      onClick={() => handleSwapTo()}
                      title={fullestSpare
                        ? `Tactical Swap: stow current (${curAmmo}/${displayCap}) and load fullest spare (${fullestSpare.rounds}/${fullestSpare.capacity} ${fullestSpare.ammoType})`
                        : 'No loaded spare magazines in pouch (manage in Gear → Ammo & Magazines)'}
                    >🔄 Swap Mag</button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '1px 8px', fontSize: '0.7rem' }}
                        disabled={curAmmo >= effMag}
                        onClick={() => onUpdateAmmo?.(effMag)}
                        title={`Reload to full (${effMag})`}
                      >🔄 Reload</button>
                      {onUpdateMagazines && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '1px 7px', fontSize: '0.68rem', color: 'var(--text-secondary)' }}
                          onClick={handleInitMags}
                          title="Enable tactical magazine/clip pouch tracking (starts with current mag + 1 spare)"
                        >+ Mags</button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {hasTrackedMags && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                {mags.map((m, idx) => {
                  const isLoaded = m.id === loadedMag?.id;
                  const isFull = m.rounds >= m.capacity;
                  const isEmpty = m.rounds <= 0;
                  const pillColor = isLoaded
                    ? '#4ade80'
                    : isEmpty
                      ? '#f87171'
                      : isFull
                        ? '#86efac'
                        : '#fbbf24';
                  const pillBg = isLoaded
                    ? 'rgba(74, 222, 128, 0.2)'
                    : isEmpty
                      ? 'rgba(239, 68, 68, 0.12)'
                      : isFull
                        ? 'rgba(34, 197, 94, 0.1)'
                        : 'rgba(245, 158, 11, 0.14)';
                  const typeTag = m.ammoType && m.ammoType !== 'Standard' ? ` ${m.ammoType}` : '';
                  return (
                    <button
                      key={m.id || idx}
                      type="button"
                      disabled={isLoaded || !onUpdateMagazines}
                      onClick={() => handleSwapTo(m.id)}
                      title={isLoaded
                        ? `Currently loaded (${m.rounds}/${m.capacity} ${m.ammoType})`
                        : `Click to swap in this mag (${m.rounds}/${m.capacity} ${m.ammoType}) — stows current (${curAmmo}/${displayCap})`}
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: isLoaded ? 700 : 600,
                        padding: '2px 7px',
                        borderRadius: '10px',
                        border: `1px solid ${pillColor}${isLoaded ? 'aa' : '55'}`,
                        background: pillBg,
                        color: pillColor,
                        cursor: isLoaded || !onUpdateMagazines ? 'default' : 'pointer',
                        lineHeight: 1.3,
                      }}
                    >
                      {isLoaded ? '● ' : ''}{m.rounds}/{m.capacity}{typeTag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Attached mods & Variant Pattern features */}
      {weapon.mods && weapon.mods.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
          {weapon.mods.map((m: AttachedMod, i: number) => {
            const linked = m.inventoryItemId !== undefined ? inventory.find(inv => inv.id === m.inventoryItemId) : undefined;
            const q = m.quality || linked?.quality;
            const isPosPattern = /^pattern\s*\(\+\):/i.test(m.name || '') || q === 'Positive';
            const isNegPattern = /^pattern\s*\(-\):/i.test(m.name || '') || q === 'Negative';
            const craftTag = !isPosPattern && !isNegPattern && q && q !== 'Common' ? ` [${q}]` : '';
            const bg = isPosPattern
              ? 'rgba(74, 222, 128, 0.12)'
              : isNegPattern
                ? 'rgba(248, 113, 113, 0.12)'
                : 'rgba(251, 191, 36, 0.12)';
            const color = isPosPattern ? '#4ade80' : isNegPattern ? '#f87171' : '#fbbf24';
            const border = isPosPattern
              ? '1px solid rgba(74, 222, 128, 0.35)'
              : isNegPattern
                ? '1px solid rgba(248, 113, 113, 0.35)'
                : '1px solid rgba(251, 191, 36, 0.25)';
            const icon = isPosPattern ? '➕' : isNegPattern ? '➖' : '🔧';
            const displayLabel = (isPosPattern || isNegPattern)
              ? m.name.replace(/^pattern\s*\([+-]\):\s*/i, '')
              : `${m.name}${craftTag}`;
            return (
              <span
                key={i}
                title={m.effect || m.name}
                style={{
                  fontSize: '0.65rem', padding: '2px 7px', borderRadius: 20,
                  background: bg, color, border, fontWeight: 600,
                }}
              >
                {icon} {displayLabel}
              </span>
            );
          })}
        </div>
      )}

      {/* Loaded ammo (ranged only) */}
      {weapon.category === 'Ranged' && weapon.ammo && weapon.ammo.length > 0 && (() => {
        const active = weapon.ammo.find((a: LoadedAmmo) => a.active);
        const others = weapon.ammo.filter((a: LoadedAmmo) => !a.active);
        const fmtAmmo = (a: LoadedAmmo) => {
          const linked = inventory.find(inv => inv.id === a.inventoryItemId);
          const q = a.quality || linked?.quality;
          return `${a.name}${q && q !== 'Common' ? ` [${q}]` : ''}`;
        };
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
            {active && (
              <span style={{
                fontSize: '0.65rem', padding: '2px 8px', borderRadius: 20,
                background: 'rgba(16,185,129,0.15)', color: '#10b981',
                border: '1px solid rgba(16,185,129,0.3)', fontWeight: 700,
              }}>⚡ {fmtAmmo(active)}</span>
            )}
            {others.map((a: LoadedAmmo, i: number) => (
              <span key={i} style={{
                fontSize: '0.65rem', padding: '2px 7px', borderRadius: 20,
                background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)',
                border: '1px solid var(--border-color)',
              }}>{fmtAmmo(a)}</span>
            ))}
          </div>
        );
      })()}
    </div>
  );
}
