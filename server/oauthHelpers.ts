import crypto from 'node:crypto';

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface OAuthStateBundle {
  state: string;
  nonce: string;
  codeChallenge: string;
}

export interface OAuthStateVerification {
  valid: boolean;
  codeVerifier?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __cryptochatOauthPendingStates?: Map<string, PendingStateEntry>;
};

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';

/**
 * Class-based Google OAuth 2.0 helper managing PKCE state,
 * browser-bound CSRF nonces, redirect URIs, and callback responses.
 */
export class GoogleOAuthService {
  private readonly pendingStates: Map<string, PendingStateEntry>;
  private readonly stateTtlMs: number;
  private readonly maxPendingStates: number;

  constructor(
    pendingStates = (globalStore.__cryptochatOauthPendingStates ??= new Map()),
    stateTtlMs = 10 * 60 * 1000,
    maxPendingStates = 1000
  ) {
    this.pendingStates = pendingStates;
    this.stateTtlMs = stateTtlMs;
    this.maxPendingStates = maxPendingStates;
  }

  getAppUrl(): string {
    const raw = process.env['APP_URL']?.trim() || 'http://localhost:3000';
    return raw.replace(/\/+$/, '');
  }

  getRedirectUri(callbackPath = '/auth/callback'): string {
    return `${this.getAppUrl()}${callbackPath}`;
  }

  private sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private toBase64Url(buf: Buffer): string {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private pruneExpiredStates(now: number): void {
    for (const [key, entry] of this.pendingStates.entries()) {
      if (entry.expiresAt <= now) {
        this.pendingStates.delete(key);
      }
    }
    while (this.pendingStates.size >= this.maxPendingStates) {
      const oldestKey = this.pendingStates.keys().next().value;
      if (!oldestKey) break;
      this.pendingStates.delete(oldestKey);
    }
  }

  createState(): OAuthStateBundle {
    const now = Date.now();
    this.pruneExpiredStates(now);

    const state = crypto.randomBytes(32).toString('hex');
    const nonce = crypto.randomBytes(32).toString('hex');
    const codeVerifier = this.toBase64Url(crypto.randomBytes(32));
    const codeChallenge = this.toBase64Url(
      crypto.createHash('sha256').update(codeVerifier, 'utf8').digest()
    );

    this.pendingStates.set(state, {
      nonceHash: this.sha256Hex(nonce),
      codeVerifier,
      expiresAt: now + this.stateTtlMs,
    });

    return { state, nonce, codeChallenge };
  }

  consumeState(
    incomingState: string | undefined,
    cookieNonce: string | undefined
  ): OAuthStateVerification {
    if (!incomingState || !cookieNonce) return { valid: false };
    const entry = this.pendingStates.get(incomingState);
    if (!entry) return { valid: false };
    this.pendingStates.delete(incomingState); // Single-use token
    if (entry.expiresAt <= Date.now()) return { valid: false };

    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(this.sha256Hex(cookieNonce), 'utf8');
    if (expectedBuf.length !== actualBuf.length) return { valid: false };
    if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return { valid: false };

    return { valid: true, codeVerifier: entry.codeVerifier };
  }

  renderCallbackHtml(success: boolean, errorMessage?: string): string {
    const payload = success
      ? { type: 'OAUTH_AUTH_SUCCESS' }
      : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed.' };
    const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
    const statusText = success
      ? 'Authentication successful. This window will close automatically.'
      : 'Authentication failed. You can close this window and try again.';
    const fallbackHref = success ? '/dashboard' : '/login';

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>CryptoChat Google Sign-In</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f6f8fd; color: #0f172a; }
      p { font-size: 14px; color: #475569; text-align: center; padding: 24px; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '${fallbackHref}';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
  }
}

export const googleOAuthService = new GoogleOAuthService();

export const getAppUrl = () => googleOAuthService.getAppUrl();
export const getGoogleRedirectUri = (callbackPath = '/auth/callback') =>
  googleOAuthService.getRedirectUri(callbackPath);
export const createOAuthState = () => googleOAuthService.createState();
export const consumeOAuthState = (
  incomingState: string | undefined,
  cookieNonce: string | undefined
) => googleOAuthService.consumeState(incomingState, cookieNonce);
export const renderOAuthCallbackHtml = (success: boolean, errorMessage?: string) =>
  googleOAuthService.renderCallbackHtml(success, errorMessage);
