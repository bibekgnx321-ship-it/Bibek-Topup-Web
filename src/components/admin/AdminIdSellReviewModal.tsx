import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MailCheck,
  Play,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { useIdSellAttachments } from '../../hooks/useFirestoreData';
import { adminReviewIdSellRequest } from '../../services/firestoreService';
import type { ChatMessageDoc, IdSellAttachment, IdSellSubmission } from '../../types';
import { formatNpr, formatTimestamp } from '../../utils/format';
import {
  compressDataUrlToMaxBytes,
  firestoreBytesToDataUrl,
  firestoreBytesToImageUrl,
} from '../../utils/imageCompress';
import { VideoPlayerModal } from '../common/BrandAndHelpers';
import { ThreadChatPanel } from '../common/ThreadChatPanel';

function AttachmentPreviewCard({
  att,
  onZoomImage,
}: {
  att: IdSellAttachment;
  onZoomImage: (url: string, label: string) => void;
}) {
  const objectUrl = useMemo(
    () => firestoreBytesToImageUrl(att.mediaBlob, att.mimeType || 'image/jpeg'),
    [att.mediaBlob, att.mimeType]
  );

  useEffect(() => {
    return () => {
      if (objectUrl && objectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  if (att.kind === 'id_video') {
    return (
      <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-2.5 space-y-1.5">
        <span className="text-[11px] font-bold text-[#F59E0B] block">
          Uploaded Video Clip ({Math.round((att.sizeBytes || 0) / 1024)} KB)
        </span>
        {objectUrl ? (
          <video src={objectUrl} controls className="w-full max-h-48 rounded-lg bg-black" />
        ) : (
          <p className="text-xs text-[#94A3B8]">Video unavailable</p>
        )}
      </div>
    );
  }

  const label = att.kind === 'gmail_bind' ? 'Gmail Bind Proof' : 'Free Fire ID Screenshot';

  return (
    <button
      type="button"
      onClick={() => objectUrl && onZoomImage(objectUrl, label)}
      className={`group relative rounded-xl overflow-hidden border bg-[#090B10] h-32 ${
        att.kind === 'gmail_bind'
          ? 'border-[#10B981]'
          : 'border-[#282E42] hover:border-[#F59E0B]'
      }`}
    >
      {objectUrl ? (
        <img src={objectUrl} alt={label} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-[#94A3B8]">
          No image
        </div>
      )}
      <span
        className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold ${
          att.kind === 'gmail_bind'
            ? 'bg-[#10B981] text-[#090B10]'
            : 'bg-black/75 text-white'
        }`}
      >
        {label}
      </span>
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
        <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100" />
      </div>
    </button>
  );
}

export function AdminIdSellReviewModal({
  submission,
  fallbackAttachments,
  fallbackMessages,
  adminUid,
  adminName,
  onClose,
  onToast,
}: {
  submission: IdSellSubmission;
  fallbackAttachments?: IdSellAttachment[];
  fallbackMessages?: ChatMessageDoc[];
  adminUid: string;
  adminName: string;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const { attachments, loading } = useIdSellAttachments(
    submission.id,
    submission.storageMode,
    fallbackAttachments
  );
  const [adminNote, setAdminNote] = useState(submission.adminNote || '');
  const [publishToMarket, setPublishToMarket] = useState(!submission.publishedListingId);
  const [listedPrice, setListedPrice] = useState(String(submission.askingPrice || ''));
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState<{ url: string; label: string } | null>(null);
  const [videoModalUrl, setVideoModalUrl] = useState<string | null>(null);

  useEffect(() => {
    setAdminNote(submission.adminNote || '');
    setListedPrice(String(submission.askingPrice || ''));
    setPublishToMarket(!submission.publishedListingId);
  }, [submission.id]);

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    const shouldPublish = decision === 'approved' && publishToMarket && !submission.publishedListingId;
    const parsedListedPrice = Number(listedPrice);
    if (shouldPublish && (!Number.isFinite(parsedListedPrice) || parsedListedPrice < 50)) {
      onToast('error', 'Please enter a valid storefront listing price (minimum NPR 50).');
      return;
    }

    setBusy(true);
    try {
      let idShowcaseDataUrls: string[] = [];
      if (shouldPublish) {
        const rawUrls = attachments
          .filter((a) => a.kind === 'id_screenshot')
          .map((a) => firestoreBytesToDataUrl(a.mediaBlob, a.mimeType || 'image/jpeg'))
          .filter((u): u is string => Boolean(u));
        idShowcaseDataUrls = await Promise.all(
          rawUrls.map((u) => compressDataUrlToMaxBytes(u, 110 * 1024, 1024))
        );
      }

      const publishedId = await adminReviewIdSellRequest({
        requestId: submission.id,
        storageMode: submission.storageMode,
        decision,
        adminNote,
        publishToMarket: shouldPublish,
        listedPrice: shouldPublish ? Math.round(parsedListedPrice) : submission.askingPrice,
        showcaseImageDataUrls: idShowcaseDataUrls,
      });

      if (decision === 'approved') {
        onToast(
          'success',
          publishedId
            ? 'Submission approved and published live to ID Market!'
            : 'Submission approved!'
        );
      } else {
        onToast('info', 'Submission marked as rejected.');
      }
      onClose();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Review ${submission.title}`}
    >
      <div className="bg-[#131620] border border-[#282E42] rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#131620] border-b border-[#282E42] px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#F59E0B]">{submission.gameName}</p>
            <h3 className="text-base font-bold text-[#F8FAFC] truncate">{submission.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Details, Pricing, Screenshots, Approval Actions */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[#94A3B8] block">Preferred Rate</span>
                <span className="font-mono text-sm font-bold text-[#10B981]">
                  {formatNpr(submission.askingPrice)}
                </span>
              </div>
              <div>
                <span className="text-[#94A3B8] block">Last Price</span>
                <span className="font-mono text-sm font-bold text-[#F59E0B]">
                  {formatNpr(submission.lastPrice)}
                </span>
              </div>
              <div>
                <span className="text-[#94A3B8] block">Rank / Level</span>
                <span className="font-semibold text-[#F8FAFC]">
                  {submission.rank || '—'} / Lv.{submission.level || '—'}
                </span>
              </div>
              <div>
                <span className="text-[#94A3B8] block">Status</span>
                <span className="font-bold capitalize text-[#F59E0B]">{submission.status}</span>
              </div>
            </div>

            <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-3.5 text-xs space-y-1 text-[#94A3B8]">
              <p>
                Seller: <strong className="text-[#F8FAFC]">{submission.userName}</strong> (
                {submission.userEmail})
              </p>
              <p>
                Contact: <strong className="font-mono text-[#F8FAFC]">{submission.contactInfo}</strong>
              </p>
              <p className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                <MailCheck className="w-3.5 h-3.5" />
                <span>
                  Gmail Bound Confirmed
                  {submission.gmailBindNote ? ` · ${submission.gmailBindNote}` : ''}
                </span>
              </p>
              <p className="text-[11px]">Submitted {formatTimestamp(submission.createdAt)}</p>
              {submission.description && (
                <p className="text-slate-200 pt-2 border-t border-[#282E42] whitespace-pre-line">
                  {submission.description}
                </p>
              )}
            </div>

            {submission.videoUrl && (
              <button
                type="button"
                onClick={() => setVideoModalUrl(submission.videoUrl)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1C2130] border border-[#282E42] hover:border-[#F59E0B] text-xs font-semibold text-[#F8FAFC]"
              >
                <Play className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Watch Customer Video Link</span>
              </button>
            )}

            {/* Uploaded Attachments */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#F8FAFC]">
                Uploaded Proofs &amp; Screenshots
              </h4>
              {loading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#94A3B8]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading attachments...</span>
                </div>
              ) : attachments.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No attachments found.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {attachments.map((att) => (
                    <AttachmentPreviewCard
                      key={att.id}
                      att={att}
                      onZoomImage={(url, label) => setZoomed({ url, label })}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Approve / Reject Controls */}
            <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-4 space-y-3">
              <h4 className="text-xs font-bold text-[#F8FAFC]">Admin Decision</h4>

              {submission.publishedListingId ? (
                <p className="text-xs font-semibold text-emerald-300 bg-[#10B981]/10 border border-[#10B981]/30 rounded-lg px-3 py-2">
                  Already published live to Storefront ID Market.
                </p>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-xs text-[#F8FAFC]">
                    <input
                      type="checkbox"
                      checked={publishToMarket}
                      onChange={(e) => setPublishToMarket(e.target.checked)}
                    />
                    <span>Also publish approved ID live to Storefront ID Market</span>
                  </label>

                  {publishToMarket && (
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">
                        Storefront Listing Price (NPR)
                      </label>
                      <input
                        type="number"
                        min={50}
                        value={listedPrice}
                        onChange={(e) => setListedPrice(e.target.value)}
                        className="w-40 px-3 py-1.5 rounded-lg bg-[#131620] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                      />
                    </div>
                  )}
                </>
              )}

              <input
                type="text"
                maxLength={400}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Optional admin note for the seller..."
                className="w-full px-3 py-2 rounded-xl bg-[#131620] border border-[#282E42] text-xs text-[#F8FAFC]"
              />

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('approved')}
                  className="flex-1 py-2.5 rounded-xl bg-[#10B981] text-[#090B10] text-xs font-bold hover:bg-emerald-400 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('rejected')}
                  className="flex-1 py-2.5 rounded-xl bg-[#E11D48] text-white text-xs font-bold hover:bg-rose-600 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Reject</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Real-Time Two-Way Chat with Customer */}
          <div className="lg:col-span-5">
            <ThreadChatPanel
              parentCollection={
                submission.storageMode === 'inquiry_fallback' ? 'id_inquiries' : 'id_sell_requests'
              }
              parentId={submission.id}
              threadOwnerUid={submission.userId}
              fallbackMessages={fallbackMessages}
              currentUserId={adminUid}
              currentUserName={adminName}
              currentRole="admin"
              dark
              title={`Live Chat with ${submission.userName}`}
              onToast={onToast}
            />
          </div>
        </div>
      </div>

      {/* Image Zoom Overlay */}
      {zoomed && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomed(null)}
        >
          <div className="max-w-3xl w-full space-y-2 text-center">
            <p className="text-xs font-bold text-[#F59E0B]">{zoomed.label}</p>
            <img
              src={zoomed.url}
              alt={zoomed.label}
              className="max-h-[82vh] mx-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {videoModalUrl && (
        <VideoPlayerModal
          title={`${submission.title} · Video`}
          rawUrl={videoModalUrl}
          onClose={() => setVideoModalUrl(null)}
        />
      )}
    </div>
  );
}
