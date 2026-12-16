import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  MailCheck,
  MessageSquare,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminApprovePayment,
  adminDeleteGameIdListing,
  adminDeleteMediaRecord,
  adminDeleteOrder,
  adminRejectPayment,
  adminSaveGameIdListing,
  adminSaveGeneralSettings,
  adminSavePaymentNumbers,
  adminSaveVideoSettings,
  adminUpdateInquiryStatus,
  adminUpdateOrderStatus,
  adminUpdateUserBalance,
  runLiveSyncCheck,
} from '../../services/firestoreService';
import type {
  AdminPaymentNumbers,
  ChatMessageDoc,
  DepositDoc,
  GameIdListing,
  GeneralSettings,
  IdInquiryDoc,
  IdSellAttachment,
  IdSellSubmission,
  MediaSection,
  MediaUploadDoc,
  OrderDoc,
  OrderStatus,
  PaymentScreenshotDoc,
  UserProfile,
  VideoSettings,
} from '../../types';
import {
  formatNpr,
  formatTimestamp,
  normalizeExternalUrl,
  normalizeOptionalMediaUrl,
} from '../../utils/format';
import { SafeImage, VideoPlayerModal } from '../common/BrandAndHelpers';
import { ThreadChatPanel } from '../common/ThreadChatPanel';
import { AdminIdSellReviewModal } from './AdminIdSellReviewModal';
import {
  DriveUploadButton,
  MediaUrlField,
  ScreenshotThumb,
  ScreenshotZoomModal,
} from './AdminMediaHelper';

function ConfirmDeleteButton({
  onConfirm,
  ariaLabel,
  className = 'p-1.5 rounded-lg text-rose-400 hover:bg-[#1C2130]',
}: {
  onConfirm: () => Promise<void> | void;
  ariaLabel: string;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(timer);
  }, [armed]);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  if (armed) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={handleClick}
        aria-label={`Confirm ${ariaLabel}`}
        className="px-2 py-1 rounded-lg bg-[#E11D48] text-white text-[10px] font-bold hover:bg-rose-600 disabled:opacity-50 whitespace-nowrap shrink-0"
      >
        {busy ? '...' : 'Confirm?'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={className}
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
}

