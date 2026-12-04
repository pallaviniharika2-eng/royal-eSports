import { useMemo } from 'react';
import {
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  Unsubscribe,
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  FIREBASE_CONFIG,
  FIRESTORE_COLLECTIONS,
  FirebaseReadinessState,
  buildFirestoreRestBaseUrl,
  firebaseAuth,
  firestoreDb,
  getFirebaseReadinessState,
  isFirebaseConfigured,
  isFirestoreDatabaseReady,
  testFirestoreConnection,
  toFirebaseAuthEmail,
} from '../config/firebase';
import {
  AppMediaConfig,
  MatchPointsRow,
  PromoBanner,
  PublicJoinedPlayer,
  Tournament,
  UserProfile,
  WalletSummary,
  WalletTransaction,
} from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  silent = true
): never {
  const currentUser = firebaseAuth?.currentUser;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  if (!silent) {
    console.warn('Firestore notice: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export function extractFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = /\b(auth\/[a-z0-9-]+|permission-denied|unavailable|failed-precondition)\b/i.exec(msg);
  return match ? match[1].toLowerCase() : '';
}

export function normalizeAuthOrCloudError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const code = extractFirebaseErrorCode(err);
  let raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';

  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) raw = parsed.error;
    } catch {
      // Keep raw string
    }
  }

  const msg = raw.trim();
  const lower = `${code} ${msg}`.toLowerCase();

  if (!msg && !code) return fallback;

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network-request-failed') ||
    lower.includes('network request failed')
  ) {
    return 'Unable to reach ROYAL ESPORTS / Firebase servers. Check your internet connection and try again.';
  }

  if (
    lower.includes('auth/invalid-credential') ||
    lower.includes('auth/wrong-password') ||
    lower.includes('auth/invalid-login-credentials')
  ) {
    return 'Invalid email/username or password. Please check your credentials and try again.';
  }
  if (lower.includes('auth/user-not-found')) {
    return 'No account found with those details. Check your login ID or create a new Player account.';
  }
  if (lower.includes('auth/email-already-in-use')) {
    return 'An account with this email or identifier already exists. Try signing in instead.';
  }
  if (lower.includes('auth/weak-password')) {
    return 'Password is too short. Use at least 6 characters.';
  }
  if (lower.includes('auth/invalid-email')) {
    return 'Please enter a valid email address, mobile number, or username.';
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method.';
  }
  if (lower.includes('auth/user-disabled')) {
    return 'This account has been disabled by an administrator.';
  }
  if (lower.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('auth/requires-recent-login')) {
    return 'For security, please sign out and sign back in before updating sensitive credentials.';
  }
  if (
    lower.includes('permission-denied') ||
    lower.includes('permission_denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return 'Cloud Firestore permission denied for this action. Verify your role or Firestore security rules.';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'Cloud Firestore is temporarily unreachable. Using live server sync fallback.';
  }
  if (lower.startsWith('unexpected token') || lower.includes('unexpected end of json')) {
    return 'Server returned an unexpected response. Please try again in a moment.';
  }

  return msg || fallback;
}

function sanitizeForFirestoreValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value === 'string') {
    // Guard against hitting Firestore's 1 MiB document size cap with inline data URLs
    if (value.startsWith('data:image/') && value.length > 350_000) {
      return '';
    }
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestoreValue(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestoreValue(v);
      }
    }
    return out;
  }
  return String(value);
}

function sanitizeFirestoreDoc(data: Record<string, unknown>): Record<string, unknown> {
  return sanitizeForFirestoreValue(data) as Record<string, unknown>;
}

export interface FirebaseAuthResult {
  firebaseUser: FirebaseUser;
  idToken: string;
}

export async function firebaseSignUp(payload: {
  identifier: string;
  password: string;
  fullName: string;
  ign: string;
  uid: string;
  referralCode?: string;
}): Promise<FirebaseAuthResult> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  const authEmail = toFirebaseAuthEmail(payload.identifier);
  const cred = await createUserWithEmailAndPassword(firebaseAuth, authEmail, payload.password);
  try {
    await updateProfile(cred.user, {
      displayName: payload.ign.trim() || payload.fullName.trim(),
    });
  } catch {
    // Non-fatal profile displayName update failure
  }

  const nowIso = new Date().toISOString();
  if (firestoreDb) {
    const userPath = `${FIRESTORE_COLLECTIONS.players}/${cred.user.uid}`;
    try {
      await setDoc(
        doc(firestoreDb, FIRESTORE_COLLECTIONS.players, cred.user.uid),
        sanitizeFirestoreDoc({
          firebaseUid: cred.user.uid,
          authEmail,
          identifier: payload.identifier.trim().toLowerCase(),
          fullName: payload.fullName.trim(),
          ign: payload.ign.trim(),
          uid: payload.uid.trim(),
          role: 'user',
          referralCode: (payload.referralCode ?? '').trim().toUpperCase(),
          createdAt: nowIso,
          updatedAt: nowIso,
        }),
        { merge: true }
      );
    } catch (err) {
      // Log structured error context without blocking signup completion if rules aren't applied yet
      try {
        handleFirestoreError(err, OperationType.CREATE, userPath);
      } catch {
        // Ignore non-fatal initial mirror failure
      }
    }
  }

  const idToken = await cred.user.getIdToken();
  return { firebaseUser: cred.user, idToken };
}

