import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../config/firebase';
import {
  CHAT_MSG_LISTING_PREFIX,
  ID_SELL_LISTING_MARKER,
  ID_SELL_TRX_PREFIX,
  isPermissionDeniedError,
  parseFallbackEmbeddedReplies,
  parseFallbackIdSellInquiry,
} from '../services/firestoreService';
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

function stripEmbeddedReplies(raw: string): string {
  return raw.replace(/\n?\[ADMIN_REPLIES\][\s\S]*?\[\/ADMIN_REPLIES\]/g, '').trim();
}

function tsMillis(ts: { toMillis?: () => number } | number | null | undefined): number {
  if (ts === null) return Number.MAX_SAFE_INTEGER;
  if (ts === undefined) return 0;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'object' && typeof ts.toMillis === 'function') {
    const ms = ts.toMillis();
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

function parseInquiryBucket(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): {
  inquiries: IdInquiryDoc[];
  sellRequests: IdSellSubmission[];
  messagesByThread: Record<string, ChatMessageDoc[]>;
} {
  const inquiries: IdInquiryDoc[] = [];
  const sellRequests: IdSellSubmission[] = [];
  const messagesByThread: Record<string, ChatMessageDoc[]> = {};

  const pushMsg = (threadId: string, msg: ChatMessageDoc) => {
    if (!messagesByThread[threadId]) messagesByThread[threadId] = [];
    messagesByThread[threadId].push(msg);
  };

  for (const d of docs) {
    const raw = d.data();
    const listingId = String(raw.listingId || '');

    if (listingId === ID_SELL_LISTING_MARKER) {
      const parsed = parseFallbackIdSellInquiry(d.id, raw);
      if (parsed) {
        sellRequests.push(parsed);
      }
      const embedded = parseFallbackEmbeddedReplies(d.id, String(raw.message || ''));
      for (const m of embedded) pushMsg(d.id, m);
      continue;
    }

    if (listingId.startsWith(CHAT_MSG_LISTING_PREFIX)) {
      const threadId = listingId.slice(CHAT_MSG_LISTING_PREFIX.length);
      const titleParts = String(raw.listingTitle || '').split(':');
      const role = titleParts[0] === 'admin' ? 'admin' : 'customer';
      const senderName =
        titleParts.slice(1).join(':') || String(raw.userName || (role === 'admin' ? 'Admin' : 'Customer'));
      pushMsg(threadId, {
        id: d.id,
        senderId: String(raw.contactInfo || raw.userId || ''),
        senderName,
        senderRole: role,
        text: String(raw.message || ''),
        createdAt: (raw.createdAt as ChatMessageDoc['createdAt']) ?? null,
      });
      continue;
    }

    const rawMessage = String(raw.message || '');
    const embedded = parseFallbackEmbeddedReplies(d.id, rawMessage);
    for (const m of embedded) pushMsg(d.id, m);

    inquiries.push({
      id: d.id,
      ...(raw as Omit<IdInquiryDoc, 'id'>),
      message: stripEmbeddedReplies(rawMessage),
    });
  }

  for (const key of Object.keys(messagesByThread)) {
    messagesByThread[key].sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
  }

  return { inquiries, sellRequests, messagesByThread };
}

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
  const userUid = user?.uid || null;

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
        collection(db, 'categories'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            name: String(d.data().name || ''),
            slot: Number(d.data().slot ?? 1),
            createdAt: d.data().createdAt,
            updatedAt: d.data().updatedAt,
          }));
          list.sort((a, b) => a.slot - b.slot);
          setCategories(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'services'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            name: String(d.data().name || ''),
            image: String(d.data().image || ''),
            categoryId: String(d.data().categoryId || ''),
            type: (d.data().type as ServiceDoc['type']) || 'uid',
            rules: String(d.data().rules || ''),
            createdAt: d.data().createdAt,
            updatedAt: d.data().updatedAt,
          }));
          setServices(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'banners'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            image: String(d.data().image || ''),
            title: String(d.data().title || ''),
            createdAt: d.data().createdAt,
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setBanners(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'tutorials'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title || ''),
            link: String(d.data().link || ''),
            thumbnail: String(d.data().thumbnail || ''),
            createdAt: d.data().createdAt,
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setTutorials(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'game_ids'),
        (snap) => {
          const list: GameIdListing[] = snap.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title || ''),
            gameName: String(d.data().gameName || ''),
            price: Number(d.data().price ?? 0),
            rank: String(d.data().rank || ''),
            level: String(d.data().level || ''),
            description: String(d.data().description || ''),
            specifications: String(d.data().specifications || ''),
            imageUrls: Array.isArray(d.data().imageUrls)
              ? d.data().imageUrls.filter((x: unknown): x is string => typeof x === 'string')
              : [],
            videoUrls: Array.isArray(d.data().videoUrls)
              ? d.data().videoUrls.filter((x: unknown): x is string => typeof x === 'string')
              : [],
            status: d.data().status === 'sold' ? 'sold' : 'available',
            createdAt: d.data().createdAt,
            updatedAt: d.data().updatedAt,
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setGameIds(list);
        },
        () => {}
      )
    );

    if (userUid) {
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
    } else {
      setPaymentNumbers(DEFAULT_PAYMENT_NUMBERS);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [userUid]);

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
  const [primarySellRequests, setPrimarySellRequests] = useState<IdSellSubmission[]>([]);
  const [fallbackSellRequests, setFallbackSellRequests] = useState<IdSellSubmission[]>([]);
  const [myFallbackMessagesByThread, setMyFallbackMessagesByThread] = useState<
    Record<string, ChatMessageDoc[]>
  >({});

  const userUid = user?.uid || null;
  const userRef = useRef<User | null>(user);
  userRef.current = user;

  useEffect(() => {
    if (!db || !userUid) {
      setUserProfile(null);
      setMyOrders([]);
      setMyDeposits([]);
      setMyIdInquiries([]);
      setPrimarySellRequests([]);
      setFallbackSellRequests([]);
      setMyFallbackMessagesByThread({});
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', userUid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const currentUser = userRef.current;
            setUserProfile({
              userId: String(d.userId || userUid),
              name: String(d.name || currentUser?.displayName || 'Customer'),
              email: String(d.email || currentUser?.email || ''),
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
        query(collection(db, 'orders'), where('userId', '==', userUid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDoc, 'id'>),
          }));
          list.sort((a, b) => tsMillis(b.date) - tsMillis(a.date));
          setMyOrders(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), where('userId', '==', userUid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DepositDoc, 'id'>),
          }));
          list.sort((a, b) => tsMillis(b.date) - tsMillis(a.date));
          setMyDeposits(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_inquiries'), where('userId', '==', userUid)),
        (snap) => {
          const bucket = parseInquiryBucket(snap.docs);
          bucket.inquiries.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          bucket.sellRequests.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setMyIdInquiries(bucket.inquiries);
          setFallbackSellRequests(bucket.sellRequests);
          setMyFallbackMessagesByThread(bucket.messagesByThread);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'id_sell_requests'), where('userId', '==', userUid)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IdSellSubmission, 'id'>),
            storageMode: 'primary' as const,
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setPrimarySellRequests(list);
        },
        () => {
          setPrimarySellRequests([]);
        }
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [userUid]);

  const myIdSellRequests = useMemo(() => {
    const merged = [...primarySellRequests, ...fallbackSellRequests];
    merged.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
    return merged;
  }, [primarySellRequests, fallbackSellRequests]);

  return {
    userProfile,
    myOrders,
    myDeposits,
    myIdInquiries,
    myIdSellRequests,
    myFallbackMessagesByThread,
  };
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
      collection(db, 'services', serviceId, 'products'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          serviceId,
          name: String(d.data().name || ''),
          price: Number(d.data().price ?? 0),
          stockCount:
            d.data().stockCount !== undefined ? Number(d.data().stockCount) : undefined,
          trackStock:
            d.data().trackStock !== undefined ? Boolean(d.data().trackStock) : undefined,
          createdAt: d.data().createdAt,
          updatedAt: d.data().updatedAt,
        }));
        list.sort((a, b) => a.price - b.price);
        setProducts(list);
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
  const [fallbackSellAttachmentsByRequest, setFallbackSellAttachmentsByRequest] = useState<
    Record<string, IdSellAttachment[]>
  >({});
  const [unpinCodes, setUnpinCodes] = useState<UnpinCodeDoc[]>([]);
  const [allInquiries, setAllInquiries] = useState<IdInquiryDoc[]>([]);
  const [primaryIdSellRequests, setPrimaryIdSellRequests] = useState<IdSellSubmission[]>([]);
  const [fallbackIdSellRequests, setFallbackIdSellRequests] = useState<IdSellSubmission[]>([]);
  const [allFallbackMessagesByThread, setAllFallbackMessagesByThread] = useState<
    Record<string, ChatMessageDoc[]>
  >({});
  const [idSellRulesMissing, setIdSellRulesMissing] = useState(false);
  const [mediaUploads, setMediaUploads] = useState<MediaUploadDoc[]>([]);

  useEffect(() => {
    if (!db || !enabled) {
      setAllOrders([]);
      setAllDeposits([]);
      setAllUsers([]);
      setPaymentScreenshots([]);
      setFallbackSellAttachmentsByRequest({});
      setUnpinCodes([]);
      setAllInquiries([]);
      setPrimaryIdSellRequests([]);
      setFallbackIdSellRequests([]);
      setAllFallbackMessagesByThread({});
      setIdSellRulesMissing(false);
      setMediaUploads([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'orders'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDoc, 'id'>),
          }));
          list.sort((a, b) => tsMillis(b.date) - tsMillis(a.date));
          setAllOrders(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'deposits'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DepositDoc, 'id'>),
          }));
          list.sort((a, b) => tsMillis(b.date) - tsMillis(a.date));
          setAllDeposits(list);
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
        collection(db, 'payment_screenshots'),
        (snap) => {
          const regularProofs: PaymentScreenshotDoc[] = [];
          const sellAttachments: Record<string, IdSellAttachment[]> = {};

          for (const d of snap.docs) {
            const raw = d.data() as Omit<PaymentScreenshotDoc, 'id'>;
            const trx = String(raw.trxId || '');
            if (trx.startsWith(ID_SELL_TRX_PREFIX)) {
              const reqId = String(raw.orderId || raw.depositId || '');
              if (reqId) {
                if (!sellAttachments[reqId]) sellAttachments[reqId] = [];
                const prod = String(raw.productName || 'id_screenshot');
                const kind: IdSellAttachment['kind'] =
                  prod === 'gmail_bind' || prod === 'id_video' ? prod : 'id_screenshot';
                sellAttachments[reqId].push({
                  id: d.id,
                  kind,
                  mimeType: String(raw.mimeType || 'image/jpeg'),
                  sizeBytes: Number(raw.sizeBytes || 0),
                  mediaBlob: raw.screenshotBlob,
                  createdAt: raw.createdAt,
                });
              }
            } else {
              regularProofs.push({ id: d.id, ...raw });
            }
          }

          regularProofs.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));

          for (const key of Object.keys(sellAttachments)) {
            sellAttachments[key].sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
          }

          setPaymentScreenshots(regularProofs);
          setFallbackSellAttachmentsByRequest(sellAttachments);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'unpin_codes'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            code: String(d.data().code || ''),
            addedAt: d.data().addedAt,
          }));
          list.sort((a, b) => tsMillis(b.addedAt) - tsMillis(a.addedAt));
          setUnpinCodes(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'id_inquiries'),
        (snap) => {
          const bucket = parseInquiryBucket(snap.docs);
          bucket.inquiries.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          bucket.sellRequests.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setAllInquiries(bucket.inquiries);
          setFallbackIdSellRequests(bucket.sellRequests);
          setAllFallbackMessagesByThread(bucket.messagesByThread);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'media_uploads'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MediaUploadDoc, 'id'>),
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setMediaUploads(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'id_sell_requests'),
        (snap) => {
          setIdSellRulesMissing(false);
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IdSellSubmission, 'id'>),
            storageMode: 'primary' as const,
          }));
          list.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
          setPrimaryIdSellRequests(list);
        },
        (err) => {
          if (isPermissionDeniedError(err)) {
            setIdSellRulesMissing(true);
          }
          setPrimaryIdSellRequests([]);
        }
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [enabled]);

  const allIdSellRequests = useMemo(() => {
    const merged = [...primaryIdSellRequests, ...fallbackIdSellRequests];
    merged.sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
    return merged;
  }, [primaryIdSellRequests, fallbackIdSellRequests]);

  return {
    allOrders,
    allDeposits,
    allUsers,
    paymentScreenshots,
    fallbackSellAttachmentsByRequest,
    unpinCodes,
    allInquiries,
    allIdSellRequests,
    allFallbackMessagesByThread,
    idSellRulesMissing,
    mediaUploads,
  };
}

