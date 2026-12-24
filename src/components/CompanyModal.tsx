import React, { useState } from 'react';
import {
  Building2,
  Plus,
  CheckCircle2,
  Trash2,
  X,
  Database,
  LogOut,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { AnimatedModal } from './MotionPrimitives';

interface CompanyModalProps {
  open: boolean;
  onClose: () => void;
}

export const CompanyModal: React.FC<CompanyModalProps> = ({ open, onClose }) => {
  const {
    companies,
    activeCompany,
    currentUser,
    createCompany,
    deleteCompany,
    switchCompanyAsSystemAdmin,
    logout,
  } = useERP();
  const isSuperAdmin = Boolean(currentUser?.isSystemAdmin);
  const [tab, setTab] = useState<'list' | 'create'>('list');

  const [name, setName] = useState('');
  const [region, setRegion] = useState('上海·松江');
  const [edition, setEdition] = useState<'旗舰版' | '专业版' | '标准版'>('旗舰版');
  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [withDemoData, setWithDemoData] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!activeCompany) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    const res = await createCompany({
      name,
      region,
      edition,
      adminDisplayName,
      adminUsername,
      adminPassword,
      withDemoData,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || '创建失败');
      return;
    }
    setSuccessMsg(
      `已成功创建独立公司账套「${name}」！请点击「退出并重新登录」选择新公司及新超管密码登录。`
    );
    setName('');
    setAdminDisplayName('');
    setAdminPassword('');
    setTab('list');
  };

  return (
    <AnimatedModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      panelClassName="max-h-[90vh] flex flex-col"
    >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#165DFF] flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-900">多公司账套管理</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200"
          >
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-100 flex items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setTab('list')}
              className={`pb-2.5 font-semibold border-b-2 transition-colors ${
                tab === 'list' || !isSuperAdmin
                  ? 'border-[#165DFF] text-[#165DFF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {isSuperAdmin ? `已开通公司账套 (${companies.length})` : '当前所属公司账套'}
            </button>
            {isSuperAdmin && (
              <button
                onClick={() => {
                  setError('');
                  setSuccessMsg('');
                  setTab('create');
                }}
                className={`pb-2.5 font-semibold border-b-2 transition-colors flex items-center gap-1 ${
                  tab === 'create'
                    ? 'border-[#165DFF] text-[#165DFF]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Plus className="w-4 h-4" />
                新建独立公司账套
              </button>
            )}
          </div>
          {!isSuperAdmin && (
            <span className="pb-2.5 text-[11px] text-amber-600 font-medium">
              仅全系统唯一「系统超级管理员」可新建、删除或跨公司切换账套
            </span>
          )}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {successMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {successMsg}
            </div>
          )}

          {tab === 'list' || !isSuperAdmin ? (
            <div className="space-y-3">
              {companies.map((co) => {
                const isActive = co.id === activeCompany.id;
                return (
                  <div
                    key={co.id}
                    className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isActive
                        ? 'border-[#165DFF] bg-blue-50/40 ring-1 ring-[#165DFF]/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-xl text-white font-bold flex items-center justify-center shrink-0 shadow-sm"
                        style={{ backgroundColor: co.accentColor }}
                      >
                        {co.shortName.slice(0, 1)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">{co.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {co.code}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              当前会话所在公司
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
                          <span>地区：{co.region}</span>
                          <span>版本：{co.edition}</span>
                          <span className="inline-flex items-center gap-1 text-blue-600">
                            <Database className="w-3 h-3" />
                            服务端独立文件隔离库
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isActive && isSuperAdmin && (
                        <button
                          onClick={async () => {
                            const r = await switchCompanyAsSystemAdmin(co.id);
                            if (r.ok) onClose();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700"
                        >
                          切换进入
                        </button>
                      )}
                      {isActive && (
                        <button
                          onClick={async () => {
                            onClose();
                            await logout();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-medium hover:bg-slate-50 flex items-center gap-1"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          退出登录
                        </button>
                      )}
                      {isSuperAdmin && !isActive && co.id !== 'co-haoweilai' && (
                        <button
                          onClick={async () => {
                            if (
                              window.confirm(
                                `确认注销并彻底删除「${co.name}」在服务端的所有独立业务数据？`
                              )
                            ) {
                              await deleteCompany(co.id);
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="删除公司账套"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              {error && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    新公司全称 *
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="例如：上海百味食品供应链有限公司"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">所在地区</label>
                  <input
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">账套版本</label>
                  <select
                    value={edition}
                    onChange={(e) =>
                      setEdition(e.target.value as '旗舰版' | '专业版' | '标准版')
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    <option value="旗舰版">旗舰版 (含 AI + BI + RBAC)</option>
                    <option value="专业版">专业版</option>
                    <option value="标准版">标准版</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    初始超管姓名 *
                  </label>
                  <input
                    value={adminDisplayName}
                    onChange={(e) => setAdminDisplayName(e.target.value)}
                    required
                    placeholder="如：李总"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    初始超管登录账号 *
                  </label>
                  <input
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    初始超管强密码 *（至少 8 位，需含字母与数字）
                  </label>
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="请设置强密码，服务端将使用 scrypt 加盐哈希存储"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="text-xs font-semibold text-slate-700">账套初始化方式：</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setWithDemoData(false)}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      !withDemoData
                        ? 'border-[#165DFF] bg-blue-50/60 ring-1 ring-[#165DFF]/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">空白纯净账套 (推荐)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      零业务数据，仅初始化 1 个默认主仓与本公司超级管理员
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithDemoData(true)}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      withDemoData
                        ? 'border-[#165DFF] bg-blue-50/60 ring-1 ring-[#165DFF]/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">载入零食行业演示数据</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      在服务端独立文件中复制一份演示商品/订单
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTab('list')}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600"
                >
                  返回列表
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? '正在创建...' : '创建独立公司账套'}
                </button>
              </div>
            </form>
          )}
        </div>
    </AnimatedModal>
  );
};
