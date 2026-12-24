import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AutoReportTask,
  BankAccount,
  BrandSettings,
  BusinessAuditLog,
  CompanyInfo,
  CustomFieldDef,
  CustomFieldEntity,
  CustomFieldType,
  Customer,
  FinanceRecord,
  InventoryBatch,
  LockedAccountInfo,
  LoginAuditLog,
  NavKey,
  OnlineSession,
  PartnerTypeSettings,
  PermAction,
  Product,
  PurchaseOrder,
  SalesOrder,
  SavedBIReport,
  StockMovement,
  Supplier,
  ThemeId,
  ThemeMeta,
  UISettings,
  UserAccount,
  Warehouse,
} from '../types/erp';
import {
  applyThemeToDocument,
  BUILTIN_THEME_LIBRARY,
  DEFAULT_THEME_ID,
  readStoredUserTheme,
  writeStoredUserTheme,
} from '../themes/themeRegistry';

export interface CreateCompanyInput {
  name: string;
  region: string;
  edition: '旗舰版' | '专业版' | '标准版';
  adminDisplayName: string;
  adminUsername: string;
  adminPassword: string;
  withDemoData: boolean;
}

export interface CreateUserInput {
  username: string;
  password: string;
  displayName: string;
  roleName: string;
  permissions: UserAccount['permissions'];
}

export interface UpdateUserInput {
  displayName?: string;
  roleName?: string;
  password?: string;
  permissions?: UserAccount['permissions'];
}

interface TenantPayload {
  dataVersion: number;
  appVersion?: string;
  idleTimeoutMinutes: number;
  uiSettings?: UISettings;
  partnerTypes?: PartnerTypeSettings;
  themes?: ThemeMeta[];
  currentJti: string;
  onlineSessions: OnlineSession[];
  loginAuditLogs: LoginAuditLog[];
  businessAuditLogs: BusinessAuditLog[];
  lockedAccounts: LockedAccountInfo[];
  activeCompany: CompanyInfo;
  companies: CompanyInfo[];
  currentUser: UserAccount;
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
  accounts: UserAccount[];
}

