import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { DATA_DIR } from './storageEngine';

export interface PatchFileEntry {
  path: string;
  sha256: string;
  encoding: 'gzip-base64';
  data: string;
}

export interface PatchEnvelope {
  format: 'xingchen-erp-patch-v1';
  version: string;
  releasedAt: string;
  changelog: string;
  frontendOnly?: boolean;
  files: PatchFileEntry[];
  bundleSha256: string;
}

export interface PatchHistoryEntry {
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

export const CURRENT_BUILTIN_VERSION = '2.4.1';
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const HISTORY_FILE = path.join(DATA_DIR, 'patch_history.json');
const MAX_PATCH_BYTES = 25 * 1024 * 1024; // 25 MB max patch payload

export function resolveInstallRoot(): { installRoot: string; appDir: string; distDir: string } {
  const distDir = process.env.ERP_DIST_DIR
    ? path.resolve(process.env.ERP_DIST_DIR)
    : path.resolve(process.cwd(), 'dist');
  const appDir = path.basename(distDir) === 'dist' ? path.dirname(distDir) : distDir;
  const installRoot = process.env.ERP_INSTALL_ROOT
    ? path.resolve(process.env.ERP_INSTALL_ROOT)
    : path.basename(appDir) === 'app'
    ? path.dirname(appDir)
    : appDir;
  return { installRoot, appDir, distDir };
}

function sha256Hex(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function computeBundleHash(envelope: Omit<PatchEnvelope, 'bundleSha256'>): string {
  const canonical = JSON.stringify({
    format: envelope.format,
    version: envelope.version,
    releasedAt: envelope.releasedAt,
    changelog: envelope.changelog,
    files: envelope.files.map((f) => ({ path: f.path, sha256: f.sha256 })),
  });
  return sha256Hex(canonical);
}

function isAllowedPatchRelPath(relPath: string): boolean {
  if (!relPath || relPath.includes('\\') || relPath.startsWith('/') || relPath.includes('..')) {
    return false;
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized.startsWith('..') || path.posix.isAbsolute(normalized)) return false;
  if (normalized === '操作手册.md' || normalized === 'FONT_LICENSE.txt') return true;
  if (normalized === 'app/server.cjs') return true;
  if (normalized.startsWith('app/dist/')) return true;
  return false;
}

export function loadPatchHistory(): PatchHistoryEntry[] {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePatchHistory(entries: PatchHistoryEntry[]): void {
  fs.mkdirSync(path.dirname(HISTORY_FILE), { recursive: true });
  const tmp = `${HISTORY_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(entries.slice(0, 50), null, 2), 'utf8');
  fs.renameSync(tmp, HISTORY_FILE);
}

export function getPatchStatus(): {
  currentVersion: string;
  installRoot: string;
  history: PatchHistoryEntry[];
} {
  const history = loadPatchHistory();
  const latestActive = history.find((h) => !h.rolledBack);
  const { installRoot } = resolveInstallRoot();
  return {
    currentVersion: latestActive?.version || CURRENT_BUILTIN_VERSION,
    installRoot,
    history,
  };
}

export function validatePatchEnvelope(
  raw: unknown
): { ok: true; envelope: PatchEnvelope; decodedFiles: Array<{ relPath: string; content: Buffer }> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '补丁包格式无效（应为 .xcerp JSON 文件）' };
  }
  const env = raw as Partial<PatchEnvelope>;
  if (env.format !== 'xingchen-erp-patch-v1') {
    return { ok: false, error: `不支持的补丁格式：${String(env.format || 'unknown')}` };
  }
  if (!env.version || typeof env.version !== 'string' || env.version.trim().length > 32) {
    return { ok: false, error: '补丁版本号无效' };
  }
  if (!Array.isArray(env.files) || env.files.length === 0 || env.files.length > 500) {
    return { ok: false, error: '补丁文件清单为空或超出上限' };
  }

  const expectedBundleHash = computeBundleHash({
    format: 'xingchen-erp-patch-v1',
    version: env.version,
    releasedAt: String(env.releasedAt || ''),
    changelog: String(env.changelog || ''),
    files: env.files as PatchFileEntry[],
  });
  if (env.bundleSha256 !== expectedBundleHash) {
    return { ok: false, error: '补丁包整体 SHA-256 完整性校验失败，文件可能已损坏或被篡改' };
  }

  const decodedFiles: Array<{ relPath: string; content: Buffer }> = [];
  let totalBytes = 0;

  for (const f of env.files as PatchFileEntry[]) {
    if (!isAllowedPatchRelPath(f.path)) {
      return {
        ok: false,
        error: `安全拦截：补丁试图写入受保护路径「${f.path}」（仅允许更新 app/ 与文档，严禁触碰 data/ 或 runtime/）`,
      };
    }
    if (f.encoding !== 'gzip-base64' || typeof f.data !== 'string') {
      return { ok: false, error: `文件「${f.path}」编码格式无效` };
    }
    let content: Buffer;
    try {
      content = zlib.gunzipSync(Buffer.from(f.data, 'base64'));
    } catch {
      return { ok: false, error: `文件「${f.path}」解压失败` };
    }
    totalBytes += content.length;
    if (totalBytes > MAX_PATCH_BYTES * 3) {
      return { ok: false, error: '解压后补丁总大小超出安全限制' };
    }
    const actualHash = sha256Hex(content);
    if (actualHash !== f.sha256) {
      return { ok: false, error: `文件「${f.path}」SHA-256 校验不匹配` };
    }
    decodedFiles.push({ relPath: f.path, content });
  }

  return {
    ok: true,
    envelope: env as PatchEnvelope,
    decodedFiles,
  };
}

function copyDirRecursive(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

export function applyVerifiedPatch(
  rawEnvelope: unknown,
  operator: string
):
  | { ok: true; entry: PatchHistoryEntry; restartRequired: boolean }
  | { ok: false; error: string } {
  const checked = validatePatchEnvelope(rawEnvelope);
  if (!checked.ok) return checked;

  const { envelope, decodedFiles } = checked;
  const { installRoot, appDir, distDir } = resolveInstallRoot();
  const statusBefore = getPatchStatus();

  // 1. Snapshot current app/ into data/backups/<backupId>/ before touching anything
  const backupId = `bk-${Date.now()}-${statusBefore.currentVersion.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
  const backupDir = path.join(BACKUPS_DIR, backupId);
  fs.mkdirSync(backupDir, { recursive: true });
  if (fs.existsSync(appDir)) {
    copyDirRecursive(appDir, path.join(backupDir, 'app'));
  }
  for (const doc of ['操作手册.md', 'FONT_LICENSE.txt']) {
    const docSrc = path.join(installRoot, doc);
    if (fs.existsSync(docSrc)) {
      fs.copyFileSync(docSrc, path.join(backupDir, doc));
    }
  }

  // 2. If patch updates app/dist/index.html, clean old hashed dist/assets first so stale chunks don't pile up
  const updatesDist = decodedFiles.some((f) => f.relPath === 'app/dist/index.html');
  if (updatesDist) {
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      fs.rmSync(assetsDir, { recursive: true, force: true });
    }
  }

  // 3. Atomically write every patched file
  let backendUpdated = false;
  for (const { relPath, content } of decodedFiles) {
    let targetAbs: string;
    if (relPath.startsWith('app/dist/')) {
      targetAbs = path.join(distDir, relPath.slice('app/dist/'.length));
    } else if (relPath.startsWith('app/')) {
      targetAbs = path.join(appDir, relPath.slice('app/'.length));
    } else {
      targetAbs = path.join(installRoot, relPath);
    }

    if (relPath === 'app/server.cjs') backendUpdated = true;
    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    const tmp = `${targetAbs}.patchtmp.${process.pid}`;
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, targetAbs);
  }

  const entry: PatchHistoryEntry = {
    id: `patch-${Date.now()}`,
    version: envelope.version.trim(),
    previousVersion: statusBefore.currentVersion,
    appliedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
    operator,
    changelog: String(envelope.changelog || '增量补丁更新').slice(0, 300),
    fileCount: decodedFiles.length,
    backendUpdated,
    backupId,
  };

  const history = [entry, ...loadPatchHistory()];
  savePatchHistory(history);

  return { ok: true, entry, restartRequired: backendUpdated };
}

export function rollbackPatchById(
  patchId: string
): { ok: true; restoredVersion: string; restartRequired: boolean } | { ok: false; error: string } {
  const history = loadPatchHistory();
  const target = history.find((h) => h.id === patchId);
  if (!target) return { ok: false, error: '未找到该补丁记录' };

  const backupDir = path.join(BACKUPS_DIR, target.backupId);
  if (!fs.existsSync(backupDir)) {
    return { ok: false, error: '对应的备份快照已不存在，无法回滚' };
  }

  const { installRoot, appDir, distDir } = resolveInstallRoot();
  const backedApp = path.join(backupDir, 'app');
  if (fs.existsSync(backedApp)) {
    const backedDist = path.join(backedApp, 'dist');
    if (fs.existsSync(backedDist)) {
      if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
      copyDirRecursive(backedDist, distDir);
    }
    const backedServer = path.join(backedApp, 'server.cjs');
    if (fs.existsSync(backedServer)) {
      const targetServer = path.join(appDir, 'server.cjs');
      const tmp = `${targetServer}.rollbacktmp.${process.pid}`;
      fs.copyFileSync(backedServer, tmp);
      fs.renameSync(tmp, targetServer);
    }
  }
  for (const doc of ['操作手册.md', 'FONT_LICENSE.txt']) {
    const srcDoc = path.join(backupDir, doc);
    if (fs.existsSync(srcDoc)) {
      fs.copyFileSync(srcDoc, path.join(installRoot, doc));
    }
  }

  const updatedHistory = history.map((h) =>
    h.id === patchId ? { ...h, rolledBack: true } : h
  );
  savePatchHistory(updatedHistory);

  return {
    ok: true,
    restoredVersion: target.previousVersion,
    restartRequired: target.backendUpdated,
  };
}
