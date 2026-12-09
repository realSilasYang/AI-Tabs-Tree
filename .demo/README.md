# 标签树（AI Tabs Tree）双语演示产出流程与规范

本目录基于无头 Zen Browser（Gecko 引擎）与 FFmpeg 自动化产出项目的**中英文双语 4K 预览图与 4K 60fps 演示视频**，确保两套语言产物共享完全一致的 45 秒分镜时序、虚拟镜头轨迹与 48 kHz 立体声拟真操作音效。

## 1. 目录结构与产物映射规范

- `assets/`：存放浏览器顶栏头像（`profile-avatar.png`）与 Windows 原始鼠标指针（`Normal.cur`，渲染时自动解析图层与点击热点）。
- `code/`：存放双语渲染管线（`render.py`）、浏览器配置资源提取脚本（`profile_assets.py`）、操作音效合成器（`audio.py`）以及统一场景与分镜代码（`scene.html`、`scene.css`、`scene.js`）。
- `output/`：存放中英文双语正式产物，严格按语言与项目文档一一对应：

| 语言版本 (`--lang`) | 4K 预览图 (`3840 × 2160`) | 4K 60fps 演示视频 (`45.00s`, `< 10 MB`) | 绑定文档 / 清单 |
| --- | --- | --- | --- |
| `zh-CN`（简体中文，默认） | `output/preview.png` | `output/tabs-tree-demo.mp4` | `README.md`、`docs/README.zh-{HK,TW}.md`、`theme.json` |
| `en-US`（英文及国际语言） | `output/preview.en.png` | `output/tabs-tree-demo.en.mp4` | `docs/README.{en,ja,vi,ko,es,fr,pt,ru,de,it}.md` |

## 2. 环境准备与标准产出流程

在 Windows 上准备 Python 3.10+、Zen Browser 以及包含 `libx264` 的 FFmpeg（已加入 `PATH`）：

```powershell
python -m pip install lz4 Pillow numpy
```

### 第一步：双语关键帧快速预检（`--proof`）

在全量渲染前，先导出中英文关键帧并执行全部自动化几何与文案校验（单行不换行、树引导线对齐、分支指示条可见性、气泡右下角锚定、片头片尾横向居中比例及英文版零中文残留检测）：

```powershell
# 同时校验并导出 zh-CN 与 en-US 关键帧（分别输出至子目录 zh-CN/ 与 en-US/）
python -B .demo/code/render.py --proof "$env:TEMP/tabs-tree-demo-proof"

# 仅快速校验单一语言版本
python -B .demo/code/render.py --lang en-US --proof "$env:TEMP/tabs-tree-demo-proof-en"
```

### 第二步：渲染中英文双语 4K 预览图与 45 秒视频

默认不传 `--lang`（等价于 `--lang all`）时，脚本会依次启动隔离的临时配置渲染 **简体中文（`zh-CN`）** 与 **英文（`en-US`）** 两套完整产物：

```powershell
# 标准全量构建：一次性更新中英文两套 4K 预览图与 4K 60fps 演示视频
python -B .demo/code/render.py

# 仅构建单个语言版本（例如只重新渲染英文版或中文版）
python -B .demo/code/render.py --lang en-US
python -B .demo/code/render.py --lang zh-CN

# 仅更新中英文 4K 预览图（从 12.1 秒处的多层级悬停预览帧提取，不编码视频）
python -B .demo/code/render.py --image-only
```

### 第三步：README 视频链接与 GitHub 内嵌播放器同步

`README.md`（默认简体中文）及 `docs/README.*.md`（共 12 份多语言文档，含 `docs/README.en.md`）均通过 `<!-- tabs-tree-demo-video:start --> ... <!-- tabs-tree-demo-video:end -->` 标记块维护对应语言的视频入口，**严禁将中文视频混用于非中文语言 README**：

1. **本地相对路径链接**（未上传 GitHub 附件或需重置旧附件链接时）：
   ```powershell
   python -B .demo/code/render.py --urls-only --local-readme-links
   ```
   将 `README.md` 与 `docs/README.zh-{HK,TW}.md` 指向中文 `tabs-tree-demo.mp4`，将 `docs/README.en.md` 及其他 9 份国际语言 README 指向英文 `tabs-tree-demo.en.mp4`。
