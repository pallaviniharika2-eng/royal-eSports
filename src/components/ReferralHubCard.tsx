import React, { useMemo, useState } from 'react';
import {
  Users,
  Copy,
  Check,
  Share2,
  Link2,
  Clock,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { formatMatchTime, triggerTactileFeedback } from '../lib/api';
import { ReferralHubData, ReferralQualifyingRule } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';

interface ReferralHubCardProps {
  data: ReferralHubData | null;
  loading?: boolean;
  soundHaptics: boolean;
  appName?: string;
}

function getPendingLabel(rule: ReferralQualifyingRule): string {
  if (rule === 'paid_match') return 'Joined — Pending Paid Match';
  if (rule === 'profile_verified') return 'Joined — Pending Profile Verification';
  return 'Joined — Pending First Match';
}

function getRuleSummary(
  rule: ReferralQualifyingRule,
  rewardAmount: number,
  refereeBonusAmount: number
): string {
  const action =
    rule === 'paid_match'
      ? 'joins their 1st paid BC tournament'
      : rule === 'profile_verified'
      ? 'verifies their Free Fire IGN & UID in Settings'
      : 'joins their 1st tournament match';

  if (rewardAmount === 0 && refereeBonusAmount === 0) {
    return `Invites are tracked when a friend signs up and ${action}. Reward rate is currently set to 0 BC by Admin.`;
  }
  const friendPart =
    refereeBonusAmount > 0 ? ` Your friend also unlocks +${refereeBonusAmount} BC.` : '';
  return `You earn +${rewardAmount} BC only after your friend signs up and ${action}.${friendPart}`;
}

export const ReferralHubCard: React.FC<ReferralHubCardProps> = ({
  data,
  loading = false,
  soundHaptics,
  appName = 'ROYAL ESPORTS',
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | 'share' | null>(null);

  const inviteLink = useMemo(() => {
    const code = data?.referralCode || '';
    if (typeof window === 'undefined' || !code) return '';
    return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
  }, [data?.referralCode]);

  const copyValue = async (text: string, type: 'code' | 'link' | 'share') => {
    if (!text) return;
    triggerTactileFeedback(soundHaptics);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType((curr) => (curr === type ? null : curr)), 2000);
    } catch {
      // Ignore clipboard permission restrictions
    }
  };

  const handleShare = async () => {
    if (!data?.referralCode || !inviteLink) return;
    triggerTactileFeedback(soundHaptics);
    const shareText = `Join me on ${appName} Free Fire Tournaments! Use my referral code ${data.referralCode}: ${inviteLink}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${appName} — Squad Invite`,
          text: `Use my referral code ${data.referralCode} on ${appName} to compete for Brutal Coins (BC).`,
          url: inviteLink,
        });
        return;
      } catch {
        // Fallback to clipboard copy if user dismissed or Web Share blocked
      }
    }
    await copyValue(shareText, 'share');
  };

  if (loading && !data) {
    return (
      <section
        id="refer-earn-hub"
        className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-4 animate-pulse"
      >
        <div className="h-6 w-48 rounded bg-[#1C1C20]" />
        <div className="h-20 rounded-xl bg-[#050505]" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-16 rounded-xl bg-[#050505]" />
          <div className="h-16 rounded-xl bg-[#050505]" />
          <div className="h-16 rounded-xl bg-[#050505]" />
        </div>
      </section>
    );
  }

  if (!data) return null;

  const { config, stats, invites, referralCode, referredBy } = data;

  return (
    <section
      id="refer-earn-hub"
      aria-label="Refer and Earn Brutal Coins"
      className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-[#1C1C20] border border-amber-400/35 flex items-center justify-center shrink-0">
            <BrutalCoinIcon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white uppercase leading-none">
                Refer & Earn
              </h2>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                  config.enabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#18181B] text-zinc-400 border-white/20'
                }`}
              >
                {config.enabled
                  ? config.rewardAmount > 0
                    ? `+${config.rewardAmount} BC / Invite`
                    : '0 BC Mode'
                  : 'Paused'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              {config.enabled
                ? getRuleSummary(
                    config.qualifyingRule,
                    config.rewardAmount,
                    config.refereeBonusAmount
                  )
                : 'Refer & Earn rewards are currently paused by the Owner.'}
            </p>
          </div>
        </div>
      </div>

      {/* If the current player signed up via someone else's code */}
      {referredBy && (
        <div className="rounded-xl border border-white/20 bg-[#050505] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-zinc-200">
            <ShieldCheck className="h-4 w-4 text-white shrink-0" />
            <span>
              Invited by <strong className="text-white">{referredBy.referrerIgn}</strong>
            </span>
          </div>
          <span className="font-mono font-semibold text-zinc-300">
            {referredBy.status === 'completed'
              ? `Completed${
                  referredBy.refereeBonusAmount > 0
                    ? ` · +${referredBy.refereeBonusAmount} BC Credited`
                    : ''
                }`
              : referredBy.status === 'rejected'
              ? 'Not Eligible / Rejected by Owner'
              : `${getPendingLabel(referredBy.qualifyingRule)}${
                  referredBy.refereeBonusAmount > 0
                    ? ` (+${referredBy.refereeBonusAmount} BC on completion)`
                    : ''
                }`}
          </span>
        </div>
      )}

      {/* Referral Code + Copyable Invite Link + Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 rounded-xl bg-[#050505] border border-white/15 p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Your Referral Code
            </p>
            <p className="font-mono text-lg sm:text-xl font-bold text-white tracking-wider truncate mt-0.5">
              {referralCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyValue(referralCode, 'code')}
            className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
          >
            {copiedType === 'code' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>

        <div className="lg:col-span-7 rounded-xl bg-[#050505] border border-white/15 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
              <Link2 className="h-3 w-3" />
              <span>Invite Link</span>
            </p>
            <p className="font-mono text-xs text-zinc-300 truncate mt-1">{inviteLink}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyValue(inviteLink, 'link')}
              className="flex-1 sm:flex-initial min-h-[42px] px-3.5 rounded-xl bg-[#1C1C20] hover:bg-white/15 border border-white/20 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="flex-1 sm:flex-initial min-h-[42px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            >
              {copiedType === 'share' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied Invite</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 3-Column Stats */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-xl bg-[#050505] border border-white/15 p-3.5">
          <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider font-semibold">
            Friends Invited
          </p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totalInvited}
          </p>
        </div>
        <div className="rounded-xl bg-[#050505] border border-white/15 p-3.5">
          <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider font-semibold">
            Completed
          </p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums mt-1">
            {stats.completedCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#050505] border border-white/15 p-3.5">
          <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider font-semibold">
            Earned (BC)
          </p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-white tabular-nums mt-1 flex items-center gap-1.5">
            <BrutalCoinIcon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
            <span>{stats.totalEarnedBc.toLocaleString()}</span>
          </p>
        </div>
      </div>

      {/* Invite Activity & Qualification Status */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-zinc-300" />
            <span>Invited Squadmates ({invites.length})</span>
          </span>
          {stats.pendingCount > 0 && (
            <span className="font-mono text-zinc-400 tabular-nums">
              {stats.pendingCount} pending qualification
            </span>
          )}
        </div>

        {invites.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#050505] px-4 py-4 text-xs text-zinc-400">
            No friends invited yet. Share your code above — rewards unlock automatically once your friend completes their qualifying action.
          </div>
        ) : (
          <div className="divide-y divide-white/10 rounded-xl border border-white/15 bg-[#050505]">
            {invites.map((inv) => {
              const isDone = inv.status === 'completed';
              const isRejected = inv.status === 'rejected';
              return (
                <div
                  key={inv.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {inv.ign}{' '}
                      <span className="font-mono text-xs font-normal text-zinc-400">
                        UID {inv.maskedUid}
                      </span>
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                      Joined {formatMatchTime(inv.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isDone ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-black bg-white px-2.5 py-1 rounded-lg">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {inv.rewardAmount > 0
                            ? `Completed — +${inv.rewardAmount} BC Credited`
                            : 'Completed — Coins Credited'}
                        </span>
                      </span>
                    ) : isRejected ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 bg-[#18181B] border border-white/15 px-2.5 py-1 rounded-lg">
                        <span>Rejected by Owner</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 bg-[#18181B] border border-white/25 px-2.5 py-1 rounded-lg">
                        <Clock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span>{getPendingLabel(inv.qualifyingRule)}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
