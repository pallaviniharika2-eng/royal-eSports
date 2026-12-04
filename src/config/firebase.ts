import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import { Firestore, doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export interface FirebaseConfigShape {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
  firestoreDatabaseId: string;
}

const env = (typeof import.meta !== 'undefined' && import.meta.env
  ? import.meta.env
  : {}) as Record<string, string | undefined>;

const DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG: FirebaseConfigShape = {
  apiKey: 'AIzaSyAisivjBC0r56nR2240BThO5TbDUREBVJM',
  authDomain: 'royal-esports-95b3e.firebaseapp.com',
  projectId: 'royal-esports-95b3e',
  storageBucket: 'royal-esports-95b3e.firebasestorage.app',
  messagingSenderId: '474193818461',
  appId: '1:474193818461:web:2ad505821bd5d3e57a2eb4',
  measurementId: 'G-4YE96YR9WX',
  firestoreDatabaseId: '(default)',
};

export const FIREBASE_CONFIG: FirebaseConfigShape = {
  apiKey: (env.VITE_FIREBASE_API_KEY ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.apiKey).trim(),
  authDomain: (
    env.VITE_FIREBASE_AUTH_DOMAIN ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.authDomain
  ).trim(),
  projectId: (env.VITE_FIREBASE_PROJECT_ID ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.projectId).trim(),
  storageBucket: (
    env.VITE_FIREBASE_STORAGE_BUCKET ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.storageBucket
  ).trim(),
  messagingSenderId: (
    env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.messagingSenderId
  ).trim(),
  appId: (env.VITE_FIREBASE_APP_ID ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.appId).trim(),
  measurementId: (
    env.VITE_FIREBASE_MEASUREMENT_ID ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.measurementId
  ).trim(),
  firestoreDatabaseId:
    (env.VITE_FIREBASE_DATABASE_ID ?? DEFAULT_ROYAL_ESPORTS_FIREBASE_CONFIG.firestoreDatabaseId).trim() ||
    '(default)',
};

export const FIRESTORE_COLLECTIONS = {
  players: 'users',
  matches: 'tournaments',
  slots: 'registrations',
  roomVault: 'room_vault',
  results: 'match_points_table',
  walletTransactions: 'transactions',
  walletRequests: 'wallet_requests',
  promoBanners: 'promo_banners',
  appConfig: 'app_config',
  leaderboard: 'leaderboard_entries',
  auditLogs: 'audit_logs',
} as const;

export type FirestoreCollectionKey = keyof typeof FIRESTORE_COLLECTIONS;

function isNonPlaceholderValue(value: string): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  return (
    !lower.includes('placeholder') &&
    !lower.includes('your_') &&
    !lower.includes('your-') &&
    lower !== 'changeme'
  );
}

export function isFirebaseConfigured(config: FirebaseConfigShape = FIREBASE_CONFIG): boolean {
  return (
    isNonPlaceholderValue(config.apiKey) &&
    isNonPlaceholderValue(config.authDomain) &&
    isNonPlaceholderValue(config.projectId) &&
    isNonPlaceholderValue(config.appId)
  );
}

export interface FirebaseReadinessState {
  configured: boolean;
  mode: 'firebase' | 'server_fallback';
  projectId: string;
  authDomain: string;
  firestoreDatabaseId: string;
  collections: typeof FIRESTORE_COLLECTIONS;
}

export function getFirebaseReadinessState(): FirebaseReadinessState {
  const configured = isFirebaseConfigured(FIREBASE_CONFIG);
  return {
    configured,
    mode: configured ? 'firebase' : 'server_fallback',
    projectId: FIREBASE_CONFIG.projectId,
    authDomain: FIREBASE_CONFIG.authDomain,
    firestoreDatabaseId: FIREBASE_CONFIG.firestoreDatabaseId,
    collections: FIRESTORE_COLLECTIONS,
  };
}

export function buildFirestoreRestBaseUrl(config: FirebaseConfigShape = FIREBASE_CONFIG): string | null {
  if (!isFirebaseConfigured(config)) return null;
  if (!/^[a-z0-9-]+$/i.test(config.projectId)) return null;
  const dbId = /^[a-z0-9()-]+$/i.test(config.firestoreDatabaseId)
    ? config.firestoreDatabaseId
    : '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents`;
}

/**
 * Converts a player username/phone identifier into a valid Firebase Auth email
 * while leaving real email addresses untouched.
 */
export function toFirebaseAuthEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed;
  }
  const safeSlug =
    trimmed
      .replace(/[^a-z0-9._+-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'player';
  return `${safeSlug}@users.royalesports.app`;
}

export function isSyntheticFirebaseEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@users.royalesports.app');
}

export function fromFirebaseAuthEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  if (isSyntheticFirebaseEmail(lower)) {
    return lower.slice(0, -'@users.royalesports.app'.length);
  }
  return lower;
}

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let firestoreDbInstance: Firestore | null = null;

if (isFirebaseConfigured(FIREBASE_CONFIG)) {
  const sdkConfig = {
    apiKey: FIREBASE_CONFIG.apiKey,
    authDomain: FIREBASE_CONFIG.authDomain,
    projectId: FIREBASE_CONFIG.projectId,
    storageBucket: FIREBASE_CONFIG.storageBucket,
    messagingSenderId: FIREBASE_CONFIG.messagingSenderId,
    appId: FIREBASE_CONFIG.appId,
    measurementId: FIREBASE_CONFIG.measurementId,
  };

  firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(sdkConfig);
  firebaseAuthInstance = getAuth(firebaseAppInstance);
  if (typeof window !== 'undefined') {
    setPersistence(firebaseAuthInstance, browserLocalPersistence).catch(() => undefined);
  }
  firestoreDbInstance =
    FIREBASE_CONFIG.firestoreDatabaseId && FIREBASE_CONFIG.firestoreDatabaseId !== '(default)'
      ? getFirestore(firebaseAppInstance, FIREBASE_CONFIG.firestoreDatabaseId)
      : getFirestore(firebaseAppInstance);
}

export const firebaseApp = firebaseAppInstance;
export const firebaseAuth = firebaseAuthInstance;
export const firestoreDb = firestoreDbInstance;

export async function testFirestoreConnection(): Promise<{
  reachable: boolean;
  error?: string;
}> {
  if (!firestoreDbInstance) {
    return { reachable: false, error: 'Firebase Firestore is not initialized.' };
  }
  try {
    await getDocFromServer(doc(firestoreDbInstance, 'test', 'connection'));
    return { reachable: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Cloud Firestore client is offline.');
      return {
        reachable: false,
        error: 'Cloud Firestore is offline. Check your connection or Firebase setup.',
      };
    }
    return { reachable: true };
  }
}
