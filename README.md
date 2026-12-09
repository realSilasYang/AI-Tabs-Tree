<h1 align="center">标签树</h1>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<h2 align="center">将 Zen Browser 原生垂直标签栏升级为轻量流畅、可折叠的树状标签页。</h2>
<p align="center">自动上下级归树、标签树导航面板、AI 智能整理与自动重命名、可定制树配色与引导线、拖拽指派缩进、非法操作拦截提示、分屏同步、虚拟分支、滚动位置记忆、彻底卸载清理、会话持久化与 42 语言自动本地化。</p>

## 主要功能

- 🌳 **自动上下级归树**：从当前标签页或 Glance 预览页打开链接时自动作为下级标签挂入当前分支（默认最大 **4 级**，支持在设置中调为不限或 2 / 4 / 6 / 8 级）；地址栏新建或空白标签保持顶层。
- 📂 **折叠分支与平滑动画**：悬停图标点击展开/折叠箭头、按 `Alt + Shift + ↓` 或双击分支标签空白处即可切换折叠状态。折叠后的分支标签会在右侧关闭按钮位置显示圆角胶囊计数角标（悬停时切换显示原生关闭按钮），并在图标角保留音频/阻塞/提醒状态点。
- 🧭 **标签树导航面板与下级预览**：鼠标悬停在标签栏外侧边缘（或按 `Alt + A`）即可呼出导航面板，汇总展示当前工作区全部拥有下级标签的分支与虚拟分支；支持面板锁定、一键全部折叠/展开、多维度查看与重排、单行不换行的悬停树预览（顶部包含当前悬停分支本身并用虚线分隔下级结构），以及点击顶部「标签树」直接打开独立设置页。
- ✨ **AI 智能整理与动态重命名**：支持一键对当前工作区或指定分支执行 AI 语义归树与虚拟分支创建（分组后默认以最新创建时间与最多访问次数为最优先排序依据，支持与独立标签页混合排列或分区置顶），并在分支内容变动超过 **30%** 时自动重命名以贴合最新主题。
- 🎨 **自定义配色、引导线与紧凑模式适配**：高亮通往当前激活标签的分支路径（柔和 2px 圆角引导线）；支持每棵树独立配色或固定颜色（黄/蓝/绿/紫/红/青/粉/橙/靛蓝/青柠/灰）、引导线与数量角标跟随配色开关、分支图标下方指示条开关与范围（仅根标签 / 所有分支），以及角标计入分支自身与否的可选切换，并适配 Zen 紧凑侧栏点击角标展开/折叠。
- 🧩 **虚拟分支**：从同一常驻（Essentials）或固定标签页连续打开 `≥ 2` 个新标签时，自动生成常驻内存不休眠的虚拟分支标签——支持手动新建、自定义名称与图标、整棵树同步移动，采用与侧栏一致的一体化树状卡片展示下级标签（支持点击直达切换），并在下级标签全关或移出后按设置自动关闭。
- 🖱️ **直观拖拽归入、非法拦截与气泡通知**：拖拽至目标行中部（`25%–75%`）可归入其下级（悬停已折叠分支片刻自动预览展开，双击或点击展开按钮可转为真正展开）；拖拽至分支边界缝隙并左右微移指针即可实时调节插入层级。遇到不合法拖拽或无效树操作（例如拖入自身下级、固定/常驻标签加入标签树、跨工作区归入、超出最大级数或无目标节点）时将直接拒绝而不改变原有标签位置，并在当前激活网页右下角弹出轻量气泡通知说明原因。
- 🪟 **分屏视图与多选批量操作**：将 Zen 原生分屏组视为单一树节点处理（单窗格关闭无缝交接树关系），并支持对多选标签执行右键 **标签树** 批量操作。
- 💾 **会话持久化、滚动位置恢复与彻底清理**：通过 `SessionStore` 持久化树结构、折叠状态、自定义名称与图标，以及打开窗口时恢复垂直标签栏上次关闭时的滚动浏览位置；支持跨窗口实时同步、`Ctrl+Shift+T` 撤销关闭后的多代上级自动认领、`window.addUnloadListener` 热卸载，并在通过 Sine 卸载模组时彻底清理遗留属性、样式、偏好配置、会话数据与虚拟分支页。
- 🌍 **全语言本地化**：内置 Zen Browser 官方支持的全部 **42 种语言**，浏览器界面语言切换时右键菜单、导航面板、提示气泡、虚拟分支卡片与独立设置页均会实时更新；未知语言默认兜底为 **简体中文（`zh-CN`）**。

---

## 效果预览

<p align="center">
  <img width="100%" alt="Zen Browser 中的标签树导航面板和子孙标签页预览" src="./.demo/output/preview.png" />
</p>

<!-- tabs-tree-demo-video:start -->
[观看演示视频](./.demo/output/tabs-tree-demo.mp4)
<!-- tabs-tree-demo-video:end -->

---

## ⌨️ 交互与快捷键

