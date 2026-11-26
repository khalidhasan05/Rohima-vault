import { Timestamp } from 'firebase/firestore';

export type AuthMethod = 'OWNER_PIN' | 'OWNER_FINGERPRINT';
export type OperatorRole = 'OWNER' | 'OPERATOR_SEAT_2' | 'OPERATOR_SEAT_3';
export type CustomerStatus = 'ACTIVE' | 'OVERDUE' | 'SETTLED' | 'WATCHLIST';
export type TransactionType = 'CREDIT_SALE' | 'PAYMENT_RECEIVED';
export type FuelType = 'DIESEL' | 'OCTANE' | 'PETROL' | 'LUBRICANT' | 'CASH' | 'PAYMENT';
export type TransactionStatus = 'PENDING' | 'SETTLED' | 'OVERDUE' | 'DISPUTED';
export type AuditActionType =
  | 'CREATE_CUSTOMER'
  | 'ISSUE_CREDIT'
  | 'RECORD_PAYMENT'
  | 'UPDATE_STATUS'
  | 'UPDATE_DUE_DATE'
  | 'UPDATE_VAULT_ACCESS'
  | 'SEED_PORTFOLIO'
  | 'DELETE_TRANSACTION'
  | 'DELETE_CUSTOMER';

export interface PermanentOperator {
  seatId: 'SEAT_1' | 'SEAT_2' | 'SEAT_3';
  role: OperatorRole;
  defaultLabel: string;
  username: string;
  password: string;
}

export interface GoogleDriveLedgerWorkspace {
  accountEmail: string;
  folderId: string;
  folderName: string;
  folderUrl: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  createdAtIso: string;
  lastSyncedAtIso: string;
}

export interface VaultConfig {
  stationName: string;
  ownerUid: string;
  ownerEmail: string;
  seat2Email: string;
  seat3Email: string;
  seat2Name: string;
  seat3Name: string;
  authorizedEmails: string[];
  ownerPinHash: string;
  biometricCredentialId: string;
  biometricLabel: string;
  op1Username?: string;
  op1Password?: string;
  op2Username?: string;
  op2Password?: string;
  op3Username?: string;
  op3Password?: string;
  driveAccountEmail?: string;
  driveFolderId?: string;
  driveFolderName?: string;
  driveSpreadsheetId?: string;
  driveSpreadsheetTitle?: string;
  driveLastSyncedIso?: string;
  updatedByEmail: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Customer {
  id: string;
  name: string;
  companyOrFleet: string;
  phone: string;
  vehicleNumbers: string;
  creditLimit: number;
  totalCreditIssued: number;
  totalPaid: number;
  outstandingBalance: number;
  nextDueDate: string;
  status: CustomerStatus;
  authorizedEmails: string[];
  createdByUid: string;
  createdByEmail: string;
  updatedByEmail: string;
  updatedByName: string;
  lastAuthMethod: AuthMethod;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CreditTransaction {
  id: string;
  customerId: string;
  customerName: string;
  type: TransactionType;
  fuelType: FuelType;
  liters: number;
  ratePerLiter: number;
  amount: number;
  vehicleNumber: string;
  voucherNo: string;
  dueDate: string;
  status: TransactionStatus;
  notes: string;
  authorizedEmails: string[];
  createdByUid: string;
  createdByEmail: string;
  createdByName: string;
  updatedByUid: string;
  updatedByEmail: string;
  updatedByName: string;
  authMethod: AuthMethod;
  statusHistorySummary: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLog {
  id: string;
  actionType: AuditActionType;
  customerId: string;
  customerName: string;
  transactionId: string;
  description: string;
  amountDelta: number;
  newCustomerBalance: number;
  authorizedEmails: string[];
  performedByUid: string;
  performedByEmail: string;
  performedByName: string;
  performedByRole: OperatorRole;
  authMethod: AuthMethod;
  createdAt: Timestamp;
}

export interface PendingAuthRequest {
  title: string;
  summary: string;
  customerName?: string;
  amountImpact?: number;
  execute: (authMethod: AuthMethod) => Promise<void>;
}
