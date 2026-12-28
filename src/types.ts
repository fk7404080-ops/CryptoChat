export type UserRole = 'user' | 'academic_reviewer' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type ThemeMode = 'light' | 'dark';

export interface PublicKeyBundle {
  ecdhPublicJwk: JsonWebKey | null;
  ecdsaPublicJwk: JsonWebKey | null;
  fingerprint: string;
  keyAlgorithm: string;
  rotatedAt: string;
}

export interface UserEncryptionSettings {
  defaultCipher: 'AES-256-GCM';
  keyAgreement: 'ECDH-P256';
  signatureScheme: 'ECDSA-P256';
  autoVerifySignatures: boolean;
  alertOnKeyChange: boolean;
  forwardSecrecy: boolean;
  stripAttachmentMetadata: boolean;
  keyRotationIntervalDays: 30 | 90 | 180 | 0;
}

export interface UserAccountSettings {
  emailNotifications: boolean;
  securityAlerts: boolean;
  desktopNotifications: boolean;
  compactDensity: boolean;
  readReceipts: boolean;
  typingIndicators: boolean;
}

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  theme: ThemeMode;
  bio: string;
  department: string;
  avatarWebp?: string | null;
  createdAt: string;
  online: boolean;
  lastSeenAt: string;
  lastLoginAt?: string | null;
  authProvider?: 'local' | 'google';
  emailVerified?: boolean;
  mustChangePassword?: boolean;
  publicKeys: PublicKeyBundle;
  encryptionSettings: UserEncryptionSettings;
  accountSettings: UserAccountSettings;
}

