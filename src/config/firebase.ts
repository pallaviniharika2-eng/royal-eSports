export interface FirebaseConfigShape {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
}

const env = (typeof import.meta !== 'undefined' && import.meta.env
  ? import.meta.env
  : {}) as Record<string, string | undefined>;

/**
 * Dedicated Firebase configuration slot.
 * Populate VITE_FIREBASE_* variables in Secrets / .env to activate Firebase Auth & Firestore.
 * Leave empty to run seamlessly on ROYAL ESPORTS's built-in persistent server engine.
 */
export const FIREBASE_CONFIG: FirebaseConfigShape = {
  apiKey: (env.VITE_FIREBASE_API_KEY ?? '').trim(),
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
  projectId: (env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
  storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim(),
  messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim(),
  appId: (env.VITE_FIREBASE_APP_ID ?? '').trim(),
  firestoreDatabaseId: (env.VITE_FIREBASE_DATABASE_ID ?? '(default)').trim() || '(default)',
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
    isNonPlaceholderValue(config.projectId)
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