/* 1. OVERVIEW */
export function AdminOverviewPanel({
  usersCount,
  orders,
  deposits,
  proofs,
  onNavigateTab,
  onToast,
}: {
  usersCount: number;
  orders: OrderDoc[];
  deposits: DepositDoc[];
  proofs: PaymentScreenshotDoc[];
  onNavigateTab: (tab: 'orders' | 'deposits' | 'proofs') => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState<{ latencyMs: number; nonce: string } | null>(null);

  const pendingOrders = orders.filter((o) => o.status === 'pending').length;
  const pendingDeposits = deposits.filter((d) => d.status === 'pending').length;
  const pendingProofs = proofs.filter((p) => p.status === 'pending').length;
  const revenue = orders
    .filter((o) => o.status !== 'cancel')
    .reduce((sum, o) => sum + Number(o.price || 0), 0);

  const handleLiveSyncCheck = async () => {
    setChecking(true);
    try {
      const res = await runLiveSyncCheck();
      setLastCheck(res);
      onToast('success', `Firestore Live Sync verified (${res.latencyMs} ms round-trip).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Live sync check failed.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#F8FAFC]">Operations Overview</h2>
          <p className="text-xs text-[#94A3B8]">
            Real-time Spark Firestore metrics across storefront, wallet deposits, and proofs.
          </p>
        </div>

        <button
          type="button"
          disabled={checking}
          onClick={handleLiveSyncCheck}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Activity className="w-4 h-4" />
          <span>{checking ? 'Checking Firestore...' : 'Run Live Sync Check'}</span>
        </button>
      </div>

      {lastCheck && (
        <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span>
            Healthcheck write, server read-back & cleanup succeeded in{' '}
            <strong className="font-mono">{lastCheck.latencyMs} ms</strong>
          </span>
          <span className="font-mono text-[11px] opacity-80">{lastCheck.nonce}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-4">
          <span className="text-xs text-[#94A3B8]">Total Users</span>
          <p className="font-mono text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
            {usersCount}
          </p>
        </div>
        <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-4">
          <span className="text-xs text-[#94A3B8]">Total Orders</span>
          <p className="font-mono text-2xl font-bold text-[#F8FAFC] mt-1 tabular-nums">
            {orders.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="text-left rounded-2xl bg-[#131620] border border-[#282E42] hover:border-[#F59E0B] p-4 transition-colors"
        >
          <span className="text-xs text-[#94A3B8]">Pending Orders</span>
          <p className="font-mono text-2xl font-bold text-[#F59E0B] mt-1 tabular-nums">
            {pendingOrders}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('deposits')}
          className="text-left rounded-2xl bg-[#131620] border border-[#282E42] hover:border-[#F59E0B] p-4 transition-colors"
        >
          <span className="text-xs text-[#94A3B8]">Pending Deposits</span>
          <p className="font-mono text-2xl font-bold text-[#E11D48] mt-1 tabular-nums">
            {pendingDeposits}
          </p>
        </button>
        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-[#131620] border border-[#282E42] p-4">
          <span className="text-xs text-[#94A3B8]">Revenue</span>
          <p className="font-mono text-xl font-bold text-[#10B981] mt-1 tabular-nums">
            {formatNpr(revenue)}
          </p>
        </div>
      </div>

      {pendingProofs > 0 && (
        <div className="rounded-2xl bg-[#1C2130] border border-[#F59E0B]/40 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#F8FAFC]">
              {pendingProofs} Private Payment Screenshot{pendingProofs === 1 ? '' : 's'} Pending Review
            </p>
            <p className="text-xs text-[#94A3B8]">
              Inspect compressed JPEG proofs and verify linked orders or wallet deposits atomically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('proofs')}
            className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold whitespace-nowrap shrink-0"
          >
            Review Proofs
          </button>
        </div>
      )}
    </div>
  );
}

/* 2. SETTINGS */
export function AdminSettingsPanel({
  settings,
  videoSettings,
  paymentNumbers,
  adminEmail,
  onToast,
}: {
  settings: GeneralSettings;
  videoSettings: VideoSettings;
  paymentNumbers: AdminPaymentNumbers;
  adminEmail: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [gen, setGen] = useState<GeneralSettings>(settings);
  const [vid, setVid] = useState<VideoSettings>(videoSettings);
  const [pay, setPay] = useState<AdminPaymentNumbers>(paymentNumbers);
  const [saving, setSaving] = useState(false);

  useEffect(() => setGen(settings), [settings]);
  useEffect(() => setVid(videoSettings), [videoSettings]);
  useEffect(() => setPay(paymentNumbers), [paymentNumbers]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    let normalizedGen: GeneralSettings;
    try {
      const checkOptionalUrl = (raw: string, label: string): string => {
        const trimmed = (raw || '').trim();
        if (!trimmed) return '';
        const normalized = normalizeExternalUrl(trimmed);
        if (!normalized) {
          throw new Error(`Please enter a valid ${label} starting with https://.`);
        }
        return normalized;
      };

      normalizedGen = {
        ...gen,
        siteName: gen.siteName.trim() || 'Bibek Topup Center Nepal',
        logoUrl: normalizeOptionalMediaUrl(gen.logoUrl, 'Logo URL'),
        promoImageUrl: normalizeOptionalMediaUrl(gen.promoImageUrl, 'Promo Image URL'),
        appLink: checkOptionalUrl(gen.appLink, 'Android App Download Link'),
        promoImageLink: checkOptionalUrl(gen.promoImageLink, 'Promo Click Link'),
        telegram: checkOptionalUrl(gen.telegram, 'Telegram URL'),
        facebook: checkOptionalUrl(gen.facebook, 'Facebook URL'),
        youtube: checkOptionalUrl(gen.youtube, 'YouTube URL'),
      };
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Invalid URL in settings.');
      return;
    }

    const nextVideo = { ...vid, howToAddMoney: vid.howToAddMoney.trim() };
    const nextPay = {
      esewa: pay.esewa.trim(),
      khalti: pay.khalti.trim(),
      imepay: pay.imepay.trim(),
    };

    const genChanged = (
      [
        'siteName',
        'logoUrl',
        'notice',
        'appLink',
        'whatsapp',
        'telegram',
        'facebook',
        'youtube',
        'promoImageUrl',
        'promoImageLink',
        'autoPayEnabled',
      ] as const
    ).some((k) => normalizedGen[k] !== settings[k]);
    const vidChanged = nextVideo.howToAddMoney !== (videoSettings.howToAddMoney || '');
    const payChanged =
      nextPay.esewa !== (paymentNumbers.esewa || '') ||
      nextPay.khalti !== (paymentNumbers.khalti || '') ||
      nextPay.imepay !== (paymentNumbers.imepay || '');

    const saveAll = !genChanged && !vidChanged && !payChanged;
    const tasks: Array<{ label: string; run: () => Promise<void> }> = [];
    if (saveAll || genChanged) {
      tasks.push({ label: 'General settings', run: () => adminSaveGeneralSettings(normalizedGen) });
    }
    if (saveAll || vidChanged) {
      tasks.push({ label: 'Video settings', run: () => adminSaveVideoSettings(nextVideo) });
    }
    if (saveAll || payChanged) {
      tasks.push({ label: 'Payment numbers', run: () => adminSavePaymentNumbers(nextPay) });
    }

    setSaving(true);
    try {
      const results = await Promise.allSettled(tasks.map((t) => t.run()));
      const failed: Array<{ label: string; reason: string }> = [];
      results.forEach((res, idx) => {
        if (res.status === 'rejected') {
          failed.push({
            label: tasks[idx].label,
            reason:
              res.reason instanceof Error ? res.reason.message : 'Failed to save.',
          });
        }
      });

      if (failed.length === 0) {
        onToast('success', 'Settings saved!');
      } else if (failed.length < tasks.length) {
        onToast(
          'error',
          `Some settings saved, but ${failed.map((f) => f.label).join(', ')} failed: ${failed[0].reason}`
        );
      } else {
        onToast('error', failed[0].reason);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5">
          <h3 className="text-sm font-bold text-[#F8FAFC]">General Storefront Settings</h3>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Site Name</label>
            <input
              type="text"
              value={gen.siteName}
              onChange={(e) => setGen({ ...gen, siteName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              Logo (URL, Device Photo, or Drive)
            </label>
            <MediaUrlField
              value={gen.logoUrl}
              onChange={(url) => setGen((prev) => ({ ...prev, logoUrl: url }))}
              section="general"
              uploadedBy={adminEmail}
              onToast={onToast}
              driveLabel="Upload to Drive"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Live Notice Banner</label>
            <textarea
              rows={2}
              value={gen.notice}
              onChange={(e) => setGen({ ...gen, notice: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">WhatsApp</label>
              <input
                type="text"
                value={gen.whatsapp}
                onChange={(e) => setGen({ ...gen, whatsapp: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Telegram URL</label>
              <input
                type="text"
                value={gen.telegram}
                onChange={(e) => setGen({ ...gen, telegram: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Facebook URL</label>
              <input
                type="text"
                value={gen.facebook}
                onChange={(e) => setGen({ ...gen, facebook: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">YouTube URL</label>
              <input
                type="text"
                value={gen.youtube}
                onChange={(e) => setGen({ ...gen, youtube: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Android App Download Link</label>
            <input
              type="text"
              inputMode="url"
              value={gen.appLink}
              onChange={(e) => setGen({ ...gen, appLink: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC] pt-1">
            <input
              type="checkbox"
              checked={gen.autoPayEnabled}
              onChange={(e) => setGen({ ...gen, autoPayEnabled: e.target.checked })}
            />
            <span>Enable AutoPay Mode</span>
          </label>
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#F8FAFC]">Promo Banner Card</h3>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                Promo Image (URL, Device Photo, or Drive)
              </label>
              <MediaUrlField
                value={gen.promoImageUrl}
                onChange={(url) => setGen((prev) => ({ ...prev, promoImageUrl: url }))}
                section="banners"
                uploadedBy={adminEmail}
                onToast={onToast}
                driveLabel="Upload to Drive"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Promo Click Link</label>
              <input
                type="text"
                inputMode="url"
                value={gen.promoImageLink}
                onChange={(e) => setGen({ ...gen, promoImageLink: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#F8FAFC]">Payment Numbers & Tutorial Video</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#60BB46] font-semibold mb-1">eSewa</label>
                <input
                  type="text"
                  value={pay.esewa}
                  onChange={(e) => setPay({ ...pay, esewa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs text-purple-400 font-semibold mb-1">Khalti</label>
                <input
                  type="text"
                  value={pay.khalti}
                  onChange={(e) => setPay({ ...pay, khalti: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs text-rose-400 font-semibold mb-1">IME Pay</label>
                <input
                  type="text"
                  value={pay.imepay}
                  onChange={(e) => setPay({ ...pay, imepay: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                How to Add Money Video (YouTube ID/URL or MP4/Drive Video URL)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={vid.howToAddMoney}
                  onChange={(e) => setVid({ ...vid, howToAddMoney: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
                <DriveUploadButton
                  section="tutorials"
                  accept="video/*"
                  label="Upload Video"
                  uploadedBy={adminEmail}
                  onUploaded={(url) => setVid((prev) => ({ ...prev, howToAddMoney: url }))}
                  onToast={onToast}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-6 py-3 rounded-xl bg-[#F59E0B] text-[#090B10] text-sm font-bold hover:bg-amber-400 disabled:opacity-50"
      >
        {saving ? 'Saving Settings...' : 'Save All Settings'}
      </button>
    </form>
  );
}

/* 4. ID MARKETPLACE */
export function AdminIdMarketPanel({
  gameIds,
  inquiries,
  idSellRequests,
  fallbackSellAttachmentsByRequest,
  fallbackMessagesByThread,
  adminUid,
  adminName,
  adminEmail,
  onToast,
}: {
  gameIds: GameIdListing[];
  inquiries: IdInquiryDoc[];
  idSellRequests: IdSellSubmission[];
  fallbackSellAttachmentsByRequest: Record<string, IdSellAttachment[]>;
  fallbackMessagesByThread: Record<string, ChatMessageDoc[]>;
  adminUid: string;
  adminName: string;
  adminEmail: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [gameName, setGameName] = useState('Free Fire');
  const [price, setPrice] = useState('');
  const [rank, setRank] = useState('');
  const [level, setLevel] = useState('');
  const [description, setDescription] = useState('');
  const [specifications, setSpecifications] = useState('');
  const [imageUrlsText, setImageUrlsText] = useState('');
  const [embeddedPhotos, setEmbeddedPhotos] = useState<string[]>([]);
  const [videoUrlsText, setVideoUrlsText] = useState('');
  const [status, setStatus] = useState<'available' | 'sold'>('available');
  const [saving, setSaving] = useState(false);
  const [sellFilter, setSellFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);
  const [inquiryChatId, setInquiryChatId] = useState<string | null>(null);

  const activeReviewSubmission = reviewSubmissionId
    ? idSellRequests.find((s) => s.id === reviewSubmissionId) || null
    : null;
  const activeInquiryChatTarget = inquiryChatId
    ? inquiries.find((i) => i.id === inquiryChatId) || null
    : null;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setGameName('Free Fire');
    setPrice('');
    setRank('');
    setLevel('');
    setDescription('');
    setSpecifications('');
    setImageUrlsText('');
    setEmbeddedPhotos([]);
    setVideoUrlsText('');
    setStatus('available');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!title.trim() || !gameName.trim()) {
      onToast('error', 'Please enter a listing title and game name.');
      return;
    }
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1) {
      onToast('error', 'Please enter a valid price (minimum NPR 1).');
      return;
    }

    let normalizedImages: string[] = [];
    let normalizedVideos: string[] = [];
    try {
      const linkImages = imageUrlsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((u) => normalizeOptionalMediaUrl(u, 'Photo URL'));
      normalizedImages = [...embeddedPhotos, ...linkImages].filter(Boolean);

      const totalImageChars = normalizedImages.reduce((sum, u) => sum + u.length, 0);
      if (totalImageChars > 740_000) {
        throw new Error(
          'Attached device photos are too large for one listing. Remove a photo or upload via Google Drive.'
        );
      }

      normalizedVideos = videoUrlsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((raw) => {
          if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
          const valid = normalizeExternalUrl(raw);
          if (!valid) throw new Error('Please enter valid video URLs (or YouTube IDs).');
          return valid;
        });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Invalid media URL.');
      return;
    }

    setSaving(true);
    try {
      const wasEditing = Boolean(editingId);
      await adminSaveGameIdListing({
        id: editingId || undefined,
        title: title.trim(),
        gameName: gameName.trim(),
        price: Math.round(parsedPrice),
        rank,
        level,
        description,
        specifications,
        imageUrls: normalizedImages,
        videoUrls: normalizedVideos,
        status,
      });
      resetForm();
      onToast('success', wasEditing ? 'ID listing updated.' : 'ID listing published.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save listing.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (g: GameIdListing) => {
    const allImages = g.imageUrls || [];
    const embedded = allImages.filter((u) => u.trim().startsWith('data:image/'));
    const links = allImages.filter((u) => !u.trim().startsWith('data:image/'));
    setEditingId(g.id);
    setTitle(g.title);
    setGameName(g.gameName);
    setPrice(String(g.price));
    setRank(g.rank || '');
    setLevel(g.level || '');
    setDescription(g.description || '');
    setSpecifications(g.specifications || '');
    setEmbeddedPhotos(embedded);
    setImageUrlsText(links.join('\n'));
    setVideoUrlsText((g.videoUrls || []).join('\n'));
    setStatus(g.status);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const visibleSellRequests = idSellRequests.filter((s) =>
    sellFilter === 'all' ? true : s.status === sellFilter
  );

  return (
    <div className="space-y-6">
      {/* Customer ID Sell Requests Queue */}
      <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-[#10B981]" />
              <span>Customer Free Fire ID Sell Submissions ({idSellRequests.length})</span>
            </h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Inspect Gmail bind proof, ID screenshots/videos, preferred vs last price, approve/reject, and chat live with the seller.
            </p>
          </div>
          <div className="flex gap-1.5">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSellFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                  sellFilter === f
                    ? 'bg-[#F59E0B] text-[#090B10]'
                    : 'bg-[#090B10] text-[#94A3B8] border border-[#282E42]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {visibleSellRequests.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-4 text-center">
            No {sellFilter === 'all' ? '' : sellFilter} customer ID sell submissions.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleSellRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-xl bg-[#090B10] border border-[#282E42] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-[#F59E0B]">{req.gameName}</span>
                      <h4 className="text-sm font-bold text-[#F8FAFC]">{req.title}</h4>
                    </div>
                    <span
                      className={`text-[11px] font-bold capitalize px-2 py-0.5 rounded-md shrink-0 ${
                        req.status === 'approved'
                          ? 'bg-[#10B981]/20 text-emerald-300'
                          : req.status === 'rejected'
                            ? 'bg-[#E11D48]/20 text-rose-300'
                            : 'bg-[#F59E0B]/20 text-amber-300'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs">
                    <span className="text-[#94A3B8]">
                      Rate:{' '}
                      <strong className="font-mono text-[#10B981]">
                        {formatNpr(req.askingPrice)}
                      </strong>
                    </span>
                    <span className="text-[#94A3B8]">
                      Last Price:{' '}
                      <strong className="font-mono text-[#F59E0B]">
                        {formatNpr(req.lastPrice)}
                      </strong>
                    </span>
                  </div>

                  <p className="text-[11px] text-[#94A3B8]">
                    Seller: <strong className="text-[#F8FAFC]">{req.userName}</strong> ·{' '}
                    <span className="font-mono">{req.contactInfo}</span>
                  </p>
                  <p className="text-[11px] text-emerald-300">
                    Gmail Bound: Yes · {req.screenshotCount} proof(s)
                    {req.videoUrl || req.hasVideoClip ? ' + Video' : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#282E42]">
                  <span className="text-[10px] text-[#94A3B8]">
                    {formatTimestamp(req.createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReviewSubmissionId(req.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect, Approve &amp; Chat</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="lg:col-span-5 scroll-mt-20 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#F8FAFC]">
              {editingId ? 'Edit Game ID Listing' : 'Add Game ID Listing'}
            </h3>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs text-[#F59E0B]">
                Cancel
              </button>
            )}
          </div>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Listing Title (e.g. Level 75 Evo Max Account)"
            className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={gameName}
              onChange={(e) => setGameName(e.target.value)}
              placeholder="Game (e.g. Free Fire)"
              className="px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
            />
            <input
              type="number"
              required
              min={1}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Price NPR"
              className="px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
            />
            <input
              type="text"
              value={rank}
              onChange={(e) => setRank(e.target.value)}
              placeholder="Rank"
              className="px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
            />
            <input
              type="text"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              placeholder="Level"
              className="px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
            />
          </div>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'available' | 'sold')}
            className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
          >
            <option value="available">Available</option>
            <option value="sold">Sold</option>
          </select>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
          />
          <textarea
            rows={2}
            value={specifications}
            onChange={(e) => setSpecifications(e.target.value)}
            placeholder="Specifications"
            className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8]">Photos (Device, Drive, or URLs)</span>
              <DriveUploadButton
                section="game_ids"
                label="Add Photo"
                uploadedBy={adminEmail}
                allowDirectImage
                onUploaded={(url) => {
                  if (url.startsWith('data:image/')) {
                    setEmbeddedPhotos((prev) => [...prev, url]);
                  } else {
                    setImageUrlsText((prev) => (prev ? `${prev}\n${url}` : url));
                  }
                }}
                onToast={onToast}
              />
            </div>
            {embeddedPhotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {embeddedPhotos.map((photo, idx) => (
                  <div
                    key={`${idx}_${photo.length}`}
                    className="relative w-16 h-16 rounded-lg overflow-hidden border border-[#282E42] bg-[#090B10]"
                  >
                    <img
                      src={photo}
                      alt={`Attached photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEmbeddedPhotos((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove attached photo"
                      className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/80 text-rose-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              rows={2}
              value={imageUrlsText}
              onChange={(e) => setImageUrlsText(e.target.value)}
              placeholder="Or paste photo URLs (one per line)..."
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-[11px] text-[#F8FAFC]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8]">Showcase Videos (one URL per line)</span>
              <DriveUploadButton
                section="game_ids"
                accept="video/*"
                label="Add Video"
                uploadedBy={adminEmail}
                onUploaded={(url) =>
                  setVideoUrlsText((prev) => (prev ? `${prev}\n${url}` : url))
                }
                onToast={onToast}
              />
            </div>
            <textarea
              rows={2}
              value={videoUrlsText}
              onChange={(e) => setVideoUrlsText(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-[11px] text-[#F8FAFC]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>
              {saving
                ? editingId
                  ? 'Updating Listing...'
                  : 'Publishing...'
                : editingId
                  ? 'Update Listing'
                  : 'Publish ID Listing'}
            </span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8FAFC]">ID Listings ({gameIds.length})</h3>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {gameIds.map((g) => (
                <div
                  key={g.id}
                  className="p-3 rounded-xl bg-[#090B10] border border-[#282E42] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <SafeImage
                      src={g.imageUrls?.[0]}
                      alt={g.title}
                      className="w-14 h-11 rounded-lg object-cover shrink-0"
                      dark
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#F8FAFC] truncate">{g.title}</p>
                      <p className="text-[11px] font-mono text-[#94A3B8]">
                        {g.gameName} · {formatNpr(g.price)} ·{' '}
                        <span className={g.status === 'available' ? 'text-[#10B981]' : 'text-[#E11D48]'}>
                          {g.status}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(g)}
                      className="p-1.5 text-[#94A3B8] hover:text-[#F59E0B]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <ConfirmDeleteButton
                      ariaLabel="delete ID listing"
                      onConfirm={async () => {
                        try {
                          await adminDeleteGameIdListing(g.id);
                          if (editingId === g.id) resetForm();
                          onToast('info', 'ID listing deleted.');
                        } catch (err) {
                          onToast(
                            'error',
                            err instanceof Error ? err.message : 'Failed to delete listing.'
                          );
                        }
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8FAFC]">
              Customer ID Inquiries ({inquiries.length})
            </h3>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="p-3 rounded-xl bg-[#090B10] border border-[#282E42] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#F8FAFC]">
                        {inq.listingTitle} ({formatNpr(inq.price)})
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {inq.userName} · {inq.contactInfo} ·{' '}
                        <span className="uppercase font-mono text-[#F59E0B]">
                          {inq.requestType}
                        </span>
                      </p>
                      {inq.message && (
                        <p className="text-xs text-slate-300 mt-1">{inq.message}</p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <select
                        value={inq.status}
                        onChange={async (e) => {
                          try {
                            await adminUpdateInquiryStatus(
                              inq.id,
                              e.target.value as IdInquiryDoc['status']
                            );
                            onToast('success', 'Inquiry status updated.');
                          } catch (err) {
                            onToast(
                              'error',
                              err instanceof Error ? err.message : 'Failed to update status.'
                            );
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#1C2130] border border-[#282E42] text-xs text-[#F8FAFC]"
                      >
                        <option value="pending">pending</option>
                        <option value="contacted">contacted</option>
                        <option value="completed">completed</option>
                        <option value="rejected">rejected</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setInquiryChatId(inq.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C2130] border border-[#282E42] hover:border-[#F59E0B] text-[11px] font-semibold text-[#F59E0B]"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>Chat</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {inquiries.length === 0 && (
                <p className="text-xs text-[#94A3B8]">No inquiries yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {activeReviewSubmission && (
        <AdminIdSellReviewModal
          submission={activeReviewSubmission}
          fallbackAttachments={fallbackSellAttachmentsByRequest[activeReviewSubmission.id]}
          fallbackMessages={fallbackMessagesByThread[activeReviewSubmission.id]}
          adminUid={adminUid}
          adminName={adminName}
          onClose={() => setReviewSubmissionId(null)}
          onToast={onToast}
        />
      )}

      {activeInquiryChatTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#131620] border border-[#282E42] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#282E42] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#F59E0B]">Buyer Inquiry Chat</p>
                <h3 className="text-sm font-bold text-[#F8FAFC] truncate">
                  {activeInquiryChatTarget.listingTitle} · {activeInquiryChatTarget.userName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInquiryChatId(null)}
                className="p-1 text-[#94A3B8] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3">
              <ThreadChatPanel
                parentCollection="id_inquiries"
                parentId={activeInquiryChatTarget.id}
                threadOwnerUid={activeInquiryChatTarget.userId}
                fallbackMessages={fallbackMessagesByThread[activeInquiryChatTarget.id]}
                currentUserId={adminUid}
                currentUserName={adminName}
                currentRole="admin"
                dark
                title={`Chat with ${activeInquiryChatTarget.userName}`}
                onToast={onToast}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* 5. ORDERS */
export function AdminOrdersPanel({
  orders,
  proofs,
  onToast,
}: {
  orders: OrderDoc[];
  proofs: PaymentScreenshotDoc[];
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [searchText, setSearchText] = useState('');
  const [viewProof, setViewProof] = useState<PaymentScreenshotDoc | null>(null);
  const [busy, setBusy] = useState(false);

  const visible = orders.filter((o) => {
    if (filter !== 'all' && o.status !== filter) return false;
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      o.gameName.toLowerCase().includes(q) ||
      o.userName.toLowerCase().includes(q) ||
      o.playerId.toLowerCase().includes(q) ||
      (o.paymentTrxId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search game, customer, UID, TrxID..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#131620] border border-[#282E42] text-xs text-[#F8FAFC]"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {(['all', 'pending', 'processing', 'success', 'cancel'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                filter === s
                  ? 'bg-[#F59E0B] text-[#090B10]'
                  : 'bg-[#131620] text-[#94A3B8] border border-[#282E42]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {visible.map((o) => {
          const matchedProof = o.screenshotId
            ? proofs.find((p) => p.id === o.screenshotId) || null
            : null;
          return (
            <div
              key={o.id}
              className="rounded-2xl bg-[#131620] border border-[#282E42] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-[#F8FAFC]">{o.gameName}</span>
                  <span className="text-xs text-[#94A3B8]">· {o.productName}</span>
                  <span className="font-mono text-xs font-bold text-[#10B981]">
                    {formatNpr(o.price)}
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8]">
                  Customer: <strong className="text-[#F8FAFC]">{o.userName}</strong> · UID:{' '}
                  <strong className="font-mono text-[#F59E0B]">{o.playerId}</strong> ·{' '}
                  {o.paymentMethod}
                  {o.paymentTrxId && (
                    <>
                      {' '}
                      · TrxID: <strong className="font-mono">{o.paymentTrxId}</strong>
                    </>
                  )}
                </p>
                <p className="text-[11px] text-[#94A3B8]">
                  {formatTimestamp(o.date)}
                  {o.paymentStatus && ` · Payment: ${o.paymentStatus}`}
                  {o.refunded && ' · Refunded to wallet'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {matchedProof && (
                  <button
                    type="button"
                    onClick={() => setViewProof(matchedProof)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2130] border border-[#282E42] text-xs font-semibold text-[#F59E0B] hover:border-[#F59E0B]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Private Screenshot</span>
                  </button>
                )}

                <select
                  value={o.status}
                  onChange={async (e) => {
                    try {
                      await adminUpdateOrderStatus(o.id, e.target.value as OrderStatus);
                      onToast('success', 'Order status updated.');
                    } catch (err) {
                      onToast(
                        'error',
                        err instanceof Error ? err.message : 'Status update failed.'
                      );
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#090B10] border border-[#282E42] text-xs font-semibold text-[#F8FAFC]"
                >
                  <option value="pending">pending</option>
                  <option value="processing">processing</option>
                  <option value="success">success</option>
                  <option value="cancel">cancel (refund)</option>
                </select>

                <ConfirmDeleteButton
                  ariaLabel="delete order"
                  className="p-2 rounded-lg text-rose-400 hover:bg-[#1C2130]"
                  onConfirm={async () => {
                    try {
                      await adminDeleteOrder(o.id);
                      onToast('info', 'Order deleted.');
                    } catch (err) {
                      onToast(
                        'error',
                        err instanceof Error ? err.message : 'Failed to delete order.'
                      );
                    }
                  }}
                />
              </div>
            </div>
          );
        })}
        {visible.length === 0 && (
          <p className="text-xs text-[#94A3B8] py-8 text-center">No matching orders.</p>
        )}
      </div>

      {viewProof && (
        <ScreenshotZoomModal
          proof={viewProof}
          busy={busy}
          onClose={() => setViewProof(null)}
          onApprove={async (note) => {
            setBusy(true);
            try {
              await adminApprovePayment({ screenshotId: viewProof.id, adminNote: note });
              setViewProof(null);
              onToast('success', 'Payment verified & synced!');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Approval failed.');
            } finally {
              setBusy(false);
            }
          }}
          onReject={async (note) => {
            setBusy(true);
            try {
              await adminRejectPayment({ screenshotId: viewProof.id, adminNote: note });
              setViewProof(null);
              onToast('info', 'Payment rejected.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Rejection failed.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

/* 6. DEPOSITS */
export function AdminDepositsPanel({
  deposits,
  proofs,
  onToast,
}: {
  deposits: DepositDoc[];
  proofs: PaymentScreenshotDoc[];
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [viewProof, setViewProof] = useState<PaymentScreenshotDoc | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {deposits.map((dep) => {
        const matchedProof = dep.screenshotId
          ? proofs.find((p) => p.id === dep.screenshotId) || null
          : null;

        return (
          <div
            key={dep.id}
            className="rounded-2xl bg-[#131620] border border-[#282E42] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-base font-bold text-[#10B981]">
                  {formatNpr(dep.amount)}
                </span>
                <span className="text-xs font-semibold text-[#F8FAFC]">{dep.method}</span>
                <span className="font-mono text-xs text-[#F59E0B]">{dep.trxId}</span>
                <span
                  className={`text-[11px] font-bold capitalize px-2 py-0.5 rounded-md ${
                    dep.status === 'approved'
                      ? 'bg-[#10B981]/20 text-emerald-300'
                      : dep.status === 'rejected'
                        ? 'bg-[#E11D48]/20 text-rose-300'
                        : 'bg-[#F59E0B]/20 text-amber-300'
                  }`}
                >
                  {dep.status}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                User: {dep.userEmail} · {formatTimestamp(dep.date)}
              </p>
              {dep.orderId && (
                <p className="text-xs text-sky-300">
                  Direct Order Payment: <strong>{dep.gameName}</strong> ({dep.productName}) · UID:{' '}
                  <span className="font-mono">{dep.playerId}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {matchedProof && (
                <button
                  type="button"
                  onClick={() => setViewProof(matchedProof)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2130] border border-[#282E42] text-xs font-semibold text-[#F59E0B]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Private Screenshot</span>
                </button>
              )}

              {dep.status === 'pending' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === dep.id}
                    onClick={async () => {
                      setBusyId(dep.id);
                      try {
                        await adminApprovePayment({ depositId: dep.id });
                        onToast('success', 'Deposit approved!');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Approval failed.'
                        );
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10B981] text-[#090B10] text-xs font-bold hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === dep.id}
                    onClick={async () => {
                      setBusyId(dep.id);
                      try {
                        await adminRejectPayment({ depositId: dep.id });
                        onToast('info', 'Deposit rejected.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Rejection failed.'
                        );
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E11D48] text-white text-xs font-bold hover:bg-rose-600 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
      {deposits.length === 0 && (
        <p className="text-xs text-[#94A3B8] py-8 text-center">No deposits found.</p>
      )}

      {viewProof && (
        <ScreenshotZoomModal
          proof={viewProof}
          busy={busyId === viewProof.id}
          onClose={() => setViewProof(null)}
          onApprove={async (note) => {
            setBusyId(viewProof.id);
            try {
              await adminApprovePayment({ screenshotId: viewProof.id, adminNote: note });
              setViewProof(null);
              onToast('success', 'Deposit & proof approved!');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Approval failed.');
            } finally {
              setBusyId(null);
            }
          }}
          onReject={async (note) => {
            setBusyId(viewProof.id);
            try {
              await adminRejectPayment({ screenshotId: viewProof.id, adminNote: note });
              setViewProof(null);
              onToast('info', 'Rejected.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Rejection failed.');
            } finally {
              setBusyId(null);
            }
          }}
        />
      )}
    </div>
  );
}

/* 7. PROOFS (PRIVATE PAYMENT SCREENSHOTS) */
export function AdminProofsPanel({
  proofs,
  onToast,
}: {
  proofs: PaymentScreenshotDoc[];
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [zoomProof, setZoomProof] = useState<PaymentScreenshotDoc | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = proofs.filter((p) => (filter === 'all' ? true : p.status === filter));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#F8FAFC]">
            Private Payment Screenshots (Admin-Only)
          </h2>
          <p className="text-xs text-[#94A3B8]">
            Stored directly as Firestore Bytes — never uploaded to public Google Drive.
          </p>
        </div>
        <div className="flex gap-1.5">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                filter === s
                  ? 'bg-[#F59E0B] text-[#090B10]'
                  : 'bg-[#131620] text-[#94A3B8] border border-[#282E42]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((proof) => (
          <div
            key={proof.id}
            className="rounded-2xl bg-[#131620] border border-[#282E42] p-4 space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <ScreenshotThumb proof={proof} onClick={() => setZoomProof(proof)} />

              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-[#10B981]">
                    {formatNpr(proof.amount)}
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    {proof.method} · <span className="font-mono text-[#F59E0B]">{proof.trxId}</span>
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold capitalize px-2 py-0.5 rounded-md ${
                    proof.status === 'approved'
                      ? 'bg-[#10B981]/20 text-emerald-300'
                      : proof.status === 'rejected'
                        ? 'bg-[#E11D48]/20 text-rose-300'
                        : 'bg-[#F59E0B]/20 text-amber-300'
                  }`}
                >
                  {proof.status}
                </span>
              </div>

              <div className="rounded-xl bg-[#090B10] border border-[#282E42] p-3 text-[11px] space-y-1 text-[#94A3B8]">
                <p>
                  Customer: <strong className="text-[#F8FAFC]">{proof.userName}</strong>
                </p>
                <p>
                  Contact:{' '}
                  <span className="font-mono text-slate-300">
                    {proof.userPhone || proof.userEmail}
                  </span>
                </p>
                <p>
                  UID: <span className="font-mono">{proof.userId}</span>
                </p>
                {proof.gameName && (
                  <p className="text-sky-300 pt-1 border-t border-[#282E42]">
                    {proof.gameName} · {proof.productName} · Player: {proof.playerId}
                  </p>
                )}
                <p className="font-mono text-[10px] pt-0.5">
                  Size: {Math.round((proof.sizeBytes || 0) / 1024)} KB · {formatTimestamp(proof.createdAt)}
                </p>
              </div>
            </div>

            {proof.status === 'pending' ? (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  maxLength={300}
                  value={notes[proof.id] || ''}
                  onChange={(e) => setNotes({ ...notes, [proof.id]: e.target.value })}
                  placeholder="Optional admin note..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === proof.id}
                    onClick={async () => {
                      setBusyId(proof.id);
                      try {
                        await adminApprovePayment({
                          screenshotId: proof.id,
                          adminNote: notes[proof.id],
                        });
                        onToast('success', 'Payment proof verified & approved!');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Approval failed.'
                        );
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#10B981] text-[#090B10] text-xs font-bold hover:bg-emerald-400 disabled:opacity-50"
                  >
                    Verify & Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === proof.id}
                    onClick={async () => {
                      setBusyId(proof.id);
                      try {
                        await adminRejectPayment({
                          screenshotId: proof.id,
                          adminNote: notes[proof.id],
                        });
                        onToast('info', 'Payment proof rejected.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Rejection failed.'
                        );
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-bold hover:bg-rose-600 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ) : (
              proof.adminNote && (
                <p className="text-[11px] text-[#94A3B8] italic">Note: {proof.adminNote}</p>
              )
            )}
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-xs text-[#94A3B8] py-10 text-center">
          No {filter === 'all' ? '' : filter} payment screenshots found.
        </p>
      )}

      {zoomProof && (
        <ScreenshotZoomModal
          proof={zoomProof}
          busy={busyId === zoomProof.id}
          onClose={() => setZoomProof(null)}
          onApprove={async (note) => {
            setBusyId(zoomProof.id);
            try {
              await adminApprovePayment({ screenshotId: zoomProof.id, adminNote: note });
              setZoomProof(null);
              onToast('success', 'Payment verified & approved!');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Approval failed.');
            } finally {
              setBusyId(null);
            }
          }}
          onReject={async (note) => {
            setBusyId(zoomProof.id);
            try {
              await adminRejectPayment({ screenshotId: zoomProof.id, adminNote: note });
              setZoomProof(null);
              onToast('info', 'Payment rejected.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Rejection failed.');
            } finally {
              setBusyId(null);
            }
          }}
        />
      )}
    </div>
  );
}

/* 8. USERS */
export function AdminUsersPanel({
  users,
  onToast,
}: {
  users: UserProfile[];
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [searchText, setSearchText] = useState('');
  const [draftBalances, setDraftBalances] = useState<Record<string, string>>({});
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const filtered = users.filter((u) => {
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      u.userId.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search user name, email, phone, UID..."
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#131620] border border-[#282E42] text-xs text-[#F8FAFC]"
        />
      </div>

      <div className="space-y-2.5">
        {filtered.map((u) => {
          const val = draftBalances[u.userId] ?? String(u.balance ?? 0);
          return (
            <div
              key={u.userId}
              className="rounded-2xl bg-[#131620] border border-[#282E42] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F8FAFC] truncate">{u.name || 'Customer'}</p>
                <p className="text-xs font-mono text-[#94A3B8] truncate">
                  {u.phone || u.email} · UID: {u.userId.slice(0, 10)}...
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  min={0}
                  value={val}
                  onChange={(e) =>
                    setDraftBalances({ ...draftBalances, [u.userId]: e.target.value })
                  }
                  className="w-28 px-3 py-1.5 rounded-lg bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
                <button
                  type="button"
                  disabled={savingUid === u.userId}
                  onClick={async () => {
                    if (val.trim() === '') {
                      onToast('error', 'Please enter a valid wallet balance.');
                      return;
                    }
                    const parsed = Number(val);
                    if (!Number.isFinite(parsed) || parsed < 0) {
                      onToast('error', 'Balance must be a valid non-negative number.');
                      return;
                    }
                    setSavingUid(u.userId);
                    try {
                      await adminUpdateUserBalance(u.userId, Math.round(parsed));
                      setDraftBalances((prev) => {
                        const next = { ...prev };
                        delete next[u.userId];
                        return next;
                      });
                      onToast('success', `Updated ${u.name || 'Customer'}'s wallet balance.`);
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'Update failed.');
                    } finally {
                      setSavingUid(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400 disabled:opacity-50"
                >
                  {savingUid === u.userId ? 'Saving...' : 'Save NPR'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 9. MEDIA (GOOGLE DRIVE + LEGACY FIREBASE STORAGE) */
export function AdminMediaPanel({
  mediaUploads,
  adminEmail,
  onToast,
}: {
  mediaUploads: MediaUploadDoc[];
  adminEmail: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [section, setSection] = useState<MediaSection>('general');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [videoPreview, setVideoPreview] = useState<{ title: string; url: string } | null>(null);

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      onToast('success', 'Public media URL copied!');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast('error', 'Failed to copy URL.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-[#F8FAFC]">
            Google Drive Public Media Manager
          </h3>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Uploads images (&le; 10 MB) and videos (&le; 100 MB) into{' '}
            <code className="font-mono text-[#F59E0B]">BibekTopup_Public_Media/{section}</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={section}
            onChange={(e) => setSection(e.target.value as MediaSection)}
            className="px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
          >
            <option value="banners">banners</option>
            <option value="services">services</option>
            <option value="tutorials">tutorials</option>
            <option value="game_ids">game_ids</option>
            <option value="general">general</option>
          </select>

          <DriveUploadButton
            section={section}
            accept="image/*,video/*"
            label="Upload Image or Video"
            uploadedBy={adminEmail}
            onUploaded={() => {}}
            onToast={onToast}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {mediaUploads.map((m) => {
          const mediaUrl = m.downloadUrl || m.url;
          return (
            <div
              key={m.id}
              className="rounded-2xl bg-[#131620] border border-[#282E42] overflow-hidden flex flex-col"
            >
              <div className="relative aspect-video bg-[#090B10]">
                {m.mediaType === 'video' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVideoPreview({ title: m.fileName, url: mediaUrl })}
                      className="w-11 h-11 rounded-full bg-[#F59E0B] text-[#090B10] flex items-center justify-center"
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </button>
                    <span className="text-[11px] font-mono text-[#94A3B8]">Video</span>
                  </div>
                ) : (
                  <SafeImage
                    src={mediaUrl}
                    alt={m.fileName}
                    className="w-full h-full object-cover"
                    dark
                  />
                )}
              </div>

              <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-bold text-[#F8FAFC] truncate">{m.fileName}</p>
                  <p className="text-[11px] font-mono text-[#94A3B8]">
                    {m.targetSection} · {m.storageProvider} ·{' '}
                    {Math.round((m.sizeBytes || 0) / 1024)} KB
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#282E42]">
                  <button
                    type="button"
                    onClick={() => handleCopy(m.id, mediaUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1C2130] text-xs font-semibold text-[#F59E0B]"
                  >
                    {copiedId === m.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === m.id ? 'Copied' : 'Copy URL'}</span>
                  </button>

                  <ConfirmDeleteButton
                    ariaLabel="delete media record"
                    onConfirm={async () => {
                      try {
                        await adminDeleteMediaRecord(m.id);
                        onToast('info', 'Media record deleted.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Failed to delete media record.'
                        );
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {mediaUploads.length === 0 && (
        <p className="text-xs text-[#94A3B8] py-8 text-center">No uploaded media records yet.</p>
      )}

      {videoPreview && (
        <VideoPlayerModal
          title={videoPreview.title}
          rawUrl={videoPreview.url}
          onClose={() => setVideoPreview(null)}
        />
      )}
    </div>
  );
}
