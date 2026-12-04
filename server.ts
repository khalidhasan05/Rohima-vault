import 'dotenv/config';
import express from 'express';
import type { Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Fixed, non-user-controlled paths for server-authoritative persistence
const DATA_DIR = path.resolve(__dirname, 'src', 'data');
const MAIN_SHEET_PATH = path.resolve(DATA_DIR, 'mainSheet.json');
const OPERATORS_PATH = path.resolve(DATA_DIR, 'operators.json');
const SESSION_SECRET_PATH = path.resolve(DATA_DIR, '.session_secret');

// Salted scrypt digest of the configured admin password (used when ADMIN_PASSWORD env var is unset)
const ADMIN_PASS_SALT = '653c04dfd5d9bb4c3fd136feeeb2a2a1';
const ADMIN_PASS_HASH =
  'a1fe8d849d1cb840b6158a6ebe21fcc8dfd3a1976d96425d98a836af63a8251f10bece0cfd674546c06cfe1dbbe3164dbefa7827fc9870823c16d9371da6dbe1';

// Session signing key: prefers process.env.ADMIN_SESSION_SECRET, otherwise persists one locally
// so server restarts never invalidate active operator sessions or cause silent save failures.
function loadOrCreateSessionSecret(): string {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  try {
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const existing = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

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
  customers: unknown[];
  transactions: unknown[];
  auditLogs: unknown[];
}

const DEFAULT_OPERATORS: OperatorRecord[] = [
  { seatId: 'SEAT_1', role: 'OWNER', defaultLabel: 'Pranta', username: 'Pranta', password: '1234' },
  { seatId: 'SEAT_2', role: 'OPERATOR_SEAT_2', defaultLabel: 'Malek', username: 'Malek', password: '1234' },
  { seatId: 'SEAT_3', role: 'OPERATOR_SEAT_3', defaultLabel: 'Milon', username: 'Milon', password: '1234' },
];

function atomicWriteJson(filePath: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  const fd = fs.openSync(tmpPath, 'w', 0o644);
  try {
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
}

function loadOperatorsFromDisk(): OperatorRecord[] {
  try {
    if (fs.existsSync(OPERATORS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(OPERATORS_PATH, 'utf8')) as OperatorRecord[];
      if (Array.isArray(parsed) && parsed.length === 3) {
        return parsed;
      }
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_OPERATORS.map((op) => ({ ...op }));
}

function loadLedgerFromDisk(): LedgerSnapshot {
  try {
    if (fs.existsSync(MAIN_SHEET_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MAIN_SHEET_PATH, 'utf8')) as Partial<LedgerSnapshot>;
      if (parsed && Array.isArray(parsed.customers)) {
        return {
          synced: Boolean(parsed.synced),
          version: typeof parsed.version === 'number' && parsed.version >= 1 ? parsed.version : 1,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'System',
          customers: parsed.customers,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        };
      }
    }
  } catch {
    // fallback to empty snapshot
  }
  return {
    synced: false,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System',
    customers: [],
    transactions: [],
    auditLogs: [],
  };
}

let serverOperators: OperatorRecord[] = loadOperatorsFromDisk();
let authoritativeLedger: LedgerSnapshot = loadLedgerFromDisk();

// Real-Time Server-Sent Events (SSE) Subscribers
const sseClients = new Set<Response>();

// Short-lived single-use SSE stream tickets (avoids putting Bearer tokens in URLs)
const streamTickets = new Map<string, { role: 'ADMIN' | 'OPERATOR'; sub: string; exp: number }>();

function broadcastSseEvent(eventName: string, payload: unknown): void {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Keepalive ping every 25s so proxies & mobile networks keep SSE alive
setInterval(() => {
  const now = Date.now();
  for (const [ticket, info] of streamTickets.entries()) {
    if (info.exp <= now) streamTickets.delete(ticket);
  }
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000);

// Rate limiter for login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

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

function issueSessionToken(role: 'ADMIN' | 'OPERATOR', subject: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      role,
      sub: subject,
      iat: Date.now(),
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(
  token: string,
  allowedRoles: Array<'ADMIN' | 'OPERATOR'>
): { role: 'ADMIN' | 'OPERATOR'; sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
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

function extractBearer(authHeader: string | undefined): string {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function getPublicOperators() {
  return serverOperators.map(({ seatId, role, defaultLabel, username }) => ({
    seatId,
    role,
    defaultLabel,
    username,
  }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Never allow browser or proxy caching on live API endpoints
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Public login metadata (operator seat names only — never exposes passwords)
  app.get('/api/operators/public', (_req, res) => {
    res.json({
      ok: true,
      operators: getPublicOperators(),
      totalCustomersCount: authoritativeLedger.customers.length,
    });
  });

  // Admin Password Verification Endpoint
  app.post('/api/admin/login', (req, res) => {
    const clientKey = `admin:${req.ip || 'unknown'}`;
    const now = Date.now();
    const record = loginAttempts.get(clientKey);
    if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }

    if (!verifyAdminPassword(password)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttempts.set(clientKey, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + WINDOW_MS,
      });
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    loginAttempts.delete(clientKey);
    const token = issueSessionToken('ADMIN', 'admin');
    res.json({ ok: true, token, operators: serverOperators });
  });

  // Verify Bearer Admin Session Token
  app.get('/api/admin/session', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['ADMIN'])) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true });
  });

  // Admin fetches full operator credentials list
  app.get('/api/admin/operators', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['ADMIN'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }
    res.json({ ok: true, operators: serverOperators });
  });

  // Admin updates server-side operator credentials & broadcasts public names live
  app.post('/api/admin/operators', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['ADMIN'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const incoming = req.body?.operators;
    if (!Array.isArray(incoming) || incoming.length !== 3) {
      res.status(400).json({ error: 'Exactly 3 operator seats are required.' });
      return;
    }

    const validSeats: Array<'SEAT_1' | 'SEAT_2' | 'SEAT_3'> = ['SEAT_1', 'SEAT_2', 'SEAT_3'];
    const cleaned: OperatorRecord[] = [];
    for (let i = 0; i < 3; i++) {
      const op = incoming[i];
      if (
        !op ||
        typeof op.username !== 'string' ||
        typeof op.password !== 'string' ||
        !op.username.trim() ||
        !op.password.trim()
      ) {
        res.status(400).json({ error: 'Invalid operator payload.' });
        return;
      }
      cleaned.push({
        seatId: validSeats[i],
        role: serverOperators[i].role,
        defaultLabel: serverOperators[i].defaultLabel,
        username: op.username.trim().slice(0, 60),
        password: op.password.trim().slice(0, 60),
      });
    }

    serverOperators = cleaned;
    try {
      atomicWriteJson(OPERATORS_PATH, serverOperators);
    } catch {
      // Keep in-memory state if disk is read-only
    }
    broadcastSseEvent('operators:updated', { operators: getPublicOperators() });
    res.json({ ok: true, operators: serverOperators });
  });

  // Operator Login (verified strictly on server against latest live operator credentials)
  app.post('/api/operator/login', (req, res) => {
    const clientKey = `op:${req.ip || 'unknown'}`;
    const now = Date.now();
    const record = loginAttempts.get(clientKey);
    if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const matched = serverOperators.find(
      (op) => op.username.toLowerCase() === username.toLowerCase()
    );

    if (!matched || !constantTimeStringEqual(password, matched.password)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      loginAttempts.set(clientKey, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + WINDOW_MS,
      });
      res.status(401).json({ error: 'Incorrect operator username or password.' });
      return;
    }

    loginAttempts.delete(clientKey);
    const token = issueSessionToken('OPERATOR', matched.username);
    res.json({
      ok: true,
      token,
      operator: {
        seatId: matched.seatId,
        role: matched.role,
        defaultLabel: matched.defaultLabel,
        username: matched.username,
      },
    });
  });

  // Read Authoritative Live Ledger (supports ?sinceVersion= to skip unchanged reads)
  app.get('/api/ledger', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['OPERATOR', 'ADMIN'])) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const sinceVersion = Number(req.query.sinceVersion || 0);
    if (
      Number.isFinite(sinceVersion) &&
      sinceVersion > 0 &&
      authoritativeLedger.version <= sinceVersion
    ) {
      res.json({ ok: true, unchanged: true, version: authoritativeLedger.version });
      return;
    }
    res.json({ ok: true, unchanged: false, ledger: authoritativeLedger });
  });

  // Save & Broadcast Live Ledger Update to ALL Connected Clients Everywhere
  app.post('/api/ledger/save', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    const session = token ? verifySessionToken(token, ['OPERATOR', 'ADMIN']) : null;
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { customers, transactions, auditLogs, clientId, clientVersion } = req.body ?? {};
    if (
      !Array.isArray(customers) ||
      !Array.isArray(transactions) ||
      !Array.isArray(auditLogs) ||
      customers.length > 5000 ||
      transactions.length > 25000 ||
      auditLogs.length > 25000
    ) {
      res.status(400).json({ error: 'Invalid ledger payload.' });
      return;
    }

    const parsedClientVersion =
      typeof clientVersion === 'number' && Number.isFinite(clientVersion) && clientVersion > 0
        ? Math.floor(clientVersion)
        : 0;
    const nextVersion = Math.max(authoritativeLedger.version, parsedClientVersion) + 1;
    const updatedAt = new Date().toISOString();
    const updatedBy = session.sub || 'Operator';

    authoritativeLedger = {
      synced: true,
      version: nextVersion,
      updatedAt,
      updatedBy,
      customers,
      transactions,
      auditLogs,
    };

    try {
      atomicWriteJson(MAIN_SHEET_PATH, authoritativeLedger);
    } catch {
      // Keep authoritative in-memory live state even if filesystem is read-only
    }

    broadcastSseEvent('ledger:updated', {
      ...authoritativeLedger,
      clientId: typeof clientId === 'string' ? clientId.slice(0, 64) : '',
    });

    res.json({ ok: true, version: nextVersion, updatedAt });
  });

  // Issue Single-Use 30-Second Ticket for Real-Time SSE Stream
  app.post('/api/ledger/stream-ticket', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    const session = token ? verifySessionToken(token, ['OPERATOR', 'ADMIN']) : null;
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ticket = crypto.randomBytes(24).toString('hex');
    streamTickets.set(ticket, {
      role: session.role,
      sub: session.sub,
      exp: Date.now() + 30_000,
    });
    res.json({ ok: true, ticket });
  });

  // Real-Time Server-Sent Events Stream (pushes every change live to all connected devices)
  app.get('/api/ledger/stream', (req, res) => {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const ticketInfo = ticket ? streamTickets.get(ticket) : undefined;
    if (!ticketInfo || ticketInfo.exp <= Date.now()) {
      res.status(401).json({ error: 'Invalid or expired stream ticket.' });
      return;
    }
    streamTickets.delete(ticket);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);

    // Send immediate authoritative snapshot upon connection / reconnection
    res.write(`event: ledger:init\ndata: ${JSON.stringify(authoritativeLedger)}\n\n`);
    res.write(
      `event: operators:updated\ndata: ${JSON.stringify({ operators: getPublicOperators() })}\n\n`
    );

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RohimaVault live server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
