import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SENSITIVE_KEY_PATTERN =
  /(password|passcode|hash|salt|token|otp|code|secret|ciphertext|privatekey|privatejwk|authorization|cookie)/i;

/**
 * Redacts sensitive fields and emits structured JSON logs.
 */
export class SecurityLogger {
  private readonly maxDepth: number;
  private readonly maxStringLen: number;
  private readonly maxArrayLen: number;

  constructor(maxDepth = 5, maxStringLen = 240, maxArrayLen = 20) {
    this.maxDepth = maxDepth;
    this.maxStringLen = maxStringLen;
    this.maxArrayLen = maxArrayLen;
  }

  redact(value: unknown, depth = 0): unknown {
    if (depth > this.maxDepth) return '[TRUNCATED]';
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') {
      return value.length > this.maxStringLen
        ? `${value.slice(0, this.maxStringLen)}…[+${value.length - this.maxStringLen}]`
        : value;
    }
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) {
      return value.slice(0, this.maxArrayLen).map((item) => this.redact(item, depth + 1));
    }
    if (typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : this.redact(v, depth + 1);
      }
      return out;
    }
    return String(value);
  }

  log(level: 'info' | 'warn' | 'error', event: string, meta: Record<string, unknown> = {}): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      event,
      ...((this.redact(meta) as Record<string, unknown>) || {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else if (process.env.CRYPTOCHAT_VERBOSE_LOGS === '1') {
      console.log(line);
    }
  }
}

/**
 * Atomic JSON writer using temp-file + rename with restrictive permissions.
 */
export class AtomicJsonWriter {
  writeSync(filePath: string, data: unknown): void {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const serialized = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // Ignore chmod failure on unsupported filesystems
    }
  }
}

export interface BackupMetadata {
  id: string;
  filename: string;
  createdAt: string;
  sizeBytes: number;
  reason: string;
}

export class BackupManager {
  private readonly backupsDir: string;
  private readonly maxBackups: number;
  private readonly writer: AtomicJsonWriter;

  constructor(dataDir: string, maxBackups = 15, writer = atomicJsonWriter) {
    this.backupsDir = path.resolve(dataDir, 'backups');
    this.maxBackups = Math.max(3, Math.min(100, maxBackups));
    this.writer = writer;
  }

  ensureDir(): void {
    if (!fs.existsSync(this.backupsDir)) {
      fs.mkdirSync(this.backupsDir, { recursive: true, mode: 0o700 });
    }
  }

  createSnapshot(storeData: unknown, reason = 'manual'): BackupMetadata {
    this.ensureDir();
    const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'snapshot';
    const createdAt = new Date().toISOString();
    const compactTs = createdAt.replace(/[:.]/g, '-');
    const id = `${compactTs}_${crypto.randomBytes(4).toString('hex')}`;
    const filename = `backup-${id}-${safeReason}.json`;
    const targetPath = path.resolve(this.backupsDir, filename);

    const payload = {
      backupVersion: 1,
      id,
      reason: safeReason,
      createdAt,
      store: storeData,
    };
    this.writer.writeSync(targetPath, payload);
    const stat = fs.statSync(targetPath);
    this.pruneOldSnapshots();

    return {
      id,
      filename,
      createdAt,
      sizeBytes: stat.size,
      reason: safeReason,
    };
  }

