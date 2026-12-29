import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Lock,
  Paperclip,
  Send,
  Info,
  ArrowLeft,
  Check,
  CheckCheck,
  UserPlus,
  Users,
  X,
  FileText,
  Smile,
  Reply,
  Trash2,
  ChevronDown,
  ChevronUp,
  Ban,
  Copy,
  Eye,
  Flag,
  LogOut as LeaveIcon,
  Phone,
  ShieldCheck,
  Loader2,
  Video,
} from 'lucide-react';
import { ChatRealtimeEvent, useApp } from '../context/AppContext';
import { AppShell } from '../components/AppShell';
import { Avatar, ChatRowSkeleton, MessageListSkeleton, Modal } from '../components/UI';
import { EmojiPicker } from '../components/EmojiPicker';
import { NewGroupModal } from '../components/NewGroupModal';
import { LiquidTabs } from '../components/LiquidTabs';
import { ReactionDockBar, ReactionPills } from '../components/ReactionDock';
import { SplitConfirmButton } from '../components/SplitConfirmButton';
import { LiveDownloadButton } from '../components/LiveDownloadButton';
import { CommentOpticModal } from '../components/CommentOpticModal';
import {
  computeSafetyNumber,
  decodeRichMessagePayload,
  decryptAndVerifyMessage,
  decryptWithRoomKey,
  deriveSharedAesKey,
  encodeRichMessagePayload,
  encryptAndSignMessage,
  encryptWithRoomKey,
  unwrapGroupKeyFromEnvelope,
} from '../lib/crypto';
import {
  fileToEncryptedDataUrl,
  fileToOptimizedWebp,
  formatBytes,
  formatChatListTime,
  formatLastSeen,
} from '../lib/media';
import {
  AttachmentMeta,
  DecryptedMessage,
  EncryptedMessageEnvelope,
  GroupChatRecord,
  ReportCategory,
} from '../types';

const PAGE_SIZE = 30;

interface PendingAttachment {
  meta: AttachmentMeta;
  mediaDataUrl: string;
}

