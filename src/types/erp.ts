export type SnackCategory =
  | '辣条豆干'
  | '坚果炒货'
  | '膨化薯片'
  | '饼干糕点'
  | '饮料冲调'
  | '糖果果冻'
  | '肉脯卤味';

export type CustomerTier = string;

export interface PartnerTypeSettings {
  customerTypes: string[];
  supplierTypes: string[];
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  brand: string;
  category: SnackCategory;
  spec: string;
  baseUnit: string;
  packUnit: string;
  packRatio: number; // e.g., 20 bags per box
  shelfLifeDays: number;
  alertDays: number;
  purchasePrice: number; // per pack (箱)
  wholesalePriceA: number; // KA大客户
  wholesalePriceB: number; // 零食连锁/便利商超
  wholesalePriceC: number; // 社区团购/散批
  retailPrice: number;
  minStock: number; // packs
  maxStock: number; // packs
  status: 'active' | 'inactive';
  customFields?: Record<string, string | number>;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  type: 'normal' | 'promo' | 'cold';
  manager: string;
  address: string;
  status?: 'active' | 'inactive';
}

export interface InventoryBatch {
  id: string;
  productId: string;
  warehouseId: string;
  batchNo: string;
  prodDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  qtyPacks: number;
  qtyLoose: number;
  unitCost: number; // per pack
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  tier: CustomerTier;
  contact: string;
  phone: string;
  region: string;
  creditLimit: number;
  receivable: number;
  salesperson: string;
  customFields?: Record<string, string | number>;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  contact: string;
  phone: string;
  payable: number;
  settlementTerms: string;
}

export interface SalesOrderItem {
  productId: string;
  batchNo: string;
  unitMode: 'pack' | 'base'; // 箱 or 散包
  qty: number;
  unitPrice: number;
  costPrice: number;
  amount: number;
  profit: number;
}

export interface SalesOrder {
  id: string;
  docNo: string;
  type: 'sale' | 'return';
  date: string;
  customerId: string;
  warehouseId: string;
  salesperson: string;
  status: 'draft' | 'audited';
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  items: SalesOrderItem[];
  totalAmount: number;
  discountAmount: number;
  netAmount: number;
  paidAmount: number;
  totalCost: number;
  grossProfit: number;
  remark: string;
  customFields?: Record<string, string | number>;
}

export interface PurchaseOrderItem {
  productId: string;
  batchNo: string;
  prodDate: string;
  qtyPacks: number;
  unitPrice: number;
  amount: number;
}

export interface PurchaseOrder {
  id: string;
  docNo: string;
  type: 'purchase' | 'return';
  date: string;
  supplierId: string;
  warehouseId: string;
  buyer: string;
  status: 'draft' | 'audited';
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  items: PurchaseOrderItem[];
  totalAmount: number;
  paidAmount: number;
  remark: string;
  customFields?: Record<string, string | number>;
}

export type BankAccount = '基本户(招行)' | '微信商户号' | '支付宝企业' | '现金账户';

export interface FinanceRecord {
  id: string;
  docNo: string;
  date: string;
  type: 'receipt' | 'payment' | 'expense';
  partnerType: 'customer' | 'supplier' | 'other';
  partnerId?: string;
  partnerName: string;
  account: BankAccount;
  amount: number;
  relatedDocNo?: string;
  remark: string;
}

export interface StockMovement {
  id: string;
  date: string;
  docNo: string;
  type: '采购入库' | '销售出库' | '销售退货' | '采购退货' | '仓库调拨' | '盘点调整' | '整箱拆零';
  productId: string;
  warehouseId: string;
  batchNo: string;
  qtyChangePacks: number;
  qtyChangeLoose: number;
  operator: string;
  remark: string;
}

export type BIDatasetKey = 'sales' | 'purchases' | 'inventory' | 'finance';

export type BIChartType =
  | 'bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'donut'
  | 'stacked_bar'
  | 'horizontal_bar'
  | 'scatter'
  | 'funnel'
  | 'table';

export type BIAggregation = 'sum' | 'avg' | 'count' | 'max' | 'min';

export interface SavedBIReport {
  id: string;
  name: string;
  description: string;
  dataset: BIDatasetKey;
  chartType: BIChartType;
  xField: string;
  yFields: string[];
  groupField: string | null;
  aggregation: BIAggregation;
  filterField: string | null;
  filterValue: string;
  createdAt: string;
  pinnedToDashboard: boolean;
}

export interface AutoReportTask {
  id: string;
  name: string;
  template: 'daily_ops' | 'weekly_profit' | 'monthly_psi' | 'expiry_alert' | 'customer_ar';
  frequency: '每日 18:00' | '每周一 09:00' | '每月1日 08:30';
  lastGenerated: string;
  recipients: string;
  enabled: boolean;
}

export type NavKey =
  | 'dashboard'
  | 'sales'
  | 'purchase'
  | 'inventory'
  | 'finance'
  | 'products'
  | 'partners'
  | 'reports'
  | 'bi'
  | 'users'
  | 'custom_fields';

export type CustomFieldEntity = 'sales' | 'purchase' | 'product' | 'customer';
export type CustomFieldType = 'text' | 'number' | 'date' | 'select';

export interface CustomFieldDef {
  id: string;
  entity: CustomFieldEntity;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  enabled: boolean;
  createdAt: string;
}

export type PermAction = 'view' | 'write' | 'export';

export interface ModulePermission {
  view: boolean;
  write: boolean;
  export: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  roleName: string;
  /** True ONLY for the single global Platform Super Admin (manages entire system & all companies) */
  isSystemAdmin?: boolean;
  /** True for each company's built-in Company Admin (manages only their own company) */
  isCompanyAdmin?: boolean;
  /** Backward-compatible flag: true for both System Super Admin and Company Admin */
  isSuperAdmin: boolean;
  mustChangePassword?: boolean;
  status: 'active' | 'disabled';
  createdAt: string;
  permissions: Record<NavKey, ModulePermission>;
}

export interface BrandSettings {
  brandName: string;
  brandSubtitle: string;
  logoText: string;
  logoImageUrl: string;
  followCompanyName: boolean;
}

export interface CompanyInfo {
  id: string;
  code: string;
  name: string;
  shortName: string;
  region: string;
  edition: '旗舰版' | '专业版' | '标准版';
  accentColor: string;
  createdAt: string;
  brand?: BrandSettings;
}

export interface OnlineSession {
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
  idleSeconds: number;
  remainingSeconds: number;
  multiLocation: boolean;
  isCurrent: boolean;
}

export interface LoginAuditLog {
  id: string;
  time: string;
  username: string;
  ip: string;
  macAddress: string;
  deviceLabel: string;
  result: 'success' | 'failed' | 'captcha_failed' | 'locked';
  reason: string;
}

export interface LockedAccountInfo {
  username: string;
  lockRemainingSec: number;
  failCount: number;
}

export interface BusinessAuditLog {
  id: string;
  time: string;
  operator: string;
  action: string;
  target: string;
  detail: string;
  ip: string;
}

export type ThemeId = string;

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  englishName: string;
  tag: string;
  description: string;
  isDark: boolean;
  traits: string[];
  source: 'builtin' | 'hot-deployed';
  version?: string;
  updatedAt?: string;
  preview: {
    sidebar: string;
    canvas: string;
    card: string;
    accent: string;
    text: string;
    border: string;
  };
}

export interface UISettings {
  defaultThemeId: ThemeId;
  allowUserThemeOverride: boolean;
  brand?: BrandSettings;
}
