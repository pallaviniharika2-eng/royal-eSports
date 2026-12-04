import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import {
  FIRESTORE_COLLECTIONS,
  firebaseAuth,
  firestoreDb,
  fromFirebaseAuthEmail,
  isFirestoreDatabaseReady,
  toFirebaseAuthEmail,
} from '../config/firebase';
import { DEFAULT_BRAND_CONFIG } from '../config/brand';
import {
  AdminOverviewStats,
  AdminPlayerLookup,
  AppMediaConfig,
  AuditLogEntry,
  CommunityLinks,
  FaqItem,
  LeaderboardCategory,
  LeaderboardEntry,
  MatchPlayerEntry,
  MatchPointsRow,
  MatchPointsRowInput,
  MyMatchRegistration,
  NotificationItem,
  PromoBanner,
  PublicJoinedPlayer,
  PublicPlayerProfile,
  ReferralConfig,
  ReferralHubData,
  StaffMember,
  StaffPermissions,
  SupportTicket,
  Tournament,
  TournamentStatus,
  UserProfile,
  UserRole,
  WalletRequest,
  WalletSummary,
  WalletTransaction,
} from '../types';
import { firebaseSendPasswordReset } from './firebaseService';

const SUPER_ADMIN_EMAIL = 'karan50762@gmail.com';
// SHA-256 digest of "<super_admin_email>:<initial_password>" for static-only migration without plaintext credentials
const SUPER_ADMIN_BOOTSTRAP_DIGEST =
  'dce4f22f17bcaf1db795569d7d8fc326d7b99160c5c187da6f8e8a3b9b71c299';

const DEFAULT_STAFF_PERMS: StaffPermissions = {
  createEditMatch: false,
  publishRoom: true,
  managePlayers: true,
  replyTickets: true,
  submitResults: true,
};

const OWNER_STAFF_PERMS: StaffPermissions = {
  createEditMatch: true,
  publishRoom: true,
  managePlayers: true,
  replyTickets: true,
  submitResults: true,
};

const DEFAULT_MEDIA_CONFIG: AppMediaConfig = {
  brandEmblemUrl: '',
  clientBannerUrl: '',
  modeImages: {
    'Battle Royale': '',
    'Clash Squad': '',
    'Lone Wolf': '',
    'Free Entry': '',
    All: '',
  },
  customModes: [],
  signupBonusBc: 0,
  branding: { ...DEFAULT_BRAND_CONFIG },
};

const DEFAULT_BANNERS: PromoBanner[] = [
  {
    id: 1,
    title: 'ROYAL ESPORTS WEEKLY SCRIMS',
    subtitle: 'Daily Solo, Duo & Squad custom rooms with instant Brutal Coins payouts.',
    tag: 'LIVE ARENA',
    target: 'Battle Royale',
    linkUrl: '',
    buttonLabel: 'Explore BR',
    isActive: true,
    accent: 'crimson',
    imageUrl: '',
    sortOrder: 1,
  },
  {
    id: 2,
    title: 'CLASH SQUAD 4v4 KNOCKOUTS',
    subtitle: 'Fast-paced 4v4 & Lone Wolf brackets with Marshal-verified results.',
    tag: 'CLASH SQUAD',
    target: 'Clash Squad',
    linkUrl: '',
    buttonLabel: 'Join CS',
    isActive: true,
    accent: 'amber',
    imageUrl: '',
    sortOrder: 2,
  },
];

const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 1,
    question: 'When do I receive the Custom Room ID and Password?',
    answer:
      'Room ID and Password unlock inside the Match Room Vault tab and My Matches 10-15 minutes before match start.',
  },
  {
    id: 2,
    question: 'How are tournament prizes credited?',
    answer:
      'Verified match prizes are credited directly to your ROYAL ESPORTS Wallet (BC) once results are published.',
  },
];

const DEFAULT_LINKS: CommunityLinks = {
  telegramUrl: 'https://t.me/brutalera_esports',
  instagramUrl: 'https://instagram.com/brutalera.gg',
  whatsappUrl: 'https://wa.me/919999999999',
  discordUrl: 'https://discord.gg/brutalera',
  supportEmail: 'support@royalesports.gg',
};

const DEFAULT_REFERRAL_CONFIG: ReferralConfig = {
  enabled: true,
  rewardAmount: 100,
  refereeBonusAmount: 50,
  qualifyingRule: 'first_match',
};

class StaticHttpError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let backendAvailabilityPromise: Promise<boolean> | null = null;

export function resetBackendAvailabilityCache(): void {
  backendAvailabilityPromise = null;
}

