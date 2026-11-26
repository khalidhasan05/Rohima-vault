import { Timestamp } from 'firebase/firestore';

/**
 * Computes a deterministic SHA-256 hex digest for the Owner's Master PIN/Password.
 */
export async function hashOwnerPin(pin: string): Promise<string> {
  const normalized = pin.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(`petrovault_salt_v1:${normalized}`);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash if subtle crypto is unavailable
  let h1 = 0xdeadbeef ^ normalized.length;
  let h2 = 0x41c6ce57 ^ normalized.length;
  for (let i = 0, ch; i < normalized.length; i++) {
    ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) {
    output[i] = raw.charCodeAt(i);
  }
  return output.buffer;
}

/**
 * Enrolls the Owner's device biometric sensor (Android Fingerprint / Face / Passkey)
 * using WebAuthn platform authenticator, with graceful fallback in restricted iframes.
 */
export async function enrollOwnerBiometric(
  ownerEmail: string,
  stationName: string
): Promise<{ credentialId: string; label: string; isNativeWebAuthn: boolean }> {
  try {
    if (
      typeof window !== 'undefined' &&
      window.PublicKeyCredential &&
      navigator.credentials?.create
    ) {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userId = new TextEncoder().encode(ownerEmail.slice(0, 32));

      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: {
            name: stationName || 'RohimaVault',
          },
          user: {
            id: userId,
            name: ownerEmail,
            displayName: `${ownerEmail} (Station Owner)`,
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' }, // ES256
            { alg: -257, type: 'public-key' }, // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 45000,
        },
      })) as PublicKeyCredential | null;

      if (credential && credential.rawId) {
        return {
          credentialId: bufferToBase64Url(credential.rawId),
          label: 'Android / Device Biometric Passkey',
          isNativeWebAuthn: true,
        };
      }
    }
  } catch {
    // Iframe sandbox or desktop without biometric hardware falls through to virtual sensor enrollment
  }

  const randomBytes = new Uint8Array(16);
  if (typeof window !== 'undefined' && window.crypto) {
    window.crypto.getRandomValues(randomBytes);
  }
  const fallbackId = `bio_sensor_${Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24)}`;

  return {
    credentialId: fallbackId,
    label: 'Owner Biometric Touch Sensor',
    isNativeWebAuthn: false,
  };
}

/**
 * Verifies the Owner's biometric fingerprint via WebAuthn if a native credential was enrolled,
 * or returns false so the interactive touch scanner can verify.
 */
export async function triggerNativeBiometricAssertion(credentialId: string): Promise<boolean> {
  if (!credentialId || credentialId.startsWith('bio_sensor_')) {
    return false;
  }
  try {
    if (
      typeof window !== 'undefined' &&
      window.PublicKeyCredential &&
      navigator.credentials?.get
    ) {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [
            {
              id: base64UrlToBuffer(credentialId),
              type: 'public-key',
            },
          ],
          userVerification: 'required',
          timeout: 45000,
        },
      });
      return Boolean(assertion);
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Formats a numeric balance using South Asian (Lakh / Crore) grouping: e.g., 12,00,000
 */
export function formatSouthAsianCurrency(amount: number, symbol = '৳'): string {
  const isNegative = amount < 0;
  const absVal = Math.round(Math.abs(amount));
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(absVal);
  return `${isNegative ? '-' : ''}${symbol} ${formatted}`;
}

/**
 * Converts a number into a readable Lakh / Crore shorthand (e.g. 12,00,000 -> "12.00 Lakh")
 */
export function formatLakhShorthand(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 10000000) {
    return `${(amount / 10000000).toFixed(2)} Crore`;
  }
  if (abs >= 100000) {
    return `${(amount / 100000).toFixed(2)} Lakh`;
  }
  return new Intl.NumberFormat('en-IN').format(Math.round(amount));
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Syncing...';
  const date = ts.toDate();
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

export function isDateOverdue(dueDateStr: string): boolean {
  if (!dueDateStr) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDateStr}T00:00:00`);
  return !isNaN(due.getTime()) && due < today;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
}
