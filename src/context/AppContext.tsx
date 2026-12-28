import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  AdminMfaChallengeInfo,
  AppRoute,
  CallSignalEvent,
  ContactRecord,
  ConversationSummary,
  EncryptedMessageEnvelope,
  GroupChatRecord,
  OtpChallengeInfo,
  ReportCategory,
  SessionInfo,
  ThemeMode,
  UserAccountSettings,
  UserProfile,
  WebAuthnCredentialSummary,
  WrappedGroupKeyEnvelope,
} from '../types';
import {
  generateGroupRoomKey,
  generateIdentityKeys,
  LocalIdentityKeys,
  unwrapGroupKeyFromEnvelope,
  wrapGroupKeyForPeer,
} from '../lib/crypto';
import { clearLocalKeys, loadLocalKeys, saveLocalKeys } from '../lib/keyStore';
import {
  assertPasskeyCredential,
  classifyWebAuthnError,
  createPasskeyCredential,
  WebAuthnAuthServerOptions,
  WebAuthnRegistrationServerOptions,
} from '../lib/webauthn';

export interface RegisterResult {
  email: string;
  message: string;
  passkeyEnrollmentToken?: string;
  emailVerificationRequired?: boolean;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

export interface NavigateOptions {
  peerId?: string;
  groupId?: string;
  replace?: boolean;
  preserveLoginNotice?: boolean;
}

export type ActiveChatTarget =
  | { kind: 'dm'; id: string }
  | { kind: 'group'; id: string }
  | null;

export type ChatRealtimeEvent =
  | {
      type: 'message:new';
      scope: 'dm' | 'group';
      peerId?: string;
      groupId?: string;
      message: EncryptedMessageEnvelope;
    }
  | {
      type: 'message:deleted';
      scope: 'dm' | 'group';
      peerId?: string;
      groupId?: string;
      messageId: string;
      deletedForEveryone?: boolean;
    }
  | {
      type: 'messages:read';
      scope: 'dm' | 'group';
      peerId?: string;
      groupId?: string;
      readerId?: string;
      messageIds?: string[];
    }
  | {
      type: 'message:reaction';
      scope: 'dm' | 'group';
      peerId?: string;
      groupId?: string;
      messageId: string;
      reactions: Record<string, string[]>;
    };

interface AppContextValue {
  route: AppRoute;
  navigate: (to: AppRoute, options?: NavigateOptions) => void;
  selectedPeerId: string | null;
  setSelectedPeerId: (id: string | null) => void;
  activeChat: ActiveChatTarget;
  setActiveChat: (target: ActiveChatTarget) => void;
  user: UserProfile | null;
  authInitializing: boolean;
  authLoading: boolean;
  loginNotice: string | null;
  clearLoginNotice: () => void;
  theme: ThemeMode;
  setTheme: (nextTheme: ThemeMode) => Promise<void>;
  localKeys: LocalIdentityKeys | null;
  contacts: ContactRecord[];
  conversations: ConversationSummary[];
  groups: GroupChatRecord[];
  sessions: SessionInfo[];
  webauthnCredentials: WebAuthnCredentialSummary[];
  typingByThread: Record<string, Array<{ userId: string; userName: string }>>;
  wsConnected: boolean;
  dataLoading: boolean;
  networkError: string | null;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<OtpChallengeInfo>;
  verifyLoginOtp: (challengeId: string, code: string) => Promise<void>;
  resendLoginOtp: (challengeId: string) => Promise<OtpChallengeInfo>;
  adminLogin: (identifier: string, password: string) => Promise<AdminMfaChallengeInfo>;
  verifyAdminMfa: (challengeId: string, code: string) => Promise<void>;
  resendAdminMfa: (challengeId: string) => Promise<AdminMfaChallengeInfo>;
  loginWithGoogle: () => Promise<void>;
  loginWithPasskey: (identifier?: string) => Promise<void>;
  registerPasskey: (deviceLabel?: string) => Promise<WebAuthnCredentialSummary>;
  enrollPasskeyWithToken: (
    enrollmentToken: string,
    deviceLabel?: string
  ) => Promise<WebAuthnCredentialSummary>;
  renamePasskey: (credentialRecordId: string, deviceLabel: string) => Promise<WebAuthnCredentialSummary>;
  removePasskey: (credentialRecordId: string) => Promise<void>;
  refreshPasskeys: () => Promise<void>;
  verifyBiometricUnlock: () => Promise<void>;
  register: (
    fullName: string,
    username: string,
    email: string,
    password: string
  ) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  updateProfile: (data: {
    fullName: string;
    bio: string;
    department: string;
    avatarWebp?: string | null;
  }) => Promise<void>;
  updateAccountSettings: (data: Partial<UserAccountSettings>) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string, revokeOthers: boolean) => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  deleteAccount: (password: string, confirmText?: string) => Promise<void>;
  addContactByQuery: (query: string) => Promise<ContactRecord>;
  createStudyPeer: (fullName: string, department: string) => Promise<ContactRecord>;
  removeContact: (contactId: string) => Promise<void>;
  createGroup: (input: {
    name: string;
    description: string;
    memberContacts: ContactRecord[];
  }) => Promise<GroupChatRecord>;
  addGroupMember: (groupId: string, contact: ContactRecord) => Promise<GroupChatRecord>;
  leaveGroup: (groupId: string) => Promise<void>;
  toggleReaction: (
    target: { kind: 'dm' | 'group'; id: string },
    messageId: string,
    emoji: string
  ) => Promise<Record<string, string[]>>;
  sendTyping: (target: { kind: 'dm' | 'group'; id: string }, isTyping: boolean) => void;
  sendCallSignal: (
    peerId: string,
    payload: Omit<CallSignalEvent, 'fromUserId' | 'fromUserName' | 'fromAvatarWebp'>
  ) => void;
  outgoingCall: {
    peerId: string;
    peerName: string;
    peerAvatarWebp?: string | null;
    mediaMode: 'audio' | 'video';
  } | null;
  startCall: (req: {
    peerId: string;
    peerName: string;
    peerAvatarWebp?: string | null;
    mediaMode: 'audio' | 'video';
  }) => void;
  clearOutgoingCall: () => void;
  subscribeChatEvents: (listener: (event: ChatRealtimeEvent) => void) => () => void;
  subscribeCallEvents: (listener: (event: CallSignalEvent) => void) => () => void;
  claimAcademicRole: (passcode: string) => Promise<void>;
  claimAdminRole: (passcode: string) => Promise<void>;
  submitUserReport: (reportedUserId: string, category: ReportCategory, reason: string) => Promise<void>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit) => Promise<T>;
}

