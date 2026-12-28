import React, { useMemo, useState } from 'react';
import { Check, Loader2, Search, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar, Modal } from './UI';
import { ContactRecord } from '../types';

export const NewGroupModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onCreated: (groupId: string) => void;
}> = ({ open, onClose, onCreated }) => {
  const { contacts, createGroup } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const eligibleContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q)
      );
    });
  }, [contacts, search]);

  const toggleContact = (peerUserId: string) => {
    setSelectedIds((prev) =>
      prev.includes(peerUserId) ? prev.filter((id) => id !== peerUserId) : [...prev, peerUserId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }
    const memberContacts: ContactRecord[] = contacts.filter((c) =>
      selectedIds.includes(c.peerUserId)
    );
    if (memberContacts.length === 0) {
      setError('Select at least one contact for the group.');
      return;
    }
    setSubmitting(true);
    try {
      const group = await createGroup({
        name: name.trim(),
        description: description.trim(),
        memberContacts,
      });
      setName('');
      setDescription('');
      setSelectedIds([]);
      setSearch('');
      onClose();
      onCreated(group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Group Chat"
      description="Create a private group chat with contacts from your list."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg p-3">
            {error}
          </p>
        )}

        <div>
          <label
            htmlFor="group-name"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Group name
          </label>
          <input
            id="group-name"
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Project Security Team"
            className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label
            htmlFor="group-desc"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Description (optional)
          </label>
          <input
            id="group-desc"
            type="text"
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short topic or purpose…"
            className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Select members ({selectedIds.length})
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts…"
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {eligibleContacts.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                <Users className="w-4 h-4 mx-auto mb-1 opacity-60" />
                No contacts available.
              </div>
            ) : (
              eligibleContacts.map((contact) => {
                const selected = selectedIds.includes(contact.peerUserId);
                return (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() => toggleContact(contact.peerUserId)}
                    className={`w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      selected
                        ? 'bg-blue-50/80 dark:bg-[#1A2742]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#0e1711]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={contact.fullName}
                        avatarWebp={contact.avatarWebp}
                        online={contact.online}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {contact.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">@{contact.username}</p>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || selectedIds.length === 0}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-2"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Create Group</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
