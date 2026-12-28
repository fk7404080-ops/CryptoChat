import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  RefreshCw,
  MonitorSmartphone,
  Trash2,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { GlobalSessionRecord } from '../types';

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminSessionsPage: React.FC = () => {
  const { apiFetch, pushToast } = useApp();
  const [sessions, setSessions] = useState<GlobalSessionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<{ sessions: GlobalSessionRecord[]; total: number }>(
        `/api/admin/sessions${params.toString() ? `?${params.toString()}` : ''}`
      );
      setSessions(res.sessions);
      setTotal(res.total);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load active sessions',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, pushToast, search]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleRevoke = async (session: GlobalSessionRecord) => {
    try {
      await apiFetch(
        `/api/admin/users/${encodeURIComponent(session.userId)}/sessions/${encodeURIComponent(session.id)}`,
        { method: 'DELETE' }
      );
      pushToast({
        variant: 'success',
        title: `Terminated session for @${session.username}`,
        description: `${session.browser} on ${session.os} (${session.ipAddress})`,
      });
      await loadSessions();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to revoke session',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <AdminShell
      title="Devices & Sessions"
      actions={
        <button
          type="button"
          onClick={loadSessions}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Session tokens, CSRF tokens, and private keys are never returned to this view. Network
            locations are approximate IP-based estimates only.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <MonitorSmartphone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {total}
              </strong>{' '}
              active session{total === 1 ? '' : 's'}
            </span>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search user, IP, browser, or OS…"
              aria-label="Search active sessions"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Device &amp; Browser</th>
                  <th className="py-3 px-4 font-medium">IP &amp; Network</th>
                  <th className="py-3 px-4 font-medium">Risk</th>
                  <th className="py-3 px-4 font-medium">Last Active</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {loading && sessions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Loading active sessions…
                    </td>
                  </tr>
                ) : sessions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      No active sessions found.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => {
                    const isFlagged = s.torDetected || s.vpnDetected || s.proxyDetected || s.riskScore >= 40;
                    return (
                      <tr
                        key={s.id}
                        className={`hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors ${
                          isFlagged ? 'bg-amber-50/30 dark:bg-amber-950/10' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {s.fullName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            @{s.username} · {s.email}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                          <p>{s.deviceName}</p>
                          <p className="text-[11px] text-slate-500">
                            {s.browser} · {s.os}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                            {s.ipAddress}
                          </p>
                          <p className="text-[11px] text-slate-500">{s.approxLocation}</p>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              s.riskScore >= 75
                                ? 'text-rose-600 dark:text-rose-400'
                                : isFlagged
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isFlagged && <ShieldAlert className="w-3.5 h-3.5" />}
                            <span>{s.riskScore}/100</span>
                          </span>
                          {(s.torDetected || s.vpnDetected || s.proxyDetected) && (
                            <p className="text-[10px] text-amber-700 dark:text-amber-400">
                              {s.torDetected ? 'Tor' : s.vpnDetected ? 'VPN' : 'Proxy'}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          <p>{formatDateTime(s.lastActiveAt)}</p>
                          <p className="text-[10px] text-slate-400">
                            Exp: {formatDateTime(s.expiresAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <SplitConfirmButton
                            label="Revoke"
                            confirmLabel="Terminate"
                            tone="danger"
                            size="sm"
                            icon={<Trash2 className="w-3.5 h-3.5" />}
                            onConfirm={() => handleRevoke(s)}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
};
