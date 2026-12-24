import React, { useState } from 'react';
import { Check, Lock, Palette, RefreshCw, RotateCcw } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { getThemeMeta } from '../themes/themeRegistry';
import { AnimatedPopover } from './MotionPrimitives';

interface Props {
  onOpenAdminThemes?: () => void;
}

export const ThemeSwitcher: React.FC<Props> = ({ onOpenAdminThemes }) => {
  const {
    themes,
    uiSettings,
    activeThemeId,
    userThemeOverride,
    setUserThemeOverride,
    refreshThemes,
    currentUser,
  } = useERP();
  const [open, setOpen] = useState(false);

  const currentMeta = getThemeMeta(themes, activeThemeId);
  const canOverride = uiSettings.allowUserThemeOverride;
  const isAdmin = Boolean(currentUser?.isSuperAdmin || currentUser?.isSystemAdmin || currentUser?.isCompanyAdmin);

  if (!canOverride && !isAdmin) {
    return null;
  }

  return (
    <div className="relative">
      <button
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refreshThemes();
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200/80 transition-colors"
        title={`当前主题：${currentMeta.name}`}
      >
        <Palette className="w-3.5 h-3.5" />
        <span className="hidden xl:inline max-w-[110px] truncate">
          {currentMeta.name.split(' · ')[0]}
        </span>
        {!canOverride && <Lock className="w-3 h-3 text-amber-500" />}
      </button>

      <AnimatedPopover
        open={open}
        onClose={() => setOpen(false)}
        className="mt-2 w-76 bg-white rounded-xl shadow-xl border border-slate-200 p-2.5 space-y-2"
      >
            <div className="flex items-center justify-between px-1.5 pt-0.5 pb-1 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-800">
                界面主题库 ({themes.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => refreshThemes()}
                  title="热扫描 data/themes/ 新主题"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
                {canOverride && userThemeOverride && (
                  <button
                    onClick={() => {
                      setUserThemeOverride(null);
                      setOpen(false);
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    恢复默认
                  </button>
                )}
              </div>
            </div>

            {!canOverride && (
              <div className="px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200/80 text-[11px] text-amber-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>超管已锁定全员统一主题</span>
              </div>
            )}

            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-0.5">
              {themes.map((t) => {
                const isSelected = activeThemeId === t.id;
                const isCompanyDefault = uiSettings.defaultThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    disabled={!canOverride}
                    onClick={() => {
                      setUserThemeOverride(t.id);
                      setOpen(false);
                    }}
                    className={`w-full text-left p-2 rounded-lg border flex items-center gap-2.5 transition-all ${
                      isSelected
                        ? 'border-blue-500/60 bg-blue-50/50'
                        : 'border-slate-200/80 hover:border-slate-300'
                    } ${!canOverride ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    {/* Mini Theme Swatch */}
                    <div
                      className="w-9 h-7 rounded-md overflow-hidden border shrink-0 flex"
                      style={{ borderColor: t.preview.border, background: t.preview.canvas }}
                    >
                      <div className="w-2.5 h-full" style={{ background: t.preview.sidebar }} />
                      <div className="flex-1 p-1 flex flex-col justify-between">
                        <div
                          className="h-1.5 w-4 rounded-sm"
                          style={{ background: t.preview.accent }}
                        />
                        <div
                          className="h-2.5 w-full rounded-sm"
                          style={{ background: t.preview.card }}
                        />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {t.name}
                        </span>
                        {t.source === 'hot-deployed' && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-sky-50 text-sky-600 border border-sky-200/70 shrink-0">
                            热部署
                          </span>
                        )}
                        {isCompanyDefault && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 shrink-0">
                            默认
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{t.tag}</div>
                    </div>

                    {isSelected && <Check className="w-4 h-4 text-[#165DFF] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {currentUser?.isSuperAdmin && onOpenAdminThemes && (
              <div className="pt-1.5 border-t border-slate-100">
                <button
                  onClick={() => {
                    setOpen(false);
                    onOpenAdminThemes();
                  }}
                  className="w-full py-1.5 rounded-lg text-xs font-medium text-[#165DFF] hover:bg-blue-50 text-center"
                >
                  控制面板 · 热部署与统一设置 →
                </button>
              </div>
            )}
      </AnimatedPopover>
    </div>
  );
};
