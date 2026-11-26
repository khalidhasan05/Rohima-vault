import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Fixed, non-user-controlled paths for server-side sheet persistence
const DATA_DIR = path.resolve(__dirname, 'src', 'data');
const MAIN_SHEET_PATH = path.resolve(DATA_DIR, 'mainSheet.json');

// Salted scrypt digest of the configured admin password (used when ADMIN_PASSWORD env var is unset)
const ADMIN_PASS_SALT = '653c04dfd5d9bb4c3fd136feeeb2a2a1';
const ADMIN_PASS_HASH =
  'a1fe8d849d1cb840b6158a6ebe21fcc8dfd3a1976d96425d98a836af63a8251f10bece0cfd674546c06cfe1dbbe3164dbefa7827fc9870823c16d9371da6dbe1';

// Session signing key: reads process.env.ADMIN_SESSION_SECRET with an in-memory random fallback
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

interface OperatorRecord {
  seatId: 'SEAT_1' | 'SEAT_2' | 'SEAT_3';
  role: 'OWNER' | 'OPERATOR_SEAT_2' | 'OPERATOR_SEAT_3';
  defaultLabel: string;
  username: string;
  password: string;
}

let serverOperators: OperatorRecord[] = [
  { seatId: 'SEAT_1', role: 'OWNER', defaultLabel: 'Pranta', username: 'Pranta', password: '1234' },
  { seatId: 'SEAT_2', role: 'OPERATOR_SEAT_2', defaultLabel: 'Malek', username: 'Malek', password: '1234' },
  { seatId: 'SEAT_3', role: 'OPERATOR_SEAT_3', defaultLabel: 'Milon', username: 'Milon', password: '1234' },
];

// Simple in-memory rate limiter for login attempts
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

function readMainSheetFile(): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(MAIN_SHEET_PATH)) return null;
    const raw = fs.readFileSync(MAIN_SHEET_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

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
    res.json({ ok: true, token });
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

  // Admin updates server-side operator credentials list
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
    res.json({ ok: true });
  });

  // Operator Session Token Issuance (for syncing mainSheet.json safely)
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
      res.status(401).json({ error: 'Invalid operator credentials.' });
      return;
    }

    loginAttempts.delete(clientKey);
    const token = issueSessionToken('OPERATOR', matched.username);
    res.json({ ok: true, token });
  });

  // Read Main Default Sheet (authenticated operators/admin)
  app.get('/api/ledger', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['OPERATOR', 'ADMIN'])) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const sheet = readMainSheetFile();
    res.json({ ok: true, sheet });
  });

  // Persist Current Sheet as Default Main Sheet in src/data/mainSheet.json
  app.post('/api/ledger/save', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    if (!token || !verifySessionToken(token, ['OPERATOR', 'ADMIN'])) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const { customers, transactions, auditLogs } = req.body ?? {};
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

    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const snapshot = {
        synced: true,
        updatedAt: new Date().toISOString(),
        customers,
        transactions,
        auditLogs,
      };
      fs.writeFileSync(MAIN_SHEET_PATH, JSON.stringify(snapshot, null, 2), 'utf8');
      res.json({ ok: true, updatedAt: snapshot.updatedAt });
    } catch {
      res.status(500).json({ error: 'Failed to save main sheet.' });
    }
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
    console.log(`RohimaVault server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
