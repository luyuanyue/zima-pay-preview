# Zima Pay · Agent 交接手册（2026-12-07 全新版）

> 本文件为**新接手 Agent 的第一入口**，取代此前所有口头/片段说明。
> 仓库内另有两份旧文档：`src/public/HANDOFF.md`（对外发布版，内容与本文互补）、
> `docs/frontend-handover.md`（12-06 旧版，**已冻结，不要修改**）。

---

## 1. 这是什么项目

**Zima Pay** = AI HTML 课件工坊 + 支付宝收款 + 课件交易平台 + 管理后台。

- 老师选主题/学段/教学要点 → 模型生成一页页可授课的中文 HTML 课件
- 课件可「定价上架」到探索空间，其他老师购买，平台 90/10 分账
- 收款走支付宝（异步验签 + 主动查单补偿 + 幂等）
- 首页是黏土风格 3D 卡片主页：Blender 渲染的书店街景 + 四张玻璃卡片 + 手绘风吉祥物

技术栈：**Hono + TypeScript + node:sqlite + 原生 HTML/CSS/JS**（前端无框架、无打包）。
前端视觉体系：**ZIMA Soft Glass UI**（Glassmorphism × Neumorphism）。

---

## 2. 目录地图

```
_compare/version3/
├─ src/
│  ├─ app.ts            Hono 应用装配（路由挂载、静态资源、/vendor/three 白名单）
│  ├─ server.ts         启动入口（PORT 环境变量）
│  ├─ desktop-session.ts / website-share.ts
│  ├─ db/               node:sqlite 初始化与迁移
│  ├─ modules/
│  │  ├─ slides/        28 个文件：课件编译、六大互动模块、学科实验室、codex 生成
│  │  ├─ admin/         9 个文件：后台路由与视图
│  │  ├─ commerce/      5 个文件：上下架、订单、分账
│  │  ├─ alipay/        4 个文件：下单、验签、查单补偿
│  │  └─ team-sync/     1 个文件
│  ├─ shared/           共享类型/工具
│  └─ public/           37 个文件 + admin/ 11 个：**前端全部产物**（见 §4）
├─ tests/               9 个 vitest 测试（admin / api-e2e / auth / alipay / labs / planner / slides / website）
├─ scripts/             bootstrap-runtime.ps1、configure-website.ps1、verify-admin.ts、TunnelLifetime.cs、WebsiteLauncher.cs
├─ tools/               Blender 场景脚本、素材流水线、前端验收脚本（本会话新增）
├─ assets/              generated（GLB）、components（透明 PNG）、previews、deliverables、refs
├─ data/                sqlite 数据库
├─ docs/                asset-plan.md（素材排期）、frontend-handover.md（冻结）、本文件
├─ AGENT.md             课件**生成提示词**风格指南（28KB，生成服务读取，与前端无关）
├─ package.json / tsconfig.json / run.cmd / run.ps1 / share-public.*
```

**注意**：`AGENT.md` 是**课件内容生成**的风格指南，不是给写代码的 Agent 看的开发规范，别混淆。

---

## 3. 怎么跑

```powershell
cd D:\陆沅玥\Zima\_compare\version3

# 1) 服务（不需要构建，静态资源直接从 src/public 提供）
$env:PORT='3458'
& 'C:\Users\陆沅玥\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' --no-warnings dist/src/server.js

# 2) 改了 TypeScript 才需要重新编译
& 'C:\Users\陆沅玥\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' ..\..\node_modules\typescript\bin\tsc -p tsconfig.json
```

- Node **不在 PATH**，必须用上面这个绝对路径
- 默认端口 `3458`；只改 `src/public/**` 时**刷新即可**，不用重启、不用构建
- 查当前进程：`Get-NetTCPConnection -LocalPort 3458 -State Listen`（pid 会变，别记死）
- 测试：`vitest run`（沙箱里 `tsx`/`esbuild` 会 `spawn EPERM`，测试可能在受限环境下跑不起来，优先用类型检查 + 手工验证）

### 主要路由

| 路径 | 说明 |
| --- | --- |
| `/` | 前端单页（首页/课件工坊/探索空间三视图） |
| `/admin` | 管理后台（`src/public/admin/`，7 个视图） |
| `/api/auth` `/api/slides` `/api/admin` `/api/agent` `/api` | 业务路由 |
| `/api/health` | 健康检查 |
| `/vendor/three/*` | three.js 静态白名单（新增插件要在 `src/app.ts` 的 `threeAddons` 里加） |

---

## 4. 前端现状（2026-12-07）

