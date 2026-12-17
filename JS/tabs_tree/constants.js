/**
 * Tabs_Tree 常量定义、首选项工具、42 语言 UI 代理、虚拟分组页模板与 Author Sheet 样式表
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { SCRIPT_NAME, Services, document, i18n } = deps;

    const ATTR = {
        // 树结构本体属性（持久化保存于 SessionStore）
        parent: "tt-parent",
        collapsed: "tt-collapsed",
        virtualGroup: "tt-virtual-group",
        virtualSourceKey: "tt-virtual-source-key",
        virtualGroupColor: "tt-virtual-group-color",
        customTreeColor: "tt-custom-tree-color",
        virtualOpener: "tt-virtual-opener",
        virtualFallbackIcon: "tt-virtual-fallback-icon",
        virtualFolderIcon: "tt-virtual-folder-icon",
        // 渲染器派生状态属性（位于节点元素上）
        depth: "tt-depth",
        hasChildren: "tt-has-children",
        hidden: "tt-hidden",
        animating: "tt-animating",
        entering: "tt-entering",
        // 渲染器派生装饰属性（位于节点代表标签页上）
        twisty: "tt-twisty", // "open" | "closed"
        guides: "tt-guides",
        childStatus: "tt-child-status", // 折叠子节点存在放音/阻塞/提醒时："sound" | "blocked" | "attention" 空格组合
        // 拖拽放置目标高亮反馈
        dropTarget: "tt-drop-target",
    };

    const NODE_COMPUTED_ATTRS = [
        ATTR.depth,
        ATTR.hasChildren,
        ATTR.hidden,
        ATTR.animating,
        ATTR.entering,
        ATTR.childStatus,
    ];
    const CHILD_ATTENTION_SELECTOR =
        `.tabbrowser-tab[${ATTR.twisty}="closed"][${ATTR.childStatus}~="attention"]` +
        `:not([${ATTR.childStatus}~="sound"], [${ATTR.childStatus}~="blocked"])`;
    const tabNeedsAttention = (tab) => !tab.selected && tab.hasAttribute("attention");
    const STATUS_ATTRS = new Set([
        "soundplaying",
        "muted",
        "activemedia-blocked",
        "attention",
        "label",
    ]);
    const STORE_KEY = "TabsTree";
    const CREATED_AT_STORE_KEY = "TabsTreeCreatedAt";
    const HISTORY_WINDOW_STORE_KEY = "TabsTreeHistory";
    const SCROLL_WINDOW_STORE_KEY = "TabsTreeScroll";
    const HISTORY_TAB_ID_STORE_KEY = "TabsTreeHistoryId";
    const VIEW_COUNT_STORE_KEY = "TabsTreeViewCount";
    const DAY_MS = 24 * 60 * 60 * 1000;
    const VIEW_COUNT_RETENTION_MS = 7 * DAY_MS;
    const VIEW_COUNT_WINDOWS = Object.freeze({
        "1h": 60 * 60 * 1000,
        "1d": DAY_MS,
        "3d": 3 * DAY_MS,
        "7d": 7 * DAY_MS,
    });
    const DEFAULT_VIEW_COUNT_WINDOW = "7d";
    const resolveViewCountWindow = (key) => {
        const k = typeof key === "string" && Object.hasOwn(VIEW_COUNT_WINDOWS, key) ? key : DEFAULT_VIEW_COUNT_WINDOW;
        return { key: k, ms: VIEW_COUNT_WINDOWS[k] };
    };
    const TAB_SORT_MODES = Object.freeze([
        Object.freeze({ id: "views-desc", field: "views", order: "desc", labelKey: "viewsDesc", shortKey: "viewsDescShort" }),
        Object.freeze({ id: "accessed-desc", field: "accessed", order: "desc", labelKey: "accessedDesc", shortKey: "accessedDescShort" }),
        Object.freeze({ id: "accessed-asc", field: "accessed", order: "asc", labelKey: "accessedAsc", shortKey: "accessedAscShort" }),
        Object.freeze({ id: "created-desc", field: "created", order: "desc", labelKey: "createdDesc", shortKey: "createdDescShort" }),
        Object.freeze({ id: "created-asc", field: "created", order: "asc", labelKey: "createdAsc", shortKey: "createdAscShort" }),
    ]);
    const DEFAULT_SORT_MODE = "views-desc";
    const parseSortModeSpec = (modeOrOpts) => {
        if (modeOrOpts && typeof modeOrOpts === "object") {
            const match = TAB_SORT_MODES.find(
                (m) => m.field === modeOrOpts.field && m.order === modeOrOpts.order
            );
            if (match) {
                return match;
            }
        } else if (typeof modeOrOpts === "string") {
            const match = TAB_SORT_MODES.find((m) => m.id === modeOrOpts);
            if (match) {
                return match;
            }
        }
        return TAB_SORT_MODES.find((m) => m.id === DEFAULT_SORT_MODE);
    };
    const SECTION_CLASS = "zen-workspace-normal-tabs-section";
    const TAB_DROP_TYPE = "application/x-moz-tabbrowser-tab";
    const INDENT_PX = 28;
    const CHILD_DROP_ZONE = [0.25, 0.75]; // 行高中间 25% ~ 75% 区域触发“挂载为子标签”
    const DROP_LVL_STEP_PX = 14; // 跨缩进边界悬停时左右微晃切换目标层级的灵敏度步长（像素）
    const HOVER_EXPAND_DELAY_MS = 450; // 拖拽悬停在已折叠父节点中部的自动展开延迟
    const MAX_DEPTH_WALK = 1000;
    const MAX_PERSISTENT_ANCESTORS = 16;
    const PREF_BRANCH = "sine.tabs-tree.";
    const INCLUDE_PARENT_IN_COUNT = "includeParentInCount";
    const NAVIGATOR_ENABLED = "navigatorEnabled";
    const SIDEBAR_PREVIEW_ID = "tt-sidebar-tree-preview";
    const PREF_MAX_DEPTH = `${PREF_BRANCH}maxDepth`;
    const DEFAULT_MAX_DEPTH = 4;
    const TREE_COLORS = [
        "#faad14", "#5aa5ff", "#44c783", "#ad82ff", "#ff747a",
        "#39cacc", "#ed75bb", "#ff8a4c", "#7889f8", "#a9c84e",
    ];
    const FIXED_TREE_COLOR_KEYS = [
        "yellow", "blue", "green", "purple", "red",
        "cyan", "pink", "orange", "indigo", "lime",
    ];
    const FIXED_TREE_COLORS = Object.freeze({
        ...Object.fromEntries(FIXED_TREE_COLOR_KEYS.map((key, idx) => [key, TREE_COLORS[idx]])),
        gray: "#8e929e",
    });

    function getFixedTreeColor() {
        try {
            const choice = Services.prefs.getStringPref(`${PREF_BRANCH}treeColor`, "auto");
            return Object.hasOwn(FIXED_TREE_COLORS, choice) ? FIXED_TREE_COLORS[choice] : "";
        } catch (_) {
            return "";
        }
    }

    function getMaxTreeDepth() {
        try {
            const parsed = Number.parseInt(Services.prefs.getStringPref(PREF_MAX_DEPTH, ""), 10);
            if (Number.isFinite(parsed) && parsed >= 0) {
                return parsed;
            }
        } catch (_) {}
        return DEFAULT_MAX_DEPTH;
    }

    const DEFAULT_TREE_STANDALONE_ORDER = "mixed";

    function resolveTreeStandaloneOrder(raw) {
        const val = String(raw || "").trim().toLowerCase();
        return val === "trees-first" || val === "standalone-first" ? val : DEFAULT_TREE_STANDALONE_ORDER;
    }

    function getTreeStandaloneOrder() {
        try {
            return resolveTreeStandaloneOrder(
                Services.prefs.getStringPref(`${PREF_BRANCH}treeStandaloneOrder`, DEFAULT_TREE_STANDALONE_ORDER)
            );
        } catch (_) {
            return DEFAULT_TREE_STANDALONE_ORDER;
        }
    }

    function showNestedParentMarkers() {
        try {
            return Services.prefs.getStringPref(`${PREF_BRANCH}parentMarkerScope`, "top") === "all";
        } catch (_) {
            return false;
        }
    }

    const DEFAULT_BOOL_PREFS = Object.freeze({
        virtualGroup: true,
        virtualDestroyOnEmpty: true,
        dblclickToggle: true,
        hoverAutoExpand: false,
        hoverPreview: true,
        statusDot: true,
        restoreScrollPosition: true,
        showGuideLines: true,
        tintGuideLines: true,
        showParentMarker: true,
        showCollapsedCount: true,
        includeParentInCount: true,
        tintCollapsedCount: true,
        toolbarShowTabBack: true,
        toolbarShowTabForward: true,
        toolbarShowNavigatorToggle: false,
        autoSortByViewCount: false,
        navigatorEnabled: true,
        navigatorShowMore: true,
        navigatorShowTabBack: false,
        navigatorShowTabForward: false,
        navigatorShowAi: true,
        navigatorShowSortView: false,
        navigatorShowCollapse: true,
        navigatorShowExpand: true,
        navigatorShowClearWorkspace: false,
        navigatorShowLock: true,
        navigatorMoreShowTabBack: false,
        navigatorMoreShowTabForward: false,
        navigatorMoreShowAi: true,
        navigatorMoreShowSortView: true,
        navigatorMoreShowCollapse: true,
        navigatorMoreShowExpand: true,
        navigatorMoreShowClearWorkspace: true,
        navigatorMoreShowLock: true,
        menuShowMoveTo: true,
        menuShowToggle: false,
        menuShowTreeColor: true,
        menuShowBookmarkTree: true,
        menuShowCloseTree: false,
        menuShowCloseChildren: true,
        menuShowNewVirtualFolder: true,
        menuShowNewSubVirtualFolder: true,
        menuShowNest: true,
        menuShowMoveOut: true,
        menuShowDetach: true,
        menuShowCollapseAll: false,
        menuShowExpandAll: false,
        menuShowAiRenameTree: true,
        menuShowAiReorganizeTree: true,
        menuShowAiSelected: true,
        menuShowAiWorkspace: true,
        menuShowSortView: false,
        menuShowSortWorkspace: false,
        menuShowClearSelected: true,
        menuShowClearWorkspace: true,
        menuShowMore: true,
        menuMoreShowMoveTo: true,
        menuMoreShowToggle: false,
        menuMoreShowTreeColor: true,
        menuMoreShowBookmarkTree: true,
        menuMoreShowCloseTree: false,
        menuMoreShowCloseChildren: true,
        menuMoreShowNewVirtualFolder: true,
        menuMoreShowNewSubVirtualFolder: true,
        menuMoreShowNest: true,
        menuMoreShowMoveOut: true,
        menuMoreShowDetach: true,
        menuMoreShowCollapseAll: true,
        menuMoreShowExpandAll: true,
        menuMoreShowAiRenameTree: true,
        menuMoreShowAiReorganizeTree: true,
        menuMoreShowAiSelected: true,
        menuMoreShowAiWorkspace: true,
        menuMoreShowSortView: true,
        menuMoreShowSortWorkspace: true,
        menuMoreShowClearSelected: true,
        menuMoreShowClearWorkspace: true,
        autoRenameTreeOnChange: true,
    });

    function isOptEnabled(name, fallback = undefined) {
        const resolvedFallback =
            fallback !== undefined
                ? fallback
                : Object.hasOwn(DEFAULT_BOOL_PREFS, name)
                  ? DEFAULT_BOOL_PREFS[name]
                  : true;
        try {
            if (typeof Services.prefs.getBoolPref === "function") {
                return Services.prefs.getBoolPref(`${PREF_BRANCH}${name}`, resolvedFallback);
            }
        } catch (_) {}
        return resolvedFallback;
    }

    const TAB_EVENTS = [
        "TabOpen",
        "TabClose",
        "TabMove",
        "TabSelect",
        "TabPinned",
        "TabUnpinned",
        "TabGrouped",
        "TabUngrouped",
        "TabAttrModified",
        "ZenSplitViewTabsSplit",
        "ZenTabRemovedFromSplit",
        "TabGroupRemoved",
        "SSTabRestoring",
        "SSTabRestored",
    ];

    const UI_LABELS = new Proxy(
        {},
        {
            get(_, prop) {
                return i18n?.strings?.[prop] ?? "";
            },
        }
    );

    const VIRTUAL_GROUP_ICON = "chrome://browser/skin/zen-icons/folder.svg";

    const VIRTUAL_PAGE_FALLBACK_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><style>path{fill:#1d1e22}@media(prefers-color-scheme:dark){path{fill:#ececf0}}</style><path d="M6.075 2a2.75 2.75 0 0 1 2.096.969L9.47 4.5h4.28a2.75 2.75 0 0 1 2.75 2.75v5.5a2.75 2.75 0 0 1-2.75 2.75h-9.5a2.75 2.75 0 0 1-2.75-2.75v-8A2.75 2.75 0 0 1 4.25 2zM4.25 3.5C3.56 3.5 3 4.06 3 4.75v8c0 .69.56 1.25 1.25 1.25h9.5c.69 0 1.25-.56 1.25-1.25v-5.5C15 6.56 14.44 6 13.75 6H9.123a.75.75 0 0 1-.571-.265L7.027 3.94a1.25 1.25 0 0 0-.952-.44z"/></svg>'
    )}`;

    const TAB_DEPOSIT_EXT_ID = "tab-deposit@yxl.com";
    const TAB_DEPOSIT_INTENT_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_tt_intent`;
    const TAB_DEPOSIT_SOURCE_GROUP_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_source_group`;
    const TAB_DEPOSIT_TREE_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_tabs_tree`;
    const TAB_DEPOSIT_CONTEXT_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_tt_context_branch`;

    const NAMED_GROUP_COLOR_HEX = Object.freeze({
        yellow: "#eab308",
        gold: "#eab308",
        blue: "#3b82f6",
        red: "#ef4444",
        green: "#22c55e",
        purple: "#a855f7",
        violet: "#8b5cf6",
        pink: "#ec4899",
        magenta: "#ec4899",
        orange: "#f97316",
        indigo: "#6366f1",
        lime: "#84cc16",
        cyan: "#06b6d4",
        teal: "#14b8a6",
        turquoise: "#14b8a6",
        grey: "#94a3b8",
        gray: "#94a3b8",
    });

    const resolveGroupColorHex = (rawColor) => {
        if (!rawColor || typeof rawColor !== "string") {
            return "";
        }
        const trimmed = rawColor.trim().toLowerCase();
        if (!trimmed || trimmed === "default" || trimmed === "none") {
            return "";
        }
        if (NAMED_GROUP_COLOR_HEX[trimmed]) {
            return NAMED_GROUP_COLOR_HEX[trimmed];
        }
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
            if (trimmed.length === 4) {
                return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
            }
            return trimmed;
        }
        for (const [name, hex] of Object.entries(NAMED_GROUP_COLOR_HEX)) {
            if (trimmed.includes(name)) {
                return hex;
            }
        }
        return "";
    };

    const makeColorSwatchDataUri = (hexColor) => {
        const safe = resolveGroupColorHex(hexColor) || TREE_COLORS[0];
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="${safe}" stroke="rgb(128 128 128 / 0.35)" stroke-width="1"/></svg>`;
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    };

    const makeTintedFolderDataUri = (hexColor) => {
        const safeColor = resolveGroupColorHex(hexColor);
        if (!safeColor) {
            return "";
        }
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><path d="M6.075 2a2.75 2.75 0 0 1 2.096.969L9.47 4.5h4.28a2.75 2.75 0 0 1 2.75 2.75v5.5a2.75 2.75 0 0 1-2.75 2.75h-9.5a2.75 2.75 0 0 1-2.75-2.75v-8A2.75 2.75 0 0 1 4.25 2z" fill="${safeColor}" fill-opacity="0.24" stroke="${safeColor}" stroke-width="1.35" stroke-linejoin="round"/></svg>`;
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    };

    const CHILD_PAGE_FALLBACK_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><style>path,circle{stroke:#5a5d66;fill:none}@media(prefers-color-scheme:dark){path,circle{stroke:#a2a5b0}}</style><circle cx="8" cy="8" r="5.75" stroke-width="1.3"/><path d="M2.6 8h10.8M8 2.25c1.65 1.55 2.4 3.55 2.4 5.75S9.65 12.2 8 13.75C6.35 12.2 5.6 10.2 5.6 8S6.35 3.8 8 2.25z" stroke-width="1.15"/></svg>'
    )}`;

    /** HTML 文本转义字符表，避免在正则回调内重复分配临时对象。 */
    const HTML_ESCAPE_MAP = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    };
    const escapeHtml = (str) =>
        String(str ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);

    const unwrapTabIcon = (icon) => {
        if (!icon || typeof icon !== "string") {
            return "";
        }
        if (icon.startsWith("moz-remote-image:")) {
            try {
                const raw = new URL(icon).searchParams.get("url");
                if (raw) {
                    return raw;
                }
            } catch (_) {}
        }
        return icon;
    };

    const isDummyTabIcon = (icon) => {
        if (!icon || typeof icon !== "string" || icon === "about:blank") {
            return true;
        }
        if (
            icon.includes("blank.svg") ||
            /^chrome:\/\/global\/skin\/icons\/(?:defaultFavicon|page-portrait|globe)/i.test(icon) ||
            /^chrome:\/\/browser\/skin\/zen-icons\/selectable\/(?:globe|default|window)/i.test(icon) ||
            /^chrome:\/\/sine\/content\/.*\/icons\/(?:www|globe|page-portrait)\.svg/i.test(icon)
        ) {
            return true;
        }
        return false;
    };

    const isTabStripSafeIcon = (icon) =>
        Boolean(
            icon &&
                !isDummyTabIcon(icon) &&
                (/^data:image\/(?!svg\+xml)/i.test(icon) ||
                    icon === VIRTUAL_GROUP_ICON ||
                    (/^chrome:\/\/browser\/skin\/zen-icons\/selectable\//i.test(icon) &&
                        !/globe/i.test(icon)))
        );

    const needsAsyncIconResolution = (icon) =>
        Boolean(icon && !isDummyTabIcon(icon) && !isTabStripSafeIcon(icon));

    const prettySourceHost = (url) => {
        if (!url || typeof url !== "string") {
            return "";
        }
        try {
            const u = new URL(url);
            if (u.protocol === "about:") {
                return u.href;
            }
            return u.hostname ? u.hostname.replace(/^w{3}\./i, "") : url;
        } catch (_) {
            return url;
        }
    };

    const DEFAULT_TAB_FAVICON = "chrome://global/skin/icons/defaultFavicon.svg";
    const BLANK_TAB_FAVICON = "chrome://browser/skin/zen-icons/blank.svg";
    const TAB_FAVICON_PAINT_PROPS = Object.freeze([
        "fill",
        "fill-opacity",
        "stroke",
        "stroke-opacity",
    ]);
    const TAB_FAVICON_STYLE_PROPS = Object.freeze([
        "width",
        "height",
        "object-fit",
        "object-position",
        "color",
        "color-scheme",
        "background-color",
        "background-image",
        "background-position",
        "background-repeat",
        "background-size",
        "image-rendering",
        "filter",
        ...TAB_FAVICON_PAINT_PROPS,
    ]);

    const extractCssUrlValue = (cssVal) => {
        if (!cssVal || typeof cssVal !== "string" || cssVal === "none" || cssVal === "normal") {
            return "";
        }
        const trimmed = cssVal.trim();
        const dbl = /^url\(\s*"((?:\\.|[^"\\])*)"\s*\)/i.exec(trimmed);
        if (dbl?.[1]) {
            return dbl[1].replace(/\\(["\\])/g, "$1");
        }
        const sgl = /^url\(\s*'((?:\\.|[^'\\])*)'\s*\)/i.exec(trimmed);
        if (sgl?.[1]) {
            return sgl[1].replace(/\\(['\\])/g, "$1");
        }
        const bare = /^url\(\s*([^)"'\s]+)\s*\)/i.exec(trimmed);
        return bare?.[1] || "";
    };

    /**
     * 统一解析标签页真实显示的图标候选队列与渲染样式（供导航面板、右键菜单与虚拟父标签页内容共用）：
     * 1. 优先提取 CSS content: url(...) 替代图标（如自定义图标脚本的占位/覆盖规则）；
     * 2. 按顺序收集 img.src、tab[image]、currentSrc、mIconURL、gBrowser.getIcon、zenStaticIcon、
     *    会话恢复缓存与 Essential CSS 变量图标，过滤破损项与空白占位后以 defaultFavicon.svg 兜底；
     * 3. 同步提取 SVG 上下文着色属性（fill / stroke / opacity）及单色滤镜、圆角等呈现样式。
     */
    const resolveTabFaviconSpec = (tab, ownerWin = null) => {
        if (!tab) {
            return {
                original: null,
                style: null,
                paint: null,
                customPaint: null,
                hasCustomPaint: false,
                paintKey: "",
                customPaintKey: "",
                filter: "",
                borderRadius: "",
                objectFit: "",
                imageRendering: "",
                replacement: "",
                primarySource: DEFAULT_TAB_FAVICON,
                sources: [DEFAULT_TAB_FAVICON],
            };
        }
        const win =
            ownerWin ||
            tab.ownerGlobal ||
            tab.ownerDocument?.defaultView ||
            (typeof window !== "undefined" ? window : null);
        const original = tab.iconImage || tab.querySelector?.(".tab-icon-image") || null;
        let style = null;
        try {
            style =
                original && typeof win?.getComputedStyle === "function"
                    ? win.getComputedStyle(original)
                    : null;
        } catch (_) {}

        const replacement = unwrapTabIcon(extractCssUrlValue(style?.content || ""));
        const attrSrc = original?.getAttribute?.("src");
        const baseDocUri =
            win?.document?.baseURI || tab.ownerDocument?.baseURI || document?.baseURI || "";
        const rawOriginalSrc =
            attrSrc !== null && attrSrc !== undefined ? attrSrc : original?.src || "";
        const src =
            rawOriginalSrc && rawOriginalSrc !== baseDocUri ? unwrapTabIcon(rawOriginalSrc) : "";
        const rawLoadedSrc = original?.currentSrc || "";
        const loaded =
            (rawLoadedSrc && rawLoadedSrc !== baseDocUri ? unwrapTabIcon(rawLoadedSrc) : "") || src;
        let broken = false;
        try {
            broken = Boolean(original?.matches?.(":-moz-broken"));
        } catch (_) {}

        const rawBrowserIcon = tab.linkedBrowser?.mIconURL;
        const browserIcon = unwrapTabIcon(
            typeof rawBrowserIcon === "string" ? rawBrowserIcon : rawBrowserIcon?.spec || ""
        );
        let gbIcon = "";
        try {
            const gb = win?.gBrowser || (typeof gBrowser !== "undefined" ? gBrowser : null);
            if (typeof gb?.getIcon === "function") {
                gbIcon = unwrapTabIcon(gb.getIcon(tab) || "");
            }
        } catch (_) {}

        let essentialCssIcon = unwrapTabIcon(
            extractCssUrlValue(tab.style?.getPropertyValue?.("--zen-essential-tab-icon") || "")
        );
        if (!essentialCssIcon && tab.hasAttribute?.("zen-essential")) {
            try {
                const tabStyle =
                    typeof win?.getComputedStyle === "function" ? win.getComputedStyle(tab) : null;
                essentialCssIcon = unwrapTabIcon(
                    extractCssUrlValue(tabStyle?.getPropertyValue?.("--zen-essential-tab-icon") || "")
                );
            } catch (_) {}
        }
        const bgImageIcon =
            !replacement && (!src || src === BLANK_TAB_FAVICON)
                ? unwrapTabIcon(extractCssUrlValue(style?.getPropertyValue?.("background-image") || ""))
                : "";

        const candidates = [
            replacement,
            src,
            unwrapTabIcon(tab.getAttribute?.("image") || ""),
            loaded,
            browserIcon,
            gbIcon,
            unwrapTabIcon(tab.zenStaticIcon || ""),
            unwrapTabIcon(tab.getAttribute?.("zen-static-icon") || ""),
            unwrapTabIcon(tab._zenPinnedInitialState?.image || ""),
            unwrapTabIcon(tab.linkedBrowser?.__SS_restore_data?.image || ""),
            essentialCssIcon,
            bgImageIcon,
        ];

        const sources =
            replacement === DEFAULT_TAB_FAVICON
                ? [DEFAULT_TAB_FAVICON]
                : [
                      ...new Set(
                          candidates.filter(
                              (url) =>
                                  url &&
                                  url !== BLANK_TAB_FAVICON &&
                                  url !== "about:blank" &&
                                  url !== DEFAULT_TAB_FAVICON &&
                                  (!broken || (url !== loaded && url !== src))
                          )
                      ),
                      DEFAULT_TAB_FAVICON,
                  ];

        let paint = null;
        let customPaint = null;
        let hasCustomPaint = false;
        let paintKey = "";
        let customPaintKey = "";
        let filter = "";
        let borderRadius = "";
        let objectFit = "";
        let imageRendering = "";
        if (style) {
            const rawColor = style.getPropertyValue("color")?.trim() || "";
            const ctxProps =
                style.getPropertyValue("-moz-context-properties")?.trim().toLowerCase() || "";
            const allowCtxFill = !ctxProps || (ctxProps !== "none" && /\bfill\b/.test(ctxProps));
            const allowCtxStroke = !ctxProps || (ctxProps !== "none" && /\bstroke\b/.test(ctxProps));
            const rawFill = allowCtxFill ? style.getPropertyValue("fill")?.trim() || "" : "";
            const rawStroke = allowCtxStroke ? style.getPropertyValue("stroke")?.trim() || "" : "";
            const effectiveFill = rawFill && rawFill !== "none" ? rawFill : rawColor;
            const effectiveStroke = rawStroke && rawStroke !== "none" ? rawStroke : effectiveFill;
            paint = {
                fill: effectiveFill,
                "fill-opacity": style.getPropertyValue("fill-opacity")?.trim() || "1",
                stroke: effectiveStroke,
                "stroke-opacity": style.getPropertyValue("stroke-opacity")?.trim() || "1",
            };
            paintKey = `${paint.fill}|${paint["fill-opacity"]}|${paint.stroke}|${paint["stroke-opacity"]}`;
            hasCustomPaint = Boolean(
                (effectiveFill && rawColor && effectiveFill !== rawColor) ||
                    (effectiveStroke &&
                        rawColor &&
                        effectiveStroke !== rawColor &&
                        effectiveStroke !== effectiveFill)
            );
            if (hasCustomPaint) {
                customPaint = paint;
                customPaintKey = paintKey;
            }
            const rawFilter = style.getPropertyValue("filter")?.trim() || "";
            if (rawFilter && rawFilter !== "none") {
                filter = rawFilter;
            }
            borderRadius =
                style.getPropertyValue("border-radius")?.trim() ||
                style.getPropertyValue("border-top-left-radius")?.trim() ||
                "";
            objectFit = style.getPropertyValue("object-fit")?.trim() || "";
            imageRendering = style.getPropertyValue("image-rendering")?.trim() || "";
        }

        return {
            original,
            style,
            paint,
            customPaint,
            hasCustomPaint,
            paintKey,
            customPaintKey,
            filter,
            borderRadius,
            objectFit,
            imageRendering,
            replacement,
            primarySource: sources[0] || DEFAULT_TAB_FAVICON,
            sources,
        };
    };

    const SVG_CONTEXT_PAINT_ATTR_RE =
        /((?<![\w-])(?:fill|stroke)(?:-opacity)?\s*(?:=\s*["']|:)\s*)context-(fill|stroke)(-opacity)?\b[^"'<>;!}]*/gi;

    const adaptSvgSourceText = (svgText, contextPaint = null) => {
        if (!svgText || !/<svg[\s>]/i.test(svgText)) {
            return "";
        }
        const hasContextPaint = Boolean(
            contextPaint &&
                typeof contextPaint === "object" &&
                (contextPaint.fill || contextPaint.stroke)
        );
        let usedCurrentColorFallback = false;
        let adapted = svgText.replace(
            SVG_CONTEXT_PAINT_ATTR_RE,
            (_match, prefix, property, opacity = "") => {
                const key = property.toLowerCase() + (opacity ? opacity.toLowerCase() : "");
                if (hasContextPaint) {
                    const raw = typeof contextPaint[key] === "string" ? contextPaint[key].trim() : "";
                    if (opacity) {
                        return prefix + (raw || "1");
                    }
                    if (raw && raw !== "none") {
                        return prefix + raw;
                    }
                    const alt =
                        typeof contextPaint.fill === "string" &&
                        contextPaint.fill.trim() &&
                        contextPaint.fill.trim() !== "none"
                            ? contextPaint.fill.trim()
                            : "";
                    if (alt) {
                        return prefix + alt;
                    }
                }
                if (opacity) {
                    return prefix + "1";
                }
                usedCurrentColorFallback = true;
                return prefix + "currentColor";
            }
        );
        if (/context-(?:fill|stroke)/i.test(adapted)) {
            const fallbackPaint =
                hasContextPaint && contextPaint.fill && contextPaint.fill !== "none"
                    ? contextPaint.fill.trim()
                    : "currentColor";
            if (fallbackPaint === "currentColor") {
                usedCurrentColorFallback = true;
            }
            adapted = adapted
                .replace(
                    /context-fill-opacity/gi,
                    hasContextPaint && contextPaint["fill-opacity"] ? contextPaint["fill-opacity"] : "1"
                )
                .replace(
                    /context-stroke-opacity/gi,
                    hasContextPaint && contextPaint["stroke-opacity"] ? contextPaint["stroke-opacity"] : "1"
                )
                .replace(/context-fill\b[^"'<>;!}]*/gi, fallbackPaint)
                .replace(/context-stroke\b[^"'<>;!}]*/gi, fallbackPaint);
        }
        const hasInternalColor =
            /\bcolor\s*=\s*["'][^"']+["']/i.test(adapted) || /[{;"'\s]color\s*:/i.test(adapted);
        if (
            (usedCurrentColorFallback || (/\bcurrentColor\b/i.test(adapted) && !hasInternalColor)) &&
            !/prefers-color-scheme:\s*dark/i.test(adapted)
        ) {
            const rootRule =
                !usedCurrentColorFallback &&
                hasContextPaint &&
                contextPaint.fill &&
                contextPaint.fill !== "none"
                    ? `:root{color:${contextPaint.fill.trim()}}`
                    : ":root{color:#1d1e22}@media(prefers-color-scheme:dark){:root{color:#ececf0}}";
            adapted = adapted.replace(/(<svg\b[^>]*>)/i, `$1<style>${rootRule}</style>`);
        }
        return adapted;
    };

    const adaptSvgTextForImg = (svgText, contextPaint = null) => {
        const adapted = adaptSvgSourceText(svgText, contextPaint);
        return adapted ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(adapted)}` : "";
    };

    const adaptSvgUriForImg = (svgUri, contextPaint = null) => {
        if (!svgUri || !/^data:image\/svg\+xml/i.test(svgUri)) {
            return svgUri;
        }
        try {
            const comma = svgUri.indexOf(",");
            if (comma < 0) return svgUri;
            const payload = svgUri.slice(comma + 1);
            const isBase64 = /;base64\b/i.test(svgUri.slice(0, comma));
            const normalizedB64 = isBase64
                ? (payload.includes("%") ? decodeURIComponent(payload) : payload).replace(/\s+/g, "")
                : "";
            const svg = isBase64
                ? new TextDecoder().decode(
                      Uint8Array.from(atob(normalizedB64), (char) => char.charCodeAt(0))
                  )
                : decodeURIComponent(payload.replace(/%(?![\da-f]{2})/gi, "%25"));
            const adapted = adaptSvgSourceText(svg, contextPaint);
            if (adapted && adapted !== svg) {
                return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(adapted)}`;
            }
        } catch (_) {}
        return svgUri;
    };

    const arrayBufferToBase64 = (buffer) => {
        if (typeof btoa !== "function") {
            return "";
        }
        const bytes = new Uint8Array(buffer);
        const chunk = 0x8000;
        let binary = "";
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(binary);
    };

    const VIRTUAL_STUB_MASK = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="64" viewBox="0 0 2 64"><path d="M1 1V64" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>'
    )}")`;
    const treeGuideElbowPath = (width, height) => {
        const endX = width - 1;
        const endY = height - 1;
        const radius = Math.min(7, endX - 1);
        return `M 1 -2 V ${endY - radius} A ${radius} ${radius} 0 0 0 ${1 + radius} ${endY} H ${endX}`;
    };
    const makeTreeGuideElbowMask = (width, height) =>
        `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${treeGuideElbowPath(width, height)}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`
        )}")`;
    const VIRTUAL_ELBOW_MASK_12 = makeTreeGuideElbowMask(12, 256);
    const VIRTUAL_ELBOW_MASK_14 = makeTreeGuideElbowMask(14, 256);
    const NAV_ELBOW_WIDTH = 10;
    const NAV_ELBOW_HEIGHT = 10;
    const NAV_COMPACT_ELBOW_WIDTH = 5;

    const VIRTUAL_PAGE_VERSION = "16";

    const VIRTUAL_PAGE_CSS =
        ":root{font-family:system-ui,-apple-system,sans-serif;background:light-dark(#f6f7f9,#202020);color:light-dark(#1d1e22,#e2e2e2)}" +
        "[hidden]{display:none !important}" +
        "body{margin:0;min-height:100vh;padding:36px 24px 64px;box-sizing:border-box;display:flex;align-items:center;justify-content:center}" +
        "main{width:min(380px,calc(100vw - 48px));display:flex;flex-direction:column;align-items:stretch;gap:0}" +
        ".source-card{appearance:none;font:inherit;width:100%;min-height:36px;display:flex;align-items:center;gap:9px;padding:7px 12px;box-sizing:border-box;border-radius:9px;background:light-dark(#e3e5ea,#464645);color:light-dark(#1d1e22,#e2e2e2);border:0 !important;box-shadow:inset 0 0 0 1px light-dark(rgba(0,0,0,.06),rgba(255,255,255,.055));text-shadow:none;text-align:start;cursor:pointer;transition:background-color .15s ease,color .15s ease,transform .12s ease}" +
        ".source-card:hover{background:light-dark(#d7dae1,#50504f);color:light-dark(#111215,#ffffff)}" +
        ".source-card:active{transform:scale(.992)}" +
        ".source-card:focus-visible,.tree-item:focus-visible,.info-btn:focus-visible{outline:2px solid light-dark(#2c2e33,#8f9199);outline-offset:2px}" +
        ".source-card>*,.tree-item>*,.info-btn>*{pointer-events:none}" +
        ".source-favicon{width:16px;height:16px;flex-shrink:0;border-radius:4px;object-fit:contain;display:block}" +
        ".source-title{flex:1;font-size:13.5px;font-weight:500;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}" +
        ".children-section{width:100%;padding:0;margin:0;box-sizing:border-box;background:transparent;border:0 !important}" +
        ".tree-list{position:relative;display:flex;flex-direction:column;padding-top:2px}" +
        `.tree-list::before{content:"";position:absolute;inset-inline-start:19px;top:1px;width:2px;height:1px;pointer-events:none;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_STUB_MASK} left top/2px 64px no-repeat}` +
        ".tree-row{position:relative;display:flex;align-items:stretch;min-height:38px;contain:layout style}" +
        ".tree-guides{position:relative;flex-shrink:0;pointer-events:none}" +
        ".tl-full{position:absolute;top:0;bottom:0;width:2px;background:light-dark(#cfd2da,#48484f)}" +
        `.tl-elbow{position:absolute;top:0;height:calc(50% + 1px);width:12px;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_ELBOW_MASK_12} left bottom/12px 256px no-repeat}` +
        `.tl-elbow.tl-elbow-deep{width:14px;mask-image:${VIRTUAL_ELBOW_MASK_14};mask-size:14px 256px}` +
        ".tl-elbow:dir(rtl){scale:-1 1}" +
        `.tl-stub{position:absolute;top:calc(100% - 1px);bottom:0;width:2px;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_STUB_MASK} left top/2px 64px no-repeat}` +
        ".tree-item{appearance:none;font:inherit;flex:1;min-width:0;min-height:34px;border:0 !important;background:transparent;color:light-dark(#1d1e22,#dcdce0);display:flex;align-items:center;gap:9px;padding:7px 12px 7px 6px;margin:2px 0;box-sizing:border-box;border-radius:9px;cursor:pointer;text-align:start;transition:background-color .14s ease,color .14s ease}" +
        ".tree-item:hover{background:light-dark(rgba(0,0,0,.055),#303030);color:light-dark(#111215,#f0f0f3)}" +
        ".tree-item:active{transform:scale(.995)}" +
        ".tree-item[data-active]{background:light-dark(rgba(0,0,0,.075),#393939);color:light-dark(#111215,#ffffff)}" +
        ".tree-item[data-pending] .item-title{opacity:.68}" +
        ".item-favicon{width:16px;height:16px;flex-shrink:0;border-radius:4px;object-fit:contain;display:block}" +
        "@media(prefers-color-scheme:dark){.item-favicon[data-mono-invert],.source-favicon[data-mono-invert]{filter:invert(1)}}" +
        ".item-title{flex:1;min-width:0;font-size:13.5px;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
        ".item-sound{width:6px;height:6px;border-radius:50%;flex-shrink:0;background:#4ac26b}" +
        ".item-fold{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;height:19px;min-width:19px;padding:0 7px;box-sizing:border-box;border-radius:9999px;corner-shape:round;background:light-dark(rgb(0 0 0 / .065),#2a2a2c);color:light-dark(#57606a,rgb(255 255 255 / .58));font-size:12px;font-weight:normal;font-variant-numeric:tabular-nums;line-height:1}" +
        ".tree-item[data-active] .item-fold{background:light-dark(rgb(0 0 0 / .08),#242424)}" +
        ".info-wrap{position:fixed;right:16px;bottom:16px;z-index:20}" +
        ".info-btn{appearance:none;width:20px;height:20px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:transparent;color:light-dark(#6c6e75,#aeaeac);border:0 !important;box-shadow:none;cursor:pointer;transition:color .15s ease}" +
        ".info-wrap:hover .info-btn,.info-btn:focus-visible{background:transparent;border:0 !important;box-shadow:none;color:light-dark(#2c2e33,#ececf0)}" +
        ".info-tooltip{position:absolute;right:0;bottom:calc(100% + 4px);width:max-content;max-width:calc(100vw - 32px);white-space:pre-line;padding:6px 10px;border-radius:8px;font-size:12px;line-height:1.45;text-align:start;background:light-dark(#e8eaef,#2b2b2e);color:light-dark(#2c2e33,#d8d9de);border:0 !important;box-shadow:none;opacity:0;visibility:hidden;transform:translateY(2px);pointer-events:none;transition:opacity .15s ease,transform .15s ease,visibility .15s ease}" +
        ".info-wrap:hover .info-tooltip,.info-btn:focus-visible+.info-tooltip{opacity:1;visibility:visible;transform:translateY(0)}" +
        ".autocopy-notification,.autocopy-notification.hide{display:none !important;position:fixed !important;width:0 !important;height:0 !important;margin:0 !important;padding:0 !important;overflow:hidden !important;visibility:hidden !important;pointer-events:none !important}";

    const VIRTUAL_INFO_ICON_SVG =
        '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.5"/><circle cx="8" cy="4.75" r=".6" fill="currentColor" stroke="none"/></svg>';

    const sanitizeCssTokenValue = (val) =>
        typeof val === "string" ? val.replace(/["'<>;&{}]/g, "").trim() : "";

    const buildVirtualFaviconHtmlAttrs = (item) => {
        if (!item || typeof item !== "object") {
            return "";
        }
        const filter = sanitizeCssTokenValue(item.iconFilter);
        const radius = sanitizeCssTokenValue(item.iconRadius);
        const fit = sanitizeCssTokenValue(item.iconFit);
        const rendering = sanitizeCssTokenValue(item.iconRendering);
        const monoAttr = filter === "invert(1)" ? " data-mono-invert" : "";
        const decls = [];
        if (filter && filter !== "invert(1)" && filter !== "none") {
            decls.push(`filter:${filter}`);
        }
        if (radius && radius !== "4px") {
            decls.push(`border-radius:${radius}`);
        }
        if (fit && fit !== "contain" && fit !== "fill") {
            decls.push(`object-fit:${fit}`);
        }
        if (rendering && rendering !== "auto") {
            decls.push(`image-rendering:${rendering}`);
        }
        const styleAttr = decls.length ? ` style="${escapeHtml(decls.join(";"))}"` : "";
        return monoAttr + styleAttr;
    };

    /** 将虚拟页提示按句/分句拆分为“一行一句”，配合 white-space:pre-line 与紧凑气泡展示。 */
    const formatNoticeTooltip = (notice) =>
        String(notice ?? "")
            .replace(/\s*[；;؛·]\s*|。(?=\S)|\. (?=\S)| (?=และจะ)/g, "\n")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, idx) => (idx > 0 ? line.replace(/^[a-z]/, (ch) => ch.toUpperCase()) : line))
            .join("\n");

    /** 将初始子标签树节点列表序列化为 HTML（仅包含本页按钮树，具体实时增删更新由 frame script 增量刷新）。 */
    const renderInitialVirtualChildrenHtml = (children) => {
        if (!Array.isArray(children) || !children.length) {
            return "";
        }
        const colX = (col) => (col === 0 ? 19 : col * 28 + 17);
        const parts = new Array(children.length);
        for (let idx = 0; idx < children.length; idx++) {
            const item = children[idx];
            const depth = Math.max(1, Number(item.depth) || 1);
            const continues = Array.isArray(item.continues) ? item.continues : [];
            let guidesHtml = "";
            for (let col = 0; col < depth - 1; col++) {
                if (continues[col]) {
                    guidesHtml += `<span class="tl-full" style="inset-inline-start:${colX(col)}px"></span>`;
                }
            }
            const ownX = colX(depth - 1);
            if (continues[depth - 1]) {
                guidesHtml += `<span class="tl-full" style="inset-inline-start:${ownX}px"></span>`;
            }
            if (!continues[depth - 1] || item.selected) {
                const cls = depth >= 2 ? "tl-elbow tl-elbow-deep" : "tl-elbow";
                guidesHtml += `<span class="${cls}" style="inset-inline-start:${ownX}px"></span>`;
            }
            if (item.stub) {
                guidesHtml += `<span class="tl-stub" style="inset-inline-start:${colX(depth)}px"></span>`;
            }
            const icon =
                item.iconUrl && /^data:image\//i.test(item.iconUrl)
                    ? item.iconAlreadyAdapted
                        ? item.iconUrl
                        : adaptSvgUriForImg(item.iconUrl)
                    : CHILD_PAGE_FALLBACK_ICON;
            const iconAttrs = buildVirtualFaviconHtmlAttrs(item);
            const safeTitle = escapeHtml(item.title || "");
            const safeTip = escapeHtml(
                item.url ? `${item.title || ""}\n${item.url}` : item.title || ""
            );
            const safeKey = escapeHtml(item.key || "");
            const activeAttr = item.selected ? " data-active" : "";
            const pendingAttr = item.pending ? " data-pending" : "";
            const foldCount = Number(item.foldCount) || 0;
            const foldText = foldCount > 99 ? "99+" : foldCount > 0 ? String(foldCount) : "•••";
            const metaHtml =
                (item.sound ? '<span class="item-sound" aria-hidden="true"></span>' : "") +
                (item.collapsed ? `<span class="item-fold" aria-hidden="true">${foldText}</span>` : "");
            parts[idx] = `<div class="tree-row"><div class="tree-guides" style="width:${depth * 28 + 4}px">${guidesHtml}</div><button type="button" class="tree-item" data-tt-switch-child="${safeKey}" title="${safeTip}"${activeAttr}${pendingAttr}><img class="item-favicon" src="${escapeHtml(icon)}" decoding="async"${iconAttrs} alt=""><span class="item-title">${safeTitle}</span>${metaHtml}</button></div>`;
        }
        return parts.join("");
    };

    const makeVirtualGroupURI = (
        groupTitle,
        sourceTitle = "",
        iconUrl = "",
        children = [],
        { noticeText = "", jumpTitle = "", sourceIconFilter = "", sourceIconRadius = "" } = {}
    ) => {
        const s = i18n?.strings || {};
        const locale = i18n?.locale || "zh-CN";
        const dir = i18n?.isRtl ? "rtl" : "ltr";
        const safeLang = escapeHtml(locale);
        const safePageTitle = escapeHtml(groupTitle || s.virtualGroup || "虚拟分支");
        const safeSourceTitle = escapeHtml(sourceTitle || s.sourceTab || "来源标签");
        const safeJumpTitle = escapeHtml(jumpTitle || s.virtualJumpTitle || "点击跳转到来源标签");
        const rawNotice =
            noticeText ||
            s.virtualNotice ||
            "此页面为标签树自动生成的虚拟分支；下级标签全部关闭或移出后将自动销毁";
        const safeNotice = escapeHtml(rawNotice);
        const safeTooltip = escapeHtml(formatNoticeTooltip(rawNotice));
        const pageIcon =
            iconUrl && /^data:image\//i.test(iconUrl) ? adaptSvgUriForImg(iconUrl) : VIRTUAL_PAGE_FALLBACK_ICON;
        const safeIcon = escapeHtml(pageIcon);
        const sourceIconAttrs = buildVirtualFaviconHtmlAttrs({
            iconFilter: sourceIconFilter,
            iconRadius: sourceIconRadius,
        });
        const childrenHtml = renderInitialVirtualChildrenHtml(children);
        const childrenHidden = childrenHtml ? "" : " hidden";
        const html = `<!doctype html><html data-tt-virtual-group="${VIRTUAL_PAGE_VERSION}" data-tt-lang="${safeLang}" lang="${safeLang}" dir="${dir}"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="darkreader-lock"><style class="darkreader" media="none"></style><title>${safePageTitle}</title><style>${VIRTUAL_PAGE_CSS}</style></head><body><main><button type="button" class="source-card" data-tt-jump-opener title="${safeJumpTitle}"><img class="source-favicon" src="${safeIcon}" decoding="async"${sourceIconAttrs} alt=""><span class="source-title">${safeSourceTitle}</span></button><section class="children-section" data-tt-children-section${childrenHidden}><div class="tree-list" role="tree">${childrenHtml}</div></section></main><div class="info-wrap"><button type="button" class="info-btn" aria-label="${safeNotice}" aria-describedby="tt-info-tip">${VIRTUAL_INFO_ICON_SVG}</button><div id="tt-info-tip" class="info-tooltip" role="tooltip">${safeTooltip}</div></div></body></html>`;
        return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    };

    const zenUiMenuIcon = (body, viewBox = "0 0 18 18", strokeWidth = "1.5") =>
        `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="${viewBox}"><g fill="none" stroke="context-fill" stroke-opacity="context-fill-opacity" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`
        )}")`;

    const TREE_TOOL_ICON_POINTS = {
        divider: "2.75 9 15.25 9",
        collapse: ["5.75 2.75 9 6 12.25 2.75", "5.75 15.25 9 12 12.25 15.25"],
        expand: ["5.75 5.75 9 2.5 12.25 5.75", "5.75 12.25 9 15.5 12.25 12.25"],
    };
    // 与 Web Bookmarkline 工具栏弹窗 AI 按钮图标保持一致（viewBox 0 0 24 24）
    const AI_TOOL_ICON_SPEC = {
        viewBox: "0 0 24 24",
        strokeWidth: "2",
        elements: [
            [
                "path",
                {
                    d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z",
                },
            ],
            ["path", { d: "M20 2v4" }],
            ["path", { d: "M22 4h-4" }],
            ["circle", { cx: "4", cy: "20", r: "2" }],
        ],
    };
    const specToMenuIcon = (spec, strokeWidth = spec.strokeWidth || "1.5") => {
        const body = spec.elements
            .map(([tag, attrs]) => {
                const mapped = { ...attrs };
                if (mapped.fill === "currentColor") {
                    mapped.fill = "context-fill";
                    if (!("fill-opacity" in mapped)) {
                        mapped["fill-opacity"] = "context-fill-opacity";
                    }
                }
                const pairs = Object.entries(mapped)
                    .map(([k, v]) => `${k}="${v}"`)
                    .join(" ");
                return `<${tag} ${pairs}/>`;
            })
            .join("");
        return zenUiMenuIcon(body, spec.viewBox, strokeWidth);
    };
    const AI_MENU_ICON_SVG = specToMenuIcon(AI_TOOL_ICON_SPEC, AI_TOOL_ICON_SPEC.strokeWidth);
    const treeToolMenuIcon = (action) => zenUiMenuIcon(
        [TREE_TOOL_ICON_POINTS.divider, ...TREE_TOOL_ICON_POINTS[action]]
            .map(points => `<polyline points="${points}"/>`)
            .join("")
    );

    // 与 Zen Browser 原生后退/前进图标保持完全一致（18x18 旋转 90/-90 度为向上/向下箭头）
    const TAB_HISTORY_ARROW_PATH =
        "M7.47 3.22a.75.75 0 1 1 1.06 1.06L4.56 8.25h10.69a.75.75 0 0 1 0 1.5H4.56l3.97 3.97a.75.75 0 1 1-1.06 1.06L2.22 9.53a.75.75 0 0 1-.165-.812l.004-.01q.018-.04.042-.078a.8.8 0 0 1 .119-.16z";
    const TAB_HISTORY_ROTATIONS = Object.freeze({
        back: 90,
        forward: -90,
    });
    const NAVIGATOR_TOGGLE_ICON_URI = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18" fill="context-fill" fill-opacity="context-fill-opacity"><path fill-rule="evenodd" clip-rule="evenodd" d="M3.6 1.5h1.8A2.1 2.1 0 0 1 7.5 3.6v1.8A2.1 2.1 0 0 1 5.4 7.5H3.6A2.1 2.1 0 0 1 1.5 5.4V3.6A2.1 2.1 0 0 1 3.6 1.5zM3.6 3a.6.6 0 0 0-.6.6v1.8a.6.6 0 0 0 .6.6h1.8a.6.6 0 0 0 .6-.6V3.6a.6.6 0 0 0-.6-.6H3.6z"/><rect x="8.5" y="3.75" width="8" height="1.5" rx="0.75"/><rect x="9.25" y="8.75" width="7.25" height="1.5" rx="0.75"/><rect x="9.25" y="13.5" width="7.25" height="1.5" rx="0.75"/><path d="M3.75 6.75h1.5V8a.75.75 0 0 0 .75.75h1.25a.75.75 0 0 1 0 1.5H6c-.27 0-.52-.04-.75-.12v2.62a.75.75 0 0 0 .75.75h1.25a.75.75 0 0 1 0 1.5H6A2.25 2.25 0 0 1 3.75 12.75z"/></svg>`
    )}")`;

    const TAB_HISTORY_ICON_URIS = Object.freeze(
        Object.fromEntries(
            Object.entries(TAB_HISTORY_ROTATIONS).map(([dir, deg]) => [
                dir,
                `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                    `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="context-fill" fill-opacity="context-fill-opacity" viewBox="0 0 18 18"><g transform="rotate(${deg} 9 9)"><path d="${TAB_HISTORY_ARROW_PATH}"/></g></svg>`
                )}")`,
            ])
        )
    );

    const SORT_VIEW_TOOL_ICON_SPEC = Object.freeze({
        viewBox: "0 0 18 18",
        elements: Object.freeze([
            ["path", { d: "M2.5 4.25h5" }],
            ["path", { d: "M2.5 9h3.75" }],
            ["path", { d: "M2.5 13.75h5" }],
            ["circle", { cx: "12.25", cy: "9", r: "4.35" }],
            ["path", { d: "M12.25 6.8v2.35l1.55 1" }],
        ]),
    });

    const SORT_TABS_TOOL_ICON_SPEC = Object.freeze({
        viewBox: "0 0 18 18",
        elements: Object.freeze([
            ["path", { d: "M5.75 14.5v-11" }],
            ["polyline", { points: "3.25 6 5.75 3.5 8.25 6" }],
            ["path", { d: "M12.25 3.5v11" }],
            ["polyline", { points: "9.75 12 12.25 14.5 14.75 12" }],
        ]),
    });

    const MORE_TOOL_ICON_SPEC = Object.freeze({
        viewBox: "0 0 18 18",
        elements: Object.freeze([
            ["circle", { cx: "9", cy: "4", r: "1.35", fill: "currentColor", stroke: "none" }],
            ["circle", { cx: "9", cy: "9", r: "1.35", fill: "currentColor", stroke: "none" }],
            ["circle", { cx: "9", cy: "14", r: "1.35", fill: "currentColor", stroke: "none" }],
        ]),
    });

    const CLEAR_WORKSPACE_TOOL_ICON_SPEC = Object.freeze({
        viewBox: "0 0 18 18",
        elements: Object.freeze([
            ["rect", { x: "2.75", y: "2.75", width: "3.25", height: "3.25", rx: "0.9" }],
            ["line", { x1: "7.75", y1: "4.375", x2: "10.75", y2: "4.375" }],
            ["rect", { x: "2.75", y: "7.75", width: "3.25", height: "3.25", rx: "0.9" }],
            ["line", { x1: "11.5", y1: "9.375", x2: "15.25", y2: "9.375" }],
            ["line", { x1: "8", y1: "14.25", x2: "15.25", y2: "14.25" }],
            ["line", { x1: "2.75", y1: "15.25", x2: "15.25", y2: "2.75" }],
        ]),
    });

    const MENU_ICON_SVGS = {
        menu: zenUiMenuIcon(
            '<rect x="2.25" y="2.25" width="4.5" height="4.5" rx="1.35"/><line x1="9.25" y1="4.5" x2="15.75" y2="4.5"/><path d="M4.5 6.75v6a1.5 1.5 0 0 0 1.5 1.5h1.25"/><path d="M4.5 7.75v.25a1.5 1.5 0 0 0 1.5 1.5h1.25"/><line x1="10" y1="9.5" x2="15.75" y2="9.5"/><line x1="10" y1="14.25" x2="15.75" y2="14.25"/>'
        ),
        moveTo: zenUiMenuIcon(
            '<path d="M2.75 4.25h4.25"/><path d="M5 4.25v6a1.5 1.5 0 0 0 1.5 1.5h4.25"/><polyline points="8.5 9.25 11 11.75 8.5 14.25"/><line x1="12.75" y1="6.75" x2="15.5" y2="6.75"/><line x1="12.75" y1="11.75" x2="15.5" y2="11.75"/>'
        ),
        collapseTree: zenUiMenuIcon(
            '<line x1="3" y1="3.5" x2="15" y2="3.5"/><path d="M9 15V7.25"/><polyline points="5.5 10.5 9 7 12.5 10.5"/>'
        ),
        expandTree: zenUiMenuIcon(
            '<line x1="3" y1="3.5" x2="15" y2="3.5"/><path d="M9 7v7.75"/><polyline points="5.5 11.5 9 15 12.5 11.5"/>'
        ),
        closeTree: zenUiMenuIcon(
            '<path d="M5.75 2.25h7.5a2 2 0 0 1 2 2v4"/><path d="M8.5 15.25H4.25a2 2 0 0 1-2-2v-6.5a2 2 0 0 1 2-2h6.5a2 2 0 0 1 2 2v1.75"/><line x1="11.25" y1="11.25" x2="15.5" y2="15.5"/><line x1="15.5" y1="11.25" x2="11.25" y2="15.5"/>'
        ),
        closeChildren: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><path d="M5.25 3.5v6.75a2 2 0 0 0 2 2h1.25"/><line x1="11" y1="10" x2="15.25" y2="14.25"/><line x1="15.25" y1="10" x2="11" y2="14.25"/>'
        ),
        newVirtualFolder: zenUiMenuIcon(
            '<path d="M3.25 7.25V5a1.75 1.75 0 0 1 1.75-1.75h1.85a1.4 1.4 0 0 1 1.1.53l.95 1.22h1.35"/><path d="M15.5 8.25v5a1.75 1.75 0 0 1-1.75 1.75H5a1.75 1.75 0 0 1-1.75-1.75"/><line x1="1.75" y1="10.25" x2="10.25" y2="10.25"/><polyline points="8 8 10.25 10.25 8 12.5"/><line x1="13.75" y1="2" x2="13.75" y2="5.5"/><line x1="12" y1="3.75" x2="15.5" y2="3.75"/>'
        ),
        newSubVirtualFolder: zenUiMenuIcon(
            '<rect x="2" y="2" width="3.6" height="3.6" rx="1"/><path d="M3.8 5.6v4.9a1.5 1.5 0 0 0 1.5 1.5h1.45"/><path d="M6.75 8.65a1.4 1.4 0 0 1 1.4-1.4h1.8a1.2 1.2 0 0 1 .94.45l.66.95h2.8a1.4 1.4 0 0 1 1.4 1.4v3.8a1.4 1.4 0 0 1-1.4 1.4h-6.2a1.4 1.4 0 0 1-1.4-1.4z"/><line x1="13.75" y1="2" x2="13.75" y2="5.5"/><line x1="12" y1="3.75" x2="15.5" y2="3.75"/>'
        ),
        nest: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><line x1="9.75" y1="8.75" x2="15.25" y2="8.75"/><line x1="9.75" y1="14" x2="15.25" y2="14"/><line x1="2.25" y1="11.375" x2="6.75" y2="11.375"/><polyline points="4.75 9.125 7 11.375 4.75 13.625"/>'
        ),
        moveOut: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><line x1="9.75" y1="8.75" x2="15.25" y2="8.75"/><line x1="9.75" y1="14" x2="15.25" y2="14"/><line x1="2.5" y1="11.375" x2="7" y2="11.375"/><polyline points="4.5 9.125 2.25 11.375 4.5 13.625"/>'
        ),
        detach: zenUiMenuIcon(
            '<path d="M9.75 4.75l1.5-1.5a2.475 2.475 0 0 1 3.5 3.5l-1.5 1.5"/><path d="M8.25 13.25l-1.5 1.5a2.475 2.475 0 0 1-3.5-3.5l1.5-1.5"/><line x1="5.75" y1="2.5" x2="5.75" y2="4.75"/><line x1="2.5" y1="5.75" x2="4.75" y2="5.75"/><line x1="12.25" y1="13.25" x2="12.25" y2="15.5"/><line x1="13.25" y1="12.25" x2="15.5" y2="12.25"/>'
        ),
        collapseAll: treeToolMenuIcon("collapse"),
        expandAll: treeToolMenuIcon("expand"),
        aiRenameTree: zenUiMenuIcon(
            '<path d="M2.75 13.75h5.5"/><path d="M3.25 10.75l5.4-5.4a1.35 1.35 0 0 1 1.9 0l1.1 1.1a1.35 1.35 0 0 1 0 1.9l-5.4 5.4H3.25z"/><path d="M13.5 2.25l.55 1.95 1.95.55-1.95.55-.55 1.95-.55-1.95-1.95-.55 1.95-.55z"/>'
        ),
        aiReorganizeTree: zenUiMenuIcon(
            '<path d="M4.5 2.25l.55 1.85 1.85.55-1.85.55-.55 1.85-.55-1.85-1.85-.55 1.85-.55z"/><path d="M4.5 9.25v3a1.5 1.5 0 0 0 1.5 1.5h7.75"/><polyline points="11.5 11.5 13.75 13.75 11.5 16"/><path d="M8.5 6.25h5.25"/><polyline points="11.5 4 13.75 6.25 11.5 8.5"/>'
        ),
        aiSelected: AI_MENU_ICON_SVG,
        aiWorkspace: AI_MENU_ICON_SVG,
        clearSelected: zenUiMenuIcon(
            '<rect x="2.75" y="2.75" width="4" height="4" rx="1.15"/><line x1="8.75" y1="4.75" x2="10.75" y2="4.75"/><path d="M4.75 6.75v3.5"/><line x1="11.25" y1="9.25" x2="15.25" y2="9.25"/><line x1="8" y1="14" x2="15.25" y2="14"/><line x1="2.75" y1="15.25" x2="15.25" y2="2.75"/>'
        ),
        clearWorkspace: specToMenuIcon(CLEAR_WORKSPACE_TOOL_ICON_SPEC),
        treeColor: zenUiMenuIcon(
            '<path d="M12.5 14.25a1.65 1.65 0 0 1-1.65-1.65c0-.62.5-1.1 1.1-1.1h1.3A2.75 2.75 0 0 0 16 8.75 6.75 6.75 0 0 0 9.25 2.25 6.85 6.85 0 0 0 2.25 9a6.85 6.85 0 0 0 6.85 6.75h1.65"/><circle cx="5.75" cy="8.25" r=".9" fill="context-fill" fill-opacity="context-fill-opacity" stroke="none"/><circle cx="8" cy="5.75" r=".9" fill="context-fill" fill-opacity="context-fill-opacity" stroke="none"/><circle cx="11.5" cy="5.95" r=".9" fill="context-fill" fill-opacity="context-fill-opacity" stroke="none"/><circle cx="12.9" cy="8.65" r=".9" fill="context-fill" fill-opacity="context-fill-opacity" stroke="none"/>'
        ),
        treeColorAuto: zenUiMenuIcon(
            '<path d="M13.5 5.25A5.5 5.5 0 0 0 4.6 6.2"/><polyline points="4.1 3.7 4.4 6.5 7.2 6.2"/><path d="M4.5 12.75a5.5 5.5 0 0 0 8.9-.95"/><polyline points="13.9 14.3 13.6 11.5 10.8 11.8"/>'
        ),
        bookmarkTree: zenUiMenuIcon(
            '<path d="M2.5 5.25A1.75 1.75 0 0 1 4.25 3.5h2.3a1.4 1.4 0 0 1 1.1.53l.85 1.07h5.25A1.75 1.75 0 0 1 15.5 6.85v5.9a1.75 1.75 0 0 1-1.75 1.75h-9.5A1.75 1.75 0 0 1 2.5 12.75z"/><path d="M9.75 5.1v6l1.75-1.15 1.75 1.15V5.1"/>'
        ),
        more: specToMenuIcon(MORE_TOOL_ICON_SPEC),
        sortView: specToMenuIcon(SORT_VIEW_TOOL_ICON_SPEC),
        sortWorkspace: specToMenuIcon(SORT_TABS_TOOL_ICON_SPEC),
        tabBack: TAB_HISTORY_ICON_URIS.back,
        tabForward: TAB_HISTORY_ICON_URIS.forward,
        lock: zenUiMenuIcon(
            '<path d="M5.25 7.5V5.25a3.75 3.75 0 0 1 7.5 0V7.5"/><rect x="3.5" y="7.5" width="11" height="8" rx="2"/><path d="M9 10.8v1.5"/>'
        ),
        unlock: zenUiMenuIcon(
            '<path d="M5.25 7.5V5a3.75 3.75 0 0 1 7.18-1.5"/><rect x="3.5" y="7.5" width="11" height="8" rx="2"/><path d="M9 10.8v1.5"/>'
        ),
        sortCreatedDesc: zenUiMenuIcon(
            '<path d="M2.75 5h6"/><path d="M2.75 9h4.75"/><path d="M2.75 13h3.5"/><path d="M13 4.25v9.5"/><polyline points="10.75 11.5 13 13.75 15.25 11.5"/>'
        ),
        sortCreatedAsc: zenUiMenuIcon(
            '<path d="M2.75 5h3.5"/><path d="M2.75 9h4.75"/><path d="M2.75 13h6"/><path d="M13 13.75v-9.5"/><polyline points="10.75 6.5 13 4.25 15.25 6.5"/>'
        ),
        sortAccessedDesc: zenUiMenuIcon(
            '<circle cx="6.75" cy="9" r="4.25"/><path d="M6.75 6.75V9.2l1.6.95"/><path d="M14.25 4.25v9.5"/><polyline points="12.25 11.5 14.25 13.75 16 11.5"/>'
        ),
        sortAccessedAsc: zenUiMenuIcon(
            '<circle cx="6.75" cy="9" r="4.25"/><path d="M6.75 6.75V9.2l1.6.95"/><path d="M14.25 13.75v-9.5"/><polyline points="12.25 6.5 14.25 4.25 16 6.5"/>'
        ),
        sortViewsDesc: zenUiMenuIcon(
            '<path d="M1.75 9c1.25-2.55 3.05-3.75 5-3.75s3.75 1.2 5 3.75c-1.25 2.55-3.05 3.75-5 3.75s-3.75-1.2-5-3.75z"/><circle cx="6.75" cy="9" r="1.4"/><path d="M14.25 4.25v9.5"/><polyline points="12.25 11.5 14.25 13.75 16 11.5"/>'
        ),
    };

    // Author Sheet 样式表：柔和圆角 2px 树线风格、外缘贴合不侵入标签高亮背景、箭头居中与展开收起动画
    const TREE_TABS_CSS = `
:root {
  --tt-guide-color: light-dark(#cfd2da, #464850);
  --tt-guide-active-color: light-dark(#9499a6, #5a5d66);
  --tt-press-scale: var(--zen-active-tab-scale, 0.985);
  --tt-twisty-inset: 0px;
  --tt-bg-bottom-inset: 0px;
}

/* ------------------------------------------- inactive window scroll snapping */
/* 避免滚动状态下整条 #TabsToolbar 进入 opacity<1 离屏合成层，在非整数缩放下产生 1px 纵向像素吸附抖动；改为仅淡化内部非滚动子节点以保留失焦视觉反馈 */
:root[customtitlebar] #TabsToolbar {
  will-change: auto;

  &:-moz-window-inactive {
    opacity: 1;
  }
}

:root[customtitlebar] #TabsToolbar:-moz-window-inactive :is(
  .tabbrowser-tab:not([tt-animating]),
  zen-folder > .tab-group-label-container,
  tab-group > .tab-group-label-container,
  .zen-current-workspace-indicator,
  .pinned-tabs-container-separator,
  #tabbrowser-arrowscrollbox-periphery > toolbarbutton,
  .zen-workspace-scroll-to-tab,
  #vertical-tabs-newtab-button,
  #zen-media-controls-toolbar,
  #TabsToolbar-customization-target > :is(toolbarbutton, toolbaritem):not(#tabbrowser-tabs),
  .titlebar-buttonbox-container,
  .private-browsing-indicator-with-label,
  .content-analysis-indicator,
  #zen-sidebar-top-buttons,
  #zen-sidebar-foot-buttons
) {
  opacity: var(--inactive-titlebar-opacity, 0.8);
}

/* ------------------------------------------------------------ indentation */

:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-depth]:not([zen-glance-tab]) {
  margin-inline-start: calc(var(--zen-folder-indent, 0px) + var(--tt-depth) * var(--tt-indent-step)) !important;
}

/* 所有有父级标签页的标签页，将内部 favicon 左侧空白在减半基准上加 0.75px（跳过分屏瓷砖内置 4px 紧凑边距） */
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs .tabbrowser-tab[tt-depth]:not([zen-glance-tab], tab-group[split-view-group] .tabbrowser-tab) > .tab-stack > .tab-content {
  padding-inline-start: max(
    0px,
    calc((var(--tab-padding-inline, 8px) + var(--tab-margin-block, 2px) - var(--toolbarbutton-padding-inner, 6px) / 3) / 2 + 0.75px)
  );
}

/* 新建或恢复的标签页在首帧渲染前就位到目标缩进，抑制 margin-inline-start 从 0 滑入的滞后过渡 */
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-entering]:not([zen-glance-tab]) {
  transition: scale 0.1s ease !important;
}

#tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-hidden]:not([tt-animating]) {
  display: none !important;
}

#tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-animating] {
  min-height: 0 !important;
  max-height: none !important;
  overflow: visible !important;
  clip-path: inset(0px -4px 0px calc(-1 * (var(--tt-depth, 0) * var(--tt-indent-step) + 8px))) !important;
  transition: none !important;
  pointer-events: none !important;
  will-change: height, opacity;
}

/* 指示条在图标下方居中并贴住背景下沿，独立于休眠标签的变灰层。 */
@supports (anchor-scope: --tt-parent-background) and (top: anchor(center)) {
  :root:not([tt-hide-parent-marker]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty]:where(
    :root[tt-show-nested-parent-markers] *,
    :not([tt-depth], tab-group[split-view-group][tt-depth] *)
  ) {
    anchor-scope: --tt-parent-background, --tt-parent-icon;

    & > .tab-stack > .tab-background {
      anchor-name: --tt-parent-background;
    }

    & > .tab-stack > .tab-content > .tab-icon-stack > :is(.tab-icon-image, .tab-throbber) {
      anchor-name: --tt-parent-icon;
    }

    &::after {
      content: "";
      position: absolute;
      position-anchor: --tt-parent-icon;
      inset-block-end: anchor(--tt-parent-background end);
      left: anchor(center);
      translate: -50% 0;
      inline-size: 12px;
      block-size: 3px;
      border-radius: 999px;
      background-color: var(--tt-custom-tree-color, var(--tt-fixed-tree-color, var(--tt-tree-color, ${TREE_COLORS[0]})));
      pointer-events: none;
      z-index: 2;
    }
  }
}

/* -------------------------------------------------- parent tab navigator */

#tt-parent-navigator {
  --tt-nav-close-duration: 280ms;
  --tt-nav-open-duration: 320ms;
  --tt-nav-slide-easing: cubic-bezier(0.22, 1, 0.36, 1);
  --tt-nav-gutter: 10px;
  --tt-nav-row-gap: 2px;
  --tt-nav-branch-width: ${NAV_ELBOW_WIDTH}px;
  --tt-nav-branch-offset: calc(1px - var(--tt-nav-branch-width));
  --tt-nav-indent: 23px;
  --tt-nav-elbow-height: ${NAV_ELBOW_HEIGHT}px;
  --tt-nav-elbow-mask: ${makeTreeGuideElbowMask(NAV_ELBOW_WIDTH, NAV_ELBOW_HEIGHT)};
  --tt-nav-row-size: max(30px, 2.2em);
  --tt-nav-neutral-line: light-dark(#777, #828282);
  /* 必须使用 100% 不透明实心色（严禁引用 Mica 下为 transparent 的 --zen-themed-toolbar-bg-transparent），彻底隔绝底层标签栏且杜绝白边。 */
  --tt-nav-fallback-bg: light-dark(#f4f4f6, #1c1b22);
  --tt-nav-pill-color: color-mix(in srgb, var(--zen-primary-color, AccentColor) 26%,
    color-mix(in srgb, currentColor 12%, transparent));
  container: tt-nav-panel / inline-size;
  contain: layout style paint;
  position: fixed;
  z-index: 10000;
  border-radius: 0 6px 6px 0;
  overflow: clip;
  visibility: hidden;
  pointer-events: none;
  transition: visibility 0s var(--tt-nav-close-duration);
  font: menu;
  color-scheme: var(--toolbar-color-scheme, dark);
  color: #e2e2e2;

  &[data-color-scheme="light"]:not(:root[zen-should-be-dark-mode="true"] &) {
    color-scheme: light;
    color: #1f1f24;
  }

  &[data-side="right"],
  :root[zen-right-side="true"] & {
    border-radius: 6px 0 0 6px;
  }

  &[open] {
    visibility: visible;
    pointer-events: auto;
    transition: none;
  }

  &[data-floating-drawer="true"] {
    border-radius: 10px;
    border: 1px solid light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.12));
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.3);
  }
}

/* 单层统一合成器平移（OMTA）：外层 .tt-nav-surface 仅做单次圆角裁剪且不设底色，内层 .tt-nav-material 外扩 2px 铺满主题底色，彻底消除同心圆角抗锯齿与 Canvas 亮白渗边。 */
.tt-nav-surface {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  border-radius: inherit;
  overflow: clip;
  background: none;
  translate: -100% 0;
  will-change: translate;
  transition: translate var(--tt-nav-close-duration) var(--tt-nav-slide-easing);
}

.tt-nav-material {
  position: absolute;
  inset: -2px;
  z-index: -1;
  border-radius: 0;
  pointer-events: none;
  background-color: var(--tt-nav-fallback-bg);
}

:where(#tt-parent-navigator[data-side="right"], :root[zen-right-side="true"] #tt-parent-navigator) .tt-nav-surface {
  translate: 100% 0;
}

#tt-parent-navigator[open] .tt-nav-surface {
  translate: 0;
  transition-duration: var(--tt-nav-open-duration);
}

.tt-nav-heading {
  position: relative;
  direction: ltr;
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 6px;
  margin: 12px var(--tt-nav-gutter) 4px;
}

.tt-nav-controls {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: nowrap;
  gap: 2px;
  justify-content: end;
  margin-inline-start: auto;
  max-inline-size: 100%;

  > [hidden] {
    display: none;
  }

  &:not(:has(> :not([hidden]))) {
    display: none;
  }
}

.tt-nav-tool,
.tt-nav-lock {
  display: grid;
  place-items: center;
  inline-size: 22px;
  min-inline-size: 0;
  block-size: 22px;
  padding: 0;
  border: 0;
  border-radius: 9999px;
  corner-shape: round;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background-color 150ms ease-out, color 150ms ease-out;

  &:is(:hover, :focus-visible) {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }

  &[aria-pressed="true"] {
    background: var(--tt-nav-pill-color);
  }

  &[data-action="more"][aria-expanded="true"] {
    background: color-mix(in srgb, currentColor 14%, transparent);
  }
}

.tt-nav-control-ghost {
  pointer-events: none !important;
  z-index: 2;
}

.tt-nav-tool:active {
  background: color-mix(in srgb, currentColor 18%, transparent);
}

.tt-nav-tool-icon {
  display: block;
  inline-size: min(16px, 100%);
  block-size: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5px;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

.tt-nav-tool[data-action="more"] .tt-nav-tool-icon {
  inline-size: min(18px, 100%);
  block-size: 18px;
}

.tt-nav-tool[data-action^="tab"] .tt-nav-tool-icon {
  inline-size: min(16.5px, 100%);
  block-size: 16.5px;
}

.tt-nav-tool[data-action="sortView"] .tt-nav-tool-icon {
  inline-size: min(17px, 100%);
  block-size: 17px;
  stroke-width: 1.4px;
}

.tt-nav-tool[data-action="ai"] .tt-nav-tool-icon {
  inline-size: min(14px, 100%);
  block-size: 14px;
  stroke-width: 2.25px;
}

.tt-nav-tool:is([data-action="collapse"], [data-action="expand"]) .tt-nav-tool-icon {
  inline-size: min(17.5px, 100%);
  block-size: 17.5px;
  stroke-width: 1.38px;
}

.tt-nav-tool[data-action="clearWorkspace"] .tt-nav-tool-icon {
  inline-size: min(16px, 100%);
  block-size: 16px;
  stroke-width: 1.46px;
}

.tt-nav-tool:is([data-action^="tab"], [data-action="sortView"]) {
  appearance: none;

  > :is(.toolbarbutton-icon, .toolbarbutton-text, .toolbarbutton-multiline-text) {
    display: none;
  }
}

.tt-nav-tab-history-icon {
  fill: currentColor;
  stroke: none;
}

.tt-nav-tool:is([data-action^="tab"], [data-action="clearWorkspace"])[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;

  &:is(:hover, :focus-visible, :active) {
    background: transparent;
  }
}

#tt-tab-back-button {
  list-style-image: ${TAB_HISTORY_ICON_URIS.back} !important;
}

#tt-tab-forward-button {
  list-style-image: ${TAB_HISTORY_ICON_URIS.forward} !important;
}

#tt-navigator-toggle-button {
  list-style-image: ${NAVIGATOR_TOGGLE_ICON_URI} !important;
}

:is(#tt-tab-back-button, #tt-tab-forward-button, #tt-navigator-toggle-button)[hidden] {
  display: none !important;
}

@keyframes tt-ai-pulse {
  0%, 100% {
    opacity: 1;
    scale: 1;
  }
  50% {
    opacity: 0.45;
    scale: 0.86;
  }
}

.tt-nav-tool[data-action="ai"] {
  &:is(:hover, :focus-visible) {
    color: light-dark(#c47f0a, #faad14);
    background: color-mix(in srgb, currentColor 14%, transparent);
  }

  &:active {
    color: light-dark(#a86b06, #ffc53d);
    background: color-mix(in srgb, currentColor 22%, transparent);
  }
}

.tt-nav-tool[data-action="ai"][data-busy="true"] {
  color: light-dark(#c47f0a, #faad14);
  background: color-mix(in srgb, currentColor 16%, transparent);

  .tt-nav-tool-icon {
    animation: tt-ai-pulse 1.1s ease-in-out infinite;
  }
}

.tt-nav-tool[data-action="ai"][data-unconfigured="true"] {
  opacity: 0.42;

  &:is(:hover, :focus-visible) {
    opacity: 0.78;
    color: light-dark(#c47f0a, #faad14);
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
}

.tt-nav-tool[data-action="clearWorkspace"]:not([aria-disabled="true"]) {
  &:is(:hover, :focus-visible) {
    color: light-dark(#b4232c, #eb7878);
    background: color-mix(in srgb, currentColor 14%, transparent);
  }

  &:active {
    color: light-dark(#991b22, #f87171);
    background: color-mix(in srgb, currentColor 22%, transparent);
  }
}

.tt-nav-lock {
  &:active .tt-nav-lock-icon {
    scale: 0.88;
  }
}

.tt-nav-lock-icon {
  display: block;
  width: 16px;
  height: 16px;
  max-inline-size: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3px;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
  transition: scale 150ms var(--tt-nav-slide-easing);
}

/* 锁梁左端与锁身相连，右端打开时沿曲线抬起。 */
.tt-nav-lock-shackle {
  d: path("M5.25 7 L5.25 4.5 C5.25 2.98 6.48 1.75 8 1.75 C9.13 1.75 10.12 2.42 10.56 3.4 L10.73 4.1");
  transition: d 210ms cubic-bezier(0.2, 0.65, 0.35, 1);
}

.tt-nav-lock[aria-pressed="true"]:is(:not(:hover), [data-just-locked]) .tt-nav-lock-shackle {
  d: path("M5.25 7 L5.25 5 C5.25 3.48 6.48 2.25 8 2.25 C9.52 2.25 10.75 3.48 10.75 5 L10.75 7");
}

.tt-nav-title {
  flex: 1 0 3.5em;
  min-inline-size: 0;
  margin: 0;
  padding-block: 4px;
  font-size: 1.3em;
  font-weight: 650;
  line-height: 1.25;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-nav-sort-bar {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-block-size: 30px;
  box-sizing: border-box;
  margin: 3px var(--tt-nav-gutter) 4px;
  padding: 6px 10px 6px 11px;
  border-radius: 10px;
  background: color-mix(in srgb, currentColor 7.5%, transparent);
  font-size: 12.5px;
  line-height: 1.35;

  &[hidden] {
    display: none;
  }
}

.tt-nav-sort-mode-btn {
  flex: 1 1 auto;
  min-inline-size: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;

  &:is(:hover, :focus-visible) {
    opacity: 0.86;
  }
}

.tt-nav-sort-apply-btn {
  display: inline-flex;
  align-items: center;
  gap: 3.5px;
  flex: none;
  padding: 2px 3px;
  border: 0;
  border-radius: 6px;
  background: transparent !important;
  color: rgb(255 255 255 / 0.66);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  cursor: pointer;
  transition: color 140ms ease;

  &[hidden] {
    display: none;
  }

  &:is(:hover, :focus-visible) {
    background: transparent !important;
    color: #ffffff;
    outline: none;
  }

  &:active {
    background: transparent !important;
    color: rgb(255 255 255 / 0.84);
  }
}

.tt-nav-sort-apply-icon {
  display: block;
  width: 13px;
  height: 13px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7px;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

#tt-parent-navigator[tt-sort-confirm-blur="true"] > .tt-nav-surface {
  filter: blur(4px);
  pointer-events: none;
  transition: filter 160ms ease;
}

:not(#tt-parent-navigator)[tt-sort-confirm-blur="true"] {
  filter: blur(4px) !important;
  pointer-events: none !important;
  transition: filter 160ms ease;
}

#tt-sort-confirm-overlay {
  position: fixed;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  box-sizing: border-box;
  background: color-mix(in srgb, light-dark(#000000, #000000) 24%, transparent);
  border-radius: 6px;

  &[data-anchor="navigator"] {
    border-radius: 0 6px 6px 0;
  }

  &[data-anchor="navigator"][data-side="right"],
  :root[zen-right-side="true"] &[data-anchor="navigator"] {
    border-radius: 6px 0 0 6px;
  }
}

.tt-sort-confirm-card {
  width: min(268px, 100%);
  max-width: 100%;
  padding: 16px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  background: light-dark(rgba(252, 252, 253, 0.96), rgba(32, 32, 36, 0.96));
  color: light-dark(#1c1c1e, #f2f2f5);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12.5px;
  line-height: 1.4;
}

.tt-sort-confirm-header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-inline: 2px;
}

.tt-sort-confirm-title {
  font-size: 14px;
  font-weight: 650;
}

.tt-sort-confirm-subtitle {
  font-size: 11.5px;
  opacity: 0.72;
}

.tt-sort-confirm-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tt-sort-confirm-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 0 !important;
  background: color-mix(in srgb, currentColor 7%, transparent);
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition: background-color 140ms ease;

  &:is(:hover, :focus-visible) {
    background: color-mix(in srgb, currentColor 14%, transparent);
    outline: none;
  }

  &:active {
    background: color-mix(in srgb, currentColor 20%, transparent);
  }

  &[data-choice="flatten"]:is(:hover, :focus-visible) {
    background: color-mix(in srgb, light-dark(#b4232c, #eb7878) 18%, transparent);
  }

  &[data-choice="flatten"]:active {
    background: color-mix(in srgb, light-dark(#b4232c, #eb7878) 25%, transparent);
  }
}

.tt-sort-confirm-option-title {
  font-weight: 600;
  font-size: 12.5px;
}

.tt-sort-confirm-option-desc {
  font-size: 11px;
  opacity: 0.74;
  line-height: 1.35;
}

.tt-sort-confirm-footer {
  display: flex;
  justify-content: flex-end;
}

.tt-sort-confirm-cancel {
  padding: 6px 14px;
  border-radius: 10px;
  border: 0 !important;
  background: color-mix(in srgb, currentColor 7%, transparent);
  color: inherit;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease;

  &:is(:hover, :focus-visible) {
    background: color-mix(in srgb, currentColor 14%, transparent);
    outline: none;
  }

  &:active {
    background: color-mix(in srgb, currentColor 20%, transparent);
  }
}

.tt-nav-title-button {
  display: block;
  max-inline-size: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
}

@container tt-nav-panel (width < 215px) {
  .tt-nav-controls {
    flex-shrink: 1;
    flex-wrap: wrap;
  }
}

@container tt-nav-panel (width < 150px) {
  .tt-nav-heading {
    flex-direction: column;
    align-items: stretch;
    margin-block-start: 4px;
  }

  .tt-nav-controls {
    order: -1;
    margin-inline-start: 0;
  }
}

.tt-nav-scroll {
  flex: 1 1 auto;
  min-block-size: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding: 8px var(--tt-nav-gutter) 12px;

  &:has(> .tt-nav-empty) {
    display: flex;
    flex-direction: column;
    padding-inline: var(--tt-nav-gutter);
  }
}

.tt-nav-scroll ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.tt-nav-scroll li {
  position: relative;
  min-inline-size: 0;
  container: tt-nav-item / inline-size;
}

.tt-nav-scroll li:has(> .tt-nav-tab) {
  padding-block-start: var(--tt-nav-row-gap);
}

.tt-nav-scroll ul ul {
  --_tt-nav-parent-icon-start: calc(
    var(--tt-nav-parent-padding-inline-start, 7px) +
    var(--tt-nav-parent-icon-margin-start, 0px)
  );
  --tt-nav-indent: calc(var(--_tt-nav-parent-icon-start) + 7px - var(--tt-nav-branch-offset));
  padding-inline-start: clamp(0px, calc(100% - 42px), var(--tt-nav-indent));

  > li {
    --tt-nav-line: color-mix(in srgb, var(--tt-nav-tree-color, var(--tt-nav-neutral-line)) 62%, var(--tt-nav-neutral-line));
    --tt-nav-stem: var(--tt-nav-line);
    --tt-nav-elbow-start: calc(50% + 1px - var(--tt-nav-elbow-height));
  }

  > li > .tt-nav-tab {
    position: relative;
  }

  > li:not(:last-child)::before,
  > li:last-child > .tt-nav-tab::before,
  > li > .tt-nav-tab::after {
    content: "";
    position: absolute;
    inset-inline-start: var(--tt-nav-branch-offset);
    box-sizing: border-box;
    pointer-events: none;
  }

  /* 相邻段重叠 1px，避免缩放时在接缝处露出背景。 */
  > li:not(:last-child)::before,
  > li:last-child > .tt-nav-tab::before {
    inset-block: 0 -1px;
    inline-size: 2px;
    background: var(--tt-nav-stem);
  }

  > li:first-child:not(:last-child)::before,
  > li:only-child > .tt-nav-tab::before {
    border-start-start-radius: 1px;
    border-start-end-radius: 1px;
    corner-shape: round;
  }

  /* 拐角以当前行的实际高度居中，子级列表的高度不参与计算。 */
  > li > .tt-nav-tab::after {
    inset-block-start: var(--tt-nav-elbow-start);
    inline-size: var(--tt-nav-branch-width);
    block-size: var(--tt-nav-elbow-height);
    background: linear-gradient(to right, var(--tt-nav-stem) 2px, var(--tt-nav-line) 0);
    mask: var(--tt-nav-elbow-mask) center / 100% 100% no-repeat;
  }

  > li:dir(rtl) > .tt-nav-tab::after {
    scale: -1 1;
  }

  > li:last-child > .tt-nav-tab::before {
    /* 从行底定位直线末端，与圆弧重叠 1px。行间距只影响直线的起点。 */
    inset-block-start: calc(-1 * var(--tt-nav-row-gap));
    inset-block-end: calc(100% - var(--tt-nav-elbow-start) - 1px);
  }
}

.tt-nav-tab {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  border-radius: 7px;
  --tt-tree-color: var(--tt-nav-tree-color);
  --tt-nav-tab-height: var(--tab-min-height, 30px);
  --tt-nav-tab-padding-block-start: 0px;
  --tt-nav-tab-padding-block-end: 0px;
  --tt-nav-tab-padding-inline-start: 7px;
  --tt-nav-tab-padding-inline-end: 7px;
  column-gap: var(--tt-nav-tab-column-gap, 0px);
  inline-size: 100%;
  min-block-size: var(--tt-nav-tab-height);
  padding-block: var(--tt-nav-tab-padding-block-start) var(--tt-nav-tab-padding-block-end);
  padding-inline: var(--tt-nav-tab-padding-inline-start) var(--tt-nav-tab-padding-inline-end);
  background: transparent;
  color: inherit;
  border: 0;
  font: inherit;
  line-height: 1.4;
  text-align: start;
  cursor: pointer;

  &:is(:hover, :focus-within, [data-active-branch]) {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }

  > .tt-nav-favicon {
    width: 16px;
    height: 16px;
    flex: none;
    margin-inline: var(--tt-nav-icon-margin-start, 0px) var(--tt-nav-icon-margin-end, 8px);
    object-fit: contain;
    border-radius: 4px;
    corner-shape: round;
    fill: currentColor;
  }
}

.tt-nav-tab > .tt-nav-label {
  flex: 1;
  padding-block: max(0px, (var(--tt-nav-tab-height) - 1lh
    - var(--tt-nav-tab-padding-block-start) - var(--tt-nav-tab-padding-block-end)) / 2);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-nav-tab > .tt-nav-rename-input,
.tt-inline-rename-input {
  position: relative;
  z-index: 3;
  flex: 1 1 auto;
  inline-size: 100%;
  min-inline-size: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 1px 5px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--tt-tree-color, currentColor) 62%, transparent);
  background: color-mix(in srgb, currentColor 10%, Canvas);
  color: inherit;
  font: inherit;
  line-height: 1.3;
  outline: none;
}

.tt-nav-select {
  appearance: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  corner-shape: inherit;
}

.tt-nav-action {
  z-index: 2;
  display: grid;
  flex: none;
  place-items: center;
  pointer-events: none;

  > * {
    grid-area: 1 / 1;
  }
}

.tt-nav-action > .tt-nav-close {
  display: block;
  position: relative;
  margin-inline: 0;
  appearance: none;
  border: 0;
  box-sizing: border-box;
  cursor: pointer;
  opacity: 0;

  @media not (prefers-reduced-motion: reduce) {
    transition: scale 0.1s ease;
  }

  &::before,
  &::after {
    content: "";
    position: absolute;
    inset: 50% auto auto 50%;
    inline-size: var(--tt-nav-close-line, 15px);
    block-size: 1.5px;
    border-radius: 1px;
    background: currentColor;
    translate: -50% -50%;
    rotate: 45deg;

    @media not (prefers-reduced-motion: reduce) {
      transition: rotate 0.12s ease, width 0.12s ease;
    }
  }

  &::after {
    rotate: -45deg;
  }

  &:focus-visible:not(:hover) {
    outline: 2px solid AccentColor !important;
  }

  &:active {
    scale: 0.97;
  }
}

.tt-nav-action > .tt-nav-time {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.62;
  white-space: nowrap;
  padding-inline-end: 2px;
  transition: opacity 100ms ease;
}

.tt-nav-tab:is(:hover, :focus-within) .tt-nav-action > .tt-nav-close {
  pointer-events: auto;
  opacity: 1;
}

.tt-nav-tab:is(:hover, :focus-within) .tt-nav-action > .tt-nav-time {
  opacity: 0;
}

.tt-nav-preview {
  position: fixed;
  z-index: 10001;
  width: max-content;
  box-sizing: border-box;
  max-inline-size: var(--tt-nav-preview-width);

  &[data-preview-side="right"] {
    padding-inline-start: 6px;
  }

  &[data-preview-side="left"] {
    padding-inline-end: 6px;
  }
}

/* 外层保留完整的鼠标响应区域，内层负责圆角与滚动。 */
.tt-nav-preview-scroll {
  box-sizing: border-box;
  max-block-size: var(--tt-nav-preview-height);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px 10px;
  border-radius: 12px;
  color-scheme: dark;
  background: #2b2b2e;
  color: #e2e2e2;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.23);
  font: menu;
  line-height: 1.33;
  overflow-wrap: anywhere;

  > ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    --tt-nav-preview-indent: min(14px, var(--tt-nav-preview-width) * 0.4 / var(--tt-nav-preview-max-depth));
    padding-block: 2px;
    padding-inline-start: calc(var(--tt-nav-preview-depth) * var(--tt-nav-preview-indent));
    border-radius: 6px;
    cursor: pointer;

    &:hover {
      background: rgb(255 255 255 / 0.08);
    }
  }

  li[data-self]:has(+ li:not([data-self])) {
    padding-block-end: 5px;
    margin-block-end: 3px;
    border-block-end: 1px dashed rgb(255 255 255 / 0.16);
  }
}

#tt-parent-navigator[data-tt-dragging="true"],
#tt-parent-navigator[data-tt-dragging="true"] *,
.tt-nav-preview[data-tt-dragging="true"],
.tt-nav-preview[data-tt-dragging="true"] * {
  user-select: none !important;
}

.tt-nav-tab[data-dragging="true"],
.tt-nav-preview-scroll li[data-dragging="true"] {
  opacity: 0.42;
}

.tt-nav-tab[data-drop-inside="true"],
.tt-nav-preview-scroll li[data-drop-inside="true"] {
  background: color-mix(in srgb, var(--zen-primary-color, AccentColor) 22%, transparent) !important;
  outline: 1.5px solid color-mix(in srgb, var(--zen-primary-color, AccentColor) 88%, white) !important;
  outline-offset: -1.5px;
}

.tt-nav-tab[data-drop-invalid="true"],
.tt-nav-preview-scroll li[data-drop-invalid="true"] {
  background: color-mix(in srgb, light-dark(#cf222e, #f87171) 15%, transparent) !important;
  outline: 1.5px dashed light-dark(#cf222e, #f87171) !important;
  outline-offset: -1.5px;
}

#tt-nav-drop-indicator {
  position: fixed;
  z-index: 10004;
  height: 2px;
  border-radius: 999px;
  background: var(--zen-primary-color, AccentColor);
  box-shadow: 0 0 6px color-mix(in srgb, var(--zen-primary-color, AccentColor) 55%, transparent);
  pointer-events: none;

  &[hidden] {
    display: none !important;
  }

  &::before {
    content: "";
    position: absolute;
    inset-inline-start: -3px;
    top: 50%;
    width: 6px;
    height: 6px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 1.5px solid var(--zen-primary-color, AccentColor);
    background: #222226;
    translate: 0 -50%;
  }

  &[data-invalid="true"] {
    background: light-dark(#cf222e, #f87171);
    box-shadow: none;

    &::before {
      border-color: light-dark(#cf222e, #f87171);
    }
  }
}

#tt-nav-drag-ghost {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 10005;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
  padding: 5px 10px;
  border-radius: 9px;
  border: 1px solid rgb(255 255 255 / 0.14);
  background: rgb(38 38 42 / 0.94);
  color: #f2f2f5;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.36);
  font: menu;
  font-size: 12px;
  line-height: 1.3;
  pointer-events: none;
  will-change: translate;

  &[hidden] {
    display: none !important;
  }

  > .tt-nav-drag-ghost-icon {
    width: 14px;
    height: 14px;
    flex: none;
    object-fit: contain;
    border-radius: 3px;
  }

  > .tt-nav-drag-ghost-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  > .tt-nav-drag-ghost-badge {
    flex: none;
    padding: 1px 5px;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.14);
    font-size: 10.5px;
    font-weight: 600;
  }
}

.tt-nav-preview-title,
.tt-nav-preview-url {
  display: block;
  text-align: match-parent;
}

.tt-nav-preview-title {
  color: #fbfbfe;
  font-weight: var(--font-weight-heading, 600);
}

.tt-nav-preview-url {
  color: var(--text-color-deemphasized, color-mix(in srgb, currentColor 69%, transparent));
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

#tt-sidebar-tree-preview {
  z-index: 10002;
}

#tt-sidebar-tree-preview[hidden] {
  display: none !important;
}

#tt-sidebar-tree-preview[data-color-scheme="light"] .tt-nav-preview-scroll {
  color-scheme: light;
  background: #f6f7f9;
  color: #1f1f24;
  border: 1px solid rgb(0 0 0 / 0.08);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.14);

  li:hover {
    background: rgb(0 0 0 / 0.055);
  }

  li[data-active="true"] {
    background: color-mix(in srgb, var(--zen-primary-color, AccentColor) 14%, transparent);
  }

  li[data-self]:has(+ li:not([data-self])) {
    border-block-end-color: rgb(0 0 0 / 0.14);
  }

  .tt-nav-preview-title {
    color: #18191c;
  }

  .tt-nav-preview-url {
    color: rgb(0 0 0 / 0.58);
  }
}

.tt-sidebar-tree-preview-scroll {
  padding: 6px 8px;

  li {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding-block: 4px;
    padding-inline-end: 6px;
    padding-inline-start: calc(6px + var(--tt-nav-preview-depth) * var(--tt-nav-preview-indent));
    position: relative;

    &[data-active="true"] {
      background: color-mix(in srgb, var(--zen-primary-color, AccentColor) 22%, transparent);
    }
  }
}

.tt-sidebar-preview-favicon {
  width: 15px;
  height: 15px;
  flex: none;
  border-radius: 3.5px;
  object-fit: contain;
  display: block;
}

.tt-sidebar-preview-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.tt-sidebar-tree-preview-scroll .tt-nav-preview-title {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-sidebar-preview-badge {
  flex: none;
  height: 16px;
  min-width: 16px;
  padding: 0 5px;
  box-sizing: border-box;
  border-radius: 9999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, currentColor 11%, transparent);
  color: color-mix(in srgb, currentColor 76%, transparent);
}

.tt-sidebar-preview-close {
  flex: none;
  appearance: none;
  border: 0;
  margin: 0;
  padding: 0;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  opacity: 0;
  cursor: pointer;
  position: relative;
  transition: opacity 120ms ease, background-color 120ms ease;

  &::before,
  &::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 50%;
    width: 10px;
    height: 1.4px;
    border-radius: 1px;
    background: currentColor;
    translate: -50% -50%;
    rotate: 45deg;
  }

  &::after {
    rotate: -45deg;
  }

  li:is(:hover, :focus-within) & {
    opacity: 0.72;
  }

  &:hover {
    opacity: 1 !important;
    background: color-mix(in srgb, currentColor 14%, transparent);
  }
}

.tt-nav-label {
  min-inline-size: 0;
}

.tt-nav-empty {
  box-sizing: border-box;
  max-inline-size: 100%;
  margin: auto;
  padding: 10px 5px;
  text-align: center;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

:root:not([zen-sidebar-expanded="true"]) {
  & #tt-parent-navigator:not([data-drawer="expanded"]) {
    --tt-nav-gutter: 4px;
    --tt-nav-indent: 6px;
    --tt-nav-branch-offset: -4px;
    --tt-nav-branch-width: ${NAV_COMPACT_ELBOW_WIDTH}px;
    --tt-nav-elbow-mask: ${makeTreeGuideElbowMask(NAV_COMPACT_ELBOW_WIDTH, NAV_ELBOW_HEIGHT)};

    & .tt-nav-scroll ul ul {
      --tt-nav-indent: 6px;
    }
  }
}

@container tt-nav-item (width < 72px) {
  .tt-nav-scroll ul ul {
    --_tt-nav-parent-icon-start: min(3px, var(--tt-nav-parent-padding-inline-start, 7px));
  }

  .tt-nav-scroll .tt-nav-tab {
    column-gap: 3px;
    padding-inline: min(3px, var(--tt-nav-tab-padding-inline-start))
      min(2px, var(--tt-nav-tab-padding-inline-end));

    > .tt-nav-favicon {
      margin-inline: 0;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  #tt-parent-navigator,
  #tt-parent-navigator[open],
  .tt-nav-tool,
  .tt-nav-surface,
  #tt-parent-navigator[open] .tt-nav-surface,
  .tt-nav-lock,
  .tt-nav-lock-icon,
  .tt-nav-lock-shackle {
    transition: none;
  }

  .tt-nav-tool[data-action="ai"][data-busy="true"] .tt-nav-tool-icon {
    animation: none;
  }
}

/* ------------------------------------------------------------ guide lines */

.tabbrowser-tab[tt-guides] {
  isolation: isolate;
  overflow-clip-margin: calc(var(--tt-depth, 0) * var(--tt-indent-step) + 4px);
}

.tabbrowser-tab[tt-guides] > .tab-stack {
  position: relative;
  z-index: 1;
}

.tt-guides {
  position: absolute;
  inset-block: 0;
  z-index: 0;
  pointer-events: none;
}

.tt-line {
  --tt-guide-accent: var(--tt-custom-tree-color, var(--tt-fixed-tree-color, var(--tt-tree-color)));
  --_line-color: color-mix(in srgb, var(--tt-guide-color) 80%, var(--tt-guide-accent, var(--tt-guide-color)));
  position: absolute;
  inset-block: 0;
  overflow: hidden;
  pointer-events: none;

  &[lit] {
    --_line-color: color-mix(in srgb, var(--tt-guide-active-color) 75%, var(--tt-guide-accent, var(--tt-guide-active-color)));
    z-index: 1;
  }

  :root[tt-gray-guides] & {
    --tt-guide-accent: initial;
  }

  &[kind="full"] {
    width: 2px;
  }

  &[kind="stub"] {
    top: calc(100% - var(--tt-bg-bottom-inset, 0px) + 1px);
    width: 2px;
  }

  &[kind="elbow"] {
    bottom: auto;
    height: calc(50% + 1px);
  }
}

.tt-line-svg {
  position: absolute;
  inset-inline-start: 0;
  display: block;
  pointer-events: none;
}

.tt-line[kind="full"] > .tt-line-svg {
  inset-block: 0;
  height: 100%;
}

.tt-line[kind="stub"] > .tt-line-svg {
  inset-block-start: 0;
}

.tt-line[kind="elbow"] > .tt-line-svg {
  inset-block-end: 0;
}

.tt-line[kind="elbow"]:dir(rtl) > .tt-line-svg {
  scale: -1 1;
}

.tt-line-svg :is(path, line) {
  fill: none;
  stroke: var(--_line-color);
  stroke-width: 2;
}

.tt-line-svg path {
  stroke-linecap: round;
}

@media not (prefers-reduced-motion: reduce) {
  .tt-line-svg :is(path, line) {
    transition: stroke 0.2s ease;
  }
}

:root:not([zen-renaming-tab="true"]) #tabbrowser-tabs:not([movingtab]) {
  & .tabbrowser-tab[tt-guides]:active,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]):active,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]) > .tab-group-container:active {
    scale: none !important;
  }

  & .tabbrowser-tab[tt-guides]:active:not(:has(.tab-content > image:active)) > .tab-stack,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]):active > .tab-group-container > .tabbrowser-tab > .tab-stack {
    scale: var(--tt-press-scale);
    transform-origin: left center;
  }

  & .tabbrowser-tab[tt-guides]:dir(rtl):active:not(:has(.tab-content > image:active)) > .tab-stack,
  & tab-group[split-view-group]:dir(rtl):has(.tabbrowser-tab[tt-guides]):active > .tab-group-container > .tabbrowser-tab > .tab-stack {
    transform-origin: right center;
  }
}

@media not (prefers-reduced-motion: reduce) {
  .tabbrowser-tab[tt-guides] > .tab-stack,
  tab-group[split-view-group] > .tab-group-container > .tabbrowser-tab > .tab-stack {
    transition: scale 0.1s ease;
  }
}

:root:not([zen-sidebar-expanded="true"]) .tt-guides,
:root[tt-hide-guides] .tt-guides {
  display: none;
}

/* ----------------------------------------------------- twisty on favicon */

.tt-twisty {
  display: none;
  justify-self: start;
  align-self: center;
  margin-inline-start: var(--tt-twisty-inset, 0px);
  width: 16px;
  height: 16px;
  list-style-image: url("chrome://browser/skin/zen-icons/arrow-down.svg");
  -moz-context-properties: fill, fill-opacity;
  fill: currentColor;
  fill-opacity: 0.88;
  opacity: 0;
  scale: 0.72;
  rotate: 0deg;
  pointer-events: none;
}

:root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-twisty {
  display: flex;
}

.tabbrowser-tab[tt-twisty="closed"] .tt-twisty,
.tabbrowser-tab[tt-collapsed][tt-twisty="open"] .tt-twisty {
  rotate: -90deg;
}

.tabbrowser-tab:dir(rtl)[tt-twisty="closed"] .tt-twisty,
.tabbrowser-tab:dir(rtl)[tt-collapsed][tt-twisty="open"] .tt-twisty {
  rotate: 90deg;
}

.tabbrowser-tab[tt-twisty] .tab-icon-stack {
  position: relative;
}

:root[zen-sidebar-expanded="true"]:not([zen-renaming-tab]) .tabbrowser-tab[tt-twisty][tt-twisty-hover]:not([tt-virtual-folder-icon]):hover .tab-icon-stack {
  & > .tt-twisty {
    opacity: 1;
    scale: 1;
    fill-opacity: 1;
  }
  & > :not(.tt-twisty, .tt-status-dot, .tt-child-audio) {
    opacity: 0 !important;
  }
  & > :not(.tt-twisty, .tt-status-dot, .tt-child-audio, .tab-icon-image, .tab-throbber) {
    scale: 0.76;
  }
  /* SuperPins 可能覆盖休眠 favicon 的透明度，裁剪图标以保留黄色横条的定位锚点。 */
  & > .tab-icon-image[pending] {
    clip-path: inset(50%);
  }
  & > .tt-status-dot,
  & > .tt-child-audio {
    opacity: 0;
    scale: 0.65;
  }
}

@media not (prefers-reduced-motion: reduce) {
  :root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tab-icon-stack > * {
    transition:
      opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.18s cubic-bezier(0.22, 1, 0.36, 1),
      rotate 0.2s cubic-bezier(0.22, 1, 0.36, 1),
      fill-opacity 0.15s ease;
  }
  :root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-count {
    transition:
      opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

/* 折叠子标签数量胶囊角标（展开模式下位于关闭按钮处，悬停时与关闭按钮互斥切换） */
.tt-count {
  --tt-count-background: light-dark(rgb(0 0 0 / 0.065), #2a2a2c);
  display: none;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  height: 16.5px;
  min-width: 16.5px;
  padding: 0 5px;
  margin-inline: 4px 2px;
  box-sizing: border-box;
  border-radius: 9999px;
  corner-shape: round;
  background: var(--tt-count-background);
  color: light-dark(#57606a, rgb(255 255 255 / 0.58));
  border: none;
  box-shadow: none;
  font-size: 11px;
  font-weight: normal;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-align: center;
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
  opacity: 0;
  scale: 0.75;
}

.tabbrowser-tab[tt-twisty="closed"] .tt-count {
  display: inline-flex;
  opacity: 1;
  scale: 1;
  @starting-style {
    opacity: 0;
    scale: 0.75;
  }
}

.tt-nav-action > .tt-count {
  display: inline-flex;
  justify-self: end;
  opacity: 1;
  scale: 1;
}

.tt-nav-tab:is(:hover, :focus-within) .tt-count {
  opacity: 0;
}

:is(.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]), .tt-nav-tab[data-active-branch]) .tt-count {
  --tt-count-background: light-dark(rgb(0 0 0 / 0.08), #242424);
}

/* 展开侧栏悬停时显示原生关闭/重置按钮、隐藏数量角标；未悬停时保持关闭/重置按钮折叠避免并排 */
:root[zen-sidebar-expanded="true"][tt-hide-count] .tabbrowser-tab[tt-twisty] .tt-count,
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(
  .tabbrowser-tab[tt-twisty="closed"]:hover,
  tab-group[split-view-group]:hover > .tabbrowser-tab[tt-twisty="closed"]
) .tt-count {
  display: none;
}

:root[zen-sidebar-expanded="true"]:not([tt-hide-count]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty="closed"]:not(:hover):not(tab-group[split-view-group]:hover > .tabbrowser-tab) > .tab-stack > .tab-content > :is(.tab-close-button, .tab-reset-button) {
  visibility: collapse !important;
}

:root[zen-sidebar-expanded="true"]:not([tt-hide-count]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty="closed"]:not(:hover) .tab-note-icon {
  margin-inline-end: var(--tab-note-icon-end-margin, 4px);
}

/* 紧凑窄侧栏模式：锁定缩进偏移避免扩展过渡态角标漂移；Navigator 内置角标维持行内紧致尺寸 */
:root:not([zen-sidebar-expanded="true"]) #tabbrowser-tabs .tabbrowser-tab {
  --tt-twisty-inset: 0px !important;
}

:root:not([zen-sidebar-expanded="true"]) .tt-nav-tab .tt-count {
  --tt-count-background: light-dark(#e9eaee, #242424);
  height: 12.25px;
  min-width: 12.25px;
  padding: 0 3.75px;
  margin: 0;
  font-size: 9px;
}

/* 折叠标签页右下角悬浮角标：与左上角原生关闭按钮统一 15px 像素尺寸基准并避让底部父分支指示条 */
:root[tt-collapsed-count-hover]:not([zen-sidebar-expanded="true"]) #tabbrowser-tabs,
:root[tt-collapsed-count-hover]:not([zen-sidebar-expanded="true"]) #tabbrowser-tabs * {
  cursor: pointer !important;
}

:root:not([zen-sidebar-expanded="true"]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty]:is(
  :hover,
  [tt-twisty-hover],
  [tt-collapsed-tab-hover]
) {
  z-index: 4;
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty] .tt-count {
  --tt-count-background: light-dark(#e9eaee, #242424);
  position: absolute;
  inset-inline-end: -2px;
  inset-block-end: -1px;
  height: 15px;
  min-width: 15px;
  padding: 0 2px;
  margin: 0;
  font-size: 9px;
  letter-spacing: -0.05em;
  line-height: 1;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.22);
  outline: var(--border-width, 1px) solid var(--button-border-color, light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.1)));
  outline-offset: calc(-1 * var(--border-width, 1px));
  z-index: 3;
  pointer-events: auto;
  cursor: pointer;
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty="open"]:is(
  :hover,
  :focus-within,
  [tt-twisty-hover],
  [tt-collapsed-tab-hover]
) .tt-count,
:root:not([zen-sidebar-expanded="true"]) tab-group[split-view-group]:hover > .tabbrowser-tab[tt-twisty="open"] .tt-count {
  display: inline-flex;
  opacity: 1;
  scale: 1;
  @starting-style {
    opacity: 0;
    scale: 0.75;
  }
}

:root:not([zen-sidebar-expanded="true"]) :is(
  .tabbrowser-tab[tt-twisty="open"] .tt-count:hover,
  .tabbrowser-tab[tt-twisty="closed"] .tt-count:hover,
  .tabbrowser-tab[tt-twisty][tt-twisty-hover] .tt-count
) {
  scale: 1.08;
  background: color-mix(in srgb, var(--tt-count-background) 78%, currentColor);
}

:root[tt-tint-count] .tt-count {
  background: color-mix(in srgb, var(--tt-count-background) 75%, var(--tt-custom-tree-color, var(--tt-fixed-tree-color, var(--tt-tree-color, ${TREE_COLORS[0]}))));
  color: light-dark(#30343b, #f5f6f8);
}

/* 隐藏数字、悬停角标或已展开分支悬停时，窄侧栏在右下角显示与计数圆徽同尺寸的可点击折叠/展开箭头 */
:root:not([zen-sidebar-expanded="true"]) :is(
  .tabbrowser-tab[tt-twisty="closed"] .tt-count:hover,
  .tabbrowser-tab[tt-twisty="closed"][tt-twisty-hover] .tt-count,
  .tabbrowser-tab[tt-twisty="open"]:is(:hover, :focus-within, [tt-twisty-hover], [tt-collapsed-tab-hover]) .tt-count,
  tab-group[split-view-group]:hover > .tabbrowser-tab[tt-twisty="open"] .tt-count
),
:root[tt-hide-count]:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty="closed"] .tt-count {
  width: 15px;
  height: 15px;
  min-width: 15px;
  padding: 0;
  font-size: 0;
  letter-spacing: 0;

  &::before {
    content: "";
    width: 4.5px;
    height: 4.5px;
    border: solid currentColor;
    border-width: 1.35px 1.35px 0 0;
  }
}

@media not (prefers-reduced-motion: reduce) {
  :root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty] .tt-count {
    transition:
      opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      width 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      min-width 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      padding-inline 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      background-color 0.16s ease;
  }

  :root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty] .tt-count::before {
    transition:
      rotate 0.18s cubic-bezier(0.22, 1, 0.36, 1),
      translate 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab:is(
  [tt-twisty="closed"],
  [tt-collapsed][tt-twisty="open"]
) .tt-count::before {
  rotate: 45deg;
  translate: -0.75px 0;
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab:is(
  [tt-twisty="closed"],
  [tt-collapsed][tt-twisty="open"]
):dir(rtl) .tt-count::before {
  rotate: -135deg;
  translate: 0.75px 0;
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty="open"]:not([tt-collapsed]) .tt-count::before {
  rotate: 135deg;
  translate: 0 -0.85px;
}

.tt-status-dot {
  display: none;
  position: absolute;
  inset-inline-start: calc(var(--tt-twisty-inset, 0px) + 11px);
  inset-block-start: -2px;
  width: 6px;
  height: 6px;
  box-sizing: border-box;
  border-radius: 9999px;
  corner-shape: round;
  background: #54ffbd;
  box-shadow:
    0 0 0 1.5px light-dark(#f5f6f8, #1f1f24),
    0 1px 2.5px rgb(0 0 0 / 0.55);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  scale: 0.65;
}

:root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-status-dot,
.tabbrowser-tab[tt-twisty="closed"] .tt-status-dot {
  display: block;
}

${CHILD_ATTENTION_SELECTOR} .tt-status-dot {
  opacity: 1;
  scale: 1;
}

.tt-child-audio {
  display: none;
  position: absolute;
  inset-block-start: -7px;
  inset-inline-start: calc(var(--tt-twisty-inset, 0px) + 7px);
  width: var(--icon-size, 16px);
  height: var(--icon-size, 16px);
  box-sizing: border-box;
  padding: 2px;
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  scale: 0.65;
  --audio-overlay-extra-background: transparent;
  background-color: var(--lwt-accent-color);
  -moz-context-properties: fill;
  fill: currentColor;
  color-scheme: var(--tab-selected-color-scheme);
  border-radius: var(--border-radius-circle, 9999px);
  corner-shape: round;
  outline: var(--border-width, 1px) solid var(--button-border-color, transparent);
  outline-offset: calc(-1 * var(--border-width, 1px));
  background-image: image(var(--audio-overlay-extra-background)), image(var(--toolbox-background-color));
  color: var(--toolbox-text-color);
}

.tabbrowser-tab[tt-twisty="closed"]:is([tt-child-status~="sound"], [tt-child-status~="blocked"]) .tt-child-audio {
  display: block;
  opacity: 1;
  scale: 1;
  @starting-style {
    opacity: 0;
    scale: 0.65;
  }
}

.tabbrowser-tab[tt-twisty="closed"][tt-child-status~="blocked"] .tt-child-audio {
  list-style-image: url("chrome://browser/skin/zen-icons/tab-audio-blocked-small.svg");
}

.tabbrowser-tab[tt-twisty="closed"][tt-child-status~="sound"] .tt-child-audio {
  list-style-image: url("chrome://browser/skin/zen-icons/tab-audio-playing-small.svg");
}

/* CMI ZenUI 图标切换由 JS 读取 cmi-Switch-Icon-Package 后通过 :root[tt-cmi-zenui] 控制（data: Author Sheet 不使用 chrome-only 媒体查询） */
:root[tt-cmi-zenui] .tabbrowser-tab[tt-twisty="closed"][tt-child-status~="blocked"] .tt-child-audio {
  list-style-image: url("chrome://sine/content/context-menu-icons/CMI/ZenUI/tab-audio-blocked-small.svg");
}

:root[tt-cmi-zenui] .tabbrowser-tab[tt-twisty="closed"][tt-child-status~="sound"] .tt-child-audio {
  list-style-image: url("chrome://sine/content/context-menu-icons/CMI/ZenUI/tab-audio-playing-small.svg");
}

.tabbrowser-tab[tt-twisty="closed"]:-moz-window-inactive .tt-child-audio {
  background-image: image(var(--audio-overlay-extra-background)), image(var(--toolbox-background-color-inactive));
  color: var(--toolbox-text-color-inactive);
}

.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]) .tt-child-audio {
  background-image: image(var(--audio-overlay-extra-background)), image(var(--tab-background-color-selected)), image(var(--toolbox-background-color));
  color: var(--tab-text-color-selected);
}

.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]):-moz-window-inactive .tt-child-audio {
  background-image:
    image(var(--audio-overlay-extra-background)), image(var(--tab-background-color-selected)), image(var(--toolbox-background-color-inactive));
  color: var(--tab-text-color-selected);
}

/* 折叠模式下父标签自身已有原生音频/静音/阻止/崩溃/共享角标时，避让同一图标右上角避免遮挡原生按钮 */
:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty]:is(
  [soundplaying],
  [muted],
  [activemedia-blocked],
  [crashed],
  [sharing]:not([selected])
) :is(.tt-status-dot, .tt-child-audio),
.tabbrowser-tab[tt-twisty]:is([crashed], [sharing]:not([selected])) :is(.tt-status-dot, .tt-child-audio) {
  display: none;
}

@media not (prefers-reduced-motion: reduce) {
  :root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty] .tab-icon-stack > :is(.tt-status-dot, .tt-child-audio) {
    transition:
      opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

/* -------------------------------------------------- drop as child (drag) */

:root[tt-dropping-child] #zen-drag-indicator {
  opacity: 0 !important;
}

.tabbrowser-tab[tt-drop-target] .tab-background,
tab-group[split-view-group][tt-drop-target] .tab-background {
  outline: 1.5px solid color-mix(in srgb, currentColor 60%, transparent) !important;
  outline-offset: -1.5px;
  background-color: color-mix(in srgb, currentColor 12%, transparent) !important;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-fallback-icon] .tab-icon-image {
  -moz-context-properties: fill, fill-opacity, stroke !important;
  fill: currentColor !important;
  fill-opacity: 0.9 !important;
}

/* 虚拟文件夹标签页动态展开/收起图标（保持当前线条文件夹外观，借鉴 Zen 原生双层开合动画机制） */
.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon] .tab-icon-stack {
  position: relative;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon] .tab-icon-image {
  opacity: 0 !important;
}

.tt-folder-icon {
  grid-area: 1 / 1;
  justify-self: start;
  align-self: center;
  margin-inline-start: var(--tt-twisty-inset, 0px);
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 1;
}

.tt-folder-icon svg {
  width: 16px;
  height: 16px;
  overflow: visible;
  display: block;
}

.tt-folder-icon .tt-folder-back,
.tt-folder-icon .tt-folder-front {
  transform-box: view-box;
  transform-origin: 9px 15.5px;
  stroke-linejoin: round;
  stroke-linecap: round;
}

:root[zen-sidebar-expanded="true"]:not([zen-renaming-tab]) .tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon][tt-twisty][tt-twisty-hover]:hover .tt-folder-icon {
  scale: 1.06;
}

.tt-folder-icon .tt-folder-back {
  fill: none;
  stroke: currentColor;
  stroke-opacity: 0.9;
  stroke-width: 1.4;
  transform: none;
}

.tt-folder-icon .tt-folder-front {
  fill: var(--zen-main-browser-background, light-dark(#f6f7f9, #1f1f23));
  stroke: currentColor;
  stroke-opacity: 0.9;
  stroke-width: 1.4;
  transform: none;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon="colored"] .tt-folder-icon .tt-folder-back {
  fill: var(--tt-folder-color, currentColor);
  fill-opacity: 0.24;
  stroke: var(--tt-folder-color, currentColor);
  stroke-opacity: 1;
  stroke-width: 1.35;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon="colored"] .tt-folder-icon .tt-folder-front {
  fill: color-mix(in srgb, var(--tt-folder-color, currentColor) 24%, var(--zen-main-browser-background, light-dark(#f6f7f9, #1f1f23)));
  stroke: var(--tt-folder-color, currentColor);
  stroke-opacity: 1;
  stroke-width: 1.35;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon][tt-twisty="open"]:not([tt-collapsed]) .tt-folder-icon .tt-folder-back {
  transform: skewX(11deg) scale(0.96);
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon="colored"][tt-twisty="open"]:not([tt-collapsed]) .tt-folder-icon .tt-folder-back {
  fill-opacity: 0.14;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-folder-icon][tt-twisty="open"]:not([tt-collapsed]) .tt-folder-icon .tt-folder-front {
  transform: skewX(-14deg) scale(0.96, 0.86);
}

.tabbrowser-tab:dir(rtl)[tt-virtual-group][tt-virtual-folder-icon][tt-twisty="open"]:not([tt-collapsed]) .tt-folder-icon .tt-folder-back {
  transform: skewX(-11deg) scale(0.96);
}

.tabbrowser-tab:dir(rtl)[tt-virtual-group][tt-virtual-folder-icon][tt-twisty="open"]:not([tt-collapsed]) .tt-folder-icon .tt-folder-front {
  transform: skewX(14deg) scale(0.96, 0.86);
}

@media not (prefers-reduced-motion: reduce) {
  .tt-folder-icon .tt-folder-back,
  .tt-folder-icon .tt-folder-front {
    transition:
      transform 0.28s cubic-bezier(0.42, 0, 0, 1),
      fill-opacity 0.24s cubic-bezier(0.42, 0, 0, 1);
  }
}

/* ------------------------------------------- context menu (CMI ZenUI style) */

/* 图标开关由 JS 读取 cmi-Switch-Icon-Package 后通过 [tt-menu-icons] 属性控制（data: Author Sheet 不使用 chrome-only 媒体查询） */
#tt-context-menu[tt-menu-icons] {
  --menu-image: ${MENU_ICON_SVGS.menu};
}

:is(#tt-context-popup, #tt-context-more-popup)[tt-menu-icons] > :is(menuitem, menu),
:is(#tt-context-sortView-popup, #tt-context-sortWorkspace-popup)[tt-menu-icons] > menuitem,
#tt-nav-more-menu[tt-menu-icons] > :is(menuitem, menu) {
  padding-inline-start: calc(
    var(--fp-contextmenu-menuitem-padding-inline, 10px)
    + var(--menuitem-padding-extra, 8px)
    + var(--fp-contextmenu-menuicon-margin-inline, 12px)
  ) !important;
  background-image: var(--menu-image) !important;
  background-size: var(--fp-contextmenu-menuitem-icon-size, 16px) !important;
  background-position: var(--zen-contextmenu-menuitem-padding-inline, var(--fp-contextmenu-menuitem-padding-inline, 6px)) center !important;
  background-repeat: no-repeat !important;
  -moz-context-properties: fill, fill-opacity !important;
  fill: currentColor !important;
}

:is(#tt-context-popup, #tt-context-more-popup)[tt-menu-icons]:dir(rtl) > :is(menuitem, menu),
:is(#tt-context-sortView-popup, #tt-context-sortWorkspace-popup)[tt-menu-icons]:dir(rtl) > menuitem,
#tt-nav-more-menu[tt-menu-icons]:dir(rtl) > :is(menuitem, menu) {
  background-position: right var(--zen-contextmenu-menuitem-padding-inline, var(--fp-contextmenu-menuitem-padding-inline, 6px)) center !important;
}

#tt-context-moveTo {
  --menu-image: ${MENU_ICON_SVGS.moveTo};
}
#tt-context-moveTo-popup > menuitem.tt-move-to-item {
  max-inline-size: 320px;
  padding-inline-start: calc(
    var(--zen-contextmenu-menuitem-padding-inline, var(--fp-contextmenu-menuitem-padding-inline, 8px))
    + min(var(--tt-move-depth, 0), 8) * 16px
  ) !important;
}
#tt-context-moveTo-popup > menuitem.tt-move-to-item > .menu-iconic-left {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  inline-size: 16px !important;
  min-inline-size: 16px !important;
  block-size: 16px !important;
  margin-inline: 0 8px !important;
}
#tt-context-moveTo-popup > menuitem.tt-move-to-item > .menu-icon,
#tt-context-moveTo-popup > menuitem.tt-move-to-item > .menu-iconic-left > .menu-iconic-icon {
  display: block !important;
  content: var(--menuitem-icon) !important;
  inline-size: 16px !important;
  min-inline-size: 16px !important;
  block-size: 16px !important;
  border-radius: 3px;
  object-fit: contain;
  -moz-context-properties: fill, fill-opacity, stroke !important;
  fill: currentColor;
}
#tt-context-moveTo-popup > menuitem.tt-move-to-item > .menu-icon {
  margin-inline: 0 8px !important;
}
#tt-context-moveTo-popup > menuitem.tt-move-to-item > :is(.menu-iconic-text, .menu-text) {
  padding-inline-start: 0 !important;
  margin-inline-start: 0 !important;
  overflow: hidden;
  text-overflow: ellipsis;
}
#tt-context-toggle {
  --menu-image: ${MENU_ICON_SVGS.collapseTree};
}
#tt-context-toggle[tt-collapsed] {
  --menu-image: ${MENU_ICON_SVGS.expandTree};
}
#tt-context-treeColor {
  --menu-image: ${MENU_ICON_SVGS.treeColor};
}
#tt-context-treeColor-popup > menuitem.tt-color-choice-item {
  position: relative !important;
  padding-inline-end: 28px !important;
}
#tt-context-treeColor-popup > menuitem.tt-color-choice-item > .menu-iconic-left {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  inline-size: 16px !important;
  min-inline-size: 16px !important;
  block-size: 16px !important;
  margin-inline: 0 8px !important;
}
#tt-context-treeColor-popup > menuitem.tt-color-choice-item > .menu-icon,
#tt-context-treeColor-popup > menuitem.tt-color-choice-item > .menu-iconic-left > .menu-iconic-icon {
  display: block !important;
  content: var(--menuitem-icon) !important;
  inline-size: 16px !important;
  min-inline-size: 16px !important;
  block-size: 16px !important;
  object-fit: contain;
  -moz-context-properties: fill, fill-opacity !important;
  fill: currentColor;
}
#tt-context-treeColor-popup > menuitem.tt-color-choice-item > .menu-icon {
  margin-inline: 0 8px !important;
}
#tt-context-treeColor-popup > menuitem.tt-color-choice-item[data-tt-checked="true"]::after {
  content: "" !important;
  position: absolute !important;
  inset-inline-end: 8px !important;
  inset-block-start: 50% !important;
  translate: 0 -50% !important;
  inline-size: 14px !important;
  block-size: 14px !important;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='context-fill' stroke-opacity='context-fill-opacity' stroke-width='1.85' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.2 8.4 6.5 11.7 12.8 4.6'/%3E%3C/svg%3E") !important;
  background-repeat: no-repeat !important;
  background-position: center !important;
  background-size: 14px 14px !important;
  -moz-context-properties: fill, fill-opacity !important;
  fill: currentColor !important;
  pointer-events: none !important;
}
#tt-context-bookmarkTree {
  --menu-image: ${MENU_ICON_SVGS.bookmarkTree};
}
#tt-context-closeTree {
  --menu-image: ${MENU_ICON_SVGS.closeTree};
}
#tt-context-closeChildren {
  --menu-image: ${MENU_ICON_SVGS.closeChildren};
}
#tt-context-newVirtualFolder {
  --menu-image: ${MENU_ICON_SVGS.newVirtualFolder};
}
#tt-context-newSubVirtualFolder {
  --menu-image: ${MENU_ICON_SVGS.newSubVirtualFolder};
}
#tt-context-nest {
  --menu-image: ${MENU_ICON_SVGS.nest};
}
#tt-context-moveOut {
  --menu-image: ${MENU_ICON_SVGS.moveOut};
}
#tt-context-detach {
  --menu-image: ${MENU_ICON_SVGS.detach};
}
#tt-context-collapseAll {
  --menu-image: ${MENU_ICON_SVGS.collapseAll};
}
#tt-context-expandAll {
  --menu-image: ${MENU_ICON_SVGS.expandAll};
}
#tt-context-aiRenameTree {
  --menu-image: ${MENU_ICON_SVGS.aiRenameTree};
}
#tt-context-aiReorganizeTree {
  --menu-image: ${MENU_ICON_SVGS.aiReorganizeTree};
}
#tt-context-aiSelected {
  --menu-image: ${MENU_ICON_SVGS.aiSelected};
}
#tt-context-aiWorkspace {
  --menu-image: ${MENU_ICON_SVGS.aiWorkspace};
}
#tt-context-clearSelected {
  --menu-image: ${MENU_ICON_SVGS.clearSelected};
}
#tt-context-clearWorkspace {
  --menu-image: ${MENU_ICON_SVGS.clearWorkspace};
}
#tt-context-sortView {
  --menu-image: ${MENU_ICON_SVGS.sortView};
}
#tt-context-sortWorkspace {
  --menu-image: ${MENU_ICON_SVGS.sortWorkspace};
}
#tt-context-sortCreatedDesc,
#tt-context-sortViewCreatedDesc {
  --menu-image: ${MENU_ICON_SVGS.sortCreatedDesc};
}
#tt-context-sortCreatedAsc,
#tt-context-sortViewCreatedAsc {
  --menu-image: ${MENU_ICON_SVGS.sortCreatedAsc};
}
#tt-context-sortAccessedDesc,
#tt-context-sortViewAccessedDesc {
  --menu-image: ${MENU_ICON_SVGS.sortAccessedDesc};
}
#tt-context-sortAccessedAsc,
#tt-context-sortViewAccessedAsc {
  --menu-image: ${MENU_ICON_SVGS.sortAccessedAsc};
}
#tt-context-sortViewsDesc,
#tt-context-sortViewViewsDesc {
  --menu-image: ${MENU_ICON_SVGS.sortViewsDesc};
}
#tt-nav-more-tabBack {
  --menu-image: ${MENU_ICON_SVGS.tabBack};
}
#tt-nav-more-tabForward {
  --menu-image: ${MENU_ICON_SVGS.tabForward};
}
#tt-nav-more-sortView {
  --menu-image: ${MENU_ICON_SVGS.sortView};
}
#tt-nav-more-ai {
  --menu-image: ${MENU_ICON_SVGS.aiWorkspace};
}
#tt-nav-more-collapse {
  --menu-image: ${MENU_ICON_SVGS.collapseAll};
}
#tt-nav-more-expand {
  --menu-image: ${MENU_ICON_SVGS.expandAll};
}
#tt-nav-more-clearWorkspace {
  --menu-image: ${MENU_ICON_SVGS.clearWorkspace};
}
#tt-nav-more-lock {
  --menu-image: ${MENU_ICON_SVGS.lock};
}
#tt-nav-more-lock[data-locked="true"] {
  --menu-image: ${MENU_ICON_SVGS.unlock};
}

:is(#tt-nav-sort-menu, #tt-nav-more-sortView-popup) > menuitem.tt-sort-view-item {
  position: relative !important;
  padding-inline-start: 28px !important;
  padding-inline-end: 12px !important;
  background-image: none !important;
}
:is(#tt-nav-sort-menu, #tt-nav-more-sortView-popup) > menuitem.tt-sort-view-item > :is(.menu-icon, .menu-iconic-left, .menu-iconic) {
  display: none !important;
  inline-size: 0 !important;
  min-inline-size: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
}
:is(#tt-nav-sort-menu, #tt-nav-more-sortView-popup) > menuitem.tt-sort-view-item > :is(.menu-text, .menu-iconic-text, .menu-highlightable-text) {
  padding-inline-start: 0 !important;
  margin-inline-start: 0 !important;
}
:is(#tt-nav-sort-menu, #tt-nav-more-sortView-popup) > menuitem.tt-sort-view-item:not([data-tt-checked="true"])::before {
  content: none !important;
  display: none !important;
}
:is(#tt-nav-sort-menu, #tt-nav-more-sortView-popup) > menuitem.tt-sort-view-item[data-tt-checked="true"]::before {
  content: "" !important;
  display: block !important;
  position: absolute !important;
  inset-inline-start: 8px !important;
  inset-block-start: 50% !important;
  translate: 0 -50% !important;
  inline-size: 14px !important;
  block-size: 14px !important;
  margin: 0 !important;
  padding: 0 !important;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='context-fill' stroke-opacity='context-fill-opacity' stroke-width='1.85' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.2 8.4 6.5 11.7 12.8 4.6'/%3E%3C/svg%3E") !important;
  background-repeat: no-repeat !important;
  background-position: center !important;
  background-size: 14px 14px !important;
  -moz-context-properties: fill, fill-opacity !important;
  fill: currentColor !important;
  pointer-events: none !important;
}

#tt-context-more {
  --menu-image: ${MENU_ICON_SVGS.more};
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem[data-tt-has-count] > :is(.menu-text, .menu-iconic-text) {
  flex: 1 1 auto !important;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem[data-tt-has-count] > .menu-accel:not([value]),
:is(#tt-context-popup, #tt-context-more-popup) > menuitem[data-tt-has-count] > .menu-accel[value=""] {
  display: none !important;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem > .tt-menu-count {
  --tt-count-background: light-dark(rgb(0 0 0 / 0.065), rgb(255 255 255 / 0.095));
  display: inline-flex;
  margin-inline: 12px 0;
  opacity: 1;
  scale: 1;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem > .tt-menu-count[hidden] {
  display: none !important;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-aiRenameTree, #tt-context-aiReorganizeTree, #tt-context-aiSelected, #tt-context-aiWorkspace)[tt-unconfigured],
:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-aiRenameTree, #tt-context-aiReorganizeTree, #tt-context-aiSelected, #tt-context-aiWorkspace)[disabled="true"] {
  opacity: 0.45 !important;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-aiRenameTree, #tt-context-aiReorganizeTree, #tt-context-aiSelected, #tt-context-aiWorkspace):not([disabled="true"], [disabled], [tt-unconfigured]):is(:hover, [_moz-menuactive="true"]),
:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-aiRenameTree, #tt-context-aiReorganizeTree, #tt-context-aiSelected, #tt-context-aiWorkspace):not([disabled="true"], [disabled], [tt-unconfigured]):is(:hover, [_moz-menuactive="true"]) > :is(.menu-text, .menu-iconic-text, .menu-accel) {
  color: light-dark(#8a5a10, #e5b85c) !important;
}

:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-clearSelected, #tt-context-clearWorkspace):not([disabled="true"], [disabled]):is(:hover, [_moz-menuactive="true"]),
:is(#tt-context-popup, #tt-context-more-popup) > menuitem:is(#tt-context-clearSelected, #tt-context-clearWorkspace):not([disabled="true"], [disabled]):is(:hover, [_moz-menuactive="true"]) > :is(.menu-text, .menu-iconic-text, .menu-accel),
#tt-nav-more-clearWorkspace:not([disabled="true"], [disabled]):is(:hover, [_moz-menuactive="true"]),
#tt-nav-more-clearWorkspace:not([disabled="true"], [disabled]):is(:hover, [_moz-menuactive="true"]) > :is(.menu-text, .menu-iconic-text, .menu-accel) {
  color: light-dark(#b4232c, #eb7878) !important;
}
`;

    const STYLE_URI = Services.io.newURI(
        `data:text/css;charset=utf-8,${encodeURIComponent(TREE_TABS_CSS)}`
    );

    const setAttr = (el, name, value) => {
        if (el.getAttribute(name) !== value) {
            el.setAttribute(name, value);
        }
    };

    const setDepthVar = (el, depth) => {
        const value = depth ? String(depth) : "";
        if (el.style.getPropertyValue("--tt-depth") !== value) {
            if (value) {
                el.style.setProperty("--tt-depth", value);
            } else {
                el.style.removeProperty("--tt-depth");
            }
        }
    };

    const isSidebarExpanded = () =>
        document.documentElement.getAttribute("zen-sidebar-expanded") === "true";

    const isSidebarRtl = () => {
        const root = document?.documentElement;
        if (!root) {
            return false;
        }
        if (root.matches?.(":dir(rtl)")) {
            return true;
        }
        return window?.getComputedStyle?.(root)?.direction === "rtl";
    };

        return {
            ATTR,
            NODE_COMPUTED_ATTRS,
            STATUS_ATTRS,
            CHILD_ATTENTION_SELECTOR,
            tabNeedsAttention,
            STORE_KEY,
            CREATED_AT_STORE_KEY,
            HISTORY_WINDOW_STORE_KEY,
            SCROLL_WINDOW_STORE_KEY,
            HISTORY_TAB_ID_STORE_KEY,
            VIEW_COUNT_STORE_KEY,
            VIEW_COUNT_RETENTION_MS,
            DEFAULT_VIEW_COUNT_WINDOW,
            resolveViewCountWindow,
            TAB_SORT_MODES,
            DEFAULT_SORT_MODE,
            parseSortModeSpec,
            SECTION_CLASS,
            TAB_DROP_TYPE,
            INDENT_PX,
            CHILD_DROP_ZONE,
            DROP_LVL_STEP_PX,
            HOVER_EXPAND_DELAY_MS,
            MAX_DEPTH_WALK,
            MAX_PERSISTENT_ANCESTORS,
            PREF_BRANCH,
            INCLUDE_PARENT_IN_COUNT,
            NAVIGATOR_ENABLED,
            SIDEBAR_PREVIEW_ID,
            TREE_COLORS,
            FIXED_TREE_COLORS,
            FIXED_TREE_COLOR_KEYS,
            MENU_ICON_SVGS,
            makeColorSwatchDataUri,
            getMaxTreeDepth,
            DEFAULT_TREE_STANDALONE_ORDER,
            resolveTreeStandaloneOrder,
            getTreeStandaloneOrder,
            showNestedParentMarkers,
            getFixedTreeColor,
            isOptEnabled,
            TAB_EVENTS,
            i18n,
            SHORTCUTS: i18n?.shortcuts || null,
            UI_LABELS,
            VIRTUAL_GROUP_ICON,
            VIRTUAL_PAGE_VERSION,
            VIRTUAL_PAGE_FALLBACK_ICON,
            CHILD_PAGE_FALLBACK_ICON,
            TAB_DEPOSIT_EXT_ID,
            TAB_DEPOSIT_INTENT_KEY,
            TAB_DEPOSIT_SOURCE_GROUP_KEY,
            TAB_DEPOSIT_TREE_KEY,
            TAB_DEPOSIT_CONTEXT_KEY,
            resolveGroupColorHex,
            makeTintedFolderDataUri,
            unwrapTabIcon,
            isDummyTabIcon,
            isTabStripSafeIcon,
            needsAsyncIconResolution,
            prettySourceHost,
            DEFAULT_TAB_FAVICON,
            TAB_FAVICON_PAINT_PROPS,
            TAB_FAVICON_STYLE_PROPS,
            resolveTabFaviconSpec,
            adaptSvgTextForImg,
            adaptSvgUriForImg,
            arrayBufferToBase64,
            formatNoticeTooltip,
            makeVirtualGroupURI,
            treeGuideElbowPath,
            TREE_TOOL_ICON_POINTS,
            AI_TOOL_ICON_SPEC,
            SORT_VIEW_TOOL_ICON_SPEC,
            SORT_TABS_TOOL_ICON_SPEC,
            MORE_TOOL_ICON_SPEC,
            CLEAR_WORKSPACE_TOOL_ICON_SPEC,
            TAB_HISTORY_ARROW_PATH,
            TAB_HISTORY_ROTATIONS,
            STYLE_URI,
            setAttr,
            setDepthVar,
            isSidebarExpanded,
            isSidebarRtl,
        };
    };
})();
