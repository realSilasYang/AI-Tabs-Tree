# AGENTS.md — AI Tabs Tree（标签树）工程开发规范与经验沉淀

本文档是 **AI Tabs Tree（标签树）** 项目的唯一权威工程指南，供所有在此仓库工作的 AI 智能体与开发者遵循。

---

## 0. 最高优先级铁律：双目录拓扑与实时同步（NON-NEGOTIABLE）

本项目采用**“独立工程仓库 + 浏览器运行态精简目录”**分离架构：

- **完整工程仓库（开发主目录）**：
  `D:\MyPC\Coding\Projects\Browser\Sine Mods\tabs-tree`
  存放全部源码、Git 历史、双语 4K 演示渲染管线（`.demo/`）、同步与钩子脚本（`scripts/`）、13 语言说明文档与静态资源（默认简体中文 `README.md` + `docs/README.*.md` 12 语言本地化文档、`docs/images/logo.svg`、`docs/donate/`）以及本 `AGENTS.md`。
- **浏览器运行态安装目录（Sine 实际加载目录）**：
  `C:\Users\yxl\AppData\Roaming\zen\Profiles\MyProfile\chrome\sine-mods\tabs-tree`
  **仅保留普通用户通过 Sine 输入 GitHub 仓库地址安装时实际落盘并运行所需的精简文件**，绝不放置 `.git/`、`.demo/`、`docs/`、`scripts/`、`AGENTS.md` 或 `README*.md`。

### 强制实时同步规程
1. **每次修改必同步**：只要在 `D:\MyPC\Coding\Projects\Browser\Sine Mods\tabs-tree` 中新增、编辑、重命名或删除了任何运行态文件（`theme.json`、`preferences.json`、`settings.html`、`JS/**`、`styles/**`、`icons/**`），**必须在同一回合立即执行**：
   ```powershell
   python -B scripts/sync_runtime.py
   python -B scripts/sync_runtime.py --check
   ```
   确保 `C:\Users\yxl\AppData\Roaming\zen\Profiles\MyProfile\chrome\sine-mods\tabs-tree` 始终与开发目录保持 **100% 字节级一致**（退出码必须为 `0`）。
2. **人工编辑器实时监听（可选）**：若在外部编辑器持续手动改码，可在终端常驻运行 `python -B scripts/sync_runtime.py --watch`（250ms 轮询自动同步）；仓库已通过 `python -B scripts/install_git_hooks.py` 安装 `pre-commit`、`post-checkout`、`post-merge`、`post-rewrite` 钩子兜底同步。
3. **与 Sine GitHub 安装包严格同构**：
   - Sine 通过 `https://codeload.github.com/realSilasYang/AI-Tabs-Tree/zip/main`（底层为 GitHub `git archive`）下载安装模组。
   - 根目录 `.gitattributes` 已将 `/.demo`、`/.gitignore`、`/.gitattributes`、`/AGENTS.md`、`/LICENSE`、`/README.md`、`/docs`、`/scripts` 标记为 `export-ignore`，使线上用户通过 Sine 下载的内容与本地 `scripts/sync_runtime.py` 的运行态白名单完全一致（体积 `< 1 MB`，避免用户下载文档图片与 4K 演示视频）。
   - 新增任何非运行态开发目录/文件时，**必须同步在 `.gitattributes` 添加 `export-ignore`**；新增任何运行态资源目录时，**必须同步更新 `scripts/sync_runtime.py` 中的 `RUNTIME_FILES` / `RUNTIME_DIRS` 及 `.demo/code/render.py` 中的 `stage_standalone_settings()`**。
4. **环境安全红线**：
   - `scripts/sync_runtime.py` 会按需同步 `sine-mods/mods.json` 中 `tabs-tree` 的元数据并保持 `"no-updates": true`（防止 Sine 自动更新用远端旧提交覆盖本地开发文件），但**严禁修改 `mods.json` 中其他模组的条目**。
   - **严禁直接篡改**用户真实配置 `C:\Users\yxl\AppData\Roaming\zen\Profiles\MyProfile\prefs.js` 或同级其他模组（如 `01-yang-mods`、`ai-config-hub`）。

---

## 1. 运行态文件清单与模块架构