export async function isBackendAvailable(): Promise<boolean> {
  if (backendAvailabilityPromise) return backendAvailabilityPromise;
  backendAvailabilityPromise = (async () => {
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
      return false;
    }
    try {
      const res = await fetch('/api/health', { method: 'GET' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return false;
      }
      const json = (await res.json()) as { ok?: boolean };
      return Boolean(json?.ok);
    } catch {
      return false;
    }
  })();
  return backendAvailabilityPromise;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function stableNumericId(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 900_000_000 + 1000;
}

function nextNumericId(): number {
  return Math.floor(Date.now() % 1_000_000_000) + Math.floor(Math.random() * 999);
}

function makeReferralCode(ign: string): string {
  const base = ign.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'ROYAL';
  const suffix = Math.floor(100 + Math.random() * 899);
  return `${base}${suffix}`;
}

function normalizeExpectedRole(expectedRole?: string): UserRole | null {
  if (!expectedRole) return null;
  const r = expectedRole.trim().toLowerCase();
  if (r === 'player' || r === 'user') return 'user';
  if (r === 'staff') return 'staff';
  if (r === 'super_admin' || r === 'owner' || r === 'admin') return 'owner';
  return null;
}

function assertRoleAllowed(actualRole: UserRole, expected: UserRole | null) {
  if (!expected || actualRole === expected) return;
  const actualLabel =
    actualRole === 'owner' ? 'Super Admin' : actualRole === 'staff' ? 'Staff' : 'Player';
  throw new StaticHttpError(
    actualLabel === 'Player'
      ? 'Player accounts cannot sign in to Staff or Super Admin portals.'
      : `This account is a ${actualLabel} account. Use the ${actualLabel} portal to sign in.`,
    403
  );
}

async function safeGetDoc(col: string, id: string): Promise<Record<string, unknown> | null> {
  if (!firestoreDb) return null;
  if (!(await isFirestoreDatabaseReady())) return null;
  try {
    const snap = await getDoc(doc(firestoreDb, col, id));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function safeSetDoc(col: string, id: string, data: Record<string, unknown>): Promise<void> {
  if (!firestoreDb) return;
  if (!(await isFirestoreDatabaseReady())) return;
  try {
    await setDoc(doc(firestoreDb, col, id), data, { merge: true });
  } catch {
    // Allow graceful operation even if Firestore rules restrict certain writes
  }
}

async function safeGetCollection(col: string): Promise<{ id: string; data: Record<string, unknown> }[]> {
  if (!firestoreDb) return [];
  if (!(await isFirestoreDatabaseReady())) return [];
  try {
    const snap = await getDocs(collection(firestoreDb, col));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
  } catch {
    return [];
  }
}

async function requireStaticUser(): Promise<{ fbUid: string; user: UserProfile }> {
  const fbUser = firebaseAuth?.currentUser;
  if (!fbUser) {
    throw new StaticHttpError('Authentication required. Please sign in.', 401);
  }
  const existing = await safeGetDoc(FIRESTORE_COLLECTIONS.players, fbUser.uid);
  const email = (fbUser.email || '').trim().toLowerCase();
  const isOwnerEmail = email === SUPER_ADMIN_EMAIL;

  if (existing) {
    const role: UserRole = isOwnerEmail
      ? 'owner'
      : existing.role === 'staff' || existing.role === 'owner'
      ? (existing.role as UserRole)
      : 'user';
    const user: UserProfile = {
      id: Number(existing.appUserId) || stableNumericId(fbUser.uid),
      identifier: String(existing.identifier || fromFirebaseAuthEmail(email) || fbUser.uid),
      fullName: String(existing.fullName || fbUser.displayName || (isOwnerEmail ? 'Karan' : 'Arena Player')),
      ign: String(existing.ign || fbUser.displayName || (isOwnerEmail ? 'RE丨KARAN' : 'RE丨PLAYER')),
      uid: String(existing.uid || '1004829104'),
      role,
      walletBalance: Math.max(0, Number(existing.walletBalance ?? 0)),
      referralCode: String(existing.referralCode || makeReferralCode(String(existing.ign || 'ROYAL'))),
      avatarUrl: typeof existing.avatarUrl === 'string' ? existing.avatarUrl : '',
      bio: typeof existing.bio === 'string' ? existing.bio : '',
      pinnedBadges: Array.isArray(existing.pinnedBadges) ? (existing.pinnedBadges as string[]) : [],
      matchesPlayed: Number(existing.matchesPlayed ?? 0),
      winsCount: Number(existing.winsCount ?? 0),
      killsCount: Number(existing.killsCount ?? 0),
      isSuspended: Boolean(existing.isSuspended),
      staffPermissions:
        role === 'owner'
          ? OWNER_STAFF_PERMS
          : (existing.staffPermissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
      notifyReminders: existing.notifyReminders !== false,
      soundHaptics: existing.soundHaptics !== false,
      cardView: existing.cardView === 'compact' ? 'compact' : 'detailed',
      createdAt: String(existing.createdAt || new Date().toISOString()),
    };
    if (user.isSuspended) {
      throw new StaticHttpError('Account Suspended by Owner', 403, 'ACCOUNT_SUSPENDED');
    }
    return { fbUid: fbUser.uid, user };
  }

  const fallbackUser: UserProfile = {
    id: stableNumericId(fbUser.uid),
    identifier: fromFirebaseAuthEmail(email) || fbUser.uid,
    fullName: fbUser.displayName || (isOwnerEmail ? 'Karan' : 'Arena Player'),
    ign: fbUser.displayName || (isOwnerEmail ? 'RE丨KARAN' : 'RE丨PLAYER'),
    uid: isOwnerEmail ? '1004829104' : '1000000001',
    role: isOwnerEmail ? 'owner' : 'user',
    walletBalance: 0,
    referralCode: makeReferralCode(fbUser.displayName || 'ROYAL'),
    avatarUrl: '',
    bio: '',
    pinnedBadges: [],
    matchesPlayed: 0,
    winsCount: 0,
    killsCount: 0,
    isSuspended: false,
    staffPermissions: isOwnerEmail ? OWNER_STAFF_PERMS : DEFAULT_STAFF_PERMS,
    notifyReminders: true,
    soundHaptics: true,
    cardView: 'detailed',
    createdAt: new Date().toISOString(),
  };
  return { fbUid: fbUser.uid, user: fallbackUser };
}

async function loadMediaConfigStatic(): Promise<AppMediaConfig> {
  const docData = await safeGetDoc(FIRESTORE_COLLECTIONS.appConfig, 'media');
  if (!docData) return DEFAULT_MEDIA_CONFIG;
  return {
    brandEmblemUrl: typeof docData.brandEmblemUrl === 'string' ? docData.brandEmblemUrl : '',
    clientBannerUrl: typeof docData.clientBannerUrl === 'string' ? docData.clientBannerUrl : '',
    modeImages:
      docData.modeImages && typeof docData.modeImages === 'object'
        ? { ...DEFAULT_MEDIA_CONFIG.modeImages, ...(docData.modeImages as Record<string, string>) }
        : DEFAULT_MEDIA_CONFIG.modeImages,
    customModes: Array.isArray(docData.customModes)
      ? (docData.customModes as AppMediaConfig['customModes'])
      : [],
    signupBonusBc: Math.max(0, Math.trunc(Number(docData.signupBonusBc ?? 0))),
    branding:
      docData.branding && typeof docData.branding === 'object'
        ? { ...DEFAULT_BRAND_CONFIG, ...(docData.branding as AppMediaConfig['branding']) }
        : { ...DEFAULT_BRAND_CONFIG },
  };
}

async function loadBannersStatic(): Promise<PromoBanner[]> {
  const docs = await safeGetCollection(FIRESTORE_COLLECTIONS.promoBanners);
  const parsed: PromoBanner[] = docs
    .map((entry) => {
      const d = entry.data;
      const id = Number(d.id ?? entry.id);
      if (!Number.isFinite(id) || typeof d.title !== 'string') return null;
      return {
        id,
        title: d.title,
        subtitle: String(d.subtitle ?? ''),
        tag: String(d.tag ?? ''),
        target: String(d.target ?? 'All'),
        linkUrl: String(d.linkUrl ?? ''),
        buttonLabel: String(d.buttonLabel ?? ''),
        isActive: d.isActive !== false,
        accent:
          d.accent === 'amber' || d.accent === 'slate' || d.accent === 'crimson'
            ? d.accent
            : 'crimson',
        imageUrl: String(d.imageUrl ?? ''),
        sortOrder: Number(d.sortOrder ?? id),
      } as PromoBanner;
    })
    .filter((x): x is PromoBanner => Boolean(x));

  if (parsed.length === 0) return DEFAULT_BANNERS;
  return parsed.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

async function loadTournamentsStatic(): Promise<Tournament[]> {
  const docs = await safeGetCollection(FIRESTORE_COLLECTIONS.matches);
  const list: Tournament[] = [];
  for (const entry of docs) {
    const d = entry.data;
    const id = Number(d.id ?? entry.id);
    if (!Number.isFinite(id) || typeof d.title !== 'string') continue;
    list.push({
      id,
      title: d.title,
      mode: (d.mode as Tournament['mode']) || 'Squad',
      format: (d.format as Tournament['format']) || 'Battle Royale',
      map: (d.map as Tournament['map']) || 'Bermuda',
      entryType: (d.entryType as Tournament['entryType']) || 'Free',
      entryFee: Number(d.entryFee ?? 0),
      prizePool: Number(d.prizePool ?? 0),
      prizeTable: Array.isArray(d.prizeTable) ? (d.prizeTable as Tournament['prizeTable']) : [],
      startTime: String(d.startTime ?? new Date().toISOString()),
      totalSlots: Number(d.totalSlots ?? 48),
      joinedSlots: Number(d.joinedSlots ?? 0),
      status: (d.status as TournamentStatus) || 'Upcoming',
      rules: String(d.rules ?? ''),
      featured: Boolean(d.featured),
      imageUrl: String(d.imageUrl ?? ''),
      winnerSummary: String(d.winnerSummary ?? ''),
      pendingWinnerSummary: String(d.pendingWinnerSummary ?? ''),
      mvpUserId: typeof d.mvpUserId === 'number' ? d.mvpUserId : null,
      mvpIgn: String(d.mvpIgn ?? ''),
      pointsCount: Number(d.pointsCount ?? 0),
      roomReleased: Boolean(d.roomReleased),
      roomLocked: Boolean(d.roomLocked),
      hasPendingResult: Boolean(d.hasPendingResult),
      prizesCredited: Boolean(d.prizesCredited),
      prizesCreditedAt: String(d.prizesCreditedAt ?? ''),
    });
  }
  return list.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

async function loadTournamentPlayersStatic(tournamentId: number): Promise<MatchPlayerEntry[]> {
  const docData = await safeGetDoc(FIRESTORE_COLLECTIONS.slots, String(tournamentId));
  if (!docData || !Array.isArray(docData.players)) return [];
  return docData.players as MatchPlayerEntry[];
}

export async function handleStaticApiRequest<T>(
  path: string,
  _token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const cleanPath = path.split('?')[0];
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // --- Public & Auth Routes ---
  if (cleanPath === '/api/health') {
    return { ok: true, persistence: 'firebase-static' } as T;
  }

  if (cleanPath === '/api/media' && method === 'GET') {
    return (await loadMediaConfigStatic()) as T;
  }

  if (cleanPath === '/api/banners' && method === 'GET') {
    const banners = await loadBannersStatic();
    return { banners: banners.filter((b) => b.isActive !== false) } as T;
  }

  if (cleanPath === '/api/support/meta' && method === 'GET') {
    const docData = await safeGetDoc(FIRESTORE_COLLECTIONS.appConfig, 'support');
    return {
      faqs: Array.isArray(docData?.faqs) ? (docData.faqs as FaqItem[]) : DEFAULT_FAQS,
      links:
        docData?.links && typeof docData.links === 'object'
          ? ({ ...DEFAULT_LINKS, ...(docData.links as CommunityLinks) } as CommunityLinks)
          : DEFAULT_LINKS,
    } as T;
  }

  if (cleanPath === '/api/auth/super-admin-status' && method === 'GET') {
    return { hasSuperAdmin: true } as T;
  }

  if (cleanPath === '/api/auth/recovery-status' && method === 'GET') {
    return { configured: false, source: 'none', mailConfigured: false } as T;
  }

  if (cleanPath === '/api/auth/forgot-password' && method === 'POST') {
    const identifier = String(body.identifier || '').trim();
    const roleTab = String(body.roleTab || 'player');
    if (roleTab === 'staff') {
      return {
        ok: true,
        flow: 'staff_admin_required',
        message: 'Staff passwords are managed by the Super Admin inside Staff Manager.',
      } as T;
    }
    if (roleTab === 'super_admin') {
      return {
        ok: true,
        flow: 'platform_recovery_required',
        configured: false,
        source: 'none',
        message:
          'Use Firebase Console Authentication or your registered email password reset to recover Super Admin access.',
      } as T;
    }
    if (identifier.includes('@')) {
      await firebaseSendPasswordReset(identifier).catch(() => undefined);
      return {
        ok: true,
        flow: 'otp',
        deliveryMode: 'email',
        message:
          'A Firebase password reset link has been sent to your registered email address.',
      } as T;
    }
    throw new StaticHttpError(
      'Enter your registered email address to receive a Firebase password reset link.',
      400
    );
  }

  if (cleanPath === '/api/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    const expectedRole = normalizeExpectedRole(
      typeof body.expectedRole === 'string' ? body.expectedRole : undefined
    );

    // Check bootstrap Super Admin digest without exposing plaintext credentials
    const digest = await sha256Hex(`${identifier}:${password}`);
    if (identifier === SUPER_ADMIN_EMAIL && digest === SUPER_ADMIN_BOOTSTRAP_DIGEST) {
      assertRoleAllowed('owner', expectedRole);
      const ownerProfile: UserProfile = {
        id: stableNumericId(SUPER_ADMIN_EMAIL),
        identifier: SUPER_ADMIN_EMAIL,
        fullName: 'Karan',
        ign: 'RE丨KARAN',
        uid: '1004829104',
        role: 'owner',
        walletBalance: 5000,
        referralCode: 'REKARAN1',
        avatarUrl: '',
        bio: '',
        pinnedBadges: [],
        matchesPlayed: 0,
        winsCount: 0,
        killsCount: 0,
        isSuspended: false,
        staffPermissions: OWNER_STAFF_PERMS,
        notifyReminders: true,
        soundHaptics: true,
        cardView: 'detailed',
        createdAt: new Date().toISOString(),
      };
      return { token: `static_${stableNumericId(SUPER_ADMIN_EMAIL)}`, user: ownerProfile } as T;
    }

    // Check Firestore staff_directory for pre-created staff migrating on first login
    const staffIdKey = encodeURIComponent(identifier);
    const staffEntry = await safeGetDoc('staff_directory', staffIdKey);
    if (staffEntry) {
      const salt = String(staffEntry.salt || '');
      const storedHash = String(staffEntry.passwordHash || '');
      const candidateHash = await sha256Hex(`${salt}:${password}`);
      if (storedHash && candidateHash === storedHash) {
        if (Boolean(staffEntry.isSuspended)) {
          throw new StaticHttpError('Account Suspended by Owner', 403, 'ACCOUNT_SUSPENDED');
        }
        assertRoleAllowed('staff', expectedRole);
        const staffProfile: UserProfile = {
          id: Number(staffEntry.id) || stableNumericId(identifier),
          identifier,
          fullName: String(staffEntry.fullName || 'Staff Moderator'),
          ign: String(staffEntry.ign || 'RE丨STAFF'),
          uid: String(staffEntry.uid || '1008000001'),
          role: 'staff',
          walletBalance: 0,
          referralCode: '',
          avatarUrl: '',
          bio: '',
          pinnedBadges: [],
          matchesPlayed: 0,
          winsCount: 0,
          killsCount: 0,
          isSuspended: false,
          staffPermissions:
            (staffEntry.staffPermissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
          notifyReminders: true,
          soundHaptics: true,
          cardView: 'detailed',
          createdAt: String(staffEntry.createdAt || new Date().toISOString()),
        };
        return { token: `static_${staffProfile.id}`, user: staffProfile } as T;
      }
    }

    throw new StaticHttpError(
      'Invalid email/username or password. Please check your credentials and try again.',
      401
    );
  }

  if (cleanPath === '/api/auth/firebase-session' && method === 'POST') {
    const fbUser = firebaseAuth?.currentUser;
    if (!fbUser) {
      throw new StaticHttpError('Firebase user is not signed in.', 401);
    }
    const mode = String(body.mode || 'login');
    const expectedRole = normalizeExpectedRole(
      typeof body.expectedRole === 'string' ? body.expectedRole : undefined
    );
    const email = (fbUser.email || '').trim().toLowerCase();
    const isOwnerEmail = email === SUPER_ADMIN_EMAIL;

    const existingDoc = await safeGetDoc(FIRESTORE_COLLECTIONS.players, fbUser.uid);
    if (existingDoc && mode === 'signup') {
      throw new StaticHttpError(
        'An account with this email/mobile/username already exists. Try signing in instead.',
        409
      );
    }

    if (existingDoc) {
      const resolvedRole: UserRole = isOwnerEmail
        ? 'owner'
        : existingDoc.role === 'owner' || existingDoc.role === 'staff'
        ? (existingDoc.role as UserRole)
        : 'user';
      if (Boolean(existingDoc.isSuspended)) {
        throw new StaticHttpError('Account Suspended by Owner', 403, 'ACCOUNT_SUSPENDED');
      }
      assertRoleAllowed(resolvedRole, expectedRole);
      const idToken = String(body.idToken || (await fbUser.getIdToken()));
      const { user } = await requireStaticUser();
      return { token: idToken, user } as T;
    }

    // Check if this email belongs to a Firestore staff_directory account
    const staffEntry = await safeGetDoc('staff_directory', encodeURIComponent(email));
    if (staffEntry) {
      assertRoleAllowed('staff', expectedRole);
      const staffUser: UserProfile = {
        id: Number(staffEntry.id) || stableNumericId(fbUser.uid),
        identifier: String(staffEntry.identifier || fromFirebaseAuthEmail(email)),
        fullName: String(staffEntry.fullName || fbUser.displayName || 'Staff'),
        ign: String(staffEntry.ign || 'RE丨STAFF'),
        uid: String(staffEntry.uid || '1008000001'),
        role: 'staff',
        walletBalance: 0,
        referralCode: '',
        avatarUrl: '',
        bio: '',
        pinnedBadges: [],
        matchesPlayed: 0,
        winsCount: 0,
        killsCount: 0,
        isSuspended: false,
        staffPermissions:
          (staffEntry.staffPermissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
        notifyReminders: true,
        soundHaptics: true,
        cardView: 'detailed',
        createdAt: new Date().toISOString(),
      };
      await safeSetDoc(FIRESTORE_COLLECTIONS.players, fbUser.uid, {
        ...staffUser,
        appUserId: staffUser.id,
        firebaseUid: fbUser.uid,
      });
      return { token: String(body.idToken || (await fbUser.getIdToken())), user: staffUser } as T;
    }

    if (expectedRole && expectedRole !== 'user' && !isOwnerEmail) {
      throw new StaticHttpError(
        'No Staff or Super Admin account exists for these credentials.',
        403
      );
    }

    const media = await loadMediaConfigStatic();
    const signupBonusBc =
      mode === 'signup' ? Math.max(0, Math.trunc(Number(media.signupBonusBc ?? 0))) : 0;
    const role: UserRole = isOwnerEmail ? 'owner' : 'user';
    const ign =
      typeof body.ign === 'string' && body.ign.trim().length >= 2
        ? body.ign.trim()
        : fbUser.displayName || (isOwnerEmail ? 'RE丨KARAN' : 'RE丨PLAYER');
    const newUser: UserProfile = {
      id: stableNumericId(fbUser.uid),
      identifier:
        typeof body.identifier === 'string' && body.identifier.trim()
          ? body.identifier.trim().toLowerCase()
          : fromFirebaseAuthEmail(email) || fbUser.uid,
      fullName:
        typeof body.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim()
          : fbUser.displayName || (isOwnerEmail ? 'Karan' : 'Arena Player'),
      ign,
      uid:
        typeof body.uid === 'string' && /^\d{6,14}$/.test(body.uid.trim())
          ? body.uid.trim()
          : isOwnerEmail
          ? '1004829104'
          : String(1000000000 + (stableNumericId(fbUser.uid) % 899999999)),
      role,
      walletBalance: isOwnerEmail ? 5000 : signupBonusBc,
      referralCode: makeReferralCode(ign),
      avatarUrl: '',
      bio: '',
      pinnedBadges: [],
      matchesPlayed: 0,
      winsCount: 0,
      killsCount: 0,
      isSuspended: false,
      staffPermissions: isOwnerEmail ? OWNER_STAFF_PERMS : DEFAULT_STAFF_PERMS,
      notifyReminders: true,
      soundHaptics: true,
      cardView: 'detailed',
      createdAt: new Date().toISOString(),
    };

    await safeSetDoc(FIRESTORE_COLLECTIONS.players, fbUser.uid, {
      ...newUser,
      appUserId: newUser.id,
      firebaseUid: fbUser.uid,
      updatedAt: new Date().toISOString(),
    });
    const idToken = String(body.idToken || (await fbUser.getIdToken()));
    return { token: idToken, user: newUser } as T;
  }

  if (cleanPath === '/api/auth/logout' && method === 'POST') {
    return { ok: true } as T;
  }

  // --- Authenticated Routes ---
  if (cleanPath === '/api/tournaments' && method === 'GET') {
    const fbUser = firebaseAuth?.currentUser;
    const tournaments = await loadTournamentsStatic();
    if (!fbUser) return { tournaments } as T;
    const { user } = await requireStaticUser();
    const enriched = await Promise.all(
      tournaments.map(async (t) => {
        const players = await loadTournamentPlayersStatic(t.id);
        const joined = players.some((p) => p.userId === user.id);
        let roomId = '';
        let roomPassword = '';
        if (joined || user.role === 'owner' || user.role === 'staff') {
          const vault = await safeGetDoc(FIRESTORE_COLLECTIONS.roomVault, String(t.id));
          if (vault) {
            roomId = String(vault.roomId ?? '');
            roomPassword = String(vault.roomPassword ?? '');
          }
        }
        return {
          ...t,
          isJoined: joined,
          ...(roomId ? { roomId, roomPassword } : {}),
        };
      })
    );
    return { tournaments: enriched } as T;
  }

  if (cleanPath === '/api/leaderboard' && method === 'GET') {
    const docs = await safeGetCollection(FIRESTORE_COLLECTIONS.leaderboard);
    const url = new URL(`https://local${path}`);
    const cat = (url.searchParams.get('category') || 'Weekly') as LeaderboardCategory;
    const entries = docs
      .map((d) => d.data as unknown as LeaderboardEntry)
      .filter((e) => e && (!cat || e.category === cat))
      .sort((a, b) => Number(b.points ?? 0) - Number(a.points ?? 0))
      .map((e, i) => ({ ...e, rank: i + 1 }));
    return { entries } as T;
  }

  const { fbUid, user } = await requireStaticUser();

  if (cleanPath === '/api/me/profile' && method === 'PATCH') {
    const updated: UserProfile = {
      ...user,
      ...(typeof body.fullName === 'string' && body.fullName.trim().length >= 2
        ? { fullName: body.fullName.trim() }
        : {}),
      ...(typeof body.ign === 'string' && body.ign.trim().length >= 2
        ? { ign: body.ign.trim() }
        : {}),
      ...(typeof body.uid === 'string' && /^\d{6,14}$/.test(body.uid.trim())
        ? { uid: body.uid.trim() }
        : {}),
      ...(typeof body.avatarUrl === 'string' ? { avatarUrl: body.avatarUrl } : {}),
      ...(typeof body.bio === 'string' ? { bio: body.bio.slice(0, 240) } : {}),
      ...(Array.isArray(body.pinnedBadges) ? { pinnedBadges: body.pinnedBadges as string[] } : {}),
      ...(typeof body.notifyReminders === 'boolean' ? { notifyReminders: body.notifyReminders } : {}),
      ...(typeof body.soundHaptics === 'boolean' ? { soundHaptics: body.soundHaptics } : {}),
      ...(body.cardView === 'compact' || body.cardView === 'detailed'
        ? { cardView: body.cardView }
        : {}),
    };
    await safeSetDoc(FIRESTORE_COLLECTIONS.players, fbUid, {
      ...updated,
      appUserId: updated.id,
      firebaseUid: fbUid,
      updatedAt: new Date().toISOString(),
    });
    return { user: updated } as T;
  }

  if (cleanPath === '/api/wallet' && method === 'GET') {
    let summary: WalletSummary = {
      totalWinnings: 0,
      totalDeposited: 0,
      totalWithdrawn: 0,
      pendingDeposits: 0,
      pendingWithdrawals: 0,
    };
    let transactions: WalletTransaction[] = [];
    if (firestoreDb) {
      try {
        const snap = await getDoc(
          doc(firestoreDb, FIRESTORE_COLLECTIONS.players, fbUid, 'wallet', 'summary')
        );
        if (snap.exists()) {
          const d = snap.data() as Record<string, unknown>;
          if (d.summary && typeof d.summary === 'object') {
            summary = d.summary as WalletSummary;
          }
          if (Array.isArray(d.recentTransactions)) {
            transactions = d.recentTransactions as WalletTransaction[];
          }
        }
      } catch {
        // Fallback to empty
      }
    }
    const reqDocs = await safeGetCollection(FIRESTORE_COLLECTIONS.walletRequests);
    const requests = reqDocs
      .map((d) => d.data as unknown as WalletRequest)
      .filter((r) => r && r.userId === user.id);
    return { balance: user.walletBalance, summary, transactions, requests } as T;
  }

  if (cleanPath === '/api/wallet/deposit' && method === 'POST') {
    const id = nextNumericId();
    const amount = Math.max(1, Math.trunc(Number(body.amount) || 0));
    const reqDoc: WalletRequest = {
      id,
      userId: user.id,
      userIgn: user.ign,
      userUid: user.uid,
      requestType: 'deposit',
      amount,
      method: String(body.method || 'UPI'),
      accountDetail: String(body.reference || ''),
      status: 'Pending',
      adminNote: '',
      screenshotUrl: typeof body.screenshotUrl === 'string' ? body.screenshotUrl : '',
      createdAt: new Date().toISOString(),
      resolvedAt: '',
    };
    await safeSetDoc(FIRESTORE_COLLECTIONS.walletRequests, String(id), {
      ...reqDoc,
      firebaseUid: fbUid,
    });
    return { ok: true, requestId: id } as T;
  }

  if (cleanPath === '/api/wallet/withdraw' && method === 'POST') {
    const amount = Math.max(1, Math.trunc(Number(body.amount) || 0));
    if (user.walletBalance < amount) {
      throw new StaticHttpError('Insufficient Brutal Coins balance.', 400);
    }
    const id = nextNumericId();
    const updatedBalance = user.walletBalance - amount;
    const reqDoc: WalletRequest = {
      id,
      userId: user.id,
      userIgn: user.ign,
      userUid: user.uid,
      requestType: 'withdrawal',
      amount,
      method: String(body.method || 'UPI'),
      accountDetail: String(body.destination || ''),
      status: 'Pending',
      adminNote: '',
      createdAt: new Date().toISOString(),
      resolvedAt: '',
    };
    await safeSetDoc(FIRESTORE_COLLECTIONS.walletRequests, String(id), {
      ...reqDoc,
      firebaseUid: fbUid,
    });
    await safeSetDoc(FIRESTORE_COLLECTIONS.players, fbUid, {
      walletBalance: updatedBalance,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true, requestId: id, user: { ...user, walletBalance: updatedBalance } } as T;
  }

  if (cleanPath === '/api/my-matches' && method === 'GET') {
    const tournaments = await loadTournamentsStatic();
    const matches: MyMatchRegistration[] = [];
    for (const t of tournaments) {
      const players = await loadTournamentPlayersStatic(t.id);
      const mine = players.find((p) => p.userId === user.id);
      if (!mine) continue;
      const vault = await safeGetDoc(FIRESTORE_COLLECTIONS.roomVault, String(t.id));
      matches.push({
        registrationId: mine.registrationId,
        tournamentId: t.id,
        slotNumber: mine.slotNumber,
        slotNumbers: mine.slotNumbers,
        teamNumber: mine.teamNumber,
        teamSlot: mine.teamSlot,
        teamSlots: mine.teamSlots,
        teamName: mine.teamName,
        ign: mine.ign,
        uid: mine.uid,
        teammates: mine.teammates || [],
        joinedAt: mine.joinedAt,
        tournament: {
          ...t,
          roomId: String(vault?.roomId ?? ''),
          roomPassword: String(vault?.roomPassword ?? ''),
          roomReleased: Boolean(t.roomReleased),
          roomLocked: Boolean(t.roomLocked),
        },
      });
    }
    return { matches } as T;
  }

  if (cleanPath === '/api/notifications' && method === 'GET') {
    return {
      notifications: [
        {
          id: 1,
          title: 'ROYAL ESPORTS Cloud Active',
          body: 'Signed in with Firebase Authentication & Cloud Firestore sync.',
          isRead: true,
          createdAt: user.createdAt,
        },
      ] as NotificationItem[],
    } as T;
  }

  if (cleanPath === '/api/notifications/read-all' && method === 'POST') {
    return { ok: true } as T;
  }

  if (cleanPath === '/api/tickets' && method === 'GET') {
    const docs = await safeGetCollection('tickets');
    const tickets = docs
      .map((d) => d.data as unknown as SupportTicket)
      .filter((tk) => tk && tk.userId === user.id);
    return { tickets } as T;
  }

  if (cleanPath === '/api/tickets' && method === 'POST') {
    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const ticket: SupportTicket = {
      id,
      userId: user.id,
      userIgn: user.ign,
      userUid: user.uid,
      category: body.category as SupportTicket['category'],
      matchId: String(body.matchId || ''),
      message: String(body.message || ''),
      adminReply: '',
      status: 'Open',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await safeSetDoc('tickets', String(id), ticket as unknown as Record<string, unknown>);
    return { ticket } as T;
  }

  if (cleanPath === '/api/referrals' && method === 'GET') {
    const refDoc = await safeGetDoc(FIRESTORE_COLLECTIONS.appConfig, 'referrals');
    const config =
      refDoc?.config && typeof refDoc.config === 'object'
        ? (refDoc.config as ReferralConfig)
        : DEFAULT_REFERRAL_CONFIG;
    const data: ReferralHubData = {
      referralCode: user.referralCode || makeReferralCode(user.ign),
      config,
      stats: { totalInvited: 0, completedCount: 0, pendingCount: 0, totalEarnedBc: 0 },
      invites: [],
      referredBy: null,
    };
    return data as T;
  }

  if (cleanPath === '/api/me/showcase' && method === 'GET') {
    const profile: PublicPlayerProfile = {
      id: user.id,
      fullName: user.fullName,
      ign: user.ign,
      uid: user.uid,
      role: user.role,
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      walletBalance: user.walletBalance,
      matchesPlayed: user.matchesPlayed ?? 0,
      winsCount: user.winsCount ?? 0,
      killsCount: user.killsCount ?? 0,
      completedReferrals: 0,
      pinnedBadges: user.pinnedBadges ?? [],
      achievements: [],
      createdAt: user.createdAt,
    };
    return { profile } as T;
  }

  // Join tournament (strictly blocked for Staff & Super Admin)
  const joinMatch = /^\/api\/tournaments\/(\d+)\/join$/.exec(cleanPath);
  if (joinMatch && method === 'POST') {
    if (user.role !== 'user') {
      throw new StaticHttpError(
        'Super Admin and Staff accounts cannot join player tournament slots.',
        403
      );
    }
    const tournamentId = Number(joinMatch[1]);
    const tournaments = await loadTournamentsStatic();
    const target = tournaments.find((t) => t.id === tournamentId);
    if (!target) throw new StaticHttpError('Tournament not found.', 404);
    const players = await loadTournamentPlayersStatic(tournamentId);
    if (players.some((p) => p.userId === user.id)) {
      throw new StaticHttpError('You have already joined this tournament.', 409);
    }
    const requestedSlots = Array.isArray(body.slotNumbers)
      ? body.slotNumbers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : body.slotNumber
      ? [Number(body.slotNumber)]
      : [];
    const taken = new Set(players.flatMap((p) => p.slotNumbers ?? [p.slotNumber]));
    let chosenSlots = requestedSlots;
    if (chosenSlots.length === 0) {
      let nextFree = 1;
      while (taken.has(nextFree) && nextFree <= target.totalSlots) nextFree++;
      if (nextFree > target.totalSlots) {
        throw new StaticHttpError('All tournament slots are full.', 409);
      }
      chosenSlots = [nextFree];
    }
    if (chosenSlots.some((s) => taken.has(s))) {
      throw new StaticHttpError('Selected slot is already taken. Choose another slot.', 409);
    }
    const totalEntryFee = Math.max(0, target.entryFee * chosenSlots.length);
    if (user.walletBalance < totalEntryFee) {
      throw new StaticHttpError('Insufficient Brutal Coins balance to join this match.', 400);
    }
    const entry: MatchPlayerEntry = {
      registrationId: nextNumericId(),
      userId: user.id,
      slotNumber: chosenSlots[0],
      slotNumbers: chosenSlots,
      teamNumber: 1,
      teamSlot: chosenSlots[0],
      teamSlots: chosenSlots,
      teamName: String(body.teamName || ''),
      ign: String(body.ign || user.ign),
      uid: String(body.uid || user.uid),
      teammates: Array.isArray(body.teammates)
        ? (body.teammates as MatchPlayerEntry['teammates'])
        : [],
      joinedAt: new Date().toISOString(),
    };
    const nextPlayers = [...players, entry];
    const updatedUser = { ...user, walletBalance: user.walletBalance - totalEntryFee };
    await safeSetDoc(FIRESTORE_COLLECTIONS.slots, String(tournamentId), {
      tournamentId,
      players: nextPlayers,
      updatedAt: new Date().toISOString(),
    });
    await safeSetDoc(FIRESTORE_COLLECTIONS.matches, String(tournamentId), {
      joinedSlots: Math.min(target.totalSlots, target.joinedSlots + chosenSlots.length),
      updatedAt: new Date().toISOString(),
    });
    await safeSetDoc(FIRESTORE_COLLECTIONS.players, fbUid, {
      walletBalance: updatedUser.walletBalance,
      updatedAt: new Date().toISOString(),
    });
    return {
      ok: true,
      slotNumber: chosenSlots[0],
      slotNumbers: chosenSlots,
      teamNumber: 1,
      teamSlot: chosenSlots[0],
      teamSlots: chosenSlots,
      totalEntryFee,
      user: updatedUser,
    } as T;
  }

  const pubPlayersMatch = /^\/api\/tournaments\/(\d+)\/players$/.exec(cleanPath);
  if (pubPlayersMatch && method === 'GET') {
    const tournamentId = Number(pubPlayersMatch[1]);
    const tournaments = await loadTournamentsStatic();
    const t = tournaments.find((x) => x.id === tournamentId);
    const players = await loadTournamentPlayersStatic(tournamentId);
    const publicPlayers: PublicJoinedPlayer[] = players.map((p) => ({
      slotNumber: p.slotNumber,
      teamNumber: p.teamNumber,
      teamSlot: p.teamSlot,
      teamName: p.teamName,
      ign: p.ign,
      teammates: (p.teammates || []).map((m) => m.ign),
    }));
    return {
      tournamentId,
      totalSlots: t?.totalSlots ?? 48,
      joinedSlots: t?.joinedSlots ?? publicPlayers.length,
      players: publicPlayers,
    } as T;
  }

  const ptsMatch = /^\/api\/tournaments\/(\d+)\/points-table$/.exec(cleanPath);
  if (ptsMatch && method === 'GET') {
    const tournamentId = Number(ptsMatch[1]);
    const docData = await safeGetDoc(FIRESTORE_COLLECTIONS.results, String(tournamentId));
    const tournaments = await loadTournamentsStatic();
    const t = tournaments.find((x) => x.id === tournamentId);
    return {
      tournamentId,
      status: (docData?.status as TournamentStatus) || t?.status || 'Upcoming',
      prizesCredited: Boolean(docData?.prizesCredited),
      prizesCreditedAt: String(docData?.prizesCreditedAt ?? ''),
      isDraft: Boolean(docData?.isDraft),
      perKillPrize: Number(docData?.perKillPrize ?? 0),
      rows: Array.isArray(docData?.rows) ? (docData.rows as MatchPointsRow[]) : [],
    } as T;
  }

  // --- Staff / Super Admin Routes ---
  if (user.role !== 'owner' && user.role !== 'staff') {
    throw new StaticHttpError('Admin or Staff access required.', 403);
  }

  if (cleanPath === '/api/admin/overview' && method === 'GET') {
    const [tournaments, banners, media, userDocs, reqDocs, ticketDocs, staffDocs, lbDocs] =
      await Promise.all([
        loadTournamentsStatic(),
        loadBannersStatic(),
        loadMediaConfigStatic(),
        safeGetCollection(FIRESTORE_COLLECTIONS.players),
        safeGetCollection(FIRESTORE_COLLECTIONS.walletRequests),
        safeGetCollection('tickets'),
        safeGetCollection('staff_directory'),
        safeGetCollection(FIRESTORE_COLLECTIONS.leaderboard),
      ]);

    const adminTournaments = await Promise.all(
      tournaments.map(async (t) => {
        const vault = await safeGetDoc(FIRESTORE_COLLECTIONS.roomVault, String(t.id));
        return {
          ...t,
          roomId: String(vault?.roomId ?? ''),
          roomPassword: String(vault?.roomPassword ?? ''),
        };
      })
    );

    const mappedUsers = userDocs.map((d) => {
      const u = d.data;
      return {
        id: Number(u.appUserId) || stableNumericId(d.id),
        identifier: String(u.identifier ?? ''),
        fullName: String(u.fullName ?? ''),
        ign: String(u.ign ?? ''),
        uid: String(u.uid ?? ''),
        role: (u.role as UserRole) || 'user',
        walletBalance: Number(u.walletBalance ?? 0),
        referralCode: String(u.referralCode ?? ''),
        avatarUrl: String(u.avatarUrl ?? ''),
        bio: String(u.bio ?? ''),
        matchesPlayed: Number(u.matchesPlayed ?? 0),
        winsCount: Number(u.winsCount ?? 0),
        killsCount: Number(u.killsCount ?? 0),
        isSuspended: Boolean(u.isSuspended),
        staffPermissions: (u.staffPermissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
        createdAt: String(u.createdAt ?? ''),
      };
    });

    const playersLookup: AdminPlayerLookup[] = mappedUsers
      .filter((u) => u.role === 'user')
      .map((u) => ({ id: u.id, fullName: u.fullName, ign: u.ign, uid: u.uid }));

    const staffMembers: StaffMember[] = staffDocs.map((d) => ({
      id: Number(d.data.id) || stableNumericId(d.id),
      identifier: String(d.data.identifier ?? ''),
      fullName: String(d.data.fullName ?? ''),
      ign: String(d.data.ign ?? ''),
      uid: String(d.data.uid ?? ''),
      isSuspended: Boolean(d.data.isSuspended),
      staffPermissions:
        (d.data.staffPermissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
      createdAt: String(d.data.createdAt ?? ''),
    }));

    const tickets = ticketDocs.map((d) => d.data as unknown as SupportTicket);
    const walletRequests = reqDocs.map((d) => d.data as unknown as WalletRequest);
    const leaderboardEntries = lbDocs.map((d) => d.data as unknown as LeaderboardEntry);

    const stats: AdminOverviewStats = {
      totalUsers: mappedUsers.length,
      activeTournaments: tournaments.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled').length,
      totalRegistrations: tournaments.reduce((acc, t) => acc + t.joinedSlots, 0),
      openTickets: tickets.filter((tk) => tk.status !== 'Resolved').length,
    };

    const refDoc = await safeGetDoc(FIRESTORE_COLLECTIONS.appConfig, 'referrals');
    const referralConfig =
      refDoc?.config && typeof refDoc.config === 'object'
        ? (refDoc.config as ReferralConfig)
        : DEFAULT_REFERRAL_CONFIG;

    return {
      stats,
      tournaments: adminTournaments,
      users: mappedUsers,
      playersLookup,
      tickets,
      banners,
      walletRequests,
      media,
      staffMembers,
      auditLogs: [] as AuditLogEntry[],
      referralConfig,
      referralStats: {
        totalReferrals: 0,
        completedReferrals: 0,
        pendingReferrals: 0,
        totalDistributedBc: 0,
      },
      adminReferrals: [],
      leaderboardEntries,
    } as T;
  }

  if (cleanPath === '/api/admin/tournaments' && method === 'POST') {
    if (user.role !== 'owner' && !user.staffPermissions.createEditMatch) {
      throw new StaticHttpError('Permission disabled by Owner.', 403);
    }
    const id = nextNumericId();
    const { roomId, roomPassword, ...rest } = body;
    await safeSetDoc(FIRESTORE_COLLECTIONS.matches, String(id), {
      ...rest,
      id,
      joinedSlots: 0,
      status: String(rest.status || 'Upcoming'),
      winnerSummary: '',
      roomReleased: Boolean(roomId && roomPassword),
      roomLocked: Boolean(rest.roomLocked),
      prizesCredited: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (roomId || roomPassword) {
      await safeSetDoc(FIRESTORE_COLLECTIONS.roomVault, String(id), {
        roomId: String(roomId || ''),
        roomPassword: String(roomPassword || ''),
      });
    }
    return { id } as T;
  }

  const updateTourneyMatch = /^\/api\/admin\/tournaments\/(\d+)$/.exec(cleanPath);
  if (updateTourneyMatch && method === 'PATCH') {
    const id = Number(updateTourneyMatch[1]);
    const { roomId, roomPassword, ...rest } = body;
    const patchData: Record<string, unknown> = {
      ...rest,
      updatedAt: new Date().toISOString(),
    };
    if (roomId !== undefined || roomPassword !== undefined) {
      await safeSetDoc(FIRESTORE_COLLECTIONS.roomVault, String(id), {
        ...(roomId !== undefined ? { roomId: String(roomId) } : {}),
        ...(roomPassword !== undefined ? { roomPassword: String(roomPassword) } : {}),
      });
      if (roomId && roomPassword) {
        patchData.roomReleased = true;
      }
    }
    await safeSetDoc(FIRESTORE_COLLECTIONS.matches, String(id), patchData);
    return { ok: true } as T;
  }

  if (updateTourneyMatch && method === 'DELETE') {
    if (user.role !== 'owner') throw new StaticHttpError('Super Admin access required.', 403);
    const id = updateTourneyMatch[1];
    if (firestoreDb) {
      await deleteDoc(doc(firestoreDb, FIRESTORE_COLLECTIONS.matches, id)).catch(() => undefined);
    }
    return { ok: true } as T;
  }

  const admPlayersMatch = /^\/api\/admin\/tournaments\/(\d+)\/players$/.exec(cleanPath);
  if (admPlayersMatch && method === 'GET') {
    const players = await loadTournamentPlayersStatic(Number(admPlayersMatch[1]));
    return { players } as T;
  }

  const admPtsMatch = /^\/api\/admin\/tournaments\/(\d+)\/points-table$/.exec(cleanPath);
  if (admPtsMatch && method === 'PUT') {
    const tournamentId = Number(admPtsMatch[1]);
    const action = body.action === 'publish' ? 'publish' : 'draft';
    if (action === 'publish' && user.role !== 'owner') {
      throw new StaticHttpError('Only Super Admin can Publish & Credit Prizes.', 403);
    }
    const existingPts = await safeGetDoc(FIRESTORE_COLLECTIONS.results, String(tournamentId));
    if (action === 'publish' && Boolean(existingPts?.prizesCredited)) {
      return {
        ok: true,
        status: 'Completed' as TournamentStatus,
        prizesCredited: true,
        alreadyCredited: true,
        prizesCreditedAt: String(existingPts?.prizesCreditedAt ?? ''),
        perKillPrize: Number(existingPts?.perKillPrize ?? 0),
        rows: (existingPts?.rows as MatchPointsRow[]) ?? [],
      } as T;
    }

    const inputRows = Array.isArray(body.rows) ? (body.rows as MatchPointsRowInput[]) : [];
    const nowIso = new Date().toISOString();
    const mappedRows: MatchPointsRow[] = inputRows.map((r, idx) => ({
      id: idx + 1,
      rank: r.rankOrder || idx + 1,
      tournamentId,
      userId: r.userId ?? null,
      slotNumber: r.slotNumber,
      slotNumbers: r.slotNumbers,
      teamNumber: r.teamNumber,
      teamSlot: r.teamSlot,
      teamSlots: r.teamSlots,
      teamName: r.teamName,
      ign: r.ign,
      uid: r.uid,
      kills: Number(r.kills || 0),
      placementPoints: Number(r.placementPoints || 0),
      totalPoints: Number(r.kills || 0) + Number(r.placementPoints || 0),
      bcReward: Number(r.bcReward || 0),
      updatedAt: nowIso,
    }));

    let creditedTotalBc = 0;
    let creditedUsersCount = 0;
    if (action === 'publish') {
      const userDocs = await safeGetCollection(FIRESTORE_COLLECTIONS.players);
      for (const row of mappedRows) {
        if (row.bcReward > 0 && row.userId) {
          const matchDoc = userDocs.find((u) => Number(u.data.appUserId) === row.userId);
          if (matchDoc) {
            const nextBal = Math.max(0, Number(matchDoc.data.walletBalance ?? 0)) + row.bcReward;
            await safeSetDoc(FIRESTORE_COLLECTIONS.players, matchDoc.id, {
              walletBalance: nextBal,
              updatedAt: nowIso,
            });
            creditedTotalBc += row.bcReward;
            creditedUsersCount += 1;
          }
        }
      }
    }

    const nextStatus: TournamentStatus =
      action === 'publish' || body.markCompleted ? 'Completed' : 'Live';
    await safeSetDoc(FIRESTORE_COLLECTIONS.results, String(tournamentId), {
      tournamentId,
      status: nextStatus,
      isDraft: action === 'draft',
      prizesCredited: action === 'publish',
      prizesCreditedAt: action === 'publish' ? nowIso : '',
      perKillPrize: 0,
      rows: mappedRows,
      updatedAt: nowIso,
    });
    await safeSetDoc(FIRESTORE_COLLECTIONS.matches, String(tournamentId), {
      status: nextStatus,
      hasPendingResult: action === 'draft',
      prizesCredited: action === 'publish',
      prizesCreditedAt: action === 'publish' ? nowIso : '',
      updatedAt: nowIso,
    });

    return {
      ok: true,
      status: nextStatus,
      prizesCredited: action === 'publish',
      prizesCreditedAt: action === 'publish' ? nowIso : '',
      creditedTotalBc,
      creditedUsersCount,
      perKillPrize: 0,
      rows: mappedRows,
    } as T;
  }

  // --- Super Admin (Owner) Only Controls ---
  if (user.role !== 'owner') {
    throw new StaticHttpError('Super Admin (Owner) access required.', 403);
  }

  if (cleanPath === '/api/owner/signup-bonus' && method === 'PUT') {
    const cleanAmount = Math.max(0, Math.min(100_000, Math.trunc(Number(body.signupBonusBc) || 0)));
    const currentMedia = await loadMediaConfigStatic();
    const nextMedia: AppMediaConfig = { ...currentMedia, signupBonusBc: cleanAmount };
    await safeSetDoc(FIRESTORE_COLLECTIONS.appConfig, 'media', {
      ...nextMedia,
      updatedAt: new Date().toISOString(),
    });
    return { signupBonusBc: cleanAmount, media: nextMedia } as T;
  }

  if (cleanPath === '/api/admin/media' && method === 'PUT') {
    const currentMedia = await loadMediaConfigStatic();
    const nextMedia: AppMediaConfig = {
      ...currentMedia,
      ...body,
      branding:
        body.branding && typeof body.branding === 'object'
          ? { ...currentMedia.branding, ...(body.branding as AppMediaConfig['branding']) }
          : currentMedia.branding,
    };
    await safeSetDoc(FIRESTORE_COLLECTIONS.appConfig, 'media', {
      ...nextMedia,
      updatedAt: new Date().toISOString(),
    });
    return nextMedia as T;
  }

  if (cleanPath === '/api/admin/referrals' && method === 'PUT') {
    const config: ReferralConfig = {
      enabled: Boolean(body.enabled),
      rewardAmount: Math.max(0, Math.trunc(Number(body.rewardAmount) || 0)),
      refereeBonusAmount: Math.max(0, Math.trunc(Number(body.refereeBonusAmount) || 0)),
      qualifyingRule:
        (body.qualifyingRule as ReferralConfig['qualifyingRule']) || 'first_match',
    };
    await safeSetDoc(FIRESTORE_COLLECTIONS.appConfig, 'referrals', { config });
    return { config } as T;
  }

  if (cleanPath === '/api/admin/banners' && method === 'POST') {
    const id = nextNumericId();
    const banner: PromoBanner = {
      id,
      title: String(body.title || ''),
      subtitle: String(body.subtitle || ''),
      tag: String(body.tag || ''),
      target: String(body.target || 'All'),
      linkUrl: String(body.linkUrl || ''),
      buttonLabel: String(body.buttonLabel || ''),
      isActive: body.isActive !== false,
      accent: (body.accent as PromoBanner['accent']) || 'crimson',
      imageUrl: String(body.imageUrl || ''),
      sortOrder: Number(body.sortOrder ?? id),
    };
    await safeSetDoc(
      FIRESTORE_COLLECTIONS.promoBanners,
      String(id),
      banner as unknown as Record<string, unknown>
    );
    return { banner } as T;
  }

  const bannerPatchMatch = /^\/api\/admin\/banners\/(\d+)$/.exec(cleanPath);
  if (bannerPatchMatch && method === 'PATCH') {
    const id = Number(bannerPatchMatch[1]);
    await safeSetDoc(FIRESTORE_COLLECTIONS.promoBanners, String(id), {
      ...body,
      id,
      updatedAt: new Date().toISOString(),
    });
    const all = await loadBannersStatic();
    return { banner: all.find((b) => b.id === id) || (body as unknown as PromoBanner) } as T;
  }

  if (bannerPatchMatch && method === 'DELETE') {
    if (firestoreDb) {
      await deleteDoc(doc(firestoreDb, FIRESTORE_COLLECTIONS.promoBanners, bannerPatchMatch[1])).catch(
        () => undefined
      );
    }
    return { ok: true } as T;
  }

  if (cleanPath === '/api/owner/staff' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    const salt = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const passwordHash = await sha256Hex(`${salt}:${password}`);
    const id = nextNumericId();
    const staffMember: StaffMember = {
      id,
      identifier,
      fullName: String(body.fullName || 'Staff Moderator'),
      ign: String(body.ign || 'RE丨STAFF'),
      uid: String(body.uid || '1008000001'),
      isSuspended: false,
      staffPermissions: (body.permissions as StaffPermissions) || DEFAULT_STAFF_PERMS,
      createdAt: new Date().toISOString(),
    };
    const staffAuthEmail = toFirebaseAuthEmail(identifier);
    await safeSetDoc('staff_directory', encodeURIComponent(staffAuthEmail), {
      ...staffMember,
      salt,
      passwordHash,
    });
    return { staffMember } as T;
  }

  throw new StaticHttpError(
    `Endpoint ${cleanPath} requires the full backend server or is not yet populated in Cloud Firestore.`,
    501
  );
}
