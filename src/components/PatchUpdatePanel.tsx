import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  Cpu,
  History,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useERP } from '../store/ERPContext';

interface PatchHistoryEntry {
  id: string;
  version: string;
  previousVersion: string;
  appliedAt: string;
  operator: string;
  changelog: string;
  fileCount: number;
  backendUpdated: boolean;
  backupId: string;
  rolledBack?: boolean;
}

interface PatchStatus {
  currentVersion: string;
  installRoot: string;
  history: PatchHistoryEntry[];
}

interface ParsedPatchPreview {
  version: string;
  releasedAt: string;
  changelog: string;
  fileCount: number;
  frontendOnly?: boolean;
  bundleSha256: string;
  rawObj: unknown;
}

interface MemoryStatus {
  rssMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
  heapLimitMB: number;
  lowMemMode: boolean;
  gcAvailable: boolean;
  totalReclaims: number;
  lastReclaim: {
    time: string;
    reason: string;
    beforeRssMB: number;
    afterRssMB: number;
  } | null;
}

export const PatchUpdatePanel: React.FC = () => {
  const { currentUser } = useERP();
  const isSuperAdmin = Boolean(currentUser?.isSystemAdmin);

  const [status, setStatus] = useState<PatchStatus | null>(null);
  const [memStatus, setMemStatus] = useState<MemoryStatus | null>(null);
  const [reclaiming, setReclaiming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pullUrl, setPullUrl] = useState('');
  const [preview, setPreview] = useState<ParsedPatchPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadStatus = async () => {
    setLoading(true);
    try {
      const [res, memRes] = await Promise.all([
        fetch('/api/patches/status', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XingchenERP' },
        }),
        fetch('/api/system/memory', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XingchenERP' },
        }),
      ]);
      if (res.ok) setStatus(await res.json());
      if (memRes.ok) setMemStatus(await memRes.json());
    } finally {
      setLoading(false);
    }
  };

  const handleReclaimMemory = async () => {
    setReclaiming(true);
    setErr('');
    try {
      const res = await fetch('/api/system/memory/reclaim', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XingchenERP' },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setMemStatus(json.status);
        setMsg(
          `内存与缓存清理完成：物理内存 ${json.event.beforeRssMB} MB → ${json.event.afterRssMB} MB（V8 堆 ${json.event.beforeHeapMB} → ${json.event.afterHeapMB} MB）`
        );
      }
    } finally {
      setReclaiming(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) loadStatus();
  }, [isSuperAdmin]);

  if (!isSuperAdmin) {
    return (
      <div className="kingdee-card p-10 text-center space-y-2">
        <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
        <div className="font-semibold text-slate-700">仅超级管理员可操作系统补丁更新</div>
      </div>
    );
  }

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    setMsg('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.format !== 'xingchen-erp-patch-v1' || !Array.isArray(parsed.files)) {
        setErr('不是有效的星辰 ERP 补丁包（.xcerp）');
        return;
      }
      setPreview({
        version: String(parsed.version || ''),
        releasedAt: String(parsed.releasedAt || ''),
        changelog: String(parsed.changelog || ''),
        fileCount: parsed.files.length,
        frontendOnly: Boolean(parsed.frontendOnly),
        bundleSha256: String(parsed.bundleSha256 || ''),
        rawObj: parsed,
      });
    } catch {
      setErr('补丁包解析失败，请确认文件完整未损坏');
    }
    e.target.value = '';
  };

  const handleApplyLocal = async () => {
    if (!preview) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/patches/apply', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XingchenERP',
        },
        body: JSON.stringify(preview.rawObj),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error || '应用补丁失败');
      } else {
        setStatus(json.status);
        setPreview(null);
        setRestartNeeded(Boolean(json.restartRequired));
        setMsg(
          json.restartRequired
            ? `补丁 v${json.entry.version} 已校验并落盘（含后端更新），请点击「平滑重启生效」`
            : `前端热补丁 v${json.entry.version} 已生效，刷新浏览器即可体验！`
        );
      }
    } catch {
      setErr('上传补丁失败，请检查后端连接');
    } finally {
      setBusy(false);
    }
  };

  const handlePullUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pullUrl.trim()) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/patches/pull-url', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XingchenERP',
        },
        body: JSON.stringify({ url: pullUrl.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error || '在线拉取失败');
      } else {
        setStatus(json.status);
        setPullUrl('');
        setRestartNeeded(Boolean(json.restartRequired));
        setMsg(
          json.restartRequired
            ? `已在线拉取并应用补丁 v${json.entry.version}，请点击「平滑重启生效」`
            : `已在线拉取并应用前端热补丁 v${json.entry.version}，刷新页面即生效！`
        );
      }
    } catch {
      setErr('请求失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (entry: PatchHistoryEntry) => {
    if (!window.confirm(`确认回滚补丁 v${entry.version}，恢复至 v${entry.previousVersion}？`)) {
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/patches/rollback', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XingchenERP',
        },
        body: JSON.stringify({ patchId: entry.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(json.error || '回滚失败');
      } else {
        setStatus(json.status);
        setRestartNeeded(Boolean(json.restartRequired));
        setMsg(`已成功回滚至版本 v${json.restoredVersion}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestart = async () => {
    if (!window.confirm('确认平滑重启后端服务？约 3 秒后刷新浏览器即可恢复。')) return;
    setBusy(true);
    try {
      await fetch('/api/patches/restart', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XingchenERP' },
      });
      setMsg('服务正在平滑重启，3 秒后将自动刷新页面...');
      setTimeout(() => window.location.reload(), 3200);
    } catch {
      setMsg('服务正在重启，请稍后手动刷新页面');
    }
  };

  return (
    <div className="space-y-4">
      {/* Version & Status Banner */}
      <div className="kingdee-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              增量补丁更新中心
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-[#165DFF] border border-blue-200 font-mono">
                v{status?.currentVersion || '2.1.3'}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              仅更新程序文件（2~5 MB），绝不触碰 data/ 数据库与 runtime/ 运行环境，更新前自动快照支持一键回滚
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新状态
          </button>
          {restartNeeded && (
            <button
              onClick={handleRestart}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              平滑重启生效
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="erp-banner-motion px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="erp-banner-motion px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          ⚠️ {err}
        </div>
      )}

      {/* Live Memory & Auto-Cache Reclamation Card */}
      {memStatus && (
        <div className="kingdee-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-sm text-slate-900 flex items-center gap-2 flex-wrap">
                自动内存与缓存回收引擎
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  物理内存 RSS: {memStatus.rssMB} MB
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  V8 堆: {memStatus.heapUsedMB} / {memStatus.heapLimitMB} MB
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                大写入后自动延迟释放缓存 + 定时巡检回收 SQLite/幂等缓存 · 已自动回收 {memStatus.totalReclaims} 次
                {memStatus.lastReclaim
                  ? `（最近：${memStatus.lastReclaim.reason}，${memStatus.lastReclaim.beforeRssMB}→${memStatus.lastReclaim.afterRssMB} MB）`
                  : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={reclaiming}
            onClick={handleReclaimMemory}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-medium shrink-0 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {reclaiming ? '正在释放...' : '立即清理内存缓存'}
          </button>
        </div>
      )}

      {/* Two Update Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Local .xcerp Patch Upload */}
        <div className="kingdee-card p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
            <Upload className="w-4 h-4 text-[#165DFF]" />
            本地上传补丁包（离线内网推荐）
          </div>
          <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-5 text-center cursor-pointer transition-colors">
            <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <div className="text-xs font-medium text-slate-700">
              点击选择增量补丁包（<span className="font-mono">.xcerp</span>）
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              内置 SHA-256 逐文件完整性校验与路径白名单保护
            </div>
            <input
              type="file"
              accept=".xcerp,.json"
              onChange={handleSelectFile}
              className="hidden"
            />
          </label>

          {preview && (
            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  待安装补丁：v{preview.version}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white text-[#165DFF] border border-blue-200 text-[10px]">
                  {preview.frontendOnly ? '仅前端热补丁（免重启）' : '全量程序补丁'} · {preview.fileCount} 文件
                </span>
              </div>
              <div className="text-slate-600">{preview.changelog}</div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                SHA-256: {preview.bundleSha256}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="px-3 py-1 rounded-lg border border-slate-200 bg-white text-slate-600"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApplyLocal}
                  className="px-4 py-1 rounded-lg bg-[#165DFF] text-white font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy ? '正在校验并更新...' : '立即应用补丁'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Remote URL Push / Pull */}
        <div className="kingdee-card p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
            <CloudDownload className="w-4 h-4 text-[#165DFF]" />
            在线推送 / 拉取补丁（内网分发服务器或云端）
          </div>
          <form onSubmit={handlePullUrl} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1.5">
                输入补丁包 URL（如 http://192.168.1.10/xingchen-erp-patch-v2.1.0.xcerp）
              </label>
              <input
                type="url"
                required
                value={pullUrl}
                onChange={(e) => setPullUrl(e.target.value)}
                placeholder="https://update.example.com/xingchen-erp-patch-v2.1.0.xcerp"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-400">
                服务端自动拉取 → SHA-256 校验 → 自动备份 → 原子落盘
              </span>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? '拉取更新中...' : '拉取并安装'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Patch History & Rollback Table */}
      <div className="kingdee-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 font-semibold text-sm text-slate-800">
          <History className="w-4 h-4 text-slate-500" />
          补丁更新历史与一键回滚
        </div>
        <div className="overflow-x-auto">
          <table className="w-full kingdee-table">
            <thead>
              <tr>
                <th>版本变更</th>
                <th>更新说明</th>
                <th>文件数</th>
                <th>操作人 / 时间</th>
                <th>状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {!status || status.history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-xs text-slate-400">
                    暂无补丁更新记录（当前运行初始基线版本 v2.0.0）
                  </td>
                </tr>
              ) : (
                status.history.map((h) => (
                  <tr key={h.id}>
                    <td className="font-mono text-xs font-semibold text-slate-800">
                      v{h.previousVersion} → v{h.version}
                    </td>
                    <td className="text-xs text-slate-600 max-w-xs truncate" title={h.changelog}>
                      {h.changelog}
                    </td>
                    <td className="text-xs text-slate-600">{h.fileCount} 个</td>
                    <td className="text-xs text-slate-500">
                      {h.operator} · {h.appliedAt}
                    </td>
                    <td>
                      {h.rolledBack ? (
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-500">
                          已回滚
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 text-emerald-700">
                          已生效
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      {!h.rolledBack && (
                        <button
                          onClick={() => handleRollback(h)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-medium"
                        >
                          <RotateCcw className="w-3 h-3" />
                          回滚至 v{h.previousVersion}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
