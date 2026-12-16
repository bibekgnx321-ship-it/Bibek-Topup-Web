import { useCallback, useEffect, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth, checkIsAdmin, isFirebaseConfigured } from './config/firebase';
import { AuthPage } from './components/auth/AuthPage';
import { AdminConsole } from './components/admin/AdminConsole';
import {
  FirebaseSetupNotice,
  ToastStack,
  type ToastMessage,
} from './components/common/BrandAndHelpers';
import { CustomerLayout } from './components/customer/CustomerLayout';
import {
  useAdminData,
  useCustomerData,
  usePublicStoreData,
} from './hooks/useFirestoreData';
import { ensureUserProfile } from './services/firestoreService';
import type { CustomerSubview, CustomerTab } from './types';
import { clearDriveAccessToken } from './utils/driveUpload';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [viewMode, setViewMode] = useState<'customer' | 'admin'>('customer');
  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [subview, setSubview] = useState<CustomerSubview>({ type: 'tabs' });
  const [pendingUploadOrderId, setPendingUploadOrderId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(
      () => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      },
      type === 'error' ? 9500 : 4500
    );
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          return ensureUserProfile(res.user);
        }
      })
      .catch((err: unknown) => {
        const code = (err as { code?: string })?.code || '';
        if (
          code !== 'auth/popup-closed-by-user' &&
          code !== 'auth/cancelled-popup-request'
        ) {
          pushToast(
            'error',
            err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.'
          );
        }
      });

    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          await ensureUserProfile(currentUser);
        } catch {
          // ignore if offline; real-time listener will retry
        }
      } else {
        clearDriveAccessToken();
        setViewMode('customer');
        setActiveTab('home');
        setSubview({ type: 'tabs' });
        setPendingUploadOrderId(null);
      }
      setAuthLoading(false);
    });

    return () => unsub();
  }, [pushToast]);

  const isAdmin = checkIsAdmin(user);

  const publicData = usePublicStoreData(user);
  const customerData = useCustomerData(user);
  const adminData = useAdminData(Boolean(user && isAdmin && viewMode === 'admin'));

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#090B10] text-[#F8FAFC] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-[#F59E0B] animate-spin" />
        <p className="text-xs font-mono text-[#94A3B8]">
          Connecting to Bibek Topup Center...
        </p>
      </div>
    );
  }

  return (
    <>
      {!user ? (
        <AuthPage siteName={publicData.settings.siteName} onToast={pushToast} />
      ) : isAdmin && viewMode === 'admin' ? (
        <AdminConsole
          user={user}
          settings={publicData.settings}
          videoSettings={publicData.videoSettings}
          paymentNumbers={publicData.paymentNumbers}
          categories={publicData.categories}
          services={publicData.services}
          banners={publicData.banners}
          tutorials={publicData.tutorials}
          gameIds={publicData.gameIds}
          allOrders={adminData.allOrders}
          allDeposits={adminData.allDeposits}
          allUsers={adminData.allUsers}
          paymentScreenshots={adminData.paymentScreenshots}
          unpinCodes={adminData.unpinCodes}
          allInquiries={adminData.allInquiries}
          allIdSellRequests={adminData.allIdSellRequests}
          fallbackSellAttachmentsByRequest={adminData.fallbackSellAttachmentsByRequest}
          fallbackMessagesByThread={adminData.allFallbackMessagesByThread}
          idSellRulesMissing={adminData.idSellRulesMissing}
          mediaUploads={adminData.mediaUploads}
          onExitAdmin={() => setViewMode('customer')}
          onToast={pushToast}
        />
      ) : (
        <CustomerLayout
          user={user}
          isAdmin={isAdmin}
          syncing={publicData.syncing}
          settings={publicData.settings}
          videoSettings={publicData.videoSettings}
          paymentNumbers={publicData.paymentNumbers}
          categories={publicData.categories}
          services={publicData.services}
          banners={publicData.banners}
          tutorials={publicData.tutorials}
          gameIds={publicData.gameIds}
          userProfile={customerData.userProfile}
          myOrders={customerData.myOrders}
          myDeposits={customerData.myDeposits}
          myIdInquiries={customerData.myIdInquiries}
          myIdSellRequests={customerData.myIdSellRequests}
          fallbackMessagesByThread={customerData.myFallbackMessagesByThread}
          activeTab={activeTab}
          subview={subview}
          pendingUploadOrderId={pendingUploadOrderId}
          onChangeTab={setActiveTab}
          onChangeSubview={setSubview}
          onPendingOrderCreated={(orderId) => setPendingUploadOrderId(orderId)}
          onClearPendingUploadOrderId={() => setPendingUploadOrderId(null)}
          onEnterAdmin={() => setViewMode('admin')}
          onToast={pushToast}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
