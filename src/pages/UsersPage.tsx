import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Edit3,
  Trash2,
  Power,
  X,
  Check,
  Crown,
  Lock,
  Radio,
  Clock,
  UserX,
  RefreshCw,
  AlertTriangle,
  Unlock,
  Palette,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { ModulePermission, NavKey, PermAction, UserAccount } from '../types/erp';
import { ThemeControlPanel } from '../components/ThemeControlPanel';
import { PatchUpdatePanel } from '../components/PatchUpdatePanel';

export const MODULE_LIST: { key: NavKey; label: string; group: string }[] = [
  { key: 'dashboard', label: '智能经营看板', group: '工作台' },
  { key: 'sales', label: '批发销售管理', group: '进销存' },
  { key: 'purchase', label: '采购入库管理', group: '进销存' },
  { key: 'inventory', label: '库存与效期中心', group: '进销存' },
  { key: 'finance', label: '资金与应收应付', group: '进销存' },
  { key: 'products', label: '零食商品价目表', group: '基础资料' },
  { key: 'partners', label: '客户与供应商', group: '基础资料' },
  { key: 'reports', label: '自动报表中心', group: '智能决策' },
  { key: 'bi', label: 'BI 拖拽分析', group: '智能决策' },
  { key: 'users', label: '账户与权限管理', group: '系统安全' },
  { key: 'custom_fields', label: '单据自定义字段', group: '系统安全' },
];

function emptyPermissions(): Record<NavKey, ModulePermission> {
  const res = {} as Record<NavKey, ModulePermission>;
  for (const m of MODULE_LIST) {
    res[m.key] = { view: false, write: false, export: false };
  }
  return res;
}

function makePreset(
  preset: 'sales' | 'warehouse' | 'finance' | 'readonly' | 'all' | 'none'
): Record<NavKey, ModulePermission> {
  const perms = emptyPermissions();
  if (preset === 'none') return perms;
  if (preset === 'all') {
    for (const m of MODULE_LIST) perms[m.key] = { view: true, write: true, export: true };
    return perms;
  }
  if (preset === 'readonly') {
    for (const m of MODULE_LIST) {
      if (m.key !== 'users') perms[m.key] = { view: true, write: false, export: false };
    }
    return perms;
  }
  if (preset === 'sales') {
    perms.dashboard = { view: true, write: false, export: false };
    perms.sales = { view: true, write: true, export: true };
    perms.inventory = { view: true, write: false, export: false };
    perms.products = { view: true, write: false, export: false };
    perms.partners = { view: true, write: true, export: false };
    perms.reports = { view: true, write: false, export: true };
    perms.bi = { view: true, write: false, export: true };
    return perms;
  }
  if (preset === 'warehouse') {
    perms.dashboard = { view: true, write: false, export: false };
    perms.sales = { view: true, write: false, export: false };
    perms.purchase = { view: true, write: true, export: true };
    perms.inventory = { view: true, write: true, export: true };
    perms.products = { view: true, write: false, export: false };
    perms.reports = { view: true, write: false, export: false };
    return perms;
  }
  // finance
  perms.dashboard = { view: true, write: false, export: false };
  perms.sales = { view: true, write: false, export: true };
  perms.purchase = { view: true, write: false, export: true };
  perms.inventory = { view: true, write: false, export: false };
  perms.finance = { view: true, write: true, export: true };
  perms.products = { view: true, write: false, export: false };
  perms.partners = { view: true, write: false, export: false };
  perms.reports = { view: true, write: true, export: true };
  perms.bi = { view: true, write: true, export: true };
  return perms;
}

