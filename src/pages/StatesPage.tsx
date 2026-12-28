import React, { useState } from 'react';
import {
  FileQuestion,
  Lock,
  WifiOff,
  MessageSquare,
  Users,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { BrandMark } from '../components/BrandMark';

type StateKind = '404' | '401' | 'network' | 'empty-chat' | 'empty-contacts';

export const StatesPage: React.FC = () => {
  const { user, navigate, pushToast } = useApp();
  const [activeState, setActiveState] = useState<StateKind>('404');
  const [retrying, setRetrying] = useState(false);

  const tabs: { id: StateKind; label: string }[] = [
    { id: '404', label: '404 Not Found' },
    { id: '401', label: 'Session Expired' },
    { id: 'network', label: 'Connection Error' },
    { id: 'empty-chat', label: 'Empty Messages' },
    { id: 'empty-contacts', label: 'Empty Contacts' },
  ];

  const handleRetry = () => {
    setRetrying(true);
    setTimeout(() => {
      setRetrying(false);
      pushToast({ variant: 'success', title: 'Connection restored' });
    }, 650);
  };

  const content = (
    <div className="space-y-6">
      <div>
        <h2 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
          Status &amp; Empty States
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Standard feedback and recovery views across CryptoChat.
        </p>
      </div>

      {/* State Selector Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-x-auto max-w-full">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveState(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeState === tab.id
                ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Rendered State Preview Frame */}
      <div className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 min-h-[340px] flex items-center justify-center p-6 sm:p-10">
        {activeState === '404' && (
          <div className="max-w-md text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-600 dark:text-slate-300">
              <FileQuestion className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-mono text-blue-700 dark:text-blue-400 mb-1">404</p>
              <h3 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                Page not found
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                The page you are looking for does not exist or may have been moved.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate(user ? '/chat' : '/')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                {user ? 'Go to Messages' : 'Back to Home'}
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:text-white"
                >
                  Dashboard
                </button>
              )}
            </div>
          </div>
        )}

        {activeState === '401' && (
          <div className="max-w-md text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                Your session has expired
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Please sign in again to continue viewing your private conversations.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                Sign In Again
              </button>
            </div>
          </div>
        )}

        {activeState === 'network' && (
          <div className="max-w-md text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400">
              <WifiOff className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                Unable to reach server
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Check your internet connection and try again to sync your messages.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              disabled={retrying}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Reconnecting…' : 'Retry Connection'}</span>
            </button>
          </div>
        )}

        {activeState === 'empty-chat' && (
          <div className="max-w-md text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-blue-700 dark:text-blue-400">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                No conversations yet
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Add a contact to start a private conversation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(user ? '/contacts' : '/register')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              {user ? 'Browse Contacts' : 'Create Account'}
            </button>
          </div>
        )}

        {activeState === 'empty-contacts' && (
          <div className="max-w-md text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-600 dark:text-slate-300">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
                Your contact list is empty
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Search for someone by username or email to add them to your contacts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(user ? '/contacts' : '/register')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              Add First Contact
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (user) {
    return (
      <AppShell title="Page Not Found" breadcrumb="Status">
        {content}
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="h-16 border-b border-slate-200 bg-white/95">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-6 h-6" />
            <span className="font-display font-bold text-base text-slate-900">CryptoChat</span>
          </button>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8">{content}</main>
    </div>
  );
};
