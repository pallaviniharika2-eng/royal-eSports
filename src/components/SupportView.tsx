import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Send,
  MessageSquare,
  ExternalLink,
  Mail,
  HelpCircle,
  CheckCircle2,
  Instagram,
  MessageCircle,
  X,
} from 'lucide-react';
import { buildWhatsAppSupportUrl, formatMatchTime, triggerTactileFeedback } from '../lib/api';
import { CommunityLinks, FaqItem, SupportTicket, TicketCategory } from '../types';

const CATEGORIES: TicketCategory[] = [
  'Room ID Issue',
  'Match Result Dispute',
  'Account/UID Issue',
  'General Help',
];

interface SupportViewProps {
  faqs: FaqItem[];
  links: CommunityLinks;
  tickets: SupportTicket[];
  soundHaptics: boolean;
  appName?: string;
  userIgn?: string;
  userUid?: string;
  onBackToSettings?: () => void;
  onCreateTicket: (payload: {
    category: TicketCategory;
    matchId: string;
    message: string;
  }) => Promise<void>;
}

export const SupportView: React.FC<SupportViewProps> = ({
  faqs,
  links,
  tickets,
  soundHaptics,
  appName = 'ROYAL ESPORTS',
  userIgn,
  userUid,
  onBackToSettings,
  onCreateTicket,
}) => {
  const [openFaqId, setOpenFaqId] = useState<number | null>(faqs[0]?.id ?? null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [category, setCategory] = useState<TicketCategory>('Room ID Issue');
  const [matchId, setMatchId] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedNotice(false);
    setSubmitting(true);
    try {
      await onCreateTicket({ category, matchId, message });
      triggerTactileFeedback(soundHaptics);
      setMatchId('');
      setMessage('');
      setSubmittedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        {onBackToSettings && (
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(soundHaptics);
              onBackToSettings();
            }}
            aria-label="Back to Settings"
            className="min-h-[42px] px-3.5 rounded-xl bg-[#111113] hover:bg-[#1C1C20] border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shrink-0"
          >
            <ChevronLeft className="h-4 w-4 text-white" />
            <span>Settings</span>
          </button>
        )}
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-none">
            Customer Support & Helpdesk
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Share problems on Telegram, Instagram, or WhatsApp, or raise an in-app Marshal ticket.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: FAQ + Community Channels */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-white shrink-0" />
              <h3 className="font-display text-xl font-bold text-white">Quick FAQ</h3>
            </div>

            <div className="divide-y divide-white/10 border-t border-white/15">
              {faqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="py-1">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        triggerTactileFeedback(soundHaptics);
                        setOpenFaqId(isOpen ? null : faq.id);
                      }}
                      className="w-full min-h-[48px] py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-3 text-left text-sm font-semibold text-zinc-100 hover:text-white active:bg-white/5 cursor-pointer transition-colors"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-white' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-3 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                        {faq.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div>
              <h3 className="font-display text-xl font-bold text-white">
                Share Your Problem Directly
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Message {appName} Marshals on Telegram, Instagram, or WhatsApp with your UID & screenshot.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={links.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(soundHaptics)}
                className="min-h-[52px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/20 hover:border-white/50 px-4 py-3 flex items-center justify-between gap-2 text-sm font-semibold text-white transition-all cursor-pointer active:scale-[0.98]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Send className="h-4 w-4 text-white shrink-0" />
                  <span>Telegram Support</span>
                </span>
                <ExternalLink className="h-4 w-4 text-zinc-400 shrink-0" />
              </a>

              <a
                href={links.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(soundHaptics)}
                className="min-h-[52px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/20 hover:border-white/50 px-4 py-3 flex items-center justify-between gap-2 text-sm font-semibold text-white transition-all cursor-pointer active:scale-[0.98]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Instagram className="h-4 w-4 text-white shrink-0" />
                  <span>Instagram DM</span>
                </span>
                <ExternalLink className="h-4 w-4 text-zinc-400 shrink-0" />
              </a>

              <a
                href={buildWhatsAppSupportUrl(links.whatsappUrl, userIgn, userUid)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(soundHaptics)}
                className="min-h-[52px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/20 hover:border-white/50 px-4 py-3 flex items-center justify-between gap-2 text-sm font-semibold text-white transition-all cursor-pointer active:scale-[0.98]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageCircle className="h-4 w-4 text-white shrink-0" />
                  <span>WhatsApp Helpdesk</span>
                </span>
                <ExternalLink className="h-4 w-4 text-zinc-400 shrink-0" />
              </a>

              <a
                href={`mailto:${links.supportEmail}`}
                onClick={() => triggerTactileFeedback(soundHaptics)}
                className="min-h-[52px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/15 hover:border-white/40 px-4 py-3 flex items-center justify-between gap-2 text-sm font-medium text-white transition-all cursor-pointer active:scale-[0.98]"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Mail className="h-4 w-4 text-zinc-300 shrink-0" />
                  <span className="truncate">{links.supportEmail}</span>
                </span>
                <ExternalLink className="h-4 w-4 text-zinc-400 shrink-0" />
              </a>
            </div>
          </section>
        </div>

        {/* Right Column: Raise Support Ticket + Ticket History */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-white shrink-0" />
              <h3 className="font-display text-xl font-bold text-white">Raise a Support Ticket</h3>
            </div>

            {error && (
              <div className="rounded-xl border border-white/40 bg-[#18181B] px-4 py-3 text-sm text-white">
                {error}
              </div>
            )}
            {submittedNotice && (
              <div className="rounded-xl border border-white/35 bg-[#18181B] px-4 py-3 text-sm text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Ticket submitted. Marshals will respond shortly.</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Issue Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TicketCategory)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white cursor-pointer"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Match ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={matchId}
                    onChange={(e) => setMatchId(e.target.value)}
                    placeholder="e.g. BE-002"
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Describe Your Issue
                </label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Include your Free Fire UID, slot number, or match details..."
                  className="w-full rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Submitting Ticket...' : 'Submit Ticket'}</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <h3 className="font-display text-xl font-bold text-white">Your Ticket Tracker</h3>
            {tickets.length === 0 ? (
              <p className="text-sm text-zinc-400">No support tickets submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {tickets.map((ticket) => (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(soundHaptics);
                      setSelectedTicket(ticket);
                    }}
                    className="w-full text-left rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/15 hover:border-white/50 p-4 space-y-2.5 transition-all cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-zinc-300">
                        <span className="font-mono font-semibold text-white">#{ticket.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ticket.category}</span>
                        {ticket.matchId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-zinc-400">{ticket.matchId}</span>
                          </>
                        )}
                      </div>
                      <span
                        className={`font-semibold ${
                          ticket.status === 'Resolved'
                            ? 'text-white'
                            : ticket.status === 'In Review'
                            ? 'text-zinc-200'
                            : 'text-zinc-400'
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-200 leading-relaxed line-clamp-2">
                      {ticket.message}
                    </p>
                    {ticket.adminReply && (
                      <div className="pt-2 border-t border-white/10 text-xs text-zinc-300 leading-relaxed line-clamp-2">
                        <span className="font-semibold text-white">Marshal Reply: </span>
                        {ticket.adminReply}
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span className="font-mono tabular-nums">
                        Updated {formatMatchTime(ticket.updatedAt)}
                      </span>
                      <span className="text-zinc-300 inline-flex items-center gap-0.5 font-medium">
                        <span>Inspect</span>
                        <ChevronRight className="h-3 w-3" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Ticket Inspection Modal */}
      {selectedTicket && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-modal-title"
          onClick={() => setSelectedTicket(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#111113] border border-white/20 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-zinc-300">
                  Ticket #{selectedTicket.id} · {selectedTicket.category}
                  {selectedTicket.matchId ? ` · ${selectedTicket.matchId}` : ''}
                </p>
                <h3
                  id="ticket-modal-title"
                  className="font-display text-2xl font-bold text-white mt-0.5"
                >
                  Support Case Status: {selectedTicket.status}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                aria-label="Close ticket details"
                className="h-10 w-10 rounded-xl bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer active:scale-95 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#050505] border border-white/15 p-4 space-y-2">
              <p className="text-xs font-semibold text-zinc-400">Your Report</p>
              <p className="text-sm text-zinc-100 leading-relaxed">{selectedTicket.message}</p>
            </div>

            <div className="rounded-xl bg-[#050505] border border-white/15 p-4 space-y-2">
              <p className="text-xs font-semibold text-white">Marshal Response</p>
              <p className="text-sm text-zinc-200 leading-relaxed">
                {selectedTicket.adminReply ||
                  `A ${appName} Marshal is reviewing your case and will reply here shortly.`}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-zinc-500 pt-1">
              <span>Opened {formatMatchTime(selectedTicket.createdAt)}</span>
              <span>Updated {formatMatchTime(selectedTicket.updatedAt)}</span>
            </div>

            <button
              type="button"
              onClick={() => setSelectedTicket(null)}
              className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 text-sm font-semibold text-black cursor-pointer active:scale-95 transition-all"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
