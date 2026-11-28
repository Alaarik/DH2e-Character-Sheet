import { useState, useEffect } from 'react';
import EditModal from './EditModal';

export interface PendingRoll {
  characterId: number;
  characterName: string;
  type: 'characteristic' | 'skill' | 'attack';
  label: string;
  targetNumber: number;
  unnatural?: number;
  weaponName?: string;
  weaponCategory?: 'Melee' | 'Ranged';
  damageFormula?: string;
  strengthBonus?: number;
  pen?: number | null;
  damageType?: string | null;
  qualities?: string[];
}

interface DiscordChannel {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
}

interface RollResult {
  channelId: string;
  channelName: string;
  roll: number;
  target: number;
  success: boolean;
  dos: number;
  dof: number;
  hitLocation: string | null;
  damageTotal: number | null;
  damageDetail: string | null;
}

interface Props {
  roll: PendingRoll;
  onClose: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

const QUICK_MODS = [-30, -20, -10, 0, 10, 20, 30];

export default function SendRollModal({ roll, onClose, toast }: Props) {
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [defaultChannelId, setDefaultChannelId] = useState<string | null>(null);
  const [botOnline, setBotOnline] = useState<boolean>(true);
  const [loadingChannels, setLoadingChannels] = useState<boolean>(true);

  // Empty string = use server default channel. Non-empty = one-time override for this roll only.
  const [overrideChannelId, setOverrideChannelId] = useState<string>('');
  const [modifier, setModifier] = useState<number>(0);
  const [notes, setNotes] = useState<string>('');
  const [rolling, setRolling] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RollResult | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/rolls/channels', { credentials: 'include' });
        if (!res.ok) throw new Error('Failed to load channels');
        const data = await res.json();
        if (!active) return;
        setChannels(Array.isArray(data.channels) ? data.channels : []);
        setDefaultChannelId(data.defaultChannelId || null);
        setBotOnline(Boolean(data.botOnline));
      } catch {
        if (!active) return;
        setBotOnline(false);
      } finally {
        if (active) setLoadingChannels(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const defaultChannelObj = channels.find(c => c.id === defaultChannelId) || null;
  const effectiveChannelId = overrideChannelId || defaultChannelId || '';
  const effectiveTarget = roll.targetNumber + modifier;
  const multipleGuilds = new Set(channels.map(c => c.guildId)).size > 1;

  const formatChannelLabel = (ch: DiscordChannel) =>
    multipleGuilds ? `#${ch.name} (${ch.guildName})` : `#${ch.name}`;

  const handleRoll = async () => {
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
          label: roll.label,
          targetNumber: roll.targetNumber,
          modifier,
          unnatural: roll.unnatural || 0,
          weaponName: roll.weaponName,
          weaponCategory: roll.weaponCategory,
          damageFormula: roll.damageFormula,
          strengthBonus: roll.strengthBonus,
          pen: roll.pen,
          damageType: roll.damageType,
          qualities: roll.qualities,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send roll to Discord');
        return;
      }
      setResult(data as RollResult);
      toast?.success(`Sent ${roll.label} roll to #${data.channelName}`);
    } catch {
      setError('Network error reaching server.');
    } finally {
      setRolling(false);
    }
  };

  return (
    <EditModal
      title={roll.type === 'attack' ? `⚔️ Attack — ${roll.weaponName || roll.label}` : `🎲 Roll — ${roll.label}`}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {/* Target Summary */}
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
              {roll.characterName} · {roll.label}
            </div>
            {roll.type === 'attack' && roll.damageFormula && (
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                Dmg: <strong>{roll.damageFormula}</strong>
                {roll.weaponCategory === 'Melee' && roll.strengthBonus ? ` + ${roll.strengthBonus} (SB)` : ''}
                {roll.damageType ? ` ${roll.damageType}` : ''}
                {roll.pen !== null && roll.pen !== undefined ? ` · Pen ${roll.pen}` : ''}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Target</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--theme-color)', lineHeight: 1.1 }}>
              {effectiveTarget}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
              {roll.targetNumber} {modifier >= 0 ? `+ ${modifier}` : `- ${Math.abs(modifier)}`}
            </div>
          </div>
        </div>

        {/* Result Card (shown after rolling) */}
        {result && (
          <div style={{
            padding: 'var(--space-md)',
            borderRadius: 'var(--radius-md)',
            background: result.success ? 'rgba(74, 222, 128, 0.1)' : 'rgba(255, 107, 107, 0.1)',
            border: `1px solid ${result.success ? 'rgba(74, 222, 128, 0.45)' : 'rgba(255, 107, 107, 0.45)'}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{
                fontWeight: 800,
                fontSize: '1.05rem',
                color: result.success ? 'var(--color-success, #4ade80)' : 'var(--color-danger, #ff6b6b)',
              }}>
                {result.success ? `✓ SUCCESS (${result.dos} DoS)` : `✕ FAILURE (${result.dof} DoF)`}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Posted to <strong>#{result.channelName}</strong>
              </span>
            </div>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>
              Rolled <strong>{result.roll}</strong> vs Target <strong>{result.target}</strong>
            </div>
            {result.success && result.hitLocation && (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Hit Location: <strong style={{ color: 'var(--text-primary)' }}>{result.hitLocation}</strong>
              </div>
            )}
            {result.success && result.damageDetail && (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Damage: <strong style={{ color: 'var(--color-warning, #fbbf24)' }}>{result.damageDetail.replace(/\*\*/g, '')}</strong>
              </div>
            )}
          </div>
        )}

        {/* Modifier Controls */}
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 600 }}>
            Modifier
          </div>
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '8px' }}>
            {QUICK_MODS.map(m => (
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
            placeholder="Custom modifier (e.g. -15 or +20)"
            aria-label="Custom modifier"
          />
        </div>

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
              <select
                id="roll-channel-select"
                className="input"
                value={overrideChannelId}
                onChange={e => setOverrideChannelId(e.target.value)}
              >
                {defaultChannelId ? (
                  <option value="">
                    {defaultChannelObj
                      ? `${formatChannelLabel(defaultChannelObj)} — Default`
                      : `Default Channel (${defaultChannelId})`}
                  </option>
                ) : (
                  <option value="">— Select a Discord channel —</option>
                )}
                {channels
                  .filter(ch => ch.id !== defaultChannelId)
                  .map(ch => (
                    <option key={ch.id} value={ch.id}>
                      {formatChannelLabel(ch)} (One-time override)
                    </option>
                  ))}
              </select>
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

        {/* Optional Notes */}
        <div>
          <label htmlFor="roll-notes-input" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'block', marginBottom: 4 }}>
            Note (optional)
          </label>
          <input
            id="roll-notes-input"
            className="input"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="e.g. Half Aim, Point Blank, All-Out Attack..."
            maxLength={200}
          />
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
            onClick={handleRoll}
          >
            {rolling ? 'Rolling...' : result ? '🎲 Roll Again' : '🎲 Roll & Send to Discord'}
          </button>
        </div>
      </div>
    </EditModal>
  );
}
