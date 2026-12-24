import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Send, ArrowRight, Bot, User } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { NavKey } from '../types/erp';
import { daysBetween, formatCurrency, formatPercent, TODAY_STR } from '../utils/format';
import { AnimatedDrawer } from './MotionPrimitives';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  actionLabel?: string;
  actionNav?: NavKey;
}

interface AIAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (nav: NavKey) => void;
}

const QUICK_PROMPTS = [
  '哪些批次即将临期？给出清仓建议',
  '分析毛利最高和动销最快的零食商品',
  '哪些商品库存不足需要采购补货？',
  '排查客户应收账款与信用风险',
  '生成一份本月经营诊断简报',
];

export const AIAssistantDrawer: React.FC<AIAssistantDrawerProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  const { products, batches, customers, salesOrders, suppliers } = useERP();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        '你好！我是「星辰 AI 经营助手」。我可以实时分析你的零食批发库存效期、毛利结构、客户欠款，并为你自动生成报表或跳转 BI 多维分析。请点击下方快捷问题或直接输入你的需求。',
    },
  ]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const generateReply = (query: string): Omit<Message, 'id' | 'role'> => {
    const q = query.trim();

    // 1. Expiry / 临期
    if (q.includes('临期') || q.includes('效期') || q.includes('过期') || q.includes('清仓')) {
      const expiring = batches
        .map((b) => {
          const prod = products.find((p) => p.id === b.productId);
          const daysLeft = daysBetween(TODAY_STR, b.expiryDate);
          return { batch: b, prod, daysLeft };
        })
        .filter((x) => x.prod && x.batch.qtyPacks > 0 && x.daysLeft <= x.prod.alertDays)
        .sort((a, b) => a.daysLeft - b.daysLeft);

      if (expiring.length === 0) {
        return {
          content: '当前所有在库批次均在安全效期内，暂无临期风险！',
          actionLabel: '查看库存批次台账',
          actionNav: 'inventory',
        };
      }

      const lines = expiring.map(
        (x, idx) =>
          `${idx + 1}. 【${x.prod!.name}】批次 ${x.batch.batchNo}：剩余 ${x.daysLeft} 天到期（库存 ${x.batch.qtyPacks}箱，货值 ${formatCurrency(x.batch.qtyPacks * x.batch.unitCost)}）`
      );
      return {
        content: `共扫描到 ${expiring.length} 个临期预警批次（已按 FEFO 效期紧急度排序）：\n\n${lines.join('\n')}\n\n💡 AI 清仓建议：\n• 对剩余 < 20 天的批次建议调拨至「临期特卖专仓」，按 7.5 折推送给社区团购渠道（如多多买菜/兴盛优选）快速回笼资金。\n• 销售开单时优先锁定上述批次出库。`,
        actionLabel: '打开临期预警自动报表',
        actionNav: 'reports',
      };
    }

    // 2. Low stock / 补货
    if (q.includes('补货') || q.includes('缺货') || q.includes('库存不足')) {
      const lowItems = products
        .map((p) => {
          const totalPacks = batches
            .filter((b) => b.productId === p.id)
            .reduce((sum, b) => sum + b.qtyPacks, 0);
          return { prod: p, totalPacks };
        })
        .filter((x) => x.totalPacks < x.prod.minStock);

      if (lowItems.length === 0) {
        return {
          content: '所有核心零食 SKU 库存均高于安全下限，当前无需紧急补货。',
          actionLabel: '前往库存中心',
          actionNav: 'inventory',
        };
      }

      const lines = lowItems.map(
        (x, i) =>
          `${i + 1}. 【${x.prod.name}】当前库存 ${x.totalPacks}箱（安全下限 ${x.prod.minStock}箱），建议补货 ${Math.max(50, x.prod.minStock * 2 - x.totalPacks)}箱，预估采购额 ${formatCurrency(Math.max(50, x.prod.minStock * 2 - x.totalPacks) * x.prod.purchasePrice)}。`
      );
      return {
        content: `检测到 ${lowItems.length} 个商品低于安全库存线：\n\n${lines.join('\n')}\n\n💡 AI 建议：临近年货节旺季，建议立即向对应品牌供应商下达采购单锁价入库。`,
        actionLabel: '立即去采购入库',
        actionNav: 'purchase',
      };
    }

    // 3. AR / 欠款 / 客户
    if (q.includes('应收') || q.includes('欠款') || q.includes('信用') || q.includes('客户')) {
      const totalAR = customers.reduce((s, c) => s + c.receivable, 0);
      const topAR = [...customers].sort((a, b) => b.receivable - a.receivable).slice(0, 4);
      const lines = topAR.map(
        (c, i) =>
          `${i + 1}. ${c.name}（${c.tier}）：应收 ${formatCurrency(c.receivable)} / 额度 ${formatCurrency(c.creditLimit)}（占用率 ${formatPercent(c.receivable / c.creditLimit)}），业务员：${c.salesperson}`
      );
      return {
        content: `当前客户应收账款总额为 ${formatCurrency(totalAR)}，欠款 TOP 4 客户如下：\n\n${lines.join('\n')}\n\n💡 AI 风控建议：对额度占用超 25% 的大客户安排本周对账催收，降低年末坏账与现金流压力。`,
        actionLabel: '前往资金与往来管理',
        actionNav: 'finance',
      };
    }

    // 4. Profit / 毛利 / 动销
    if (q.includes('毛利') || q.includes('动销') || q.includes('畅销') || q.includes('商品')) {
      const prodStats = new Map<string, { name: string; sales: number; profit: number; qty: number }>();
      for (const order of salesOrders) {
        if (order.type !== 'sale') continue;
        for (const item of order.items) {
          const p = products.find((x) => x.id === item.productId);
          if (!p) continue;
          const cur = prodStats.get(p.id) || { name: p.name, sales: 0, profit: 0, qty: 0 };
          cur.sales += item.amount;
          cur.profit += item.profit;
          cur.qty += item.qty;
          prodStats.set(p.id, cur);
        }
      }
      const ranked = Array.from(prodStats.values())
        .sort((a, b) => b.profit - a.profit)
        .slice(0, 5);
      const lines = ranked.map(
        (r, i) =>
          `${i + 1}. ${r.name}：销售额 ${formatCurrency(r.sales)}，毛利 ${formatCurrency(r.profit)}（毛利率 ${formatPercent(r.profit / (r.sales || 1))}），销量 ${r.qty}箱`
      );
      return {
        content: `全周期核心高毛利零食 TOP 5 如下：\n\n${lines.join('\n')}\n\n💡 AI 建议：坚果礼盒与肉脯卤味单箱毛利贡献突出，建议作为年货节主推组合；辣条与茶饮周转快，适合作为引流搭赠品。`,
        actionLabel: '在 BI 拖拽工作室深入分析',
        actionNav: 'bi',
      };
    }

    // Default: Monthly Ops Summary
    const decOrders = salesOrders.filter((o) => o.date.startsWith('2026-12') && o.type === 'sale');
    const decSales = decOrders.reduce((s, o) => s + o.netAmount, 0);
    const decProfit = decOrders.reduce((s, o) => s + o.grossProfit, 0);
    const totalStockValue = batches.reduce((s, b) => s + b.qtyPacks * b.unitCost, 0);
    const totalPayable = suppliers.reduce((s, sup) => s + sup.payable, 0);
    const totalReceivable = customers.reduce((s, c) => s + c.receivable, 0);

    return {
      content: `📊 2026年12月经营诊断简报（截至 ${TODAY_STR}）：\n\n• 12月累计批发出库：${decOrders.length} 单，净销售额 ${formatCurrency(decSales)}\n• 12月累计毛利额：${formatCurrency(decProfit)}（综合毛利率 ${formatPercent(decProfit / (decSales || 1))}）\n• 当前现货总货值：${formatCurrency(totalStockValue)}\n• 往来资金健康度：应收 ${formatCurrency(totalReceivable)} vs 应付 ${formatCurrency(totalPayable)}\n\n💡 下一步建议：可在「自动报表中心」一键导出标准月报，或使用「BI 拖拽分析」自由组合品类/渠道/客户维度。`,
      actionLabel: '打开自动报表中心',
      actionNav: 'reports',
    };
  };

  const handleSend = (text?: string) => {
    const query = (text ?? input).trim();
    if (!query) return;
    const userMsg: Message = { id: `u-${Date.now()}`, role: 'user', content: query };
    const reply = generateReply(query);
    const botMsg: Message = {
      id: `a-${Date.now() + 1}`,
      role: 'assistant',
      ...reply,
    };
    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput('');
  };

  return (
    <AnimatedDrawer open={open} onClose={onClose} side="right" widthClass="max-w-md">
      <div className="w-full bg-white h-full flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#165DFF] to-[#3B82F6] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="font-semibold text-sm flex items-center gap-1.5">
                星辰 AI 智能经营助手
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/20 font-normal">
                  2026 Pro
                </span>
              </div>
              <div className="text-xs text-blue-100">实时读取进销存台账 · 智能诊断与报表生成</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  msg.role === 'assistant'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-700 text-white'
                }`}
              >
                {msg.role === 'assistant' ? (
                  <Bot className="w-4 h-4" />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'assistant'
                    ? 'bg-white border border-slate-200 text-slate-700 shadow-sm'
                    : 'bg-[#165DFF] text-white'
                }`}
              >
                {msg.content}
                {msg.actionLabel && msg.actionNav && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => {
                        onNavigate(msg.actionNav!);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#165DFF] hover:text-blue-700"
                    >
                      {msg.actionLabel}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Quick prompts */}
        <div className="px-4 py-2.5 bg-white border-t border-slate-100">
          <div className="text-[11px] text-slate-400 mb-1.5">快捷智能提问：</div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => handleSend(p)}
                className="text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors text-left"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Input */}
        <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="问我任何库存、临期、毛利或客户欠款问题..."
            className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF]"
          />
          <button
            onClick={() => handleSend()}
            className="px-3.5 py-2 rounded-lg bg-[#165DFF] text-white hover:bg-blue-700 transition-colors flex items-center gap-1 text-sm font-medium"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </AnimatedDrawer>
  );
};
