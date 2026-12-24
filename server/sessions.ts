import fs from 'fs';
import path from 'path';
import { revokeSessionJti } from './security';

export interface ActiveSession {
  jti: string;
  userId: string;
  username: string;
  displayName: string;
  roleName: string;
  companyId: string;
  ip: string;
  macAddress: string;
  userAgent: string;
  deviceLabel: string;
  loginAt: number;
  lastActiveAt: number;
}

export interface SessionView extends ActiveSession {
  idleSeconds: number;
  remainingSeconds: number;
  multiLocation: boolean;
  isCurrent: boolean;
}

const activeSessions = new Map<string, ActiveSession>();
const terminatedReasons = new Map<string, { code: 'KICKED' | 'IDLE_TIMEOUT'; error: string }>();
let sessionsStateFile: string | null = null;

export function initSessionPersistence(dataDir: string): void {
  sessionsStateFile = path.join(dataDir, '.sessions.json');
  try {
    if (fs.existsSync(sessionsStateFile)) {
      const parsed = JSON.parse(fs.readFileSync(sessionsStateFile, 'utf8')) as {
        active?: ActiveSession[];
      };
      for (const s of parsed.active || []) {
        activeSessions.set(s.jti, s);
      }
    }
  } catch {
    // ignore
  }
}

function persistSessions(): void {
  if (!sessionsStateFile) return;
  try {
    const tmp = `${sessionsStateFile}.tmp.${process.pid}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ active: Array.from(activeSessions.values()) }),
      { encoding: 'utf8', mode: 0o600 }
    );
    fs.renameSync(tmp, sessionsStateFile);
  } catch {
    // ignore
  }
}

export function parseDeviceLabel(ua: string): string {
  const s = ua || '';
  const os = s.includes('Mac OS')
    ? 'macOS'
    : s.includes('Windows')
    ? 'Windows'
    : s.includes('Linux')
    ? 'Linux'
    : s.includes('iPhone') || s.includes('iPad')
    ? 'iOS'
    : s.includes('Android')
    ? 'Android'
    : '未知系统';

  const browser = s.includes('Edg/')
    ? 'Edge'
    : s.includes('Chrome/')
    ? 'Chrome'
    : s.includes('Safari/') && !s.includes('Chrome/')
    ? 'Safari'
    : s.includes('Firefox/')
    ? 'Firefox'
    : s.includes('curl')
    ? 'CLI/API'
    : '浏览器';

  return `${os} · ${browser}`;
}

export function normalizeClientIp(rawIp: string | undefined, forwardedFor?: string): string {
  // Only trust X-Forwarded-For when TRUST_PROXY=1 is explicitly enabled
  const candidate = (
    (process.env.TRUST_PROXY === '1' ? forwardedFor?.split(',')[0] : undefined) ||
    rawIp ||
    '127.0.0.1'
  ).trim();
  if (candidate === '::1' || candidate === '::ffff:127.0.0.1') return '127.0.0.1';
  if (candidate.startsWith('::ffff:')) return candidate.slice(7);
  return candidate;
}

export function registerSession(session: ActiveSession): void {
  activeSessions.set(session.jti, session);
  persistSessions();
}

export function removeSession(jti: string): void {
  activeSessions.delete(jti);
  revokeSessionJti(jti);
  persistSessions();
}

export function kickSession(
  jti: string,
  reason = '您的账号已被管理员或本人从其他设备强制踢除下线'
): boolean {
  const existed = activeSessions.delete(jti);
  revokeSessionJti(jti);
  terminatedReasons.set(jti, { code: 'KICKED', error: reason });
  persistSessions();
  return existed;
}

export function getTerminatedReason(
  jti: string
): { code: 'KICKED' | 'IDLE_TIMEOUT'; error: string } | null {
  return terminatedReasons.get(jti) || null;
}

export function validateAndTouchSession(
  jti: string,
  idleTimeoutMinutes: number,
  options: { passive?: boolean } = {}
):
  | { ok: true; session: ActiveSession }
  | { ok: false; code: 'KICKED' | 'IDLE_TIMEOUT' | 'NOT_FOUND'; error: string } {
  const term = terminatedReasons.get(jti);
  if (term) {
    return { ok: false, code: term.code, error: term.error };
  }

  const session = activeSessions.get(jti);
  if (!session) {
    return { ok: false, code: 'NOT_FOUND', error: '会话已失效，请重新登录' };
  }

  const now = Date.now();
  const maxIdleMs = Math.max(1, idleTimeoutMinutes) * 60 * 1000;
  if (now - session.lastActiveAt >= maxIdleMs) {
    activeSessions.delete(jti);
    revokeSessionJti(jti);
    const msg = `您已超过 ${idleTimeoutMinutes} 分钟未操作，系统已自动强制下线`;
    terminatedReasons.set(jti, { code: 'IDLE_TIMEOUT', error: msg });
    return { ok: false, code: 'IDLE_TIMEOUT', error: msg };
  }

  if (!options.passive) {
    session.lastActiveAt = now;
  }
  return { ok: true, session };
}

export function purgeExpiredCompanySessions(companyId: string, idleTimeoutMinutes: number): void {
  const now = Date.now();
  const maxIdleMs = Math.max(1, idleTimeoutMinutes) * 60 * 1000;
  for (const [jti, s] of activeSessions.entries()) {
    if (s.companyId === companyId && now - s.lastActiveAt >= maxIdleMs) {
      activeSessions.delete(jti);
      revokeSessionJti(jti);
      terminatedReasons.set(jti, {
        code: 'IDLE_TIMEOUT',
        error: `您已超过 ${idleTimeoutMinutes} 分钟未操作，系统已自动强制下线`,
      });
    }
  }
}

export function listCompanySessions(
  companyId: string,
  idleTimeoutMinutes: number,
  currentJti: string,
  filterUserId?: string
): SessionView[] {
  purgeExpiredCompanySessions(companyId, idleTimeoutMinutes);
  const now = Date.now();
  const maxIdleSec = Math.max(1, idleTimeoutMinutes) * 60;

  const companySessions = Array.from(activeSessions.values()).filter(
    (s) => s.companyId === companyId && (!filterUserId || s.userId === filterUserId)
  );

  // Detect multi-session / multi-location logins per userId
  const userCounts = new Map<string, number>();
  for (const s of companySessions) {
    userCounts.set(s.userId, (userCounts.get(s.userId) || 0) + 1);
  }

  return companySessions
    .map((s) => {
      const idleSeconds = Math.max(0, Math.floor((now - s.lastActiveAt) / 1000));
      const remainingSeconds = Math.max(0, maxIdleSec - idleSeconds);
      return {
        ...s,
        idleSeconds,
        remainingSeconds,
        multiLocation: (userCounts.get(s.userId) || 0) > 1,
        isCurrent: s.jti === currentJti,
      };
    })
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

export function getSessionByJti(jti: string): ActiveSession | null {
  return activeSessions.get(jti) || null;
}

export function kickOtherSessionsForUser(
  companyId: string,
  userId: string,
  keepJti: string,
  reason = '同一账号在多地登录，您的当前会话已被强制踢除下线'
): number {
  let count = 0;
  for (const [jti, s] of activeSessions.entries()) {
    if (s.companyId === companyId && s.userId === userId && jti !== keepJti) {
      kickSession(jti, reason);
      count++;
    }
  }
  return count;
}
