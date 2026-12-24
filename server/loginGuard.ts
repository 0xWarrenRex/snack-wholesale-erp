import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

// ==================== Brute-Force Tracker (Disk-Persisted) ====================

const WINDOW_MS = 10 * 60 * 1000; // 10 minutes sliding window
export const CAPTCHA_THRESHOLD = 2; // require CAPTCHA after 2 failures
export const LOCK_THRESHOLD = 5; // lock account after 5 failures
export const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout

interface AttemptRecord {
  failures: number[]; // timestamps within window
  lockedUntil: number | null;
}

const attemptMap = new Map<string, AttemptRecord>();
let lockStateFile: string | null = null;

export function initLoginGuardPersistence(dataDir: string): void {
  lockStateFile = path.join(dataDir, '.lockouts.json');
  try {
    if (fs.existsSync(lockStateFile)) {
      const parsed = JSON.parse(fs.readFileSync(lockStateFile, 'utf8')) as Record<string, AttemptRecord>;
      const now = Date.now();
      for (const [k, rec] of Object.entries(parsed)) {
        const freshFailures = (rec.failures || []).filter((ts) => now - ts < WINDOW_MS);
        const lockedUntil = rec.lockedUntil && rec.lockedUntil > now ? rec.lockedUntil : null;
        if (freshFailures.length > 0 || lockedUntil) {
          attemptMap.set(k, { failures: freshFailures, lockedUntil });
        }
      }
    }
  } catch {
    // ignore corrupt lockout file
  }
}

