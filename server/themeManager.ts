import fs from 'fs';
import path from 'path';
import type { ThemeMeta } from '../src/types/erp';
import { DATA_DIR } from './storageEngine';

export const THEMES_DIR = path.join(DATA_DIR, 'themes');
const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MAX_CSS_BYTES = 256 * 1024;

export const BUILTIN_THEMES: ThemeMeta[] = [
  {
    id: 'kingdee-classic',
    name: '星辰经典 · 商务蓝',
    englishName: 'Kingdee Classic',
    tag: '经典原版',
    description: '保留现有金蝶精斗云 / AI 星辰 2026 商务深蓝侧边栏与高密度表格布局。',
    isDark: false,
    traits: ['深海蓝侧边栏', '经典高密度表格', '原版配色体系'],
    source: 'builtin',
    version: '2.0.0',
    preview: {
      sidebar: '#0F1B33',
      canvas: '#F4F6FA',
      card: '#FFFFFF',
      accent: '#165DFF',
      text: '#1E293B',
      border: '#E2E8F0',
    },
  },
  {
    id: 'emil-craft-light',
    name: 'Emil Craft · 极简工艺白',
    englishName: 'Emil Design Eng · Light',
    tag: 'Emil 工艺重构',
    description:
      '参照 emilkowalski/skills 设计工程规范重构：多层微阴影替代硬边框、强 ease-out (<220ms) 微动效、按钮按压 scale(0.97) 触觉反馈、等宽数字 tabular-nums 与轻量雾白侧栏。',
    isDark: false,
    traits: ['多层半透明阴影', 'cubic-bezier(0.23,1,0.32,1)', 'scale(0.97) 触觉按压', '轻量通透侧栏'],
    source: 'builtin',
    version: '2.0.0',
    preview: {
      sidebar: '#F7F7F8',
      canvas: '#FAFAFA',
      card: '#FFFFFF',
      accent: '#18181B',
      text: '#09090B',
      border: 'rgba(0,0,0,0.08)',
    },
  },
  {
    id: 'emil-linear-dark',
    name: 'Linear Craft · 深邃暗夜',
    englishName: 'Emil Design Eng · Dark',
    tag: 'Emil 暗色工艺',
    description:
      '基于 emilkowalski/skills 动效与层次规范打造的 Linear 风格暗夜主题：高对比度曜石画布、顶部微高光浮层卡片、靛蓝焦点与防眩光财务数字排版。',
    isDark: true,
    traits: ['曜石暗色层次', '顶部 1px 玻璃高光', 'Linear 靛蓝主色', '防眩光等宽数字'],
    source: 'builtin',
    version: '2.0.0',
    preview: {
      sidebar: '#101116',
      canvas: '#0A0B0E',
      card: '#14161D',
      accent: '#5E6AD2',
      text: '#F4F5F8',
      border: 'rgba(255,255,255,0.09)',
    },
  },
];

const BUILTIN_IDS = new Set(BUILTIN_THEMES.map((t) => t.id));

const APPLE_LIQUID_GLASS_MANIFEST: Omit<ThemeMeta, 'source' | 'updatedAt'> = {
  id: 'apple-liquid-glass',
  name: 'Apple Liquid Glass · 液态玻璃',
  englishName: 'Apple Liquid Glass (iOS 26 / macOS Tahoe)',
  tag: '热部署 · 苹果最新',
  description:
    '参照苹果最新 Liquid Glass 液态玻璃设计语言打造：通透折射毛玻璃浮层、边缘镜面高光、20px 同心圆角、弥散极光氛围底板与胶囊微弹性动效，支持零重启热更新。',
  isDark: false,
  version: '26.1.0',
  traits: ['折射液态毛玻璃', '镜面边缘高光', '20px 同心圆角', 'Win/Mac全兼容'],
  preview: {
    sidebar: 'rgba(255,255,255,0.68)',
    canvas: '#E8F0FE',
    card: 'rgba(255,255,255,0.78)',
    accent: '#007AFF',
    text: '#0F172A',
    border: 'rgba(255,255,255,0.85)',
  },
};

