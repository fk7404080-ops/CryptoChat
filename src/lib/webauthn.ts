export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials?.get === 'function'
  );
}

export function base64UrlToBuffer(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export interface WebAuthnRegistrationServerOptions {
  challengeId: string;
  publicKey: {
    challenge: string;
    rp: { id: string; name: string };
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
    timeout: number;
    authenticatorSelection?: AuthenticatorSelectionCriteria;
    excludeCredentials?: Array<{ id: string; type: 'public-key' }>;
  };
}

export interface WebAuthnAuthServerOptions {
  challengeId: string;
  publicKey: {
    challenge: string;
    rpId: string;
    timeout: number;
    userVerification?: UserVerificationRequirement;
    allowCredentials?: Array<{ id: string; type: 'public-key' }>;
  };
}

export async function createPasskeyCredential(serverOptions: WebAuthnRegistrationServerOptions): Promise<{
  challengeId: string;
  credentialId: string;
  publicKeySpkiBase64: string;
  clientDataJSON: string;
  authData: string;
}> {
  if (!isWebAuthnSupported()) {
    throw new Error('Face ID / Passkey authentication is not supported by this browser.');
  }

  const publicKeyOptions: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(serverOptions.publicKey.challenge),
    rp: serverOptions.publicKey.rp,
    user: {
      id: base64UrlToBuffer(serverOptions.publicKey.user.id),
      name: serverOptions.publicKey.user.name,
      displayName: serverOptions.publicKey.user.displayName,
    },
    pubKeyCredParams: serverOptions.publicKey.pubKeyCredParams,
    timeout: serverOptions.publicKey.timeout,
    authenticatorSelection: serverOptions.publicKey.authenticatorSelection,
    excludeCredentials: (serverOptions.publicKey.excludeCredentials || []).map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
    })),
    attestation: 'none',
  };

  const credential = (await navigator.credentials.create({
    publicKey: publicKeyOptions,
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric passkey creation was cancelled.');
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  if (!spkiBuffer) {
    throw new Error(
      'This authenticator did not expose an ECDSA SPKI public key. Try Chrome, Edge, or Safari with platform biometrics.'
    );
  }
  const authDataBuffer =
    typeof response.getAuthenticatorData === 'function' ? response.getAuthenticatorData() : null;
  if (!authDataBuffer) {
    throw new Error('Missing authenticator verification data from passkey response.');
  }

  return {
    challengeId: serverOptions.challengeId,
    credentialId: credential.id,
    publicKeySpkiBase64: bufferToBase64(spkiBuffer),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authData: bufferToBase64Url(authDataBuffer),
  };
}

export async function assertPasskeyCredential(serverOptions: WebAuthnAuthServerOptions): Promise<{
  challengeId: string;
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}> {
  if (!isWebAuthnSupported()) {
    throw new Error('Face ID / Passkey authentication is not supported by this browser.');
  }

  const publicKeyOptions: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(serverOptions.publicKey.challenge),
    rpId: serverOptions.publicKey.rpId,
    timeout: serverOptions.publicKey.timeout,
    userVerification: serverOptions.publicKey.userVerification || 'preferred',
    allowCredentials: (serverOptions.publicKey.allowCredentials || []).map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
    })),
  };

  const assertion = (await navigator.credentials.get({
    publicKey: publicKeyOptions,
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Biometric verification was cancelled.');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  return {
    challengeId: serverOptions.challengeId,
    credentialId: assertion.id,
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(response.authenticatorData),
    signature: bufferToBase64Url(response.signature),
  };
}
