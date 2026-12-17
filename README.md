<div align="center">
  <img src="./docs/images/logo.svg" width="112" height="112" alt="标签树 Logo">

  <p><strong>简体中文</strong> · <a href="./docs/README.zh-HK.md">繁體中文（香港）</a> · <a href="./docs/README.zh-TW.md">繁體中文（台灣）</a> · <a href="./docs/README.en.md">English</a> · <a href="./docs/README.ja.md">日本語</a> · <a href="./docs/README.vi.md">Tiếng Việt</a> · <a href="./docs/README.ko.md">한국어</a> · <a href="./docs/README.es.md">Español</a> · <a href="./docs/README.fr.md">Français</a> · <a href="./docs/README.pt.md">Português</a> · <a href="./docs/README.ru.md">Русский</a> · <a href="./docs/README.de.md">Deutsch</a> · <a href="./docs/README.it.md">Italiano</a></p>

  <h1>标签树</h1>

  <p><strong>将 Zen Browser 原生垂直标签栏升级为脉络分明的树状标签页，支持自动上下级归树、侧缘导航面板、AI 智能整理与 42 语言母语级本地化</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.3-faad14?style=flat-square" alt="当前版本"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="开源许可证"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-%E5%9E%82%E7%9B%B4%E6%A0%87%E7%AD%BE%E6%A0%8F-1f1d23?style=flat-square" alt="Zen Browser 平台"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-%E6%94%AF%E6%8C%81%E7%83%AD%E5%8D%B8%E8%BD%BD-3b82f6?style=flat-square" alt="Sine 模组支持"></a>
    <a href="#8-偏好设置一览"><img src="https://img.shields.io/badge/i18n-42%20%E7%A7%8D%E8%AF%AD%E8%A8%80-10b981?style=flat-square" alt="42 种语言内置"></a>
  </p>

  <p>
    <a href="#界面与演示">界面与演示</a> ·
    <a href="#用户使用指南">用户指南</a> ·
    <a href="#开发者指南">开发者指南</a> ·
    <a href="#打赏">打赏支持</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">问题反馈</a>
  </p>
</div>

标签树（AI Tabs Tree）是一款专为 Zen Browser 垂直侧边栏打造的轻量树状标签页模组。从当前页面或 Glance 预览页点开的链接会自动缩进归入下级，并通过圆角树引导线、分支指示条与胶囊计数角标清晰呈现来龙去脉；鼠标贴近侧栏外缘即可呼出标签树导航面板并悬停预览完整下级结构。内置 AI 可结合网页主题将散乱标签整理为带配色的虚拟分支，在内容变动超过 30% 时自动更新名称，并默认按最新创建时间与最高访问频次优先排序；会话持久化、关闭标签多代回溯恢复、分屏同步、非法拖拽右下角气泡提醒与零残留热卸载，共同保障日常高密度浏览始终井然有序。

# 界面与演示

[![标签树导航面板与下级网页悬停预览](./.demo/output/preview.png)](./.demo/output/preview.png)

左侧垂直标签栏以多色树引导线与胶囊计数角标展示多级折叠结构；贴近侧栏外缘呼出「标签树」导航面板后，无需展开折叠分支，悬停任一节点即可预览从当前分支到各层子网页的完整脉络，点击顶部「标签树」标题即可直达独立设置页。

### 🎬 演示视频

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/d6d5f438-093d-43e3-aa23-515e62c947be

<!-- tabs-tree-demo-video:end -->

