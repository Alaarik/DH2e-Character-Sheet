import { useState, useEffect } from 'react';
import EditModal from './EditModal';
import ChannelSearchSelect from './ChannelSearchSelect';

export interface PendingRoll {
  characterId: number;
  characterName: string;
  type: 'characteristic' | 'skill' | 'attack' | 'power' | 'init';
  displayLabel: string;
  targetNumber: number;
  // Exact key the bot's /test, /attack, /power, or /init command expects
  skillKey?: string;
  weaponName?: string;
  weaponCategory?: 'Melee' | 'Ranged';
  weaponClass?: string;
  weaponRof?: string;
  isSpray?: boolean;
  damageFormula?: string;
  loadedAmmoOptions?: { label: string; value: string; active: boolean }[];
  activatableMods?: { label: string; value: string }[];
  // /power defaults from sheet
  powerName?: string;
  defaultFocus?: 'fettered' | 'unfettered' | 'push';
  defaultPush?: number;
  maxPush?: number;
  // /init defaults from sheet
  initFormula?: string;
  initCharAbbrev?: string;
  initNotes?: string[];
  hasCombatFormation?: boolean;
  initFormulaWithFormation?: string;
  initCharAbbrevWithFormation?: string;
  initBonusWithFormation?: number;
  initNotesWithFormation?: string[];
}

interface DiscordChannel {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
}

interface ActiveCombatTarget {
  id: string;
  name: string;
  isNpc: boolean;
  isAlly: boolean;
  hidden?: boolean;
  group?: string;
  conditions: string[];
}

interface ActiveCombatInfo {
  channelId: string;
  channelName: string;
  guildId: string;
  guildName: string;
  title: string;
  round: number;
  combatStarted: boolean;
  gmUserId: string;
  gmUsername: string;
  combatantCount: number;
  combatants?: ActiveCombatTarget[];
}

interface BotCommandSummary {
  title?: string;
  description?: string;
  fields?: { name: string; value: string }[];
}

interface RollResponse {
  ok: boolean;
  channelId: string;
  channelName: string;
  command: 'test' | 'attack' | 'power' | 'init';
  summary?: BotCommandSummary | null;
}

