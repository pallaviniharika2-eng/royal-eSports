import React, { useMemo, useRef, useState } from 'react';
import {
  PlusCircle,
  ArrowUpRight,
  ArrowDownLeft,
  History,
  Copy,
  Check,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  ArrowDown,
  Swords,
  Gift,
  ChevronRight,
  Upload,
  Image as ImageIcon,
  X,
  Trash2,
  Maximize2,
} from 'lucide-react';
import {
  compressImageToDataUrl,
  formatCurrencyFullName,
  formatMatchTime,
  resolveBrandConfig,
  triggerTactileFeedback,
} from '../lib/api';
import { WalletRequest, WalletSummary, WalletTransaction, WhiteLabelBrandConfig } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';

type WalletTab = 'ledger' | 'deposit' | 'withdraw';
type QuickActionKey = 'deposit' | 'withdraw' | 'matches' | 'refer';
type LedgerFilter = 'all' | 'winnings' | 'deposits' | 'withdrawals' | 'entries';

interface WalletViewProps {
  balance: number;
  userIgn?: string;
  userUid?: string;
  summary: WalletSummary;
  transactions: WalletTransaction[];
  requests: WalletRequest[];
  branding?: WhiteLabelBrandConfig;
  loading: boolean;
  soundHaptics: boolean;
  onRefresh: () => Promise<void>;
  onGoToMatches?: () => void;
  onGoToReferrals?: () => void;
  onRequestDeposit: (payload: {
    amount: number;
    method: string;
    reference: string;
    screenshotUrl?: string;
  }) => Promise<void>;
  onRequestWithdraw: (payload: {
    amount: number;
    method: string;
    destination: string;
  }) => Promise<void>;
}

const DEPOSIT_AMOUNTS = [100, 250, 500, 1000];
const WITHDRAW_AMOUNTS = [100, 300, 500, 1000];
const MERCHANT_UPI = 'brutalera@upi';

