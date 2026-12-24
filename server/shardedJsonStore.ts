import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AutoReportTask,
  BusinessAuditLog,
  CustomFieldDef,
  Customer,
  FinanceRecord,
  InventoryBatch,
  LoginAuditLog,
  PartnerTypeSettings,
  Product,
  PurchaseOrder,
  SalesOrder,
  SavedBIReport,
  StockMovement,
  Supplier,
  UISettings,
  Warehouse,
} from '../src/types/erp';
import { StoredUserAccount } from './security';

/**
 * Low-Memory OpenWrt Monthly Sharded-JSON Engine
 * Directory structure per company:
 *   tenants/<companyId>/
 *     master.json                 (meta, warehouses, products, batches, customers, suppliers, accounts, bi, autoReports)
 *     shards/sales/YYYY-MM.json   (monthly sharded sales orders)
 *     shards/purchases/YYYY-MM.json
 *     shards/finance/YYYY-MM.json
 *     shards/movements/YYYY-MM.json
 *     audit/login.json
 *     audit/business.json
 */

export interface ShardedMasterDoc {
  version: number;
  securitySettings: { idleTimeoutMinutes: number };
  uiSettings?: UISettings;
  partnerTypes?: PartnerTypeSettings;
  warehouses: Warehouse[];
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  suppliers: Supplier[];
  savedBIReports: SavedBIReport[];
  autoReportTasks: AutoReportTask[];
  customFieldDefs: CustomFieldDef[];
  accounts: StoredUserAccount[];
}

export type ShardCollection = 'sales' | 'purchases' | 'finance' | 'movements';

function writeJsonAtomic(filePath: string, data: unknown, mode?: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(5).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { encoding: 'utf8', mode } : 'utf8');
  fs.renameSync(tmp, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export function shardMonthOf(dateStr: string): string {
  if (/^\d{4}-\d{2}/.test(dateStr)) return dateStr.slice(0, 7);
  return 'unknown';
}

export function tenantShardRoot(tenantsDir: string, companyId: string): string {
  return path.join(tenantsDir, companyId);
}

export function hasShardedTenant(tenantsDir: string, companyId: string): boolean {
  return fs.existsSync(path.join(tenantShardRoot(tenantsDir, companyId), 'master.json'));
}

export function readShardedMaster(tenantsDir: string, companyId: string): ShardedMasterDoc | null {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'master.json');
  if (!fs.existsSync(fp)) return null;
  const doc = readJsonSafe<Partial<ShardedMasterDoc>>(fp, {});
  return {
    version: typeof doc.version === 'number' ? doc.version : 1,
    securitySettings: {
      idleTimeoutMinutes:
        typeof doc.securitySettings?.idleTimeoutMinutes === 'number' &&
        doc.securitySettings.idleTimeoutMinutes >= 1
          ? doc.securitySettings.idleTimeoutMinutes
          : 10,
    },
    warehouses: doc.warehouses || [],
    products: doc.products || [],
    batches: doc.batches || [],
    customers: doc.customers || [],
    suppliers: doc.suppliers || [],
    savedBIReports: doc.savedBIReports || [],
    autoReportTasks: doc.autoReportTasks || [],
    customFieldDefs: doc.customFieldDefs || [],
    accounts: doc.accounts || [],
  };
}

export function writeShardedMaster(
  tenantsDir: string,
  companyId: string,
  master: ShardedMasterDoc,
  bumpVersion = true
): void {
  if (bumpVersion) {
    master.version = (master.version || 1) + 1;
  }
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'master.json');
  writeJsonAtomic(fp, master);
}

export function listShardMonths(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection
): string[] {
  const dir = path.join(tenantShardRoot(tenantsDir, companyId), 'shards', collection);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort((a, b) => b.localeCompare(a)); // newest month first
}

export function readShardMonth<T>(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection,
  month: string
): T[] {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'shards', collection, `${month}.json`);
  return readJsonSafe<T[]>(fp, []);
}

export function writeShardMonth<T>(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection,
  month: string,
  rows: T[]
): void {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'shards', collection, `${month}.json`);
  writeJsonAtomic(fp, rows);
}

export function prependToShard<T extends { date: string }>(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection,
  record: T
): void {
  const month = shardMonthOf(record.date);
  const existing = readShardMonth<T>(tenantsDir, companyId, collection, month);
  existing.unshift(record);
  writeShardMonth(tenantsDir, companyId, collection, month, existing);
}