interface ERPContextValue {
  loading: boolean;
  dataVersion: number;
  appVersion: string;
  idleTimeoutMinutes: number;
  uiSettings: UISettings;
  partnerTypes: PartnerTypeSettings;
  addPartnerType: (kind: 'customer' | 'supplier', name: string) => Promise<{ ok: boolean; error?: string }>;
  deletePartnerType: (kind: 'customer' | 'supplier', name: string) => Promise<{ ok: boolean; error?: string }>;
  themes: ThemeMeta[];
  activeThemeId: ThemeId;
  userThemeOverride: ThemeId | null;
  setUserThemeOverride: (themeId: ThemeId | null) => void;
  updateCompanyThemeSettings: (settings: UISettings) => Promise<{ ok: boolean; error?: string }>;
  updateCompanyBrandSettings: (brand: BrandSettings) => Promise<{ ok: boolean; error?: string }>;
  refreshThemes: () => Promise<void>;
  installHotTheme: (payload: {
    id: string;
    name: string;
    englishName?: string;
    tag?: string;
    description?: string;
    isDark?: boolean;
    version?: string;
    traits?: string[];
    preview?: Partial<ThemeMeta['preview']>;
    css: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  uninstallHotTheme: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onlineSessions: OnlineSession[];
  loginAuditLogs: LoginAuditLog[];
  businessAuditLogs: BusinessAuditLog[];
  lockedAccounts: LockedAccountInfo[];
  logoutReason: string | null;
  clearLogoutReason: () => void;
  refreshSessions: () => Promise<void>;
  kickSessionByJti: (jti: string) => Promise<{ ok: boolean; error?: string }>;
  kickOtherSessions: (userId?: string) => Promise<{ ok: boolean; kickedCount?: number; error?: string }>;
  updateIdleTimeout: (minutes: number) => Promise<{ ok: boolean; error?: string }>;
  unlockAccount: (username: string) => Promise<{ ok: boolean; error?: string }>;
  conflictBanner: string | null;
  clearConflictBanner: () => void;
  acquireLock: (resourceKey: string) => Promise<{ ok: boolean; error?: string }>;
  releaseLock: (resourceKey: string) => Promise<void>;
  publicCompanies: CompanyInfo[];
  companies: CompanyInfo[];
  activeCompany: CompanyInfo | null;
  currentUser: UserAccount | null;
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
  accounts: UserAccount[];
  can: (module: NavKey, action: PermAction) => boolean;
  addCustomField: (input: {
    entity: CustomFieldEntity;
    label: string;
    fieldType: CustomFieldType;
    required: boolean;
    options?: string[];
    placeholder?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  toggleCustomField: (id: string) => Promise<void>;
  deleteCustomField: (id: string) => Promise<void>;
  login: (
    companyId: string,
    username: string,
    password: string,
    captchaId?: string,
    captchaAnswer?: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    captchaRequired?: boolean;
    locked?: boolean;
    lockRemainingSec?: number;
  }>;
  switchCompanyAsSystemAdmin: (companyId: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  changePassword: (
    oldPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createCompany: (input: CreateCompanyInput) => Promise<{ ok: boolean; error?: string }>;
  deleteCompany: (companyId: string) => Promise<{ ok: boolean; error?: string }>;
  addAccount: (input: CreateUserInput) => Promise<{ ok: boolean; error?: string }>;
  updateAccount: (id: string, patch: UpdateUserInput) => Promise<{ ok: boolean; error?: string }>;
  deleteAccount: (id: string) => Promise<void>;
  toggleAccountStatus: (id: string) => Promise<void>;
  addSalesOrder: (order: Omit<SalesOrder, 'id' | 'docNo'>) => Promise<void>;
  addPurchaseOrder: (order: Omit<PurchaseOrder, 'id' | 'docNo'>) => Promise<void>;
  addFinanceRecord: (record: Omit<FinanceRecord, 'id' | 'docNo'>) => Promise<void>;
  addProduct: (product: Omit<Product, 'id'>) => Promise<void>;
  updateProduct: (id: string, patch: Partial<Product>) => Promise<{ ok: boolean; error?: string }>;
  addCustomer: (customer: Omit<Customer, 'id'>) => Promise<void>;
  updateCustomer: (id: string, patch: Partial<Customer>) => Promise<{ ok: boolean; error?: string }>;
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Promise<void>;
  updateSupplier: (id: string, patch: Partial<Supplier>) => Promise<{ ok: boolean; error?: string }>;
  unpackBatch: (batchId: string, packsToUnpack: number) => Promise<void>;
  transferBatch: (
    batchId: string,
    targetWarehouseId: string,
    packsToTransfer: number
  ) => Promise<void>;
  adjustBatchStock: (
    batchId: string,
    newQtyPacks: number,
    newQtyLoose: number,
    reason: string
  ) => Promise<void>;
  addWarehouse: (input: {
    code?: string;
    name: string;
    type: Warehouse['type'];
    manager: string;
    address: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateWarehouse: (
    id: string,
    patch: { name: string; type: Warehouse['type']; manager: string; address: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  batchTransferWarehouse: (
    sourceId: string,
    targetWarehouseId: string,
    batchIds?: string[],
    reason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleWarehouseStatus: (
    id: string,
    status: 'active' | 'inactive',
    targetWarehouseId?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveBIReport: (report: Omit<SavedBIReport, 'id' | 'createdAt'>) => Promise<void>;
  deleteBIReport: (id: string) => Promise<void>;
  togglePinBIReport: (id: string) => Promise<void>;
  toggleAutoReportTask: (id: string) => Promise<void>;
  triggerAutoReportNow: (id: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const ERPContext = createContext<ERPContextValue | null>(null);

async function apiRequest<T>(
  url: string,
  options?: RequestInit
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number; body?: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XingchenERP',
        ...(options?.headers || {}),
      },
      ...options,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: json.error || `请求失败 (${res.status})`,
        status: res.status,
        body: json,
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: '无法连接后端 API 服务，请确认后端已启动', status: 0 };
  }
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [publicCompanies, setPublicCompanies] = useState<CompanyInfo[]>([]);
  const [sessionData, setSessionData] = useState<TenantPayload | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [logoutReason, setLogoutReason] = useState<string | null>(null);
  const [liveThemes, setLiveThemes] = useState<ThemeMeta[]>(BUILTIN_THEME_LIBRARY);
  const [userThemeOverride, setUserThemeOverrideState] = useState<ThemeId | null>(() =>
    readStoredUserTheme(null)
  );
  const lastInteractionRef = React.useRef<number>(Date.now());
  const lastPingRef = React.useRef<number>(Date.now());

  const themes: ThemeMeta[] =
    sessionData?.themes && sessionData.themes.length > 0 ? sessionData.themes : liveThemes;

  const refreshThemes = async () => {
    const res = await apiRequest<{ themes: ThemeMeta[] }>('/api/themes');
    if (res.ok && Array.isArray(res.data.themes)) {
      setLiveThemes(res.data.themes);
      setSessionData((prev) => (prev ? { ...prev, themes: res.data.themes } : prev));
    }
  };

  const activeCompanyId = sessionData?.activeCompany?.id || null;
  const uiSettings: UISettings = sessionData?.uiSettings || {
    defaultThemeId: DEFAULT_THEME_ID,
    allowUserThemeOverride: true,
  };

  useEffect(() => {
    setUserThemeOverrideState(readStoredUserTheme(activeCompanyId));
  }, [activeCompanyId]);

  const rawSelectedThemeId: ThemeId =
    uiSettings.allowUserThemeOverride && userThemeOverride
      ? userThemeOverride
      : uiSettings.defaultThemeId;
  const activeThemeMeta =
    themes.find((t) => t.id === rawSelectedThemeId) ||
    themes.find((t) => t.id === uiSettings.defaultThemeId) ||
    themes[0] ||
    BUILTIN_THEME_LIBRARY[0];
  const activeThemeId: ThemeId = activeThemeMeta.id;

  useEffect(() => {
    applyThemeToDocument(activeThemeId, activeThemeMeta);
  }, [activeThemeId, activeThemeMeta?.source, activeThemeMeta?.updatedAt]);

  const setUserThemeOverride = (themeId: ThemeId | null) => {
    if (!uiSettings.allowUserThemeOverride) return;
    writeStoredUserTheme(activeCompanyId, themeId);
    setUserThemeOverrideState(themeId);
  };

  const updateCompanyThemeSettings = async (settings: UISettings) => {
    return applyMutation('/api/settings/theme', 'PUT', settings);
  };

  const updateCompanyBrandSettings = async (brand: BrandSettings) => {
    return applyMutation('/api/settings/brand', 'PUT', brand);
  };

  const installHotTheme: ERPContextValue['installHotTheme'] = async (payload) => {
    return applyMutation('/api/themes/install', 'POST', payload);
  };

  const uninstallHotTheme = async (id: string) => {
    const res = await applyMutation(`/api/themes/${encodeURIComponent(id)}`, 'DELETE');
    if (res.ok && userThemeOverride === id) {
      writeStoredUserTheme(activeCompanyId, null);
      setUserThemeOverrideState(null);
    }
    return res;
  };

  const loadPublicCompanies = async () => {
    const res = await apiRequest<{ companies: CompanyInfo[] }>('/api/auth/companies');
    if (res.ok) {
      setPublicCompanies(res.data.companies);
    }
  };

  useEffect(() => {
    // Clean up any legacy insecure localStorage keys from earlier pure-frontend version
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('xingchen_snack_erp_')) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // ignore
    }

    (async () => {
      await Promise.all([loadPublicCompanies(), refreshThemes()]);
      const me = await apiRequest<TenantPayload>('/api/me');
      if (me.ok) {
        setSessionData(me.data);
      } else {
        setSessionData(null);
      }
      setLoading(false);
    })();
  }, []);

  const handleForcedLogout = (reason?: string) => {
    setSessionData(null);
    setConflictBanner(null);
    if (reason) setLogoutReason(reason);
  };

  // Track real user activity + poll passive /api/sessions for kick & idle timeout
  useEffect(() => {
    if (!sessionData) return;

    const onActivity = () => {
      lastInteractionRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    const timer = window.setInterval(async () => {
      const now = Date.now();
      const timeoutMin = sessionData.idleTimeoutMinutes || 10;
      const idleMs = now - lastInteractionRef.current;

      // Active ping if user interacted recently (throttled to every 25s)
      if (idleMs < 25000 && now - lastPingRef.current >= 25000) {
        lastPingRef.current = now;
        const pingRes = await apiRequest('/api/sessions/ping', { method: 'POST' });
        if (!pingRes.ok && pingRes.status === 401) {
          handleForcedLogout(pingRes.error);
          return;
        }
      }

      // Passive poll (does not reset server lastActiveAt) to detect kick or server idle timeout
      const sessRes = await apiRequest<{
        idleTimeoutMinutes: number;
        currentJti: string;
        sessions: OnlineSession[];
        loginAuditLogs: LoginAuditLog[];
        businessAuditLogs: BusinessAuditLog[];
        lockedAccounts: LockedAccountInfo[];
      }>('/api/sessions?passive=1');

      if (!sessRes.ok && sessRes.status === 401) {
        handleForcedLogout(sessRes.error);
        return;
      }
      if (sessRes.ok) {
        setSessionData((prev) =>
          prev
            ? {
                ...prev,
                idleTimeoutMinutes: sessRes.data.idleTimeoutMinutes,
                onlineSessions: sessRes.data.sessions,
                loginAuditLogs: sessRes.data.loginAuditLogs || prev.loginAuditLogs,
                businessAuditLogs: sessRes.data.businessAuditLogs || prev.businessAuditLogs,
                lockedAccounts: sessRes.data.lockedAccounts || prev.lockedAccounts,
              }
            : prev
        );
      }

      // Local safety check for idle timeout
      if (idleMs >= timeoutMin * 60 * 1000) {
        await apiRequest('/api/auth/logout', { method: 'POST' });
        handleForcedLogout(`您已超过 ${timeoutMin} 分钟未操作，系统已自动强制下线`);
      }
    }, 10000);

    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [Boolean(sessionData), sessionData?.idleTimeoutMinutes]);

  const applyMutation = async (url: string, method: string, body?: unknown) => {
    lastInteractionRef.current = Date.now();
    const idemKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const headers: Record<string, string> = {
      'Idempotency-Key': idemKey,
    };
    if (sessionData?.dataVersion !== undefined) {
      headers['If-Match-Version'] = String(sessionData.dataVersion);
    }
    const res = await apiRequest<TenantPayload>(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      setConflictBanner(null);
      setSessionData(res.data);
      return { ok: true as const };
    }
    if (res.status === 401) {
      handleForcedLogout(res.error);
    } else if (res.status === 409) {
      if (res.body?.latestState) {
        setSessionData(res.body.latestState as TenantPayload);
      }
      setConflictBanner(res.error);
    } else if (res.status === 423) {
      setConflictBanner(res.error);
    }
    return { ok: false as const, error: res.error };
  };

  const refreshSessions = async () => {
    const res = await apiRequest<{
      idleTimeoutMinutes: number;
      currentJti: string;
      sessions: OnlineSession[];
      loginAuditLogs: LoginAuditLog[];
      businessAuditLogs: BusinessAuditLog[];
      lockedAccounts: LockedAccountInfo[];
    }>('/api/sessions?passive=1');
    if (res.ok) {
      setSessionData((prev) =>
        prev
          ? {
              ...prev,
              idleTimeoutMinutes: res.data.idleTimeoutMinutes,
              onlineSessions: res.data.sessions,
              loginAuditLogs: res.data.loginAuditLogs || prev.loginAuditLogs,
              businessAuditLogs: res.data.businessAuditLogs || prev.businessAuditLogs,
              lockedAccounts: res.data.lockedAccounts || prev.lockedAccounts,
            }
          : prev
      );
    } else if (res.status === 401) {
      handleForcedLogout(res.error);
    }
  };

  const unlockAccount = async (username: string) => {
    const res = await apiRequest<{ ok: true; lockedAccounts: LockedAccountInfo[] }>(
      '/api/security/unlock',
      {
        method: 'POST',
        body: JSON.stringify({ username }),
      }
    );
    if (res.ok) {
      setSessionData((prev) =>
        prev ? { ...prev, lockedAccounts: res.data.lockedAccounts } : prev
      );
      return { ok: true };
    }
    return { ok: false, error: res.error };
  };

  const kickSessionByJti = async (jti: string) => {
    const res = await apiRequest<{ ok: true; sessions: OnlineSession[] }>(
      `/api/sessions/${encodeURIComponent(jti)}/kick`,
      { method: 'POST' }
    );
    if (res.ok) {
      setSessionData((prev) => (prev ? { ...prev, onlineSessions: res.data.sessions } : prev));
      return { ok: true };
    }
    if (res.status === 401) handleForcedLogout(res.error);
    return { ok: false, error: res.error };
  };

  const kickOtherSessions = async (userId?: string) => {
    const res = await apiRequest<{
      ok: true;
      kickedCount: number;
      sessions: OnlineSession[];
    }>('/api/sessions/kick-others', {
      method: 'POST',
      body: JSON.stringify(userId ? { userId } : {}),
    });
    if (res.ok) {
      setSessionData((prev) => (prev ? { ...prev, onlineSessions: res.data.sessions } : prev));
      return { ok: true, kickedCount: res.data.kickedCount };
    }
    if (res.status === 401) handleForcedLogout(res.error);
    return { ok: false, error: res.error };
  };

  const updateIdleTimeout = async (minutes: number) => {
    return applyMutation('/api/security/settings', 'PUT', { idleTimeoutMinutes: minutes });
  };

  const acquireLock = async (resourceKey: string) => {
    const res = await apiRequest<{ ok: true }>('/api/locks/acquire', {
      method: 'POST',
      body: JSON.stringify({ resourceKey }),
    });
    if (!res.ok) {
      setConflictBanner(res.error);
      return { ok: false, error: res.error };
    }
    setConflictBanner(null);
    return { ok: true };
  };

  const releaseLock = async (resourceKey: string) => {
    await apiRequest('/api/locks/release', {
      method: 'POST',
      body: JSON.stringify({ resourceKey }),
    });
  };

  const login = async (
    companyId: string,
    username: string,
    password: string,
    captchaId?: string,
    captchaAnswer?: string
  ) => {
    const res = await apiRequest<TenantPayload>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ companyId, username, password, captchaId, captchaAnswer }),
    });
    if (res.ok) {
      lastInteractionRef.current = Date.now();
      lastPingRef.current = Date.now();
      setLogoutReason(null);
      setSessionData(res.data);
      return { ok: true };
    }
    return {
      ok: false,
      error: res.error,
      captchaRequired: Boolean(res.body?.captchaRequired),
      locked: Boolean(res.body?.locked),
      lockRemainingSec: typeof res.body?.lockRemainingSec === 'number' ? res.body.lockRemainingSec : 0,
    };
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setLogoutReason(null);
    setSessionData(null);
    await loadPublicCompanies();
  };

  const createCompany = async (input: CreateCompanyInput) => {
    const res = await apiRequest<{ createdCompany: CompanyInfo; state: TenantPayload }>(
      '/api/companies',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    if (res.ok) {
      setSessionData(res.data.state);
      await loadPublicCompanies();
      return { ok: true };
    }
    return { ok: false, error: res.error };
  };

  const deleteCompany = async (companyId: string) => {
    const res = await applyMutation(`/api/companies/${encodeURIComponent(companyId)}`, 'DELETE');
    if (res.ok) {
      await loadPublicCompanies();
    }
    return res;
  };

  const can = (module: NavKey, action: PermAction): boolean => {
    const user = sessionData?.currentUser;
    if (!user || user.status !== 'active') return false;
    if (user.isSuperAdmin) return true;
    return Boolean(user.permissions[module]?.[action]);
  };

  return (
    <ERPContext.Provider
      value={{
        loading,
        dataVersion: sessionData?.dataVersion ?? 1,
        appVersion: sessionData?.appVersion || '2.2.0',
        idleTimeoutMinutes: sessionData?.idleTimeoutMinutes ?? 10,
        uiSettings,
        partnerTypes: sessionData?.partnerTypes || {
          customerTypes: ['KA大客户', '零食连锁', '便利商超', '社区团购'],
          supplierTypes: ['综合零食', '辣条豆干厂', '坚果炒货厂', '膨化饮品厂'],
        },
        addPartnerType: (kind, name) => applyMutation('/api/partner-types', 'POST', { kind, name }),
        deletePartnerType: (kind, name) => applyMutation('/api/partner-types', 'DELETE', { kind, name }),
        themes,
        activeThemeId,
        userThemeOverride,
        setUserThemeOverride,
        updateCompanyThemeSettings,
        updateCompanyBrandSettings,
        refreshThemes,
        installHotTheme,
        uninstallHotTheme,
        onlineSessions: sessionData?.onlineSessions ?? [],
        loginAuditLogs: sessionData?.loginAuditLogs ?? [],
        businessAuditLogs: sessionData?.businessAuditLogs ?? [],
        lockedAccounts: sessionData?.lockedAccounts ?? [],
        logoutReason,
        clearLogoutReason: () => setLogoutReason(null),
        refreshSessions,
        kickSessionByJti,
        kickOtherSessions,
        updateIdleTimeout,
        unlockAccount,
        conflictBanner,
        clearConflictBanner: () => setConflictBanner(null),
        acquireLock,
        releaseLock,
        publicCompanies,
        companies: sessionData?.companies || [],
        activeCompany: sessionData?.activeCompany || null,
        currentUser: sessionData?.currentUser || null,
        warehouses: sessionData?.warehouses || [],
        products: sessionData?.products || [],
        batches: sessionData?.batches || [],
        customers: sessionData?.customers || [],
        suppliers: sessionData?.suppliers || [],
        salesOrders: sessionData?.salesOrders || [],
        purchaseOrders: sessionData?.purchaseOrders || [],
        financeRecords: sessionData?.financeRecords || [],
        movements: sessionData?.movements || [],
        savedBIReports: sessionData?.savedBIReports || [],
        autoReportTasks: sessionData?.autoReportTasks || [],
        customFieldDefs: sessionData?.customFieldDefs || [],
        accounts: sessionData?.accounts || [],
        can,
        addCustomField: (input) => applyMutation('/api/custom-fields', 'POST', input),
        toggleCustomField: async (id) => {
          await applyMutation(`/api/custom-fields/${encodeURIComponent(id)}/toggle`, 'POST');
        },
        deleteCustomField: async (id) => {
          await applyMutation(`/api/custom-fields/${encodeURIComponent(id)}`, 'DELETE');
        },
        login,
        switchCompanyAsSystemAdmin: (companyId: string) =>
          applyMutation('/api/system/switch-company', 'POST', { companyId }),
        logout,
        changePassword: (oldPassword, newPassword) =>
          applyMutation('/api/auth/change-password', 'POST', { oldPassword, newPassword }),
        createCompany,
        deleteCompany,
        addAccount: (input) => applyMutation('/api/users', 'POST', input),
        updateAccount: (id, patch) =>
          applyMutation(`/api/users/${encodeURIComponent(id)}`, 'PUT', patch),
        deleteAccount: async (id) => {
          await applyMutation(`/api/users/${encodeURIComponent(id)}`, 'DELETE');
        },
        toggleAccountStatus: async (id) => {
          await applyMutation(`/api/users/${encodeURIComponent(id)}/toggle`, 'POST');
        },
        addSalesOrder: async (order) => {
          await applyMutation('/api/sales', 'POST', order);
        },
        addPurchaseOrder: async (order) => {
          await applyMutation('/api/purchases', 'POST', order);
        },
        addFinanceRecord: async (record) => {
          await applyMutation('/api/finance', 'POST', record);
        },
        addProduct: async (product) => {
          await applyMutation('/api/products', 'POST', product);
        },
        updateProduct: (id, patch) =>
          applyMutation(`/api/products/${encodeURIComponent(id)}`, 'PUT', patch),
        addCustomer: async (customer) => {
          await applyMutation('/api/customers', 'POST', customer);
        },
        updateCustomer: (id, patch) =>
          applyMutation(`/api/customers/${encodeURIComponent(id)}`, 'PUT', patch),
        addSupplier: async (supplier) => {
          await applyMutation('/api/suppliers', 'POST', supplier);
        },
        updateSupplier: (id, patch) =>
          applyMutation(`/api/suppliers/${encodeURIComponent(id)}`, 'PUT', patch),
        unpackBatch: async (batchId, packsToUnpack) => {
          await applyMutation('/api/inventory/unpack', 'POST', { batchId, packsToUnpack });
        },
        transferBatch: async (batchId, targetWarehouseId, packsToTransfer) => {
          await applyMutation('/api/inventory/transfer', 'POST', {
            batchId,
            targetWarehouseId,
            packsToTransfer,
          });
        },
        adjustBatchStock: async (batchId, newQtyPacks, newQtyLoose, reason) => {
          await applyMutation('/api/inventory/adjust', 'POST', {
            batchId,
            newQtyPacks,
            newQtyLoose,
            reason,
          });
        },
        addWarehouse: (input) => applyMutation('/api/warehouses', 'POST', input),
        updateWarehouse: (id, patch) =>
          applyMutation(`/api/warehouses/${encodeURIComponent(id)}`, 'PUT', patch),
        batchTransferWarehouse: (sourceId, targetWarehouseId, batchIds, reason) =>
          applyMutation(`/api/warehouses/${encodeURIComponent(sourceId)}/batch-transfer`, 'POST', {
            targetWarehouseId,
            batchIds,
            reason,
          }),
        toggleWarehouseStatus: (id, status, targetWarehouseId) =>
          applyMutation(`/api/warehouses/${encodeURIComponent(id)}/status`, 'POST', {
            status,
            targetWarehouseId,
          }),
        saveBIReport: async (report) => {
          await applyMutation('/api/bi-reports', 'POST', report);
        },
        deleteBIReport: async (id) => {
          await applyMutation(`/api/bi-reports/${encodeURIComponent(id)}`, 'DELETE');
        },
        togglePinBIReport: async (id) => {
          await applyMutation(`/api/bi-reports/${encodeURIComponent(id)}/pin`, 'POST');
        },
        toggleAutoReportTask: async (id) => {
          await applyMutation(`/api/auto-reports/${encodeURIComponent(id)}/toggle`, 'POST');
        },
        triggerAutoReportNow: async (id) => {
          await applyMutation(`/api/auto-reports/${encodeURIComponent(id)}/trigger`, 'POST');
        },
        resetDemoData: async () => {
          await applyMutation('/api/tenant/reset', 'POST');
        },
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export function useERP(): ERPContextValue {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}

export const BANK_ACCOUNTS: BankAccount[] = [
  '基本户(招行)',
  '微信商户号',
  '支付宝企业',
  '现金账户',
];
