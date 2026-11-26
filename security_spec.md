# PetroVault Credit Ledger — Security Specification (Phase 0 TDD)

## 1. Data Invariants & Access Model

1. **Three-Seat Vault Exclusivity**:
   - The application is strictly restricted to at most **three authorized operators** defined in `/vault_config/main` (`ownerEmail`, `seat2Email`, `seat3Email`) and mirrored in the bounded `authorizedEmails` array (`size() >= 1 && size() <= 3`) on every document.
   - The bootstrapped Station Owner is `khalidhasanpranta05@gmail.com` (`isBootstrappedOwner()`).
   - Every operation requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Relational Integrity**:
   - A `CreditTransaction` in `/transactions/{transactionId}` cannot be created unless its referenced `/customers/$(incoming().customerId)` document exists (`exists(...)`).
   - `customerId`, `createdByUid`, `createdByEmail`, and `createdAt` on `/transactions/{transactionId}` and `/customers/{customerId}` are strictly immutable after creation.
3. **Temporal Integrity**:
   - All `createdAt` fields must equal `request.time` on `create` and remain unchanged on `update`.
   - All `updatedAt` fields must equal `request.time` on `create` and `update`.
4. **Immutable Audit Trail**:
   - Documents in `/audit_logs/{logId}` can only be created (`allow create`) by one of the 3 authorized operators with `createdAt == request.time` and `performedByUid == request.auth.uid`. They can NEVER be updated or deleted (`allow update, delete: if false;`).
5. **Query Enforcer (Pillar 8)**:
   - Every `allow list` rule enforces `request.auth.token.email in resource.data.authorizedEmails || isBootstrappedOwner()` with zero `get()` or `exists()` calls inside `list`.

---

## 2. The "Dirty Dozen" Payloads

1. **Payload 1 (Unverified Email Spoof)**: Authenticated user with `email: "khalidhasanpranta05@gmail.com"` but `email_verified: false` attempting to read `/vault_config/main`. -> `PERMISSION_DENIED`
2. **Payload 2 (4th Person / Unauthorized Outsider Read)**: Authenticated & verified user `outsider@example.com` not in `authorizedEmails` attempting `get` or `list` on `/customers`. -> `PERMISSION_DENIED`
3. **Payload 3 (Shadow Field Injection on Customer Create)**: Authorized operator sending `isSuperAdmin: true` alongside required fields on `/customers/cust_1`. -> `PERMISSION_DENIED` (`hasOnly` check fails)
4. **Payload 4 (Identity Spoofing on Transaction Create)**: Operator A (`uid: "op_1"`) creating a transaction with `createdByUid: "owner_uid"`. -> `PERMISSION_DENIED` (`createdByUid == request.auth.uid` check fails)
5. **Payload 5 (Orphaned Transaction Create)**: Creating a transaction referencing `customerId: "non_existent_customer"`. -> `PERMISSION_DENIED` (`exists(/databases/$(database)/documents/customers/$(incoming().customerId))` fails)
6. **Payload 6 (Timestamp Forgery)**: Creating a customer or transaction with a backdated client timestamp `createdAt: Timestamp.fromMillis(1600000000000)` instead of `request.time`. -> `PERMISSION_DENIED`
7. **Payload 7 (Immutable Field Tampering on Transaction Update)**: Updating `createdByUid`, `createdAt`, or `customerId` on an existing transaction. -> `PERMISSION_DENIED`
8. **Payload 8 (Value Poisoning on Status Update)**: Updating `status` on `/transactions/tx_1` to `"HACKED_STATUS"` or a 10KB string. -> `PERMISSION_DENIED` (`isValidTransaction` enum check fails)
9. **Payload 9 (Denial-of-Wallet Oversized ID / String)**: Creating `/customers/{150_char_id}` or `name` with 500 characters. -> `PERMISSION_DENIED` (`isValidId` and `.size() <= 120` fail)
10. **Payload 10 (Unbounded Array Injection)**: Creating a customer with `authorizedEmails` containing 5 emails (`size() > 3`). -> `PERMISSION_DENIED`
11. **Payload 11 (Audit Log Tampering / Deletion)**: Attempting to `update` or `delete` an existing accountability record in `/audit_logs/log_1`. -> `PERMISSION_DENIED`
12. **Payload 12 (Unauthorized Vault Seat Escalation)**: Non-owner operator attempting to overwrite `ownerUid` or `ownerEmail` in `/vault_config/main`. -> `PERMISSION_DENIED`
