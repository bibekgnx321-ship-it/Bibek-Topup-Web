import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  ImagePlus,
  Lock,
  Play,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  attachDepositProof,
  submitDepositWithProof,
} from '../../services/firestoreService';
import type {
  AdminPaymentNumbers,
  DepositDoc,
  DepositMethod,
  UserProfile,
  VideoSettings,
} from '../../types';
import { formatNpr, formatTimestamp, maskFallbackEmail } from '../../utils/format';
import {
  compressPaymentScreenshot,
  type CompressedScreenshot,
} from '../../utils/imageCompress';
import { OfficialEsewaQrCard, VideoPlayerModal } from '../common/BrandAndHelpers';

export function AddMoneyTab({
  user,
  userProfile,
  paymentNumbers,
  videoSettings,
  myDeposits,
  onToast,
}: {
  user: User;
  userProfile: UserProfile | null;
  paymentNumbers: AdminPaymentNumbers;
  videoSettings: VideoSettings;
  myDeposits: DepositDoc[];
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [amount, setAmount] = useState('500');
  const [method, setMethod] = useState<'eSewa' | 'Khalti' | 'IME Pay'>('eSewa');
  const [trxId, setTrxId] = useState('');
  const [screenshot, setScreenshot] = useState<CompressedScreenshot | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showHowToVideo, setShowHowToVideo] = useState(false);

  // Modal for attaching proof to a pending deposit missing a screenshot
  const [uploadTargetDeposit, setUploadTargetDeposit] = useState<DepositDoc | null>(null);
  const [modalShot, setModalShot] = useState<CompressedScreenshot | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const handleCopyNumber = async (key: string, val: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      onToast('info', `${key} number copied.`);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onToast('error', 'Failed to copy number.');
    }
  };

  const handlePickFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (s: CompressedScreenshot) => void
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setter(compressed);
      onToast('success', `Screenshot ready (${Math.round(compressed.sizeBytes / 1024)} KB).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Screenshot compression failed.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || compressing) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 10) {
      onToast('error', 'Minimum deposit amount is NPR 10.');
      return;
    }
    if (trxId.trim().length < 4) {
      onToast('error', 'Please enter a valid Transaction ID.');
      return;
    }
    if (!screenshot) {
      onToast('error', 'Please attach your private payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      await submitDepositWithProof({
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        userPhone: userProfile?.phone || user.phoneNumber || undefined,
        amount: numericAmount,
        method: method as DepositMethod,
        trxId,
        screenshot,
      });
      setTrxId('');
      setScreenshot(null);
      onToast('success', 'Deposit request & private screenshot submitted for approval!');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to submit deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachDepositProof = async () => {
    if (modalBusy || compressing || !uploadTargetDeposit || !modalShot) return;
    setModalBusy(true);
    try {
      await attachDepositProof({
        depositId: uploadTargetDeposit.id,
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        userPhone: userProfile?.phone || user.phoneNumber || undefined,
        screenshot: modalShot,
      });
      setUploadTargetDeposit(null);
      setModalShot(null);
      onToast('success', 'Payment screenshot attached privately for admin verification!');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to upload screenshot.');
    } finally {
      setModalBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Add Money to Wallet
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Instant NPR deposits via eSewa QR, Khalti, or IME Pay with private screenshot proof.
          </p>
        </div>

        {videoSettings.howToAddMoney && (
          <button
            type="button"
            onClick={() => setShowHowToVideo(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Watch How to Add Money</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deposit Form */}
        <form
          onSubmit={handleSubmitDeposit}
          className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-5"
        >
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              Deposit Amount (NPR, min 10)
            </label>
            <div className="flex gap-2 mb-2 flex-wrap">
              {[100, 250, 500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold border transition-colors ${
                    Number(amount) === preset
                      ? 'bg-[#0284C7] text-white border-[#0284C7]'
                      : 'bg-[#F4F7FB] text-[#0F172A] border-[#E2E8F0] hover:border-slate-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={10}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-base font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              Select Payment Method
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(['eSewa', 'Khalti', 'IME Pay'] as const).map((m) => {
                const active = method === m;
                const activeStyle =
                  m === 'eSewa'
                    ? 'bg-[#60BB46] text-white border-[#60BB46]'
                    : m === 'Khalti'
                      ? 'bg-[#5C2D91] text-white border-[#5C2D91]'
                      : 'bg-[#E31E24] text-white border-[#E31E24]';
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                      active
                        ? activeStyle
                        : 'bg-[#F4F7FB] border-[#E2E8F0] text-[#0F172A] hover:bg-[#EBF0F7]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Method Instructions */}
          {method === 'eSewa' ? (
            <OfficialEsewaQrCard
              esewaNumber={paymentNumbers.esewa}
              amount={Number(amount) || 0}
              onCopy={(m) => onToast('info', m)}
            />
          ) : (
            <div
              className={`rounded-xl p-4 border space-y-2 ${
                method === 'Khalti'
                  ? 'bg-[#5C2D91]/5 border-[#5C2D91]/30'
                  : 'bg-[#E31E24]/5 border-[#E31E24]/30'
              }`}
            >
              <p className="text-xs font-bold text-[#0F172A]">
                Send {formatNpr(Number(amount) || 0)} to Official {method} Account
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#E2E8F0] p-3">
                <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
                  {method === 'Khalti'
                    ? paymentNumbers.khalti || 'Not configured'
                    : paymentNumbers.imepay || 'Not configured'}
                </span>
                {(method === 'Khalti' ? paymentNumbers.khalti : paymentNumbers.imepay) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyNumber(
                        method,
                        method === 'Khalti' ? paymentNumbers.khalti : paymentNumbers.imepay
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-semibold ${
                      method === 'Khalti' ? 'bg-[#5C2D91]' : 'bg-[#E31E24]'
                    }`}
                  >
                    {copiedKey === method ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === method ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              Transaction ID (TrxID / Reference Code)
            </label>
            <input
              type="text"
              required
              value={trxId}
              onChange={(e) => setTrxId(e.target.value)}
              placeholder="Enter transaction ID from receipt"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-sm uppercase text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
              Private Payment Screenshot (Required)
            </label>
            <label className="flex items-center justify-center gap-2 w-full px-4 py-3.5 rounded-xl border border-dashed border-[#0284C7]/50 bg-[#0284C7]/5 hover:bg-[#0284C7]/10 cursor-pointer text-xs font-semibold text-[#0284C7] transition-colors">
              <ImagePlus className="w-4 h-4" />
              <span>
                {compressing
                  ? 'Compressing JPEG...'
                  : screenshot
                    ? `Attached (${Math.round(screenshot.sizeBytes / 1024)} KB JPEG)`
                    : 'Upload Payment Receipt Screenshot'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePickFile(e, setScreenshot)}
                className="hidden"
              />
            </label>

            {screenshot && (
              <div className="mt-2.5 flex items-center gap-3 p-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]">
                <img
                  src={screenshot.previewDataUrl}
                  alt="Deposit receipt preview"
                  className="w-14 h-14 object-cover rounded-lg border border-[#E2E8F0]"
                />
                <div className="text-xs text-[#475569]">
                  <p className="font-semibold text-[#0F172A] flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-[#10B981]" />
                    Encrypted & Admin-Only
                  </p>
                  <p className="font-mono text-[11px] mt-0.5">
                    {Math.round(screenshot.sizeBytes / 1024)} KB · image/jpeg
                  </p>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || compressing}
            className="w-full py-3 rounded-xl bg-[#0284C7] text-white font-bold text-sm hover:bg-sky-700 disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Submitting Deposit...' : 'Submit Deposit Request'}
          </button>
        </form>

        {/* Live Deposit History */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F172A]">Your Deposit History</h2>
            <span className="font-mono text-xs text-[#475569] tabular-nums">
              {myDeposits.length} records
            </span>
          </div>

          {myDeposits.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Wallet className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-[#0F172A]">No deposits yet</p>
              <p className="text-xs text-[#475569]">
                Submitted wallet deposits and eSewa QR payments appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {myDeposits.map((dep) => (
                <div
                  key={dep.id}
                  className="rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                        {formatNpr(dep.amount)}
                      </p>
                      <p className="text-xs text-[#475569]">
                        {dep.method} · TrxID: <span className="font-mono">{dep.trxId}</span>
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold capitalize px-2.5 py-0.5 rounded-lg ${
                        dep.status === 'approved'
                          ? 'bg-[#10B981]/15 text-[#047857]'
                          : dep.status === 'rejected'
                            ? 'bg-[#E11D48]/15 text-[#be123c]'
                            : 'bg-[#F59E0B]/15 text-[#b45309]'
                      }`}
                    >
                      {dep.status}
                    </span>
                  </div>

                  {dep.gameName && (
                    <p className="text-[11px] text-[#475569]">
                      Linked Order: <strong className="text-[#0F172A]">{dep.gameName}</strong> ({dep.productName})
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-1.5 border-t border-[#E2E8F0] text-[11px] text-[#475569]">
                    <span>{formatTimestamp(dep.date)}</span>
                    {dep.hasScreenshot ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#10B981]">
                        <Lock className="w-3 h-3" />
                        Private Proof Attached
                      </span>
                    ) : (
                      dep.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setUploadTargetDeposit(dep);
                            setModalShot(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0284C7] text-white font-semibold hover:bg-sky-700"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload Payment Screenshot</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upload Missing Screenshot Modal */}
      {uploadTargetDeposit && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F172A]">
                Upload Payment Screenshot
              </h3>
              <button
                type="button"
                onClick={() => setUploadTargetDeposit(null)}
                className="p-1 text-[#475569]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#475569]">
              Deposit <strong className="font-mono">{uploadTargetDeposit.trxId}</strong> ·{' '}
              <strong className="font-mono">{formatNpr(uploadTargetDeposit.amount)}</strong>
            </p>
            <label className="flex items-center justify-center gap-2 w-full px-4 py-4 rounded-xl border border-dashed border-[#0284C7] bg-[#0284C7]/5 cursor-pointer text-xs font-semibold text-[#0284C7]">
              <ImagePlus className="w-4 h-4" />
              <span>
                {modalShot
                  ? `Ready (${Math.round(modalShot.sizeBytes / 1024)} KB JPEG)`
                  : 'Choose Payment Screenshot'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePickFile(e, setModalShot)}
                className="hidden"
              />
            </label>
            {modalShot && (
              <img
                src={modalShot.previewDataUrl}
                alt="Preview"
                className="w-full max-h-48 object-contain rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]"
              />
            )}
            <button
              type="button"
              disabled={!modalShot || modalBusy}
              onClick={handleAttachDepositProof}
              className="w-full py-2.5 rounded-xl bg-[#0284C7] text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50"
            >
              {modalBusy ? 'Uploading...' : 'Submit Private Screenshot'}
            </button>
          </div>
        </div>
      )}

      {showHowToVideo && videoSettings.howToAddMoney && (
        <VideoPlayerModal
          title="How to Add Money"
          rawUrl={videoSettings.howToAddMoney}
          onClose={() => setShowHowToVideo(false)}
        />
      )}
    </div>
  );
}
