import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { auth } from '../../config/firebase';
import { adminRecordMediaUpload } from '../../services/firestoreService';
import type { MediaSection, PaymentScreenshotDoc } from '../../types';
import {
  DriveAuthError,
  hasValidDriveToken,
  requestDriveAccessToken,
  subscribeDriveToken,
  uploadMediaToGoogleDrive,
} from '../../utils/driveUpload';
import { formatNpr, formatTimestamp } from '../../utils/format';
import {
  compressImageWithLimit,
  firestoreBytesToImageUrl,
} from '../../utils/imageCompress';
import { SafeImage } from '../common/BrandAndHelpers';

const DIRECT_IMAGE_LIMITS: Record<MediaSection, { maxBytes: number; maxDim: number }> = {
  services: { maxBytes: 95 * 1024, maxDim: 512 },
  banners: { maxBytes: 160 * 1024, maxDim: 1200 },
  tutorials: { maxBytes: 120 * 1024, maxDim: 960 },
  game_ids: { maxBytes: 100 * 1024, maxDim: 1000 },
  general: { maxBytes: 140 * 1024, maxDim: 1024 },
};

export function DriveUploadButton({
  section,
  accept = 'image/*',
  label = 'Upload to Drive',
  uploadedBy,
  onUploaded,
  onToast,
  allowDirectImage = false,
}: {
  section: MediaSection;
  accept?: string;
  label?: string;
  uploadedBy: string;
  onUploaded: (url: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  allowDirectImage?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deviceInputRef = useRef<HTMLInputElement | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(() => hasValidDriveToken());
  const [connecting, setConnecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  useEffect(() => {
    return subscribeDriveToken(() => setDriveConnected(hasValidDriveToken()));
  }, []);

  const runDriveUpload = async (file: File, tokenOverride?: string) => {
    setUploading(true);
    setProgress(5);
    try {
      const res = await uploadMediaToGoogleDrive(file, section, setProgress, tokenOverride);
      setPendingFile(null);
      onUploaded(res.downloadUrl);
      try {
        await adminRecordMediaUpload({
          fileName: res.fileName,
          mediaType: res.mediaType,
          mimeType: res.mimeType,
          sizeBytes: res.sizeBytes,
          downloadUrl: res.downloadUrl,
          driveFileId: res.fileId,
          driveFolderId: res.folderId,
          driveWebViewLink: res.webViewLink,
          targetSection: section,
          uploadedBy,
        });
      } catch {
        // File is already uploaded & public on Drive; don't block the admin from using its URL
      }
      onToast('success', `${res.fileName} uploaded to Google Drive!`);
    } catch (err) {
      if (err instanceof DriveAuthError && err.code === 'token_expired') {
        setPendingFile(file);
        onToast('info', 'Google Drive session expired. Tap "Retry Drive" to reconnect.');
      } else {
        onToast('error', err instanceof Error ? err.message : 'Google Drive upload failed.');
      }
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleDriveButtonClick = () => {
    if (uploading || connecting || compressing) return;

    if (hasValidDriveToken()) {
      if (pendingFile) {
        void runDriveUpload(pendingFile);
      } else {
        fileInputRef.current?.click();
      }
      return;
    }

    // Invoke Google OAuth synchronously inside the click handler so mobile browsers allow the popup
    const tokenPromise = requestDriveAccessToken({
      loginHint: auth?.currentUser?.email || uploadedBy || undefined,
    });
    setConnecting(true);

    tokenPromise
      .then((token) => {
        setConnecting(false);
        setDriveConnected(true);
        if (pendingFile) {
          void runDriveUpload(pendingFile, token);
        } else {
          onToast('success', `Google Drive connected! Tap "${label}" again to pick your file.`);
        }
      })
      .catch((err) => {
        setConnecting(false);
        onToast('error', err instanceof Error ? err.message : 'Google Drive sign-in failed.');
      });
  };

  const handleDriveFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await runDriveUpload(file);
  };

  const handleDirectImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const limits = DIRECT_IMAGE_LIMITS[section] || DIRECT_IMAGE_LIMITS.general;
      const compressed = await compressImageWithLimit(file, limits.maxBytes, limits.maxDim);
      setPendingFile(null);
      onUploaded(compressed.previewDataUrl);
      onToast('success', `Photo attached (${Math.round(compressed.sizeBytes / 1024)} KB).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setCompressing(false);
    }
  };

  const supportsImage = accept.includes('image');
  const busy = uploading || connecting || compressing;

  const driveButtonText = uploading
    ? `${progress}%`
    : connecting
      ? 'Connecting...'
      : pendingFile
        ? 'Retry Drive'
        : driveConnected
          ? label
          : 'Connect Drive';

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      {allowDirectImage && supportsImage && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => deviceInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 hover:bg-[#F59E0B]/25 text-xs font-semibold text-[#F59E0B] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            title="Attach a compressed photo directly from your device without pop-ups"
          >
            {compressing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
            <span>{compressing ? 'Saving...' : 'From Device'}</span>
          </button>
          <input
            ref={deviceInputRef}
            type="file"
            accept="image/*"
            onChange={handleDirectImageChange}
            className="hidden"
            disabled={busy}
          />
        </>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={handleDriveButtonClick}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors ${
          driveConnected && !pendingFile
            ? 'bg-[#10B981]/10 border-[#10B981]/40 hover:border-[#10B981] text-emerald-300'
            : 'bg-[#1C2130] border-[#282E42] hover:border-[#F59E0B] text-[#F59E0B]'
        }`}
      >
        {uploading || connecting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : driveConnected ? (
          <Upload className="w-3.5 h-3.5" />
        ) : (
          <Cloud className="w-3.5 h-3.5" />
        )}
        <span>{driveButtonText}</span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        onChange={handleDriveFileChange}
        className="hidden"
        disabled={busy}
      />
    </div>
  );
}

export function MediaUrlField({
  value,
  onChange,
  section,
  uploadedBy,
  onToast,
  placeholder = 'https://...',
  accept = 'image/*',
  driveLabel = 'Drive',
  allowDirectImage = true,
}: {
  value: string;
  onChange: (next: string) => void;
  section: MediaSection;
  uploadedBy: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  placeholder?: string;
  accept?: string;
  driveLabel?: string;
  allowDirectImage?: boolean;
}) {
  const isDataImage = value.trim().startsWith('data:image/');
  const approxKb = isDataImage ? Math.max(1, Math.round((value.length * 0.75) / 1024)) : 0;
  const isImageField = accept.includes('image') && !accept.includes('video');

  return (
    <div className="space-y-2">
      <div className="flex flex-col sm:flex-row gap-2">
        {isDataImage ? (
          <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#090B10] border border-[#10B981]/40">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={value}
                alt="Attached preview"
                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-[#282E42]"
              />
              <span className="text-xs text-emerald-300 font-medium truncate">
                Device photo attached ({approxKb} KB)
              </span>
            </div>
            <button
              type="button"
              onClick={() => onChange('')}
              className="p-1 rounded-lg text-rose-400 hover:bg-[#1C2130] shrink-0"
              aria-label="Remove attached photo"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <input
            type="text"
            inputMode="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
          />
        )}

        <DriveUploadButton
          section={section}
          accept={accept}
          label={driveLabel}
          uploadedBy={uploadedBy}
          onUploaded={onChange}
          onToast={onToast}
          allowDirectImage={allowDirectImage && isImageField}
        />
      </div>

      {isDataImage && (
        <p className="text-[11px] text-[#94A3B8] leading-snug">
          Embedded directly in Firestore. If your Firebase rules only allow https:// links, remove
          this photo and use Connect Drive or paste an image URL.
        </p>
      )}

      {isImageField && value.trim() && !isDataImage && (
        <div className="flex items-center gap-2">
          <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#282E42] bg-[#090B10] shrink-0">
            <SafeImage src={value.trim()} alt="Preview" className="w-full h-full object-cover" dark />
          </div>
          <span className="text-[11px] text-[#94A3B8] truncate">Current image preview</span>
        </div>
      )}
    </div>
  );
}

export function ScreenshotThumb({
  proof,
  onClick,
}: {
  proof: PaymentScreenshotDoc;
  onClick?: () => void;
}) {
  const objectUrl = useMemo(
    () => firestoreBytesToImageUrl(proof.screenshotBlob, proof.mimeType || 'image/jpeg'),
    [proof.screenshotBlob, proof.mimeType]
  );

  useEffect(() => {
    return () => {
      if (objectUrl && objectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  if (!objectUrl) {
    return (
      <div className="w-full h-40 rounded-xl bg-[#090B10] border border-[#282E42] flex items-center justify-center text-xs text-[#94A3B8]">
        No image bytes
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative group w-full h-44 rounded-xl overflow-hidden bg-[#090B10] border border-[#282E42] hover:border-[#F59E0B] transition-colors"
    >
      <img
        src={objectUrl}
        alt={`Payment proof ${proof.trxId}`}
        className="w-full h-full object-contain"
      />
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center transition-colors">
        <span className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B10]/90 text-xs font-semibold text-[#F8FAFC]">
          <ZoomIn className="w-3.5 h-3.5 text-[#F59E0B]" />
          Zoom Proof
        </span>
      </div>
    </button>
  );
}

export function ScreenshotZoomModal({
  proof,
  onClose,
  onApprove,
  onReject,
  busy,
}: {
  proof: PaymentScreenshotDoc;
  onClose: () => void;
  onApprove?: (note: string) => void;
  onReject?: (note: string) => void;
  busy?: boolean;
}) {
  const [note, setNote] = useState(proof.adminNote || '');
  const objectUrl = useMemo(
    () => firestoreBytesToImageUrl(proof.screenshotBlob, proof.mimeType || 'image/jpeg'),
    [proof.screenshotBlob, proof.mimeType]
  );

  useEffect(() => {
    setNote(proof.adminNote || '');
  }, [proof.id, proof.adminNote]);

  useEffect(() => {
    return () => {
      if (objectUrl && objectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Private Payment Screenshot"
    >
      <div className="bg-[#131620] border border-[#282E42] rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#F8FAFC]">
              Private Proof · <span className="font-mono text-[#F59E0B]">{proof.trxId}</span>
            </h3>
            <p className="text-xs text-[#94A3B8]">
              {proof.userName} ({proof.userPhone || proof.userEmail}) · {formatNpr(proof.amount)} ·{' '}
              {Math.round((proof.sizeBytes || 0) / 1024)} KB
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-2 flex items-center justify-center">
          {objectUrl ? (
            <img
              src={objectUrl}
              alt={`Proof ${proof.trxId}`}
              className="max-h-[52vh] w-auto object-contain rounded-lg"
            />
          ) : (
            <p className="py-12 text-xs text-[#94A3B8]">Screenshot image unavailable.</p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-[#090B10] border border-[#282E42] rounded-xl p-3">
          <div>
            <span className="text-[#94A3B8] block">Method</span>
            <span className="font-semibold text-[#F8FAFC]">{proof.method}</span>
          </div>
          <div>
            <span className="text-[#94A3B8] block">Status</span>
            <span className="font-semibold capitalize text-[#F59E0B]">{proof.status}</span>
          </div>
          <div>
            <span className="text-[#94A3B8] block">Submitted</span>
            <span className="text-[#F8FAFC]">{formatTimestamp(proof.createdAt)}</span>
          </div>
          {proof.gameName && (
            <div className="col-span-2 sm:col-span-3 pt-1 border-t border-[#282E42]">
              <span className="text-[#94A3B8]">Order: </span>
              <span className="text-[#F8FAFC] font-semibold">
                {proof.gameName} — {proof.productName} (UID: {proof.playerId})
              </span>
            </div>
          )}
        </div>

        {proof.status === 'pending' && onApprove && onReject && (
          <div className="space-y-3 pt-1">
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional admin note (max 300 chars)..."
              className="w-full px-3.5 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
            />
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => onApprove(note)}
                className="flex-1 py-2.5 rounded-xl bg-[#10B981] text-[#090B10] text-xs font-bold hover:bg-emerald-400 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Verify & Approve</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onReject(note)}
                className="flex-1 py-2.5 rounded-xl bg-[#E11D48] text-white text-xs font-bold hover:bg-rose-600 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                <span>Reject</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
