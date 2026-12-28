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

export interface RichMessagePayload {
  text: string;
  mediaDataUrl?: string | null;
}

/**
 * Utility class for safe binary/Base64 encoding and byte concatenation.
 */
export class ByteCodec {
  toBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  fromBase64(b64: string): ArrayBuffer {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
    const combined = new Uint8Array(new ArrayBuffer(a.byteLength + b.byteLength));
    combined.set(a, 0);
    combined.set(b, a.byteLength);
    return combined;
  }
}

/**
 * Codec class for structured client-side rich messages (text + encrypted media).
 */
export class RichPayloadCodec {
  encode(payload: RichMessagePayload): string {
    if (!payload.mediaDataUrl) {
      return payload.text;
    }
    return JSON.stringify({
      __cc: 2,
      text: payload.text,
      mediaDataUrl: payload.mediaDataUrl,
    });
  }

  decode(plaintext: string): RichMessagePayload {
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
}

/**
 * WebCrypto end-to-end encryption engine (ECDH P-256 + HKDF + AES-256-GCM + ECDSA P-256).
 */
export class E2EECryptoEngine {
  private readonly hkdfSalt = new TextEncoder().encode('CryptoChat-ECDH-HKDF-Salt-v1');
  private readonly hkdfInfo = new TextEncoder().encode('CryptoChat-E2EE-Message-v1');
  private readonly groupWrapInfo = new TextEncoder().encode('CryptoChat-GroupKey-Wrap-v1');
  private readonly sharedKeyCache = new WeakMap<CryptoKey, Map<string, Promise<CryptoKey>>>();
  private readonly codec: ByteCodec;

  constructor(codec = new ByteCodec()) {
    this.codec = codec;
  }

  isValidPublicEcJwk(jwk: unknown): jwk is JsonWebKey {
    if (!jwk || typeof jwk !== 'object') return false;
    const candidate = jwk as Record<string, unknown>;
    if ('d' in candidate) return false;
    return (
      candidate.kty === 'EC' &&
      candidate.crv === 'P-256' &&
      typeof candidate.x === 'string' &&
      candidate.x.length >= 40 &&
      typeof candidate.y === 'string' &&
      candidate.y.length >= 40
    );
  }