const APPLE_LIQUID_GLASS_CSS = `/* ==========================================================================
   Apple Liquid Glass · 液态玻璃热部署主题 (iOS 26 / macOS Tahoe Craft)
   Hot-deployable theme pack: data/themes/apple-liquid-glass/theme.css
   ========================================================================== */

@keyframes lg-sheet-in {
  from {
    opacity: 0;
    transform: scale(0.965) translateY(8px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes lg-popover-in {
  from {
    opacity: 0;
    transform: scale(0.95) translateY(-4px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

:root[data-theme='apple-liquid-glass'] {
  --lg-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --lg-glass-bg: rgba(255, 255, 255, 0.58);
  --lg-glass-bg-strong: rgba(255, 255, 255, 0.74);
  --lg-glass-border: rgba(255, 255, 255, 0.72);
  --lg-glass-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.92),
    inset 0 -1px 1px rgba(15, 23, 42, 0.04),
    0 10px 30px rgba(15, 23, 42, 0.07),
    0 1px 3px rgba(15, 23, 42, 0.05);
}

/* Luminous Atmospheric Mesh Backdrop via dedicated fixed layer (fixes Windows Chrome/Edge backdrop-filter compositing) */
:root[data-theme='apple-liquid-glass'] html,
:root[data-theme='apple-liquid-glass'] body {
  background: transparent !important;
  color: #0f172a;
  -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}

:root[data-theme='apple-liquid-glass'] body::before {
  content: '';
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-color: #dce8fa;
  background-image:
    radial-gradient(circle at 12% 14%, rgba(96, 165, 250, 0.52) 0%, transparent 48%),
    radial-gradient(circle at 86% 12%, rgba(167, 139, 250, 0.46) 0%, transparent 46%),
    radial-gradient(circle at 78% 85%, rgba(45, 212, 191, 0.42) 0%, transparent 48%),
    radial-gradient(circle at 18% 84%, rgba(251, 191, 36, 0.25) 0%, transparent 45%);
}

:root[data-theme='apple-liquid-glass'] .erp-shell {
  background: transparent !important;
  position: relative;
  z-index: 0;
}

:root[data-theme='apple-liquid-glass'] h1,
:root[data-theme='apple-liquid-glass'] h2,
:root[data-theme='apple-liquid-glass'] h3 {
  letter-spacing: -0.02em;
  text-wrap: balance;
}

/* Tactile Spring-like Micro-Interactions */
:root[data-theme='apple-liquid-glass'] button:not(:disabled) {
  transition:
    transform 170ms var(--lg-ease),
    background-color 180ms var(--lg-ease),
    box-shadow 200ms var(--lg-ease),
    border-color 180ms var(--lg-ease),
    color 160ms var(--lg-ease);
}

:root[data-theme='apple-liquid-glass'] button:not(:disabled):active {
  transform: scale(0.97);
}

/* Translucent Liquid Glass Sidebar */
:root[data-theme='apple-liquid-glass'] .erp-sidebar {
  background: rgba(255, 255, 255, 0.46) !important;
  backdrop-filter: blur(32px) saturate(195%) !important;
  -webkit-backdrop-filter: blur(32px) saturate(195%) !important;
  border-right: 1px solid rgba(255, 255, 255, 0.72) !important;
  box-shadow:
    inset -1px 0 0 rgba(15, 23, 42, 0.04),
    4px 0 24px rgba(15, 23, 42, 0.04);
  color: #334155 !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-brand {
  border-bottom: 1px solid rgba(15, 23, 42, 0.06) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-logo {
  background: linear-gradient(145deg, #38bdf8 0%, #007aff 55%, #5856d6 100%) !important;
  border-radius: 12px !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.65),
    0 4px 12px rgba(0, 122, 255, 0.32) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-title {
  color: #0f172a !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-subtitle {
  color: #475569 !important;
}

:root[data-theme='apple-liquid-glass'] .erp-nav-group-title {
  color: #64748b !important;
}

:root[data-theme='apple-liquid-glass'] .erp-nav-item {
  color: #334155 !important;
  border-radius: 14px !important;
}

:root[data-theme='apple-liquid-glass'] .erp-nav-item:hover {
  background: rgba(255, 255, 255, 0.56) !important;
  color: #0f172a !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8);
}

:root[data-theme='apple-liquid-glass'] .erp-nav-item[data-active='true'] {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.94) 0%, rgba(255, 255, 255, 0.78) 100%) !important;
  color: #0058cc !important;
  font-weight: 600;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.98),
    0 0 0 1px rgba(0, 122, 255, 0.22),
    0 6px 16px rgba(0, 122, 255, 0.14) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-nav-badge {
  background: rgba(0, 122, 255, 0.1) !important;
  color: #007aff !important;
  border-radius: 9999px !important;
}

:root[data-theme='apple-liquid-glass'] .erp-nav-item[data-active='true'] .erp-nav-badge {
  background: #007aff !important;
  color: #ffffff !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-footer {
  border-top: 1px solid rgba(15, 23, 42, 0.06) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-company-box {
  background: rgba(255, 255, 255, 0.62) !important;
  border-radius: 16px !important;
  border: 1px solid rgba(255, 255, 255, 0.78);
  box-shadow: var(--lg-glass-shadow);
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-company-name {
  color: #0f172a !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-company-btn {
  background: rgba(0, 122, 255, 0.1) !important;
  color: #007aff !important;
  border-radius: 9999px !important;
}

:root[data-theme='apple-liquid-glass'] .erp-sidebar-company-btn:hover {
  background: rgba(0, 122, 255, 0.18) !important;
}

/* Floating Refractive Glass Header */
:root[data-theme='apple-liquid-glass'] .erp-header {
  background: rgba(255, 255, 255, 0.54) !important;
  backdrop-filter: blur(28px) saturate(190%) !important;
  -webkit-backdrop-filter: blur(28px) saturate(190%) !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.75) !important;
  box-shadow: 0 4px 20px rgba(15, 23, 42, 0.04);
}

/* Concentric Liquid Glass Cards (cross-platform Windows Edge/Chrome & macOS) */
:root[data-theme='apple-liquid-glass'] .kingdee-card {
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.48) 100%) !important;
  backdrop-filter: blur(22px) saturate(185%) !important;
  -webkit-backdrop-filter: blur(22px) saturate(185%) !important;
  border: 1px solid rgba(255, 255, 255, 0.78) !important;
  border-radius: 20px !important;
  box-shadow: var(--lg-glass-shadow) !important;
}

/* Refractive Glass Tables */
:root[data-theme='apple-liquid-glass'] .kingdee-table th {
  background: rgba(255, 255, 255, 0.52) !important;
  color: #475569 !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07) !important;
  font-weight: 600;
}

:root[data-theme='apple-liquid-glass'] .kingdee-table td {
  color: #0f172a !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.05) !important;
  font-variant-numeric: tabular-nums;
}

:root[data-theme='apple-liquid-glass'] .kingdee-table tbody tr {
  transition: background-color 150ms var(--lg-ease);
}

:root[data-theme='apple-liquid-glass'] .kingdee-table tbody tr:hover {
  background: rgba(0, 122, 255, 0.065) !important;
}

/* Apple System Blue Glossy Capsule Buttons (exclude sidebar nav items) */
:root[data-theme='apple-liquid-glass'] .bg-\\[\\#165DFF\\]:not(.erp-nav-item) {
  background: linear-gradient(180deg, #2b95ff 0%, #007aff 100%) !important;
  color: #ffffff !important;
  border-radius: 9999px !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.45),
    0 4px 14px rgba(0, 122, 255, 0.3) !important;
}

:root[data-theme='apple-liquid-glass'] .bg-\\[\\#165DFF\\]:not(.erp-nav-item):hover {
  background: linear-gradient(180deg, #40a2ff 0%, #006be0 100%) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-ai-btn {
  background: linear-gradient(135deg, #007aff 0%, #5856d6 55%, #af52de 100%) !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.48),
    0 4px 16px rgba(88, 86, 214, 0.34) !important;
}

/* Recessed Glass Inputs & Popovers */
:root[data-theme='apple-liquid-glass'] input,
:root[data-theme='apple-liquid-glass'] select,
:root[data-theme='apple-liquid-glass'] textarea {
  background: rgba(255, 255, 255, 0.72) !important;
  border-color: rgba(15, 23, 42, 0.1) !important;
  border-radius: 12px !important;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04);
}

:root[data-theme='apple-liquid-glass'] input:focus,
:root[data-theme='apple-liquid-glass'] select:focus,
:root[data-theme='apple-liquid-glass'] textarea:focus {
  background: rgba(255, 255, 255, 0.92) !important;
  border-color: #007aff !important;
  box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.2) !important;
  outline: none !important;
}

:root[data-theme='apple-liquid-glass'] .erp-popover {
  background: rgba(255, 255, 255, 0.78) !important;
  backdrop-filter: blur(30px) saturate(200%) !important;
  -webkit-backdrop-filter: blur(30px) saturate(200%) !important;
  border: 1px solid rgba(255, 255, 255, 0.85) !important;
  border-radius: 18px !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.95),
    0 18px 42px rgba(15, 23, 42, 0.14) !important;
}

:root[data-theme='apple-liquid-glass'] .erp-modal-panel,
:root[data-theme='apple-liquid-glass'] .fixed.inset-0.z-50 > div:not(.fixed) {
  background: rgba(255, 255, 255, 0.82) !important;
  backdrop-filter: blur(32px) saturate(200%) !important;
  -webkit-backdrop-filter: blur(32px) saturate(200%) !important;
  border: 1px solid rgba(255, 255, 255, 0.85) !important;
  border-radius: 24px !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.95),
    0 24px 60px rgba(15, 23, 42, 0.18) !important;
}

@media (prefers-reduced-motion: reduce) {
  :root[data-theme='apple-liquid-glass'] * {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
`;