export async function firebaseSignIn(
  identifier: string,
  password: string
): Promise<FirebaseAuthResult> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  const authEmail = toFirebaseAuthEmail(identifier);
  const cred = await signInWithEmailAndPassword(firebaseAuth, authEmail, password);
  const idToken = await cred.user.getIdToken();
  return { firebaseUser: cred.user, idToken };
}

export async function firebaseProvisionMigratedUser(
  identifier: string,
  password: string,
  profile: UserProfile
): Promise<FirebaseAuthResult | null> {
  if (!firebaseAuth) return null;
  const authEmail = toFirebaseAuthEmail(identifier);
  try {
    const cred = await createUserWithEmailAndPassword(firebaseAuth, authEmail, password);
    try {
      await updateProfile(cred.user, {
        displayName: profile.ign || profile.fullName,
      });
    } catch {
      // Non-fatal
    }
    await syncUserProfileToFirestore(cred.user.uid, profile);
    const idToken = await cred.user.getIdToken();
    return { firebaseUser: cred.user, idToken };
  } catch (err) {
    const code = extractFirebaseErrorCode(err);
    if (code === 'auth/email-already-in-use') {
      return null;
    }
    throw err;
  }
}

export async function firebaseSignOut(): Promise<void> {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

export async function firebaseSendPasswordReset(identifier: string): Promise<void> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  const authEmail = toFirebaseAuthEmail(identifier);
  await sendPasswordResetEmail(firebaseAuth, authEmail);
}

export async function firebaseUpdateCurrentPassword(newPassword: string): Promise<void> {
  if (!firebaseAuth?.currentUser) return;
  await updatePassword(firebaseAuth.currentUser, newPassword);
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!firebaseAuth?.currentUser) return null;
  return firebaseAuth.currentUser.getIdToken(forceRefresh);
}

export function subscribeToAuthState(
  callback: (user: FirebaseUser | null) => void
): () => void {
  if (!firebaseAuth) {
    callback(null);
    return () => undefined;
  }
  return onAuthStateChanged(firebaseAuth, callback);
}

export interface FirestoreUserFallbackProfile {
  identifier?: string;
  fullName?: string;
  ign?: string;
  uid?: string;
  role?: string;
}

export async function getFirestoreUserProfile(
  firebaseUid: string
): Promise<FirestoreUserFallbackProfile | null> {
  if (!firestoreDb || !firebaseUid) return null;
  if (!(await isFirestoreDatabaseReady())) return null;
  const userPath = `${FIRESTORE_COLLECTIONS.players}/${firebaseUid}`;
  try {
    const snap = await getDoc(doc(firestoreDb, FIRESTORE_COLLECTIONS.players, firebaseUid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      identifier: typeof data.identifier === 'string' ? data.identifier : undefined,
      fullName: typeof data.fullName === 'string' ? data.fullName : undefined,
      ign: typeof data.ign === 'string' ? data.ign : undefined,
      uid: typeof data.uid === 'string' ? data.uid : undefined,
      role: typeof data.role === 'string' ? data.role : undefined,
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, userPath);
    } catch {
      return null;
    }
  }
}

