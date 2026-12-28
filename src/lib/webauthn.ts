export interface WebAuthnRegistrationServerOptions {
  challengeId: string;
  publicKey: {
    challenge: string;
    rp: { id: string; name: string };
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
    timeout: number;
    authenticatorSelection?: AuthenticatorSelectionCriteria;
    excludeCredentials?: Array<{
      id: string;
      type: 'public-key';
      transports?: AuthenticatorTransport[];
    }>;
  };
}

export interface WebAuthnAuthServerOptions {
  challengeId: string;
  publicKey: {
    challenge: string;
    rpId: string;
    timeout: number;
    userVerification?: UserVerificationRequirement;
    allowCredentials?: Array<{
      id: string;
      type: 'public-key';
      transports?: AuthenticatorTransport[];
    }>;
  };
}

export interface WebAuthnSupportStatus {
  supported: boolean;
  secureContext: boolean;
  inIframe: boolean;
  reason?: string;
}

export type WebAuthnErrorCode =
  | 'UNSUPPORTED'
  | 'INSECURE_CONTEXT'
  | 'IFRAME_BLOCKED'
  | 'CANCELLED_OR_TIMEOUT'
  | 'ALREADY_REGISTERED'
  | 'REQUEST_IN_PROGRESS'
  | 'INVALID_RESPONSE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export class WebAuthnFriendlyError extends Error {
  readonly code: WebAuthnErrorCode;
  readonly retryable: boolean;

  constructor(message: string, code: WebAuthnErrorCode, retryable = true) {
    super(message);
    this.name = 'WebAuthnFriendlyError';
    this.code = code;
    this.retryable = retryable;
  }
}

export const DEFAULT_PASSKEY_AUTH_ERROR =
  'Passkey authentication could not be completed. Please try again.';
export const DEFAULT_PASSKEY_REGISTER_ERROR =
  'Passkey setup could not be completed. Please try again.';

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isSecureWebAuthnContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return (
    window.location.protocol === 'https:' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]'
  );
}

export function checkWebAuthnSupport(): WebAuthnSupportStatus {
  const inIframe = isRunningInIframe();
  const secureContext = isSecureWebAuthnContext();

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      secureContext: false,
      inIframe: false,
      reason: 'Passkeys require a modern browser on HTTPS.',
    };
  }

  if (!secureContext) {
    return {
      supported: false,
      secureContext: false,
      inIframe,
      reason:
        'Face ID / Passkey requires a secure HTTPS connection. Please use email and password or open the HTTPS site.',
    };
  }

  const hasApi =
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials?.get === 'function';

  if (!hasApi) {
    return {
      supported: false,
      secureContext: true,
      inIframe,
      reason:
        'This browser or device does not support Face ID / Passkey. Please sign in with email and password or Google.',
    };
  }

  return {
    supported: true,
    secureContext: true,
    inIframe,
  };
}

/**
 * Maps raw browser WebAuthn / DOMException failures into safe, user-friendly messages
 * without exposing raw internal exception names like "NotAllowedError".
 */