| 操作 | 触发方式 |
| --- | --- |
| 展开 / 折叠分支 | 悬停标签图标点击箭头（紧凑模式下点击数字角标），或双击含下级分支标签行的空白区域 |
| 移入上方同级标签页 | `Alt` + `Shift` + `→` |
| 提升一级 | `Alt` + `Shift` + `←` |
| 聚焦到上级分支 | `Alt` + `Shift` + `↑` |
| 切换当前分支折叠/展开 | `Alt` + `Shift` + `↓` |
| 返回上一个访问过的标签页 | `Alt` + `↑`，或左键点击工具栏 / 导航面板顶栏 `↑` 按钮（右键或下拉显示访问历史） |
| 前往下一个访问过的标签页 | `Alt` + `↓`，或左键点击工具栏 / 导航面板顶栏 `↓` 按钮（右键或下拉显示访问历史） |
| 呼出 / 收起标签树导航面板 | `Alt` + `A`，或悬停在标签栏外侧边缘；支持点击锁定保持展开、悬停标签行预览下级结构或点击顶部「标签树」直达设置 |
| 按维度查看与重排工作区标签页 | 点击导航面板顶栏的查看/排序按钮（右键或下拉选择维度），或右键标签页打开 **标签树 → 查看/排列标签页** |
| 拖拽归入下级标签 | 将标签拖到目标行中部区域（`25%–75%`）松手；悬停已折叠分支片刻会自动展开 |
| 拖拽指定落点层级 | 在分支间隙处水平移动指针（每 `14px` 切换一级）实时预览插入线深浅；不合法放置会自动拒绝并弹出气泡提示 |
| 多选批量操作 | 多选标签后右键点击 **标签树** 子菜单进行批量归入、提升、脱离、移入新虚拟分支、折叠或关闭 |

---

## 🔖 安装

### 推荐：通过 Sine 安装

