<h1 align="center">Tabs Tree（标签页树）</h1>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

<h2 align="center">将 Zen Browser 原生垂直标签栏升级为轻量流畅、可折叠的树状标签页。</h2>
<p align="center">自动父子嵌套、标签树导航面板、可定制树配色与引导线、拖拽指派缩进、非法操作拦截提示、分屏同步、虚拟分组、彻底卸载清理、会话持久化与 42 语言自动本地化。</p>

## 主要功能

- 🌳 **自动父子嵌套**：从当前标签页或 Glance 预览页打开链接时自动作为子标签挂载（默认最大缩进 **4 层**，支持在设置中调为不限或 2 / 4 / 6 / 8 层）；地址栏新建或空白标签保持顶层。
- 📂 **折叠分支与平滑动画**：悬停图标点击展开/折叠箭头、按 `Alt + Shift + ↓` 或双击父标签空白处即可切换折叠状态。折叠后的父标签会在右侧关闭按钮位置显示圆角胶囊计数角标（悬停时切换显示原生关闭按钮），并在图标角保留音频/阻塞/提醒状态点。
- 🧭 **标签树导航面板与子孙预览**：鼠标悬停在标签栏最左侧即可呼出导航面板，按窗口和工作区汇总展示全部父标签页与计数；支持面板锁定、全窗口一键折叠/展开、单行不换行的悬停树预览（顶部包含当前悬停父标签本身并用虚线分隔子孙分支），以及点击顶部「标签树」直接打开模组设置。
- 🎨 **自定义配色、引导线与紧凑模式适配**：高亮相邻到当前激活标签的分支路径（柔和 2px 圆角引导线）；支持每棵树独立配色或固定颜色（黄/蓝/绿/紫/灰）、引导线与数量角标跟随配色开关、父标签底部指示条开关与范围（仅最外层 / 所有层级），以及角标计入父页与否的可选切换，并适配 Zen 紧凑侧栏点击角标展开/折叠。
- 🧩 **Essentials / 固定标签页虚拟分组**：从同一 Essentials 或固定标签页连续打开 `≥ 2` 个新标签时，自动生成激活状态的虚拟分组父标签——优先复用 Zen 原生图标与标题，页面采用与侧栏一致的一体化树状样式（来源父项直接向下分支连接子标签并支持点击直达切换），提示信息收纳于右下角无边框悬停图标，并在子页全关或移出后自动销毁。
- 🖱️ **直观拖拽挂载、非法拦截与气泡通知**：拖拽至目标行中部（`25%–75%`）可挂载为其子标签（悬停已折叠父节点片刻自动展开）；拖拽至分支边界缝隙并左右微移指针即可实时调节插入深度。遇到不合法拖拽或无效树操作（例如父页拖入自身子孙、固定/常驻标签加入标签树、同窗跨工作区嵌套、超出最大层数或无父/子/同级目标）时将直接拒绝而不改变原有标签位置，并在当前激活网页右下角弹出轻量气泡通知说明原因。
- 🪟 **分屏视图与多选批量操作**：将 Zen 原生分屏组视为单一树节点处理（单窗格关闭无缝交接树关系），并支持对多选标签执行右键 **标签树** 批量操作。
- 💾 **会话持久化、免重启热卸载与彻底清理**：通过 `SessionStore` 持久化树结构、折叠状态与 `F2` 自定义名称，支持跨窗口实时同步、`Ctrl+Shift+T` 撤销关闭后的多代祖先自动认领；支持 `window.addUnloadListener` 热卸载，并在通过 Sine 卸载模组时彻底清理遗留属性、样式、偏好配置、会话数据与虚拟分组页。
- 🌍 **全语言本地化**：内置 Zen Browser 官方支持的全部 **42 种语言**，浏览器界面语言切换时右键菜单、导航面板、提示气泡、虚拟标签页与 Sine 设置弹窗均会实时更新；未知语言默认兜底为 **简体中文（`zh-CN`）**。

---

## 效果预览

<p align="center">
  <img width="100%" alt="Zen Browser 中的标签树导航面板和子孙标签页预览" src="./.demo/output/preview.png" />
</p>

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/5881371b-9e8c-4cbe-a582-b424e773b1b4

<!-- tabs-tree-demo-video:end -->

---

## ⌨️ 交互与快捷键

| 操作 | 触发方式 |
| --- | --- |
| 展开 / 折叠分支 | 悬停标签图标点击箭头（紧凑模式下点击数字角标），或双击含子树标签行的空白区域 |
| 嵌套到上方同级标签下 | `Alt` + `Shift` + `→` |
| 移出当前父标签 | `Alt` + `Shift` + `←` |
| 聚焦到父标签 | `Alt` + `Shift` + `↑` |
| 切换当前分支折叠/展开 | `Alt` + `Shift` + `↓` |
| 拖拽挂载为子标签 | 将标签拖到目标行中部区域（`25%–75%`）松手；悬停已折叠父节点片刻会自动展开 |
| 拖拽指定落点层级 | 在分支间隙处水平移动指针（每 `14px` 切换一级）实时预览插入线深浅；不合法放置会自动拒绝并弹出气泡提示 |
| 呼出标签树导航面板 | 悬停在标签栏最左侧边缘；支持点击锁定保持展开、悬停标签行预览树结构或点击顶部「标签树」直达设置 |
| 多选批量操作 | 多选标签后右键点击 **标签树** 子菜单进行批量嵌套、移出、分离、折叠或关闭 |

---

## 🔖 安装

### 推荐：通过 Sine 安装

