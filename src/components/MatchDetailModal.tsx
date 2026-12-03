import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  KeyRound,
  LayoutGrid,
  Lock,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_BRAND_CONFIG,
  formatMatchCardBadge,
  formatMatchTime,
  formatTeamSlotsLabel,
  getMatchStatusInfo,
  getPerKillPrize,
  getSurvivalPrize,
  getTeamAndSlotFromNumber,
  getTeamSizeForMode,
  getWinPrize,
  isBrScoringFormat,
  resolveBrandConfig,
  triggerTactileFeedback,
} from '../lib/api';
import {
  CustomGameMode,
  MatchPointsRow,
  MyMatchRegistration,
  PublicJoinedPlayer,
  TeammateEntry,
  Tournament,
  UserProfile,
  WhiteLabelBrandConfig,
} from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';
import { LiveMatchCountdown } from './LiveMatchCountdown';
import { MatchPointsTable } from './MatchPointsTable';
import { PublicJoinedPlayersSection } from './PublicJoinedPlayersSection';

export type MatchDetailTab = 'slots' | 'players' | 'vault' | 'results';

interface MatchDetailModalProps {
  tournament: Tournament & {
    roomId?: string;
    roomPassword?: string;
    roomReleased?: boolean;
    roomLocked?: boolean;
  };
  user?: UserProfile;
  registration?: MyMatchRegistration;
  customModes?: CustomGameMode[];
  branding?: WhiteLabelBrandConfig;
  joinedPlayers: PublicJoinedPlayer[];
  playersLoading: boolean;
  pointsRows: MatchPointsRow[];
  pointsLoading: boolean;
  nowMs?: number;
  initialTab?: MatchDetailTab;
  soundHaptics?: boolean;
  onClose: () => void;
  onGoToMyMatches?: () => void;
  onJoinSubmit?: (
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
  onReloadPlayers?: () => Promise<PublicJoinedPlayer[]>;
}

export const MatchDetailModal: React.FC<MatchDetailModalProps> = ({
  tournament,
  user,
  registration,
  customModes = [],
  branding,
  joinedPlayers,
  playersLoading,
  pointsRows,
  pointsLoading,
  nowMs,
  initialTab,
  soundHaptics = true,
  onClose,
  onGoToMyMatches,
  onJoinSubmit,
  onReloadPlayers,
}) => {
  const brand = resolveBrandConfig(branding);
  const currencySymbol = brand.currencySymbol || DEFAULT_BRAND_CONFIG.currencySymbol;
  const isManagementRole = user?.role === 'owner' || user?.role === 'staff';
  const isJoined = Boolean(registration || tournament.isJoined);
  const statusInfo = getMatchStatusInfo(tournament, nowMs);
  const safeTotalSlots = Math.max(1, Number(tournament.totalSlots) || 1);
  const safeJoinedSlots = Math.max(0, Number(tournament.joinedSlots) || 0);
  const modalFull = safeJoinedSlots >= safeTotalSlots;
  const modalClosed = tournament.status === 'Completed' || tournament.status === 'Cancelled';
  const modalRoomLocked = Boolean(tournament.roomLocked);
  const resolvedRoomId = registration?.tournament.roomId || tournament.roomId || '';
  const resolvedRoomPassword =
    registration?.tournament.roomPassword || tournament.roomPassword || '';
  const modalRoomLive = !modalRoomLocked && Boolean(resolvedRoomId && resolvedRoomPassword);

  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Join state
  const [joinIgn, setJoinIgn] = useState(user?.ign?.trim() || user?.fullName?.trim() || '');
  const [joinUid, setJoinUid] = useState(user?.uid || '');
  const [teamName, setTeamName] = useState('');
  const [selectedSlotNumbers, setSelectedSlotNumbers] = useState<number[]>([]);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const getDefaultTab = (): MatchDetailTab =>
    initialTab ??
    (tournament.status === 'Completed' ||
    tournament.status === 'Cancelled' ||
    Boolean(tournament.hasPendingResult)
      ? 'results'
      : 'slots');

  const [activeTab, setActiveTab] = useState<MatchDetailTab>(getDefaultTab);

  // Reset form & active tab state when tournament changes
  useEffect(() => {
    setJoinIgn(user?.ign?.trim() || user?.fullName?.trim() || '');
    setJoinUid(user?.uid || '');
    setTeamName('');
    setJoinError(null);
    setSelectedSlotNumbers([]);
    setActiveTab(getDefaultTab());
  }, [tournament.id, initialTab]);

  // Pre-select first available open slot when player roster finishes loading
  useEffect(() => {
    if (playersLoading || isJoined || isManagementRole || modalClosed || modalFull || modalRoomLocked) {
      return;
    }
    const taken = new Set(joinedPlayers.map((p) => Number(p.slotNumber)));
    setSelectedSlotNumbers((prev) => {
      const stillOpen = prev.filter((s) => !taken.has(s) && s >= 1 && s <= safeTotalSlots);
      if (stillOpen.length > 0) return stillOpen;
      for (let s = 1; s <= safeTotalSlots; s += 1) {
        if (!taken.has(s)) return [s];
      }
      return [];
    });
  }, [
    playersLoading,
    joinedPlayers,
    safeTotalSlots,
    isJoined,
    isManagementRole,
    modalClosed,
    modalFull,
    modalRoomLocked,
  ]);

  const isBR =
    isBrScoringFormat(tournament.format, customModes) ||
    getPerKillPrize(tournament, customModes) > 0;
  const perKill = isBR ? Math.max(0, Number(getPerKillPrize(tournament, customModes)) || 0) : 0;
  const survivalPrize = isBR ? Math.max(0, Number(getSurvivalPrize(tournament)) || 0) : 0;
  const winPrize = Math.max(0, Number(getWinPrize(tournament)) || 0);
  const safeEntryFee = Math.max(0, Number(tournament.entryFee) || 0);
  const safePrizePool = Math.max(0, Number(tournament.prizePool) || 0);

  const teamSize = getTeamSizeForMode(tournament.mode);
  const isTeamMode = teamSize > 1;

  const myLockedSlots = useMemo(() => {
    if (registration?.slotNumbers && registration.slotNumbers.length > 0) {
      return registration.slotNumbers;
    }
    if (registration?.slotNumber) {
      return [registration.slotNumber];
    }
    return [];
  }, [registration]);

  const sortedJoinedPlayers = useMemo(() => {
    return [...joinedPlayers].sort(
      (a, b) => (Number(a.slotNumber) || 0) - (Number(b.slotNumber) || 0)
    );
  }, [joinedPlayers]);

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      triggerTactileFeedback(soundHaptics);
      setCopiedField(key);
      setTimeout(() => {
        setCopiedField((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleQuickPickRandomSlot = () => {
    triggerTactileFeedback(soundHaptics);
    setJoinError(null);
    const taken = new Set(joinedPlayers.map((p) => Number(p.slotNumber)));
    const openSlots: number[] = [];
    for (let s = 1; s <= safeTotalSlots; s += 1) {
      if (!taken.has(s)) openSlots.push(s);
    }
    if (openSlots.length === 0) {
      setSelectedSlotNumbers([]);
      return;
    }
    const randomSlot = openSlots[Math.floor(Math.random() * openSlots.length)];
    setSelectedSlotNumbers([randomSlot]);
  };

  const handleSelectSlot = (slot: number) => {
    triggerTactileFeedback(soundHaptics);
    setJoinError(null);
    if (teamSize <= 1) {
      setSelectedSlotNumbers([slot]);
      return;
    }
    const clickedTeam = getTeamAndSlotFromNumber(slot, tournament.mode).teamNumber;
    setSelectedSlotNumbers((prev) => {
      if (
        prev.length === 0 ||
        getTeamAndSlotFromNumber(prev[0], tournament.mode).teamNumber !== clickedTeam
      ) {
        return [slot];
      }
      if (prev.includes(slot)) {
        return prev.filter((s) => s !== slot);
      }
      return [...prev, slot].sort((a, b) => a - b);
    });
  };

  const handleConfirmJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onJoinSubmit || joining) return;
    setJoinError(null);

    if (selectedSlotNumbers.length === 0) {
      setJoinError('Select at least one open slot before joining.');
      return;
    }

    const resolvedIgn =
      joinIgn.trim() || user?.ign?.trim() || user?.fullName?.trim() || '';
    if (!resolvedIgn) {
      setJoinError('Enter your Player Name / Free Fire IGN.');
      return;
    }

    const resolvedUid = joinUid.trim() || user?.uid || '';
    if (!resolvedUid) {
      setJoinError('Enter your Free Fire UID.');
      return;
    }

    setJoining(true);
    try {
      await onJoinSubmit(tournament.id, {
        ign: resolvedIgn,
        uid: resolvedUid,
        teamName: teamName.trim() || undefined,
        teammates: [],
        slotNumber: selectedSlotNumbers[0],
        slotNumbers: selectedSlotNumbers,
      });
      triggerTactileFeedback(soundHaptics);
      onClose();
      onGoToMyMatches?.();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to complete registration.');
      if (onReloadPlayers) {
        try {
          const updatedPlayers = await onReloadPlayers();
          const taken = new Set(updatedPlayers.map((p) => Number(p.slotNumber)));
          const remaining = selectedSlotNumbers.filter((s) => !taken.has(s));
          if (remaining.length > 0) {
            setSelectedSlotNumbers(remaining);
          } else {
            let nextFree: number | null = null;
            for (let s = 1; s <= safeTotalSlots; s += 1) {
              if (!taken.has(s)) {
                nextFree = s;
                break;
              }
            }
            setSelectedSlotNumbers(nextFree ? [nextFree] : []);
          }
        } catch {
          // Ignore refresh error
        }
      }
    } finally {
      setJoining(false);
    }
  };

  const canJoinSlots =
    Boolean(onJoinSubmit) &&
    !isManagementRole &&
    !isJoined &&
    !modalClosed &&
    !modalFull &&
    !modalRoomLocked;

  const slotCount = selectedSlotNumbers.length;
  const totalEntryFee =
    tournament.entryType === 'Free' ? 0 : Math.max(0, safeEntryFee * slotCount);
  const insufficientBalance =
    tournament.entryType !== 'Free' &&
    totalEntryFee > 0 &&
    Math.max(0, Number(user?.walletBalance) || 0) < totalEntryFee;
  const selectionLabel =
    slotCount > 0 ? formatTeamSlotsLabel(selectedSlotNumbers, tournament.mode) : '';

  const resultsBlock = (
    <div className="space-y-3">
      {tournament.mvpIgn && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-center gap-2 text-xs text-amber-200 font-semibold">
          <Crown className="h-4 w-4 text-amber-300 shrink-0" />
          <span>Match MVP: {tournament.mvpIgn}</span>
        </div>
      )}

      {tournament.winnerSummary && (
        <div className="rounded-xl border border-white/15 bg-[#050507] px-4 py-3 text-xs text-zinc-200">
          <span className="font-semibold text-white">Summary:</span>{' '}
          {tournament.winnerSummary}
        </div>
      )}

      <MatchPointsTable
        rows={pointsRows}
        loading={pointsLoading}
        customModes={customModes}
        format={tournament.format}
        winPrize={winPrize}
        currencySymbol={currencySymbol}
        isResultPending={Boolean(
          tournament.hasPendingResult && tournament.status !== 'Completed'
        )}
        perKillPrize={
          pointsRows[0]?.perKillPrize ?? getPerKillPrize(tournament, customModes)
        }
      />
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-detail-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#111116] border border-white/20 overflow-hidden"
      >
        {/* Clean Header */}
        <div className="p-4 sm:p-5 border-b border-white/10 bg-[#050507] shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md px-2 py-0.5 text-[10px] font-display font-extrabold uppercase tracking-wider border border-violet-400/40 bg-violet-500/15 text-violet-200">
                  {formatMatchCardBadge(tournament.format, tournament.mode, tournament.map)}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${statusInfo.badgeClass}`}
                >
                  {statusInfo.label}
                </span>
                <span className="text-[11px] font-mono text-zinc-400">{tournament.map}</span>
              </div>

              <h3
                id="match-detail-modal-title"
                className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight"
              >
                {tournament.title}
              </h3>

              <p className="text-xs font-mono text-zinc-400 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-zinc-200">{formatMatchTime(tournament.startTime)} IST</span>
                <LiveMatchCountdown
                  startTime={tournament.startTime}
                  status={tournament.status}
                  roomLocked={modalRoomLocked}
                  showDotPrefix
                />
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close match view"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#181820] border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer active:scale-95 shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Separate Section Buttons inside Match */}
        <div
          role="tablist"
          aria-label="Match sections"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 px-4 py-2.5 sm:px-5 border-b border-white/10 bg-[#0A0A0F] shrink-0"
        >
          {(
            [
              {
                id: 'slots' as const,
                label: 'Slots',
                badge: `${safeJoinedSlots}/${safeTotalSlots}`,
                icon: LayoutGrid,
                highlightDot: false,
              },
              {
                id: 'players' as const,
                label: 'Joined Players',
                badge: String(sortedJoinedPlayers.length),
                icon: Users,
                highlightDot: false,
              },
              {
                id: 'vault' as const,
                label: 'Room Vault',
                badge: null,
                icon: KeyRound,
                highlightDot: isJoined && modalRoomLive,
              },
              {
                id: 'results' as const,
                label: 'Result',
                badge: pointsRows.length > 0 ? String(pointsRows.length) : null,
                icon: Trophy,
                highlightDot: false,
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            const IconComp = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerTactileFeedback(soundHaptics);
                  setActiveTab(tab.id);
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-[#7C3AED] border-violet-400/75 text-white shadow-[0_4px_14px_rgba(124,58,237,0.38)]'
                    : 'bg-[#14141C] border-white/10 text-zinc-300 hover:border-violet-400/40 hover:text-white'
                }`}
              >
                <IconComp className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.badge !== null && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-violet-100' : 'text-zinc-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
                {tab.highlightDot && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Dedicated Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {activeTab === 'slots' && (
            <>
              {/* Quick Match Stats Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-[#050507] border border-white/10 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Entry Fee</p>
                  <p className="font-mono text-sm font-bold text-white tabular-nums mt-0.5 inline-flex items-center gap-1">
                    <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {tournament.entryType === 'Free'
                        ? 'Free'
                        : `${safeEntryFee.toLocaleString()} ${currencySymbol}`}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-[#050507] border border-white/10 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                    {isBR ? 'Prize Pool' : 'Win Prize'}
                  </p>
                  <p className="font-mono text-sm font-bold text-amber-300 tabular-nums mt-0.5 inline-flex items-center gap-1">
                    <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {(isBR ? safePrizePool : winPrize).toLocaleString()} {currencySymbol}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-[#050507] border border-white/10 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                    {isBR ? 'Per Kill / Rank #1' : 'Match Format'}
                  </p>
                  <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5 truncate">
                    {isBR
                      ? `${perKill.toLocaleString()} / ${survivalPrize.toLocaleString()} ${currencySymbol}`
                      : `${tournament.mode}`}
                  </p>
                </div>

                <div className="rounded-xl bg-[#050507] border border-white/10 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Slots Filled</p>
                  <p className="font-mono text-sm font-bold text-violet-300 tabular-nums mt-0.5">
                    {safeJoinedSlots}/{safeTotalSlots}
                  </p>
                </div>
              </div>

              {tournament.rules && (
                <div className="rounded-xl bg-[#050507] border border-white/10 p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-zinc-200">Match Rules</p>
                  <p className="text-xs text-zinc-400 leading-relaxed">{tournament.rules}</p>
                </div>
              )}

              {/* Slot Picker & Grid */}
              <PublicJoinedPlayersSection
                players={joinedPlayers}
                joinedSlots={safeJoinedSlots}
                totalSlots={safeTotalSlots}
                mode={tournament.mode}
                loading={playersLoading}
                selectable={canJoinSlots}
                selectedSlotNumbers={selectedSlotNumbers}
                mySlotNumbers={myLockedSlots}
                onSelectSlot={handleSelectSlot}
                onQuickPickRandom={handleQuickPickRandomSlot}
              />

              {isManagementRole ? (
                <div className="rounded-xl border border-violet-400/30 bg-[#050507] px-4 py-3 text-xs text-zinc-200">
                  Super Admin &amp; Staff accounts manage tournaments and cannot join player slots.
                </div>
              ) : isJoined ? (
                <div className="rounded-xl border border-violet-400/40 bg-violet-500/15 p-4 space-y-3 text-xs sm:text-sm text-white">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-violet-300 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Slot Locked
                        {registration
                          ? `: ${formatTeamSlotsLabel(
                              registration.slotNumbers,
                              tournament.mode,
                              registration.teamNumber,
                              registration.slotNumber,
                              registration.teamSlot
                            )}`
                          : ''}
                      </p>
                      <p className="text-xs text-zinc-300 mt-0.5">
                        Your slot is confirmed. Open Room Vault for Room ID &amp; Password or check Joined Players.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerTactileFeedback(soundHaptics);
                        setActiveTab('vault');
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Open Room Vault</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerTactileFeedback(soundHaptics);
                        setActiveTab('players');
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#14141C] hover:bg-[#1B1B26] border border-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      <Users className="h-3.5 w-3.5 text-violet-300" />
                      <span>View Joined Players</span>
                    </button>
                  </div>
                </div>
              ) : modalClosed || modalFull || modalRoomLocked ? (
                <div className="rounded-xl border border-white/15 bg-[#050507] px-4 py-3 text-sm text-zinc-300">
                  {modalRoomLocked
                    ? 'Match has started and the room is locked. Slot registration is closed.'
                    : modalClosed
                    ? `This match is ${tournament.status.toLowerCase()}. Slot registration is closed.`
                    : 'All slots in this lobby are filled.'}
                </div>
              ) : (
                <form onSubmit={handleConfirmJoin} className="space-y-4">
                  {joinError && (
                    <div className="rounded-xl border border-rose-400/50 bg-rose-500/10 px-4 py-3 text-sm text-rose-100 flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
                      <span>{joinError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Player Name / Free Fire IGN
                      </label>
                      <input
                        type="text"
                        required
                        value={joinIgn}
                        onChange={(e) => setJoinIgn(e.target.value)}
                        placeholder={user?.ign || user?.fullName || 'Your Player Name / IGN'}
                        className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Free Fire UID
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={joinUid}
                        onChange={(e) => setJoinUid(e.target.value.replace(/\D/g, ''))}
                        className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>
                  </div>

                  {isTeamMode && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Team Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={teamName}
                        onChange={(e) => setTeamName(e.target.value)}
                        placeholder={
                          selectedSlotNumbers[0]
                            ? `Defaults to Team ${
                                getTeamAndSlotFromNumber(selectedSlotNumbers[0], tournament.mode)
                                  .teamNumber
                              }`
                            : 'Optional team name'
                        }
                        className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>
                  )}

                  <div className="rounded-xl bg-[#050507] border border-white/15 p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-zinc-400">
                        Total Entry{selectionLabel ? ` (${selectionLabel})` : ''}
                      </span>
                      <span className="font-mono font-bold text-white tabular-nums inline-flex items-center gap-1.5">
                        <BrutalCoinIcon className="h-4 w-4 shrink-0" />
                        <span>
                          {tournament.entryType === 'Free'
                            ? `0 ${currencySymbol} (Free)`
                            : slotCount > 1
                            ? `${slotCount} × ${safeEntryFee} = ${totalEntryFee.toLocaleString()} ${currencySymbol}`
                            : slotCount === 1
                            ? `${safeEntryFee.toLocaleString()} ${currencySymbol}`
                            : `0 ${currencySymbol} (${safeEntryFee.toLocaleString()} ${currencySymbol}/slot)`}
                        </span>
                      </span>
                    </div>
                    {insufficientBalance && (
                      <p className="text-xs text-amber-300">
                        Wallet balance is {(Number(user?.walletBalance) || 0).toLocaleString()}{' '}
                        {currencySymbol} — need {totalEntryFee.toLocaleString()} {currencySymbol}.
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={joining || slotCount === 0}
                    className="w-full min-h-[48px] rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-55 text-sm font-display font-bold uppercase tracking-wider text-white cursor-pointer active:scale-[0.99] shadow-[0_6px_18px_rgba(124,58,237,0.42)]"
                  >
                    {joining
                      ? 'Confirming Slot...'
                      : slotCount === 0
                      ? 'Select Slot'
                      : tournament.entryType === 'Free' || totalEntryFee === 0
                      ? `Join Free (${selectionLabel})`
                      : `Join & Pay ${totalEntryFee.toLocaleString()} ${currencySymbol}`}
                  </button>
                </form>
              )}
            </>
          )}

          {activeTab === 'players' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-violet-400 shrink-0" />
                  <span>Joined Players</span>
                </p>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {safeJoinedSlots}/{safeTotalSlots} Joined
                </span>
              </div>

              {playersLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-12 rounded-xl bg-[#050507] animate-pulse" />
                  ))}
                </div>
              ) : sortedJoinedPlayers.length === 0 ? (
                <div className="rounded-xl border border-white/15 bg-[#050507] p-6 text-center space-y-3">
                  <Users className="h-7 w-7 text-violet-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">No players joined yet</p>
                  <p className="text-xs text-zinc-400">
                    Be the first to pick a slot and join this match.
                  </p>
                  {canJoinSlots && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerTactileFeedback(soundHaptics);
                        setActiveTab('slots');
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-xs font-bold uppercase tracking-wider text-white cursor-pointer active:scale-95"
                    >
                      Pick a Slot
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#050507]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gradient-to-r from-[#1E0A36] via-[#170929] to-[#120A1E] border-b border-violet-500/30 text-[10px] font-display font-extrabold uppercase tracking-wider text-zinc-200">
                        <th className="py-2.5 pl-3 pr-2 w-24 whitespace-nowrap">Team No.</th>
                        <th className="py-2.5 px-2 w-24 whitespace-nowrap">Slot No.</th>
                        <th className="py-2.5 pl-2 pr-3 whitespace-nowrap">Player Name / IGN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.07] text-xs">
                      {sortedJoinedPlayers.map((p, idx) => {
                        const globalSlot = Number(p.slotNumber) || idx + 1;
                        const computed = getTeamAndSlotFromNumber(globalSlot, tournament.mode);
                        const teamNo =
                          p.teamNumber && p.teamNumber > 0 ? p.teamNumber : computed.teamNumber;
                        const slotNo =
                          p.teamSlot && p.teamSlot > 0 ? p.teamSlot : computed.teamSlot;
                        const playerName =
                          p.ign?.trim() || p.teamName?.trim() || `Player #${globalSlot}`;
                        const isMine = myLockedSlots.includes(globalSlot);

                        return (
                          <tr
                            key={`${globalSlot}-${idx}-${playerName}`}
                            className={isMine ? 'bg-violet-500/[0.12]' : 'hover:bg-white/[0.02]'}
                          >
                            <td className="py-2.5 pl-3 pr-2 font-mono font-bold text-violet-300 tabular-nums whitespace-nowrap">
                              {isTeamMode ? `Team ${teamNo}` : 'Solo'}
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                              {isTeamMode ? `Slot ${slotNo}` : `Slot #${globalSlot}`}
                            </td>
                            <td className="py-2.5 pl-2 pr-3 min-w-0">
                              <p className="font-semibold text-white truncate">
                                {playerName}
                                {isMine ? ' (You)' : ''}
                              </p>
                              {p.teamName?.trim() &&
                                p.teamName.trim().toLowerCase() !== `team ${teamNo}` &&
                                p.teamName.trim() !== playerName && (
                                  <p className="text-[11px] text-zinc-400 truncate">
                                    {p.teamName.trim()}
                                  </p>
                                )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'vault' && (
            <div className="rounded-xl bg-[#050507] border border-white/15 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white inline-flex items-center gap-2">
                  <KeyRound
                    className={`h-4 w-4 ${
                      modalRoomLive && isJoined
                        ? 'text-violet-400'
                        : modalRoomLocked
                        ? 'text-amber-300'
                        : 'text-zinc-400'
                    }`}
                  />
                  <span>Private Room Vault</span>
                </span>
                <span
                  className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                    modalRoomLocked
                      ? 'text-amber-300'
                      : modalRoomLive && isJoined
                      ? 'text-emerald-300'
                      : 'text-zinc-400'
                  }`}
                >
                  {modalRoomLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Room Locked</span>
                    </>
                  ) : modalRoomLive && isJoined ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Room Live</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5" />
                      <span>{isJoined ? 'Waiting for Room ID' : 'Joined Players Only'}</span>
                    </>
                  )}
                </span>
              </div>

              {isManagementRole ? (
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Management account preview — Room ID &amp; Password are set and released inside the Owner / Staff Console.
                </p>
              ) : modalRoomLocked ? (
                <p className="text-xs text-amber-200/90 leading-relaxed">
                  Room ID &amp; Password are locked because the match has started.
                </p>
              ) : isJoined && modalRoomLive ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#111116] border border-white/15 p-3.5 space-y-2.5">
                    <div>
                      <p className="text-[11px] text-zinc-400 uppercase tracking-wider">Room ID</p>
                      <p className="font-mono text-lg font-extrabold text-white tabular-nums mt-0.5 break-all">
                        {resolvedRoomId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(resolvedRoomId, 'vault-room-id')}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-xs font-bold uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      {copiedField === 'vault-room-id' ? (
                        <>
                          <Check className="h-4 w-4" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>Copy Room ID</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#111116] border border-white/15 p-3.5 space-y-2.5">
                    <div>
                      <p className="text-[11px] text-zinc-400 uppercase tracking-wider">
                        Room Password
                      </p>
                      <p className="font-mono text-lg font-extrabold text-white tabular-nums mt-0.5 break-all">
                        {resolvedRoomPassword}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(resolvedRoomPassword, 'vault-room-pw')}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-xs font-bold uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                    >
                      {copiedField === 'vault-room-pw' ? (
                        <>
                          <Check className="h-4 w-4" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>Copy Password</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : !isJoined ? (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Room ID &amp; Password are private to players who have joined this match. Lock a slot to unlock access.
                  </p>
                  {canJoinSlots && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerTactileFeedback(soundHaptics);
                        setActiveTab('slots');
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-xs font-bold uppercase tracking-wider text-white cursor-pointer active:scale-95"
                    >
                      Go to Slots &amp; Join
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Room ID &amp; Password will appear here 15 minutes before match start once published by Marshals.
                </p>
              )}
            </div>
          )}

          {activeTab === 'results' && resultsBlock}
        </div>
      </div>
    </div>
  );
};
