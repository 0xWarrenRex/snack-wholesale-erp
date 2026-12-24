import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Truck,
  Layers,
  Wallet,
  Package,
  Users,
  FileBarChart2,
  PieChart,
  Sparkles,
  RotateCcw,
  Menu,
  X,
  Bell,
  ShieldCheck,
  LogOut,
  ChevronDown,
  Eye,
  Building2,
  ArrowRightLeft,
  KeyRound,
  SlidersHorizontal,
  Briefcase,
  Radio,
  Palette,
  PackageCheck,
} from 'lucide-react';
import { ERPProvider, useERP } from './store/ERPContext';
import { NavKey } from './types/erp';
import { DashboardPage } from './pages/DashboardPage';
import { SalesPage } from './pages/SalesPage';
import { PurchasePage } from './pages/PurchasePage';
import { InventoryPage } from './pages/InventoryPage';
import { FinancePage } from './pages/FinancePage';
import { ProductsPage } from './pages/ProductsPage';
import { PartnersPage } from './pages/PartnersPage';
import { ReportsPage } from './pages/ReportsPage';
import { BIStudioPage } from './pages/BIStudioPage';
import { UsersPage } from './pages/UsersPage';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { LoginScreen } from './components/LoginScreen';
import { CompanyModal } from './components/CompanyModal';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { AnimatedDrawer, AnimatedModal, AnimatedPopover } from './components/MotionPrimitives';
import { resolveBrandDisplay } from './themes/themeRegistry';
import { daysBetween, TODAY_STR } from './utils/format';

interface NavItem {
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

type ConsoleSection = 'accounts' | 'online' | 'themes' | 'patches';

const BUSINESS_NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: '经营工作台',
    items: [{ key: 'dashboard', label: '智能经营看板', icon: LayoutDashboard }],
  },
  {
    title: '进销存业务',
    items: [
      { key: 'sales', label: '批发销售管理', icon: ShoppingCart },
      { key: 'purchase', label: '采购入库管理', icon: Truck },
      { key: 'inventory', label: '库存与效期中心', icon: Layers },
      { key: 'finance', label: '资金与应收应付', icon: Wallet },
    ],
  },
  {
    title: '基础资料',
    items: [
      { key: 'products', label: '零食商品价目表', icon: Package },
      { key: 'partners', label: '客户与供应商', icon: Users },
    ],
  },
  {
    title: '智能报表与 BI',
    items: [
      { key: 'reports', label: '自动报表中心', icon: FileBarChart2, badge: 'AUTO' },
      { key: 'bi', label: 'BI 拖拽分析', icon: PieChart, badge: 'BI' },
    ],
  },
];

const CONSOLE_NAV_GROUPS: {
  title: string;
  items: { key: ConsoleSection; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }[];
}[] = [
  {
    title: '权限与安全中心',
    items: [
      { key: 'accounts', label: '账号与模块权限', icon: ShieldCheck, badge: 'RBAC' },
      { key: 'online', label: '在线监测与审计', icon: Radio },
    ],
  },
  {
    title: '界面与主题引擎',
    items: [
      { key: 'themes', label: '主题库与热部署', icon: Palette, badge: 'HOT' },
      { key: 'patches', label: '系统更新与补丁', icon: PackageCheck, badge: 'OTA' },
    ],
  },
];

const ALL_BUSINESS_NAV_ITEMS = BUSINESS_NAV_GROUPS.flatMap((g) => g.items);
const ALL_CONSOLE_ITEMS = CONSOLE_NAV_GROUPS.flatMap((g) => g.items);