interface Props {
  roll: PendingRoll;
  onClose: () => void;
  onRollSuccess?: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

const QUICK_MODS = [-30, -20, -10, 0, 10, 20, 30];
const INIT_QUICK_MODS = [-2, -1, 0, 1, 2, 3, 4, 5];

const RANGE_OPTIONS = [
  { label: 'Standard (+0)', value: '' },
  { label: 'Point Blank (+30)', value: '30' },
  { label: 'Short Range (+10)', value: '10' },
  { label: 'Long Range (-10)', value: '-10' },
  { label: 'Extreme Range (-30)', value: '-30' },
];

const SPRAY_RANGE_OPTIONS = [
  { label: 'All Cone Targets (PB/Short –10 Ag · Standard +10 Ag)', value: '' },
  { label: 'Point Blank / Short Range (Target tests –10 Agility)', value: '10' },
  { label: 'Standard Range (Target tests +10 Agility)', value: '0' },
];

const RANGED_ACTIONS = ['Aim', 'Full Aim', 'Standard', 'Semi-Auto', 'Full Auto', 'Called Shot'];
const SPRAY_ACTIONS = ['Braced'];
const MELEE_ACTIONS = ['Aim', 'Full Aim', 'Standard', 'All Out', 'Charge', 'Called Shot', 'Swift Attack', 'Lightning Attack'];

export default function SendRollModal({ roll, onClose, onRollSuccess, toast }: Props) {
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [combats, setCombats] = useState<ActiveCombatInfo[]>([]);
  const [defaultChannelId, setDefaultChannelId] = useState<string | null>(null);
  const [botOnline, setBotOnline] = useState<boolean>(true);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(true);

  // Empty string = use server default channel. Non-empty = one-time override for this roll only.
  const [overrideChannelId, setOverrideChannelId] = useState<string>('');
  const [modifier, setModifier] = useState<number>(0);
  const [initBonusOverride, setInitBonusOverride] = useState<string>('');
  const [combatFormation, setCombatFormation] = useState<boolean>(false);
  const [range, setRange] = useState<string>('');
  const [selectedActions, setSelectedActions] = useState<string[]>([]);
  const [selectedMods, setSelectedMods] = useState<string[]>([]);
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const defaultActiveAmmo = roll.loadedAmmoOptions?.find(a => a.active)?.value || 'Standard';
  const [selectedAmmo, setSelectedAmmo] = useState<string>(defaultActiveAmmo);
  const [focus, setFocus] = useState<'fettered' | 'unfettered' | 'push'>(roll.defaultFocus || 'unfettered');
  const [pushAmount, setPushAmount] = useState<number>(roll.defaultPush || 1);
  const [powerCalledShot, setPowerCalledShot] = useState<boolean>(false);
  const [loa, setLoa] = useState<boolean>(false);
  const [customLabel, setCustomLabel] = useState<string>('');
  const [rolling, setRolling] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RollResponse | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [chRes, combatRes] = await Promise.all([
          fetch('/api/rolls/channels', { credentials: 'include' }),
          fetch('/api/rolls/combats', { credentials: 'include' }),
        ]);
        if (!chRes.ok) throw new Error('Failed to load channels');
        const data = await chRes.json();
        if (!active) return;
        setChannels(Array.isArray(data.channels) ? data.channels : []);
        setDefaultChannelId(data.defaultChannelId || null);
        setBotOnline(Boolean(data.botOnline));

        if (combatRes?.ok) {
          const cData = await combatRes.json();
          if (!active) return;
          const activeList: ActiveCombatInfo[] = Array.isArray(cData.combats) ? cData.combats : [];
          setCombats(activeList);
          // Auto-select the active combat thread/channel if the character is already participating (for ALL roll types including /test Dodge/Parry, /attack, /power, /init)
          const charLower = (roll.characterName || '').trim().toLowerCase();
          const joinedCombat = activeList.find(c =>
            (c.combatants || []).some(t => !t.isNpc && t.name.trim().toLowerCase() === charLower)
          );
          if (joinedCombat) {
            setOverrideChannelId(joinedCombat.channelId);
          } else if (roll.type === 'init' && activeList.length > 0) {
            setOverrideChannelId(activeList[0].channelId);
          }
        }
      } catch {
        if (!active) return;
        setBotOnline(false);
      } finally {
        if (active) setLoadingChannels(false);
      }
    })();
    return () => { active = false; };
  }, [roll.type]);

  const defaultChannelObj = channels.find(c => c.id === defaultChannelId) || null;
  const effectiveChannelId = overrideChannelId || defaultChannelId || '';
  useEffect(() => { setSelectedTargets([]); }, [effectiveChannelId]);
  const multipleGuilds = new Set(channels.map(c => c.guildId)).size > 1;
  const isSprayAttack = roll.type === 'attack' && Boolean(roll.isSpray);
  const sprayActionList = (() => {
    const list: string[] = [];
    const rofParts = (roll.weaponRof || '').split('/').map(s => s.trim());
    if (rofParts[1] && /^\d+$/.test(rofParts[1]) && parseInt(rofParts[1], 10) > 0) list.push('Semi-Auto');
    if (rofParts[2] && /^\d+$/.test(rofParts[2]) && parseInt(rofParts[2], 10) > 0) list.push('Full Auto');
    if ((roll.weaponClass || '').toLowerCase() === 'heavy') list.push(...SPRAY_ACTIONS);
    return list;
  })();
  const actionList = roll.weaponCategory === 'Melee'
    ? MELEE_ACTIONS
    : isSprayAttack
      ? sprayActionList
      : RANGED_ACTIONS;

  const formatChannelLabel = (ch: DiscordChannel) =>
    multipleGuilds ? `#${ch.name} (${ch.guildName})` : `#${ch.name}`;

  const toggleAction = (act: string) => {
    setSelectedActions(prev =>
      prev.includes(act) ? prev.filter(a => a !== act) : [...prev, act]
    );
  };

  const handleSend = async () => {
    if (!effectiveChannelId) {
      setError('Select a Discord channel first (no default channel is configured yet).');
      return;
    }
    setRolling(true);
    setError(null);
    try {
      const res = await fetch('/api/rolls', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          characterId: roll.characterId,
          // Only pass channelId if the player chose a one-time override; otherwise server uses default
          channelId: overrideChannelId || undefined,
          type: roll.type,
          skill: roll.skillKey,
          weapon: roll.weaponName,
          power: roll.powerName,
          focus: roll.type === 'power' ? focus : undefined,
          push: roll.type === 'power' && focus === 'push' ? pushAmount : undefined,
          range: roll.type === 'attack' && roll.weaponCategory === 'Ranged' && range ? range : undefined,
          action:
            roll.type === 'attack' && selectedActions.length > 0
              ? selectedActions.join(', ')
              : roll.type === 'power' && powerCalledShot
                ? 'called_shot'
                : undefined,
          mod: roll.type === 'attack' && selectedMods.length > 0 ? selectedMods.join(', ') : undefined,
          ammo: roll.type === 'attack' && roll.weaponCategory === 'Ranged' && selectedAmmo ? selectedAmmo : undefined,
          target: (roll.type === 'attack' || roll.type === 'power') && selectedTargets.length > 0 ? selectedTargets.join(', ') : undefined,
          bonus: roll.type === 'init' && initBonusOverride.trim() !== '' ? parseInt(initBonusOverride, 10) : undefined,
          combatFormation: roll.type === 'init' ? combatFormation : undefined,
          label: roll.type !== 'attack' && roll.type !== 'power' && customLabel.trim() ? customLabel.trim() : undefined,
          modifier,
          loa: roll.type === 'init' ? false : loa,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Bot rejected the command');
        return;
      }
      setResult(data as RollResponse);
      onRollSuccess?.();
      toast?.success(`Sent /${data.command} to ${data.channelName?.startsWith('⚔️') || data.channelName?.startsWith('🧵') ? data.channelName : `#${data.channelName}`}`);
    } catch {
      setError('Network error reaching server.');
    } finally {
      setRolling(false);
    }
  };

  const activeInitFormula = (() => {
    const baseFormula = combatFormation && roll.initFormulaWithFormation
      ? roll.initFormulaWithFormation
      : (roll.initFormula || `1d10 + ${roll.targetNumber}`);
    if (initBonusOverride.trim() !== '') {
      const diePart = baseFormula.split('+')[0]?.trim() || '1d10';
      const ov = parseInt(initBonusOverride, 10);
      if (!Number.isNaN(ov)) {
        return `${diePart} + ${ov}`;
      }
    }
    return baseFormula;
  })();
  const activeInitChar = combatFormation && roll.initCharAbbrevWithFormation
    ? roll.initCharAbbrevWithFormation
    : (roll.initCharAbbrev || 'AG');
  const activeInitNotes = combatFormation && roll.initNotesWithFormation
    ? roll.initNotesWithFormation
    : (roll.initNotes || []);
  const selectedCombat = combats.find(c => c.channelId === effectiveChannelId) || null;

  return (
    <EditModal
      title={
        roll.type === 'init'
          ? `⚡ /init — Initiative`
          : roll.type === 'attack'
            ? `⚔️ /attack — ${roll.weaponName}`
            : roll.type === 'power'
              ? `☸ /power — ${roll.powerName || roll.displayLabel}`
              : `🎲 /test — ${roll.displayLabel}`
      }
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {/* Command Preview */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: 'var(--space-sm) var(--space-md)',
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
        }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {roll.characterName} · Bot {roll.type === 'init' ? '/init' : roll.type === 'attack' ? '/attack' : roll.type === 'power' ? '/power' : '/test'}
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', fontWeight: 600, marginTop: 2 }}>
              {roll.type === 'init'
                ? `${activeInitFormula}${modifier !== 0 ? ` ${modifier > 0 ? `+ ${modifier}` : `- ${Math.abs(modifier)}`}` : ''} (${initBonusOverride.trim() !== '' ? 'Override' : `${activeInitChar}B`})`
                : roll.type === 'attack' ? roll.weaponName : roll.type === 'power' ? roll.powerName : roll.displayLabel}
            </div>
            {roll.type === 'init' && activeInitNotes.length > 0 && (
              <div style={{ fontSize: '0.72rem', color: 'var(--theme-color)', marginTop: 2 }}>
                {activeInitNotes.join(' · ')}
              </div>
            )}
            {roll.type === 'attack' && isSprayAttack && (
              <div style={{ fontSize: '0.72rem', color: '#fb923c', marginTop: 2 }}>
                🔥 Spray auto-hits cone (no BS test) — Bot rolls Jam Check &amp; Damage only
              </div>
            )}
            {roll.type === 'attack' && !isSprayAttack && roll.damageFormula && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Bot handles qualities, mods, ammo, fatigue &amp; Fate Point buttons
              </div>
            )}
            {roll.type === 'power' && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Bot handles PR scaling, Psychic Phenomena/Perils, damage &amp; Fate Point buttons
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {roll.type === 'init'
                ? (initBonusOverride.trim() !== '' ? 'Override' : 'Init Bonus')
                : isSprayAttack
                  ? 'Spray'
                  : 'Base'}
            </div>
            <div style={{ fontSize: isSprayAttack ? '1.05rem' : '1.35rem', fontWeight: 800, color: isSprayAttack ? '#fb923c' : 'var(--theme-color)', lineHeight: 1.1 }}>
              {roll.type === 'init'
                ? (initBonusOverride.trim() !== ''
                    ? initBonusOverride
                    : (combatFormation && roll.initBonusWithFormation !== undefined ? roll.initBonusWithFormation : roll.targetNumber))
                : isSprayAttack
                  ? 'No BS Roll'
                  : roll.targetNumber}
            </div>
          </div>
        </div>

        {/* Confirmation banner after bot posts to Discord */}
        {result && (
          <div style={{
            padding: 'var(--space-sm) var(--space-md)',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(74, 222, 128, 0.1)',
            border: '1px solid rgba(74, 222, 128, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-success, #4ade80)' }}>
              ✓ Bot rolled in #{result.channelName}
            </div>
            {result.summary?.title && (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                {result.summary.title}
              </div>
            )}
            {result.summary?.description && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'pre-line' }}>
                {result.summary.description.replace(/\*\*/g, '')}
              </div>
            )}
          </div>
        )}

        {/* Power-only controls: Focus Level, Push Amount, Called Shot */}
        {roll.type === 'power' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="power-focus-select" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Focus Level
                </label>
                <select
                  id="power-focus-select"
                  className="input"
                  value={focus}
                  onChange={e => setFocus(e.target.value as 'fettered' | 'unfettered' | 'push')}
                >
                  <option value="fettered">Fettered (PR/2, No Phenomena)</option>
                  <option value="unfettered">Unfettered (PR, Phenomena on Doubles)</option>
                  <option value="push">Push (PR + Bonus, Phenomena)</option>
                </select>
              </div>
              {focus === 'push' && (
                <div style={{ width: 95 }}>
                  <label htmlFor="power-push-select" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
                    Push
                  </label>
                  <select
                    id="power-push-select"
                    className="input"
                    value={pushAmount}
                    onChange={e => setPushAmount(parseInt(e.target.value, 10) || 1)}
                  >
                    {Array.from({ length: roll.maxPush || 3 }, (_, i) => i + 1).map(n => (
                      <option key={n} value={n}>+{n}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={powerCalledShot}
                onChange={e => setPowerCalledShot(e.target.checked)}
              />
              Called Shot (-20)
            </label>
          </div>
        )}

        {/* Attack & Power: Multi-Target Combat Picker (supports Blast, Spray, AoE & single targets!) */}
        {(roll.type === 'attack' || roll.type === 'power') && selectedCombat && (selectedCombat.combatants?.length ?? 0) > 0 && (() => {
          const allTargets = selectedCombat.combatants || [];
          const enemyIds = allTargets.filter(t => t.isNpc && !t.isAlly).map(t => t.id);
          const toggleTarget = (id: string) => {
            setSelectedTargets(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
          };
          return (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.75rem', color: '#f87171', fontWeight: 600 }}>
                  🎯 Combat Target(s) — {selectedCombat.title} (R{selectedCombat.round})
                  {selectedTargets.length > 0 && (
                    <span style={{ marginLeft: 6, color: 'var(--text-primary)' }}>· {selectedTargets.length} selected</span>
                  )}
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {enemyIds.length >= 2 && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                      onClick={() => setSelectedTargets(enemyIds)}
                      title="Select all visible enemy NPCs (Blast / Spray / AoE)"
                    >
                      💥 All Enemies ({enemyIds.length})
                    </button>
                  )}
                  {selectedTargets.length > 0 && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '1px 7px', fontSize: '0.68rem' }}
                      onClick={() => setSelectedTargets([])}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {allTargets.map(t => {
                  const isPicked = selectedTargets.includes(t.id);
                  const tag = !t.isNpc ? 'PC' : t.isAlly ? 'Ally' : (t.hidden ? 'Hidden' : 'NPC');
                  const conds = t.conditions?.length ? ` · ${t.conditions.join(', ')}` : '';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTarget(t.id)}
                      style={{
                        padding: '4px 9px',
                        fontSize: '0.72rem',
                        borderRadius: '14px',
                        cursor: 'pointer',
                        fontWeight: isPicked ? 700 : 500,
                        border: isPicked ? '1px solid #f87171' : '1px solid var(--border-color)',
                        background: isPicked ? 'rgba(239, 68, 68, 0.22)' : 'rgba(255, 255, 255, 0.04)',
                        color: isPicked ? '#fecaca' : 'var(--text-primary)',
                        transition: 'background 0.12s, border-color 0.12s',
                      }}
                    >
                      {isPicked ? '✓ ' : ''}{t.hidden ? '🕵️ ' : ''}{t.name}
                      <span style={{ opacity: 0.72, fontSize: '0.66rem', marginLeft: 4 }}>
                        ({tag}){t.group ? ` [${t.group}]` : ''}{conds}
                      </span>
                    </button>
                  );
                })}
              </div>
              {selectedTargets.length === 0 && (
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Click one or more targets above (or leave blank to pick in Discord after rolling).
                </div>
              )}
            </div>
          );
        })()}

        {/* Attack-only controls: Range & Combat Actions */}
        {roll.type === 'attack' && roll.weaponCategory === 'Ranged' && (
          <div>
            <label htmlFor="attack-range-select" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
              {isSprayAttack ? 'Target Distance in Cone' : 'Range'}
            </label>
            <select
              id="attack-range-select"
              className="input"
              value={range}
              onChange={e => setRange(e.target.value)}
            >
              {(isSprayAttack ? SPRAY_RANGE_OPTIONS : RANGE_OPTIONS).map(r => (
                <option key={r.label} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
        )}

        {roll.type === 'attack' && actionList.length > 0 && (
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 600 }}>
              Combat Actions
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {actionList.map(act => {
                const active = selectedActions.includes(act);
                return (
                  <button
                    key={act}
                    type="button"
                    className={`btn ${active ? 'btn--primary' : ''}`}
                    style={{ padding: '4px 9px', fontSize: '0.74rem' }}
                    onClick={() => toggleAction(act)}
                  >
                    {act}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Loaded Special Ammo selector (if weapon has loaded ammo) */}
        {roll.type === 'attack' && roll.weaponCategory === 'Ranged' && roll.loadedAmmoOptions && roll.loadedAmmoOptions.length > 0 && (
          <div>
            <label htmlFor="attack-ammo-select" style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600, display: 'block', marginBottom: 4 }}>
              ⚡ Ammo Type
            </label>
            <select
              id="attack-ammo-select"
              className="input"
              value={selectedAmmo}
              onChange={e => setSelectedAmmo(e.target.value)}
            >
              <option value="Standard">Standard Ammo</option>
              {roll.loadedAmmoOptions.map(a => (
                <option key={a.value} value={a.value}>{a.label}{a.active ? ' (Loaded)' : ''}</option>
              ))}
            </select>
          </div>
        )}

        {/* Activatable Weapon Mod toggles (e.g. Red-Dot Laser, Tox Dispenser, Tripod/Bipod, Motion Predictor) */}
        {roll.type === 'attack' && roll.activatableMods && roll.activatableMods.length > 0 && (
          <div>
            <div style={{ fontSize: '0.75rem', color: '#fbbf24', marginBottom: 6, fontWeight: 600 }}>
              🔧 Activate Weapon Mods
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {roll.activatableMods.map(m => {
                const active = selectedMods.includes(m.value);
                return (
                  <button
                    key={m.value}
                    type="button"
                    className={`btn ${active ? 'btn--primary' : ''}`}
                    style={{ padding: '4px 9px', fontSize: '0.74rem' }}
                    onClick={() => setSelectedMods(prev => prev.includes(m.value) ? prev.filter(x => x !== m.value) : [...prev, m.value])}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Initiative-only controls: Active Combat Scanner, Combat Formation & Bonus Override */}
        {roll.type === 'init' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 600 }}>
                ⚔️ Active Combats on Server
              </div>
              {loadingChannels ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Scanning channels for active combats…</div>
              ) : combats.length === 0 ? (
                <div style={{
                  fontSize: '0.76rem', color: 'var(--text-muted)', padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
                }}>
                  No active combat encounters found. Your roll will post to the selected channel below.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {combats.map(c => {
                    const isSelected = effectiveChannelId === c.channelId;
                    return (
                      <button
                        key={c.channelId}
                        type="button"
                        onClick={() => setOverrideChannelId(c.channelId)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-md)',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          background: isSelected ? 'rgba(74, 222, 128, 0.12)' : 'var(--bg-secondary)',
                          border: isSelected ? '1px solid var(--theme-color, #4ade80)' : '1px solid var(--border-color)',
                          color: 'var(--text-primary)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            {isSelected ? '✓ ' : ''}⚔️ {c.title}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                            #{c.channelName}{multipleGuilds ? ` (${c.guildName})` : ''} · GM: <strong>{c.gmUsername}</strong>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                          <div>{c.combatStarted ? `Round ${c.round}` : 'Rolling Init'}</div>
                          <div>{c.combatantCount} combatant{c.combatantCount === 1 ? '' : 's'}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <label style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '8px 10px', borderRadius: 'var(--radius-sm)',
              background: combatFormation ? 'rgba(74, 222, 128, 0.1)' : 'var(--bg-secondary)',
              border: combatFormation ? '1px solid var(--theme-color, #4ade80)' : '1px solid var(--border-color)',
              fontSize: '0.8rem', color: 'var(--text-primary)', cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                checked={combatFormation}
                onChange={e => setCombatFormation(e.target.checked)}
              />
              <div>
                <div style={{ fontWeight: 600 }}>Combat Formation</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  {roll.hasCombatFormation
                    ? 'You have Combat Formation: +1 Init and use INT Bonus if higher.'
                    : 'Opt in to an ally’s Combat Formation (+1 Init).'}
                </div>
              </div>
            </label>

            <div>
              <label htmlFor="init-bonus-override" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
                Override Bonus (optional)
              </label>
              <input
                id="init-bonus-override"
                type="number"
                className="input"
                value={initBonusOverride}
                onChange={e => setInitBonusOverride(e.target.value)}
                placeholder={`Leave blank to use sheet ${activeInitChar}B`}
              />
            </div>
          </div>
        )}

        {/* Modifier Controls (hidden for Spray attacks — no BS test to modify) */}
        {!isSprayAttack && (
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 600 }}>
              {roll.type === 'init' ? 'Initiative Modifier' : 'Misc Modifier'}
            </div>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '8px' }}>
              {(roll.type === 'init' ? INIT_QUICK_MODS : QUICK_MODS).map(m => (
                <button
                  key={m}
                  type="button"
                  className={`btn ${modifier === m ? 'btn--primary' : ''}`}
                  style={{ padding: '4px 8px', fontSize: '0.75rem', flex: '1 1 auto' }}
                  onClick={() => setModifier(m)}
                >
                  {m > 0 ? `+${m}` : m === 0 ? '+0' : m}
                </button>
              ))}
            </div>
            <input
              type="number"
              className="input"
              value={modifier}
              onChange={e => setModifier(parseInt(e.target.value, 10) || 0)}
              placeholder={roll.type === 'init' ? 'Custom initiative modifier (e.g. +2 or -1)' : 'Custom modifier (e.g. -15 or +20)'}
              aria-label="Custom modifier"
            />
          </div>
        )}

        {/* Law of Averages + Optional Label */}
        {roll.type !== 'init' && !isSprayAttack && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={loa}
                onChange={e => setLoa(e.target.checked)}
              />
              Law of Averages (forces roll to 50)
            </label>
          </div>
        )}

        {roll.type !== 'attack' && roll.type !== 'power' && (
          <div>
            <label htmlFor="roll-label-input" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
              Label Override (optional)
            </label>
            <input
              id="roll-label-input"
              className="input"
              value={customLabel}
              onChange={e => setCustomLabel(e.target.value)}
              placeholder="Leave blank for standard bot label"
              maxLength={140}
            />
          </div>
        )}

        {/* Discord Channel Selector (Default + One-Time Override) */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <label htmlFor="roll-channel-select" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              Discord Channel
            </label>
            {overrideChannelId && (
              <span style={{
                fontSize: '0.66rem',
                color: 'var(--color-warning, #fbbf24)',
                fontWeight: 700,
              }}>
                ONE-TIME OVERRIDE
              </span>
            )}
          </div>

          {loadingChannels ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
              Loading Discord channels...
            </div>
          ) : !botOnline ? (
            <div style={{
              fontSize: '0.8rem',
              color: 'var(--color-danger, #ff6b6b)',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255, 107, 107, 0.1)',
              border: '1px solid rgba(255, 107, 107, 0.35)',
            }}>
              Discord bot is currently offline or unreachable.
            </div>
          ) : (
            <>
              <ChannelSearchSelect
                id="roll-channel-select"
                channels={channels}
                value={overrideChannelId}
                onChange={setOverrideChannelId}
                defaultChannelId={defaultChannelId}
                defaultLabelSuffix="Default"
                overrideSuffix="(One-time override)"
                allowEmptyOption={!defaultChannelId}
                emptyLabel="— Select a Discord channel —"
                placeholder="Search Discord channels…"
              />
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>
                {overrideChannelId
                  ? 'Sending only this roll to the selected channel. The default channel will not be changed.'
                  : defaultChannelId
                    ? 'Using the server default roll channel. Pick another channel above for a one-time override.'
                    : 'No default channel is set yet. An Admin can set one under Manage Roles.'}
              </div>
            </>
          )}
        </div>

        {error && (
          <div style={{
            fontSize: '0.8rem',
            color: 'var(--color-danger, #ff6b6b)',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(255, 107, 107, 0.1)',
            border: '1px solid rgba(255, 107, 107, 0.35)',
          }}>
            {error}
          </div>
        )}

        <div className="modal-sheet__actions">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn--primary"
            style={{ flex: 1 }}
            disabled={rolling || !botOnline || !effectiveChannelId}
            onClick={handleSend}
          >
            {rolling
              ? 'Sending to Bot...'
              : roll.type === 'init' && selectedCombat
                ? (result ? `🎲 Re-Roll Init → ${selectedCombat.title}` : `🎲 Roll Init → ${selectedCombat.title}`)
                : (result ? '🎲 Roll Again in Discord' : '🎲 Send Roll to Bot')}
          </button>
        </div>
      </div>
    </EditModal>
  );
}
