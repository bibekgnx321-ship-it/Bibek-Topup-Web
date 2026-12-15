import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Play,
  Send,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { submitIdInquiry } from '../../services/firestoreService';
import type { GameIdListing, IdInquiryDoc, UserProfile } from '../../types';
import { formatNpr, formatTimestamp } from '../../utils/format';
import { SafeImage, VideoPlayerModal } from '../common/BrandAndHelpers';

export function IdMarketplaceView({
  gameIds,
  myInquiries,
  user,
  userProfile,
  onBack,
  onToast,
}: {
  gameIds: GameIdListing[];
  myInquiries: IdInquiryDoc[];
  user: User;
  userProfile: UserProfile | null;
  onBack: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'available' | 'sold'>('all');
  const [selectedListing, setSelectedListing] = useState<GameIdListing | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [videoModal, setVideoModal] = useState<{ title: string; url: string } | null>(null);

  const [requestType, setRequestType] = useState<'purchase' | 'inquiry'>('purchase');
  const [contactInfo, setContactInfo] = useState(userProfile?.phone || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredListings = gameIds.filter((g) =>
    filterStatus === 'all' ? true : g.status === filterStatus
  );

  const handleOpenListing = (listing: GameIdListing) => {
    setSelectedListing(listing);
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
      await submitIdInquiry({
        listing: selectedListing,
        userId: user.uid,
        userName: userProfile?.name || user.displayName || 'Customer',
        userEmail: userProfile?.email || user.email || '',
        contactInfo,
        requestType,
        message,
      });
      onToast('success', 'Request sent! Admin will contact you shortly.');
      setMessage('');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setSubmitting(false);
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
      </div>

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
            Inspect screenshots, showcase videos, rank & specs before submitting a purchase request.
          </p>
        </div>
        <div className="font-mono text-right shrink-0">
          <span className="text-xs text-slate-400 block">Available IDs</span>
          <span className="text-2xl font-bold text-[#10B981] tabular-nums">
            {gameIds.filter((g) => g.status === 'available').length}
          </span>
        </div>
      </div>

      {filteredListings.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
          <Store className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A]">No ID listings found</p>
          <p className="text-xs text-[#475569]">Check back soon or adjust your status filter.</p>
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

      {/* Customer's Own Inquiries */}
      {myInquiries.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3">
          <h2 className="text-base font-bold text-[#0F172A]">Your ID Inquiries & Requests</h2>
          <div className="divide-y divide-[#EBF0F7]">
            {myInquiries.map((inq) => (
              <div key={inq.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                <div className="text-right shrink-0">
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
                  <span className="block text-[11px] text-[#475569] mt-1">
                    {formatTimestamp(inq.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Listing Detail + Inquiry Modal */}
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
                onClick={() => setSelectedListing(null)}
                className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Photo Gallery */}
              {selectedListing.imageUrls.length > 0 && (
                <div className="space-y-2">
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-[#EBF0F7]">
                    <SafeImage
                      src={selectedListing.imageUrls[photoIndex]}
                      alt={`${selectedListing.title} photo ${photoIndex + 1}`}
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
                            idx === photoIndex ? 'border-[#0284C7]' : 'border-transparent'
                          }`}
                        >
                          <SafeImage src={u} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Video Showcases */}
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

              {/* Price & Specs */}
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

              {/* Purchase / Inquiry Form */}
              {selectedListing.status === 'available' ? (
                <form
                  onSubmit={handleSubmitInquiry}
                  className="rounded-2xl bg-[#F4F7FB] border border-[#E2E8F0] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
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
                          ? 'Send Purchase Request'
                          : 'Send Inquiry'}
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
