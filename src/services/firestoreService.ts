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
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type {
  AdminPaymentNumbers,
  DepositMethod,
  GameIdListing,
  GeneralSettings,
  IdInquiryDoc,
  MediaSection,
  OrderStatus,
  ProductDoc,
  ServiceDoc,
  ServiceType,
  VideoSettings,
} from '../types';
import { maskFallbackEmail, sanitizeTrxDocId, sanitizeTrxId } from '../utils/format';
import type { CompressedScreenshot } from '../utils/imageCompress';

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore is not initialized. Check your VITE_FIREBASE_* config.');
  }
  return db;
}

export async function ensureUserProfile(user: User, preferredName?: string): Promise<void> {
  const firestore = requireDb();
  const userRef = doc(firestore, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) return;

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
    const productName = String(productSnap.data().name ?? params.product.name);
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
      userEmail: params.userEmail,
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
      userEmail: params.userEmail,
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

    const proofRef = doc(collection(firestore, 'payment_screenshots'));

    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: params.userEmail,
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
      userEmail: params.userEmail,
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

    const proofRef = doc(collection(firestore, 'payment_screenshots'));

    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: params.userEmail,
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
      userEmail: params.userEmail,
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

    const proofRef = doc(collection(firestore, 'payment_screenshots'));
    tx.set(proofRef, {
      userId: params.userId,
      userName: params.userName || 'Customer',
      userEmail: params.userEmail,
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
    userName: params.userName,
    userEmail: params.userEmail,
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
// ADMIN OPERATIONS
// ================================

export async function runLiveSyncCheck(): Promise<{ latencyMs: number; nonce: string }> {
  const firestore = requireDb();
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
}

export async function adminSaveGeneralSettings(data: Partial<GeneralSettings>): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'settings', 'general'),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function adminSaveVideoSettings(data: Partial<VideoSettings>): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'settings', 'videos'),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function adminSavePaymentNumbers(data: Partial<AdminPaymentNumbers>): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'admin', 'payment'),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function adminAddCategory(name: string, slot: number): Promise<void> {
  const firestore = requireDb();
  await addDoc(collection(firestore, 'categories'), {
    name: name.trim(),
    slot: Number(slot) || 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function adminDeleteCategory(categoryId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'categories', categoryId));
}

export async function adminSaveService(
  data: {
    id?: string;
    name: string;
    image: string;
    categoryId: string;
    type: ServiceType;
    rules: string;
  }
): Promise<string> {
  const firestore = requireDb();
  if (data.id) {
    await updateDoc(doc(firestore, 'services', data.id), {
      name: data.name.trim(),
      image: data.image.trim(),
      categoryId: data.categoryId,
      type: data.type,
      rules: data.rules,
      updatedAt: serverTimestamp(),
    });
    return data.id;
  }
  const ref = await addDoc(collection(firestore, 'services'), {
    name: data.name.trim(),
    image: data.image.trim(),
    categoryId: data.categoryId,
    type: data.type,
    rules: data.rules,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function adminDeleteService(serviceId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'services', serviceId));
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
  const payload = {
    name: data.name.trim(),
    price: Math.round(Number(data.price)),
    ...(data.stockCount !== undefined ? { stockCount: Math.round(Number(data.stockCount)) } : {}),
    ...(data.trackStock !== undefined ? { trackStock: Boolean(data.trackStock) } : {}),
    updatedAt: serverTimestamp(),
  };
  if (data.id) {
    await updateDoc(doc(firestore, 'services', serviceId, 'products', data.id), payload);
    return data.id;
  }
  const ref = await addDoc(collection(firestore, 'services', serviceId, 'products'), {
    ...payload,
    stockCount: data.stockCount ?? 0,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function adminDeleteProduct(serviceId: string, productId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'services', serviceId, 'products', productId));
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

  const batch = writeBatch(firestore);
  const stockCol = collection(firestore, 'services', serviceId, 'products', productId, 'stock');
  for (const code of codes) {
    const ref = doc(stockCol);
    batch.set(ref, {
      code,
      status: 'available',
      addedAt: serverTimestamp(),
    });
  }
  await batch.commit();

  // Sync stockCount on product doc
  const allSnap = await getDocs(query(stockCol, where('status', '==', 'available')));
  await updateDoc(doc(firestore, 'services', serviceId, 'products', productId), {
    stockCount: allSnap.size,
    trackStock: true,
    updatedAt: serverTimestamp(),
  });
  return codes.length;
}

export async function adminDeleteStockCode(
  serviceId: string,
  productId: string,
  stockId: string
): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'services', serviceId, 'products', productId, 'stock', stockId));
  const stockCol = collection(firestore, 'services', serviceId, 'products', productId, 'stock');
  const allSnap = await getDocs(query(stockCol, where('status', '==', 'available')));
  await updateDoc(doc(firestore, 'services', serviceId, 'products', productId), {
    stockCount: allSnap.size,
    updatedAt: serverTimestamp(),
  });
}

