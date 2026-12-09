"""Synchronize AI Tabs Tree runtime files from the engineering repo to the active Zen Browser Sine mod directory.

Usage:
  python -B scripts/sync_runtime.py           # Perform immediate atomic mirror sync
  python -B scripts/sync_runtime.py --check   # Verify 100% byte-for-byte parity (exit 0 if synced, 1 otherwise)
  python -B scripts/sync_runtime.py --watch   # Watch runtime files and sync immediately on save
"""
from __future__ import annotations

import argparse
import configparser
import hashlib
import json
import os
import shutil
import stat
import sys
import tempfile
import time
from pathlib import Path

MOD_ID = "tabs-tree"
PROJECT_ROOT = Path(__file__).resolve().parents[1]

# Exact runtime file & directory allowlist — matches the complement of .gitattributes export-ignore,
# i.e. the exact payload Sine unpacks into <ZenProfile>/chrome/sine-mods/tabs-tree.
RUNTIME_FILES = (
    "theme.json",
    "preferences.json",
    "settings.html",
)
RUNTIME_DIRS = (
    "JS",
    "styles",
    "icons",
)
IGNORED_NAMES = {"__pycache__", ".DS_Store", "Thumbs.db", "desktop.ini"}
IGNORED_SUFFIXES = (".pyc", ".pyo", ".bak", ".tmp")

THEME_SYNC_KEYS = (
    "id",
    "name",
    "description",
    "author",
    "version",
    "homepage",
    "image",
    "readme",
    "fork",
    "tags",
    "preferences",
    "js",
    "supportsUnload",
    "ai",
    "scripts",
    "createdAt",
    "updatedAt",
)


def find_zen_profile() -> Path:
    env_profile = os.environ.get("TABS_TREE_ZEN_PROFILE", "").strip()
    if env_profile:
        candidate = Path(env_profile).expanduser().resolve()
        if (candidate / "prefs.js").is_file():
            return candidate

    appdata = os.environ.get("APPDATA", "")
    zen_base = Path(appdata) / "zen" if appdata else Path.home() / "AppData" / "Roaming" / "zen"
    profiles_ini = zen_base / "profiles.ini"
    if profiles_ini.is_file():
        parser = configparser.RawConfigParser()
        parser.read(profiles_ini, encoding="utf-8-sig")
        rel_candidates: list[tuple[int, str, bool]] = []
        for section in parser.sections():
            if section.startswith("Install") and parser.has_option(section, "Default"):
                rel_candidates.append((0, parser.get(section, "Default"), True))
            elif section.startswith("Profile") and parser.has_option(section, "Path"):
                is_rel = parser.get(section, "IsRelative", fallback="1").strip() == "1"
                is_default = parser.get(section, "Default", fallback="0").strip() == "1"
                rel_candidates.append((1 if is_default else 2, parser.get(section, "Path"), is_rel))
        rel_candidates.sort(key=lambda item: item[0])
        for _, raw_path, is_rel in rel_candidates:
            candidate = (zen_base / raw_path) if is_rel else Path(raw_path)
            candidate = candidate.resolve()
            if (candidate / "prefs.js").is_file():
                return candidate

    profiles_dir = zen_base / "Profiles"
    if profiles_dir.is_dir():
        for child in sorted(profiles_dir.iterdir()):
            if child.is_dir() and (child / "prefs.js").is_file():
                return child.resolve()

    raise FileNotFoundError(
        "Could not automatically locate the Zen Browser profile directory. "
        "Pass --profile <path> or set TABS_TREE_ZEN_PROFILE."
    )


def resolve_target_dir(target: Path | None, profile: Path | None) -> Path:
    if target is not None:
        return target.expanduser().resolve()
    env_target = os.environ.get("TABS_TREE_RUNTIME_DIR", "").strip()
    if env_target:
        return Path(env_target).expanduser().resolve()
    resolved_profile = profile.expanduser().resolve() if profile is not None else find_zen_profile()
    return resolved_profile / "chrome" / "sine-mods" / MOD_ID


def _is_ignored(path: Path) -> bool:
    return path.name in IGNORED_NAMES or path.name.lower().endswith(IGNORED_SUFFIXES)


