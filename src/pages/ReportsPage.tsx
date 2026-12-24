import React, { useMemo, useState } from 'react';
import {
  FileBarChart2,
  Download,
  Printer,
  Sparkles,
  Clock,
  Play,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { AutoReportTask } from '../types/erp';
import {
  daysBetween,
  exportToCSV,
  formatCurrency,
  formatPercent,
  TODAY_STR,
} from '../utils/format';
import { EChartBox } from '../components/EChartBox';
import type { EChartsOption } from 'echarts';

type TemplateKey = AutoReportTask['template'];

const TEMPLATE_META: Record<
  TemplateKey,
  { title: string; subtitle: string; badge: string }
> = {
  daily_ops: {
    title: '智能经营快报 (日报/月报)',
    subtitle: '自动汇总销售额、毛利额、回款进度与 AI 经营评述',
    badge: '管理层必看',
  },
  weekly_profit: {
    title: '商品毛利与动销排行表',
    subtitle: '按零食 SKU 自动核算销量、销售额、成本、毛利与毛利率',
    badge: '利润核算',
  },
  monthly_psi: {
    title: '进销存汇总台账 (PSI)',
    subtitle: '自动汇总各商品采购入库、销售出库与当前结存货值',
    badge: '财务对账',
  },
  expiry_alert: {
    title: '临期与效期预警表 (FEFO)',
    subtitle: '按剩余保质期自动分级预警，生成特卖清仓建议',
    badge: '零食行业专属',
  },
  customer_ar: {
    title: '客户应收账款与授信风控表',
    subtitle: '自动核算客户累计拿货额、当前欠款及额度占用率',
    badge: '资金风控',
  },
};

export const ReportsPage: React.FC = () => {
  const {
    products,
    batches,
    salesOrders,
    purchaseOrders,
    customers,
    warehouses,
    autoReportTasks,
    toggleAutoReportTask,
    triggerAutoReportNow,
    can,
  } = useERP();
  const canWrite = can('reports', 'write');
  const canExport = can('reports', 'export');

  const [activeTemplate, setActiveTemplate] = useState<TemplateKey>('daily_ops');
  const [generatedToast, setGeneratedToast] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const reportData = useMemo(() => {
    // 1. SKU Profit Table
    const skuRows = products.map((p) => {
      let soldPacks = 0;
      let salesAmount = 0;
      let costAmount = 0;
      let profitAmount = 0;
      for (const o of salesOrders) {
        if (o.type !== 'sale') continue;
        for (const item of o.items) {
          if (item.productId !== p.id) continue;
          soldPacks += item.unitMode === 'pack' ? item.qty : item.qty / p.packRatio;
          salesAmount += item.amount;
          costAmount += item.costPrice * item.qty;
          profitAmount += item.profit;
        }
      }
      const purchasedPacks = purchaseOrders
        .filter((po) => po.type === 'purchase')
        .flatMap((po) => po.items)
        .filter((it) => it.productId === p.id)
        .reduce((s, it) => s + it.qtyPacks, 0);
      const stockPacks = batches
        .filter((b) => b.productId === p.id)
        .reduce((s, b) => s + b.qtyPacks, 0);
      const stockValue = batches
        .filter((b) => b.productId === p.id)
        .reduce((s, b) => s + b.qtyPacks * b.unitCost, 0);

      return {
        product: p,
        soldPacks: Number(soldPacks.toFixed(1)),
        purchasedPacks,
        stockPacks,
        stockValue,
        salesAmount,
        costAmount,
        profitAmount,
        margin: salesAmount > 0 ? profitAmount / salesAmount : 0,
      };
    });

    // 2. Expiry rows
    const expiryRows = batches
      .map((b) => {
        const prod = products.find((p) => p.id === b.productId);
        const wh = warehouses.find((w) => w.id === b.warehouseId);
        const daysLeft = daysBetween(TODAY_STR, b.expiryDate);
        const level =
          daysLeft <= 20
            ? '紧急清仓'
            : prod && daysLeft <= prod.alertDays
            ? '临期预警'
            : '效期正常';
        const value = b.qtyPacks * b.unitCost;
        return { batch: b, prod, wh, daysLeft, level, value };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);

    // 3. Customer AR rows
    const customerRows = customers
      .map((c) => {
        const totalSales = salesOrders
          .filter((o) => o.type === 'sale' && o.customerId === c.id)
          .reduce((s, o) => s + o.netAmount, 0);
        const orderCount = salesOrders.filter(
          (o) => o.type === 'sale' && o.customerId === c.id
        ).length;
        const util = c.creditLimit > 0 ? c.receivable / c.creditLimit : 0;
        return { customer: c, totalSales, orderCount, util };
      })
      .sort((a, b) => b.customer.receivable - a.customer.receivable);

    const totalSales = salesOrders
      .filter((o) => o.type === 'sale')
      .reduce((s, o) => s + o.netAmount, 0);
    const totalProfit = salesOrders
      .filter((o) => o.type === 'sale')
      .reduce((s, o) => s + o.grossProfit, 0);
    const totalStockValue = batches.reduce((s, b) => s + b.qtyPacks * b.unitCost, 0);
    const totalAR = customers.reduce((s, c) => s + c.receivable, 0);

    return {
      skuRows: [...skuRows].sort((a, b) => b.profitAmount - a.profitAmount),
      expiryRows,
      customerRows,
      totalSales,
      totalProfit,
      totalStockValue,
      totalAR,
    };
  }, [products, batches, salesOrders, purchaseOrders, customers, warehouses]);

  const aiNarrative = useMemo(() => {
    const topSku = reportData.skuRows[0];
    const urgentCount = reportData.expiryRows.filter((x) => x.level === '紧急清仓').length;
    const warnCount = reportData.expiryRows.filter((x) => x.level === '临期预警').length;
    const topCustomer = reportData.customerRows[0];
    return `【星辰食批云 · 自动经营摘要 ${TODAY_STR}】
1. 营收盈利：累计批发出库 ${formatCurrency(reportData.totalSales)}，实现毛利 ${formatCurrency(reportData.totalProfit)}（综合毛利率 ${formatPercent(reportData.totalProfit / (reportData.totalSales || 1))}）。
2. 核心爆品：「${topSku?.product.name}」贡献毛利排名第一（${formatCurrency(topSku?.profitAmount || 0)}，毛利率 ${formatPercent(topSku?.margin || 0)}）。
3. 效期预警：当前共有 ${urgentCount} 个紧急清仓批次、${warnCount} 个临期预警批次，请仓管与业务团队严格执行 FEFO 先出。
4. 资金往来：总应收账款 ${formatCurrency(reportData.totalAR)}，其中「${topCustomer?.customer.name}」欠款最高（${formatCurrency(topCustomer?.customer.receivable || 0)}），建议重点跟进回款。`;
  }, [reportData]);

  const chartOption: EChartsOption = useMemo(() => {
    if (activeTemplate === 'weekly_profit' || activeTemplate === 'daily_ops') {
      const top8 = reportData.skuRows.slice(0, 8);
      return {
        tooltip: { trigger: 'axis' },
        legend: { data: ['销售额', '毛利额'], bottom: 0 },
        grid: { left: 56, right: 24, top: 20, bottom: 56 },
        xAxis: {
          type: 'category',
          data: top8.map((r) => r.product.name.slice(0, 8)),
          axisLabel: { rotate: 18, fontSize: 11, color: '#64748B' },
        },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } } },
        series: [
          {
            name: '销售额',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#165DFF', borderRadius: [4, 4, 0, 0] },
            data: top8.map((r) => r.salesAmount),
          },
          {
            name: '毛利额',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#10B981', borderRadius: [4, 4, 0, 0] },
            data: top8.map((r) => r.profitAmount),
          },
        ],
      };
    }
    if (activeTemplate === 'customer_ar') {
      return {
        tooltip: { trigger: 'axis' },
        grid: { left: 130, right: 30, top: 16, bottom: 24 },
        xAxis: { type: 'value' },
        yAxis: {
          type: 'category',
          data: reportData.customerRows.map((r) => r.customer.name.slice(0, 10)),
          inverse: true,
        },
        series: [
          {
            name: '应收账款',
            type: 'bar',
            barMaxWidth: 20,
            itemStyle: { color: '#F59E0B', borderRadius: [0, 4, 4, 0] },
            data: reportData.customerRows.map((r) => r.customer.receivable),
          },
        ],
      };
    }
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 56, right: 24, top: 20, bottom: 44 },
      xAxis: {
        type: 'category',
        data: reportData.skuRows.slice(0, 8).map((r) => r.product.name.slice(0, 7)),
        axisLabel: { rotate: 15, fontSize: 11 },
      },
      yAxis: { type: 'value' },
      series: [
        {
          name: '当前库存货值',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#722ED1', borderRadius: [4, 4, 0, 0] },
          data: reportData.skuRows.slice(0, 8).map((r) => r.stockValue),
        },
      ],
    };
  }, [activeTemplate, reportData]);

  const handleGenerateNow = (task: AutoReportTask) => {
    triggerAutoReportNow(task.id);
    setActiveTemplate(task.template);
    setGeneratedToast(`已自动生成最新《${task.name}》`);
    setTimeout(() => setGeneratedToast(null), 3500);
  };

  const handleExportCurrent = () => {
    if (activeTemplate === 'expiry_alert') {
      exportToCSV(
        `临期效期预警表_${TODAY_STR}.csv`,
        ['商品名称', '批次号', '仓库', '生产日期', '到期日期', '剩余天数', '预警级别', '在库箱数', '库存货值'],
        reportData.expiryRows.map((r) => [
          r.prod?.name || '',
          r.batch.batchNo,
          r.wh?.name || '',
          r.batch.prodDate,
          r.batch.expiryDate,
          r.daysLeft,
          r.level,
          r.batch.qtyPacks,
          r.value,
        ])
      );
      return;
    }
    if (activeTemplate === 'customer_ar') {
      exportToCSV(
        `客户应收账款表_${TODAY_STR}.csv`,
        ['客户名称', '等级', '业务员', '累计订单数', '累计销售额', '授信额度', '应收余额', '占用率'],
        reportData.customerRows.map((r) => [
          r.customer.name,
          r.customer.tier,
          r.customer.salesperson,
          r.orderCount,
          r.totalSales,
          r.customer.creditLimit,
          r.customer.receivable,
          formatPercent(r.util),
        ])
      );
      return;
    }
    exportToCSV(
      `${TEMPLATE_META[activeTemplate].title}_${TODAY_STR}.csv`,
      ['商品编码', '商品名称', '品类', '采购入库(箱)', '销售出库(箱)', '当前库存(箱)', '库存货值', '销售额', '毛利额', '毛利率'],
      reportData.skuRows.map((r) => [
        r.product.sku,
        r.product.name,
        r.product.category,
        r.purchasedPacks,
        r.soldPacks,
        r.stockPacks,
        r.stockValue,
        r.salesAmount,
        r.profitAmount,
        formatPercent(r.margin),
      ])
    );
  };

  const handleCopySummary = () => {
    navigator.clipboard?.writeText(aiNarrative);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <h2 className="text-lg font-bold text-slate-900">自动报表中心</h2>
        {canExport && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCurrent}
              className="px-3.5 py-2 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              导出 Excel (CSV)
            </button>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              打印 / PDF
            </button>
          </div>
        )}
      </div>

      {generatedToast && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          {generatedToast}
        </div>
      )}

      {/* Scheduled Auto-Generation Panel */}
      <div className="kingdee-card p-4 no-print">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#165DFF]" />
            <h3 className="font-semibold text-sm text-slate-800">定时自动生成与推送任务</h3>
          </div>
          <span className="text-xs text-slate-400">支持微信/钉钉/邮箱自动定时推送</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {autoReportTasks.map((task) => {
            const isSelected = activeTemplate === task.template;
            return (
              <div
                key={task.id}
                onClick={() => setActiveTemplate(task.template)}
                className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? 'border-[#165DFF] bg-blue-50/40 ring-1 ring-[#165DFF]/20'
                    : 'border-slate-200 bg-white hover:border-blue-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {task.frequency}
                    </span>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleAutoReportTask(task.id);
                        }}
                        className={`w-8 h-4 rounded-full transition-colors relative ${
                          task.enabled ? 'bg-[#165DFF]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${
                            task.enabled ? 'left-4' : 'left-0.5'
                          }`}
                        />
                      </button>
                    )}
                  </div>
                  <div className="font-semibold text-xs text-slate-800 mt-2 line-clamp-2">
                    {task.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    最近生成：{task.lastGenerated}
                  </div>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleGenerateNow(task);
                    }}
                    className="w-full py-1.5 rounded-lg bg-white border border-blue-200 text-[#165DFF] text-xs font-medium hover:bg-[#165DFF] hover:text-white transition-colors flex items-center justify-center gap-1"
                  >
                    <Play className="w-3 h-3" />
                    立即自动生成
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Generated Report Canvas */}
      <div className="kingdee-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <FileBarChart2 className="w-5 h-5 text-[#165DFF]" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900">
                  {TEMPLATE_META[activeTemplate].title}
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-[#165DFF] font-medium">
                  {TEMPLATE_META[activeTemplate].badge}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {TEMPLATE_META[activeTemplate].subtitle} · 生成基准日：{TODAY_STR}
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-400">数据来源：实时业务台账</div>
        </div>

        {/* AI Executive Summary Box */}
        <div className="rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50/60 border border-blue-100 p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#165DFF]">
              <Sparkles className="w-4 h-4" />
              AI 自动生成的经营摘要（可直接复制发老板群）
            </div>
            <button
              onClick={handleCopySummary}
              className="text-xs px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 flex items-center gap-1 no-print"
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSummary ? '已复制' : '复制摘要'}
            </button>
          </div>
          <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
            {aiNarrative}
          </pre>
        </div>

        {/* Report Visualization */}
        <div>
          <EChartBox option={chartOption} height={260} />
        </div>

        {/* Dynamic Report Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          {activeTemplate === 'expiry_alert' ? (
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>商品名称</th>
                  <th>批次号</th>
                  <th>仓库</th>
                  <th>生产日期</th>
                  <th>到期日期</th>
                  <th>剩余天数</th>
                  <th>预警等级</th>
                  <th>库存箱数</th>
                  <th>库存货值</th>
                </tr>
              </thead>
              <tbody>
                {reportData.expiryRows.map((r) => (
                  <tr key={r.batch.id}>
                    <td className="font-medium text-slate-800">{r.prod?.name}</td>
                    <td className="font-mono text-xs">{r.batch.batchNo}</td>
                    <td className="text-xs">{r.wh?.name}</td>
                    <td className="text-xs">{r.batch.prodDate}</td>
                    <td className="text-xs">{r.batch.expiryDate}</td>
                    <td className="font-semibold">{r.daysLeft} 天</td>
                    <td>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.level === '紧急清仓'
                            ? 'bg-rose-100 text-rose-700'
                            : r.level === '临期预警'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {r.level}
                      </span>
                    </td>
                    <td>{r.batch.qtyPacks} 箱</td>
                    <td className="font-semibold">{formatCurrency(r.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : activeTemplate === 'customer_ar' ? (
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>客户名称</th>
                  <th>客户等级</th>
                  <th>负责业务员</th>
                  <th>累计订单</th>
                  <th>累计销售额</th>
                  <th>授信额度</th>
                  <th>当前应收余额</th>
                  <th>额度占用率</th>
                </tr>
              </thead>
              <tbody>
                {reportData.customerRows.map((r) => (
                  <tr key={r.customer.id}>
                    <td className="font-medium text-slate-800">{r.customer.name}</td>
                    <td>{r.customer.tier}</td>
                    <td>{r.customer.salesperson}</td>
                    <td>{r.orderCount} 单</td>
                    <td>{formatCurrency(r.totalSales)}</td>
                    <td>{formatCurrency(r.customer.creditLimit)}</td>
                    <td className="font-semibold text-amber-600">
                      {formatCurrency(r.customer.receivable)}
                    </td>
                    <td>{formatPercent(r.util)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>商品编码</th>
                  <th>商品名称</th>
                  <th>分类</th>
                  <th>采购入库(箱)</th>
                  <th>销售出库(箱)</th>
                  <th>结存库存(箱)</th>
                  <th>结存货值</th>
                  <th>销售额</th>
                  <th>毛利额</th>
                  <th>毛利率</th>
                </tr>
              </thead>
              <tbody>
                {reportData.skuRows.map((r) => (
                  <tr key={r.product.id}>
                    <td className="font-mono text-xs text-slate-500">{r.product.sku}</td>
                    <td className="font-medium text-slate-800">{r.product.name}</td>
                    <td className="text-xs">{r.product.category}</td>
                    <td>{r.purchasedPacks}</td>
                    <td>{r.soldPacks}</td>
                    <td className="font-semibold">{r.stockPacks}</td>
                    <td>{formatCurrency(r.stockValue)}</td>
                    <td className="font-semibold text-slate-900">
                      {formatCurrency(r.salesAmount)}
                    </td>
                    <td className="font-semibold text-emerald-600">
                      {formatCurrency(r.profitAmount)}
                    </td>
                    <td>{formatPercent(r.margin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
