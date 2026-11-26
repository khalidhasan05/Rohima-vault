import React, { useState, useEffect, useMemo } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  KeyRound,
  Plus,
  Banknote,
  UserPlus,
  Search,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  ArrowUpRight,
  Trash2,
  Download,
  Edit3,
} from 'lucide-react';
import {
  AuditLog,
  CreditTransaction,
  Customer,
  CustomerStatus,
  FuelType,
  OperatorRole,
  PermanentOperator,
  TransactionStatus,
  VaultConfig,
} from './types';
import {
  formatLakhShorthand,
  formatSouthAsianCurrency,
  formatTimestamp,
  hashOwnerPin,
  isDateOverdue,
  sanitizeId,
} from './utils/security';
import { buildInitialLedgerFromUploadedSheet } from './utils/importedSheetData';
import mainSheetSnapshot from './data/mainSheet.json';
import { CustomerDashboard } from './components/CustomerDashboard';
import {
  IssueCreditModal,
  NewCustomerModal,
  PendingPinDeleteRequest,
  PinDeleteModal,
  PinEditCustomerNameModal,
  ReceivePaymentModal,
} from './components/TransactionModals';
import {
  AdminOperatorPanel,
  LoginHomePortal,
} from './components/AuthAndAdminPortal';

type ActiveSection = 'LEDGER' | 'CUSTOMERS' | 'AUDIT';

const DEFAULT_PERMANENT_OPERATORS: PermanentOperator[] = [
  {
    seatId: 'SEAT_1',
    role: 'OWNER',
    defaultLabel: 'Pranta',
    username: 'Pranta',
    password: '1234',
  },
  {
    seatId: 'SEAT_2',
    role: 'OPERATOR_SEAT_2',
    defaultLabel: 'Malek',
    username: 'Malek',
    password: '1234',
  },
  {
    seatId: 'SEAT_3',
    role: 'OPERATOR_SEAT_3',
    defaultLabel: 'Milon',
    username: 'Milon',
    password: '1234',
  },
];

const LOCAL_OPERATORS_KEY = 'petrovault_permanent_operators_v1';
const LOCAL_CUSTOMERS_KEY = 'petrovault_website_customers_v3';
const LOCAL_TRANSACTIONS_KEY = 'petrovault_website_transactions_v3';
const LOCAL_AUDIT_LOGS_KEY = 'petrovault_website_audit_logs_v3';

function reviveTimestamp(val: unknown): Timestamp {
  if (val instanceof Timestamp) return val;
  if (val && typeof val === 'object') {
    const rec = val as { seconds?: number; nanoseconds?: number };
    if (typeof rec.seconds === 'number') {
      return new Timestamp(rec.seconds, rec.nanoseconds || 0);
    }
  }
  return Timestamp.now();
}

function buildDefaultMainSheet(): {
  customers: Customer[];
  transactions: CreditTransaction[];
  auditLogs: AuditLog[];
} {
  const snap = mainSheetSnapshot as {
    synced?: boolean;
    customers?: Customer[];
    transactions?: CreditTransaction[];
    auditLogs?: AuditLog[];
  };
  if (snap?.synced && Array.isArray(snap.customers) && snap.customers.length > 0) {
    return {
      customers: snap.customers.map((c) => ({
        ...c,
        createdAt: reviveTimestamp(c.createdAt),
        updatedAt: reviveTimestamp(c.updatedAt),
      })),
      transactions: (snap.transactions || []).map((tx) => ({
        ...tx,
        createdAt: reviveTimestamp(tx.createdAt),
        updatedAt: reviveTimestamp(tx.updatedAt),
      })),
      auditLogs: (snap.auditLogs || []).map((log) => ({
        ...log,
        createdAt: reviveTimestamp(log.createdAt),
      })),
    };
  }
  return buildInitialLedgerFromUploadedSheet();
}

const DEFAULT_MAIN_SHEET = buildDefaultMainSheet();

function loadStoredOperators(): PermanentOperator[] {
  try {
    const raw = localStorage.getItem(LOCAL_OPERATORS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PermanentOperator[];
      if (Array.isArray(parsed) && parsed.length === 3) {
        return parsed;
      }
    }
  } catch {
    // ignore storage read error
  }
  return DEFAULT_PERMANENT_OPERATORS;
}

function loadStoredCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(LOCAL_CUSTOMERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Customer[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c) => ({
          ...c,
          createdAt: reviveTimestamp(c.createdAt),
          updatedAt: reviveTimestamp(c.updatedAt),
        }));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_MAIN_SHEET.customers;
}

function loadStoredTransactions(): CreditTransaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_TRANSACTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CreditTransaction[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((tx) => ({
          ...tx,
          createdAt: reviveTimestamp(tx.createdAt),
          updatedAt: reviveTimestamp(tx.updatedAt),
        }));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_MAIN_SHEET.transactions;
}

