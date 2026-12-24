import fs from 'fs';
import path from 'path';
import type {
  AutoReportTask,
  BrandSettings,
  BusinessAuditLog,
  CompanyInfo,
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
  ThemeId,
  UISettings,
  Warehouse,
} from '../src/types/erp';
import {
  createBlankTenantData,
  getCompanySeedData,
  SEED_COMPANIES,
} from '../src/data/seedData';
import { generateStrongPassword, hashPassword, StoredUserAccount } from './security';
import {
  bumpTenantVersion,
  createNewTenantDB as createNewSqliteDB,
  DATA_DIR,
  deleteTenantDB as deleteSqliteDB,
  getAccountById as sqliteGetAccountById,
  getAccountByUsername as sqliteGetAccountByUsername,
  getMetaNumber,
  getMetaString,
  getOrCreateSessionSecret,
  getTableCount,
  incrementSalesCountersAndFts,
  INIT_CRED_FILE,
  insertBusinessAuditRow,
  insertLoginAuditRow,
  isNodeSqliteAvailable,
  listAccounts as sqliteListAccounts,
  listAutoReportTasks as sqliteListAutoReportTasks,
  listBatches as sqliteListBatches,
  listBusinessAuditLogs as sqliteListBusinessAuditLogs,
  listCustomFieldDefs as sqliteListCustomFieldDefs,
  listCustomers as sqliteListCustomers,
  listLoginAuditLogs as sqliteListLoginAuditLogs,
  listProducts as sqliteListProducts,
  listRecentFinanceRecords as sqliteListRecentFinance,
  listRecentMovements as sqliteListRecentMovements,
  listRecentPurchaseOrders as sqliteListRecentPurchases,
  listRecentSalesOrders as sqliteListRecentSales,
  listSavedBIReports as sqliteListSavedBI,
  listSuppliers as sqliteListSuppliers,
  listWarehouses as sqliteListWarehouses,
  loadCompanies,
  nextSeq,
  openTenantDB as openSqliteDB,
  querySalesPaginated as sqliteQuerySalesPaginated,
  rebuildSalesIndexesAndCounters,
  resetTenantBusinessData as resetSqliteBusinessData,
  saveCompanies,
  setMetaNumber,
  setMetaString,
  TENANTS_DIR,
  tenantDbPath,
  withSqliteTx,
} from './sqliteStore';
import {
  appendShardedBusinessAudit,
  appendShardedLoginAudit,
  countShardedRecords,
  deleteShardedTenant,
  hasShardedTenant,
  listShardMonths,
  prependToShard,
  readAllShardsMerged,
  readShardedBusinessAudits,
  readShardedLoginAudits,
  readShardedMaster,
  readShardsMerged,
  ShardedMasterDoc,
  writeFullShardedTenant,
  writeShardedMaster,
} from './shardedJsonStore';

export { DATA_DIR, INIT_CRED_FILE, TENANTS_DIR, getOrCreateSessionSecret, loadCompanies, saveCompanies };

export type StorageEngineKind = 'sqlite' | 'sharded-json';

export interface TenantSnapshot {
  engine: StorageEngineKind;
  version: number;
  idleTimeoutMinutes: number;
  uiSettings: UISettings;
  partnerTypes: PartnerTypeSettings;
  warehouses: Warehouse[];
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  suppliers: Supplier[];
  salesOrders: SalesOrder[];
  purchaseOrders: PurchaseOrder[];
  financeRecords: FinanceRecord[];
  movements: StockMovement[];
  savedBIReports: SavedBIReport[];
  autoReportTasks: AutoReportTask[];
  customFieldDefs: CustomFieldDef[];
  accounts: StoredUserAccount[];
  loginAuditLogs: LoginAuditLog[];
  businessAuditLogs: BusinessAuditLog[];
  storageStats: {
    engine: StorageEngineKind;
    salesOrdersTotal: number;
    purchaseOrdersTotal: number;
    shardMonths: number;
  };
}

function parseBrandJson(raw: string): BrandSettings | undefined {
  if (!raw) return undefined;
  try {
    const o = JSON.parse(raw) as Partial<BrandSettings>;
    if (!o || typeof o !== 'object') return undefined;
    return {
      brandName: typeof o.brandName === 'string' ? o.brandName : '',
      brandSubtitle: typeof o.brandSubtitle === 'string' ? o.brandSubtitle : '',
      logoText: typeof o.logoText === 'string' ? o.logoText : '',
      logoImageUrl: typeof o.logoImageUrl === 'string' ? o.logoImageUrl : '',
      followCompanyName: Boolean(o.followCompanyName),
    };
  } catch {
    return undefined;
  }
}

export const DEFAULT_PARTNER_TYPES: PartnerTypeSettings = {
  customerTypes: ['KA大客户', '零食连锁', '便利商超', '社区团购'],
  supplierTypes: ['综合零食', '辣条豆干厂', '坚果炒货厂', '膨化饮品厂'],
};

function parsePartnerTypesJson(raw: string): PartnerTypeSettings {
  if (!raw) return { customerTypes: [...DEFAULT_PARTNER_TYPES.customerTypes], supplierTypes: [...DEFAULT_PARTNER_TYPES.supplierTypes] };
  try {
    const o = JSON.parse(raw) as Partial<PartnerTypeSettings>;
    const customerTypes = Array.isArray(o.customerTypes) && o.customerTypes.length > 0
      ? o.customerTypes.map(String)
      : [...DEFAULT_PARTNER_TYPES.customerTypes];
    const supplierTypes = Array.isArray(o.supplierTypes) && o.supplierTypes.length > 0
      ? o.supplierTypes.map(String)
      : [...DEFAULT_PARTNER_TYPES.supplierTypes];
    return { customerTypes, supplierTypes };
  } catch {
    return { customerTypes: [...DEFAULT_PARTNER_TYPES.customerTypes], supplierTypes: [...DEFAULT_PARTNER_TYPES.supplierTypes] };
  }
}

