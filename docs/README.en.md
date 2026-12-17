<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="AI Tabs Tree logo">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <strong>English</strong> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Turn Zen Browser's vertical sidebar into a clean, collapsible tab tree with auto-nesting, an outer-edge navigator, AI organization, and native 42-language localization</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.3-faad14?style=flat-square" alt="Latest version"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="License"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser platform"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod support"></a>
    <a href="#8-settings-reference"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 built-in languages"></a>
  </p>

  <p>
    <a href="#interface--demo">Interface &amp; Demo</a> ·
    <a href="#user-guide">User Guide</a> ·
    <a href="#developer-guide">Developer Guide</a> ·
    <a href="#support-the-project">Support</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Report an Issue</a>
  </p>
</div>

AI Tabs Tree is a lightweight hierarchical tab manager built specifically for Zen Browser's vertical sidebar. Links opened from an active page or Glance preview automatically nest beneath their source tab with rounded 2px guide lines, branch indicator bars, and capsule count badges; gliding your pointer to the outer sidebar edge summons the Tab Tree Navigator with single-line hover previews of every nested layer. Built-in AI groups scattered tabs into semantic, color-coded virtual branches, dynamically renames branches when over 30% of their tabs change, and prioritizes your newest and most-visited pages up top—backed by SessionStore multi-generation undo-close recovery, Split View sync, corner toast guardrails, and zero-residue hot unload.

# Interface & Demo

