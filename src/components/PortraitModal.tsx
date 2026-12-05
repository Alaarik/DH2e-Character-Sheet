import { useState, useRef, useEffect, useCallback } from 'react';
import EditModal from './EditModal';
import {
  formatKb,
  getPreferredPortraitMime,
  MAX_RAW_UPLOAD_BYTES,
  renderFramedThumbnail,
  renderFullArt,
  TARGET_MAX_FULL_BYTES,
  TARGET_MAX_THUMB_BYTES,
} from '../utils/portraitUtils';

interface Props {
  characterId: number;
  characterName: string;
  currentPortraitUrl: string | null;
  onSaved: (newPortraitUrl: string | null) => void;
  onClose: () => void;
  toast?: {
    success: (msg: string) => void;
    error: (msg: string) => void;
  };
}

const VIEWPORT_SIZE = 240;

export default function PortraitModal({
  characterId,
  characterName,
  currentPortraitUrl,
  onSaved,
  onClose,
  toast,
}: Props) {
  const [tab, setTab] = useState<'upload' | 'url'>('upload');
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);
  const [dropActive, setDropActive] = useState<boolean>(false);
  const dragStartRef = useRef<{ ptrX: number; ptrY: number; offX: number; offY: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [externalUrl, setExternalUrl] = useState<string>(
    currentPortraitUrl && /^https?:\/\//i.test(currentPortraitUrl) ? currentPortraitUrl : ''
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [removing, setRemoving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Revoke object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const clampOffset = useCallback(
    (img: HTMLImageElement, nextZoom: number, x: number, y: number) => {
      const baseScale = Math.max(VIEWPORT_SIZE / img.naturalWidth, VIEWPORT_SIZE / img.naturalHeight);
      const dispW = img.naturalWidth * baseScale * nextZoom;
      const dispH = img.naturalHeight * baseScale * nextZoom;
      const maxX = Math.max(0, (dispW - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (dispH - VIEWPORT_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    []
  );

  const handleSelectFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    setError(null);

    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setError('Please choose a PNG, JPEG, WebP, or GIF image (SVG is not allowed).');
      return;
    }
    if (file.size > MAX_RAW_UPLOAD_BYTES) {
      setError('Image must be 10 MB or smaller.');
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!mountedRef.current) {
        URL.revokeObjectURL(objUrl);
        return;
      }
      if (img.naturalWidth < 16 || img.naturalHeight < 16) {
        URL.revokeObjectURL(objUrl);
        setError('Image is too small (minimum 16×16 pixels).');
        return;
      }
      setPreviewObjectUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
      setLoadedImg(img);
      setZoom(1);
      // For tall/portrait full-body art, bias initial vertical framing toward the upper third (face/shoulders)
      const baseScale = Math.max(VIEWPORT_SIZE / img.naturalWidth, VIEWPORT_SIZE / img.naturalHeight);
      const dispH = img.naturalHeight * baseScale;
      const maxY = Math.max(0, (dispH - VIEWPORT_SIZE) / 2);
      setOffset({ x: 0, y: maxY > 0 ? Math.round(maxY * 0.55) : 0 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setError('Could not decode this image file. Try PNG, JPEG, or WebP.');
    };
    img.src = objUrl;
  }, []);

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    if (loadedImg) {
      setOffset(prev => clampOffset(loadedImg, nextZoom, prev.x, prev.y));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loadedImg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      ptrX: e.clientX,
      ptrY: e.clientY,
      offX: offset.x,
      offY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current || !loadedImg) return;
    const dx = e.clientX - dragStartRef.current.ptrX;
    const dy = e.clientY - dragStartRef.current.ptrY;
    setOffset(clampOffset(loadedImg, zoom, dragStartRef.current.offX + dx, dragStartRef.current.offY + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleSaveUpload = async () => {
    if (!loadedImg) return;
    setSaving(true);
    setError(null);
    try {
      const mime = getPreferredPortraitMime();
      const full = renderFullArt(loadedImg, mime);
      const thumb = renderFramedThumbnail(loadedImg, VIEWPORT_SIZE, zoom, offset.x, offset.y, mime);

      if (full.bytes > TARGET_MAX_FULL_BYTES + 50 * 1024) {
        throw new Error(`Compressed full image is still too large (${formatKb(full.bytes)}). Try a smaller image.`);
      }
      if (thumb.bytes > TARGET_MAX_THUMB_BYTES + 20 * 1024) {
        throw new Error(`Compressed thumbnail is too large (${formatKb(thumb.bytes)}).`);
      }

      const res = await fetch(`/api/characters/${characterId}/portrait`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullDataUrl: full.dataUrl,
          thumbDataUrl: thumb.dataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload portrait');
      }

      toast?.success(
        `Portrait saved (${formatKb(full.bytes)} full · ${formatKb(thumb.bytes)} avatar)`
      );
      onSaved(data.portrait_url);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to upload portrait');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExternalUrl = async () => {
    const trimmed = externalUrl.trim();
    if (!trimmed) {
      setError('Enter an https:// image URL.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/characters/${characterId}/portrait`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ externalUrl: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save portrait URL');
      }
      toast?.success('Portrait URL saved');
      onSaved(data.portrait_url);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save portrait URL');
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePortrait = async () => {
    setRemoving(true);
    setError(null);
    try {
      const res = await fetch(`/api/characters/${characterId}/portrait`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to remove portrait');
      }
      toast?.success('Portrait removed');
      onSaved(null);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to remove portrait');
    } finally {
      setRemoving(false);
    }
  };

  // Compute preview image CSS transform matching renderFramedThumbnail 1:1
  const previewStyle = (() => {
    if (!loadedImg) return undefined;
    const baseScale = Math.max(VIEWPORT_SIZE / loadedImg.naturalWidth, VIEWPORT_SIZE / loadedImg.naturalHeight);
    const dispW = loadedImg.naturalWidth * baseScale * zoom;
    const dispH = loadedImg.naturalHeight * baseScale * zoom;
    const left = (VIEWPORT_SIZE - dispW) / 2 + offset.x;
    const top = (VIEWPORT_SIZE - dispH) / 2 + offset.y;
    return {
      position: 'absolute' as const,
      width: `${dispW}px`,
      height: `${dispH}px`,
      left: `${left}px`,
      top: `${top}px`,
      maxWidth: 'none',
      pointerEvents: 'none' as const,
      userSelect: 'none' as const,
    };
  })();

  return (
    <EditModal title={`Character Art — ${characterName}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {/* Mode tabs */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn ${tab === 'upload' ? 'btn--primary' : ''}`}
            style={{ flex: 1, fontSize: '0.82rem', padding: '7px 12px' }}
            onClick={() => { setTab('upload'); setError(null); }}
          >
            📤 Upload Image
          </button>
          <button
            type="button"
            className={`btn ${tab === 'url' ? 'btn--primary' : ''}`}
            style={{ flex: 1, fontSize: '0.82rem', padding: '7px 12px' }}
            onClick={() => { setTab('url'); setError(null); }}
          >
            🔗 Paste Image URL
          </button>
        </div>

        {tab === 'upload' && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={e => {
                handleSelectFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {!loadedImg ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setDropActive(true); }}
                onDragLeave={() => setDropActive(false)}
                onDrop={e => {
                  e.preventDefault();
                  setDropActive(false);
                  handleSelectFile(e.dataTransfer.files?.[0]);
                }}
                style={{
                  border: `2px dashed ${dropActive ? 'var(--theme-color, #8b5cf6)' : 'var(--border-color)'}`,
                  background: dropActive ? 'rgba(139, 92, 246, 0.1)' : 'var(--bg-secondary)',
                  borderRadius: 'var(--radius-md)',
                  padding: '32px 16px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s, background 0.15s',
                }}
              >
                <div style={{ fontSize: '1.8rem', marginBottom: 6 }}>🖼️</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Drop character art here or click to browse
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  PNG, JPEG, WebP, or GIF up to 10 MB · Auto-compressed to WebP
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                {/* Interactive square avatar cropper */}
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                  Drag &amp; zoom to frame your <strong>avatar &amp; Discord thumbnail</strong>.
                  <br />
                  <span style={{ color: 'var(--text-muted)' }}>
                    Full uncropped art (up to 1024px) is preserved for the lightbox view.
                  </span>
                </div>

                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    position: 'relative',
                    width: VIEWPORT_SIZE,
                    height: VIEWPORT_SIZE,
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    border: '2px solid var(--theme-color, var(--color-accent))',
                    background: '#0d0d12',
                    cursor: dragging ? 'grabbing' : 'grab',
                    touchAction: 'none',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                  }}
                >
                  {previewObjectUrl && (
                    <img src={previewObjectUrl} alt="Crop preview" style={previewStyle} draggable={false} />
                  )}
                  {/* Subtle rule-of-thirds guide */}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                      backgroundImage:
                        'linear-gradient(to right, transparent 33.2%, rgba(255,255,255,0.12) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.12) 66.6%, transparent 66.8%), ' +
                        'linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,0.12) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.12) 66.6%, transparent 66.8%)',
                    }}
                  />
                </div>

                {/* Zoom slider + change file */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', maxWidth: 280 }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', minWidth: 38 }}>Zoom</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={e => handleZoomChange(parseFloat(e.target.value))}
                    style={{ flex: 1 }}
                    aria-label="Zoom thumbnail"
                  />
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', minWidth: 36, textAlign: 'right' }}>
                    {zoom.toFixed(1)}×
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose Different File
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                    onClick={() => {
                      setZoom(1);
                      setOffset({ x: 0, y: 0 });
                    }}
                  >
                    Reset Framing
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'url' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label htmlFor="portrait-external-url" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                Direct Image URL (https://...)
              </label>
              <input
                id="portrait-external-url"
                type="url"
                className="input"
                value={externalUrl}
                onChange={e => setExternalUrl(e.target.value)}
                placeholder="https://example.com/character-art.png"
              />
            </div>
            {/^https?:\/\/.+/i.test(externalUrl.trim()) && (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <img
                  src={externalUrl.trim()}
                  alt="URL preview"
                  style={{
                    width: 120,
                    height: 120,
                    objectFit: 'cover',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                  }}
                />
              </div>
            )}
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Tip: Uploading an image is faster and never breaks if an external host deletes or expires the link.
            </div>
          </div>
        )}

        {error && (
          <div style={{
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.45)',
            color: '#fca5a5',
            fontSize: '0.78rem',
          }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4 }}>
          {currentPortraitUrl ? (
            <button
              type="button"
              className="btn btn--danger"
              style={{ fontSize: '0.78rem', padding: '7px 12px' }}
              disabled={saving || removing}
              onClick={handleRemovePortrait}
            >
              {removing ? 'Removing…' : 'Remove Art'}
            </button>
          ) : (
            <div />
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose} disabled={saving || removing}>
              Cancel
            </button>
            {tab === 'upload' ? (
              <button
                type="button"
                className="btn btn--primary"
                disabled={!loadedImg || saving || removing}
                onClick={handleSaveUpload}
              >
                {saving ? 'Saving…' : 'Save Portrait'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                disabled={!externalUrl.trim() || saving || removing}
                onClick={handleSaveExternalUrl}
              >
                {saving ? 'Saving…' : 'Save URL'}
              </button>
            )}
          </div>
        </div>
      </div>
    </EditModal>
  );
}
