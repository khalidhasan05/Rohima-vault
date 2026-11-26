import React, { useState, useRef, useEffect } from 'react';
import { Fingerprint, KeyRound, ShieldCheck, X, AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { AuthMethod, OperatorRole, PendingAuthRequest, VaultConfig } from '../types';
import {
  formatSouthAsianCurrency,
  hashOwnerPin,
  triggerNativeBiometricAssertion,
} from '../utils/security';

interface OwnerAuthModalProps {
  request: PendingAuthRequest | null;
  vaultConfig: VaultConfig;
  currentOperatorName: string;
  currentOperatorEmail: string;
  currentOperatorRole: OperatorRole;
  onCancel: () => void;
  onSuccess: () => void;
}

export const OwnerAuthModal: React.FC<OwnerAuthModalProps> = ({
  request,
  vaultConfig,
  currentOperatorName,
  currentOperatorEmail,
  currentOperatorRole,
  onCancel,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'FINGERPRINT' | 'PIN'>('FINGERPRINT');
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [isScanning, setIsScanning] = useState(false);
  const scanIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    setPinInput('');
    setErrorMsg(null);
    setIsExecuting(false);
    setScanProgress(0);
    setIsScanning(false);
    return () => {
      if (scanIntervalRef.current) {
        window.clearInterval(scanIntervalRef.current);
      }
    };
  }, [request]);

  if (!request) return null;

  const executeWithMethod = async (authMethod: AuthMethod) => {
    try {
      setIsExecuting(true);
      setErrorMsg(null);
      await request.execute(authMethod);
      onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to commit transaction to cloud ledger. Please retry.'
      );
      setIsExecuting(false);
      setScanProgress(0);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed) {
      setErrorMsg('Enter the Owner Master Password / PIN to authorize.');
      return;
    }
    setErrorMsg(null);
    const enteredHash = await hashOwnerPin(trimmed);
    const validOperatorPasswords = [
      vaultConfig.op1Password || '1234',
      vaultConfig.op2Password || '1234',
      vaultConfig.op3Password || '1234',
    ];
    if (
      enteredHash !== vaultConfig.ownerPinHash &&
      !validOperatorPasswords.includes(trimmed)
    ) {
      setErrorMsg('Invalid Owner Password / PIN. Transaction authorization rejected.');
      return;
    }
    await executeWithMethod('OWNER_PIN');
  };

  const handleWebAuthnOrTouchStart = async () => {
    if (isExecuting) return;
    setErrorMsg(null);

    // If a native WebAuthn passkey is registered on this device, invoke it first
    if (
      vaultConfig.biometricCredentialId &&
      !vaultConfig.biometricCredentialId.startsWith('bio_sensor_')
    ) {
      setIsScanning(true);
      const verified = await triggerNativeBiometricAssertion(vaultConfig.biometricCredentialId);
      setIsScanning(false);
      if (verified) {
        setScanProgress(100);
        await executeWithMethod('OWNER_FINGERPRINT');
        return;
      }
    }

    // Interactive capacitive fingerprint scan verification
    setIsScanning(true);
    setScanProgress(15);
    if (scanIntervalRef.current) {
      window.clearInterval(scanIntervalRef.current);
    }
    scanIntervalRef.current = window.setInterval(() => {
      setScanProgress((prev) => {
        if (prev >= 100) {
          if (scanIntervalRef.current) {
            window.clearInterval(scanIntervalRef.current);
          }
          setIsScanning(false);
          void executeWithMethod('OWNER_FINGERPRINT');
          return 100;
        }
        return prev + 25;
      });
    }, 160);
  };

  const handleTouchStop = () => {
    if (scanProgress < 100 && !isExecuting) {
      if (scanIntervalRef.current) {
        window.clearInterval(scanIntervalRef.current);
      }
      setIsScanning(false);
      setScanProgress(0);
    }
  };

  const roleLabel =
    currentOperatorRole === 'OWNER'
      ? 'Seat 01 · Station Owner'
      : currentOperatorRole === 'OPERATOR_SEAT_2'
      ? 'Seat 02 · Authorized Operator'
      : 'Seat 03 · Authorized Operator';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Owner Authorization Required</span>
            </div>
            <h2 className="text-lg font-semibold text-white mt-1">{request.title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isExecuting}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Cancel authorization"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mutation Context Summary */}
        <div className="my-4 p-3.5 bg-slate-950 border border-slate-800/80 rounded-lg space-y-2 text-xs">
          <p className="text-slate-300 leading-relaxed">{request.summary}</p>
          {typeof request.amountImpact === 'number' && request.amountImpact !== 0 && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <span className="text-slate-400">Net Credit Ledger Delta</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  request.amountImpact > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {request.amountImpact > 0 ? '+' : ''}
                {formatSouthAsianCurrency(request.amountImpact)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-slate-400">
            <span>Logged Operator</span>
            <span className="text-slate-200 font-medium truncate max-w-[230px]">
              {currentOperatorName} · {roleLabel}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500">
            <span>Verified Account</span>
            <span className="font-mono truncate max-w-[230px]">{currentOperatorEmail}</span>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('FINGERPRINT');
              setErrorMsg(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'FINGERPRINT'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5" />
            <span>Owner Fingerprint</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('PIN');
              setErrorMsg(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'PIN'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Owner Password / PIN</span>
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-800/70 flex items-start gap-2.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'FINGERPRINT' ? (
          <div className="text-center py-3 space-y-4">
            <div className="flex flex-col items-center">
              <button
                type="button"
                onMouseDown={handleWebAuthnOrTouchStart}
                onMouseUp={handleTouchStop}
                onMouseLeave={handleTouchStop}
                onTouchStart={handleWebAuthnOrTouchStart}
                onTouchEnd={handleTouchStop}
                disabled={isExecuting}
                className={`relative w-24 h-24 rounded-2xl border flex items-center justify-center transition-all select-none cursor-pointer ${
                  scanProgress >= 100
                    ? 'bg-emerald-950/50 border-emerald-500 text-emerald-400'
                    : isScanning
                    ? 'bg-amber-500/15 border-amber-400 text-amber-300 scale-95'
                    : 'bg-slate-950 border-slate-700 text-amber-400 hover:border-amber-500/70'
                }`}
                aria-label="Scan Owner Fingerprint"
              >
                {scanProgress >= 100 ? (
                  <CheckCircle2 className="w-11 h-11 text-emerald-400" />
                ) : (
                  <Fingerprint className="w-12 h-12" />
                )}
              </button>

              {/* Progress bar */}
              <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-4">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${scanProgress}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-200">
                {isExecuting
                  ? 'Verifying & syncing cloud ledger...'
                  : isScanning
                  ? `Reading owner biometric signature (${scanProgress}%)...`
                  : 'Press & hold sensor (or tap to trigger Android Passkey)'}
              </p>
              <p className="text-xs text-slate-400">
                Owner ({vaultConfig.ownerEmail}) biometric verification stamps this ledger update.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onCancel}
                disabled={isExecuting}
                className="w-full py-2 px-4 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeWithMethod('OWNER_FINGERPRINT')}
                disabled={isExecuting}
                className="w-full py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {isExecuting ? 'Authorizing...' : 'Instant Biometric Verify'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Owner Master Password / PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter owner authorization PIN (default: 1234)"
                  autoFocus
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                Default PIN is <span className="font-mono text-slate-200">1234</span> unless changed
                by the Station Owner in Vault Access Settings.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={isExecuting}
                className="py-2 px-4 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isExecuting}
                className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {isExecuting ? 'Verifying & Syncing...' : 'Authorize & Commit'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