### 运行态白名单（共 18 个核心文件）
- `theme.json`：Sine 模组清单（`id: "tabs-tree"`，通过 `scripts` 声明 JS 入口，`supportsUnload: true`；**严禁使用已废弃的 `"js": true` 字段**，否则会被 Sine Store 审核拒绝）。**不声明静态 `style.chrome`**，所有运行期样式由 JS 通过 `windowUtils.loadSheet(..., AUTHOR_SHEET)` 动态注册，以支持无重启热卸载与彻底清理。
- `preferences.json`：Sine 设置页「齿轮」配置按钮入口占位文件，引导进入独立设置页。
- `settings.html` / `styles/settings.css` / `icons/favicon.svg`：独立多路由设置页（`chrome://sine/content/tabs-tree/settings.html`）。
- `JS/Tabs_Tree.uc.js`：**唯一暴露给 Sine 的 `.uc.js` 入口控制器**（注入目标：`browser.xhtml`、`about:preferences*`、`chrome://browser/content/preferences/*`）。负责生命周期与热卸载、Sine 卸载彻底清理、跨窗口会话同步、撤销关闭多代恢复协调、垂直标签栏滚动位置恢复及 AI 智能整理编排。
- `JS/tabs_tree/`：**内部按需加载子模块**（**严禁使用 `.uc.js` 后缀**，否则会被 Sine 当作顶层独立脚本重复注入！）：
  - `i18n.js`：Zen Browser 官方全部 **42 种语言**界面文案与 42 语言母语级内置 AI 提示词。
  - `constants.js`：DOM 属性常量、偏好读取、Author Sheet CSS 生成、SVG Data URI 着色与虚拟分支页面构建（`makeVirtualGroupURI`）。
  - `tree.js`：纯树结构关系查询、最大深度计算、祖先/后代遍历与折叠属性操作。
  - `renderer.js`：侧栏缩进、2px 圆角树引导线（`.tt-line`）、折叠胶囊计数角标、分支指示条与翻转动画测量。
  - `store.js`：`SessionStore` 树节点 ID、祖先链、折叠态、自定义标题/图标持久化与跨窗口同步。
  - `dnd.js`：侧栏拖拽归入下级（行中部 `25%–75%`）、缝隙水平位移选层级（每 `14px` 一级）、折叠目标悬停临时预览展开与非法落点拦截。
  - `history.js`：标签页访问历史栈（`Alt + ↑` / `Alt + ↓` 工具栏与导航面板历史回退/前进）及访问次数时间窗统计。
  - `navigator.js`：侧栏外缘悬停呼出（或 `Alt + A`）的标签树导航面板、单行不换行下级悬停预览卡片（含顶部当前分支虚线分隔）、面板锁定、多维度查看与「排列标签页」确认模态框。
  - `ui.js`：标签页右键「标签树」上下文菜单（原生移动/分享/同步菜单补丁、虚拟分支专属编辑项、多选批量操作）、全局快捷键以及锚定于激活网页右下角的 Shadow DOM 气泡通知（`#tt-toast`）。
  - `ai.js`：多服务商兼容的 AI 语义分组请求、页面上下文提取、陌生标签补充检索与超过 30% 内容变动自动重命名。
  - `theme-init.js` & `settings.js`：独立设置页首屏零闪白同步主题初始化与多路由交互逻辑。

### 子模块加载约定
所有 `JS/tabs_tree/*.js`（除在 `settings.html` 中通过 `<script>` 加载的 `theme-init.js` 与 `settings.js` 外）统一通过 `globalThis.__tabsTreeModFactory = (deps) => { ... }` 暴露工厂函数，由 `Tabs_Tree.uc.js` 调用 `Services.scriptloader.loadSubScriptWithOptions(..., { target: window, ignoreCache: true })` 加载后立即 `delete globalThis.__tabsTreeModFactory`，确保零全局变量污染。

---

## 2. 核心业务经验与历史踩坑总结（必读）

### 2.1 标签关闭后恢复（`Ctrl + Shift + T`）丢失树关系的根因与解法
- **踩坑根因**：标签页关闭瞬间，若直接清理其在内存或会话中的父子引用，或仅记录直接父标签当时的活体 DOM 引用，一旦父标签也曾关闭重开、或者 `SSTabRestoring` 触发时 `SessionStore` 尚未完全回填自定义键值，恢复出的标签就会退化为顶层独立标签。
- **架构解法**：
  1. 在关闭前持久化完整的**多代祖先节点 ID 链（`ancestorIds`）**及同级相邻锚点信息到 `SessionStore` 标签值与窗口级墓碑缓存中。
  2. 恢复阶段采用**延迟认领与多代向上回溯机制**：优先认领仍存活的原父分支；若直接父节点已不存在，沿 `ancestorIds` 向上寻找最近存活祖先挂入，并根据同级锚点恢复在原分支内的相对顺序。
  3. 右键分支菜单触发外部扩展（如「标签页仓库」异步收纳）前，必须先通过 `publishDepositContextBranch` 将分支上下文快照写入 `SessionStore`。

