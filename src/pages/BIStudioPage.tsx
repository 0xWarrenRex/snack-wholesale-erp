import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  LineChart,
  PieChart,
  AreaChart,
  Table2,
  Layers,
  Filter,
  Save,
  Download,
  Image as ImageIcon,
  GripVertical,
  X,
  Plus,
  Trash2,
  Sparkles,
  BookmarkCheck,
} from 'lucide-react';
import type * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import { useERP } from '../store/ERPContext';
import { BIAggregation, BIChartType, BIDatasetKey, SavedBIReport } from '../types/erp';
import { EChartBox } from '../components/EChartBox';
import { daysBetween, exportToCSV, formatNumber, TODAY_STR } from '../utils/format';

interface FieldDef {
  key: string;
  label: string;
  kind: 'dimension' | 'measure';
  unit?: string;
}

const DATASET_META: Record<
  BIDatasetKey,
  { label: string; fields: FieldDef[]; defaultX: string; defaultY: string[] }
> = {
  sales: {
    label: '销售明细数据集',
    defaultX: 'category',
    defaultY: ['amount', 'profit'],
    fields: [
      { key: 'category', label: '零食品类', kind: 'dimension' },
      { key: 'productName', label: '商品名称', kind: 'dimension' },
      { key: 'brand', label: '品牌', kind: 'dimension' },
      { key: 'customerName', label: '批发客户', kind: 'dimension' },
      { key: 'customerTier', label: '客户等级', kind: 'dimension' },
      { key: 'region', label: '客户区域', kind: 'dimension' },
      { key: 'salesperson', label: '业务员', kind: 'dimension' },
      { key: 'warehouseName', label: '出库仓库', kind: 'dimension' },
      { key: 'month', label: '月份', kind: 'dimension' },
      { key: 'amount', label: '销售额(元)', kind: 'measure', unit: '元' },
      { key: 'profit', label: '毛利额(元)', kind: 'measure', unit: '元' },
      { key: 'cost', label: '销售成本(元)', kind: 'measure', unit: '元' },
      { key: 'qty', label: '销售数量', kind: 'measure', unit: '箱' },
    ],
  },
  inventory: {
    label: '实时库存批次集',
    defaultX: 'warehouseName',
    defaultY: ['stockValue'],
    fields: [
      { key: 'warehouseName', label: '所在仓库', kind: 'dimension' },
      { key: 'category', label: '零食品类', kind: 'dimension' },
      { key: 'brand', label: '品牌', kind: 'dimension' },
      { key: 'productName', label: '商品名称', kind: 'dimension' },
      { key: 'expiryStatus', label: '效期状态', kind: 'dimension' },
      { key: 'stockValue', label: '库存货值(元)', kind: 'measure', unit: '元' },
      { key: 'qtyPacks', label: '整箱库存', kind: 'measure', unit: '箱' },
      { key: 'qtyLoose', label: '散装库存', kind: 'measure', unit: '包' },
      { key: 'daysLeft', label: '剩余保质期(天)', kind: 'measure', unit: '天' },
    ],
  },
  purchases: {
    label: '采购入库数据集',
    defaultX: 'supplierName',
    defaultY: ['amount'],
    fields: [
      { key: 'supplierName', label: '供应商', kind: 'dimension' },
      { key: 'category', label: '零食品类', kind: 'dimension' },
      { key: 'productName', label: '商品名称', kind: 'dimension' },
      { key: 'warehouseName', label: '入库仓库', kind: 'dimension' },
      { key: 'month', label: '采购月份', kind: 'dimension' },
      { key: 'amount', label: '采购金额(元)', kind: 'measure', unit: '元' },
      { key: 'qtyPacks', label: '采购箱数', kind: 'measure', unit: '箱' },
    ],
  },
  finance: {
    label: '资金收支流水集',
    defaultX: 'typeLabel',
    defaultY: ['amount'],
    fields: [
      { key: 'typeLabel', label: '收支类型', kind: 'dimension' },
      { key: 'account', label: '结算账户', kind: 'dimension' },
      { key: 'partnerName', label: '往来单位', kind: 'dimension' },
      { key: 'month', label: '月份', kind: 'dimension' },
      { key: 'amount', label: '发生额(元)', kind: 'measure', unit: '元' },
    ],
  },
};

