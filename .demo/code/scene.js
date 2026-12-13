"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const LOCALE_TAG = typeof demoLocale === "string" && demoLocale.toLowerCase().startsWith("en") ? "en-US" : "zh-CN";
const IS_EN = LOCALE_TAG === "en-US";
document.documentElement.lang = LOCALE_TAG;

const DEMO_TEXT = IS_EN
    ? {
          brand: "AI Tabs Tree",
          openingTagline: "Every tab, clearly connected.",
          closingTagline: "Effortlessly organized, always.",
          workspaceName: "Main Workspace",
          settingsFallbackTitle: "AI Tabs Tree · Settings",
          bookmarkFolders: ["Dev Tools", "Portals", "Research", "Resources", "Bookmarklets", "Browser"],
          virtualBranches: {
              perf: "Web Performance & Core Vitals",
              css: "CSS Layout & Modern Grid",
              arch: "State & Cross-Tab Sync",
          },
          supers: {
              b01: {
                  title: "Open a link, and it nests right below",
                  sub: "Links opened from the current page automatically indent underneath it.",
                  left: 536,
                  top: 266,
              },
              b02: {
                  title: "One click collapses the whole branch",
                  sub: "Click the arrow beside a tab icon to fold sub-tabs into a clean count badge.",
                  left: 536,
                  top: 282,
              },
              b03: {
                  title: "Glide to the edge for the full picture",
                  sub: "Move to the outer edge of the tab bar to summon every branch at a glance.",
                  left: 546,
                  top: 282,
              },
              b04: {
                  title: "Hover to inspect every nested layer",
                  sub: "Preview the entire branch hierarchy on hover—without expanding a thing.",
                  left: 580,
                  top: 278,
              },
              b05: {
                  title: "Back to reading, and it steps aside",
                  sub: "Move your pointer back to the webpage and the panel tucks away on its own.",
                  left: 530,
                  top: 286,
              },
              b06: {
                  title: "Browse by recency or visit frequency",
                  sub: "Pin the panel open to view all tabs by creation time, last visit, or views.",
                  left: 540,
                  top: 282,
              },
              b07: {
                  title: "Sort tabs while keeping trees intact",
                  sub: "Reorder whole branches together—or flatten everything into one clean list.",
                  left: 540,
                  top: 282,
              },
              b08: {
                  title: "Expand every branch in a single click",
                  sub: "Switch back to tree view and unfold all collapsed branches at once.",
                  left: 540,
                  top: 282,
              },
              b09: {
                  title: "AI organizes clutter into clean branches",
                  sub: "Groups and names tabs by topic, prioritizing newest and most-visited pages.",
                  left: 530,
                  top: 152,
              },
              b10: {
                  title: "Every page in the branch, one click away",
                  sub: "Virtual branches summarize nested tabs in a tree card for instant switching.",
                  left: 548,
                  top: 106,
              },
              b11: {
                  title: "Built-in guardrails protect your tree",
                  sub: "Drop a branch onto its own sub-tab by mistake, and a corner toast steps in.",
                  left: 616,
                  top: 282,
              },
              b12: {
                  surface: "plinth",
                  title: "Click the heading to open Settings",
                  sub: "Appearance, panels, AI, and shortcuts—all brought together in one place.",
                  left: 32,
                  bottom: 18,
              },
              b13: {
                  surface: "plinth",
                  title: "Flexible ordering, tailored to your flow",
                  sub: "Mix tab trees with standalone tabs, or pin either group cleanly at the top.",
                  left: 32,
                  bottom: 18,
              },
              b14: {
                  surface: "plinth",
                  title: "Cloud or local AI, with dynamic renaming",
                  sub: "Works with popular models and renames branches when over 30% of tabs change.",
                  left: 32,
                  bottom: 16,
              },
              b15: {
                  surface: "plinth",
                  title: "42 languages, crafted for native fluency",
                  sub: "Full native-grade UI and AI prompts across 42 languages, switching live.",
                  left: 32,
                  bottom: 16,
              },
          },
      }
    : {
          brand: "标签树",
          openingTagline: "再多网页，也脉络分明。",
          closingTagline: "井然有序，始终如一。",
          workspaceName: "主工作区",
          settingsFallbackTitle: "标签树 · 设置",
          bookmarkFolders: null,
          virtualBranches: {
              perf: "Web 性能与核心指标",
              css: "CSS 布局与现代网格",
              arch: "前端状态与跨页同步",
          },
          supers: {
              b01: {
                  title: "点开新网页，自动归入下一级",
                  sub: "顺着当前页面打开的链接，会自然缩进在它下方，来龙去脉一眼看清。",
                  left: 536,
                  top: 266,
              },
              b02: {
                  title: "轻轻一点，整组收起",
                  sub: "点一下图标旁的小箭头即可折叠下级网页，右侧数字清楚显示组内总数。",
                  left: 536,
                  top: 282,
              },
              b03: {
                  title: "贴近边缘，全局目录即刻浮现",
                  sub: "鼠标移到标签栏外侧，就能呼出导航面板，快速浏览所有分支。",
                  left: 546,
                  top: 282,
              },
              b04: {
                  title: "悬停一下，看清每层细节",
                  sub: "不用展开折叠的分支，悬停就能预览完整的下级网页结构。",
                  left: 620,
                  top: 278,
              },
              b05: {
                  title: "回到正文，悄然收起",
                  sub: "鼠标移回网页区域，面板便自动隐去，不打扰阅读。",
                  left: 530,
                  top: 286,
              },
              b06: {
                  title: "按时间或热度，换个角度找网页",
                  sub: "锁住面板让它常驻，随时按创建时间、最近访问或浏览次数查看全部标签页。",
                  left: 546,
                  top: 282,
              },
              b07: {
                  title: "一键重排，依然保留树结构",
                  sub: "既能保持原有的上下级关系整棵排序，也能打散后统一排列。",
                  left: 546,
                  top: 282,
              },
              b08: {
                  title: "成组收放，一步到位",
                  sub: "切回树形目录，点一下就能把所有折叠的分支同时展开。",
                  left: 546,
                  top: 282,
              },
              b09: {
                  title: "AI 智能整理，杂乱瞬间归位",
                  sub: "自动按主题归类命名，并把最新打开、最常浏览的网页排在前面。",
                  left: 536,
                  top: 152,
              },
              b10: {
                  title: "整组总览，一点直达",
                  sub: "虚拟分支以清晰的树状卡片汇总组内网页，点击任意一项就能立刻切换。",
                  left: 560,
                  top: 106,
              },
              b11: {
                  title: "误拖也不怕，结构稳稳护住",
                  sub: "不小心把上级分支拖进自己的子网页时，会自动拦下并在右下角温和提醒。",
                  left: 586,
                  top: 282,
              },
              b12: {
                  surface: "plinth",
                  title: "轻点标题，直达设置",
                  sub: "外观、面板、AI 与快捷键，所有偏好集中在一处调整。",
                  left: 44,
                  bottom: 28,
              },
              b13: {
                  surface: "plinth",
                  title: "排列顺序，随你习惯",
                  sub: "标签树与独立标签页可混合排列，也可固定将其中一类置顶。",
                  left: 44,
                  bottom: 28,
              },
              b14: {
                  surface: "plinth",
                  title: "主流模型即插即用，名称随内容自动更新",
                  sub: "支持云端与本地模型；组内网页变化超过 30% 时，自动换上更贴切的新名字。",
                  left: 44,
                  bottom: 28,
              },
              b15: {
                  surface: "plinth",
                  title: "42 种语言，地道母语体验",
                  sub: "界面与内置 AI 提示词全面覆盖 42 种语言，随时自由切换。",
                  left: 44,
                  bottom: 28,
              },
          },
      };
document.title = DEMO_TEXT.brand;
const SETTINGS_FAVICON_DATA_URI =
    "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23faad14%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M21%2012h-8%22%2F%3E%3Cpath%20d%3D%22M21%206H8%22%2F%3E%3Cpath%20d%3D%22M21%2018h-8%22%2F%3E%3Cpath%20d%3D%22M3%206v4c0%201.1.9%202%202%202h3%22%2F%3E%3Cpath%20d%3D%22M3%2010v6c0%201.1.9%202%202%202h3%22%2F%3E%3C%2Fsvg%3E";

// The navigator snaps its edge to device pixels. In the recording those are the canvas pixels.
Object.defineProperty(window, "devicePixelRatio", { value: demoScale });

// Deterministic timeline timers & rAF so navigator.js / ui.js callbacks always run at unscaled 1.0x layout.
let at = 0;
let nextSyntheticTimerId = 1;
const syntheticTimers = new Map();
window.setTimeout = (fn, delay = 0, ...args) => {
    const id = nextSyntheticTimerId++;
    syntheticTimers.set(id, {
        due: at * 1000 + Math.max(0, Number(delay) || 0),
        fn,
        args,
    });
    return id;
};
window.clearTimeout = (id) => {
    syntheticTimers.delete(id);
};
let nextSyntheticRafId = 1;
let syntheticRafQueue = new Map();
window.requestAnimationFrame = (fn) => {
    const id = nextSyntheticRafId++;
    syntheticRafQueue.set(id, fn);
    return id;
};
window.cancelAnimationFrame = (id) => {
    syntheticRafQueue.delete(id);
};
function flushSyntheticRaf() {
    if (!syntheticRafQueue.size) return;
    const batch = syntheticRafQueue;
    syntheticRafQueue = new Map();
    const ts = at * 1000;
    for (const fn of batch.values()) {
        if (typeof fn === "function") fn(ts);
    }
}
function flushSyntheticTimers() {
    const nowMs = at * 1000 + 0.05;
    let guard = 0;
    while (guard++ < 128) {
        let pickId = null;
        let earliest = Infinity;
        for (const [id, entry] of syntheticTimers) {
            if (entry.due <= nowMs && entry.due < earliest) {
                earliest = entry.due;
                pickId = id;
            }
        }
        if (pickId === null) break;
        const entry = syntheticTimers.get(pickId);
        syntheticTimers.delete(pickId);
        if (typeof entry.fn === "function") {
            entry.fn(...entry.args);
        }
    }
    flushSyntheticRaf();
}

function chromeButton(id, source = profileChrome.icons[id]) {
    const button = document.createElement("span");
    button.className = "toolbar-button";
    button.id = id;
    const icon = document.createElement("span");
    icon.className = "toolbar-icon";
    const useMask =
        source.startsWith("chrome:") ||
        id === "reopen-tabs_yxl_com-browser-action" ||
        id === "tt-tab-back-button" ||
        id === "tt-tab-forward-button";
    if (useMask) {
        icon.style.maskImage = `url("${source}")`;
        icon.classList.add("native-icon");
    } else {
        const image = document.createElement("img");
        image.src = source;
        image.alt = "";
        icon.append(image);
    }
    button.append(icon);
    return button;
}

