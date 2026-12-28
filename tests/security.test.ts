import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodeCrypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import WebSocket from 'ws';
import { createCryptoChatApp } from '../server.ts';
import {
  decodeRichMessagePayload,
  decryptAndVerifyMessage,
  decryptWithRoomKey,
  deriveSharedAesKey,
  encodeRichMessagePayload,
  encryptAndSignMessage,
  encryptWithRoomKey,
  generateGroupRoomKey,
  generateIdentityKeys,
  unwrapGroupKeyFromEnvelope,
  wrapGroupKeyForPeer,
} from '../src/lib/crypto.ts';

let server: Server;
let baseUrl = '';
let tempDir = '';

async function apiFetch(
  pathname: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, any> | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, json, text };
}

const otpInbox = new Map<string, string>();

async function loginWithOtp(
  identifier: string,
  password: string,
  headers: Record<string, string> = {},
  rememberMe = true
) {
  const step1 = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers,
    body: { identifier, password, rememberMe },
  });
  assert.equal(step1.res.status, 200, `Expected 200 on OTP step 1, got ${step1.res.status}: ${step1.text}`);
  assert.equal(step1.json?.requiresOtp, true);
  const challengeId = step1.json?.challengeId as string;
  assert.ok(challengeId);
  const code = otpInbox.get(challengeId);
  assert.ok(code && /^\d{6}$/.test(code), 'Expected 6-digit OTP captured by dispatch callback');
  assert.equal(step1.text.includes(code), false, 'OTP code must NEVER leak in HTTP response');

  const step2 = await apiFetch('/api/auth/otp/verify', {
    method: 'POST',
    headers,
    body: { challengeId, code },
  });
  return { step1, ...step2, challengeId, code };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptochat-sec-'));
  const app = await createCryptoChatApp({
    dataDir: tempDir,
    enableVite: false,
    rateLimitMax: 400,
    onOtpDispatched: (evt) => {
      otpInbox.set(evt.challengeId, evt.code);
    },
    verifyGoogleIdToken: async (idToken: string) => {
      if (idToken === 'valid-google-token-verified') {
        return {
          uid: 'google-uid-1001',
          email: 'google.user@example.edu',
          email_verified: true,
          name: 'Grace Hopper',
        };
      }
      if (idToken === 'unverified-google-token') {
        return {
          uid: 'google-uid-1002',
          email: 'unverified.user@example.edu',
          email_verified: false,
          name: 'Unverified User',
        };
      }
      throw new Error('Invalid Firebase Google token');
    },
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('1. Unauthenticated access is blocked on all protected endpoints', async () => {
  const endpoints = [
    ['GET', '/api/auth/me'],
    ['GET', '/api/contacts'],
    ['GET', '/api/conversations'],
    ['GET', '/api/sessions'],
    ['GET', '/api/lab/status'],
    ['GET', '/api/lab/documentation'],
    ['POST', '/api/contacts'],
    ['PUT', '/api/profile'],
    ['DELETE', '/api/account'],
  ] as const;

  for (const [method, endpoint] of endpoints) {
    const { res } = await apiFetch(endpoint, { method });
    assert.equal(res.status, 401, `Expected 401 for ${method} ${endpoint}`);
  }
});

test('2. Role-based authorization blocks privilege escalation and normal users from lab APIs', async () => {
  const aliceKeys = await generateIdentityKeys();
  const bobKeys = await generateIdentityKeys();

  // Attempt role injection during registration
  const regAlice = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Alice Normal',
      username: 'alice_norm',
      email: 'alice@example.edu',
      password: 'Password!1234',
      role: 'academic_reviewer',
      publicKeys: {
        ecdhPublicJwk: aliceKeys.ecdhPublicJwk,
        ecdsaPublicJwk: aliceKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regAlice.res.status, 201);
  assert.equal(regAlice.json?.user.role, 'user');
  const aliceToken = regAlice.json!.token as string;

  // Normal user cannot read protected academic documentation
  const labDenied = await apiFetch('/api/lab/documentation', { token: aliceToken });
  assert.equal(labDenied.res.status, 403);

  // First-run academic claim sets passcode and grants Alice academic_reviewer
  const claimAlice = await apiFetch('/api/lab/claim-role', {
    method: 'POST',
    token: aliceToken,
    body: { passcode: 'AcademicReview2026' },
  });
  assert.equal(claimAlice.res.status, 200);
  assert.equal(claimAlice.json?.user.role, 'academic_reviewer');

  const labAllowed = await apiFetch('/api/lab/documentation', { token: aliceToken });
  assert.equal(labAllowed.res.status, 200);
  assert.equal(labAllowed.json?.authorized, true);
  assert.ok(Array.isArray(labAllowed.json?.modules) && labAllowed.json!.modules.length === 3);

  // Second user with wrong passcode is denied
  const regBob = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Bob Reviewer',
      username: 'bob_rev',
      email: 'bob@example.edu',
      password: 'Password!1234',
      publicKeys: {
        ecdhPublicJwk: bobKeys.ecdhPublicJwk,
        ecdsaPublicJwk: bobKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regBob.res.status, 201);
  const bobToken = regBob.json!.token as string;

  const wrongClaim = await apiFetch('/api/lab/claim-role', {
    method: 'POST',
    token: bobToken,
    body: { passcode: 'WrongPasscode123' },
  });
  assert.equal(wrongClaim.res.status, 403);

  const bobLabStillDenied = await apiFetch('/api/lab/documentation', { token: bobToken });
  assert.equal(bobLabStillDenied.res.status, 403);
});

test('3. Cross-user isolation & IDOR protections prevent unauthorized data access', async () => {
  const keysA = await generateIdentityKeys();
  const keysB = await generateIdentityKeys();
  const keysC = await generateIdentityKeys();

  const uA = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'User Alpha',
      username: 'user_alpha',
      email: 'alpha@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: keysA.ecdhPublicJwk, ecdsaPublicJwk: keysA.ecdsaPublicJwk },
    },
  });
  const uB = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'User Beta',
      username: 'user_beta',
      email: 'beta@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: keysB.ecdhPublicJwk, ecdsaPublicJwk: keysB.ecdsaPublicJwk },
    },
  });
  const uC = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'User Gamma',
      username: 'user_gamma',
      email: 'gamma@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: keysC.ecdhPublicJwk, ecdsaPublicJwk: keysC.ecdsaPublicJwk },
    },
  });

  const tokenA = uA.json!.token as string;
  const tokenB = uB.json!.token as string;
  const idB = uB.json!.user.id as string;
  const idC = uC.json!.user.id as string;

  // Alpha adds Beta (not Gamma)
  const addBeta = await apiFetch('/api/contacts', {
    method: 'POST',
    token: tokenA,
    body: { query: 'user_beta' },
  });
  assert.equal(addBeta.res.status, 201);
  const alphaBetaContactId = addBeta.json!.contact.id as string;

  // Alpha tries to read, mark read, or send to Gamma (no contact link -> 403 IDOR block)
  const getGammaMsgs = await apiFetch(`/api/conversations/${idC}/messages`, { token: tokenA });
  assert.equal(getGammaMsgs.res.status, 403);

  const readGammaMsgs = await apiFetch(`/api/conversations/${idC}/read`, {
    method: 'POST',
    token: tokenA,
  });
  assert.equal(readGammaMsgs.res.status, 403);

  const aesAC = await deriveSharedAesKey(keysA.ecdhPrivateKey, keysC.ecdhPublicJwk);
  const envAC = await encryptAndSignMessage('Unsolicited message', aesAC, keysA.ecdsaPrivateKey);
  const postGammaMsg = await apiFetch(`/api/conversations/${idC}/messages`, {
    method: 'POST',
    token: tokenA,
    body: envAC,
  });
  assert.equal(postGammaMsg.res.status, 403);

  // Beta cannot verify or delete Alpha's contact link record ID
  const betaVerifyAlphasLink = await apiFetch(`/api/contacts/${alphaBetaContactId}/verify`, {
    method: 'POST',
    token: tokenB,
  });
  assert.equal(betaVerifyAlphasLink.res.status, 404);

  const betaDeleteAlphasLink = await apiFetch(`/api/contacts/${alphaBetaContactId}`, {
    method: 'DELETE',
    token: tokenB,
  });
  assert.equal(betaDeleteAlphasLink.res.status, 404);

  // Beta cannot revoke Alpha's session
  const alphaSessions = await apiFetch('/api/sessions', { token: tokenA });
  const alphaSessionId = alphaSessions.json!.sessions[0].id as string;
  const betaRevokeAlpha = await apiFetch(`/api/sessions/${alphaSessionId}`, {
    method: 'DELETE',
    token: tokenB,
  });
  assert.equal(betaRevokeAlpha.res.status, 404);

  // Alpha CAN message Beta
  const aesAB = await deriveSharedAesKey(keysA.ecdhPrivateKey, keysB.ecdhPublicJwk);
  const envAB = await encryptAndSignMessage('Verified contact message', aesAB, keysA.ecdsaPrivateKey);
  const postBetaMsg = await apiFetch(`/api/conversations/${idB}/messages`, {
    method: 'POST',
    token: tokenA,
    body: envAB,
  });
  assert.equal(postBetaMsg.res.status, 201);
});