  async computeFingerprint(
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

  async computeSafetyNumber(fingerprintA: string, fingerprintB: string): Promise<string[]> {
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

  async generateIdentityKeys(): Promise<LocalIdentityKeys> {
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
    const fingerprint = await this.computeFingerprint(ecdhPublicJwk, ecdsaPublicJwk);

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

  private async deriveSharedAesKeyUncached(
    myEcdhPrivateKey: CryptoKey,
    peerEcdhPublicJwk: JsonWebKey,
    info: Uint8Array<ArrayBuffer>
  ): Promise<CryptoKey> {
    if (!this.isValidPublicEcJwk(peerEcdhPublicJwk)) {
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
    const hkdfBaseKey = await crypto.subtle.importKey('raw', sharedBits, { name: 'HKDF' }, false, [
      'deriveKey',
    ]);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: this.hkdfSalt, info },
      hkdfBaseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async deriveSharedAesKey(
    myEcdhPrivateKey: CryptoKey,
    peerEcdhPublicJwk: JsonWebKey
  ): Promise<CryptoKey> {
    if (!this.isValidPublicEcJwk(peerEcdhPublicJwk)) {
      throw new Error('Invalid peer ECDH public key.');
    }
    const cacheKey = `${peerEcdhPublicJwk.x}|${peerEcdhPublicJwk.y}`;
    let perPrivate = this.sharedKeyCache.get(myEcdhPrivateKey);
    if (!perPrivate) {
      perPrivate = new Map();
      this.sharedKeyCache.set(myEcdhPrivateKey, perPrivate);
    }
    const existing = perPrivate.get(cacheKey);
    if (existing) return existing;

    const promise = this.deriveSharedAesKeyUncached(
      myEcdhPrivateKey,
      peerEcdhPublicJwk,
      this.hkdfInfo
    ).catch((err) => {
      perPrivate?.delete(cacheKey);
      throw err;
    });
    perPrivate.set(cacheKey, promise);
    return promise;
  }

  async encryptAndSignMessage(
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
    const signedInput = this.codec.concat(iv, new Uint8Array(encryptedBuf));
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      myEcdsaPrivateKey,
      signedInput
    );
    return {
      ciphertext: this.codec.toBase64(encryptedBuf),
      iv: this.codec.toBase64(iv.buffer),
      signature: this.codec.toBase64(sigBuf),
    };
  }

  async decryptAndVerifyMessage(
    ciphertextB64: string,
    ivB64: string,
    signatureB64: string,
    sharedAesKey: CryptoKey,
    senderEcdsaPublicJwk: JsonWebKey | null
  ): Promise<{ plaintext: string; signatureValid: boolean | null; error?: string }> {
    try {
      const cipherBuf = this.codec.fromBase64(ciphertextB64);
      const ivBuf = new Uint8Array(this.codec.fromBase64(ivB64));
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
        if (!this.isValidPublicEcJwk(senderEcdsaPublicJwk)) {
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
          const sigBuf = this.codec.fromBase64(signatureB64);
          const signedInput = this.codec.concat(ivBuf, new Uint8Array(cipherBuf));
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
      return { plaintext: new TextDecoder().decode(decryptedBuf), signatureValid };
    } catch {
      return {
        plaintext: '',
        signatureValid: false,
        error: 'Unable to verify or decrypt this message with your current device keys.',
      };
    }
  }

  async generateGroupRoomKey(): Promise<CryptoKey> {
    return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }

  async wrapGroupKeyForPeer(
    roomKey: CryptoKey,
    myEcdhPrivateKey: CryptoKey,
    myEcdhPublicJwk: JsonWebKey,
    peerEcdhPublicJwk: JsonWebKey,
    senderId: string
  ): Promise<WrappedGroupKeyEnvelope> {
    const wrapAesKey = await this.deriveSharedAesKeyUncached(
      myEcdhPrivateKey,
      peerEcdhPublicJwk,
      this.groupWrapInfo
    );
    const rawRoomKey = await crypto.subtle.exportKey('raw', roomKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrappedBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: iv, tagLength: 128 },
      wrapAesKey,
      rawRoomKey
    );
    return {
      wrappedKey: this.codec.toBase64(wrappedBuf),
      iv: this.codec.toBase64(iv.buffer),
      senderId,
      senderEcdhPublicJwk: myEcdhPublicJwk,
    };
  }

  async unwrapGroupKeyFromEnvelope(
    envelope: WrappedGroupKeyEnvelope,
    myEcdhPrivateKey: CryptoKey
  ): Promise<CryptoKey> {
    const wrapAesKey = await this.deriveSharedAesKeyUncached(
      myEcdhPrivateKey,
      envelope.senderEcdhPublicJwk,
      this.groupWrapInfo
    );
    const iv = new Uint8Array(this.codec.fromBase64(envelope.iv));
    const wrappedBuf = this.codec.fromBase64(envelope.wrappedKey);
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

  async probeModernCurves(): Promise<{ x25519: boolean; ed25519: boolean }> {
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

  async deriveX25519SharedAesKey(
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
      { name: 'HKDF', hash: 'SHA-256', salt: this.hkdfSalt, info: this.hkdfInfo },
      hkdfBase,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  formatPublicKeyPemLabel(jwk: JsonWebKey | null, label: string): string {
    if (!jwk) return 'Not available';
    const payload = btoa(JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }));
    const lines = payload.match(/.{1,56}/g) || [payload];
    return [`-----BEGIN ${label}-----`, ...lines, `-----END ${label}-----`].join('\n');
  }
}

export const byteCodec = new ByteCodec();
export const richPayloadCodec = new RichPayloadCodec();
export const cryptoEngine = new E2EECryptoEngine(byteCodec);

export const isValidPublicEcJwk = (jwk: unknown): jwk is JsonWebKey =>
  cryptoEngine.isValidPublicEcJwk(jwk);
export const computeFingerprint = (
  ecdhPublicJwk: JsonWebKey | null,
  ecdsaPublicJwk: JsonWebKey | null
) => cryptoEngine.computeFingerprint(ecdhPublicJwk, ecdsaPublicJwk);
export const computeSafetyNumber = (fingerprintA: string, fingerprintB: string) =>
  cryptoEngine.computeSafetyNumber(fingerprintA, fingerprintB);
export const generateIdentityKeys = () => cryptoEngine.generateIdentityKeys();
export const deriveSharedAesKey = (myEcdhPrivateKey: CryptoKey, peerEcdhPublicJwk: JsonWebKey) =>
  cryptoEngine.deriveSharedAesKey(myEcdhPrivateKey, peerEcdhPublicJwk);
export const encryptAndSignMessage = (
  plaintext: string,
  sharedAesKey: CryptoKey,
  myEcdsaPrivateKey: CryptoKey
) => cryptoEngine.encryptAndSignMessage(plaintext, sharedAesKey, myEcdsaPrivateKey);
export const decryptAndVerifyMessage = (
  ciphertextB64: string,
  ivB64: string,
  signatureB64: string,
  sharedAesKey: CryptoKey,
  senderEcdsaPublicJwk: JsonWebKey | null
) =>
  cryptoEngine.decryptAndVerifyMessage(
    ciphertextB64,
    ivB64,
    signatureB64,
    sharedAesKey,
    senderEcdsaPublicJwk
  );
export const generateGroupRoomKey = () => cryptoEngine.generateGroupRoomKey();
export const wrapGroupKeyForPeer = (
  roomKey: CryptoKey,
  myEcdhPrivateKey: CryptoKey,
  myEcdhPublicJwk: JsonWebKey,
  peerEcdhPublicJwk: JsonWebKey,
  senderId: string
) =>
  cryptoEngine.wrapGroupKeyForPeer(
    roomKey,
    myEcdhPrivateKey,
    myEcdhPublicJwk,
    peerEcdhPublicJwk,
    senderId
  );
export const unwrapGroupKeyFromEnvelope = (
  envelope: WrappedGroupKeyEnvelope,
  myEcdhPrivateKey: CryptoKey
) => cryptoEngine.unwrapGroupKeyFromEnvelope(envelope, myEcdhPrivateKey);
export const encryptWithRoomKey = encryptAndSignMessage;
export const decryptWithRoomKey = decryptAndVerifyMessage;
export const encodeRichMessagePayload = (payload: RichMessagePayload) =>
  richPayloadCodec.encode(payload);
export const decodeRichMessagePayload = (plaintext: string) => richPayloadCodec.decode(plaintext);
export const probeModernCurves = () => cryptoEngine.probeModernCurves();
export const deriveX25519SharedAesKey = (privateKey: CryptoKey, peerPublicKey: CryptoKey) =>
  cryptoEngine.deriveX25519SharedAesKey(privateKey, peerPublicKey);
export const formatPublicKeyPemLabel = (jwk: JsonWebKey | null, label: string) =>
  cryptoEngine.formatPublicKeyPemLabel(jwk, label);
