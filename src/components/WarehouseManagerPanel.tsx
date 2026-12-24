import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Edit3,
  Plus,
  Power,
  X,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { Warehouse } from '../types/erp';
import { formatCurrency } from '../utils/format';
import { AnimatedModal } from './MotionPrimitives';

const TYPE_LABEL: Record<Warehouse['type'], { label: string; cls: string }> = {
  normal: { label: '常温零食仓', cls: 'bg-blue-50 text-blue-700' },
  promo: { label: '临期特卖仓', cls: 'bg-amber-50 text-amber-700' },
  cold: { label: '恒温冷链仓', cls: 'bg-cyan-50 text-cyan-700' },
};

export const WarehouseManagerPanel: React.FC = () => {
  const {
    warehouses,
    batches,
    products,
    can,
    addWarehouse,
    updateWarehouse,
    batchTransferWarehouse,
    toggleWarehouseStatus,
    acquireLock,
    releaseLock,
  } = useERP();
  const canWrite = can('inventory', 'write');

  // Create / Edit Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingWh, setEditingWh] = useState<Warehouse | null>(null);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whType, setWhType] = useState<Warehouse['type']>('normal');
  const [whManager, setWhManager] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [formErr, setFormErr] = useState('');

  // Batch Transfer Modal
  const [transferWh, setTransferWh] = useState<Warehouse | null>(null);
  const [transferMode, setTransferMode] = useState<'all' | 'selected'>('all');
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [destWhId, setDestWhId] = useState('');
  const [transferReason, setTransferReason] = useState('仓库调整批量移库');
  const [transferErr, setTransferErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Deactivate Modal
  const [deactivateWh, setDeactivateWh] = useState<Warehouse | null>(null);
  const [deactivateDestId, setDeactivateDestId] = useState('');
  const [deactivateErr, setDeactivateErr] = useState('');

  const warehouseStats = useMemo(() => {
    const map = new Map<string, { batchCount: number; totalPacks: number; totalLoose: number; value: number }>();
    for (const w of warehouses) {
      map.set(w.id, { batchCount: 0, totalPacks: 0, totalLoose: 0, value: 0 });
    }
    for (const b of batches) {
      if (b.qtyPacks <= 0 && b.qtyLoose <= 0) continue;
      const st = map.get(b.warehouseId);
      if (!st) continue;
      const prod = products.find((p) => p.id === b.productId);
      st.batchCount += 1;
      st.totalPacks += b.qtyPacks;
      st.totalLoose += b.qtyLoose;
      st.value += b.qtyPacks * b.unitCost + (prod ? (b.qtyLoose / prod.packRatio) * b.unitCost : 0);
    }
    return map;
  }, [warehouses, batches, products]);

  const activeWarehouses = warehouses.filter((w) => w.status !== 'inactive');

  const openCreate = () => {
    setEditingWh(null);
    setWhCode('');
    setWhName('');
    setWhType('normal');
    setWhManager('');
    setWhAddress('');
    setFormErr('');
    setEditModalOpen(true);
  };

  const openEdit = async (w: Warehouse) => {
    const lock = await acquireLock(`warehouse:${w.id}`);
    if (!lock.ok) return;
    setEditingWh(w);
    setWhCode(w.code);
    setWhName(w.name);
    setWhType(w.type);
    setWhManager(w.manager);
    setWhAddress(w.address);
    setFormErr('');
    setEditModalOpen(true);
  };

  const closeEdit = async () => {
    if (editingWh) await releaseLock(`warehouse:${editingWh.id}`);
    setEditModalOpen(false);
    setEditingWh(null);
  };

  const handleSaveWh = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    setSubmitting(true);
    const res = editingWh
      ? await updateWarehouse(editingWh.id, {
          name: whName.trim(),
          type: whType,
          manager: whManager.trim(),
          address: whAddress.trim(),
        })
      : await addWarehouse({
          code: whCode.trim() || undefined,
          name: whName.trim(),
          type: whType,
          manager: whManager.trim(),
          address: whAddress.trim(),
        });
    setSubmitting(false);
    if (!res.ok) {
      setFormErr(res.error || '保存失败');
      return;
    }
    await closeEdit();
  };

  const openBatchTransfer = (w: Warehouse) => {
    const otherActive = activeWarehouses.filter((x) => x.id !== w.id);
    setTransferWh(w);
    setTransferMode('all');
    setSelectedBatchIds([]);
    setDestWhId(otherActive[0]?.id || '');
    setTransferReason('仓库调整批量移库');
    setTransferErr('');
  };

  const transferCandidates = useMemo(() => {
    if (!transferWh) return [];
    return batches.filter((b) => b.warehouseId === transferWh.id && (b.qtyPacks > 0 || b.qtyLoose > 0));
  }, [transferWh, batches]);

  const handleBatchTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferWh) return;
    if (transferMode === 'selected' && selectedBatchIds.length === 0) {
      setTransferErr('请至少勾选 1 个要转移的商品批次');
      return;
    }
    setTransferErr('');
    setSubmitting(true);
    const res = await batchTransferWarehouse(
      transferWh.id,
      destWhId,
      transferMode === 'selected' ? selectedBatchIds : undefined,
      transferReason
    );
    setSubmitting(false);
    if (!res.ok) {
      setTransferErr(res.error || '批量转移失败');
      return;
    }
    setTransferWh(null);
  };

  const openDeactivate = (w: Warehouse) => {
    const otherActive = activeWarehouses.filter((x) => x.id !== w.id);
    setDeactivateWh(w);
    setDeactivateDestId(otherActive[0]?.id || '');
    setDeactivateErr('');
  };

  const handleDeactivate = async () => {
    if (!deactivateWh) return;
    setDeactivateErr('');
    setSubmitting(true);
    const st = warehouseStats.get(deactivateWh.id);
    const hasStock = Boolean(st && st.batchCount > 0);
    const res = await toggleWarehouseStatus(
      deactivateWh.id,
      'inactive',
      hasStock ? deactivateDestId : undefined
    );
    setSubmitting(false);
    if (!res.ok) {
      setDeactivateErr(res.error || '停用失败');
      return;
    }
    setDeactivateWh(null);
  };

  return (
    <div className="space-y-4">
      <div className="kingdee-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-800">
            <Building2 className="w-4 h-4 text-[#165DFF]" />
            仓库档案管理（支持新建、修改、整仓/勾选批量移库与安全停用）
          </div>
          {canWrite && (
            <button
              onClick={openCreate}
              className="px-3.5 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              新建仓库
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>仓库编码 / 名称</th>
                <th>温层类型</th>
                <th>负责人 / 地址</th>
                <th>在库批次 / 总箱数</th>
                <th>在库货值</th>
                <th>状态</th>
                {canWrite && <th className="text-right">操作</th>}
              </tr>
            </thead>
            <tbody>
              {warehouses.map((w) => {
                const st = warehouseStats.get(w.id) || { batchCount: 0, totalPacks: 0, totalLoose: 0, value: 0 };
                const isInactive = w.status === 'inactive';
                const badge = TYPE_LABEL[w.type] || TYPE_LABEL.normal;
                return (
                  <tr key={w.id} className={isInactive ? 'opacity-65' : ''}>
                    <td>
                      <div className="font-medium text-slate-800">{w.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{w.code}</div>
                    </td>
                    <td>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="text-xs">
                      <div className="text-slate-800 font-medium">{w.manager}</div>
                      <div className="text-slate-400 max-w-xs truncate" title={w.address}>
                        {w.address}
                      </div>
                    </td>
                    <td className="text-xs">
                      <span className="font-semibold text-slate-800">{st.batchCount} 批次</span>
                      <span className="text-slate-400 ml-1.5">
                        ({st.totalPacks} 箱{st.totalLoose > 0 ? ` + ${st.totalLoose} 散` : ''})
                      </span>
                    </td>
                    <td className="font-semibold text-slate-800">{formatCurrency(st.value)}</td>
                    <td>
                      {isInactive ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">
                          已停用
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 font-medium">
                          启用中
                        </span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openEdit(w)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            编辑
                          </button>
                          {st.batchCount > 0 && activeWarehouses.length > 1 && (
                            <button
                              onClick={() => openBatchTransfer(w)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-[#165DFF] hover:bg-blue-50 font-medium"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              批量转移
                            </button>
                          )}
                          {isInactive ? (
                            <button
                              onClick={() => toggleWarehouseStatus(w.id, 'active')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-emerald-700 hover:bg-emerald-50 font-medium"
                            >
                              <Power className="w-3.5 h-3.5" />
                              启用
                            </button>
                          ) : (
                            <button
                              onClick={() => openDeactivate(w)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-rose-600 hover:bg-rose-50 font-medium"
                            >
                              <Power className="w-3.5 h-3.5" />
                              停用
                            </button>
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

      {/* Create / Edit Warehouse Modal */}
      <AnimatedModal open={editModalOpen} onClose={closeEdit} maxWidthClass="max-w-md">
        <form onSubmit={handleSaveWh}>
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="font-bold text-slate-900 text-sm">
              {editingWh ? '修改仓库档案' : '新建仓库'}
            </h3>
            <button type="button" onClick={closeEdit}>
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>
          <div className="p-6 space-y-3.5">
            {formErr && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {formErr}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">仓库名称 *</label>
                <input
                  required
                  value={whName}
                  onChange={(e) => setWhName(e.target.value)}
                  placeholder="如：华南分仓"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  仓库编码 {!editingWh && '(留空自动)'}
                </label>
                <input
                  value={whCode}
                  onChange={(e) => setWhCode(e.target.value)}
                  disabled={Boolean(editingWh)}
                  placeholder="WH-004"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 disabled:opacity-50"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">温层类型</label>
                <select
                  value={whType}
                  onChange={(e) => setWhType(e.target.value as Warehouse['type'])}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  <option value="normal">常温零食仓</option>
                  <option value="promo">临期特卖仓</option>
                  <option value="cold">恒温冷链仓</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">仓管负责人</label>
                <input
                  value={whManager}
                  onChange={(e) => setWhManager(e.target.value)}
                  placeholder="负责人姓名"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">仓库地址</label>
              <input
                value={whAddress}
                onChange={(e) => setWhAddress(e.target.value)}
                placeholder="详细地址"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeEdit}
              className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? '保存中...' : '保存仓库'}
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* Batch Stock Transfer Modal */}
      <AnimatedModal
        open={Boolean(transferWh)}
        onClose={() => setTransferWh(null)}
        maxWidthClass="max-w-xl"
        panelClassName="max-h-[88vh] flex flex-col"
      >
        {transferWh && (
          <form onSubmit={handleBatchTransfer} className="flex flex-col max-h-[88vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-sm">
                批量转移库存 · 从「{transferWh.name}」迁出
              </h3>
              <button type="button" onClick={() => setTransferWh(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              {transferErr && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {transferErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">目标接收仓库 *</label>
                  <select
                    required
                    value={destWhId}
                    onChange={(e) => setDestWhId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    {activeWarehouses
                      .filter((w) => w.id !== transferWh.id)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">转移范围</label>
                  <select
                    value={transferMode}
                    onChange={(e) => setTransferMode(e.target.value as 'all' | 'selected')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    <option value="all">整仓全部迁移 ({transferCandidates.length} 个批次)</option>
                    <option value="selected">勾选指定批次批量转移</option>
                  </select>
                </div>
              </div>

              {transferMode === 'selected' && (
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      已选 {selectedBatchIds.length} / {transferCandidates.length} 个批次
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedBatchIds(
                          selectedBatchIds.length === transferCandidates.length
                            ? []
                            : transferCandidates.map((b) => b.id)
                        )
                      }
                      className="text-[#165DFF] hover:underline"
                    >
                      {selectedBatchIds.length === transferCandidates.length ? '取消全选' : '全选'}
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {transferCandidates.map((b) => {
                      const p = products.find((x) => x.id === b.productId);
                      const checked = selectedBatchIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedBatchIds((prev) =>
                                  checked ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                                )
                              }
                            />
                            <span className="font-medium text-slate-800 truncate">
                              {p?.name || b.productId}
                            </span>
                            <span className="font-mono text-slate-400">{b.batchNo}</span>
                          </span>
                          <span className="font-semibold text-slate-700 shrink-0">
                            {b.qtyPacks}箱{b.qtyLoose > 0 ? `+${b.qtyLoose}散` : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">移库原因</label>
                <input
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferWh(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? '转移中...' : '确认批量转移'}
              </button>
            </div>
          </form>
        )}
      </AnimatedModal>

      {/* Safe Warehouse Deactivation Modal */}
      <AnimatedModal
        open={Boolean(deactivateWh)}
        onClose={() => setDeactivateWh(null)}
        maxWidthClass="max-w-md"
      >
        {deactivateWh && (() => {
          const st = warehouseStats.get(deactivateWh.id) || { batchCount: 0, totalPacks: 0, totalLoose: 0, value: 0 };
          const hasStock = st.batchCount > 0;
          return (
            <div>
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  停用仓库 · {deactivateWh.name}
                </h3>
                <button type="button" onClick={() => setDeactivateWh(null)}>
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                {deactivateErr && (
                  <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {deactivateErr}
                  </div>
                )}
                {hasStock ? (
                  <>
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                      <div className="font-semibold">
                        检测到该仓库仍有 {st.batchCount} 个在库批次（共 {st.totalPacks} 箱
                        {st.totalLoose > 0 ? ` + ${st.totalLoose} 散装` : ''}，货值 {formatCurrency(st.value)}）
                      </div>
                      <div>为防止商品滞留，停用前系统将自动把全部库存一键合并迁移至下方指定的目标仓库：</div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        选择库存接收仓库 *
                      </label>
                      <select
                        value={deactivateDestId}
                        onChange={(e) => setDeactivateDestId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                      >
                        {activeWarehouses
                          .filter((w) => w.id !== deactivateWh.id)
                          .map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name} ({w.code})
                            </option>
                          ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">
                    该仓库当前无剩余库存，停用后将不再出现在销售开单与采购入库仓库选项中（可随时重新启用）。
                  </p>
                )}
              </div>
              <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeactivateWh(null)}
                  className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeactivate}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 disabled:opacity-50"
                >
                  {submitting
                    ? '处理中...'
                    : hasStock
                    ? '转移全部库存并停用'
                    : '确认停用仓库'}
                </button>
              </div>
            </div>
          );
        })()}
      </AnimatedModal>
    </div>
  );
};
