import React, { useState } from 'react';
import {
  UserCog,
  Sliders,
  ShieldAlert,
  LogOut,
  CheckCircle2,
  ChevronDown,
  LifeBuoy,
  Send,
  Instagram,
  MessageCircle,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import {
  buildWhatsAppSupportUrl,
  formatCurrencyFullName,
  resolveBrandConfig,
  triggerTactileFeedback,
} from '../lib/api';
import { CommunityLinks, UserProfile, WhiteLabelBrandConfig } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';
import { PWAInstallButton } from './PWAInstallButton';

const POLICY_ITEMS = [
  {
    id: 'anti-hack',
    title: 'Zero-Tolerance Anti-Hack & Panel Policy',
    summary:
      'Any use of third-party injectors, headshot panels, config files, GFX exploits, or unauthorized emulators triggers immediate disqualification, forfeiture of all Brutal Coins (BC), and permanent UID ban.',
    details:
      'Marshals audit suspicious KD spikes and headshot percentages post-lobby. Device checks or screen-share verification may be requested before releasing high-tier prize pool payouts.',
  },
  {
    id: 'roster',
    title: 'Lobby Roster & Teaming Integrity',
    summary:
      'Players must enter custom rooms using the exact Free Fire UID submitted during registration. Cross-teaming in Solo or Duo lobbies results in instant match removal.',
    details:
      'Unregistered stand-ins will be kicked from the custom room prior to drop. Room IDs and passwords must never be shared outside your confirmed squad.',
  },
  {
    id: 'disputes',
    title: 'Result & Screenshot Dispute Guidelines',
    summary:
      'Save end-of-match scoreboard screenshots showing your UID and elimination count. Submit disputes via Customer Support within 30 minutes of match end.',
    details:
      'Include your Match ID, Slot #, and opposing player UID in the Support ticket so Marshals can verify replay logs before finalizing Brutal Coins payouts.',
  },
];

interface SettingsViewProps {
  user: UserProfile;
  links: CommunityLinks;
  branding?: WhiteLabelBrandConfig;
  onSaveProfile: (
    payload: Partial<
      Pick<
        UserProfile,
        'fullName' | 'ign' | 'uid' | 'notifyReminders' | 'soundHaptics' | 'cardView'
      >
    >
  ) => Promise<void>;
  onOpenWallet?: () => void;
  onOpenConsole?: () => void;
  onOpenSupport: () => void;
  onLogout: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  links,
  branding,
  onSaveProfile,
  onOpenWallet,
  onOpenConsole,
  onOpenSupport,
  onLogout,
}) => {
  const brand = resolveBrandConfig(branding);
  const currencyFull = formatCurrencyFullName(brand);
  const isManagementRole = user.role === 'owner' || user.role === 'staff';
  const [fullName, setFullName] = useState(user.fullName);
  const [ign, setIgn] = useState(user.ign);
  const [uid, setUid] = useState(user.uid);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [expandedPolicy, setExpandedPolicy] = useState<string | null>('anti-hack');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      await onSaveProfile({ fullName, ign, uid });
      triggerTactileFeedback(user.soundHaptics);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const togglePreference = async (
    patch: Partial<Pick<UserProfile, 'notifyReminders' | 'soundHaptics' | 'cardView'>>
  ) => {
    try {
      await onSaveProfile(patch);
      triggerTactileFeedback(patch.soundHaptics ?? user.soundHaptics);
    } catch {
      // Handled upstream
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Settings & Fair Play
        </h2>
        <p className="text-xs text-zinc-400">
          Manage your Free Fire identity, lobby preferences, and {brand.appName} policies.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-6">
          {/* Profile & Gaming Info */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <UserCog className="h-5 w-5 text-white shrink-0" />
              <h3 className="font-display text-xl font-bold text-white">
                Profile & Gaming Info
              </h3>
            </div>

            {error && (
              <div className="rounded-xl border border-white/40 bg-[#18181B] px-4 py-3 text-sm text-white">
                {error}
              </div>
            )}
            {savedNotice && (
              <div className="rounded-xl border border-white/35 bg-[#18181B] px-4 py-3 text-sm text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Gaming profile updated and synced.</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Free Fire IGN
                  </label>
                  <input
                    type="text"
                    required
                    value={ign}
                    onChange={(e) => setIgn(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Free Fire UID
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={uid}
                    onChange={(e) => setUid(e.target.value.replace(/\D/g, ''))}
                    className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-semibold transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Gaming Info'}
              </button>
            </form>
          </section>

          {/* App Preferences */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-white shrink-0" />
              <h3 className="font-display text-xl font-bold text-white">App Preferences</h3>
            </div>

            <div className="divide-y divide-white/10">
              <button
                type="button"
                role="switch"
                aria-checked={user.notifyReminders}
                onClick={() => togglePreference({ notifyReminders: !user.notifyReminders })}
                className="w-full text-left py-3.5 px-2 -mx-2 rounded-xl hover:bg-white/[0.03] active:bg-white/[0.06] flex items-center justify-between gap-4 cursor-pointer transition-colors"
              >
                <div>
                  <p className="text-sm font-medium text-white">Match Reminder Notifications</p>
                  <p className="text-xs text-zinc-400">
                    Alert when Room IDs go live 15 minutes before start
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative h-7 w-12 rounded-full transition-colors shrink-0 ${
                    user.notifyReminders ? 'bg-white' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full transition-transform mt-1 ${
                      user.notifyReminders ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={user.soundHaptics}
                onClick={() => togglePreference({ soundHaptics: !user.soundHaptics })}
                className="w-full text-left py-3.5 px-2 -mx-2 rounded-xl hover:bg-white/[0.03] active:bg-white/[0.06] flex items-center justify-between gap-4 cursor-pointer transition-colors"
              >
                <div>
                  <p className="text-sm font-medium text-white">Sound & Haptic Feedback</p>
                  <p className="text-xs text-zinc-400">
                    Tactile vibration on slot lock, copy, and tab navigation
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative h-7 w-12 rounded-full transition-colors shrink-0 ${
                    user.soundHaptics ? 'bg-white' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full transition-transform mt-1 ${
                      user.soundHaptics ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'
                    }`}
                  />
                </span>
              </button>

              <div className="pt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">Tournament Card Density</p>
                  <p className="text-xs text-zinc-400">
                    Switch between full map visuals or compact list cards
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#050505] border border-white/15 self-start">
                  <button
                    type="button"
                    aria-pressed={user.cardView === 'detailed'}
                    onClick={() => togglePreference({ cardView: 'detailed' })}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                      user.cardView === 'detailed'
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Detailed
                  </button>
                  <button
                    type="button"
                    aria-pressed={user.cardView === 'compact'}
                    onClick={() => togglePreference({ cardView: 'compact' })}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer active:scale-95 whitespace-nowrap ${
                      user.cardView === 'compact'
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Compact
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="lg:col-span-6 space-y-6">
          {/* Customer Support & Problem Sharing */}
          <section className="rounded-2xl border border-white/20 bg-[#111113] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-white text-black flex items-center justify-center shrink-0">
                  <LifeBuoy className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white leading-tight">
                    Customer Support & Helpdesk
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Share match issues, screenshots, or payout questions directly
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <a
                href={links.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(user.soundHaptics)}
                className="min-h-[54px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/15 hover:border-white/50 px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer active:scale-95"
              >
                <Send className="h-4 w-4 text-white" />
                <span className="text-[11px] font-semibold text-white">Telegram</span>
              </a>
              <a
                href={links.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(user.soundHaptics)}
                className="min-h-[54px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/15 hover:border-white/50 px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer active:scale-95"
              >
                <Instagram className="h-4 w-4 text-white" />
                <span className="text-[11px] font-semibold text-white">Instagram</span>
              </a>
              <a
                href={buildWhatsAppSupportUrl(links.whatsappUrl, user.ign, user.uid)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerTactileFeedback(user.soundHaptics)}
                className="min-h-[54px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/15 hover:border-white/50 px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer active:scale-95"
              >
                <MessageCircle className="h-4 w-4 text-white" />
                <span className="text-[11px] font-semibold text-white">WhatsApp</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerTactileFeedback(user.soundHaptics);
                onOpenSupport();
              }}
              className="w-full min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 px-4 py-2.5 text-sm font-bold text-black flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-2">
                <LifeBuoy className="h-4 w-4" />
                <span>Open Support Center, FAQ & Tickets</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </button>
          </section>

          {/* White-Label Rules & Fair Play */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-white shrink-0" />
              <h3 className="font-display text-xl font-bold text-white">
                {brand.appName} Rules & Fair Play
              </h3>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {POLICY_ITEMS.map((policy) => {
                const isOpen = expandedPolicy === policy.id;
                return (
                  <button
                    key={policy.id}
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      triggerTactileFeedback(user.soundHaptics);
                      setExpandedPolicy(isOpen ? null : policy.id);
                    }}
                    className={`w-full text-left rounded-xl bg-[#050505] border p-3.5 space-y-1.5 transition-all cursor-pointer active:scale-[0.99] ${
                      isOpen ? 'border-white/50' : 'border-white/15 hover:border-white/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-white">{policy.title}</p>
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-white' : ''
                        }`}
                      />
                    </div>
                    <p className="text-zinc-400">{policy.summary}</p>
                    {isOpen && (
                      <p className="pt-2 border-t border-white/10 text-xs text-zinc-200">
                        {policy.details}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Account Actions */}
          <section className="rounded-2xl border border-white/15 bg-[#111113] p-5 space-y-4">
            <h3 className="font-display text-xl font-bold text-white">Account Actions</h3>

            <div className="flex flex-col sm:flex-row gap-3">
              {isManagementRole ? (
                onOpenConsole && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(user.soundHaptics);
                      onOpenConsole();
                    }}
                    className="flex-1 min-h-[46px] rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 border border-violet-400/40 px-4 py-2.5 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    <ShieldCheck className="h-4 w-4 text-violet-300 shrink-0" />
                    <span>{user.role === 'owner' ? 'Open Owner Console' : 'Open Staff Console'}</span>
                  </button>
                )
              ) : (
                onOpenWallet && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerTactileFeedback(user.soundHaptics);
                      onOpenWallet();
                    }}
                    className="flex-1 min-h-[46px] rounded-xl bg-[#050505] hover:bg-[#1C1C20] border border-white/20 px-4 py-2.5 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                  >
                    <BrutalCoinIcon className="h-4 w-4 shrink-0" />
                    <span>{currencyFull} Wallet &amp; Payouts</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  triggerTactileFeedback(user.soundHaptics);
                  onLogout();
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 border border-white px-4 py-2.5 text-sm font-semibold text-black flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" />
                <span>Log Out</span>
              </button>
            </div>

            <PWAInstallButton variant="full" appName={brand.appName} />

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-zinc-500">
              <span>Signed in as {user.identifier}</span>
              <span className="font-mono">{brand.appName} v1.0</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
