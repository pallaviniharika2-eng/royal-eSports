import React, { useState } from 'react';
import { CheckCircle2, Copy, Crown } from 'lucide-react';
import {
  ASSETS,
  DEFAULT_BRAND_CONFIG,
  formatMatchCardBadge,
  formatMatchTime,
  getMapImage,
  getMatchStatusInfo,
  getPerKillPrize,
  getWinPrize,
  isBrScoringFormat,
} from '../lib/api';
import { CustomGameMode, Tournament } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';

export interface TournamentMatchCardProps {
  tournament: Tournament & {
    roomId?: string;
    roomPassword?: string;
    pendingWinnerSummary?: string;
  };
  customModes?: CustomGameMode[];
  modeImages?: Record<string, string>;
  brandEmblemUrl?: string;
  brandName?: string;
  brandShortTag?: string;
  currencySymbol?: string;
  nowMs?: number;
  ariaLabel?: string;
  onCardClick: () => void;
  actionLabel?: string;
  actionVariant?: 'primary' | 'secondary' | 'muted';
  actionIcon?: 'check';
  onActionClick?: () => void;
  secondaryActionLabel?: string;
  secondaryActionIcon?: 'duplicate';
  onSecondaryActionClick?: () => void;
  subLine?: React.ReactNode;
  extraMetaRow?: React.ReactNode;
}

