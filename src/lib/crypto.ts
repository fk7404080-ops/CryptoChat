import { WrappedGroupKeyEnvelope } from '../types';

export interface LocalIdentityKeys {
  ecdhPublicKey: CryptoKey;
  ecdhPrivateKey: CryptoKey;
  ecdsaPublicKey: CryptoKey;
  ecdsaPrivateKey: CryptoKey;
  ecdhPublicJwk: JsonWebKey;
  ecdsaPublicJwk: JsonWebKey;
  fingerprint: string;
}

const HKDF_SALT = new TextEncoder().encode('CryptoChat-ECDH-HKDF-Salt-v1');
const HKDF_INFO = new TextEncoder().encode('CryptoChat-E2EE-Message-v1');
const GROUP_WRAP_INFO = new TextEncoder().encode('CryptoChat-GroupKey-Wrap-v1');

// Safe leak-free per-private-key cache for derived peer AES-256-GCM keys
const sharedKeyCache = new WeakMap<CryptoKey, Map<string, Promise<CryptoKey>>>();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const combined = new Uint8Array(new ArrayBuffer(a.byteLength + b.byteLength));
  combined.set(a, 0);
  combined.set(b, a.byteLength);
  return combined;
}

export function isValidPublicEcJwk(jwk: unknown): jwk is JsonWebKey {
  if (!jwk || typeof jwk !== 'object') return false;
  const candidate = jwk as Record<string, unknown>;
  if ('d' in candidate) return false; // Never accept private key parameter
  return (
    candidate.kty === 'EC' &&
    candidate.crv === 'P-256' &&
    typeof candidate.x === 'string' &&
    candidate.x.length >= 40 &&
    typeof candidate.y === 'string' &&
    candidate.y.length >= 40
  );
}

export async function computeFingerprint(
  ecdhPublicJwk: JsonWebKey | null,
  ecdsaPublicJwk: JsonWebKey | null
): Promise<string> {
  if (!ecdhPublicJwk && !ecdsaPublicJwk) return 'Unregistered';
  const canonical = JSON.stringify({
    ecdh: ecdhPublicJwk
      ? { crv: ecdhPublicJwk.crv, kty: ecdhPublicJwk.kty, x: ecdhPublicJwk.x, y: ecdhPublicJwk.y }
      : null,
    ecdsa: ecdsaPublicJwk
      ? { crv: ecdsaPublicJwk.crv, kty: ecdsaPublicJwk.kty, x: ecdsaPublicJwk.x, y: ecdsaPublicJwk.y }
      : null,
  });
  const encoded = new TextEncoder().encode(canonical);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return hex.match(/.{1,4}/g)?.slice(0, 8).join(' ') || hex;
}

export async function computeSafetyNumber(
  fingerprintA: string,
  fingerprintB: string
): Promise<string[]> {
  const ordered = [fingerprintA, fingerprintB].sort().join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ordered));
  const bytes = new Uint8Array(digest);
  const blocks: string[] = [];
  for (let i = 0; i < 24; i += 2) {
    const val = ((bytes[i] << 8) | bytes[i + 1]) % 100000;
    blocks.push(val.toString().padStart(5, '0'));
  }
  return blocks;
}

export async function generateIdentityKeys(): Promise<LocalIdentityKeys> {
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
  const ecdsaPublicJwk = await crypto.subtle.exportKey('jwk', ecdsaPair.publicKey);
  const fingerprint = await computeFingerprint(ecdhPublicJwk, ecdsaPublicJwk);

  return {
    ecdhPublicKey: ecdhPair.publicKey,
    ecdhPrivateKey: ecdhPair.privateKey,
    ecdsaPublicKey: ecdsaPair.publicKey,
    ecdsaPrivateKey: ecdsaPair.privateKey,
    ecdhPublicJwk,
    ecdsaPublicJwk,
    fingerprint,
  };
}

