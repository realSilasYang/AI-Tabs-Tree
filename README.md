<h1 align="center">Tabs Tree</h1>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

<h2 align="center">Turn Zen Browser's vertical sidebar into a clean, collapsible tab tree.</h2>
<p align="center">Auto-nesting, branch guide lines, drag-and-drop depth selection, split-view inheritance, virtual parent tabs, SessionStore persistence, and 42-locale auto localization.</p>

## Main features

- 🌳 **Automatic Parent-Child Nesting**: Links opened from a tab or Glance preview automatically nest underneath their opener tab up to the configurable depth cap (default **4 levels**, adjustable to unlimited or 2 / 4 / 6 / 8 levels), while address-bar new tabs and blank tabs stay top-level.
- 📂 **Collapsible Branches & Smooth Animations**: Click the favicon twisty on hover, toggle `Alt + Shift + ↓`, or double-click blank space on a parent tab to expand/collapse branches. Collapsed parents display a sleek capsule count badge at the close-button slot (swapping to the close button on hover) and activity dots for audio playback or attention alerts.
- 📐 **Crisp Guide Lines & Compact Mode Support**: Highlights the active branch path down to the selected tab with rounded 2px guide lines, and lets you click the collapsed count badge directly in compact sidebar mode to expand/collapse.
- 🧩 **Virtual Parent Tabs for Essentials & Pinned Tabs**: Opening 2 or more links from the same Essentials or pinned tab automatically groups them under an active virtual parent tab—featuring Zen-native-first favicon sync, a clean Zen-tree layout rooted at the source button (with guide lines & click-to-switch child rows), a borderless bottom-right hover info icon, and automatic cleanup once empty.
- 🖱️ **Smart Drag-and-Drop**: Drop onto a row's center (`25%–75%`) to nest as a child (auto-expanding collapsed targets on hover), or drag horizontally over a gap between branches to choose the exact insertion depth.
- 🪟 **Zen Split-View & Multi-Select Ready**: Treats Zen Split View groups as single tree nodes with seamless pane handoff on close, and supports batch context-menu actions across multi-selected tabs.
- 💾 **Session Persistence & Zero-Restart Unload**: Saves hierarchy, collapsed state, and `F2` renames in `SessionStore` with cross-window sync, multi-generation deferred parent recovery on undo-close/session restore, and full `window.addUnloadListener` hot-unload support.
- 🌍 **42 Languages Built-In**: Automatically matches all 42 official Zen Browser UI locales (falling back to `zh-CN`), translating the tab context menu, virtual group pages, and Sine settings UI on the fly.

---

## Preview

<p align="center">
  <img width="100%" alt="Tabs Tree Preview in Zen Browser" src="https://raw.githubusercontent.com/realSilasYang/Tabs-Tree/main/.assets/preview.png" />
</p>

---

## ⌨️ Controls & Hotkeys

| Action | Trigger |
| --- | --- |
| Expand / collapse branch | Hover tab favicon and click the twisty (or count badge in compact mode), or double-click blank space on the parent row |
| Nest under tab above | `Alt` + `Shift` + `→` |
| Move out one level | `Alt` + `Shift` + `←` |
| Focus parent tab | `Alt` + `Shift` + `↑` |
| Toggle branch collapse / expand | `Alt` + `Shift` + `↓` |
| Drag to nest as child | Drag a tab over the middle (`25%–75%`) of a target tab row; hover briefly over a collapsed parent to auto-expand |
| Drag to pick gap depth | Drag between branches and move pointer horizontally (`14px` per level) to adjust the insertion line depth |
| Batch operations | Multi-select tabs and open **Tab Tree** in the tab context menu |

---

## 🔖 Installation

### Recommended: install with Sine

[Sine](https://github.com/CosmoCreeper/Sine) is a mod and theme manager for Firefox-based browsers that handles installation, updates, and live preference toggling cleanly.

1. Install Sine using its [installation guide](https://github.com/CosmoCreeper/Sine).
2. In Sine Settings:
   - **Once listed in Sine Store**: search for **Tabs Tree** in the marketplace and click **Install**.
   - **Installing from GitHub URL**: enable **`sine.allow-unsafe-js`** (`Enable installing JS from unofficial sources`) in Sine Settings, paste `realSilasYang/Tabs-Tree`, and install.
3. Restart the browser if prompted.

### Local / manual installation (Sine profile folder)

1. Open your Zen Browser profile `chrome/sine-mods/` folder.
2. Copy the `tabs-tree` directory (containing `theme.json`, `preferences.json`, and `JS/`) into `chrome/sine-mods/tabs-tree`.
3. Register `tabs-tree` in `mods.json` (or install via local Sine mod tools) and ensure Sine JS loading is enabled.

---

## ⚙️ Preference settings

Sine users can configure all options directly in **Settings → Sine Mods → Tabs Tree** (changes take effect immediately without restarting). Manual users can edit these preferences in `about:config`:

| Preference | Values | Description |
| --- | --- | --- |
| `sine.tabs-tree.maxDepth` | `"0"` Unlimited · `"2"` · `"4"` · `"6"` · `"8"` | Maximum nesting indentation depth (`0` for unlimited). Default: `"4"`. |
| `sine.tabs-tree.virtualGroup` | `true` / `false` | Automatically create a virtual parent tab when opening 2+ tabs from the same Essentials or pinned tab. Default: `true`. |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` / `false` | Automatically close a virtual parent tab once all child tabs are closed or moved out. Default: `true`. |
| `sine.tabs-tree.dblclickToggle` | `true` / `false` | Double-click empty space on a parent tab row to toggle expand/collapse. Default: `true`. |
| `sine.tabs-tree.statusDot` | `true` / `false` | Show audio/blocked/attention indicator dots on collapsed parent icons. Default: `true`. |
| `cmi-Switch-Icon-Package` | `0` off · `1` FluentUI · `2` ZenUI | Optional integration with [Context-Menu-Icons](https://github.com/Starry-AXQG/Context-Menu-Icons): hides submenu icons when `0` and matches ZenUI stroke weight when `2`. |

> Existing preferences previously stored under `sine.01-yang-mods.Tabs_Tree.*` are automatically migrated to `sine.tabs-tree.*` on startup.

---

## 🌍 Localization

Tabs Tree ships with handcrafted translations for all **42 official Zen Browser languages**, switching dynamically whenever your browser UI language changes and falling back to Simplified Chinese (`zh-CN`) for unrecognized locales.

---

## 📦 Architecture

- `theme.json`: Standalone Sine Mod manifest (`supportsUnload: true`, Author Sheet runtime CSS injection).
- `preferences.json`: Sine settings UI schema (with Simplified Chinese static fallback labels, dynamically localized at runtime across 42 locales).
- `JS/Tabs_Tree.uc.js`: Entry controller, lifecycle/hot-unload manager, SessionStore restore coordinator, and settings localizer.
- `JS/tabs_tree/`: On-demand submodules loaded via `Services.scriptloader` (`i18n.js`, `constants.js`, `tree.js`, `renderer.js`, `store.js`, `dnd.js`, `ui.js`).

---

## Compatibility

Tabs Tree is built specifically for **Zen Browser**'s vertical tabs sidebar (`zen` fork). It runs alongside native Zen Workspaces, Essentials, Glance previews, Compact mode, and Split Views.

## License

See [LICENSE](LICENSE).

## Star History

<a href="https://www.star-history.com/#realSilasYang/Tabs-Tree&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=realSilasYang/Tabs-Tree&type=Date" />
  </picture>
</a>
