import { useState, useEffect, useMemo } from 'react';
import EditModal from './EditModal';
import { resolveOperativeFlair } from '../data/operativeFlair';
import {
  SLIP_CLASSES,
  SLIP_CLASS_META,
  SlipClass,
  SlipWallet,
  getTotalSlips,
} from '../data/requisitionRules';

export interface SlipLogEntry {
  id: number;
  character_id: number;
  slip_class: SlipClass;
  delta: number;
  action: 'mission' | 'requisition' | 'adjust' | 'transfer' | string;
  mission_name?: string | null;
  item_name?: string | null;
  outcome?: string | null;
  note?: string | null;
  req_id?: string | null;
  created_at: string;
}

interface Props {
  character: any;
  onClose: () => void;
  onChanged?: () => void;
  onOpenRequisition?: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

const CLASS_COLORS: Record<SlipClass, string> = {
  reprobate: '#94a3b8',
  auric: '#f59e0b',
  exemplar: '#c084fc',
};

function formatTimestamp(ts: string): string {
  if (!ts) return '';
  const iso = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return ts;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function RequisitionSlipsModal({
  character,
  onClose,
  onChanged,
  onOpenRequisition,
  toast,
}: Props) {
  const flair = useMemo(
    () => resolveOperativeFlair(character?.elite_advances, character?.traits),
    [character?.elite_advances, character?.traits]
  );

  const infBonus = Math.floor(Math.max(0, Number(character?.influence || 0)) / 10);
  const baseAllowance = Math.max(1, Math.floor(infBonus / 2));

  const [slips, setSlips] = useState<SlipWallet>({
    reprobate: Number(character?.req_slips_reprobate ?? 0) || 0,
    auric: Number(character?.req_slips_auric ?? 0) || 0,
    exemplar: Number(character?.req_slips_exemplar ?? 0) || 0,
  });
  const [log, setLog] = useState<SlipLogEntry[]>(
    Array.isArray(character?.slip_log) ? character.slip_log : []
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mission entry form
  const [missionName, setMissionName] = useState('');
  const [missionClass, setMissionClass] = useState<SlipClass>(flair.tier);
  const [primaryObj, setPrimaryObj] = useState(0);
  const [secondaryObj, setSecondaryObj] = useState(0);
  const [slipsToAddInput, setSlipsToAddInput] = useState<string>(String(baseAllowance));
  const [missionNote, setMissionNote] = useState('');

  // Manual adjust / transfer note
  const [adjustNote, setAdjustNote] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/requisition/slips/${character.id}`, { credentials: 'include' });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (data.slips) setSlips(data.slips);
          if (Array.isArray(data.slip_log)) setLog(data.slip_log);
        }
      } catch {
        // Use initial character props as fallback
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [character.id]);

  const applyCalcHelper = (nextPrimary: number, nextSecondary: number) => {
    const p = Math.max(0, Math.min(20, nextPrimary));
    const s = Math.max(0, Math.min(20, nextSecondary));
    setPrimaryObj(p);
    setSecondaryObj(s);
    setSlipsToAddInput(String(baseAllowance + p + Math.floor(s / 2)));
  };

  const parsedSlipsToAdd = Math.trunc(Number(slipsToAddInput));
  const validSlipsToAdd = Number.isFinite(parsedSlipsToAdd) && parsedSlipsToAdd >= 1 && parsedSlipsToAdd <= 50;

  const submitChange = async (payload: {
    slipClass: SlipClass;
    delta: number;
    action: 'mission' | 'adjust' | 'transfer';
    missionName?: string;
    note?: string;
  }) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/requisition/slips/${character.id}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to update Requisition Slips.');
        return false;
      }
      if (data.slips) setSlips(data.slips);
      if (Array.isArray(data.slip_log)) setLog(data.slip_log);
      onChanged?.();
      return true;
    } catch {
      setError('Network error saving Requisition Slips.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddMissionSlips = async () => {
    const count = parsedSlipsToAdd;
    if (!validSlipsToAdd) {
      setError('Enter a slip count between 1 and 50.');
      return;
    }
    const objParts: string[] = [];
    if (primaryObj > 0) objParts.push(`${primaryObj} Primary`);
    if (secondaryObj > 0) objParts.push(`${secondaryObj} Sec/Tert`);
    const autoNote = [
      objParts.length ? `Base ${baseAllowance} + ${objParts.join(', ')}` : '',
      missionNote.trim(),
    ].filter(Boolean).join(' · ');

    const ok = await submitChange({
      slipClass: missionClass,
      delta: count,
      action: 'mission',
      missionName: missionName.trim() || 'Mission Award',
      note: autoNote || undefined,
    });
    if (ok) {
      toast?.success(`Added +${count} ${SLIP_CLASS_META[missionClass].shortLabel} slip${count === 1 ? '' : 's'}!`);
      setMissionName('');
      setPrimaryObj(0);
      setSecondaryObj(0);
      setSlipsToAddInput(String(baseAllowance));
      setMissionNote('');
    }
  };

  const handleQuickAdjust = async (cls: SlipClass, delta: number) => {
    if (delta < 0 && slips[cls] <= 0) return;
    const ok = await submitChange({
      slipClass: cls,
      delta,
      action: adjustNote.trim().toLowerCase().includes('transfer') ? 'transfer' : 'adjust',
      note: adjustNote.trim() || (delta > 0 ? 'Manual addition' : 'Manual removal'),
    });
    if (ok) {
      toast?.info(`${delta > 0 ? '+' : ''}${delta} ${SLIP_CLASS_META[cls].shortLabel} slip`);
      setAdjustNote('');
    }
  };

  const totalSlips = getTotalSlips(slips);

  return (
    <EditModal title={`🎫 Requisition Slips — ${character.name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '76vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* Wallet Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {SLIP_CLASSES.map(cls => {
            const meta = SLIP_CLASS_META[cls];
            const count = slips[cls] || 0;
            const accent = CLASS_COLORS[cls];
            return (
              <div
                key={cls}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-secondary)',
                  border: `1px solid ${count > 0 ? accent : 'var(--border-color)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: accent, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {meta.shortLabel}
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: count > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {count}
                </div>
                <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                  {meta.cap !== null ? `Cap ${meta.cap}` : 'Unrestricted'}
                </div>
                <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={saving || count <= 0}
                    onClick={() => handleQuickAdjust(cls, -1)}
                    title={`Remove 1 ${meta.shortLabel} slip`}
                    style={{ flex: 1, padding: '2px 0' }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={saving}
                    onClick={() => handleQuickAdjust(cls, 1)}
                    title={`Add 1 ${meta.shortLabel} slip`}
                    style={{ flex: 1, padding: '2px 0' }}
                  >
                    +1
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Optional note for manual +/- adjustments or transfers */}
        <input
          className="input"
          style={{ fontSize: '0.76rem' }}
          placeholder="Optional note for quick +1 / −1 adjustment or Slip Transfer (e.g. Transferred from Voss)…"
          value={adjustNote}
          onChange={e => setAdjustNote(e.target.value)}
        />

        {/* Log Mission Slips Form */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
            <strong style={{ fontSize: '0.82rem', color: 'var(--theme-color)' }}>
              📋 Log Slips Gained from Mission
            </strong>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              2.5E Base: max(1, ⌊InfB {infBonus}/2⌋) = <strong>{baseAllowance}</strong> + 1/Primary + 1 per 2 Sec/Tert
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 8 }}>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                Mission / Cycle Name
              </label>
              <input
                className="input"
                placeholder="e.g. Mission 5 — Chasm Terminus"
                value={missionName}
                onChange={e => setMissionName(e.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                Slip Class (Mission Difficulty)
              </label>
              <select
                className="input"
                value={missionClass}
                onChange={e => setMissionClass(e.target.value as SlipClass)}
              >
                {SLIP_CLASSES.map(cls => {
                  const meta = SLIP_CLASS_META[cls];
                  return (
                    <option key={cls} value={cls}>
                      {meta.shortLabel} ({meta.cap !== null ? `Cap ${meta.cap}` : 'Unrestricted'})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>
                Primary Obj (+1 ea)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                className="input"
                value={primaryObj}
                onChange={e => applyCalcHelper(parseInt(e.target.value, 10) || 0, secondaryObj)}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>
                Sec/Tert Obj (+1/2)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                className="input"
                value={secondaryObj}
                onChange={e => applyCalcHelper(primaryObj, parseInt(e.target.value, 10) || 0)}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: 3 }}>
                Slips Gained
              </label>
              <input
                type="number"
                min={1}
                max={50}
                className="input"
                value={slipsToAddInput}
                onChange={e => setSlipsToAddInput(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="input"
              style={{ flex: 1, fontSize: '0.76rem' }}
              placeholder="Optional note…"
              value={missionNote}
              onChange={e => setMissionNote(e.target.value)}
            />
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={saving || !validSlipsToAdd}
              onClick={handleAddMissionSlips}
            >
              {saving ? 'Saving…' : validSlipsToAdd ? `+ Add ${parsedSlipsToAdd} Slip${parsedSlipsToAdd === 1 ? '' : 's'}` : '+ Add Slips'}
            </button>
          </div>
        </div>

        {error && (
          <div style={{ fontSize: '0.8rem', color: '#f87171', fontWeight: 600 }}>❌ {error}</div>
        )}

        {/* Chronological Slip & Requisition Usage Log */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
            📜 Requisition Slip Log ({log.length})
          </div>
          {loading && log.length === 0 ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Loading slip log…</div>
          ) : log.length === 0 ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              No slip activity recorded yet. Log slips earned from a mission above to begin.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {log.map(entry => {
                const isGain = entry.delta > 0;
                const accent = CLASS_COLORS[entry.slip_class] || '#94a3b8';
                const clsLabel = SLIP_CLASS_META[entry.slip_class]?.shortLabel || entry.slip_class;
                return (
                  <div
                    key={entry.id}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(255,255,255,0.025)',
                      borderLeft: `3px solid ${isGain ? '#4ade80' : '#f87171'}`,
                      fontSize: '0.76rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <strong style={{ color: isGain ? '#4ade80' : '#f87171' }}>
                          {isGain ? `+${entry.delta}` : entry.delta}
                        </strong>{' '}
                        <span style={{ color: accent, fontWeight: 700 }}>{clsLabel}</span>
                        {' · '}
                        <strong>
                          {entry.action === 'requisition'
                            ? (entry.item_name || 'Requisition Test')
                            : entry.action === 'mission'
                              ? (entry.mission_name || 'Mission Award')
                              : entry.action === 'transfer'
                                ? 'Slip Transfer'
                                : 'Manual Adjustment'}
                        </strong>
                      </div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatTimestamp(entry.created_at)}
                      </span>
                    </div>
                    {(entry.outcome || entry.note) && (
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {entry.outcome && (
                          <span style={{ color: entry.outcome.toLowerCase().includes('success') ? '#4ade80' : '#fbbf24', fontWeight: 600 }}>
                            {entry.outcome}
                          </span>
                        )}
                        {entry.outcome && entry.note ? ' · ' : ''}
                        {entry.note && <span>{entry.note}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Total Available: <strong style={{ color: totalSlips > 0 ? '#4ade80' : '#f87171' }}>{totalSlips}</strong>
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {onOpenRequisition && totalSlips > 0 && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  onClose();
                  onOpenRequisition();
                }}
              >
                📜 Make Requisition Test
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </EditModal>
  );
}
