#!/usr/bin/env node
/**
 * 星辰食批云 ERP · 增量补丁包生成工具
 * 用法：
 *   npm run build:patch -- --version 2.1.0 --changelog "优化液态玻璃主题与新增补丁中心"
 *   npm run build:patch -- --version 2.1.1 --frontend-only --changelog "仅前端UI热补丁"
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const BUNDLE_ROOT = path.resolve(PROJECT_ROOT, '../星辰食批云ERP-离线免安装版');

function parseArgs(argv) {
  const out = { version: '', changelog: '常规功能优化与安全修复', frontendOnly: false, outDir: path.resolve(PROJECT_ROOT, '..') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--version' && argv[i + 1]) out.version = argv[++i];
    else if (a === '--changelog' && argv[i + 1]) out.changelog = argv[++i];
    else if (a === '--frontend-only') out.frontendOnly = true;
    else if (a === '--out-dir' && argv[i + 1]) out.outDir = path.resolve(argv[++i]);
  }
  if (!out.version) {
    const d = new Date();
    out.version = `2.0.${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  }
  return out;
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, baseRel, list) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.DS_Store') continue;
    const abs = path.join(dir, ent.name);
    const rel = `${baseRel}/${ent.name}`;
    if (ent.isDirectory()) {
      walkFiles(abs, rel, list);
    } else if (ent.isFile()) {
      list.push({ abs, rel });
    }
  }
}

const args = parseArgs(process.argv.slice(2));
const collected = [];

// Always include frontend dist
walkFiles(path.join(BUNDLE_ROOT, 'app/dist'), 'app/dist', collected);

// Include backend server.cjs & docs unless --frontend-only
if (!args.frontendOnly) {
  const srv = path.join(BUNDLE_ROOT, 'app/server.cjs');
  if (fs.existsSync(srv)) collected.push({ abs: srv, rel: 'app/server.cjs' });
  for (const doc of ['操作手册.md', 'FONT_LICENSE.txt']) {
    const p = path.join(BUNDLE_ROOT, doc);
    if (fs.existsSync(p)) collected.push({ abs: p, rel: doc });
  }
}

if (collected.length === 0) {
  console.error('❌ 未找到可打包的 app/dist 产物，请先运行 npm run build');
  process.exit(1);
}

const files = collected.map(({ abs, rel }) => {
  const raw = fs.readFileSync(abs);
  const gz = zlib.gzipSync(raw, { level: 9 });
  return {
    path: rel,
    sha256: sha256Hex(raw),
    encoding: 'gzip-base64',
    data: gz.toString('base64'),
  };
});

const releasedAt = new Date().toISOString();
const canonical = JSON.stringify({
  format: 'xingchen-erp-patch-v1',
  version: args.version,
  releasedAt,
  changelog: args.changelog,
  files: files.map((f) => ({ path: f.path, sha256: f.sha256 })),
});

const envelope = {
  format: 'xingchen-erp-patch-v1',
  version: args.version,
  releasedAt,
  changelog: args.changelog,
  frontendOnly: args.frontendOnly,
  files,
  bundleSha256: sha256Hex(canonical),
};

const outFile = path.join(args.outDir, `xingchen-erp-patch-v${args.version}.xcerp`);
fs.writeFileSync(outFile, JSON.stringify(envelope), 'utf8');
const sizeMB = (fs.statSync(outFile).size / 1024 / 1024).toFixed(2);
console.log(`✅ 增量补丁包生成成功: ${outFile}`);
console.log(`   版本: v${args.version} | 包含文件: ${files.length} 个 | 体积: ${sizeMB} MB (原全量包 225 MB)`);
console.log(`   SHA-256: ${envelope.bundleSha256}`);
