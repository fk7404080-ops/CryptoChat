import express, { Express, NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BackupManager,
  CircuitBreaker,
  IdempotencyStore,
  logEvent,
  withRetry,
  writeJsonAtomicSync,
} from './server/reliability';
import {
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getGoogleRedirectUri,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers';
import {
  DEFAULT_SECURITY_CONFIG,
  IpNetworkType,
  IpRiskLevel,
  SecurityConfig,
  auditHashChain,
  ipSecurityService,
  safeCsvExporter,
  isTrustProxyEnabled,
} from './server/securityIntel';

export type UserRole = 'user' | 'academic_reviewer' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type ThemeMode = 'light' | 'dark';
export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';
export type ReportCategory =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'suspicious_activity'
  | 'other';
export type ReportStatus = 'pending' | 'under_review' | 'reviewed' | 'resolved' | 'rejected';

interface EncryptedSecretEnvelope {
  iv: string;
  tag: string;
  ciphertext: string;
}

interface StoredUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  theme: ThemeMode;
  passwordHash: string;
  passwordSalt: string;
  bio: string;
  department: string;
  avatarWebp?: string | null;
  createdAt: string;
  online: boolean;
  lastSeenAt: string;
  lastLoginAt?: string | null;
  suspendedAt?: string | null;
  suspensionReason?: string | null;
  bannedAt?: string | null;
  banReason?: string | null;
  registrationIp?: string | null;
  registrationApproxLocation?: string | null;
  registrationNetworkType?: IpNetworkType | null;
  riskScore?: number;
  securityAlertsCount?: number;
  isInteractiveStudyPeer?: boolean;
  authProvider?: 'local' | 'google';
  googleSub?: string | null;
  emailVerified?: boolean;
  mustChangePassword?: boolean;
  encryptedPeerKeys?: EncryptedSecretEnvelope;
  publicKeys: {
    ecdhPublicJwk: JsonWebKey | null;
    ecdsaPublicJwk: JsonWebKey | null;
    fingerprint: string;
    keyAlgorithm: string;
    rotatedAt: string;
  };
  encryptionSettings: {
    defaultCipher: 'AES-256-GCM';
    keyAgreement: 'ECDH-P256';
    signatureScheme: 'ECDSA-P256';
    autoVerifySignatures: boolean;
    alertOnKeyChange: boolean;
    forwardSecrecy: boolean;
    stripAttachmentMetadata: boolean;
    keyRotationIntervalDays: 30 | 90 | 180 | 0;
  };
  accountSettings: {
    emailNotifications: boolean;
    securityAlerts: boolean;
    desktopNotifications: boolean;
    compactDensity: boolean;
    readReceipts: boolean;
    typingIndicators: boolean;
  };
}

interface StoredSession {
  id: string;
  tokenHash: string;
  csrfTokenHash?: string;
  encryptedCsrfToken?: EncryptedSecretEnvelope;
  userId: string;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isAdminSession?: boolean;
  adminMfaVerified?: boolean;
}

interface StoredContactLink {
  id: string;
  ownerUserId: string;
  peerUserId: string;
  verified: boolean;
  verifiedAt: string | null;
  addedAt: string;
}

interface StoredMessage {
  id: string;
  senderId: string;
  recipientId: string;
  groupId?: string | null;
  ciphertext: string;
  iv: string;
  signature: string;
  senderFingerprint: string;
  algorithm: string;
  createdAt: string;
  status: 'sent' | 'delivered' | 'read';
  readByUserIds?: string[];
  replyToId?: string | null;
  deletedForUserIds?: string[];
  deletedForEveryone?: boolean;
  deletedAt?: string | null;
  reactions?: Record<string, string[]>;
  attachmentMeta?: {
    name: string;
    size: number;
    mimeType: string;
    isImage?: boolean;
  } | null;
}

interface StoredGroup {
  id: string;
  name: string;
  description: string;
  avatarWebp?: string | null;
  createdBy: string;
  memberIds: string[];
  wrappedKeys: Record<
    string,
    {
      wrappedKey: string;
      iv: string;
      senderId: string;
      senderEcdhPublicJwk: JsonWebKey;
    }
  >;
  createdAt: string;
  updatedAt: string;
}

interface StoredLoginActivity {
  id: string;
  userId: string | null;
  identifier: string;
  username: string | null;
  email: string | null;
  ipAddress: string;
  approxLocation: string;
  browser: string;
  os: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'API Client';
  status: 'success' | 'failed';
  failureReason: string | null;
  isNewDevice: boolean;
  isUnusual: boolean;
  unusualReason: string | null;
  ipType?: IpNetworkType;
  isp?: string;
  riskScore?: number;
  riskLevel?: IpRiskLevel;
  riskSignals?: string[];
  vpnDetected?: boolean;
  proxyDetected?: boolean;
  torDetected?: boolean;
  createdAt: string;
}

interface StoredSecurityEvent {
  id: string;
  type: string;
  severity: SecuritySeverity;
  userId: string | null;
  identifier: string | null;
  ipAddress: string;
  approxLocation: string;
  summary: string;
  createdAt: string;
}

interface StoredUserReport {
  id: string;
  reporterUserId: string;
  reporterUsername: string;
  reporterEmail: string;
  reportedUserId: string;
  reportedUsername: string;
  reportedFullName: string;
  reportedEmail: string;
  category: ReportCategory;
  reason: string;
  status: ReportStatus;
  resolutionNote: string;
  reviewedByAdminId: string | null;
  reviewedByAdminUsername: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredAdminAuditLog {
  id: string;
  adminUserId: string;
  adminUsername: string;
  action: string;
  targetType: 'user' | 'report' | 'session' | 'system';
  targetId: string | null;
  targetLabel: string | null;
  summary: string;
  ipAddress: string;
  createdAt: string;
  prevHash?: string;
  entryHash?: string;
}

interface StoredOtpChallenge {
  id: string;
  userId: string;
  identifier: string;
  email: string;
  maskedDestination: string;
  codeHash: string;
  codeSalt: string;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  expiresAt: string;
  resendAvailableAt: string;
  consumed: boolean;
  rememberMe: boolean;
  priorFailures?: number;
  ipAddress: string;
  browser: string;
  os: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'API Client';
  purpose?: 'login' | 'admin_login';
}

interface StoredWebAuthnCredential {
  id: string;
  userId: string;
  credentialId: string;
  publicKeySpkiBase64: string;
  signCount: number;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface StoredFeedback {
  id: string;
  userId: string;
  username: string;
  rating: number;
  category: 'messaging' | 'security' | 'mobile' | 'general';
  comment: string;
  createdAt: string;
}

interface DataStore {
  users: StoredUser[];
  sessions: StoredSession[];
  contacts: StoredContactLink[];
  messages: StoredMessage[];
  groups: StoredGroup[];
  loginEvents: StoredLoginActivity[];
  securityEvents: StoredSecurityEvent[];
  reports: StoredUserReport[];
  auditLogs: StoredAdminAuditLog[];
  otpChallenges?: StoredOtpChallenge[];
  webauthnCredentials?: StoredWebAuthnCredential[];
  feedbacks?: StoredFeedback[];
  securityConfig?: SecurityConfig;
  academicPasscodeHash?: string;
  academicPasscodeSalt?: string;
  adminPasscodeHash?: string;
  adminPasscodeSalt?: string;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface LoginLockState {
  failures: number;
  lockedUntil: number;
}

const HKDF_SALT = new TextEncoder().encode('CryptoChat-ECDH-HKDF-Salt-v1');
const HKDF_INFO = new TextEncoder().encode('CryptoChat-E2EE-Message-v1');

// Ephemeral fallback if CRYPTOCHAT_KEY_SECRET is unset (never hardcoded)
const FALLBACK_KEY_MATERIAL = crypto.randomBytes(32);

function getServerKeyMaterial(): Buffer {
  const configured = process.env.CRYPTOCHAT_KEY_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return FALLBACK_KEY_MATERIAL;
}

function encryptAtRest(payload: object): EncryptedSecretEnvelope {
  const key = getServerKeyMaterial();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptAtRest<T>(envelope: EncryptedSecretEnvelope | undefined): T | null {
  if (!envelope) return null;
  try {
    const key = getServerKeyMaterial();
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// Constant-time dummy scrypt work for unknown accounts to reduce timing enumeration
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
function dummyPasswordWork(password: string) {
  crypto.scryptSync(password, DUMMY_SALT, 64);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function validatePublicEcJwk(jwk: unknown): JsonWebKey | null {
  if (!jwk || typeof jwk !== 'object') return null;
  const candidate = jwk as Record<string, unknown>;
  if ('d' in candidate) return null;
  if (
    candidate.kty !== 'EC' ||
    candidate.crv !== 'P-256' ||
    typeof candidate.x !== 'string' ||
    typeof candidate.y !== 'string'
  ) {
    return null;
  }
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(candidate.x) || !/^[A-Za-z0-9_-]{40,64}$/.test(candidate.y)) {
    return null;
  }
  return {
    kty: 'EC',
    crv: 'P-256',
    x: candidate.x,
    y: candidate.y,
    ext: true,
  };
}

function computeKeyFingerprintServer(ecdhJwk: JsonWebKey | null, ecdsaJwk: JsonWebKey | null): string {
  if (!ecdhJwk && !ecdsaJwk) return 'Unregistered';
  const canonical = JSON.stringify({
    ecdh: ecdhJwk ? { crv: ecdhJwk.crv, kty: ecdhJwk.kty, x: ecdhJwk.x, y: ecdhJwk.y } : null,
    ecdsa: ecdsaJwk ? { crv: ecdsaJwk.crv, kty: ecdsaJwk.kty, x: ecdsaJwk.x, y: ecdsaJwk.y } : null,
  });
  const digest = crypto.createHash('sha256').update(canonical).digest('hex').toUpperCase();
  return digest.match(/.{1,4}/g)?.slice(0, 8).join(' ') || digest;
}

function sanitizeAttachmentMeta(
  meta: unknown
): { name: string; size: number; mimeType: string; isImage?: boolean } | null {
  if (!meta) return null;
  if (typeof meta !== 'object') return null;
  const obj = meta as Record<string, unknown>;
  if (typeof obj.name !== 'string' || typeof obj.size !== 'number') return null;
  if (!Number.isFinite(obj.size) || obj.size < 0 || obj.size > 50 * 1024 * 1024) return null;
  const baseName = path.basename(obj.name).replace(/[\x00-\x1F<>:"/\\|?*]/g, '_').slice(0, 120);
  if (!baseName) return null;
  const rawMime = typeof obj.mimeType === 'string' ? obj.mimeType : 'application/octet-stream';
  const safeMime = /^[a-zA-Z0-9.+_-]+\/[a-zA-Z0-9.+_-]+$/.test(rawMime)
    ? rawMime.slice(0, 80)
    : 'application/octet-stream';
  return {
    name: baseName,
    size: Math.floor(obj.size),
    mimeType: safeMime,
    isImage: typeof obj.isImage === 'boolean' ? obj.isImage : safeMime.startsWith('image/'),
  };
}

function sanitizeAvatarWebp(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') return undefined;
  if (raw.length > 65536) return undefined;
  if (!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(raw)) return undefined;
  return raw;
}

function sanitizeMessageForClient(msg: StoredMessage) {
  return {
    id: msg.id,
    senderId: msg.senderId,
    recipientId: msg.recipientId,
    groupId: msg.groupId || null,
    ciphertext: msg.deletedForEveryone ? '' : msg.ciphertext,
    iv: msg.deletedForEveryone ? '' : msg.iv,
    signature: msg.deletedForEveryone ? '' : msg.signature,
    senderFingerprint: msg.senderFingerprint,
    algorithm: msg.algorithm,
    createdAt: msg.createdAt,
    status: msg.status,
    readByUserIds: msg.readByUserIds || [],
    replyToId: msg.replyToId || null,
    deletedForEveryone: Boolean(msg.deletedForEveryone),
    deletedAt: msg.deletedAt || null,
    reactions: msg.deletedForEveryone ? {} : msg.reactions || {},
    attachmentMeta: msg.deletedForEveryone ? null : msg.attachmentMeta ?? null,
  };
}

function parseUserAgent(ua: string): {
  deviceName: string;
  browser: string;
  os: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'API Client';
} {
  const browser = ua.includes('Edg/')
    ? 'Microsoft Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : ua.includes('curl/') || ua.includes('node') || ua.includes('undici')
            ? 'API Client'
            : 'Web Browser';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS X')
      ? 'macOS'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('iPhone') || ua.includes('iPad')
          ? 'iOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Other OS';
  const deviceType: 'Desktop' | 'Mobile' | 'Tablet' | 'API Client' =
    ua.includes('iPad') || ua.includes('Tablet')
      ? 'Tablet'
      : ua.includes('Mobile') || ua.includes('iPhone') || ua.includes('Android')
        ? 'Mobile'
        : browser === 'API Client' || !ua.trim()
          ? 'API Client'
          : 'Desktop';
  return { deviceName: `${browser} on ${os}`, browser, os, deviceType };
}

function normalizeIpCandidate(raw: string): string | null {
  const cleaned = raw.trim().replace(/^::ffff:/i, '');
  if (!cleaned || cleaned.length > 45) return null;
  return net.isIP(cleaned) ? cleaned : null;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

function extractClientIp(req: Request): string {
  return ipSecurityService.extractTrustedClientIp(req);
}

function approximateLocationFromIp(ip: string, req?: Request): string {
  return ipSecurityService.assessConnection(ip, req).approxLocation;
}

function normalizeAccountStatus(status: unknown): AccountStatus {
  if (status === 'banned') return 'banned';
  if (status === 'suspended') return 'suspended';
  return 'active';
}

const SESSION_COOKIE_NAME = 'cc_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req: Request, res: Response, rawToken: string, maxAgeSeconds: number) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    // Omit Partitioned so top-level OAuth popup callbacks share the cookie with the iframe
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function setOAuthStateCookie(req: Request, res: Response, nonce: string) {
  const attrs = [
    `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}`,
    'Path=/auth/callback',
    'Max-Age=600',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function clearOAuthStateCookie(req: Request, res: Response) {
  const attrs = [
    `${OAUTH_STATE_COOKIE_NAME}=`,
    'Path=/auth/callback',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    role: user.role || 'user',
    status: normalizeAccountStatus(user.status),
    theme: user.theme === 'dark' ? 'dark' : 'light',
    authProvider: user.authProvider || 'local',
    emailVerified: user.emailVerified !== false,
    mustChangePassword: Boolean(user.mustChangePassword),
    bio: user.bio,
    department: user.department,
    avatarWebp: user.avatarWebp || null,
    createdAt: user.createdAt,
    online: user.online,
    lastSeenAt: user.lastSeenAt,
    lastLoginAt: user.lastLoginAt || null,
    publicKeys: user.publicKeys,
    encryptionSettings: user.encryptionSettings,
    accountSettings: user.accountSettings,
  };
}

function concatUint8(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(a.byteLength + b.byteLength));
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

async function generateStudyPeerKeyMaterial() {
  const ecdhPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const ecdsaPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const ecdhPublicJwk = await crypto.subtle.exportKey('jwk', ecdhPair.publicKey);
  const ecdhPrivateJwk = await crypto.subtle.exportKey('jwk', ecdhPair.privateKey);
  const ecdsaPublicJwk = await crypto.subtle.exportKey('jwk', ecdsaPair.publicKey);
  const ecdsaPrivateJwk = await crypto.subtle.exportKey('jwk', ecdsaPair.privateKey);
  const fingerprint = computeKeyFingerprintServer(ecdhPublicJwk, ecdsaPublicJwk);

  return {
    ecdhPublicJwk,
    ecdhPrivateJwk,
    ecdsaPublicJwk,
    ecdsaPrivateJwk,
    fingerprint,
  };
}

async function encryptAsStudyPeer(
  plaintext: string,
  peer: StoredUser,
  recipientEcdhPublicJwk: JsonWebKey
): Promise<{ ciphertext: string; iv: string; signature: string } | null> {
  const unwrapped = decryptAtRest<{ ecdhPrivateJwk: JsonWebKey; ecdsaPrivateJwk: JsonWebKey }>(
    peer.encryptedPeerKeys
  );
  if (!unwrapped) return null;
  try {
    const myEcdhPriv = await crypto.subtle.importKey(
      'jwk',
      unwrapped.ecdhPrivateJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    const theirEcdhPub = await crypto.subtle.importKey(
      'jwk',
      recipientEcdhPublicJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    const sharedBits = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: theirEcdhPub },
      myEcdhPriv,
      256
    );
    const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, { name: 'HKDF' }, false, [
      'deriveKey',
    ]);
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info: HKDF_INFO },
      hkdfBase,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);
    const encryptedBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: iv, tagLength: 128 },
      aesKey,
      encoded
    );
    const myEcdsaPriv = await crypto.subtle.importKey(
      'jwk',
      unwrapped.ecdsaPrivateJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    const signedInput = concatUint8(iv, new Uint8Array(encryptedBuf));
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      myEcdsaPriv,
      signedInput
    );
    return {
      ciphertext: Buffer.from(encryptedBuf).toString('base64'),
      iv: Buffer.from(iv).toString('base64'),
      signature: Buffer.from(sigBuf).toString('base64'),
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authSession?: StoredSession;
}

export interface CreateAppOptions {
  dataDir?: string;
  enableVite?: boolean;
  rateLimitMax?: number;
  maxBackups?: number;
  onOtpDispatched?: (payload: {
    userId: string;
    email: string;
    challengeId: string;
    code: string;
  }) => void | Promise<void>;
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Returns a directory the app can really write to. If the preferred path cannot
 * be created or written (for example /var/data on a Render free service with no
 * disk), we fall back to a temp directory and log a loud warning instead of
 * running with an empty, unsaved store.
 */
function resolveWritableDataDir(preferred: string): { dir: string; fellBack: boolean; reason?: string } {
  const probe = (dir: string): string | null => {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const testFile = path.join(dir, `.write-probe-${process.pid}`);
      fs.writeFileSync(testFile, 'ok');
      fs.unlinkSync(testFile);
      return null;
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      return `${e.code || 'UNKNOWN'}: ${String(e.message || '').slice(0, 160)}`;
    }
  };
  const first = probe(preferred);
  if (!first) return { dir: preferred, fellBack: false };
  const fallback = path.join(os.tmpdir(), 'cryptochat-data');
  const second = probe(fallback);
  if (!second) return { dir: fallback, fellBack: true, reason: first };
  return { dir: preferred, fellBack: false, reason: first };
}

export async function createCryptoChatApp(options: CreateAppOptions = {}): Promise<Express> {
  const preferredDataDir = options.dataDir
    ? path.resolve(options.dataDir)
    : process.env.CRYPTOCHAT_DATA_DIR?.trim()
      ? path.resolve(process.env.CRYPTOCHAT_DATA_DIR.trim())
      : path.resolve(process.cwd(), '.cryptochat-data');
  const dataDirResolution = resolveWritableDataDir(preferredDataDir);
  const DATA_DIR = dataDirResolution.dir;
  if (dataDirResolution.fellBack) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'data_dir_fallback_temp',
        preferred: preferredDataDir,
        using: DATA_DIR,
        warning: 'Data is NOT persistent across restarts. Attach a disk or fix CRYPTOCHAT_DATA_DIR.',
        reason: dataDirResolution.reason,
      })
    );
  }
  const DATA_FILE = path.resolve(DATA_DIR, 'store.json');
  const configuredBackups =
    options.maxBackups ?? Number.parseInt(process.env.CRYPTOCHAT_MAX_BACKUPS || '15', 10);
  const backupManager = new BackupManager(
    DATA_DIR,
    Number.isFinite(configuredBackups) ? configuredBackups : 15
  );
  const idempotencyStore = new IdempotencyStore(10 * 60 * 1000, 1000);
  const otpCircuitBreaker = new CircuitBreaker(4, 30_000);
  const startedAtMs = Date.now();

  function hydrateSecurityConfig(raw?: Partial<SecurityConfig>): SecurityConfig {
    const clampNum = (val: unknown, fallback: number, min: number, max: number) =>
      typeof val === 'number' && Number.isFinite(val)
        ? Math.min(max, Math.max(min, Math.round(val)))
        : fallback;
    return {
      vpnElevatedRiskThreshold: clampNum(
        raw?.vpnElevatedRiskThreshold,
        DEFAULT_SECURITY_CONFIG.vpnElevatedRiskThreshold,
        15,
        85
      ),
      highRiskAlertThreshold: clampNum(
        raw?.highRiskAlertThreshold,
        DEFAULT_SECURITY_CONFIG.highRiskAlertThreshold,
        40,
        100
      ),
      authRateLimitPer15m: clampNum(
        raw?.authRateLimitPer15m,
        DEFAULT_SECURITY_CONFIG.authRateLimitPer15m,
        5,
        200
      ),
      adminMfaRequired:
        typeof raw?.adminMfaRequired === 'boolean'
          ? raw.adminMfaRequired
          : DEFAULT_SECURITY_CONFIG.adminMfaRequired,
      logRetentionDays: clampNum(
        raw?.logRetentionDays,
        DEFAULT_SECURITY_CONFIG.logRetentionDays,
        7,
        3650
      ),
      auditRetentionDays: clampNum(
        raw?.auditRetentionDays,
        DEFAULT_SECURITY_CONFIG.auditRetentionDays,
        30,
        3650
      ),
      allowRegistrationFromVpn:
        typeof raw?.allowRegistrationFromVpn === 'boolean'
          ? raw.allowRegistrationFromVpn
          : DEFAULT_SECURITY_CONFIG.allowRegistrationFromVpn,
    };
  }

  function hydrateStoreShape(parsed: Partial<DataStore>): DataStore {
    return {
      users: Array.isArray(parsed.users)
        ? parsed.users.map((u) => ({
            ...u,
            role: u.role || 'user',
            status: normalizeAccountStatus(u.status),
            theme: u.theme === 'dark' ? 'dark' : 'light',
            authProvider: u.authProvider || 'local',
          }))
        : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      groups: Array.isArray(parsed.groups) ? parsed.groups : [],
      loginEvents: Array.isArray(parsed.loginEvents) ? parsed.loginEvents : [],
      securityEvents: Array.isArray(parsed.securityEvents) ? parsed.securityEvents : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      otpChallenges: Array.isArray(parsed.otpChallenges) ? parsed.otpChallenges : [],
      webauthnCredentials: Array.isArray(parsed.webauthnCredentials)
        ? parsed.webauthnCredentials
        : [],
      feedbacks: Array.isArray(parsed.feedbacks) ? parsed.feedbacks : [],
      securityConfig: hydrateSecurityConfig(parsed.securityConfig),
      academicPasscodeHash: parsed.academicPasscodeHash,
      academicPasscodeSalt: parsed.academicPasscodeSalt,
      adminPasscodeHash: parsed.adminPasscodeHash,
      adminPasscodeSalt: parsed.adminPasscodeSalt,
    };
  }

  // Set when an existing store.json could not be read or parsed. While set we
  // never write over that file, so an empty in-memory store cannot erase data.
  let storeLoadBlocked = false;

  function describeFsError(err: unknown): { code: string; message: string } {
    const e = err as NodeJS.ErrnoException;
    return {
      code: typeof e?.code === 'string' ? e.code : 'UNKNOWN',
      message: typeof e?.message === 'string' ? e.message.slice(0, 200) : '',
    };
  }

  function loadStore(): DataStore {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      backupManager.ensureDir();
    } catch (err) {
      // Data directory missing or not writable (e.g. /var/data without a disk).
      logEvent('error', 'store_dir_unavailable', {
        dataDir: DATA_DIR,
        ...describeFsError(err),
      });
    }
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DataStore;
        return hydrateStoreShape(parsed);
      }
    } catch (err) {
      storeLoadBlocked = fs.existsSync(DATA_FILE);
      logEvent('error', 'store_load_failed', {
        blockedWrites: storeLoadBlocked,
        ...describeFsError(err),
      });
    }
    return hydrateStoreShape({});
  }

  const store: DataStore = loadStore();

  function saveStore() {
    if (storeLoadBlocked) {
      logEvent('error', 'store_save_skipped_load_failed', {});
      return;
    }
    try {
      writeJsonAtomicSync(DATA_FILE, store);
    } catch (err) {
      logEvent('error', 'store_save_failed', describeFsError(err));
    }
  }

