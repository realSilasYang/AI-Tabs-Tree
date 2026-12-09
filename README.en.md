<h1 align="center">AI Tabs Tree</h1>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b>
</p>

<h2 align="center">Turn Zen Browser's vertical sidebar into a clean, collapsible tab tree.</h2>
<p align="center">Auto-nesting, Tab Tree Navigator, AI branch organization & dynamic auto-renaming, customizable per-tree colors & guide lines, drag-and-drop depth selection, invalid-action guards with viewport toast feedback, split-view sync, virtual branches, scroll position restore, SessionStore persistence, clean uninstall, and 42-locale auto localization.</p>

## Main features

- 🌳 **Automatic Tree Nesting**: Links opened from a tab or Glance preview automatically nest underneath their opener branch up to the configurable depth cap (default **4 levels**, adjustable to unlimited or 2 / 4 / 6 / 8 levels), while address-bar new tabs and blank tabs stay top-level.
- 📂 **Collapsible Branches & Smooth Animations**: Click the favicon twisty on hover, toggle `Alt + Shift + ↓`, or double-click blank space on a branch tab to expand/collapse branches. Collapsed branches display a sleek capsule count badge at the close-button slot (swapping to the close button on hover) and activity dots for audio playback or attention alerts.
- 🧭 **Tab Tree Navigator & Subtree Preview**: Hover the outer edge of the tab bar (or press `Alt + A`) to browse branches in the current workspace, pin the panel open, bulk-collapse or expand trees, switch viewing/sorting dimensions, inspect single-line non-wrapping previews showing both the hovered branch (with dashed divider) and its nested sub-tabs, or click the **Tab Tree** heading to jump straight into the standalone settings page.
- ✨ **AI Organization & Dynamic Auto-Renaming**: Organize open tabs or reorganize existing subtrees into clean semantic virtual branches with one click (prioritizing newest creation time and highest visit count after grouping, with configurable mixed or partitioned placement alongside standalone tabs), and automatically rename AI/virtual trees when branch contents change by more than **30%**.
- 🎨 **Customizable Tree Colors, Markers & Guide Lines**: Highlights the active branch path down to the selected tab with rounded 2px guide lines, supports per-tree auto colors or fixed color themes (`yellow`, `blue`, `green`, `purple`, `red`, `cyan`, `pink`, `orange`, `indigo`, `lime`, `gray`), optional tinting for guide lines and count badges, branch indicator bars (`Root tabs only` or `All branches`), and compact sidebar badge toggling.
- 🧩 **Virtual Branches**: Opening 2 or more links from the same Essentials or pinned tab automatically groups them under an always-loaded, undiscardable virtual branch tab—supporting manual creation, custom titles & icons, whole-tree moves, a clean Zen-tree card layout with click-to-switch sub-tab rows, and automatic cleanup once empty.
- 🖱️ **Smart Drag-and-Drop & Invalid Action Guard**: Drop onto a row's center (`25%–75%`) to nest into a branch (auto-expanding collapsed targets on hover), or drag horizontally over a gap between branches to choose the exact insertion depth. Invalid drags or impossible tree shortcuts (such as nesting under sub-tabs, nesting pinned/Essential tabs, cross-workspace nesting, or exceeding max depth) are cleanly rejected and explained via a compact toast notification anchored to the bottom-right corner of the active webpage.
- 🪟 **Zen Split-View & Multi-Select Ready**: Treats Zen Split View groups as single tree nodes with seamless pane handoff on close, and supports batch context-menu actions across multi-selected tabs.
- 💾 **Session Persistence, Scroll Restore & Full Uninstall Cleanup**: Saves hierarchy, collapsed state, custom branch titles/icons, and vertical tab bar scroll positions across window restarts, with cross-window sync, multi-generation deferred recovery on undo-close/session restore, full `window.addUnloadListener` hot-unload support, and thorough automatic state cleanup when removed via Sine.
- 🌍 **42 Languages Built-In**: Automatically matches all 42 official Zen Browser UI locales (falling back to `zh-CN`), translating the tab context menu, navigator panel, invalid-action toasts, virtual branch cards, and standalone settings page on the fly.

---

## Preview

<p align="center">
  <img width="100%" alt="AI Tabs Tree navigation panel and nested tab preview in Zen Browser" src="./.demo/output/preview.en.png" />
</p>

<!-- tabs-tree-demo-video:start -->
[Watch the demo video](./.demo/output/tabs-tree-demo.en.mp4)
<!-- tabs-tree-demo-video:end -->

---

