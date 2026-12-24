import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, X, Trash2, CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { CustomerTier, SalesOrderItem } from '../types/erp';
import { exportToCSV, formatCurrency, formatPercent, TODAY_STR } from '../utils/format';
import { CustomFieldsModal } from '../components/CustomFieldsModal';
import { CustomFieldsInputs } from '../components/CustomFieldsInputs';

function getTierPrice(
  tier: CustomerTier,
  prod: { wholesalePriceA: number; wholesalePriceB: number; wholesalePriceC: number }
): number {
  if (tier === 'KA大客户') return prod.wholesalePriceA;
  if (tier === '零食连锁' || tier === '便利商超') return prod.wholesalePriceB;
  return prod.wholesalePriceC;
}

export const SalesPage: React.FC = () => {
  const { salesOrders, customers, products, warehouses, batches, customFieldDefs, addSalesOrder, can } = useERP();
  const canWrite = can('sales', 'write');
  const canExport = can('sales', 'export');
  const canManageCF = can('custom_fields', 'write');
  const activeCustomFields = customFieldDefs.filter((f) => f.entity === 'sales' && f.enabled);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'return'>('all');
  const [showModal, setShowModal] = useState(false);
  const [showCFModal, setShowCFModal] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, string | number>>({});

  // New Order Form State
  const [orderType, setOrderType] = useState<'sale' | 'return'>('sale');
  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || '');
  const [date, setDate] = useState(TODAY_STR);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [remark, setRemark] = useState('');
  const [draftItems, setDraftItems] = useState<
    { productId: string; batchNo: string; unitMode: 'pack' | 'base'; qty: number; unitPrice: number }[]
  >([]);

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const openNewOrder = (type: 'sale' | 'return') => {
    setOrderType(type);
    const defaultCust = customers[0];
    const defaultProd = products[0];
    setCustomerId(defaultCust?.id || '');
    setWarehouseId(warehouses[0]?.id || '');
    setDate(TODAY_STR);
    setDiscountAmount(0);
    setPaidAmount(0);
    setRemark('');
    setCustomValues({});
    if (defaultCust && defaultProd) {
      const fefoBatch = batches
        .filter((b) => b.productId === defaultProd.id && b.qtyPacks > 0)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
      setDraftItems([
        {
          productId: defaultProd.id,
          batchNo: fefoBatch?.batchNo || 'DEFAULT',
          unitMode: 'pack',
          qty: 20,
          unitPrice: getTierPrice(defaultCust.tier, defaultProd),
        },
      ]);
    }
    setShowModal(true);
  };

  const handleAddRow = () => {
    const prod = products[draftItems.length % products.length];
    const cust = customers.find((c) => c.id === customerId) || customers[0];
    const fefoBatch = batches
      .filter((b) => b.productId === prod.id && b.qtyPacks > 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
    setDraftItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        batchNo: fefoBatch?.batchNo || 'DEFAULT',
        unitMode: 'pack',
        qty: 10,
        unitPrice: cust ? getTierPrice(cust.tier, prod) : prod.wholesalePriceB,
      },
    ]);
  };

  const handleRowChange = (
    idx: number,
    patch: Partial<{ productId: string; batchNo: string; unitMode: 'pack' | 'base'; qty: number; unitPrice: number }>
  ) => {
    setDraftItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        const prod = products.find((p) => p.id === next.productId);
        if (prod && (patch.productId || patch.unitMode)) {
          const basePackPrice = selectedCustomer
            ? getTierPrice(selectedCustomer.tier, prod)
            : prod.wholesalePriceB;
          next.unitPrice =
            next.unitMode === 'pack'
              ? basePackPrice
              : Number((basePackPrice / prod.packRatio).toFixed(2));
          if (patch.productId) {
            const fefoBatch = batches
              .filter((b) => b.productId === prod.id && b.qtyPacks > 0)
              .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
            next.batchNo = fefoBatch?.batchNo || 'DEFAULT';
          }
        }
        return next;
      })
    );
  };

  const computedTotals = useMemo(() => {
    let totalAmount = 0;
    let totalCost = 0;
    const items: SalesOrderItem[] = draftItems.map((row) => {
      const prod = products.find((p) => p.id === row.productId);
      const packCost = prod?.purchasePrice || 0;
      const unitCost =
        row.unitMode === 'pack' ? packCost : packCost / (prod?.packRatio || 1);
      const amount = Number((row.qty * row.unitPrice).toFixed(2));
      const cost = Number((row.qty * unitCost).toFixed(2));
      totalAmount += amount;
      totalCost += cost;
      return {
        productId: row.productId,
        batchNo: row.batchNo,
        unitMode: row.unitMode,
        qty: row.qty,
        unitPrice: row.unitPrice,
        costPrice: Number(unitCost.toFixed(2)),
        amount,
        profit: Number((amount - cost).toFixed(2)),
      };
    });
    const netAmount = Math.max(0, totalAmount - discountAmount);
    const grossProfit = Number((netAmount - totalCost).toFixed(2));
    return { items, totalAmount, totalCost, netAmount, grossProfit };
  }, [draftItems, discountAmount, products]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || computedTotals.items.length === 0) return;
    const paymentStatus =
      paidAmount >= computedTotals.netAmount
        ? 'paid'
        : paidAmount > 0
        ? 'partial'
        : 'unpaid';
    addSalesOrder({
      type: orderType,
      date,
      customerId,
      warehouseId,
      salesperson: selectedCustomer?.salesperson || '林晓峰',
      status: 'audited',
      paymentStatus,
      items: computedTotals.items,
      totalAmount: computedTotals.totalAmount,
      discountAmount,
      netAmount: computedTotals.netAmount,
      paidAmount,
      totalCost: computedTotals.totalCost,
      grossProfit: computedTotals.grossProfit,
      remark,
      customFields: customValues,
    });
    setShowModal(false);
  };

  const filteredOrders = useMemo(() => {
    return salesOrders.filter((o) => {
      if (typeFilter !== 'all' && o.type !== typeFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const cust = customers.find((c) => c.id === o.customerId);
      return (
        o.docNo.toLowerCase().includes(q) ||
        (cust?.name.toLowerCase().includes(q) ?? false) ||
        o.salesperson.toLowerCase().includes(q) ||
        o.remark.toLowerCase().includes(q)
      );
    });
  }, [salesOrders, typeFilter, search, customers]);

  const handleExport = () => {
    exportToCSV(
      `销售出库单_${TODAY_STR}.csv`,
      [
        '单据编号', '类型', '日期', '客户', '出库仓', '业务员', '净销售额', '已收金额', '毛利额', '结算状态', '备注',
        ...activeCustomFields.map((f) => f.label),
      ],
      filteredOrders.map((o) => {
        const c = customers.find((x) => x.id === o.customerId);
        const w = warehouses.find((x) => x.id === o.warehouseId);
        return [
          o.docNo,
          o.type === 'sale' ? '销售出库' : '销售退货',
          o.date,
          c?.name || '',
          w?.name || '',
          o.salesperson,
          o.netAmount,
          o.paidAmount,
          o.grossProfit,
          o.paymentStatus === 'paid' ? '已结清' : o.paymentStatus === 'partial' ? '部分收款' : '未收款',
          o.remark,
          ...activeCustomFields.map((f) => o.customFields?.[f.key] ?? ''),
        ];
      })
    );
  };

  const summary = useMemo(() => {
    const valid = filteredOrders.filter((o) => o.type === 'sale');
    const net = valid.reduce((s, o) => s + o.netAmount, 0);
    const profit = valid.reduce((s, o) => s + o.grossProfit, 0);
    const unpaid = valid.reduce((s, o) => s + Math.max(0, o.netAmount - o.paidAmount), 0);
    return { count: filteredOrders.length, net, profit, unpaid };
  }, [filteredOrders]);

  return (
    <div className="space-y-4">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">批发销售管理</h2>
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
            <>
              <button
                onClick={() => openNewOrder('return')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4 text-rose-500" />
                销售退货
              </button>
              <button
                onClick={() => openNewOrder('sale')}
                className="px-4 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                新建批发开单
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kingdee-card p-3.5">
          <div className="text-xs text-slate-500">单据总数</div>
          <div className="text-xl font-bold text-slate-900 mt-1">{summary.count} 单</div>
        </div>
        <div className="kingdee-card p-3.5">
          <div className="text-xs text-slate-500">销售净额合计</div>
          <div className="text-xl font-bold text-[#165DFF] mt-1">{formatCurrency(summary.net)}</div>
        </div>
        <div className="kingdee-card p-3.5">
          <div className="text-xs text-slate-500">毛利总额 (毛利率)</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">
            {formatCurrency(summary.profit)}{' '}
            <span className="text-xs font-medium">
              ({formatPercent(summary.profit / (summary.net || 1))})
            </span>
          </div>
        </div>
        <div className="kingdee-card p-3.5">
          <div className="text-xs text-slate-500">未结应收余额</div>
          <div className="text-xl font-bold text-amber-600 mt-1">{formatCurrency(summary.unpaid)}</div>
        </div>
      </div>

      {/* Filter Bar & Table */}
      <div className="kingdee-card overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜单号 / 客户名称 / 业务员..."
                className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF] w-64"
              />
            </div>
            <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs">
              {[
                { key: 'all', label: '全部单据' },
                { key: 'sale', label: '销售出库' },
                { key: 'return', label: '销售退货' },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTypeFilter(t.key as 'all' | 'sale' | 'return')}
                  className={`px-3 py-1.5 font-medium ${
                    typeFilter === t.key
                      ? 'bg-[#165DFF] text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {canExport && (
            <button
              onClick={handleExport}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              导出 Excel (CSV)
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>单据编号</th>
                <th>日期</th>
                <th>客户名称</th>
                <th>出库仓库</th>
                <th>商品明细</th>
                <th>净销售额</th>
                <th>毛利额</th>
                <th>结算状态</th>
                <th>业务员</th>
                {activeCustomFields.map((f) => (
                  <th key={f.id}>{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => {
                const cust = customers.find((c) => c.id === o.customerId);
                const wh = warehouses.find((w) => w.id === o.warehouseId);
                const firstProd = products.find((p) => p.id === o.items[0]?.productId);
                return (
                  <tr key={o.id}>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                            o.type === 'sale'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {o.type === 'sale' ? '出库' : '退货'}
                        </span>
                        <span className="font-mono text-xs font-medium text-slate-800">
                          {o.docNo}
                        </span>
                      </div>
                    </td>
                    <td className="text-xs text-slate-500">{o.date}</td>
                    <td>
                      <div className="font-medium text-slate-800">{cust?.name}</div>
                      <div className="text-[11px] text-slate-400">{cust?.tier}</div>
                    </td>
                    <td className="text-xs">{wh?.name}</td>
                    <td className="text-xs text-slate-600 max-w-[200px] truncate">
                      {firstProd?.name}
                      {o.items.length > 1 ? ` 等 ${o.items.length} 项` : ''}
                    </td>
                    <td className="font-semibold text-slate-900">
                      {o.type === 'return' ? '-' : ''}
                      {formatCurrency(o.netAmount)}
                    </td>
                    <td className="text-emerald-600 font-medium">
                      {formatCurrency(o.grossProfit)}
                    </td>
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
                          ? '已结清'
                          : o.paymentStatus === 'partial'
                          ? '部分收款'
                          : '未收款'}
                      </span>
                    </td>
                    <td className="text-xs text-slate-600">{o.salesperson}</td>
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

      {/* Create Order Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-slate-900">
                  {orderType === 'sale' ? '新建批发销售出库单' : '新建销售退货单'}
                </h3>
                <p className="text-xs text-slate-500">
                  选择客户后自动带出对应等级批发价，默认优先推荐最早到期批次 (FEFO)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    批发客户 *
                  </label>
                  <select
                    value={customerId}
                    onChange={(e) => {
                      const nextCid = e.target.value;
                      setCustomerId(nextCid);
                      const nextCust = customers.find((c) => c.id === nextCid);
                      if (nextCust) {
                        setDraftItems((prev) =>
                          prev.map((row) => {
                            const prod = products.find((p) => p.id === row.productId);
                            if (!prod) return row;
                            const packPrice = getTierPrice(nextCust.tier, prod);
                            return {
                              ...row,
                              unitPrice:
                                row.unitMode === 'pack'
                                  ? packPrice
                                  : Number((packPrice / prod.packRatio).toFixed(2)),
                            };
                          })
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.tier})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    出库仓库 *
                  </label>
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
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    单据日期 *
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">商品明细行</span>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="text-xs font-medium text-[#165DFF] hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加商品行
                  </button>
                </div>
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left">零食商品</th>
                        <th className="px-3 py-2 text-left">出库批次 (FEFO)</th>
                        <th className="px-3 py-2 text-left">单位</th>
                        <th className="px-3 py-2 text-left">数量</th>
                        <th className="px-3 py-2 text-left">单价(元)</th>
                        <th className="px-3 py-2 text-right">小计</th>
                        <th className="px-2 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {draftItems.map((row, idx) => {
                        const prod = products.find((p) => p.id === row.productId);
                        const prodBatches = batches.filter((b) => b.productId === row.productId);
                        return (
                          <tr key={idx}>
                            <td className="p-2">
                              <select
                                value={row.productId}
                                onChange={(e) => handleRowChange(idx, { productId: e.target.value })}
                                className="w-48 px-2 py-1.5 text-xs rounded border border-slate-200"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2">
                              <select
                                value={row.batchNo}
                                onChange={(e) => handleRowChange(idx, { batchNo: e.target.value })}
                                className="w-36 px-2 py-1.5 text-xs rounded border border-slate-200 font-mono"
                              >
                                {prodBatches.length === 0 && (
                                  <option value="DEFAULT">默认批次</option>
                                )}
                                {prodBatches.map((b) => (
                                  <option key={b.id} value={b.batchNo}>
                                    {b.batchNo} (余{b.qtyPacks}箱)
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2">
                              <select
                                value={row.unitMode}
                                onChange={(e) =>
                                  handleRowChange(idx, {
                                    unitMode: e.target.value as 'pack' | 'base',
                                  })
                                }
                                className="px-2 py-1.5 text-xs rounded border border-slate-200"
                              >
                                <option value="pack">{prod?.packUnit || '箱'} (整箱)</option>
                                <option value="base">{prod?.baseUnit || '包'} (拆零)</option>
                              </select>
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={1}
                                value={row.qty}
                                onChange={(e) =>
                                  handleRowChange(idx, { qty: Math.max(1, Number(e.target.value)) })
                                }
                                className="w-20 px-2 py-1.5 text-xs rounded border border-slate-200"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                step="0.01"
                                value={row.unitPrice}
                                onChange={(e) =>
                                  handleRowChange(idx, { unitPrice: Number(e.target.value) })
                                }
                                className="w-24 px-2 py-1.5 text-xs rounded border border-slate-200"
                              />
                            </td>
                            <td className="p-2 text-right font-semibold text-slate-800">
                              {formatCurrency(row.qty * row.unitPrice)}
                            </td>
                            <td className="p-2 text-center">
                              {draftItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="text-slate-400 hover:text-rose-500"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Settlement */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    整单优惠/抹零 (元)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    本次实收金额 (元)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">备注</label>
                  <input
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="物流车次 / 账期说明..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <CustomFieldsInputs
                fields={activeCustomFields}
                values={customValues}
                onChange={setCustomValues}
              />
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-5 text-sm">
                <span>
                  应收净额：
                  <strong className="text-lg text-[#165DFF]">
                    {formatCurrency(computedTotals.netAmount)}
                  </strong>
                </span>
                <span className="text-xs text-emerald-600">
                  预计毛利：{formatCurrency(computedTotals.grossProfit)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  审核并立即出库
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      <CustomFieldsModal
        open={showCFModal}
        entity="sales"
        onClose={() => setShowCFModal(false)}
      />
    </div>
  );
};