def collect_source_runtime_files(source_root: Path) -> dict[str, Path]:
    manifest: dict[str, Path] = {}
    for rel_name in RUNTIME_FILES:
        src = source_root / rel_name
        if not src.is_file():
            raise FileNotFoundError(f"Required runtime file missing in source repo: {src}")
        manifest[rel_name] = src

    for dir_name in RUNTIME_DIRS:
        base = source_root / dir_name
        if not base.is_dir():
            continue
        for root, dirs, files in os.walk(base):
            root_path = Path(root)
            dirs[:] = sorted(d for d in dirs if d not in IGNORED_NAMES)
            for fname in sorted(files):
                fpath = root_path / fname
                if _is_ignored(fpath):
                    continue
                rel = fpath.relative_to(source_root).as_posix()
                manifest[rel] = fpath
    return manifest


def collect_target_files(target_root: Path) -> dict[str, Path]:
    existing: dict[str, Path] = {}
    if not target_root.is_dir():
        return existing
    for root, dirs, files in os.walk(target_root):
        root_path = Path(root)
        dirs[:] = sorted(dirs)
        for fname in sorted(files):
            fpath = root_path / fname
            rel = fpath.relative_to(target_root).as_posix()
            existing[rel] = fpath
    return existing


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(65536):
            digest.update(chunk)
    return digest.hexdigest()


def _force_writable(func, path_str, _exc_info):
    os.chmod(path_str, stat.S_IWRITE)
    func(path_str)


def remove_path(path: Path) -> None:
    if not path.exists() and not path.is_symlink():
        return
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path, onerror=_force_writable)
    else:
        try:
            path.unlink()
        except PermissionError:
            os.chmod(path, stat.S_IWRITE)
            path.unlink()


def atomic_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tt-sync-", dir=str(dst.parent))
    tmp_path = Path(tmp_name)
    try:
        os.close(fd)
        shutil.copy2(src, tmp_path)
        try:
            os.replace(tmp_path, dst)
        except PermissionError:
            if dst.exists():
                os.chmod(dst, stat.S_IWRITE)
            os.replace(tmp_path, dst)
    finally:
        if tmp_path.exists():
            remove_path(tmp_path)


def prune_empty_dirs(target_root: Path, valid_rel_files: set[str]) -> int:
    valid_dirs: set[Path] = {target_root}
    for rel in valid_rel_files:
        parent = (target_root / rel).parent
        while parent != target_root and target_root in parent.parents:
            valid_dirs.add(parent)
            parent = parent.parent

    removed_dirs = 0
    if not target_root.is_dir():
        return 0
    all_dirs = sorted(
        (p for p in target_root.rglob("*") if p.is_dir()),
        key=lambda p: len(p.parts),
        reverse=True,
    )
    for dpath in all_dirs:
        if dpath not in valid_dirs:
            remove_path(dpath)
            removed_dirs += 1
    return removed_dirs


def sync_mods_json(source_root: Path, target_root: Path, check_only: bool = False) -> bool:
    mods_json_path = target_root.parent / "mods.json"
    theme_json_path = source_root / "theme.json"
    if not mods_json_path.is_file() or not theme_json_path.is_file():
        return False

    theme_data = json.loads(theme_json_path.read_text(encoding="utf-8"))
    mods_data = json.loads(mods_json_path.read_text(encoding="utf-8"))
    current_entry = mods_data.get(MOD_ID)
    if not isinstance(current_entry, dict):
        return False

    updated_entry = dict(current_entry)
    changed = False
    for key in THEME_SYNC_KEYS:
        if key in theme_data and updated_entry.get(key) != theme_data[key]:
            updated_entry[key] = theme_data[key]
            changed = True

    # Ensure local dev sync is never overwritten by Sine's remote GitHub auto-updater
    if updated_entry.get("no-updates") is not True:
        updated_entry["no-updates"] = True
        changed = True

    if changed and not check_only:
        mods_data[MOD_ID] = updated_entry
        payload = json.dumps(mods_data, ensure_ascii=False, indent=2) + "\n"
        fd, tmp_name = tempfile.mkstemp(prefix=".mods-sync-", dir=str(mods_json_path.parent))
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
                handle.write(payload)
            os.replace(tmp_path, mods_json_path)
        finally:
            if tmp_path.exists():
                remove_path(tmp_path)
    return changed