export function getActiveStorageEngine(): StorageEngineKind {
  const env = (process.env.ERP_STORAGE_ENGINE || 'auto').toLowerCase();
  if (env === 'sharded-json') return 'sharded-json';
  if (env === 'sqlite') {
    if (isNodeSqliteAvailable()) return 'sqlite';
    console.warn('[警告] 当前 Node 版本不支持 node:sqlite，自动降级为 OpenWrt 分片 JSON 引擎');
    return 'sharded-json';
  }
  return isNodeSqliteAvailable() ? 'sqlite' : 'sharded-json';
}

function legacyJsonPath(companyId: string): string {
  return path.join(TENANTS_DIR, `${companyId}.json`);
}

/**
 * Migrate any existing legacy single-file JSON or alternate engine format into the active engine.
 */
export function ensureCompanyStorageReady(companyId: string): boolean {
  const engine = getActiveStorageEngine();
  if (engine === 'sqlite') {
    if (fs.existsSync(tenantDbPath(companyId))) return true;
    // Try migrating from sharded-json first
    if (hasShardedTenant(TENANTS_DIR, companyId)) {
      migrateShardedToSqlite(companyId);
      return true;
    }
    // Try migrating from legacy single-file JSON
    if (fs.existsSync(legacyJsonPath(companyId))) {
      migrateLegacyJsonToSqlite(companyId);
      return true;
    }
    return false;
  }

  // sharded-json mode
  if (hasShardedTenant(TENANTS_DIR, companyId)) return true;
  if (isNodeSqliteAvailable() && fs.existsSync(tenantDbPath(companyId))) {
    migrateSqliteToSharded(companyId);
    return true;
  }
  if (fs.existsSync(legacyJsonPath(companyId))) {
    migrateLegacyJsonToSharded(companyId);
    return true;
  }
  return false;
}