## ⌨️ Controls & Hotkeys

| Action | Trigger |
| --- | --- |
| Expand / collapse branch | Hover tab favicon and click the twisty (or count badge in compact mode), or double-click blank space on the branch row |
| Move under sibling above | `Alt` + `Shift` + `→` |
| Promote one level | `Alt` + `Shift` + `←` |
| Focus upper branch | `Alt` + `Shift` + `↑` |
| Toggle branch collapse / expand | `Alt` + `Shift` + `↓` |
| Go back to previous visited tab | `Alt` + `↑`, or left-click the `↑` toolbar / navigator top-bar button (right-click or pull down for history) |
| Go forward to next visited tab | `Alt` + `↓`, or left-click the `↓` toolbar / navigator top-bar button (right-click or pull down for history) |
| Toggle Tab Tree Navigator | `Alt` + `A`, or hover the outer edge of the tab bar; click lock to keep open, hover rows to preview sub-tabs, or click **Tab Tree** to open settings |
| View & sort workspace tabs | Click the navigator View / Sort button (right-click or pull down for dimensions), or open **Tab Tree → View / Sort tabs** in the tab context menu |
| Drag to nest into branch | Drag a tab over the middle (`25%–75%`) of a target tab row; hover briefly over a collapsed branch to auto-expand |
| Drag to pick gap depth | Drag between branches and move pointer horizontally (`14px` per level) to adjust the insertion line depth |
| Batch operations | Multi-select tabs and open **Tab Tree** in the tab context menu |

---

## 🔖 Installation

### Recommended: install with Sine

