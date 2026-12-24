import express, { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import https from 'https';
import { spawn } from 'child_process';
import type {
  BankAccount,
  BrandSettings,
  BusinessAuditLog,
  CompanyInfo,
  CustomFieldDef,
  CustomFieldEntity,
  CustomFieldType,
  CustomerTier,
  FinanceRecord,
  InventoryBatch,
  NavKey,
  PermAction,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  SalesOrder,
  SalesOrderItem,
  SavedBIReport,
  SnackCategory,
  StockMovement,
  ThemeId,
  Warehouse,
} from '../src/types/erp';
import { addDays, generateDocNo, TODAY_STR } from '../src/utils/format';
import {
  appendLoginAuditOp,
  appendShardedMovements,
  bootstrapAllTenants,
  commitFinanceOp,
  commitInventoryOp,
  commitMasterMutationOp,
  commitPurchaseOrderOp,
  commitSalesOrderOp,
  createCompanyStorage,
  DATA_DIR,
  DEFAULT_PARTNER_TYPES,
  deleteCompanyStorage,
  findAccountById,
  findAccountByUsername,
  getActiveStorageEngine,
  getOrCreateSessionSecret,
  getTenantMeta,
  getTenantSnapshot,
  INIT_CRED_FILE,
  loadCompanies,
  migrateShardedToSqlite,
  migrateSqliteToSharded,
  querySalesPaginatedOp,
  resetCompanyBusinessData,
  saveCompanies,
  TenantSnapshot,
} from './storageEngine';
import { nextSeq, setMetaNumber, setMetaString } from './sqliteStore';
import {
  hashPassword,
  sanitizeUserForClient,
  signSessionTokenWithJti,
  StoredUserAccount,
  validatePasswordStrength,
  verifyPassword,
  verifySessionSignature,
  verifySessionToken,
} from './security';
import {
  getSessionByJti,
  getTerminatedReason,
  initSessionPersistence,
  kickOtherSessionsForUser,
  kickSession,
  listCompanySessions,
  normalizeClientIp,
  parseDeviceLabel,
  registerSession,
  removeSession,
  validateAndTouchSession,
} from './sessions';
import {
  clearLoginFailures,
  generateCaptcha,
  getLoginGuardStatus,
  initLoginGuardPersistence,
  listLockedAccounts,
  recordLoginFailure,
  resolveClientMac,
  unlockAccountBruteForce,
  verifyCaptcha,
} from './loginGuard';
import {
  getAuthoritativeTierPrice,
  isValidNonNegInt,
  isValidNonNegMoney,
  isValidPositiveInt,
  isValidPositiveMoney,
  LIMITS,
  round2,
  sanitizeText,
  validateCustomFields,
} from './validators';
import {
  acquireRecordLock,
  checkRecordLockConflict,
  listCompanyRecordLocks,
  releaseRecordLock,
  withRegistryLock,
  withTenantLock,
} from './lock';
import {
  ensureHotThemesDir,
  getHotThemeCss,
  installHotTheme,
  isKnownThemeId,
  listAllThemes,
  uninstallHotTheme,
} from './themeManager';
import {
  applyVerifiedPatch,
  getPatchStatus,
  rollbackPatchById,
} from './patchManager';
import {
  ensureSystemAdmin,
  getSystemAdminAccount,
  SYSTEM_ADMIN_ID,
  updateSystemAdminPassword,
  verifySystemAdminCredentials,
} from './systemAdmin';
import {
  getMemoryStatus,
  reclaimMemoryNow,
  registerCacheClearer,
  scheduleMemoryReclaim,
  startMemoryWatchdog,
} from './memoryManager';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_COOKIE = 'erp_session';
const ACCENT_PALETTE = ['#165DFF', '#722ED1', '#0D9488', '#D97706', '#E11D48', '#2563EB'];
const VALID_ACCOUNTS: BankAccount[] = ['基本户(招行)', '微信商户号', '支付宝企业', '现金账户'];
const VALID_CATEGORIES: SnackCategory[] = [
  '辣条豆干', '坚果炒货', '膨化薯片', '饼干糕点', '饮料冲调', '糖果果冻', '肉脯卤味',
];
const VALID_TIERS: CustomerTier[] = ['KA大客户', '零食连锁', '便利商超', '社区团购'];

bootstrapAllTenants();
ensureSystemAdmin();
ensureHotThemesDir();
initLoginGuardPersistence(DATA_DIR);
initSessionPersistence(DATA_DIR);
startMemoryWatchdog();
const SESSION_SECRET = getOrCreateSessionSecret();

interface AuthContext {
  companyId: string;
  company: CompanyInfo;
  user: StoredUserAccount;
  jti: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const app = express();
app.disable('x-powered-by');
app.use(cookieParser());
const standardJsonParser = express.json({ limit: '2mb' });
app.use((req, res, next) => {
  if (req.path === '/api/patches/apply') {
    next();
    return;
  }
  standardJsonParser(req, res, next);
});

// Security Headers & CSRF Custom-Header Protection
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (
    req.path.startsWith('/api/') &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.method !== 'OPTIONS'
  ) {
    if (req.header('X-Requested-With') !== 'XingchenERP') {
      res.status(403).json({ error: 'CSRF 校验失败：缺少安全请求头' });
      return;
    }
  }
  next();
});

function hasPermission(user: StoredUserAccount, module: NavKey, action: PermAction): boolean {
  if (user.status !== 'active') return false;
  if (user.isSuperAdmin) return true;
  return Boolean(user.permissions[module]?.[action]);
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE];
  const signedPayload = verifySessionSignature(token, SESSION_SECRET);
  if (!signedPayload) {
    res.status(401).json({ error: '未登录或会话已过期，请重新登录' });
    return;
  }

  const term = getTerminatedReason(signedPayload.jti);
  if (term) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.status(401).json({ code: term.code, error: term.error });
    return;
  }

  const payload = verifySessionToken(token, SESSION_SECRET);
  if (!payload) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.status(401).json({ error: '会话已注销，请重新登录' });
    return;
  }

  const companies = loadCompanies();
  const company = companies.find((c) => c.id === payload.companyId);
  const meta = getTenantMeta(payload.companyId);
  if (!company || !meta) {
    res.status(401).json({ error: '所属公司账套不存在或已注销' });
    return;
  }

  let user: StoredUserAccount | null = null;
  if (payload.userId === SYSTEM_ADMIN_ID) {
    user = getSystemAdminAccount();
  } else {
    const rawUser = findAccountById(payload.companyId, payload.userId);
    if (rawUser) {
      user = {
        ...rawUser,
        isSystemAdmin: false,
        isCompanyAdmin: Boolean(rawUser.isSuperAdmin),
        roleName: rawUser.isSuperAdmin && rawUser.roleName === '超级管理员' ? '公司管理员' : rawUser.roleName,
      };
    }
  }
  if (!user || user.status !== 'active') {
    res.status(401).json({ error: '账号不存在或已被停用' });
    return;
  }

  const passive = req.query.passive === '1' || req.path === '/api/sessions';
  const sessionCheck = validateAndTouchSession(payload.jti, meta.idleTimeoutMinutes, { passive });
  if (!sessionCheck.ok) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.status(401).json({ code: sessionCheck.code, error: sessionCheck.error });
    return;
  }

  req.auth = { companyId: payload.companyId, company, user, jti: payload.jti };
  next();
}

function requirePerm(module: NavKey, action: PermAction) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth || !hasPermission(req.auth.user, module, action)) {
      res.status(403).json({ error: `权限不足：需要「${module}」模块的「${action}」权限` });
      return;
    }
    next();
  };
}

function requireSystemAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth || !req.auth.user.isSystemAdmin) {
    res.status(403).json({ error: '权限不足：仅全系统唯一「系统超级管理员」可执行此系统级操作' });
    return;
  }
  next();
}

function requireCompanyAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth || (!req.auth.user.isSystemAdmin && !req.auth.user.isCompanyAdmin && !req.auth.user.isSuperAdmin)) {
    res.status(403).json({ error: '权限不足：仅公司管理员或系统超级管理员可执行此操作' });
    return;
  }
  next();
}

const SYSTEM_ONLY_AUDIT_ACTIONS = new Set([
  '应用增量更新补丁',
  '在线拉取并应用补丁',
  '回滚系统补丁',
  '热部署主题包',
  '卸载热部署主题',
]);

function filterVisibleSessions<T extends { userId: string }>(sessions: T[], isSystemAdmin?: boolean): T[] {
  return isSystemAdmin ? sessions : sessions.filter((s) => s.userId !== SYSTEM_ADMIN_ID);
}

function filterVisibleLoginLogs(logs: TenantSnapshot['loginAuditLogs'], isSystemAdmin?: boolean) {
  const valid = logs.filter((l) => l && typeof l.username === 'string');
  if (isSystemAdmin) return valid;
  const sysUser = getSystemAdminAccount().username.toLowerCase();
  return valid.filter((l) => l.username.toLowerCase() !== sysUser);
}

function filterVisibleBusinessLogs(logs: BusinessAuditLog[], isSystemAdmin?: boolean) {
  const valid = logs.filter((b) => b && typeof b.operator === 'string' && typeof b.action === 'string');
  if (isSystemAdmin) return valid;
  const sysTag = `(${getSystemAdminAccount().username})`;
  return valid.filter((b) => !SYSTEM_ONLY_AUDIT_ACTIONS.has(b.action) && !b.operator.includes(sysTag));
}

function buildClientStatePayload(auth: AuthContext, snap?: TenantSnapshot | null) {
  const tenant = snap || getTenantSnapshot(auth.companyId, 200)!;
  const { user, company } = auth;
  const companies = user.isSystemAdmin ? loadCompanies() : [company];
  const canView = (m: NavKey) => hasPermission(user, m, 'view');
  const rawSessions = listCompanySessions(
    auth.companyId,
    tenant.idleTimeoutMinutes,
    auth.jti,
    canView('users') || user.isSuperAdmin ? undefined : user.id
  );

  return {
    dataVersion: tenant.version,
    appVersion: getPatchStatus().currentVersion,
    storageEngine: tenant.engine,
    storageStats: tenant.storageStats,
    idleTimeoutMinutes: tenant.idleTimeoutMinutes,
    uiSettings: tenant.uiSettings,
    partnerTypes: tenant.partnerTypes,
    themes: listAllThemes(),
    currentJti: auth.jti,
    onlineSessions: filterVisibleSessions(rawSessions, user.isSystemAdmin),
    activeLocks: listCompanyRecordLocks(auth.companyId),
    activeCompany: company,
    companies,
    currentUser: sanitizeUserForClient(user),
    warehouses: tenant.warehouses,
    products:
      canView('products') || canView('sales') || canView('purchase') || canView('inventory') || canView('dashboard') || canView('reports') || canView('bi')
        ? tenant.products
        : [],
    batches:
      canView('inventory') || canView('sales') || canView('dashboard') || canView('reports') || canView('bi') || canView('products')
        ? tenant.batches
        : [],
    customers:
      canView('partners') || canView('sales') || canView('finance') || canView('dashboard') || canView('reports') || canView('bi')
        ? tenant.customers
        : [],
    suppliers:
      canView('partners') || canView('purchase') || canView('finance') || canView('dashboard') || canView('reports') || canView('bi')
        ? tenant.suppliers
        : [],
    salesOrders:
      canView('sales') || canView('dashboard') || canView('reports') || canView('bi')
        ? tenant.salesOrders
        : [],
    purchaseOrders: canView('purchase') ? tenant.purchaseOrders : [],
    financeRecords: canView('finance') ? tenant.financeRecords : [],
    movements: canView('inventory') ? tenant.movements : [],
    savedBIReports: canView('bi') ? tenant.savedBIReports : [],
    autoReportTasks: canView('reports') ? tenant.autoReportTasks : [],
    customFieldDefs: tenant.customFieldDefs || [],
    accounts: canView('users') ? tenant.accounts.map(sanitizeUserForClient) : [],
    loginAuditLogs:
      canView('users') || user.isSuperAdmin
        ? filterVisibleLoginLogs(tenant.loginAuditLogs, user.isSystemAdmin)
        : [],
    businessAuditLogs:
      canView('users') || user.isSuperAdmin
        ? filterVisibleBusinessLogs(tenant.businessAuditLogs, user.isSystemAdmin)
        : [],
    lockedAccounts: canView('users') || user.isSuperAdmin ? listLockedAccounts(auth.companyId) : [],
  };
}

function makeAudit(
  auth: AuthContext,
  req: Request,
  action: string,
  target: string,
  detail: string
): Omit<BusinessAuditLog, 'id' | 'time'> {
  const ip = normalizeClientIp(
    req.ip || req.socket.remoteAddress,
    req.headers['x-forwarded-for'] as string | undefined
  );
  return {
    operator: `${auth.user.displayName}(${auth.user.username})`,
    action,
    target,
    detail,
    ip,
  };
}

const IDEMPOTENCY_TTL_MS = process.env.ERP_OPENWRT_LOW_MEM === '1' ? 90 * 1000 : 5 * 60 * 1000;
const MAX_IDEMPOTENCY_ENTRIES = process.env.ERP_OPENWRT_LOW_MEM === '1' ? 20 : 100;
const idempotencyCache = new Map<string, { status: number; body: unknown; expiresAt: number }>();

function purgeExpiredIdempotency(): void {
  const now = Date.now();
  for (const [k, v] of idempotencyCache.entries()) {
    if (v.expiresAt <= now) idempotencyCache.delete(k);
  }
  while (idempotencyCache.size > MAX_IDEMPOTENCY_ENTRIES) {
    const oldestKey = idempotencyCache.keys().next().value;
    if (!oldestKey) break;
    idempotencyCache.delete(oldestKey);
  }
}

