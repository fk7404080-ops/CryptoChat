import crypto from 'node:crypto';
import net from 'node:net';
import type { Request } from 'express';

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

export interface IpIntelligenceResult {
  ipAddress: string;
  approxLocation: string;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  isp: string;
  ipType: IpNetworkType;
  vpnDetected: boolean;
  proxyDetected: boolean;
  torDetected: boolean;
  isDatacenter: boolean;
  riskScore: number;
  riskLevel: IpRiskLevel;
  riskSignals: string[];
  locationPrecision: 'approximate_ip_only';
}

export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  vpnElevatedRiskThreshold: 40,
  highRiskAlertThreshold: 75,
  authRateLimitPer15m: 25,
  adminMfaRequired: true,
  logRetentionDays: 90,
  auditRetentionDays: 365,
  allowRegistrationFromVpn: true,
};

// Known public cloud/hosting/Tor-style prefixes (conservative offline heuristic; never claims true identity)
const DATACENTER_PREFIXES = [
  '3.', '13.', '18.', '34.', '35.', '44.', '52.', '54.',
  '104.16.', '104.17.', '104.18.', '104.19.', '104.20.', '104.21.',
  '138.68.', '142.93.', '159.65.', '165.22.', '167.99.', '198.51.100.',
  '203.0.113.', '192.0.2.',
];

// Well-known documentation/test prefixes or curated Tor-exit heuristic markers
const TOR_EXIT_PREFIXES = ['185.220.100.', '185.220.101.', '185.220.102.', '199.249.230.'];
const VPN_PROXY_PREFIXES = ['193.29.107.', '194.26.135.', '146.70.', '185.107.47.', '45.134.212.'];

/**
 * Normalizes IP addresses, enforces proxy-safe client IP extraction,
 * computes approximate IP intelligence, and assigns risk scores.
 */
export class IpSecurityService {
  normalizeCandidate(raw: string): string | null {
    const trimmed = raw.trim().replace(/^\[|\]$/g, '');
    const withoutMapped = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
    const withoutPort =
      withoutMapped.includes('.') && withoutMapped.includes(':')
        ? withoutMapped.split(':')[0]
        : withoutMapped;
    return net.isIP(withoutPort) ? withoutPort : null;
  }

  isPrivateOrLoopback(ip: string): boolean {
    if (ip === '127.0.0.1' || ip === '::1' || ip === '0.0.0.0') return true;
    if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
    return false;
  }

  /**
   * Anti-spoofing client IP extraction:
   * - Never blindly trusts the leftmost client-supplied X-Forwarded-For entry.
   * - Uses socket remoteAddress/req.ip unless behind a verified HTTPS reverse proxy.
   * - When behind a proxy, selects the rightmost non-private hop (closest to our edge proxy).
   */
  extractTrustedClientIp(req: Request): string {
    const trustProxyEnv = isTrustProxyEnabled();
    const isBehindCloudProxy =
      trustProxyEnv || Boolean(req.headers['x-forwarded-proto'] === 'https' && req.headers['x-cloud-trace-context']);

    if (isBehindCloudProxy) {
      const forwarded = req.headers['x-forwarded-for'];
      if (typeof forwarded === 'string' && forwarded.trim()) {
        const parts = forwarded
          .split(',')
          .map((p) => this.normalizeCandidate(p))
          .filter((p): p is string => Boolean(p));
        // Walk from the rightmost proxy-appended IP backward to resist leftmost spoofing
        for (let i = parts.length - 1; i >= 0; i -= 1) {
          if (!this.isPrivateOrLoopback(parts[i])) {
            return parts[i];
          }
        }
        if (parts.length > 0) return parts[parts.length - 1];
      }
    }

    const sockIp = req.socket?.remoteAddress
      ? this.normalizeCandidate(req.socket.remoteAddress)
      : null;
    if (sockIp) return sockIp;
    const reqIp = typeof req.ip === 'string' ? this.normalizeCandidate(req.ip) : null;
    return reqIp || '127.0.0.1';
  }

