# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path or operation MUST be rejected (`allow read, write: if false`).
2. **Verified Identity**: All writes and PII reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Owner & PII Isolation**: `/users/{userId}` documents contain PII (`email`) and MUST only be read/listed/created/updated by `request.auth.uid == userId` or a verified admin (`isAdmin()`).
4. **No Self-Assigned Privileges**: Users cannot inject `role`, `isAdmin`, or arbitrary ghost fields via `.keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
5. **Immutable Timestamps & Ownership**: `createdAt` must equal `request.time` on creation and must remain identical to `existing().createdAt` on update; `updatedAt` must equal `request.time`. Ownership (`uid` / `authorId`) is immutable.
6. **Path Variable Hardening**: Single-document operations validate document IDs with `isValidId(id)` (`size() <= 128`, `^[a-zA-Z0-9_\-]+$`).
7. **Feedback Integrity**: `/feedback/{feedbackId}` ratings must be integers from `1` to `5`, comments capped at 500 characters, `authorId == request.auth.uid`, and immutable once created (`allow update: if false`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Ghost Field Injection on User Profile Create**: `{ uid, displayName, email, theme: "dark", compactDensity: false, isAdmin: true, createdAt, updatedAt }` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
2. **Identity Spoofing on User Profile Create**: User A tries creating `/users/userB` with `uid: "userB"` -> `PERMISSION_DENIED` (`isOwner(userId)` + `data.uid == request.auth.uid`).
3. **Unverified Email Bypass**: Authenticated token with `email_verified: false` tries reading admin email check or writing `/users/{uid}` -> `PERMISSION_DENIED`.
4. **PII Blanket List Scrape**: Authenticated User A runs collection query on `/users` without filtering `uid == auth.uid` -> `PERMISSION_DENIED` (`allow list` requires `resource.data.uid == request.auth.uid || isAdmin()`).
5. **Cross-User PII Read**: Authenticated User A attempts `get(/users/userB)` -> `PERMISSION_DENIED`.
6. **Timestamp Backdating**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Update-Gap / Field Tampering on Profile**: User updates `/users/{uid}` and tries mutating `uid` or `createdAt` -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(['displayName', 'theme', 'compactDensity', 'updatedAt'])`).
8. **Value Poisoning on Theme**: User updates `/users/{uid}` with `theme: "neon"` or 10KB string -> `PERMISSION_DENIED` (`data.theme in ['light', 'dark']`).
9. **Resource Exhaustion / Oversized Path ID**: User writes `/feedback/aaaa...` (>128 chars) or invalid chars `../admin` -> `PERMISSION_DENIED` (`isValidId`).
10. **Out-of-Range Rating**: User submits `/feedback/{id}` with `rating: 99` or `rating: "5"` (non-int) -> `PERMISSION_DENIED`.
11. **Feedback Mutation / Tampering**: User attempts to `update` or `delete` their submitted `/feedback/{id}` -> `PERMISSION_DENIED` (`allow update: if false`, `allow delete: if isAdmin()`).
12. **Self-Elevation to Admins Registry**: Non-admin user tries writing `/admins/{uid}` -> `PERMISSION_DENIED` (`allow write: if false`).

## 3. Red Team Audit Summary
- **Shadow Update Test**: Blocked via strict `.keys().hasAll(...) && .keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.
- **Email Spoofing Test**: Admin email bootstrap checks BOTH `request.auth.token.email == 'fk7404080@gmail.com'` AND `request.auth.token.email_verified == true`.
- **PII Blanket Test**: `/users/{userId}` restricts `get` and `list` to `isOwner(userId)` or `isAdmin()`.
- **Query Trust Test**: Both `/users` and `/feedback` `allow list` rules explicitly evaluate `resource.data` against `request.auth.uid` or `isAdmin()`.
