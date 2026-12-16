import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentReference,
  type FieldValue,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  ADMIN_UID,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  auth,
  db,
} from '../config/firebase';
import type {
  AdminPaymentNumbers,
  ChatMessageDoc,
  DepositMethod,
  GameIdListing,
  GeneralSettings,
  IdInquiryDoc,
  IdSellSubmission,
  MediaSection,
  OrderStatus,
  ProductDoc,
  ServiceDoc,
  ServiceType,
  VideoSettings,
} from '../types';
import {
  maskFallbackEmail,
  normalizeOptionalMediaUrl,
  safeExternalUrl,
  sanitizeTrxDocId,
  sanitizeTrxId,
} from '../utils/format';
import type { CompressedScreenshot } from '../utils/imageCompress';

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore is not initialized. Check your VITE_FIREBASE_* config.');
  }
  return db;
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code || '').toLowerCase();
  const message = String((err as { message?: unknown }).message || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    message.includes('missing or insufficient permissions') ||
    message.includes('permission_denied')
  );
}

export async function ensureUserProfile(user: User, preferredName?: string): Promise<void> {
  const firestore = requireDb();
  const userRef = doc(firestore, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    const existingName = String(snap.data().name || '').trim();
    const nextName = preferredName?.trim() || user.displayName?.trim() || '';
    if (nextName && nextName !== 'Customer' && (!existingName || existingName === 'Customer')) {
      await updateDoc(userRef, {
        name: nextName,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    return;
  }

  const fallbackEmail = user.email || maskFallbackEmail(user.uid);
  const displayName =
    preferredName?.trim() ||
    user.displayName?.trim() ||
    'Customer';

  await setDoc(userRef, {
    userId: user.uid,
    name: displayName,
    email: fallbackEmail,
    ...(user.phoneNumber ? { phone: user.phoneNumber } : {}),
    ...(user.photoURL ? { photoURL: user.photoURL } : {}),
    balance: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateMyPhone(userId: string, phone: string): Promise<void> {
  const firestore = requireDb();
  const clean = phone.trim();
  if (!clean) throw new Error('Please enter a valid phone number.');
  await updateDoc(doc(firestore, 'users', userId), {
    phone: clean,
    updatedAt: serverTimestamp(),
  });
}

export async function placeWalletOrder(params: {
  userId: string;
  userName: string;
  service: ServiceDoc;
  product: ProductDoc;
  playerId: string;
}): Promise<string> {
  const firestore = requireDb();
  const { userId, userName, service, product, playerId } = params;

  const cleanPlayerId = service.type === 'code' ? 'Voucher Request' : playerId.trim();
  if (service.type !== 'code' && !cleanPlayerId) {
    throw new Error('Please enter your Player UID.');
  }

  let candidateStockIds: string[] = [];
  if (service.type === 'code') {
    const stockSnap = await getDocs(
      query(
        collection(firestore, 'services', service.id, 'products', product.id, 'stock'),
        where('status', '==', 'available'),
        limit(5)
      )
    );
    candidateStockIds = stockSnap.docs.map((d) => d.id);
    if (candidateStockIds.length === 0) {
      throw new Error('This package is currently out of stock.');
    }
  }

  let candidateUnpinIds: string[] = [];
  if (service.type === 'auto-topup') {
    const unpinSnap = await getDocs(query(collection(firestore, 'unpin_codes'), limit(5)));
    candidateUnpinIds = unpinSnap.docs.map((d) => d.id);
  }

  const orderId = await runTransaction(firestore, async (tx) => {
    const userRef = doc(firestore, 'users', userId);
    const productRef = doc(firestore, 'services', service.id, 'products', product.id);
    const userSnap = await tx.get(userRef);
    const productSnap = await tx.get(productRef);

    if (!userSnap.exists()) {
      throw new Error('User profile not found. Please sign in again.');
    }
    if (!productSnap.exists()) {
      throw new Error('Selected package is no longer available.');
    }

    const userData = userSnap.data();
    const productData = productSnap.data();
    const price = Number(productData.price ?? product.price);
    const currentBalance = Number(userData.balance ?? 0);

    if (!Number.isFinite(price) || price <= 0) {
      throw new Error('This package has an invalid price. Please contact support.');
    }
    if (currentBalance < price) {
      throw new Error('Insufficient wallet balance. Please Add Money first.');
    }

    let claimedStockRef: ReturnType<typeof doc> | null = null;
    let claimedRedeemCode: string | null = null;
    if (service.type === 'code') {
      for (const sid of candidateStockIds) {
        const ref = doc(firestore, 'services', service.id, 'products', product.id, 'stock', sid);
        const sSnap = await tx.get(ref);
        if (sSnap.exists() && sSnap.data().status === 'available') {
          claimedStockRef = ref;
          claimedRedeemCode = String(sSnap.data().code || '');
          break;
        }
      }
      if (!claimedStockRef || !claimedRedeemCode) {
        throw new Error('Stock was just claimed by another customer. Please retry.');
      }
    }

    let claimedUnpinRef: ReturnType<typeof doc> | null = null;
    let claimedUnpinCode: string | null = null;
    if (service.type === 'auto-topup' && candidateUnpinIds.length > 0) {
      for (const uid of candidateUnpinIds) {
        const ref = doc(firestore, 'unpin_codes', uid);
        const uSnap = await tx.get(ref);
        if (uSnap.exists()) {
          claimedUnpinRef = ref;
          claimedUnpinCode = String(uSnap.data().code || '');
          break;
        }
      }
    }

    // All writes after reads
    tx.update(userRef, {
      balance: currentBalance - price,
      updatedAt: serverTimestamp(),
    });

    if (claimedStockRef) {
      tx.delete(claimedStockRef);
      const currCount = Number(productData.stockCount ?? 1);
      tx.update(productRef, {
        stockCount: Math.max(0, currCount - 1),
        updatedAt: serverTimestamp(),
      });
    }

    if (claimedUnpinRef) {
      tx.delete(claimedUnpinRef);
    }

    const newOrderRef = doc(collection(firestore, 'orders'));
    tx.set(newOrderRef, {
      userId,
      userName: userName || userData.name || 'Customer',
      gameId: service.id,
      gameName: service.name,
      productName: productData.name || product.name,
      productId: product.id,
      price,
      playerId: cleanPlayerId,
      type: service.type,
      status: service.type === 'code' ? 'success' : 'pending',
      paymentMethod: 'Wallet',
      paymentTrxId: null,
      paymentStatus: null,
      hasScreenshot: false,
      screenshotId: null,
      redeemCode: claimedRedeemCode,
      usedUniPinCode: claimedUnpinCode,
      refunded: false,
      date: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return newOrderRef.id;
  });

  return orderId;
}

export async function placeEsewaQrOrderWithProof(params: {
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  service: ServiceDoc;
  product: ProductDoc;
  playerId: string;
  trxId: string;
  screenshot: CompressedScreenshot;
}): Promise<{ orderId: string; depositId: string; screenshotId: string }> {
  const firestore = requireDb();
  const cleanTrx = sanitizeTrxId(params.trxId);
  if (cleanTrx.length < 4) {
    throw new Error('Please enter a valid eSewa Transaction ID.');
  }

  const cleanPlayerId =
    params.service.type === 'code' ? 'Voucher Request' : params.playerId.trim();
  if (params.service.type !== 'code' && !cleanPlayerId) {
    throw new Error('Please enter your Player UID.');
  }

  const depositDocId = sanitizeTrxDocId(cleanTrx);

  return runTransaction(firestore, async (tx) => {
    const depositRef = doc(firestore, 'deposits', depositDocId);
    const productRef = doc(
      firestore,
      'services',
      params.service.id,
      'products',
      params.product.id
    );

    const depositSnap = await tx.get(depositRef);
    const productSnap = await tx.get(productRef);

    if (depositSnap.exists()) {
      throw new Error('This Transaction ID has already been submitted.');
    }
    if (!productSnap.exists()) {
      throw new Error('Selected package is no longer available.');
    }

    const price = Number(productSnap.data().price ?? params.product.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error('This package has an invalid price. Please contact support.');
    }
    const productName = String(productSnap.data().name ?? params.product.name);
    const safeEmail = params.userEmail?.trim() || maskFallbackEmail(params.userId);
    const orderRef = doc(collection(firestore, 'orders'));
    const proofRef = doc(collection(firestore, 'payment_screenshots'));

    tx.set(orderRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      gameId: params.service.id,
      gameName: params.service.name,
      productName,
      productId: params.product.id,
      price,
      playerId: cleanPlayerId,
      type: params.service.type,
      status: 'pending',
      paymentMethod: 'eSewa QR',
      paymentTrxId: cleanTrx,
      paymentStatus: 'pending',
      hasScreenshot: true,
      screenshotId: proofRef.id,
      redeemCode: null,
      usedUniPinCode: null,
      refunded: false,
      date: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(depositRef, {
      userId: params.userId,
      userEmail: safeEmail,
      amount: price,
      trxId: cleanTrx,
      method: 'eSewa QR',
      status: 'pending',
      orderId: orderRef.id,
      gameName: params.service.name,
      productName,
      playerId: cleanPlayerId,
      hasScreenshot: true,
      screenshotId: proofRef.id,
      date: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: safeEmail,
      ...(params.userPhone ? { userPhone: params.userPhone } : {}),
      orderId: orderRef.id,
      depositId: depositRef.id,
      gameName: params.service.name,
      productName,
      playerId: cleanPlayerId,
      amount: price,
      method: 'eSewa QR',
      trxId: cleanTrx,
      mimeType: params.screenshot.mimeType,
      sizeBytes: params.screenshot.sizeBytes,
      screenshotBlob: params.screenshot.bytes,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      orderId: orderRef.id,
      depositId: depositRef.id,
      screenshotId: proofRef.id,
    };
  });
}

export async function createPendingEsewaOrder(params: {
  userId: string;
  userName: string;
  service: ServiceDoc;
  product: ProductDoc;
  playerId: string;
}): Promise<string> {
  const firestore = requireDb();
  const cleanPlayerId =
    params.service.type === 'code' ? 'Voucher Request' : params.playerId.trim();
  if (params.service.type !== 'code' && !cleanPlayerId) {
    throw new Error('Please enter your Player UID.');
  }

  const orderRef = await addDoc(collection(firestore, 'orders'), {
    userId: params.userId,
    userName: params.userName || 'Customer',
    gameId: params.service.id,
    gameName: params.service.name,
    productName: params.product.name,
    productId: params.product.id,
    price: params.product.price,
    playerId: cleanPlayerId,
    type: params.service.type,
    status: 'pending',
    paymentMethod: 'eSewa QR',
    paymentTrxId: null,
    paymentStatus: 'pending',
    hasScreenshot: false,
    screenshotId: null,
    redeemCode: null,
    usedUniPinCode: null,
    refunded: false,
    date: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return orderRef.id;
}

export async function attachOrderPaymentProof(params: {
  orderId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  trxId: string;
  screenshot: CompressedScreenshot;
}): Promise<void> {
  const firestore = requireDb();
  const cleanTrx = sanitizeTrxId(params.trxId);
  if (cleanTrx.length < 4) {
    throw new Error('Please enter a valid Transaction ID.');
  }
  const depositDocId = sanitizeTrxDocId(cleanTrx);

  await runTransaction(firestore, async (tx) => {
    const orderRef = doc(firestore, 'orders', params.orderId);
    const depositRef = doc(firestore, 'deposits', depositDocId);

    const orderSnap = await tx.get(orderRef);
    const depositSnap = await tx.get(depositRef);

    if (!orderSnap.exists()) {
      throw new Error('Order not found.');
    }
    const orderData = orderSnap.data();
    if (orderData.userId !== params.userId) {
      throw new Error('Unauthorized order access.');
    }
    if (orderData.hasScreenshot) {
      throw new Error('Payment proof has already been uploaded for this order.');
    }
    if (depositSnap.exists()) {
      throw new Error('This Transaction ID has already been used.');
    }

    const safeEmail = params.userEmail?.trim() || maskFallbackEmail(params.userId);
    const proofRef = doc(collection(firestore, 'payment_screenshots'));

    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: safeEmail,
      ...(params.userPhone ? { userPhone: params.userPhone } : {}),
      orderId: params.orderId,
      depositId: depositRef.id,
      gameName: orderData.gameName || null,
      productName: orderData.productName || null,
      playerId: orderData.playerId || null,
      amount: Number(orderData.price || 0),
      method: orderData.paymentMethod || 'eSewa QR',
      trxId: cleanTrx,
      mimeType: params.screenshot.mimeType,
      sizeBytes: params.screenshot.sizeBytes,
      screenshotBlob: params.screenshot.bytes,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(depositRef, {
      userId: params.userId,
      userEmail: safeEmail,
      amount: Number(orderData.price || 0),
      trxId: cleanTrx,
      method: 'eSewa QR',
      status: 'pending',
      orderId: params.orderId,
      gameName: orderData.gameName || null,
      productName: orderData.productName || null,
      playerId: orderData.playerId || null,
      hasScreenshot: true,
      screenshotId: proofRef.id,
      date: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(orderRef, {
      paymentTrxId: cleanTrx,
      paymentStatus: 'pending',
      hasScreenshot: true,
      screenshotId: proofRef.id,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function submitDepositWithProof(params: {
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  amount: number;
  method: DepositMethod;
  trxId: string;
  screenshot: CompressedScreenshot;
}): Promise<{ depositId: string; screenshotId: string }> {
  const firestore = requireDb();
  const amount = Math.round(Number(params.amount));
  if (!Number.isFinite(amount) || amount < 10) {
    throw new Error('Minimum deposit amount is NPR 10.');
  }
  const cleanTrx = sanitizeTrxId(params.trxId);
  if (cleanTrx.length < 4) {
    throw new Error('Please enter a valid Transaction ID.');
  }
  const depositDocId = sanitizeTrxDocId(cleanTrx);

  return runTransaction(firestore, async (tx) => {
    const depositRef = doc(firestore, 'deposits', depositDocId);
    const depositSnap = await tx.get(depositRef);
    if (depositSnap.exists()) {
      throw new Error('This Transaction ID has already been submitted.');
    }

    const safeEmail = params.userEmail?.trim() || maskFallbackEmail(params.userId);
    const proofRef = doc(collection(firestore, 'payment_screenshots'));

    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: safeEmail,
      ...(params.userPhone ? { userPhone: params.userPhone } : {}),
      depositId: depositRef.id,
      amount,
      method: params.method,
      trxId: cleanTrx,
      mimeType: params.screenshot.mimeType,
      sizeBytes: params.screenshot.sizeBytes,
      screenshotBlob: params.screenshot.bytes,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(depositRef, {
      userId: params.userId,
      userEmail: safeEmail,
      amount,
      trxId: cleanTrx,
      method: params.method,
      status: 'pending',
      hasScreenshot: true,
      screenshotId: proofRef.id,
      date: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { depositId: depositRef.id, screenshotId: proofRef.id };
  });
}

export async function attachDepositProof(params: {
  depositId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  screenshot: CompressedScreenshot;
}): Promise<void> {
  const firestore = requireDb();
  await runTransaction(firestore, async (tx) => {
    const depositRef = doc(firestore, 'deposits', params.depositId);
    const depositSnap = await tx.get(depositRef);
    if (!depositSnap.exists()) {
      throw new Error('Deposit record not found.');
    }
    const dep = depositSnap.data();
    if (dep.userId !== params.userId) {
      throw new Error('Unauthorized deposit access.');
    }
    if (dep.hasScreenshot) {
      throw new Error('Screenshot already uploaded for this deposit.');
    }

    const safeEmail = params.userEmail?.trim() || maskFallbackEmail(params.userId);
    const proofRef = doc(collection(firestore, 'payment_screenshots'));
    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: safeEmail,
      ...(params.userPhone ? { userPhone: params.userPhone } : {}),
      ...(dep.orderId ? { orderId: dep.orderId } : {}),
      depositId: params.depositId,
      ...(dep.gameName ? { gameName: dep.gameName } : {}),
      ...(dep.productName ? { productName: dep.productName } : {}),
      ...(dep.playerId ? { playerId: dep.playerId } : {}),
      amount: Number(dep.amount || 0),
      method: String(dep.method || 'eSewa'),
      trxId: String(dep.trxId || ''),
      mimeType: params.screenshot.mimeType,
      sizeBytes: params.screenshot.sizeBytes,
      screenshotBlob: params.screenshot.bytes,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(depositRef, {
      hasScreenshot: true,
      screenshotId: proofRef.id,
      updatedAt: serverTimestamp(),
    });

    if (dep.orderId) {
      const orderRef = doc(firestore, 'orders', String(dep.orderId));
      tx.update(orderRef, {
        hasScreenshot: true,
        screenshotId: proofRef.id,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function submitIdInquiry(params: {
  listing: GameIdListing;
  userId: string;
  userName: string;
  userEmail: string;
  contactInfo: string;
  requestType: 'purchase' | 'inquiry';
  message: string;
}): Promise<string> {
  const firestore = requireDb();
  if (!params.contactInfo.trim()) {
    throw new Error('Please provide your phone / WhatsApp / Telegram contact.');
  }
  const ref = await addDoc(collection(firestore, 'id_inquiries'), {
    listingId: params.listing.id,
    listingTitle: params.listing.title,
    gameName: params.listing.gameName,
    price: params.listing.price,
    userId: params.userId,
    userName: params.userName || 'Customer',
    userEmail: params.userEmail?.trim() || maskFallbackEmail(params.userId),
    contactInfo: params.contactInfo.trim(),
    requestType: params.requestType,
    message: params.message.trim(),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

// ================================
// ADMIN OPERATIONS & SCHEMA HELPERS
// ================================

interface AdminPermErrorOpts {
  hasEmbeddedImage?: boolean;
  hasEmptyImage?: boolean;
}

function explainAdminPermissionError(actionLabel: string, opts?: AdminPermErrorOpts): Error {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    return new Error(
      `Signed out while ${actionLabel}. Please sign in with Google using the admin account and try again.`
    );
  }
  const who = currentUser.email || currentUser.uid;
  const isKnownUid = currentUser.uid === ADMIN_UID;
  const isKnownEmail = Boolean(
    currentUser.email && currentUser.email.toLowerCase() === ADMIN_EMAIL
  );
  if (!isKnownUid && !isKnownEmail) {
    return new Error(
      `Permission denied while ${actionLabel}. Signed in as ${who}, which is not the authorized admin account.`
    );
  }
  const verifiedNote =
    currentUser.email && !currentUser.emailVerified
      ? ' (email not verified — sign out and sign in with Google)'
      : '';
  const dbLabel = `${FIREBASE_PROJECT_ID} → ${FIREBASE_DATABASE_ID}`;

  if (opts?.hasEmbeddedImage) {
    return new Error(
      `Firebase rules blocked ${actionLabel} with a direct device photo. Remove the photo and use Connect Drive, paste an https:// link, or tap Reuse icon — or update Firestore Rules (${dbLabel}).`
    );
  }
  if (opts?.hasEmptyImage) {
    return new Error(
      `Firebase rules blocked ${actionLabel} (signed in as ${who}${verifiedNote}). Try adding an https:// image URL or tapping Reuse icon, or update Firestore Rules (${dbLabel}).`
    );
  }
  return new Error(
    `Firebase rules blocked ${actionLabel} (signed in as ${who}${verifiedNote}). Update Firestore Rules in Firebase Console (${dbLabel}) to allow this admin edit.`
  );
}

async function refreshAuthTokenQuietly(): Promise<void> {
  try {
    if (auth?.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
  } catch {
    // Ignore refresh errors; the subsequent retry/error path handles reporting
  }
}

async function runAdminAction<T>(
  actionLabel: string,
  fn: () => Promise<T>,
  opts?: AdminPermErrorOpts
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isPermissionDeniedError(err)) throw err;
    await refreshAuthTokenQuietly();
    try {
      return await fn();
    } catch (retryErr) {
      if (isPermissionDeniedError(retryErr)) {
        throw explainAdminPermissionError(actionLabel, opts);
      }
      throw retryErr;
    }
  }
}

async function readDocSafe(ref: DocumentReference): Promise<Record<string, unknown> | null> {
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function readFirstSiblingSafe(
  col: CollectionReference
): Promise<Record<string, unknown> | null> {
  try {
    const snap = await getDocs(query(col, limit(1)));
    return snap.docs.length > 0 ? (snap.docs[0].data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function timestampForExisting(existingVal: unknown, nowMs: number): FieldValue | number {
  return typeof existingVal === 'number' ? nowMs : serverTimestamp();
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function shallowValueEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!Object.is(a[i], b[i])) return false;
    }
    return true;
  }
  return false;
}

function pickChanged(
  core: Record<string, unknown>,
  existing: Record<string, unknown> | null
): Record<string, unknown> {
  if (!existing) return stripUndefined(core);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(core)) {
    if (v !== undefined && !shallowValueEqual(existing[k], v)) {
      out[k] = v;
    }
  }
  return out;
}

function copySiblingMeta(
  sibling: Record<string, unknown> | null,
  docId: string,
  nowMs: number,
  opts?: { serviceId?: string; skipSlot?: boolean }
): Record<string, unknown> {
  if (!sibling) return {};
  const meta: Record<string, unknown> = {};
  if ('id' in sibling) meta.id = docId;
  if (opts?.serviceId && 'serviceId' in sibling) meta.serviceId = opts.serviceId;
  if (!opts?.skipSlot && 'slot' in sibling && typeof sibling.slot === 'number') meta.slot = 1;
  if ('order' in sibling && typeof sibling.order === 'number') meta.order = 0;
  if ('sortOrder' in sibling && typeof sibling.sortOrder === 'number') meta.sortOrder = 0;
  if ('active' in sibling && typeof sibling.active === 'boolean') meta.active = true;
  if ('enabled' in sibling && typeof sibling.enabled === 'boolean') meta.enabled = true;
  if ('createdAt' in sibling) meta.createdAt = timestampForExisting(sibling.createdAt, nowMs);
  if ('updatedAt' in sibling) meta.updatedAt = timestampForExisting(sibling.updatedAt, nowMs);
  return meta;
}

function valueSignature(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undef';
  if (typeof v === 'string') {
    if (v.length === 0) return 'str0';
    if (v.startsWith('data:image/')) return `str_data:${v.length}`;
    return `str:${v.length}`;
  }
  if (typeof v === 'number') return `num:${v}`;
  if (typeof v === 'boolean') return `bool:${v}`;
  if (Array.isArray(v)) return `arr:${v.length}`;
  if (typeof v === 'object') {
    if (typeof (v as { toMillis?: unknown }).toMillis === 'function') return 'ts_existing';
    if ('_methodName' in (v as Record<string, unknown>)) {
      return `fv:${String((v as { _methodName?: unknown })._methodName)}`;
    }
    return 'obj';
  }
  return typeof v;
}

interface WriteCandidate {
  op: 'update' | 'set' | 'merge';
  data: Record<string, unknown>;
}

async function runWriteCandidates(
  ref: DocumentReference,
  rawCandidates: WriteCandidate[],
  actionLabel: string,
  opts?: AdminPermErrorOpts
): Promise<void> {
  const seen = new Set<string>();
  const candidates: WriteCandidate[] = [];

  for (const raw of rawCandidates) {
    const clean = stripUndefined(raw.data);
    const keys = Object.keys(clean).sort();
    if (keys.length === 0) continue;
    const sig = `${raw.op}|${keys.map((k) => `${k}=${valueSignature(clean[k])}`).join('&')}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    candidates.push({ op: raw.op, data: clean });
  }

  let refreshedToken = false;
  const exec = async (c: WriteCandidate) => {
    if (c.op === 'update') {
      await updateDoc(ref, c.data);
    } else if (c.op === 'merge') {
      await setDoc(ref, c.data, { merge: true });
    } else {
      await setDoc(ref, c.data);
    }
  };

  for (const candidate of candidates) {
    try {
      await exec(candidate);
      return;
    } catch (err) {
      if (!isPermissionDeniedError(err)) throw err;
      if (!refreshedToken) {
        refreshedToken = true;
        await refreshAuthTokenQuietly();
        try {
          await exec(candidate);
          return;
        } catch (retryErr) {
          if (!isPermissionDeniedError(retryErr)) throw retryErr;
        }
      }
    }
  }

  throw explainAdminPermissionError(actionLabel, opts);
}

export async function runLiveSyncCheck(): Promise<{ latencyMs: number; nonce: string }> {
  const firestore = requireDb();
  return runAdminAction('running Live Sync Check', async () => {
    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const healthRef = doc(firestore, '_healthcheck', 'live_ping');
    const start = performance.now();
    await setDoc(healthRef, { nonce });
    const snap = await getDoc(healthRef);
    if (!snap.exists() || snap.data().nonce !== nonce) {
      throw new Error('Healthcheck read-back verification failed.');
    }
    await deleteDoc(healthRef);
    const latencyMs = Math.round(performance.now() - start);
    return { latencyMs, nonce };
  });
}

async function adminSaveSettingsDoc(
  ref: DocumentReference,
  rawData: Record<string, unknown>,
  actionLabel: string,
  opts?: AdminPermErrorOpts
): Promise<void> {
  const { updatedAt: _dropUpdatedAt, ...rest } = rawData;
  const cleanData = stripUndefined(rest);
  if (Object.keys(cleanData).length === 0) return;

  const existing = await readDocSafe(ref);
  const nowMs = Date.now();
  const changed = pickChanged(cleanData, existing);
  const candidates: WriteCandidate[] = [];

  if (existing) {
    const matchedTs =
      'updatedAt' in existing ? timestampForExisting(existing.updatedAt, nowMs) : undefined;
    if (Object.keys(changed).length > 0) {
      candidates.push({
        op: 'update',
        data: matchedTs !== undefined ? { ...changed, updatedAt: matchedTs } : changed,
      });
      candidates.push({ op: 'update', data: changed });
    }
    candidates.push({
      op: 'merge',
      data: matchedTs !== undefined ? { ...cleanData, updatedAt: matchedTs } : cleanData,
    });
    candidates.push({ op: 'merge', data: cleanData });
    candidates.push({ op: 'update', data: { ...cleanData, updatedAt: serverTimestamp() } });
    candidates.push({ op: 'update', data: cleanData });

    const existingKeys = new Set(Object.keys(existing));
    const allChangedInExisting = Object.keys(changed).every((k) => existingKeys.has(k));
    if (allChangedInExisting && Object.keys(changed).length > 0) {
      const restricted: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(cleanData)) {
        if (existingKeys.has(k)) restricted[k] = v;
      }
      candidates.push({ op: 'update', data: restricted });
    }
  } else {
    candidates.push({ op: 'merge', data: { ...cleanData, updatedAt: serverTimestamp() } });
    candidates.push({ op: 'merge', data: cleanData });
    candidates.push({ op: 'set', data: { ...cleanData, updatedAt: serverTimestamp() } });
    candidates.push({ op: 'set', data: cleanData });
  }

  candidates.push({ op: 'merge', data: { ...cleanData, updatedAt: serverTimestamp() } });
  candidates.push({ op: 'merge', data: { ...cleanData, updatedAt: nowMs } });
  candidates.push({ op: 'set', data: { ...cleanData, updatedAt: serverTimestamp() } });
  candidates.push({ op: 'set', data: cleanData });

  await runWriteCandidates(ref, candidates, actionLabel, opts);
}

export async function adminSaveGeneralSettings(data: Partial<GeneralSettings>): Promise<void> {
  const firestore = requireDb();
  const hasEmbeddedImage =
    Boolean(data.logoUrl && data.logoUrl.startsWith('data:image/')) ||
    Boolean(data.promoImageUrl && data.promoImageUrl.startsWith('data:image/'));
  await adminSaveSettingsDoc(
    doc(firestore, 'settings', 'general'),
    data as Record<string, unknown>,
    'saving general settings',
    { hasEmbeddedImage }
  );
}

export async function adminSaveVideoSettings(data: Partial<VideoSettings>): Promise<void> {
  const firestore = requireDb();
  await adminSaveSettingsDoc(
    doc(firestore, 'settings', 'videos'),
    data as Record<string, unknown>,
    'saving video settings'
  );
}

export async function adminSavePaymentNumbers(data: Partial<AdminPaymentNumbers>): Promise<void> {
  const firestore = requireDb();
  await adminSaveSettingsDoc(
    doc(firestore, 'admin', 'payment'),
    data as Record<string, unknown>,
    'saving payment numbers'
  );
}

export async function adminAddCategory(name: string, slot: number): Promise<void> {
  const firestore = requireDb();
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Please enter a category name.');
  }
  const cleanSlot = Number(slot) || 1;
  const col = collection(firestore, 'categories');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const nowMs = Date.now();
  const core = { name: cleanName, slot: cleanSlot };

  const candidates: WriteCandidate[] = [
    ...(sibling
      ? [
          {
            op: 'set' as const,
            data: { ...copySiblingMeta(sibling, ref.id, nowMs, { skipSlot: true }), ...core },
          },
        ]
      : []),
    { op: 'set', data: { ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } },
    { op: 'set', data: { ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: core },
    {
      op: 'set',
      data: { id: ref.id, ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    },
    { op: 'set', data: { id: ref.id, ...core } },
    { op: 'set', data: { ...core, createdAt: nowMs, updatedAt: nowMs } },
    { op: 'set', data: { id: ref.id, ...core, createdAt: nowMs, updatedAt: nowMs } },
  ];

  await runWriteCandidates(ref, candidates, 'adding a category');
}

export async function adminDeleteCategory(categoryId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a category', () =>
    deleteDoc(doc(firestore, 'categories', categoryId))
  );
}

export async function adminSaveService(data: {
  id?: string;
  name: string;
  image: string;
  categoryId: string;
  type: ServiceType;
  rules: string;
}): Promise<string> {
  const firestore = requireDb();
  const cleanName = data.name.trim();
  if (!cleanName) {
    throw new Error('Please enter a service name.');
  }
  const cleanImage = normalizeOptionalMediaUrl(data.image, 'Service image URL');
  if (cleanImage.length > 740_000) {
    throw new Error('Service image is too large. Please pick a smaller photo or upload to Drive.');
  }

  const hasEmbeddedImage = cleanImage.startsWith('data:image/');
  const hasEmptyImage = cleanImage.length === 0;
  const core: Record<string, unknown> = {
    name: cleanName,
    image: cleanImage,
    categoryId: data.categoryId,
    type: data.type,
    rules: data.rules,
  };
  const coreOmitEmpty: Record<string, unknown> = {
    name: cleanName,
    categoryId: data.categoryId,
    type: data.type,
    ...(cleanImage ? { image: cleanImage } : {}),
    ...(data.rules.trim() ? { rules: data.rules } : {}),
  };
  const nowMs = Date.now();

  if (data.id) {
    const ref = doc(firestore, 'services', data.id);
    const existing = await readDocSafe(ref);
    const changed = pickChanged(core, existing);
    const matchedUpdatedAt =
      existing && 'updatedAt' in existing
        ? timestampForExisting(existing.updatedAt, nowMs)
        : undefined;
    const preservedMeta: Record<string, unknown> = {};
    if (existing) {
      if ('id' in existing) preservedMeta.id = existing.id ?? data.id;
      if ('createdAt' in existing) preservedMeta.createdAt = existing.createdAt;
      if ('slot' in existing) preservedMeta.slot = existing.slot;
      if ('order' in existing) preservedMeta.order = existing.order;
      if ('sortOrder' in existing) preservedMeta.sortOrder = existing.sortOrder;
      if ('active' in existing) preservedMeta.active = existing.active;
      if ('enabled' in existing) preservedMeta.enabled = existing.enabled;
    }

    const candidates: WriteCandidate[] = [
      ...(Object.keys(changed).length > 0 && matchedUpdatedAt !== undefined
        ? [{ op: 'update' as const, data: { ...changed, updatedAt: matchedUpdatedAt } }]
        : []),
      ...(Object.keys(changed).length > 0 ? [{ op: 'update' as const, data: changed }] : []),
      ...(Object.keys(changed).length > 0
        ? [{ op: 'update' as const, data: { ...changed, updatedAt: serverTimestamp() } }]
        : []),
      ...(matchedUpdatedAt !== undefined
        ? [{ op: 'update' as const, data: { ...core, updatedAt: matchedUpdatedAt } }]
        : []),
      { op: 'update', data: core },
      { op: 'update', data: { ...core, updatedAt: serverTimestamp() } },
      { op: 'update', data: { ...core, updatedAt: nowMs } },
      { op: 'update', data: coreOmitEmpty },
      { op: 'update', data: { ...coreOmitEmpty, updatedAt: serverTimestamp() } },
      { op: 'update', data: { id: data.id, ...core } },
      { op: 'update', data: { id: data.id, ...core, updatedAt: serverTimestamp() } },
      {
        op: 'update',
        data: {
          ...core,
          createdAt: existing?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      { op: 'set', data: { ...preservedMeta, ...core, updatedAt: serverTimestamp() } },
      { op: 'set', data: { ...preservedMeta, ...core } },
      { op: 'set', data: { id: data.id, ...preservedMeta, ...core } },
    ];

    await runWriteCandidates(ref, candidates, 'updating this service', {
      hasEmbeddedImage,
      hasEmptyImage,
    });
    return data.id;
  }

  const col = collection(firestore, 'services');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const siblingMatched: Record<string, unknown> = sibling
    ? {
        ...copySiblingMeta(sibling, ref.id, nowMs),
        name: cleanName,
        categoryId: data.categoryId,
        type: data.type,
        ...('image' in sibling || cleanImage ? { image: cleanImage } : {}),
        ...('rules' in sibling || data.rules.trim() ? { rules: data.rules } : {}),
      }
    : {};

  const candidates: WriteCandidate[] = [
    ...(sibling ? [{ op: 'set' as const, data: siblingMatched }] : []),
    { op: 'set', data: { ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } },
    { op: 'set', data: { ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: core },
    {
      op: 'set',
      data: { ...coreOmitEmpty, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    },
    { op: 'set', data: { ...coreOmitEmpty, createdAt: serverTimestamp() } },
    { op: 'set', data: coreOmitEmpty },
    {
      op: 'set',
      data: { id: ref.id, ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    },
    { op: 'set', data: { id: ref.id, ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: { id: ref.id, ...core } },
    { op: 'set', data: { ...core, createdAt: nowMs, updatedAt: nowMs } },
    { op: 'set', data: { id: ref.id, ...core, createdAt: nowMs, updatedAt: nowMs } },
  ];

  await runWriteCandidates(ref, candidates, 'creating this service', {
    hasEmbeddedImage,
    hasEmptyImage,
  });
  return ref.id;
}

export async function adminDeleteService(serviceId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting this service', () =>
    deleteDoc(doc(firestore, 'services', serviceId))
  );
}

export async function adminSaveProduct(
  serviceId: string,
  data: {
    id?: string;
    name: string;
    price: number;
    stockCount?: number;
    trackStock?: boolean;
  }
): Promise<string> {
  const firestore = requireDb();
  if (!serviceId) {
    throw new Error('Please select a service first.');
  }
  const cleanName = data.name.trim();
  if (!cleanName) {
    throw new Error('Please enter a package name.');
  }
  const parsedPrice = Number(data.price);
  if (!Number.isFinite(parsedPrice) || parsedPrice < 1) {
    throw new Error('Package price must be at least NPR 1.');
  }
  const cleanPrice = Math.round(parsedPrice);
  const cleanStockCount =
    data.stockCount !== undefined && Number.isFinite(Number(data.stockCount))
      ? Math.max(0, Math.round(Number(data.stockCount)))
      : undefined;
  const nowMs = Date.now();

  if (data.id) {
    const ref = doc(firestore, 'services', serviceId, 'products', data.id);
    const existing = await readDocSafe(ref);
    const hasTrackInDoc = Boolean(existing && 'trackStock' in existing);
    const includeTrackStock =
      data.trackStock !== undefined && (hasTrackInDoc || data.trackStock === true);
    const resolvedStockCount =
      cleanStockCount !== undefined
        ? cleanStockCount
        : existing && typeof existing.stockCount === 'number' && Number.isFinite(existing.stockCount)
          ? existing.stockCount
          : 0;
    const resolvedTrackStock = Boolean(data.trackStock ?? existing?.trackStock ?? false);
    const matchedUpdatedAt =
      existing && 'updatedAt' in existing
        ? timestampForExisting(existing.updatedAt, nowMs)
        : undefined;

    const desiredCore: Record<string, unknown> = {
      name: cleanName,
      price: cleanPrice,
      ...(cleanStockCount !== undefined ? { stockCount: cleanStockCount } : {}),
      ...(includeTrackStock ? { trackStock: Boolean(data.trackStock) } : {}),
    };
    const changed = pickChanged(desiredCore, existing);
    const preservedCreatedAt =
      existing && 'createdAt' in existing ? { createdAt: existing.createdAt } : {};

    const candidates: WriteCandidate[] = [
      ...(Object.keys(changed).length > 0 && matchedUpdatedAt !== undefined
        ? [{ op: 'update' as const, data: { ...changed, updatedAt: matchedUpdatedAt } }]
        : []),
      ...(Object.keys(changed).length > 0 ? [{ op: 'update' as const, data: changed }] : []),
      ...(matchedUpdatedAt !== undefined
        ? [{ op: 'update' as const, data: { ...desiredCore, updatedAt: matchedUpdatedAt } }]
        : []),
      { op: 'update', data: desiredCore },
      { op: 'update', data: { name: cleanName, price: cleanPrice } },
      { op: 'update', data: { name: cleanName, price: cleanPrice, updatedAt: serverTimestamp() } },
      { op: 'update', data: { name: cleanName, price: cleanPrice, stockCount: resolvedStockCount } },
      {
        op: 'update',
        data: {
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'update',
        data: {
          name: cleanName,
          price: cleanPrice,
          trackStock: resolvedTrackStock,
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'update',
        data: {
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          trackStock: resolvedTrackStock,
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'update',
        data: {
          id: data.id,
          serviceId,
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'update',
        data: {
          id: data.id,
          serviceId,
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
        },
      },
      {
        op: 'update',
        data: {
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          createdAt: existing?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'update',
        data: {
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          updatedAt: nowMs,
        },
      },
      {
        op: 'set',
        data: {
          ...preservedCreatedAt,
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
          updatedAt: serverTimestamp(),
        },
      },
      {
        op: 'set',
        data: {
          ...preservedCreatedAt,
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
        },
      },
      {
        op: 'set',
        data: {
          ...preservedCreatedAt,
          id: data.id,
          serviceId,
          name: cleanName,
          price: cleanPrice,
          stockCount: resolvedStockCount,
        },
      },
    ];

    await runWriteCandidates(ref, candidates, 'updating this package');
    return data.id;
  }

  const col = collection(firestore, 'services', serviceId, 'products');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const initialStock = cleanStockCount ?? 0;
  const siblingMatched: Record<string, unknown> = sibling
    ? {
        ...copySiblingMeta(sibling, ref.id, nowMs, { serviceId }),
        name: cleanName,
        price: cleanPrice,
        ...('stockCount' in sibling || cleanStockCount !== undefined
          ? { stockCount: initialStock }
          : {}),
        ...('trackStock' in sibling || data.trackStock === true
          ? { trackStock: Boolean(data.trackStock) }
          : {}),
      }
    : {};

  const candidates: WriteCandidate[] = [
    ...(sibling ? [{ op: 'set' as const, data: siblingMatched }] : []),
    {
      op: 'set',
      data: {
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        ...(data.trackStock ? { trackStock: true } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
    {
      op: 'set',
      data: {
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
    {
      op: 'set',
      data: {
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        createdAt: serverTimestamp(),
      },
    },
    { op: 'set', data: { name: cleanName, price: cleanPrice, stockCount: initialStock } },
    { op: 'set', data: { name: cleanName, price: cleanPrice } },
    {
      op: 'set',
      data: {
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        trackStock: Boolean(data.trackStock),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
    {
      op: 'set',
      data: {
        id: ref.id,
        serviceId,
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
    {
      op: 'set',
      data: {
        id: ref.id,
        serviceId,
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
      },
    },
    {
      op: 'set',
      data: {
        serviceId,
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
      },
    },
    {
      op: 'set',
      data: {
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    },
    {
      op: 'set',
      data: {
        id: ref.id,
        serviceId,
        name: cleanName,
        price: cleanPrice,
        stockCount: initialStock,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    },
  ];

  await runWriteCandidates(ref, candidates, 'adding this package');
  return ref.id;
}

export async function adminDeleteProduct(serviceId: string, productId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting this package', () =>
    deleteDoc(doc(firestore, 'services', serviceId, 'products', productId))
  );
}

export async function adminBulkAddStockCodes(
  serviceId: string,
  productId: string,
  rawLines: string
): Promise<number> {
  const firestore = requireDb();
  const codes = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (codes.length === 0) return 0;

  const stockCol = collection(firestore, 'services', serviceId, 'products', productId, 'stock');
  const CHUNK_SIZE = 450;
  for (let i = 0; i < codes.length; i += CHUNK_SIZE) {
    const slice = codes.slice(i, i + CHUNK_SIZE);
    await runAdminAction('importing stock codes', async () => {
      const batch = writeBatch(firestore);
      for (const code of slice) {
        batch.set(doc(stockCol), {
          code,
          status: 'available',
          addedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    });
  }

  // Sync stockCount on product doc without failing on optional trackStock/updatedAt rules
  const allSnap = await getDocs(query(stockCol, where('status', '==', 'available')));
  const productRef = doc(firestore, 'services', serviceId, 'products', productId);
  const nowMs = Date.now();
  await runWriteCandidates(
    productRef,
    [
      {
        op: 'update',
        data: { stockCount: allSnap.size, trackStock: true, updatedAt: serverTimestamp() },
      },
      { op: 'update', data: { stockCount: allSnap.size, updatedAt: serverTimestamp() } },
      { op: 'update', data: { stockCount: allSnap.size } },
      { op: 'update', data: { stockCount: allSnap.size, updatedAt: nowMs } },
    ],
    'syncing package stock count'
  );
  return codes.length;
}

export async function adminDeleteStockCode(
  serviceId: string,
  productId: string,
  stockId: string
): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a stock code', () =>
    deleteDoc(doc(firestore, 'services', serviceId, 'products', productId, 'stock', stockId))
  );
  const stockCol = collection(firestore, 'services', serviceId, 'products', productId, 'stock');
  const allSnap = await getDocs(query(stockCol, where('status', '==', 'available')));
  const productRef = doc(firestore, 'services', serviceId, 'products', productId);
  const nowMs = Date.now();
  await runWriteCandidates(
    productRef,
    [
      { op: 'update', data: { stockCount: allSnap.size, updatedAt: serverTimestamp() } },
      { op: 'update', data: { stockCount: allSnap.size } },
      { op: 'update', data: { stockCount: allSnap.size, updatedAt: nowMs } },
    ],
    'syncing package stock count'
  );
}

export async function adminAddBanner(title: string, image: string): Promise<void> {
  const firestore = requireDb();
  const cleanImage = normalizeOptionalMediaUrl(image, 'Banner image URL');
  if (!cleanImage) {
    throw new Error('Please attach a banner photo or paste an image URL.');
  }
  if (cleanImage.length > 740_000) {
    throw new Error('Banner image is too large. Please pick a smaller photo or upload to Drive.');
  }
  const cleanTitle = title.trim();
  const col = collection(firestore, 'banners');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const nowMs = Date.now();
  const core = { title: cleanTitle, image: cleanImage };

  const candidates: WriteCandidate[] = [
    ...(sibling
      ? [
          {
            op: 'set' as const,
            data: {
              ...copySiblingMeta(sibling, ref.id, nowMs),
              image: cleanImage,
              ...('title' in sibling || cleanTitle ? { title: cleanTitle } : {}),
            },
          },
        ]
      : []),
    { op: 'set', data: { ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: { ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } },
    { op: 'set', data: core },
    { op: 'set', data: { image: cleanImage, createdAt: serverTimestamp() } },
    { op: 'set', data: { id: ref.id, ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: { id: ref.id, ...core } },
    { op: 'set', data: { ...core, createdAt: nowMs } },
  ];

  await runWriteCandidates(ref, candidates, 'publishing a banner', {
    hasEmbeddedImage: cleanImage.startsWith('data:image/'),
  });
}

export async function adminDeleteBanner(bannerId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a banner', () => deleteDoc(doc(firestore, 'banners', bannerId)));
}

export async function adminAddTutorial(
  title: string,
  link: string,
  thumbnail: string
): Promise<void> {
  const firestore = requireDb();
  const cleanTitle = title.trim();
  const cleanLink = link.trim();
  if (!cleanTitle || !cleanLink) {
    throw new Error('Please enter a tutorial title and video link.');
  }
  const cleanThumb = normalizeOptionalMediaUrl(thumbnail, 'Thumbnail URL');
  if (cleanThumb.length > 740_000) {
    throw new Error('Thumbnail image is too large.');
  }
  const col = collection(firestore, 'tutorials');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const nowMs = Date.now();
  const core = { title: cleanTitle, link: cleanLink, thumbnail: cleanThumb };
  const coreOmitEmpty: Record<string, unknown> = {
    title: cleanTitle,
    link: cleanLink,
    ...(cleanThumb ? { thumbnail: cleanThumb } : {}),
  };

  const candidates: WriteCandidate[] = [
    ...(sibling
      ? [
          {
            op: 'set' as const,
            data: {
              ...copySiblingMeta(sibling, ref.id, nowMs),
              title: cleanTitle,
              link: cleanLink,
              ...('thumbnail' in sibling || cleanThumb ? { thumbnail: cleanThumb } : {}),
            },
          },
        ]
      : []),
    { op: 'set', data: { ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: { ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } },
    { op: 'set', data: core },
    { op: 'set', data: { ...coreOmitEmpty, createdAt: serverTimestamp() } },
    { op: 'set', data: coreOmitEmpty },
    { op: 'set', data: { id: ref.id, ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: { id: ref.id, ...core } },
    { op: 'set', data: { ...core, createdAt: nowMs } },
  ];

  await runWriteCandidates(ref, candidates, 'publishing a tutorial', {
    hasEmbeddedImage: cleanThumb.startsWith('data:image/'),
  });
}

export async function adminDeleteTutorial(tutorialId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a tutorial', () =>
    deleteDoc(doc(firestore, 'tutorials', tutorialId))
  );
}

export async function adminAddUnpinCodes(rawLines: string): Promise<number> {
  const firestore = requireDb();
  const codes = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (codes.length === 0) return 0;
  const col = collection(firestore, 'unpin_codes');
  const CHUNK_SIZE = 450;
  for (let i = 0; i < codes.length; i += CHUNK_SIZE) {
    const slice = codes.slice(i, i + CHUNK_SIZE);
    await runAdminAction('adding UniPin codes', async () => {
      const batch = writeBatch(firestore);
      for (const code of slice) {
        batch.set(doc(col), { code, addedAt: serverTimestamp() });
      }
      await batch.commit();
    });
  }
  return codes.length;
}

export async function adminDeleteUnpinCode(id: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a UniPin code', () =>
    deleteDoc(doc(firestore, 'unpin_codes', id))
  );
}

export async function adminSaveGameIdListing(
  data: Omit<GameIdListing, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const firestore = requireDb();
  const cleanTitle = data.title.trim();
  const cleanGameName = data.gameName.trim();
  if (!cleanTitle || !cleanGameName) {
    throw new Error('Please enter a listing title and game name.');
  }
  const parsedPrice = Number(data.price);
  if (!Number.isFinite(parsedPrice) || parsedPrice < 1) {
    throw new Error('Listing price must be at least NPR 1.');
  }
  const cleanImages = data.imageUrls
    .map((u) => normalizeOptionalMediaUrl(u, 'Photo URL'))
    .filter(Boolean);
  const totalImageChars = cleanImages.reduce((sum, u) => sum + u.length, 0);
  if (totalImageChars > 740_000) {
    throw new Error(
      'Combined embedded photos exceed Firestore size limit. Remove a photo or use Google Drive links.'
    );
  }
  const hasEmbeddedImage = cleanImages.some((u) => u.startsWith('data:image/'));
  const core: Record<string, unknown> = {
    title: cleanTitle,
    gameName: cleanGameName,
    price: Math.round(parsedPrice),
    rank: data.rank.trim(),
    level: data.level.trim(),
    description: data.description.trim(),
    specifications: data.specifications.trim(),
    imageUrls: cleanImages,
    videoUrls: data.videoUrls.map((v) => v.trim()).filter(Boolean),
    status: data.status,
  };
  const nowMs = Date.now();

  if (data.id) {
    const ref = doc(firestore, 'game_ids', data.id);
    const existing = await readDocSafe(ref);
    const changed = pickChanged(core, existing);
    const matchedUpdatedAt =
      existing && 'updatedAt' in existing
        ? timestampForExisting(existing.updatedAt, nowMs)
        : undefined;
    const candidates: WriteCandidate[] = [
      ...(Object.keys(changed).length > 0 && matchedUpdatedAt !== undefined
        ? [{ op: 'update' as const, data: { ...changed, updatedAt: matchedUpdatedAt } }]
        : []),
      ...(Object.keys(changed).length > 0 ? [{ op: 'update' as const, data: changed }] : []),
      { op: 'update', data: { ...core, updatedAt: serverTimestamp() } },
      { op: 'update', data: core },
      { op: 'update', data: { id: data.id, ...core, updatedAt: serverTimestamp() } },
      { op: 'update', data: { ...core, updatedAt: nowMs } },
    ];
    await runWriteCandidates(ref, candidates, 'updating this ID listing', { hasEmbeddedImage });
    return data.id;
  }

  const col = collection(firestore, 'game_ids');
  const ref = doc(col);
  const sibling = await readFirstSiblingSafe(col);
  const candidates: WriteCandidate[] = [
    ...(sibling
      ? [{ op: 'set' as const, data: { ...copySiblingMeta(sibling, ref.id, nowMs), ...core } }]
      : []),
    { op: 'set', data: { ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } },
    { op: 'set', data: { ...core, createdAt: serverTimestamp() } },
    { op: 'set', data: core },
    {
      op: 'set',
      data: { id: ref.id, ...core, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    },
    { op: 'set', data: { id: ref.id, ...core } },
    { op: 'set', data: { ...core, createdAt: nowMs, updatedAt: nowMs } },
  ];
  await runWriteCandidates(ref, candidates, 'publishing this ID listing', { hasEmbeddedImage });
  return ref.id;
}

export async function adminDeleteGameIdListing(id: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting this ID listing', () => deleteDoc(doc(firestore, 'game_ids', id)));
}

export async function adminUpdateInquiryStatus(
  inquiryId: string,
  status: IdInquiryDoc['status']
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'id_inquiries', inquiryId);
  const nowMs = Date.now();
  await runWriteCandidates(
    ref,
    [
      { op: 'update', data: { status, updatedAt: serverTimestamp() } },
      { op: 'update', data: { status } },
      { op: 'update', data: { status, updatedAt: nowMs } },
    ],
    'updating inquiry status'
  );
}

export async function adminUpdateOrderStatus(
  orderId: string,
  newStatus: OrderStatus
): Promise<void> {
  const firestore = requireDb();
  await runTransaction(firestore, async (tx) => {
    const orderRef = doc(firestore, 'orders', orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Order not found.');
    const order = orderSnap.data();

    const shouldRefund =
      newStatus === 'cancel' &&
      !order.refunded &&
      (order.paymentMethod === 'Wallet' || order.paymentStatus === 'verified');

    let userSnap: Awaited<ReturnType<typeof tx.get>> | null = null;
    const userRef = doc(firestore, 'users', String(order.userId));
    if (shouldRefund) {
      userSnap = await tx.get(userRef);
    }

    tx.update(orderRef, {
      status: newStatus,
      ...(shouldRefund ? { refunded: true } : {}),
      updatedAt: serverTimestamp(),
    });

    if (shouldRefund && userSnap && userSnap.exists()) {
      const currentBal = Number((userSnap.data() as { balance?: number }).balance ?? 0);
      tx.update(userRef, {
        balance: currentBal + Number(order.price || 0),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function adminDeleteOrder(orderId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting this order', () => deleteDoc(doc(firestore, 'orders', orderId)));
}

export async function adminApprovePayment(params: {
  depositId?: string | null;
  screenshotId?: string | null;
  adminNote?: string;
}): Promise<void> {
  const firestore = requireDb();
  let resolvedDepositId = params.depositId || null;
  let resolvedScreenshotId = params.screenshotId || null;

  let linkedOrderId: string | null = null;
  let fetchedProofData: Record<string, unknown> | null = null;
  let fetchedDepositData: Record<string, unknown> | null = null;

  if (resolvedScreenshotId) {
    const pSnap = await getDoc(doc(firestore, 'payment_screenshots', resolvedScreenshotId));
    if (pSnap.exists()) {
      fetchedProofData = pSnap.data();
      if (!resolvedDepositId && fetchedProofData.depositId) {
        resolvedDepositId = String(fetchedProofData.depositId);
      }
      if (fetchedProofData.orderId) {
        linkedOrderId = String(fetchedProofData.orderId);
      }
    }
  }
  if (resolvedDepositId) {
    const dSnap = await getDoc(doc(firestore, 'deposits', resolvedDepositId));
    if (dSnap.exists()) {
      fetchedDepositData = dSnap.data();
      if (!resolvedScreenshotId && fetchedDepositData.screenshotId) {
        resolvedScreenshotId = String(fetchedDepositData.screenshotId);
      }
      if (!linkedOrderId && fetchedDepositData.orderId) {
        linkedOrderId = String(fetchedDepositData.orderId);
      }
    }
  }

  let candidateStockIds: string[] = [];
  let candidateUnpinIds: string[] = [];
  let orderGameId = '';
  let orderProductId = '';
  let orderType: ServiceType = 'uid';

  if (linkedOrderId) {
    const oSnap = await getDoc(doc(firestore, 'orders', linkedOrderId));
    if (oSnap.exists()) {
      const oData = oSnap.data();
      orderType = (oData.type as ServiceType) || 'uid';
      orderGameId = String(oData.gameId || '');
      orderProductId = String(oData.productId || '');

      if (orderType === 'code' && orderGameId && orderProductId) {
        const sSnap = await getDocs(
          query(
            collection(firestore, 'services', orderGameId, 'products', orderProductId, 'stock'),
            where('status', '==', 'available'),
            limit(5)
          )
        );
        candidateStockIds = sSnap.docs.map((d) => d.id);
      } else if (orderType === 'auto-topup') {
        const uSnap = await getDocs(query(collection(firestore, 'unpin_codes'), limit(5)));
        candidateUnpinIds = uSnap.docs.map((d) => d.id);
      }
    }
  }

  await runTransaction(firestore, async (tx) => {
    const depositRef = resolvedDepositId ? doc(firestore, 'deposits', resolvedDepositId) : null;
    const proofRef = resolvedScreenshotId
      ? doc(firestore, 'payment_screenshots', resolvedScreenshotId)
      : null;
    const orderRef = linkedOrderId ? doc(firestore, 'orders', linkedOrderId) : null;

    const depositSnap = depositRef ? await tx.get(depositRef) : null;
    const proofSnap = proofRef ? await tx.get(proofRef) : null;
    const orderSnap = orderRef ? await tx.get(orderRef) : null;

    if (depositSnap?.exists() && depositSnap.data().status === 'approved') {
      throw new Error('This deposit has already been approved.');
    }
    if (proofSnap?.exists() && proofSnap.data().status === 'approved') {
      throw new Error('This payment screenshot has already been verified.');
    }

    const amount = Number(
      depositSnap?.data()?.amount ?? proofSnap?.data()?.amount ?? orderSnap?.data()?.price ?? 0
    );
    if (!linkedOrderId && (!Number.isFinite(amount) || amount <= 0)) {
      throw new Error('Invalid deposit amount.');
    }
    const targetUserId = String(
      depositSnap?.data()?.userId ?? proofSnap?.data()?.userId ?? orderSnap?.data()?.userId ?? ''
    );

    const userRef = !linkedOrderId && targetUserId ? doc(firestore, 'users', targetUserId) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;

    const productRef =
      linkedOrderId && orderType === 'code' && orderGameId && orderProductId
        ? doc(firestore, 'services', orderGameId, 'products', orderProductId)
        : null;
    const productSnap = productRef ? await tx.get(productRef) : null;

    let claimedStockRef: ReturnType<typeof doc> | null = null;
    let claimedRedeemCode: string | null = null;
    if (linkedOrderId && orderType === 'code' && orderGameId && orderProductId) {
      for (const sid of candidateStockIds) {
        const sRef = doc(firestore, 'services', orderGameId, 'products', orderProductId, 'stock', sid);
        const sSnap = await tx.get(sRef);
        if (sSnap.exists() && sSnap.data().status === 'available') {
          claimedStockRef = sRef;
          claimedRedeemCode = String(sSnap.data().code || '');
          break;
        }
      }
    }

    let claimedUnpinRef: ReturnType<typeof doc> | null = null;
    let claimedUnpinCode: string | null = null;
    if (linkedOrderId && orderType === 'auto-topup') {
      for (const uid of candidateUnpinIds) {
        const uRef = doc(firestore, 'unpin_codes', uid);
        const uSnap = await tx.get(uRef);
        if (uSnap.exists()) {
          claimedUnpinRef = uRef;
          claimedUnpinCode = String(uSnap.data().code || '');
          break;
        }
      }
    }

    // All writes
    if (depositRef && depositSnap?.exists()) {
      tx.update(depositRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
    }

    if (proofRef && proofSnap?.exists()) {
      tx.update(proofRef, {
        status: 'approved',
        ...(params.adminNote?.trim() ? { adminNote: params.adminNote.trim().slice(0, 300) } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    if (orderRef && orderSnap?.exists()) {
      if (claimedStockRef && claimedRedeemCode) {
        tx.delete(claimedStockRef);
        if (productRef && productSnap?.exists()) {
          const curr = Number(productSnap.data().stockCount ?? 1);
          tx.update(productRef, {
            stockCount: Math.max(0, curr - 1),
            updatedAt: serverTimestamp(),
          });
        }
        tx.update(orderRef, {
          paymentStatus: 'verified',
          status: 'success',
          redeemCode: claimedRedeemCode,
          updatedAt: serverTimestamp(),
        });
      } else if (claimedUnpinRef && claimedUnpinCode) {
        tx.delete(claimedUnpinRef);
        tx.update(orderRef, {
          paymentStatus: 'verified',
          status: 'processing',
          usedUniPinCode: claimedUnpinCode,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(orderRef, {
          paymentStatus: 'verified',
          status: 'processing',
          updatedAt: serverTimestamp(),
        });
      }
    } else if (userRef && userSnap?.exists()) {
      const currentBal = Number(userSnap.data().balance ?? 0);
      tx.update(userRef, {
        balance: currentBal + amount,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function adminRejectPayment(params: {
  depositId?: string | null;
  screenshotId?: string | null;
  adminNote?: string;
}): Promise<void> {
  const firestore = requireDb();
  let resolvedDepositId = params.depositId || null;
  let resolvedScreenshotId = params.screenshotId || null;

  if (!resolvedDepositId && resolvedScreenshotId) {
    const pSnap = await getDoc(doc(firestore, 'payment_screenshots', resolvedScreenshotId));
    if (pSnap.exists()) {
      resolvedDepositId = pSnap.data().depositId || null;
    }
  }
  if (!resolvedScreenshotId && resolvedDepositId) {
    const dSnap = await getDoc(doc(firestore, 'deposits', resolvedDepositId));
    if (dSnap.exists()) {
      resolvedScreenshotId = dSnap.data().screenshotId || null;
    }
  }

  await runTransaction(firestore, async (tx) => {
    const depositRef = resolvedDepositId ? doc(firestore, 'deposits', resolvedDepositId) : null;
    const proofRef = resolvedScreenshotId
      ? doc(firestore, 'payment_screenshots', resolvedScreenshotId)
      : null;

    const depositSnap = depositRef ? await tx.get(depositRef) : null;
    const proofSnap = proofRef ? await tx.get(proofRef) : null;

    if (
      (depositSnap?.exists() && depositSnap.data().status === 'approved') ||
      (proofSnap?.exists() && proofSnap.data().status === 'approved')
    ) {
      throw new Error('This payment has already been approved and cannot be rejected.');
    }
    if (
      (depositSnap?.exists() && depositSnap.data().status === 'rejected') ||
      (proofSnap?.exists() && proofSnap.data().status === 'rejected')
    ) {
      throw new Error('This payment has already been rejected.');
    }
    if (!depositSnap?.exists() && !proofSnap?.exists()) {
      throw new Error('Payment record not found.');
    }

    const linkedOrderId =
      depositSnap?.data()?.orderId ?? proofSnap?.data()?.orderId ?? null;
    const orderRef = linkedOrderId ? doc(firestore, 'orders', String(linkedOrderId)) : null;
    const orderSnap = orderRef ? await tx.get(orderRef) : null;

    if (depositRef && depositSnap?.exists()) {
      tx.update(depositRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }

    if (proofRef && proofSnap?.exists()) {
      tx.update(proofRef, {
        status: 'rejected',
        ...(params.adminNote?.trim() ? { adminNote: params.adminNote.trim().slice(0, 300) } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    if (orderRef && orderSnap?.exists()) {
      tx.update(orderRef, {
        status: 'cancel',
        paymentStatus: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function adminUpdateUserBalance(userId: string, newBalance: number): Promise<void> {
  const firestore = requireDb();
  const parsed = Number(newBalance);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error('Please enter a valid non-negative balance.');
  }
  const cleanBalance = Math.round(parsed);
  const ref = doc(firestore, 'users', userId);
  const nowMs = Date.now();
  await runWriteCandidates(
    ref,
    [
      { op: 'update', data: { balance: cleanBalance, updatedAt: serverTimestamp() } },
      { op: 'update', data: { balance: cleanBalance } },
      { op: 'update', data: { balance: cleanBalance, updatedAt: nowMs } },
    ],
    'updating user balance'
  );
}

export async function adminRecordMediaUpload(params: {
  fileName: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  driveFileId: string;
  driveFolderId: string;
  driveWebViewLink: string;
  targetSection: MediaSection;
  uploadedBy: string;
}): Promise<string> {
  const firestore = requireDb();
  const ref = await addDoc(collection(firestore, 'media_uploads'), {
    fileName: params.fileName,
    mediaType: params.mediaType,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    downloadUrl: params.downloadUrl,
    url: params.downloadUrl,
    storageProvider: 'google_drive',
    driveFileId: params.driveFileId,
    driveFolderId: params.driveFolderId,
    driveWebViewLink: params.driveWebViewLink,
    targetSection: params.targetSection,
    uploadedBy: params.uploadedBy,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function adminDeleteMediaRecord(mediaId: string): Promise<void> {
  const firestore = requireDb();
  await runAdminAction('deleting a media record', () =>
    deleteDoc(doc(firestore, 'media_uploads', mediaId))
  );
}

// ================================
// CUSTOMER ID SELL SUBMISSIONS & TWO-WAY CHAT
// ================================

export const ID_SELL_LISTING_MARKER = '__ID_SELL__';
export const CHAT_MSG_LISTING_PREFIX = '__CHAT_MSG__:';
export const ID_SELL_TRX_PREFIX = 'IDSELL_';

const META_OPEN = '[ID_SELL_META]';
const META_CLOSE = '[/ID_SELL_META]';
const REPLIES_OPEN = '[ADMIN_REPLIES]';
const REPLIES_CLOSE = '[/ADMIN_REPLIES]';

interface FallbackIdSellMeta {
  v: 1;
  askingPrice: number;
  lastPrice: number;
  rank: string;
  level: string;
  gmailBound: boolean;
  gmailBindNote: string;
  description: string;
  videoUrl: string;
  hasVideoClip: boolean;
  screenshotCount: number;
  adminNote: string | null;
  publishedListingId: string | null;
}

interface EmbeddedAdminReply {
  id: string;
  senderId: string;
  senderName: string;
  senderRole?: 'customer' | 'admin';
  text: string;
  createdAtMs: number;
}

function normalizeOptionalVideoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const valid = safeExternalUrl(withProto);
  if (!valid) {
    throw new Error('Please enter a valid video link (Google Drive, YouTube, or MP4 URL).');
  }
  return valid;
}

function encodeFallbackMessage(
  meta: FallbackIdSellMeta,
  replies: EmbeddedAdminReply[] = []
): string {
  const base = `${META_OPEN}${JSON.stringify(meta)}${META_CLOSE}`;
  if (replies.length === 0) return base;
  return `${base}\n${REPLIES_OPEN}${JSON.stringify(replies)}${REPLIES_CLOSE}`;
}

function extractBlock(raw: string, openTag: string, closeTag: string): string | null {
  const start = raw.indexOf(openTag);
  if (start === -1) return null;
  const end = raw.indexOf(closeTag, start + openTag.length);
  if (end === -1) return null;
  return raw.slice(start + openTag.length, end);
}

export function parseFallbackIdSellInquiry(
  id: string,
  data: Record<string, unknown>
): IdSellSubmission | null {
  if (data.listingId !== ID_SELL_LISTING_MARKER) return null;
  const rawMsg = String(data.message || '');
  const metaJson = extractBlock(rawMsg, META_OPEN, META_CLOSE);
  let meta: Partial<FallbackIdSellMeta> = {};
  if (metaJson) {
    try {
      meta = JSON.parse(metaJson) as Partial<FallbackIdSellMeta>;
    } catch {
      meta = {};
    }
  }
  const rawStatus = String(data.status || 'pending');
  const mappedStatus: IdSellSubmission['status'] =
    rawStatus === 'completed' || rawStatus === 'approved'
      ? 'approved'
      : rawStatus === 'rejected'
        ? 'rejected'
        : 'pending';

  return {
    id,
    userId: String(data.userId || ''),
    userName: String(data.userName || 'Customer'),
    userEmail: String(data.userEmail || ''),
    contactInfo: String(data.contactInfo || ''),
    gameName: String(data.gameName || 'Free Fire'),
    title: String(data.listingTitle || 'Free Fire Account'),
    rank: String(meta.rank || ''),
    level: String(meta.level || ''),
    askingPrice: Number(meta.askingPrice ?? data.price ?? 0),
    lastPrice: Number(meta.lastPrice ?? data.price ?? 0),
    gmailBound: Boolean(meta.gmailBound ?? true),
    gmailBindNote: String(meta.gmailBindNote || ''),
    description: String(meta.description || ''),
    videoUrl: String(meta.videoUrl || ''),
    hasVideoClip: Boolean(meta.hasVideoClip),
    screenshotCount: Number(meta.screenshotCount ?? 1),
    status: mappedStatus,
    adminNote: meta.adminNote ?? null,
    publishedListingId: meta.publishedListingId ?? null,
    storageMode: 'inquiry_fallback',
    createdAt: (data.createdAt as IdSellSubmission['createdAt']) ?? null,
    updatedAt: (data.updatedAt as IdSellSubmission['updatedAt']) ?? null,
  };
}

export function parseFallbackEmbeddedReplies(
  parentId: string,
  rawMessage: string
): ChatMessageDoc[] {
  const repliesJson = extractBlock(rawMessage, REPLIES_OPEN, REPLIES_CLOSE);
  if (!repliesJson) return [];
  try {
    const parsed = JSON.parse(repliesJson) as EmbeddedAdminReply[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r) => ({
      id: r.id || `rep_${r.createdAtMs}`,
      senderId: r.senderId || 'admin',
      senderName: r.senderName || 'Admin',
      senderRole: r.senderRole === 'customer' ? ('customer' as const) : ('admin' as const),
      text: String(r.text || ''),
      createdAt: {
        toMillis: () => Number(r.createdAtMs || Date.now()),
        toDate: () => new Date(Number(r.createdAtMs || Date.now())),
      } as unknown as ChatMessageDoc['createdAt'],
    }));
  } catch {
    return [];
  }
}

export async function submitCustomerIdSellRequest(params: {
  userId: string;
  userName: string;
  userEmail: string;
  contactInfo: string;
  gameName: string;
  title: string;
  rank: string;
  level: string;
  askingPrice: number;
  lastPrice: number;
  gmailBound: boolean;
  gmailBindNote: string;
  description: string;
  videoUrl: string;
  gmailBindScreenshot: CompressedScreenshot;
  idScreenshots: CompressedScreenshot[];
  videoClip?: { bytes: import('firebase/firestore').Bytes; sizeBytes: number; mimeType: string } | null;
}): Promise<{ id: string; storageMode: 'primary' | 'inquiry_fallback' }> {
  const firestore = requireDb();

  if (!params.title.trim()) {
    throw new Error('Please enter a title for your Free Fire ID.');
  }
  if (!params.contactInfo.trim()) {
    throw new Error('Please enter your phone / WhatsApp / Telegram contact.');
  }
  const asking = Math.round(Number(params.askingPrice));
  const last = Math.round(Number(params.lastPrice));
  if (!Number.isFinite(asking) || asking < 50) {
    throw new Error('Preferred asking price must be at least NPR 50.');
  }
  if (!Number.isFinite(last) || last < 50 || last > asking) {
    throw new Error(
      'Last acceptable price must be at least NPR 50 and not higher than your preferred rate.'
    );
  }
  if (!params.gmailBound) {
    throw new Error('ID requirement: Free Fire ID must be Gmail bound.');
  }
  if (!params.gmailBindScreenshot) {
    throw new Error('Please upload the Gmail bind verification screenshot.');
  }
  if (!params.idScreenshots || params.idScreenshots.length === 0) {
    throw new Error('Please upload at least 1 Free Fire ID screenshot.');
  }

  const cleanVideoUrl = normalizeOptionalVideoUrl(params.videoUrl);
  const cleanGameName = params.gameName.trim() || 'Free Fire';
  const cleanTitle = params.title.trim();
  const cleanContact = params.contactInfo.trim();
  const cleanRank = params.rank.trim();
  const cleanLevel = params.level.trim();
  const cleanGmailNote = params.gmailBindNote.trim();
  const cleanDescription = params.description.trim();
  const shotsToUpload = params.idScreenshots.slice(0, 5);

  const safeEmail = params.userEmail?.trim() || maskFallbackEmail(params.userId);

  // Attempt 1: Dedicated id_sell_requests + media subcollection
  try {
    const reqRef = doc(collection(firestore, 'id_sell_requests'));
    const mediaCol = collection(firestore, 'id_sell_requests', reqRef.id, 'media');
    const batch = writeBatch(firestore);

    batch.set(reqRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: safeEmail,
      contactInfo: cleanContact,
      gameName: cleanGameName,
      title: cleanTitle,
      rank: cleanRank,
      level: cleanLevel,
      askingPrice: asking,
      lastPrice: last,
      gmailBound: true,
      gmailBindNote: cleanGmailNote,
      description: cleanDescription,
      videoUrl: cleanVideoUrl,
      hasVideoClip: Boolean(params.videoClip),
      screenshotCount: shotsToUpload.length + 1,
      status: 'pending',
      adminNote: null,
      publishedListingId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(mediaCol), {
      kind: 'gmail_bind',
      mimeType: params.gmailBindScreenshot.mimeType,
      sizeBytes: params.gmailBindScreenshot.sizeBytes,
      mediaBlob: params.gmailBindScreenshot.bytes,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Upload remaining ID screenshots & optional video clip sequentially for 4G reliability
    for (const shot of shotsToUpload) {
      await addDoc(mediaCol, {
        kind: 'id_screenshot',
        mimeType: shot.mimeType,
        sizeBytes: shot.sizeBytes,
        mediaBlob: shot.bytes,
        createdAt: serverTimestamp(),
      });
    }

    if (params.videoClip) {
      await addDoc(mediaCol, {
        kind: 'id_video',
        mimeType: params.videoClip.mimeType,
        sizeBytes: params.videoClip.sizeBytes,
        mediaBlob: params.videoClip.bytes,
        createdAt: serverTimestamp(),
      });
    }

    return { id: reqRef.id, storageMode: 'primary' };
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      throw err;
    }
  }

  // Attempt 2: Compatibility bridge using existing Android collections (id_inquiries + payment_screenshots)
  const inquiryRef = doc(collection(firestore, 'id_inquiries'));
  const mediaPayloads: Array<{
    kind: 'gmail_bind' | 'id_screenshot' | 'id_video';
    mimeType: string;
    sizeBytes: number;
    bytes: import('firebase/firestore').Bytes;
  }> = [
    {
      kind: 'gmail_bind',
      mimeType: params.gmailBindScreenshot.mimeType,
      sizeBytes: params.gmailBindScreenshot.sizeBytes,
      bytes: params.gmailBindScreenshot.bytes,
    },
    ...shotsToUpload.map((s) => ({
      kind: 'id_screenshot' as const,
      mimeType: s.mimeType,
      sizeBytes: s.sizeBytes,
      bytes: s.bytes,
    })),
    ...(params.videoClip
      ? [
          {
            kind: 'id_video' as const,
            mimeType: params.videoClip.mimeType,
            sizeBytes: params.videoClip.sizeBytes,
            bytes: params.videoClip.bytes,
          },
        ]
      : []),
  ];

  // Upload attachments first so an interrupted upload doesn't leave an orphan submission doc
  for (let i = 0; i < mediaPayloads.length; i++) {
    const item = mediaPayloads[i];
    try {
      await addDoc(collection(firestore, 'payment_screenshots'), {
        userId: params.userId,
        userName: params.userName || 'Customer',
        userEmail: safeEmail,
        orderId: inquiryRef.id,
        depositId: inquiryRef.id,
        gameName: cleanGameName,
        productName: item.kind,
        playerId: cleanTitle,
        amount: asking,
        method: 'eSewa QR',
        trxId: `${ID_SELL_TRX_PREFIX}${inquiryRef.id.slice(0, 10)}_${i}`,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        screenshotBlob: item.bytes,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (item.kind === 'id_video' && isPermissionDeniedError(err)) {
        throw new Error(
          'Direct video clip upload is not permitted right now. Please remove the clip and paste a Google Drive or YouTube video link instead.'
        );
      }
      throw err;
    }
  }

  const fallbackMeta: FallbackIdSellMeta = {
    v: 1,
    askingPrice: asking,
    lastPrice: last,
    rank: cleanRank,
    level: cleanLevel,
    gmailBound: true,
    gmailBindNote: cleanGmailNote,
    description: cleanDescription,
    videoUrl: cleanVideoUrl,
    hasVideoClip: Boolean(params.videoClip),
    screenshotCount: shotsToUpload.length + 1,
    adminNote: null,
    publishedListingId: null,
  };

  await setDoc(inquiryRef, {
    listingId: ID_SELL_LISTING_MARKER,
    listingTitle: cleanTitle,
    gameName: cleanGameName,
    price: asking,
    userId: params.userId,
    userName: params.userName || 'Customer',
    userEmail: safeEmail,
    contactInfo: cleanContact,
    requestType: 'inquiry',
    message: encodeFallbackMessage(fallbackMeta),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { id: inquiryRef.id, storageMode: 'inquiry_fallback' };
}

export async function adminReviewIdSellRequest(params: {
  requestId: string;
  storageMode?: 'primary' | 'inquiry_fallback';
  decision: 'approved' | 'rejected';
  adminNote: string;
  publishToMarket?: boolean;
  listedPrice?: number;
  showcaseImageDataUrls?: string[];
}): Promise<string | null> {
  const firestore = requireDb();

  let sub: Record<string, unknown> | null = null;
  let parsedFallback: IdSellSubmission | null = null;
  let isFallback = params.storageMode === 'inquiry_fallback';

  if (!isFallback) {
    const primarySnap = await getDoc(doc(firestore, 'id_sell_requests', params.requestId)).catch(
      () => null
    );
    if (primarySnap?.exists()) {
      sub = primarySnap.data();
    } else {
      isFallback = true;
    }
  }

  if (isFallback) {
    const fallbackSnap = await getDoc(doc(firestore, 'id_inquiries', params.requestId));
    if (!fallbackSnap.exists()) {
      throw new Error('ID sell submission not found.');
    }
    sub = fallbackSnap.data();
    parsedFallback = parseFallbackIdSellInquiry(fallbackSnap.id, sub);
  }

  if (!sub) {
    throw new Error('ID sell submission not found.');
  }

  const cleanTitle = parsedFallback ? parsedFallback.title : String(sub.title || 'Free Fire Account');
  const cleanGameName = parsedFallback ? parsedFallback.gameName : String(sub.gameName || 'Free Fire');
  const askingPrice = parsedFallback ? parsedFallback.askingPrice : Number(sub.askingPrice || 0);
  const rank = parsedFallback ? parsedFallback.rank : String(sub.rank || '');
  const level = parsedFallback ? parsedFallback.level : String(sub.level || '');
  const description = parsedFallback ? parsedFallback.description : String(sub.description || '');
  const gmailBindNote = parsedFallback ? parsedFallback.gmailBindNote : String(sub.gmailBindNote || '');
  const videoUrl = parsedFallback ? parsedFallback.videoUrl : String(sub.videoUrl || '');

  let publishedListingId: string | null = parsedFallback
    ? parsedFallback.publishedListingId || null
    : (sub.publishedListingId as string | null) || null;

  if (params.decision === 'approved' && params.publishToMarket && !publishedListingId) {
    const cleanPrice = Math.max(50, Math.round(Number(params.listedPrice || askingPrice || 0)));
    const safeImages: string[] = [];
    let runningChars = 0;
    for (const url of params.showcaseImageDataUrls || []) {
      if (runningChars + url.length > 740_000) break;
      safeImages.push(url);
      runningChars += url.length;
    }

    publishedListingId = await adminSaveGameIdListing({
      title: cleanTitle,
      gameName: cleanGameName,
      price: cleanPrice,
      rank,
      level,
      description,
      specifications: `Gmail Bind Verified${gmailBindNote ? ` · ${gmailBindNote}` : ''}`,
      imageUrls: safeImages,
      videoUrls: videoUrl ? [videoUrl] : [],
      status: 'available',
    });
  }

  const cleanAdminNote = params.adminNote.trim().slice(0, 400) || null;

  if (isFallback && parsedFallback) {
    const inquiryRef = doc(firestore, 'id_inquiries', params.requestId);
    const snapshotFallback = parsedFallback;
    await runTransaction(firestore, async (tx) => {
      const latestSnap = await tx.get(inquiryRef);
      if (!latestSnap.exists()) {
        throw new Error('ID sell submission not found.');
      }
      const rawMsg = String(latestSnap.data().message || '');
      const latestParsed = parseFallbackIdSellInquiry(latestSnap.id, latestSnap.data()) || snapshotFallback;
      const existingRepliesJson = extractBlock(rawMsg, REPLIES_OPEN, REPLIES_CLOSE);
      let replies: EmbeddedAdminReply[] = [];
      if (existingRepliesJson) {
        try {
          const arr = JSON.parse(existingRepliesJson);
          if (Array.isArray(arr)) replies = arr as EmbeddedAdminReply[];
        } catch {
          replies = [];
        }
      }
      const updatedMeta: FallbackIdSellMeta = {
        v: 1,
        askingPrice: latestParsed.askingPrice,
        lastPrice: latestParsed.lastPrice,
        rank: latestParsed.rank,
        level: latestParsed.level,
        gmailBound: latestParsed.gmailBound,
        gmailBindNote: latestParsed.gmailBindNote,
        description: latestParsed.description,
        videoUrl: latestParsed.videoUrl,
        hasVideoClip: latestParsed.hasVideoClip,
        screenshotCount: latestParsed.screenshotCount,
        adminNote: cleanAdminNote,
        publishedListingId: latestParsed.publishedListingId || publishedListingId,
      };

      tx.update(inquiryRef, {
        status: params.decision === 'approved' ? 'completed' : 'rejected',
        message: encodeFallbackMessage(updatedMeta, replies),
        updatedAt: serverTimestamp(),
      });
    });
  } else {
    await updateDoc(doc(firestore, 'id_sell_requests', params.requestId), {
      status: params.decision,
      adminNote: cleanAdminNote,
      ...(publishedListingId ? { publishedListingId } : {}),
      updatedAt: serverTimestamp(),
    });
  }

  return publishedListingId;
}

export async function sendThreadMessage(params: {
  parentCollection: 'id_sell_requests' | 'id_inquiries';
  parentId: string;
  threadOwnerUid?: string;
  senderId: string;
  senderName: string;
  senderEmail?: string;
  senderRole: 'customer' | 'admin';
  text: string;
}): Promise<void> {
  const firestore = requireDb();
  const cleanText = params.text.trim();
  if (!cleanText) return;
  const senderLabel =
    params.senderName.trim() || (params.senderRole === 'admin' ? 'Admin' : 'Customer');
  const resolvedEmail =
    params.senderEmail?.trim() ||
    auth?.currentUser?.email?.trim() ||
    maskFallbackEmail(params.senderId);

  // Attempt 1: Native subcollection messages
  try {
    await addDoc(
      collection(firestore, params.parentCollection, params.parentId, 'messages'),
      {
        senderId: params.senderId,
        senderName: senderLabel,
        senderRole: params.senderRole,
        text: cleanText.slice(0, 1000),
        createdAt: serverTimestamp(),
      }
    );
    return;
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      throw err;
    }
  }

  // Attempt 2: Compatibility fallback via id_inquiries message doc
  try {
    await addDoc(collection(firestore, 'id_inquiries'), {
      listingId: `${CHAT_MSG_LISTING_PREFIX}${params.parentId}`,
      listingTitle: `${params.senderRole}:${senderLabel}`,
      gameName: params.parentCollection,
      price: 100,
      userId: params.threadOwnerUid || params.senderId,
      userName: senderLabel,
      userEmail: resolvedEmail,
      contactInfo: params.senderId,
      requestType: 'inquiry',
      message: cleanText.slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      throw err;
    }
  }

  // Attempt 3: Embed reply directly into parent id_inquiries doc atomically if permitted
  const parentRef = doc(firestore, 'id_inquiries', params.parentId);
  await runTransaction(firestore, async (tx) => {
    const parentSnap = await tx.get(parentRef);
    if (!parentSnap.exists()) {
      throw new Error('Chat thread document not found.');
    }
    const rawMsg = String(parentSnap.data().message || '');
    const parsedSub = parseFallbackIdSellInquiry(parentSnap.id, parentSnap.data());
    const existingRepliesJson = extractBlock(rawMsg, REPLIES_OPEN, REPLIES_CLOSE);
    let replies: EmbeddedAdminReply[] = [];
    if (existingRepliesJson) {
      try {
        const arr = JSON.parse(existingRepliesJson);
        if (Array.isArray(arr)) replies = arr as EmbeddedAdminReply[];
      } catch {
        replies = [];
      }
    }
    replies.push({
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: params.senderId,
      senderName: senderLabel,
      senderRole: params.senderRole,
      text: cleanText.slice(0, 1000),
      createdAtMs: Date.now(),
    });

    if (parsedSub) {
      const metaJson = extractBlock(rawMsg, META_OPEN, META_CLOSE);
      let meta: FallbackIdSellMeta = {
        v: 1,
        askingPrice: parsedSub.askingPrice,
        lastPrice: parsedSub.lastPrice,
        rank: parsedSub.rank,
        level: parsedSub.level,
        gmailBound: parsedSub.gmailBound,
        gmailBindNote: parsedSub.gmailBindNote,
        description: parsedSub.description,
        videoUrl: parsedSub.videoUrl,
        hasVideoClip: parsedSub.hasVideoClip,
        screenshotCount: parsedSub.screenshotCount,
        adminNote: parsedSub.adminNote ?? null,
        publishedListingId: parsedSub.publishedListingId ?? null,
      };
      if (metaJson) {
        try {
          const parsedMeta = JSON.parse(metaJson) as Partial<FallbackIdSellMeta>;
          if (parsedMeta && typeof parsedMeta === 'object') {
            meta = { ...meta, ...parsedMeta, v: 1 };
          }
        } catch {
          // Keep reconstructed metadata from parsedSub
        }
      }
      tx.update(parentRef, {
        message: encodeFallbackMessage(meta, replies),
        updatedAt: serverTimestamp(),
      });
    } else {
      const cleanOriginal = rawMsg
        .replace(/\n?\[ADMIN_REPLIES\][\s\S]*?\[\/ADMIN_REPLIES\]/g, '')
        .trim();
      tx.update(parentRef, {
        message: `${cleanOriginal}\n${REPLIES_OPEN}${JSON.stringify(replies)}${REPLIES_CLOSE}`.trim(),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

