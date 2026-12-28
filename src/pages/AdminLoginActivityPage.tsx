import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
  MonitorSmartphone,
  Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { LiquidTabs } from '../components/LiquidTabs';
import { LoginActivityRecord } from '../types';

interface LoginsResponse {
  logs: LoginActivityRecord[];
  total: number;
  page: number;
  totalPages: number;
  summary: {
    totalRecorded: number;
    successCount: number;
    failedCount: number;
    unusualCount: number;
    newDeviceCount: number;
    vpnProxyTorCount?: number;
    highRiskCount?: number;
  };
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}


function isLocalOrPrivateIp(ip: string): boolean {
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '::1' || ip === '0.0.0.0') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:');
}

export const AdminLoginActivityPage: React.FC = () => {
  const { apiFetch, pushToast } = useApp();

  const [logs, setLogs] = useState<LoginActivityRecord[]>([]);
  const [summary, setSummary] = useState<LoginsResponse['summary'] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [flaggedFilter, setFlaggedFilter] = useState<
    'all' | 'unusual' | 'new_device' | 'vpn_proxy_tor'
  >('all');
  const [riskFilter, setRiskFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
        status: statusFilter,
        flagged: flaggedFilter,
        riskLevel: riskFilter,
      });
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch<LoginsResponse>(`/api/admin/logins?${params.toString()}`);
      setLogs(res.logs);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setSummary(res.summary);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load login activity',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, flaggedFilter, fromDate, page, pushToast, riskFilter, search, statusFilter, toDate]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const clearFilters = () => {
    setStatusFilter('all');
    setFlaggedFilter('all');
    setRiskFilter('all');
    setFromDate('');
    setToDate('');
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  return (
    <AdminShell
      title="Login Activity & IP Tracking"
      actions={
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Proxy / local-IP diagnostic: warns when the server cannot see real client IPs */}
        {logs.some((l) => isLocalOrPrivateIp(l.ipAddress)) && (
          <div className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Some logins show a <strong className="font-medium">local or private IP</strong> (127.0.0.1, ::1, 10.x, 192.168.x). Real client IPs are not being recorded. If the app is deployed behind a proxy (such as Render), set <code>CRYPTOCHAT_TRUST_PROXY=1</code> and redeploy.
            </p>
          </div>
        )}

        {/* Privacy & Approximate Location Notice */}
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Location values are <strong className="font-medium text-slate-800 dark:text-slate-200">approximate (IP-based)</strong>{' '}
            city/country estimates only. GPS or exact physical coordinates are never collected, and
            passwords, private keys, and session tokens are never stored in login records.
          </p>
        </div>

        {/* Summary Counters */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Login summary counts">
          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Attempts</p>
            <p className="mt-1.5 font-display font-bold text-xl text-slate-900 dark:text-slate-100 tabular-nums">
              {summary?.totalRecorded ?? '—'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90">
            <p className="text-xs text-slate-500 dark:text-slate-400">Successful Logins</p>
            <p className="mt-1.5 font-display font-bold text-xl text-emerald-700 dark:text-emerald-400 tabular-nums">
              {summary?.successCount ?? '—'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90">
            <p className="text-xs text-slate-500 dark:text-slate-400">Failed Attempts</p>
            <p className="mt-1.5 font-display font-bold text-xl text-rose-600 dark:text-rose-400 tabular-nums">
              {summary?.failedCount ?? '—'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90">
            <p className="text-xs text-slate-500 dark:text-slate-400">VPN / Proxy / Tor</p>
            <p className="mt-1.5 font-display font-bold text-xl text-amber-700 dark:text-amber-400 tabular-nums">
              {summary ? `${summary.vpnProxyTorCount ?? 0} (${summary.highRiskCount ?? 0} high)` : '—'}
            </p>
          </div>
        </section>

        {/* Filter Toolbar */}
        <section className="p-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <LiquidTabs
                ariaLabel="Filter logins by status"
                size="sm"
                value={statusFilter}
                onChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
                tabs={[
                  { id: 'all', label: 'All Results' },
                  { id: 'success', label: 'Success' },
                  { id: 'failed', label: 'Failed' },
                ]}
              />

              <select
                aria-label="Filter by activity flag"
                value={flaggedFilter}
                onChange={(e) => {
                  setFlaggedFilter(
                    e.target.value as 'all' | 'unusual' | 'new_device' | 'vpn_proxy_tor'
                  );
                  setPage(1);
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Patterns</option>
                <option value="vpn_proxy_tor">VPN / Proxy / Tor Flagged</option>
                <option value="unusual">Unusual Activity Only</option>
                <option value="new_device">New Device Logins Only</option>
              </select>

              <select
                aria-label="Filter by risk level"
                value={riskFilter}
                onChange={(e) => {
                  setRiskFilter(e.target.value as 'all' | 'low' | 'medium' | 'high');
                  setPage(1);
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Risk Levels</option>
                <option value="high">High Risk</option>
                <option value="medium">Medium Risk</option>
                <option value="low">Low Risk</option>
              </select>
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search identifier, IP, location, browser…"
                aria-label="Search login activity"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/70">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="logins-from-date" className="text-slate-500 dark:text-slate-400">
                From
              </label>
              <input
                id="logins-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="logins-to-date" className="text-slate-500 dark:text-slate-400">
                To
              </label>
              <input
                id="logins-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200"
              />
            </div>

            {(statusFilter !== 'all' ||
              flaggedFilter !== 'all' ||
              riskFilter !== 'all' ||
              fromDate ||
              toDate ||
              searchInput) && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline ml-auto"
              >
                Reset Filters
              </button>
            )}
          </div>
        </section>

        {/* Login Activity Table */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                  <th className="py-3 px-4 font-medium">Account / Identifier</th>
                  <th className="py-3 px-4 font-medium">Status &amp; Signals</th>
                  <th className="py-3 px-4 font-medium">IP Address</th>
                  <th className="py-3 px-4 font-medium">Approximate Location (IP)</th>
                  <th className="py-3 px-4 font-medium">Client Environment</th>
                  <th className="py-3 px-4 font-medium text-right">Date &amp; Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Loading login records…
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      No login activity matches the selected filters.
                    </td>
                  </tr>
                ) : (
                  logs.map((ev) => (
                    <tr
                      key={ev.id}
                      className={`hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors ${
                        ev.isUnusual ? 'bg-amber-50/30 dark:bg-amber-950/10' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.username ? `@${ev.username}` : ev.identifier}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ev.email || `Identifier: ${ev.identifier}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <p
                          className={`text-xs font-medium ${
                            ev.status === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {ev.status === 'success' ? 'Success' : 'Failed'}
                          {ev.failureReason ? ` (${ev.failureReason.replace(/_/g, ' ')})` : ''}
                        </p>
                        {(ev.isUnusual || ev.isNewDevice) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {ev.isNewDevice && (
                              <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium">
                                <MonitorSmartphone className="w-3 h-3" />
                                New device
                              </span>
                            )}
                            {ev.isUnusual && (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                                <AlertTriangle className="w-3 h-3" />
                                Unusual{ev.unusualReason ? `: ${ev.unusualReason}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        <p>{ev.ipAddress}</p>
                        {(ev.torDetected || ev.vpnDetected || ev.proxyDetected) && (
                          <p className="text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                            {ev.torDetected ? 'Tor Exit' : ev.vpnDetected ? 'VPN / Anonymizer' : 'Proxy Relay'}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <p>{ev.approxLocation}</p>
                        {ev.isp && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {ev.isp} · Score {ev.riskScore ?? 0}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <p>{ev.browser} · {ev.os}</p>
                        <p className="text-[11px] text-slate-500">{ev.deviceType}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateTime(ev.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              {total} record{total === 1 ? '' : 's'} · Page {page} of {totalPages}
            </span>
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
};