async function deriveSharedAesKeyUncached(
  myEcdhPrivateKey: CryptoKey,
  peerEcdhPublicJwk: JsonWebKey,
  info: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  if (!isValidPublicEcJwk(peerEcdhPublicJwk)) {
    throw new Error('Invalid peer ECDH public key.');
  }
  const peerKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: peerEcdhPublicJwk.kty,
      crv: peerEcdhPublicJwk.crv,
      x: peerEcdhPublicJwk.x,
      y: peerEcdhPublicJwk.y,
      ext: true,
    },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    myEcdhPrivateKey,
    256
  );

  const hkdfBaseKey = await crypto.subtle.importKey(
    'raw',
    sharedBits,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: HKDF_SALT,
      info,
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function deriveSharedAesKey(
  myEcdhPrivateKey: CryptoKey,
  peerEcdhPublicJwk: JsonWebKey
): Promise<CryptoKey> {
  if (!isValidPublicEcJwk(peerEcdhPublicJwk)) {
    throw new Error('Invalid peer ECDH public key.');
  }
  const cacheKey = `${peerEcdhPublicJwk.x}|${peerEcdhPublicJwk.y}`;
  let perPrivate = sharedKeyCache.get(myEcdhPrivateKey);
  if (!perPrivate) {
    perPrivate = new Map();
    sharedKeyCache.set(myEcdhPrivateKey, perPrivate);
  }
  const existing = perPrivate.get(cacheKey);
  if (existing) {
    return existing;
  }
  const promise = deriveSharedAesKeyUncached(myEcdhPrivateKey, peerEcdhPublicJwk, HKDF_INFO).catch(
    (err) => {
      perPrivate?.delete(cacheKey);
      throw err;
    }
  );
  perPrivate.set(cacheKey, promise);
  return promise;
}

export async function encryptAndSignMessage(
  plaintext: string,
  sharedAesKey: CryptoKey,
  myEcdsaPrivateKey: CryptoKey
): Promise<{ ciphertext: string; iv: string; signature: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: iv, tagLength: 128 },
    sharedAesKey,
    encoded
  );
  const cipherBytes = new Uint8Array(encryptedBuf);
  const signedInput = concatBytes(iv, cipherBytes);
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    myEcdsaPrivateKey,
    signedInput
  );
  return {
    ciphertext: arrayBufferToBase64(encryptedBuf),
    iv: arrayBufferToBase64(iv.buffer),
    signature: arrayBufferToBase64(sigBuf),
  };
}

export async function decryptAndVerifyMessage(
  ciphertextB64: string,
  ivB64: string,
  signatureB64: string,
  sharedAesKey: CryptoKey,
  senderEcdsaPublicJwk: JsonWebKey | null
): Promise<{ plaintext: string; signatureValid: boolean | null; error?: string }> {
  try {
    const cipherBuf = base64ToArrayBuffer(ciphertextB64);
    const ivBuf = new Uint8Array(base64ToArrayBuffer(ivB64));
    if (ivBuf.byteLength !== 12) {
      return {
        plaintext: '',
        signatureValid: false,
        error: 'Message envelope rejected: invalid nonce length.',
      };
    }
    if (cipherBuf.byteLength < 16) {
      return {
        plaintext: '',
        signatureValid: false,
        error: 'Message envelope rejected: invalid ciphertext payload.',
      };
    }

    let signatureValid: boolean | null = null;

    if (senderEcdsaPublicJwk) {
      if (!isValidPublicEcJwk(senderEcdsaPublicJwk)) {
        return {
          plaintext: '',
          signatureValid: false,
          error: 'Sender signing key failed validation.',
        };
      }
      try {
        const senderEcdsaPub = await crypto.subtle.importKey(
          'jwk',
          {
            kty: senderEcdsaPublicJwk.kty,
            crv: senderEcdsaPublicJwk.crv,
            x: senderEcdsaPublicJwk.x,
            y: senderEcdsaPublicJwk.y,
            ext: true,
          },
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const sigBuf = base64ToArrayBuffer(signatureB64);
        const signedInput = concatBytes(ivBuf, new Uint8Array(cipherBuf));
        signatureValid = await crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          senderEcdsaPub,
          sigBuf,
          signedInput
        );
      } catch {
        signatureValid = false;
      }

      if (signatureValid === false) {
        return {
          plaintext: '',
          signatureValid: false,
          error: 'Message signature verification failed. Content was not displayed.',
        };
      }
    }

    const decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf, additionalData: ivBuf, tagLength: 128 },
      sharedAesKey,
      cipherBuf
    );
    const plaintext = new TextDecoder().decode(decryptedBuf);
    return { plaintext, signatureValid };
  } catch {
    return {
      plaintext: '',
      signatureValid: false,
      error: 'Unable to verify or decrypt this message with your current device keys.',
    };
  }
}

