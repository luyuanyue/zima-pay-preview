# 提示词：把 ui-lab 的 Soft Glass 设计体系接入正式首页

> 直接复制下面「====」之间的全部内容发给另一个 agent。

====

# 任务：把 ui-lab 的 Soft Glass 设计体系直接录入到正式首页前端

## 背景
`src/public/ui-lab.html` + `src/public/ui-lab.css` 是刚做出来的「ZIMA Soft Glass UI · 组件实验室」，里面有一套完整的玻璃拟态 + 柔质浮雕设计体系：36 个 `--sg-*` 设计变量，外加一整套 `.sg-*` 组件类。

它目前是**独立页面，没有接入正式首页**——首页 `index.html` 仍在用 `theme-clay.css` 里那套旧的 `--clay-*` 变量，两套材质参数（背景色、玻璃透明度、圆角、阴影）明显不一致。

## 目标
把 ui-lab 这套设计体系**直接录入到正式首页前端**，让首页的视觉与 ui-lab 里的组件完全同源。

**首页不能变成实验室页面**：保留现在的等距黏土背景、图里的手绘角色、四张卡片插图、积分卡真实数据、三个视图切换。实验室页面自己保留，不删。

## 硬性约束
1. **只改 `src/public/` 下的文件**；不改 `src/*.ts`（服务端代码）、不改 `docs/frontend-handover.md`
2. 改完**必须递增 `index.html` 和 CSS 里的 `?v=`**（当前 `?v=1313`，index.html 里共 15 处引用要全量替换）
3. **不要替换 / 覆盖 / 删除** `src/public/zima-home.glb`、`src/public/clay-scene-final.png`
4. 静态资源由服务端**直接从 `src/public` 提供**，改完刷新页面即生效，**不需要重启、不需要重新构建**
5. 不要把实验室的说明性文案带进首页（"设计变量""01 组件实验室""未接入正式页面"这类），首页只留产品本身

## 必做 1：变量同源
把 `--sg-*` 抽到两页共用的位置。建议新建 `src/public/sg-tokens.css`（只放 `:root` 变量 + `.sg-*` 材质基元），然后：
- `ui-lab.html` 改为引用这个新文件，实验室页面视觉保持不变
- `index.html` 引入同一份变量，`theme-clay.css` 里改用 `--sg-*`

旧变量 → 新变量映射：
| theme-clay.css（现在） | 改用 |
| --- | --- |
| `--clay-ink` | `--sg-ink` |
| `--clay-ink-soft` | `--sg-ink-soft` |
| `--clay-muted` | `--sg-muted` |
| `--clay-blue` | `--sg-blue` |
| `--clay-blue-deep` | `--sg-blue-deep` |
| `--clay-card-radius` | `--sg-r-xl` / `--sg-r-lg` |

## 必做 2：首页组件映射到 .sg-* 类
| 首页现有选择器 | 映射到 | 说明 |
| --- | --- | --- |
| `.home-panel-surface` | `.sg-card--glass` | 四张主卡片的磨砂面 |
| `.topbar-inner` | `.sg-glass` | 顶栏胶囊 |
| `.home-panel-arrow` | `.sg-icon-btn` | 卡片右上角箭头圆钮 |
| `.clay-corner-btn` | `.sg-icon-btn` | 左上汉堡 / 右上设置 |
| `.profile-avatar-button` | `.sg-avatar` | 顶栏「我」头像 |
| `.nav-segmented` + `.nav-indicator` + `.nav-tab` | `.sg-segmented` / `.sg-segmented-btn` | 顶栏分段选择器，**保留现有 JS 滑块逻辑不动** |
| `.home-credits-display` | `.sg-credits` + `.sg-well` | 积分卡外框 + 卡内内凹井 |
| `.home-credits-progress` + `.home-credits-meter` + `.home-credits-meter-fill` | `.sg-progress` + `.sg-progress-track` + `.sg-progress-fill` | 底部进度条 |
| `.home-credits-level` | `.sg-badge` | LV 徽标 |
| `.home-credits-plan` | `.sg-badge--blue` | 「标准版」徽标 |

首页自己的布局、3D 投影、hover 抬起逻辑**保留**，只换材质和控件外观。手感统一用 `--sg-ease-spring`。

## 别踩的坑（这几条都踩过）
1. **`backdrop-filter` 和 `filter` 互斥**：带 `filter` 的元素会成为 backdrop-root，它自己的 `backdrop-filter` 直接失效（表现为只有半透、没有磨砂）。`.home-panel-surface` 必须显式 `filter: none`。
2. **`--card-inner-padding` 必须压住**：`home.css` 里有 `--card-inner-padding: clamp(36px, 7.5vw, 115px)`，会盖掉 `.home-stage` 上的设置，导致卡片右侧多出 107px 留白、插图被压到只剩一半卡宽。必须保留 `.home-stage .home-panel { --card-inner-padding: var(--card-padding) }`。
3. **背景 `background-position: center 20%` 不能乱改**：手绘角色和「zima ♥」气泡是**烘焙在 `clay-hero-city.jpg` 里**的，不是 DOM 元素；20% 是让气泡避开顶栏的值。
4. **3D 模型是主动关掉的**：`home.js` 第 4 行 `USE_HOME_MODEL = false`，角色来自背景图。别"修回来"，那会重新下载 8.4MB 的 GLB。
5. **插图不许被裁平**：四张 `zima-art-*.png` 的画幅是配好的（workflow 3:1 / api 3.5:1 / profile 2:1 / credits 1.33:1），`.home-panel-art` 用 `object-fit: contain` + `transform: scale(1.08)` + `transform-origin: center bottom`。

## 验收
1. 基线视口 **1432×828** 截首页图，与 `http://127.0.0.1:3458/ui-lab.html` 的组件**逐个比对**：材质、圆角、阴影、控件各状态都应一致
2. 七档视口 1920 / 1432 / 1280 / 1024 / 900 / 768 / 672 全部满足：`document.documentElement.scrollWidth === innerWidth`、无元素越界、Console 零 error
3. 三个视图（首页 / AI 课件工坊 / 探索空间）切换正常，导航滑块跟随
4. 截图前先点掉开场遮罩 `.intro-continue`
5. 用无头 Edge + CDP 截图取证，不要肉眼估

## 交付
- 首页 1432×828 截图
- 改了哪些文件的清单（限 `src/public/**`）
- `?v=` 最终版本号
- 与 ui-lab 仍有差异的地方（若有，说明为什么）

====
