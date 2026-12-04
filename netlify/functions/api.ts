import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import mainSheetSeed from '../../src/data/mainSheet.json';

// Salted scrypt digest of the configured admin password (used when ADMIN_PASSWORD env var is unset)
const ADMIN_PASS_SALT = '653c04dfd5d9bb4c3fd136feeeb2a2a1';
const ADMIN_PASS_HASH =
  'a1fe8d849d1cb840b6158a6ebe21fcc8dfd3a1976d96425d98a836af63a8251f10bece0cfd674546c06cfe1dbbe3164dbefa7827fc9870823c16d9371da6dbe1';

const STORE_NAME = 'rohimavault-ledger';
const LEDGER_BLOB_KEY = 'ledger';
const OPERATORS_BLOB_KEY = 'operators';
const SESSION_SECRET_BLOB_KEY = 'session_secret';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface OperatorRecord {
  seatId: 'SEAT_1' | 'SEAT_2' | 'SEAT_3';
  role: 'OWNER' | 'OPERATOR_SEAT_2' | 'OPERATOR_SEAT_3';
  defaultLabel: string;
  username: string;
  password: string;
}

interface LedgerSnapshot {
  synced: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string;
  clientId?: string;
  customers: unknown[];
  transactions: unknown[];
  auditLogs: unknown[];
}

const DEFAULT_OPERATORS: OperatorRecord[] = [
  { seatId: 'SEAT_1', role: 'OWNER', defaultLabel: 'Pranta', username: 'Pranta', password: '1234' },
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

const NO_CACHE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

let cachedSessionSecret: string | null = null;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: NO_CACHE_HEADERS,
  });
}

function getVaultStore() {
  return getStore({
    name: STORE_NAME,
    consistency: 'strong',
  });
}

function getSeededOperators(): OperatorRecord[] {
  return DEFAULT_OPERATORS.map((op) => ({ ...op }));
}

function getSeededLedger(): LedgerSnapshot {
  const parsed = mainSheetSeed as unknown as Partial<LedgerSnapshot>;
  return {
    synced: Boolean(parsed?.synced ?? true),
    version: typeof parsed?.version === 'number' && parsed.version >= 1 ? parsed.version : 1,
    updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    updatedBy: typeof parsed?.updatedBy === 'string' ? parsed.updatedBy : 'System',
    customers: Array.isArray(parsed?.customers) ? parsed.customers : [],
    transactions: Array.isArray(parsed?.transactions) ? parsed.transactions : [],
    auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs : [],
  };
}

async function getSessionSecret(): Promise<string> {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (cachedSessionSecret) {
    return cachedSessionSecret;
  }

  try {
    const store = getVaultStore();
    const existing = await store.get(SESSION_SECRET_BLOB_KEY, { type: 'text' });
    if (existing && existing.trim().length >= 32) {
      cachedSessionSecret = existing.trim();
      return cachedSessionSecret;
    }

    const generated = crypto.randomBytes(32).toString('hex');
    await store.set(SESSION_SECRET_BLOB_KEY, generated);
    cachedSessionSecret = generated;
    return generated;
  } catch {
    // Deterministic fallback derived from admin hash so cold starts still verify tokens
    cachedSessionSecret = crypto
      .createHash('sha256')
      .update(`${ADMIN_PASS_SALT}:${ADMIN_PASS_HASH}:rohimavault`)
      .digest('hex');
    return cachedSessionSecret;
  }
}

async function loadOperators(): Promise<OperatorRecord[]> {
  try {
    const store = getVaultStore();
    const stored = (await store.get(OPERATORS_BLOB_KEY, {
      type: 'json',
    })) as OperatorRecord[] | null;
    if (Array.isArray(stored) && stored.length === 3) {
      return stored;
    }
    const seeded = getSeededOperators();
    await store.setJSON(OPERATORS_BLOB_KEY, seeded);
    return seeded;
  } catch {
    return getSeededOperators();
  }
}

async function saveOperators(operators: OperatorRecord[]): Promise<void> {
  const store = getVaultStore();
  await store.setJSON(OPERATORS_BLOB_KEY, operators);
}

