"""Stage the visible browser chrome resources from a Zen profile."""
import base64
import json
import re
import sqlite3
from contextlib import closing
from pathlib import PurePosixPath
from urllib.parse import unquote_to_bytes
from zipfile import ZipFile

import lz4.block


ZEN_ICONS = "chrome://browser/skin/zen-icons/"
PROFILE_ICONS = {
    "PanelUI-menu-button": "main-menu",
    "nav-bar-overflow-button": "overflow",
    "zen-site-data-icon-button": "site-data-active",
}
NATIVE_ICONS = {
    "history-panelmenu": "history",
    "bookmarks-menu-button": "bookmark-star-on-tray",
    "zen-create-new-button": "plus",
    "stop-reload-button": "reload",
    "back-button": "back",
    "forward-button": "forward",
    "sidebar-button": "sidebar",
    "preferences-button": "settings",
    "downloads-button": "downloads",
}
EXTENSION_ICONS = {
    "tab-deposit_yxl_com-browser-action": ("tab-deposit@yxl.com", "action"),
    "reopen-tabs_yxl_com-browser-action": ("reopen-tabs@yxl.com", "action"),
    "web-bookmark-timeline_yxl_com-browser-action": ("web-bookmark-timeline@yxl.com", "action"),
    "copy-url": ("click-to-copy-url@example.com", "page_action"),
}
TAB_HISTORY_ARROW_PATH = (
    "M7.47 3.22a.75.75 0 1 1 1.06 1.06L4.56 8.25h10.69a.75.75 0 0 1 0 1.5H4.56"
    "l3.97 3.97a.75.75 0 1 1-1.06 1.06L2.22 9.53a.75.75 0 0 1-.165-.812l.004-.01"
    "q.018-.04.042-.078a.8.8 0 0 1 .119-.16z"
)
TAB_HISTORY_BUTTONS = {
    "tt-tab-back-button": ("tt-tab-back", 90),
    "tt-tab-forward-button": ("tt-tab-forward", -90),
}
ICON_EXTENSIONS = {
    "image/svg+xml": ".svg",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/x-icon": ".ico",
    "image/webp": ".webp",
}
MIME_BY_EXTENSION = {ext: mime for mime, ext in ICON_EXTENSIONS.items()}


def _decode_data_uri(uri):
    header, raw_data = uri.split(",", 1)
    meta = header[5:]
    parts = [part.strip() for part in meta.split(";") if part.strip()]
    mime = (parts[0].lower() if parts else "image/svg+xml")
    is_base64 = any(part.lower() == "base64" for part in parts[1:])
    payload = base64.b64decode(raw_data) if is_base64 else unquote_to_bytes(raw_data)
    return mime, payload