  // Secure initial administrator provisioning via backend environment variables only.
  // Passwords are NEVER hardcoded in source code or stored in plaintext.
  function provisionInitialAdminFromEnv() {
    const adminEmail = (process.env.CRYPTOCHAT_ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPlainPassword = process.env.CRYPTOCHAT_ADMIN_PASSWORD || '';
    const adminPasswordHash = (process.env.CRYPTOCHAT_ADMIN_PASSWORD_HASH || '').trim();
    const adminPasswordSalt = (process.env.CRYPTOCHAT_ADMIN_PASSWORD_SALT || '').trim();
    if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      return;
    }

    const existing = store.users.find((u) => u.email === adminEmail && !u.isInteractiveStudyPeer);
    if (existing) {
      if (existing.role !== 'admin') {
        existing.role = 'admin';
        existing.emailVerified = true;
        saveStore();
        logEvent('info', 'admin_role_provisioned_from_env', { userId: existing.id });
      }
      return;
    }

    let hash = '';
    let salt = '';
    let mustChangePassword = false;
    if (adminPasswordHash && adminPasswordSalt) {
      hash = adminPasswordHash;
      salt = adminPasswordSalt;
    } else if (adminPlainPassword.length >= 12) {
      const derived = hashPassword(adminPlainPassword);
      hash = derived.hash;
      salt = derived.salt;
      mustChangePassword = true;
    } else {
      logEvent('warn', 'admin_env_password_missing_or_weak', {
        note: 'Set CRYPTOCHAT_ADMIN_PASSWORD (>=12 chars) or CRYPTOCHAT_ADMIN_PASSWORD_HASH + SALT to provision initial admin.',
      });
      return;
    }

    const baseHandle = adminEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '_').slice(0, 24) || 'admin';
    let username = baseHandle.length >= 3 ? baseHandle : 'cc_admin';
    if (store.users.some((u) => u.username === username)) {
      username = `${username.slice(0, 20)}_admin`;
    }
    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: crypto.randomUUID(),
      fullName: (process.env.CRYPTOCHAT_ADMIN_NAME || 'Platform Administrator').trim().slice(0, 80),
      username,
      email: adminEmail,
      role: 'admin',
      status: 'active',
      theme: 'light',
      passwordHash: hash,
      passwordSalt: salt,
      bio: 'CryptoChat Platform Administrator',
      department: 'Security Operations',
      createdAt: now,
      online: false,
      lastSeenAt: now,
      lastLoginAt: null,
      authProvider: 'local',
      emailVerified: true,
      mustChangePassword,
      riskScore: 0,
      securityAlertsCount: 0,
      publicKeys: {
        ecdhPublicJwk: null,
        ecdsaPublicJwk: null,
        fingerprint: 'ADMIN-OPS-ACCOUNT',
        keyAlgorithm: 'ECDH P-256 / ECDSA P-256',
        rotatedAt: now,
      },
      encryptionSettings: {
        defaultCipher: 'AES-256-GCM',
        keyAgreement: 'ECDH-P256',
        signatureScheme: 'ECDSA-P256',
        autoVerifySignatures: true,
        alertOnKeyChange: true,
        forwardSecrecy: true,
        stripAttachmentMetadata: true,
        keyRotationIntervalDays: 90,
      },
      accountSettings: {
        emailNotifications: true,
        securityAlerts: true,
        desktopNotifications: true,
        compactDensity: false,
        readReceipts: true,
        typingIndicators: true,
      },
    };
    store.users.push(adminUser);
    saveStore();
    logEvent('info', 'initial_admin_provisioned', { userId: adminUser.id });
  }

  provisionInitialAdminFromEnv();

  function recordLoginAttempt(entry: Omit<StoredLoginActivity, 'id'>) {
    store.loginEvents.unshift({
      id: crypto.randomUUID(),
      ...entry,
    });
    if (store.loginEvents.length > 2000) {
      store.loginEvents.length = 2000;
    }
  }

  function recordSecurityEvent(entry: Omit<StoredSecurityEvent, 'id' | 'createdAt'>) {
    store.securityEvents.unshift({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...entry,
    });
    if (store.securityEvents.length > 2000) {
      store.securityEvents.length = 2000;
    }
  }

  function recordAuditLog(entry: Omit<StoredAdminAuditLog, 'id' | 'createdAt' | 'prevHash' | 'entryHash'>) {
    const createdAt = new Date().toISOString();
    const lastHashed = store.auditLogs.find((item) => typeof item.entryHash === 'string' && item.entryHash.length > 0);
    const prevHash = lastHashed?.entryHash || 'GENESIS';
    const entryHash = auditHashChain.computeEntryHash({
      prevHash,
      adminUserId: entry.adminUserId,
      adminUsername: entry.adminUsername,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      summary: entry.summary,
      ipAddress: entry.ipAddress,
      createdAt,
    });
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      createdAt,
      ...entry,
      prevHash,
      entryHash,
    });
    if (store.auditLogs.length > 5000) {
      store.auditLogs.length = 5000;
    }
  }

  function serializeAdminUser(user: StoredUser) {
    const nowMs = Date.now();
    const activeSessionCount = store.sessions.filter(
      (s) => s.userId === user.id && new Date(s.expiresAt).getTime() >= nowMs
    ).length;
    const reportCount = store.reports.filter((r) => r.reportedUserId === user.id).length;
    const userLogins = store.loginEvents.filter(
      (l) => l.userId === user.id || l.identifier === user.username || l.identifier === user.email
    );
    const latestRiskScore = Math.max(
      user.riskScore ?? 0,
      userLogins.length > 0 ? Math.max(...userLogins.slice(0, 10).map((l) => l.riskScore ?? 0)) : 0
    );
    const securityAlertsCount = store.securityEvents.filter((e) => e.userId === user.id).length;
    // Strictly safe operational metadata — never passwords, hashes, tokens, or message content
    return {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      role: user.role || 'user',
      status: normalizeAccountStatus(user.status),
      authProvider: user.authProvider || 'local',
      emailVerified: user.emailVerified !== false,
      department: user.department,
      createdAt: user.createdAt,
      online: user.online,
      lastSeenAt: user.lastSeenAt,
      lastLoginAt: user.lastLoginAt || null,
      suspendedAt: user.suspendedAt || null,
      suspensionReason: user.suspensionReason || null,
      bannedAt: user.bannedAt || null,
      banReason: user.banReason || null,
      registrationIp: user.registrationIp || null,
      registrationApproxLocation: user.registrationApproxLocation || null,
      registrationNetworkType: user.registrationNetworkType || null,
      riskScore: latestRiskScore,
      securityAlertsCount,
      activeSessionCount,
      reportCount,
      keyConfigured: Boolean(user.publicKeys?.ecdhPublicJwk && user.publicKeys?.ecdsaPublicJwk),
    };
  }

  const ipRateBuckets = new Map<string, RateLimitBucket>();
  const accountLocks = new Map<string, LoginLockState>();

  function checkIpRateLimit(
    req: Request,
    res: Response,
    scope: string,
    customLimit?: number
  ): boolean {
    const ip = extractClientIp(req);
    const key = `${scope}:${ip}`;
    const now = Date.now();
    const effectiveLimit =
      customLimit ??
      options.rateLimitMax ??
      store.securityConfig?.authRateLimitPer15m ??
      DEFAULT_SECURITY_CONFIG.authRateLimitPer15m;
    const bucket = ipRateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      ipRateBuckets.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return true;
    }
    if (bucket.count >= effectiveLimit) {
      const retrySecs = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySecs));
      recordSecurityEvent({
        type: 'rate_limit_triggered',
        severity: 'medium',
        userId: null,
        identifier: null,
        ipAddress: ip,
        approxLocation: approximateLocationFromIp(ip, req),
        summary: `Rate limit reached for ${scope} requests from this network address.`,
      });
      saveStore();
      res.status(429).json({ error: 'Too many authentication attempts. Please try again shortly.' });
      return false;
    }
    bucket.count += 1;
    return true;
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';

    const token = bearerToken || cookieToken;
    const authViaCookie = Boolean(!bearerToken && cookieToken);

    if (!token || token.length < 32) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const tokenHash = hashToken(token);
    const session = store.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) {
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
      return;
    }
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      store.sessions = store.sessions.filter((s) => s.id !== session.id);
      saveStore();
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    if (authViaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const providedCsrf = req.headers['x-csrf-token'];
      if (typeof providedCsrf !== 'string' || !providedCsrf || !session.csrfTokenHash) {
        res.status(403).json({ error: 'Invalid or missing CSRF token.' });
        return;
      }
      const providedHashBuf = Buffer.from(hashToken(providedCsrf), 'hex');
      const expectedHashBuf = Buffer.from(session.csrfTokenHash, 'hex');
      if (
        providedHashBuf.length !== expectedHashBuf.length ||
        !crypto.timingSafeEqual(providedHashBuf, expectedHashBuf)
      ) {
        res.status(403).json({ error: 'Invalid or missing CSRF token.' });
        return;
      }
    }

    const user = store.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    if (user.status === 'suspended' || user.status === 'banned') {
      store.sessions = store.sessions.filter((s) => s.userId !== user.id);
      user.online = false;
      saveStore();
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(403).json({
        error:
          user.status === 'banned'
            ? 'This account has been permanently banned by an administrator.'
            : 'This account has been suspended. Contact an administrator for assistance.',
      });
      return;
    }
    session.lastActiveAt = new Date().toISOString();
    user.online = true;
    user.lastSeenAt = session.lastActiveAt;
    req.authUser = user;
    req.authSession = session;
    next();
  }

  function requireAcademicRole(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.authUser || req.authUser.role !== 'academic_reviewer') {
      const ip = extractClientIp(req);
      recordSecurityEvent({
        type: 'unauthorized_access',
        severity: 'medium',
        userId: req.authUser?.id ?? null,
        identifier: req.authUser?.username ?? null,
        ipAddress: ip,
        approxLocation: approximateLocationFromIp(ip, req),
        summary: `Unauthorized request to academic cryptography route ${req.path}.`,
      });
      saveStore();
      res.status(403).json({
        error: 'Access denied. Academic reviewer authorization is required for cryptography tools.',
      });
      return;
    }
    next();
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.authUser || req.authUser.role !== 'admin') {
      const ip = extractClientIp(req);
      recordSecurityEvent({
        type: 'unauthorized_access',
        severity: 'high',
        userId: req.authUser?.id ?? null,
        identifier: req.authUser?.username ?? null,
        ipAddress: ip,
        approxLocation: approximateLocationFromIp(ip, req),
        summary: `Non-administrator account attempted access to ${req.method} ${req.path}.`,
      });
      saveStore();
      res.status(403).json({
        error: 'Access denied. Administrator privileges are required.',
      });
      return;
    }
    if (!req.authSession?.adminMfaVerified) {
      const ip = extractClientIp(req);
      recordSecurityEvent({
        type: 'unauthorized_access',
        severity: 'high',
        userId: req.authUser.id,
        identifier: req.authUser.username,
        ipAddress: ip,
        approxLocation: approximateLocationFromIp(ip, req),
        summary: `Blocked admin route ${req.method} ${req.path} for session without completed admin MFA.`,
      });
      saveStore();
      res.status(403).json({
        error: 'Administrator MFA verification is required. Please sign in through Admin Sign In.',
      });
      return;
    }
    next();
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', isTrustProxyEnabled() ? 1 : false);
  app.use(express.json({ limit: '4mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const wsClientsByUser = new Map<string, Set<WebSocket>>();

  function sendWsToUser(targetUserId: string, event: Record<string, unknown>) {
    const sockets = wsClientsByUser.get(targetUserId);
    if (!sockets || sockets.size === 0) return;
    const payload = JSON.stringify(event);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }

  function broadcastPresence(targetUserId: string, online: boolean, lastSeenAt: string) {
    const relatedIds = new Set<string>();
    for (const link of store.contacts) {
      if (link.peerUserId === targetUserId) relatedIds.add(link.ownerUserId);
      if (link.ownerUserId === targetUserId) relatedIds.add(link.peerUserId);
    }
    for (const group of store.groups) {
      if (group.memberIds.includes(targetUserId)) {
        for (const memberId of group.memberIds) {
          if (memberId !== targetUserId) relatedIds.add(memberId);
        }
      }
    }
    for (const peerId of relatedIds) {
      sendWsToUser(peerId, {
        type: 'presence:update',
        userId: targetUserId,
        online,
        lastSeenAt,
      });
    }
  }

  httpServer.on('upgrade', (req, socket, head) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath !== '/ws') {
      // Allow Vite HMR or other upgrade paths if unhandled? If noServer, destroy only unknown non-vite paths
      if (reqPath.startsWith('/ws')) {
        socket.destroy();
      }
      return;
    }

    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
    const token = bearerToken || cookieToken;
    if (!token || token.length < 32) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const tokenHash = hashToken(token);
    const session = store.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || new Date(session.expiresAt).getTime() < Date.now()) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const authUser = store.users.find((u) => u.id === session.userId);
    if (!authUser || authUser.status === 'suspended' || authUser.status === 'banned') {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, authUser, session);
    });
  });

  wss.on('connection', (ws: WebSocket, authUser: StoredUser) => {
    const userId = authUser.id;
    let userSet = wsClientsByUser.get(userId);
    if (!userSet) {
      userSet = new Set();
      wsClientsByUser.set(userId, userSet);
    }
    userSet.add(ws);

    const now = new Date().toISOString();
    authUser.online = true;
    authUser.lastSeenAt = now;
    broadcastPresence(userId, true, now);

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
        const evType = parsed.type;
        if (evType === 'typing:start' || evType === 'typing:stop') {
          const freshUser = store.users.find((u) => u.id === userId);
          if (!freshUser || freshUser.status === 'suspended' || freshUser.status === 'banned') return;
          if (!freshUser.accountSettings?.typingIndicators) return;

          const isTyping = evType === 'typing:start';
          if (typeof parsed.groupId === 'string' && parsed.groupId) {
            const group = store.groups.find(
              (g) => g.id === parsed.groupId && g.memberIds.includes(userId)
            );
            if (!group) return;
            for (const memberId of group.memberIds) {
              if (memberId !== userId) {
                sendWsToUser(memberId, {
                  type: 'typing:update',
                  scope: 'group',
                  groupId: group.id,
                  userId,
                  userName: freshUser.fullName,
                  typing: isTyping,
                });
              }
            }
          } else if (typeof parsed.peerId === 'string' && parsed.peerId) {
            const hasContact = store.contacts.some(
              (c) => c.ownerUserId === userId && c.peerUserId === parsed.peerId
            );
            if (!hasContact) return;
            sendWsToUser(parsed.peerId, {
              type: 'typing:update',
              scope: 'dm',
              peerId: userId,
              userId,
              userName: freshUser.fullName,
              typing: isTyping,
            });
          }
        } else if (
          evType === 'call:offer' ||
          evType === 'call:answer' ||
          evType === 'call:ice' ||
          evType === 'call:reject' ||
          evType === 'call:end' ||
          evType === 'call:ringing'
        ) {
          const freshUser = store.users.find((u) => u.id === userId);
          if (!freshUser || freshUser.status === 'suspended' || freshUser.status === 'banned') return;
          const peerId = typeof parsed.peerId === 'string' ? parsed.peerId.trim() : '';
          if (!peerId || peerId === userId) return;
          const hasContact = store.contacts.some(
            (c) => c.ownerUserId === userId && c.peerUserId === peerId
          );
          if (!hasContact) return;
          const callId = typeof parsed.callId === 'string' ? parsed.callId.slice(0, 64) : '';
          const mediaMode = parsed.mediaMode === 'video' ? 'video' : 'audio';
          sendWsToUser(peerId, {
            type: evType,
            callId,
            mediaMode,
            fromUserId: userId,
            fromUserName: freshUser.fullName,
            fromAvatarWebp: freshUser.avatarWebp || null,
            sdp: evType === 'call:offer' || evType === 'call:answer' ? parsed.sdp : undefined,
            candidate: evType === 'call:ice' ? parsed.candidate : undefined,
            reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 80) : undefined,
          });
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      const set = wsClientsByUser.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          wsClientsByUser.delete(userId);
          const freshUser = store.users.find((u) => u.id === userId);
          if (freshUser) {
            const leftAt = new Date().toISOString();
            freshUser.online = false;
            freshUser.lastSeenAt = leftAt;
            saveStore();
            broadcastPresence(userId, false, leftAt);
          }
        }
      }
    });
  });

  httpServer.on('close', () => {
    for (const client of wss.clients) {
      client.terminate();
    }
    wss.close();
  });

  app.listen = ((...args: any[]) => (httpServer.listen as any)(...args)) as typeof app.listen;

  // HTTP Security Headers, Timeouts & Strict Origin/Referer Check on State-Changing API Requests
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');

    if (isHttpsRequest(req)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (
      req.path.startsWith('/api/') ||
      /^\/(dashboard|chat|contacts|profile|settings|lab|academic-access|admin|admin-access)(\/|$)/.test(
        req.path
      )
    ) {
      const noStoreValue = 'no-store, no-cache, must-revalidate, private';
      res.setHeader('Cache-Control', noStoreValue);
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const origWriteHead = res.writeHead.bind(res);
      res.writeHead = ((statusCode: number, ...args: any[]) => {
        res.setHeader('Cache-Control', noStoreValue);
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        return origWriteHead(statusCode, ...args);
      }) as typeof res.writeHead;
    }

    if (req.path.startsWith('/api/')) {
      const timeoutTimer = setTimeout(() => {
        if (!res.headersSent) {
          logEvent('warn', 'api_request_timeout', { method: req.method, path: req.path });
          res.status(504).json({ error: 'Request timed out. Please retry.' });
        }
      }, 15_000);
      timeoutTimer.unref();
      res.on('finish', () => clearTimeout(timeoutTimer));
      res.on('close', () => clearTimeout(timeoutTimer));

      const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      const originHeader = req.headers.origin;
      const refererHeader = req.headers.referer;
      const rawForwardedHost = req.headers['x-forwarded-host'];
      const forwardedHost = Array.isArray(rawForwardedHost)
        ? rawForwardedHost[0]
        : rawForwardedHost?.split(',')[0]?.trim();
      const expectedHost = forwardedHost || req.headers.host;

      if (mutating && originHeader) {
        try {
          const originUrl = new URL(originHeader);
          if (expectedHost && originUrl.host !== expectedHost) {
            res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Malformed Origin header.' });
          return;
        }
      } else if (mutating && refererHeader) {
        try {
          const refererUrl = new URL(refererHeader);
          if (expectedHost && refererUrl.host !== expectedHost) {
            res.status(403).json({ error: 'Cross-origin referer rejected.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Malformed Referer header.' });
          return;
        }
      }
    }

    next();
  });

  // Public Health & Readiness Probes (No secrets or PII)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'cryptochat',
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', (_req: Request, res: Response) => {
    try {
      fs.accessSync(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);
      const circuit = otpCircuitBreaker.getState();
      res.json({
        ready: true,
        checks: {
          storage: 'ok',
          websocket: 'ok',
          otpDeliveryCircuit: circuit.state,
          backupsCount: backupManager.listSnapshots().length,
        },
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ready: false,
        checks: { storage: 'unavailable' },
      });
    }
  });

  // Auth: Register (always assigns least-privilege 'user' role)
  app.post('/api/auth/register', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'register')) return;

    const { fullName, username, email, password, publicKeys } = req.body ?? {};
    if (
      typeof fullName !== 'string' ||
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string'
    ) {
      res.status(400).json({ error: 'All registration fields are required.' });
      return;
    }

    const cleanName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUsername)) {
      res.status(400).json({
        error: 'Username must be 3–32 characters using letters, numbers, underscores, or dots.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters long.' });
      return;
    }

    // Prevent public registration from hijacking a reserved administrator email
    const reservedAdminEmail = (process.env.CRYPTOCHAT_ADMIN_EMAIL || '').trim().toLowerCase();
    if (reservedAdminEmail && cleanEmail === reservedAdminEmail) {
      res.status(409).json({
        error: 'Unable to create account with that email or username. Please choose another.',
      });
      return;
    }

    // Unified neutral conflict message to prevent account enumeration
    if (store.users.some((u) => u.email === cleanEmail || u.username === cleanUsername)) {
      res.status(409).json({
        error: 'Unable to create account with that email or username. Please choose another.',
      });
      return;
    }

    let validEcdhJwk: JsonWebKey | null = null;
    let validEcdsaJwk: JsonWebKey | null = null;
    if (publicKeys?.ecdhPublicJwk || publicKeys?.ecdsaPublicJwk) {
      validEcdhJwk = validatePublicEcJwk(publicKeys.ecdhPublicJwk);
      validEcdsaJwk = validatePublicEcJwk(publicKeys.ecdsaPublicJwk);
      if (!validEcdhJwk || !validEcdsaJwk) {
        res.status(400).json({ error: 'Invalid public key parameters submitted.' });
        return;
      }
    }

    const clientIp = extractClientIp(req);
    const rapidRegs = store.users.filter(
      (u) =>
        u.registrationIp === clientIp &&
        Date.now() - new Date(u.createdAt).getTime() < 60 * 60 * 1000
    ).length;
    const intel = ipSecurityService.assessConnection(clientIp, req, {
      rapidRegistrationsFromIp: rapidRegs + 1,
      config: store.securityConfig,
    });

    if (
      store.securityConfig?.allowRegistrationFromVpn === false &&
      (intel.vpnDetected || intel.proxyDetected || intel.torDetected)
    ) {
      recordSecurityEvent({
        type: 'vpn_registration_blocked',
        severity: 'medium',
        userId: null,
        identifier: cleanUsername,
        ipAddress: intel.ipAddress,
        approxLocation: intel.approxLocation,
        summary: `Registration paused for @${cleanUsername} due to active VPN/Proxy/Tor policy.`,
      });
      saveStore();
      res.status(403).json({
        error: 'New registrations from VPN, proxy, or Tor networks are temporarily restricted by administrator policy.',
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const serverFingerprint = computeKeyFingerprintServer(validEcdhJwk, validEcdsaJwk);

    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      fullName: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      role: 'user', // Strictly enforce least-privilege role on self-registration
      status: 'active',
      theme: 'light',
      passwordHash: hash,
      passwordSalt: salt,
      bio: '',
      department: '',
      createdAt: now,
      online: false,
      lastSeenAt: now,
      lastLoginAt: null,
      registrationIp: intel.ipAddress,
      registrationApproxLocation: intel.approxLocation,
      registrationNetworkType: intel.ipType,
      riskScore: intel.riskScore,
      securityAlertsCount: intel.riskLevel === 'low' ? 0 : 1,
      authProvider: 'local',
      publicKeys: {
        ecdhPublicJwk: validEcdhJwk,
        ecdsaPublicJwk: validEcdsaJwk,
        fingerprint: serverFingerprint,
        keyAlgorithm: 'ECDH P-256 / ECDSA P-256',
        rotatedAt: now,
      },
      encryptionSettings: {
        defaultCipher: 'AES-256-GCM',
        keyAgreement: 'ECDH-P256',
        signatureScheme: 'ECDSA-P256',
        autoVerifySignatures: true,
        alertOnKeyChange: true,
        forwardSecrecy: true,
        stripAttachmentMetadata: true,
        keyRotationIntervalDays: 90,
      },
      accountSettings: {
        emailNotifications: true,
        securityAlerts: true,
        desktopNotifications: true,
        compactDensity: false,
        readReceipts: true,
        typingIndicators: true,
      },
    };

    store.users.push(newUser);
    if (intel.vpnDetected || intel.proxyDetected || intel.torDetected || intel.riskLevel !== 'low') {
      recordSecurityEvent({
        type: intel.torDetected
          ? 'tor_network_detected'
          : intel.vpnDetected || intel.proxyDetected
            ? 'vpn_proxy_detected'
            : 'elevated_risk_registration',
        severity: intel.riskLevel === 'high' ? 'high' : 'medium',
        userId: newUser.id,
        identifier: newUser.username,
        ipAddress: intel.ipAddress,
        approxLocation: intel.approxLocation,
        summary: `Account @${newUser.username} registered with risk score ${intel.riskScore} (${intel.riskSignals.join('; ') || intel.ipType}).`,
      });
    }
    saveStore();

    // Scoped single-use passkey enrollment token (10 min TTL).
    // Strictly NOT a session token and NEVER accepted by requireAuth or chat routes.
    const rawEnrollmentToken = crypto.randomBytes(32).toString('base64url');
    passkeyEnrollmentTokens.set(hashToken(rawEnrollmentToken), {
      userId: newUser.id,
      expiresAt: Date.now() + 10 * 60 * 1000,
      used: false,
    });

    // Separate account creation from authentication: do NOT issue a session or cookie on sign-up
    res.status(201).json({
      user: sanitizeUser(newUser),
      message: 'Account created successfully. Please sign in.',
      passkeyEnrollmentToken: rawEnrollmentToken,
      emailVerificationRequired: false,
    });
  });

  const passkeyEnrollmentTokens = new Map<
    string,
    {
      userId: string;
      expiresAt: number;
      used: boolean;
    }
  >();

  const webauthnChallenges = new Map<
    string,
    {
      challenge: string;
      userId: string | null;
      rpId: string;
      purpose: 'register' | 'authenticate';
      enrollmentTokenHash?: string;
      expiresAt: number;
    }
  >();

  function createSessionForUser(
    req: Request,
    res: Response,
    user: StoredUser,
    meta: {
      identifier: string;
      rememberMe?: boolean;
      priorFailures?: number;
      methodLabel: string;
      isAdminSession?: boolean;
      adminMfaVerified?: boolean;
    }
  ): { rawToken: string; csrfToken: string } {
    const ua = parseUserAgent(req.headers['user-agent'] || '');
    const clientIp = extractClientIp(req);
    const now = new Date().toISOString();

    const priorSuccesses = store.loginEvents.filter(
      (ev) => ev.userId === user.id && ev.status === 'success'
    );
    const hasSeenDevice = priorSuccesses.some(
      (ev) => ev.browser === ua.browser && ev.os === ua.os && ev.deviceType === ua.deviceType
    );
    const isNewDevice = priorSuccesses.length > 0 && !hasSeenDevice;
    const latestSuccess = priorSuccesses[0] || null;
    const distinctRecentIps = new Set(
      [clientIp, ...priorSuccesses.slice(0, 12).map((ev) => ev.ipAddress)]
    ).size;

    const previewGeo = ipSecurityService.assessConnection(clientIp, req, {
      config: store.securityConfig,
    });
    const locationChangedOnNewDevice = Boolean(
      isNewDevice && latestSuccess && latestSuccess.approxLocation !== previewGeo.approxLocation
    );
    const intel = ipSecurityService.assessConnection(clientIp, req, {
      priorFailures: meta.priorFailures ?? 0,
      distinctRecentIps,
      locationChanged: locationChangedOnNewDevice,
      config: store.securityConfig,
    });
    const approxLocation = intel.approxLocation;

    const unusualReasons: string[] = [...intel.riskSignals];
    const isUnusual =
      intel.riskLevel !== 'low' ||
      (meta.priorFailures ?? 0) >= 3 ||
      locationChangedOnNewDevice ||
      intel.vpnDetected ||
      intel.proxyDetected ||
      intel.torDetected;

    user.online = true;
    user.lastSeenAt = now;
    user.lastLoginAt = now;
    user.riskScore = Math.max(user.riskScore ?? 0, intel.riskScore);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(32).toString('hex');
    const isAdminSession = Boolean(meta.isAdminSession || user.role === 'admin');
    // Admin sessions expire after 4 hours for security; regular user sessions stay 1 or 30 days.
    const ttlSeconds = isAdminSession ? 4 * 60 * 60 : (meta.rememberMe ? 30 : 1) * 24 * 60 * 60;
    const session: StoredSession = {
      id: crypto.randomUUID(),
      tokenHash: hashToken(rawToken),
      csrfTokenHash: hashToken(csrfToken),
      encryptedCsrfToken: encryptAtRest({ csrfToken }),
      userId: user.id,
      deviceName: ua.deviceName,
      browser: ua.browser,
      os: ua.os,
      ipAddress: clientIp,
      createdAt: now,
      lastActiveAt: now,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      isAdminSession,
      adminMfaVerified: Boolean(meta.adminMfaVerified),
    };

    store.sessions.push(session);
    recordLoginAttempt({
      userId: user.id,
      identifier: meta.identifier,
      username: user.username,
      email: user.email,
      ipAddress: clientIp,
      approxLocation,
      browser: ua.browser,
      os: ua.os,
      deviceType: ua.deviceType,
      status: 'success',
      failureReason: null,
      isNewDevice,
      isUnusual,
      unusualReason: unusualReasons.length > 0 ? unusualReasons.join('; ') : null,
      ipType: intel.ipType,
      isp: intel.isp,
      riskScore: intel.riskScore,
      riskLevel: intel.riskLevel,
      riskSignals: intel.riskSignals,
      vpnDetected: intel.vpnDetected,
      proxyDetected: intel.proxyDetected,
      torDetected: intel.torDetected,
      createdAt: now,
    });

    if (isNewDevice || isUnusual) {
      user.securityAlertsCount = (user.securityAlertsCount ?? 0) + 1;
      recordSecurityEvent({
        type: intel.torDetected
          ? 'tor_network_detected'
          : intel.vpnDetected || intel.proxyDetected
            ? 'vpn_proxy_detected'
            : isUnusual
              ? 'unusual_login_pattern'
              : 'new_device_login',
        severity: intel.riskLevel === 'high' ? 'high' : isUnusual ? 'medium' : 'low',
        userId: user.id,
        identifier: user.username,
        ipAddress: clientIp,
        approxLocation,
        summary: isUnusual
          ? `Risk score ${intel.riskScore} sign-in (${meta.methodLabel}) for @${user.username}: ${unusualReasons.join('; ')}.`
          : `New device detected (${meta.methodLabel}) for @${user.username} (${ua.browser} on ${ua.os}).`,
      });
    }

    saveStore();
    setSessionCookie(req, res, rawToken, ttlSeconds);
    return { rawToken, csrfToken };
  }

  function issueAuthenticatedSession(
    req: Request,
    res: Response,
    user: StoredUser,
    meta: {
      identifier: string;
      rememberMe?: boolean;
      priorFailures?: number;
      methodLabel: string;
      isAdminSession?: boolean;
      adminMfaVerified?: boolean;
    }
  ) {
    const { rawToken, csrfToken } = createSessionForUser(req, res, user, meta);
    res.json({
      token: rawToken,
      csrfToken,
      user: sanitizeUser(user),
      mustChangePassword: Boolean(user.mustChangePassword),
    });
  }

  // Google OAuth 2.0 Popup Flow (no Firebase dependency)
  app.get('/api/auth/google/url', (req: Request, res: Response) => {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error:
          'Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment settings.',
      });
      return;
    }

    const { state, nonce, codeChallenge } = createOAuthState();
    setOAuthStateCookie(req, res, nonce);

    const redirectUri = getGoogleRedirectUri('/auth/callback');
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    res.json({ url: authUrl.toString() });
  });

  const handleGoogleOAuthCallback = async (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const cookieNonce = cookies[OAUTH_STATE_COOKIE_NAME];
    clearOAuthStateCookie(req, res);

    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    if (errorParam) {
      const message =
        errorParam === 'access_denied'
          ? 'Google sign-in was cancelled.'
          : 'Google sign-in could not be completed.';
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, message));
      return;
    }

    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';
    const codeParam = typeof req.query.code === 'string' ? req.query.code : '';
    const verifiedState = consumeOAuthState(stateParam, cookieNonce);
    if (!verifiedState.valid || !verifiedState.codeVerifier || !codeParam) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Google sign-in session expired or invalid. Please try again.'));
      return;
    }

    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Google OAuth credentials are not configured on the server.'));
      return;
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: codeParam,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: getGoogleRedirectUri('/auth/callback'),
          grant_type: 'authorization_code',
          code_verifier: verifiedState.codeVerifier,
        }),
      });
      if (!tokenRes.ok) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Google token exchange failed. Please try again.'));
        return;
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Google did not return an access token.'));
        return;
      }

      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (!profileRes.ok) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Unable to read your Google account profile.'));
        return;
      }
      const profile = (await profileRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      };

      const googleSub = typeof profile.sub === 'string' ? profile.sub.trim() : '';
      const rawEmail = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
      if (!googleSub || !rawEmail || profile.email_verified !== true) {
        res
          .status(403)
          .type('html')
          .send(
            renderOAuthCallbackHtml(false, 'Your Google account email must be verified to sign in.')
          );
        return;
      }

      // Prevent duplicate accounts: match by googleSub first, then by verified email
      let user = store.users.find((u) => !u.isInteractiveStudyPeer && u.googleSub === googleSub);
      if (!user) {
        const matchedByEmail = store.users.find(
          (u) => !u.isInteractiveStudyPeer && u.email === rawEmail
        );
        if (matchedByEmail) {
          if (matchedByEmail.googleSub && matchedByEmail.googleSub !== googleSub) {
            res
              .status(409)
              .type('html')
              .send(
                renderOAuthCallbackHtml(false, 'This email is already linked to another Google account.')
              );
            return;
          }
          matchedByEmail.googleSub = googleSub;
          matchedByEmail.emailVerified = true;
          user = matchedByEmail;
        }
      }

      if (user && (user.status === 'suspended' || user.status === 'banned')) {
        const clientIp = extractClientIp(req);
        const blockedLabel = user.status === 'banned' ? 'banned' : 'suspended';
        recordSecurityEvent({
          type: user.status === 'banned' ? 'banned_login_attempt' : 'suspended_login_attempt',
          severity: user.status === 'banned' ? 'high' : 'medium',
          userId: user.id,
          identifier: user.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Blocked Google sign-in attempt for ${blockedLabel} account @${user.username}.`,
        });
        saveStore();
        res
          .status(403)
          .type('html')
          .send(
            renderOAuthCallbackHtml(
              false,
              user.status === 'banned'
                ? 'This account has been permanently banned by an administrator.'
                : 'This account has been suspended. Contact an administrator for assistance.'
            )
          );
        return;
      }

      if (!user) {
        const regIp = extractClientIp(req);
        const regIntel = ipSecurityService.assessConnection(regIp, req, {
          config: store.securityConfig,
        });
        const baseSlug =
          rawEmail
            .split('@')[0]
            .replace(/[^a-z0-9_.-]/g, '')
            .slice(0, 20) || 'user';
        let candidateUsername = baseSlug.length >= 3 ? baseSlug : `${baseSlug}_cc`;
        while (store.users.some((u) => u.username === candidateUsername)) {
          candidateUsername = `${baseSlug.slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`;
        }
        const now = new Date().toISOString();
        const displayName =
          typeof profile.name === 'string' && profile.name.trim().length >= 2
            ? profile.name.trim().slice(0, 80)
            : candidateUsername;

        user = {
          id: crypto.randomUUID(),
          fullName: displayName,
          username: candidateUsername,
          email: rawEmail,
          role: 'user',
          status: 'active',
          theme: 'light',
          passwordHash: '',
          passwordSalt: '',
          authProvider: 'google',
          googleSub,
          emailVerified: true,
          bio: '',
          department: '',
          createdAt: now,
          online: true,
          lastSeenAt: now,
          lastLoginAt: now,
          registrationIp: regIntel.ipAddress,
          registrationApproxLocation: regIntel.approxLocation,
          registrationNetworkType: regIntel.ipType,
          riskScore: regIntel.riskScore,
          securityAlertsCount: regIntel.riskLevel === 'low' ? 0 : 1,
          publicKeys: {
            ecdhPublicJwk: null,
            ecdsaPublicJwk: null,
            fingerprint: computeKeyFingerprintServer(null, null),
            keyAlgorithm: 'ECDH P-256 / ECDSA P-256',
            rotatedAt: now,
          },
          encryptionSettings: {
            defaultCipher: 'AES-256-GCM',
            keyAgreement: 'ECDH-P256',
            signatureScheme: 'ECDSA-P256',
            autoVerifySignatures: true,
            alertOnKeyChange: true,
            forwardSecrecy: true,
            stripAttachmentMetadata: true,
            keyRotationIntervalDays: 90,
          },
          accountSettings: {
            emailNotifications: true,
            securityAlerts: true,
            desktopNotifications: true,
            compactDensity: false,
            readReceipts: true,
            typingIndicators: true,
          },
        };
        store.users.push(user);
      }

      createSessionForUser(req, res, user, {
        identifier: user.email,
        rememberMe: true,
        methodLabel: 'Google Account',
      });
      res.status(200).type('html').send(renderOAuthCallbackHtml(true));
    } catch {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Google sign-in failed unexpectedly. Please try again.'));
    }
  };

  app.get('/auth/callback', handleGoogleOAuthCallback);
  app.get('/auth/callback/', handleGoogleOAuthCallback);

  async function dispatchOtpChallenge(params: {
    userId: string;
    email: string;
    challengeId: string;
    code: string;
  }): Promise<{ delivered: boolean; deliveryChannel: 'callback' | 'webhook' | 'resend' | 'unconfigured' }> {
    if (options.onOtpDispatched) {
      await options.onOtpDispatched(params);
      return { delivered: true, deliveryChannel: 'callback' };
    }
    const webhookUrl = process.env.OTP_WEBHOOK_URL?.trim();
    if (webhookUrl) {
      await otpCircuitBreaker.execute(() =>
        withRetry(async () => {
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: params.email,
              subject: 'Your CryptoChat sign-in verification code',
              code: params.code,
              expiresInMinutes: 5,
            }),
            signal: AbortSignal.timeout(5000),
          });
          if (!resp.ok) {
            throw new Error(`OTP webhook status ${resp.status}`);
          }
        })
      );
      return { delivered: true, deliveryChannel: 'webhook' };
    }
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (resendKey) {
      const fromEmail = process.env.OTP_FROM_EMAIL?.trim() || 'CryptoChat Security <onboarding@resend.dev>';
      await otpCircuitBreaker.execute(() =>
        withRetry(async () => {
          const resp = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${resendKey}`,
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [params.email],
              subject: 'CryptoChat Two-Step Verification Code',
              text: `Your CryptoChat verification code is ${params.code}. It expires in 5 minutes. If you did not attempt to sign in, ignore this message.`,
            }),
            signal: AbortSignal.timeout(5000),
          });
          if (!resp.ok) {
            throw new Error(`Resend status ${resp.status}`);
          }
        })
      );
      return { delivered: true, deliveryChannel: 'resend' };
    }

    logEvent('warn', 'otp_provider_unconfigured', { userId: params.userId });
    return { delivered: false, deliveryChannel: 'unconfigured' };
  }

  // Auth: Step 1 of Password Login -> Validates password & issues 2-step scrypt-hashed OTP challenge
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'login')) return;

    const { identifier, password, rememberMe } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username or email and password are required.' });
      return;
    }

    const cleanIdentifier = identifier.trim().toLowerCase().slice(0, 120);
    const ua = parseUserAgent(req.headers['user-agent'] || '');
    const clientIp = extractClientIp(req);
    const approxLocation = approximateLocationFromIp(clientIp, req);
    const now = new Date().toISOString();

    const lockState = accountLocks.get(cleanIdentifier);
    if (lockState && lockState.lockedUntil > Date.now()) {
      const retrySecs = Math.max(1, Math.ceil((lockState.lockedUntil - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retrySecs));
      recordLoginAttempt({
        userId: null,
        identifier: cleanIdentifier,
        username: null,
        email: null,
        ipAddress: clientIp,
        approxLocation,
        browser: ua.browser,
        os: ua.os,
        deviceType: ua.deviceType,
        status: 'failed',
        failureReason: 'account_locked',
        isNewDevice: false,
        isUnusual: true,
        unusualReason: 'Attempt during active temporary sign-in lockout',
        createdAt: now,
      });
      recordSecurityEvent({
        type: 'repeated_auth_failure',
        severity: 'high',
        userId: null,
        identifier: cleanIdentifier,
        ipAddress: clientIp,
        approxLocation,
        summary: `Repeated sign-in attempt during lockout window for "${cleanIdentifier}".`,
      });
      saveStore();
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Please wait before trying again.',
      });
      return;
    }

    const user = store.users.find(
      (u) =>
        !u.isInteractiveStudyPeer &&
        (u.email === cleanIdentifier || u.username === cleanIdentifier)
    );

    if (!user) {
      dummyPasswordWork(password);
      const nextFailures = (lockState?.failures ?? 0) + 1;
      const lockedNow = nextFailures >= 5;
      accountLocks.set(cleanIdentifier, {
        failures: nextFailures,
        lockedUntil: lockedNow ? Date.now() + 15 * 60 * 1000 : 0,
      });
      recordLoginAttempt({
        userId: null,
        identifier: cleanIdentifier,
        username: null,
        email: null,
        ipAddress: clientIp,
        approxLocation,
        browser: ua.browser,
        os: ua.os,
        deviceType: ua.deviceType,
        status: 'failed',
        failureReason: 'invalid_credentials',
        isNewDevice: false,
        isUnusual: nextFailures >= 3,
        unusualReason: nextFailures >= 3 ? `${nextFailures} consecutive failed attempts` : null,
        createdAt: now,
      });
      recordSecurityEvent({
        type: nextFailures >= 3 ? 'repeated_auth_failure' : 'failed_login',
        severity: lockedNow ? 'high' : nextFailures >= 3 ? 'medium' : 'low',
        userId: null,
        identifier: cleanIdentifier,
        ipAddress: clientIp,
        approxLocation,
        summary: lockedNow
          ? `Account identifier "${cleanIdentifier}" reached 5 failed sign-in attempts and was temporarily locked.`
          : `Failed sign-in attempt for "${cleanIdentifier}".`,
      });
      saveStore();
      res.status(401).json({ error: 'Invalid credentials. Check your username/email and password.' });
      return;
    }

    if (!user.passwordHash || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      const nextFailures = (lockState?.failures ?? 0) + 1;
      const lockedNow = nextFailures >= 5;
      accountLocks.set(cleanIdentifier, {
        failures: nextFailures,
        lockedUntil: lockedNow ? Date.now() + 15 * 60 * 1000 : 0,
      });
      recordLoginAttempt({
        userId: user.id,
        identifier: cleanIdentifier,
        username: user.username,
        email: user.email,
        ipAddress: clientIp,
        approxLocation,
        browser: ua.browser,
        os: ua.os,
        deviceType: ua.deviceType,
        status: 'failed',
        failureReason: 'invalid_password',
        isNewDevice: false,
        isUnusual: nextFailures >= 3,
        unusualReason: nextFailures >= 3 ? `${nextFailures} consecutive failed attempts` : null,
        createdAt: now,
      });
      recordSecurityEvent({
        type: nextFailures >= 3 ? 'repeated_auth_failure' : 'failed_login',
        severity: lockedNow ? 'high' : nextFailures >= 3 ? 'medium' : 'low',
        userId: user.id,
        identifier: user.username,
        ipAddress: clientIp,
        approxLocation,
        summary: lockedNow
          ? `User @${user.username} reached 5 failed sign-in attempts and triggered a temporary lockout.`
          : `Failed password check for @${user.username}.`,
      });
      saveStore();
      res.status(401).json({ error: 'Invalid credentials. Check your username/email and password.' });
      return;
    }

    if (user.status === 'suspended' || user.status === 'banned') {
      const blockedIntel = ipSecurityService.assessConnection(clientIp, req, {
        config: store.securityConfig,
      });
      const isBanned = user.status === 'banned';
      recordLoginAttempt({
        userId: user.id,
        identifier: cleanIdentifier,
        username: user.username,
        email: user.email,
        ipAddress: clientIp,
        approxLocation: blockedIntel.approxLocation,
        browser: ua.browser,
        os: ua.os,
        deviceType: ua.deviceType,
        status: 'failed',
        failureReason: isBanned ? 'account_banned' : 'account_suspended',
        isNewDevice: false,
        isUnusual: true,
        unusualReason: isBanned ? 'Sign-in attempt on banned account' : 'Sign-in attempt on suspended account',
        ipType: blockedIntel.ipType,
        isp: blockedIntel.isp,
        riskScore: Math.max(blockedIntel.riskScore, isBanned ? 85 : 55),
        riskLevel: isBanned ? 'high' : 'medium',
        riskSignals: blockedIntel.riskSignals,
        vpnDetected: blockedIntel.vpnDetected,
        proxyDetected: blockedIntel.proxyDetected,
        torDetected: blockedIntel.torDetected,
        createdAt: now,
      });
      recordSecurityEvent({
        type: isBanned ? 'banned_login_attempt' : 'suspended_login_attempt',
        severity: isBanned ? 'high' : 'medium',
        userId: user.id,
        identifier: user.username,
        ipAddress: clientIp,
        approxLocation: blockedIntel.approxLocation,
        summary: `Blocked sign-in attempt for ${isBanned ? 'banned' : 'suspended'} account @${user.username}.`,
      });
      saveStore();
      res.status(403).json({
        error: isBanned
          ? 'This account has been permanently banned by an administrator.'
          : 'This account has been suspended. Contact an administrator for assistance.',
      });
      return;
    }

    accountLocks.delete(cleanIdentifier);

    // Invalidate any prior unconsumed OTP challenges for this user
    store.otpChallenges = (store.otpChallenges || []).map((c) =>
      c.userId === user.id && !c.consumed ? { ...c, consumed: true } : c
    );

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = hashPassword(otpCode);
    const challengeId = crypto.randomUUID();
    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + 5 * 60 * 1000).toISOString();
    const resendAvailableAt = new Date(nowMs + 60 * 1000).toISOString();
    const maskedDestination = maskEmailAddress(user.email);

    const challenge: StoredOtpChallenge = {
      id: challengeId,
      userId: user.id,
      identifier: cleanIdentifier,
      email: user.email,
      maskedDestination,
      codeHash,
      codeSalt,
      attempts: 0,
      maxAttempts: 5,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt,
      resendAvailableAt,
      consumed: false,
      rememberMe: Boolean(rememberMe),
      priorFailures: lockState?.failures ?? 0,
      ipAddress: clientIp,
      browser: ua.browser,
      os: ua.os,
      deviceType: ua.deviceType,
    };

    try {
      const dispatchResult = await dispatchOtpChallenge({
        userId: user.id,
        email: user.email,
        challengeId,
        code: otpCode,
      });

      if (!dispatchResult.delivered && process.env.NODE_ENV === 'production') {
        res.status(503).json({
          error:
            'Verification code email delivery is unavailable until RESEND_API_KEY or OTP_WEBHOOK_URL is configured.',
        });
        return;
      }

      store.otpChallenges.push(challenge);
      if (store.otpChallenges.length > 500) {
        store.otpChallenges = store.otpChallenges.slice(-500);
      }
      saveStore();

      res.json({
        requiresOtp: true,
        challengeId: challenge.id,
        maskedDestination,
        expiresInSeconds: 300,
        resendCooldownSeconds: 60,
        deliveryConfigured: dispatchResult.delivered,
      });
    } catch {
      res.status(503).json({
        error: 'Unable to dispatch verification code right now. Please try again shortly.',
      });
    }
  });

  // Auth: Step 2 -> Verify 6-digit OTP & create authenticated session
  app.post('/api/auth/otp/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'otp-verify')) return;

    const { challengeId, code } = req.body ?? {};
    if (typeof challengeId !== 'string' || typeof code !== 'string') {
      res.status(400).json({ error: 'Verification challenge and 6-digit code are required.' });
      return;
    }

    const cleanCode = code.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    const challenge = (store.otpChallenges || []).find((c) => c.id === challengeId);
    if (!challenge || challenge.consumed) {
      res.status(401).json({ error: 'Invalid or expired verification code.' });
      return;
    }
    if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
      challenge.consumed = true;
      saveStore();
      res.status(401).json({ error: 'Invalid or expired verification code.' });
      return;
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      challenge.consumed = true;
      saveStore();
      res.status(429).json({
        error: 'Too many incorrect verification attempts. Please sign in again.',
      });
      return;
    }

    if (!verifyPassword(cleanCode, challenge.codeHash, challenge.codeSalt)) {
      challenge.attempts += 1;
      const exhausted = challenge.attempts >= challenge.maxAttempts;
      if (exhausted) {
        challenge.consumed = true;
        const clientIp = extractClientIp(req);
        recordSecurityEvent({
          type: 'otp_verification_failed',
          severity: 'high',
          userId: challenge.userId,
          identifier: challenge.identifier,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Verification challenge locked after ${challenge.maxAttempts} wrong OTP codes for "${challenge.identifier}".`,
        });
      }
      saveStore();
      res.status(exhausted ? 429 : 401).json({
        error: exhausted
          ? 'Too many incorrect verification attempts. Please sign in again.'
          : 'Invalid or expired verification code.',
      });
      return;
    }

    const user = store.users.find((u) => u.id === challenge.userId);
    if (!user || user.status === 'suspended' || user.status === 'banned') {
      challenge.consumed = true;
      saveStore();
      res.status(403).json({
        error:
          user?.status === 'banned'
            ? 'This account has been permanently banned.'
            : 'This account has been suspended or is no longer available.',
      });
      return;
    }

    challenge.consumed = true;
    issueAuthenticatedSession(req, res, user, {
      identifier: challenge.identifier,
      rememberMe: user.role === 'admin' ? false : challenge.rememberMe,
      priorFailures: challenge.priorFailures ?? 0,
      methodLabel: 'Password + 2-Step OTP',
      isAdminSession: user.role === 'admin',
      adminMfaVerified: user.role === 'admin',
    });
  });

  // Auth: Resend OTP with 60s cooldown & prior code invalidation
  app.post('/api/auth/otp/resend', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'otp-resend')) return;

    const { challengeId } = req.body ?? {};
    if (typeof challengeId !== 'string' || !challengeId.trim()) {
      res.status(400).json({ error: 'Verification challenge ID is required.' });
      return;
    }

    const prevChallenge = (store.otpChallenges || []).find((c) => c.id === challengeId.trim());
    if (!prevChallenge || prevChallenge.consumed) {
      res.status(404).json({ error: 'Verification session is no longer active. Please sign in again.' });
      return;
    }

    const nowMs = Date.now();
    const waitMs = new Date(prevChallenge.resendAvailableAt).getTime() - nowMs;
    if (waitMs > 0) {
      const waitSecs = Math.ceil(waitMs / 1000);
      res.setHeader('Retry-After', String(waitSecs));
      res.status(429).json({
        error: `Please wait ${waitSecs} seconds before requesting another code.`,
      });
      return;
    }

    const user = store.users.find(
      (u) => u.id === prevChallenge.userId && u.status !== 'suspended' && u.status !== 'banned'
    );
    if (!user) {
      res.status(403).json({ error: 'Account unavailable.' });
      return;
    }

    // Strictly invalidate previous challenge & generate fresh CSPRNG OTP
    prevChallenge.consumed = true;
    const newCode = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = hashPassword(newCode);
    const nextChallengeId = crypto.randomUUID();
    const nextChallenge: StoredOtpChallenge = {
      ...prevChallenge,
      id: nextChallengeId,
      codeHash,
      codeSalt,
      attempts: 0,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
      resendAvailableAt: new Date(nowMs + 60 * 1000).toISOString(),
      consumed: false,
    };

    try {
      const dispatchResult = await dispatchOtpChallenge({
        userId: user.id,
        email: user.email,
        challengeId: nextChallengeId,
        code: newCode,
      });
      if (!dispatchResult.delivered && process.env.NODE_ENV === 'production') {
        res.status(503).json({ error: 'Email delivery service is unavailable.' });
        return;
      }
      store.otpChallenges = [...(store.otpChallenges || []), nextChallenge].slice(-500);
      saveStore();
      res.json({
        challengeId: nextChallenge.id,
        maskedDestination: nextChallenge.maskedDestination,
        expiresInSeconds: 300,
        resendCooldownSeconds: 60,
        deliveryConfigured: dispatchResult.delivered,
      });
    } catch {
      res.status(503).json({ error: 'Unable to resend verification code right now.' });
    }
  });

  // WebAuthn / Face ID Passkey Registration & Verification
  function normalizeHostname(raw: string): string {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return 'localhost';
    if (trimmed.startsWith('[')) {
      const end = trimmed.indexOf(']');
      return end > 1 ? trimmed.slice(1, end) : 'localhost';
    }
    const hostOnly = trimmed.split(':')[0].replace(/\.$/, '');
    return /^[a-z0-9.-]+$/.test(hostOnly) ? hostOnly : 'localhost';
  }

  function getRpIdForRequest(req: Request): string {
    const explicitRpId = (process.env.CRYPTOCHAT_WEBAUTHN_RP_ID || '').trim();
    if (explicitRpId) {
      return normalizeHostname(explicitRpId);
    }
    const trustProxy = isTrustProxyEnabled();
    const rawHost = (
      (trustProxy ? (req.headers['x-forwarded-host'] as string) : '') ||
      req.headers.host ||
      'localhost'
    )
      .split(',')[0]
      .trim();
    return normalizeHostname(rawHost);
  }

  function isAllowedWebAuthnOrigin(origin: string | undefined, rpId: string): boolean {
    if (!origin || typeof origin !== 'string') return false;
    try {
      const parsed = new URL(origin);
      const originHost = normalizeHostname(parsed.hostname);
      const isLocal = originHost === 'localhost' || originHost === '127.0.0.1' || originHost === '::1';
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
        return false;
      }
      return originHost === rpId;
    } catch {
      return false;
    }
  }

  function resolveEnrollmentAuth(
    req: Request
  ): { user: StoredUser; enrollmentTokenHash?: string } | null {
    // 1. Check active authenticated session cookie first (with CSRF validation)
    const cookies = parseCookies(req.headers.cookie);
    const sessionToken = cookies[SESSION_COOKIE_NAME] || '';
    if (sessionToken.length >= 32) {
      const session = store.sessions.find((s) => s.tokenHash === hashToken(sessionToken));
      if (session && new Date(session.expiresAt).getTime() >= Date.now()) {
        const csrfHeader = String(req.headers['x-csrf-token'] || '');
        if (csrfHeader && hashToken(csrfHeader) === session.csrfTokenHash) {
          const user = store.users.find(
            (u) =>
              u.id === session.userId &&
              !u.isInteractiveStudyPeer &&
              u.status !== 'suspended' &&
              u.status !== 'banned'
          );
          if (user) return { user };
        }
      }
    }

    // 2. Fallback: scoped single-use post-signup enrollment token (NEVER valid as a chat session)
    const rawEnroll = String(req.headers['x-enrollment-token'] || '').trim();
    if (rawEnroll.length >= 32) {
      const tokenHash = hashToken(rawEnroll);
      const entry = passkeyEnrollmentTokens.get(tokenHash);
      if (entry && !entry.used && entry.expiresAt > Date.now()) {
        const user = store.users.find(
          (u) =>
            u.id === entry.userId &&
            !u.isInteractiveStudyPeer &&
            u.status !== 'suspended' &&
            u.status !== 'banned'
        );
        if (user) return { user, enrollmentTokenHash: tokenHash };
      }
    }

    return null;
  }

  app.get('/api/auth/webauthn/credentials', requireAuth, (req: AuthedRequest, res: Response) => {
    const creds = (store.webauthnCredentials || [])
      .filter((c) => c.userId === req.authUser!.id)
      .map((c) => ({
        id: c.id,
        credentialId: c.credentialId,
        deviceLabel: c.deviceLabel,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
      }));
    res.json({ credentials: creds });
  });

  app.patch('/api/auth/webauthn/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const existing = (store.webauthnCredentials || []).find(
      (c) => c.id === req.params.id && c.userId === req.authUser!.id
    );
    if (!existing) {
      res.status(404).json({ error: 'Biometric credential not found.' });
      return;
    }
    const rawLabel = typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim() : '';
    if (rawLabel.length < 1 || rawLabel.length > 60) {
      res.status(400).json({ error: 'Passkey name must be between 1 and 60 characters.' });
      return;
    }
    existing.deviceLabel = rawLabel;
    recordSecurityEvent({
      type: 'passkey_renamed',
      severity: 'low',
      userId: req.authUser!.id,
      identifier: req.authUser!.username,
      ipAddress: extractClientIp(req),
      approxLocation: 'Account settings',
      summary: `Passkey renamed to "${rawLabel}".`,
    });
    saveStore();
    res.json({
      credential: {
        id: existing.id,
        credentialId: existing.credentialId,
        deviceLabel: existing.deviceLabel,
        createdAt: existing.createdAt,
        lastUsedAt: existing.lastUsedAt,
      },
    });
  });

  app.delete('/api/auth/webauthn/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const existing = (store.webauthnCredentials || []).find(
      (c) => c.id === req.params.id && c.userId === req.authUser!.id
    );
    if (!existing) {
      res.status(404).json({ error: 'Biometric credential not found.' });
      return;
    }
    store.webauthnCredentials = (store.webauthnCredentials || []).filter(
      (c) => c.id !== existing.id
    );
    recordSecurityEvent({
      type: 'passkey_removed',
      severity: 'low',
      userId: req.authUser!.id,
      identifier: req.authUser!.username,
      ipAddress: extractClientIp(req),
      approxLocation: 'Account settings',
      summary: `Passkey "${existing.deviceLabel}" was removed from the account.`,
    });
    saveStore();
    res.json({ ok: true });
  });

  app.post('/api/auth/webauthn/register/options', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'webauthn-options')) return;
    const authCtx = resolveEnrollmentAuth(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Please sign in or restart account setup to enroll a passkey.' });
      return;
    }
    const { user, enrollmentTokenHash } = authCtx;
    const rpId = getRpIdForRequest(req);
    const challenge = crypto.randomBytes(32).toString('base64url');
    const challengeId = crypto.randomUUID();
    webauthnChallenges.set(challengeId, {
      challenge,
      userId: user.id,
      rpId,
      purpose: 'register',
      enrollmentTokenHash,
      expiresAt: Date.now() + 2 * 60 * 1000,
    });

    const excludeCredentials = (store.webauthnCredentials || [])
      .filter((c) => c.userId === user.id)
      .map((c) => ({ id: c.credentialId, type: 'public-key' }));

    res.json({
      challengeId,
      publicKey: {
        challenge,
        rp: { name: 'CryptoChat', id: rpId },
        user: {
          id: Buffer.from(user.id, 'utf8').toString('base64url'),
          name: user.email,
          displayName: user.fullName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256 (Face ID / Touch ID / Android / modern keys)
          { type: 'public-key', alg: -257 }, // RS256 (Windows Hello / legacy hardware keys)
        ],
        timeout: 60000,
        attestation: 'none',
        authenticatorSelection: {
          userVerification: 'preferred',
          residentKey: 'preferred',
        },
        excludeCredentials,
      },
    });
  });

  app.post('/api/auth/webauthn/register/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'webauthn-verify')) return;
    const authCtx = resolveEnrollmentAuth(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Please sign in or restart account setup to enroll a passkey.' });
      return;
    }
    const { user, enrollmentTokenHash } = authCtx;
    const { challengeId, credentialId, clientDataJSON, authData, publicKeySpkiBase64, deviceLabel } =
      req.body ?? {};
    if (
      typeof challengeId !== 'string' ||
      typeof credentialId !== 'string' ||
      typeof clientDataJSON !== 'string' ||
      typeof authData !== 'string' ||
      typeof publicKeySpkiBase64 !== 'string'
    ) {
      res.status(400).json({ error: 'Complete passkey registration payload is required.' });
      return;
    }

    const challengeEntry = webauthnChallenges.get(challengeId);
    webauthnChallenges.delete(challengeId);
    if (
      !challengeEntry ||
      challengeEntry.purpose !== 'register' ||
      challengeEntry.userId !== user.id ||
      challengeEntry.expiresAt <= Date.now()
    ) {
      res.status(400).json({ error: 'Passkey setup challenge expired. Please try again.' });
      return;
    }
    if (
      challengeEntry.enrollmentTokenHash &&
      challengeEntry.enrollmentTokenHash !== enrollmentTokenHash
    ) {
      res.status(401).json({ error: 'Passkey setup token mismatch. Please try again.' });
      return;
    }

    try {
      const clientData = JSON.parse(
        Buffer.from(clientDataJSON, 'base64url').toString('utf8')
      ) as { type?: string; challenge?: string; origin?: string };
      if (
        clientData.type !== 'webauthn.create' ||
        clientData.challenge !== challengeEntry.challenge
      ) {
        res.status(400).json({ error: 'Passkey challenge verification failed. Please try again.' });
        return;
      }
      if (!isAllowedWebAuthnOrigin(clientData.origin, challengeEntry.rpId)) {
        res.status(400).json({ error: 'Passkey origin verification failed for this domain.' });
        return;
      }

      const authDataBuf = Buffer.from(authData, 'base64url');
      if (authDataBuf.byteLength < 37) {
        res.status(400).json({ error: 'Malformed passkey authenticator data.' });
        return;
      }
      const expectedRpHash = crypto.createHash('sha256').update(challengeEntry.rpId).digest();
      if (!crypto.timingSafeEqual(authDataBuf.subarray(0, 32), expectedRpHash)) {
        res.status(400).json({ error: 'Passkey domain hash verification failed.' });
        return;
      }
      const flags = authDataBuf[32];
      if ((flags & 0x01) === 0) {
        res.status(400).json({ error: 'User presence confirmation is required.' });
        return;
      }

      const keyObj = crypto.createPublicKey({
        key: Buffer.from(publicKeySpkiBase64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      if (keyObj.asymmetricKeyType !== 'ec' && keyObj.asymmetricKeyType !== 'rsa') {
        res.status(400).json({ error: 'Only ES256 and RS256 passkey credentials are supported.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Malformed passkey public key or registration data.' });
      return;
    }

    const cleanCredId = credentialId.trim();
    if (!/^[A-Za-z0-9_-]{16,512}$/.test(cleanCredId)) {
      res.status(400).json({ error: 'Invalid credential identifier.' });
      return;
    }
    const existing = (store.webauthnCredentials || []).some(
      (c) => c.credentialId === cleanCredId
    );
    if (existing) {
      res.status(409).json({ error: 'This passkey is already registered.' });
      return;
    }

    const ua = parseUserAgent(req.headers['user-agent'] || '');
    const record: StoredWebAuthnCredential = {
      id: crypto.randomUUID(),
      userId: user.id,
      credentialId: cleanCredId,
      publicKeySpkiBase64: publicKeySpkiBase64.trim(),
      signCount: 0,
      deviceLabel:
        typeof deviceLabel === 'string' && deviceLabel.trim()
          ? deviceLabel.trim().slice(0, 60)
          : `Face ID / Passkey (${ua.os})`,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    store.webauthnCredentials = [...(store.webauthnCredentials || []), record];

    // Consume single-use enrollment token after successful registration
    if (enrollmentTokenHash) {
      const tokenEntry = passkeyEnrollmentTokens.get(enrollmentTokenHash);
      if (tokenEntry) tokenEntry.used = true;
      passkeyEnrollmentTokens.delete(enrollmentTokenHash);
    }

    recordSecurityEvent({
      type: 'passkey_registered',
      severity: 'low',
      userId: user.id,
      identifier: user.username,
      ipAddress: extractClientIp(req),
      approxLocation: enrollmentTokenHash ? 'Account setup' : 'Account settings',
      summary: `Passkey "${record.deviceLabel}" was registered.`,
    });
    saveStore();

    res.status(201).json({
      credential: {
        id: record.id,
        credentialId: record.credentialId,
        deviceLabel: record.deviceLabel,
        createdAt: record.createdAt,
        lastUsedAt: record.lastUsedAt,
      },
    });
  });

  app.post('/api/auth/webauthn/auth/options', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'webauthn-options')) return;

    const identifier =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim().toLowerCase()
        : '';
    const rpId = getRpIdForRequest(req);
    const challenge = crypto.randomBytes(32).toString('base64url');
    const challengeId = crypto.randomUUID();

    let targetUserId: string | null = null;
    if (identifier) {
      const matched = store.users.find(
        (u) => !u.isInteractiveStudyPeer && (u.email === identifier || u.username === identifier)
      );
      if (matched) targetUserId = matched.id;
    } else {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME] || '';
      if (token.length >= 32) {
        const s = store.sessions.find((x) => x.tokenHash === hashToken(token));
        if (s) targetUserId = s.userId;
      }
    }

    webauthnChallenges.set(challengeId, {
      challenge,
      userId: targetUserId,
      rpId,
      purpose: 'authenticate',
      expiresAt: Date.now() + 2 * 60 * 1000,
    });

    const allowCredentials = targetUserId
      ? (store.webauthnCredentials || [])
          .filter((c) => c.userId === targetUserId)
          .map((c) => ({ id: c.credentialId, type: 'public-key' }))
      : [];

    res.json({
      challengeId,
      publicKey: {
        challenge,
        rpId,
        timeout: 60000,
        userVerification: 'preferred',
        allowCredentials,
      },
    });
  });

  app.post('/api/auth/webauthn/auth/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'webauthn-verify')) return;

    const { challengeId, credentialId, clientDataJSON, authenticatorData, signature } =
      req.body ?? {};
    if (
      typeof challengeId !== 'string' ||
      typeof credentialId !== 'string' ||
      typeof clientDataJSON !== 'string' ||
      typeof authenticatorData !== 'string' ||
      typeof signature !== 'string'
    ) {
      res.status(400).json({ error: 'Complete passkey verification data is required.' });
      return;
    }

    const challengeEntry = webauthnChallenges.get(challengeId);
    webauthnChallenges.delete(challengeId);
    if (
      !challengeEntry ||
      challengeEntry.purpose !== 'authenticate' ||
      challengeEntry.expiresAt <= Date.now()
    ) {
      res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
      return;
    }

    const cred = (store.webauthnCredentials || []).find(
      (c) => c.credentialId === credentialId.trim()
    );
    if (!cred) {
      res.status(401).json({ error: 'No matching passkey was found for this account.' });
      return;
    }
    if (challengeEntry.userId && cred.userId !== challengeEntry.userId) {
      res.status(403).json({ error: 'This passkey does not belong to the requested account.' });
      return;
    }

    const user = store.users.find((u) => u.id === cred.userId && !u.isInteractiveStudyPeer);
    if (!user || user.status === 'suspended' || user.status === 'banned') {
      res.status(403).json({ error: 'Account unavailable, suspended, or banned.' });
      return;
    }

    try {
      const clientDataBuf = Buffer.from(clientDataJSON, 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      if (
        clientData.type !== 'webauthn.get' ||
        clientData.challenge !== challengeEntry.challenge
      ) {
        res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
        return;
      }
      if (!isAllowedWebAuthnOrigin(clientData.origin, challengeEntry.rpId)) {
        res.status(401).json({ error: 'Passkey origin mismatch. Please sign in on the official HTTPS domain.' });
        return;
      }

      const authDataBuf = Buffer.from(authenticatorData, 'base64url');
      if (authDataBuf.byteLength < 37) {
        res.status(400).json({ error: 'Malformed authenticator data.' });
        return;
      }
      const expectedRpHash = crypto.createHash('sha256').update(challengeEntry.rpId).digest();
      if (!crypto.timingSafeEqual(authDataBuf.subarray(0, 32), expectedRpHash)) {
        res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
        return;
      }
      const flags = authDataBuf[32];
      if ((flags & 0x01) === 0) {
        res.status(401).json({ error: 'User presence confirmation missing.' });
        return;
      }
      const counter = authDataBuf.readUInt32BE(33);
      if ((cred.signCount > 0 || counter > 0) && counter <= cred.signCount) {
        recordSecurityEvent({
          type: 'passkey_counter_anomaly',
          severity: 'high',
          userId: user.id,
          identifier: user.username,
          ipAddress: extractClientIp(req),
          approxLocation: 'WebAuthn verification',
          summary: `Passkey "${cred.deviceLabel}" rejected due to non-increasing signature counter.`,
        });
        saveStore();
        res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
        return;
      }

      const clientHash = crypto.createHash('sha256').update(clientDataBuf).digest();
      const signedPayload = Buffer.concat([authDataBuf, clientHash]);
      const publicKeyObj = crypto.createPublicKey({
        key: Buffer.from(cred.publicKeySpkiBase64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      const sigBuf = Buffer.from(signature, 'base64url');
      let sigValid = false;
      if (publicKeyObj.asymmetricKeyType === 'ec') {
        sigValid = crypto.verify(
          'sha256',
          signedPayload,
          { key: publicKeyObj, dsaEncoding: 'der' },
          sigBuf
        );
      } else if (publicKeyObj.asymmetricKeyType === 'rsa') {
        sigValid = crypto.verify(
          'sha256',
          signedPayload,
          { key: publicKeyObj, padding: crypto.constants.RSA_PKCS1_PADDING },
          sigBuf
        );
      }
      if (!sigValid) {
        res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
        return;
      }

      cred.signCount = counter;
      cred.lastUsedAt = new Date().toISOString();
    } catch {
      res.status(401).json({ error: 'Passkey authentication could not be completed. Please try again.' });
      return;
    }

    issueAuthenticatedSession(req, res, user, {
      identifier: user.email,
      rememberMe: true,
      methodLabel: 'Face ID / Passkey',
    });
  });

  // Auth: Logout (requires valid session + CSRF check when cookie-authenticated)
  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const sessionId = req.authSession!.id;
    store.sessions = store.sessions.filter((s) => s.id !== sessionId);
    const hasOtherSessions = store.sessions.some((s) => s.userId === req.authUser!.id);
    if (!hasOtherSessions) {
      req.authUser!.online = false;
    }
    // Note: req.authUser.theme is intentionally preserved in store
    saveStore();
    clearSessionCookie(req, res);
    res.json({ ok: true, redirectTo: '/login/' });
  });

  // Auth: Current user (restores session + user theme + session CSRF token)
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const session = req.authSession!;
    let csrfToken = decryptAtRest<{ csrfToken: string }>(session.encryptedCsrfToken)?.csrfToken;
    if (!csrfToken) {
      csrfToken = crypto.randomBytes(32).toString('hex');
      session.csrfTokenHash = hashToken(csrfToken);
      session.encryptedCsrfToken = encryptAtRest({ csrfToken });
      saveStore();
    }
    res.json({ user: sanitizeUser(req.authUser!), csrfToken });
  });

  // Auth: Change Password
  app.put('/api/auth/password', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!checkIpRateLimit(req, res, 'password-change')) return;

    const { currentPassword, newPassword, revokeOthers } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    const user = req.authUser!;
    if (!user.passwordHash) {
      res.status(400).json({ error: 'Password changes are not available for Google Sign-In accounts.' });
      return;
    }
    if (!verifyPassword(currentPassword, user.passwordHash, user.passwordSalt)) {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = false;

    if (revokeOthers) {
      store.sessions = store.sessions.filter(
        (s) => s.userId !== user.id || s.id === req.authSession!.id
      );
    }
    const clientIp = extractClientIp(req);
    recordSecurityEvent({
      type: 'password_changed',
      severity: 'low',
      userId: user.id,
      identifier: user.username,
      ipAddress: clientIp,
      approxLocation: approximateLocationFromIp(clientIp, req),
      summary: `Password changed for @${user.username}${revokeOthers ? ' (other sessions revoked)' : ''}.`,
    });
    if (user.role === 'admin') {
      recordAuditLog({
        adminUserId: user.id,
        adminUsername: user.username,
        action: 'admin_password_changed',
        targetType: 'user',
        targetId: user.id,
        targetLabel: `@${user.username}`,
        summary: `Administrator @${user.username} updated their password.`,
        ipAddress: clientIp,
      });
    }
    saveStore();
    res.json({ ok: true, user: sanitizeUser(user) });
  });

  // Sessions
  app.get('/api/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    const currentId = req.authSession!.id;
    const sessions = store.sessions
      .filter((s) => s.userId === req.authUser!.id)
      .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
      .map((s) => ({
        id: s.id,
        deviceName: s.deviceName,
        browser: s.browser,
        os: s.os,
        ipAddress: s.ipAddress,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        isCurrent: s.id === currentId,
      }));
    res.json({ sessions });
  });

  app.delete('/api/sessions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.id;
    const session = store.sessions.find((s) => s.id === targetId && s.userId === req.authUser!.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    if (session.id === req.authSession!.id) {
      res.status(400).json({ error: 'Use sign out to end your current session.' });
      return;
    }
    store.sessions = store.sessions.filter((s) => s.id !== targetId);
    const clientIp = extractClientIp(req);
    recordSecurityEvent({
      type: 'session_revoked',
      severity: 'low',
      userId: req.authUser!.id,
      identifier: req.authUser!.username,
      ipAddress: clientIp,
      approxLocation: approximateLocationFromIp(clientIp, req),
      summary: `Session on ${session.deviceName} revoked by @${req.authUser!.username}.`,
    });
    saveStore();
    res.json({ ok: true });
  });

  // Profile & Settings
  app.put('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const { fullName, bio, department, avatarWebp } = req.body ?? {};
    const user = req.authUser!;
    if (typeof fullName === 'string') {
      const trimmed = fullName.trim();
      if (trimmed.length < 2 || trimmed.length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }
      user.fullName = trimmed;
    }
    if (typeof bio === 'string') {
      user.bio = bio.trim().slice(0, 280);
    }
    if (typeof department === 'string') {
      user.department = department.trim().slice(0, 80);
    }
    if (avatarWebp !== undefined) {
      const sanitizedAvatar = sanitizeAvatarWebp(avatarWebp);
      if (sanitizedAvatar === undefined) {
        res.status(400).json({ error: 'Profile picture must be an optimized WebP image under 48 KB.' });
        return;
      }
      user.avatarWebp = sanitizedAvatar;
    }
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/settings/encryption', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    user.encryptionSettings = {
      ...user.encryptionSettings,
      autoVerifySignatures:
        typeof body.autoVerifySignatures === 'boolean'
          ? body.autoVerifySignatures
          : user.encryptionSettings.autoVerifySignatures,
      alertOnKeyChange:
        typeof body.alertOnKeyChange === 'boolean'
          ? body.alertOnKeyChange
          : user.encryptionSettings.alertOnKeyChange,
      forwardSecrecy:
        typeof body.forwardSecrecy === 'boolean'
          ? body.forwardSecrecy
          : user.encryptionSettings.forwardSecrecy,
      stripAttachmentMetadata:
        typeof body.stripAttachmentMetadata === 'boolean'
          ? body.stripAttachmentMetadata
          : user.encryptionSettings.stripAttachmentMetadata,
      keyRotationIntervalDays: [0, 30, 90, 180].includes(body.keyRotationIntervalDays)
        ? body.keyRotationIntervalDays
        : user.encryptionSettings.keyRotationIntervalDays,
    };
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/settings/account', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    user.accountSettings = {
      ...user.accountSettings,
      emailNotifications:
        typeof body.emailNotifications === 'boolean'
          ? body.emailNotifications
          : user.accountSettings.emailNotifications,
      securityAlerts:
        typeof body.securityAlerts === 'boolean'
          ? body.securityAlerts
          : user.accountSettings.securityAlerts,
      desktopNotifications:
        typeof body.desktopNotifications === 'boolean'
          ? body.desktopNotifications
          : user.accountSettings.desktopNotifications,
      compactDensity:
        typeof body.compactDensity === 'boolean'
          ? body.compactDensity
          : user.accountSettings.compactDensity,
      readReceipts:
        typeof body.readReceipts === 'boolean'
          ? body.readReceipts
          : user.accountSettings.readReceipts,
      typingIndicators:
        typeof body.typingIndicators === 'boolean'
          ? body.typingIndicators
          : user.accountSettings.typingIndicators,
    };
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/settings/theme', requireAuth, (req: AuthedRequest, res: Response) => {
    const { theme } = req.body ?? {};
    if (theme !== 'light' && theme !== 'dark') {
      res.status(400).json({ error: 'Theme must be either light or dark.' });
      return;
    }
    const user = req.authUser!;
    user.theme = theme;
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  app.delete('/api/account', requireAuth, (req: AuthedRequest, res: Response) => {
    const { password, confirmText } = req.body ?? {};
    const user = req.authUser!;
    if (user.passwordHash) {
      if (
        typeof password !== 'string' ||
        !verifyPassword(password, user.passwordHash, user.passwordSalt)
      ) {
        res.status(403).json({ error: 'Password verification failed.' });
        return;
      }
    } else if (confirmText !== 'DELETE') {
      res.status(403).json({ error: 'Type DELETE to confirm account deletion.' });
      return;
    }
    store.users = store.users.filter((u) => u.id !== user.id);
    store.sessions = store.sessions.filter((s) => s.userId !== user.id);
    store.webauthnCredentials = (store.webauthnCredentials || []).filter(
      (c) => c.userId !== user.id
    );
    store.contacts = store.contacts.filter(
      (c) => c.ownerUserId !== user.id && c.peerUserId !== user.id
    );
    store.messages = store.messages.filter(
      (m) => m.senderId !== user.id && m.recipientId !== user.id
    );
    store.groups = store.groups
      .map((g) => {
        if (!g.memberIds.includes(user.id)) return g;
        const nextMembers = g.memberIds.filter((id) => id !== user.id);
        const nextWrapped = { ...g.wrappedKeys };
        delete nextWrapped[user.id];
        return { ...g, memberIds: nextMembers, wrappedKeys: nextWrapped };
      })
      .filter((g) => g.memberIds.length > 0);
    saveStore();
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Update public key bundle (validates public-only JWK and recomputes fingerprint server-side)
  app.put('/api/keys', requireAuth, (req: AuthedRequest, res: Response) => {
    const { ecdhPublicJwk, ecdsaPublicJwk } = req.body ?? {};
    const validEcdh = validatePublicEcJwk(ecdhPublicJwk);
    const validEcdsa = validatePublicEcJwk(ecdsaPublicJwk);
    if (!validEcdh || !validEcdsa) {
      res.status(400).json({
        error: 'Valid P-256 public keys are required. Private key parameters are not accepted.',
      });
      return;
    }
    const user = req.authUser!;
    const fingerprint = computeKeyFingerprintServer(validEcdh, validEcdsa);
    user.publicKeys = {
      ecdhPublicJwk: validEcdh,
      ecdsaPublicJwk: validEcdsa,
      fingerprint,
      keyAlgorithm: 'ECDH P-256 / ECDSA P-256',
      rotatedAt: new Date().toISOString(),
    };
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  // Contacts (supports optional pagination & search)
  app.get('/api/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(5, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    const links = store.contacts.filter((c) => c.ownerUserId === userId);
    let contacts = links
      .map((link) => {
        const peer = store.users.find((u) => u.id === link.peerUserId);
        if (!peer) return null;
        return {
          id: link.id,
          peerUserId: peer.id,
          fullName: peer.fullName,
          username: peer.username,
          email: peer.email,
          department: peer.department,
          avatarWebp: peer.avatarWebp || null,
          online: peer.online,
          lastSeenAt: peer.lastSeenAt,
          verified: link.verified,
          verifiedAt: link.verifiedAt,
          addedAt: link.addedAt,
          publicKeys: peer.publicKeys,
          isInteractiveStudyPeer: peer.isInteractiveStudyPeer ?? false,
        };
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    if (search) {
      contacts = contacts.filter(
        (c) =>
          c.fullName.toLowerCase().includes(search) ||
          c.username.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search)
      );
    }

    const total = contacts.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      contacts: contacts.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  app.post('/api/contacts', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { query, createStudyPeer, fullName, department } = req.body ?? {};
    const user = req.authUser!;

    if (createStudyPeer) {
      if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 80) {
        res.status(400).json({ error: 'Contact name must be between 2 and 80 characters.' });
        return;
      }
      const cleanName = fullName.trim();
      const baseUsername =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 14) || 'peer';
      const uniqueSuffix = crypto.randomBytes(2).toString('hex');
      const username = `${baseUsername}_${uniqueSuffix}`;
      const keys = await generateStudyPeerKeyMaterial();
      const now = new Date().toISOString();
      const peerUser: StoredUser = {
        id: crypto.randomUUID(),
        fullName: cleanName,
        username,
        email: `${username}@cryptochat.local`,
        role: 'user',
        status: 'active',
        theme: 'light',
        passwordHash: '',
        passwordSalt: '',
        bio: '',
        department:
          typeof department === 'string' && department.trim()
            ? department.trim().slice(0, 80)
            : 'General',
        createdAt: now,
        online: true,
        lastSeenAt: now,
        isInteractiveStudyPeer: true,
        encryptedPeerKeys: encryptAtRest({
          ecdhPrivateJwk: keys.ecdhPrivateJwk,
          ecdsaPrivateJwk: keys.ecdsaPrivateJwk,
        }),
        publicKeys: {
          ecdhPublicJwk: keys.ecdhPublicJwk,
          ecdsaPublicJwk: keys.ecdsaPublicJwk,
          fingerprint: keys.fingerprint,
          keyAlgorithm: 'ECDH P-256 / ECDSA P-256',
          rotatedAt: now,
        },
        encryptionSettings: {
          defaultCipher: 'AES-256-GCM',
          keyAgreement: 'ECDH-P256',
          signatureScheme: 'ECDSA-P256',
          autoVerifySignatures: true,
          alertOnKeyChange: true,
          forwardSecrecy: true,
          stripAttachmentMetadata: true,
          keyRotationIntervalDays: 90,
        },
        accountSettings: {
          emailNotifications: false,
          securityAlerts: false,
          desktopNotifications: false,
          compactDensity: false,
          readReceipts: true,
          typingIndicators: true,
        },
      };

      const link: StoredContactLink = {
        id: crypto.randomUUID(),
        ownerUserId: user.id,
        peerUserId: peerUser.id,
        verified: true,
        verifiedAt: now,
        addedAt: now,
      };
      store.users.push(peerUser);
      store.contacts.push(link);

      if (user.publicKeys.ecdhPublicJwk) {
        const envelope = await encryptAsStudyPeer(
          `Hi ${user.fullName.split(' ')[0]}, I'm connected here on CryptoChat. Feel free to send a message anytime.`,
          peerUser,
          user.publicKeys.ecdhPublicJwk
        );
        if (envelope) {
          store.messages.push({
            id: crypto.randomUUID(),
            senderId: peerUser.id,
            recipientId: user.id,
            ciphertext: envelope.ciphertext,
            iv: envelope.iv,
            signature: envelope.signature,
            senderFingerprint: peerUser.publicKeys.fingerprint,
            algorithm: 'AES-256-GCM + ECDSA-P256',
            createdAt: now,
            status: 'delivered',
          });
        }
      }

      saveStore();
      res.status(201).json({
        contact: {
          id: link.id,
          peerUserId: peerUser.id,
          fullName: peerUser.fullName,
          username: peerUser.username,
          email: peerUser.email,
          department: peerUser.department,
          online: peerUser.online,
          lastSeenAt: peerUser.lastSeenAt,
          verified: link.verified,
          verifiedAt: link.verifiedAt,
          addedAt: link.addedAt,
          publicKeys: peerUser.publicKeys,
          isInteractiveStudyPeer: true,
        },
      });
      return;
    }

    if (typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Enter a username or email to add a contact.' });
      return;
    }
    const cleanQuery = query.trim().toLowerCase();
    const target = store.users.find(
      (u) =>
        u.id !== user.id &&
        !u.isInteractiveStudyPeer &&
        (u.username === cleanQuery || u.email === cleanQuery)
    );
    if (!target) {
      res.status(404).json({ error: 'No user matched that username or email.' });
      return;
    }
    const existing = store.contacts.find(
      (c) => c.ownerUserId === user.id && c.peerUserId === target.id
    );
    if (existing) {
      res.status(409).json({ error: 'This user is already in your contacts.' });
      return;
    }

    const now = new Date().toISOString();
    const link: StoredContactLink = {
      id: crypto.randomUUID(),
      ownerUserId: user.id,
      peerUserId: target.id,
      verified: false,
      verifiedAt: null,
      addedAt: now,
    };
    store.contacts.push(link);

    if (
      !store.contacts.some((c) => c.ownerUserId === target.id && c.peerUserId === user.id)
    ) {
      store.contacts.push({
        id: crypto.randomUUID(),
        ownerUserId: target.id,
        peerUserId: user.id,
        verified: false,
        verifiedAt: null,
        addedAt: now,
      });
    }

    saveStore();
    res.status(201).json({
      contact: {
        id: link.id,
        peerUserId: target.id,
        fullName: target.fullName,
        username: target.username,
        email: target.email,
        department: target.department,
        online: target.online,
        lastSeenAt: target.lastSeenAt,
        verified: link.verified,
        verifiedAt: link.verifiedAt,
        addedAt: link.addedAt,
        publicKeys: target.publicKeys,
        isInteractiveStudyPeer: false,
      },
    });
  });

  app.post('/api/contacts/:id/verify', requireAuth, (req: AuthedRequest, res: Response) => {
    const link = store.contacts.find(
      (c) => c.id === req.params.id && c.ownerUserId === req.authUser!.id
    );
    if (!link) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    link.verified = !link.verified;
    link.verifiedAt = link.verified ? new Date().toISOString() : null;
    saveStore();
    res.json({ verified: link.verified, verifiedAt: link.verifiedAt });
  });

  app.delete('/api/contacts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const link = store.contacts.find(
      (c) => c.id === req.params.id && c.ownerUserId === req.authUser!.id
    );
    if (!link) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    store.contacts = store.contacts.filter((c) => c.id !== link.id);
    saveStore();
    res.json({ ok: true });
  });

  // Conversations & Encrypted Messages (Strict Object-Level Authorization + Pagination)
  app.get('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(5, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
    const links = store.contacts.filter((c) => c.ownerUserId === userId);

    let summaries = links
      .map((link) => {
        const peer = store.users.find((u) => u.id === link.peerUserId);
        if (!peer) return null;
        const thread = store.messages
          .filter(
            (m) =>
              !m.groupId &&
              !(m.deletedForUserIds || []).includes(userId) &&
              ((m.senderId === userId && m.recipientId === peer.id) ||
                (m.senderId === peer.id && m.recipientId === userId))
          )
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

        const lastMessage =
          thread.length > 0 ? sanitizeMessageForClient(thread[thread.length - 1]) : null;
        const unreadCount = thread.filter(
          (m) => m.recipientId === userId && m.status !== 'read' && !m.deletedForEveryone
        ).length;

        return {
          peerId: peer.id,
          peer: {
            id: link.id,
            peerUserId: peer.id,
            fullName: peer.fullName,
            username: peer.username,
            email: peer.email,
            department: peer.department,
            avatarWebp: peer.avatarWebp || null,
            online: peer.online,
            lastSeenAt: peer.lastSeenAt,
            verified: link.verified,
            verifiedAt: link.verifiedAt,
            addedAt: link.addedAt,
            publicKeys: peer.publicKeys,
            isInteractiveStudyPeer: peer.isInteractiveStudyPeer ?? false,
          },
          lastMessage,
          unreadCount,
          updatedAt: lastMessage ? lastMessage.createdAt : link.addedAt,
        };
      })
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    if (search) {
      summaries = summaries.filter(
        (s) =>
          s.peer.fullName.toLowerCase().includes(search) ||
          s.peer.username.toLowerCase().includes(search)
      );
    }

    const total = summaries.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      conversations: summaries.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  app.get('/api/conversations/:peerId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const peerId = req.params.peerId;
    const hasContact = store.contacts.some(
      (c) => c.ownerUserId === userId && c.peerUserId === peerId
    );
    if (!hasContact) {
      const clientIp = extractClientIp(req);
      recordSecurityEvent({
        type: 'unauthorized_access',
        severity: 'high',
        userId,
        identifier: req.authUser!.username,
        ipAddress: clientIp,
        approxLocation: approximateLocationFromIp(clientIp, req),
        summary: `Blocked conversation read attempt outside contact list by @${req.authUser!.username}.`,
      });
      saveStore();
      res.status(403).json({ error: 'You do not have permission to access this conversation.' });
      return;
    }

    const rawLimit = Number.parseInt(String(req.query.limit || ''), 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 0;
    const before = typeof req.query.before === 'string' ? req.query.before.trim() : '';

    let thread = store.messages
      .filter(
        (m) =>
          !m.groupId &&
          !(m.deletedForUserIds || []).includes(userId) &&
          ((m.senderId === userId && m.recipientId === peerId) ||
            (m.senderId === peerId && m.recipientId === userId))
      )
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    if (before) {
      const idx = thread.findIndex((m) => m.id === before);
      if (idx >= 0) {
        thread = thread.slice(0, idx);
      } else {
        const beforeTs = new Date(before).getTime();
        if (Number.isFinite(beforeTs)) {
          thread = thread.filter((m) => new Date(m.createdAt).getTime() < beforeTs);
        }
      }
    }

    let hasMore = false;
    if (limit > 0 && thread.length > limit) {
      hasMore = true;
      thread = thread.slice(thread.length - limit);
    }

    const messages = thread.map(sanitizeMessageForClient);
    const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;
    res.json({ messages, hasMore, nextCursor });
  });

  app.post('/api/conversations/:peerId/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const peerId = req.params.peerId;
    const hasContact = store.contacts.some(
      (c) => c.ownerUserId === userId && c.peerUserId === peerId
    );
    if (!hasContact) {
      res.status(403).json({ error: 'You do not have permission to update this conversation.' });
      return;
    }
    const respectReceipts = req.authUser!.accountSettings?.readReceipts !== false;
    let changed = false;
    const updatedIds: string[] = [];
    for (const msg of store.messages) {
      if (!msg.groupId && msg.senderId === peerId && msg.recipientId === userId && msg.status !== 'read') {
        msg.status = 'read';
        updatedIds.push(msg.id);
        changed = true;
      }
    }
    if (changed) {
      saveStore();
      if (respectReceipts) {
        sendWsToUser(peerId, {
          type: 'messages:read',
          scope: 'dm',
          peerId: userId,
          messageIds: updatedIds,
        });
      }
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/conversations/:peerId/messages',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const peerId = req.params.peerId;

      // Enforce object-level contact authorization before allowing message delivery
      const hasContact = store.contacts.some(
        (c) => c.ownerUserId === user.id && c.peerUserId === peerId
      );
      if (!hasContact) {
        const clientIp = extractClientIp(req);
        recordSecurityEvent({
          type: 'unauthorized_access',
          severity: 'high',
          userId: user.id,
          identifier: user.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Blocked message send attempt outside contact list by @${user.username}.`,
        });
        saveStore();
        res.status(403).json({
          error: 'Messages can only be sent to users in your contact list.',
        });
        return;
      }

      const { ciphertext, iv, signature, attachmentMeta, replyToId } = req.body ?? {};
      if (
        typeof ciphertext !== 'string' ||
        typeof iv !== 'string' ||
        typeof signature !== 'string'
      ) {
        res.status(400).json({ error: 'Valid encrypted payload is required.' });
        return;
      }

      // Validate nonce (12-byte base64), ciphertext (at least 16-byte GCM tag, max 2MB for E2EE WebP media), and signature
      let ivBytes: Buffer;
      let cipherBytes: Buffer;
      let sigBytes: Buffer;
      try {
        ivBytes = Buffer.from(iv, 'base64');
        cipherBytes = Buffer.from(ciphertext, 'base64');
        sigBytes = Buffer.from(signature, 'base64');
      } catch {
        res.status(400).json({ error: 'Malformed base64 cryptographic envelope.' });
        return;
      }
      if (ivBytes.byteLength !== 12) {
        res.status(400).json({ error: 'Invalid initialization vector length.' });
        return;
      }
      if (cipherBytes.byteLength < 16 || cipherBytes.byteLength > 2 * 1024 * 1024) {
        res.status(400).json({ error: 'Ciphertext payload size out of bounds.' });
        return;
      }
      if (sigBytes.byteLength < 32 || sigBytes.byteLength > 256) {
        res.status(400).json({ error: 'Invalid digital signature length.' });
        return;
      }

      const cleanAttachment = sanitizeAttachmentMeta(attachmentMeta);
      if (attachmentMeta !== undefined && attachmentMeta !== null && !cleanAttachment) {
        res.status(400).json({ error: 'Invalid file attachment metadata.' });
        return;
      }

      const cleanReplyToId =
        typeof replyToId === 'string' && replyToId.trim().length > 0 && replyToId.length <= 64
          ? replyToId.trim()
          : null;

      const peer = store.users.find((u) => u.id === peerId);
      if (!peer) {
        res.status(404).json({ error: 'Recipient not found.' });
        return;
      }

      const idempKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim().slice(0, 128)
          : '';
      const cacheKey = idempKey ? `dm:${user.id}:${peer.id}:${idempKey}` : '';
      if (cacheKey) {
        const cached = idempotencyStore.get(cacheKey);
        if (cached) {
          res.status(cached.status).json(cached.body);
          return;
        }
      }

      const now = new Date().toISOString();
      const message: StoredMessage = {
        id: crypto.randomUUID(),
        senderId: user.id,
        recipientId: peer.id,
        groupId: null,
        ciphertext,
        iv,
        signature,
        senderFingerprint: user.publicKeys.fingerprint,
        algorithm: 'AES-256-GCM + ECDSA-P256',
        createdAt: now,
        status: peer.online ? 'delivered' : 'sent',
        replyToId: cleanReplyToId,
        reactions: {},
        attachmentMeta: cleanAttachment,
      };
      store.messages.push(message);

      // Interactive peer replies using only envelope receipt (zero plaintext sent to server)
      let peerReply: StoredMessage | null = null;
      if (peer.isInteractiveStudyPeer && user.publicKeys.ecdhPublicJwk) {
        const replyText = cleanAttachment
          ? `Thanks — I received "${cleanAttachment.name}" safely.`
          : 'Message received. Everything came through clearly.';
        const replyEnvelope = await encryptAsStudyPeer(
          replyText,
          peer,
          user.publicKeys.ecdhPublicJwk
        );
        if (replyEnvelope) {
          message.status = 'read';
          peerReply = {
            id: crypto.randomUUID(),
            senderId: peer.id,
            recipientId: user.id,
            groupId: null,
            ciphertext: replyEnvelope.ciphertext,
            iv: replyEnvelope.iv,
            signature: replyEnvelope.signature,
            senderFingerprint: peer.publicKeys.fingerprint,
            algorithm: 'AES-256-GCM + ECDSA-P256',
            createdAt: new Date(Date.now() + 250).toISOString(),
            status: 'delivered',
            replyToId: message.id,
            reactions: {},
          };
          store.messages.push(peerReply);
        }
      }

      saveStore();

      const clientMsg = sanitizeMessageForClient(message);
      if (!peer.isInteractiveStudyPeer) {
        sendWsToUser(peer.id, {
          type: 'message:new',
          scope: 'dm',
          peerId: user.id,
          message: clientMsg,
        });
      }

      const responseBody = {
        message: clientMsg,
        peerReply: peerReply ? sanitizeMessageForClient(peerReply) : null,
      };
      if (cacheKey) {
        idempotencyStore.set(cacheKey, 201, responseBody);
      }
      res.status(201).json(responseBody);
    }
  );

  app.post(
    '/api/conversations/:peerId/messages/:messageId/reactions',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const userId = req.authUser!.id;
      const { peerId, messageId } = req.params;
      const rawEmoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!rawEmoji || rawEmoji.length > 16) {
        res.status(400).json({ error: 'Valid reaction emoji is required.' });
        return;
      }

      const msg = store.messages.find(
        (m) =>
          m.id === messageId &&
          !m.groupId &&
          !m.deletedForEveryone &&
          ((m.senderId === userId && m.recipientId === peerId) ||
            (m.senderId === peerId && m.recipientId === userId))
      );
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      const currentReactions = { ...(msg.reactions || {}) };
      const existingUsers = currentReactions[rawEmoji] || [];
      if (existingUsers.includes(userId)) {
        const next = existingUsers.filter((id) => id !== userId);
        if (next.length === 0) delete currentReactions[rawEmoji];
        else currentReactions[rawEmoji] = next;
      } else {
        if (Object.keys(currentReactions).length >= 12 && !currentReactions[rawEmoji]) {
          res.status(400).json({ error: 'Reaction limit reached for this message.' });
          return;
        }
        currentReactions[rawEmoji] = [...existingUsers, userId];
      }
      msg.reactions = currentReactions;
      saveStore();

      sendWsToUser(peerId, {
        type: 'message:reaction',
        scope: 'dm',
        peerId: userId,
        messageId: msg.id,
        reactions: msg.reactions,
      });
      res.json({ messageId: msg.id, reactions: msg.reactions });
    }
  );

  app.delete(
    '/api/conversations/:peerId/messages/:messageId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const userId = req.authUser!.id;
      const { peerId, messageId } = req.params;
      const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';

      const msg = store.messages.find(
        (m) =>
          m.id === messageId &&
          !m.groupId &&
          ((m.senderId === userId && m.recipientId === peerId) ||
            (m.senderId === peerId && m.recipientId === userId))
      );
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      if (scope === 'everyone') {
        if (msg.senderId !== userId) {
          res.status(403).json({ error: 'Only the sender can delete a message for everyone.' });
          return;
        }
        msg.deletedForEveryone = true;
        msg.deletedAt = new Date().toISOString();
        msg.ciphertext = '';
        msg.iv = '';
        msg.signature = '';
        msg.attachmentMeta = null;
        msg.reactions = {};
        saveStore();
        sendWsToUser(peerId, {
          type: 'message:deleted',
          scope: 'dm',
          peerId: userId,
          messageId: msg.id,
          deletedForEveryone: true,
        });
        res.json({ ok: true, scope: 'everyone', message: sanitizeMessageForClient(msg) });
        return;
      }

      msg.deletedForUserIds = Array.from(new Set([...(msg.deletedForUserIds || []), userId]));
      saveStore();
      res.json({ ok: true, scope: 'me', messageId: msg.id });
    }
  );

  // =========================================================================
  // Encrypted Group Chats (Zero Plaintext or Group Key Visible to Server)
  // =========================================================================
  function serializeGroupForUser(group: StoredGroup, userId: string) {
    const members = group.memberIds
      .map((memberId) => {
        const u = store.users.find((candidate) => candidate.id === memberId);
        if (!u) return null;
        return {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          avatarWebp: u.avatarWebp || null,
          online: u.online,
          lastSeenAt: u.lastSeenAt,
          publicKeys: u.publicKeys,
          isInteractiveStudyPeer: u.isInteractiveStudyPeer ?? false,
        };
      })
      .filter(Boolean);

    const thread = store.messages
      .filter((m) => m.groupId === group.id && !(m.deletedForUserIds || []).includes(userId))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const lastMessage =
      thread.length > 0 ? sanitizeMessageForClient(thread[thread.length - 1]) : null;
    const unreadCount = thread.filter(
      (m) =>
        m.senderId !== userId &&
        !m.deletedForEveryone &&
        !(m.readByUserIds || []).includes(userId)
    ).length;

    return {
      id: group.id,
      name: group.name,
      description: group.description,
      avatarWebp: group.avatarWebp || null,
      createdBy: group.createdBy,
      memberIds: group.memberIds,
      members,
      wrappedKeys: group.wrappedKeys,
      lastMessage,
      unreadCount,
      createdAt: group.createdAt,
      updatedAt: lastMessage ? lastMessage.createdAt : group.updatedAt,
    };
  }

  app.get('/api/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(5, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    let groups = store.groups
      .filter((g) => g.memberIds.includes(userId))
      .map((g) => serializeGroupForUser(g, userId))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    if (search) {
      groups = groups.filter(
        (g) =>
          g.name.toLowerCase().includes(search) ||
          g.description.toLowerCase().includes(search)
      );
    }

    const total = groups.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      groups: groups.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  app.post('/api/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    const creator = req.authUser!;
    const { name, description, memberIds, wrappedKeys } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      res.status(400).json({ error: 'Group name must be between 2 and 80 characters.' });
      return;
    }
    if (!Array.isArray(memberIds) || memberIds.length === 0 || memberIds.length > 50) {
      res.status(400).json({ error: 'Select at least 1 contact for the group chat.' });
      return;
    }
    if (!wrappedKeys || typeof wrappedKeys !== 'object') {
      res.status(400).json({ error: 'Encrypted group key envelopes are required.' });
      return;
    }

    const contactPeerIds = new Set(
      store.contacts.filter((c) => c.ownerUserId === creator.id).map((c) => c.peerUserId)
    );

    const validatedMemberIds = new Set<string>([creator.id]);
    for (const rawId of memberIds) {
      if (typeof rawId !== 'string' || !rawId.trim()) continue;
      if (rawId === creator.id) continue;
      if (!contactPeerIds.has(rawId)) {
        res.status(403).json({ error: 'You can only add your verified contacts to a group.' });
        return;
      }
      validatedMemberIds.add(rawId);
    }
    if (validatedMemberIds.size < 2) {
      res.status(400).json({ error: 'A group must include at least one contact.' });
      return;
    }

    const cleanWrappedKeys: StoredGroup['wrappedKeys'] = {};
    for (const memberId of validatedMemberIds) {
      const entry = (wrappedKeys as Record<string, any>)[memberId];
      if (
        !entry ||
        typeof entry.wrappedKey !== 'string' ||
        typeof entry.iv !== 'string' ||
        !validatePublicEcJwk(entry.senderEcdhPublicJwk)
      ) {
        res.status(400).json({
          error: 'Each group member must have a valid encrypted room key envelope.',
        });
        return;
      }
      cleanWrappedKeys[memberId] = {
        wrappedKey: entry.wrappedKey,
        iv: entry.iv,
        senderId: creator.id,
        senderEcdhPublicJwk: validatePublicEcJwk(entry.senderEcdhPublicJwk)!,
      };
    }

    const now = new Date().toISOString();
    const group: StoredGroup = {
      id: crypto.randomUUID(),
      name: name.trim(),
      description: typeof description === 'string' ? description.trim().slice(0, 200) : '',
      avatarWebp: null,
      createdBy: creator.id,
      memberIds: Array.from(validatedMemberIds),
      wrappedKeys: cleanWrappedKeys,
      createdAt: now,
      updatedAt: now,
    };
    store.groups.push(group);
    saveStore();

    for (const memberId of group.memberIds) {
      if (memberId !== creator.id) {
        sendWsToUser(memberId, {
          type: 'group:created',
          group: serializeGroupForUser(group, memberId),
        });
      }
    }

    res.status(201).json({ group: serializeGroupForUser(group, creator.id) });
  });

  app.get('/api/groups/:groupId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const group = store.groups.find((g) => g.id === req.params.groupId);
    if (!group || !group.memberIds.includes(userId)) {
      res.status(403).json({ error: 'You are not a member of this group.' });
      return;
    }

    const rawLimit = Number.parseInt(String(req.query.limit || ''), 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 0;
    const before = typeof req.query.before === 'string' ? req.query.before.trim() : '';

    let thread = store.messages
      .filter((m) => m.groupId === group.id && !(m.deletedForUserIds || []).includes(userId))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    if (before) {
      const idx = thread.findIndex((m) => m.id === before);
      if (idx >= 0) {
        thread = thread.slice(0, idx);
      } else {
        const beforeTs = new Date(before).getTime();
        if (Number.isFinite(beforeTs)) {
          thread = thread.filter((m) => new Date(m.createdAt).getTime() < beforeTs);
        }
      }
    }

    let hasMore = false;
    if (limit > 0 && thread.length > limit) {
      hasMore = true;
      thread = thread.slice(thread.length - limit);
    }

    const messages = thread.map(sanitizeMessageForClient);
    const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;
    res.json({ messages, hasMore, nextCursor });
  });

  app.post('/api/groups/:groupId/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const group = store.groups.find((g) => g.id === req.params.groupId);
    if (!group || !group.memberIds.includes(userId)) {
      res.status(403).json({ error: 'You are not a member of this group.' });
      return;
    }
    let changed = false;
    for (const msg of store.messages) {
      if (msg.groupId === group.id && msg.senderId !== userId) {
        const seen = msg.readByUserIds || [];
        if (!seen.includes(userId)) {
          msg.readByUserIds = [...seen, userId];
          if (msg.readByUserIds.length >= group.memberIds.length - 1) {
            msg.status = 'read';
          }
          changed = true;
        }
      }
    }
    if (changed) {
      saveStore();
      for (const memberId of group.memberIds) {
        if (memberId !== userId) {
          sendWsToUser(memberId, {
            type: 'messages:read',
            scope: 'group',
            groupId: group.id,
            readerId: userId,
          });
        }
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/groups/:groupId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const group = store.groups.find((g) => g.id === req.params.groupId);
    if (!group || !group.memberIds.includes(user.id)) {
      res.status(403).json({ error: 'You are not a member of this group.' });
      return;
    }

    const { ciphertext, iv, signature, attachmentMeta, replyToId } = req.body ?? {};
    if (typeof ciphertext !== 'string' || typeof iv !== 'string' || typeof signature !== 'string') {
      res.status(400).json({ error: 'Valid encrypted payload is required.' });
      return;
    }

    let ivBytes: Buffer;
    let cipherBytes: Buffer;
    let sigBytes: Buffer;
    try {
      ivBytes = Buffer.from(iv, 'base64');
      cipherBytes = Buffer.from(ciphertext, 'base64');
      sigBytes = Buffer.from(signature, 'base64');
    } catch {
      res.status(400).json({ error: 'Malformed base64 cryptographic envelope.' });
      return;
    }
    if (ivBytes.byteLength !== 12) {
      res.status(400).json({ error: 'Invalid initialization vector length.' });
      return;
    }
    if (cipherBytes.byteLength < 16 || cipherBytes.byteLength > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Ciphertext payload size out of bounds.' });
      return;
    }
    if (sigBytes.byteLength < 32 || sigBytes.byteLength > 256) {
      res.status(400).json({ error: 'Invalid digital signature length.' });
      return;
    }

    const cleanAttachment = sanitizeAttachmentMeta(attachmentMeta);
    if (attachmentMeta !== undefined && attachmentMeta !== null && !cleanAttachment) {
      res.status(400).json({ error: 'Invalid file attachment metadata.' });
      return;
    }

    const cleanReplyToId =
      typeof replyToId === 'string' && replyToId.trim().length > 0 && replyToId.length <= 64
        ? replyToId.trim()
        : null;

    const now = new Date().toISOString();
    const anyOnlineMember = group.memberIds.some(
      (id) => id !== user.id && store.users.find((u) => u.id === id)?.online
    );
    const message: StoredMessage = {
      id: crypto.randomUUID(),
      senderId: user.id,
      recipientId: `group:${group.id}`,
      groupId: group.id,
      ciphertext,
      iv,
      signature,
      senderFingerprint: user.publicKeys.fingerprint,
      algorithm: 'AES-256-GCM + ECDSA-P256',
      createdAt: now,
      status: anyOnlineMember ? 'delivered' : 'sent',
      readByUserIds: [user.id],
      replyToId: cleanReplyToId,
      attachmentMeta: cleanAttachment,
    };
    const idempKey =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim().slice(0, 128)
        : '';
    const cacheKey = idempKey ? `grp:${user.id}:${group.id}:${idempKey}` : '';
    if (cacheKey) {
      const cached = idempotencyStore.get(cacheKey);
      if (cached) {
        res.status(cached.status).json(cached.body);
        return;
      }
    }

    group.updatedAt = now;
    store.messages.push(message);
    saveStore();

    const clientMsg = sanitizeMessageForClient(message);
    for (const memberId of group.memberIds) {
      if (memberId !== user.id) {
        sendWsToUser(memberId, {
          type: 'message:new',
          scope: 'group',
          groupId: group.id,
          message: clientMsg,
        });
      }
    }

    const body = { message: clientMsg };
    if (cacheKey) {
      idempotencyStore.set(cacheKey, 201, body);
    }
    res.status(201).json(body);
  });

  app.post(
    '/api/groups/:groupId/messages/:messageId/reactions',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const userId = req.authUser!.id;
      const group = store.groups.find((g) => g.id === req.params.groupId);
      if (!group || !group.memberIds.includes(userId)) {
        res.status(403).json({ error: 'You are not a member of this group.' });
        return;
      }
      const rawEmoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!rawEmoji || rawEmoji.length > 16) {
        res.status(400).json({ error: 'Valid reaction emoji is required.' });
        return;
      }

      const msg = store.messages.find(
        (m) => m.id === req.params.messageId && m.groupId === group.id && !m.deletedForEveryone
      );
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      const currentReactions = { ...(msg.reactions || {}) };
      const existingUsers = currentReactions[rawEmoji] || [];
      if (existingUsers.includes(userId)) {
        const next = existingUsers.filter((id) => id !== userId);
        if (next.length === 0) delete currentReactions[rawEmoji];
        else currentReactions[rawEmoji] = next;
      } else {
        if (Object.keys(currentReactions).length >= 12 && !currentReactions[rawEmoji]) {
          res.status(400).json({ error: 'Reaction limit reached for this message.' });
          return;
        }
        currentReactions[rawEmoji] = [...existingUsers, userId];
      }
      msg.reactions = currentReactions;
      saveStore();

      for (const memberId of group.memberIds) {
        if (memberId !== userId) {
          sendWsToUser(memberId, {
            type: 'message:reaction',
            scope: 'group',
            groupId: group.id,
            messageId: msg.id,
            reactions: msg.reactions,
          });
        }
      }
      res.json({ messageId: msg.id, reactions: msg.reactions });
    }
  );

  app.delete(
    '/api/groups/:groupId/messages/:messageId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const userId = req.authUser!.id;
      const group = store.groups.find((g) => g.id === req.params.groupId);
      if (!group || !group.memberIds.includes(userId)) {
        res.status(403).json({ error: 'You are not a member of this group.' });
        return;
      }
      const msg = store.messages.find(
        (m) => m.id === req.params.messageId && m.groupId === group.id
      );
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';
      if (scope === 'everyone') {
        if (msg.senderId !== userId) {
          res.status(403).json({ error: 'Only the sender can delete a message for everyone.' });
          return;
        }
        msg.deletedForEveryone = true;
        msg.deletedAt = new Date().toISOString();
        msg.ciphertext = '';
        msg.iv = '';
        msg.signature = '';
        msg.attachmentMeta = null;
        saveStore();
        for (const memberId of group.memberIds) {
          if (memberId !== userId) {
            sendWsToUser(memberId, {
              type: 'message:deleted',
              scope: 'group',
              groupId: group.id,
              messageId: msg.id,
              deletedForEveryone: true,
            });
          }
        }
        res.json({ ok: true, scope: 'everyone', message: sanitizeMessageForClient(msg) });
        return;
      }

      msg.deletedForUserIds = Array.from(new Set([...(msg.deletedForUserIds || []), userId]));
      saveStore();
      res.json({ ok: true, scope: 'me', messageId: msg.id });
    }
  );

  app.post('/api/groups/:groupId/members', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const group = store.groups.find((g) => g.id === req.params.groupId);
    if (!group || !group.memberIds.includes(user.id)) {
      res.status(403).json({ error: 'You are not a member of this group.' });
      return;
    }
    const { memberId, wrappedKeyEnvelope } = req.body ?? {};
    if (typeof memberId !== 'string' || !memberId) {
      res.status(400).json({ error: 'Contact ID is required.' });
      return;
    }
    const isContact = store.contacts.some(
      (c) => c.ownerUserId === user.id && c.peerUserId === memberId
    );
    if (!isContact) {
      res.status(403).json({ error: 'You can only add your contacts to this group.' });
      return;
    }
    if (group.memberIds.includes(memberId)) {
      res.status(409).json({ error: 'Contact is already in this group.' });
      return;
    }
    if (
      !wrappedKeyEnvelope ||
      typeof wrappedKeyEnvelope.wrappedKey !== 'string' ||
      typeof wrappedKeyEnvelope.iv !== 'string' ||
      !validatePublicEcJwk(wrappedKeyEnvelope.senderEcdhPublicJwk)
    ) {
      res.status(400).json({ error: 'Valid encrypted group key envelope is required.' });
      return;
    }
    group.memberIds.push(memberId);
    group.wrappedKeys[memberId] = {
      wrappedKey: wrappedKeyEnvelope.wrappedKey,
      iv: wrappedKeyEnvelope.iv,
      senderId: user.id,
      senderEcdhPublicJwk: validatePublicEcJwk(wrappedKeyEnvelope.senderEcdhPublicJwk)!,
    };
    group.updatedAt = new Date().toISOString();
    saveStore();

    for (const id of group.memberIds) {
      if (id !== user.id) {
        sendWsToUser(id, {
          type: 'group:updated',
          group: serializeGroupForUser(group, id),
        });
      }
    }
    res.json({ group: serializeGroupForUser(group, user.id) });
  });

  app.delete('/api/groups/:groupId/members/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const group = store.groups.find((g) => g.id === req.params.groupId);
    if (!group || !group.memberIds.includes(userId)) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    group.memberIds = group.memberIds.filter((id) => id !== userId);
    delete group.wrappedKeys[userId];
    if (group.memberIds.length === 0) {
      store.groups = store.groups.filter((g) => g.id !== group.id);
    }
    saveStore();
    res.json({ ok: true });
  });

  // Export user data archive
  app.get('/api/account/export', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const contacts = store.contacts
      .filter((c) => c.ownerUserId === user.id)
      .map((c) => {
        const peer = store.users.find((u) => u.id === c.peerUserId);
        return {
          username: peer?.username,
          fullName: peer?.fullName,
          verified: c.verified,
        };
      });
    const messages = store.messages
      .filter((m) => m.senderId === user.id || m.recipientId === user.id)
      .map((m) => ({
        id: m.id,
        senderId: m.senderId,
        recipientId: m.recipientId,
        createdAt: m.createdAt,
        ciphertext: m.ciphertext,
        iv: m.iv,
      }));
    res.json({
      exportedAt: new Date().toISOString(),
      account: {
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      contacts,
      messages,
    });
  });

  // =========================================================================
  // Academic / Developer Role Authorization & Cryptography Evaluation Routes
  // =========================================================================
  app.get('/api/lab/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const configuredEnvPasscode = Boolean(process.env.CRYPTOCHAT_ACADEMIC_PASSCODE?.trim());
    const hasClaimedPasscode = Boolean(store.academicPasscodeHash);
    res.json({
      authorized: req.authUser!.role === 'academic_reviewer',
      role: req.authUser!.role,
      requiresSetupClaim: !configuredEnvPasscode && !hasClaimedPasscode,
    });
  });

  app.post('/api/lab/claim-role', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!checkIpRateLimit(req, res, 'academic-claim')) return;
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.trim().length < 6) {
      res.status(400).json({ error: 'Academic passcode must be at least 6 characters.' });
      return;
    }
    const cleanPasscode = passcode.trim();
    const envPasscode = process.env.CRYPTOCHAT_ACADEMIC_PASSCODE?.trim();

    if (envPasscode) {
      const providedBuf = crypto.createHash('sha256').update(cleanPasscode).digest();
      const expectedBuf = crypto.createHash('sha256').update(envPasscode).digest();
      if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        res.status(403).json({ error: 'Invalid academic evaluation passcode.' });
        return;
      }
    } else if (store.academicPasscodeHash && store.academicPasscodeSalt) {
      if (!verifyPassword(cleanPasscode, store.academicPasscodeHash, store.academicPasscodeSalt)) {
        res.status(403).json({ error: 'Invalid academic evaluation passcode.' });
        return;
      }
    } else {
      // First-run academic evaluation passcode setup when env secret is not configured
      const { hash, salt } = hashPassword(cleanPasscode);
      store.academicPasscodeHash = hash;
      store.academicPasscodeSalt = salt;
    }

    req.authUser!.role = 'academic_reviewer';
    saveStore();
    res.json({ authorized: true, user: sanitizeUser(req.authUser!) });
  });

  app.get(
    '/api/lab/documentation',
    requireAuth,
    requireAcademicRole,
    (_req: AuthedRequest, res: Response) => {
      res.json({
        authorized: true,
        modules: [
          {
            id: 'caesar',
            name: 'Caesar Cipher',
            classification: 'Monoalphabetic Shift Substitution (Educational Only)',
            weakness: '25-key search space; preserves single-letter frequency distribution.',
          },
          {
            id: 'playfair',
            name: 'Playfair Cipher',
            classification: '5×5 Digraph Substitution (Educational Only)',
            weakness: 'Symmetric digraph pairs and missing authentication remain vulnerable to frequency cryptanalysis.',
          },
          {
            id: 'vigenere',
            name: 'Vigenère Cipher',
            classification: 'Polyalphabetic Substitution (Educational Only)',
            weakness: 'Repeating key period exposed by Kasiski examination and index of coincidence.',
          },
        ],
        productionArchitecture: {
          keyExchange: 'ECDH (NIST P-256) with HKDF-SHA-256 key derivation',
          payloadEncryption: 'AES-256-GCM with unique 96-bit random IV and 128-bit authentication tag',
          signatures: 'ECDSA (P-256 / SHA-256) over IV || Ciphertext',
          passwordStorage: 'Per-user 16-byte random salt + scrypt (N=16384, r=8, p=1) + timingSafeEqual',
        },
      });
    }
  );

  // =========================================================================
  // User-Submitted Account Reports (Never captures plaintext messages or keys)
  // =========================================================================
  app.post('/api/reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const reporter = req.authUser!;
    const { reportedUserId, category, reason } = req.body ?? {};
    const validCategories: ReportCategory[] = [
      'spam',
      'harassment',
      'impersonation',
      'suspicious_activity',
      'other',
    ];
    if (typeof reportedUserId !== 'string' || !reportedUserId.trim()) {
      res.status(400).json({ error: 'Target account is required.' });
      return;
    }
    if (!validCategories.includes(category)) {
      res.status(400).json({ error: 'Invalid report category selected.' });
      return;
    }
    if (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 500) {
      res.status(400).json({ error: 'Report details must be between 10 and 500 characters.' });
      return;
    }
    if (reportedUserId === reporter.id) {
      res.status(400).json({ error: 'You cannot submit a report against your own account.' });
      return;
    }
    const target = store.users.find((u) => u.id === reportedUserId && !u.isInteractiveStudyPeer);
    if (!target) {
      res.status(404).json({ error: 'Reported account was not found.' });
      return;
    }

    const now = new Date().toISOString();
    const report: StoredUserReport = {
      id: crypto.randomUUID(),
      reporterUserId: reporter.id,
      reporterUsername: reporter.username,
      reporterEmail: reporter.email,
      reportedUserId: target.id,
      reportedUsername: target.username,
      reportedFullName: target.fullName,
      reportedEmail: target.email,
      category,
      reason: reason.trim(),
      status: 'pending',
      resolutionNote: '',
      reviewedByAdminId: null,
      reviewedByAdminUsername: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    store.reports.unshift(report);
    const clientIp = extractClientIp(req);
    recordSecurityEvent({
      type: 'account_reported',
      severity: category === 'suspicious_activity' || category === 'impersonation' ? 'medium' : 'low',
      userId: target.id,
      identifier: target.username,
      ipAddress: clientIp,
      approxLocation: approximateLocationFromIp(clientIp, req),
      summary: `Account report submitted for @${target.username} (${category.replace('_', ' ')}).`,
    });
    saveStore();
    res.status(201).json({
      report: {
        id: report.id,
        category: report.category,
        status: report.status,
        createdAt: report.createdAt,
      },
    });
  });

  // =========================================================================
  // Dedicated Administrator Authentication (Password + Mandatory MFA)
  // =========================================================================
  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    const hasAdmin = store.users.some((u) => u.role === 'admin' && !u.isInteractiveStudyPeer);
    const mfaDeliveryConfigured = Boolean(
      options.onOtpDispatched ||
        process.env.RESEND_API_KEY?.trim() ||
        process.env.OTP_WEBHOOK_URL?.trim()
    );
    res.json({
      configured: hasAdmin,
      mfaDeliveryConfigured,
    });
  });

  app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
    // Stricter dedicated rate limit for admin sign-in (10 attempts per 15 minutes per IP)
    if (!checkIpRateLimit(req, res, 'admin-login', 10)) return;

    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Administrator email/username and password are required.' });
      return;
    }

    const cleanIdentifier = identifier.trim().toLowerCase();
    const clientIp = extractClientIp(req);
    const ua = parseUserAgent(req.headers['user-agent'] || '');
    const now = new Date().toISOString();

    const adminLockKey = `admin:${cleanIdentifier}`;
    const lockState = accountLocks.get(adminLockKey);
    if (lockState && lockState.lockedUntil > Date.now()) {
      const mins = Math.max(1, Math.ceil((lockState.lockedUntil - Date.now()) / 60000));
      res.status(429).json({
        error: `Administrator sign-in temporarily locked after repeated failures. Try again in ${mins} minute(s).`,
      });
      return;
    }

    const user = store.users.find(
      (u) =>
        !u.isInteractiveStudyPeer &&
        (u.email === cleanIdentifier || u.username === cleanIdentifier)
    );

    const hasAdminConfigured = store.users.some(
      (u) => u.role === 'admin' && !u.isInteractiveStudyPeer
    );
    if (!hasAdminConfigured) {
      dummyPasswordWork(password);
      res.status(503).json({
        error:
          'Administrator account is not provisioned yet. Set CRYPTOCHAT_ADMIN_EMAIL and CRYPTOCHAT_ADMIN_PASSWORD in server environment variables.',
      });
      return;
    }

    const isPasswordValid =
      user && user.passwordHash && user.passwordSalt
        ? verifyPassword(password, user.passwordHash, user.passwordSalt)
        : (dummyPasswordWork(password), false);

    // Strictly require admin role and valid password — return generic error to avoid enumeration
    if (!user || user.role !== 'admin' || !isPasswordValid) {
      const nextFailures = (lockState?.failures ?? 0) + 1;
      const shouldLock = nextFailures >= 5;
      accountLocks.set(adminLockKey, {
        failures: nextFailures,
        lockedUntil: shouldLock ? Date.now() + 15 * 60 * 1000 : 0,
      });

      const intel = ipSecurityService.assessConnection(clientIp, req, {
        priorFailures: nextFailures,
        config: store.securityConfig,
      });
      recordLoginAttempt({
        userId: user?.id ?? null,
        identifier: cleanIdentifier,
        username: user?.username ?? null,
        email: user?.email ?? null,
        ipAddress: clientIp,
        approxLocation: intel.approxLocation,
        browser: ua.browser,
        os: ua.os,
        deviceType: ua.deviceType,
        status: 'failed',
        failureReason: user && user.role !== 'admin' ? 'Non-admin attempted admin login' : 'Invalid admin credentials',
        isNewDevice: false,
        isUnusual: true,
        unusualReason: shouldLock
          ? 'Admin account temporarily locked after 5 failed attempts'
          : user && user.role !== 'admin'
            ? 'Standard user attempted Admin Sign In'
            : 'Failed administrator sign-in attempt',
        ipType: intel.ipType,
        isp: intel.isp,
        riskScore: Math.max(intel.riskScore, shouldLock ? 85 : 55),
        riskLevel: shouldLock ? 'high' : 'medium',
        riskSignals: intel.riskSignals,
        vpnDetected: intel.vpnDetected,
        proxyDetected: intel.proxyDetected,
        torDetected: intel.torDetected,
        createdAt: now,
      });
      recordSecurityEvent({
        type: shouldLock ? 'admin_login_lockout' : 'admin_login_failed',
        severity: 'high',
        userId: user?.id ?? null,
        identifier: cleanIdentifier,
        ipAddress: clientIp,
        approxLocation: intel.approxLocation,
        summary: user && user.role !== 'admin'
          ? `Non-administrator @${user.username} attempted Admin Sign In.`
          : `Failed administrator sign-in attempt for "${cleanIdentifier}"${shouldLock ? ' (locked 15m)' : ''}.`,
      });
      saveStore();
      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock
          ? 'Too many failed administrator sign-in attempts. Locked for 15 minutes.'
          : 'Invalid administrator credentials.',
      });
      return;
    }

    if (user.status === 'suspended' || user.status === 'banned') {
      res.status(403).json({ error: 'This administrator account is currently disabled.' });
      return;
    }

    accountLocks.delete(adminLockKey);

    // Invalidate prior unconsumed admin MFA challenges for this admin
    store.otpChallenges = (store.otpChallenges || []).map((c) =>
      c.userId === user.id && c.purpose === 'admin_login' && !c.consumed
        ? { ...c, consumed: true }
        : c
    );

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = hashPassword(otpCode);
    const challengeId = crypto.randomUUID();
    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + 5 * 60 * 1000).toISOString();
    const resendAvailableAt = new Date(nowMs + 60 * 1000).toISOString();
    const maskedDestination = maskEmailAddress(user.email);

    const challenge: StoredOtpChallenge = {
      id: challengeId,
      userId: user.id,
      identifier: cleanIdentifier,
      email: user.email,
      maskedDestination,
      codeHash,
      codeSalt,
      attempts: 0,
      maxAttempts: 5,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt,
      resendAvailableAt,
      consumed: false,
      rememberMe: false, // Admin sessions never use 30-day persistence
      priorFailures: lockState?.failures ?? 0,
      ipAddress: clientIp,
      browser: ua.browser,
      os: ua.os,
      deviceType: ua.deviceType,
      purpose: 'admin_login',
    };

    try {
      const dispatchResult = await dispatchOtpChallenge({
        userId: user.id,
        email: user.email,
        challengeId,
        code: otpCode,
      });

      if (!dispatchResult.delivered && process.env.NODE_ENV === 'production') {
        res.status(503).json({
          error:
            'Mandatory administrator MFA delivery is unavailable until RESEND_API_KEY or OTP_WEBHOOK_URL is configured.',
        });
        return;
      }

      store.otpChallenges.push(challenge);
      if (store.otpChallenges.length > 500) {
        store.otpChallenges = store.otpChallenges.slice(-500);
      }
      saveStore();

      res.json({
        requiresMfa: true,
        challengeId: challenge.id,
        maskedDestination,
        expiresInSeconds: 300,
        resendCooldownSeconds: 60,
        deliveryConfigured: dispatchResult.delivered,
      });
    } catch {
      res.status(503).json({
        error: 'Unable to send administrator verification code right now. Please try again shortly.',
      });
    }
  });

  app.post('/api/admin/auth/mfa/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'admin-mfa-verify', 10)) return;

    const { challengeId, code } = req.body ?? {};
    if (typeof challengeId !== 'string' || typeof code !== 'string') {
      res.status(400).json({ error: 'Verification challenge and 6-digit MFA code are required.' });
      return;
    }

    const cleanCode = code.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({ error: 'Invalid or expired MFA code.' });
      return;
    }

    const challenge = (store.otpChallenges || []).find(
      (c) => c.id === challengeId && c.purpose === 'admin_login'
    );
    if (!challenge || challenge.consumed) {
      res.status(401).json({ error: 'Invalid or expired MFA code.' });
      return;
    }
    if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
      challenge.consumed = true;
      saveStore();
      res.status(401).json({ error: 'MFA verification code has expired. Please sign in again.' });
      return;
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      challenge.consumed = true;
      saveStore();
      res.status(429).json({
        error: 'Too many invalid MFA attempts. Please restart administrator sign-in.',
      });
      return;
    }

    if (!verifyPassword(cleanCode, challenge.codeHash, challenge.codeSalt)) {
      challenge.attempts += 1;
      const exhausted = challenge.attempts >= challenge.maxAttempts;
      if (exhausted) {
        challenge.consumed = true;
        const clientIp = extractClientIp(req);
        recordSecurityEvent({
          type: 'admin_mfa_failed',
          severity: 'high',
          userId: challenge.userId,
          identifier: challenge.identifier,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Administrator MFA challenge locked after ${challenge.maxAttempts} invalid codes.`,
        });
      }
      saveStore();
      res.status(exhausted ? 429 : 401).json({
        error: exhausted
          ? 'Too many invalid MFA attempts. Please restart administrator sign-in.'
          : 'Invalid or expired MFA code.',
      });
      return;
    }

    const user = store.users.find(
      (u) => u.id === challenge.userId && !u.isInteractiveStudyPeer && u.role === 'admin'
    );
    if (!user || user.status === 'suspended' || user.status === 'banned') {
      challenge.consumed = true;
      saveStore();
      res.status(403).json({ error: 'Administrator account is unavailable.' });
      return;
    }

    challenge.consumed = true;
    const clientIp = extractClientIp(req);
    recordAuditLog({
      adminUserId: user.id,
      adminUsername: user.username,
      action: 'admin_login_success',
      targetType: 'user',
      targetId: user.id,
      targetLabel: `@${user.username}`,
      summary: `Administrator @${user.username} signed in with mandatory MFA.`,
      ipAddress: clientIp,
    });
    issueAuthenticatedSession(req, res, user, {
      identifier: challenge.identifier,
      rememberMe: false,
      priorFailures: challenge.priorFailures ?? 0,
      methodLabel: 'Admin Sign In + Mandatory MFA',
      isAdminSession: true,
      adminMfaVerified: true,
    });
  });

  app.post('/api/admin/auth/mfa/resend', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, 'admin-mfa-resend', 10)) return;

    const { challengeId } = req.body ?? {};
    if (typeof challengeId !== 'string' || !challengeId.trim()) {
      res.status(400).json({ error: 'Challenge ID is required.' });
      return;
    }
    const prev = (store.otpChallenges || []).find(
      (c) => c.id === challengeId.trim() && c.purpose === 'admin_login'
    );
    if (!prev || prev.consumed) {
      res.status(404).json({ error: 'MFA challenge is no longer active. Please sign in again.' });
      return;
    }
    const waitMs = new Date(prev.resendAvailableAt).getTime() - Date.now();
    if (waitMs > 0) {
      res.status(429).json({
        error: `Please wait ${Math.ceil(waitMs / 1000)} seconds before requesting a new code.`,
      });
      return;
    }
    const user = store.users.find(
      (u) => u.id === prev.userId && u.role === 'admin' && u.status === 'active'
    );
    if (!user) {
      res.status(403).json({ error: 'Administrator account unavailable.' });
      return;
    }

    prev.consumed = true;
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = hashPassword(otpCode);
    const nowMs = Date.now();
    const nextChallenge: StoredOtpChallenge = {
      ...prev,
      id: crypto.randomUUID(),
      codeHash,
      codeSalt,
      attempts: 0,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
      resendAvailableAt: new Date(nowMs + 60 * 1000).toISOString(),
      consumed: false,
      purpose: 'admin_login',
    };

    try {
      const dispatchResult = await dispatchOtpChallenge({
        userId: user.id,
        email: user.email,
        challengeId: nextChallenge.id,
        code: otpCode,
      });
      if (!dispatchResult.delivered && process.env.NODE_ENV === 'production') {
        res.status(503).json({
          error: 'MFA email delivery is unavailable until RESEND_API_KEY or OTP_WEBHOOK_URL is configured.',
        });
        return;
      }
      store.otpChallenges = [...(store.otpChallenges || []), nextChallenge].slice(-500);
      saveStore();
      res.json({
        requiresMfa: true,
        challengeId: nextChallenge.id,
        maskedDestination: nextChallenge.maskedDestination,
        expiresInSeconds: 300,
        resendCooldownSeconds: 60,
        deliveryConfigured: dispatchResult.delivered,
      });
    } catch {
      res.status(503).json({ error: 'Unable to resend administrator MFA code right now.' });
    }
  });

  // =========================================================================
  // Administrator Authorization & Admin Panel APIs (Zero Private Content Access)
  // =========================================================================
  app.get('/api/admin/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const hasAnyAdmin = store.users.some((u) => u.role === 'admin');
    const envConfigured = Boolean(process.env.CRYPTOCHAT_ADMIN_PASSCODE?.trim());
    res.json({
      isAdmin: req.authUser!.role === 'admin' && Boolean(req.authSession?.adminMfaVerified),
      hasAnyAdmin,
      envConfigured,
    });
  });

  app.post('/api/admin/claim-role', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!checkIpRateLimit(req, res, 'admin-claim')) return;

    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.trim().length < 8) {
      res.status(400).json({ error: 'Administrator passcode must be at least 8 characters.' });
      return;
    }

    const cleanPasscode = passcode.trim();
    const envPasscode = process.env.CRYPTOCHAT_ADMIN_PASSCODE?.trim();
    const clientIp = extractClientIp(req);
    const hasOtherAdmin = store.users.some(
      (u) => u.role === 'admin' && u.id !== req.authUser!.id
    );

    if (envPasscode) {
      const providedBuf = crypto.createHash('sha256').update(cleanPasscode).digest();
      const expectedBuf = crypto.createHash('sha256').update(envPasscode).digest();
      if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        recordSecurityEvent({
          type: 'unauthorized_access',
          severity: 'high',
          userId: req.authUser!.id,
          identifier: req.authUser!.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Invalid administrator elevation passcode submitted by @${req.authUser!.username}.`,
        });
        saveStore();
        res.status(403).json({ error: 'Invalid administrator passcode.' });
        return;
      }
    } else if (hasOtherAdmin) {
      recordSecurityEvent({
        type: 'unauthorized_access',
        severity: 'high',
        userId: req.authUser!.id,
        identifier: req.authUser!.username,
        ipAddress: clientIp,
        approxLocation: approximateLocationFromIp(clientIp, req),
        summary: `Blocked self-elevation attempt by @${req.authUser!.username}; an administrator already exists.`,
      });
      saveStore();
      res.status(403).json({
        error: 'An administrator account already exists. Ask an existing administrator to grant access.',
      });
      return;
    } else if (store.adminPasscodeHash && store.adminPasscodeSalt) {
      if (!verifyPassword(cleanPasscode, store.adminPasscodeHash, store.adminPasscodeSalt)) {
        recordSecurityEvent({
          type: 'unauthorized_access',
          severity: 'high',
          userId: req.authUser!.id,
          identifier: req.authUser!.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Invalid administrator setup passcode submitted by @${req.authUser!.username}.`,
        });
        saveStore();
        res.status(403).json({ error: 'Invalid administrator passcode.' });
        return;
      }
    } else {
      const { hash, salt } = hashPassword(cleanPasscode);
      store.adminPasscodeHash = hash;
      store.adminPasscodeSalt = salt;
    }

    req.authUser!.role = 'admin';
    if (req.authSession) {
      req.authSession.isAdminSession = true;
      req.authSession.adminMfaVerified = true;
    }
    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'admin_role_claimed',
      targetType: 'user',
      targetId: req.authUser!.id,
      targetLabel: `@${req.authUser!.username}`,
      summary: `Administrator authorization granted to @${req.authUser!.username}.`,
      ipAddress: clientIp,
    });
    saveStore();
    res.json({ authorized: true, user: sanitizeUser(req.authUser!) });
  });

  app.get('/api/admin/dashboard', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const registeredUsers = store.users.filter((u) => !u.isInteractiveStudyPeer);
    const activeUsers = registeredUsers.filter((u) => normalizeAccountStatus(u.status) === 'active').length;
    const suspendedUsers = registeredUsers.filter((u) => u.status === 'suspended').length;
    const bannedUsers = registeredUsers.filter((u) => u.status === 'banned').length;
    const nowMs = Date.now();
    const dayAgoMs = nowMs - 24 * 60 * 60 * 1000;
    const newRegistrations24h = registeredUsers.filter(
      (u) => new Date(u.createdAt).getTime() >= dayAgoMs
    ).length;
    const realUserIds = new Set(registeredUsers.map((u) => u.id));
    const activeSessions = store.sessions.filter(
      (s) => realUserIds.has(s.userId) && new Date(s.expiresAt).getTime() >= nowMs
    ).length;

    const serializedAll = registeredUsers.map(serializeAdminUser);
    const riskThreshold = store.securityConfig?.vpnElevatedRiskThreshold ?? DEFAULT_SECURITY_CONFIG.vpnElevatedRiskThreshold;
    const suspiciousAccounts = serializedAll.filter((u) => (u.riskScore ?? 0) >= riskThreshold).length;
    const reportedUsers = new Set(store.reports.map((r) => r.reportedUserId)).size;

    const totalSuccessfulLogins = store.loginEvents.filter((l) => l.status === 'success').length;
    const totalFailedLogins = store.loginEvents.filter((l) => l.status === 'failed').length;
    const flaggedConnectionsCount = store.loginEvents.filter(
      (l) => l.isUnusual || l.vpnDetected || l.proxyDetected || l.torDetected || (l.riskScore ?? 0) >= riskThreshold
    ).length;
    const vpnProxyCount = store.loginEvents.filter(
      (l) => l.vpnDetected || l.proxyDetected || l.torDetected
    ).length;
    const pendingReports = store.reports.filter(
      (r) => r.status === 'pending' || r.status === 'under_review'
    ).length;

    const recentRegistrations = [...serializedAll]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);

    const recentSecurityEvents = store.securityEvents.slice(0, 8);

    // Real 7-day UTC daily buckets computed strictly from store.loginEvents
    const loginTrend: Array<{ date: string; label: string; success: number; failed: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
      const isoDay = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      let success = 0;
      let failed = 0;
      for (const ev of store.loginEvents) {
        if (ev.createdAt.slice(0, 10) === isoDay) {
          if (ev.status === 'success') success += 1;
          else failed += 1;
        }
      }
      loginTrend.push({ date: isoDay, label, success, failed });
    }

    const feedbackList = store.feedbacks || [];
    const averageFeedbackRating =
      feedbackList.length > 0
        ? Number(
            (
              feedbackList.reduce((acc, f) => acc + f.rating, 0) / feedbackList.length
            ).toFixed(2)
          )
        : null;

    res.json({
      totalUsers: registeredUsers.length,
      activeUsers,
      suspendedUsers,
      bannedUsers,
      newRegistrations24h,
      suspiciousAccounts,
      reportedUsers,
      flaggedConnectionsCount,
      vpnProxyCount,
      activeSessions,
      totalSuccessfulLogins,
      totalFailedLogins,
      pendingReports,
      feedbackCount: feedbackList.length,
      averageFeedbackRating,
      recentRegistrations,
      recentSecurityEvents,
      loginTrend,
    });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all';
    const riskFilter = typeof req.query.risk === 'string' ? req.query.risk : 'all';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '10'), 10) || 10));

    let list = store.users.filter((u) => !u.isInteractiveStudyPeer);
    if (statusFilter === 'active' || statusFilter === 'suspended' || statusFilter === 'banned') {
      list = list.filter((u) => normalizeAccountStatus(u.status) === statusFilter);
    }
    if (roleFilter === 'user' || roleFilter === 'academic_reviewer' || roleFilter === 'admin') {
      list = list.filter((u) => (u.role || 'user') === roleFilter);
    }
    if (search) {
      list = list.filter(
        (u) =>
          u.id.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          u.username.toLowerCase().includes(search) ||
          u.fullName.toLowerCase().includes(search)
      );
    }

    let serialized = [...list]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(serializeAdminUser);

    if (riskFilter === 'elevated') {
      const threshold = store.securityConfig?.vpnElevatedRiskThreshold ?? DEFAULT_SECURITY_CONFIG.vpnElevatedRiskThreshold;
      serialized = serialized.filter((u) => (u.riskScore ?? 0) >= threshold);
    }

    const total = serialized.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const users = serialized.slice(start, start + limit);

    res.json({ users, total, page: safePage, limit, totalPages });
  });

  app.get('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
    if (!target) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const nowMs = Date.now();
    // Safe session metadata only — NEVER tokenHash, csrfTokenHash, or encryptedCsrfToken
    const sessions = store.sessions
      .filter((s) => s.userId === target.id && new Date(s.expiresAt).getTime() >= nowMs)
      .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
      .map((s) => {
        const latestMatch = store.loginEvents.find(
          (l) => l.userId === target.id && l.ipAddress === s.ipAddress
        );
        return {
          id: s.id,
          deviceName: s.deviceName,
          browser: s.browser,
          os: s.os,
          ipAddress: s.ipAddress,
          approxLocation: latestMatch?.approxLocation || approximateLocationFromIp(s.ipAddress),
          ipType: latestMatch?.ipType || 'unknown',
          riskScore: latestMatch?.riskScore ?? 0,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          expiresAt: s.expiresAt,
        };
      });
    const loginHistory = store.loginEvents
      .filter((l) => l.userId === target.id || l.identifier === target.username || l.identifier === target.email)
      .slice(0, 40);
    const securityEvents = store.securityEvents
      .filter((e) => e.userId === target.id || e.identifier === target.username)
      .slice(0, 30);
    const repeatReportCount = store.reports.filter((r) => r.reportedUserId === target.id).length;
    const reports = store.reports
      .filter((r) => r.reportedUserId === target.id)
      .map((r) => ({
        ...r,
        reportedAccountStatus: normalizeAccountStatus(target.status),
        repeatReportCount,
      }));

    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'user_record_viewed',
      targetType: 'user',
      targetId: target.id,
      targetLabel: `@${target.username}`,
      summary: `Viewed security record metadata for @${target.username} (no message access).`,
      ipAddress: extractClientIp(req),
    });
    saveStore();

    res.json({
      user: serializeAdminUser(target),
      sessions,
      loginHistory,
      securityEvents,
      reports,
    });
  });

  app.get('/api/admin/users/:id/export', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
    if (!target) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const userSummary = serializeAdminUser(target);
    const loginHistory = store.loginEvents
      .filter((l) => l.userId === target.id || l.identifier === target.username || l.identifier === target.email)
      .slice(0, 200);
    const reports = store.reports.filter((r) => r.reportedUserId === target.id);
    const securityEvents = store.securityEvents
      .filter((e) => e.userId === target.id || e.identifier === target.username)
      .slice(0, 100);
    const clientIp = extractClientIp(req);

    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'record_exported',
      targetType: 'user',
      targetId: target.id,
      targetLabel: `@${target.username}`,
      summary: `Exported ${format.toUpperCase()} security record for @${target.username} (no private messages or secrets).`,
      ipAddress: clientIp,
    });
    saveStore();

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="cryptochat-security-${target.username}.json"`);
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            disclaimer:
              'IP-based locations are approximate network estimates and never represent exact physical addresses or verified VPN origin IPs. Private messages, attachments, passwords, and tokens are strictly excluded.',
            user: userSummary,
            loginHistory,
            securityEvents,
            reports,
          },
          null,
          2
        )
      );
      return;
    }

    const csv = safeCsvExporter.serialize(
      [
        'Record Type',
        'Timestamp (UTC)',
        'User ID',
        'Username',
        'Email',
        'Status',
        'IP Address',
        'Approx Location (Not GPS)',
        'Network Type',
        'ISP / Label',
        'Risk Score',
        'VPN/Proxy/Tor',
        'Browser / OS / Device',
        'Details',
      ],
      [
        [
          'ACCOUNT_SUMMARY',
          userSummary.createdAt,
          userSummary.id,
          userSummary.username,
          userSummary.email,
          userSummary.status,
          userSummary.registrationIp || '',
          userSummary.registrationApproxLocation || '',
          userSummary.registrationNetworkType || '',
          '',
          userSummary.riskScore,
          '',
          '',
          `Role=${userSummary.role}; Provider=${userSummary.authProvider}; EmailVerified=${userSummary.emailVerified}; Reports=${userSummary.reportCount}`,
        ],
        ...loginHistory.map((l) => [
          `LOGIN_${l.status.toUpperCase()}`,
          l.createdAt,
          userSummary.id,
          userSummary.username,
          userSummary.email,
          l.status,
          l.ipAddress,
          l.approxLocation,
          l.ipType || 'unknown',
          l.isp || '',
          l.riskScore ?? 0,
          [l.vpnDetected ? 'VPN' : '', l.proxyDetected ? 'Proxy' : '', l.torDetected ? 'Tor' : ''].filter(Boolean).join('|') || 'None',
          `${l.browser} / ${l.os} / ${l.deviceType}`,
          l.unusualReason || l.failureReason || '',
        ]),
        ...securityEvents.map((e) => [
          'SECURITY_EVENT',
          e.createdAt,
          userSummary.id,
          userSummary.username,
          userSummary.email,
          e.severity,
          e.ipAddress,
          e.approxLocation,
          '',
          '',
          '',
          '',
          '',
          `${e.type}: ${e.summary}`,
        ]),
        ...reports.map((r) => [
          'FRAUD_REPORT',
          r.createdAt,
          userSummary.id,
          userSummary.username,
          userSummary.email,
          r.status,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          `Category=${r.category}; Reporter=@${r.reporterUsername}; Reason=${r.reason}`,
        ]),
      ]
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cryptochat-security-${target.username}.csv"`);
    res.send(csv);
  });

  app.get('/api/admin/sessions', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const nowMs = Date.now();
    const userMap = new Map(
      store.users.filter((u) => !u.isInteractiveStudyPeer).map((u) => [u.id, u])
    );

    let list = store.sessions
      .filter((s) => userMap.has(s.userId) && new Date(s.expiresAt).getTime() >= nowMs)
      .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
      .map((s) => {
        const user = userMap.get(s.userId)!;
        const latestMatch = store.loginEvents.find(
          (l) => l.userId === s.userId && l.ipAddress === s.ipAddress
        );
        return {
          id: s.id,
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          email: user.email,
          userStatus: normalizeAccountStatus(user.status),
          deviceName: s.deviceName,
          browser: s.browser,
          os: s.os,
          ipAddress: s.ipAddress,
          approxLocation: latestMatch?.approxLocation || approximateLocationFromIp(s.ipAddress),
          ipType: latestMatch?.ipType || 'unknown',
          isp: latestMatch?.isp || 'Unknown / Approximate',
          riskScore: latestMatch?.riskScore ?? 0,
          vpnDetected: Boolean(latestMatch?.vpnDetected),
          proxyDetected: Boolean(latestMatch?.proxyDetected),
          torDetected: Boolean(latestMatch?.torDetected),
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          expiresAt: s.expiresAt,
        };
      });

    if (search) {
      list = list.filter(
        (s) =>
          s.username.toLowerCase().includes(search) ||
          s.email.toLowerCase().includes(search) ||
          s.userId.toLowerCase().includes(search) ||
          s.ipAddress.toLowerCase().includes(search) ||
          s.browser.toLowerCase().includes(search) ||
          s.os.toLowerCase().includes(search)
      );
    }

    res.json({ sessions: list, total: list.length });
  });

  app.delete(
    '/api/admin/users/:id/sessions/:sessionId',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const before = store.sessions.length;
      store.sessions = store.sessions.filter(
        (s) => !(s.userId === target.id && s.id === req.params.sessionId)
      );
      if (store.sessions.length === before) {
        res.status(404).json({ error: 'Active session not found.' });
        return;
      }
      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action: 'session_revoked',
        targetType: 'session',
        targetId: req.params.sessionId,
        targetLabel: `@${target.username}`,
        summary: `Terminated session ${req.params.sessionId.slice(0, 8)} for @${target.username}.`,
        ipAddress: extractClientIp(req),
      });
      saveStore();
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/users/:id/sessions/revoke-all',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const keepCurrentAdminSession =
        target.id === req.authUser!.id ? req.authSession?.id : null;
      const before = store.sessions.length;
      store.sessions = store.sessions.filter((s) => {
        if (s.userId !== target.id) return true;
        return keepCurrentAdminSession ? s.id === keepCurrentAdminSession : false;
      });
      const revokedCount = before - store.sessions.length;
      if (!keepCurrentAdminSession) {
        target.online = false;
      }
      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action: 'sessions_revoked_all',
        targetType: 'user',
        targetId: target.id,
        targetLabel: `@${target.username}`,
        summary: `Terminated ${revokedCount} active session(s) for @${target.username}.`,
        ipAddress: extractClientIp(req),
      });
      saveStore();
      res.json({ ok: true, revokedCount });
    }
  );

  app.post(
    '/api/admin/users/:id/status',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const { status, reason } = req.body ?? {};
      if (status !== 'active' && status !== 'suspended' && status !== 'banned') {
        res.status(400).json({ error: 'Status must be active, suspended, or banned.' });
        return;
      }
      if (target.id === req.authUser!.id && (status === 'suspended' || status === 'banned')) {
        res.status(400).json({ error: 'You cannot suspend or ban your own administrator account.' });
        return;
      }

      const now = new Date().toISOString();
      const clientIp = extractClientIp(req);
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 240) : '';

      target.status = status;
      if (status === 'banned') {
        target.bannedAt = now;
        target.banReason = cleanReason || 'Banned by administrator.';
        target.suspendedAt = null;
        target.suspensionReason = null;
        target.online = false;
        store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      } else if (status === 'suspended') {
        target.suspendedAt = now;
        target.suspensionReason = cleanReason || 'Suspended by administrator.';
        target.bannedAt = null;
        target.banReason = null;
        target.online = false;
        store.sessions = store.sessions.filter((s) => s.userId !== target.id);
      } else {
        target.suspendedAt = null;
        target.suspensionReason = null;
        target.bannedAt = null;
        target.banReason = null;
      }

      recordSecurityEvent({
        type:
          status === 'banned'
            ? 'account_banned'
            : status === 'suspended'
              ? 'account_suspended'
              : 'account_activated',
        severity: status === 'banned' ? 'high' : status === 'suspended' ? 'medium' : 'low',
        userId: target.id,
        identifier: target.username,
        ipAddress: clientIp,
        approxLocation: approximateLocationFromIp(clientIp, req),
        summary: `Account @${target.username} marked ${status} by administrator @${req.authUser!.username}.`,
      });
      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action:
          status === 'banned'
            ? 'user_banned'
            : status === 'suspended'
              ? 'user_suspended'
              : 'user_activated',
        targetType: 'user',
        targetId: target.id,
        targetLabel: `@${target.username}`,
        summary:
          status === 'banned'
            ? `Banned @${target.username}${cleanReason ? ` (${cleanReason})` : ''}.`
            : status === 'suspended'
              ? `Suspended @${target.username}${cleanReason ? ` (${cleanReason})` : ''}.`
              : `Restored @${target.username} to active status.`,
        ipAddress: clientIp,
      });
      saveStore();
      res.json({ user: serializeAdminUser(target) });
    }
  );

  app.post(
    '/api/admin/users/:id/role',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const target = store.users.find((u) => u.id === req.params.id && !u.isInteractiveStudyPeer);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const { role } = req.body ?? {};
      if (role !== 'user' && role !== 'academic_reviewer' && role !== 'admin') {
        res.status(400).json({ error: 'Invalid role specified.' });
        return;
      }
      const adminCount = store.users.filter((u) => u.role === 'admin').length;
      if (target.id === req.authUser!.id && role !== 'admin' && adminCount <= 1) {
        res.status(400).json({ error: 'Cannot remove administrator role from the sole admin account.' });
        return;
      }

      const prevRole = target.role;
      target.role = role;
      const clientIp = extractClientIp(req);
      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action: 'user_role_updated',
        targetType: 'user',
        targetId: target.id,
        targetLabel: `@${target.username}`,
        summary: `Changed role for @${target.username} from ${prevRole} to ${role}.`,
        ipAddress: clientIp,
      });
      saveStore();
      res.json({ user: serializeAdminUser(target) });
    }
  );

  app.get('/api/admin/logins', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const flaggedFilter = typeof req.query.flagged === 'string' ? req.query.flagged : 'all';
    const riskLevelFilter = typeof req.query.riskLevel === 'string' ? req.query.riskLevel : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '15'), 10) || 15));

    let list = [...store.loginEvents];
    if (statusFilter === 'success' || statusFilter === 'failed') {
      list = list.filter((l) => l.status === statusFilter);
    }
    if (flaggedFilter === 'unusual') {
      list = list.filter((l) => l.isUnusual);
    } else if (flaggedFilter === 'new_device') {
      list = list.filter((l) => l.isNewDevice);
    } else if (flaggedFilter === 'vpn_proxy_tor') {
      list = list.filter((l) => l.vpnDetected || l.proxyDetected || l.torDetected);
    }
    if (riskLevelFilter === 'low' || riskLevelFilter === 'medium' || riskLevelFilter === 'high') {
      list = list.filter((l) => (l.riskLevel || 'low') === riskLevelFilter);
    }
    if (fromDate) {
      list = list.filter((l) => l.createdAt.slice(0, 10) >= fromDate);
    }
    if (toDate) {
      list = list.filter((l) => l.createdAt.slice(0, 10) <= toDate);
    }
    if (search) {
      list = list.filter(
        (l) =>
          l.identifier.toLowerCase().includes(search) ||
          (l.email && l.email.toLowerCase().includes(search)) ||
          (l.username && l.username.toLowerCase().includes(search)) ||
          l.ipAddress.toLowerCase().includes(search) ||
          l.approxLocation.toLowerCase().includes(search) ||
          (l.isp && l.isp.toLowerCase().includes(search)) ||
          l.browser.toLowerCase().includes(search)
      );
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      logs: list.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      summary: {
        totalRecorded: store.loginEvents.length,
        successCount: store.loginEvents.filter((l) => l.status === 'success').length,
        failedCount: store.loginEvents.filter((l) => l.status === 'failed').length,
        unusualCount: store.loginEvents.filter((l) => l.isUnusual).length,
        newDeviceCount: store.loginEvents.filter((l) => l.isNewDevice).length,
        vpnProxyTorCount: store.loginEvents.filter(
          (l) => l.vpnDetected || l.proxyDetected || l.torDetected
        ).length,
        highRiskCount: store.loginEvents.filter((l) => l.riskLevel === 'high').length,
      },
    });
  });

  app.get('/api/admin/security', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const severityFilter = typeof req.query.severity === 'string' ? req.query.severity : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '15'), 10) || 15));

    let list = [...store.securityEvents];
    if (['low', 'medium', 'high', 'critical'].includes(severityFilter)) {
      list = list.filter((e) => e.severity === severityFilter);
    }
    if (search) {
      list = list.filter(
        (e) =>
          e.summary.toLowerCase().includes(search) ||
          e.type.toLowerCase().includes(search) ||
          (e.identifier && e.identifier.toLowerCase().includes(search)) ||
          e.ipAddress.toLowerCase().includes(search)
      );
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      events: list.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      counts: {
        high: store.securityEvents.filter((e) => e.severity === 'high' || e.severity === 'critical').length,
        medium: store.securityEvents.filter((e) => e.severity === 'medium').length,
        low: store.securityEvents.filter((e) => e.severity === 'low').length,
      },
    });
  });

  app.get('/api/admin/reports/export', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const csv = safeCsvExporter.serialize(
      [
        'Report ID',
        'Created At (UTC)',
        'Status',
        'Category',
        'Reporter Username',
        'Reported User ID',
        'Reported Username',
        'Reported Email',
        'Repeat Report Count',
        'Reason',
        'Resolution Note',
        'Reviewed By',
        'Reviewed At',
      ],
      store.reports.map((r) => [
        r.id,
        r.createdAt,
        r.status,
        r.category,
        r.reporterUsername,
        r.reportedUserId,
        r.reportedUsername,
        r.reportedEmail,
        store.reports.filter((other) => other.reportedUserId === r.reportedUserId).length,
        r.reason,
        r.resolutionNote || '',
        r.reviewedByAdminUsername || '',
        r.reviewedAt || '',
      ])
    );
    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'reports_exported',
      targetType: 'report',
      targetId: null,
      targetLabel: 'All Reports',
      summary: `Exported ${store.reports.length} fraud/safety report record(s) as CSV.`,
      ipAddress: extractClientIp(req),
    });
    saveStore();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cryptochat-fraud-reports.csv"');
    res.send(csv);
  });

  app.get('/api/admin/reports', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '12'), 10) || 12));

    const countsByReported = new Map<string, number>();
    for (const r of store.reports) {
      countsByReported.set(r.reportedUserId, (countsByReported.get(r.reportedUserId) ?? 0) + 1);
    }

    let list = store.reports.map((r) => {
      const targetUser = store.users.find((u) => u.id === r.reportedUserId);
      return {
        ...r,
        reportedAccountStatus: normalizeAccountStatus(targetUser?.status),
        repeatReportCount: countsByReported.get(r.reportedUserId) ?? 1,
      };
    });

    if (['pending', 'under_review', 'reviewed', 'resolved', 'rejected'].includes(statusFilter)) {
      list = list.filter((r) => r.status === statusFilter);
    }
    if (search) {
      list = list.filter(
        (r) =>
          r.reportedUsername.toLowerCase().includes(search) ||
          r.reportedEmail.toLowerCase().includes(search) ||
          r.reporterUsername.toLowerCase().includes(search) ||
          r.reason.toLowerCase().includes(search)
      );
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      reports: list.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      counts: {
        pending: store.reports.filter((r) => r.status === 'pending').length,
        under_review: store.reports.filter((r) => r.status === 'under_review').length,
        reviewed: store.reports.filter((r) => r.status === 'reviewed').length,
        resolved: store.reports.filter((r) => r.status === 'resolved').length,
        rejected: store.reports.filter((r) => r.status === 'rejected').length,
      },
    });
  });

  app.patch(
    '/api/admin/reports/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const report = store.reports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      const { status, resolutionNote, suspendReportedUser, banReportedUser } = req.body ?? {};
      if (!['pending', 'under_review', 'reviewed', 'resolved', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Invalid report status.' });
        return;
      }

      const now = new Date().toISOString();
      const clientIp = extractClientIp(req);
      report.status = status;
      report.resolutionNote =
        typeof resolutionNote === 'string'
          ? resolutionNote.trim().slice(0, 400)
          : report.resolutionNote;
      report.reviewedByAdminId = req.authUser!.id;
      report.reviewedByAdminUsername = req.authUser!.username;
      report.reviewedAt = now;
      report.updatedAt = now;

      const targetUser = store.users.find((u) => u.id === report.reportedUserId);
      let actionNote = '';
      if (banReportedUser === true && targetUser && targetUser.id !== req.authUser!.id) {
        targetUser.status = 'banned';
        targetUser.bannedAt = now;
        targetUser.banReason =
          report.resolutionNote || `Banned during review of report ${report.id.slice(0, 8)}.`;
        targetUser.suspendedAt = null;
        targetUser.suspensionReason = null;
        targetUser.online = false;
        store.sessions = store.sessions.filter((s) => s.userId !== targetUser.id);
        actionNote = ' and banned account';
        recordSecurityEvent({
          type: 'account_banned',
          severity: 'high',
          userId: targetUser.id,
          identifier: targetUser.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Account @${targetUser.username} banned following report review by @${req.authUser!.username}.`,
        });
      } else if (suspendReportedUser === true && targetUser && targetUser.id !== req.authUser!.id) {
        targetUser.status = 'suspended';
        targetUser.suspendedAt = now;
        targetUser.suspensionReason =
          report.resolutionNote || `Suspended during review of report ${report.id.slice(0, 8)}.`;
        targetUser.online = false;
        store.sessions = store.sessions.filter((s) => s.userId !== targetUser.id);
        actionNote = ' and suspended account';
        recordSecurityEvent({
          type: 'account_suspended',
          severity: 'medium',
          userId: targetUser.id,
          identifier: targetUser.username,
          ipAddress: clientIp,
          approxLocation: approximateLocationFromIp(clientIp, req),
          summary: `Account @${targetUser.username} suspended following report review by @${req.authUser!.username}.`,
        });
      }

      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action: 'report_updated',
        targetType: 'report',
        targetId: report.id,
        targetLabel: `@${report.reportedUsername}`,
        summary: `Marked report on @${report.reportedUsername} as ${status}${actionNote}.`,
        ipAddress: clientIp,
      });
      saveStore();
      res.json({
        report: {
          ...report,
          reportedAccountStatus: normalizeAccountStatus(targetUser?.status),
          repeatReportCount: store.reports.filter((r) => r.reportedUserId === report.reportedUserId).length,
        },
      });
    }
  );

  app.get('/api/admin/audit-logs/verify', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const result = auditHashChain.verifyChain(store.auditLogs);
    res.json({
      ...result,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(5, Number.parseInt(String(req.query.limit || '15'), 10) || 15));
    const total = store.auditLogs.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      auditLogs: store.auditLogs.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  app.get('/api/admin/config', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({
      config: hydrateSecurityConfig(store.securityConfig),
    });
  });

  app.put('/api/admin/config', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body ?? {};
    const nextConfig = hydrateSecurityConfig({
      ...store.securityConfig,
      vpnElevatedRiskThreshold:
        typeof body.vpnElevatedRiskThreshold === 'number'
          ? body.vpnElevatedRiskThreshold
          : store.securityConfig?.vpnElevatedRiskThreshold,
      highRiskAlertThreshold:
        typeof body.highRiskAlertThreshold === 'number'
          ? body.highRiskAlertThreshold
          : store.securityConfig?.highRiskAlertThreshold,
      authRateLimitPer15m:
        typeof body.authRateLimitPer15m === 'number'
          ? body.authRateLimitPer15m
          : store.securityConfig?.authRateLimitPer15m,
      adminMfaRequired:
        typeof body.adminMfaRequired === 'boolean'
          ? body.adminMfaRequired
          : store.securityConfig?.adminMfaRequired,
      logRetentionDays:
        typeof body.logRetentionDays === 'number'
          ? body.logRetentionDays
          : store.securityConfig?.logRetentionDays,
      auditRetentionDays:
        typeof body.auditRetentionDays === 'number'
          ? body.auditRetentionDays
          : store.securityConfig?.auditRetentionDays,
      allowRegistrationFromVpn:
        typeof body.allowRegistrationFromVpn === 'boolean'
          ? body.allowRegistrationFromVpn
          : store.securityConfig?.allowRegistrationFromVpn,
    });

    if (nextConfig.highRiskAlertThreshold <= nextConfig.vpnElevatedRiskThreshold) {
      nextConfig.highRiskAlertThreshold = Math.min(100, nextConfig.vpnElevatedRiskThreshold + 15);
    }

    store.securityConfig = nextConfig;
    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'security_config_updated',
      targetType: 'system',
      targetId: 'security_config',
      targetLabel: 'Security Policy',
      summary: `Updated security policy (rateLimit=${nextConfig.authRateLimitPer15m}/15m, elevated>=${nextConfig.vpnElevatedRiskThreshold}, high>=${nextConfig.highRiskAlertThreshold}, logRetention=${nextConfig.logRetentionDays}d, auditRetention=${nextConfig.auditRetentionDays}d, allowVpnReg=${nextConfig.allowRegistrationFromVpn}).`,
      ipAddress: extractClientIp(req),
    });
    saveStore();
    res.json({ config: nextConfig });
  });

  // Experience Feedback (Liquid Rating — persisted server-side + mirrored to Firestore when Google signed in)
  app.post('/api/feedback', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const idempKey =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim().slice(0, 128)
        : '';
    const cacheKey = idempKey ? `fb:${user.id}:${idempKey}` : '';
    if (cacheKey) {
      const cached = idempotencyStore.get(cacheKey);
      if (cached) {
        res.status(cached.status).json(cached.body);
        return;
      }
    }

    const { rating, category, comment } = req.body ?? {};
    const validCategories = ['messaging', 'security', 'mobile', 'general'] as const;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be a whole number from 1 to 5.' });
      return;
    }
    const cleanCategory = validCategories.includes(category) ? category : 'general';
    const cleanComment = typeof comment === 'string' ? comment.trim().slice(0, 500) : '';

    const entry: StoredFeedback = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      rating,
      category: cleanCategory,
      comment: cleanComment,
      createdAt: new Date().toISOString(),
    };
    store.feedbacks = [entry, ...(store.feedbacks || [])].slice(0, 1000);
    saveStore();

    const body = {
      feedback: {
        id: entry.id,
        rating: entry.rating,
        category: entry.category,
        comment: entry.comment,
        createdAt: entry.createdAt,
      },
    };
    if (cacheKey) {
      idempotencyStore.set(cacheKey, 201, body);
    }
    res.status(201).json(body);
  });

  app.get('/api/feedback/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const list = store.feedbacks || [];
    const totalCount = list.length;
    const averageRating =
      totalCount > 0
        ? Number((list.reduce((sum, item) => sum + item.rating, 0) / totalCount).toFixed(2))
        : 0;
    const myLatest = list.find((item) => item.userId === req.authUser!.id) || null;
    res.json({
      totalCount,
      averageRating,
      myLatest: myLatest
        ? {
            id: myLatest.id,
            rating: myLatest.rating,
            category: myLatest.category,
            comment: myLatest.comment,
            createdAt: myLatest.createdAt,
          }
        : null,
    });
  });

  // Admin Backup Snapshots & Verified Restore
  app.get('/api/admin/backups', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ backups: backupManager.listSnapshots() });
  });

  app.post('/api/admin/backups', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const snapshot = backupManager.createSnapshot(store, 'manual_admin');
    const clientIp = extractClientIp(req);
    recordAuditLog({
      adminUserId: req.authUser!.id,
      adminUsername: req.authUser!.username,
      action: 'backup_created',
      targetType: 'system',
      targetId: snapshot.id,
      targetLabel: snapshot.filename,
      summary: `Created encrypted store snapshot ${snapshot.filename} (${snapshot.sizeBytes} bytes).`,
      ipAddress: clientIp,
    });
    saveStore();
    res.status(201).json({ snapshot });
  });

  app.post(
    '/api/admin/backups/:id/restore',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const snapshotStore = backupManager.readSnapshotStore(req.params.id);
      if (!snapshotStore || typeof snapshotStore !== 'object') {
        res.status(404).json({ error: 'Backup snapshot not found or invalid.' });
        return;
      }
      // Preserve safety snapshot before overwriting active state
      backupManager.createSnapshot(store, 'pre_restore');
      const hydrated = hydrateStoreShape(snapshotStore as Partial<DataStore>);
      store.users = hydrated.users;
      store.sessions = hydrated.sessions;
      store.contacts = hydrated.contacts;
      store.messages = hydrated.messages;
      store.groups = hydrated.groups;
      store.loginEvents = hydrated.loginEvents;
      store.securityEvents = hydrated.securityEvents;
      store.reports = hydrated.reports;
      store.auditLogs = hydrated.auditLogs;
      store.otpChallenges = hydrated.otpChallenges;
      store.webauthnCredentials = hydrated.webauthnCredentials;
      store.feedbacks = hydrated.feedbacks;
      store.securityConfig = hydrated.securityConfig;

      const clientIp = extractClientIp(req);
      recordAuditLog({
        adminUserId: req.authUser!.id,
        adminUsername: req.authUser!.username,
        action: 'backup_restored',
        targetType: 'system',
        targetId: req.params.id,
        targetLabel: req.params.id,
        summary: `Restored store state from backup snapshot ${req.params.id}.`,
        ipAddress: clientIp,
      });
      saveStore();
      res.json({ ok: true, restoredId: req.params.id });
    }
  );

  // Unknown API routes return clean JSON 404
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe error handler (never leaks stack traces)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const clientIp = extractClientIp(req);
    if (err instanceof SyntaxError && 'body' in err) {
      recordSecurityEvent({
        type: 'application_security_error',
        severity: 'low',
        userId: null,
        identifier: null,
        ipAddress: clientIp,
        approxLocation: approximateLocationFromIp(clientIp, req),
        summary: `Malformed JSON payload rejected on ${req.method} ${req.path}.`,
      });
      saveStore();
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    logEvent('error', 'unhandled_express_error', { path: req.path, method: req.method });
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  // Background maintenance queue: prune expired OTP challenges, sessions & WebAuthn challenges
  const maintenanceTimer = setInterval(() => {
    const nowMs = Date.now();
    let changed = false;
    const beforeSess = store.sessions.length;
    store.sessions = store.sessions.filter((s) => new Date(s.expiresAt).getTime() >= nowMs);
    if (store.sessions.length !== beforeSess) changed = true;

    const beforeOtp = (store.otpChallenges || []).length;
    store.otpChallenges = (store.otpChallenges || []).filter(
      (c) => !c.consumed && new Date(c.expiresAt).getTime() >= nowMs - 10 * 60 * 1000
    );
    if (store.otpChallenges.length !== beforeOtp) changed = true;

    for (const [k, v] of webauthnChallenges.entries()) {
      if (v.expiresAt <= nowMs) webauthnChallenges.delete(k);
    }
    for (const [k, v] of passkeyEnrollmentTokens.entries()) {
      if (v.used || v.expiresAt <= nowMs) passkeyEnrollmentTokens.delete(k);
    }

    const logCutoffMs =
      nowMs - (store.securityConfig?.logRetentionDays ?? DEFAULT_SECURITY_CONFIG.logRetentionDays) * 24 * 60 * 60 * 1000;
    const auditCutoffMs =
      nowMs - (store.securityConfig?.auditRetentionDays ?? DEFAULT_SECURITY_CONFIG.auditRetentionDays) * 24 * 60 * 60 * 1000;

    const beforeLogins = store.loginEvents.length;
    store.loginEvents = store.loginEvents.filter((l) => new Date(l.createdAt).getTime() >= logCutoffMs);
    if (store.loginEvents.length !== beforeLogins) changed = true;

    const beforeSec = store.securityEvents.length;
    store.securityEvents = store.securityEvents.filter((e) => new Date(e.createdAt).getTime() >= logCutoffMs);
    if (store.securityEvents.length !== beforeSec) changed = true;

    const beforeAudit = store.auditLogs.length;
    store.auditLogs = store.auditLogs.filter((a) => new Date(a.createdAt).getTime() >= auditCutoffMs);
    if (store.auditLogs.length !== beforeAudit) changed = true;

    if (changed) saveStore();
  }, 5 * 60 * 1000);
  maintenanceTimer.unref();

  const backupTimer = setInterval(() => {
    if (store.users.length > 0) {
      backupManager.createSnapshot(store, 'scheduled');
    }
  }, 6 * 60 * 60 * 1000);
  backupTimer.unref();

  httpServer.on('close', () => {
    clearInterval(maintenanceTimer);
    clearInterval(backupTimer);
    saveStore();
  });

  // Vite middleware in dev, static serving in prod
  if (options.enableVite !== false) {
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  return app;
}

const isDirectEntry =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  createCryptoChatApp({ enableVite: true })
    .then((app) => {
      const PORT = Number(process.env.PORT) || 3000;
      const server = app.listen(PORT, '0.0.0.0', () => {
        console.log(`CryptoChat server listening on http://localhost:${PORT}`);
      });

      const gracefulShutdown = (signal: string) => {
        logEvent('info', 'server_shutdown_initiated', { signal });
        server.close(() => {
          process.exit(0);
        });
        setTimeout(() => process.exit(0), 5000).unref();
      };
      process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
      process.once('SIGINT', () => gracefulShutdown('SIGINT'));
    })
    .catch(() => {
      console.error('Failed to start CryptoChat server.');
      process.exit(1);
    });
}