[Sine](https://github.com/CosmoCreeper/Sine) is a mod and theme manager for Firefox-based browsers that handles installation, updates, and live preference toggling cleanly.

1. Install Sine using its [installation guide](https://github.com/CosmoCreeper/Sine).
2. In Sine Settings:
   - **Once listed in Sine Store**: search for **AI Tabs Tree** in the marketplace and click **Install**.
   - **Installing from GitHub URL**: enable **`sine.allow-unsafe-js`** (`Enable installing JS from unofficial sources`) in Sine Settings, paste `realSilasYang/AI-Tabs-Tree`, and install.
3. Restart the browser if prompted.

### Local / manual installation (Sine profile folder)

1. Open your Zen Browser profile `chrome/sine-mods/` folder.
2. Copy the runtime files (`theme.json`, `preferences.json`, `settings.html`, `styles/`, `icons/`, and `JS/`) into `chrome/sine-mods/tabs-tree` (or run `python -B scripts/sync_runtime.py` from the repository root).
3. Register `tabs-tree` in `mods.json` (or install via local Sine mod tools) and ensure Sine JS loading is enabled.

---

## ⚙️ Preference settings

Sine users can configure all options directly in **Settings → Sine Mods → AI Tabs Tree** (changes take effect immediately without restarting). Manual users can edit these preferences in `about:config`:

| Preference | Values | Description |
| --- | --- | --- |
| `sine.tabs-tree.maxDepth` | `"0"` Unlimited · `"2"` · `"4"` · `"6"` · `"8"` | Maximum branch indentation depth (`0` for unlimited). Default: `"4"`. |
| `sine.tabs-tree.virtualGroup` | `true` / `false` | Automatically create a virtual branch when opening 2+ tabs from the same Essentials or pinned tab. Default: `true`. |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` / `false` | Automatically close a virtual branch once all sub-tabs are closed or moved out. Default: `true`. |
| `sine.tabs-tree.dblclickToggle` | `true` / `false` | Double-click empty space on a branch tab row to toggle expand/collapse. Default: `true`. |
| `sine.tabs-tree.statusDot` | `true` / `false` | Show audio/blocked/attention indicator dots on collapsed branch icons. Default: `true`. |
| `sine.tabs-tree.restoreScrollPosition` | `true` / `false` | Restore the vertical tab bar scroll position from the previous session on window open. Default: `true`. |
| `sine.tabs-tree.toolbarShowTabBack` · `toolbarShowTabForward` | `true` / `false` | Individually show or hide the Previous / Next Visited Tab history buttons in the browser toolbar. Default: `true`. |
| `sine.tabs-tree.treeStandaloneOrder` | `"mixed"` · `"trees-first"` · `"standalone-first"` | Control vertical placement between tab trees and standalone tabs during AI Organize and tree-preserving Sort Tabs (`Mixed order`, `Tab trees at top`, or `Standalone tabs at top`). Default: `"mixed"`. |
| `sine.tabs-tree.viewCountWindow` · `autoSortByViewCount` | `"1h"` · `"1d"` · `"3d"` · `"7d"` / Boolean | Configure the visit-count time window (default `"7d"`) and optional live auto-promotion by visit count (default `false`). |
| `sine.tabs-tree.navigatorEnabled` | `true` / `false` | Show the outer-edge hover Tab Tree Navigator panel for the current workspace. Default: `true`. |
| `sine.tabs-tree.navigatorShowMore` · `navigatorShowTabBack` · `navigatorShowTabForward` · `navigatorShowAi` · `navigatorShowSortView` · `navigatorShowCollapse` · `navigatorShowExpand` · `navigatorShowClearWorkspace` · `navigatorShowLock` | `true` / `false` | Individually show or hide the More, Previous / Next Visited Tab, AI Organize, View / Sort, Collapse All, Expand All, Disband All Trees, and Lock buttons in the navigator top bar. Default: `true`. |
| `sine.tabs-tree.aiProvider` · `aiApiKey` · `aiBaseUrl` · `aiModel` · `aiPrompt` · `autoRenameTreeOnChange` | String / Boolean | Configure AI provider, API key, endpoint URL, model, custom prompt, and automatic tree renaming when contents change by over 30% (default: `true`). |
| `sine.tabs-tree.treeColor` | `"auto"` · `"yellow"` · `"blue"` · `"green"` · `"purple"` · `"red"` · `"cyan"` · `"pink"` · `"orange"` · `"indigo"` · `"lime"` · `"gray"` | Assign distinct colors per tree in a workspace (`"auto"`) or use a single uniform color. Default: `"auto"`. |
| `sine.tabs-tree.tintGuideLines` | `true` / `false` | Match sidebar tree guide lines to each tree's color (or neutral gray when disabled). Default: `true`. |
| `sine.tabs-tree.tintCollapsedCount` | `true` / `false` | Match sidebar and navigator count badge backgrounds to each tree's color. Default: `false`. |
| `sine.tabs-tree.showParentMarker` | `true` / `false` | Display an underline marker beneath branch tab icons even while expanded/collapsed. Default: `true`. |
| `sine.tabs-tree.parentMarkerScope` | `"top"` · `"all"` | Mark only top-level tree roots (`"top"`) or every branch in nested levels (`"all"`). Default: `"top"`. |
| `sine.tabs-tree.showCollapsedCount` | `true` / `false` | Show the branch tab count badge on collapsed branch rows. Default: `true`. |
| `sine.tabs-tree.includeParentInCount` | `true` / `false` | Include the branch tab itself in sidebar and navigator count badges. Default: `true`. |
| `sine.tabs-tree.showGuideLines` | `true` / `false` | Show connecting tree guide lines when the sidebar is expanded. Default: `true`. |
| `cmi-Switch-Icon-Package` | `0` off · `1` FluentUI · `2` ZenUI | Optional integration with [Context-Menu-Icons](https://github.com/Starry-AXQG/Context-Menu-Icons): hides submenu icons when `0` and matches ZenUI stroke weight when `2`. |

---

## 🌍 Localization

AI Tabs Tree ships with handcrafted translations for all **42 official Zen Browser languages**, switching dynamically whenever your browser UI language changes and falling back to Simplified Chinese (`zh-CN`) for unrecognized locales.

---

## 📦 Architecture

- `theme.json`: Standalone Sine Mod manifest (`supportsUnload: true`, Author Sheet runtime CSS injection).
- `preferences.json`: Sine configure-button entry placeholder redirecting to the standalone settings page.
- `settings.html` / `styles/settings.css` / `icons/favicon.svg`: Multi-route standalone settings UI, stylesheet, and brand icon.
- `JS/Tabs_Tree.uc.js`: Entry controller, lifecycle/hot-unload manager, Sine uninstall cleaner, SessionStore restore coordinator, scroll position persistence, and AI organizer orchestrator.
- `JS/tabs_tree/`: On-demand submodules loaded via `Services.scriptloader` (`i18n.js`, `constants.js`, `tree.js`, `renderer.js`, `store.js`, `dnd.js`, `history.js`, `navigator.js`, `ui.js`, `ai.js`, `settings.js`, `theme-init.js`).

---

## Compatibility

AI Tabs Tree is built specifically for **Zen Browser**'s vertical tabs sidebar (`zen` fork). It runs alongside native Zen Workspaces, Essentials, Glance previews, Compact mode, and Split Views.

## License

See [LICENSE](LICENSE).

## Star History

<a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&type=Date" />
  </picture>
</a>