interface SidebarThreadItem {
  kind: 'dm' | 'group';
  id: string;
  title: string;
  subtitle: string;
  avatarWebp?: string | null;
  online?: boolean;
  unreadCount: number;
  updatedAt: string;
  lastMessage: EncryptedMessageEnvelope | null;
  isGroup: boolean;
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export const ChatPage: React.FC = () => {
  const {
    user,
    localKeys,
    contacts,
    conversations,
    groups,
    activeChat,
    setActiveChat,
    typingByThread,
    dataLoading,
    apiFetch,
    refreshWorkspace,
    createStudyPeer,
    addGroupMember,
    leaveGroup,
    toggleReaction,
    sendTyping,
    startCall,
    subscribeChatEvents,
    submitUserReport,
    navigate,
    pushToast,
  } = useApp();

  // Sidebar search (debounced) + tabs
  const [convSearchInput, setConvSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sidebarTab, setSidebarTab] = useState<'all' | 'unread' | 'groups' | 'online'>('all');

  // Thread state + pagination
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  // Composer + UI controls
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [replyingTo, setReplyingTo] = useState<DecryptedMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [showNewGroupModal, setShowNewGroupModal] = useState(false);
  const [creatingPeer, setCreatingPeer] = useState(false);

  // In-thread search
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');

  // Decrypted sidebar preview cache: messageId -> preview text
  const [previewCache, setPreviewCache] = useState<Record<string, string>>({});

  // Delete / Image Lightbox / Report / Safety number / Add group member modals
  const [deleteTarget, setDeleteTarget] = useState<DecryptedMessage | null>(null);
  const [deletingMsg, setDeletingMsg] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [safetyBlocks, setSafetyBlocks] = useState<string[] | null>(null);
  const [addingMemberId, setAddingMemberId] = useState('');
  const [addingMemberBusy, setAddingMemberBusy] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('suspicious_activity');
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [inspectingMsg, setInspectingMsg] = useState<DecryptedMessage | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [newMessagesWhileUp, setNewMessagesWhileUp] = useState(0);

  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    offsetTop: number;
    keyboardOpen: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastTypingSentAtRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const groupRoomKeyCacheRef = useRef<Map<string, CryptoKey>>(new Map());
  const isNearBottomRef = useRef<boolean>(true);
  const prevViewportHeightRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    };
  }, []);

  // Debounce sidebar search (200ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(convSearchInput.trim().toLowerCase()), 200);
    return () => clearTimeout(t);
  }, [convSearchInput]);

  // Select first thread automatically on desktop if none selected
  useEffect(() => {
    if (!activeChat && window.innerWidth >= 768) {
      if (conversations.length > 0) {
        setActiveChat({ kind: 'dm', id: conversations[0].peerId });
      } else if (groups.length > 0) {
        setActiveChat({ kind: 'group', id: groups[0].id });
      }
    }
  }, [activeChat, conversations, groups, setActiveChat]);

  const activeContact = useMemo(() => {
    if (activeChat?.kind !== 'dm') return null;
    const fromContacts = contacts.find((c) => c.peerUserId === activeChat.id);
    if (fromContacts) return fromContacts;
    // Fallback to conversation summary peer so composer never disappears if contacts list lags
    return conversations.find((c) => c.peerId === activeChat.id)?.peer || null;
  }, [activeChat, contacts, conversations]);

  const activeGroup: GroupChatRecord | null = useMemo(() => {
    if (activeChat?.kind !== 'group') return null;
    return groups.find((g) => g.id === activeChat.id) || null;
  }, [activeChat, groups]);

  // Always keep thread pane & composer open on mobile when a chat is selected,
  // even if the conversation has zero messages or peer details are still syncing.
  const hasOpenThread = Boolean(activeChat);

  // Visual Viewport API tracking for Android & iOS mobile keyboards
  useEffect(() => {
    if (!hasOpenThread) {
      setMobileViewport(null);
      return;
    }

    const updateViewport = () => {
      if (window.innerWidth >= 768) {
        setMobileViewport(null);
        return;
      }
      const vv = window.visualViewport;
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);
      const keyboardOpen = window.innerHeight - height > 120;

      const prevHeight = prevViewportHeightRef.current;
      prevViewportHeightRef.current = height;

      setMobileViewport({ height, offsetTop, keyboardOpen });

      // Keep latest messages visible when the mobile keyboard opens
      if (prevHeight > 0 && height < prevHeight - 80 && isNearBottomRef.current) {
        requestAnimationFrame(() => {
          const el = messagesScrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    };

    prevViewportHeightRef.current = Math.round(
      window.visualViewport ? window.visualViewport.height : window.innerHeight
    );
    updateViewport();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);

    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, [hasOpenThread]);

  // Lock background document scroll while mobile full-screen thread is open
  useEffect(() => {
    if (!hasOpenThread || window.innerWidth >= 768) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [hasOpenThread]);

  const getGroupRoomKey = useCallback(
    async (group: GroupChatRecord): Promise<CryptoKey | null> => {
      if (!user || !localKeys) return null;
      const cacheKey = `${group.id}|${user.id}`;
      const cached = groupRoomKeyCacheRef.current.get(cacheKey);
      if (cached) return cached;
      const envelope = group.wrappedKeys?.[user.id];
      if (!envelope) return null;
      try {
        const roomKey = await unwrapGroupKeyFromEnvelope(envelope, localKeys.ecdhPrivateKey);
        groupRoomKeyCacheRef.current.set(cacheKey, roomKey);
        return roomKey;
      } catch {
        return null;
      }
    },
    [localKeys, user]
  );

  // Decrypt last-message previews for sidebar list (cached per messageId)
  useEffect(() => {
    if (!user || !localKeys) return;
    let cancelled = false;

    const run = async () => {
      const updates: Record<string, string> = {};

      for (const conv of conversations) {
        const msg = conv.lastMessage;
        if (!msg || previewCache[msg.id] !== undefined) continue;
        if (msg.deletedForEveryone) {
          updates[msg.id] = 'Message was deleted';
          continue;
        }
        if (!conv.peer.publicKeys.ecdhPublicJwk) continue;
        try {
          const sharedKey = await deriveSharedAesKey(
            localKeys.ecdhPrivateKey,
            conv.peer.publicKeys.ecdhPublicJwk
          );
          const senderEcdsa =
            msg.senderId === user.id ? localKeys.ecdsaPublicJwk : conv.peer.publicKeys.ecdsaPublicJwk;
          const res = await decryptAndVerifyMessage(
            msg.ciphertext,
            msg.iv,
            msg.signature,
            sharedKey,
            senderEcdsa
          );
          if (res.error) {
            updates[msg.id] = 'Encrypted message';
          } else {
            const rich = decodeRichMessagePayload(res.plaintext);
            updates[msg.id] =
              rich.text ||
              (msg.attachmentMeta?.isImage
                ? 'Photo'
                : msg.attachmentMeta
                  ? msg.attachmentMeta.name
                  : 'Private message');
          }
        } catch {
          updates[msg.id] = 'Encrypted message';
        }
      }

      for (const group of groups) {
        const msg = group.lastMessage;
        if (!msg || previewCache[msg.id] !== undefined) continue;
        if (msg.deletedForEveryone) {
          updates[msg.id] = 'Message was deleted';
          continue;
        }
        const roomKey = await getGroupRoomKey(group);
        if (!roomKey) continue;
        const sender = group.members.find((m) => m.id === msg.senderId);
        const senderEcdsa =
          msg.senderId === user.id
            ? localKeys.ecdsaPublicJwk
            : sender?.publicKeys.ecdsaPublicJwk || null;
        try {
          const res = await decryptWithRoomKey(
            msg.ciphertext,
            msg.iv,
            msg.signature,
            roomKey,
            senderEcdsa
          );
          if (res.error) {
            updates[msg.id] = 'Encrypted group message';
          } else {
            const rich = decodeRichMessagePayload(res.plaintext);
            const prefix = msg.senderId === user.id ? 'You: ' : sender ? `${sender.fullName.split(' ')[0]}: ` : '';
            updates[msg.id] =
              prefix +
              (rich.text ||
                (msg.attachmentMeta?.isImage
                  ? 'Photo'
                  : msg.attachmentMeta
                    ? msg.attachmentMeta.name
                    : 'Message'));
          }
        } catch {
          updates[msg.id] = 'Encrypted group message';
        }
      }

      if (!cancelled && Object.keys(updates).length > 0) {
        setPreviewCache((prev) => ({ ...prev, ...updates }));
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [conversations, getGroupRoomKey, groups, localKeys, previewCache, user]);

  // Decrypt DM or Group message batch
  const decryptEnvelopes = useCallback(
    async (
      envelopes: EncryptedMessageEnvelope[],
      target: { kind: 'dm'; id: string } | { kind: 'group'; id: string }
    ): Promise<DecryptedMessage[]> => {
      if (!localKeys || !user) {
        return envelopes.map((env) => ({
          ...env,
          plaintext: '',
          signatureValid: null,
          decryptionError: 'This message could not be opened on this device.',
        }));
      }

      if (target.kind === 'dm') {
        const contact = contacts.find((c) => c.peerUserId === target.id);
        if (!contact?.publicKeys.ecdhPublicJwk) {
          return envelopes.map((env) => ({
            ...env,
            plaintext: '',
            signatureValid: null,
            decryptionError: 'This message could not be opened on this device.',
          }));
        }
        const sharedKey = await deriveSharedAesKey(
          localKeys.ecdhPrivateKey,
          contact.publicKeys.ecdhPublicJwk
        );
        return Promise.all(
          envelopes.map(async (env) => {
            if (env.deletedForEveryone) {
              return { ...env, plaintext: '', mediaDataUrl: null, signatureValid: true };
            }
            const senderEcdsaJwk =
              env.senderId === user.id
                ? localKeys.ecdsaPublicJwk
                : contact.publicKeys.ecdsaPublicJwk;
            const res = await decryptAndVerifyMessage(
              env.ciphertext,
              env.iv,
              env.signature,
              sharedKey,
              senderEcdsaJwk
            );
            if (res.error) {
              return {
                ...env,
                plaintext: '',
                signatureValid: res.signatureValid,
                decryptionError: res.error,
              };
            }
            const rich = decodeRichMessagePayload(res.plaintext);
            return {
              ...env,
              plaintext: rich.text,
              mediaDataUrl: rich.mediaDataUrl || null,
              signatureValid: res.signatureValid,
            };
          })
        );
      }

      const group = groups.find((g) => g.id === target.id);
      const roomKey = group ? await getGroupRoomKey(group) : null;
      if (!group || !roomKey) {
        return envelopes.map((env) => ({
          ...env,
          plaintext: '',
          signatureValid: null,
          decryptionError: 'Group encryption key is not available on this device.',
        }));
      }

      return Promise.all(
        envelopes.map(async (env) => {
          if (env.deletedForEveryone) {
            return { ...env, plaintext: '', mediaDataUrl: null, signatureValid: true };
          }
          const sender = group.members.find((m) => m.id === env.senderId);
          const senderEcdsaJwk =
            env.senderId === user.id
              ? localKeys.ecdsaPublicJwk
              : sender?.publicKeys.ecdsaPublicJwk || null;
          const res = await decryptWithRoomKey(
            env.ciphertext,
            env.iv,
            env.signature,
            roomKey,
            senderEcdsaJwk
          );
          if (res.error) {
            return {
              ...env,
              plaintext: '',
              signatureValid: res.signatureValid,
              decryptionError: res.error,
            };
          }
          const rich = decodeRichMessagePayload(res.plaintext);
          return {
            ...env,
            plaintext: rich.text,
            mediaDataUrl: rich.mediaDataUrl || null,
            signatureValid: res.signatureValid,
          };
        })
      );
    },
    [contacts, getGroupRoomKey, groups, localKeys, user]
  );

  // Load initial paginated messages when activeChat changes
  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      if (!activeChat) {
        setMessages([]);
        setHasMoreMessages(false);
        setNextCursor(null);
        return;
      }
      if (activeChat.kind === 'dm' && !activeContact) return;
      if (activeChat.kind === 'group' && !activeGroup) return;

      setThreadLoading(true);
      setReplyingTo(null);
      setShowEmojiPicker(false);
      setShowThreadSearch(false);
      setThreadSearchQuery('');

      try {
        const endpoint =
          activeChat.kind === 'dm'
            ? `/api/conversations/${activeChat.id}/messages?limit=${PAGE_SIZE}`
            : `/api/groups/${activeChat.id}/messages?limit=${PAGE_SIZE}`;
        const res = await apiFetch<{
          messages: EncryptedMessageEnvelope[];
          hasMore: boolean;
          nextCursor: string | null;
        }>(endpoint);

        if (cancelled) return;
        const decrypted = await decryptEnvelopes(res.messages, activeChat);
        if (cancelled) return;

        setMessages(decrypted);
        setHasMoreMessages(Boolean(res.hasMore));
        setNextCursor(res.nextCursor || null);
        isNearBottomRef.current = true;
        setShowJumpLatest(false);
        setNewMessagesWhileUp(0);

        const readUrl =
          activeChat.kind === 'dm'
            ? `/api/conversations/${activeChat.id}/read`
            : `/api/groups/${activeChat.id}/read`;
        await apiFetch(readUrl, { method: 'POST' });
        await refreshWorkspace();
        requestAnimationFrame(() => {
          const el = messagesScrollRef.current;
          if (el) {
            el.scrollTop = el.scrollHeight;
          } else {
            messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
          }
        });
      } catch (err) {
        if (!cancelled) {
          pushToast({
            variant: 'error',
            title: 'Unable to load conversation',
            description: err instanceof Error ? err.message : undefined,
          });
        }
      } finally {
        if (!cancelled) setThreadLoading(false);
      }
    };

    loadInitial();
    return () => {
      cancelled = true;
    };
    // Only re-fetch when activeChat identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChat?.kind, activeChat?.id]);

  // Safety number calculation when opening contact info panel
  useEffect(() => {
    let cancelled = false;
    if (!showInfoPanel || !activeContact || !localKeys) {
      setSafetyBlocks(null);
      return;
    }
    computeSafetyNumber(localKeys.fingerprint, activeContact.publicKeys.fingerprint).then((blocks) => {
      if (!cancelled) setSafetyBlocks(blocks);
    });
    return () => {
      cancelled = true;
    };
  }, [activeContact, localKeys, showInfoPanel]);

  // Live WebSocket thread updates
  useEffect(() => {
    return subscribeChatEvents(async (event: ChatRealtimeEvent) => {
      if (!activeChat) return;
      const matchesActive =
        (activeChat.kind === 'dm' && event.scope === 'dm' && event.peerId === activeChat.id) ||
        (activeChat.kind === 'group' && event.scope === 'group' && event.groupId === activeChat.id);
      if (!matchesActive) return;

      if (event.type === 'message:new') {
        const [decrypted] = await decryptEnvelopes([event.message], activeChat);
        if (!decrypted) return;
        setMessages((prev) =>
          prev.some((m) => m.id === decrypted.id) ? prev : [...prev, decrypted]
        );
        const readUrl =
          activeChat.kind === 'dm'
            ? `/api/conversations/${activeChat.id}/read`
            : `/api/groups/${activeChat.id}/read`;
        apiFetch(readUrl, { method: 'POST' }).catch(() => {});
        if (isNearBottomRef.current || decrypted.senderId === user?.id) {
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        } else {
          setNewMessagesWhileUp((n) => n + 1);
          setShowJumpLatest(true);
        }
      } else if (event.type === 'message:deleted' && event.deletedForEveryone) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.messageId
              ? {
                  ...m,
                  deletedForEveryone: true,
                  plaintext: '',
                  mediaDataUrl: null,
                  attachmentMeta: null,
                }
              : m
          )
        );
      } else if (event.type === 'messages:read') {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.senderId !== user?.id) return m;
            if (event.messageIds && !event.messageIds.includes(m.id)) return m;
            return { ...m, status: 'read' };
          })
        );
      } else if (event.type === 'message:reaction') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.messageId ? { ...m, reactions: event.reactions } : m
          )
        );
        setInspectingMsg((cur) =>
          cur && cur.id === event.messageId ? { ...cur, reactions: event.reactions } : cur
        );
      }
    });
  }, [activeChat, apiFetch, decryptEnvelopes, subscribeChatEvents, user?.id]);

  // Load older paginated messages
  const handleLoadOlder = async () => {
    if (!activeChat || !nextCursor || loadingOlder) return;
    const container = messagesScrollRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const prevScrollTop = container?.scrollTop || 0;

    setLoadingOlder(true);
    try {
      const endpoint =
        activeChat.kind === 'dm'
          ? `/api/conversations/${activeChat.id}/messages?limit=${PAGE_SIZE}&before=${encodeURIComponent(nextCursor)}`
          : `/api/groups/${activeChat.id}/messages?limit=${PAGE_SIZE}&before=${encodeURIComponent(nextCursor)}`;
      const res = await apiFetch<{
        messages: EncryptedMessageEnvelope[];
        hasMore: boolean;
        nextCursor: string | null;
      }>(endpoint);
      const decryptedOlder = await decryptEnvelopes(res.messages, activeChat);
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const uniqueOlder = decryptedOlder.filter((m) => !existingIds.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setHasMoreMessages(Boolean(res.hasMore));
      setNextCursor(res.nextCursor || null);

      requestAnimationFrame(() => {
        if (container) {
          const newScrollHeight = container.scrollHeight;
          container.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight);
        }
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to load older messages',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  // Typing indicator throttler
  const emitTyping = useCallback(
    (isTyping: boolean) => {
      if (!activeChat) return;
      if (!isTyping) {
        if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
        lastTypingSentAtRef.current = 0;
        sendTyping(activeChat, false);
        return;
      }
      const now = Date.now();
      if (now - lastTypingSentAtRef.current > 1800) {
        lastTypingSentAtRef.current = now;
        sendTyping(activeChat, true);
      }
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = setTimeout(() => {
        lastTypingSentAtRef.current = 0;
        if (activeChat) sendTyping(activeChat, false);
      }, 2200);
    },
    [activeChat, sendTyping]
  );

  // Send encrypted DM or Group message
  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeChat || !localKeys || !user) return;
    const text = draft.trim();
    if (!text && !attachment) return;

    setSending(true);
    emitTyping(false);

    try {
      const displayText =
        text ||
        (attachment
          ? attachment.meta.isImage
            ? ''
            : `Shared file: ${attachment.meta.name} (${formatBytes(attachment.meta.size)})`
          : '');
      const encodedPayload = encodeRichMessagePayload({
        text: displayText,
        mediaDataUrl: attachment?.mediaDataUrl || null,
      });

      if (activeChat.kind === 'dm') {
        if (!activeContact?.publicKeys.ecdhPublicJwk) {
          throw new Error('This contact is not ready to receive messages yet.');
        }
        const sharedKey = await deriveSharedAesKey(
          localKeys.ecdhPrivateKey,
          activeContact.publicKeys.ecdhPublicJwk
        );
        const envelope = await encryptAndSignMessage(
          encodedPayload,
          sharedKey,
          localKeys.ecdsaPrivateKey
        );

        const res = await apiFetch<{
          message: EncryptedMessageEnvelope;
          peerReply?: EncryptedMessageEnvelope | null;
        }>(`/api/conversations/${activeChat.id}/messages`, {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({
            ciphertext: envelope.ciphertext,
            iv: envelope.iv,
            signature: envelope.signature,
            replyToId: replyingTo?.id || null,
            attachmentMeta: attachment?.meta || null,
          }),
        });

        const incoming = res.peerReply ? [res.message, res.peerReply] : [res.message];
        const decryptedNew = await decryptEnvelopes(incoming, activeChat);
        setMessages((prev) => [...prev, ...decryptedNew]);
      } else {
        if (!activeGroup) return;
        const roomKey = await getGroupRoomKey(activeGroup);
        if (!roomKey) {
          throw new Error('Unable to access encrypted room key for this group.');
        }
        const envelope = await encryptWithRoomKey(
          encodedPayload,
          roomKey,
          localKeys.ecdsaPrivateKey
        );
        const res = await apiFetch<{ message: EncryptedMessageEnvelope }>(
          `/api/groups/${activeChat.id}/messages`,
          {
            method: 'POST',
            headers: { 'Idempotency-Key': crypto.randomUUID() },
            body: JSON.stringify({
              ciphertext: envelope.ciphertext,
              iv: envelope.iv,
              signature: envelope.signature,
              replyToId: replyingTo?.id || null,
              attachmentMeta: attachment?.meta || null,
            }),
          }
        );
        const decryptedNew = await decryptEnvelopes([res.message], activeChat);
        setMessages((prev) => [...prev, ...decryptedNew]);
      }

      setDraft('');
      setAttachment(null);
      setReplyingTo(null);
      setShowEmojiPicker(false);
      isNearBottomRef.current = true;
      setShowJumpLatest(false);
      setNewMessagesWhileUp(0);
      requestAnimationFrame(() => {
        if (composerRef.current) {
          composerRef.current.style.height = 'auto';
          composerRef.current.focus({ preventScroll: true });
        }
        const el = messagesScrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
      await refreshWorkspace();
      setTimeout(() => {
        const el = messagesScrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
        else messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to send message',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSending(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      if (file.type.startsWith('image/')) {
        const webp = await fileToOptimizedWebp(file, {
          maxDimension: 960,
          quality: 0.82,
          maxBytes: 450 * 1024,
        });
        const cleanName = file.name.replace(/\.[^.]+$/, '') + '.webp';
        setAttachment({
          meta: {
            name: cleanName,
            size: webp.size,
            mimeType: 'image/webp',
            isImage: true,
          },
          mediaDataUrl: webp.dataUrl,
        });
      } else {
        const encoded = await fileToEncryptedDataUrl(file, 768 * 1024);
        setAttachment({
          meta: {
            name: encoded.name,
            size: encoded.size,
            mimeType: encoded.mimeType,
            isImage: false,
          },
          mediaDataUrl: encoded.dataUrl,
        });
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Attachment rejected',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleDeleteMessage = async (scope: 'me' | 'everyone') => {
    if (!deleteTarget || !activeChat) return;
    setDeletingMsg(true);
    try {
      const url =
        activeChat.kind === 'dm'
          ? `/api/conversations/${activeChat.id}/messages/${deleteTarget.id}?scope=${scope}`
          : `/api/groups/${activeChat.id}/messages/${deleteTarget.id}?scope=${scope}`;
      await apiFetch(url, { method: 'DELETE' });

      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === deleteTarget.id
              ? {
                  ...m,
                  deletedForEveryone: true,
                  plaintext: '',
                  mediaDataUrl: null,
                  attachmentMeta: null,
                }
              : m
          )
        );
      }
      setDeleteTarget(null);
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to delete message',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingMsg(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = composerRef.current;
    if (!el) {
      setDraft((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const handleStartSamplePeer = async () => {
    setCreatingPeer(true);
    try {
      const peer = await createStudyPeer('Nadia Rahman', 'Team Member');
      setActiveChat({ kind: 'dm', id: peer.peerUserId });
    } finally {
      setCreatingPeer(false);
    }
  };

  const scrollToMessage = (msgId: string) => {
    const node = messageRefs.current[msgId];
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId(null), 1600);
  };

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom <= 120;
    isNearBottomRef.current = near;
    setShowJumpLatest(!near);
    if (near) {
      setNewMessagesWhileUp(0);
    }
  };

  const jumpToLatest = () => {
    isNearBottomRef.current = true;
    setShowJumpLatest(false);
    setNewMessagesWhileUp(0);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeChat || !user) return;
    // Optimistic update
    const applyOptimistic = (reactions?: Record<string, string[]>) => {
      const next = { ...(reactions || {}) };
      const list = next[emoji] || [];
      if (list.includes(user.id)) {
        const filtered = list.filter((id) => id !== user.id);
        if (filtered.length === 0) delete next[emoji];
        else next[emoji] = filtered;
      } else {
        next[emoji] = [...list, user.id];
      }
      return next;
    };
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, reactions: applyOptimistic(m.reactions) } : m))
    );
    try {
      const confirmed = await toggleReaction(activeChat, messageId, emoji);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: confirmed } : m))
      );
      setInspectingMsg((cur) =>
        cur && cur.id === messageId ? { ...cur, reactions: confirmed } : cur
      );
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Could not update reaction',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  // Build unified sidebar thread items (DMs + Groups)
  const sidebarItems: SidebarThreadItem[] = useMemo(() => {
    const dmItems: SidebarThreadItem[] = conversations.map((c) => {
      const typingList = typingByThread[`dm:${c.peerId}`] || [];
      let subtitle = 'Start chatting';
      if (typingList.length > 0) {
        subtitle = 'typing…';
      } else if (c.lastMessage) {
        subtitle = previewCache[c.lastMessage.id] || 'Private message';
      }
      return {
        kind: 'dm',
        id: c.peerId,
        title: c.peer.fullName,
        subtitle,
        avatarWebp: c.peer.avatarWebp || null,
        online: c.peer.online,
        unreadCount: c.unreadCount,
        updatedAt: c.updatedAt,
        lastMessage: c.lastMessage,
        isGroup: false,
      };
    });

    const groupItems: SidebarThreadItem[] = groups.map((g) => {
      const typingList = typingByThread[`group:${g.id}`] || [];
      let subtitle = `${g.members.length} members`;
      if (typingList.length > 0) {
        subtitle = `${typingList[0].userName.split(' ')[0]} is typing…`;
      } else if (g.lastMessage) {
        subtitle = previewCache[g.lastMessage.id] || 'Group message';
      }
      return {
        kind: 'group',
        id: g.id,
        title: g.name,
        subtitle,
        avatarWebp: g.avatarWebp || null,
        unreadCount: g.unreadCount,
        updatedAt: g.updatedAt,
        lastMessage: g.lastMessage,
        isGroup: true,
      };
    });

    const merged = [...dmItems, ...groupItems].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    return merged.filter((item) => {
      if (sidebarTab === 'unread' && item.unreadCount === 0) return false;
      if (sidebarTab === 'groups' && !item.isGroup) return false;
      if (sidebarTab === 'online' && !item.online) return false;
      if (!debouncedSearch) return true;
      return (
        item.title.toLowerCase().includes(debouncedSearch) ||
        item.subtitle.toLowerCase().includes(debouncedSearch)
      );
    });
  }, [conversations, debouncedSearch, groups, previewCache, sidebarTab, typingByThread]);

  const activeThreadKey = activeChat ? `${activeChat.kind}:${activeChat.id}` : '';
  const activeTypers = activeThreadKey ? typingByThread[activeThreadKey] || [] : [];

  const visibleMessages = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.plaintext.toLowerCase().includes(q));
  }, [messages, threadSearchQuery]);

  const messageMap = useMemo(() => {
    const map = new Map<string, DecryptedMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const nonGroupContacts = useMemo(() => {
    if (!activeGroup) return [];
    return contacts.filter((c) => !activeGroup.memberIds.includes(c.peerUserId));
  }, [activeGroup, contacts]);

  const getSenderLabel = (senderId: string) => {
    if (senderId === user?.id) return 'You';
    if (activeGroup) {
      return activeGroup.members.find((m) => m.id === senderId)?.fullName || 'Member';
    }
    return activeContact?.fullName || 'Contact';
  };

  return (
    <AppShell
      title="Messages"
      fullBleed
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewGroupModal(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Group</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/contacts')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#141d33] hover:bg-slate-200 dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add Contact</span>
          </button>
        </div>
      }
    >
      <div className="flex-1 min-h-0 flex overflow-hidden relative w-full max-w-full">
        {/* Left WhatsApp-Style Chat Sidebar */}
        <section
          aria-label="Conversations"
          className={`${
            hasOpenThread ? 'hidden md:flex' : 'flex'
          } w-full md:w-[330px] lg:w-[370px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0d1424]/75 min-w-0`}
        >
          {/* User Profile Strip */}
          {user && (
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#111A2E]">
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="flex items-center gap-2.5 min-w-0 text-left rounded-lg p-1 -ml-1 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
              >
                <Avatar name={user.fullName} avatarWebp={user.avatarWebp} online={user.online} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user.fullName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    @{user.username}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowNewGroupModal(true)}
                  aria-label="New group chat"
                  title="New group chat"
                  className="h-10 w-10 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                >
                  <Users className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/contacts')}
                  aria-label="Add contact"
                  title="Add contact"
                  className="h-10 w-10 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Search & Liquid Filter Tabs */}
          <div className="p-3 space-y-2.5 border-b border-slate-200 dark:border-slate-800/80">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={convSearchInput}
                onChange={(e) => setConvSearchInput(e.target.value)}
                placeholder="Search chats or groups…"
                aria-label="Search conversations"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-100 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <LiquidTabs
              size="sm"
              fullWidth
              ariaLabel="Conversation filter tabs"
              value={sidebarTab}
              onChange={setSidebarTab}
              tabs={[
                { id: 'all', label: 'All' },
                { id: 'unread', label: 'Unread' },
                { id: 'groups', label: 'Groups' },
                { id: 'online', label: 'Online' },
              ]}
            />
          </div>

          {/* Conversation & Group Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/60">
            {dataLoading && sidebarItems.length === 0 ? (
              <ChatRowSkeleton count={6} />
            ) : sidebarItems.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-200">
                  {debouncedSearch || sidebarTab !== 'all'
                    ? 'No matching conversations'
                    : 'No conversations yet'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {debouncedSearch || sidebarTab !== 'all'
                    ? 'Try clearing your filter or search query.'
                    : 'Add a contact, start a sample chat, or create a group.'}
                </p>
                {!debouncedSearch && sidebarTab === 'all' && (
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartSamplePeer}
                      disabled={creatingPeer}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
                    >
                      {creatingPeer ? 'Creating…' : 'Start Sample Chat'}
                    </button>
                    {contacts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowNewGroupModal(true)}
                        className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-[#141d33] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium"
                      >
                        New Group
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              sidebarItems.map((item) => {
                const isSelected = activeChat?.kind === item.kind && activeChat?.id === item.id;
                const isOwnLast = item.lastMessage?.senderId === user?.id;
                const isTyping =
                  (typingByThread[`${item.kind}:${item.id}`] || []).length > 0;

                return (
                  <button
                    key={`${item.kind}:${item.id}`}
                    type="button"
                    onClick={() => {
                      setShowInfoPanel(false);
                      setActiveChat({ kind: item.kind, id: item.id });
                    }}
                    className={`w-full min-h-[68px] px-3.5 py-3 flex items-center gap-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50/90 dark:bg-[#13241a]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#131D30]'
                    }`}
                  >
                    <Avatar
                      name={item.title}
                      avatarWebp={item.avatarWebp}
                      online={item.isGroup ? undefined : item.online}
                      isGroup={item.isGroup}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <span
                          className={`text-[11px] tabular-nums shrink-0 ${
                            item.unreadCount > 0
                              ? 'text-blue-700 dark:text-blue-400 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {formatChatListTime(item.updatedAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          {!isTyping && isOwnLast && item.lastMessage && !item.lastMessage.deletedForEveryone && (
                            item.lastMessage.status === 'read' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )
                          )}
                          <p
                            className={`text-xs truncate ${
                              isTyping
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </div>
                        {item.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-[11px] font-semibold text-white tabular-nums inline-flex items-center justify-center shrink-0">
                            {item.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Active Chat Pane (Full-screen Visual-Viewport-aware overlay on mobile < 768px) */}
        <section
          aria-label="Active thread"
          style={
            hasOpenThread && mobileViewport?.keyboardOpen
              ? {
                  top: `${mobileViewport.offsetTop}px`,
                  height: `${mobileViewport.height}px`,
                  maxHeight: `${mobileViewport.height}px`,
                }
              : undefined
          }
          className={`${
            hasOpenThread
              ? 'fixed inset-x-0 top-0 bottom-0 z-40 md:static md:inset-auto flex md:h-full'
              : 'hidden md:flex'
          } relative flex-1 min-w-0 min-h-0 flex-col overflow-hidden overscroll-none chat-wallpaper-bg`}
        >
          {!hasOpenThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#0d1424] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-blue-700 dark:text-blue-400 shadow-xs">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="mt-4 font-display font-semibold text-lg text-slate-900 dark:text-slate-100">
                Select a conversation
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
                Choose a contact or group on the left to send private messages, photos, and files.
              </p>
              <div className="mt-5 flex flex-wrap gap-3 justify-center">
                {contacts.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('/contacts')}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
                    >
                      Add Contact
                    </button>
                    <button
                      type="button"
                      onClick={handleStartSamplePeer}
                      disabled={creatingPeer}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-white dark:bg-[#141d33] hover:bg-slate-100 dark:hover:bg-[#17261d] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium"
                    >
                      {creatingPeer ? 'Starting…' : 'Start Sample Chat'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNewGroupModal(true)}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2"
                  >
                    <Users className="w-4 h-4" />
                    <span>New Group Chat</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Active Conversation Header */}
              <header className="min-h-14 sm:h-16 pt-[env(safe-area-inset-top)] px-2 sm:px-4 border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#070d09] flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 w-full max-w-full overflow-hidden">
                <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1 py-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      emitTyping(false);
                      setShowInfoPanel(false);
                      setActiveChat(null);
                    }}
                    aria-label="Back to conversations"
                    className="md:hidden h-10 w-10 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  {activeGroup ? (
                    <Avatar
                      name={activeGroup.name}
                      avatarWebp={activeGroup.avatarWebp}
                      isGroup
                      size="sm"
                    />
                  ) : (
                    activeContact && (
                      <Avatar
                        name={activeContact.fullName}
                        avatarWebp={activeContact.avatarWebp}
                        online={activeContact.online}
                        size="sm"
                      />
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => setShowInfoPanel((v) => !v)}
                    className="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md px-1 py-0.5"
                  >
                    <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {activeGroup
                        ? activeGroup.name
                        : activeContact?.fullName || 'Conversation'}
                    </h2>
                    <p className="text-xs truncate">
                      {activeTypers.length > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {activeGroup
                            ? `${activeTypers.map((t) => t.userName.split(' ')[0]).join(', ')} typing…`
                            : 'typing…'}
                        </span>
                      ) : activeGroup ? (
                        <span className="text-slate-500 dark:text-slate-400">
                          {activeGroup.members.length} members ·{' '}
                          {activeGroup.members.filter((m) => m.online).length} online
                        </span>
                      ) : (
                        <span
                          className={
                            activeContact?.online
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {formatLastSeen(activeContact?.lastSeenAt, activeContact?.online)}
                        </span>
                      )}
                    </p>
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {activeContact && !activeContact.isInteractiveStudyPeer && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          startCall({
                            peerId: activeContact.peerUserId,
                            peerName: activeContact.fullName,
                            peerAvatarWebp: activeContact.avatarWebp,
                            mediaMode: 'audio',
                          })
                        }
                        aria-label="Start audio call"
                        title="Audio Call"
                        className="h-10 w-10 rounded-lg border bg-white dark:bg-[#0d1424] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          startCall({
                            peerId: activeContact.peerUserId,
                            peerName: activeContact.fullName,
                            peerAvatarWebp: activeContact.avatarWebp,
                            mediaMode: 'video',
                          })
                        }
                        aria-label="Start video call"
                        title="Video Call"
                        className="h-10 w-10 rounded-lg border bg-white dark:bg-[#0d1424] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center transition-colors"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreadSearch((v) => !v);
                      setThreadSearchQuery('');
                    }}
                    aria-label="Search messages in thread"
                    className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-colors ${
                      showThreadSearch
                        ? 'bg-blue-50 dark:bg-[#13241a] border-blue-200 dark:border-slate-700 text-blue-700 dark:text-white'
                        : 'bg-white dark:bg-[#0d1424] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInfoPanel((v) => !v)}
                    aria-label="Toggle details panel"
                    className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-colors ${
                      showInfoPanel
                        ? 'bg-blue-50 dark:bg-[#13241a] border-blue-200 dark:border-slate-700 text-blue-700 dark:text-white'
                        : 'bg-white dark:bg-[#0d1424] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* In-Thread Search Bar */}
              {showThreadSearch && (
                <div className="px-3 sm:px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#070d09] flex items-center gap-2 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="search"
                    value={threadSearchQuery}
                    onChange={(e) => setThreadSearchQuery(e.target.value)}
                    placeholder="Search loaded messages…"
                    autoFocus
                    className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  {threadSearchQuery && (
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">
                      {visibleMessages.length} match{visibleMessages.length === 1 ? '' : 'es'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreadSearch(false);
                      setThreadSearchQuery('');
                    }}
                    aria-label="Close message search"
                    className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Scrollable Message Area (ONLY scrollable area inside chat pane) */}
              <div
                ref={messagesScrollRef}
                onScroll={handleMessagesScroll}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 py-4 space-y-2.5"
              >
                {hasMoreMessages && !threadLoading && (
                  <div className="flex justify-center pb-2">
                    <button
                      type="button"
                      onClick={handleLoadOlder}
                      disabled={loadingOlder}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-xs inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1A2742]"
                    >
                      {loadingOlder ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" />
                      )}
                      <span>{loadingOlder ? 'Loading…' : 'Load older messages'}</span>
                    </button>
                  </div>
                )}

                {threadLoading ? (
                  <MessageListSkeleton />
                ) : visibleMessages.length === 0 ? (
                  <div className="py-10 px-3 text-center space-y-2.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 shadow-xs">
                      <Lock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span>
                        {threadSearchQuery
                          ? 'No messages match your search.'
                          : 'Messages here are private and end-to-end encrypted.'}
                      </span>
                    </div>
                    {!threadSearchQuery && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No messages yet. Type below to send the first message.
                      </p>
                    )}
                  </div>
                ) : (
                  visibleMessages.map((msg, idx) => {
                    const isSelf = msg.senderId === user?.id;
                    const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
                    const curDateLabel = formatDateDivider(msg.createdAt);
                    const prevDateLabel = prevMsg ? formatDateDivider(prevMsg.createdAt) : null;
                    const showDateDivider = curDateLabel !== prevDateLabel;
                    const quotedMsg = msg.replyToId ? messageMap.get(msg.replyToId) : null;
                    const isHighlighted = highlightedMsgId === msg.id;

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateDivider && (
                          <div className="flex justify-center py-2">
                            <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#0f1a13] border border-slate-200/80 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 shadow-xs">
                              {curDateLabel}
                            </span>
                          </div>
                        )}

                        <div
                          ref={(el) => {
                            messageRefs.current[msg.id] = el;
                          }}
                          className={`group flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`relative max-w-[88%] sm:max-w-[74%] lg:max-w-[64%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed transition-all ${
                              isSelf
                                ? 'rounded-tr-sm bg-blue-600 dark:bg-[#1D4ED8] text-white shadow-xs'
                                : 'rounded-tl-sm bg-white dark:bg-[#0f1a13] border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            } ${isHighlighted ? 'ring-2 ring-amber-400' : ''}`}
                          >
                            {/* Group sender name */}
                            {activeGroup && !isSelf && (
                              <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 mb-1">
                                {getSenderLabel(msg.senderId)}
                              </p>
                            )}

                            {/* Quoted Reply Preview */}
                            {msg.replyToId && !msg.deletedForEveryone && (
                              <button
                                type="button"
                                onClick={() => scrollToMessage(msg.replyToId!)}
                                className={`w-full mb-2 px-2.5 py-1.5 rounded-lg text-left text-xs border-l-2 transition-colors ${
                                  isSelf
                                    ? 'bg-blue-700/60 border-blue-200 text-blue-50 hover:bg-blue-700/80'
                                    : 'bg-slate-100 dark:bg-[#0D1424] border-blue-500 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
                                }`}
                              >
                                <p className="font-semibold text-[11px] truncate">
                                  {quotedMsg ? getSenderLabel(quotedMsg.senderId) : 'Original message'}
                                </p>
                                <p className="truncate opacity-85">
                                  {quotedMsg
                                    ? quotedMsg.deletedForEveryone
                                      ? 'Message was deleted'
                                      : quotedMsg.plaintext ||
                                        quotedMsg.attachmentMeta?.name ||
                                        'Media attachment'
                                    : 'Scroll to older messages to view'}
                                </p>
                              </button>
                            )}

                            {msg.deletedForEveryone ? (
                              <p
                                className={`flex items-center gap-1.5 text-xs italic ${
                                  isSelf ? 'text-blue-100/90' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5 shrink-0" />
                                <span>This message was deleted</span>
                              </p>
                            ) : msg.decryptionError ? (
                              <p className="text-xs text-amber-600 dark:text-amber-300 italic">
                                {msg.decryptionError}
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {/* Encrypted WebP Image Preview */}
                                {msg.mediaDataUrl && msg.attachmentMeta?.isImage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        url: msg.mediaDataUrl!,
                                        name: msg.attachmentMeta?.name || 'image.webp',
                                      })
                                    }
                                    className="block rounded-lg overflow-hidden border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-blue-400"
                                  >
                                    <img
                                      src={msg.mediaDataUrl}
                                      alt={msg.attachmentMeta?.name || 'Shared photo'}
                                      loading="lazy"
                                      decoding="async"
                                      className="max-h-64 w-auto max-w-full object-cover rounded-lg"
                                    />
                                  </button>
                                )}

                                {/* Encrypted Non-Image File Attachment */}
                                {msg.attachmentMeta && !msg.attachmentMeta.isImage && (
                                  <div
                                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-lg text-xs ${
                                      isSelf
                                        ? 'bg-blue-700/70 text-blue-50'
                                        : 'bg-slate-50 dark:bg-[#0D1424] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText className="w-4 h-4 shrink-0" />
                                      <div className="min-w-0">
                                        <p className="font-medium truncate">
                                          {msg.attachmentMeta.name}
                                        </p>
                                        <p className="opacity-75 tabular-nums">
                                          {formatBytes(msg.attachmentMeta.size)}
                                        </p>
                                      </div>
                                    </div>
                                    {msg.mediaDataUrl && (
                                      <LiveDownloadButton
                                        size="sm"
                                        variant={isSelf ? 'bubble-own' : 'bubble-peer'}
                                        label="Save"
                                        filename={msg.attachmentMeta.name}
                                        getBlob={() => fetch(msg.mediaDataUrl!).then((r) => r.blob())}
                                      />
                                    )}
                                  </div>
                                )}

                                {msg.plaintext && (
                                  <p className="whitespace-pre-wrap break-words">{msg.plaintext}</p>
                                )}
                              </div>
                            )}

                            {/* Timestamp + Read Receipt */}
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                                isSelf ? 'text-blue-100/85' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <span>{formatClock(msg.createdAt)}</span>
                              {isSelf &&
                                !msg.deletedForEveryone &&
                                (msg.status === 'read' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-sky-200" aria-label="Read" />
                                ) : msg.status === 'delivered' ? (
                                  <CheckCheck
                                    className="w-3.5 h-3.5 text-blue-200/75"
                                    aria-label="Delivered"
                                  />
                                ) : (
                                  <Check className="w-3.5 h-3.5 text-blue-200/75" aria-label="Sent" />
                                ))}
                            </div>
                          </div>

                          {/* Reaction Pills */}
                          {!msg.deletedForEveryone && user && (
                            <ReactionPills
                              reactions={msg.reactions}
                              currentUserId={user.id}
                              isOwn={isSelf}
                              onToggle={(emoji) => handleToggleReaction(msg.id, emoji)}
                            />
                          )}

                          {/* Quick Message Actions & Reaction Dock */}
                          <div
                            className={`mt-1 flex flex-wrap items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity ${
                              isSelf ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {!msg.deletedForEveryone && (
                              <>
                                <ReactionDockBar
                                  activeEmojis={Object.entries(msg.reactions || {})
                                    .filter(([, uids]) => user && uids.includes(user.id))
                                    .map(([emoji]) => emoji)}
                                  onSelect={(emoji) => handleToggleReaction(msg.id, emoji)}
                                />
                                <button
                                  type="button"
                                  onClick={() => setInspectingMsg(msg)}
                                  aria-label="Inspect message details"
                                  title="Inspect message"
                                  className="h-8 px-2 rounded-md bg-white/90 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo(msg);
                                    composerRef.current?.focus();
                                  }}
                                  aria-label="Reply to message"
                                  title="Reply"
                                  className="h-8 px-2 rounded-md bg-white/90 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                                >
                                  <Reply className="w-3 h-3" />
                                  <span className="hidden sm:inline">Reply</span>
                                </button>
                                {msg.plaintext && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(msg.plaintext);
                                      pushToast({ variant: 'info', title: 'Message copied' });
                                    }}
                                    aria-label="Copy message"
                                    title="Copy"
                                    className="h-8 px-2 rounded-md bg-white/90 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(msg)}
                              aria-label="Delete message"
                              title="Delete"
                              className="h-8 px-2 rounded-md bg-white/90 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}

                {/* Live Typing Indicator Bubble */}
                {activeTypers.length > 0 && (
                  <div className="flex items-start">
                    <div className="px-3.5 py-2 rounded-2xl rounded-tl-sm bg-white dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 shadow-xs inline-flex items-center gap-2">
                      <span className="inline-flex gap-1" aria-hidden="true">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce"
                          style={{ animationDelay: '0.15s' }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce"
                          style={{ animationDelay: '0.3s' }}
                        />
                      </span>
                      <span>
                        {activeTypers.map((t) => t.userName.split(' ')[0]).join(', ')} typing…
                      </span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Floating Jump to Latest Pill when user scrolled up */}
              {showJumpLatest && (
                <div className="pointer-events-none absolute right-4 bottom-20 z-30 flex justify-end">
                  <button
                    type="button"
                    onClick={jumpToLatest}
                    className="pointer-events-auto inline-flex min-h-[38px] items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-sm transition-transform hover:scale-105 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
                  >
                    <ChevronDown className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    <span>Jump to latest</span>
                    {newMessagesWhileUp > 0 && (
                      <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {newMessagesWhileUp}
                      </span>
                    )}
                  </button>
                </div>
              )}

              {/* Message Composer Bar (Always visible, including on empty threads & above mobile keyboard) */}
              <form
                onSubmit={handleSend}
                className={`relative px-2 sm:px-4 pt-2 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#070d09] space-y-2 shrink-0 w-full max-w-full ${
                  mobileViewport?.keyboardOpen
                    ? 'pb-2'
                    : 'pb-[max(0.625rem,env(safe-area-inset-bottom))]'
                }`}
              >
                {showEmojiPicker && (
                  <div className="absolute bottom-full left-2.5 sm:left-4 mb-2 z-30">
                    <EmojiPicker
                      onSelect={handleInsertEmoji}
                      onClose={() => setShowEmojiPicker(false)}
                    />
                  </div>
                )}

                {/* Quoted Reply Banner */}
                {replyingTo && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0f1a13] border-l-2 border-blue-600 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-blue-700 dark:text-blue-400 truncate">
                        Replying to {getSenderLabel(replyingTo.senderId)}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 truncate">
                        {replyingTo.plaintext ||
                          replyingTo.attachmentMeta?.name ||
                          'Media attachment'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      aria-label="Cancel reply"
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Pending Attachment Preview */}
                {attachment && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0f1a13] border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-slate-200">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {attachment.meta.isImage ? (
                        <img
                          src={attachment.mediaDataUrl}
                          alt={attachment.meta.name}
                          className="w-10 h-10 rounded object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium">{attachment.meta.name}</p>
                        <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(attachment.meta.size)}
                          {attachment.meta.isImage ? ' · WebP optimized' : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      aria-label="Remove attachment"
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-1.5 sm:gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileSelect}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                    aria-label="Toggle emoji picker"
                    className={`h-11 w-11 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      showEmojiPicker
                        ? 'bg-blue-50 dark:bg-[#13241a] border-blue-200 dark:border-slate-700 text-blue-700 dark:text-blue-400'
                        : 'bg-slate-100 dark:bg-[#0d1424] hover:bg-slate-200 dark:hover:bg-[#141d33] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Smile className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach image or file"
                    className="h-11 w-11 rounded-lg bg-slate-100 dark:bg-[#0d1424] hover:bg-slate-200 dark:hover:bg-[#141d33] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={draft}
                    onFocus={() => {
                      if (window.innerWidth < 768) {
                        setTimeout(() => {
                          const el = messagesScrollRef.current;
                          if (el && isNearBottomRef.current) {
                            el.scrollTop = el.scrollHeight;
                          }
                        }, 280);
                      }
                    }}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
                      emitTyping(e.target.value.trim().length > 0);
                    }}
                    onBlur={() => emitTyping(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={`Message ${activeGroup ? activeGroup.name : activeContact?.fullName || 'conversation'}…`}
                    enterKeyHint="send"
                    className="flex-1 min-w-0 min-h-[44px] max-h-32 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none leading-snug"
                  />

                  <button
                    type="submit"
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={sending || (!draft.trim() && !attachment)}
                    aria-label="Send message"
                    className="h-11 min-w-[44px] px-3 sm:px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Contact / Group Info Drawer */}
        {hasOpenThread && showInfoPanel && (
          <aside
            aria-label="Conversation details"
            className="fixed inset-y-0 right-0 z-50 lg:static lg:z-auto w-80 max-w-[90vw] shrink-0 flex flex-col border-l border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0d1424] p-5 space-y-5 overflow-y-auto shadow-2xl lg:shadow-none"
          >
            <div className="flex items-center justify-between lg:hidden">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {activeGroup ? 'Group Info' : 'Contact Info'}
              </span>
              <button
                type="button"
                onClick={() => setShowInfoPanel(false)}
                aria-label="Close details panel"
                className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeGroup ? (
              <>
                <div className="flex flex-col items-center text-center pb-5 border-b border-slate-200 dark:border-slate-800/80">
                  <Avatar
                    name={activeGroup.name}
                    avatarWebp={activeGroup.avatarWebp}
                    isGroup
                    size="lg"
                  />
                  <h3 className="mt-3 font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                    {activeGroup.name}
                  </h3>
                  {activeGroup.description && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {activeGroup.description}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {activeGroup.members.length} members
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Members
                  </p>
                  <div className="space-y-2">
                    {activeGroup.members.map((m) => (
                      <div key={m.id} className="flex items-center gap-2.5">
                        <Avatar
                          name={m.fullName}
                          avatarWebp={m.avatarWebp}
                          online={m.online}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {m.fullName} {m.id === user?.id ? '(You)' : ''}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            @{m.username} · {m.online ? 'Online' : formatLastSeen(m.lastSeenAt, false)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {nonGroupContacts.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <label
                      htmlFor="add-member-select"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Add contact to group
                    </label>
                    <div className="flex gap-2">
                      <select
                        id="add-member-select"
                        value={addingMemberId}
                        onChange={(e) => setAddingMemberId(e.target.value)}
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">Choose contact…</option>
                        {nonGroupContacts.map((c) => (
                          <option key={c.peerUserId} value={c.peerUserId}>
                            {c.fullName} (@{c.username})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!addingMemberId || addingMemberBusy}
                        onClick={async () => {
                          const target = nonGroupContacts.find(
                            (c) => c.peerUserId === addingMemberId
                          );
                          if (!target) return;
                          setAddingMemberBusy(true);
                          try {
                            await addGroupMember(activeGroup.id, target);
                            setAddingMemberId('');
                          } finally {
                            setAddingMemberBusy(false);
                          }
                        }}
                        className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <SplitConfirmButton
                    fullWidth
                    size="sm"
                    label="Leave Group"
                    confirmLabel="Leave Now"
                    icon={<LeaveIcon className="w-3.5 h-3.5" />}
                    onConfirm={async () => {
                      await leaveGroup(activeGroup.id);
                      setShowInfoPanel(false);
                    }}
                  />
                </div>
              </>
            ) : (
              activeContact && (
                <>
                  <div className="flex flex-col items-center text-center pb-5 border-b border-slate-200 dark:border-slate-800/80">
                    <Avatar
                      name={activeContact.fullName}
                      avatarWebp={activeContact.avatarWebp}
                      online={activeContact.online}
                      size="lg"
                    />
                    <h3 className="mt-3 font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                      {activeContact.fullName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      @{activeContact.username}
                    </p>
                    <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {formatLastSeen(activeContact.lastSeenAt, activeContact.online)}
                    </p>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Group / Department</p>
                      <p className="mt-0.5 text-slate-900 dark:text-slate-200 font-medium">
                        {activeContact.department || 'General'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Email</p>
                      <p className="mt-0.5 text-slate-900 dark:text-slate-200 truncate">
                        {activeContact.email}
                      </p>
                    </div>
                    {safetyBlocks && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070b16] border border-slate-200 dark:border-slate-800 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Safety Verification Code</span>
                        </div>
                        <p className="font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 tabular-nums">
                          {safetyBlocks.join(' ')}
                        </p>
                      </div>
                    )}
                  </div>

                  {!activeContact.isInteractiveStudyPeer && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setReportModalOpen(true)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 inline-flex items-center justify-center gap-2"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report Account</span>
                      </button>
                    </div>
                  )}
                </>
              )
            )}
          </aside>
        )}
      </div>

      {/* New Group Modal */}
      <NewGroupModal
        open={showNewGroupModal}
        onClose={() => setShowNewGroupModal(false)}
        onCreated={(groupId) => setActiveChat({ kind: 'group', id: groupId })}
      />

      {/* Delete Message Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete message?"
        description="Choose whether to remove this message only for yourself or delete it for everyone in this chat."
      >
        <div className="flex flex-col sm:flex-row justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deletingMsg}
            onClick={() => handleDeleteMessage('me')}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-100 dark:bg-[#141d33] hover:bg-slate-200 dark:hover:bg-[#17261d] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            Delete for me
          </button>
          {deleteTarget?.senderId === user?.id && !deleteTarget?.deletedForEveryone && (
            <SplitConfirmButton
              size="sm"
              label="Delete for everyone"
              confirmLabel="Delete for All"
              disabled={deletingMsg}
              onConfirm={() => handleDeleteMessage('everyone')}
            />
          )}
        </div>
      </Modal>

      {/* Focused Message Inspector (Comment Optic) */}
      <CommentOpticModal
        message={inspectingMsg}
        senderName={inspectingMsg ? getSenderLabel(inspectingMsg.senderId) : ''}
        replyTarget={
          inspectingMsg?.replyToId ? messageMap.get(inspectingMsg.replyToId) || null : null
        }
        currentUserId={user?.id || ''}
        onClose={() => setInspectingMsg(null)}
        onReply={(m) => {
          setReplyingTo(m);
          composerRef.current?.focus();
        }}
        onToggleReaction={handleToggleReaction}
      />

      {/* Image Lightbox Modal */}
      <Modal
        open={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        title={lightboxImage?.name || 'Shared Photo'}
        maxWidth="max-w-2xl"
      >
        {lightboxImage && (
          <div className="space-y-4">
            <div className="rounded-lg overflow-hidden bg-slate-100 dark:bg-[#070b16] flex items-center justify-center max-h-[65dvh]">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[65dvh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex justify-end gap-2">
              <LiveDownloadButton
                label="Download Image"
                filename={lightboxImage.name}
                getBlob={() => fetch(lightboxImage.url).then((r) => r.blob())}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Report Contact Modal */}
      {activeContact && (
        <Modal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          title={`Report @${activeContact.username}`}
          description="Submit an account safety report for administrator review. Private messages are never shared."
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setReportBusy(true);
              try {
                await submitUserReport(activeContact.peerUserId, reportCategory, reportReason);
                setReportReason('');
                setReportModalOpen(false);
              } catch (err) {
                pushToast({
                  variant: 'error',
                  title: 'Unable to submit report',
                  description: err instanceof Error ? err.message : undefined,
                });
              } finally {
                setReportBusy(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="chat-report-cat"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Category
              </label>
              <select
                id="chat-report-cat"
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="suspicious_activity">Suspicious Activity</option>
                <option value="spam">Unsolicited Spam</option>
                <option value="harassment">Harassment or Abuse</option>
                <option value="impersonation">Impersonation</option>
                <option value="other">Other Account Issue</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="chat-report-reason"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Summary (10–500 characters)
              </label>
              <textarea
                id="chat-report-reason"
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe the account concern…"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white dark:bg-[#070b16] border border-slate-300 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reportBusy}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium"
              >
                Submit Report
              </button>
            </div>
          </form>
        </Modal>
      )}
    </AppShell>
  );
};