export async function syncUserProfileToFirestore(
  firebaseUid: string | undefined,
  profile: UserProfile
): Promise<void> {
  if (!firestoreDb || !firebaseUid) return;
  if (!(await isFirestoreDatabaseReady())) return;
  const userPath = `${FIRESTORE_COLLECTIONS.players}/${firebaseUid}`;
  try {
    await setDoc(
      doc(firestoreDb, FIRESTORE_COLLECTIONS.players, firebaseUid),
      sanitizeFirestoreDoc({
        appUserId: profile.id,
        firebaseUid,
        identifier: profile.identifier,
        fullName: profile.fullName,
        ign: profile.ign,
        uid: profile.uid,
        role: profile.role,
        walletBalance: profile.walletBalance,
        referralCode: profile.referralCode ?? '',
        avatarUrl: profile.avatarUrl ?? '',
        bio: profile.bio ?? '',
        pinnedBadges: profile.pinnedBadges ?? [],
        matchesPlayed: profile.matchesPlayed ?? 0,
        winsCount: profile.winsCount ?? 0,
        killsCount: profile.killsCount ?? 0,
        isSuspended: Boolean(profile.isSuspended),
        staffPermissions: profile.staffPermissions,
        notifyReminders: profile.notifyReminders,
        soundHaptics: profile.soundHaptics,
        cardView: profile.cardView,
        createdAt: profile.createdAt,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    } catch {
      // Non-fatal mirror failure; UI stays operational
    }
  }
}

export async function syncTournamentsToFirestore(tournaments: Tournament[]): Promise<void> {
  if (!firestoreDb || tournaments.length === 0) return;
  if (!(await isFirestoreDatabaseReady())) return;
  const db = firestoreDb;
  await Promise.allSettled(
    tournaments.map(async (t) => {
      const path = `${FIRESTORE_COLLECTIONS.matches}/${t.id}`;
      try {
        // Never leak private roomId/roomPassword on public tournament docs
        const publicDoc: Record<string, unknown> = {
          id: t.id,
          title: t.title,
          mode: t.mode,
          format: t.format,
          map: t.map,
          entryType: t.entryType,
          entryFee: t.entryFee,
          prizePool: t.prizePool,
          prizeTable: t.prizeTable ?? [],
          startTime: t.startTime,
          totalSlots: t.totalSlots,
          joinedSlots: t.joinedSlots,
          status: t.status,
          rules: t.rules,
          featured: Boolean(t.featured),
          imageUrl: t.imageUrl ?? '',
          winnerSummary: t.winnerSummary ?? '',
          pendingWinnerSummary: t.pendingWinnerSummary ?? '',
          mvpUserId: t.mvpUserId ?? null,
          mvpIgn: t.mvpIgn ?? '',
          pointsCount: t.pointsCount ?? 0,
          roomReleased: Boolean(t.roomReleased),
          roomLocked: Boolean(t.roomLocked),
          hasPendingResult: Boolean(t.hasPendingResult),
          prizesCredited: Boolean(t.prizesCredited),
          prizesCreditedAt: t.prizesCreditedAt ?? '',
          updatedAt: new Date().toISOString(),
        };
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.matches, String(t.id)),
          sanitizeFirestoreDoc(publicDoc),
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // Swallow after structured log so batch continues cleanly
        }
      }
    })
  );
}

export async function syncBannersAndMediaToFirestore(
  banners: PromoBanner[],
  media?: AppMediaConfig
): Promise<void> {
  if (!firestoreDb) return;
  if (!(await isFirestoreDatabaseReady())) return;
  const db = firestoreDb;
  await Promise.allSettled([
    ...banners.map(async (banner) => {
      const path = `${FIRESTORE_COLLECTIONS.promoBanners}/${banner.id}`;
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.promoBanners, String(banner.id)),
          sanitizeFirestoreDoc({
            id: banner.id,
            title: banner.title,
            subtitle: banner.subtitle,
            tag: banner.tag,
            target: banner.target,
            linkUrl: banner.linkUrl ?? '',
            buttonLabel: banner.buttonLabel ?? '',
            isActive: banner.isActive !== false,
            accent: banner.accent,
            imageUrl: banner.imageUrl ?? '',
            sortOrder: banner.sortOrder,
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // Non-fatal
        }
      }
    }),
    ...(media
      ? [
          (async () => {
            const path = `${FIRESTORE_COLLECTIONS.appConfig}/media`;
            try {
              await setDoc(
                doc(db, FIRESTORE_COLLECTIONS.appConfig, 'media'),
                sanitizeFirestoreDoc({
                  brandEmblemUrl: media.brandEmblemUrl,
                  clientBannerUrl: media.clientBannerUrl ?? '',
                  modeImages: media.modeImages,
                  customModes: media.customModes ?? [],
                  branding: media.branding ?? {},
                  updatedAt: new Date().toISOString(),
                }),
                { merge: true }
              );
            } catch (err) {
              try {
                handleFirestoreError(err, OperationType.WRITE, path);
              } catch {
                // Non-fatal
              }
            }
          })(),
        ]
      : []),
  ]);
}

