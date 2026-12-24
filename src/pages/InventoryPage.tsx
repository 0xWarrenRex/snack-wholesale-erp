import React, { useMemo, useState } from 'react';
import {
  Search,
  PackageOpen,
  ArrowLeftRight,
  ClipboardCheck,
  AlertTriangle,
  History,
  Layers,
  Building2,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { daysBetween, formatCurrency, TODAY_STR } from '../utils/format';
import { WarehouseManagerPanel } from '../components/WarehouseManagerPanel';

export const InventoryPage: React.FC = () => {
  const {
    batches,
    products,
    warehouses,
    movements,
    unpackBatch,
    transferBatch,
    adjustBatchStock,
    acquireLock,
    releaseLock,
    can,
  } = useERP();
  const canWrite = can('inventory', 'write');
  const [tab, setTab] = useState<'batches' | 'movements' | 'warehouses'>('batches');
  const [warehouseFilter, setWarehouseFilter] = useState('all');
  const [onlyExpiring, setOnlyExpiring] = useState(false);
  const [search, setSearch] = useState('');

  // Quick Action Modal
  const [actionModal, setActionModal] = useState<{
    type: 'unpack' | 'transfer' | 'adjust';
    batchId: string;
  } | null>(null);
  const [actionPacks, setActionPacks] = useState(1);
  const [actionLoose, setActionLoose] = useState(0);
  const [targetWhId, setTargetWhId] = useState(warehouses[1]?.id || warehouses[0]?.id || '');
  const [adjustReason, setAdjustReason] = useState('月度实物盘点盈亏');

  const enrichedBatches = useMemo(() => {
    return batches
      .map((b) => {
        const prod = products.find((p) => p.id === b.productId);
        const wh = warehouses.find((w) => w.id === b.warehouseId);
        const daysLeft = daysBetween(TODAY_STR, b.expiryDate);
        const isExpiring = prod ? daysLeft <= prod.alertDays : false;
        const stockValue =
          b.qtyPacks * b.unitCost +
          (prod ? (b.qtyLoose / prod.packRatio) * b.unitCost : 0);
        return { batch: b, prod, wh, daysLeft, isExpiring, stockValue };
      })
      .filter((x) => {
        if (warehouseFilter !== 'all' && x.batch.warehouseId !== warehouseFilter) return false;
        if (onlyExpiring && !x.isExpiring) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            (x.prod?.name.toLowerCase().includes(q) ?? false) ||
            x.batch.batchNo.toLowerCase().includes(q) ||
            (x.prod?.category.toLowerCase().includes(q) ?? false)
          );
        }
        return true;
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [batches, products, warehouses, warehouseFilter, onlyExpiring, search]);

  const activeBatchInfo = actionModal
    ? enrichedBatches.find((x) => x.batch.id === actionModal.batchId)
    : null;

  const openBatchAction = async (
    type: 'unpack' | 'transfer' | 'adjust',
    batchId: string,
    setup: () => void
  ) => {
    const lockRes = await acquireLock(`batch:${batchId}`);
    if (!lockRes.ok) return;
    setup();
    setActionModal({ type, batchId });
  };

  const closeBatchAction = async () => {
    if (actionModal) {
      await releaseLock(`batch:${actionModal.batchId}`);
    }
    setActionModal(null);
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    if (actionModal.type === 'unpack') {
      await unpackBatch(actionModal.batchId, actionPacks);
    } else if (actionModal.type === 'transfer') {
      await transferBatch(actionModal.batchId, targetWhId, actionPacks);
    } else {
      await adjustBatchStock(actionModal.batchId, actionPacks, actionLoose, adjustReason);
    }
    setActionModal(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">库存与效期中心</h2>
        <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-medium">
          <button
            onClick={() => setTab('batches')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
              tab === 'batches' ? 'bg-[#165DFF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            批次实时库存 ({batches.length})
          </button>
          <button
            onClick={() => setTab('movements')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
              tab === 'movements' ? 'bg-[#165DFF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            出入库流水 ({movements.length})
          </button>
          <button
            onClick={() => setTab('warehouses')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${
              tab === 'warehouses' ? 'bg-[#165DFF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            仓库管理 ({warehouses.length})
          </button>
        </div>
      </div>

      {tab === 'warehouses' ? (
        <WarehouseManagerPanel />
      ) : tab === 'batches' ? (
        <div className="kingdee-card overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索商品 / 批次号 / 品类..."
                  className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF] w-60"
                />
              </div>
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="all">全部仓库</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setOnlyExpiring(!onlyExpiring)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 ${
                  onlyExpiring
                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                仅看临期预警批次
              </button>
            </div>
            <div className="text-xs text-slate-500">
              当前筛选库存货值：
              <strong className="text-slate-900 ml-1">
                {formatCurrency(enrichedBatches.reduce((s, x) => s + x.stockValue, 0))}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>商品名称 / 规格</th>
                  <th>所在仓库</th>
                  <th>批次号</th>
                  <th>生产 / 到期日</th>
                  <th>效期状态</th>
                  <th>现货库存 (箱+散)</th>
                  <th>库存货值</th>
                  {canWrite && <th className="text-right">快捷操作</th>}
                </tr>
              </thead>
              <tbody>
                {enrichedBatches.map(({ batch, prod, wh, daysLeft, isExpiring, stockValue }) => (
                  <tr key={batch.id}>
                    <td>
                      <div className="font-medium text-slate-800">{prod?.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {prod?.category} · {prod?.spec}
                      </div>
                    </td>
                    <td className="text-xs">{wh?.name}</td>
                    <td className="font-mono text-xs text-slate-600">{batch.batchNo}</td>
                    <td className="text-xs text-slate-500">
                      <div>产：{batch.prodDate}</div>
                      <div>止：{batch.expiryDate}</div>
                    </td>
                    <td>
                      {isExpiring ? (
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                            daysLeft <= 20
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          临期 · 剩 {daysLeft} 天
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          正常 · 剩 {daysLeft} 天
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="font-semibold text-slate-900">
                        {batch.qtyPacks} {prod?.packUnit}
                      </span>
                      {batch.qtyLoose > 0 && (
                        <span className="ml-1.5 text-xs text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                          +{batch.qtyLoose} {prod?.baseUnit}
                        </span>
                      )}
                    </td>
                    <td className="font-medium text-slate-800">{formatCurrency(stockValue)}</td>
                    {canWrite && (
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              openBatchAction('unpack', batch.id, () => setActionPacks(1))
                            }
                            className="px-2 py-1 rounded text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 flex items-center gap-1"
                            title="整箱拆零"
                          >
                            <PackageOpen className="w-3.5 h-3.5" />
                            拆零
                          </button>
                          <button
                            onClick={() =>
                              openBatchAction('transfer', batch.id, () => {
                                setActionPacks(Math.min(10, batch.qtyPacks));
                                const otherWh = warehouses.find((w) => w.id !== batch.warehouseId);
                                setTargetWhId(otherWh?.id || warehouses[0].id);
                              })
                            }
                            className="px-2 py-1 rounded text-xs bg-violet-50 text-violet-700 hover:bg-violet-100 flex items-center gap-1"
                            title="仓库调拨"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            调拨
                          </button>
                          <button
                            onClick={() =>
                              openBatchAction('adjust', batch.id, () => {
                                setActionPacks(batch.qtyPacks);
                                setActionLoose(batch.qtyLoose);
                              })
                            }
                            className="px-2 py-1 rounded text-xs bg-slate-100 text-slate-700 hover:bg-slate-200 flex items-center gap-1"
                            title="盘点调整"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            盘点
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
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
                  <th>日期</th>
                  <th>关联单号</th>
                  <th>业务类型</th>
                  <th>商品名称</th>
                  <th>仓库</th>
                  <th>批次号</th>
                  <th>箱数变动</th>
                  <th>散装变动</th>
                  <th>操作人</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => {
                  const prod = products.find((p) => p.id === m.productId);
                  const wh = warehouses.find((w) => w.id === m.warehouseId);
                  return (
                    <tr key={m.id}>
                      <td className="text-xs text-slate-500">{m.date}</td>
                      <td className="font-mono text-xs">{m.docNo}</td>
                      <td>
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700">
                          {m.type}
                        </span>
                      </td>
                      <td className="font-medium text-slate-800">{prod?.name}</td>
                      <td className="text-xs">{wh?.name}</td>
                      <td className="font-mono text-xs text-slate-500">{m.batchNo}</td>
                      <td
                        className={`font-semibold ${
                          m.qtyChangePacks > 0
                            ? 'text-emerald-600'
                            : m.qtyChangePacks < 0
                            ? 'text-rose-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {m.qtyChangePacks > 0 ? `+${m.qtyChangePacks}` : m.qtyChangePacks}
                      </td>
                      <td
                        className={`font-semibold ${
                          m.qtyChangeLoose > 0
                            ? 'text-emerald-600'
                            : m.qtyChangeLoose < 0
                            ? 'text-rose-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {m.qtyChangeLoose > 0 ? `+${m.qtyChangeLoose}` : m.qtyChangeLoose}
                      </td>
                      <td className="text-xs">{m.operator}</td>
                      <td className="text-xs text-slate-500">{m.remark}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inventory Action Modal */}
      {actionModal && activeBatchInfo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAction}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="font-bold text-slate-900 text-base">
              {actionModal.type === 'unpack'
                ? '整箱拆零作业'
                : actionModal.type === 'transfer'
                ? '批次跨仓调拨'
                : '实物盘点库存调整'}
            </h3>
            <div className="p-3 rounded-lg bg-slate-50 text-xs space-y-1 text-slate-600">
              <div className="font-semibold text-slate-800">{activeBatchInfo.prod?.name}</div>
              <div>
                批次：{activeBatchInfo.batch.batchNo} · 仓库：{activeBatchInfo.wh?.name}
              </div>
              <div>
                当前库存：{activeBatchInfo.batch.qtyPacks} {activeBatchInfo.prod?.packUnit} +{' '}
                {activeBatchInfo.batch.qtyLoose} {activeBatchInfo.prod?.baseUnit}（1
                {activeBatchInfo.prod?.packUnit} = {activeBatchInfo.prod?.packRatio}
                {activeBatchInfo.prod?.baseUnit}）
              </div>
            </div>

            {actionModal.type === 'unpack' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  拆零箱数（最多 {activeBatchInfo.batch.qtyPacks} 箱）
                </label>
                <input
                  type="number"
                  min={1}
                  max={activeBatchInfo.batch.qtyPacks}
                  value={actionPacks}
                  onChange={(e) => setActionPacks(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
                <p className="text-xs text-blue-600 mt-1.5">
                  拆零后将增加 {actionPacks * (activeBatchInfo.prod?.packRatio || 1)}{' '}
                  {activeBatchInfo.prod?.baseUnit} 散装库存
                </p>
              </div>
            )}

            {actionModal.type === 'transfer' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">调入目标仓库</label>
                  <select
                    value={targetWhId}
                    onChange={(e) => setTargetWhId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    {warehouses
                      .filter((w) => w.id !== activeBatchInfo.batch.warehouseId)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">调拨箱数</label>
                  <input
                    type="number"
                    min={1}
                    max={activeBatchInfo.batch.qtyPacks}
                    value={actionPacks}
                    onChange={(e) => setActionPacks(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
            )}

            {actionModal.type === 'adjust' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">实盘箱数</label>
                    <input
                      type="number"
                      min={0}
                      value={actionPacks}
                      onChange={(e) => setActionPacks(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">实盘散装数</label>
                    <input
                      type="number"
                      min={0}
                      value={actionLoose}
                      onChange={(e) => setActionLoose(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">盘点说明</label>
                  <input
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeBatchAction}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700"
              >
                确认执行
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