test('4. Session invalidation on logout, invalid tokens, and brute-force lockout', async () => {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Session Tester',
      username: 'sess_tester',
      email: 'sess@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);
  const token = reg.json!.token as string;

  // Short malformed token rejected
  const shortTok = await apiFetch('/api/auth/me', { token: 'shorttoken' });
  assert.equal(shortTok.res.status, 401);

  // Valid token works
  const meOk = await apiFetch('/api/auth/me', { token });
  assert.equal(meOk.res.status, 200);

  // Logout immediately revokes session
  const logout = await apiFetch('/api/auth/logout', { method: 'POST', token });
  assert.equal(logout.res.status, 200);

  const meAfterLogout = await apiFetch('/api/auth/me', { token });
  assert.equal(meAfterLogout.res.status, 401);

  // 5 consecutive wrong logins lock the account with 429 + Retry-After
  for (let i = 0; i < 5; i++) {
    const fail = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'sess_tester', password: 'WrongPassword!' },
    });
    assert.equal(fail.res.status, 401);
  }
  const locked = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'sess_tester', password: 'Password!1234' },
  });
  assert.equal(locked.res.status, 429);
  assert.ok(locked.res.headers.get('retry-after'));
});

test('5. IP rate limiting returns 429 with Retry-After header', async () => {
  const rlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryptochat-rl-'));
  const rlApp = await createCryptoChatApp({ dataDir: rlDir, enableVite: false, rateLimitMax: 3 });
  let rlServer: Server | null = null;
  let rlUrl = '';
  try {
    await new Promise<void>((resolve) => {
      rlServer = rlApp.listen(0, '127.0.0.1', () => {
        const addr = rlServer!.address() as AddressInfo;
        rlUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${rlUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'nobody', password: 'Password!1234' }),
      });
      assert.equal(r.status, 401);
    }

    const throttled = await fetch(`${rlUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'nobody', password: 'Password!1234' }),
    });
    assert.equal(throttled.status, 429);
    assert.ok(throttled.headers.get('retry-after'));
  } finally {
    if (rlServer) {
      await new Promise<void>((resolve) => rlServer!.close(() => resolve()));
    }
    fs.rmSync(rlDir, { recursive: true, force: true });
  }
});

test('6. Cross-origin CSRF protection rejects mismatched Origin header on mutating API calls', async () => {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Origin Tester',
      username: 'origin_tester',
      email: 'origin@example.edu',
      password: 'Password!1234',
    },
  });
  const token = reg.json!.token as string;

  const evilRes = await apiFetch('/api/contacts', {
    method: 'POST',
    token,
    headers: { Origin: 'https://evil-attacker.example' },
    body: { query: 'user_alpha' },
  });
  assert.equal(evilRes.res.status, 403);
});

test('7. Input validation rejects private JWK upload, malformed envelopes, and sanitizes filenames + encrypts peer keys at rest', async () => {
  const keys = await generateIdentityKeys();
  const privJwk = await crypto.subtle.exportKey('jwk', keys.ecdhPrivateKey);

  // Reject private key parameter 'd' on registration
  const regWithPriv = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Key Tester',
      username: 'key_tester',
      email: 'key@example.edu',
      password: 'Password!1234',
      publicKeys: {
        ecdhPublicJwk: privJwk,
        ecdsaPublicJwk: keys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regWithPriv.res.status, 400);

  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Valid Key User',
      username: 'valid_key_user',
      email: 'validkey@example.edu',
      password: 'Password!1234',
      publicKeys: {
        ecdhPublicJwk: keys.ecdhPublicJwk,
        ecdsaPublicJwk: keys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(reg.res.status, 201);
  const token = reg.json!.token as string;

  // Reject private key parameter 'd' on PUT /api/keys
  const putPrivKey = await apiFetch('/api/keys', {
    method: 'PUT',
    token,
    body: {
      ecdhPublicJwk: privJwk,
      ecdsaPublicJwk: keys.ecdsaPublicJwk,
    },
  });
  assert.equal(putPrivKey.res.status, 400);

  // Create interactive study peer and verify keys are encrypted at rest
  const peerRes = await apiFetch('/api/contacts', {
    method: 'POST',
    token,
    body: {
      createStudyPeer: true,
      fullName: 'Dr. Jordan',
      department: 'Security',
    },
  });
  assert.equal(peerRes.res.status, 201);
  const peerId = peerRes.json!.contact.peerUserId as string;

  const storeRaw = fs.readFileSync(path.join(tempDir, 'store.json'), 'utf8');
  assert.equal(storeRaw.includes('ecdhPrivateJwk'), false, 'Private JWK must not appear in plaintext store.json');
  assert.equal(storeRaw.includes('encryptedPeerKeys'), true);
  const stats = fs.statSync(path.join(tempDir, 'store.json'));
  assert.equal(stats.mode & 0o777, 0o600);

  // Invalid IV length (8 bytes instead of 12) rejected
  const badIv = await apiFetch(`/api/conversations/${peerId}/messages`, {
    method: 'POST',
    token,
    body: {
      iv: Buffer.alloc(8).toString('base64'),
      ciphertext: Buffer.alloc(32).toString('base64'),
      signature: Buffer.alloc(64).toString('base64'),
    },
  });
  assert.equal(badIv.res.status, 400);

  // Short ciphertext (< 16 bytes GCM tag) rejected
  const badCipher = await apiFetch(`/api/conversations/${peerId}/messages`, {
    method: 'POST',
    token,
    body: {
      iv: Buffer.alloc(12).toString('base64'),
      ciphertext: Buffer.alloc(8).toString('base64'),
      signature: Buffer.alloc(64).toString('base64'),
    },
  });
  assert.equal(badCipher.res.status, 400);

  // Path traversal in attachmentMeta.name is stripped to basename
  const peerKeysPub = peerRes.json!.contact.publicKeys.ecdhPublicJwk as JsonWebKey;
  const aes = await deriveSharedAesKey(keys.ecdhPrivateKey, peerKeysPub);
  const env = await encryptAndSignMessage('File attached', aes, keys.ecdsaPrivateKey);
  const traversalRes = await apiFetch(`/api/conversations/${peerId}/messages`, {
    method: 'POST',
    token,
    body: {
      ...env,
      attachmentMeta: {
        name: '../../etc/passwd',
        size: 512,
        mimeType: 'text/plain',
      },
    },
  });
  assert.equal(traversalRes.res.status, 201);
  assert.equal(traversalRes.json!.message.attachmentMeta.name, 'passwd');
});

test('8. E2EE encryption correctness and strict rejection of tampered ciphertext, IV, or signature', async () => {
  const sender = await generateIdentityKeys();
  const recipient = await generateIdentityKeys();

  const senderAes = await deriveSharedAesKey(sender.ecdhPrivateKey, recipient.ecdhPublicJwk);
  const recipientAes = await deriveSharedAesKey(recipient.ecdhPrivateKey, sender.ecdhPublicJwk);

  const secretText = 'Confidential syllabus review note #42';
  const envelope = await encryptAndSignMessage(secretText, senderAes, sender.ecdsaPrivateKey);

  // Valid decryption & signature verification
  const validResult = await decryptAndVerifyMessage(
    envelope.ciphertext,
    envelope.iv,
    envelope.signature,
    recipientAes,
    sender.ecdsaPublicJwk
  );
  assert.equal(validResult.plaintext, secretText);
  assert.equal(validResult.signatureValid, true);

  // Tampered ECDSA signature must withhold plaintext even if ciphertext is intact
  const sigBytes = Buffer.from(envelope.signature, 'base64');
  sigBytes[0] ^= 0xff;
  const badSigResult = await decryptAndVerifyMessage(
    envelope.ciphertext,
    envelope.iv,
    sigBytes.toString('base64'),
    recipientAes,
    sender.ecdsaPublicJwk
  );
  assert.equal(badSigResult.plaintext, '');
  assert.equal(badSigResult.signatureValid, false);
  assert.ok(badSigResult.error);

  // Tampered ciphertext must fail verification and decryption
  const cipherBytes = Buffer.from(envelope.ciphertext, 'base64');
  cipherBytes[cipherBytes.length - 1] ^= 0x01;
  const badCipherResult = await decryptAndVerifyMessage(
    cipherBytes.toString('base64'),
    envelope.iv,
    envelope.signature,
    recipientAes,
    sender.ecdsaPublicJwk
  );
  assert.equal(badCipherResult.plaintext, '');
  assert.equal(badCipherResult.signatureValid, false);

  // Tampered IV must fail signature & AAD-bound decryption
  const ivBytes = Buffer.from(envelope.iv, 'base64');
  ivBytes[0] ^= 0xff;
  const badIvResult = await decryptAndVerifyMessage(
    envelope.ciphertext,
    ivBytes.toString('base64'),
    envelope.signature,
    recipientAes,
    sender.ecdsaPublicJwk
  );
  assert.equal(badIvResult.plaintext, '');
  assert.equal(badIvResult.signatureValid, false);
});

test('9. HTTP security headers and neutral error responses are enforced', async () => {
  const { res } = await apiFetch('/api/nonexistent-route');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(res.headers.get('cache-control')?.includes('no-store'));
});

test('10. Registration prevents account enumeration and account deletion verifies password', async () => {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Enum Guard',
      username: 'enum_guard',
      email: 'enum@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);
  const token = reg.json!.token as string;

  const conflictEmail = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Other User',
      username: 'other_unique',
      email: 'enum@example.edu',
      password: 'Password!1234',
    },
  });
  const conflictUsername = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Other User',
      username: 'enum_guard',
      email: 'other_unique@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(conflictEmail.res.status, 409);
  assert.equal(conflictUsername.res.status, 409);
  assert.equal(conflictEmail.json?.error, conflictUsername.json?.error);

  // Account deletion requires valid password
  const delWrong = await apiFetch('/api/account', {
    method: 'DELETE',
    token,
    body: { password: 'WrongPassword!' },
  });
  assert.equal(delWrong.res.status, 403);

  const delRight = await apiFetch('/api/account', {
    method: 'DELETE',
    token,
    body: { password: 'Password!1234' },
  });
  assert.equal(delRight.res.status, 200);

  const meGone = await apiFetch('/api/auth/me', { token });
  assert.equal(meGone.res.status, 401);
});

test('11. Cookie session flags (HttpOnly/SameSite/Partitioned) and CSRF enforcement on mutating endpoints', async () => {
  // Plain HTTP registration issues HttpOnly + SameSite=Lax cookie
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Cookie Guard',
      username: 'cookie_guard',
      email: 'cookie@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);
  const setCookie = reg.res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('cc_session='), 'Expected cc_session cookie');
  assert.ok(setCookie.includes('HttpOnly'), 'Expected HttpOnly attribute');
  assert.ok(setCookie.includes('SameSite=Lax'), 'Expected SameSite=Lax on plain HTTP');

  const cookiePair = setCookie.split(';')[0];
  const csrfToken = reg.json!.csrfToken as string;
  assert.ok(typeof csrfToken === 'string' && csrfToken.length >= 32);

  // Proxied HTTPS login (2-step OTP verify) issues Secure; SameSite=None; Partitioned
  const httpsLogin = await loginWithOtp('cookie_guard', 'Password!1234', {
    'x-forwarded-proto': 'https',
  });
  assert.equal(httpsLogin.res.status, 200);
  const httpsCookie = httpsLogin.res.headers.get('set-cookie') || '';
  assert.ok(httpsCookie.includes('HttpOnly'));
  assert.ok(httpsCookie.includes('Secure'));
  assert.ok(httpsCookie.includes('SameSite=None'));
  assert.ok(httpsCookie.includes('Partitioned'));

  // Cookie-authenticated PUT /api/settings/theme WITHOUT X-CSRF-Token is rejected (403)
  const noCsrfTheme = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair },
    body: { theme: 'dark' },
  });
  assert.equal(noCsrfTheme.res.status, 403);

  // Cookie-authenticated PUT /api/settings/theme WITH wrong X-CSRF-Token is rejected (403)
  const badCsrfTheme = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': 'invalid-csrf-token' },
    body: { theme: 'dark' },
  });
  assert.equal(badCsrfTheme.res.status, 403);

  // Cookie-authenticated POST /api/auth/logout WITHOUT X-CSRF-Token is rejected (403)
  const noCsrfLogout = await apiFetch('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: cookiePair },
  });
  assert.equal(noCsrfLogout.res.status, 403);

  // Cookie-authenticated PUT /api/settings/theme WITH valid X-CSRF-Token succeeds
  const okTheme = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': csrfToken },
    body: { theme: 'dark' },
  });
  assert.equal(okTheme.res.status, 200);
  assert.equal(okTheme.json?.user.theme, 'dark');

  // Invalid theme payload rejected
  const invalidTheme = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': csrfToken },
    body: { theme: 'neon' },
  });
  assert.equal(invalidTheme.res.status, 400);
});

test('12. Tests A-D: Theme persistence across refresh & re-login, secure logout cookie clearing, and no-store headers', async () => {
  // Register user -> default theme is 'light'
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Theme Persister',
      username: 'theme_user',
      email: 'theme@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);
  assert.equal(reg.json?.user.theme, 'light');
  let cookiePair = (reg.res.headers.get('set-cookie') || '').split(';')[0];
  let csrfToken = reg.json!.csrfToken as string;

  // Test A: Enable Dark Mode -> saved in backend profile & restored on refresh (/api/auth/me)
  const setDark = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': csrfToken },
    body: { theme: 'dark' },
  });
  assert.equal(setDark.res.status, 200);
  assert.equal(setDark.json?.user.theme, 'dark');

  const refreshMe = await apiFetch('/api/auth/me', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(refreshMe.res.status, 200);
  assert.equal(refreshMe.json?.user.theme, 'dark');
  assert.ok(refreshMe.json?.csrfToken, 'Expected session-bound CSRF token on /api/auth/me refresh');
  assert.ok(refreshMe.res.headers.get('cache-control')?.includes('no-store'));

  // Verify protected route responses emit no-store cache headers (prevents Back/bfcache leak)
  for (const protectedPath of ['/dashboard', '/chat', '/contacts', '/profile', '/settings/account']) {
    const pageRes = await apiFetch(protectedPath);
    assert.ok(
      pageRes.res.headers.get('cache-control')?.includes('no-store'),
      `Expected Cache-Control: no-store on ${protectedPath}`
    );
  }

  // Test B: Secure POST Logout terminates session, clears cookie, redirects to /login/, keeps user.theme in DB
  const logoutRes = await apiFetch('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': csrfToken },
  });
  assert.equal(logoutRes.res.status, 200);
  assert.equal(logoutRes.json?.redirectTo, '/login/');
  const clearHeader = logoutRes.res.headers.get('set-cookie') || '';
  assert.ok(clearHeader.includes('cc_session=;'), 'Expected cleared cc_session cookie');
  assert.ok(clearHeader.includes('Max-Age=0'), 'Expected Max-Age=0 on cleared cookie');

  // Test D: Replaying old cookie after logout is rejected (401)
  const afterLogoutMe = await apiFetch('/api/auth/me', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(afterLogoutMe.res.status, 401);

  const afterLogoutContacts = await apiFetch('/api/contacts', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(afterLogoutContacts.res.status, 401);

  // Test C: Logging back in restores saved Dark Mode preference from database
  const relogin = await loginWithOtp('theme_user', 'Password!1234');
  assert.equal(relogin.res.status, 200);
  assert.equal(relogin.json?.user.theme, 'dark');
  cookiePair = (relogin.res.headers.get('set-cookie') || '').split(';')[0];
  csrfToken = relogin.json!.csrfToken as string;

  // Toggle back to Light Mode and verify persistence on refresh
  const setLight = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: cookiePair, 'X-CSRF-Token': csrfToken },
    body: { theme: 'light' },
  });
  assert.equal(setLight.res.status, 200);
  assert.equal(setLight.json?.user.theme, 'light');

  const refreshLightMe = await apiFetch('/api/auth/me', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(refreshLightMe.res.status, 200);
  assert.equal(refreshLightMe.json?.user.theme, 'light');
});

test('13. Admin Panel RBAC, IP tracking, suspension, reporting, audit logs, and strict privacy isolation', async () => {
  const adminKeys = await generateIdentityKeys();
  const aliceKeys = await generateIdentityKeys();
  const bobKeys = await generateIdentityKeys();

  // Register admin candidate, Alice, and Bob
  const regAdmin = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Platform Admin',
      username: 'platform_admin',
      email: 'admin@example.edu',
      password: 'AdminPassword!1234',
      role: 'admin', // Must be ignored on registration
      publicKeys: {
        ecdhPublicJwk: adminKeys.ecdhPublicJwk,
        ecdsaPublicJwk: adminKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regAdmin.res.status, 201);
  assert.equal(regAdmin.json?.user.role, 'user', 'Registration must ignore role=admin injection');
  const adminToken = regAdmin.json!.token as string;
  const adminId = regAdmin.json!.user.id as string;

  const regAlice = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Alice Reporter',
      username: 'alice_report',
      email: 'alicerep@example.edu',
      password: 'AlicePassword!1234',
      publicKeys: {
        ecdhPublicJwk: aliceKeys.ecdhPublicJwk,
        ecdsaPublicJwk: aliceKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regAlice.res.status, 201);
  const aliceToken = regAlice.json!.token as string;
  const aliceId = regAlice.json!.user.id as string;

  const regBob = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Bob Target',
      username: 'bob_target',
      email: 'bobtarget@example.edu',
      password: 'BobPassword!1234',
      publicKeys: {
        ecdhPublicJwk: bobKeys.ecdhPublicJwk,
        ecdsaPublicJwk: bobKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(regBob.res.status, 201);
  let bobToken = regBob.json!.token as string;
  const bobId = regBob.json!.user.id as string;

  // 1 & 2. Unauthenticated requests blocked (401) on all admin endpoints
  const adminEndpoints = [
    ['GET', '/api/admin/dashboard'],
    ['GET', '/api/admin/users'],
    ['GET', `/api/admin/users/${bobId}`],
    ['POST', `/api/admin/users/${bobId}/status`],
    ['POST', `/api/admin/users/${bobId}/role`],
    ['GET', '/api/admin/logins'],
    ['GET', '/api/admin/security'],
    ['GET', '/api/admin/reports'],
    ['PATCH', '/api/admin/reports/nonexistent'],
    ['GET', '/api/admin/audit-logs'],
  ] as const;

  for (const [method, ep] of adminEndpoints) {
    const unauth = await apiFetch(ep, { method });
    assert.equal(unauth.res.status, 401, `Expected 401 for unauth ${method} ${ep}`);
  }

  // Normal user cannot access Admin APIs (403)
  for (const [method, ep] of adminEndpoints) {
    const denied = await apiFetch(ep, {
      method,
      token: aliceToken,
      body: method === 'GET' ? undefined : {},
    });
    assert.equal(denied.res.status, 403, `Expected 403 for normal user ${method} ${ep}`);
  }

  // Protected /admin routes return no-store cache headers
  for (const adminRoute of ['/admin', '/admin/users', '/admin/logins', '/admin/security', '/admin/reports']) {
    const pageRes = await apiFetch(adminRoute);
    assert.ok(
      pageRes.res.headers.get('cache-control')?.includes('no-store'),
      `Expected Cache-Control: no-store on ${adminRoute}`
    );
  }

  // First-run admin authorization
  const claimAdmin = await apiFetch('/api/admin/claim-role', {
    method: 'POST',
    token: adminToken,
    body: { passcode: 'StrongAdminPass2026!' },
  });
  assert.equal(claimAdmin.res.status, 200);
  assert.equal(claimAdmin.json?.user.role, 'admin');

  // Subsequent non-admin self-elevation attempt MUST be rejected (403)
  const selfElevate = await apiFetch('/api/admin/claim-role', {
    method: 'POST',
    token: aliceToken,
    body: { passcode: 'StrongAdminPass2026!' },
  });
  assert.equal(selfElevate.res.status, 403);

  // Alice adds Bob as a contact and sends an encrypted message containing a secret marker
  const addBob = await apiFetch('/api/contacts', {
    method: 'POST',
    token: aliceToken,
    body: { query: 'bob_target' },
  });
  assert.equal(addBob.res.status, 201);

  const aesAB = await deriveSharedAesKey(aliceKeys.ecdhPrivateKey, bobKeys.ecdhPublicJwk);
  const envAB = await encryptAndSignMessage(
    'CONFIDENTIAL_E2EE_SECRET_MARKER_99182',
    aesAB,
    aliceKeys.ecdsaPrivateKey
  );
  const sendMsg = await apiFetch(`/api/conversations/${bobId}/messages`, {
    method: 'POST',
    token: aliceToken,
    body: envAB,
  });
  assert.equal(sendMsg.res.status, 201);

  // 4, 5 & 6. Login activity, failed login tracking, trusted proxy IP, approximate location, and new-device detection
  const failedBobLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'x-forwarded-for': '203.0.113.45, 10.0.0.1',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
    },
    body: { identifier: 'bob_target', password: 'WrongBobPassword!' },
  });
  assert.equal(failedBobLogin.res.status, 401);

  const firstBobLogin = await loginWithOtp('bob_target', 'BobPassword!1234', {
    'x-forwarded-for': '203.0.113.45, 10.0.0.1',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
  });
  assert.equal(firstBobLogin.res.status, 200);
  bobToken = firstBobLogin.json!.token as string;

  // Second login from mobile device in a different IP region triggers isNewDevice + isUnusual
  const secondBobLogin = await loginWithOtp('bobtarget@example.edu', 'BobPassword!1234', {
    'x-forwarded-for': '198.51.100.77',
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148 Safari/604.1',
  });
  assert.equal(secondBobLogin.res.status, 200);

  const loginsRes = await apiFetch('/api/admin/logins?search=bob&limit=10', { token: adminToken });
  assert.equal(loginsRes.res.status, 200);
  const bobLogs = loginsRes.json!.logs as Array<Record<string, any>>;
  assert.ok(bobLogs.length >= 3);
  const proxyFail = bobLogs.find((l) => l.status === 'failed');
  assert.ok(proxyFail, 'Expected failed login attempt recorded');
  assert.equal(proxyFail.ipAddress, '203.0.113.45');
  assert.equal(proxyFail.approxLocation, 'Singapore, SG (Approximate)');
  assert.equal(proxyFail.browser, 'Chrome');
  assert.equal(proxyFail.os, 'Windows');
  assert.equal(proxyFail.deviceType, 'Desktop');

  const mobileSuccess = bobLogs.find((l) => l.status === 'success' && l.deviceType === 'Mobile');
  assert.ok(mobileSuccess, 'Expected mobile success login recorded');
  assert.equal(mobileSuccess.isNewDevice, true);
  assert.equal(mobileSuccess.isUnusual, true);
  assert.equal(mobileSuccess.ipAddress, '198.51.100.77');

  // Verify no password appears anywhere in login logs or security events
  const loginsText = JSON.stringify(loginsRes.json);
  assert.equal(loginsText.includes('WrongBobPassword!'), false);
  assert.equal(loginsText.includes('BobPassword!1234'), false);

  // 8. User submits a report -> Admin views & resolves with suspension
  const createReport = await apiFetch('/api/reports', {
    method: 'POST',
    token: aliceToken,
    body: {
      reportedUserId: bobId,
      category: 'spam',
      reason: 'Automated unsolicited link sharing across contacts.',
    },
  });
  assert.equal(createReport.res.status, 201);
  const reportId = createReport.json!.report.id as string;

  const listReports = await apiFetch('/api/admin/reports?status=pending', { token: adminToken });
  assert.equal(listReports.res.status, 200);
  assert.ok(listReports.json!.reports.some((r: any) => r.id === reportId));

  // 3. Admin search & filter users
  const searchUsers = await apiFetch('/api/admin/users?search=bobtarget&status=active', {
    token: adminToken,
  });
  assert.equal(searchUsers.res.status, 200);
  assert.equal(searchUsers.json!.users.length, 1);
  assert.equal(searchUsers.json!.users[0].id, bobId);

  // 7. Admin resolves report and suspends Bob -> terminates sessions & blocks login
  const resolveAndSuspend = await apiFetch(`/api/admin/reports/${reportId}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      status: 'resolved',
      resolutionNote: 'Confirmed spam activity.',
      suspendReportedUser: true,
    },
  });
  assert.equal(resolveAndSuspend.res.status, 200);
  assert.equal(resolveAndSuspend.json?.report.status, 'resolved');
  assert.equal(resolveAndSuspend.json?.report.reportedAccountStatus, 'suspended');

  // Bob's previously valid session token is immediately terminated (401)
  const bobMidSession = await apiFetch('/api/auth/me', { token: bobToken });
  assert.equal(bobMidSession.res.status, 401);

  // Bob cannot sign in while suspended (403)
  const bobBlockedLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'bob_target', password: 'BobPassword!1234' },
  });
  assert.equal(bobBlockedLogin.res.status, 403);

  // Suspended filter finds Bob
  const suspendedFilter = await apiFetch('/api/admin/users?status=suspended', {
    token: adminToken,
  });
  assert.equal(suspendedFilter.res.status, 200);
  assert.ok(suspendedFilter.json!.users.some((u: any) => u.id === bobId));

  // Admin reactivates Bob -> sign-in works again
  const reactivateBob = await apiFetch(`/api/admin/users/${bobId}/status`, {
    method: 'POST',
    token: adminToken,
    body: { status: 'active' },
  });
  assert.equal(reactivateBob.res.status, 200);
  assert.equal(reactivateBob.json?.user.status, 'active');

  const bobLoginAgain = await loginWithOtp('bob_target', 'BobPassword!1234');
  assert.equal(bobLoginAgain.res.status, 200);

  // 8b. Audit logs recorded admin actions
  const auditRes = await apiFetch('/api/admin/audit-logs', { token: adminToken });
  assert.equal(auditRes.res.status, 200);
  const actions = (auditRes.json!.auditLogs as Array<Record<string, any>>).map((a) => a.action);
  assert.ok(actions.includes('admin_role_claimed'));
  assert.ok(actions.includes('report_updated'));
  assert.ok(actions.includes('user_activated'));

  // 9. Strict Privacy Isolation across ALL admin endpoints
  const dashboardRes = await apiFetch('/api/admin/dashboard', { token: adminToken });
  assert.equal(dashboardRes.res.status, 200);
  assert.ok(dashboardRes.json!.totalUsers >= 3);
  assert.ok(dashboardRes.json!.totalSuccessfulLogins >= 2);
  assert.ok(dashboardRes.json!.totalFailedLogins >= 1);

  const userDetailRes = await apiFetch(`/api/admin/users/${aliceId}`, { token: adminToken });
  assert.equal(userDetailRes.res.status, 200);

  const securityRes = await apiFetch('/api/admin/security', { token: adminToken });
  assert.equal(securityRes.res.status, 200);
  assert.ok(
    securityRes.json!.events.some((e: any) => e.type === 'unauthorized_access'),
    'Expected unauthorized_access event recorded'
  );

  const combinedAdminPayloads = JSON.stringify([
    dashboardRes.json,
    searchUsers.json,
    userDetailRes.json,
    loginsRes.json,
    securityRes.json,
    listReports.json,
    auditRes.json,
  ]);

  for (const forbiddenField of [
    'passwordHash',
    'passwordSalt',
    'codeHash',
    'codeSalt',
    'googleSub',
    'ecdhPrivateJwk',
    'ecdsaPrivateJwk',
    'ciphertext',
    'encryptedCsrfToken',
    'tokenHash',
    'csrfTokenHash',
    'CONFIDENTIAL_E2EE_SECRET_MARKER_99182',
    adminToken,
    aliceToken,
  ]) {
    assert.equal(
      combinedAdminPayloads.includes(forbiddenField),
      false,
      `Admin payload must NEVER contain "${forbiddenField}"`
    );
  }
  assert.ok(adminId);
});

