import React, { useEffect, useState } from 'react';
import { ShieldCheck, ArrowLeft, Lock, Loader2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';

export const AdminAccessPage: React.FC = () => {
  const { user, navigate, apiFetch, claimAdminRole } = useApp();
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    isAdmin: boolean;
    hasAnyAdmin: boolean;
    envConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    setStatusLoading(true);
    apiFetch<{ isAdmin: boolean; hasAnyAdmin: boolean; envConfigured: boolean }>('/api/admin/status')
      .then((res) => setAdminStatus(res))
      .catch(() => setAdminStatus(null))
      .finally(() => setStatusLoading(false));
  }, [apiFetch, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await claimAdminRole(passcode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authorize administrator access.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b16] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-lg w-full mx-auto flex items-center justify-between py-2">
        <button
          type="button"
          onClick={() => navigate(user ? '/dashboard' : '/')}
          className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{user ? 'Return to Workspace' : 'Back to Home'}</span>
        </button>
        <div className="flex items-center gap-2">
          <BrandMark className="w-6 h-6" />
          <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
            CryptoChat
          </span>
        </div>
      </header>

      <main className="max-w-md w-full mx-auto my-8">
        <div className="bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 rounded-xl p-6 sm:p-8 shadow-sm dark:shadow-2xl space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                Administrator Authorization
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Administrative tools for account governance and security monitoring are restricted to
                authorized administrators.
              </p>
            </div>
          </div>

          {!user ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Sign in with your account first to check or authorize administrator access.
              </p>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
              >
                Sign In
              </button>
            </div>
          ) : statusLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>Checking authorization policy…</span>
            </div>
          ) : user.role === 'admin' ? (
            <div className="space-y-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-lg p-3">
                Your account (@{user.username}) is already authorized as an administrator.
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
                >
                  Open Admin Panel
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141d33]"
                >
                  Dashboard
                </button>
              </div>
            </div>
          ) : adminStatus?.hasAnyAdmin && !adminStatus.envConfigured ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  An administrator account is already active on this platform. Additional
                  administrator privileges must be granted by an existing administrator or via server
                  environment configuration.
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141d33]"
              >
                Return to Workspace
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!adminStatus?.envConfigured && !adminStatus?.hasAnyAdmin && (
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-800 dark:text-blue-200 leading-relaxed">
                  First-run administrator setup: choose a strong passcode (at least 8 characters) to
                  claim the initial administrator account for <span className="font-medium">@{user.username}</span>.
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-200">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Administrator Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter administrator passcode…"
                  required
                  minLength={8}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying…</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Authorize Admin Access</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center text-xs text-slate-500">
        <span>CryptoChat Platform Administration</span>
      </footer>
    </div>
  );
};
