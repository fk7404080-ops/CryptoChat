import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { LiquidTabs } from '../components/LiquidTabs';
import { SecurityEventRecord, SecuritySeverity } from '../types';

interface SecurityResponse {
  events: SecurityEventRecord[];
  total: number;
  page: number;
  totalPages: number;
  counts: {
    high: number;
    medium: number;
    low: number;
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

function formatEventType(type: string): string {
  return type
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const AdminSecurityPage: React.FC = () => {
  const { apiFetch, pushToast } = useApp();

  const [events, setEvents] = useState<SecurityEventRecord[]>([]);
  const [counts, setCounts] = useState<SecurityResponse['counts'] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [severityFilter, setSeverityFilter] = useState<'all' | SecuritySeverity>('all');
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

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
        severity: severityFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<SecurityResponse>(`/api/admin/security?${params.toString()}`);
      setEvents(res.events);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setCounts(res.counts);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load security events',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, page, pushToast, search, severityFilter]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  return (
    <AdminShell
      title="Security Monitoring"
      actions={
        <button
          type="button"
          onClick={loadEvents}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Severity Overview Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Security severity counts">
          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                High &amp; Critical Alerts
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-rose-600 dark:text-rose-400 tabular-nums">
                {counts?.high ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Unauthorized admin access, lockouts, repeated failures
              </p>
            </div>
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Medium Severity Events
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-amber-700 dark:text-amber-400 tabular-nums">
                {counts?.medium ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Unusual patterns, suspensions, blocked login attempts
              </p>
            </div>
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Low Severity / Informational
              </p>
              <p className="mt-1.5 font-display font-bold text-2xl text-slate-900 dark:text-slate-100 tabular-nums">
                {counts?.low ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                New-device logins, password changes, session revocations
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
          </div>
        </section>

        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <LiquidTabs
            ariaLabel="Filter security events by severity"
            size="sm"
            value={severityFilter}
            onChange={(next) => {
              setSeverityFilter(next);
              setPage(1);
            }}
            tabs={[
              { id: 'all', label: 'All Severities' },
              { id: 'high', label: 'High Severity', badge: counts?.high },
              { id: 'medium', label: 'Medium Severity', badge: counts?.medium },
              { id: 'low', label: 'Low Severity' },
            ]}
          />

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search event type, user, IP, or summary…"
              aria-label="Search security events"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Security Events Table */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Event Category</th>
                  <th className="py-3 px-4 font-medium">Account / Target</th>
                  <th className="py-3 px-4 font-medium">Summary</th>
                  <th className="py-3 px-4 font-medium">Source IP &amp; Approx. Location</th>
                  <th className="py-3 px-4 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {loading && events.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Loading security events…
                    </td>
                  </tr>
                ) : events.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      No security events match the current filter.
                    </td>
                  </tr>
                ) : (
                  events.map((ev) => (
                    <tr
                      key={ev.id}
                      className="hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold uppercase tracking-wide ${
                            ev.severity === 'high' || ev.severity === 'critical'
                              ? 'text-rose-600 dark:text-rose-400'
                              : ev.severity === 'medium'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {ev.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatEventType(ev.type)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ev.identifier || 'System'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-200 max-w-md leading-relaxed">
                        {ev.summary}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        <p className="font-mono tabular-nums">{ev.ipAddress}</p>
                        <p className="text-[11px]">{ev.approxLocation}</p>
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
              {total} event{total === 1 ? '' : 's'} · Page {page} of {totalPages}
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