test('14. Real-time WebSocket presence/typing, pagination, replies, delete scopes, encrypted group chats, and WebP avatar validation', async () => {
  const u1Keys = await generateIdentityKeys();
  const u2Keys = await generateIdentityKeys();
  const u3Keys = await generateIdentityKeys();

  const reg1 = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'WS User One',
      username: 'ws_user_one',
      email: 'ws1@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: u1Keys.ecdhPublicJwk, ecdsaPublicJwk: u1Keys.ecdsaPublicJwk },
    },
  });
  const reg2 = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'WS User Two',
      username: 'ws_user_two',
      email: 'ws2@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: u2Keys.ecdhPublicJwk, ecdsaPublicJwk: u2Keys.ecdsaPublicJwk },
    },
  });
  const reg3 = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'WS Outsider',
      username: 'ws_outsider',
      email: 'ws3@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: u3Keys.ecdhPublicJwk, ecdsaPublicJwk: u3Keys.ecdsaPublicJwk },
    },
  });

  const u1Token = reg1.json!.token as string;
  const u1Id = reg1.json!.user.id as string;
  const u2Token = reg2.json!.token as string;
  const u2Id = reg2.json!.user.id as string;
  const u3Token = reg3.json!.token as string;
  const u3Id = reg3.json!.user.id as string;

  // User 1 adds User 2 as contact (not User 3)
  const add2 = await apiFetch('/api/contacts', {
    method: 'POST',
    token: u1Token,
    body: { query: 'ws_user_two' },
  });
  assert.equal(add2.res.status, 201);

  // WebP avatar validation (rejects non-webp, accepts valid small webp)
  const badAvatar = await apiFetch('/api/profile', {
    method: 'PUT',
    token: u1Token,
    body: {
      fullName: 'WS User One',
      bio: '',
      department: '',
      avatarWebp: 'data:image/png;base64,iVBORw0KGgo=',
    },
  });
  assert.equal(badAvatar.res.status, 400);

  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const goodAvatar = await apiFetch('/api/profile', {
    method: 'PUT',
    token: u1Token,
    body: {
      fullName: 'WS User One',
      bio: 'Updated bio',
      department: 'Security',
      avatarWebp: validWebp,
    },
  });
  assert.equal(goodAvatar.res.status, 200);
  assert.equal(goodAvatar.json?.user.avatarWebp, validWebp);

  // Unauthenticated WebSocket connection must be rejected
  const wsUrl = baseUrl.replace(/^http/, 'ws') + '/ws';
  await new Promise<void>((resolve) => {
    const badWs = new WebSocket(wsUrl);
    badWs.on('unexpected-response', (_req, res) => {
      assert.equal(res.statusCode, 401);
      resolve();
    });
    badWs.on('error', () => resolve());
  });

  // Authenticated WebSockets for User 1 and User 2
  const ws1 = new WebSocket(wsUrl, { headers: { Authorization: `Bearer ${u1Token}` } });
  const ws2 = new WebSocket(wsUrl, { headers: { Authorization: `Bearer ${u2Token}` } });
  await Promise.all([
    new Promise<void>((r) => ws1.once('open', () => r())),
    new Promise<void>((r) => ws2.once('open', () => r())),
  ]);

  const u2Events: any[] = [];
  ws2.on('message', (raw) => {
    try {
      u2Events.push(JSON.parse(raw.toString()));
    } catch {
      // ignore
    }
  });

  // Typing indicator from User 1 reaches User 2
  ws1.send(JSON.stringify({ type: 'typing:start', peerId: u2Id }));
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(
    u2Events.some((e) => e.type === 'typing:update' && e.scope === 'dm' && e.userId === u1Id && e.typing === true),
    'Expected typing:update event delivered to contact via WebSocket'
  );

  // Rich WebP E2EE payload + Pagination + Reply + Delete scopes
  const aes12 = await deriveSharedAesKey(u1Keys.ecdhPrivateKey, u2Keys.ecdhPublicJwk);
  const sentIds: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const payload = encodeRichMessagePayload({
      text: `Paginated message #${i}`,
      mediaDataUrl: i === 4 ? validWebp : null,
    });
    const env = await encryptAndSignMessage(payload, aes12, u1Keys.ecdsaPrivateKey);
    const res = await apiFetch(`/api/conversations/${u2Id}/messages`, {
      method: 'POST',
      token: u1Token,
      body: {
        ...env,
        replyToId: i > 1 ? sentIds[i - 2] : null,
        attachmentMeta:
          i === 4 ? { name: 'photo.webp', size: 64, mimeType: 'image/webp', isImage: true } : null,
      },
    });
    assert.equal(res.res.status, 201);
    sentIds.push(res.json!.message.id);
  }

  // Cursor pagination: page 1 (latest 2) + page 2 (before cursor)
  const page1 = await apiFetch(`/api/conversations/${u2Id}/messages?limit=2`, { token: u1Token });
  assert.equal(page1.res.status, 200);
  assert.equal(page1.json!.messages.length, 2);
  assert.equal(page1.json!.hasMore, true);
  assert.ok(page1.json!.nextCursor);
  assert.equal(page1.json!.messages[1].replyToId, sentIds[2]);

  // Verify User 2 can decrypt rich WebP payload
  const aes21 = await deriveSharedAesKey(u2Keys.ecdhPrivateKey, u1Keys.ecdhPublicJwk);
  const lastEnv = page1.json!.messages[1];
  const decLast = await decryptAndVerifyMessage(
    lastEnv.ciphertext,
    lastEnv.iv,
    lastEnv.signature,
    aes21,
    u1Keys.ecdsaPublicJwk
  );
  const parsedRich = decodeRichMessagePayload(decLast.plaintext);
  assert.equal(parsedRich.text, 'Paginated message #4');
  assert.equal(parsedRich.mediaDataUrl, validWebp);

  const page2 = await apiFetch(
    `/api/conversations/${u2Id}/messages?limit=2&before=${encodeURIComponent(page1.json!.nextCursor)}`,
    { token: u1Token }
  );
  assert.equal(page2.res.status, 200);
  assert.equal(page2.json!.messages.length, 2);
  assert.equal(page2.json!.hasMore, false);

  // Non-sender cannot delete for everyone (403)
  const nonSenderDel = await apiFetch(
    `/api/conversations/${u1Id}/messages/${sentIds[0]}?scope=everyone`,
    { method: 'DELETE', token: u2Token }
  );
  assert.equal(nonSenderDel.res.status, 403);

  // Delete for me hides only for User 2
  const delMe = await apiFetch(`/api/conversations/${u1Id}/messages/${sentIds[0]}?scope=me`, {
    method: 'DELETE',
    token: u2Token,
  });
  assert.equal(delMe.res.status, 200);
  const u2AfterDelMe = await apiFetch(`/api/conversations/${u1Id}/messages`, { token: u2Token });
  assert.equal(u2AfterDelMe.json!.messages.some((m: any) => m.id === sentIds[0]), false);

  // Sender deletes message #2 for everyone -> ciphertext wiped
  const delEveryone = await apiFetch(
    `/api/conversations/${u2Id}/messages/${sentIds[1]}?scope=everyone`,
    { method: 'DELETE', token: u1Token }
  );
  assert.equal(delEveryone.res.status, 200);
  assert.equal(delEveryone.json?.message.deletedForEveryone, true);
  assert.equal(delEveryone.json?.message.ciphertext, '');

  // Encrypted Group Chat: wrap random AES-256-GCM room key for U1 + U2 client-side
  const roomKey = await generateGroupRoomKey();
  const wrappedKeys = {
    [u1Id]: await wrapGroupKeyForPeer(
      roomKey,
      u1Keys.ecdhPrivateKey,
      u1Keys.ecdhPublicJwk,
      u1Keys.ecdhPublicJwk,
      u1Id
    ),
    [u2Id]: await wrapGroupKeyForPeer(
      roomKey,
      u1Keys.ecdhPrivateKey,
      u1Keys.ecdhPublicJwk,
      u2Keys.ecdhPublicJwk,
      u1Id
    ),
  };

  const createGroup = await apiFetch('/api/groups', {
    method: 'POST',
    token: u1Token,
    body: {
      name: 'Core Security Squad',
      description: 'End-to-end encrypted group room',
      memberIds: [u2Id],
      wrappedKeys,
    },
  });
  assert.equal(createGroup.res.status, 201);
  const groupId = createGroup.json!.group.id as string;

  // Outsider (User 3) cannot read or post to group (403)
  const outsiderRead = await apiFetch(`/api/groups/${groupId}/messages`, { token: u3Token });
  assert.equal(outsiderRead.res.status, 403);
  assert.ok(u3Id);

  // User 1 sends encrypted group message
  const GROUP_SECRET = 'TOP_SECRET_GROUP_MSG_40419';
  const groupEnv = await encryptWithRoomKey(GROUP_SECRET, roomKey, u1Keys.ecdsaPrivateKey);
  const postGroup = await apiFetch(`/api/groups/${groupId}/messages`, {
    method: 'POST',
    token: u1Token,
    body: groupEnv,
  });
  assert.equal(postGroup.res.status, 201);

  // Verify server store / group list never contains plaintext
  const u2Groups = await apiFetch('/api/groups', { token: u2Token });
  assert.equal(u2Groups.res.status, 200);
  const u2Group = u2Groups.json!.groups.find((g: any) => g.id === groupId);
  assert.ok(u2Group);
  assert.equal(JSON.stringify(u2Groups.json).includes(GROUP_SECRET), false);

  // User 2 unwraps room key client-side and decrypts message
  const unwrappedRoomKey = await unwrapGroupKeyFromEnvelope(
    u2Group.wrappedKeys[u2Id],
    u2Keys.ecdhPrivateKey
  );
  const u2Msgs = await apiFetch(`/api/groups/${groupId}/messages`, { token: u2Token });
  assert.equal(u2Msgs.res.status, 200);
  const decGroupMsg = await decryptWithRoomKey(
    u2Msgs.json!.messages[0].ciphertext,
    u2Msgs.json!.messages[0].iv,
    u2Msgs.json!.messages[0].signature,
    unwrappedRoomKey,
    u1Keys.ecdsaPublicJwk
  );
  assert.equal(decGroupMsg.plaintext, GROUP_SECRET);
  assert.equal(decGroupMsg.signatureValid, true);

  ws1.close();
  ws2.close();
});

