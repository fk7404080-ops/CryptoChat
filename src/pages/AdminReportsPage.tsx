import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Flag,
  ClipboardList,
  Loader2,
  ShieldCheck,
  Download,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { Modal } from '../components/UI';
import { LiquidTabs } from '../components/LiquidTabs';
import {
  AdminAuditLogRecord,
  AuditChainVerification,
  ReportStatus,
  UserReportRecord,
} from '../types';

interface ReportsResponse {
  reports: UserReportRecord[];
  total: number;
  page: number;
  totalPages: number;
  counts: {
    pending: number;
    under_review?: number;
    reviewed: number;
    resolved: number;
    rejected?: number;
  };
}

interface AuditLogsResponse {
  auditLogs: AdminAuditLogRecord[];
  total: number;
  page: number;
  totalPages: number;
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

function formatCategory(cat: UserReportRecord['category']): string {
  return cat
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export const AdminReportsPage: React.FC = () => {
  const { apiFetch, pushToast, user: currentUser } = useApp();

  const [activeTab, setActiveTab] = useState<'reports' | 'audit'>('reports');

  // Reports State
  const [reports, setReports] = useState<UserReportRecord[]>([]);
  const [reportCounts, setReportCounts] = useState<ReportsResponse['counts'] | null>(null);
  const [reportTotal, setReportTotal] = useState(0);
  const [reportPage, setReportPage] = useState(1);
  const [reportTotalPages, setReportTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [reportsLoading, setReportsLoading] = useState(true);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);
  const [chainResult, setChainResult] = useState<AuditChainVerification | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  // Review Modal State
  const [reviewTarget, setReviewTarget] = useState<UserReportRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<ReportStatus>('reviewed');
  const [resolutionNote, setResolutionNote] = useState('');
  const [suspendReportedUser, setSuspendReportedUser] = useState(false);
  const [banReportedUser, setBanReportedUser] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setReportPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(reportPage),
        limit: '12',
        status: statusFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<ReportsResponse>(`/api/admin/reports?${params.toString()}`);
      setReports(res.reports);
      setReportTotal(res.total);
      setReportTotalPages(res.totalPages);
      setReportCounts(res.counts);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load reports',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setReportsLoading(false);
    }
  }, [apiFetch, pushToast, reportPage, search, statusFilter]);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(auditPage),
        limit: '15',
      });
      const res = await apiFetch<AuditLogsResponse>(`/api/admin/audit-logs?${params.toString()}`);
      setAuditLogs(res.auditLogs);
      setAuditTotal(res.total);
      setAuditTotalPages(res.totalPages);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load administrative audit logs',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAuditLoading(false);
    }
  }, [apiFetch, auditPage, pushToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadAuditLogs();
    }
  }, [activeTab, loadAuditLogs]);

  const openReviewModal = (report: UserReportRecord) => {
    setReviewTarget(report);
    setNextStatus(report.status === 'pending' ? 'under_review' : report.status);
    setResolutionNote(report.resolutionNote || '');
    setSuspendReportedUser(false);
    setBanReportedUser(false);
  };

  const handleVerifyAuditChain = async () => {
    setVerifyingChain(true);
    try {
      const res = await apiFetch<AuditChainVerification>('/api/admin/audit-logs/verify');
      setChainResult(res);
      pushToast({
        variant: res.valid ? 'success' : 'error',
        title: res.valid ? 'Audit hash chain verified' : 'Audit hash chain integrity mismatch',
        description: res.valid
          ? `Checked ${res.checkedCount} chained entr${res.checkedCount === 1 ? 'y' : 'ies'}.`
          : `Integrity mismatch detected at entry ${res.brokenAtId}.`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Verification failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleExportReportsCsv = async () => {
    try {
      const res = await fetch('/api/admin/reports/export', { credentials: 'include' });
      if (!res.ok) throw new Error('Unable to export reports.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cryptochat-fraud-reports.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({ variant: 'success', title: 'Reports exported as CSV' });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      await apiFetch<{ report: UserReportRecord }>(`/api/admin/reports/${reviewTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          resolutionNote,
          suspendReportedUser: banReportedUser ? false : suspendReportedUser,
          banReportedUser,
        }),
      });
      pushToast({
        variant: 'success',
        title: `Report marked ${nextStatus.replace(/_/g, ' ')}`,
        description: banReportedUser
          ? `Account @${reviewTarget.reportedUsername} was banned and its sessions terminated.`
          : suspendReportedUser
            ? `Account @${reviewTarget.reportedUsername} was suspended and its sessions terminated.`
            : undefined,
      });
      setReviewTarget(null);
      await loadReports();
      if (activeTab === 'audit') {
        await loadAuditLogs();
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to update report',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <AdminShell
      title="Reports & Audit Log"
      actions={
        <div className="inline-flex items-center gap-2">
          {activeTab === 'reports' ? (
            <button
              type="button"
              onClick={handleExportReportsCsv}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleVerifyAuditChain}
              disabled={verifyingChain}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{verifyingChain ? 'Verifying…' : 'Verify Hash Chain'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (activeTab === 'reports' ? loadReports() : loadAuditLogs())}
            disabled={activeTab === 'reports' ? reportsLoading : auditLoading}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] hover:bg-slate-50 dark:hover:bg-[#141d33] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                (activeTab === 'reports' ? reportsLoading : auditLoading) ? 'animate-spin' : ''
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Privacy Guarantee */}
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Account reports capture only reporter-submitted summaries and account metadata. Private
            conversations and message contents remain strictly inaccessible to administrators.
          </p>
        </div>

        {/* Summary Counters & Tab Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <LiquidTabs
            ariaLabel="Reports and audit view switcher"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: 'reports',
                label: 'User Reports',
                icon: <Flag className="w-3.5 h-3.5" />,
                badge: reportCounts
                  ? reportCounts.pending + reportCounts.reviewed + reportCounts.resolved
                  : reportTotal,
              },
              {
                id: 'audit',
                label: 'Admin Audit Log',
                icon: <ClipboardList className="w-3.5 h-3.5" />,
              },
            ]}
          />

          {reportCounts && activeTab === 'reports' && (
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>
                Pending: <strong className="text-amber-700 dark:text-amber-400">{reportCounts.pending}</strong>
              </span>
              <span>
                Reviewed: <strong className="text-blue-700 dark:text-blue-400">{reportCounts.reviewed}</strong>
              </span>
              <span>
                Resolved: <strong className="text-emerald-700 dark:text-emerald-400">{reportCounts.resolved}</strong>
              </span>
            </div>
          )}
        </div>

        {activeTab === 'reports' ? (
          <>
            {/* Reports Filter Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <LiquidTabs
                ariaLabel="Filter reports by status"
                size="sm"
                value={statusFilter}
                onChange={(next) => {
                  setStatusFilter(next);
                  setReportPage(1);
                }}
                tabs={[
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending', badge: reportCounts?.pending },
                  { id: 'under_review', label: 'Under Review' },
                  { id: 'reviewed', label: 'Reviewed' },
                  { id: 'resolved', label: 'Resolved' },
                  { id: 'rejected', label: 'Rejected' },
                ]}
              />

              <div className="relative w-full lg:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search reported account, reporter, or reason…"
                  aria-label="Search reports"
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Reports Table */}
            <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                      <th className="py-3 px-4 font-medium">Reported Account</th>
                      <th className="py-3 px-4 font-medium">Category &amp; Details</th>
                      <th className="py-3 px-4 font-medium">Submitted By</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Submitted</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                    {reportsLoading && reports.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                          Loading reports…
                        </td>
                      </tr>
                    ) : reports.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                          No user reports match the current filter.
                        </td>
                      </tr>
                    ) : (
                      reports.map((rep) => (
                        <tr
                          key={rep.id}
                          className="hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors"
                        >
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {rep.reportedFullName} (@{rep.reportedUsername})
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {rep.reportedEmail} ·{' '}
                              <span
                                className={
                                  rep.reportedAccountStatus === 'banned'
                                    ? 'text-rose-700 dark:text-rose-400 font-medium'
                                    : rep.reportedAccountStatus === 'suspended'
                                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {rep.reportedAccountStatus === 'banned'
                                  ? 'Banned'
                                  : rep.reportedAccountStatus === 'suspended'
                                    ? 'Suspended'
                                    : 'Active'}
                              </span>
                            </p>
                            {(rep.repeatReportCount ?? 1) > 1 && (
                              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-0.5">
                                Repeat offender: {rep.repeatReportCount} reports
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 max-w-md">
                            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {formatCategory(rep.category)}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {rep.reason}
                            </p>
                            {rep.resolutionNote && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                Note: {rep.resolutionNote}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            @{rep.reporterUsername}
                          </td>
                          <td className="py-3 px-4 text-xs whitespace-nowrap">
                            <span
                              className={`font-medium capitalize ${
                                rep.status === 'pending'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : rep.status === 'reviewed'
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {rep.status}
                            </span>
                            {rep.reviewedByAdminUsername && (
                              <p className="text-[11px] text-slate-500">
                                by @{rep.reviewedByAdminUsername}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDateTime(rep.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openReviewModal(rep)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141d33]"
                            >
                              Review
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">
                  {reportTotal} report{reportTotal === 1 ? '' : 's'} · Page {reportPage} of{' '}
                  {reportTotalPages}
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reportPage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={reportPage >= reportTotalPages}
                    onClick={() => setReportPage((p) => Math.min(reportTotalPages, p + 1))}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </section>
          </>
        ) : (
          /* Administrative Audit Log Tab */
          <div className="space-y-4">
            {chainResult && (
              <div
                className={`px-4 py-3 rounded-xl border text-xs flex items-center gap-2.5 ${
                  chainResult.valid
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                }`}
              >
                {chainResult.valid ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {chainResult.valid
                    ? `SHA-256 hash chain valid across ${chainResult.checkedCount} chained audit entry/entries${chainResult.legacyCount > 0 ? ` (${chainResult.legacyCount} legacy entries)` : ''}.`
                    : `Integrity mismatch detected at entry ${chainResult.brokenAtId}.`}
                </span>
              </div>
            )}
            <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                      <th className="py-3 px-4 font-medium">Administrator</th>
                      <th className="py-3 px-4 font-medium">Action</th>
                      <th className="py-3 px-4 font-medium">Target</th>
                      <th className="py-3 px-4 font-medium">Summary</th>
                      <th className="py-3 px-4 font-medium">Source IP / Hash</th>
                      <th className="py-3 px-4 font-medium text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                    {auditLoading && auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                          Loading audit log…
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                          No administrative actions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((entry) => (
                        <tr
                          key={entry.id}
                          className="hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors"
                        >
                          <td className="py-3 px-4 text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            @{entry.adminUsername}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap">
                            {entry.action}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {entry.targetLabel || entry.targetType}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-200 max-w-md leading-relaxed">
                            {entry.summary}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            <p>{entry.ipAddress}</p>
                            {entry.entryHash && (
                              <p className="text-[10px] text-slate-400">
                                #{entry.entryHash.slice(0, 12)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDateTime(entry.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">
                {auditTotal} audit entr{auditTotal === 1 ? 'y' : 'ies'} · Page {auditPage} of{' '}
                {auditTotalPages}
              </span>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={auditPage >= auditTotalPages}
                  onClick={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            </section>
          </div>
        )}
      </div>

      {/* Review Report Modal */}
      {reviewTarget && (
        <Modal
          open={Boolean(reviewTarget)}
          onClose={() => setReviewTarget(null)}
          title={`Review Report: @${reviewTarget.reportedUsername}`}
          description={`Submitted by @${reviewTarget.reporterUsername} · Category: ${formatCategory(reviewTarget.category)}`}
        >
          <form onSubmit={handleSaveReview} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {reviewTarget.reason}
            </div>

            <div>
              <label
                htmlFor="report-status-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Report Status
              </label>
              <select
                id="report-status-select"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as ReportStatus)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="pending">Pending</option>
                <option value="under_review">Under Review</option>
                <option value="reviewed">Reviewed</option>
                <option value="resolved">Resolved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="report-resolution-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Administrative Resolution Note
              </label>
              <textarea
                id="report-resolution-note"
                rows={3}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                maxLength={400}
                placeholder="Record review outcome or rationale…"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 resize-none"
              />
            </div>

            {reviewTarget.reportedUserId !== currentUser?.id &&
              reviewTarget.reportedAccountStatus !== 'banned' && (
                <div className="space-y-2">
                  {reviewTarget.reportedAccountStatus !== 'suspended' && (
                    <label className="flex items-start gap-2.5 cursor-pointer select-none p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20">
                      <input
                        type="checkbox"
                        checked={suspendReportedUser}
                        disabled={banReportedUser}
                        onChange={(e) => setSuspendReportedUser(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-700 text-amber-600 focus:ring-amber-500"
                      />
                      <span className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                        Suspend <strong className="font-medium">@{reviewTarget.reportedUsername}</strong>{' '}
                        immediately and terminate active sessions
                      </span>
                    </label>
                  )}
                  <label className="flex items-start gap-2.5 cursor-pointer select-none p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20">
                    <input
                      type="checkbox"
                      checked={banReportedUser}
                      onChange={(e) => {
                        setBanReportedUser(e.target.checked);
                        if (e.target.checked) setSuspendReportedUser(false);
                      }}
                      className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-700 text-rose-600 focus:ring-rose-500"
                    />
                    <span className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                      Ban <strong className="font-medium">@{reviewTarget.reportedUsername}</strong>{' '}
                      permanently and terminate all active sessions
                    </span>
                  </label>
                </div>
              )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2"
              >
                {savingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Review</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </AdminShell>
  );
};
