"""Render the Tabs Tree preview image and video using Zen's Gecko engine."""
import argparse
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import quote
from PIL import Image
from profile_assets import stage_profile_assets

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent
PROJECT = DEMO.parent
ASSETS = DEMO / "assets"
OUTPUT = DEMO / "output"
WIDTH, HEIGHT = 1280, 720
SCALE, FPS, SECONDS = 3, 60, 47
PREVIEW_FRAME = round(17.5 * FPS)
WINDOWS = [
    (2.5, 3.0 + .72), (6.6, 9), (10.7, 11.9), (14.35, 15.15), (16.05, 16.85),
    (18.65, 19.55), (21.35, 22.22), (22.65, 23.77), (24.1, 25.02),
    (25.45, 26.4), (28.4, 29.58), (30.5, 31.5), (32.6, 35.15),
    (37.25, 39.05), (41.3, 41.7),
    (42.05, 43.05), (43.3, 44.85),
]
STILLS = [0, 2.2, 6.3, 10.4, 14.1, 19.0, 21.1, 28.2, 32.4, 37.0, 41.8]
CHECKS = {
    0: {"page": "vitals", "panel": False, "collapsedCounts": ["3", "2"]},
    3.35: {"page": "inp", "openingNestedTab": True, "collapsedCounts": ["3", "2"]},
    4: {"page": "inp"},
    9: {"panel": False, "hiddenChildren": ["vitals", "inp", "timing", "grid", "anchor", "type"]},
    12: {"panel": True, "rowCount": 5},
    17: {"panel": True, "preview": True},
    20: {"panel": False, "preview": False},
    24: {"panel": True, "locked": True},
    25: {"panel": True, "locked": True, "hiddenChildren": ["vitals", "inp", "timing", "grid", "anchor", "type", "inspect"]},
    27: {"panel": True, "hiddenChildren": []},
    30: {"page": "tools", "panel": True},
    35: {"page": "virtual", "panel": False},
    39.5: {"page": "reading", "toastVisible": True, "toastText": "不能将标签页嵌套到自身或其子标签页下"},
    46: {"settings": True, "panel": False, "tintedCountChecked": True, "markerScopeVisible": True, "settingsCloseVisible": True, "toastVisible": False},
}


class Marionette:
    def __init__(self, port, process):
        deadline = time.monotonic() + 20
        while True:
            try:
                self.socket = socket.create_connection(("127.0.0.1", port), timeout=1)
                break
            except OSError:
                if process.poll() is not None or time.monotonic() > deadline:
                    raise
                time.sleep(.15)
        self.socket.settimeout(45)
        self.stream = self.socket.makefile("rb")
        self.sequence = 0
        self.read()
        self.request("WebDriver:NewSession")
        self.request("Marionette:SetContext", {"value": "chrome"})

    def read(self):
        size = bytearray()
        while (byte := self.stream.read(1)) != b":":
            if not byte:
                raise EOFError("Zen closed the Marionette connection.")
            size.extend(byte)
        return json.loads(self.stream.read(int(size)))

    def request(self, command, params=None):
        self.sequence += 1
        payload = json.dumps([0, self.sequence, command, params or {}]).encode()
        self.socket.sendall(str(len(payload)).encode() + b":" + payload)
        _, reply, error, result = self.read()
        if reply != self.sequence or error:
            raise RuntimeError(error)
        return result

    def run(self, script, *args, asynchronous=False):
        name = "ExecuteAsyncScript" if asynchronous else "ExecuteScript"
        return self.request(f"WebDriver:{name}", {"script": script, "args": args, "newSandbox": False})["value"]


def find_zen():
    candidates = [
        shutil.which("zen"),
        r"D:\Program Files\Zen Browser\zen.exe",
        r"C:\Program Files\Zen Browser\zen.exe",
        str(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "Zen Browser" / "zen.exe"),
    ]
    return next((Path(executable) for executable in candidates if executable and Path(executable).is_file()), None)


def stage_cursor(stage):
    data = (ASSETS / "Normal.cur").read_bytes()
    _, kind, count = struct.unpack_from("<3H", data)
    entries = list(struct.iter_unpack("<4B2H2I", data[6:6 + 16 * count]))
    width, height, _, _, x, y, length, offset = max(entries, key=lambda entry: entry[0] or 256)
    width, height = width or 256, height or 256
    header, _, _, _, depth, compression = struct.unpack_from("<IiiHHI", data, offset)
    if kind != 2 or depth != 32 or compression != 0 or length < header + width * height * 4:
        raise ValueError("Normal.cur must contain an uncompressed 32-bit cursor bitmap")
    start = offset + header
    bitmap = data[start:start + width * height * 4]
    Image.frombytes("RGBA", (width, height), bitmap, "raw", "BGRA", 0, -1).save(stage / "pointer.png")
    return {"width": width / SCALE, "height": height / SCALE, "hotspot": [x / SCALE, y / SCALE]}


