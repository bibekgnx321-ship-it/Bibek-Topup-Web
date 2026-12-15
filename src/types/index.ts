import type { Bytes, Timestamp } from 'firebase/firestore';

export type ServiceType = 'uid' | 'code' | 'auto-topup';
export type OrderStatus = 'pending' | 'processing' | 'success' | 'cancel';
export type PaymentMethod = 'Wallet' | 'eSewa QR';
export type PaymentVerificationStatus = 'pending' | 'verified' | 'rejected' | null;
export type DepositMethod = 'eSewa' | 'eSewa QR' | 'Khalti' | 'IME Pay';
export type DepositStatus = 'pending' | 'approved' | 'rejected';
export type ScreenshotStatus = 'pending' | 'approved' | 'rejected';
export type MediaSection = 'banners' | 'services' | 'tutorials' | 'game_ids' | 'general';

export interface GeneralSettings {
  siteName: string;
  logoUrl: string;
  notice: string;
  appLink: string;
  whatsapp: string;
  telegram: string;
  facebook: string;
  youtube: string;
  promoImageUrl: string;
  promoImageLink: string;
  autoPayEnabled: boolean;
  updatedAt?: Timestamp | null;
}

export interface VideoSettings {
  howToAddMoney: string;
  updatedAt?: Timestamp | null;
}

export interface AdminPaymentNumbers {
  esewa: string;
  khalti: string;
  imepay: string;
  updatedAt?: Timestamp | null;
}

export interface CategoryDoc {
  id: string;
  name: string;
  slot: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ServiceDoc {
  id: string;
  name: string;
  image: string;
  categoryId: string;
  type: ServiceType;
  rules: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProductDoc {
  id: string;
  serviceId: string;
  name: string;
  price: number;
  stockCount?: number;
  trackStock?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StockCodeDoc {
  id: string;
  code: string;
  status: 'available' | 'used';
  addedAt?: Timestamp | null;
}

export interface BannerDoc {
  id: string;
  image: string;
  title: string;
  createdAt?: Timestamp | null;
}

export interface TutorialDoc {
  id: string;
  title: string;
  link: string;
  thumbnail: string;
  createdAt?: Timestamp | null;
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  photoURL?: string;
  balance: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OrderDoc {
  id: string;
  userId: string;
  userName: string;
  gameId: string;
  gameName: string;
  productName: string;
  productId?: string;
  price: number;
  playerId: string;
  type: ServiceType;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentTrxId: string | null;
  paymentStatus: PaymentVerificationStatus;
  hasScreenshot: boolean;
  screenshotId: string | null;
  redeemCode: string | null;
  usedUniPinCode: string | null;
  refunded: boolean;
  date?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DepositDoc {
  id: string;
  userId: string;
  userEmail: string;
  amount: number;
  trxId: string;
  method: DepositMethod;
  status: DepositStatus;
  orderId?: string | null;
  gameName?: string | null;
  productName?: string | null;
  playerId?: string | null;
  hasScreenshot?: boolean;
  screenshotId?: string | null;
  date?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentScreenshotDoc {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string | null;
  orderId?: string | null;
  depositId?: string | null;
  gameName?: string | null;
  productName?: string | null;
  playerId?: string | null;
  amount: number;
  method: string;
  trxId: string;
  mimeType: string;
  sizeBytes: number;
  screenshotBlob?: Bytes | Uint8Array;
  status: ScreenshotStatus;
  adminNote?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UnpinCodeDoc {
  id: string;
  code: string;
  addedAt?: Timestamp | null;
}

export interface MediaUploadDoc {
  id: string;
  fileName: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  url: string;
  storagePath?: string;
  storageProvider: 'google_drive' | 'firebase_storage';
  driveFileId?: string;
  driveFolderId?: string;
  driveWebViewLink?: string;
  targetSection: MediaSection;
  uploadedBy: string;
  createdAt?: Timestamp | null;
}

export interface GameIdListing {
  id: string;
  title: string;
  gameName: string;
  price: number;
  rank: string;
  level: string;
  description: string;
  specifications: string;
  imageUrls: string[];
  videoUrls: string[];
  status: 'available' | 'sold';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface IdInquiryDoc {
  id: string;
  listingId: string;
  listingTitle: string;
  gameName: string;
  price: number;
  userId: string;
  userName: string;
  userEmail: string;
  contactInfo: string;
  requestType: 'purchase' | 'inquiry';
  message: string;
  status: 'pending' | 'contacted' | 'completed' | 'rejected';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface IdSellAttachment {
  id: string;
  kind: 'gmail_bind' | 'id_screenshot' | 'id_video';
  mimeType: string;
  sizeBytes: number;
  mediaBlob?: Bytes | Uint8Array;
  createdAt?: Timestamp | null;
}

export interface IdSellSubmission {
  id: string;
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
  hasVideoClip: boolean;
  screenshotCount: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string | null;
  publishedListingId?: string | null;
  storageMode?: 'primary' | 'inquiry_fallback';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatMessageDoc {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'customer' | 'admin';
  text: string;
  createdAt?: Timestamp | null;
}

export type CustomerTab = 'home' | 'tutorials' | 'add_money' | 'orders' | 'account';
export type CustomerSubview =
  | { type: 'tabs' }
  | { type: 'topup'; serviceId: string }
  | { type: 'id_market' };

export type AdminTab =
  | 'overview'
  | 'settings'
  | 'catalog'
  | 'id_market'
  | 'orders'
  | 'deposits'
  | 'proofs'
  | 'users'
  | 'media';