test('15. Two-step scrypt OTP security: no code leakage on disk/HTTP, 5-attempt lockout, cooldown, and single-use invalidation', async () => {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'OTP Guard',
      username: 'otp_guard',
      email: 'otpguard@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);

  const step1 = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'otp_guard', password: 'Password!1234' },
  });
  assert.equal(step1.res.status, 200);
  const challengeId = step1.json!.challengeId as string;
  const realCode = otpInbox.get(challengeId)!;
  assert.ok(/^\d{6}$/.test(realCode));

  // Plaintext OTP must NEVER appear in API response or store.json on disk
  assert.equal(step1.text.includes(realCode), false);
  const storeRaw = fs.readFileSync(path.join(tempDir, 'store.json'), 'utf8');
  assert.equal(storeRaw.includes(`"${realCode}"`), false, 'OTP plaintext must be scrypt-hashed at rest');

  // Immediate resend hits 60s cooldown (429 + Retry-After)
  const earlyResend = await apiFetch('/api/auth/otp/resend', {
    method: 'POST',
    body: { challengeId },
  });
  assert.equal(earlyResend.res.status, 429);
  assert.ok(earlyResend.res.headers.get('retry-after'));

  // 4 wrong attempts return neutral 401; 5th locks the challenge with 429
  const wrongCode = realCode === '000000' ? '999999' : '000000';
  for (let i = 0; i < 4; i++) {
    const attempt = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { challengeId, code: wrongCode },
    });
    assert.equal(attempt.res.status, 401);
  }
  const lockedAttempt = await apiFetch('/api/auth/otp/verify', {
    method: 'POST',
    body: { challengeId, code: wrongCode },
  });
  assert.equal(lockedAttempt.res.status, 429);

  // Even the real code is rejected once the challenge is exhausted
  const afterLockout = await apiFetch('/api/auth/otp/verify', {
    method: 'POST',
    body: { challengeId, code: realCode },
  });
  assert.equal(afterLockout.res.status, 401);

  // Fresh login succeeds once and replay of same challenge/code fails
  const okLogin = await loginWithOtp('otp_guard', 'Password!1234');
  assert.equal(okLogin.res.status, 200);
  const replay = await apiFetch('/api/auth/otp/verify', {
    method: 'POST',
    body: { challengeId: okLogin.challengeId, code: okLogin.code },
  });
  assert.equal(replay.res.status, 401);
});