const topBar = $("#zen-sidebar-top-buttons");
for (const id of profileChrome.top) {
    if (id.startsWith("customizableui-special-spring")) {
        const spring = document.createElement("span");
        spring.className = "toolbar-spring";
        topBar.append(spring);
    } else if (profileChrome.icons[id]) {
        topBar.append(chromeButton(id));
    }
}
const navBar = $("#nav-bar");
for (const id of [...profileChrome.nav, "nav-bar-overflow-button", "PanelUI-menu-button"]) {
    if (id.startsWith("customizableui-special-spring")) {
        const spring = document.createElement("span");
        spring.className = "toolbar-spring";
        navBar.append(spring);
    } else if (profileChrome.icons[id]) {
        navBar.append(chromeButton(id));
    }
}
if (profileChrome.icons["copy-url"]) {
    $("#page-action-buttons").append(chromeButton("copy-url"));
}
if (profileChrome.icons["zen-site-data-icon-button"]) {
    $("#page-action-buttons").append(chromeButton("zen-site-data-icon-button"));
}
const switcher = document.createElement("span");
switcher.id = "zen-workspaces-button";
for (const emoji of profileChrome.spaces) {
    const item = document.createElement("span");
    item.textContent = emoji;
    switcher.append(item);
}
$("#zen-sidebar-foot-buttons").append(...profileChrome.foot.map(id =>
    id === switcher.id ? switcher : chromeButton(id)
));
$("#PersonalToolbar").hidden = !profileChrome.bookmarksVisible;
const bookmarkFolderTitles = DEMO_TEXT.bookmarkFolders || profileChrome.folders;
for (const title of bookmarkFolderTitles) {
    const folder = document.createElement("span");
    folder.className = "bookmark-item";
    folder.textContent = title;
    $("#PlacesToolbarItems").append(folder);
}
document.documentElement.style.setProperty("--workspace-grain", profileChrome.grain);

const pref = new Map([
    ["intl.locale.requested", LOCALE_TAG],
    ["sine.tabs-tree.language", IS_EN ? "en-US" : "auto"],
    ["sine.tabs-tree.tintCollapsedCount", true],
    ["sine.tabs-tree.showParentMarker", true],
    ["sine.tabs-tree.parentMarkerScope", "top"],
    ["sine.tabs-tree.navigatorShowSortView", true],
    ["sine.tabs-tree.navigatorShowTabBack", false],
    ["sine.tabs-tree.navigatorShowTabForward", false],
    ["sine.tabs-tree.navigatorMoreShowTabBack", false],
    ["sine.tabs-tree.navigatorMoreShowTabForward", false],
    ["sine.tabs-tree.navSortViewMode", "created-desc"],
    ["sine.tabs-tree.treeStandaloneOrder", "mixed"],
    ["sine.tabs-tree.themeType", "dark"],
]);
const services = {
    io: Services.io,
    locale: { appLocaleAsBCP47: LOCALE_TAG, appLocalesAsBCP47: [LOCALE_TAG] },
    wm: { getEnumerator: () => [window] },
    prefs: {
        getBoolPref: (key, fallback) => (pref.has(key) ? Boolean(pref.get(key)) : fallback),
        getStringPref: (key, fallback) => (pref.has(key) ? String(pref.get(key)) : fallback),
        getIntPref: (key, fallback) => (pref.has(key) ? Number(pref.get(key)) : fallback),
        setStringPref: (key, value) => pref.set(key, String(value)),
        setBoolPref: (key, value) => pref.set(key, Boolean(value)),
        addObserver() {},
        removeObserver() {},
    },
};
const tabStrip = $("#tabbrowser-tabs");
window.gBrowser = {
    tabContainer: tabStrip,
    isTab: el => Boolean(el?.matches?.(".tabbrowser-tab")),
    isTabGroup: () => false,
    moveTabsAfter(nodes, target) {
        for (const node of [...nodes].reverse()) target.after(node);
    },
    moveTabsBefore(nodes, target) {
        for (const node of nodes) target.before(node);
    },
    selectedBrowser: $("#page"),
    selectedTab: null,
};
const load = (file, deps) => {
    Services.scriptloader.loadSubScriptWithOptions("chrome://ttmod/content/" + file, { target: window });
    const factory = window.__tabsTreeModFactory || globalThis.__tabsTreeModFactory;
    const result = factory(deps);
    delete window.__tabsTreeModFactory;
    delete globalThis.__tabsTreeModFactory;
    return result;
};
const i18n = load("i18n.js", { Services: services });
const C = load("constants.js", { SCRIPT_NAME: "Tabs_Tree", Services: services, document, i18n });
window.windowUtils.loadSheet(C.STYLE_URI, window.windowUtils.AUTHOR_SHEET);
const deps = { C, Services: services, document, window, gBrowser };
const Tree = load("tree.js", deps);
const Renderer = load("renderer.js", deps);
const createNavigator = load("navigator.js", deps);
const { createNoticeToast } = load("ui.js", deps);
const tree = new Tree();
const renderer = new Renderer(tree);
const noticeToast = createNoticeToast();

const DEMO_NOW = new Date(2026, 11, 8, 15, 30, 0).getTime();
const MIN = 60_000;

// Rich multi-level hierarchy (up to 4 levels: depth 0 -> 1 -> 2 -> 3) + standalone tab
const sample = IS_EN
    ? [
          ["perf-root", "Web Performance Engineering", "github.com", "W", "#2c539c", null, 18, 10],
          ["vitals", "Core Web Vitals", "web.dev", "V", "#3264aa", "perf-root", 14, 12],
          ["inp", "Interaction Latency & INP", "web.dev", "I", "#315b8a", "vitals", 6, 9],
          ["scheduler", "Long Tasks & Scheduler.yield()", "developer.mozilla.org", "S", "#3b6ea5", "inp", 1, 7],
          ["lcp", "LCP Resource Priority Tuning", "web.dev", "L", "#2f5f98", "vitals", 9, 6],
          ["timing", "Performance Timeline API", "developer.mozilla.org", "M", "#422e75", "perf-root", 16, 5],

          ["css-root", "Modern CSS Layout", "developer.mozilla.org", "C", "#5e4785", null, 42, 7],
          ["grid-hub", "CSS Grid & Anchor Positioning", "developer.mozilla.org", "G", "#7854a0", "css-root", 36, 6],
          ["subgrid", "Subgrid Nested Alignment Guide", "developer.mozilla.org", "U", "#6c4b94", "grid-hub", 32, 5],
          ["container-q", "Container Queries & Fluid Type", "web.dev", "Q", "#375e80", "css-root", 39, 4],

          ["arch-root", "Frontend State Architecture", "github.com", "A", "#81573c", null, 75, 4],
          ["signals", "Fine-Grained Reactive Signals", "github.com", "R", "#72524a", "arch-root", 68, 3],
          ["broadcast", "Cross-Tab State Sync Strategy", "developer.mozilla.org", "B", "#5c4a44", "arch-root", 64, 2],

          ["draft", "Accessibility Audit Checklist", "web.dev", "✓", "#386655", null, 2, 9],

          ["selector", "CSS Selectors Reference", "developer.mozilla.org", "S", "#765494", null, 25, 4],
          ["cascade", "Cascade & Specificity Rules", "developer.mozilla.org", "C", "#5e477f", null, 21, 5],
      ]
    : [
          ["perf-root", "Web 性能工程", "github.com", "W", "#2c539c", null, 18, 10],
          ["vitals", "核心网页指标", "web.dev", "V", "#3264aa", "perf-root", 14, 12],
          ["inp", "交互延迟与 INP", "web.dev", "I", "#315b8a", "vitals", 6, 9],
          ["scheduler", "长任务拆分与 Scheduler.yield()", "developer.mozilla.org", "S", "#3b6ea5", "inp", 1, 7],
          ["lcp", "LCP 资源优先级调优", "web.dev", "L", "#2f5f98", "vitals", 9, 6],
          ["timing", "Performance Timeline API", "developer.mozilla.org", "M", "#422e75", "perf-root", 16, 5],

          ["css-root", "CSS 布局体系", "developer.mozilla.org", "C", "#5e4785", null, 42, 7],
          ["grid-hub", "现代网格与锚点定位", "developer.mozilla.org", "G", "#7854a0", "css-root", 36, 6],
          ["subgrid", "Subgrid 嵌套对齐指南", "developer.mozilla.org", "U", "#6c4b94", "grid-hub", 32, 5],
          ["container-q", "容器查询与响应式排版", "web.dev", "Q", "#375e80", "css-root", 39, 4],

          ["arch-root", "前端状态架构", "github.com", "A", "#81573c", null, 75, 4],
          ["signals", "响应式信号与细粒度更新", "github.com", "R", "#72524a", "arch-root", 68, 3],
          ["broadcast", "跨标签页状态同步策略", "developer.mozilla.org", "B", "#5c4a44", "arch-root", 64, 2],

          ["draft", "无障碍设计检查清单", "web.dev", "✓", "#386655", null, 2, 9],

          ["selector", "CSS 选择器索引", "developer.mozilla.org", "S", "#765494", null, 25, 4],
          ["cascade", "层叠与优先级规则", "developer.mozilla.org", "C", "#5e477f", null, 21, 5],
      ];

const placeholderLayouts = {
    inp: "stack",
    scheduler: "stack",
    "css-root": "cards",
    selector: "stack",
    draft: "cards",
};
const entries = new Map(sample.map(entry => [entry[0], entry]));
const tabs = new Map();
const tabMetrics = new Map();

const workspaceSection = document.createElement("div");
workspaceSection.className = C.SECTION_CLASS;
workspaceSection.setAttribute("zen-workspace-id", "1");
$("#zen-tabs-wrapper").append(workspaceSection);

const tabIcons = {
    "perf-root": "github",
    vitals: "zen-browser.app",
    inp: "zen-browser.app",
    lcp: "zen-browser.app",
    draft: "zen-browser.app",
    "container-q": "zen-browser.app",
    "arch-root": "github",
    signals: "github",
};

function iconKeyFor(id, host) {
    return tabIcons[id] ?? (profileChrome.favicons[host] ? host : "globe");
}

function faviconDataUriForTab(tab) {
    const customImg = tab.getAttribute("image") || "";
    if (customImg.startsWith("data:image/")) return customImg;
    const entry = entries.get(tab.id);
    const key = entry ? iconKeyFor(entry[0], entry[2]) : "globe";
    return profileChrome.faviconDataUris?.[key] || profileChrome.faviconDataUris?.globe || "";
}