export function bootstrapAllTenants(): void {
  fs.mkdirSync(TENANTS_DIR, { recursive: true });
  const registryPath = path.join(DATA_DIR, 'registry.json');
  const engine = getActiveStorageEngine();

  if (fs.existsSync(registryPath)) {
    const companies = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as CompanyInfo[];
    for (const co of companies) {
      ensureCompanyStorageReady(co.id);
    }
    return;
  }

  const customEnvPwd =
    process.env.ERP_INIT_ADMIN_PASSWORD && process.env.ERP_INIT_ADMIN_PASSWORD.length >= 8
      ? process.env.ERP_INIT_ADMIN_PASSWORD
      : null;

  saveCompanies(SEED_COMPANIES);

  const lines: string[] = [
    '====================================================================',
    `  星辰食批云 ERP (存储引擎: ${engine}) · 首次初始化独立强凭据`,
    '====================================================================',
    '',
  ];

  for (const co of SEED_COMPANIES) {
    const seed = getCompanySeedData(co.id);
    lines.push(`公司：${co.name} (${co.code})`);
    const storedAccounts: StoredUserAccount[] = seed.accounts.map((acc) => {
      const accountPwd = customEnvPwd || generateStrongPassword();
      lines.push(
        `  - 账号: ${acc.username} | 初始密码: ${accountPwd} | 姓名: ${acc.displayName} (${acc.roleName})`
      );
      return {
        ...acc,
        mustChangePassword: true,
        passwordHash: hashPassword(accountPwd),
      };
    });

    if (engine === 'sqlite') {
      const db = createNewSqliteDB(co.id, co.name, 'admin', 'TempInit#123', '管理员', false);
      withSqliteTx(db, () => {
        // Replace with full seed & unique hashed accounts
        db.exec('DELETE FROM accounts');
        const insAcc = db.prepare(`
          INSERT INTO accounts (
            id, username, password_hash, display_name, role_name, is_super_admin, must_change_password, status, created_at, permissions_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const a of storedAccounts) {
          insAcc.run(
            a.id, a.username, a.passwordHash, a.displayName, a.roleName,
            a.isSuperAdmin ? 1 : 0, a.mustChangePassword ? 1 : 0, a.status, a.createdAt, JSON.stringify(a.permissions)
          );
        }
      });
      resetSqliteBusinessData(co.id);
      setMetaNumber(db, 'version', 1);
    } else {
      writeFullShardedTenant(TENANTS_DIR, co.id, {
        master: {
          version: 1,
          securitySettings: { idleTimeoutMinutes: 10 },
          warehouses: seed.warehouses,
          products: seed.products,
          batches: seed.batches,
          customers: seed.customers,
          suppliers: seed.suppliers,
          savedBIReports: seed.savedBIReports,
          autoReportTasks: seed.autoReportTasks,
          customFieldDefs: [],
          accounts: storedAccounts,
        },
        salesOrders: seed.salesOrders,
        purchaseOrders: seed.purchaseOrders,
        financeRecords: seed.financeRecords,
        movements: seed.movements,
        loginAuditLogs: [],
        businessAuditLogs: [],
      });
    }
    lines.push('');
  }

  const notice = lines.join('\n');
  fs.writeFileSync(INIT_CRED_FILE, notice, { encoding: 'utf8', mode: 0o600 });
  console.log('\n' + notice);
}

// ==================== Bidirectional & Legacy Migrators ====================

function importFullBundleIntoSqlite(
  companyId: string,
  bundle: {
    version: number;
    idleTimeoutMinutes: number;
    uiSettings?: UISettings;
    partnerTypes?: PartnerTypeSettings;
    warehouses: Warehouse[];
    products: Product[];
    batches: InventoryBatch[];
    customers: Customer[];
    suppliers: Supplier[];
    salesOrders: SalesOrder[];
    purchaseOrders: PurchaseOrder[];
    financeRecords: FinanceRecord[];
    movements: StockMovement[];
    savedBIReports: SavedBIReport[];
    autoReportTasks: AutoReportTask[];
    customFieldDefs?: CustomFieldDef[];
    accounts: StoredUserAccount[];
    loginAuditLogs: LoginAuditLog[];
    businessAuditLogs: BusinessAuditLog[];
  }
): void {
  deleteSqliteDB(companyId);
  const db = createNewSqliteDB(companyId, companyId, 'tmp_admin', 'TempInit#123', 'tmp', false);
  withSqliteTx(db, () => {
    for (const t of [
      'warehouses', 'products', 'batches', 'customers', 'suppliers',
      'sales_orders', 'sales_order_items', 'purchase_orders', 'purchase_order_items',
      'finance_records', 'stock_movements', 'saved_bi_reports', 'auto_report_tasks',
      'custom_field_defs', 'accounts', 'login_audit_logs', 'business_audit_logs',
    ]) {
      db.exec(`DELETE FROM ${t}`);
    }

    const insWh = db.prepare(
      'INSERT INTO warehouses (id, code, name, type, manager, address, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const w of bundle.warehouses) {
      insWh.run(w.id, w.code, w.name, w.type, w.manager, w.address, w.status === 'inactive' ? 'inactive' : 'active');
    }

    const insProd = db.prepare(`
      INSERT INTO products (
        id, sku, barcode, name, brand, category, spec, base_unit, pack_unit, pack_ratio,
        shelf_life_days, alert_days, purchase_price, wholesale_price_a, wholesale_price_b,
        wholesale_price_c, retail_price, min_stock, max_stock, status, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of bundle.products) {
      insProd.run(
        p.id, p.sku, p.barcode, p.name, p.brand, p.category, p.spec, p.baseUnit, p.packUnit, p.packRatio,
        p.shelfLifeDays, p.alertDays, p.purchasePrice, p.wholesalePriceA, p.wholesalePriceB,
        p.wholesalePriceC, p.retailPrice, p.minStock, p.maxStock, p.status,
        JSON.stringify(p.customFields || {})
      );
    }

    const insBatch = db.prepare('INSERT INTO batches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const b of bundle.batches) {
      insBatch.run(b.id, b.productId, b.warehouseId, b.batchNo, b.prodDate, b.expiryDate, b.qtyPacks, b.qtyLoose, b.unitCost);
    }

    const insCust = db.prepare(`
      INSERT INTO customers (
        id, code, name, tier, contact, phone, region, credit_limit, receivable, salesperson, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of bundle.customers) {
      insCust.run(
        c.id, c.code, c.name, c.tier, c.contact, c.phone, c.region, c.creditLimit, c.receivable, c.salesperson,
        JSON.stringify(c.customFields || {})
      );
    }

    const insSup = db.prepare('INSERT INTO suppliers VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const s of bundle.suppliers) {
      insSup.run(s.id, s.code, s.name, s.category, s.contact, s.phone, s.payable, s.settlementTerms);
    }

    let seq = 100;
    const insSO = db.prepare(`
      INSERT INTO sales_orders (
        id, doc_no, type, date, customer_id, warehouse_id, salesperson, status, payment_status,
        total_amount, discount_amount, net_amount, paid_amount, total_cost, gross_profit, remark, created_seq, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insSOItem = db.prepare('INSERT INTO sales_order_items (order_id, product_id, batch_no, unit_mode, qty, unit_price, cost_price, amount, profit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const o of [...bundle.salesOrders].reverse()) {
      seq++;
      insSO.run(
        o.id, o.docNo, o.type, o.date, o.customerId, o.warehouseId, o.salesperson, o.status, o.paymentStatus,
        o.totalAmount, o.discountAmount, o.netAmount, o.paidAmount, o.totalCost, o.grossProfit, o.remark, seq,
        JSON.stringify(o.customFields || {})
      );
      for (const it of o.items) {
        insSOItem.run(o.id, it.productId, it.batchNo, it.unitMode, it.qty, it.unitPrice, it.costPrice, it.amount, it.profit);
      }
    }

    const insPO = db.prepare(`
      INSERT INTO purchase_orders (
        id, doc_no, type, date, supplier_id, warehouse_id, buyer, status, payment_status,
        total_amount, paid_amount, remark, created_seq, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insPOItem = db.prepare('INSERT INTO purchase_order_items (order_id, product_id, batch_no, prod_date, qty_packs, unit_price, amount) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const po of [...bundle.purchaseOrders].reverse()) {
      seq++;
      insPO.run(
        po.id, po.docNo, po.type, po.date, po.supplierId, po.warehouseId, po.buyer, po.status, po.paymentStatus,
        po.totalAmount, po.paidAmount, po.remark, seq,
        JSON.stringify(po.customFields || {})
      );
      for (const it of po.items) {
        insPOItem.run(po.id, it.productId, it.batchNo, it.prodDate, it.qtyPacks, it.unitPrice, it.amount);
      }
    }

    const insFin = db.prepare('INSERT INTO finance_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const f of [...bundle.financeRecords].reverse()) {
      seq++;
      insFin.run(f.id, f.docNo, f.date, f.type, f.partnerType, f.partnerId || null, f.partnerName, f.account, f.amount, f.relatedDocNo || null, f.remark, seq);
    }

    const insMov = db.prepare('INSERT INTO stock_movements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const m of [...bundle.movements].reverse()) {
      seq++;
      insMov.run(m.id, m.date, m.docNo, m.type, m.productId, m.warehouseId, m.batchNo, m.qtyChangePacks, m.qtyChangeLoose, m.operator, m.remark, seq);
    }

    const insBI = db.prepare('INSERT INTO saved_bi_reports VALUES (?, ?, ?)');
    for (const bi of [...bundle.savedBIReports].reverse()) {
      seq++;
      insBI.run(bi.id, seq, JSON.stringify(bi));
    }

    const insAR = db.prepare('INSERT INTO auto_report_tasks VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const t of bundle.autoReportTasks) {
      insAR.run(t.id, t.name, t.template, t.frequency, t.lastGenerated, t.recipients, t.enabled ? 1 : 0);
    }

    const insCF = db.prepare(`
      INSERT INTO custom_field_defs (id, entity, field_key, label, field_type, required, options_json, placeholder, enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const cf of bundle.customFieldDefs || []) {
      insCF.run(
        cf.id, cf.entity, cf.key, cf.label, cf.fieldType,
        cf.required ? 1 : 0, JSON.stringify(cf.options || []), cf.placeholder || '',
        cf.enabled ? 1 : 0, cf.createdAt
      );
    }

    const insAcc = db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const a of bundle.accounts) {
      insAcc.run(a.id, a.username, a.passwordHash, a.displayName, a.roleName, a.isSuperAdmin ? 1 : 0, a.mustChangePassword ? 1 : 0, a.status, a.createdAt, JSON.stringify(a.permissions));
    }

    const insLogin = db.prepare('INSERT INTO login_audit_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const l of [...bundle.loginAuditLogs].reverse()) {
      seq++;
      insLogin.run(l.id, l.time, l.username, l.ip, l.macAddress, l.deviceLabel, l.result, l.reason, seq);
    }

    const insBiz = db.prepare('INSERT INTO business_audit_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const b of [...bundle.businessAuditLogs].reverse()) {
      seq++;
      insBiz.run(b.id, b.time, b.operator, b.action, b.target, b.detail, b.ip, seq);
    }

    setMetaNumber(db, 'version', bundle.version || 1);
    setMetaNumber(db, 'idleTimeoutMinutes', bundle.idleTimeoutMinutes || 10);
    setMetaString(db, 'defaultThemeId', bundle.uiSettings?.defaultThemeId || 'kingdee-classic');
    setMetaNumber(db, 'allowUserThemeOverride', bundle.uiSettings?.allowUserThemeOverride === false ? 0 : 1);
    if (bundle.uiSettings?.brand) {
      setMetaString(db, 'brandSettingsJson', JSON.stringify(bundle.uiSettings.brand));
    }
    if (bundle.partnerTypes) {
      setMetaString(db, 'partnerTypesJson', JSON.stringify(bundle.partnerTypes));
    }
    setMetaNumber(db, 'seq', seq + 100);
    rebuildSalesIndexesAndCounters(db);
  });
}

export function migrateLegacyJsonToSqlite(companyId: string): { salesCount: number } {
  const raw = JSON.parse(fs.readFileSync(legacyJsonPath(companyId), 'utf8'));
  importFullBundleIntoSqlite(companyId, {
    version: raw.version || 1,
    idleTimeoutMinutes: raw.securitySettings?.idleTimeoutMinutes || 10,
    warehouses: raw.warehouses || [],
    products: raw.products || [],
    batches: raw.batches || [],
    customers: raw.customers || [],
    suppliers: raw.suppliers || [],
    salesOrders: raw.salesOrders || [],
    purchaseOrders: raw.purchaseOrders || [],
    financeRecords: raw.financeRecords || [],
    movements: raw.movements || [],
    savedBIReports: raw.savedBIReports || [],
    autoReportTasks: raw.autoReportTasks || [],
    customFieldDefs: raw.customFieldDefs || [],
    accounts: raw.accounts || [],
    loginAuditLogs: raw.loginAuditLogs || [],
    businessAuditLogs: raw.businessAuditLogs || [],
  });
  return { salesCount: (raw.salesOrders || []).length };
}

export function migrateLegacyJsonToSharded(companyId: string): { salesCount: number; months: number } {
  const raw = JSON.parse(fs.readFileSync(legacyJsonPath(companyId), 'utf8'));
  writeFullShardedTenant(TENANTS_DIR, companyId, {
    master: {
      version: raw.version || 1,
      securitySettings: { idleTimeoutMinutes: raw.securitySettings?.idleTimeoutMinutes || 10 },
      warehouses: raw.warehouses || [],
      products: raw.products || [],
      batches: raw.batches || [],
      customers: raw.customers || [],
      suppliers: raw.suppliers || [],
      savedBIReports: raw.savedBIReports || [],
      autoReportTasks: raw.autoReportTasks || [],
      customFieldDefs: raw.customFieldDefs || [],
      accounts: raw.accounts || [],
    },
    salesOrders: raw.salesOrders || [],
    purchaseOrders: raw.purchaseOrders || [],
    financeRecords: raw.financeRecords || [],
    movements: raw.movements || [],
    loginAuditLogs: raw.loginAuditLogs || [],
    businessAuditLogs: raw.businessAuditLogs || [],
  });
  return {
    salesCount: (raw.salesOrders || []).length,
    months: listShardMonths(TENANTS_DIR, companyId, 'sales').length,
  };
}

export function migrateShardedToSqlite(companyId: string): { salesCount: number; purchaseCount: number } {
  const master = readShardedMaster(TENANTS_DIR, companyId);
  if (!master) throw new Error('分片账套不存在');
  const salesOrders = readAllShardsMerged<SalesOrder>(TENANTS_DIR, companyId, 'sales');
  const purchaseOrders = readAllShardsMerged<PurchaseOrder>(TENANTS_DIR, companyId, 'purchases');
  const financeRecords = readAllShardsMerged<FinanceRecord>(TENANTS_DIR, companyId, 'finance');
  const movements = readAllShardsMerged<StockMovement>(TENANTS_DIR, companyId, 'movements');
  const loginAuditLogs = readShardedLoginAudits(TENANTS_DIR, companyId, 100);
  const businessAuditLogs = readShardedBusinessAudits(TENANTS_DIR, companyId, 200);

  importFullBundleIntoSqlite(companyId, {
    version: master.version,
    idleTimeoutMinutes: master.securitySettings.idleTimeoutMinutes,
    uiSettings: master.uiSettings,
    partnerTypes: master.partnerTypes,
    warehouses: master.warehouses,
    products: master.products,
    batches: master.batches,
    customers: master.customers,
    suppliers: master.suppliers,
    salesOrders,
    purchaseOrders,
    financeRecords,
    movements,
    savedBIReports: master.savedBIReports,
    autoReportTasks: master.autoReportTasks,
    customFieldDefs: master.customFieldDefs || [],
    accounts: master.accounts,
    loginAuditLogs,
    businessAuditLogs,
  });
  return { salesCount: salesOrders.length, purchaseCount: purchaseOrders.length };
}

export function migrateSqliteToSharded(companyId: string): { salesCount: number; months: number } {
  const db = openSqliteDB(companyId);
  if (!db) throw new Error('SQLite 账套不存在');
  const totalSales = getTableCount(db, 'sales_orders');
  const totalPurchases = getTableCount(db, 'purchase_orders');
  const totalFinance = getTableCount(db, 'finance_records');
  const totalMovements = getTableCount(db, 'stock_movements');

  const salesOrders = sqliteListRecentSales(db, Math.max(totalSales, 1), 0);
  const purchaseOrders = sqliteListRecentPurchases(db, Math.max(totalPurchases, 1), 0);
  const financeRecords = sqliteListRecentFinance(db, Math.max(totalFinance, 1));
  const movements = sqliteListRecentMovements(db, Math.max(totalMovements, 1));

  writeFullShardedTenant(TENANTS_DIR, companyId, {
    master: {
      version: getMetaNumber(db, 'version', 1),
      securitySettings: { idleTimeoutMinutes: getMetaNumber(db, 'idleTimeoutMinutes', 10) },
      uiSettings: {
        defaultThemeId: (getMetaString(db, 'defaultThemeId', 'kingdee-classic') as ThemeId),
        allowUserThemeOverride: getMetaNumber(db, 'allowUserThemeOverride', 1) !== 0,
        brand: parseBrandJson(getMetaString(db, 'brandSettingsJson', '')),
      },
      partnerTypes: parsePartnerTypesJson(getMetaString(db, 'partnerTypesJson', '')),
      warehouses: sqliteListWarehouses(db),
      products: sqliteListProducts(db),
      batches: sqliteListBatches(db),
      customers: sqliteListCustomers(db),
      suppliers: sqliteListSuppliers(db),
      savedBIReports: sqliteListSavedBI(db),
      autoReportTasks: sqliteListAutoReportTasks(db),
      customFieldDefs: sqliteListCustomFieldDefs(db),
      accounts: sqliteListAccounts(db),
    },
    salesOrders,
    purchaseOrders,
    financeRecords,
    movements,
    loginAuditLogs: sqliteListLoginAuditLogs(db, 100),
    businessAuditLogs: sqliteListBusinessAuditLogs(db, 200),
  });

  return {
    salesCount: salesOrders.length,
    months: listShardMonths(TENANTS_DIR, companyId, 'sales').length,
  };
}

// ==================== Unified Read / Write Operations ====================

export function getTenantSnapshot(companyId: string, recentLimit = 200): TenantSnapshot | null {
  if (!ensureCompanyStorageReady(companyId)) return null;
  const engine = getActiveStorageEngine();

  if (engine === 'sqlite') {
    const db = openSqliteDB(companyId);
    if (!db) return null;
    const salesTotal = getTableCount(db, 'sales_orders');
    const purchaseTotal = getTableCount(db, 'purchase_orders');
    return {
      engine: 'sqlite',
      version: getMetaNumber(db, 'version', 1),
      idleTimeoutMinutes: getMetaNumber(db, 'idleTimeoutMinutes', 10),
      uiSettings: {
        defaultThemeId: (getMetaString(db, 'defaultThemeId', 'kingdee-classic') as ThemeId),
        allowUserThemeOverride: getMetaNumber(db, 'allowUserThemeOverride', 1) !== 0,
        brand: parseBrandJson(getMetaString(db, 'brandSettingsJson', '')),
      },
      partnerTypes: parsePartnerTypesJson(getMetaString(db, 'partnerTypesJson', '')),
      warehouses: sqliteListWarehouses(db),
      products: sqliteListProducts(db),
      batches: sqliteListBatches(db),
      customers: sqliteListCustomers(db),
      suppliers: sqliteListSuppliers(db),
      salesOrders: sqliteListRecentSales(db, recentLimit, 0),
      purchaseOrders: sqliteListRecentPurchases(db, recentLimit, 0),
      financeRecords: sqliteListRecentFinance(db, recentLimit),
      movements: sqliteListRecentMovements(db, recentLimit),
      savedBIReports: sqliteListSavedBI(db),
      autoReportTasks: sqliteListAutoReportTasks(db),
      customFieldDefs: sqliteListCustomFieldDefs(db),
      accounts: sqliteListAccounts(db),
      loginAuditLogs: sqliteListLoginAuditLogs(db, 50),
      businessAuditLogs: sqliteListBusinessAuditLogs(db, 80),
      storageStats: {
        engine: 'sqlite',
        salesOrdersTotal: salesTotal,
        purchaseOrdersTotal: purchaseTotal,
        shardMonths: 0,
      },
    };
  }

  const master = readShardedMaster(TENANTS_DIR, companyId);
  if (!master) return null;
  const salesMonths = listShardMonths(TENANTS_DIR, companyId, 'sales');
  return {
    engine: 'sharded-json',
    version: master.version,
    idleTimeoutMinutes: master.securitySettings.idleTimeoutMinutes,
    uiSettings: master.uiSettings || {
      defaultThemeId: 'kingdee-classic',
      allowUserThemeOverride: true,
    },
    partnerTypes: master.partnerTypes || {
      customerTypes: [...DEFAULT_PARTNER_TYPES.customerTypes],
      supplierTypes: [...DEFAULT_PARTNER_TYPES.supplierTypes],
    },
    warehouses: master.warehouses,
    products: master.products,
    batches: master.batches,
    customers: master.customers,
    suppliers: master.suppliers,
    salesOrders: readShardsMerged<SalesOrder>(TENANTS_DIR, companyId, 'sales', recentLimit),
    purchaseOrders: readShardsMerged<PurchaseOrder>(TENANTS_DIR, companyId, 'purchases', recentLimit),
    financeRecords: readShardsMerged<FinanceRecord>(TENANTS_DIR, companyId, 'finance', recentLimit),
    movements: readShardsMerged<StockMovement>(TENANTS_DIR, companyId, 'movements', recentLimit),
    savedBIReports: master.savedBIReports,
    autoReportTasks: master.autoReportTasks,
    customFieldDefs: master.customFieldDefs || [],
    accounts: master.accounts,
    loginAuditLogs: readShardedLoginAudits(TENANTS_DIR, companyId, 50),
    businessAuditLogs: readShardedBusinessAudits(TENANTS_DIR, companyId, 80),
    storageStats: {
      engine: 'sharded-json',
      salesOrdersTotal: countShardedRecords(TENANTS_DIR, companyId, 'sales'),
      purchaseOrdersTotal: countShardedRecords(TENANTS_DIR, companyId, 'purchases'),
      shardMonths: salesMonths.length,
    },
  };
}

export function findAccountById(companyId: string, userId: string): StoredUserAccount | null {
  if (!ensureCompanyStorageReady(companyId)) return null;
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId);
    return db ? sqliteGetAccountById(db, userId) : null;
  }
  const master = readShardedMaster(TENANTS_DIR, companyId);
  return master?.accounts.find((a) => a.id === userId) || null;
}

export function findAccountByUsername(companyId: string, username: string): StoredUserAccount | null {
  if (!ensureCompanyStorageReady(companyId)) return null;
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId);
    return db ? sqliteGetAccountByUsername(db, username) : null;
  }
  const master = readShardedMaster(TENANTS_DIR, companyId);
  return (
    master?.accounts.find((a) => a.username.toLowerCase() === username.trim().toLowerCase()) || null
  );
}

export function getTenantMeta(companyId: string): { version: number; idleTimeoutMinutes: number } | null {
  if (!ensureCompanyStorageReady(companyId)) return null;
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId);
    if (!db) return null;
    return {
      version: getMetaNumber(db, 'version', 1),
      idleTimeoutMinutes: getMetaNumber(db, 'idleTimeoutMinutes', 10),
    };
  }
  const master = readShardedMaster(TENANTS_DIR, companyId);
  if (!master) return null;
  return {
    version: master.version,
    idleTimeoutMinutes: master.securitySettings.idleTimeoutMinutes,
  };
}

