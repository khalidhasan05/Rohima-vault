/**
 * Phase 0 Security Specification Test Suite ("Dirty Dozen" Payloads)
 * Verifies that all 12 adversarial payloads against PetroVault Credit Ledger
 * return PERMISSION_DENIED under firestore.rules.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email: string;
    email_verified: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unverified Email Spoof Attack on Vault Config',
    collection: '/vault_config/main',
    operation: 'get',
    auth: { uid: 'spoof_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: '4th Person / Unauthorized Outsider Read on Customers',
    collection: '/customers/cust_01',
    operation: 'get',
    auth: { uid: 'outsider_uid', email: 'intruder@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Customer Create',
    collection: '/customers/cust_shadow',
    operation: 'create',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      name: 'Rahman Transport',
      isVerifiedAdmin: true, // Ghost field rejected by hasOnly()
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Transaction Create',
    collection: '/transactions/tx_spoof',
    operation: 'create',
    auth: { uid: 'seat2_uid', email: 'operator2@station.com', email_verified: true },
    payload: {
      createdByUid: 'owner_uid', // Must match request.auth.uid
      createdByEmail: 'khalidhasanpranta05@gmail.com',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned Transaction Create (Non-existent Customer)',
    collection: '/transactions/tx_orphan',
    operation: 'create',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      customerId: 'non_existent_customer_999',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client Timestamp Forgery on Transaction Create',
    collection: '/transactions/tx_backdated',
    operation: 'create',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      createdAt: '2020-01-01T00:00:00Z', // Must equal request.time
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable Field Tampering on Transaction Update',
    collection: '/transactions/tx_01',
    operation: 'update',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      amount: 500, // Amount is immutable after creation
      createdByUid: 'different_uid',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning on Transaction Status Update',
    collection: '/transactions/tx_01',
    operation: 'update',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      status: 'FORGED_BYPASS_STATE', // Rejected by enum check in isValidTransaction
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Denial-of-Wallet Oversized String Injection',
    collection: '/customers/cust_dos',
    operation: 'create',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      name: 'X'.repeat(500), // Exceeds 120 char limit
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unbounded Array Injection (> 3 Seats)',
    collection: '/customers/cust_array',
    operation: 'create',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    payload: {
      authorizedEmails: ['a@b.com', 'c@d.com', 'e@f.com', 'g@h.com'], // Exceeds max size 3
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable Audit Log Tampering / Deletion',
    collection: '/audit_logs/log_01',
    operation: 'delete',
    auth: { uid: 'owner_uid', email: 'khalidhasanpranta05@gmail.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthorized Vault Owner Takeover',
    collection: '/vault_config/main',
    operation: 'update',
    auth: { uid: 'seat2_uid', email: 'operator2@station.com', email_verified: true },
    payload: {
      ownerUid: 'seat2_uid',
      ownerEmail: 'operator2@station.com',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
