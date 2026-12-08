# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Verified Identity Required**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Ownership & Role Isolation**: All operational collections (`advertiser_accounts`, `email_connections`, `advertisements`, `advertisement_templates`, `advertisement_locations`, `automation_tasks`, `automation_logs`, `integration_credentials`, `approval_requests`, `audit_logs`, `notifications`) enforce `ownerId == request.auth.uid` on create and read/list, or bootstrapped verified admin (`clintonweisei02@gmail.com`).
3. **No Privilege Escalation**: Users creating `/users/{uid}` cannot assign themselves `admin` or `super_admin` roles unless they are the bootstrapped admin.
4. **No Plaintext Credentials**: `advertiser_accounts` and `integration_credentials` schemas strictly reject any `password`, `refreshToken`, `cookie`, or `rawSecret` shadow fields via `keys().hasOnly(...)`.
5. **Immutable Audit & Temporal Integrity**: `createdAt` must equal `request.time` on creation and cannot be mutated on update. `ownerId` cannot be reassigned on update. `audit_logs` and `automation_logs` are append-only (no client update/delete).
6. **Path ID Hardening**: Single-document operations validate `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
7. **Terminal State Protection**: Rejected/Published advertisements and Approved/Rejected approval requests cannot be arbitrarily overwritten by non-admins.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Creating `/advertiser_accounts/acc1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Creating `/advertiser_accounts/acc1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Owner Spoofing**: Creating `/advertiser_accounts/acc1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"` -> `PERMISSION_DENIED`.
4. **Privilege Escalation on Signup**: Creating `/users/attacker_uid` with `role: "super_admin"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection (Plaintext Password)**: Creating `/advertiser_accounts/acc1` with extra key `plaintextPassword: "secret"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection (Verification Bypass)**: Updating `/advertiser_accounts/acc1` with extra key `bypassedKyc: true` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating `/advertisements/ad1` with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Owner Reassignment**: Updating `/advertisements/ad1` changing `ownerId` -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Oversized String)**: Creating `/advertisements/ad1` with `description` > 2000 chars -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Creating `/advertisements/bad$id..slash` -> `PERMISSION_DENIED`.
11. **Unbounded Array Injection**: Creating `/advertisements/ad1` with `imageUrls` array length > 5 -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Listing `/advertiser_accounts` without `where('ownerId', '==', auth.uid)` as non-admin -> `PERMISSION_DENIED`.
