"""Render the dual-locale (zh-CN & en-US) AI Tabs Tree 4K preview images and 4K 60fps demo videos using Zen's Gecko engine."""
import argparse
import configparser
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
from audio import generate_demo_soundtrack
from profile_assets import stage_profile_assets

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent
PROJECT = DEMO.parent
ASSETS = DEMO / "assets"
OUTPUT = DEMO / "output"
WIDTH, HEIGHT = 1280, 720
SCALE, FPS, SECONDS = 3, 60, 45
PREVIEW_FRAME = round(12.1 * FPS)
WINDOWS = [
    (0.0, 3.5),
    (4.5, 6.25),
    (7.15, 8.4),
    (9.8, 11.75),
    (12.8, 13.95),
    (14.8, 17.3),
    (18.4, 20.95),
    (21.8, 23.65),
    (24.4, 27.1),
    (28.1, 29.35),
    (31.05, 33.55),
    (34.45, 36.9),
    (37.3, 39.05),
    (39.9, 41.05),
    (41.9, 44.3),
]
STILLS = [0, 0.7, 3.9, 6.6, 9.0, 12.1, 14.3, 17.8, 27.5, 30.2, 34.0, 39.4, 41.4, 43.3, 44.7]
CHECKS_BY_LOCALE = {
    "zh-CN": {
        0.7: {"locale": "zh-CN", "page": "inp", "panel": False, "bookendVisible": True, "bookendBrand": "标签树", "bookendTagline": "再多网页，也脉络分明。", "bookendCentered": True, "bookendLeftAligned": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        2.0: {"page": "inp", "superTitle": "点开新网页，自动归入下一级", "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        2.65: {"page": "scheduler", "openingNestedTab": True, "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        3.9: {"page": "scheduler", "superTitle": "点开新网页，自动归入下一级", "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        4.7: {"collapsedCounts": ["4", "3"], "superTitle": "轻轻一点，整组收起", "superSingleLine": True},
        6.4: {"panel": False, "collapsedCounts": ["6", "4", "3"], "superTitle": "轻轻一点，整组收起", "superSingleLine": True, "allRootMarkersVisible": True},
        7.4: {"panel": False, "superTitle": "贴近边缘，全局目录即刻浮现", "superSingleLine": True},
        8.8: {"panel": True, "rowCount": 6, "superTitle": "贴近边缘，全局目录即刻浮现", "superSingleLine": True},
        10.0: {"panel": True, "preview": False, "superTitle": "悬停一下，看清每层细节", "superSingleLine": True},
        12.1: {"panel": True, "preview": True, "previewItemCount": 6, "superTitle": "悬停一下，看清每层细节", "superSingleLine": True},
        13.0: {"panel": True, "superTitle": "回到正文，悄然收起", "superSingleLine": True},
        14.2: {"panel": False, "preview": False, "superTitle": "回到正文，悄然收起", "superSingleLine": True},
        15.0: {"panel": False, "superTitle": "按时间或热度，换个角度找网页", "superSingleLine": True},
        17.6: {"panel": True, "locked": True, "viewMode": "created-desc", "superTitle": "按时间或热度，换个角度找网页", "superSingleLine": True},
        18.6: {"sortModalOpen": False, "superTitle": "一键重排，依然保留树结构", "superSingleLine": True},
        19.6: {"panel": True, "sortModalOpen": True, "sortModalTitle": "排列标签页", "superTitle": "一键重排，依然保留树结构", "superSingleLine": True},
        22.0: {"viewMode": "created-desc", "superTitle": "成组收放，一步到位", "superSingleLine": True},
        23.8: {"panel": True, "locked": True, "viewMode": "tree", "hiddenChildren": [], "superTitle": "成组收放，一步到位", "superSingleLine": True},
        24.6: {"aiBusy": False, "superTitle": "AI 智能整理，杂乱瞬间归位", "superSingleLine": True},
        25.8: {"panel": True, "aiBusy": True, "toastVisible": True, "toastCornerAligned": True, "superTitle": "AI 智能整理，杂乱瞬间归位", "superSingleLine": True},
        27.5: {"page": "ai-perf", "panel": True, "virtualGroupCount": 3, "toastVisible": True, "toastCornerAligned": True, "superSingleLine": True, "allRootMarkersVisible": True},
        28.3: {"panel": True, "superTitle": "整组总览，一点直达", "superSingleLine": True},
        30.2: {"page": "ai-perf", "panel": False, "superTitle": "整组总览，一点直达", "superSingleLine": True, "allRootMarkersVisible": True},
        31.3: {"dragActive": False, "superTitle": "误拖也不怕，结构稳稳护住", "superSingleLine": True},
        32.4: {"dragActive": True, "invalidDropHighlighted": True, "superTitle": "误拖也不怕，结构稳稳护住", "superSingleLine": True},
        33.8: {"page": "vitals", "dragActive": False, "toastVisible": True, "toastCornerAligned": True, "toastText": "不能将标签移入自身或自身下级标签中", "superSingleLine": True, "allRootMarkersVisible": True},
        34.95: {"settingsOpen": False, "superTitle": "轻点标题，直达设置", "superSingleLine": True},
        36.9: {"page": "settings-tab", "settingsOpen": True, "superTitle": "轻点标题，直达设置", "superSingleLine": True, "allRootMarkersVisible": True},
        37.5: {"settingsOpen": True, "superTitle": "排列顺序，随你习惯", "superSingleLine": True},
        39.3: {"page": "settings-tab", "settingsOpen": True, "settingsOrderValue": "mixed", "superTitle": "排列顺序，随你习惯", "superSingleLine": True},
        40.1: {"settingsActiveRoute": "general", "superTitle": "主流模型即插即用，名称随内容自动更新", "superSingleLine": True},
        41.4: {"settingsOpen": True, "settingsActiveRoute": "ai", "localeMenuOpen": False, "superTitle": "主流模型即插即用，名称随内容自动更新", "superSingleLine": True, "allRootMarkersVisible": True},
        42.1: {"localeMenuOpen": False, "superTitle": "42 种语言，地道母语体验", "superSingleLine": True},
        43.2: {"settingsOpen": True, "settingsActiveRoute": "ai", "localeMenuOpen": True, "superTitle": "42 种语言，地道母语体验", "superSingleLine": True, "allRootMarkersVisible": True},
        44.7: {"bookendVisible": True, "bookendBrand": "标签树", "bookendTagline": "井然有序，始终如一。", "bookendCentered": True, "bookendLeftAligned": True},
    },
    "en-US": {
        0.7: {"locale": "en-US", "localePure": True, "page": "inp", "panel": False, "bookendVisible": True, "bookendBrand": "AI Tabs Tree", "bookendTagline": "Every tab, clearly connected.", "bookendCentered": True, "bookendLeftAligned": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        2.0: {"localePure": True, "page": "inp", "superTitle": "Open a link, and it nests right below", "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        2.65: {"localePure": True, "page": "scheduler", "openingNestedTab": True, "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        3.9: {"localePure": True, "page": "scheduler", "superTitle": "Open a link, and it nests right below", "superSingleLine": True, "guideFirstColStart": "18px", "allRootMarkersVisible": True},
        4.7: {"localePure": True, "collapsedCounts": ["4", "3"], "superTitle": "One click collapses the whole branch", "superSingleLine": True},
        6.4: {"localePure": True, "panel": False, "collapsedCounts": ["6", "4", "3"], "superTitle": "One click collapses the whole branch", "superSingleLine": True, "allRootMarkersVisible": True},
        7.4: {"localePure": True, "panel": False, "superTitle": "Glide to the edge for the full picture", "superSingleLine": True},
        8.8: {"localePure": True, "panel": True, "rowCount": 6, "superTitle": "Glide to the edge for the full picture", "superSingleLine": True},
        10.0: {"localePure": True, "panel": True, "preview": False, "superTitle": "Hover to inspect every nested layer", "superSingleLine": True},
        12.1: {"localePure": True, "panel": True, "preview": True, "previewItemCount": 6, "superTitle": "Hover to inspect every nested layer", "superSingleLine": True},
        13.0: {"localePure": True, "panel": True, "superTitle": "Back to reading, and it steps aside", "superSingleLine": True},
        14.2: {"localePure": True, "panel": False, "preview": False, "superTitle": "Back to reading, and it steps aside", "superSingleLine": True},
        15.0: {"localePure": True, "panel": False, "superTitle": "Browse by recency or visit frequency", "superSingleLine": True},
        17.6: {"localePure": True, "panel": True, "locked": True, "viewMode": "created-desc", "superTitle": "Browse by recency or visit frequency", "superSingleLine": True},
        18.6: {"localePure": True, "sortModalOpen": False, "superTitle": "Sort tabs while keeping trees intact", "superSingleLine": True},
        19.6: {"localePure": True, "panel": True, "sortModalOpen": True, "sortModalTitle": "Sort tabs", "superTitle": "Sort tabs while keeping trees intact", "superSingleLine": True},
        22.0: {"localePure": True, "viewMode": "created-desc", "superTitle": "Expand every branch in a single click", "superSingleLine": True},
        23.8: {"localePure": True, "panel": True, "locked": True, "viewMode": "tree", "hiddenChildren": [], "superTitle": "Expand every branch in a single click", "superSingleLine": True},
        24.6: {"localePure": True, "aiBusy": False, "superTitle": "AI organizes clutter into clean branches", "superSingleLine": True},
        25.8: {"localePure": True, "panel": True, "aiBusy": True, "toastVisible": True, "toastCornerAligned": True, "superTitle": "AI organizes clutter into clean branches", "superSingleLine": True},
        27.5: {"localePure": True, "page": "ai-perf", "panel": True, "virtualGroupCount": 3, "toastVisible": True, "toastCornerAligned": True, "superSingleLine": True, "allRootMarkersVisible": True},
        28.3: {"localePure": True, "panel": True, "superTitle": "Every page in the branch, one click away", "superSingleLine": True},
        30.2: {"localePure": True, "page": "ai-perf", "panel": False, "superTitle": "Every page in the branch, one click away", "superSingleLine": True, "allRootMarkersVisible": True},
        31.3: {"localePure": True, "dragActive": False, "superTitle": "Built-in guardrails protect your tree", "superSingleLine": True},
        32.4: {"localePure": True, "dragActive": True, "invalidDropHighlighted": True, "superTitle": "Built-in guardrails protect your tree", "superSingleLine": True},
        33.8: {"localePure": True, "page": "vitals", "dragActive": False, "toastVisible": True, "toastCornerAligned": True, "toastText": "Cannot move a tab into itself or its sub-tabs", "superSingleLine": True, "allRootMarkersVisible": True},
        34.95: {"localePure": True, "settingsOpen": False, "superTitle": "Click the heading to open Settings", "superSingleLine": True},
        36.9: {"localePure": True, "page": "settings-tab", "settingsOpen": True, "superTitle": "Click the heading to open Settings", "superSingleLine": True, "allRootMarkersVisible": True},
        37.5: {"localePure": True, "settingsOpen": True, "superTitle": "Flexible ordering, tailored to your flow", "superSingleLine": True},
        39.3: {"localePure": True, "page": "settings-tab", "settingsOpen": True, "settingsOrderValue": "mixed", "superTitle": "Flexible ordering, tailored to your flow", "superSingleLine": True},
        40.1: {"localePure": True, "settingsActiveRoute": "general", "superTitle": "Cloud or local AI, with dynamic renaming", "superSingleLine": True},
        41.4: {"localePure": True, "settingsOpen": True, "settingsActiveRoute": "ai", "localeMenuOpen": False, "superTitle": "Cloud or local AI, with dynamic renaming", "superSingleLine": True, "allRootMarkersVisible": True},
        42.1: {"localePure": True, "localeMenuOpen": False, "superTitle": "42 languages, crafted for native fluency", "superSingleLine": True},
        43.2: {"page": "settings-tab", "settingsOpen": True, "settingsActiveRoute": "ai", "localeMenuOpen": True, "superTitle": "42 languages, crafted for native fluency", "superSingleLine": True, "allRootMarkersVisible": True},
        44.7: {"localePure": True, "bookendVisible": True, "bookendBrand": "AI Tabs Tree", "bookendTagline": "Effortlessly organized, always.", "bookendCentered": True, "bookendLeftAligned": True},
    },
}
LOCALE_SPECS = {
    "zh-CN": {
        "preview_name": "preview.png",
        "video_name": "tabs-tree-demo.mp4",
        "readme_name": "README.md",
        "readme_paths": (
            "README.md",
            "docs/README.zh-HK.md",
            "docs/README.zh-TW.md",
        ),
        "readme_label": "观看演示视频",
        "pref_language": "auto",
    },
    "en-US": {
        "preview_name": "preview.en.png",
        "video_name": "tabs-tree-demo.en.mp4",
        "readme_name": "docs/README.en.md",
        "readme_paths": (
            "docs/README.en.md",
            "docs/README.ja.md",
            "docs/README.vi.md",
            "docs/README.ko.md",
            "docs/README.es.md",
            "docs/README.fr.md",
            "docs/README.pt.md",
            "docs/README.ru.md",
            "docs/README.de.md",
            "docs/README.it.md",
        ),
        "readme_label": "Watch the demo video",
        "pref_language": "en-US",
    },
}
PROOF_TIMECODES = [0.7, 3.9, 6.4, 8.8, 12.1, 17.6, 19.6, 26.3, 27.5, 30.2, 32.4, 33.8, 39.3, 41.4, 43.2, 44.7]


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


def find_zen_profile(project=PROJECT):
    env_profile = os.environ.get("TABS_TREE_ZEN_PROFILE", "").strip()
    if env_profile:
        candidate = Path(env_profile).expanduser().resolve()
        if (candidate / "prefs.js").is_file():
            return candidate
    if len(project.parents) > 2 and (project.parents[2] / "prefs.js").is_file():
        return project.parents[2]
    appdata = os.environ.get("APPDATA", "")
    zen_base = Path(appdata) / "zen" if appdata else Path.home() / "AppData" / "Roaming" / "zen"
    profiles_ini = zen_base / "profiles.ini"
    if profiles_ini.is_file():
        cfg = configparser.RawConfigParser()
        cfg.read(profiles_ini, encoding="utf-8-sig")
        entries = []
        for sec in cfg.sections():
            if sec.startswith("Install") and cfg.has_option(sec, "Default"):
                entries.append((0, cfg.get(sec, "Default"), True))
            elif sec.startswith("Profile") and cfg.has_option(sec, "Path"):
                is_rel = cfg.get(sec, "IsRelative", fallback="1").strip() == "1"
                is_def = cfg.get(sec, "Default", fallback="0").strip() == "1"
                entries.append((1 if is_def else 2, cfg.get(sec, "Path"), is_rel))
        entries.sort(key=lambda item: item[0])
        for _, raw_path, is_rel in entries:
            cand = ((zen_base / raw_path) if is_rel else Path(raw_path)).resolve()
            if (cand / "prefs.js").is_file():
                return cand
    profiles_dir = zen_base / "Profiles"
    if profiles_dir.is_dir():
        for child in sorted(profiles_dir.iterdir()):
            if child.is_dir() and (child / "prefs.js").is_file():
                return child.resolve()
    return None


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


def stage_standalone_settings(mod, output):
    sine_mod = output / "sine" / "tabs-tree"
    sine_mod.mkdir(parents=True, exist_ok=True)
    shutil.copy2(mod / "settings.html", sine_mod / "settings.html")
    shutil.copytree(mod / "styles", sine_mod / "styles")
    if (mod / "icons").is_dir():
        shutil.copytree(mod / "icons", sine_mod / "icons")
    (sine_mod / "JS").mkdir(parents=True, exist_ok=True)
    shutil.copytree(mod / "JS" / "tabs_tree", sine_mod / "JS" / "tabs_tree")


def render(zen, mod, source_profile, output, frames, samples, locale="zh-CN"):
    spec = LOCALE_SPECS[locale]
    checks = CHECKS_BY_LOCALE[locale]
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
        'user_pref("layout.css.devPixelsPerPx", "1.0");\n'
        f'user_pref("intl.locale.requested", "{locale}");\n'
        f'user_pref("sine.tabs-tree.language", "{spec["pref_language"]}");\n'
        'user_pref("sine.tabs-tree.themeType", "dark");\n'
        'user_pref("sine.tabs-tree.tintCollapsedCount", true);\n'
        'user_pref("sine.tabs-tree.navigatorShowSortView", true);\n'
        'user_pref("sine.tabs-tree.treeStandaloneOrder", "mixed");\n'
        'user_pref("sine.tabs-tree.aiProvider", "deepseek");\n'
        'user_pref("sine.tabs-tree.aiApiKey", "sk-••••••••••••••••••••••••••••");\n'
        'user_pref("sine.tabs-tree.aiModel", "deepseek-chat");\n',
        encoding="utf-8",
    )
    stage = output / "scene"
    stage.mkdir()
    for filename in ("scene.html", "scene.css"):
        shutil.copy2(HERE / filename, stage / filename)
    shutil.copy2(ASSETS / "profile-avatar.png", stage)
    chrome_assets = stage_profile_assets(source_profile, stage)
    values = {
        "profileChrome": chrome_assets,
        "demoCursor": stage_cursor(stage),
        "demoScale": SCALE,
        "demoLocale": locale,
    }
    scene = (HERE / "scene.js").read_text(encoding="utf-8")
    data = "\n".join(f"const {name} = {json.dumps(value, ensure_ascii=False)};" for name, value in values.items())
    (stage / "scene.js").write_text(scene.replace('"use strict";', '"use strict";\n' + data, 1), encoding="utf-8")
    shutil.copytree(mod / "JS" / "tabs_tree", output / "modules")
    stage_standalone_settings(mod, output)
    manifest = output / "chrome.manifest"
    manifest.write_text(
        "content ttdemo scene/\n"
        "content ttmod modules/\n"
        "content sine sine/\n",
        encoding="utf-8",
    )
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
        """, str(manifest))
        deadline = time.monotonic() + 15
        while not client.run("""
            const doc = demoFrame.contentDocument;
            if (doc?.readyState !== "complete" || !doc.location.href.startsWith("chrome://ttdemo/")) return false;
            const sf = doc.getElementById("settings-frame");
            const sDoc = sf?.contentDocument;
            return Boolean(sDoc?.readyState === "complete" && sDoc.getElementById("tt-main-content")?.children?.length);
        """):
            if time.monotonic() > deadline:
                raise RuntimeError("The synthetic scene or standalone settings iframe did not initialize.")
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
            """, frame, str(output / f"{frame:04}.png") if samples is None or frame in samples else "", SCALE, asynchronous=True)
            if "error" in state:
                raise RuntimeError(state)
            expected = checks.get(frame / FPS)
            if expected is not None:
                if any(state.get(key) != value for key, value in expected.items()):
                    raise RuntimeError(f"[{locale}] {frame / FPS:g}s: expected {expected}, got {state}")
            if index % 100 == 0 or index + 1 == total:
                print(f"[{locale}] Rendered {index + 1}/{total} timeline samples", flush=True)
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
    soundtrack = folder / "soundtrack.wav"
    generate_demo_soundtrack(soundtrack, duration_sec=float(SECONDS))
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-xerror", "-y",
        "-filter_threads", "2",
        "-safe", "0", "-f", "concat", "-threads", "2", "-i", str(playlist),
        "-i", str(soundtrack),
        "-map", "0:v:0", "-map", "1:a:0",
        "-vf", f"fps={FPS},hqdn3d=1.2:1.2:2:2,scale=out_color_matrix=bt709,format=yuv420p", "-frames:v", str(end),
        "-c:v", "libx264", "-threads", "4", "-preset", "slow", "-crf", "24",
        "-maxrate", "1500k", "-bufsize", "3000k",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        "-color_range", "tv", "-colorspace", "bt709", "-color_trc", "bt709",
        "-color_primaries", "bt709", "-shortest", "-movflags", "+faststart", str(output),
    ], check=True)


def _extract_readme_video_block(readme_path):
    start = "<!-- tabs-tree-demo-video:start -->"
    end = "<!-- tabs-tree-demo-video:end -->"
    if not readme_path.is_file():
        return ""
    text = readme_path.read_bytes().decode("utf-8")
    _, opening, remainder = text.partition(start)
    block, closing, _ = remainder.partition(end)
    return block.strip() if (opening and closing) else ""


def update_readme_video(project, locale, video, video_url=None, force_local=False):
    if not video_url and not video.is_relative_to(project):
        return

    spec = LOCALE_SPECS[locale]
    label = spec["readme_label"]
    start = "<!-- tabs-tree-demo-video:start -->"
    end = "<!-- tabs-tree-demo-video:end -->"
    other_locale = "zh-CN" if locale == "en-US" else "en-US"
    other_block = _extract_readme_video_block(project / LOCALE_SPECS[other_locale]["readme_name"])

    for rel_path in spec["readme_paths"]:
        readme = project / rel_path
        if not readme.is_file():
            continue

        rel_video = os.path.relpath(video, readme.parent).replace("\\", "/") if video.is_relative_to(project) else ""
        if rel_video and not rel_video.startswith("."):
            rel_video = "./" + rel_video
        link = quote(rel_video, safe="/.") if rel_video else ""

        original = readme.read_bytes().decode("utf-8")
        before, opening, remainder = original.partition(start)
        block, closing, after = remainder.partition(end)
        if not opening or not closing:
            raise ValueError(f"Missing demo video markers in {readme}")

        if not video_url and not force_local and "https://github.com/user-attachments/assets/" in block:
            # Guard: never keep a duplicated zh-CN user-attachments URL inside en-US/international READMEs.
            if locale != "en-US" or block.strip() != other_block:
                continue

        newline = "\r\n" if block.startswith("\r\n") else "\n"
        body = video_url.strip() if video_url else f"[{label}]({link})"
        inner = f"{newline * 2}{body}{newline * 2}" if video_url else f"{newline}{body}{newline}"
        updated = f"{before}{start}{inner}{end}{after}"
        if updated != original:
            with tempfile.TemporaryDirectory(prefix="tt-readme-", dir=readme.parent) as temp:
                staged = Path(temp) / readme.name
                staged.write_bytes(updated.encode("utf-8"))
                staged.replace(readme)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mod", type=Path, default=PROJECT, help="Use another Tabs Tree project directory")
    parser.add_argument("--profile", type=Path, default=find_zen_profile(PROJECT), help="Read the browser chrome from this Zen profile")
    parser.add_argument("--zen", type=Path, default=find_zen(), help="Path to zen.exe")
    parser.add_argument(
        "--lang",
        choices=("all", "zh-CN", "en-US"),
        default="all",
        help="Locale(s) to render: 'all' (default, renders both zh-CN and en-US), 'zh-CN', or 'en-US'",
    )
    parser.add_argument("--output", type=Path, default=None, help="Override output MP4 path (single --lang only)")
    parser.add_argument("--video-url", help="GitHub user-attachments URL when rendering a single --lang")
    parser.add_argument("--video-url-zh", help="GitHub user-attachments URL for Chinese READMEs (README.md, docs/README.zh-*.md)")
    parser.add_argument("--video-url-en", help="GitHub user-attachments URL for English & international READMEs (docs/README.*.md)")
    parser.add_argument(
        "--local-readme-links",
        action="store_true",
        help="Write relative local MP4 links into README(s), replacing any existing user-attachments URLs",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--image-only", action="store_true", help="Generate README preview image(s) without encoding video")
    mode.add_argument("--proof", type=Path, help="Export selected PNG keyframes to this directory")
    mode.add_argument("--urls-only", action="store_true", help="Update README video link(s)/URL(s) without rendering frames")
    args = parser.parse_args()

    locales = ("zh-CN", "en-US") if args.lang == "all" else (args.lang,)
    if args.output and len(locales) > 1:
        parser.error("--output can only be used when --lang is 'zh-CN' or 'en-US'.")
    if args.video_url and len(locales) > 1:
        parser.error("Use --video-url-zh and/or --video-url-en when --lang is 'all'.")

    def url_for(loc):
        if loc == "zh-CN":
            return args.video_url_zh or (args.video_url if args.lang == "zh-CN" else None)
        return args.video_url_en or (args.video_url if args.lang == "en-US" else None)

    if args.urls_only:
        for loc in locales:
            spec = LOCALE_SPECS[loc]
            video = (args.output or (OUTPUT / spec["video_name"])).resolve()
            update_readme_video(PROJECT, loc, video, url_for(loc), force_local=args.local_readme_links)
        return

    if not args.zen or not args.zen.is_file():
        parser.error("Specify the path to zen.exe with --zen.")
    if not args.profile or not (args.profile / "prefs.js").is_file():
        parser.error("Specify a valid Zen Browser profile directory with --profile or TABS_TREE_ZEN_PROFILE.")
    make_video = not (args.image_only or args.proof)
    if make_video and not shutil.which("ffmpeg"):
        parser.error("FFmpeg is required. Add it to PATH before rendering a video.")

    for loc in locales:
        spec = LOCALE_SPECS[loc]
        checks = CHECKS_BY_LOCALE[loc]
        frames = {round(timecode * FPS) for timecode in [*STILLS, *checks, SECONDS - 0.05]}
        for first, last in WINDOWS:
            frames.update(range(round(first * FPS), round(last * FPS) + 1))
        frames.add(PREVIEW_FRAME)
        captures = None if make_video else {PREVIEW_FRAME}
        if args.proof:
            captures.update(round(timecode * FPS) for timecode in PROOF_TIMECODES)
            frames.update(captures)
        ordered = sorted(frames)

        with tempfile.TemporaryDirectory(prefix=f"tt-demo-{loc}-", ignore_cleanup_errors=True) as temp:
            folder = Path(temp)
            render(args.zen.resolve(), args.mod.resolve(), args.profile.resolve(), folder, ordered, captures, locale=loc)
            if args.proof:
                proof_dir = (args.proof / loc) if len(locales) > 1 else args.proof
                proof_dir.mkdir(parents=True, exist_ok=True)
                for frame in sorted(captures):
                    shutil.copy2(folder / f"{frame:04}.png", proof_dir)
                continue

            OUTPUT.mkdir(parents=True, exist_ok=True)
            preview = OUTPUT / spec["preview_name"]
            with tempfile.TemporaryDirectory(prefix="tt-preview-", dir=OUTPUT) as preview_temp:
                staged_preview = Path(preview_temp) / preview.name
                with Image.open(folder / f"{PREVIEW_FRAME:04}.png") as frame:
                    frame.save(staged_preview, optimize=True)
                staged_preview.replace(preview)
            print(preview)

            if make_video:
                video = (args.output or (OUTPUT / spec["video_name"])).resolve()
                video.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.TemporaryDirectory(prefix="tt-encode-", dir=video.parent) as encode_temp:
                    encoded = Path(encode_temp) / video.name
                    encode(ordered, folder, encoded)
                    try:
                        encoded.replace(video)
                    except PermissionError:
                        try:
                            shutil.copyfile(encoded, video)
                        except PermissionError:
                            fallback = video.with_name(f"{video.stem}.pending{video.suffix}")
                            shutil.copy2(encoded, fallback)
                            raise PermissionError(
                                f"{video} is currently locked by another program (e.g. media player); "
                                f"saved rendered video to {fallback}"
                            )
                update_readme_video(PROJECT, loc, video, url_for(loc), force_local=args.local_readme_links)
                print(video)


if __name__ == "__main__":
    main()
