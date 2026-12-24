import React, { useMemo, useState } from 'react';
import { Plus, ArrowDownLeft, ArrowUpRight, Receipt, X } from 'lucide-react';
import { BANK_ACCOUNTS, useERP } from '../store/ERPContext';
import { BankAccount } from '../types/erp';
import { formatCurrency, TODAY_STR } from '../utils/format';

export const FinancePage: React.FC = () => {
  const { financeRecords, customers, suppliers, addFinanceRecord, can } = useERP();
  const canWrite = can('finance', 'write');
  const [showModal, setShowModal] = useState(false);
  const [recordType, setRecordType] = useState<'receipt' | 'payment' | 'expense'>('receipt');
  const [partnerId, setPartnerId] = useState(customers[0]?.id || '');
  const [otherName, setOtherName] = useState('');
  const [account, setAccount] = useState<BankAccount>('基本户(招行)');
  const [amount, setAmount] = useState(10000);
  const [remark, setRemark] = useState('');

  const summary = useMemo(() => {
    const totalIn = financeRecords
      .filter((f) => f.type === 'receipt')
      .reduce((s, f) => s + f.amount, 0);
    const totalOut = financeRecords
      .filter((f) => f.type === 'payment' || f.type === 'expense')
      .reduce((s, f) => s + f.amount, 0);
    const totalAR = customers.reduce((s, c) => s + c.receivable, 0);
    const totalAP = suppliers.reduce((s, sup) => s + sup.payable, 0);
    return { totalIn, totalOut, totalAR, totalAP };
  }, [financeRecords, customers, suppliers]);

  const openModal = (type: 'receipt' | 'payment' | 'expense') => {
    setRecordType(type);
    if (type === 'receipt') setPartnerId(customers[0]?.id || '');
    if (type === 'payment') setPartnerId(suppliers[0]?.id || '');
    setAmount(10000);
    setRemark('');
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let partnerName = otherName || '日常经营费用';
    let partnerType: 'customer' | 'supplier' | 'other' = 'other';
    if (recordType === 'receipt') {
      partnerType = 'customer';
      partnerName = customers.find((c) => c.id === partnerId)?.name || '客户';
    } else if (recordType === 'payment') {
      partnerType = 'supplier';
      partnerName = suppliers.find((s) => s.id === partnerId)?.name || '供应商';
    }
    addFinanceRecord({
      date: TODAY_STR,
      type: recordType,
      partnerType,
      partnerId: partnerType === 'other' ? undefined : partnerId,
      partnerName,
      account,
      amount,
      remark,
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">资金与应收应付</h2>
        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => openModal('receipt')}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 flex items-center gap-1.5"
            >
              <ArrowDownLeft className="w-4 h-4" />
              客户收款核销
            </button>
            <button
              onClick={() => openModal('payment')}
              className="px-3.5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
            >
              <ArrowUpRight className="w-4 h-4" />
              供应商付款
            </button>
            <button
              onClick={() => openModal('expense')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Receipt className="w-4 h-4" />
              记一笔费用
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="kingdee-card p-4">
          <div className="text-xs text-slate-500">累计客户回款</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">{formatCurrency(summary.totalIn)}</div>
        </div>
        <div className="kingdee-card p-4">
          <div className="text-xs text-slate-500">累计付款及费用支出</div>
          <div className="text-xl font-bold text-rose-600 mt-1">{formatCurrency(summary.totalOut)}</div>
        </div>
        <div className="kingdee-card p-4">
          <div className="text-xs text-slate-500">当前应收账款余额</div>
          <div className="text-xl font-bold text-[#165DFF] mt-1">{formatCurrency(summary.totalAR)}</div>
        </div>
        <div className="kingdee-card p-4">
          <div className="text-xs text-slate-500">当前应付账款余额</div>
          <div className="text-xl font-bold text-amber-600 mt-1">{formatCurrency(summary.totalAP)}</div>
        </div>
      </div>

      <div className="kingdee-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-slate-800">
          资金收支流水明细
        </div>
        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>单据编号</th>
                <th>日期</th>
                <th>收支类型</th>
                <th>往来单位 / 项目</th>
                <th>结算账户</th>
                <th>金额</th>
                <th>关联单号</th>
                <th>摘要备注</th>
              </tr>
            </thead>
            <tbody>
              {financeRecords.map((f) => (
                <tr key={f.id}>
                  <td className="font-mono text-xs font-medium">{f.docNo}</td>
                  <td className="text-xs text-slate-500">{f.date}</td>
                  <td>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                        f.type === 'receipt'
                          ? 'bg-emerald-50 text-emerald-700'
                          : f.type === 'payment'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {f.type === 'receipt' ? '销售收款' : f.type === 'payment' ? '采购付款' : '经营费用'}
                    </span>
                  </td>
                  <td className="font-medium text-slate-800">{f.partnerName}</td>
                  <td className="text-xs">{f.account}</td>
                  <td
                    className={`font-semibold ${
                      f.type === 'receipt' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {f.type === 'receipt' ? '+' : '-'}
                    {formatCurrency(f.amount)}
                  </td>
                  <td className="font-mono text-xs text-slate-400">{f.relatedDocNo || '-'}</td>
                  <td className="text-xs text-slate-500">{f.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900">
                {recordType === 'receipt'
                  ? '新增客户收款核销单'
                  : recordType === 'payment'
                  ? '新增供应商付款单'
                  : '登记日常经营费用'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {recordType === 'receipt' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">付款客户</label>
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (当前欠款 {formatCurrency(c.receivable)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {recordType === 'payment' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">收款供应商</label>
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (当前应付 {formatCurrency(s.payable)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {recordType === 'expense' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">费用项目</label>
                  <input
                    value={otherName}
                    onChange={(e) => setOtherName(e.target.value)}
                    required
                    placeholder="如：冷链车队运费 / 仓库租金"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">结算账户</label>
                <select
                  value={account}
                  onChange={(e) => setAccount(e.target.value as BankAccount)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                >
                  {BANK_ACCOUNTS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">金额 (元)</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">摘要备注</label>
                <input
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="可选说明"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700"
              >
                确认登记
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
