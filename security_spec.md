# Estate Dues Management Security Specification

## 1. Data Invariants
1. **Admin-Only Access**: All estate records (`residents`, `payments`, `auditLogs`, `settings`, `admins`, `adminInvites`, `meta`) contain sensitive PII or financial ledger data and may ONLY be read or written by verified authorized administrators (`request.auth.token.email_verified == true` and either bootstrapped owner `ebusco29@gmail.com`, present in `/admins/{uid}`, or invited in `/adminInvites/{email}`).
2. **Referential Integrity on Payments**: Every payment document must reference an existing resident document in `/residents/{residentId}` on creation.
3. **Immutable Ownership & Timestamps**: `createdAt`, `createdByUid`, `recordedByUid`, and `recordedByEmail` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Append-Only Audit Trail**: Documents in `/auditLogs` cannot be updated or deleted by any user, preserving an immutable history of payment creations, edits, and deletions.
5. **Strict Key & Size Bounds**: Every write enforces `hasAll` and `hasOnly` (on create) or `affectedKeys().hasOnly(...)` (on update), strict types, enum allowlists, regex checks on IDs and dates, and max string lengths.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Resident Read**: `get /residents/res_1` with `auth = null`.
2. **Unverified Email Admin Spoof**: `create /residents/res_1` with `auth = { uid: 'u1', token: { email: 'ebusco29@gmail.com', email_verified: false } }`.
3. **Non-Admin Authenticated User Read**: `list /payments` with verified email `outsider@example.com` not in `/admins` or `/adminInvites`.
4. **Shadow Field Injection on Resident**: `create /residents/res_1` as admin with extra field `isVip: true`.
5. **Orphan Payment Creation**: `create /payments/pay_1` as admin referencing nonexistent `residentId: 'missing_res'`.
6. **Negative Payment Amount**: `create /payments/pay_1` as admin with `amount: -5000`.
7. **Invalid Payment Category**: `create /payments/pay_1` as admin with `category: 'Parking Fine'`.
8. **Spoofed Timestamp**: `create /payments/pay_1` as admin with `createdAt` set to a past client timestamp instead of `request.time`.
9. **Identity Spoofing on Payment**: `create /payments/pay_1` as admin with `recordedByUid: 'another_uid'`.
10. **Audit Log Tampering**: `update /auditLogs/log_1` or `delete /auditLogs/log_1` as admin.
11. **Oversized Document ID Poisoning**: `create /residents/<200-char-id>` as admin.
12. **Immutable Field Mutation**: `update /payments/pay_1` attempting to alter `createdAt` or `residentId` or `receiptNumber`.
