import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Gift,
  LifeBuoy,
  LogOut,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { PRESET_AVATARS, resolveBrandConfig, triggerTactileFeedback } from '../lib/api';
import { UserProfile, WhiteLabelBrandConfig } from '../types';
import { BrutalCoinIcon } from './BrutalCoinIcon';
import { ImagePickerField } from './ImagePickerField';
import { PlayerAvatar } from './PlayerAvatar';

interface ProfileViewProps {
  token: string;
  user: UserProfile;
  branding?: WhiteLabelBrandConfig;
  onSaveProfile: (
    patch: Partial<
      Pick<UserProfile, 'fullName' | 'ign' | 'uid' | 'avatarUrl' | 'bio' | 'pinnedBadges'>
    >
  ) => Promise<void>;
  onOpenReferrals: () => void;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  branding,
  onSaveProfile,
  onOpenReferrals,
  onOpenWallet,
  onOpenSettings,
  onOpenSupport,
  onOpenAdmin,
  onLogout,
}) => {
  const brand = resolveBrandConfig(branding);
  const [editOpen, setEditOpen] = useState(false);

  const [fullName, setFullName] = useState(user.fullName);
  const [ign, setIgn] = useState(user.ign);
  const [uid, setUid] = useState(user.uid);
  const [bio, setBio] = useState(user.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || PRESET_AVATARS[0].url);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  useEffect(() => {
    setFullName(user.fullName);
    setIgn(user.ign);
    setUid(user.uid);
    setBio(user.bio ?? '');
    setAvatarUrl(user.avatarUrl || PRESET_AVATARS[0].url);
  }, [user]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      triggerTactileFeedback(user.soundHaptics);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // Ignore clipboard unavailability
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSaveProfile({
        fullName: fullName.trim(),
        ign: ign.trim(),
        uid: uid.trim(),
        bio: bio.trim(),
        avatarUrl: avatarUrl.trim(),
      });
      triggerTactileFeedback(user.soundHaptics);
      setEditOpen(false);
      setNotice('Player profile updated.');
      window.setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const isManagementRole = user.role === 'owner' || user.role === 'staff';
  const roleLabel =
    user.role === 'owner'
      ? 'Super Admin (Owner)'
      : user.role === 'staff'
      ? 'Staff / Moderator'
      : `${brand.appName} Competitor`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-400">
            Player Identity
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white uppercase mt-0.5">
            Player Profile
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Customize your Free Fire avatar, IGN, UID, and squad bio.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              setError(null);
              setEditOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap shadow-[0_6px_18px_rgba(124,58,237,0.38)]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit Profile</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onOpenSettings();
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#111116] hover:bg-[#191922] border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-violet-500/40 bg-[#150E22] px-4 py-3 text-xs font-semibold text-white flex items-center gap-2">
          <Check className="h-4 w-4 text-violet-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Personal Profile Identity Card */}
      <section className="rounded-3xl border border-violet-500/25 bg-gradient-to-br from-[#1E1035] via-[#111116] to-[#050507] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <PlayerAvatar
              src={user.avatarUrl}
              name={user.ign}
              sizeClass="h-16 w-16 sm:h-20 sm:w-20"
              roundedClass="rounded-2xl"
              textClass="text-lg"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                {roleLabel}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white truncate">
                {user.ign}
              </h3>
              <p className="text-xs text-zinc-400 truncate">
                {user.fullName} · {user.identifier}
              </p>
              {user.bio && (
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed pt-1">
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyUid}
              className="min-h-[42px] px-3.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-mono font-bold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <span className="tabular-nums">UID {user.uid}</span>
              {copiedUid ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>

            {!isManagementRole && (
              <button
                type="button"
                onClick={() => {
                  triggerTactileFeedback(user.soundHaptics);
                  onOpenWallet();
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-mono font-bold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all tabular-nums"
              >
                <BrutalCoinIcon className="h-4 w-4 shrink-0" />
                <span>{user.walletBalance.toLocaleString()} BC</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Account Shortcuts Grid */}
      <section
        aria-label="Account Shortcuts"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {!isManagementRole && (
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onOpenWallet();
            }}
            className="rounded-2xl border border-white/10 hover:border-violet-500/45 bg-[#111116] p-4 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-all"
          >
            <div className="h-11 w-11 rounded-full bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
              <BrutalCoinIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Brutal Coins Wallet</p>
              <p className="text-xs text-zinc-400 truncate">Balance, deposit &amp; payouts</p>
            </div>
          </button>
        )}

        {!isManagementRole && (
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onOpenReferrals();
            }}
            className="rounded-2xl border border-white/10 hover:border-violet-500/45 bg-[#111116] p-4 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-all"
          >
            <div className="h-11 w-11 rounded-full bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
              <Gift className="h-5 w-5 text-violet-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Refer &amp; Earn</p>
              <p className="text-xs text-zinc-400 truncate">Invite code &amp; BC bonuses</p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            triggerTactileFeedback(user.soundHaptics);
            onOpenSupport();
          }}
          className="rounded-2xl border border-white/10 hover:border-violet-500/45 bg-[#111116] p-4 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-all"
        >
          <div className="h-11 w-11 rounded-full bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
            <LifeBuoy className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">Support &amp; Tickets</p>
            <p className="text-xs text-zinc-400 truncate">Telegram, WhatsApp &amp; helpdesk</p>
          </div>
        </button>

        {user.role !== 'user' && onOpenAdmin ? (
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onOpenAdmin();
            }}
            className="rounded-2xl border border-violet-500/35 hover:border-violet-400 bg-gradient-to-br from-[#23103D] to-[#111116] p-4 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-all"
          >
            <div className="h-11 w-11 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shrink-0">
              <Shield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">
                {user.role === 'owner' ? 'Owner Console' : 'Staff Console'}
              </p>
              <p className="text-xs text-zinc-300 truncate">Manage matches &amp; rankings</p>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onLogout();
            }}
            className="rounded-2xl border border-white/10 hover:border-violet-500/45 bg-[#111116] p-4 text-left flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-all"
          >
            <div className="h-11 w-11 rounded-full bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
              <LogOut className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Log Out</p>
              <p className="text-xs text-zinc-400 truncate">Switch or exit account</p>
            </div>
          </button>
        )}
      </section>

      {user.role !== 'user' && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              triggerTactileFeedback(user.soundHaptics);
              onLogout();
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#111114] hover:bg-[#19191E] border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>
        </div>
      )}

      {/* Edit Player Profile Modal */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-title"
          onClick={() => setEditOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#111114] border border-white/15 p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="edit-profile-title" className="font-display text-2xl font-bold text-white">
                  Edit Player Profile
                </h3>
                <p className="text-xs text-zinc-400">
                  Update your avatar, display name, Free Fire IGN, UID, and squad tagline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close edit profile modal"
                className="h-10 w-10 rounded-xl bg-[#19191E] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-violet-500/40 bg-[#150E22] px-4 py-3 text-xs text-white">
                {error}
              </div>
            )}

            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-200">
                Preset Gaming Avatars
              </label>
              <div className="grid grid-cols-4 gap-2.5">
                {PRESET_AVATARS.map((preset) => {
                  const selected = avatarUrl === preset.url;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        triggerTactileFeedback(user.soundHaptics);
                        setAvatarUrl(preset.url);
                      }}
                      className={`rounded-xl border p-2 flex flex-col items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                        selected
                          ? 'bg-[#7C3AED] text-white border-violet-400'
                          : 'bg-[#050507] text-zinc-300 border-white/10 hover:border-white/35'
                      }`}
                    >
                      <PlayerAvatar
                        src={preset.url}
                        name={preset.label}
                        sizeClass="h-12 w-12"
                        roundedClass="rounded-lg"
                      />
                      <span className="text-[10px] font-bold truncate w-full text-center">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070709] p-3.5">
              <ImagePickerField
                label="Or Upload Custom Avatar / Paste Image URL"
                value={avatarUrl}
                fallbackPreview={PRESET_AVATARS[0].url}
                aspectClass="h-14 w-14"
                onChange={setAvatarUrl}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Free Fire IGN
                  </label>
                  <input
                    type="text"
                    required
                    value={ign}
                    onChange={(e) => setIgn(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Free Fire UID
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={uid}
                    onChange={(e) => setUid(e.target.value.replace(/\D/g, ''))}
                    className="w-full min-h-[44px] rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Bio / Squad Tagline
                </label>
                <textarea
                  rows={2}
                  maxLength={160}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="e.g. IGL & Primary Sniper for Team Viper."
                  className="w-full rounded-xl bg-[#050507] border border-white/15 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#19191E] border border-white/15 text-sm font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer active:scale-95"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-[2] min-h-[46px] rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-60 text-sm font-bold text-white cursor-pointer active:scale-95"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
