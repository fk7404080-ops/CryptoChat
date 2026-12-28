# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unsolicited Message Access (IDOR) | `server.ts` | 1321 | `POST /api/conversations/:peerId/messages` and `/read` checked user authentication but did not verify that `peerId` belonged to the sender's contact list. | High | Fixed | Added explicit contact-link ownership verification (`403`) matching `GET /api/conversations/:peerId/messages`. |
| Plaintext Message Exposure | `server.ts` | 1331 | Sending a message to an interactive study peer transmitted a plaintext `encryptedEchoPrompt` field to the server alongside the ciphertext. | High | Fixed | Removed `encryptedEchoPrompt` from client requests and server handlers so only ciphertext envelopes leave the browser. |
| Weak Key Derivation & Unchecked Signatures | `src/lib/crypto.ts` | 143 | Shared ECDH secrets were hashed directly with SHA-256 without HKDF, IVs were excluded from ECDSA signatures and GCM AAD, and invalid signatures still returned decrypted plaintext. | High | Fixed | Upgraded to HKDF-SHA-256 key derivation, bound the IV via AES-GCM `additionalData` and `iv \|\| ciphertext` signing, and halted decryption whenever signature verification fails. |
| Unencrypted Server Peer Keys | `server.ts` | 1042 | Interactive study peer private JWKs were written in plaintext inside `.cryptochat-data/store.json`. | High | Fixed | Sealed stored peer private keys with AES-256-GCM (`CRYPTOCHAT_KEY_SECRET` or ephemeral boot fallback) and enforced `0o600` file permissions. |
| Public Key & Envelope Spoofing | `server.ts` | 184 | Registration, key rotation, and message endpoints did not reject JWK objects containing private `'d'` fields or validate IV/ciphertext bounds and sender fingerprints. | Medium | Fixed | Added `validatePublicEcJwk`, enforced IV/ciphertext/signature byte bounds, recomputed fingerprints server-side, and sanitized attachment filenames. |
| Unprotected Cryptography Lab Routes | `server.ts` | 503 | Classical cipher documentation and lab endpoints lacked server-side role enforcement, exposing internal tools to regular users and public visitors. | Medium | Fixed | Added `role: 'user' \| 'academic_reviewer'` with least-privilege registration, `requireAcademicRole` backend middleware (`403`), and `AcademicGate` routing. |
| Brute-Force & Account Enumeration | `server.ts` | 445 | Auth endpoints lacked IP rate limiting, account lockout, constant-time dummy hashing on unknown users, and neutral registration conflict messages. | Medium | Fixed | Added sliding-window IP rate limiting, 5-attempt login lockout (`429 Retry-After`), dummy `scryptSync` timing equalization, and unified `409` messages. |
| Missing HTTP Security Headers & CSRF Origin Guard | `server.ts` | 519 | API responses lacked hardening headers and cross-origin state-changing requests were not rejected based on `Origin`. | Medium | Fixed | Added `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`, and `Origin` vs `Host` enforcement (`403`) on mutating API routes. |
| Normal UI Technical Clutter | `src/pages/*` | 1 | Normal user views exposed cipher algorithms, key fingerprints, safety numbers, and ciphertext inspectors. | Low | Fixed | Simplified Landing, Login, Register, Dashboard, Chat, Profile, Settings, and Status views to plain user-facing messaging features. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Storage | `server.ts` | Per-user 16-byte random salts hashed with `scryptSync` (64 bytes) and verified with `crypto.timingSafeEqual`. |
| Session Tokens | `server.ts` | Generates 32-byte random tokens, stores only SHA-256 token hashes on disk, enforces expiration, and immediately revokes sessions on logout. |
| Role-Based Access Control | `server.ts` | Self-registration always assigns `'user'`; elevated `academic_reviewer` privileges require passcode verification via `POST /api/lab/claim-role`. |
| End-to-End Message Confidentiality | `src/lib/crypto.ts` | Uses NIST P-256 ECDH + HKDF-SHA-256 + AES-256-GCM (12-byte IV, 128-bit tag, IV-bound AAD) + ECDSA P-256 signatures verified before displaying plaintext. |
| Dependency Security | `package.json` | Verified with `bun audit` across 258 packages with zero known vulnerabilities found. |

