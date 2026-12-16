import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth, type User } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export const ADMIN_UID = 'IWKEaJnKowV8MfrurIcwm41uw8Y2';
export const ADMIN_EMAIL = 'bibekgnx321@gmail.com';

export const OFFICIAL_ESEWA_QR_URL =
  'https://cdn.phototourl.com/anon/2026-11-30-209660b4-74b4-4395-b4ba-d6b9668f285b.jpg';

export const GOOGLE_OAUTH_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID ||
  '574702709707-r1665ke86jdso8bl0khgpvhnnthep4pn.apps.googleusercontent.com';

export const DEFAULT_DATABASE_ID =
  'ai-studio-android-bibektop-09f782e8-ef76-48ea-bdc3-3452c778c81e';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'bibek-topup-center.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'bibek-topup-center',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'bibek-topup-center.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '574702709707',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const rawDatabaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID;
export const FIREBASE_DATABASE_ID =
  rawDatabaseId === '(default)'
    ? '(default)'
    : rawDatabaseId && rawDatabaseId.trim().length > 0
      ? rawDatabaseId.trim()
      : DEFAULT_DATABASE_ID;

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.apiKey.trim().length > 0
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  dbInstance =
    FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
      ? getFirestore(appInstance, FIREBASE_DATABASE_ID)
      : getFirestore(appInstance);
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export function checkIsAdmin(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.uid === ADMIN_UID) return true;
  if (user.email && user.email.toLowerCase() === ADMIN_EMAIL && user.emailVerified === true) {
    return true;
  }
  return false;
}