### 2.2 独立设置页偶发丢失 Favicon 与深色模式刷新闪白（FOUC）
- **深色模式零闪白**：
  - `settings.html` 的 `<head>` 必须在加载外部 CSS 和 `defer` 脚本**之前**，先放置内联 `<style>`（按 `prefers-color-scheme: dark` 预设 `#2a2a2a` 深色底）并**同步执行** `<script src="JS/tabs_tree/theme-init.js"></script>`。
  - `theme-init.js` 直接通过特权 `Services.prefs.getStringPref("sine.tabs-tree.themeType", "auto")` 在首帧绘制前同步为 `document.documentElement` 打上 `.dark` 或 `.light` 类名，彻底杜绝路由切换与 F5 刷新闪白。
- **设置页标签 Favicon 永不丢失**：
  - Gecko 对 `chrome://sine/content/...` 内部协议页在会话恢复、Hash 路由跳转（`#/general` → `#/ai`）期间偶发跳过 `<link rel="icon">` 提取。
  - 必须采取**双重固化**：`settings.html` 内联 Data URI `<link rel="icon">` 的同时，`Tabs_Tree.uc.js` 打开设置标签页与 `settings.js` 启动时（`ensureHostTabFavicon`）均主动向宿主 `<tab>` 写入 `image` 属性并调用 `gBrowser.setIcon(hostTab, SETTINGS_FAVICON_DATA_URI)`。

### 2.3 虚拟分支、Zen 分屏与常驻/固定标签边界
- **常驻（Essentials）与固定（Pinned）标签**：自身绝不可缩进为树内子节点；但同一工作区内从同一常驻或固定标签连续打开第 2 个普通标签时，按偏好自动建立不休眠的虚拟分支（`tt-virtual-group="true"`）。
- **虚拟分支页面**：采用 `data:text/html` 渲染与侧栏一致的树状卡片总览，不应出现在右键「卸载标签页」目标中，但允许重命名与更换图标；组内最后一个子标签关闭或移出时按设置自动销毁空虚拟分支。
- **Zen 分屏视图（Split View）**：分屏组在树模型中视为单一逻辑节点（通过 `leadOf` / `nodeOf` 统一映射）；分屏中任一窗格关闭时必须把父子关系平滑移交给剩余窗格，严禁误断下级分支。

### 2.4 排序与 AI 智能整理语义规范
- 术语统一使用**「排列标签页」**（英文 `Sort tabs`），不使用“排列标签”。
- 设置项 `sine.tabs-tree.treeStandaloneOrder` 提供三种布局：**混合排列（默认，`mixed`）**、**标签树在上方（`trees-first`）**、**独立标签页在上方（`standalone-first`）**——该设置**同时作用于「AI 智能整理」和「保留标签树结构的排列标签页」**。
- **AI 智能整理完成分组后的排序优先级**：最核心的首要排序依据是**最新创建时间**与**最多访问次数**（按子树聚合最佳指标排在前面）。

### 2.5 42 语言全覆盖与母语级本地化标准
- 本项目完整覆盖 Zen Browser 官方支持的全部 **42 种语言**（未知语言兜底为 `zh-CN`）。
- **三大全覆盖要求**：
  1. `JS/tabs_tree/i18n.js` 界面词条覆盖全部 42 种语言；
  2. `JS/tabs_tree/settings.js` 顶栏语言切换下拉菜单（`LANGUAGE_OPTIONS`）必须列出全部 **42 种语言 + 自动（跟随浏览器）**，不得遗漏；
  3. **内置 AI 提示词必须为全部 42 种语言提供地道母语级表述**：严禁对非英语语言使用英语提示词兜底，严禁机翻腔或生造词；对于本身已有高质量本地化提示词的语言保持稳定，不作无谓重写。

### 2.6 热卸载与 Sine 卸载彻底清理
- `supportsUnload: true` 要求 `window.addUnloadListener` 回调能干净注销所有事件监听、DOM 节点（导航面板、`#tt-toast`、右键菜单项、工具栏历史按钮）、标签上的 `tt-*` 属性与 Author Sheet 样式表。
- 当检测到模组被 Sine 彻底移除（而非仅热重载或窗口关闭）时，需同步清理 `SessionStore` 自定义键值、关闭残留虚拟分支标签并重置 `sine.tabs-tree.*` 偏好，不留任何脏状态。

---

## 3. 双语 4K 演示产出规范与 Gecko 渲染避坑（`.demo/`）

详细命令参见 `.demo/README.md`。核心规范与渲染器经验如下：

