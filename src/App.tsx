import React, { Suspense, lazy, useEffect } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Intro } from './components/Intro';
import { ToastContainer } from './components/UI';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DynamicCallOverlay } from './components/DynamicCallOverlay';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { ChatPage } from './pages/ChatPage';
import { ContactsPage } from './pages/ContactsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SecuritySettingsPage } from './pages/SecuritySettingsPage';
import { AccountSettingsPage } from './pages/AccountSettingsPage';

const LabHubPage = lazy(() => import('./pages/LabHubPage').then((m) => ({ default: m.LabHubPage })));
const CaesarLabPage = lazy(() =>
  import('./pages/CaesarLabPage').then((m) => ({ default: m.CaesarLabPage }))
);
const PlayfairLabPage = lazy(() =>
  import('./pages/PlayfairLabPage').then((m) => ({ default: m.PlayfairLabPage }))
);
const VigenereLabPage = lazy(() =>
  import('./pages/VigenereLabPage').then((m) => ({ default: m.VigenereLabPage }))
);
const AcademicAccessPage = lazy(() =>
  import('./pages/AcademicAccessPage').then((m) => ({ default: m.AcademicAccessPage }))
);
const AdminAccessPage = lazy(() =>
  import('./pages/AdminAccessPage').then((m) => ({ default: m.AdminAccessPage }))
);
const AdminLoginPage = lazy(() =>
  import('./pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminLoginActivityPage = lazy(() =>
  import('./pages/AdminLoginActivityPage').then((m) => ({ default: m.AdminLoginActivityPage }))
);
const AdminSecurityPage = lazy(() =>
  import('./pages/AdminSecurityPage').then((m) => ({ default: m.AdminSecurityPage }))
);
const AdminReportsPage = lazy(() =>
  import('./pages/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminSessionsPage = lazy(() =>
  import('./pages/AdminSessionsPage').then((m) => ({ default: m.AdminSessionsPage }))
);
const AdminConfigPage = lazy(() =>
  import('./pages/AdminConfigPage').then((m) => ({ default: m.AdminConfigPage }))
);
const AdminProfilePage = lazy(() =>
  import('./pages/AdminProfilePage').then((m) => ({ default: m.AdminProfilePage }))
);
const StatesPage = lazy(() => import('./pages/StatesPage').then((m) => ({ default: m.StatesPage })));

const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authInitializing, navigate } = useApp();

  useEffect(() => {
    if (!authInitializing && !user) {
      navigate('/login', { replace: true });
    }
  }, [authInitializing, navigate, user]);

  if (authInitializing) {
    return (
      <div className="min-h-screen bg-[var(--cc-canvas)] text-[var(--cc-text-secondary)] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>Loading workspace…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return <>{children}</>;
};

const AcademicGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authInitializing, navigate } = useApp();

  useEffect(() => {
    if (!authInitializing && !user) {
      navigate('/login', { replace: true });
    }
  }, [authInitializing, navigate, user]);

  if (authInitializing) {
    return (
      <div className="min-h-screen bg-[var(--cc-canvas)] text-[var(--cc-text-secondary)] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>Checking access…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (user.role !== 'academic_reviewer') {
    return <AcademicAccessPage />;
  }

  return <>{children}</>;
};

const AdminGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authInitializing, navigate } = useApp();

  useEffect(() => {
    if (!authInitializing && !user) {
      navigate('/admin/login', { replace: true });
    }
  }, [authInitializing, navigate, user]);

  if (authInitializing) {
    return (
      <div className="min-h-screen bg-[var(--cc-canvas)] text-[var(--cc-text-secondary)] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>Verifying administrator privileges…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AdminLoginPage />;
  }

  if (user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#070b16] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-6 sm:p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center text-rose-600 dark:text-rose-400 mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-mono uppercase tracking-wide text-rose-600 dark:text-rose-400">
              403 · Access Restricted
            </p>
            <h1 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
              Administrator Privileges Required
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Your account (@{user.username}) does not have administrator permissions to view the
              Admin Panel.
            </p>
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => navigate('/dashboard', { replace: true })}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
            >
              Return to Workspace
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/login', { replace: true })}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200 text-sm font-medium"
            >
              Sign in via Admin Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

const RouterView: React.FC = () => {
  const { route } = useApp();

  switch (route) {
    case '/':
      return <LandingPage />;
    case '/login':
      return <LoginPage />;
    case '/register':
      return <RegisterPage />;
    case '/dashboard':
      return (
        <AuthGate>
          <DashboardPage />
        </AuthGate>
      );
    case '/chat':
      return (
        <AuthGate>
          <ChatPage />
        </AuthGate>
      );
    case '/contacts':
      return (
        <AuthGate>
          <ContactsPage />
        </AuthGate>
      );
    case '/profile':
      return (
        <AuthGate>
          <ProfilePage />
        </AuthGate>
      );
    case '/settings/security':
      return (
        <AuthGate>
          <SecuritySettingsPage />
        </AuthGate>
      );
    case '/settings/account':
      return (
        <AuthGate>
          <AccountSettingsPage />
        </AuthGate>
      );
    case '/academic-access':
      return <AcademicAccessPage />;
    case '/lab':
      return (
        <AcademicGate>
          <LabHubPage />
        </AcademicGate>
      );
    case '/lab/caesar':
      return (
        <AcademicGate>
          <CaesarLabPage />
        </AcademicGate>
      );
    case '/lab/playfair':
      return (
        <AcademicGate>
          <PlayfairLabPage />
        </AcademicGate>
      );
    case '/lab/vigenere':
      return (
        <AcademicGate>
          <VigenereLabPage />
        </AcademicGate>
      );
    case '/admin-access':
      return <AdminAccessPage />;
    case '/admin/login':
      return <AdminLoginPage />;
    case '/admin':
      return (
        <AdminGate>
          <AdminDashboardPage />
        </AdminGate>
      );
    case '/admin/users':
      return (
        <AdminGate>
          <AdminUsersPage />
        </AdminGate>
      );
    case '/admin/sessions':
      return (
        <AdminGate>
          <AdminSessionsPage />
        </AdminGate>
      );
    case '/admin/logins':
      return (
        <AdminGate>
          <AdminLoginActivityPage />
        </AdminGate>
      );
    case '/admin/security':
      return (
        <AdminGate>
          <AdminSecurityPage />
        </AdminGate>
      );
    case '/admin/reports':
      return (
        <AdminGate>
          <AdminReportsPage />
        </AdminGate>
      );
    case '/admin/config':
      return (
        <AdminGate>
          <AdminConfigPage />
        </AdminGate>
      );
    case '/admin/profile':
      return (
        <AdminGate>
          <AdminProfilePage />
        </AdminGate>
      );
    case '/states':
      return <StatesPage />;
    default:
      return <StatesPage />;
  }
};

const AuthenticatedCallHost: React.FC = () => {
  const { user, outgoingCall, clearOutgoingCall } = useApp();
  if (!user) return null;
  return (
    <DynamicCallOverlay
      outgoingCall={outgoingCall}
      onClearOutgoing={clearOutgoingCall}
    />
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        {['/', '/login', '/register'].includes(window.location.pathname) && <Intro />}
        <Suspense
          fallback={
            <div className="min-h-screen bg-[var(--cc-canvas)] text-[var(--cc-text-secondary)] flex items-center justify-center">
              <div className="flex items-center gap-2.5 text-sm">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400" />
                <span>Loading view…</span>
              </div>
            </div>
          }
        >
          <RouterView />
        </Suspense>
        <AuthenticatedCallHost />
        <ToastContainer />
      </AppProvider>
    </ErrorBoundary>
  );
}
