import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Upload,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { adminRecordMediaUpload } from '../../services/firestoreService';
import type { MediaSection, PaymentScreenshotDoc } from '../../types';
import { uploadMediaToGoogleDrive } from '../../utils/driveUpload';
import { formatNpr, formatTimestamp } from '../../utils/format';
import { firestoreBytesToImageUrl } from '../../utils/imageCompress';

export function DriveUploadButton({
  section,
  accept = 'image/*',
  label = 'Upload to Drive',
  uploadedBy,
  onUploaded,
  onToast,
}: {
  section: MediaSection;
  accept?: string;
  label?: string;
  uploadedBy: string;
  onUploaded: (url: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setProgress(5);
    try {
      const res = await uploadMediaToGoogleDrive(file, section, setProgress);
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
      onUploaded(res.downloadUrl);
      onToast('success', `${res.fileName} uploaded to Google Drive!`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setUploading(false);
      setProgress(0);
      e.target.value = '';
    }
  };

  return (
    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1C2130] border border-[#282E42] hover:border-[#F59E0B] text-xs font-semibold text-[#F59E0B] cursor-pointer whitespace-nowrap shrink-0 transition-colors">
      {uploading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Upload className="w-3.5 h-3.5" />
      )}
      <span>{uploading ? `${progress}%` : label}</span>
      <input type="file" accept={accept} onChange={handleFile} className="hidden" disabled={uploading} />
    </label>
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