export function useIdSellAttachments(
  requestId: string | null | undefined,
  storageMode?: 'primary' | 'inquiry_fallback',
  fallbackAttachments?: IdSellAttachment[]
) {
  const [primaryAttachments, setPrimaryAttachments] = useState<IdSellAttachment[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!db || !requestId || storageMode === 'inquiry_fallback') {
      setPrimaryAttachments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'id_sell_requests', requestId, 'media'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<IdSellAttachment, 'id'>),
        }));
        list.sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
        setPrimaryAttachments(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [requestId, storageMode]);

  const attachments =
    storageMode === 'inquiry_fallback' ? fallbackAttachments || [] : primaryAttachments;

  return { attachments, loading };
}

export function useThreadMessages(
  parentCollection: 'id_sell_requests' | 'id_inquiries',
  parentId: string | null | undefined,
  fallbackMessages: ChatMessageDoc[] = []
) {
  const [subMessages, setSubMessages] = useState<ChatMessageDoc[]>([]);

  useEffect(() => {
    if (!db || !parentId) {
      setSubMessages([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, parentCollection, parentId, 'messages'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessageDoc, 'id'>),
        }));
        list.sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
        setSubMessages(list);
      },
      () => {
        setSubMessages([]);
      }
    );
    return () => unsub();
  }, [parentCollection, parentId]);

  return useMemo(() => {
    if (fallbackMessages.length === 0) return subMessages;
    if (subMessages.length === 0) return fallbackMessages;
    const seen = new Set(subMessages.map((m) => m.id));
    const combined = [...subMessages, ...fallbackMessages.filter((m) => !seen.has(m.id))];
    combined.sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));
    return combined;
  }, [subMessages, fallbackMessages]);
}