async function loadLedger(): Promise<LedgerSnapshot> {
  const seeded = getSeededLedger();
  try {
    const store = getVaultStore();
    const stored = (await store.get(LEDGER_BLOB_KEY, {
      type: 'json',
    })) as Partial<LedgerSnapshot> | null;

    if (stored && Array.isArray(stored.customers)) {
      const normalizedStored: LedgerSnapshot = {
        synced: Boolean(stored.synced),
        version: typeof stored.version === 'number' && stored.version >= 1 ? stored.version : 1,
        updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : seeded.updatedAt,
        updatedBy: typeof stored.updatedBy === 'string' ? stored.updatedBy : 'System',
        clientId: typeof stored.clientId === 'string' ? stored.clientId : '',
        customers: stored.customers,
        transactions: Array.isArray(stored.transactions) ? stored.transactions : [],
        auditLogs: Array.isArray(stored.auditLogs) ? stored.auditLogs : [],
      };

      // Prefer bundled mainSheet.json only if a newer GitHub push explicitly bumped the version
      if (seeded.version > normalizedStored.version && seeded.customers.length > 0) {
        await store.setJSON(LEDGER_BLOB_KEY, seeded);
        return seeded;
      }

      return normalizedStored;
    }

    await store.setJSON(LEDGER_BLOB_KEY, seeded);
    return seeded;
  } catch {
    return seeded;
  }
}

async function saveLedger(ledger: LedgerSnapshot): Promise<void> {
  const store = getVaultStore();
  await store.setJSON(LEDGER_BLOB_KEY, ledger);
}

function verifyAdminPassword(candidate: string): boolean {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envPassword) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPassword).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const derived = crypto.scryptSync(candidate, ADMIN_PASS_SALT, 64);
  const expected = Buffer.from(ADMIN_PASS_HASH, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function issueSessionToken(role: 'ADMIN' | 'OPERATOR', subject: string): Promise<string> {
  const secret = await getSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({
      role,
      sub: subject,
      iat: Date.now(),
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    })
  ).toString('base64url');

  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

async function verifySessionToken(
  token: string,
  allowedRoles: Array<'ADMIN' | 'OPERATOR'>
): Promise<{ role: 'ADMIN' | 'OPERATOR'; sub: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const secret = await getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      sub?: string;
      exp?: number;
    };
    if (
      (parsed.role === 'ADMIN' || parsed.role === 'OPERATOR') &&
      allowedRoles.includes(parsed.role) &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return { role: parsed.role, sub: typeof parsed.sub === 'string' ? parsed.sub : '' };
    }
    return null;
  } catch {
    return null;
  }
}

