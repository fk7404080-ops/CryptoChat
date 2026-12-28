import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Star,
  DatabaseBackup,
  RotateCcw,
  Plus,
  Ban,
  ShieldAlert,
  UserPlus,
  Flag,
  Globe,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { LiveDownloadButton } from '../components/LiveDownloadButton';
import { AdminBackupSnapshot, AdminDashboardStats } from '../types';

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminDashboardPage: React.FC = () => {
  const { apiFetch, navigate, pushToast } = useApp();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [backups, setBackups] = useState<AdminBackupSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, backupsRes] = await Promise.all([
        apiFetch<AdminDashboardStats>('/api/admin/dashboard'),
        apiFetch<{ backups: AdminBackupSnapshot[] }>('/api/admin/backups'),
      ]);
      setStats(statsRes);
      setBackups(backupsRes.backups || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      const res = await apiFetch<{ snapshot: AdminBackupSnapshot }>('/api/admin/backups', {
        method: 'POST',
      });
      pushToast({
        variant: 'success',
        title: 'Backup snapshot created',
        description: `${res.snapshot.filename} (${formatBytes(res.snapshot.sizeBytes)})`,
      });
      await loadDashboard();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Backup creation failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreBackup = async (snapshot: AdminBackupSnapshot) => {
    try {
      await apiFetch<{ ok: boolean; restoredId: string }>(
        `/api/admin/backups/${encodeURIComponent(snapshot.id)}/restore`,
        { method: 'POST' }
      );
      pushToast({
        variant: 'success',
        title: 'Snapshot restored',
        description: `Restored state from ${snapshot.filename}. A safety pre-restore snapshot was also saved.`,
      });
      await loadDashboard();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Restore failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const maxTrendValue = stats
    ? Math.max(1, ...stats.loginTrend.map((d) => Math.max(d.success, d.failed)))
    : 1;

  return (
    <AdminShell
      title="Overview"
      actions={
        <div className="inline-flex items-center gap-2">
          <LiveDownloadButton
            label="Export Summary"
            filename={`cryptochat-admin-overview-${new Date().toISOString().slice(0, 10)}.json`}
            size="sm"
            getBlob={async () => {
              const payload = {
                exportedAt: new Date().toISOString(),
                overview: stats,
                backups: backups.map((b) => ({
                  id: b.id,
                  filename: b.filename,
                  reason: b.reason,
                  createdAt: b.createdAt,
                  sizeBytes: b.sizeBytes,
                  checksumSha256: b.checksumSha256,
                })),
              };
              return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            }}
          />
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        {/* Primary KPI Strip */}
        <section aria-label="Account and session metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Registered Users',
              value: stats?.totalUsers ?? '—',
              detail: 'Total platform accounts',
              icon: Users,
              accent: 'text-blue-700 dark:text-blue-400',
            },
            {
              label: 'Active Users',
              value: stats?.activeUsers ?? '—',
              detail: 'Enabled accounts',
              icon: UserCheck,
              accent: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'Suspended / Banned',
              value: stats ? `${stats.suspendedUsers} / ${stats.bannedUsers ?? 0}` : '—',
              detail: 'Restricted from sign-in',
              icon: stats && (stats.bannedUsers ?? 0) > 0 ? Ban : UserX,
              accent: 'text-rose-600 dark:text-rose-400',
            },
            {
              label: 'New Registrations (24h)',
              value: stats?.newRegistrations24h ?? '—',
              detail: 'Joined in the last 24 hours',
              icon: UserPlus,
              accent: 'text-blue-700 dark:text-blue-400',
            },
            {
              label: 'Suspicious Accounts',
              value: stats?.suspiciousAccounts ?? '—',
              detail: 'Elevated risk score accounts',
              icon: ShieldAlert,
              accent: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: 'Reported Users',
              value: stats?.reportedUsers ?? '—',
              detail: 'Distinct reported accounts',
              icon: Flag,
              accent: 'text-rose-600 dark:text-rose-400',
            },
            {
              label: 'VPN / Proxy / Tor Flags',
              value: stats?.vpnProxyCount ?? '—',
              detail: `${stats?.flaggedConnectionsCount ?? 0} total flagged events`,
              icon: Globe,
              accent: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: 'Active Sessions',
              value: stats?.activeSessions ?? '—',
              detail: 'Valid authenticated sessions',
              icon: Monitor,
              accent: 'text-blue-700 dark:text-blue-400',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {kpi.label}
                  </span>
                  <Icon className={`w-4 h-4 ${kpi.accent}`} />
                </div>
                <p className="mt-2 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                  {loading && !stats ? '…' : kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.detail}</p>
              </div>
            );
          })}
        </section>

        {/* Secondary Authentication, Feedback & Reports Metrics */}
        <section aria-label="Authentication and feedback metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Successful Logins
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                {loading && !stats ? '…' : (stats?.totalSuccessfulLogins ?? 0)}
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Failed Login Attempts
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                {loading && !stats ? '…' : (stats?.totalFailedLogins ?? 0)}
              </p>
            </div>
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Experience Rating
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                {loading && !stats
                  ? '…'
                  : stats?.averageFeedbackRating != null
                  ? `${stats.averageFeedbackRating.toFixed(1)} / 5`
                  : 'No ratings'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {stats?.feedbackCount ?? 0} submission{stats?.feedbackCount === 1 ? '' : 's'}
              </p>
            </div>
            <Star className="w-5 h-5 text-amber-500 shrink-0" />
          </div>

          <button
            type="button"
            onClick={() => navigate('/admin/reports')}
            className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 hover:border-blue-400 dark:hover:border-slate-700 text-left flex items-center justify-between gap-4 transition-colors"
          >
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Pending Reports
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                {loading && !stats ? '…' : (stats?.pendingReports ?? 0)}
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          </button>
        </section>

        {/* 7-Day Real Authentication Activity Chart */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                7-Day Sign-In Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daily successful vs. failed authentication attempts recorded by the server (UTC).
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Successful
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />
                Failed
              </span>
            </div>
          </div>

          {!stats || stats.loginTrend.every((d) => d.success === 0 && d.failed === 0) ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No login events recorded in the last 7 days yet.
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-44 pt-4 border-t border-slate-100 dark:border-slate-800/70">
              {stats.loginTrend.map((day) => {
                const successHeight = day.success > 0 ? Math.max(8, Math.round((day.success / maxTrendValue) * 100)) : 2;
                const failedHeight = day.failed > 0 ? Math.max(8, Math.round((day.failed / maxTrendValue) * 100)) : 2;
                return (
                  <div key={day.date} className="flex flex-col items-center h-full justify-end gap-2">
                    <div className="w-full flex items-end justify-center gap-1.5 flex-1 max-h-32">
                      <div
                        className="w-3 sm:w-4 rounded-t bg-blue-600 transition-all"
                        style={{
                          height: `${successHeight}%`,
                          opacity: day.success > 0 ? 1 : 0.15,
                        }}
                        title={`${day.label}: ${day.success} successful`}
                      />
                      <div
                        className="w-3 sm:w-4 rounded-t bg-rose-600 transition-all"
                        style={{
                          height: `${failedHeight}%`,
                          opacity: day.failed > 0 ? 1 : 0.15,
                        }}
                        title={`${day.label}: ${day.failed} failed`}
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {day.label}
                      </p>
                      <p className="text-[10px] font-mono tabular-nums text-slate-500">
                        {day.success}/{day.failed}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Encrypted Store Backups & Verified Restore */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <DatabaseBackup className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                  Data Backups &amp; Recovery Snapshots
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  SHA-256 verified store snapshots with automatic safety capture prior to any restore.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={creatingBackup}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingBackup ? 'Creating Snapshot…' : 'Create Backup Snapshot'}</span>
            </button>
          </div>

          {backups.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              No backup snapshots recorded yet. Create a manual snapshot above or wait for the scheduled backup cycle.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60">
                    <th className="py-2.5 px-4 font-medium">Snapshot File</th>
                    <th className="py-2.5 px-4 font-medium">Trigger</th>
                    <th className="py-2.5 px-4 font-medium">Size</th>
                    <th className="py-2.5 px-4 font-medium">SHA-256 Checksum</th>
                    <th className="py-2.5 px-4 font-medium">Created</th>
                    <th className="py-2.5 px-4 font-medium text-right">Recovery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {backups.slice(0, 8).map((snap) => (
                    <tr key={snap.id} className="hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors">
                      <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {snap.filename}
                      </td>
                      <td className="py-2.5 px-4 capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {snap.reason.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-4 tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatBytes(snap.sizeBytes)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {snap.checksumSha256.slice(0, 16)}…
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(snap.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <SplitConfirmButton
                          label="Restore"
                          confirmLabel="Confirm Restore"
                          tone="warning"
                          size="sm"
                          icon={<RotateCcw className="w-3.5 h-3.5" />}
                          onConfirm={() => handleRestoreBackup(snap)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Bottom 2-Column Split: Recent Registrations & Recent Security Events */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                Recent Registrations
              </h2>
              <button
                type="button"
                onClick={() => navigate('/admin/users')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Manage Users
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/70 flex-1">
              {!stats || stats.recentRegistrations.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">No registered users found.</p>
              ) : (
                stats.recentRegistrations.map((u) => (
                  <div
                    key={u.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {u.fullName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{u.username} · {u.email}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-xs font-medium ${
                          u.status === 'banned'
                            ? 'text-rose-700 dark:text-rose-400'
                            : u.status === 'suspended'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {u.status === 'banned'
                          ? 'Banned'
                          : u.status === 'suspended'
                            ? 'Suspended'
                            : 'Active'}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatShortDate(u.createdAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                Recent Security Events
              </h2>
              <button
                type="button"
                onClick={() => navigate('/admin/security')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                View All Events
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/70 flex-1">
              {!stats || stats.recentSecurityEvents.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No security events recorded yet.
                </p>
              ) : (
                stats.recentSecurityEvents.map((ev) => (
                  <div key={ev.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase tracking-wide ${
                          ev.severity === 'high' || ev.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : ev.severity === 'medium'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ev.severity} severity
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(ev.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                      {ev.summary}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {ev.ipAddress} · {ev.approxLocation}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
};
