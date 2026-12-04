import React from 'react';
import { ArrowRight, ShieldCheck, Swords, UserPlus, Sparkles } from 'lucide-react';
import { formatCurrencyFullName, resolveBrandConfig, triggerTactileFeedback } from '../lib/api';
import { ReferralHubData, WhiteLabelBrandConfig } from '../types';
import { ReferralHubCard } from './ReferralHubCard';
import { BrutalCoinIcon } from './BrutalCoinIcon';

interface ReferralsViewProps {
  data: ReferralHubData | null;
  branding?: WhiteLabelBrandConfig;
  loading: boolean;
  soundHaptics: boolean;
  onOpenWallet: () => void;
  onBrowseMatches: () => void;
}

export const ReferralsView: React.FC<ReferralsViewProps> = ({
  data,
  branding,
  loading,
  soundHaptics,
  onOpenWallet,
  onBrowseMatches,
}) => {
  const brand = resolveBrandConfig(branding);
  const currencyFull = formatCurrencyFullName(brand);
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white uppercase">
            Refer &amp; Earn {brand.currencyName}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Build your squad and earn verified {brand.currencySymbol} payouts once your friends enter the arena.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(soundHaptics);
              onOpenWallet();
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#111113] hover:bg-[#1C1C20] border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
          >
            <BrutalCoinIcon className="h-4 w-4 shrink-0" />
            <span>Open {brand.currencySymbol} Wallet</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(soundHaptics);
              onBrowseMatches();
            }}
            className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
          >
            <span>Play Arena</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Referral Hub Card */}
      <ReferralHubCard data={data} loading={loading} soundHaptics={soundHaptics} appName={brand.appName} />

      {/* Clean 3-Step Zero-Abuse Breakdown */}
      <section
        aria-label="How Refer & Earn Works"
        className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-white shrink-0" />
          <h3 className="font-display text-lg font-bold text-white uppercase tracking-wide">
            How Verified Rewards Work
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-[#050505] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <UserPlus className="h-4 w-4 text-zinc-300 shrink-0" />
              <span>1. Share Code or Link</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Send your personal referral code or invite link to your Free Fire teammates before they sign up.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#050505] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Swords className="h-4 w-4 text-zinc-300 shrink-0" />
              <span>2. Friend Qualifies</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Your invite starts as Pending until your friend completes the Owner&apos;s qualifying action (preventing fake account abuse).
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#050505] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
              <span>3. {brand.currencyName} Credited</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Once qualified or approved by the Owner, {currencyFull} drop straight into your tournament wallet ledger.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
