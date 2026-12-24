import { BrandSettings, CompanyInfo, ThemeId, ThemeMeta } from '../types/erp';

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  brandName: '星辰食批云 ERP',
  brandSubtitle: '零食批发智能进销存 · 2026',
  logoText: '星',
  logoImageUrl: '',
  followCompanyName: false,
};

export function resolveBrandDisplay(
  company?: CompanyInfo | null,
  brand?: BrandSettings | null
): {
  title: string;
  subtitle: string;
  logoText: string;
  logoImageUrl: string;
} {
  const b = brand || company?.brand || DEFAULT_BRAND_SETTINGS;
  const follow = Boolean(b.followCompanyName);

  if (follow && company) {
    const title = company.shortName || company.name || DEFAULT_BRAND_SETTINGS.brandName;
    const subtitle =
      b.brandSubtitle?.trim() || `${company.name} · ${company.code}`;
    const logoText =
      (company.shortName || company.name || '星').trim().slice(0, 1);
    return {
      title,
      subtitle,
      logoText,
      logoImageUrl: b.logoImageUrl || '',
    };
  }

  return {
    title: b.brandName?.trim() || DEFAULT_BRAND_SETTINGS.brandName,
    subtitle: b.brandSubtitle?.trim() || DEFAULT_BRAND_SETTINGS.brandSubtitle,
    logoText: b.logoText?.trim() || (b.brandName?.trim() || '星').slice(0, 1),
    logoImageUrl: b.logoImageUrl || '',
  };
}

export const DEFAULT_THEME_ID: ThemeId = 'kingdee-classic';

export const BUILTIN_THEME_LIBRARY: ThemeMeta[] = [
  {
    id: 'kingdee-classic',
    name: '星辰经典 · 商务蓝',
    englishName: 'Kingdee Classic',
    tag: '经典原版',
    description: '保留现有金蝶精斗云 / AI 星辰 2026 商务深蓝侧边栏与高密度表格布局。',
    isDark: false,
    source: 'builtin',
    version: '2.0.0',
    traits: ['深海蓝侧边栏', '经典高密度表格', '原版配色体系'],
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
    source: 'builtin',
    version: '2.0.0',
    traits: ['多层半透明阴影', 'cubic-bezier(0.23,1,0.32,1)', 'scale(0.97) 触觉按压', '轻量通透侧栏'],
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
    source: 'builtin',
    version: '2.0.0',
    traits: ['曜石暗色层次', '顶部 1px 玻璃高光', 'Linear 靛蓝主色', '防眩光等宽数字'],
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

export function getThemeMeta(themes: ThemeMeta[], id?: string | null): ThemeMeta {
  return themes.find((t) => t.id === id) || themes[0] || BUILTIN_THEME_LIBRARY[0];
}

export function getUserThemeStorageKey(companyId?: string | null): string {
  return `erp_user_theme_${companyId || 'default'}`;
}

export function readStoredUserTheme(companyId?: string | null): ThemeId | null {
  try {
    const raw = window.localStorage.getItem(getUserThemeStorageKey(companyId));
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function writeStoredUserTheme(companyId: string | null | undefined, themeId: ThemeId | null): void {
  try {
    const key = getUserThemeStorageKey(companyId);
    if (!themeId) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, themeId);
    }
  } catch {
    // ignore storage errors
  }
}

const HOT_THEME_LINK_ID = 'erp-hot-theme-stylesheet';

export function applyThemeToDocument(themeId: ThemeId, meta?: ThemeMeta): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', themeId);

  const existingLink = document.getElementById(HOT_THEME_LINK_ID) as HTMLLinkElement | null;
  if (meta?.source === 'hot-deployed') {
    const href = `/api/themes/${encodeURIComponent(themeId)}/style.css?v=${encodeURIComponent(
      meta.updatedAt || Date.now()
    )}`;
    if (existingLink) {
      if (existingLink.getAttribute('href') !== href) {
        existingLink.setAttribute('href', href);
      }
    } else {
      const link = document.createElement('link');
      link.id = HOT_THEME_LINK_ID;
      link.rel = 'stylesheet';
      link.href = href;
      document.head.appendChild(link);
    }
  } else if (existingLink) {
    existingLink.remove();
  }
}
