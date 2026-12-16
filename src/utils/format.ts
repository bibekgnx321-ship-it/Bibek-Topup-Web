import type { Timestamp } from 'firebase/firestore';

export function formatNpr(amount: number | undefined | null): string {
  const num = typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount) : 0;
  return `NPR ${num.toLocaleString('en-NP')}`;
}

export function formatTimestamp(ts?: Timestamp | number | null): string {
  if (ts === null || ts === undefined) return 'Just now';
  try {
    const date =
      typeof ts === 'number' && Number.isFinite(ts)
        ? new Date(ts)
        : typeof ts === 'object' && typeof ts.toDate === 'function'
          ? ts.toDate()
          : new Date();
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '—';
  }
}

export function isWithinLastDays(ts: Timestamp | null | undefined, days: number): boolean {
  if (!ts || typeof ts.toDate !== 'function') return false;
  const now = Date.now();
  const time = ts.toDate().getTime();
  return now - time <= days * 24 * 60 * 60 * 1000;
}

export function sanitizeTrxId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function sanitizeTrxDocId(rawTrx: string): string {
  const cleanTrx = sanitizeTrxId(rawTrx);
  return 'trx_' + cleanTrx.replace(/[^A-Za-z0-9_-]/g, '_');
}

export function safeExternalUrl(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeExternalUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return safeExternalUrl(trimmed);
  }
  if (!trimmed.includes('.')) return null;
  return safeExternalUrl(`https://${trimmed}`);
}

export function normalizeOptionalMediaUrl(
  raw: string | undefined | null,
  fieldLabel = 'URL'
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  const normalized = normalizeExternalUrl(trimmed);
  if (!normalized) {
    throw new Error(`Please enter a valid ${fieldLabel} starting with https://.`);
  }
  return normalized;
}

export function buildWhatsAppUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return safeExternalUrl(trimmed);
  }
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

export function extractDriveFileId(url: string | undefined | null): string | null {
  if (!url) return null;
  const patterns = [
    /\/d\/([a-zA-Z0-9_-]{15,})/,
    /[?&]id=([a-zA-Z0-9_-]{15,})/,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{15,})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m && m[1]) return m[1];
  }
  return null;
}

export function getDriveImageUrl(fileId: string): string {
  return `https://lh3.googleusercontent.com/d/${fileId}=s1600`;
}

export function getDriveVideoUrl(fileId: string): string {
  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
}

export function resolvePlayableVideoUrl(rawUrl: string): {
  kind: 'direct' | 'youtube' | 'external';
  url: string;
} {
  const clean = (rawUrl || '').trim();
  if (!clean) return { kind: 'external', url: '' };

  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return { kind: 'youtube', url: `https://www.youtube.com/watch?v=${clean}` };
  }

  const normalized = normalizeExternalUrl(clean);
  if (!normalized) {
    return { kind: 'external', url: '' };
  }

  if (/youtube\.com|youtu\.be/i.test(normalized)) {
    return { kind: 'youtube', url: normalized };
  }

  const driveId = /drive\.google\.com|drive\.usercontent\.google\.com/i.test(normalized)
    ? extractDriveFileId(normalized)
    : null;
  if (driveId) {
    return { kind: 'direct', url: getDriveVideoUrl(driveId) };
  }

  if (
    /\.(mp4|webm|ogg|mov)(\?|$)/i.test(normalized) ||
    normalized.includes('firebasestorage.googleapis.com')
  ) {
    return { kind: 'direct', url: normalized };
  }
  return { kind: 'external', url: normalized };
}

export function maskFallbackEmail(userId: string): string {
  return `user_${userId.slice(0, 8)}@bibektopup.local`;
}