1. **双语同构一键产出**：
   - `python -B .demo/code/render.py` 自动读取 `%APPDATA%\zen\profiles.ini` 定位本地 Zen 配置提取真实顶栏/扩展图标资源，并读取本仓库源码在无头 Zen 中依次渲染：
     - 中文版（`zh-CN`，默认）：`.demo/output/preview.png`（4K `3840 × 2160`）+ `.demo/output/tabs-tree-demo.mp4`（`3840 × 2160`、`60 fps`、`45.00s`、`48 kHz` 立体声操作音效，`< 10 MB` 以适配 GitHub `user-attachments` 网页内嵌直播）→ 绑定默认 `README.md`、`docs/README.zh-{HK,TW}.md` 及 `theme.json`。
     - 英文版（`en-US`，国际版）：`.demo/output/preview.en.png` + `.demo/output/tabs-tree-demo.en.mp4`（`< 10 MB`）→ 绑定 `docs/README.en.md` 及其他 9 份国际语言 `docs/README.*.md`。
   - 修改分镜或样式后，**必须先运行 `--proof` 双语关键帧预检**（校验全部 70 项几何、状态与英文版 `localePure` 零中文残留断言，并用图像读取工具肉眼抽检 PNG），通过后再跑全量编码。
2. **镜头美学与文案规范**：
   - 采用 Apple 系统发布短片式暗黑摄影棚舞台、五次平滑曲线虚拟运镜与首尾呼应横向居中片头片尾（**左侧 `72 × 72` 官方圆角图标，右侧上方名称「标签树 / AI Tabs Tree」、下方左对齐标语**，右侧两行总高与图标等高）。
   - **纯操作音效、无背景音乐**（由 `.demo/code/audio.py` 程序化合成多层次立体声 UI 拟音）。
   - **说明必先于操作**：每段演示说明必须在对应鼠标点击/悬停动作之前出现，操作后紧凑衔接，全片控制在 **45 秒**。
   - **单行完整显示 & 零误导表述**：解除 `#apple-super` 宽度限制，标题与详细小字均启用 `white-space: nowrap` 一行显示完成（无需删减文案，由 `superSingleLine` 校验右边界 `<= 1264px`）；**严禁写“四级网页结构”等固定级数文案**（最大级数可由用户自定义）。
3. **Gecko 虚拟镜头缩放下的四大渲染坑（已攻克，严禁回退）**：
   - **测量前必须刷新 `1.0x` 布局**：`renderer.js` 与 `navigator.js` 内部调用 `windowUtils.getBoundsWithoutFlushing()`。`seek(frame)` 开头将 `cameraRig.style.transform = "none"` 后，**必须立刻调用 `document.documentElement.getBoundingClientRect()` 强制同步刷新布局**，否则会读到上一帧缩放后的残留坐标导致引导线偏离图标中心！
   - **`setTimeout` 与 `requestAnimationFrame` 双虚拟化**：`ui.js` 的 `#tt-toast` 通过 `requestAnimationFrame` 循环读取 `gBrowser.selectedBrowser.getBoundingClientRect()` 对齐右下角。必须虚拟化 `requestAnimationFrame` 使其仅在 `seek(frame)` 的 `1.0x` 未缩放阶段同步执行，配合 `#tt-toast { right: 0 !important; bottom: 0 !important; }`，防止 `canvas.toBlob` 异步间隙读到镜头缩放坐标导致气泡偏离真实右下角。
   - **分数倍缩放消除 1px 引导线断缝与丢失分支指示条**：在 `scene.css` 中令相邻 `.tt-line` 纵向重叠 `0.75px`、导航面板末行竖线深入圆角弯头遮罩 `2.5px`；并对 `.tabbrowser-tab[tt-twisty]::after` 使用确定性像素定位（替代在 `contain: paint` + `scale()` 容器内偶发失效的 CSS Anchor Positioning），确保所有根分支指示条 100% 稳定渲染。
   - **Shadow DOM 虚拟分支卡片标签替换**：在 `chrome://` 演示宿主内将 `makeVirtualGroupURI` 解码注入 Shadow DOM 时，需将 `<button>` 替换为 `<div>` 并包裹 `.vb-body` Flex 容器，避免 XUL 默认按钮样式压缩树卡片行。

---

## 4. Windows 开发环境与编码细节约束

1. **Shell 环境**：本机默认终端为 **Windows PowerShell 5.1**（非 pwsh 7+、非 bash）。命令串联必须使用 `;` 并检查 `$LASTEXITCODE`（严禁 `&&` / `||`），使用 PowerShell 原生命令替代 POSIX 工具。
2. **行尾换行符（LF）与二进制文件保护**：
   - 仓库内所有文本文件（`.js`、`.py`、`.html`、`.css`、`.json`、`.md`、`.svg`、`.gitattributes`、`.gitignore`）统一使用 **UTF-8（无 BOM）+ LF（`\n`）**。
   - 编写任何批量文本/换行符处理脚本时，**必须显式按文本扩展名白名单过滤**，严禁触碰 `.png`、`.cur`、`.mp4` 等二进制资产！
3. **媒体文件句柄占用容错**：本地播放器打开 `.mp4` 时 Windows 会锁定文件句柄（`PermissionError: [WinError 5]`）；渲染脚本已内置原子替换 → 覆盖拷贝 → `.pending.mp4` 兜底三级保护，切勿在编码完成后因句柄锁丢失渲染成果。
