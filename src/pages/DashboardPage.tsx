import React, { useEffect, useMemo, useState } from 'react';
import { Search, MessageSquare, UserPlus, Lock, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/UI';
import { LiquidRating } from '../components/LiquidRating';
import { formatLastSeen } from '../lib/media';

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const DashboardPage: React.FC = () => {
  const { user, contacts, conversations, groups, dataLoading, navigate, createStudyPeer } = useApp();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [creatingPeer, setCreatingPeer] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 200);
    return () => clearTimeout(t);
  }, [search]);

  const filteredConversations = useMemo(() => {
    const q = debouncedSearch;
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.peer.fullName.toLowerCase().includes(q) ||
        c.peer.username.toLowerCase().includes(q)
    );
  }, [conversations, debouncedSearch]);

  const filteredGroups = useMemo(() => {
    const q = debouncedSearch;
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, debouncedSearch]);

  const filteredContacts = useMemo(() => {
    const q = debouncedSearch;
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q)
    );
  }, [contacts, debouncedSearch]);

  const handleQuickAddPeer = async () => {
    setCreatingPeer(true);
    try {
      const peer = await createStudyPeer('Nadia Rahman', 'Team Member');
      navigate('/chat', { peerId: peer.peerUserId });
    } finally {
      setCreatingPeer(false);
    }
  };

  return (
    <AppShell
      title="Dashboard"
      actions={
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Open Messages</span>
          <span className="sm:hidden">Chat</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-xl text-slate-900 dark:text-slate-100">
              Welcome back, {user?.fullName.split(' ')[0]}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Pick up a recent conversation or message one of your contacts.
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations or contacts…"
              aria-label="Search conversations or contacts"
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Recent Conversations */}
          <section className="lg:col-span-8 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
              <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                Recent Conversations
              </h3>
              <button
                type="button"
                onClick={() => navigate('/chat')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
              >
                Open chat
              </button>
            </div>

            {dataLoading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800/40 animate-pulse" />
                ))}
              </div>
            ) : filteredConversations.length === 0 && filteredGroups.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-500 dark:text-slate-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-200">
                  {search ? 'No conversations match your search' : 'No conversations yet'}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                  {search
                    ? 'Try another name or username.'
                    : 'Add someone from your contacts or start a sample chat to try messaging.'}
                </p>
                {!search && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate('/contacts')}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add Contact
                    </button>
                    <button
                      type="button"
                      onClick={handleQuickAddPeer}
                      disabled={creatingPeer}
                      className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-[#141d33] hover:bg-slate-200 dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium"
                    >
                      {creatingPeer ? 'Starting Chat…' : 'Start Sample Chat'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {filteredGroups.map((group) => (
                  <button
                    key={`group:${group.id}`}
                    type="button"
                    onClick={() => navigate('/chat', { groupId: group.id })}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#141d33] transition-colors text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar name={group.name} avatarWebp={group.avatarWebp} isGroup />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {group.name}
                          </span>
                          <span className="text-xs text-slate-500 truncate tabular-nums">
                            {group.members.length} members
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                          <Users className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
                          <span className="truncate">
                            {group.lastMessage ? 'Group message' : 'Group chat'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatRelativeTime(group.updatedAt)}
                      </span>
                      {group.unreadCount > 0 && (
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                          {group.unreadCount} unread
                        </span>
                      )}
                    </div>
                  </button>
                ))}
                {filteredConversations.map((conv) => (
                  <button
                    key={conv.peerId}
                    type="button"
                    onClick={() => navigate('/chat', { peerId: conv.peerId })}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#141d33] transition-colors text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        name={conv.peer.fullName}
                        avatarWebp={conv.peer.avatarWebp}
                        online={conv.peer.online}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {conv.peer.fullName}
                          </span>
                          <span className="text-xs text-slate-500 truncate">
                            @{conv.peer.username}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                          <Lock className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />
                          <span className="truncate">
                            {conv.lastMessage ? 'Private message' : 'Ready to chat'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatRelativeTime(conv.updatedAt)}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                          {conv.unreadCount} unread
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Contacts List */}
          <section className="lg:col-span-4 rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
              <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                Contacts
              </h3>
              <button
                type="button"
                onClick={() => navigate('/contacts')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
              >
                Manage
              </button>
            </div>

            {filteredContacts.length === 0 ? (
              <div className="p-5 text-sm text-slate-600 dark:text-slate-400">
                No contacts added yet.{' '}
                <button
                  type="button"
                  onClick={() => navigate('/contacts')}
                  className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                >
                  Add a contact
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {filteredContacts.slice(0, 6).map((contact) => (
                  <div
                    key={contact.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={contact.fullName}
                        avatarWebp={contact.avatarWebp}
                        online={contact.online}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-200 truncate">
                          {contact.fullName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {formatLastSeen(contact.lastSeenAt, contact.online)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/chat', { peerId: contact.peerUserId })}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#141d33] hover:bg-slate-200 dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                    >
                      Chat
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="rounded-xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800/90 p-5 sm:p-6">
          <LiquidRating />
        </section>
      </div>
    </AppShell>
  );
};
