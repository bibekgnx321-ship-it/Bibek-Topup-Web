import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  FolderOpen,
  LayoutDashboard,
  Layers,
  Receipt,
  Settings,
  ShieldCheck,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AdminPaymentNumbers,
  AdminTab,
  BannerDoc,
  CategoryDoc,
  ChatMessageDoc,
  DepositDoc,
  GameIdListing,
  GeneralSettings,
  IdInquiryDoc,
  IdSellAttachment,
  IdSellSubmission,
  MediaUploadDoc,
  OrderDoc,
  PaymentScreenshotDoc,
  ServiceDoc,
  TutorialDoc,
  UnpinCodeDoc,
  UserProfile,
  VideoSettings,
} from '../../types';
import { AdminCatalogPanel } from './AdminCatalogPanel';
import {
  AdminDepositsPanel,
  AdminIdMarketPanel,
  AdminMediaPanel,
  AdminOrdersPanel,
  AdminOverviewPanel,
  AdminProofsPanel,
  AdminSettingsPanel,
  AdminUsersPanel,
} from './AdminOperationsPanels';

const ADMIN_TABS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'catalog', label: 'Catalog', icon: Layers },
  { id: 'id_market', label: 'ID Market', icon: Store },
  { id: 'orders', label: 'Orders', icon: Receipt },
  { id: 'deposits', label: 'Deposits', icon: Wallet },
  { id: 'proofs', label: 'Proofs', icon: ShieldCheck },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'media', label: 'Media', icon: FolderOpen },
];

