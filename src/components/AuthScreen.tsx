import React, { useEffect, useState } from 'react';
import {
  Shield,
  UserCheck,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import {
  ASSETS,
  api,
  extractFirebaseErrorCode,
  firebaseProvisionMigratedUser,
  firebaseSendPasswordReset,
  firebaseSignIn,
  firebaseSignOut,
  firebaseSignUp,
  formatCurrencyFullName,
  isFirebaseConfigured,
  normalizeAuthOrCloudError,
  resolveBrandConfig,
  syncUserProfileToFirestore,
} from '../lib/api';
import { AppMediaConfig, UserProfile } from '../types';

interface AuthScreenProps {
  initialNotice?: string | null;
  mediaConfig?: AppMediaConfig;
  onAuthenticated: (token: string, user: UserProfile, firebaseUid?: string) => void;
}

type LoginRoleTab = 'player' | 'staff' | 'super_admin';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialNotice,
  mediaConfig,
  onAuthenticated,
}) => {
  const brand = resolveBrandConfig(mediaConfig?.branding);
  const currencyLabel = formatCurrencyFullName(brand);
  const emblemSrc = mediaConfig?.brandEmblemUrl?.trim() || ASSETS.emblem;
  const [staffPortalOpen, setStaffPortalOpen] = useState(false);
  const [roleTab, setRoleTab] = useState<LoginRoleTab>('player');
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [ign, setIgn] = useState('');
  const [uid, setUid] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice ?? null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  // Initial one-time Super Admin setup state (locked once any Super Admin exists)
  const [hasSuperAdmin, setHasSuperAdmin] = useState<boolean | null>(null);
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');

  // Forgot Password / Recovery state
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'verify'>('request');
  const [recoveryOtp, setRecoveryOtp] = useState('');
  const [recoveryPreviewOtp, setRecoveryPreviewOtp] = useState<string | null>(null);
  const [recoveryDeliveryMode, setRecoveryDeliveryMode] = useState<'email' | 'local_preview' | null>(null);
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [platformRecoveryStatus, setPlatformRecoveryStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'none';
    mailConfigured: boolean;
  } | null>(null);
  const [platformRecoveryKey, setPlatformRecoveryKey] = useState('');
  const [setupKeyInput, setSetupKeyInput] = useState('');
  const [setupKeyConfirm, setSetupKeyConfirm] = useState('');
  const [showPlatformKey, setShowPlatformKey] = useState(false);

  useEffect(() => {
    if (initialNotice) {
      setError(initialNotice);
    }
  }, [initialNotice]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (refParam && refParam.trim()) {
      setStaffPortalOpen(false);
      setRoleTab('player');
      setReferralCode(refParam.trim().toUpperCase().slice(0, 24));
      setMode('signup');
    }
  }, []);

  useEffect(() => {
    if (!staffPortalOpen || roleTab !== 'super_admin' || mode !== 'login') return;
    let active = true;
    api
      .getSuperAdminStatus()
      .then((res) => {
        if (active) setHasSuperAdmin(res.hasSuperAdmin);
      })
      .catch(() => {
        if (active) setHasSuperAdmin(true);
      });
    return () => {
      active = false;
    };
  }, [staffPortalOpen, roleTab, mode]);

  useEffect(() => {
    if (mode !== 'forgot' || roleTab !== 'super_admin') return;
    let active = true;
    api
      .getRecoveryStatus()
      .then((res) => {
        if (active) setPlatformRecoveryStatus(res);
      })
      .catch(() => {
        // Ignore status lookup error; user can retry
      });
    return () => {
      active = false;
    };
  }, [mode, roleTab]);

  const resetRecoveryFields = () => {
    setRecoveryStep('request');
    setRecoveryOtp('');
    setRecoveryPreviewOtp(null);
    setRecoveryDeliveryMode(null);
    setRecoveryNewPassword('');
    setRecoveryConfirmPassword('');
    setPlatformRecoveryKey('');
    setSetupKeyInput('');
    setSetupKeyConfirm('');
  };

  const handleSelectPortalRole = (nextRole: 'staff' | 'super_admin') => {
    setRoleTab(nextRole);
    setMode('login');
    setError(null);
    setSuccessNotice(null);
    setPassword('');
    setSetupConfirmPassword('');
    resetRecoveryFields();
  };

  const openStaffPortal = (initialRole: 'staff' | 'super_admin' = 'staff') => {
    setStaffPortalOpen(true);
    handleSelectPortalRole(initialRole);
  };

  const returnToPlayerLogin = () => {
    setStaffPortalOpen(false);
    setRoleTab('player');
    setMode('login');
    setError(null);
    setSuccessNotice(null);
    setPassword('');
    setSetupConfirmPassword('');
    resetRecoveryFields();
  };

  const openForgotPassword = () => {
    setError(null);
    setSuccessNotice(null);
    resetRecoveryFields();
    setMode('forgot');
  };

  const handleInitialSuperAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    const cleanName = fullName.trim();
    const cleanIdentifier = identifier.trim();
    if (cleanName.length < 2) {
      setError('Organizer full name must be at least 2 characters.');
      return;
    }
    if (cleanIdentifier.length < 3) {
      setError('Enter a valid Super Admin email or username (at least 3 characters).');
      return;
    }
    if (password.length < 6) {
      setError('Super Admin password must be at least 6 characters.');
      return;
    }
    if (password !== setupConfirmPassword) {
      setError('Password and confirmation password do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.setupInitialSuperAdmin({
        fullName,
        identifier,
        password,
        ign: ign.trim() || undefined,
      });
      let fbUid: string | undefined;
      if (isFirebaseConfigured()) {
        try {
          const provisioned = await firebaseProvisionMigratedUser(
            cleanIdentifier,
            password,
            res.user
          );
          fbUid = provisioned?.firebaseUser.uid;
        } catch {
          // Non-fatal Firebase mirror failure during initial setup
        }
      }
      setHasSuperAdmin(true);
      onAuthenticated(res.token, res.user, fbUid);
    } catch (err) {
      setError(normalizeAuthOrCloudError(err, 'Initial Super Admin setup failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    const cleanIdentifier = identifier.trim();
    const cleanName = fullName.trim();
    const cleanIgn = ign.trim();
    const cleanUid = uid.trim();
    const cleanReferral = referralCode.trim().toUpperCase();

    if (roleTab === 'player' && mode === 'signup') {
      if (cleanName.length < 2) {
        setError('Please enter your Full Name (at least 2 characters).');
        return;
      }
      if (cleanIgn.length < 2) {
        setError('Please enter your Free Fire IGN (at least 2 characters).');
        return;
      }
      if (!/^\d{6,14}$/.test(cleanUid)) {
        setError('Free Fire UID must be 6 to 14 digits (numbers only).');
        return;
      }
    }

    if (cleanIdentifier.length < 3) {
      setError('Please enter a valid email, mobile number, or username (min 3 characters).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const useFirebase = isFirebaseConfigured();

      if (roleTab === 'player' && mode === 'signup') {
        if (useFirebase) {
          const fbAuth = await firebaseSignUp({
            identifier: cleanIdentifier,
            password,
            fullName: cleanName,
            ign: cleanIgn,
            uid: cleanUid,
            referralCode: cleanReferral || undefined,
          });
          try {
            const res = await api.exchangeFirebaseSession(fbAuth.idToken, {
              identifier: cleanIdentifier,
              fullName: cleanName,
              ign: cleanIgn,
              uid: cleanUid,
              referralCode: cleanReferral || undefined,
              expectedRole: 'player',
              mode: 'signup',
            });
            void syncUserProfileToFirestore(fbAuth.firebaseUser.uid, res.user);
            onAuthenticated(res.token, res.user, fbAuth.firebaseUser.uid);
          } catch (exchangeErr) {
            await fbAuth.firebaseUser.delete().catch(() => firebaseSignOut().catch(() => undefined));
            throw exchangeErr;
          }
        } else {
          const res = await api.signup({
            identifier: cleanIdentifier,
            password,
            fullName: cleanName,
            ign: cleanIgn,
            uid: cleanUid,
            referralCode: cleanReferral || undefined,
          });
          onAuthenticated(res.token, res.user);
        }
      } else if (useFirebase) {
        try {
          const fbAuth = await firebaseSignIn(cleanIdentifier, password);
          try {
            const res = await api.exchangeFirebaseSession(fbAuth.idToken, {
              identifier: cleanIdentifier,
              expectedRole: roleTab,
              mode: 'login',
            });
            void syncUserProfileToFirestore(fbAuth.firebaseUser.uid, res.user);
            onAuthenticated(res.token, res.user, fbAuth.firebaseUser.uid);
          } catch (exchangeErr) {
            await firebaseSignOut().catch(() => undefined);
            throw exchangeErr;
          }
        } catch (fbErr) {
          const code = extractFirebaseErrorCode(fbErr);
          const canMigrateLegacy =
            code === 'auth/user-not-found' ||
            code === 'auth/invalid-credential' ||
            code === 'auth/invalid-login-credentials' ||
            code === 'auth/wrong-password';

          if (!canMigrateLegacy) {
            throw fbErr;
          }

          // Verify pre-existing backend account (e.g. Super Admin Karan50762@gmail.com or Staff)
          // and provision it into Firebase Auth on first login.
          const legacyRes = await api.login(cleanIdentifier, password, roleTab);
          let fbUid: string | undefined;
          try {
            const provisioned = await firebaseProvisionMigratedUser(
              cleanIdentifier,
              password,
              legacyRes.user
            );
            fbUid = provisioned?.firebaseUser.uid;
          } catch {
            // Keep authenticated via verified backend session even if Firebase sync fails
          }
          onAuthenticated(legacyRes.token, legacyRes.user, fbUid);
        }
      } else {
        const res = await api.login(cleanIdentifier, password, roleTab);
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(normalizeAuthOrCloudError(err, 'Authentication failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    const cleanIdentifier = identifier.trim();
    if (cleanIdentifier.length < 3) {
      setError('Enter your registered email, mobile number, or username.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.forgotPassword({
        identifier: identifier.trim(),
        roleTab,
      });
      if (res.flow === 'otp') {
        if (roleTab === 'player' && cleanIdentifier.includes('@') && isFirebaseConfigured()) {
          void firebaseSendPasswordReset(cleanIdentifier).catch(() => undefined);
        }
        setRecoveryStep('verify');
        setRecoveryDeliveryMode(res.deliveryMode ?? null);
        setRecoveryPreviewOtp(res.previewOtp ?? null);
        setSuccessNotice(res.message);
      } else if (res.flow === 'staff_admin_required') {
        setSuccessNotice(res.message);
      } else if (res.flow === 'platform_recovery_required') {
        setPlatformRecoveryStatus({
          configured: Boolean(res.configured),
          source: res.source ?? 'none',
          mailConfigured: false,
        });
        setSuccessNotice(res.message);
      }
    } catch (err) {
      setError(normalizeAuthOrCloudError(err, 'Could not start password recovery.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    if (identifier.trim().length < 3) {
      setError('Enter your registered account identifier.');
      return;
    }
    if (!/^\d{6}$/.test(recoveryOtp.trim())) {
      setError('Enter the 6-digit verification OTP.');
      return;
    }
    if (recoveryNewPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setError('New password and confirmation password do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.resetPasswordWithOtp({
        identifier: identifier.trim(),
        otp: recoveryOtp.trim(),
        newPassword: recoveryNewPassword,
      });
      resetRecoveryFields();
      setPassword('');
      setMode('login');
      setSuccessNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupPlatformRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    if (setupKeyInput.trim().length < 8) {
      setError('Platform Recovery Key must be at least 8 characters.');
      return;
    }
    if (setupKeyInput.trim() !== setupKeyConfirm.trim()) {
      setError('Platform Recovery Key and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.setupPlatformRecoveryKey(setupKeyInput.trim());
      setPlatformRecoveryStatus({
        configured: res.configured,
        source: res.source,
        mailConfigured: false,
      });
      setPlatformRecoveryKey(setupKeyInput.trim());
      setSetupKeyInput('');
      setSetupKeyConfirm('');
      setSuccessNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to configure Platform Recovery Key.');
    } finally {
      setLoading(false);
    }
  };

  const handleSuperAdminRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    if (identifier.trim().length < 3) {
      setError('Enter the Super Admin email or username.');
      return;
    }
    if (!platformRecoveryKey.trim()) {
      setError('Enter the Platform Recovery Master Key.');
      return;
    }
    if (recoveryNewPassword.length < 6) {
      setError('New Super Admin password must be at least 6 characters.');
      return;
    }
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setError('New password and confirmation password do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.recoverSuperAdminPassword({
        identifier: identifier.trim(),
        recoveryKey: platformRecoveryKey.trim(),
        newPassword: recoveryNewPassword,
      });
      resetRecoveryFields();
      setPassword('');
      setMode('login');
      setSuccessNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Super Admin recovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const headingTitle =
    mode === 'forgot'
      ? roleTab === 'super_admin'
        ? 'Super Admin Recovery'
        : roleTab === 'staff'
        ? 'Staff Password Help'
        : 'Reset Player Password'
      : roleTab === 'super_admin'
      ? 'Super Admin Sign In'
      : roleTab === 'staff'
      ? 'Staff Sign In'
      : mode === 'signup'
      ? 'Create Player Profile'
      : 'Player Sign In';

  const signupBonus = Math.max(0, Math.round(Number(mediaConfig?.signupBonusBc ?? 0)));

  const headingSubtitle =
    mode === 'forgot'
      ? roleTab === 'super_admin'
        ? 'Recover a locked client Super Admin account using your Platform Recovery Master Key.'
        : roleTab === 'staff'
        ? 'Staff passwords are managed securely by your Super Admin.'
        : 'Enter your registered email, phone number, or username to verify and set a new password.'
      : roleTab === 'super_admin'
      ? 'Client organizer login for full tournament, banner, staff, and Brutal Coins payout control.'
      : roleTab === 'staff'
      ? 'Operational login for Room ID & Password drops, roster checks, and draft score updates.'
      : mode === 'signup'
      ? signupBonus > 0
        ? `Link your Free Fire IGN and UID to unlock tournament lobbies and +${signupBonus.toLocaleString()} ${currencyLabel} welcome bonus.`
        : 'Link your Free Fire IGN and UID to join live tournament lobbies and compete.'
      : 'Sign in with your email, mobile number, or username.';

  const submitLabel = loading
    ? 'Authenticating...'
    : roleTab === 'super_admin'
    ? 'Open Super Admin Console'
    : roleTab === 'staff'
    ? 'Open Staff Console'
    : mode === 'signup'
    ? signupBonus > 0
      ? `Register & Claim ${signupBonus.toLocaleString()} ${brand.currencySymbol}`
      : 'Create Player Account'
    : 'Enter Arena';

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 grid grid-cols-1 lg:grid-cols-12">
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden border-r border-white/15 bg-[#111113]">
        {!heroImgFailed ? (
          <img
            src={ASSETS.heroBanner}
            alt={`${brand.appName} tactical battle royale arena`}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-[#111113] to-black" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/65 to-black/35" />

        <div className="relative z-10 p-10 flex items-center gap-4">
          {!logoFailed ? (
            <img
              src={emblemSrc}
              alt={`${brand.appName} emblem`}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="h-12 w-12 rounded-xl object-cover border border-white/25"
            />
          ) : (
            <div className="h-12 w-12 rounded-xl bg-white text-black border border-white flex items-center justify-center font-display text-xl font-bold">
              {brand.appShortTag}
            </div>
          )}
          <div>
            <span className="font-display text-2xl font-extrabold tracking-wide text-white uppercase">
              {brand.appName}
            </span>
            <p className="text-xs font-medium text-zinc-300">{brand.tagline}</p>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-2xl space-y-6">
          <h1 className="font-display text-5xl xl:text-6xl font-extrabold tracking-tight text-white leading-[0.98] [text-wrap:balance]">
            Competitive Free Fire Lobbies Built for Real Squads
          </h1>
          <p className="text-base text-zinc-300 leading-relaxed">
            Register your Free Fire UID for daily Solo, Duo, Squad, and Clash Squad brackets. Receive verified Room IDs directly in your lobby card and track every {brand.currencyName} reward in a transparent ledger.
          </p>
          <div className="grid grid-cols-3 gap-6 pt-4 border-t border-white/15">
            <div>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">5 Maps</p>
              <p className="text-xs text-zinc-400 mt-1">Bermuda to Nexterra</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">15 Min</p>
              <p className="text-xs text-zinc-400 mt-1">Pre-match Room Drop</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">Zero Hack</p>
              <p className="text-xs text-zinc-400 mt-1">Marshal Reviewed</p>
            </div>
          </div>
        </div>
      </div>

      <div className="relative lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-5 py-14 sm:px-10 lg:px-12">
        {/* Discreet Corner Access Trigger for Staff & Super Admin */}
        {!staffPortalOpen ? (
          <button
            type="button"
            onClick={() => openStaffPortal('staff')}
            aria-label="Staff and Super Admin Access"
            title="Staff & Super Admin Access"
            className="absolute top-4 right-4 z-20 min-h-[32px] px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-[11px] font-medium text-zinc-500 hover:text-zinc-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Lock className="h-3 w-3 shrink-0" />
            <span>Staff / Admin</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={returnToPlayerLogin}
            aria-label="Back to Player Sign In"
            className="absolute top-4 right-4 z-20 min-h-[32px] px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/15 text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3 w-3 shrink-0" />
            <span>Player Login</span>
          </button>
        )}

        <div className="w-full max-w-md mx-auto space-y-5">
          <div className="flex lg:hidden items-center gap-3.5">
            {!logoFailed ? (
              <img
                src={emblemSrc}
                alt={`${brand.appName} crest`}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-12 w-12 rounded-xl object-cover border border-white/25 shrink-0"
              />
            ) : (
              <div className="h-12 w-12 rounded-xl bg-white text-black border border-white flex items-center justify-center font-display text-xl font-bold">
                {brand.appShortTag}
              </div>
            )}
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-wide text-white leading-none uppercase">
                {brand.appName}
              </h1>
              <p className="text-xs font-medium text-zinc-300 mt-1">{brand.tagline}</p>
            </div>
          </div>

          {staffPortalOpen && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Organizer &amp; Staff Portal
              </p>
              <div
                role="tablist"
                aria-label="Organizer role selection"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#111113] border border-white/15"
              >
                {(
                  [
                    { id: 'staff', label: 'Staff', icon: UserCheck },
                    { id: 'super_admin', label: 'Super Admin', icon: Shield },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = roleTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectPortalRole(tab.id)}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? tab.id === 'super_admin'
                            ? 'bg-amber-400 text-black font-bold'
                            : 'bg-[#7C3AED] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              {staffPortalOpen && roleTab === 'super_admin' && mode === 'login' && hasSuperAdmin === false
                ? 'Initial Super Admin Setup'
                : headingTitle}
            </h2>
            <p className="text-sm text-zinc-400">
              {staffPortalOpen && roleTab === 'super_admin' && mode === 'login' && hasSuperAdmin === false
                ? 'No Super Admin account exists yet. Create the organizer Super Admin account once (locks automatically after setup).'
                : headingSubtitle}
            </p>
          </div>

          {roleTab === 'player' && mode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#111113] border border-white/15">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessNotice(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setSuccessNotice(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/50 bg-[#1B1214] px-4 py-3 text-sm text-red-100"
            >
              {error}
            </div>
          )}

          {successNotice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-400/45 bg-[#0A1812] px-4 py-3 text-sm text-emerald-100 flex items-start gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
              <span>{successNotice}</span>
            </div>
          )}

          {mode === 'forgot' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessNotice(null);
                  resetRecoveryFields();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </button>

              {roleTab === 'player' && recoveryStep === 'request' && (
                <form onSubmit={handleRequestRecovery} noValidate className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Registered Email, Mobile, or Username
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="viper@brutalera.gg or 9876543210"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>{loading ? 'Sending Code...' : 'Send Recovery Code'}</span>
                  </button>
                </form>
              )}

              {roleTab === 'player' && recoveryStep === 'verify' && (
                <form onSubmit={handleVerifyOtpReset} noValidate className="space-y-4">
                  {recoveryDeliveryMode === 'local_preview' && recoveryPreviewOtp && (
                    <div className="rounded-xl border border-violet-400/45 bg-[#161024] p-3.5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-violet-300">
                        Local / Demo Recovery Code (Expires in 10 min)
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-2xl font-extrabold tracking-widest text-white tabular-nums">
                          {recoveryPreviewOtp}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRecoveryOtp(recoveryPreviewOtp)}
                          className="min-h-[34px] px-3 rounded-lg bg-violet-500 hover:bg-violet-400 text-xs font-bold text-white cursor-pointer"
                        >
                          Fill Code
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Account Identifier
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      6-Digit Verification OTP
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={recoveryOtp}
                      onChange={(e) => setRecoveryOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm font-mono tracking-widest text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showRecoveryPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={recoveryNewPassword}
                        onChange={(e) => setRecoveryNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRecoveryPassword((prev) => !prev)}
                        aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {showRecoveryPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showRecoveryPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={recoveryConfirmPassword}
                      onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setRecoveryStep('request');
                        setError(null);
                      }}
                      className="min-h-[46px] px-4 rounded-xl bg-[#18181B] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer"
                    >
                      Resend Code
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 min-h-[46px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{loading ? 'Updating Password...' : 'Reset Password'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              )}

              {roleTab === 'staff' && (
                <form onSubmit={handleRequestRecovery} noValidate className="space-y-4">
                  <div className="rounded-xl border border-violet-400/35 bg-[#12101B] p-3.5 text-xs text-zinc-300 leading-relaxed">
                    For security, Staff passwords cannot be reset publicly. Submit your Staff email or username to send an immediate reset request to the Super Admin console.
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Staff Email or Username
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="staff@brutalera.gg"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>{loading ? 'Sending Request...' : 'Notify Super Admin for Password Reset'}</span>
                  </button>
                </form>
              )}

              {roleTab === 'super_admin' && (
                <div className="space-y-4">
                  {platformRecoveryStatus && !platformRecoveryStatus.configured ? (
                    <form
                      onSubmit={handleSetupPlatformRecoveryKey}
                      noValidate
                      className="rounded-xl border border-amber-400/40 bg-[#17120A] p-4 space-y-3"
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                          First-Time Platform Recovery Setup
                        </p>
                        <p className="text-xs text-zinc-300 leading-relaxed">
                          No Platform Recovery Master Key has been set yet. Create one now (or configure <span className="font-mono text-white">PLATFORM_RECOVERY_KEY</span> in Secrets) so a locked-out organizer can recover Super Admin access.
                        </p>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">
                          New Platform Recovery Key (Min 8 chars)
                        </label>
                        <input
                          type={showPlatformKey ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={setupKeyInput}
                          onChange={(e) => setSetupKeyInput(e.target.value)}
                          placeholder="Create master recovery key"
                          className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">
                          Confirm Platform Recovery Key
                        </label>
                        <input
                          type={showPlatformKey ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={setupKeyConfirm}
                          onChange={(e) => setSetupKeyConfirm(e.target.value)}
                          placeholder="Re-enter master recovery key"
                          className="w-full min-h-[42px] rounded-xl bg-[#050505] border border-white/15 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-sm font-bold cursor-pointer"
                      >
                        {loading ? 'Saving Key...' : 'Claim Platform Recovery Key'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleSuperAdminRecoveryReset} noValidate className="space-y-3.5">
                      <div className="rounded-xl border border-amber-400/30 bg-[#141008] p-3 text-xs text-amber-100 leading-relaxed">
                        Platform / Owner Recovery: enter the locked Super Admin identifier and the Platform Recovery Key to reset organizer access.
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          Super Admin Email or Username
                        </label>
                        <input
                          type="text"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="organizer@brutalera.gg"
                          autoCapitalize="none"
                          autoCorrect="off"
                          className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          Platform Recovery Master Key
                        </label>
                        <div className="relative">
                          <input
                            type={showPlatformKey ? 'text' : 'password'}
                            required
                            value={platformRecoveryKey}
                            onChange={(e) => setPlatformRecoveryKey(e.target.value)}
                            placeholder="Enter Platform Recovery Key"
                            className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPlatformKey((prev) => !prev)}
                            aria-label={showPlatformKey ? 'Hide recovery key' : 'Show recovery key'}
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                          >
                            {showPlatformKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          New Super Admin Password
                        </label>
                        <div className="relative">
                          <input
                            type={showRecoveryPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={recoveryNewPassword}
                            onChange={(e) => setRecoveryNewPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRecoveryPassword((prev) => !prev)}
                            aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                          >
                            {showRecoveryPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                          Confirm New Super Admin Password
                        </label>
                        <input
                          type={showRecoveryPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={recoveryConfirmPassword}
                          onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Shield className="h-4 w-4" />
                        <span>{loading ? 'Resetting Access...' : 'Reset Super Admin Password'}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          ) : staffPortalOpen && roleTab === 'super_admin' && hasSuperAdmin === false ? (
            <form onSubmit={handleInitialSuperAdminSetup} noValidate className="space-y-4">
              <div className="rounded-xl border border-amber-400/35 bg-[#161209] p-3.5 text-xs text-amber-100 leading-relaxed">
                One-time initialization: once created, this initial setup locks permanently and future organizer logins require your Super Admin credentials.
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Organizer Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rohan Verma"
                  className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Super Admin Email or Username
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="organizer@brutalera.gg"
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Marshal / Organizer IGN (Optional)
                </label>
                <input
                  type="text"
                  value={ign}
                  onChange={(e) => setIgn(e.target.value)}
                  placeholder="e.g. BE丨MARSHAL"
                  className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Super Admin Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Confirm Super Admin Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="Re-enter Super Admin password"
                  className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Shield className="h-4 w-4" />
                <span>{loading ? 'Creating Super Admin...' : 'Claim & Initialize Super Admin'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {roleTab === 'player' && mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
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
                        placeholder="e.g. BE丨VIPER"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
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
                        placeholder="6-14 digits"
                        className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Referral Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase().slice(0, 24))}
                      placeholder="e.g. BEVIPER1"
                      className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm font-mono uppercase text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1">
                      Referral rewards unlock only after your first qualifying match or verification.
                    </p>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {roleTab === 'super_admin'
                    ? 'Super Admin Email or Username'
                    : roleTab === 'staff'
                    ? 'Staff Email or Username'
                    : 'Email, Mobile, or Username'}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  placeholder={
                    roleTab === 'super_admin'
                      ? 'organizer@brutalera.gg'
                      : roleTab === 'staff'
                      ? 'staff@brutalera.gg'
                      : 'viper@brutalera.gg or 9876543210'
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-zinc-300">
                    Password
                  </label>
                  {(roleTab !== 'player' || mode === 'login') && (
                    <button
                      type="button"
                      onClick={openForgotPassword}
                      className="text-xs font-semibold text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[44px] rounded-xl bg-[#111113] border border-white/15 pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-10 w-10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99]"
              >
                <span>{submitLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