registerCacheClearer((aggressive) => {
  const before = idempotencyCache.size;
  if (aggressive) {
    idempotencyCache.clear();
  } else {
    purgeExpiredIdempotency();
  }
  return Math.max(0, before - idempotencyCache.size);
});

async function runLockedTenantOp(
  req: Request,
  res: Response,
  options: { resourceKey?: string; skipVersionCheck?: boolean },
  fn: (snap: TenantSnapshot, auth: AuthContext) => { status?: number; error?: string } | void
): Promise<void> {
  const auth = req.auth!;
  const rawIdemKey = req.header('Idempotency-Key')?.trim();
  const idemCacheKey =
    rawIdemKey && rawIdemKey.length <= 128
      ? `${auth.companyId}::${auth.user.id}::${req.method}::${req.path}::${rawIdemKey}`
      : null;

  try {
    await withTenantLock(auth.companyId, async () => {
      if (idemCacheKey) {
        purgeExpiredIdempotency();
        const cached = idempotencyCache.get(idemCacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.setHeader('X-Idempotent-Replayed', 'true');
          res.status(cached.status).json(cached.body);
          return;
        }
      }

      const snap = getTenantSnapshot(auth.companyId, 200);
      if (!snap) {
        res.status(404).json({ error: '公司账套不存在' });
        return;
      }

      const headerVer = req.header('If-Match-Version');
      if (!options.skipVersionCheck && headerVer !== undefined && headerVer !== '') {
        const expectedVer = Number(headerVer);
        if (Number.isFinite(expectedVer) && expectedVer !== snap.version) {
          res.status(409).json({
            code: 'VERSION_CONFLICT',
            error: `数据已被其他用户修改（当前版本 v${snap.version}，您的版本 v${expectedVer}），已自动刷新最新数据，请核对后重试`,
            latestState: buildClientStatePayload(auth, snap),
          });
          return;
        }
      }

      if (options.resourceKey) {
        const conflict = checkRecordLockConflict(auth.companyId, options.resourceKey, auth.user.id);
        if (conflict.locked) {
          res.status(423).json({
            code: 'RECORD_LOCKED',
            error: `该记录正由「${conflict.holder.holderName}」编辑锁定中（剩余 ${conflict.remainingSec} 秒），请稍后再试`,
          });
          return;
        }
      }

      const result = fn(snap, auth);
      if (result && result.error) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }

      if (options.resourceKey) {
        releaseRecordLock(auth.companyId, options.resourceKey, auth.user.id);
      }

      const updatedUser = findAccountById(auth.companyId, auth.user.id) || auth.user;
      const payload = buildClientStatePayload({ ...auth, user: updatedUser });
      if (idemCacheKey) {
        purgeExpiredIdempotency();
        idempotencyCache.set(idemCacheKey, {
          status: 200,
          body: payload,
          expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
        });
      }
      if (
        req.path.startsWith('/api/sales') ||
        req.path.startsWith('/api/purchases') ||
        req.path.startsWith('/api/warehouses') ||
        req.path.startsWith('/api/inventory')
      ) {
        scheduleMemoryReclaim(`大写入后自动释放:${req.path}`);
      }
      res.json(payload);
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '系统并发锁异常';
    res.status(503).json({ error: msg });
  }
}

// ==================== Public Auth Endpoints ====================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'snack-wholesale-erp-api',
    appVersion: getPatchStatus().currentVersion,
    storageEngine: getActiveStorageEngine(),
    time: new Date().toISOString(),
  });
});

app.get('/api/auth/companies', (_req, res) => {
  res.json({ companies: loadCompanies() });
});

app.get('/api/auth/captcha', (_req, res) => {
  res.json(generateCaptcha());
});

app.post('/api/auth/login', async (req, res) => {
  const { companyId: rawCompanyId, username, password, captchaId, captchaAnswer } = req.body as {
    companyId?: string;
    username?: string;
    password?: string;
    captchaId?: string;
    captchaAnswer?: string;
  };
  if (!username || !password) {
    res.status(400).json({ error: '请填写登录账号与密码' });
    return;
  }

  const companies = loadCompanies();
  const normalizedUser = username.trim();
  const sysAdminAcc = getSystemAdminAccount();
  const isSystemAccountName = sysAdminAcc.username.toLowerCase() === normalizedUser.toLowerCase();

  const company = rawCompanyId
    ? companies.find((c) => c.id === rawCompanyId)
    : isSystemAccountName
    ? companies[0]
    : undefined;
  const companyId = company?.id || '';
  const meta = companyId ? getTenantMeta(companyId) : null;
  if (!company || !meta) {
    res.status(401).json({ error: '请选择有效的所属公司账套' });
    return;
  }

  const ua = String(req.headers['user-agent'] || '');
  const ip = normalizeClientIp(
    req.ip || req.socket.remoteAddress,
    req.headers['x-forwarded-for'] as string | undefined
  );
  const macAddress = resolveClientMac(ip, req.headers['x-client-mac'] as string | undefined);
  const deviceLabel = parseDeviceLabel(ua);
  const guardScope = isSystemAccountName ? '__system__' : companyId;

  const guard = getLoginGuardStatus(guardScope, normalizedUser);
  if (guard.locked) {
    const mins = Math.floor(guard.lockRemainingSec / 60);
    const secs = guard.lockRemainingSec % 60;
    const msg = `密码连续错误过多，账号已临时锁定（剩余 ${mins} 分 ${secs} 秒）`;
    await withTenantLock(companyId, () =>
      appendLoginAuditOp(companyId, { username: normalizedUser, ip, macAddress, deviceLabel, result: 'locked', reason: msg })
    );
    res.status(423).json({ code: 'ACCOUNT_LOCKED', error: msg, locked: true, lockRemainingSec: guard.lockRemainingSec, captchaRequired: true });
    return;
  }

  if (guard.captchaRequired && !verifyCaptcha(captchaId, captchaAnswer)) {
    await withTenantLock(companyId, () =>
      appendLoginAuditOp(companyId, { username: normalizedUser, ip, macAddress, deviceLabel, result: 'captcha_failed', reason: '图形验证码错误或已过期' })
    );
    res.status(400).json({ code: 'CAPTCHA_REQUIRED', error: '请输入正确的图形验证码', captchaRequired: true });
    return;
  }

  // Server-side automatic role detection (never trust client login mode selector)
  let account: StoredUserAccount | null = null;
  if (isSystemAccountName) {
    account = verifySystemAdminCredentials(normalizedUser, password);
  } else {
    const found = findAccountByUsername(companyId, normalizedUser);
    if (found && verifyPassword(password, found.passwordHash)) {
      account = {
        ...found,
        isSystemAdmin: false,
        isCompanyAdmin: Boolean(found.isSuperAdmin),
        roleName: found.isSuperAdmin && found.roleName === '超级管理员' ? '公司管理员' : found.roleName,
      };
    }
  }

  if (!account) {
    const failState = recordLoginFailure(guardScope, normalizedUser);
    const msg = failState.locked
      ? `密码连续错误 ${failState.failCount} 次，账号已锁定 15 分钟`
      : failState.captchaRequired
      ? `账号或密码错误（还剩 ${failState.remainingAttempts} 次机会，请输入图形验证码）`
      : `账号或密码错误（还剩 ${failState.remainingAttempts} 次机会）`;

    await withTenantLock(companyId, () =>
      appendLoginAuditOp(companyId, { username: normalizedUser, ip, macAddress, deviceLabel, result: failState.locked ? 'locked' : 'failed', reason: msg })
    );

    res.status(failState.locked ? 423 : 401).json({
      code: failState.locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
      error: msg,
      captchaRequired: failState.captchaRequired,
      locked: failState.locked,
      lockRemainingSec: failState.lockRemainingSec,
    });
    return;
  }

  if (account.status !== 'active') {
    res.status(403).json({ error: '该账号已被停用，请联系本公司管理员' });
    return;
  }

  clearLoginFailures(guardScope, normalizedUser);
  await withTenantLock(companyId, () =>
    appendLoginAuditOp(companyId, { username: account.username, ip, macAddress, deviceLabel, result: 'success', reason: '认证成功' })
  );

  const { token, jti } = signSessionTokenWithJti(account.id, company.id, SESSION_SECRET);
  const now = Date.now();
  registerSession({
    jti,
    userId: account.id,
    username: account.username,
    displayName: account.displayName,
    roleName: account.roleName,
    companyId: company.id,
    ip,
    macAddress,
    userAgent: ua,
    deviceLabel,
    loginAt: now,
    lastActiveAt: now,
  });

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    maxAge: 8 * 3600 * 1000,
    path: '/',
  });

  res.json(buildClientStatePayload({ companyId: company.id, company, user: account, jti }));
});

app.post('/api/auth/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const payload = verifySessionSignature(token, SESSION_SECRET);
  if (payload) removeSession(payload.jti);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body as { oldPassword?: string; newPassword?: string };
  if (!oldPassword || !newPassword) {
    res.status(400).json({ error: '请填写原密码与新密码' });
    return;
  }
  const pwdCheck = validatePasswordStrength(newPassword);
  if (!pwdCheck.ok) {
    res.status(400).json({ error: pwdCheck.error });
    return;
  }
  if (req.auth!.user.isSystemAdmin) {
    const upd = updateSystemAdminPassword(oldPassword, newPassword);
    if (!upd.ok) {
      res.status(400).json({ error: upd.error });
      return;
    }
    res.json(buildClientStatePayload({ ...req.auth!, user: getSystemAdminAccount() }));
    return;
  }
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const target = snap.accounts.find((a) => a.id === auth.user.id);
    if (!target || !verifyPassword(oldPassword, target.passwordHash)) {
      return { status: 400, error: '原密码不正确' };
    }
    const newHash = hashPassword(newPassword);
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare('UPDATE accounts SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(newHash, target.id);
        },
        sharded: (master) => {
          const acc = master.accounts.find((a) => a.id === target.id);
          if (acc) {
            acc.passwordHash = newHash;
            acc.mustChangePassword = false;
          }
        },
      },
      makeAudit(auth, req, '修改登录密码', target.username, '用户自行更新强密码')
    );
    if (target.isSuperAdmin && fs.existsSync(INIT_CRED_FILE)) {
      try {
        fs.unlinkSync(INIT_CRED_FILE);
      } catch {
        // ignore
      }
    }
  });
});

// ==================== Sessions, Security, Storage Info & Migration ====================

app.get('/api/me', requireAuth, (req, res) => {
  res.json(buildClientStatePayload(req.auth!));
});

app.get('/api/sessions', requireAuth, (req, res) => {
  const auth = req.auth!;
  const snap = getTenantSnapshot(auth.companyId, 1)!;
  const canViewAll = auth.user.isSuperAdmin || hasPermission(auth.user, 'users', 'view');
  const rawSessions = listCompanySessions(
    auth.companyId,
    snap.idleTimeoutMinutes,
    auth.jti,
    canViewAll ? undefined : auth.user.id
  );
  res.json({
    idleTimeoutMinutes: snap.idleTimeoutMinutes,
    currentJti: auth.jti,
    sessions: filterVisibleSessions(rawSessions, auth.user.isSystemAdmin),
    loginAuditLogs: canViewAll ? filterVisibleLoginLogs(snap.loginAuditLogs, auth.user.isSystemAdmin) : [],
    businessAuditLogs: canViewAll ? filterVisibleBusinessLogs(snap.businessAuditLogs, auth.user.isSystemAdmin) : [],
    lockedAccounts: canViewAll ? listLockedAccounts(auth.companyId) : [],
  });
});

app.post('/api/sessions/ping', requireAuth, (req, res) => {
  const meta = getTenantMeta(req.auth!.companyId)!;
  res.json({ ok: true, idleTimeoutMinutes: meta.idleTimeoutMinutes });
});

app.post('/api/sessions/:jti/kick', requireAuth, (req, res) => {
  const auth = req.auth!;
  const target = getSessionByJti(req.params.jti);
  if (!target || target.companyId !== auth.companyId) {
    res.status(404).json({ error: '目标在线会话不存在或已下线' });
    return;
  }
  if (!auth.user.isSystemAdmin && target.userId === SYSTEM_ADMIN_ID) {
    res.status(403).json({ error: '权限不足：无权操作系统超级管理员会话' });
    return;
  }
  if (!auth.user.isSuperAdmin && target.userId !== auth.user.id) {
    res.status(403).json({ error: '权限不足：仅公司管理员或系统超级管理员可踢除他人会话' });
    return;
  }
  if (req.params.jti === auth.jti) {
    res.status(400).json({ error: '请使用右上角「安全退出登录」结束当前会话' });
    return;
  }
  kickSession(req.params.jti, `您的账号在 ${target.ip} 的会话已被「${auth.user.displayName}」强制踢除下线`);
  const meta = getTenantMeta(auth.companyId)!;
  const canViewAll = auth.user.isSuperAdmin || hasPermission(auth.user, 'users', 'view');
  res.json({
    ok: true,
    sessions: filterVisibleSessions(
      listCompanySessions(auth.companyId, meta.idleTimeoutMinutes, auth.jti, canViewAll ? undefined : auth.user.id),
      auth.user.isSystemAdmin
    ),
  });
});