def render(zen, mod, source_profile, output, frames, samples):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    profile = output / "profile"
    profile.mkdir()
    (profile / "user.js").write_text(
        f'user_pref("marionette.port", {port});\n'
        'user_pref("browser.aboutwelcome.enabled", false);\n'
        'user_pref("browser.startup.page", 0);\n'
        'user_pref("ui.prefersReducedMotion", 0);\n'
        'user_pref("ui.systemUsesDarkTheme", 1);\n'
        'user_pref("layout.css.devPixelsPerPx", "1.0");\n',
        encoding="utf-8",
    )
    stage = output / "scene"
    stage.mkdir()
    for filename in ("scene.html", "scene.css"):
        shutil.copy2(HERE / filename, stage / filename)
    shutil.copy2(ASSETS / "profile-avatar.png", stage)
    chrome_assets = stage_profile_assets(source_profile, stage)
    prefs = json.loads((mod / "preferences.json").read_text(encoding="utf-8"))
    values = {"demoPrefs": prefs, "profileChrome": chrome_assets, "demoCursor": stage_cursor(stage), "demoScale": SCALE}
    scene = (HERE / "scene.js").read_text(encoding="utf-8")
    data = "\n".join(f"const {name} = {json.dumps(value, ensure_ascii=False)};" for name, value in values.items())
    (stage / "scene.js").write_text(scene.replace('"use strict";', '"use strict";\n' + data, 1), encoding="utf-8")
    shutil.copytree(mod / "JS" / "tabs_tree", output / "modules")
    manifest = output / "chrome.manifest"
    manifest.write_text("content ttdemo scene/\ncontent ttmod modules/\n", encoding="utf-8")
    process = subprocess.Popen(
        [str(zen), "-no-remote", "-profile", str(profile), "-headless", "-marionette", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={
            **os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1",
            "MOZ_HEADLESS_WIDTH": str(WIDTH), "MOZ_HEADLESS_HEIGHT": str(HEIGHT),
        },
    )
    client = None
    try:
        client = Marionette(port, process)
        client.run("""
            const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
            file.initWithPath(arguments[0]);
            Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(file);
            const frame = document.createElementNS("http://www.w3.org/1999/xhtml","iframe");
            frame.setAttribute("style","position:fixed;inset:0;z-index:2147483647;width:1280px;height:720px;border:0");
            frame.src = "chrome://ttdemo/content/scene.html";
            document.documentElement.append(frame);
            window.demoFrame = frame;
        """,str(manifest))
        deadline = time.monotonic() + 10
        while not client.run('return demoFrame.contentDocument?.readyState === "complete" && demoFrame.contentDocument.location.href.startsWith("chrome://ttdemo/");'):
            if time.monotonic() > deadline:
                raise RuntimeError("The synthetic scene did not initialize.")
            time.sleep(.1)
        client.run("""
            Services.scriptloader.loadSubScriptWithOptions("chrome://ttdemo/content/scene.js", {
                target: demoFrame.contentWindow,
                ignoreCache: true,
            });
            if (!demoFrame.contentWindow.ttDemo) throw new Error("No scene renderer");
        """)
        total = len(frames)
        for index, frame in enumerate(frames):
            state = client.run("""
                const [frameNo, outputPath, scale, done] = arguments;
                const scene = demoFrame.contentWindow;
                (async () => {
                    scene.ttDemo.seek(frameNo);
                    if (outputPath) {
                        const canvas = document.createElementNS("http://www.w3.org/1999/xhtml","canvas");
                        canvas.width = 1280 * scale;
                        canvas.height = 720 * scale;
                        const ctx = canvas.getContext("2d",{alpha:false});
                        ctx.scale(scale,scale);
                        ctx.drawWindow(scene,0,0,1280,720,"#211f24");
                        const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
                        if (!blob) throw new Error("No rendered image");
                        await IOUtils.write(outputPath,new Uint8Array(await blob.arrayBuffer()));
                    }
                    done(scene.ttDemo.inspect());
                })().catch(e=>done({error:String(e),stack:e.stack}));
            """,frame,str(output / f"{frame:04}.png") if samples is None or frame in samples else "",SCALE,asynchronous=True)
            if "error" in state:
                raise RuntimeError(state)
            expected = CHECKS.get(frame / FPS)
            if expected is not None:
                if any(state[key] != value for key, value in expected.items()):
                    raise RuntimeError(f"{frame / FPS:g}s: expected {expected}, got {state}")
            if index % 100 == 0 or index + 1 == total:
                print(f"Rendered {index + 1}/{total} timeline samples", flush=True)
    finally:
        if client:
            try:
                client.request("Marionette:Quit", {"flags": ["eForceQuit"]})
            except (OSError, RuntimeError, EOFError):
                pass
        if process.poll() is None:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.terminate()
                process.wait(timeout=5)


def encode(frames, folder, output):
    end = SECONDS * FPS
    plan = ["ffconcat version 1.0"]
    for frame, following in zip(frames, frames[1:] + [end]):
        plan += [f"file '{frame:04}.png'", "option framerate 60", f"duration {(following-frame)/FPS:.9f}"]
    plan += [f"file '{frames[-1]:04}.png'", "option framerate 60"]
    playlist = folder / "frames.ffconcat"
    playlist.write_text("\n".join(plan) + "\n", encoding="utf-8")
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-xerror", "-y",
        "-filter_threads", "2",
        "-safe", "0", "-f", "concat", "-threads", "2", "-i", str(playlist),
        "-vf", f"fps={FPS},scale=out_color_matrix=bt709,format=yuv420p", "-frames:v", str(end),
        "-c:v", "libx264", "-threads", "4", "-preset", "veryfast", "-crf", "16",
        "-color_range", "tv", "-colorspace", "bt709", "-color_trc", "bt709",
        "-color_primaries", "bt709", "-movflags", "+faststart", str(output),
    ], check=True)


