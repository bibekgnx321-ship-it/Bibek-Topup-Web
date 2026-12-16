import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Gamepad2,
  Megaphone,
  MessageCircle,
  Send,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import type {
  BannerDoc,
  CategoryDoc,
  GameIdListing,
  GeneralSettings,
  OrderDoc,
  ServiceDoc,
} from '../../types';
import { buildWhatsAppUrl, formatNpr, formatTimestamp, normalizeExternalUrl } from '../../utils/format';
import { SafeImage } from '../common/BrandAndHelpers';

export function HomeTab({
  settings,
  banners,
  categories,
  services,
  gameIds,
  myOrders,
  onSelectService,
  onOpenIdMarket,
  onOpenOrders,
}: {
  settings: GeneralSettings;
  banners: BannerDoc[];
  categories: CategoryDoc[];
  services: ServiceDoc[];
  gameIds: GameIdListing[];
  myOrders: OrderDoc[];
  onSelectService: (serviceId: string) => void;
  onOpenIdMarket: () => void;
  onOpenOrders: () => void;
}) {
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');

  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % banners.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [banners.length]);

  useEffect(() => {
    if (bannerIdx >= banners.length && banners.length > 0) {
      setBannerIdx(0);
    }
  }, [banners.length, bannerIdx]);

  useEffect(() => {
    if (activeCategoryId !== 'all' && !categories.some((c) => c.id === activeCategoryId)) {
      setActiveCategoryId('all');
    }
  }, [activeCategoryId, categories]);

  const safeBannerIdx = banners[bannerIdx] ? bannerIdx : 0;
  const safeBanner = banners[safeBannerIdx] || banners[0];

  const availableIdsCount = gameIds.filter((g) => g.status === 'available').length;
  const whatsappUrl = buildWhatsAppUrl(settings.whatsapp);
  const telegramUrl = normalizeExternalUrl(settings.telegram);
  const appDownloadUrl = normalizeExternalUrl(settings.appLink);
  const promoLink = normalizeExternalUrl(settings.promoImageLink);

  const sortedCategories = [...categories].sort((a, b) => a.slot - b.slot);
  const visibleServices =
    activeCategoryId === 'all'
      ? services
      : services.filter((s) => s.categoryId === activeCategoryId);

  const groupedByCategory = sortedCategories
    .map((cat) => ({
      category: cat,
      items: visibleServices.filter((s) => s.categoryId === cat.id),
    }))
    .filter((group) => group.items.length > 0);

  const uncategorized = visibleServices.filter(
    (s) => !sortedCategories.some((c) => c.id === s.categoryId)
  );

  return (
    <div className="space-y-7">
      {/* Dismissible Live Notice */}
      {!noticeDismissed && settings.notice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#0284C7]/10 border border-[#0284C7]/25 text-[#0F172A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Megaphone className="w-4 h-4 text-[#0284C7] shrink-0" />
            <p className="text-xs sm:text-sm font-medium truncate sm:whitespace-normal">
              {settings.notice}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            className="p-1 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-white/60 shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Split: Auto-advancing Banner Carousel + Quick Actions / ID Market Anchor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Banner Carousel */}
        <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-[#E2E8F0] bg-white min-h-[210px] sm:min-h-[280px] flex flex-col justify-between">
          {safeBanner ? (
            <>
              <div className="relative w-full h-56 sm:h-72 lg:h-full">
                <SafeImage
                  src={safeBanner.image}
                  alt={safeBanner.title || 'Storefront Promotion'}
                  className="w-full h-full object-cover"
                  fallbackLabel={safeBanner.title || settings.siteName}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                {safeBanner.title && (
                  <div className="absolute bottom-4 left-4 right-16">
                    <h2 className="text-white text-lg sm:text-2xl font-bold tracking-tight line-clamp-2">
                      {safeBanner.title}
                    </h2>
                  </div>
                )}
                {banners.length > 1 && (
                  <div className="absolute bottom-4 right-4 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setBannerIdx((prev) => (prev - 1 + banners.length) % banners.length)
                      }
                      className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/75 transition-colors"
                      aria-label="Previous banner"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBannerIdx((prev) => (prev + 1) % banners.length)}
                      className="p-1.5 rounded-lg bg-black/50 text-white hover:bg-black/75 transition-colors"
                      aria-label="Next banner"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
              {banners.length > 1 && (
                <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/40 backdrop-blur-xs px-2.5 py-1 rounded-full">
                  {banners.map((b, i) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBannerIdx(i)}
                      aria-label={`Slide ${i + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        i === safeBannerIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/50'
                      }`}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="p-6 sm:p-8 flex flex-col justify-center h-full bg-gradient-to-br from-[#0284C7] to-[#0369A1] text-white">
              <p className="text-xs font-semibold tracking-wider text-sky-100 uppercase">
                Nepal Instant Gaming Store
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-2 text-balance">
                {settings.siteName}
              </h1>
              <p className="text-sm text-sky-100 mt-2 max-w-lg">
                Fast UID top-ups, instant voucher codes, and verified account trading with eSewa, Khalti & Wallet pay.
              </p>
            </div>
          )}
        </div>

        {/* Right Side: Online ID Buy & Sell Card + Quick Contact */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <button
            type="button"
            onClick={onOpenIdMarket}
            className="text-left rounded-2xl bg-[#0F172A] text-white p-5 border border-slate-800 hover:border-[#0284C7] transition-all group flex-1 flex flex-col justify-between"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B]">
                <Store className="w-5 h-5" />
              </div>
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#10B981]/20 text-emerald-300 border border-emerald-500/30 tabular-nums">
                {availableIdsCount} Available
              </span>
            </div>

            <div className="mt-4">
              <h2 className="text-base font-bold tracking-tight group-hover:text-[#F59E0B] transition-colors">
                ONLINE ID BUY & SELL
              </h2>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Buy verified accounts or sell your Gmail-bound Free Fire ID with photos, video &amp; live Admin chat.
              </p>
            </div>

            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
              <span>Explore ID Marketplace</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          {/* Quick Contact Buttons */}
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 space-y-2.5">
            <p className="text-xs font-semibold text-[#475569]">Direct Support & App</p>
            <div className="flex flex-wrap gap-2">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981]/10 text-[#047857] border border-[#10B981]/30 hover:bg-[#10B981]/20 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              )}
              {telegramUrl && (
                <a
                  href={telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0284C7]/10 text-[#0369A1] border border-[#0284C7]/30 hover:bg-[#0284C7]/20 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Telegram</span>
                </a>
              )}
              {appDownloadUrl && (
                <a
                  href={appDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#EBF0F7] text-[#0F172A] border border-[#E2E8F0] hover:bg-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Get Android App</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Promo Banner Image Card */}
      {settings.promoImageUrl && (
        <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] bg-white">
          {promoLink ? (
            <a
              href={promoLink}
              target="_blank"
              rel="noopener noreferrer"
              className="block hover:opacity-95 transition-opacity"
            >
              <SafeImage
                src={settings.promoImageUrl}
                alt="Special Promotion"
                className="w-full max-h-48 object-cover"
                fallbackLabel="Promotion"
              />
            </a>
          ) : (
            <SafeImage
              src={settings.promoImageUrl}
              alt="Special Promotion"
              className="w-full max-h-48 object-cover"
              fallbackLabel="Promotion"
            />
          )}
        </div>
      )}

      {/* Categories Filter & Game Services Grid */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight">
              Game Top-Up & Vouchers
            </h2>
            <p className="text-xs text-[#475569]">
              Select a game or voucher service to view packages in NPR
            </p>
          </div>

          {sortedCategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCategoryId('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeCategoryId === 'all'
                    ? 'bg-[#0284C7] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                All Games
              </button>
              {sortedCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeCategoryId === cat.id
                      ? 'bg-[#0284C7] text-white'
                      : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {services.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
            <Gamepad2 className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-[#0F172A]">No services published yet</p>
            <p className="text-xs text-[#475569]">
              Services added in the Admin Console will appear here automatically in real time.
            </p>
          </div>
        ) : visibleServices.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-3">
            <Gamepad2 className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#0F172A]">
                No services in this category yet
              </p>
              <p className="text-xs text-[#475569]">
                Check another category or browse all available top-up services.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveCategoryId('all')}
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#0284C7] text-white text-xs font-bold hover:bg-sky-700 transition-colors"
            >
              Show All Games
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByCategory.map(({ category, items }) => (
              <div key={category.id} className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                  <h3 className="text-sm font-bold text-[#0F172A]">{category.name}</h3>
                  <span className="text-xs text-[#475569] tabular-nums">
                    {items.length} {items.length === 1 ? 'service' : 'services'}
                  </span>
                </div>
                <ServiceGrid items={items} onSelectService={onSelectService} />
              </div>
            ))}

            {uncategorized.length > 0 && (
              <div className="space-y-3">
                {groupedByCategory.length > 0 && (
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                    <h3 className="text-sm font-bold text-[#0F172A]">Other Services</h3>
                  </div>
                )}
                <ServiceGrid items={uncategorized} onSelectService={onSelectService} />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Recent Orders Summary Strip */}
      {myOrders.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F172A]">Your Recent Orders</h2>
            <button
              type="button"
              onClick={onOpenOrders}
              className="text-xs font-semibold text-[#0284C7] hover:underline inline-flex items-center gap-1"
            >
              <span>View All Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {myOrders.slice(0, 4).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={onOpenOrders}
                className="text-left rounded-xl bg-white border border-[#E2E8F0] p-3.5 hover:border-[#0284C7] transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A] truncate">
                    {o.gameName}
                  </span>
                  <span
                    className={`text-[11px] font-semibold capitalize ${
                      o.status === 'success'
                        ? 'text-[#10B981]'
                        : o.status === 'cancel'
                          ? 'text-[#E11D48]'
                          : 'text-[#F59E0B]'
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
                <p className="text-xs text-[#475569] truncate">{o.productName}</p>
                <div className="flex items-center justify-between text-[11px] text-[#475569] pt-1 border-t border-[#EBF0F7]">
                  <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                    {formatNpr(o.price)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatTimestamp(o.date).split(',')[0]}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ServiceGrid({
  items,
  onSelectService,
}: {
  items: ServiceDoc[];
  onSelectService: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
      {items.map((service) => (
        <button
          key={service.id}
          type="button"
          onClick={() => onSelectService(service.id)}
          className="group text-left rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden hover:border-[#0284C7] hover:-translate-y-0.5 transition-all flex flex-col"
        >
          <div className="aspect-square w-full bg-[#EBF0F7] overflow-hidden">
            <SafeImage
              src={service.image}
              alt={service.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              fallbackLabel={service.name}
            />
          </div>
          <div className="p-3 flex-1 flex flex-col justify-between gap-1">
            <h4 className="text-sm font-bold text-[#0F172A] line-clamp-2 leading-snug">
              {service.name}
            </h4>
            <div className="flex items-center justify-between text-[11px] text-[#475569] pt-1">
              <span>
                {service.type === 'code'
                  ? 'Instant Code'
                  : service.type === 'auto-topup'
                    ? 'Auto Top-Up'
                    : 'UID Top-Up'}
              </span>
              <ShieldCheck className="w-3.5 h-3.5 text-[#0284C7]" />
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
