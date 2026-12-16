import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  ImagePlus,
  Lock,
  Receipt,
  Upload,
  X,
} from 'lucide-react';
import { attachOrderPaymentProof } from '../../services/firestoreService';
import type { AdminPaymentNumbers, OrderDoc, UserProfile } from '../../types';
import { formatNpr, formatTimestamp, maskFallbackEmail } from '../../utils/format';
import {
  compressPaymentScreenshot,
  type CompressedScreenshot,
} from '../../utils/imageCompress';
import { OfficialEsewaQrCard } from '../common/BrandAndHelpers';

export function OrdersTab({
  user,
  userProfile,
  myOrders,
  paymentNumbers,
  pendingUploadOrderId,
  onClearPendingUploadOrderId,
  onToast,
}: {
  user: User;
  userProfile: UserProfile | null;
  myOrders: OrderDoc[];
  paymentNumbers: AdminPaymentNumbers;
  pendingUploadOrderId: string | null;
  onClearPendingUploadOrderId: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderDoc['status']>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [proofModalOrder, setProofModalOrder] = useState<OrderDoc | null>(null);
  const [modalTrxId, setModalTrxId] = useState('');
  const [modalShot, setModalShot] = useState<CompressedScreenshot | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!pendingUploadOrderId) return;
    const match = myOrders.find((o) => o.id === pendingUploadOrderId);
    if (match && !match.hasScreenshot && match.status === 'pending') {
      setProofModalOrder(match);
      setModalTrxId(match.paymentTrxId || '');
      setModalShot(null);
      onClearPendingUploadOrderId();
    }
  }, [pendingUploadOrderId, myOrders, onClearPendingUploadOrderId]);

  const filteredOrders = myOrders.filter((o) =>
    statusFilter === 'all' ? true : o.status === statusFilter
  );

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      onToast('success', 'Voucher / Redeem code copied!');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onToast('error', 'Failed to copy code.');
    }
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setModalShot(compressed);
      onToast('success', `Screenshot ready (${Math.round(compressed.sizeBytes / 1024)} KB).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmitOrderProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || compressing || !proofModalOrder || !modalShot) return;
    if (modalTrxId.trim().length < 4) {
      onToast('error', 'Please enter your eSewa Transaction ID.');
      return;
    }
    setSubmitting(true);
    try {
      await attachOrderPaymentProof({
        orderId: proofModalOrder.id,
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        userPhone: userProfile?.phone || user.phoneNumber || undefined,
        trxId: modalTrxId,
        screenshot: modalShot,
      });
      setProofModalOrder(null);
      setModalTrxId('');
      setModalShot(null);
      onToast('success', 'Payment proof uploaded! Admin will verify shortly.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to upload proof.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">Order History</h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Track live top-up progress, payment verification, and instant voucher codes.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E8F0] overflow-x-auto">
          {(['all', 'pending', 'processing', 'success', 'cancel'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
          <Receipt className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A]">No orders found</p>
          <p className="text-xs text-[#475569]">
            Orders placed from the storefront will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredOrders.map((order) => {
            const needsScreenshot =
              order.paymentMethod === 'eSewa QR' &&
              order.status === 'pending' &&
              !order.hasScreenshot;

            return (
              <div
                key={order.id}
                className="rounded-2xl bg-white border border-[#E2E8F0] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-[#0F172A]">{order.gameName}</h3>
                      <span className="text-xs text-[#475569]">· {order.productName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] mt-1">
                      <span>
                        UID:{' '}
                        <strong className="font-mono text-[#0F172A]">{order.playerId}</strong>
                      </span>
                      <span>· {order.paymentMethod}</span>
                      {order.paymentTrxId && (
                        <span>
                          · TrxID:{' '}
                          <strong className="font-mono text-[#0F172A]">
                            {order.paymentTrxId}
                          </strong>
                        </span>
                      )}
                      <span>· {formatTimestamp(order.date)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:flex-col sm:items-end shrink-0">
                    <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
                      {formatNpr(order.price)}
                    </span>
                    <span
                      className={`text-xs font-bold capitalize px-2.5 py-0.5 rounded-lg ${
                        order.status === 'success'
                          ? 'bg-[#10B981]/15 text-[#047857]'
                          : order.status === 'cancel'
                            ? 'bg-[#E11D48]/15 text-[#be123c]'
                            : order.status === 'processing'
                              ? 'bg-[#0284C7]/15 text-[#0369A1]'
                              : 'bg-[#F59E0B]/15 text-[#b45309]'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>

                {/* Payment Verification Status */}
                {order.paymentStatus && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EBF0F7] text-xs">
                    <span
                      className={`font-semibold ${
                        order.paymentStatus === 'verified'
                          ? 'text-[#10B981]'
                          : order.paymentStatus === 'rejected'
                            ? 'text-[#E11D48]'
                            : 'text-[#F59E0B]'
                      }`}
                    >
                      {order.paymentStatus === 'verified'
                        ? 'Payment Verified'
                        : order.paymentStatus === 'rejected'
                          ? 'Payment Rejected'
                          : 'Payment Pending Verification'}
                    </span>

                    {order.hasScreenshot && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#10B981]">
                        <Lock className="w-3 h-3" />
                        Private Proof Uploaded
                      </span>
                    )}
                  </div>
                )}

                {/* Delivered Voucher / Redeem Code */}
                {order.redeemCode && (
                  <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#047857] block">
                        Delivered Voucher / Redeem Code
                      </span>
                      <span className="font-mono text-sm font-bold text-[#0F172A] break-all">
                        {order.redeemCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(order.id, order.redeemCode!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981] text-white text-xs font-bold shrink-0 hover:bg-emerald-600"
                    >
                      {copiedId === order.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === order.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}

                {order.refunded && (
                  <p className="text-xs font-semibold text-[#0284C7]">
                    Amount refunded to your Wallet Balance.
                  </p>
                )}

                {/* Upload Screenshot CTA for pending QR orders missing screenshot */}
                {needsScreenshot && (
                  <div className="pt-2 border-t border-[#EBF0F7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs text-[#b45309] font-medium">
                      Awaiting your eSewa Transaction ID & screenshot to verify payment.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setProofModalOrder(order);
                        setModalTrxId(order.paymentTrxId || '');
                        setModalShot(null);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#60BB46] text-white text-xs font-bold hover:bg-[#52a63b] whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Payment Screenshot</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Proof Modal */}
      {proofModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Upload Payment Screenshot"
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  Upload Payment Screenshot
                </h3>
                <p className="text-xs text-[#475569]">
                  {proofModalOrder.gameName} · {proofModalOrder.productName} (
                  {formatNpr(proofModalOrder.price)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModalOrder(null)}
                className="p-1 text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <OfficialEsewaQrCard
              esewaNumber={paymentNumbers.esewa}
              amount={proofModalOrder.price}
              onCopy={(m) => onToast('info', m)}
            />

            <form onSubmit={handleSubmitOrderProof} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  eSewa Transaction ID (TrxID)
                </label>
                <input
                  type="text"
                  required
                  value={modalTrxId}
                  onChange={(e) => setModalTrxId(e.target.value)}
                  placeholder="Enter TrxID"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-sm uppercase text-[#0F172A] focus:outline-none focus:border-[#60BB46]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Private Payment Screenshot
                </label>
                <label className="flex items-center justify-center gap-2 w-full px-4 py-3.5 rounded-xl border border-dashed border-[#0284C7] bg-[#0284C7]/5 cursor-pointer text-xs font-semibold text-[#0284C7]">
                  <ImagePlus className="w-4 h-4" />
                  <span>
                    {compressing
                      ? 'Compressing JPEG...'
                      : modalShot
                        ? `Attached (${Math.round(modalShot.sizeBytes / 1024)} KB)`
                        : 'Select Payment Screenshot'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePickFile}
                    className="hidden"
                  />
                </label>
                {modalShot && (
                  <img
                    src={modalShot.previewDataUrl}
                    alt="Screenshot preview"
                    className="mt-2 w-full max-h-44 object-contain rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]"
                  />
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || compressing || !modalShot}
                className="w-full py-3 rounded-xl bg-[#60BB46] text-white text-sm font-bold hover:bg-[#52a63b] disabled:opacity-50"
              >
                {submitting ? 'Submitting Proof...' : 'Submit Payment Proof'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