[Sine](https://github.com/CosmoCreeper/Sine) 是面向 Firefox 系浏览器的社区模组管理器，支持一键安装、更新与设置界面管理。

1. 按照 [Sine 安装指南](https://github.com/CosmoCreeper/Sine) 在 Zen Browser 中安装好 Sine。
2. 在 Zen 设置的 Sine 模组页面中：
   - **已收录至 Sine Store 后**：直接搜索 **Tabs Tree** 点击 **安装**。
   - **通过 GitHub 链接安装**：开启 Sine 设置中的 **允许从非官方来源安装 JS 脚本**（`sine.allow-unsafe-js`），输入仓库地址 `realSilasYang/Tabs-Tree` 后安装。
3. 如有提示，重启浏览器。

### 手动安装（本地 Sine 目录）

1. 打开浏览器配置目录中的 `chrome/sine-mods/`。
2. 将整个 `tabs-tree` 文件夹（包含 `theme.json`、`preferences.json`、`JS/`）放入 `chrome/sine-mods/tabs-tree`。
3. 在 `mods.json` 中注册或通过 Sine 本地安装加载，并启用 JS 模组支持。

---

## ⚙️ 偏好设置

Sine 用户可直接前往 **设置 → Sine Mods → 标签页树** 调整全部选项（均即时生效，无需重启）。也可在 `about:config` 中手动修改：

| 偏好键 | 可选值 | 说明 |
| --- | --- | --- |
| `sine.tabs-tree.maxDepth` | `"0"` 不限 · `"2"` · `"4"` · `"6"` · `"8"` | 限制自动或手动嵌套的深度，从首次缩进算起。默认：`"4"`。 |
| `sine.tabs-tree.virtualGroup` | `true` / `false` | 在同一工作区从同一 Essentials 或固定标签页打开第二个普通标签页时自动分组。默认：`true`。 |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` / `false` | 最后一个子标签页关闭或移出时，关闭虚拟分组页。默认：`true`。 |
| `sine.tabs-tree.dblclickToggle` | `true` / `false` | 侧栏展开时左键双击父标签页标题或空白处切换折叠/展开。默认：`true`。 |
| `sine.tabs-tree.statusDot` | `true` / `false` | 折叠后，隐藏子页放音、阻塞或需要关注时在父标签页显示提示点。默认：`true`。 |
| `sine.tabs-tree.navigatorEnabled` | `true` / `false` | 悬停标签栏最左侧启用跨窗口与跨工作区的标签树导航面板。默认：`true`。 |
| `sine.tabs-tree.treeColor` | `"auto"` · `"yellow"` · `"blue"` · `"green"` · `"purple"` · `"gray"` | 为同一工作区的每棵树自动分配不同配色，或统一指定单色主题。默认：`"auto"`。 |
| `sine.tabs-tree.tintGuideLines` | `true` / `false` | 侧栏层级引导线跟随标签树配色，关闭时显示为灰色。默认：`true`。 |
| `sine.tabs-tree.tintCollapsedCount` | `true` / `false` | 侧栏与导航面板的数量角标底色跟随标签树配色。默认：`false`。 |
| `sine.tabs-tree.showParentMarker` | `true` / `false` | 在父标签页图标下方显示短横线指示条。默认：`true`。 |
| `sine.tabs-tree.parentMarkerScope` | `"top"` · `"all"` | 仅标记最外层树的起点（`"top"`）或标记所有嵌套层级的父标签页（`"all"`）。默认：`"top"`。 |
| `sine.tabs-tree.showCollapsedCount` | `true` / `false` | 折叠时在侧栏标出子树标签页总数角标。默认：`true`。 |
| `sine.tabs-tree.includeParentInCount` | `true` / `false` | 侧栏与导航面板角标计入父标签页本身，关闭时只统计后代子页数量。默认：`true`。 |
| `sine.tabs-tree.showGuideLines` | `true` / `false` | 侧栏展开时绘制连接父子标签页的层级引导线。默认：`true`。 |
| `cmi-Switch-Icon-Package` | `0` 关闭 · `1` FluentUI · `2` ZenUI | 与 [Context-Menu-Icons](https://github.com/Starry-AXQG/Context-Menu-Icons) 自动联动：`0` 时隐藏菜单图标，`2` 时同步 ZenUI 线宽风格。 |

---

## 🌍 多语言支持

内置 Zen Browser 官方支持的全部 **42 种语言**，浏览器界面语言切换时右键菜单、导航面板、提示气泡、虚拟标签页与 Sine 设置弹窗均会实时更新；遇到未收录的区域语言标识时，默认兜底显示为 **简体中文（`zh-CN`）**。

---

## 📦 目录结构

- `theme.json`：独立 Sine Mod 清单（开启 `supportsUnload: true`、运行期动态加载 Author Sheet）。
- `preferences.json`：Sine 设置界面描述文件（静态兜底为简体中文，加载后按浏览器语言实时翻译）。
- `JS/Tabs_Tree.uc.js`：主入口控制器、热卸载与 Sine 卸载彻底清理、跨标签恢复协调及设置页多语言挂接。
- `JS/tabs_tree/`：按需加载内部子模块（`i18n.js`、`constants.js`、`tree.js`、`renderer.js`、`store.js`、`dnd.js`、`navigator.js`、`ui.js`）。

---

## 兼容性

本模组专为 **Zen Browser** 原生垂直标签栏设计，完整兼容工作区（Workspaces）、Essentials、Glance 预览页、紧凑（Compact）侧边栏模式与分屏视图（Split View）。

## 许可证

见 [LICENSE](LICENSE)。

## Star 趋势

<a href="https://www.star-history.com/#realSilasYang/Tabs-Tree&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date" />
  </picture>
</a>
