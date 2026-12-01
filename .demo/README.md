# 标签页树演示

- `assets/` 存放头像和鼠标指针。
- `code/` 存放渲染脚本、配置资源读取脚本和演示场景。
- `output/` 存放演示视频和项目预览图。

在 Windows 上准备 Python 3.10 或以上版本、Zen Browser，以及包含 `libx264` 的 FFmpeg。将 FFmpeg 加入 `PATH`，然后在项目根目录运行以下命令。

```powershell
python -m pip install lz4 Pillow
python -B .demo/code/render.py
```

脚本从项目读取标签页树代码，并从项目所属的 Zen 配置目录读取工具栏位置、扩展图标、书签栏目录名、Essentials 图标和部分标签样式。顶栏头像缓存于 `assets/profile-avatar.png`。渲染时从 `assets/Normal.cur` 提取鼠标指针图层及点击热点。

脚本使用独立的临时配置启动无界面的 Zen，按时间轴渲染示例标签和网页占位画面。默认生成 `output/tabs-tree-demo.mp4`（3840 × 2160、60 fps、47 秒），并从 17.5 秒处的导航面板悬停预览画面生成 `output/preview.png`（1920 × 1080）。项目的中英文 README 展示预览图，并通过 GitHub `user-attachments` 视频直链内嵌可点击播放的视频播放器；若后续更新了 MP4，可将其上传到 GitHub 后使用 `--video-url` 更新 README（不传 `--video-url` 时脚本会保留已有的 `user-attachments` 视频直链）。

只更新项目预览图时，运行以下命令。

```powershell
python -B .demo/code/render.py --image-only
```

可用 `--proof` 导出关键帧，以便先检查外观与交互。

```powershell
python -B .demo/code/render.py --proof "$env:TEMP/tabs-tree-demo-proof"
```

如果脚本找不到 Zen，用 `--zen "D:/Program Files/Zen Browser/zen.exe"` 指定可执行文件。也可以用 `--output` 指定视频路径、用 `--mod` 指定另一份项目目录，或用 `--profile` 指定包含所需自定义扩展和样式的配置目录。

配置资源读取逻辑在 `code/profile_assets.py`，演示布局在 `code/scene.html` 和 `code/scene.css`。修改示例标签、字幕或鼠标动作时，编辑 `code/scene.js` 中的 `sample` 和 `steps`。调整时间轴后，同步检查 `code/render.py` 中的动画采样区间 `WINDOWS`、关键状态 `CHECKS`、总时长 `SECONDS` 和预览帧 `PREVIEW_FRAME`。