test('16. Google Sign-In/Sign-Up verification, unverified email blocking, and suspended user guard', async () => {
  // Invalid token rejected (401)
  const badGoogle = await apiFetch('/api/auth/google', {
    method: 'POST',
    body: { idToken: 'bogus-token-value-1234567890' },
  });
  assert.equal(badGoogle.res.status, 401);

  // Unverified Google email rejected (403)
  const unverified = await apiFetch('/api/auth/google', {
    method: 'POST',
    body: { idToken: 'unverified-google-token' },
  });
  assert.equal(unverified.res.status, 403);

  // Verified Google user registers/logs in and persists theme preference
  const gKeys = await generateIdentityKeys();
  const okGoogle = await apiFetch('/api/auth/google', {
    method: 'POST',
    body: {
      idToken: 'valid-google-token-verified',
      publicKeys: {
        ecdhPublicJwk: gKeys.ecdhPublicJwk,
        ecdsaPublicJwk: gKeys.ecdsaPublicJwk,
      },
    },
  });
  assert.equal(okGoogle.res.status, 200);
  assert.equal(okGoogle.json?.user.email, 'google.user@example.edu');
  assert.equal(okGoogle.json?.user.authProvider, 'google');
  assert.equal(okGoogle.json?.user.emailVerified, true);
  assert.ok(okGoogle.json?.token);
  const gCookie = (okGoogle.res.headers.get('set-cookie') || '').split(';')[0];
  const gCsrf = okGoogle.json!.csrfToken as string;

  const setDark = await apiFetch('/api/settings/theme', {
    method: 'PUT',
    headers: { Cookie: gCookie, 'X-CSRF-Token': gCsrf },
    body: { theme: 'dark' },
  });
  assert.equal(setDark.res.status, 200);

  // Suspending Google user via admin blocks future Google logins (403)
  const adminLogin = await loginWithOtp('platform_admin', 'AdminPassword!1234');
  const adminToken = adminLogin.json!.token as string;
  const suspendGoogleUser = await apiFetch(
    `/api/admin/users/${okGoogle.json!.user.id}/status`,
    {
      method: 'POST',
      token: adminToken,
      body: { status: 'suspended', reason: 'Test suspension guard' },
    }
  );
  assert.equal(suspendGoogleUser.res.status, 200);

  const blockedGoogle = await apiFetch('/api/auth/google', {
    method: 'POST',
    body: { idToken: 'valid-google-token-verified' },
  });
  assert.equal(blockedGoogle.res.status, 403);
});

