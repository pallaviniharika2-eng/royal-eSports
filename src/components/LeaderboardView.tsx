import React from 'react';
import { Crown, Crosshair, Trophy } from 'lucide-react';
import { resolveBrandConfig, triggerTactileFeedback } from '../lib/api';
import { LeaderboardCategory, LeaderboardEntry, WhiteLabelBrandConfig } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';
import { PlayerAvatar } from './PlayerAvatar';

const CATEGORIES: { id: LeaderboardCategory; label: string }[] = [
  { id: 'Weekly', label: 'Weekly' },
  { id: 'Solo BR', label: 'Solo BR' },
  { id: 'Squad', label: 'Squad' },
];

interface LeaderboardViewProps {
  category: LeaderboardCategory;
  entries: LeaderboardEntry[];
  branding?: WhiteLabelBrandConfig;
  loading: boolean;
  soundHaptics: boolean;
  onChangeCategory: (cat: LeaderboardCategory) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  category,
  entries,
  branding,
  loading,
  soundHaptics,
  onChangeCategory,
}) => {
  const brand = resolveBrandConfig(branding);
  const displayedEntries = entries;

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">
          Top {Math.max(100, entries.length)} Arena Standings
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white uppercase mt-0.5">
          {brand.appName} Leaderboard
        </h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          Verified standings across {entries.length} ranked competitors.
        </p>
      </div>

      {/* Sticky Category Switcher & Search Header */}
      <div className="sticky top-16 z-20 -mx-4 px-4 sm:mx-0 sm:px-3 py-2.5 sm:rounded-2xl bg-[#050507]/[0.97] border-y sm:border border-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Leaderboard category filter"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#111116] border border-white/10 w-full sm:w-auto"
          >
            {CATEGORIES.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    triggerTactileFeedback(soundHaptics);
                    onChangeCategory(tab.id);
                  }}
                  className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 rounded-lg text-xs font-bold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                    active
                      ? 'bg-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.38)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="h-96 rounded-2xl border border-white/10 bg-[#111116] animate-pulse" />
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111116] p-10 text-center space-y-2">
          <Trophy className="h-8 w-8 text-violet-400 mx-auto" />
          <h3 className="font-display text-xl font-bold text-white">
            No Rankings in {category} Yet
          </h3>
          <p className="text-xs text-zinc-400">
            New season standings are updated by the Owner and Staff after verified matches finish.
          </p>
        </div>
      ) : (
        <>
          {/* Compact Table View (Rank, Player Name, Kills, Points Balance) */}
          <section
            aria-label="Compact Leaderboard Table"
            className="rounded-2xl border border-white/10 bg-[#111116] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/10 bg-[#161321] flex items-center justify-between text-xs">
              <span className="font-semibold text-white inline-flex items-center gap-2">
                <Trophy className="h-4 w-4 text-violet-400" />
                <span>
                  {category} Standings ({displayedEntries.length})
                </span>
              </span>
              <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                100+ Ranked
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-[#0B0B0E] text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    <th className="py-2.5 pl-3.5 pr-2 w-14 whitespace-nowrap">Rank</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Player</th>
                    <th className="py-2.5 px-2 text-right w-16 whitespace-nowrap">Kills</th>
                    <th className="py-2.5 pl-2 pr-3.5 text-right w-24 whitespace-nowrap">
                      Points
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {displayedEntries.map((entry, idx) => {
                      const rank = entry.rank || idx + 1;
                      const isGold = rank === 1;
                      const isSilver = rank === 2;
                      const isBronze = rank === 3;

                      const rankBadgeClass = isGold
                        ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-black border-amber-200'
                        : isSilver
                        ? 'bg-gradient-to-br from-zinc-100 to-slate-300 text-black border-white/80'
                        : isBronze
                        ? 'bg-gradient-to-br from-amber-600 to-orange-800 text-amber-50 border-amber-500/60'
                        : rank <= 10
                        ? 'bg-violet-500/15 text-violet-200 border-violet-500/35'
                        : 'bg-[#050507] text-zinc-300 border-white/10';

                      const rowHighlight = isGold
                        ? 'bg-amber-400/[0.05]'
                        : isSilver
                        ? 'bg-slate-300/[0.04]'
                        : isBronze
                        ? 'bg-amber-700/[0.05]'
                        : 'hover:bg-white/[0.02]';

                      return (
                        <tr key={entry.id} className={rowHighlight}>
                          <td className="py-2 pl-3.5 pr-2 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center justify-center gap-0.5 h-7 min-w-[36px] px-1.5 rounded-lg border font-mono text-[11px] font-extrabold tabular-nums ${rankBadgeClass}`}
                            >
                              {isGold && <Crown className="h-3 w-3 shrink-0" />}
                              <span>#{rank}</span>
                            </span>
                          </td>

                          <td className="py-2 px-2 min-w-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayerAvatar
                                src={entry.avatarUrl}
                                name={entry.ign}
                                sizeClass="h-7 w-7"
                                roundedClass="rounded-lg"
                                textClass="text-[10px]"
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-white truncate max-w-[140px] sm:max-w-xs">
                                  {entry.ign}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate max-w-[140px] sm:max-w-xs">
                                  {entry.playerName}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-2 px-2 text-right font-mono font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center justify-end gap-1">
                              <Crosshair className="h-3 w-3 text-violet-400/80 shrink-0" />
                              <span>{entry.kills}</span>
                            </span>
                          </td>

                          <td className="py-2 pl-2 pr-3.5 text-right whitespace-nowrap">
                            <p className="font-mono font-extrabold text-white tabular-nums">
                              {entry.points.toLocaleString()}
                            </p>
                            {entry.bcEarned > 0 && (
                              <p className="font-mono text-[10px] text-amber-300/90 tabular-nums inline-flex items-center justify-end gap-0.5">
                                <BrutalCoinIcon className="h-2.5 w-2.5 shrink-0" />
                                <span>{entry.bcEarned.toLocaleString()} BC</span>
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