/**
 * Merge monthly shards in reverse-chronological order, stopping early once `limit` is satisfied
 * (keeps RAM low on OpenWrt even with years of historical data!).
 */
export function readShardsMerged<T>(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection,
  limit = 200
): T[] {
  const months = listShardMonths(tenantsDir, companyId, collection);
  const merged: T[] = [];
  for (const m of months) {
    const chunk = readShardMonth<T>(tenantsDir, companyId, collection, m);
    for (const item of chunk) {
      merged.push(item);
      if (limit > 0 && merged.length >= limit) {
        return merged;
      }
    }
  }
  return merged;
}

export function readAllShardsMerged<T>(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection
): T[] {
  return readShardsMerged<T>(tenantsDir, companyId, collection, 0);
}

export function countShardedRecords(
  tenantsDir: string,
  companyId: string,
  collection: ShardCollection
): number {
  const months = listShardMonths(tenantsDir, companyId, collection);
  let total = 0;
  for (const m of months) {
    total += readShardMonth<unknown>(tenantsDir, companyId, collection, m).length;
  }
  return total;
}

export function writeFullShardedTenant(
  tenantsDir: string,
  companyId: string,
  data: {
    master: ShardedMasterDoc;
    salesOrders: SalesOrder[];
    purchaseOrders: PurchaseOrder[];
    financeRecords: FinanceRecord[];
    movements: StockMovement[];
    loginAuditLogs: LoginAuditLog[];
    businessAuditLogs: BusinessAuditLog[];
  }
): void {
  const root = tenantShardRoot(tenantsDir, companyId);
  fs.rmSync(path.join(root, 'shards'), { recursive: true, force: true });
  writeShardedMaster(tenantsDir, companyId, data.master, false);

  const writeGrouped = <T extends { date: string }>(col: ShardCollection, list: T[]) => {
    const byMonth = new Map<string, T[]>();
    for (const row of list) {
      const m = shardMonthOf(row.date);
      const arr = byMonth.get(m) || [];
      arr.push(row);
      byMonth.set(m, arr);
    }
    for (const [m, rows] of byMonth.entries()) {
      writeShardMonth(tenantsDir, companyId, col, m, rows);
    }
  };

  writeGrouped('sales', data.salesOrders);
  writeGrouped('purchases', data.purchaseOrders);
  writeGrouped('finance', data.financeRecords);
  writeGrouped('movements', data.movements);

  writeJsonAtomic(path.join(root, 'audit', 'login.json'), data.loginAuditLogs.slice(0, 100));
  writeJsonAtomic(path.join(root, 'audit', 'business.json'), data.businessAuditLogs.slice(0, 200));
}

export function readShardedLoginAudits(tenantsDir: string, companyId: string, limit = 50): LoginAuditLog[] {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'audit', 'login.json');
  return readJsonSafe<LoginAuditLog[]>(fp, []).slice(0, limit);
}

export function appendShardedLoginAudit(
  tenantsDir: string,
  companyId: string,
  entry: Omit<LoginAuditLog, 'id' | 'time'>
): void {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'audit', 'login.json');
  const list = readJsonSafe<LoginAuditLog[]>(fp, []);
  list.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: new Date().toLocaleString('zh-CN', { hour12: false }),
    ...entry,
  });
  writeJsonAtomic(fp, list.slice(0, 100));
}

export function readShardedBusinessAudits(
  tenantsDir: string,
  companyId: string,
  limit = 80
): BusinessAuditLog[] {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'audit', 'business.json');
  return readJsonSafe<BusinessAuditLog[]>(fp, []).slice(0, limit);
}

export function appendShardedBusinessAudit(
  tenantsDir: string,
  companyId: string,
  entry: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  const fp = path.join(tenantShardRoot(tenantsDir, companyId), 'audit', 'business.json');
  const list = readJsonSafe<BusinessAuditLog[]>(fp, []);
  list.unshift({
    id: `baudit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: new Date().toLocaleString('zh-CN', { hour12: false }),
    ...entry,
  });
  writeJsonAtomic(fp, list.slice(0, 200));
}

export function deleteShardedTenant(tenantsDir: string, companyId: string): void {
  const root = tenantShardRoot(tenantsDir, companyId);
  if (fs.existsSync(root)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
