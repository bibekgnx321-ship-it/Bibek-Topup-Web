import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../config/firebase';
import type {
  AdminPaymentNumbers,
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
  ProductDoc,
  ServiceDoc,
  StockCodeDoc,
  TutorialDoc,
  UnpinCodeDoc,
  UserProfile,
  VideoSettings,
} from '../types';

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  siteName: 'Bibek Topup Center Nepal',
  logoUrl: '',
  notice: 'Welcome to Bibek Topup Center Nepal! Fast & Trusted Top-Up.',
  appLink: '',
  whatsapp: '9779824057272',
  telegram: 'https://t.me/Everythingyours1',
  facebook: 'https://www.facebook.com/profile.php?id=61568572956310',
  youtube: '',
  promoImageUrl: '',
  promoImageLink: '',
  autoPayEnabled: false,
};

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  howToAddMoney: '',
};

export const DEFAULT_PAYMENT_NUMBERS: AdminPaymentNumbers = {
  esewa: '',
  khalti: '',
  imepay: '',
};

export function usePublicStoreData(user: User | null) {
  const [settings, setSettings] = useState<GeneralSettings>(DEFAULT_GENERAL_SETTINGS);
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);
  const [paymentNumbers, setPaymentNumbers] =
    useState<AdminPaymentNumbers>(DEFAULT_PAYMENT_NUMBERS);
  const [categories, setCategories] = useState<CategoryDoc[]>([]);
  const [services, setServices] = useState<ServiceDoc[]>([]);
  const [banners, setBanners] = useState<BannerDoc[]>([]);
  const [tutorials, setTutorials] = useState<TutorialDoc[]>([]);
  const [gameIds, setGameIds] = useState<GameIdListing[]>([]);
  const [syncing, setSyncing] = useState<boolean>(true);

  useEffect(() => {
    if (!db) {
      setSyncing(false);
      return;
    }

    setSyncing(true);
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'general'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...DEFAULT_GENERAL_SETTINGS, ...(snap.data() as Partial<GeneralSettings>) });
          }
          setSyncing(false);
        },
        () => setSyncing(false)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'videos'),
        (snap) => {
          if (snap.exists()) {
            setVideoSettings({ ...DEFAULT_VIDEO_SETTINGS, ...(snap.data() as Partial<VideoSettings>) });
          }
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'categories'), orderBy('slot', 'asc')),
        (snap) => {
          setCategories(
            snap.docs.map((d) => ({
              id: d.id,
              name: String(d.data().name || ''),
              slot: Number(d.data().slot ?? 1),
              createdAt: d.data().createdAt,
              updatedAt: d.data().updatedAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'services'),
        (snap) => {
          setServices(
            snap.docs.map((d) => ({
              id: d.id,
              name: String(d.data().name || ''),
              image: String(d.data().image || ''),
              categoryId: String(d.data().categoryId || ''),
              type: (d.data().type as ServiceDoc['type']) || 'uid',
              rules: String(d.data().rules || ''),
              createdAt: d.data().createdAt,
              updatedAt: d.data().updatedAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'banners'), orderBy('createdAt', 'desc')),
        (snap) => {
          setBanners(
            snap.docs.map((d) => ({
              id: d.id,
              image: String(d.data().image || ''),
              title: String(d.data().title || ''),
              createdAt: d.data().createdAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tutorials'), orderBy('createdAt', 'desc')),
        (snap) => {
          setTutorials(
            snap.docs.map((d) => ({
              id: d.id,
              title: String(d.data().title || ''),
              link: String(d.data().link || ''),
              thumbnail: String(d.data().thumbnail || ''),
              createdAt: d.data().createdAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'game_ids'), orderBy('createdAt', 'desc')),
        (snap) => {
          setGameIds(
            snap.docs.map((d) => ({
              id: d.id,
              title: String(d.data().title || ''),
              gameName: String(d.data().gameName || ''),
              price: Number(d.data().price ?? 0),
              rank: String(d.data().rank || ''),
              level: String(d.data().level || ''),
              description: String(d.data().description || ''),
              specifications: String(d.data().specifications || ''),
              imageUrls: Array.isArray(d.data().imageUrls) ? d.data().imageUrls : [],
              videoUrls: Array.isArray(d.data().videoUrls) ? d.data().videoUrls : [],
              status: d.data().status === 'sold' ? 'sold' : 'available',
              createdAt: d.data().createdAt,
              updatedAt: d.data().updatedAt,
            }))
          );
        },
        () => {}
      )
    );

    if (user) {
      unsubs.push(
        onSnapshot(
          doc(db, 'admin', 'payment'),
          (snap) => {
            if (snap.exists()) {
              setPaymentNumbers({
                ...DEFAULT_PAYMENT_NUMBERS,
                ...(snap.data() as Partial<AdminPaymentNumbers>),
              });
            }
          },
          () => {}
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user]);

  return {
    settings,
    videoSettings,
    paymentNumbers,
    categories,
    services,
    banners,
    tutorials,
    gameIds,
    syncing,
  };
}

export function useCustomerData(user: User | null) {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [myOrders, setMyOrders] = useState<OrderDoc[]>([]);
  const [myDeposits, setMyDeposits] = useState<DepositDoc[]>([]);
  const [myIdInquiries, setMyIdInquiries] = useState<IdInquiryDoc[]>([]);
  const [myIdSellRequests, setMyIdSellRequests] = useState<IdSellSubmission[]>([]);

  useEffect(() => {
    if (!db || !user) {
      setUserProfile(null);
      setMyOrders([]);
      setMyDeposits([]);
      setMyIdInquiries([]);
      setMyIdSellRequests([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setUserProfile({
              userId: String(d.userId || user.uid),
              name: String(d.name || user.displayName || 'Customer'),
              email: String(d.email || user.email || ''),
              phone: d.phone ? String(d.phone) : undefined,
              photoURL: d.photoURL ? String(d.photoURL) : undefined,
              balance: Number(d.balance ?? 0),
              createdAt: d.createdAt,
              updatedAt: d.updatedAt,
            });
          }
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'orders'), where('userId', '==', user.uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDoc, 'id'>),
          }));
          list.sort((a, b) => (b.date?.toMillis?.() ?? 0) - (a.date?.toMillis?.() ?? 0));
          setMyOrders(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), where('userId', '==', user.uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DepositDoc, 'id'>),
          }));
          list.sort((a, b) => (b.date?.toMillis?.() ?? 0) - (a.date?.toMillis?.() ?? 0));
          setMyDeposits(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_inquiries'), where('userId', '==', user.uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IdInquiryDoc, 'id'>),
          }));
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setMyIdInquiries(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_sell_requests'), where('userId', '==', user.uid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IdSellSubmission, 'id'>),
          }));
          list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setMyIdSellRequests(list);
        },
        () => {}
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [user]);

  return { userProfile, myOrders, myDeposits, myIdInquiries, myIdSellRequests };
}

export function useServiceProducts(serviceId: string | null | undefined) {
  const [products, setProducts] = useState<ProductDoc[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!db || !serviceId) {
      setProducts([]);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(
        collection(db, 'services', serviceId, 'products'),
        orderBy('price', 'asc')
      ),
      (snap) => {
        setProducts(
          snap.docs.map((d) => ({
            id: d.id,
            serviceId,
            name: String(d.data().name || ''),
            price: Number(d.data().price ?? 0),
            stockCount:
              d.data().stockCount !== undefined ? Number(d.data().stockCount) : undefined,
            trackStock: Boolean(d.data().trackStock),
            createdAt: d.data().createdAt,
            updatedAt: d.data().updatedAt,
          }))
        );
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [serviceId]);

  return { products, loading };
}

export function useProductStockCodes(
  serviceId: string | null | undefined,
  productId: string | null | undefined
) {
  const [codes, setCodes] = useState<StockCodeDoc[]>([]);

  useEffect(() => {
    if (!db || !serviceId || !productId) {
      setCodes([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'services', serviceId, 'products', productId, 'stock'),
      (snap) => {
        setCodes(
          snap.docs.map((d) => ({
            id: d.id,
            code: String(d.data().code || ''),
            status: d.data().status === 'used' ? 'used' : 'available',
            addedAt: d.data().addedAt,
          }))
        );
      },
      () => {}
    );
    return () => unsub();
  }, [serviceId, productId]);

  return codes;
}

export function useAdminData(enabled: boolean) {
  const [allOrders, setAllOrders] = useState<OrderDoc[]>([]);
  const [allDeposits, setAllDeposits] = useState<DepositDoc[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [paymentScreenshots, setPaymentScreenshots] = useState<PaymentScreenshotDoc[]>([]);
  const [unpinCodes, setUnpinCodes] = useState<UnpinCodeDoc[]>([]);
  const [allInquiries, setAllInquiries] = useState<IdInquiryDoc[]>([]);
  const [allIdSellRequests, setAllIdSellRequests] = useState<IdSellSubmission[]>([]);
  const [mediaUploads, setMediaUploads] = useState<MediaUploadDoc[]>([]);

  useEffect(() => {
    if (!db || !enabled) {
      setAllOrders([]);
      setAllDeposits([]);
      setAllUsers([]);
      setPaymentScreenshots([]);
      setUnpinCodes([]);
      setAllInquiries([]);
      setAllIdSellRequests([]);
      setMediaUploads([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'orders'), orderBy('date', 'desc')),
        (snap) => {
          setAllOrders(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<OrderDoc, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), orderBy('date', 'desc')),
        (snap) => {
          setAllDeposits(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DepositDoc, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users'),
        (snap) => {
          setAllUsers(
            snap.docs.map((d) => ({
              userId: String(d.data().userId || d.id),
              name: String(d.data().name || ''),
              email: String(d.data().email || ''),
              phone: d.data().phone ? String(d.data().phone) : undefined,
              photoURL: d.data().photoURL ? String(d.data().photoURL) : undefined,
              balance: Number(d.data().balance ?? 0),
              createdAt: d.data().createdAt,
              updatedAt: d.data().updatedAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'payment_screenshots'), orderBy('createdAt', 'desc')),
        (snap) => {
          setPaymentScreenshots(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PaymentScreenshotDoc, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'unpin_codes'), orderBy('addedAt', 'desc')),
        (snap) => {
          setUnpinCodes(
            snap.docs.map((d) => ({
              id: d.id,
              code: String(d.data().code || ''),
              addedAt: d.data().addedAt,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_inquiries'), orderBy('createdAt', 'desc')),
        (snap) => {
          setAllInquiries(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<IdInquiryDoc, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'media_uploads'), orderBy('createdAt', 'desc')),
        (snap) => {
          setMediaUploads(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<MediaUploadDoc, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_sell_requests'), orderBy('createdAt', 'desc')),
        (snap) => {
          setAllIdSellRequests(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<IdSellSubmission, 'id'>),
            }))
          );
        },
        () => {}
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [enabled]);

  return {
    allOrders,
    allDeposits,
    allUsers,
    paymentScreenshots,
    unpinCodes,
    allInquiries,
    allIdSellRequests,
    mediaUploads,
  };
}

export function useIdSellAttachments(requestId: string | null | undefined) {
  const [attachments, setAttachments] = useState<IdSellAttachment[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!db || !requestId) {
      setAttachments([]);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'id_sell_requests', requestId, 'media'), orderBy('createdAt', 'asc')),
      (snap) => {
        setAttachments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IdSellAttachment, 'id'>),
          }))
        );
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [requestId]);

  return { attachments, loading };
}

export function useThreadMessages(
  parentCollection: 'id_sell_requests' | 'id_inquiries',
  parentId: string | null | undefined
) {
  const [messages, setMessages] = useState<ChatMessageDoc[]>([]);

  useEffect(() => {
    if (!db || !parentId) {
      setMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, parentCollection, parentId, 'messages'), orderBy('createdAt', 'asc')),
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessageDoc, 'id'>),
          }))
        );
      },
      () => {}
    );
    return () => unsub();
  }, [parentCollection, parentId]);

  return messages;
}

