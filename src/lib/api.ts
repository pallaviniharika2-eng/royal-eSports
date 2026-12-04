import {
  AdminOverviewStats,
  AdminPlayerLookup,
  AdminReferralRecord,
  AdminReferralStats,
  AppMediaConfig,
  AuditLogEntry,
  BadgeTier,
  ClientResetOptions,
  ClientResetResult,
  CommunityLinks,
  CustomGameMode,
  FaqItem,
  LeaderboardCategory,
  LeaderboardEntry,
  MatchPlayerEntry,
  MatchPointsRow,
  MatchPointsRowInput,
  ModeScoringStyle,
  MyMatchRegistration,
  NotificationItem,
  PrizeTier,
  PromoBanner,
  PublicJoinedPlayer,
  PublicPlayerProfile,
  ReferralConfig,
  ReferralHubData,
  StaffMember,
  StaffPermissions,
  SupportTicket,
  Tournament,
  TournamentFormat,
  TournamentMap,
  TournamentMode,
  TournamentStatus,
  UserProfile,
  WalletRequest,
  WalletSummary,
  WalletTransaction,
} from '../types';

import emblemImg from '../assets/images/royal_esports_emblem_1796384695042.jpg';
import clientBannerImg from '../assets/images/royal_esports_banner_1796384667839.jpg';
import heroBannerImg from '../assets/images/hero_arena_banner_1795705433593.jpg';
import bermudaImg from '../assets/images/map_bermuda_thumb_1795705433593.jpg';
import purgatoryImg from '../assets/images/map_purgatory_thumb_1795705434632.jpg';
import kalahariImg from '../assets/images/map_kalahari_thumb_1795705435226.jpg';
import avatarSniperImg from '../assets/images/avatar_phantom_sniper_1795771885151.jpg';
import avatarRoninImg from '../assets/images/avatar_cyber_ronin_1795771885171.jpg';
import avatarWolfImg from '../assets/images/avatar_apex_wolf_1795771886392.jpg';
import avatarStrikerImg from '../assets/images/avatar_crimson_striker_1795771886408.jpg';
import heroCharPurpleImg from '../assets/images/hero_char_purple_1795952669419.jpg';
import heroCharCyanImg from '../assets/images/hero_char_cyan_1795952669919.jpg';
import heroCharAmberImg from '../assets/images/hero_char_amber_1795952669983.jpg';

export {
  DEFAULT_BRAND_CONFIG,
  ROLE_ACCESS_POLICY,
  resolveBrandConfig,
  formatCurrencyFullName,
} from '../config/brand';
export type { WhiteLabelBrandConfig } from '../config/brand';
export {
  FIREBASE_CONFIG,
  FIRESTORE_COLLECTIONS,
  firebaseApp,
  firebaseAuth,
  firestoreDb,
  isFirebaseConfigured,
  getFirebaseReadinessState,
  testFirestoreConnection,
} from '../config/firebase';
export {
  OperationType,
  cloudPersistenceService,
  extractFirebaseErrorCode,
  firebaseProvisionMigratedUser,
  firebaseSendPasswordReset,
  firebaseSignIn,
  firebaseSignOut,
  firebaseSignUp,
  firebaseUpdateCurrentPassword,
  getCurrentFirebaseIdToken,
  getFirestoreUserProfile,
  handleFirestoreError,
  normalizeAuthOrCloudError,
  subscribeBanners,
  subscribeToAuthState,
  subscribeTournaments,
  subscribeUserProfile,
  syncBannersAndMediaToFirestore,
  syncMatchDetailsToFirestore,
  syncTournamentsToFirestore,
  syncUserProfileToFirestore,
  syncWalletSummaryToFirestore,
  useFirebaseReadiness,
} from '../services/firebaseService';
import { normalizeAuthOrCloudError } from '../services/firebaseService';
import {
  handleStaticApiRequest,
  isBackendAvailable,
} from '../services/staticFirebaseAdapter';
export { isBackendAvailable };

export const ASSETS = {
  emblem: emblemImg,
  clientBanner: clientBannerImg,
  heroBanner: heroBannerImg,
  bermuda: bermudaImg,
  purgatory: purgatoryImg,
  kalahari: kalahariImg,
  avatarSniper: avatarSniperImg,
  avatarRonin: avatarRoninImg,
  avatarWolf: avatarWolfImg,
  avatarStriker: avatarStrikerImg,
  heroCharPurple: heroCharPurpleImg,
  heroCharCyan: heroCharCyanImg,
  heroCharAmber: heroCharAmberImg,
};

export const PRESET_AVATARS: { id: string; label: string; url: string }[] = [
  { id: 'sniper', label: 'Phantom Sniper', url: ASSETS.avatarSniper },
  { id: 'ronin', label: 'Cyber Ronin', url: ASSETS.avatarRonin },
  { id: 'wolf', label: 'Apex Wolf', url: ASSETS.avatarWolf },
  { id: 'striker', label: 'Obsidian Striker', url: ASSETS.avatarStriker },
];

export const BR_MODES: TournamentMode[] = ['Solo', 'Duo', 'Squad'];
export const CS_MODES: TournamentMode[] = ['Solo', 'Duo', 'Squad'];
export const LONE_WOLF_MODES: TournamentMode[] = ['Solo', 'Duo'];