2. **GitHub `user-attachments` 网页内直看播放器内嵌**（发版推送前必做）：
   编码器默认启用轻度时空降噪与 `< 10 MB` 码率控制（4K 60fps 约 `7.86 MB`，满足 GitHub 免费账户 `< 10 MB` MP4 附件上限）。分别在 GitHub Issue / PR 编辑器上传 `output/tabs-tree-demo.mp4` 与 `output/tabs-tree-demo.en.mp4` 获取两条独立的 `https://github.com/user-attachments/assets/...` 直链（**切勿提交 Issue**），随后运行：
   ```powershell
   python -B .demo/code/render.py --urls-only `
     --video-url-zh "https://github.com/user-attachments/assets/<zh-CN-uuid>" `
     --video-url-en "https://github.com/user-attachments/assets/<en-US-uuid>"
   ```
   该命令会将两条裸 URL 以上下空行包裹写入全部 13 份 README，GitHub 网页端会自动将其渲染为原生 `<video controls>` 内嵌播放器（而非下载跳转链接）。后续重新渲染本地 MP4 时，若不传 `--video-url-*` 或 `--local-readme-links`，脚本会自动保留全部 README 中已生效的 `user-attachments` 直链。

## 3. 演示设计与维护规范

1. **双语完全同构原则**：
   - 中英文版本必须共用同一套 `CAMERA_WAYPOINTS` 镜头运动、45.00 秒时间轴、`steps` 交互动作与 `audio.py` 拟真操作音效（无背景音乐）。
   - 所有交互定位必须使用语义化选择器（ID、`data-*` 属性），不得依赖特定语言的界面文本。
   - 界面多语言文案直接调用项目真实的 `JS/tabs_tree/i18n.js` 与 `settings.html` 本地化能力；示例标签与屏幕说明集中在 `code/scene.js` 的 `DEMO_TEXT` 中维护。
2. **画面与文案规范**：
   - **片头与片尾**：首尾呼应，采用左图标（`72 × 72` 圆角方形官方图标）、右上名称（中文 `标签树` / 英文 `AI Tabs Tree`）、右下左对齐标语的横向居中构图。
   - **时序与单行排版**：每段演示说明必须早于对应演示操作出现；标题与详细小字均启用单行不换行（`white-space: nowrap`），不得提及固定层级上限（如“四级”）以免误导可自定义级数，且右边界不得超出安全区（`<= 1264px`，由 `superSingleLine` 自动校验）。
   - **真实组件还原**：树引导线须保持列中心严格对齐且无缩放接缝，根分支指示条全程可见，右下角气泡通知（`#tt-toast`）须在帧同步 `1.0x` 布局下锚定于网页内容区真实右下角（`right: 0; bottom: 0`）。
3. **联动修改检查项**：
   - 修改示例标签、镜头轨迹（`CAMERA_WAYPOINTS`）、双语文案（`DEMO_TEXT`）或鼠标动作时，编辑 `code/scene.js`，并同步核对 `code/audio.py` 中的 `AUDIO_CUES`。
   - 调整时间轴或文案标题后，同步更新 `code/render.py` 中的动画采样区间 `WINDOWS`、双语断言表 `CHECKS_BY_LOCALE`、总时长 `SECONDS` 与预览帧 `PREVIEW_FRAME`（默认 `12.1s`），并先执行 `--proof` 双语预检通过后再做全量渲染。
   - 若脚本未自动定位到 Zen 或本地配置目录，可通过 `--zen "D:/Program Files/Zen Browser/zen.exe"` 指定可执行文件，通过 `--profile`（或环境变量 `TABS_TREE_ZEN_PROFILE`）指定配置目录；默认情况下脚本会自动读取 `%APPDATA%/zen/profiles.ini` 定位当前 Zen 配置目录（如 `C:\Users\yxl\AppData\Roaming\zen\Profiles\MyProfile`），并直接从独立工程目录 `D:\MyPC\Coding\Projects\Browser\Sine Mods\tabs-tree` 读取最新模组源码进行无头渲染。
