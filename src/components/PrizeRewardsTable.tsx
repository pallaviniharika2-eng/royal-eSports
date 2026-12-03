import React from 'react';
import { Crosshair, Trophy } from 'lucide-react';
import { PrizeTier } from '../types';

interface PrizeRewardsTableProps {
  rows: PrizeTier[];
  prizePool: number;
}

function getRankBadgeText(label: string, idx: number): string {
  const hashMatch = label.match(/#\s*(\d+)/);
  if (hashMatch) return hashMatch[1];
  if (/per\s*kill/i.test(label)) return 'KILL';
  return String(idx + 1);
}

export const PrizeRewardsTable: React.FC<PrizeRewardsTableProps> = ({
  rows,
  prizePool,
}) => {
  if (!rows || rows.length === 0) return null;

  return (
    <div className="rounded-xl border border-purple-500/25 bg-[#050507] p-3 sm:p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-purple-400 shrink-0" />
          <span className="text-xs font-bold text-white uppercase tracking-wider">
            Prize Table &amp; Rewards
          </span>
        </div>
        <span className="text-[11px] font-mono text-purple-300/90 tabular-nums">
          Pool: {prizePool.toLocaleString()} BC
        </span>
      </div>

      {/* Header Strip: Black to Vibrant Purple Gradient */}
      <div className="flex items-center rounded-[4px] bg-gradient-to-r from-[#050507] via-[#2A0458] to-[#7C00FF] py-2.5 select-none">
        <div className="w-[50px] sm:w-[58px] shrink-0 text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
          RANK
        </div>
        <div className="flex-1 min-w-0 pl-3 pr-2 font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
          PRIZE TIER
        </div>
        <div className="w-[98px] sm:w-[122px] shrink-0 text-center font-display text-sm sm:text-base font-extrabold uppercase tracking-wider text-white">
          WIN
        </div>
      </div>

      {/* Prize Tier Rows */}
      <div className="space-y-2">
        {rows.map((tier, idx) => {
          const badge = getRankBadgeText(tier.label, idx);
          const isKillRow = badge === 'KILL';

          return (
            <div
              key={`${tier.label}-${idx}`}
              className="relative flex items-stretch min-h-[44px] sm:min-h-[48px] rounded-[4px] overflow-hidden bg-gradient-to-r from-[#050507] via-[#1C033D] to-[#5208A8] border border-purple-500/20"
            >
              {/* Left Angled Purple Rank Block */}
              <div className="w-[50px] sm:w-[58px] shrink-0 bg-gradient-to-br from-[#8B2EFF] to-[#6E00E6] prize-rank-cut flex items-center justify-center">
                {isKillRow ? (
                  <span className="flex flex-col items-center justify-center gap-0.5 text-white leading-none">
                    <Crosshair className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-display text-[9px] font-extrabold tracking-wider">
                      KILL
                    </span>
                  </span>
                ) : (
                  <span className="font-display text-lg sm:text-xl font-extrabold text-white tabular-nums leading-none">
                    {badge}
                  </span>
                )}
              </div>

              {/* Tier Name & Note */}
              <div className="flex-1 min-w-0 flex flex-col justify-center pl-3 pr-2 py-1.5">
                <p className="text-xs sm:text-sm font-bold text-white truncate tracking-wide">
                  {tier.label}
                </p>
                {tier.note && (
                  <p className="text-[10px] text-purple-200/75 truncate">
                    {tier.note}
                  </p>
                )}
              </div>

              {/* Right Angled Lavender Win Prize Block */}
              <div className="w-[98px] sm:w-[122px] shrink-0 bg-gradient-to-r from-[#CFA3FF] via-[#E8D0FF] to-[#FAF5FF] prize-win-cut flex items-center justify-end pr-2.5 sm:pr-3.5 pl-5">
                <span
                  className={`font-display text-sm sm:text-base font-extrabold tabular-nums whitespace-nowrap ${
                    tier.reward > 0 ? 'text-[#14022B]' : 'text-[#4A2875]'
                  }`}
                >
                  {tier.reward === 0 ? '0 BC' : `${tier.reward.toLocaleString()} BC`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
