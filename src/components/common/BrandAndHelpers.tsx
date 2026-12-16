import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  Lock,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  DEFAULT_DATABASE_ID,
  GOOGLE_OAUTH_CLIENT_ID,
  OFFICIAL_ESEWA_QR_URL,
} from '../../config/firebase';
import {
  extractDriveFileId,
  getDriveImageUrl,
  normalizeExternalUrl,
  resolvePlayableVideoUrl,
  safeExternalUrl,
} from '../../utils/format';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:w-full sm:max-w-md z-[90] flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm font-medium transition-all ${
            t.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-700 text-emerald-50'
              : t.type === 'error'
                ? 'bg-rose-950/95 border-rose-700 text-rose-50'
                : 'bg-slate-900/95 border-slate-700 text-slate-50'
          }`}
        >
          <span className="leading-snug break-words min-w-0">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="shrink-0 opacity-75 hover:opacity-100 p-0.5"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  dark = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  dark?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  const validSrc = (() => {
    if (!src || typeof src !== 'string') return null;
    const trimmed = src.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:')) {
      return trimmed;
    }
    const normalized = normalizeExternalUrl(trimmed);
    if (!normalized) return null;
    if (/drive\.google\.com/i.test(normalized)) {
      const fileId = extractDriveFileId(normalized);
      if (fileId) return getDriveImageUrl(fileId);
    }
    return normalized;
  })();

  useEffect(() => {
    setFailed(false);
  }, [validSrc]);

  if (!validSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 select-none ${
          dark
            ? 'bg-gradient-to-br from-[#1C2130] to-[#131620] text-slate-400 border border-[#282E42]'
            : 'bg-gradient-to-br from-[#EBF0F7] to-[#F4F7FB] text-slate-500 border border-[#E2E8F0]'
        } ${className}`}
      >
        <Gamepad2 className="w-6 h-6 opacity-70" />
        {fallbackLabel && (
          <span className="text-[11px] font-medium px-2 text-center line-clamp-1">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function OfficialEsewaQrCard({
  esewaNumber,
  amount,
  onCopy,
}: {
  esewaNumber: string;
  amount?: number;
  onCopy: (msg: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleCopy = async () => {
    if (!esewaNumber) return;
    try {
      await navigator.clipboard.writeText(esewaNumber);
      setCopied(true);
      onCopy('eSewa number copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopy('Could not copy eSewa number.');
    }
  };

  const handleDownloadQr = async () => {
    setDownloading(true);
    try {
      const resp = await fetch(OFFICIAL_ESEWA_QR_URL, { mode: 'cors' });
      if (!resp.ok) throw new Error('QR download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bibek-topup-esewa-qr.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onCopy('Official eSewa QR downloaded.');
    } catch {
      const a = document.createElement('a');
      a.href = OFFICIAL_ESEWA_QR_URL;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = 'bibek-topup-esewa-qr.jpg';
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#60BB46]/35 bg-[#60BB46]/5 p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#2d751b]">
            OFFICIAL ESEWA QR PAYMENT
          </p>
          <p className="text-sm font-bold text-[#0F172A] mt-0.5">
            Scan & Pay via eSewa App
          </p>
        </div>
        {typeof amount === 'number' && amount > 0 && (
          <div className="text-right">
            <span className="text-xs text-[#475569] block">Payable</span>
            <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
              NPR {amount.toLocaleString('en-NP')}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="w-44 h-44 shrink-0 rounded-xl bg-white p-2 border border-[#E2E8F0] shadow-xs flex items-center justify-center overflow-hidden">
          <SafeImage
            src={OFFICIAL_ESEWA_QR_URL}
            alt="Official eSewa QR Code for Bibek Topup Center"
            className="w-full h-full object-contain"
            fallbackLabel="eSewa QR"
          />
        </div>

        <div className="flex-1 w-full space-y-3">
          <div className="rounded-lg bg-white border border-[#E2E8F0] p-3">
            <span className="text-xs font-medium text-[#475569] block">
              Official eSewa ID / Number
            </span>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
                {esewaNumber || 'Not configured'}
              </span>
              {esewaNumber && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#60BB46] text-white text-xs font-semibold hover:bg-[#52a63b] transition-colors whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadQr}
            disabled={downloading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#60BB46] text-[#2d751b] bg-white hover:bg-[#60BB46]/10 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Preparing QR...' : 'Download eSewa QR'}
          </button>

          <p className="text-xs text-[#475569] leading-relaxed flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0284C7]" />
            <span>
              Your payment screenshot is stored privately for admin verification only.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

export function VideoPlayerModal({
  title,
  rawUrl,
  onClose,
}: {
  title: string;
  rawUrl: string;
  onClose: () => void;
}) {
  const resolved = resolvePlayableVideoUrl(rawUrl);
  const safeDirect = resolved.kind === 'direct' ? safeExternalUrl(resolved.url) : null;
  const driveId = /drive\.google\.com|drive\.usercontent\.google\.com/i.test(rawUrl)
    ? extractDriveFileId(rawUrl)
    : null;
  const safeExternal =
    (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null) ||
    safeExternalUrl(resolved.url) ||
    normalizeExternalUrl(rawUrl);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoFailed(false);
  }, [rawUrl]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-[#131620] border border-[#282E42] rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#282E42]">
          <h3 className="text-sm sm:text-base font-semibold text-[#F8FAFC] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1C2130] transition-colors"
            aria-label="Close video player"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 bg-[#090B10]">
          {safeDirect && !videoFailed ? (
            <video
              src={safeDirect}
              controls
              autoPlay
              playsInline
              onError={() => setVideoFailed(true)}
              className="w-full max-h-[70vh] rounded-xl bg-black"
            >
              Your browser does not support HTML5 video playback.
            </video>
          ) : (
            <div className="py-12 px-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#1C2130] border border-[#282E42] mx-auto flex items-center justify-center text-[#F59E0B]">
                <Play className="w-7 h-7" />
              </div>
              <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
                {videoFailed
                  ? 'Inline playback is unavailable for this video format. Open it directly in a new tab to watch.'
                  : `This video is hosted externally (${resolved.kind === 'youtube' ? 'YouTube' : 'External link'}). Open it safely in a new tab to watch.`}
              </p>
              {safeExternal ? (
                <a
                  href={safeExternal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] font-semibold text-sm hover:bg-amber-400 transition-colors"
                >
                  <span>Watch Video</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <p className="text-xs text-rose-400">Invalid video URL.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function FirebaseSetupNotice() {
  return (
    <div className="min-h-screen bg-[#090B10] text-[#F8FAFC] flex items-center justify-center p-6">
      <div className="max-w-2xl w-full rounded-2xl bg-[#131620] border border-[#282E42] p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center text-[#F59E0B] shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              Firebase Web SDK Configuration Required
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1 leading-relaxed">
              <strong className="text-[#F8FAFC]">BIBEK TOPUP CENTER</strong> connects live to your Firebase Spark backend (<code className="font-mono text-amber-400">bibek-topup-center</code>). Add your Firebase Web SDK keys to your environment variables to enable Auth and Firestore real-time sync.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-4 space-y-2">
          <p className="text-xs font-semibold text-[#F59E0B]">
            Required Environment Variables (.env / AI Studio Secrets)
          </p>
          <pre className="font-mono text-xs text-slate-300 overflow-x-auto leading-relaxed">
{`VITE_FIREBASE_API_KEY="your-web-api-key"
VITE_FIREBASE_AUTH_DOMAIN="bibek-topup-center.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="bibek-topup-center"
VITE_FIREBASE_STORAGE_BUCKET="bibek-topup-center.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="574702709707"
VITE_FIREBASE_APP_ID="1:574702709707:web:..."
VITE_FIREBASE_DATABASE_ID="${DEFAULT_DATABASE_ID}"
VITE_GOOGLE_OAUTH_CLIENT_ID="${GOOGLE_OAUTH_CLIENT_ID}"`}
          </pre>
        </div>

        <div className="flex items-start gap-3 rounded-xl bg-[#1C2130] border border-[#282E42] p-4 text-xs text-[#94A3B8]">
          <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
          <span>
            After setting <code className="font-mono text-slate-200">VITE_FIREBASE_API_KEY</code> and <code className="font-mono text-slate-200">VITE_FIREBASE_APP_ID</code> in your environment, reload the preview to connect immediately.
          </span>
        </div>
      </div>
    </div>
  );
}