app.post('/api/sessions/kick-others', requireAuth, (req, res) => {
  const auth = req.auth!;
  const reqUserId = (req.body as { userId?: string })?.userId;
  if (!auth.user.isSystemAdmin && reqUserId === SYSTEM_ADMIN_ID) {
    res.status(403).json({ error: '权限不足：无权操作系统超级管理员会话' });
    return;
  }
  const targetUserId = auth.user.isSuperAdmin && reqUserId ? reqUserId : auth.user.id;
  const kickedCount = kickOtherSessionsForUser(
    auth.companyId,
    targetUserId,
    auth.jti,
    `同一账号多地址登录，您的会话已被「${auth.user.displayName}」强制踢除下线`
  );
  const meta = getTenantMeta(auth.companyId)!;
  const canViewAll = auth.user.isSuperAdmin || hasPermission(auth.user, 'users', 'view');
  res.json({
    ok: true,
    kickedCount,
    sessions: filterVisibleSessions(
      listCompanySessions(auth.companyId, meta.idleTimeoutMinutes, auth.jti, canViewAll ? undefined : auth.user.id),
      auth.user.isSystemAdmin
    ),
  });
});

app.post('/api/security/unlock', requireAuth, requireCompanyAdmin, (req, res) => {
  const { username } = req.body as { username?: string };
  if (!username?.trim()) {
    res.status(400).json({ error: '缺少要解锁的账号名' });
    return;
  }
  unlockAccountBruteForce(req.auth!.companyId, username.trim());
  res.json({ ok: true, lockedAccounts: listLockedAccounts(req.auth!.companyId) });
});

app.put('/api/security/settings', requireAuth, requireCompanyAdmin, async (req, res) => {
  const mins = Number((req.body as { idleTimeoutMinutes?: number }).idleTimeoutMinutes);
  if (!Number.isInteger(mins) || mins < 1 || mins > 240) {
    res.status(400).json({ error: '不活跃自动下线时长必须为 1 到 240 分钟之间的整数' });
    return;
  }
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (_snap, auth) => {
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => setMetaNumber(db, 'idleTimeoutMinutes', mins),
      sharded: (master) => {
        master.securitySettings.idleTimeoutMinutes = mins;
      },
    });
  });
});

app.get('/api/themes', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ themes: listAllThemes(), themesDir: 'data/themes/' });
});

app.get('/api/themes/:id/style.css', (req, res) => {
  const css = getHotThemeCss(req.params.id);
  if (css === null) {
    res.status(404).type('text/plain').send('Theme stylesheet not found');
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type('text/css; charset=utf-8').send(css);
});

app.post('/api/themes/install', requireAuth, requireSystemAdmin, async (req, res) => {
  const installed = installHotTheme(req.body || {});
  if (!installed.ok) {
    res.status(400).json({ error: installed.error });
    return;
  }
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (_snap, auth) => {
    commitMasterMutationOp(
      auth.companyId,
      { sqlite: () => {}, sharded: () => {} },
      makeAudit(
        auth,
        req,
        '热部署主题包',
        installed.theme.id,
        `${installed.theme.name} (v${installed.theme.version || '1.0.0'})`
      )
    );
  });
});

app.delete('/api/themes/:id', requireAuth, requireSystemAdmin, async (req, res) => {
  const targetId = req.params.id;
  const removed = uninstallHotTheme(targetId);
  if (!removed.ok) {
    res.status(400).json({ error: removed.error });
    return;
  }
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          if (snap.uiSettings.defaultThemeId === targetId) {
            setMetaString(db, 'defaultThemeId', 'kingdee-classic');
          }
        },
        sharded: (master) => {
          if (master.uiSettings?.defaultThemeId === targetId) {
            master.uiSettings.defaultThemeId = 'kingdee-classic';
          }
        },
      },
      makeAudit(auth, req, '卸载热部署主题', targetId, '已从 data/themes/ 移除并热生效')
    );
  });
});

app.put('/api/settings/theme', requireAuth, requireCompanyAdmin, async (req, res) => {
  const body = req.body as { defaultThemeId?: unknown; allowUserThemeOverride?: unknown };
  const themeId =
    typeof body.defaultThemeId === 'string' && isKnownThemeId(body.defaultThemeId)
      ? (body.defaultThemeId as ThemeId)
      : null;
  if (!themeId) {
    res.status(400).json({ error: '无效的主题标识（请先热安装或刷新主题列表）' });
    return;
  }
  const allowOverride = body.allowUserThemeOverride !== false;

  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (_snap, auth) => {
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          setMetaString(db, 'defaultThemeId', themeId);
          setMetaNumber(db, 'allowUserThemeOverride', allowOverride ? 1 : 0);
        },
        sharded: (master) => {
          master.uiSettings = {
            defaultThemeId: themeId,
            allowUserThemeOverride: allowOverride,
          };
        },
      },
      makeAudit(
        auth,
        req,
        '更新企业主题配置',
        themeId,
        `默认主题:${themeId} | 允许员工自选:${allowOverride ? '是' : '否'}`
      )
    );
  });
});

const SAFE_LOGO_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_DATA_URL_LEN = 280 * 1024;

app.put('/api/settings/brand', requireAuth, requireCompanyAdmin, async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const brandName = sanitizeText(b.brandName, 30);
  const brandSubtitle = sanitizeText(b.brandSubtitle, 40);
  const logoText = sanitizeText(b.logoText, 2);
  const followCompanyName = Boolean(b.followCompanyName);
  const rawImg = typeof b.logoImageUrl === 'string' ? b.logoImageUrl.trim() : '';

  if (rawImg) {
    if (rawImg.length > MAX_LOGO_DATA_URL_LEN) {
      res.status(400).json({ error: 'Logo 图片过大，请控制在 200KB 以内' });
      return;
    }
    if (!SAFE_LOGO_DATA_URL_RE.test(rawImg)) {
      res.status(400).json({ error: '仅支持上传 PNG / JPG / WebP / GIF 格式的本地图片' });
      return;
    }
  }

  const brand: BrandSettings = {
    brandName,
    brandSubtitle,
    logoText,
    logoImageUrl: rawImg,
    followCompanyName,
  };

  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => setMetaString(db, 'brandSettingsJson', JSON.stringify(brand)),
        sharded: (master) => {
          master.uiSettings = {
            defaultThemeId: master.uiSettings?.defaultThemeId || snap.uiSettings.defaultThemeId || 'kingdee-classic',
            allowUserThemeOverride: master.uiSettings?.allowUserThemeOverride ?? true,
            brand,
          };
        },
      },
      makeAudit(
        auth,
        req,
        '更新企业品牌标识',
        brandName || auth.company.shortName,
        `随公司名变换:${followCompanyName ? '是' : '否'} | 自定义图片:${rawImg ? '已上传' : '无'}`
      )
    );
    // Sync brand onto companies.json so LoginScreen also reflects it before login
    const allCompanies = loadCompanies();
    const updated = allCompanies.map((c) => (c.id === auth.companyId ? { ...c, brand } : c));
    saveCompanies(updated);
  });
});

// ==================== Incremental Patch & Hot-Update Center ====================

app.get('/api/patches/status', requireAuth, requireSystemAdmin, (_req, res) => {
  res.json(getPatchStatus());
});

app.post(
  '/api/patches/apply',
  requireAuth,
  requireSystemAdmin,
  express.json({ limit: '30mb' }),
  async (req, res) => {
    const auth = req.auth!;
    const result = applyVerifiedPatch(req.body, `${auth.user.displayName}(${auth.user.username})`);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    await withTenantLock(auth.companyId, () => {
      commitMasterMutationOp(
        auth.companyId,
        { sqlite: () => {}, sharded: () => {} },
        makeAudit(
          auth,
          req,
          '应用增量更新补丁',
          `v${result.entry.version}`,
          `文件:${result.entry.fileCount}个 | 备份:${result.entry.backupId} | ${result.entry.changelog}`
        )
      );
    });
    scheduleMemoryReclaim('补丁应用后释放');
    res.json({
      ok: true,
      entry: result.entry,
      restartRequired: result.restartRequired,
      status: getPatchStatus(),
    });
  }
);

app.post('/api/patches/pull-url', requireAuth, requireSystemAdmin, async (req, res) => {
  const auth = req.auth!;
  const rawUrl = typeof (req.body as { url?: unknown })?.url === 'string'
    ? (req.body as { url: string }).url.trim()
    : '';
  if (!/^https?:\/\/[^\s]+$/i.test(rawUrl)) {
    res.status(400).json({ error: '请输入合法的 http:// 或 https:// 补丁包地址' });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const resp = await fetch(rawUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      res.status(400).json({ error: `拉取补丁失败 (HTTP ${resp.status})` });
      return;
    }
    const text = await resp.text();
    if (text.length > 30 * 1024 * 1024) {
      res.status(400).json({ error: '远程补丁包体积超过 30MB 上限' });
      return;
    }
    const parsed = JSON.parse(text);
    const result = applyVerifiedPatch(parsed, `${auth.user.displayName}(${auth.user.username})`);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    await withTenantLock(auth.companyId, () => {
      commitMasterMutationOp(
        auth.companyId,
        { sqlite: () => {}, sharded: () => {} },
        makeAudit(
          auth,
          req,
          '在线拉取并应用补丁',
          `v${result.entry.version}`,
          `来源:${rawUrl} | 文件:${result.entry.fileCount}个`
        )
      );
    });
    scheduleMemoryReclaim('补丁应用后释放');
    res.json({
      ok: true,
      entry: result.entry,
      restartRequired: result.restartRequired,
      status: getPatchStatus(),
    });
  } catch (err) {
    res.status(400).json({
      error: `在线拉取补丁异常：${err instanceof Error ? err.message : '网络不可达或文件格式错误'}`,
    });
  }
});