let seqCounter = 1;
function addTab(entry, before = null) {
    const [id, label, host, , , parent, createdAgoMin = 20, viewCount = 1] = entry;
    const tab = document.createElement("div");
    tab.id = id;
    tab.className = "tabbrowser-tab";
    tab.label = label;
    tab.setAttribute("label", label);
    tab.closing = false;
    tab.pinned = false;
    tab.selected = false;
    tab.linkedBrowser = { currentURI: Services.io.newURI("https://" + host) };
    tab.innerHTML = '<div class="tab-stack"><div class="tab-background"></div><div class="tab-content"><div class="tab-icon-stack"><img class="tab-icon-image" fadein="true"></div><div class="tab-label-container"><span class="tab-label tab-text"></span></div><button class="tab-close-button"></button></div></div>';
    tab.iconImage = $(".tab-icon-image", tab);
    const key = iconKeyFor(id, host);
    tab.iconImage.src = new URL(profileChrome.favicons[key] ?? profileChrome.favicons.globe, document.baseURI).href;
    $(".tab-label", tab).textContent = label;
    workspaceSection.insertBefore(tab, before);
    if (parent && tabs.has(parent)) tree.setParent(tab, tabs.get(parent));
    const createdTs = DEMO_NOW - createdAgoMin * MIN;
    tabMetrics.set(tab, {
        createdTs,
        accessedTs: createdTs + Math.min(createdAgoMin, 4) * MIN,
        viewCount,
        seq: seqCounter++,
    });
    tabs.set(id, tab);
    return tab;
}

for (const entry of sample) {
    if (!["scheduler", "selector", "cascade", "container-q", "arch-root"].includes(entry[0])) addTab(entry);
}
// Build two initial Virtual Folder Tab Trees so both the opening scenes and the 12.1s 4K preview
// showcase closed & open animated virtual folder icons alongside normal webpage trees.
const initialVfCss = createVirtualBranchTab(
    "vf-css",
    IS_EN ? "CSS Layout & Grid" : "CSS 布局与网格",
    "purple",
    [
        {
            id: "css-root",
            children: [
                { id: "grid-hub", children: ["subgrid"] },
            ],
        },
    ],
    { collapsed: true }
);
const initialVfArch = createVirtualBranchTab(
    "vf-arch",
    IS_EN ? "Frontend State Architecture" : "前端状态架构",
    "orange",
    ["signals", "broadcast"],
    { collapsed: false }
);
const initialDraft = tabs.get("draft");
workspaceSection.insertBefore(initialVfCss, initialDraft);
workspaceSection.insertBefore(initialVfArch, initialDraft);
for (const ch of tree.descendantsOf(initialVfCss)) {
    workspaceSection.insertBefore(ch, initialVfArch);
}
for (const ch of tree.descendantsOf(initialVfArch)) {
    workspaceSection.insertBefore(ch, initialDraft);
}

for (const [index, source] of profileChrome.essentials.entries()) {
    const slot = document.createElement("div");
    slot.className = "tabbrowser-tab";
    slot.setAttribute("zen-essential", "true");
    if (index === profileChrome.essentials.length - 1) slot.id = "virtual-source-essential";
    const icon = document.createElement("img");
    icon.src = source;
    icon.className = "tab-icon-image";
    icon.alt = "";
    slot.append(icon);
    if (index === 3) {
        const badge = document.createElement("span");
        badge.className = "essential-media";
        slot.append(badge);
    }
    $("#essentials-grid").append(slot);
}
if (switcher.children[0]) switcher.children[0].setAttribute("selected", "");

window.gZenWorkspaces = {
    activeWorkspaceStrip: workspaceSection,
    getWorkspaceFromId: () => ({ name: DEMO_TEXT.workspaceName }),
    get activeWorkspaceIndicator() { return null; },
    get activeScrollbox() { return $("#zen-tabs-wrapper"); },
};

const cameraRig = $("#camera-rig");
const windowShell = $("#window-shell");
const settingsFrame = $("#settings-frame");
const bookendEl = $("#apple-bookend");
const bookendTaglineEl = $("#bookend-tagline");
const superEl = $("#apple-super");
$(".bookend-brand").textContent = DEMO_TEXT.brand;
bookendTaglineEl.textContent = DEMO_TEXT.openingTagline;
settingsFrame.title = DEMO_TEXT.settingsFallbackTitle;
const dragGhostEl = $("#drag-ghost");
let navigatorPanel = null;
let aiBusy = false;
let activeSortOverlayCleanup = null;
let draggingTabId = null;
let hasToastActive = false;

function setHasToast(active) {
    hasToastActive = Boolean(active);
    const virtualHost = $(".virtual");
    if (virtualHost) {
        virtualHost.toggleAttribute("data-hide-info", hasToastActive);
    }
}

const VIRTUAL_SHADOW_PATCH =
    "<style>:host{color-scheme:dark;font-family:system-ui,-apple-system,sans-serif;background:#202020;color:#e2e2e2;display:block;width:100%;height:100%;position:relative}.vb-body{margin:0;width:100%;height:100%;padding:36px 24px 64px;box-sizing:border-box;display:flex;align-items:center;justify-content:center}:host([data-hide-info]) .info-wrap{opacity:0 !important;visibility:hidden !important}</style>";

function renderVirtualCardPage(vTab) {
    const colorHex = vTab.getAttribute(C.ATTR.virtualGroupColor) || "#3b82f6";
    const folderIconUri = vTab.getAttribute("image") || C.makeTintedFolderDataUri(colorHex);
    const descendants = tree.descendantsOf(vTab);
    const rawItems = descendants.map((ch) => ({
        key: ch.id,
        title: ch.label || "",
        iconUrl: faviconDataUriForTab(ch),
        iconAlreadyAdapted: true,
        depth: Math.max(1, tree.depthOf(ch) - tree.depthOf(vTab)),
        stub: tree.hasChildren(ch),
    }));
    const items = rawItems.map((it, idx) => {
        const continues = [];
        for (let col = 0; col < it.depth; col++) {
            let cont = false;
            for (let j = idx + 1; j < rawItems.length; j++) {
                if (rawItems[j].depth <= col) break;
                if (rawItems[j].depth === col + 1) {
                    cont = true;
                    break;
                }
            }
            continues.push(cont);
        }
        return { ...it, continues };
    });
    const uri = C.makeVirtualGroupURI(vTab.label, vTab.label, folderIconUri, items);
    const encoded = uri.slice(uri.indexOf(",") + 1);
    const html = decodeURIComponent(encoded);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const safeBodyHtml = doc.body.innerHTML
        .replace(/<button\b/g, "<div")
        .replace(/<\/button>/g, "</div>");
    const host = document.createElement("div");
    host.className = "virtual";
    if (hasToastActive) host.setAttribute("data-hide-info", "");
    host.attachShadow({ mode: "open" }).innerHTML =
        doc.head.innerHTML + VIRTUAL_SHADOW_PATCH + `<div class="vb-body">${safeBodyHtml}</div>`;
    $("#page").append(host);
}

function render(animate = false) {
    // Ensure canonical layout is flushed before renderer.#measure calls getBoundsWithoutFlushing
    document.documentElement.getBoundingClientRect();
    renderer.render(gBrowser.selectedTab, { animate });
    navigatorPanel?.refresh();
}

function select(id) {
    for (const tab of tabs.values()) {
        tab.selected = tab.id === id;
        tab.toggleAttribute("selected", tab.selected);
    }
    const tab = tabs.get(id);
    gBrowser.selectedTab = tab;
    $(".virtual")?.remove();

    const isSettings = id === "settings-tab";
    const isVirtual = Boolean(tab?.hasAttribute(C.ATTR.virtualGroup));
    settingsFrame.classList.toggle("is-open", isSettings);
    const placeholder = $(".page-placeholder");
    placeholder.hidden = isSettings || isVirtual;

    const entry = entries.get(id);
    const [, , host = "", , color = "#343444"] = entry ?? [];
    placeholder.style.setProperty("--accent", color);
    placeholder.dataset.layout = placeholderLayouts[id] ?? "split";

    if (isSettings) {
        const hash = settingsFrame.contentWindow?.location?.hash || "#/general";
        $("#address").textContent = `chrome://sine/content/tabs-tree/settings.html${hash}`;
    } else if (isVirtual) {
        $("#address").textContent = tab.label;
        renderVirtualCardPage(tab);
    } else {
        $("#address").textContent = host;
    }
    render();
}

function getWorkspaceRegularTabs() {
    return [...workspaceSection.children].filter(
        el => !el.closing && gBrowser.isTab(el) && !el.hasAttribute(C.ATTR.virtualGroup)
    );
}

function sortWorkspacePreserveTreeMixed(modeId = "created-desc") {
    const mode = C.parseSortModeSpec(modeId);
    const roots = [...workspaceSection.children].filter(
        el => !el.closing && tree.parentOf(el) === null
    );
    const subtreeMetric = (node) => {
        const sub = tree.subtreeOf(node);
        let bestTs = 0;
        let sumViews = 0;
        for (const n of sub) {
            const m = tabMetrics.get(n);
            if (!m) continue;
            const ts = mode.field === "accessed" ? m.accessedTs : m.createdTs;
            if (ts > bestTs) bestTs = ts;
            sumViews += m.viewCount;
        }
        return mode.field === "views" ? sumViews : bestTs;
    };
    const orderSign = mode.order === "asc" ? 1 : -1;
    const sortLevel = (nodes) => [...nodes].sort((a, b) => orderSign * (subtreeMetric(a) - subtreeMetric(b)));
    const orderedFlat = [];
    const emitSubtree = (node) => {
        orderedFlat.push(node);
        for (const k of sortLevel(tree.childrenOf(node))) emitSubtree(k);
    };
    for (const r of sortLevel(roots)) emitSubtree(r);
    for (const node of orderedFlat) workspaceSection.append(node);
    render(true);
}

