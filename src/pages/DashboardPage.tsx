import React, { useMemo } from 'react';
import {
  TrendingUp,
  Package,
  AlertTriangle,
  Wallet,
  Sparkles,
  FileBarChart2,
  PieChart,
  ShoppingCart,
  Truck,
  ArrowUpRight,
  Clock,
  Layers,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { NavKey } from '../types/erp';
import { daysBetween, formatCurrency, formatNumber, formatPercent, TODAY_STR } from '../utils/format';
import { EChartBox } from '../components/EChartBox';
import type { EChartsOption } from 'echarts';

interface DashboardPageProps {
  onNavigate: (nav: NavKey) => void;
  onOpenAI: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate, onOpenAI }) => {
  const { products, batches, customers, salesOrders, warehouses, can } = useERP();

  const quickActions = useMemo(
    () =>
      [
        { label: '批发开单', desc: '整箱/拆零多单位', icon: ShoppingCart, color: 'text-blue-600 bg-blue-50', nav: 'sales' as NavKey },
        { label: '采购入库', desc: '批次效期自动登记', icon: Truck, color: 'text-emerald-600 bg-emerald-50', nav: 'purchase' as NavKey },
        { label: '批次与拆零', desc: 'FEFO预警/调拨', icon: Layers, color: 'text-violet-600 bg-violet-50', nav: 'inventory' as NavKey },
        { label: '收付款核销', desc: '应收应付往来', icon: Wallet, color: 'text-amber-600 bg-amber-50', nav: 'finance' as NavKey },
        { label: '自动报表中心', desc: '日报/周报/月报', icon: FileBarChart2, color: 'text-cyan-600 bg-cyan-50', nav: 'reports' as NavKey },
        { label: 'BI 拖拽分析', desc: '拖拽字段生成图表', icon: PieChart, color: 'text-rose-600 bg-rose-50', nav: 'bi' as NavKey },
      ].filter((act) => can(act.nav, 'view')),
    [can]
  );

  const metrics = useMemo(() => {
    const decSalesOrders = salesOrders.filter(
      (o) => o.type === 'sale' && o.date.startsWith('2026-12')
    );
    const novSalesOrders = salesOrders.filter(
      (o) => o.type === 'sale' && o.date.startsWith('2026-11')
    );
    const monthSales = decSalesOrders.reduce((s, o) => s + o.netAmount, 0);
    const prevMonthSales = novSalesOrders.reduce((s, o) => s + o.netAmount, 0);
    const salesGrowth = prevMonthSales > 0 ? (monthSales - prevMonthSales) / prevMonthSales : 0;

    const monthProfit = decSalesOrders.reduce((s, o) => s + o.grossProfit, 0);
    const grossMargin = monthSales > 0 ? monthProfit / monthSales : 0;

    const totalStockValue = batches.reduce((s, b) => s + b.qtyPacks * b.unitCost, 0);
    const totalStockPacks = batches.reduce((s, b) => s + b.qtyPacks, 0);
    const totalAR = customers.reduce((s, c) => s + c.receivable, 0);

    const expiringBatches = batches
      .map((b) => {
        const prod = products.find((p) => p.id === b.productId);
        const wh = warehouses.find((w) => w.id === b.warehouseId);
        const daysLeft = daysBetween(TODAY_STR, b.expiryDate);
        return { batch: b, prod, wh, daysLeft };
      })
      .filter((x) => x.prod && x.batch.qtyPacks > 0 && x.daysLeft <= x.prod.alertDays)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const lowStockProducts = products
      .map((p) => {
        const packs = batches
          .filter((b) => b.productId === p.id)
          .reduce((s, b) => s + b.qtyPacks, 0);
        return { prod: p, packs };
      })
      .filter((x) => x.packs < x.prod.minStock);

    return {
      monthSales,
      salesGrowth,
      monthProfit,
      grossMargin,
      totalStockValue,
      totalStockPacks,
      totalAR,
      expiringBatches,
      lowStockProducts,
    };
  }, [salesOrders, batches, customers, products, warehouses]);

  // Monthly Trend Chart Option
  const trendOption: EChartsOption = useMemo(() => {
    const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
    const salesByMonth = months.map((m) =>
      salesOrders
        .filter((o) => o.type === 'sale' && o.date.startsWith(m))
        .reduce((s, o) => s + o.netAmount, 0)
    );
    const profitByMonth = months.map((m) =>
      salesOrders
        .filter((o) => o.type === 'sale' && o.date.startsWith(m))
        .reduce((s, o) => s + o.grossProfit, 0)
    );
    const marginByMonth = months.map((_, i) =>
      salesByMonth[i] > 0 ? Number(((profitByMonth[i] / salesByMonth[i]) * 100).toFixed(1)) : 0
    );

    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['批发出库额', '毛利额', '毛利率(%)'], bottom: 0, textStyle: { fontSize: 12 } },
      grid: { left: 56, right: 48, top: 38, bottom: 38 },
      xAxis: {
        type: 'category',
        data: months.map((m) => m.slice(5) + '月'),
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisLabel: { color: '#64748B' },
      },
      yAxis: [
        {
          type: 'value',
          name: '金额 (元)',
          nameTextStyle: { color: '#94A3B8', fontSize: 11 },
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { color: '#64748B' },
        },
        {
          type: 'value',
          name: '毛利率',
          min: 0,
          max: 40,
          axisLabel: { formatter: '{value}%', color: '#64748B' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '批发出库额',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#165DFF', borderRadius: [4, 4, 0, 0] },
          data: salesByMonth,
        },
        {
          name: '毛利额',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#36CFC9', borderRadius: [4, 4, 0, 0] },
          data: profitByMonth,
        },
        {
          name: '毛利率(%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 7,
          itemStyle: { color: '#F59E0B' },
          lineStyle: { width: 2.5 },
          data: marginByMonth,
        },
      ],
    };
  }, [salesOrders]);

  // Category Donut Chart Option
  const categoryOption: EChartsOption = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of salesOrders) {
      if (o.type !== 'sale') continue;
      for (const item of o.items) {
        const p = products.find((x) => x.id === item.productId);
        if (!p) continue;
        map.set(p.category, (map.get(p.category) || 0) + item.amount);
      }
    }
    const data = Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return {
      tooltip: { trigger: 'item', formatter: '{b}: ¥{c} ({d}%)' },
      legend: { bottom: 0, icon: 'circle', itemWidth: 8, textStyle: { fontSize: 11 } },
      color: ['#165DFF', '#36CFC9', '#722ED1', '#F59E0B', '#F97316', '#10B981', '#EC4899'],
      series: [
        {
          type: 'pie',
          radius: ['46%', '72%'],
          center: ['50%', '43%'],
          itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
          label: { show: false },
          data,
        },
      ],
    };
  }, [salesOrders, products]);

  // Top Customers
  const topCustomers = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of salesOrders) {
      if (o.type !== 'sale') continue;
      map.set(o.customerId, (map.get(o.customerId) || 0) + o.netAmount);
    }
    return Array.from(map.entries())
      .map(([cid, amount]) => ({
        customer: customers.find((c) => c.id === cid),
        amount,
      }))
      .filter((x) => x.customer)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [salesOrders, customers]);

  return (
    <div className="space-y-5">
      {/* AI Morning Briefing Banner (Kingdee AI Xingchen style) */}
      <div className="rounded-xl bg-gradient-to-r from-[#0F2C67] via-[#165DFF] to-[#2563EB] p-4 sm:p-5 text-white shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-base">星辰 AI 经营早报</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/15 text-blue-100">
                2026年12月22日 · 实时同步
              </span>
            </div>
            <p className="text-sm text-blue-100 mt-1 leading-relaxed">
              本月已累计出库 <strong className="text-white">{formatCurrency(metrics.monthSales)}</strong>
              （综合毛利率 <strong className="text-amber-300">{formatPercent(metrics.grossMargin)}</strong>
              ）；系统扫描到{' '}
              <strong className="text-amber-300">{metrics.expiringBatches.length} 个临期预警批次</strong>{' '}
              与 <strong className="text-amber-300">{metrics.lowStockProducts.length} 个低库存 SKU</strong>
              ，建议优先按 FEFO 批次出库并安排年货节补货。
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={onOpenAI}
            className="px-3.5 py-2 rounded-lg bg-white text-[#165DFF] text-sm font-medium hover:bg-blue-50 transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <Sparkles className="w-4 h-4" />
            问问 AI 助手
          </button>
          {can('reports', 'view') && (
            <button
              onClick={() => onNavigate('reports')}
              className="px-3.5 py-2 rounded-lg bg-white/15 text-white text-sm font-medium hover:bg-white/25 transition-colors flex items-center gap-1.5"
            >
              <FileBarChart2 className="w-4 h-4" />
              一键生成日报
            </button>
          )}
        </div>
      </div>

      {/* Quick Action Bar (only show permitted modules) */}
      {quickActions.length > 0 && (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {quickActions.map((act) => (
          <button
            key={act.label}
            onClick={() => onNavigate(act.nav)}
            className="kingdee-card p-3.5 text-left hover:border-blue-300 hover:shadow-md transition-all group flex items-center gap-3"
          >
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${act.color}`}>
              <act.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-800 group-hover:text-[#165DFF] truncate">
                {act.label}
              </div>
              <div className="text-xs text-slate-400 truncate">{act.desc}</div>
            </div>
          </button>
        ))}
      </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="kingdee-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>本月批发销售额 (12月)</span>
            <TrendingUp className="w-4 h-4 text-[#165DFF]" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(metrics.monthSales)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className="inline-flex items-center text-emerald-600 font-medium bg-emerald-50 px-1.5 py-0.5 rounded">
              <ArrowUpRight className="w-3.5 h-3.5" />
              {formatPercent(Math.abs(metrics.salesGrowth))}
            </span>
            <span className="text-slate-400">较上月同期</span>
          </div>
        </div>

        <div className="kingdee-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>本月销售毛利额</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(metrics.monthProfit)}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="text-slate-500">综合毛利率：</span>
            <span className="font-semibold text-emerald-600">{formatPercent(metrics.grossMargin)}</span>
          </div>
        </div>

        <div className="kingdee-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>实时库存总货值</span>
            <Package className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(metrics.totalStockValue)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>在库整箱：{formatNumber(metrics.totalStockPacks)} 箱</span>
            <span className="text-amber-600 font-medium">
              {metrics.lowStockProducts.length} 款低库存
            </span>
          </div>
        </div>

        <div className="kingdee-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>客户应收账款 / 效期预警</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(metrics.totalAR)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-rose-600 font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {metrics.expiringBatches.length} 个批次临期预警
            </span>
            {can('inventory', 'view') && (
              <button
                onClick={() => onNavigate('inventory')}
                className="text-[#165DFF] hover:underline"
              >
                立即处理
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="kingdee-card p-4 lg:col-span-8">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold text-slate-800 text-sm">近 6 个月批发出库与毛利趋势</h3>
              <p className="text-xs text-slate-400">自动汇总所有已审核销售出库单数据</p>
            </div>
            {can('bi', 'view') && (
              <button
                onClick={() => onNavigate('bi')}
                className="text-xs text-[#165DFF] hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors font-medium"
              >
                在 BI 中自定义分析 →
              </button>
            )}
          </div>
          <EChartBox option={trendOption} height={290} />
        </div>

        <div className="kingdee-card p-4 lg:col-span-4">
          <div className="mb-3">
            <h3 className="font-semibold text-slate-800 text-sm">零食品类销售额占比</h3>
            <p className="text-xs text-slate-400">7 大核心零食分类营收结构</p>
          </div>
          <EChartBox option={categoryOption} height={290} />
        </div>
      </div>

      {/* Bottom Row: Expiry Alerts & Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Expiry Alerts */}
        <div className="kingdee-card p-4 lg:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <h3 className="font-semibold text-slate-800 text-sm">
                临期批次智能预警 (FEFO 优先出库)
              </h3>
            </div>
            {can('inventory', 'view') && (
              <button
                onClick={() => onNavigate('inventory')}
                className="text-xs text-[#165DFF] hover:underline"
              >
                查看全部批次 →
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>商品名称</th>
                  <th>批次号</th>
                  <th>仓库</th>
                  <th>到期日</th>
                  <th>剩余天数</th>
                  <th>在库箱数</th>
                </tr>
              </thead>
              <tbody>
                {metrics.expiringBatches.map(({ batch, prod, wh, daysLeft }) => (
                  <tr key={batch.id}>
                    <td className="font-medium text-slate-800">{prod?.name}</td>
                    <td className="font-mono text-xs text-slate-500">{batch.batchNo}</td>
                    <td>{wh?.name}</td>
                    <td className="text-xs">{batch.expiryDate}</td>
                    <td>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          daysLeft <= 20
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        剩 {daysLeft} 天
                      </span>
                    </td>
                    <td className="font-semibold">{batch.qtyPacks} 箱</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Customers */}
        <div className="kingdee-card p-4 lg:col-span-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-slate-800 text-sm">核心批发客户销售额 TOP 5</h3>
            {can('partners', 'view') && (
              <button
                onClick={() => onNavigate('partners')}
                className="text-xs text-[#165DFF] hover:underline"
              >
                客户管理 →
              </button>
            )}
          </div>
          <div className="space-y-3">
            {topCustomers.map((item, idx) => {
              const maxVal = topCustomers[0]?.amount || 1;
              const pct = Math.round((item.amount / maxVal) * 100);
              return (
                <div key={item.customer!.id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded text-xs font-bold flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-amber-100 text-amber-700'
                            : idx === 1
                            ? 'bg-slate-200 text-slate-700'
                            : idx === 2
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-medium text-slate-700 truncate">
                        {item.customer!.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                        {item.customer!.tier}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900 shrink-0 ml-2">
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#165DFF] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
