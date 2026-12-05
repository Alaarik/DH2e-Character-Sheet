import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Works from both server/ (tsx dev) and dist/server/ (compiled production)
const REPO_ROOT = path.basename(path.dirname(__dirname)) === 'dist'
  ? path.resolve(__dirname, '..', '..')
  : path.resolve(__dirname, '..');

export const PORTRAITS_DIR = path.join(REPO_ROOT, 'data', 'uploads', 'portraits');
export const MAX_FULL_BYTES = 550 * 1024;   // 550 KB hard cap on compressed full art
export const MAX_THUMB_BYTES = 100 * 1024;  // 100 KB hard cap on compressed 256x256 thumb

fs.mkdirSync(PORTRAITS_DIR, { recursive: true });

export type AllowedImageExt = 'webp' | 'jpg' | 'png';

/**
 * Inspect real binary magic bytes so spoofed MIME types, SVGs, HTML, or scripts are always rejected.
 */
export function detectImageExt(buf: Buffer): AllowedImageExt | null {
  if (buf.length < 12) return null;

  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'webp';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }

  return null;
}

/**
 * Decode a base64 data URL (data:image/...;base64,...) and enforce size + magic-byte validation.
 */
export function decodeAndValidateImageDataUrl(
  dataUrl: unknown,
  maxBytes: number,
  label: string
): { buffer: Buffer; ext: AllowedImageExt } {
  if (typeof dataUrl !== 'string') {
    throw new Error(`${label} image is required.`);
  }
  const match = dataUrl.match(/^data:image\/(webp|jpeg|jpg|png);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error(`${label} must be a valid WebP, JPEG, or PNG image.`);
  }

  const base64Payload = match[2].replace(/\s+/g, '');
  // Fast pre-check before allocating full decoded buffer
  const approxBytes = Math.floor((base64Payload.length * 3) / 4);
  if (approxBytes > maxBytes + 16) {
    throw new Error(`${label} exceeds the maximum size of ${Math.round(maxBytes / 1024)} KB.`);
  }

  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error(`${label} exceeds the maximum size of ${Math.round(maxBytes / 1024)} KB.`);
  }

  const ext = detectImageExt(buffer);
  if (!ext) {
    throw new Error(`${label} failed image format verification (only WebP, JPEG, and PNG are allowed).`);
  }

  return { buffer, ext };
}

/**
 * Write both full art and thumbnail to disk using a deterministic content hash filename.
 * Returns the relative public URL for the full art (e.g. /uploads/portraits/char_12_a8f3b2c1d0e9.webp).
 */
export function savePortraitPair(
  charId: number,
  fullBuf: Buffer,
  fullExt: AllowedImageExt,
  thumbBuf: Buffer,
  thumbExt: AllowedImageExt
): string {
  // Always use the same extension for both so thumb URL is deterministically derivable
  if (fullExt !== thumbExt) {
    throw new Error('Full image and thumbnail formats must match.');
  }

  fs.mkdirSync(PORTRAITS_DIR, { recursive: true });
  const hash = crypto
    .createHash('sha256')
    .update(fullBuf)
    .update(thumbBuf)
    .digest('hex')
    .slice(0, 12);

  const baseName = `char_${charId}_${hash}`;
  const fullPath = path.join(PORTRAITS_DIR, `${baseName}.${fullExt}`);
  const thumbPath = path.join(PORTRAITS_DIR, `${baseName}_thumb.${thumbExt}`);

  // Atomic write via temp file + rename so partially-written files are never served
  const tmpSuffix = `.tmp_${process.pid}_${Date.now()}`;
  fs.writeFileSync(fullPath + tmpSuffix, fullBuf);
  fs.renameSync(fullPath + tmpSuffix, fullPath);

  fs.writeFileSync(thumbPath + tmpSuffix, thumbBuf);
  fs.renameSync(thumbPath + tmpSuffix, thumbPath);

  return `/uploads/portraits/${baseName}.${fullExt}`;
}

const LOCAL_PORTRAIT_RE = /^\/uploads\/portraits\/(char_(\d+)_[a-f0-9]{12})\.(webp|jpg|png)$/;

export function isLocalPortraitUrl(url: string | null | undefined): boolean {
  return Boolean(url && LOCAL_PORTRAIT_RE.test(url.trim()));
}

/**
 * Validate a portrait_url submitted via character create/update routes:
 * - null / '' -> null
 * - local /uploads/portraits/char_<id>_<hash>.<ext> -> only allowed if <id> matches charId (prevents cross-character IDOR)
 * - external URL -> must be valid http:// or https:// (blocks javascript:, data:, etc.)
 */
export function sanitizePortraitUrlForCharacter(raw: unknown, charId?: number): string | null {
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new Error('Invalid portrait_url value.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const localMatch = trimmed.match(LOCAL_PORTRAIT_RE);
  if (localMatch) {
    const ownerCharId = parseInt(localMatch[2], 10);
    if (charId !== undefined && ownerCharId !== charId) {
      throw new Error('Cannot reference another character\'s uploaded portrait.');
    }
    return trimmed;
  }

  return validateExternalPortraitUrl(trimmed);
}

/**
 * Safely delete a locally uploaded portrait and its matching `_thumb` file.
 * Ignores external URLs, rejects path traversal via strict regex, and optionally enforces charId ownership.
 */
export function deletePortraitFiles(portraitUrl: string | null | undefined, expectedCharId?: number): void {
  if (!portraitUrl) return;
  const match = portraitUrl.trim().match(LOCAL_PORTRAIT_RE);
  if (!match) return;

  const [, baseName, ownerIdStr, ext] = match;
  if (expectedCharId !== undefined && parseInt(ownerIdStr, 10) !== expectedCharId) {
    return;
  }
  const fullPath = path.join(PORTRAITS_DIR, `${baseName}.${ext}`);
  const thumbPath = path.join(PORTRAITS_DIR, `${baseName}_thumb.${ext}`);

  for (const filePath of [fullPath, thumbPath]) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (err) {
      console.error(`[PortraitStorage] Failed to delete ${filePath}:`, err);
    }
  }
}

/**
 * Validate an external portrait URL (must be http:// or https://, <= 2048 chars).
 */
export function validateExternalPortraitUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Image URL is required.');
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Image URL must be between 1 and 2048 characters.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid http:// or https:// image URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// image URLs are allowed.');
  }
  return trimmed;
}