### 4.1 版本号与引用

- **`index.html` 共 19 处 `?v=1325`**（18 个资源 + `sg-tokens.css` + `sg-layout.css`）；`ui-lab.html` 2 处同样对齐到 `?v=1325`
- 改任何 HTML/CSS 必须**全量递增**，否则浏览器读缓存、改动静默不生效

### 4.2 文件职责

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面骨架；导航胶囊、四张卡片、积分卡 DOM、开场动画 |
| `styles.css` | 基础设计系统（33KB）+ **一套首页深色玻璃旧覆盖**（见 §6.6） |
| `sg-tokens.css` | **Soft Glass 共享层**：36 个 `--sg-*` 令牌 + 92 条 `.sg-*` 材质基元 + 首页别名 |
| `theme-clay.css` | 首页设计层：背景、卡片布局与 3D 变量、响应式、末尾「首页收尾覆盖层」 |
| `sg-layout.css` | **页面布局层**：首页中心品牌焦点、区块头、工作台三区、交易平台作品网格与折叠调试台、个人中心左侧分区导航 |
| `home.css` | 卡片透视/倾斜变量层 |
| `home.js` | 卡片鼠标跟随；第 4 行 `USE_HOME_MODEL = false`（不加载 8.4MB GLB） |
| `home-idle.js` | 3D 吉祥物的眨眼 / 视线跟随 / 呼吸（`attachHomeIdle(THREE, renderer, figure)`），只在 `USE_HOME_MODEL = true` 时调用 |
| `nav-indicator.js` | 导航滑块（宽/位移/透明度），**逻辑不许改，只换材质** |
| `intro.js` / `mascot.js` / `desktop-session.js` | 开场动画 / 吉祥物 / 桌面会话 |
| `site-share.js` | 本机公网分享面板；隐藏时直接 return（避免 `/api/site/share` 404） |
| `ui-lab.html` + `ui-lab.css` | 组件实验室（6 展区），`ui-lab.css` 已瘦身到 163 行骨架 |
| `clay-street-iso.jpg` | 首页背景 1672×941（2026-12-07 03:49 换入的等距街景，无烘焙角色）；`background-position: center 30%`。旧图 `clay-hero-city.jpg` 仍保留 |
| `zima-art-{workflow,profile,api,credits}.png` | 四张卡片插图（RGBA 透明底） |
| `clay-scene-final.png` / `zima-home.glb` | 保留但未引用，**不要删** |
| `clay-world.js` | 早期 three.js 城市，已 `display:none`，**不要恢复** |

### 4.3 三视图

`#view-home` / `#view-studio`（课件工坊）/ `#view-market`（探索空间），切换靠加 `.is-active`。
`app.js` 是 79KB 单文件巨石（路由、登录态、积分、购买流程），**函数都在全局作用域，改名会静默撞车**。

---

## 5. Soft Glass 设计体系

### 5.1 令牌（36 个，`sg-tokens.css` 的 `:root`）

| 组 | 值 |
| --- | --- |
| 基底 | `--sg-bg #dfe4ec`、`--sg-bg-raise #e7ebf2`、`--sg-bg-sink #d6dbe4` |
| 文字 | `--sg-ink #33383f`、`--sg-ink-soft #5f6773`、`--sg-muted #8a9099` |
| 品牌蓝 | `--sg-blue #7cbee7`、`--sg-blue-hover/-ink #1f6f9c/-deep #1a5c86/-soft/-fill` |
| 浮雕 | `--sg-umbra #b4bdcb`、`--sg-lux #fff`、`--sg-raise-shadow{,-lg,-sm}`、`--sg-sink-shadow{,-sm}` |
| 玻璃 | `--sg-glass-bg rgba(248,251,255,.55)`、`--sg-glass-border`、`--sg-glass-blur 18px`、`--sg-glass-saturate 160%` |
| 倒角 | `--sg-bevel`（顶部发丝线 + 两侧收边）、`--sg-drop`、`--sg-drop-sm` |
| 圆角 | `--sg-r-sm 10 / -md 16 / -lg 24 / -xl 32 / -full 999` |
| 动效 | `--sg-ease-spring cubic-bezier(.34,1.34,.46,1)`、`--sg-ease-out`、`--sg-t-fast .16s`、`--sg-t-base .28s` |

### 5.2 首页元素 → `.sg-*` 映射（纯 CSS 并入选择器列表，HTML 类名未改）

