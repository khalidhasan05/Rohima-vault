import { Timestamp } from 'firebase/firestore';
import { AuditLog, CreditTransaction, Customer } from '../types';

export interface SheetCreditRow {
  id: string;
  name: string;
  due: number;
  category: 'Car' | 'Bike' | 'Heavy Vehicle' | 'Cash';
  vehicleNumber: string;
  voucherNo: string;
}

/**
 * Exact 36 customer sell-on-credit entries from the uploaded sheet
 * (/public/assets/aistudio/____________c3fcd5f7)
 * Total Pending Due = ৳ 2,99,519 (৳299,519)
 */
export const UPLOADED_SHEET_ROWS: SheetCreditRow[] = [
  { id: 'cust_sheet_01', name: 'ইমরান', due: 800, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2001' },
  { id: 'cust_sheet_02', name: 'স্বপন', due: 1000, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2002' },
  { id: 'cust_sheet_03', name: 'কবির ভাই', due: 5782, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2003' },
  { id: 'cust_sheet_04', name: 'প্রণব বাবু', due: 5030, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2004' },
  { id: 'cust_sheet_05', name: 'প্রান্ত', due: 16900, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2005' },
  { id: 'cust_sheet_06', name: 'মিলন ভাই', due: 16550, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2006' },
  { id: 'cust_sheet_07', name: 'মিশকাত', due: 3885, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2007' },
  { id: 'cust_sheet_08', name: 'শরীফ', due: 5500, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2008' },
  { id: 'cust_sheet_09', name: 'টুটুল', due: 3100, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2009' },
  { id: 'cust_sheet_10', name: 'হাসিব', due: 11910, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2010' },
  { id: 'cust_sheet_11', name: 'কামরুল', due: 6900, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2011' },
  { id: 'cust_sheet_12', name: '৪৪৬৮ গাড়ি', due: 1000, category: 'Car', vehicleNumber: '৪৪৬৮ গাড়ি', voucherNo: 'SLIP-2012' },
  { id: 'cust_sheet_13', name: 'আমির', due: 60, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2013' },
  { id: 'cust_sheet_14', name: 'গিয়াস', due: 4000, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2014' },
  { id: 'cust_sheet_15', name: 'বিল্লাল', due: 2000, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2015' },
  { id: 'cust_sheet_16', name: 'আরিফ', due: 2100, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2016' },
  { id: 'cust_sheet_17', name: 'Missing Car Number', due: 4000, category: 'Car', vehicleNumber: 'Missing Car Number', voucherNo: 'SLIP-2017' },
  { id: 'cust_sheet_18', name: '৯৩৭৯', due: 1500, category: 'Car', vehicleNumber: '৯৩৭৯', voucherNo: 'SLIP-2018' },
  { id: 'cust_sheet_19', name: '৫২২২ গাড়ি', due: 6750, category: 'Car', vehicleNumber: '৫২২২ গাড়ি', voucherNo: 'SLIP-2019' },
  { id: 'cust_sheet_20', name: '৯৫৭৫ গাড়ি', due: 3600, category: 'Car', vehicleNumber: '৯৫৭৫ গাড়ি', voucherNo: 'SLIP-2020' },
  { id: 'cust_sheet_21', name: '১৮৩ গাড়ি', due: 1050, category: 'Car', vehicleNumber: '১৮৩ গাড়ি', voucherNo: 'SLIP-2021' },
  { id: 'cust_sheet_22', name: '৪৪০৯ গাড়ি', due: 5000, category: 'Car', vehicleNumber: '৪৪০৯ গাড়ি', voucherNo: 'SLIP-2022' },
  { id: 'cust_sheet_23', name: '১৬৯৬ গাড়ি', due: 1300, category: 'Car', vehicleNumber: '১৬৯৬ গাড়ি', voucherNo: 'SLIP-2023' },
  { id: 'cust_sheet_24', name: 'মারুফ', due: 33060, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2024' },
  { id: 'cust_sheet_25', name: 'বসাার', due: 53865, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2025' },
  { id: 'cust_sheet_26', name: 'জলিল', due: 6000, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2026' },
  { id: 'cust_sheet_27', name: 'আহাদ', due: 4430, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2027' },
  { id: 'cust_sheet_28', name: 'চৌধুরী', due: 45022, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2028' },
  { id: 'cust_sheet_29', name: 'আকুব্বর', due: 26275, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2029' },
  { id: 'cust_sheet_30', name: 'মনির', due: 500, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2030' },
  { id: 'cust_sheet_31', name: 'আনিস', due: 1800, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2031' },
  { id: 'cust_sheet_32', name: 'রানা', due: 9450, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2032' },
  { id: 'cust_sheet_33', name: 'স্বুভাষ', due: 500, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2033' },
  { id: 'cust_sheet_34', name: 'ফারুক', due: 3300, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2034' },
  { id: 'cust_sheet_35', name: 'এরসাদ', due: 5100, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2035' },
  { id: 'cust_sheet_36', name: 'স্বপন (৳500)', due: 500, category: 'Car', vehicleNumber: '', voucherNo: 'SLIP-2036' },
];

export const UPLOADED_SHEET_TOTAL_DUE = UPLOADED_SHEET_ROWS.reduce(
  (sum, r) => sum + r.due,
  0
); // 299519

export function buildInitialLedgerFromUploadedSheet(
  authorizedEmails: string[] = ['khalidhasanpranta05@gmail.com'],
  operatorName = 'Pranta',
  operatorEmail = 'khalidhasanpranta05@gmail.com'
): {
  customers: Customer[];
  transactions: CreditTransaction[];
  auditLogs: AuditLog[];
} {
  const nowTs = Timestamp.now();
  const todayIso = new Date().toISOString().slice(0, 10);

  const customers: Customer[] = UPLOADED_SHEET_ROWS.map((row) => ({
    id: row.id,
    name: row.name,
    companyOrFleet: row.category,
    phone: 'Not Provided',
    vehicleNumbers: row.vehicleNumber ? `Car · ${row.vehicleNumber}` : 'Car',
    creditLimit: 0,
    totalCreditIssued: row.due,
    totalPaid: 0,
    outstandingBalance: row.due,
    nextDueDate: todayIso,
    status: 'ACTIVE',
    authorizedEmails,
    createdByUid: 'sheet_import',
    createdByEmail: operatorEmail,
    updatedByEmail: operatorEmail,
    updatedByName: operatorName,
    lastAuthMethod: 'OWNER_PIN',
    createdAt: nowTs,
    updatedAt: nowTs,
  }));

  // Keep customers sorted by highest pending due or original sheet order
  const transactions: CreditTransaction[] = UPLOADED_SHEET_ROWS.map((row) => ({
    id: `tx_${row.id}`,
    customerId: row.id,
    customerName: row.name,
    type: 'CREDIT_SALE',
    fuelType: 'DIESEL',
    liters: 0,
    ratePerLiter: 0,
    amount: row.due,
    vehicleNumber: row.vehicleNumber ? `Car · ${row.vehicleNumber}` : 'Car',
    voucherNo: row.voucherNo,
    dueDate: todayIso,
    status: 'PENDING',
    notes: 'Imported from station sell-on-credit sheet',
    authorizedEmails,
    createdByUid: 'sheet_import',
    createdByEmail: operatorEmail,
    createdByName: operatorName,
    updatedByUid: 'sheet_import',
    updatedByEmail: operatorEmail,
    updatedByName: operatorName,
    authMethod: 'OWNER_PIN',
    statusHistorySummary: `Entered from credit sheet by ${operatorName}`,
    createdAt: nowTs,
    updatedAt: nowTs,
  }));

  const auditLogs: AuditLog[] = [
    {
      id: 'log_sheet_import_299519',
      actionType: 'SEED_PORTFOLIO',
      customerId: 'ALL_ACCOUNTS',
      customerName: '36 Credit Sheet Customers',
      transactionId: 'SHEET_IMPORT_299519',
      description: `Entered 36 customer credit accounts from uploaded sheet totaling ৳ 2,99,519 (৳299,519) by ${operatorName}.`,
      amountDelta: UPLOADED_SHEET_TOTAL_DUE,
      newCustomerBalance: UPLOADED_SHEET_TOTAL_DUE,
      authorizedEmails,
      performedByUid: 'sheet_import',
      performedByEmail: operatorEmail,
      performedByName: operatorName,
      performedByRole: 'OWNER',
      authMethod: 'OWNER_PIN',
      createdAt: nowTs,
    },
  ];

  return {
    customers,
    transactions,
    auditLogs,
  };
}
