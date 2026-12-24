import React, { useEffect, useState } from 'react';
import { Lock, User, ShieldCheck, ArrowRight, Building2, RefreshCw } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { resolveBrandDisplay } from '../themes/themeRegistry';

export const LoginScreen: React.FC = () => {
  const { publicCompanies, login, logoutReason, clearLogoutReason } = useERP();
  const [companyId, setCompanyId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!companyId && publicCompanies.length > 0) {
      setCompanyId(publicCompanies[0].id);
    }
  }, [publicCompanies, companyId]);

  const loadCaptcha = async () => {
    try {
      const res = await fetch('/api/auth/captcha', { credentials: 'include' });
      const data = await res.json();
      if (data.captchaId && data.svg) {
        setCaptchaId(data.captchaId);
        setCaptchaSvg(data.svg);
        setCaptchaAnswer('');
      }
    } catch {
      // ignore
    }
  };

  const selectedCompany = publicCompanies.find((c) => c.id === companyId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!companyId) {
      setError('请选择所属公司账套');
      return;
    }
    setSubmitting(true);
    const res = await login(
      companyId,
      username,
      password,
      captchaRequired ? captchaId : undefined,
      captchaRequired ? captchaAnswer : undefined
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || '登录失败');
      if (res.captchaRequired) {
        setCaptchaRequired(true);
        await loadCaptcha();
      }
    }
  };

  const brandCompany = selectedCompany || publicCompanies[0];
  const loginBrand = resolveBrandDisplay(brandCompany, brandCompany?.brand);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F1B33] via-[#132A57] to-[#165DFF] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 overflow-hidden">
        {/* Left Brand Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-[#0F2C67] to-[#165DFF] p-8 text-white flex flex-col justify-between">
          <div>
            {loginBrand.logoImageUrl ? (
              <img
                src={loginBrand.logoImageUrl}
                alt={loginBrand.title}
                className="w-11 h-11 rounded-xl object-cover bg-white/90 shadow"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center font-bold text-xl">
                {loginBrand.logoText}
              </div>
            )}
            <h1 className="text-2xl font-bold mt-5">{loginBrand.title}</h1>
            <p className="text-sm text-blue-100 mt-2">{loginBrand.subtitle}</p>
          </div>
          <div className="mt-8 flex items-center gap-2 text-xs text-blue-100">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <span>多公司隔离 · 防爆破认证</span>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-7 p-8 space-y-5">
          <h2 className="text-xl font-bold text-slate-900">企业账套登录</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {logoutReason && (
              <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-2">
                <span>🔒 {logoutReason}</span>
                <button
                  type="button"
                  onClick={clearLogoutReason}
                  className="text-amber-600 hover:underline shrink-0"
                >
                  关闭
                </button>
              </div>
            )}
            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                所属公司账套 *
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <select
                  value={companyId}
                  onChange={(e) => {
                    setError('');
                    setCompanyId(e.target.value);
                  }}
                  required
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-medium rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-[#165DFF]"
                >
                  {publicCompanies.length === 0 && (
                    <option value="">正在连接后端服务...</option>
                  )}
                  {publicCompanies.map((co) => (
                    <option key={co.id} value={co.id}>
                      {co.name} ({co.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">登录账号 *</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF]"
                  placeholder="登录账号"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">登录密码 *</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF]"
                  placeholder="登录密码"
                />
              </div>
            </div>

            {captchaRequired && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  图形验证码 *
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    value={captchaAnswer}
                    onChange={(e) => setCaptchaAnswer(e.target.value)}
                    required
                    maxLength={6}
                    placeholder="输入右侧 4 位验证码"
                    className="flex-1 px-3 py-2.5 text-sm font-mono uppercase rounded-lg border border-slate-200 focus:outline-none focus:border-[#165DFF]"
                  />
                  {captchaSvg && (
                    <button
                      type="button"
                      onClick={loadCaptcha}
                      title="点击刷新验证码"
                      className="rounded-lg border border-slate-200 overflow-hidden shrink-0 hover:opacity-85"
                      dangerouslySetInnerHTML={{ __html: captchaSvg }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={loadCaptcha}
                    title="刷新验证码"
                    className="p-2.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !companyId}
              className="w-full py-2.5 rounded-lg bg-[#165DFF] text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 shadow-sm"
            >
              {submitting
                ? '验证中...'
                : `登录${selectedCompany ? `「${selectedCompany.shortName}」` : ''}`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