app.post('/api/patches/rollback', requireAuth, requireSystemAdmin, async (req, res) => {
  const auth = req.auth!;
  const patchId = typeof (req.body as { patchId?: unknown })?.patchId === 'string'
    ? (req.body as { patchId: string }).patchId.trim()
    : '';
  if (!patchId) {
    res.status(400).json({ error: '缺少要回滚的补丁记录 ID' });
    return;
  }
  const result = rollbackPatchById(patchId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  await withTenantLock(auth.companyId, () => {
    commitMasterMutationOp(
      auth.companyId,
      { sqlite: () => {}, sharded: () => {} },
      makeAudit(
        auth,
        req,
        '回滚系统补丁',
        patchId,
        `已恢复至版本 v${result.restoredVersion}`
      )
    );
  });
  res.json({
    ok: true,
    restoredVersion: result.restoredVersion,
    restartRequired: result.restartRequired,
    status: getPatchStatus(),
  });
});

app.post('/api/patches/restart', requireAuth, requireSystemAdmin, (_req, res) => {
  res.json({ ok: true, message: '服务正在平滑重启，请 3 秒后刷新页面' });
  setTimeout(() => {
    try {
      const child = spawn(process.execPath, process.argv.slice(1), {
        cwd: process.cwd(),
        env: { ...process.env, ERP_OPEN_BROWSER: '0' },
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } catch {
      // systemd / procd will auto-restart on exit
    }
    process.exit(0);
  }, 400);
});

app.get('/api/system/memory', requireAuth, requireSystemAdmin, (_req, res) => {
  res.json(getMemoryStatus());
});

app.post('/api/system/memory/reclaim', requireAuth, requireSystemAdmin, (_req, res) => {
  const event = reclaimMemoryNow('超管手动清理', true);
  res.json({ ok: true, event, status: getMemoryStatus() });
});

app.get('/api/storage/info', requireAuth, (req, res) => {
  const snap = getTenantSnapshot(req.auth!.companyId, 1)!;
  res.json(snap.storageStats);
});

app.post('/api/storage/migrate', requireAuth, requireSystemAdmin, async (req, res) => {
  const { targetEngine } = req.body as { targetEngine?: 'sqlite' | 'sharded-json' };
  if (targetEngine !== 'sqlite' && targetEngine !== 'sharded-json') {
    res.status(400).json({ error: 'targetEngine 必须为 sqlite 或 sharded-json' });
    return;
  }
  try {
    await withTenantLock(req.auth!.companyId, () => {
      const result =
        targetEngine === 'sqlite'
          ? migrateShardedToSqlite(req.auth!.companyId)
          : migrateSqliteToSharded(req.auth!.companyId);
      res.json({ ok: true, targetEngine, result });
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '迁移失败' });
  }
});

// ==================== Record Locks ====================

app.get('/api/locks', requireAuth, (req, res) => {
  res.json({ locks: listCompanyRecordLocks(req.auth!.companyId) });
});

app.post('/api/locks/acquire', requireAuth, (req, res) => {
  const { resourceKey } = req.body as { resourceKey?: string };
  if (!resourceKey || typeof resourceKey !== 'string') {
    res.status(400).json({ error: '缺少 resourceKey' });
    return;
  }
  const acquired = acquireRecordLock(req.auth!.companyId, resourceKey, req.auth!.user.id, req.auth!.user.displayName);
  if (!acquired.ok) {
    res.status(423).json({
      code: 'RECORD_LOCKED',
      error: `该记录正由「${acquired.holder.holderName}」编辑锁定中（剩余 ${acquired.remainingSec} 秒），请稍后再试`,
    });
    return;
  }
  res.json({ ok: true, lock: acquired.lock });
});

app.post('/api/locks/release', requireAuth, (req, res) => {
  const { resourceKey } = req.body as { resourceKey?: string };
  if (!resourceKey || typeof resourceKey !== 'string') {
    res.status(400).json({ error: '缺少 resourceKey' });
    return;
  }
  const result = releaseRecordLock(req.auth!.companyId, resourceKey, req.auth!.user.id);
  if (!result.ok) {
    res.status(403).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

// ==================== Sales (Paginated Query + Authoritative Write) ====================

app.get('/api/sales', requireAuth, requirePerm('sales', 'view'), (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize || 50)));
  const type = typeof req.query.type === 'string' ? req.query.type : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const cursorDate = typeof req.query.cursorDate === 'string' ? req.query.cursorDate : undefined;
  const cursorSeq = req.query.cursorSeq !== undefined ? Number(req.query.cursorSeq) : undefined;
  res.json(
    querySalesPaginatedOp(req.auth!.companyId, {
      page,
      pageSize,
      type,
      search,
      cursorDate,
      cursorSeq: Number.isFinite(cursorSeq) ? cursorSeq : undefined,
    })
  );
});

app.post('/api/sales', requireAuth, requirePerm('sales', 'write'), async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const orderType = body.type === 'return' ? 'return' : 'sale';
  const customerId = sanitizeText(body.customerId, 64);
  const warehouseId = sanitizeText(body.warehouseId, 64);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : TODAY_STR;
  const remark = sanitizeText(body.remark, 200);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const rawDiscount = Number(body.discountAmount ?? 0);
  const rawPaid = Number(body.paidAmount ?? 0);

  if (!customerId || !warehouseId || rawItems.length === 0 || rawItems.length > LIMITS.MAX_ORDER_ITEMS) {
    res.status(400).json({ error: '请填写有效的客户、仓库与商品明细（1~100行）' });
    return;
  }
  if (!isValidNonNegMoney(rawDiscount, LIMITS.MAX_FINANCE_AMOUNT) || !isValidNonNegMoney(rawPaid, LIMITS.MAX_FINANCE_AMOUNT)) {
    res.status(400).json({ error: '优惠或实收金额非法（禁止负数或超限）' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const cust = snap.customers.find((c) => c.id === customerId);
    if (!cust) return { status: 400, error: '客户不存在' };
    const wh = snap.warehouses.find((w) => w.id === warehouseId);
    if (!wh) return { status: 400, error: '仓库不存在' };
    if (wh.status === 'inactive') return { status: 400, error: `仓库「${wh.name}」已停用，禁止开单出库` };

    const computedItems: SalesOrderItem[] = [];
    const batchUpdates: Array<{ id: string; qtyPacks: number; qtyLoose: number }> = [];
    const movements: StockMovement[] = [];
    let totalAmount = 0;
    let totalCost = 0;
    const sign = orderType === 'sale' ? -1 : 1;

    const prefix = orderType === 'sale' ? 'XS' : 'XT';
    const docNo = generateDocNo(prefix, snap.storageStats.salesOrdersTotal);

    for (const raw of rawItems as Array<Record<string, unknown>>) {
      const productId = sanitizeText(raw.productId, 64);
      const batchNo = sanitizeText(raw.batchNo, 64);
      const unitMode = raw.unitMode === 'base' ? 'base' : 'pack';
      const qty = Number(raw.qty);
      const prod = snap.products.find((p) => p.id === productId);
      if (!prod) return { status: 400, error: `商品不存在: ${productId}` };

      const maxQty = unitMode === 'pack' ? LIMITS.MAX_QTY_PACKS : LIMITS.MAX_QTY_BASE;
      if (!isValidPositiveInt(qty, maxQty)) {
        return { status: 400, error: `商品「${prod.name}」数量必须为 1~${maxQty} 的正整数` };
      }

      let batch = snap.batches.find((b) => b.productId === productId && b.warehouseId === warehouseId && b.batchNo === batchNo);
      if (!batch) batch = snap.batches.find((b) => b.productId === productId && b.warehouseId === warehouseId);

      if (orderType === 'sale' && batch) {
        const availableBase = batch.qtyPacks * prod.packRatio + batch.qtyLoose;
        const neededBase = unitMode === 'pack' ? qty * prod.packRatio : qty;
        if (availableBase < neededBase) {
          return { status: 409, error: `库存不足：「${prod.name}」批次 ${batch.batchNo} 仅剩 ${batch.qtyPacks}箱+${batch.qtyLoose}${prod.baseUnit}` };
        }
      }

      const packPrice = getAuthoritativeTierPrice(cust.tier, prod);
      const unitPrice = unitMode === 'pack' ? packPrice : round2(packPrice / prod.packRatio);
      const packCost = batch?.unitCost ?? prod.purchasePrice;
      const costPrice = unitMode === 'pack' ? packCost : round2(packCost / prod.packRatio);
      const amount = round2(qty * unitPrice);
      const lineCost = round2(qty * costPrice);
      totalAmount = round2(totalAmount + amount);
      totalCost = round2(totalCost + lineCost);

      computedItems.push({
        productId,
        batchNo: batch?.batchNo || batchNo || 'DEFAULT',
        unitMode,
        qty,
        unitPrice,
        costPrice,
        amount,
        profit: round2(amount - lineCost),
      });

      if (batch) {
        if (unitMode === 'pack') {
          batch.qtyPacks = Math.max(0, batch.qtyPacks + sign * qty);
        } else {
          const safeBase = Math.max(0, batch.qtyPacks * prod.packRatio + batch.qtyLoose + sign * qty);
          batch.qtyPacks = Math.floor(safeBase / prod.packRatio);
          batch.qtyLoose = safeBase % prod.packRatio;
        }
        batchUpdates.push({ id: batch.id, qtyPacks: batch.qtyPacks, qtyLoose: batch.qtyLoose });
      }

      movements.push({
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date,
        docNo,
        type: orderType === 'sale' ? '销售出库' : '销售退货',
        productId,
        warehouseId,
        batchNo: batch?.batchNo || batchNo || 'DEFAULT',
        qtyChangePacks: unitMode === 'pack' ? sign * qty : 0,
        qtyChangeLoose: unitMode === 'base' ? sign * qty : 0,
        operator: auth.user.displayName,
        remark: remark || (orderType === 'sale' ? '批发开单出库' : '销售退货入库'),
      });
    }

    const discountAmount = round2(rawDiscount);
    if (discountAmount > totalAmount) return { status: 400, error: '优惠金额不能超过订单总额' };
    if (!auth.user.isSuperAdmin && discountAmount > round2(totalAmount * LIMITS.SUPER_ADMIN_DISCOUNT_RATIO)) {
      return { status: 403, error: '非超级管理员单笔优惠不能超过订单总额的 20%' };
    }

    const netAmount = round2(totalAmount - discountAmount);
    const paidAmount = round2(rawPaid);
    if (paidAmount > netAmount) return { status: 400, error: `实收金额（¥${paidAmount}）不能超过应收净额（¥${netAmount}）` };

    const oldAR = cust.receivable;
    const deltaAR = orderType === 'sale' ? round2(netAmount - paidAmount) : -round2(netAmount - paidAmount);
    const newAR = Math.max(0, round2(oldAR + deltaAR));

    const cfCheck = validateCustomFields('sales', snap.customFieldDefs, body.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    const newOrder: SalesOrder = {
      id: `so-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      docNo,
      type: orderType,
      date,
      customerId,
      warehouseId,
      salesperson: auth.user.displayName,
      status: 'audited',
      paymentStatus: paidAmount >= netAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid',
      items: computedItems,
      totalAmount,
      discountAmount,
      netAmount,
      paidAmount,
      totalCost,
      grossProfit: round2(netAmount - totalCost),
      remark,
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };

    const finRecord: FinanceRecord | null =
      paidAmount > 0
        ? {
            id: `f-${Date.now()}`,
            docNo: generateDocNo(orderType === 'sale' ? 'SK' : 'TK', snap.financeRecords.length + Date.now() % 1000),
            date,
            type: orderType === 'sale' ? 'receipt' : 'payment',
            partnerType: 'customer',
            partnerId: customerId,
            partnerName: cust.name,
            account: '基本户(招行)',
            amount: paidAmount,
            relatedDocNo: docNo,
            remark: orderType === 'sale' ? '开单同步收款' : '退货退款',
          }
        : null;

    commitSalesOrderOp(
      auth.companyId,
      newOrder,
      batchUpdates,
      { id: cust.id, receivable: newAR },
      movements,
      finRecord,
      makeAudit(
        auth,
        req,
        orderType === 'sale' ? '批发销售开单' : '销售退货',
        docNo,
        `客户:${cust.name} | 服务端重算净额:¥${netAmount} 实收:¥${paidAmount} | 应收 ¥${oldAR}→¥${newAR}`
      )
    );
  });
});

// ==================== Purchases ====================

app.post('/api/purchases', requireAuth, requirePerm('purchase', 'write'), async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const orderType = body.type === 'return' ? 'return' : 'purchase';
  const supplierId = sanitizeText(body.supplierId, 64);
  const warehouseId = sanitizeText(body.warehouseId, 64);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : TODAY_STR;
  const remark = sanitizeText(body.remark, 200);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const rawPaid = Number(body.paidAmount ?? 0);

  if (!supplierId || !warehouseId || rawItems.length === 0 || rawItems.length > LIMITS.MAX_ORDER_ITEMS) {
    res.status(400).json({ error: '请填写有效的供应商、仓库与采购明细' });
    return;
  }
  if (!isValidNonNegMoney(rawPaid, LIMITS.MAX_FINANCE_AMOUNT)) {
    res.status(400).json({ error: '实付金额非法（禁止负数或超限）' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const sup = snap.suppliers.find((s) => s.id === supplierId);
    if (!sup) return { status: 400, error: '供应商不存在' };
    const wh = snap.warehouses.find((w) => w.id === warehouseId);
    if (!wh) return { status: 400, error: '入库仓库不存在' };
    if (wh.status === 'inactive') return { status: 400, error: `仓库「${wh.name}」已停用，禁止采购入库` };

    const computedItems: PurchaseOrderItem[] = [];
    const batchUpdates: Array<{ id: string; qtyPacks: number; unitCost: number }> = [];
    const newBatches: InventoryBatch[] = [];
    const movements: StockMovement[] = [];
    let totalAmount = 0;
    const sign = orderType === 'purchase' ? 1 : -1;
    const docNo = generateDocNo(orderType === 'purchase' ? 'CG' : 'CT', snap.storageStats.purchaseOrdersTotal);

    for (const raw of rawItems as Array<Record<string, unknown>>) {
      const productId = sanitizeText(raw.productId, 64);
      const batchNo = sanitizeText(raw.batchNo, 64);
      const prodDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.prodDate || '')) ? String(raw.prodDate) : TODAY_STR;
      const qtyPacks = Number(raw.qtyPacks);
      const unitPrice = Number(raw.unitPrice);

      const prod = snap.products.find((p) => p.id === productId);
      if (!prod) return { status: 400, error: `商品不存在: ${productId}` };
      if (!batchNo) return { status: 400, error: '请填写生产批次号' };
      if (!isValidPositiveInt(qtyPacks, LIMITS.MAX_QTY_PACKS)) return { status: 400, error: '采购箱数非法' };
      if (!isValidPositiveMoney(unitPrice, LIMITS.MAX_UNIT_PRICE)) return { status: 400, error: '采购单价非法' };

      const amount = round2(qtyPacks * unitPrice);
      totalAmount = round2(totalAmount + amount);
      computedItems.push({ productId, batchNo, prodDate, qtyPacks, unitPrice: round2(unitPrice), amount });

      const existing = snap.batches.find((b) => b.productId === productId && b.warehouseId === warehouseId && b.batchNo === batchNo);
      if (existing) {
        existing.qtyPacks = Math.max(0, existing.qtyPacks + sign * qtyPacks);
        batchUpdates.push({ id: existing.id, qtyPacks: existing.qtyPacks, unitCost: round2(unitPrice) });
      } else if (orderType === 'purchase') {
        newBatches.push({
          id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId,
          warehouseId,
          batchNo,
          prodDate,
          expiryDate: addDays(prodDate, prod.shelfLifeDays || 180),
          qtyPacks,
          qtyLoose: 0,
          unitCost: round2(unitPrice),
        });
      }

      movements.push({
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date,
        docNo,
        type: orderType === 'purchase' ? '采购入库' : '采购退货',
        productId,
        warehouseId,
        batchNo,
        qtyChangePacks: sign * qtyPacks,
        qtyChangeLoose: 0,
        operator: auth.user.displayName,
        remark: remark || '采购入库',
      });
    }

    const paidAmount = round2(rawPaid);
    if (paidAmount > totalAmount) return { status: 400, error: '实付金额不能超过采购总额' };

    const oldAP = sup.payable;
    const deltaAP = orderType === 'purchase' ? round2(totalAmount - paidAmount) : -round2(totalAmount - paidAmount);
    const newAP = Math.max(0, round2(oldAP + deltaAP));

    const cfCheck = validateCustomFields('purchase', snap.customFieldDefs, body.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    const newOrder: PurchaseOrder = {
      id: `po-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      docNo,
      type: orderType,
      date,
      supplierId,
      warehouseId,
      buyer: auth.user.displayName,
      status: 'audited',
      paymentStatus: paidAmount >= totalAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid',
      items: computedItems,
      totalAmount,
      paidAmount,
      remark,
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };

    const finRecord: FinanceRecord | null =
      paidAmount > 0
        ? {
            id: `f-${Date.now()}`,
            docNo: generateDocNo('FK', snap.financeRecords.length + Date.now() % 1000),
            date,
            type: 'payment',
            partnerType: 'supplier',
            partnerId: supplierId,
            partnerName: sup.name,
            account: '基本户(招行)',
            amount: paidAmount,
            relatedDocNo: docNo,
            remark: '采购同步付款',
          }
        : null;

    commitPurchaseOrderOp(
      auth.companyId,
      newOrder,
      batchUpdates,
      newBatches,
      { id: sup.id, payable: newAP },
      movements,
      finRecord,
      makeAudit(auth, req, orderType === 'purchase' ? '采购入库' : '采购退货', docNo, `供应商:${sup.name} | 总额:¥${totalAmount} 实付:¥${paidAmount} | 应付 ¥${oldAP}→¥${newAP}`)
    );
  });
});

// ==================== Inventory Operations ====================

app.post('/api/inventory/unpack', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const { batchId, packsToUnpack } = req.body as { batchId?: string; packsToUnpack?: number };
  if (!batchId || !isValidPositiveInt(Number(packsToUnpack), LIMITS.MAX_QTY_PACKS)) {
    res.status(400).json({ error: '拆零箱数必须为正整数' });
    return;
  }
  const packs = Number(packsToUnpack);
  await runLockedTenantOp(req, res, { resourceKey: `batch:${batchId}` }, (snap, auth) => {
    const target = snap.batches.find((b) => b.id === batchId);
    const prod = target ? snap.products.find((p) => p.id === target.productId) : null;
    if (!target || !prod || target.qtyPacks < packs) return { status: 400, error: '无效的拆零批次或整箱库存不足' };
    const oldPacks = target.qtyPacks;
    const oldLoose = target.qtyLoose;
    const addedLoose = packs * prod.packRatio;
    const newPacks = oldPacks - packs;
    const newLoose = oldLoose + addedLoose;
    commitInventoryOp(
      auth.companyId,
      [{ id: target.id, qtyPacks: newPacks, qtyLoose: newLoose }],
      [],
      {
        id: `m-${Date.now()}`,
        date: TODAY_STR,
        docNo: generateDocNo('CX', snap.movements.length + Date.now() % 1000),
        type: '整箱拆零',
        productId: target.productId,
        warehouseId: target.warehouseId,
        batchNo: target.batchNo,
        qtyChangePacks: -packs,
        qtyChangeLoose: addedLoose,
        operator: auth.user.displayName,
        remark: `整箱拆零：${packs}${prod.packUnit} → ${addedLoose}${prod.baseUnit}`,
      },
      makeAudit(auth, req, '整箱拆零', `${prod.name}(${target.batchNo})`, `整箱 ${oldPacks}→${newPacks}, 散装 ${oldLoose}→${newLoose}`)
    );
  });
});

app.post('/api/inventory/transfer', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const { batchId, targetWarehouseId, packsToTransfer } = req.body as {
    batchId?: string;
    targetWarehouseId?: string;
    packsToTransfer?: number;
  };
  if (!batchId || !targetWarehouseId || !isValidPositiveInt(Number(packsToTransfer), LIMITS.MAX_QTY_PACKS)) {
    res.status(400).json({ error: '调拨箱数必须为正整数' });
    return;
  }
  const packs = Number(packsToTransfer);
  await runLockedTenantOp(req, res, { resourceKey: `batch:${batchId}` }, (snap, auth) => {
    const src = snap.batches.find((b) => b.id === batchId);
    const destWh = snap.warehouses.find((w) => w.id === targetWarehouseId);
    if (!src || !destWh || destWh.status === 'inactive' || src.warehouseId === targetWarehouseId || src.qtyPacks < packs) {
      return { status: 400, error: '无效的调拨参数、目标仓已停用或库存不足' };
    }
    const oldSrc = src.qtyPacks;
    const updates = [{ id: src.id, qtyPacks: src.qtyPacks - packs, qtyLoose: src.qtyLoose }];
    const newBatches: InventoryBatch[] = [];
    const dest = snap.batches.find((b) => b.productId === src.productId && b.warehouseId === targetWarehouseId && b.batchNo === src.batchNo);
    if (dest) {
      updates.push({ id: dest.id, qtyPacks: dest.qtyPacks + packs, qtyLoose: dest.qtyLoose });
    } else {
      newBatches.push({ ...src, id: `b-${Date.now()}`, warehouseId: targetWarehouseId, qtyPacks: packs, qtyLoose: 0 });
    }
    commitInventoryOp(
      auth.companyId,
      updates,
      newBatches,
      {
        id: `m-${Date.now()}`,
        date: TODAY_STR,
        docNo: generateDocNo('DB', snap.movements.length + Date.now() % 1000),
        type: '仓库调拨',
        productId: src.productId,
        warehouseId: targetWarehouseId,
        batchNo: src.batchNo,
        qtyChangePacks: packs,
        qtyChangeLoose: 0,
        operator: auth.user.displayName,
        remark: `调拨至 ${destWh.name}`,
      },
      makeAudit(auth, req, '仓库调拨', `批次 ${src.batchNo}`, `源仓 ${oldSrc}→${oldSrc - packs}箱, 调入 ${destWh.name} +${packs}箱`)
    );
  });
});

app.post('/api/inventory/adjust', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const { batchId, newQtyPacks, newQtyLoose, reason } = req.body as {
    batchId?: string;
    newQtyPacks?: number;
    newQtyLoose?: number;
    reason?: string;
  };
  const nextPacks = Number(newQtyPacks);
  const nextLoose = Number(newQtyLoose);
  if (!batchId || !isValidNonNegInt(nextPacks, LIMITS.MAX_STOCK_PACKS) || !isValidNonNegInt(nextLoose, LIMITS.MAX_STOCK_LOOSE)) {
    res.status(400).json({ error: `盘点数量非法：箱数须为 0~${LIMITS.MAX_STOCK_PACKS} 整数` });
    return;
  }
  await runLockedTenantOp(req, res, { resourceKey: `batch:${batchId}` }, (snap, auth) => {
    const target = snap.batches.find((b) => b.id === batchId);
    if (!target) return { status: 404, error: '批次不存在' };
    const diffPacks = nextPacks - target.qtyPacks;
    const diffLoose = nextLoose - target.qtyLoose;
    if (!auth.user.isSuperAdmin && Math.abs(diffPacks) > LIMITS.SUPER_ADMIN_ADJUST_THRESHOLD) {
      return { status: 403, error: `单次盘点调整超过 ${LIMITS.SUPER_ADMIN_ADJUST_THRESHOLD} 箱需超级管理员复核执行` };
    }
    const cleanReason = sanitizeText(reason, 200) || '库存盘点盈亏调整';
    commitInventoryOp(
      auth.companyId,
      [{ id: target.id, qtyPacks: nextPacks, qtyLoose: nextLoose }],
      [],
      {
        id: `m-${Date.now()}`,
        date: TODAY_STR,
        docNo: generateDocNo('PD', snap.movements.length + Date.now() % 1000),
        type: '盘点调整',
        productId: target.productId,
        warehouseId: target.warehouseId,
        batchNo: target.batchNo,
        qtyChangePacks: diffPacks,
        qtyChangeLoose: diffLoose,
        operator: auth.user.displayName,
        remark: cleanReason,
      },
      makeAudit(auth, req, '库存盘点调整', `批次 ${target.batchNo}`, `整箱 ${target.qtyPacks}→${nextPacks}, 散装 ${target.qtyLoose}→${nextLoose} | ${cleanReason}`)
    );
  });
});

// ==================== Warehouse Management & Batch Stock Migration ====================

function executeBatchWarehouseMigration(
  companyId: string,
  snap: TenantSnapshot,
  sourceWh: Warehouse,
  destWh: Warehouse,
  targetBatchIds: string[] | null,
  operatorName: string,
  reason: string,
  audit: Omit<BusinessAuditLog, 'id' | 'time'>,
  extraMasterSqlite?: (db: import('node:sqlite').DatabaseSync) => void,
  extraMasterSharded?: (master: import('./shardedJsonStore').ShardedMasterDoc) => void
): { migratedCount: number; totalPacks: number; totalLoose: number } {
  const candidates = snap.batches.filter(
    (b) =>
      b.warehouseId === sourceWh.id &&
      (b.qtyPacks > 0 || b.qtyLoose > 0) &&
      (!targetBatchIds || targetBatchIds.includes(b.id))
  );

  const updates = new Map<string, { id: string; qtyPacks: number; qtyLoose: number }>();
  const newBatches: InventoryBatch[] = [];
  const movements: StockMovement[] = [];
  let totalPacks = 0;
  let totalLoose = 0;

  for (let i = 0; i < candidates.length; i++) {
    const src = candidates[i];
    totalPacks += src.qtyPacks;
    totalLoose += src.qtyLoose;

    updates.set(src.id, { id: src.id, qtyPacks: 0, qtyLoose: 0 });

    const existingDest = snap.batches.find(
      (b) => b.productId === src.productId && b.warehouseId === destWh.id && b.batchNo === src.batchNo
    );
    if (existingDest) {
      const prev = updates.get(existingDest.id) || {
        id: existingDest.id,
        qtyPacks: existingDest.qtyPacks,
        qtyLoose: existingDest.qtyLoose,
      };
      updates.set(existingDest.id, {
        id: existingDest.id,
        qtyPacks: prev.qtyPacks + src.qtyPacks,
        qtyLoose: prev.qtyLoose + src.qtyLoose,
      });
    } else {
      const createdInNew = newBatches.find(
        (b) => b.productId === src.productId && b.batchNo === src.batchNo
      );
      if (createdInNew) {
        createdInNew.qtyPacks += src.qtyPacks;
        createdInNew.qtyLoose += src.qtyLoose;
      } else {
        newBatches.push({
          ...src,
          id: `b-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          warehouseId: destWh.id,
        });
      }
    }

    movements.push({
      id: `m-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      date: TODAY_STR,
      docNo: generateDocNo('DB', snap.movements.length + i + (Date.now() % 1000)),
      type: '仓库调拨',
      productId: src.productId,
      warehouseId: destWh.id,
      batchNo: src.batchNo,
      qtyChangePacks: src.qtyPacks,
      qtyChangeLoose: src.qtyLoose,
      operator: operatorName,
      remark: `${reason}：${sourceWh.name} → ${destWh.name}`,
    });
  }

  const updateList = Array.from(updates.values());
  commitMasterMutationOp(
    companyId,
    {
      sqlite: (db) => {
        const updBatch = db.prepare('UPDATE batches SET qty_packs = ?, qty_loose = ? WHERE id = ?');
        for (const u of updateList) updBatch.run(u.qtyPacks, u.qtyLoose, u.id);
        const insBatch = db.prepare('INSERT INTO batches VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        for (const nb of newBatches) {
          insBatch.run(nb.id, nb.productId, nb.warehouseId, nb.batchNo, nb.prodDate, nb.expiryDate, nb.qtyPacks, nb.qtyLoose, nb.unitCost);
        }
        const insMov = db.prepare('INSERT INTO stock_movements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        for (const mv of movements) {
          insMov.run(mv.id, mv.date, mv.docNo, mv.type, mv.productId, mv.warehouseId, mv.batchNo, mv.qtyChangePacks, mv.qtyChangeLoose, mv.operator, mv.remark, nextSeq(db));
        }
        if (extraMasterSqlite) extraMasterSqlite(db);
      },
      sharded: (master) => {
        const uMap = new Map(updateList.map((u) => [u.id, u]));
        master.batches = master.batches.map((b) => {
          const u = uMap.get(b.id);
          return u ? { ...b, qtyPacks: u.qtyPacks, qtyLoose: u.qtyLoose } : b;
        });
        master.batches.push(...newBatches);
        if (extraMasterSharded) extraMasterSharded(master);
      },
    },
    audit
  );

  if (getActiveStorageEngine() === 'sharded-json' && movements.length > 0) {
    appendShardedMovements(companyId, movements);
  }

  return { migratedCount: candidates.length, totalPacks, totalLoose };
}

app.post('/api/warehouses', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 60);
  const manager = sanitizeText(b.manager, 40);
  const address = sanitizeText(b.address, 120);
  const type: Warehouse['type'] =
    b.type === 'promo' || b.type === 'cold' ? b.type : 'normal';
  if (!name) {
    res.status(400).json({ error: '请填写仓库名称' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    if (snap.warehouses.some((w) => w.name === name)) {
      return { status: 409, error: `仓库「${name}」已存在` };
    }
    const rawCode = sanitizeText(b.code, 24);
    const code = rawCode || `WH-${String(snap.warehouses.length + 1).padStart(3, '0')}`;
    if (snap.warehouses.some((w) => w.code.toLowerCase() === code.toLowerCase())) {
      return { status: 409, error: `仓库编码「${code}」已存在` };
    }
    const created: Warehouse = {
      id: `wh-${Date.now()}`,
      code,
      name,
      type,
      manager: manager || auth.user.displayName,
      address: address || '未填写地址',
      status: 'active',
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(
            'INSERT INTO warehouses (id, code, name, type, manager, address, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(created.id, created.code, created.name, created.type, created.manager, created.address, 'active');
        },
        sharded: (master) => master.warehouses.push(created),
      },
      makeAudit(auth, req, '新建仓库', created.code, `${created.name} (${created.type}) | 负责人:${created.manager}`)
    );
  });
});

app.put('/api/warehouses/:id', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 60);
  if (!name) {
    res.status(400).json({ error: '请填写仓库名称' });
    return;
  }

  await runLockedTenantOp(req, res, { resourceKey: `warehouse:${req.params.id}` }, (snap, auth) => {
    const existing = snap.warehouses.find((w) => w.id === req.params.id);
    if (!existing) return { status: 404, error: '仓库不存在' };
    if (snap.warehouses.some((w) => w.id !== existing.id && w.name === name)) {
      return { status: 409, error: `仓库名称「${name}」已被占用` };
    }
    const updated: Warehouse = {
      ...existing,
      name,
      type: b.type === 'promo' || b.type === 'cold' || b.type === 'normal' ? b.type : existing.type,
      manager: sanitizeText(b.manager, 40) || existing.manager,
      address: sanitizeText(b.address, 120) || existing.address,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare('UPDATE warehouses SET name = ?, type = ?, manager = ?, address = ? WHERE id = ?').run(
            updated.name, updated.type, updated.manager, updated.address, updated.id
          );
        },
        sharded: (master) => {
          master.warehouses = master.warehouses.map((w) => (w.id === updated.id ? updated : w));
        },
      },
      makeAudit(auth, req, '修改仓库信息', updated.code, `${existing.name}→${updated.name} | 负责人:${updated.manager}`)
    );
  });
});