function openSortConfirmModal(modeId, opts = {}) {
    activeSortOverlayCleanup?.("replace");
    const mode = C.parseSortModeSpec(modeId);
    const sortStrings = i18n.strings.tabSort || {};
    const panelEl = $("#tt-parent-navigator");
    const mk = (tag, cls, txt) => {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (txt !== undefined) el.textContent = txt;
        return el;
    };
    const overlay = mk("div", "tt-sort-confirm-overlay");
    overlay.id = "tt-sort-confirm-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("data-anchor", "navigator");
    overlay.setAttribute("data-side", "left");

    const card = mk("div", "tt-sort-confirm-card");
    const header = mk("div", "tt-sort-confirm-header");
    header.append(
        mk("div", "tt-sort-confirm-title", sortStrings.confirmTitle || "排列标签页"),
        mk("div", "tt-sort-confirm-subtitle", sortStrings[mode.labelKey] || mode.id)
    );
    const optionsEl = mk("div", "tt-sort-confirm-options");
    const makeOpt = (choice, t, d) => {
        const b = mk("button", "tt-sort-confirm-option");
        b.type = "button";
        b.setAttribute("data-choice", choice);
        b.append(
            mk("span", "tt-sort-confirm-option-title", t),
            mk("span", "tt-sort-confirm-option-desc", d)
        );
        return b;
    };
    const preserveBtn = makeOpt("preserve", sortStrings.confirmPreserveTitle, sortStrings.confirmPreserveDesc);
    const flattenBtn = makeOpt("flatten", sortStrings.confirmFlattenTitle, sortStrings.confirmFlattenDesc);
    optionsEl.append(preserveBtn, flattenBtn);
    const footer = mk("div", "tt-sort-confirm-footer");
    const cancelBtn = mk("button", "tt-sort-confirm-cancel", sortStrings.confirmCancel || "取消");
    cancelBtn.type = "button";
    footer.append(cancelBtn);
    card.append(header, optionsEl, footer);
    overlay.append(card);

    const rect = panelEl.getBoundingClientRect();
    overlay.style.left = `${Math.round(rect.left)}px`;
    overlay.style.top = `${Math.round(rect.top)}px`;
    overlay.style.width = `${Math.round(rect.width)}px`;
    overlay.style.height = `${Math.round(rect.height)}px`;
    panelEl.setAttribute("tt-sort-confirm-blur", "true");
    windowShell.append(overlay);
    keepCursorOnTop();

    const finish = (outcome) => {
        if (!overlay.isConnected) return;
        activeSortOverlayCleanup = null;
        panelEl.removeAttribute("tt-sort-confirm-blur");
        overlay.remove();
        if (outcome === "preserve") {
            sortWorkspacePreserveTreeMixed(mode.id);
            const count = getWorkspaceRegularTabs().length;
            const msg = (sortStrings.sortSuccessFmt || "已排列 {n} 个标签页：{mode}")
                .replace("{n}", String(count))
                .replace("{mode}", sortStrings[mode.labelKey] || mode.id);
            setHasToast(true);
            noticeToast.show(msg, { icon: "success", duration: 1600 });
            keepCursorOnTop();
        }
        opts?.onClose?.(outcome);
    };
    activeSortOverlayCleanup = finish;
    preserveBtn.addEventListener("click", (e) => { e.stopPropagation(); finish("preserve"); });
    flattenBtn.addEventListener("click", (e) => { e.stopPropagation(); finish("flatten"); });
    cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); finish("cancel"); });
    return true;
}

function attachNestedSpecs(specs, parentNode) {
    for (const spec of specs) {
        if (typeof spec === "string") {
            const ch = tabs.get(spec);
            workspaceSection.append(ch);
            tree.setParent(ch, parentNode);
        } else {
            const node = tabs.get(spec.id);
            workspaceSection.append(node);
            tree.setParent(node, parentNode);
            tree.setCollapsedAttr(node, Boolean(spec.collapsed));
            if (spec.children?.length) {
                attachNestedSpecs(spec.children, node);
            }
        }
    }
}

function createVirtualBranchTab(id, title, colorName, childrenSpecs, { collapsed = false } = {}) {
    const colorHex = C.resolveGroupColorHex(colorName);
    const folderIconUri = C.makeTintedFolderDataUri(colorHex);
    const vTab = document.createElement("div");
    vTab.id = id;
    vTab.className = "tabbrowser-tab";
    vTab.label = title;
    vTab.setAttribute("label", title);
    vTab.setAttribute(C.ATTR.virtualGroup, "true");
    vTab.setAttribute(C.ATTR.virtualGroupColor, colorHex);
    vTab.setAttribute(C.ATTR.virtualFolderIcon, "colored");
    vTab.style.setProperty("--tt-folder-color", colorHex);
    vTab.setAttribute("image", folderIconUri);
    vTab.closing = false;
    vTab.pinned = false;
    vTab.selected = false;
    vTab.linkedBrowser = { currentURI: Services.io.newURI("about:blank") };
    vTab.innerHTML = '<div class="tab-stack"><div class="tab-background"></div><div class="tab-content"><div class="tab-icon-stack"><img class="tab-icon-image" fadein="true"></div><div class="tab-label-container"><span class="tab-label tab-text"></span></div><button class="tab-close-button"></button></div></div>';
    vTab.iconImage = $(".tab-icon-image", vTab);
    vTab.iconImage.src = folderIconUri;
    const SVG_NS = "http://www.w3.org/2000/svg";
    const folderWrap = document.createElement("span");
    folderWrap.className = "tt-folder-icon";
    folderWrap.setAttribute("aria-hidden", "true");
    const folderSvg = document.createElementNS(SVG_NS, "svg");
    folderSvg.setAttribute("width", "16");
    folderSvg.setAttribute("height", "16");
    folderSvg.setAttribute("viewBox", "0 0 18 18");
    const folderBack = document.createElementNS(SVG_NS, "path");
    folderBack.setAttribute("class", "tt-folder-back");
    folderBack.setAttribute(
        "d",
        "M6.075 2a2.75 2.75 0 0 1 2.096.969L9.47 4.5h4.28a2.75 2.75 0 0 1 2.75 2.75v5.5a2.75 2.75 0 0 1-2.75 2.75h-9.5a2.75 2.75 0 0 1-2.75-2.75v-8A2.75 2.75 0 0 1 4.25 2z"
    );
    const folderFront = document.createElementNS(SVG_NS, "rect");
    folderFront.setAttribute("class", "tt-folder-front");
    folderFront.setAttribute("x", "1.5");
    folderFront.setAttribute("y", "5.75");
    folderFront.setAttribute("width", "15");
    folderFront.setAttribute("height", "9.75");
    folderFront.setAttribute("rx", "2.75");
    folderSvg.append(folderBack, folderFront);
    folderWrap.append(folderSvg);
    $(".tab-icon-stack", vTab).append(folderWrap);
    $(".tab-label", vTab).textContent = title;
    workspaceSection.append(vTab);
    tabs.set(id, vTab);

    attachNestedSpecs(childrenSpecs, vTab);
    tree.setCollapsedAttr(vTab, collapsed);
    return vTab;
}

let resolveAiPromise = null;
function startAiOrganizeDemo() {
    aiBusy = true;
    navigatorPanel?.refreshAiState();
    const total = getWorkspaceRegularTabs().length;
    const msg = (i18n.strings.ai?.loadingToast || "AI 正在分析并整理 {n} 个标签...").replace("{n}", String(total));
    setHasToast(true);
    noticeToast.show(msg, { icon: "loading", duration: 0 });
    keepCursorOnTop();
    return new Promise((resolve) => {
        resolveAiPromise = resolve;
    });
}

function finishAiOrganizeDemo() {
    aiBusy = false;
    resolveAiPromise?.(true);
    resolveAiPromise = null;
    for (const tab of getWorkspaceRegularTabs()) {
        tree.setParent(tab, null);
        tree.setCollapsedAttr(tab, false);
    }
    for (const oldId of ["vf-css", "vf-arch"]) {
        const oldVf = tabs.get(oldId);
        if (oldVf) {
            oldVf.remove();
            tabs.delete(oldId);
        }
    }
    if (!tabs.has("container-q")) addTab(entries.get("container-q"));
    if (!tabs.has("arch-root")) addTab(entries.get("arch-root"));
    const perfRoot = createVirtualBranchTab(
        "ai-perf",
        DEMO_TEXT.virtualBranches.perf,
        "blue",
        [
            {
                id: "vitals",
                children: [
                    { id: "inp", children: ["scheduler"] },
                    "lcp",
                ],
            },
            "perf-root",
            "timing",
        ],
        { collapsed: false }
    );
    const standaloneDraft = tabs.get("draft");
    workspaceSection.append(standaloneDraft);
    tree.setParent(standaloneDraft, null);

    createVirtualBranchTab(
        "ai-css",
        DEMO_TEXT.virtualBranches.css,
        "purple",
        [
            "cascade",
            "selector",
            { id: "grid-hub", children: ["subgrid"] },
            "css-root",
            "container-q",
        ],
        { collapsed: true }
    );
    createVirtualBranchTab(
        "ai-arch",
        DEMO_TEXT.virtualBranches.arch,
        "orange",
        ["broadcast", "signals", "arch-root"],
        { collapsed: true }
    );

    select(perfRoot.id);
    navigatorPanel?.refreshAiState();
    navigatorPanel?.refresh();
    const okMsg = (i18n.strings.ai?.successToast || "已将 {n} 个标签整理为 {g} 棵标签树")
        .replace("{n}", "15")
        .replace("{g}", "3");
    setHasToast(true);
    noticeToast.show(okMsg, { icon: "success", duration: 0 });
    keepCursorOnTop();
}

function openStandaloneSettings() {
    setHasToast(false);
    noticeToast.hide();
    let sTab = tabs.get("settings-tab");
    if (!sTab) {
        const settingsTitle = settingsFrame.contentDocument?.title || DEMO_TEXT.settingsFallbackTitle;
        sTab = document.createElement("div");
        sTab.id = "settings-tab";
        sTab.className = "tabbrowser-tab";
        sTab.label = settingsTitle;
        sTab.setAttribute("label", settingsTitle);
        sTab.setAttribute("image", SETTINGS_FAVICON_DATA_URI);
        sTab.closing = false;
        sTab.pinned = false;
        sTab.selected = false;
        sTab.linkedBrowser = { currentURI: Services.io.newURI("chrome://sine/content/tabs-tree/settings.html#/general") };
        sTab.innerHTML = '<div class="tab-stack"><div class="tab-background"></div><div class="tab-content"><div class="tab-icon-stack"><img class="tab-icon-image" fadein="true"></div><div class="tab-label-container"><span class="tab-label tab-text"></span></div><button class="tab-close-button"></button></div></div>';
        sTab.iconImage = $(".tab-icon-image", sTab);
        sTab.iconImage.src = SETTINGS_FAVICON_DATA_URI;
        $(".tab-label", sTab).textContent = settingsTitle;
        workspaceSection.prepend(sTab);
        tabs.set("settings-tab", sTab);
    }
    select("settings-tab");
}

function setSettingsFocusRow(rowSelector = null) {
    const sDoc = settingsFrame.contentDocument;
    if (!sDoc) return;
    let styleEl = sDoc.getElementById("tt-demo-optical-focus");
    if (!rowSelector) {
        styleEl?.remove();
        return;
    }
    if (!styleEl) {
        styleEl = sDoc.createElement("style");
        styleEl.id = "tt-demo-optical-focus";
        sDoc.head.append(styleEl);
    }
    styleEl.textContent = `
        .td-form-row, .td-section-title {
            transition: opacity 220ms ease !important;
            opacity: 0.34 !important;
        }
        ${rowSelector} {
            opacity: 1 !important;
        }
    `;
}

