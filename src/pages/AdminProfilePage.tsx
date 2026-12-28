import React, { useState } from 'react';
import { Monitor, Smartphone, Sun, Moon, Loader2, AlertCircle, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { SplitConfirmButton } from '../components/SplitConfirmButton';

export const AdminProfilePage: React.FC = () => {
  const { user, theme, setTheme, sessions, changePassword, revokeSession } = useApp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  if (!user) return null;

  const isGoogleOnly = user.authProvider === 'google';

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPassword) {
      setPwError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New password confirmation does not match.');
      return;
    }

    setPwSaving(true);
    try {
      await changePassword(currentPassword, newPassword, revokeOthers);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <AdminShell title="Administrator Profile">
      <div className="space-y-6 max-w-5xl">
        {/* Account Identity & Appearance */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                  {user.fullName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  @{user.username} · {user.email}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400">
                <ShieldCheck className="w-4 h-4" />
                Administrator
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800/80 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Account Status</p>
                <p className="font-medium text-emerald-700 dark:text-emerald-400 mt-0.5 capitalize">
                  {user.status || 'active'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Registered</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {new Date(user.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Last Sign-In</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Current session'}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Data Scope</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  Governance &amp; Security Only
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 space-y-4">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Theme Preference
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Synced between the Admin Panel and your messaging workspace.
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#1d2b44] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                Dark Mode
              </button>
            </div>
          </section>
        </div>

        {/* Password Change & Active Sessions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6">
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Update Admin Password
            </h2>
            {isGoogleOnly ? (
              <div className="mt-4 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                This administrator account uses Google Sign-In. Manage your password and recovery options directly in your Google Account settings.
              </div>
            ) : (
              <>
                {user.mustChangePassword && (
                  <div
                    role="alert"
                    className="mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-semibold">Password rotation required.</strong> This
                      administrator account is using its initial environment-provisioned password.
                      Set a new private password now.
                    </span>
                  </div>
                )}

                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Use a unique password for your administrator account.
                </p>

                {pwError && (
                  <div
                    role="alert"
                    className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>{pwError}</span>
                  </div>
                )}

                <form onSubmit={handlePasswordChange} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="admin-cur-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Current password
                    </label>
                    <input
                      id="admin-cur-pw"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-new-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      New password
                    </label>
                    <input
                      id="admin-new-pw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-conf-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Confirm new password
                    </label>
                    <input
                      id="admin-conf-pw"
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={revokeOthers}
                      onChange={(e) => setRevokeOthers(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070b16] text-blue-700 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      Sign out all other devices
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
                  >
                    {pwSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Update Password</span>
                  </button>
                </form>
              </>
            )}
          </section>

          <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Active Administrator Sessions
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Active browser sessions associated with @{user.username}.
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {sessions.map((session) => {
                const isMobile = session.os === 'Android' || session.os === 'iOS';
                const Icon = isMobile ? Smartphone : Monitor;
                return (
                  <div
                    key={session.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {session.deviceName}
                          </p>
                          {session.isCurrent && (
                            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              This device
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="font-mono">{session.ipAddress}</span> · Last active{' '}
                          {new Date(session.lastActiveAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {!session.isCurrent && (
                      <SplitConfirmButton
                        label="Sign out"
                        confirmLabel="Revoke Session"
                        tone="warning"
                        size="sm"
                        onConfirm={() => revokeSession(session.id)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
};
