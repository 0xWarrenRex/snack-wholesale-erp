/**
 * Concurrency Control Primitives:
 * 1. Per-key async FIFO Mutex (serializes concurrent writes per tenant / registry)
 * 2. Exclusive Record Edit Locks with TTL (prevents two users editing the same record at once)
 */

class AsyncMutex {
  private queue: Array<() => void> = [];
  private locked = false;

  async acquire(timeoutMs = 10000): Promise<() => void> {
    if (!this.locked) {
      this.locked = true;
      return this.createRelease();
    }

    return new Promise<() => void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const idx = this.queue.indexOf(grant);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(new Error('LOCK_TIMEOUT: 系统繁忙，等待数据锁超时，请稍后重试'));
      }, timeoutMs);

      const grant = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(this.createRelease());
      };

      this.queue.push(grant);
    });
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.locked = false;
      }
    };
  }
}

const mutexPool = new Map<string, AsyncMutex>();

function getMutex(key: string): AsyncMutex {
  let m = mutexPool.get(key);
  if (!m) {
    m = new AsyncMutex();
    mutexPool.set(key, m);
  }
  return m;
}

export async function withKeyLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
  const release = await getMutex(key).acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}

export function withTenantLock<T>(companyId: string, fn: () => Promise<T> | T): Promise<T> {
  return withKeyLock(`tenant:${companyId}`, fn);
}

export function withRegistryLock<T>(fn: () => Promise<T> | T): Promise<T> {
  return withKeyLock('global:registry', fn);
}

// ==================== Record-Level Exclusive Edit Locks (TTL) ====================

export interface RecordLockInfo {
  resourceKey: string;
  companyId: string;
  holderUserId: string;
  holderName: string;
  acquiredAt: number;
  expiresAt: number;
}

const recordLocks = new Map<string, RecordLockInfo>();
const DEFAULT_LOCK_TTL_MS = 60 * 1000; // 60s lease

function makeLockKey(companyId: string, resourceKey: string): string {
  return `${companyId}::${resourceKey}`;
}

function purgeExpiredLocks(): void {
  const now = Date.now();
  for (const [k, info] of recordLocks.entries()) {
    if (info.expiresAt <= now) {
      recordLocks.delete(k);
    }
  }
}

export function acquireRecordLock(
  companyId: string,
  resourceKey: string,
  userId: string,
  userName: string,
  ttlMs = DEFAULT_LOCK_TTL_MS
): { ok: true; lock: RecordLockInfo } | { ok: false; holder: RecordLockInfo; remainingSec: number } {
  purgeExpiredLocks();
  const key = makeLockKey(companyId, resourceKey);
  const existing = recordLocks.get(key);
  const now = Date.now();

  if (existing && existing.holderUserId !== userId && existing.expiresAt > now) {
    return {
      ok: false,
      holder: existing,
      remainingSec: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }

  const lock: RecordLockInfo = {
    resourceKey,
    companyId,
    holderUserId: userId,
    holderName: userName,
    acquiredAt: now,
    expiresAt: now + ttlMs,
  };
  recordLocks.set(key, lock);
  return { ok: true, lock };
}

export function releaseRecordLock(
  companyId: string,
  resourceKey: string,
  userId: string
): { ok: true } | { ok: false; code: 'FORBIDDEN'; error: string } {
  purgeExpiredLocks();
  const key = makeLockKey(companyId, resourceKey);
  const existing = recordLocks.get(key);
  if (!existing) return { ok: true };
  if (existing.holderUserId !== userId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      error: `无权释放「${existing.holderName}」持有的编辑锁`,
    };
  }
  recordLocks.delete(key);
  return { ok: true };
}

export function checkRecordLockConflict(
  companyId: string,
  resourceKey: string,
  userId: string
): { locked: false } | { locked: true; holder: RecordLockInfo; remainingSec: number } {
  purgeExpiredLocks();
  const key = makeLockKey(companyId, resourceKey);
  const existing = recordLocks.get(key);
  const now = Date.now();
  if (existing && existing.holderUserId !== userId && existing.expiresAt > now) {
    return {
      locked: true,
      holder: existing,
      remainingSec: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }
  return { locked: false };
}

export function listCompanyRecordLocks(companyId: string): RecordLockInfo[] {
  purgeExpiredLocks();
  const out: RecordLockInfo[] = [];
  for (const info of recordLocks.values()) {
    if (info.companyId === companyId) out.push(info);
  }
  return out;
}
