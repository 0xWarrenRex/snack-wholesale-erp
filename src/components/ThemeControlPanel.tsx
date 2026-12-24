import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Flame,
  Image as ImageIcon,
  Lock,
  Palette,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { BrandSettings, ThemeId } from '../types/erp';
import { DEFAULT_BRAND_SETTINGS, resolveBrandDisplay } from '../themes/themeRegistry';
import { AnimatedModal } from './MotionPrimitives';

const SAMPLE_CSS = `:root[data-theme='custom-mint'] body,
:root[data-theme='custom-mint'] .erp-shell {
  background-color: #f0fdf4 !important;
}
:root[data-theme='custom-mint'] .bg-\\[\\#165DFF\\] {
  background-color: #059669 !important;
}`;

export const ThemeControlPanel: React.FC = () => {
  const {
    currentUser,
    activeCompany,
    themes,
    uiSettings,
    activeThemeId,
    setUserThemeOverride,
    updateCompanyThemeSettings,
    updateCompanyBrandSettings,
    refreshThemes,
    installHotTheme,
    uninstallHotTheme,
  } = useERP();
  const isSystemAdmin = Boolean(currentUser?.isSystemAdmin);
  const isSuperAdmin = Boolean(currentUser?.isSystemAdmin || currentUser?.isCompanyAdmin || currentUser?.isSuperAdmin);

  const [selectedDefault, setSelectedDefault] = useState<ThemeId>(uiSettings.defaultThemeId);
  const [allowOverride, setAllowOverride] = useState<boolean>(uiSettings.allowUserThemeOverride);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [msg, setMsg] = useState<string>('');
  const [errMsg, setErrMsg] = useState<string>('');

  // Brand settings state (per company)
  const initialBrand: BrandSettings = uiSettings.brand || DEFAULT_BRAND_SETTINGS;
  const [brandName, setBrandName] = useState(initialBrand.brandName);
  const [brandSubtitle, setBrandSubtitle] = useState(initialBrand.brandSubtitle);
  const [logoText, setLogoText] = useState(initialBrand.logoText);
  const [logoImageUrl, setLogoImageUrl] = useState(initialBrand.logoImageUrl);
  const [followCompanyName, setFollowCompanyName] = useState(initialBrand.followCompanyName);
  const [savingBrand, setSavingBrand] = useState(false);

  useEffect(() => {
    const b = uiSettings.brand || DEFAULT_BRAND_SETTINGS;
    setBrandName(b.brandName);
    setBrandSubtitle(b.brandSubtitle);
    setLogoText(b.logoText);
    setLogoImageUrl(b.logoImageUrl);
    setFollowCompanyName(b.followCompanyName);
  }, [activeCompany?.id, uiSettings.brand]);

  const previewBrand = resolveBrandDisplay(activeCompany, {
    brandName,
    brandSubtitle,
    logoText,
    logoImageUrl,
    followCompanyName,
  });

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/.test(file.type)) {
      setErrMsg('仅支持 PNG / JPG / WebP / GIF 图片格式');
      return;
    }
    if (file.size > 200 * 1024) {
      setErrMsg('Logo 图片大小不能超过 200KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoImageUrl(reader.result);
        setErrMsg('');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveBrand = async () => {
    setSavingBrand(true);
    setErrMsg('');
    const res = await updateCompanyBrandSettings({
      brandName: brandName.trim(),
      brandSubtitle: brandSubtitle.trim(),
      logoText: logoText.trim(),
      logoImageUrl,
      followCompanyName,
    });
    setSavingBrand(false);
    if (res.ok) {
      flashMsg('当前公司的品牌 Logo 与系统名称已保存并立即生效');
    } else {
      setErrMsg(res.error || '品牌保存失败');
    }
  };

  // Hot-install modal state
  const [installOpen, setInstallOpen] = useState(false);
  const [hotId, setHotId] = useState('');
  const [hotName, setHotName] = useState('');
  const [hotTag, setHotTag] = useState('热部署主题');
  const [hotDesc, setHotDesc] = useState('');
  const [hotAccent, setHotAccent] = useState('#007AFF');
  const [hotDark, setHotDark] = useState(false);
  const [hotCss, setHotCss] = useState(SAMPLE_CSS);
  const [installing, setInstalling] = useState(false);

  const flashMsg = (text: string) => {
    setErrMsg('');
    setMsg(text);
    setTimeout(() => setMsg(''), 3500);
  };

  const handleSave = async () => {
    setSaving(true);
    setErrMsg('');
    const res = await updateCompanyThemeSettings({
      defaultThemeId: selectedDefault,
      allowUserThemeOverride: allowOverride,
    });
    setSaving(false);
    if (res.ok) {
      if (!allowOverride) {
        setUserThemeOverride(null);
      }
      flashMsg('企业主题策略已保存并立即生效');
    } else {
      setErrMsg(res.error || '保存失败');
    }
  };

  const handleScan = async () => {
    setScanning(true);
    await refreshThemes();
    setScanning(false);
    flashMsg('已完成 data/themes/ 目录热扫描，最新主题包已同步');
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'manifest' | 'css'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (kind === 'css') {
      setHotCss(text);
    } else {
      try {
        const parsed = JSON.parse(text);
        if (parsed.id) setHotId(String(parsed.id));
        if (parsed.name) setHotName(String(parsed.name));
        if (parsed.tag) setHotTag(String(parsed.tag));
        if (parsed.description) setHotDesc(String(parsed.description));
        if (parsed.preview?.accent) setHotAccent(String(parsed.preview.accent));
        setHotDark(Boolean(parsed.isDark));
      } catch {
        setErrMsg('theme.json 格式不正确，请检查 JSON 语法');
      }
    }
    e.target.value = '';
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setInstalling(true);
    setErrMsg('');
    const res = await installHotTheme({
      id: hotId.trim().toLowerCase(),
      name: hotName.trim(),
      tag: hotTag.trim() || '热部署主题',
      description: hotDesc.trim() || '外部热部署自定义主题包',
      isDark: hotDark,
      traits: ['零重启热部署', hotDark ? '暗色模式' : '亮色模式'],
      preview: {
        sidebar: hotDark ? '#111827' : '#FFFFFF',
        canvas: hotDark ? '#0B0F19' : '#F4F6FA',
        card: hotDark ? '#1F2937' : '#FFFFFF',
        accent: hotAccent,
        text: hotDark ? '#F8FAFC' : '#0F172A',
        border: hotDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
      },
      css: hotCss,
    });
    setInstalling(false);
    if (res.ok) {
      setInstallOpen(false);
      flashMsg(`主题「${hotName}」已热部署上线，无需重启立即生效`);
      if (uiSettings.allowUserThemeOverride) {
        setUserThemeOverride(hotId.trim().toLowerCase());
      }
    } else {
      setErrMsg(res.error || '热安装失败');
    }
  };

  const handleUninstall = async (id: string, name: string) => {
    if (!window.confirm(`确认卸载热部署主题「${name}」？`)) return;
    const res = await uninstallHotTheme(id);
    if (res.ok) {
      if (selectedDefault === id) setSelectedDefault('kingdee-classic');
      flashMsg(`已热卸载主题「${name}」`);
    } else {
      setErrMsg(res.error || '卸载失败');
    }
  };

  return (
    <div className="space-y-4">
      {/* Per-Company Brand Logo & Name Customization */}
      <div className="kingdee-card p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {previewBrand.logoImageUrl ? (
              <img
                src={previewBrand.logoImageUrl}
                alt={previewBrand.title}
                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#165DFF] to-[#36CFC9] text-white font-bold text-base flex items-center justify-center shadow-sm shrink-0">
                {previewBrand.logoText}
              </div>
            )}
            <div>
              <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                {previewBrand.title}
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-[#165DFF] border border-blue-200 font-medium">
                  实时预览 · {activeCompany?.shortName}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{previewBrand.subtitle}</div>
            </div>
          </div>

          {isSuperAdmin && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setFollowCompanyName((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  followCompanyName
                    ? 'bg-blue-50 border-blue-200 text-[#165DFF]'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                {followCompanyName ? '已开启：随公司名称自动变换' : '随公司名称自动变换'}
              </button>
              <button
                type="button"
                onClick={handleSaveBrand}
                disabled={savingBrand}
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60 shadow-sm"
              >
                {savingBrand ? '保存中...' : '保存品牌设置'}
              </button>
            </div>
          )}
        </div>

        {isSuperAdmin && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                系统名称 {followCompanyName && <span className="text-slate-400">(自动跟随公司名)</span>}
              </label>
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                disabled={followCompanyName}
                placeholder="如 星辰食批云 ERP"
                maxLength={30}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">副标题</label>
              <input
                value={brandSubtitle}
                onChange={(e) => setBrandSubtitle(e.target.value)}
                placeholder="如 零食批发智能进销存 · 2026"
                maxLength={40}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">文字 Logo (1~2字)</label>
              <input
                value={logoText}
                onChange={(e) => setLogoText(e.target.value)}
                disabled={followCompanyName}
                placeholder="星"
                maxLength={2}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">自定义图片 Logo (≤200KB)</label>
              <div className="flex items-center gap-2">
                <label className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer flex items-center justify-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  {logoImageUrl ? '更换图片' : '上传 PNG/JPG'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {logoImageUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoImageUrl('')}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs"
                    title="移除图片恢复文字 Logo"
                  >
                    清除
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Company-wide Policy & Hot-Deploy Toolbar */}
      <div className="kingdee-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              企业主题库 · 支持热部署
              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                <Flame className="w-3 h-3" />
                data/themes/ 零重启热更新
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              将主题目录放入 data/themes/ 或在线上传即可热加载，支持超管统一锁定全员视觉风格
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            热扫描刷新
          </button>

          {isSystemAdmin && (
            <button
              type="button"
              onClick={() => {
                setErrMsg('');
                setInstallOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100"
            >
              <Upload className="w-3.5 h-3.5" />
              热安装主题包
            </button>
          )}
          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => setAllowOverride((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  allowOverride
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {allowOverride ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {allowOverride ? '允许员工自选' : '锁定全员统一'}
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60 shadow-sm"
              >
                {saving ? '保存中...' : '保存企业默认'}
              </button>
            </>
          )}
        </div>
      </div>

      {msg && (
        <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {errMsg}
        </div>
      )}

      {/* Theme Library Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {themes.map((theme) => {
          const isDefault = selectedDefault === theme.id;
          const isLiveActive = activeThemeId === theme.id;
          const isHot = theme.source === 'hot-deployed';

          return (
            <div
              key={theme.id}
              onClick={() => isSuperAdmin && setSelectedDefault(theme.id)}
              className={`kingdee-card p-4 flex flex-col justify-between gap-4 transition-all ${
                isSuperAdmin ? 'cursor-pointer' : ''
              } ${
                isDefault
                  ? 'ring-2 ring-[#165DFF] border-[#165DFF]'
                  : 'hover:border-slate-300'
              }`}
            >
              <div className="space-y-3">
                {/* Visual Mini UI Mockup */}
                <div
                  className="h-28 rounded-xl border overflow-hidden flex shadow-inner relative"
                  style={{
                    backgroundColor: theme.preview.canvas,
                    borderColor: theme.preview.border,
                    backgroundImage:
                      theme.id === 'apple-liquid-glass'
                        ? 'radial-gradient(at 15% 15%, rgba(147,197,253,0.6), transparent 60%), radial-gradient(at 85% 80%, rgba(196,181,253,0.55), transparent 60%)'
                        : undefined,
                  }}
                >
                  <div
                    className="w-12 p-1.5 flex flex-col gap-1.5 border-r"
                    style={{
                      backgroundColor: theme.preview.sidebar,
                      borderColor: theme.preview.border,
                    }}
                  >
                    <div
                      className="w-5 h-5 rounded-md"
                      style={{ backgroundColor: theme.preview.accent }}
                    />
                    <div
                      className="h-1.5 w-full rounded opacity-80 mt-1.5"
                      style={{ backgroundColor: theme.preview.accent }}
                    />
                    <div
                      className="h-1.5 w-7 rounded opacity-25"
                      style={{ backgroundColor: theme.preview.text }}
                    />
                  </div>
                  <div className="flex-1 p-2 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <div
                        className="h-2 w-16 rounded opacity-70"
                        style={{ backgroundColor: theme.preview.text }}
                      />
                      <div
                        className="h-3.5 w-10 rounded-full"
                        style={{ backgroundColor: theme.preview.accent }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="h-7 rounded-md p-1 border"
                          style={{
                            backgroundColor: theme.preview.card,
                            borderColor: theme.preview.border,
                          }}
                        />
                      ))}
                    </div>
                    <div
                      className="flex-1 rounded-md border"
                      style={{
                        backgroundColor: theme.preview.card,
                        borderColor: theme.preview.border,
                      }}
                    />
                  </div>
                </div>

                {/* Metadata */}
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="font-semibold text-sm text-slate-900 truncate" title={theme.name}>
                      {theme.name}
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0 ${
                        isHot
                          ? 'bg-sky-50 text-sky-700 border border-sky-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isHot ? `热部署 v${theme.version || '1.0'}` : theme.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed line-clamp-3">
                    {theme.description}
                  </p>
                </div>

                {/* Craft Traits */}
                <div className="flex flex-wrap gap-1">
                  {theme.traits.map((tr) => (
                    <span
                      key={tr}
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200/80 text-slate-600"
                    >
                      <Sparkles className="w-2.5 h-2.5 text-indigo-500" />
                      {tr}
                    </span>
                  ))}
                </div>
              </div>

              {/* Action Footer */}
              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                {uiSettings.allowUserThemeOverride ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setUserThemeOverride(theme.id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                      isLiveActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isLiveActive ? '当前预览中' : '立即预览'}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    {isLiveActive ? '生效中' : '超管锁定'}
                  </span>
                )}

                <div className="flex items-center gap-1.5">
                  {isSystemAdmin && isHot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUninstall(theme.id, theme.name);
                      }}
                      title="卸载该热部署主题"
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {isSuperAdmin && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-medium ${
                        isDefault ? 'text-[#165DFF]' : 'text-slate-400'
                      }`}
                    >
                      {isDefault && <Check className="w-3.5 h-3.5" />}
                      {isDefault ? '默认' : '设为默认'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hot-Install Theme Modal (System Super Admin Only) */}
      <AnimatedModal
        open={installOpen && isSystemAdmin}
        onClose={() => setInstallOpen(false)}
        maxWidthClass="max-w-xl"
        panelClassName="border border-slate-200"
      >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#165DFF]" />
                在线热安装 / 更新主题包（零重启生效）
              </div>
              <button
                onClick={() => setInstallOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleInstall} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
              <div className="flex items-center gap-2 text-xs">
                <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer font-medium">
                  导入 theme.json
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => handleFileUpload(e, 'manifest')}
                    className="hidden"
                  />
                </label>
                <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer font-medium">
                  导入 theme.css
                  <input
                    type="file"
                    accept=".css"
                    onChange={(e) => handleFileUpload(e, 'css')}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    主题 ID（小写英文/连字符）*
                  </label>
                  <input
                    required
                    value={hotId}
                    onChange={(e) => setHotId(e.target.value)}
                    placeholder="如 custom-mint"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    主题名称 *
                  </label>
                  <input
                    required
                    value={hotName}
                    onChange={(e) => setHotName(e.target.value)}
                    placeholder="如 清新薄荷主题"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">标签</label>
                  <input
                    value={hotTag}
                    onChange={(e) => setHotTag(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">主色预览</label>
                  <input
                    type="color"
                    value={hotAccent}
                    onChange={(e) => setHotAccent(e.target.value)}
                    className="w-full h-9 rounded-lg border border-slate-200 p-1"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hotDark}
                      onChange={(e) => setHotDark(e.target.checked)}
                    />
                    暗色主题
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">简介</label>
                <input
                  value={hotDesc}
                  onChange={(e) => setHotDesc(e.target.value)}
                  placeholder="简要说明主题风格"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  样式表 CSS（作用于 :root[data-theme=&apos;你的ID&apos;]）*
                </label>
                <textarea
                  required
                  rows={6}
                  value={hotCss}
                  onChange={(e) => setHotCss(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInstallOpen(false)}
                  className="px-4 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={installing}
                  className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  {installing ? '部署中...' : '立即热部署上线'}
                </button>
              </div>
            </form>
      </AnimatedModal>
    </div>
  );
};
