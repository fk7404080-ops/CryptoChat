import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, ArrowLeft, Loader2, AlertCircle, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Panda } from '../components/Panda';
import { SlideSubmit } from '../components/SlideSubmit';
import { BrandMark } from '../components/BrandMark';

function evaluatePasswordStrength(pw: string) {
  const checks = [
    { label: 'At least 8 characters', met: pw.length >= 8 },
    { label: 'Uppercase & lowercase letters', met: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { label: 'Includes a number', met: /\d/.test(pw) },
    { label: 'Includes a symbol', met: /[^A-Za-z0-9]/.test(pw) },
  ];
  const score = checks.filter((c) => c.met).length;
  const label =
    pw.length === 0
      ? 'Not entered'
      : score <= 1
        ? 'Weak'
        : score === 2
          ? 'Fair'
          : score === 3
            ? 'Good'
            : 'Strong';
  const color =
    score <= 1
      ? 'bg-rose-500'
      : score === 2
        ? 'bg-amber-500'
        : score === 3
          ? 'bg-blue-600'
          : 'bg-emerald-600';

  return { checks, score, label, color };
}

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

export const RegisterPage: React.FC = () => {
  const { navigate, register, loginWithGoogle, authLoading } = useApp();
  const [field, setField] = useState<'email' | 'password' | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (username.trim().length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username.trim())) {
      setError('Username must be at least 3 characters using letters, numbers, underscores, or dots.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    try {
      await register(fullName.trim(), username.trim(), email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    }
  };

  return (
    <div className="min-h-screen auth-glow text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-lg w-full mx-auto pt-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to CryptoChat
        </button>
      </div>

      <div className="max-w-lg w-full mx-auto my-8">
        <div className="flex items-center gap-2.5 mb-6">
          <BrandMark className="w-7 h-7" />
          <span className="font-display font-bold text-xl tracking-tight text-slate-900 dark:text-slate-100">
            CryptoChat
          </span>
        </div>

        <p className="mb-4 text-center font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-balance text-blue-400">
          Your chats, your secret.
        </p>
        <Panda mood={error ? 'angry' : field === 'password' ? 'closed' : field === 'email' ? 'half' : 'open'} />
        <div onFocus={(e) => {
          const t = e.target as HTMLInputElement;
          // autocomplete, not type: "show password" turns the input into type="text"
          setField(t.autocomplete?.includes('password') ? 'password' : t.type === 'email' || t.autocomplete === 'username' && t.id.includes('identifier') ? 'email' : null);
        }} onBlur={() => setField(null)} onInput={() => setError(null)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
          <h1 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">Create your account</h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Set up your CryptoChat profile to start messaging privately.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-5">
            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                setError(null);
                try {
                  await loginWithGoogle();
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Google sign-up was cancelled or unavailable.'
                  );
                }
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <GoogleMark />
              <span>Sign up with Google</span>
            </button>
          </div>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-800" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-500">or create with email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-fullname" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full name
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Amina Patel"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="reg-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Username
                </label>
                <input
                  id="reg-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="amina_p"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="amina@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">Password strength</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{strength.label}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= step ? strength.color : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                  {strength.checks.map((item) => (
                    <div key={item.label} className="flex items-center gap-1.5 text-xs">
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          item.met ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      <span className={item.met ? 'text-slate-700 dark:text-slate-300' : 'text-slate-500'}>
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm password
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
              {confirmPassword && confirmPassword !== password && (
                <p className="mt-1 text-xs text-rose-600">Passwords do not match.</p>
              )}
            </div>

            <SlideSubmit label={authLoading ? 'Creating account…' : 'Slide to create account'} disabled={authLoading} />
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-sm text-slate-600 dark:text-slate-400">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="text-blue-700 dark:text-blue-400 hover:text-blue-700 font-medium"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>

      <div className="h-6" />
    </div>
  );
};