export function classifyWebAuthnError(
  err: unknown,
  mode: 'auth' | 'register' = 'auth'
): WebAuthnFriendlyError {
  if (err instanceof WebAuthnFriendlyError) {
    return err;
  }

  const fallbackMsg =
    mode === 'register' ? DEFAULT_PASSKEY_REGISTER_ERROR : DEFAULT_PASSKEY_AUTH_ERROR;
  const rawName =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  const rawMessage =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message)
      : typeof err === 'string'
        ? err
        : '';
  const lower = rawMessage.toLowerCase();
  const inIframe = isRunningInIframe();

  if (rawName === 'InvalidStateError') {
    return new WebAuthnFriendlyError(
      mode === 'register'
        ? 'This device already has a passkey registered for your account.'
        : fallbackMsg,
      'ALREADY_REGISTERED',
      false
    );
  }

  if (
    rawName === 'SecurityError' ||
    lower.includes('permissions policy') ||
    lower.includes('publickey-credentials') ||
    lower.includes('relying party') ||
    lower.includes('invalid domain')
  ) {
    if (inIframe) {
      return new WebAuthnFriendlyError(
        'Passkeys cannot run inside an embedded preview window. Open the app directly over HTTPS or use email and password.',
        'IFRAME_BLOCKED',
        false
      );
    }
    return new WebAuthnFriendlyError(
      'Passkey domain verification is unavailable here. Please use HTTPS on the official site or sign in with email and password.',
      'INSECURE_CONTEXT',
      false
    );
  }

  if (rawName === 'NotSupportedError') {
    return new WebAuthnFriendlyError(
      'This device or browser does not support the requested passkey method. Use email and password instead.',
      'UNSUPPORTED',
      false
    );
  }

  if (
    rawName === 'NotAllowedError' ||
    rawName === 'AbortError' ||
    lower.includes('notallowederror') ||
    lower.includes('timed out') ||
    lower.includes('was not allowed') ||
    lower.includes('aborted') ||
    lower.includes('cancel')
  ) {
    if (inIframe && lower.includes('permissions policy')) {
      return new WebAuthnFriendlyError(
        'Passkeys are blocked inside this embedded preview frame. Open the app directly over HTTPS or use email and password.',
        'IFRAME_BLOCKED',
        false
      );
    }
    return new WebAuthnFriendlyError(fallbackMsg, 'CANCELLED_OR_TIMEOUT', true);
  }

  if (rawName === 'TypeError' || rawName === 'DataError') {
    return new WebAuthnFriendlyError(fallbackMsg, 'INVALID_RESPONSE', true);
  }

  // If the server returned a clean, non-DOMException error message, preserve it
  const looksLikeRawDomError =
    /error:|exception|domexception|webauthn|navigator\.credentials|notallowed|invalidstate|securityerror|aborterror/i.test(
      rawMessage
    );
  if (rawMessage && !looksLikeRawDomError && rawMessage.length <= 180) {
    return new WebAuthnFriendlyError(rawMessage, 'SERVER_ERROR', true);
  }

  return new WebAuthnFriendlyError(fallbackMsg, 'UNKNOWN', true);
}

/**
 * WebAuthn / Passkey client helper class for Face ID, Touch ID, Windows Hello, and security keys.
 * Uses an in-flight mutex and AbortController to prevent overlapping browser prompts.
 */
export class WebAuthnClient {
  private activeController: AbortController | null = null;
  private inFlight = false;

  getSupport(): WebAuthnSupportStatus {
    return checkWebAuthnSupport();
  }

  isSupported(): boolean {
    return checkWebAuthnSupport().supported;
  }

  cancelPending(): void {
    if (this.activeController) {
      try {
        this.activeController.abort();
      } catch {
        // Ignore abort cleanup failures
      }
      this.activeController = null;
    }
    this.inFlight = false;
  }

  base64UrlToBuffer(value: string): ArrayBuffer {
    const padded = value
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = window.atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  bufferToBase64Url(buffer: ArrayBuffer): string {
    return this.bufferToBase64(buffer).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  bufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }

  private assertReady(mode: 'auth' | 'register'): void {
    const support = this.getSupport();
    if (!support.supported) {
      throw new WebAuthnFriendlyError(
        support.reason ||
          (mode === 'register' ? DEFAULT_PASSKEY_REGISTER_ERROR : DEFAULT_PASSKEY_AUTH_ERROR),
        support.secureContext ? 'UNSUPPORTED' : 'INSECURE_CONTEXT',
        false
      );
    }
    if (this.inFlight) {
      throw new WebAuthnFriendlyError(
        'A passkey prompt is already open. Complete or dismiss it, then try again.',
        'REQUEST_IN_PROGRESS',
        true
      );
    }
  }

  async createPasskey(serverOptions: WebAuthnRegistrationServerOptions): Promise<{
    challengeId: string;
    credentialId: string;
    publicKeySpkiBase64: string;
    clientDataJSON: string;
    authData: string;
  }> {
    this.assertReady('register');

    const controller = new AbortController();
    this.activeController = controller;
    this.inFlight = true;

    try {
      const publicKeyOptions: PublicKeyCredentialCreationOptions = {
        challenge: this.base64UrlToBuffer(serverOptions.publicKey.challenge),
        rp: serverOptions.publicKey.rp,
        user: {
          id: this.base64UrlToBuffer(serverOptions.publicKey.user.id),
          name: serverOptions.publicKey.user.name,
          displayName: serverOptions.publicKey.user.displayName,
        },
        pubKeyCredParams: serverOptions.publicKey.pubKeyCredParams,
        timeout: Math.min(Math.max(serverOptions.publicKey.timeout || 60000, 15000), 120000),
        authenticatorSelection: serverOptions.publicKey.authenticatorSelection || {
          userVerification: 'preferred',
          residentKey: 'preferred',
        },
        excludeCredentials: (serverOptions.publicKey.excludeCredentials || []).map((c) => ({
          id: this.base64UrlToBuffer(c.id),
          type: 'public-key',
          ...(c.transports ? { transports: c.transports } : {}),
        })),
        attestation: 'none',
      };

      const credential = (await navigator.credentials.create({
        publicKey: publicKeyOptions,
        signal: controller.signal,
      })) as PublicKeyCredential | null;

      if (!credential) {
        throw new WebAuthnFriendlyError(
          DEFAULT_PASSKEY_REGISTER_ERROR,
          'CANCELLED_OR_TIMEOUT',
          true
        );
      }

      const response = credential.response as AuthenticatorAttestationResponse;
      const spkiBuffer =
        typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
      if (!spkiBuffer) {
        throw new WebAuthnFriendlyError(
          'Your browser did not provide the required passkey public key. Try Chrome, Edge, or Safari.',
          'UNSUPPORTED',
          false
        );
      }
      const authDataBuffer =
        typeof response.getAuthenticatorData === 'function'
          ? response.getAuthenticatorData()
          : null;
      if (!authDataBuffer) {
        throw new WebAuthnFriendlyError(
          'Passkey setup could not be verified by this browser. Try a modern browser on HTTPS.',
          'UNSUPPORTED',
          false
        );
      }

      return {
        challengeId: serverOptions.challengeId,
        credentialId: credential.id,
        publicKeySpkiBase64: this.bufferToBase64(spkiBuffer),
        clientDataJSON: this.bufferToBase64Url(response.clientDataJSON),
        authData: this.bufferToBase64Url(authDataBuffer),
      };
    } catch (err) {
      throw classifyWebAuthnError(err, 'register');
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
      }
      this.inFlight = false;
    }
  }

