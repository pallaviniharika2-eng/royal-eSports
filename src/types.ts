export type UserRole = 'user' | 'staff' | 'owner';

export interface StaffPermissions {
  createEditMatch: boolean;
  publishRoom: boolean;
  managePlayers: boolean;
  replyTickets: boolean;
  submitResults: boolean;
}

export type TournamentMode = 'Solo' | 'Duo' | 'Squad';
export type BuiltinTournamentFormat = 'Battle Royale' | 'Clash Squad' | 'Lone Wolf';
export type TournamentFormat = BuiltinTournamentFormat | (string & {});
export type TournamentMap =
  | 'Bermuda'
  | 'Purgatory'
  | 'Kalahari'
  | 'Alpine'
  | 'Nexterra'
  | 'Iron Cage';
export type EntryType = 'Free' | 'Points';
export type TournamentStatus = 'Upcoming' | 'Live' | 'Completed' | 'Cancelled';
export type TicketCategory =
  | 'Room ID Issue'
  | 'Match Result Dispute'
  | 'Account/UID Issue'
  | 'General Help';
export type TicketStatus = 'Open' | 'In Review' | 'Resolved';

export interface UserProfile {
  id: number;
  identifier: string;
  fullName: string;
  ign: string;
  uid: string;
  role: UserRole;
  walletBalance: number;
  referralCode?: string;
  avatarUrl?: string;
  bio?: string;
  pinnedBadges?: string[];
  matchesPlayed?: number;
  winsCount?: number;
  killsCount?: number;
  isSuspended?: boolean;
  staffPermissions: StaffPermissions;
  notifyReminders: boolean;
  soundHaptics: boolean;
  cardView: 'detailed' | 'compact';
  createdAt: string;
}

export type ModeCategoryKey =
  | 'All'
  | 'Battle Royale'
  | 'Clash Squad'
  | 'Lone Wolf'
  | 'Free Entry'
  | (string & {});

export type ModeScoringStyle = 'win' | 'br';

export interface CustomGameMode {
  id: string;
  name: string;
  subtitle: string;
  allowedTypes: TournamentMode[];
  scoringStyle: ModeScoringStyle;
  defaultSlots: number;
  allowAllMaps: boolean;
  imageUrl: string;
  createdAt: string;
}

import type { WhiteLabelBrandConfig } from './config/brand';
export type { WhiteLabelBrandConfig };

export interface AppMediaConfig {
  brandEmblemUrl: string;
  clientBannerUrl?: string;
  modeImages: Record<string, string>;
  customModes?: CustomGameMode[];
  branding?: WhiteLabelBrandConfig;
  signupBonusBc?: number;
}

export interface ClientResetOptions {
  clearMatchesAndResults: boolean;
  clearSampleWalletsAndTransactions: boolean;
  clearLeaderboard: boolean;
  removeDemoPlayers: boolean;
  confirm: string;
}

export interface ClientResetResult {
  ok: boolean;
  deletedTournaments: number;
  deletedRegistrations: number;
  deletedPointsRows: number;
  deletedTransactions: number;
  deletedWalletRequests: number;
  deletedLeaderboardEntries: number;
  deletedDemoPlayers: number;
  resetWalletsCount: number;
  clientCleanMode: boolean;
}

export interface PrizeTier {
  label: string;
  reward: number;
  note?: string;
}

export interface Tournament {
  id: number;
  title: string;
  mode: TournamentMode;
  format: TournamentFormat;
  map: TournamentMap;
  entryType: EntryType;
  entryFee: number;
  prizePool: number;
  prizeTable?: PrizeTier[];
  startTime: string;
  totalSlots: number;
  joinedSlots: number;
  status: TournamentStatus;
  rules: string;
  featured: boolean;
  imageUrl?: string;
  winnerSummary: string;
  pendingWinnerSummary?: string;
  mvpUserId?: number | null;
  mvpIgn?: string;
  pointsCount?: number;
  isJoined?: boolean;
  roomReleased?: boolean;
  roomLocked?: boolean;
  hasPendingResult?: boolean;
  prizesCredited?: boolean;
  prizesCreditedAt?: string;
  roomId?: string;
  roomPassword?: string;
}

export interface AdminPlayerLookup {
  id: number;
  fullName: string;
  ign: string;
  uid: string;
}

export interface PromoBanner {
  id: number;
  title: string;
  subtitle: string;
  tag: string;
  target: string;
  linkUrl?: string;
  buttonLabel?: string;
  isActive?: boolean;
  accent: 'crimson' | 'amber' | 'slate';
  imageUrl?: string;
  sortOrder: number;
}

export interface TeammateEntry {
  ign: string;
  uid: string;
}

export interface MyMatchRegistration {
  registrationId: number;
  tournamentId: number;
  slotNumber: number;
  slotNumbers?: number[];
  teamNumber?: number;
  teamSlot?: number;
  teamSlots?: number[];
  teamName: string;
  ign: string;
  uid: string;
  teammates: TeammateEntry[];
  joinedAt: string;
  tournament: Tournament & {
    roomId: string;
    roomPassword: string;
    roomReleased: boolean;
    roomLocked: boolean;
    hasPendingResult?: boolean;
    prizesCredited?: boolean;
    prizesCreditedAt?: string;
  };
}

export interface WalletTransaction {
  id: number;
  userId: number;
  type: string;
  amount: number;
  description: string;
  status: string;
  createdAt: string;
}