window.gTabsTree = {
    tree,
    focusTab: tab => select(tab.id),
    resolveActiveWorkspaceSection: () => workspaceSection,
    setAllCollapsed(value) {
        for (const tab of [...workspaceSection.children]) {
            if (tab.hasAttribute(C.ATTR.hasChildren)) tree.setCollapsedAttr(tab, value);
        }
        render(true);
    },
    getClearContextAvailability: () => ({
        canWorkspace: [...workspaceSection.children].some(n => n.hasAttribute(C.ATTR.hasChildren)),
    }),
    getAiButtonState: () => ({
        busy: aiBusy,
        configured: true,
        selectedCount: 0,
    }),
    aiOrganizeWorkspace: () => startAiOrganizeDemo(),
    aiOrganizeFromNavigator: () => startAiOrganizeDemo(),
    getSortWorkspaceAvailability: () => ({
        canSort: getWorkspaceRegularTabs().length >= 2,
        count: getWorkspaceRegularTabs().length,
    }),
    getSortedTabsInSection(_section, modeOrOpts) {
        const mode = C.parseSortModeSpec(modeOrOpts);
        const sign = mode.order === "asc" ? 1 : -1;
        const items = getWorkspaceRegularTabs().map((tab, domIdx) => {
            const m = tabMetrics.get(tab) || { createdTs: DEMO_NOW, accessedTs: DEMO_NOW, viewCount: 1, seq: domIdx };
            const ts = mode.field === "created" ? m.createdTs : m.accessedTs;
            return {
                tab,
                viewCount: m.viewCount,
                timestamp: ts,
                primary: mode.field === "views" ? m.viewCount : ts,
                ts,
                sub: ts,
                seq: m.seq,
                domIdx,
            };
        });
        items.sort((a, b) => sign * (a.primary - b.primary) || sign * (a.sub - b.sub));
        return { mode, items };
    },
    requestSortWorkspaceTabs: (modeId, _ctx, opts) => openSortConfirmModal(modeId, opts),
    openSettings: () => openStandaloneSettings(),
    registerNavigatorHistoryButton() {},
    syncTabHistoryUI() {},
};

select("inp");
navigatorPanel = createNavigator();
const panel = $("#tt-parent-navigator");
const preview = $(".tt-nav-preview");

const cursor = $("#pointer");
cursor.style.width = demoCursor.width + "px";
cursor.style.height = demoCursor.height + "px";
const ring = $("#click-ring");

function keepCursorOnTop() {
    if (panel && panel.parentElement !== windowShell) windowShell.append(panel);
    if (preview && preview.parentElement !== windowShell) windowShell.append(preview);
    const sortOverlay = document.getElementById("tt-sort-confirm-overlay");
    if (sortOverlay && sortOverlay.parentElement !== windowShell) windowShell.append(sortOverlay);
    const toastHost = document.getElementById("tt-toast");
    if (toastHost && toastHost.parentElement !== windowShell) windowShell.append(toastHost);
    windowShell.append(dragGhostEl, ring, cursor);
}
keepCursorOnTop();

function setCollapsed(id, collapsed) {
    tree.setCollapsedAttr(tabs.get(id), collapsed);
    render(true);
}

function openTab(id, before = null, { focus = true } = {}) {
    const tab = addTab(entries.get(id), before);
    if (focus) select(id);
    else render();
    const height = tab.getBoundingClientRect().height;
    const rows = [...tab.parentElement.children];
    const hasFollowingTab = rows.slice(rows.indexOf(tab) + 1).some(row => row.getClientRects().length);
    tab.animate(
        [
            { opacity: 0, transform: "scale(0.95)", marginBottom: hasFollowingTab ? `-${height}px` : "0px" },
            { opacity: 1, transform: "scale(1)", marginBottom: "0px" },
        ],
        { duration: 140, easing: "ease-out", fill: "backwards" },
    );
}

// ---- Apple Keynote Screen-Space Typography & Studio Lighting ----

function setStudioLight(accentRgba, xPct = "28%", yPct = "38%") {
    document.documentElement.style.setProperty("--studio-accent", accentRgba);
    document.documentElement.style.setProperty("--studio-x", xPct);
    document.documentElement.style.setProperty("--studio-y", yPct);
}

function hideSuper() {
    superEl.hidden = true;
}