export function ensureHotThemesDir(): void {
  fs.mkdirSync(THEMES_DIR, { recursive: true });
  // Auto-seed or upgrade Apple Liquid Glass when built-in version advances
  const lgDir = path.join(THEMES_DIR, APPLE_LIQUID_GLASS_MANIFEST.id);
  const lgManifest = path.join(lgDir, 'theme.json');
  const lgCss = path.join(lgDir, 'theme.css');
  let needsWrite = !fs.existsSync(lgManifest) || !fs.existsSync(lgCss);
  if (!needsWrite) {
    try {
      const existing = JSON.parse(fs.readFileSync(lgManifest, 'utf8')) as { version?: string };
      if (existing.version !== APPLE_LIQUID_GLASS_MANIFEST.version) {
        needsWrite = true;
      }
    } catch {
      needsWrite = true;
    }
  }
  if (needsWrite) {
    fs.mkdirSync(lgDir, { recursive: true });
    fs.writeFileSync(lgManifest, JSON.stringify(APPLE_LIQUID_GLASS_MANIFEST, null, 2), 'utf8');
    fs.writeFileSync(lgCss, APPLE_LIQUID_GLASS_CSS, 'utf8');
  }
}

export function validateThemeSlug(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim().toLowerCase();
  return THEME_ID_RE.test(trimmed) ? trimmed : null;
}