function loadStoredAuditLogs(): AuditLog[] {
  try {
    const raw = localStorage.getItem(LOCAL_AUDIT_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuditLog[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((log) => ({
          ...log,
          createdAt: reviveTimestamp(log.createdAt),
        }));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_MAIN_SHEET.auditLogs;
}

/**
 * Recalculates a customer's totalCreditIssued, totalPaid, outstandingBalance,
 * and status strictly from their active transactions list so balances are always 100% accurate.
 */
function recalculateCustomerFromTransactions(
  customer: Customer,
  allTransactions: CreditTransaction[],
  operatorName: string,
  nowTs: Timestamp
): Customer {
  const custTxs = allTransactions.filter((t) => t.customerId === customer.id);

  let totalIssued = 0;
  let settledViaStatus = 0;
  let directPayments = 0;

  for (const tx of custTxs) {
    if (tx.type === 'CREDIT_SALE') {
      totalIssued += tx.amount;
      if (tx.status === 'SETTLED') {
        settledViaStatus += tx.amount;
      }
    } else if (tx.type === 'PAYMENT_RECEIVED') {
      directPayments += tx.amount;
    }
  }

  const totalPaid = settledViaStatus + directPayments;
  const outstandingBalance = Math.max(0, totalIssued - totalPaid);
  const nextStatus: CustomerStatus =
    outstandingBalance <= 0
      ? 'SETTLED'
      : isDateOverdue(customer.nextDueDate)
      ? 'OVERDUE'
      : 'ACTIVE';

  return {
    ...customer,
    totalCreditIssued: totalIssued,
    totalPaid,
    outstandingBalance,
    status: nextStatus,
    updatedByName: operatorName,
    updatedAt: nowTs,
  };
}

export default function App() {
  // Permanent 3 Operators (Pranta, Malek, Milon)
  const [operators, setOperators] = useState<PermanentOperator[]>(loadStoredOperators);

  // Portal Session State: null = Login/Home screen, 'OPERATOR' = Credit Ledger, 'ADMIN' = Admin Panel
  const [activeOperatorSession, setActiveOperatorSession] =
    useState<PermanentOperator | null>(null);
  const [operatorSessionToken, setOperatorSessionToken] = useState<string | null>(null);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);

  // Website Self-Contained Persistent Ledger Database
  const [customers, setCustomers] = useState<Customer[]>(loadStoredCustomers);
  const [transactions, setTransactions] = useState<CreditTransaction[]>(loadStoredTransactions);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(loadStoredAuditLogs);

  const [activeSection, setActiveSection] = useState<ActiveSection>('LEDGER');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CustomerStatus>('ALL');

  // Modals
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false);
  const [isIssueCreditOpen, setIsIssueCreditOpen] = useState(false);
  const [isReceivePaymentOpen, setIsReceivePaymentOpen] = useState(false);
  const [modalCustomerContext, setModalCustomerContext] = useState<Customer | null>(null);

  // PIN-Only Delete Request & Edit Customer Name Modal States
  const [pendingDeleteRequest, setPendingDeleteRequest] =
    useState<PendingPinDeleteRequest | null>(null);
  const [editingNameCustomer, setEditingNameCustomer] =
    useState<Customer | null>(null);

  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [defaultPinHashState, setDefaultPinHashState] = useState<string>('');

  useEffect(() => {
    void hashOwnerPin('1234').then((h) => setDefaultPinHashState(h));
  }, []);

  const showToast = (msg: string) => {
    setToastBanner(msg);
    window.setTimeout(() => {
      setToastBanner((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  // Automatically persist all ledger data on the website whenever anything changes
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_OPERATORS_KEY, JSON.stringify(operators));
    } catch {
      // ignore
    }
  }, [operators]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_CUSTOMERS_KEY, JSON.stringify(customers));
    } catch {
      // ignore
    }
  }, [customers]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_TRANSACTIONS_KEY, JSON.stringify(transactions));
    } catch {
      // ignore
    }
  }, [transactions]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_AUDIT_LOGS_KEY, JSON.stringify(auditLogs));
    } catch {
      // ignore
    }
  }, [auditLogs]);

  // Keep the project's default main sheet file (src/data/mainSheet.json) synced with the active ledger
  useEffect(() => {
    const token = operatorSessionToken || adminSessionToken;
    if (!token) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch('/api/ledger/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ customers, transactions, auditLogs }),
        signal: controller.signal,
      }).catch(() => {
        // Static deployment fallback: localStorage remains active
      });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [customers, transactions, auditLogs, operatorSessionToken, adminSessionToken]);

  // Active Operator Identity (Pranta, Malek, or Milon)
  const currentOperatorName = activeOperatorSession?.username || 'Pranta';
  const currentOperatorRole: OperatorRole = activeOperatorSession?.role || 'OWNER';
  const currentOperatorEmail = `${currentOperatorName.toLowerCase()}@petrovault.local`;

  const effectiveVaultConfig: VaultConfig = useMemo(
    () => ({
      stationName: 'RohimaVault Highway Fuel Station',
      ownerUid: 'website_owner_uid',
      ownerEmail: 'owner@petrovault.local',
      seat2Email: '',
      seat3Email: '',
      seat2Name: operators[1]?.username || 'Malek',
      seat3Name: operators[2]?.username || 'Milon',
      authorizedEmails: ['owner@petrovault.local'],
      ownerPinHash: defaultPinHashState,
      biometricCredentialId: 'bio_sensor_default_owner',
      biometricLabel: 'Owner Fingerprint Touch Sensor',
      op1Username: operators[0]?.username || 'Pranta',
      op1Password: operators[0]?.password || '1234',
      op2Username: operators[1]?.username || 'Malek',
      op2Password: operators[1]?.password || '1234',
      op3Username: operators[2]?.username || 'Milon',
      op3Password: operators[2]?.password || '1234',
      updatedByEmail: currentOperatorEmail,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }),
    [operators, defaultPinHashState, currentOperatorEmail]
  );

  // Real-Time Portfolio Aggregations (Automatically Updated on Every Change)
  const totalOutstandingBalance = useMemo(
    () => customers.reduce((sum, c) => sum + c.outstandingBalance, 0),
    [customers]
  );

  const totalCreditIssuedAllTime = useMemo(
    () => customers.reduce((sum, c) => sum + c.totalCreditIssued, 0),
    [customers]
  );

  const totalPaymentsCollectedAllTime = useMemo(
    () => customers.reduce((sum, c) => sum + c.totalPaid, 0),
    [customers]
  );

  const overdueCustomersCount = useMemo(
    () =>
      customers.filter(
        (c) =>
          c.outstandingBalance > 0 &&
          (c.status === 'OVERDUE' || isDateOverdue(c.nextDueDate))
      ).length,
    [customers]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (statusFilter !== 'ALL') {
        const effectiveOverdue =
          c.outstandingBalance > 0 && (c.status === 'OVERDUE' || isDateOverdue(c.nextDueDate));
        if (statusFilter === 'OVERDUE' && !effectiveOverdue) return false;
        if (statusFilter !== 'OVERDUE' && c.status !== statusFilter) return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.companyOrFleet.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.vehicleNumbers.toLowerCase().includes(q)
      );
    });
  }, [customers, statusFilter, searchQuery]);

  // Admin Saves Updated Usernames & Passwords for Pranta, Malek, and Milon
  const handleAdminSaveOperators = async (updatedOps: PermanentOperator[]) => {
    setOperators(updatedOps);
    setActiveOperatorSession((prev) =>
      prev ? updatedOps.find((o) => o.seatId === prev.seatId) || prev : null
    );
    if (adminSessionToken) {
      try {
        await fetch('/api/admin/operators', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminSessionToken}`,
          },
          body: JSON.stringify({ operators: updatedOps }),
        });
      } catch {
        // Static deployment fallback
      }
    }
    showToast(
      `Admin updated permanent operators: ${updatedOps.map((o) => o.username).join(', ')}`
    );
  };

  // Download Website Ledger Sheet as CSV
  const handleExportWebsiteSheetCsv = () => {
    const rows: string[][] = [
      ['Name', 'Due', 'Total Credit Issued', 'Total Paid', 'Vehicle / Type', 'Phone', 'Last Updated By'],
      ...customers.map((c) => [
        `"${c.name.replace(/"/g, '""')}"`,
        `"৳${c.outstandingBalance.toLocaleString('en-IN')}"`,
        String(c.totalCreditIssued),
        String(c.totalPaid),
        `"${c.vehicleNumbers.replace(/"/g, '""')}"`,
        `"${c.phone.replace(/"/g, '""')}"`,
        `"${c.updatedByName}"`,
      ]),
      ['Total', `"৳${totalOutstandingBalance.toLocaleString('en-IN')}"`, String(totalCreditIssuedAllTime), String(totalPaymentsCollectedAllTime), '', '', ''],
    ];
    const csvContent = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `RohimaVault_Credit_Sheet_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Downloaded Credit Ledger Sheet CSV from website.');
  };

  // 1. Add a New Customer (Immediate — No Owner Authorization Gate!)
  // If a customer with the exact same name already exists, adds the credit slip to that existing customer
  // so duplicate names like two "Maruf" entries are automatically merged & total updates cleanly.
  const handleRequestCreateCustomer = (data: {
    name: string;
    companyOrFleet: string;
    phone: string;
    vehicleNumbers: string;
    creditLimit: number;
    nextDueDate: string;
    openingCreditAmount: number;
    openingVoucherNo: string;
  }) => {
    setIsNewCustomerOpen(false);

    const nowTs = Timestamp.now();
    const txFuelType: FuelType = data.companyOrFleet === 'Cash' ? 'CASH' : 'DIESEL';
    const existingCustomer = customers.find(
      (c) => c.name.trim().toLowerCase() === data.name.trim().toLowerCase()
    );

    if (existingCustomer) {
      // Customer name already exists: add credit transaction directly to existing customer
      const txId = sanitizeId(`tx_cr_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
      const newTx: CreditTransaction = {
        id: txId,
        customerId: existingCustomer.id,
        customerName: existingCustomer.name,
        type: 'CREDIT_SALE',
        fuelType: txFuelType,
        liters: 0,
        ratePerLiter: 0,
        amount: data.openingCreditAmount,
        vehicleNumber: data.vehicleNumbers || existingCustomer.vehicleNumbers,
        voucherNo: data.openingVoucherNo,
        dueDate: data.nextDueDate || existingCustomer.nextDueDate,
        status: 'PENDING',
        notes: `Credit added (${data.vehicleNumbers})`,
        authorizedEmails: ['owner@petrovault.local'],
        createdByUid: 'website_op',
        createdByEmail: currentOperatorEmail,
        createdByName: currentOperatorName,
        updatedByUid: 'website_op',
        updatedByEmail: currentOperatorEmail,
        updatedByName: currentOperatorName,
        authMethod: 'OWNER_PIN',
        statusHistorySummary: `Issued by ${currentOperatorName}`,
        createdAt: nowTs,
        updatedAt: nowTs,
      };

      const nextTxs = [newTx, ...transactions];
      const updatedCustomer = recalculateCustomerFromTransactions(
        {
          ...existingCustomer,
          phone:
            data.phone && data.phone !== 'Not Provided'
              ? data.phone
              : existingCustomer.phone,
          vehicleNumbers: data.vehicleNumbers || existingCustomer.vehicleNumbers,
          nextDueDate: data.nextDueDate || existingCustomer.nextDueDate,
        },
        nextTxs,
        currentOperatorName,
        nowTs
      );

      setTransactions(nextTxs);
      setCustomers((prev) =>
        prev.map((c) => (c.id === existingCustomer.id ? updatedCustomer : c))
      );
      setAuditLogs((prev) => [
        {
          id: sanitizeId(`log_cr_${Date.now()}`),
          actionType: 'ISSUE_CREDIT',
          customerId: existingCustomer.id,
          customerName: existingCustomer.name,
          transactionId: txId,
          description: `Added ${formatSouthAsianCurrency(
            data.openingCreditAmount
          )} credit to existing customer "${existingCustomer.name}" by ${currentOperatorName}.`,
          amountDelta: data.openingCreditAmount,
          newCustomerBalance: updatedCustomer.outstandingBalance,
          authorizedEmails: ['owner@petrovault.local'],
          performedByUid: 'website_op',
          performedByEmail: currentOperatorEmail,
          performedByName: currentOperatorName,
          performedByRole: currentOperatorRole,
          authMethod: 'OWNER_PIN',
          createdAt: nowTs,
        },
        ...prev,
      ]);
      showToast(
        `Added ${formatSouthAsianCurrency(data.openingCreditAmount)} credit to "${
          existingCustomer.name
        }". New Due: ${formatSouthAsianCurrency(updatedCustomer.outstandingBalance)}.`
      );
      return;
    }

    // Genuinely new customer
    const custId = sanitizeId(`cust_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
    const txId = sanitizeId(`tx_open_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
    const custStatus: CustomerStatus =
      data.openingCreditAmount > 0 && isDateOverdue(data.nextDueDate)
        ? 'OVERDUE'
        : data.openingCreditAmount > 0
        ? 'ACTIVE'
        : 'SETTLED';

    const newCustomer: Customer = {
      id: custId,
      name: data.name,
      companyOrFleet: data.companyOrFleet,
      phone: data.phone || 'Not Provided',
      vehicleNumbers: data.vehicleNumbers,
      creditLimit: data.creditLimit,
      totalCreditIssued: data.openingCreditAmount,
      totalPaid: 0,
      outstandingBalance: data.openingCreditAmount,
      nextDueDate: data.nextDueDate,
      status: custStatus,
      authorizedEmails: ['owner@petrovault.local'],
      createdByUid: 'website_op',
      createdByEmail: currentOperatorEmail,
      updatedByEmail: currentOperatorEmail,
      updatedByName: currentOperatorName,
      lastAuthMethod: 'OWNER_PIN',
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    const newTx: CreditTransaction = {
      id: txId,
      customerId: custId,
      customerName: data.name,
      type: 'CREDIT_SALE',
      fuelType: txFuelType,
      liters: 0,
      ratePerLiter: 0,
      amount: data.openingCreditAmount,
      vehicleNumber: data.vehicleNumbers.slice(0, 60),
      voucherNo: data.openingVoucherNo,
      dueDate: data.nextDueDate,
      status: isDateOverdue(data.nextDueDate) ? 'OVERDUE' : 'PENDING',
      notes: `Opening credit (${data.vehicleNumbers})`,
      authorizedEmails: ['owner@petrovault.local'],
      createdByUid: 'website_op',
      createdByEmail: currentOperatorEmail,
      createdByName: currentOperatorName,
      updatedByUid: 'website_op',
      updatedByEmail: currentOperatorEmail,
      updatedByName: currentOperatorName,
      authMethod: 'OWNER_PIN',
      statusHistorySummary: `Recorded by ${currentOperatorName}`,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    setCustomers((prev) => [newCustomer, ...prev]);
    if (data.openingCreditAmount > 0) {
      setTransactions((prev) => [newTx, ...prev]);
    }
    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_cust_${Date.now()}`),
        actionType: 'CREATE_CUSTOMER',
        customerId: custId,
        customerName: data.name,
        transactionId: txId,
        description: `Added customer "${data.name}" (${data.vehicleNumbers}) with credit ${formatSouthAsianCurrency(
          data.openingCreditAmount
        )} by ${currentOperatorName}.`,
        amountDelta: data.openingCreditAmount,
        newCustomerBalance: data.openingCreditAmount,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev,
    ]);
    showToast(
      `Customer "${data.name}" added with ${formatSouthAsianCurrency(
        data.openingCreditAmount
      )} credit.`
    );
  };

  // 2. Issue Credit (Immediate — No Owner Authorization Gate!)
  const handleRequestIssueCredit = (data: {
    customer: Customer;
    fuelType: Exclude<FuelType, 'PAYMENT'>;
    liters: number;
    ratePerLiter: number;
    amount: number;
    vehicleNumber: string;
    voucherNo: string;
    dueDate: string;
    notes: string;
  }) => {
    setIsIssueCreditOpen(false);

    const nowTs = Timestamp.now();
    const txId = sanitizeId(`tx_cr_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
    const effectiveDueDate = data.dueDate || data.customer.nextDueDate;

    const newTx: CreditTransaction = {
      id: txId,
      customerId: data.customer.id,
      customerName: data.customer.name,
      type: 'CREDIT_SALE',
      fuelType: data.fuelType,
      liters: data.liters,
      ratePerLiter: data.ratePerLiter,
      amount: data.amount,
      vehicleNumber: data.vehicleNumber || data.customer.vehicleNumbers,
      voucherNo: data.voucherNo,
      dueDate: effectiveDueDate,
      status: isDateOverdue(effectiveDueDate) ? 'OVERDUE' : 'PENDING',
      notes: data.notes,
      authorizedEmails: ['owner@petrovault.local'],
      createdByUid: 'website_op',
      createdByEmail: currentOperatorEmail,
      createdByName: currentOperatorName,
      updatedByUid: 'website_op',
      updatedByEmail: currentOperatorEmail,
      updatedByName: currentOperatorName,
      authMethod: 'OWNER_PIN',
      statusHistorySummary: `Issued by ${currentOperatorName}`,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    const nextTxs = [newTx, ...transactions];
    const updatedCustomer = recalculateCustomerFromTransactions(
      {
        ...data.customer,
        nextDueDate: effectiveDueDate,
      },
      nextTxs,
      currentOperatorName,
      nowTs
    );

    setTransactions(nextTxs);
    setCustomers((prev) =>
      prev.map((c) => (c.id === data.customer.id ? updatedCustomer : c))
    );
    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_cr_${Date.now()}`),
        actionType: 'ISSUE_CREDIT',
        customerId: data.customer.id,
        customerName: data.customer.name,
        transactionId: txId,
        description: `Issued ${data.fuelType} credit (${formatSouthAsianCurrency(
          data.amount
        )}, Slip ${data.voucherNo}) to ${data.customer.name} by ${currentOperatorName}.`,
        amountDelta: data.amount,
        newCustomerBalance: updatedCustomer.outstandingBalance,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev,
    ]);
    showToast(
      `Issued ${formatSouthAsianCurrency(data.amount)} credit to ${
        data.customer.name
      }. New Due: ${formatSouthAsianCurrency(updatedCustomer.outstandingBalance)}.`
    );
  };

  // 3. Receive Credit Payment (Immediate — No Owner Authorization Gate!)
  const handleRequestReceivePayment = (data: {
    customer: Customer;
    amount: number;
    voucherNo: string;
    nextDueDate: string;
    notes: string;
  }) => {
    setIsReceivePaymentOpen(false);

    const nowTs = Timestamp.now();
    const txId = sanitizeId(`tx_pay_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
    const prevBalance = data.customer.outstandingBalance;

    const newTx: CreditTransaction = {
      id: txId,
      customerId: data.customer.id,
      customerName: data.customer.name,
      type: 'PAYMENT_RECEIVED',
      fuelType: 'PAYMENT',
      liters: 0,
      ratePerLiter: 0,
      amount: data.amount,
      vehicleNumber: '',
      voucherNo: data.voucherNo,
      dueDate: data.nextDueDate,
      status: 'SETTLED',
      notes: data.notes,
      authorizedEmails: ['owner@petrovault.local'],
      createdByUid: 'website_op',
      createdByEmail: currentOperatorEmail,
      createdByName: currentOperatorName,
      updatedByUid: 'website_op',
      updatedByEmail: currentOperatorEmail,
      updatedByName: currentOperatorName,
      authMethod: 'OWNER_PIN',
      statusHistorySummary: `Payment received by ${currentOperatorName}`,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    const nextTxs = [newTx, ...transactions];
    const updatedCustomer = recalculateCustomerFromTransactions(
      {
        ...data.customer,
        nextDueDate: data.nextDueDate || data.customer.nextDueDate,
      },
      nextTxs,
      currentOperatorName,
      nowTs
    );
    const actualDelta = updatedCustomer.outstandingBalance - prevBalance;

    setTransactions(nextTxs);
    setCustomers((prev) =>
      prev.map((c) => (c.id === data.customer.id ? updatedCustomer : c))
    );
    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_pay_${Date.now()}`),
        actionType: 'RECORD_PAYMENT',
        customerId: data.customer.id,
        customerName: data.customer.name,
        transactionId: txId,
        description: `Received payment of ${formatSouthAsianCurrency(
          data.amount
        )} (Ref ${data.voucherNo}) from ${data.customer.name} by ${currentOperatorName}.`,
        amountDelta: actualDelta,
        newCustomerBalance: updatedCustomer.outstandingBalance,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev,
    ]);
    showToast(
      `Payment of ${formatSouthAsianCurrency(data.amount)} recorded for ${
        data.customer.name
      }. Remaining Due: ${formatSouthAsianCurrency(updatedCustomer.outstandingBalance)}.`
    );
  };

  // 4. Update Transaction Status / Due Date (Immediate — No Owner Authorization Gate!)
  const handleUpdateTransactionStatus = (
    tx: CreditTransaction,
    newStatus: TransactionStatus,
    newDueDate: string,
    reasonNote: string
  ) => {
    const customer = customers.find((c) => c.id === tx.customerId);
    if (!customer) return;

    const nowTs = Timestamp.now();
    const prevBalance = customer.outstandingBalance;
    const summaryLine = `Status ${tx.status} → ${newStatus} by ${currentOperatorName}`;

    const nextTxs = transactions.map((item) =>
      item.id === tx.id
        ? {
            ...item,
            status: newStatus,
            dueDate: newDueDate.slice(0, 30),
            notes: (reasonNote || tx.notes).slice(0, 300),
            updatedByName: currentOperatorName,
            statusHistorySummary: summaryLine,
            updatedAt: nowTs,
          }
        : item
    );

    const updatedCustomer = recalculateCustomerFromTransactions(
      {
        ...customer,
        nextDueDate: newDueDate || customer.nextDueDate,
      },
      nextTxs,
      currentOperatorName,
      nowTs
    );
    const balanceDelta = updatedCustomer.outstandingBalance - prevBalance;

    setTransactions(nextTxs);
    setCustomers((prev) =>
      prev.map((c) => (c.id === customer.id ? updatedCustomer : c))
    );
    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_st_${Date.now()}`),
        actionType: 'UPDATE_STATUS',
        customerId: customer.id,
        customerName: customer.name,
        transactionId: tx.id,
        description: `Slip ${tx.voucherNo} (${formatSouthAsianCurrency(
          tx.amount
        )}) updated from ${tx.status} to ${newStatus} by ${currentOperatorName}.`,
        amountDelta: balanceDelta,
        newCustomerBalance: updatedCustomer.outstandingBalance,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev,
    ]);
    showToast(`Slip ${tx.voucherNo} marked ${newStatus}. Total balance updated.`);
  };

  // 5. Update Customer Due Date & Credit Limit (Immediate)
  const handleUpdateCustomerDueDateAndLimit = (
    customer: Customer,
    nextDueDate: string,
    creditLimit: number
  ) => {
    const nowTs = Timestamp.now();
    const nextStatus: CustomerStatus =
      customer.outstandingBalance <= 0
        ? 'SETTLED'
        : isDateOverdue(nextDueDate)
        ? 'OVERDUE'
        : 'ACTIVE';

    setCustomers((prev) =>
      prev.map((c) =>
        c.id === customer.id
          ? {
              ...c,
              creditLimit,
              nextDueDate: nextDueDate.slice(0, 30),
              status: nextStatus,
              updatedByName: currentOperatorName,
              updatedAt: nowTs,
            }
          : c
      )
    );
    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_due_${Date.now()}`),
        actionType: 'UPDATE_DUE_DATE',
        customerId: customer.id,
        customerName: customer.name,
        transactionId: '',
        description: `Updated ${customer.name} due date to ${
          nextDueDate || 'None'
        } by ${currentOperatorName}.`,
        amountDelta: 0,
        newCustomerBalance: customer.outstandingBalance,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev,
    ]);
    showToast(`Updated account terms for ${customer.name}.`);
  };

  // 6. PIN-Protected Delete for Any Wrong Credit / Payment Transaction
  const handleRequestDeleteTransaction = (tx: CreditTransaction) => {
    const customer = customers.find((c) => c.id === tx.customerId);
    const entryTypeLabel =
      tx.type === 'PAYMENT_RECEIVED'
        ? `Payment Receipt (${formatSouthAsianCurrency(tx.amount)})`
        : `${tx.fuelType} Credit Issue (${formatSouthAsianCurrency(tx.amount)})`;

    setPendingDeleteRequest({
      title: `Delete Entry: ${tx.voucherNo || tx.id.slice(0, 8)}`,
      summary: `Delete wrong ${entryTypeLabel} for customer "${tx.customerName}". The customer's pending due and the total station balance will update automatically.`,
      amountImpactLabel:
        tx.type === 'PAYMENT_RECEIVED'
          ? `Restores +${formatSouthAsianCurrency(tx.amount)} to ${tx.customerName}'s due`
          : `Deducts -${formatSouthAsianCurrency(tx.amount)} from ${tx.customerName}'s due`,
      onConfirmDelete: () => {
        const nowTs = Timestamp.now();
        const remainingTxs = transactions.filter((item) => item.id !== tx.id);
        setTransactions(remainingTxs);

        let amountDelta = 0;
        let newCustBalance = 0;

        if (customer) {
          const prevBal = customer.outstandingBalance;
          const updatedCustomer = recalculateCustomerFromTransactions(
            customer,
            remainingTxs,
            currentOperatorName,
            nowTs
          );
          amountDelta = updatedCustomer.outstandingBalance - prevBal;
          newCustBalance = updatedCustomer.outstandingBalance;

          setCustomers((prev) =>
            prev.map((c) => (c.id === customer.id ? updatedCustomer : c))
          );
        }

        setAuditLogs((prev) => [
          {
            id: sanitizeId(`log_del_tx_${Date.now()}`),
            actionType: 'DELETE_TRANSACTION',
            customerId: tx.customerId,
            customerName: tx.customerName,
            transactionId: tx.id,
            description: `Deleted wrong ${
              tx.type === 'PAYMENT_RECEIVED' ? 'payment' : 'credit'
            } entry (${formatSouthAsianCurrency(tx.amount)}, Memo ${
              tx.voucherNo
            }) for ${tx.customerName} by ${currentOperatorName} (PIN verified).`,
            amountDelta,
            newCustomerBalance: newCustBalance,
            authorizedEmails: ['owner@petrovault.local'],
            performedByUid: 'website_op',
            performedByEmail: currentOperatorEmail,
            performedByName: currentOperatorName,
            performedByRole: currentOperatorRole,
            authMethod: 'OWNER_PIN',
            createdAt: nowTs,
          },
          ...prev,
        ]);

        showToast(
          `Deleted ${formatSouthAsianCurrency(tx.amount)} entry for ${
            tx.customerName
          }. Total balance updated.`
        );
      },
    });
  };

  // 7. PIN-Protected Delete for Any Customer Account
  const handleRequestDeleteCustomer = (customer: Customer) => {
    setPendingDeleteRequest({
      title: `Delete Customer: ${customer.name}`,
      summary: `Delete customer account "${customer.name}" and their pending due of ${formatSouthAsianCurrency(
        customer.outstandingBalance
      )}. Total station balance will automatically decrease by ${formatSouthAsianCurrency(
        customer.outstandingBalance
      )}.`,
      amountImpactLabel: `Station Balance Impact: -${formatSouthAsianCurrency(
        customer.outstandingBalance
      )}`,
      onConfirmDelete: () => {
        const nowTs = Timestamp.now();
        setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
        setTransactions((prev) =>
          prev.filter((tx) => tx.customerId !== customer.id)
        );
        if (selectedCustomerId === customer.id) {
          setSelectedCustomerId(null);
        }
        setAuditLogs((prev) => [
          {
            id: sanitizeId(`log_del_cust_${Date.now()}`),
            actionType: 'DELETE_CUSTOMER',
            customerId: customer.id,
            customerName: customer.name,
            transactionId: '',
            description: `Deleted customer account "${customer.name}" (Pending due was ${formatSouthAsianCurrency(
              customer.outstandingBalance
            )}) by ${currentOperatorName} (PIN verified).`,
            amountDelta: -customer.outstandingBalance,
            newCustomerBalance: 0,
            authorizedEmails: ['owner@petrovault.local'],
            performedByUid: 'website_op',
            performedByEmail: currentOperatorEmail,
            performedByName: currentOperatorName,
            performedByRole: currentOperatorRole,
            authMethod: 'OWNER_PIN',
            createdAt: nowTs,
          },
          ...prev,
        ]);
        showToast(
          `Deleted customer "${customer.name}". Total station balance updated.`
        );
      },
    });
  };

  // 8. PIN-Protected Edit for Customer Name
  const handleConfirmEditCustomerName = (customer: Customer, newName: string) => {
    const oldName = customer.name;
    const cleanedName = newName.trim().slice(0, 120);
    if (!cleanedName || cleanedName === oldName) return;

    const nowTs = Timestamp.now();

    setCustomers((prev) =>
      prev.map((c) =>
        c.id === customer.id
          ? {
              ...c,
              name: cleanedName,
              updatedByName: currentOperatorName,
              updatedAt: nowTs,
            }
          : c
      )
    );

    setTransactions((prev) =>
      prev.map((tx) =>
        tx.customerId === customer.id
          ? {
              ...tx,
              customerName: cleanedName,
              updatedAt: nowTs,
            }
          : tx
      )
    );

    setAuditLogs((prev) => [
      {
        id: sanitizeId(`log_edit_name_${Date.now()}`),
        actionType: 'UPDATE_STATUS',
        customerId: customer.id,
        customerName: cleanedName,
        transactionId: '',
        description: `Edited customer name from "${oldName}" to "${cleanedName}" by ${currentOperatorName} (PIN verified).`,
        amountDelta: 0,
        newCustomerBalance: customer.outstandingBalance,
        authorizedEmails: ['owner@petrovault.local'],
        performedByUid: 'website_op',
        performedByEmail: currentOperatorEmail,
        performedByName: currentOperatorName,
        performedByRole: currentOperatorRole,
        authMethod: 'OWNER_PIN',
        createdAt: nowTs,
      },
      ...prev.map((log) =>
        log.customerId === customer.id ? { ...log, customerName: cleanedName } : log
      ),
    ]);

    showToast(`Customer name updated from "${oldName}" to "${cleanedName}" (PIN verified).`);
  };

  // 9. Navigate directly to a customer's profile when clicking any transaction in Recent Entries
  const handleOpenCustomerFromTransaction = (tx: CreditTransaction) => {
    const matchedById = customers.find((c) => c.id === tx.customerId);
    if (matchedById) {
      setSelectedCustomerId(matchedById.id);
      return;
    }
    const matchedByName = customers.find(
      (c) => c.name.trim().toLowerCase() === tx.customerName.trim().toLowerCase()
    );
    if (matchedByName) {
      setSelectedCustomerId(matchedByName.id);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800 bg-slate-950 sticky top-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setSelectedCustomerId(null);
            setActiveSection('LEDGER');
          }}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          RohimaVault
        </a>

        {/* Zone 2: Concise single-line text navigation links */}
        {activeOperatorSession ? (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#ledger"
              onClick={(e) => {
                e.preventDefault();
                setSelectedCustomerId(null);
                setActiveSection('LEDGER');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'LEDGER' && !selectedCustomerId
                  ? 'text-white underline underline-offset-8 decoration-amber-400'
                  : ''
              }`}
            >
              Credit Ledger
            </a>
            <a
              href="#customers"
              onClick={(e) => {
                e.preventDefault();
                setSelectedCustomerId(null);
                setActiveSection('CUSTOMERS');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'CUSTOMERS' || Boolean(selectedCustomerId)
                  ? 'text-white underline underline-offset-8 decoration-amber-400'
                  : ''
              }`}
            >
              Customer Accounts
            </a>
            <a
              href="#audit"
              onClick={(e) => {
                e.preventDefault();
                setSelectedCustomerId(null);
                setActiveSection('AUDIT');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'AUDIT'
                  ? 'text-white underline underline-offset-8 decoration-amber-400'
                  : ''
              }`}
            >
              Accountability Log
            </a>
          </nav>
        ) : (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <span className="whitespace-nowrap shrink-0">
              Operators: {operators.map((o) => o.username).join(' · ')}
            </span>
          </nav>
        )}

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {activeOperatorSession ? (
            <button
              type="button"
              onClick={() => {
                setModalCustomerContext(selectedCustomer);
                setIsIssueCreditOpen(true);
              }}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Issue Credit
            </button>
          ) : adminSessionToken ? (
            <button
              type="button"
              onClick={() => setAdminSessionToken(null)}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-800 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              Switch to Operator Login
            </button>
          ) : (
            <span className="text-xs font-mono text-emerald-400">
              Website Storage Active
            </span>
          )}
        </div>
      </header>

      {/* Toast Notification Banner */}
      {toastBanner && (
        <div className="bg-emerald-950/90 border-b border-emerald-800/80 px-6 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastBanner(null)}
            className="text-emerald-400 hover:text-white font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6">
        {adminSessionToken ? (
          /* Dedicated Admin Panel: Strictly edits usernames and passwords of the 3 permanent operators */
          <AdminOperatorPanel
            operators={operators}
            onSaveOperators={handleAdminSaveOperators}
            onLogoutAdmin={() => setAdminSessionToken(null)}
          />
        ) : !activeOperatorSession ? (
          /* Home / Login Portal: Two Options — Operator (Pranta, Malek, Milon) vs Admin (Password) */
          <LoginHomePortal
            operators={operators}
            totalCustomersCount={customers.length}
            onOperatorAuthenticated={(op, token) => {
              setActiveOperatorSession(op);
              setOperatorSessionToken(token);
              showToast(`Logged in as Permanent Operator: ${op.username}`);
            }}
            onAdminAuthenticated={(token) => {
              setAdminSessionToken(token);
              showToast('Admin session authenticated.');
            }}
          />
        ) : (
          /* Authenticated Permanent Operator Workspace (Pranta, Malek, or Milon) */
          <div className="space-y-6">
            {/* Workspace Operator & Quick Actions Strip */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-medium text-amber-400">
                    {effectiveVaultConfig.stationName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Active Operator:{' '}
                    <strong className="text-white">{currentOperatorName}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">
                    Instant Update Active (PIN required for Delete &amp; Name Edit)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportWebsiteSheetCsv}
                  className="py-1.5 px-3 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Download Sheet (CSV)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsNewCustomerOpen(true)}
                  className="py-1.5 px-3 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Add a New Customer</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModalCustomerContext(selectedCustomer);
                    setIsReceivePaymentOpen(true);
                  }}
                  disabled={customers.length === 0}
                  className="py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>Receive Payment</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveOperatorSession(null);
                    setOperatorSessionToken(null);
                    setSelectedCustomerId(null);
                  }}
                  className="py-1.5 px-3 rounded-lg border border-slate-800 hover:bg-slate-900 text-slate-300 hover:text-white text-xs inline-flex items-center gap-1.5 transition-colors"
                  title="Switch Operator or Open Admin Login"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Switch Operator / Admin</span>
                </button>
              </div>
            </div>

            {/* Dominant Real-Time Master Credit Balance Anchor */}
            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5 space-y-1.5 lg:border-r lg:border-slate-800 lg:pr-6">
                  <div className="text-xs font-medium text-slate-400">
                    Total Station Sell-on-Credit Outstanding Balance
                  </div>
                  <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-amber-400 tracking-tight">
                    {formatSouthAsianCurrency(totalOutstandingBalance)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums pt-0.5">
                    <span className="text-slate-200 font-semibold">
                      {formatLakhShorthand(totalOutstandingBalance)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Stored on website across {customers.length} credit accounts</span>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div>
                    <div className="text-xs text-slate-400">Cumulative Credit Issued</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-white mt-1">
                      {formatSouthAsianCurrency(totalCreditIssuedAllTime)}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatLakhShorthand(totalCreditIssuedAllTime)} total credit
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-400">Total Credit Settled</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-emerald-400 mt-1">
                      {formatSouthAsianCurrency(totalPaymentsCollectedAllTime)}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatLakhShorthand(totalPaymentsCollectedAllTime)} recovered
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-400">Active / Overdue Accounts</div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-1 ${
                        overdueCustomersCount > 0 ? 'text-red-400' : 'text-slate-200'
                      }`}
                    >
                      {customers.length} Accounts ({overdueCustomersCount} Overdue)
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Delete wrong entry anytime with PIN
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Mobile Section Switcher */}
            <div className="flex md:hidden items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId(null);
                  setActiveSection('LEDGER');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeSection === 'LEDGER' && !selectedCustomerId
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                Credit Ledger
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId(null);
                  setActiveSection('CUSTOMERS');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeSection === 'CUSTOMERS' || Boolean(selectedCustomerId)
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                Customer Dashboards
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId(null);
                  setActiveSection('AUDIT');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeSection === 'AUDIT'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                Accountability Log
              </button>
            </div>

            {/* Dedicated Customer Dashboard View when a customer is selected */}
            {selectedCustomer ? (
              <CustomerDashboard
                customer={selectedCustomer}
                transactions={transactions}
                onBack={() => setSelectedCustomerId(null)}
                onOpenNewCreditModal={(cust) => {
                  setModalCustomerContext(cust);
                  setIsIssueCreditOpen(true);
                }}
                onOpenPaymentModal={(cust) => {
                  setModalCustomerContext(cust);
                  setIsReceivePaymentOpen(true);
                }}
                onUpdateTransactionStatus={handleUpdateTransactionStatus}
                onUpdateCustomerDueDateAndLimit={handleUpdateCustomerDueDateAndLimit}
                onDeleteTransaction={handleRequestDeleteTransaction}
                onDeleteCustomer={handleRequestDeleteCustomer}
                onEditCustomerName={(cust) => setEditingNameCustomer(cust)}
              />
            ) : activeSection === 'AUDIT' ? (
              /* Full Accountability & Audit Trail Section */
              <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Accountability &amp; Activity Log
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Every credit issue, payment receipt, status update, and PIN-verified deletion
                      across the 3 permanent operators ({operators.map((o) => o.username).join(', ')}
                      ) is logged with a timestamp.
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-400 tabular-nums">
                    Total Logged Events: {auditLogs.length}
                  </div>
                </div>

                {auditLogs.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <p className="text-sm text-slate-300">No accountability logs recorded yet.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/60">
                          <th className="py-3 px-4 font-medium">Timestamp</th>
                          <th className="py-3 px-4 font-medium">Operator</th>
                          <th className="py-3 px-4 font-medium">Action Type</th>
                          <th className="py-3 px-4 font-medium">Customer</th>
                          <th className="py-3 px-4 font-medium">Action Details</th>
                          <th className="py-3 px-4 font-medium text-right">Balance Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-xs">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-800/40 transition-colors">
                            <td className="py-3 px-4 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                              {formatTimestamp(log.createdAt)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-medium text-white">{log.performedByName}</div>
                              <div className="text-slate-500 font-mono">{log.performedByRole}</div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-300">
                              {log.actionType}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-200 whitespace-nowrap">
                              {log.customerName || 'Station Ledger'}
                            </td>
                            <td className="py-3 px-4 text-slate-300 max-w-md">
                              {log.description}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                              {log.amountDelta === 0 ? (
                                <span className="text-slate-500">0</span>
                              ) : (
                                <span
                                  className={
                                    log.amountDelta > 0 ? 'text-amber-400' : 'text-emerald-400'
                                  }
                                >
                                  {log.amountDelta > 0 ? '+' : ''}
                                  {formatSouthAsianCurrency(log.amountDelta)}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : (
              /* Main Credit Ledger & Dedicated Customer Accounts Directory */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 8 Columns: Dedicated Customer Credit Accounts Table */}
                <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Customer Sell-on-Credit Accounts ({filteredCustomers.length})
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Click any customer to open their dedicated dashboard, issue credit, or
                          delete any wrong entry with PIN.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setModalCustomerContext(null);
                            setIsIssueCreditOpen(true);
                          }}
                          className="py-2 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Issue Credit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsNewCustomerOpen(true)}
                          className="py-2 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-amber-400" />
                          <span>Add a New Customer</span>
                        </button>
                      </div>
                    </div>

                    {/* Search & Status Filter Bar */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search customer name (e.g., মারুফ, প্রান্ত, ৪৪৬৮)..."
                          className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                        {(
                          [
                            { id: 'ALL', label: 'All' },
                            { id: 'ACTIVE', label: 'Active' },
                            { id: 'OVERDUE', label: 'Overdue' },
                            { id: 'SETTLED', label: 'Settled' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              statusFilter === tab.id
                                ? 'bg-slate-800 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {filteredCustomers.length === 0 ? (
                    <div className="p-10 text-center space-y-4">
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-slate-200">
                          No customer accounts match your current filter
                        </p>
                        <p className="text-xs text-slate-400 max-w-md mx-auto">
                          Try clearing your search query or add a new customer.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/60">
                            <th className="py-3 px-4 font-medium">Customer &amp; Vehicle</th>
                            <th className="py-3 px-4 font-medium">Standing</th>
                            <th className="py-3 px-4 font-medium text-right">Credit Issued</th>
                            <th className="py-3 px-4 font-medium text-right">Pending Due</th>
                            <th className="py-3 px-4 font-medium">Last Updated</th>
                            <th className="py-3 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 text-xs">
                          {filteredCustomers.map((cust) => {
                            const isOverdue =
                              cust.outstandingBalance > 0 &&
                              (cust.status === 'OVERDUE' || isDateOverdue(cust.nextDueDate));

                            return (
                              <tr
                                key={cust.id}
                                onClick={() => setSelectedCustomerId(cust.id)}
                                className="hover:bg-slate-800/50 transition-colors cursor-pointer group"
                              >
                                <td className="py-3.5 px-4 align-top">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-white group-hover:text-amber-400 transition-colors">
                                      {cust.name}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingNameCustomer(cust);
                                      }}
                                      className="p-1 rounded text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-colors"
                                      title="Edit Customer Name (PIN required)"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  </div>
                                  {cust.vehicleNumbers && (
                                    <div className="text-slate-400 font-mono text-[11px] mt-0.5 truncate max-w-[200px]">
                                      {cust.vehicleNumbers}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1 font-medium">
                                    {cust.outstandingBalance <= 0 ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                        <span className="text-emerald-400">Settled</span>
                                      </>
                                    ) : isOverdue ? (
                                      <>
                                        <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                                        <span className="text-red-400">Overdue</span>
                                      </>
                                    ) : (
                                      <>
                                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                                        <span className="text-amber-400">Active Due</span>
                                      </>
                                    )}
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                  <div>{formatSouthAsianCurrency(cust.totalCreditIssued)}</div>
                                  {cust.totalPaid > 0 && (
                                    <div className="text-emerald-400 text-[11px]">
                                      Paid: {formatSouthAsianCurrency(cust.totalPaid)}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono font-bold tabular-nums whitespace-nowrap">
                                  <div
                                    className={
                                      cust.outstandingBalance > 0
                                        ? 'text-amber-400 text-sm'
                                        : 'text-emerald-400'
                                    }
                                  >
                                    {formatSouthAsianCurrency(cust.outstandingBalance)}
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 align-top">
                                  <div className="text-slate-300 font-medium">
                                    {cust.updatedByName}
                                  </div>
                                  <div className="text-slate-500 font-mono text-[11px] tabular-nums">
                                    {formatTimestamp(cust.updatedAt)}
                                  </div>
                                </td>

                                <td
                                  className="py-3.5 px-4 align-top text-right whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalCustomerContext(cust);
                                        setIsIssueCreditOpen(true);
                                      }}
                                      className="py-1.5 px-2.5 rounded-md bg-amber-500/15 border border-amber-500/50 hover:bg-amber-500 hover:text-slate-950 text-amber-300 inline-flex items-center gap-1 text-xs font-semibold transition-colors"
                                      title="Issue Credit to this customer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Credit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedCustomerId(cust.id)}
                                      className="py-1.5 px-2.5 rounded-md border border-slate-700 hover:border-amber-500/60 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                                    >
                                      <span>Open</span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRequestDeleteCustomer(cust)}
                                      className="p-1.5 rounded-md border border-red-800/60 bg-red-950/30 hover:bg-red-900/60 text-red-300 transition-colors"
                                      title="Delete customer (PIN required)"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Right 4 Columns: Recent Credit & Payment Entries (Quick Delete Wrong Entries) & Live Accountability Feed */}
                <div className="lg:col-span-4 space-y-6">
                  {/* Recent Entries with Direct PIN-Delete Option & Clickable Navigation to Customer Profile */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="border-b border-slate-800 pb-3">
                      <h3 className="text-sm font-semibold text-white">
                        Recent Credit &amp; Payment Entries
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Click any customer name or transaction to open their profile, or click{' '}
                        <span className="text-red-400 font-medium">Delete</span> (PIN required) to
                        remove a wrong entry.
                      </p>
                    </div>

                    {transactions.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">
                        No credit or payment entries recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                        {transactions.slice(0, 15).map((tx) => (
                          <div
                            key={tx.id}
                            onClick={() => handleOpenCustomerFromTransaction(tx)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenCustomerFromTransaction(tx);
                              }
                            }}
                            className="p-3 rounded-lg bg-slate-950 border border-slate-800 hover:border-amber-500/60 hover:bg-slate-900/80 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors group"
                            title={`Open ${tx.customerName}'s profile`}
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenCustomerFromTransaction(tx);
                                }}
                                className="font-semibold text-white group-hover:text-amber-400 hover:underline inline-flex items-center gap-1 truncate text-left transition-colors"
                              >
                                <span className="truncate">{tx.customerName}</span>
                                <ArrowUpRight className="w-3 h-3 text-amber-400 shrink-0 opacity-75 group-hover:opacity-100" />
                              </button>
                              <div className="text-slate-400 font-mono text-[11px] mt-0.5">
                                {tx.type === 'PAYMENT_RECEIVED'
                                  ? 'Payment Received'
                                  : `${tx.fuelType} Credit`}{' '}
                                · {tx.voucherNo}
                              </div>
                              <div className="text-slate-500 font-mono text-[11px] tabular-nums">
                                By {tx.updatedByName} · {formatTimestamp(tx.createdAt)}
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <div
                                className={`font-mono font-bold tabular-nums text-right ${
                                  tx.type === 'PAYMENT_RECEIVED'
                                    ? 'text-emerald-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {tx.type === 'PAYMENT_RECEIVED' ? '-' : '+'}
                                {formatSouthAsianCurrency(tx.amount)}
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestDeleteTransaction(tx);
                                }}
                                className="py-1.5 px-2.5 rounded-md border border-red-800/70 bg-red-950/40 hover:bg-red-900/70 text-red-200 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                                title="Delete this entry (PIN required)"
                              >
                                <Trash2 className="w-3 h-3 text-red-400" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live Accountability Log Card */}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          Live Accountability Feed
                        </h3>
                        <p className="text-xs text-slate-400">
                          Who changed or deleted what &amp; when
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('AUDIT')}
                        className="text-xs text-amber-400 hover:underline font-medium"
                      >
                        View All
                      </button>
                    </div>

                    {auditLogs.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">
                        No changes logged yet.
                      </p>
                    ) : (
                      <div className="space-y-3 divide-y divide-slate-800/70">
                        {auditLogs.slice(0, 6).map((log) => (
                          <div key={log.id} className="pt-3 first:pt-0 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-200">
                                {log.performedByName}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                {formatTimestamp(log.createdAt)}
                              </span>
                            </div>
                            <p className="text-slate-300 leading-relaxed">{log.description}</p>
                            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-0.5">
                              <span className="inline-flex items-center gap-1 text-amber-400/90">
                                <KeyRound className="w-3 h-3" />
                                <span>{log.actionType}</span>
                              </span>
                              {log.amountDelta !== 0 && (
                                <span
                                  className={`font-semibold tabular-nums ${
                                    log.amountDelta > 0 ? 'text-amber-400' : 'text-emerald-400'
                                  }`}
                                >
                                  {log.amountDelta > 0 ? '+' : ''}
                                  {formatSouthAsianCurrency(log.amountDelta)}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      <NewCustomerModal
        isOpen={isNewCustomerOpen}
        onClose={() => setIsNewCustomerOpen(false)}
        onSubmitCustomer={handleRequestCreateCustomer}
      />

      <IssueCreditModal
        isOpen={isIssueCreditOpen}
        onClose={() => setIsIssueCreditOpen(false)}
        customers={customers}
        preselectedCustomer={modalCustomerContext || selectedCustomer}
        totalStationOutstanding={totalOutstandingBalance}
        onSubmitCreditSale={handleRequestIssueCredit}
      />

      <ReceivePaymentModal
        isOpen={isReceivePaymentOpen}
        onClose={() => setIsReceivePaymentOpen(false)}
        customers={customers}
        preselectedCustomer={modalCustomerContext || selectedCustomer}
        totalStationOutstanding={totalOutstandingBalance}
        onSubmitPayment={handleRequestReceivePayment}
      />

      <PinDeleteModal
        request={pendingDeleteRequest}
        vaultConfig={effectiveVaultConfig}
        onCancel={() => setPendingDeleteRequest(null)}
      />

      <PinEditCustomerNameModal
        customer={editingNameCustomer}
        vaultConfig={effectiveVaultConfig}
        onCancel={() => setEditingNameCustomer(null)}
        onConfirmEditName={handleConfirmEditCustomerName}
      />
    </div>
  );
}