export function AdminConsole({
  user,
  settings,
  videoSettings,
  paymentNumbers,
  categories,
  services,
  banners,
  tutorials,
  gameIds,
  allOrders,
  allDeposits,
  allUsers,
  paymentScreenshots,
  unpinCodes,
  allInquiries,
  allIdSellRequests,
  fallbackSellAttachmentsByRequest,
  fallbackMessagesByThread,
  idSellRulesMissing: _idSellRulesMissing,
  mediaUploads,
  onExitAdmin,
  onToast,
}: {
  user: User;
  settings: GeneralSettings;
  videoSettings: VideoSettings;
  paymentNumbers: AdminPaymentNumbers;
  categories: CategoryDoc[];
  services: ServiceDoc[];
  banners: BannerDoc[];
  tutorials: TutorialDoc[];
  gameIds: GameIdListing[];
  allOrders: OrderDoc[];
  allDeposits: DepositDoc[];
  allUsers: UserProfile[];
  paymentScreenshots: PaymentScreenshotDoc[];
  unpinCodes: UnpinCodeDoc[];
  allInquiries: IdInquiryDoc[];
  allIdSellRequests: IdSellSubmission[];
  fallbackSellAttachmentsByRequest: Record<string, IdSellAttachment[]>;
  fallbackMessagesByThread: Record<string, ChatMessageDoc[]>;
  idSellRulesMissing: boolean;
  mediaUploads: MediaUploadDoc[];
  onExitAdmin: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const adminEmail = user.email || user.uid;

  const pendingProofsCount = paymentScreenshots.filter((p) => p.status === 'pending').length;
  const pendingDepositsCount = allDeposits.filter((d) => d.status === 'pending').length;
  const pendingOrdersCount = allOrders.filter((o) => o.status === 'pending').length;
  const pendingIdMarketCount =
    allIdSellRequests.filter((s) => s.status === 'pending').length +
    allInquiries.filter((i) => i.status === 'pending').length;

  const getTabBadge = (tabId: AdminTab): number => {
    if (tabId === 'proofs') return pendingProofsCount;
    if (tabId === 'deposits') return pendingDepositsCount;
    if (tabId === 'orders') return pendingOrdersCount;
    if (tabId === 'id_market') return pendingIdMarketCount;
    return 0;
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:shrink-0 bg-[#131620] border-r border-[#282E42] p-4 justify-between">
        <div className="space-y-6">
          <div className="px-2 pt-1">
            <div className="flex items-center gap-2 text-[#F59E0B]">
              <ShieldCheck className="w-5 h-5" />
              <span className="font-bold text-sm tracking-tight text-[#F8FAFC]">
                Admin Console
              </span>
            </div>
            <p className="text-[11px] font-mono text-[#94A3B8] mt-1 truncate">
              {user.email || user.uid}
            </p>
          </div>

          <nav className="space-y-1">
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const badge = getTabBadge(tab.id);

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#F59E0B] text-[#090B10]'
                      : 'text-[#94A3B8] hover:bg-[#1C2130] hover:text-[#F8FAFC]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </span>
                  {badge > 0 && (
                    <span
                      className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                        active
                          ? 'bg-[#090B10]/20 text-[#090B10]'
                          : 'bg-[#E11D48] text-white'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={onExitAdmin}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1C2130] border border-[#282E42] text-xs font-bold text-[#F8FAFC] hover:border-[#F59E0B] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Storefront</span>
        </button>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Mobile + Breadcrumb) */}
        <header className="sticky top-0 z-20 bg-[#131620]/95 backdrop-blur-xs border-b border-[#282E42] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExitAdmin}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2130] border border-[#282E42] text-xs font-semibold text-[#F8FAFC]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Store</span>
            </button>
            <h1 className="text-sm sm:text-base font-bold text-[#F8FAFC] truncate">
              {ADMIN_TABS.find((t) => t.id === activeTab)?.label} · {settings.siteName}
            </h1>
          </div>

          <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-emerald-300 whitespace-nowrap shrink-0">
            OBSIDIAN ADMIN
          </span>
        </header>

        {/* Mobile/Tablet Tab Strip */}
        <div className="lg:hidden bg-[#131620] border-b border-[#282E42] px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
          {ADMIN_TABS.map((tab) => {
            const active = activeTab === tab.id;
            const badge = getTabBadge(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#F59E0B] text-[#090B10]'
                    : 'bg-[#090B10] text-[#94A3B8] border border-[#282E42]'
                }`}
              >
                <span>{tab.label}</span>
                {badge > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.25 rounded-md tabular-nums ${
                      active
                        ? 'bg-[#090B10]/20 text-[#090B10]'
                        : 'bg-[#E11D48] text-white'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <AdminOverviewPanel
              usersCount={allUsers.length}
              orders={allOrders}
              deposits={allDeposits}
              proofs={paymentScreenshots}
              onNavigateTab={(t) => setActiveTab(t)}
              onToast={onToast}
            />
          )}

          {activeTab === 'settings' && (
            <AdminSettingsPanel
              settings={settings}
              videoSettings={videoSettings}
              paymentNumbers={paymentNumbers}
              adminEmail={adminEmail}
              onToast={onToast}
            />
          )}

          {activeTab === 'catalog' && (
            <AdminCatalogPanel
              categories={categories}
              services={services}
              banners={banners}
              tutorials={tutorials}
              unpinCodes={unpinCodes}
              adminEmail={adminEmail}
              onToast={onToast}
            />
          )}

          {activeTab === 'id_market' && (
            <AdminIdMarketPanel
              gameIds={gameIds}
              inquiries={allInquiries}
              idSellRequests={allIdSellRequests}
              fallbackSellAttachmentsByRequest={fallbackSellAttachmentsByRequest}
              fallbackMessagesByThread={fallbackMessagesByThread}
              adminUid={user.uid}
              adminName={user.displayName || 'Admin'}
              adminEmail={adminEmail}
              onToast={onToast}
            />
          )}

          {activeTab === 'orders' && (
            <AdminOrdersPanel
              orders={allOrders}
              proofs={paymentScreenshots}
              onToast={onToast}
            />
          )}

          {activeTab === 'deposits' && (
            <AdminDepositsPanel
              deposits={allDeposits}
              proofs={paymentScreenshots}
              onToast={onToast}
            />
          )}

          {activeTab === 'proofs' && (
            <AdminProofsPanel proofs={paymentScreenshots} onToast={onToast} />
          )}

          {activeTab === 'users' && (
            <AdminUsersPanel users={allUsers} onToast={onToast} />
          )}

          {activeTab === 'media' && (
            <AdminMediaPanel
              mediaUploads={mediaUploads}
              adminEmail={adminEmail}
              onToast={onToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
