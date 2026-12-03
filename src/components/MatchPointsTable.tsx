import React from 'react';
import { Clock, Crosshair, Crown, Trophy } from 'lucide-react';
import { DEFAULT_BRAND_CONFIG, isBrScoringFormat } from '../lib/api';
import { CustomGameMode, MatchPointsRow, TournamentFormat } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';

interface MatchPointsTableProps {
  rows: MatchPointsRow[];
  loading: boolean;
  perKillPrize?: number;
  format?: TournamentFormat;
  winPrize?: number;
  customModes?: CustomGameMode[];
  isResultPending?: boolean;
  currencySymbol?: string;
}

export const MatchPointsTable: React.FC<MatchPointsTableProps> = ({
  rows,
  loading,
  perKillPrize = 0,
  format = 'Battle Royale',
  winPrize = 0,
  customModes,
  isResultPending = false,
  currencySymbol = DEFAULT_BRAND_CONFIG.currencySymbol,
}) => {
  const safePerKillInput = Math.max(0, Number(perKillPrize) || 0);
  const safeWinPrize = Math.max(0, Number(winPrize) || 0);

  const isWinBased =
    format === 'Clash Squad' ||
    format === 'Lone Wolf' ||
    (customModes
      ? !isBrScoringFormat(format, customModes)
      : format !== 'Battle Royale' &&
        safePerKillInput <= 0 &&
        !rows.some((r) => Math.max(0, Number(r.kills) || 0) > 0));

  if (loading) {
    return (
      <div className="rounded-xl border border-white/15 bg-[#050507] p-3.5 space-y-2">
        <div className="h-9 rounded-lg bg-[#1A1026] animate-pulse" />
        <div className="h-10 rounded-lg bg-[#111116] animate-pulse" />
        <div className="h-10 rounded-lg bg-[#111116] animate-pulse" />
        <div className="h-10 rounded-lg bg-[#111116] animate-pulse" />
      </div>
    );
  }

  if (rows.length === 0) {
    if (isResultPending) {
      return (
        <div className="rounded-xl border border-sky-400/35 bg-[#0D131D] px-4 py-6 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Result Pending</span>
          </div>
          <p className="text-xs text-zinc-200 font-medium">
            Official scores &amp; {currencySymbol} payouts are being verified by Marshals.
          </p>
          <p className="text-[11px] text-zinc-400">
            The complete result leaderboard will appear here once verified.
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-dashed border-white/15 bg-[#050507] px-4 py-6 text-center space-y-1.5">
        <Trophy className="h-6 w-6 text-violet-400/80 mx-auto" />
        <p className="text-xs font-semibold text-zinc-200">
          {isWinBased ? 'Match winner not published yet' : 'Result leaderboard not published yet'}
        </p>
        <p className="text-[11px] text-zinc-400">
          {isWinBased
            ? `Final Winner and Win Prize (${currencySymbol}) will appear here once the match concludes.`
            : `Final Rank, Kills, Kill ${currencySymbol}, Survival ${currencySymbol}, and Total Won ${currencySymbol} will appear here once published.`}
        </p>
      </div>
    );
  }

  const effectivePerKill = isWinBased
    ? 0
    : safePerKillInput || Math.max(0, Number(rows[0]?.perKillPrize) || 0);
  const sortedRows = [...rows].sort((a, b) => (Number(a.rank) || 999) - (Number(b.rank) || 999));

  return (
    <div className="rounded-2xl border border-white/15 bg-[#050507] p-3 sm:p-4 space-y-3">
      {/* Header Meta */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-violet-400 shrink-0" />
          <span className="text-xs font-bold text-white uppercase tracking-wider">
            Result &amp; Leaderboard
          </span>
          <span aria-hidden="true" className="text-zinc-600">
            ·
          </span>
          <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {sortedRows.length} {sortedRows.length === 1 ? 'Entry' : 'Entries'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-violet-300 tabular-nums">
          {isWinBased
            ? safeWinPrize > 0
              ? `Win Prize: ${safeWinPrize.toLocaleString()} ${currencySymbol}`
              : 'Winner Takes Prize'
            : effectivePerKill > 0
            ? `${effectivePerKill.toLocaleString()} ${currencySymbol}/Kill · Kill + Survival`
            : `Kill + Survival ${currencySymbol}`}
        </span>
      </div>

      {/* Responsive Clean Table */}
      <div className="overflow-x-auto rounded-xl border border-white/15 bg-[#111116]">
        {isWinBased ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#1E0A36] via-[#170929] to-[#120A1E] border-b border-violet-500/30 text-[10px] font-display font-extrabold uppercase tracking-wider text-zinc-200">
                <th className="py-2.5 pl-3 pr-2 w-14 whitespace-nowrap">Rank</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Player / Team</th>
                <th className="py-2.5 px-2 text-center w-24 whitespace-nowrap">Result</th>
                <th className="py-2.5 pl-2 pr-3 text-right w-28 whitespace-nowrap">
                  Win Prize ({currencySymbol})
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] text-xs">
              {sortedRows.map((row, idx) => {
                const displayRank = Math.max(1, Number(row.rank) || idx + 1);
                const winAmount = Math.max(
                  0,
                  Number(row.totalPrize ?? row.bcReward) || 0
                );
                const isWinner =
                  winAmount > 0 ||
                  Math.max(0, Number(row.placementPoints) || 0) > 0 ||
                  displayRank === 1;
                const playerName =
                  row.ign?.trim() || row.teamName?.trim() || `Player #${displayRank}`;

                return (
                  <tr
                    key={row.id ?? `${displayRank}-${idx}`}
                    className={
                      isWinner
                        ? 'bg-amber-500/[0.07]'
                        : 'hover:bg-white/[0.02]'
                    }
                  >
                    <td className="py-2.5 pl-3 pr-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center h-7 min-w-[32px] px-1.5 rounded-md border font-mono text-xs font-extrabold tabular-nums ${
                          displayRank === 1
                            ? 'bg-amber-400/20 border-amber-400/55 text-amber-300'
                            : 'bg-[#050507] border-white/15 text-zinc-300'
                        }`}
                      >
                        #{displayRank}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 min-w-0">
                      <p className="font-bold text-white truncate max-w-[150px] sm:max-w-xs">
                        {playerName}
                      </p>
                      {row.teamName?.trim() && row.teamName.trim() !== playerName && (
                        <p className="text-[11px] text-zinc-400 truncate max-w-[150px] sm:max-w-xs">
                          {row.teamName.trim()}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      {isWinner ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          <Crown className="h-3 w-3 shrink-0" />
                          <span>Winner</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-zinc-400">
                          Runner-Up
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap font-mono font-extrabold tabular-nums">
                      <span
                        className={`inline-flex items-center justify-end gap-1 ${
                          winAmount > 0 ? 'text-amber-300' : 'text-zinc-400 font-semibold'
                        }`}
                      >
                        {winAmount > 0 && <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />}
                        <span>
                          {winAmount > 0
                            ? `${winAmount.toLocaleString()} ${currencySymbol}`
                            : `0 ${currencySymbol}`}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[490px] text-left border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#1E0A36] via-[#170929] to-[#120A1E] border-b border-violet-500/30 text-[10px] font-display font-extrabold uppercase tracking-wider text-zinc-200">
                <th className="py-2.5 pl-3 pr-2 w-12 whitespace-nowrap">Rank</th>
                <th className="py-2.5 px-2 whitespace-nowrap">Player / Team</th>
                <th className="py-2.5 px-2 text-right w-16 whitespace-nowrap">
                  <span className="inline-flex items-center justify-end gap-1">
                    <Crosshair className="h-3 w-3 text-violet-300 shrink-0" />
                    <span>Kills</span>
                  </span>
                </th>
                <th className="py-2.5 px-2 text-right w-20 whitespace-nowrap">
                  Kill {currencySymbol}
                </th>
                <th className="py-2.5 px-2 text-right w-24 whitespace-nowrap">
                  Survival {currencySymbol}
                </th>
                <th className="py-2.5 pl-2 pr-3 text-right w-24 whitespace-nowrap">
                  Total Won
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] text-xs">
              {sortedRows.map((row, idx) => {
                const displayRank = Math.max(1, Number(row.rank) || idx + 1);
                const safeKills = Math.max(0, Number(row.kills) || 0);
                const rowPerKill = Math.max(
                  0,
                  Number(row.perKillPrize ?? effectivePerKill) || 0
                );
                const killBc = Math.max(
                  0,
                  Number(row.killPrize ?? safeKills * rowPerKill) || 0
                );
                const survivalBc = Math.max(0, Number(row.bcReward) || 0);
                const totalWon = Math.max(
                  0,
                  Number(row.totalPrize ?? killBc + survivalBc) || 0
                );
                const playerName =
                  row.ign?.trim() || row.teamName?.trim() || `Player #${displayRank}`;
                const isFirst = displayRank === 1;
                const isTopThree = displayRank <= 3;

                return (
                  <tr
                    key={row.id ?? `${displayRank}-${idx}`}
                    className={
                      isFirst
                        ? 'bg-amber-500/[0.07]'
                        : isTopThree
                        ? 'bg-violet-500/[0.05]'
                        : 'hover:bg-white/[0.02]'
                    }
                  >
                    <td className="py-2.5 pl-3 pr-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center gap-0.5 h-7 min-w-[32px] px-1.5 rounded-md border font-mono text-xs font-extrabold tabular-nums ${
                          isFirst
                            ? 'bg-amber-400/20 border-amber-400/55 text-amber-300'
                            : isTopThree
                            ? 'bg-violet-500/15 border-violet-400/40 text-violet-200'
                            : 'bg-[#050507] border-white/15 text-zinc-300'
                        }`}
                      >
                        {isFirst && <Crown className="h-3 w-3 shrink-0" />}
                        <span>#{displayRank}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 min-w-0">
                      <p className="font-bold text-white truncate max-w-[140px] sm:max-w-[190px]">
                        {playerName}
                      </p>
                      {row.teamName?.trim() && row.teamName.trim() !== playerName && (
                        <p className="text-[11px] text-zinc-400 truncate max-w-[140px] sm:max-w-[190px]">
                          {row.teamName.trim()}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-white tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center justify-end gap-1">
                        <Crosshair className="h-3 w-3 text-violet-400/80 shrink-0" />
                        <span>{safeKills}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                      {killBc.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                      {survivalBc.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-2 pr-3 text-right font-mono font-extrabold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          totalWon > 0 ? 'text-amber-300' : 'text-zinc-400 font-semibold'
                        }
                      >
                        {totalWon.toLocaleString()} {currencySymbol}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