def sync_once(source_root: Path, target_root: Path, check_only: bool = False, quiet: bool = False) -> tuple[bool, dict]:
    if source_root.resolve() == target_root.resolve():
        raise ValueError(f"Source and target directories must be distinct: {source_root}")

    src_files = collect_source_runtime_files(source_root)
    dst_files = collect_target_files(target_root)

    to_add: list[str] = []
    to_update: list[str] = []
    to_remove: list[str] = sorted(set(dst_files) - set(src_files))

    for rel, src_path in src_files.items():
        dst_path = dst_files.get(rel)
        if dst_path is None:
            to_add.append(rel)
        elif sha256_of(src_path) != sha256_of(dst_path):
            to_update.append(rel)

    extra_dirs: list[str] = []
    if target_root.is_dir():
        valid_dirs: set[Path] = {target_root}
        for rel in src_files:
            parent = (target_root / rel).parent
            while parent != target_root and target_root in parent.parents:
                valid_dirs.add(parent)
                parent = parent.parent
        for dpath in sorted(p for p in target_root.rglob("*") if p.is_dir()):
            if dpath not in valid_dirs:
                extra_dirs.append(dpath.relative_to(target_root).as_posix())

    mods_meta_changed = sync_mods_json(source_root, target_root, check_only=check_only)
    in_sync = not (to_add or to_update or to_remove or extra_dirs or mods_meta_changed)

    stats = {
        "added": to_add,
        "updated": to_update,
        "removed": to_remove,
        "extra_dirs": extra_dirs,
        "mods_json_updated": mods_meta_changed,
        "runtime_file_count": len(src_files),
    }

    if check_only:
        if not quiet:
            if in_sync:
                print(f"[sync-runtime] OK: {len(src_files)} runtime files in {target_root} match 100%.")
            else:
                print(f"[sync-runtime] OUT OF SYNC with {target_root}:", file=sys.stderr)
                for label, items in (("missing", to_add), ("modified", to_update), ("extra", to_remove), ("extra_dirs", extra_dirs)):
                    if items:
                        print(f"  {label} ({len(items)}): {', '.join(items[:12])}", file=sys.stderr)
                if mods_meta_changed:
                    print("  mods.json: tabs-tree metadata differs from theme.json", file=sys.stderr)
        return in_sync, stats

    target_root.mkdir(parents=True, exist_ok=True)
    for rel in to_remove:
        remove_path(target_root / rel)
    prune_empty_dirs(target_root, set(src_files))
    for rel in [*to_add, *to_update]:
        atomic_copy(src_files[rel], target_root / rel)

    if not quiet:
        changed_total = len(to_add) + len(to_update) + len(to_remove)
        if changed_total == 0 and not extra_dirs and not mods_meta_changed:
            print(f"[sync-runtime] Up to date ({len(src_files)} runtime files) -> {target_root}")
        else:
            print(
                f"[sync-runtime] Synced -> {target_root} "
                f"(+{len(to_add)} added, ~{len(to_update)} updated, -{len(to_remove)} removed, "
                f"total {len(src_files)} runtime files"
                f"{', mods.json updated' if mods_meta_changed else ''})"
            )
    return True, stats


def snapshot_mtimes(source_root: Path) -> dict[str, tuple[int, int]]:
    files = collect_source_runtime_files(source_root)
    snap: dict[str, tuple[int, int]] = {}
    for rel, fpath in files.items():
        st = fpath.stat()
        snap[rel] = (st.st_mtime_ns, st.st_size)
    return snap


def watch_loop(source_root: Path, target_root: Path, interval: float = 0.25) -> None:
    sync_once(source_root, target_root, check_only=False, quiet=False)
    last_snap = snapshot_mtimes(source_root)
    print(f"[sync-runtime] Watching {source_root} -> {target_root} (Ctrl+C to stop)...", flush=True)
    try:
        while True:
            time.sleep(interval)
            try:
                curr_snap = snapshot_mtimes(source_root)
            except FileNotFoundError:
                continue
            if curr_snap != last_snap:
                sync_once(source_root, target_root, check_only=False, quiet=False)
                last_snap = curr_snap
    except KeyboardInterrupt:
        print("\n[sync-runtime] Stopped watcher.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=PROJECT_ROOT, help="Engineering repository root")
    parser.add_argument("--profile", type=Path, default=None, help="Zen Browser profile directory")
    parser.add_argument("--target", type=Path, default=None, help="Explicit chrome/sine-mods/tabs-tree target path")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Verify target matches source byte-for-byte without modifying files")
    mode.add_argument("--watch", action="store_true", help="Continuously watch runtime files and sync immediately on save")
    parser.add_argument("--quiet", action="store_true", help="Suppress informational stdout messages")
    args = parser.parse_args()

    source_root = args.source.expanduser().resolve()
    target_root = resolve_target_dir(args.target, args.profile)

    if args.watch:
        watch_loop(source_root, target_root)
        return 0

    ok, _ = sync_once(source_root, target_root, check_only=args.check, quiet=args.quiet)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
