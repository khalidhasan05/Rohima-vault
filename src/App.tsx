import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  Menu,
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
  PublicOperatorSeat,
} from './components/AuthAndAdminPortal';

type ActiveSection = 'LEDGER' | 'CUSTOMERS' | 'AUDIT';

const DEFAULT_PUBLIC_OPERATORS: PublicOperatorSeat[] = [
  { seatId: 'SEAT_1', role: 'OWNER', defaultLabel: 'Pranta', username: 'Pranta' },
  { seatId: 'SEAT_2', role: 'OPERATOR_SEAT_2', defaultLabel: 'Malek', username: 'Malek' },
  { seatId: 'SEAT_3', role: 'OPERATOR_SEAT_3', defaultLabel: 'Milon', username: 'Milon' },
];

const LOCAL_CUSTOMERS_KEY = 'petrovault_website_customers_v3';
const LOCAL_TRANSACTIONS_KEY = 'petrovault_website_transactions_v3';
const LOCAL_AUDIT_LOGS_KEY = 'petrovault_website_audit_logs_v3';
const LOCAL_LEDGER_META_KEY = 'petrovault_website_ledger_meta_v3';

interface LocalLedgerMeta {
  version: number;
  updatedAt: string;
  dirty: boolean;
}

function loadLocalLedgerMeta(): LocalLedgerMeta {
  try {
    const raw = localStorage.getItem(LOCAL_LEDGER_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalLedgerMeta>;
      return {
        version: typeof parsed.version === 'number' && parsed.version >= 0 ? parsed.version : 0,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        dirty: Boolean(parsed.dirty),
      };
    }
  } catch {
    // ignore
  }
  return { version: 0, updatedAt: '', dirty: false };
}