export async function adminAddBanner(title: string, image: string): Promise<void> {
  const firestore = requireDb();
  await addDoc(collection(firestore, 'banners'), {
    title: title.trim(),
    image: image.trim(),
    createdAt: serverTimestamp(),
  });
}

export async function adminDeleteBanner(bannerId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'banners', bannerId));
}

export async function adminAddTutorial(
  title: string,
  link: string,
  thumbnail: string
): Promise<void> {
  const firestore = requireDb();
  await addDoc(collection(firestore, 'tutorials'), {
    title: title.trim(),
    link: link.trim(),
    thumbnail: thumbnail.trim(),
    createdAt: serverTimestamp(),
  });
}

export async function adminDeleteTutorial(tutorialId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'tutorials', tutorialId));
}

export async function adminAddUnpinCodes(rawLines: string): Promise<number> {
  const firestore = requireDb();
  const codes = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (codes.length === 0) return 0;
  const batch = writeBatch(firestore);
  const col = collection(firestore, 'unpin_codes');
  for (const code of codes) {
    batch.set(doc(col), { code, addedAt: serverTimestamp() });
  }
  await batch.commit();
  return codes.length;
}

export async function adminDeleteUnpinCode(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'unpin_codes', id));
}

export async function adminSaveGameIdListing(
  data: Omit<GameIdListing, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<void> {
  const firestore = requireDb();
  const payload = {
    title: data.title.trim(),
    gameName: data.gameName.trim(),
    price: Math.round(Number(data.price)),
    rank: data.rank.trim(),
    level: data.level.trim(),
    description: data.description.trim(),
    specifications: data.specifications.trim(),
    imageUrls: data.imageUrls.filter(Boolean),
    videoUrls: data.videoUrls.filter(Boolean),
    status: data.status,
    updatedAt: serverTimestamp(),
  };
  if (data.id) {
    await updateDoc(doc(firestore, 'game_ids', data.id), payload);
  } else {
    await addDoc(collection(firestore, 'game_ids'), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
}

export async function adminDeleteGameIdListing(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'game_ids', id));
}

export async function adminUpdateInquiryStatus(
  inquiryId: string,
  status: IdInquiryDoc['status']
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'id_inquiries', inquiryId), {
    status,
    updatedAt: serverTimestamp(),
  });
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
  await deleteDoc(doc(firestore, 'orders', orderId));
}