app.post('/api/warehouses/:id/batch-transfer', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const b = req.body as { targetWarehouseId?: string; batchIds?: string[]; reason?: string };
  const targetWarehouseId = sanitizeText(b.targetWarehouseId, 64);
  const reason = sanitizeText(b.reason, 100) || '批量移库';
  const batchIds = Array.isArray(b.batchIds) && b.batchIds.length > 0 ? b.batchIds.map(String) : null;

  if (!targetWarehouseId || targetWarehouseId === req.params.id) {
    res.status(400).json({ error: '请选择有效的目标接收仓库（不能与源仓库相同）' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const srcWh = snap.warehouses.find((w) => w.id === req.params.id);
    const destWh = snap.warehouses.find((w) => w.id === targetWarehouseId);
    if (!srcWh || !destWh) return { status: 404, error: '源仓库或目标仓库不存在' };
    if (destWh.status === 'inactive') return { status: 400, error: `目标仓库「${destWh.name}」已停用，无法接收库存` };

    const matching = snap.batches.filter(
      (x) =>
        x.warehouseId === srcWh.id &&
        (x.qtyPacks > 0 || x.qtyLoose > 0) &&
        (!batchIds || batchIds.includes(x.id))
    );
    if (matching.length === 0) {
      return { status: 400, error: '源仓库没有可转移的在库商品批次' };
    }

    const totalPacks = matching.reduce((s, x) => s + x.qtyPacks, 0);
    const totalLoose = matching.reduce((s, x) => s + x.qtyLoose, 0);
    executeBatchWarehouseMigration(
      auth.companyId,
      snap,
      srcWh,
      destWh,
      batchIds,
      auth.user.displayName,
      reason,
      makeAudit(
        auth,
        req,
        '仓库批量转移库存',
        `${srcWh.code}→${destWh.code}`,
        `${srcWh.name} 批量迁出 ${matching.length} 个批次（共 ${totalPacks}箱 + ${totalLoose}散装）至 ${destWh.name} | ${reason}`
      )
    );
  });
});

