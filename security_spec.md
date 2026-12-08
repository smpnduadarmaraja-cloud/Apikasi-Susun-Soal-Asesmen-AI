# Security Specification — SMP Negeri 2 Darmaraja AI Assessment App

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths deny read and write (`allow read, write: if false`).
2. **Verified Identity**: All mutations require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Self-Assigned Admin**: Users creating their own `/users/{userId}` document may only set `role == 'guru'`, unless their verified email matches the bootstrapped Wakasek Kurikulum admin (`smpnduadarmaraja@gmail.com`).
4. **PII Isolation**: `/users/{userId}` contains `email` and `nip`; `get` is restricted strictly to the document owner or `isAdmin()`; `list` is restricted strictly to `isAdmin()`.
5. **Master Gate Relational Integrity**: Every operation on `/assessments/{assessmentId}/questions/{questionId}` verifies parent `/assessments/{assessmentId}` exists and checks parent `ownerId == request.auth.uid || isAdmin()`.
6. **Immutability & Strict Server Timestamps**: `ownerId`, `assessmentId`, `uid`, and `createdAt` cannot change on update; `createdAt == request.time` on create and `updatedAt == request.time` on update.
7. **Terminal State Lock**: When an assessment enters `status == 'locked'`, non-admin owners cannot mutate it or its child questions.
8. **Strict Key Allowlists & Size Bounds**: Every string has an explicit `.size()` cap, every array has a `.size()` cap (plus first-element type check where applicable), every create enforces `hasAll` + `hasOnly`, and every update enforces `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
9. **Secure List Queries**: No blanket `allow list: if isSignedIn()`. Every `list` rule evaluates `resource.data.ownerId == request.auth.uid` (or `sharedWithSchool == true` for shared source materials, or `isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Privilege Escalation on Create**: Guru registers `/users/guru1` with `role: "wakasek_kurikulum"` -> DENIED.
2. **Role Tampering on Update**: Guru updates `/users/guru1` adding `role: "wakasek_kurikulum"` -> DENIED.
3. **Unverified Admin Email Spoof**: Request has `email: "smpnduadarmaraja@gmail.com"` with `email_verified: false` -> DENIED.
4. **PII Cross-User Read**: Guru A requests `get(/users/guruB)` or `list(/users)` -> DENIED.
5. **Shadow Ghost Field Injection**: Guru creates/updates `/assessments/a1` with extra `isVerified: true` -> DENIED.
6. **ID Poisoning**: Document path contains 300-char string or spaces/slashes -> DENIED (`isValidId`).
7. **Client Timestamp Spoofing**: Create payload passes `createdAt: "2020-01-01"` instead of `request.time` -> DENIED.
8. **Ownership Hijack on Create**: Guru A creates `/sourceMaterials/s1` with `ownerId: "guruB"` -> DENIED.
9. **Ownership Transfer on Update**: Guru A updates `/assessments/a1` changing `ownerId` to `"guruB"` -> DENIED.
10. **Orphaned Question Subcollection Write**: Create `/assessments/nonexistent/questions/q1` -> DENIED (Master Gate `exists`/`get`).
11. **Oversized Array / String Exhaustion**: `sourceIds` has 50 items (max 20) or `questionText` has 50,000 chars (max 8,000) -> DENIED.
12. **Terminal State Mutation**: Guru edits `/assessments/a1` or its child question after `status == 'locked'` -> DENIED.