export async function adminApprovePayment(params: {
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

  let linkedOrderId: string | null = null;
  if (resolvedDepositId) {
    const dSnap = await getDoc(doc(firestore, 'deposits', resolvedDepositId));
    if (dSnap.exists()) {
      linkedOrderId = dSnap.data().orderId || null;
    }
  }
  if (!linkedOrderId && resolvedScreenshotId) {
    const pSnap = await getDoc(doc(firestore, 'payment_screenshots', resolvedScreenshotId));
    if (pSnap.exists()) {
      linkedOrderId = pSnap.data().orderId || null;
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
  const cleanBalance = Math.max(0, Math.round(Number(newBalance)));
  await updateDoc(doc(firestore, 'users', userId), {
    balance: cleanBalance,
    updatedAt: serverTimestamp(),
  });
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
  await deleteDoc(doc(firestore, 'media_uploads', mediaId));
}

// ================================
// CUSTOMER ID SELL SUBMISSIONS & TWO-WAY CHAT
// ================================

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
}): Promise<string> {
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
    throw new Error('Last acceptable price must be at least NPR 50 and not higher than your preferred rate.');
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

  const reqRef = doc(collection(firestore, 'id_sell_requests'));
  const batch = writeBatch(firestore);

  batch.set(reqRef, {
    userId: params.userId,
    userName: params.userName || 'Customer',
    userEmail: params.userEmail,
    contactInfo: params.contactInfo.trim(),
    gameName: params.gameName.trim() || 'Free Fire',
    title: params.title.trim(),
    rank: params.rank.trim(),
    level: params.level.trim(),
    askingPrice: asking,
    lastPrice: last,
    gmailBound: true,
    gmailBindNote: params.gmailBindNote.trim(),
    description: params.description.trim(),
    videoUrl: params.videoUrl.trim(),
    hasVideoClip: Boolean(params.videoClip),
    screenshotCount: params.idScreenshots.length + 1,
    status: 'pending',
    adminNote: null,
    publishedListingId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const mediaCol = collection(firestore, 'id_sell_requests', reqRef.id, 'media');
  batch.set(doc(mediaCol), {
    kind: 'gmail_bind',
    mimeType: params.gmailBindScreenshot.mimeType,
    sizeBytes: params.gmailBindScreenshot.sizeBytes,
    mediaBlob: params.gmailBindScreenshot.bytes,
    createdAt: serverTimestamp(),
  });

  for (const shot of params.idScreenshots.slice(0, 5)) {
    batch.set(doc(mediaCol), {
      kind: 'id_screenshot',
      mimeType: shot.mimeType,
      sizeBytes: shot.sizeBytes,
      mediaBlob: shot.bytes,
      createdAt: serverTimestamp(),
    });
  }

  if (params.videoClip) {
    batch.set(doc(mediaCol), {
      kind: 'id_video',
      mimeType: params.videoClip.mimeType,
      sizeBytes: params.videoClip.sizeBytes,
      mediaBlob: params.videoClip.bytes,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return reqRef.id;
}

export async function adminReviewIdSellRequest(params: {
  requestId: string;
  decision: 'approved' | 'rejected';
  adminNote: string;
  publishToMarket?: boolean;
  listedPrice?: number;
  showcaseImageDataUrls?: string[];
}): Promise<string | null> {
  const firestore = requireDb();
  const reqRef = doc(firestore, 'id_sell_requests', params.requestId);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) {
    throw new Error('ID sell submission not found.');
  }
  const sub = reqSnap.data();

  let publishedListingId: string | null = sub.publishedListingId || null;

  if (params.decision === 'approved' && params.publishToMarket && !publishedListingId) {
    const cleanPrice = Math.max(
      50,
      Math.round(Number(params.listedPrice || sub.askingPrice || 0))
    );
    // Keep total inline image payload comfortably under Firestore 1 MiB doc limit
    const safeImages: string[] = [];
    let runningChars = 0;
    for (const url of params.showcaseImageDataUrls || []) {
      if (runningChars + url.length > 680_000) break;
      safeImages.push(url);
      runningChars += url.length;
    }

    const listingRef = await addDoc(collection(firestore, 'game_ids'), {
      title: String(sub.title || 'Free Fire Account'),
      gameName: String(sub.gameName || 'Free Fire'),
      price: cleanPrice,
      rank: String(sub.rank || ''),
      level: String(sub.level || ''),
      description: String(sub.description || ''),
      specifications: `Gmail Bind Verified${sub.gmailBindNote ? ` · ${sub.gmailBindNote}` : ''}`,
      imageUrls: safeImages,
      videoUrls: sub.videoUrl ? [String(sub.videoUrl)] : [],
      status: 'available',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    publishedListingId = listingRef.id;
  }

  await updateDoc(reqRef, {
    status: params.decision,
    adminNote: params.adminNote.trim().slice(0, 400) || null,
    ...(publishedListingId ? { publishedListingId } : {}),
    updatedAt: serverTimestamp(),
  });

  return publishedListingId;
}

export async function sendThreadMessage(params: {
  parentCollection: 'id_sell_requests' | 'id_inquiries';
  parentId: string;
  senderId: string;
  senderName: string;
  senderRole: 'customer' | 'admin';
  text: string;
}): Promise<void> {
  const firestore = requireDb();
  const cleanText = params.text.trim();
  if (!cleanText) return;
  await addDoc(
    collection(firestore, params.parentCollection, params.parentId, 'messages'),
    {
      senderId: params.senderId,
      senderName: params.senderName || (params.senderRole === 'admin' ? 'Admin' : 'Customer'),
      senderRole: params.senderRole,
      text: cleanText.slice(0, 1000),
      createdAt: serverTimestamp(),
    }
  );
}

