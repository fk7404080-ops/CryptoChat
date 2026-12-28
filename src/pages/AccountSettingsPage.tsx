import React, { useEffect, useState } from 'react';
import { Trash2, Sun, Moon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { Modal, ToggleSwitch } from '../components/UI';
import { LiveDownloadButton } from '../components/LiveDownloadButton';
import { MagneticSaveBar } from '../components/MagneticSaveBar';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { LiquidRating } from '../components/LiquidRating';
import { UserAccountSettings } from '../types';

export const AccountSettingsPage: React.FC = () => {
  const { user, theme, setTheme, updateAccountSettings, apiFetch, deleteAccount, pushToast } =
    useApp();

  const [draftSettings, setDraftSettings] = useState<UserAccountSettings | null>(
    user?.accountSettings || null
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (user?.accountSettings) {
      setDraftSettings(user.accountSettings);
    }
  }, [user?.accountSettings]);

  if (!user || !draftSettings) return null;

  const isGoogleOnly = user.authProvider === 'google';
  const saved = user.accountSettings;
  const isDirty =
    draftSettings.securityAlerts !== saved.securityAlerts ||
    draftSettings.emailNotifications !== saved.emailNotifications ||
    draftSettings.desktopNotifications !== saved.desktopNotifications ||
    draftSettings.readReceipts !== saved.readReceipts ||
    draftSettings.compactDensity !== saved.compactDensity;

  const saveDraftSettings = async () => {
    setSavingSettings(true);
    try {
      await updateAccountSettings(draftSettings);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to save settings',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setDeleteError(null);
    if (isGoogleOnly) {
      if (deleteConfirmText.trim() !== 'DELETE') {
        setDeleteError('Type DELETE to confirm account deletion.');
        return;
      }
    } else if (!deletePassword) {
      setDeleteError('Enter your password to confirm deletion.');
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount(
        isGoogleOnly ? '' : deletePassword,
        isGoogleOnly ? deleteConfirmText.trim() : undefined
      );
      setDeleteOpen(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell title="Account Settings" breadcrumb="Account">
      <div className="space-y-6 max-w-3xl">
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Choose Light or Dark Mode for your authenticated workspace. Saved to your profile.
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 self-start sm:self-auto shrink-0">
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

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6">
          <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100 mb-1">
            Notifications &amp; Messaging
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
            Choose how you receive updates and how activity is shared with your contacts.
          </p>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            <ToggleSwitch
              checked={draftSettings.securityAlerts}
              onChange={(v) => setDraftSettings((s) => (s ? { ...s, securityAlerts: v } : s))}
              label="Account sign-in alerts"
              description="Notify you when your account is accessed from a new browser."
            />
            <ToggleSwitch
              checked={draftSettings.emailNotifications}
              onChange={(v) => setDraftSettings((s) => (s ? { ...s, emailNotifications: v } : s))}
              label="Email reminders for unread messages"
              description="Receive an email reminder if you have unread messages."
            />
            <ToggleSwitch
              checked={draftSettings.desktopNotifications}
              onChange={(v) => setDraftSettings((s) => (s ? { ...s, desktopNotifications: v } : s))}
              label="Browser notifications"
              description="Show a notification when a new message arrives while the tab is inactive."
            />
            <ToggleSwitch
              checked={draftSettings.readReceipts}
              onChange={(v) => setDraftSettings((s) => (s ? { ...s, readReceipts: v } : s))}
              label="Read receipts"
              description="Show contacts when you have read their latest message."
            />
            <ToggleSwitch
              checked={draftSettings.compactDensity}
              onChange={(v) => setDraftSettings((s) => (s ? { ...s, compactDensity: v } : s))}
              label="Compact conversation list"
              description="Use tighter spacing in the conversation sidebar."
            />
          </div>

          <MagneticSaveBar
            dirty={isDirty}
            saving={savingSettings}
            onSave={saveDraftSettings}
            onDiscard={() => setDraftSettings(user.accountSettings)}
            label="Notification preferences modified"
          />
        </section>

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Download Account Data
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
              Export a live-streamed archive of your account profile and contacts.
            </p>
          </div>
          <LiveDownloadButton
            label="Download Data"
            filename={`cryptochat-account-${user.username}.json`}
            getBlob={async () => {
              const archive = await apiFetch('/api/account/export');
              return new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
            }}
          />
        </section>

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6">
          <LiquidRating />
        </section>

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-rose-200 dark:border-rose-900/50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-base text-rose-700 dark:text-rose-200">
              Delete Account
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
              Permanently delete your CryptoChat account, contacts, and message history.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeletePassword('');
              setDeleteConfirmText('');
              setDeleteError(null);
              setDeleteOpen(true);
            }}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-rose-50 dark:bg-rose-600/20 hover:bg-rose-100 dark:hover:bg-rose-600/30 border border-rose-300 dark:border-rose-700/70 text-xs font-medium text-rose-700 dark:text-rose-200 inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Account</span>
          </button>
        </section>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Confirm account deletion"
        description={
          isGoogleOnly
            ? 'Type DELETE below to permanently delete your Google-linked account.'
            : 'Enter your password to permanently delete your account.'
        }
      >
        <div className="space-y-4">
          {deleteError && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg p-3">
              {deleteError}
            </p>
          )}
          {isGoogleOnly ? (
            <div>
              <label htmlFor="del-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Confirmation text
              </label>
              <input
                id="del-confirm"
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="del-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                id="del-pw"
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
              />
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="min-h-[38px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <SplitConfirmButton
              size="sm"
              label="Delete Account"
              confirmLabel="Permanently Delete"
              disabled={deleting}
              onConfirm={handleDeleteConfirm}
            />
          </div>
        </div>
      </Modal>
    </AppShell>
  );
};
