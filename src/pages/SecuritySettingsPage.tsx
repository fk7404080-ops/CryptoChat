import React, { useRef, useState } from 'react';
import {
  Monitor,
  Smartphone,
  Loader2,
  AlertCircle,
  Fingerprint,
  ScanFace,
  Trash2,
  Pencil,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { checkWebAuthnSupport, classifyWebAuthnError } from '../lib/webauthn';

export const SecuritySettingsPage: React.FC = () => {
  const {
    user,
    sessions,
    webauthnCredentials,
    changePassword,
    revokeSession,
    registerPasskey,
    renamePasskey,
    removePasskey,
  } = useApp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const [deviceLabel, setDeviceLabel] = useState('This browser (Face ID / Passkey)');
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [editingPasskeyId, setEditingPasskeyId] = useState<string | null>(null);
  const [editingPasskeyLabel, setEditingPasskeyLabel] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);
  const passkeyInFlightRef = useRef(false);

  if (!user) return null;

  const isGoogleOnly = user.authProvider === 'google';
  const webAuthnSupport = checkWebAuthnSupport();
  const webAuthnAvailable = webAuthnSupport.supported;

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

  const handleRegisterPasskey = async () => {
    if (passkeyInFlightRef.current) return;
    passkeyInFlightRef.current = true;
    setPasskeyError(null);
    setPasskeyBusy(true);
    try {
      await registerPasskey(deviceLabel.trim() || 'Face ID / Passkey');
    } catch (err) {
      const friendly = classifyWebAuthnError(err, 'register');
      setPasskeyError(friendly.message);
    } finally {
      passkeyInFlightRef.current = false;
      setPasskeyBusy(false);
    }
  };

  const handleSaveRename = async (credentialRecordId: string) => {
    const clean = editingPasskeyLabel.trim();
    if (clean.length < 1 || clean.length > 60) {
      setPasskeyError('Passkey name must be between 1 and 60 characters.');
      return;
    }
    setPasskeyError(null);
    setRenamingBusy(true);
    try {
      await renamePasskey(credentialRecordId, clean);
      setEditingPasskeyId(null);
      setEditingPasskeyLabel('');
    } catch (err) {
      setPasskeyError(err instanceof Error ? err.message : 'Unable to rename passkey.');
    } finally {
      setRenamingBusy(false);
    }
  };

  return (
    <AppShell title="Password & Sessions" breadcrumb="Account">
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6">
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Change Password
            </h2>

            {isGoogleOnly ? (
              <div className="mt-4 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Your account signs in with Google. To update your password or recovery settings, visit your Google Account security page.
              </div>
            ) : (
              <>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Use a strong password that you do not reuse on other websites.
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
                      htmlFor="sec-cur-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Current password
                    </label>
                    <input
                      id="sec-cur-pw"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="sec-new-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      New password
                    </label>
                    <input
                      id="sec-new-pw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="sec-conf-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Confirm new password
                    </label>
                    <input
                      id="sec-conf-pw"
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
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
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
                Active Devices
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Browsers currently signed in to @{user.username}.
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
                          Last active {new Date(session.lastActiveAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {!session.isCurrent && (
                      <SplitConfirmButton
                        size="sm"
                        tone="warning"
                        label="Sign out"
                        confirmLabel="Revoke"
                        onConfirm={() => revokeSession(session.id)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Face ID / Passkey Biometric Unlock Management */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
                <ScanFace className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                  Face ID &amp; Biometric Passkeys
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Enroll this device&apos;s Touch ID, Face ID, Windows Hello, or security key for instant sign-in and screen lock verification.
                </p>
              </div>
            </div>
          </div>

          {passkeyError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div className="min-w-0 flex-1">
                <p>{passkeyError}</p>
                {webAuthnAvailable && (
                  <button
                    type="button"
                    disabled={passkeyBusy}
                    onClick={handleRegisterPasskey}
                    className="mt-1.5 inline-flex items-center gap-1 font-semibold text-rose-800 dark:text-rose-200 hover:underline disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Retry setup
                  </button>
                )}
              </div>
            </div>
          )}

          {webAuthnAvailable ? (
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                maxLength={60}
                placeholder="Device label (e.g., MacBook Touch ID)"
                className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={handleRegisterPasskey}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {passkeyBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Fingerprint className="w-4 h-4" />
                )}
                <span>{passkeyBusy ? 'Waiting for prompt…' : 'Register Passkey'}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
              {webAuthnSupport.reason ||
                'WebAuthn platform authenticators are not available in this browser environment.'}
            </div>
          )}

          {webauthnCredentials.length > 0 && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-800/80 overflow-hidden">
              {webauthnCredentials.map((cred) => {
                const isEditing = editingPasskeyId === cred.id;
                return (
                  <div
                    key={cred.id}
                    className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/40"
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2 max-w-sm">
                          <input
                            type="text"
                            value={editingPasskeyLabel}
                            onChange={(e) => setEditingPasskeyLabel(e.target.value)}
                            maxLength={60}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(cred.id);
                              if (e.key === 'Escape') setEditingPasskeyId(null);
                            }}
                            aria-label="New passkey name"
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={renamingBusy}
                            onClick={() => void handleSaveRename(cred.id)}
                            aria-label="Save passkey name"
                            className="h-8 w-8 rounded-md bg-blue-600 hover:bg-blue-500 text-white inline-flex items-center justify-center disabled:opacity-50"
                          >
                            {renamingBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={renamingBusy}
                            onClick={() => setEditingPasskeyId(null)}
                            aria-label="Cancel rename"
                            className="h-8 w-8 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {cred.deviceLabel}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        Added {new Date(cred.createdAt).toLocaleDateString()}
                        {cred.lastUsedAt
                          ? ` · Last used ${new Date(cred.lastUsedAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPasskeyId(cred.id);
                            setEditingPasskeyLabel(cred.deviceLabel);
                            setPasskeyError(null);
                          }}
                          className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                        >
                          <Pencil className="w-3 h-3" />
                          Rename
                        </button>
                      )}
                      <SplitConfirmButton
                        size="sm"
                        label="Remove"
                        confirmLabel="Confirm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onConfirm={() => removePasskey(cred.id)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
};