test('17. WebAuthn Face ID / Passkey ECDSA P-256 enrollment, assertion verification, and counter replay rejection', async () => {
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Passkey User',
      username: 'passkey_user',
      email: 'passkey@example.edu',
      password: 'Password!1234',
    },
  });
  assert.equal(reg.res.status, 201);
  const token = reg.json!.token as string;

  // Generate real EC P-256 passkey keypair in Node
  const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
  const credId = nodeCrypto.randomBytes(24).toString('base64url');

  // 1. Register credential
  const regOpts = await apiFetch('/api/auth/webauthn/register/options', {
    method: 'POST',
    token,
  });
  assert.equal(regOpts.res.status, 200);
  const regChallenge = regOpts.json!.publicKey.challenge as string;
  const regRpId = regOpts.json!.publicKey.rp.id as string;

  const regClientData = Buffer.from(
    JSON.stringify({
      type: 'webauthn.create',
      challenge: regChallenge,
      origin: `http://${regRpId}`,
    }),
    'utf8'
  ).toString('base64url');

  const regVerify = await apiFetch('/api/auth/webauthn/register/verify', {
    method: 'POST',
    token,
    body: {
      challengeId: regOpts.json!.challengeId,
      credentialId: credId,
      clientDataJSON: regClientData,
      publicKeySpkiBase64: Buffer.from(spkiDer).toString('base64'),
      deviceLabel: 'Test Face ID Passkey',
    },
  });
  assert.equal(regVerify.res.status, 201);

  // 2. Authenticate with real signed assertion (signCount = 1)
  const buildSignedAssertion = (challenge: string, rpId: string, counter: number) => {
    const clientBuf = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge,
        origin: `http://${rpId}`,
      }),
      'utf8'
    );
    const rpHash = nodeCrypto.createHash('sha256').update(rpId).digest();
    const flagsAndCount = Buffer.alloc(5);
    flagsAndCount[0] = 0x05; // UP | UV
    flagsAndCount.writeUInt32BE(counter, 1);
    const authData = Buffer.concat([rpHash, flagsAndCount]);
    const clientHash = nodeCrypto.createHash('sha256').update(clientBuf).digest();
    const sig = nodeCrypto.sign('sha256', Buffer.concat([authData, clientHash]), {
      key: privateKey,
      dsaEncoding: 'der',
    });
    return {
      clientDataJSON: clientBuf.toString('base64url'),
      authenticatorData: authData.toString('base64url'),
      signature: sig.toString('base64url'),
    };
  };

  const authOpts = await apiFetch('/api/auth/webauthn/auth/options', {
    method: 'POST',
    body: { identifier: 'passkey_user' },
  });
  assert.equal(authOpts.res.status, 200);
  const assertion1 = buildSignedAssertion(
    authOpts.json!.publicKey.challenge,
    authOpts.json!.publicKey.rpId,
    1
  );
  const authVerify = await apiFetch('/api/auth/webauthn/auth/verify', {
    method: 'POST',
    body: {
      challengeId: authOpts.json!.challengeId,
      credentialId: credId,
      ...assertion1,
    },
  });
  assert.equal(authVerify.res.status, 200);
  assert.ok(authVerify.json?.token);

  // 3. Replaying or submitting stale counter (<= 1) must be rejected (401)
  const authOpts2 = await apiFetch('/api/auth/webauthn/auth/options', {
    method: 'POST',
    body: { identifier: 'passkey_user' },
  });
  const staleAssertion = buildSignedAssertion(
    authOpts2.json!.publicKey.challenge,
    authOpts2.json!.publicKey.rpId,
    1
  );
  const staleVerify = await apiFetch('/api/auth/webauthn/auth/verify', {
    method: 'POST',
    body: {
      challengeId: authOpts2.json!.challengeId,
      credentialId: credId,
      ...staleAssertion,
    },
  });
  assert.equal(staleVerify.res.status, 401);
});

