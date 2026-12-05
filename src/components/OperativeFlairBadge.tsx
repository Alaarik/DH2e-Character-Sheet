import { OperativeFlairInfo } from '../data/operativeFlair';

interface Props {
  flair: OperativeFlairInfo;
  compact?: boolean;
  showClearance?: boolean;
}

export function OperativeSigil({ tier, size = 15 }: { tier: OperativeFlairInfo['tier']; size?: number }) {
  if (tier === 'exemplar') {
    // Inquisitorial Rosette / Exemplar Crest
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M12 2L14.5 5.2L18.5 4.5L18.2 8.6L22 10.5L19.2 13.5L20.5 17.5L16.4 18L14.5 21.8L12 19.3L9.5 21.8L7.6 18L3.5 17.5L4.8 13.5L2 10.5L5.8 8.6L5.5 4.5L9.5 5.2L12 2Z"
          stroke="currentColor"
          strokeWidth="1.5"
          fill="rgba(220, 38, 38, 0.28)"
        />
        <path d="M12 6.5V17.5M9 9.5H15M9.5 14.5H14.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    );
  }

  if (tier === 'auric') {
    // Gilded Double Chevron / Auric Laurel
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M12 3L20 7.5V14.5C20 18.2 16.5 20.6 12 22C7.5 20.6 4 18.2 4 14.5V7.5L12 3Z"
          stroke="currentColor"
          strokeWidth="1.6"
          fill="rgba(251, 191, 36, 0.16)"
        />
        <path
          d="M8.5 12L12 9L15.5 12M8.5 15.5L12 12.5L15.5 15.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Reprobate: Stenciled Penal Bar / Iron Tag
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect
        x="3.5"
        y="5.5"
        width="17"
        height="13"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeDasharray="3 1.5"
        fill="rgba(148, 163, 184, 0.12)"
      />
      <path d="M8 9.5L16 14.5M16 9.5L8 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export default function OperativeFlairBadge({ flair, compact = false, showClearance = false }: Props) {
  return (
    <div className={`op-flair-wrap ${flair.className}${compact ? ' op-flair-wrap--compact' : ''}`}>
      <span className={`op-flair-badge ${flair.className}${compact ? ' op-flair-badge--compact' : ''}`}>
        <OperativeSigil tier={flair.tier} size={compact ? 12 : 15} />
        <span>{compact ? flair.shortTitle : flair.title}</span>
        {flair.competency && !compact && (
          <span className="op-flair-badge__comp">{flair.competency}</span>
        )}
      </span>
      {showClearance && (
        <span className={`op-flair-clearance ${flair.className}`}>{flair.clearance}</span>
      )}
    </div>
  );
}