const CHART_TYPES: { key: BIChartType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'bar', label: '柱状图', icon: BarChart3 },
  { key: 'stacked_bar', label: '堆叠柱图', icon: Layers },
  { key: 'horizontal_bar', label: '条形图', icon: BarChart3 },
  { key: 'line', label: '折线图', icon: LineChart },
  { key: 'area', label: '面积图', icon: AreaChart },
  { key: 'pie', label: '饼图', icon: PieChart },
  { key: 'donut', label: '环形图', icon: PieChart },
  { key: 'funnel', label: '漏斗图', icon: Filter },
  { key: 'scatter', label: '散点图', icon: Sparkles },
  { key: 'table', label: '透视表', icon: Table2 },
];

const COLORS = [
  '#165DFF',
  '#36CFC9',
  '#722ED1',
  '#F59E0B',
  '#10B981',
  '#F97316',
  '#EC4899',
  '#0EA5E9',
];

function aggregateValues(values: number[], agg: BIAggregation): number {
  if (values.length === 0) return 0;
  if (agg === 'count') return values.length;
  if (agg === 'sum') return Number(values.reduce((a, b) => a + b, 0).toFixed(2));
  if (agg === 'avg') return Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2));
  if (agg === 'max') return Math.max(...values);
  return Math.min(...values);
}