const AppContext = createContext<AppContextValue | null>(null);

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/login',
  '/register',
  '/dashboard',
  '/chat',
  '/contacts',
  '/profile',
  '/settings/security',
  '/settings/account',
  '/lab',
  '/lab/caesar',
  '/lab/playfair',
  '/lab/vigenere',
  '/academic-access',
  '/admin-access',
  '/admin/login',
  '/admin',
  '/admin/users',
  '/admin/sessions',
  '/admin/logins',
  '/admin/security',
  '/admin/reports',
  '/admin/config',
  '/admin/profile',
  '/states',
];

export const PUBLIC_ROUTES: AppRoute[] = ['/', '/login', '/register', '/admin/login', '/states'];

const THEME_HINT_KEY = 'cc_theme_hint';

function writeThemeHint(mode: ThemeMode | null) {
  try {
    if (mode === 'dark') {
      window.sessionStorage.setItem(THEME_HINT_KEY, 'dark');
    } else {
      window.sessionStorage.removeItem(THEME_HINT_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

function parseRoute(pathname: string): AppRoute {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (VALID_ROUTES.includes(normalized as AppRoute)) {
    return normalized as AppRoute;
  }
  return '/states';
}

function routeToUrl(to: AppRoute): string {
  return to === '/login' ? '/login/' : to;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [activeChat, setActiveChatState] = useState<ActiveChatTarget>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authInitializing, setAuthInitializing] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [localKeys, setLocalKeys] = useState<LocalIdentityKeys | null>(null);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [groups, setGroups] = useState<GroupChatRecord[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [webauthnCredentials, setWebauthnCredentials] = useState<WebAuthnCredentialSummary[]>([]);
  const [typingByThread, setTypingByThread] = useState<
    Record<string, Array<{ userId: string; userName: string }>>
  >({});
  const [wsConnected, setWsConnected] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [outgoingCall, setOutgoingCall] = useState<{
    peerId: string;
    peerName: string;
    peerAvatarWebp?: string | null;
    mediaMode: 'audio' | 'video';
  } | null>(null);

  const csrfTokenRef = useRef<string | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const activeChatRef = useRef<ActiveChatTarget>(null);
  activeChatRef.current = activeChat;
  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;
  const localKeysRef = useRef<LocalIdentityKeys | null>(null);
  localKeysRef.current = localKeys;

  const wsRef = useRef<WebSocket | null>(null);
  const chatListenersRef = useRef<Set<(event: ChatRealtimeEvent) => void>>(new Set());
  const callListenersRef = useRef<Set<(event: CallSignalEvent) => void>>(new Set());
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const selectedPeerId = activeChat?.kind === 'dm' ? activeChat.id : null;

  const setActiveChat = useCallback((target: ActiveChatTarget) => {
    setActiveChatState(target);
  }, []);

  const setSelectedPeerId = useCallback((id: string | null) => {
    setActiveChatState(id ? { kind: 'dm', id } : null);
  }, []);

  const isPublicOrUnauthed =
    !user ||
    PUBLIC_ROUTES.includes(route) ||
    ((route === '/academic-access' || route === '/admin-access') && !user);
  const effectiveTheme: ThemeMode = isPublicOrUnauthed ? 'light' : user.theme;

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', effectiveTheme === 'dark');
  }, [effectiveTheme]);

  const clearLoginNotice = useCallback(() => {
    setLoginNotice(null);
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((to: AppRoute, options?: NavigateOptions) => {
    if (options?.groupId !== undefined) {
      setActiveChatState(options.groupId ? { kind: 'group', id: options.groupId } : null);
    } else if (options?.peerId !== undefined) {
      setActiveChatState(options.peerId ? { kind: 'dm', id: options.peerId } : null);
    }
    if (to !== '/login' && !options?.preserveLoginNotice) {
      setLoginNotice(null);
    }
    setRoute(to);
    const targetUrl = routeToUrl(to);
    if (window.location.pathname !== targetUrl) {
      if (options?.replace) {
        window.history.replaceState({}, '', targetUrl);
      } else {
        window.history.pushState({}, '', targetUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearClientAuthState = useCallback(() => {
    csrfTokenRef.current = null;
    userRef.current = null;
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }
    setWsConnected(false);
    writeThemeHint(null);
    document.documentElement.classList.remove('dark');
    setUser(null);
    setLocalKeys(null);
    setContacts([]);
    setConversations([]);
    setGroups([]);
    setSessions([]);
    setWebauthnCredentials([]);
    setTypingByThread({});
    setActiveChatState(null);
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, init: RequestInit = {}): Promise<T> => {
      const method = (init.method || 'GET').toUpperCase();
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && csrfTokenRef.current) {
        headers.set('X-CSRF-Token', csrfTokenRef.current);
      }
      const response = await fetch(url, {
        ...init,
        headers,
        credentials: 'same-origin',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg =
          typeof data?.error === 'string' ? data.error : `Request failed (${response.status})`;
        if (response.status === 401 && userRef.current) {
          clearClientAuthState();
        }
        throw new Error(msg);
      }
      return data as T;
    },
    [clearClientAuthState]
  );

  const ensureLocalKeysForUser = useCallback(
    async (profile: UserProfile): Promise<LocalIdentityKeys> => {
      let keys = await loadLocalKeys(profile.id);
      const serverNeedsKeys =
        !keys ||
        !profile.publicKeys.ecdhPublicJwk ||
        keys.fingerprint !== profile.publicKeys.fingerprint;

      if (!keys) {
        keys = await generateIdentityKeys();
        await saveLocalKeys(profile.id, keys);
      }

      if (serverNeedsKeys) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (csrfTokenRef.current) {
          headers['X-CSRF-Token'] = csrfTokenRef.current;
        }
        const res = await fetch('/api/keys', {
          method: 'PUT',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            ecdhPublicJwk: keys.ecdhPublicJwk,
            ecdsaPublicJwk: keys.ecdsaPublicJwk,
          }),
        });
        if (res.ok) {
          const updated = (await res.json()) as { user: UserProfile };
          setUser(updated.user);
        }
      }

      setLocalKeys(keys);
      return keys;
    },
    []
  );

  const refreshWorkspace = useCallback(async () => {
    if (!userRef.current) return;
    setDataLoading(true);
    setNetworkError(null);
    try {
      const [contactsRes, convsRes, groupsRes, sessionsRes, passkeysRes] = await Promise.all([
        apiFetch<{ contacts: ContactRecord[] }>('/api/contacts?limit=100'),
        apiFetch<{ conversations: ConversationSummary[] }>('/api/conversations?limit=100'),
        apiFetch<{ groups: GroupChatRecord[] }>('/api/groups?limit=100'),
        apiFetch<{ sessions: SessionInfo[] }>('/api/sessions'),
        apiFetch<{ credentials: WebAuthnCredentialSummary[] }>('/api/auth/webauthn/credentials').catch(
          () => ({ credentials: [] })
        ),
      ]);
      setContacts(contactsRes.contacts);
      setConversations(convsRes.conversations);
      setGroups(groupsRes.groups);
      setSessions(sessionsRes.sessions);
      setWebauthnCredentials(passkeysRes.credentials);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setDataLoading(false);
    }
  }, [apiFetch]);

  const restoreSessionFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        clearClientAuthState();
        return;
      }
      const data = (await res.json()) as { user: UserProfile; csrfToken?: string };
      if (data.csrfToken) {
        csrfTokenRef.current = data.csrfToken;
      }
      userRef.current = data.user;
      writeThemeHint(data.user.theme);
      setUser(data.user);
      await ensureLocalKeysForUser(data.user);
      await refreshWorkspace();
    } catch {
      clearClientAuthState();
    } finally {
      setAuthInitializing(false);
    }
  }, [clearClientAuthState, ensureLocalKeysForUser, refreshWorkspace]);

  useEffect(() => {
    restoreSessionFromServer();
  }, [restoreSessionFromServer]);

  // Real-time WebSocket connection for presence, typing indicators, messages, and read receipts
  useEffect(() => {
    if (!user?.id) {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore close errors
        }
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled || !userRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        attempt = 0;
        setWsConnected(true);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as Record<string, any>;
          if (!payload || typeof payload.type !== 'string') return;

          if (payload.type === 'presence:update') {
            const targetId = String(payload.userId || '');
            const online = Boolean(payload.online);
            const lastSeenAt = String(payload.lastSeenAt || new Date().toISOString());

            setContacts((prev) =>
              prev.map((c) => (c.peerUserId === targetId ? { ...c, online, lastSeenAt } : c))
            );
            setConversations((prev) =>
              prev.map((conv) =>
                conv.peerId === targetId
                  ? { ...conv, peer: { ...conv.peer, online, lastSeenAt } }
                  : conv
              )
            );
            setGroups((prev) =>
              prev.map((g) => ({
                ...g,
                members: g.members.map((m) =>
                  m.id === targetId ? { ...m, online, lastSeenAt } : m
                ),
              }))
            );
            return;
          }

          if (payload.type === 'typing:update') {
            const threadKey =
              payload.scope === 'group' && payload.groupId
                ? `group:${payload.groupId}`
                : `dm:${payload.userId}`;
            const senderId = String(payload.userId || '');
            const senderName = String(payload.userName || 'Someone');
            const timerKey = `${threadKey}|${senderId}`;
            const existingTimer = typingTimersRef.current.get(timerKey);
            if (existingTimer) clearTimeout(existingTimer);

            if (payload.typing) {
              setTypingByThread((prev) => {
                const list = prev[threadKey] || [];
                if (list.some((item) => item.userId === senderId)) return prev;
                return { ...prev, [threadKey]: [...list, { userId: senderId, userName: senderName }] };
              });
              const timeout = setTimeout(() => {
                setTypingByThread((prev) => ({
                  ...prev,
                  [threadKey]: (prev[threadKey] || []).filter((item) => item.userId !== senderId),
                }));
              }, 4500);
              typingTimersRef.current.set(timerKey, timeout);
            } else {
              setTypingByThread((prev) => ({
                ...prev,
                [threadKey]: (prev[threadKey] || []).filter((item) => item.userId !== senderId),
              }));
            }
            return;
          }

          if (payload.type === 'group:created' && payload.group) {
            const incoming = payload.group as GroupChatRecord;
            setGroups((prev) => {
              const without = prev.filter((g) => g.id !== incoming.id);
              return [incoming, ...without];
            });
            return;
          }

          if (payload.type === 'group:updated' && payload.group) {
            const updated = payload.group as GroupChatRecord;
            setGroups((prev) => {
              const exists = prev.some((g) => g.id === updated.id);
              if (!exists) return [updated, ...prev];
              return prev.map((g) => (g.id === updated.id ? updated : g));
            });
            return;
          }

          if (
            payload.type === 'call:offer' ||
            payload.type === 'call:answer' ||
            payload.type === 'call:ice' ||
            payload.type === 'call:reject' ||
            payload.type === 'call:end' ||
            payload.type === 'call:ringing'
          ) {
            callListenersRef.current.forEach((listener) =>
              listener(payload as CallSignalEvent)
            );
            return;
          }

          if (
            payload.type === 'message:new' ||
            payload.type === 'message:deleted' ||
            payload.type === 'messages:read' ||
            payload.type === 'message:reaction'
          ) {
            const chatEvent = payload as ChatRealtimeEvent;
            chatListenersRef.current.forEach((listener) => listener(chatEvent));

            if (chatEvent.type === 'message:reaction') {
              if (chatEvent.scope === 'group' && chatEvent.groupId) {
                setGroups((prev) =>
                  prev.map((g) =>
                    g.id === chatEvent.groupId && g.lastMessage?.id === chatEvent.messageId
                      ? { ...g, lastMessage: { ...g.lastMessage, reactions: chatEvent.reactions } }
                      : g
                  )
                );
              } else if (chatEvent.scope === 'dm' && chatEvent.peerId) {
                setConversations((prev) =>
                  prev.map((c) =>
                    c.peerId === chatEvent.peerId && c.lastMessage?.id === chatEvent.messageId
                      ? { ...c, lastMessage: { ...c.lastMessage, reactions: chatEvent.reactions } }
                      : c
                  )
                );
              }
              return;
            }

            if (chatEvent.type === 'message:new') {
              const msg = chatEvent.message;
              const isChatRoute = routeRef.current === '/chat';
              const cur = activeChatRef.current;

              if (chatEvent.scope === 'group' && chatEvent.groupId) {
                const isViewing = isChatRoute && cur?.kind === 'group' && cur.id === chatEvent.groupId;
                setGroups((prev) => {
                  const found = prev.some((g) => g.id === chatEvent.groupId);
                  if (!found) {
                    refreshWorkspace();
                    return prev;
                  }
                  return prev
                    .map((g) =>
                      g.id === chatEvent.groupId
                        ? {
                            ...g,
                            lastMessage: msg,
                            updatedAt: msg.createdAt,
                            unreadCount: isViewing ? 0 : g.unreadCount + 1,
                          }
                        : g
                    )
                    .sort(
                      (a, b) =>
                        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
                    );
                });
              } else if (chatEvent.scope === 'dm' && chatEvent.peerId) {
                const isViewing = isChatRoute && cur?.kind === 'dm' && cur.id === chatEvent.peerId;
                setConversations((prev) => {
                  const found = prev.some((c) => c.peerId === chatEvent.peerId);
                  if (!found) {
                    refreshWorkspace();
                    return prev;
                  }
                  return prev
                    .map((c) =>
                      c.peerId === chatEvent.peerId
                        ? {
                            ...c,
                            lastMessage: msg,
                            updatedAt: msg.createdAt,
                            unreadCount: isViewing ? 0 : c.unreadCount + 1,
                          }
                        : c
                    )
                    .sort(
                      (a, b) =>
                        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
                    );
                });
              }
            }
          }
        } catch {
          // Ignore malformed WS event
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!cancelled && userRef.current) {
          const delay = Math.min(15000, 1500 * Math.pow(2, attempt));
          attempt += 1;
          reconnectTimer = setTimeout(connect, delay);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      typingTimersRef.current.forEach((t) => clearTimeout(t));
      typingTimersRef.current.clear();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [user?.id, refreshWorkspace]);

  useEffect(() => {
    const onPopState = () => {
      const nextRoute = parseRoute(window.location.pathname);
      setRoute(nextRoute);
      if (
        !userRef.current &&
        !PUBLIC_ROUTES.includes(nextRoute) &&
        nextRoute !== '/academic-access' &&
        nextRoute !== '/admin-access'
      ) {
        document.documentElement.classList.remove('dark');
        navigate('/login', { replace: true });
      }
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        restoreSessionFromServer();
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [navigate, restoreSessionFromServer]);

  const register = useCallback(
    async (
      fullName: string,
      username: string,
      email: string,
      password: string
    ): Promise<RegisterResult> => {
      setAuthLoading(true);
      try {
        const keys = await generateIdentityKeys();
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            fullName,
            username,
            email,
            password,
            publicKeys: {
              ecdhPublicJwk: keys.ecdhPublicJwk,
              ecdsaPublicJwk: keys.ecdsaPublicJwk,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Registration failed.');
        }
        // Save generated E2EE keys locally for when the user signs in manually next
        await saveLocalKeys(data.user.id, keys);
        // Do NOT authenticate or redirect to dashboard on account creation.
        // Return the scoped enrollment token so RegisterPage can offer optional passkey setup.
        setLoginNotice('Account created successfully. Please sign in.');
        return {
          email: data.user.email,
          message: data.message || 'Account created successfully. Please sign in.',
          passkeyEnrollmentToken:
            typeof data.passkeyEnrollmentToken === 'string'
              ? data.passkeyEnrollmentToken
              : undefined,
          emailVerificationRequired: Boolean(data.emailVerificationRequired),
        };
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const completeAuthenticatedEntry = useCallback(
    async (
      data: { user: UserProfile; csrfToken?: string },
      toastTitle: string,
      toastDescription?: string
    ) => {
      csrfTokenRef.current = data.csrfToken || null;
      userRef.current = data.user;
      writeThemeHint(data.user.theme);
      setLoginNotice(null);
      setUser(data.user);
      await ensureLocalKeysForUser(data.user);
      await refreshWorkspace();
      pushToast({
        variant: 'success',
        title: toastTitle,
        description: toastDescription || `Welcome back, ${data.user.fullName}.`,
      });
      navigate('/dashboard');
    },
    [ensureLocalKeysForUser, navigate, pushToast, refreshWorkspace]
  );

  const login = useCallback(
    async (identifier: string, password: string, rememberMe: boolean): Promise<OtpChallengeInfo> => {
      setAuthLoading(true);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ identifier, password, rememberMe }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Sign in failed.');
        }
        return data as OtpChallengeInfo;
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const verifyLoginOtp = useCallback(
    async (challengeId: string, code: string) => {
      setAuthLoading(true);
      try {
        const res = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ challengeId, code }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Verification code check failed.');
        }
        await completeAuthenticatedEntry(data, 'Signed in');
      } finally {
        setAuthLoading(false);
      }
    },
    [completeAuthenticatedEntry]
  );

  const resendLoginOtp = useCallback(async (challengeId: string): Promise<OtpChallengeInfo> => {
    const res = await fetch('/api/auth/otp/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ challengeId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Unable to resend verification code.');
    }
    return {
      requiresOtp: true,
      challengeId: data.challengeId,
      maskedDestination: data.maskedDestination,
      expiresInSeconds: data.expiresInSeconds,
      resendCooldownSeconds: data.resendCooldownSeconds,
      deliveryConfigured: data.deliveryConfigured,
    };
  }, []);

  const adminLogin = useCallback(
    async (identifier: string, password: string): Promise<AdminMfaChallengeInfo> => {
      setAuthLoading(true);
      try {
        const res = await fetch('/api/admin/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ identifier, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Invalid administrator credentials.');
        }
        return data as AdminMfaChallengeInfo;
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const verifyAdminMfa = useCallback(
    async (challengeId: string, code: string) => {
      setAuthLoading(true);
      try {
        const res = await fetch('/api/admin/auth/mfa/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ challengeId, code }),
        });
        const data = (await res.json()) as {
          user?: UserProfile;
          csrfToken?: string;
          mustChangePassword?: boolean;
          error?: string;
        };
        if (!res.ok || !data.user) {
          throw new Error(data?.error || 'Administrator MFA verification failed.');
        }
        csrfTokenRef.current = data.csrfToken || null;
        userRef.current = data.user;
        writeThemeHint(data.user.theme);
        setLoginNotice(null);
        setUser(data.user);
        await ensureLocalKeysForUser(data.user);
        await refreshWorkspace();
        if (data.mustChangePassword || data.user.mustChangePassword) {
          pushToast({
            variant: 'warning',
            title: 'Password change required',
            description: 'Replace your initial environment-provisioned admin password.',
          });
          navigate('/admin/profile', { replace: true });
        } else {
          pushToast({
            variant: 'success',
            title: 'Admin session verified',
            description: `Signed in as @${data.user.username} (4-hour session).`,
          });
          navigate('/admin', { replace: true });
        }
      } finally {
        setAuthLoading(false);
      }
    },
    [ensureLocalKeysForUser, navigate, pushToast, refreshWorkspace]
  );

  const resendAdminMfa = useCallback(async (challengeId: string): Promise<AdminMfaChallengeInfo> => {
    const res = await fetch('/api/admin/auth/mfa/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ challengeId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Unable to resend administrator verification code.');
    }
    return {
      requiresMfa: true,
      challengeId: data.challengeId,
      maskedDestination: data.maskedDestination,
      expiresInSeconds: data.expiresInSeconds,
      resendCooldownSeconds: data.resendCooldownSeconds,
      deliveryConfigured: data.deliveryConfigured,
    };
  }, []);

  const loginWithPasskey = useCallback(
    async (identifier?: string) => {
      setAuthLoading(true);
      try {
        const optRes = await fetch('/api/auth/webauthn/auth/options', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ identifier: identifier || '' }),
        });
        const optData = (await optRes.json()) as WebAuthnAuthServerOptions & { error?: string };
        if (!optRes.ok) {
          throw new Error(
            optData.error || 'Passkey authentication could not be completed. Please try again.'
          );
        }
        const assertion = await assertPasskeyCredential(optData);
        const verifyRes = await fetch('/api/auth/webauthn/auth/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(assertion),
        });
        const verifyData = await verifyRes.json();
        if (!verifyRes.ok) {
          throw new Error(
            verifyData?.error || 'Passkey authentication could not be completed. Please try again.'
          );
        }
        await completeAuthenticatedEntry(verifyData, 'Unlocked with Face ID / Passkey');
      } catch (err) {
        throw classifyWebAuthnError(err, 'auth');
      } finally {
        setAuthLoading(false);
      }
    },
    [completeAuthenticatedEntry]
  );

  const loginWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/google/url', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Google Sign-In is currently unavailable.');
      }

      const popup = window.open(
        data.url,
        'cryptochat_google_oauth',
        'width=520,height=660,left=120,top=80'
      );
      if (!popup) {
        throw new Error('Popup blocked. Please allow popups for this site and try again.');
      }

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let pollTimer: ReturnType<typeof setInterval> | null = null;

        const cleanup = () => {
          window.removeEventListener('message', onMessage);
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        };

        const finishSuccess = async () => {
          if (settled) return;
          settled = true;
          cleanup();
          await restoreSessionFromServer();
          if (userRef.current) {
            pushToast({
              variant: 'success',
              title: 'Signed in with Google',
              description: `Welcome, ${userRef.current.fullName}.`,
            });
            navigate('/dashboard');
            resolve();
          } else {
            reject(new Error('Could not complete Google sign-in session. Please try again.'));
          }
        };

        const finishError = (message: string) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(message));
        };

        const onMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (event.source && event.source !== popup) return;
          const payload = event.data as { type?: string; error?: string } | null;
          if (!payload || typeof payload !== 'object') return;
          if (payload.type === 'OAUTH_AUTH_SUCCESS') {
            void finishSuccess();
          } else if (payload.type === 'OAUTH_AUTH_ERROR') {
            finishError(payload.error || 'Google sign-in failed.');
          }
        };

        window.addEventListener('message', onMessage);

        pollTimer = setInterval(async () => {
          if (popup.closed && !settled) {
            cleanup();
            // Fallback check in case COOP severed window.opener after a successful callback
            await restoreSessionFromServer();
            if (userRef.current) {
              settled = true;
              pushToast({
                variant: 'success',
                title: 'Signed in with Google',
                description: `Welcome, ${userRef.current.fullName}.`,
              });
              navigate('/dashboard');
              resolve();
            } else {
              settled = true;
              reject(new Error('Google sign-in was cancelled.'));
            }
          }
        }, 400);
      });
    } finally {
      setAuthLoading(false);
    }
  }, [navigate, pushToast, restoreSessionFromServer]);

  const refreshPasskeys = useCallback(async () => {
    const res = await apiFetch<{ credentials: WebAuthnCredentialSummary[] }>(
      '/api/auth/webauthn/credentials'
    );
    setWebauthnCredentials(res.credentials);
  }, [apiFetch]);

  const registerPasskey = useCallback(
    async (deviceLabel = 'This device (Face ID / Passkey)'): Promise<WebAuthnCredentialSummary> => {
      try {
        const optData = await apiFetch<WebAuthnRegistrationServerOptions>(
          '/api/auth/webauthn/register/options',
          { method: 'POST', body: JSON.stringify({}) }
        );
        const created = await createPasskeyCredential(optData);
        const verified = await apiFetch<{ credential: WebAuthnCredentialSummary }>(
          '/api/auth/webauthn/register/verify',
          {
            method: 'POST',
            body: JSON.stringify({ ...created, deviceLabel }),
          }
        );
        await refreshPasskeys();
        pushToast({
          variant: 'success',
          title: 'Face ID / Passkey enabled',
          description: verified.credential.deviceLabel,
        });
        return verified.credential;
      } catch (err) {
        throw classifyWebAuthnError(err, 'register');
      }
    },
    [apiFetch, pushToast, refreshPasskeys]
  );

  const enrollPasskeyWithToken = useCallback(
    async (
      enrollmentToken: string,
      deviceLabel = 'Primary device (Face ID / Passkey)'
    ): Promise<WebAuthnCredentialSummary> => {
      try {
        const optRes = await fetch('/api/auth/webauthn/register/options', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Enrollment-Token': enrollmentToken,
          },
          credentials: 'same-origin',
          body: JSON.stringify({}),
        });
        const optData = (await optRes.json()) as WebAuthnRegistrationServerOptions & {
          error?: string;
        };
        if (!optRes.ok) {
          throw new Error(
            optData.error || 'Passkey setup could not be started. You can sign in and add one in Settings.'
          );
        }
        const created = await createPasskeyCredential(optData);
        const verifyRes = await fetch('/api/auth/webauthn/register/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Enrollment-Token': enrollmentToken,
          },
          credentials: 'same-origin',
          body: JSON.stringify({ ...created, deviceLabel }),
        });
        const verifyData = (await verifyRes.json()) as {
          credential?: WebAuthnCredentialSummary;
          error?: string;
        };
        if (!verifyRes.ok || !verifyData.credential) {
          throw new Error(
            verifyData.error || 'Passkey setup could not be completed. Please try again.'
          );
        }
        return verifyData.credential;
      } catch (err) {
        throw classifyWebAuthnError(err, 'register');
      }
    },
    []
  );

  const renamePasskey = useCallback(
    async (
      credentialRecordId: string,
      deviceLabel: string
    ): Promise<WebAuthnCredentialSummary> => {
      const cleanLabel = deviceLabel.trim();
      const res = await apiFetch<{ credential: WebAuthnCredentialSummary }>(
        `/api/auth/webauthn/${credentialRecordId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ deviceLabel: cleanLabel }),
        }
      );
      setWebauthnCredentials((prev) =>
        prev.map((c) => (c.id === credentialRecordId ? res.credential : c))
      );
      pushToast({
        variant: 'success',
        title: 'Passkey renamed',
        description: res.credential.deviceLabel,
      });
      return res.credential;
    },
    [apiFetch, pushToast]
  );

  const removePasskey = useCallback(
    async (credentialRecordId: string) => {
      await apiFetch(`/api/auth/webauthn/${credentialRecordId}`, { method: 'DELETE' });
      setWebauthnCredentials((prev) => prev.filter((c) => c.id !== credentialRecordId));
      pushToast({ variant: 'info', title: 'Passkey removed' });
    },
    [apiFetch, pushToast]
  );

  const verifyBiometricUnlock = useCallback(async () => {
    try {
      const optData = await apiFetch<WebAuthnAuthServerOptions>('/api/auth/webauthn/auth/options', {
        method: 'POST',
        body: JSON.stringify({ identifier: userRef.current?.email || '' }),
      });
      const assertion = await assertPasskeyCredential(optData);
      await apiFetch('/api/auth/webauthn/auth/verify', {
        method: 'POST',
        body: JSON.stringify(assertion),
      });
    } catch (err) {
      throw classifyWebAuthnError(err, 'auth');
    }
  }, [apiFetch]);

  const logout = useCallback(async () => {
    const wasAdminRoute = routeRef.current.startsWith('/admin') && routeRef.current !== '/admin-access';
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed with local cleanup even if session already expired
    } finally {
      clearClientAuthState();
      if (wasAdminRoute) {
        navigate('/admin/login', { replace: true });
      } else {
        setLoginNotice('You have been signed out successfully.');
        navigate('/login', { replace: true, preserveLoginNotice: true });
      }
    }
  }, [apiFetch, clearClientAuthState, navigate]);

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      const current = userRef.current;
      if (!current || current.theme === nextTheme) return;
      const previousTheme = current.theme;
      const optimisticUser: UserProfile = { ...current, theme: nextTheme };
      userRef.current = optimisticUser;
      writeThemeHint(nextTheme);
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      setUser(optimisticUser);

      try {
        const res = await apiFetch<{ user: UserProfile }>('/api/settings/theme', {
          method: 'PUT',
          body: JSON.stringify({ theme: nextTheme }),
        });
        userRef.current = res.user;
        writeThemeHint(res.user.theme);
        setUser(res.user);
      } catch (err) {
        const revertedUser: UserProfile = { ...current, theme: previousTheme };
        userRef.current = revertedUser;
        writeThemeHint(previousTheme);
        document.documentElement.classList.toggle('dark', previousTheme === 'dark');
        setUser(revertedUser);
        pushToast({
          variant: 'error',
          title: 'Unable to save theme preference',
          description: err instanceof Error ? err.message : undefined,
        });
      }
    },
    [apiFetch, pushToast]
  );

  const updateProfile = useCallback(
    async (data: {
      fullName: string;
      bio: string;
      department: string;
      avatarWebp?: string | null;
    }) => {
      const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      userRef.current = res.user;
      setUser(res.user);
      pushToast({ variant: 'success', title: 'Profile updated' });
    },
    [apiFetch, pushToast]
  );

  const updateAccountSettings = useCallback(
    async (data: Partial<UserAccountSettings>) => {
      const res = await apiFetch<{ user: UserProfile }>('/api/settings/account', {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      setUser(res.user);
      pushToast({ variant: 'success', title: 'Settings saved' });
    },
    [apiFetch, pushToast]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string, revokeOthers: boolean) => {
      const res = await apiFetch<{ ok: boolean; user?: UserProfile }>('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword, revokeOthers }),
      });
      if (res.user) {
        userRef.current = res.user;
        setUser(res.user);
      }
      await refreshWorkspace();
      pushToast({
        variant: 'success',
        title: 'Password updated',
        description: revokeOthers ? 'Other active sessions were signed out.' : undefined,
      });
    },
    [apiFetch, pushToast, refreshWorkspace]
  );

  const revokeSession = useCallback(
    async (sessionId: string) => {
      await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      pushToast({ variant: 'info', title: 'Session signed out' });
    },
    [apiFetch, pushToast]
  );

  const deleteAccount = useCallback(
    async (password: string, confirmText?: string) => {
      const currentId = user?.id;
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ password, ...(confirmText ? { confirmText } : {}) }),
      });
      if (currentId) {
        await clearLocalKeys(currentId);
      }
      clearClientAuthState();
      pushToast({ variant: 'info', title: 'Account deleted' });
      navigate('/', { replace: true });
    },
    [apiFetch, clearClientAuthState, navigate, pushToast, user]
  );

  const addContactByQuery = useCallback(
    async (query: string) => {
      const res = await apiFetch<{ contact: ContactRecord }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ query }),
      });
      await refreshWorkspace();
      pushToast({
        variant: 'success',
        title: 'Contact added',
        description: `${res.contact.fullName} (@${res.contact.username})`,
      });
      return res.contact;
    },
    [apiFetch, pushToast, refreshWorkspace]
  );

  const createStudyPeer = useCallback(
    async (fullName: string, department: string) => {
      const res = await apiFetch<{ contact: ContactRecord }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ createStudyPeer: true, fullName, department }),
      });
      await refreshWorkspace();
      pushToast({
        variant: 'success',
        title: 'Contact added',
        description: `${res.contact.fullName} is ready to message.`,
      });
      return res.contact;
    },
    [apiFetch, pushToast, refreshWorkspace]
  );

  const removeContact = useCallback(
    async (contactId: string) => {
      const removed = contacts.find((c) => c.id === contactId);
      await apiFetch(`/api/contacts/${contactId}`, { method: 'DELETE' });
      if (
        removed &&
        activeChatRef.current?.kind === 'dm' &&
        activeChatRef.current.id === removed.peerUserId
      ) {
        setActiveChatState(null);
      }
      await refreshWorkspace();
      pushToast({ variant: 'info', title: 'Contact removed' });
    },
    [apiFetch, contacts, pushToast, refreshWorkspace]
  );

  const createGroup = useCallback(
    async (input: { name: string; description: string; memberContacts: ContactRecord[] }) => {
      const current = userRef.current;
      const keys = localKeysRef.current;
      if (!current || !keys) {
        throw new Error('Device encryption keys are not ready yet.');
      }
      const eligible = input.memberContacts.filter((c) => Boolean(c.publicKeys.ecdhPublicJwk));
      if (eligible.length === 0) {
        throw new Error('Select at least one contact with encryption keys configured.');
      }

      const roomKey = await generateGroupRoomKey();
      const wrappedKeys: Record<string, WrappedGroupKeyEnvelope> = {};
      wrappedKeys[current.id] = await wrapGroupKeyForPeer(
        roomKey,
        keys.ecdhPrivateKey,
        keys.ecdhPublicJwk,
        keys.ecdhPublicJwk,
        current.id
      );

      for (const member of eligible) {
        wrappedKeys[member.peerUserId] = await wrapGroupKeyForPeer(
          roomKey,
          keys.ecdhPrivateKey,
          keys.ecdhPublicJwk,
          member.publicKeys.ecdhPublicJwk!,
          current.id
        );
      }

      const res = await apiFetch<{ group: GroupChatRecord }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: input.name,
          description: input.description,
          memberIds: eligible.map((c) => c.peerUserId),
          wrappedKeys,
        }),
      });

      setGroups((prev) => [res.group, ...prev.filter((g) => g.id !== res.group.id)]);
      pushToast({
        variant: 'success',
        title: 'Group created',
        description: `${res.group.name} (${res.group.members.length} members)`,
      });
      return res.group;
    },
    [apiFetch, pushToast]
  );

  const addGroupMember = useCallback(
    async (groupId: string, contact: ContactRecord) => {
      const current = userRef.current;
      const keys = localKeysRef.current;
      if (!current || !keys) {
        throw new Error('Device encryption keys are not ready yet.');
      }
      if (!contact.publicKeys.ecdhPublicJwk) {
        throw new Error('Contact does not have public encryption keys yet.');
      }
      const existingGroup = groups.find((g) => g.id === groupId);
      const myEnvelope = existingGroup?.wrappedKeys[current.id];
      if (!myEnvelope) {
        throw new Error('Missing encrypted room key for this group.');
      }
      const roomKey = await unwrapGroupKeyFromEnvelope(myEnvelope, keys.ecdhPrivateKey);
      const wrappedKeyEnvelope = await wrapGroupKeyForPeer(
        roomKey,
        keys.ecdhPrivateKey,
        keys.ecdhPublicJwk,
        contact.publicKeys.ecdhPublicJwk,
        current.id
      );
      const res = await apiFetch<{ group: GroupChatRecord }>(`/api/groups/${groupId}/members`, {
        method: 'POST',
        body: JSON.stringify({
          memberId: contact.peerUserId,
          wrappedKeyEnvelope,
        }),
      });
      setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
      pushToast({
        variant: 'success',
        title: 'Member added',
        description: `${contact.fullName} added to ${res.group.name}.`,
      });
      return res.group;
    },
    [apiFetch, groups, pushToast]
  );

  const leaveGroup = useCallback(
    async (groupId: string) => {
      await apiFetch(`/api/groups/${groupId}/members/me`, { method: 'DELETE' });
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      if (activeChatRef.current?.kind === 'group' && activeChatRef.current.id === groupId) {
        setActiveChatState(null);
      }
      pushToast({ variant: 'info', title: 'Left group chat' });
    },
    [apiFetch, pushToast]
  );

  const toggleReaction = useCallback(
    async (
      target: { kind: 'dm' | 'group'; id: string },
      messageId: string,
      emoji: string
    ): Promise<Record<string, string[]>> => {
      const url =
        target.kind === 'group'
          ? `/api/groups/${target.id}/messages/${messageId}/reactions`
          : `/api/conversations/${target.id}/messages/${messageId}/reactions`;
      const res = await apiFetch<{ messageId: string; reactions: Record<string, string[]> }>(
        url,
        {
          method: 'POST',
          body: JSON.stringify({ emoji }),
        }
      );
      return res.reactions || {};
    },
    [apiFetch]
  );

  const sendTyping = useCallback((target: { kind: 'dm' | 'group'; id: string }, isTyping: boolean) => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (!userRef.current?.accountSettings?.typingIndicators) return;
    const payload =
      target.kind === 'group'
        ? { type: isTyping ? 'typing:start' : 'typing:stop', groupId: target.id }
        : { type: isTyping ? 'typing:start' : 'typing:stop', peerId: target.id };
    socket.send(JSON.stringify(payload));
  }, []);

  const sendCallSignal = useCallback(
    (
      peerId: string,
      payload: Omit<CallSignalEvent, 'fromUserId' | 'fromUserName' | 'fromAvatarWebp'>
    ) => {
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ ...payload, peerId }));
    },
    []
  );

  const startCall = useCallback(
    (req: {
      peerId: string;
      peerName: string;
      peerAvatarWebp?: string | null;
      mediaMode: 'audio' | 'video';
    }) => {
      setOutgoingCall(req);
    },
    []
  );

  const clearOutgoingCall = useCallback(() => {
    setOutgoingCall(null);
  }, []);

  const subscribeChatEvents = useCallback((listener: (event: ChatRealtimeEvent) => void) => {
    chatListenersRef.current.add(listener);
    return () => {
      chatListenersRef.current.delete(listener);
    };
  }, []);

  const subscribeCallEvents = useCallback((listener: (event: CallSignalEvent) => void) => {
    callListenersRef.current.add(listener);
    return () => {
      callListenersRef.current.delete(listener);
    };
  }, []);

  const claimAcademicRole = useCallback(
    async (passcode: string) => {
      const res = await apiFetch<{ authorized: boolean; user: UserProfile }>('/api/lab/claim-role', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setUser(res.user);
      pushToast({
        variant: 'success',
        title: 'Academic evaluation access granted',
      });
      navigate('/lab');
    },
    [apiFetch, navigate, pushToast]
  );

  const claimAdminRole = useCallback(
    async (passcode: string) => {
      const res = await apiFetch<{ authorized: boolean; user: UserProfile }>('/api/admin/claim-role', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      userRef.current = res.user;
      setUser(res.user);
      pushToast({
        variant: 'success',
        title: 'Administrator access authorized',
      });
      navigate('/admin');
    },
    [apiFetch, navigate, pushToast]
  );

  const submitUserReport = useCallback(
    async (reportedUserId: string, category: ReportCategory, reason: string) => {
      await apiFetch('/api/reports', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ reportedUserId, category, reason }),
      });
      pushToast({
        variant: 'success',
        title: 'Report submitted',
        description: 'An administrator will review this account report.',
      });
    },
    [apiFetch, pushToast]
  );

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        selectedPeerId,
        setSelectedPeerId,
        activeChat,
        setActiveChat,
        user,
        authInitializing,
        authLoading,
        loginNotice,
        clearLoginNotice,
        theme: effectiveTheme,
        setTheme,
        localKeys,
        contacts,
        conversations,
        groups,
        sessions,
        webauthnCredentials,
        typingByThread,
        wsConnected,
        dataLoading,
        networkError,
        toasts,
        pushToast,
        dismissToast,
        login,
        verifyLoginOtp,
        resendLoginOtp,
        adminLogin,
        verifyAdminMfa,
        resendAdminMfa,
        loginWithGoogle,
        loginWithPasskey,
        registerPasskey,
        enrollPasskeyWithToken,
        renamePasskey,
        removePasskey,
        refreshPasskeys,
        verifyBiometricUnlock,
        register,
        logout,
        refreshWorkspace,
        updateProfile,
        updateAccountSettings,
        changePassword,
        revokeSession,
        deleteAccount,
        addContactByQuery,
        createStudyPeer,
        removeContact,
        createGroup,
        addGroupMember,
        leaveGroup,
        toggleReaction,
        sendTyping,
        sendCallSignal,
        outgoingCall,
        startCall,
        clearOutgoingCall,
        subscribeChatEvents,
        subscribeCallEvents,
        claimAcademicRole,
        claimAdminRole,
        submitUserReport,
        apiFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
