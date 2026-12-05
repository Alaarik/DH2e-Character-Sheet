/**
 * Client-side portrait helpers:
 *  - Derives the 256x256 `_thumb` URL for locally uploaded portraits
 *  - Compresses uploaded character art into a WebP (or JPEG fallback) pair:
 *      1) Full art (max 1024px longest edge, <= 500 KB) for the lightbox
 *      2) Framed square thumbnail (256x256, <= 80 KB) for cards, header & Discord embeds
 */

export const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw input limit
export const TARGET_MAX_FULL_BYTES = 500 * 1024;      // 500 KB (server hard cap 550 KB)
export const TARGET_MAX_THUMB_BYTES = 80 * 1024;      // 80 KB (server hard cap 100 KB)
export const FULL_MAX_DIMENSION = 1024;
export const THUMB_SIZE = 256;

const LOCAL_PORTRAIT_RE = /^(\/uploads\/portraits\/char_\d+_[a-f0-9]{12})\.(webp|jpg|png)$/;

/**
 * Returns the 256x256 thumbnail URL for a locally hosted portrait, or the original URL for external links.
 */
export function getPortraitThumbUrl(portraitUrl: string | null | undefined): string | null {
  if (!portraitUrl) return null;
  const trimmed = portraitUrl.trim();
  if (!trimmed) return null;
  const match = trimmed.match(LOCAL_PORTRAIT_RE);
  if (match) {
    return `${match[1]}_thumb.${match[2]}`;
  }
  return trimmed;
}

/**
 * Returns the full-resolution URL for a portrait (stripping `_thumb` if accidentally passed).
 */
export function getPortraitFullUrl(portraitUrl: string | null | undefined): string | null {
  if (!portraitUrl) return null;
  const trimmed = portraitUrl.trim();
  if (!trimmed) return null;
  return trimmed.replace(
    /^(\/uploads\/portraits\/char_\d+_[a-f0-9]{12})_thumb\.(webp|jpg|png)$/,
    '$1.$2'
  );
}

let cachedPreferredMime: 'image/webp' | 'image/jpeg' | null = null;

/**
 * Detects whether this browser supports encoding WebP via canvas.toDataURL.
 * Falls back to JPEG if WebP encoding isn't supported.
 */
export function getPreferredPortraitMime(): 'image/webp' | 'image/jpeg' {
  if (cachedPreferredMime) return cachedPreferredMime;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 2;
    testCanvas.height = 2;
    const url = testCanvas.toDataURL('image/webp', 0.8);
    cachedPreferredMime = url.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedPreferredMime = 'image/jpeg';
  }
  return cachedPreferredMime;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

function encodeCanvasUnderLimit(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  maxBytes: number,
  startQuality: number
): { dataUrl: string; bytes: number } {
  const qualities = [startQuality, 0.74, 0.64, 0.54, 0.44, 0.35];
  let bestUrl = '';
  let bestBytes = Infinity;

  for (const q of qualities) {
    const url = canvas.toDataURL(mime, q);
    const bytes = estimateDataUrlBytes(url);
    bestUrl = url;
    bestBytes = bytes;
    if (bytes <= maxBytes) {
      return { dataUrl: url, bytes };
    }
  }
  return { dataUrl: bestUrl, bytes: bestBytes };
}

/**
 * Render the uncropped full character art scaled to fit within 1024x1024.
 * If an unusually noisy image still exceeds the byte target at lower quality, steps max dimension down (1024 -> 800 -> 640).
 */
export function renderFullArt(
  img: HTMLImageElement,
  mime: 'image/webp' | 'image/jpeg'
): { dataUrl: string; bytes: number; width: number; height: number } {
  const maxDims = [FULL_MAX_DIMENSION, 800, 640];
  let best = { dataUrl: '', bytes: Infinity, width: 1, height: 1 };

  for (const maxDim of maxDims) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#111116';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const encoded = encodeCanvasUnderLimit(canvas, mime, TARGET_MAX_FULL_BYTES, 0.84);
    best = { ...encoded, width, height };
    if (encoded.bytes <= TARGET_MAX_FULL_BYTES) {
      return best;
    }
  }
  return best;
}

/**
 * Render the framed 256x256 square thumbnail matching the interactive crop viewport 1:1.
 */
export function renderFramedThumbnail(
  img: HTMLImageElement,
  viewportSize: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
  mime: 'image/webp' | 'image/jpeg'
): { dataUrl: string; bytes: number } {
  const baseScale = Math.max(viewportSize / img.naturalWidth, viewportSize / img.naturalHeight);
  const displayScale = baseScale * zoom;
  const dispW = img.naturalWidth * displayScale;
  const dispH = img.naturalHeight * displayScale;

  const imgLeft = (viewportSize - dispW) / 2 + offsetX;
  const imgTop = (viewportSize - dispH) / 2 + offsetY;

  const sx = -imgLeft / displayScale;
  const sy = -imgTop / displayScale;
  const sw = viewportSize / displayScale;
  const sh = viewportSize / displayScale;

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#111116';
    ctx.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, THUMB_SIZE, THUMB_SIZE);

  return encodeCanvasUnderLimit(canvas, mime, TARGET_MAX_THUMB_BYTES, 0.82);
}

export function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
