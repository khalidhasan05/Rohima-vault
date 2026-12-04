import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  LogOut,
  Eye,
  EyeOff,
  Database,
} from 'lucide-react';
import { PermanentOperator } from '../types';

export type PublicOperatorSeat = Omit<PermanentOperator, 'password'>;

interface LoginHomePortalProps {
  operators: PublicOperatorSeat[];
  totalCustomersCount: number;
  onOperatorAuthenticated: (operator: PublicOperatorSeat, sessionToken: string | null) => void;
  onAdminAuthenticated: (sessionToken: string, serverOperators?: PermanentOperator[]) => void;
}

export const LoginHomePortal: React.FC<LoginHomePortalProps> = ({
  operators,
  totalCustomersCount,
  onOperatorAuthenticated,
  onAdminAuthenticated,
}) => {
  const [loginMode, setLoginMode] = useState<'OPERATOR' | 'ADMIN'>('OPERATOR');

  // Operator Login State
  const [selectedSeatId, setSelectedSeatId] = useState<'SEAT_1' | 'SEAT_2' | 'SEAT_3'>('SEAT_1');
  const [usernameInput, setUsernameInput] = useState(operators[0]?.username || 'Pranta');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifyingOperator, setIsVerifyingOperator] = useState(false);
  const [operatorError, setOperatorError] = useState<string | null>(null);

  // Admin Password Login State
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [isVerifyingAdmin, setIsVerifyingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Sync selected seat display name if Admin updates operator usernames live
  useEffect(() => {
    const activeSeat = operators.find((op) => op.seatId === selectedSeatId);
    if (activeSeat) {
      setUsernameInput(activeSeat.username);
    }
  }, [operators, selectedSeatId]);

  const handleSelectOperatorCard = (op: PublicOperatorSeat) => {
    setSelectedSeatId(op.seatId);
    setUsernameInput(op.username);
    setOperatorError(null);
  };

  const handleOperatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOperatorError(null);

    const trimmedUser = usernameInput.trim();
    if (!trimmedUser || !passwordInput) {
      setOperatorError('Please enter your operator username and password.');
      return;
    }

    setIsVerifyingOperator(true);
    try {
      const res = await fetch('/api/operator/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password: passwordInput }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        operator?: PublicOperatorSeat;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.token || !data.operator) {
        if (res.status === 404 || res.status >= 500) {
          setOperatorError(
            data.error || 'Server API endpoint is unavailable. Please redeploy with Netlify Functions enabled.'
          );
        } else {
          setOperatorError(data.error || 'Incorrect operator username or password.');
        }
        setIsVerifyingOperator(false);
        return;
      }

      setPasswordInput('');
      onOperatorAuthenticated(data.operator, data.token);
    } catch {
      setOperatorError('Unable to reach the live server. Please check your connection.');
    } finally {
      setIsVerifyingOperator(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    if (!adminPasswordInput) {
      setAdminError('Please enter the admin password.');
      return;
    }

    setIsVerifyingAdmin(true);
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPasswordInput }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        operators?: PermanentOperator[];
        error?: string;
      };

      if (!response.ok || !data.ok || !data.token) {
        if (response.status === 404 || response.status >= 500) {
          setAdminError(
            data.error || 'Server API endpoint is unavailable. Please redeploy with Netlify Functions enabled.'
          );
        } else {
          setAdminError(data.error || 'Incorrect admin password.');
        }
        setIsVerifyingAdmin(false);
        return;
      }

      setAdminPasswordInput('');
      onAdminAuthenticated(data.token, data.operators);
    } catch {
      setAdminError('Unable to reach the authentication server. Please try again.');
    } finally {
      setIsVerifyingAdmin(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto my-6 space-y-5">
      {/* Main Login Card with Operator vs Admin Switcher */}
      <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-amber-700 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>RohimaVault</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Select Access Portal: Operator or Admin
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Only the 3 permanent operators ({operators.map((o) => o.username).join(', ')}) can
            operate the credit ledger. The Admin portal is strictly for editing operator usernames
            and passwords.
          </p>
        </div>

        {/* Two-Option Segmented Toggle: Operator vs Admin */}
        <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setLoginMode('OPERATOR');
              setOperatorError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              loginMode === 'OPERATOR'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Operator Login (3 Seats)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLoginMode('ADMIN');
              setAdminError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              loginMode === 'ADMIN'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Login</span>
          </button>
        </div>

        {loginMode === 'OPERATOR' ? (
          /* OPTION 1: OPERATOR LOGIN (Pranta, Malek, Milon) */
          <form onSubmit={handleOperatorSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Select Permanent Operator Seat
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {operators.map((op, idx) => {
                  const isSelected =
                    selectedSeatId === op.seatId &&
                    usernameInput.toLowerCase() === op.username.toLowerCase();
                  return (
                    <button
                      key={op.seatId}
                      type="button"
                      onClick={() => handleSelectOperatorCard(op)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        isSelected
                          ? 'bg-amber-50 border-amber-500 text-slate-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="text-[11px] font-mono text-slate-500">
                        Seat 0{idx + 1}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                        {op.username}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {operatorError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{operatorError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Operator Username
              </label>
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Enter operator username"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Operator Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter operator password"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifyingOperator}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
            >
              {isVerifyingOperator
                ? 'Signing In...'
                : `Sign In as Operator (${usernameInput || 'Select Operator'})`}
            </button>
          </form>
        ) : (
          /* OPTION 2: ADMIN LOGIN (Password Protected) */
          <form onSubmit={handleAdminSubmit} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>Admin Panel Access</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Enter the Admin password to manage usernames and passwords for the 3 permanent
                operators.
              </p>
            </div>

            {adminError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{adminError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Admin Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showAdminPassword ? 'text' : 'password'}
                  value={adminPasswordInput}
                  onChange={(e) => setAdminPasswordInput(e.target.value)}
                  placeholder="Enter admin password"
                  autoFocus
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                  aria-label="Toggle admin password visibility"
                >
                  {showAdminPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifyingAdmin}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
            >
              {isVerifyingAdmin ? 'Verifying...' : 'Sign In to Admin Panel'}
            </button>
          </form>
        )}
      </div>

      {/* Live Sync Storage Bar */}
      <div className="bg-white/95 border border-sky-200/90 shadow-xs rounded-xl px-5 py-3.5 flex items-center justify-between gap-3 text-xs text-slate-700">
        <span className="flex items-center gap-2">
          <Database className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>
            Live Multi-Device Sync Active · {totalCustomersCount} customer credit accounts synced
            in real time
          </span>
        </span>
      </div>
    </div>
  );
};

interface AdminOperatorPanelProps {
  operators: PermanentOperator[];
  onSaveOperators: (updatedOperators: PermanentOperator[]) => Promise<void>;
  onLogoutAdmin: () => void;
}

export const AdminOperatorPanel: React.FC<AdminOperatorPanelProps> = ({
  operators,
  onSaveOperators,
  onLogoutAdmin,
}) => {
  const [drafts, setDrafts] = useState<PermanentOperator[]>(() =>
    operators.map((op) => ({ ...op }))
  );
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(operators.map((op) => ({ ...op })));
  }, [operators]);

  const handleFieldChange = (
    seatId: 'SEAT_1' | 'SEAT_2' | 'SEAT_3',
    field: 'username' | 'password',
    value: string
  ) => {
    setSavedBanner(null);
    setErrorMsg(null);
    setDrafts((prev) =>
      prev.map((item) => (item.seatId === seatId ? { ...item, [field]: value } : item))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedBanner(null);

    for (const op of drafts) {
      if (!op.username.trim()) {
        setErrorMsg(`Username for ${op.defaultLabel} cannot be empty.`);
        return;
      }
      if (!op.password.trim()) {
        setErrorMsg(`Password for ${op.username} cannot be empty.`);
        return;
      }
    }

    const uniqueNames = new Set(drafts.map((d) => d.username.trim().toLowerCase()));
    if (uniqueNames.size !== 3) {
      setErrorMsg('Each of the 3 permanent operators must have a distinct username.');
      return;
    }

    setIsSaving(true);
    try {
      const cleaned = drafts.map((d) => ({
        ...d,
        username: d.username.trim().slice(0, 60),
        password: d.password.trim().slice(0, 60),
      }));
      await onSaveOperators(cleaned);
      setSavedBanner(
        `Operator usernames and passwords updated live everywhere (${cleaned
          .map((c) => c.username)
          .join(', ')}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update operator credentials.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto my-6 space-y-6">
      <div className="bg-white border border-sky-200/90 shadow-sm rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Admin Session Verified</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              Permanent Operator Credentials Management
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Changes made here apply live across all devices for the 3 permanent operators.
            </p>
          </div>

          <button
            type="button"
            onClick={onLogoutAdmin}
            className="py-2 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit Admin to Login</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedBanner && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{savedBanner}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {drafts.map((op, idx) => {
            const isVisible = Boolean(visiblePasswords[op.seatId]);
            return (
              <div
                key={op.seatId}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-amber-700">
                    0{idx + 1}. Permanent Operator Seat 0{idx + 1} ({op.defaultLabel})
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    Active Login: {op.username}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Operator Username
                    </label>
                    <input
                      type="text"
                      value={op.username}
                      onChange={(e) =>
                        handleFieldChange(op.seatId, 'username', e.target.value)
                      }
                      maxLength={60}
                      className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Operator Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={isVisible ? 'text' : 'password'}
                        value={op.password}
                        onChange={(e) =>
                          handleFieldChange(op.seatId, 'password', e.target.value)
                        }
                        maxLength={60}
                        className="w-full pl-9 pr-10 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setVisiblePasswords((prev) => ({
                            ...prev,
                            [op.seatId]: !prev[op.seatId],
                          }))
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                        aria-label="Show or hide operator password"
                      >
                        {isVisible ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onLogoutAdmin}
              className="py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              Back to Operator / Admin Login
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="py-2.5 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {isSaving
                ? 'Saving Credentials...'
                : 'Save All Operator Usernames & Passwords'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