def _to_data_uri(extension, payload):
    mime = MIME_BY_EXTENSION.get(extension.lower(), "application/octet-stream")
    encoded = base64.b64encode(payload).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def stage_profile_assets(profile, stage):
    chrome = profile / "chrome"
    css = (chrome / "userChrome.css").read_text(encoding="utf-8-sig")
    prefs = (profile / "prefs.js").read_text(encoding="utf-8-sig")
    placements = json.loads(json.loads(re.search(
        r'^user_pref\("browser\.uiCustomization\.state", (.*)\);$', prefs, re.M
    )[1]))["placements"]
    icons = {key: ZEN_ICONS + name + ".svg" for key, name in NATIVE_ICONS.items()}
    icons["fxa-toolbar-menu-button"] = "profile-avatar.png"

    def save(name, extension, payload):
        relative = f"assets/{name}{extension}"
        (stage / relative).write_bytes(payload)
        return relative

    (stage / "assets").mkdir()
    for key, (asset_name, deg) in TAB_HISTORY_BUTTONS.items():
        svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18" fill="#ffffff">'
            f'<g transform="rotate({deg} 9 9)"><path d="{TAB_HISTORY_ARROW_PATH}"/></g></svg>'
        ).encode("utf-8")
        icons[key] = save(asset_name, ".svg", svg)

    for key, name in PROFILE_ICONS.items():
        encoded = re.search(rf'--uc-icon-{name}:\s*url\("data:image/svg\+xml;base64,([^"]+)"\)', css)[1]
        icons[key] = save(name, ".svg", base64.b64decode(encoded))
    for key, (extension, action) in EXTENSION_ICONS.items():
        xpi_path = profile / "extensions" / (extension + ".xpi")
        if not xpi_path.is_file():
            continue
        with ZipFile(xpi_path) as package:
            icon = json.loads(package.read("manifest.json"))[action]["default_icon"]
            if isinstance(icon, dict):
                icon = icon.get("32") or icon[max(icon, key=int)]
            icons[key] = save(extension.split("@")[0], PurePosixPath(icon).suffix, package.read(icon))

    recovery = profile / "sessionstore-backups" / "recovery.jsonlz4"
    if not recovery.is_file():
        recovery = profile / "sessionstore.jsonlz4"
    session = json.loads(lz4.block.decompress(recovery.read_bytes()[8:]))
    window = session["windows"][max(0, session.get("selectedWindow", 1) - 1)]
    essentials = []
    for tab in window["tabs"]:
        if not tab.get("zenEssential") or tab.get("hidden"):
            continue
        image = tab.get("image") or ""
        name = f"essential-{len(essentials)}"
        if image.startswith("data:"):
            mime, payload = _decode_data_uri(image)
            ext = ICON_EXTENSIONS.get(mime, ".svg")
            essentials.append(save(name, ext, payload))
        elif image.startswith("chrome://sine/content/"):
            root = (chrome / "sine-mods").resolve()
            source = (root / image.removeprefix("chrome://sine/content/")).resolve()
            if not source.is_relative_to(root):
                raise ValueError("Unexpected Essentials icon path")
            essentials.append(save(name, source.suffix, source.read_bytes()))
        else:
            essentials.append(ZEN_ICONS + "blank.svg")
    spaces = window["spaces"]
    active = next((space for space in spaces if space.get("uuid") == window.get("activeZenSpace")), spaces[0])
    spaces = [active, *(space for space in spaces if space is not active)]

    with closing(sqlite3.connect((profile / "places.sqlite").as_uri() + "?mode=ro", uri=True)) as places:
        folders = [title for title, in places.execute(
            "SELECT title FROM moz_bookmarks WHERE parent = 3 AND type = 2 ORDER BY position"
        )]
    site_icons = {}
    site_icon_data_uris = {}
    with closing(sqlite3.connect((profile / "favicons.sqlite").as_uri() + "?mode=ro", uri=True)) as favicons:
        for host in ("developer.mozilla.org", "zen-browser.app"):
            row = favicons.execute(
                "SELECT data, width FROM moz_icons WHERE icon_url LIKE ? AND data IS NOT NULL "
                "ORDER BY width DESC LIMIT 1", (f"https://{host}/%",)
            ).fetchone()
            if row:
                data, width = row
                ext = ".svg" if width == 65535 else ".png"
                site_icons[host] = save(host, ext, data)
                site_icon_data_uris[host] = _to_data_uri(ext, data)
    for name in ("globe", "github"):
        source = chrome / "sine-mods" / "01-yang-mods" / "icons" / "websites" / (name + ".svg")
        payload = source.read_bytes()
        if name == "globe":
            payload = payload.replace(b'"context-fill"', b'"#d8d8d8"').replace(b'"context-fill-opacity"', b'"1"')
        else:
            payload = payload.replace(b'fill="context-fill"', b'fill="#ececf0"')
        site_icons[name] = save(name, ".svg", payload)
        site_icon_data_uris[name] = _to_data_uri(".svg", payload)

    styles = []
    for selector in (".tab-text", ".tabbrowser-tab[selected] .tab-label", ".tabbrowser-tab:not([selected]):not([pending])", "#nav-bar"):
        pattern = rf"^({re.escape(selector)}\s*\{{[^}}]+\}})"
        match = re.search(pattern, css, re.M)
        if match:
            styles.append(match[1])
    tab_height_match = re.search(r"--tab-min-height:\s*([\d.]+px)", css)
    tab_height = tab_height_match[1] if tab_height_match else "36px"
    styles.append(":root { --tab-min-height: " + tab_height + "; }")
    (stage / "profile.css").write_text("\n\n".join(styles), encoding="utf-8")
    return {
        "top": [
            key for key in placements.get("zen-sidebar-top-buttons", [])
            if key in icons or key.startswith("customizableui-special-spring")
        ],
        "nav": [
            key for key in placements.get("nav-bar", [])
            if key in icons or key.startswith("customizableui-special-spring")
        ],
        "foot": [
            key for key in placements.get("zen-sidebar-foot-buttons", [])
            if key in icons or key == "zen-workspaces-button"
        ],
        "icons": icons,
        "essentials": essentials,
        "folders": folders,
        "bookmarksVisible": 'user_pref("browser.toolbars.bookmarks.visibility", "always");' in prefs,
        "spaces": [space.get("icon", "") for space in spaces[:2]],
        "grain": active.get("theme", {}).get("texture", 0),
        "favicons": site_icons,
        "faviconDataUris": site_icon_data_uris,
    }
