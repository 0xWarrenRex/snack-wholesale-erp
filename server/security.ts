import crypto from 'crypto';
import type { UserAccount } from '../src/types/erp';

export interface StoredUserAccount extends UserAccount {
  passwordHash: string;
}

export interface SessionPayload {
  userId: string;
  companyId: string;
  jti: string;
  exp: number;
}

const WEAK_PASSWORDS = new Set([
  '123456',
  '12345678',
  '123456789',
  'password',
  'password123',
  'admin123',
  'admin1234',
  'qwerty123',
  'abc12345',
  '00000000',
]);

export function validatePasswordStrength(password: string): { ok: boolean; error?: string } {
  const pwd = password.trim();
  if (pwd.length < 8) {
    return { ok: false, error: '密码长度至少为 8 位' };
  }
  if (WEAK_PASSWORDS.has(pwd.toLowerCase())) {
    return { ok: false, error: '禁止使用常见弱口令，请设置更复杂的密码' };
  }
  if (!/[a-zA-Z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return { ok: false, error: '密码必须同时包含字母和数字' };
  }
  return { ok: true };
}

export function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (chars: string) => chars[crypto.randomInt(0, chars.length)];
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
    ...Array.from({ length: 5 }, () => pick(all)),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sanitizeUserForClient(account: StoredUserAccount): UserAccount {
  const { passwordHash: _removed, ...safe } = account;
  const isSystemAdmin = Boolean(safe.isSystemAdmin || safe.id === 'sys-superadmin');
  const isCompanyAdmin = isSystemAdmin || Boolean(safe.isCompanyAdmin || safe.isSuperAdmin);
  return {
    ...safe,
    isSystemAdmin,
    isCompanyAdmin,
    isSuperAdmin: isCompanyAdmin,
    roleName:
      !isSystemAdmin && isCompanyAdmin && safe.roleName === '超级管理员'
        ? '公司管理员'
        : safe.roleName,
  };
}

const revokedJtis = new Set<string>();

export function revokeSessionJti(jti: string): void {
  revokedJtis.add(jti);
}

export function signSessionTokenWithJti(
  userId: string,
  companyId: string,
  secret: string,
  ttlSeconds = 8 * 3600
): { token: string; jti: string } {
  const jti = crypto.randomBytes(16).toString('hex');
  const payload: SessionPayload = {
    userId,
    companyId,
    jti,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return { token: `${body}.${sig}`, jti };
}

export function verifySessionSignature(token: string, secret: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || !payload.companyId || !payload.jti || !payload.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function verifySessionToken(token: string, secret: string): SessionPayload | null {
  const payload = verifySessionSignature(token, secret);
  if (!payload) return null;
  if (revokedJtis.has(payload.jti)) return null;
  return payload;
}
