import React, { useEffect, useMemo, useState } from 'react';
import { Search, UserPlus, MessageSquare, Trash2, Loader2, Users, Flag, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { Avatar, Modal } from '../components/UI';
import { LiquidTabs } from '../components/LiquidTabs';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { formatLastSeen } from '../lib/media';
import { ContactRecord, ReportCategory } from '../types';

export const ContactsPage: React.FC = () => {
  const {
    contacts,
    addContactByQuery,
    createStudyPeer,
    removeContact,
    submitUserReport,
    startCall,
    navigate,
  } = useApp();

  const [filter, setFilter] = useState<'all' | 'online'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'user' | 'peer'>('user');
  const [queryInput, setQueryInput] = useState('');
  const [peerName, setPeerName] = useState('');
  const [peerDepartment, setPeerDepartment] = useState('General');
  const [addError, setAddError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContactRecord | null>(null);
  const [reportTarget, setReportTarget] = useState<ContactRecord | null>(null);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('suspicious_activity');
  const [reportReason, setReportReason] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitting, setReportSubmitting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 200);
    return () => clearTimeout(t);
  }, [search]);

  const filtered = useMemo(() => {
    const q = debouncedSearch;
    return contacts.filter((c) => {
      if (filter === 'online' && !c.online) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [contacts, filter, debouncedSearch]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    setSubmitting(true);
    try {
      if (addMode === 'user') {
        await addContactByQuery(queryInput);
        setQueryInput('');
      } else {
        await createStudyPeer(peerName, peerDepartment);
        setPeerName('');
      }
      setAddModalOpen(false);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add contact.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Contacts"
      actions={
        <button
          type="button"
          onClick={() => {
            setAddError(null);
            setAddModalOpen(true);
          }}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Contact</span>
          <span className="sm:hidden">Add</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <LiquidTabs
            ariaLabel="Filter contacts"
            value={filter}
            onChange={setFilter}
            tabs={[
              { id: 'all', label: 'All Contacts', badge: contacts.length },
              {
                id: 'online',
                label: 'Online',
                badge: contacts.filter((c) => c.online).length,
              },
            ]}
          />

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts…"
              aria-label="Search contacts"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-10 text-center">
            <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-500 dark:text-slate-400">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="mt-4 font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              {contacts.length === 0 ? 'No contacts yet' : 'No contacts match your search'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {contacts.length === 0
                ? 'Add a user by username or email to start a private conversation.'
                : 'Clear your search filter to see all contacts.'}
            </p>
            {contacts.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setAddMode('peer');
                  setAddModalOpen(true);
                }}
                className="mt-5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                Add Contact
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 divide-y divide-slate-200 dark:divide-slate-800/80 overflow-hidden">
            {filtered.map((contact) => (
              <div
                key={contact.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#0e1711] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar
                    name={contact.fullName}
                    avatarWebp={contact.avatarWebp}
                    online={contact.online}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {contact.fullName}
                      </p>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        @{contact.username}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {formatLastSeen(contact.lastSeenAt, contact.online)}
                      {contact.department ? ` · ${contact.department}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('/chat', { peerId: contact.peerUserId })}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message
                  </button>
                  {!contact.isInteractiveStudyPeer && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          startCall({
                            peerId: contact.peerUserId,
                            peerName: contact.fullName,
                            peerAvatarWebp: contact.avatarWebp,
                            mediaMode: 'audio',
                          })
                        }
                        aria-label={`Call ${contact.fullName}`}
                        title="Audio Call"
                        className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReportError(null);
                          setReportCategory('suspicious_activity');
                          setReportReason('');
                          setReportTarget(contact);
                        }}
                        aria-label={`Report ${contact.fullName}`}
                        title="Report account"
                        className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-300 dark:hover:border-amber-800/70 flex items-center justify-center transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(contact)}
                    aria-label={`Remove ${contact.fullName}`}
                    className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800/70 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Contact"
        description="Find an existing user by username or create a sample contact."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setAddMode('user');
                setAddError(null);
              }}
              className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                addMode === 'user'
                  ? 'bg-white dark:bg-[#1d2b44] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Find User
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMode('peer');
                setAddError(null);
              }}
              className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                addMode === 'peer'
                  ? 'bg-white dark:bg-[#1d2b44] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sample Contact
            </button>
          </div>

          {addError && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg p-3">
              {addError}
            </p>
          )}

          <form onSubmit={handleAddSubmit} className="space-y-4">
            {addMode === 'user' ? (
              <div>
                <label htmlFor="contact-query" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Username or email address
                </label>
                <input
                  id="contact-query"
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="username or colleague@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="peer-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Contact name
                  </label>
                  <input
                    id="peer-name"
                    type="text"
                    value={peerName}
                    onChange={(e) => setPeerName(e.target.value)}
                    placeholder="e.g. Nadia Rahman"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="peer-dept" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Group / Department
                  </label>
                  <input
                    id="peer-dept"
                    type="text"
                    value={peerDepartment}
                    onChange={(e) => setPeerDepartment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Add Contact</span>
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {deleteTarget && (
        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Remove contact?"
          description={`Remove ${deleteTarget.fullName} from your contacts list?`}
        >
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[38px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <SplitConfirmButton
              size="sm"
              label="Remove Contact"
              confirmLabel="Confirm Remove"
              onConfirm={async () => {
                await removeContact(deleteTarget.id);
                setDeleteTarget(null);
              }}
            />
          </div>
        </Modal>
      )}

      {reportTarget && (
        <Modal
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          title={`Report @${reportTarget.username}`}
          description="Submit an account safety report for administrator review. Private messages are never shared."
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReportError(null);
              setReportSubmitting(true);
              try {
                await submitUserReport(reportTarget.peerUserId, reportCategory, reportReason);
                setReportTarget(null);
              } catch (err) {
                setReportError(err instanceof Error ? err.message : 'Unable to submit report.');
              } finally {
                setReportSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            {reportError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg p-3">
                {reportError}
              </p>
            )}
            <div>
              <label htmlFor="report-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Reason Category
              </label>
              <select
                id="report-cat"
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="suspicious_activity">Suspicious Activity</option>
                <option value="spam">Unsolicited Spam</option>
                <option value="harassment">Harassment or Abuse</option>
                <option value="impersonation">Impersonation</option>
                <option value="other">Other Account Issue</option>
              </select>
            </div>
            <div>
              <label htmlFor="report-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Summary (10–500 characters)
              </label>
              <textarea
                id="report-reason"
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe the account issue without pasting private messages…"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reportSubmitting}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2"
              >
                {reportSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Submit Report</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </AppShell>
  );
};
