import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flame,
  Swords,
  Settings as SettingsIcon,
  Shield,
  Bell,
  X,
  CheckCheck,
  Trophy,
  Gift,
  User as UserIcon,
  Wallet as WalletIcon,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { LeaderboardView } from './components/LeaderboardView';
import { MyMatchesView } from './components/MyMatchesView';
import { ReferralsView } from './components/ReferralsView';
import { ProfileView } from './components/ProfileView';
import { SupportView } from './components/SupportView';
import { SettingsView } from './components/SettingsView';
import { AdminView } from './components/AdminView';
import { WalletView } from './components/WalletView';
import { MobileBottomNav, MobileNavItem } from './components/MobileBottomNav';
import { BrutalCoinIcon } from './components/BrutalCoinIcon';
import { PlayerAvatar } from './components/PlayerAvatar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  api,
  DEFAULT_BRAND_CONFIG,
  firebaseAuth,
  firebaseSignOut,
  firebaseUpdateCurrentPassword,
  formatCurrencyFullName,
  formatRelativeTime,
  getFirestoreUserProfile,
  isBackendAvailable,
  isFirebaseConfigured,
  normalizeAuthOrCloudError,
  resolveBrandConfig,
  subscribeBanners,
  subscribeToAuthState,
  subscribeTournaments,
  subscribeUserProfile,
  syncBannersAndMediaToFirestore,
  syncTournamentsToFirestore,
  syncUserProfileToFirestore,
  syncWalletSummaryToFirestore,
  testFirestoreConnection,
  triggerTactileFeedback,
} from './lib/api';
import {
  AdminOverviewStats,
  AdminPlayerLookup,
  AdminReferralRecord,
  AdminReferralStats,
  AppMediaConfig,
  AuditLogEntry,
  CommunityLinks,
  FaqItem,
  LeaderboardCategory,
  LeaderboardEntry,
  MyMatchRegistration,
  NotificationItem,
  PromoBanner,
  ReferralConfig,
  ReferralHubData,
  StaffMember,
  SupportTicket,
  TeammateEntry,
  TicketCategory,
  TicketStatus,
  Tournament,
  UserProfile,
  WalletRequest,
  WalletSummary,
  WalletTransaction,
} from './types';

type AppSection =
  | 'dashboard'
  | 'leaderboard'
  | 'matches'
  | 'referrals'
  | 'profile'
  | 'wallet'
  | 'support'
  | 'settings'
  | 'admin';

const DEFAULT_MEDIA: AppMediaConfig = {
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
  branding: DEFAULT_BRAND_CONFIG,
  signupBonusBc: 0,
};