export const UsersPage: React.FC<{
  initialTab?: 'accounts' | 'online' | 'themes' | 'patches';
  hideInternalTabs?: boolean;
}> = ({ initialTab, hideInternalTabs }) => {
  const {
    accounts,
    currentUser,
    onlineSessions,
    loginAuditLogs,
    businessAuditLogs,
    lockedAccounts,
    idleTimeoutMinutes,
    can,
    addAccount,
    updateAccount,
    deleteAccount,
    toggleAccountStatus,
    acquireLock,
    releaseLock,
    refreshSessions,
    kickSessionByJti,
    kickOtherSessions,
    updateIdleTimeout,
    unlockAccount,
  } = useERP();

  const canWrite = can('users', 'write');
  const isSuperAdmin = Boolean(currentUser?.isSuperAdmin);
  const [activeTab, setActiveTab] = useState<'accounts' | 'online' | 'themes' | 'patches'>(
    initialTab || 'accounts'
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab === 'online') {
        setTimeoutInput(idleTimeoutMinutes);
        refreshSessions();
      }
    }
  }, [initialTab]);
  const [timeoutInput, setTimeoutInput] = useState<number>(idleTimeoutMinutes);
  const [timeoutMsg, setTimeoutMsg] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleName, setRoleName] = useState('销售业务员');
  const [permissions, setPermissions] = useState<Record<NavKey, ModulePermission>>(
    makePreset('sales')
  );
  const [formError, setFormError] = useState('');

  const openCreateModal = () => {
    setEditingId(null);
    setUsername('');
    setPassword('');
    setDisplayName('');
    setRoleName('销售业务员');
    setPermissions(makePreset('sales'));
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = async (acc: UserAccount) => {
    const lockRes = await acquireLock(`user:${acc.id}`);
    if (!lockRes.ok) return;
    setEditingId(acc.id);
    setUsername(acc.username);
    setPassword('');
    setDisplayName(acc.displayName);
    setRoleName(acc.roleName);
    const cloned = emptyPermissions();
    for (const m of MODULE_LIST) {
      cloned[m.key] = { ...(acc.permissions[m.key] || { view: false, write: false, export: false }) };
    }
    setPermissions(cloned);
    setFormError('');
    setShowModal(true);
  };

  const closeModal = async () => {
    if (editingId) {
      await releaseLock(`user:${editingId}`);
    }
    setShowModal(false);
  };

  const togglePerm = (mod: NavKey, action: PermAction) => {
    setPermissions((prev) => {
      const cur = prev[mod];
      const nextVal = !cur[action];
      let next: ModulePermission = { ...cur, [action]: nextVal };
      if ((action === 'write' || action === 'export') && nextVal) {
        next.view = true;
      }
      if (action === 'view' && !nextVal) {
        next.write = false;
        next.export = false;
      }
      return { ...prev, [mod]: next };
    });
  };

  const toggleRowAll = (mod: NavKey) => {
    setPermissions((prev) => {
      const cur = prev[mod];
      const allOn = cur.view && cur.write && cur.export;
      return {
        ...prev,
        [mod]: { view: !allOn, write: !allOn, export: !allOn },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!username.trim() || !displayName.trim() || (!editingId && !password.trim())) {
      setFormError('请完整填写登录账号、姓名和强密码');
      return;
    }

    if (editingId) {
      const res = await updateAccount(editingId, {
        displayName: displayName.trim(),
        password: password.trim() || undefined,
        roleName: roleName.trim() || '普通员工',
        permissions,
      });
      if (!res.ok) {
        setFormError(res.error || '更新失败');
        return;
      }
      setShowModal(false);
    } else {
      const res = await addAccount({
        username: username.trim(),
        password: password.trim(),
        displayName: displayName.trim(),
        roleName: roleName.trim() || '普通员工',
        permissions,
      });
      if (!res.ok) {
        setFormError(res.error || '创建失败');
        return;
      }
      setShowModal(false);
    }
  };

  const countPerms = (acc: UserAccount) => {
    if (acc.isSuperAdmin) {
      return { view: MODULE_LIST.length, write: MODULE_LIST.length, export: MODULE_LIST.length };
    }
    let view = 0;
    let write = 0;
    let exp = 0;
    for (const m of MODULE_LIST) {
      const p = acc.permissions[m.key];
      if (p?.view) view++;
      if (p?.write) write++;
      if (p?.export) exp++;
    }
    return { view, write, export: exp };
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">
          {activeTab === 'patches'
            ? '系统更新与补丁中心'
            : activeTab === 'themes'
            ? '主题库与热部署'
            : activeTab === 'online'
            ? '在线监测与安全审计'
            : '账号与模块权限'}
        </h2>
        <div className="flex items-center gap-2">
          {!hideInternalTabs && (
            <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-medium">
              <button
                onClick={() => setActiveTab('accounts')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
                  activeTab === 'accounts' ? 'bg-[#165DFF] text-white' : 'text-slate-600'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                账号与模块权限
              </button>
              <button
                onClick={() => {
                  setActiveTab('online');
                  setTimeoutInput(idleTimeoutMinutes);
                  refreshSessions();
                }}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
                  activeTab === 'online' ? 'bg-[#165DFF] text-white' : 'text-slate-600'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                在线监测 ({onlineSessions.length})
              </button>
              <button
                onClick={() => setActiveTab('themes')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
                  activeTab === 'themes' ? 'bg-[#165DFF] text-white' : 'text-slate-600'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                主题与外观库
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Cards (only on accounts/online views) */}
      {activeTab !== 'themes' && activeTab !== 'patches' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="kingdee-card p-3.5">
            <div className="text-xs text-slate-500">系统账号总数</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{accounts.length} 个</div>
          </div>
          <div className="kingdee-card p-3.5">
            <div className="text-xs text-slate-500">正常启用账号</div>
            <div className="text-xl font-bold text-emerald-600 mt-1">
              {accounts.filter((a) => a.status === 'active').length} 个
            </div>
          </div>
          <div className="kingdee-card p-3.5">
            <div className="text-xs text-slate-500">已停用账号</div>
            <div className="text-xl font-bold text-slate-500 mt-1">
              {accounts.filter((a) => a.status === 'disabled').length} 个
            </div>
          </div>
          <div className="kingdee-card p-3.5">
            <div className="text-xs text-slate-500">当前登录身份</div>
            <div className="text-sm font-bold text-[#165DFF] mt-1.5 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              {currentUser?.displayName} ({currentUser?.roleName})
            </div>
          </div>
        </div>
      )}

      {activeTab === 'patches' ? (
        <PatchUpdatePanel />
      ) : activeTab === 'themes' ? (
        <ThemeControlPanel />
      ) : activeTab === 'online' ? (
        <div className="space-y-4">
          {/* Idle Timeout Policy Card */}
          <div className="kingdee-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm text-slate-900">
                  不活跃自动下线：{idleTimeoutMinutes} 分钟
                </div>
                {timeoutMsg && (
                  <p className="text-xs text-emerald-600 font-medium mt-0.5">{timeoutMsg}</p>
                )}
              </div>
            </div>
            {isSuperAdmin ? (
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={timeoutInput}
                  onChange={(e) => setTimeoutInput(Number(e.target.value))}
                  className="w-24 px-3 py-1.5 text-sm rounded-lg border border-slate-200 text-center font-semibold"
                />
                <span className="text-xs text-slate-500">分钟</span>
                <button
                  onClick={async () => {
                    setTimeoutMsg('');
                    const res = await updateIdleTimeout(timeoutInput);
                    if (res.ok) {
                      setTimeoutMsg(`已更新默认不活跃下线时长为 ${timeoutInput} 分钟`);
                      setTimeout(() => setTimeoutMsg(''), 3000);
                    } else {
                      setTimeoutMsg(res.error || '更新失败');
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700"
                >
                  保存策略
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-400">仅超级管理员可调整下线时长</span>
            )}
          </div>

          {/* Live Online Sessions Table */}
          <div className="kingdee-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="font-semibold text-sm text-slate-800">
                  实时在线会话监测 ({onlineSessions.length} 个活跃会话)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => kickOtherSessions()}
                  className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 flex items-center gap-1"
                >
                  <UserX className="w-3.5 h-3.5" />
                  踢除本人其他登录地址
                </button>
                <button
                  onClick={() => refreshSessions()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-medium hover:bg-slate-50 flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  刷新列表
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full kingdee-table">
                <thead>
                  <tr>
                    <th>员工 / 账号</th>
                    <th>登录 IP</th>
                    <th>MAC 地址</th>
                    <th>终端与浏览器</th>
                    <th>登录时间</th>
                    <th>不活跃倒计时</th>
                    <th>状态</th>
                    <th className="text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {onlineSessions.map((s) => {
                    const remMin = Math.floor(s.remainingSeconds / 60);
                    const remSec = s.remainingSeconds % 60;
                    const canKick = !s.isCurrent && (isSuperAdmin || s.userId === currentUser?.id);
                    return (
                      <tr key={s.jti}>
                        <td>
                          <div className="font-medium text-slate-800 flex items-center gap-1.5">
                            {s.displayName}
                            {s.isCurrent && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                                当前会话
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {s.username} · {s.roleName}
                          </div>
                        </td>
                        <td className="font-mono text-xs text-slate-700">{s.ip}</td>
                        <td className="font-mono text-xs text-slate-600">{s.macAddress}</td>
                        <td className="text-xs text-slate-600">{s.deviceLabel}</td>
                        <td className="text-xs text-slate-500">
                          {new Date(s.loginAt).toLocaleTimeString('zh-CN', { hour12: false })}
                        </td>
                        <td className="text-xs font-mono">
                          <span
                            className={
                              s.remainingSeconds <= 120
                                ? 'text-rose-600 font-semibold'
                                : 'text-slate-600'
                            }
                          >
                            剩 {remMin}分{String(remSec).padStart(2, '0')}秒
                          </span>
                        </td>
                        <td>
                          {s.multiLocation ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                              <AlertTriangle className="w-3 h-3" />
                              多地址同时登录
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                              单点正常在线
                            </span>
                          )}
                        </td>
                        <td className="text-right">
                          {canKick ? (
                            <button
                              onClick={() => kickSessionByJti(s.jti)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              强制踢除
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {s.isCurrent ? '本机当前会话' : '-'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Locked Accounts Alert (if any) */}
          {lockedAccounts.length > 0 && (
            <div className="kingdee-card p-4 border-rose-200 bg-rose-50/40 space-y-2.5">
              <div className="font-semibold text-sm text-rose-800 flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                已锁定账号 ({lockedAccounts.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {lockedAccounts.map((lk) => (
                  <div
                    key={lk.username}
                    className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs flex items-center gap-2.5"
                  >
                    <span className="font-mono font-semibold text-slate-800">{lk.username}</span>
                    <span className="text-rose-600">
                      剩余 {Math.ceil(lk.lockRemainingSec / 60)} 分钟
                    </span>
                    {isSuperAdmin && (
                      <button
                        onClick={() => unlockAccount(lk.username)}
                        className="px-2 py-0.5 rounded bg-[#165DFF] text-white hover:bg-blue-700 inline-flex items-center gap-1"
                      >
                        <Unlock className="w-3 h-3" />
                        解锁
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Login Audit Logs with MAC Address */}
          <div className="kingdee-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-slate-800">
              登录安全审计日志（含 IP 与 MAC 地址）
            </div>
            <div className="overflow-x-auto">
              <table className="w-full kingdee-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>账号</th>
                    <th>登录 IP</th>
                    <th>MAC 地址</th>
                    <th>终端</th>
                    <th>结果</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {loginAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-xs text-slate-400 py-6">
                        暂无登录审计记录
                      </td>
                    </tr>
                  ) : (
                    loginAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="text-xs text-slate-500 font-mono">{log.time}</td>
                        <td className="font-mono text-xs font-medium text-slate-800">
                          {log.username}
                        </td>
                        <td className="font-mono text-xs text-slate-600">{log.ip}</td>
                        <td className="font-mono text-xs text-slate-600">{log.macAddress}</td>
                        <td className="text-xs text-slate-500">{log.deviceLabel}</td>
                        <td>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                              log.result === 'success'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.result === 'locked'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {log.result === 'success'
                              ? '成功'
                              : log.result === 'locked'
                              ? '已锁定'
                              : log.result === 'captcha_failed'
                              ? '验证码错'
                              : '密码错误'}
                          </span>
                        </td>
                        <td className="text-xs text-slate-500">{log.reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Business Mutation Audit Logs */}
          <div className="kingdee-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-slate-800">
              业务数据变更审计（旧值 → 新值）
            </div>
            <div className="overflow-x-auto">
              <table className="w-full kingdee-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>操作人</th>
                    <th>动作</th>
                    <th>对象</th>
                    <th>变更明细</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {businessAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-xs text-slate-400 py-6">
                        暂无业务变更审计记录
                      </td>
                    </tr>
                  ) : (
                    businessAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="text-xs text-slate-500 font-mono">{log.time}</td>
                        <td className="text-xs font-medium text-slate-800">{log.operator}</td>
                        <td>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-medium">
                            {log.action}
                          </span>
                        </td>
                        <td className="font-mono text-xs text-slate-700">{log.target}</td>
                        <td className="text-xs text-slate-600">{log.detail}</td>
                        <td className="font-mono text-xs text-slate-500">{log.ip}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Accounts Table */
        <div className="kingdee-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
          <span className="font-semibold text-sm text-slate-800">员工账号列表</span>
          {canWrite && (
            <button
              onClick={openCreateModal}
              className="px-3.5 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm"
            >
              <UserPlus className="w-3.5 h-3.5" />
              创建新账号
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>员工姓名 / 登录账号</th>
                <th>岗位角色</th>
                <th>模块权限概览 (查看 / 写入修改 / 导出)</th>
                <th>状态</th>
                <th>创建时间</th>
                {canWrite && <th className="text-right">操作</th>}
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => {
                const counts = countPerms(acc);
                const isCurrent = currentUser?.id === acc.id;
                return (
                  <tr key={acc.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                            acc.isSuperAdmin
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-blue-100 text-[#165DFF]'
                          }`}
                        >
                          {acc.displayName.slice(0, 1)}
                        </div>
                        <div>
                          <div className="font-medium text-slate-800 flex items-center gap-1.5">
                            {acc.displayName}
                            {isCurrent && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                                当前登录
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            账号: {acc.username}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {acc.isSuperAdmin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <Crown className="w-3 h-3" />
                          {acc.roleName}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                          {acc.roleName}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                          查看 {counts.view}/{MODULE_LIST.length}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                          写入修改 {counts.write}/{MODULE_LIST.length}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-700">
                          导出 {counts.export}/{MODULE_LIST.length}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          acc.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {acc.status === 'active' ? '启用中' : '已停用'}
                      </span>
                    </td>
                    <td className="text-xs text-slate-500">{acc.createdAt}</td>
                    {canWrite && (
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!acc.isSuperAdmin && (
                            <>
                              <button
                                onClick={() => openEditModal(acc)}
                                className="px-2.5 py-1 rounded-lg text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 flex items-center gap-1"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                配置权限
                              </button>
                              <button
                                onClick={() => toggleAccountStatus(acc.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                title={acc.status === 'active' ? '停用账号' : '启用账号'}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  if (window.confirm(`确认删除账号「${acc.displayName}」？`)) {
                                    deleteAccount(acc.id);
                                  }
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="删除账号"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {acc.isSuperAdmin && (
                            <span className="text-xs text-slate-400 inline-flex items-center gap-1 px-2">
                              <Lock className="w-3 h-3" />
                              公司管理员
                            </span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Create / Edit Account & Permission Matrix Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-slate-900">
                  {editingId ? '编辑账号与模块权限' : '创建新员工账号并分配模块权限'}
                </h3>
                <p className="text-xs text-slate-500">
                  勾选「写入/修改」或「导出」会自动联动开启「查看权限」
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg hover:bg-slate-200"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {formError}
                </div>
              )}

              {/* Basic Account Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    登录账号 *
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={Boolean(editingId)}
                    required
                    placeholder="如: xiaoshou01"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {editingId ? '重置密码 (留空不修改)' : '登录密码 * (≥8位含字母数字)'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required={!editingId}
                    minLength={editingId ? undefined : 8}
                    placeholder={editingId ? '留空保持原密码' : '请设置强密码'}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    员工姓名 *
                  </label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    placeholder="如: 赵婉清"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    岗位角色名称 *
                  </label>
                  <input
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    required
                    placeholder="如: 销售业务员"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              {/* Quick Role Presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">快捷套用权限模板：</span>
                {[
                  { key: 'sales', label: '销售业务员' },
                  { key: 'warehouse', label: '仓库管理员' },
                  { key: 'finance', label: '财务会计' },
                  { key: 'readonly', label: '全模块只读审计' },
                  { key: 'all', label: '全选所有权限' },
                  { key: 'none', label: '清空全部' },
                ].map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => {
                      setPermissions(
                        makePreset(
                          tpl.key as
                            | 'sales'
                            | 'warehouse'
                            | 'finance'
                            | 'readonly'
                            | 'all'
                            | 'none'
                        )
                      );
                      if (
                        !editingId &&
                        tpl.key !== 'all' &&
                        tpl.key !== 'none'
                      ) {
                        setRoleName(tpl.label);
                      }
                    }}
                    className="px-2.5 py-1 rounded-full text-xs border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-[#165DFF] transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {/* Module Permission Matrix Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 text-left">业务模块</th>
                      <th className="px-4 py-2.5 text-center">查看权限</th>
                      <th className="px-4 py-2.5 text-center">写入 / 修改权限</th>
                      <th className="px-4 py-2.5 text-center">导出 / 打印权限</th>
                      <th className="px-4 py-2.5 text-center">整行全选</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {MODULE_LIST.map((mod) => {
                      const p = permissions[mod.key];
                      const allOn = p.view && p.write && p.export;
                      return (
                        <tr key={mod.key} className="hover:bg-blue-50/30">
                          <td className="px-4 py-2.5">
                            <span className="font-medium text-slate-800">{mod.label}</span>
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-400">
                              {mod.group}
                            </span>
                          </td>
                          {(['view', 'write', 'export'] as PermAction[]).map((act) => (
                            <td key={act} className="px-4 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => togglePerm(mod.key, act)}
                                className={`w-5 h-5 rounded inline-flex items-center justify-center border transition-colors ${
                                  p[act]
                                    ? act === 'view'
                                      ? 'bg-[#165DFF] border-[#165DFF] text-white'
                                      : act === 'write'
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-violet-600 border-violet-600 text-white'
                                    : 'bg-white border-slate-300 text-transparent hover:border-blue-400'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          ))}
                          <td className="px-4 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => toggleRowAll(mod.key)}
                              className={`text-xs px-2 py-0.5 rounded ${
                                allOn
                                  ? 'bg-blue-100 text-blue-700 font-medium'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              {allOn ? '已全选' : '全选'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700"
              >
                {editingId ? '保存权限配置' : '确认创建账号'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
