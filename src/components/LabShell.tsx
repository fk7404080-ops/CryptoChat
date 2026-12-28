import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppRoute } from '../types';
import { AppShell } from './AppShell';

const LAB_TABS: { label: string; route: AppRoute }[] = [
  { label: 'Lab Overview', route: '/lab' },
  { label: 'Caesar Cipher', route: '/lab/caesar' },
  { label: 'Playfair Cipher', route: '/lab/playfair' },
  { label: 'Vigenère Cipher', route: '/lab/vigenere' },
];

export const LabShell: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => {
  const { user, route, navigate, apiFetch } = useApp();
  const [backendAuthorized, setBackendAuthorized] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user || user.role !== 'academic_reviewer') {
      setBackendAuthorized(false);
      return;
    }
    apiFetch('/api/lab/documentation')
      .then(() => setBackendAuthorized(true))
      .catch(() => setBackendAuthorized(false));
  }, [apiFetch, user]);

  if (!user || user.role !== 'academic_reviewer' || backendAuthorized === false) {
    return (
      <AppShell title="Access Restricted" breadcrumb="Academic Evaluation">
        <div className="max-w-lg mx-auto rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-7 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h2 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
            Academic authorization required
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            The Cryptography Learning Lab is restricted to authorized academic and developer
            reviewers. Normal messaging accounts cannot access internal cipher demonstrations.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/academic-access')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              Authorize Academic Access
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:text-white"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title={title} breadcrumb="Academic Cryptography Lab">
      <div className="space-y-6">
        <div className="rounded-xl bg-amber-50 dark:bg-[#161925] border border-amber-200 dark:border-amber-500/35 px-4 py-3.5 flex items-start sm:items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-100/90 leading-relaxed">
            <span className="font-semibold text-amber-800 dark:text-amber-300">
              Academic Evaluation Mode:
            </span>{' '}
            Classical ciphers below are isolated educational demonstrations and are never used in
            CryptoChat messaging.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-x-auto max-w-full">
          {LAB_TABS.map((tab) => {
            const active = route === tab.route;
            return (
              <button
                key={tab.route}
                type="button"
                onClick={() => navigate(tab.route)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-500/30'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="lab-grid-bg rounded-xl border border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0D1322]/90 p-4 sm:p-6">
          {children}
        </div>
      </div>
    </AppShell>
  );
};