export function appendLoginAuditOp(
  companyId: string,
  entry: Omit<LoginAuditLog, 'id' | 'time'>
): void {
  if (!ensureCompanyStorageReady(companyId)) return;
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId);
    if (db) withSqliteTx(db, () => insertLoginAuditRow(db, entry));
  } else {
    appendShardedLoginAudit(TENANTS_DIR, companyId, entry);
  }
}

export function createCompanyStorage(
  companyId: string,
  companyName: string,
  adminUsername: string,
  adminPassword: string,
  adminDisplayName: string,
  withDemoData: boolean
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    createNewSqliteDB(companyId, companyName, adminUsername, adminPassword, adminDisplayName, withDemoData);
    return;
  }
  const blank = createBlankTenantData(companyName, adminUsername, adminDisplayName);
  const hashedAccounts: StoredUserAccount[] = blank.accounts.map((a) => ({
    ...a,
    mustChangePassword: false,
    passwordHash: hashPassword(adminPassword),
  }));
  const bundle = withDemoData ? getCompanySeedData('co-haoweilai') : blank;
  writeFullShardedTenant(TENANTS_DIR, companyId, {
    master: {
      version: 1,
      securitySettings: { idleTimeoutMinutes: 10 },
      warehouses: bundle.warehouses,
      products: bundle.products,
      batches: bundle.batches,
      customers: bundle.customers,
      suppliers: bundle.suppliers,
      savedBIReports: bundle.savedBIReports,
      autoReportTasks: bundle.autoReportTasks,
      customFieldDefs: [],
      accounts: hashedAccounts,
    },
    salesOrders: bundle.salesOrders,
    purchaseOrders: bundle.purchaseOrders,
    financeRecords: bundle.financeRecords,
    movements: bundle.movements,
    loginAuditLogs: [],
    businessAuditLogs: [],
  });
}