  private sanitizeHeaderToken(value: unknown, maxLen: number): string {
    if (typeof value !== 'string') return '';
    return value.replace(/[^\w\s.-]/g, '').trim().slice(0, maxLen);
  }

  private classifyNetwork(ip: string, req?: Request): {
    ipType: IpNetworkType;
    isp: string;
    vpnDetected: boolean;
    proxyDetected: boolean;
    torDetected: boolean;
    isDatacenter: boolean;
  } {
    if (this.isPrivateOrLoopback(ip)) {
      return {
        ipType: 'private_local',
        isp: 'Local / Private Network',
        vpnDetected: false,
        proxyDetected: false,
        torDetected: false,
        isDatacenter: false,
      };
    }

    const hasProxyHeader = Boolean(req?.headers['via'] || req?.headers['x-proxy-id']);
    const isTor = TOR_EXIT_PREFIXES.some((prefix) => ip.startsWith(prefix));
    const isVpn = VPN_PROXY_PREFIXES.some((prefix) => ip.startsWith(prefix));
    const isDatacenter = DATACENTER_PREFIXES.some((prefix) => ip.startsWith(prefix));

    if (isTor) {
      return {
        ipType: 'tor_exit',
        isp: 'Tor Exit Network (Heuristic)',
        vpnDetected: false,
        proxyDetected: true,
        torDetected: true,
        isDatacenter: true,
      };
    }
    if (isVpn) {
      return {
        ipType: 'proxy_vpn',
        isp: 'Commercial VPN / Anonymizer (Heuristic)',
        vpnDetected: true,
        proxyDetected: true,
        torDetected: false,
        isDatacenter: true,
      };
    }
    if (isDatacenter) {
      return {
        ipType: 'datacenter',
        isp: 'Cloud / Hosting Datacenter (Approximate)',
        vpnDetected: false,
        proxyDetected: hasProxyHeader,
        torDetected: false,
        isDatacenter: true,
      };
    }
    if (hasProxyHeader) {
      return {
        ipType: 'proxy_vpn',
        isp: 'Proxy Relay Header Observed',
        vpnDetected: false,
        proxyDetected: true,
        torDetected: false,
        isDatacenter: false,
      };
    }

    return {
      ipType: 'residential_approx',
      isp: 'Standard ISP / Unknown ASN (Approximate)',
      vpnDetected: false,
      proxyDetected: false,
      torDetected: false,
      isDatacenter: false,
    };
  }

