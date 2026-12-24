export function formatCurrency(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumber(value: number, decimals = 0): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatPercent(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return `${(num * 100).toFixed(1)}%`;
}

export const TODAY_STR = '2026-12-22';

export function daysBetween(fromDateStr: string, toDateStr: string): number {
  const from = new Date(fromDateStr + 'T00:00:00');
  const to = new Date(toDateStr + 'T00:00:00');
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function sanitizeCSVCell(cell: string | number): string {
  let str = String(cell ?? '');
  if (FORMULA_PREFIX.test(str.trimStart())) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csvContent =
    '\uFEFF' +
    [
      headers.map(sanitizeCSVCell).join(','),
      ...rows.map((r) => r.map(sanitizeCSVCell).join(',')),
    ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateDocNo(prefix: string, existingCount: number): string {
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-20261222-${seq}`;
}
