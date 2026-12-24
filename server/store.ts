import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AutoReportTask,
  BusinessAuditLog,
  CompanyInfo,
  Customer,
  FinanceRecord,
  InventoryBatch,
  LoginAuditLog,
  Product,
  PurchaseOrder,
  SalesOrder,
  SavedBIReport,
  StockMovement,
  Supplier,
  Warehouse,
} from '../src/types/erp';
import {
  createBlankTenantData,
  getCompanySeedData,
  SEED_COMPANIES,
} from '../src/data/seedData';
import {
  generateStrongPassword,
  hashPassword,
  StoredUserAccount,
} from './security';

export const DATA_DIR = process.env.ERP_DATA_DIR
  ? path.resolve(process.env.ERP_DATA_DIR)
  : path.resolve(process.cwd(), 'server', 'data');
export const TENANTS_DIR = path.join(DATA_DIR, 'tenants');
const REGISTRY_FILE = path.join(DATA_DIR, 'registry.json');
const SECRET_FILE = path.join(DATA_DIR, '.secret');
export const INIT_CRED_FILE = path.join(DATA_DIR, 'INIT_CREDENTIALS.txt');

export interface SecuritySettings {
  idleTimeoutMinutes: number;
}

export interface TenantDatabase {
  version: number;
  securitySettings: SecuritySettings;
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
  accounts: StoredUserAccount[];
  loginAuditLogs: LoginAuditLog[];
  businessAuditLogs: BusinessAuditLog[];
}

function ensureDirs(): void {
  fs.mkdirSync(TENANTS_DIR, { recursive: true });
}

export function getOrCreateSessionSecret(): string {
  if (process.env.ERP_SESSION_SECRET && process.env.ERP_SESSION_SECRET.length >= 32) {
    return process.env.ERP_SESSION_SECRET;
  }
  ensureDirs();
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

function assertValidCompanyId(companyId: string): void {
  if (!/^[a-zA-Z0-9_-]{2,64}$/.test(companyId)) {
    throw new Error('Invalid companyId format');
  }
}

function tenantFilePath(companyId: string): string {
  assertValidCompanyId(companyId);
  return path.join(TENANTS_DIR, `${companyId}.json`);
}

export function loadCompanies(): CompanyInfo[] {
  ensureDirs();
  if (!fs.existsSync(REGISTRY_FILE)) {
    bootstrapInitialTenants();
  }
  const raw = fs.readFileSync(REGISTRY_FILE, 'utf8');
  return JSON.parse(raw) as CompanyInfo[];
}

function writeFileAtomic(filePath: string, content: string, mode?: number): void {
  const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpPath, content, mode ? { encoding: 'utf8', mode } : 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function saveCompanies(companies: CompanyInfo[]): void {
  ensureDirs();
  writeFileAtomic(REGISTRY_FILE, JSON.stringify(companies, null, 2));
}

export function loadTenantDB(companyId: string): TenantDatabase | null {
  ensureDirs();
  const fp = tenantFilePath(companyId);
  if (!fs.existsSync(fp)) return null;
  const raw = fs.readFileSync(fp, 'utf8');
  const parsed = JSON.parse(raw) as Partial<TenantDatabase>;
  return {
    ...(parsed as TenantDatabase),
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    loginAuditLogs: Array.isArray(parsed.loginAuditLogs) ? parsed.loginAuditLogs : [],
    businessAuditLogs: Array.isArray(parsed.businessAuditLogs) ? parsed.businessAuditLogs : [],
    securitySettings: {
      idleTimeoutMinutes:
        typeof parsed.securitySettings?.idleTimeoutMinutes === 'number' &&
        parsed.securitySettings.idleTimeoutMinutes >= 1
          ? parsed.securitySettings.idleTimeoutMinutes
          : 10,
    },
  };
}

export function saveTenantDB(companyId: string, db: TenantDatabase): void {
  ensureDirs();
  db.version = (typeof db.version === 'number' ? db.version : 1) + 1;
  const fp = tenantFilePath(companyId);
  writeFileAtomic(fp, JSON.stringify(db, null, 2));
}

export function deleteTenantDB(companyId: string): void {
  const fp = tenantFilePath(companyId);
  if (fs.existsSync(fp)) {
    fs.unlinkSync(fp);
  }
}

export function createNewTenantDB(
  companyId: string,
  companyName: string,
  adminUsername: string,
  adminPassword: string,
  adminDisplayName: string,
  withDemoData: boolean
): TenantDatabase {
  const blank = createBlankTenantData(companyName, adminUsername, adminDisplayName);
  const hashedAccounts: StoredUserAccount[] = blank.accounts.map((a) => ({
    ...a,
    passwordHash: hashPassword(adminPassword),
  }));

  const db: TenantDatabase = withDemoData
    ? {
        version: 1,
        securitySettings: { idleTimeoutMinutes: 10 },
        loginAuditLogs: [],
        businessAuditLogs: [],
        ...getCompanySeedData('co-haoweilai'),
        accounts: hashedAccounts,
      }
    : {
        version: 1,
        securitySettings: { idleTimeoutMinutes: 10 },
        loginAuditLogs: [],
        businessAuditLogs: [],
        ...blank,
        accounts: hashedAccounts,
      };

  saveTenantDB(companyId, db);
  return db;
}

export function resetTenantBusinessData(companyId: string): TenantDatabase | null {
  const existing = loadTenantDB(companyId);
  if (!existing) return null;
  const seed = getCompanySeedData(companyId);
  const next: TenantDatabase = {
    version: existing.version,
    securitySettings: existing.securitySettings || { idleTimeoutMinutes: 10 },
    loginAuditLogs: existing.loginAuditLogs || [],
    businessAuditLogs: existing.businessAuditLogs || [],
    ...seed,
    accounts: existing.accounts, // preserve accounts & hashed passwords
  };
  saveTenantDB(companyId, next);
  return next;
}

export function bootstrapInitialTenants(): void {
  ensureDirs();
  if (fs.existsSync(REGISTRY_FILE)) return;

  const customEnvPwd =
    process.env.ERP_INIT_ADMIN_PASSWORD && process.env.ERP_INIT_ADMIN_PASSWORD.length >= 8
      ? process.env.ERP_INIT_ADMIN_PASSWORD
      : null;

  saveCompanies(SEED_COMPANIES);

  const lines: string[] = [
    '====================================================================',
    '  星辰食批云 ERP · 首次初始化独立强凭据 (请首次登录后立即修改密码)',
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
    const db: TenantDatabase = {
      version: 1,
      securitySettings: { idleTimeoutMinutes: 10 },
      loginAuditLogs: [],
      businessAuditLogs: [],
      ...seed,
      accounts: storedAccounts,
    };
    saveTenantDB(co.id, db);
    lines.push('');
  }

  const notice = lines.join('\n');
  fs.writeFileSync(INIT_CRED_FILE, notice, { mode: 0o600 });
  console.log('\n' + notice);
}
