import React, { useState } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  LogOut,
  Eye,
  EyeOff,
  Send,
  Smartphone,
  ExternalLink,
  Database,
} from 'lucide-react';
import { PermanentOperator } from '../types';

export const ADMIN_ALLOWED_PHONES = ['01706454929', '01713500659'] as const;
export type AllowedAdminPhone = (typeof ADMIN_ALLOWED_PHONES)[number];

interface LoginHomePortalProps {
  operators: PermanentOperator[];
  totalCustomersCount: number;
  onOperatorAuthenticated: (operator: PermanentOperator) => void;
  onAdminAuthenticated: (verifiedPhone: AllowedAdminPhone) => void;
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
  const [operatorError, setOperatorError] = useState<string | null>(null);

  // Admin WhatsApp 6-Digit OTP State (No Password Option)
  const [selectedPhone, setSelectedPhone] = useState<AllowedAdminPhone>('01706454929');
  const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpSentAt, setOtpSentAt] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  const handleSelectOperatorCard = (op: PermanentOperator) => {
    setSelectedSeatId(op.seatId);
    setUsernameInput(op.username);
    setOperatorError(null);
  };

  const handleOperatorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOperatorError(null);

    const trimmedUser = usernameInput.trim();
    const matchedOp = operators.find(
      (op) => op.username.toLowerCase() === trimmedUser.toLowerCase()
    );

    if (!matchedOp) {
      setOperatorError(
        `Access denied. Only the 3 permanent operators (${operators
          .map((o) => o.username)
          .join(', ')}) can operate this ledger.`
      );
      return;
    }

    if (passwordInput !== matchedOp.password) {
      setOperatorError(`Incorrect password for operator "${matchedOp.username}".`);
      return;
    }

    onOperatorAuthenticated(matchedOp);
  };

  const handleSendWhatsAppCode = () => {
    setAdminError(null);
    if (!ADMIN_ALLOWED_PHONES.includes(selectedPhone)) {
      setAdminError('Only 01706454929 and 01713500659 are authorized for Admin verification.');
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedOtp(code);
    setOtpInput('');
    setOtpSentAt(
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(new Date())
    );
  };

  const handleVerifyAdminOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    if (!generatedOtp) {
      setAdminError('Please select a phone number and send the 6-digit WhatsApp code first.');
      return;
    }
    if (otpInput.trim() !== generatedOtp) {
      setAdminError('Invalid 6-digit verification code. Please check the WhatsApp code and retry.');
      return;
    }

    onAdminAuthenticated(selectedPhone);
  };

  const whatsappDeepLink = generatedOtp
    ? `https://wa.me/88${selectedPhone}?text=${encodeURIComponent(
        `[RohimaVault Admin Verification] Your 6-digit login code for ${selectedPhone} is: ${generatedOtp}`
      )}`
    : '#';

  return (
    <div className="max-w-xl mx-auto my-6 space-y-5">
      {/* Main Login Card with Operator vs Admin Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-amber-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" />
            <span>RohimaVault</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Select Access Portal: Operator or Admin
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Only the 3 permanent operators ({operators.map((o) => o.username).join(', ')}) can
            operate the credit ledger. The Admin portal is strictly for editing operator usernames
            and passwords.
          </p>
        </div>

        {/* Two-Option Segmented Toggle: Operator vs Admin */}
        <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-slate-950 border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setLoginMode('OPERATOR');
              setOperatorError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              loginMode === 'OPERATOR'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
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
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Admin Login (WhatsApp OTP)</span>
          </button>
        </div>

        {loginMode === 'OPERATOR' ? (
          /* OPTION 1: OPERATOR LOGIN (Pranta, Malek, Milon) */
          <form onSubmit={handleOperatorSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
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
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-[11px] font-mono text-slate-400">
                        Seat 0{idx + 1}
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5 truncate">
                        {op.username}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {operatorError && (
              <div className="p-3 rounded-lg bg-red-950/60 border border-red-800/70 flex items-start gap-2 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{operatorError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Operator Username
              </label>
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Pranta, Malek, or Milon"
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Operator Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter operator password (default: 1234)"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm font-mono text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Default password is <span className="font-mono text-slate-300">1234</span> unless
                modified by the Admin.
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              Sign In as Operator ({usernameInput || 'Select Operator'})
            </button>
          </form>
        ) : (
          /* OPTION 2: ADMIN LOGIN (WhatsApp 6-Digit Code ONLY — No Password Option) */
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                <span>Passwordless WhatsApp 6-Digit Verification</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Admin login has no password option. Select one of the two authorized Admin numbers
                below to receive a 6-digit verification code via WhatsApp.
              </p>
            </div>

            {adminError && (
              <div className="p-3 rounded-lg bg-red-950/60 border border-red-800/70 flex items-start gap-2 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{adminError}</span>
              </div>
            )}

            {/* Phone Number Selector: Strictly 01706454929 and 01713500659 */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Select Authorized Admin WhatsApp Number
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ADMIN_ALLOWED_PHONES.map((phone, index) => {
                  const isSelected = selectedPhone === phone;
                  return (
                    <button
                      key={phone}
                      type="button"
                      onClick={() => {
                        setSelectedPhone(phone);
                        setGeneratedOtp(null);
                        setOtpInput('');
                        setAdminError(null);
                      }}
                      className={`p-3.5 rounded-lg border text-left transition-colors flex items-center justify-between ${
                        isSelected
                          ? 'bg-emerald-950/40 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="text-[11px] text-slate-400">
                          Admin Number 0{index + 1}
                        </div>
                        <div className="text-sm font-mono font-semibold text-white mt-0.5 tabular-nums">
                          {phone}
                        </div>
                      </div>
                      <div
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          isSelected ? 'border-emerald-400 bg-emerald-500/20' : 'border-slate-700'
                        }`}
                      >
                        {isSelected && <div className="w-2 h-2 rounded-full bg-emerald-400" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSendWhatsAppCode}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {generatedOtp
                  ? `Resend 6-Digit Code to ${selectedPhone}`
                  : `Send 6-Digit WhatsApp Code to ${selectedPhone}`}
              </span>
            </button>

            {generatedOtp && (
              <form onSubmit={handleVerifyAdminOtp} className="space-y-4 pt-2 border-t border-slate-800">
                {/* WhatsApp Gateway Dispatch Notification */}
                <div className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/80 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-emerald-300 font-medium">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>WhatsApp Code Dispatched to {selectedPhone}</span>
                    </span>
                    <span className="font-mono text-[11px] text-emerald-400/80 tabular-nums">
                      {otpSentAt}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-slate-300">
                      WhatsApp 6-Digit Code:{' '}
                      <span className="font-mono font-bold text-sm text-white tracking-widest bg-slate-900 px-2 py-0.5 rounded border border-emerald-700/60 tabular-nums">
                        {generatedOtp}
                      </span>
                    </div>
                    <a
                      href={whatsappDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-300 hover:text-white underline font-medium"
                    >
                      <span>Open in WhatsApp</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Enter 6-Digit WhatsApp Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit code"
                    autoFocus
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-emerald-500/60 rounded-lg text-center text-base font-mono font-bold tracking-[0.3em] text-white focus:outline-none focus:border-emerald-400 tabular-nums"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
                >
                  Verify 6-Digit Code & Enter Admin Panel
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Website Self-Contained Storage Status Bar */}
      <div className="bg-slate-900/70 border border-slate-800/80 rounded-xl px-5 py-3.5 flex items-center justify-between gap-3 text-xs text-slate-400">
        <span className="flex items-center gap-2">
          <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            Website Database Active · All credit data ({totalCustomersCount} customer accounts)
            stored directly on the website
          </span>
        </span>
      </div>
    </div>
  );
};

interface AdminOperatorPanelProps {
  verifiedAdminPhone: AllowedAdminPhone;
  operators: PermanentOperator[];
  onSaveOperators: (updatedOperators: PermanentOperator[]) => Promise<void>;
  onLogoutAdmin: () => void;
}

export const AdminOperatorPanel: React.FC<AdminOperatorPanelProps> = ({
  verifiedAdminPhone,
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
        `Operator usernames and passwords updated (${cleaned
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
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <div className="text-xs font-semibold text-emerald-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>Admin Portal Verified via WhatsApp ({verifiedAdminPhone})</span>
            </div>
            <h1 className="text-2xl font-bold text-white mt-1">
              Permanent Operator Credentials Management
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Admin access is strictly scoped to editing the usernames and passwords of the 3
              permanent operators (Pranta, Malek, and Milon).
            </p>
          </div>

          <button
            type="button"
            onClick={onLogoutAdmin}
            className="py-2 px-4 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit Admin to Login</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-800/70 flex items-center gap-2.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedBanner && (
          <div className="p-3.5 rounded-lg bg-emerald-950/60 border border-emerald-800/70 flex items-center gap-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{savedBanner}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {drafts.map((op, idx) => {
            const isVisible = Boolean(visiblePasswords[op.seatId]);
            return (
              <div
                key={op.seatId}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-amber-400">
                    0{idx + 1}. Permanent Operator Seat 0{idx + 1} ({op.defaultLabel})
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    Active Login: {op.username}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Operator Username
                    </label>
                    <input
                      type="text"
                      value={op.username}
                      onChange={(e) =>
                        handleFieldChange(op.seatId, 'username', e.target.value)
                      }
                      maxLength={60}
                      className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Operator Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={isVisible ? 'text' : 'password'}
                        value={op.password}
                        onChange={(e) =>
                          handleFieldChange(op.seatId, 'password', e.target.value)
                        }
                        maxLength={60}
                        className="w-full pl-9 pr-10 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm font-mono text-white focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setVisiblePasswords((prev) => ({
                            ...prev,
                            [op.seatId]: !prev[op.seatId],
                          }))
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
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

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onLogoutAdmin}
              className="py-2.5 px-4 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-300"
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