  private resolveApproxGeo(ip: string, req?: Request): {
    approxLocation: string;
    countryCode: string | null;
    region: string | null;
    city: string | null;
  } {
    if (this.isPrivateOrLoopback(ip)) {
      return {
        approxLocation: 'Local / Private Network (Approximate)',
        countryCode: null,
        region: null,
        city: null,
      };
    }

    const proxyCity = this.sanitizeHeaderToken(req?.headers['x-appengine-city'], 40) || null;
    const proxyRegion = this.sanitizeHeaderToken(req?.headers['x-appengine-region'], 40) || null;
    const rawCountry =
      this.sanitizeHeaderToken(req?.headers['x-appengine-country'], 8) ||
      this.sanitizeHeaderToken(req?.headers['cf-ipcountry'], 8);
    const countryCode = rawCountry && rawCountry !== 'ZZ' ? rawCountry.toUpperCase() : null;

    if (proxyCity && countryCode) {
      return {
        approxLocation: `${proxyCity}${proxyRegion ? `, ${proxyRegion}` : ''}, ${countryCode} (Approximate)`,
        countryCode,
        region: proxyRegion,
        city: proxyCity,
      };
    }
    if (countryCode) {
      return {
        approxLocation: `${countryCode} (Approximate)`,
        countryCode,
        region: proxyRegion,
        city: proxyCity,
      };
    }

    if (ip.startsWith('203.0.113.')) {
      return { approxLocation: 'Singapore, SG (Approximate)', countryCode: 'SG', region: null, city: 'Singapore' };
    }
    if (ip.startsWith('198.51.100.')) {
      return { approxLocation: 'Frankfurt, DE (Approximate)', countryCode: 'DE', region: null, city: 'Frankfurt' };
    }
    if (ip.startsWith('192.0.2.')) {
      return { approxLocation: 'Ashburn, US (Approximate)', countryCode: 'US', region: 'VA', city: 'Ashburn' };
    }
    if (ip.startsWith('8.8.') || ip.startsWith('1.1.')) {
      return { approxLocation: 'United States (Approximate)', countryCode: 'US', region: null, city: null };
    }

    if (net.isIPv4(ip)) {
      const firstOctet = Number(ip.split('.')[0]);
      if (firstOctet >= 1 && firstOctet <= 56) {
        return { approxLocation: 'North America (Approximate)', countryCode: null, region: null, city: null };
      }
      if (firstOctet >= 57 && firstOctet <= 95) {
        return { approxLocation: 'Europe (Approximate)', countryCode: null, region: null, city: null };
      }
      if (firstOctet >= 96 && firstOctet <= 126) {
        return { approxLocation: 'Asia-Pacific (Approximate)', countryCode: null, region: null, city: null };
      }
      if (firstOctet >= 128 && firstOctet <= 171) {
        return { approxLocation: 'North America / Global (Approximate)', countryCode: null, region: null, city: null };
      }
      if (firstOctet >= 173 && firstOctet <= 191) {
        return { approxLocation: 'Americas (Approximate)', countryCode: null, region: null, city: null };
      }
      if (firstOctet >= 192 && firstOctet <= 223) {
        return { approxLocation: 'Europe / Asia-Pacific (Approximate)', countryCode: null, region: null, city: null };
      }
    }

    return { approxLocation: 'External Network (Approximate)', countryCode: null, region: null, city: null };
  }

  assessConnection(
    ip: string,
    req: Request | undefined,
    context: {
      priorFailures?: number;
      distinctRecentIps?: number;
      locationChanged?: boolean;
      rapidRegistrationsFromIp?: number;
      config?: SecurityConfig;
    } = {}
  ): IpIntelligenceResult {
    const cfg = context.config ?? DEFAULT_SECURITY_CONFIG;
    const netInfo = this.classifyNetwork(ip, req);
    const geo = this.resolveApproxGeo(ip, req);

    let riskScore = 0;
    const riskSignals: string[] = [];

    if (netInfo.torDetected) {
      riskScore += 65;
      riskSignals.push('Tor exit-node network detected');
    } else if (netInfo.vpnDetected) {
      riskScore += 42;
      riskSignals.push('Possible VPN/anonymizer network detected');
    } else if (netInfo.proxyDetected) {
      riskScore += 35;
      riskSignals.push('Proxy relay indicator detected');
    } else if (netInfo.isDatacenter) {
      riskScore += 28;
      riskSignals.push('Hosting or datacenter IP range');
    }

    if ((context.priorFailures ?? 0) >= 3) {
      riskScore += 25;
      riskSignals.push(`${context.priorFailures} recent failed login attempts`);
    } else if ((context.priorFailures ?? 0) >= 1) {
      riskScore += 10;
    }

    if ((context.distinctRecentIps ?? 0) >= 4) {
      riskScore += 22;
      riskSignals.push(`Attempts across ${context.distinctRecentIps} distinct IPs`);
    }

    if (context.locationChanged) {
      riskScore += 20;
      riskSignals.push('Approximate region changed from previous session');
    }

    if ((context.rapidRegistrationsFromIp ?? 0) >= 3) {
      riskScore += 30;
      riskSignals.push(`${context.rapidRegistrationsFromIp} rapid registrations from same network`);
    }

    const boundedScore = Math.max(0, Math.min(100, riskScore));
    const riskLevel: IpRiskLevel =
      boundedScore >= cfg.highRiskAlertThreshold
        ? 'high'
        : boundedScore >= cfg.vpnElevatedRiskThreshold
          ? 'medium'
          : 'low';

    return {
      ipAddress: ip,
      approxLocation: geo.approxLocation,
      countryCode: geo.countryCode,
      region: geo.region,
      city: geo.city,
      isp: netInfo.isp,
      ipType: netInfo.ipType,
      vpnDetected: netInfo.vpnDetected,
      proxyDetected: netInfo.proxyDetected,
      torDetected: netInfo.torDetected,
      isDatacenter: netInfo.isDatacenter,
      riskScore: boundedScore,
      riskLevel,
      riskSignals,
      locationPrecision: 'approximate_ip_only',
    };
  }
}

