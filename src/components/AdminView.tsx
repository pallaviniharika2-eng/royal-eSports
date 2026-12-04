import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  KeyRound,
  Trophy,
  Edit3,
  CheckCircle2,
  X,
  Image as ImageIcon,
  Camera,
  Wallet,
  Shield,
  Users,
  UserPlus,
  Ban,
  RotateCcw,
  ClipboardCheck,
  Activity,
  Lock,
  Gift,
  BarChart3,
  Search,
  Send,
  Crown,
  Table2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Save,
  AlertTriangle,
  Eye,
  EyeOff,
  Unlock,
  Flame,
  Swords,
  Crosshair,
  Sparkles,
  Sliders,
  ChevronLeft,
  Copy,
  Palette,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import {
  ASSETS,
  DEFAULT_BRAND_CONFIG,
  ROLE_ACCESS_POLICY,
  findCustomMode,
  formatMatchTime,
  formatRelativeTime,
  getDefaultIstStartTimeIso,
  getDefaultMapForFormat,
  getDefaultModeForFormat,
  getDefaultSlotsForFormat,
  getLockedSlotsForMode,
  getMapImage,
  getMapsForFormat,
  formatTeamSlotsLabel,
  getMatchStatusInfo,
  getModesForFormat,
  getPerKillPrize,
  getSafeBannerExternalHref,
  getWinPrize,
  isBrScoringFormat,
  isPerKillTier,
  normalizeExternalLinkUrl,
  resolveBrandConfig,
} from '../lib/api';
import { ImagePickerField } from './ImagePickerField';
import { BrutalCoinIcon } from './BrutalCoinIcon';
import { IstDateTimePicker } from './IstDateTimePicker';
import { MatchPointsTable } from './MatchPointsTable';
import { LiveMatchCountdown, useCoarseNow } from './LiveMatchCountdown';
import { TournamentMatchCard } from './TournamentMatchCard';
import {
  AdminOverviewStats,
  AdminPlayerLookup,
  AdminReferralRecord,
  AdminReferralStats,
  AppMediaConfig,
  AuditLogEntry,
  ClientResetOptions,
  ClientResetResult,
  CommunityLinks,
  CustomGameMode,
  EntryType,
  LeaderboardCategory,
  LeaderboardEntry,
  MatchPlayerEntry,
  MatchPointsRow,
  MatchPointsRowInput,
  ModeCategoryKey,
  ModeScoringStyle,
  PrizeTier,
  PromoBanner,
  ReferralConfig,
  ReferralQualifyingRule,
  StaffMember,
  StaffPermissions,
  SupportTicket,
  TicketStatus,
  Tournament,
  TournamentFormat,
  TournamentMap,
  TournamentMode,
  TournamentStatus,
  UserProfile,
  WalletRequest,
  WhiteLabelBrandConfig,
} from '../types';

function buildPresetPrizeTable(
  preset: 'top3' | 'allSlots' | 'winner' | 'practice',
  format: TournamentFormat,
  prizePool: number,
  slotCount = 4,
  customModes?: CustomGameMode[]
): PrizeTier[] {
  const pool = Math.max(0, Math.round(Number(prizePool) || 0));
  const slots = Math.max(2, Math.min(200, Math.round(Number(slotCount) || 4)));
  const isBrStyle = isBrScoringFormat(format, customModes);

  if (preset === 'practice') {
    return [
      {
        label: 'Free Practice Match',
        reward: 0,
        note: 'No BC payout — bragging rights & rank practice',
      },
    ];
  }
  if (preset === 'winner') {
    return [
      {
        label: 'Rank #1 (Winner)',
        reward: pool,
        note: isBrStyle ? 'Booyah Champion' : 'Match Winner',
      },
    ];
  }
  if (preset === 'allSlots') {
    const rawWeights = Array.from({ length: slots }, (_, i) => Math.pow(slots - i, 1.35) + 0.5);
    const weightSum = rawWeights.reduce((a, b) => a + b, 0);
    let distributed = 0;
    return rawWeights.map((w, idx) => {
      const rank = idx + 1;
      const amount =
        pool === 0
          ? 0
          : idx === slots - 1
          ? Math.max(0, pool - distributed)
          : Math.round((pool * w) / weightSum);
      distributed += amount;
      return {
        label:
          rank === 1
            ? isBrStyle
              ? 'Rank #1 (Booyah)'
              : 'Rank #1 (Winner)'
            : `Rank #${rank}`,
        reward: amount,
      };
    });
  }
  if (slots <= 2) {
    const first = Math.round(pool * 0.75);
    const second = Math.max(0, pool - first);
    return [
      { label: 'Rank #1 (Winner)', reward: first },
      { label: 'Rank #2 (Runner-Up)', reward: second },
    ];
  }
  if (isBrStyle) {
    const first = Math.round(pool * 0.5);
    const second = Math.round(pool * 0.25);
    const third = Math.max(0, pool - first - second);
    const perKill = pool >= 400 ? Math.max(10, Math.round(pool / 50)) : 0;
    const rows: PrizeTier[] = [
      { label: 'Rank #1 (Booyah Survival)', reward: first },
      { label: 'Rank #2 (Survival)', reward: second },
      { label: 'Rank #3 (Survival)', reward: third },
    ];
    if (perKill > 0) {
      rows.push({
        label: 'Per Kill Bonus',
        reward: perKill,
        note: 'Paid per confirmed elimination',
      });
    }
    return rows;
  }
  return [{ label: 'Rank #1 (Winner)', reward: pool, note: 'Match Winner Prize' }];
}

