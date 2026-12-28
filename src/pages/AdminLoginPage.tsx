import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';
import { AdminMfaChallengeInfo } from '../types';

export const AdminLoginPage: React.FC = () => {
  const { navigate, adminLogin, verifyAdminMfa, resendAdminMfa, authLoading, pushToast } = useApp();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mfaChallenge, setMfaChallenge] = useState<AdminMfaChallengeInfo | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [remainingSecs, setRemainingSecs] = useState(0);
  const [resendCooldownSecs, setResendCooldownSecs] = useState(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!mfaChallenge) return;
    setRemainingSecs(mfaChallenge.expiresInSeconds);
    setResendCooldownSecs(mfaChallenge.resendCooldownSeconds);

    const interval = setInterval(() => {
      setRemainingSecs((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldownSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [mfaChallenge]);

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim()) {
      setError('Enter your administrator email address or username.');
      return;
    }
    if (!password) {
      setError('Enter your administrator password.');
      return;
    }

    try {
      const challenge = await adminLogin(identifier.trim(), password);
      setMfaChallenge(challenge);
      setMfaCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in to the Admin Panel.');
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setError(null);
    const clean = mfaCode.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(clean)) {
      setError('Enter the 6-digit verification code sent to your administrator email.');
      return;
    }

    try {
      await verifyAdminMfa(mfaChallenge.challengeId, clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleResend = async () => {
    if (!mfaChallenge || resendCooldownSecs > 0 || resending) return;
    setError(null);
    setResending(true);
    try {
      const updated = await resendAdminMfa(mfaChallenge.challengeId);
      setMfaChallenge(updated);
      setMfaCode('');
      pushToast({
        variant: 'info',
        title: 'Admin verification code sent',
        description: `Check ${updated.maskedDestination}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend code right now.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-slate-50 text-slate-900 flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[420px] space-y-5">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-8 h-8" />
            <span className="font-display font-bold text-xl tracking-tight text-slate-900">
              CryptoChat
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <span>Administrator Security Console</span>
          </div>
        </div>

        <div className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm px-6 py-6 sm:px-7 sm:py-7">
          {mfaChallenge ? (
            <>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-blue-700 shrink-0">
                  <MailCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display font-bold text-xl leading-tight text-slate-900">
                    Admin MFA Verification
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Enter the 6-digit security code sent to{' '}
                    <span className="font-semibold text-slate-900">{mfaChallenge.maskedDestination}</span>.
                  </p>
                </div>
              </div>

              {!mfaChallenge.deliveryConfigured && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  Email dispatch is not configured in this environment. Set{' '}
                  <span className="font-mono font-semibold">RESEND_API_KEY</span> or{' '}
                  <span className="font-mono font-semibold">OTP_WEBHOOK_URL</span> in your server environment.
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleMfaSubmit} className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="admin-mfa-code" className="block text-xs font-medium text-slate-700">
                      6-digit verification code
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {remainingSecs > 0 ? `Expires in ${formatTimer(remainingSecs)}` : 'Code expired'}
                    </span>
                  </div>
                  <input
                    id="admin-mfa-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full h-12 px-4 text-center font-mono text-xl tracking-[0.42em] tabular-nums rounded-lg bg-white border border-slate-300 text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading || remainingSecs === 0}
                  className="w-full h-11 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>{authLoading ? 'Verifying…' : 'Verify & Open Admin Panel'}</span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={resendCooldownSecs > 0 || resending}
                    onClick={handleResend}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-600 disabled:text-slate-400"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                    {resendCooldownSecs > 0
                      ? `Resend code (${resendCooldownSecs}s)`
                      : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaChallenge(null);
                      setMfaCode('');
                      setError(null);
                    }}
                    className="font-medium text-slate-600 hover:text-slate-900"
                  >
                    Use different credentials
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h1 className="font-display font-bold text-xl leading-tight text-slate-900">
                    Admin Login
                  </h1>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Authorized personnel only. Administrator sessions require MFA and expire after 4 hours.
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-700 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleCredentialsSubmit} className="mt-5 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="admin-identifier"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Username or email
                  </label>
                  <input
                    id="admin-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="admin@example.com"
                    className="w-full h-11 px-3.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      className="w-full h-11 pl-3.5 pr-10 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full h-11 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-slate-950 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>{authLoading ? 'Verifying…' : 'Admin Sign In'}</span>
                </button>
              </form>
            </>
          )}

          <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to user sign in</span>
            </button>
            <span className="text-[11px] text-slate-500">Zero message access</span>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-500 leading-relaxed">
          All administrator login attempts, IP metadata, and governance actions are logged for security auditing.
        </p>
      </div>
    </div>
  );
};