const AppShell: React.FC = () => {
  const {
    loading,
    appVersion,
    conflictBanner,
    clearConflictBanner,
    onlineSessions,
    idleTimeoutMinutes,
    uiSettings,
    batches,
    products,
    companies,
    activeCompany,
    currentUser,
    can,
    logout,
    changePassword,
    resetDemoData,
  } = useERP();
  const [workspaceMode, setWorkspaceMode] = useState<'business' | 'console'>('business');
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [consoleSection, setConsoleSection] = useState<ConsoleSection>('accounts');
  const [aiOpen, setAiOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdError, setPwdError] = useState('');

  // Ensure activeNav is always permitted for the current user
  useEffect(() => {
    if (!currentUser) return;
    if (!can(activeNav, 'view')) {
      const firstAllowed = ALL_BUSINESS_NAV_ITEMS.find((item) => can(item.key, 'view'));
      if (firstAllowed) {
        setActiveNav(firstAllowed.key);
      }
    }
    if (workspaceMode === 'console' && !currentUser.isSuperAdmin && !can('users', 'view')) {
      setWorkspaceMode('business');
    }
  }, [currentUser, activeNav, workspaceMode]);

  const brandDisplay = resolveBrandDisplay(activeCompany, uiSettings.brand);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title =
        workspaceMode === 'console'
          ? `${brandDisplay.title} · 管理控制台`
          : `${brandDisplay.title} · ${brandDisplay.subtitle}`;
    }
  }, [brandDisplay.title, brandDisplay.subtitle, workspaceMode]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] text-sm text-slate-500">
        正在验证安全会话并连接后端服务...
      </div>
    );
  }

  if (!currentUser || !activeCompany) {
    return <LoginScreen />;
  }

  const alertCount = batches.filter((b) => {
    const p = products.find((x) => x.id === b.productId);
    return p && b.qtyPacks > 0 && daysBetween(TODAY_STR, b.expiryDate) <= p.alertDays;
  }).length;

  const isSystemAdmin = Boolean(currentUser.isSystemAdmin);
  const canAccessConsole = isSystemAdmin || Boolean(currentUser.isCompanyAdmin) || can('users', 'view');

  const currentNavLabel =
    workspaceMode === 'console'
      ? ALL_CONSOLE_ITEMS.find((i) => i.key === consoleSection)?.label || '管理控制台'
      : ALL_BUSINESS_NAV_ITEMS.find((i) => i.key === activeNav)?.label || '智能经营看板';

  const safeNavigate = (nav: NavKey) => {
    if (nav === 'users') {
      if (canAccessConsole) {
        setWorkspaceMode('console');
        setConsoleSection('accounts');
        setMobileMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      return;
    }
    if (!can(nav, 'view')) return;
    setWorkspaceMode('business');
    setActiveNav(nav);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openConsole = (section: ConsoleSection = 'accounts') => {
    if (!canAccessConsole) return;
    setConsoleSection(section);
    setWorkspaceMode('console');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const isReadOnlyModule =
    workspaceMode === 'business' && activeNav !== 'dashboard' && !can(activeNav, 'write');

  const renderPage = () => {
    if (workspaceMode === 'console') {
      if (!canAccessConsole) {
        return (
          <div className="kingdee-card p-10 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="font-semibold text-slate-700">无管理控制台访问权限</div>
            <p className="text-xs text-slate-400">仅超级管理员或授权管理员可进入管理控制台</p>
          </div>
        );
      }
      return <UsersPage initialTab={consoleSection} hideInternalTabs />;
    }
    if (!can(activeNav, 'view')) {
      return (
        <div className="kingdee-card p-10 text-center space-y-2">
          <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-semibold text-slate-700">无该模块访问权限</div>
          <p className="text-xs text-slate-400">请联系超级管理员为您开通对应模块的查看权限</p>
        </div>
      );
    }
    switch (activeNav) {
      case 'dashboard':
        return <DashboardPage onNavigate={safeNavigate} onOpenAI={() => setAiOpen(true)} />;
      case 'sales':
        return <SalesPage />;
      case 'purchase':
        return <PurchasePage />;
      case 'inventory':
        return <InventoryPage />;
      case 'finance':
        return <FinancePage />;
      case 'products':
        return <ProductsPage />;
      case 'partners':
        return <PartnersPage />;
      case 'reports':
        return <ReportsPage />;
      case 'bi':
        return <BIStudioPage />;
      default:
        return <DashboardPage onNavigate={safeNavigate} onOpenAI={() => setAiOpen(true)} />;
    }
  };

  const sidebarContent = (
    <div className="erp-sidebar flex flex-col h-full bg-[#0F1B33] text-slate-300 select-none">
      {/* Brand */}
      <div className="erp-sidebar-brand h-14 px-4 flex items-center gap-2.5 border-b border-white/10">
        {workspaceMode === 'console' ? (
          <div className="erp-sidebar-logo w-8 h-8 rounded-lg bg-gradient-to-br from-[#165DFF] to-[#36CFC9] flex items-center justify-center text-white font-bold text-sm shadow shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
        ) : brandDisplay.logoImageUrl ? (
          <img
            src={brandDisplay.logoImageUrl}
            alt={brandDisplay.title}
            className="w-8 h-8 rounded-lg object-cover shadow shrink-0 bg-white/90"
          />
        ) : (
          <div className="erp-sidebar-logo w-8 h-8 rounded-lg bg-gradient-to-br from-[#165DFF] to-[#36CFC9] flex items-center justify-center text-white font-bold text-sm shadow shrink-0">
            {brandDisplay.logoText}
          </div>
        )}
        <div className="min-w-0">
          <div className="erp-sidebar-title text-white font-bold text-sm tracking-wide truncate flex items-center gap-1.5">
            <span className="truncate">
              {workspaceMode === 'console' ? `${brandDisplay.title} · 控制台` : brandDisplay.title}
            </span>
            {workspaceMode === 'console' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/25 text-blue-200 font-mono shrink-0">
                v{appVersion}
              </span>
            )}
          </div>
          <div className="erp-sidebar-subtitle text-[10px] text-blue-300/80 truncate">
            {workspaceMode === 'console' ? `软件版本 v${appVersion} · 安全与运维` : brandDisplay.subtitle}
          </div>
        </div>
      </div>

      {/* Nav Groups: strictly separated between Business and Admin Console */}
      <div className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
        {workspaceMode === 'console' ? (
          <>
            {CONSOLE_NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="erp-nav-group-title px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {group.items
                    .filter((item) => item.key !== 'patches' || isSystemAdmin)
                    .map((item) => {
                    const Icon = item.icon;
                    const active = consoleSection === item.key;
                    return (
                      <button
                        key={item.key}
                        data-active={active ? 'true' : 'false'}
                        onClick={() => openConsole(item.key)}
                        className={`erp-nav-item w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          active
                            ? 'bg-[#165DFF] text-white shadow-sm'
                            : 'text-slate-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.key === 'online' && onlineSessions.length > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold">
                            {onlineSessions.length}
                          </span>
                        )}
                        {item.badge && (
                          <span
                            className={`erp-nav-badge text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              active ? 'bg-white/20 text-white' : 'bg-blue-500/20 text-blue-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {isSystemAdmin && (
              <div>
                <div className="erp-nav-group-title px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  系统租户与多公司
                </div>
                <button
                  onClick={() => setCompanyModalOpen(true)}
                  className="erp-nav-item w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-all"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">多公司账套管理</span>
                  </span>
                  <span className="erp-nav-badge text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300 font-semibold">
                    {companies.length}
                  </span>
                </button>
              </div>
            )}
          </>
        ) : (
          BUSINESS_NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => can(item.key, 'view'));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title}>
                <div className="erp-nav-group-title px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.key;
                    return (
                      <button
                        key={item.key}
                        data-active={active ? 'true' : 'false'}
                        onClick={() => safeNavigate(item.key)}
                        className={`erp-nav-item w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                          active
                            ? 'bg-[#165DFF] text-white shadow-sm'
                            : 'text-slate-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge && (
                          <span
                            className={`erp-nav-badge text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-blue-500/20 text-blue-300'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                        {item.key === 'inventory' && alertCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500 text-white font-semibold">
                            {alertCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Company Switcher */}
      <div className="erp-sidebar-footer p-3 border-t border-white/10 text-xs">
        <div className="erp-sidebar-company-box px-2.5 py-2.5 rounded-lg bg-white/5 space-y-2">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeCompany.accentColor }}
            />
            <div className="erp-sidebar-company-name text-white font-medium truncate" title={activeCompany.name}>
              {activeCompany.shortName}
            </div>
          </div>
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>
              {activeCompany.edition} · {activeCompany.code}
            </span>
            {currentUser.isSuperAdmin && (
              <button
                onClick={() => {
                  if (window.confirm(`确认重置「${activeCompany.name}」的演示数据？`)) {
                    resetDemoData();
                  }
                }}
                title="重置本公司演示数据"
                className="text-slate-400 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {isSystemAdmin && (
            <button
              onClick={() => setCompanyModalOpen(true)}
              className="erp-sidebar-company-btn w-full py-1.5 px-2 rounded-md bg-white/10 hover:bg-white/20 text-blue-200 hover:text-white text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <ArrowRightLeft className="w-3 h-3" />
              切换 / 新建公司 ({companies.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="erp-shell min-h-screen flex bg-[#F4F6FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      <div className="lg:hidden">
        <AnimatedDrawer
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          side="left"
          widthClass="max-w-[240px]"
        >
          {sidebarContent}
        </AnimatedDrawer>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="erp-header h-14 bg-white border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm">
              {isSystemAdmin ? (
                <button
                  onClick={() => setCompanyModalOpen(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#165DFF] text-xs font-semibold transition-colors"
                  title="点击切换或新建独立公司账套"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: activeCompany.accentColor }}
                  />
                  <Building2 className="w-3.5 h-3.5" />
                  {activeCompany.shortName}
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: activeCompany.accentColor }}
                  />
                  <Building2 className="w-3.5 h-3.5" />
                  {activeCompany.shortName}
                </span>
              )}
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-800">{currentNavLabel}</span>
              {workspaceMode === 'console' &&
                (isSystemAdmin ? (
                  <button
                    onClick={() => openConsole('patches')}
                    title="点击进入系统更新与补丁中心"
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-[#165DFF] border border-blue-200 font-mono font-semibold hover:bg-blue-100"
                  >
                    v{appVersion}
                  </button>
                ) : (
                  <span
                    title={`当前软件版本 v${appVersion}`}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 font-mono font-semibold"
                  >
                    v{appVersion}
                  </span>
                ))}
              {isReadOnlyModule && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  <Eye className="w-3 h-3" />
                  仅查看权限 (只读)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canAccessConsole && (
              <button
                onClick={() =>
                  workspaceMode === 'console'
                    ? setWorkspaceMode('business')
                    : openConsole(consoleSection)
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  workspaceMode === 'console'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-900 border-slate-800 text-white hover:bg-slate-800 shadow-sm'
                }`}
                title={workspaceMode === 'console' ? '切回进销存业务工作台' : '进入独立管理控制台'}
              >
                {workspaceMode === 'console' ? (
                  <>
                    <Briefcase className="w-3.5 h-3.5" />
                    返回业务工作台
                  </>
                ) : (
                  <>
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    管理控制台
                  </>
                )}
              </button>
            )}
            {canAccessConsole && onlineSessions.length > 0 && (
              <button
                onClick={() => openConsole('online')}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  onlineSessions.some((s) => s.multiLocation)
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
                title={`当前在线 ${onlineSessions.length} 个会话 · 不活跃 ${idleTimeoutMinutes} 分钟自动下线`}
              >
                <span
                  className={`w-2 h-2 rounded-full animate-pulse ${
                    onlineSessions.some((s) => s.multiLocation) ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                在线 {onlineSessions.length}
                {onlineSessions.some((s) => s.multiLocation) && ' · 多地登录'}
              </button>
            )}
            <ThemeSwitcher
              onOpenAdminThemes={() => openConsole('themes')}
            />
            {can('inventory', 'view') && (
              <button
                onClick={() => safeNavigate('inventory')}
                className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
                title="临期效期预警"
              >
                <Bell className="w-4 h-4" />
                {alertCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>
            )}
            <button
              onClick={() => setAiOpen(true)}
              className="erp-ai-btn px-3 py-1.5 rounded-full bg-gradient-to-r from-[#165DFF] to-[#4F46E5] text-white text-xs font-medium hover:opacity-95 flex items-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              星辰 AI 助手
            </button>

            {/* User Profile & Quick Account Switcher */}
            <div className="relative pl-2 border-l border-slate-200">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <div
                  className={`w-7 h-7 rounded-full font-bold text-xs flex items-center justify-center ${
                    currentUser.isSuperAdmin
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-blue-100 text-[#165DFF]'
                  }`}
                >
                  {currentUser.displayName.slice(0, 1)}
                </div>
                <div className="hidden sm:block text-left text-xs">
                  <div className="font-medium text-slate-700 leading-tight">
                    {currentUser.displayName}
                  </div>
                  <div className="text-[10px] text-slate-400 leading-tight">
                    {currentUser.roleName}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <AnimatedPopover
                open={userMenuOpen}
                onClose={() => setUserMenuOpen(false)}
                className="mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-2"
              >
                    <div className="px-3.5 py-2 border-b border-slate-100">
                      <div className="text-xs font-semibold text-slate-800">
                        {currentUser.displayName} ({currentUser.roleName})
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        登录账号：{currentUser.username}
                      </div>
                    </div>
                    <div className="pt-1 px-2">
                      {can('users', 'view') && (
                        <button
                          onClick={() => {
                            safeNavigate('users');
                            setUserMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#165DFF]" />
                          账户与权限管理
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          setPwdError('');
                          setOldPwd('');
                          setNewPwd('');
                          setPwdModalOpen(true);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                        修改登录密码
                      </button>
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        安全退出登录
                      </button>
                    </div>
              </AnimatedPopover>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {currentUser.mustChangePassword && (
            <div className="erp-banner-motion mb-4 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs sm:text-sm flex items-center justify-between gap-3">
              <span>🔑 当前为首次初始化密码，建议立即修改为个人专属强密码。</span>
              <button
                onClick={() => {
                  setPwdError('');
                  setOldPwd('');
                  setNewPwd('');
                  setPwdModalOpen(true);
                }}
                className="px-3 py-1 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 shrink-0"
              >
                立即修改密码
              </button>
            </div>
          )}
          {conflictBanner && (
            <div className="erp-banner-motion mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-sm">
              <span>⚠️ {conflictBanner}</span>
              <button
                onClick={clearConflictBanner}
                className="p-1 rounded hover:bg-amber-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <div
            key={`${workspaceMode}-${workspaceMode === 'console' ? consoleSection : activeNav}`}
            className="erp-page-stage"
          >
            {renderPage()}
          </div>
        </main>
      </div>

      {/* AI Assistant Slide-over Drawer */}
      <AIAssistantDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onNavigate={safeNavigate}
      />

      {/* Multi-Company Switcher & Creator Modal */}
      <CompanyModal
        open={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
      />

      {/* Change Password Modal */}
      <AnimatedModal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        maxWidthClass="max-w-sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPwdError('');
            const res = await changePassword(oldPwd, newPwd);
            if (!res.ok) {
              setPwdError(res.error || '修改失败');
              return;
            }
            setPwdModalOpen(false);
          }}
        >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-sm">修改登录密码</h3>
              <button type="button" onClick={() => setPwdModalOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              {pwdError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {pwdError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">原密码 *</label>
                <input
                  type="password"
                  value={oldPwd}
                  onChange={(e) => setOldPwd(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  新密码 *（≥8位含字母数字）
                </label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  required
                  minLength={8}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700"
              >
                确认修改
              </button>
            </div>
          </form>
      </AnimatedModal>
    </div>
  );
};

export default function App() {
  return (
    <ERPProvider>
      <AppShell />
    </ERPProvider>
  );
}