function showSuper({
    title = "",
    sub = "",
    left = null,
    top = null,
    right = null,
    bottom = null,
    surface = "scrim",
}) {
    const titleEl = $("#super-title");
    const subEl = $("#super-sub");
    titleEl.textContent = title;
    subEl.textContent = sub;
    superEl.dataset.surface = surface;
    superEl.style.maxInlineSize = "none";
    superEl.style.left = left !== null && left !== undefined ? `${Math.round(left)}px` : "auto";
    superEl.style.top = top !== null && top !== undefined ? `${Math.round(top)}px` : "auto";
    superEl.style.right = right !== null && right !== undefined ? `${Math.round(right)}px` : "auto";
    superEl.style.bottom = bottom !== null && bottom !== undefined ? `${Math.round(bottom)}px` : "auto";
    superEl.hidden = false;

    for (const anim of [
        ...superEl.getAnimations(),
        ...titleEl.getAnimations(),
        ...subEl.getAnimations(),
    ]) {
        anim.cancel();
    }
    titleEl.animate(
        [
            { opacity: 0, transform: "translateY(8px)", filter: "blur(5px)" },
            { opacity: 1, transform: "translateY(0)", filter: "blur(0px)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }
    );
    subEl.animate(
        [
            { opacity: 0, transform: "translateY(9px)", filter: "blur(5px)" },
            { opacity: 1, transform: "translateY(0)", filter: "blur(0px)" },
        ],
        { duration: 320, delay: 35, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" }
    );
}

// ---- Apple WWDC Virtual Cinema Camera Engine (45.0s Tight Unified Cadence) ----

function easeApple(t) {
    const u = Math.min(1, Math.max(0, t));
    return u * u * u * (u * (u * 6 - 15) + 10);
}

const CAMERA_WAYPOINTS = [
    // Beat 00: Pure Obsidian Opening Brand Bookend (Logo + AI 标签树) -> Window Rise
    [0.00, { scale: 0.84, cx: 640, cy: 360, sx: 640, sy: 382, veil: 0.35, winAlpha: 0.00 }],
    [1.10, { scale: 0.85, cx: 640, cy: 360, sx: 640, sy: 380, veil: 0.32, winAlpha: 0.00 }],
    [1.82, { scale: 1.24, cx: 405, cy: 252, sx: 560, sy: 360, veil: 0.36, winAlpha: 1.00 }],

    // Beat 01: Caption first (1.85s) -> Click link (2.60s) -> Macro push-in on 4-level tree
    [2.65, { scale: 1.24, cx: 405, cy: 252, sx: 560, sy: 360, veil: 0.36, winAlpha: 1.00 }],
    [3.40, { scale: 1.48, cx: 145, cy: 210, sx: 300, sy: 344, veil: 0.58, winAlpha: 1.00 }],
    [4.50, { scale: 1.48, cx: 145, cy: 210, sx: 300, sy: 344, veil: 0.58, winAlpha: 1.00 }],

    // Beat 02: Caption first (4.55s) -> Twisty collapse & capsule badge "6" (5.30s)
    [5.10, { scale: 1.50, cx: 138, cy: 176, sx: 296, sy: 326, veil: 0.60, winAlpha: 1.00 }],
    [7.15, { scale: 1.50, cx: 138, cy: 176, sx: 296, sy: 326, veil: 0.60, winAlpha: 1.00 }],

    // Beat 03: Caption first (7.20s) -> Outer-edge summon multi-level Navigator (7.98s)
    [7.85, { scale: 1.32, cx: 168, cy: 246, sx: 316, sy: 356, veil: 0.56, winAlpha: 1.00 }],
    [9.80, { scale: 1.32, cx: 168, cy: 246, sx: 316, sy: 356, veil: 0.56, winAlpha: 1.00 }],

    // Beat 04: Caption first (9.85s) -> 4-level Hover Preview (10.62s) & 4K PREVIEW_FRAME (12.10s)
    [10.55, { scale: 1.16, cx: 295, cy: 268, sx: 415, sy: 356, veil: 0.48, winAlpha: 1.00 }],
    [11.55, { scale: 0.92, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.46, winAlpha: 1.00 }],
    [12.80, { scale: 0.92, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.46, winAlpha: 1.00 }],

    // Beat 05: Caption first (12.85s) -> Glide back to webpage & auto-hide (13.60s)
    [13.65, { scale: 0.94, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.24, winAlpha: 1.00 }],
    [14.80, { scale: 0.94, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.24, winAlpha: 1.00 }],

    // Beat 06: Caption first (14.85s) -> Lock (16.12s) & Multi-angle View (16.85s)
    [15.60, { scale: 1.30, cx: 174, cy: 268, sx: 316, sy: 358, veil: 0.60, winAlpha: 1.00 }],
    [18.40, { scale: 1.30, cx: 174, cy: 268, sx: 316, sy: 358, veil: 0.60, winAlpha: 1.00 }],

    // Beat 07: Caption first (18.45s) -> "排列标签页" dialog (19.20s) & confirm preserve (20.42s)
    [19.15, { scale: 1.28, cx: 174, cy: 334, sx: 316, sy: 362, veil: 0.62, winAlpha: 1.00 }],
    [21.80, { scale: 1.28, cx: 174, cy: 334, sx: 316, sy: 362, veil: 0.62, winAlpha: 1.00 }],

    // Beat 08: Caption first (21.85s) -> Return to tree (22.50s) & Expand All (23.20s)
    [22.45, { scale: 1.26, cx: 174, cy: 254, sx: 316, sy: 356, veil: 0.56, winAlpha: 1.00 }],
    [24.40, { scale: 1.26, cx: 174, cy: 254, sx: 316, sy: 356, veil: 0.56, winAlpha: 1.00 }],

    // Beat 09: Caption first (24.45s) -> AI Organize (25.22s) -> Studio reveal of bottom-right toast & 3 Virtual Branches
    [25.10, { scale: 1.34, cx: 164, cy: 228, sx: 312, sy: 356, veil: 0.58, winAlpha: 1.00 }],
    [25.45, { scale: 1.34, cx: 164, cy: 228, sx: 312, sy: 356, veil: 0.58, winAlpha: 1.00 }],
    [26.25, { scale: 0.93, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.16, winAlpha: 1.00 }],
    [26.85, { scale: 0.93, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.00, winAlpha: 1.00 }],
    [28.10, { scale: 0.93, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.00, winAlpha: 1.00 }],

    // Beat 10: Caption first (28.15s) -> Unlock & inspect multi-level Virtual Branch Card (29.15s)
    [29.20, { scale: 1.10, cx: 430, cy: 345, sx: 465, sy: 365, veil: 0.00, winAlpha: 1.00 }],
    [31.05, { scale: 1.10, cx: 430, cy: 345, sx: 465, sy: 365, veil: 0.00, winAlpha: 1.00 }],

    // Beat 11: Caption first (31.10s) -> Drag parent onto child (31.88s) -> Reject & toast (32.85s)
    [31.70, { scale: 1.42, cx: 152, cy: 184, sx: 304, sy: 320, veil: 0.60, winAlpha: 1.00 }],
    [32.75, { scale: 1.42, cx: 152, cy: 184, sx: 304, sy: 320, veil: 0.60, winAlpha: 1.00 }],
    [33.45, { scale: 0.93, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.46, winAlpha: 1.00 }],
    [34.75, { scale: 0.93, cx: 640, cy: 360, sx: 640, sy: 360, veil: 0.46, winAlpha: 1.00 }],

    // Beat 12: Caption first (34.80s) -> Summon Navigator -> Click "标签树" Settings (36.15s)
    [35.45, { scale: 1.24, cx: 182, cy: 204, sx: 326, sy: 338, veil: 0.50, winAlpha: 1.00 }],
    [36.10, { scale: 1.24, cx: 182, cy: 204, sx: 326, sy: 338, veil: 0.50, winAlpha: 1.00 }],
    [36.80, { scale: 1.00, cx: 648, cy: 356, sx: 640, sy: 358, veil: 0.00, winAlpha: 1.00 }],
    [37.30, { scale: 1.00, cx: 648, cy: 356, sx: 640, sy: 358, veil: 0.00, winAlpha: 1.00 }],

    // Beat 13: Caption first (37.35s) -> Click "历史与排序" (38.05s) & focus "混合排列（默认）" (38.90s)
    [38.35, { scale: 1.18, cx: 792, cy: 416, sx: 695, sy: 344, veil: 0.00, winAlpha: 1.00 }],
    [39.90, { scale: 1.18, cx: 792, cy: 416, sx: 695, sy: 344, veil: 0.00, winAlpha: 1.00 }],

    // Beat 14: Caption first (39.95s) -> Click "AI 智能整理" Settings (40.65s)
    [40.80, { scale: 1.04, cx: 642, cy: 368, sx: 650, sy: 312, veil: 0.00, winAlpha: 1.00 }],
    [41.90, { scale: 1.04, cx: 642, cy: 368, sx: 650, sy: 312, veil: 0.00, winAlpha: 1.00 }],

    // Beat 15: Caption first (41.95s) -> Click 42-Language Switcher (42.60s)
    [42.55, { scale: 1.05, cx: 680, cy: 350, sx: 660, sy: 312, veil: 0.00, winAlpha: 1.00 }],
    [43.45, { scale: 1.05, cx: 680, cy: 350, sx: 660, sy: 312, veil: 0.00, winAlpha: 1.00 }],

    // Beat 16: Symmetric Closing Brand Bookend (Window recedes -> Logo + AI 标签树 echoes Opening)
    [44.20, { scale: 0.86, cx: 640, cy: 360, sx: 640, sy: 376, veil: 0.30, winAlpha: 0.00 }],
    [45.00, { scale: 0.86, cx: 640, cy: 360, sx: 640, sy: 376, veil: 0.30, winAlpha: 0.00 }],
];

function sampleCamera(t) {
    if (t <= CAMERA_WAYPOINTS[0][0]) return CAMERA_WAYPOINTS[0][1];
    const last = CAMERA_WAYPOINTS[CAMERA_WAYPOINTS.length - 1];
    if (t >= last[0]) return last[1];
    let i = 0;
    while (i < CAMERA_WAYPOINTS.length - 2 && CAMERA_WAYPOINTS[i + 1][0] < t) {
        i += 1;
    }
    const [t0, a] = CAMERA_WAYPOINTS[i];
    const [t1, b] = CAMERA_WAYPOINTS[i + 1];
    const k = t1 > t0 ? easeApple((t - t0) / (t1 - t0)) : 1;
    const lerp = (x, y) => x + (y - x) * k;
    return {
        scale: lerp(a.scale, b.scale),
        cx: lerp(a.cx, b.cx),
        cy: lerp(a.cy, b.cy),
        sx: lerp(a.sx, b.sx),
        sy: lerp(a.sy, b.sy),
        veil: lerp(a.veil, b.veil),
        winAlpha: lerp(a.winAlpha, b.winAlpha),
    };
}

function applyCameraAndBookends(t) {
    // Opening Brand Bookend (0.00s -> 1.72s) & Symmetric Closing Brand Bookend (43.55s -> 45.00s)
    if (t < 1.75) {
        bookendEl.hidden = false;
        bookendTaglineEl.textContent = DEMO_TEXT.openingTagline;
        const fadeIn = Math.min(1, t / 0.38);
        const fadeOut = t <= 1.12 ? 1 : Math.max(0, 1 - (t - 1.12) / 0.56);
        const alpha = easeApple(fadeIn) * easeApple(fadeOut);
        const lift = t <= 1.12 ? (1 - easeApple(fadeIn)) * 10 : -easeApple((t - 1.12) / 0.56) * 12;
        const blurPx = (1 - alpha) * 5;
        bookendEl.style.opacity = alpha.toFixed(4);
        bookendEl.style.transform = `translateY(${lift.toFixed(2)}px) scale(${(0.97 + 0.03 * alpha).toFixed(4)})`;
        bookendEl.style.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "none";
    } else if (t >= 43.55) {
        bookendEl.hidden = false;
        bookendTaglineEl.textContent = DEMO_TEXT.closingTagline;
        const fadeIn = Math.min(1, (t - 43.62) / 0.52);
        const alpha = t < 43.62 ? 0 : easeApple(fadeIn);
        const lift = (1 - alpha) * 11;
        const blurPx = (1 - alpha) * 5;
        bookendEl.style.opacity = alpha.toFixed(4);
        bookendEl.style.transform = `translateY(${lift.toFixed(2)}px) scale(${(0.97 + 0.03 * alpha).toFixed(4)})`;
        bookendEl.style.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "none";
    } else {
        bookendEl.hidden = true;
    }

    const cam = sampleCamera(t);
    const tx = cam.sx - cam.cx * cam.scale;
    const ty = cam.sy - cam.cy * cam.scale;
    cameraRig.style.opacity = cam.winAlpha.toFixed(4);
    cameraRig.style.transform = `translate(${tx.toFixed(3)}px, ${ty.toFixed(3)}px) scale(${cam.scale.toFixed(5)})`;
    document.documentElement.style.setProperty("--veil-opacity", cam.veil.toFixed(4));
}

// ---- Visual Drag Ghost for Drag-and-Drop Guard Scene ----

function startDemoDrag(tabId) {
    const srcTab = tabs.get(tabId);
    if (!srcTab) return;
    draggingTabId = tabId;
    srcTab.setAttribute("data-demo-dragging", "true");
    $("#drag-ghost-icon").src = srcTab.iconImage?.src || "";
    $("#drag-ghost-label").textContent = srcTab.label;
    const count = tree.descendantsOf(srcTab).length + 1;
    $("#drag-ghost-badge").textContent = String(count);
    dragGhostEl.hidden = false;
    syncDragGhostPosition();
}

function syncDragGhostPosition() {
    if (!draggingTabId || dragGhostEl.hidden) return;
    const [cx, cy] = cursorLocation;
    dragGhostEl.style.translate = `${Math.round(cx + 10)}px ${Math.round(cy - 10)}px`;
    const overTab = [...workspaceSection.querySelectorAll(".tabbrowser-tab")].find((el) => {
        if (el.hasAttribute(C.ATTR.hidden)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }) || null;
    for (const el of workspaceSection.querySelectorAll("[data-demo-invalid-drop]")) {
        if (el !== overTab) el.removeAttribute("data-demo-invalid-drop");
    }
    const srcTab = tabs.get(draggingTabId);
    const isInvalid = Boolean(
        srcTab && overTab && overTab !== srcTab && tree.isAncestor(srcTab, overTab)
    );
    dragGhostEl.toggleAttribute("data-invalid", isInvalid);
    if (isInvalid) {
        overTab.setAttribute("data-demo-invalid-drop", "true");
    }
}

function endDemoDragInvalid() {
    if (draggingTabId) {
        tabs.get(draggingTabId)?.removeAttribute("data-demo-dragging");
        draggingTabId = null;
    }
    for (const el of workspaceSection.querySelectorAll("[data-demo-invalid-drop]")) {
        el.removeAttribute("data-demo-invalid-drop");
    }
    dragGhostEl.removeAttribute("data-invalid");
    dragGhostEl.hidden = true;
}

let activeHover = null;
let nativeHover = null;
let settingsHover = null;
function clearSettingsHover() {
    if (settingsHover) {
        try { InspectorUtils.removePseudoClassLock(settingsHover, ":hover"); } catch (_) {}
        settingsHover = null;
    }
}

function settingsRect(innerSelector) {
    const sDoc = settingsFrame.contentDocument;
    const el = sDoc?.querySelector(innerSelector);
    if (!el) return null;
    const fRect = settingsFrame.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return {
        left: fRect.left + eRect.left,
        top: fRect.top + eRect.top,
        width: eRect.width,
        height: eRect.height,
    };
}

function point(target) {
    if (Array.isArray(target)) return target;
    const rect = $(target).getBoundingClientRect();
    return [rect.x + rect.width * .5, rect.y + rect.height * .5];
}
function settingsPoint(innerSelector) {
    const r = settingsRect(innerSelector);
    return [r.left + r.width * .5, r.top + r.height * .5];
}
function navRow(id) {
    const label = tabs.get(id)?.label;
    return [...panel.querySelectorAll(".tt-nav-tab")].find(
        row => $(".tt-nav-select", row).getAttribute("aria-label") === label
    );
}

let cursorLocation = [660, 480];
let move = null;
let clickedAt = -Infinity;
let clickLocation = cursorLocation;

function hoverAt(x, y) {
    const hit = document.elementFromPoint(x, y) || document.body;
    const linkCard = $("#placeholder-link");
    if (linkCard) {
        linkCard.toggleAttribute("data-demo-link-hover", linkCard.contains(hit));
    }
    const row = hit.closest(".tt-nav-tab");
    if (row !== activeHover) {
        if (activeHover) InspectorUtils.removePseudoClassLock(activeHover, ":hover");
        if (row) InspectorUtils.addPseudoClassLock(row, ":hover");
        activeHover = row;
    }
    const nativeRow = hit.closest(".tabbrowser-tab");
    if (nativeRow !== nativeHover) {
        if (nativeHover) {
            InspectorUtils.removePseudoClassLock(nativeHover, ":hover");
            nativeHover.removeAttribute("tt-twisty-hover");
        }
        if (nativeRow) InspectorUtils.addPseudoClassLock(nativeRow, ":hover");
        nativeHover = nativeRow;
    }
    if (nativeRow) nativeRow.toggleAttribute("tt-twisty-hover", !!hit.closest(".tab-icon-stack"));

    if (hit === settingsFrame && settingsFrame.classList.contains("is-open")) {
        const fRect = settingsFrame.getBoundingClientRect();
        const innerHit = settingsFrame.contentDocument?.elementFromPoint(x - fRect.left, y - fRect.top);
        const hoverable = innerHit?.closest?.("button, select, .td-form-row, .header-dropdown-item") || null;
        if (hoverable !== settingsHover) {
            clearSettingsHover();
            if (hoverable) {
                try { InspectorUtils.addPseudoClassLock(hoverable, ":hover"); } catch (_) {}
                settingsHover = hoverable;
            }
        }
    } else {
        clearSettingsHover();
    }
    navigatorPanel.move({ target: hit, clientX: x, clientY: y, buttons: draggingTabId ? 1 : 0 });
}

function glide(duration, target, track = true) {
    move = {
        start: at,
        end: at + duration,
        from: [...cursorLocation],
        to: point(typeof target === "function" ? target() : target),
        track,
    };
}
function click(action) {
    clickedAt = at;
    clickLocation = [...cursorLocation];
    keepCursorOnTop();
    action();
    keepCursorOnTop();
}
function targetRow(id) {
    const rect = navRow(id).getBoundingClientRect();
    return [rect.left + rect.width * .56, rect.top + rect.height * .5];
}
function previewTarget() {
    const rect = preview.getBoundingClientRect();
    return [rect.left + Math.min(115, rect.width / 2), rect.top + Math.min(72, rect.height / 2)];
}
function button(selector) {
    return () => $(selector).click();
}
function edgeTriggerPoint() {
    return [0.4, $("#zen-essentials").getBoundingClientRect().bottom + 55];
}

// 45.0s Storyboard — Every Caption Strictly Precedes Its Operation, Fluid Unified Pacing
const steps = [
    // Beat 00: Opening Brand Bookend (0.00s - 1.80s)
    [0.00, () => {
        hideSuper();
        setStudioLight("rgba(250, 173, 20, 0.16)", "50%", "46%");
    }],

    // Beat 01: Caption FIRST (1.85s) -> Click link (2.60s) -> Auto-indent child tab
    [1.85, () => {
        setStudioLight("rgba(234, 179, 8, 0.15)", "24%", "36%");
        showSuper(DEMO_TEXT.supers.b01);
    }],
    [2.15, () => glide(.42, "#placeholder-link")],
    [2.60, () => click(() => openTab("scheduler", tabs.get("lcp")))],

    // Beat 02: Caption FIRST (4.55s) -> Click twisty (5.30s) -> Collapse branch & show total count
    [4.55, () => showSuper(DEMO_TEXT.supers.b02)],
    [4.85, () => glide(.42, "#perf-root .tab-icon-image")],
    [5.30, () => click(() => {
        select("perf-root");
        setCollapsed("perf-root", true);
    })],
    [5.80, () => glide(.36, [295, 225])],

    // Beat 03: Caption FIRST (7.20s) -> Glide to outer edge (7.98s) -> Summon Navigator
    [7.20, () => {
        setStudioLight("rgba(56, 189, 248, 0.14)", "24%", "40%");
        showSuper(DEMO_TEXT.supers.b03);
    }],
    [7.50, () => glide(.48, edgeTriggerPoint)],

    // Beat 04: Caption FIRST (9.85s) -> Hover branch (10.62s) -> Multi-level preview (4K PREVIEW_FRAME at 12.10s)
    [9.85, () => {
        setStudioLight("rgba(214, 178, 118, 0.15)", "36%", "42%");
        showSuper(DEMO_TEXT.supers.b04);
    }],
    [10.15, () => glide(.45, () => targetRow("perf-root"))],
    [11.15, () => glide(.48, previewTarget)],

    // Beat 05: Caption FIRST (12.85s) -> Glide back to page (13.60s) -> Auto-hide
    [12.85, () => showSuper(DEMO_TEXT.supers.b05)],
    [13.15, () => glide(.44, [760, 210])],

    // Beat 06: Caption FIRST (14.85s) -> Summon -> Lock (16.12s) -> Multi-angle View (16.85s)
    [14.85, () => {
        setStudioLight("rgba(56, 189, 248, 0.15)", "24%", "42%");
        showSuper(DEMO_TEXT.supers.b06);
    }],
    [15.10, () => glide(.42, edgeTriggerPoint)],
    [15.72, () => glide(.36, ".tt-nav-lock")],
    [16.12, () => click(button(".tt-nav-lock"))],
    [16.45, () => glide(.36, '.tt-nav-tool[data-action="sortView"]')],
    [16.85, () => click(button('.tt-nav-tool[data-action="sortView"]'))],

    // Beat 07: Caption FIRST (18.45s) -> Click Sort (19.20s) -> Confirm Preserve Trees (20.42s)
    [18.45, () => {
        setStudioLight("rgba(168, 85, 247, 0.14)", "26%", "46%");
        showSuper(DEMO_TEXT.supers.b07);
    }],
    [18.75, () => glide(.40, ".tt-nav-sort-apply-btn")],
    [19.20, () => click(button(".tt-nav-sort-apply-btn"))],
    [19.95, () => glide(.42, '#tt-sort-confirm-overlay [data-choice="preserve"]')],
    [20.42, () => click(button('#tt-sort-confirm-overlay [data-choice="preserve"]'))],

    // Beat 08: Caption FIRST (21.85s) -> Return to tree (22.50s) & Expand All (23.20s)
    [21.85, () => showSuper(DEMO_TEXT.supers.b08)],
    [22.12, () => glide(.34, '.tt-nav-tool[data-action="sortView"]')],
    [22.50, () => click(button('.tt-nav-tool[data-action="sortView"]'))],
    [22.82, () => glide(.34, '.tt-nav-tool[data-action="expand"]')],
    [23.20, () => click(() => {
        setHasToast(false);
        noticeToast.hide();
        $('.tt-nav-tool[data-action="expand"]').click();
    })],

    // Beat 09: Caption FIRST (24.45s) -> Click AI Organize (25.22s) -> 3 Virtual Branches (26.65s)
    [24.45, () => {
        openTab("selector", null, { focus: false });
        openTab("cascade", null, { focus: false });
        setStudioLight("rgba(59, 130, 246, 0.18)", "36%", "38%");
        showSuper(DEMO_TEXT.supers.b09);
    }],
    [24.75, () => glide(.42, '.tt-nav-tool[data-action="ai"]')],
    [25.22, () => click(button('.tt-nav-tool[data-action="ai"]'))],
    [26.65, () => finishAiOrganizeDemo()],

    // Beat 10: Caption FIRST (28.15s) -> Unlock (28.68s) & Inspect Virtual Branch Card (29.15s)
    [28.15, () => {
        setStudioLight("rgba(59, 130, 246, 0.16)", "42%", "48%");
        showSuper(DEMO_TEXT.supers.b10);
    }],
    [28.38, () => glide(.28, ".tt-nav-lock")],
    [28.68, () => click(() => {
        setHasToast(false);
        noticeToast.hide();
        $(".tt-nav-lock").click();
    })],
    [28.76, () => glide(.40, [680, 325])],

    // Beat 11: Caption FIRST (31.10s) -> Drag parent onto child (31.88s) -> Reject & toast (32.85s)
    [31.10, () => {
        select("vitals");
        setStudioLight("rgba(248, 113, 113, 0.15)", "24%", "34%");
        showSuper(DEMO_TEXT.supers.b11);
    }],
    [31.40, () => glide(.42, () => {
        const r = $("#ai-perf").getBoundingClientRect();
        return [r.left + 86, r.top + r.height * 0.5];
    })],
    [31.88, () => startDemoDrag("ai-perf")],
    [31.94, () => glide(.32, () => {
        const r = $("#vitals").getBoundingClientRect();
        return [r.left + 96, r.top + r.height * 0.5];
    })],
    [32.85, () => click(() => {
        endDemoDragInvalid();
        setHasToast(true);
        noticeToast.show(i18n.strings.notices.selfDescendant, { icon: "cancel", duration: 0 });
    })],
    [34.50, () => {
        setHasToast(false);
        noticeToast.hide();
    }],
    [34.72, () => noticeToast.destroy()],

    // Beat 12: Caption FIRST (34.80s) -> Summon Navigator -> Click Heading for Settings (36.15s)
    [34.80, () => {
        setStudioLight("rgba(214, 178, 118, 0.14)", "44%", "44%");
        showSuper(DEMO_TEXT.supers.b12);
    }],
    [35.05, () => glide(.42, edgeTriggerPoint)],
    [35.72, () => glide(.38, ".tt-nav-title-button")],
    [36.15, () => click(() => {
        $(".tt-nav-title-button").click();
    })],

    // Beat 13: Caption FIRST (37.35s) -> Click History & Sorting (38.05s) & focus Mixed Order (38.90s)
    [37.35, () => showSuper(DEMO_TEXT.supers.b13)],
    [37.62, () => glide(.40, () => settingsPoint('[data-sub-section="sorting"]'))],
    [38.05, () => click(() => {
        settingsFrame.contentDocument.querySelector('[data-sub-section="sorting"]').click();
        $("#address").textContent = "chrome://sine/content/tabs-tree/settings.html#/general/sorting";
        setSettingsFocusRow("#tt-row-treeStandaloneOrder");
    })],
    [38.45, () => glide(.42, () => settingsPoint("#tt-row-treeStandaloneOrder select"))],
    [38.90, () => settingsFrame.contentDocument.querySelector("#tt-row-treeStandaloneOrder select")?.focus()],

    // Beat 14: Caption FIRST (39.95s) -> Click AI Organize Settings (40.65s)
    [39.95, () => {
        setSettingsFocusRow(null);
        setStudioLight("rgba(59, 130, 246, 0.15)", "56%", "42%");
        showSuper(DEMO_TEXT.supers.b14);
    }],
    [40.20, () => glide(.40, () => settingsPoint('.navbar-menu-item[data-route="ai"]'))],
    [40.65, () => click(() => {
        settingsFrame.contentDocument.querySelector('.navbar-menu-item[data-route="ai"]').click();
        $("#address").textContent = "chrome://sine/content/tabs-tree/settings.html#/ai";
    })],

    // Beat 15: Caption FIRST (41.95s) -> Click 42-Language Switcher (42.60s)
    [41.95, () => showSuper(DEMO_TEXT.supers.b15)],
    [42.18, () => glide(.38, () => settingsPoint("#tt-header-locale-btn"))],
    [42.60, () => click(() => {
        settingsFrame.contentDocument.querySelector("#tt-header-locale-btn").click();
    })],
    [42.82, () => glide(.36, IS_EN ? [1142, 198] : [1142, 152], false)],

    // Beat 16: Symmetric Closing Brand Bookend (43.55s - 45.00s)
    [43.55, () => {
        hideSuper();
        setStudioLight("rgba(250, 173, 20, 0.17)", "50%", "46%");
    }],
];

let next = 0;
const timedAnimations = new WeakMap();
function seek(frame) {
    at = frame / 60;
    // Reset camera transform AND flush layout immediately so getBoundsWithoutFlushing()
    // in renderer.js and navigator.js ALWAYS reads exact unscaled 1.0x coordinates!
    cameraRig.style.transform = "none";
    cameraRig.style.opacity = "1";
    document.documentElement.getBoundingClientRect();

    flushSyntheticTimers();
    while (next < steps.length && steps[next][0] <= at) {
        steps[next][1]();
        next += 1;
        flushSyntheticTimers();
    }
    if (move) {
        const fraction = Math.min(1, Math.max(0, (at - move.start) / (move.end - move.start)));
        const eased = fraction * fraction * (3 - 2 * fraction);
        cursorLocation = move.from.map((start, index) => start + (move.to[index] - start) * eased);
        if (move.track) hoverAt(...cursorLocation);
        if (fraction === 1) move = null;
        flushSyntheticTimers();
    }
    syncDragGhostPosition();
    keepCursorOnTop();
    cursor.style.translate = cursorLocation.map((value, index) => value - demoCursor.hotspot[index] + "px").join(" ");
    const pointerFadeIn = at < 1.55 ? 0 : at < 1.85 ? (at - 1.55) / 0.30 : 1;
    const pointerFadeOut = at <= 43.45 ? 1 : Math.max(0, 1 - (at - 43.45) / 0.30);
    cursor.style.opacity = Math.min(pointerFadeIn, pointerFadeOut).toFixed(3);

    const clickAge = at - clickedAt;
    ring.hidden = clickAge >= .33;
    if (!ring.hidden) {
        const progress = clickAge / .33;
        ring.style.translate = clickLocation.map(value => value - 12 + "px").join(" ");
        ring.style.scale = .55 + progress * 1.2;
        ring.style.opacity = (1 - progress) * .85;
    }
    document.documentElement.getBoundingClientRect();
    const toastRoot = document.getElementById("tt-toast")?.openOrClosedShadowRoot;
    const settingsDoc = settingsFrame.contentDocument;
    const animations = [
        ...document.getAnimations(),
        ...(toastRoot?.getAnimations?.() ?? []),
        ...(settingsDoc?.getAnimations?.() ?? []),
    ];
    for (const animation of animations) {
        if (frame === 0) {
            animation.finish();
            continue;
        }
        if (!timedAnimations.has(animation)) {
            timedAnimations.set(animation, at);
            animation.pause();
        }
        animation.currentTime = (at - timedAnimations.get(animation)) * 1000 + .01;
    }

    // Apply virtual Apple studio camera lens & Opening/Closing Brand Bookend
    applyCameraAndBookends(at);
}

window.ttDemo = {
    seek,
    inspect: () => {
        const scheduler = tabs.get("scheduler");
        const nestedTabOpacity = scheduler ? Number(getComputedStyle(scheduler).opacity) : 0;
        const collapsedCounts = [...tabStrip.querySelectorAll('[tt-twisty="closed"] .tt-count')]
            .filter(badge => badge.getClientRects().length && Number(getComputedStyle(badge).opacity) === 1)
            .map(badge => badge.textContent);
        const toastHost = document.getElementById("tt-toast");
        const toastRoot = toastHost?.openOrClosedShadowRoot ?? null;
        const toastBox = toastRoot?.querySelector("div") ?? null;
        const toastVisible = !!toastHost?.isConnected && !!toastBox && Number(getComputedStyle(toastBox).opacity) > 0.5;
        const sortOverlay = document.getElementById("tt-sort-confirm-overlay");
        const sDoc = settingsFrame.contentDocument;
        const settingsOpen = settingsFrame.classList.contains("is-open");

        // Verify guide line X alignment (first column line insetInlineStart === "18px", i.e. x=19px center!)
        const vitalsFirstLine = tabs.get("vitals")?.querySelector(".tt-line");
        const guideFirstColStart = vitalsFirstLine?.style?.insetInlineStart || "";

        // Verify every visible root [tt-twisty] tab has an active 12px branch indicator bar ::after
        const rootTwistyTabs = [...workspaceSection.querySelectorAll(".tabbrowser-tab[tt-twisty]:not([tt-depth])")]
            .filter(el => !el.hasAttribute(C.ATTR.hidden));
        const allRootMarkersVisible = rootTwistyTabs.every(
            el => getComputedStyle(el, "::after").inlineSize === "12px" &&
                  getComputedStyle(el, "::after").blockSize === "3px"
        );

        const coreRect = $(".bookend-core")?.getBoundingClientRect();
        const logoRect = $(".bookend-logo-tile")?.getBoundingClientRect();
        const brandRect = $(".bookend-brand")?.getBoundingClientRect();
        const tagRect = bookendTaglineEl?.getBoundingClientRect();
        const bookendCentered =
            !bookendEl.hidden && coreRect && logoRect && brandRect && tagRect
                ? Math.abs((coreRect.left + coreRect.right) * 0.5 - 640) <= 2 &&
                  Math.abs((coreRect.top + coreRect.bottom) * 0.5 - 360) <= 2 &&
                  logoRect.right + 16 <= brandRect.left &&
                  brandRect.bottom <= tagRect.top + 2
                : true;
        const bookendLeftAligned =
            !bookendEl.hidden && brandRect && tagRect
                ? Math.abs(tagRect.left - brandRect.left) <= 2.5
                : true;
        const pageRect = $("#page")?.getBoundingClientRect();
        const toastBoxRect = toastBox?.getBoundingClientRect();
        const toastCornerAligned =
            !toastVisible ||
            (Boolean(pageRect && toastBoxRect) &&
             Math.abs(toastBoxRect.right - pageRect.right) <= 1.5 &&
             Math.abs(toastBoxRect.bottom - pageRect.bottom) <= 1.5);
        const superRect = !superEl.hidden ? superEl.getBoundingClientRect() : null;
        const subEl = $("#super-sub");
        const titleEl = $("#super-title");
        const superSingleLine =
            superEl.hidden ||
            (subEl.scrollHeight <= Math.ceil(parseFloat(getComputedStyle(subEl).lineHeight) * 1.35) &&
             titleEl.scrollHeight <= Math.ceil(parseFloat(getComputedStyle(titleEl).lineHeight) * 1.35) &&
             superRect.right <= 1264);

        const localeMenuOpen = !!sDoc?.querySelector("#tt-header-locale-menu.show");
        const cjkRe = /[\u4e00-\u9fff]/;
        const visibleTextSamples = [
            $("#PlacesToolbarItems")?.textContent || "",
            ...[...workspaceSection.querySelectorAll(".tabbrowser-tab")]
                .filter(el => !el.hasAttribute(C.ATTR.hidden))
                .map(el => $(".tab-label", el)?.textContent || ""),
            panel.hasAttribute("open") ? ($(".tt-nav-title-text", panel)?.textContent || "") : "",
            !superEl.hidden ? `${titleEl?.textContent || ""} ${subEl?.textContent || ""}` : "",
            !bookendEl.hidden ? `${$(".bookend-brand")?.textContent || ""} ${bookendTaglineEl.textContent || ""}` : "",
            toastVisible ? (toastRoot?.querySelector(".text")?.textContent || "") : "",
            sortOverlay ? (sortOverlay.textContent || "") : "",
            settingsOpen && !localeMenuOpen ? (sDoc?.querySelector("#tt-main-content")?.textContent || "") : "",
        ];
        const localePure = !IS_EN || localeMenuOpen || !visibleTextSamples.some(txt => cjkRe.test(txt));

        return {
            locale: LOCALE_TAG,
            localePure,
            page: gBrowser.selectedTab?.id,
            panel: panel.hasAttribute("open"),
            opacity: getComputedStyle(panel).opacity,
            preview: !preview.hidden,
            previewItemCount: preview.querySelectorAll("li").length,
            locked: panel.hasAttribute("locked"),
            viewMode: panel.dataset.viewMode || "tree",
            rowCount: panel.querySelectorAll(".tt-nav-tab").length,
            sortModalOpen: !!sortOverlay,
            sortModalTitle: sortOverlay?.querySelector(".tt-sort-confirm-title")?.textContent || "",
            aiBusy: !!panel.querySelector('.tt-nav-tool[data-action="ai"][data-busy="true"]'),
            virtualGroupCount: workspaceSection.querySelectorAll('[tt-virtual-group="true"]').length,
            dragActive: !dragGhostEl.hidden,
            invalidDropHighlighted: !!workspaceSection.querySelector("[data-demo-invalid-drop]"),
            settingsOpen,
            settingsOrderValue: sDoc?.querySelector("#tt-row-treeStandaloneOrder select")?.value || "",
            settingsActiveRoute: sDoc?.querySelector(".navbar-menu-item.active")?.dataset?.route || "",
            localeMenuOpen,
            bookendVisible: !bookendEl.hidden && Number(bookendEl.style.opacity) > 0.7,
            bookendBrand: !bookendEl.hidden ? ($(".bookend-brand")?.textContent || "") : "",
            bookendTagline: !bookendEl.hidden ? (bookendTaglineEl.textContent || "") : "",
            bookendCentered,
            bookendLeftAligned,
            superTitle: !superEl.hidden ? (titleEl?.textContent || "") : "",
            superSingleLine,
            guideFirstColStart,
            allRootMarkersVisible,
            hiddenChildren: tree.allNodes().filter(tab => tab.hasAttribute(C.ATTR.hidden)).map(tab => tab.id),
            collapsedCounts,
            openingNestedTab: nestedTabOpacity > 0 && nestedTabOpacity < 1,
            toastVisible,
            toastCornerAligned,
            toastText: toastRoot?.querySelector(".text")?.textContent || "",
        };
    },
};
