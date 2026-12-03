import React, { useMemo, useState } from 'react';
import { KeyRound } from 'lucide-react';
import {
  formatTeamSlotsLabel,
  resolveBrandConfig,
  triggerTactileFeedback,
} from '../lib/api';
import { useCoarseNow } from './LiveMatchCountdown';
import {
  CustomGameMode,
  MatchPointsRow,
  MyMatchRegistration,
  PublicJoinedPlayer,
  WhiteLabelBrandConfig,
} from '../types';
import { MatchDetailModal } from './MatchDetailModal';
import { TournamentMatchCard } from './TournamentMatchCard';

interface MyMatchesViewProps {
  matches: MyMatchRegistration[];
  customModes?: CustomGameMode[];
  modeImages?: Record<string, string>;
  brandEmblemUrl?: string;
  branding?: WhiteLabelBrandConfig;
  loading: boolean;
  soundHaptics: boolean;
  onBrowseTournaments: () => void;
  onLoadJoinedPlayers?: (tournamentId: number) => Promise<PublicJoinedPlayer[]>;
  onLoadPointsTable?: (tournamentId: number) => Promise<MatchPointsRow[]>;
}

export const MyMatchesView: React.FC<MyMatchesViewProps> = ({
  matches,
  customModes,
  modeImages,
  brandEmblemUrl,
  branding,
  loading,
  soundHaptics,
  onBrowseTournaments,
  onLoadJoinedPlayers,
  onLoadPointsTable,
}) => {
  const brand = resolveBrandConfig(branding);
  const [filter, setFilter] = useState<'upcoming' | 'completed'>('upcoming');
  const [selectedMatch, setSelectedMatch] = useState<MyMatchRegistration | null>(null);
  const [joinedPlayers, setJoinedPlayers] = useState<PublicJoinedPlayer[]>([]);
  const [playersLoading, setPlayersLoading] = useState(false);
  const [pointsRows, setPointsRows] = useState<MatchPointsRow[]>([]);
  const [pointsLoading, setPointsLoading] = useState(false);
  const nowMs = useCoarseNow(30_000);

  const { upcomingMatches, completedMatches } = useMemo(() => {
    const upcoming: MyMatchRegistration[] = [];
    const completed: MyMatchRegistration[] = [];
    for (const m of matches) {
      if (m.tournament.status === 'Completed' || m.tournament.status === 'Cancelled') {
        completed.push(m);
      } else {
        upcoming.push(m);
      }
    }
    return { upcomingMatches: upcoming, completedMatches: completed };
  }, [matches]);

  const filtered = filter === 'upcoming' ? upcomingMatches : completedMatches;

  const openMatchDetails = (item: MyMatchRegistration) => {
    triggerTactileFeedback(soundHaptics);
    setSelectedMatch(item);
    if (onLoadJoinedPlayers) {
      setPlayersLoading(true);
      setJoinedPlayers([]);
      void onLoadJoinedPlayers(item.tournament.id)
        .then((players) => setJoinedPlayers(players))
        .catch(() => setJoinedPlayers([]))
        .finally(() => setPlayersLoading(false));
    }
    if (onLoadPointsTable) {
      setPointsLoading(true);
      setPointsRows([]);
      void onLoadPointsTable(item.tournament.id)
        .then((rows) => setPointsRows(rows))
        .catch(() => setPointsRows([]))
        .finally(() => setPointsLoading(false));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white uppercase">
            My Matches
          </h2>
          <p className="text-xs text-zinc-400">
            Access your locked slots, private Room ID &amp; Password vault, and final match results.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="My matches filter"
          className="flex items-center gap-1 p-1 rounded-xl bg-[#111116] border border-white/15 self-start"
        >
          {(
            [
              { id: 'upcoming', label: `Upcoming / Active (${upcomingMatches.length})` },
              { id: 'completed', label: `Completed (${completedMatches.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setFilter(tab.id);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.38)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-64 rounded-2xl border border-white/15 bg-[#111116] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/15 bg-[#111116] p-10 text-center space-y-3">
          <KeyRound className="h-8 w-8 text-violet-400 mx-auto" />
          <p className="text-base font-semibold text-white">
            {filter === 'upcoming'
              ? 'No upcoming or active joined matches'
              : 'No completed matches yet'}
          </p>
          <p className="text-sm text-zinc-400">
            {filter === 'upcoming'
              ? 'Join a match in the Arena to unlock your Room Vault credentials here.'
              : 'Once your matches finish, their final Result & Leaderboard tables will appear here.'}
          </p>
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(soundHaptics);
              onBrowseTournaments();
            }}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-sm font-semibold cursor-pointer active:scale-95 transition-all whitespace-nowrap"
          >
            Browse Arena
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const { tournament } = item;
            const roomLocked = Boolean(tournament.roomLocked);
            const roomReady =
              !roomLocked && Boolean(tournament.roomId && tournament.roomPassword);
            const isPast =
              tournament.status === 'Completed' || tournament.status === 'Cancelled';
            const mySlotText = formatTeamSlotsLabel(
              item.slotNumbers,
              tournament.mode,
              item.teamNumber,
              item.slotNumber,
              item.teamSlot
            );

            return (
              <TournamentMatchCard
                key={item.registrationId}
                tournament={tournament}
                customModes={customModes}
                modeImages={modeImages}
                brandEmblemUrl={brandEmblemUrl}
                brandName={brand.appName}
                brandShortTag={brand.appShortTag}
                currencySymbol={brand.currencySymbol}
                nowMs={nowMs}
                ariaLabel={`Open ${tournament.title}`}
                onCardClick={() => openMatchDetails(item)}
                actionLabel={isPast ? 'VIEW RESULT' : 'ROOM VAULT'}
                actionVariant="primary"
                subLine={
                  <p className="text-[11px] font-mono text-violet-300 tabular-nums mt-0.5 truncate">
                    {mySlotText}
                    {!isPast && (
                      <>
                        {' · '}
                        <span
                          className={
                            roomLocked
                              ? 'text-amber-300'
                              : roomReady
                              ? 'text-emerald-300'
                              : 'text-zinc-400'
                          }
                        >
                          {roomLocked
                            ? 'Room Locked'
                            : roomReady
                            ? 'Room ID Live'
                            : 'Room Pending'}
                        </span>
                      </>
                    )}
                  </p>
                }
              />
            );
          })}
        </div>
      )}

      {selectedMatch && (
        <MatchDetailModal
          tournament={selectedMatch.tournament}
          registration={selectedMatch}
          customModes={customModes}
          branding={brand}
          joinedPlayers={joinedPlayers}
          playersLoading={playersLoading}
          pointsRows={pointsRows}
          pointsLoading={pointsLoading}
          nowMs={nowMs}
          soundHaptics={soundHaptics}
          initialTab={
            selectedMatch.tournament.status === 'Completed' ||
            selectedMatch.tournament.hasPendingResult
              ? 'results'
              : 'vault'
          }
          onClose={() => setSelectedMatch(null)}
        />
      )}
    </div>
  );
};
