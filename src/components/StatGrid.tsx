import { Characteristic } from '../hooks/useCharacter';

const CHAR_LABELS: Record<string, string> = {
  WS: 'WS', BS: 'BS', S: 'Str', T: 'Tgh',
  AG: 'Agi', INT: 'Int', PER: 'Per', WP: 'WP', FEL: 'Fel'
};

interface Props {
  characteristics: Characteristic[];
  onEdit: (char: Characteristic) => void;
  onRoll?: (char: Characteristic) => void;
}

export default function StatGrid({ characteristics, onEdit, onRoll }: Props) {
  return (
    <div className="stat-grid">
      {characteristics.map(c => (
        <div
          key={c.abbrev}
          className="stat-card"
          style={{
            position: 'relative',
            ...((c.temp_damage > 0 || c.perm_damage > 0)
              ? { borderColor: 'var(--color-danger, #ff6b6b)', boxShadow: '0 0 8px rgba(255, 107, 107, 0.35)' }
              : {}),
          }}
          onClick={() => onEdit(c)}
          id={`stat-${c.abbrev}`}
        >
          {onRoll && (
            <button
              type="button"
              title={`Roll ${CHAR_LABELS[c.abbrev] || c.abbrev} to Discord`}
              onClick={e => {
                e.stopPropagation();
                onRoll(c);
              }}
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                background: 'rgba(197, 160, 89, 0.14)',
                border: '1px solid rgba(197, 160, 89, 0.35)',
                borderRadius: 4,
                padding: '1px 5px',
                fontSize: '0.72rem',
                lineHeight: 1.2,
                cursor: 'pointer',
                color: 'var(--text-primary)',
              }}
            >
              🎲
            </button>
          )}
          <span className="stat-card__label">{CHAR_LABELS[c.abbrev] || c.abbrev}</span>
          <span className="stat-card__value" style={(c.temp_damage > 0 || c.perm_damage > 0) ? { color: 'var(--color-danger, #ff6b6b)' } : undefined}>{c.total}</span>
          <span className="stat-card__bonus">Bonus: {c.bonus}</span>
          {c.unnatural > 0 && (
            <span className="stat-card__unnatural">UN +{c.unnatural}</span>
          )}
        </div>
      ))}
    </div>
  );
}
