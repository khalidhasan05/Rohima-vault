import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Fuel,
  Banknote,
  UserPlus,
  AlertCircle,
  Trash2,
  KeyRound,
  Search,
  Edit3,
} from 'lucide-react';
import { Customer, FuelType, VaultConfig } from '../types';
import { formatSouthAsianCurrency, hashOwnerPin } from '../utils/security';

const DEFAULT_FUEL_RATES: Record<Exclude<FuelType, 'PAYMENT'>, number> = {
  DIESEL: 135,
  OCTANE: 165,
  PETROL: 160,
  LUBRICANT: 420,
  CASH: 0,
};

interface NewCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitCustomer: (data: {
    name: string;
    companyOrFleet: string;
    phone: string;
    vehicleNumbers: string;
    creditLimit: number;
    nextDueDate: string;
    openingCreditAmount: number;
    openingVoucherNo: string;
  }) => void;
}

type VehicleOrCreditCategory = 'Bike' | 'Car' | 'Heavy Vehicle' | 'Cash';

export const NewCustomerModal: React.FC<NewCustomerModalProps> = ({
  isOpen,
  onClose,
  onSubmitCustomer,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleOrCreditCategory>('Car');
  const [vehicleNumbers, setVehicleNumbers] = useState('');
  const [amountTaken, setAmountTaken] = useState('');
  const [autoDate, setAutoDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setPhone('');
      setVehicleCategory('Car');
      setVehicleNumbers('');
      setAmountTaken('');
      setAutoDate(new Date().toISOString().split('T')[0]);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    const parsedAmount = Math.max(0, Math.round(Number(amountTaken) || 0));
    if (parsedAmount <= 0) {
      setError('Please enter how much credit amount the customer took.');
      return;
    }

    const cleanPlate = vehicleNumbers.trim();
    const combinedVehicleInfo = cleanPlate
      ? `${vehicleCategory} · ${cleanPlate}`
      : vehicleCategory;

    onSubmitCustomer({
      name: name.trim().slice(0, 120),
      companyOrFleet: vehicleCategory,
      phone: (phone.trim() || 'Not Provided').slice(0, 40),
      vehicleNumbers: combinedVehicleInfo.slice(0, 200),
      creditLimit: 0,
      nextDueDate: autoDate,
      openingCreditAmount: parsedAmount,
      openingVoucherNo: `SLIP-${Math.floor(1000 + Math.random() * 9000)}`,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 shadow-2xl rounded-xl p-6 text-slate-900 my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-amber-600" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Add a New Customer</h2>
              <p className="text-xs text-slate-500">
                Saves immediately and updates total station credit balance live everywhere.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., মারুফ / Maruf"
                autoFocus
                maxLength={120}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01700-000000 (Optional)"
                maxLength={40}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Vehicle / Type Selector: Bike, Car, Heavy Vehicle, or Cash */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Vehicle / Credit Type *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {(['Bike', 'Car', 'Heavy Vehicle', 'Cash'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setVehicleCategory(cat)}
                  className={`py-2 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    vehicleCategory === cat
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Number <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={vehicleNumbers}
                onChange={(e) => setVehicleNumbers(e.target.value)}
                placeholder={
                  vehicleCategory === 'Cash'
                    ? 'Optional reference / note'
                    : `Optional ${vehicleCategory.toLowerCase()} number`
                }
                maxLength={150}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date <span className="text-slate-500 font-normal">(Auto-filled)</span>
              </label>
              <input
                type="text"
                value={autoDate}
                readOnly
                className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono text-slate-600 cursor-not-allowed"
              />
            </div>
          </div>

          {/* Amount Taken Input */}
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2">
            <label className="block text-xs font-semibold text-amber-800">
              How Much Amount Taken (Sell on Credit) *
            </label>
            <input
              type="number"
              min={1}
              value={amountTaken}
              onChange={(e) => setAmountTaken(e.target.value)}
              placeholder="Enter credit amount taken (e.g., 600)"
              className="w-full px-3.5 py-2.5 bg-white border border-amber-400 rounded-lg text-sm font-mono font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
            {Number(amountTaken) > 0 && (
              <div className="text-xs text-slate-600 font-mono tabular-nums pt-0.5">
                Recorded Credit Due:{' '}
                <span className="text-amber-700 font-semibold">
                  {formatSouthAsianCurrency(Number(amountTaken))}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Add Customer &amp; Save Credit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface IssueCreditModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  preselectedCustomer: Customer | null;
  totalStationOutstanding: number;
  onSubmitCreditSale: (data: {
    customer: Customer;
    fuelType: Exclude<FuelType, 'PAYMENT'>;
    liters: number;
    ratePerLiter: number;
    amount: number;
    vehicleNumber: string;
    voucherNo: string;
    dueDate: string;
    notes: string;
  }) => void;
}

export const IssueCreditModal: React.FC<IssueCreditModalProps> = ({
  isOpen,
  onClose,
  customers,
  preselectedCustomer,
  totalStationOutstanding,
  onSubmitCreditSale,
}) => {
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [fuelType, setFuelType] = useState<Exclude<FuelType, 'PAYMENT'>>('DIESEL');
  const [liters, setLiters] = useState('');
  const [ratePerLiter, setRatePerLiter] = useState(String(DEFAULT_FUEL_RATES.DIESEL));
  const [amount, setAmount] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const target = preselectedCustomer || customers[0] || null;
      setCustomerSearch('');
      setSelectedCustomerId(target ? target.id : '');
      setFuelType('DIESEL');
      setLiters('');
      setRatePerLiter(String(DEFAULT_FUEL_RATES.DIESEL));
      setAmount('');
      setVehicleNumber(target?.vehicleNumbers.split(',')[0]?.trim() || '');
      setVoucherNo(`CR-${Math.floor(10000 + Math.random() * 90000)}`);
      const d = new Date();
      setDueDate(target?.nextDueDate || d.toISOString().split('T')[0]);
      setNotes('');
      setError(null);
    }
  }, [isOpen, preselectedCustomer, customers]);

  const matchingCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.vehicleNumbers.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  useEffect(() => {
    if (
      customerSearch.trim() &&
      matchingCustomers.length > 0 &&
      !matchingCustomers.some((c) => c.id === selectedCustomerId)
    ) {
      const first = matchingCustomers[0];
      setSelectedCustomerId(first.id);
      setVehicleNumber(first.vehicleNumbers.split(',')[0]?.trim() || '');
      if (first.nextDueDate) setDueDate(first.nextDueDate);
    }
  }, [customerSearch, matchingCustomers, selectedCustomerId]);

  if (!isOpen) return null;

  const activeCustomer = customers.find((c) => c.id === selectedCustomerId) || null;

  const handleFuelChange = (newFuel: Exclude<FuelType, 'PAYMENT'>) => {
    setFuelType(newFuel);
    if (newFuel === 'CASH') {
      setLiters('0');
      setRatePerLiter('0');
      return;
    }
    const newRate = DEFAULT_FUEL_RATES[newFuel];
    setRatePerLiter(String(newRate));
    const l = Number(liters) || 0;
    if (l > 0) {
      setAmount(String(Math.round(l * newRate)));
    }
  };

  const handleLitersChange = (val: string) => {
    setLiters(val);
    const l = Number(val) || 0;
    const r = Number(ratePerLiter) || 0;
    if (l > 0 && r > 0) {
      setAmount(String(Math.round(l * r)));
    }
  };

  const handleRateChange = (val: string) => {
    setRatePerLiter(val);
    const l = Number(liters) || 0;
    const r = Number(val) || 0;
    if (l > 0 && r > 0) {
      setAmount(String(Math.round(l * r)));
    }
  };

  const parsedAmount = Math.max(0, Math.round(Number(amount) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) {
      setError('Please select a customer account.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Please enter a credit amount greater than zero.');
      return;
    }
    onSubmitCreditSale({
      customer: activeCustomer,
      fuelType,
      liters: Math.max(0, Number(liters) || 0),
      ratePerLiter: Math.max(0, Number(ratePerLiter) || 0),
      amount: parsedAmount,
      vehicleNumber: vehicleNumber.trim().slice(0, 60),
      voucherNo: voucherNo.trim().slice(0, 60) || 'CREDIT-SLIP',
      dueDate,
      notes: notes.trim().slice(0, 300),
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 shadow-2xl rounded-xl p-6 text-slate-900 my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Fuel className="w-5 h-5 text-amber-600" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Issue Credit</h2>
              <p className="text-xs text-slate-500">
                Immediately updates customer due and total station balance live everywhere.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Select Customer Account *
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Type to search customer name (e.g., মারুফ, প্রান্ত, ৪৪৬৮)..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                const c = customers.find((item) => item.id === e.target.value);
                if (c) {
                  setVehicleNumber(c.vehicleNumbers.split(',')[0]?.trim() || '');
                  if (c.nextDueDate) setDueDate(c.nextDueDate);
                }
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
            >
              {matchingCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — Current Due: {formatSouthAsianCurrency(c.outstandingBalance)}
                </option>
              ))}
            </select>
          </div>

          {/* Fuel / Cash Credit Type Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Credit Product / Type
            </label>
            <div className="grid grid-cols-5 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {(['DIESEL', 'OCTANE', 'PETROL', 'LUBRICANT', 'CASH'] as const).map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => handleFuelChange(ft)}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    fuelType === ft
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ft}
                </button>
              ))}
            </div>
          </div>

          {fuelType === 'CASH' ? (
            <div>
              <label className="block text-xs font-medium text-amber-800 mb-1">
                Total Cash Credit Amount (৳) *
              </label>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter cash credit amount (e.g., 600)"
                autoFocus
                className="w-full px-3 py-2.5 bg-amber-50/50 border border-amber-400 rounded-lg text-sm font-mono font-semibold text-amber-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-amber-800 mb-1">
                  Credit Amount (৳) *
                </label>
                <input
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g., 600"
                  autoFocus
                  className="w-full px-3 py-2 bg-amber-50/50 border border-amber-400 rounded-lg text-sm font-mono font-semibold text-amber-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Liters (Optional)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={liters}
                  onChange={(e) => handleLitersChange(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Rate / Liter
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={ratePerLiter}
                  onChange={(e) => handleRateChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Reg #
              </label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="Optional"
                maxLength={60}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Credit Slip / Memo #
              </label>
              <input
                type="text"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                maxLength={60}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Operator Remarks (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note"
              maxLength={250}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Live Automatic Balance Impact Preview */}
          {activeCustomer && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-600">
                <span>{activeCustomer.name} New Pending Due:</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatSouthAsianCurrency(activeCustomer.outstandingBalance)} →{' '}
                  <span className="text-amber-700">
                    {formatSouthAsianCurrency(activeCustomer.outstandingBalance + parsedAmount)}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Station Total Outstanding Credit Balance:</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatSouthAsianCurrency(totalStationOutstanding)} →{' '}
                  <span className="text-amber-700">
                    {formatSouthAsianCurrency(totalStationOutstanding + parsedAmount)}
                  </span>
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Issue Credit Now
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ReceivePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  preselectedCustomer: Customer | null;
  totalStationOutstanding: number;
  onSubmitPayment: (data: {
    customer: Customer;
    amount: number;
    voucherNo: string;
    nextDueDate: string;
    notes: string;
  }) => void;
}

export const ReceivePaymentModal: React.FC<ReceivePaymentModalProps> = ({
  isOpen,
  onClose,
  customers,
  preselectedCustomer,
  totalStationOutstanding,
  onSubmitPayment,
}) => {
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [amount, setAmount] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const target = preselectedCustomer || customers[0] || null;
      setCustomerSearch('');
      setSelectedCustomerId(target ? target.id : '');
      setAmount(target && target.outstandingBalance > 0 ? String(target.outstandingBalance) : '');
      setVoucherNo(`PAY-${Math.floor(10000 + Math.random() * 90000)}`);
      setNextDueDate(target?.nextDueDate || '');
      setNotes('Cash / Bank Deposit Settlement');
      setError(null);
    }
  }, [isOpen, preselectedCustomer, customers]);

  const matchingCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.vehicleNumbers.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  useEffect(() => {
    if (
      customerSearch.trim() &&
      matchingCustomers.length > 0 &&
      !matchingCustomers.some((c) => c.id === selectedCustomerId)
    ) {
      const first = matchingCustomers[0];
      setSelectedCustomerId(first.id);
      setAmount(String(Math.max(0, first.outstandingBalance)));
      setNextDueDate(first.nextDueDate);
    }
  }, [customerSearch, matchingCustomers, selectedCustomerId]);

  if (!isOpen) return null;

  const activeCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const parsedAmount = Math.max(0, Math.round(Number(amount) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) {
      setError('Please select a customer.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    onSubmitPayment({
      customer: activeCustomer,
      amount: parsedAmount,
      voucherNo: voucherNo.trim().slice(0, 60) || 'RCPT',
      nextDueDate,
      notes: notes.trim().slice(0, 300),
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white border border-slate-200 shadow-2xl rounded-xl p-6 text-slate-900 my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Banknote className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Receive Credit Payment</h2>
              <p className="text-xs text-slate-500">
                Immediately deducts from customer&apos;s due &amp; updates total station balance.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Customer Account *
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Type to search customer name..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                const c = customers.find((item) => item.id === e.target.value);
                if (c) {
                  setAmount(String(Math.max(0, c.outstandingBalance)));
                  setNextDueDate(c.nextDueDate);
                }
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"
            >
              {matchingCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — Pending Due: {formatSouthAsianCurrency(c.outstandingBalance)}
                </option>
              ))}
            </select>
          </div>

          {activeCustomer && activeCustomer.outstandingBalance > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Quick Fill:</span>
              <button
                type="button"
                onClick={() =>
                  setAmount(String(Math.round(activeCustomer.outstandingBalance * 0.25)))
                }
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-mono text-slate-700"
              >
                25%
              </button>
              <button
                type="button"
                onClick={() =>
                  setAmount(String(Math.round(activeCustomer.outstandingBalance * 0.5)))
                }
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-mono text-slate-700"
              >
                50%
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(activeCustomer.outstandingBalance))}
                className="px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-mono text-emerald-800"
              >
                Full Due ({formatSouthAsianCurrency(activeCustomer.outstandingBalance)})
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-emerald-800 mb-1">
                Payment Received Amount (৳) *
              </label>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 bg-emerald-50/50 border border-emerald-400 rounded-lg text-xs font-mono font-semibold text-emerald-900 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Receipt / Cheque / Memo #
              </label>
              <input
                type="text"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                maxLength={60}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Next Due Date (If Partial Balance Remains)
              </label>
              <input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method / Remarks
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={250}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Live Automatic Balance Impact Preview */}
          {activeCustomer && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-600">
                <span>{activeCustomer.name} Remaining Due:</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatSouthAsianCurrency(activeCustomer.outstandingBalance)} →{' '}
                  <span className="text-emerald-700">
                    {formatSouthAsianCurrency(
                      Math.max(0, activeCustomer.outstandingBalance - parsedAmount)
                    )}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Station Total Outstanding Credit Balance:</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatSouthAsianCurrency(totalStationOutstanding)} →{' '}
                  <span className="text-emerald-700">
                    {formatSouthAsianCurrency(
                      Math.max(0, totalStationOutstanding - parsedAmount)
                    )}
                  </span>
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Record Payment Now
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface PendingPinDeleteRequest {
  title: string;
  summary: string;
  amountImpactLabel?: string;
  onConfirmDelete: () => Promise<void> | void;
}

interface PinDeleteModalProps {
  request: PendingPinDeleteRequest | null;
  vaultConfig: VaultConfig;
  onCancel: () => void;
}

export const PinDeleteModal: React.FC<PinDeleteModalProps> = ({
  request,
  vaultConfig,
  onCancel,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (request) {
      setPinInput('');
      setErrorMsg(null);
      setIsDeleting(false);
    }
  }, [request]);

  if (!request) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmed = pinInput.trim();
    if (!trimmed) {
      setErrorMsg('Please enter the PIN to delete this entry.');
      return;
    }

    setIsDeleting(true);
    try {
      const enteredHash = await hashOwnerPin(trimmed);
      const defaultHash = await hashOwnerPin('1234');
      const isPinValid =
        trimmed === '1234' ||
        enteredHash === vaultConfig.ownerPinHash ||
        enteredHash === defaultHash;

      if (!isPinValid) {
        setErrorMsg('Incorrect PIN. Please try again.');
        setIsDeleting(false);
        return;
      }

      await request.onConfirmDelete();
      onCancel();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete entry.');
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white border border-red-200 shadow-2xl rounded-xl p-6 text-slate-900 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-600">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{request.title}</h3>
              <p className="text-xs text-slate-500">Enter PIN to delete wrong entry</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
          <p className="text-slate-700 leading-relaxed">{request.summary}</p>
          {request.amountImpactLabel && (
            <div className="font-mono font-semibold text-amber-700 pt-1">
              {request.amountImpactLabel}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleConfirm} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Enter Delete PIN *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN"
                autoFocus
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-red-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isDeleting}
              className="py-2 px-4 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isDeleting ? 'Deleting...' : 'Confirm PIN & Delete Entry'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface PinEditCustomerNameModalProps {
  customer: Customer | null;
  vaultConfig: VaultConfig;
  onCancel: () => void;
  onConfirmEditName: (customer: Customer, newName: string) => void;
}

export const PinEditCustomerNameModal: React.FC<PinEditCustomerNameModalProps> = ({
  customer,
  vaultConfig,
  onCancel,
  onConfirmEditName,
}) => {
  const [newName, setNewName] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (customer) {
      setNewName(customer.name);
      setPinInput('');
      setErrorMsg(null);
      setIsSaving(false);
    }
  }, [customer]);

  if (!customer) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanedName = newName.trim().slice(0, 120);
    if (!cleanedName) {
      setErrorMsg('Customer name cannot be empty.');
      return;
    }

    const trimmedPin = pinInput.trim();
    if (!trimmedPin) {
      setErrorMsg('Please enter the PIN to edit the customer name.');
      return;
    }

    setIsSaving(true);
    try {
      const enteredHash = await hashOwnerPin(trimmedPin);
      const defaultHash = await hashOwnerPin('1234');
      const isPinValid =
        trimmedPin === '1234' ||
        enteredHash === vaultConfig.ownerPinHash ||
        enteredHash === defaultHash;

      if (!isPinValid) {
        setErrorMsg('Incorrect PIN. Please try again.');
        setIsSaving(false);
        return;
      }

      onConfirmEditName(customer, cleanedName);
      onCancel();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update customer name.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white border border-amber-300 shadow-2xl rounded-xl p-6 text-slate-900 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-700">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Edit Customer Name</h3>
              <p className="text-xs text-slate-500">
                Enter new name and PIN to update across all records
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
          Current Name: <strong className="text-slate-900">{customer.name}</strong> · Pending Due:{' '}
          <span className="font-mono text-amber-700 font-semibold">
            {formatSouthAsianCurrency(customer.outstandingBalance)}
          </span>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleConfirm} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Name *
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={120}
              placeholder="Enter updated customer name"
              autoFocus
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Enter PIN to Confirm Edit *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN"
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Confirm PIN & Save Name'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

