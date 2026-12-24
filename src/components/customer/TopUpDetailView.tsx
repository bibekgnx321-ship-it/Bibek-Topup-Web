import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useServiceProducts } from '../../hooks/useFirestoreData';
import {
  createPendingEsewaOrder,
  placeEsewaQrOrderWithProof,
  placeWalletOrder,
} from '../../services/firestoreService';
import type {
  AdminPaymentNumbers,
  ServiceDoc,
  UserProfile,
} from '../../types';
import { formatNpr, maskFallbackEmail } from '../../utils/format';
import {
  lookupFreeFirePlayer,
  type FreeFirePlayerInfo,
} from '../../utils/freeFireLookup';
import { compressPaymentScreenshot, type CompressedScreenshot } from '../../utils/imageCompress';
import { OfficialEsewaQrCard, SafeImage } from '../common/BrandAndHelpers';

export function TopUpDetailView({
  service,
  user,
  userProfile,
  paymentNumbers,
  onBack,
  onGoAddMoney,
  onOrderCreatedWithProof,
  onCreatePendingOrderAndUpload,
  onToast,
}: {
  service: ServiceDoc;
  user: User;
  userProfile: UserProfile | null;
  paymentNumbers: AdminPaymentNumbers;
  onBack: () => void;
  onGoAddMoney: () => void;
  onOrderCreatedWithProof: () => void;
  onCreatePendingOrderAndUpload: (orderId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const { products, loading } = useServiceProducts(service.id);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [checkedPlayer, setCheckedPlayer] = useState<FreeFirePlayerInfo | null>(null);
  const [uidError, setUidError] = useState<string | null>(null);
  const [showUidDetails, setShowUidDetails] = useState(true);
  const [checkingUid, setCheckingUid] = useState(false);
  const lookupAbortRef = useRef<AbortController | null>(null);

  const [paymentMode, setPaymentMode] = useState<'Wallet' | 'eSewa QR'>('Wallet');
  const [trxId, setTrxId] = useState('');
  const [screenshot, setScreenshot] = useState<CompressedScreenshot | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    lookupAbortRef.current?.abort();
    lookupAbortRef.current = null;
    setSelectedProductId(null);
    setCheckedPlayer(null);
    setUidError(null);
    setCheckingUid(false);
    setShowConfirmModal(false);
  }, [service.id]);

  useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
    };
  }, []);

  const balance = userProfile?.balance ?? 0;
  const effectiveProduct =
    (selectedProductId ? products.find((p) => p.id === selectedProductId) : null) ||
    products[0] ||
    null;
  const rulesList = service.rules
    ? service.rules
        .split(/\r?\n/)
        .map((r) => r.trim())
        .filter(Boolean)
    : [];

  const handleCheckPlayerName = async () => {
    const cleanUid = playerId.trim();
    if (!cleanUid) {
      setUidError('Please enter your Player UID first.');
      onToast('error', 'Please enter your Player UID first.');
      return;
    }

    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;

    setCheckingUid(true);
    setCheckedPlayer(null);
    setUidError(null);
    try {
      const info = await lookupFreeFirePlayer(cleanUid, controller.signal);
      if (controller.signal.aborted) return;
      setCheckedPlayer(info);
      setShowUidDetails(true);
      onToast('success', `Player verified: ${info.name}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not verify Player UID right now. You can still place your order.';
      setUidError(msg);
      onToast('error', msg);
    } finally {
      if (lookupAbortRef.current === controller) {
        lookupAbortRef.current = null;
        setCheckingUid(false);
      }
    }
  };

  const handleScreenshotPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setScreenshot(compressed);
      onToast(
        'success',
        `Screenshot ready (${Math.round(compressed.sizeBytes / 1024)} KB compressed JPEG).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Screenshot compression failed.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleWalletCheckout = async () => {
    if (!effectiveProduct) return;
    if (service.type !== 'code' && !playerId.trim()) {
      onToast('error', 'Please enter your Player UID.');
      return;
    }
    if (balance < effectiveProduct.price) {
      onToast('error', 'Insufficient wallet balance. Please Add Money.');
      return;
    }

    setSubmitting(true);
    try {
      await placeWalletOrder({
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        service,
        product: effectiveProduct,
        playerId,
      });
      onToast('success', 'Order placed successfully using Wallet Balance!');
      onOrderCreatedWithProof();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEsewaConfirm = () => {
    if (!effectiveProduct) return;
    if (service.type !== 'code' && !playerId.trim()) {
      onToast('error', 'Please enter your Player UID first.');
      return;
    }
    if (trxId.trim().length < 4) {
      onToast('error', 'Please enter your eSewa Transaction ID.');
      return;
    }
    if (!screenshot) {
      onToast('error', 'Please select your eSewa payment screenshot.');
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmEsewaOrder = async () => {
    if (!effectiveProduct || !screenshot) return;
    setSubmitting(true);
    try {
      await placeEsewaQrOrderWithProof({
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        userPhone: userProfile?.phone || user.phoneNumber || undefined,
        service,
        product: effectiveProduct,
        playerId,
        trxId,
        screenshot,
      });
      setShowConfirmModal(false);
      onToast('success', 'eSewa QR order & private screenshot submitted for admin verification!');
      onOrderCreatedWithProof();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePendingFirst = async () => {
    if (!effectiveProduct) return;
    if (service.type !== 'code' && !playerId.trim()) {
      onToast('error', 'Please enter your Player UID first.');
      return;
    }
    setSubmitting(true);
    try {
      const orderId = await createPendingEsewaOrder({
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        service,
        product: effectiveProduct,
        playerId,
      });
      onToast('info', 'Pending order created! Upload your payment screenshot now.');
      onCreatePendingOrderAndUpload(orderId);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create pending order.');
    } finally {
      setSubmitting(false);
    }
  };

  const isOutOfStock =
    service.type === 'code' &&
    effectiveProduct &&
    (effectiveProduct.stockCount ?? 0) <= 0;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] hover:border-[#0284C7] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Store</span>
        </button>

        <div className="text-right">
          <span className="text-xs text-[#475569] block">Wallet Balance</span>
          <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
            {formatNpr(balance)}
          </span>
        </div>
      </div>

      {/* Service Banner Header */}
      <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 sm:p-5 flex items-center gap-4">
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-[#EBF0F7] shrink-0">
          <SafeImage
            src={service.image}
            alt={service.name}
            className="w-full h-full object-cover"
            fallbackLabel={service.name}
          />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold text-[#0F172A] tracking-tight">
            {service.name}
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            {service.type === 'code'
              ? 'Instant Redeem Voucher · Auto-delivered upon verification'
              : service.type === 'auto-topup'
                ? 'Fast Auto-TopUp · Verified Player UID delivery'
                : 'Direct Player UID Top-Up · Fast Nepal delivery'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Step 1 & Step 2 & Rules */}
        <div className="lg:col-span-7 space-y-6">
          {/* STEP 1: Select Package */}
          <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A]">
                1. Select Recharge Package
              </h2>
              <span className="text-xs text-[#475569] tabular-nums">
                {products.length} options
              </span>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-20 rounded-xl bg-[#EBF0F7] animate-pulse" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <p className="text-sm text-[#475569] py-6 text-center">
                No packages added for this service yet.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {products.map((prod) => {
                  const selected = effectiveProduct?.id === prod.id;
                  const soldOut = service.type === 'code' && (prod.stockCount ?? 0) <= 0;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => setSelectedProductId(prod.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                        selected
                          ? 'bg-[#0284C7]/5 border-[#0284C7] ring-1 ring-[#0284C7]'
                          : 'bg-white border-[#E2E8F0] hover:border-slate-300'
                      } ${soldOut ? 'opacity-65' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-bold text-[#0F172A] leading-snug">
                          {prod.name}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-sm font-bold text-[#0284C7] tabular-nums">
                          {formatNpr(prod.price)}
                        </span>
                        {service.type === 'code' && (
                          <span
                            className={`text-[11px] font-semibold ${
                              soldOut ? 'text-[#E11D48]' : 'text-[#10B981]'
                            }`}
                          >
                            {soldOut ? 'Stock Out' : `${prod.stockCount ?? 0} left`}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* STEP 2: Player UID (hidden for code services) */}
          {service.type !== 'code' && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0F172A]">
                  2. Enter Player UID
                </h2>
                <span className="text-[11px] font-medium text-[#475569]">
                  8–11 digits
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={playerId}
                  onChange={(e) => {
                    lookupAbortRef.current?.abort();
                    lookupAbortRef.current = null;
                    setCheckingUid(false);
                    setPlayerId(e.target.value);
                    setCheckedPlayer(null);
                    setUidError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCheckPlayerName();
                    }
                  }}
                  placeholder="Enter Free Fire UID (e.g. 8674177274)"
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-sm text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="button"
                  onClick={handleCheckPlayerName}
                  disabled={checkingUid}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {checkingUid ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{checkingUid ? 'Checking...' : 'Check UID'}</span>
                </button>
              </div>

              {uidError && (
                <div className="rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/30 px-3.5 py-2.5 text-xs font-medium text-[#be123c] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{uidError}</span>
                </div>
              )}

              {checkedPlayer && (
                <div className="rounded-xl bg-[#10B981]/5 border border-[#10B981]/35 overflow-hidden">
                  <div className="px-4 py-3 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#047857] uppercase tracking-wide">
                          Verified Player
                        </p>
                        <p className="text-base font-bold text-[#0F172A] break-words leading-snug">
                          {checkedPlayer.name}
                        </p>
                        <p className="text-xs font-mono text-[#475569] mt-0.5">
                          UID: {checkedPlayer.uid}
                          {(checkedPlayer.region || checkedPlayer.regionName) && (
                            <span className="font-sans">
                              {' '}
                              · {checkedPlayer.regionFlag ? `${checkedPlayer.regionFlag} ` : ''}
                              {checkedPlayer.regionName || checkedPlayer.region}
                              {checkedPlayer.region && checkedPlayer.regionName
                                ? ` (${checkedPlayer.region})`
                                : ''}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowUidDetails((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#10B981]/30 text-[11px] font-semibold text-[#047857] hover:bg-[#10B981]/10 whitespace-nowrap shrink-0"
                    >
                      <span>{showUidDetails ? 'Hide' : 'Details'}</span>
                      {showUidDetails ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {showUidDetails && (
                    <div className="px-4 pb-3.5 pt-2.5 border-t border-[#10B981]/20 space-y-2.5">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {checkedPlayer.level !== undefined && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Award className="w-3 h-3 text-[#0284C7]" />
                              Level
                            </span>
                            <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                              {checkedPlayer.level}
                            </span>
                          </div>
                        )}

                        {checkedPlayer.likes !== undefined && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Heart className="w-3 h-3 text-[#E11D48]" />
                              Likes
                            </span>
                            <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                              {checkedPlayer.likes.toLocaleString('en-US')}
                            </span>
                          </div>
                        )}

                        {checkedPlayer.honorScore !== undefined && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-[#10B981]" />
                              Honor Score
                            </span>
                            <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                              {checkedPlayer.honorScore}
                            </span>
                          </div>
                        )}

                        {checkedPlayer.brTier && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Trophy className="w-3 h-3 text-[#F59E0B]" />
                              BR Rank
                            </span>
                            <span className="text-xs font-bold text-[#0F172A] block leading-snug mt-0.5">
                              {checkedPlayer.brTier}
                              {checkedPlayer.brPoints !== undefined
                                ? ` · ${checkedPlayer.brPoints.toLocaleString('en-US')}`
                                : ''}
                            </span>
                          </div>
                        )}

                        {checkedPlayer.csTier && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Swords className="w-3 h-3 text-[#0284C7]" />
                              CS Rank
                            </span>
                            <span className="text-xs font-bold text-[#0F172A] block leading-snug mt-0.5">
                              {checkedPlayer.csTier}
                              {checkedPlayer.csPoints !== undefined
                                ? ` · ${checkedPlayer.csPoints.toLocaleString('en-US')}`
                                : ''}
                            </span>
                          </div>
                        )}

                        {checkedPlayer.guildName && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Users className="w-3 h-3 text-[#0F172A]" />
                              Guild
                            </span>
                            <span className="text-xs font-bold text-[#0F172A] block truncate mt-0.5">
                              {checkedPlayer.guildName}
                            </span>
                            {(checkedPlayer.guildLevel !== undefined ||
                              checkedPlayer.guildMembers !== undefined) && (
                              <span className="text-[10px] font-mono text-[#475569] block">
                                {checkedPlayer.guildLevel !== undefined
                                  ? `Lvl ${checkedPlayer.guildLevel}`
                                  : ''}
                                {checkedPlayer.guildLevel !== undefined &&
                                checkedPlayer.guildMembers !== undefined
                                  ? ' · '
                                  : ''}
                                {checkedPlayer.guildMembers !== undefined
                                  ? `${checkedPlayer.guildMembers}${
                                      checkedPlayer.guildCapacity !== undefined
                                        ? `/${checkedPlayer.guildCapacity}`
                                        : ''
                                    }`
                                  : ''}
                              </span>
                            )}
                          </div>
                        )}

                        {checkedPlayer.createdAt && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-[#475569]" />
                              Created
                            </span>
                            <span className="text-xs font-semibold text-[#0F172A] block mt-0.5">
                              {checkedPlayer.createdAt}
                            </span>
                            {checkedPlayer.accountAgeYears !== undefined &&
                              checkedPlayer.accountAgeYears > 0 && (
                                <span className="text-[10px] font-mono text-[#475569] block">
                                  {checkedPlayer.accountAgeYears} yrs old
                                </span>
                              )}
                          </div>
                        )}

                        {checkedPlayer.lastLogin && (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2">
                            <span className="text-[11px] text-[#475569] flex items-center gap-1">
                              <Clock className="w-3 h-3 text-[#475569]" />
                              Last Login
                            </span>
                            <span className="text-xs font-semibold text-[#0F172A] block mt-0.5">
                              {checkedPlayer.lastLogin}
                            </span>
                          </div>
                        )}
                      </div>

                      {(checkedPlayer.signature || checkedPlayer.releaseVersion) && (
                        <div className="rounded-lg bg-white/80 border border-[#E2E8F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                          {checkedPlayer.signature && (
                            <span className="italic break-words min-w-0">
                              &ldquo;{checkedPlayer.signature}&rdquo;
                            </span>
                          )}
                          {checkedPlayer.releaseVersion && (
                            <span className="font-mono font-semibold text-[#0F172A] shrink-0">
                              {checkedPlayer.releaseVersion}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Rules & Conditions */}
          {rulesList.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-[#0F172A]">Rules & Conditions</h2>
              <ul className="space-y-1.5 text-xs text-[#475569] list-disc pl-4 leading-relaxed">
                {rulesList.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Right: Step 3 Payment Mode */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F172A]">
              {service.type === 'code' ? '2.' : '3.'} Payment Method
            </h2>
            {effectiveProduct && (
              <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
                {formatNpr(effectiveProduct.price)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setPaymentMode('Wallet')}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                paymentMode === 'Wallet'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>Wallet Balance</span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode('eSewa QR')}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                paymentMode === 'eSewa QR'
                  ? 'bg-[#60BB46] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>eSewa QR Pay</span>
            </button>
          </div>

          {!effectiveProduct ? (
            <p className="text-xs text-[#475569]">Select a package to continue.</p>
          ) : paymentMode === 'Wallet' ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#475569]">Package</span>
                  <span className="font-semibold text-[#0F172A]">{effectiveProduct.name}</span>
                </div>
                {service.type !== 'code' && checkedPlayer && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#475569] shrink-0">Player Name</span>
                    <span className="font-semibold text-[#047857] text-right truncate">
                      {checkedPlayer.name}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#475569]">Current Wallet</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {formatNpr(balance)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E2E8F0] pt-2">
                  <span className="text-[#475569]">Order Total</span>
                  <span className="font-mono font-bold text-[#0284C7] tabular-nums">
                    {formatNpr(effectiveProduct.price)}
                  </span>
                </div>
              </div>

              {balance < effectiveProduct.price ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/30 p-3 text-xs text-[#be123c] font-medium">
                    Your wallet balance is insufficient for this package. Add NPR{' '}
                    {(effectiveProduct.price - balance).toLocaleString('en-NP')} or pay directly via eSewa QR.
                  </div>
                  <button
                    type="button"
                    onClick={onGoAddMoney}
                    className="w-full py-3 rounded-xl bg-[#F59E0B] text-[#0F172A] font-bold text-sm hover:bg-amber-400 transition-colors"
                  >
                    Add Money to Wallet
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submitting || Boolean(isOutOfStock)}
                  onClick={handleWalletCheckout}
                  className="w-full py-3 rounded-xl bg-[#0284C7] text-white font-bold text-sm hover:bg-sky-700 disabled:opacity-50 transition-colors"
                >
                  {isOutOfStock
                    ? 'Stock Out'
                    : submitting
                      ? 'Processing Order...'
                      : `Pay ${formatNpr(effectiveProduct.price)} from Wallet`}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <OfficialEsewaQrCard
                esewaNumber={paymentNumbers.esewa}
                amount={effectiveProduct.price}
                onCopy={(m) => onToast('info', m)}
              />

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    eSewa Transaction ID (TrxID)
                  </label>
                  <input
                    type="text"
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value)}
                    placeholder="e.g. 0A7X9K2M"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-sm uppercase text-[#0F172A] focus:outline-none focus:border-[#60BB46]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Private Payment Screenshot (Required)
                  </label>
                  <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-[#0284C7]/50 bg-[#0284C7]/5 hover:bg-[#0284C7]/10 cursor-pointer text-xs font-semibold text-[#0284C7] transition-colors">
                    <ImagePlus className="w-4 h-4" />
                    <span>
                      {compressing
                        ? 'Compressing JPEG...'
                        : screenshot
                          ? `Screenshot Attached (${Math.round(screenshot.sizeBytes / 1024)} KB)`
                          : 'Select eSewa Screenshot'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleScreenshotPick}
                      className="hidden"
                    />
                  </label>
                  {screenshot && (
                    <div className="mt-2 flex items-center gap-3 p-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]">
                      <img
                        src={screenshot.previewDataUrl}
                        alt="Compressed payment screenshot preview"
                        className="w-14 h-14 object-cover rounded-lg border border-[#E2E8F0]"
                      />
                      <div className="text-[11px] text-[#475569] flex-1">
                        <p className="font-semibold text-[#0F172A] flex items-center gap-1">
                          <Lock className="w-3 h-3 text-[#10B981]" />
                          Private Admin-Only Proof
                        </p>
                        <p className="font-mono mt-0.5">
                          {Math.round(screenshot.sizeBytes / 1024)} KB · image/jpeg
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={submitting || compressing || Boolean(isOutOfStock)}
                  onClick={handleOpenEsewaConfirm}
                  className="w-full py-3 rounded-xl bg-[#60BB46] text-white font-bold text-sm hover:bg-[#52a63b] disabled:opacity-50 transition-colors"
                >
                  {isOutOfStock ? 'Stock Out' : 'Review & Submit eSewa QR Order'}
                </button>

                <button
                  type="button"
                  disabled={submitting || Boolean(isOutOfStock)}
                  onClick={handleCreatePendingFirst}
                  className="w-full py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-[#0F172A] font-semibold text-xs hover:bg-[#EBF0F7] disabled:opacity-50 transition-colors"
                >
                  Create Pending Order First (Upload Screenshot After)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* eSewa QR Confirmation Modal */}
      {showConfirmModal && effectiveProduct && screenshot && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm eSewa QR Order"
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F172A]">Confirm eSewa QR Order</h3>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1 text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#475569]">Game</span>
                <span className="font-semibold text-[#0F172A]">{service.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">Package</span>
                <span className="font-semibold text-[#0F172A]">{effectiveProduct.name}</span>
              </div>
              {service.type !== 'code' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Player UID</span>
                    <span className="font-mono font-semibold text-[#0F172A]">{playerId}</span>
                  </div>
                  {checkedPlayer && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#475569] shrink-0">Player Name</span>
                      <span className="font-semibold text-[#047857] text-right truncate">
                        {checkedPlayer.name}
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between">
                <span className="text-[#475569]">TrxID</span>
                <span className="font-mono font-semibold text-[#0F172A] uppercase">
                  {trxId.trim()}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5">
                <span className="text-[#475569]">Amount</span>
                <span className="font-mono font-bold text-[#60BB46]">
                  {formatNpr(effectiveProduct.price)}
                </span>
              </div>
            </div>

            <img
              src={screenshot.previewDataUrl}
              alt="Payment proof"
              className="w-full max-h-48 object-contain rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]"
            />

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#475569] hover:bg-[#F4F7FB]"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmEsewaOrder}
                className="flex-1 py-2.5 rounded-xl bg-[#60BB46] text-white text-xs font-bold hover:bg-[#52a63b] disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
