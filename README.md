<h1 align="center">Tabs Tree</h1>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

<h2 align="center">Turn Zen Browser's vertical sidebar into a clean, collapsible tab tree.</h2>
<p align="center">Auto-nesting, Tab Tree Navigator, customizable per-tree colors & guide lines, drag-and-drop depth selection, invalid-action guards with viewport toast feedback, split-view inheritance, virtual parent tabs, SessionStore persistence, clean uninstall, and 42-locale auto localization.</p>

## Main features

- 🌳 **Automatic Parent-Child Nesting**: Links opened from a tab or Glance preview automatically nest underneath their opener tab up to the configurable depth cap (default **4 levels**, adjustable to unlimited or 2 / 4 / 6 / 8 levels), while address-bar new tabs and blank tabs stay top-level.
- 📂 **Collapsible Branches & Smooth Animations**: Click the favicon twisty on hover, toggle `Alt + Shift + ↓`, or double-click blank space on a parent tab to expand/collapse branches. Collapsed parents display a sleek capsule count badge at the close-button slot (swapping to the close button on hover) and activity dots for audio playback or attention alerts.
- 🧭 **Tab Tree Navigator & Subtree Preview**: Hover the far left edge of the tab bar to browse parent tabs grouped across all windows and workspaces, pin the panel open, bulk-collapse or expand trees, inspect single-line non-wrapping previews showing both the hovered parent tab (with dashed divider) and its nested descendants, or click the **Tab Tree** heading to jump straight into mod preferences.
- 🎨 **Customizable Tree Colors, Markers & Guide Lines**: Highlights the active branch path down to the selected tab with rounded 2px guide lines, supports per-tree auto colors or fixed color themes (`yellow`, `blue`, `green`, `purple`, `gray`), optional tinting for guide lines and count badges, parent indicator bars (`Top-level parents only` or `All parent tabs`), and compact sidebar badge toggling.
- 🧩 **Virtual Parent Tabs for Essentials & Pinned Tabs**: Opening 2 or more links from the same Essentials or pinned tab automatically groups them under an active virtual parent tab—featuring Zen-native-first favicon sync, a clean Zen-tree layout rooted at the source button (with guide lines & click-to-switch child rows), a borderless bottom-right hover info icon, and automatic cleanup once empty.
- 🖱️ **Smart Drag-and-Drop & Invalid Action Guard**: Drop onto a row's center (`25%–75%`) to nest as a child (auto-expanding collapsed targets on hover), or drag horizontally over a gap between branches to choose the exact insertion depth. Invalid drags or impossible tree shortcuts (such as nesting under descendants, nesting pinned/Essential tabs, cross-workspace nesting, or exceeding max depth) are cleanly rejected and explained via a compact toast notification anchored to the bottom-right corner of the active webpage.
- 🪟 **Zen Split-View & Multi-Select Ready**: Treats Zen Split View groups as single tree nodes with seamless pane handoff on close, and supports batch context-menu actions across multi-selected tabs.
- 💾 **Session Persistence, Hot-Unload & Full Uninstall Cleanup**: Saves hierarchy, collapsed state, and `F2` renames in `SessionStore` with cross-window sync, multi-generation deferred parent recovery on undo-close/session restore, full `window.addUnloadListener` hot-unload support, and thorough automatic state cleanup when removed via Sine.
- 🌍 **42 Languages Built-In**: Automatically matches all 42 official Zen Browser UI locales (falling back to `zh-CN`), translating the tab context menu, navigator panel, invalid-action toasts, virtual group pages, and Sine settings UI on the fly.

---

## Preview

<p align="center">
  <img width="100%" alt="Tabs Tree navigation panel and nested tab preview in Zen Browser" src="./.demo/output/preview.png" />
</p>

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/5881371b-9e8c-4cbe-a582-b424e773b1b4

<!-- tabs-tree-demo-video:end -->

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
| Open Tab Tree Navigator | Hover the far left edge of the sidebar; click lock to keep open, hover rows to preview descendants, or click **Tab Tree** to open settings |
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
| `sine.tabs-tree.navigatorEnabled` | `true` / `false` | Show the left-edge hover Tab Tree Navigator panel across windows and workspaces. Default: `true`. |
| `sine.tabs-tree.treeColor` | `"auto"` · `"yellow"` · `"blue"` · `"green"` · `"purple"` · `"gray"` | Assign distinct colors per tree in a workspace (`"auto"`) or use a single uniform color. Default: `"auto"`. |
| `sine.tabs-tree.tintGuideLines` | `true` / `false` | Match sidebar tree guide lines to each tree's color (or neutral gray when disabled). Default: `true`. |
| `sine.tabs-tree.tintCollapsedCount` | `true` / `false` | Match sidebar and navigator count badge backgrounds to each tree's color. Default: `false`. |
| `sine.tabs-tree.showParentMarker` | `true` / `false` | Display an underline marker beneath parent tab icons even while expanded/collapsed. Default: `true`. |
| `sine.tabs-tree.parentMarkerScope` | `"top"` · `"all"` | Mark only top-level tree roots (`"top"`) or every parent tab in nested levels (`"all"`). Default: `"top"`. |
| `sine.tabs-tree.showCollapsedCount` | `true` / `false` | Show the subtree tab count badge on collapsed parent rows. Default: `true`. |
| `sine.tabs-tree.includeParentInCount` | `true` / `false` | Include the parent tab itself in sidebar and navigator count badges. Default: `true`. |
| `sine.tabs-tree.showGuideLines` | `true` / `false` | Show connecting tree guide lines when the sidebar is expanded. Default: `true`. |
| `cmi-Switch-Icon-Package` | `0` off · `1` FluentUI · `2` ZenUI | Optional integration with [Context-Menu-Icons](https://github.com/Starry-AXQG/Context-Menu-Icons): hides submenu icons when `0` and matches ZenUI stroke weight when `2`. |

---

## 🌍 Localization

Tabs Tree ships with handcrafted translations for all **42 official Zen Browser languages**, switching dynamically whenever your browser UI language changes and falling back to Simplified Chinese (`zh-CN`) for unrecognized locales.

---

## 📦 Architecture

- `theme.json`: Standalone Sine Mod manifest (`supportsUnload: true`, Author Sheet runtime CSS injection).
- `preferences.json`: Sine settings UI schema (with Simplified Chinese static fallback labels, dynamically localized at runtime across 42 locales).
- `JS/Tabs_Tree.uc.js`: Entry controller, lifecycle/hot-unload manager, Sine uninstall cleaner, SessionStore restore coordinator, and settings localizer.
- `JS/tabs_tree/`: On-demand submodules loaded via `Services.scriptloader` (`i18n.js`, `constants.js`, `tree.js`, `renderer.js`, `store.js`, `dnd.js`, `navigator.js`, `ui.js`).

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
