import { useEffect } from 'react';
import { getPortraitFullUrl } from '../utils/portraitUtils';

interface Props {
  characterName: string;
  portraitUrl: string;
  onEdit?: () => void;
  onClose: () => void;
}

export default function PortraitLightbox({ characterName, portraitUrl, onEdit, onClose }: Props) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const fullUrl = getPortraitFullUrl(portraitUrl) || portraitUrl;

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${characterName} portrait`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(6, 6, 12, 0.86)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        gap: '12px',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '12px',
          maxWidth: '92vw',
          maxHeight: '90vh',
        }}
      >
        <img
          src={fullUrl}
          alt={characterName}
          style={{
            maxWidth: '90vw',
            maxHeight: '78vh',
            objectFit: 'contain',
            borderRadius: 'var(--radius-md)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7)',
            background: '#0d0d12',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#f3f4f6' }}>{characterName}</span>
          {onEdit && (
            <button
              type="button"
              className="btn btn--primary"
              style={{ fontSize: '0.78rem', padding: '5px 12px' }}
              onClick={() => {
                onClose();
                onEdit();
              }}
            >
              ✏️ Change Art
            </button>
          )}
          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.78rem', padding: '5px 12px' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