test('18. Message reactions, Idempotency-Key deduplication, experience feedback ratings, and paginated contacts/groups', async () => {
  const k1 = await generateIdentityKeys();
  const k2 = await generateIdentityKeys();

  const u1 = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'React User 1',
      username: 'react_u1',
      email: 'react1@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: k1.ecdhPublicJwk, ecdsaPublicJwk: k1.ecdsaPublicJwk },
    },
  });
  const u2 = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'React User 2',
      username: 'react_u2',
      email: 'react2@example.edu',
      password: 'Password!1234',
      publicKeys: { ecdhPublicJwk: k2.ecdhPublicJwk, ecdsaPublicJwk: k2.ecdsaPublicJwk },
    },
  });
  const u1Token = u1.json!.token as string;
  const u1Id = u1.json!.user.id as string;
  const u2Id = u2.json!.user.id as string;

  await apiFetch('/api/contacts', {
    method: 'POST',
    token: u1Token,
    body: { query: 'react_u2' },
  });

  // Idempotent DM send
  const aes = await deriveSharedAesKey(k1.ecdhPrivateKey, k2.ecdhPublicJwk);
  const env = await encryptAndSignMessage('Idempotent test msg', aes, k1.ecdsaPrivateKey);
  const send1 = await apiFetch(`/api/conversations/${u2Id}/messages`, {
    method: 'POST',
    token: u1Token,
    headers: { 'Idempotency-Key': 'idem-dm-key-001' },
    body: env,
  });
  const send2 = await apiFetch(`/api/conversations/${u2Id}/messages`, {
    method: 'POST',
    token: u1Token,
    headers: { 'Idempotency-Key': 'idem-dm-key-001' },
    body: env,
  });
  assert.equal(send1.res.status, 201);
  assert.equal(send2.res.status, 201);
  assert.equal(send1.json!.message.id, send2.json!.message.id);
  const msgId = send1.json!.message.id as string;

  // Toggle reaction on/off
  const reactAdd = await apiFetch(`/api/conversations/${u2Id}/messages/${msgId}/reactions`, {
    method: 'POST',
    token: u1Token,
    body: { emoji: '👍' },
  });
  assert.equal(reactAdd.res.status, 200);
  assert.deepEqual(reactAdd.json!.reactions['👍'], [u1Id]);

  const reactRemove = await apiFetch(`/api/conversations/${u2Id}/messages/${msgId}/reactions`, {
    method: 'POST',
    token: u1Token,
    body: { emoji: '👍' },
  });
  assert.equal(reactRemove.res.status, 200);
  assert.equal(reactRemove.json!.reactions['👍'], undefined);

  // Paginated contacts & groups
  const contactsPage = await apiFetch('/api/contacts?page=1&limit=5', { token: u1Token });
  assert.equal(contactsPage.res.status, 200);
  assert.equal(typeof contactsPage.json!.total, 'number');
  assert.equal(contactsPage.json!.page, 1);

  const groupsPage = await apiFetch('/api/groups?page=1&limit=5', { token: u1Token });
  assert.equal(groupsPage.res.status, 200);
  assert.equal(typeof groupsPage.json!.total, 'number');

  // Experience feedback idempotency & admin metrics aggregation
  const fb1 = await apiFetch('/api/feedback', {
    method: 'POST',
    token: u1Token,
    headers: { 'Idempotency-Key': 'idem-fb-001' },
    body: { rating: 5, category: 'messaging', comment: 'Clean and responsive UI' },
  });
  const fb2 = await apiFetch('/api/feedback', {
    method: 'POST',
    token: u1Token,
    headers: { 'Idempotency-Key': 'idem-fb-001' },
    body: { rating: 5, category: 'messaging', comment: 'Clean and responsive UI' },
  });
  assert.equal(fb1.res.status, 201);
  assert.equal(fb1.json!.feedback.id, fb2.json!.feedback.id);

  const fbSummary = await apiFetch('/api/feedback/summary', { token: u1Token });
  assert.equal(fbSummary.res.status, 200);
  assert.ok(fbSummary.json!.totalCount >= 1);
  assert.ok(fbSummary.json!.averageRating >= 1);
});