export function deleteCompanyStorage(companyId: string): void {
  deleteSqliteDB(companyId);
  deleteShardedTenant(TENANTS_DIR, companyId);
  const leg = legacyJsonPath(companyId);
  if (fs.existsSync(leg)) fs.unlinkSync(leg);
}

export function resetCompanyBusinessData(companyId: string): boolean {
  if (getActiveStorageEngine() === 'sqlite') {
    return resetSqliteBusinessData(companyId);
  }
  const master = readShardedMaster(TENANTS_DIR, companyId);
  if (!master) return false;
  const seed = getCompanySeedData(companyId);
  writeFullShardedTenant(TENANTS_DIR, companyId, {
    master: {
      version: master.version + 1,
      securitySettings: master.securitySettings,
      warehouses: seed.warehouses,
      products: seed.products,
      batches: seed.batches,
      customers: seed.customers,
      suppliers: seed.suppliers,
      savedBIReports: seed.savedBIReports,
      autoReportTasks: seed.autoReportTasks,
      customFieldDefs: master.customFieldDefs || [],
      accounts: master.accounts,
    },
    salesOrders: seed.salesOrders,
    purchaseOrders: seed.purchaseOrders,
    financeRecords: seed.financeRecords,
    movements: seed.movements,
    loginAuditLogs: readShardedLoginAudits(TENANTS_DIR, companyId, 100),
    businessAuditLogs: readShardedBusinessAudits(TENANTS_DIR, companyId, 200),
  });
  return true;
}