app.post('/api/warehouses/:id/status', requireAuth, requirePerm('inventory', 'write'), async (req, res) => {
  const b = req.body as { status?: string; targetWarehouseId?: string };
  const nextStatus: 'active' | 'inactive' = b.status === 'inactive' ? 'inactive' : 'active';
  const targetWarehouseId = sanitizeText(b.targetWarehouseId, 64);

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const srcWh = snap.warehouses.find((w) => w.id === req.params.id);
    if (!srcWh) return { status: 404, error: '仓库不存在' };

    if (nextStatus === 'active') {
      commitMasterMutationOp(
        auth.companyId,
        {
          sqlite: (db) => db.prepare("UPDATE warehouses SET status = 'active' WHERE id = ?").run(srcWh.id),
          sharded: (master) => {
            master.warehouses = master.warehouses.map((w) => (w.id === srcWh.id ? { ...w, status: 'active' } : w));
          },
        },
        makeAudit(auth, req, '重新启用仓库', srcWh.code, srcWh.name)
      );
      return;
    }

    const activeWarehouses = snap.warehouses.filter((w) => w.status !== 'inactive');
    if (activeWarehouses.length <= 1) {
      return { status: 400, error: '系统至少需要保留 1 个启用中的仓库，无法停用最后一个仓库' };
    }

    const remainingBatches = snap.batches.filter(
      (x) => x.warehouseId === srcWh.id && (x.qtyPacks > 0 || x.qtyLoose > 0)
    );

    if (remainingBatches.length > 0) {
      if (!targetWarehouseId || targetWarehouseId === srcWh.id) {
        const packs = remainingBatches.reduce((s, x) => s + x.qtyPacks, 0);
        return {
          status: 400,
          error: `仓库「${srcWh.name}」仍有 ${remainingBatches.length} 个在库批次（共 ${packs} 箱），停用前必须指定目标仓库批量转移库存`,
        };
      }
      const destWh = snap.warehouses.find((w) => w.id === targetWarehouseId && w.status !== 'inactive');
      if (!destWh) return { status: 400, error: '目标接收仓库不存在或已停用' };

      const totalPacks = remainingBatches.reduce((s, x) => s + x.qtyPacks, 0);
      const totalLoose = remainingBatches.reduce((s, x) => s + x.qtyLoose, 0);
      executeBatchWarehouseMigration(
        auth.companyId,
        snap,
        srcWh,
        destWh,
        null,
        auth.user.displayName,
        '停用仓库整仓迁移',
        makeAudit(
          auth,
          req,
          '停用仓库并整仓迁移',
          srcWh.code,
          `停用「${srcWh.name}」，自动转移 ${remainingBatches.length} 个批次（${totalPacks}箱+${totalLoose}散装）至「${destWh.name}」`
        ),
        (db) => db.prepare("UPDATE warehouses SET status = 'inactive' WHERE id = ?").run(srcWh.id),
        (master) => {
          master.warehouses = master.warehouses.map((w) => (w.id === srcWh.id ? { ...w, status: 'inactive' } : w));
        }
      );
      return;
    }

    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => db.prepare("UPDATE warehouses SET status = 'inactive' WHERE id = ?").run(srcWh.id),
        sharded: (master) => {
          master.warehouses = master.warehouses.map((w) => (w.id === srcWh.id ? { ...w, status: 'inactive' } : w));
        },
      },
      makeAudit(auth, req, '停用空仓库', srcWh.code, `${srcWh.name}（无剩余库存，直接停用）`)
    );
  });
});

// ==================== Finance & Master Data ====================

app.post('/api/finance', requireAuth, requirePerm('finance', 'write'), async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const type = body.type === 'receipt' || body.type === 'payment' || body.type === 'expense' ? body.type : null;
  const amount = Number(body.amount);
  const account = VALID_ACCOUNTS.includes(body.account as BankAccount) ? (body.account as BankAccount) : '基本户(招行)';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : TODAY_STR;
  const partnerId = sanitizeText(body.partnerId, 64);
  const remark = sanitizeText(body.remark, 200);

  if (!type || !isValidPositiveMoney(amount, LIMITS.MAX_FINANCE_AMOUNT)) {
    res.status(400).json({ error: '资金单据类型或金额非法' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const safeAmount = round2(amount);
    let partnerName = sanitizeText(body.partnerName, 100) || '日常经营费用';
    let partnerType: FinanceRecord['partnerType'] = 'other';
    let custAR: { id: string; receivable: number } | null = null;
    let supAP: { id: string; payable: number } | null = null;
    let detail = `账户:${account} | 金额:¥${safeAmount}`;

    if (type === 'receipt') {
      const c = snap.customers.find((x) => x.id === partnerId);
      if (!c) return { status: 400, error: '收款客户不存在' };
      if (safeAmount > c.receivable) return { status: 400, error: '收款金额不能超过客户应收余额' };
      custAR = { id: c.id, receivable: round2(c.receivable - safeAmount) };
      partnerName = c.name;
      partnerType = 'customer';
      detail = `客户:${c.name} | 收款 ¥${safeAmount} | 应收 ¥${c.receivable}→¥${custAR.receivable}`;
    } else if (type === 'payment') {
      const s = snap.suppliers.find((x) => x.id === partnerId);
      if (!s) return { status: 400, error: '付款供应商不存在' };
      if (safeAmount > s.payable) return { status: 400, error: '付款金额不能超过供应商应付余额' };
      supAP = { id: s.id, payable: round2(s.payable - safeAmount) };
      partnerName = s.name;
      partnerType = 'supplier';
      detail = `供应商:${s.name} | 付款 ¥${safeAmount} | 应付 ¥${s.payable}→¥${supAP.payable}`;
    }

    const docNo = generateDocNo(type === 'receipt' ? 'SK' : type === 'payment' ? 'FK' : 'FY', snap.financeRecords.length + Date.now() % 1000);
    commitFinanceOp(
      auth.companyId,
      { id: `f-${Date.now()}`, docNo, date, type, partnerType, partnerId: partnerType === 'other' ? undefined : partnerId, partnerName, account, amount: safeAmount, remark },
      custAR,
      supAP,
      makeAudit(auth, req, type === 'receipt' ? '客户收款核销' : type === 'payment' ? '供应商付款' : '经营费用登记', docNo, detail)
    );
  });
});

app.post('/api/products', requireAuth, requirePerm('products', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  const brand = sanitizeText(b.brand, 50);
  const category = VALID_CATEGORIES.includes(b.category as SnackCategory) ? (b.category as SnackCategory) : '辣条豆干';
  const packRatio = Number(b.packRatio);
  const shelfLifeDays = Number(b.shelfLifeDays);
  const purchasePrice = Number(b.purchasePrice);
  const wholesalePriceA = Number(b.wholesalePriceA);
  const wholesalePriceB = Number(b.wholesalePriceB);
  const wholesalePriceC = Number(b.wholesalePriceC);

  if (
    !name || !brand ||
    !isValidPositiveInt(packRatio, 1000) ||
    !isValidPositiveInt(shelfLifeDays, 3650) ||
    !isValidPositiveMoney(purchasePrice, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceA, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceB, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceC, LIMITS.MAX_UNIT_PRICE)
  ) {
    res.status(400).json({ error: '商品参数非法（禁止负数或超限）' });
    return;
  }

  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const cfCheck = validateCustomFields('product', snap.customFieldDefs, b.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    const created: Product = {
      id: `p-${Date.now()}`,
      sku: sanitizeText(b.sku, 40) || `SNK-${Date.now().toString().slice(-5)}`,
      barcode: sanitizeText(b.barcode, 40) || `69${Date.now().toString().slice(-11)}`,
      name, brand, category,
      spec: sanitizeText(b.spec, 60) || `${packRatio}包/箱`,
      baseUnit: sanitizeText(b.baseUnit, 10) || '包',
      packUnit: sanitizeText(b.packUnit, 10) || '箱',
      packRatio, shelfLifeDays,
      alertDays: isValidPositiveInt(Number(b.alertDays), 365) ? Number(b.alertDays) : 45,
      purchasePrice: round2(purchasePrice),
      wholesalePriceA: round2(wholesalePriceA),
      wholesalePriceB: round2(wholesalePriceB),
      wholesalePriceC: round2(wholesalePriceC),
      retailPrice: round2(wholesalePriceC * 1.2),
      minStock: isValidNonNegInt(Number(b.minStock), LIMITS.MAX_STOCK_PACKS) ? Number(b.minStock) : 50,
      maxStock: isValidPositiveInt(Number(b.maxStock), LIMITS.MAX_STOCK_PACKS) ? Number(b.maxStock) : 400,
      status: 'active',
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            INSERT INTO products (
              id, sku, barcode, name, brand, category, spec, base_unit, pack_unit, pack_ratio,
              shelf_life_days, alert_days, purchase_price, wholesale_price_a, wholesale_price_b,
              wholesale_price_c, retail_price, min_stock, max_stock, status, custom_fields_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            created.id, created.sku, created.barcode, created.name, created.brand, created.category, created.spec,
            created.baseUnit, created.packUnit, created.packRatio, created.shelfLifeDays, created.alertDays,
            created.purchasePrice, created.wholesalePriceA, created.wholesalePriceB, created.wholesalePriceC,
            created.retailPrice, created.minStock, created.maxStock, created.status,
            JSON.stringify(created.customFields || {})
          );
        },
        sharded: (master) => master.products.unshift(created),
      },
      makeAudit(auth, req, '新增商品', created.sku, `${created.name} | 进价¥${created.purchasePrice}`)
    );
  });
});