test('19. Health/Readiness probes and Admin Backup Snapshot creation + verified restore', async () => {
  const health = await apiFetch('/api/health');
  assert.equal(health.res.status, 200);
  assert.equal(health.json?.ok, true);

  const ready = await apiFetch('/api/ready');
  assert.equal(ready.res.status, 200);
  assert.equal(ready.json?.ready, true);
  assert.equal(ready.json?.checks.storage, 'ok');

  const adminLogin = await loginWithOtp('platform_admin', 'AdminPassword!1234');
  const adminToken = adminLogin.json!.token as string;

  // Create snapshot before adding a transient feedback entry
  const snapRes = await apiFetch('/api/admin/backups', {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(snapRes.res.status, 201);
  const snapshotId = snapRes.json!.snapshot.id as string;
  assert.ok(snapshotId);

  const beforeDash = await apiFetch('/api/admin/dashboard', { token: adminToken });
  const beforeFeedbackCount = beforeDash.json!.feedbackCount as number;

  // Mutate state after snapshot
  await apiFetch('/api/feedback', {
    method: 'POST',
    token: adminToken,
    body: { rating: 1, category: 'general', comment: 'Transient entry to be rolled back' },
  });
  const mutatedDash = await apiFetch('/api/admin/dashboard', { token: adminToken });
  assert.equal(mutatedDash.json!.feedbackCount, beforeFeedbackCount + 1);

  // Restore snapshot and confirm state rolled back cleanly
  const restoreRes = await apiFetch(`/api/admin/backups/${encodeURIComponent(snapshotId)}/restore`, {
    method: 'POST',
    token: adminToken,
  });
  assert.equal(restoreRes.res.status, 200);
  assert.equal(restoreRes.json?.ok, true);

  const afterDash = await apiFetch('/api/admin/dashboard', { token: adminToken });
  assert.equal(afterDash.json!.feedbackCount, beforeFeedbackCount);

  const listBackups = await apiFetch('/api/admin/backups', { token: adminToken });
  assert.equal(listBackups.res.status, 200);
  assert.ok(Array.isArray(listBackups.json?.backups) && listBackups.json!.backups.length >= 2);
});