export const BIStudioPage: React.FC = () => {
  const {
    products,
    batches,
    customers,
    suppliers,
    warehouses,
    salesOrders,
    purchaseOrders,
    financeRecords,
    savedBIReports,
    saveBIReport,
    deleteBIReport,
    can,
  } = useERP();
  const canWrite = can('bi', 'write');
  const canExport = can('bi', 'export');

  const [dataset, setDataset] = useState<BIDatasetKey>('sales');
  const [chartType, setChartType] = useState<BIChartType>('bar');
  const [xField, setXField] = useState<string>('category');
  const [yFields, setYFields] = useState<string[]>(['amount', 'profit']);
  const [groupField, setGroupField] = useState<string | null>(null);
  const [aggregation, setAggregation] = useState<BIAggregation>('sum');
  const [filterField, setFilterField] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState<string>('');
  const [reportName, setReportName] = useState('未命名零食多维分析报表');
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  const currentMeta = DATASET_META[dataset];
  const dimensions = currentMeta.fields.filter((f) => f.kind === 'dimension');
  const measures = currentMeta.fields.filter((f) => f.kind === 'measure');

  const getFieldLabel = (key: string) =>
    currentMeta.fields.find((f) => f.key === key)?.label || key;

  // Build flat rows for the active dataset
  const rawRows = useMemo<Record<string, string | number>[]>(() => {
    if (dataset === 'sales') {
      const rows: Record<string, string | number>[] = [];
      for (const o of salesOrders) {
        if (o.type !== 'sale') continue;
        const cust = customers.find((c) => c.id === o.customerId);
        const wh = warehouses.find((w) => w.id === o.warehouseId);
        for (const it of o.items) {
          const prod = products.find((p) => p.id === it.productId);
          rows.push({
            category: prod?.category || '其他',
            productName: prod?.name || '未知商品',
            brand: prod?.brand || '其他',
            customerName: cust?.name || '散客',
            customerTier: cust?.tier || '其他',
            region: cust?.region || '其他',
            salesperson: o.salesperson,
            warehouseName: wh?.name || '主仓',
            month: o.date.slice(0, 7),
            amount: it.amount,
            profit: it.profit,
            cost: Number((it.costPrice * it.qty).toFixed(2)),
            qty: it.qty,
          });
        }
      }
      return rows;
    }

    if (dataset === 'inventory') {
      return batches.map((b) => {
        const prod = products.find((p) => p.id === b.productId);
        const wh = warehouses.find((w) => w.id === b.warehouseId);
        const daysLeft = daysBetween(TODAY_STR, b.expiryDate);
        const expiryStatus =
          daysLeft <= 20
            ? '紧急临期(≤20天)'
            : prod && daysLeft <= prod.alertDays
            ? '临期预警'
            : '效期正常';
        return {
          warehouseName: wh?.name || '主仓',
          category: prod?.category || '其他',
          brand: prod?.brand || '其他',
          productName: prod?.name || '未知商品',
          expiryStatus,
          stockValue: Number((b.qtyPacks * b.unitCost).toFixed(2)),
          qtyPacks: b.qtyPacks,
          qtyLoose: b.qtyLoose,
          daysLeft,
        };
      });
    }

    if (dataset === 'purchases') {
      const rows: Record<string, string | number>[] = [];
      for (const po of purchaseOrders) {
        const sup = suppliers.find((s) => s.id === po.supplierId);
        const wh = warehouses.find((w) => w.id === po.warehouseId);
        for (const it of po.items) {
          const prod = products.find((p) => p.id === it.productId);
          rows.push({
            supplierName: sup?.name || '未知供应商',
            category: prod?.category || '其他',
            productName: prod?.name || '未知商品',
            warehouseName: wh?.name || '主仓',
            month: po.date.slice(0, 7),
            amount: it.amount,
            qtyPacks: it.qtyPacks,
          });
        }
      }
      return rows;
    }

    return financeRecords.map((f) => ({
      typeLabel: f.type === 'receipt' ? '销售收款' : f.type === 'payment' ? '采购付款' : '经营费用',
      account: f.account,
      partnerName: f.partnerName,
      month: f.date.slice(0, 7),
      amount: f.amount,
    }));
  }, [dataset, salesOrders, batches, purchaseOrders, financeRecords, products, customers, suppliers, warehouses]);

  // Unique filter values for selected filterField
  const filterOptions = useMemo(() => {
    if (!filterField) return [];
    return Array.from(new Set(rawRows.map((r) => String(r[filterField] ?? '')))).filter(Boolean);
  }, [rawRows, filterField]);

  const filteredRows = useMemo(() => {
    if (!filterField || !filterValue) return rawRows;
    return rawRows.filter((r) => String(r[filterField]) === filterValue);
  }, [rawRows, filterField, filterValue]);

  // Compute aggregated data
  const aggregated = useMemo(() => {
    const xValues = Array.from(new Set(filteredRows.map((r) => String(r[xField] ?? '未知'))));
    if (xField === 'month') xValues.sort();

    if (groupField && yFields.length > 0) {
      const primaryY = yFields[0];
      const groups = Array.from(new Set(filteredRows.map((r) => String(r[groupField] ?? '其他'))));
      const series = groups.map((g) => ({
        name: g,
        data: xValues.map((xv) => {
          const vals = filteredRows
            .filter((r) => String(r[xField]) === xv && String(r[groupField]) === g)
            .map((r) => Number(r[primaryY] || 0));
          return aggregateValues(vals, aggregation);
        }),
      }));
      return { xValues, series };
    }

    const activeYs = yFields.length > 0 ? yFields : [measures[0].key];
    const series = activeYs.map((yf) => ({
      name: getFieldLabel(yf),
      data: xValues.map((xv) => {
        const vals = filteredRows
          .filter((r) => String(r[xField]) === xv)
          .map((r) => Number(r[yf] || 0));
        return aggregateValues(vals, aggregation);
      }),
    }));
    return { xValues, series };
  }, [filteredRows, xField, yFields, groupField, aggregation, measures]);

  // Build ECharts Option dynamically
  const chartOption = useMemo<EChartsOption>(() => {
    const { xValues, series } = aggregated;
    const isPieLike = chartType === 'pie' || chartType === 'donut' || chartType === 'funnel';

    if (isPieLike) {
      const firstSeries = series[0] || { name: '', data: [] };
      const pieData = xValues.map((name, i) => ({
        name,
        value: firstSeries.data[i] || 0,
      }));
      if (chartType === 'funnel') {
        return {
          tooltip: { trigger: 'item', formatter: '{b}: {c}' },
          legend: { bottom: 0 },
          color: COLORS,
          series: [
            {
              name: firstSeries.name,
              type: 'funnel',
              left: '15%',
              top: 24,
              bottom: 48,
              width: '70%',
              sort: 'descending',
              gap: 2,
              label: { show: true, position: 'inside' },
              data: pieData,
            },
          ],
        };
      }
      return {
        tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
        legend: { bottom: 0, type: 'scroll' },
        color: COLORS,
        series: [
          {
            name: firstSeries.name,
            type: 'pie',
            radius: chartType === 'donut' ? ['44%', '72%'] : '70%',
            center: ['50%', '45%'],
            itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
            data: pieData,
          },
        ],
      };
    }

    if (chartType === 'horizontal_bar') {
      return {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { bottom: 0, type: 'scroll' },
        color: COLORS,
        grid: { left: 130, right: 32, top: 20, bottom: 44 },
        xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } } },
        yAxis: { type: 'category', data: xValues, inverse: true },
        series: series.map((s) => ({
          name: s.name,
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          data: s.data,
        })),
      };
    }

    if (chartType === 'scatter') {
      return {
        tooltip: { trigger: 'item' },
        legend: { bottom: 0 },
        color: COLORS,
        grid: { left: 60, right: 28, top: 24, bottom: 56 },
        xAxis: { type: 'category', data: xValues, axisLabel: { rotate: xValues.length > 6 ? 20 : 0 } },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } } },
        series: series.map((s) => ({
          name: s.name,
          type: 'scatter',
          symbolSize: 16,
          data: s.data,
        })),
      };
    }

    const echartsType = chartType === 'line' || chartType === 'area' ? 'line' : 'bar';
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, type: 'scroll' },
      color: COLORS,
      grid: { left: 64, right: 28, top: 24, bottom: 58 },
      xAxis: {
        type: 'category',
        data: xValues,
        axisLabel: { rotate: xValues.length > 6 ? 18 : 0, color: '#64748B', fontSize: 11 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#64748B' },
      },
      series: series.map((s) => ({
        name: s.name,
        type: echartsType,
        stack: chartType === 'stacked_bar' ? 'total' : undefined,
        smooth: echartsType === 'line',
        areaStyle: chartType === 'area' ? { opacity: 0.2 } : undefined,
        barMaxWidth: 34,
        itemStyle:
          echartsType === 'bar' && chartType !== 'stacked_bar'
            ? { borderRadius: [4, 4, 0, 0] }
            : undefined,
        data: s.data,
      })),
    };
  }, [aggregated, chartType]);

  // Drag & Drop Handlers
  const handleDragStart = (e: React.DragEvent, field: FieldDef) => {
    e.dataTransfer.setData('application/json', JSON.stringify(field));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDropZone = (
    e: React.DragEvent,
    zone: 'x' | 'y' | 'group' | 'filter'
  ) => {
    e.preventDefault();
    setDragOverZone(null);
    const raw = e.dataTransfer.getData('application/json');
    if (!raw) return;
    try {
      const field = JSON.parse(raw) as FieldDef;
      assignFieldToZone(field, zone);
    } catch {
      // ignore
    }
  };

  const assignFieldToZone = (field: FieldDef, zone: 'x' | 'y' | 'group' | 'filter') => {
    if (zone === 'x' && field.kind === 'dimension') {
      setXField(field.key);
    } else if (zone === 'y' && field.kind === 'measure') {
      setYFields((prev) => (prev.includes(field.key) ? prev : [...prev, field.key]));
    } else if (zone === 'group' && field.kind === 'dimension') {
      setGroupField(field.key);
    } else if (zone === 'filter' && field.kind === 'dimension') {
      setFilterField(field.key);
      setFilterValue('');
    }
  };

  const handleSwitchDataset = (next: BIDatasetKey) => {
    setDataset(next);
    setXField(DATASET_META[next].defaultX);
    setYFields(DATASET_META[next].defaultY);
    setGroupField(null);
    setFilterField(null);
    setFilterValue('');
  };

  const handleLoadSaved = (rep: SavedBIReport) => {
    setDataset(rep.dataset);
    setChartType(rep.chartType);
    setXField(rep.xField);
    setYFields(rep.yFields);
    setGroupField(rep.groupField);
    setAggregation(rep.aggregation);
    setFilterField(rep.filterField);
    setFilterValue(rep.filterValue);
    setReportName(rep.name);
  };

  const handleSaveReport = () => {
    saveBIReport({
      name: reportName.trim() || '自定义 BI 报表',
      description: `${DATASET_META[dataset].label} · 维度:${getFieldLabel(xField)}`,
      dataset,
      chartType,
      xField,
      yFields,
      groupField,
      aggregation,
      filterField,
      filterValue,
      pinnedToDashboard: false,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportPNG = () => {
    if (!chartInstanceRef.current) return;
    const url = chartInstanceRef.current.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: '#ffffff',
    });
    const a = document.createElement('a');
    a.href = url;
    a.download = `${reportName}_${TODAY_STR}.png`;
    a.click();
  };

  const handleExportData = () => {
    exportToCSV(
      `${reportName}_${TODAY_STR}.csv`,
      [getFieldLabel(xField), ...aggregated.series.map((s) => s.name)],
      aggregated.xValues.map((xv, i) => [xv, ...aggregated.series.map((s) => s.data[i] ?? 0)])
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Title & Saved Report Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">BI 拖拽分析</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={reportName}
            onChange={(e) => setReportName(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white w-52 focus:outline-none focus:border-[#165DFF]"
          />
          {canWrite && (
            <button
              onClick={handleSaveReport}
              className="px-3.5 py-1.5 rounded-lg bg-[#165DFF] text-white text-sm font-medium hover:bg-blue-700 flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              {savedNotice ? '已保存到报表库 ✓' : '保存报表'}
            </button>
          )}
          {canExport && (
            <>
              <button
                onClick={handleExportPNG}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                导出图片
              </button>
              <button
                onClick={handleExportData}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                导出数据
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main BI Workbench Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Panel: Dataset & Draggable Fields */}
        <div className="kingdee-card p-4 lg:col-span-3 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              1. 选择分析数据集
            </label>
            <select
              value={dataset}
              onChange={(e) => handleSwitchDataset(e.target.value as BIDatasetKey)}
              className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-[#165DFF]"
            >
              {(Object.keys(DATASET_META) as BIDatasetKey[]).map((k) => (
                <option key={k} value={k}>
                  {DATASET_META[k].label}
                </option>
              ))}
            </select>
          </div>

          {/* Dimensions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-blue-700">维度字段 (可拖拽至横轴/分组)</span>
              <span className="text-[10px] text-slate-400">Abc</span>
            </div>
            <div className="space-y-1.5">
              {dimensions.map((f) => (
                <div
                  key={f.key}
                  draggable
                  onDragStart={(e) => handleDragStart(e, f)}
                  className="group flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100 hover:border-blue-300 cursor-grab active:cursor-grabbing text-xs text-blue-900 font-medium"
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <GripVertical className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">{f.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => assignFieldToZone(f, 'x')}
                    title="设为横轴维度"
                    className="opacity-60 group-hover:opacity-100 p-0.5 rounded hover:bg-blue-200/70"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Measures */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-emerald-700">指标字段 (可拖拽至纵轴)</span>
              <span className="text-[10px] text-slate-400">123</span>
            </div>
            <div className="space-y-1.5">
              {measures.map((f) => (
                <div
                  key={f.key}
                  draggable
                  onDragStart={(e) => handleDragStart(e, f)}
                  className="group flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-100 hover:border-emerald-300 cursor-grab active:cursor-grabbing text-xs text-emerald-900 font-medium"
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <GripVertical className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{f.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => assignFieldToZone(f, 'y')}
                    title="添加到纵轴指标"
                    className="opacity-60 group-hover:opacity-100 p-0.5 rounded hover:bg-emerald-200/70"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Workspace: Shelves + Chart Type + Live Canvas */}
        <div className="lg:col-span-9 space-y-4">
          {/* Drag & Drop Shelves */}
          <div className="kingdee-card p-4 space-y-3">
            {/* X-Axis Shelf */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone('x');
              }}
              onDragLeave={() => setDragOverZone(null)}
              onDrop={(e) => handleDropZone(e, 'x')}
              className={`flex flex-wrap items-center gap-2 p-2.5 rounded-xl border-2 border-dashed transition-colors ${
                dragOverZone === 'x'
                  ? 'border-[#165DFF] bg-blue-50/60'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                横轴 / 维度：
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#165DFF] text-white text-xs font-medium shadow-sm">
                {getFieldLabel(xField)}
              </span>
              <span className="text-[11px] text-slate-400 ml-auto">
                拖入任意蓝色维度字段替换
              </span>
            </div>

            {/* Y-Axis Shelf */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone('y');
              }}
              onDragLeave={() => setDragOverZone(null)}
              onDrop={(e) => handleDropZone(e, 'y')}
              className={`flex flex-wrap items-center gap-2 p-2.5 rounded-xl border-2 border-dashed transition-colors ${
                dragOverZone === 'y'
                  ? 'border-emerald-500 bg-emerald-50/60'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                纵轴 / 指标：
              </span>
              {yFields.map((yf) => (
                <span
                  key={yf}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-medium shadow-sm"
                >
                  {getFieldLabel(yf)}
                  {yFields.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setYFields((prev) => prev.filter((k) => k !== yf))}
                      className="hover:bg-white/20 rounded-full p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
              <select
                value={aggregation}
                onChange={(e) => setAggregation(e.target.value as BIAggregation)}
                className="ml-auto px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white text-slate-600"
              >
                <option value="sum">聚合：求和 (SUM)</option>
                <option value="avg">聚合：均值 (AVG)</option>
                <option value="count">聚合：计数 (COUNT)</option>
                <option value="max">聚合：最大值 (MAX)</option>
                <option value="min">聚合：最小值 (MIN)</option>
              </select>
            </div>

            {/* Group & Filter Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverZone('group');
                }}
                onDragLeave={() => setDragOverZone(null)}
                onDrop={(e) => handleDropZone(e, 'group')}
                className={`flex items-center gap-2 p-2.5 rounded-xl border-2 border-dashed transition-colors ${
                  dragOverZone === 'group'
                    ? 'border-violet-500 bg-violet-50/60'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <span className="text-xs font-semibold text-slate-500 shrink-0">分组图例：</span>
                {groupField ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-600 text-white text-xs font-medium">
                    {getFieldLabel(groupField)}
                    <button onClick={() => setGroupField(null)}>
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    可选：拖入维度生成多系列/堆叠图
                  </span>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverZone('filter');
                }}
                onDragLeave={() => setDragOverZone(null)}
                onDrop={(e) => handleDropZone(e, 'filter')}
                className={`flex items-center gap-2 p-2.5 rounded-xl border-2 border-dashed transition-colors ${
                  dragOverZone === 'filter'
                    ? 'border-amber-500 bg-amber-50/60'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <span className="text-xs font-semibold text-slate-500 shrink-0">数据筛选：</span>
                {filterField ? (
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <span className="text-xs font-medium text-amber-700 shrink-0">
                      {getFieldLabel(filterField)}=
                    </span>
                    <select
                      value={filterValue}
                      onChange={(e) => setFilterValue(e.target.value)}
                      className="text-xs px-2 py-0.5 rounded border border-amber-200 bg-white flex-1 min-w-0"
                    >
                      <option value="">全部</option>
                      {filterOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        setFilterField(null);
                        setFilterValue('');
                      }}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    可选：拖入维度字段进行动态筛选
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Chart Type Selector */}
          <div className="kingdee-card p-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 shrink-0 px-1">图表类型：</span>
            {CHART_TYPES.map((ct) => {
              const Icon = ct.icon;
              const active = chartType === ct.key;
              return (
                <button
                  key={ct.key}
                  onClick={() => setChartType(ct.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 transition-all ${
                    active
                      ? 'bg-[#165DFF] text-white shadow-sm'
                      : 'bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-[#165DFF]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {ct.label}
                </button>
              );
            })}
          </div>

          {/* Live Visualization Canvas */}
          <div className="kingdee-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">{reportName}</h3>
                <p className="text-xs text-slate-400">
                  数据集：{DATASET_META[dataset].label} · 共聚合 {filteredRows.length} 条明细记录
                </p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                {CHART_TYPES.find((c) => c.key === chartType)?.label}
              </span>
            </div>

            {chartType === 'table' ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full kingdee-table">
                  <thead>
                    <tr>
                      <th>{getFieldLabel(xField)}</th>
                      {aggregated.series.map((s) => (
                        <th key={s.name}>{s.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {aggregated.xValues.map((xv, i) => (
                      <tr key={xv}>
                        <td className="font-medium text-slate-800">{xv}</td>
                        {aggregated.series.map((s) => (
                          <td key={s.name} className="font-semibold">
                            {formatNumber(s.data[i] ?? 0, 2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EChartBox
                option={chartOption}
                height={360}
                onChartReady={(inst) => {
                  chartInstanceRef.current = inst;
                }}
              />
            )}
          </div>

          {/* Saved BI Reports Library */}
          <div className="kingdee-card p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="w-4 h-4 text-[#165DFF]" />
                <h3 className="font-semibold text-sm text-slate-800">
                  我的 BI 报表库 ({savedBIReports.length})
                </h3>
              </div>
              <span className="text-xs text-slate-400">点击卡片即可加载配置并二次编辑</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {savedBIReports.map((rep) => (
                <div
                  key={rep.id}
                  onClick={() => handleLoadSaved(rep)}
                  className="p-3 rounded-xl border border-slate-200 hover:border-[#165DFF] hover:bg-blue-50/30 cursor-pointer transition-all group flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-xs text-slate-800 group-hover:text-[#165DFF]">
                        {rep.name}
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBIReport(rep.id);
                          }}
                          className="text-slate-300 hover:text-rose-500 p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                      {rep.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                    <span>{CHART_TYPES.find((c) => c.key === rep.chartType)?.label}</span>
                    <span>{rep.createdAt}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