function extractBearer(req: Request): string {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function getPublicOperators(operators: OperatorRecord[]) {
  return operators.map(({ seatId, role, defaultLabel, username }) => ({
    seatId,
    role,
    defaultLabel,
    username,
  }));
}

function resolveApiRoute(req: Request): string {
  const url = new URL(req.url);
  let pathname = url.pathname;
  if (pathname.startsWith('/.netlify/functions/api')) {
    pathname = pathname.slice('/.netlify/functions/api'.length);
  } else if (pathname.startsWith('/api')) {
    pathname = pathname.slice('/api'.length);
  }
  const normalized = pathname.replace(/\/+$/, '');
  return normalized || '/';
}

async function parseJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const route = resolveApiRoute(req);
  const method = req.method.toUpperCase();

  try {
    // 1. Public login metadata (operator seat names only — never exposes passwords)
    if (method === 'GET' && route === '/operators/public') {
      const [operators, ledger] = await Promise.all([loadOperators(), loadLedger()]);
      return jsonResponse({
        ok: true,
        operators: getPublicOperators(operators),
        totalCustomersCount: ledger.customers.length,
      });
    }

    // 2. Admin Password Verification
    if (method === 'POST' && route === '/admin/login') {
      const body = await parseJsonBody(req);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password) {
        return jsonResponse({ error: 'Please enter the admin password.' }, 400);
      }

      if (!verifyAdminPassword(password)) {
        return jsonResponse({ error: 'Incorrect admin password.' }, 401);
      }

      const [token, operators] = await Promise.all([
        issueSessionToken('ADMIN', 'admin'),
        loadOperators(),
      ]);
      return jsonResponse({ ok: true, token, operators });
    }

    // 3. Verify Bearer Admin Session Token
    if (method === 'GET' && route === '/admin/session') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['ADMIN']) : null;
      if (!session) {
        return jsonResponse({ ok: false }, 401);
      }
      return jsonResponse({ ok: true });
    }

    // 4. Admin fetches full operator credentials list
    if (method === 'GET' && route === '/admin/operators') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['ADMIN']) : null;
      if (!session) {
        return jsonResponse({ error: 'Admin authorization required.' }, 401);
      }
      const operators = await loadOperators();
      return jsonResponse({ ok: true, operators });
    }

    // 5. Admin updates operator credentials in shared Netlify Blobs storage
    if (method === 'POST' && route === '/admin/operators') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['ADMIN']) : null;
      if (!session) {
        return jsonResponse({ error: 'Admin authorization required.' }, 401);
      }

      const body = await parseJsonBody(req);
      const incoming = body.operators;
      if (!Array.isArray(incoming) || incoming.length !== 3) {
        return jsonResponse({ error: 'Exactly 3 operator seats are required.' }, 400);
      }

      const existing = await loadOperators();
      const validSeats: Array<'SEAT_1' | 'SEAT_2' | 'SEAT_3'> = ['SEAT_1', 'SEAT_2', 'SEAT_3'];
      const cleaned: OperatorRecord[] = [];
      for (let i = 0; i < 3; i++) {
        const op = incoming[i] as Partial<OperatorRecord> | undefined;
        if (
          !op ||
          typeof op.username !== 'string' ||
          typeof op.password !== 'string' ||
          !op.username.trim() ||
          !op.password.trim()
        ) {
          return jsonResponse({ error: 'Invalid operator payload.' }, 400);
        }
        cleaned.push({
          seatId: validSeats[i],
          role: existing[i].role,
          defaultLabel: existing[i].defaultLabel,
          username: op.username.trim().slice(0, 60),
          password: op.password.trim().slice(0, 60),
        });
      }

      await saveOperators(cleaned);
      return jsonResponse({ ok: true, operators: cleaned });
    }

    // 6. Operator Login
    if (method === 'POST' && route === '/operator/login') {
      const body = await parseJsonBody(req);
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const operators = await loadOperators();
      const matched = operators.find(
        (op) => op.username.toLowerCase() === username.toLowerCase()
      );

      if (!matched || !constantTimeStringEqual(password, matched.password)) {
        return jsonResponse({ error: 'Incorrect operator username or password.' }, 401);
      }

      const token = await issueSessionToken('OPERATOR', matched.username);
      return jsonResponse({
        ok: true,
        token,
        operator: {
          seatId: matched.seatId,
          role: matched.role,
          defaultLabel: matched.defaultLabel,
          username: matched.username,
        },
      });
    }

    // 7. Read Authoritative Live Ledger (supports ?sinceVersion= to skip unchanged reads)
    if (method === 'GET' && route === '/ledger') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['OPERATOR', 'ADMIN']) : null;
      if (!session) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }
      const ledger = await loadLedger();
      const sinceParam = new URL(req.url).searchParams.get('sinceVersion');
      const sinceVersion = sinceParam ? Number(sinceParam) : 0;
      if (Number.isFinite(sinceVersion) && sinceVersion > 0 && ledger.version <= sinceVersion) {
        return jsonResponse({ ok: true, unchanged: true, version: ledger.version });
      }
      return jsonResponse({ ok: true, unchanged: false, ledger });
    }

    // 8. Save Authoritative Live Ledger Update
    if (method === 'POST' && route === '/ledger/save') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['OPERATOR', 'ADMIN']) : null;
      if (!session) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }

      const body = await parseJsonBody(req);
      const { customers, transactions, auditLogs, clientId, clientVersion } = body;
      if (
        !Array.isArray(customers) ||
        !Array.isArray(transactions) ||
        !Array.isArray(auditLogs) ||
        customers.length > 5000 ||
        transactions.length > 25000 ||
        auditLogs.length > 25000
      ) {
        return jsonResponse({ error: 'Invalid ledger payload.' }, 400);
      }

      const currentLedger = await loadLedger();
      const parsedClientVersion =
        typeof clientVersion === 'number' && Number.isFinite(clientVersion) && clientVersion > 0
          ? Math.floor(clientVersion)
          : 0;
      const nextVersion = Math.max(currentLedger.version, parsedClientVersion) + 1;
      const updatedAt = new Date().toISOString();
      const updatedBy = session.sub || 'Operator';
      const normalizedClientId = typeof clientId === 'string' ? clientId.slice(0, 64) : '';

      const nextLedger: LedgerSnapshot = {
        synced: true,
        version: nextVersion,
        updatedAt,
        updatedBy,
        clientId: normalizedClientId,
        customers,
        transactions,
        auditLogs,
      };

      await saveLedger(nextLedger);
      return jsonResponse({ ok: true, version: nextVersion, updatedAt });
    }

    // 9. Serverless Sync Handshake (syncs immediately on change; checks quietly only if version changed)
    if (method === 'POST' && route === '/ledger/stream-ticket') {
      const token = extractBearer(req);
      const session = token ? await verifySessionToken(token, ['OPERATOR', 'ADMIN']) : null;
      if (!session) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }
      return jsonResponse({
        ok: true,
        mode: 'poll',
        pollIntervalMs: 15000,
      });
    }

    return jsonResponse({ ok: false, error: 'API endpoint not found.' }, 404);
  } catch (err) {
    console.error('Netlify API error:', err);
    return jsonResponse(
      { ok: false, error: 'Server error while processing request. Please try again.' },
      500
    );
  }
}

export const config: Config = {
  path: ['/api/*', '/.netlify/functions/api/*'],
};