export function querySalesPaginatedOp(
  companyId: string,
  opts: {
    page: number;
    pageSize: number;
    type?: string;
    search?: string;
    cursorDate?: string;
    cursorSeq?: number;
  }
) {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    return sqliteQuerySalesPaginated(db, opts);
  }
  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  const all = readAllShardsMerged<SalesOrder>(TENANTS_DIR, companyId, 'sales');
  const q = (opts.search || '').trim().toLowerCase();
  const filtered = all.filter((o) => {
    if ((opts.type === 'sale' || opts.type === 'return') && o.type !== opts.type) return false;
    if (!q) return true;
    const cust = master.customers.find((c) => c.id === o.customerId);
    return (
      o.docNo.toLowerCase().includes(q) ||
      (cust?.name.toLowerCase().includes(q) ?? false) ||
      o.salesperson.toLowerCase().includes(q) ||
      o.remark.toLowerCase().includes(q)
    );
  });
  const salesOnly = filtered.filter((o) => o.type === 'sale');
  const start = Math.max(0, (opts.page - 1) * opts.pageSize);
  return {
    items: filtered.slice(start, start + opts.pageSize),
    total: filtered.length,
    summary: {
      count: filtered.length,
      net: salesOnly.reduce((s, o) => s + o.netAmount, 0),
      profit: salesOnly.reduce((s, o) => s + o.grossProfit, 0),
      unpaid: salesOnly.reduce((s, o) => s + Math.max(0, o.netAmount - o.paidAmount), 0),
    },
  };
}