// ============================================================================
// Encrypted Group Chat Key Wrapping (Client-Side Room Keys)
// ============================================================================
export async function generateGroupRoomKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapGroupKeyForPeer(
  roomKey: CryptoKey,
  myEcdhPrivateKey: CryptoKey,
  myEcdhPublicJwk: JsonWebKey,
  peerEcdhPublicJwk: JsonWebKey,
  senderId: string
): Promise<WrappedGroupKeyEnvelope> {
  const wrapAesKey = await deriveSharedAesKeyUncached(
    myEcdhPrivateKey,
    peerEcdhPublicJwk,
    GROUP_WRAP_INFO
  );
  const rawRoomKey = await crypto.subtle.exportKey('raw', roomKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: iv, tagLength: 128 },
    wrapAesKey,
    rawRoomKey
  );
  return {
    wrappedKey: arrayBufferToBase64(wrappedBuf),
    iv: arrayBufferToBase64(iv.buffer),
    senderId,
    senderEcdhPublicJwk: myEcdhPublicJwk,
  };
}

export async function unwrapGroupKeyFromEnvelope(
  envelope: WrappedGroupKeyEnvelope,
  myEcdhPrivateKey: CryptoKey
): Promise<CryptoKey> {
  const wrapAesKey = await deriveSharedAesKeyUncached(
    myEcdhPrivateKey,
    envelope.senderEcdhPublicJwk,
    GROUP_WRAP_INFO
  );
  const iv = new Uint8Array(base64ToArrayBuffer(envelope.iv));
  const wrappedBuf = base64ToArrayBuffer(envelope.wrappedKey);
  const rawRoomKey = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: iv, tagLength: 128 },
    wrapAesKey,
    wrappedBuf
  );
  return crypto.subtle.importKey('raw', rawRoomKey, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export const encryptWithRoomKey = encryptAndSignMessage;
export const decryptWithRoomKey = decryptAndVerifyMessage;

// ============================================================================
// Structured Client-Side Payload Codec (Text + Encrypted WebP / File Content)
// ============================================================================
export interface RichMessagePayload {
  text: string;
  mediaDataUrl?: string | null;
}

export function encodeRichMessagePayload(payload: RichMessagePayload): string {
  if (!payload.mediaDataUrl) {
    return payload.text;
  }
  return JSON.stringify({
    __cc: 2,
    text: payload.text,
    mediaDataUrl: payload.mediaDataUrl,
  });
}

export function decodeRichMessagePayload(plaintext: string): RichMessagePayload {
  if (!plaintext || plaintext[0] !== '{') {
    return { text: plaintext };
  }
  try {
    const parsed = JSON.parse(plaintext) as Record<string, unknown>;
    if (parsed && parsed.__cc === 2 && typeof parsed.text === 'string') {
      return {
        text: parsed.text,
        mediaDataUrl: typeof parsed.mediaDataUrl === 'string' ? parsed.mediaDataUrl : null,
      };
    }
  } catch {
    // Plain message happens to start with '{'
  }
  return { text: plaintext };
}

// ============================================================================
// Modern X25519 / Ed25519 WebCrypto Support (Preserved alongside P-256 keys)
// ============================================================================
export async function probeModernCurves(): Promise<{ x25519: boolean; ed25519: boolean }> {
  let x25519 = false;
  let ed25519 = false;
  try {
    await crypto.subtle.generateKey({ name: 'X25519' } as AlgorithmIdentifier, false, [
      'deriveBits',
    ]);
    x25519 = true;
  } catch {
    x25519 = false;
  }
  try {
    await crypto.subtle.generateKey({ name: 'Ed25519' } as AlgorithmIdentifier, false, [
      'sign',
      'verify',
    ]);
    ed25519 = true;
  } catch {
    ed25519 = false;
  }
  return { x25519, ed25519 };
}

export async function deriveX25519SharedAesKey(
  privateKey: CryptoKey,
  peerPublicKey: CryptoKey
): Promise<CryptoKey> {
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'X25519', public: peerPublicKey } as EcdhKeyDeriveParams,
    privateKey,
    256
  );
  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, { name: 'HKDF' }, false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info: HKDF_INFO },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function formatPublicKeyPemLabel(jwk: JsonWebKey | null, label: string): string {
  if (!jwk) return 'Not available';
  const payload = btoa(JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }));
  const lines = payload.match(/.{1,56}/g) || [payload];
  return [`-----BEGIN ${label}-----`, ...lines, `-----END ${label}-----`].join('\n');
}