[Sine](https://github.com/CosmoCreeper/Sine) 是面向 Firefox 系浏览器的社区模组管理器，支持一键安装、更新与设置界面管理。

1. 按照 [Sine 安装指南](https://github.com/CosmoCreeper/Sine) 在 Zen Browser 中安装好 Sine。
2. 在 Zen 设置的 Sine 模组页面中：
   - **已收录至 Sine Store 后**：直接搜索 **AI Tabs Tree** 点击 **安装**。
   - **通过 GitHub 链接安装**：开启 Sine 设置中的 **允许从非官方来源安装 JS 脚本**（`sine.allow-unsafe-js`），输入仓库地址 `realSilasYang/AI-Tabs-Tree` 后安装。
3. 如有提示，重启浏览器。

### 手动安装（本地 Sine 目录）

1. 打开浏览器配置目录中的 `chrome/sine-mods/`。
2. 将运行所需文件（`theme.json`、`preferences.json`、`settings.html`、`styles/`、`icons/`、`JS/`）放入 `chrome/sine-mods/tabs-tree`（或在工程根目录执行 `python -B scripts/sync_runtime.py` 自动同步）。
3. 在 `mods.json` 中注册或通过 Sine 本地安装加载，并启用 JS 模组支持。

---

## ⚙️ 偏好设置

Sine 用户可直接前往 **设置 → Sine Mods → 标签树** 调整全部选项（均即时生效，无需重启）。也可在 `about:config` 中手动修改：

| 偏好键 | 可选值 | 说明 |
| --- | --- | --- |
| `sine.tabs-tree.maxDepth` | `"0"` 不限 · `"2"` · `"4"` · `"6"` · `"8"` | 限制自动或手动建立分支的最大级数，从首次缩进算起。默认：`"4"`。 |
| `sine.tabs-tree.virtualGroup` | `true` / `false` | 在同一工作区从同一 Essentials 或固定标签页打开第二个普通标签页时自动建立虚拟分支。默认：`true`。 |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` / `false` | 分支下最后一个下级标签关闭或移出时，自动关闭该虚拟分支。默认：`true`。 |
| `sine.tabs-tree.dblclickToggle` | `true` / `false` | 侧栏展开时左键双击分支标签标题或空白处切换折叠/展开。默认：`true`。 |
| `sine.tabs-tree.statusDot` | `true` / `false` | 折叠后，隐藏的下级标签放音、阻塞或需要关注时在分支上显示提示点。默认：`true`。 |
| `sine.tabs-tree.restoreScrollPosition` | `true` / `false` | 打开窗口时恢复垂直标签栏上次关闭时的滚动浏览位置。默认：`true`。 |
| `sine.tabs-tree.toolbarShowTabBack` · `toolbarShowTabForward` | `true` / `false` | 分别控制在浏览器工具栏显示或隐藏“上一个/下一个访问过的标签页”按钮。默认：`true`。 |
| `sine.tabs-tree.treeStandaloneOrder` | `"mixed"` · `"trees-first"` · `"standalone-first"` | 控制 AI 智能整理与保留标签树结构的排列标签页时，标签树与独立标签页的上下位置关系（混合排列 / 标签树在上方 / 独立标签页在上方）。默认：`"mixed"`。 |
| `sine.tabs-tree.viewCountWindow` · `autoSortByViewCount` | `"1h"` · `"1d"` · `"3d"` · `"7d"` / 布尔值 | 配置访问次数统计时段（默认 `"7d"`）及是否自动按访问次数重排标签页（默认 `false`）。 |
| `sine.tabs-tree.navigatorEnabled` | `true` / `false` | 悬停标签栏外侧边缘启用当前工作区的标签树导航面板。默认：`true`。 |
| `sine.tabs-tree.navigatorShowMore` · `navigatorShowTabBack` · `navigatorShowTabForward` · `navigatorShowAi` · `navigatorShowSortView` · `navigatorShowCollapse` · `navigatorShowExpand` · `navigatorShowClearWorkspace` · `navigatorShowLock` | `true` / `false` | 分别控制在导航面板顶栏显示或隐藏更多、上/下一个访问过的标签页、AI 智能整理、查看/排序、全部折叠、全部展开、解散全部标签树与锁定面板按钮。默认：`true`。 |
| `sine.tabs-tree.aiProvider` · `aiApiKey` · `aiBaseUrl` · `aiModel` · `aiPrompt` · `autoRenameTreeOnChange` | 字符串 / 布尔值 | 配置 AI 服务提供商、密钥、接口地址、模型、自定义提示词，以及当标签树内容变动超过 30% 时自动重命名（默认：`true`）。 |
| `sine.tabs-tree.treeColor` | `"auto"` · `"yellow"` · `"blue"` · `"green"` · `"purple"` · `"red"` · `"cyan"` · `"pink"` · `"orange"` · `"indigo"` · `"lime"` · `"gray"` | 为同一工作区的每棵树自动分配不同配色，或统一指定单色主题。默认：`"auto"`。 |
| `sine.tabs-tree.tintGuideLines` | `true` / `false` | 侧栏树引导线跟随标签树配色，关闭时显示为灰色。默认：`true`。 |
| `sine.tabs-tree.tintCollapsedCount` | `true` / `false` | 侧栏与导航面板的数量角标底色跟随标签树配色。默认：`false`。 |
| `sine.tabs-tree.showParentMarker` | `true` / `false` | 在拥有下级标签的分支图标下方显示短横线指示条。默认：`true`。 |
| `sine.tabs-tree.parentMarkerScope` | `"top"` · `"all"` | 仅标记每棵树的根标签（`"top"`）或标记所有拥有下级标签的分支（`"all"`）。默认：`"top"`。 |
| `sine.tabs-tree.showCollapsedCount` | `true` / `false` | 折叠时在侧栏标出分支标签页总数角标。默认：`true`。 |
| `sine.tabs-tree.includeParentInCount` | `true` / `false` | 侧栏与导航面板角标同时计入分支自身，关闭时只统计下级标签数量。默认：`true`。 |
| `sine.tabs-tree.showGuideLines` | `true` / `false` | 侧栏展开时绘制连接上级分支与下级标签的树引导线。默认：`true`。 |
| `cmi-Switch-Icon-Package` | `0` 关闭 · `1` FluentUI · `2` ZenUI | 与 [Context-Menu-Icons](https://github.com/Starry-AXQG/Context-Menu-Icons) 自动联动：`0` 时隐藏菜单图标，`2` 时同步 ZenUI 线宽风格。 |

---

## 🌍 多语言支持

内置 Zen Browser 官方支持的全部 **42 种语言**，浏览器界面语言切换时右键菜单、导航面板、提示气泡、虚拟分支卡片与独立设置页均会实时更新；遇到未收录的区域语言标识时，默认兜底显示为 **简体中文（`zh-CN`）**。

---

## 📦 目录结构

- `theme.json`：独立 Sine Mod 清单（开启 `supportsUnload: true`、运行期动态加载 Author Sheet）。
- `preferences.json`：Sine 模组配置按钮入口占位清单（点击齿轮按钮直达独立设置页）。
- `settings.html` / `styles/settings.css` / `icons/favicon.svg`：多路由独立设置页界面、样式表与模组图标。
- `JS/Tabs_Tree.uc.js`：主入口控制器、热卸载与 Sine 卸载彻底清理、跨标签恢复协调、滚动位置记忆与 AI 整理编排。
- `JS/tabs_tree/`：按需加载内部子模块（`i18n.js`、`constants.js`、`tree.js`、`renderer.js`、`store.js`、`dnd.js`、`history.js`、`navigator.js`、`ui.js`、`ai.js`、`settings.js`、`theme-init.js`）。

---

## 兼容性

本模组专为 **Zen Browser** 原生垂直标签栏设计，完整兼容工作区（Workspaces）、Essentials、Glance 预览页、紧凑（Compact）侧边栏模式与分屏视图（Split View）。

## 许可证

见 [LICENSE](LICENSE)。

## Star 趋势

<a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date" />
  </picture>
</a>