/**
 * High-performance targeted write operations (ACID SQLite transaction OR atomic Sharded-JSON write)
 */
export function commitSalesOrderOp(
  companyId: string,
  order: SalesOrder,
  batchUpdates: Array<{ id: string; qtyPacks: number; qtyLoose: number }>,
  customerUpdate: { id: string; receivable: number },
  movements: StockMovement[],
  financeRecord: FinanceRecord | null,
  audit: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    withSqliteTx(db, () => {
      const seq = nextSeq(db);
      db.prepare(`
        INSERT INTO sales_orders (
          id, doc_no, type, date, customer_id, warehouse_id, salesperson, status, payment_status,
          total_amount, discount_amount, net_amount, paid_amount, total_cost, gross_profit, remark, created_seq, custom_fields_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        order.id, order.docNo, order.type, order.date, order.customerId, order.warehouseId, order.salesperson,
        order.status, order.paymentStatus, order.totalAmount, order.discountAmount, order.netAmount,
        order.paidAmount, order.totalCost, order.grossProfit, order.remark, seq,
        JSON.stringify(order.customFields || {})
      );
      const insItem = db.prepare(`
        INSERT INTO sales_order_items (order_id, product_id, batch_no, unit_mode, qty, unit_price, cost_price, amount, profit)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of order.items) {
        insItem.run(order.id, it.productId, it.batchNo, it.unitMode, it.qty, it.unitPrice, it.costPrice, it.amount, it.profit);
      }
      const updBatch = db.prepare('UPDATE batches SET qty_packs = ?, qty_loose = ? WHERE id = ?');
      for (const b of batchUpdates) updBatch.run(b.qtyPacks, b.qtyLoose, b.id);

      db.prepare('UPDATE customers SET receivable = ? WHERE id = ?').run(customerUpdate.receivable, customerUpdate.id);

      const insMov = db.prepare('INSERT INTO stock_movements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const m of movements) {
        insMov.run(m.id, m.date, m.docNo, m.type, m.productId, m.warehouseId, m.batchNo, m.qtyChangePacks, m.qtyChangeLoose, m.operator, m.remark, nextSeq(db));
      }
      if (financeRecord) {
        db.prepare('INSERT INTO finance_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          financeRecord.id, financeRecord.docNo, financeRecord.date, financeRecord.type,
          financeRecord.partnerType, financeRecord.partnerId || null, financeRecord.partnerName,
          financeRecord.account, financeRecord.amount, financeRecord.relatedDocNo || null,
          financeRecord.remark, nextSeq(db)
        );
      }
      const custRow = db.prepare('SELECT name FROM customers WHERE id = ?').get(order.customerId) as { name: string } | undefined;
      incrementSalesCountersAndFts(db, order, custRow?.name || '');
      insertBusinessAuditRow(db, audit);
      bumpTenantVersion(db);
    });
    return;
  }

  // sharded-json
  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  for (const bu of batchUpdates) {
    const b = master.batches.find((x) => x.id === bu.id);
    if (b) {
      b.qtyPacks = bu.qtyPacks;
      b.qtyLoose = bu.qtyLoose;
    }
  }
  const c = master.customers.find((x) => x.id === customerUpdate.id);
  if (c) c.receivable = customerUpdate.receivable;
  writeShardedMaster(TENANTS_DIR, companyId, master, true);

  prependToShard(TENANTS_DIR, companyId, 'sales', order);
  for (const m of movements) prependToShard(TENANTS_DIR, companyId, 'movements', m);
  if (financeRecord) prependToShard(TENANTS_DIR, companyId, 'finance', financeRecord);
  appendShardedBusinessAudit(TENANTS_DIR, companyId, audit);
}

