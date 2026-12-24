import type { CustomFieldDef, CustomFieldEntity, CustomerTier, Product } from '../src/types/erp';

export const LIMITS = {
  MAX_ORDER_ITEMS: 100,
  MAX_QTY_PACKS: 50000,
  MAX_QTY_BASE: 500000,
  MAX_STOCK_PACKS: 100000,
  MAX_STOCK_LOOSE: 500000,
  MAX_UNIT_PRICE: 100000,
  MAX_FINANCE_AMOUNT: 5000000,
  MAX_CREDIT_LIMIT: 50000000,
  SUPER_ADMIN_ADJUST_THRESHOLD: 50, // >50 packs stock adjustment requires Super Admin
  SUPER_ADMIN_DISCOUNT_RATIO: 0.2, // >20% discount requires Super Admin
};

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isValidPositiveInt(val: unknown, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 1 && val <= max;
}

export function isValidNonNegInt(val: unknown, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= max;
}

export function isValidPositiveMoney(val: unknown, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= max;
}

export function isValidNonNegMoney(val: unknown, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= max;
}

export function sanitizeText(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function getAuthoritativeTierPrice(tier: CustomerTier, product: Product): number {
  if (tier === 'KA大客户') return product.wholesalePriceA;
  if (tier === '零食连锁' || tier === '便利商超') return product.wholesalePriceB;
  return product.wholesalePriceC;
}

export function validateCustomFields(
  entity: CustomFieldEntity,
  defs: CustomFieldDef[],
  rawInput: unknown
): { ok: true; values: Record<string, string | number> } | { ok: false; error: string } {
  const activeDefs = defs.filter((d) => d.entity === entity && d.enabled);
  const inputObj =
    rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};
  const values: Record<string, string | number> = {};

  for (const def of activeDefs) {
    const raw = inputObj[def.key];
    const isEmpty = raw === undefined || raw === null || String(raw).trim() === '';
    if (isEmpty) {
      if (def.required) {
        return { ok: false, error: `请填写必填扩展字段「${def.label}」` };
      }
      continue;
    }

    if (def.fieldType === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n) || Math.abs(n) > 1e9) {
        return { ok: false, error: `扩展字段「${def.label}」必须为有效数字` };
      }
      values[def.key] = round2(n);
    } else if (def.fieldType === 'date') {
      const s = String(raw).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return { ok: false, error: `扩展字段「${def.label}」日期格式须为 YYYY-MM-DD` };
      }
      values[def.key] = s;
    } else if (def.fieldType === 'select') {
      const s = sanitizeText(raw, 100);
      if (def.options && def.options.length > 0 && !def.options.includes(s)) {
        return { ok: false, error: `扩展字段「${def.label}」选项不合法` };
      }
      values[def.key] = s;
    } else {
      values[def.key] = sanitizeText(raw, 200);
    }
  }

  return { ok: true, values };
}
