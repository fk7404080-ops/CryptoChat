import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LiquidPanel } from '../components/LiquidPanel';
import { Panda } from '../components/Panda';
import { SlideSubmit } from '../components/SlideSubmit';
import { BrandMark } from '../components/BrandMark';
import { Modal } from '../components/UI';
import { OtpChallengeInfo } from '../types';
import { isWebAuthnSupported } from '../lib/webauthn';

const GoogleMark: React.FC = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
    <path
      fill="#4285F4"
      d="M23.52 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.51-1.15 2.79-2.44 3.64v3.02h3.95c2.31-2.13 3.54-5.27 3.54-8.9z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.95-3.02c-1.07.72-2.44 1.15-4 1.15-3.07 0-5.67-2.07-6.6-4.86H1.32v3.12C3.31 21.43 7.36 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.4 14.36c-.24-.72-.38-1.49-.38-2.36s.14-1.64.38-2.36V6.52H1.32C.48 8.2 0 10.05 0 12s.48 3.8 1.32 5.48l4.08-3.12z"
    />
    <path
      fill="#EA4335"
      d="M12 4.78c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.36 0 3.31 2.57 1.32 6.52l4.08 3.12c.93-2.79 3.53-4.86 6.6-4.86z"
    />
  </svg>
);

export const LoginPage: React.FC = () => {
  const {
    navigate,
    login,
    verifyLoginOtp,
    resendLoginOtp,
    loginWithGoogle,
    loginWithPasskey,
    authLoading,
    pushToast,
    loginNotice,
    clearLoginNotice,
  } = useApp();

  const [field, setField] = useState<'email' | 'password' | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Two-step OTP verification state
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeInfo | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpRemainingSecs, setOtpRemainingSecs] = useState(0);
  const [resendCooldownSecs, setResendCooldownSecs] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const webAuthnAvailable = isWebAuthnSupported();

  useEffect(() => {
    if (!otpChallenge) return;
    setOtpRemainingSecs(otpChallenge.expiresInSeconds);
    setResendCooldownSecs(otpChallenge.resendCooldownSeconds);

    const interval = setInterval(() => {
      setOtpRemainingSecs((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldownSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [otpChallenge]);

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearLoginNotice();
    if (!identifier.trim()) {
      setError('Enter your email address or username.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    try {
      const challenge = await login(identifier.trim(), password, rememberMe);
      setOtpChallenge(challenge);
      setOtpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setError(null);
    const clean = otpCode.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(clean)) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    try {
      await verifyLoginOtp(otpChallenge.challengeId, clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleResendOtp = async () => {
    if (!otpChallenge || resendCooldownSecs > 0 || resendingOtp) return;
    setError(null);
    setResendingOtp(true);
    try {
      const updated = await resendLoginOtp(otpChallenge.challengeId);
      setOtpChallenge(updated);
      setOtpCode('');
      pushToast({
        variant: 'info',
        title: 'Verification code re-issued',
        description: `Check ${updated.maskedDestination}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend code right now.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    clearLoginNotice();
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or unavailable.');
    }
  };

  const handlePasskeySignIn = async () => {
    setError(null);
    clearLoginNotice();
    try {
      await loginWithPasskey(identifier.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Face ID / Passkey sign-in failed.');
    }
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) return;
    setResetSent(true);
    pushToast({
      variant: 'info',
      title: 'Recovery instructions queued',
      description: 'If an account matches that email, instructions have been sent.',
    });
  };

  return (
    <div className="min-h-screen auth-glow text-slate-900 lg:pl-[46%] flex flex-col justify-between p-4 sm:p-6">
      <aside className="fixed inset-y-0 left-0 hidden w-[46%] lg:block">
        <LiquidPanel />
        <div className="absolute inset-0 flex flex-col justify-center gap-5 px-16 text-white">
          <BrandMark className="h-16 w-16" />
          <p className="font-display text-5xl font-extrabold leading-tight tracking-tight">Every message,<br />locked tight.</p>
          <p className="max-w-sm text-lg text-blue-100">Private messaging, right in your browser.</p>
        </div>
      </aside>

      <div className="max-w-md w-full mx-auto pt-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex min-h-[40px] items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to CryptoChat
        </button>
      </div>

      <div className="max-w-md w-full mx-auto my-8">
        <div className="flex items-center gap-2.5 mb-6">
          <BrandMark className="w-7 h-7" />
          <span className="font-display font-bold text-xl tracking-tight text-slate-900 dark:text-slate-100">
            CryptoChat
          </span>
        </div>

        <p className="mb-4 text-center font-display font-extrabold text-3xl tracking-tight text-balance text-slate-900 lg:hidden">
          Every message, locked tight.
        </p>
        <Panda mood={error ? 'angry' : field === 'password' ? 'closed' : field === 'email' ? 'half' : 'open'} />
        <div onFocus={(e) => {
          const t = e.target as HTMLInputElement;
          // autocomplete, not type: "show password" turns the input into type="text"
          setField(t.autocomplete?.includes('password') ? 'password' : t.type === 'email' || t.autocomplete === 'username' && t.id.includes('identifier') ? 'email' : null);
        }} onBlur={() => setField(null)} onInput={() => setError(null)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 auth-card p-6 sm:p-8">
          {otpChallenge ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-400">
                  <MailCheck className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                    Two-step verification
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Code sent to <span className="font-medium text-slate-900 dark:text-slate-100">{otpChallenge.maskedDestination}</span>
                  </p>
                </div>
              </div>

              {!otpChallenge.deliveryConfigured && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950 p-3 text-xs text-amber-800 dark:text-amber-300">
                  Email dispatch provider is not configured in this environment. Configure{' '}
                  <span className="font-mono font-medium">RESEND_API_KEY</span> or{' '}
                  <span className="font-mono font-medium">OTP_WEBHOOK_URL</span>, or sign in with Google below.
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800 dark:text-rose-300"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="otp-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      6-digit verification code
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {otpRemainingSecs > 0
                        ? `Expires in ${formatTimer(otpRemainingSecs)}`
                        : 'Code expired'}
                    </span>
                  </div>
                  <input
                    id="otp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-4 py-3 text-center font-mono text-xl tracking-[0.4em] tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading || otpRemainingSecs === 0}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>{authLoading ? 'Verifying…' : 'Verify & Sign In'}</span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={resendCooldownSecs > 0 || resendingOtp}
                    onClick={handleResendOtp}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400 hover:text-blue-700 disabled:text-slate-400"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resendingOtp ? 'animate-spin' : ''}`} />
                    {resendCooldownSecs > 0
                      ? `Resend code (${resendCooldownSecs}s)`
                      : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpChallenge(null);
                      setOtpCode('');
                      setError(null);
                    }}
                    className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  >
                    Change account
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">Sign in</h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Enter your account credentials or continue with Google.
              </p>

              {loginNotice && (
                <div
                  role="status"
                  className="mt-5 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 flex items-start gap-2.5 text-sm text-emerald-800 dark:text-emerald-300"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{loginNotice}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800 dark:text-rose-300"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>Continue with Google</span>
                </button>

                {webAuthnAvailable && (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handlePasskeySignIn}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:bg-slate-200/70 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Fingerprint className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>Sign in with Face ID / Passkey</span>
                  </button>
                )}
              </div>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-500">or use password</span>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email or username
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or username"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetSent(false);
                        setResetEmail('');
                        setForgotOpen(true);
                      }}
                      className="text-xs text-blue-700 dark:text-blue-400 hover:text-blue-700 font-medium transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 focus:ring-blue-600"
                  />
                  <span>Keep me signed in for 30 days on this device</span>
                </label>

                <SlideSubmit label={authLoading ? 'Checking…' : 'Slide to sign in'} disabled={authLoading} />
              </form>
            </>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-600 dark:text-slate-400">
            Don&apos;t have an account?{' '}
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="text-blue-700 dark:text-blue-400 hover:text-blue-700 font-medium"
            >
              Create account
            </button>
          </div>
        </div>
      </div>

      <div className="h-6" />

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset password"
        description="Enter your email address to request a password reset."
      >
        {resetSent ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              If an account exists for <span className="font-medium text-slate-900 dark:text-slate-100">{resetEmail}</span>,
              password reset instructions have been sent.
            </p>
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
            >
              Return to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
              >
                Send Instructions
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