export const WalletView: React.FC<WalletViewProps> = ({
  balance,
  userIgn = 'BRUTAL PLAYER',
  userUid = '0000',
  summary,
  transactions,
  requests,
  branding,
  loading,
  soundHaptics,
  onRefresh,
  onGoToMatches,
  onGoToReferrals,
  onRequestDeposit,
  onRequestWithdraw,
}) => {
  const brand = resolveBrandConfig(branding);
  const currencyFull = formatCurrencyFullName(brand);
  const [activeTab, setActiveTab] = useState<WalletTab>('ledger');
  const [selectedQuickAction, setSelectedQuickAction] = useState<QuickActionKey>('deposit');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Deposit state
  const [depAmount, setDepAmount] = useState('250');
  const [depMethod, setDepMethod] = useState('UPI');
  const [depReference, setDepReference] = useState('');
  const [depScreenshot, setDepScreenshot] = useState('');
  const [depShotProcessing, setDepShotProcessing] = useState(false);
  const [depShotError, setDepShotError] = useState<string | null>(null);
  const depShotInputRef = useRef<HTMLInputElement | null>(null);
  const [submittingDep, setSubmittingDep] = useState(false);

  // Withdraw state
  const [wdAmount, setWdAmount] = useState('100');
  const [wdMethod, setWdMethod] = useState('UPI');
  const [wdDestination, setWdDestination] = useState('');
  const [submittingWd, setSubmittingWd] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hideBalance, setHideBalance] = useState(false);
  const [previewScreenshot, setPreviewScreenshot] = useState<{ src: string; title: string } | null>(
    null
  );

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (ledgerFilter === 'all') return true;
      const lower = tx.type.toLowerCase();
      if (ledgerFilter === 'winnings') return lower.includes('winning') || lower.includes('bonus');
      if (ledgerFilter === 'deposits') return lower.includes('deposit');
      if (ledgerFilter === 'withdrawals') return lower.includes('withdraw');
      if (ledgerFilter === 'entries') return lower.includes('entry') || lower.includes('refund');
      return true;
    });
  }, [transactions, ledgerFilter]);

  const handleCopyUpi = async () => {
    triggerTactileFeedback(soundHaptics);
    try {
      await navigator.clipboard.writeText(MERCHANT_UPI);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleScreenshotSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDepShotError(null);
    setDepShotProcessing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900);
      triggerTactileFeedback(soundHaptics);
      setDepScreenshot(dataUrl);
    } catch (err) {
      setDepShotError(err instanceof Error ? err.message : 'Unable to load selected screenshot.');
    } finally {
      setDepShotProcessing(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmittingDep(true);
    try {
      await onRequestDeposit({
        amount: Number(depAmount),
        method: depMethod,
        reference: depReference,
        screenshotUrl: depScreenshot || undefined,
      });
      triggerTactileFeedback(soundHaptics);
      setDepReference('');
      setDepScreenshot('');
      setDepShotError(null);
      setNotice('Deposit request submitted! Marshals will verify your UTR and credit Brutal Coins.');
      setActiveTab('ledger');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit deposit request.');
    } finally {
      setSubmittingDep(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmittingWd(true);
    try {
      await onRequestWithdraw({
        amount: Number(wdAmount),
        method: wdMethod,
        destination: wdDestination,
      });
      triggerTactileFeedback(soundHaptics);
      setWdDestination('');
      setNotice('Withdrawal requested! Brutal Coins are held securely while payout is processed.');
      setActiveTab('ledger');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request withdrawal.');
    } finally {
      setSubmittingWd(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {brand.currencyName} Wallet &amp; Payouts
          </h2>
          <p className="text-xs text-zinc-400">
            Add {currencyFull} via UPI, withdraw winnings, and track every verified ledger entry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerTactileFeedback(soundHaptics);
            void onRefresh();
          }}
          aria-label="Refresh wallet"
          className="min-h-[42px] px-3.5 rounded-xl bg-[#111113] hover:bg-[#1C1C20] border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Sync</span>
        </button>
      </div>

      {/* Spendable Balance + Brutal Pass Card + Quick Action Dock */}
      <section className="rounded-3xl border border-violet-500/25 bg-gradient-to-b from-[#1E1035] via-[#130D1E] to-[#111116] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col items-center text-center space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300">
            <span>Spendable Balance</span>
            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setHideBalance((prev) => !prev);
              }}
              aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
              className="h-7 w-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              {hideBalance ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="flex items-baseline justify-center gap-2">
            <p className="font-mono text-4xl sm:text-5xl font-extrabold text-white tabular-nums tracking-tight">
              {hideBalance ? '••••••' : balance.toLocaleString()}
            </p>
            <span className="text-sm font-bold text-violet-300 inline-flex items-center gap-1">
              <BrutalCoinIcon className="h-5 w-5 shrink-0" />
              <span>{brand.currencySymbol}</span>
            </span>
          </div>
        </div>

        {/* Stacked Brutal Pass Card + 4 Circular Quick Actions Dock */}
        <div className="max-w-xl mx-auto">
          <div className="w-[94%] mx-auto rounded-t-2xl border border-b-0 border-violet-500/30 bg-gradient-to-r from-[#2D1458] via-[#211040] to-[#150C26] px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-violet-100 inline-flex items-center gap-1 truncate">
              <span className="truncate">{userIgn}</span>
              <ChevronRight className="h-3.5 w-3.5 text-violet-300 shrink-0" />
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono text-xs text-zinc-200 tabular-nums tracking-wider">
                •••• {userUid.slice(-4)}
              </span>
              <BrutalCoinIcon className="h-5 w-5 shrink-0" />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#121218] px-3 py-4 grid grid-cols-4 gap-2 shadow-[0_14px_30px_rgba(0,0,0,0.65)]">
            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setSelectedQuickAction('deposit');
                setError(null);
                setActiveTab('deposit');
              }}
              className="flex flex-col items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <span
                className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                  selectedQuickAction === 'deposit'
                    ? 'bg-[#7C3AED] hover:bg-violet-500 text-white border border-violet-400/50 shadow-[0_8px_20px_rgba(124,58,237,0.45)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white'
                }`}
              >
                <ArrowDown className="h-5 w-5" />
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  selectedQuickAction === 'deposit'
                    ? 'font-semibold text-white'
                    : 'font-medium text-zinc-200'
                }`}
              >
                Deposit
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setSelectedQuickAction('withdraw');
                setError(null);
                setActiveTab('withdraw');
              }}
              className="flex flex-col items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <span
                className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                  selectedQuickAction === 'withdraw'
                    ? 'bg-[#7C3AED] hover:bg-violet-500 text-white border border-violet-400/50 shadow-[0_8px_20px_rgba(124,58,237,0.45)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white'
                }`}
              >
                <ArrowUpRight className="h-5 w-5" />
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  selectedQuickAction === 'withdraw'
                    ? 'font-semibold text-white'
                    : 'font-medium text-zinc-200'
                }`}
              >
                Withdraw
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setSelectedQuickAction('matches');
                if (onGoToMatches) {
                  onGoToMatches();
                } else {
                  setActiveTab('ledger');
                }
              }}
              className="flex flex-col items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <span
                className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                  selectedQuickAction === 'matches'
                    ? 'bg-[#7C3AED] hover:bg-violet-500 text-white border border-violet-400/50 shadow-[0_8px_20px_rgba(124,58,237,0.45)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white'
                }`}
              >
                <Swords className="h-5 w-5" />
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  selectedQuickAction === 'matches'
                    ? 'font-semibold text-white'
                    : 'font-medium text-zinc-200'
                }`}
              >
                Matches
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setSelectedQuickAction('refer');
                if (onGoToReferrals) {
                  onGoToReferrals();
                } else {
                  setActiveTab('ledger');
                }
              }}
              className="flex flex-col items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <span
                className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                  selectedQuickAction === 'refer'
                    ? 'bg-[#7C3AED] hover:bg-violet-500 text-white border border-violet-400/50 shadow-[0_8px_20px_rgba(124,58,237,0.45)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white'
                }`}
              >
                <Gift className="h-5 w-5" />
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  selectedQuickAction === 'refer'
                    ? 'font-semibold text-white'
                    : 'font-medium text-zinc-200'
                }`}
              >
                Refer
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-white/10">
          <div className="rounded-xl bg-black/35 border border-white/10 p-3">
            <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider">
              Winnings
            </p>
            <p className="font-mono text-sm sm:text-base font-bold text-emerald-400 tabular-nums mt-0.5">
              +{summary.totalWinnings.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-black/35 border border-white/10 p-3">
            <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider">
              Added
            </p>
            <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums mt-0.5">
              +{summary.totalDeposited.toLocaleString()}
            </p>
            {summary.pendingDeposits > 0 && (
              <p className="text-[10px] font-mono text-violet-300 mt-0.5">
                {summary.pendingDeposits} pending
              </p>
            )}
          </div>
          <div className="rounded-xl bg-black/35 border border-white/10 p-3">
            <p className="text-[10px] sm:text-xs text-zinc-400 uppercase tracking-wider">
              Withdrawn
            </p>
            <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums mt-0.5">
              {summary.totalWithdrawn.toLocaleString()}
            </p>
            {summary.pendingWithdrawals > 0 && (
              <p className="text-[10px] font-mono text-violet-300 mt-0.5">
                {summary.pendingWithdrawals} held
              </p>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-violet-500/40 bg-[#150E22] px-4 py-3 text-sm text-white flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-violet-300 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-[#0E1713] px-4 py-3 text-sm text-white flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Action Switcher */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#111116] border border-white/10 w-full sm:w-auto sm:inline-flex">
        {(
          [
            { id: 'ledger', label: 'Transactions', icon: History },
            { id: 'deposit', label: 'Deposit BC', icon: PlusCircle },
            { id: 'withdraw', label: 'Withdraw', icon: ArrowUpRight },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                triggerTactileFeedback(soundHaptics);
                setError(null);
                setActiveTab(tab.id);
                if (tab.id === 'deposit' || tab.id === 'withdraw') {
                  setSelectedQuickAction(tab.id);
                }
              }}
              className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.38)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Add Brutal Coins (Deposit) Form */}
      {activeTab === 'deposit' && (
        <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <BrutalCoinIcon className="h-5 w-5 shrink-0" />
              <span>Add {brand.currencyName} to Wallet</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              1 {brand.currencySymbol} = ₹1 · Pay via UPI below and submit your 12-digit UTR / Reference ID.
            </p>
          </div>

          <div className="rounded-xl bg-[#050505] border border-white/20 p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                Official {brand.appName} UPI ID
              </p>
              <p className="font-mono text-base font-bold text-white mt-0.5">{MERCHANT_UPI}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
            >
              {copiedUpi ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedUpi ? 'Copied' : 'Copy UPI'}</span>
            </button>
          </div>

          <form onSubmit={handleDepositSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-zinc-300">Select Amount (BC)</label>
              <div className="grid grid-cols-4 gap-2">
                {DEPOSIT_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(soundHaptics);
                      setDepAmount(String(amt));
                    }}
                    className={`min-h-[42px] rounded-xl font-mono text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                      Number(depAmount) === amt
                        ? 'bg-white text-black border-white'
                        : 'bg-[#050505] text-zinc-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    +{amt} BC
                  </button>
                ))}
              </div>
              <input
                type="number"
                required
                min={10}
                max={50000}
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="Custom BC (min 10)"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white focus:outline-none focus:border-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Payment App
                </label>
                <select
                  value={depMethod}
                  onChange={(e) => setDepMethod(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white"
                >
                  <option value="UPI">UPI App</option>
                  <option value="GPay">Google Pay (GPay)</option>
                  <option value="PhonePe">PhonePe</option>
                  <option value="Paytm">Paytm</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  UTR / Transaction Ref ID
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={depReference}
                  onChange={(e) => setDepReference(e.target.value)}
                  placeholder="e.g. 432198765432"
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-zinc-300">
                  Transaction Screenshot <span className="text-zinc-500">(Optional)</span>
                </label>
                {depScreenshot && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(soundHaptics);
                      setDepScreenshot('');
                      setDepShotError(null);
                    }}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              <input
                ref={depShotInputRef}
                type="file"
                accept="image/*"
                onChange={handleScreenshotSelected}
                className="hidden"
              />

              {depScreenshot ? (
                <div className="rounded-xl border border-violet-500/35 bg-[#050507] p-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewScreenshot({
                        src: depScreenshot,
                        title: `Deposit Proof · ${depAmount || '0'} BC`,
                      })
                    }
                    className="relative h-16 w-16 rounded-lg overflow-hidden border border-white/15 bg-black shrink-0 cursor-pointer group"
                    title="Preview screenshot"
                  >
                    <img
                      src={depScreenshot}
                      alt="Transaction screenshot preview"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Maximize2 className="h-4 w-4 text-white" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">
                      Payment screenshot attached
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Sent directly to Owner for faster UTR verification.
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        disabled={depShotProcessing}
                        onClick={() => depShotInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="h-3 w-3" />
                        <span>{depShotProcessing ? 'Processing...' : 'Change'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewScreenshot({
                            src: depScreenshot,
                            title: `Deposit Proof · ${depAmount || '0'} BC`,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-[11px] font-semibold text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        <span>View</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={depShotProcessing}
                  onClick={() => depShotInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-white/20 hover:border-violet-400/60 bg-[#050507] hover:bg-[#130D1E] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-10 w-10 rounded-xl bg-violet-600/15 border border-violet-500/30 text-violet-300 flex items-center justify-center shrink-0">
                      <ImageIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {depShotProcessing ? 'Processing Screenshot...' : 'Upload Payment Screenshot'}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        Attach GPay, PhonePe, or Paytm receipt (JPG / PNG / WebP)
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-bold inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload</span>
                  </span>
                </button>
              )}
              {depShotError && <p className="text-xs text-rose-300">{depShotError}</p>}
            </div>

            <button
              type="submit"
              disabled={submittingDep || depShotProcessing}
              className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-bold cursor-pointer active:scale-[0.99] transition-all"
            >
              {submittingDep ? 'Submitting Deposit...' : 'Submit Deposit Request'}
            </button>
          </form>
        </section>
      )}

      {/* Withdraw Form */}
      {activeTab === 'withdraw' && (
        <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 sm:p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="font-display text-xl font-bold text-white">Withdraw Winnings</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Minimum withdrawal: 100 {brand.currencySymbol}. {brand.currencyName} are held securely and refunded automatically if declined.
            </p>
          </div>

          <form onSubmit={handleWithdrawSubmit} className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-zinc-300">Withdrawal Amount ({brand.currencySymbol})</label>
                <span className="font-mono text-zinc-400 tabular-nums">
                  Available: {balance.toLocaleString()} {brand.currencySymbol}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {WITHDRAW_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={balance < amt}
                    onClick={() => {
                      triggerTactileFeedback(soundHaptics);
                      setWdAmount(String(amt));
                    }}
                    className={`min-h-[42px] rounded-xl font-mono text-xs font-bold border transition-all cursor-pointer active:scale-95 disabled:opacity-35 ${
                      Number(wdAmount) === amt
                        ? 'bg-white text-black border-white'
                        : 'bg-[#050505] text-zinc-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {amt} BC
                  </button>
                ))}
              </div>
              <input
                type="number"
                required
                min={100}
                max={Math.max(100, balance)}
                value={wdAmount}
                onChange={(e) => setWdAmount(e.target.value)}
                placeholder="Min 100 BC"
                className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white focus:outline-none focus:border-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Payout Method
                </label>
                <select
                  value={wdMethod}
                  onChange={(e) => setWdMethod(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white"
                >
                  <option value="UPI">UPI Transfer</option>
                  <option value="Paytm">Paytm Wallet</option>
                  <option value="Free Fire Redeem Code">Free Fire Redeem Code</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {wdMethod === 'Free Fire Redeem Code'
                    ? 'Email / WhatsApp for Code'
                    : wdMethod === 'Paytm'
                    ? 'Paytm Number'
                    : 'Your UPI ID'}
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={wdDestination}
                  onChange={(e) => setWdDestination(e.target.value)}
                  placeholder={
                    wdMethod === 'Free Fire Redeem Code'
                      ? 'player@email.com'
                      : wdMethod === 'Paytm'
                      ? '9876543210'
                      : 'name@okaxis'
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingWd || balance < 100}
              className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-50 text-black text-sm font-bold cursor-pointer active:scale-[0.99] transition-all"
            >
              {submittingWd ? 'Submitting Withdrawal...' : 'Request Payout'}
            </button>
          </form>
        </section>
      )}

      {/* Ledger & Requests */}
      {activeTab === 'ledger' && (
        <div className="space-y-6">
          {/* Wallet Requests Status */}
          {requests.length > 0 && (
            <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-white" />
                <h3 className="font-display text-lg font-bold text-white">
                  Deposit & Payout Requests
                </h3>
              </div>

              <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#050505]">
                {requests.slice(0, 8).map((r) => (
                  <div
                    key={r.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {r.requestType === 'deposit' ? 'Add Brutal Coins' : 'Withdrawal'} ·{' '}
                        <span className="font-mono tabular-nums">{r.amount} BC</span>
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {r.method} · {r.accountDetail} · {formatMatchTime(r.createdAt)}
                      </p>
                      {r.adminNote && (
                        <p className="text-xs text-zinc-300 mt-1">Marshal Note: {r.adminNote}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                      {r.screenshotUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerTactileFeedback(soundHaptics);
                            setPreviewScreenshot({
                              src: r.screenshotUrl!,
                              title: `Deposit Proof · ${r.amount} BC (${r.accountDetail})`,
                            });
                          }}
                          className="min-h-[30px] pl-1.5 pr-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-xs font-semibold text-violet-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <img
                            src={r.screenshotUrl}
                            alt="Receipt"
                            className="h-5 w-5 rounded object-cover"
                          />
                          <span>Screenshot</span>
                        </button>
                      )}
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                          r.status === 'Approved'
                            ? 'bg-white text-black border-white'
                            : r.status === 'Rejected'
                            ? 'bg-[#18181B] text-zinc-400 border-white/20'
                            : 'bg-[#1C1C20] text-white border-white/40'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Filterable Transaction Ledger */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="font-display text-xl font-bold text-white">Transaction History</h3>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'winnings', label: 'Winnings' },
                    { id: 'deposits', label: 'Deposits' },
                    { id: 'withdrawals', label: 'Withdrawals' },
                    { id: 'entries', label: 'Entries & Refunds' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(soundHaptics);
                      setLedgerFilter(f.id);
                    }}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      ledgerFilter === f.id
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#050507] text-zinc-400 border border-white/10 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-xl bg-[#1C1C20] animate-pulse" />
                ))}
              </div>
            ) : filteredTransactions.length === 0 ? (
              <p className="text-sm text-zinc-400 text-center py-8">
                No transactions match this filter yet.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/10 bg-[#08080A]">
                {filteredTransactions.map((tx) => {
                  const isCredit = tx.amount > 0;
                  return (
                    <div
                      key={tx.id}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 border ${
                            isCredit
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                              : 'bg-white/[0.06] border-white/10 text-zinc-200'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{tx.description}</p>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            {formatMatchTime(tx.createdAt)} · {tx.type}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`font-mono text-sm font-bold tabular-nums ${
                            isCredit ? 'text-emerald-400' : 'text-white'
                          }`}
                        >
                          {isCredit ? `+${tx.amount.toLocaleString()}` : tx.amount.toLocaleString()} BC
                        </p>
                        <p className="text-[11px] text-zinc-500">{tx.status}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {previewScreenshot && (
        <div
          className="fixed inset-0 z-50 bg-black/85 p-4 flex items-center justify-center"
          onClick={() => setPreviewScreenshot(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/20 bg-[#111116] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-white truncate">{previewScreenshot.title}</p>
              <button
                type="button"
                onClick={() => setPreviewScreenshot(null)}
                aria-label="Close screenshot preview"
                className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-black border border-white/10 flex items-center justify-center max-h-[70vh]">
              <img
                src={previewScreenshot.src}
                alt={previewScreenshot.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