const DEFAULT_WALLET_SUMMARY: WalletSummary = {
  totalWinnings: 0,
  totalDeposited: 0,
  totalWithdrawn: 0,
  pendingDeposits: 0,
  pendingWithdrawals: 0,
};

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [authBooting, setAuthBooting] = useState<boolean>(() => isFirebaseConfigured());
  const [firestoreReachable, setFirestoreReachable] = useState<boolean>(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [section, setSection] = useState<AppSection>('dashboard');
  const [dashboardResetKey, setDashboardResetKey] = useState(0);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;
  const firebaseUidRef = useRef<string | null>(null);
  firebaseUidRef.current = firebaseUid;

  // Core data states
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [banners, setBanners] = useState<PromoBanner[]>([]);
  const [mediaConfig, setMediaConfig] = useState<AppMediaConfig>(DEFAULT_MEDIA);
  const [myMatches, setMyMatches] = useState<MyMatchRegistration[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [walletSummary, setWalletSummary] = useState<WalletSummary>(DEFAULT_WALLET_SUMMARY);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [communityLinks, setCommunityLinks] = useState<CommunityLinks>({
    telegramUrl: 'https://t.me/brutalera_esports',
    instagramUrl: 'https://instagram.com/brutalera.gg',
    whatsappUrl: 'https://wa.me/919999999999',
    discordUrl: 'https://discord.gg/brutalera',
    supportEmail: 'support@brutalera.gg',
  });
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [referralData, setReferralData] = useState<ReferralHubData | null>(null);

  // Leaderboard state
  const [leaderboardCategory, setLeaderboardCategory] =
    useState<LeaderboardCategory>('Weekly');
  const leaderboardCategoryRef = useRef<LeaderboardCategory>('Weekly');
  leaderboardCategoryRef.current = leaderboardCategory;
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  // Admin state
  const [adminStats, setAdminStats] = useState<AdminOverviewStats>({
    totalUsers: 0,
    activeTournaments: 0,
    totalRegistrations: 0,
    openTickets: 0,
  });
  const [adminTournaments, setAdminTournaments] = useState<
    (Tournament & { roomId: string; roomPassword: string })[]
  >([]);
  const [adminUsers, setAdminUsers] = useState<
    Omit<UserProfile, 'notifyReminders' | 'soundHaptics' | 'cardView'>[]
  >([]);
  const [adminPlayersLookup, setAdminPlayersLookup] = useState<AdminPlayerLookup[]>([]);
  const [adminTickets, setAdminTickets] = useState<SupportTicket[]>([]);
  const [adminWalletRequests, setAdminWalletRequests] = useState<WalletRequest[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [adminReferralConfig, setAdminReferralConfig] = useState<ReferralConfig | null>(null);
  const [adminReferralStats, setAdminReferralStats] = useState<AdminReferralStats | null>(null);
  const [adminReferrals, setAdminReferrals] = useState<AdminReferralRecord[]>([]);
  const [adminLeaderboardEntries, setAdminLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [recoveryStatus, setRecoveryStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'none';
    mailConfigured: boolean;
  } | null>(null);

  // Loading & UI drawers
  const [loadingData, setLoadingData] = useState(false);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [walletLoading, setWalletLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [initialAdminControlMatchId, setInitialAdminControlMatchId] = useState<number | null>(
    null
  );
  const clearInitialAdminControlMatchId = useCallback(
    () => setInitialAdminControlMatchId(null),
    []
  );
  const [initialAdminDuplicateMatchId, setInitialAdminDuplicateMatchId] = useState<number | null>(
    null
  );
  const clearInitialAdminDuplicateMatchId = useCallback(
    () => setInitialAdminDuplicateMatchId(null),
    []
  );

  const syncWallet = useCallback(async (authToken: string) => {
    setWalletLoading(true);
    try {
      const res = await api.getWallet(authToken);
      setWalletTransactions(res.transactions);
      setWalletRequests(res.requests);
      setWalletSummary(res.summary);
      setUser((prev) => (prev ? { ...prev, walletBalance: res.balance } : prev));
    } finally {
      setWalletLoading(false);
    }
  }, []);

  const syncLeaderboard = useCallback(
    async (authToken: string, category: LeaderboardCategory) => {
      setLoadingLeaderboard(true);
      try {
        const res = await api.getLeaderboard(authToken, category);
        setLeaderboardEntries(res.entries);
      } finally {
        setLoadingLeaderboard(false);
      }
    },
    []
  );

  const loadUserWorkspace = useCallback(
    async (authToken: string, currentUser: UserProfile) => {
      setLoadingData(true);
      setWorkspaceError(null);
      try {
        const [
          tRes,
          bRes,
          mediaRes,
          mRes,
          nRes,
          sMeta,
          tkRes,
          wRes,
          refRes,
          lbRes,
        ] = await Promise.allSettled([
          api.getTournaments(authToken),
          api.getBanners(),
          api.getMedia(),
          api.getMyMatches(authToken),
          api.getNotifications(authToken),
          api.getSupportMeta(),
          api.getTickets(authToken),
          api.getWallet(authToken),
          api.getReferrals(authToken),
          api.getLeaderboard(authToken, leaderboardCategoryRef.current),
        ]);

        if (tRes.status === 'fulfilled') {
          setTournaments(tRes.value.tournaments);
          if (
            isFirebaseConfigured() &&
            (currentUser.role === 'owner' || currentUser.role === 'staff')
          ) {
            void syncTournamentsToFirestore(tRes.value.tournaments);
          }
        } else {
          throw tRes.reason;
        }
        if (bRes.status === 'fulfilled') {
          setBanners(bRes.value.banners);
        }
        if (mediaRes.status === 'fulfilled') setMediaConfig(mediaRes.value);
        if (mRes.status === 'fulfilled') setMyMatches(mRes.value.matches);
        if (nRes.status === 'fulfilled') setNotifications(nRes.value.notifications);
        if (sMeta.status === 'fulfilled') {
          setFaqs(sMeta.value.faqs);
          setCommunityLinks(sMeta.value.links);
        }
        if (tkRes.status === 'fulfilled') setTickets(tkRes.value.tickets);
        if (wRes.status === 'fulfilled') {
          setWalletTransactions(wRes.value.transactions);
          setWalletRequests(wRes.value.requests);
          setWalletSummary(wRes.value.summary);
          setUser((prev) => (prev ? { ...prev, walletBalance: wRes.value.balance } : prev));
          if (isFirebaseConfigured() && firebaseUidRef.current) {
            void syncWalletSummaryToFirestore(
              firebaseUidRef.current,
              wRes.value.balance,
              wRes.value.summary,
              wRes.value.transactions
            );
          }
        }
        if (refRes.status === 'fulfilled') setReferralData(refRes.value);
        if (lbRes.status === 'fulfilled') setLeaderboardEntries(lbRes.value.entries);

        if (isFirebaseConfigured() && firebaseUidRef.current) {
          void syncUserProfileToFirestore(firebaseUidRef.current, currentUser);
        }

        if (currentUser.role === 'owner' || currentUser.role === 'staff') {
          setLoadingAdmin(true);
          try {
            const adm = await api.getAdminOverview(authToken);
            setAdminStats(adm.stats);
            setAdminTournaments(adm.tournaments);
            setAdminUsers(adm.users);
            setAdminPlayersLookup(adm.playersLookup ?? []);
            setAdminTickets(adm.tickets);
            setAdminWalletRequests(adm.walletRequests);
            setStaffMembers(adm.staffMembers ?? []);
            setAuditLogs(adm.auditLogs ?? []);
            setAdminLeaderboardEntries(adm.leaderboardEntries ?? []);
            if (currentUser.role === 'owner') {
              setBanners(adm.banners);
              setMediaConfig(adm.media);
              setAdminReferralConfig(adm.referralConfig ?? null);
              setAdminReferralStats(adm.referralStats ?? null);
              setAdminReferrals(adm.adminReferrals ?? []);
              if (isFirebaseConfigured()) {
                void syncBannersAndMediaToFirestore(adm.banners, adm.media);
              }
              const recStatus = await api.getRecoveryStatus().catch(() => null);
              if (recStatus) {
                setRecoveryStatus(recStatus);
              }
            }
          } finally {
            setLoadingAdmin(false);
          }
        }
      } catch (err) {
        setWorkspaceError(
          normalizeAuthOrCloudError(err, 'Unable to sync tournament data. Tap Retry.')
        );
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  const brand = resolveBrandConfig(mediaConfig.branding);
  const currencyFullLabel = formatCurrencyFullName(brand);

  useEffect(() => {
    let active = true;
    api
      .getMedia()
      .then((res) => {
        if (active) setMediaConfig(res);
      })
      .catch(() => {
        // Keep local DEFAULT_MEDIA fallback cleanly
      });

    if (isFirebaseConfigured()) {
      void testFirestoreConnection().then(async (status) => {
        if (!active) return;
        setFirestoreReachable(status.reachable);
        if (!status.reachable && status.error) {
          const hasLocalServer = await isBackendAvailable().catch(() => false);
          if (active && !hasLocalServer) {
            setCloudNotice(status.error);
          }
        }
      });
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setAuthBooting(false);
      return;
    }

    let active = true;
    const bootTimeout = window.setTimeout(() => {
      if (active) {
        setAuthBooting(false);
      }
    }, 6000);

    const unsubscribe = subscribeToAuthState((fbUser) => {
      if (!active) return;
      window.clearTimeout(bootTimeout);

      if (!fbUser) {
        setFirebaseUid(null);
        setAuthBooting(false);
        return;
      }

      setFirebaseUid(fbUser.uid);

      if (tokenRef.current) {
        setAuthBooting(false);
        return;
      }

      void (async () => {
        try {
          const [idToken, fallbackProfile] = await Promise.all([
            fbUser.getIdToken(),
            getFirestoreUserProfile(fbUser.uid),
          ]);
          const res = await api.exchangeFirebaseSession(idToken, {
            identifier: fallbackProfile?.identifier,
            fullName: fallbackProfile?.fullName ?? fbUser.displayName ?? undefined,
            ign: fallbackProfile?.ign ?? fbUser.displayName ?? undefined,
            uid: fallbackProfile?.uid,
            mode: 'restore',
          });
          if (!active) return;
          setAuthNotice(null);
          setToken(res.token);
          setUser(res.user);
          setSection(
            res.user.role === 'owner' || res.user.role === 'staff' ? 'admin' : 'dashboard'
          );
        } catch (err) {
          if (!active) return;
          await firebaseSignOut().catch(() => undefined);
          setFirebaseUid(null);
          setToken(null);
          setUser(null);
          setAuthNotice(
            normalizeAuthOrCloudError(
              err,
              'Your saved session could not be restored. Please sign in again.'
            )
          );
        } finally {
          if (active) {
            setAuthBooting(false);
          }
        }
      })();
    });

    return () => {
      active = false;
      window.clearTimeout(bootTimeout);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = `${brand.appName} — ${brand.tagline} | Free Fire Esports Tournaments`;
    document.documentElement.style.setProperty('--brand-accent', brand.accentColor);
  }, [brand.appName, brand.tagline, brand.accentColor]);

  useEffect(() => {
    if (token && user) {
      loadUserWorkspace(token, user);
    }
  }, [token, user?.id, loadUserWorkspace]);

  useEffect(() => {
    if (!isFirebaseConfigured() || !firestoreReachable || !token || !user || !firebaseUid) return;

    const onCloudError = (msg: string) => {
      if (msg) setCloudNotice(msg);
    };

    const unsubProfile = subscribeUserProfile(
      firebaseUid,
      (patch) => {
        setUser((prev) => (prev ? { ...prev, ...patch } : prev));
      },
      onCloudError
    );

    const unsubTournaments = subscribeTournaments((patches) => {
      setTournaments((prev) => {
        if (prev.length === 0) return prev;
        const patchMap = new Map<number, Partial<Tournament>>();
        for (const p of patches) {
          if (typeof p.id === 'number') patchMap.set(p.id, p);
        }
        return prev.map((existing) => {
          const patch = patchMap.get(existing.id);
          if (!patch) return existing;
          return {
            ...existing,
            ...patch,
            isJoined: existing.isJoined,
            roomId: existing.roomId,
            roomPassword: existing.roomPassword,
          };
        });
      });
    }, onCloudError);

    const unsubBanners = subscribeBanners((nextBanners) => {
      setBanners(nextBanners);
    }, onCloudError);

    return () => {
      unsubProfile();
      unsubTournaments();
      unsubBanners();
    };
  }, [firestoreReachable, token, user?.id, firebaseUid]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSuspended = (evt: Event) => {
      const detail = (evt as CustomEvent<{ message?: string }>).detail;
      void firebaseSignOut().catch(() => undefined);
      setFirebaseUid(null);
      setToken(null);
      setUser(null);
      setNotifOpen(false);
      setAuthNotice(detail?.message || 'Account Suspended by Owner');
    };
    window.addEventListener('brutalera:suspended', handleSuspended);
    return () => window.removeEventListener('brutalera:suspended', handleSuspended);
  }, []);

  const navigateToSection = useCallback(
    (next: AppSection) => {
      triggerTactileFeedback(Boolean(user?.soundHaptics));
      setNotifOpen(false);
      const isMgmt = user?.role === 'owner' || user?.role === 'staff';
      const resolvedNext: AppSection =
        isMgmt && (next === 'matches' || next === 'wallet' || next === 'referrals')
          ? 'admin'
          : next;
      if (resolvedNext === 'dashboard') {
        setDashboardResetKey((prev) => prev + 1);
      }
      setSection(resolvedNext);
      if (resolvedNext === 'wallet' && token && !isMgmt) {
        void syncWallet(token);
      }
      if (resolvedNext === 'leaderboard' && token) {
        void syncLeaderboard(token, leaderboardCategory);
      }
      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0);
      }
    },
    [user?.soundHaptics, user?.role, token, syncWallet, syncLeaderboard, leaderboardCategory]
  );

  const handleChangeLeaderboardCategory = async (cat: LeaderboardCategory) => {
    setLeaderboardCategory(cat);
    if (token) {
      await syncLeaderboard(token, cat);
    }
  };

  const handleAuthenticated = (
    newToken: string,
    loggedInUser: UserProfile,
    fbUid?: string
  ) => {
    setAuthNotice(null);
    setCloudNotice(null);
    if (fbUid) {
      setFirebaseUid(fbUid);
    }
    setToken(newToken);
    setUser(loggedInUser);
    setSection(loggedInUser.role === 'owner' || loggedInUser.role === 'staff' ? 'admin' : 'dashboard');
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await api.logout(token);
      } catch {
        // Proceed with client state clear
      }
    }
    await firebaseSignOut().catch(() => undefined);
    setFirebaseUid(null);
    setAuthNotice(null);
    setCloudNotice(null);
    setToken(null);
    setUser(null);
    setRecoveryStatus(null);
    setNotifOpen(false);
  };

  const refreshAll = async () => {
    if (!token || !user) return;
    await loadUserWorkspace(token, user);
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    triggerTactileFeedback(Boolean(user?.soundHaptics));
    await api.markAllNotificationsRead(token);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleNotificationClick = (n: NotificationItem) => {
    triggerTactileFeedback(Boolean(user?.soundHaptics));
    setNotifications((prev) =>
      prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
    );
    setNotifOpen(false);
    const text = `${n.title} ${n.body}`.toLowerCase();
    if (user?.role === 'owner' || user?.role === 'staff') {
      if (text.includes('leaderboard') || text.includes('rank')) {
        navigateToSection('leaderboard');
      } else if (text.includes('profile')) {
        navigateToSection('profile');
      } else {
        navigateToSection('admin');
      }
      return;
    }
    if (
      text.includes('mvp') ||
      text.includes('badge') ||
      text.includes('achievement') ||
      text.includes('trophy')
    ) {
      navigateToSection('profile');
    } else if (
      text.includes('wallet') ||
      text.includes('pts') ||
      text.includes('bc') ||
      text.includes('brutal coin') ||
      text.includes('reward') ||
      text.includes('prize') ||
      text.includes('deposit') ||
      text.includes('withdrawal')
    ) {
      navigateToSection('wallet');
    } else if (text.includes('referral') || text.includes('invite')) {
      navigateToSection('referrals');
    } else if (text.includes('leaderboard') || text.includes('rank')) {
      navigateToSection('leaderboard');
    } else if (text.includes('ticket') || text.includes('support') || text.includes('reply')) {
      navigateToSection('support');
    } else {
      navigateToSection('matches');
    }
  };

  const handleJoinSubmit = async (
    tournamentId: number,
    payload: {
      ign: string;
      uid: string;
      teamName?: string;
      teammates?: TeammateEntry[];
      slotNumber?: number;
      slotNumbers?: number[];
    }
  ) => {
    if (!token) return;
    const res = await api.joinTournament(token, tournamentId, payload);
    setUser(res.user);
    await loadUserWorkspace(token, res.user);
  };

  const handleSaveProfile = async (
    patch: Partial<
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
  ) => {
    if (!token) return;
    const res = await api.updateProfile(token, patch);
    setUser(res.user);
    await loadUserWorkspace(token, res.user);
  };

  const handleCreateTicket = async (payload: {
    category: TicketCategory;
    matchId: string;
    message: string;
  }) => {
    if (!token) return;
    const res = await api.createTicket(token, payload);
    setTickets((prev) => [res.ticket, ...prev]);
    if (user?.role === 'owner' || user?.role === 'staff') {
      await refreshAll();
    }
  };

  if (authBooting) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center px-6">
        <div className="text-center space-y-3">
          <div className="h-10 w-10 mx-auto rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
          <p className="font-display text-xl font-bold tracking-wide uppercase text-white">
            {brand.appName}
          </p>
          <p className="text-xs text-zinc-400">Restoring your session...</p>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        initialNotice={authNotice}
        mediaConfig={mediaConfig}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isConsoleUser = user.role === 'owner' || user.role === 'staff';
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const desktopNavItems: {
    id: AppSection;
    label: string;
  }[] = isConsoleUser
    ? [
        { id: 'admin', label: user.role === 'owner' ? 'Super Admin Console' : 'Staff Console' },
        { id: 'dashboard', label: 'Arena' },
        { id: 'leaderboard', label: 'Leaderboard' },
        { id: 'settings', label: 'Settings' },
      ]
    : [
        { id: 'dashboard', label: 'Arena' },
        { id: 'leaderboard', label: 'Leaderboard' },
        { id: 'matches', label: 'My Matches' },
        { id: 'referrals', label: 'Refer & Earn' },
      ];

  const mobileNavItems: MobileNavItem<AppSection>[] = isConsoleUser
    ? [
        { id: 'admin', label: 'Console', icon: Shield },
        { id: 'dashboard', label: 'Arena', icon: Flame },
        { id: 'leaderboard', label: 'Ranks', icon: Trophy },
        { id: 'settings', label: 'Settings', icon: SettingsIcon },
        { id: 'profile', label: 'Profile', icon: UserIcon },
      ]
    : [
        { id: 'dashboard', label: 'Arena', icon: Flame },
        { id: 'leaderboard', label: 'Ranks', icon: Trophy },
        { id: 'matches', label: 'Matches', icon: Swords },
        { id: 'wallet', label: 'Wallet', icon: WalletIcon },
        { id: 'profile', label: 'Profile', icon: UserIcon },
      ];

  const mobileActiveId: AppSection = isConsoleUser
    ? section === 'dashboard' ||
      section === 'leaderboard' ||
      section === 'settings' ||
      section === 'profile'
      ? section
      : 'admin'
    : section === 'leaderboard' ||
      section === 'matches' ||
      section === 'wallet' ||
      section === 'profile'
    ? section
    : 'dashboard';

  return (
    <div className="min-h-screen obsidian-purple-backdrop text-zinc-100 flex flex-col">
      {/* Sticky Obsidian-Purple 3-Zone Header */}
      <header className="sticky top-0 z-30 h-16 bg-[#070709]/[0.96] border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          {/* Left: Account / Profile Circle + Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setSection('profile');
                if (typeof window !== 'undefined') {
                  window.scrollTo(0, 0);
                }
              }}
              aria-label="Open Player Profile"
              className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer bg-[#111116] hover:bg-white/10 border border-white/15 transition-colors overflow-hidden"
            >
              {user.avatarUrl ? (
                <PlayerAvatar
                  src={user.avatarUrl}
                  name={user.ign}
                  sizeClass="h-9 w-9"
                  roundedClass="rounded-full"
                  textClass="text-xs"
                />
              ) : (
                <UserIcon className="h-4 w-4 text-white pointer-events-none" />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateToSection('dashboard')}
              className="hidden md:flex items-center gap-2 whitespace-nowrap text-left cursor-pointer active:scale-[0.97] transition-transform"
            >
              <span className="font-display text-xl font-extrabold tracking-wide text-white uppercase">
                {brand.appName}
              </span>
            </button>
          </div>

          {/* Center: Mobile Wordmark OR Desktop Nav */}
          <button
            type="button"
            onClick={() => navigateToSection('dashboard')}
            className="md:hidden font-display text-lg font-extrabold tracking-wide text-white uppercase cursor-pointer"
          >
            {brand.appName}
          </button>

          <nav className="hidden md:flex items-center gap-5" aria-label="Primary navigation">
            {desktopNavItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToSection(item.id)}
                  className={`py-2 px-1 text-sm font-semibold transition-all whitespace-nowrap shrink-0 border-b-2 cursor-pointer active:scale-[0.97] ${
                    active
                      ? 'text-white border-[#7C3AED]'
                      : 'text-zinc-400 border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Balance Quick Pill (players only) + Install Button + Sleek Action Capsule */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" appName={brand.appName} />
            {!isConsoleUser && (
              <button
                type="button"
                onClick={() => navigateToSection('wallet')}
                aria-label={`Open ${currencyFullLabel} Wallet`}
                className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-violet-400/35 items-center gap-1.5 text-xs font-mono font-bold text-violet-200 tabular-nums whitespace-nowrap shrink-0 transition-all cursor-pointer active:scale-95"
              >
                <BrutalCoinIcon className="h-4 w-4 shrink-0" />
                <span>{user.walletBalance.toLocaleString()} {brand.currencySymbol}</span>
              </button>
            )}

            <div className="h-10 px-1.5 rounded-full bg-white/[0.06] border border-white/15 flex items-center gap-1">
              {!isConsoleUser && (
                <button
                  type="button"
                  onClick={() => navigateToSection('referrals')}
                  aria-label="Open Refer and Earn"
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    section === 'referrals'
                      ? 'bg-[#7C3AED] text-white'
                      : 'text-zinc-200 hover:bg-white/[0.08]'
                  }`}
                >
                  <Gift className="h-4 w-4" />
                </button>
              )}

              {isConsoleUser && (
                <button
                  type="button"
                  onClick={() => navigateToSection('admin')}
                  aria-label="Open Console"
                  className={`md:hidden h-8 w-8 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    section === 'admin'
                      ? 'bg-[#7C3AED] text-white'
                      : 'text-zinc-200 hover:bg-white/[0.08]'
                  }`}
                >
                  <Shield className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateToSection('settings')}
                aria-label="Open Settings"
                className={`hidden sm:flex h-8 w-8 rounded-full items-center justify-center transition-all cursor-pointer active:scale-95 ${
                  section === 'settings'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-zinc-200 hover:bg-white/[0.08]'
                }`}
              >
                <SettingsIcon className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerTactileFeedback(user.soundHaptics);
                  setNotifOpen((prev) => !prev);
                }}
                aria-label="Open Notifications"
                className="relative h-8 w-8 rounded-full flex items-center justify-center text-zinc-200 hover:bg-white/[0.08] transition-all cursor-pointer active:scale-95"
              >
                <Bell className="h-4 w-4 shrink-0" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-[#7C3AED] text-[10px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-12">
        {cloudNotice && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-amber-400/35 bg-[#171209] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-100"
          >
            <span>{cloudNotice}</span>
            <button
              type="button"
              onClick={() => setCloudNotice(null)}
              aria-label="Dismiss notice"
              className="text-amber-200 hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {workspaceError && (
          <div className="mb-5 rounded-xl border border-white/30 bg-[#111113] px-4 py-3 flex items-center justify-between gap-3 text-sm text-zinc-100">
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-white hover:bg-zinc-200 text-xs font-semibold text-black shrink-0 cursor-pointer active:scale-95"
            >
              Retry
            </button>
          </div>
        )}

        {section === 'dashboard' && (
          <DashboardView
            user={user}
            tournaments={tournaments}
            banners={banners}
            mediaConfig={mediaConfig}
            loading={loadingData}
            resetModeSignal={dashboardResetKey}
            onGoToMyMatches={() => navigateToSection('matches')}
            onGoToSupport={() => navigateToSection('support')}
            onGoToReferrals={() => navigateToSection(isConsoleUser ? 'admin' : 'referrals')}
            onGoToLeaderboard={() => navigateToSection('leaderboard')}
            onLoadJoinedPlayers={async (tournamentId) => {
              const res = await api.getPublicMatchPlayers(token, tournamentId);
              return res.players;
            }}
            onLoadPointsTable={async (tournamentId) => {
              const res = await api.getMatchPointsTable(token, tournamentId);
              return res.rows;
            }}
            onJoinSubmit={handleJoinSubmit}
          />
        )}

        {section === 'leaderboard' && (
          <LeaderboardView
            category={leaderboardCategory}
            entries={leaderboardEntries}
            branding={brand}
            loading={loadingLeaderboard || (loadingData && leaderboardEntries.length === 0)}
            soundHaptics={user.soundHaptics}
            onChangeCategory={handleChangeLeaderboardCategory}
          />
        )}

        {section === 'matches' && !isConsoleUser && (
          <MyMatchesView
            matches={myMatches}
            customModes={mediaConfig.customModes}
            modeImages={mediaConfig.modeImages}
            brandEmblemUrl={mediaConfig.brandEmblemUrl}
            branding={brand}
            loading={loadingData}
            soundHaptics={user.soundHaptics}
            onBrowseTournaments={() => navigateToSection('dashboard')}
            onLoadJoinedPlayers={async (tournamentId) => {
              const res = await api.getPublicMatchPlayers(token, tournamentId);
              return res.players;
            }}
            onLoadPointsTable={async (tournamentId) => {
              const res = await api.getMatchPointsTable(token, tournamentId);
              return res.rows;
            }}
          />
        )}

        {section === 'referrals' && !isConsoleUser && (
          <ReferralsView
            data={referralData}
            branding={brand}
            loading={loadingData}
            soundHaptics={user.soundHaptics}
            onOpenWallet={() => navigateToSection('wallet')}
            onBrowseMatches={() => navigateToSection('dashboard')}
          />
        )}

        {section === 'profile' && (
          <ProfileView
            token={token}
            user={user}
            branding={brand}
            onSaveProfile={handleSaveProfile}
            onOpenReferrals={() => navigateToSection('referrals')}
            onOpenWallet={() => navigateToSection('wallet')}
            onOpenSettings={() => navigateToSection('settings')}
            onOpenSupport={() => navigateToSection('support')}
            onOpenAdmin={isConsoleUser ? () => navigateToSection('admin') : undefined}
            onLogout={handleLogout}
          />
        )}

        {section === 'wallet' && !isConsoleUser && (
          <WalletView
            balance={user.walletBalance}
            userIgn={user.ign}
            userUid={user.uid}
            summary={walletSummary}
            transactions={walletTransactions}
            requests={walletRequests}
            branding={brand}
            loading={walletLoading}
            soundHaptics={user.soundHaptics}
            onRefresh={() => syncWallet(token)}
            onGoToMatches={() => navigateToSection('matches')}
            onGoToReferrals={() => navigateToSection('referrals')}
            onRequestDeposit={async (payload) => {
              await api.requestDeposit(token, payload);
              await refreshAll();
            }}
            onRequestWithdraw={async (payload) => {
              const res = await api.requestWithdraw(token, payload);
              setUser(res.user);
              await refreshAll();
            }}
          />
        )}

        {section === 'support' && (
          <SupportView
            faqs={faqs}
            links={communityLinks}
            tickets={tickets}
            soundHaptics={user.soundHaptics}
            appName={brand.appName}
            userIgn={user.ign}
            userUid={user.uid}
            onBackToSettings={() => navigateToSection('settings')}
            onCreateTicket={handleCreateTicket}
          />
        )}

        {section === 'settings' && (
          <SettingsView
            user={user}
            links={communityLinks}
            branding={brand}
            onSaveProfile={handleSaveProfile}
            onOpenWallet={isConsoleUser ? undefined : () => navigateToSection('wallet')}
            onOpenConsole={isConsoleUser ? () => navigateToSection('admin') : undefined}
            onOpenSupport={() => navigateToSection('support')}
            onLogout={handleLogout}
          />
        )}

        {section === 'admin' && isConsoleUser && (
          <AdminView
            currentUser={user}
            stats={adminStats}
            tournaments={adminTournaments}
            banners={banners}
            users={adminUsers}
            playersLookup={adminPlayersLookup}
            tickets={adminTickets}
            walletRequests={adminWalletRequests}
            staffMembers={staffMembers}
            auditLogs={auditLogs}
            media={mediaConfig}
            links={communityLinks}
            loading={loadingAdmin}
            onCreateTournament={async (payload) => {
              await api.createTournament(token, payload);
              await refreshAll();
            }}
            onUpdateTournament={async (id, payload) => {
              await api.updateTournament(token, id, payload);
              await refreshAll();
            }}
            onDeleteTournament={async (id) => {
              await api.deleteTournament(token, id);
              await refreshAll();
            }}
            onGetMatchPlayers={async (tournamentId) => {
              const res = await api.getMatchPlayers(token, tournamentId);
              return res.players;
            }}
            onKickMatchPlayer={async (tournamentId, regId, reason) => {
              await api.kickMatchPlayer(token, tournamentId, regId, reason);
              await refreshAll();
            }}
            onSubmitMatchResults={async (tournamentId, payload) => {
              await api.submitMatchResults(token, tournamentId, payload);
              await refreshAll();
            }}
            onAssignMatchMvp={async (tournamentId, payload) => {
              await api.assignMatchMvp(token, tournamentId, payload);
              await refreshAll();
            }}
            onLoadPointsTable={async (tournamentId) => {
              const res = await api.getMatchPointsTable(token, tournamentId);
              return res.rows;
            }}
            onSavePointsTable={async (tournamentId, payload) => {
              const res = await api.saveMatchPointsTable(token, tournamentId, payload);
              await refreshAll();
              return res;
            }}
            onCreateBanner={async (payload) => {
              await api.createBanner(token, payload);
              await refreshAll();
            }}
            onUpdateBanner={async (id, payload) => {
              await api.updateBanner(token, id, payload);
              await refreshAll();
            }}
            onDeleteBanner={async (id) => {
              await api.deleteBanner(token, id);
              await refreshAll();
            }}
            onReorderBanners={async (orderedIds) => {
              const res = await api.reorderBanners(token, orderedIds);
              setBanners(res.banners);
            }}
            onUpdateMedia={async (payload) => {
              const updated = await api.updateAdminMedia(token, payload);
              setMediaConfig(updated);
            }}
            onCreateCustomMode={async (payload) => {
              const res = await api.createCustomMode(token, payload);
              setMediaConfig(res.media);
            }}
            onUpdateCustomMode={async (id, payload) => {
              const res = await api.updateCustomMode(token, id, payload);
              setMediaConfig(res.media);
              await refreshAll();
            }}
            onDeleteCustomMode={async (id) => {
              const res = await api.deleteCustomMode(token, id);
              setMediaConfig(res.media);
            }}
            onAdjustWallet={async (payload) => {
              const res = await api.adjustWallet(token, payload);
              if (payload.userId === user.id) {
                setUser((prev) => (prev ? { ...prev, walletBalance: res.newBalance } : prev));
              }
              await refreshAll();
            }}
            onResolveWalletRequest={async (id, payload) => {
              await api.resolveWalletRequest(token, id, payload);
              await refreshAll();
            }}
            onUpdateTicket={async (id, payload: { status: TicketStatus; adminReply: string }) => {
              await api.updateTicket(token, id, payload);
              await refreshAll();
            }}
            onUpdateLinks={async (nextLinks) => {
              await api.updateCommunityLinks(token, nextLinks);
              setCommunityLinks(nextLinks);
            }}
            onCreateStaff={async (payload) => {
              await api.createStaff(token, payload);
              await refreshAll();
            }}
            onUpdateStaff={async (staffId, payload) => {
              await api.updateStaff(token, staffId, payload);
              await refreshAll();
            }}
            onDeleteStaff={async (staffId) => {
              await api.deleteStaff(token, staffId);
              await refreshAll();
            }}
            referralConfig={adminReferralConfig}
            referralStats={adminReferralStats}
            adminReferrals={adminReferrals}
            leaderboardEntries={adminLeaderboardEntries}
            onUpdateReferralConfig={async (payload) => {
              const res = await api.updateAdminReferrals(token, payload);
              setAdminReferralConfig(res.config);
              await refreshAll();
            }}
            onUpdateSignupBonus={
              user.role === 'owner'
                ? async (signupBonusBc) => {
                    const res = await api.updateSignupBonus(token, signupBonusBc);
                    setMediaConfig(res.media);
                    if (isFirebaseConfigured()) {
                      void syncBannersAndMediaToFirestore(banners, res.media);
                    }
                  }
                : undefined
            }
            onResolveReferral={async (id, payload) => {
              await api.resolveAdminReferral(token, id, payload);
              await refreshAll();
            }}
            onGrantReferralCoins={async (payload) => {
              const res = await api.grantReferralCoins(token, payload);
              if (payload.userId === user.id) {
                setUser((prev) => (prev ? { ...prev, walletBalance: res.newBalance } : prev));
              }
              await refreshAll();
            }}
            onUpsertLeaderboard={async (payload) => {
              await api.upsertLeaderboardEntry(token, payload);
              await refreshAll();
            }}
            onDeleteLeaderboard={async (id) => {
              await api.deleteLeaderboardEntry(token, id);
              await refreshAll();
            }}
            onResetLeaderboard={async (category) => {
              await api.resetLeaderboardCategory(token, category);
              await refreshAll();
            }}
            onClientReset={
              user.role === 'owner'
                ? async (payload) => {
                    const res = await api.clientReset(token, payload);
                    await refreshAll();
                    return res;
                  }
                : undefined
            }
            initialControlMatchId={initialAdminControlMatchId}
            onClearInitialControlMatchId={clearInitialAdminControlMatchId}
            initialDuplicateMatchId={initialAdminDuplicateMatchId}
            onClearInitialDuplicateMatchId={clearInitialAdminDuplicateMatchId}
            onSwitchRole={handleLogout}
            onUpdateOwnerCredentials={
              user.role === 'owner'
                ? async (payload) => {
                    const res = await api.updateOwnerCredentials(token, payload);
                    if (payload.newPassword && firebaseAuth?.currentUser) {
                      await firebaseUpdateCurrentPassword(payload.newPassword).catch(() => undefined);
                    }
                    setUser(res.user);
                  }
                : undefined
            }
            onResetStaffPassword={
              user.role === 'owner'
                ? async (staffId, newPassword) => {
                    await api.resetStaffPassword(token, staffId, newPassword);
                    await refreshAll();
                  }
                : undefined
            }
            recoveryStatus={user.role === 'owner' ? recoveryStatus : null}
            onUpdatePlatformRecoveryKey={
              user.role === 'owner'
                ? async (payload) => {
                    await api.updatePlatformRecoveryKey(token, payload);
                    const updatedStatus = await api.getRecoveryStatus().catch(() => null);
                    if (updatedStatus) {
                      setRecoveryStatus(updatedStatus);
                    }
                  }
                : undefined
            }
          />
        )}
      </main>

      {/* Floating Frosted Capsule Mobile Bottom Navigation */}
      <MobileBottomNav
        items={mobileNavItems}
        activeId={mobileActiveId}
        onSelect={navigateToSection}
      />

      {/* Notifications Slide-Over Drawer */}
      {notifOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
          onClick={() => setNotifOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/80"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#111113] border-l border-white/20 h-full flex flex-col"
          >
            <div className="p-5 border-b border-white/15 flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Arena Alerts</h2>
                <p className="text-xs text-zinc-400">
                  Room updates, {currencyFullLabel} credits, badges, and Marshal replies
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#1C1C20] border border-white/20 text-xs font-medium text-white flex items-center gap-1 cursor-pointer active:scale-95"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-white" />
                    <span>Mark read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="h-9 w-9 rounded-lg bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {notifications.length === 0 ? (
                <p className="text-sm text-zinc-400 text-center py-10">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleNotificationClick(n)}
                    className={`w-full text-left rounded-xl border p-4 space-y-1 transition-all cursor-pointer active:scale-[0.99] ${
                      n.isRead
                        ? 'bg-[#050505] border-white/10 hover:border-white/25'
                        : 'bg-[#18181B] border-white/40 hover:border-white/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-white">{n.title}</p>
                      <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{n.body}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Offline status indicator */}
      <OfflineIndicator />
    </div>
  );
}
