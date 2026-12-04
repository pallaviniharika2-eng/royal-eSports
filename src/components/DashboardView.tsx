import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  Flame,
  Gift,
  LayoutGrid,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  ASSETS,
  findCustomMode,
  formatMatchTime,
  getMatchStatusInfo,
  getMatchTabBucket,
  getSafeBannerExternalHref,
  MatchTabBucket,
  resolveBrandConfig,
  triggerTactileFeedback,
} from '../lib/api';
import { LiveMatchCountdown, useCoarseNow } from './LiveMatchCountdown';
import {
  AppMediaConfig,
  CustomGameMode,
  MatchPointsRow,
  PromoBanner,
  PublicJoinedPlayer,
  TeammateEntry,
  Tournament,
  TournamentMode,
  UserProfile,
} from '../types';
import { MatchDetailModal } from './MatchDetailModal';
import { TournamentMatchCard } from './TournamentMatchCard';

export type ModeCategory =
  | 'All'
  | 'Battle Royale'
  | 'Clash Squad'
  | 'Lone Wolf'
  | 'Free Entry'
  | (string & {});

const MODE_CARDS: {
  id: ModeCategory;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  image: string;
}[] = [
  {
    id: 'Battle Royale',
    title: 'Battle Royale (BR)',
    subtitle: 'Solo / Duo / Squad',
    icon: Flame,
    image: ASSETS.bermuda,
  },
  {
    id: 'Clash Squad',
    title: 'Clash Squad (CS)',
    subtitle: 'Solo / Duo / Squad',
    icon: Swords,
    image: ASSETS.kalahari,
  },
  {
    id: 'Lone Wolf',
    title: 'Lone Wolf',
    subtitle: 'Iron Cage · Solo & Duo',
    icon: Crosshair,
    image: ASSETS.heroBanner,
  },
  {
    id: 'Free Entry',
    title: 'Free Entry',
    subtitle: 'Practice & Free Matches',
    icon: Gift,
    image: ASSETS.purgatory,
  },
  {
    id: 'All',
    title: 'All Matches',
    subtitle: 'Every Active Bracket',
    icon: LayoutGrid,
    image: ASSETS.heroBanner,
  },
];