function sanitizeHotCss(rawCss: string): { ok: true; css: string } | { ok: false; error: string } {
  if (typeof rawCss !== 'string' || rawCss.trim().length === 0) {
    return { ok: false, error: '主题 CSS 内容不能为空' };
  }
  if (Buffer.byteLength(rawCss, 'utf8') > MAX_CSS_BYTES) {
    return { ok: false, error: '主题 CSS 大小不能超过 256KB' };
  }
  // Prevent script tag injection or remote external @import / javascript: URLs
  if (/<\/?script/i.test(rawCss) || /javascript\s*:/i.test(rawCss)) {
    return { ok: false, error: '主题 CSS 包含不安全内容，已拦截' };
  }
  if (/@import\s+(?:url\s*\()?\s*['"]?https?:/i.test(rawCss)) {
    return { ok: false, error: '离线安全策略禁止主题 CSS 引入外部网络 @import' };
  }
  return { ok: true, css: rawCss };
}

export function listHotDeployedThemes(): ThemeMeta[] {
  ensureHotThemesDir();
  const result: ThemeMeta[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(THEMES_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const slug = validateThemeSlug(ent.name);
    if (!slug || BUILTIN_IDS.has(slug)) continue;
    const manifestPath = path.join(THEMES_DIR, slug, 'theme.json');
    const cssPath = path.join(THEMES_DIR, slug, 'theme.css');
    if (!fs.existsSync(manifestPath) || !fs.existsSync(cssPath)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<ThemeMeta>;
      const stat = fs.statSync(cssPath);
      result.push({
        id: slug,
        name: String(raw.name || slug).slice(0, 50),
        englishName: String(raw.englishName || slug).slice(0, 60),
        tag: String(raw.tag || '热部署主题').slice(0, 24),
        description: String(raw.description || '外部热部署自定义主题包').slice(0, 220),
        isDark: Boolean(raw.isDark),
        traits: Array.isArray(raw.traits)
          ? raw.traits.map((t) => String(t).slice(0, 24)).slice(0, 6)
          : ['热部署'],
        source: 'hot-deployed',
        version: String(raw.version || '1.0.0').slice(0, 20),
        updatedAt: String(Math.floor(stat.mtimeMs)),
        preview: {
          sidebar: raw.preview?.sidebar || '#FFFFFF',
          canvas: raw.preview?.canvas || '#F4F6FA',
          card: raw.preview?.card || '#FFFFFF',
          accent: raw.preview?.accent || '#007AFF',
          text: raw.preview?.text || '#0F172A',
          border: raw.preview?.border || 'rgba(0,0,0,0.08)',
        },
      });
    } catch {
      // skip malformed manifest
    }
  }
  return result;
}

export function listAllThemes(): ThemeMeta[] {
  return [...BUILTIN_THEMES, ...listHotDeployedThemes()];
}

export function isKnownThemeId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  return listAllThemes().some((t) => t.id === id);
}

export function getHotThemeCss(id: string): string | null {
  const slug = validateThemeSlug(id);
  if (!slug || BUILTIN_IDS.has(slug)) return null;
  const cssPath = path.join(THEMES_DIR, slug, 'theme.css');
  if (!fs.existsSync(cssPath)) return null;
  return fs.readFileSync(cssPath, 'utf8');
}

export function installHotTheme(input: {
  id: unknown;
  name: unknown;
  englishName?: unknown;
  tag?: unknown;
  description?: unknown;
  isDark?: unknown;
  version?: unknown;
  traits?: unknown;
  preview?: Partial<ThemeMeta['preview']>;
  css: unknown;
}): { ok: true; theme: ThemeMeta } | { ok: false; error: string } {
  const slug = validateThemeSlug(input.id);
  if (!slug) {
    return { ok: false, error: '主题 ID 仅支持小写字母、数字和连字符（2~41 位），如 my-glass-theme' };
  }
  if (BUILTIN_IDS.has(slug)) {
    return { ok: false, error: `不能覆盖内置主题「${slug}」，请使用新的主题 ID` };
  }
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 50) : '';
  if (!name) {
    return { ok: false, error: '请填写主题显示名称' };
  }
  const cssCheck = sanitizeHotCss(typeof input.css === 'string' ? input.css : '');
  if (!cssCheck.ok) return cssCheck;

  ensureHotThemesDir();
  const dir = path.join(THEMES_DIR, slug);
  fs.mkdirSync(dir, { recursive: true });

  const manifest: Omit<ThemeMeta, 'source' | 'updatedAt'> = {
    id: slug,
    name,
    englishName: typeof input.englishName === 'string' && input.englishName.trim() ? input.englishName.trim().slice(0, 60) : slug,
    tag: typeof input.tag === 'string' && input.tag.trim() ? input.tag.trim().slice(0, 24) : '热部署主题',
    description: typeof input.description === 'string' ? input.description.trim().slice(0, 220) : '外部热部署主题包',
    isDark: Boolean(input.isDark),
    version: typeof input.version === 'string' && input.version.trim() ? input.version.trim().slice(0, 20) : '1.0.0',
    traits: Array.isArray(input.traits)
      ? input.traits.map((t) => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 6)
      : ['热部署'],
    preview: {
      sidebar: input.preview?.sidebar || '#FFFFFF',
      canvas: input.preview?.canvas || '#F4F6FA',
      card: input.preview?.card || '#FFFFFF',
      accent: input.preview?.accent || '#007AFF',
      text: input.preview?.text || '#0F172A',
      border: input.preview?.border || 'rgba(0,0,0,0.08)',
    },
  };

  fs.writeFileSync(path.join(dir, 'theme.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'theme.css'), cssCheck.css, 'utf8');

  const stat = fs.statSync(path.join(dir, 'theme.css'));
  return {
    ok: true,
    theme: {
      ...manifest,
      source: 'hot-deployed',
      updatedAt: String(Math.floor(stat.mtimeMs)),
    },
  };
}

export function uninstallHotTheme(id: string): { ok: true } | { ok: false; error: string } {
  const slug = validateThemeSlug(id);
  if (!slug) return { ok: false, error: '无效的主题 ID' };
  if (BUILTIN_IDS.has(slug)) return { ok: false, error: '内置基础主题不可卸载' };
  const dir = path.join(THEMES_DIR, slug);
  if (!fs.existsSync(dir)) return { ok: false, error: '热部署主题不存在' };
  fs.rmSync(dir, { recursive: true, force: true });
  return { ok: true };
}
