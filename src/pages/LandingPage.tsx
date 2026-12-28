import React from 'react';
import { Lock, CheckCheck, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';

export const LandingPage: React.FC = () => {
  const { navigate, user } = useApp();

  const previewMessages = [
    {
      id: 'm1',
      sender: 'peer',
      time: '09:41',
      text: 'Morning! I uploaded the updated project schedule for our group review.',
    },
    {
      id: 'm2',
      sender: 'self',
      time: '09:42',
      text: 'Got it — reviewing the notes now. Let’s sync here after lunch.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar (Always Light Mode) */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-slate-100">
              CryptoChat
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-400" aria-label="Primary">
            <a
              href="#overview"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#features"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#privacy"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate(user ? '/chat' : '/login')}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {user ? 'Open Messages' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section id="overview" className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <h1
                className="font-display font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-[1.12] [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.1rem, 3.6vw, 3.25rem)' }}
              >
                Simple, private messaging you can rely on.
              </h1>
              <p className="mt-5 text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Connect with your contacts, organize private conversations, and keep every message
                protected without dealing with complicated settings.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate(user ? '/chat' : '/register')}
                  className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>{user ? 'Open Messages' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate(user ? '/dashboard' : '/login')}
                  className="px-5 py-2.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  {user ? 'Dashboard' : 'Sign In'}
                </button>
              </div>
            </div>

            {/* Clean Chat Preview */}
            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden flex flex-col">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-900 text-white text-xs font-display font-semibold flex items-center justify-center shrink-0">
                      NR
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">Nadia Rahman</p>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                        <Lock className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span>Private conversation</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex-1 p-5 space-y-4 bg-slate-50/70">
                  {previewMessages.map((msg) => {
                    const isSelf = msg.sender === 'self';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                            isSelf
                              ? 'bg-blue-600 text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <p>{msg.text}</p>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                          <span>{msg.time}</span>
                          {isSelf && <CheckCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-400 truncate">
                    Write a message…
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(user ? '/chat' : '/register')}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    Get Started
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Simple Features */}
        <section id="features" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="font-display font-semibold text-2xl sm:text-3xl text-slate-900 dark:text-slate-100 tracking-tight">
                Designed for everyday conversations.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                CryptoChat focuses on clear messaging, simple contact management, and sensible
                account controls.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">01. Private by Default</p>
                <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                  Focused Conversations
                </h3>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Messages stay between you and the contacts you choose, with automatic protection
                  built into every thread.
                </p>
              </div>

              <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">02. Organized Contacts</p>
                <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                  Trusted Directory
                </h3>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Add people you know by username or email, see when they are online, and start
                  chatting in one click.
                </p>
              </div>

              <div id="privacy" className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">03. Account Control</p>
                <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                  Session Management
                </h3>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Review your signed-in devices, update your password anytime, and keep your
                  account under your control.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
            <BrandMark className="w-5 h-5" />
            <span className="font-display font-semibold text-slate-900 dark:text-slate-100">CryptoChat</span>
            <span aria-hidden="true">·</span>
            <span>Private Messaging</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
            <button type="button" onClick={() => navigate('/login')} className="hover:text-slate-900 transition-colors">
              Sign In
            </button>
            <button type="button" onClick={() => navigate('/register')} className="hover:text-slate-900 transition-colors">
              Create Account
            </button>
            <button type="button" onClick={() => navigate('/academic-access')} className="hover:text-slate-900 transition-colors">
              Academic Evaluation
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
