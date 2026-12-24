import fs from 'fs';
import path from 'path';
import { makeFullPermissions } from '../src/data/seedData';
import { DATA_DIR, INIT_CRED_FILE } from './storageEngine';
import { generateStrongPassword, hashPassword, StoredUserAccount, verifyPassword } from './security';

export const SYSTEM_ADMIN_ID = 'sys-superadmin';
const SYSTEM_ADMIN_FILE = path.join(DATA_DIR, 'system_admin.json');

interface SystemAdminRecord {
  id: string;
  username: string;
  passwordHash: string;
  displayName: string;
  roleName: string;
  mustChangePassword: boolean;
  createdAt: string;
}

function writeAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function toStoredAccount(rec: SystemAdminRecord): StoredUserAccount {
  return {
    id: rec.id,
    username: rec.username,
    passwordHash: rec.passwordHash,
    displayName: rec.displayName,
    roleName: rec.roleName,
    isSystemAdmin: true,
    isCompanyAdmin: true,
    isSuperAdmin: true,
    mustChangePassword: rec.mustChangePassword,
    status: 'active',
    createdAt: rec.createdAt,
    permissions: makeFullPermissions(),
  };
}

export function ensureSystemAdmin(): StoredUserAccount {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(SYSTEM_ADMIN_FILE)) {
    const rec = JSON.parse(fs.readFileSync(SYSTEM_ADMIN_FILE, 'utf8')) as SystemAdminRecord;
    return toStoredAccount(rec);
  }

  const initialPassword = generateStrongPassword(12);
  const rec: SystemAdminRecord = {
    id: SYSTEM_ADMIN_ID,
    username: 'superadmin',
    passwordHash: hashPassword(initialPassword),
    displayName: '系统超级管理员',
    roleName: '系统超级管理员',
    mustChangePassword: true,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  writeAtomic(SYSTEM_ADMIN_FILE, rec);

  const banner = [
    '',
    '====================================================================',
    '  ★ 全系统唯一 · 系统超级管理员凭据（管理整个系统与全部公司账套）',
    '====================================================================',
    `  登录入口：登录页切换「系统超级管理员」`,
    `  账号: superadmin | 初始强密码: ${initialPassword}`,
    '====================================================================',
    '',
  ].join('\n');

  try {
    fs.appendFileSync(INIT_CRED_FILE, banner, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // ignore
  }
  console.log(banner);

  return toStoredAccount(rec);
}

export function getSystemAdminAccount(): StoredUserAccount {
  return ensureSystemAdmin();
}

export function verifySystemAdminCredentials(
  username: string,
  password: string
): StoredUserAccount | null {
  const acc = ensureSystemAdmin();
  if (acc.username.toLowerCase() !== username.trim().toLowerCase()) return null;
  if (!verifyPassword(password, acc.passwordHash)) return null;
  return acc;
}

export function updateSystemAdminPassword(oldPassword: string, newPassword: string): { ok: true } | { ok: false; error: string } {
  const acc = ensureSystemAdmin();
  if (!verifyPassword(oldPassword, acc.passwordHash)) {
    return { ok: false, error: '原密码不正确' };
  }
  const rec: SystemAdminRecord = {
    id: acc.id,
    username: acc.username,
    passwordHash: hashPassword(newPassword),
    displayName: acc.displayName,
    roleName: acc.roleName,
    mustChangePassword: false,
    createdAt: acc.createdAt,
  };
  writeAtomic(SYSTEM_ADMIN_FILE, rec);
  return { ok: true };
}
