# 星辰食批云 ERP · 零食批发智能进销存系统

> 面向零食批发、食品经销与快消商贸行业打造的企业级前后端分离进销存与 BI 分析平台，支持 **Windows / macOS / Linux / OpenWrt 路由器（< 256 MB 低内存）** 全平台离线免安装部署。

![Version](https://img.shields.io/badge/version-v2.4.1-165DFF?style=flat-square)
![Stack](https://img.shields.io/badge/React%2018%20%2B%20TypeScript-Express%20%2B%20SQLite%2FSharded%20JSON-0EA5E9?style=flat-square)
![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20OpenWrt-10B981?style=flat-square)
![License](https://img.shields.io/badge/License-允许使用%20%7C%20禁止倒卖与二次开发-EF4444?style=flat-square)
![Fonts](https://img.shields.io/badge/Fonts-SIL%20OFL%201.1%20商用免费-6366F1?style=flat-square)

---

## 界面预览（示例数据已脱敏）

### 1. 智能经营看板
实时聚合批发销售额、毛利额、库存货值、客户应收及临期预警批次，内置近 6 个月趋势图、品类营收结构环图与按权限动态显示的快捷入口。

![智能经营看板](docs/screenshots/dashboard.png)

### 2. 批发销售管理与自定义字段
支持整箱/拆零多单位开单、销售退货、阶梯批发价自动带出、FEFO 临期批次优先出库、服务端金额重算防篡改及管理员自定义扩展字段。

![批发销售管理](docs/screenshots/sales.png)

### 3. 库存效期中心与多仓管理
支持按批次号追踪生产/到期日与临期天数预警，内置整箱拆零、跨仓调拨、实物盘点、新建/停用仓库及整仓/勾选批次批量移库。

![库存与效期中心](docs/screenshots/inventory.png)

### 4. BI 拖拽分析工作台
支持将销售/库存/财务数据集中的维度与指标字段自由拖拽至横纵轴，一键切换柱状图、堆叠柱图、折线图、面积图、饼图、环图、漏斗图、散点图与透视表，并支持保存模板与导出高清图表/CSV。

![BI 拖拽分析](docs/screenshots/bi-studio.png)

### 5. 独立管理控制台 · 主题热部署与品牌定制（Apple Liquid Glass 预览）
业务工作台与系统管理控制台物理分离，一键切换；支持多套内置与零重启热部署主题（商务蓝、极简工艺白、深邃暗夜、Apple 液态玻璃）、自定义公司名称与 Logo、在线会话监测、OTA 增量补丁与内存缓存自动回收。

![主题库与热部署](docs/screenshots/console-themes.png)

---

## 核心特性

### 进销存与行业业务能力
- **多单位与批次效期（FEFO）**：原生支持整箱 / 散装双单位换算、拆零、批次生产/到期日追踪及临期自动预警。
- **灵活价格与基础资料**：支持多级批发客户价目体系、动态新增自定义客户/供应商类型、基础资料按权限编辑及自定义单据/档案扩展字段。
- **多仓库全生命周期管理**：支持新建/修改仓库、按整仓或勾选批次批量转移库存，停用有库存仓库时强制引导迁移防止库存滞留。
- **自动报表中心 & BI 拖拽分析**：内置日报/周报/月报自动汇总与定时任务面板，并配备自由拖拽字段生成多维图表的 BI 工作台。

### 企业级安全与权限架构
- **两级管理员体系**：全系统唯一 **系统超级管理员 (`superadmin`)** 负责多公司账套管理、系统 OTA 升级/回滚、主题热部署与全局内存监控；各公司独立 **公司管理员 (`admin`)** 仅管理本公司员工权限与业务数据。
- **统一登录与无权限隐藏**：登录页按账号自动识别身份；前端所有无权限菜单、按钮与操作列自动隐藏，后端 API 同步强制 RBAC 权限校验与租户会话隔离。
- **全链路安全防护**：
  - `scrypt` 随机盐哈希口令 + 防爆破验证码与短时锁定；
  - `HttpOnly; SameSite=Strict` HMAC-SHA256 签名会话 + 自定义请求头 CSRF 防护；
  - 实时在线会话监测、多地登录一键踢除、可配置不活跃自动下线时长；
  - 乐观版本锁 + 编辑资源互斥锁防并发覆盖；
  - 服务端按商品主数据重算单据金额与应收应付，防范客户端抓包篡改数值；
  - CSV 导出自动转义 `= + - @` 防公式注入。

### 双存储引擎与低内存运维
- **百万级 SQLite 引擎 + 汇总增量加速**：桌面/Linux 服务器默认启用 SQLite WAL 模式，独立汇总计数器表与游标分页大幅压低大表翻页延迟。
- **OpenWrt 按月分片 JSON 引擎**：针对 `< 256 MB` 内存的路由器/嵌入式设备自动启用按月分片读写与内存低水位限制，实测常驻内存约 `33 ~ 45 MB`。
- **自动清内存与缓存释放引擎**：大写入操作后防抖自动清理幂等缓存、执行 SQLite `PRAGMA shrink_memory` 并触发 V8 主动 GC（`--expose-gc`），支持后台定时水位巡检与控制台一键手动释放。
- **OTA 增量补丁与一键回滚**：支持 `.xcerp` 增量补丁包在线升级（SHA-256 双重校验，白名单更新 `app/`，永不触碰业务 `data/`），升级前自动备份并支持一键回滚。
- **开源免费商用字体**：内置自托管 `Inter` 与 `Noto Sans SC` 离线 `.woff2` 字体（`SIL OFL 1.1`），无任何商业字体版权风险。

---

## 技术栈

| 层级 | 技术选型 |
| --- | --- |
| **前端** | React 18 · TypeScript · Vite 5 · Tailwind CSS · ECharts 5 · Lucide Icons |
| **后端** | Node.js · Express 4 · `crypto.scrypt` / HMAC-SHA256 · 双存储引擎（SQLite / Sharded JSON） |
| **构建与运维** | TypeScript Compiler · esbuild 单文件打包 · `.xcerp` OTA 补丁工具 · 跨平台一键启动脚本 |

---

## 快速开始

### 1. 开发环境运行
确保本机已安装 Node.js 18+：

```bash
npm install
npm run start:all
```

- 前端开发地址：`http://127.0.0.1:5173/`
- 后端 API 地址：`http://127.0.0.1:3001/`
- 首次启动会在终端打印并保存随机生成的强密码至 `server/data/INIT_CREDENTIALS.txt`（可通过环境变量 `ERP_INIT_ADMIN_PASSWORD` 自定义）。

### 2. 生产构建与 OTA 补丁打包
```bash
# 前端生产构建
npm run build

# 生成增量 OTA 补丁包 (.xcerp)
npm run build:patch -- --version 2.4.1 --changelog "版本更新说明"
```

### 3. 常用环境变量
| 变量名 | 说明 | 默认值 |
| --- | --- | --- |
| `PORT` | 服务监听端口 | `3001` |
| `ERP_DATA_DIR` | 业务数据与配置存储目录 | `./server/data` |
| `ERP_DIST_DIR` | 前端构建产物目录 | `./dist` |
| `ERP_STORAGE_ENGINE` | 存储引擎（`sqlite` / `sharded-json`） | 自动检测（OpenWrt 默认 `sharded-json`） |
| `ERP_SESSION_SECRET` | 会话签名密钥 | 首次启动自动随机生成 |
| `ERP_INIT_ADMIN_PASSWORD` | 首次初始化默认强密码 | 首次启动自动随机生成 |

---

## 隐私与安全自检

提交代码或发布版本前，可执行内置脱敏检查脚本：

```bash
# macOS / Linux
./scripts/sanitize-check.sh

# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\scripts\sanitize-check.ps1
```

详细操作说明请参阅 [操作手册.md](操作手册.md)，字体许可说明请参阅 [FONT_LICENSE.txt](FONT_LICENSE.txt)。

---

## 授权协议 (License)

本项目采用专有使用授权协议（详见 [LICENSE](LICENSE)）：

- **允许使用**：允许个人或企业用于自身内部正常业务部署与使用。
- **禁止倒卖**：严禁任何形式的倒卖、转售、出租、有偿分发或未经许可的商业 SaaS 转供。
- **禁止二次开发**：未经版权方书面授权，严禁对本软件源代码、编译产物或补丁包进行二次开发、修改、反编译或制作衍生版本。

Copyright © 2026 0xWarrenRex. All Rights Reserved.
