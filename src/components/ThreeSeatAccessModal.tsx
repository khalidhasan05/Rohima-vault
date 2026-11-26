import React, { useState } from 'react';
import { Shield, Fingerprint, KeyRound, Users, Check, X, AlertTriangle } from 'lucide-react';
import { PendingAuthRequest, VaultConfig } from '../types';
import { enrollOwnerBiometric, hashOwnerPin } from '../utils/security';

interface ThreeSeatAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  vaultConfig: VaultConfig;
  currentUserEmail: string;
  onRequestAuthorizedSave: (req: PendingAuthRequest) => void;
  onPersistVaultUpdate: (
    updates: {
      stationName: string;
      seat2Email: string;
      seat3Email: string;
      seat2Name: string;
      seat3Name: string;
      ownerPinHash: string;
      biometricCredentialId: string;
      biometricLabel: string;
    },
    authMethod: 'OWNER_PIN' | 'OWNER_FINGERPRINT'
  ) => Promise<void>;
}

export const ThreeSeatAccessModal: React.FC<ThreeSeatAccessModalProps> = ({
  isOpen,
  onClose,
  vaultConfig,
  currentUserEmail,
  onRequestAuthorizedSave,
  onPersistVaultUpdate,
}) => {
  const [stationName, setStationName] = useState(vaultConfig.stationName);
  const [seat2Email, setSeat2Email] = useState(vaultConfig.seat2Email);
  const [seat2Name, setSeat2Name] = useState(vaultConfig.seat2Name);
  const [seat3Email, setSeat3Email] = useState(vaultConfig.seat3Email);
  const [seat3Name, setSeat3Name] = useState(vaultConfig.seat3Name);
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [biometricCredId, setBiometricCredId] = useState(vaultConfig.biometricCredentialId);
  const [biometricLabel, setBiometricLabel] = useState(vaultConfig.biometricLabel);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleEnrollBiometric = async () => {
    setStatusNote('Enrolling device biometric sensor...');
    const result = await enrollOwnerBiometric(vaultConfig.ownerEmail, stationName);
    setBiometricCredId(result.credentialId);
    setBiometricLabel(result.label);
    setStatusNote(
      result.isNativeWebAuthn
        ? 'Hardware WebAuthn Passkey / Fingerprint enrolled. Click "Save Vault Policy" to commit.'
        : 'Owner Biometric Sensor calibrated. Click "Save Vault Policy" to commit.'
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanStation = stationName.trim().slice(0, 100);
    if (!cleanStation) {
      setFormError('Station name cannot be empty.');
      return;
    }

    const cleanSeat2Email = seat2Email.trim().toLowerCase().slice(0, 120);
    const cleanSeat3Email = seat3Email.trim().toLowerCase().slice(0, 120);

    if (cleanSeat2Email && !cleanSeat2Email.includes('@')) {
      setFormError('Seat 02 email must be a valid email address.');
      return;
    }
    if (cleanSeat3Email && !cleanSeat3Email.includes('@')) {
      setFormError('Seat 03 email must be a valid email address.');
      return;
    }
    if (newOwnerPin.trim() && newOwnerPin.trim().length < 4) {
      setFormError('New Owner Master PIN must be at least 4 characters.');
      return;
    }

    onRequestAuthorizedSave({
      title: 'Authorize 3-Seat Vault Access Update',
      summary: `Update strictly allowed 3-operator seats (${vaultConfig.ownerEmail}, ${
        cleanSeat2Email || 'Unassigned'
      }, ${cleanSeat3Email || 'Unassigned'}) and security credentials.`,
      execute: async (authMethod) => {
        const finalPinHash = newOwnerPin.trim()
          ? await hashOwnerPin(newOwnerPin.trim())
          : vaultConfig.ownerPinHash;

        await onPersistVaultUpdate(
          {
            stationName: cleanStation,
            seat2Email: cleanSeat2Email,
            seat3Email: cleanSeat3Email,
            seat2Name: seat2Name.trim().slice(0, 80) || 'Operator Seat 2',
            seat3Name: seat3Name.trim().slice(0, 80) || 'Operator Seat 3',
            ownerPinHash: finalPinHash,
            biometricCredentialId: biometricCredId,
            biometricLabel: biometricLabel,
          },
          authMethod
        );
        setNewOwnerPin('');
        onClose();
      },
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl p-6 text-slate-100 my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
              <Shield className="w-4 h-4" />
              <span>Zero-Trust 3-Operator Allowlist</span>
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              Three-Seat Worldwide Access & Owner Biometrics
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Only the 3 verified Google accounts listed below can read or modify this fuel pump
              credit ledger anywhere in the world.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 mt-5">
          {formError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800/70 flex items-center gap-2 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Fuel Station / Pump Name
            </label>
            <input
              type="text"
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              maxLength={100}
              className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* 3 Seats Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <span>Authorized Global Operator Seats (Max 3 People)</span>
              </h3>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                Active Seats: {vaultConfig.authorizedEmails.length} / 3
              </span>
            </div>

            {/* Seat 1: Owner */}
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-amber-400">
                  01. Station Owner & Master Authorizer (Locked)
                </div>
                <div className="text-sm font-mono text-white mt-0.5">{vaultConfig.ownerEmail}</div>
              </div>
              <div className="text-xs text-emerald-400 font-medium">
                {currentUserEmail === vaultConfig.ownerEmail ? 'Current Session' : 'Verified Owner'}
              </div>
            </div>

            {/* Seat 2 */}
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  02. Operator #1 Name / Role
                </label>
                <input
                  type="text"
                  value={seat2Name}
                  onChange={(e) => setSeat2Name(e.target.value)}
                  placeholder="e.g., Shift Manager (Morning)"
                  maxLength={80}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-md text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  02. Operator #1 Google Email
                </label>
                <input
                  type="email"
                  value={seat2Email}
                  onChange={(e) => setSeat2Email(e.target.value)}
                  placeholder="operator1@gmail.com"
                  maxLength={120}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-md text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Seat 3 */}
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  03. Operator #2 Name / Role
                </label>
                <input
                  type="text"
                  value={seat3Name}
                  onChange={(e) => setSeat3Name(e.target.value)}
                  placeholder="e.g., Shift Manager (Night)"
                  maxLength={80}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-md text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  03. Operator #2 Google Email
                </label>
                <input
                  type="email"
                  value={seat3Email}
                  onChange={(e) => setSeat3Email(e.target.value)}
                  placeholder="operator2@gmail.com"
                  maxLength={120}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-md text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Owner PIN & Biometric Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <span>Update Owner Master Password / PIN</span>
              </div>
              <input
                type="password"
                value={newOwnerPin}
                onChange={(e) => setNewOwnerPin(e.target.value)}
                placeholder="Leave blank to keep current PIN"
                maxLength={64}
                className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-md text-xs font-mono text-white focus:outline-none focus:border-amber-500"
              />
              <p className="text-xs text-slate-400">
                Required every time any of the 3 users modifies credit balances or statuses.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Fingerprint className="w-4 h-4 text-amber-400" />
                  <span>Owner Fingerprint Enrollment</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {biometricLabel || 'Owner Biometric Sensor Active'} · ID:{' '}
                  <span className="font-mono text-slate-300">
                    {biometricCredId ? `${biometricCredId.slice(0, 12)}...` : 'Ready'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={handleEnrollBiometric}
                className="w-full py-1.5 px-3 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium transition-colors"
              >
                Register / Calibrate Owner Fingerprint
              </button>
            </div>
          </div>

          {statusNote && (
            <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/60 flex items-center gap-2 text-xs text-emerald-300">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Save Vault Policy (Requires Owner Auth)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