  async assertPasskey(serverOptions: WebAuthnAuthServerOptions): Promise<{
    challengeId: string;
    credentialId: string;
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
  }> {
    this.assertReady('auth');

    const controller = new AbortController();
    this.activeController = controller;
    this.inFlight = true;

    try {
      const publicKeyOptions: PublicKeyCredentialRequestOptions = {
        challenge: this.base64UrlToBuffer(serverOptions.publicKey.challenge),
        rpId: serverOptions.publicKey.rpId,
        timeout: Math.min(Math.max(serverOptions.publicKey.timeout || 60000, 15000), 120000),
        userVerification: serverOptions.publicKey.userVerification || 'preferred',
        allowCredentials: (serverOptions.publicKey.allowCredentials || []).map((c) => ({
          id: this.base64UrlToBuffer(c.id),
          type: 'public-key',
          ...(c.transports ? { transports: c.transports } : {}),
        })),
      };

      const assertion = (await navigator.credentials.get({
        publicKey: publicKeyOptions,
        signal: controller.signal,
      })) as PublicKeyCredential | null;

      if (!assertion) {
        throw new WebAuthnFriendlyError(DEFAULT_PASSKEY_AUTH_ERROR, 'CANCELLED_OR_TIMEOUT', true);
      }

      const response = assertion.response as AuthenticatorAssertionResponse;
      return {
        challengeId: serverOptions.challengeId,
        credentialId: assertion.id,
        clientDataJSON: this.bufferToBase64Url(response.clientDataJSON),
        authenticatorData: this.bufferToBase64Url(response.authenticatorData),
        signature: this.bufferToBase64Url(response.signature),
      };
    } catch (err) {
      throw classifyWebAuthnError(err, 'auth');
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
      }
      this.inFlight = false;
    }
  }
}

export const webAuthnClient = new WebAuthnClient();

export const isWebAuthnSupported = () => webAuthnClient.isSupported();
export const cancelPendingWebAuthn = () => webAuthnClient.cancelPending();
export const base64UrlToBuffer = (value: string) => webAuthnClient.base64UrlToBuffer(value);
export const bufferToBase64Url = (buffer: ArrayBuffer) => webAuthnClient.bufferToBase64Url(buffer);
export const bufferToBase64 = (buffer: ArrayBuffer) => webAuthnClient.bufferToBase64(buffer);
export const createPasskeyCredential = (serverOptions: WebAuthnRegistrationServerOptions) =>
  webAuthnClient.createPasskey(serverOptions);
export const assertPasskeyCredential = (serverOptions: WebAuthnAuthServerOptions) =>
  webAuthnClient.assertPasskey(serverOptions);
