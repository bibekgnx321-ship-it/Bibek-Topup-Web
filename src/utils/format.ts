import type { Timestamp } from 'firebase/firestore';

export function formatNpr(amount: number | undefined | null): string {
  const num = typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount) : 0;
  return `NPR ${num.toLocaleString('en-NP')}`;
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'Just now';
  try {
    const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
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
  const clean = rawUrl.trim();
  const driveId = extractDriveFileId(clean);
  if (driveId) {
    return { kind: 'direct', url: getDriveVideoUrl(driveId) };
  }
  if (/youtube\.com|youtu\.be/i.test(clean) || /^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    const ytUrl = /^[a-zA-Z0-9_-]{11}$/.test(clean)
      ? `https://www.youtube.com/watch?v=${clean}`
      : clean;
    return { kind: 'youtube', url: ytUrl };
  }
  if (
    /\.(mp4|webm|ogg|mov)(\?|$)/i.test(clean) ||
    clean.includes('firebasestorage.googleapis.com') ||
    clean.includes('drive.usercontent.google.com')
  ) {
    return { kind: 'direct', url: clean };
  }
  return { kind: 'external', url: clean };
}

export function normalizePhoneToE164(dialCode: string, rawPhone: string): string {
  const trimmed = rawPhone.trim().replace(/[\s()-]/g, '');
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/[^0-9]/g, '');
  }
  const cleanDial = dialCode.startsWith('+')
    ? '+' + dialCode.slice(1).replace(/[^0-9]/g, '')
    : '+' + dialCode.replace(/[^0-9]/g, '');
  const cleanLocal = trimmed.replace(/[^0-9]/g, '').replace(/^0+/, '');
  return `${cleanDial}${cleanLocal}`;
}

export function maskFallbackEmail(userId: string): string {
  return `phone_${userId.slice(0, 8)}@bibektopup.local`;
}