`.home-panel-surface`→`.sg-card--glass`；`.topbar-inner`→`.sg-glass`；
`.home-panel-arrow`/`.clay-corner-btn`→`.sg-icon-btn`；`.profile-avatar-button`→`.sg-avatar`；
`.nav-segmented`/`.nav-tab`/`.nav-indicator`→`.sg-segmented`/`.sg-segmented-btn`/`.is-active`；
`.home-credits-display`→`.sg-credits`+`.sg-well`；`.home-credits-progress*`→`.sg-progress*`；
`.home-credits-level`→`.sg-badge`；`.home-credits-plan`→`.sg-badge--blue`。

### 5.3 材质算法来源（MIT，文件头已声明）

Themesberg Neumorphism UI（双向浮雕 / inset 井 / 按压回弹）、SoftUI CSS（双色阴影 + 圆角标尺）、
glasscn-components（frosted 配方 + 多层倒角）。

---

## 6. 十一个坑（全部实测踩过）

1. **`backdrop-filter` 与 `filter` 互斥**：带 `filter` 的元素成为 backdrop-root，自身 `backdrop-filter` 失效（只剩半透、没有磨砂）。`.home-panel-surface`、`.sg-glass` 必须显式 `filter: none`。代价：`--home-focus-blur` 对卡片不再生效。
2. **`--card-inner-padding` 必须压住**：`home.css` 的 `clamp(36px,7.5vw,115px)` 会盖掉 `.home-stage` 设置，卡片右侧多 107px 留白、插图被压到半宽。必须保留 `.home-stage .home-panel { --card-inner-padding: var(--card-padding) }`。
3. **背景 `background-position: center 20%` 不能改**：角色和「zima ♥」气泡烘焙在图里，20% 让气泡避开顶栏。
4. **插图不许裁平**：`.home-panel-art` 用 `object-fit: contain` + `scale(1.08)` + `transform-origin: center bottom`；画幅 workflow 3:1 / api 3.5:1 / profile 2:1 / credits 1.33:1。
5. **`--nav-inset: 5px` 与 `.sg-segmented` 的 `padding: 5px` 硬编码同步**，改一个必须改另一个。
6. **`styles.css` 里的首页深色玻璃旧覆盖不能删**：`.app-shell:has(#view-home.is-active) .nav-segmented { background: rgb(26 22 38 / .36) }` 等，已由 `theme-clay.css` 末尾「首页收尾覆盖层」用同等特异性压住；删了覆盖层导航会变深、头像白字看不见。
7. **`USE_HOME_MODEL = false` 是刻意的**（省 8.4MB GLB + WebGL）；要恢复建模才改 `true` 并删 `.home-character { display: none }`。
8. **`site-share.js` 面板默认隐藏**，隐藏时必须 return，否则每页 404 一次。
9. **沙箱里 Node 的 `spawn` 会 EPERM**：`tsx`/`esbuild`/子进程拉浏览器都失败，所以 Edge 必须由 PowerShell 启动、脚本只做 CDP 连接。
10. **全屏 `backdrop-filter` 是弹窗最贵的一笔（2026-12-07 03:21 已修）**：`.modal-backdrop` 与 `.profile-dialog::backdrop` 原来都挂着 `blur(4px)`，等于每帧重算一次全屏模糊。改成双层渐变压暗后，同一次开窗动画的 p95 帧时间从 50ms 降到 33ms、超 50ms 的帧从 4 降到 1、布局耗时从 15.6ms 降到 1.6ms。卡片自身的 `blur(18px)` 实测只占 3.5%，可以保留。
11. **`tools/verify-frontend.mjs` 曾经只判横向溢出（2026-12-07 03:21 已修）**：旧版越界判定是 `r.right > vw + 1 || r.left < -1`，采集了 `scrollHeight` 却从不与 `innerHeight` 比较，纵向多出几像素照样报「全通过」——03:00 那份基线就是这样漏掉了 8px 纵向溢出。现在脚本同时输出 `vOverflowX` / `vOverflowY`，任一非 0 即判 FAIL 并以退出码 1 结束。**元素级只查横向是有意为之**：页面本身可纵向滚动，元素 `bottom > vh` 属于正常内容，不能当溢出。

---

## 7. 验收（无头 Edge + CDP，脚本已备好）

```powershell
$edge='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$node='C:\Users\陆沅玥\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
$prof=Join-Path $env:TEMP ('edge-verify-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$proc=Start-Process $edge -ArgumentList @('--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=9455',"--user-data-dir=$prof",'about:blank') -PassThru
Start-Sleep 5
$env:CDP_PORT='9455'
& $node tools\verify-frontend.mjs "http://127.0.0.1:3458/?v=1320" "assets\previews\final"
& $node tools\acceptance.mjs
Stop-Process -Id $proc.Id -Force
```