export interface WalletRequest {
  id: number;
  userId: number;
  userIgn?: string;
  userUid?: string;
  requestType: 'deposit' | 'withdrawal';
  amount: number;
  method: string;
  accountDetail: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  adminNote: string;
  screenshotUrl?: string;
  createdAt: string;
  resolvedAt: string;
}

export interface WalletSummary {
  totalWinnings: number;
  totalDeposited: number;
  totalWithdrawn: number;
  pendingDeposits: number;
  pendingWithdrawals: number;
}

export interface SupportTicket {
  id: number;
  userId: number;
  userIgn?: string;
  userUid?: string;
  category: TicketCategory;
  matchId: string;
  message: string;
  adminReply: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface CommunityLinks {
  telegramUrl: string;
  instagramUrl: string;
  whatsappUrl: string;
  discordUrl: string;
  supportEmail: string;
}

export interface AdminOverviewStats {
  totalUsers: number;
  activeTournaments: number;
  totalRegistrations: number;
  openTickets: number;
}

export interface MatchPlayerEntry {
  registrationId: number;
  userId: number;
  slotNumber: number;
  slotNumbers?: number[];
  teamNumber?: number;
  teamSlot?: number;
  teamSlots?: number[];
  teamName: string;
  ign: string;
  uid: string;
  teammates: TeammateEntry[];
  joinedAt: string;
}

export interface StaffMember {
  id: number;
  identifier: string;
  fullName: string;
  ign: string;
  uid: string;
  isSuspended: boolean;
  staffPermissions: StaffPermissions;
  createdAt: string;
}

export interface AuditLogEntry {
  id: number;
  actorId: number;
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt: string;
}

export type ReferralQualifyingRule = 'first_match' | 'paid_match' | 'profile_verified';

export interface ReferralConfig {
  enabled: boolean;
  rewardAmount: number;
  refereeBonusAmount: number;
  qualifyingRule: ReferralQualifyingRule;
}

export interface ReferralInviteItem {
  id: number;
  ign: string;
  maskedUid: string;
  status: 'pending' | 'completed' | 'rejected';
  qualifyingRule: ReferralQualifyingRule;
  rewardAmount: number;
  createdAt: string;
  completedAt: string;
}

export interface ReferralHubData {
  referralCode: string;
  config: ReferralConfig;
  stats: {
    totalInvited: number;
    completedCount: number;
    pendingCount: number;
    totalEarnedBc: number;
  };
  invites: ReferralInviteItem[];
  referredBy: {
    referrerIgn: string;
    status: 'pending' | 'completed' | 'rejected';
    qualifyingRule: ReferralQualifyingRule;
    refereeBonusAmount: number;
  } | null;
}

export interface AdminReferralStats {
  totalReferrals: number;
  completedReferrals: number;
  pendingReferrals: number;
  rejectedReferrals?: number;
  totalDistributedBc: number;
}

export interface AdminReferralRecord {
  id: number;
  referrerId: number;
  referrerIgn: string;
  referrerUid: string;
  referredUserId: number;
  referredIgn: string;
  referredUid: string;
  referralCode: string;
  status: 'pending' | 'completed' | 'rejected';
  qualifyingRule: ReferralQualifyingRule;
  rewardAmount: number;
  refereeBonusAmount: number;
  createdAt: string;
  completedAt: string;
}

export type LeaderboardCategory = 'Weekly' | 'Solo BR' | 'Squad';

export interface LeaderboardEntry {
  id: number;
  rank: number;
  userId: number | null;
  category: LeaderboardCategory;
  playerName: string;
  ign: string;
  teamName: string;
  avatarUrl: string;
  wins: number;
  kills: number;
  points: number;
  bcEarned: number;
  updatedAt: string;
}

export type BadgeTier = 'gold' | 'silver' | 'crimson';

export interface AchievementBadge {
  key: string;
  id?: number;
  title: string;
  description: string;
  category: 'milestone' | 'special';
  tier: BadgeTier;
  unlocked: boolean;
  progress?: string;
  grantedAt?: string;
}

export interface PublicPlayerProfile {
  id: number;
  fullName: string;
  ign: string;
  uid: string;
  role: UserRole;
  avatarUrl: string;
  bio: string;
  walletBalance: number;
  matchesPlayed: number;
  winsCount: number;
  killsCount: number;
  completedReferrals: number;
  pinnedBadges: string[];
  achievements: AchievementBadge[];
  createdAt: string;
}

export interface PublicJoinedPlayer {
  slotNumber: number;
  teamNumber?: number;
  teamSlot?: number;
  teamName: string;
  ign: string;
  teammates: string[];
}

export interface MatchPointsRow {
  id: number;
  rank: number;
  tournamentId: number;
  userId: number | null;
  slotNumber?: number;
  slotNumbers?: number[];
  teamNumber?: number;
  teamSlot?: number;
  teamSlots?: number[];
  teamName: string;
  ign: string;
  uid: string;
  kills: number;
  placementPoints: number;
  totalPoints: number;
  bcReward: number;
  perKillPrize?: number;
  killPrize?: number;
  totalPrize?: number;
  updatedAt: string;
}

export interface MatchPointsRowInput {
  userId?: number | null;
  rankOrder?: number;
  slotNumber?: number;
  slotNumbers?: number[];
  teamNumber?: number;
  teamSlot?: number;
  teamSlots?: number[];
  teamName: string;
  ign: string;
  uid: string;
  kills: number;
  placementPoints: number;
  bcReward: number;
}