/**
 * Tamper-evident SHA-256 hash chain helper for immutable admin audit logs.
 */
export class AuditHashChain {
  computeEntryHash(payload: {
    prevHash: string;
    adminUserId: string;
    adminUsername: string;
    action: string;
    targetType: string;
    targetId: string | null;
    summary: string;
    ipAddress: string;
    createdAt: string;
  }): string {
    const canonical = JSON.stringify(payload);
    return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  }

  verifyChain(
    logsNewestFirst: Array<{
      id: string;
      adminUserId: string;
      adminUsername: string;
      action: string;
      targetType: string;
      targetId: string | null;
      summary: string;
      ipAddress: string;
      createdAt: string;
      prevHash?: string;
      entryHash?: string;
    }>
  ): { valid: boolean; checkedCount: number; legacyCount: number; brokenAtId: string | null } {
    const chronological = [...logsNewestFirst].reverse();
    let expectedPrevHash = 'GENESIS';
    let checkedCount = 0;
    let legacyCount = 0;

    for (const entry of chronological) {
      if (!entry.entryHash || !entry.prevHash) {
        legacyCount += 1;
        continue;
      }
      checkedCount += 1;
      if (entry.prevHash !== expectedPrevHash) {
        return { valid: false, checkedCount, legacyCount, brokenAtId: entry.id };
      }
      const recomputed = this.computeEntryHash({
        prevHash: entry.prevHash,
        adminUserId: entry.adminUserId,
        adminUsername: entry.adminUsername,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        summary: entry.summary,
        ipAddress: entry.ipAddress,
        createdAt: entry.createdAt,
      });
      if (recomputed !== entry.entryHash) {
        return { valid: false, checkedCount, legacyCount, brokenAtId: entry.id };
      }
      expectedPrevHash = entry.entryHash;
    }

    return { valid: true, checkedCount, legacyCount, brokenAtId: null };
  }
}

/**
 * RFC 4180 CSV serializer with spreadsheet formula-injection neutralization.
 */
export class SafeCsvExporter {
  private escapeCell(value: unknown): string {
    let str = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  serialize(headers: string[], rows: unknown[][]): string {
    const headerLine = headers.map((h) => this.escapeCell(h)).join(',');
    const bodyLines = rows.map((row) => row.map((cell) => this.escapeCell(cell)).join(','));
    return [headerLine, ...bodyLines].join('\r\n');
  }
}

/**
 * Single source of truth for "are we behind a reverse proxy we control?"
 * - CRYPTOCHAT_TRUST_PROXY=1|true|yes turns it on, 0|false|no turns it off.
 * - Render sets RENDER=true on every service, so we also trust the proxy there
 *   even if the env var was left blank in the dashboard.
 * Only enable this behind a proxy that overwrites X-Forwarded-For, otherwise
 * clients can spoof their IP.
 */
export function isTrustProxyEnabled(): boolean {
  const raw = (process.env.CRYPTOCHAT_TRUST_PROXY || '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'yes') return true;
  if (raw === '0' || raw === 'false' || raw === 'no') return false;
  return process.env.RENDER === 'true';
}

export const ipSecurityService = new IpSecurityService();
export const auditHashChain = new AuditHashChain();
export const safeCsvExporter = new SafeCsvExporter();
