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
  isGmOrAdmin?: boolean;
  onClose: () => void;
  onChanged?: () => void;
  onOpenRequisition?: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
    info: (msg: string) => void;
  };
}

type ModalTab = 'history' | 'adjust' | 'mission';

const CLASS_COLORS: Record<SlipClass, string> = {
  reprobate: '#94a3b8',
  auric: '#f59e0b',
  exemplar: '#c084fc',
};

const ACTION_BADGE: Record<string, { label: string; color: string; bg: string }> = {
  mission: { label: 'Mission', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.14)' },
  requisition: { label: 'Requisition', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
  transfer: { label: 'Transfer', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.14)' },
  adjust: { label: 'Manual', color: 'var(--text-secondary)', bg: 'rgba(255, 255, 255, 0.06)' },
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
  isGmOrAdmin = false,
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

  const [activeTab, setActiveTab] = useState<ModalTab>('history');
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
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Adjust / Transfer form
  const [adjClass, setAdjClass] = useState<SlipClass>(flair.tier);
  const [adjMode, setAdjMode] = useState<'add' | 'remove' | 'transfer_out'>('add');
  const [adjAmount, setAdjAmount] = useState<string>('1');
  const [adjReason, setAdjReason] = useState<string>('');

  // Manual Mission Calculator form
  const [missionName, setMissionName] = useState('');
  const [missionClass, setMissionClass] = useState<SlipClass>(flair.tier);
  const [primaryObj, setPrimaryObj] = useState(1);
  const [secondaryObj, setSecondaryObj] = useState(0);
  const [slipsToAddInput, setSlipsToAddInput] = useState<string>(String(baseAllowance + 1));
  const [missionNote, setMissionNote] = useState('');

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
        // Fallback to initial props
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

  const parsedAdjAmt = Math.abs(Math.trunc(Number(adjAmount) || 0));
  const signedAdjDelta = adjMode === 'add' ? parsedAdjAmt : -parsedAdjAmt;
  const currentAdjBal = slips[adjClass] || 0;
  const previewAdjBal = currentAdjBal + signedAdjDelta;
  const adjValid = parsedAdjAmt >= 1 && parsedAdjAmt <= 50 && previewAdjBal >= 0 && adjReason.trim().length > 0;

  const handleAdjustSubmit = async () => {
    if (!adjValid) return;
    const action = adjMode === 'transfer_out' || adjReason.trim().toLowerCase().includes('transfer')
      ? 'transfer'
      : 'adjust';
    const ok = await submitChange({
      slipClass: adjClass,
      delta: signedAdjDelta,
      action,
      note: adjReason.trim(),
    });
    if (ok) {
      toast?.success(`${signedAdjDelta > 0 ? '+' : ''}${signedAdjDelta} ${SLIP_CLASS_META[adjClass].shortLabel} slip${parsedAdjAmt === 1 ? '' : 's'} logged.`);
      setAdjAmount('1');
      setAdjReason('');
      setActiveTab('history');
    }
  };

  const parsedMissionSlips = Math.trunc(Number(slipsToAddInput));
  const validMissionSlips = Number.isFinite(parsedMissionSlips) && parsedMissionSlips >= 1 && parsedMissionSlips <= 50;

  const handleAddMissionSlips = async () => {
    if (!validMissionSlips) {
      setError('Enter a slip count between 1 and 50.');
      return;
    }
    const objParts: string[] = [];
    if (primaryObj > 0) objParts.push(`${primaryObj} Primary`);
    if (secondaryObj > 0) objParts.push(`${secondaryObj} Sec/Tert`);
    const autoNote = [
      objParts.length ? `Base ${baseAllowance} + ${objParts.join(', ')}` : `Base ${baseAllowance}`,
      missionNote.trim(),
    ].filter(Boolean).join(' · ');

    const ok = await submitChange({
      slipClass: missionClass,
      delta: parsedMissionSlips,
      action: 'mission',
      missionName: missionName.trim() || 'Mission Award',
      note: autoNote,
    });
    if (ok) {
      toast?.success(`Added +${parsedMissionSlips} ${SLIP_CLASS_META[missionClass].shortLabel} slip${parsedMissionSlips === 1 ? '' : 's'}!`);
      setMissionName('');
      setPrimaryObj(1);
      setSecondaryObj(0);
      setSlipsToAddInput(String(baseAllowance + 1));
      setMissionNote('');
      setActiveTab('history');
    }
  };

  const handleDeleteLogRow = async (logId: number) => {
    if (!isGmOrAdmin) return;
    if (!window.confirm('Delete this slip log entry and reverse its adjustment on the wallet?')) return;
    setDeletingId(logId);
    setError(null);
    try {
      const res = await fetch(`/api/requisition/slips/${character.id}/log/${logId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to delete log entry.');
        return;
      }
      if (data.slips) setSlips(data.slips);
      if (Array.isArray(data.slip_log)) setLog(data.slip_log);
      onChanged?.();
      toast?.info('Deleted slip log entry.');
    } catch {
      setError('Network error deleting log entry.');
    } finally {
      setDeletingId(null);
    }
  };

  const totalSlips = getTotalSlips(slips);

  return (
    <EditModal title={`🎫 Requisition Slips — ${character.name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '78vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* Compact Read-Only Wallet Header */}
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
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: accent, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {meta.shortLabel}
                </div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: count > 0 ? 'var(--text-primary)' : 'var(--text-muted)', lineHeight: 1.2, marginTop: 2 }}>
                  {count}
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {meta.cap !== null ? `Cap ${meta.cap}` : 'No Cap'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Primary CTA when character has slips */}
        {onOpenRequisition && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={totalSlips <= 0}
            onClick={() => {
              onClose();
              onOpenRequisition();
            }}
            style={{ width: '100%' }}
          >
            {totalSlips > 0
              ? `📜 Start Requisition (${totalSlips} Slip${totalSlips === 1 ? '' : 's'} Available)`
              : '🚫 No Slips Remaining — Add via Adjust or Mission Calculator'}
          </button>
        )}

        {/* Clean 3-Tab Switcher */}
        <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--border-color)', paddingBottom: 8 }}>
          <button
            type="button"
            className={`btn btn--sm ${activeTab === 'history' ? 'btn--primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setActiveTab('history'); setError(null); }}
          >
            📜 History ({log.length})
          </button>
          <button
            type="button"
            className={`btn btn--sm ${activeTab === 'adjust' ? 'btn--primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setActiveTab('adjust'); setError(null); }}
          >
            ➕ Adjust / Transfer
          </button>
          <button
            type="button"
            className={`btn btn--sm ${activeTab === 'mission' ? 'btn--primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setActiveTab('mission'); setError(null); }}
          >
            📋 Mission Calc
          </button>
        </div>

        {error && (
          <div style={{ fontSize: '0.78rem', color: '#f87171', fontWeight: 600 }}>❌ {error}</div>
        )}

        {/* TAB 1: HISTORY */}
        {activeTab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 310, overflowY: 'auto' }}>
            {loading && log.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: 6 }}>Loading slip log…</div>
            ) : log.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: 6 }}>
                No slip activity yet. Mission rewards from Discord auto-log here, or use <strong>Adjust / Transfer</strong> or <strong>Mission Calc</strong>.
              </div>
            ) : (
              log.map(entry => {
                const isGain = entry.delta > 0;
                const accent = CLASS_COLORS[entry.slip_class] || '#94a3b8';
                const clsLabel = SLIP_CLASS_META[entry.slip_class]?.shortLabel || entry.slip_class;
                const badge = ACTION_BADGE[entry.action] || ACTION_BADGE.adjust;
                const headline = entry.action === 'requisition'
                  ? (entry.item_name || 'Requisition Test')
                  : entry.action === 'mission'
                    ? (entry.mission_name || 'Mission Award')
                    : (entry.note || (entry.action === 'transfer' ? 'Slip Transfer' : 'Manual Adjustment'));
                return (
                  <div
                    key={entry.id}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      borderLeft: `3px solid ${isGain ? '#4ade80' : '#f87171'}`,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        minWidth: 32,
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        color: isGain ? '#4ade80' : '#f87171',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {isGain ? `+${entry.delta}` : entry.delta}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                        <strong style={{ color: accent }}>{clsLabel}</strong> · {headline}
                      </div>
                      {entry.outcome && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 1 }}>
                          {entry.outcome}
                        </div>
                      )}
                      {entry.note && entry.note !== headline && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 1 }}>
                          {entry.note}
                        </div>
                      )}
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: 2, display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ padding: '0 6px', borderRadius: 8, background: badge.bg, color: badge.color, fontWeight: 600 }}>
                          {badge.label}
                        </span>
                        <span>{formatTimestamp(entry.created_at)}</span>
                      </div>
                    </div>
                    {isGmOrAdmin && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={deletingId === entry.id}
                        onClick={() => handleDeleteLogRow(entry.id)}
                        title="GM: Delete log entry and reverse its adjustment"
                        style={{ padding: '2px 6px', fontSize: '0.72rem', flexShrink: 0 }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: ADJUST / TRANSFER */}
        {activeTab === 'adjust' && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn--sm ${adjMode === 'add' ? 'btn--primary' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setAdjMode('add')}
              >
                ➕ Add
              </button>
              <button
                type="button"
                className={`btn btn--sm ${adjMode === 'remove' ? 'btn--danger' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setAdjMode('remove')}
              >
                ➖ Remove
              </button>
              <button
                type="button"
                className={`btn btn--sm ${adjMode === 'transfer_out' ? 'btn--danger' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setAdjMode('transfer_out')}
              >
                🤝 Transfer Out
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 8 }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                  Slip Class
                </label>
                <select
                  className="input"
                  value={adjClass}
                  onChange={e => setAdjClass(e.target.value as SlipClass)}
                >
                  {SLIP_CLASSES.map(cls => (
                    <option key={cls} value={cls}>
                      {SLIP_CLASS_META[cls].shortLabel} (Current: {slips[cls] || 0})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                  Amount
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  className="input"
                  value={adjAmount}
                  onChange={e => setAdjAmount(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                Reason (required)
              </label>
              <input
                className="input"
                placeholder={adjMode === 'transfer_out' ? 'e.g. Transferred to Voss (Supply Auxilia approved)' : 'e.g. GM bonus, Correction, Narrative cycle allowance…'}
                value={adjReason}
                maxLength={240}
                onChange={e => setAdjReason(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', color: previewAdjBal < 0 ? '#f87171' : 'var(--text-secondary)' }}>
                {SLIP_CLASS_META[adjClass].shortLabel}: <strong>{currentAdjBal}</strong> →{' '}
                <strong style={{ color: previewAdjBal < 0 ? '#f87171' : (signedAdjDelta > 0 ? '#4ade80' : '#fbbf24') }}>
                  {previewAdjBal < 0 ? 'Insufficient slips' : previewAdjBal}
                </strong>
              </span>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={saving || !adjValid}
                onClick={handleAdjustSubmit}
              >
                {saving ? 'Saving…' : `Log ${signedAdjDelta > 0 ? `+${parsedAdjAmt}` : `-${parsedAdjAmt}`} Slip${parsedAdjAmt === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: MANUAL MISSION CALCULATOR */}
        {activeTab === 'mission' && (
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
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              2.5E Formula: Base <strong>{baseAllowance}</strong> (⌊InfB {infBonus}/2⌋, min 1) + 1/Primary + 1 per 2 Sec/Tert.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 8 }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                  Mission / Cycle Name
                </label>
                <input
                  className="input"
                  placeholder="e.g. Metalfab HL-17-36"
                  value={missionName}
                  onChange={e => setMissionName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                  Slip Class
                </label>
                <select
                  className="input"
                  value={missionClass}
                  onChange={e => setMissionClass(e.target.value as SlipClass)}
                >
                  {SLIP_CLASSES.map(cls => (
                    <option key={cls} value={cls}>
                      {SLIP_CLASS_META[cls].shortLabel} ({SLIP_CLASS_META[cls].cap !== null ? `Cap ${SLIP_CLASS_META[cls].cap}` : 'No Cap'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <div>
                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>Primary (+1 ea)</label>
                <input type="number" min={0} max={20} className="input" value={primaryObj} onChange={e => applyCalcHelper(parseInt(e.target.value, 10) || 0, secondaryObj)} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>Sec/Tert (+1/2)</label>
                <input type="number" min={0} max={20} className="input" value={secondaryObj} onChange={e => applyCalcHelper(primaryObj, parseInt(e.target.value, 10) || 0)} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: 3 }}>Total Slips</label>
                <input type="number" min={1} max={50} className="input" value={slipsToAddInput} onChange={e => setSlipsToAddInput(e.target.value)} />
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
                disabled={saving || !validMissionSlips}
                onClick={handleAddMissionSlips}
              >
                {saving ? 'Saving…' : validMissionSlips ? `+ Add ${parsedMissionSlips} Slip${parsedMissionSlips === 1 ? '' : 's'}` : '+ Add Slips'}
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </EditModal>
  );
}
