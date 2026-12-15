import React from 'react';
import type { User } from 'firebase/auth';
import {
  Gamepad2,
  Home,
  PlaySquare,
  Receipt,
  Shield,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import type {
  AdminPaymentNumbers,
  BannerDoc,
  CategoryDoc,
  ChatMessageDoc,
  CustomerSubview,
  CustomerTab,
  DepositDoc,
  GameIdListing,
  GeneralSettings,
  IdInquiryDoc,
  IdSellSubmission,
  OrderDoc,
  ServiceDoc,
  TutorialDoc,
  UserProfile,
  VideoSettings,
} from '../../types';
import { formatNpr } from '../../utils/format';
import { SafeImage } from '../common/BrandAndHelpers';
import { AccountTab } from './AccountTab';
import { AddMoneyTab } from './AddMoneyTab';
import { HomeTab } from './HomeTab';
import { IdMarketplaceView } from './IdMarketplaceView';
import { OrdersTab } from './OrdersTab';
import { TopUpDetailView } from './TopUpDetailView';
import { TutorialsTab } from './TutorialsTab';

const NAV_ITEMS: Array<{ id: CustomerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tutorials', label: 'Tutorials', icon: PlaySquare },
  { id: 'add_money', label: 'Add Money', icon: Wallet },
  { id: 'orders', label: 'Orders', icon: Receipt },
  { id: 'account', label: 'Account', icon: UserIcon },
];

export function CustomerLayout({
  user,
  isAdmin,
  syncing,
  settings,
  videoSettings,
  paymentNumbers,
  categories,
  services,
  banners,
  tutorials,
  gameIds,
  userProfile,
  myOrders,
  myDeposits,
  myIdInquiries,
  myIdSellRequests,
  fallbackMessagesByThread,
  activeTab,
  subview,
  pendingUploadOrderId,
  onChangeTab,
  onChangeSubview,
  onPendingOrderCreated,
  onClearPendingUploadOrderId,
  onEnterAdmin,
  onToast,
}: {
  user: User;
  isAdmin: boolean;
  syncing: boolean;
  settings: GeneralSettings;
  videoSettings: VideoSettings;
  paymentNumbers: AdminPaymentNumbers;
  categories: CategoryDoc[];
  services: ServiceDoc[];
  banners: BannerDoc[];
  tutorials: TutorialDoc[];
  gameIds: GameIdListing[];
  userProfile: UserProfile | null;
  myOrders: OrderDoc[];
  myDeposits: DepositDoc[];
  myIdInquiries: IdInquiryDoc[];
  myIdSellRequests: IdSellSubmission[];
  fallbackMessagesByThread: Record<string, ChatMessageDoc[]>;
  activeTab: CustomerTab;
  subview: CustomerSubview;
  pendingUploadOrderId: string | null;
  onChangeTab: (tab: CustomerTab) => void;
  onChangeSubview: (sv: CustomerSubview) => void;
  onPendingOrderCreated: (orderId: string) => void;
  onClearPendingUploadOrderId: () => void;
  onEnterAdmin: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const selectedService =
    subview.type === 'topup'
      ? services.find((s) => s.id === subview.serviceId) || null
      : null;

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#0F172A] pb-20 md:pb-10">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => {
              onChangeTab('home');
              onChangeSubview({ type: 'tabs' });
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            {settings.logoUrl ? (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-[#E2E8F0] shrink-0 bg-[#EBF0F7]">
                <SafeImage
                  src={settings.logoUrl}
                  alt={settings.siteName}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#0284C7] text-white flex items-center justify-center shrink-0">
                <Gamepad2 className="w-5 h-5" />
              </div>
            )}
            <span className="font-bold text-sm sm:text-base tracking-tight text-[#0F172A] truncate">
              {settings.siteName || 'Bibek Topup Center'}
            </span>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const active = subview.type === 'tabs' && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeTab(item.id);
                    onChangeSubview({ type: 'tabs' });
                  }}
                  className={`text-sm font-semibold transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                    active
                      ? 'text-[#0284C7] border-[#0284C7]'
                      : 'text-[#475569] border-transparent hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border ${
                syncing
                  ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#b45309]'
                  : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#047857]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  syncing ? 'bg-[#F59E0B] animate-pulse' : 'bg-[#10B981]'
                }`}
              />
              {syncing ? 'SYNCING...' : 'LIVE SYNC'}
            </span>

            {isAdmin && (
              <button
                type="button"
                onClick={onEnterAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#090B10] text-[#F59E0B] text-xs font-bold hover:bg-[#131620] transition-colors whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onChangeTab('add_money');
                onChangeSubview({ type: 'tabs' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBF0F7] border border-[#E2E8F0] hover:border-[#0284C7] text-xs font-mono font-bold text-[#0F172A] tabular-nums whitespace-nowrap shrink-0"
            >
              <Wallet className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>{formatNpr(userProfile?.balance ?? 0)}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {subview.type === 'topup' && selectedService ? (
          <TopUpDetailView
            service={selectedService}
            user={user}
            userProfile={userProfile}
            paymentNumbers={paymentNumbers}
            onBack={() => onChangeSubview({ type: 'tabs' })}
            onGoAddMoney={() => {
              onChangeTab('add_money');
              onChangeSubview({ type: 'tabs' });
            }}
            onOrderCreatedWithProof={() => {
              onChangeTab('orders');
              onChangeSubview({ type: 'tabs' });
            }}
            onCreatePendingOrderAndUpload={(orderId) => {
              onPendingOrderCreated(orderId);
              onChangeTab('orders');
              onChangeSubview({ type: 'tabs' });
            }}
            onToast={onToast}
          />
        ) : subview.type === 'id_market' ? (
          <IdMarketplaceView
            gameIds={gameIds}
            myInquiries={myIdInquiries}
            mySellRequests={myIdSellRequests}
            fallbackMessagesByThread={fallbackMessagesByThread}
            user={user}
            userProfile={userProfile}
            onBack={() => onChangeSubview({ type: 'tabs' })}
            onToast={onToast}
          />
        ) : activeTab === 'home' ? (
          <HomeTab
            settings={settings}
            banners={banners}
            categories={categories}
            services={services}
            gameIds={gameIds}
            myOrders={myOrders}
            onSelectService={(serviceId) => onChangeSubview({ type: 'topup', serviceId })}
            onOpenIdMarket={() => onChangeSubview({ type: 'id_market' })}
            onOpenOrders={() => onChangeTab('orders')}
          />
        ) : activeTab === 'tutorials' ? (
          <TutorialsTab tutorials={tutorials} />
        ) : activeTab === 'add_money' ? (
          <AddMoneyTab
            user={user}
            userProfile={userProfile}
            paymentNumbers={paymentNumbers}
            videoSettings={videoSettings}
            myDeposits={myDeposits}
            onToast={onToast}
          />
        ) : activeTab === 'orders' ? (
          <OrdersTab
            user={user}
            userProfile={userProfile}
            myOrders={myOrders}
            paymentNumbers={paymentNumbers}
            pendingUploadOrderId={pendingUploadOrderId}
            onClearPendingUploadOrderId={onClearPendingUploadOrderId}
            onToast={onToast}
          />
        ) : (
          <AccountTab
            user={user}
            userProfile={userProfile}
            myOrders={myOrders}
            isAdmin={isAdmin}
            onEnterAdmin={onEnterAdmin}
            onGoAddMoney={() => onChangeTab('add_money')}
            onToast={onToast}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E2E8F0] grid grid-cols-5 h-16">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = subview.type === 'tabs' && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onChangeTab(item.id);
                onChangeSubview({ type: 'tabs' });
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                active ? 'text-[#0284C7]' : 'text-[#475569]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