app.put('/api/products/:id', requireAuth, requirePerm('products', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  const brand = sanitizeText(b.brand, 50);
  const spec = sanitizeText(b.spec, 60);
  const packRatio = Number(b.packRatio);
  const shelfLifeDays = Number(b.shelfLifeDays);
  const purchasePrice = Number(b.purchasePrice);
  const wholesalePriceA = Number(b.wholesalePriceA);
  const wholesalePriceB = Number(b.wholesalePriceB);
  const wholesalePriceC = Number(b.wholesalePriceC);

  if (
    !name ||
    !isValidPositiveInt(packRatio, 1000) ||
    !isValidPositiveInt(shelfLifeDays, 3650) ||
    !isValidPositiveMoney(purchasePrice, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceA, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceB, LIMITS.MAX_UNIT_PRICE) ||
    !isValidPositiveMoney(wholesalePriceC, LIMITS.MAX_UNIT_PRICE)
  ) {
    res.status(400).json({ error: '商品名称、换算比例、保质期或各档批发价非法' });
    return;
  }

  await runLockedTenantOp(req, res, { resourceKey: `product:${req.params.id}` }, (snap, auth) => {
    const existing = snap.products.find((p) => p.id === req.params.id);
    if (!existing) return { status: 404, error: '商品不存在' };

    const cfCheck = validateCustomFields('product', snap.customFieldDefs, b.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    const updated: Product = {
      ...existing,
      name,
      brand: brand || existing.brand,
      barcode: sanitizeText(b.barcode, 40) || existing.barcode,
      category: VALID_CATEGORIES.includes(b.category as SnackCategory)
        ? (b.category as SnackCategory)
        : existing.category,
      spec: spec || existing.spec,
      packRatio,
      shelfLifeDays,
      alertDays: isValidPositiveInt(Number(b.alertDays), 365) ? Number(b.alertDays) : existing.alertDays,
      purchasePrice: round2(purchasePrice),
      wholesalePriceA: round2(wholesalePriceA),
      wholesalePriceB: round2(wholesalePriceB),
      wholesalePriceC: round2(wholesalePriceC),
      retailPrice: round2(wholesalePriceC * 1.2),
      minStock: isValidNonNegInt(Number(b.minStock), LIMITS.MAX_STOCK_PACKS)
        ? Number(b.minStock)
        : existing.minStock,
      maxStock: isValidPositiveInt(Number(b.maxStock), LIMITS.MAX_STOCK_PACKS)
        ? Number(b.maxStock)
        : existing.maxStock,
      status: b.status === 'inactive' ? 'inactive' : 'active',
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };

    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            UPDATE products SET
              barcode = ?, name = ?, brand = ?, category = ?, spec = ?, pack_ratio = ?,
              shelf_life_days = ?, alert_days = ?, purchase_price = ?, wholesale_price_a = ?,
              wholesale_price_b = ?, wholesale_price_c = ?, retail_price = ?, min_stock = ?,
              max_stock = ?, status = ?, custom_fields_json = ?
            WHERE id = ?
          `).run(
            updated.barcode, updated.name, updated.brand, updated.category, updated.spec, updated.packRatio,
            updated.shelfLifeDays, updated.alertDays, updated.purchasePrice, updated.wholesalePriceA,
            updated.wholesalePriceB, updated.wholesalePriceC, updated.retailPrice, updated.minStock,
            updated.maxStock, updated.status, JSON.stringify(updated.customFields || {}),
            updated.id
          );
        },
        sharded: (master) => {
          master.products = master.products.map((p) => (p.id === updated.id ? updated : p));
        },
      },
      makeAudit(
        auth,
        req,
        '修改商品档案',
        updated.sku,
        `${updated.name} | 进价 ¥${existing.purchasePrice}→¥${updated.purchasePrice} | A价 ¥${existing.wholesalePriceA}→¥${updated.wholesalePriceA}`
      )
    );
  });
});

app.post('/api/customers', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  const creditLimit = Number(b.creditLimit ?? 0);
  if (!name || !isValidNonNegMoney(creditLimit, LIMITS.MAX_CREDIT_LIMIT)) {
    res.status(400).json({ error: '客户名称或授信额度非法' });
    return;
  }
  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const cfCheck = validateCustomFields('customer', snap.customFieldDefs, b.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    const code = `KH-${String(snap.customers.length + 1).padStart(3, '0')}`;
    const c = {
      id: `c-${Date.now()}`,
      code, name,
      tier: sanitizeText(b.tier, 30) || snap.partnerTypes.customerTypes[0] || '零食连锁',
      contact: sanitizeText(b.contact, 40),
      phone: sanitizeText(b.phone, 30),
      region: sanitizeText(b.region, 50) || '浙江·杭州',
      creditLimit: round2(creditLimit),
      receivable: 0,
      salesperson: auth.user.displayName,
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            INSERT INTO customers (
              id, code, name, tier, contact, phone, region, credit_limit, receivable, salesperson, custom_fields_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            c.id, c.code, c.name, c.tier, c.contact, c.phone, c.region, c.creditLimit, c.receivable, c.salesperson,
            JSON.stringify(c.customFields || {})
          );
        },
        sharded: (master) => master.customers.unshift(c),
      },
      makeAudit(auth, req, '新增客户', code, `${name} | 授信¥${round2(creditLimit)}`)
    );
  });
});

app.put('/api/customers/:id', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  const creditLimit = Number(b.creditLimit ?? 0);
  if (!name || !isValidNonNegMoney(creditLimit, LIMITS.MAX_CREDIT_LIMIT)) {
    res.status(400).json({ error: '客户名称或授信额度非法' });
    return;
  }

  await runLockedTenantOp(req, res, { resourceKey: `customer:${req.params.id}` }, (snap, auth) => {
    const existing = snap.customers.find((c) => c.id === req.params.id);
    if (!existing) return { status: 404, error: '客户不存在' };

    const cfCheck = validateCustomFields('customer', snap.customFieldDefs, b.customFields);
    if (!cfCheck.ok) return { status: 400, error: cfCheck.error };

    // Financial integrity: receivable is strictly preserved, never editable via master-data PUT
    const updated = {
      ...existing,
      name,
      tier: sanitizeText(b.tier, 30) || existing.tier,
      contact: sanitizeText(b.contact, 40),
      phone: sanitizeText(b.phone, 30),
      region: sanitizeText(b.region, 50) || existing.region,
      creditLimit: round2(creditLimit),
      salesperson: sanitizeText(b.salesperson, 40) || existing.salesperson,
      customFields: Object.keys(cfCheck.values).length > 0 ? cfCheck.values : undefined,
    };

    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            UPDATE customers SET
              name = ?, tier = ?, contact = ?, phone = ?, region = ?, credit_limit = ?, salesperson = ?, custom_fields_json = ?
            WHERE id = ?
          `).run(
            updated.name, updated.tier, updated.contact, updated.phone, updated.region,
            updated.creditLimit, updated.salesperson, JSON.stringify(updated.customFields || {}),
            updated.id
          );
        },
        sharded: (master) => {
          master.customers = master.customers.map((c) => (c.id === updated.id ? updated : c));
        },
      },
      makeAudit(
        auth,
        req,
        '修改客户档案',
        updated.code,
        `${updated.name} (${updated.tier}) | 授信 ¥${existing.creditLimit}→¥${updated.creditLimit}`
      )
    );
  });
});

app.post('/api/suppliers', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  if (!name) {
    res.status(400).json({ error: '请填写供应商名称' });
    return;
  }
  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const code = `GY-${String(snap.suppliers.length + 1).padStart(3, '0')}`;
    const s = {
      id: `s-${Date.now()}`,
      code, name,
      category: sanitizeText(b.category, 40) || '综合零食',
      contact: sanitizeText(b.contact, 40),
      phone: sanitizeText(b.phone, 30),
      payable: 0,
      settlementTerms: sanitizeText(b.settlementTerms, 40) || '月结30天',
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare('INSERT INTO suppliers VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
            s.id, s.code, s.name, s.category, s.contact, s.phone, s.payable, s.settlementTerms
          );
        },
        sharded: (master) => master.suppliers.unshift(s),
      },
      makeAudit(auth, req, '新增供应商', code, name)
    );
  });
});