function getBuilderRankBadge(label: string, idx: number): string {
  const hashMatch = label.match(/#\s*(\d+)/);
  if (hashMatch) return hashMatch[1];
  if (/per\s*kill/i.test(label)) return 'KILL';
  return String(idx + 1);
}

function upsertPerKillInPrizeTable(
  rows: PrizeTier[],
  perKillValue: number,
  format: TournamentFormat,
  customModes?: CustomGameMode[]
): PrizeTier[] {
  const nonKillRows = rows.filter((r) => !isPerKillTier(r));
  if (!isBrScoringFormat(format, customModes)) {
    return nonKillRows;
  }
  const cleanPerKill = Math.max(0, Math.round(Number(perKillValue) || 0));
  if (cleanPerKill > 0) {
    return [
      ...nonKillRows,
      {
        label: 'Per Kill Bonus',
        reward: cleanPerKill,
        note: 'Paid per confirmed elimination',
      },
    ];
  }
  if (nonKillRows.length > 0) {
    return nonKillRows;
  }
  return [{ label: 'Per Kill Bonus', reward: 0 }];
}

function getSurvivalFirstPrize(rows: PrizeTier[], fallbackPool: number): number {
  const nonKill = rows.filter((r) => !isPerKillTier(r));
  const firstTier =
    nonKill.find((r) => /#\s*1\b|\bbooyah\b|\bsurvival\b|\bwinner\b/i.test(r.label)) ?? nonKill[0];
  if (firstTier) {
    return Math.max(0, Math.round(Number(firstTier.reward) || 0));
  }
  return Math.max(0, Math.round(fallbackPool || 0));
}

function upsertSurvivalFirstPrize(rows: PrizeTier[], value: number): PrizeTier[] {
  const cleanVal = Math.max(0, Math.round(Number(value) || 0));
  const nonKillIdx = rows.findIndex((r) => !isPerKillTier(r) && /#\s*1\b|\bbooyah\b|\bwinner\b/i.test(r.label));
  const fallbackIdx = nonKillIdx >= 0 ? nonKillIdx : rows.findIndex((r) => !isPerKillTier(r));
  if (fallbackIdx >= 0) {
    return rows.map((r, i) => (i === fallbackIdx ? { ...r, reward: cleanVal } : r));
  }
  return [{ label: 'Rank #1 (Booyah Survival)', reward: cleanVal }, ...rows];
}

function upsertWinPrizeInTable(rows: PrizeTier[], winPrizeValue: number): PrizeTier[] {
  const cleanVal = Math.max(0, Math.round(Number(winPrizeValue) || 0));
  const nonKillRows = rows.filter((r) => !isPerKillTier(r));
  const targetIdx = nonKillRows.findIndex((r) => /#\s*1\b|\bwinner\b/i.test(r.label));
  if (targetIdx >= 0) {
    return nonKillRows.map((r, i) => (i === targetIdx ? { ...r, reward: cleanVal } : r));
  }
  if (nonKillRows.length > 0) {
    return nonKillRows.map((r, i) => (i === 0 ? { ...r, reward: cleanVal } : r));
  }
  return [{ label: 'Rank #1 (Winner)', reward: cleanVal, note: 'Match Winner Prize' }];
}

const MatchContextHeader: React.FC<{
  match: Tournament;
  customModes?: CustomGameMode[];
  distributedBc?: number;
}> = ({ match, customModes, distributedBc }) => {
  const statusInfo = getMatchStatusInfo(match);
  const isBR = isBrScoringFormat(match.format, customModes);
  const perKill = isBR ? getPerKillPrize(match, customModes) : 0;
  const winPrize = getWinPrize(match);
  const entryLabel =
    match.entryType === 'Free' || match.entryFee === 0
      ? 'Free (0 BC)'
      : `${match.entryFee.toLocaleString()} BC`;

  const showTracker = typeof distributedBc === 'number';
  const poolTotal = Math.max(0, Number(match.prizePool) || 0);
  const trackerPct =
    poolTotal > 0 && showTracker
      ? Math.min(100, Math.round((distributedBc / poolTotal) * 100))
      : distributedBc && distributedBc > 0
      ? 100
      : 0;
  const overBudget = showTracker && poolTotal > 0 && distributedBc > poolTotal;

  return (
    <div className="rounded-xl border border-white/15 bg-[#07070A] px-3.5 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 text-xs">
          <span className="font-mono font-bold text-violet-300 shrink-0">
            #BE-{match.id}
          </span>
          <span aria-hidden="true" className="text-zinc-600">
            ·
          </span>
          <span className="font-semibold text-white truncate">{match.title}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.prizesCredited && (
            <span className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1">
              <Lock className="h-2.5 w-2.5 shrink-0" />
              <span>Prizes Locked</span>
            </span>
          )}
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border shrink-0 ${statusInfo.badgeClass}`}
          >
            {statusInfo.label}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-3 gap-y-1.5 pt-2 border-t border-white/10 text-[11px]">
        <div className="min-w-0">
          <p className="text-zinc-500">Mode &amp; Type</p>
          <p className="font-semibold text-zinc-200 truncate">
            {match.format} · {match.mode}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-zinc-500">Map</p>
          <p className="font-semibold text-zinc-200 truncate">{match.map}</p>
        </div>
        <div className="min-w-0">
          <p className="text-zinc-500">Entry Fee</p>
          <p className="font-mono font-semibold text-white tabular-nums truncate">
            {entryLabel}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-zinc-500">{isBR ? 'Per-Kill Prize' : 'Win Prize'}</p>
          <p className="font-mono font-semibold text-amber-300 tabular-nums truncate">
            {isBR
              ? `${perKill.toLocaleString()} BC / Kill`
              : `${winPrize.toLocaleString()} BC`}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-zinc-500">Date &amp; Time</p>
          <p className="font-mono text-zinc-200 tabular-nums truncate">
            {formatMatchTime(match.startTime)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-zinc-500">Slots</p>
          <p className="font-mono font-semibold text-zinc-200 tabular-nums">
            {match.joinedSlots}/{match.totalSlots} Joined
          </p>
        </div>
      </div>

      {showTracker && (
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-400 font-medium">Live Prize Pool Tracker</span>
            <span
              className={`font-mono font-bold tabular-nums inline-flex items-center gap-1.5 ${
                overBudget ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              <span>
                Distributed: {distributedBc.toLocaleString()} BC / {poolTotal.toLocaleString()} BC
              </span>
              {overBudget && (
                <span className="text-[10px] text-amber-300 font-semibold">
                  (+{(distributedBc - poolTotal).toLocaleString()} BC over pool)
                </span>
              )}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#1C1C20] overflow-hidden border border-white/10">
            <div
              className={`h-full transition-all duration-200 ${
                overBudget ? 'bg-amber-400' : 'bg-[#7C3AED]'
              }`}
              style={{ width: `${trackerPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface PrizeTableBuilderProps {
  rows: PrizeTier[];
  format: TournamentFormat;
  totalSlots: number;
  prizePool: number;
  customModes?: CustomGameMode[];
  canSyncPrizePool: boolean;
  currencySymbol?: string;
  readOnly?: boolean;
  onChange: (rows: PrizeTier[]) => void;
  onSyncPrizePool?: (totalBc: number) => void;
}

const PrizeTableBuilder: React.FC<PrizeTableBuilderProps> = ({
  rows,
  format,
  totalSlots,
  prizePool,
  customModes,
  canSyncPrizePool,
  currencySymbol = DEFAULT_BRAND_CONFIG.currencySymbol,
  readOnly = false,
  onChange,
  onSyncPrizePool,
}) => {
  const slotCount = Math.max(2, Math.min(200, Math.round(Number(totalSlots) || 4)));
  const fixedTotal = rows.reduce((sum, r) => {
    if (/per\s*kill/i.test(r.label)) return sum;
    return sum + Math.max(0, Math.round(Number(r.reward) || 0));
  }, 0);

  const isBRFormat = isBrScoringFormat(format, customModes);
  const hasKillRow = rows.some((r) => isPerKillTier(r));

  return (
    <div className="rounded-xl border border-purple-500/25 bg-[#050507] p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Crosshair className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            <span>
              {isBRFormat ? 'Survival / Rank & Per-Kill Prize Table' : 'Win Prize Distribution'}
            </span>
          </p>
          <p className="text-[11px] text-zinc-400">
            {isBRFormat
              ? `Match Slots: ${slotCount} · Configure Survival/Rank payouts, Per-Kill bonus, or 0 ${currencySymbol} for free matches.`
              : `Match Slots: ${slotCount} · Win-based prize only (no per-kill prize calculation).`}
          </p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isBRFormat && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onChange(buildPresetPrizeTable('top3', format, prizePool, slotCount, customModes))
                  }
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-[11px] font-semibold text-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  {slotCount <= 2 ? 'Preset: Top 2' : 'Preset: Top 3'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      buildPresetPrizeTable('allSlots', format, prizePool, slotCount, customModes)
                    )
                  }
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#7C3AED] hover:bg-violet-500 border border-violet-400/50 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  Preset: {slotCount} Slots
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                onChange(buildPresetPrizeTable('winner', format, prizePool, slotCount, customModes))
              }
              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-[11px] font-semibold text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              Winner Takes All
            </button>
            <button
              type="button"
              onClick={() =>
                onChange(buildPresetPrizeTable('practice', format, 0, slotCount, customModes))
              }
              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-[11px] font-semibold text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              Free (0 {currencySymbol})
            </button>
          </div>
        )}
      </div>

      {/* Header Strip: Black to Purple Gradient */}
      <div className="flex items-center rounded-[4px] bg-gradient-to-r from-[#050507] via-[#2A0458] to-[#7C00FF] py-2 select-none">
        <div className="w-[48px] sm:w-[56px] shrink-0 text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
          RANK
        </div>
        <div className="flex-1 min-w-0 pl-2.5 pr-2 font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
          PRIZE TIER
        </div>
        <div className="w-[126px] sm:w-[148px] shrink-0 text-center font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
          WIN ({currencySymbol})
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-zinc-400 py-3 text-center">
          No reward tiers configured yet. Add a row or pick a preset above.
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const badge = getBuilderRankBadge(row.label, idx);
            const isKill = badge === 'KILL';

            return (
              <div
                key={idx}
                className="relative flex items-stretch min-h-[50px] rounded-[4px] overflow-hidden bg-gradient-to-r from-[#050507] via-[#1C033D] to-[#5208A8] border border-purple-500/20"
              >
                {/* Left Angled Violet Rank Block */}
                <div className="w-[48px] sm:w-[56px] shrink-0 bg-gradient-to-br from-[#8B2EFF] to-[#6E00E6] prize-rank-cut flex items-center justify-center">
                  {isKill ? (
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

                {/* Middle Inputs: Tier Label & Optional Note */}
                <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-1.5 px-2.5 py-1.5">
                  <input
                    type="text"
                    maxLength={60}
                    disabled={readOnly}
                    value={row.label}
                    onChange={(e) =>
                      onChange(rows.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)))
                    }
                    placeholder="e.g. Rank #1 or Per Kill"
                    aria-label={`Prize tier ${idx + 1} label`}
                    className="w-full sm:flex-1 min-h-[34px] rounded-md bg-black/45 border border-purple-300/20 px-2 py-1 text-xs font-semibold text-white placeholder:text-zinc-500 focus:outline-none focus:border-purple-300/60 disabled:opacity-70"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    disabled={readOnly}
                    value={row.note ?? ''}
                    onChange={(e) =>
                      onChange(rows.map((r, i) => (i === idx ? { ...r, note: e.target.value } : r)))
                    }
                    placeholder="Note (optional)"
                    aria-label={`Prize tier ${idx + 1} note`}
                    className="w-full sm:w-36 min-h-[34px] rounded-md bg-black/35 border border-purple-300/15 px-2 py-1 text-[11px] text-purple-100 placeholder:text-purple-200/40 focus:outline-none focus:border-purple-300/50 disabled:opacity-70"
                  />
                </div>

                {/* Right Angled Lavender Win Block + Delete */}
                <div className="w-[126px] sm:w-[148px] shrink-0 bg-gradient-to-r from-[#CFA3FF] via-[#E8D0FF] to-[#FAF5FF] prize-win-cut flex items-center justify-end gap-1 pl-4 pr-1.5 py-1">
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    disabled={readOnly}
                    value={row.reward}
                    onChange={(e) => {
                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                      onChange(rows.map((r, i) => (i === idx ? { ...r, reward: val } : r)));
                    }}
                    aria-label={`Prize tier ${idx + 1} ${currencySymbol} reward`}
                    className="w-16 sm:w-20 min-h-[32px] rounded-md bg-white/75 border border-purple-900/20 px-1.5 py-0.5 text-right font-display text-sm font-extrabold tabular-nums text-[#14022B] focus:outline-none focus:border-purple-700 disabled:opacity-70"
                  />
                  <span className="text-[10px] font-extrabold text-[#2E0B57] shrink-0">
                    {currencySymbol}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label={`Delete prize tier ${idx + 1}`}
                      onClick={() => onChange(rows.filter((_, i) => i !== idx))}
                      className="h-7 w-7 rounded-md bg-purple-950/15 hover:bg-purple-950/30 flex items-center justify-center text-[#2E0B57] cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onChange([...rows, { label: `Rank #${rows.length + 1}`, reward: 0, note: '' }])
              }
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Reward Row</span>
            </button>
            {isBRFormat && !hasKillRow && (
              <button
                type="button"
                onClick={() =>
                  onChange([
                    ...rows,
                    {
                      label: 'Per Kill Bonus',
                      reward: 10,
                      note: 'Paid per confirmed elimination',
                    },
                  ])
                }
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-violet-400/40 text-xs font-semibold text-violet-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Add Kill Row</span>
              </button>
            )}
          </div>
        ) : (
          <span className="text-[11px] font-medium text-emerald-300">
            Prize table locked after payout
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-zinc-400">
          <span>
            Fixed Tiers Sum: {fixedTotal.toLocaleString()} {currencySymbol}
          </span>
          {!readOnly && canSyncPrizePool && onSyncPrizePool && fixedTotal !== prizePool && (
            <button
              type="button"
              onClick={() => onSyncPrizePool(fixedTotal)}
              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white hover:bg-zinc-200 text-black text-[11px] font-sans font-semibold cursor-pointer"
            >
              Sync to Prize Pool
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

type AdminTab =
  | 'tournaments'
  | 'media'
  | 'banners'
  | 'rooms'
  | 'winners'
  | 'leaderboard'
  | 'tickets'
  | 'staff'
  | 'referrals';

const MODE_MEDIA_SLOTS: { key: ModeCategoryKey; label: string; fallback: string }[] = [
  { key: 'Battle Royale', label: 'Battle Royale (BR) Card Photo', fallback: ASSETS.bermuda },
  { key: 'Clash Squad', label: 'Clash Squad (CS) Card Photo', fallback: ASSETS.kalahari },
  { key: 'Lone Wolf', label: 'Lone Wolf Card Photo', fallback: ASSETS.heroBanner },
  { key: 'Free Entry', label: 'Free Entry Card Photo', fallback: ASSETS.purgatory },
  { key: 'All', label: 'All Matches Card Photo', fallback: ASSETS.heroBanner },
];

const PERMISSION_OPTIONS: { key: keyof StaffPermissions; label: string }[] = [
  { key: 'publishRoom', label: 'Update Room ID / Password & Lock' },
  { key: 'managePlayers', label: 'View Roster & Kick Players' },
  { key: 'replyTickets', label: 'Reply to Support Tickets' },
  { key: 'submitResults', label: 'Save Draft Match Results & Leaderboard' },
];

const DEFAULT_NEW_STAFF_PERMS: StaffPermissions = {
  createEditMatch: false,
  publishRoom: true,
  managePlayers: true,
  replyTickets: true,
  submitResults: true,
};

interface AdminViewProps {
  currentUser: UserProfile;
  stats: AdminOverviewStats;
  tournaments: (Tournament & {
    roomId: string;
    roomPassword: string;
    pendingWinnerSummary?: string;
  })[];
  banners: PromoBanner[];
  users: Omit<UserProfile, 'notifyReminders' | 'soundHaptics' | 'cardView'>[];
  playersLookup?: AdminPlayerLookup[];
  tickets: SupportTicket[];
  walletRequests: WalletRequest[];
  staffMembers: StaffMember[];
  auditLogs: AuditLogEntry[];
  media: AppMediaConfig;
  links: CommunityLinks;
  loading: boolean;
  onCreateTournament: (payload: Record<string, unknown>) => Promise<void>;
  onUpdateTournament: (id: number, payload: Record<string, unknown>) => Promise<void>;
  onDeleteTournament: (id: number) => Promise<void>;
  onGetMatchPlayers: (tournamentId: number) => Promise<MatchPlayerEntry[]>;
  onKickMatchPlayer: (tournamentId: number, regId: number, reason: string) => Promise<void>;
  onSubmitMatchResults: (
    tournamentId: number,
    payload: {
      summary: string;
      markCompleted: boolean;
      mvpUserId?: number | null;
      mvpNote?: string;
    }
  ) => Promise<void>;
  onAssignMatchMvp?: (
    tournamentId: number,
    payload: { userId: number; note?: string }
  ) => Promise<void>;
  onLoadPointsTable?: (tournamentId: number) => Promise<MatchPointsRow[]>;
  onSavePointsTable?: (
    tournamentId: number,
    payload: {
      rows: MatchPointsRowInput[];
      action?: 'draft' | 'publish';
      syncWinnerSummary?: boolean;
      markCompleted?: boolean;
    }
  ) => Promise<{
    ok?: boolean;
    status?: TournamentStatus;
    prizesCredited?: boolean;
    prizesCreditedAt?: string;
    alreadyCredited?: boolean;
    creditedTotalBc?: number;
    creditedUsersCount?: number;
    rows: MatchPointsRow[];
  }>;
  onCreateBanner: (payload: Omit<PromoBanner, 'id' | 'sortOrder'>) => Promise<void>;
  onUpdateBanner: (id: number, payload: Partial<Omit<PromoBanner, 'id'>>) => Promise<void>;
  onDeleteBanner: (id: number) => Promise<void>;
  onReorderBanners?: (orderedIds: number[]) => Promise<void>;
  onUpdateMedia: (payload: Partial<AppMediaConfig>) => Promise<void>;
  onCreateCustomMode?: (payload: {
    name: string;
    subtitle?: string;
    allowedTypes: TournamentMode[];
    scoringStyle: ModeScoringStyle;
    defaultSlots: number;
    allowAllMaps: boolean;
    imageUrl?: string;
  }) => Promise<void>;
  onUpdateCustomMode?: (
    id: string,
    payload: Partial<{
      name: string;
      subtitle: string;
      allowedTypes: TournamentMode[];
      scoringStyle: ModeScoringStyle;
      defaultSlots: number;
      allowAllMaps: boolean;
      imageUrl: string;
    }>
  ) => Promise<void>;
  onDeleteCustomMode?: (id: string) => Promise<void>;
  onAdjustWallet: (payload: {
    userId: number;
    amount: number;
    reason: string;
    tournamentId?: number;
    winnerSummary?: string;
  }) => Promise<void>;
  onResolveWalletRequest: (
    id: number,
    payload: { action: 'approve' | 'reject'; adminNote?: string }
  ) => Promise<void>;
  onUpdateTicket: (id: number, payload: { status: TicketStatus; adminReply: string }) => Promise<void>;
  onUpdateLinks: (links: CommunityLinks) => Promise<void>;
  onCreateStaff: (payload: {
    fullName: string;
    identifier: string;
    password: string;
    ign?: string;
    permissions: StaffPermissions;
  }) => Promise<void>;
  onUpdateStaff: (
    staffId: number,
    payload: { isSuspended?: boolean; permissions?: Partial<StaffPermissions> }
  ) => Promise<void>;
  onDeleteStaff: (staffId: number) => Promise<void>;
  referralConfig?: ReferralConfig | null;
  referralStats?: AdminReferralStats | null;
  adminReferrals?: AdminReferralRecord[];
  leaderboardEntries?: LeaderboardEntry[];
  onUpdateReferralConfig?: (payload: ReferralConfig) => Promise<void>;
  onUpdateSignupBonus?: (signupBonusBc: number) => Promise<void>;
  onResolveReferral?: (
    id: number,
    payload: {
      action: 'approve' | 'reject';
      rewardAmount?: number;
      refereeBonusAmount?: number;
      note?: string;
    }
  ) => Promise<void>;
  onGrantReferralCoins?: (payload: {
    userId: number;
    amount: number;
    reason: string;
  }) => Promise<void>;
  onUpsertLeaderboard?: (payload: {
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
  }) => Promise<void>;
  onDeleteLeaderboard?: (id: number) => Promise<void>;
  onResetLeaderboard?: (category: LeaderboardCategory | 'All') => Promise<void>;
  onClientReset?: (payload: ClientResetOptions) => Promise<ClientResetResult>;
  initialControlMatchId?: number | null;
  onClearInitialControlMatchId?: () => void;
  initialDuplicateMatchId?: number | null;
  onClearInitialDuplicateMatchId?: () => void;
  onSwitchRole?: () => void;
  onUpdateOwnerCredentials?: (payload: {
    currentPassword: string;
    newIdentifier?: string;
    newPassword?: string;
  }) => Promise<void>;
  onResetStaffPassword?: (staffId: number, newPassword: string) => Promise<void>;
  recoveryStatus?: {
    configured: boolean;
    source: 'env' | 'claimed' | 'none';
    mailConfigured: boolean;
  } | null;
  onUpdatePlatformRecoveryKey?: (payload: {
    currentPassword: string;
    newRecoveryKey: string;
  }) => Promise<void>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  currentUser,
  stats,
  tournaments,
  banners,
  users,
  playersLookup,
  tickets,
  walletRequests,
  staffMembers,
  auditLogs,
  media,
  loading,
  onCreateTournament,
  onUpdateTournament,
  onDeleteTournament,
  onGetMatchPlayers,
  onKickMatchPlayer,
  onSubmitMatchResults,
  onAssignMatchMvp,
  onLoadPointsTable,
  onSavePointsTable,
  onCreateBanner,
  onUpdateBanner,
  onDeleteBanner,
  onReorderBanners,
  onUpdateMedia,
  onCreateCustomMode,
  onUpdateCustomMode,
  onDeleteCustomMode,
  onAdjustWallet,
  onResolveWalletRequest,
  onUpdateTicket,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  referralConfig,
  referralStats,
  adminReferrals = [],
  leaderboardEntries = [],
  onUpdateReferralConfig,
  onUpdateSignupBonus,
  onResolveReferral,
  onGrantReferralCoins,
  onUpsertLeaderboard,
  onDeleteLeaderboard,
  onResetLeaderboard,
  onClientReset,
  initialControlMatchId,
  onClearInitialControlMatchId,
  initialDuplicateMatchId,
  onClearInitialDuplicateMatchId,
  onSwitchRole,
  onUpdateOwnerCredentials,
  onResetStaffPassword,
  recoveryStatus,
  onUpdatePlatformRecoveryKey,
}) => {
  const isOwner = currentUser.role === 'owner';
  const perms = currentUser.staffPermissions;
  const customModes = useMemo(() => media.customModes ?? [], [media.customModes]);
  const brand = useMemo(() => resolveBrandConfig(media.branding), [media.branding]);

  const canCreateEditMatch = isOwner;
  const canPublishRoom = isOwner || perms.publishRoom;
  const canManagePlayers = isOwner || perms.managePlayers;
  const canSubmitResults = isOwner || perms.submitResults;
  const canManageTickets = isOwner || perms.replyTickets;

  const pendingWalletCount = walletRequests.filter((r) => r.status === 'Pending').length;
  const openTicketsCount = tickets.filter((tk) => tk.status !== 'Resolved').length;
  const pendingReviewMatches = tournaments.filter(
    (t) => Boolean(t.pendingWinnerSummary && t.pendingWinnerSummary.trim().length > 0)
  );

  const visibleTabs = useMemo(() => {
    const list: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] =
      [];
    if (canCreateEditMatch || canManagePlayers || canSubmitResults || canPublishRoom) {
      list.push({ id: 'tournaments', label: 'Tournaments', icon: Trophy });
    }
    if (isOwner) {
      list.push({ id: 'media', label: 'Brand & Media', icon: Camera });
      list.push({ id: 'banners', label: 'Promo Banners', icon: ImageIcon });
    }
    if (canPublishRoom) {
      list.push({ id: 'rooms', label: 'Publish Room ID', icon: KeyRound });
    }
    if (isOwner) {
      const badgeCount = pendingWalletCount + pendingReviewMatches.length;
      list.push({
        id: 'winners',
        label: badgeCount > 0 ? `Wallet & Winners (${badgeCount})` : 'Wallet & Winners',
        icon: Wallet,
      });
    }
    if (canSubmitResults || isOwner) {
      list.push({
        id: 'leaderboard',
        label: 'Leaderboard',
        icon: BarChart3,
      });
    }
    if (canManageTickets) {
      list.push({
        id: 'tickets',
        label: openTicketsCount > 0 ? `Tickets (${openTicketsCount})` : 'Tickets',
        icon: ClipboardCheck,
      });
    }
    if (isOwner) {
      list.push({
        id: 'referrals',
        label: 'Bonuses & Referrals',
        icon: Gift,
      });
      list.push({
        id: 'staff',
        label: `Manage Staff (${staffMembers.length})`,
        icon: Shield,
      });
    }
    return list;
  }, [
    isOwner,
    canCreateEditMatch,
    canManagePlayers,
    canSubmitResults,
    canPublishRoom,
    canManageTickets,
    pendingWalletCount,
    openTicketsCount,
    pendingReviewMatches.length,
    staffMembers.length,
  ]);

  const [activeTab, setActiveTab] = useState<AdminTab>('tournaments');
  const [tournamentModeFilter, setTournamentModeFilter] = useState<string>('All');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tournamentModeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: tournaments.length,
      'Battle Royale': tournaments.filter((t) => t.format === 'Battle Royale').length,
      'Clash Squad': tournaments.filter((t) => t.format === 'Clash Squad').length,
      'Lone Wolf': tournaments.filter((t) => t.format === 'Lone Wolf').length,
      'Free Entry': tournaments.filter((t) => t.entryType === 'Free').length,
    };
    for (const cm of customModes) {
      counts[cm.name] = tournaments.filter(
        (t) => t.format.toLowerCase() === cm.name.toLowerCase()
      ).length;
    }
    return counts;
  }, [tournaments, customModes]);

  const filteredAdminTournaments = useMemo(() => {
    if (tournamentModeFilter === 'All') return tournaments;
    if (tournamentModeFilter === 'Free Entry') {
      return tournaments.filter((t) => t.entryType === 'Free');
    }
    return tournaments.filter(
      (t) => t.format.toLowerCase() === tournamentModeFilter.toLowerCase()
    );
  }, [tournaments, tournamentModeFilter]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  // Create tournament form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<TournamentMode>('Squad');
  const [format, setFormat] = useState<TournamentFormat>('Battle Royale');
  const [map, setMap] = useState<TournamentMap>('Bermuda');
  const [entryType, setEntryType] = useState<EntryType>('Points');
  const [entryFee, setEntryFee] = useState('50');
  const [prizePool, setPrizePool] = useState('2000');
  const [totalSlots, setTotalSlots] = useState('48');
  const [startTime, setStartTime] = useState(() => getDefaultIstStartTimeIso());
  const nowMs = useCoarseNow(30_000);
  const [rules, setRules] = useState(
    'No hacks, panels, or emulators. Gun Attributes OFF. Screenshot scoreboard for prize verification.'
  );
  const [featured, setFeatured] = useState(false);
  const [matchImageUrl, setMatchImageUrl] = useState('');
  const [createRoomId, setCreateRoomId] = useState('');
  const [createRoomPassword, setCreateRoomPassword] = useState('');
  const [showCreateRoomPassword, setShowCreateRoomPassword] = useState(false);
  const [createRoomLocked, setCreateRoomLocked] = useState(false);
  const [createPerKillPrize, setCreatePerKillPrize] = useState('40');
  const [createPrizeTable, setCreatePrizeTable] = useState<PrizeTier[]>(() =>
    buildPresetPrizeTable('top3', 'Battle Royale', 2000)
  );
  const [duplicatedFromMatch, setDuplicatedFromMatch] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const nextMatchId = useMemo(
    () => tournaments.reduce((max, t) => Math.max(max, t.id), 0) + 1,
    [tournaments]
  );

  // App Media, White-Label Branding & Client Clean Reset state
  const [mediaDraft, setMediaDraft] = useState<AppMediaConfig>(() => ({
    ...media,
    branding: resolveBrandConfig(media.branding),
  }));
  const [savingMedia, setSavingMedia] = useState(false);
  useEffect(() => {
    setMediaDraft({
      ...media,
      branding: resolveBrandConfig(media.branding),
    });
  }, [media]);

  const [resetMatchesAndResults, setResetMatchesAndResults] = useState(true);
  const [resetWalletsAndTransactions, setResetWalletsAndTransactions] = useState(true);
  const [resetLeaderboard, setResetLeaderboard] = useState(true);
  const [resetDemoPlayers, setResetDemoPlayers] = useState(true);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingClientCopy, setResettingClientCopy] = useState(false);
  const [lastResetSummary, setLastResetSummary] = useState<ClientResetResult | null>(null);

  // Owner Custom Select Mode Modal state
  const [showCustomModeModal, setShowCustomModeModal] = useState(false);
  const [editingCustomModeId, setEditingCustomModeId] = useState<string | null>(null);
  const [customModeName, setCustomModeName] = useState('');
  const [customModeSubtitle, setCustomModeSubtitle] = useState('');
  const [customModeTypes, setCustomModeTypes] = useState<TournamentMode[]>(['Solo', 'Duo', 'Squad']);
  const [customModeScoringStyle, setCustomModeScoringStyle] = useState<ModeScoringStyle>('win');
  const [customModeDefaultSlots, setCustomModeDefaultSlots] = useState('8');
  const [customModeAllowAllMaps, setCustomModeAllowAllMaps] = useState(false);
  const [customModeImageUrl, setCustomModeImageUrl] = useState('');
  const [savingCustomMode, setSavingCustomMode] = useState(false);

  const openCreateCustomModeModal = () => {
    setEditingCustomModeId(null);
    setCustomModeName('');
    setCustomModeSubtitle('');
    setCustomModeTypes(['Solo', 'Duo', 'Squad']);
    setCustomModeScoringStyle('win');
    setCustomModeDefaultSlots('8');
    setCustomModeAllowAllMaps(false);
    setCustomModeImageUrl('');
    setError(null);
    setShowCustomModeModal(true);
  };

  const openEditCustomModeModal = (cm: CustomGameMode) => {
    setEditingCustomModeId(cm.id);
    setCustomModeName(cm.name);
    setCustomModeSubtitle(cm.subtitle || '');
    setCustomModeTypes(cm.allowedTypes && cm.allowedTypes.length > 0 ? cm.allowedTypes : ['Solo', 'Duo', 'Squad']);
    setCustomModeScoringStyle(cm.scoringStyle || 'win');
    setCustomModeDefaultSlots(String(cm.defaultSlots || 8));
    setCustomModeAllowAllMaps(Boolean(cm.allowAllMaps));
    setCustomModeImageUrl(cm.imageUrl || media.modeImages[`custom_${cm.id}`] || '');
    setError(null);
    setShowCustomModeModal(true);
  };

  const handleSaveCustomModeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (customModeTypes.length === 0) {
      setError('Select at least one Match Type (Solo, Duo, or Squad).');
      return;
    }
    setSavingCustomMode(true);
    try {
      const payload = {
        name: customModeName.trim(),
        subtitle: customModeSubtitle.trim(),
        allowedTypes: customModeTypes,
        scoringStyle: customModeScoringStyle,
        defaultSlots: Math.max(2, Math.min(200, Math.round(Number(customModeDefaultSlots) || 8))),
        allowAllMaps: customModeAllowAllMaps,
        imageUrl: customModeImageUrl.trim(),
      };
      if (editingCustomModeId && onUpdateCustomMode) {
        await onUpdateCustomMode(editingCustomModeId, payload);
        flashSuccess(`Custom mode "${payload.name}" updated.`);
      } else if (onCreateCustomMode) {
        await onCreateCustomMode(payload);
        flashSuccess(`Custom mode "${payload.name}" added to Select Mode.`);
      }
      setShowCustomModeModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save custom mode.');
    } finally {
      setSavingCustomMode(false);
    }
  };

  const handleDeleteCustomModeItem = async (cm: CustomGameMode) => {
    if (!onDeleteCustomMode) return;
    setError(null);
    try {
      await onDeleteCustomMode(cm.id);
      if (tournamentModeFilter.toLowerCase() === cm.name.toLowerCase()) {
        setTournamentModeFilter('All');
      }
      flashSuccess(`Custom mode "${cm.name}" removed from Select Mode.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete custom mode.');
    }
  };

  // Promo banner form state
  const [editingBannerId, setEditingBannerId] = useState<number | null>(null);
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerTag, setBannerTag] = useState('');
  const [bannerTarget, setBannerTarget] = useState('Battle Royale');
  const [bannerLinkUrl, setBannerLinkUrl] = useState('');
  const [bannerButtonLabel, setBannerButtonLabel] = useState('');
  const [bannerIsActive, setBannerIsActive] = useState(true);
  const [bannerAccent, setBannerAccent] = useState<'crimson' | 'amber' | 'slate'>('crimson');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerSaving, setBannerSaving] = useState(false);
  const [bannerBusyId, setBannerBusyId] = useState<number | null>(null);

  // Edit tournament modal
  const [editingMatch, setEditingMatch] = useState<
    (Tournament & { roomId: string; roomPassword: string }) | null
  >(null);
  const [showEditRoomPassword, setShowEditRoomPassword] = useState(false);
  const [editRosterPlayers, setEditRosterPlayers] = useState<MatchPlayerEntry[]>([]);
  const [editRosterLoading, setEditRosterLoading] = useState(false);

  // Match Roster / Kick Modal
  const [rosterMatch, setRosterMatch] = useState<Tournament | null>(null);
  const [rosterPlayers, setRosterPlayers] = useState<MatchPlayerEntry[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [kickReason, setKickReason] = useState('Rule violation / unregistered teammate UID');

  // Submit Results Modal
  const [resultsMatch, setResultsMatch] = useState<Tournament | null>(null);
  const [resultsSummary, setResultsSummary] = useState('');
  const [resultsMarkCompleted, setResultsMarkCompleted] = useState(true);
  const [previewProofRequest, setPreviewProofRequest] = useState<WalletRequest | null>(null);
  const [resultsMvpUserId, setResultsMvpUserId] = useState<string>('');
  const [resultsMvpNote, setResultsMvpNote] = useState('');

  // Assign Match MVP Modal
  const [mvpMatch, setMvpMatch] = useState<Tournament | null>(null);
  const [mvpRosterPlayers, setMvpRosterPlayers] = useState<MatchPlayerEntry[]>([]);
  const [mvpRosterLoading, setMvpRosterLoading] = useState(false);
  const [mvpSearch, setMvpSearch] = useState('');
  const [mvpSelectedUserId, setMvpSelectedUserId] = useState<number | null>(null);
  const [mvpNote, setMvpNote] = useState('');
  const [assigningMvp, setAssigningMvp] = useState(false);

  // Fast Entry Points & Kills Table Modal
  const [pointsMatch, setPointsMatch] = useState<Tournament | null>(null);
  const [pointsJoinedRoster, setPointsJoinedRoster] = useState<MatchPlayerEntry[]>([]);
  const [pointsDraftRows, setPointsDraftRows] = useState<MatchPointsRowInput[]>([]);
  const [pointsLoading, setPointsLoading] = useState(false);
  const [pointsSaving, setPointsSaving] = useState(false);
  const [pointsPrizeSaving, setPointsPrizeSaving] = useState(false);
  const [pointsPrizeDirty, setPointsPrizeDirty] = useState(false);
  const [pointsShowPrizeConfig, setPointsShowPrizeConfig] = useState(true);
  const [pointsViewMode, setPointsViewMode] = useState<'edit' | 'preview'>('edit');
  const [pointsConfirmPublishOpen, setPointsConfirmPublishOpen] = useState(false);

  const mvpDirectory: AdminPlayerLookup[] = useMemo(() => {
    if (playersLookup && playersLookup.length > 0) return playersLookup;
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      ign: u.ign,
      uid: u.uid,
    }));
  }, [playersLookup, users]);

  const filteredMvpDirectory = useMemo(() => {
    const q = mvpSearch.trim().toLowerCase();
    if (!q) return mvpDirectory;
    return mvpDirectory.filter(
      (p) =>
        p.ign.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q)
    );
  }, [mvpDirectory, mvpSearch]);

  // Unified Match Control Modal (opened by clicking any match card in Tournaments / Room Vault)
  const [controlMatchId, setControlMatchId] = useState<number | null>(null);
  const [controlFocusSection, setControlFocusSection] = useState<'control' | 'rooms'>('control');
  const [confirmDeleteMatchId, setConfirmDeleteMatchId] = useState<number | null>(null);
  const [deletingMatchId, setDeletingMatchId] = useState<number | null>(null);
  const [failedCardImages, setFailedCardImages] = useState<Record<string, boolean>>({});

  const liveControlMatch = useMemo(
    () => tournaments.find((t) => t.id === controlMatchId) ?? null,
    [tournaments, controlMatchId]
  );

  const openDuplicateMatchForm = useCallback(
    (t: Tournament) => {
      if (!canCreateEditMatch) return;
      setError(null);
      setNotice(null);
      setControlMatchId(null);
      setEditingMatch(null);
      setActiveTab('tournaments');

      const lockedSlots = getLockedSlotsForMode(t.format, t.mode, customModes);
      const nextSlotsVal = lockedSlots !== null ? lockedSlots : t.totalSlots;
      const isBrFormat = isBrScoringFormat(t.format, customModes);
      const clonedPrizeRows =
        t.prizeTable && t.prizeTable.length > 0
          ? t.prizeTable.map((r) => ({ ...r }))
          : buildPresetPrizeTable(
              isBrFormat ? 'top3' : 'winner',
              t.format,
              t.prizePool,
              nextSlotsVal,
              customModes
            );

      const parsedStart = t.startTime ? new Date(t.startTime) : null;
      const preservedStartIso =
        parsedStart && !Number.isNaN(parsedStart.getTime())
          ? parsedStart.toISOString()
          : getDefaultIstStartTimeIso();

      setTitle(t.title);
      setFormat(t.format);
      setMode(t.mode);
      setMap(t.map);
      setEntryType(t.entryType);
      setEntryFee(String(t.entryType === 'Free' ? 0 : t.entryFee));
      setPrizePool(String(t.prizePool));
      setTotalSlots(String(nextSlotsVal));
      setStartTime(preservedStartIso);
      setRules(
        t.rules ||
          'No hacks, panels, or emulators. Gun Attributes OFF. Screenshot scoreboard for prize verification.'
      );
      setFeatured(Boolean(t.featured));
      setMatchImageUrl(t.imageUrl ?? '');
      setCreatePrizeTable(clonedPrizeRows);
      setCreatePerKillPrize(
        isBrFormat
          ? String(
              getPerKillPrize(
                {
                  prizeTable: clonedPrizeRows,
                  format: t.format,
                  prizePool: t.prizePool,
                },
                customModes
              )
            )
          : '0'
      );

      // Clean reset: never carry over previous Room ID, Room Password, slots, or lock state
      setCreateRoomId('');
      setCreateRoomPassword('');
      setShowCreateRoomPassword(false);
      setCreateRoomLocked(false);

      setDuplicatedFromMatch({ id: t.id, title: t.title });
      setShowCreateForm(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [canCreateEditMatch, customModes]
  );

  useEffect(() => {
    if (initialControlMatchId && tournaments.some((t) => t.id === initialControlMatchId)) {
      setControlMatchId(initialControlMatchId);
      setControlFocusSection('control');
      setConfirmDeleteMatchId(null);
      onClearInitialControlMatchId?.();
    }
  }, [initialControlMatchId, tournaments, onClearInitialControlMatchId]);

  useEffect(() => {
    if (initialDuplicateMatchId) {
      const target = tournaments.find((t) => t.id === initialDuplicateMatchId);
      if (target) {
        openDuplicateMatchForm(target);
        onClearInitialDuplicateMatchId?.();
      }
    }
  }, [
    initialDuplicateMatchId,
    tournaments,
    openDuplicateMatchForm,
    onClearInitialDuplicateMatchId,
  ]);

  const openMatchControlModal = (
    t: Tournament & { roomId: string; roomPassword: string; pendingWinnerSummary?: string },
    section: 'control' | 'rooms' = 'control'
  ) => {
    setError(null);
    setConfirmDeleteMatchId(null);
    setControlFocusSection(section);
    setControlMatchId(t.id);
  };

  // Room publisher state
  const [roomDrafts, setRoomDrafts] = useState<
    Record<number, { roomId: string; roomPassword: string }>
  >({});
  const [revealedRoomPasswords, setRevealedRoomPasswords] = useState<Record<number, boolean>>({});

  // Wallet & Winners state
  const [selectedUserId, setSelectedUserId] = useState<number>(users[0]?.id ?? 1);
  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(users[0].id);
    }
  }, [users, selectedUserId]);

  const [adjustAmount, setAdjustAmount] = useState('500');
  const [adjustReason, setAdjustReason] = useState('');
  const [linkedTournamentId, setLinkedTournamentId] = useState<string>('');
  const [winnerSummary, setWinnerSummary] = useState('');
  const [requestNotes, setRequestNotes] = useState<Record<number, string>>({});

  // Create Staff state (Owner only)
  const [staffName, setStaffName] = useState('');
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffIgn, setStaffIgn] = useState('');
  const [staffPerms, setStaffPerms] = useState<StaffPermissions>({ ...DEFAULT_NEW_STAFF_PERMS });

  // Super Admin login credentials update state (Owner only)
  const [ownerCurrPassword, setOwnerCurrPassword] = useState('');
  const [ownerNewIdentifier, setOwnerNewIdentifier] = useState(currentUser.identifier);
  const [ownerNewPassword, setOwnerNewPassword] = useState('');
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState('');
  const [savingOwnerCreds, setSavingOwnerCreds] = useState(false);

  // Platform emergency recovery key & Staff password reset state (Owner only)
  const [recoveryCurrPassword, setRecoveryCurrPassword] = useState('');
  const [recoveryNewKey, setRecoveryNewKey] = useState('');
  const [recoveryConfirmKey, setRecoveryConfirmKey] = useState('');
  const [savingRecoveryKey, setSavingRecoveryKey] = useState(false);
  const [resettingStaffId, setResettingStaffId] = useState<number | null>(null);
  const [staffResetPassword, setStaffResetPassword] = useState('');
  const [staffResetConfirm, setStaffResetConfirm] = useState('');
  const [savingStaffResetId, setSavingStaffResetId] = useState<number | null>(null);

  useEffect(() => {
    setOwnerNewIdentifier(currentUser.identifier);
  }, [currentUser.identifier]);

  // Support ticket reply drafts
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});
  const [ticketStatuses, setTicketStatuses] = useState<Record<number, TicketStatus>>({});
  const [savingTicketId, setSavingTicketId] = useState<number | null>(null);

  // Refer & Earn settings (Owner only)
  const [refDraft, setRefDraft] = useState<ReferralConfig>(
    referralConfig ?? {
      enabled: true,
      rewardAmount: 100,
      refereeBonusAmount: 50,
      qualifyingRule: 'first_match',
    }
  );
  const [savingReferral, setSavingReferral] = useState(false);
  const [signupBonusDraft, setSignupBonusDraft] = useState<number>(
    Math.max(0, Math.trunc(Number(media.signupBonusBc ?? 0)))
  );
  const [savingSignupBonus, setSavingSignupBonus] = useState(false);

  useEffect(() => {
    setSignupBonusDraft(Math.max(0, Math.trunc(Number(media.signupBonusBc ?? 0))));
  }, [media.signupBonusBc]);

  useEffect(() => {
    if (referralConfig) {
      setRefDraft(referralConfig);
    }
  }, [referralConfig]);

  // Custom Referral Coin Grant & Approvals Queue (Owner only)
  const [grantSearch, setGrantSearch] = useState('');
  const [grantUserId, setGrantUserId] = useState<number>(users[0]?.id ?? 1);
  const [grantAmount, setGrantAmount] = useState('150');
  const [grantReason, setGrantReason] = useState('Special Referral Bonus');
  const [grantingCoins, setGrantingCoins] = useState(false);
  const [refFilter, setRefFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');
  const [refOverrides, setRefOverrides] = useState<
    Record<number, { rewardAmount: string; refereeBonusAmount: string }>
  >({});

  const filteredGrantUsers = useMemo(() => {
    const q = grantSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.ign.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, grantSearch]);

  useEffect(() => {
    if (filteredGrantUsers.length > 0 && !filteredGrantUsers.some((u) => u.id === grantUserId)) {
      setGrantUserId(filteredGrantUsers[0].id);
    }
  }, [filteredGrantUsers, grantUserId]);

  const filteredAdminReferrals = useMemo(() => {
    if (refFilter === 'all') return adminReferrals;
    return adminReferrals.filter((r) => r.status === refFilter);
  }, [adminReferrals, refFilter]);

  // Leaderboard Manager State (Owner + Staff with submitResults)
  const [lbTabCategory, setLbTabCategory] = useState<LeaderboardCategory>('Weekly');
  const [lbSearch, setLbSearch] = useState('');
  const [lbEditingId, setLbEditingId] = useState<number | null>(null);
  const [lbCategory, setLbCategory] = useState<LeaderboardCategory>('Weekly');
  const [lbUserId, setLbUserId] = useState<string>('');
  const [lbPlayerName, setLbPlayerName] = useState('');
  const [lbIgn, setLbIgn] = useState('');
  const [lbTeamName, setLbTeamName] = useState('');
  const [lbWins, setLbWins] = useState('0');
  const [lbKills, setLbKills] = useState('0');
  const [lbPoints, setLbPoints] = useState('0');
  const [lbBcEarned, setLbBcEarned] = useState('0');
  const [savingLb, setSavingLb] = useState(false);

  const visibleAdminLbEntries = useMemo(() => {
    const base = leaderboardEntries.filter((e) => e.category === lbTabCategory);
    const q = lbSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (e) =>
        e.ign.toLowerCase().includes(q) ||
        e.playerName.toLowerCase().includes(q) ||
        e.teamName.toLowerCase().includes(q)
    );
  }, [leaderboardEntries, lbTabCategory, lbSearch]);

  const resetLbForm = () => {
    setLbEditingId(null);
    setLbCategory(lbTabCategory);
    setLbUserId('');
    setLbPlayerName('');
    setLbIgn('');
    setLbTeamName('');
    setLbWins('0');
    setLbKills('0');
    setLbPoints('0');
    setLbBcEarned('0');
  };

  const flashSuccess = (msg: string) => {
    setError(null);
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3500);
  };

  const handleSaveReferralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateReferralConfig) return;
    setSavingReferral(true);
    setError(null);
    try {
      await onUpdateReferralConfig({
        enabled: refDraft.enabled,
        rewardAmount: Math.max(0, Math.min(10000, Math.trunc(Number(refDraft.rewardAmount) || 0))),
        refereeBonusAmount: Math.max(
          0,
          Math.min(10000, Math.trunc(Number(refDraft.refereeBonusAmount) || 0))
        ),
        qualifyingRule: refDraft.qualifyingRule,
      });
      flashSuccess('Refer & Earn settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save referral settings.');
    } finally {
      setSavingReferral(false);
    }
  };

  const handleSaveSignupBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSignupBonus) return;
    setSavingSignupBonus(true);
    setError(null);
    const cleanAmount = Math.max(0, Math.min(100_000, Math.trunc(Number(signupBonusDraft) || 0)));
    try {
      await onUpdateSignupBonus(cleanAmount);
      flashSuccess(
        cleanAmount === 0
          ? 'Sign-up bonus set to 0 BC (Disabled for new players).'
          : `New player Sign-up bonus updated to +${cleanAmount.toLocaleString()} BC.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update sign-up bonus.');
    } finally {
      setSavingSignupBonus(false);
    }
  };

  const handleGrantReferralSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onGrantReferralCoins) return;
    setGrantingCoins(true);
    setError(null);
    try {
      await onGrantReferralCoins({
        userId: grantUserId,
        amount: Math.max(1, Math.trunc(Number(grantAmount) || 0)),
        reason: grantReason.trim() || 'Special Referral Bonus',
      });
      const recipient = users.find((u) => u.id === grantUserId);
      flashSuccess(
        `Sent +${Math.max(1, Math.trunc(Number(grantAmount) || 0))} BC to ${
          recipient?.ign || 'player'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send custom BC reward.');
    } finally {
      setGrantingCoins(false);
    }
  };

  const handleResolveRefRecord = async (
    record: AdminReferralRecord,
    action: 'approve' | 'reject'
  ) => {
    if (!onResolveReferral) return;
    setError(null);
    const override = refOverrides[record.id];
    const rewardVal = override ? Number(override.rewardAmount) : record.rewardAmount;
    const friendVal = override ? Number(override.refereeBonusAmount) : record.refereeBonusAmount;
    try {
      await onResolveReferral(record.id, {
        action,
        rewardAmount: Number.isFinite(rewardVal) ? Math.max(0, Math.trunc(rewardVal)) : record.rewardAmount,
        refereeBonusAmount: Number.isFinite(friendVal)
          ? Math.max(0, Math.trunc(friendVal))
          : record.refereeBonusAmount,
      });
      flashSuccess(
        action === 'approve'
          ? `Approved referral #${record.id} and credited BC rewards.`
          : `Rejected referral #${record.id}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update referral record.');
    }
  };

  const handleSaveLbEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpsertLeaderboard) return;
    setSavingLb(true);
    setError(null);
    try {
      await onUpsertLeaderboard({
        id: lbEditingId ?? undefined,
        userId: lbUserId ? Number(lbUserId) : null,
        category: lbCategory,
        playerName: lbPlayerName.trim(),
        ign: lbIgn.trim(),
        teamName: lbTeamName.trim(),
        wins: Math.max(0, Math.trunc(Number(lbWins) || 0)),
        kills: Math.max(0, Math.trunc(Number(lbKills) || 0)),
        points: Math.max(0, Math.trunc(Number(lbPoints) || 0)),
        bcEarned: Math.max(0, Math.trunc(Number(lbBcEarned) || 0)),
      });
      setLbTabCategory(lbCategory);
      resetLbForm();
      flashSuccess('Leaderboard ranking saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save leaderboard entry.');
    } finally {
      setSavingLb(false);
    }
  };

  const openEditMatchModal = async (
    t: Tournament & { roomId: string; roomPassword: string }
  ) => {
    setShowEditRoomPassword(false);
    setEditingMatch({
      ...t,
      prizeTable:
        t.prizeTable && t.prizeTable.length > 0
          ? t.prizeTable.map((r) => ({ ...r }))
          : [],
      roomLocked: Boolean(t.roomLocked),
    });
    if (canManagePlayers || canCreateEditMatch || canSubmitResults) {
      setEditRosterLoading(true);
      setEditRosterPlayers([]);
      try {
        const players = await onGetMatchPlayers(t.id);
        setEditRosterPlayers(players);
      } catch {
        setEditRosterPlayers([]);
      } finally {
        setEditRosterLoading(false);
      }
    }
  };

  const openRosterModal = async (t: Tournament) => {
    setRosterMatch(t);
    setRosterLoading(true);
    setError(null);
    try {
      const players = await onGetMatchPlayers(t.id);
      setRosterPlayers(players);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load match roster.');
      setRosterPlayers([]);
    } finally {
      setRosterLoading(false);
    }
  };

  const handleKickPlayer = async (reg: MatchPlayerEntry, targetMatch?: Tournament | null) => {
    const activeMatch = targetMatch ?? rosterMatch;
    if (!activeMatch) return;
    setError(null);
    try {
      await onKickMatchPlayer(activeMatch.id, reg.registrationId, kickReason);
      const updated = await onGetMatchPlayers(activeMatch.id);
      if (rosterMatch && rosterMatch.id === activeMatch.id) {
        setRosterPlayers(updated);
      }
      if (editingMatch && editingMatch.id === activeMatch.id) {
        setEditRosterPlayers(updated);
        const totalBooked = updated.reduce(
          (sum, item) => sum + (item.slotNumbers?.length || 1),
          0
        );
        setEditingMatch((m) => (m ? { ...m, joinedSlots: totalBooked } : null));
      }
      flashSuccess(
        `Removed ${reg.ign} (${formatTeamSlotsLabel(reg.slotNumbers, activeMatch.mode, reg.teamNumber, reg.slotNumber, reg.teamSlot)}) from ${activeMatch.title}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove player.');
    }
  };

  const openMvpModal = async (t: Tournament) => {
    setMvpMatch(t);
    setMvpSearch('');
    setMvpSelectedUserId(t.mvpUserId ?? null);
    setMvpNote('');
    setMvpRosterLoading(true);
    setError(null);
    try {
      const players = await onGetMatchPlayers(t.id);
      setMvpRosterPlayers(players);
      if (!t.mvpUserId && players.length > 0) {
        setMvpSelectedUserId(players[0].userId);
      } else if (!t.mvpUserId && mvpDirectory.length > 0) {
        setMvpSelectedUserId(mvpDirectory[0].id);
      }
    } catch {
      setMvpRosterPlayers([]);
      if (!t.mvpUserId && mvpDirectory.length > 0) {
        setMvpSelectedUserId(mvpDirectory[0].id);
      }
    } finally {
      setMvpRosterLoading(false);
    }
  };

  const handleAssignMvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mvpMatch || !onAssignMatchMvp || !mvpSelectedUserId) return;
    setAssigningMvp(true);
    setError(null);
    try {
      await onAssignMatchMvp(mvpMatch.id, {
        userId: mvpSelectedUserId,
        note: mvpNote.trim() || undefined,
      });
      const pickedFromRoster = mvpRosterPlayers.find((p) => p.userId === mvpSelectedUserId);
      const pickedFromDir = mvpDirectory.find((p) => p.id === mvpSelectedUserId);
      const ignLabel = pickedFromRoster?.ign || pickedFromDir?.ign || 'Selected Player';
      flashSuccess(`Match MVP badge awarded to ${ignLabel} for ${mvpMatch.title}.`);
      setMvpMatch(null);
      setMvpNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign Match MVP.');
    } finally {
      setAssigningMvp(false);
    }
  };

  const openPointsTableModal = async (t: Tournament) => {
    const isBr = isBrScoringFormat(t.format, customModes);
    const initializedPrizeTable =
      t.prizeTable && t.prizeTable.length > 0
        ? t.prizeTable.map((r) => ({ ...r }))
        : buildPresetPrizeTable(
            isBr ? 'top3' : 'winner',
            t.format,
            t.prizePool,
            t.totalSlots,
            customModes
          );
    setPointsMatch({ ...t, prizeTable: initializedPrizeTable });
    setPointsJoinedRoster([]);
    setPointsDraftRows([]);
    setPointsPrizeDirty(false);
    setPointsShowPrizeConfig(true);
    setPointsConfirmPublishOpen(false);
    setPointsViewMode('edit');
    setPointsLoading(true);
    setError(null);
    try {
      const [existing, roster] = await Promise.all([
        onLoadPointsTable ? onLoadPointsTable(t.id).catch(() => []) : Promise.resolve([]),
        onGetMatchPlayers(t.id).catch(() => []),
      ]);
      const sortedRoster = [...roster].sort(
        (a, b) =>
          (a.teamNumber ?? 999) - (b.teamNumber ?? 999) ||
          (a.slotNumber ?? 999) - (b.slotNumber ?? 999)
      );
      setPointsJoinedRoster(sortedRoster);
      if (existing.length > 0) {
        const rosterByUserId = new Map<number, MatchPlayerEntry>(
          sortedRoster.map((p) => [p.userId, p] as [number, MatchPlayerEntry])
        );
        const rosterByUid = new Map<string, MatchPlayerEntry>(
          sortedRoster.map((p) => [p.uid, p] as [string, MatchPlayerEntry])
        );
        setPointsDraftRows(
          existing.map((r, idx) => {
            const matched =
              (r.userId ? rosterByUserId.get(r.userId) : undefined) ??
              (r.uid ? rosterByUid.get(r.uid) : undefined);
            return {
              userId: matched?.userId ?? r.userId,
              rankOrder: r.rank || idx + 1,
              slotNumber: matched?.slotNumber ?? r.slotNumber,
              slotNumbers: matched?.slotNumbers ?? r.slotNumbers,
              teamNumber: matched?.teamNumber ?? r.teamNumber,
              teamSlot: matched?.teamSlot ?? r.teamSlot,
              teamSlots: matched?.teamSlots ?? r.teamSlots,
              teamName: r.teamName || matched?.teamName || '',
              ign: r.ign || matched?.ign || matched?.teamName || 'Player',
              uid: matched?.uid || r.uid,
              kills: r.kills,
              placementPoints: r.placementPoints,
              bcReward: r.bcReward,
            };
          })
        );
      } else if (sortedRoster.length > 0) {
        setPointsDraftRows(
          sortedRoster.map((p, idx) => ({
            userId: p.userId,
            rankOrder: idx + 1,
            slotNumber: p.slotNumber,
            slotNumbers: p.slotNumbers,
            teamNumber: p.teamNumber,
            teamSlot: p.teamSlot,
            teamSlots: p.teamSlots,
            teamName: p.teamName || '',
            ign: p.ign || p.teamName || `Player #${p.slotNumber}`,
            uid: p.uid,
            kills: 0,
            placementPoints: 0,
            bcReward: 0,
          }))
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Points & Kills Table.');
    } finally {
      setPointsLoading(false);
    }
  };

  const handleImportJoinedToPoints = async () => {
    if (!pointsMatch) return;
    setError(null);
    try {
      const roster = await onGetMatchPlayers(pointsMatch.id);
      const sortedRoster = [...roster].sort(
        (a, b) =>
          (a.teamNumber ?? 999) - (b.teamNumber ?? 999) ||
          (a.slotNumber ?? 999) - (b.slotNumber ?? 999)
      );
      setPointsJoinedRoster(sortedRoster);
      if (sortedRoster.length === 0) {
        setError('No joined players found for this match yet.');
        return;
      }
      setPointsDraftRows((prev) => {
        const existingUids = new Set(prev.map((r) => r.uid.trim()).filter(Boolean));
        const existingUserIds = new Set(
          prev.map((r) => r.userId).filter((id): id is number => Boolean(id))
        );
        const base = prev.filter((r) => r.ign.trim().length > 0 || r.teamName.trim().length > 0);
        let nextRank = base.length + 1;
        const additions: MatchPointsRowInput[] = [];
        for (const p of sortedRoster) {
          if (existingUserIds.has(p.userId) || (p.uid && existingUids.has(p.uid.trim()))) continue;
          additions.push({
            userId: p.userId,
            rankOrder: nextRank++,
            slotNumber: p.slotNumber,
            slotNumbers: p.slotNumbers,
            teamNumber: p.teamNumber,
            teamSlot: p.teamSlot,
            teamSlots: p.teamSlots,
            teamName: p.teamName || '',
            ign: p.ign,
            uid: p.uid,
            kills: 0,
            placementPoints: 0,
            bcReward: 0,
          });
        }
        return [...base, ...additions];
      });
      flashSuccess('Synced joined players into Post-Match Prize Editor.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import joined players.');
    }
  };

  const handleGroupPointsByTeam = () => {
    setPointsDraftRows((prev) =>
      [...prev]
        .sort(
          (a, b) =>
            (a.teamNumber ?? 999) - (b.teamNumber ?? 999) ||
            (a.slotNumber ?? 999) - (b.slotNumber ?? 999)
        )
        .map((r, idx) => ({ ...r, rankOrder: idx + 1 }))
    );
  };

  const handleMovePointsRow = (index: number, direction: -1 | 1) => {
    setPointsDraftRows((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((r, i) => ({ ...r, rankOrder: i + 1 }));
    });
  };

  const handleSortPointsDraft = () => {
    const isBR = isBrScoringFormat(pointsMatch?.format, customModes);
    const perKill = isBR && pointsMatch ? getPerKillPrize(pointsMatch, customModes) : 0;
    setPointsDraftRows((prev) => {
      const sorted = [...prev].sort((a, b) => {
        if (!isBR) {
          return (
            (Number(b.bcReward) || 0) - (Number(a.bcReward) || 0) ||
            (Number(b.placementPoints) || 0) - (Number(a.placementPoints) || 0) ||
            (Number(b.kills) || 0) - (Number(a.kills) || 0)
          );
        }
        const prizeA = (Number(a.bcReward) || 0) + (Number(a.kills) || 0) * perKill;
        const prizeB = (Number(b.bcReward) || 0) + (Number(b.kills) || 0) * perKill;
        return (
          prizeB - prizeA ||
          (Number(b.kills) || 0) - (Number(a.kills) || 0) ||
          (Number(b.bcReward) || 0) - (Number(a.bcReward) || 0)
        );
      });
      return sorted.map((r, idx) => ({ ...r, rankOrder: idx + 1 }));
    });
  };

  const handleApplyRankPrizesToPoints = () => {
    if (!pointsMatch || pointsDraftRows.length === 0) return;
    const rankRewards = (pointsMatch.prizeTable ?? [])
      .filter((r) => !isPerKillTier(r))
      .map((r) => Math.max(0, Math.round(Number(r.reward) || 0)));
    if (rankRewards.length === 0) {
      setError('No Survival / Rank prize tiers configured on this match.');
      return;
    }
    const perKill = getPerKillPrize(pointsMatch, customModes);
    const indexed = pointsDraftRows.map((r, i) => ({
      i,
      rankOrder: r.rankOrder || i + 1,
      kills: Number(r.kills) || 0,
      prize: (Number(r.bcReward) || 0) + (Number(r.kills) || 0) * perKill,
    }));
    indexed.sort(
      (a, b) =>
        b.prize - a.prize ||
        b.kills - a.kills ||
        a.rankOrder - b.rankOrder ||
        a.i - b.i
    );
    const rankByIndex = new Map<number, number>();
    indexed.forEach((item, pos) => rankByIndex.set(item.i, pos));
    setPointsDraftRows((prev) =>
      prev.map((row, idx) => {
        const rankIdx = rankByIndex.get(idx) ?? idx;
        return {
          ...row,
          rankOrder: rankIdx + 1,
          bcReward: rankRewards[rankIdx] ?? 0,
        };
      })
    );
    flashSuccess('Applied Survival / Position BC rewards based on standings.');
  };

  const handleSavePointsPrizeTable = async () => {
    if (!pointsMatch || !canCreateEditMatch || pointsMatch.prizesCredited) return;
    const isBr = isBrScoringFormat(pointsMatch.format, customModes);
    const cleanedPrizeTable = (pointsMatch.prizeTable ?? [])
      .filter((r) => r.label.trim().length > 0)
      .filter((r) => isBr || !isPerKillTier(r))
      .map((r) => ({
        label: r.label.trim(),
        reward: Math.max(0, Math.round(Number(r.reward) || 0)),
        ...(r.note?.trim() ? { note: r.note.trim() } : {}),
      }));
    setPointsPrizeSaving(true);
    setError(null);
    try {
      await onUpdateTournament(pointsMatch.id, {
        prizeTable: cleanedPrizeTable,
        prizePool: Math.max(0, Math.round(Number(pointsMatch.prizePool) || 0)),
      });
      setPointsPrizeDirty(false);
      flashSuccess('Prize tiers saved to match.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save prize tiers.');
    } finally {
      setPointsPrizeSaving(false);
    }
  };

  const executeSavePointsTable = async (action: 'draft' | 'publish') => {
    if (!pointsMatch || !onSavePointsTable) return;
    const isBR = isBrScoringFormat(pointsMatch.format, customModes);
    const nonEmptyRows = pointsDraftRows
      .filter((r) => r.ign.trim().length > 0 || r.teamName.trim().length > 0)
      .map((r, idx) => ({
        ...r,
        rankOrder: Math.max(1, Math.trunc(Number(r.rankOrder) || idx + 1)),
        teamName: r.teamName.trim(),
        ign: r.ign.trim() || r.teamName.trim(),
        uid: r.uid.trim(),
        kills: Math.max(0, Math.trunc(Number(r.kills) || 0)),
        placementPoints: isBR ? 0 : Math.max(0, Math.trunc(Number(r.placementPoints) || 0)),
        bcReward: Math.max(0, Math.trunc(Number(r.bcReward) || 0)),
      }));

    if (nonEmptyRows.length === 0) {
      setError('Add at least one joined player row before saving.');
      return;
    }

    setPointsSaving(true);
    setError(null);
    try {
      if (pointsPrizeDirty && canCreateEditMatch && !pointsMatch.prizesCredited) {
        const cleanedPrizeTable = (pointsMatch.prizeTable ?? [])
          .filter((r) => r.label.trim().length > 0)
          .filter((r) => isBR || !isPerKillTier(r))
          .map((r) => ({
            label: r.label.trim(),
            reward: Math.max(0, Math.round(Number(r.reward) || 0)),
            ...(r.note?.trim() ? { note: r.note.trim() } : {}),
          }));
        await onUpdateTournament(pointsMatch.id, {
          prizeTable: cleanedPrizeTable,
          prizePool: Math.max(0, Math.round(Number(pointsMatch.prizePool) || 0)),
        });
        setPointsPrizeDirty(false);
      }
      const rosterByUserId = new Map<number, MatchPlayerEntry>(
        pointsJoinedRoster.map((p) => [p.userId, p] as [number, MatchPlayerEntry])
      );
      const res = await onSavePointsTable(pointsMatch.id, {
        rows: nonEmptyRows,
        action,
        syncWinnerSummary: action === 'publish',
        markCompleted: action === 'publish',
      });
      setPointsDraftRows(
        res.rows.map((r, idx) => {
          const matched = r.userId ? rosterByUserId.get(r.userId) : undefined;
          return {
            userId: r.userId,
            rankOrder: r.rank || idx + 1,
            slotNumber: matched?.slotNumber ?? r.slotNumber,
            slotNumbers: matched?.slotNumbers ?? r.slotNumbers,
            teamNumber: matched?.teamNumber ?? r.teamNumber,
            teamSlot: matched?.teamSlot ?? r.teamSlot,
            teamSlots: matched?.teamSlots ?? r.teamSlots,
            teamName: r.teamName,
            ign: r.ign,
            uid: r.uid,
            kills: r.kills,
            placementPoints: r.placementPoints,
            bcReward: r.bcReward,
          };
        })
      );
      setPointsConfirmPublishOpen(false);
      setPointsMatch((prev) =>
        prev
          ? {
              ...prev,
              status: res.status ?? (action === 'publish' ? 'Completed' : prev.status),
              hasPendingResult: action === 'draft' && prev.status !== 'Completed',
              prizesCredited: res.prizesCredited ?? prev.prizesCredited,
              prizesCreditedAt: res.prizesCreditedAt ?? prev.prizesCreditedAt,
            }
          : null
      );
      if (action === 'draft') {
        flashSuccess(
          pointsMatch.prizesCredited
            ? `Saved leaderboard edits for ${pointsMatch.title} (Prizes remain locked).`
            : `Saved draft scores (${res.rows.length} entries) · Match status set to RESULT PENDING.`
        );
      } else if (res.alreadyCredited) {
        flashSuccess(
          `Updated published leaderboard for ${pointsMatch.title} · Wallets already credited (no double-credit).`
        );
      } else {
        flashSuccess(
          `Published ${pointsMatch.title} & credited +${(res.creditedTotalBc ?? 0).toLocaleString()} BC across ${res.creditedUsersCount ?? 0} player wallet(s)!`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save post-match results.');
    } finally {
      setPointsSaving(false);
    }
  };

  const handleSavePointsTableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSavePointsTable('draft');
  };

  const handleSubmitResultsForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resultsMatch) return;
    setError(null);
    try {
      await onSubmitMatchResults(resultsMatch.id, {
        summary: resultsSummary,
        markCompleted: isOwner ? resultsMarkCompleted : false,
        mvpUserId: resultsMvpUserId ? Number(resultsMvpUserId) : null,
        mvpNote: resultsMvpNote.trim() || undefined,
      });
      flashSuccess(
        isOwner
          ? `Match results saved (${resultsMatch.title}).`
          : `Draft results submitted for Super Admin review (${resultsMatch.title}).`
      );
      setResultsMatch(null);
      setResultsSummary('');
      setResultsMvpUserId('');
      setResultsMvpNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit results.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const isBrFormat = isBrScoringFormat(format, customModes);
      const cleanedPrizeTable = createPrizeTable
        .filter((r) => r.label.trim().length > 0)
        .filter((r) => isBrFormat || !isPerKillTier(r))
        .map((r) => ({
          label: r.label.trim(),
          reward: Math.max(0, Math.round(Number(r.reward) || 0)),
          ...(r.note?.trim() ? { note: r.note.trim() } : {}),
        }));
      const finalPrizeRows = isBrFormat
        ? upsertPerKillInPrizeTable(
            cleanedPrizeTable,
            Number(createPerKillPrize) || 0,
            format,
            customModes
          )
        : cleanedPrizeTable;
      await onCreateTournament({
        title,
        mode,
        format,
        map,
        entryType,
        entryFee: Number(entryFee),
        prizePool: Number(prizePool),
        prizeTable: finalPrizeRows,
        totalSlots: Number(totalSlots),
        startTime: startTime ? new Date(startTime).toISOString() : undefined,
        rules,
        featured,
        imageUrl: matchImageUrl,
        ...(canPublishRoom
          ? {
              roomId: createRoomId.trim(),
              roomPassword: createRoomPassword.trim(),
              roomLocked: createRoomLocked,
            }
          : {}),
      });
      const wasDuplicate = Boolean(duplicatedFromMatch);
      setTitle('');
      setStartTime(getDefaultIstStartTimeIso());
      setMatchImageUrl('');
      setCreateRoomId('');
      setCreateRoomPassword('');
      setShowCreateRoomPassword(false);
      setCreateRoomLocked(false);
      setDuplicatedFromMatch(null);
      setShowCreateForm(false);
      flashSuccess(
        wasDuplicate
          ? 'Duplicated match created with SLOTS OPEN and clean Room credentials.'
          : 'Tournament created and published to Arena.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tournament.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMatch) return;
    setError(null);
    try {
      const isBrEdit = isBrScoringFormat(editingMatch.format, customModes);
      const cleanedPrizeTable = (editingMatch.prizeTable ?? [])
        .filter((r) => r.label.trim().length > 0)
        .filter((r) => isBrEdit || !isPerKillTier(r))
        .map((r) => ({
          label: r.label.trim(),
          reward: Math.max(0, Math.round(Number(r.reward) || 0)),
          ...(r.note?.trim() ? { note: r.note.trim() } : {}),
        }));
      const parsedStart = editingMatch.startTime ? new Date(editingMatch.startTime) : null;
      const payload: Record<string, unknown> = {
        title: editingMatch.title,
        mode: editingMatch.mode,
        format: editingMatch.format,
        map: editingMatch.map,
        totalSlots: editingMatch.totalSlots,
        status: editingMatch.status,
        rules: editingMatch.rules,
        prizeTable: cleanedPrizeTable,
        imageUrl: editingMatch.imageUrl ?? '',
        ...(parsedStart && !Number.isNaN(parsedStart.getTime())
          ? { startTime: parsedStart.toISOString() }
          : {}),
      };
      if (canPublishRoom) {
        payload.roomId = editingMatch.roomId ?? '';
        payload.roomPassword = editingMatch.roomPassword ?? '';
        payload.roomLocked = Boolean(editingMatch.roomLocked);
      }
      if (canCreateEditMatch) {
        payload.entryType = editingMatch.entryType;
        payload.entryFee =
          editingMatch.entryType === 'Free' ? 0 : Math.max(0, Math.round(Number(editingMatch.entryFee) || 0));
        payload.prizePool = editingMatch.prizePool;
        payload.featured = editingMatch.featured;
      }
      await onUpdateTournament(editingMatch.id, payload);
      setEditingMatch(null);
      flashSuccess('Tournament updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tournament.');
    }
  };

  const handleSaveMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingMedia(true);
    try {
      await onUpdateMedia({
        ...mediaDraft,
        branding: resolveBrandConfig(mediaDraft.branding),
      });
      flashSuccess('White-label branding, logo & mode photos saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update branding and photos.');
    } finally {
      setSavingMedia(false);
    }
  };

  const handleRunClientReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onClientReset) return;
    setError(null);
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      setError('Type RESET in the confirmation box before running Clean Client Copy Reset.');
      return;
    }
    if (
      !resetMatchesAndResults &&
      !resetWalletsAndTransactions &&
      !resetLeaderboard &&
      !resetDemoPlayers
    ) {
      setError('Select at least one data group to reset.');
      return;
    }
    setResettingClientCopy(true);
    try {
      const summary = await onClientReset({
        clearMatchesAndResults: resetMatchesAndResults,
        clearSampleWalletsAndTransactions: resetWalletsAndTransactions,
        clearLeaderboard: resetLeaderboard,
        removeDemoPlayers: resetDemoPlayers,
        confirm: resetConfirmText.trim(),
      });
      setLastResetSummary(summary);
      setResetConfirmText('');
      flashSuccess('Clean client copy prepared! Sample data cleared while preserving rules & branding.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run clean client reset.');
    } finally {
      setResettingClientCopy(false);
    }
  };

  const handlePublishRoom = async (t: Tournament & { roomId: string; roomPassword: string }) => {
    const draft = roomDrafts[t.id] ?? { roomId: t.roomId, roomPassword: t.roomPassword };
    if (!draft.roomId.trim() || !draft.roomPassword.trim()) {
      setError('Enter both Room ID and Room Password before publishing.');
      return;
    }
    try {
      await onUpdateTournament(t.id, {
        roomId: draft.roomId.trim(),
        roomPassword: draft.roomPassword.trim(),
        roomLocked: false,
        status: t.status === 'Upcoming' ? 'Live' : t.status,
      });
      flashSuccess(`Room credentials published & unlocked for ${t.title}. Joined players notified.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish room.');
    }
  };

  const handleToggleRoomLock = async (
    t: Tournament & { roomId: string; roomPassword: string; roomLocked?: boolean }
  ) => {
    const nextLocked = !Boolean(t.roomLocked);
    setError(null);
    try {
      await onUpdateTournament(t.id, {
        roomLocked: nextLocked,
        ...(nextLocked && t.status === 'Upcoming' ? { status: 'Live' } : {}),
      });
      flashSuccess(
        nextLocked
          ? `Room locked & hidden for ${t.title}. Outside/late players can no longer enter.`
          : `Room unlocked for ${t.title}. Joined players can view Room ID & Password.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update room lock status.');
    }
  };

  const handleWalletSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onAdjustWallet({
        userId: selectedUserId,
        amount: Number(adjustAmount),
        reason: adjustReason,
        tournamentId: linkedTournamentId ? Number(linkedTournamentId) : undefined,
        winnerSummary: linkedTournamentId ? winnerSummary : undefined,
      });
      setAdjustReason('');
      setWinnerSummary('');
      setLinkedTournamentId('');
      flashSuccess('Wallet adjusted and ledger transaction logged.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust wallet.');
    }
  };

  const handleResolveRequest = async (wr: WalletRequest, action: 'approve' | 'reject') => {
    setError(null);
    try {
      await onResolveWalletRequest(wr.id, {
        action,
        adminNote: requestNotes[wr.id] ?? '',
      });
      flashSuccess(
        `${wr.requestType === 'deposit' ? 'Deposit' : 'Withdrawal'} #${wr.id} ${
          action === 'approve' ? 'approved' : 'rejected'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve wallet request.');
    }
  };

  const handleCreateStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onCreateStaff({
        fullName: staffName,
        identifier: staffIdentifier,
        password: staffPassword,
        ign: staffIgn || undefined,
        permissions: staffPerms,
      });
      setStaffName('');
      setStaffIdentifier('');
      setStaffPassword('');
      setStaffIgn('');
      setStaffPerms({ ...DEFAULT_NEW_STAFF_PERMS });
      flashSuccess('Staff account created with scoped permissions.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create staff account.');
    }
  };

  const resetBannerForm = () => {
    setEditingBannerId(null);
    setBannerTitle('');
    setBannerSubtitle('');
    setBannerTag('');
    setBannerTarget('Battle Royale');
    setBannerLinkUrl('');
    setBannerButtonLabel('');
    setBannerIsActive(true);
    setBannerAccent('crimson');
    setBannerImageUrl('');
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bannerSaving) return;
    setError(null);
    const trimmedLink = bannerLinkUrl.trim();
    if (trimmedLink) {
      const normalized = normalizeExternalLinkUrl(trimmedLink);
      if (!normalized) {
        setError('Please enter a valid website link (e.g. https://t.me/channel or youtube.com/...).');
        return;
      }
    }
    setBannerSaving(true);
    try {
      if (editingBannerId !== null) {
        await onUpdateBanner(editingBannerId, {
          title: bannerTitle,
          subtitle: bannerSubtitle,
          tag: bannerTag || 'Featured Promo',
          target: bannerTarget || 'All',
          linkUrl: trimmedLink,
          buttonLabel: bannerButtonLabel.trim(),
          isActive: bannerIsActive,
          accent: bannerAccent,
          imageUrl: bannerImageUrl,
        });
        flashSuccess('Promo banner updated.');
      } else {
        await onCreateBanner({
          title: bannerTitle,
          subtitle: bannerSubtitle,
          tag: bannerTag || 'Featured Promo',
          target: bannerTarget || 'All',
          linkUrl: trimmedLink,
          buttonLabel: bannerButtonLabel.trim(),
          isActive: bannerIsActive,
          accent: bannerAccent,
          imageUrl: bannerImageUrl,
        });
        flashSuccess('Promo banner added to Hero slider.');
      }
      resetBannerForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save promo banner.');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleMoveBanner = async (index: number, direction: -1 | 1) => {
    if (!onReorderBanners) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const copy = [...banners];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    setBannerBusyId(moved.id);
    setError(null);
    try {
      await onReorderBanners(copy.map((item) => item.id));
      flashSuccess('Promo banner order updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder promo banners.');
    } finally {
      setBannerBusyId(null);
    }
  };

  const handleToggleBannerActive = async (banner: PromoBanner) => {
    const nextActive = banner.isActive === false;
    setBannerBusyId(banner.id);
    setError(null);
    try {
      await onUpdateBanner(banner.id, { isActive: nextActive });
      flashSuccess(
        nextActive
          ? `"${banner.title}" is now Active on the Hero slider.`
          : `"${banner.title}" set to Inactive (hidden from players).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update banner status.');
    } finally {
      setBannerBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {isOwner ? 'Super Admin Console' : 'Staff Console'}
            </h2>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg border ${
                isOwner
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-[#181C28] text-zinc-200 border-white/30'
              }`}
            >
              {isOwner ? 'Super Admin · Full Control' : 'Staff · Operations'}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {isOwner
              ? 'Full authority over matches, Duplicate (+1h/+1d), Promo Banners, Room Vault, Staff accounts, wallet payouts, and publishing results.'
              : 'Operational lobby desk: update Room ID & Password, switch Upcoming/Live status, moderate rosters, save draft results, and reply to support tickets.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onSwitchRole && (
            <button
              type="button"
              onClick={onSwitchRole}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#18181B] hover:bg-white/10 border border-white/15 text-zinc-200 hover:text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer active:scale-95"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          )}
          {canCreateEditMatch && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('tournaments');
                if (
                  !showCreateForm &&
                  tournamentModeFilter !== 'All' &&
                  tournamentModeFilter !== 'Free Entry'
                ) {
                  const nextFormat = tournamentModeFilter as TournamentFormat;
                  const validModes = getModesForFormat(nextFormat, customModes);
                  const nextMode = validModes.includes(mode)
                    ? mode
                    : getDefaultModeForFormat(nextFormat, customModes);
                  const validMaps = getMapsForFormat(nextFormat, customModes);
                  const nextMap =
                    nextFormat === 'Lone Wolf'
                      ? 'Iron Cage'
                      : validMaps.includes(map)
                      ? map
                      : getDefaultMapForFormat(nextFormat, customModes);
                  const nextSlotsVal = getDefaultSlotsForFormat(nextFormat, nextMode, customModes);
                  setFormat(nextFormat);
                  setMode(nextMode);
                  setMap(nextMap);
                  setTotalSlots(String(nextSlotsVal));
                  const poolNum = Math.max(0, Math.round(Number(prizePool) || 0));
                  if (isBrScoringFormat(nextFormat, customModes)) {
                    const presetRows = buildPresetPrizeTable(
                      'top3',
                      nextFormat,
                      poolNum,
                      nextSlotsVal,
                      customModes
                    );
                    setCreatePrizeTable(presetRows);
                    setCreatePerKillPrize(
                      String(
                        getPerKillPrize(
                          {
                            prizeTable: presetRows,
                            format: nextFormat,
                            prizePool: poolNum,
                          },
                          customModes
                        )
                      )
                    );
                  } else {
                    setCreatePerKillPrize('0');
                    setCreatePrizeTable(
                      buildPresetPrizeTable('winner', nextFormat, poolNum, nextSlotsVal, customModes)
                    );
                  }
                }
                setDuplicatedFromMatch(null);
                setShowCreateForm((prev) => !prev);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer active:scale-95 shadow-[0_6px_18px_rgba(124,58,237,0.35)]"
            >
              <Plus className="h-4 w-4" />
              <span>{showCreateForm ? 'Close Form' : 'Create Match'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Staff Permission Summary Strip */}
      {!isOwner && (
        <div className="rounded-2xl border border-white/15 bg-[#111113] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-zinc-300">
            <Lock className="h-4 w-4 text-white shrink-0" />
            <span>
              Creating/duplicating/deleting matches, publishing final prizes, wallets, promo banners, branding, and staff accounts require Super Admin access.
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PERMISSION_OPTIONS.map((p) => (
              <span
                key={p.key}
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  perms[p.key]
                    ? 'bg-[#1C1C20] text-white border-white/25'
                    : 'bg-[#050505] text-zinc-500 border-white/10 line-through'
                }`}
              >
                {p.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#111113] p-4">
          <p className="text-xs text-zinc-400">Total Users</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totalUsers}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111113] p-4">
          <p className="text-xs text-zinc-400">Active Tournaments</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
            {stats.activeTournaments}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111113] p-4">
          <p className="text-xs text-zinc-400">Total Registrations</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totalRegistrations}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#111113] p-4">
          <p className="text-xs text-zinc-400">Open Tickets</p>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
            {stats.openTickets}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-white/40 bg-[#18181B] px-4 py-3 text-sm text-white">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-white/35 bg-[#18181B] px-4 py-3 text-sm text-white flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Role-Scoped Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-black'
                  : 'bg-[#111113] text-zinc-400 border border-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {(activeTab === 'tournaments' || (activeTab === 'rooms' && canPublishRoom)) &&
        visibleTabs.length > 0 &&
        !loading && (
          <div
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Filter matches by mode"
          >
            {[
              { id: 'Battle Royale', label: 'Battle Royale', icon: Flame },
              { id: 'Clash Squad', label: 'Clash Squad', icon: Swords },
              { id: 'Lone Wolf', label: 'Lone Wolf', icon: Crosshair },
              ...customModes.map((cm) => ({
                id: cm.name,
                label: cm.name,
                icon: Sparkles,
              })),
              { id: 'Free Entry', label: 'Free Entry', icon: Gift },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = tournamentModeFilter.toLowerCase() === opt.id.toLowerCase();
              const count = tournamentModeCounts[opt.id] ?? 0;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTournamentModeFilter(active ? 'All' : opt.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[#7C3AED] text-white border-[#7C3AED] shadow-sm'
                      : 'bg-[#111113] text-zinc-300 border-white/10 hover:text-white hover:border-white/25'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{opt.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-violet-100' : 'text-zinc-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            {isOwner && onCreateCustomMode && (
              <button
                type="button"
                onClick={openCreateCustomModeModal}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#7C3AED] border border-violet-400/35 text-xs font-semibold text-violet-200 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Add Mode</span>
              </button>
            )}
          </div>
        )}

      {loading ? (
        <div className="h-64 rounded-2xl bg-[#111113] border border-white/10 animate-pulse" />
      ) : visibleTabs.length === 0 ? (
        <div className="rounded-2xl border border-white/15 bg-[#111113] p-8 text-center space-y-2">
          <Lock className="h-7 w-7 text-zinc-400 mx-auto" />
          <h3 className="font-display text-xl font-bold text-white">No Active Staff Permissions</h3>
          <p className="text-sm text-zinc-400">
            All operational permissions on your Staff account are currently disabled by the Owner.
          </p>
        </div>
      ) : activeTab === 'tournaments' ? (
        <div className="space-y-6">
          {showCreateForm && canCreateEditMatch && (
            <form
              onSubmit={handleCreate}
              className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-xl font-bold text-white">
                    {duplicatedFromMatch ? 'Duplicate Match' : 'New Tournament'}
                  </h3>
                  {duplicatedFromMatch && (
                    <span className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#7C3AED]/25 border border-violet-400/50 text-violet-200">
                      SLOTS OPEN · CLEAN RESET
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  Match ID: Auto #{nextMatchId}
                </span>
              </div>
              {duplicatedFromMatch && (
                <div className="rounded-xl border border-violet-400/40 bg-[#7C3AED]/15 px-3.5 py-2.5 text-xs text-violet-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    Cloned from{' '}
                    <span className="font-mono font-bold text-white">
                      #BE-{duplicatedFromMatch.id}
                    </span>{' '}
                    ({duplicatedFromMatch.title}). Joined slots, Room ID/Password &amp; payout lock
                    are reset. Update Date &amp; Time below and publish.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Match Title / Name
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. ROYAL ESPORTS Night Scrims #14"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Game Mode (Category)
                  </label>
                  <select
                    value={format}
                    onChange={(e) => {
                      const nextFormat = e.target.value as TournamentFormat;
                      const validModes = getModesForFormat(nextFormat, customModes);
                      const nextMode = validModes.includes(mode)
                        ? mode
                        : getDefaultModeForFormat(nextFormat, customModes);
                      const validMaps = getMapsForFormat(nextFormat, customModes);
                      const nextMap =
                        nextFormat === 'Lone Wolf'
                          ? 'Iron Cage'
                          : validMaps.includes(map)
                          ? map
                          : getDefaultMapForFormat(nextFormat, customModes);
                      const nextSlotsVal = getDefaultSlotsForFormat(
                        nextFormat,
                        nextMode,
                        customModes
                      );
                      setFormat(nextFormat);
                      setMode(nextMode);
                      setMap(nextMap);
                      setTotalSlots(String(nextSlotsVal));
                      const poolNum = Math.max(0, Math.round(Number(prizePool) || 0));
                      if (isBrScoringFormat(nextFormat, customModes)) {
                        const presetRows = buildPresetPrizeTable(
                          'top3',
                          nextFormat,
                          poolNum,
                          nextSlotsVal,
                          customModes
                        );
                        setCreatePrizeTable(presetRows);
                        setCreatePerKillPrize(
                          String(
                            getPerKillPrize(
                              {
                                prizeTable: presetRows,
                                format: nextFormat,
                                prizePool: poolNum,
                              },
                              customModes
                            )
                          )
                        );
                      } else {
                        setCreatePerKillPrize('0');
                        setCreatePrizeTable(
                          buildPresetPrizeTable(
                            'winner',
                            nextFormat,
                            poolNum,
                            nextSlotsVal,
                            customModes
                          )
                        );
                      }
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  >
                    <option value="Battle Royale">Battle Royale (BR)</option>
                    <option value="Clash Squad">Clash Squad (CS)</option>
                    <option value="Lone Wolf">Lone Wolf</option>
                    {customModes.map((cm) => (
                      <option key={cm.id} value={cm.name}>
                        {cm.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Match Type
                  </label>
                  <select
                    value={mode}
                    onChange={(e) => {
                      const nextMode = e.target.value as TournamentMode;
                      setMode(nextMode);
                      const locked = getLockedSlotsForMode(format, nextMode, customModes);
                      if (locked !== null) {
                        setTotalSlots(String(locked));
                      }
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  >
                    {getModesForFormat(format, customModes).map((mOpt) => (
                      <option key={mOpt} value={mOpt}>
                        {mOpt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Map</label>
                  <select
                    value={map}
                    onChange={(e) => setMap(e.target.value as TournamentMap)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  >
                    {getMapsForFormat(format, customModes).map((mapOpt) => (
                      <option key={mapOpt} value={mapOpt}>
                        {mapOpt === 'Iron Cage' ? 'Iron Cage (Lone Wolf Special)' : mapOpt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Entry Type</label>
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as EntryType)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  >
                    <option value="Points">Brutal Coins (BC)</option>
                    <option value="Free">Free (0 BC)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Entry Fee (BC)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={entryType === 'Free'}
                    value={entryType === 'Free' ? '0' : entryFee}
                    onChange={(e) => setEntryFee(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white disabled:opacity-50"
                  />
                </div>

                {isBrScoringFormat(format, customModes) ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Per-Kill Prize (BC)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={createPerKillPrize}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCreatePerKillPrize(val);
                          setCreatePrizeTable((prev) =>
                            upsertPerKillInPrizeTable(prev, Number(val) || 0, format, customModes)
                          );
                        }}
                        placeholder="e.g. 10"
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Survival / Rank #1 Prize (BC)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={getSurvivalFirstPrize(createPrizeTable, Number(prizePool) || 0)}
                        onChange={(e) => {
                          const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                          setCreatePrizeTable((prev) => upsertSurvivalFirstPrize(prev, val));
                        }}
                        placeholder="e.g. 1000"
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Total Prize Pool (BC)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={prizePool}
                        onChange={(e) => setPrizePool(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Win Prize (BC)
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={prizePool}
                      onChange={(e) => {
                        const val = e.target.value;
                        const num = Math.max(0, Math.round(Number(val) || 0));
                        setPrizePool(val);
                        setCreatePrizeTable((prev) => upsertWinPrizeInTable(prev, num));
                      }}
                      placeholder="e.g. 500"
                      className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white"
                    />
                  </div>
                )}

                {(() => {
                  const locked = getLockedSlotsForMode(format, mode, customModes);
                  const isEditable = locked === null;
                  return (
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        {format === 'Battle Royale'
                          ? 'Total Slots (BR Default 48 · Editable)'
                          : isEditable
                          ? 'Total Slots (Editable)'
                          : `Total Players (Locked to ${mode})`}
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        required
                        disabled={!isEditable}
                        readOnly={!isEditable}
                        value={isEditable ? totalSlots : String(locked)}
                        onChange={(e) => {
                          if (isEditable) {
                            setTotalSlots(e.target.value);
                          }
                        }}
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white disabled:opacity-60"
                      />
                    </div>
                  );
                })()}

                <div className="sm:col-span-2 lg:col-span-2">
                  <IstDateTimePicker
                    value={startTime}
                    onChange={setStartTime}
                    label="Start Date & Time (IST)"
                    idPrefix="create-match"
                  />
                </div>

                {canCreateEditMatch && (
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featured}
                        onChange={(e) => setFeatured(e.target.checked)}
                        className="h-4 w-4 accent-white"
                      />
                      <span>Feature on Arena Hero</span>
                    </label>
                  </div>
                )}

                {canPublishRoom && (
                  <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-white/15 bg-[#050505] p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                          <KeyRound className="h-3.5 w-3.5 text-violet-300" />
                          <span>Room ID &amp; Password Vault (Optional on Create)</span>
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Visible ONLY to players who have joined a slot. Non-joined users never see Room credentials.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={createRoomLocked}
                          onChange={(e) => setCreateRoomLocked(e.target.checked)}
                          className="h-4 w-4 accent-[#7C3AED]"
                        />
                        <span>Lock &amp; Hide Credentials</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Room ID</label>
                        <input
                          type="text"
                          value={createRoomId}
                          onChange={(e) => setCreateRoomId(e.target.value)}
                          placeholder="e.g. 88429104 (or set later)"
                          className="w-full min-h-[42px] rounded-xl bg-[#111113] border border-white/15 px-3 py-2 text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Room Password</label>
                        <div className="relative">
                          <input
                            type={showCreateRoomPassword ? 'text' : 'password'}
                            value={createRoomPassword}
                            onChange={(e) => setCreateRoomPassword(e.target.value)}
                            placeholder="e.g. BRUTAL4V4 (or set later)"
                            className="w-full min-h-[42px] rounded-xl bg-[#111113] border border-white/15 pl-3 pr-10 py-2 text-sm font-mono text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCreateRoomPassword((v) => !v)}
                            aria-label={
                              showCreateRoomPassword ? 'Hide Room Password' : 'Show Room Password'
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                          >
                            {showCreateRoomPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-3">
                  <ImagePickerField
                    label="Match Banner Photo (Top Card Banner — defaults to Map image)"
                    value={matchImageUrl}
                    fallbackPreview={getMapImage(map)}
                    aspectClass="h-16 w-28"
                    onChange={setMatchImageUrl}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-medium text-zinc-300 mb-1">Rules</label>
                  <textarea
                    rows={2}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    className="w-full rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setDuplicatedFromMatch(null);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C1C20] border border-white/10 text-sm font-semibold text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-sm font-semibold text-white cursor-pointer"
                >
                  {duplicatedFromMatch ? 'Publish Duplicated Match' : 'Publish Tournament'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredAdminTournaments.length === 0 ? (
              <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#111113] p-8 text-center space-y-3">
                <p className="text-sm text-zinc-300">
                  No {tournamentModeFilter === 'All' ? '' : `${tournamentModeFilter} `}matches found.
                </p>
                {tournamentModeFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setTournamentModeFilter('All')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                  >
                    Clear Filter
                  </button>
                )}
              </div>
            ) : (
              filteredAdminTournaments.map((t) => (
                <TournamentMatchCard
                  key={t.id}
                  tournament={t}
                  customModes={customModes}
                  modeImages={media.modeImages}
                  brandEmblemUrl={media.brandEmblemUrl}
                  brandName={brand.appName}
                  brandShortTag={brand.appShortTag}
                  currencySymbol={brand.currencySymbol}
                  nowMs={nowMs}
                  ariaLabel={`Open match controls for ${t.title}`}
                  onCardClick={() => openMatchControlModal(t, 'control')}
                  actionLabel="Control"
                  actionVariant="primary"
                  secondaryActionLabel={canCreateEditMatch ? 'Duplicate' : undefined}
                  secondaryActionIcon={canCreateEditMatch ? 'duplicate' : undefined}
                  onSecondaryActionClick={
                    canCreateEditMatch ? () => openDuplicateMatchForm(t) : undefined
                  }
                  extraMetaRow={
                    canPublishRoom || t.pendingWinnerSummary || t.id ? (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400 font-mono tabular-nums">
                        <span>#BE-{t.id}</span>
                        {canPublishRoom && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                t.roomLocked
                                  ? 'text-amber-300'
                                  : t.roomId && t.roomPassword
                                  ? 'text-violet-300'
                                  : 'text-zinc-400'
                              }
                            >
                              {t.roomLocked
                                ? 'Room Locked'
                                : t.roomId && t.roomPassword
                                ? `Room ID: ${t.roomId}`
                                : 'Room ID: Not Set'}
                            </span>
                          </>
                        )}
                        {t.pendingWinnerSummary && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-zinc-200 font-sans">
                              Pending Owner review
                            </span>
                          </>
                        )}
                      </div>
                    ) : undefined
                  }
                />
              ))
            )}
          </div>
        </div>
      ) : activeTab === 'media' && isOwner ? (
        <div className="space-y-6">
          {/* Custom Select Mode Manager (Owner Only) */}
          <div className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-300" />
                  <span>Custom Select Modes (Owner Only)</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Add, edit, or remove custom game modes (e.g. Craftland, TDM, Sniper Only) in Select Mode.
                </p>
              </div>
              {onCreateCustomMode && (
                <button
                  type="button"
                  onClick={openCreateCustomModeModal}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Custom Mode</span>
                </button>
              )}
            </div>

            {customModes.length === 0 ? (
              <p className="text-xs text-zinc-400 py-2">
                No custom modes added yet. Click &ldquo;Add Custom Mode&rdquo; to create one for Select Mode.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {customModes.map((cm) => {
                  const thumb =
                    cm.imageUrl?.trim() ||
                    media.modeImages[`custom_${cm.id}`]?.trim() ||
                    ASSETS.heroBanner;
                  return (
                    <div
                      key={cm.id}
                      className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={thumb}
                          alt={cm.name}
                          className="h-12 w-16 rounded-lg object-cover border border-white/15 shrink-0 pointer-events-none"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-white truncate">{cm.name}</p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {cm.subtitle || 'Custom Mode'} · {cm.allowedTypes.join('/')}
                          </p>
                          <p className="text-[10px] font-mono text-violet-300">
                            {cm.scoringStyle === 'br' ? 'Kill + Survival' : 'Win-Based'} ·{' '}
                            {cm.defaultSlots} Slots
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onUpdateCustomMode && (
                          <button
                            type="button"
                            onClick={() => openEditCustomModeModal(cm)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {onDeleteCustomMode && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustomModeItem(cm)}
                            aria-label={`Delete ${cm.name}`}
                            className="h-9 w-9 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/20 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveMedia}
            className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Palette className="h-5 w-5 text-violet-400" />
                  <h3 className="font-display text-xl font-bold text-white">
                    White-Label Branding, Currency &amp; Media
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Rebrand the organizer name, currency, accent color, header emblem, and Select Mode photos in one place.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setMediaDraft((prev) => ({
                      ...prev,
                      branding: { ...DEFAULT_BRAND_CONFIG },
                    }))
                  }
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer active:scale-95"
                >
                  Reset Brand Defaults
                </button>
                <button
                  type="submit"
                  disabled={savingMedia}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-bold cursor-pointer active:scale-95"
                >
                  {savingMedia ? 'Saving...' : 'Save Branding & Media'}
                </button>
              </div>
            </div>

            {/* Centralized White-Label Text, Currency & Accent Controls */}
            {(() => {
              const draftBrand = resolveBrandConfig(mediaDraft.branding);
              const updateBrandField = (patch: Partial<WhiteLabelBrandConfig>) =>
                setMediaDraft((prev) => ({
                  ...prev,
                  branding: {
                    ...resolveBrandConfig(prev.branding),
                    ...patch,
                  },
                }));
              const accentPresets = [
                { hex: '#7C3AED', label: 'Royal Violet' },
                { hex: '#DC2626', label: 'Crimson' },
                { hex: '#2563EB', label: 'Cobalt' },
                { hex: '#059669', label: 'Emerald' },
                { hex: '#D97706', label: 'Amber Gold' },
              ];

              return (
                <div className="rounded-xl bg-[#050505] border border-white/10 p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        App / Organizer Name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        value={mediaDraft.branding?.appName ?? draftBrand.appName}
                        onChange={(e) => updateBrandField({ appName: e.target.value })}
                        placeholder="ROYAL ESPORTS"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Short Tag (Emblem &amp; ID Prefix)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={4}
                        value={mediaDraft.branding?.appShortTag ?? draftBrand.appShortTag}
                        onChange={(e) =>
                          updateBrandField({
                            appShortTag: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                          })
                        }
                        placeholder="RE"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2 text-sm font-mono uppercase text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Brand Tagline
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={mediaDraft.branding?.tagline ?? draftBrand.tagline}
                        onChange={(e) => updateBrandField({ tagline: e.target.value })}
                        placeholder="Dominate the Arena"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Currency Name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        value={mediaDraft.branding?.currencyName ?? draftBrand.currencyName}
                        onChange={(e) => updateBrandField({ currencyName: e.target.value })}
                        placeholder="Brutal Coins"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Currency Symbol
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={mediaDraft.branding?.currencySymbol ?? draftBrand.currencySymbol}
                        onChange={(e) =>
                          updateBrandField({
                            currencySymbol: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                          })
                        }
                        placeholder="BC"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2 text-sm font-mono uppercase text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Primary Accent Color
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Pick primary accent color"
                          value={draftBrand.accentColor}
                          onChange={(e) =>
                            updateBrandField({ accentColor: e.target.value.toUpperCase() })
                          }
                          className="h-11 w-12 rounded-lg bg-[#111113] border border-white/15 p-1 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          maxLength={7}
                          value={mediaDraft.branding?.accentColor ?? draftBrand.accentColor}
                          onChange={(e) => updateBrandField({ accentColor: e.target.value })}
                          placeholder="#7C3AED"
                          className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3 py-2 text-sm font-mono uppercase text-white focus:outline-none focus:border-violet-400"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {accentPresets.map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            onClick={() => updateBrandField({ accentColor: preset.hex })}
                            className={`px-2 py-1 rounded-md text-[10px] font-mono border cursor-pointer transition-colors ${
                              draftBrand.accentColor === preset.hex
                                ? 'border-white bg-white/15 text-white'
                                : 'border-white/15 bg-[#111113] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Role Access Policy Confirmation */}
                  <div className="rounded-lg border border-violet-400/25 bg-violet-500/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-200">
                      <ShieldCheck className="h-4 w-4 text-violet-300 shrink-0" />
                      <span>
                        Role Separation Active: <strong className="text-white">{ROLE_ACCESS_POLICY.ownerLabel}</strong> &amp;{' '}
                        <strong className="text-white">{ROLE_ACCESS_POLICY.staffLabel}</strong> are management-only and blocked from joining player slots.
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-amber-300">
                      {draftBrand.appName} · {draftBrand.currencyName} ({draftBrand.currencySymbol})
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#050505] border border-white/10 p-4">
                  <ImagePickerField
                    label={`${brand.appName} Header Emblem / Logo`}
                    value={mediaDraft.brandEmblemUrl}
                    fallbackPreview={ASSETS.emblem}
                    aspectClass="h-14 w-14"
                    onChange={(url) => setMediaDraft((prev) => ({ ...prev, brandEmblemUrl: url }))}
                  />
                </div>
                <div className="rounded-xl bg-[#050505] border border-white/10 p-4">
                  <ImagePickerField
                    label={`${brand.appName} Client Header Banner`}
                    value={mediaDraft.clientBannerUrl ?? ''}
                    fallbackPreview={ASSETS.clientBanner}
                    aspectClass="h-14 w-28"
                    onChange={(url) => setMediaDraft((prev) => ({ ...prev, clientBannerUrl: url }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  ...MODE_MEDIA_SLOTS,
                  ...customModes.map((cm) => ({
                    key: `custom_${cm.id}`,
                    label: `${cm.name} Card Photo`,
                    fallback: cm.imageUrl?.trim() || ASSETS.heroBanner,
                  })),
                ].map((slot) => (
                  <div
                    key={slot.key}
                    className="rounded-xl bg-[#050505] border border-white/10 p-4"
                  >
                    <ImagePickerField
                      label={slot.label}
                      value={mediaDraft.modeImages[slot.key] ?? ''}
                      fallbackPreview={slot.fallback}
                      aspectClass="h-16 w-28"
                      onChange={(url) =>
                        setMediaDraft((prev) => ({
                          ...prev,
                          modeImages: { ...prev.modeImages, [slot.key]: url },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          </form>

          {/* Prepare New Client Copy (Clean Reset) — Owner Only */}
          {onClientReset && (
            <form
              onSubmit={handleRunClientReset}
              className="rounded-2xl border border-rose-500/30 bg-[#111113] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <RotateCcw className="h-5 w-5 text-rose-400" />
                    <h3 className="font-display text-xl font-bold text-white">
                      Prepare New Client Copy (Clean Reset)
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Clear sample matches, sample wallets, and test results before handing a white-label copy to a client. All tournament rules, Room Vault locks, payout protection, custom modes, branding, and Owner/Staff accounts stay intact.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex items-start gap-3 cursor-pointer hover:border-white/25">
                  <input
                    type="checkbox"
                    checked={resetMatchesAndResults}
                    onChange={(e) => setResetMatchesAndResults(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#7C3AED] cursor-pointer"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Clear Matches, Slots, Room Vault &amp; Results
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Removes sample tournaments, registrations, points tables, and sample support tickets, and resets Match ID sequence.
                    </p>
                  </div>
                </label>

                <label className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex items-start gap-3 cursor-pointer hover:border-white/25">
                  <input
                    type="checkbox"
                    checked={resetWalletsAndTransactions}
                    onChange={(e) => setResetWalletsAndTransactions(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#7C3AED] cursor-pointer"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Reset Sample Wallets &amp; Ledger History
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Clears sample transactions, deposit/withdraw requests, notifications, referrals, and resets balances &amp; match stats to 0.
                    </p>
                  </div>
                </label>

                <label className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex items-start gap-3 cursor-pointer hover:border-white/25">
                  <input
                    type="checkbox"
                    checked={resetLeaderboard}
                    onChange={(e) => setResetLeaderboard(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#7C3AED] cursor-pointer"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Clear Sample Leaderboard Rankings
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Clears Weekly, Solo BR, and Squad sample leaderboard rows so real client seasons start fresh.
                    </p>
                  </div>
                </label>

                <label className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex items-start gap-3 cursor-pointer hover:border-white/25">
                  <input
                    type="checkbox"
                    checked={resetDemoPlayers}
                    onChange={(e) => setResetDemoPlayers(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#7C3AED] cursor-pointer"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Remove Sample Demo Players
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Deletes seeded test players (Viper, Kaze, Nyx, Drake) while preserving Super Admin, Staff, and real player accounts.
                    </p>
                  </div>
                </label>
              </div>

              {lastResetSummary && (
                <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100 space-y-1">
                  <p className="font-semibold text-emerald-200">
                    Clean client state ready (sample auto-seeding disabled for future restarts):
                  </p>
                  <p className="font-mono text-[11px] text-emerald-100/90">
                    Cleared {lastResetSummary.deletedTournaments} matches · {lastResetSummary.deletedPointsRows} result rows · {lastResetSummary.deletedTransactions} ledger entries · {lastResetSummary.deletedLeaderboardEntries} leaderboard rows · {lastResetSummary.deletedDemoPlayers} demo players.
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                <div className="flex-1 max-w-xs">
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Type <span className="font-mono font-bold text-rose-300">RESET</span> to confirm
                  </label>
                  <input
                    type="text"
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder="RESET"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-rose-500/35 px-3.5 py-2 text-sm font-mono uppercase text-white focus:outline-none focus:border-rose-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    resettingClientCopy ||
                    resetConfirmText.trim().toUpperCase() !== 'RESET' ||
                    (!resetMatchesAndResults &&
                      !resetWalletsAndTransactions &&
                      !resetLeaderboard &&
                      !resetDemoPlayers)
                  }
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 shrink-0"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{resettingClientCopy ? 'Clearing Sample Data...' : 'Clear Sample Data for Client'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      ) : activeTab === 'banners' && isOwner ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveBanner}
            className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#111113] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {editingBannerId !== null ? 'Edit Promo Banner' : 'Add Promo Banner'}
              </h3>
              {editingBannerId !== null && (
                <button
                  type="button"
                  onClick={resetBannerForm}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Headline Title</label>
              <input
                type="text"
                required
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="e.g. MEGA SUNDAY BR SQUAD"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Subtitle / Callout</label>
              <input
                type="text"
                required
                value={bannerSubtitle}
                onChange={(e) => setBannerSubtitle(e.target.value)}
                placeholder="e.g. Win Big Rewards! Join Now"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Button Label</label>
                <input
                  type="text"
                  maxLength={32}
                  value={bannerButtonLabel}
                  onChange={(e) => setBannerButtonLabel(e.target.value)}
                  placeholder="e.g. Open Link"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Tag Badge</label>
                <input
                  type="text"
                  value={bannerTag}
                  onChange={(e) => setBannerTag(e.target.value)}
                  placeholder="e.g. Weekly Flagship"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Target Link URL (Optional — opens in new tab)
              </label>
              <input
                type="text"
                value={bannerLinkUrl}
                onChange={(e) => setBannerLinkUrl(e.target.value)}
                placeholder="https://t.me/..., https://youtube.com/..., or any website link"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                If provided, clicking the banner or its action button opens this URL in a new browser tab.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Fallback App Section
                </label>
                <input
                  type="text"
                  required
                  list="promo-targets"
                  value={bannerTarget}
                  onChange={(e) => setBannerTarget(e.target.value)}
                  placeholder="Battle Royale, Lone Wolf, Referrals..."
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                />
                <datalist id="promo-targets">
                  <option value="Battle Royale" />
                  <option value="Clash Squad" />
                  <option value="Lone Wolf" />
                  {customModes.map((cm) => (
                    <option key={cm.id} value={cm.name} />
                  ))}
                  <option value="Free Entry" />
                  <option value="All" />
                  <option value="Referrals" />
                  <option value="Leaderboard" />
                  <option value="Support" />
                </datalist>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Card Theme Preset</label>
                <select
                  value={bannerAccent}
                  onChange={(e) =>
                    setBannerAccent(e.target.value as 'crimson' | 'amber' | 'slate')
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                >
                  <option value="crimson">Royal Purple</option>
                  <option value="amber">Imperial Gold</option>
                  <option value="slate">Obsidian Dark</option>
                </select>
              </div>
            </div>

            <ImagePickerField
              label="Banner Image URL / Upload (Optional — sleek gradient card if blank)"
              value={bannerImageUrl}
              fallbackPreview={ASSETS.heroBanner}
              aspectClass="h-16 w-28"
              onChange={setBannerImageUrl}
            />

            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#050505] px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-white">Active on Player Hero Slider</p>
                <p className="text-[11px] text-zinc-400">
                  Inactive banners stay saved here without appearing to players.
                </p>
              </div>
              <input
                type="checkbox"
                checked={bannerIsActive}
                onChange={(e) => setBannerIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#7C3AED] cursor-pointer shrink-0"
              />
            </label>

            <button
              type="submit"
              disabled={bannerSaving}
              className="w-full min-h-[44px] rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-bold cursor-pointer shadow-[0_6px_18px_rgba(124,58,237,0.3)]"
            >
              {bannerSaving
                ? 'Saving Banner...'
                : editingBannerId !== null
                ? 'Update Banner'
                : 'Publish Promo Banner'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-white">
                Promo Banners ({banners.filter((b) => b.isActive !== false).length} Active /{' '}
                {banners.length} Total)
              </h3>
              <span className="text-[11px] text-zinc-400">
                Use arrows to reorder slider sequence
              </span>
            </div>
            {banners.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#111113] p-6 text-center space-y-1">
                <p className="text-sm font-semibold text-zinc-200">
                  No custom promo banners configured
                </p>
                <p className="text-xs text-zinc-400">
                  Players automatically see a clean default {brand.appName} welcome banner until you publish one.
                </p>
              </div>
            ) : (
              banners.map((b, idx) => {
                const externalLink = getSafeBannerExternalHref(b);
                const isActive = b.isActive !== false;
                const isBusy = bannerBusyId === b.id;

                return (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                      isActive
                        ? 'border-white/15 bg-[#111113]'
                        : 'border-white/10 bg-[#0A0A0D] opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || isBusy || !onReorderBanners}
                          onClick={() => void handleMoveBanner(idx, -1)}
                          aria-label={`Move ${b.title} up`}
                          className="h-6 w-7 rounded-md bg-[#1C1C20] hover:bg-white/15 disabled:opacity-30 border border-white/10 flex items-center justify-center text-zinc-300 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === banners.length - 1 || isBusy || !onReorderBanners}
                          onClick={() => void handleMoveBanner(idx, 1)}
                          aria-label={`Move ${b.title} down`}
                          className="h-6 w-7 rounded-md bg-[#1C1C20] hover:bg-white/15 disabled:opacity-30 border border-white/10 flex items-center justify-center text-zinc-300 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                      <img
                        src={b.imageUrl?.trim() ? b.imageUrl : ASSETS.heroBanner}
                        alt={b.title}
                        className="h-14 w-20 rounded-xl object-cover border border-white/15 shrink-0 pointer-events-none"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono text-zinc-400">#{idx + 1}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                              isActive
                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                : 'bg-zinc-800 border-white/15 text-zinc-400'
                            }`}
                          >
                            {isActive ? 'Active' : 'Inactive'}
                          </span>
                          <span className="text-xs text-zinc-300 font-medium truncate">
                            {b.tag}
                          </span>
                        </div>
                        <h4 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                          {b.title}
                        </h4>
                        <p className="text-xs sm:text-sm text-zinc-400 truncate">{b.subtitle}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="text-violet-300 font-semibold">
                            Btn: {b.buttonLabel?.trim() || (externalLink ? 'Open Link' : b.target)}
                          </span>
                          {externalLink ? (
                            <span className="font-mono text-amber-300 truncate max-w-[260px]">
                              {externalLink}
                            </span>
                          ) : (
                            <span className="text-zinc-400">Section: {b.target}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleBannerActive(b)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          isActive
                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-200'
                            : 'bg-[#1C1C20] hover:bg-white/10 border-white/15 text-zinc-200'
                        }`}
                      >
                        {isActive ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>{isActive ? 'Active' : 'Activate'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBannerId(b.id);
                          setBannerTitle(b.title);
                          setBannerSubtitle(b.subtitle);
                          setBannerTag(b.tag);
                          setBannerTarget(b.target);
                          setBannerLinkUrl(b.linkUrl ?? '');
                          setBannerButtonLabel(b.buttonLabel ?? '');
                          setBannerIsActive(b.isActive !== false);
                          setBannerAccent(b.accent);
                          setBannerImageUrl(b.imageUrl ?? '');
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBannerBusyId(b.id);
                          try {
                            await onDeleteBanner(b.id);
                            if (editingBannerId === b.id) resetBannerForm();
                            flashSuccess('Promo banner removed.');
                          } finally {
                            setBannerBusyId(null);
                          }
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-white/15 border border-white/25 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : activeTab === 'rooms' && canPublishRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredAdminTournaments.length === 0 ? (
            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#111113] p-8 text-center space-y-3">
              <p className="text-sm text-zinc-300">
                No {tournamentModeFilter === 'All' ? '' : `${tournamentModeFilter} `}matches available for room publishing.
              </p>
              {tournamentModeFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setTournamentModeFilter('All')}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold cursor-pointer"
                >
                  Clear Filter
                </button>
              )}
            </div>
          ) : (
          filteredAdminTournaments.map((t) => {
            const isPublished = Boolean(t.roomId && t.roomPassword);
            const isLocked = Boolean(t.roomLocked);
            return (
              <TournamentMatchCard
                key={t.id}
                tournament={t}
                customModes={customModes}
                modeImages={media.modeImages}
                brandEmblemUrl={media.brandEmblemUrl}
                brandName={brand.appName}
                brandShortTag={brand.appShortTag}
                currencySymbol={brand.currencySymbol}
                nowMs={nowMs}
                ariaLabel={`Open room vault and match controls for ${t.title}`}
                onCardClick={() => openMatchControlModal(t, 'rooms')}
                actionLabel={isPublished ? 'Room Vault' : 'Set Room'}
                actionVariant="primary"
                extraMetaRow={
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    <span className="text-zinc-400">
                      #BE-{t.id}
                      {isPublished ? ` · Room ID: ${t.roomId}` : ' · Room Not Set'}
                    </span>
                    <span
                      className={`font-sans font-semibold ${
                        isLocked
                          ? 'text-amber-300'
                          : isPublished
                          ? 'text-emerald-300'
                          : 'text-zinc-400'
                      }`}
                    >
                      {isLocked
                        ? 'Locked · Hidden'
                        : isPublished
                        ? 'Unlocked · Joined Only'
                        : 'Waiting Release'}
                    </span>
                  </div>
                }
              />
            );
          })
          )}
        </div>
      ) : activeTab === 'winners' && isOwner ? (
        <div className="space-y-6">
          {/* Staff Submitted Match Results Pending Owner Payout */}
          {pendingReviewMatches.length > 0 && (
            <section className="rounded-2xl border border-white/30 bg-[#111113] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    Staff Match Result Submissions ({pendingReviewMatches.length})
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Review Staff-submitted placements below and finalize winner Brutal Coins payout.
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {pendingReviewMatches.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-white/15 bg-[#050505] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span>#{m.id} · {m.title}</span>
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-200">
                          (<BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" /> {m.prizePool} BC Prize Pool)
                        </span>
                      </p>
                      <p className="text-xs text-zinc-300">{m.pendingWinnerSummary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkedTournamentId(String(m.id));
                        setWinnerSummary(m.pendingWinnerSummary ?? '');
                        setAdjustReason(`Prize payout — ${m.title}`);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold shrink-0 cursor-pointer"
                    >
                      Load for Final Payout
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Deposit & Withdrawal Requests Queue */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Deposit & Withdrawal Requests ({walletRequests.length})
                </h3>
                <p className="text-xs text-zinc-400">
                  Verify UTR numbers to approve deposits, or confirm payouts & auto-refund rejected withdrawals.
                </p>
              </div>
            </div>

            {walletRequests.length === 0 ? (
              <p className="text-sm text-zinc-400">No player deposit or withdrawal requests yet.</p>
            ) : (
              <div className="space-y-3">
                {walletRequests.map((wr) => (
                  <div
                    key={wr.id}
                    className="rounded-xl border border-white/15 bg-[#050505] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white flex items-center gap-1.5 flex-wrap">
                          <span>#{wr.id} · {wr.requestType === 'deposit' ? 'Add Brutal Coins' : 'Withdrawal'}</span>
                          <span className="font-mono tabular-nums inline-flex items-center gap-1">
                            (<BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
                            {wr.amount} BC)
                          </span>
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {wr.userIgn} (UID {wr.userUid}) · {wr.method} ·{' '}
                          <span className="font-mono text-zinc-200">{wr.accountDetail}</span> ·{' '}
                          {formatMatchTime(wr.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                          wr.status === 'Approved'
                            ? 'bg-white text-black border-white'
                            : wr.status === 'Rejected'
                            ? 'bg-[#18181B] text-zinc-400 border-white/20'
                            : 'bg-[#1C1C20] text-white border-white/40'
                        }`}
                      >
                        {wr.status}
                      </span>
                    </div>

                    {wr.screenshotUrl && (
                      <div className="flex items-center gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-2.5">
                        <button
                          type="button"
                          onClick={() => setPreviewProofRequest(wr)}
                          className="h-12 w-12 rounded-lg overflow-hidden border border-white/20 bg-black shrink-0 cursor-pointer"
                        >
                          <img
                            src={wr.screenshotUrl}
                            alt={`Deposit proof #${wr.id}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white">
                            Transaction Screenshot Attached
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            UTR / Ref: {wr.accountDetail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewProofRequest(wr)}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>View Proof</span>
                        </button>
                      </div>
                    )}

                    {wr.status === 'Pending' ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={requestNotes[wr.id] ?? ''}
                          onChange={(e) =>
                            setRequestNotes((p) => ({ ...p, [wr.id]: e.target.value }))
                          }
                          placeholder="Optional Owner note / payout txn ID..."
                          className="flex-1 min-h-[40px] rounded-xl bg-[#111113] border border-white/15 px-3 py-1.5 text-xs text-white"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleResolveRequest(wr, 'approve')}
                            className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer active:scale-95"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveRequest(wr, 'reject')}
                            className="min-h-[40px] px-4 rounded-xl bg-[#1C1C20] hover:bg-white/15 border border-white/25 text-white text-xs font-bold cursor-pointer active:scale-95"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      wr.adminNote && (
                        <p className="text-xs text-zinc-400">Note: {wr.adminNote}</p>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleWalletSubmit}
              className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#111113] p-5 space-y-4"
            >
              <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <BrutalCoinIcon className="h-5 w-5 shrink-0" />
                <span>Declare Match Winner & Adjust Brutal Coins</span>
              </h3>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Select Player Account
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.ign} (UID {u.uid}) — {u.walletBalance} BC
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Brutal Coins (+/- BC)
                  </label>
                  <input
                    type="number"
                    required
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="e.g. 1000 or -100"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Link Match (Optional)
                  </label>
                  <select
                    value={linkedTournamentId}
                    onChange={(e) => setLinkedTournamentId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  >
                    <option value="">General Adjustment</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        #{t.id} · {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Ledger Reason Note
                </label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. 1st Place Booyah Reward — Bermuda Showdown"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                />
              </div>

              {linkedTournamentId && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Match Winner Summary (Marks Match Completed)
                  </label>
                  <input
                    type="text"
                    value={winnerSummary}
                    onChange={(e) => setWinnerSummary(e.target.value)}
                    placeholder="e.g. 1st: BE丨VIPER_99 (+1000 BC)"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold cursor-pointer"
              >
                Credit / Adjust Wallet Ledger
              </button>
            </form>

            <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#111113] p-5 space-y-4">
              <h3 className="font-display text-xl font-bold text-white">Registered Accounts</h3>
              <div className="divide-y divide-white/10 max-h-[380px] overflow-y-auto pr-1">
                {users.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {u.ign}{' '}
                        <span className="text-xs font-normal text-zinc-400">({u.fullName})</span>
                      </p>
                      <p className="text-xs font-mono text-zinc-400 tabular-nums">
                        UID {u.uid} · {u.role.toUpperCase()}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-white tabular-nums shrink-0 inline-flex items-center gap-1.5">
                      <BrutalCoinIcon className="h-4 w-4 shrink-0" />
                      <span>{u.walletBalance.toLocaleString()} BC</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'staff' && isOwner ? (
        <div className="space-y-6">
          {onUpdateOwnerCredentials && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                if (ownerNewPassword && ownerNewPassword !== ownerConfirmPassword) {
                  setError('New password and confirmation password do not match.');
                  return;
                }
                if (
                  !ownerNewPassword.trim() &&
                  ownerNewIdentifier.trim().toLowerCase() === currentUser.identifier.toLowerCase()
                ) {
                  setError('Enter a new Super Admin login email/username or a new password.');
                  return;
                }
                setSavingOwnerCreds(true);
                try {
                  await onUpdateOwnerCredentials({
                    currentPassword: ownerCurrPassword,
                    newIdentifier: ownerNewIdentifier.trim() || undefined,
                    newPassword: ownerNewPassword.trim() || undefined,
                  });
                  setOwnerCurrPassword('');
                  setOwnerNewPassword('');
                  setOwnerConfirmPassword('');
                  flashSuccess('Super Admin login credentials updated.');
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Failed to update Super Admin login credentials.'
                  );
                } finally {
                  setSavingOwnerCreds(false);
                }
              }}
              className="rounded-2xl border border-amber-400/30 bg-[#111113] p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-amber-300 shrink-0" />
                  <div>
                    <h3 className="font-display text-xl font-bold text-white">
                      Super Admin Access Credentials
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Update the client organizer&apos;s Super Admin login email/username or password.
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-amber-200 px-2.5 py-1 rounded-lg border border-amber-400/30 bg-[#050505] self-start sm:self-auto">
                  {currentUser.identifier}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={ownerCurrPassword}
                    onChange={(e) => setOwnerCurrPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">
                    Super Admin Email / Username
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerNewIdentifier}
                    onChange={(e) => setOwnerNewIdentifier(e.target.value)}
                    placeholder="admin@brutalera.gg"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">
                    New Password (Optional)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={ownerNewPassword}
                    onChange={(e) => setOwnerNewPassword(e.target.value)}
                    placeholder="Min 6 chars (leave blank to keep)"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={ownerConfirmPassword}
                    onChange={(e) => setOwnerConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingOwnerCreds}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-sm font-bold cursor-pointer active:scale-95"
                >
                  {savingOwnerCreds ? 'Updating Credentials...' : 'Save Super Admin Credentials'}
                </button>
              </div>
            </form>
          )}

          {onUpdatePlatformRecoveryKey && (
            <div className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-violet-300 shrink-0" />
                  <div>
                    <h3 className="font-display text-xl font-bold text-white">
                      Platform Emergency Recovery Key
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Allows the platform owner to recover a locked-out Super Admin account from the Login screen.
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border self-start sm:self-auto ${
                    recoveryStatus?.configured
                      ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                      : 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  {recoveryStatus?.source === 'env'
                    ? 'Protected by Server Secret'
                    : recoveryStatus?.configured
                    ? 'Master Key Configured'
                    : 'Not Configured Yet'}
                </span>
              </div>

              {recoveryStatus?.source === 'env' ? (
                <p className="text-xs text-zinc-300 rounded-xl bg-[#050505] border border-white/10 px-3.5 py-2.5">
                  Recovery access is locked to the server&apos;s <span className="font-mono text-white">PLATFORM_RECOVERY_KEY</span> secret environment variable. Update it in your hosting environment settings if you need to rotate it.
                </p>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError(null);
                    if (recoveryNewKey.trim().length < 8) {
                      setError('Platform recovery key must be at least 8 characters.');
                      return;
                    }
                    if (recoveryNewKey !== recoveryConfirmKey) {
                      setError('Recovery key and confirmation do not match.');
                      return;
                    }
                    setSavingRecoveryKey(true);
                    try {
                      await onUpdatePlatformRecoveryKey({
                        currentPassword: recoveryCurrPassword,
                        newRecoveryKey: recoveryNewKey.trim(),
                      });
                      setRecoveryCurrPassword('');
                      setRecoveryNewKey('');
                      setRecoveryConfirmKey('');
                      flashSuccess('Platform emergency recovery key saved.');
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : 'Failed to update platform recovery key.'
                      );
                    } finally {
                      setSavingRecoveryKey(false);
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">
                        Current Super Admin Password
                      </label>
                      <input
                        type="password"
                        required
                        value={recoveryCurrPassword}
                        onChange={(e) => setRecoveryCurrPassword(e.target.value)}
                        placeholder="Verify current password"
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">
                        New Recovery Master Key
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recoveryNewKey}
                        onChange={(e) => setRecoveryNewKey(e.target.value)}
                        placeholder="Min 8 chars (store safely)"
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">
                        Confirm Recovery Master Key
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recoveryConfirmKey}
                        onChange={(e) => setRecoveryConfirmKey(e.target.value)}
                        placeholder="Repeat recovery key"
                        className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingRecoveryKey}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer active:scale-95"
                    >
                      {savingRecoveryKey
                        ? 'Saving Key...'
                        : recoveryStatus?.configured
                        ? 'Rotate Recovery Key'
                        : 'Set Platform Recovery Key'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create Staff Account Form */}
            <form
              onSubmit={handleCreateStaffSubmit}
              className="lg:col-span-5 rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-white" />
                <h3 className="font-display text-xl font-bold text-white">Create Staff Account</h3>
              </div>
              <p className="text-xs text-zinc-400">
                Staff members can operate live matches (Room ID/Pass, Upcoming/Live status, roster moderation, draft scores, and support tickets) without match creation, wallets, promo banners, or Super Admin settings.
              </p>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Staff Full Name</label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Kabir Sharma"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Email or Username</label>
                  <input
                    type="text"
                    required
                    value={staffIdentifier}
                    onChange={(e) => setStaffIdentifier(e.target.value)}
                    placeholder="staff2@brutalera.gg"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Temporary Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Marshal IGN (Optional)
                </label>
                <input
                  type="text"
                  value={staffIgn}
                  onChange={(e) => setStaffIgn(e.target.value)}
                  placeholder="e.g. BE丨STAFF_KABIR"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-xs font-semibold text-zinc-300">Granular Staff Permissions</p>
                <div className="space-y-2 rounded-xl bg-[#050505] border border-white/10 p-3">
                  {PERMISSION_OPTIONS.map((opt) => (
                    <label
                      key={opt.key}
                      className="flex items-center justify-between gap-3 text-xs text-zinc-200 cursor-pointer py-1"
                    >
                      <span>{opt.label}</span>
                      <input
                        type="checkbox"
                        checked={staffPerms[opt.key]}
                        onChange={(e) =>
                          setStaffPerms((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-white"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold cursor-pointer active:scale-[0.99]"
              >
                Add Staff Moderator
              </button>
            </form>

            {/* Staff Members List & Instant Ban/Suspend */}
            <div className="lg:col-span-7 space-y-3">
              <h3 className="font-display text-xl font-bold text-white">
                Staff / Moderator Team ({staffMembers.length})
              </h3>

              {staffMembers.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#111113] p-6 text-sm text-zinc-400">
                  No staff accounts created yet.
                </div>
              ) : (
                staffMembers.map((member) => (
                  <div
                    key={member.id}
                    className={`rounded-2xl border p-4 space-y-4 ${
                      member.isSuspended
                        ? 'border-white/40 bg-[#18181B]'
                        : 'border-white/15 bg-[#111113]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-xl font-bold text-white truncate">
                            {member.fullName}
                          </p>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                              member.isSuspended
                                ? 'bg-[#050505] text-zinc-300 border-white/35'
                                : 'bg-white text-black border-white'
                            }`}
                          >
                            {member.isSuspended ? 'SUSPENDED / BANNED' : 'ACTIVE STAFF'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-zinc-400 mt-0.5 truncate">
                          {member.identifier} · {member.ign}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onResetStaffPassword && (
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              if (resettingStaffId === member.id) {
                                setResettingStaffId(null);
                                setStaffResetPassword('');
                                setStaffResetConfirm('');
                              } else {
                                setResettingStaffId(member.id);
                                setStaffResetPassword('');
                                setStaffResetConfirm('');
                              }
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 border ${
                              resettingStaffId === member.id
                                ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                                : 'bg-[#050505] hover:bg-white/10 border-white/25 text-zinc-200'
                            }`}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Reset Password</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateStaff(member.id, { isSuspended: !member.isSuspended });
                            flashSuccess(
                              member.isSuspended
                                ? `Restored Staff access for ${member.fullName}.`
                                : `Suspended ${member.fullName} and revoked active sessions.`
                            );
                          }}
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                            member.isSuspended
                              ? 'bg-white hover:bg-zinc-200 text-black'
                              : 'bg-[#050505] hover:bg-white/10 border border-white/30 text-white'
                          }`}
                        >
                          {member.isSuspended ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restore Staff</span>
                            </>
                          ) : (
                            <>
                              <Ban className="h-3.5 w-3.5" />
                              <span>Ban / Suspend</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteStaff(member.id);
                            flashSuccess(`Removed Staff account ${member.fullName}.`);
                          }}
                          aria-label={`Remove staff ${member.fullName}`}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#050505] hover:bg-white/10 border border-white/20 text-xs font-semibold text-zinc-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    {onResetStaffPassword && resettingStaffId === member.id && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setError(null);
                          if (staffResetPassword.trim().length < 6) {
                            setError('Staff password must be at least 6 characters.');
                            return;
                          }
                          if (staffResetPassword !== staffResetConfirm) {
                            setError('Staff password and confirmation do not match.');
                            return;
                          }
                          setSavingStaffResetId(member.id);
                          try {
                            await onResetStaffPassword(member.id, staffResetPassword.trim());
                            setResettingStaffId(null);
                            setStaffResetPassword('');
                            setStaffResetConfirm('');
                            flashSuccess(
                              `Updated password for ${member.fullName} and signed out active sessions.`
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to reset staff password.'
                            );
                          } finally {
                            setSavingStaffResetId(null);
                          }
                        }}
                        className="rounded-xl border border-amber-400/35 bg-[#050505] p-3.5 space-y-3"
                      >
                        <p className="text-xs font-semibold text-amber-200">
                          Set New Password for {member.fullName} ({member.identifier})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={staffResetPassword}
                            onChange={(e) => setStaffResetPassword(e.target.value)}
                            placeholder="New password (min 6 chars)"
                            className="w-full min-h-[40px] rounded-xl bg-[#111113] border border-white/15 px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={staffResetConfirm}
                            onChange={(e) => setStaffResetConfirm(e.target.value)}
                            placeholder="Confirm new password"
                            className="w-full min-h-[40px] rounded-xl bg-[#111113] border border-white/15 px-3 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResettingStaffId(null);
                              setStaffResetPassword('');
                              setStaffResetConfirm('');
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg border border-white/15 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingStaffResetId === member.id}
                            className="min-h-[36px] px-3.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-xs font-bold cursor-pointer"
                          >
                            {savingStaffResetId === member.id ? 'Saving...' : 'Save New Password'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Live Permission Toggles */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10">
                      {PERMISSION_OPTIONS.map((opt) => {
                        const enabled = member.staffPermissions[opt.key];
                        return (
                          <label
                            key={opt.key}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-xs text-zinc-200 cursor-pointer"
                          >
                            <span>{opt.label}</span>
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={async (e) => {
                                await onUpdateStaff(member.id, {
                                  permissions: { [opt.key]: e.target.checked },
                                });
                                flashSuccess(`Updated ${opt.label} for ${member.fullName}.`);
                              }}
                              className="h-4 w-4 accent-white"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Staff Activity Audit Log */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-white" />
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    Staff & Owner Activity Audit Log
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Immutable record of Room ID drops, roster removals, match edits, and staff changes.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                Last {auditLogs.length} events
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <p className="text-sm text-zinc-400">No activity recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/10 max-h-[340px] overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono text-[10px] uppercase ${
                            log.actorRole === 'owner'
                              ? 'bg-white text-black border-white font-bold'
                              : 'bg-[#1C1C20] text-zinc-200 border-white/25'
                          }`}
                        >
                          {log.actorRole}
                        </span>
                        <span className="font-semibold text-white">{log.action}</span>
                        <span className="text-zinc-500">by {log.actorName}</span>
                      </div>
                      <p className="text-xs text-zinc-300">{log.details}</p>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                      {formatRelativeTime(log.createdAt)} · {formatMatchTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'referrals' && isOwner ? (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSignupBonus}
            className="rounded-2xl border border-amber-400/30 bg-[#111113] p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-amber-400/40 flex items-center justify-center shrink-0">
                  <BrutalCoinIcon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    New Player Sign-up Bonus (Super Admin Control)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Control how many {brand.currencyName} ({brand.currencySymbol}) a brand-new player receives automatically upon registration. Keep at 0 {brand.currencySymbol} to disable free sign-up coins.
                  </p>
                </div>
              </div>
              <span
                className={`self-start sm:self-center shrink-0 rounded-lg border px-3 py-1.5 text-xs font-mono font-bold ${
                  Math.max(0, Math.trunc(Number(media.signupBonusBc ?? 0))) > 0
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/15 bg-black/50 text-zinc-300'
                }`}
              >
                Live: {Math.max(0, Math.trunc(Number(media.signupBonusBc ?? 0))).toLocaleString()}{' '}
                {brand.currencySymbol}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5 space-y-2">
                <label className="block text-xs font-semibold text-zinc-200">
                  Sign-up Welcome Bonus ({brand.currencySymbol})
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <BrutalCoinIcon className="h-4 w-4" />
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={signupBonusDraft}
                    onChange={(e) =>
                      setSignupBonusDraft(
                        Math.max(0, Math.min(100_000, Math.trunc(Number(e.target.value) || 0)))
                      )
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 pl-10 pr-12 py-2 text-sm font-mono font-bold text-white tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                    {brand.currencySymbol}
                  </span>
                </div>
              </div>

              <div className="md:col-span-5 flex flex-wrap gap-2">
                {[0, 50, 100, 250, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSignupBonusDraft(preset)}
                    className={`min-h-[38px] px-3 rounded-lg border text-xs font-mono font-semibold cursor-pointer transition-colors ${
                      signupBonusDraft === preset
                        ? 'bg-amber-400 text-black border-amber-400 font-bold'
                        : 'bg-[#050505] text-zinc-300 border-white/15 hover:border-white/35'
                    }`}
                  >
                    {preset === 0 ? `0 ${brand.currencySymbol} (Off)` : `+${preset} ${brand.currencySymbol}`}
                  </button>
                ))}
              </div>

              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSignupBonus || !onUpdateSignupBonus}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-xs sm:text-sm font-bold cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  {savingSignupBonus ? 'Saving...' : 'Save Bonus'}
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-white/15 bg-[#111113] p-4">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">Total Invites</p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {referralStats?.totalReferrals ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#111113] p-4">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">Completed</p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {referralStats?.completedReferrals ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#111113] p-4">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                Pending Qualification
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-zinc-300 tabular-nums">
                {referralStats?.pendingReferrals ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-400/25 bg-[#111113] p-4">
              <p className="text-[11px] uppercase tracking-wider text-amber-300/90">
                Total BC Distributed
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums inline-flex items-center gap-1.5">
                <BrutalCoinIcon className="h-5 w-5 shrink-0" />
                <span>{(referralStats?.totalDistributedBc ?? 0).toLocaleString()} BC</span>
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSaveReferralSettings}
            className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Gift className="h-5 w-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    Refer & Earn Program Control
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Zero-upfront-risk rules: Brutal Coins unlock strictly after the invited player completes your chosen qualifying action.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={refDraft.enabled}
                onClick={() => setRefDraft((p) => ({ ...p, enabled: !p.enabled }))}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2.5 shrink-0 cursor-pointer transition-all active:scale-95 ${
                  refDraft.enabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#050505] text-zinc-400 border-white/20'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    refDraft.enabled ? 'bg-black' : 'bg-zinc-600'
                  }`}
                />
                <span>{refDraft.enabled ? 'Program ACTIVE' : 'Program PAUSED'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="rounded-xl border border-white/10 bg-[#050505] p-4 space-y-3">
                <label className="block text-xs font-semibold text-zinc-200">
                  Referrer Reward (BC) — Credited to Inviter
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <BrutalCoinIcon className="h-4 w-4" />
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={refDraft.rewardAmount}
                    onChange={(e) =>
                      setRefDraft((p) => ({
                        ...p,
                        rewardAmount: Math.max(0, Math.min(10000, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-10 pr-12 py-2 text-sm font-mono font-bold text-white tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                    BC
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[0, 50, 100, 250].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRefDraft((p) => ({ ...p, rewardAmount: preset }))}
                      className={`min-h-[34px] px-3 rounded-lg border text-xs font-mono font-semibold cursor-pointer transition-colors ${
                        refDraft.rewardAmount === preset
                          ? 'bg-white text-black border-white'
                          : 'bg-[#111113] text-zinc-300 border-white/15 hover:border-white/35'
                      }`}
                    >
                      {preset} BC
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#050505] p-4 space-y-3">
                <label className="block text-xs font-semibold text-zinc-200">
                  Invited Friend Bonus (BC) — Unlocked on Qualification
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <BrutalCoinIcon className="h-4 w-4" />
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={refDraft.refereeBonusAmount}
                    onChange={(e) =>
                      setRefDraft((p) => ({
                        ...p,
                        refereeBonusAmount: Math.max(
                          0,
                          Math.min(10000, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-10 pr-12 py-2 text-sm font-mono font-bold text-white tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                    BC
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[0, 25, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRefDraft((p) => ({ ...p, refereeBonusAmount: preset }))}
                      className={`min-h-[34px] px-3 rounded-lg border text-xs font-mono font-semibold cursor-pointer transition-colors ${
                        refDraft.refereeBonusAmount === preset
                          ? 'bg-white text-black border-white'
                          : 'bg-[#111113] text-zinc-300 border-white/15 hover:border-white/35'
                      }`}
                    >
                      {preset} BC
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-zinc-200">
                Qualifying Action Rule (Zero-Free-Lunch Guard)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: 'first_match',
                      title: 'Joins 1st Tournament Match',
                      desc: 'Recommended. Friend must enter any active lobby before BC unlocks.',
                    },
                    {
                      id: 'paid_match',
                      title: 'Joins 1st Paid (BC) Match',
                      desc: 'Strictest guard. Only paid BC entry matches unlock referral payouts.',
                    },
                    {
                      id: 'profile_verified',
                      title: 'Verifies Profile & UID',
                      desc: 'Friend confirms their Free Fire UID & profile details in Settings.',
                    },
                  ] as { id: ReferralQualifyingRule; title: string; desc: string }[]
                ).map((rule) => {
                  const selected = refDraft.qualifyingRule === rule.id;
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => setRefDraft((p) => ({ ...p, qualifyingRule: rule.id }))}
                      className={`text-left rounded-xl border p-4 transition-all cursor-pointer active:scale-[0.99] ${
                        selected
                          ? 'bg-white text-black border-white'
                          : 'bg-[#050505] text-zinc-200 border-white/15 hover:border-white/35'
                      }`}
                    >
                      <p className="text-sm font-bold">{rule.title}</p>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          selected ? 'text-zinc-700' : 'text-zinc-400'
                        }`}
                      >
                        {rule.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
              <p className="text-xs text-zinc-400">
                Set either reward to <span className="font-mono text-white">0 BC</span> anytime, or pause the program with the switch above.
              </p>
              <button
                type="submit"
                disabled={savingReferral}
                className="min-h-[44px] px-6 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-bold cursor-pointer active:scale-95 shrink-0"
              >
                {savingReferral ? 'Saving...' : 'Save Referral Rules'}
              </button>
            </div>
          </form>

          {/* Manual Custom Reward / Grant Brutal Coins (Owner Only) */}
          <form
            onSubmit={handleGrantReferralSubmit}
            className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-white text-black flex items-center justify-center shrink-0">
                  <Send className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    Manual Custom Reward / Grant Coins
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Pick any player by name, IGN, or UID and credit custom Brutal Coins immediately with a reason note.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  Search &amp; Select Player (IGN / Name / UID)
                </label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={grantSearch}
                    onChange={(e) => setGrantSearch(e.target.value)}
                    placeholder="Filter by IGN, name, or UID..."
                    className="w-full min-h-[40px] rounded-xl bg-[#050505] border border-white/15 pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                  />
                </div>
                <select
                  value={grantUserId}
                  onChange={(e) => setGrantUserId(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-xs text-white"
                >
                  {filteredGrantUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.ign} ({u.fullName}) · UID {u.uid} · {u.walletBalance} BC
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  Custom Amount (BC)
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <BrutalCoinIcon className="h-4 w-4" />
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={grantAmount}
                    onChange={(e) => setGrantAmount(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 pl-10 pr-10 py-2 text-sm font-mono font-bold text-white tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                    BC
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[50, 100, 250, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setGrantAmount(String(amt))}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#050505] hover:bg-[#1C1C20] border border-white/15 text-[11px] font-mono text-zinc-200 cursor-pointer"
                    >
                      +{amt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-4 space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  Reward Reason Note
                </label>
                <input
                  type="text"
                  required
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="e.g. Special Referral Bonus"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-xs text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {['Special Referral Bonus', 'Event Reward', 'Top Inviter Bonus'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setGrantReason(tag)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#050505] hover:bg-[#1C1C20] border border-white/15 text-[11px] text-zinc-300 cursor-pointer"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={grantingCoins || filteredGrantUsers.length === 0}
                className="min-h-[44px] px-6 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-bold cursor-pointer active:scale-95"
              >
                {grantingCoins ? 'Sending Coins...' : 'Send Custom BC Reward'}
              </button>
            </div>
          </form>

          {/* Referral Records & Owner Approvals Queue */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Referral Records &amp; Approvals ({adminReferrals.length})
                </h3>
                <p className="text-xs text-zinc-400">
                  Approve pending invites with custom BC overrides, reject abuse, or send an extra bonus to the referrer.
                </p>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(['all', 'pending', 'completed', 'rejected'] as const).map((statusTab) => (
                  <button
                    key={statusTab}
                    type="button"
                    onClick={() => setRefFilter(statusTab)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold capitalize cursor-pointer whitespace-nowrap ${
                      refFilter === statusTab
                        ? 'bg-white text-black'
                        : 'bg-[#050505] text-zinc-400 border border-white/15 hover:text-white'
                    }`}
                  >
                    {statusTab}
                  </button>
                ))}
              </div>
            </div>

            {filteredAdminReferrals.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#050505] p-6 text-xs text-zinc-400 text-center">
                No referral records match this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredAdminReferrals.map((rec) => {
                  const override = refOverrides[rec.id] ?? {
                    rewardAmount: String(rec.rewardAmount),
                    refereeBonusAmount: String(rec.refereeBonusAmount),
                  };
                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-white/15 bg-[#050505] p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-zinc-400">#{rec.id}</span>
                            <span className="font-bold text-white">{rec.referrerIgn}</span>
                            <span className="text-zinc-500">invited</span>
                            <span className="font-bold text-white">{rec.referredIgn}</span>
                            <span className="font-mono text-zinc-400">(UID {rec.referredUid})</span>
                          </div>
                          <p className="text-[11px] font-mono text-zinc-500">
                            Code {rec.referralCode} · Rule: {rec.qualifyingRule} ·{' '}
                            {formatMatchTime(rec.createdAt)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-bold uppercase px-2.5 py-1 rounded-lg border ${
                              rec.status === 'completed'
                                ? 'bg-white text-black border-white'
                                : rec.status === 'rejected'
                                ? 'bg-[#18181B] text-zinc-400 border-white/15'
                                : 'bg-[#18181B] text-amber-300 border-amber-400/35'
                            }`}
                          >
                            {rec.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setGrantUserId(rec.referrerId);
                              setGrantReason(`Bonus for inviting ${rec.referredIgn}`);
                              flashSuccess(`Selected ${rec.referrerIgn} in Custom Reward form above.`);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#111113] hover:bg-[#1C1C20] border border-white/20 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Grant Bonus
                          </button>
                        </div>
                      </div>

                      {rec.status === 'pending' ? (
                        <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                          <div className="grid grid-cols-2 gap-2.5 flex-1">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">
                                Referrer Payout (BC)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                value={override.rewardAmount}
                                onChange={(e) =>
                                  setRefOverrides((prev) => ({
                                    ...prev,
                                    [rec.id]: { ...override, rewardAmount: e.target.value },
                                  }))
                                }
                                className="w-full min-h-[38px] rounded-lg bg-[#111113] border border-white/15 px-3 py-1 text-xs font-mono text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">
                                Friend Bonus (BC)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                value={override.refereeBonusAmount}
                                onChange={(e) =>
                                  setRefOverrides((prev) => ({
                                    ...prev,
                                    [rec.id]: { ...override, refereeBonusAmount: e.target.value },
                                  }))
                                }
                                className="w-full min-h-[38px] rounded-lg bg-[#111113] border border-white/15 px-3 py-1 text-xs font-mono text-white"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleResolveRefRecord(rec, 'approve')}
                              className="min-h-[38px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer"
                            >
                              Approve &amp; Credit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResolveRefRecord(rec, 'reject')}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#18181B] hover:bg-white/15 border border-white/25 text-xs font-semibold text-zinc-200 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-400">
                          <span>Referrer: {rec.rewardAmount} BC</span>
                          <span>·</span>
                          <span>Friend: {rec.refereeBonusAmount} BC</span>
                          {rec.completedAt && (
                            <>
                              <span>·</span>
                              <span>Resolved {formatMatchTime(rec.completedAt)}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'leaderboard' && (isOwner || canSubmitResults) ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveLbEntry}
            className="lg:col-span-5 rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {lbEditingId !== null ? 'Edit Leaderboard Entry' : 'Add / Update Ranking'}
              </h3>
              {lbEditingId !== null && (
                <button
                  type="button"
                  onClick={resetLbForm}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Category</label>
                <select
                  value={lbCategory}
                  onChange={(e) => setLbCategory(e.target.value as LeaderboardCategory)}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
                >
                  <option value="Weekly">Weekly</option>
                  <option value="Solo BR">Solo BR</option>
                  <option value="Squad">Squad</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Link Registered User (Optional)
                </label>
                <select
                  value={lbUserId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLbUserId(nextId);
                    const matched = users.find((u) => String(u.id) === nextId);
                    if (matched) {
                      setLbPlayerName(matched.fullName);
                      setLbIgn(matched.ign);
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-xs text-white"
                >
                  <option value="">Manual Entry (Unlinked)</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.ign} ({u.fullName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Free Fire IGN</label>
                <input
                  type="text"
                  required
                  value={lbIgn}
                  onChange={(e) => setLbIgn(e.target.value)}
                  placeholder="e.g. BE丨VIPER_99"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Player Name</label>
                <input
                  type="text"
                  required
                  value={lbPlayerName}
                  onChange={(e) => setLbPlayerName(e.target.value)}
                  placeholder="e.g. Aarav Verma"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Team / Clan Name</label>
              <input
                type="text"
                value={lbTeamName}
                onChange={(e) => setLbTeamName(e.target.value)}
                placeholder="e.g. Squad Kaze"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Wins</label>
                <input
                  type="number"
                  min={0}
                  value={lbWins}
                  onChange={(e) => setLbWins(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Kills</label>
                <input
                  type="number"
                  min={0}
                  value={lbKills}
                  onChange={(e) => setLbKills(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Points</label>
                <input
                  type="number"
                  min={0}
                  value={lbPoints}
                  onChange={(e) => setLbPoints(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">BC Earned</label>
                <input
                  type="number"
                  min={0}
                  value={lbBcEarned}
                  onChange={(e) => setLbBcEarned(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-sm font-mono text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingLb}
              className="w-full min-h-[44px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-bold cursor-pointer"
            >
              {savingLb ? 'Saving...' : lbEditingId !== null ? 'Update Entry' : 'Add to Leaderboard'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(['Weekly', 'Solo BR', 'Squad'] as LeaderboardCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLbTabCategory(cat)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                      lbTabCategory === cat
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#111113] text-zinc-400 border border-white/15 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {isOwner && onResetLeaderboard && (
                <button
                  type="button"
                  onClick={async () => {
                    await onResetLeaderboard(lbTabCategory);
                    flashSuccess(`Cleared ${lbTabCategory} leaderboard for the new season.`);
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#18181B] hover:bg-white/15 border border-white/25 text-xs font-semibold text-zinc-200 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  Reset {lbTabCategory}
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={lbSearch}
                onChange={(e) => setLbSearch(e.target.value)}
                placeholder={`Filter ${lbTabCategory} rankings (${visibleAdminLbEntries.length} shown)...`}
                className="w-full min-h-[40px] rounded-xl bg-[#050505] border border-white/15 pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
              />
            </div>

            {visibleAdminLbEntries.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#111113] p-6 text-xs text-zinc-400">
                No entries match in {lbTabCategory}. Add players using the form.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                {visibleAdminLbEntries.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-white/15 bg-[#111113] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-white">#{idx + 1}</span>
                        <span className="font-bold text-white truncate">{entry.ign}</span>
                        {entry.teamName && (
                          <span className="text-zinc-400 truncate">· {entry.teamName}</span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-zinc-400 tabular-nums">
                        {entry.wins}W · {entry.kills}K · {entry.points} pts ·{' '}
                        {entry.bcEarned.toLocaleString()} BC
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setLbEditingId(entry.id);
                          setLbCategory(entry.category);
                          setLbUserId(entry.userId ? String(entry.userId) : '');
                          setLbPlayerName(entry.playerName);
                          setLbIgn(entry.ign);
                          setLbTeamName(entry.teamName);
                          setLbWins(String(entry.wins));
                          setLbKills(String(entry.kills));
                          setLbPoints(String(entry.points));
                          setLbBcEarned(String(entry.bcEarned));
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer"
                      >
                        Edit
                      </button>
                      {onDeleteLeaderboard && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteLeaderboard(entry.id);
                            flashSuccess(`Removed ${entry.ign} from ${entry.category}.`);
                          }}
                          className="min-h-[36px] px-3 rounded-xl bg-[#18181B] hover:bg-white/15 border border-white/25 text-xs font-semibold text-zinc-200 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'tickets' && canManageTickets ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xl font-bold text-white">
                Player Support Tickets ({tickets.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Respond to dispute, room, and payment inquiries from players.
              </p>
            </div>
          </div>

          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#111113] p-8 text-center text-sm text-zinc-400">
              No support tickets submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((tk) => {
                const replyVal = ticketReplies[tk.id] ?? tk.adminReply ?? '';
                const statusVal = ticketStatuses[tk.id] ?? tk.status;
                return (
                  <div
                    key={tk.id}
                    className="rounded-2xl border border-white/15 bg-[#111113] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-white">#{tk.id}</span>
                        <span className="px-2 py-0.5 rounded bg-[#1C1C20] border border-white/15 text-zinc-200 font-semibold">
                          {tk.category}
                        </span>
                        {tk.matchId && (
                          <span className="font-mono text-violet-300">Match {tk.matchId}</span>
                        )}
                        <span className="text-zinc-400">
                          {tk.userIgn} (UID {tk.userUid})
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-md border ${
                          tk.status === 'Resolved'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                            : tk.status === 'In Review'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                            : 'bg-[#1C1C20] text-white border-white/25'
                        }`}
                      >
                        {tk.status}
                      </span>
                    </div>

                    <p className="text-sm text-zinc-200 bg-[#050505] border border-white/10 rounded-xl p-3">
                      {tk.message}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-7">
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Marshal Reply
                        </label>
                        <input
                          type="text"
                          value={replyVal}
                          onChange={(e) =>
                            setTicketReplies((prev) => ({ ...prev, [tk.id]: e.target.value }))
                          }
                          placeholder="Write reply for player..."
                          className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-zinc-400 mb-1">Status</label>
                        <select
                          value={statusVal}
                          onChange={(e) =>
                            setTicketStatuses((prev) => ({
                              ...prev,
                              [tk.id]: e.target.value as TicketStatus,
                            }))
                          }
                          className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-xs text-white"
                        >
                          <option value="Open">Open</option>
                          <option value="In Review">In Review</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          disabled={savingTicketId === tk.id}
                          onClick={async () => {
                            setSavingTicketId(tk.id);
                            setError(null);
                            try {
                              await onUpdateTicket(tk.id, {
                                status: statusVal,
                                adminReply: replyVal,
                              });
                              flashSuccess(`Updated ticket #${tk.id}.`);
                            } catch (err) {
                              setError(
                                err instanceof Error ? err.message : 'Failed to update ticket.'
                              );
                            } finally {
                              setSavingTicketId(null);
                            }
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-xs font-bold cursor-pointer"
                        >
                          {savingTicketId === tk.id ? 'Saving...' : 'Send Reply'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Match Roster & Kick Modal */}
      {rosterMatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-[#111113] border border-white/15 p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-2xl font-bold text-white">
                Joined Players ({rosterPlayers.length}/{rosterMatch.totalSlots})
              </h3>
              <button
                type="button"
                onClick={() => setRosterMatch(null)}
                className="h-9 w-9 rounded-lg bg-[#1C1C20] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <MatchContextHeader match={rosterMatch} customModes={customModes} />

            {canManagePlayers && (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Removal Reason (Sent to Kicked Player)
                </label>
                <input
                  type="text"
                  value={kickReason}
                  onChange={(e) => setKickReason(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-xs text-white"
                />
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {rosterLoading ? (
                <div className="h-28 rounded-xl bg-[#050505] border border-white/10 animate-pulse" />
              ) : rosterPlayers.length === 0 ? (
                <p className="text-sm text-zinc-400 text-center py-8">
                  No registered players in this lobby yet.
                </p>
              ) : (
                rosterPlayers.map((p) => (
                  <div
                    key={p.registrationId}
                    className="rounded-xl border border-white/10 bg-[#050505] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-[#7C3AED] text-white font-mono font-bold">
                          {formatTeamSlotsLabel(
                            p.slotNumbers,
                            rosterMatch.mode,
                            p.teamNumber,
                            p.slotNumber,
                            p.teamSlot
                          )}
                        </span>
                        <span className="font-semibold text-white truncate">{p.ign}</span>
                        <span className="font-mono text-zinc-400">UID {p.uid}</span>
                      </div>
                      {p.teamName && (
                        <p className="text-xs text-zinc-300">Team: {p.teamName}</p>
                      )}
                      {p.teammates.length > 0 && (
                        <p className="text-[11px] font-mono text-zinc-400">
                          Teammates:{' '}
                          {p.teammates.map((tm) => `${tm.ign} (${tm.uid})`).join(', ')}
                        </p>
                      )}
                    </div>
                    {canManagePlayers && (
                      <button
                        type="button"
                        onClick={() => void handleKickPlayer(p)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-white/15 border border-white/25 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Kick &amp; Refund</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Assign Match MVP Modal */}
      {mvpMatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assign Match MVP"
          onClick={() => setMvpMatch(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4"
        >
          <form
            onSubmit={handleAssignMvpSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#111113] border border-white/20 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                  <Crown className="h-3.5 w-3.5" />
                  <span>Gold Achievement Award</span>
                </p>
                <h3 className="font-display text-2xl font-bold text-white mt-0.5">
                  Assign Match MVP
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMvpMatch(null)}
                aria-label="Close Match MVP modal"
                className="h-9 w-9 rounded-lg bg-[#1C1C20] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <MatchContextHeader match={mvpMatch} customModes={customModes} />

            {mvpMatch.mvpIgn && (
              <div className="rounded-xl border border-amber-400/35 bg-[#0A0906] px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
                <span>
                  Current Match MVP: <strong className="text-white">{mvpMatch.mvpIgn}</strong>
                </span>
                <span className="text-[11px] text-amber-300/80">
                  Selecting a new player replaces this match&apos;s MVP badge
                </span>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-300">
                1. Joined Match Roster (1-Tap Select)
              </p>
              {mvpRosterLoading ? (
                <div className="h-20 rounded-xl bg-[#050505] border border-white/10 animate-pulse" />
              ) : mvpRosterPlayers.length === 0 ? (
                <p className="text-xs text-zinc-400 rounded-xl bg-[#050505] border border-white/10 px-3.5 py-3">
                  No registered slots found for this lobby yet. Pick any registered player below.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {mvpRosterPlayers.map((p) => {
                    const selected = mvpSelectedUserId === p.userId;
                    return (
                      <button
                        key={p.registrationId}
                        type="button"
                        onClick={() => setMvpSelectedUserId(p.userId)}
                        className={`w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-all ${
                          selected
                            ? 'bg-amber-400/15 border-amber-400/60 text-white'
                            : 'bg-[#050505] border-white/10 text-zinc-200 hover:border-white/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {formatTeamSlotsLabel(
                              p.slotNumbers,
                              mvpMatch.mode,
                              p.teamNumber,
                              p.slotNumber,
                              p.teamSlot
                            )}{' '}
                            · {p.ign}
                            {p.teamName ? ` (${p.teamName})` : ''}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            UID {p.uid}
                            {p.teammates.length > 0 ? ` · +${p.teammates.length} teammates` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            selected ? 'text-amber-300' : 'text-zinc-400'
                          }`}
                        >
                          {selected ? 'Selected' : 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <label className="block text-xs font-semibold text-zinc-300">
                2. Or Search All Players (IGN / Name / UID)
              </label>
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mvpSearch}
                  onChange={(e) => setMvpSearch(e.target.value)}
                  placeholder="Search player IGN, name, or Free Fire UID..."
                  className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500"
                />
              </div>
              <select
                value={mvpSelectedUserId ?? ''}
                onChange={(e) => setMvpSelectedUserId(e.target.value ? Number(e.target.value) : null)}
                required
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
              >
                <option value="">Select a player...</option>
                {filteredMvpDirectory.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ign} — {p.fullName} (UID {p.uid})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                Performance Highlight Note (Optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={mvpNote}
                onChange={(e) => setMvpNote(e.target.value)}
                placeholder="e.g. 11 Kills · Clutch 1v3 Booyah"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setMvpMatch(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C1C20] text-sm font-semibold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assigningMvp || !mvpSelectedUserId}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-50 text-sm font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crown className="h-4 w-4" />
                <span>{assigningMvp ? 'Awarding...' : 'Award Match MVP Badge'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Post-Match Prize Pool Distribution & Leaderboard Editor Modal */}
      {pointsMatch && (() => {
        const isBR = isBrScoringFormat(pointsMatch.format, customModes);
        const perKillPrize = isBR ? getPerKillPrize(pointsMatch, customModes) : 0;
        const winPrize = getWinPrize(pointsMatch);
        const prizesLocked = Boolean(pointsMatch.prizesCredited);

        const totalDistributedBc = pointsDraftRows.reduce((sum, r) => {
          const killPart = isBR ? Math.max(0, Number(r.kills) || 0) * perKillPrize : 0;
          const basePart = Math.max(0, Number(r.bcReward) || 0);
          return sum + killPart + basePart;
        }, 0);

        const winnersToCredit = pointsDraftRows
          .map((r, idx) => {
            const killPart = isBR ? Math.max(0, Number(r.kills) || 0) * perKillPrize : 0;
            const totalWon = killPart + Math.max(0, Number(r.bcReward) || 0);
            return {
              rank: Math.max(1, Math.trunc(Number(r.rankOrder) || idx + 1)),
              ign: r.ign.trim() || r.teamName.trim() || `Player #${idx + 1}`,
              slotLabel: r.slotNumber
                ? formatTeamSlotsLabel(
                    r.slotNumbers,
                    pointsMatch.mode,
                    r.teamNumber,
                    r.slotNumber,
                    r.teamSlot
                  )
                : '',
              totalWon,
            };
          })
          .filter((item) => item.totalWon > 0);

        const alreadyAddedUserIds = new Set(
          pointsDraftRows.map((r) => r.userId).filter((id): id is number => Boolean(id))
        );
        const missingRosterCount = pointsJoinedRoster.filter(
          (p) => !alreadyAddedUserIds.has(p.userId)
        ).length;
        const hasRankPrizeTiers =
          isBR && (pointsMatch.prizeTable ?? []).some((r) => !isPerKillTier(r));

        const scrollInputIntoView = (e: React.FocusEvent<HTMLInputElement>) => {
          const target = e.currentTarget;
          window.setTimeout(() => {
            target.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }, 140);
        };

        const statusPillText =
          prizesLocked || pointsMatch.status === 'Completed'
            ? 'COMPLETED'
            : pointsMatch.hasPendingResult
            ? 'RESULT PENDING'
            : 'DRAFT';
        const statusPillClass =
          statusPillText === 'COMPLETED'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
            : statusPillText === 'RESULT PENDING'
            ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
            : 'bg-violet-500/15 text-violet-200 border-violet-400/35';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isBR ? 'Post-Match Prize Editor (BR)' : 'Post-Match Winner & Prize Editor'}
            onClick={() => {
              if (!pointsSaving) setPointsMatch(null);
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4"
          >
            <form
              onSubmit={handleSavePointsTableSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full h-[100dvh] sm:h-auto sm:max-w-5xl sm:max-h-[94vh] flex flex-col rounded-none sm:rounded-2xl bg-[#111113] border-0 sm:border sm:border-white/20 overflow-hidden"
            >
              {/* Slim Fixed Top Bar (stays compact when mobile keyboard opens) */}
              <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-white/15 shrink-0 bg-[#111113] flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!pointsSaving) setPointsMatch(null);
                  }}
                  aria-label="Back to Match Controls"
                  className="min-h-[38px] px-3 rounded-xl bg-[#1C1C20] hover:bg-white/15 border border-white/15 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer shrink-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>

                <div className="min-w-0 text-center">
                  <h3 className="font-display text-base sm:text-xl font-bold text-white truncate">
                    Result &amp; Prize Manager
                  </h3>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hidden sm:inline-flex items-center gap-1.5">
                    <Table2 className="h-3 w-3 text-amber-300" />
                    <span>
                      {isBR
                        ? `${pointsMatch.format} · Kill + Survival Prize Engine`
                        : `${pointsMatch.format} · Kills & Win Prize Engine`}
                    </span>
                  </p>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${statusPillClass}`}
                >
                  {statusPillText}
                </span>
              </div>

              <div className="p-3.5 sm:p-5 overflow-y-auto overscroll-contain space-y-3.5 flex-1">
                {/* Match Context & Live Pool Tracker inside scroll body so mobile typing has full room */}
                <MatchContextHeader
                  match={pointsMatch}
                  customModes={customModes}
                  distributedBc={totalDistributedBc}
                />

                {/* Prize Table & Kill Bonus System inside Result Section */}
                <div className="rounded-xl border border-purple-500/25 bg-[#08070C] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPointsShowPrizeConfig((v) => !v)}
                      className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer"
                    >
                      <Crosshair className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                      <span>Prize Table &amp; Rewards System</span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        ({pointsShowPrizeConfig ? 'Hide' : 'Show'})
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {pointsPrizeDirty && !prizesLocked && canCreateEditMatch && (
                        <button
                          type="button"
                          disabled={pointsPrizeSaving}
                          onClick={() => void handleSavePointsPrizeTable()}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="h-3 w-3" />
                          <span>{pointsPrizeSaving ? 'Saving...' : 'Save Prize Table'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {pointsShowPrizeConfig && (
                    <PrizeTableBuilder
                      rows={pointsMatch.prizeTable ?? []}
                      format={pointsMatch.format}
                      totalSlots={
                        getLockedSlotsForMode(pointsMatch.format, pointsMatch.mode, customModes) ??
                        pointsMatch.totalSlots
                      }
                      prizePool={pointsMatch.prizePool}
                      customModes={customModes}
                      canSyncPrizePool={canCreateEditMatch}
                      currencySymbol={brand.currencySymbol}
                      readOnly={prizesLocked || !canCreateEditMatch}
                      onChange={(nextRows) => {
                        setPointsPrizeDirty(true);
                        setPointsMatch((prev) =>
                          prev ? { ...prev, prizeTable: nextRows } : null
                        );
                      }}
                      onSyncPrizePool={(total) => {
                        setPointsPrizeDirty(true);
                        setPointsMatch((prev) =>
                          prev ? { ...prev, prizePool: total } : null
                        );
                      }}
                    />
                  )}
                </div>

                {prizesLocked && (
                  <div className="rounded-xl border border-emerald-400/35 bg-[#081510] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-200">
                    <Lock className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-white">
                        Payout Lock Active — Brutal Coins Already Credited
                      </p>
                      <p className="text-emerald-200/85 mt-0.5">
                        Wallets for this match were already credited
                        {pointsMatch.prizesCreditedAt
                          ? ` on ${formatMatchTime(pointsMatch.prizesCreditedAt)}`
                          : ''}
                        . You can still fix player IGNs, kills, or rank display safely — saving will NEVER double-credit any wallet.
                      </p>
                    </div>
                  </div>
                )}

                {/* Editor Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleImportJoinedToPoints}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {missingRosterCount > 0
                          ? `Sync Missing Joined (${missingRosterCount})`
                          : `Joined Roster (${pointsJoinedRoster.length})`}
                      </span>
                    </button>
                    {pointsMatch.mode !== 'Solo' && (
                      <button
                        type="button"
                        onClick={handleGroupPointsByTeam}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>Group by Team</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSortPointsDraft}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-violet-400/40 text-xs font-semibold text-violet-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5" />
                      <span>Auto-Sort Rank</span>
                    </button>
                    {hasRankPrizeTiers && (
                      <button
                        type="button"
                        onClick={handleApplyRankPrizesToPoints}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-amber-500/35 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>Apply Survival Prizes</span>
                      </button>
                    )}
                    {!isBR && (
                      <button
                        type="button"
                        onClick={() =>
                          setPointsDraftRows((prev) =>
                            prev.map((r) => ({ ...r, bcReward: 0, placementPoints: 0 }))
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <span>Clear Winners</span>
                      </button>
                    )}
                    <div className="inline-flex items-center rounded-xl bg-[#050505] border border-white/15 p-0.5">
                      <button
                        type="button"
                        onClick={() => setPointsViewMode('edit')}
                        className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          pointsViewMode === 'edit'
                            ? 'bg-white text-black'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Edit Scores
                      </button>
                      <button
                        type="button"
                        onClick={() => setPointsViewMode('preview')}
                        className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                          pointsViewMode === 'preview'
                            ? 'bg-[#7C3AED] text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Public Result Preview</span>
                      </button>
                    </div>
                  </div>
                </div>

                {pointsLoading ? (
                  <div className="h-44 rounded-xl bg-[#050505] border border-white/10 animate-pulse" />
                ) : pointsViewMode === 'preview' ? (
                  <MatchPointsTable
                    loading={false}
                    format={pointsMatch.format}
                    customModes={customModes}
                    winPrize={winPrize}
                    perKillPrize={perKillPrize}
                    rows={[...pointsDraftRows]
                      .map((r, idx) => {
                        const rank = Math.max(1, Math.trunc(Number(r.rankOrder) || idx + 1));
                        const killsNum = Math.max(0, Number(r.kills) || 0);
                        const placeNum = isBR ? 0 : Number(r.placementPoints) || 0;
                        const killPrize = isBR ? killsNum * perKillPrize : 0;
                        const rankPrize = Number(r.bcReward) || 0;
                        return {
                          id: r.userId ?? idx + 1,
                          tournamentId: pointsMatch.id,
                          userId: r.userId ?? null,
                          slotNumber: r.slotNumber,
                          slotNumbers: r.slotNumbers,
                          teamNumber: r.teamNumber,
                          teamSlot: r.teamSlot,
                          teamSlots: r.teamSlots,
                          rank,
                          teamName: r.teamName,
                          ign: r.ign,
                          uid: r.uid,
                          kills: killsNum,
                          placementPoints: placeNum,
                          totalPoints: isBR ? killsNum : placeNum,
                          bcReward: rankPrize,
                          perKillPrize,
                          killPrize,
                          totalPrize: rankPrize + killPrize,
                          updatedAt: new Date().toISOString(),
                        } satisfies MatchPointsRow;
                      })
                      .sort((a, b) => a.rank - b.rank)}
                  />
                ) : isBR ? (
                  <>
                    {/* Mobile Stacked Cards (Battle Royale) */}
                    <div className="md:hidden space-y-2.5">
                      {pointsDraftRows.length === 0 ? (
                        <div className="rounded-xl border border-white/15 bg-[#050505] py-8 px-4 text-center text-xs text-zinc-400">
                          {pointsJoinedRoster.length === 0
                            ? 'No players have joined this match yet.'
                            : 'No rows loaded. Click "Joined Roster" above to load joined players.'}
                        </div>
                      ) : (
                        pointsDraftRows.map((row, idx) => {
                          const displayRank = Math.max(
                            1,
                            Math.trunc(Number(row.rankOrder) || idx + 1)
                          );
                          const killsNum = Math.max(0, Number(row.kills) || 0);
                          const killPrize = killsNum * perKillPrize;
                          const survivalBc = Math.max(0, Number(row.bcReward) || 0);
                          const totalPrize = survivalBc + killPrize;
                          const slotBadge = row.slotNumber
                            ? formatTeamSlotsLabel(
                                row.slotNumbers,
                                pointsMatch.mode,
                                row.teamNumber,
                                row.slotNumber,
                                row.teamSlot
                              )
                            : '';

                          return (
                            <div
                              key={`m-br-${row.userId ?? idx}-${row.uid}`}
                              className="rounded-xl border border-white/15 bg-[#07070A] p-3 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="number"
                                    min={1}
                                    max={999}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Rank for ${row.ign}`}
                                    value={displayRank}
                                    onChange={(e) => {
                                      const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => (i === idx ? { ...r, rankOrder: val } : r))
                                      );
                                    }}
                                    className={`w-11 h-9 rounded-lg border font-mono text-xs font-extrabold text-center tabular-nums shrink-0 ${
                                      displayRank === 1
                                        ? 'bg-amber-400 text-black border-amber-300'
                                        : displayRank <= 3
                                        ? 'bg-white text-black border-white'
                                        : 'bg-[#111113] text-zinc-200 border-white/20'
                                    }`}
                                  />
                                  <div className="flex flex-col gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMovePointsRow(idx, -1)}
                                      aria-label={`Move ${row.ign} up`}
                                      className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                    >
                                      <ArrowUp className="h-2.5 w-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === pointsDraftRows.length - 1}
                                      onClick={() => handleMovePointsRow(idx, 1)}
                                      aria-label={`Move ${row.ign} down`}
                                      className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                    >
                                      <ArrowDown className="h-2.5 w-2.5" />
                                    </button>
                                  </div>
                                  <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                    {slotBadge && (
                                      <span className="px-1.5 py-0.5 rounded bg-violet-600/25 border border-violet-500/40 font-mono text-[10px] font-bold text-violet-200 whitespace-nowrap">
                                        {slotBadge}
                                      </span>
                                    )}
                                    {row.uid && (
                                      <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                        UID {row.uid}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`Remove ${row.ign}`}
                                  onClick={() =>
                                    setPointsDraftRows((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="h-9 w-9 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  id={`m-br-ign-${idx}`}
                                  type="text"
                                  maxLength={60}
                                  onFocus={scrollInputIntoView}
                                  aria-label={`Player IGN for slot ${row.slotNumber ?? idx + 1}`}
                                  value={row.ign}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setPointsDraftRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, ign: val } : r))
                                    );
                                  }}
                                  placeholder="Player IGN"
                                  className="flex-1 min-h-[38px] rounded-lg bg-[#111113] border border-white/15 focus:border-violet-400 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  title="Edit IGN"
                                  aria-label={`Edit IGN for ${row.ign || `slot ${idx + 1}`}`}
                                  onClick={() => {
                                    const el = document.getElementById(`m-br-ign-${idx}`) as HTMLInputElement | null;
                                    el?.focus();
                                    el?.select();
                                  }}
                                  className="h-9 px-2.5 rounded-lg bg-[#18181B] hover:bg-white/10 border border-white/15 text-zinc-300 hover:text-white inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer shrink-0"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-1">
                                <div>
                                  <label className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                                    <Crosshair className="h-3 w-3 text-violet-300 shrink-0" />
                                    <span>Kills</span>
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={999}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Kills for ${row.ign}`}
                                    value={row.kills}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => (i === idx ? { ...r, kills: val } : r))
                                      );
                                    }}
                                    className="w-full min-h-[40px] rounded-lg bg-[#111113] border border-white/20 px-2.5 py-1 text-xs font-mono font-bold text-white text-right tabular-nums"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                                    Survival BC
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100000}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Survival BC prize for ${row.ign}`}
                                    value={row.bcReward}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => (i === idx ? { ...r, bcReward: val } : r))
                                      );
                                    }}
                                    className="w-full min-h-[40px] rounded-lg bg-[#111113] border border-white/15 px-2.5 py-1 text-xs font-mono text-white text-right tabular-nums"
                                  />
                                </div>
                                <div className="rounded-lg border border-white/10 bg-[#111113] px-2.5 py-1.5 flex flex-col justify-center text-right">
                                  <span className="text-[10px] text-zinc-400 uppercase font-semibold">
                                    Total Won
                                  </span>
                                  <span className="font-mono text-xs font-extrabold text-amber-300 tabular-nums">
                                    {totalPrize.toLocaleString()} BC
                                  </span>
                                  {perKillPrize > 0 && killsNum > 0 && (
                                    <span className="text-[9px] font-mono text-zinc-500 tabular-nums">
                                      +{killPrize.toLocaleString()} Kill
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Desktop Table (Battle Royale) */}
                    <div className="hidden md:block rounded-xl border border-white/15 bg-[#050505] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 bg-[#0B0B0D] text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            <th className="py-2.5 pl-3 pr-2 whitespace-nowrap">Rank</th>
                            <th className="py-2.5 px-2 whitespace-nowrap">Player / Team &amp; IGN</th>
                            <th className="py-2.5 px-2 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Crosshair className="h-3 w-3 text-violet-300 shrink-0" />
                                <span>Kills</span>
                              </span>
                            </th>
                            <th className="py-2.5 px-2 text-right whitespace-nowrap">
                              Kill Prize ({perKillPrize} BC/Kill)
                            </th>
                            <th className="py-2.5 px-2 whitespace-nowrap">Survival / Position (BC)</th>
                            <th className="py-2.5 px-2 text-right whitespace-nowrap">Total Won</th>
                            <th className="py-2.5 pl-1 pr-3 text-right whitespace-nowrap">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10 text-xs">
                          {pointsDraftRows.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-zinc-400">
                                {pointsJoinedRoster.length === 0
                                  ? 'No players have joined this match yet.'
                                  : 'No rows loaded. Click "Joined Roster" above to load joined players.'}
                              </td>
                            </tr>
                          ) : (
                            pointsDraftRows.map((row, idx) => {
                              const displayRank = Math.max(
                                1,
                                Math.trunc(Number(row.rankOrder) || idx + 1)
                              );
                              const killsNum = Math.max(0, Number(row.kills) || 0);
                              const killPrize = killsNum * perKillPrize;
                              const survivalBc = Math.max(0, Number(row.bcReward) || 0);
                              const totalPrize = survivalBc + killPrize;
                              const slotBadge = row.slotNumber
                                ? formatTeamSlotsLabel(
                                    row.slotNumbers,
                                    pointsMatch.mode,
                                    row.teamNumber,
                                    row.slotNumber,
                                    row.teamSlot
                                  )
                                : '';

                              return (
                                <tr key={`${row.userId ?? idx}-${row.uid}`} className="hover:bg-white/[0.02]">
                                  <td className="py-2 pl-3 pr-2 whitespace-nowrap">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={1}
                                        max={999}
                                        inputMode="numeric"
                                        aria-label={`Rank for ${row.ign}`}
                                        value={displayRank}
                                        onChange={(e) => {
                                          const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                                          setPointsDraftRows((prev) =>
                                            prev.map((r, i) => (i === idx ? { ...r, rankOrder: val } : r))
                                          );
                                        }}
                                        className={`w-12 h-8 rounded-lg border font-mono text-xs font-extrabold text-center tabular-nums ${
                                          displayRank === 1
                                            ? 'bg-amber-400 text-black border-amber-300'
                                            : displayRank <= 3
                                            ? 'bg-white text-black border-white'
                                            : 'bg-[#111113] text-zinc-200 border-white/20'
                                        }`}
                                      />
                                      <div className="flex flex-col gap-0.5">
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() => handleMovePointsRow(idx, -1)}
                                          aria-label={`Move ${row.ign} up`}
                                          className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                        >
                                          <ArrowUp className="h-2.5 w-2.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={idx === pointsDraftRows.length - 1}
                                          onClick={() => handleMovePointsRow(idx, 1)}
                                          aria-label={`Move ${row.ign} down`}
                                          className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                        >
                                          <ArrowDown className="h-2.5 w-2.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2 px-2 min-w-[210px]">
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {slotBadge && (
                                          <span className="px-1.5 py-0.5 rounded bg-violet-600/25 border border-violet-500/40 font-mono text-[10px] font-bold text-violet-200 whitespace-nowrap">
                                            {slotBadge}
                                          </span>
                                        )}
                                        {row.uid && (
                                          <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                            UID {row.uid}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          id={`br-ign-${idx}`}
                                          type="text"
                                          maxLength={60}
                                          aria-label={`Player IGN for slot ${row.slotNumber ?? idx + 1}`}
                                          value={row.ign}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setPointsDraftRows((prev) =>
                                              prev.map((r, i) => (i === idx ? { ...r, ign: val } : r))
                                            );
                                          }}
                                          placeholder="Player IGN"
                                          className="flex-1 min-h-[36px] rounded-lg bg-[#111113] border border-white/15 focus:border-violet-400 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          title="Edit IGN"
                                          aria-label={`Edit IGN for ${row.ign || `slot ${idx + 1}`}`}
                                          onClick={() => {
                                            const el = document.getElementById(`br-ign-${idx}`) as HTMLInputElement | null;
                                            el?.focus();
                                            el?.select();
                                          }}
                                          className="h-9 px-2 rounded-lg bg-[#18181B] hover:bg-white/10 border border-white/15 text-zinc-300 hover:text-white inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer shrink-0"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                          <span>Edit IGN</span>
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2 px-1.5 w-24">
                                    <input
                                      type="number"
                                      min={0}
                                      max={999}
                                      inputMode="numeric"
                                      aria-label={`Kills for ${row.ign}`}
                                      value={row.kills}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                        setPointsDraftRows((prev) =>
                                          prev.map((r, i) => (i === idx ? { ...r, kills: val } : r))
                                        );
                                      }}
                                      className="w-20 min-h-[38px] rounded-lg bg-[#111113] border border-white/20 px-2 py-1 text-xs font-mono font-bold text-white text-right tabular-nums"
                                    />
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono text-xs font-semibold text-zinc-300 tabular-nums whitespace-nowrap">
                                    <span>{killPrize.toLocaleString()} BC</span>
                                    {perKillPrize > 0 && killsNum > 0 && (
                                      <span className="block text-[10px] text-zinc-500">
                                        {killsNum} × {perKillPrize}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-1.5 w-28">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100000}
                                      inputMode="numeric"
                                      aria-label={`Survival BC prize for ${row.ign}`}
                                      value={row.bcReward}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                        setPointsDraftRows((prev) =>
                                          prev.map((r, i) => (i === idx ? { ...r, bcReward: val } : r))
                                        );
                                      }}
                                      className="w-24 min-h-[38px] rounded-lg bg-[#111113] border border-white/15 px-2 py-1 text-xs font-mono text-white text-right tabular-nums"
                                    />
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono text-xs sm:text-sm font-extrabold text-amber-300 tabular-nums whitespace-nowrap">
                                    {totalPrize.toLocaleString()} BC
                                  </td>
                                  <td className="py-2 pl-1 pr-3 text-right">
                                    <button
                                      type="button"
                                      aria-label={`Remove ${row.ign}`}
                                      onClick={() =>
                                        setPointsDraftRows((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="h-9 w-9 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Mobile Stacked Cards (Clash Squad & Lone Wolf — includes Kills!) */}
                    <div className="md:hidden space-y-2.5">
                      {pointsDraftRows.length === 0 ? (
                        <div className="rounded-xl border border-white/15 bg-[#050505] py-8 px-4 text-center text-xs text-zinc-400">
                          {pointsJoinedRoster.length === 0
                            ? 'No players have joined this match yet.'
                            : 'No rows loaded. Click "Joined Roster" above to load joined players.'}
                        </div>
                      ) : (
                        pointsDraftRows.map((row, idx) => {
                          const displayRank = Math.max(
                            1,
                            Math.trunc(Number(row.rankOrder) || idx + 1)
                          );
                          const isWinner =
                            (Number(row.bcReward) || 0) > 0 ||
                            (Number(row.placementPoints) || 0) > 0;
                          const slotBadge = row.slotNumber
                            ? formatTeamSlotsLabel(
                                row.slotNumbers,
                                pointsMatch.mode,
                                row.teamNumber,
                                row.slotNumber,
                                row.teamSlot
                              )
                            : '';

                          return (
                            <div
                              key={`m-cslw-${row.userId ?? idx}-${row.uid}`}
                              className="rounded-xl border border-white/15 bg-[#07070A] p-3 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="number"
                                    min={1}
                                    max={999}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Rank for ${row.ign}`}
                                    value={displayRank}
                                    onChange={(e) => {
                                      const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => (i === idx ? { ...r, rankOrder: val } : r))
                                      );
                                    }}
                                    className={`w-11 h-9 rounded-lg border font-mono text-xs font-extrabold text-center tabular-nums shrink-0 ${
                                      isWinner || displayRank === 1
                                        ? 'bg-amber-400 text-black border-amber-300'
                                        : 'bg-[#111113] text-zinc-200 border-white/20'
                                    }`}
                                  />
                                  <div className="flex flex-col gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleMovePointsRow(idx, -1)}
                                      aria-label={`Move ${row.ign} up`}
                                      className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                    >
                                      <ArrowUp className="h-2.5 w-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === pointsDraftRows.length - 1}
                                      onClick={() => handleMovePointsRow(idx, 1)}
                                      aria-label={`Move ${row.ign} down`}
                                      className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                    >
                                      <ArrowDown className="h-2.5 w-2.5" />
                                    </button>
                                  </div>
                                  <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                    {slotBadge && (
                                      <span className="px-1.5 py-0.5 rounded bg-violet-600/25 border border-violet-500/40 font-mono text-[10px] font-bold text-violet-200 whitespace-nowrap">
                                        {slotBadge}
                                      </span>
                                    )}
                                    {row.uid && (
                                      <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                        UID {row.uid}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`Remove ${row.ign}`}
                                  onClick={() =>
                                    setPointsDraftRows((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="h-9 w-9 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  id={`m-cslw-ign-${idx}`}
                                  type="text"
                                  maxLength={60}
                                  onFocus={scrollInputIntoView}
                                  aria-label={`Player IGN for slot ${row.slotNumber ?? idx + 1}`}
                                  value={row.ign}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setPointsDraftRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, ign: val } : r))
                                    );
                                  }}
                                  placeholder="Player IGN"
                                  className="flex-1 min-h-[38px] rounded-lg bg-[#111113] border border-white/15 focus:border-violet-400 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  title="Edit IGN"
                                  aria-label={`Edit IGN for ${row.ign || `slot ${idx + 1}`}`}
                                  onClick={() => {
                                    const el = document.getElementById(`m-cslw-ign-${idx}`) as HTMLInputElement | null;
                                    el?.focus();
                                    el?.select();
                                  }}
                                  className="h-9 px-2.5 rounded-lg bg-[#18181B] hover:bg-white/10 border border-white/15 text-zinc-300 hover:text-white inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer shrink-0"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-1 items-end">
                                <div>
                                  <label className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                                    <Crosshair className="h-3 w-3 text-violet-300 shrink-0" />
                                    <span>Kills</span>
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={999}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Kills for ${row.ign}`}
                                    value={row.kills}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => (i === idx ? { ...r, kills: val } : r))
                                      );
                                    }}
                                    className="w-full min-h-[40px] rounded-lg bg-[#111113] border border-white/20 px-2.5 py-1 text-xs font-mono font-bold text-white text-right tabular-nums"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                                    Winner
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) => {
                                          if (i !== idx) return r;
                                          const turningOn = !isWinner;
                                          return {
                                            ...r,
                                            placementPoints: turningOn ? 1 : 0,
                                            bcReward: turningOn ? winPrize : 0,
                                          };
                                        })
                                      );
                                    }}
                                    className={`w-full min-h-[40px] px-2 rounded-lg text-[11px] font-bold border inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                      isWinner
                                        ? 'bg-[#7C3AED] hover:bg-violet-500 border-violet-400/60 text-white'
                                        : 'bg-[#111113] hover:bg-white/10 border-white/20 text-zinc-300'
                                    }`}
                                  >
                                    <Crown
                                      className={`h-3.5 w-3.5 shrink-0 ${
                                        isWinner ? 'text-amber-300' : 'text-zinc-500'
                                      }`}
                                    />
                                    <span className="truncate">{isWinner ? 'Winner' : 'Mark'}</span>
                                  </button>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                                    Win Prize (BC)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100000}
                                    inputMode="numeric"
                                    onFocus={scrollInputIntoView}
                                    aria-label={`Win prize BC for ${row.ign}`}
                                    value={row.bcReward}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                      setPointsDraftRows((prev) =>
                                        prev.map((r, i) =>
                                          i === idx
                                            ? {
                                                ...r,
                                                bcReward: val,
                                                placementPoints: val > 0 ? Math.max(1, r.placementPoints) : 0,
                                              }
                                            : r
                                        )
                                      );
                                    }}
                                    className="w-full min-h-[40px] rounded-lg bg-[#111113] border border-white/15 px-2.5 py-1 text-xs font-mono font-bold text-amber-300 text-right tabular-nums"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Desktop Table (Clash Squad & Lone Wolf — includes Kills!) */}
                    <div className="hidden md:block rounded-xl border border-white/15 bg-[#050505] overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 bg-[#0B0B0D] text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            <th className="py-2.5 pl-3 pr-2 whitespace-nowrap">Rank</th>
                            <th className="py-2.5 px-2 whitespace-nowrap">Player / Team &amp; IGN</th>
                            <th className="py-2.5 px-2 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Crosshair className="h-3 w-3 text-violet-300 shrink-0" />
                                <span>Kills</span>
                              </span>
                            </th>
                            <th className="py-2.5 px-2 whitespace-nowrap">Winner Selection</th>
                            <th className="py-2.5 px-2 whitespace-nowrap">Win Prize (BC)</th>
                            <th className="py-2.5 pl-1 pr-3 text-right whitespace-nowrap">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10 text-xs">
                          {pointsDraftRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-zinc-400">
                                {pointsJoinedRoster.length === 0
                                  ? 'No players have joined this match yet.'
                                  : 'No rows loaded. Click "Joined Roster" above to load joined players.'}
                              </td>
                            </tr>
                          ) : (
                            pointsDraftRows.map((row, idx) => {
                              const displayRank = Math.max(
                                1,
                                Math.trunc(Number(row.rankOrder) || idx + 1)
                              );
                              const isWinner =
                                (Number(row.bcReward) || 0) > 0 ||
                                (Number(row.placementPoints) || 0) > 0;
                              const slotBadge = row.slotNumber
                                ? formatTeamSlotsLabel(
                                    row.slotNumbers,
                                    pointsMatch.mode,
                                    row.teamNumber,
                                    row.slotNumber,
                                    row.teamSlot
                                  )
                                : '';

                              return (
                                <tr key={`${row.userId ?? idx}-${row.uid}`} className="hover:bg-white/[0.02]">
                                  <td className="py-2 pl-3 pr-2 whitespace-nowrap">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={1}
                                        max={999}
                                        inputMode="numeric"
                                        aria-label={`Rank for ${row.ign}`}
                                        value={displayRank}
                                        onChange={(e) => {
                                          const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                                          setPointsDraftRows((prev) =>
                                            prev.map((r, i) => (i === idx ? { ...r, rankOrder: val } : r))
                                          );
                                        }}
                                        className={`w-12 h-8 rounded-lg border font-mono text-xs font-extrabold text-center tabular-nums ${
                                          isWinner || displayRank === 1
                                            ? 'bg-amber-400 text-black border-amber-300'
                                            : 'bg-[#111113] text-zinc-200 border-white/20'
                                        }`}
                                      />
                                      <div className="flex flex-col gap-0.5">
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() => handleMovePointsRow(idx, -1)}
                                          aria-label={`Move ${row.ign} up`}
                                          className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                        >
                                          <ArrowUp className="h-2.5 w-2.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={idx === pointsDraftRows.length - 1}
                                          onClick={() => handleMovePointsRow(idx, 1)}
                                          aria-label={`Move ${row.ign} down`}
                                          className="h-4 w-5 rounded bg-[#18181B] hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-zinc-300 cursor-pointer"
                                        >
                                          <ArrowDown className="h-2.5 w-2.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2 px-2 min-w-[220px]">
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {slotBadge && (
                                          <span className="px-1.5 py-0.5 rounded bg-violet-600/25 border border-violet-500/40 font-mono text-[10px] font-bold text-violet-200 whitespace-nowrap">
                                            {slotBadge}
                                          </span>
                                        )}
                                        {row.uid && (
                                          <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                            UID {row.uid}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          id={`cslw-ign-${idx}`}
                                          type="text"
                                          maxLength={60}
                                          aria-label={`Player IGN for slot ${row.slotNumber ?? idx + 1}`}
                                          value={row.ign}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setPointsDraftRows((prev) =>
                                              prev.map((r, i) => (i === idx ? { ...r, ign: val } : r))
                                            );
                                          }}
                                          placeholder="Player IGN"
                                          className="flex-1 min-h-[36px] rounded-lg bg-[#111113] border border-white/15 focus:border-violet-400 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-zinc-600 focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          title="Edit IGN"
                                          aria-label={`Edit IGN for ${row.ign || `slot ${idx + 1}`}`}
                                          onClick={() => {
                                            const el = document.getElementById(`cslw-ign-${idx}`) as HTMLInputElement | null;
                                            el?.focus();
                                            el?.select();
                                          }}
                                          className="h-9 px-2 rounded-lg bg-[#18181B] hover:bg-white/10 border border-white/15 text-zinc-300 hover:text-white inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer shrink-0"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                          <span>Edit IGN</span>
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2 px-1.5 w-24">
                                    <input
                                      type="number"
                                      min={0}
                                      max={999}
                                      inputMode="numeric"
                                      aria-label={`Kills for ${row.ign}`}
                                      value={row.kills}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                        setPointsDraftRows((prev) =>
                                          prev.map((r, i) => (i === idx ? { ...r, kills: val } : r))
                                        );
                                      }}
                                      className="w-20 min-h-[38px] rounded-lg bg-[#111113] border border-white/20 px-2 py-1 text-xs font-mono font-bold text-white text-right tabular-nums"
                                    />
                                  </td>
                                  <td className="py-2 px-2 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPointsDraftRows((prev) =>
                                          prev.map((r, i) => {
                                            if (i !== idx) return r;
                                            const turningOn = !isWinner;
                                            return {
                                              ...r,
                                              placementPoints: turningOn ? 1 : 0,
                                              bcReward: turningOn ? winPrize : 0,
                                            };
                                          })
                                        );
                                      }}
                                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isWinner
                                          ? 'bg-[#7C3AED] hover:bg-violet-500 border-violet-400/60 text-white'
                                          : 'bg-[#111113] hover:bg-white/10 border-white/20 text-zinc-300'
                                      }`}
                                    >
                                      <Crown
                                        className={`h-3.5 w-3.5 ${
                                          isWinner ? 'text-amber-300' : 'text-zinc-500'
                                        }`}
                                      />
                                      <span>{isWinner ? 'Winner ★' : 'Mark Winner'}</span>
                                    </button>
                                  </td>
                                  <td className="py-2 px-1.5 w-28">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100000}
                                      inputMode="numeric"
                                      aria-label={`Win prize BC for ${row.ign}`}
                                      value={row.bcReward}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.trunc(Number(e.target.value) || 0));
                                        setPointsDraftRows((prev) =>
                                          prev.map((r, i) =>
                                            i === idx
                                              ? {
                                                  ...r,
                                                  bcReward: val,
                                                  placementPoints: val > 0 ? Math.max(1, r.placementPoints) : 0,
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      className="w-28 min-h-[38px] rounded-lg bg-[#111113] border border-white/15 px-2.5 py-1 text-xs font-mono font-bold text-amber-300 text-right tabular-nums"
                                    />
                                  </td>
                                  <td className="py-2 pl-1 pr-3 text-right">
                                    <button
                                      type="button"
                                      aria-label={`Remove ${row.ign}`}
                                      onClick={() =>
                                        setPointsDraftRows((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="h-9 w-9 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/15 inline-flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* Confirmation Summary Panel before Publish & Credit Prizes (Super Admin only) */}
                {isOwner && pointsConfirmPublishOpen && !prizesLocked && (
                  <div className="rounded-2xl border border-violet-400/50 bg-[#120C1C] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                          <Send className="h-3.5 w-3.5" />
                          <span>Confirm Prize Pool Distribution &amp; Publish</span>
                        </p>
                        <p className="text-sm font-semibold text-white">
                          Total Brutal Coins to credit:{' '}
                          <span className="font-mono text-amber-300 tabular-nums">
                            {totalDistributedBc.toLocaleString()} BC
                          </span>{' '}
                          to{' '}
                          <span className="font-mono text-white tabular-nums">
                            {winnersToCredit.length}
                          </span>{' '}
                          {winnersToCredit.length === 1 ? 'player wallet' : 'player wallets'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPointsConfirmPublishOpen(false)}
                        className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    {totalDistributedBc > pointsMatch.prizePool && pointsMatch.prizePool > 0 && (
                      <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
                        <span>
                          Warning: Distributed total ({totalDistributedBc.toLocaleString()} BC) exceeds the configured match prize pool ({pointsMatch.prizePool.toLocaleString()} BC).
                        </span>
                      </div>
                    )}

                    {winnersToCredit.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-1">
                        {winnersToCredit.map((w, i) => (
                          <div
                            key={i}
                            className="rounded-lg border border-white/10 bg-[#050507] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                #{w.rank} · {w.ign}
                              </p>
                              {w.slotLabel && (
                                <p className="text-[10px] font-mono text-zinc-400 truncate">
                                  {w.slotLabel}
                                </p>
                              )}
                            </div>
                            <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                              +{w.totalWon.toLocaleString()} BC
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        No positive BC payouts entered (0 BC total). Publishing will mark the match Completed with the recorded rankings.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={pointsSaving}
                        onClick={() => setPointsConfirmPublishOpen(false)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#1C1C20] text-xs font-semibold text-zinc-300 cursor-pointer"
                      >
                        Review Scores
                      </button>
                      <button
                        type="button"
                        disabled={pointsSaving}
                        onClick={() => void executeSavePointsTable('publish')}
                        className="min-h-[40px] px-5 rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {pointsSaving
                            ? 'Crediting & Publishing...'
                            : `Confirm & Credit ${totalDistributedBc.toLocaleString()} BC`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {!isOwner && !prizesLocked && pointsMatch.status !== 'Completed' && (
                  <div className="rounded-xl border border-white/15 bg-[#0A0A0E] px-3.5 py-2.5 text-xs text-zinc-300 flex items-center gap-2">
                    <Shield className="h-4 w-4 text-violet-300 shrink-0" />
                    <span>
                      Staff Draft Mode — Save updated scores and kills as a draft. Super Admin reviews and clicks <strong className="text-white">Publish &amp; Credit Prizes</strong>.
                    </span>
                  </div>
                )}
              </div>

              {/* Compact Modal Footer Actions */}
              <div className="px-3.5 py-2.5 sm:p-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#111113]">
                <div className="text-[11px] sm:text-xs text-zinc-400 font-mono tabular-nums">
                  {pointsDraftRows.length} {pointsDraftRows.length === 1 ? 'entry' : 'entries'} ·{' '}
                  <span className="text-amber-300 font-bold">
                    {totalDistributedBc.toLocaleString()} BC
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPointsMatch(null)}
                    className="min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 rounded-xl bg-[#1C1C20] text-xs sm:text-sm font-semibold text-zinc-300 cursor-pointer"
                  >
                    Close
                  </button>
                  {prizesLocked || (!isOwner && pointsMatch.status === 'Completed') ? (
                    isOwner ? (
                      <button
                        type="button"
                        disabled={pointsSaving || pointsLoading || pointsDraftRows.length === 0}
                        onClick={() => void executeSavePointsTable('publish')}
                        className="min-h-[40px] sm:min-h-[44px] px-4 sm:px-5 py-1.5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-50 text-xs sm:text-sm font-semibold text-black inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span>
                          {pointsSaving ? 'Saving...' : 'Save Edits (Locked)'}
                        </span>
                      </button>
                    ) : (
                      <span className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#18181B] border border-white/20 text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Completed · Super Admin Locked</span>
                      </span>
                    )
                  ) : (
                    <>
                      <button
                        type="submit"
                        disabled={pointsSaving || pointsLoading || pointsDraftRows.length === 0}
                        className="min-h-[40px] sm:min-h-[44px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#1C1C20] hover:bg-white/15 disabled:opacity-50 border border-white/25 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span>{pointsSaving ? 'Saving...' : 'Save Draft'}</span>
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          disabled={pointsSaving || pointsLoading || pointsDraftRows.length === 0}
                          onClick={() => setPointsConfirmPublishOpen(true)}
                          className="min-h-[40px] sm:min-h-[44px] px-4 sm:px-5 py-1.5 rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-xs sm:text-sm font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shadow-[0_6px_18px_rgba(124,58,237,0.35)]"
                        >
                          <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          <span>Publish &amp; Credit Prizes</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Submit Results Modal */}
      {resultsMatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <form
            onSubmit={handleSubmitResultsForm}
            className="w-full max-w-md rounded-2xl bg-[#111113] border border-white/15 p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Submit Match Results</h3>
              <button
                type="button"
                onClick={() => setResultsMatch(null)}
                className="h-9 w-9 rounded-lg bg-[#1C1C20] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <MatchContextHeader match={resultsMatch} customModes={customModes} />

            {onSavePointsTable && (
              <div className="rounded-xl border border-white/15 bg-[#050505] px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">
                    {isBrScoringFormat(resultsMatch.format, customModes)
                      ? 'Points & Prize Table'
                      : 'Match Winner & Win Prize'}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {(resultsMatch.pointsCount ?? 0) > 0
                      ? `${resultsMatch.pointsCount} ranked entries saved`
                      : isBrScoringFormat(resultsMatch.format, customModes)
                      ? 'Enter kills & survival prizes fast'
                      : 'Mark winning player / duo / squad fast'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target = resultsMatch;
                    setResultsMatch(null);
                    void openPointsTableModal(target);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1C1C20] hover:bg-white/10 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span>Open Table</span>
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">
                {isBrScoringFormat(resultsMatch.format, customModes)
                  ? 'Winner Placements & Kill Breakdown (Sent to Owner for Payout)'
                  : 'Match Winner & Win Prize Summary (Sent to Owner for Payout)'}
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={resultsSummary}
                onChange={(e) => setResultsSummary(e.target.value)}
                placeholder={
                  isBrScoringFormat(resultsMatch.format, customModes)
                    ? 'e.g. 1st: Squad Kaze (14 kills) · 2nd: Team Viper (9 kills)'
                    : 'e.g. Winner: Squad Kaze (+500 BC Win Prize)'
                }
                className="w-full rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="rounded-xl border border-white/10 bg-[#050505] p-3.5 space-y-2.5">
              <label className="block text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
                <Crown className="h-3.5 w-3.5" />
                <span>Assign Match MVP Badge (Optional)</span>
              </label>
              <select
                value={resultsMvpUserId}
                onChange={(e) => setResultsMvpUserId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#111113] border border-white/15 px-3 py-2 text-xs text-white"
              >
                <option value="">No Match MVP selected right now</option>
                {mvpDirectory.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ign} — {p.fullName} (UID {p.uid})
                  </option>
                ))}
              </select>
              {resultsMvpUserId && (
                <input
                  type="text"
                  maxLength={100}
                  value={resultsMvpNote}
                  onChange={(e) => setResultsMvpNote(e.target.value)}
                  placeholder="Optional MVP note (e.g. 12 Kills)"
                  className="w-full min-h-[40px] rounded-xl bg-[#111113] border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                />
              )}
            </div>

            {isOwner && (
              <label className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resultsMarkCompleted}
                  onChange={(e) => setResultsMarkCompleted(e.target.checked)}
                  className="h-4 w-4 accent-white"
                />
                <span>Mark match status as Completed</span>
              </label>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setResultsMatch(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C1C20] text-sm font-semibold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-sm font-semibold text-black cursor-pointer"
              >
                {isOwner ? 'Save Results' : 'Submit Draft for Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Tournament Modal */}
      {editingMatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111113] border border-white/15 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-2xl font-bold text-white">Edit Tournament</h3>
              <button
                type="button"
                onClick={() => setEditingMatch(null)}
                className="h-9 w-9 rounded-lg bg-[#1C1C20] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <MatchContextHeader match={editingMatch} customModes={customModes} />

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Title / Match Name</label>
                <input
                  type="text"
                  required
                  value={editingMatch.title}
                  onChange={(e) =>
                    setEditingMatch((m) => (m ? { ...m, title: e.target.value } : null))
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
                />
              </div>
              <IstDateTimePicker
                value={editingMatch.startTime}
                onChange={(nextIso) =>
                  setEditingMatch((m) => (m ? { ...m, startTime: nextIso } : null))
                }
                label="Start Date & Time (IST)"
                idPrefix="edit-match"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Game Mode</label>
                <select
                  value={editingMatch.format}
                  onChange={(e) => {
                    const nextFormat = e.target.value as TournamentFormat;
                    setEditingMatch((m) => {
                      if (!m) return null;
                      const validModes = getModesForFormat(nextFormat, customModes);
                      const nextMode = validModes.includes(m.mode)
                        ? m.mode
                        : getDefaultModeForFormat(nextFormat, customModes);
                      const validMaps = getMapsForFormat(nextFormat, customModes);
                      const nextMap =
                        nextFormat === 'Lone Wolf'
                          ? 'Iron Cage'
                          : validMaps.includes(m.map)
                          ? m.map
                          : getDefaultMapForFormat(nextFormat, customModes);
                      const defaultNextSlots = getDefaultSlotsForFormat(
                        nextFormat,
                        nextMode,
                        customModes
                      );
                      const locked = getLockedSlotsForMode(nextFormat, nextMode, customModes);
                      const nextSlots = locked ?? Math.max(defaultNextSlots, m.joinedSlots);
                      const nextPrizeTable = isBrScoringFormat(nextFormat, customModes)
                        ? m.prizeTable && m.prizeTable.length > 0
                          ? m.prizeTable
                          : buildPresetPrizeTable(
                              'top3',
                              nextFormat,
                              m.prizePool,
                              nextSlots,
                              customModes
                            )
                        : upsertWinPrizeInTable(m.prizeTable ?? [], m.prizePool);
                      return {
                        ...m,
                        format: nextFormat,
                        mode: nextMode,
                        map: nextMap,
                        totalSlots: nextSlots,
                        prizeTable: nextPrizeTable,
                      };
                    });
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  <option value="Battle Royale">Battle Royale (BR)</option>
                  <option value="Clash Squad">Clash Squad (CS)</option>
                  <option value="Lone Wolf">Lone Wolf</option>
                  {customModes.map((cm) => (
                    <option key={cm.id} value={cm.name}>
                      {cm.name}
                    </option>
                  ))}
                  {editingMatch.format !== 'Battle Royale' &&
                    editingMatch.format !== 'Clash Squad' &&
                    editingMatch.format !== 'Lone Wolf' &&
                    !findCustomMode(editingMatch.format, customModes) && (
                      <option value={editingMatch.format}>{editingMatch.format}</option>
                    )}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Match Type
                </label>
                <select
                  value={editingMatch.mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as TournamentMode;
                    setEditingMatch((m) => {
                      if (!m) return null;
                      const locked = getLockedSlotsForMode(m.format, nextMode, customModes);
                      return {
                        ...m,
                        mode: nextMode,
                        totalSlots: locked ?? m.totalSlots,
                      };
                    });
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  {!getModesForFormat(editingMatch.format, customModes).includes(editingMatch.mode) && (
                    <option value={editingMatch.mode}>{editingMatch.mode}</option>
                  )}
                  {getModesForFormat(editingMatch.format, customModes).map((mOpt) => (
                    <option key={mOpt} value={mOpt}>
                      {mOpt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Map</label>
                <select
                  value={editingMatch.map}
                  onChange={(e) =>
                    setEditingMatch((m) =>
                      m ? { ...m, map: e.target.value as TournamentMap } : null
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  {getMapsForFormat(editingMatch.format, customModes).map((mapOpt) => (
                    <option key={mapOpt} value={mapOpt}>
                      {mapOpt === 'Iron Cage' ? 'Iron Cage (Lone Wolf Special)' : mapOpt}
                    </option>
                  ))}
                </select>
              </div>
              {(() => {
                const locked = getLockedSlotsForMode(
                  editingMatch.format,
                  editingMatch.mode,
                  customModes
                );
                const isEditable = locked === null;
                return (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      {editingMatch.format === 'Battle Royale'
                        ? 'Total Slots (BR Editable)'
                        : isEditable
                        ? 'Total Slots (Editable)'
                        : `Slots (Locked to ${editingMatch.mode})`}
                    </label>
                    <input
                      type="number"
                      min={Math.max(2, editingMatch.joinedSlots)}
                      max={200}
                      disabled={!isEditable}
                      readOnly={!isEditable}
                      value={editingMatch.totalSlots}
                      onChange={(e) => {
                        if (isEditable) {
                          setEditingMatch((m) =>
                            m ? { ...m, totalSlots: Number(e.target.value) } : null
                          );
                        }
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white disabled:opacity-60"
                    />
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Entry Type
                </label>
                <select
                  value={editingMatch.entryType}
                  onChange={(e) => {
                    const nextType = e.target.value as EntryType;
                    setEditingMatch((m) =>
                      m
                        ? {
                            ...m,
                            entryType: nextType,
                            entryFee: nextType === 'Free' ? 0 : m.entryFee,
                          }
                        : null
                    );
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  <option value="Points">Brutal Coins (BC)</option>
                  <option value="Free">Free (0 BC)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Entry Fee (BC)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={editingMatch.entryType === 'Free'}
                  value={editingMatch.entryType === 'Free' ? 0 : editingMatch.entryFee}
                  onChange={(e) =>
                    setEditingMatch((m) =>
                      m ? { ...m, entryFee: Number(e.target.value) } : null
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white disabled:opacity-50"
                />
              </div>

              {isBrScoringFormat(editingMatch.format, customModes) ? (
                <>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Per-Kill Prize (BC)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={getPerKillPrize(editingMatch, customModes)}
                      onChange={(e) => {
                        const nextPerKill = Math.max(0, Math.round(Number(e.target.value) || 0));
                        setEditingMatch((m) =>
                          m
                            ? {
                                ...m,
                                prizeTable: upsertPerKillInPrizeTable(
                                  m.prizeTable ?? [],
                                  nextPerKill,
                                  m.format,
                                  customModes
                                ),
                              }
                            : null
                        );
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Survival / Rank #1 (BC)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={getSurvivalFirstPrize(
                        editingMatch.prizeTable ?? [],
                        editingMatch.prizePool
                      )}
                      onChange={(e) => {
                        const nextSurvival = Math.max(0, Math.round(Number(e.target.value) || 0));
                        setEditingMatch((m) =>
                          m
                            ? {
                                ...m,
                                prizeTable: upsertSurvivalFirstPrize(
                                  m.prizeTable ?? [],
                                  nextSurvival
                                ),
                              }
                            : null
                        );
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Total Prize Pool (BC)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingMatch.prizePool}
                      onChange={(e) =>
                        setEditingMatch((m) =>
                          m ? { ...m, prizePool: Number(e.target.value) } : null
                        )
                      }
                      className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                </>
              ) : (
                <div className="col-span-2 sm:col-span-1 lg:col-span-3">
                  <label className="block text-xs text-zinc-400 mb-1">
                    Win Prize (BC)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingMatch.prizePool}
                    onChange={(e) => {
                      const nextWin = Math.max(0, Math.round(Number(e.target.value) || 0));
                      setEditingMatch((m) =>
                        m
                          ? {
                              ...m,
                              prizePool: nextWin,
                              prizeTable: upsertWinPrizeInTable(m.prizeTable ?? [], nextWin),
                            }
                          : null
                      );
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2.5 text-xs font-medium text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingMatch.featured)}
                onChange={(e) =>
                  setEditingMatch((m) => (m ? { ...m, featured: e.target.checked } : null))
                }
                className="h-4 w-4 accent-[#7C3AED]"
              />
              <span>Feature this match on Arena Hero</span>
            </label>

            {canPublishRoom && (
              <div className="rounded-xl border border-white/15 bg-[#050505] p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                      <span>Room ID &amp; Password Vault</span>
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Only players who joined a slot can view unlocked Room credentials.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingMatch((m) =>
                        m ? { ...m, roomLocked: !Boolean(m.roomLocked) } : null
                      )
                    }
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                      editingMatch.roomLocked
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    }`}
                  >
                    {editingMatch.roomLocked ? (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        <span>Locked &amp; Hidden</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" />
                        <span>Unlocked (Joined Only)</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Room ID</label>
                    <input
                      type="text"
                      value={editingMatch.roomId ?? ''}
                      onChange={(e) =>
                        setEditingMatch((m) => (m ? { ...m, roomId: e.target.value } : null))
                      }
                      placeholder="e.g. 88429104"
                      className="w-full min-h-[42px] rounded-xl bg-[#111113] border border-white/15 px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Room Password</label>
                    <div className="relative">
                      <input
                        type={showEditRoomPassword ? 'text' : 'password'}
                        value={editingMatch.roomPassword ?? ''}
                        onChange={(e) =>
                          setEditingMatch((m) =>
                            m ? { ...m, roomPassword: e.target.value } : null
                          )
                        }
                        placeholder="e.g. BRUTAL4V4"
                        className="w-full min-h-[42px] rounded-xl bg-[#111113] border border-white/15 pl-3 pr-10 py-2 text-sm font-mono text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditRoomPassword((v) => !v)}
                        aria-label={
                          showEditRoomPassword ? 'Hide Room Password' : 'Show Room Password'
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {showEditRoomPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Joined Players Count & Roster inside Match Management */}
            <div className="rounded-xl border border-white/15 bg-[#050505] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-amber-300" />
                  <span>
                    Joined Players ({editRosterPlayers.length}/{editingMatch.totalSlots} Slots)
                  </span>
                </span>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {Math.max(0, editingMatch.totalSlots - editingMatch.joinedSlots)} open
                </span>
              </div>

              {editRosterLoading ? (
                <div className="h-16 rounded-lg bg-[#111113] animate-pulse" />
              ) : editRosterPlayers.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">
                  No players or teams have joined this match yet.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10 bg-[#111113] px-3">
                  {editRosterPlayers.map((p) => (
                    <div
                      key={p.registrationId}
                      className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-amber-300">
                            {formatTeamSlotsLabel(
                              p.slotNumbers,
                              editingMatch.mode,
                              p.teamNumber,
                              p.slotNumber,
                              p.teamSlot
                            )}
                          </span>
                          <span className="font-semibold text-white truncate">{p.ign}</span>
                          <span className="font-mono text-zinc-400 tabular-nums">
                            UID {p.uid}
                          </span>
                          {p.teamName && (
                            <span className="text-zinc-300 truncate">· {p.teamName}</span>
                          )}
                        </div>
                        {p.teammates.length > 0 && (
                          <p className="text-[11px] font-mono text-zinc-400 mt-0.5 truncate">
                            Squad: {p.teammates.map((tm) => `${tm.ign} (${tm.uid})`).join(', ')}
                          </p>
                        )}
                      </div>
                      {canManagePlayers && (
                        <button
                          type="button"
                          onClick={() => void handleKickPlayer(p, editingMatch)}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#18181B] hover:bg-white/15 border border-white/20 text-[11px] font-semibold text-zinc-200 shrink-0 cursor-pointer self-start sm:self-auto"
                        >
                          Kick &amp; Refund
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ImagePickerField
              label="Match Banner Photo (Top Card Banner)"
              value={editingMatch.imageUrl ?? ''}
              fallbackPreview={getMapImage(editingMatch.map)}
              aspectClass="h-16 w-28"
              onChange={(url) =>
                setEditingMatch((m) => (m ? { ...m, imageUrl: url } : null))
              }
            />

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Rules</label>
              <textarea
                rows={3}
                value={editingMatch.rules}
                onChange={(e) =>
                  setEditingMatch((m) => (m ? { ...m, rules: e.target.value } : null))
                }
                className="w-full rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingMatch(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1C1C20] text-sm font-semibold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-sm font-semibold text-black cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {previewProofRequest && previewProofRequest.screenshotUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 p-4 flex items-center justify-center"
          onClick={() => setPreviewProofRequest(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-white/20 bg-[#111116] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  Deposit #{previewProofRequest.id} · {previewProofRequest.userIgn} ·{' '}
                  {previewProofRequest.amount} BC
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {previewProofRequest.method} · Ref: {previewProofRequest.accountDetail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProofRequest(null)}
                aria-label="Close payment proof"
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-black border border-white/10 flex items-center justify-center max-h-[65vh]">
              <img
                src={previewProofRequest.screenshotUrl}
                alt={`Deposit #${previewProofRequest.id} screenshot`}
                className="max-h-[65vh] w-auto object-contain"
              />
            </div>

            {previewProofRequest.status === 'Pending' && (
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    const target = previewProofRequest;
                    setPreviewProofRequest(null);
                    await handleResolveRequest(target, 'reject');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1C1C20] hover:bg-white/15 border border-white/25 text-white text-xs font-bold cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = previewProofRequest;
                    setPreviewProofRequest(null);
                    await handleResolveRequest(target, 'approve');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer"
                >
                  Approve Deposit
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Owner Create / Edit Custom Select Mode Modal */}
      {isOwner && showCustomModeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingCustomModeId ? 'Edit Custom Mode' : 'Add Custom Mode'}
          onClick={() => setShowCustomModeModal(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveCustomModeSubmit}
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#111113] border border-white/20 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Owner Only · Select Mode
                </p>
                <h3 className="font-display text-2xl font-bold text-white">
                  {editingCustomModeId ? 'Edit Custom Mode' : 'Add Custom Mode'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomModeModal(false)}
                aria-label="Close Custom Mode modal"
                className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Mode Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={customModeName}
                  onChange={(e) => setCustomModeName(e.target.value)}
                  placeholder="e.g. Craftland, TDM 4v4, Sniper Only"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Subtitle (Optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={customModeSubtitle}
                  onChange={(e) => setCustomModeSubtitle(e.target.value)}
                  placeholder="e.g. Custom Room · Fast Match"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Allowed Match Types
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['Solo', 'Duo', 'Squad'] as TournamentMode[]).map((tOpt) => {
                    const checked = customModeTypes.includes(tOpt);
                    return (
                      <button
                        key={tOpt}
                        type="button"
                        onClick={() =>
                          setCustomModeTypes((prev) =>
                            prev.includes(tOpt) ? prev.filter((x) => x !== tOpt) : [...prev, tOpt]
                          )
                        }
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                            : 'bg-[#050505] border-white/15 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tOpt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Prize &amp; Scoring Style
                  </label>
                  <select
                    value={customModeScoringStyle}
                    onChange={(e) => {
                      const nextStyle = e.target.value as ModeScoringStyle;
                      setCustomModeScoringStyle(nextStyle);
                      if (!editingCustomModeId) {
                        setCustomModeDefaultSlots(nextStyle === 'br' ? '48' : '8');
                      }
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white"
                  >
                    <option value="win">Win-Based Prize (Winner)</option>
                    <option value="br">Kill + Survival Prize (BR Style)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Default Slots (2–200)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={200}
                    required
                    value={customModeDefaultSlots}
                    onChange={(e) => setCustomModeDefaultSlots(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={customModeAllowAllMaps}
                  onChange={(e) => setCustomModeAllowAllMaps(e.target.checked)}
                  className="h-4 w-4 accent-[#7C3AED]"
                />
                <span>Allow Iron Cage map in addition to standard maps</span>
              </label>

              <ImagePickerField
                label="Select Mode Card Photo (Optional)"
                value={customModeImageUrl}
                fallbackPreview={ASSETS.heroBanner}
                aspectClass="h-16 w-28"
                onChange={setCustomModeImageUrl}
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomModeModal(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#1C1C20] border border-white/15 text-sm font-semibold text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomMode}
                className="flex-[2] min-h-[44px] rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
              >
                {savingCustomMode
                  ? 'Saving Mode...'
                  : editingCustomModeId
                  ? 'Save Custom Mode'
                  : 'Add to Select Mode'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unified Staff & Owner Match Control Modal */}
      {liveControlMatch && (() => {
        const draft = roomDrafts[liveControlMatch.id] ?? {
          roomId: liveControlMatch.roomId ?? '',
          roomPassword: liveControlMatch.roomPassword ?? '',
        };
        const isPublished = Boolean(liveControlMatch.roomId && liveControlMatch.roomPassword);
        const isLocked = Boolean(liveControlMatch.roomLocked);
        const hasMatchOps =
          canCreateEditMatch || canManagePlayers || canSubmitResults;

        const roomVaultSection = canPublishRoom ? (
          <section className="rounded-2xl border border-white/15 bg-[#0A0A0C] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-amber-300" />
                <span>Room Credentials Vault</span>
              </span>
              <span
                className={`text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 border ${
                  isLocked
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                    : isPublished
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                    : 'bg-[#050505] text-zinc-400 border-white/15'
                }`}
              >
                {isLocked ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Locked · Hidden</span>
                  </>
                ) : isPublished ? (
                  <>
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Unlocked · Joined Only</span>
                  </>
                ) : (
                  <span>Waiting Release</span>
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Room ID</label>
                <input
                  type="text"
                  value={draft.roomId}
                  onChange={(e) =>
                    setRoomDrafts((prev) => ({
                      ...prev,
                      [liveControlMatch.id]: { ...draft, roomId: e.target.value },
                    }))
                  }
                  placeholder="e.g. 998877"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 px-3 py-2 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Room Password</label>
                <div className="relative">
                  <input
                    type={revealedRoomPasswords[liveControlMatch.id] ? 'text' : 'password'}
                    value={draft.roomPassword}
                    onChange={(e) =>
                      setRoomDrafts((prev) => ({
                        ...prev,
                        [liveControlMatch.id]: { ...draft, roomPassword: e.target.value },
                      }))
                    }
                    placeholder="e.g. BRUTAL4V4"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/10 pl-3 pr-10 py-2 text-sm font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedRoomPasswords((prev) => ({
                        ...prev,
                        [liveControlMatch.id]: !prev[liveControlMatch.id],
                      }))
                    }
                    aria-label={
                      revealedRoomPasswords[liveControlMatch.id]
                        ? `Hide Room Password for ${liveControlMatch.title}`
                        : `Show Room Password for ${liveControlMatch.title}`
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {revealedRoomPasswords[liveControlMatch.id] ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handlePublishRoom(liveControlMatch)}
                className="w-full min-h-[44px] rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold transition-colors cursor-pointer active:scale-95"
              >
                {isPublished ? 'Update & Unlock Room' : 'Publish & Unlock Room'}
              </button>

              <button
                type="button"
                onClick={() => handleToggleRoomLock(liveControlMatch)}
                className={`w-full min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 ${
                  isLocked
                    ? 'bg-[#7C3AED] hover:bg-violet-500 border-violet-400/50 text-white'
                    : 'bg-[#1C1C20] hover:bg-amber-500/15 border-amber-400/35 text-amber-300'
                }`}
              >
                {isLocked ? (
                  <>
                    <Unlock className="h-4 w-4" />
                    <span>Unlock / Show Room</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>Lock / Hide Room</span>
                  </>
                )}
              </button>
            </div>
          </section>
        ) : null;

        const matchControlsSection = hasMatchOps ? (
          <section className="rounded-2xl border border-white/15 bg-[#0A0A0C] p-4 space-y-4">
            {(canCreateEditMatch || canPublishRoom || canSubmitResults) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Sliders className="h-4 w-4 text-amber-400" />
                    <span>Match Status Control</span>
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Current: {liveControlMatch.status}
                  </span>
                </div>
                {!isOwner &&
                (liveControlMatch.status === 'Completed' ||
                  liveControlMatch.status === 'Cancelled') ? (
                  <div className="rounded-xl border border-white/10 bg-[#050507] px-3 py-2.5 text-xs text-zinc-400 flex items-center gap-2">
                    <Lock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    <span>
                      Match is {liveControlMatch.status}. Only Super Admin can change Completed or Cancelled statuses.
                    </span>
                  </div>
                ) : (
                  <div
                    className={`grid gap-2 ${
                      isOwner ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
                    }`}
                  >
                    {(isOwner
                      ? (['Upcoming', 'Live', 'Completed', 'Cancelled'] as TournamentStatus[])
                      : (['Upcoming', 'Live'] as TournamentStatus[])
                    ).map((st) => {
                      const active = liveControlMatch.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            if (active) return;
                            try {
                              await onUpdateTournament(liveControlMatch.id, { status: st });
                              flashSuccess(`Match status updated to ${st}.`);
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to update match status.'
                              );
                            }
                          }}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#7C3AED] border-violet-400/60 text-white'
                              : 'bg-[#050507] border-white/10 text-zinc-300 hover:text-white hover:border-white/30'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-zinc-200">
                Match Control Actions
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(canManagePlayers || canCreateEditMatch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setControlMatchId(null);
                      void openRosterModal(liveControlMatch);
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold text-white flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Users className="h-4 w-4 text-amber-400 shrink-0" />
                      <span>Joined Players</span>
                    </span>
                    <span className="font-mono text-xs text-zinc-300 tabular-nums">
                      {liveControlMatch.joinedSlots}/{liveControlMatch.totalSlots}
                    </span>
                  </button>
                )}

                {canSubmitResults && onSavePointsTable && (
                  <button
                    type="button"
                    onClick={() => {
                      setControlMatchId(null);
                      void openPointsTableModal(liveControlMatch);
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/45 text-xs sm:text-sm font-semibold text-white flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Table2 className="h-4 w-4 text-amber-300 shrink-0" />
                      <span>Result &amp; Prize Manager</span>
                    </span>
                    {(liveControlMatch.pointsCount ?? 0) > 0 && (
                      <span className="font-mono text-xs text-amber-200 tabular-nums">
                        {liveControlMatch.pointsCount}
                      </span>
                    )}
                  </button>
                )}

                {canSubmitResults && onAssignMatchMvp && (
                  <button
                    type="button"
                    onClick={() => {
                      setControlMatchId(null);
                      void openMvpModal(liveControlMatch);
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-[#1C1C20] hover:bg-amber-400/15 border border-amber-400/35 text-xs sm:text-sm font-semibold text-amber-300 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Crown className="h-4 w-4 shrink-0" />
                      <span>{liveControlMatch.mvpIgn ? 'Change Match MVP' : 'Assign Match MVP'}</span>
                    </span>
                    {liveControlMatch.mvpIgn && (
                      <span className="text-[11px] text-amber-200 truncate max-w-[90px]">
                        {liveControlMatch.mvpIgn}
                      </span>
                    )}
                  </button>
                )}

                {canSubmitResults && (
                  <button
                    type="button"
                    onClick={() => {
                      setControlMatchId(null);
                      setResultsMatch(liveControlMatch);
                      setResultsSummary(
                        liveControlMatch.pendingWinnerSummary ||
                          liveControlMatch.winnerSummary ||
                          ''
                      );
                      setResultsMarkCompleted(true);
                      setResultsMvpUserId(
                        liveControlMatch.mvpUserId ? String(liveControlMatch.mvpUserId) : ''
                      );
                      setResultsMvpNote('');
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold text-white flex items-center gap-2 cursor-pointer"
                  >
                    <ClipboardCheck className="h-4 w-4 text-zinc-300 shrink-0" />
                    <span>Submit Results Summary</span>
                  </button>
                )}

                {canCreateEditMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      setControlMatchId(null);
                      void openEditMatchModal(liveControlMatch);
                    }}
                    className="min-h-[46px] px-4 rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold text-zinc-100 flex items-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="h-4 w-4 text-zinc-300 shrink-0" />
                    <span>Edit Match Details</span>
                  </button>
                )}

                {canCreateEditMatch && (
                  <button
                    type="button"
                    onClick={() => openDuplicateMatchForm(liveControlMatch)}
                    className="min-h-[46px] px-4 rounded-xl bg-[#161224] hover:bg-[#7C3AED] border border-violet-400/45 text-xs sm:text-sm font-semibold text-violet-200 hover:text-white flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Copy className="h-4 w-4 shrink-0" />
                    <span>Duplicate Match</span>
                  </button>
                )}

                {canCreateEditMatch && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteMatchId((prev) =>
                        prev === liveControlMatch.id ? null : liveControlMatch.id
                      )
                    }
                    className="min-h-[46px] px-4 rounded-xl bg-[#18181B] hover:bg-red-500/15 border border-red-500/35 text-xs sm:text-sm font-semibold text-red-300 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" />
                    <span>Delete Match</span>
                  </button>
                )}
              </div>

              {canCreateEditMatch && confirmDeleteMatchId === liveControlMatch.id && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs text-red-200">
                    Delete <span className="font-semibold text-white">{liveControlMatch.title}</span> permanently? Joined players will be refunded.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMatchId(null)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#1C1C20] text-xs font-semibold text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deletingMatchId === liveControlMatch.id}
                      onClick={async () => {
                        setDeletingMatchId(liveControlMatch.id);
                        try {
                          await onDeleteTournament(liveControlMatch.id);
                          setConfirmDeleteMatchId(null);
                          setControlMatchId(null);
                          flashSuccess(`Deleted ${liveControlMatch.title}.`);
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Failed to delete match.'
                          );
                        } finally {
                          setDeletingMatchId(null);
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
                    >
                      {deletingMatchId === liveControlMatch.id ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        ) : null;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Match controls for ${liveControlMatch.title}`}
            onClick={() => setControlMatchId(null)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#111113] border border-white/20 p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    {isOwner ? 'Super Admin Match Control' : 'Staff Match Control'}
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                    {liveControlMatch.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close match controls"
                  onClick={() => setControlMatchId(null)}
                  className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <MatchContextHeader match={liveControlMatch} customModes={customModes} />

              {controlFocusSection === 'rooms' ? (
                <>
                  {roomVaultSection}
                  {matchControlsSection}
                </>
              ) : (
                <>
                  {matchControlsSection}
                  {roomVaultSection}
                </>
              )}

              {!roomVaultSection && !matchControlsSection && (
                <div className="rounded-xl border border-white/15 bg-[#050505] p-4 text-xs text-zinc-400">
                  No match control permissions are currently enabled on this account.
                </div>
              )}

              <button
                type="button"
                onClick={() => setControlMatchId(null)}
                className="w-full min-h-[44px] rounded-xl bg-[#1C1C20] hover:bg-white/10 border border-white/15 text-sm font-semibold text-zinc-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