| 脚本 | 作用 |
| --- | --- |
| `tools/verify-frontend.mjs` | 7 档视口（1920/1432/1280/1024/900/768/672）截图 + **横向与纵向**溢出（`scrollWidth`/`scrollHeight` 对比 `innerWidth`/`innerHeight`）+ 越界元素 + console/network error → `report.json`；任一档不合格即打印 `VERIFY_FAIL` 并以退出码 1 结束 |
| `tools/acceptance.mjs` | 三视图切换（含滑块 left/width 与激活 tab 对齐校验）+ ui-lab 回归截图；访问的页面版本取文件顶部 `VERSION` 常量（现为 1320） |
| `tools/probe-404.mjs` | 抓所有 4xx/5xx 请求 |

**基线（2026-12-07 03:55，版本 `?v=1325`）**：`verify-frontend.mjs` 七档全部 **PASS**（横向、纵向溢出均为 0，console error 0，退出码 0）；滑块对齐 534/88、626/149、778/124（用 `tools/acceptance.mjs` 复现一致）。两个脚本的默认 CDP 端口已统一为 9455。

**纵向溢出的由来（已修，留在案底）**：1432/1280/1024 曾各多 8px、900 多 4px（顶栏在 Soft Glass 体系下变高，旧的 `min-height: calc(100dvh - 96px)` 算不准），2026-12-07 03:12 改用 flex 方案后归零：舞台吃满顶栏以下的剩余高度，`.main-container` / `#view-home` 补 `flex: 1 1 auto; min-height: 0`。

---

## 8. 素材流水线（AI 建模 + Blender）

| 位置 | 内容 |
| --- | --- |
| `tools/blender/city_kit.py` | 代码建模三件套：十字路口 / 书形店铺 / 人行道段（全参数化） |
| `tools/blender/compose_street.py` | 模数驱动街区合成（路宽/人行道/退线/楼宽 + `OPEN`/`PAGE`/`DUSK`/`CHAR` 四个模式） |
| `tools/blender/build_city_scene.py` | 把用户自建城市 GLB + 人物组装成场景并渲染 |
| `tools/blender/render_props.py` | 单件透明底 PNG 渲染（1024²，RGBA） |
| `tools/build_asset_sheet.py` | 生成组件台账（`_index.md` / `_index.json` / 带棋盘底的联系表 PNG） |
| `assets/components/` | 12 件透明 PNG：人物 / 楼 / 小店 / 树 / 车 / 长椅 / 路灯 / 地台 / 卡片-工作流 / 路口 / 书店 / 人行道（目录里共 13 个 PNG，多出的 `_index.png` 是带棋盘底的联系表） |
| `assets/generated/` | 对应 GLB + 用户自建 `city-block.glb`(71MB) + `character-b.glb` |
| `docs/asset-plan.md` | 混元 3D 额度排期（每天 5 次）、进度总表、坑记录 |

**当前待办**：卡片图标 10/11/12（个人中心/积分/交易平台）、云朵书堆吉祥物、书本楼变体 F/G；
混元每日 5 次额度，额度用尽即停。

---

## 9. 新 Agent 第一小时

1. 读本文件 → 跑 `curl http://127.0.0.1:3458/api/health` 确认服务活着（不活按 §3 起）
2. 截图基线：按 §7 跑一遍 `verify-frontend.mjs`，把 `report.json` 存档（后面出问题好对比）
3. 明确**只改 `src/public/`**；改完递增 `?v=`；再跑一遍 §7 对比
4. 涉及视觉改动，先看 `ui-lab.html`（组件基准），再改首页，避免两边不一致
5. 不确定的资产（GLB/背景图）**不要动**，先问

---

## 10. 已知问题 / 技术债

| 项 | 说明 |
| --- | --- |
| `app.js` 79KB 单文件 | 无模块化，全局作用域，改名会静默撞车；重构风险高，建议只做局部函数内聚 |
| `styles.css` 与 `theme-clay.css` 职责重叠 | 首页存在两代材质规则，靠「收尾覆盖层」压住，长期应合并 |
| 卡片失焦模糊失效 | `filter: none` 保磨砂的必然代价 |
| 移动端 ≤860px | 四卡布局与导航内边距只在截图层面验过，真机未测 |
| 混元额度 | 每日 5 次，生成排队 10+ 任务，单次约 7–10 分钟，且同时只允许 2 个任务 |
| 登录态 | 浏览器实例随系统重启重建，每次需微信扫码 |