app.put('/api/suppliers/:id', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = sanitizeText(b.name, 100);
  if (!name) {
    res.status(400).json({ error: '请填写供应商名称' });
    return;
  }

  await runLockedTenantOp(req, res, { resourceKey: `supplier:${req.params.id}` }, (snap, auth) => {
    const existing = snap.suppliers.find((s) => s.id === req.params.id);
    if (!existing) return { status: 404, error: '供应商不存在' };

    // Financial integrity: payable is strictly preserved
    const updated = {
      ...existing,
      name,
      category: sanitizeText(b.category, 40) || existing.category,
      contact: sanitizeText(b.contact, 40),
      phone: sanitizeText(b.phone, 30),
      settlementTerms: sanitizeText(b.settlementTerms, 40) || existing.settlementTerms,
    };

    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            UPDATE suppliers SET name = ?, category = ?, contact = ?, phone = ?, settlement_terms = ?
            WHERE id = ?
          `).run(updated.name, updated.category, updated.contact, updated.phone, updated.settlementTerms, updated.id);
        },
        sharded: (master) => {
          master.suppliers = master.suppliers.map((s) => (s.id === updated.id ? updated : s));
        },
      },
      makeAudit(auth, req, '修改供应商档案', updated.code, `${updated.name} | ${updated.settlementTerms}`)
    );
  });
});

// ==================== Dynamic Partner Types (Customer & Supplier Categories) ====================

app.post('/api/partner-types', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as { kind?: unknown; name?: unknown };
  const kind = b.kind === 'customer' || b.kind === 'supplier' ? b.kind : null;
  const typeName = sanitizeText(b.name, 24);
  if (!kind || !typeName) {
    res.status(400).json({ error: '请选择对象分类并填写类型名称（1~24字）' });
    return;
  }

  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const current = snap.partnerTypes;
    const list = kind === 'customer' ? [...current.customerTypes] : [...current.supplierTypes];
    if (list.includes(typeName)) {
      return { status: 409, error: `类型「${typeName}」已存在` };
    }
    if (list.length >= 30) {
      return { status: 400, error: '单类最多支持 30 个自定义类型' };
    }
    list.push(typeName);
    const next = {
      customerTypes: kind === 'customer' ? list : current.customerTypes,
      supplierTypes: kind === 'supplier' ? list : current.supplierTypes,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => setMetaString(db, 'partnerTypesJson', JSON.stringify(next)),
        sharded: (master) => {
          master.partnerTypes = next;
        },
      },
      makeAudit(auth, req, '新增往来单位类型', kind === 'customer' ? '客户类型' : '供应商类型', typeName)
    );
  });
});

app.delete('/api/partner-types', requireAuth, requirePerm('partners', 'write'), async (req, res) => {
  const b = req.body as { kind?: unknown; name?: unknown };
  const kind = b.kind === 'customer' || b.kind === 'supplier' ? b.kind : null;
  const typeName = sanitizeText(b.name, 24);
  if (!kind || !typeName) {
    res.status(400).json({ error: '缺少类型参数' });
    return;
  }
  const builtInDefaults =
    kind === 'customer' ? DEFAULT_PARTNER_TYPES.customerTypes : DEFAULT_PARTNER_TYPES.supplierTypes;
  if (builtInDefaults.includes(typeName)) {
    res.status(400).json({ error: `内置基础类型「${typeName}」不可删除` });
    return;
  }

  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const current = snap.partnerTypes;
    const list = (kind === 'customer' ? current.customerTypes : current.supplierTypes).filter(
      (x) => x !== typeName
    );
    const next = {
      customerTypes: kind === 'customer' ? list : current.customerTypes,
      supplierTypes: kind === 'supplier' ? list : current.supplierTypes,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => setMetaString(db, 'partnerTypesJson', JSON.stringify(next)),
        sharded: (master) => {
          master.partnerTypes = next;
        },
      },
      makeAudit(auth, req, '删除往来单位类型', kind === 'customer' ? '客户类型' : '供应商类型', typeName)
    );
  });
});

// ==================== Custom Fields Management (Super Admin or Designated Users) ====================

const VALID_CF_ENTITIES: CustomFieldEntity[] = ['sales', 'purchase', 'product', 'customer'];
const VALID_CF_TYPES: CustomFieldType[] = ['text', 'number', 'date', 'select'];

app.post('/api/custom-fields', requireAuth, requirePerm('custom_fields', 'write'), async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const entity = VALID_CF_ENTITIES.includes(b.entity as CustomFieldEntity)
    ? (b.entity as CustomFieldEntity)
    : null;
  const fieldType = VALID_CF_TYPES.includes(b.fieldType as CustomFieldType)
    ? (b.fieldType as CustomFieldType)
    : 'text';
  const label = sanitizeText(b.label, 40);
  const placeholder = sanitizeText(b.placeholder, 80);
  const required = Boolean(b.required);
  const options = Array.isArray(b.options)
    ? b.options.map((x) => sanitizeText(x, 40)).filter(Boolean).slice(0, 30)
    : [];

  if (!entity || !label) {
    res.status(400).json({ error: '请选择单据类型并填写字段名称' });
    return;
  }
  if (fieldType === 'select' && options.length === 0) {
    res.status(400).json({ error: '下拉选择类型至少需要 1 个选项' });
    return;
  }

  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const existingForEntity = snap.customFieldDefs.filter((d) => d.entity === entity);
    if (existingForEntity.length >= 20) {
      return { status: 400, error: '单个单据类型最多支持 20 个自定义字段' };
    }
    if (existingForEntity.some((d) => d.label === label)) {
      return { status: 409, error: `字段「${label}」已存在` };
    }
    const def: CustomFieldDef = {
      id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      entity,
      key: `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label,
      fieldType,
      required,
      options,
      placeholder,
      enabled: true,
      createdAt: TODAY_STR,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare(`
            INSERT INTO custom_field_defs (id, entity, field_key, label, field_type, required, options_json, placeholder, enabled, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            def.id, def.entity, def.key, def.label, def.fieldType, def.required ? 1 : 0,
            JSON.stringify(def.options || []), def.placeholder || '', 1, def.createdAt
          );
        },
        sharded: (master) => {
          master.customFieldDefs = [...(master.customFieldDefs || []), def];
        },
      },
      makeAudit(auth, req, '新增自定义字段', `${entity}:${label}`, `类型:${fieldType} 必填:${required ? '是' : '否'}`)
    );
  });
});

app.post('/api/custom-fields/:id/toggle', requireAuth, requirePerm('custom_fields', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const target = snap.customFieldDefs.find((d) => d.id === req.params.id);
    if (!target) return { status: 404, error: '自定义字段不存在' };
    const nextEnabled = !target.enabled;
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('UPDATE custom_field_defs SET enabled = ? WHERE id = ?').run(nextEnabled ? 1 : 0, target.id),
      sharded: (master) => {
        const it = (master.customFieldDefs || []).find((d) => d.id === target.id);
        if (it) it.enabled = nextEnabled;
      },
    });
  });
});

app.delete('/api/custom-fields/:id', requireAuth, requirePerm('custom_fields', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (snap, auth) => {
    const target = snap.customFieldDefs.find((d) => d.id === req.params.id);
    if (!target) return { status: 404, error: '自定义字段不存在' };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => db.prepare('DELETE FROM custom_field_defs WHERE id = ?').run(target.id),
        sharded: (master) => {
          master.customFieldDefs = (master.customFieldDefs || []).filter((d) => d.id !== target.id);
        },
      },
      makeAudit(auth, req, '删除自定义字段', `${target.entity}:${target.label}`, '删除扩展字段定义')
    );
  });
});

// ==================== BI & Auto Reports ====================

app.post('/api/bi-reports', requireAuth, requirePerm('bi', 'write'), async (req, res) => {
  const report = req.body as Omit<SavedBIReport, 'id' | 'createdAt'>;
  await runLockedTenantOp(req, res, {}, (_snap, auth) => {
    const saved: SavedBIReport = { ...report, id: `bi-${Date.now()}`, createdAt: TODAY_STR };
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('INSERT INTO saved_bi_reports VALUES (?, ?, ?)').run(saved.id, nextSeq(db), JSON.stringify(saved)),
      sharded: (master) => master.savedBIReports.unshift(saved),
    });
  });
});

app.delete('/api/bi-reports/:id', requireAuth, requirePerm('bi', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, {}, (_snap, auth) => {
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('DELETE FROM saved_bi_reports WHERE id = ?').run(req.params.id),
      sharded: (master) => {
        master.savedBIReports = master.savedBIReports.filter((r) => r.id !== req.params.id);
      },
    });
  });
});

app.post('/api/bi-reports/:id/pin', requireAuth, requirePerm('bi', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const target = snap.savedBIReports.find((r) => r.id === req.params.id);
    if (!target) return;
    const toggled = { ...target, pinnedToDashboard: !target.pinnedToDashboard };
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('UPDATE saved_bi_reports SET json_data = ? WHERE id = ?').run(JSON.stringify(toggled), target.id),
      sharded: (master) => {
        const it = master.savedBIReports.find((r) => r.id === target.id);
        if (it) it.pinnedToDashboard = toggled.pinnedToDashboard;
      },
    });
  });
});

app.post('/api/auto-reports/:id/toggle', requireAuth, requirePerm('reports', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    const target = snap.autoReportTasks.find((t) => t.id === req.params.id);
    if (!target) return;
    const nextEnabled = !target.enabled;
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('UPDATE auto_report_tasks SET enabled = ? WHERE id = ?').run(nextEnabled ? 1 : 0, target.id),
      sharded: (master) => {
        const it = master.autoReportTasks.find((t) => t.id === target.id);
        if (it) it.enabled = nextEnabled;
      },
    });
  });
});

app.post('/api/auto-reports/:id/trigger', requireAuth, requirePerm('reports', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, { skipVersionCheck: true }, (_snap, auth) => {
    const ts = `${TODAY_STR} ${new Date().toTimeString().slice(0, 5)}`;
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('UPDATE auto_report_tasks SET last_generated = ? WHERE id = ?').run(ts, req.params.id),
      sharded: (master) => {
        const it = master.autoReportTasks.find((t) => t.id === req.params.id);
        if (it) it.lastGenerated = ts;
      },
    });
  });
});

// ==================== RBAC User Account Management ====================

app.post('/api/users', requireAuth, requirePerm('users', 'write'), async (req, res) => {
  const { username, password, displayName, roleName, permissions } = req.body as {
    username?: string;
    password?: string;
    displayName?: string;
    roleName?: string;
    permissions?: StoredUserAccount['permissions'];
  };
  if (!username?.trim() || !displayName?.trim() || !password) {
    res.status(400).json({ error: '请完整填写登录账号、姓名和密码' });
    return;
  }
  const pwdCheck = validatePasswordStrength(password);
  if (!pwdCheck.ok) {
    res.status(400).json({ error: pwdCheck.error });
    return;
  }
  await runLockedTenantOp(req, res, {}, (snap, auth) => {
    if (snap.accounts.some((a) => a.username.toLowerCase() === username.trim().toLowerCase())) {
      return { status: 409, error: `本公司内登录账号「${username}」已存在` };
    }
    const created: StoredUserAccount = {
      id: `u-${Date.now()}`,
      username: username.trim(),
      passwordHash: hashPassword(password),
      displayName: displayName.trim(),
      roleName: roleName?.trim() || '普通员工',
      isSuperAdmin: false,
      mustChangePassword: false,
      status: 'active',
      createdAt: TODAY_STR,
      permissions: permissions!,
    };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
            created.id, created.username, created.passwordHash, created.displayName, created.roleName,
            0, 0, created.status, created.createdAt, JSON.stringify(created.permissions)
          );
        },
        sharded: (master) => master.accounts.push(created),
      },
      makeAudit(auth, req, '创建员工账号', created.username, `${created.displayName}(${created.roleName})`)
    );
  });
});

app.put('/api/users/:id', requireAuth, requirePerm('users', 'write'), async (req, res) => {
  const { displayName, roleName, password, permissions } = req.body as {
    displayName?: string;
    roleName?: string;
    password?: string;
    permissions?: StoredUserAccount['permissions'];
  };
  if (password && password.trim().length > 0) {
    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.ok) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }
  }
  await runLockedTenantOp(req, res, { resourceKey: `user:${req.params.id}` }, (snap, auth) => {
    const target = snap.accounts.find((a) => a.id === req.params.id);
    if (!target) return { status: 404, error: '账号不存在' };
    if (target.isSuperAdmin) return { status: 403, error: '内置超级管理员权限不可通过此接口修改' };
    const nextHash = password && password.trim() ? hashPassword(password) : target.passwordHash;
    const nextName = displayName?.trim() || target.displayName;
    const nextRole = roleName?.trim() || target.roleName;
    const nextPerms = permissions || target.permissions;
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => {
          db.prepare('UPDATE accounts SET password_hash = ?, display_name = ?, role_name = ?, permissions_json = ? WHERE id = ?').run(
            nextHash, nextName, nextRole, JSON.stringify(nextPerms), target.id
          );
        },
        sharded: (master) => {
          const acc = master.accounts.find((a) => a.id === target.id);
          if (acc) {
            acc.passwordHash = nextHash;
            acc.displayName = nextName;
            acc.roleName = nextRole;
            acc.permissions = nextPerms;
          }
        },
      },
      makeAudit(auth, req, '更新员工权限', target.username, `${nextName}(${nextRole})`)
    );
  });
});

app.post('/api/users/:id/toggle', requireAuth, requirePerm('users', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, { resourceKey: `user:${req.params.id}` }, (snap, auth) => {
    const target = snap.accounts.find((a) => a.id === req.params.id);
    if (!target || target.isSuperAdmin) return { status: 403, error: '无法停用超级管理员账号' };
    const nextStatus = target.status === 'active' ? 'disabled' : 'active';
    commitMasterMutationOp(auth.companyId, {
      sqlite: (db) => db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run(nextStatus, target.id),
      sharded: (master) => {
        const acc = master.accounts.find((a) => a.id === target.id);
        if (acc) acc.status = nextStatus;
      },
    });
  });
});

app.delete('/api/users/:id', requireAuth, requirePerm('users', 'write'), async (req, res) => {
  await runLockedTenantOp(req, res, { resourceKey: `user:${req.params.id}` }, (snap, auth) => {
    const target = snap.accounts.find((a) => a.id === req.params.id);
    if (!target || target.isSuperAdmin) return { status: 403, error: '无法删除超级管理员账号' };
    commitMasterMutationOp(
      auth.companyId,
      {
        sqlite: (db) => db.prepare('DELETE FROM accounts WHERE id = ?').run(target.id),
        sharded: (master) => {
          master.accounts = master.accounts.filter((a) => a.id !== target.id);
        },
      },
      makeAudit(auth, req, '删除员工账号', target.username, target.displayName)
    );
  });
});

// ==================== Multi-Company Management ====================

app.post('/api/system/switch-company', requireAuth, requireSystemAdmin, (req, res) => {
  const auth = req.auth!;
  const targetId = typeof (req.body as { companyId?: unknown })?.companyId === 'string'
    ? (req.body as { companyId: string }).companyId.trim()
    : '';
  const companies = loadCompanies();
  const target = companies.find((c) => c.id === targetId);
  const meta = target ? getTenantMeta(target.id) : null;
  if (!target || !meta) {
    res.status(404).json({ error: '目标公司账套不存在' });
    return;
  }

  removeSession(auth.jti);
  const { token, jti } = signSessionTokenWithJti(SYSTEM_ADMIN_ID, target.id, SESSION_SECRET);
  const now = Date.now();
  const ua = String(req.headers['user-agent'] || '');
  const ip = normalizeClientIp(req.ip || req.socket.remoteAddress, req.headers['x-forwarded-for'] as string | undefined);
  registerSession({
    jti,
    userId: SYSTEM_ADMIN_ID,
    username: auth.user.username,
    displayName: auth.user.displayName,
    roleName: auth.user.roleName,
    companyId: target.id,
    ip,
    macAddress: resolveClientMac(ip, req.headers['x-client-mac'] as string | undefined),
    userAgent: ua,
    deviceLabel: parseDeviceLabel(ua),
    loginAt: now,
    lastActiveAt: now,
  });

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    maxAge: 8 * 3600 * 1000,
    path: '/',
  });
  res.json(buildClientStatePayload({ companyId: target.id, company: target, user: auth.user, jti }));
});

app.post('/api/companies', requireAuth, requireSystemAdmin, async (req, res) => {
  const auth = req.auth!;
  const { name, region, edition, adminDisplayName, adminUsername, adminPassword, withDemoData } =
    req.body as {
      name?: string;
      region?: string;
      edition?: '旗舰版' | '专业版' | '标准版';
      adminDisplayName?: string;
      adminUsername?: string;
      adminPassword?: string;
      withDemoData?: boolean;
    };

  const trimmedName = name?.trim() || '';
  if (!trimmedName || !adminUsername?.trim() || !adminPassword || !adminDisplayName?.trim()) {
    res.status(400).json({ error: '请完整填写公司名称与初始超管信息' });
    return;
  }
  const pwdCheck = validatePasswordStrength(adminPassword);
  if (!pwdCheck.ok) {
    res.status(400).json({ error: `初始超管密码不符合安全策略：${pwdCheck.error}` });
    return;
  }

  await withRegistryLock(() => {
    const companies = loadCompanies();
    if (companies.some((c) => c.name === trimmedName)) {
      res.status(409).json({ error: `公司「${trimmedName}」已存在` });
      return;
    }
    const newId = `co-${Date.now()}`;
    const seq = String(companies.length + 1).padStart(2, '0');
    const newCompany: CompanyInfo = {
      id: newId,
      code: `ZT-2026-${seq}`,
      name: trimmedName,
      shortName: trimmedName.length > 8 ? trimmedName.slice(0, 8) : trimmedName,
      region: region?.trim() || '浙江·杭州',
      edition: edition || '旗舰版',
      accentColor: ACCENT_PALETTE[companies.length % ACCENT_PALETTE.length],
      createdAt: TODAY_STR,
    };
    createCompanyStorage(newId, trimmedName, adminUsername.trim(), adminPassword, adminDisplayName.trim(), Boolean(withDemoData));
    companies.push(newCompany);
    saveCompanies(companies);
    res.json({ createdCompany: newCompany, state: buildClientStatePayload(auth) });
  });
});

app.delete('/api/companies/:id', requireAuth, requireSystemAdmin, async (req, res) => {
  const auth = req.auth!;
  const targetId = req.params.id;
  await withRegistryLock(() => {
    const companies = loadCompanies();
    if (companies.length <= 1 || targetId === 'co-haoweilai' || targetId === auth.companyId) {
      res.status(400).json({ error: '无法删除当前所在公司或默认主账套' });
      return;
    }
    saveCompanies(companies.filter((c) => c.id !== targetId));
    deleteCompanyStorage(targetId);
    res.json(buildClientStatePayload(auth));
  });
});

app.post('/api/tenant/reset', requireAuth, requireCompanyAdmin, async (req, res) => {
  const auth = req.auth!;
  await withTenantLock(auth.companyId, () => {
    if (!resetCompanyBusinessData(auth.companyId)) {
      res.status(404).json({ error: '账套不存在' });
      return;
    }
    res.json(buildClientStatePayload(auth));
  });
});

// ==================== Static Frontend & HTTP/HTTPS Bootstrap ====================

const distDir = process.env.ERP_DIST_DIR
  ? path.resolve(process.env.ERP_DIST_DIR)
  : path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

function openBrowserUrl(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // ignore
  }
}

const tlsKeyPath = process.env.TLS_KEY_PATH || path.join(DATA_DIR, 'tls', 'key.pem');
const tlsCertPath = process.env.TLS_CERT_PATH || path.join(DATA_DIR, 'tls', 'cert.pem');
const useHttps =
  process.env.HTTPS !== 'false' &&
  (process.env.HTTPS === 'true' || (fs.existsSync(tlsKeyPath) && fs.existsSync(tlsCertPath)));

if (useHttps && fs.existsSync(tlsKeyPath) && fs.existsSync(tlsCertPath)) {
  https.createServer({ key: fs.readFileSync(tlsKeyPath), cert: fs.readFileSync(tlsCertPath) }, app).listen(PORT, HOST, () => {
    const url = `https://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}/`;
    console.log(`🔒 星辰食批云 ERP (引擎: ${getActiveStorageEngine()}) HTTPS 已启动: https://${HOST}:${PORT}/`);
    if (process.env.ERP_OPEN_BROWSER === '1') openBrowserUrl(url);
  });
} else {
  app.listen(PORT, HOST, () => {
    const url = `http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}/`;
    console.log(`✅ 星辰食批云 ERP (引擎: ${getActiveStorageEngine()}) 已启动: http://${HOST}:${PORT}/`);
    if (process.env.ERP_OPEN_BROWSER === '1') openBrowserUrl(url);
  });
}