export async function syncWalletSummaryToFirestore(
  firebaseUid: string | undefined,
  balance: number,
  summary: WalletSummary,
  transactions: WalletTransaction[]
): Promise<void> {
  if (!firestoreDb || !firebaseUid) return;
  if (!(await isFirestoreDatabaseReady())) return;
  const path = `${FIRESTORE_COLLECTIONS.players}/${firebaseUid}/wallet/summary`;
  try {
    await setDoc(
      doc(firestoreDb, FIRESTORE_COLLECTIONS.players, firebaseUid, 'wallet', 'summary'),
      sanitizeFirestoreDoc({
        balance,
        summary,
        recentTransactions: transactions.slice(0, 20),
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Non-fatal
    }
  }
}

export async function syncMatchDetailsToFirestore(
  tournamentId: number,
  players: PublicJoinedPlayer[],
  pointsRows: MatchPointsRow[]
): Promise<void> {
  if (!firestoreDb) return;
  if (!(await isFirestoreDatabaseReady())) return;
  const db = firestoreDb;
  await Promise.allSettled([
    (async () => {
      const path = `${FIRESTORE_COLLECTIONS.slots}/${tournamentId}`;
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.slots, String(tournamentId)),
          sanitizeFirestoreDoc({
            tournamentId,
            players,
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // Non-fatal
        }
      }
    })(),
    (async () => {
      const path = `${FIRESTORE_COLLECTIONS.results}/${tournamentId}`;
      try {
        await setDoc(
          doc(db, FIRESTORE_COLLECTIONS.results, String(tournamentId)),
          sanitizeFirestoreDoc({
            tournamentId,
            rows: pointsRows,
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // Non-fatal
        }
      }
    })(),
  ]);
}

export function subscribeUserProfile(
  firebaseUid: string,
  onUpdate: (patch: Partial<UserProfile>) => void,
  onError?: (friendlyMessage: string) => void
): Unsubscribe {
  if (!firestoreDb || !firebaseUid) return () => undefined;
  const userPath = `${FIRESTORE_COLLECTIONS.players}/${firebaseUid}`;
  return onSnapshot(
    doc(firestoreDb, FIRESTORE_COLLECTIONS.players, firebaseUid),
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Record<string, unknown>;
      const patch: Partial<UserProfile> = {};
      if (typeof data.fullName === 'string' && data.fullName.trim()) patch.fullName = data.fullName;
      if (typeof data.ign === 'string' && data.ign.trim()) patch.ign = data.ign;
      if (typeof data.uid === 'string' && data.uid.trim()) patch.uid = data.uid;
      if (typeof data.bio === 'string') patch.bio = data.bio;
      if (typeof data.avatarUrl === 'string' && data.avatarUrl.trim()) patch.avatarUrl = data.avatarUrl;
      if (typeof data.walletBalance === 'number') patch.walletBalance = data.walletBalance;
      if (Array.isArray(data.pinnedBadges)) {
        patch.pinnedBadges = data.pinnedBadges.filter((x): x is string => typeof x === 'string');
      }
      if (Object.keys(patch).length > 0) {
        onUpdate(patch);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, userPath);
      } catch (wrapped) {
        onError?.(normalizeAuthOrCloudError(wrapped));
      }
    }
  );
}

export function subscribeTournaments(
  onUpdate: (docs: Partial<Tournament>[]) => void,
  onError?: (friendlyMessage: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => undefined;
  const path = FIRESTORE_COLLECTIONS.matches;
  return onSnapshot(
    collection(firestoreDb, FIRESTORE_COLLECTIONS.matches),
    (snapshot) => {
      if (snapshot.empty) return;
      const parsed: Partial<Tournament>[] = [];
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data() as Record<string, unknown>;
        const id = Number(d.id ?? docSnap.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        parsed.push({
          id,
          title: typeof d.title === 'string' ? d.title : undefined,
          mode: typeof d.mode === 'string' ? (d.mode as Tournament['mode']) : undefined,
          format: typeof d.format === 'string' ? (d.format as Tournament['format']) : undefined,
          map: typeof d.map === 'string' ? (d.map as Tournament['map']) : undefined,
          entryType: typeof d.entryType === 'string' ? (d.entryType as Tournament['entryType']) : undefined,
          entryFee: typeof d.entryFee === 'number' ? d.entryFee : undefined,
          prizePool: typeof d.prizePool === 'number' ? d.prizePool : undefined,
          prizeTable: Array.isArray(d.prizeTable) ? (d.prizeTable as Tournament['prizeTable']) : undefined,
          startTime: typeof d.startTime === 'string' ? d.startTime : undefined,
          totalSlots: typeof d.totalSlots === 'number' ? d.totalSlots : undefined,
          joinedSlots: typeof d.joinedSlots === 'number' ? d.joinedSlots : undefined,
          status: typeof d.status === 'string' ? (d.status as Tournament['status']) : undefined,
          rules: typeof d.rules === 'string' ? d.rules : undefined,
          featured: typeof d.featured === 'boolean' ? d.featured : undefined,
          imageUrl: typeof d.imageUrl === 'string' && d.imageUrl ? d.imageUrl : undefined,
          winnerSummary: typeof d.winnerSummary === 'string' ? d.winnerSummary : undefined,
          pendingWinnerSummary:
            typeof d.pendingWinnerSummary === 'string' ? d.pendingWinnerSummary : undefined,
          mvpUserId: typeof d.mvpUserId === 'number' ? d.mvpUserId : null,
          mvpIgn: typeof d.mvpIgn === 'string' ? d.mvpIgn : undefined,
          pointsCount: typeof d.pointsCount === 'number' ? d.pointsCount : undefined,
          roomReleased: typeof d.roomReleased === 'boolean' ? d.roomReleased : undefined,
          roomLocked: typeof d.roomLocked === 'boolean' ? d.roomLocked : undefined,
          hasPendingResult: typeof d.hasPendingResult === 'boolean' ? d.hasPendingResult : undefined,
          prizesCredited: typeof d.prizesCredited === 'boolean' ? d.prizesCredited : undefined,
          prizesCreditedAt: typeof d.prizesCreditedAt === 'string' ? d.prizesCreditedAt : undefined,
        });
      }
      if (parsed.length > 0) {
        onUpdate(parsed);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(normalizeAuthOrCloudError(wrapped));
      }
    }
  );
}

export function subscribeBanners(
  onUpdate: (banners: PromoBanner[]) => void,
  onError?: (friendlyMessage: string) => void
): Unsubscribe {
  if (!firestoreDb) return () => undefined;
  const path = FIRESTORE_COLLECTIONS.promoBanners;
  return onSnapshot(
    collection(firestoreDb, FIRESTORE_COLLECTIONS.promoBanners),
    (snapshot) => {
      if (snapshot.empty) return;
      const list: PromoBanner[] = [];
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data() as Record<string, unknown>;
        const id = Number(d.id ?? docSnap.id);
        if (!Number.isFinite(id) || id <= 0 || typeof d.title !== 'string') continue;
        list.push({
          id,
          title: d.title,
          subtitle: typeof d.subtitle === 'string' ? d.subtitle : '',
          tag: typeof d.tag === 'string' ? d.tag : '',
          target: typeof d.target === 'string' ? d.target : 'All',
          linkUrl: typeof d.linkUrl === 'string' ? d.linkUrl : '',
          buttonLabel: typeof d.buttonLabel === 'string' ? d.buttonLabel : '',
          isActive: d.isActive !== false,
          accent:
            d.accent === 'amber' || d.accent === 'slate' || d.accent === 'crimson'
              ? d.accent
              : 'crimson',
          imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
          sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : id,
        });
      }
      if (list.length > 0) {
        list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
        onUpdate(list);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(normalizeAuthOrCloudError(wrapped));
      }
    }
  );
}

export interface CloudPersistenceAdapterStatus {
  configured: boolean;
  mode: 'firebase' | 'server_fallback';
  firestoreEndpoint: string | null;
  collections: typeof FIRESTORE_COLLECTIONS;
}

export const cloudPersistenceService = {
  getStatus(): CloudPersistenceAdapterStatus {
    const readiness = getFirebaseReadinessState();
    return {
      configured: readiness.configured,
      mode: readiness.mode,
      firestoreEndpoint: buildFirestoreRestBaseUrl(FIREBASE_CONFIG),
      collections: readiness.collections,
    };
  },

  async checkCloudReachability(): Promise<{
    reachable: boolean;
    mode: 'firebase' | 'server_fallback';
    warning?: string;
  }> {
    if (!isFirebaseConfigured(FIREBASE_CONFIG)) {
      return {
        reachable: true,
        mode: 'server_fallback',
      };
    }
    const probe = await testFirestoreConnection();
    return {
      reachable: probe.reachable,
      mode: probe.reachable ? 'firebase' : 'server_fallback',
      warning: probe.error,
    };
  },
};

export function useFirebaseReadiness(): FirebaseReadinessState & { statusLabel: string } {
  return useMemo(() => {
    const state = getFirebaseReadinessState();
    return {
      ...state,
      statusLabel: state.configured
        ? `Firebase Active (${state.projectId})`
        : 'Server Persistence Active (Firebase Config Slot Ready)',
    };
  }, []);
}
