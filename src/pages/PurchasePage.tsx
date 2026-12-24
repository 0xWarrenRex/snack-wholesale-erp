import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, X, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { exportToCSV, formatCurrency, TODAY_STR } from '../utils/format';
import { CustomFieldsModal } from '../components/CustomFieldsModal';
import { CustomFieldsInputs } from '../components/CustomFieldsInputs';

export const PurchasePage: React.FC = () => {
  const { purchaseOrders, suppliers, products, warehouses, customFieldDefs, addPurchaseOrder, can } = useERP();
  const canWrite = can('purchase', 'write');
  const canExport = can('purchase', 'export');
  const canManageCF = can('custom_fields', 'write');
  const activeCustomFields = customFieldDefs.filter((f) => f.entity === 'purchase' && f.enabled);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showCFModal, setShowCFModal] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, string | number>>({});

  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || '');
  const [date, setDate] = useState(TODAY_STR);
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [batchNo, setBatchNo] = useState('SNK20261222');
  const [prodDate, setProdDate] = useState('2026-12-10');
  const [qtyPacks, setQtyPacks] = useState(100);
  const [unitPrice, setUnitPrice] = useState(products[0]?.purchasePrice || 50);
  const [paidAmount, setPaidAmount] = useState(0);
  const [remark, setRemark] = useState('');

  const filtered = useMemo(() => {
    return purchaseOrders.filter((o) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const sup = suppliers.find((s) => s.id === o.supplierId);
      return (
        o.docNo.toLowerCase().includes(q) ||
        (sup?.name.toLowerCase().includes(q) ?? false) ||
        o.remark.toLowerCase().includes(q)
      );
    });
  }, [purchaseOrders, search, suppliers]);

  const totalAmount = qtyPacks * unitPrice;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const paymentStatus =
      paidAmount >= totalAmount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    addPurchaseOrder({
      type: 'purchase',
      date,
      supplierId,
      warehouseId,
      buyer: '陈明',
      status: 'audited',
      paymentStatus,
      items: [{ productId, batchNo, prodDate, qtyPacks, unitPrice, amount: totalAmount }],
      totalAmount,
      paidAmount,
      remark,
      customFields: customValues,
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">采购入库管理</h2>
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
              onClick={() => {
                const p = products[0];
                if (p) {
                  setProductId(p.id);
                  setUnitPrice(p.purchasePrice);
                }
                setBatchNo(`CG${TODAY_STR.replace(/-/g, '')}`);
                setCustomValues({});
                setShowModal(true);
              }}
              className="px-4 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              新建采购入库单
            </button>
          )}
        </div>
      </div>

      <div className="kingdee-card overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索采购单号 / 供应商..."
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF] w-64"
            />
          </div>
          {canExport && (
            <button
              onClick={() =>
                exportToCSV(
                  `采购入库单_${TODAY_STR}.csv`,
                  ['单号', '日期', '供应商', '入库仓', '总金额', '已付金额', '状态', '备注'],
                  filtered.map((o) => [
                    o.docNo,
                    o.date,
                    suppliers.find((s) => s.id === o.supplierId)?.name || '',
                    warehouses.find((w) => w.id === o.warehouseId)?.name || '',
                    o.totalAmount,
                    o.paidAmount,
                    o.paymentStatus,
                    o.remark,
                  ])
                )
              }
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              导出 CSV
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>采购单号</th>
                <th>入库日期</th>
                <th>供应商名称</th>
                <th>入库仓库</th>
                <th>采购商品与批次</th>
                <th>采购金额</th>
                <th>已付金额</th>
                <th>付款状态</th>
                <th>采购员</th>
                {activeCustomFields.map((f) => (
                  <th key={f.id}>{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const sup = suppliers.find((s) => s.id === o.supplierId);
                const wh = warehouses.find((w) => w.id === o.warehouseId);
                const firstProd = products.find((p) => p.id === o.items[0]?.productId);
                return (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-medium text-slate-800">{o.docNo}</td>
                    <td className="text-xs text-slate-500">{o.date}</td>
                    <td className="font-medium text-slate-800">{sup?.name}</td>
                    <td className="text-xs">{wh?.name}</td>
                    <td className="text-xs text-slate-600">
                      {firstProd?.name} ({o.items[0]?.batchNo})
                      {o.items.length > 1 ? ` 等 ${o.items.length} 项` : ''}
                    </td>
                    <td className="font-semibold text-slate-900">{formatCurrency(o.totalAmount)}</td>
                    <td className="text-slate-600">{formatCurrency(o.paidAmount)}</td>
                    <td>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          o.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : o.paymentStatus === 'partial'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {o.paymentStatus === 'paid'
                          ? '已付清'
                          : o.paymentStatus === 'partial'
                          ? '部分付款'
                          : '未付款'}
                      </span>
                    </td>
                    <td className="text-xs text-slate-600">{o.buyer}</td>
                    {activeCustomFields.map((f) => (
                      <td key={f.id} className="text-xs text-slate-600">
                        {o.customFields?.[f.key] ?? '-'}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900">新建采购入库单</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">供应商</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">入库仓库</label>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  {warehouses.filter((w) => w.status !== 'inactive').map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">采购零食商品</label>
                <select
                  value={productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setProductId(e.target.value);
                    if (p) setUnitPrice(p.purchasePrice);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.spec} · 保质期{p.shelfLifeDays}天)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">生产批次号</label>
                <input
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  生产日期 (系统自动推算到期日)
                </label>
                <input
                  type="date"
                  value={prodDate}
                  onChange={(e) => setProdDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">入库箱数</label>
                <input
                  type="number"
                  min={1}
                  value={qtyPacks}
                  onChange={(e) => setQtyPacks(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">采购单价 (元/箱)</label>
                <input
                  type="number"
                  step="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">本次实付金额 (元)</label>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">单据日期 / 备注</label>
                <input
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="例如：年货节紧急补货"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div className="sm:col-span-2">
                <CustomFieldsInputs
                  fields={activeCustomFields}
                  values={customValues}
                  onChange={setCustomValues}
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="text-sm">
                采购总额：<strong className="text-lg text-[#165DFF]">{formatCurrency(totalAmount)}</strong>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  确认入库
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      <CustomFieldsModal
        open={showCFModal}
        entity="purchase"
        onClose={() => setShowCFModal(false)}
      />
    </div>
  );
};