function saveLocalLedgerSnapshot(
  nextCustomers: Customer[],
  nextTransactions: CreditTransaction[],
  nextAuditLogs: AuditLog[],
  meta: LocalLedgerMeta
): void {
  try {
    localStorage.setItem(LOCAL_CUSTOMERS_KEY, JSON.stringify(nextCustomers));
    localStorage.setItem(LOCAL_TRANSACTIONS_KEY, JSON.stringify(nextTransactions));
    localStorage.setItem(LOCAL_AUDIT_LOGS_KEY, JSON.stringify(nextAuditLogs));
    localStorage.setItem(LOCAL_LEDGER_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota issues
  }
}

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

function reviveLedgerSnapshot(snap: {
  customers?: Customer[];
  transactions?: CreditTransaction[];
  auditLogs?: AuditLog[];
}): {
  customers: Customer[];
  transactions: CreditTransaction[];
  auditLogs: AuditLog[];
} {
  return {
    customers: (snap.customers || []).map((c) => ({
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

function buildDefaultMainSheet(): {
  version: number;
  updatedAt: string;
  customers: Customer[];
  transactions: CreditTransaction[];
  auditLogs: AuditLog[];
} {
  const snap = mainSheetSnapshot as unknown as {
    synced?: boolean;
    version?: number;
    updatedAt?: string;
    customers?: Customer[];
    transactions?: CreditTransaction[];
    auditLogs?: AuditLog[];
  };
  if (snap?.synced && Array.isArray(snap.customers) && snap.customers.length > 0) {
    return {
      version: typeof snap.version === 'number' && snap.version >= 1 ? snap.version : 1,
      updatedAt: typeof snap.updatedAt === 'string' ? snap.updatedAt : '',
      ...reviveLedgerSnapshot(snap),
    };
  }
  return {
    version: 1,
    updatedAt: '',
    ...buildInitialLedgerFromUploadedSheet(),
  };
}

const DEFAULT_MAIN_SHEET = buildDefaultMainSheet();

function shouldPreferBundledMainSheet(): boolean {
  const localMeta = loadLocalLedgerMeta();
  return !localMeta.dirty && DEFAULT_MAIN_SHEET.version > localMeta.version;
}

function loadStoredCustomers(): Customer[] {
  if (shouldPreferBundledMainSheet()) {
    return DEFAULT_MAIN_SHEET.customers;
  }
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
  if (shouldPreferBundledMainSheet()) {
    return DEFAULT_MAIN_SHEET.transactions;
  }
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
  if (shouldPreferBundledMainSheet()) {
    return DEFAULT_MAIN_SHEET.auditLogs;
  }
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
  // Permanent 3 Operators (public seat names synced live; full credentials fetched only for Admin)
  const [operators, setOperators] = useState<PublicOperatorSeat[]>(DEFAULT_PUBLIC_OPERATORS);
  const [adminEditableOperators, setAdminEditableOperators] = useState<PermanentOperator[]>([]);
  const [publicCustomerCount, setPublicCustomerCount] = useState<number>(
    DEFAULT_MAIN_SHEET.customers.length
  );

  // Portal Session State: null = Login/Home screen, Operator = Credit Ledger, Admin = Admin Panel
  const [activeOperatorSession, setActiveOperatorSession] =
    useState<PublicOperatorSeat | null>(null);
  const [operatorSessionToken, setOperatorSessionToken] = useState<string | null>(null);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);

  // Authoritative Live Ledger State (backed by server SSE + local cache)
  const [customers, setCustomers] = useState<Customer[]>(loadStoredCustomers);
  const [transactions, setTransactions] = useState<CreditTransaction[]>(loadStoredTransactions);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(loadStoredAuditLogs);

  const clientIdRef = useRef<string>(
    `client_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );
  const initialMeta = useMemo(() => loadLocalLedgerMeta(), []);
  const lastAppliedVersionRef = useRef<number>(
    shouldPreferBundledMainSheet() ? DEFAULT_MAIN_SHEET.version : initialMeta.version
  );
  const hasUnsavedChangesRef = useRef<boolean>(initialMeta.dirty);
  const pendingSavesRef = useRef<number>(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const latestLedgerRef = useRef<{
    customers: Customer[];
    transactions: CreditTransaction[];
    auditLogs: AuditLog[];
  }>({ customers, transactions, auditLogs });
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  latestLedgerRef.current = { customers, transactions, auditLogs };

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
  const [isQuickActionsMenuOpen, setIsQuickActionsMenuOpen] = useState(false);
  const quickActionsMenuRef = useRef<HTMLDivElement | null>(null);
  const customerAccountsSectionRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToCustomersRef = useRef<boolean>(false);

  useEffect(() => {
    void hashOwnerPin('1234').then((h) => setDefaultPinHashState(h));
  }, []);

  // Close the 3-line quick actions popup whenever the user touches/clicks outside or presses Escape
  useEffect(() => {
    if (!isQuickActionsMenuOpen) return;

    const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (
        quickActionsMenuRef.current &&
        target &&
        !quickActionsMenuRef.current.contains(target)
      ) {
        setIsQuickActionsMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsQuickActionsMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsidePointer);
    document.addEventListener('touchstart', handleOutsidePointer, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer);
      document.removeEventListener('touchstart', handleOutsidePointer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isQuickActionsMenuOpen]);

  // Smoothly scroll to the Customer Sell-on-Credit Accounts section after switching back to it
  useEffect(() => {
    if (
      shouldScrollToCustomersRef.current &&
      !selectedCustomerId &&
      activeSection === 'CUSTOMERS'
    ) {
      shouldScrollToCustomersRef.current = false;
      window.requestAnimationFrame(() => {
        customerAccountsSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  }, [activeSection, selectedCustomerId]);

  const handleNavigateToCustomerAccounts = useCallback(() => {
    setSelectedCustomerId(null);
    setActiveSection('CUSTOMERS');
    shouldScrollToCustomersRef.current = true;
    window.requestAnimationFrame(() => {
      if (customerAccountsSectionRef.current) {
        customerAccountsSectionRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        shouldScrollToCustomersRef.current = false;
      }
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastBanner(msg);
    window.setTimeout(() => {
      setToastBanner((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  // Fetch live public operator names and account count on initial mount
  useEffect(() => {
    let active = true;
    void fetch('/api/operators/public', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            ok?: boolean;
            operators?: PublicOperatorSeat[];
            totalCustomersCount?: number;
          } | null
        ) => {
          if (!active || !data?.ok) return;
          if (Array.isArray(data.operators) && data.operators.length === 3) {
            setOperators(data.operators);
          }
          if (typeof data.totalCustomersCount === 'number' && data.totalCustomersCount > 0) {
            setPublicCustomerCount(data.totalCustomersCount);
          }
        }
      )
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep public customer count synced cleanly with current state
  useEffect(() => {
    setPublicCustomerCount(customers.length);
  }, [customers.length]);

  // Push a ledger snapshot to the authoritative server DB with automatic retries
  const pushSnapshotToServer = useCallback(
    async (
      token: string,
      snapshot: {
        customers: Customer[];
        transactions: CreditTransaction[];
        auditLogs: AuditLog[];
      },
      clientVersion: number
    ): Promise<boolean> => {
      const retryDelays = [0, 600, 1800];
      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        if (retryDelays[attempt] > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
        }
        try {
          const res = await fetch('/api/ledger/save', {
            method: 'POST',
            cache: 'no-store',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              clientId: clientIdRef.current,
              clientVersion,
              customers: snapshot.customers,
              transactions: snapshot.transactions,
              auditLogs: snapshot.auditLogs,
            }),
          });

          if (res.status === 401) {
            hasUnsavedChangesRef.current = true;
            saveLocalLedgerSnapshot(snapshot.customers, snapshot.transactions, snapshot.auditLogs, {
              version: clientVersion,
              updatedAt: new Date().toISOString(),
              dirty: true,
            });
            showToast(
              'Session expired before saving to live DB. Sign in again to automatically sync your latest update.'
            );
            return false;
          }

          if (!res.ok) {
            continue;
          }

          const data = (await res.json()) as {
            ok?: boolean;
            version?: number;
            updatedAt?: string;
          };
          if (data.ok && typeof data.version === 'number') {
            lastAppliedVersionRef.current = Math.max(
              lastAppliedVersionRef.current,
              data.version
            );
            hasUnsavedChangesRef.current = false;
            saveLocalLedgerSnapshot(snapshot.customers, snapshot.transactions, snapshot.auditLogs, {
              version: lastAppliedVersionRef.current,
              updatedAt: data.updatedAt || new Date().toISOString(),
              dirty: false,
            });
            return true;
          }
        } catch {
          // transient network error — retry
        }
      }

      hasUnsavedChangesRef.current = true;
      saveLocalLedgerSnapshot(snapshot.customers, snapshot.transactions, snapshot.auditLogs, {
        version: clientVersion,
        updatedAt: new Date().toISOString(),
        dirty: true,
      });
      showToast(
        'Saved locally on this device — live server sync will finish automatically on reconnect.'
      );
      return false;
    },
    [showToast]
  );

  // Apply authoritative ledger snapshot received from server (initial load or real-time SSE push)
  const applyRemoteLedgerSnapshot = useCallback(
    (
      payload: {
        version?: number;
        updatedAt?: string;
        clientId?: string;
        updatedBy?: string;
        customers?: Customer[];
        transactions?: CreditTransaction[];
        auditLogs?: AuditLog[];
      },
      isLiveUpdate: boolean,
      tokenForReconcile?: string | null
    ) => {
      if (!Array.isArray(payload.customers)) return;
      const incomingVersion = typeof payload.version === 'number' ? payload.version : 0;

      // Never let an initial fetch / SSE reconnect overwrite an active in-flight local save
      if (!isLiveUpdate && pendingSavesRef.current > 0) {
        return;
      }

      // If this browser has uncommitted edits OR holds a newer confirmed sheet than a cold-started server,
      // re-upload our newer final sheet to the server instead of ever resetting back to old data.
      if (
        !isLiveUpdate &&
        tokenForReconcile &&
        (hasUnsavedChangesRef.current ||
          (lastAppliedVersionRef.current > 0 && incomingVersion < lastAppliedVersionRef.current))
      ) {
        const localSnap = latestLedgerRef.current;
        const targetVersion = Math.max(lastAppliedVersionRef.current, incomingVersion);
        pendingSavesRef.current += 1;
        saveQueueRef.current = saveQueueRef.current
          .then(async () => {
            await pushSnapshotToServer(tokenForReconcile, localSnap, targetVersion);
          })
          .finally(() => {
            pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
          });
        return;
      }

      // Ignore out-of-order stale payloads or unchanged versions on live checks
      if (incomingVersion > 0 && incomingVersion < lastAppliedVersionRef.current) {
        return;
      }
      if (isLiveUpdate && incomingVersion <= lastAppliedVersionRef.current) {
        return;
      }
      if (
        isLiveUpdate &&
        payload.clientId &&
        payload.clientId === clientIdRef.current &&
        incomingVersion <= lastAppliedVersionRef.current
      ) {
        return;
      }

      if (incomingVersion > lastAppliedVersionRef.current) {
        lastAppliedVersionRef.current = incomingVersion;
      }

      const revived = reviveLedgerSnapshot(payload);
      hasUnsavedChangesRef.current = false;
      setCustomers(revived.customers);
      setTransactions(revived.transactions);
      setAuditLogs(revived.auditLogs);
      saveLocalLedgerSnapshot(revived.customers, revived.transactions, revived.auditLogs, {
        version: lastAppliedVersionRef.current,
        updatedAt: payload.updatedAt || new Date().toISOString(),
        dirty: false,
      });

      if (isLiveUpdate && payload.clientId !== clientIdRef.current) {
        showToast(
          `Live update synced${payload.updatedBy ? ` from ${payload.updatedBy}` : ''}.`
        );
      }
    },
    [pushSnapshotToServer, showToast]
  );

  // Pull latest authoritative ledger from server + subscribe to live SSE stream on login
  const activeSessionToken = operatorSessionToken || adminSessionToken;

  const fetchLatestLedgerFromServer = useCallback(
    async (token: string, onlyIfChanged = false) => {
      try {
        const sinceQuery =
          onlyIfChanged && lastAppliedVersionRef.current > 0
            ? `?sinceVersion=${encodeURIComponent(String(lastAppliedVersionRef.current))}`
            : '';
        const res = await fetch(`/api/ledger${sinceQuery}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          unchanged?: boolean;
          ledger?: {
            version?: number;
            updatedAt?: string;
            updatedBy?: string;
            clientId?: string;
            customers?: Customer[];
            transactions?: CreditTransaction[];
            auditLogs?: AuditLog[];
          };
        };
        if (data.unchanged) return;
        if (data.ok && data.ledger && Array.isArray(data.ledger.customers)) {
          applyRemoteLedgerSnapshot(data.ledger, onlyIfChanged, token);
        }
      } catch {
        // ignore network hiccup; live sync will retry automatically
      }
    },
    [applyRemoteLedgerSnapshot]
  );

  useEffect(() => {
    if (!activeSessionToken) return;

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let lastFocusCheckAt = 0;
    let retryDelayMs = 1000;

    // Immediate initial pull of authoritative server state
    void fetchLatestLedgerFromServer(activeSessionToken, false);

    const refreshPublicOperators = async () => {
      try {
        const res = await fetch('/api/operators/public', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ok?: boolean;
          operators?: PublicOperatorSeat[];
        };
        if (data.ok && Array.isArray(data.operators) && data.operators.length === 3) {
          const incomingOps = data.operators;
          setOperators((prev) => {
            const changed =
              prev.length !== incomingOps.length ||
              prev.some((p, i) => p.username !== incomingOps[i].username);
            return changed ? incomingOps : prev;
          });
          setActiveOperatorSession((prev) => {
            if (!prev) return null;
            const matched = incomingOps.find((o) => o.seatId === prev.seatId);
            return matched && matched.username !== prev.username ? matched : prev;
          });
        }
      } catch {
        // ignore transient refresh failure
      }
    };

    const checkForRemoteChanges = () => {
      if (cancelled || document.hidden || pendingSavesRef.current > 0) return;
      void fetchLatestLedgerFromServer(activeSessionToken, true);
    };

    const handleVisibilityOrFocus = () => {
      if (cancelled || document.hidden) return;
      const now = Date.now();
      if (now - lastFocusCheckAt < 5000) return;
      lastFocusCheckAt = now;
      checkForRemoteChanges();
      void refreshPublicOperators();
    };

    const startChangeOnlySync = (intervalMs: number) => {
      if (cancelled) return;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      const safeInterval = Math.max(15000, Math.min(intervalMs, 60000));
      pollTimer = window.setInterval(checkForRemoteChanges, safeInterval);
      window.addEventListener('focus', handleVisibilityOrFocus);
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    };

    const connectStream = async () => {
      if (cancelled) return;
      try {
        const ticketRes = await fetch('/api/ledger/stream-ticket', {
          method: 'POST',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${activeSessionToken}` },
        });
        if (!ticketRes.ok || cancelled) {
          throw new Error('Ticket request failed');
        }
        const ticketData = (await ticketRes.json()) as {
          ok?: boolean;
          mode?: 'sse' | 'poll';
          pollIntervalMs?: number;
          ticket?: string;
        };

        // Serverless deployments (e.g. Netlify Functions) sync immediately on every edit
        // and only pull remote updates when another operator's version actually increases.
        if (ticketData.ok && ticketData.mode === 'poll') {
          startChangeOnlySync(ticketData.pollIntervalMs || 15000);
          return;
        }

        if (!ticketData.ok || !ticketData.ticket || cancelled) {
          throw new Error('Invalid stream ticket');
        }

        const es = new EventSource(
          `/api/ledger/stream?ticket=${encodeURIComponent(ticketData.ticket)}`
        );
        eventSource = es;

        es.addEventListener('ledger:init', (evt) => {
          retryDelayMs = 1000;
          try {
            const parsed = JSON.parse((evt as MessageEvent<string>).data);
            applyRemoteLedgerSnapshot(parsed, false, activeSessionToken);
          } catch {
            // ignore malformed event
          }
        });

        es.addEventListener('ledger:updated', (evt) => {
          retryDelayMs = 1000;
          try {
            const parsed = JSON.parse((evt as MessageEvent<string>).data);
            applyRemoteLedgerSnapshot(parsed, true, activeSessionToken);
          } catch {
            // ignore malformed event
          }
        });

        es.addEventListener('operators:updated', (evt) => {
          try {
            const parsed = JSON.parse((evt as MessageEvent<string>).data) as {
              operators?: PublicOperatorSeat[];
            };
            if (Array.isArray(parsed.operators) && parsed.operators.length === 3) {
              setOperators(parsed.operators);
              setActiveOperatorSession((prev) =>
                prev ? parsed.operators?.find((o) => o.seatId === prev.seatId) || prev : null
              );
            }
          } catch {
            // ignore
          }
        });

        es.onerror = () => {
          es.close();
          if (cancelled) return;
          reconnectTimer = window.setTimeout(() => {
            retryDelayMs = Math.min(retryDelayMs * 2, 15000);
            void connectStream();
          }, retryDelayMs);
        };
      } catch {
        if (cancelled) return;
        reconnectTimer = window.setTimeout(() => {
          retryDelayMs = Math.min(retryDelayMs * 2, 15000);
          void connectStream();
        }, retryDelayMs);
      }
    };

    void connectStream();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      eventSource?.close();
    };
  }, [activeSessionToken, applyRemoteLedgerSnapshot, fetchLatestLedgerFromServer]);

  // Explicit Server-Authoritative Commit helper: saves sequentially to main DB & broadcasts live everywhere
  const commitLedgerChange = useCallback(
    (
      nextCustomers: Customer[],
      nextTransactions: CreditTransaction[],
      nextAuditLogs: AuditLog[]
    ) => {
      const nextLocalVersion = lastAppliedVersionRef.current + 1;
      lastAppliedVersionRef.current = nextLocalVersion;
      hasUnsavedChangesRef.current = true;
      latestLedgerRef.current = {
        customers: nextCustomers,
        transactions: nextTransactions,
        auditLogs: nextAuditLogs,
      };

      setCustomers(nextCustomers);
      setTransactions(nextTransactions);
      setAuditLogs(nextAuditLogs);
      saveLocalLedgerSnapshot(nextCustomers, nextTransactions, nextAuditLogs, {
        version: nextLocalVersion,
        updatedAt: new Date().toISOString(),
        dirty: true,
      });

      const token = operatorSessionToken || adminSessionToken;
      if (!token) return;

      pendingSavesRef.current += 1;
      const snapshotToSave = {
        customers: nextCustomers,
        transactions: nextTransactions,
        auditLogs: nextAuditLogs,
      };
      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          await pushSnapshotToServer(token, snapshotToSave, nextLocalVersion);
        })
        .finally(() => {
          pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        });
    },
    [operatorSessionToken, adminSessionToken, pushSnapshotToServer]
  );

  // Safe Operator Switch / Logout: flushes any in-flight save to main DB before clearing session
  const handleOperatorLogout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await saveQueueRef.current;
    } finally {
      setIsLoggingOut(false);
      setActiveOperatorSession(null);
      setOperatorSessionToken(null);
      setSelectedCustomerId(null);
    }
  }, []);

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
      op1Password: '',
      op2Username: operators[1]?.username || 'Malek',
      op2Password: '',
      op3Username: operators[2]?.username || 'Milon',
      op3Password: '',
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

  // Admin Saves Updated Usernames & Passwords Live on the Server
  const handleAdminSaveOperators = async (updatedOps: PermanentOperator[]) => {
    if (!adminSessionToken) {
      throw new Error('Admin session expired. Please sign in again.');
    }
    const res = await fetch('/api/admin/operators', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSessionToken}`,
      },
      body: JSON.stringify({ operators: updatedOps }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      operators?: PermanentOperator[];
      error?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to save operator credentials.');
    }
    const saved = data.operators || updatedOps;
    setAdminEditableOperators(saved);
    const publicSeats: PublicOperatorSeat[] = saved.map(
      ({ seatId, role, defaultLabel, username }) => ({
        seatId,
        role,
        defaultLabel,
        username,
      })
    );
    setOperators(publicSeats);
    setActiveOperatorSession((prev) =>
      prev ? publicSeats.find((o) => o.seatId === prev.seatId) || prev : null
    );
    showToast(
      `Admin updated permanent operators live: ${saved.map((o) => o.username).join(', ')}`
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

      const nextCustomers = customers.map((c) =>
        c.id === existingCustomer.id ? updatedCustomer : c
      );
      const nextLogs: AuditLog[] = [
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
        ...auditLogs,
      ];
      commitLedgerChange(nextCustomers, nextTxs, nextLogs);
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

    const nextCustomers = [newCustomer, ...customers];
    const nextTxs = data.openingCreditAmount > 0 ? [newTx, ...transactions] : transactions;
    const nextLogs: AuditLog[] = [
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
      ...auditLogs,
    ];
    commitLedgerChange(nextCustomers, nextTxs, nextLogs);
    showToast(
      `Customer "${data.name}" added with ${formatSouthAsianCurrency(
        data.openingCreditAmount
      )} credit.`
    );
  };

  // 2. Issue Credit (Immediate — Live Synced Everywhere!)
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

    const nextCustomers = customers.map((c) =>
      c.id === data.customer.id ? updatedCustomer : c
    );
    const nextLogs: AuditLog[] = [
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
      ...auditLogs,
    ];
    commitLedgerChange(nextCustomers, nextTxs, nextLogs);
    showToast(
      `Issued ${formatSouthAsianCurrency(data.amount)} credit to ${
        data.customer.name
      }. New Due: ${formatSouthAsianCurrency(updatedCustomer.outstandingBalance)}.`
    );
  };

  // 3. Receive Credit Payment (Immediate — Live Synced Everywhere!)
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

    const nextCustomers = customers.map((c) =>
      c.id === data.customer.id ? updatedCustomer : c
    );
    const nextLogs: AuditLog[] = [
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
      ...auditLogs,
    ];
    commitLedgerChange(nextCustomers, nextTxs, nextLogs);
    showToast(
      `Payment of ${formatSouthAsianCurrency(data.amount)} recorded for ${
        data.customer.name
      }. Remaining Due: ${formatSouthAsianCurrency(updatedCustomer.outstandingBalance)}.`
    );
  };

  // 4. Update Transaction Status / Due Date (Immediate — Live Synced Everywhere!)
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

    const nextCustomers = customers.map((c) =>
      c.id === customer.id ? updatedCustomer : c
    );
    const nextLogs: AuditLog[] = [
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
      ...auditLogs,
    ];
    commitLedgerChange(nextCustomers, nextTxs, nextLogs);
    showToast(`Slip ${tx.voucherNo} marked ${newStatus}. Total balance updated.`);
  };

  // 5. Update Customer Due Date & Credit Limit (Immediate — Live Synced Everywhere!)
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

    const nextCustomers = customers.map((c) =>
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
    );
    const nextLogs: AuditLog[] = [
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
      ...auditLogs,
    ];
    commitLedgerChange(nextCustomers, transactions, nextLogs);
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

        let amountDelta = 0;
        let newCustBalance = 0;
        let nextCustomers = customers;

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

          nextCustomers = customers.map((c) =>
            c.id === customer.id ? updatedCustomer : c
          );
        }

        const nextLogs: AuditLog[] = [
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
          ...auditLogs,
        ];

        commitLedgerChange(nextCustomers, remainingTxs, nextLogs);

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
        const nextCustomers = customers.filter((c) => c.id !== customer.id);
        const nextTxs = transactions.filter((tx) => tx.customerId !== customer.id);
        if (selectedCustomerId === customer.id) {
          setSelectedCustomerId(null);
        }
        const nextLogs: AuditLog[] = [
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
          ...auditLogs,
        ];
        commitLedgerChange(nextCustomers, nextTxs, nextLogs);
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

    const nextCustomers = customers.map((c) =>
      c.id === customer.id
        ? {
            ...c,
            name: cleanedName,
            updatedByName: currentOperatorName,
            updatedAt: nowTs,
          }
        : c
    );

    const nextTxs = transactions.map((tx) =>
      tx.customerId === customer.id
        ? {
            ...tx,
            customerName: cleanedName,
            updatedAt: nowTs,
          }
        : tx
    );

    const nextLogs: AuditLog[] = [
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
      ...auditLogs.map((log) =>
        log.customerId === customer.id ? { ...log, customerName: cleanedName } : log
      ),
    ];

    commitLedgerChange(nextCustomers, nextTxs, nextLogs);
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
    <div className="min-h-screen bg-[#87CEFA] text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-sky-200 bg-white/95 backdrop-blur-sm sticky top-0 z-30 shadow-xs">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setSelectedCustomerId(null);
            setActiveSection('LEDGER');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          RohimaVault
        </a>

        {/* Zone 2: Concise single-line text navigation links */}
        {activeOperatorSession ? (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#ledger"
              onClick={(e) => {
                e.preventDefault();
                setSelectedCustomerId(null);
                setActiveSection('LEDGER');
              }}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'LEDGER' && !selectedCustomerId
                  ? 'text-slate-950 underline underline-offset-8 decoration-amber-500 decoration-2'
                  : ''
              }`}
            >
              Credit Ledger
            </a>
            <a
              href="#customers"
              onClick={(e) => {
                e.preventDefault();
                handleNavigateToCustomerAccounts();
              }}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'CUSTOMERS' || Boolean(selectedCustomerId)
                  ? 'text-slate-950 underline underline-offset-8 decoration-amber-500 decoration-2'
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
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'AUDIT'
                  ? 'text-slate-950 underline underline-offset-8 decoration-amber-500 decoration-2'
                  : ''
              }`}
            >
              Accountability Log
            </a>
          </nav>
        ) : (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">
              Operators: {operators.map((o) => o.username).join(' · ')}
            </span>
          </nav>
        )}

        {/* Zone 3: 3-line Quick Actions Menu for Active Operator */}
        <div className="flex items-center gap-3 shrink-0">
          {activeOperatorSession ? (
            <div ref={quickActionsMenuRef} className="relative">
              <button
                type="button"
                aria-label="Open quick actions menu"
                aria-expanded={isQuickActionsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsQuickActionsMenuOpen((prev) => !prev)}
                className="p-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors inline-flex items-center justify-center"
              >
                <Menu className="w-5 h-5" />
              </button>

              {isQuickActionsMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 z-50 space-y-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsQuickActionsMenuOpen(false);
                      handleExportWebsiteSheetCsv();
                    }}
                    className="w-full py-2.5 px-3 rounded-lg hover:bg-slate-100 text-slate-700 hover:text-slate-950 text-xs font-medium inline-flex items-center gap-2.5 transition-colors text-left"
                  >
                    <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Download Sheet (CSV)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsQuickActionsMenuOpen(false);
                      setIsNewCustomerOpen(true);
                    }}
                    className="w-full py-2.5 px-3 rounded-lg hover:bg-slate-100 text-slate-700 hover:text-slate-950 text-xs font-medium inline-flex items-center gap-2.5 transition-colors text-left"
                  >
                    <UserPlus className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Add a New Customer</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={customers.length === 0}
                    onClick={() => {
                      setIsQuickActionsMenuOpen(false);
                      setModalCustomerContext(selectedCustomer);
                      setIsReceivePaymentOpen(true);
                    }}
                    className="w-full py-2.5 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-800 hover:text-emerald-950 text-xs font-semibold inline-flex items-center gap-2.5 transition-colors text-left"
                  >
                    <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Receive Payment</span>
                  </button>

                  <div className="my-1 border-t border-slate-200" />

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoggingOut}
                    onClick={() => {
                      setIsQuickActionsMenuOpen(false);
                      void handleOperatorLogout();
                    }}
                    className="w-full py-2.5 px-3 rounded-lg hover:bg-slate-100 disabled:opacity-50 text-slate-700 hover:text-slate-950 text-xs font-medium inline-flex items-center gap-2.5 transition-colors text-left"
                  >
                    <LogOut className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>{isLoggingOut ? 'Saving...' : 'Switch Operator / Admin'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : adminSessionToken ? (
            <button
              type="button"
              onClick={() => setAdminSessionToken(null)}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Switch to Operator Login
            </button>
          ) : (
            <span className="text-xs font-mono font-medium text-emerald-700">
              Website Storage Active
            </span>
          )}
        </div>
      </header>

      {/* Toast Notification Banner */}
      {toastBanner && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 text-xs text-emerald-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{toastBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastBanner(null)}
            className="text-emerald-700 hover:text-emerald-950 font-semibold"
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
            operators={adminEditableOperators}
            onSaveOperators={handleAdminSaveOperators}
            onLogoutAdmin={() => {
              setAdminSessionToken(null);
              setAdminEditableOperators([]);
            }}
          />
        ) : !activeOperatorSession ? (
          /* Home / Login Portal: Two Options — Operator (Pranta, Malek, Milon) vs Admin (Password) */
          <LoginHomePortal
            operators={operators}
            totalCustomersCount={publicCustomerCount}
            onOperatorAuthenticated={(op, token) => {
              setActiveOperatorSession(op);
              setOperatorSessionToken(token);
              showToast(`Logged in as Permanent Operator: ${op.username}`);
            }}
            onAdminAuthenticated={(token, serverOps) => {
              setAdminSessionToken(token);
              if (Array.isArray(serverOps) && serverOps.length === 3) {
                setAdminEditableOperators(serverOps);
              } else {
                void fetch('/api/admin/operators', {
                  headers: { Authorization: `Bearer ${token}` },
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d: { ok?: boolean; operators?: PermanentOperator[] } | null) => {
                    if (d?.ok && Array.isArray(d.operators)) {
                      setAdminEditableOperators(d.operators);
                    }
                  })
                  .catch(() => {
                    // ignore
                  });
              }
              showToast('Admin session authenticated.');
            }}
          />
        ) : (
          /* Authenticated Permanent Operator Workspace (Pranta, Malek, or Milon) */
          <div className="space-y-6">
            {/* Workspace Active Operator Strip */}
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-sky-900/15">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-800">
                <span>
                  Active Operator:{' '}
                  <strong className="text-slate-950">{currentOperatorName}</strong>
                </span>
              </div>
            </div>

            {/* Dominant Real-Time Master Credit Balance Anchor */}
            <section className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5 space-y-1.5 lg:border-r lg:border-slate-200 lg:pr-6">
                  <div className="text-xs font-medium text-slate-600">
                    Total Station Sell-on-Credit Outstanding Balance
                  </div>
                  <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-amber-700 tracking-tight">
                    {formatSouthAsianCurrency(totalOutstandingBalance)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums pt-0.5">
                    <span className="text-slate-900 font-semibold">
                      {formatLakhShorthand(totalOutstandingBalance)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Stored on website across {customers.length} credit accounts</span>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div>
                    <div className="text-xs text-slate-500">Cumulative Credit Issued</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {formatSouthAsianCurrency(totalCreditIssuedAllTime)}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatLakhShorthand(totalCreditIssuedAllTime)} total credit
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Total Credit Settled</div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700 mt-1">
                      {formatSouthAsianCurrency(totalPaymentsCollectedAllTime)}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {formatLakhShorthand(totalPaymentsCollectedAllTime)} recovered
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-500">Active / Overdue Accounts</div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-1 ${
                        overdueCustomersCount > 0 ? 'text-red-600' : 'text-slate-900'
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
            <div className="flex md:hidden items-center gap-1 p-1 bg-white border border-sky-200 rounded-lg overflow-x-auto shadow-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId(null);
                  setActiveSection('LEDGER');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeSection === 'LEDGER' && !selectedCustomerId
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Credit Ledger
              </button>
              <button
                type="button"
                onClick={() => {
                  handleNavigateToCustomerAccounts();
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeSection === 'CUSTOMERS' || Boolean(selectedCustomerId)
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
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
                    : 'text-slate-600 hover:text-slate-900'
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
              <section className="bg-white border border-sky-200/90 shadow-sm rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Accountability &amp; Activity Log
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Every credit issue, payment receipt, status update, and PIN-verified deletion
                      across the 3 permanent operators ({operators.map((o) => o.username).join(', ')}
                      ) is logged with a timestamp.
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                    Total Logged Events: {auditLogs.length}
                  </div>
                </div>

                {auditLogs.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <p className="text-sm text-slate-600">No accountability logs recorded yet.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-600 bg-slate-50">
                          <th className="py-3 px-4 font-medium">Timestamp</th>
                          <th className="py-3 px-4 font-medium">Operator</th>
                          <th className="py-3 px-4 font-medium">Action Type</th>
                          <th className="py-3 px-4 font-medium">Customer</th>
                          <th className="py-3 px-4 font-medium">Action Details</th>
                          <th className="py-3 px-4 font-medium text-right">Balance Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 text-xs">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-sky-50/50 transition-colors">
                            <td className="py-3 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatTimestamp(log.createdAt)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-medium text-slate-900">{log.performedByName}</div>
                              <div className="text-slate-500 font-mono">{log.performedByRole}</div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-700">
                              {log.actionType}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                              {log.customerName || 'Station Ledger'}
                            </td>
                            <td className="py-3 px-4 text-slate-700 max-w-md">
                              {log.description}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                              {log.amountDelta === 0 ? (
                                <span className="text-slate-400">0</span>
                              ) : (
                                <span
                                  className={
                                    log.amountDelta > 0 ? 'text-amber-700' : 'text-emerald-700'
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
                <div
                  ref={customerAccountsSectionRef}
                  id="customer-sell-on-credit"
                  className="lg:col-span-8 bg-white border border-sky-200/90 shadow-sm rounded-xl overflow-hidden scroll-mt-20"
                >
                  <div className="p-5 border-b border-slate-200 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900">
                          Customer Sell-on-Credit Accounts ({filteredCustomers.length})
                        </h2>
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
                          className="py-2 px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-amber-600" />
                          <span>Add a New Customer</span>
                        </button>
                      </div>
                    </div>

                    {/* Search & Status Filter Bar */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search customer name (e.g., মারুফ, প্রান্ত, ৪৪৬৮)..."
                          className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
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
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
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
                        <p className="text-sm font-medium text-slate-800">
                          No customer accounts match your current filter
                        </p>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                          Try clearing your search query or add a new customer.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-600 bg-slate-50">
                            <th className="py-3 px-4 font-medium">Customer &amp; Vehicle</th>
                            <th className="py-3 px-4 font-medium">Standing</th>
                            <th className="py-3 px-4 font-medium text-right">Credit Issued</th>
                            <th className="py-3 px-4 font-medium text-right">Pending Due</th>
                            <th className="py-3 px-4 font-medium">Last Updated</th>
                            <th className="py-3 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 text-xs">
                          {filteredCustomers.map((cust) => {
                            const isOverdue =
                              cust.outstandingBalance > 0 &&
                              (cust.status === 'OVERDUE' || isDateOverdue(cust.nextDueDate));

                            return (
                              <tr
                                key={cust.id}
                                onClick={() => setSelectedCustomerId(cust.id)}
                                className="hover:bg-sky-50/60 transition-colors cursor-pointer group"
                              >
                                <td className="py-3.5 px-4 align-top">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900 group-hover:text-amber-700 transition-colors">
                                      {cust.name}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingNameCustomer(cust);
                                      }}
                                      className="p-1 rounded text-slate-400 hover:text-amber-700 hover:bg-amber-50 transition-colors"
                                      title="Edit Customer Name (PIN required)"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  </div>
                                  {cust.vehicleNumbers && (
                                    <div className="text-slate-500 font-mono text-[11px] mt-0.5 truncate max-w-[200px]">
                                      {cust.vehicleNumbers}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1 font-medium">
                                    {cust.outstandingBalance <= 0 ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span className="text-emerald-700">Settled</span>
                                      </>
                                    ) : isOverdue ? (
                                      <>
                                        <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                                        <span className="text-red-700">Overdue</span>
                                      </>
                                    ) : (
                                      <>
                                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                                        <span className="text-amber-700">Active Due</span>
                                      </>
                                    )}
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  <div>{formatSouthAsianCurrency(cust.totalCreditIssued)}</div>
                                  {cust.totalPaid > 0 && (
                                    <div className="text-emerald-700 text-[11px]">
                                      Paid: {formatSouthAsianCurrency(cust.totalPaid)}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3.5 px-4 align-top text-right font-mono font-bold tabular-nums whitespace-nowrap">
                                  <div
                                    className={
                                      cust.outstandingBalance > 0
                                        ? 'text-amber-700 text-sm'
                                        : 'text-emerald-700'
                                    }
                                  >
                                    {formatSouthAsianCurrency(cust.outstandingBalance)}
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 align-top">
                                  <div className="text-slate-800 font-medium">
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
                                      className="py-1.5 px-2.5 rounded-md bg-amber-50 border border-amber-300 hover:bg-amber-500 hover:border-amber-500 hover:text-slate-950 text-amber-800 inline-flex items-center gap-1 text-xs font-semibold transition-colors"
                                      title="Issue Credit to this customer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Credit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedCustomerId(cust.id)}
                                      className="py-1.5 px-2.5 rounded-md border border-slate-300 bg-white hover:border-amber-500 hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                                    >
                                      <span>Open</span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRequestDeleteCustomer(cust)}
                                      className="p-1.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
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
                  <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-5 space-y-4">
                    <div className="border-b border-slate-200 pb-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Recent Credit &amp; Payment Entries
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Click any customer name or transaction to open their profile, or click{' '}
                        <span className="text-red-600 font-medium">Delete</span> (PIN required) to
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
                            className="p-3 rounded-lg bg-slate-50 border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors group"
                            title={`Open ${tx.customerName}'s profile`}
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenCustomerFromTransaction(tx);
                                }}
                                className="font-semibold text-slate-900 group-hover:text-amber-700 hover:underline inline-flex items-center gap-1 truncate text-left transition-colors"
                              >
                                <span className="truncate">{tx.customerName}</span>
                                <ArrowUpRight className="w-3 h-3 text-amber-600 shrink-0 opacity-75 group-hover:opacity-100" />
                              </button>
                              <div className="text-slate-600 font-mono text-[11px] mt-0.5">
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
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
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
                                className="py-1.5 px-2.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                                title="Delete this entry (PIN required)"
                              >
                                <Trash2 className="w-3 h-3 text-red-600" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Live Accountability Log Card */}
                  <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Live Accountability Feed
                        </h3>
                        <p className="text-xs text-slate-500">
                          Who changed or deleted what &amp; when
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('AUDIT')}
                        className="text-xs text-amber-700 hover:underline font-medium"
                      >
                        View All
                      </button>
                    </div>

                    {auditLogs.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">
                        No changes logged yet.
                      </p>
                    ) : (
                      <div className="space-y-3 divide-y divide-slate-200/80">
                        {auditLogs.slice(0, 6).map((log) => (
                          <div key={log.id} className="pt-3 first:pt-0 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {log.performedByName}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatTimestamp(log.createdAt)}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">{log.description}</p>
                            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono pt-0.5">
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <KeyRound className="w-3 h-3" />
                                <span>{log.actionType}</span>
                              </span>
                              {log.amountDelta !== 0 && (
                                <span
                                  className={`font-semibold tabular-nums ${
                                    log.amountDelta > 0 ? 'text-amber-700' : 'text-emerald-700'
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
