import React, { useState } from 'react';
import { Fingerprint, Loader2, LogOut, ScanFace, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isWebAuthnSupported } from '../lib/webauthn';

interface FaceIdUnlockModalProps {
  open: boolean;
  onUnlocked: () => void;
}

export const FaceIdUnlockModal: React.FC<FaceIdUnlockModalProps> = ({ open, onUnlocked }) => {
  const { user, webauthnCredentials, verifyBiometricUnlock, registerPasskey, logout } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !user) return null;

  const hasPasskey = webauthnCredentials.length > 0;
  const supported = isWebAuthnSupported();

  const handleUnlock = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!hasPasskey) {
        await registerPasskey('Browser Passkey');
      }
      await verifyBiometricUnlock();
      onUnlocked();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify device biometrics right now.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace lock verification"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-100 dark:bg-blue-950/60 dark:text-blue-400 dark:ring-blue-900/60">
          <ScanFace className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Workspace Locked
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Signed in as <span className="font-medium text-slate-900 dark:text-slate-200">{user.fullName}</span>.
          {hasPasskey
            ? ' Verify with Face ID, Touch ID, or your device passkey to resume.'
            : ' Register this device passkey once to unlock with biometrics.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {supported ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleUnlock}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              <span>
                {busy
                  ? 'Waiting for biometric prompt...'
                  : hasPasskey
                  ? 'Unlock with Face ID / Passkey'
                  : 'Set Up & Unlock with Face ID'}
              </span>
            </button>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              Platform passkeys are unavailable in this browser context. Sign out to re-authenticate.
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => logout()}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            Sign out instead
          </button>
        </div>

        <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          Protected by cryptographic WebAuthn verification
        </p>
      </div>
    </div>
  );
};
