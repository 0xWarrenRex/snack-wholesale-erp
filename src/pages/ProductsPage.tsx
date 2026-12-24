import React, { useMemo, useState } from 'react';
import { Plus, Search, X, SlidersHorizontal, Edit3 } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { Product, SnackCategory } from '../types/erp';
import { formatCurrency } from '../utils/format';
import { CustomFieldsModal } from '../components/CustomFieldsModal';
import { CustomFieldsInputs } from '../components/CustomFieldsInputs';
import { AnimatedModal } from '../components/MotionPrimitives';

const CATEGORIES: SnackCategory[] = [
  '辣条豆干',
  '坚果炒货',
  '膨化薯片',
  '饼干糕点',
  '饮料冲调',
  '糖果果冻',
  '肉脯卤味',
];

export const ProductsPage: React.FC = () => {
  const {
    products,
    batches,
    customFieldDefs,
    addProduct,
    updateProduct,
    acquireLock,
    releaseLock,
    can,
  } = useERP();
  const canWrite = can('products', 'write');
  const canManageCF = can('custom_fields', 'write');
  const activeCustomFields = customFieldDefs.filter((f) => f.entity === 'product' && f.enabled);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [showCFModal, setShowCFModal] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, string | number>>({});

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState<SnackCategory>('辣条豆干');
  const [spec, setSpec] = useState('100g*20包/箱');
  const [packRatio, setPackRatio] = useState(20);
  const [shelfLifeDays, setShelfLifeDays] = useState(180);
  const [minStock, setMinStock] = useState(50);
  const [purchasePrice, setPurchasePrice] = useState(60);
  const [wholesalePriceA, setWholesalePriceA] = useState(75);
  const [wholesalePriceB, setWholesalePriceB] = useState(82);
  const [wholesalePriceC, setWholesalePriceC] = useState(88);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.barcode.includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormError('');
    setName('');
    setBrand('');
    setBarcode('');
    setCategory('辣条豆干');
    setSpec('100g*20包/箱');
    setPackRatio(20);
    setShelfLifeDays(180);
    setMinStock(50);
    setPurchasePrice(60);
    setWholesalePriceA(75);
    setWholesalePriceB(82);
    setWholesalePriceC(88);
    setStatus('active');
    setCustomValues({});
    setShowModal(true);
  };

  const openEditModal = async (p: Product) => {
    const lockRes = await acquireLock(`product:${p.id}`);
    if (!lockRes.ok) return;
    setEditingId(p.id);
    setFormError('');
    setName(p.name);
    setBrand(p.brand);
    setBarcode(p.barcode);
    setCategory(p.category);
    setSpec(p.spec);
    setPackRatio(p.packRatio);
    setShelfLifeDays(p.shelfLifeDays);
    setMinStock(p.minStock);
    setPurchasePrice(p.purchasePrice);
    setWholesalePriceA(p.wholesalePriceA);
    setWholesalePriceB(p.wholesalePriceB);
    setWholesalePriceC(p.wholesalePriceC);
    setStatus(p.status);
    setCustomValues({ ...(p.customFields || {}) });
    setShowModal(true);
  };

  const closeModal = async () => {
    if (editingId) {
      await releaseLock(`product:${editingId}`);
    }
    setShowModal(false);
    setEditingId(null);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (editingId) {
      const res = await updateProduct(editingId, {
        name,
        brand,
        barcode,
        category,
        spec,
        packRatio,
        shelfLifeDays,
        minStock,
        purchasePrice,
        wholesalePriceA,
        wholesalePriceB,
        wholesalePriceC,
        status,
        customFields: customValues,
      });
      if (!res.ok) {
        setFormError(res.error || '修改商品失败');
        return;
      }
      await closeModal();
      return;
    }
    await addProduct({
      sku: `SNK-${Date.now().toString().slice(-5)}`,
      barcode: barcode.trim() || `69${Date.now().toString().slice(-11)}`,
      name,
      brand,
      category,
      spec,
      baseUnit: '包',
      packUnit: '箱',
      packRatio,
      shelfLifeDays,
      alertDays: 45,
      purchasePrice,
      wholesalePriceA,
      wholesalePriceB,
      wholesalePriceC,
      retailPrice: Math.round(wholesalePriceC * 1.2),
      minStock,
      maxStock: 400,
      status: 'active',
      customFields: customValues,
    });
    await closeModal();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">零食商品价目表</h2>
        <div className="flex items-center gap-2">
          {canManageCF && (
            <button
              onClick={() => setShowCFModal(true)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#165DFF]" />
              自定义字段
            </button>
          )}
          {canWrite && (
            <button
              onClick={openCreateModal}
              className="px-4 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              新增零食商品
            </button>
          )}
        </div>
      </div>

      <div className="kingdee-card overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜名称 / SKU / 条码 / 品牌..."
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF] w-64"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="all">全部分类</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>商品名称 / 编码</th>
                <th>品类 / 品牌</th>
                <th>规格与换算</th>
                <th>保质期</th>
                <th>参考进价</th>
                <th>KA大客户价</th>
                <th>连锁/商超价</th>
                <th>团购/散批价</th>
                <th>在库总箱数</th>
                {activeCustomFields.map((f) => (
                  <th key={f.id}>{f.label}</th>
                ))}
                {canWrite && <th className="text-right">操作</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const totalPacks = batches
                  .filter((b) => b.productId === p.id)
                  .reduce((s, b) => s + b.qtyPacks, 0);
                const isLow = totalPacks < p.minStock;
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="font-medium text-slate-800">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {p.sku} · {p.barcode}
                      </div>
                    </td>
                    <td>
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-medium">
                        {p.category}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-0.5">{p.brand}</div>
                    </td>
                    <td className="text-xs">
                      <div>{p.spec}</div>
                      <div className="text-slate-400">
                        1{p.packUnit} = {p.packRatio}
                        {p.baseUnit}
                      </div>
                    </td>
                    <td className="text-xs text-slate-600">{p.shelfLifeDays} 天</td>
                    <td className="text-slate-600">{formatCurrency(p.purchasePrice)}</td>
                    <td className="font-medium text-slate-900">{formatCurrency(p.wholesalePriceA)}</td>
                    <td className="font-medium text-slate-900">{formatCurrency(p.wholesalePriceB)}</td>
                    <td className="font-medium text-slate-900">{formatCurrency(p.wholesalePriceC)}</td>
                    <td>
                      <span
                        className={`font-semibold ${
                          isLow ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {totalPacks} {p.packUnit}
                      </span>
                      {isLow && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                          低于下限
                        </span>
                      )}
                    </td>
                    {activeCustomFields.map((f) => (
                      <td key={f.id} className="text-xs text-slate-600">
                        {p.customFields?.[f.key] ?? '-'}
                      </td>
                    ))}
                    {canWrite && (
                      <td className="text-right">
                        <button
                          onClick={() => openEditModal(p)}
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

      <AnimatedModal
        open={showModal}
        onClose={closeModal}
        maxWidthClass="max-w-lg"
        panelClassName="max-h-[90vh] flex flex-col"
      >
        <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh]">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="font-bold text-slate-900">
              {editingId ? '编辑零食商品档案' : '新增零食商品档案'}
            </h3>
            <button type="button" onClick={closeModal}>
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>
          <div className="p-6 grid grid-cols-2 gap-3.5 overflow-y-auto">
            {formError && (
              <div className="col-span-2 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {formError}
              </div>
            )}
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">商品名称 *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="例如：卫龙亲嘴烧 22g"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">品牌 *</label>
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  required
                  placeholder="例如：卫龙"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">零食分类</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SnackCategory)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">包装规格</label>
                <input
                  value={spec}
                  onChange={(e) => setSpec(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">整箱换算 (包/箱)</label>
                <input
                  type="number"
                  value={packRatio}
                  onChange={(e) => setPackRatio(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">保质期 (天)</label>
                <input
                  type="number"
                  value={shelfLifeDays}
                  onChange={(e) => setShelfLifeDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">参考进价 (元/箱)</label>
                <input
                  type="number"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">KA大客户价</label>
                <input
                  type="number"
                  value={wholesalePriceA}
                  onChange={(e) => setWholesalePriceA(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">连锁/商超价</label>
                <input
                  type="number"
                  value={wholesalePriceB}
                  onChange={(e) => setWholesalePriceB(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">团购/散批价</label>
                <input
                  type="number"
                  value={wholesalePriceC}
                  onChange={(e) => setWholesalePriceC(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">安全库存下限 (箱)</label>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div className="col-span-2">
                <CustomFieldsInputs
                  fields={activeCustomFields}
                  values={customValues}
                  onChange={setCustomValues}
                />
              </div>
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
                {editingId ? '保存修改' : '保存商品'}
              </button>
            </div>
          </form>
      </AnimatedModal>
      <CustomFieldsModal
        open={showCFModal}
        entity="product"
        onClose={() => setShowCFModal(false)}
      />
    </div>
  );
};