interface DashboardViewProps {
  user: UserProfile;
  tournaments: Tournament[];
  banners: PromoBanner[];
  mediaConfig?: AppMediaConfig;
  loading: boolean;
  resetModeSignal?: number;
  onGoToMyMatches: () => void;
  onGoToSupport: () => void;
  onGoToReferrals: () => void;
  onGoToLeaderboard?: () => void;
  onLoadJoinedPlayers?: (tournamentId: number) => Promise<PublicJoinedPlayer[]>;
  onLoadPointsTable?: (tournamentId: number) => Promise<MatchPointsRow[]>;
  onJoinSubmit: (
    tournamentId: number,
    payload: {
      ign: string;
      uid: string;
      teamName?: string;
      teammates?: TeammateEntry[];
      slotNumber?: number;
      slotNumbers?: number[];
    }
  ) => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  tournaments,
  banners,
  mediaConfig,
  loading,
  resetModeSignal = 0,
  onGoToMyMatches,
  onGoToSupport,
  onGoToReferrals,
  onGoToLeaderboard,
  onLoadJoinedPlayers,
  onLoadPointsTable,
  onJoinSubmit,
}) => {
  const isManagementRole = user.role === 'owner' || user.role === 'staff';
  const customModes = mediaConfig?.customModes ?? [];
  const brand = resolveBrandConfig(mediaConfig?.branding);

  const [selectedMode, setSelectedMode] = useState<ModeCategory | null>(null);
  const [matchStatusTab, setMatchStatusTab] = useState<MatchTabBucket>('Upcoming');
  const [matchTypeFilter, setMatchTypeFilter] = useState<'All' | TournamentMode>('All');

  const [selectedTournament, setSelectedTournament] = useState<Tournament | null>(null);
  const [joinedPlayers, setJoinedPlayers] = useState<PublicJoinedPlayer[]>([]);
  const [playersLoading, setPlayersLoading] = useState(false);
  const [pointsRows, setPointsRows] = useState<MatchPointsRow[]>([]);
  const [pointsLoading, setPointsLoading] = useState(false);

  const nowMs = useCoarseNow(30_000);

  // Promo carousel state
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const carouselScrollTimerRef = useRef<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (resetModeSignal > 0) {
      setSelectedMode(null);
      setMatchStatusTab('Upcoming');
      setMatchTypeFilter('All');
    }
  }, [resetModeSignal]);

  useEffect(() => {
    return () => {
      if (carouselScrollTimerRef.current !== null) {
        window.clearTimeout(carouselScrollTimerRef.current);
      }
    };
  }, []);

  const activeBanners = useMemo(
    () => banners.filter((b) => b.isActive !== false),
    [banners]
  );

  useEffect(() => {
    if (activeBanners.length <= 1) {
      if (activeSlide !== 0) setActiveSlide(0);
      return;
    }
    if (activeSlide >= activeBanners.length) {
      setActiveSlide(0);
    }
  }, [activeBanners.length, activeSlide]);

  useEffect(() => {
    if (activeBanners.length <= 1 || carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => {
        const next = (prev + 1) % activeBanners.length;
        const container = carouselRef.current;
        const child = container?.children[next] as HTMLElement | undefined;
        if (container && child) {
          container.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
        }
        return next;
      });
    }, 5500);
    return () => window.clearInterval(timer);
  }, [activeBanners.length, carouselPaused]);

  const scrollToBannerSlide = (index: number) => {
    setActiveSlide(index);
    const container = carouselRef.current;
    if (!container) return;
    const child = container.children[index] as HTMLElement | undefined;
    if (child) {
      container.scrollTo({
        left: child.offsetLeft,
        behavior: 'smooth',
      });
    }
  };

  const allModeCards = useMemo(() => {
    const customCards: {
      id: ModeCategory;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      image: string;
      customMode?: CustomGameMode;
    }[] = customModes.map((cm) => ({
      id: cm.name,
      title: cm.name,
      subtitle: cm.subtitle || cm.allowedTypes.join(' / '),
      icon: Sparkles,
      image: cm.imageUrl?.trim() || ASSETS.heroBanner,
      customMode: cm,
    }));

    return [
      MODE_CARDS[0], // Battle Royale (BR)
      MODE_CARDS[1], // Clash Squad (CS)
      MODE_CARDS[2], // Lone Wolf
      MODE_CARDS[3], // Free Entry
      ...customCards,
    ];
  }, [customModes]);

  const modeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: tournaments.length,
      'Battle Royale': tournaments.filter((t) => t.format === 'Battle Royale').length,
      'Clash Squad': tournaments.filter((t) => t.format === 'Clash Squad').length,
      'Lone Wolf': tournaments.filter((t) => t.format === 'Lone Wolf').length,
      'Free Entry': tournaments.filter((t) => t.entryType === 'Free').length,
    };
    for (const cm of customModes) {
      counts[cm.name] = tournaments.filter((t) => t.format === cm.name).length;
    }
    return counts;
  }, [tournaments, customModes]);

  const activeModeView: ModeCategory = selectedMode ?? 'All';

  const activeModeMeta = useMemo(() => {
    if (activeModeView === 'All') return MODE_CARDS[4];
    return allModeCards.find((c) => c.id === activeModeView) ?? MODE_CARDS[4];
  }, [activeModeView, allModeCards]);

  const modeFilteredTournaments = useMemo(() => {
    return tournaments.filter((t) => {
      if (activeModeView === 'All') return true;
      if (activeModeView === 'Free Entry') return t.entryType === 'Free';
      return t.format === activeModeView;
    });
  }, [tournaments, activeModeView]);

  const matchTypeOptions = useMemo<('All' | TournamentMode)[]>(() => {
    if (activeModeView === 'Lone Wolf') {
      return ['All', 'Solo', 'Duo'];
    }
    const activeCustom = findCustomMode(activeModeView, customModes);
    if (activeCustom && activeCustom.allowedTypes.length > 0) {
      return ['All', ...activeCustom.allowedTypes];
    }
    return ['All', 'Solo', 'Duo', 'Squad'];
  }, [activeModeView, customModes]);

  const matchStatusCounts = useMemo(() => {
    const counts: Record<MatchTabBucket, number> = {
      Upcoming: 0,
      Ongoing: 0,
      Result: 0,
    };
    for (const t of modeFilteredTournaments) {
      const bucket = getMatchTabBucket(t, nowMs);
      counts[bucket] += 1;
    }
    return counts;
  }, [modeFilteredTournaments, nowMs]);

  const statusFilteredTournaments = useMemo(() => {
    return modeFilteredTournaments.filter((t) => getMatchTabBucket(t, nowMs) === matchStatusTab);
  }, [modeFilteredTournaments, matchStatusTab, nowMs]);

  const matchTypeCounts = useMemo(() => {
    const counts: Record<'All' | TournamentMode, number> = {
      All: statusFilteredTournaments.length,
      Solo: 0,
      Duo: 0,
      Squad: 0,
    };
    for (const t of statusFilteredTournaments) {
      if (t.mode === 'Solo' || t.mode === 'Duo' || t.mode === 'Squad') {
        counts[t.mode] += 1;
      }
    }
    return counts;
  }, [statusFilteredTournaments]);

  const filteredTournaments = useMemo(() => {
    if (matchTypeFilter === 'All') return statusFilteredTournaments;
    return statusFilteredTournaments.filter((t) => t.mode === matchTypeFilter);
  }, [statusFilteredTournaments, matchTypeFilter]);

  const handleOpenMode = (mode: ModeCategory) => {
    triggerTactileFeedback(user.soundHaptics);
    setSelectedMode(mode);
    setMatchTypeFilter('All');
    // Pick the first bucket that has matches if Upcoming is empty so users immediately see active/result lobbies
    const modeMatches = tournaments.filter((t) => {
      if (mode === 'All') return true;
      if (mode === 'Free Entry') return t.entryType === 'Free';
      return t.format === mode;
    });
    const hasUpcoming = modeMatches.some((t) => getMatchTabBucket(t, nowMs) === 'Upcoming');
    const hasOngoing = modeMatches.some((t) => getMatchTabBucket(t, nowMs) === 'Ongoing');
    if (hasUpcoming) {
      setMatchStatusTab('Upcoming');
    } else if (hasOngoing) {
      setMatchStatusTab('Ongoing');
    } else if (modeMatches.length > 0) {
      setMatchStatusTab('Result');
    } else {
      setMatchStatusTab('Upcoming');
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBannerAction = (banner: PromoBanner) => {
    triggerTactileFeedback(user.soundHaptics);
    if (banner.target === 'Referrals') {
      if (!isManagementRole) {
        onGoToReferrals();
      }
      return;
    }
    if (banner.target === 'Leaderboard') {
      onGoToLeaderboard?.();
      return;
    }
    if (banner.target === 'Support') {
      onGoToSupport();
      return;
    }
    if (
      banner.target === 'All' ||
      banner.target === 'Battle Royale' ||
      banner.target === 'Clash Squad' ||
      banner.target === 'Lone Wolf' ||
      banner.target === 'Free Entry' ||
      customModes.some((cm) => cm.name === banner.target)
    ) {
      handleOpenMode(banner.target);
    }
  };

  const loadPlayersForMatch = async (tournamentId: number): Promise<PublicJoinedPlayer[]> => {
    if (!onLoadJoinedPlayers) return [];
    setPlayersLoading(true);
    try {
      const players = await onLoadJoinedPlayers(tournamentId);
      setJoinedPlayers(players);
      return players;
    } catch {
      setJoinedPlayers([]);
      return [];
    } finally {
      setPlayersLoading(false);
    }
  };

  const openMatchModal = (tournament: Tournament) => {
    triggerTactileFeedback(user.soundHaptics);
    setSelectedTournament(tournament);
    setJoinedPlayers([]);
    setPointsRows([]);

    if (onLoadJoinedPlayers) {
      void loadPlayersForMatch(tournament.id);
    }
    if (onLoadPointsTable) {
      setPointsLoading(true);
      void onLoadPointsTable(tournament.id)
        .then((rows) => setPointsRows(rows))
        .catch(() => setPointsRows([]))
        .finally(() => setPointsLoading(false));
    }
  };

  const liveModalTournament = selectedTournament
    ? tournaments.find((item) => item.id === selectedTournament.id) ?? selectedTournament
    : null;

  const clientBannerSrc = mediaConfig?.clientBannerUrl?.trim() || ASSETS.clientBanner;
  const brandEmblemSrc = mediaConfig?.brandEmblemUrl?.trim() || ASSETS.emblem;

  return (
    <div className="space-y-6">
      {selectedMode === null ? (
        <>
          {/* 0. Client Header Banner Slot (Clean, non-overlapping, mobile-responsive) */}
          <section
            aria-label={`${brand.appName} Official Banner`}
            className="rounded-2xl sm:rounded-3xl overflow-hidden border border-amber-400/25 bg-[#08080B] shadow-[0_8px_28px_rgba(0,0,0,0.65)]"
          >
            <div className="relative w-full aspect-[16/7] sm:aspect-[21/7] max-h-[210px] bg-[#050505] overflow-hidden">
              {!failedImages['client-header-banner'] ? (
                <img
                  src={clientBannerSrc}
                  alt={`${brand.appName} Official Arena Banner`}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((p) => ({ ...p, 'client-header-banner': true }))
                  }
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-r from-[#0B0D12] via-[#1C1035] to-[#0B0D12]" />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0B0B10] to-transparent" />
            </div>

            <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 border-t border-white/10 bg-[#0B0B10] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <img
                  src={brandEmblemSrc}
                  alt={`${brand.appName} emblem`}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl object-cover border border-amber-400/35 shrink-0 bg-[#050505]"
                />
                <div className="min-w-0">
                  <h1 className="font-display text-sm sm:text-lg font-extrabold tracking-wide text-white uppercase leading-tight truncate">
                    {brand.appName}
                  </h1>
                  <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                    {brand.tagline} · Free Fire Esports
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOpenMode('All')}
                className="min-h-[36px] px-3 sm:px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-all"
              >
                <span>All Brackets</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </section>

          {/* 1. Promo Banner Carousel (with Default Welcome Fallback) */}
          {activeBanners.length === 0 ? (
            <section aria-label="Promotional Highlights">
              <div
                role="button"
                tabIndex={0}
                onClick={() => handleOpenMode('All')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenMode('All');
                  }
                }}
                className="relative min-h-[184px] sm:min-h-[212px] rounded-3xl border border-violet-500/50 bg-gradient-to-br from-[#0B0D12] via-[#170C2B] to-[#2E1065] shadow-[0_0_24px_rgba(124,58,237,0.2)] overflow-hidden flex items-stretch cursor-pointer active:scale-[0.99] transition-transform"
              >
                <div className="absolute right-2 top-1/2 -translate-y-1/2 h-48 w-48 rounded-full pointer-events-none bg-[radial-gradient(circle,rgba(124,58,237,0.28)_0%,transparent_70%)]" />
                {!failedImages['default-welcome-hero'] && (
                  <div className="absolute right-0 top-0 bottom-0 w-[48%] sm:w-[44%] pointer-events-none overflow-hidden">
                    <img
                      src={ASSETS.heroCharPurple}
                      alt={brand.appName}
                      decoding="async"
                      onError={() =>
                        setFailedImages((p) => ({ ...p, 'default-welcome-hero': true }))
                      }
                      className="h-full w-full object-cover object-top opacity-85"
                    />
                    <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#0B0D12] via-[#170C2B]/70 to-transparent" />
                  </div>
                )}

                <div className="relative z-10 flex flex-col justify-center w-full p-5 sm:p-6">
                  <div className="space-y-2 max-w-[70%] sm:max-w-[64%]">
                    <h2 className="font-display italic font-black uppercase text-white text-[22px] sm:text-[28px] leading-[1.04] tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                      WELCOME TO {brand.appName.toUpperCase()}
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-300 line-clamp-2">
                      {brand.tagline} · Compete in daily BR, Clash Squad &amp; Lone Wolf matches for verified {brand.currencySymbol} rewards.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section
              aria-label="Promotional Highlights"
              onMouseEnter={() => setCarouselPaused(true)}
              onMouseLeave={() => setCarouselPaused(false)}
              onTouchStart={() => setCarouselPaused(true)}
              onTouchEnd={() => setCarouselPaused(false)}
              className="relative space-y-2.5"
            >
              <div className="relative">
                <div
                  ref={carouselRef}
                  onScroll={() => {
                    if (carouselScrollTimerRef.current !== null) {
                      window.clearTimeout(carouselScrollTimerRef.current);
                    }
                    carouselScrollTimerRef.current = window.setTimeout(() => {
                      const container = carouselRef.current;
                      if (!container || container.children.length <= 1) return;
                      const scrollLeft = container.scrollLeft;
                      let closestIdx = 0;
                      let minDist = Infinity;
                      for (let idx = 0; idx < container.children.length; idx += 1) {
                        const el = container.children[idx] as HTMLElement;
                        const dist = Math.abs(el.offsetLeft - scrollLeft);
                        if (dist < minDist) {
                          minDist = dist;
                          closestIdx = idx;
                        }
                      }
                      setActiveSlide((prev) => (prev === closestIdx ? prev : closestIdx));
                    }, 90);
                  }}
                  className="flex gap-3.5 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1"
                >
                  {activeBanners.map((banner) => {
                    const externalHref = getSafeBannerExternalHref(banner);
                    const isExternal = Boolean(externalHref);
                    const themeVariant =
                      banner.accent === 'slate'
                        ? 'obsidian'
                        : banner.accent === 'amber'
                        ? 'gold'
                        : 'purple';

                    const themeStyles =
                      themeVariant === 'gold'
                        ? {
                            card: 'border-amber-400/50 bg-gradient-to-br from-[#0B0D12] via-[#1C1509] to-[#3B2608] shadow-[0_0_20px_rgba(245,158,11,0.16)]',
                            aura: 'bg-[radial-gradient(circle,rgba(245,158,11,0.24)_0%,transparent_70%)]',
                            fade: 'from-[#0B0D12] via-[#1C1408]/65 to-transparent',
                            linkText: 'text-amber-300',
                            fallbackArt: ASSETS.heroCharAmber,
                          }
                        : themeVariant === 'obsidian'
                        ? {
                            card: 'border-white/25 bg-gradient-to-br from-[#0B0D12] via-[#141821] to-[#1D1B2E] shadow-[0_0_20px_rgba(255,255,255,0.06)]',
                            aura: 'bg-[radial-gradient(circle,rgba(124,58,237,0.22)_0%,transparent_70%)]',
                            fade: 'from-[#0B0D12] via-[#141821]/70 to-transparent',
                            linkText: 'text-zinc-200',
                            fallbackArt: ASSETS.heroCharCyan,
                          }
                        : {
                            card: 'border-violet-500/55 bg-gradient-to-br from-[#0B0D12] via-[#1B0D32] to-[#2E1065] shadow-[0_0_20px_rgba(124,58,237,0.22)]',
                            aura: 'bg-[radial-gradient(circle,rgba(124,58,237,0.28)_0%,transparent_70%)]',
                            fade: 'from-[#0B0D12] via-[#1B0D32]/65 to-transparent',
                            linkText: 'text-violet-200',
                            fallbackArt: ASSETS.heroCharPurple,
                          };

                    const hasCustomImage = Boolean(banner.imageUrl?.trim());
                    const artworkImg = hasCustomImage
                      ? banner.imageUrl!.trim()
                      : themeStyles.fallbackArt;
                    const bannerFailKey = `promo-${banner.id}-${artworkImg.slice(0, 48)}`;
                    const customButtonLabel = banner.buttonLabel?.trim() || '';
                    const actionLabel =
                      customButtonLabel ||
                      (isExternal ? 'Open Link' : banner.target || 'Explore');
                    const showInlineLinkCue = isExternal || Boolean(customButtonLabel);

                    const widthClass =
                      activeBanners.length === 1
                        ? 'w-full'
                        : 'w-[88%] sm:w-[68%] lg:w-[54%] xl:w-[49%]';

                    const innerContent = (
                      <>
                        <div
                          className={`absolute right-2 top-1/2 -translate-y-1/2 h-48 w-48 rounded-full pointer-events-none ${themeStyles.aura}`}
                        />
                        {!failedImages[bannerFailKey] && (
                          <div className="absolute right-0 top-0 bottom-0 w-[48%] sm:w-[46%] pointer-events-none overflow-hidden">
                            <img
                              src={artworkImg}
                              alt={banner.title}
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((p) => ({ ...p, [bannerFailKey]: true }))
                              }
                              className={`h-full w-full object-cover object-top ${
                                hasCustomImage ? 'opacity-90' : 'opacity-80'
                              }`}
                            />
                            <div
                              className={`absolute inset-y-0 left-0 w-24 bg-gradient-to-r ${themeStyles.fade}`}
                            />
                            <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent" />
                          </div>
                        )}

                        <div className="relative z-10 flex flex-col justify-center h-full w-full p-5 sm:p-6">
                          <div className="space-y-1.5 max-w-[68%] sm:max-w-[62%]">
                            <h2 className="font-display italic font-black uppercase text-white text-[20px] sm:text-[26px] leading-[1.04] tracking-wide [text-wrap:balance] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                              {banner.title}
                            </h2>
                            <p className="text-xs sm:text-[13px] text-zinc-200/90 line-clamp-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                              {banner.subtitle}
                            </p>
                            {(() => {
                              if (isExternal) return null;
                              const bannerMatches = tournaments
                                .filter(
                                  (m) =>
                                    m.status !== 'Completed' &&
                                    m.status !== 'Cancelled' &&
                                    (banner.target === 'All' ||
                                      (banner.target === 'Free Entry' && m.entryType === 'Free') ||
                                      m.format === banner.target)
                                )
                                .sort(
                                  (a, b) =>
                                    Number(b.featured) - Number(a.featured) ||
                                    new Date(a.startTime).getTime() -
                                      new Date(b.startTime).getTime()
                                );
                              const heroMatch = bannerMatches[0];
                              if (!heroMatch) return null;
                              const heroStatus = getMatchStatusInfo(heroMatch, nowMs);
                              return (
                                <p className="text-[11px] font-mono text-amber-300/95 tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                                  {formatMatchTime(heroMatch.startTime)} ·{' '}
                                  <LiveMatchCountdown
                                    startTime={heroMatch.startTime}
                                    status={heroMatch.status}
                                    roomLocked={Boolean(heroMatch.roomLocked)}
                                    fallbackLabel={heroStatus.label}
                                  />
                                </p>
                              );
                            })()}
                            {showInlineLinkCue && (
                              <span
                                className={`pt-1 inline-flex items-center gap-1.5 text-xs font-semibold ${themeStyles.linkText}`}
                              >
                                <span>{actionLabel}</span>
                                {isExternal ? (
                                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    );

                    if (isExternal && externalHref) {
                      return (
                        <a
                          key={banner.id}
                          href={externalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => triggerTactileFeedback(user.soundHaptics)}
                          aria-label={`${banner.title} — ${actionLabel}`}
                          className={`${widthClass} shrink-0 snap-start relative min-h-[184px] sm:min-h-[212px] rounded-3xl border overflow-hidden flex items-stretch cursor-pointer active:scale-[0.985] transition-transform ${themeStyles.card}`}
                        >
                          {innerContent}
                        </a>
                      );
                    }

                    return (
                      <div
                        key={banner.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${banner.title} — ${actionLabel}`}
                        onClick={() => handleBannerAction(banner)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleBannerAction(banner);
                          }
                        }}
                        className={`${widthClass} shrink-0 snap-start relative min-h-[184px] sm:min-h-[212px] rounded-3xl border overflow-hidden flex items-stretch cursor-pointer active:scale-[0.985] transition-transform ${themeStyles.card}`}
                      >
                        {innerContent}
                      </div>
                    );
                  })}
                </div>

                {activeBanners.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous promo banner"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerTactileFeedback(user.soundHaptics);
                        scrollToBannerSlide(
                          (activeSlide - 1 + activeBanners.length) % activeBanners.length
                        );
                      }}
                      className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full bg-black/70 hover:bg-black/95 border border-white/15 items-center justify-center text-white transition-all cursor-pointer active:scale-90"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next promo banner"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerTactileFeedback(user.soundHaptics);
                        scrollToBannerSlide((activeSlide + 1) % activeBanners.length);
                      }}
                      className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full bg-black/70 hover:bg-black/95 border border-white/15 items-center justify-center text-white transition-all cursor-pointer active:scale-90"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>

              {activeBanners.length > 1 && (
                <div className="flex items-center justify-center gap-1.5">
                  {activeBanners.map((b, i) => {
                    const active = i === activeSlide;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-label={`Show banner ${i + 1}: ${b.title}`}
                        onClick={() => {
                          triggerTactileFeedback(user.soundHaptics);
                          scrollToBannerSlide(i);
                        }}
                        className="min-h-[24px] px-0.5 flex items-center justify-center cursor-pointer"
                      >
                        <span
                          className={`block h-1.5 rounded-full transition-all pointer-events-none ${
                            active ? 'w-6 bg-[#7C3AED]' : 'w-1.5 bg-zinc-600 hover:bg-zinc-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2. Classic 2-Column Select Mode Grid */}
          <section aria-label="Select Mode" className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white uppercase leading-none">
                SELECT MODE
              </h2>
              <span className="text-xs font-mono text-zinc-300 tabular-nums shrink-0">
                {tournaments.length} {tournaments.length === 1 ? 'Match' : 'Matches'}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {allModeCards.map((card, idx) => {
                const count = modeCounts[card.id] ?? 0;
                const modeImage = mediaConfig?.modeImages?.[card.id]?.trim() || card.image;
                const imgKey = `mode-${card.id}-${modeImage.slice(0, 48)}`;
                const isOddLastMobile =
                  idx === allModeCards.length - 1 && allModeCards.length % 2 === 1;

                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleOpenMode(card.id)}
                    className={`group relative rounded-2xl border border-white/12 hover:border-violet-400/65 bg-[#0D0C12] overflow-hidden text-left p-3.5 sm:p-5 flex flex-col justify-between transition-all cursor-pointer active:scale-[0.98] shadow-[0_8px_22px_rgba(0,0,0,0.45)] ${
                      isOddLastMobile
                        ? 'col-span-2 lg:col-span-1 min-h-[112px] sm:min-h-[160px]'
                        : 'min-h-[132px] sm:min-h-[160px]'
                    }`}
                  >
                    {!failedImages[imgKey] && (
                      <img
                        src={modeImage}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((p) => ({ ...p, [imgKey]: true }))}
                        className="absolute inset-0 h-full w-full object-cover object-center opacity-50 group-hover:opacity-65 group-hover:scale-105 transition-all duration-300 pointer-events-none"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#090711]/55 to-[#0D0B14]/25 pointer-events-none" />
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#050508]/95 to-transparent pointer-events-none" />

                    <div className="relative z-10 flex items-center justify-end w-full">
                      <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-white tabular-nums drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                        <span>{count}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-200 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>

                    <div className="relative z-10 pt-3">
                      <p className="font-display text-[17px] sm:text-xl font-extrabold tracking-tight text-white leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                        {card.title}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        /* Step 2: Classic Mode Detail Page with "← Modes" Back Button */
        <section aria-label={activeModeMeta.title} className="space-y-5">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  triggerTactileFeedback(user.soundHaptics);
                  setSelectedMode(null);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#111116] hover:bg-[#1A1A22] border border-white/15 hover:border-violet-400/50 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Modes</span>
              </button>

              <div className="min-w-0">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white uppercase leading-none truncate">
                  {activeModeMeta.title}
                </h2>
                <p className="text-xs text-zinc-400 mt-1 truncate">
                  {activeModeMeta.subtitle} · {modeFilteredTournaments.length}{' '}
                  {modeFilteredTournaments.length === 1 ? 'Match' : 'Matches'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {/* Primary Status Tabs: Upcoming | Ongoing | Result */}
              <div
                role="tablist"
                aria-label="Filter matches by Upcoming, Ongoing, or Result"
                className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#111116] border border-white/15"
              >
                {(['Upcoming', 'Ongoing', 'Result'] as const).map((statusOpt) => {
                  const active = matchStatusTab === statusOpt;
                  return (
                    <button
                      key={statusOpt}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        triggerTactileFeedback(user.soundHaptics);
                        setMatchStatusTab(statusOpt);
                      }}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                        active
                          ? 'bg-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.38)]'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      <span>{statusOpt}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-violet-100' : 'text-zinc-400'
                        }`}
                      >
                        {matchStatusCounts[statusOpt]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Type Filter: All / Solo / Duo / Squad */}
              <div
                role="tablist"
                aria-label="Filter matches by Solo, Duo, or Squad"
                className="flex flex-wrap items-center gap-1.5"
              >
                {matchTypeOptions.map((opt) => {
                  const active = matchTypeFilter === opt;
                  const label = opt === 'All' ? 'All Types' : opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        triggerTactileFeedback(user.soundHaptics);
                        setMatchTypeFilter(opt);
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                        active
                          ? 'bg-[#7C3AED]/20 border-violet-400/70 text-violet-200'
                          : 'bg-[#111116] border-white/15 text-zinc-300 hover:border-violet-400/40 hover:text-white'
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-violet-200' : 'text-zinc-400'
                        }`}
                      >
                        {matchTypeCounts[opt]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tournament Grid */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-72 rounded-2xl border border-white/15 bg-[#111116] animate-pulse"
                />
              ))}
            </div>
          ) : filteredTournaments.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-[#111116] p-10 text-center space-y-3">
              <Trophy className="h-8 w-8 text-violet-400 mx-auto" />
              <p className="text-base font-semibold text-white">
                No {matchStatusTab.toLowerCase()} matches in {activeModeMeta.title}
              </p>
              <p className="text-sm text-zinc-400">
                {matchTypeFilter !== 'All'
                  ? `No ${matchTypeFilter} lobbies found here right now.`
                  : `Switch between Upcoming, Ongoing, or Result tabs, or go back to Select Mode.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {matchTypeFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setMatchTypeFilter('All')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-xs font-bold uppercase tracking-wider cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    Show All Types
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMode(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181820] border border-white/20 text-white text-xs font-bold uppercase tracking-wider cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  Back to Modes
                </button>
                {matchStatusTab !== 'Upcoming' && (
                  <button
                    type="button"
                    onClick={() => setMatchStatusTab('Upcoming')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-500/20 border border-violet-400/50 text-violet-200 text-xs font-bold uppercase tracking-wider cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    View Upcoming
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredTournaments.map((t) => (
                <TournamentMatchCard
                  key={t.id}
                  tournament={t}
                  customModes={customModes}
                  modeImages={mediaConfig?.modeImages}
                  brandEmblemUrl={mediaConfig?.brandEmblemUrl}
                  brandName={brand.appName}
                  brandShortTag={brand.appShortTag}
                  currencySymbol={brand.currencySymbol}
                  nowMs={nowMs}
                  ariaLabel={`Open ${t.title}`}
                  onCardClick={() => openMatchModal(t)}
                  actionLabel="JOIN"
                  actionVariant="primary"
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Classic Match Detail Modal */}
      {liveModalTournament && (
        <MatchDetailModal
          tournament={liveModalTournament}
          user={user}
          customModes={customModes}
          branding={brand}
          joinedPlayers={joinedPlayers}
          playersLoading={playersLoading}
          pointsRows={pointsRows}
          pointsLoading={pointsLoading}
          nowMs={nowMs}
          soundHaptics={user.soundHaptics}
          onClose={() => setSelectedTournament(null)}
          onGoToMyMatches={onGoToMyMatches}
          onJoinSubmit={onJoinSubmit}
          onReloadPlayers={() => loadPlayersForMatch(liveModalTournament.id)}
        />
      )}
    </div>
  );
};
