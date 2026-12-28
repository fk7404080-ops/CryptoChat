import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Eye,
  UserX,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Shield,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminShell } from '../components/AdminShell';
import { Modal } from '../components/UI';
import { LiquidTabs } from '../components/LiquidTabs';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import {
  AccountStatus,
  AdminUserSummary,
  LoginActivityRecord,
  UserReportRecord,
  UserRole,
} from '../types';

interface UserDetailResponse {
  user: AdminUserSummary;
  sessions: Array<{
    id: string;
    deviceName: string;
    browser: string;
    os: string;
    ipAddress: string;
    createdAt: string;
    lastActiveAt: string;
  }>;
  loginHistory: LoginActivityRecord[];
  reports: UserReportRecord[];
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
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

function formatRole(role: UserRole): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'academic_reviewer') return 'Academic Reviewer';
  return 'Standard User';
}

export const AdminUsersPage: React.FC = () => {
  const { apiFetch, pushToast, user: currentUser } = useApp();

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [loading, setLoading] = useState(true);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<UserDetailResponse | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<{
    user: AdminUserSummary;
    nextStatus: AccountStatus;
  } | null>(null);
  const [suspensionReason, setSuspensionReason] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '10',
        status: statusFilter,
        role: roleFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<{
        users: AdminUserSummary[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/admin/users?${params.toString()}`);
      setUsers(res.users);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load users',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, page, pushToast, roleFilter, search, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openUserDetail = async (userId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiFetch<UserDetailResponse>(`/api/admin/users/${userId}`);
      setDetailData(res);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load account details',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!confirmTarget) return;
    try {
      const res = await apiFetch<{ user: AdminUserSummary }>(
        `/api/admin/users/${confirmTarget.user.id}/status`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: confirmTarget.nextStatus,
            reason: confirmTarget.nextStatus === 'suspended' ? suspensionReason : '',
          }),
        }
      );
      pushToast({
        variant: 'success',
        title:
          confirmTarget.nextStatus === 'suspended'
            ? `Suspended @${res.user.username}`
            : `Activated @${res.user.username}`,
        description:
          confirmTarget.nextStatus === 'suspended'
            ? 'All active sessions for this account were terminated.'
            : 'The account can sign in again.',
      });
      setConfirmTarget(null);
      setSuspensionReason('');
      await loadUsers();
      if (detailData?.user.id === res.user.id) {
        await openUserDetail(res.user.id);
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleRoleChange = async (targetUserId: string, nextRole: UserRole) => {
    try {
      const res = await apiFetch<{ user: AdminUserSummary }>(
        `/api/admin/users/${targetUserId}/role`,
        {
          method: 'POST',
          body: JSON.stringify({ role: nextRole }),
        }
      );
      pushToast({
        variant: 'success',
        title: `Role updated for @${res.user.username}`,
        description: `Assigned role: ${formatRole(res.user.role)}`,
      });
      await loadUsers();
      if (detailData?.user.id === res.user.id) {
        await openUserDetail(res.user.id);
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to update role',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <AdminShell title="User Management">
      <div className="space-y-5">
        {/* Search and Filter Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <LiquidTabs
              ariaLabel="Filter accounts by status"
              size="sm"
              value={statusFilter}
              onChange={(next) => {
                setStatusFilter(next);
                setPage(1);
              }}
              tabs={[
                { id: 'all', label: 'All Statuses' },
                { id: 'active', label: 'Active' },
                { id: 'suspended', label: 'Suspended' },
              ]}
            />

            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as 'all' | UserRole);
                setPage(1);
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Roles</option>
              <option value="user">Standard Users</option>
              <option value="academic_reviewer">Academic Reviewers</option>
              <option value="admin">Administrators</option>
            </select>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by email, username, or name…"
              aria-label="Search users"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Users Table */}
        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0d1424]/60 text-xs">
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Registered</th>
                  <th className="py-3 px-4 font-medium">Last Login</th>
                  <th className="py-3 px-4 font-medium text-right">Sessions / Reports</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {loading && users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      Loading registered accounts…
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No user accounts match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {u.fullName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            @{u.username} · {u.email}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatRole(u.role)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              u.status === 'suspended'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {u.status === 'suspended' ? 'Suspended' : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDate(u.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDate(u.lastLoginAt)}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums text-right whitespace-nowrap">
                          {u.activeSessionCount} / {u.reportCount}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openUserDetail(u.id)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141d33] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Review</span>
                            </button>
                            {u.status === 'suspended' ? (
                              <button
                                type="button"
                                onClick={() => setConfirmTarget({ user: u, nextStatus: 'active' })}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Activate</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => setConfirmTarget({ user: u, nextStatus: 'suspended' })}
                                title={isSelf ? 'Cannot suspend your active admin account' : 'Suspend account'}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 text-xs font-medium inline-flex items-center gap-1"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Suspend</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              {total} total account{total === 1 ? '' : 's'} · Page {page} of {totalPages}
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

      {/* Confirmation Dialog for Activate / Suspend */}
      {confirmTarget && (
        <Modal
          open={Boolean(confirmTarget)}
          onClose={() => setConfirmTarget(null)}
          title={
            confirmTarget.nextStatus === 'suspended'
              ? `Suspend @${confirmTarget.user.username}?`
              : `Activate @${confirmTarget.user.username}?`
          }
          description={
            confirmTarget.nextStatus === 'suspended'
              ? 'Suspending this account immediately terminates all active sessions and blocks future sign-ins.'
              : 'Reactivating restores normal sign-in access for this account.'
          }
        >
          <div className="space-y-4">
            {confirmTarget.nextStatus === 'suspended' && (
              <div>
                <label
                  htmlFor="suspend-reason"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Administrative Reason (Optional)
                </label>
                <input
                  id="suspend-reason"
                  type="text"
                  value={suspensionReason}
                  onChange={(e) => setSuspensionReason(e.target.value)}
                  placeholder="e.g. Repeated abuse reports or security hold"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Close
              </button>
              <SplitConfirmButton
                label={confirmTarget.nextStatus === 'suspended' ? 'Suspend Account' : 'Activate Account'}
                confirmLabel={confirmTarget.nextStatus === 'suspended' ? 'Confirm Suspension' : 'Confirm Activation'}
                tone={confirmTarget.nextStatus === 'suspended' ? 'danger' : 'warning'}
                onConfirm={handleConfirmStatusChange}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Account Detail & Individual Login History Modal */}
      {(detailLoading || detailData) && (
        <Modal
          open={Boolean(detailLoading || detailData)}
          onClose={() => setDetailData(null)}
          title={detailData ? `Account Review: @${detailData.user.username}` : 'Loading account…'}
          description="Account status, login history, and report history. Messages and private keys remain inaccessible."
        >
          {detailLoading || !detailData ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>Loading account summary…</span>
            </div>
          ) : (
            <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">Full Name</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailData.user.fullName}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Email</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 break-all">
                    {detailData.user.email}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <p
                    className={`font-medium mt-0.5 ${
                      detailData.user.status === 'suspended'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {detailData.user.status === 'suspended' ? 'Suspended' : 'Active'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Registered</p>
                  <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                    {formatDate(detailData.user.createdAt)}
                  </p>
                </div>
              </div>

              {/* Role Management */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span className="font-medium text-slate-700 dark:text-slate-300">Account Role</span>
                </div>
                <select
                  aria-label="Account role"
                  value={detailData.user.role}
                  onChange={(e) => handleRoleChange(detailData.user.id, e.target.value as UserRole)}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="user">Standard User</option>
                  <option value="academic_reviewer">Academic Reviewer</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>

              {/* Active Sessions Summary */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Active Sessions ({detailData.sessions.length})
                </h3>
                {detailData.sessions.length === 0 ? (
                  <p className="text-xs text-slate-500">No active sessions.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detailData.sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/60 last:border-0"
                      >
                        <span className="text-slate-800 dark:text-slate-200">{s.deviceName}</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {s.ipAddress}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Individual Login History */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Recent Login History ({detailData.loginHistory.length})
                </h3>
                {detailData.loginHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">No login events recorded for this user.</p>
                ) : (
                  <div className="space-y-2">
                    {detailData.loginHistory.slice(0, 8).map((ev) => (
                      <div
                        key={ev.id}
                        className="text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/60 last:border-0 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-medium ${
                              ev.status === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {ev.status === 'success' ? 'Success' : 'Failed'}
                            {ev.isNewDevice ? ' · New Device' : ''}
                            {ev.isUnusual ? ' · Unusual' : ''}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {ev.browser} on {ev.os} ({ev.deviceType}) ·{' '}
                          <span className="font-mono">{ev.ipAddress}</span> · {ev.approxLocation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
    </AdminShell>
  );
};