[![AI Tabs Tree navigator panel and nested tab hover preview](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

The vertical tab strip displays multi-level collapsible branches with per-tree guide lines and capsule count badges. Moving to the outer edge opens the Tab Tree Navigator, where hovering any branch previews its entire nested hierarchy without expanding collapsed rows, and clicking the **Tab Tree** heading opens the standalone settings page.

### 🎬 Demo Video

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/43493c01-cb5d-4b98-a06b-059c7d1fca67

<!-- tabs-tree-demo-video:end -->

---
**[User Guide](#user-guide)**<br>
[Installation and First Run](#1-installation-and-first-run) · [Shortcuts and Everyday Use](#2-shortcuts-and-everyday-use) · [Auto-Nesting, Drag Depth, and Guardrails](#3-auto-nesting-drag-depth-and-guardrails) · [Navigator Panel, Hover Previews, and Sort Tabs](#4-navigator-panel-hover-previews-and-sort-tabs)<br>
[Virtual Branches, Split View, and Batch Actions](#5-virtual-branches-split-view-and-batch-actions) · [AI Organization and Dynamic Renaming](#6-ai-organization-and-dynamic-renaming) · [Session Recovery, Scroll Restore, and Clean Uninstall](#7-session-recovery-scroll-restore-and-clean-uninstall) · [Settings Reference](#8-settings-reference)

**[Developer Guide](#developer-guide)**<br>
[Repository Layout and Runtime Boundary](#1-repository-layout-and-runtime-boundary) · [Lifecycle, On-Demand Submodules, and Hot Unload](#2-lifecycle-on-demand-submodules-and-hot-unload) · [Tree Model, Multi-Generation Restore, and Split View](#3-tree-model-multi-generation-restore-and-split-view)<br>
[AI Orchestration, Ordering Rules, and 42-Locale Architecture](#4-ai-orchestration-ordering-rules-and-42-locale-architecture) · [Bilingual 4K Demo Pipeline and Release Workflow](#5-bilingual-4k-demo-pipeline-and-release-workflow)

# Support the project

If AI Tabs Tree has saved you time organizing research and navigating dense tab workspaces in Zen Browser, you can support the author using either QR code below. Choose how you'd like to help:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="WeChat Pay donation QR code">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Alipay donation QR code">
</p>

# User Guide

## 1. Installation and First Run

### 🔖 Install with Sine

[Sine](https://github.com/CosmoCreeper/Sine) is a community mod manager for Firefox-based browsers supporting one-click installation, live reloading, and clean updates:

1. Install Sine in Zen Browser following the [Sine installation guide](https://github.com/CosmoCreeper/Sine).
2. Open **Settings → Sine Mods**:
   - **From Sine Store**: search for **AI Tabs Tree** in the marketplace and click **Install**.
   - **From GitHub URL**: enable **`sine.allow-unsafe-js`** (*Enable installing JS from unofficial sources*) in Sine Settings, paste `realSilasYang/AI-Tabs-Tree`, and click Install (archive filtering ensures Sine downloads only the `< 1 MB` runtime bundle).
3. The mod activates immediately without restarting. Click the **Tab Tree** heading in the navigator panel (or the gear icon in Sine Mods) to open the standalone multi-route settings page (`chrome://sine/content/tabs-tree/settings.html`).

## 2. Shortcuts and Everyday Use

### ⌨️ Default Keyboard Shortcuts

Every shortcut can be customized or reset to default in the **Shortcuts** tab of the standalone settings page:

| Key | Context | Action |
| --- | --- | --- |
| `Alt+Shift+→` | Active tab | Nest under the sibling tab directly above |
| `Alt+Shift+←` | Active tab | Promote the current branch up one level |
| `Alt+Shift+↑` | Nested tab | Focus and switch to the parent branch tab |
| `Alt+Shift+↓` | Branch tab | Toggle branch collapse / expand |
| `Alt+↑` | Window | Go back to the previously visited tab (matches the `↑` toolbar / navigator button) |
| `Alt+↓` | Window | Go forward to the next visited tab (matches the `↓` toolbar / navigator button) |
| `Alt+A` | Window | Open or close the Tab Tree Navigator for the current workspace |

### 🖱️ Collapsing Branches and Tab Visit History

- **One-click collapse & activity dots**: Hover a branch favicon and click the twisty arrow (or click the count badge in Zen Compact sidebar mode), or double-click empty space on a branch row to fold or unfold its subtree. Collapsed rows show a capsule count badge that swaps to the close button on hover, plus status dots whenever a hidden sub-tab plays audio, blocks autoplay, or requests attention.
- **Visited-tab history**: Left-click the `↑` / `↓` buttons in the browser toolbar or navigator top bar to step backward and forward through your actual tab visit order; **right-click or pull down** on either button to open the full recent-tab history menu.

## 3. Auto-Nesting, Drag Depth, and Guardrails

| Goal | How It Works |
| --- | --- |
| Automatic nesting from links | Opening a link from the current page or a Zen Glance preview automatically indents the new tab beneath its opener (default cap: **4 levels**, configurable to unlimited or `2 / 4 / 6 / 8` levels). New blank or address-bar tabs stay top-level |
| Drag into a branch | Drag a tab or subtree onto the middle (`25%–75%`) of a target tab row; hovering briefly over a collapsed branch temporarily expands it for precise placement |
| Choose exact insertion depth | Drag into the gap between branches and **move horizontally** (`14px` per level) to shift the insertion guide line to the exact target depth |
| Move entire subtrees together | Dragging a parent branch (expanded or collapsed) moves all of its nested descendants together while preserving hierarchy |
| Invalid-action guardrails | Dropping a branch into itself or its own sub-tabs, nesting pinned/Essentials tabs, crossing workspaces, or exceeding max depth is cleanly rejected without altering tab order, accompanied by a subtle toast at the bottom-right corner of the webpage |

## 4. Navigator Panel, Hover Previews, and Sort Tabs

### 🧭 Outer-Edge Summon and Non-Wrapping Hover Preview

- **Glide to the edge**: Move your pointer to the outer edge of the vertical tab bar (automatically adapting to left- or right-side sidebars) to summon the Tab Tree Navigator; glide back to the webpage and it tucks away automatically. Click the **Lock** icon to pin it open.
- **Single-line subtree preview**: Hover any branch row in the navigator to inspect a non-wrapping preview card showing the hovered branch at the top, a dashed divider, and every nested sub-tab with its domain—click any row to switch immediately.

### ⇅ Multi-Angle Viewing and "Sort tabs"

Click the **View / Sort** button in the navigator top bar (or open **Tab Tree → View / Sort tabs** in the tab context menu) to browse all workspace tabs across 6 dimensions (**Created newest/oldest, Last visited newest/oldest, Most/Least visited**):

- **Non-destructive view switching**: Inspect tabs by recency or visit frequency inside the navigator without altering your sidebar order.
- **Reordering workspace tabs**: Click **Sort** to open the **Sort tabs** confirmation modal with two modes:
  1. **Keep tree structure**: Sorts whole tab trees as units using aggregated subtree metrics, reorders siblings within each parent branch, and honors your configured `Mixed order / Tab trees at top / Standalone tabs at top` placement rule;
  2. **Disband trees and sort**: Flattens all branches in the current workspace and sorts every tab into one linear list.

## 5. Virtual Branches, Split View, and Batch Actions

- **Virtual Branches**: Opening a 2nd regular tab from the same Essentials or pinned tab in the same workspace automatically creates an always-loaded, undiscardable virtual branch tab. Selecting a virtual branch displays an interactive **Zen-style tree overview card** for one-click tab switching; custom titles/icons and manual creation via the context menu are supported, and empty virtual branches close automatically by default.
- **Zen Split View sync**: Treats Zen Split View groups as unified tree nodes; closing one pane smoothly hands parent and child relationships over to the remaining pane without breaking the branch.
- **Batch actions, per-tree colors, and hierarchical bookmarking**: Multi-select tabs (`Ctrl` / `Shift` + click) and open **Tab Tree** in the tab context menu to batch-nest, promote, detach, wrap in a virtual branch, AI-organize, collapse/expand, or close subtrees; pick individual colors per tree or bookmark entire trees while preserving nested branches as bookmark subfolders.

## 6. AI Organization and Dynamic Renaming

### ✨ Semantic Grouping and Recency/Frequency Ordering

In the **AI Organize** route of the standalone settings page, built-in presets cover **DeepSeek, OpenAI, Claude (Anthropic), Gemini, OpenRouter, Grok (xAI), Qwen, GLM, Kimi (Moonshot), Doubao, SiliconFlow, and local Ollama**, alongside custom OpenAI-compatible endpoints (switching providers preserves saved API keys, with one-click **⚡ Test connection**).

Click **✨ AI Organize** in the navigator top bar (or right-click a branch to reorganize / rename):

1. **Context-aware grouping**: Extracts tab titles, hosts, and page summaries to organize scattered tabs into color-coded virtual branches and nested subtrees with concise topic names.
2. **Newest & most-visited priority**: Post-grouping order prioritizes **newest creation time** and **highest visit count** first, placing active research branches right at the top while honoring `Mixed order (Default)`, `Tab trees at top`, or `Standalone tabs at top`.
3. **Auto-rename on >30% content change**: Enabled by default; whenever tabs added, closed, or navigated inside an AI/virtual tree exceed **30%**, AI automatically refreshes the branch name to match its current topic.
4. **Native-grade prompts for all 42 languages**: Every supported locale ships with an authentic, native-speaker AI system prompt (zero English fallback for non-English locales), editable anytime with one-click restore.

## 7. Session Recovery, Scroll Restore, and Clean Uninstall

- **Multi-generation undo-close recovery**: When a nested tab is closed and restored via `Ctrl+Shift+T` (or across session restarts), the mod persists the full **multi-generation ancestor ID chain and sibling anchors** in `SessionStore`—even if the direct parent tab was also closed, the restored tab automatically walks up the chain to rejoin its nearest surviving ancestor at the right position.
- **Sidebar scroll position restore**: Restores the vertical tab bar's exact scroll offset when reopening browser windows.
- **Hot unload & zero-residue uninstall**: Implements `supportsUnload: true` and `window.addUnloadListener`. Disabling or hot-reloading cleanly removes injected Author Sheets and DOM elements; uninstalling via Sine scrubs all `tt-*` attributes, `SessionStore` keys, `sine.tabs-tree.*` preferences, and virtual branch tabs without requiring a restart.

## 8. Settings Reference

All options in **Settings → Sine Mods → AI Tabs Tree** (or via the **Tab Tree** heading in the navigator) take effect immediately and map to `about:config` preferences:

| Preference | Default | Description |
| --- | --- | --- |
| `sine.tabs-tree.language` | `"auto"` | UI and built-in AI prompt language (`"auto"` follows browser, or choose any of **42 languages**) |
| `sine.tabs-tree.themeType` | `"auto"` | Standalone settings theme (`"auto"` / `"dark"` / `"light"`, applied synchronously before first paint) |
| `sine.tabs-tree.maxDepth` | `"4"` | Maximum branch indentation depth (`"0"` unlimited · `"2"` · `"4"` · `"6"` · `"8"`) |
| `sine.tabs-tree.virtualGroup` | `true` | Auto-create a virtual branch when opening a 2nd regular tab from the same Essentials or pinned tab |
| `sine.tabs-tree.virtualDestroyOnEmpty` | `true` | Auto-close a virtual branch once its last sub-tab is closed or moved out |
| `sine.tabs-tree.dblclickToggle` | `true` | Double-click empty space on a branch row to toggle expand / collapse |
| `sine.tabs-tree.hoverAutoExpand` | `false` | Temporarily expand collapsed branches on hover and collapse back when the pointer leaves (mutually exclusive with Hover Tree Preview) |
| `sine.tabs-tree.hoverPreview` | `true` | Pop up a floating tree preview tooltip with clickable child tabs when hovering a collapsed branch instead of expanding in the sidebar |
| `sine.tabs-tree.statusDot` | `true` | Show audio / blocked / attention indicator dots on collapsed branch icons |
| `sine.tabs-tree.restoreScrollPosition` | `true` | Restore the vertical tab bar scroll position from the previous session |
| `sine.tabs-tree.treeStandaloneOrder` | `"mixed"` | Placement between tab trees and standalone tabs during AI Organize and Sort Tabs (`"mixed"` / `"trees-first"` / `"standalone-first"`) |
| `sine.tabs-tree.viewCountWindow` · `autoSortByViewCount` | `"7d"` / `false` | Visit-count window (`"1h"` · `"1d"` · `"3d"` · `"7d"`) and optional live promotion by visit count |
| `sine.tabs-tree.toolbarShowTabBack` · `toolbarShowTabForward` | `true` | Show or hide the Previous / Next Visited Tab buttons in the browser toolbar |
| `sine.tabs-tree.toolbarShowNavigatorToggle` | `false` | Optionally show a customizable Navigation Panel toggle button in the toolbar (ideal in Compact Mode) |
| `sine.tabs-tree.navigatorEnabled` | `true` | Enable the outer-edge hover Tab Tree Navigator panel |
| `sine.tabs-tree.navigatorShow*` | `true` | Individually toggle More, History Back/Forward, AI Organize, View/Sort, Collapse All, Expand All, Disband All, and Lock in the navigator top bar |
| `sine.tabs-tree.menuShowTreeColor` · `menuShowBookmarkTree` | `true` | Show **Tree Color** and **Bookmark Tree** (preserving nested branches as subfolders) in the **Colors & Bookmarks** context menu group |
| `sine.tabs-tree.treeColor` | `"auto"` | Per-tree automatic colors (`"auto"`) or a uniform theme color; per-tree custom colors override this setting |
| `sine.tabs-tree.tintGuideLines` · `tintCollapsedCount` | `true` / `false` | Tint sidebar guide lines or count badges with each tree's color |
| `sine.tabs-tree.showParentMarker` · `parentMarkerScope` | `true` / `"top"` | Show branch underline indicator bars on root tabs only (`"top"`) or all branches (`"all"`) |
| `sine.tabs-tree.showCollapsedCount` · `includeParentInCount` | `true` / `true` | Show collapsed count badges and choose whether the parent tab itself is included |
| `sine.tabs-tree.showGuideLines` | `true` | Render 2px rounded connecting tree guide lines when the sidebar is expanded |
| `sine.tabs-tree.aiProvider` · `aiBaseUrl` · `aiApiKey` · `aiModel` · `aiPrompt` | Preset | AI provider, endpoint URL, API key, model ID, and custom system prompt |
| `sine.tabs-tree.autoRenameTreeOnChange` | `true` | Automatically rename AI/virtual branches when over 30% of their tabs change |

# Developer Guide

## 1. Repository Layout and Runtime Boundary

```text
tabs-tree/
├─ JS/
│  ├─ Tabs_Tree.uc.js               Sole .uc.js entrypoint exposed to Sine & lifecycle coordinator
│  └─ tabs_tree/                    On-demand internal submodules (never suffixed with .uc.js)
│     ├─ i18n.js                    42 official Zen locales + 42 native-speaker AI system prompts
│     ├─ constants.js               DOM attributes, prefs, Author Sheet CSS, virtual branch card URI
│     ├─ tree.js                    Pure hierarchy queries, depth math, and subtree traversal
│     ├─ renderer.js                Indentation, rounded guide lines, count badges, branch markers
│     ├─ store.js                   SessionStore node IDs, ancestor chains, and cross-window sync
│     ├─ dnd.js                     Row-center nesting, horizontal gap depth picker, drop guards
│     ├─ history.js                 Visited-tab history stack and windowed visit-frequency tracker
│     ├─ navigator.js               Outer-edge navigator, single-line hover preview, Sort Tabs modal
│     ├─ ui.js                      Tab context menu, native menu patches, hotkeys, bottom-right toast
│     ├─ ai.js                      Multi-provider AI semantic organizer & >30% dynamic auto-renaming
│     ├─ theme-init.js              Zero-FOUC synchronous theme initializer for settings.html
│     └─ settings.js                Multi-route standalone settings UI & 42-language switcher
├─ styles/settings.css              Standalone settings responsive light/dark stylesheet
├─ icons/favicon.svg                Official vector icon
├─ docs/                            12 localized READMEs, hero logo, and donation QR codes
├─ scripts/                         Atomic runtime sync tool & Git hook installer
├─ .demo/                           Headless Zen (Gecko) + FFmpeg bilingual 4K 60fps demo pipeline
├─ settings.html                    Standalone settings page (chrome://sine/content/tabs-tree/settings.html)
├─ theme.json / preferences.json    Sine mod manifest & configure-button placeholder
├─ .gitattributes                   LF normalization & export-ignore rules for <1 MB Sine archive installs
└─ README.md / AGENTS.md / LICENSE  Default Chinese README, engineering guide, and MIT license
```

`.gitattributes` marks `/.demo`, `/docs`, `/scripts`, `/AGENTS.md`, `/README.md`, `/LICENSE`, and `/.git*` as `export-ignore`, ensuring GitHub displays all 13 localized guides and 4K demos while Sine's `codeload.github.com` archive downloads **only the 18 runtime files (~558 KB)**. During development, `python -B scripts/sync_runtime.py` mirrors runtime edits atomically into `<ZenProfile>/chrome/sine-mods/tabs-tree`.

## 2. Lifecycle, On-Demand Submodules, and Hot Unload

`JS/Tabs_Tree.uc.js` registers a `window.addUnloadListener` hook, loads `JS/tabs_tree/*.js` via `Services.scriptloader.loadSubScriptWithOptions` using a self-cleaning `globalThis.__tabsTreeModFactory` closure (zero global namespace pollution), and injects runtime styles as an `AUTHOR_SHEET` via `windowUtils.loadSheet` so disabling or removing the mod unloads cleanly at runtime without a browser restart.

## 3. Tree Model, Multi-Generation Restore, and Split View

Each tab node carries a persistent identity in `SessionStore` alongside its full `ancestorIds` chain and sibling anchors, allowing `SSTabRestoring` (`Ctrl+Shift+T`) to reconnect restored tabs to their original parent or nearest surviving ancestor across multiple generations. Zen Split View groups map to single logical tree nodes via `nodeOf` / `leadOf`, handing off tree relationships seamlessly when a pane closes.

## 4. AI Orchestration, Ordering Rules, and 42-Locale Architecture

`ai.js` supports OpenAI-compatible endpoints and major cloud/local presets with abortable requests and pre-apply liveness checks. Post-grouping sort order ranks branches by **newest creation time** and **highest visit count**, honoring `sine.tabs-tree.treeStandaloneOrder` across both AI Organize and tree-preserving Sort Tabs. `i18n.js` covers all 42 official Zen Browser locales with native-grade UI strings and AI prompts (falling back to `zh-CN` for unknown tags).

## 5. Bilingual 4K Demo Pipeline and Release Workflow

```powershell
# 1. Mirror runtime files into the active Zen Browser profile and verify 100% SHA-256 parity
python -B scripts/sync_runtime.py
python -B scripts/sync_runtime.py --check

# 2. Run bilingual (zh-CN & en-US) 4K keyframe proof checks (70 automated geometry & locale assertions)
python -B .demo/code/render.py --proof "$env:TEMP/tabs-tree-demo-proof"

# 3. Render full bilingual 4K preview images and 45s 4K 60fps demo videos
python -B .demo/code/render.py

# 4. Sync playable GitHub user-attachments video URLs across Chinese and international READMEs
python -B .demo/code/render.py --urls-only `
  --video-url-zh "https://github.com/user-attachments/assets/<zh-CN-uuid>" `
  --video-url-en "https://github.com/user-attachments/assets/<en-US-uuid>"
```

See [AGENTS.md](../AGENTS.md) and [.demo/README.md](../.demo/README.md) for detailed engineering rules and Gecko rendering notes. Released under the [MIT License](../LICENSE).

# Star History

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History Chart">
    </picture>
  </a>
</div>
