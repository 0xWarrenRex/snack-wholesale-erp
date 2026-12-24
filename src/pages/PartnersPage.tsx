import React, { useState } from 'react';
import { Users, Building2, Plus, X, SlidersHorizontal, Edit3, Tag } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { Customer, CustomerTier, Supplier } from '../types/erp';
import { formatCurrency, formatPercent } from '../utils/format';
import { CustomFieldsModal } from '../components/CustomFieldsModal';
import { CustomFieldsInputs } from '../components/CustomFieldsInputs';
import { AnimatedModal } from '../components/MotionPrimitives';

export const PartnersPage: React.FC = () => {
  const {
    customers,
    suppliers,
    customFieldDefs,
    partnerTypes,
    addPartnerType,
    deletePartnerType,
    addCustomer,
    updateCustomer,
    addSupplier,
    updateSupplier,
    acquireLock,
    releaseLock,
    can,
  } = useERP();
  const canWrite = can('partners', 'write');
  const canManageCF = can('custom_fields', 'write');
  const activeCustomFields = customFieldDefs.filter((f) => f.entity === 'customer' && f.enabled);
  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');
  const [showModal, setShowModal] = useState(false);
  const [showTypeModal, setShowTypeModal] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typeError, setTypeError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [showCFModal, setShowCFModal] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, string | number>>({});

  const [name, setName] = useState('');
  const [tier, setTier] = useState<CustomerTier>('零食连锁');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState('浙江·杭州');
  const [creditLimit, setCreditLimit] = useState(200000);
  const [salesperson, setSalesperson] = useState('林晓峰');
  const [supCategory, setSupCategory] = useState('综合零食');
  const [settlementTerms, setSettlementTerms] = useState('月结30天');

  const openCreateModal = () => {
    setEditingId(null);
    setFormError('');
    setName('');
    setTier('零食连锁');
    setContact('');
    setPhone('');
    setRegion('浙江·杭州');
    setCreditLimit(200000);
    setSalesperson('林晓峰');
    setSupCategory('综合零食');
    setSettlementTerms('月结30天');
    setCustomValues({});
    setShowModal(true);
  };

  const openEditCustomer = async (c: Customer) => {
    const lockRes = await acquireLock(`customer:${c.id}`);
    if (!lockRes.ok) return;
    setTab('customers');
    setEditingId(c.id);
    setFormError('');
    setName(c.name);
    setTier(c.tier);
    setContact(c.contact);
    setPhone(c.phone);
    setRegion(c.region);
    setCreditLimit(c.creditLimit);
    setSalesperson(c.salesperson);
    setCustomValues({ ...(c.customFields || {}) });
    setShowModal(true);
  };

  const openEditSupplier = async (s: Supplier) => {
    const lockRes = await acquireLock(`supplier:${s.id}`);
    if (!lockRes.ok) return;
    setTab('suppliers');
    setEditingId(s.id);
    setFormError('');
    setName(s.name);
    setContact(s.contact);
    setPhone(s.phone);
    setSupCategory(s.category);
    setSettlementTerms(s.settlementTerms);
    setShowModal(true);
  };

  const closeModal = async () => {
    if (editingId) {
      await releaseLock(`${tab === 'customers' ? 'customer' : 'supplier'}:${editingId}`);
    }
    setShowModal(false);
    setEditingId(null);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (tab === 'customers') {
      if (editingId) {
        const res = await updateCustomer(editingId, {
          name,
          tier,
          contact,
          phone,
          region,
          creditLimit,
          salesperson,
          customFields: customValues,
        });
        if (!res.ok) {
          setFormError(res.error || '修改客户失败');
          return;
        }
        await closeModal();
        return;
      }
      await addCustomer({
        code: `KH-${String(customers.length + 1).padStart(3, '0')}`,
        name,
        tier,
        contact,
        phone,
        region,
        creditLimit,
        receivable: 0,
        salesperson,
        customFields: customValues,
      });
    } else {
      if (editingId) {
        const res = await updateSupplier(editingId, {
          name,
          category: supCategory,
          contact,
          phone,
          settlementTerms,
        });
        if (!res.ok) {
          setFormError(res.error || '修改供应商失败');
          return;
        }
        await closeModal();
        return;
      }
      await addSupplier({
        code: `GY-${String(suppliers.length + 1).padStart(3, '0')}`,
        name,
        category: supCategory,
        contact,
        phone,
        payable: 0,
        settlementTerms,
      });
    }
    await closeModal();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">客户与供应商</h2>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-medium">
            <button
              onClick={() => setTab('customers')}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
                tab === 'customers' ? 'bg-[#165DFF] text-white' : 'text-slate-600'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              批发客户 ({customers.length})
            </button>
            <button
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
                tab === 'suppliers' ? 'bg-[#165DFF] text-white' : 'text-slate-600'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              品牌供应商 ({suppliers.length})
            </button>
          </div>
          {canManageCF && tab === 'customers' && (
            <button
              onClick={() => setShowCFModal(true)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#165DFF]" />
              自定义字段
            </button>
          )}
          {canWrite && (
            <>
              <button
                onClick={() => {
                  setTypeError('');
                  setNewTypeName('');
                  setShowTypeModal(true);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Tag className="w-4 h-4 text-[#165DFF]" />
                管理类型
              </button>
              <button
                onClick={openCreateModal}
                className="px-3.5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {tab === 'customers' ? '新增客户' : '新增供应商'}
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'customers' ? (
        <div className="kingdee-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>编码 / 客户名称</th>
                  <th>客户等级</th>
                  <th>区域</th>
                  <th>联系人 / 电话</th>
                  <th>授信额度</th>
                  <th>当前应收欠款</th>
                  <th>额度占用率</th>
                  <th>负责业务员</th>
                  {activeCustomFields.map((f) => (
                    <th key={f.id}>{f.label}</th>
                  ))}
                  {canWrite && <th className="text-right">操作</th>}
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => {
                  const ratio = c.creditLimit > 0 ? c.receivable / c.creditLimit : 0;
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="font-medium text-slate-800">{c.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{c.code}</div>
                      </td>
                      <td>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-medium">
                          {c.tier}
                        </span>
                      </td>
                      <td className="text-xs">{c.region}</td>
                      <td className="text-xs">
                        <div>{c.contact}</div>
                        <div className="text-slate-400">{c.phone}</div>
                      </td>
                      <td className="text-slate-600">{formatCurrency(c.creditLimit)}</td>
                      <td className="font-semibold text-amber-600">
                        {formatCurrency(c.receivable)}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                ratio > 0.3 ? 'bg-amber-500' : 'bg-[#165DFF]'
                              }`}
                              style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-600">{formatPercent(ratio)}</span>
                        </div>
                      </td>
                      <td className="text-xs">{c.salesperson}</td>
                      {activeCustomFields.map((f) => (
                        <td key={f.id} className="text-xs text-slate-600">
                          {c.customFields?.[f.key] ?? '-'}
                        </td>
                      ))}
                      {canWrite && (
                        <td className="text-right">
                          <button
                            onClick={() => openEditCustomer(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#165DFF] hover:bg-blue-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            编辑
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="kingdee-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>编码 / 供应商名称</th>
                  <th>主营品类</th>
                  <th>联系人 / 电话</th>
                  <th>结算账期</th>
                  <th>当前应付余额</th>
                  {canWrite && <th className="text-right">操作</th>}
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-medium text-slate-800">{s.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{s.code}</div>
                    </td>
                    <td>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs">
                        {s.category}
                      </span>
                    </td>
                    <td className="text-xs">
                      <div>{s.contact}</div>
                      <div className="text-slate-400">{s.phone}</div>
                    </td>
                    <td className="text-xs text-slate-600">{s.settlementTerms}</td>
                    <td className="font-semibold text-rose-600">{formatCurrency(s.payable)}</td>
                    {canWrite && (
                      <td className="text-right">
                        <button
                          onClick={() => openEditSupplier(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#165DFF] hover:bg-blue-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          编辑
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnimatedModal
        open={showModal}
        onClose={closeModal}
        maxWidthClass="max-w-md"
        panelClassName="max-h-[90vh] flex flex-col"
      >
        <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh]">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="font-bold text-slate-900">
              {editingId
                ? tab === 'customers'
                  ? '编辑批发客户档案'
                  : '编辑品牌供应商档案'
                : tab === 'customers'
                ? '新增批发客户'
                : '新增品牌供应商'}
            </h3>
            <button type="button" onClick={closeModal}>
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>
          <div className="p-6 space-y-3.5 overflow-y-auto">
            {formError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {formError}
              </div>
            )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">单位名称 *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              {tab === 'customers' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">客户类型</label>
                    <select
                      value={tier}
                      onChange={(e) => setTier(e.target.value as CustomerTier)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    >
                      {Array.from(new Set([...partnerTypes.customerTypes, tier].filter(Boolean))).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">授信额度</label>
                    <input
                      type="number"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">联系人</label>
                  <input
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">联系电话</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              {tab === 'customers' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">所属区域</label>
                      <input
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">负责业务员</label>
                      <input
                        value={salesperson}
                        onChange={(e) => setSalesperson(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                      />
                    </div>
                  </div>
                  <CustomFieldsInputs
                    fields={activeCustomFields}
                    values={customValues}
                    onChange={setCustomValues}
                  />
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">供应商类型</label>
                    <select
                      value={supCategory}
                      onChange={(e) => setSupCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    >
                      {Array.from(
                        new Set([...partnerTypes.supplierTypes, supCategory].filter(Boolean))
                      ).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">结算账期</label>
                    <input
                      value={settlementTerms}
                      onChange={(e) => setSettlementTerms(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700"
              >
                {editingId ? '保存修改' : '保存档案'}
              </button>
            </div>
          </form>
      </AnimatedModal>
      <CustomFieldsModal
        open={showCFModal}
        entity="customer"
        onClose={() => setShowCFModal(false)}
      />

      {/* Dynamic Partner Types Manager Modal */}
      <AnimatedModal
        open={showTypeModal}
        onClose={() => setShowTypeModal(false)}
        maxWidthClass="max-w-lg"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <Tag className="w-4 h-4 text-[#165DFF]" />
            管理{tab === 'customers' ? '客户类型' : '供应商类型'}
          </h3>
          <button type="button" onClick={() => setShowTypeModal(false)}>
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          {typeError && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {typeError}
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newTypeName.trim()) return;
              setTypeError('');
              const res = await addPartnerType(
                tab === 'customers' ? 'customer' : 'supplier',
                newTypeName.trim()
              );
              if (!res.ok) {
                setTypeError(res.error || '添加失败');
                return;
              }
              setNewTypeName('');
            }}
            className="flex items-center gap-2"
          >
            <input
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              maxLength={24}
              placeholder={
                tab === 'customers'
                  ? '输入新客户类型，如：零售客户、校园渠道、直播电商'
                  : '输入新供应商类型，如：零售供应商、渠道供应商、源头工厂'
              }
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 shrink-0"
            >
              添加类型
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {(tab === 'customers' ? partnerTypes.customerTypes : partnerTypes.supplierTypes).map(
              (t) => {
                const isDefault = (
                  tab === 'customers'
                    ? ['KA大客户', '零食连锁', '便利商超', '社区团购']
                    : ['综合零食', '辣条豆干厂', '坚果炒货厂', '膨化饮品厂']
                ).includes(t);
                return (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {t}
                    {isDefault ? (
                      <span className="text-[10px] text-slate-400">内置</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          setTypeError('');
                          const res = await deletePartnerType(
                            tab === 'customers' ? 'customer' : 'supplier',
                            t
                          );
                          if (!res.ok) setTypeError(res.error || '删除失败');
                        }}
                        className="text-slate-400 hover:text-rose-600"
                        title="删除自定义类型"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                );
              }
            )}
          </div>
        </div>
      </AnimatedModal>
    </div>
  );
};