function persistLockouts(): void {
  if (!lockStateFile) return;
  try {
    const obj: Record<string, AttemptRecord> = {};
    for (const [k, v] of attemptMap.entries()) {
      obj[k] = v;
    }
    const tmp = `${lockStateFile}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(obj), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, lockStateFile);
  } catch {
    // ignore
  }
}

function attemptKey(companyId: string, username: string): string {
  return `${companyId}::${username.trim().toLowerCase()}`;
}

function getOrPruneRecord(companyId: string, username: string): AttemptRecord {
  const key = attemptKey(companyId, username);
  const now = Date.now();
  let rec = attemptMap.get(key);
  if (!rec) {
    rec = { failures: [], lockedUntil: null };
    attemptMap.set(key, rec);
  }
  rec.failures = rec.failures.filter((ts) => now - ts < WINDOW_MS);
  if (rec.lockedUntil && rec.lockedUntil <= now) {
    rec.lockedUntil = null;
    rec.failures = [];
  }
  return rec;
}

export function getLoginGuardStatus(companyId: string, username: string): {
  locked: boolean;
  lockRemainingSec: number;
  captchaRequired: boolean;
  failCount: number;
} {
  const rec = getOrPruneRecord(companyId, username);
  const now = Date.now();
  if (rec.lockedUntil && rec.lockedUntil > now) {
    return {
      locked: true,
      lockRemainingSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
      captchaRequired: true,
      failCount: rec.failures.length,
    };
  }
  return {
    locked: false,
    lockRemainingSec: 0,
    captchaRequired: rec.failures.length >= CAPTCHA_THRESHOLD,
    failCount: rec.failures.length,
  };
}

export function recordLoginFailure(companyId: string, username: string): {
  locked: boolean;
  lockRemainingSec: number;
  captchaRequired: boolean;
  failCount: number;
  remainingAttempts: number;
} {
  const rec = getOrPruneRecord(companyId, username);
  const now = Date.now();
  rec.failures.push(now);

  if (rec.failures.length >= LOCK_THRESHOLD) {
    rec.lockedUntil = now + LOCK_DURATION_MS;
    persistLockouts();
    return {
      locked: true,
      lockRemainingSec: Math.ceil(LOCK_DURATION_MS / 1000),
      captchaRequired: true,
      failCount: rec.failures.length,
      remainingAttempts: 0,
    };
  }

  persistLockouts();
  return {
    locked: false,
    lockRemainingSec: 0,
    captchaRequired: rec.failures.length >= CAPTCHA_THRESHOLD,
    failCount: rec.failures.length,
    remainingAttempts: Math.max(0, LOCK_THRESHOLD - rec.failures.length),
  };
}

export function clearLoginFailures(companyId: string, username: string): void {
  attemptMap.delete(attemptKey(companyId, username));
  persistLockouts();
}

export function unlockAccountBruteForce(companyId: string, username: string): boolean {
  const deleted = attemptMap.delete(attemptKey(companyId, username));
  persistLockouts();
  return deleted;
}

export function listLockedAccounts(
  companyId: string
): Array<{ username: string; lockRemainingSec: number; failCount: number }> {
  const now = Date.now();
  const prefix = `${companyId}::`;
  const result: Array<{ username: string; lockRemainingSec: number; failCount: number }> = [];
  for (const [key, rec] of attemptMap.entries()) {
    if (!key.startsWith(prefix)) continue;
    if (rec.lockedUntil && rec.lockedUntil > now) {
      result.push({
        username: key.slice(prefix.length),
        lockRemainingSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
        failCount: rec.failures.length,
      });
    }
  }
  return result;
}

// ==================== Single-Use Server SVG CAPTCHA ====================

interface CaptchaEntry {
  answer: string;
  expiresAt: number;
}

const captchaStore = new Map<string, CaptchaEntry>();
const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAPTCHA_TTL_MS = 3 * 60 * 1000;

function purgeExpiredCaptchas(): void {
  const now = Date.now();
  for (const [id, entry] of captchaStore.entries()) {
    if (entry.expiresAt <= now) captchaStore.delete(id);
  }
}

export function generateCaptcha(): { captchaId: string; svg: string } {
  purgeExpiredCaptchas();
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
  }
  const captchaId = crypto.randomBytes(12).toString('hex');
  captchaStore.set(captchaId, {
    answer: code,
    expiresAt: Date.now() + CAPTCHA_TTL_MS,
  });

  const colors = ['#165DFF', '#0F2C67', '#722ED1', '#0D9488', '#D97706'];
  const charsSvg = code
    .split('')
    .map((ch, idx) => {
      const x = 16 + idx * 24 + crypto.randomInt(-2, 3);
      const y = 29 + crypto.randomInt(-4, 5);
      const rot = crypto.randomInt(-20, 21);
      const col = colors[crypto.randomInt(0, colors.length)];
      return `<text x="${x}" y="${y}" fill="${col}" font-family="monospace" font-size="22" font-weight="bold" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  const linesSvg = Array.from({ length: 4 }, () => {
    const x1 = crypto.randomInt(0, 115);
    const y1 = crypto.randomInt(0, 42);
    const x2 = crypto.randomInt(0, 115);
    const y2 = crypto.randomInt(0, 42);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#94A3B8" stroke-width="1" opacity="0.55"/>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="116" height="42" viewBox="0 0 116 42"><rect width="116" height="42" rx="6" fill="#F1F5F9"/>${linesSvg}${charsSvg}</svg>`;
  return { captchaId, svg };
}

export function verifyCaptcha(captchaId: string | undefined, input: string | undefined): boolean {
  purgeExpiredCaptchas();
  if (!captchaId || !input) return false;
  const entry = captchaStore.get(captchaId);
  // Single-use: delete immediately on attempt
  captchaStore.delete(captchaId);
  if (!entry || entry.expiresAt <= Date.now()) return false;
  const a = Buffer.from(entry.answer.toUpperCase());
  const b = Buffer.from(input.trim().toUpperCase());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ==================== Client MAC Address Resolver ====================

const MAC_REGEX = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;
const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;

function getLocalHostMac(): string | null {
  try {
    const ifaces = os.networkInterfaces();
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (!info.internal && info.mac && info.mac !== '00:00:00:00:00:00') {
          return info.mac.toUpperCase();
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function lookupProcNetArp(ipv4: string): string | null {
  try {
    if (!fs.existsSync('/proc/net/arp')) return null;
    const lines = fs.readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1);
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      if (cols.length >= 4 && cols[0] === ipv4 && MAC_REGEX.test(cols[3])) {
        const mac = cols[3].toUpperCase();
        return mac === '00:00:00:00:00:00' ? null : mac;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function lookupArpMac(ipv4: string): string | null {
  if (!IPV4_REGEX.test(ipv4)) return null;
  // On Linux / OpenWrt, /proc/net/arp works even without external `arp` binary
  if (process.platform === 'linux') {
    const procMac = lookupProcNetArp(ipv4);
    if (procMac) return procMac;
  }
  try {
    const isWin = process.platform === 'win32';
    const args = isWin ? ['-a', ipv4] : ['-n', ipv4];
    const out = execFileSync('arp', args, { timeout: 600, encoding: 'utf8' });
    const match = out.match(/([0-9a-fA-F]{1,2}[:-]){5}[0-9a-fA-F]{1,2}/);
    if (!match) return null;
    const normalized = match[0]
      .replace(/-/g, ':')
      .split(':')
      .map((seg) => seg.padStart(2, '0').toUpperCase())
      .join(':');
    return normalized === '00:00:00:00:00:00' ? null : normalized;
  } catch {
    return null;
  }
}

export function resolveClientMac(ip: string, headerMac?: string): string {
  // Only trust X-Client-MAC when TRUST_PROXY=1 is explicitly configured by operator
  if (process.env.TRUST_PROXY === '1' && headerMac && MAC_REGEX.test(headerMac.trim())) {
    return headerMac.trim().replace(/-/g, ':').toUpperCase();
  }
  if (ip === '127.0.0.1' || ip === 'localhost' || ip === '::1') {
    return getLocalHostMac() || '127.0.0.1(本机)';
  }
  const arpMac = lookupArpMac(ip);
  if (arpMac) return arpMac;
  return '跨网段(不可见)';
}