---
**[用户使用指南](#用户使用指南)**<br>
[安装与首次使用](#1-安装与首次使用) · [快捷键与基本操作](#2-快捷键与基本操作) · [自动归树、拖拽层级与安全护栏](#3-自动归树拖拽层级与安全护栏) · [导航面板、悬停预览与排列标签页](#4-导航面板悬停预览与排列标签页)<br>
[虚拟分支、分屏视图与批量操作](#5-虚拟分支分屏视图与批量操作) · [AI 智能整理与动态重命名](#6-ai-智能整理与动态重命名) · [会话恢复、滚动记忆与彻底卸载](#7-会话恢复滚动记忆与彻底卸载) · [偏好设置一览](#8-偏好设置一览)

**[开发者指南](#开发者指南)**<br>
[目录结构与运行态边界](#1-目录结构与运行态边界) · [生命周期、子模块加载与热卸载](#2-生命周期子模块加载与热卸载) · [树模型、多代恢复与分屏同步](#3-树模型多代恢复与分屏同步)<br>
[AI 编排、排序规则与 42 语言架构](#4-ai-编排排序规则与-42-语言架构) · [双语 4K 演示自动化渲染与发布](#5-双语-4k-演示自动化渲染与发布)

# 打赏

如果标签树与 AI 智能整理为您在日常查阅资料和高密度网页浏览中节省了时间，欢迎通过下方二维码打赏作者。请选择支持方式：

<p align="center">
  <img src="./docs/donate/wechat-pay.png" width="220" alt="微信支付打赏二维码">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./docs/donate/alipay.png" width="220" alt="支付宝打赏二维码">
</p>

# 用户使用指南

## 1. 安装与首次使用

### 🔖 通过 Sine 安装

[Sine](https://github.com/CosmoCreeper/Sine) 是面向 Firefox 系浏览器的社区模组管理器，支持一键安装、热重载与更新管理：

1. 按照 [Sine 安装指南](https://github.com/CosmoCreeper/Sine) 在 Zen Browser 中完成 Sine 安装。
2. 打开浏览器 **设置 → Sine Mods**：
   - **Sine Store 市场安装**：在市场中搜索 **AI Tabs Tree**，点击 **安装**。
   - **GitHub 仓库地址安装**：在 Sine 设置中开启 **允许从非官方来源安装 JS 脚本**（`sine.allow-unsafe-js`），输入 `realSilasYang/AI-Tabs-Tree` 后点击安装（仓库已配置归档过滤，仅下载 `< 1 MB` 的精简运行文件）。
3. 安装后无需重启即可立即生效；点击导航面板顶部的 **标签树** 标题（或在 Sine 模组列表中点击齿轮按钮），即可打开多路由独立设置页（`chrome://sine/content/tabs-tree/settings.html`）。

## 2. 快捷键与基本操作

### ⌨️ 默认全局快捷键

所有快捷键均可在独立设置页的 **快捷键** 标签页中录制修改或一键恢复默认：

| 按键 | 作用范围 | 操作 |
| --- | --- | --- |
| `Alt+Shift+→` | 当前标签页 | 归入上方同级标签页，成为其子网页 |
| `Alt+Shift+←` | 当前标签页 | 将当前分支从父节点提升一级 |
| `Alt+Shift+↑` | 树内标签页 | 聚焦并切换到直接上级分支 |
| `Alt+Shift+↓` | 分支标签页 | 切换当前分支的折叠 / 展开状态 |
| `Alt+↑` | 全局窗口 | 返回上一个访问过的标签页（对应工具栏 / 导航面板 `↑` 按钮） |
| `Alt+↓` | 全局窗口 | 前往下一个访问过的标签页（对应工具栏 / 导航面板 `↓` 按钮） |
| `Alt+A` | 全局窗口 | 呼出或收起当前工作区的标签树导航面板 |

### 🖱️ 日常折叠与历史回溯

- **快速折叠与展开**：将鼠标悬停在分支图标上点击展开/折叠小箭头（Zen 紧凑侧栏模式下直接点击数字角标），或左键双击分支标签空白处即可平滑收放整组下级网页。折叠后右侧显示胶囊总数角标（悬停自动切换为原生关闭按钮），若隐藏子页正在播放音频、自动播放受阻或需要关注，分支图标角会实时亮起状态提示点。
- **跨标签访问历史**：除键盘 `Alt+↑` / `Alt+↓` 外，左键点击浏览器工具栏或导航面板顶栏的 `↑` / `↓` 按钮可按真实浏览先后顺序回退或前进；**右键点击或按住下拉**可直接展开最近访问过的标签历史列表并一键跳转。

## 3. 自动归树、拖拽层级与安全护栏

| 想做什么 | 操作方法与规则 |
| --- | --- |
| 顺着链接自动建树 | 从当前网页或 Zen Glance 预览页点开新链接时，新标签会自动缩进挂在源标签下方（默认上限 **4 级**，可在设置中改为不限或 `2 / 4 / 6 / 8` 级）；地址栏新建或空白标签保持顶层独立 |
| 拖拽归入某个分支 | 将标签或整棵分支拖到目标标签行的中部区域（`25%–75%`）松手；悬停在已折叠分支上片刻会自动临时展开以便精确落位 |
| 拖拽指定落点层级 | 拖到两个分支之间的缝隙并**左右微移鼠标**（每 `14px` 切换一级），插入预览线会实时跟随缩进深浅，松手即按所选层级落位 |
| 整棵分支同步移动 | 拖动包含子网页的上级分支（或折叠分支）时，整棵子树会保持原有层级结构一并迁移 |
| 非法操作自动拦截 | 若不慎将上级分支拖入其自身或自身下级标签、尝试将常驻（Essentials）/固定标签缩进建树、跨工作区归入或超出最大级数，模组会直接拦截且不改动原有顺序，同时在网页右下角弹出轻量气泡温和提醒原因 |

## 4. 导航面板、悬停预览与排列标签页

### 🧭 侧缘呼出与不换行下级预览

- **贴近边缘即刻浮现**：将鼠标移至垂直标签栏最外侧边缘（自动适配左侧或右侧标签栏布局）即可呼出「标签树」导航面板；移回网页正文阅读区后自动悄然收起，不遮挡视野。点击面板右上角的 **锁形按钮** 可将其常驻固定。
- **单行清晰悬停预览**：在导航面板中悬停任一分支，侧旁会浮现单行不换行的树状预览卡片——顶部展示当前悬停分支标题与域名，虚线下方完整列出各层下级网页，无需展开侧栏折叠项即可看清每层细节并点击直达。

### ⇅ 多角度查看与「排列标签页」

点击导航面板顶栏的 **查看/排列** 按钮（或右键标签页选择 **标签树 → 查看/排列标签页**），可随时在树形目录与 6 种排序维度（**创建时间最新/最早、最近访问最新/最早、访问次数最多/最少**）之间切换查看：

- **仅切换查看视角**：在面板内按时间或热度快速检索全工作区标签页，不改动侧栏原有位置。
- **真正重排侧栏标签页**：点击筛选栏右侧的 **排列** 按钮会打开「排列标签页」确认框，提供两种策略：
  1. **保留标签树结构**：以整棵标签树为单位按子树最优指标排序，树内同级节点仅在各自父分支内部重排，并遵循设置中的「混合排列 / 标签树在上方 / 独立标签页在上方」顺序规则；
  2. **解散标签树并排列**：一键拆散当前工作区所有层级，将全部标签页展平后统一按所选维度排列。

## 5. 虚拟分支、分屏视图与批量操作

- **虚拟分支（Virtual Branches）**：在同一工作区内，从同一个常驻（Essentials）或固定（Pinned）标签连续打开第 2 个普通标签时，会自动为其创建常驻内存、不会被浏览器休眠丢弃的虚拟分支。点击虚拟分支可在网页区打开与侧栏风格一致的**树状总览卡片**，点击任意一行立刻切换标签页；支持自定义名称与图标，也可通过右键菜单手动将任意标签移入新建虚拟分支。当组内最后一个子标签关闭或移出时，默认自动关闭空虚拟分支。
- **Zen 分屏视图（Split View）无缝协同**：将 Zen 原生分屏组视为单一树节点统一缩进与绘制引导线；当分屏中任一窗格关闭时，原有上下级关系会自动平滑移交给剩余窗格，绝不断链。
- **多选批量管理、单树独立配色与分层收藏**：按住 `Ctrl` 或 `Shift` 多选标签页后打开右键 **标签树** 菜单，可批量归入、提升、脱离、移入新虚拟分支、AI 智能整理、折叠/展开或整组关闭；支持为单棵标签树单独指定配色，并可将整棵标签树及多级嵌套子分支保留原有文件夹层级一键加入书签。

## 6. AI 智能整理与动态重命名

### ✨ 一键语义归类与优先级排序

在独立设置页 **AI 智能整理** 路由中，模组内置 **DeepSeek、OpenAI、Claude (Anthropic)、Gemini、OpenRouter、Grok (xAI)、通义千问、智谱 GLM、Kimi (Moonshot)、豆包、硅基流动与本地 Ollama** 等主流预设，也可填写任意自定义兼容接口（切换预设不会清空已保存的密钥，并支持一键 **⚡ 测试连接**）。

点击导航面板顶栏的 **✨ AI 智能整理**（或右键针对单棵分支执行重整 / 重命名）：

1. **多源上下文理解**：自动提取当前工作区各标签页标题、域名与页面摘要（必要时补充陌生标签检索线索），按主题语义建立清晰的虚拟分支与多级子树，并为每组挑选贴切名称与配色。
2. **时效与热度优先排序**：完成分组后，默认以 **最新创建时间** 与 **最多访问次数** 作为最核心的优先排序依据，把你刚打开和最常查阅的分支排在最顺手的位置，同时遵循 `混合排列（默认）`、`标签树在上方` 或 `独立标签页在上方` 的布局偏好。
3. **变动超过 30% 自动重命名**：默认开启；当某棵 AI / 虚拟标签树内的标签增减或页面跳转变动累计超过 **30%** 时，后台会自动通过 AI 重新生成贴合当前最新主题的分支名称。
4. **42 语言母语级内置提示词**：内置提示词针对全部 42 种支持语言逐一按母语习惯编写（零英语兜底、零生硬机翻），你也可以在设置页随时审阅、编辑自定义规则或一键恢复默认提示词。

## 7. 会话恢复、滚动记忆与彻底卸载

- **关闭标签多代回溯恢复**：树内标签页关闭后通过 `Ctrl+Shift+T` 恢复（或跨会话重启恢复）时，模组不仅记录直接父节点，还会持久化完整的**多代祖先身份链与同级相邻锚点**——即使直接父标签也已关闭，恢复的标签仍会自动向上回溯挂回最近存活的上级分支并还原相对位置。
- **垂直标签栏滚动位置记忆**：关闭或重启浏览器窗口后，自动精确恢复垂直标签栏上次浏览到的滚动位置。
- **热卸载与零残留彻底清理**：完整实现 `supportsUnload: true` 与 `window.addUnloadListener`。停用或热重载时即时卸载动态样式表与全部 DOM 节点；通过 Sine 卸载移除模组时，自动清除所有标签属性、`SessionStore` 会话键值、`sine.tabs-tree.*` 偏好配置并关闭虚拟分支标签页，无需重启且不留任何残余数据。

## 8. 偏好设置一览

独立设置页（`设置 → Sine Mods → 标签树`，或导航面板顶部点击 **标签树**）中的所有修改均**即时生效**，同时对应以下 `about:config` 偏好键：

| 偏好键 | 默认值 | 说明 |
| --- | --- | --- |
| `sine.tabs-tree.language` | `"auto"` | 界面与 AI 提示词语言；支持 `"auto"`（跟随浏览器）及全部 **42 种语言**手动切换 |
| `sine.tabs-tree.themeType` | `"auto"` | 独立设置页外观主题（`"auto"` 跟随系统 / `"dark"` 深色 / `"light"` 浅色，首屏同步加载零闪白） |
| `sine.tabs-tree.maxDepth` | `"4"` | 自动或手动建树的最大缩进级数（`"0"` 不限 · `"2"` · `"4"` · `"6"` · `"8"`） |
| `sine.tabs-tree.virtualGroup` | `true` | 从同一常驻（Essentials）或固定标签打开第 2 个普通标签时自动建立虚拟分支 |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` | 虚拟分支下最后一个子标签关闭或移出时自动关闭该虚拟分支 |
| `sine.tabs-tree.dblclickToggle` | `true` | 侧栏展开时左键双击分支标签空白处切换折叠 / 展开 |
| `sine.tabs-tree.hoverAutoExpand` | `false` | 鼠标悬停在已折叠的分支标签上片刻后自动展开，移出标签栏后恢复折叠（与「悬停显示树形预览」互斥） |
| `sine.tabs-tree.hoverPreview` | `true` | 鼠标悬停在已折叠的分支标签上时弹出树形浮窗预览子标签（类似 Zen 文件夹默认效果），与「悬停自动展开」互斥 |
| `sine.tabs-tree.statusDot` | `true` | 分支折叠后，隐藏子页放音、受阻或需要关注时在图标上显示状态提示点 |
| `sine.tabs-tree.restoreScrollPosition` | `true` | 打开窗口时恢复垂直标签栏上次关闭时的滚动浏览位置 |
| `sine.tabs-tree.treeStandaloneOrder` | `"mixed"` | AI 智能整理与排列标签页时标签树与独立标签页的上下位置（`"mixed"` 混合排列 / `"trees-first"` 标签树在上方 / `"standalone-first"` 独立标签页在上方） |
| `sine.tabs-tree.viewCountWindow` · `autoSortByViewCount` | `"7d"` / `false` | 访问次数统计时间窗口（`"1h"` · `"1d"` · `"3d"` · `"7d"`）及是否按访问次数自动上浮标签页 |
| `sine.tabs-tree.toolbarShowTabBack` · `toolbarShowTabForward` | `true` | 在浏览器顶栏分别显示或隐藏「上一个 / 下一个访问过的标签页」按钮 |
| `sine.tabs-tree.toolbarShowNavigatorToggle` | `false` | 可选在浏览器工具栏显示「标签树导航面板」切换按钮（适配深浅主题与紧凑隐藏侧栏模式） |
| `sine.tabs-tree.navigatorEnabled` | `true` | 悬停标签栏外侧边缘呼出当前工作区的标签树导航面板 |
| `sine.tabs-tree.navigatorShow*` | `true` | 独立控制导航面板顶栏的更多、上/下历史标签、AI 整理、查看/排列、全部折叠、全部展开、解散全部与锁定按钮（隐藏项可收纳进「更多」菜单） |
| `sine.tabs-tree.menuShowTreeColor` · `menuShowBookmarkTree` | `true` | 在标签页右键「标签树」菜单（配色与收藏分组）中显示「标签树颜色」及「收藏标签树」 |
| `sine.tabs-tree.treeColor` | `"auto"` | 为每棵树自动分配独立配色（`"auto"`），或指定全局主题色；单树右键可覆盖设置专属颜色 |
| `sine.tabs-tree.tintGuideLines` · `tintCollapsedCount` | `true` / `false` | 侧栏树引导线或数量角标底色是否跟随对应标签树配色 |
| `sine.tabs-tree.showParentMarker` · `parentMarkerScope` | `true` / `"top"` | 在拥有下级的分支图标下方显示短横线指示条，范围可选仅根标签（`"top"`）或所有分支（`"all"`） |
| `sine.tabs-tree.showCollapsedCount` · `includeParentInCount` | `true` / `true` | 折叠时显示胶囊数量角标，以及角标数字是否同时计入分支自身 |
| `sine.tabs-tree.showGuideLines` | `true` | 侧栏展开时绘制连接上级分支与子标签的 2px 圆角树引导线 |
| `sine.tabs-tree.aiProvider` · `aiBaseUrl` · `aiApiKey` · `aiModel` · `aiPrompt` | 预设值 | AI 服务商、接口地址、密钥、模型名称与自定义系统提示词（清空自动恢复对应语言的母语级内置提示词） |
| `sine.tabs-tree.autoRenameTreeOnChange` | `true` | 当标签树内标签变动超过 30% 时自动通过 AI 更新为更贴切的新名称 |

# 开发者指南

## 1. 目录结构与运行态边界

```text
tabs-tree/
├─ JS/
│  ├─ Tabs_Tree.uc.js               唯一暴露给 Sine 的主入口控制器与生命周期编排器
│  └─ tabs_tree/                    按需加载内部子模块（严禁使用 .uc.js 后缀）
│     ├─ i18n.js                    42 种官方语言界面文案与 42 语言母语级 AI 提示词
│     ├─ constants.js               属性常量、偏好读取、Author Sheet 样式表与虚拟分支页构建
│     ├─ tree.js                    纯树结构父子查询、深度计算与子树遍历
│     ├─ renderer.js                侧栏缩进、圆角树引导线、胶囊计数角标与分支指示条渲染
│     ├─ store.js                   SessionStore 节点身份、多代祖先链持久化与跨窗口同步
│     ├─ dnd.js                     拖拽归入、缝隙水平选层级、悬停展开与非法操作拦截
│     ├─ history.js                 跨标签访问历史栈与时段访问频次统计
│     ├─ navigator.js               侧缘悬停导航面板、单行下级悬停预览与排列标签页模态框
│     ├─ ui.js                      右键上下文菜单、原生菜单补丁、全局快捷键与右下角气泡通知
│     ├─ ai.js                      多服务商 AI 语义整理请求、上下文提取与 30% 变动自动重命名
│     ├─ theme-init.js              独立设置页首屏零闪白同步主题初始化
│     └─ settings.js                多路由独立设置页渲染、42 语言下拉切换与连接测试
├─ styles/
│  └─ settings.css                  独立设置页响应式深浅色样式表
├─ icons/
│  └─ favicon.svg                   模组官方矢量图标
├─ docs/
│  ├─ README.*.md                   12 份非简体中文项目文档（港繁/台繁/英/日/越/韩/西/法/葡/俄/德/意）
│  ├─ images/logo.svg               文档顶栏品牌圆角徽标
│  └─ donate/                       微信支付与支付宝打赏二维码
├─ scripts/
│  ├─ sync_runtime.py               开发仓库 → Zen 运行态 sine-mods/tabs-tree 原子镜像同步工具
│  └─ install_git_hooks.py          Git 分支切换/合并/提交自动同步钩子安装器
├─ .demo/
│  ├─ assets/                       真实顶栏头像与原始高精度鼠标指针资源
│  ├─ code/                         基于无头 Zen (Gecko) + FFmpeg 的双语 4K 60fps 自动化渲染管线
│  └─ output/                       中英文双语 4K 预览图（preview*.png）与 45 秒演示视频（*.mp4）
├─ settings.html                    独立设置页入口（chrome://sine/content/tabs-tree/settings.html）
├─ theme.json / preferences.json    Sine 模组清单与配置入口占位定义
├─ .gitattributes                   统一 LF 行尾并通过 export-ignore 过滤线上 Sine 安装包体积
├─ AGENTS.md                        工程架构铁律、实时同步规范与历史避坑指南
└─ README.md / LICENSE              默认简体中文主文档与开源许可证
```

`.gitattributes` 将 `/.demo`、`/docs`、`/scripts`、`/AGENTS.md`、`/README.md`、`/LICENSE`、`/.git*` 均标记为 `export-ignore`。因此 GitHub 网页完整展示 13 语种文档与双语 4K 演示，而普通用户通过 Sine 输入 GitHub 仓库地址下载 `codeload.github.com` 归档包时，仅落盘 **18 个纯运行态文件（约 `558 KB`）**。本地开发修改任何运行态文件后，通过 `python -B scripts/sync_runtime.py` 即刻原子同步至浏览器配置目录 `chrome/sine-mods/tabs-tree`。

开发维护时按职责定位入口：

| 要修改的内容 | 主要位置 | 维护边界 |
| --- | --- | --- |
| 窗口生命周期、建树时机、恢复协调与卸载清理 | `JS/Tabs_Tree.uc.js` | 唯一 `.uc.js` 入口；所有监听器与样式表必须在 `addUnloadListener` 中对称注销 |
| 界面多语言词条与 42 语言内置 AI 提示词 | `JS/tabs_tree/i18n.js` | 覆盖全部 42 种 Zen 官方语言；非英语严禁使用英语提示词兜底，未知语言回退 `zh-CN` |
| 侧栏树引导线、角标、指示条与虚拟分支卡片 | `constants.js`、`renderer.js` | 运行期通过 `windowUtils.loadSheet` 注册 `AUTHOR_SHEET`，不写静态 `chrome.css` |
| 侧缘导航面板、悬停树预览与排列标签页弹窗 | `JS/tabs_tree/navigator.js` | 交互定位与渲染均基于稳定属性与节点引用，不依赖界面译文做条件分支 |
| 右键菜单扩展、快捷键分发与网页右下角气泡 | `JS/tabs_tree/ui.js` | `#tt-toast` 挂载于封闭 Shadow DOM 并按 `gBrowser.selectedBrowser` 实时对齐右下角 |
| 独立设置页路由、主题零闪白与多语言下拉框 | `settings.html`、`theme-init.js`、`settings.js` | `theme-init.js` 必须在 `<head>` 同步执行；设置标签页 Favicon 双重写入固化 |
| 双语 4K 预览图与 45 秒 60fps 演示视频 | `.demo/code/scene.*`、`audio.py`、`render.py` | 中英文共用同一套分镜时序与音效；先跑 `--proof` 通过 70 项断言后再全量编码 |

## 2. 生命周期、子模块加载与热卸载

```text
Sine 注入 JS/Tabs_Tree.uc.js
  → 注册 window.addUnloadListener 热卸载回调
  → 通过 Services.scriptloader 按需加载 JS/tabs_tree/*.js（工厂注入最小依赖，零全局污染）
  → windowUtils.loadSheet 动态挂载 Author Sheet 样式表
  → 从 SessionStore 还原节点身份、折叠态、多代祖先链与侧栏滚动位置
  → 监听 TabOpen / TabClose / SSTabRestoring / SplitView / 拖拽 / 快捷键 / 偏好变更
  → 停用或卸载时对称移除 DOM、属性、样式表；若模组被移除则彻底擦除会话与偏好状态
```

## 3. 树模型、多代恢复与分屏同步

每个标签节点拥有跨会话稳定的唯一身份。关闭树内标签时，`store.js` 与主控制器会将完整的祖先链（`ancestorIds`）与同级锚点写入 `SessionStore` 及墓碑缓存；撤销关闭（`Ctrl+Shift+T`）时即使直接父标签已不存在，也能沿祖先链向上认领最近存活分支。Zen 分屏组通过 `nodeOf` / `leadOf` 映射为单一逻辑树节点，单窗格关闭时自动将父子关系无缝交接给剩余窗格。

## 4. AI 编排、排序规则与 42 语言架构

`ai.js` 兼容 OpenAI Chat Completions 及各大主流模型预设与本地免密代理，请求可随时中止且结果应用前会核验标签存活状态。完成语义建树后，按子树聚合最佳 **最新创建时间** 与 **最高访问次数** 进行优先排序，并严格遵循 `sine.tabs-tree.treeStandaloneOrder`（混合排列 / 标签树在上方 / 独立标签页在上方）。同一顺序偏好亦同步作用于保留树结构的「排列标签页」功能。

## 5. 双语 4K 演示自动化渲染与发布

```powershell
# 1. 同步运行态文件到本机 Zen Browser 配置目录并校验 100% 字节一致性
python -B scripts/sync_runtime.py
python -B scripts/sync_runtime.py --check

# 2. 双语（zh-CN & en-US）关键帧快速预检（校验 70 项几何、单行排版与零跨语种残留断言）
python -B .demo/code/render.py --proof "$env:TEMP/tabs-tree-demo-proof"

# 3. 全量渲染中英文双语 4K 预览图与 45 秒 4K 60fps 演示视频
python -B .demo/code/render.py

# 4. 将 GitHub user-attachments 在线可播放视频直链分别同步至中英文及多语种 README
python -B .demo/code/render.py --urls-only `
  --video-url-zh "https://github.com/user-attachments/assets/<zh-CN-uuid>" `
  --video-url-en "https://github.com/user-attachments/assets/<en-US-uuid>"
```

完整工程开发细则与 Gecko 渲染避坑说明见 [AGENTS.md](./AGENTS.md) 与 [.demo/README.md](./.demo/README.md)。项目采用 [MIT 许可证](./LICENSE) 开源。

# Star 历史趋势

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star 历史趋势图">
    </picture>
  </a>
</div>