## PoC Verification

### 1. Cross-User Unsolicited Message Delivery (IDOR)
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Object-Level Authorization |
| Impact | High |
| Affected File | `server.ts:1321` |
| Test Scenario | Authenticated User Alpha sends `POST /api/conversations/<gammaId>/messages` to User Gamma without an established contact link. |

#### How It Was Fixed
Added a contact-link lookup (`store.contacts.some(...)`) before accepting encrypted envelopes or marking conversation threads as read.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `POST /api/conversations/:peerId/messages` after `requireAuth` identifies User Alpha. | Authenticated user context set |
| 2 | Handler queries `store.contacts` at `server.ts:1321` for `ownerUserId === user.id && peerUserId === peerId`. | No matching link found |
| 3 | Request terminates immediately at `server.ts:1325` with HTTP `403`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Users cannot read, update, or inject messages into conversations with accounts outside their verified contact list.

---

### 2. Forged Signature & Tampered Ciphertext Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cryptographic Signature Bypass |
| Impact | High |
| Affected File | `src/lib/crypto.ts:218` |
| Test Scenario | Valid AES-256-GCM ciphertext paired with a modified ECDSA signature (`sigBytes[0] ^= 0xff`) passed to `decryptAndVerifyMessage`. |

#### How It Was Fixed
Moved ECDSA signature verification over `iv || ciphertext` ahead of AES-GCM decryption and enforced an immediate abort with empty plaintext when verification fails.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `decryptAndVerifyMessage` validates 12-byte IV, ciphertext size (`>= 16`), and sender public JWK (`isValidPublicEcJwk`). | Envelope structure checked |
| 2 | `crypto.subtle.verify` runs ECDSA P-256 / SHA-256 over `iv \|\| ciphertext` at `src/lib/crypto.ts:242`. | Returns `false` |
| 3 | Guard at `src/lib/crypto.ts:252` returns `{ plaintext: '', signatureValid: false }` prior to `crypto.subtle.decrypt`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated or tampered messages are never decrypted or surfaced as readable text to recipients.

---

### 3. Unauthorized Academic Cryptography Lab Access
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role-Based Access Control |
| Impact | Medium |
| Affected File | `server.ts:503` |
| Test Scenario | Standard user registers with injected `"role": "academic_reviewer"` and requests `GET /api/lab/documentation`. |

#### How It Was Fixed
Ignored client-supplied role fields during registration (hardcoding `'user'`) and gated `/api/lab/documentation` behind `requireAcademicRole` middleware.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/register` at `server.ts:619` ignores request body role and assigns `role: 'user'`. | Least-privilege role assigned |
| 2 | Subsequent `GET /api/lab/documentation` passes `requireAuth` and reaches `requireAcademicRole` (`server.ts:503`). | Role check fails (`'user' !== 'academic_reviewer'`) |
| 3 | Middleware returns HTTP `403` without revealing lab documentation. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Classical cipher tools and internal cryptography documentation remain strictly inaccessible to normal user accounts.

---

### 4. Private JWK Injection & Filename Path Traversal
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Key Input & Path Traversal Metadata |
| Impact | Medium |
| Affected File | `server.ts:184`, `server.ts:218` |
| Test Scenario | Client submits an EC JWK containing private field `"d"` to `PUT /api/keys`, and `attachmentMeta.name: "../../etc/passwd"` to `POST /messages`. |

#### How It Was Fixed
Added `validatePublicEcJwk` to reject any JWK containing `'d'` and `sanitizeAttachmentMeta` using `path.basename` plus character allowlisting.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `validatePublicEcJwk` checks `'d' in candidate` at `server.ts:187` and rejects with HTTP `400`. | Private key rejected |
| 2 | `sanitizeAttachmentMeta` extracts `path.basename("../../etc/passwd")` at `server.ts:224`. | Normalized safely to `"passwd"` |
| 3 | No private key parameters or path traversal segments enter persistent storage. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Key endpoints strictly accept public P-256 coordinates and attachment filenames cannot traverse directories.
