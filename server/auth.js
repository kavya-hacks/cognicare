// Password hashing (scrypt) and signed session tokens (HMAC-SHA256).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function hashSecret(secret, salt = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(String(secret), salt, 32).toString('hex');
  return `${salt}:${h}`;
}

export function checkSecret(secret, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, h] = stored.split(':');
  const test = crypto.scryptSync(String(secret), salt, 32);
  const real = Buffer.from(h, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

export function loadSecret(dataDir) {
  if (process.env.COGNICARE_SECRET) return process.env.COGNICARE_SECRET;
  const f = path.join(dataDir, '.secret');
  try { return fs.readFileSync(f, 'utf8'); } catch { /* create */ }
  const s = crypto.randomBytes(32).toString('hex');
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(f, s); } catch { /* memory only */ }
  return s;
}

const b64 = (s) => Buffer.from(s).toString('base64url');

export function signToken(payload, secret, ttlHours = 12) {
  const body = b64(JSON.stringify({ ...payload, exp: Date.now() + ttlHours * 3600e3 }));
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const good = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

// Login lock (FR-2): 3 wrong tries -> 60 s lock, tracked per client key.
export function createLimiter({ max = 3, lockMs = 60_000 } = {}) {
  const m = new Map();
  return {
    check(key) {
      const s = m.get(key);
      if (s && s.until > Date.now()) return Math.ceil((s.until - Date.now()) / 1000);
      return 0;
    },
    fail(key) {
      const s = m.get(key) || { n: 0, until: 0 };
      s.n++;
      if (s.n >= max) { s.until = Date.now() + lockMs; s.n = 0; }
      m.set(key, s);
    },
    ok(key) { m.delete(key); },
  };
}
