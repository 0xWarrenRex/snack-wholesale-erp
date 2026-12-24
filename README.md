# 星辰食批云 ERP · 零食批发智能进销存（前后端分离安全版）

## 架构与安全特性
- **前后端分离**：React + TypeScript + ECharts 前端（`:5173`） + Node.js Express 安全后端（`:3001`）。
- **服务端多租户隔离**：各公司数据独立存储在 `server/data/tenants/<companyId>.json`，会话 Cookie 强制绑定单一 `companyId`，严禁跨租户越权访问。
- **高强度密码认证**：使用 `crypto.scryptSync`（16 字节随机盐）+ `timingSafeEqual` 校验，禁止弱口令，前端永不接触明文或哈希凭据。
- **HttpOnly 会话与服务端 RBAC**：HMAC-SHA256 签名会话 Cookie（`HttpOnly; SameSite=Strict`），所有写接口与管理接口均在服务端强制校验模块权限与超管身份。
- **CSV 公式注入防护**：所有导出的 CSV 单元格自动检测并转义 `= + - @` 等危险前缀。

## macOS 一键启动
1. 确保本机已安装 [Node.js](https://nodejs.org/)（18 及以上版本）。
2. 在访达（Finder）中双击 **`启动星辰食批云ERP.command`**。
3. 首次启动会自动安装依赖，生成**随机初始强密码**并打印在终端（同时保存在 `server/data/INIT_CREDENTIALS.txt`），随后自动打开浏览器访问 `http://127.0.0.1:5173/`。

## Windows 一键启动
1. 确保本机已安装 [Node.js](https://nodejs.org/)（18 及以上版本）。
2. 双击 **`启动星辰食批云ERP.bat`**。
3. 首次启动会自动安装依赖并同时拉起后端 API 与前端页面，初始随机强密码将显示在启动窗口中。

## 命令行启动
```bash
npm install
npm run start:all
```
（可通过环境变量 `ERP_INIT_ADMIN_PASSWORD` 自定义首次初始化密码，通过 `ERP_SESSION_SECRET` 指定会话密钥。）
