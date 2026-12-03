import React from 'react';
import { X, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { formatMatchTime } from '../lib/api';
import { WalletTransaction } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';

interface WalletModalProps {
  open: boolean;
  balance: number;
  transactions: WalletTransaction[];
  loading: boolean;
  onClose: () => void;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  open,
  balance,
  transactions,
  loading,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#111113] border border-white/20 overflow-hidden"
      >
        <div className="p-5 sm:p-6 border-b border-white/15 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-amber-400/30 flex items-center justify-center">
              <BrutalCoinIcon className="h-6 w-6" />
            </div>
            <div>
              <h2 id="wallet-modal-title" className="font-display text-2xl font-bold text-white">
                Brutal Coins Ledger
              </h2>
              <p className="text-xs text-zinc-400">
                Transparent BC balance & tournament reward history
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet ledger"
            className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 bg-[#050505] border-b border-white/15 flex items-center justify-between">
          <div>
            <p className="text-xs text-zinc-400">Available Brutal Coins</p>
            <p className="font-mono text-3xl font-bold text-white tabular-nums mt-0.5 flex items-center gap-2">
              <BrutalCoinIcon className="h-6 w-6 shrink-0" />
              <span>{balance.toLocaleString()} BC</span>
            </p>
          </div>
          <span className="text-xs font-medium text-zinc-200">Verified Ledger</span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-2.5">
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-[#1C1C20] animate-pulse" />
              ))}
            </div>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-8">
              No wallet transactions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/15 bg-[#050505]">
              {transactions.map((tx) => {
                const isCredit = tx.amount > 0;
                return (
                  <div
                    key={tx.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 border ${
                          isCredit
                            ? 'bg-white text-black border-white'
                            : 'bg-[#18181B] border-white/20 text-zinc-300'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="h-4 w-4" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{tx.description}</p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {tx.type} · {tx.status} · {formatMatchTime(tx.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                        isCredit ? 'text-white' : 'text-zinc-400'
                      }`}
                    >
                      {isCredit ? `+${tx.amount}` : tx.amount} BC
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
