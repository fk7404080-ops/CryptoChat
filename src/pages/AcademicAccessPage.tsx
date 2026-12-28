import React, { useEffect, useState } from 'react';
import { ShieldAlert, Lock, ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';

export const AcademicAccessPage: React.FC = () => {
  const { user, navigate, apiFetch, claimAcademicRole } = useApp();
  const [passcode, setPasscode] = useState('');
  const [requiresSetupClaim, setRequiresSetupClaim] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoadingStatus(true);
    apiFetch<{ authorized: boolean; requiresSetupClaim: boolean }>('/api/lab/status')
      .then((res) => {
        setRequiresSetupClaim(res.requiresSetupClaim);
        if (res.authorized) {
          navigate('/lab');
        }
      })
      .catch(() => {
        // Ignore transient status error
      })
      .finally(() => setLoadingStatus(false));
  }, [apiFetch, navigate, user]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passcode.trim().length < 6) {
      setError('Passcode must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await claimAcademicRole(passcode.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authorization failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b16] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-lg w-full mx-auto pt-4">
        <button
          type="button"
          onClick={() => navigate(user ? '/dashboard' : '/')}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {user ? 'Back to Workspace' : 'Back to CryptoChat'}
        </button>
      </div>

      <div className="max-w-lg w-full mx-auto my-8">
        <div className="flex items-center gap-2.5 mb-6">
          <BrandMark className="w-7 h-7" />
          <span className="font-display font-bold text-xl tracking-tight text-slate-900 dark:text-slate-100">
            CryptoChat
          </span>
        </div>

        <div className="bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 rounded-xl p-6 sm:p-8 shadow-sm dark:shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              {user?.role === 'academic_reviewer' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                Academic &amp; Developer Evaluation
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                The classical cryptography lab and technical architecture documentation are
                restricted to authorized academic reviewers.
              </p>
            </div>
          </div>

          {!user ? (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800/80">
              <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Sign in to an account before requesting academic reviewer access.</span>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141d33]"
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : loadingStatus ? (
            <div className="py-6 flex items-center justify-center text-xs text-slate-600 dark:text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Checking authorization status…</span>
            </div>
          ) : (
            <form onSubmit={handleClaim} className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800/80">
              {error && (
                <p
                  role="alert"
                  className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg p-3"
                >
                  {error}
                </p>
              )}

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {requiresSetupClaim
                  ? 'No academic evaluation passcode has been claimed yet on this server. Set a passcode (minimum 6 characters) to authorize this account as an academic reviewer.'
                  : 'Enter the academic evaluation passcode configured on the server to unlock the Cryptography Lab.'}
              </p>

              <div>
                <label
                  htmlFor="academic-passcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {requiresSetupClaim ? 'Set evaluation passcode' : 'Evaluation passcode'}
                </label>
                <input
                  id="academic-passcode"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {requiresSetupClaim
                    ? 'Claim Academic Reviewer Role'
                    : 'Verify Academic Access'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="h-6" />
    </div>
  );
};