export interface SessionInfo {
  id: string;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

export interface ContactRecord {
  id: string;
  peerUserId: string;
  fullName: string;
  username: string;
  email: string;
  department: string;
  avatarWebp?: string | null;
  online: boolean;
  lastSeenAt: string;
  verified: boolean;
  verifiedAt: string | null;
  addedAt: string;
  publicKeys: PublicKeyBundle;
  isInteractiveStudyPeer?: boolean;
}

export interface AttachmentMeta {
  name: string;
  size: number;
  mimeType: string;
  isImage?: boolean;
}

export interface EncryptedMessageEnvelope {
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
  deletedForEveryone?: boolean;
  deletedAt?: string | null;
  attachmentMeta?: AttachmentMeta | null;
  reactions?: Record<string, string[]>;
}

export interface DecryptedMessage extends EncryptedMessageEnvelope {
  plaintext: string;
  mediaDataUrl?: string | null;
  signatureValid: boolean | null;
  decryptionError?: string;
}

export interface ConversationSummary {
  peerId: string;
  peer: ContactRecord;
  lastMessage: EncryptedMessageEnvelope | null;
  unreadCount: number;
  updatedAt: string;
}

export interface WrappedGroupKeyEnvelope {
  wrappedKey: string;
  iv: string;
  senderId: string;
  senderEcdhPublicJwk: JsonWebKey;
}

export interface GroupMemberSummary {
  id: string;
  fullName: string;
  username: string;
  avatarWebp?: string | null;
  online: boolean;
  lastSeenAt: string;
  publicKeys: PublicKeyBundle;
  isInteractiveStudyPeer?: boolean;
}

export interface GroupChatRecord {
  id: string;
  name: string;
  description: string;
  avatarWebp?: string | null;
  createdBy: string;
  memberIds: string[];
  members: GroupMemberSummary[];
  wrappedKeys: Record<string, WrappedGroupKeyEnvelope>;
  lastMessage: EncryptedMessageEnvelope | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';
export type ReportCategory =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'suspicious_activity'
  | 'other';
export type ReportStatus = 'pending' | 'under_review' | 'reviewed' | 'resolved' | 'rejected';

export type IpNetworkType =
  | 'private_local'
  | 'residential_approx'
  | 'datacenter'
  | 'proxy_vpn'
  | 'tor_exit'
  | 'unknown';

export type IpRiskLevel = 'low' | 'medium' | 'high';

export interface SecurityConfig {
  vpnElevatedRiskThreshold: number;
  highRiskAlertThreshold: number;
  authRateLimitPer15m: number;
  adminMfaRequired: boolean;
  logRetentionDays: number;
  auditRetentionDays: number;
  allowRegistrationFromVpn: boolean;
}

export interface GlobalSessionRecord {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  email: string;
  userStatus: AccountStatus;
  deviceName: string;
  browser: string;
  os: string;
  ipAddress: string;
  approxLocation: string;
  ipType: IpNetworkType;
  isp: string;
  riskScore: number;
  vpnDetected: boolean;
  proxyDetected: boolean;
  torDetected: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface AuditChainVerification {
  valid: boolean;
  checkedCount: number;
  legacyCount: number;
  brokenAtId: string | null;
  verifiedAt: string;
}

export interface LoginActivityRecord {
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

export interface SecurityEventRecord {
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

export interface UserReportRecord {
  id: string;
  reporterUserId: string;
  reporterUsername: string;
  reporterEmail: string;
  reportedUserId: string;
  reportedUsername: string;
  reportedFullName: string;
  reportedEmail: string;
  reportedAccountStatus: AccountStatus;
  repeatReportCount?: number;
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

export interface AdminAuditLogRecord {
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

export interface AdminUserSummary {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  authProvider?: 'local' | 'google';
  emailVerified?: boolean;
  department: string;
  createdAt: string;
  online: boolean;
  lastSeenAt: string;
  lastLoginAt: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  bannedAt?: string | null;
  banReason?: string | null;
  registrationIp?: string | null;
  registrationApproxLocation?: string | null;
  registrationNetworkType?: IpNetworkType | null;
  riskScore?: number;
  securityAlertsCount?: number;
  activeSessionCount: number;
  reportCount: number;
  keyConfigured: boolean;
}

export interface AdminDashboardStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  bannedUsers?: number;
  newRegistrations24h?: number;
  suspiciousAccounts?: number;
  reportedUsers?: number;
  flaggedConnectionsCount?: number;
  vpnProxyCount?: number;
  activeSessions: number;
  totalSuccessfulLogins: number;
  totalFailedLogins: number;
  pendingReports: number;
  feedbackCount?: number;
  averageFeedbackRating?: number | null;
  recentRegistrations: AdminUserSummary[];
  recentSecurityEvents: SecurityEventRecord[];
  loginTrend: Array<{
    date: string;
    label: string;
    success: number;
    failed: number;
  }>;
}

export interface OtpChallengeInfo {
  requiresOtp: true;
  challengeId: string;
  maskedDestination: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  deliveryConfigured: boolean;
}

export interface AdminMfaChallengeInfo {
  requiresMfa: true;
  challengeId: string;
  maskedDestination: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  deliveryConfigured: boolean;
}

export interface WebAuthnCredentialSummary {
  id: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ExperienceFeedbackEntry {
  id: string;
  rating: number;
  category: 'messaging' | 'security' | 'mobile' | 'general';
  comment: string;
  createdAt: string;
}

export interface ExperienceFeedbackSummary {
  totalCount: number;
  averageRating: number;
  myLatest: ExperienceFeedbackEntry | null;
}

export interface AdminBackupSnapshot {
  id: string;
  filename: string;
  reason: string;
  createdAt: string;
  sizeBytes: number;
  checksumSha256: string;
}

export interface CallSignalEvent {
  type:
    | 'call:offer'
    | 'call:answer'
    | 'call:ice'
    | 'call:reject'
    | 'call:end'
    | 'call:ringing';
  callId: string;
  mediaMode: 'audio' | 'video';
  fromUserId: string;
  fromUserName: string;
  fromAvatarWebp?: string | null;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  reason?: string;
}

export type AppRoute =
  | '/'
  | '/login'
  | '/register'
  | '/dashboard'
  | '/chat'
  | '/contacts'
  | '/profile'
  | '/settings/security'
  | '/settings/account'
  | '/lab'
  | '/lab/caesar'
  | '/lab/playfair'
  | '/lab/vigenere'
  | '/academic-access'
  | '/admin-access'
  | '/admin/login'
  | '/admin'
  | '/admin/users'
  | '/admin/sessions'
  | '/admin/logins'
  | '/admin/security'
  | '/admin/reports'
  | '/admin/config'
  | '/admin/profile'
  | '/states';