  listSnapshots(): BackupMetadata[] {
    if (!fs.existsSync(this.backupsDir)) return [];
    const files = fs
      .readdirSync(this.backupsDir)
      .filter((name) => name.startsWith('backup-') && name.endsWith('.json'));

    const items: BackupMetadata[] = [];
    for (const filename of files) {
      try {
        const fullPath = path.resolve(this.backupsDir, filename);
        const stat = fs.statSync(fullPath);
        const raw = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(raw) as { id?: string; createdAt?: string; reason?: string };
        items.push({
          id: parsed.id || filename,
          filename,
          createdAt: parsed.createdAt || stat.mtime.toISOString(),
          sizeBytes: stat.size,
          reason: parsed.reason || 'snapshot',
        });
      } catch {
        // Skip unreadable backup file
      }
    }

    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  readSnapshotStore(snapshotId: string): unknown | null {
    if (!/^[a-zA-Z0-9_-]{6,100}$/.test(snapshotId)) return null;
    if (!fs.existsSync(this.backupsDir)) return null;
    const files = fs
      .readdirSync(this.backupsDir)
      .filter((f) => f.startsWith(`backup-${snapshotId}`) && f.endsWith('.json'));
    if (files.length === 0) return null;

    const fullPath = path.resolve(this.backupsDir, path.basename(files[0]));
    if (!fullPath.startsWith(this.backupsDir + path.sep)) return null;
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as { store?: unknown };
    return parsed?.store ?? null;
  }

  pruneOldSnapshots(): number {
    const all = this.listSnapshots();
    if (all.length <= this.maxBackups) return 0;
    let removed = 0;
    for (const item of all.slice(this.maxBackups)) {
      try {
        const fullPath = path.resolve(this.backupsDir, path.basename(item.filename));
        if (fullPath.startsWith(this.backupsDir + path.sep) && fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
          removed += 1;
        }
      } catch {
        // Ignore prune error
      }
    }
    return removed;
  }
}

export interface IdempotencyRecord {
  status: number;
  body: unknown;
  expiresAt: number;
}

export class IdempotencyStore {
  private readonly cache = new Map<string, IdempotencyRecord>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 10 * 60 * 1000, maxEntries = 1000) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): IdempotencyRecord | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return entry;
  }

  set(key: string, status: number, body: unknown): void {
    if (this.cache.size >= this.maxEntries) {
      const now = Date.now();
      for (const [k, v] of this.cache.entries()) {
        if (v.expiresAt <= now) this.cache.delete(k);
      }
      if (this.cache.size >= this.maxEntries) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey) this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      status,
      body,
      expiresAt: Date.now() + this.ttlMs,
    });
  }
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failures = 0;
  private openedAt = 0;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 4, cooldownMs = 30_000) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
  }

  getState(): { state: CircuitState; failures: number } {
    if (this.state === 'OPEN' && Date.now() - this.openedAt >= this.cooldownMs) {
      this.state = 'HALF_OPEN';
    }
    return { state: this.state, failures: this.failures };
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.getState();
    if (current.state === 'OPEN') {
      throw new Error('CIRCUIT_OPEN');
    }
    try {
      const result = await fn();
      this.failures = 0;
      this.state = 'CLOSED';
      return result;
    } catch (err) {
      this.failures += 1;
      if (this.failures >= this.failureThreshold || this.state === 'HALF_OPEN') {
        this.state = 'OPEN';
        this.openedAt = Date.now();
      }
      throw err;
    }
  }
}

/**
 * Exponential backoff retry policy with random jitter.
 */
export class RetryPolicy {
  private readonly defaultMaxAttempts: number;
  private readonly defaultBaseDelayMs: number;

  constructor(defaultMaxAttempts = 3, defaultBaseDelayMs = 120) {
    this.defaultMaxAttempts = defaultMaxAttempts;
    this.defaultBaseDelayMs = defaultBaseDelayMs;
  }

  async execute<T>(
    fn: () => Promise<T>,
    options: { maxAttempts?: number; baseDelayMs?: number } = {}
  ): Promise<T> {
    const maxAttempts = Math.max(1, options.maxAttempts ?? this.defaultMaxAttempts);
    const baseDelayMs = Math.max(10, options.baseDelayMs ?? this.defaultBaseDelayMs);
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (err instanceof Error && err.message === 'CIRCUIT_OPEN') {
          throw err;
        }
        if (attempt < maxAttempts) {
          const jitter = Math.floor(Math.random() * 40);
          const delay = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
    throw lastError;
  }
}

export const securityLogger = new SecurityLogger();
export const atomicJsonWriter = new AtomicJsonWriter();
export const retryPolicy = new RetryPolicy();

export const redactSensitiveData = (value: unknown, depth = 0): unknown =>
  securityLogger.redact(value, depth);
export const logEvent = (
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void => securityLogger.log(level, event, meta);
export const writeJsonAtomicSync = (filePath: string, data: unknown): void =>
  atomicJsonWriter.writeSync(filePath, data);
export const withRetry = <T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<T> => retryPolicy.execute(fn, options);
