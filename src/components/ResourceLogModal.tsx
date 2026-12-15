import { useState } from 'react';
import EditModal from './EditModal';

export interface ResourceLogEntry {
  id: number;
  character_id: number;
  delta: number;
  balance_after: number;
  source: string;
  reason: string;
  mission_id?: string | null;
  req_id?: string | null;
  actor_discord_id?: string | null;
  actor_name?: string | null;
  created_at: string;
}

interface Props {
  mode: 'xp' | 'influence' | 'downtime' | 'social';
  characterId: number;
  characterName: string;
  currentValue: number;
  secondaryNote?: string;
  cycleMax?: number;
  entries: ResourceLogEntry[];
  isGmOrAdmin: boolean;
  onClose: () => void;
  onUpdated: (nextValue: number, nextLog: ResourceLogEntry[]) => void;
}

const SOURCE_META: Record<string, { label: string; color: string; bg: string }> = {
  mission: { label: 'Mission', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.14)' },
  gm: { label: 'GM', color: '#c4b5fd', bg: 'rgba(139, 92, 246, 0.18)' },
  requisition: { label: 'Requisition', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
  commerce: { label: 'Commerce', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
  reset: { label: 'Cycle Reset', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)' },
  bot: { label: 'Bot', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.14)' },
  manual: { label: 'Manual', color: 'var(--text-secondary)', bg: 'rgba(255, 255, 255, 0.06)' },
};

export default function ResourceLogModal({
  mode,
  characterId,
  characterName,
  currentValue,
  secondaryNote,
  cycleMax,
  entries,
  isGmOrAdmin,
  onClose,
  onUpdated,
}: Props) {
  const [amountStr, setAmountStr] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isXp = mode === 'xp';
  const isDowntime = mode === 'downtime';
  const isSocial = mode === 'social';
  const isCyclePool = isDowntime || isSocial;
  const label = isXp ? 'XP' : isDowntime ? 'Downtime' : isSocial ? 'Social Actions' : 'Influence';
  const endpoint = isXp
    ? `/api/characters/${characterId}/xp-log`
    : isDowntime
      ? `/api/characters/${characterId}/downtime-log`
      : isSocial
        ? `/api/characters/${characterId}/social-log`
        : `/api/characters/${characterId}/influence-log`;
  const resetEndpoint = isSocial
    ? `/api/characters/${characterId}/social-reset`
    : `/api/characters/${characterId}/downtime-reset`;

  const trimmedAmt = amountStr.trim().replace(/[–—−]/g, '-');
  const rawNum = /^[+-]?\d+$/.test(trimmedAmt) ? parseInt(trimmedAmt, 10) : 0;
  const signedDelta = Number.isFinite(rawNum) ? rawNum : 0;
  const previewNext = Math.max(0, currentValue + signedDelta);

  const handleSubmit = async () => {
    if (signedDelta === 0) {
      setError(`Enter a non-zero amount (e.g. ${isXp ? '200 or -100' : isCyclePool ? '-1 or +1' : '2 or -2'}).`);
      return;
    }
    if (!reason.trim()) {
      setError(`Enter a reason for this ${label} adjustment.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta: signedDelta, reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Failed to update ${label}.`);
        return;
      }
      const nextVal = isXp
        ? Number(data.total_xp ?? previewNext)
        : isDowntime
          ? Number(data.downtime_actions ?? previewNext)
          : isSocial
            ? Number(data.social_actions ?? previewNext)
            : Number(data.influence ?? previewNext);
      const rawLog = isXp ? data.xp_log : isDowntime ? data.downtime_log : isSocial ? data.social_log : data.influence_log;
      const nextLog = Array.isArray(rawLog) ? rawLog : entries;
      setAmountStr('');
      setReason('');
      onUpdated(nextVal, nextLog);
    } catch {
      setError('Network error reaching server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRow = async (logId: number) => {
    if (!isGmOrAdmin) return;
    if (!window.confirm(`Delete this ${label} log entry and reverse its adjustment?`)) return;
    setDeletingId(logId);
    setError(null);
    try {
      const res = await fetch(`${endpoint}/${logId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to delete log entry.');
        return;
      }
      const nextVal = isXp
        ? Number(data.total_xp ?? currentValue)
        : isDowntime
          ? Number(data.downtime_actions ?? currentValue)
          : isSocial
            ? Number(data.social_actions ?? currentValue)
            : Number(data.influence ?? currentValue);
      const rawLog = isXp ? data.xp_log : isDowntime ? data.downtime_log : isSocial ? data.social_log : data.influence_log;
      const nextLog = Array.isArray(rawLog) ? rawLog : entries.filter(e => e.id !== logId);
      onUpdated(nextVal, nextLog);
    } catch {
      setError('Network error reaching server.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleResetCycle = async () => {
    if (!isCyclePool) return;
    setResetting(true);
    setError(null);
    try {
      const res = await fetch(resetEndpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() || `Narrative Cycle Reset (5-day ${isSocial ? 'Social' : 'Downtime'} allowance)` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Failed to reset ${label}.`);
        return;
      }
      setReason('');
      const nextVal = isSocial
        ? Number(data.social_actions ?? cycleMax ?? currentValue)
        : Number(data.downtime_actions ?? cycleMax ?? currentValue);
      const nextLog = Array.isArray(isSocial ? data.social_log : data.downtime_log)
        ? (isSocial ? data.social_log : data.downtime_log)
        : entries;
      onUpdated(nextVal, nextLog);
    } catch {
      setError('Network error reaching server.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <EditModal title={`${isXp ? '⭐' : isDowntime ? '⏳' : isSocial ? '🗣️' : '👑'} ${label} Ledger — ${characterName}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '76vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* Balance Banner */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Current {isXp ? 'Total XP' : isDowntime ? 'Downtime Actions' : isSocial ? 'Social Actions' : 'Influence'}
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--theme-color)', fontVariantNumeric: 'tabular-nums' }}>
              {currentValue.toLocaleString()}
              {isCyclePool && typeof cycleMax === 'number' && (
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-muted)', marginLeft: 4 }}>
                  / {cycleMax}
                </span>
              )}
              {signedDelta !== 0 && (
                <span style={{ fontSize: '0.88rem', fontWeight: 700, marginLeft: 8, color: signedDelta > 0 ? '#4ade80' : '#f87171' }}>
                  → {previewNext.toLocaleString()} ({signedDelta > 0 ? `+${signedDelta}` : `${signedDelta}`})
                </span>
              )}
            </div>
            {secondaryNote && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>{secondaryNote}</div>
            )}
          </div>
          {isCyclePool && typeof cycleMax === 'number' ? (
            <button
              type="button"
              className="btn btn--sm"
              disabled={resetting}
              onClick={handleResetCycle}
              title={`Reset ${label} to your 5-day Narrative Cycle allowance (does not cumulate)`}
            >
              {resetting ? 'Resetting…' : `🔄 Reset to ${cycleMax}`}
            </button>
          ) : !isGmOrAdmin ? (
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', maxWidth: 180, textAlign: 'right' }}>
              Log entries are permanent. Fix mistakes with a correcting <strong>−</strong> entry.
            </div>
          ) : null}
        </div>

        {/* Adjustment Form */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(0,0,0,0.18)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              style={{ width: 120 }}
              placeholder={isXp ? 'e.g. 200 or -100' : isDowntime ? 'e.g. -5 or +1' : isSocial ? 'e.g. -1 or -3' : 'e.g. 2 or -2'}
              value={amountStr}
              onChange={e => setAmountStr(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && signedDelta !== 0 && reason.trim() && !submitting) {
                  handleSubmit();
                }
              }}
              autoFocus
            />
            <input
              type="text"
              className="input"
              style={{ flex: 1, minWidth: 180 }}
              placeholder={
                isXp
                  ? 'Reason (required, e.g. Mission reward, Downtime training...)'
                  : isDowntime
                    ? 'Reason (required, e.g. Clock-in/out, Modify/Craft, Psycho-Indoctrination...)'
                    : isSocial
                      ? 'Reason (required, e.g. Inquire, Network, Lay Low...)'
                      : 'Reason (required, e.g. Mission reward, Clock-in/out, Sacrifice...)'
              }
              value={reason}
              maxLength={240}
              onChange={e => setReason(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && signedDelta !== 0 && reason.trim() && !submitting) {
                  handleSubmit();
                }
              }}
            />
          </div>

          {error && <div style={{ fontSize: '0.78rem', color: '#f87171', fontWeight: 600 }}>❌ {error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className={`btn ${signedDelta < 0 ? 'btn--danger' : 'btn--primary'}`}
              disabled={submitting || signedDelta === 0 || !reason.trim()}
              onClick={handleSubmit}
            >
              {submitting
                ? 'Saving…'
                : signedDelta !== 0
                  ? `Apply ${signedDelta > 0 ? `+${signedDelta}` : signedDelta} ${label}`
                  : `Apply ${label}`}
            </button>
          </div>
        </div>

        {/* Chronological Audit Log */}
        <div>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {label} Log ({entries.length})
          </div>
          {entries.length === 0 ? (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '8px 4px' }}>
              No {label} adjustments logged yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {entries.map(entry => {
                const meta = SOURCE_META[entry.source] || SOURCE_META.manual;
                const isPos = entry.delta > 0;
                const dateStr = entry.created_at
                  ? new Date(entry.created_at.includes('T') ? entry.created_at : `${entry.created_at}Z`).toLocaleDateString()
                  : '';
                return (
                  <div
                    key={entry.id}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        minWidth: 52,
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        fontVariantNumeric: 'tabular-nums',
                        color: isPos ? '#4ade80' : '#f87171',
                      }}
                    >
                      {isPos ? `+${entry.delta}` : entry.delta}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                        {entry.reason}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span
                          style={{
                            padding: '0 6px',
                            borderRadius: 8,
                            background: meta.bg,
                            color: meta.color,
                            fontWeight: 600,
                          }}
                        >
                          {meta.label}
                        </span>
                        <span>Balance: <strong>{entry.balance_after.toLocaleString()}</strong></span>
                        {entry.actor_name && <span>by {entry.actor_name}</span>}
                        {dateStr && <span>{dateStr}</span>}
                      </div>
                    </div>
                    {isGmOrAdmin && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={deletingId === entry.id}
                        onClick={() => handleDeleteRow(entry.id)}
                        title="GM: Delete log entry and reverse its adjustment"
                        style={{ padding: '2px 6px', fontSize: '0.72rem', flexShrink: 0 }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </EditModal>
  );
}