export function commitPurchaseOrderOp(
  companyId: string,
  order: PurchaseOrder,
  batchUpdates: Array<{ id: string; qtyPacks: number; unitCost: number }>,
  newBatches: InventoryBatch[],
  supplierUpdate: { id: string; payable: number },
  movements: StockMovement[],
  financeRecord: FinanceRecord | null,
  audit: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    withSqliteTx(db, () => {
      db.prepare(`
        INSERT INTO purchase_orders (
          id, doc_no, type, date, supplier_id, warehouse_id, buyer, status, payment_status,
          total_amount, paid_amount, remark, created_seq, custom_fields_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        order.id, order.docNo, order.type, order.date, order.supplierId, order.warehouseId, order.buyer,
        order.status, order.paymentStatus, order.totalAmount, order.paidAmount, order.remark, nextSeq(db),
        JSON.stringify(order.customFields || {})
      );
      const insItem = db.prepare('INSERT INTO purchase_order_items (order_id, product_id, batch_no, prod_date, qty_packs, unit_price, amount) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const it of order.items) {
        insItem.run(order.id, it.productId, it.batchNo, it.prodDate, it.qtyPacks, it.unitPrice, it.amount);
      }
      const updB = db.prepare('UPDATE batches SET qty_packs = ?, unit_cost = ? WHERE id = ?');
      for (const b of batchUpdates) updB.run(b.qtyPacks, b.unitCost, b.id);
      const insB = db.prepare('INSERT INTO batches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const nb of newBatches) {
        insB.run(nb.id, nb.productId, nb.warehouseId, nb.batchNo, nb.prodDate, nb.expiryDate, nb.qtyPacks, nb.qtyLoose, nb.unitCost);
      }
      db.prepare('UPDATE suppliers SET payable = ? WHERE id = ?').run(supplierUpdate.payable, supplierUpdate.id);
      const insMov = db.prepare('INSERT INTO stock_movements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const m of movements) {
        insMov.run(m.id, m.date, m.docNo, m.type, m.productId, m.warehouseId, m.batchNo, m.qtyChangePacks, m.qtyChangeLoose, m.operator, m.remark, nextSeq(db));
      }
      if (financeRecord) {
        db.prepare('INSERT INTO finance_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          financeRecord.id, financeRecord.docNo, financeRecord.date, financeRecord.type,
          financeRecord.partnerType, financeRecord.partnerId || null, financeRecord.partnerName,
          financeRecord.account, financeRecord.amount, financeRecord.relatedDocNo || null,
          financeRecord.remark, nextSeq(db)
        );
      }
      const custRow = db.prepare('SELECT name FROM customers WHERE id = ?').get(order.customerId) as { name: string } | undefined;
      incrementSalesCountersAndFts(db, order, custRow?.name || '');
      insertBusinessAuditRow(db, audit);
      bumpTenantVersion(db);
    });
    return;
  }

  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  for (const bu of batchUpdates) {
    const b = master.batches.find((x) => x.id === bu.id);
    if (b) {
      b.qtyPacks = bu.qtyPacks;
      b.unitCost = bu.unitCost;
    }
  }
  for (const nb of newBatches) master.batches.unshift(nb);
  const s = master.suppliers.find((x) => x.id === supplierUpdate.id);
  if (s) s.payable = supplierUpdate.payable;
  writeShardedMaster(TENANTS_DIR, companyId, master, true);

  prependToShard(TENANTS_DIR, companyId, 'purchases', order);
  for (const m of movements) prependToShard(TENANTS_DIR, companyId, 'movements', m);
  if (financeRecord) prependToShard(TENANTS_DIR, companyId, 'finance', financeRecord);
  appendShardedBusinessAudit(TENANTS_DIR, companyId, audit);
}

export function commitInventoryOp(
  companyId: string,
  batchUpdates: Array<{ id: string; qtyPacks: number; qtyLoose: number }>,
  newBatches: InventoryBatch[],
  movement: StockMovement,
  audit: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    withSqliteTx(db, () => {
      const updB = db.prepare('UPDATE batches SET qty_packs = ?, qty_loose = ? WHERE id = ?');
      for (const b of batchUpdates) updB.run(b.qtyPacks, b.qtyLoose, b.id);
      const insB = db.prepare('INSERT INTO batches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const nb of newBatches) {
        insB.run(nb.id, nb.productId, nb.warehouseId, nb.batchNo, nb.prodDate, nb.expiryDate, nb.qtyPacks, nb.qtyLoose, nb.unitCost);
      }
      db.prepare('INSERT INTO stock_movements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        movement.id, movement.date, movement.docNo, movement.type, movement.productId, movement.warehouseId,
        movement.batchNo, movement.qtyChangePacks, movement.qtyChangeLoose, movement.operator, movement.remark, nextSeq(db)
      );
      const custRow = db.prepare('SELECT name FROM customers WHERE id = ?').get(order.customerId) as { name: string } | undefined;
      incrementSalesCountersAndFts(db, order, custRow?.name || '');
      insertBusinessAuditRow(db, audit);
      bumpTenantVersion(db);
    });
    return;
  }

  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  for (const bu of batchUpdates) {
    const b = master.batches.find((x) => x.id === bu.id);
    if (b) {
      b.qtyPacks = bu.qtyPacks;
      b.qtyLoose = bu.qtyLoose;
    }
  }
  for (const nb of newBatches) master.batches.unshift(nb);
  writeShardedMaster(TENANTS_DIR, companyId, master, true);
  prependToShard(TENANTS_DIR, companyId, 'movements', movement);
  if (audit) appendShardedBusinessAudit(TENANTS_DIR, companyId, audit);
}

export function appendShardedMovements(companyId: string, movements: StockMovement[]): void {
  if (getActiveStorageEngine() !== 'sharded-json') return;
  for (const m of movements) {
    prependToShard(TENANTS_DIR, companyId, 'movements', m);
  }
}

export function commitFinanceOp(
  companyId: string,
  record: FinanceRecord,
  customerAR: { id: string; receivable: number } | null,
  supplierAP: { id: string; payable: number } | null,
  audit: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    withSqliteTx(db, () => {
      db.prepare('INSERT INTO finance_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        record.id, record.docNo, record.date, record.type, record.partnerType, record.partnerId || null,
        record.partnerName, record.account, record.amount, record.relatedDocNo || null, record.remark, nextSeq(db)
      );
      if (customerAR) db.prepare('UPDATE customers SET receivable = ? WHERE id = ?').run(customerAR.receivable, customerAR.id);
      if (supplierAP) db.prepare('UPDATE suppliers SET payable = ? WHERE id = ?').run(supplierAP.payable, supplierAP.id);
      const custRow = db.prepare('SELECT name FROM customers WHERE id = ?').get(order.customerId) as { name: string } | undefined;
      incrementSalesCountersAndFts(db, order, custRow?.name || '');
      insertBusinessAuditRow(db, audit);
      bumpTenantVersion(db);
    });
    return;
  }

  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  if (customerAR) {
    const c = master.customers.find((x) => x.id === customerAR.id);
    if (c) c.receivable = customerAR.receivable;
  }
  if (supplierAP) {
    const s = master.suppliers.find((x) => x.id === supplierAP.id);
    if (s) s.payable = supplierAP.payable;
  }
  writeShardedMaster(TENANTS_DIR, companyId, master, true);
  prependToShard(TENANTS_DIR, companyId, 'finance', record);
  appendShardedBusinessAudit(TENANTS_DIR, companyId, audit);
}

export function commitMasterMutationOp(
  companyId: string,
  handlers: {
    sqlite: (db: NonNullable<ReturnType<typeof openSqliteDB>>) => void;
    sharded: (master: ShardedMasterDoc) => void;
  },
  audit?: Omit<BusinessAuditLog, 'id' | 'time'>
): void {
  if (getActiveStorageEngine() === 'sqlite') {
    const db = openSqliteDB(companyId)!;
    withSqliteTx(db, () => {
      handlers.sqlite(db);
      if (audit) insertBusinessAuditRow(db, audit);
      bumpTenantVersion(db);
    });
    return;
  }
  const master = readShardedMaster(TENANTS_DIR, companyId)!;
  handlers.sharded(master);
  writeShardedMaster(TENANTS_DIR, companyId, master, true);
  if (audit) appendShardedBusinessAudit(TENANTS_DIR, companyId, audit);
}
