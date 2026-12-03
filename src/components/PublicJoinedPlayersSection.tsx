import React, { useMemo } from 'react';
import { Lock, Shuffle, Users } from 'lucide-react';
import { PublicJoinedPlayer, TournamentMode } from '../types';
import { formatTeamSlotsLabel, getTeamSizeForMode } from '../lib/api';

interface PublicJoinedPlayersSectionProps {
  players: PublicJoinedPlayer[];
  joinedSlots: number;
  totalSlots: number;
  mode?: TournamentMode;
  loading: boolean;
  selectable?: boolean;
  selectedSlotNumber?: number | null;
  selectedSlotNumbers?: number[];
  mySlotNumbers?: number[];
  onSelectSlot?: (slotNumber: number) => void;
  onQuickPickRandom?: () => void;
}

export const PublicJoinedPlayersSection: React.FC<PublicJoinedPlayersSectionProps> = ({
  players,
  joinedSlots,
  totalSlots,
  mode = 'Solo',
  loading,
  selectable = false,
  selectedSlotNumber = null,
  selectedSlotNumbers,
  mySlotNumbers = [],
  onSelectSlot,
  onQuickPickRandom,
}) => {
  const safeTotalSlots = Math.max(1, Number(totalSlots) || 1);
  const safeJoinedSlots = Math.max(0, Number(joinedSlots) || 0);
  const teamSize = getTeamSizeForMode(mode);
  const isTeamMode = teamSize > 1;
  const totalTeams = isTeamMode ? Math.max(1, Math.ceil(safeTotalSlots / teamSize)) : 0;

  const activeSelectedSlots = useMemo(() => {
    if (selectedSlotNumbers && selectedSlotNumbers.length > 0) {
      return Array.from(
        new Set(selectedSlotNumbers.filter((n) => Number.isInteger(n) && n > 0))
      ).sort((a, b) => a - b);
    }
    if (selectedSlotNumber && selectedSlotNumber > 0) {
      return [selectedSlotNumber];
    }
    return [] as number[];
  }, [selectedSlotNumbers, selectedSlotNumber]);

  const selectedSlotSet = useMemo(() => new Set(activeSelectedSlots), [activeSelectedSlots]);
  const mySlotSet = useMemo(
    () => new Set(mySlotNumbers.filter((n) => Number.isInteger(n) && n > 0)),
    [mySlotNumbers]
  );

  const slotMap = useMemo(() => {
    const map = new Map<number, PublicJoinedPlayer>();
    players.forEach((p, idx) => {
      const slot = Number(p.slotNumber) || idx + 1;
      map.set(slot, p);
    });
    return map;
  }, [players]);

  const hasOpenSlot = useMemo(() => {
    for (let s = 1; s <= safeTotalSlots; s += 1) {
      if (!slotMap.has(s)) return true;
    }
    return false;
  }, [safeTotalSlots, slotMap]);

  return (
    <div className="rounded-xl bg-[#050507] border border-white/15 p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
            <Users className="h-4 w-4 text-violet-400 shrink-0" />
            <span>
              {selectable
                ? isTeamMode
                  ? 'Select Team & Slot(s)'
                  : 'Select Open Slot'
                : isTeamMode
                ? 'Team & Slot Grid'
                : 'Match Slots'}
            </span>
          </span>
          {selectable && (
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isTeamMode
                ? 'Tap 1 or multiple open slots in the same team, or pick a random open slot.'
                : 'Tap any open slot or use Quick Pick Random Slot.'}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectable && onQuickPickRandom && hasOpenSlot && (
            <button
              type="button"
              onClick={onQuickPickRandom}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#16161E] hover:bg-violet-600/20 border border-violet-500/40 text-[11px] font-semibold text-violet-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            >
              <Shuffle className="h-3.5 w-3.5 text-violet-300 shrink-0" />
              <span>Random Slot</span>
            </button>
          )}
          <span className="text-xs font-mono font-semibold text-zinc-300 tabular-nums">
            {selectable && activeSelectedSlots.length > 0
              ? `${formatTeamSlotsLabel(activeSelectedSlots, mode)} · `
              : ''}
            {safeJoinedSlots}/{safeTotalSlots}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-lg bg-[#111116] animate-pulse" />
          ))}
        </div>
      ) : isTeamMode ? (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
          {Array.from({ length: totalTeams }, (_, teamIdx) => {
            const teamNumber = teamIdx + 1;
            const slotsInTeam = Array.from({ length: teamSize }, (__, slotIdx) => {
              const teamSlot = slotIdx + 1;
              const globalSlot = teamIdx * teamSize + teamSlot;
              if (globalSlot > safeTotalSlots) return null;
              return {
                globalSlot,
                teamSlot,
                occupant: slotMap.get(globalSlot),
              };
            }).filter(
              (
                item
              ): item is {
                globalSlot: number;
                teamSlot: number;
                occupant: PublicJoinedPlayer | undefined;
              } => item !== null
            );

            const filledInTeam = slotsInTeam.filter((s) => Boolean(s.occupant)).length;
            const customTeamName = slotsInTeam.find(
              (s) =>
                s.occupant?.teamName?.trim() &&
                s.occupant.teamName.trim().toLowerCase() !== `team ${teamNumber}`
            )?.occupant?.teamName?.trim();

            return (
              <div
                key={teamNumber}
                className="rounded-lg bg-[#111116] border border-white/10 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-violet-300 shrink-0">
                      Team {teamNumber}
                    </span>
                    {customTeamName && (
                      <span className="text-[11px] text-zinc-400 truncate">
                        · {customTeamName}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                    {filledInTeam}/{slotsInTeam.length} Filled
                  </span>
                </div>

                <div
                  className={`grid gap-1.5 ${
                    teamSize === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {slotsInTeam.map(({ globalSlot, teamSlot, occupant }) => {
                    const isMine = mySlotSet.has(globalSlot);
                    if (occupant) {
                      const playerName =
                        occupant.ign?.trim() ||
                        occupant.teamName?.trim() ||
                        `Player #${globalSlot}`;
                      return (
                        <div
                          key={globalSlot}
                          className={`rounded-md border px-2 py-1.5 min-w-0 ${
                            isMine
                              ? 'bg-violet-500/15 border-violet-400/55'
                              : 'bg-[#17171F] border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`text-[10px] font-mono font-semibold tabular-nums ${
                                isMine ? 'text-violet-300' : 'text-zinc-300'
                              }`}
                            >
                              Slot {teamSlot}
                            </span>
                            <Lock
                              className={`h-2.5 w-2.5 shrink-0 ${
                                isMine ? 'text-violet-300' : 'text-zinc-400'
                              }`}
                            />
                          </div>
                          <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                            {playerName}
                          </p>
                        </div>
                      );
                    }
                    const isSelected = selectable && selectedSlotSet.has(globalSlot);
                    if (selectable && onSelectSlot) {
                      return (
                        <button
                          key={globalSlot}
                          type="button"
                          onClick={() => onSelectSlot(globalSlot)}
                          className={`min-h-[44px] rounded-md px-2 py-1.5 min-w-0 text-left border transition-all cursor-pointer active:scale-95 ${
                            isSelected
                              ? 'bg-[#7C3AED] border-violet-300 text-white shadow-[0_0_12px_rgba(124,58,237,0.45)]'
                              : 'bg-[#050507] border-dashed border-white/20 hover:border-violet-400/60 text-zinc-300'
                          }`}
                        >
                          <span
                            className={`text-[10px] font-mono tabular-nums block ${
                              isSelected ? 'text-violet-100 font-bold' : 'text-zinc-400'
                            }`}
                          >
                            Slot {teamSlot}
                          </span>
                          <span className="text-[11px] font-semibold block mt-0.5">
                            {isSelected ? 'Selected' : 'Open'}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <div
                        key={globalSlot}
                        className="rounded-md bg-[#050507] border border-dashed border-white/10 px-2 py-1.5 min-w-0"
                      >
                        <span className="text-[10px] font-mono text-zinc-500 tabular-nums block">
                          Slot {teamSlot}
                        </span>
                        <span className="text-[11px] text-zinc-500 block mt-0.5">Open</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
          {Array.from({ length: safeTotalSlots }, (_, idx) => {
            const slotNum = idx + 1;
            const occupant = slotMap.get(slotNum);
            const isSelected = selectable && selectedSlotSet.has(slotNum);
            const isMine = mySlotSet.has(slotNum);
            if (occupant) {
              const playerName =
                occupant.ign?.trim() || occupant.teamName?.trim() || `Player #${slotNum}`;
              return (
                <div
                  key={slotNum}
                  className={`rounded-lg border px-2.5 py-1.5 min-w-0 ${
                    isMine
                      ? 'bg-violet-500/15 border-violet-400/55'
                      : 'bg-[#17171F] border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        isMine ? 'text-violet-300 font-semibold' : 'text-zinc-400'
                      }`}
                    >
                      Slot #{slotNum}
                    </span>
                    <Lock
                      className={`h-2.5 w-2.5 shrink-0 ${
                        isMine ? 'text-violet-300' : 'text-zinc-400'
                      }`}
                    />
                  </div>
                  <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                    {playerName}
                  </p>
                </div>
              );
            }
            if (selectable && onSelectSlot) {
              return (
                <button
                  key={slotNum}
                  type="button"
                  onClick={() => onSelectSlot(slotNum)}
                  className={`min-h-[44px] rounded-lg px-2.5 py-1.5 text-left border transition-all cursor-pointer active:scale-95 ${
                    isSelected
                      ? 'bg-[#7C3AED] border-violet-300 text-white shadow-[0_0_12px_rgba(124,58,237,0.45)]'
                      : 'bg-[#050507] border-dashed border-white/20 hover:border-violet-400/60 text-zinc-300'
                  }`}
                >
                  <span
                    className={`text-[10px] font-mono tabular-nums block ${
                      isSelected ? 'text-violet-100 font-bold' : 'text-zinc-400'
                    }`}
                  >
                    Slot #{slotNum}
                  </span>
                  <span className="text-[11px] font-semibold block mt-0.5">
                    {isSelected ? 'Selected' : 'Open'}
                  </span>
                </button>
              );
            }
            return (
              <div
                key={slotNum}
                className="rounded-lg bg-[#050507] border border-dashed border-white/10 px-2.5 py-1.5 min-w-0"
              >
                <span className="text-[10px] font-mono text-zinc-500 tabular-nums block">
                  Slot #{slotNum}
                </span>
                <span className="text-[11px] text-zinc-500 block mt-0.5">Open</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