export const STANDARD_MAPS: TournamentMap[] = [
  'Bermuda',
  'Purgatory',
  'Kalahari',
  'Alpine',
  'Nexterra',
];
export const LONE_WOLF_MAPS: TournamentMap[] = [
  'Iron Cage',
  'Bermuda',
  'Purgatory',
  'Kalahari',
  'Alpine',
  'Nexterra',
];

export const NON_BR_SLOT_COUNTS: Record<TournamentMode, number> = {
  Solo: 2,
  Duo: 4,
  Squad: 8,
};

export function findCustomMode(
  format: TournamentFormat | string | undefined,
  customModes?: CustomGameMode[]
): CustomGameMode | undefined {
  if (!format || !customModes || customModes.length === 0) return undefined;
  const target = format.trim().toLowerCase();
  return customModes.find(
    (m) => m.name.trim().toLowerCase() === target || m.id.trim().toLowerCase() === target
  );
}

export function isBrScoringFormat(
  format: TournamentFormat | string | undefined,
  customModes?: CustomGameMode[]
): boolean {
  if (format === 'Battle Royale') return true;
  if (!format || format === 'Clash Squad' || format === 'Lone Wolf') return false;
  const cm = findCustomMode(format, customModes);
  return cm?.scoringStyle === 'br';
}

export function getModesForFormat(
  format: TournamentFormat,
  customModes?: CustomGameMode[]
): TournamentMode[] {
  if (format === 'Lone Wolf') return LONE_WOLF_MODES;
  if (format === 'Clash Squad') return CS_MODES;
  if (format === 'Battle Royale') return BR_MODES;
  const cm = findCustomMode(format, customModes);
  if (cm && cm.allowedTypes && cm.allowedTypes.length > 0) {
    return cm.allowedTypes;
  }
  return BR_MODES;
}

export function getMapsForFormat(
  format: TournamentFormat,
  customModes?: CustomGameMode[]
): TournamentMap[] {
  if (format === 'Lone Wolf') return LONE_WOLF_MAPS;
  const cm = findCustomMode(format, customModes);
  if (cm?.allowAllMaps) return LONE_WOLF_MAPS;
  return STANDARD_MAPS;
}

export function getDefaultModeForFormat(
  format: TournamentFormat,
  customModes?: CustomGameMode[]
): TournamentMode {
  if (format === 'Lone Wolf') return 'Solo';
  if (format === 'Clash Squad') return 'Squad';
  if (format === 'Battle Royale') return 'Squad';
  const valid = getModesForFormat(format, customModes);
  return valid[0] ?? 'Squad';
}

export function getDefaultMapForFormat(
  format: TournamentFormat,
  customModes?: CustomGameMode[]
): TournamentMap {
  if (format === 'Lone Wolf') return 'Iron Cage';
  const cm = findCustomMode(format, customModes);
  if (cm?.allowAllMaps) return 'Bermuda';
  return 'Bermuda';
}

export function getLockedSlotsForMode(
  format: TournamentFormat,
  mode: TournamentMode,
  customModes?: CustomGameMode[]
): number | null {
  if (format === 'Battle Royale') return null;
  if (format === 'Lone Wolf') {
    return mode === 'Duo' ? NON_BR_SLOT_COUNTS.Duo : NON_BR_SLOT_COUNTS.Solo;
  }
  if (format === 'Clash Squad') {
    return NON_BR_SLOT_COUNTS[mode] ?? NON_BR_SLOT_COUNTS.Squad;
  }
  const cm = findCustomMode(format, customModes);
  if (cm) return null; // Custom modes allow flexible slot counts
  return null;
}

export function getDefaultSlotsForFormat(
  format: TournamentFormat,
  mode: TournamentMode,
  customModes?: CustomGameMode[]
): number {
  const locked = getLockedSlotsForMode(format, mode, customModes);
  if (locked !== null) return locked;
  if (format === 'Battle Royale') return 48;
  const cm = findCustomMode(format, customModes);
  if (cm && cm.defaultSlots >= 2) return cm.defaultSlots;
  return NON_BR_SLOT_COUNTS[mode] ?? 8;
}

export function getTeamSizeForMode(mode?: TournamentMode | string): number {
  if (mode === 'Squad') return 4;
  if (mode === 'Duo') return 2;
  return 1;
}

export function getTeamAndSlotFromNumber(
  slotNumber: number,
  mode?: TournamentMode | string
): { teamNumber: number; teamSlot: number } {
  const safeSlot = Math.max(1, Math.trunc(slotNumber || 1));
  const teamSize = getTeamSizeForMode(mode);
  if (teamSize <= 1) {
    return { teamNumber: 0, teamSlot: safeSlot };
  }
  const teamNumber = Math.floor((safeSlot - 1) / teamSize) + 1;
  const teamSlot = ((safeSlot - 1) % teamSize) + 1;
  return { teamNumber, teamSlot };
}

export function getSlotNumberFromTeamSlot(
  teamNumber: number,
  teamSlot: number,
  mode?: TournamentMode | string
): number {
  const teamSize = getTeamSizeForMode(mode);
  if (teamSize <= 1) {
    return Math.max(1, Math.trunc(teamSlot || 1));
  }
  return (Math.max(1, Math.trunc(teamNumber)) - 1) * teamSize + Math.max(1, Math.trunc(teamSlot));
}

