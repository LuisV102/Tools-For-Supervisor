# Cloud Sync Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified Firestore path denies all reads and writes.
2. **Verified Identity Required**: Every authenticated read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Owner & Admin Integrity**: Only the bootstrapped admin (`bmtam0102@gmail.com` with verified email) or a trusted `/admins/{uid}` marker can manage `/admins/{uid}` or promote workspace roles. Users can never self-assign admin or member roles.
4. **Master Gate on Subcollections**: Access to `/workspaces/{workspaceId}/chunks/{chunkId}` requires either `isAdmin()` or an active `/workspaces/{workspaceId}/members/{request.auth.uid}` entry paired with an existing parent `/workspaces/{workspaceId}` document.
5. **PII Isolation**: User email and display name live strictly in `/users/{userId}/profile/info` and are readable/writable only by `userId == request.auth.uid` or `isAdmin()`.
6. **Zero Plaintext Secrets in Cloud**: Passwords, password salts/hashes, bearer session tokens, and master encryption keys are never uploaded to Firestore. Only client-side `AES-256-GCM` ciphertext envelopes are stored in `chunks`.
7. **Volumetric & Timestamp Guards**: All document IDs match `^[a-zA-Z0-9_-]{1,128}$`, `ciphertextB64` is bounded to `<= 900000` bytes, `sha256` matches lowercase 64-hex, and `createdAt`/`updatedAt` strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Spoof**: `email: "bmtam0102@gmail.com"`, `email_verified: false` attempting `GET /workspaces/default` -> **DENY**.
2. **Self-Admin Promotion**: Signed-in non-admin writing `/admins/{ownUid}` -> **DENY**.
3. **Self-Member Escalation**: Non-member creating `/workspaces/default/members/{ownUid}` with `memberRole: "owner"` -> **DENY**.
4. **Orphan Chunk Write**: Writing `/workspaces/nonexistent/chunks/roles` when parent workspace does not exist -> **DENY**.
5. **Shadow Ghost Field**: Updating `/workspaces/default/chunks/roles` with extra key `isVerified: true` -> **DENY**.
6. **ID Poisoning**: Creating chunk with document ID containing spaces or 200 characters -> **DENY**.
7. **Value Poisoning**: Setting `ciphertextB64` to a boolean or string exceeding `900000` chars -> **DENY**.
8. **Bad SHA-256 Digest**: Writing `sha256: "not-a-hash"` instead of 64 lowercase hex chars -> **DENY**.
9. **Spoofed Identity**: Setting `updatedByUid` to another user's UID -> **DENY**.
10. **Immutable Field Tampering**: Updating chunk's `ownerId` or `createdAt` -> **DENY**.
11. **Backdated Timestamp**: Creating chunk with client timestamp instead of `request.time` -> **DENY**.
12. **Cross-User PII Snooping**: Non-admin user reading `/users/otherUid/profile/info` or listing `/users` -> **DENY**.