def update_readme_video(project, video, video_url=None):
    if not video_url and not video.is_relative_to(project):
        return

    link = "./" + quote(video.relative_to(project).as_posix()) if video.is_relative_to(project) else ""
    start = "<!-- tabs-tree-demo-video:start -->"
    end = "<!-- tabs-tree-demo-video:end -->"
    for filename, label in (("README.md", "Watch the demo video"), ("README.zh-CN.md", "观看演示视频")):
        readme = project / filename
        original = readme.read_bytes().decode("utf-8")
        before, opening, remainder = original.partition(start)
        block, closing, after = remainder.partition(end)
        if not opening or not closing:
            raise ValueError(f"Missing demo video markers in {readme}")

        if not video_url and "https://github.com/user-attachments/assets/" in block:
            continue

        newline = "\r\n" if block.startswith("\r\n") else "\n"
        body = video_url.strip() if video_url else f"[{label}]({link})"
        inner = f"{newline * 2}{body}{newline * 2}" if video_url else f"{newline}{body}{newline}"
        updated = f"{before}{start}{inner}{end}{after}"
        if updated != original:
            with tempfile.TemporaryDirectory(prefix="tt-readme-", dir=project) as temp:
                staged = Path(temp) / filename
                staged.write_bytes(updated.encode("utf-8"))
                staged.replace(readme)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mod", type=Path, default=PROJECT, help="Use another Tabs Tree project directory")
    parser.add_argument("--profile", type=Path, default=PROJECT.parents[2], help="Read the browser chrome from this Zen profile")
    parser.add_argument("--zen", type=Path, default=find_zen(), help="Path to zen.exe")
    parser.add_argument("--output", type=Path, default=OUTPUT / "tabs-tree-demo.mp4", help="Output MP4 path")
    parser.add_argument("--video-url", help="Override the GitHub user-attachments URL written into both READMEs")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--image-only", action="store_true", help="Generate the README preview without encoding video")
    mode.add_argument("--proof", type=Path, help="Export selected PNG frames to this directory")
    args = parser.parse_args()
    if not args.zen or not args.zen.is_file():
        parser.error("Specify the path to zen.exe with --zen.")
    make_video = not (args.image_only or args.proof)
    if make_video and not shutil.which("ffmpeg"):
        parser.error("FFmpeg is required. Add it to PATH before rendering a video.")
    frames = {round(timecode * FPS) for timecode in [*STILLS, *CHECKS, 46.95]}
    for first, last in WINDOWS:
        frames.update(range(round(first * FPS), round(last * FPS) + 1))
    frames.add(PREVIEW_FRAME)
    captures = None if make_video else {PREVIEW_FRAME}
    if args.proof:
        captures.update(round(timecode * FPS) for timecode in [0, 3.35, 4.5, 7.3, 9.4, 11.65, 12.8, 25.2, 30, 35.4, 39.5, 46])
        frames.update(captures)
    ordered = sorted(frames)
    with tempfile.TemporaryDirectory(prefix="tt-demo-", ignore_cleanup_errors=True) as temp:
        folder = Path(temp)
        render(args.zen.resolve(), args.mod.resolve(), args.profile.resolve(), folder, ordered, captures)
        if args.proof:
            args.proof.mkdir(parents=True, exist_ok=True)
            for frame in sorted(captures):
                shutil.copy2(folder / f"{frame:04}.png", args.proof)
            return

        OUTPUT.mkdir(parents=True, exist_ok=True)
        preview = OUTPUT / "preview.png"
        with tempfile.TemporaryDirectory(prefix="tt-preview-", dir=OUTPUT) as preview_temp:
            staged_preview = Path(preview_temp) / preview.name
            with Image.open(folder / f"{PREVIEW_FRAME:04}.png") as frame:
                frame.resize((1920, 1080), Image.Resampling.LANCZOS).save(staged_preview, optimize=True)
            staged_preview.replace(preview)
        print(preview)

        if make_video:
            video = args.output.resolve()
            video.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix="tt-encode-", dir=video.parent) as encode_temp:
                encoded = Path(encode_temp) / video.name
                encode(ordered, folder, encoded)
                encoded.replace(video)
            update_readme_video(PROJECT, video, args.video_url)
            print(video)


if __name__ == "__main__":
    main()