export const TournamentMatchCard: React.FC<TournamentMatchCardProps> = ({
  tournament: t,
  customModes = [],
  modeImages,
  brandEmblemUrl,
  brandName = DEFAULT_BRAND_CONFIG.appName,
  brandShortTag = DEFAULT_BRAND_CONFIG.appShortTag,
  currencySymbol = DEFAULT_BRAND_CONFIG.currencySymbol,
  nowMs,
  ariaLabel,
  onCardClick,
  actionLabel = 'JOIN',
  actionVariant = 'primary',
  actionIcon,
  onActionClick,
  secondaryActionLabel,
  secondaryActionIcon,
  onSecondaryActionClick,
  subLine,
  extraMetaRow,
}) => {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const safeTotalSlots = Math.max(1, Number(t.totalSlots) || 1);
  const safeJoinedSlots = Math.max(0, Number(t.joinedSlots) || 0);
  const spotsLeft = Math.max(0, safeTotalSlots - safeJoinedSlots);
  const pct = Math.min(100, Math.round((safeJoinedSlots / safeTotalSlots) * 100));
  const isFull = spotsLeft === 0;
  const isClosed = t.status === 'Completed' || t.status === 'Cancelled';
  const statusInfo = getMatchStatusInfo(t, nowMs);

  const safePrizePool = Math.max(0, Number(t.prizePool) || 0);
  const safeEntryFee = Math.max(0, Number(t.entryFee) || 0);
  const isBR = isBrScoringFormat(t.format, customModes) || getPerKillPrize(t, customModes) > 0;
  const perKill = isBR ? Math.max(0, Number(getPerKillPrize(t, customModes)) || 0) : 0;
  const winPrize = Math.max(0, Number(getWinPrize(t)) || 0);

  const versionBadge = formatMatchCardBadge(t.format, t.mode, t.map);

  const customModeMatch = customModes.find(
    (cm) => cm.name.trim().toLowerCase() === String(t.format || '').trim().toLowerCase()
  );
  const customModeThumb = customModeMatch
    ? customModeMatch.imageUrl?.trim() || modeImages?.[`custom_${customModeMatch.id}`]?.trim()
    : undefined;
  const bannerSrc = t.imageUrl?.trim() || customModeThumb || getMapImage(t.map);
  const emblemSrc = brandEmblemUrl?.trim() || ASSETS.emblem;

  const spotsStatusText = isClosed
    ? statusInfo.label
    : t.roomLocked
    ? 'Room Locked'
    : isFull
    ? 'Lobby Full'
    : `Only ${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`;

  const spotsTextClass = isClosed
    ? 'text-zinc-400'
    : t.roomLocked || isFull
    ? 'text-amber-300'
    : 'text-rose-400';

  const buttonClass =
    actionVariant === 'primary'
      ? 'bg-[#7C3AED]/15 hover:bg-[#7C3AED] border-2 border-[#7C3AED] text-violet-200 hover:text-white shadow-[0_4px_14px_rgba(124,58,237,0.22)]'
      : actionVariant === 'secondary'
      ? 'bg-[#1D142C] hover:bg-[#291B40] border border-violet-400/50 text-violet-200'
      : 'bg-[#16161C] hover:bg-[#202028] border border-white/15 text-zinc-200 hover:text-white';

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={ariaLabel || `Open ${t.title}`}
      onClick={onCardClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onCardClick();
        }
      }}
      className="rounded-2xl border border-white/15 hover:border-violet-500/60 bg-[#0D0D11] overflow-hidden flex flex-col justify-between transition-all cursor-pointer active:scale-[0.99] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
    >
      {/* Top Full-Width Match Banner */}
      <div className="relative h-36 sm:h-40 w-full bg-[#14141B] overflow-hidden shrink-0">
        {!bannerFailed && bannerSrc ? (
          <img
            src={bannerSrc}
            alt={t.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="h-full w-full object-cover object-center pointer-events-none"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-[#230E3C] via-[#130C21] to-[#0D0D11] font-display text-lg font-extrabold tracking-widest text-violet-300/70">
            {brandShortTag}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D11] via-transparent to-black/30 pointer-events-none" />
        <span
          className={`absolute top-3 right-3 rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border backdrop-blur-sm ${statusInfo.badgeClass}`}
        >
          {statusInfo.label}
        </span>
      </div>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        {/* Circular Emblem + Match Title & Date */}
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-full overflow-hidden bg-[#14141B] border border-white/20 shrink-0 shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
            {!emblemFailed && emblemSrc ? (
              <img
                src={emblemSrc}
                alt={brandName}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="h-full w-full object-cover pointer-events-none"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-[#230E3C] to-[#0D0D11] font-display text-[11px] font-extrabold text-violet-300">
                {brandShortTag}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white leading-snug line-clamp-2">
              {t.title}
            </h3>
            <p className="text-xs font-mono text-zinc-400 tabular-nums mt-0.5 truncate">
              {formatMatchTime(t.startTime)}
            </p>
            {subLine}
          </div>
        </div>

        {/* 2x3 Centered Match Metrics Grid */}
        <div className="grid grid-cols-3 gap-x-2 gap-y-3.5 text-center">
          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Prize Pool
            </p>
            <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums inline-flex items-center justify-center gap-1">
              <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
              <span>
                {safePrizePool.toLocaleString()} {currencySymbol}
              </span>
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              {isBR ? 'Per Kill' : 'Win Prize'}
            </p>
            <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums inline-flex items-center justify-center gap-1">
              <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
              <span>
                {(isBR ? perKill : winPrize).toLocaleString()} {currencySymbol}
              </span>
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Entry Fee
            </p>
            <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums inline-flex items-center justify-center gap-1">
              <BrutalCoinIcon className="h-3.5 w-3.5 shrink-0" />
              <span>
                {t.entryType === 'Free' ? 'Free' : `${safeEntryFee} ${currencySymbol}`}
              </span>
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Type
            </p>
            <p className="font-display text-xs sm:text-sm font-extrabold text-white uppercase tracking-wide truncate">
              {t.mode}
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Version
            </p>
            <p className="font-display text-xs sm:text-sm font-extrabold text-white uppercase tracking-wide truncate">
              {versionBadge}
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
              Map
            </p>
            <p className="font-display text-xs sm:text-sm font-extrabold text-white uppercase tracking-wide truncate">
              {t.map}
            </p>
          </div>
        </div>

        {(t.mvpIgn || extraMetaRow) && (
          <div className="space-y-1">
            {t.mvpIgn && (
              <p className="text-xs text-amber-300 font-semibold inline-flex items-center gap-1.5 truncate">
                <Crown className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">MVP: {t.mvpIgn}</span>
              </p>
            )}
            {extraMetaRow}
          </div>
        )}

        {/* Bottom Progress Bar + Action Button */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <div className="flex-1 min-w-[120px] space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-white/12 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isFull ? 'bg-amber-400' : 'bg-[#7C3AED]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={`font-medium truncate ${spotsTextClass}`}>
                {spotsStatusText}
              </span>
              <span className="font-mono font-semibold text-zinc-200 tabular-nums shrink-0">
                {safeJoinedSlots}/{safeTotalSlots}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {secondaryActionLabel && onSecondaryActionClick && (
              <button
                type="button"
                aria-label={`${secondaryActionLabel} ${t.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSecondaryActionClick();
                }}
                className="min-h-[42px] px-3 rounded-xl bg-[#16161E] hover:bg-[#7C3AED] border border-violet-400/45 text-violet-200 hover:text-white font-display text-xs font-bold tracking-wider uppercase inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
              >
                {secondaryActionIcon === 'duplicate' && <Copy className="h-3.5 w-3.5 shrink-0" />}
                <span>{secondaryActionLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                (onActionClick ?? onCardClick)();
              }}
              className={`min-h-[42px] min-w-[96px] px-4 rounded-xl font-display text-xs sm:text-sm font-bold tracking-wider uppercase inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap ${buttonClass}`}
            >
              {actionIcon === 'check' && <CheckCircle2 className="h-4 w-4 text-violet-200" />}
              <span>{actionLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