export function formatTeamSlotLabel(
  slotNumber?: number,
  mode?: TournamentMode | string,
  explicitTeamNumber?: number,
  explicitTeamSlot?: number
): string {
  const safeSlot = Math.max(1, Math.trunc(slotNumber || 1));
  const teamSize = getTeamSizeForMode(mode);
  if (teamSize <= 1) {
    return `Slot #${safeSlot}`;
  }
  const computed = getTeamAndSlotFromNumber(safeSlot, mode);
  const teamNum =
    explicitTeamNumber !== undefined && explicitTeamNumber > 0
      ? explicitTeamNumber
      : computed.teamNumber;
  const slotInTeam =
    explicitTeamSlot !== undefined && explicitTeamSlot > 0
      ? explicitTeamSlot
      : computed.teamSlot;
  return `Team ${teamNum} · Slot ${slotInTeam}`;
}

export function formatTeamSlotsLabel(
  slotNumbers?: number[],
  mode?: TournamentMode | string,
  explicitTeamNumber?: number,
  fallbackSlotNumber?: number,
  explicitTeamSlot?: number
): string {
  const normalized = Array.from(
    new Set(
      (slotNumbers ?? [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  ).sort((a, b) => a - b);

  if (normalized.length <= 1) {
    return formatTeamSlotLabel(
      normalized[0] ?? fallbackSlotNumber,
      mode,
      explicitTeamNumber,
      explicitTeamSlot
    );
  }

  const teamSize = getTeamSizeForMode(mode);
  if (teamSize <= 1) {
    return `Slot #${normalized[0]}`;
  }

  const firstComputed = getTeamAndSlotFromNumber(normalized[0], mode);
  const teamNum =
    explicitTeamNumber !== undefined && explicitTeamNumber > 0
      ? explicitTeamNumber
      : firstComputed.teamNumber;
  const teamSlots = normalized.map((s) => getTeamAndSlotFromNumber(s, mode).teamSlot);
  return `Team ${teamNum} · Slots ${teamSlots.join(', ')}`;
}

export function isPerKillTier(tier: { label: string }): boolean {
  return (
    /\b(per[\s-]*kill|each[\s-]*kill|\/\s*kill|kill[\s-]*(prize|bonus|reward))\b/i.test(
      tier.label
    ) ||
    (/kill/i.test(tier.label) && !/\b(most|top)\b/i.test(tier.label))
  );
}

export function getPerKillPrize(
  t: {
    prizeTable?: PrizeTier[];
    format?: TournamentFormat | string;
    prizePool?: number;
  },
  customModes?: CustomGameMode[]
): number {
  if (t.format === 'Clash Squad' || t.format === 'Lone Wolf') {
    return 0;
  }
  const cm = findCustomMode(t.format, customModes);
  if (cm && cm.scoringStyle === 'win') {
    return 0;
  }
  const table = t.prizeTable ?? [];
  const explicit = table.find((p) => isPerKillTier(p));
  if (explicit) {
    return Math.max(0, Math.round(Number(explicit.reward) || 0));
  }
  if (table.length === 0 && isBrScoringFormat(t.format, customModes) && Number(t.prizePool || 0) >= 400) {
    return Math.max(10, Math.round(Number(t.prizePool || 0) / 50));
  }
  return 0;
}

export function getWinPrize(t: {
  prizeTable?: PrizeTier[];
  format?: TournamentFormat | string;
  prizePool?: number;
}): number {
  const table = (t.prizeTable ?? []).filter((p) => !isPerKillTier(p));
  const winnerTier =
    table.find((p) => /#\s*1\b|\bwinner\b|\bbooyah\b/i.test(p.label)) ?? table[0];
  if (winnerTier) {
    return Math.max(0, Math.round(Number(winnerTier.reward) || 0));
  }
  return Math.max(0, Math.round(Number(t.prizePool || 0)));
}

export function getSurvivalPrize(t: {
  prizeTable?: PrizeTier[];
  format?: TournamentFormat | string;
  prizePool?: number;
}): number {
  const nonKill = (t.prizeTable ?? []).filter((p) => !isPerKillTier(p));
  const firstTier =
    nonKill.find((p) => /#\s*1\b|\bbooyah\b|\bsurvival\b|\bwinner\b/i.test(p.label)) ??
    nonKill[0];
  if (firstTier) {
    return Math.max(0, Math.round(Number(firstTier.reward) || 0));
  }
  return Math.max(0, Math.round(Number(t.prizePool || 0)));
}

export function formatModeAndType(
  format?: TournamentFormat | string,
  mode?: TournamentMode | string
): string {
  const safeMode = mode || 'Squad';
  if (format === 'Battle Royale') return `BR • ${safeMode}`;
  if (format === 'Clash Squad') return `CS • ${safeMode}`;
  if (format === 'Lone Wolf') return `Lone Wolf • ${safeMode}`;
  return format ? `${format} • ${safeMode}` : safeMode;
}

export function formatMatchCardBadge(
  format?: TournamentFormat | string,
  mode?: TournamentMode | string,
  map?: TournamentMap | string
): string {
  const safeMode = String(mode || 'Squad').toUpperCase();
  if (format === 'Battle Royale') return `BR • ${safeMode}`;
  if (format === 'Clash Squad') return `CS • ${safeMode}`;
  if (format === 'Lone Wolf') {
    if (map === 'Iron Cage') return 'LONE WOLF • IRON CAGE';
    return `LONE WOLF • ${safeMode}`;
  }
  const safeFormat = String(format || 'CUSTOM').toUpperCase();
  return `${safeFormat} • ${safeMode}`;
}

export type MatchDisplayStatus =
  | 'SLOTS OPEN'
  | 'ROOM LIVE'
  | 'ONGOING'
  | 'RESULT PENDING'
  | 'COMPLETED'
  | 'CANCELLED';

export type MatchTabBucket = 'Upcoming' | 'Ongoing' | 'Result';

export function getMatchStatusInfo(
  t: {
    status: string;
    startTime?: string;
    roomReleased?: boolean;
    roomLocked?: boolean;
    roomId?: string;
    roomPassword?: string;
    hasPendingResult?: boolean;
    pendingWinnerSummary?: string;
  },
  nowMs = Date.now()
): { label: MatchDisplayStatus; badgeClass: string } {
  if (t.status === 'Cancelled') {
    return {
      label: 'CANCELLED',
      badgeClass: 'bg-zinc-800/80 text-zinc-400 border-white/10',
    };
  }
  if (t.status === 'Completed') {
    return {
      label: 'COMPLETED',
      badgeClass: 'bg-white/10 text-zinc-200 border-white/20',
    };
  }
  if (t.hasPendingResult || Boolean(t.pendingWinnerSummary?.trim())) {
    return {
      label: 'RESULT PENDING',
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
    };
  }
  const hasRoomCreds = Boolean(t.roomReleased || (t.roomId && t.roomPassword));
  const startMs = t.startTime ? new Date(t.startTime).getTime() : NaN;
  const hasStartedByTime = !Number.isNaN(startMs) && nowMs >= startMs;

  if (t.roomLocked || hasStartedByTime) {
    return {
      label: 'ONGOING',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
    };
  }
  if (hasRoomCreds) {
    return {
      label: 'ROOM LIVE',
      badgeClass: 'bg-violet-500/20 text-violet-200 border-violet-400/50',
    };
  }
  if (t.status === 'Live') {
    return {
      label: 'ONGOING',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
    };
  }
  return {
    label: 'SLOTS OPEN',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  };
}

export function getMatchTabBucket(
  t: {
    status: string;
    startTime?: string;
    roomReleased?: boolean;
    roomLocked?: boolean;
    roomId?: string;
    roomPassword?: string;
    hasPendingResult?: boolean;
    pendingWinnerSummary?: string;
  },
  nowMs = Date.now()
): MatchTabBucket {
  const statusInfo = getMatchStatusInfo(t, nowMs);
  if (
    statusInfo.label === 'COMPLETED' ||
    statusInfo.label === 'RESULT PENDING' ||
    statusInfo.label === 'CANCELLED'
  ) {
    return 'Result';
  }
  if (statusInfo.label === 'ONGOING') {
    return 'Ongoing';
  }
  return 'Upcoming';
}

export function getMapImage(map: TournamentMap): string {
  switch (map) {
    case 'Bermuda':
      return ASSETS.bermuda;
    case 'Purgatory':
      return ASSETS.purgatory;
    case 'Kalahari':
      return ASSETS.kalahari;
    case 'Alpine':
      return ASSETS.purgatory;
    case 'Nexterra':
      return ASSETS.heroBanner;
    case 'Iron Cage':
      return ASSETS.heroBanner;
    default:
      return ASSETS.bermuda;
  }
}

const IST_OFFSET_MS = 330 * 60_000;
const IST_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export interface IstDateTimeParts {
  date: string; // YYYY-MM-DD in IST
  hour12: number; // 1..12
  minute: number; // 0..59
  period: 'AM' | 'PM';
}

export function getDefaultIstStartTimeIso(): string {
  const targetMs = Date.now() + 60 * 60_000;
  const stepMs = 30 * 60_000;
  const roundedMs = Math.ceil((targetMs + IST_OFFSET_MS) / stepMs) * stepMs - IST_OFFSET_MS;
  return new Date(roundedMs).toISOString();
}

export function isoToIstParts(isoString?: string): IstDateTimeParts {
  const parsed = isoString ? new Date(isoString) : null;
  const validDate =
    parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date(getDefaultIstStartTimeIso());
  const istShifted = new Date(validDate.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istShifted.getUTCDate()).padStart(2, '0');
  const hour24 = istShifted.getUTCHours();
  const minute = istShifted.getUTCMinutes();
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return {
    date: `${year}-${month}-${day}`,
    hour12,
    minute,
    period,
  };
}

export function istPartsToIso(parts: IstDateTimeParts): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts.date.trim());
  if (!match) {
    return getDefaultIstStartTimeIso();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const safeHour12 = Math.min(12, Math.max(1, Math.trunc(parts.hour12) || 12));
  const safeMinute = Math.min(59, Math.max(0, Math.trunc(parts.minute) || 0));
  const hour24 =
    parts.period === 'AM'
      ? safeHour12 === 12
        ? 0
        : safeHour12
      : safeHour12 === 12
      ? 12
      : safeHour12 + 12;
  const utcMs = Date.UTC(year, month - 1, day, hour24, safeMinute, 0, 0) - IST_OFFSET_MS;
  const result = new Date(utcMs);
  return Number.isNaN(result.getTime()) ? getDefaultIstStartTimeIso() : result.toISOString();
}

export function formatMatchTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'TBD';
  const istShifted = new Date(date.getTime() + IST_OFFSET_MS);
  const day = istShifted.getUTCDate();
  const monthName = IST_MONTH_NAMES[istShifted.getUTCMonth()] ?? 'Jan';
  const hour24 = istShifted.getUTCHours();
  const minute = String(istShifted.getUTCMinutes()).padStart(2, '0');
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${day} ${monthName} • ${hour12}:${minute} ${period}`;
}

export function formatMatchCountdown(
  startTimeIso: string,
  status: string,
  nowMs = Date.now(),
  roomLocked = false
): string | null {
  if (status === 'Completed' || status === 'Cancelled') return null;
  const startMs = new Date(startTimeIso).getTime();
  if (Number.isNaN(startMs)) return null;
  const diffMs = startMs - nowMs;
  if (roomLocked || status === 'Live' || diffMs <= 0) return null;

  const totalSeconds = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `Starts in ${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `Starts in ${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `Starts in ${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `Starts in ${seconds}s`;
}

export function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMin = Math.round((Date.now() - date.getTime()) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function triggerTactileFeedback(enabled: boolean) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(14);
    }
  } catch {
    // Ignore vibration unsupported errors
  }
}

export async function compressImageToDataUrl(file: File, maxWidth = 900): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid PNG, JPG, or WebP image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode selected image.'));
      image.src = objectUrl;
    });
    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable to process image.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    if (dataUrl.length > 850_000) {
      return canvas.toDataURL('image/jpeg', 0.62);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function buildWhatsAppSupportUrl(baseUrl: string, ign?: string, uid?: string): string {
  try {
    const parsed = new URL(baseUrl);
    if (
      (parsed.hostname.includes('wa.me') || parsed.hostname.includes('whatsapp.com')) &&
      !parsed.searchParams.has('text') &&
      !parsed.pathname.includes('/channel/')
    ) {
      const text = `Hi ROYAL ESPORTS Support, I need help.${ign ? ` IGN: ${ign}` : ''}${uid ? ` (UID: ${uid})` : ''}`;
      parsed.searchParams.set('text', text);
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    return baseUrl;
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function executeStaticRequest<T>(
  path: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  try {
    return await handleStaticApiRequest<T>(path, token, options);
  } catch (err: unknown) {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string'
        ? (err as { code: string }).code
        : undefined;
    const rawMsg = err instanceof Error ? err.message : String(err || 'Request failed.');
    const message = normalizeAuthOrCloudError(rawMsg);
    if (status === 403 && code === 'ACCOUNT_SUSPENDED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('brutalera:suspended', { detail: { message } }));
    }
    throw new ApiError(message, status, code);
  }
}

async function request<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  if (!(await isBackendAvailable())) {
    return executeStaticRequest<T>(path, token, options);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    throw new ApiError(
      normalizeAuthOrCloudError(
        networkErr,
        'Unable to reach the server. Check your internet connection and try again.'
      ),
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json') && res.status === 404) {
    return executeStaticRequest<T>(path, token, options);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const rawMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : res.status >= 500
        ? 'Server error occurred. Please try again in a moment.'
        : `Request could not be completed (${res.status}).`;
    const message = normalizeAuthOrCloudError(rawMsg);
    const code = typeof data.code === 'string' ? data.code : undefined;
    if (res.status === 403 && code === 'ACCOUNT_SUSPENDED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('brutalera:suspended', { detail: { message } }));
    }
    throw new ApiError(message, res.status, code);
  }
  return data as T;
}

export const api = {
  login: (
    identifier: string,
    password: string,
    expectedRole?: 'player' | 'staff' | 'super_admin' | 'user' | 'owner'
  ) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ identifier, password, ...(expectedRole ? { expectedRole } : {}) }),
    }),

  signup: (payload: {
    identifier: string;
    password: string;
    fullName: string;
    ign: string;
    uid: string;
    referralCode?: string;
  }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/signup', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exchangeFirebaseSession: (
    idToken: string,
    payload?: {
      identifier?: string;
      fullName?: string;
      ign?: string;
      uid?: string;
      referralCode?: string;
      expectedRole?: 'player' | 'staff' | 'super_admin' | 'user' | 'owner';
      mode?: 'signup' | 'login' | 'restore';
    }
  ) =>
    request<{ token: string; user: UserProfile }>('/api/auth/firebase-session', null, {
      method: 'POST',
      body: JSON.stringify({ idToken, ...(payload ?? {}) }),
    }),

  logout: (token: string) =>
    request<{ ok: boolean }>('/api/auth/logout', token, { method: 'POST' }),

  updateProfile: (
    token: string,
    payload: Partial<
      Pick<
        UserProfile,
        | 'fullName'
        | 'ign'
        | 'uid'
        | 'avatarUrl'
        | 'bio'
        | 'pinnedBadges'
        | 'notifyReminders'
        | 'soundHaptics'
        | 'cardView'
      >
    >
  ) =>
    request<{ user: UserProfile }>('/api/me/profile', token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getTournaments: (token: string | null) =>
    request<{ tournaments: Tournament[] }>('/api/tournaments', token),

  getMedia: () => request<AppMediaConfig>('/api/media', null),

  getBanners: () => request<{ banners: PromoBanner[] }>('/api/banners', null),

  joinTournament: (
    token: string,
    tournamentId: number,
    payload: {
      ign: string;
      uid: string;
      teamName?: string;
      teammates?: { ign: string; uid: string }[];
      slotNumber?: number;
      slotNumbers?: number[];
    }
  ) =>
    request<{
      ok: boolean;
      slotNumber: number;
      slotNumbers: number[];
      teamNumber: number;
      teamSlot: number;
      teamSlots: number[];
      totalEntryFee: number;
      user: UserProfile;
    }>(`/api/tournaments/${tournamentId}/join`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyMatches: (token: string) =>
    request<{ matches: MyMatchRegistration[] }>('/api/my-matches', token),

  getWallet: (token: string) =>
    request<{
      balance: number;
      summary: WalletSummary;
      transactions: WalletTransaction[];
      requests: WalletRequest[];
    }>('/api/wallet', token),

  requestDeposit: (
    token: string,
    payload: { amount: number; method: string; reference: string; screenshotUrl?: string }
  ) =>
    request<{ ok: boolean; requestId: number }>('/api/wallet/deposit', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  requestWithdraw: (
    token: string,
    payload: { amount: number; method: string; destination: string }
  ) =>
    request<{ ok: boolean; requestId: number; user: UserProfile }>('/api/wallet/withdraw', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getNotifications: (token: string) =>
    request<{ notifications: NotificationItem[] }>('/api/notifications', token),

  markAllNotificationsRead: (token: string) =>
    request<{ ok: boolean }>('/api/notifications/read-all', token, { method: 'POST' }),

  getSupportMeta: () =>
    request<{ faqs: FaqItem[]; links: CommunityLinks }>('/api/support/meta', null),

  getTickets: (token: string) =>
    request<{ tickets: SupportTicket[] }>('/api/tickets', token),

  createTicket: (
    token: string,
    payload: { category: string; matchId: string; message: string }
  ) =>
    request<{ ticket: SupportTicket }>('/api/tickets', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReferrals: (token: string) => request<ReferralHubData>('/api/referrals', token),

  getLeaderboard: (token: string | null, category: LeaderboardCategory) =>
    request<{ entries: LeaderboardEntry[] }>(
      `/api/leaderboard?category=${encodeURIComponent(category)}`,
      token
    ),

  getPlayerProfile: (token: string, userId: number) =>
    request<{ profile: PublicPlayerProfile }>(`/api/players/${userId}/profile`, token),

  getMyPlayerProfile: (token: string) =>
    request<{ profile: PublicPlayerProfile }>('/api/me/showcase', token),

  getAdminOverview: (token: string) =>
    request<{
      stats: AdminOverviewStats;
      tournaments: (Tournament & {
        roomId: string;
        roomPassword: string;
        pendingWinnerSummary?: string;
      })[];
      users: Omit<UserProfile, 'notifyReminders' | 'soundHaptics' | 'cardView'>[];
      tickets: SupportTicket[];
      banners: PromoBanner[];
      walletRequests: WalletRequest[];
      media: AppMediaConfig;
      staffMembers: StaffMember[];
      auditLogs: AuditLogEntry[];
      playersLookup?: AdminPlayerLookup[];
      referralConfig?: ReferralConfig;
      referralStats?: AdminReferralStats;
      adminReferrals?: AdminReferralRecord[];
      leaderboardEntries?: LeaderboardEntry[];
      customBadges?: {
        id: number;
        userId: number;
        userIgn: string;
        userUid: string;
        badgeKey: string;
        title: string;
        description: string;
        tier: BadgeTier;
        grantedAt: string;
      }[];
    }>('/api/admin/overview', token),

  updateAdminReferrals: (token: string, payload: ReferralConfig) =>
    request<{ config: ReferralConfig }>('/api/admin/referrals', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  resolveAdminReferral: (
    token: string,
    id: number,
    payload: {
      action: 'approve' | 'reject';
      rewardAmount?: number;
      refereeBonusAmount?: number;
      note?: string;
    }
  ) =>
    request<{ ok: boolean }>(`/api/admin/referrals/${id}/resolve`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  grantReferralCoins: (
    token: string,
    payload: { userId: number; amount: number; reason: string }
  ) =>
    request<{ ok: boolean; newBalance: number }>('/api/admin/referrals/grant', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  upsertLeaderboardEntry: (
    token: string,
    payload: {
      id?: number;
      userId?: number | null;
      category: LeaderboardCategory;
      playerName: string;
      ign: string;
      teamName: string;
      wins: number;
      kills: number;
      points: number;
      bcEarned: number;
    }
  ) =>
    request<{ entry: LeaderboardEntry }>('/api/admin/leaderboard', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteLeaderboardEntry: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/leaderboard/${id}`, token, {
      method: 'DELETE',
    }),

  resetLeaderboardCategory: (token: string, category: LeaderboardCategory | 'All') =>
    request<{ ok: boolean }>('/api/admin/leaderboard/reset', token, {
      method: 'POST',
      body: JSON.stringify({ category }),
    }),

  updatePlayerStats: (
    token: string,
    userId: number,
    payload: { matchesPlayed: number; winsCount: number; killsCount: number }
  ) =>
    request<{ ok: boolean }>(`/api/admin/players/${userId}/stats`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  grantCustomBadge: (
    token: string,
    payload: {
      userId: number;
      badgeKey: string;
      title: string;
      description: string;
      tier: BadgeTier;
    }
  ) =>
    request<{ ok: boolean; id: number }>('/api/admin/badges/grant', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revokeCustomBadge: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/badges/${id}`, token, {
      method: 'DELETE',
    }),

  updateAdminMedia: (token: string, payload: Partial<AppMediaConfig>) =>
    request<AppMediaConfig>('/api/admin/media', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateSignupBonus: (token: string, signupBonusBc: number) =>
    request<{ signupBonusBc: number; media: AppMediaConfig }>('/api/owner/signup-bonus', token, {
      method: 'PUT',
      body: JSON.stringify({ signupBonusBc }),
    }),

  createCustomMode: (
    token: string,
    payload: {
      name: string;
      subtitle?: string;
      allowedTypes: TournamentMode[];
      scoringStyle: ModeScoringStyle;
      defaultSlots: number;
      allowAllMaps?: boolean;
      imageUrl?: string;
    }
  ) =>
    request<{ mode: CustomGameMode; media: AppMediaConfig }>('/api/owner/modes', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCustomMode: (
    token: string,
    id: string,
    payload: {
      name?: string;
      subtitle?: string;
      allowedTypes?: TournamentMode[];
      scoringStyle?: ModeScoringStyle;
      defaultSlots?: number;
      allowAllMaps?: boolean;
      imageUrl?: string;
    }
  ) =>
    request<{ mode: CustomGameMode; media: AppMediaConfig }>(
      `/api/owner/modes/${encodeURIComponent(id)}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteCustomMode: (token: string, id: string) =>
    request<{ ok: boolean; media: AppMediaConfig }>(
      `/api/owner/modes/${encodeURIComponent(id)}`,
      token,
      {
        method: 'DELETE',
      }
    ),

  createBanner: (token: string, payload: Omit<PromoBanner, 'id' | 'sortOrder'> & { sortOrder?: number }) =>
    request<{ banner: PromoBanner }>('/api/admin/banners', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBanner: (token: string, id: number, payload: Partial<Omit<PromoBanner, 'id'>>) =>
    request<{ banner: PromoBanner }>(`/api/admin/banners/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteBanner: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/banners/${id}`, token, {
      method: 'DELETE',
    }),

  reorderBanners: (token: string, orderedIds: number[]) =>
    request<{ banners: PromoBanner[] }>('/api/admin/banners/reorder', token, {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  createTournament: (token: string, payload: Record<string, unknown>) =>
    request<{ id: number }>('/api/admin/tournaments', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTournament: (token: string, id: number, payload: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/admin/tournaments/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTournament: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/tournaments/${id}`, token, {
      method: 'DELETE',
    }),

  adjustWallet: (
    token: string,
    payload: {
      userId: number;
      amount: number;
      reason: string;
      tournamentId?: number;
      winnerSummary?: string;
    }
  ) =>
    request<{ ok: boolean; newBalance: number }>('/api/admin/wallet-adjust', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resolveWalletRequest: (
    token: string,
    id: number,
    payload: { action: 'approve' | 'reject'; adminNote?: string }
  ) =>
    request<{ ok: boolean }>(`/api/admin/wallet-requests/${id}/resolve`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTicket: (
    token: string,
    id: number,
    payload: { status: string; adminReply: string }
  ) =>
    request<{ ok: boolean }>(`/api/admin/tickets/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateCommunityLinks: (token: string, payload: CommunityLinks) =>
    request<{ ok: boolean }>('/api/admin/links', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getMatchPlayers: (token: string, tournamentId: number) =>
    request<{ players: MatchPlayerEntry[] }>(
      `/api/admin/tournaments/${tournamentId}/players`,
      token
    ),

  kickMatchPlayer: (token: string, tournamentId: number, regId: number, reason: string) =>
    request<{ ok: boolean }>(`/api/admin/tournaments/${tournamentId}/players/${regId}`, token, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    }),

  assignMatchMvp: (
    token: string,
    tournamentId: number,
    payload: { userId: number; note?: string }
  ) =>
    request<{ ok: boolean; mvpUserId: number; mvpIgn: string }>(
      `/api/admin/tournaments/${tournamentId}/assign-mvp`,
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  submitMatchResults: (
    token: string,
    tournamentId: number,
    payload: {
      summary: string;
      markCompleted: boolean;
      mvpUserId?: number | null;
      mvpNote?: string;
    }
  ) =>
    request<{ ok: boolean }>(`/api/admin/tournaments/${tournamentId}/submit-results`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPublicMatchPlayers: (token: string | null, tournamentId: number) =>
    request<{
      tournamentId: number;
      totalSlots: number;
      joinedSlots: number;
      players: PublicJoinedPlayer[];
    }>(`/api/tournaments/${tournamentId}/players`, token),

  getMatchPointsTable: (token: string | null, tournamentId: number) =>
    request<{
      tournamentId: number;
      status: TournamentStatus;
      prizesCredited?: boolean;
      prizesCreditedAt?: string;
      isDraft?: boolean;
      perKillPrize: number;
      rows: MatchPointsRow[];
    }>(`/api/tournaments/${tournamentId}/points-table`, token),

  saveMatchPointsTable: (
    token: string,
    tournamentId: number,
    payload: {
      rows: MatchPointsRowInput[];
      action?: 'draft' | 'publish';
      syncWinnerSummary?: boolean;
      markCompleted?: boolean;
    }
  ) =>
    request<{
      ok: boolean;
      status?: TournamentStatus;
      prizesCredited?: boolean;
      prizesCreditedAt?: string;
      alreadyCredited?: boolean;
      creditedTotalBc?: number;
      creditedUsersCount?: number;
      perKillPrize: number;
      rows: MatchPointsRow[];
    }>(`/api/admin/tournaments/${tournamentId}/points-table`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createStaff: (
    token: string,
    payload: {
      fullName: string;
      identifier: string;
      password: string;
      ign?: string;
      uid?: string;
      permissions: StaffPermissions;
    }
  ) =>
    request<{ staffMember: StaffMember }>('/api/owner/staff', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStaff: (
    token: string,
    staffId: number,
    payload: { isSuspended?: boolean; permissions?: Partial<StaffPermissions> }
  ) =>
    request<{ staffMember: StaffMember }>(`/api/owner/staff/${staffId}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteStaff: (token: string, staffId: number) =>
    request<{ ok: boolean }>(`/api/owner/staff/${staffId}`, token, {
      method: 'DELETE',
    }),

  clientReset: (token: string, payload: ClientResetOptions) =>
    request<ClientResetResult>('/api/admin/client-reset', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOwnerCredentials: (
    token: string,
    payload: {
      currentPassword: string;
      newIdentifier?: string;
      newPassword?: string;
    }
  ) =>
    request<{ ok: boolean; user: UserProfile }>('/api/owner/credentials', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSuperAdminStatus: () =>
    request<{ hasSuperAdmin: boolean }>('/api/auth/super-admin-status', null),

  setupInitialSuperAdmin: (payload: {
    fullName: string;
    identifier: string;
    password: string;
    ign?: string;
    uid?: string;
  }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/super-admin-setup', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRecoveryStatus: () =>
    request<{
      configured: boolean;
      source: 'env' | 'claimed' | 'none';
      mailConfigured: boolean;
    }>('/api/auth/recovery-status', null),

  forgotPassword: (payload: {
    identifier: string;
    roleTab?: 'player' | 'staff' | 'super_admin';
  }) =>
    request<{
      ok: boolean;
      flow: 'otp' | 'staff_admin_required' | 'platform_recovery_required';
      deliveryMode?: 'email' | 'local_preview';
      previewOtp?: string;
      expiresInMinutes?: number;
      configured?: boolean;
      source?: 'env' | 'claimed' | 'none';
      message: string;
    }>('/api/auth/forgot-password', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPasswordWithOtp: (payload: {
    identifier: string;
    otp: string;
    newPassword: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/auth/reset-password', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setupPlatformRecoveryKey: (recoveryKey: string) =>
    request<{
      ok: boolean;
      configured: boolean;
      source: 'env' | 'claimed' | 'none';
      message: string;
    }>('/api/auth/platform-recovery-setup', null, {
      method: 'POST',
      body: JSON.stringify({ recoveryKey }),
    }),

  recoverSuperAdminPassword: (payload: {
    identifier: string;
    recoveryKey: string;
    newPassword: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/auth/super-admin-recovery/reset', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetStaffPassword: (token: string, staffId: number, newPassword: string) =>
    request<{ ok: boolean }>(`/api/owner/staff/${staffId}/reset-password`, token, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  updatePlatformRecoveryKey: (
    token: string,
    payload: { currentPassword: string; newRecoveryKey: string }
  ) =>
    request<{
      ok: boolean;
      status: {
        configured: boolean;
        source: 'env' | 'claimed' | 'none';
        mailConfigured: boolean;
      };
    }>('/api/owner/platform-recovery-key', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

const KNOWN_INTERNAL_BANNER_TARGETS = new Set([
  'all',
  'battle royale',
  'clash squad',
  'lone wolf',
  'free entry',
  'referrals',
  'leaderboard',
  'support',
]);

export function normalizeExternalLinkUrl(raw?: string): string | null {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/\s/.test(trimmed)) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getSafeBannerExternalHref(banner: {
  linkUrl?: string;
  target?: string;
}): string | null {
  const fromLinkUrl = normalizeExternalLinkUrl(banner.linkUrl);
  if (fromLinkUrl) return fromLinkUrl;

  const target = (banner.target ?? '').trim();
  if (!target || KNOWN_INTERNAL_BANNER_TARGETS.has(target.toLowerCase())) {
    return null;
  }
  if (/^https?:\/\//i.test(target) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(target)) {
    return normalizeExternalLinkUrl(target) || null;
  }
  return null;
}

