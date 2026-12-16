import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  MailCheck,
  MessageSquare,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  submitCustomerIdSellRequest,
  submitIdInquiry,
} from '../../services/firestoreService';
import type {
  ChatMessageDoc,
  GameIdListing,
  IdInquiryDoc,
  IdSellSubmission,
  UserProfile,
} from '../../types';
import { formatNpr, formatTimestamp, maskFallbackEmail } from '../../utils/format';
import {
  MAX_ID_SCREENSHOT_BYTES,
  compressImageWithLimit,
  encodeBoundedVideoClip,
  type CompressedScreenshot,
  type EncodedVideoClip,
} from '../../utils/imageCompress';
import { SafeImage, VideoPlayerModal } from '../common/BrandAndHelpers';
import { ThreadChatPanel } from '../common/ThreadChatPanel';

export function IdMarketplaceView({
  gameIds,
  myInquiries,
  mySellRequests,
  fallbackMessagesByThread,
  user,
  userProfile,
  onBack,
  onToast,
}: {
  gameIds: GameIdListing[];
  myInquiries: IdInquiryDoc[];
  mySellRequests: IdSellSubmission[];
  fallbackMessagesByThread: Record<string, ChatMessageDoc[]>;
  user: User;
  userProfile: UserProfile | null;
  onBack: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [sectionTab, setSectionTab] = useState<'browse' | 'sell' | 'inquiries'>('browse');
  const [filterStatus, setFilterStatus] = useState<'all' | 'available' | 'sold'>('all');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [videoModal, setVideoModal] = useState<{ title: string; url: string } | null>(null);

  // Buyer Inquiry form state
  const [requestType, setRequestType] = useState<'purchase' | 'inquiry'>('purchase');
  const [contactInfo, setContactInfo] = useState(userProfile?.phone || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Customer Sell ID Form Modal state
  const [showSellModal, setShowSellModal] = useState(false);
  const [sellGameName, setSellGameName] = useState('Free Fire');
  const [sellTitle, setSellTitle] = useState('');
  const [sellRank, setSellRank] = useState('');
  const [sellLevel, setSellLevel] = useState('');
  const [sellAskingPrice, setSellAskingPrice] = useState('');
  const [sellLastPrice, setSellLastPrice] = useState('');
  const [sellContact, setSellContact] = useState(userProfile?.phone || '');
  const [sellGmailBound, setSellGmailBound] = useState(false);
  const [sellGmailNote, setSellGmailNote] = useState('');
  const [sellDescription, setSellDescription] = useState('');
  const [sellVideoUrl, setSellVideoUrl] = useState('');
  const [gmailBindShot, setGmailBindShot] = useState<CompressedScreenshot | null>(null);
  const [idShots, setIdShots] = useState<CompressedScreenshot[]>([]);
  const [videoClip, setVideoClip] = useState<EncodedVideoClip | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [sellSubmitting, setSellSubmitting] = useState(false);

  // Active Chat Thread Modal
  const [chatTarget, setChatTarget] = useState<{
    collection: 'id_sell_requests' | 'id_inquiries';
    id: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (userProfile?.phone) {
      if (!contactInfo) setContactInfo(userProfile.phone);
      if (!sellContact) setSellContact(userProfile.phone);
    }
  }, [userProfile?.phone]);

  const selectedListing = selectedListingId
    ? gameIds.find((g) => g.id === selectedListingId) || null
    : null;
  const safePhotoIndex =
    selectedListing && selectedListing.imageUrls.length > 0
      ? Math.min(photoIndex, selectedListing.imageUrls.length - 1)
      : 0;

  useEffect(() => {
    if (
      selectedListing &&
      selectedListing.imageUrls.length > 0 &&
      photoIndex >= selectedListing.imageUrls.length
    ) {
      setPhotoIndex(0);
    }
  }, [selectedListing, photoIndex]);

  useEffect(() => {
    const objectUrl = videoClip?.previewObjectUrl;
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [videoClip]);

  const filteredListings = gameIds.filter((g) =>
    filterStatus === 'all' ? true : g.status === filterStatus
  );

  const handleOpenListing = (listing: GameIdListing) => {
    setSelectedListingId(listing.id);
    setPhotoIndex(0);
    setContactInfo(userProfile?.phone || '');
    setMessage('');
    setRequestType('purchase');
  };

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListing) return;
    setSubmitting(true);
    try {
      const id = await submitIdInquiry({
        listing: selectedListing,
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        contactInfo,
        requestType,
        message,
      });
      onToast('success', 'Request sent! You can now chat live with Admin.');
      setMessage('');
      setSelectedListingId(null);
      setSectionTab('inquiries');
      setChatTarget({
        collection: 'id_inquiries',
        id,
        title: `${selectedListing.title} · Chat with Admin`,
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePickGmailShot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaBusy(true);
    try {
      const compressed = await compressImageWithLimit(file, MAX_ID_SCREENSHOT_BYTES, 1280);
      setGmailBindShot(compressed);
      onToast('success', 'Gmail bind screenshot attached.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Image compression failed.');
    } finally {
      setMediaBusy(false);
      e.target.value = '';
    }
  };

  const handlePickIdShots = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setMediaBusy(true);
    try {
      const remainingSlots = Math.max(0, 5 - idShots.length);
      const picked = files.slice(0, remainingSlots);
      if (picked.length === 0) return;
      const compressedList: CompressedScreenshot[] = [];
      for (const f of picked) {
        compressedList.push(await compressImageWithLimit(f, MAX_ID_SCREENSHOT_BYTES, 1280));
      }
      setIdShots((prev) => [...prev, ...compressedList].slice(0, 5));
      onToast('success', `Added ${compressedList.length} ID screenshot(s).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Image compression failed.');
    } finally {
      setMediaBusy(false);
      e.target.value = '';
    }
  };

  const handlePickVideoClip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaBusy(true);
    try {
      const encoded = await encodeBoundedVideoClip(file);
      setVideoClip(encoded);
      onToast('success', `Video clip ready (${Math.round(encoded.sizeBytes / 1024)} KB).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Video error.');
    } finally {
      setMediaBusy(false);
      e.target.value = '';
    }
  };

  const resetSellForm = () => {
    setSellGameName('Free Fire');
    setSellTitle('');
    setSellRank('');
    setSellLevel('');
    setSellAskingPrice('');
    setSellLastPrice('');
    setSellContact(userProfile?.phone || '');
    setSellGmailBound(false);
    setSellGmailNote('');
    setSellDescription('');
    setSellVideoUrl('');
    setGmailBindShot(null);
    setIdShots([]);
    setVideoClip(null);
  };

  const handleSubmitSellRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const asking = Number(sellAskingPrice);
    const last = Number(sellLastPrice);
    if (!Number.isFinite(asking) || asking < 50) {
      onToast('error', 'Preferred rate must be at least NPR 50.');
      return;
    }
    if (!Number.isFinite(last) || last < 50 || last > asking) {
      onToast('error', 'Last price must be at least NPR 50 and <= your preferred rate.');
      return;
    }
    if (!gmailBindShot) {
      onToast('error', 'Please upload your Gmail bind proof screenshot.');
      return;
    }
    if (idShots.length === 0) {
      onToast('error', 'Please upload at least 1 Free Fire ID screenshot.');
      return;
    }
    const submittedTitle = sellTitle.trim();
    setSellSubmitting(true);
    try {
      const { id: reqId, storageMode } = await submitCustomerIdSellRequest({
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || maskFallbackEmail(user.uid),
        contactInfo: sellContact,
        gameName: sellGameName,
        title: submittedTitle,
        rank: sellRank,
        level: sellLevel,
        askingPrice: asking,
        lastPrice: last,
        gmailBound: sellGmailBound,
        gmailBindNote: sellGmailNote,
        description: sellDescription,
        videoUrl: sellVideoUrl,
        gmailBindScreenshot: gmailBindShot,
        idScreenshots: idShots,
        videoClip: videoClip
          ? {
              bytes: videoClip.bytes,
              sizeBytes: videoClip.sizeBytes,
              mimeType: videoClip.mimeType,
            }
          : null,
      });
      resetSellForm();
      setShowSellModal(false);
      setSectionTab('sell');
      onToast('success', 'Your Free Fire ID submission was sent to Admin for review!');
      setChatTarget({
        collection: storageMode === 'inquiry_fallback' ? 'id_inquiries' : 'id_sell_requests',
        id: reqId,
        title: `Sell Request · ${submittedTitle}`,
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSellSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] hover:border-[#0284C7]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <button
          type="button"
          onClick={() => setShowSellModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F59E0B] text-[#0F172A] text-xs sm:text-sm font-bold hover:bg-amber-400 transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Sell Your Free Fire ID</span>
        </button>
      </div>

      {/* Hero Banner */}
      <div className="rounded-2xl bg-[#0F172A] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
            <Store className="w-4 h-4" />
            <span>VERIFIED ADMIN ESCROW</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Online Game ID Buy & Sell Marketplace
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Buy verified accounts or submit your Gmail-bound Free Fire ID with your expected &amp; last price and chat directly with Admin.
          </p>
        </div>
        <div className="font-mono text-right shrink-0">
          <span className="text-xs text-slate-400 block">Available IDs</span>
          <span className="text-2xl font-bold text-[#10B981] tabular-nums">
            {gameIds.filter((g) => g.status === 'available').length}
          </span>
        </div>
      </div>

      {/* Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E8F0] overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSectionTab('browse')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'browse'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Browse IDs ({gameIds.length})
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('sell')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'sell'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            My Sell Submissions ({mySellRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('inquiries')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'inquiries'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            My Buy Inquiries ({myInquiries.length})
          </button>
        </div>

        {sectionTab === 'browse' && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E8F0]">
            {(['all', 'available', 'sold'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  filterStatus === status
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: BROWSE IDS */}
      {sectionTab === 'browse' && (
        <>
          {filteredListings.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
              <Store className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A]">No ID listings found</p>
              <p className="text-xs text-[#475569]">
                Check back soon or submit your own Free Fire ID for sale.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredListings.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenListing(item)}
                  className="text-left rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden hover:border-[#0284C7] transition-all flex flex-col"
                >
                  <div className="relative aspect-[16/10] w-full bg-[#EBF0F7]">
                    <SafeImage
                      src={item.imageUrls?.[0]}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      fallbackLabel={item.gameName}
                    />
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                        item.status === 'available'
                          ? 'bg-[#10B981] text-white'
                          : 'bg-[#E11D48] text-white'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#0284C7]">{item.gameName}</p>
                      <h3 className="text-base font-bold text-[#0F172A] line-clamp-1 mt-0.5">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#475569] mt-1">
                        Rank: {item.rank || '—'} · Level: {item.level || '—'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#EBF0F7]">
                      <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">
                        {formatNpr(item.price)}
                      </span>
                      <span className="text-xs font-semibold text-[#0284C7]">View Details</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 2: MY SELL SUBMISSIONS */}
      {sectionTab === 'sell' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                Sell Your Free Fire ID to Admin / Storefront
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                Requirement: ID must be Gmail bound with Gmail bind screenshot, ID screenshots/video, your preferred rate, and your last acceptable price.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSellModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0284C7] text-white text-xs font-bold hover:bg-sky-700 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Submit New ID</span>
            </button>
          </div>

          {mySellRequests.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
              <MailCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-[#0F172A]">
                No ID sell submissions yet
              </p>
              <p className="text-xs text-[#475569]">
                Click &ldquo;Submit New ID&rdquo; to list your Free Fire account for Admin review.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {mySellRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-white border border-[#E2E8F0] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#0284C7]">{req.gameName}</span>
                        <h3 className="text-base font-bold text-[#0F172A]">{req.title}</h3>
                      </div>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Rank: {req.rank || '—'} · Level: {req.level || '—'} · Gmail Bound:{' '}
                        <strong className="text-[#10B981]">Yes</strong> · {req.screenshotCount} proof image(s)
                      </p>
                      <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                        <span>
                          Your Rate:{' '}
                          <strong className="font-mono text-[#0F172A]">
                            {formatNpr(req.askingPrice)}
                          </strong>
                        </span>
                        <span>
                          Last Price:{' '}
                          <strong className="font-mono text-[#0284C7]">
                            {formatNpr(req.lastPrice)}
                          </strong>
                        </span>
                        <span className="text-[#475569]">
                          · {formatTimestamp(req.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold capitalize px-2.5 py-1 rounded-lg ${
                          req.status === 'approved'
                            ? 'bg-[#10B981]/15 text-[#047857]'
                            : req.status === 'rejected'
                              ? 'bg-[#E11D48]/15 text-[#be123c]'
                              : 'bg-[#F59E0B]/15 text-[#b45309]'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                  </div>

                  {req.adminNote && (
                    <div className="rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] px-3.5 py-2 text-xs text-[#0F172A]">
                      <strong>Admin Note:</strong> {req.adminNote}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EBF0F7]">
                    <span className="text-[11px] text-[#475569]">
                      {req.publishedListingId
                        ? 'Approved & published live in Browse IDs!'
                        : req.status === 'pending'
                          ? 'Waiting for Admin review'
                          : req.status === 'approved'
                            ? 'Approved by Admin'
                            : 'Rejected by Admin'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setChatTarget({
                          collection:
                            req.storageMode === 'inquiry_fallback'
                              ? 'id_inquiries'
                              : 'id_sell_requests',
                          id: req.id,
                          title: `${req.title} · Chat with Admin`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Message Admin</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY BUY INQUIRIES */}
      {sectionTab === 'inquiries' && (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3">
          <h2 className="text-base font-bold text-[#0F172A]">Your ID Inquiries &amp; Requests</h2>
          {myInquiries.length === 0 ? (
            <p className="text-xs text-[#475569] py-6 text-center">
              You haven&apos;t sent any ID purchase inquiries yet.
            </p>
          ) : (
            <div className="divide-y divide-[#EBF0F7]">
              {myInquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">
                      {inq.listingTitle}{' '}
                      <span className="text-xs font-normal text-[#475569]">
                        ({inq.gameName} · {formatNpr(inq.price)})
                      </span>
                    </p>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {inq.requestType === 'purchase' ? 'Purchase Request' : 'Inquiry'} · Contact:{' '}
                      <span className="font-mono">{inq.contactInfo}</span>
                    </p>
                    {inq.message && (
                      <p className="text-xs text-[#0F172A] mt-1">{inq.message}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-block text-xs font-bold capitalize px-2.5 py-1 rounded-lg ${
                        inq.status === 'completed'
                          ? 'bg-[#10B981]/15 text-[#047857]'
                          : inq.status === 'rejected'
                            ? 'bg-[#E11D48]/15 text-[#be123c]'
                            : inq.status === 'contacted'
                              ? 'bg-[#0284C7]/15 text-[#0369A1]'
                              : 'bg-[#F59E0B]/15 text-[#b45309]'
                      }`}
                    >
                      {inq.status}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setChatTarget({
                          collection: 'id_inquiries',
                          id: inq.id,
                          title: `${inq.listingTitle} · Chat with Admin`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Chat</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SELL MY FREE FIRE ID MODAL */}
      {showSellModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sell Your Free Fire ID"
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-5 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  Sell Your Free Fire ID
                </h2>
                <p className="text-xs text-[#475569]">
                  Submit screenshots, video, expected &amp; last price, and Gmail bind proof to Admin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSellModal(false)}
                className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSellRequest} className="p-5 space-y-4">
              {/* Requirement Notice */}
              <div className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/35 p-3.5 space-y-2">
                <p className="text-xs font-bold text-[#047857] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ID Requirement: Gmail Bind Mandatory</span>
                </p>
                <label className="flex items-start gap-2.5 text-xs text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={sellGmailBound}
                    onChange={(e) => setSellGmailBound(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I confirm this Free Fire ID is linked/bound with <strong>Gmail</strong> (not locked/disabled) and I am attaching the Gmail bind screenshot below.
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Game Name
                  </label>
                  <input
                    type="text"
                    required
                    value={sellGameName}
                    onChange={(e) => setSellGameName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    ID Title (Headline)
                  </label>
                  <input
                    type="text"
                    required
                    value={sellTitle}
                    onChange={(e) => setSellTitle(e.target.value)}
                    placeholder="e.g. Level 72 Evo Max + Criminal Bundle"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Rank
                  </label>
                  <input
                    type="text"
                    value={sellRank}
                    onChange={(e) => setSellRank(e.target.value)}
                    placeholder="e.g. Grandmaster / Heroic"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Account Level
                  </label>
                  <input
                    type="text"
                    value={sellLevel}
                    onChange={(e) => setSellLevel(e.target.value)}
                    placeholder="e.g. 74"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
              </div>

              {/* Dual Pricing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] p-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Preferred / Asking Rate (NPR)
                  </label>
                  <input
                    type="number"
                    required
                    min={50}
                    value={sellAskingPrice}
                    onChange={(e) => setSellAskingPrice(e.target.value)}
                    placeholder="e.g. 8500"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono text-sm font-bold text-[#0F172A]"
                  />
                  <span className="text-[11px] text-[#475569] mt-1 block">
                    Your preferred rate (pasand ka rate)
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0284C7] mb-1">
                    Last / Final Price (NPR)
                  </label>
                  <input
                    type="number"
                    required
                    min={50}
                    value={sellLastPrice}
                    onChange={(e) => setSellLastPrice(e.target.value)}
                    placeholder="e.g. 7000"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono text-sm font-bold text-[#0284C7]"
                  />
                  <span className="text-[11px] text-[#475569] mt-1 block">
                    Lowest price you can accept to close the deal
                  </span>
                  {sellAskingPrice &&
                    sellLastPrice &&
                    Number(sellLastPrice) > Number(sellAskingPrice) && (
                      <span className="text-[11px] font-semibold text-[#E11D48] mt-1 block">
                        Last price cannot be higher than your preferred rate.
                      </span>
                    )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Your WhatsApp / Phone / Telegram
                  </label>
                  <input
                    type="text"
                    required
                    value={sellContact}
                    onChange={(e) => setSellContact(e.target.value)}
                    placeholder="+977 98XXXXXXXX"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Gmail Bind Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={sellGmailNote}
                    onChange={(e) => setSellGmailNote(e.target.value)}
                    placeholder="e.g. Full Gmail access included"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                  />
                </div>
              </div>

              {/* Gmail Bind Screenshot (Required) */}
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  1. Gmail Bind Proof Screenshot (Required)
                </label>
                <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-[#10B981] bg-[#10B981]/5 hover:bg-[#10B981]/10 cursor-pointer text-xs font-semibold text-[#047857]">
                  <ImagePlus className="w-4 h-4" />
                  <span>
                    {gmailBindShot
                      ? `Gmail Bind Screenshot Attached (${Math.round(gmailBindShot.sizeBytes / 1024)} KB)`
                      : 'Upload Screenshot Showing Gmail Bind'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePickGmailShot}
                    className="hidden"
                    disabled={mediaBusy}
                  />
                </label>
                {gmailBindShot && (
                  <img
                    src={gmailBindShot.previewDataUrl}
                    alt="Gmail bind proof preview"
                    className="mt-2 h-24 rounded-lg border border-[#E2E8F0] object-cover"
                  />
                )}
              </div>

              {/* Free Fire ID Screenshots (1-5) */}
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  2. Free Fire ID Screenshots ({idShots.length}/5, min 1 required)
                </label>
                {idShots.length < 5 && (
                  <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-[#0284C7] bg-[#0284C7]/5 hover:bg-[#0284C7]/10 cursor-pointer text-xs font-semibold text-[#0284C7]">
                    <ImagePlus className="w-4 h-4" />
                    <span>Add Free Fire ID Screenshots (Lobby, Vault, Gun Skins)</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePickIdShots}
                      className="hidden"
                      disabled={mediaBusy}
                    />
                  </label>
                )}
                {idShots.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {idShots.map((s, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[#E2E8F0]">
                        <img src={s.previewDataUrl} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setIdShots((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 p-0.5 rounded-md bg-black/70 text-white"
                          aria-label="Remove screenshot"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Video Showcase (URL or small clip) */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#0F172A]">
                  3. ID Showcase Video (Optional — Paste Link or Upload Small Clip &le; 650 KB)
                </label>
                <input
                  type="text"
                  inputMode="url"
                  value={sellVideoUrl}
                  onChange={(e) => setSellVideoUrl(e.target.value)}
                  placeholder="Paste Google Drive / YouTube / MP4 video link..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-xs text-[#0F172A]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] hover:border-[#0284C7] cursor-pointer text-xs font-semibold text-[#0F172A]">
                    <Video className="w-4 h-4 text-[#0284C7]" />
                    <span>
                      {videoClip
                        ? `Clip Ready: ${videoClip.fileName} (${Math.round(videoClip.sizeBytes / 1024)} KB)`
                        : 'Or Attach Short Video Clip (max 650 KB)'}
                    </span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/*"
                      onChange={handlePickVideoClip}
                      className="hidden"
                      disabled={mediaBusy}
                    />
                  </label>
                  {videoClip && (
                    <button
                      type="button"
                      onClick={() => setVideoClip(null)}
                      disabled={mediaBusy || sellSubmitting}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#E11D48]/10 text-[#be123c] border border-[#E11D48]/30 hover:bg-[#E11D48]/20 text-xs font-semibold disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Account Details &amp; Skins Description
                </label>
                <textarea
                  rows={3}
                  value={sellDescription}
                  onChange={(e) => setSellDescription(e.target.value)}
                  placeholder="Mention Evo guns, bundles, Prime level, diamonds, etc."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] text-sm text-[#0F172A]"
                />
              </div>

              <button
                type="submit"
                disabled={sellSubmitting || mediaBusy}
                className="w-full py-3 rounded-xl bg-[#0284C7] text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-50"
              >
                {sellSubmitting ? 'Submitting to Admin...' : 'Submit Free Fire ID for Approval'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* LISTING DETAIL + BUYER INQUIRY MODAL */}
      {selectedListing && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedListing.title}
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0284C7]">
                  {selectedListing.gameName}
                </p>
                <h2 className="text-base font-bold text-[#0F172A] truncate">
                  {selectedListing.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedListingId(null)}
                className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {selectedListing.imageUrls.length > 0 && (
                <div className="space-y-2">
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-[#EBF0F7]">
                    <SafeImage
                      src={selectedListing.imageUrls[safePhotoIndex]}
                      alt={`${selectedListing.title} photo ${safePhotoIndex + 1}`}
                      className="w-full h-full object-contain bg-slate-950"
                      fallbackLabel={selectedListing.title}
                    />
                    {selectedListing.imageUrls.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoIndex(
                              (p) =>
                                (p - 1 + selectedListing.imageUrls.length) %
                                selectedListing.imageUrls.length
                            )
                          }
                          className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoIndex((p) => (p + 1) % selectedListing.imageUrls.length)
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                  {selectedListing.imageUrls.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto">
                      {selectedListing.imageUrls.map((u, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPhotoIndex(idx)}
                          className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 ${
                            idx === safePhotoIndex ? 'border-[#0284C7]' : 'border-transparent'
                          }`}
                        >
                          <SafeImage src={u} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selectedListing.videoUrls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedListing.videoUrls.map((vUrl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setVideoModal({
                          title: `${selectedListing.title} · Video ${idx + 1}`,
                          url: vUrl,
                        })
                      }
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <Play className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Watch Showcase Video {idx + 1}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] p-4">
                <div>
                  <span className="text-[11px] text-[#475569] block">Price</span>
                  <span className="font-mono text-base font-bold text-[#0284C7]">
                    {formatNpr(selectedListing.price)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[#475569] block">Rank</span>
                  <span className="text-sm font-bold text-[#0F172A]">
                    {selectedListing.rank || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-[#475569] block">Level</span>
                  <span className="text-sm font-bold text-[#0F172A]">
                    {selectedListing.level || '—'}
                  </span>
                </div>
              </div>

              {selectedListing.description && (
                <div>
                  <h3 className="text-xs font-bold text-[#0F172A] mb-1">Description</h3>
                  <p className="text-sm text-[#475569] whitespace-pre-line leading-relaxed">
                    {selectedListing.description}
                  </p>
                </div>
              )}

              {selectedListing.specifications && (
                <div>
                  <h3 className="text-xs font-bold text-[#0F172A] mb-1">Specifications</h3>
                  <p className="text-xs font-mono text-[#0F172A] bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl p-3 whitespace-pre-line">
                    {selectedListing.specifications}
                  </p>
                </div>
              )}

              {selectedListing.status === 'available' ? (
                <form
                  onSubmit={handleSubmitInquiry}
                  className="rounded-2xl bg-[#F4F7FB] border border-[#E2E8F0] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                      <span>Submit Purchase Request / Inquiry</span>
                    </h3>
                    <div className="flex gap-1 bg-white border border-[#E2E8F0] p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setRequestType('purchase')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                          requestType === 'purchase'
                            ? 'bg-[#0284C7] text-white'
                            : 'text-[#475569]'
                        }`}
                      >
                        Buy ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setRequestType('inquiry')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                          requestType === 'inquiry'
                            ? 'bg-[#0284C7] text-white'
                            : 'text-[#475569]'
                        }`}
                      >
                        Ask Question
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Phone / WhatsApp / Telegram Contact
                    </label>
                    <input
                      type="text"
                      required
                      value={contactInfo}
                      onChange={(e) => setContactInfo(e.target.value)}
                      placeholder="e.g. WhatsApp +977 98XXXXXXXX"
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-sm text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Message (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Any questions or preferred deal time..."
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-sm text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-xl bg-[#0284C7] text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    {requestType === 'purchase' ? (
                      <Send className="w-4 h-4" />
                    ) : (
                      <MessageSquare className="w-4 h-4" />
                    )}
                    <span>
                      {submitting
                        ? 'Submitting...'
                        : requestType === 'purchase'
                          ? 'Send Purchase Request & Chat'
                          : 'Send Inquiry & Chat'}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/30 p-3.5 text-xs font-semibold text-[#be123c] text-center">
                  This Game ID has already been sold.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER-ADMIN CHAT MODAL */}
      {chatTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={chatTarget.title}
        >
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] truncate">{chatTarget.title}</h3>
              <button
                type="button"
                onClick={() => setChatTarget(null)}
                className="p-1 text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3">
              <ThreadChatPanel
                parentCollection={chatTarget.collection}
                parentId={chatTarget.id}
                threadOwnerUid={user.uid}
                fallbackMessages={fallbackMessagesByThread[chatTarget.id]}
                currentUserId={user.uid}
                currentUserName={userProfile?.name || user.displayName || 'Customer'}
                currentUserEmail={userProfile?.email || user.email || maskFallbackEmail(user.uid)}
                currentRole="customer"
                title="Direct Chat with Admin"
                onToast={onToast}
              />
            </div>
          </div>
        </div>
      )}

      {videoModal && (
        <VideoPlayerModal
          title={videoModal.title}
          rawUrl={videoModal.url}
          onClose={() => setVideoModal(null)}
        />
      )}
    </div>
  );
}
