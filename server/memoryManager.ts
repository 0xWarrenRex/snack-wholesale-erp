import v8 from 'v8';
import { shrinkAllSqliteMemory } from './sqliteStore';

export interface ReclaimEvent {
  time: string;
  reason: string;
  beforeRssMB: number;
  afterRssMB: number;
  beforeHeapMB: number;
  afterHeapMB: number;
  sqliteShrunk: number;
  gcTriggered: boolean;
}

const cacheClearers: Array<(aggressive: boolean) => number> = [];
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let watchdogTimer: ReturnType<typeof setInterval> | null = null;
let totalReclaims = 0;
let lastReclaim: ReclaimEvent | null = null;

function toMB(bytes: number): number {
  return Math.round((bytes / 1024 / 1024) * 10) / 10;
}

export function registerCacheClearer(fn: (aggressive: boolean) => number): void {
  cacheClearers.push(fn);
}

export function reclaimMemoryNow(reason = 'manual', aggressive = false): ReclaimEvent {
  const before = process.memoryUsage();

  for (const fn of cacheClearers) {
    try {
      fn(aggressive);
    } catch {
      // ignore
    }
  }

  const sqliteShrunk = shrinkAllSqliteMemory();

  let gcTriggered = false;
  const g = globalThis as unknown as { gc?: () => void };
  if (typeof g.gc === 'function') {
    try {
      g.gc();
      gcTriggered = true;
    } catch {
      // ignore
    }
  }

  const after = process.memoryUsage();
  totalReclaims += 1;
  const ev: ReclaimEvent = {
    time: new Date().toISOString().replace('T', ' ').slice(0, 19),
    reason,
    beforeRssMB: toMB(before.rss),
    afterRssMB: toMB(after.rss),
    beforeHeapMB: toMB(before.heapUsed),
    afterHeapMB: toMB(after.heapUsed),
    sqliteShrunk,
    gcTriggered,
  };
  lastReclaim = ev;
  return ev;
}

/**
 * Debounced automatic reclamation after large writes (sales/purchases/batch transfers/patches/migrations).
 */
export function scheduleMemoryReclaim(reason: string, delayMs = 1500): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    reclaimMemoryNow(`自动释放(${reason})`, false);
  }, delayMs);
  if (typeof debounceTimer.unref === 'function') debounceTimer.unref();
}

export function startMemoryWatchdog(): void {
  if (watchdogTimer) return;
  const isLowMem = process.env.ERP_OPENWRT_LOW_MEM === '1';
  const intervalMs = isLowMem ? 60 * 1000 : 5 * 60 * 1000;
  const softRssLimitMB = isLowMem ? 110 : 256;

  watchdogTimer = setInterval(() => {
    const rssMB = toMB(process.memoryUsage().rss);
    if (rssMB >= softRssLimitMB) {
      reclaimMemoryNow(`内存水位巡检(${rssMB}MB≥${softRssLimitMB}MB)`, true);
    } else {
      // Lightweight cache purge & SQLite shrink even below threshold
      for (const fn of cacheClearers) {
        try {
          fn(false);
        } catch {
          // ignore
        }
      }
      shrinkAllSqliteMemory();
    }
  }, intervalMs);

  if (typeof watchdogTimer.unref === 'function') watchdogTimer.unref();
}

export function getMemoryStatus() {
  const mem = process.memoryUsage();
  const heapStats = v8.getHeapStatistics();
  const g = globalThis as unknown as { gc?: () => void };
  return {
    rssMB: toMB(mem.rss),
    heapUsedMB: toMB(mem.heapUsed),
    heapTotalMB: toMB(mem.heapTotal),
    heapLimitMB: toMB(heapStats.heap_size_limit),
    externalMB: toMB(mem.external),
    lowMemMode: process.env.ERP_OPENWRT_LOW_MEM === '1',
    gcAvailable: typeof g.gc === 'function',
    totalReclaims,
    lastReclaim,
  };
}
