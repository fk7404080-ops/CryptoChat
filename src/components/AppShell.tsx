import React, { useState } from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Lock,
  UserCircle,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronDown,
  FlaskConical,
  ShieldCheck,
  Sun,
  Moon,
  ScanFace,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppRoute } from '../types';
import { BrandMark } from './BrandMark';
import { Avatar } from './UI';
import { FaceIdUnlockModal } from './FaceIdUnlockModal';

interface NavItem {
  label: string;
  route: AppRoute;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

export const AppShell: React.FC<{
  title: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
  fullBleed?: boolean;
  children: React.ReactNode;
}> = ({ title, breadcrumb, actions, fullBleed = false, children }) => {
  const { route, navigate, user, conversations, groups, logout, theme, setTheme, webauthnCredentials } =
    useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [screenLocked, setScreenLocked] = useState(false);

  const totalUnread =
    conversations.reduce((acc, c) => acc + c.unreadCount, 0) +
    groups.reduce((acc, g) => acc + g.unreadCount, 0);

  const primaryNav: NavItem[] = [
    { label: 'Dashboard', route: '/dashboard', icon: LayoutDashboard },
    { label: 'Messages', route: '/chat', icon: MessageSquare, badge: totalUnread || undefined },
    { label: 'Contacts', route: '/contacts', icon: Users },
  ];

  const accountNav: NavItem[] = [
    { label: 'Profile', route: '/profile', icon: UserCircle },
    { label: 'Password & Sessions', route: '/settings/security', icon: Lock },
    { label: 'Account Settings', route: '/settings/account', icon: Settings },
  ];

  const isAcademicReviewer = user?.role === 'academic_reviewer';
  const isAdmin = user?.role === 'admin';

  const isRouteActive = (itemRoute: AppRoute) => {
    if (itemRoute === '/lab') {
      return route.startsWith('/lab');
    }
    if (itemRoute === '/admin') {
      return route.startsWith('/admin');
    }
    return route === itemRoute;
  };

  const handleNav = (to: AppRoute) => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    navigate(to);
  };

  return (
    <div
      className={`bg-slate-50 dark:bg-[#070b16] text-slate-900 dark:text-slate-100 flex ${
        fullBleed ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-[#0d1424] border-r border-slate-200 dark:border-slate-800/80">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => handleNav('/chat')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              CryptoChat
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto" aria-label="Workspace navigation">
          <div className="space-y-1">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(item.route);
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNav(item.route)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white border border-blue-200 dark:border-slate-700/60'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-300 font-semibold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800/70">
            <p className="px-3 pb-1 text-xs font-medium text-slate-500">Account</p>
            {accountNav.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(item.route);
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNav(item.route)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white border border-blue-200 dark:border-slate-700/60'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {isAdmin && (
            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800/70">
              <p className="px-3 pb-1 text-xs font-medium text-blue-700 dark:text-blue-400">
                Administration
              </p>
              <button
                type="button"
                onClick={() => handleNav('/admin')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isRouteActive('/admin')
                    ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white border border-blue-200 dark:border-slate-700/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    isRouteActive('/admin')
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">Admin Panel</span>
              </button>
            </div>
          )}

          {isAcademicReviewer && (
            <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800/70">
              <p className="px-3 pb-1 text-xs font-medium text-amber-600 dark:text-amber-400/80">
                Academic Review
              </p>
              <button
                type="button"
                onClick={() => handleNav('/lab')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isRouteActive('/lab')
                    ? 'bg-amber-50 dark:bg-[#1d2b44] text-amber-800 dark:text-white border border-amber-200 dark:border-slate-700/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <FlaskConical
                  className={`w-4 h-4 shrink-0 ${
                    isRouteActive('/lab')
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">Cryptography Lab</span>
              </button>
            </div>
          )}
        </nav>

        {user && (
          <div className="p-3 border-t border-slate-200 dark:border-slate-800/80">
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors text-left"
              >
                <Avatar name={user.fullName} avatarWebp={user.avatarWebp} online={user.online} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {user.fullName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{user.username}
                  </p>
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {profileMenuOpen && (
                <div className="absolute bottom-full left-0 right-0 mb-2 bg-white dark:bg-[#141d33] border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-xl py-1 z-30">
                  <button
                    type="button"
                    onClick={() => handleNav('/profile')}
                    className="w-full px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center gap-2"
                  >
                    <UserCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/settings/account')}
                    className="w-full px-3 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center gap-2"
                  >
                    <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    Account Settings
                  </button>
                  <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full px-3 py-2 text-left text-sm text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-slate-800/80 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50 dark:bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-[#0d1424] border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <BrandMark className="w-6 h-6" />
                <span className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                  CryptoChat
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
              <div className="space-y-1">
                {primaryNav.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(item.route);
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => handleNav(item.route)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        active
                          ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-300">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                {accountNav.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(item.route);
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => handleNav(item.route)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        active
                          ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleNav('/admin')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isRouteActive('/admin')
                        ? 'bg-blue-50 dark:bg-[#1d2b44] text-blue-700 dark:text-white'
                        : 'text-blue-700 dark:text-blue-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Admin Panel
                  </button>
                )}
                {isAcademicReviewer && (
                  <button
                    type="button"
                    onClick={() => handleNav('/lab')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isRouteActive('/lab')
                        ? 'bg-amber-50 dark:bg-[#1d2b44] text-amber-800 dark:text-white'
                        : 'text-amber-700 dark:text-amber-300/90 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <FlaskConical className="w-4 h-4" />
                    Cryptography Lab
                  </button>
                )}
              </div>
            </nav>
            {user && (
              <div className="p-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={logout}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out ({user.username})
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          fullBleed ? 'h-full overflow-hidden' : 'min-h-screen'
        }`}
      >
        <header className="h-14 lg:h-16 px-4 lg:px-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#070b16]/95 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb ? (
                <div className="flex items-center gap-2 text-sm truncate">
                  <span className="text-slate-500 hidden sm:inline">{breadcrumb}</span>
                  <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
                  <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {title}
                  </h1>
                </div>
              ) : (
                <h1 className="font-display font-semibold text-base lg:text-lg text-slate-900 dark:text-slate-100 truncate">
                  {title}
                </h1>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {user && (
              <div
                role="group"
                aria-label="Theme switcher"
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  aria-pressed={theme === 'light'}
                  aria-label="Light Mode"
                  title="Light Mode"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    theme === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="hidden sm:inline">Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  aria-pressed={theme === 'dark'}
                  aria-label="Dark Mode"
                  title="Dark Mode"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    theme === 'dark'
                      ? 'bg-[#1d2b44] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="hidden sm:inline">Dark</span>
                </button>
              </div>
            )}

            {user && webauthnCredentials.length > 0 && (
              <button
                type="button"
                onClick={() => setScreenLocked(true)}
                title="Lock workspace with Face ID / Passkey"
                aria-label="Lock workspace"
                className="inline-flex min-h-[34px] items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <ScanFace className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span className="hidden md:inline">Lock</span>
              </button>
            )}

            {actions}

            {!user && (
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main
          className={
            fullBleed
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto'
          }
        >
          {children}
        </main>
      </div>

      <FaceIdUnlockModal open={screenLocked} onUnlocked={() => setScreenLocked(false)} />
    </div>
  );
};
