import React, { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Banknote,
  Calendar,
  Truck,
  Phone,
  Fingerprint,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Trash2,
} from 'lucide-react';
import {
  CreditTransaction,
  Customer,
  TransactionStatus,
} from '../types';
import {
  formatLakhShorthand,
  formatSouthAsianCurrency,
  formatTimestamp,
  isDateOverdue,
} from '../utils/security';

interface CustomerDashboardProps {
  customer: Customer;
  transactions: CreditTransaction[];
  onBack: () => void;
  onOpenNewCreditModal: (customer: Customer) => void;
  onOpenPaymentModal: (customer: Customer) => void;
  onUpdateTransactionStatus: (
    tx: CreditTransaction,
    newStatus: TransactionStatus,
    newDueDate: string,
    reasonNote: string
  ) => void;
  onUpdateCustomerDueDateAndLimit: (
    customer: Customer,
    nextDueDate: string,
    creditLimit: number
  ) => void;
  onDeleteTransaction: (tx: CreditTransaction) => void;
  onDeleteCustomer: (customer: Customer) => void;
  onEditCustomerName: (customer: Customer) => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  customer,
  transactions,
  onBack,
  onOpenNewCreditModal,
  onOpenPaymentModal,
  onUpdateTransactionStatus,
  onUpdateCustomerDueDateAndLimit,
  onDeleteTransaction,
  onDeleteCustomer,
  onEditCustomerName,
}) => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | TransactionStatus | 'PAYMENTS'>('ALL');
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<TransactionStatus>('PENDING');
  const [draftDueDate, setDraftDueDate] = useState<string>('');
  const [draftNote, setDraftNote] = useState<string>('');

  const [isEditingAccount, setIsEditingAccount] = useState(false);
  const [accountDueDate, setAccountDueDate] = useState(customer.nextDueDate);
  const [accountLimit, setAccountLimit] = useState(String(customer.creditLimit));

  const customerTxs = transactions.filter((t) => t.customerId === customer.id);

  const filteredTxs = customerTxs.filter((tx) => {
    if (filterStatus === 'ALL') return true;
    if (filterStatus === 'PAYMENTS') return tx.type === 'PAYMENT_RECEIVED';
    return tx.status === filterStatus;
  });

  const utilizationPct =
    customer.creditLimit > 0
      ? Math.min(100, Math.round((customer.outstandingBalance / customer.creditLimit) * 100))
      : 0;

  const overdueFlag =
    customer.outstandingBalance > 0 &&
    (customer.status === 'OVERDUE' || isDateOverdue(customer.nextDueDate));

  const startEditTx = (tx: CreditTransaction) => {
    setEditingTxId(tx.id);
    setDraftStatus(tx.status);
    setDraftDueDate(tx.dueDate);
    setDraftNote(tx.notes);
  };

  const handleSaveTxEdit = (tx: CreditTransaction) => {
    onUpdateTransactionStatus(tx, draftStatus, draftDueDate, draftNote);
    setEditingTxId(null);
  };

  const handleSaveAccountSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLimit = Math.max(0, Number(accountLimit) || 0);
    onUpdateCustomerDueDateAndLimit(customer, accountDueDate, parsedLimit);
    setIsEditingAccount(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Customer Header Bar */}
      <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Credit Accounts</span>
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{customer.name}</h1>
              <button
                type="button"
                onClick={() => onEditCustomerName(customer)}
                className="py-1 px-2.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-800 inline-flex items-center gap-1 transition-colors"
                title="Edit Customer Name (PIN Required)"
              >
                <Edit3 className="w-3 h-3 text-amber-600" />
                <span>Edit Name</span>
              </button>
              {customer.companyOrFleet && (
                <span className="text-sm text-slate-500">· {customer.companyOrFleet}</span>
              )}
            </div>
            {/* Unboxed Metadata Line */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-mono">{customer.phone}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-slate-400" />
                <span>Vehicles: {customer.vehicleNumbers || 'All Fleet Vehicles'}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Last Updated by <strong className="text-slate-900">{customer.updatedByName}</strong>{' '}
                ({formatTimestamp(customer.updatedAt)}) via{' '}
                {customer.lastAuthMethod === 'OWNER_FINGERPRINT'
                  ? 'Owner Fingerprint'
                  : 'Owner Password'}
              </span>
            </div>
          </div>

          {/* Primary Actions for this Customer */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteCustomer(customer)}
              className="py-2 px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Delete Customer Account (PIN Required)"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-600" />
              <span>Delete Customer</span>
            </button>
            <button
              type="button"
              onClick={() => setIsEditingAccount((prev) => !prev)}
              className="py-2 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Set Due Date / Limit</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPaymentModal(customer)}
              className="py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Receive Credit Payment</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewCreditModal(customer)}
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Issue Credit</span>
            </button>
          </div>
        </div>

        {/* Optional Quick Edit Bar for Customer Due Date & Credit Limit */}
        {isEditingAccount && (
          <form
            onSubmit={handleSaveAccountSettings}
            className="my-4 p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Scheduled Settlement Due Date
              </label>
              <input
                type="date"
                value={accountDueDate}
                onChange={(e) => setAccountDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Credit Limit (BDT / INR)
              </label>
              <input
                type="number"
                min={0}
                value={accountLimit}
                onChange={(e) => setAccountLimit(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Save Account Terms
              </button>
              <button
                type="button"
                onClick={() => setIsEditingAccount(false)}
                className="py-2 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* 4-Metric Financial Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-5">
          <div>
            <div className="text-xs text-slate-500">Current Pending Due</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatSouthAsianCurrency(customer.outstandingBalance)}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {formatLakhShorthand(customer.outstandingBalance)} net receivable
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Cumulative Fuel on Credit</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {formatSouthAsianCurrency(customer.totalCreditIssued)}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              Across {customerTxs.filter((t) => t.type === 'CREDIT_SALE').length} credit slips
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Total Payments Settled</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
              {formatSouthAsianCurrency(customer.totalPaid)}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {customerTxs.filter((t) => t.type === 'PAYMENT_RECEIVED').length} payment receipts
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Due Date & Credit Limit</span>
              <span
                className={`font-medium ${
                  overdueFlag ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {overdueFlag ? 'Overdue Alert' : customer.status}
              </span>
            </div>
            <div className="text-base font-mono tabular-nums text-slate-900 mt-1">
              Due: {customer.nextDueDate || 'Not Scheduled'}
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums mb-1">
                <span>Limit: {formatSouthAsianCurrency(customer.creditLimit)}</span>
                <span>{utilizationPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    utilizationPct >= 90
                      ? 'bg-red-500'
                      : utilizationPct >= 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${utilizationPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Transaction History & Accountability Table */}
      <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dedicated Credit Ledger & Accountability History
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every status transition or due-date change requires Owner Fingerprint or Password and
              logs the operator with a timestamp.
            </p>
          </div>

          {/* Interactive Filter Controls */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
            {(
              [
                { id: 'ALL', label: 'All Entries' },
                { id: 'PENDING', label: 'Pending Credit' },
                { id: 'OVERDUE', label: 'Overdue' },
                { id: 'SETTLED', label: 'Settled' },
                { id: 'PAYMENTS', label: 'Payments' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTxs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm text-slate-700 font-medium">
              No credit transactions match the selected filter for {customer.name}.
            </p>
            <p className="text-xs text-slate-500">
              Issue a fuel credit slip or record a payment to update this customer&apos;s balance in
              real time.
            </p>
            <button
              type="button"
              onClick={() => onOpenNewCreditModal(customer)}
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              Issue Credit
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-600 bg-slate-50">
                  <th className="py-3 px-4 font-medium">Date & Slip #</th>
                  <th className="py-3 px-4 font-medium">Fuel / Particulars</th>
                  <th className="py-3 px-4 font-medium">Vehicle</th>
                  <th className="py-3 px-4 font-medium">Due Date</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Accountability Stamp (Who & When)</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-xs">
                {filteredTxs.map((tx) => {
                  const isEditing = editingTxId === tx.id;
                  const isOverdueRow =
                    tx.type === 'CREDIT_SALE' &&
                    tx.status !== 'SETTLED' &&
                    (tx.status === 'OVERDUE' || isDateOverdue(tx.dueDate));

                  return (
                    <React.Fragment key={tx.id}>
                      <tr className="hover:bg-sky-50/50 transition-colors">
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="font-mono text-slate-800 tabular-nums">
                            {formatTimestamp(tx.createdAt)}
                          </div>
                          <div className="text-slate-500 font-mono mt-0.5">
                            Memo: {tx.voucherNo || tx.id.slice(0, 8)}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="font-medium text-slate-900">
                            {tx.type === 'PAYMENT_RECEIVED'
                              ? 'Credit Repayment Received'
                              : tx.fuelType === 'CASH'
                              ? 'CASH · Credit Issued'
                              : `${tx.fuelType} · Credit Dispensation`}
                          </div>
                          {tx.type === 'CREDIT_SALE' && tx.liters > 0 && (
                            <div className="text-slate-600 font-mono tabular-nums mt-0.5">
                              {tx.liters.toFixed(1)} L @ ৳{tx.ratePerLiter}/L
                            </div>
                          )}
                          {tx.notes && (
                            <div className="text-slate-500 mt-0.5">{tx.notes}</div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top font-mono text-slate-700 whitespace-nowrap">
                          {tx.vehicleNumber || '—'}
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          {tx.type === 'PAYMENT_RECEIVED' ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="font-mono tabular-nums">
                              <span
                                className={
                                  isOverdueRow ? 'text-red-600 font-semibold' : 'text-slate-700'
                                }
                              >
                                {tx.dueDate || 'On Demand'}
                              </span>
                              {isOverdueRow && (
                                <div className="text-red-600 text-[11px] flex items-center gap-1 mt-0.5">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Past Due</span>
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              tx.type === 'PAYMENT_RECEIVED'
                                ? 'text-emerald-700'
                                : tx.status === 'SETTLED'
                                ? 'text-slate-400 line-through'
                                : 'text-amber-700'
                            }
                          >
                            {tx.type === 'PAYMENT_RECEIVED' ? '-' : '+'}
                            {formatSouthAsianCurrency(tx.amount)}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-medium">
                            {tx.status === 'SETTLED' && (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-700">Settled</span>
                              </>
                            )}
                            {tx.status === 'PENDING' && (
                              <>
                                <Clock className="w-3.5 h-3.5 text-amber-600" />
                                <span className="text-amber-700">Pending</span>
                              </>
                            )}
                            {tx.status === 'OVERDUE' && (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                                <span className="text-red-700">Overdue</span>
                              </>
                            )}
                            {tx.status === 'DISPUTED' && (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
                                <span className="text-orange-700">Disputed</span>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top">
                          <div className="text-slate-800 font-medium">
                            {tx.updatedByName}{' '}
                            <span className="text-slate-500 font-mono">({tx.updatedByEmail})</span>
                          </div>
                          <div className="text-slate-500 flex items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                            {tx.authMethod === 'OWNER_FINGERPRINT' ? (
                              <Fingerprint className="w-3 h-3 text-amber-600 shrink-0" />
                            ) : (
                              <KeyRound className="w-3 h-3 text-amber-600 shrink-0" />
                            )}
                            <span>
                              {tx.authMethod === 'OWNER_FINGERPRINT' ? 'Fingerprint' : 'Owner PIN'}{' '}
                              · {formatTimestamp(tx.updatedAt)}
                            </span>
                          </div>
                          {tx.statusHistorySummary && (
                            <div className="text-slate-500 mt-0.5">{tx.statusHistorySummary}</div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {tx.type === 'CREDIT_SALE' && (
                              <button
                                type="button"
                                onClick={() => (isEditing ? setEditingTxId(null) : startEditTx(tx))}
                                className="py-1.5 px-2.5 rounded-md border border-slate-300 bg-white hover:border-amber-500 hover:bg-amber-50 text-slate-700 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                              >
                                <Edit3 className="w-3 h-3 text-amber-600" />
                                <span>{isEditing ? 'Close' : 'Status'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx)}
                              className="py-1.5 px-2.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                              title="Delete wrong entry (PIN required)"
                            >
                              <Trash2 className="w-3 h-3 text-red-600" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Status / Due Date Editor Row */}
                      {isEditing && (
                        <tr className="bg-slate-50">
                          <td colSpan={8} className="p-4">
                            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border border-slate-200 rounded-lg p-4 bg-white">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                                <div>
                                  <label className="block text-xs font-medium text-slate-700 mb-1">
                                    New Transaction Status
                                  </label>
                                  <select
                                    value={draftStatus}
                                    onChange={(e) =>
                                      setDraftStatus(e.target.value as TransactionStatus)
                                    }
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
                                  >
                                    <option value="PENDING">PENDING (Active Credit Due)</option>
                                    <option value="SETTLED">
                                      SETTLED (Clears Amount from Pending Balance)
                                    </option>
                                    <option value="OVERDUE">OVERDUE (Past Due Date)</option>
                                    <option value="DISPUTED">DISPUTED (Under Verification)</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Promised Due Date
                                  </label>
                                  <input
                                    type="date"
                                    value={draftDueDate}
                                    onChange={(e) => setDraftDueDate(e.target.value)}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
                                  />
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Status Update Remark / Voucher Note
                                  </label>
                                  <input
                                    type="text"
                                    value={draftNote}
                                    onChange={(e) => setDraftNote(e.target.value)}
                                    maxLength={250}
                                    placeholder="e.g. Cleared via Bank Transfer / Cheque"
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
                                  />
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditingTxId(null)}
                                  className="py-2 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveTxEdit(tx)}
                                  className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                                >
                                  Save Status Update
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
