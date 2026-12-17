/**
 * 标签树 (Tabs Tree) —— 独立设置页交互控制器
 * 1:1 复刻标签页仓库（Tab Repository）顶栏指示条动画、右侧主题模式切换按钮与多语言下拉菜单、
 * 左侧吸顶侧栏垂直指示条、切页滑动过渡、无框克制按钮、圆润开关、悬浮提示与右下角 Toast。
 */
(() => {
    "use strict";

    const PREF_BRANCH = "sine.tabs-tree.";
    const THEME_STORAGE_KEY = "tt_themeType";
    const VALID_ROUTES = ["general", "panels", "ai", "shortcuts"];
    const SUBSECTIONS_BY_ROUTE = Object.freeze({
        general: ["tree", "appearance", "sorting"],
        panels: ["navigator", "context-menu"],
        ai: ["service", "prompt"],
        shortcuts: ["tree-keys", "history-keys", "navigator-keys"],
    });

    const TREE_COLOR_ITEMS = Object.freeze([
        { value: "auto", hex: "" },
        { value: "yellow", hex: "#faad14" },
        { value: "blue", hex: "#5aa5ff" },
        { value: "green", hex: "#44c783" },
        { value: "purple", hex: "#ad82ff" },
        { value: "red", hex: "#ff747a" },
        { value: "cyan", hex: "#39cacc" },
        { value: "pink", hex: "#ed75bb" },
        { value: "orange", hex: "#ff8a4c" },
        { value: "indigo", hex: "#7889f8" },
        { value: "lime", hex: "#a9c84e" },
        { value: "gray", hex: "#8e929e" },
    ]);

    const AI_PROVIDER_OPTIONS = Object.freeze([
        { value: "deepseek", label: "DeepSeek", base: "https://api.deepseek.com/v1", model: "deepseek-chat", keyHint: "sk-..." },
        { value: "openai", label: "OpenAI", base: "https://api.openai.com/v1", model: "gpt-4.1-mini", keyHint: "sk-..." },
        { value: "claude", label: "Claude (Anthropic)", base: "https://api.anthropic.com/v1", model: "claude-sonnet-4-20250514", keyHint: "sk-ant-..." },
        { value: "gemini", label: "Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash", keyHint: "AIza..." },
        { value: "openrouter", label: "OpenRouter", base: "https://openrouter.ai/api/v1", model: "openai/gpt-4.1-mini", keyHint: "sk-or-..." },
        { value: "grok", label: "Grok (xAI)", base: "https://api.x.ai/v1", model: "grok-3-mini", keyHint: "xai-..." },
        { value: "mistral", label: "Mistral", base: "https://api.mistral.ai/v1", model: "mistral-small-latest", keyHint: "..." },
        { value: "cerebras", label: "Cerebras", base: "https://api.cerebras.ai/v1", model: "llama-3.3-70b", keyHint: "csk-..." },
        { value: "ollama", labelKey: "providerOllama", fallbackLabel: "Ollama (Local)", base: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b", keyHint: "" },
        { value: "custom", labelKey: "providerCustom", fallbackLabel: "Custom Compatible Endpoint", base: "https://api.example.com/v1", model: "gpt-4.1-mini", keyHint: "sk-..." },
    ]);

    const AI_PROVIDER_MAP = Object.freeze(
        Object.fromEntries(AI_PROVIDER_OPTIONS.map((item) => [item.value, item]))
    );

    /** 顶栏多语言切换菜单选项（完整覆盖 Tabs Tree 与 Zen Browser 支持的全部 42 种语言） */
    const LANGUAGE_OPTIONS = Object.freeze([
        { key: "auto", autoLabel: true },
        { key: "zh-CN", label: "简体中文" },
        { key: "zh-TW", label: "繁體中文" },
        { key: "en-US", label: "English (US)" },
        { key: "en-GB", label: "English (UK)" },
        { key: "ja", label: "日本語" },
        { key: "ko", label: "한국어" },
        { key: "vi", label: "Tiếng Việt" },
        { key: "id", label: "Bahasa Indonesia" },
        { key: "th", label: "ไทย" },
        { key: "de", label: "Deutsch" },
        { key: "fr", label: "Français" },
        { key: "es-ES", label: "Español" },
        { key: "pt-BR", label: "Português (Brasil)" },
        { key: "pt-PT", label: "Português (Portugal)" },
        { key: "it", label: "Italiano" },
        { key: "nl", label: "Nederlands" },
        { key: "pl", label: "Polski" },
        { key: "ru", label: "Русский" },
        { key: "uk", label: "Українська" },
        { key: "tr", label: "Türkçe" },
        { key: "cs", label: "Čeština" },
        { key: "sk", label: "Slovenčina" },
        { key: "hu", label: "Magyar" },
        { key: "ro", label: "Română" },
        { key: "bg", label: "Български" },
        { key: "bs", label: "Bosanski" },
        { key: "el", label: "Ελληνικά" },
        { key: "ca", label: "Català" },
        { key: "eu", label: "Euskara" },
        { key: "da", label: "Dansk" },
        { key: "sv-SE", label: "Svenska" },
        { key: "nb", label: "Norsk bokmål" },
        { key: "nn-NO", label: "Norsk nynorsk" },
        { key: "fi", label: "Suomi" },
        { key: "et", label: "Eesti" },
        { key: "lt", label: "Lietuvių" },
        { key: "is", label: "Íslenska" },
        { key: "cy", label: "Cymraeg" },
        { key: "ga-IE", label: "Gaeilge" },
        { key: "ar", label: "العربية" },
        { key: "fa", label: "فارسی" },
        { key: "he", label: "עברית" },
    ]);

    const LANGUAGE_OPTION_KEY_SET = new Set(LANGUAGE_OPTIONS.map((item) => item.key));

    const NAVIGATOR_BUTTON_PREFS = Object.freeze([
        "navigatorShowMore",
        "navigatorShowTabBack",
        "navigatorShowTabForward",
        "navigatorShowAi",
        "navigatorShowSortView",
        "navigatorShowCollapse",
        "navigatorShowExpand",
        "navigatorShowClearWorkspace",
        "navigatorShowLock",
    ]);

    const NAVIGATOR_MORE_ITEM_PREFS = Object.freeze([
        "navigatorMoreShowTabBack",
        "navigatorMoreShowTabForward",
        "navigatorMoreShowAi",
        "navigatorMoreShowSortView",
        "navigatorMoreShowCollapse",
        "navigatorMoreShowExpand",
        "navigatorMoreShowClearWorkspace",
        "navigatorMoreShowLock",
    ]);

    const CONTEXT_MENU_GROUPS = Object.freeze([
        {
            id: "move-fold",
            prefs: ["menuShowMoveTo", "menuShowToggle"],
        },
        {
            id: "close",
            prefs: ["menuShowCloseTree", "menuShowCloseChildren"],
        },
        {
            id: "structure",
            prefs: [
                "menuShowNewVirtualFolder",
                "menuShowNewSubVirtualFolder",
                "menuShowNest",
                "menuShowMoveOut",
                "menuShowDetach",
            ],
        },
        {
            id: "batch-ai",
            prefs: [
                "menuShowCollapseAll",
                "menuShowExpandAll",
                "menuShowAiRenameTree",
                "menuShowAiReorganizeTree",
                "menuShowAiSelected",
                "menuShowAiWorkspace",
            ],
        },
        {
            id: "color-bookmark",
            prefs: ["menuShowTreeColor", "menuShowBookmarkTree"],
        },
        {
            id: "sort-clear",
            prefs: ["menuShowSortView", "menuShowSortWorkspace", "menuShowClearSelected", "menuShowClearWorkspace"],
        },
        {
            id: "more",
            prefs: ["menuShowMore"],
        },
    ]);

    const CONTEXT_MENU_ALL_PREFS = Object.freeze(
        CONTEXT_MENU_GROUPS.flatMap((g) => g.prefs)
    );

    const CONTEXT_MENU_MORE_GROUPS = Object.freeze(
        CONTEXT_MENU_GROUPS
            .filter((g) => g.id !== "more")
            .map((g) => Object.freeze({
                id: g.id,
                prefs: Object.freeze(g.prefs.map((p) => p.replace(/^menuShow/, "menuMoreShow"))),
            }))
    );

    const BOOLEAN_DEFAULTS = Object.freeze({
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

    const STRING_DEFAULTS = Object.freeze({
        themeType: "auto",
        language: "auto",
        maxDepth: "4",
        treeColor: "auto",
        parentMarkerScope: "top",
        treeStandaloneOrder: "mixed",
        viewCountWindow: "7d",
        aiProvider: "deepseek",
        aiApiKey: "",
        aiBaseUrl: "",
        aiModel: "",
        aiPrompt: "",
    });

    /** Lucide v1.37.0 精确 SVG 路径（仅保留实际使用的图标，1:1 对齐 Tab Repository） */
    const LUCIDE_PATHS = Object.freeze({
        "sparkles": [
            { tag: "path", d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" },
            { tag: "path", d: "M20 2v4" },
            { tag: "path", d: "M22 4h-4" },
            { tag: "circle", cx: 4, cy: 20, r: 2 },
        ],
        "layers": [
            { tag: "path", d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" },
            { tag: "path", d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" },
            { tag: "path", d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" },
        ],
        "palette": [
            { tag: "circle", cx: 13.5, cy: 6.5, r: 0.5, fill: "currentColor" },
            { tag: "circle", cx: 17.5, cy: 10.5, r: 0.5, fill: "currentColor" },
            { tag: "circle", cx: 8.5, cy: 7.5, r: 0.5, fill: "currentColor" },
            { tag: "circle", cx: 6.5, cy: 12.5, r: 0.5, fill: "currentColor" },
            { tag: "path", d: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" },
        ],
        "arrow-up-down": [
            { tag: "path", d: "m21 16-4 4-4-4" },
            { tag: "path", d: "M17 20V4" },
            { tag: "path", d: "m3 8 4-4 4 4" },
            { tag: "path", d: "M7 4v16" },
        ],
        "panel-left": [
            { tag: "rect", width: 18, height: 18, x: 3, y: 3, rx: 2 },
            { tag: "path", d: "M9 3v18" },
        ],
        "menu": [
            { tag: "line", x1: 4, x2: 20, y1: 12, y2: 12 },
            { tag: "line", x1: 4, x2: 20, y1: 6, y2: 6 },
            { tag: "line", x1: 4, x2: 20, y1: 18, y2: 18 },
        ],
        "more-vertical": [
            { tag: "circle", cx: 12, cy: 12, r: 1 },
            { tag: "circle", cx: 12, cy: 5, r: 1 },
            { tag: "circle", cx: 12, cy: 19, r: 1 },
        ],
        "keyboard": [
            { tag: "path", d: "M10 8h.01" },
            { tag: "path", d: "M12 12h.01" },
            { tag: "path", d: "M14 8h.01" },
            { tag: "path", d: "M16 12h.01" },
            { tag: "path", d: "M18 8h.01" },
            { tag: "path", d: "M6 8h.01" },
            { tag: "path", d: "M7 16h10" },
            { tag: "path", d: "M8 12h.01" },
            { tag: "rect", width: 20, height: 16, x: 2, y: 4, rx: 2 },
        ],
        "file-text": [
            { tag: "path", d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" },
            { tag: "path", d: "M14 2v4a2 2 0 0 0 2 2h4" },
            { tag: "path", d: "M10 9H8" },
            { tag: "path", d: "M16 13H8" },
            { tag: "path", d: "M16 17H8" },
        ],
        "rotate-ccw": [
            { tag: "path", d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" },
            { tag: "path", d: "M3 3v5h5" },
        ],
        "eraser": [
            { tag: "path", d: "m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" },
            { tag: "path", d: "M22 21H7" },
            { tag: "path", d: "m5 11 9 9" },
        ],
        "zap": [
            { tag: "path", d: "M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" },
        ],
        "check": [
            { tag: "path", d: "M20 6 9 17l-5-5" },
        ],
        "check-circle": [
            { tag: "path", d: "M21.801 10A10 10 0 1 1 17 3.335" },
            { tag: "path", d: "m9 11 3 3L22 4" },
        ],
        "alert-triangle": [
            { tag: "path", d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" },
            { tag: "line", x1: 12, x2: 12, y1: 9, y2: 13 },
            { tag: "line", x1: 12, x2: 12.01, y1: 17, y2: 17 },
        ],
        "x-circle": [
            { tag: "circle", cx: 12, cy: 12, r: 10 },
            { tag: "path", d: "m15 9-6 6" },
            { tag: "path", d: "m9 9 6 6" },
        ],
        "info": [
            { tag: "circle", cx: 12, cy: 12, r: 10 },
            { tag: "path", d: "M12 16v-4" },
            { tag: "path", d: "M12 8h.01" },
        ],
        "sun": [
            { tag: "circle", cx: 12, cy: 12, r: 4 },
            { tag: "path", d: "M12 2v2" },
            { tag: "path", d: "M12 20v2" },
            { tag: "path", d: "m4.93 4.93 1.41 1.41" },
            { tag: "path", d: "m17.66 17.66 1.41 1.41" },
            { tag: "path", d: "M2 12h2" },
            { tag: "path", d: "M20 12h2" },
            { tag: "path", d: "m6.34 17.66-1.41 1.41" },
            { tag: "path", d: "m19.07 4.93-1.41 1.41" },
        ],
        "moon": [
            { tag: "path", d: "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" },
        ],
        "sun-moon": [
            { tag: "path", d: "M12 2v2" },
            { tag: "path", d: "M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715" },
            { tag: "path", d: "M16 12a4 4 0 0 0-4-4" },
            { tag: "path", d: "m19 5-1.256 1.256" },
            { tag: "path", d: "M20 12h2" },
        ],
        "languages": [
            { tag: "path", d: "m5 8 6 6" },
            { tag: "path", d: "m4 14 6-6 2-3" },
            { tag: "path", d: "M2 5h12" },
            { tag: "path", d: "M7 2h1" },
            { tag: "path", d: "m22 22-5-10-5 10" },
            { tag: "path", d: "M14 18h6" },
        ],
    });

    /** 独立设置页结构与操作短语多语言表（完整覆盖顶栏语言切换菜单全部 14 种语言 + 42 语言兜底） */
    const PAGE_UI_BASE_EN = Object.freeze({
        pageTitleFmt: "{name} · Settings",
        navAriaLabel: "Tabs Tree Settings Navigation",
        navGeneral: "General & Appearance",
        navPanels: "Panels & Menus",
        navAi: "AI Organize",
        navShortcuts: "Shortcuts",
        sideSorting: "History & Sorting",
        sideNavigator: "Navigator Panel",
        sideAiService: "Provider & Model",
        sideAiPrompt: "Built-in Prompt",
        sideTreeKeys: "Tree Actions",
        sideHistoryKeys: "Visit History",
        grpInteraction: "Interaction & Alerts",
        grpGuideLines: "Tree Guide Lines",
        grpParentMarkers: "Branch Markers",
        grpCountBadges: "Collapsed Count Badges",
        grpToolbarHistory: "Toolbar History Buttons",
        grpViewSorting: "Visit Count & Auto-Sort",
        grpNavTopbar: "Top Bar Buttons",
        grpCtxMoveFold: "Move & Fold",
        grpCtxClose: "Close Branch",
        grpCtxStructure: "Tree Structure Actions",
        grpCtxBatchAi: "Expand/Collapse & AI",
        grpCtxSortClear: "View, Sort & Disband",
        grpCtxMore: "More Actions",
        selectAll: "Select all",
        clearAll: "Deselect all",
        resetSection: "Restore defaults",
        resetAllShortcuts: "Reset all",
        restoredToast: "Restored default settings",
        navDisabledHint: "The navigator panel is currently disabled. Turn on the switch above to configure top bar buttons.",
        aiReady: "Ready",
        aiLocalKeyless: "Local / Keyless",
        aiMissingKey: "No API Key",
        aiPromptCustom: "Customized",
        aiPromptDefault: "Default",
        clickToCopyFmt: "Click to copy {label}",
        copiedFmt: "Copied {label}",
        copyFailedFmt: "Failed to copy {label}",
        themeLight: "Light",
        themeDark: "Dark",
        themeAuto: "System",
        themeCurrentFmt: "Theme mode: {theme}",
        themeSwitchToLight: "Switch to light mode",
        themeSwitchToDark: "Switch to dark mode",
        themeSwitchToAuto: "Switch to system theme",
        switchLanguage: "Switch display language",
        switchLanguageSuccess: "Display language switched",
        langAutoLabel: "Auto (Follow Browser)",
    });

    const PAGE_UI_OVERRIDES = Object.freeze({
        "zh-CN": Object.freeze({
            pageTitleFmt: "{name} · 设置",
            navAriaLabel: "标签树设置导航",
            navGeneral: "常规与外观",
            navPanels: "面板与菜单",
            navAi: "AI 智能整理",
            navShortcuts: "快捷键",
            sideSorting: "历史与排序",
            sideNavigator: "侧栏导航面板",
            sideAiService: "服务与模型",
            sideAiPrompt: "内置提示词",
            sideTreeKeys: "树结构操作",
            sideHistoryKeys: "访问历史切换",
            grpInteraction: "交互与状态提醒",
            grpGuideLines: "树引导线",
            grpParentMarkers: "分支指示条",
            grpCountBadges: "折叠数量角标",
            grpToolbarHistory: "工具栏历史按钮",
            grpViewSorting: "访问统计与自动排列",
            grpNavTopbar: "导航面板顶栏按钮",
            grpCtxMoveFold: "移动与折叠",
            grpCtxClose: "关闭分支",
            grpCtxStructure: "树级调整",
            grpCtxBatchAi: "全局折叠与 AI 智能整理",
            grpCtxSortClear: "查看、排列与解散",
            grpCtxMore: "更多操作",
            selectAll: "全选",
            clearAll: "全不选",
            resetSection: "恢复默认",
            resetAllShortcuts: "全部恢复默认",
            restoredToast: "已恢复当前分组默认设置",
            navDisabledHint: "侧栏导航面板当前已关闭；开启上方总开关后即可配置顶栏快捷按钮。",
            aiReady: "已就绪",
            aiLocalKeyless: "本地免密",
            aiMissingKey: "未设密钥",
            aiPromptCustom: "已自定义",
            aiPromptDefault: "默认",
            clickToCopyFmt: "点击复制{label}",
            copiedFmt: "已复制{label}",
            copyFailedFmt: "复制{label}失败",
            themeLight: "浅色",
            themeDark: "深色",
            themeAuto: "跟随系统",
            themeCurrentFmt: "主题模式：{theme}",
            themeSwitchToLight: "切换至浅色模式",
            themeSwitchToDark: "切换至深色模式",
            themeSwitchToAuto: "切换至跟随系统",
            switchLanguage: "切换界面显示语言",
            switchLanguageSuccess: "切换界面显示语言成功",
            langAutoLabel: "自动（跟随浏览器）",
        }),
        "zh-TW": Object.freeze({
            pageTitleFmt: "{name} · 設定",
            navAriaLabel: "分頁樹設定導覽",
            navGeneral: "一般與外觀",
            navPanels: "面板與選單",
            navAi: "AI 智慧整理",
            navShortcuts: "快捷鍵",
            sideSorting: "歷史與排序",
            sideNavigator: "側欄導覽面板",
            sideAiService: "服務與模型",
            sideAiPrompt: "內建提示詞",
            sideTreeKeys: "樹結構操作",
            sideHistoryKeys: "造訪歷史切換",
            grpInteraction: "互動與狀態提醒",
            grpGuideLines: "樹引導線",
            grpParentMarkers: "分支指示條",
            grpCountBadges: "折疊數量角標",
            grpToolbarHistory: "工具列歷史按鈕",
            grpViewSorting: "造訪統計與自動排列",
            grpNavTopbar: "導覽面板頂欄按鈕",
            grpCtxMoveFold: "移動與折疊",
            grpCtxClose: "關閉分支",
            grpCtxStructure: "樹級調整",
            grpCtxBatchAi: "全域折疊與 AI 智慧整理",
            grpCtxSortClear: "檢視、排列與解散",
            grpCtxMore: "更多操作",
            selectAll: "全選",
            clearAll: "全不選",
            resetSection: "恢復預設",
            resetAllShortcuts: "全部恢復預設",
            restoredToast: "已恢復目前分組預設設定",
            navDisabledHint: "側欄導覽面板目前為關閉狀態；開啟上方總開關後即可設定頂欄按鈕。",
            aiReady: "已就緒",
            aiLocalKeyless: "本機免密",
            aiMissingKey: "未設金鑰",
            aiPromptCustom: "已自訂",
            aiPromptDefault: "預設",
            clickToCopyFmt: "點擊複製{label}",
            copiedFmt: "已複製{label}",
            copyFailedFmt: "複製{label}失敗",
            themeLight: "淺色",
            themeDark: "深色",
            themeAuto: "跟隨系統",
            themeCurrentFmt: "主題模式：{theme}",
            themeSwitchToLight: "切換至淺色模式",
            themeSwitchToDark: "切換至深色模式",
            themeSwitchToAuto: "切換至跟隨系統",
            switchLanguage: "切換介面顯示語言",
            switchLanguageSuccess: "切換介面顯示語言成功",
            langAutoLabel: "自動（跟隨瀏覽器）",
        }),
        ja: Object.freeze({
            pageTitleFmt: "{name} · 設定",
            navAriaLabel: "タブツリー設定ナビゲーション",
            navGeneral: "一般と外観",
            navPanels: "パネルとメニュー",
            navAi: "AI 自動整理",
            navShortcuts: "ショートカット",
            sideSorting: "履歴と並び替え",
            sideNavigator: "ナビゲーターパネル",
            sideAiService: "接続とモデル",
            sideAiPrompt: "内蔵プロンプト",
            sideTreeKeys: "ツリー操作",
            sideHistoryKeys: "表示履歴移動",
            grpInteraction: "操作と状態通知",
            grpGuideLines: "ツリーガイド線",
            grpParentMarkers: "ブランチマーカー",
            grpCountBadges: "折りたたみ数バッジ",
            grpToolbarHistory: "ツールバー履歴ボタン",
            grpViewSorting: "閲覧数集計と自動並び替え",
            grpNavTopbar: "ナビゲーター上部ボタン",
            grpCtxMoveFold: "移動と折りたたみ",
            grpCtxClose: "ブランチを閉じる",
            grpCtxStructure: "ツリー構造の調整",
            grpCtxBatchAi: "一括開閉と AI 自動整理",
            grpCtxSortClear: "表示・並び替え・解散",
            grpCtxMore: "その他の操作",
            selectAll: "すべて選択",
            clearAll: "すべて解除",
            resetSection: "既定に戻す",
            resetAllShortcuts: "すべて既定に戻す",
            restoredToast: "既定の設定に戻しました",
            navDisabledHint: "ナビゲーターパネルは現在無効です。上のスイッチをオンにすると上部バーのボタンを設定できます。",
            aiReady: "準備完了",
            aiLocalKeyless: "ローカル（キー不要）",
            aiMissingKey: "キー未設定",
            aiPromptCustom: "カスタム",
            aiPromptDefault: "既定",
            clickToCopyFmt: "クリックして{label}をコピー",
            copiedFmt: "{label}をコピーしました",
            copyFailedFmt: "{label}のコピーに失敗しました",
            themeLight: "ライト",
            themeDark: "ダーク",
            themeAuto: "システム連動",
            themeCurrentFmt: "テーマモード：{theme}",
            themeSwitchToLight: "ライトモードに切り替え",
            themeSwitchToDark: "ダークモードに切り替え",
            themeSwitchToAuto: "システム連動に切り替え",
            switchLanguage: "表示言語を切り替え",
            switchLanguageSuccess: "表示言語を切り替えました",
            langAutoLabel: "自動（ブラウザに従う）",
        }),
        ko: Object.freeze({
            pageTitleFmt: "{name} · 설정",
            navAriaLabel: "탭 트리 설정 탐색",
            navGeneral: "일반 및 모양",
            navPanels: "패널 및 메뉴",
            navAi: "AI 스마트 정리",
            navShortcuts: "단축키",
            sideSorting: "기록 및 정렬",
            sideNavigator: "탐색 패널",
            sideAiService: "서비스 및 모델",
            sideAiPrompt: "기본 프롬프트",
            sideTreeKeys: "트리 조작",
            sideHistoryKeys: "방문 기록 이동",
            grpInteraction: "상호작용 및 상태 알림",
            grpGuideLines: "트리 가이드선",
            grpParentMarkers: "브랜치 표시줄",
            grpCountBadges: "접힘 개수 배지",
            grpToolbarHistory: "도구 모음 기록 버튼",
            grpViewSorting: "방문 통계 및 자동 정렬",
            grpNavTopbar: "탐색 패널 상단 버튼",
            grpCtxMoveFold: "이동 및 접기",
            grpCtxClose: "브랜치 닫기",
            grpCtxStructure: "트리 구조 조정",
            grpCtxBatchAi: "전체 접기/펼치기 및 AI 정리",
            grpCtxSortClear: "보기, 정렬 및 해체",
            grpCtxMore: "더 많은 작업",
            selectAll: "전체 선택",
            clearAll: "선택 해제",
            resetSection: "기본값 복원",
            resetAllShortcuts: "모두 기본값 복원",
            restoredToast: "기본 설정으로 복원되었습니다",
            navDisabledHint: "탐색 패널이 현재 비활성화되어 있습니다. 위 스위치를 켜면 상단 버튼을 구성할 수 있습니다.",
            aiReady: "준비됨",
            aiLocalKeyless: "로컬 무인증",
            aiMissingKey: "키 없음",
            aiPromptCustom: "사용자 지정",
            aiPromptDefault: "기본값",
            clickToCopyFmt: "클릭하여 {label} 복사",
            copiedFmt: "{label} 복사됨",
            copyFailedFmt: "{label} 복사 실패",
            themeLight: "라이트",
            themeDark: "다크",
            themeAuto: "시스템 설정",
            themeCurrentFmt: "테마 모드: {theme}",
            themeSwitchToLight: "라이트 모드로 전환",
            themeSwitchToDark: "다크 모드로 전환",
            themeSwitchToAuto: "시스템 테마로 전환",
            switchLanguage: "표시 언어 변경",
            switchLanguageSuccess: "표시 언어가 변경되었습니다",
            langAutoLabel: "자동 (브라우저 따르기)",
        }),
        vi: Object.freeze({
            pageTitleFmt: "{name} · Cài đặt",
            navAriaLabel: "Điều hướng cài đặt Cây thẻ",
            navGeneral: "Chung & Giao diện",
            navPanels: "Bảng & Menu",
            navAi: "Sắp xếp AI",
            navShortcuts: "Phím tắt",
            sideSorting: "Lịch sử & Sắp xếp",
            sideNavigator: "Bảng điều hướng",
            sideAiService: "Dịch vụ & Mô hình",
            sideAiPrompt: "Prompt tích hợp",
            sideTreeKeys: "Thao tác cây",
            sideHistoryKeys: "Lịch sử truy cập",
            selectAll: "Chọn tất cả",
            clearAll: "Bỏ chọn tất cả",
            resetSection: "Khôi phục mặc định",
            resetAllShortcuts: "Đặt lại tất cả",
            restoredToast: "Đã khôi phục cài đặt mặc định",
            aiReady: "Sẵn sàng",
            aiLocalKeyless: "Cục bộ / Không khóa",
            aiMissingKey: "Chưa có khóa",
            aiPromptCustom: "Đã tùy chỉnh",
            aiPromptDefault: "Mặc định",
            themeLight: "Sáng",
            themeDark: "Tối",
            themeAuto: "Theo hệ thống",
            themeCurrentFmt: "Chế độ giao diện: {theme}",
            themeSwitchToLight: "Chuyển sang chế độ sáng",
            themeSwitchToDark: "Chuyển sang chế độ tối",
            themeSwitchToAuto: "Chuyển sang theo hệ thống",
            switchLanguage: "Chuyển ngôn ngữ hiển thị",
            switchLanguageSuccess: "Đã chuyển ngôn ngữ hiển thị",
            langAutoLabel: "Tự động (Theo trình duyệt)",
        }),
        "es-ES": Object.freeze({
            pageTitleFmt: "{name} · Ajustes",
            navAriaLabel: "Navegación de ajustes del árbol de pestañas",
            navGeneral: "General y apariencia",
            navPanels: "Paneles y menús",
            navAi: "Organización IA",
            navShortcuts: "Atajos",
            sideSorting: "Historial y orden",
            sideNavigator: "Panel de navegación",
            sideAiService: "Proveedor y modelo",
            sideAiPrompt: "Prompt integrado",
            sideTreeKeys: "Acciones del árbol",
            sideHistoryKeys: "Historial de visitas",
            selectAll: "Seleccionar todo",
            clearAll: "Deseleccionar todo",
            resetSection: "Restaurar predeterminados",
            resetAllShortcuts: "Restablecer todo",
            restoredToast: "Ajustes predeterminados restaurados",
            aiReady: "Listo",
            aiLocalKeyless: "Local / Sin clave",
            aiMissingKey: "Sin clave API",
            aiPromptCustom: "Personalizado",
            aiPromptDefault: "Predeterminado",
            themeLight: "Claro",
            themeDark: "Oscuro",
            themeAuto: "Sistema",
            themeCurrentFmt: "Modo de tema: {theme}",
            themeSwitchToLight: "Cambiar a modo claro",
            themeSwitchToDark: "Cambiar a modo oscuro",
            themeSwitchToAuto: "Cambiar al tema del sistema",
            switchLanguage: "Cambiar idioma de interfaz",
            switchLanguageSuccess: "Idioma de interfaz cambiado",
            langAutoLabel: "Automático (Seguir navegador)",
        }),
        fr: Object.freeze({
            pageTitleFmt: "{name} · Paramètres",
            navAriaLabel: "Navigation des paramètres de l’arborescence d’onglets",
            navGeneral: "Général et apparence",
            navPanels: "Panneaux et menus",
            navAi: "Organisation IA",
            navShortcuts: "Raccourcis",
            sideSorting: "Historique et tri",
            sideNavigator: "Panneau de navigation",
            sideAiService: "Fournisseur et modèle",
            sideAiPrompt: "Invite intégrée",
            sideTreeKeys: "Actions de l’arbre",
            sideHistoryKeys: "Historique de visite",
            selectAll: "Tout sélectionner",
            clearAll: "Tout désélectionner",
            resetSection: "Rétablir par défaut",
            resetAllShortcuts: "Tout réinitialiser",
            restoredToast: "Paramètres par défaut rétablis",
            aiReady: "Prêt",
            aiLocalKeyless: "Local / Sans clé",
            aiMissingKey: "Clé manquante",
            aiPromptCustom: "Personnalisé",
            aiPromptDefault: "Par défaut",
            themeLight: "Clair",
            themeDark: "Sombre",
            themeAuto: "Système",
            themeCurrentFmt: "Mode de thème : {theme}",
            themeSwitchToLight: "Passer au mode clair",
            themeSwitchToDark: "Passer au mode sombre",
            themeSwitchToAuto: "Suivre le thème du système",
            switchLanguage: "Changer la langue d’affichage",
            switchLanguageSuccess: "Langue d’affichage modifiée",
            langAutoLabel: "Auto (Suivre le navigateur)",
        }),
        "pt-BR": Object.freeze({
            pageTitleFmt: "{name} · Configurações",
            navAriaLabel: "Navegação de configurações da árvore de abas",
            navGeneral: "Geral e aparência",
            navPanels: "Painéis e menus",
            navAi: "Organização IA",
            navShortcuts: "Atalhos",
            sideSorting: "Histórico e ordem",
            sideNavigator: "Painel navegador",
            sideAiService: "Provedor e modelo",
            sideAiPrompt: "Prompt integrado",
            sideTreeKeys: "Ações da árvore",
            sideHistoryKeys: "Histórico de visitas",
            selectAll: "Selecionar tudo",
            clearAll: "Desmarcar tudo",
            resetSection: "Restaurar padrões",
            resetAllShortcuts: "Redefinir tudo",
            restoredToast: "Configurações padrão restauradas",
            aiReady: "Pronto",
            aiLocalKeyless: "Local / Sem chave",
            aiMissingKey: "Sem chave API",
            aiPromptCustom: "Personalizado",
            aiPromptDefault: "Padrão",
            themeLight: "Claro",
            themeDark: "Escuro",
            themeAuto: "Sistema",
            themeCurrentFmt: "Modo de tema: {theme}",
            themeSwitchToLight: "Mudar para modo claro",
            themeSwitchToDark: "Mudar para modo escuro",
            themeSwitchToAuto: "Mudar para tema do sistema",
            switchLanguage: "Alterar idioma de exibição",
            switchLanguageSuccess: "Idioma de exibição alterado",
            langAutoLabel: "Automático (Seguir navegador)",
        }),
        "pt-PT": Object.freeze({
            pageTitleFmt: "{name} · Definições",
            navAriaLabel: "Navegação de definições da árvore de separadores",
            navGeneral: "Geral e aparência",
            navPanels: "Painéis e menus",
            navAi: "Organização IA",
            navShortcuts: "Atalhos",
            sideSorting: "Histórico e ordenação",
            sideNavigator: "Painel de navegação",
            sideAiService: "Fornecedor e modelo",
            sideAiPrompt: "Prompt integrado",
            sideTreeKeys: "Ações da árvore",
            sideHistoryKeys: "Histórico de visitas",
            selectAll: "Selecionar tudo",
            clearAll: "Desselecionar tudo",
            resetSection: "Repor predefinições",
            resetAllShortcuts: "Repor tudo",
            restoredToast: "Predefinições repostas",
            aiReady: "Pronto",
            aiLocalKeyless: "Local / Sem chave",
            aiMissingKey: "Sem chave API",
            aiPromptCustom: "Personalizado",
            aiPromptDefault: "Predefinido",
            themeLight: "Claro",
            themeDark: "Escuro",
            themeAuto: "Sistema",
            themeCurrentFmt: "Modo de tema: {theme}",
            themeSwitchToLight: "Mudar para modo claro",
            themeSwitchToDark: "Mudar para modo escuro",
            themeSwitchToAuto: "Mudar para tema do sistema",
            switchLanguage: "Mudar idioma de apresentação",
            switchLanguageSuccess: "Idioma de apresentação alterado",
            langAutoLabel: "Automático (Seguir navegador)",
        }),
        ru: Object.freeze({
            pageTitleFmt: "{name} · Настройки",
            navAriaLabel: "Навигация настроек дерева вкладок",
            navGeneral: "Общие и внешний вид",
            navPanels: "Панели и меню",
            navAi: "ИИ-сортировка",
            navShortcuts: "Сочетания клавиш",
            sideSorting: "История и сортировка",
            sideNavigator: "Панель навигации",
            sideAiService: "Провайдер и модель",
            sideAiPrompt: "Встроенный промпт",
            sideTreeKeys: "Действия с деревом",
            sideHistoryKeys: "История переходов",
            selectAll: "Выбрать все",
            clearAll: "Снять выбор",
            resetSection: "По умолчанию",
            resetAllShortcuts: "Сбросить все",
            restoredToast: "Настройки по умолчанию восстановлены",
            aiReady: "Готово",
            aiLocalKeyless: "Локально / Без ключа",
            aiMissingKey: "Нет API-ключа",
            aiPromptCustom: "Изменён",
            aiPromptDefault: "По умолчанию",
            themeLight: "Светлая",
            themeDark: "Тёмная",
            themeAuto: "Системная",
            themeCurrentFmt: "Тема: {theme}",
            themeSwitchToLight: "Переключить на светлую тему",
            themeSwitchToDark: "Переключить на тёмную тему",
            themeSwitchToAuto: "Переключить на системную тему",
            switchLanguage: "Изменить язык интерфейса",
            switchLanguageSuccess: "Язык интерфейса изменён",
            langAutoLabel: "Авто (как в браузере)",
        }),
        de: Object.freeze({
            pageTitleFmt: "{name} · Einstellungen",
            navAriaLabel: "Einstellungen der Tab-Baumstruktur",
            navGeneral: "Allgemein & Darstellung",
            navPanels: "Leisten & Menüs",
            navAi: "KI-Sortierung",
            navShortcuts: "Tastenkürzel",
            sideSorting: "Verlauf & Sortierung",
            sideNavigator: "Navigationspanel",
            sideAiService: "Anbieter & Modell",
            sideAiPrompt: "Integrierter Prompt",
            sideTreeKeys: "Baumaktionen",
            sideHistoryKeys: "Besuchsverlauf",
            selectAll: "Alle auswählen",
            clearAll: "Auswahl aufheben",
            resetSection: "Standard wiederherstellen",
            resetAllShortcuts: "Alle zurücksetzen",
            restoredToast: "Standardeinstellungen wiederhergestellt",
            aiReady: "Bereit",
            aiLocalKeyless: "Lokal / Ohne Schlüssel",
            aiMissingKey: "Kein API-Schlüssel",
            aiPromptCustom: "Angepasst",
            aiPromptDefault: "Standard",
            themeLight: "Hell",
            themeDark: "Dunkel",
            themeAuto: "System",
            themeCurrentFmt: "Designmodus: {theme}",
            themeSwitchToLight: "Zum hellen Modus wechseln",
            themeSwitchToDark: "Zum dunklen Modus wechseln",
            themeSwitchToAuto: "Zum Systemdesign wechseln",
            switchLanguage: "Anzeigesprache wechseln",
            switchLanguageSuccess: "Anzeigesprache geändert",
            langAutoLabel: "Automatisch (Browser folgen)",
        }),
        it: Object.freeze({
            pageTitleFmt: "{name} · Impostazioni",
            navAriaLabel: "Navigazione impostazioni albero schede",
            navGeneral: "Generali e aspetto",
            navPanels: "Pannelli e menu",
            navAi: "Organizzazione IA",
            navShortcuts: "Scorciatoie",
            sideSorting: "Cronologia e ordine",
            sideNavigator: "Pannello di navigazione",
            sideAiService: "Fornitore e modello",
            sideAiPrompt: "Prompt integrato",
            sideTreeKeys: "Azioni albero",
            sideHistoryKeys: "Cronologia visite",
            selectAll: "Seleziona tutto",
            clearAll: "Deseleziona tutto",
            resetSection: "Ripristina predefiniti",
            resetAllShortcuts: "Ripristina tutto",
            restoredToast: "Impostazioni predefinite ripristinate",
            aiReady: "Pronto",
            aiLocalKeyless: "Locale / Senza chiave",
            aiMissingKey: "Nessuna chiave API",
            aiPromptCustom: "Personalizzato",
            aiPromptDefault: "Predefinito",
            themeLight: "Chiaro",
            themeDark: "Scuro",
            themeAuto: "Sistema",
            themeCurrentFmt: "Modalità tema: {theme}",
            themeSwitchToLight: "Passa al tema chiaro",
            themeSwitchToDark: "Passa al tema scuro",
            themeSwitchToAuto: "Passa al tema di sistema",
            switchLanguage: "Cambia lingua di visualizzazione",
            switchLanguageSuccess: "Lingua di visualizzazione aggiornata",
            langAutoLabel: "Automatico (Segui browser)",
        }),
        "en-GB": Object.freeze({
            navAi: "AI Organise",
            selectAll: "Select all",
            clearAll: "Deselect all",
            resetSection: "Restore defaults",
            aiPromptCustom: "Customised",
            langAutoLabel: "Auto (Follow Browser)",
        }),
        id: Object.freeze({
            pageTitleFmt: "{name} · Pengaturan",
            navAriaLabel: "Navigasi Pengaturan Pohon Tab",
            navGeneral: "Umum & Tampilan",
            navPanels: "Panel & Menu",
            navAi: "Rapikan dengan AI",
            navShortcuts: "Pintasan",
            sideSorting: "Riwayat & Urutan",
            sideNavigator: "Panel Navigasi",
            sideAiService: "Penyedia & Model",
            sideAiPrompt: "Prompt Bawaan",
            sideTreeKeys: "Aksi Pohon",
            sideHistoryKeys: "Riwayat Kunjungan",
            selectAll: "Pilih semua",
            clearAll: "Hapus pilihan",
            resetSection: "Pulihkan bawaan",
            resetAllShortcuts: "Atur ulang semua",
            restoredToast: "Pengaturan bawaan dipulihkan",
            aiReady: "Siap",
            aiLocalKeyless: "Lokal / Tanpa Kunci",
            aiMissingKey: "Tanpa Kunci API",
            aiPromptCustom: "Kustom",
            aiPromptDefault: "Bawaan",
            themeLight: "Terang",
            themeDark: "Gelap",
            themeAuto: "Sistem",
            themeCurrentFmt: "Mode tema: {theme}",
            themeSwitchToLight: "Beralih ke mode terang",
            themeSwitchToDark: "Beralih ke mode gelap",
            themeSwitchToAuto: "Beralih ke tema sistem",
            switchLanguage: "Ubah bahasa tampilan",
            switchLanguageSuccess: "Bahasa tampilan diubah",
            langAutoLabel: "Otomatis (Ikuti Browser)",
        }),
        th: Object.freeze({
            pageTitleFmt: "{name} · การตั้งค่า",
            navAriaLabel: "การนำทางการตั้งค่าโครงสร้างแท็บ",
            navGeneral: "ทั่วไปและรูปลักษณ์",
            navPanels: "แผงและเมนู",
            navAi: "จัดระเบียบด้วย AI",
            navShortcuts: "ปุ่มลัด",
            sideSorting: "ประวัติและการเรียงลำดับ",
            sideNavigator: "แผงนำทาง",
            sideAiService: "ผู้ให้บริการและโมเดล",
            sideAiPrompt: "พรอมต์ในตัว",
            sideTreeKeys: "การทำงานของต้นไม้",
            sideHistoryKeys: "ประวัติการเข้าชม",
            selectAll: "เลือกทั้งหมด",
            clearAll: "ยกเลิกทั้งหมด",
            resetSection: "คืนค่าเริ่มต้น",
            resetAllShortcuts: "รีเซ็ตทั้งหมด",
            restoredToast: "คืนค่าเริ่มต้นเรียบร้อยแล้ว",
            aiReady: "พร้อมใช้งาน",
            aiLocalKeyless: "โลคัล / ไม่ใช้คีย์",
            aiMissingKey: "ไม่มีคีย์ API",
            aiPromptCustom: "กำหนดเอง",
            aiPromptDefault: "ค่าเริ่มต้น",
            themeLight: "สว่าง",
            themeDark: "มืด",
            themeAuto: "ตามระบบ",
            themeCurrentFmt: "โหมดธีม: {theme}",
            themeSwitchToLight: "สลับเป็นโหมดสว่าง",
            themeSwitchToDark: "สลับเป็นโหมดมืด",
            themeSwitchToAuto: "สลับเป็นธีมตามระบบ",
            switchLanguage: "เปลี่ยนภาษาที่แสดง",
            switchLanguageSuccess: "เปลี่ยนภาษาที่แสดงแล้ว",
            langAutoLabel: "อัตโนมัติ (ตามเบราว์เซอร์)",
        }),
        nl: Object.freeze({
            pageTitleFmt: "{name} · Instellingen",
            navAriaLabel: "Instellingennavigatie tabbladboom",
            navGeneral: "Algemeen & Weergave",
            navPanels: "Panelen & Menu’s",
            navAi: "AI-ordening",
            navShortcuts: "Sneltoetsen",
            sideSorting: "Geschiedenis & Sorteren",
            sideNavigator: "Navigatiepaneel",
            sideAiService: "Provider & Model",
            sideAiPrompt: "Ingebouwde prompt",
            sideTreeKeys: "Boomacties",
            sideHistoryKeys: "Bezoekgeschiedenis",
            selectAll: "Alles selecteren",
            clearAll: "Niets selecteren",
            resetSection: "Standaard herstellen",
            resetAllShortcuts: "Alles herstellen",
            restoredToast: "Standaardinstellingen hersteld",
            aiReady: "Gereed",
            aiLocalKeyless: "Lokaal / Zonder sleutel",
            aiMissingKey: "Geen API-sleutel",
            aiPromptCustom: "Aangepast",
            aiPromptDefault: "Standaard",
            themeLight: "Licht",
            themeDark: "Donker",
            themeAuto: "Systeem",
            themeCurrentFmt: "Themamodus: {theme}",
            themeSwitchToLight: "Overschakelen naar lichte modus",
            themeSwitchToDark: "Overschakelen naar donkere modus",
            themeSwitchToAuto: "Overschakelen naar systeemthema",
            switchLanguage: "Weergavetaal wijzigen",
            switchLanguageSuccess: "Weergavetaal gewijzigd",
            langAutoLabel: "Automatisch (Browser volgen)",
        }),
        pl: Object.freeze({
            pageTitleFmt: "{name} · Ustawienia",
            navAriaLabel: "Nawigacja ustawień drzewa kart",
            navGeneral: "Ogólne i wygląd",
            navPanels: "Panele i menu",
            navAi: "Porządkowanie AI",
            navShortcuts: "Skróty",
            sideSorting: "Historia i sortowanie",
            sideNavigator: "Panel nawigacji",
            sideAiService: "Dostawca i model",
            sideAiPrompt: "Wbudowany prompt",
            sideTreeKeys: "Operacje na drzewie",
            sideHistoryKeys: "Historia odwiedzin",
            selectAll: "Zaznacz wszystko",
            clearAll: "Odznacz wszystko",
            resetSection: "Przywróć domyślne",
            resetAllShortcuts: "Resetuj wszystko",
            restoredToast: "Przywrócono ustawienia domyślne",
            aiReady: "Gotowe",
            aiLocalKeyless: "Lokalny / Bez klucza",
            aiMissingKey: "Brak klucza API",
            aiPromptCustom: "Własny",
            aiPromptDefault: "Domyślny",
            themeLight: "Jasny",
            themeDark: "Ciemny",
            themeAuto: "Systemowy",
            themeCurrentFmt: "Tryb motywu: {theme}",
            themeSwitchToLight: "Przełącz na tryb jasny",
            themeSwitchToDark: "Przełącz na tryb ciemny",
            themeSwitchToAuto: "Przełącz na motyw systemowy",
            switchLanguage: "Zmień język interfejsu",
            switchLanguageSuccess: "Zmieniono język interfejsu",
            langAutoLabel: "Automatycznie (według przeglądarki)",
        }),
        uk: Object.freeze({
            pageTitleFmt: "{name} · Налаштування",
            navAriaLabel: "Навігація налаштувань дерева вкладок",
            navGeneral: "Загальні та вигляд",
            navPanels: "Панелі та меню",
            navAi: "ШІ-впорядкування",
            navShortcuts: "Комбінації клавіш",
            sideSorting: "Історія та сортування",
            sideNavigator: "Панель навігації",
            sideAiService: "Провайдер і модель",
            sideAiPrompt: "Вбудований промпт",
            sideTreeKeys: "Дії з деревом",
            sideHistoryKeys: "Історія переходів",
            selectAll: "Вибрати все",
            clearAll: "Зняти вибір",
            resetSection: "За замовчуванням",
            resetAllShortcuts: "Скинути все",
            restoredToast: "Стандартні налаштування відновлено",
            aiReady: "Готово",
            aiLocalKeyless: "Локально / Без ключа",
            aiMissingKey: "Немає API-ключа",
            aiPromptCustom: "Власний",
            aiPromptDefault: "Стандартний",
            themeLight: "Світла",
            themeDark: "Темна",
            themeAuto: "Системна",
            themeCurrentFmt: "Тема: {theme}",
            themeSwitchToLight: "Увімкнути світлу тему",
            themeSwitchToDark: "Увімкнути темну тему",
            themeSwitchToAuto: "Увімкнути системну тему",
            switchLanguage: "Змінити мову інтерфейсу",
            switchLanguageSuccess: "Мову інтерфейсу змінено",
            langAutoLabel: "Авто (як у браузері)",
        }),
        tr: Object.freeze({
            pageTitleFmt: "{name} · Ayarlar",
            navAriaLabel: "Sekme Ağacı Ayarları Gezintisi",
            navGeneral: "Genel ve Görünüm",
            navPanels: "Paneller ve Menüler",
            navAi: "YZ Düzenleme",
            navShortcuts: "Kısayollar",
            sideSorting: "Geçmiş ve Sıralama",
            sideNavigator: "Gezinti Paneli",
            sideAiService: "Sağlayıcı ve Model",
            sideAiPrompt: "Yerleşik İstem",
            sideTreeKeys: "Ağaç İşlemleri",
            sideHistoryKeys: "Ziyaret Geçmişi",
            selectAll: "Tümünü seç",
            clearAll: "Seçimi kaldır",
            resetSection: "Varsayılanları geri yükle",
            resetAllShortcuts: "Tümünü sıfırla",
            restoredToast: "Varsayılan ayarlar geri yüklendi",
            aiReady: "Hazır",
            aiLocalKeyless: "Yerel / Anahtarsız",
            aiMissingKey: "API Anahtarı Yok",
            aiPromptCustom: "Özel",
            aiPromptDefault: "Varsayılan",
            themeLight: "Açık",
            themeDark: "Koyu",
            themeAuto: "Sistem",
            themeCurrentFmt: "Tema modu: {theme}",
            themeSwitchToLight: "Açık temaya geç",
            themeSwitchToDark: "Koyu temaya geç",
            themeSwitchToAuto: "Sistem temasına geç",
            switchLanguage: "Görüntüleme dilini değiştir",
            switchLanguageSuccess: "Görüntüleme dili değiştirildi",
            langAutoLabel: "Otomatik (Tarayıcıyı İzle)",
        }),
        cs: Object.freeze({
            pageTitleFmt: "{name} · Nastavení",
            navAriaLabel: "Navigace nastavení stromu panelů",
            navGeneral: "Obecné a vzhled",
            navPanels: "Panely a nabídky",
            navAi: "AI uspořádání",
            navShortcuts: "Zkratky",
            sideSorting: "Historie a řazení",
            sideNavigator: "Navigační panel",
            sideAiService: "Poskytovatel a model",
            sideAiPrompt: "Vestavěný prompt",
            sideTreeKeys: "Akce stromu",
            sideHistoryKeys: "Historie návštěv",
            selectAll: "Vybrat vše",
            clearAll: "Zrušit výběr",
            resetSection: "Obnovit výchozí",
            resetAllShortcuts: "Obnovit vše",
            restoredToast: "Výchozí nastavení obnoveno",
            aiReady: "Připraveno",
            aiLocalKeyless: "Lokální / Bez klíče",
            aiMissingKey: "Chybí klíč API",
            aiPromptCustom: "Vlastní",
            aiPromptDefault: "Výchozí",
            themeLight: "Světlý",
            themeDark: "Tmavý",
            themeAuto: "Systémový",
            themeCurrentFmt: "Režim motivu: {theme}",
            themeSwitchToLight: "Přepnout na světlý režim",
            themeSwitchToDark: "Přepnout na tmavý režim",
            themeSwitchToAuto: "Přepnout na systémový motiv",
            switchLanguage: "Změnit jazyk zobrazení",
            switchLanguageSuccess: "Jazyk zobrazení byl změněn",
            langAutoLabel: "Automaticky (podle prohlížeče)",
        }),
        sk: Object.freeze({
            pageTitleFmt: "{name} · Nastavenia",
            navAriaLabel: "Navigácia nastavení stromu kariet",
            navGeneral: "Všeobecné a vzhľad",
            navPanels: "Panely a ponuky",
            navAi: "AI usporiadanie",
            navShortcuts: "Skratky",
            sideSorting: "História a radenie",
            sideNavigator: "Navigačný panel",
            sideAiService: "Poskytovateľ a model",
            sideAiPrompt: "Vstavaný prompt",
            sideTreeKeys: "Akcie stromu",
            sideHistoryKeys: "História návštev",
            selectAll: "Vybrať všetko",
            clearAll: "Zrušiť výber",
            resetSection: "Obnoviť predvolené",
            resetAllShortcuts: "Obnoviť všetko",
            restoredToast: "Predvolené nastavenia obnovené",
            aiReady: "Pripravené",
            aiLocalKeyless: "Lokálne / Bez kľúča",
            aiMissingKey: "Chýba kľúč API",
            aiPromptCustom: "Vlastný",
            aiPromptDefault: "Predvolený",
            themeLight: "Svetlý",
            themeDark: "Tmavý",
            themeAuto: "Systémový",
            themeCurrentFmt: "Režim motívu: {theme}",
            themeSwitchToLight: "Prepnúť na svetlý režim",
            themeSwitchToDark: "Prepnúť na tmavý režim",
            themeSwitchToAuto: "Prepnúť na systémový motív",
            switchLanguage: "Zmeniť jazyk zobrazenia",
            switchLanguageSuccess: "Jazyk zobrazenia bol zmenený",
            langAutoLabel: "Automaticky (podľa prehliadača)",
        }),
        hu: Object.freeze({
            pageTitleFmt: "{name} · Beállítások",
            navAriaLabel: "Lapfa beállítások navigációja",
            navGeneral: "Általános és megjelenés",
            navPanels: "Panelek és menük",
            navAi: "MI-rendezés",
            navShortcuts: "Gyorsbillentyűk",
            sideSorting: "Előzmények és rendezés",
            sideNavigator: "Navigációs panel",
            sideAiService: "Szolgáltató és modell",
            sideAiPrompt: "Beépített prompt",
            sideTreeKeys: "Faműveletek",
            sideHistoryKeys: "Látogatási előzmények",
            selectAll: "Összes kijelölése",
            clearAll: "Kijelölés törlése",
            resetSection: "Alapértelmezés",
            resetAllShortcuts: "Összes visszaállítása",
            restoredToast: "Alapértelmezett beállítások visszaállítva",
            aiReady: "Kész",
            aiLocalKeyless: "Helyi / Kulcs nélkül",
            aiMissingKey: "Nincs API-kulcs",
            aiPromptCustom: "Egyéni",
            aiPromptDefault: "Alapértelmezett",
            themeLight: "Világos",
            themeDark: "Sötét",
            themeAuto: "Rendszer",
            themeCurrentFmt: "Témamód: {theme}",
            themeSwitchToLight: "Váltás világos módra",
            themeSwitchToDark: "Váltás sötét módra",
            themeSwitchToAuto: "Váltás rendszertémára",
            switchLanguage: "Megjelenítési nyelv váltása",
            switchLanguageSuccess: "Megjelenítési nyelv módosítva",
            langAutoLabel: "Automatikus (Böngésző szerint)",
        }),
        ro: Object.freeze({
            pageTitleFmt: "{name} · Setări",
            navAriaLabel: "Navigare setări arbore de file",
            navGeneral: "General și aspect",
            navPanels: "Panouri și meniuri",
            navAi: "Organizare IA",
            navShortcuts: "Scurtături",
            sideSorting: "Istoric și sortare",
            sideNavigator: "Panou de navigare",
            sideAiService: "Furnizor și model",
            sideAiPrompt: "Prompt integrat",
            sideTreeKeys: "Acțiuni arbore",
            sideHistoryKeys: "Istoric vizite",
            selectAll: "Selectează tot",
            clearAll: "Deselectează tot",
            resetSection: "Restabilește valorile implicite",
            resetAllShortcuts: "Resetează tot",
            restoredToast: "Setările implicite au fost restabilite",
            aiReady: "Pregătit",
            aiLocalKeyless: "Local / Fără cheie",
            aiMissingKey: "Lipsă cheie API",
            aiPromptCustom: "Personalizat",
            aiPromptDefault: "Implicit",
            themeLight: "Luminos",
            themeDark: "Întunecat",
            themeAuto: "Sistem",
            themeCurrentFmt: "Mod temă: {theme}",
            themeSwitchToLight: "Comută la modul luminos",
            themeSwitchToDark: "Comută la modul întunecat",
            themeSwitchToAuto: "Comută la tema sistemului",
            switchLanguage: "Schimbă limba de afișare",
            switchLanguageSuccess: "Limba de afișare a fost schimbată",
            langAutoLabel: "Automat (Urmează browserul)",
        }),
        bg: Object.freeze({
            pageTitleFmt: "{name} · Настройки",
            navAriaLabel: "Навигация в настройките на дървото на разделите",
            navGeneral: "Общи и облик",
            navPanels: "Панели и менюта",
            navAi: "ИИ подреждане",
            navShortcuts: "Клавишни комбинации",
            sideSorting: "История и подреждане",
            sideNavigator: "Навигационен панел",
            sideAiService: "Доставчик и модел",
            sideAiPrompt: "Вграден промпт",
            sideTreeKeys: "Действия с дървото",
            sideHistoryKeys: "История на посещенията",
            selectAll: "Избери всички",
            clearAll: "Изчисти избора",
            resetSection: "Възстанови стандартните",
            resetAllShortcuts: "Нулирай всички",
            restoredToast: "Стандартните настройки са възстановени",
            aiReady: "Готово",
            aiLocalKeyless: "Локално / Без ключ",
            aiMissingKey: "Липсва API ключ",
            aiPromptCustom: "Персонализиран",
            aiPromptDefault: "Стандартен",
            themeLight: "Светла",
            themeDark: "Тъмна",
            themeAuto: "Системна",
            themeCurrentFmt: "Режим на темата: {theme}",
            themeSwitchToLight: "Превключи към светла тема",
            themeSwitchToDark: "Превключи към тъмна тема",
            themeSwitchToAuto: "Превключи към системна тема",
            switchLanguage: "Смяна на езика на интерфейса",
            switchLanguageSuccess: "Езикът на интерфейса е сменен",
            langAutoLabel: "Автоматично (според браузъра)",
        }),
        bs: Object.freeze({
            pageTitleFmt: "{name} · Postavke",
            navAriaLabel: "Navigacija postavki stabla kartica",
            navGeneral: "Opće i izgled",
            navPanels: "Paneli i meniji",
            navAi: "AI organizacija",
            navShortcuts: "Prečice",
            sideSorting: "Historija i sortiranje",
            sideNavigator: "Navigacijski panel",
            sideAiService: "Pružalac i model",
            sideAiPrompt: "Ugrađeni upit",
            sideTreeKeys: "Radnje stabla",
            sideHistoryKeys: "Historija posjeta",
            selectAll: "Odaberi sve",
            clearAll: "Poništi odabir",
            resetSection: "Vrati zadano",
            resetAllShortcuts: "Resetuj sve",
            restoredToast: "Zadane postavke su vraćene",
            aiReady: "Spremno",
            aiLocalKeyless: "Lokalno / Bez ključa",
            aiMissingKey: "Nema API ključa",
            aiPromptCustom: "Prilagođeno",
            aiPromptDefault: "Zadano",
            themeLight: "Svijetla",
            themeDark: "Tamna",
            themeAuto: "Sistemska",
            themeCurrentFmt: "Režim teme: {theme}",
            themeSwitchToLight: "Prebaci na svijetlu temu",
            themeSwitchToDark: "Prebaci na tamnu temu",
            themeSwitchToAuto: "Prebaci na sistemsku temu",
            switchLanguage: "Promijeni jezik prikaza",
            switchLanguageSuccess: "Jezik prikaza je promijenjen",
            langAutoLabel: "Automatski (Prati preglednik)",
        }),
        el: Object.freeze({
            pageTitleFmt: "{name} · Ρυθμίσεις",
            navAriaLabel: "Πλοήγηση ρυθμίσεων δέντρου καρτελών",
            navGeneral: "Γενικά & Εμφάνιση",
            navPanels: "Πίνακες & Μενού",
            navAi: "Οργάνωση AI",
            navShortcuts: "Συντομεύσεις",
            sideSorting: "Ιστορικό & Ταξινόμηση",
            sideNavigator: "Πίνακας πλοήγησης",
            sideAiService: "Πάροχος & Μοντέλο",
            sideAiPrompt: "Ενσωματωμένη προτροπή",
            sideTreeKeys: "Ενέργειες δέντρου",
            sideHistoryKeys: "Ιστορικό επισκέψεων",
            selectAll: "Επιλογή όλων",
            clearAll: "Αποεπιλογή όλων",
            resetSection: "Επαναφορά προεπιλογών",
            resetAllShortcuts: "Επαναφορά όλων",
            restoredToast: "Οι προεπιλεγμένες ρυθμίσεις επαναφέρθηκαν",
            aiReady: "Έτοιμο",
            aiLocalKeyless: "Τοπικό / Χωρίς κλειδί",
            aiMissingKey: "Χωρίς κλειδί API",
            aiPromptCustom: "Προσαρμοσμένο",
            aiPromptDefault: "Προεπιλογή",
            themeLight: "Φωτεινό",
            themeDark: "Σκούρο",
            themeAuto: "Σύστημα",
            themeCurrentFmt: "Λειτουργία θέματος: {theme}",
            themeSwitchToLight: "Μετάβαση σε φωτεινή λειτουργία",
            themeSwitchToDark: "Μετάβαση σε σκούρα λειτουργία",
            themeSwitchToAuto: "Μετάβαση σε θέμα συστήματος",
            switchLanguage: "Αλλαγή γλώσσας εμφάνισης",
            switchLanguageSuccess: "Η γλώσσα εμφάνισης άλλαξε",
            langAutoLabel: "Αυτόματα (Κατά το πρόγραμμα περιήγησης)",
        }),
        ca: Object.freeze({
            pageTitleFmt: "{name} · Paràmetres",
            navAriaLabel: "Navegació dels paràmetres de l’arbre de pestanyes",
            navGeneral: "General i aparença",
            navPanels: "Panells i menús",
            navAi: "Organització IA",
            navShortcuts: "Dreceres",
            sideSorting: "Historial i ordenació",
            sideNavigator: "Panell de navegació",
            sideAiService: "Proveïdor i model",
            sideAiPrompt: "Indicació integrada",
            sideTreeKeys: "Accions de l’arbre",
            sideHistoryKeys: "Historial de visites",
            selectAll: "Selecciona-ho tot",
            clearAll: "Desselecciona-ho tot",
            resetSection: "Restaura els valors per defecte",
            resetAllShortcuts: "Reinicia-ho tot",
            restoredToast: "S’han restaurat els paràmetres per defecte",
            aiReady: "A punt",
            aiLocalKeyless: "Local / Sense clau",
            aiMissingKey: "Sense clau API",
            aiPromptCustom: "Personalitzat",
            aiPromptDefault: "Per defecte",
            themeLight: "Clar",
            themeDark: "Fosc",
            themeAuto: "Sistema",
            themeCurrentFmt: "Mode de tema: {theme}",
            themeSwitchToLight: "Canvia al mode clar",
            themeSwitchToDark: "Canvia al mode fosc",
            themeSwitchToAuto: "Canvia al tema del sistema",
            switchLanguage: "Canvia la llengua de visualització",
            switchLanguageSuccess: "S’ha canviat la llengua de visualització",
            langAutoLabel: "Automàtic (Segueix el navegador)",
        }),
        eu: Object.freeze({
            pageTitleFmt: "{name} · Ezarpenak",
            navAriaLabel: "Fitxen zuhaitzaren ezarpenen nabigazioa",
            navGeneral: "Orokorra eta itxura",
            navPanels: "Panelak eta menuak",
            navAi: "AA antolaketa",
            navShortcuts: "Lasterbideak",
            sideSorting: "Historia eta ordena",
            sideNavigator: "Nabigazio-panela",
            sideAiService: "Hornitzailea eta eredua",
            sideAiPrompt: "Integratutako gonbita",
            sideTreeKeys: "Zuhaitz-ekintzak",
            sideHistoryKeys: "Bisita-historia",
            selectAll: "Hautatu dena",
            clearAll: "Desautatu dena",
            resetSection: "Leheneratu lehenetsiak",
            resetAllShortcuts: "Berrezarri dena",
            restoredToast: "Ezarpen lehenetsiak leheneratu dira",
            aiReady: "Prest",
            aiLocalKeyless: "Lokala / Gakorik gabe",
            aiMissingKey: "API gakorik ez",
            aiPromptCustom: "Pertsonalizatua",
            aiPromptDefault: "Lehenetsia",
            themeLight: "Argia",
            themeDark: "Iluna",
            themeAuto: "Sistema",
            themeCurrentFmt: "Gai modua: {theme}",
            themeSwitchToLight: "Aldatu modu argira",
            themeSwitchToDark: "Aldatu modu ilunera",
            themeSwitchToAuto: "Aldatu sistemaren gaira",
            switchLanguage: "Aldatu bistaratze-hizkuntza",
            switchLanguageSuccess: "Bistaratze-hizkuntza aldatu da",
            langAutoLabel: "Automatikoa (Nabigatzaileari jarraitu)",
        }),
        da: Object.freeze({
            pageTitleFmt: "{name} · Indstillinger",
            navAriaLabel: "Indstillingsnavigation for fanetræ",
            navGeneral: "Generelt & Udseende",
            navPanels: "Paneler & Menuer",
            navAi: "AI-organisering",
            navShortcuts: "Genveje",
            sideSorting: "Historik & Sortering",
            sideNavigator: "Navigationspanel",
            sideAiService: "Udbyder & Model",
            sideAiPrompt: "Indbygget prompt",
            sideTreeKeys: "Træhandlinger",
            sideHistoryKeys: "Besøgshistorik",
            selectAll: "Vælg alle",
            clearAll: "Fravælg alle",
            resetSection: "Gendan standarder",
            resetAllShortcuts: "Nulstil alle",
            restoredToast: "Standardindstillinger gendannet",
            aiReady: "Klar",
            aiLocalKeyless: "Lokal / Uden nøgle",
            aiMissingKey: "Ingen API-nøgle",
            aiPromptCustom: "Tilpasset",
            aiPromptDefault: "Standard",
            themeLight: "Lys",
            themeDark: "Mørk",
            themeAuto: "System",
            themeCurrentFmt: "Tematilstand: {theme}",
            themeSwitchToLight: "Skift til lys tilstand",
            themeSwitchToDark: "Skift til mørk tilstand",
            themeSwitchToAuto: "Skift til systemtema",
            switchLanguage: "Skift visningssprog",
            switchLanguageSuccess: "Visningssprog ændret",
            langAutoLabel: "Automatisk (Følg browser)",
        }),
        "sv-SE": Object.freeze({
            pageTitleFmt: "{name} · Inställningar",
            navAriaLabel: "Inställningsnavigering för flikträd",
            navGeneral: "Allmänt & Utseende",
            navPanels: "Paneler & Menyer",
            navAi: "AI-sortering",
            navShortcuts: "Genvägar",
            sideSorting: "Historik & Sortering",
            sideNavigator: "Navigeringspanel",
            sideAiService: "Leverantör & Modell",
            sideAiPrompt: "Inbyggd prompt",
            sideTreeKeys: "Trädåtgärder",
            sideHistoryKeys: "Besökshistorik",
            selectAll: "Markera alla",
            clearAll: "Avmarkera alla",
            resetSection: "Återställ standard",
            resetAllShortcuts: "Återställ alla",
            restoredToast: "Standardinställningar återställda",
            aiReady: "Redo",
            aiLocalKeyless: "Lokal / Utan nyckel",
            aiMissingKey: "Ingen API-nyckel",
            aiPromptCustom: "Anpassad",
            aiPromptDefault: "Standard",
            themeLight: "Ljust",
            themeDark: "Mörkt",
            themeAuto: "System",
            themeCurrentFmt: "Temaläge: {theme}",
            themeSwitchToLight: "Växla till ljust läge",
            themeSwitchToDark: "Växla till mörkt läge",
            themeSwitchToAuto: "Växla till systemtema",
            switchLanguage: "Byt visningsspråk",
            switchLanguageSuccess: "Visningsspråk ändrat",
            langAutoLabel: "Automatiskt (Följ webbläsaren)",
        }),
        nb: Object.freeze({
            pageTitleFmt: "{name} · Innstillinger",
            navAriaLabel: "Innstillingsnavigasjon for fanetre",
            navGeneral: "Generelt og utseende",
            navPanels: "Paneler og menyer",
            navAi: "KI-organisering",
            navShortcuts: "Snarveier",
            sideSorting: "Historikk og sortering",
            sideNavigator: "Navigasjonspanel",
            sideAiService: "Leverandør og modell",
            sideAiPrompt: "Innebygd instruks",
            sideTreeKeys: "Trehandlinger",
            sideHistoryKeys: "Besøkshistorikk",
            selectAll: "Velg alle",
            clearAll: "Fjern valg",
            resetSection: "Gjenopprett standard",
            resetAllShortcuts: "Tilbakestill alle",
            restoredToast: "Standardinnstillinger gjenopprettet",
            aiReady: "Klar",
            aiLocalKeyless: "Lokal / Uten nøkkel",
            aiMissingKey: "Mangler API-nøkkel",
            aiPromptCustom: "Tilpasset",
            aiPromptDefault: "Standard",
            themeLight: "Lyst",
            themeDark: "Mørkt",
            themeAuto: "System",
            themeCurrentFmt: "Temamodus: {theme}",
            themeSwitchToLight: "Bytt til lys modus",
            themeSwitchToDark: "Bytt til mørk modus",
            themeSwitchToAuto: "Bytt til systemtema",
            switchLanguage: "Bytt visningsspråk",
            switchLanguageSuccess: "Visningsspråk endret",
            langAutoLabel: "Automatisk (Følg nettleser)",
        }),
        "nn-NO": Object.freeze({
            pageTitleFmt: "{name} · Innstillingar",
            navAriaLabel: "Innstillingsnavigasjon for fanetre",
            navGeneral: "Generelt og utsjånad",
            navPanels: "Panel og menyar",
            navAi: "KI-organisering",
            navShortcuts: "Snøggtastar",
            sideSorting: "Historikk og sortering",
            sideNavigator: "Navigasjonspanel",
            sideAiService: "Leverandør og modell",
            sideAiPrompt: "Innebygd instruks",
            sideTreeKeys: "Trehandlingar",
            sideHistoryKeys: "Vitjingshistorikk",
            selectAll: "Vel alle",
            clearAll: "Fjern val",
            resetSection: "Tilbakestill standard",
            resetAllShortcuts: "Nullstill alle",
            restoredToast: "Standardinnstillingar gjenoppretta",
            aiReady: "Klar",
            aiLocalKeyless: "Lokal / Utan nøkkel",
            aiMissingKey: "Manglar API-nøkkel",
            aiPromptCustom: "Tilpassa",
            aiPromptDefault: "Standard",
            themeLight: "Lyst",
            themeDark: "Mørkt",
            themeAuto: "System",
            themeCurrentFmt: "Temamodus: {theme}",
            themeSwitchToLight: "Byt til lys modus",
            themeSwitchToDark: "Byt til mørk modus",
            themeSwitchToAuto: "Byt til systemtema",
            switchLanguage: "Byt visingsspråk",
            switchLanguageSuccess: "Visingsspråk endra",
            langAutoLabel: "Automatisk (Følg nettlesaren)",
        }),
        fi: Object.freeze({
            pageTitleFmt: "{name} · Asetukset",
            navAriaLabel: "Välilehtipuun asetusten navigointi",
            navGeneral: "Yleiset ja ulkoasu",
            navPanels: "Paneelit ja valikot",
            navAi: "Tekoälyjärjestely",
            navShortcuts: "Pikanäppäimet",
            sideSorting: "Historia ja lajittelu",
            sideNavigator: "Navigointipaneeli",
            sideAiService: "Palvelu ja malli",
            sideAiPrompt: "Sisäänrakennettu kehote",
            sideTreeKeys: "Puutoiminnot",
            sideHistoryKeys: "Vierailuhistoria",
            selectAll: "Valitse kaikki",
            clearAll: "Poista valinnat",
            resetSection: "Palauta oletukset",
            resetAllShortcuts: "Nollaa kaikki",
            restoredToast: "Oletusasetukset palautettu",
            aiReady: "Valmis",
            aiLocalKeyless: "Paikallinen / Avaimeton",
            aiMissingKey: "Ei API-avainta",
            aiPromptCustom: "Mukautettu",
            aiPromptDefault: "Oletus",
            themeLight: "Vaalea",
            themeDark: "Tumma",
            themeAuto: "Järjestelmä",
            themeCurrentFmt: "Teematila: {theme}",
            themeSwitchToLight: "Vaihda vaaleaan tilaan",
            themeSwitchToDark: "Vaihda tummaan tilaan",
            themeSwitchToAuto: "Vaihda järjestelmän teemaan",
            switchLanguage: "Vaihda näyttökieli",
            switchLanguageSuccess: "Näyttökieli vaihdettu",
            langAutoLabel: "Automaattinen (Seuraa selainta)",
        }),
        et: Object.freeze({
            pageTitleFmt: "{name} · Sätted",
            navAriaLabel: "Kaardipuu sätete navigeerimine",
            navGeneral: "Üldine ja välimus",
            navPanels: "Paneelid ja menüüd",
            navAi: "AI korrastamine",
            navShortcuts: "Kiirklahvid",
            sideSorting: "Ajalugu ja sortimine",
            sideNavigator: "Navigeerimispaneel",
            sideAiService: "Pakkuja ja mudel",
            sideAiPrompt: "Sisseehitatud viip",
            sideTreeKeys: "Puutoimingud",
            sideHistoryKeys: "Külastusajalugu",
            selectAll: "Vali kõik",
            clearAll: "Tühista valik",
            resetSection: "Taasta vaikesätted",
            resetAllShortcuts: "Lähtesta kõik",
            restoredToast: "Vaikesätted on taastatud",
            aiReady: "Valmis",
            aiLocalKeyless: "Kohalik / Võtmeta",
            aiMissingKey: "API võti puudub",
            aiPromptCustom: "Kohandatud",
            aiPromptDefault: "Vaikimisi",
            themeLight: "Hele",
            themeDark: "Tume",
            themeAuto: "Süsteemne",
            themeCurrentFmt: "Teemarežiim: {theme}",
            themeSwitchToLight: "Lülitu heledale režiimile",
            themeSwitchToDark: "Lülitu tumedale režiimile",
            themeSwitchToAuto: "Lülitu süsteemi teemale",
            switchLanguage: "Vaheta kuvamiskeelt",
            switchLanguageSuccess: "Kuvamiskeel on vahetatud",
            langAutoLabel: "Automaatne (Järgi brauserit)",
        }),
        lt: Object.freeze({
            pageTitleFmt: "{name} · Nuostatos",
            navAriaLabel: "Kortelių medžio nuostatų naršymas",
            navGeneral: "Bendra ir išvaizda",
            navPanels: "Skydeliai ir meniu",
            navAi: "DI tvarkymas",
            navShortcuts: "Spartieji klavišai",
            sideSorting: "Istorija ir rikiavimas",
            sideNavigator: "Naršymo skydelis",
            sideAiService: "Teikėjas ir modelis",
            sideAiPrompt: "Integruotas raginimas",
            sideTreeKeys: "Medžio veiksmai",
            sideHistoryKeys: "Apsilankymų istorija",
            selectAll: "Pažymėti viską",
            clearAll: "Atžymėti viską",
            resetSection: "Atkurti numatytuosius",
            resetAllShortcuts: "Atstatyti viską",
            restoredToast: "Numatytosios nuostatos atkurtos",
            aiReady: "Paruošta",
            aiLocalKeyless: "Vietinis / Be rakto",
            aiMissingKey: "Nėra API rakto",
            aiPromptCustom: "Tinkintas",
            aiPromptDefault: "Numatytasis",
            themeLight: "Šviesi",
            themeDark: "Tamsi",
            themeAuto: "Sistemos",
            themeCurrentFmt: "Temos režimas: {theme}",
            themeSwitchToLight: "Perjungti į šviesią temą",
            themeSwitchToDark: "Perjungti į tamsią temą",
            themeSwitchToAuto: "Perjungti į sistemos temą",
            switchLanguage: "Keisti rodymo kalbą",
            switchLanguageSuccess: "Rodymo kalba pakeista",
            langAutoLabel: "Automatinė (Pagal naršyklę)",
        }),
        is: Object.freeze({
            pageTitleFmt: "{name} · Stillingar",
            navAriaLabel: "Leiðsögn stillinga flipatrés",
            navGeneral: "Almennt og útlit",
            navPanels: "Spjöld og valmyndir",
            navAi: "AI-röðun",
            navShortcuts: "Flýtilyklar",
            sideSorting: "Ferill og röðun",
            sideNavigator: "Yfirlitsgluggi",
            sideAiService: "Þjónusta og líkan",
            sideAiPrompt: "Innbyggð fyrirmæli",
            sideTreeKeys: "Tréaðgerðir",
            sideHistoryKeys: "Heimsóknaferill",
            selectAll: "Velja allt",
            clearAll: "Afvelja allt",
            resetSection: "Endurheimta sjálfgefið",
            resetAllShortcuts: "Endurstilla allt",
            restoredToast: "Sjálfgefnar stillingar endurheimtar",
            aiReady: "Tilbúið",
            aiLocalKeyless: "Staðbundið / Lykillaust",
            aiMissingKey: "Enginn API-lykill",
            aiPromptCustom: "Sérsniðið",
            aiPromptDefault: "Sjálfgefið",
            themeLight: "Ljóst",
            themeDark: "Dökkt",
            themeAuto: "Kerfi",
            themeCurrentFmt: "Þemahamur: {theme}",
            themeSwitchToLight: "Skipta í ljósan ham",
            themeSwitchToDark: "Skipta í dökkan ham",
            themeSwitchToAuto: "Skipta í kerfisþema",
            switchLanguage: "Skipta um viðmótstungumál",
            switchLanguageSuccess: "Viðmótstungumáli breytt",
            langAutoLabel: "Sjálfvirkt (Fylgja vafra)",
        }),
        cy: Object.freeze({
            pageTitleFmt: "{name} · Gosodiadau",
            navAriaLabel: "Llywio gosodiadau coeden tabiau",
            navGeneral: "Cyffredinol a Gwedd",
            navPanels: "Paneli a Dewislenni",
            navAi: "Trefnu AI",
            navShortcuts: "Llwybrau Byr",
            sideSorting: "Hanes a Didoli",
            sideNavigator: "Panel Llywio",
            sideAiService: "Darparwr a Model",
            sideAiPrompt: "Anogwr Mewnol",
            sideTreeKeys: "Gweithredoedd Coeden",
            sideHistoryKeys: "Hanes Ymweliadau",
            selectAll: "Dewis popeth",
            clearAll: "Dad-ddewis popeth",
            resetSection: "Adfer rhagosodiadau",
            resetAllShortcuts: "Ailosod popeth",
            restoredToast: "Adferwyd y gosodiadau rhagosodedig",
            aiReady: "Parod",
            aiLocalKeyless: "Lleol / Heb Allwedd",
            aiMissingKey: "Dim Allwedd API",
            aiPromptCustom: "Addaswyd",
            aiPromptDefault: "Rhagosodedig",
            themeLight: "Golau",
            themeDark: "Tywyll",
            themeAuto: "System",
            themeCurrentFmt: "Modd thema: {theme}",
            themeSwitchToLight: "Newid i’r modd golau",
            themeSwitchToDark: "Newid i’r modd tywyll",
            themeSwitchToAuto: "Newid i thema’r system",
            switchLanguage: "Newid iaith arddangos",
            switchLanguageSuccess: "Newidiwyd yr iaith arddangos",
            langAutoLabel: "Awto (Dilyn y Porwr)",
        }),
        "ga-IE": Object.freeze({
            pageTitleFmt: "{name} · Socruithe",
            navAriaLabel: "Nascleanúint socruithe chrann na gcluaisíní",
            navGeneral: "Ginearálta & Cuma",
            navPanels: "Painéil & Roghchláir",
            navAi: "Eagrú AI",
            navShortcuts: "Aicearraí",
            sideSorting: "Stair & Sórtáil",
            sideNavigator: "Painéal Nascleanúna",
            sideAiService: "Soláthraí & Samhail",
            sideAiPrompt: "Leid Ionsuite",
            sideTreeKeys: "Gníomhartha Crainn",
            sideHistoryKeys: "Stair Cuairteanna",
            selectAll: "Roghnaigh uile",
            clearAll: "Díroghnaigh uile",
            resetSection: "Athchóirigh réamhshocruithe",
            resetAllShortcuts: "Athshocraigh uile",
            restoredToast: "Athchóiríodh na socruithe réamhshocraithe",
            aiReady: "Réidh",
            aiLocalKeyless: "Áitiúil / Gan Eochair",
            aiMissingKey: "Gan Eochair API",
            aiPromptCustom: "Saincheaptha",
            aiPromptDefault: "Réamhshocraithe",
            themeLight: "Geal",
            themeDark: "Dorcha",
            themeAuto: "Córas",
            themeCurrentFmt: "Mód téama: {theme}",
            themeSwitchToLight: "Athraigh go mód geal",
            themeSwitchToDark: "Athraigh go mód dorcha",
            themeSwitchToAuto: "Athraigh go téama an chórais",
            switchLanguage: "Athraigh teanga taispeána",
            switchLanguageSuccess: "Athraíodh an teanga taispeána",
            langAutoLabel: "Uathoibríoch (Lean an Brabhsálaí)",
        }),
        ar: Object.freeze({
            pageTitleFmt: "{name} · الإعدادات",
            navAriaLabel: "تنقل إعدادات شجرة التبويبات",
            navGeneral: "عام والمظهر",
            navPanels: "اللوحات والقوائم",
            navAi: "تنظيم بالذكاء الاصطناعي",
            navShortcuts: "الاختصارات",
            sideSorting: "السجل والفرز",
            sideNavigator: "لوحة التنقل",
            sideAiService: "المزوّد والنموذج",
            sideAiPrompt: "الموجّه المدمج",
            sideTreeKeys: "إجراءات الشجرة",
            sideHistoryKeys: "سجل الزيارات",
            selectAll: "تحديد الكل",
            clearAll: "إلغاء تحديد الكل",
            resetSection: "استعادة الافتراضي",
            resetAllShortcuts: "إعادة ضبط الكل",
            restoredToast: "تمت استعادة الإعدادات الافتراضية",
            aiReady: "جاهز",
            aiLocalKeyless: "محلي / بلا مفتاح",
            aiMissingKey: "بلا مفتاح API",
            aiPromptCustom: "مخصّص",
            aiPromptDefault: "افتراضي",
            themeLight: "فاتح",
            themeDark: "داكن",
            themeAuto: "النظام",
            themeCurrentFmt: "وضع المظهر: {theme}",
            themeSwitchToLight: "التبديل إلى الوضع الفاتح",
            themeSwitchToDark: "التبديل إلى الوضع الداكن",
            themeSwitchToAuto: "التبديل إلى مظهر النظام",
            switchLanguage: "تغيير لغة العرض",
            switchLanguageSuccess: "تم تغيير لغة العرض",
            langAutoLabel: "تلقائي (اتّباع المتصفح)",
        }),
        fa: Object.freeze({
            pageTitleFmt: "{name} · تنظیمات",
            navAriaLabel: "ناوبری تنظیمات درخت برگه‌ها",
            navGeneral: "عمومی و ظاهر",
            navPanels: "پنل‌ها و منوها",
            navAi: "مرتب‌سازی هوشمند",
            navShortcuts: "میانبرها",
            sideSorting: "تاریخچه و مرتب‌سازی",
            sideNavigator: "پنل ناوبری",
            sideAiService: "ارائه‌دهنده و مدل",
            sideAiPrompt: "پرامپت توکار",
            sideTreeKeys: "عملیات درخت",
            sideHistoryKeys: "تاریخچهٔ بازدید",
            selectAll: "انتخاب همه",
            clearAll: "لغو انتخاب همه",
            resetSection: "بازگردانی پیش‌فرض",
            resetAllShortcuts: "بازنشانی همه",
            restoredToast: "تنظیمات پیش‌فرض بازگردانده شد",
            aiReady: "آماده",
            aiLocalKeyless: "محلی / بدون کلید",
            aiMissingKey: "فاقد کلید API",
            aiPromptCustom: "سفارشی",
            aiPromptDefault: "پیش‌فرض",
            themeLight: "روشن",
            themeDark: "تیره",
            themeAuto: "سیستم",
            themeCurrentFmt: "حالت پوسته: {theme}",
            themeSwitchToLight: "تغییر به حالت روشن",
            themeSwitchToDark: "تغییر به حالت تیره",
            themeSwitchToAuto: "تغییر به پوستهٔ سیستم",
            switchLanguage: "تغییر زبان نمایش",
            switchLanguageSuccess: "زبان نمایش تغییر کرد",
            langAutoLabel: "خودکار (پیروی از مرورگر)",
        }),
        he: Object.freeze({
            pageTitleFmt: "{name} · הגדרות",
            navAriaLabel: "ניווט הגדרות עץ לשוניות",
            navGeneral: "כללי ומראה",
            navPanels: "חלוניות ותפריטים",
            navAi: "ארגון AI",
            navShortcuts: "קיצורי מקשים",
            sideSorting: "היסטוריה ומיון",
            sideNavigator: "חלונית ניווט",
            sideAiService: "ספק ומודל",
            sideAiPrompt: "הנחיה מובנית",
            sideTreeKeys: "פעולות עץ",
            sideHistoryKeys: "היסטוריית ביקורים",
            selectAll: "בחר הכול",
            clearAll: "נקה בחירה",
            resetSection: "שחזר ברירת מחדל",
            resetAllShortcuts: "אפס הכול",
            restoredToast: "הגדרות ברירת המחדל שוחזרו",
            aiReady: "מוכן",
            aiLocalKeyless: "מקומי / ללא מפתח",
            aiMissingKey: "ללא מפתח API",
            aiPromptCustom: "מותאם אישית",
            aiPromptDefault: "ברירת מחדל",
            themeLight: "בהיר",
            themeDark: "כהה",
            themeAuto: "מערכת",
            themeCurrentFmt: "מצב ערכת נושא: {theme}",
            themeSwitchToLight: "עבור למצב בהיר",
            themeSwitchToDark: "עבור למצב כהה",
            themeSwitchToAuto: "עבור לערכת הנושא של המערכת",
            switchLanguage: "החלף שפת תצוגה",
            switchLanguageSuccess: "שפת התצוגה הוחלפה",
            langAutoLabel: "אוטומטי (לפי הדפדפן)",
        }),
    });

    const PAGE_UI_CACHE = new Map();

    function getPageUiStrings(localeTag) {
        const tag = String(localeTag || "zh-CN");
        if (PAGE_UI_CACHE.has(tag)) return PAGE_UI_CACHE.get(tag);
        const override =
            PAGE_UI_OVERRIDES[tag] ||
            (tag.startsWith("zh-") && tag !== "zh-CN" ? PAGE_UI_OVERRIDES["zh-TW"] : null) ||
            (tag.startsWith("es") ? PAGE_UI_OVERRIDES["es-ES"] : null) ||
            (tag.startsWith("pt") ? PAGE_UI_OVERRIDES["pt-BR"] : null) ||
            null;
        const merged = override ? Object.freeze({ ...PAGE_UI_BASE_EN, ...override }) : PAGE_UI_BASE_EN;
        PAGE_UI_CACHE.set(tag, merged);
        return merged;
    }

    function resolveChromeRuntime(win) {
        let topWin = null;
        try {
            topWin = win?.browsingContext?.topChromeWindow || win?.opener || null;
        } catch (_) {}

        let ServicesObj = null;
        try {
            if (typeof Services !== "undefined" && Services?.prefs) ServicesObj = Services;
        } catch (_) {}
        if (!ServicesObj && topWin?.Services?.prefs) ServicesObj = topWin.Services;
        if (!ServicesObj) {
            try {
                const mod = ChromeUtils?.importESModule?.("resource://gre/modules/Services.sys.mjs");
                ServicesObj = mod?.Services || (mod?.prefs ? mod : null);
            } catch (_) {}
        }

        return { topWin, Services: ServicesObj };
    }

    function resolveModRootUri(win) {
        try {
            const href = String(win?.location?.href || "").split(/[?#]/)[0];
            const m = href.match(/^(chrome:\/\/sine\/content\/[^/]+\/)/i);
            if (m) return m[1];
        } catch (_) {}
        return "chrome://sine/content/tabs-tree/";
    }

    const SETTINGS_FAVICON_DATA_URI =
        "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23faad14%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M21%2012h-8%22%2F%3E%3Cpath%20d%3D%22M21%206H8%22%2F%3E%3Cpath%20d%3D%22M21%2018h-8%22%2F%3E%3Cpath%20d%3D%22M3%206v4c0%201.1.9%202%202%202h3%22%2F%3E%3Cpath%20d%3D%22M3%2010v6c0%201.1.9%202%202%202h3%22%2F%3E%3C%2Fsvg%3E";

    function ensureHostTabFavicon(win, topWin) {
        try {
            const gb = topWin?.gBrowser;
            const browser = win?.browsingContext?.embedderElement;
            if (!gb || !browser) return;
            const tab = gb.getTabForBrowser?.(browser);
            if (!tab) return;
            const iconUri = SETTINGS_FAVICON_DATA_URI;
            tab.zenStaticIcon = iconUri;
            tab.setAttribute?.("zen-static-icon", iconUri);
            try {
                topWin?.SessionStore?.setCustomTabValue?.(tab, "zenStaticIcon", iconUri);
            } catch (_) {}
            gb.setIcon?.(tab, iconUri);
            tab.setAttribute("image", iconUri);
            if (tab.linkedBrowser) {
                tab.linkedBrowser.mIconURL = iconUri;
            }
            const iconImg = tab.iconImage || tab.querySelector?.(".tab-icon-image");
            if (iconImg && iconImg.getAttribute("src") !== iconUri) {
                iconImg.removeAttribute?.("src");
                iconImg.setAttribute("src", iconUri);
            }
            gb._tabAttrModified?.(tab, ["image", "zen-static-icon"]);
        } catch (_) {}
    }

    function loadSubmoduleFromChrome(ServicesObj, win, filename, deps) {
        const key = "__tabsTreeModFactory";
        const baseUri = `${resolveModRootUri(win)}JS/tabs_tree/`;
        delete globalThis[key];
        try {
            ServicesObj.scriptloader.loadSubScriptWithOptions(
                `${baseUri}${filename}?v=${Date.now()}`,
                { target: win, ignoreCache: true }
            );
            const factory = win[key] || globalThis[key];
            if (typeof factory !== "function") {
                throw new Error(`Missing __tabsTreeModFactory in ${filename}`);
            }
            return factory(deps);
        } finally {
            delete win[key];
            delete globalThis[key];
        }
    }

    function h(doc, tag, attrs = {}, children = []) {
        const node = doc.createElement(tag);
        const deferredProps = {};

        for (const [k, v] of Object.entries(attrs || {})) {
            if (v === undefined || v === null || v === false) continue;
            if (k === "className") {
                node.className = v;
            } else if (k === "textContent") {
                node.textContent = v;
            } else if (k === "value" || k === "selectedIndex") {
                deferredProps[k] = v;
            } else if (k === "selected" || k === "checked" || k === "disabled" || k === "readOnly" || k === "hidden") {
                node[k] = Boolean(v);
                if (v) node.setAttribute?.(k, "");
            } else if (k === "dataset" && typeof v === "object") {
                for (const [dk, dv] of Object.entries(v)) {
                    if (dv !== undefined && dv !== null) {
                        if (node.dataset) node.dataset[dk] = String(dv);
                        node.setAttribute?.(`data-${dk.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`, String(dv));
                    }
                }
            } else if (k.startsWith("on") && typeof v === "function") {
                node.addEventListener(k.slice(2).toLowerCase(), v);
            } else if (k in node && k !== "style" && k !== "role" && k !== "type" && !k.startsWith("aria-")) {
                node[k] = v;
            } else {
                node.setAttribute(k, v === true ? "" : String(v));
            }
        }

        const list = Array.isArray(children) ? children : [children];
        for (const child of list) {
            if (child === null || child === undefined || child === false) continue;
            if (typeof child === "string" || typeof child === "number") {
                node.appendChild(doc.createTextNode(String(child)));
            } else {
                node.appendChild(child);
            }
        }

        if (Object.hasOwn(deferredProps, "value")) {
            node.value = deferredProps.value;
        }
        if (Object.hasOwn(deferredProps, "selectedIndex")) {
            node.selectedIndex = deferredProps.selectedIndex;
        }
        return node;
    }

    function lucideIcon(doc, name, size = 16, extraClass = "") {
        const SVG_NS = "http://www.w3.org/2000/svg";
        const makeSvg = (tag) =>
            typeof doc.createElementNS === "function"
                ? doc.createElementNS(SVG_NS, tag)
                : doc.createElement(tag);
        const svg = makeSvg("svg");
        svg.setAttribute("class", extraClass ? `td-icon ${extraClass}` : "td-icon");
        svg.setAttribute("width", String(size));
        svg.setAttribute("height", String(size));
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");

        const shapes = LUCIDE_PATHS[name] || LUCIDE_PATHS.info;
        for (const shape of shapes) {
            const { tag, ...attrs } = shape;
            const elem = makeSvg(tag);
            for (const [k, v] of Object.entries(attrs)) {
                elem.setAttribute(k, String(v));
            }
            svg.appendChild(elem);
        }
        return svg;
    }

    function parseRouteSpec(rawInput) {
        const clean = String(rawInput || "").trim().replace(/^#\/?/, "");
        if (!clean) {
            return { route: "general", subSection: null };
        }
        const [part0, part1] = clean.split("/").filter(Boolean);
        const routeAliases = {
            tree: { route: "general", subSection: "tree" },
            appearance: { route: "general", subSection: "appearance" },
            sorting: { route: "general", subSection: "sorting" },
            navigator: { route: "panels", subSection: "navigator" },
            "context-menu": { route: "panels", subSection: "context-menu" },
            contextMenu: { route: "panels", subSection: "context-menu" },
        };
        if (Object.hasOwn(routeAliases, part0)) {
            return routeAliases[part0];
        }
        if (VALID_ROUTES.includes(part0)) {
            const validSubs = SUBSECTIONS_BY_ROUTE[part0] || [];
            const subSection = part1 && validSubs.includes(part1) ? part1 : null;
            return { route: part0, subSection };
        }
        return { route: "general", subSection: null };
    }

    function createSettingsApp(deps = {}) {
        const {
            Services: ServicesSvc,
            i18n,
            createAiClient,
            window,
            document,
        } = deps;

        const el = (tag, attrs, children) => h(document, tag, attrs, children);
        const icon = (name, size = 16, cls = "") => lucideIcon(document, name, size, cls);

        const initialSpec = parseRouteSpec(window?.location?.hash || "");
        let activeRoute = initialSpec.route;
        const activeSubByRoute = {
            general: initialSpec.route === "general" && initialSpec.subSection ? initialSpec.subSection : "tree",
            panels: initialSpec.route === "panels" && initialSpec.subSection ? initialSpec.subSection : "navigator",
            ai: initialSpec.route === "ai" && initialSpec.subSection ? initialSpec.subSection : "service",
            shortcuts: initialSpec.route === "shortcuts" && initialSpec.subSection ? initialSpec.subSection : "tree-keys",
        };

        let destroyed = false;
        let routeSlideCleanup = null;
        let activePaneMetaSync = null;
        let toastTimer = null;
        let toastFadeTimer = null;
        let prefSyncScheduled = false;
        let selfWritingDepth = 0;
        let aiTesting = false;
        let aiTestBannerState = null;
        let aiTestGeneration = 0;
        let hideActiveTooltip = () => {};
        const lifecycleCleanups = [];
        const pageAbortCtor = window?.AbortController || globalThis.AbortController;
        let aiTestAbortController = null;

        function fullPrefKey(prop) {
            return prop.startsWith(PREF_BRANCH) ? prop : `${PREF_BRANCH}${prop}`;
        }

        function readBoolPref(prop, fallback = BOOLEAN_DEFAULTS[prop] ?? true) {
            try {
                return Boolean(ServicesSvc?.prefs?.getBoolPref?.(fullPrefKey(prop), fallback) ?? fallback);
            } catch (_) {
                return Boolean(fallback);
            }
        }

        function writeBoolPref(prop, val) {
            selfWritingDepth++;
            try {
                ServicesSvc?.prefs?.setBoolPref?.(fullPrefKey(prop), Boolean(val));
            } catch (_) {} finally {
                selfWritingDepth--;
            }
        }

        function readStringPref(prop, fallback = STRING_DEFAULTS[prop] ?? "") {
            try {
                return String(ServicesSvc?.prefs?.getStringPref?.(fullPrefKey(prop), fallback) ?? fallback);
            } catch (_) {
                return String(fallback);
            }
        }

        function writeStringPref(prop, val) {
            selfWritingDepth++;
            try {
                ServicesSvc?.prefs?.setStringPref?.(fullPrefKey(prop), String(val ?? ""));
            } catch (_) {} finally {
                selfWritingDepth--;
            }
        }

        function normalizeThemeType(raw) {
            const v = String(raw || "").trim().toLowerCase();
            return v === "dark" || v === "light" ? v : "auto";
        }

        function readThemeType() {
            const fromPref = readStringPref("themeType", "");
            if (fromPref) return normalizeThemeType(fromPref);
            try {
                const fromLocal = window?.localStorage?.getItem?.(THEME_STORAGE_KEY);
                if (fromLocal) return normalizeThemeType(fromLocal);
            } catch (_) {}
            return "auto";
        }

        function readLanguagePref() {
            const raw = readStringPref("language", "auto").trim();
            if (!raw || raw.toLowerCase() === "auto") return "auto";
            if (LANGUAGE_OPTION_KEY_SET.has(raw)) return raw;
            if (typeof i18n?.resolveLocaleTag === "function") {
                const resolved = i18n.resolveLocaleTag([raw]);
                if (resolved && LANGUAGE_OPTION_KEY_SET.has(resolved)) return resolved;
            }
            return raw;
        }

        function readMaxDepthValue() {
            const raw = readStringPref("maxDepth", "4");
            const parsed = Number.parseInt(raw, 10);
            if (!Number.isFinite(parsed) || parsed < 0) return "4";
            const str = String(parsed);
            return ["0", "2", "4", "6", "8"].includes(str) ? str : "4";
        }

        function readTreeStandaloneOrderValue() {
            const raw = readStringPref("treeStandaloneOrder", "mixed").trim().toLowerCase();
            return raw === "trees-first" || raw === "standalone-first" ? raw : "mixed";
        }

        function resolvePromptLocaleTag() {
            const explicit = readLanguagePref();
            if (explicit && explicit.toLowerCase() !== "auto") {
                return explicit;
            }
            return i18n?.locale || "zh-CN";
        }

        function getDefaultAiPrompt() {
            try {
                if (typeof createAiClient === "function") {
                    return String(createAiClient()?.getDefaultPrompt?.(resolvePromptLocaleTag()) || "").replace(/\r\n?/g, "\n");
                }
            } catch (_) {}
            return "";
        }

        function isBrowserRightSideTabs() {
            try {
                const topChromeDoc =
                    window?.browsingContext?.topChromeWindow?.document ||
                    window?.opener?.document ||
                    null;
                const rootEl = topChromeDoc?.documentElement || document?.documentElement;
                const attr = rootEl?.getAttribute?.("zen-right-side");
                if (attr === "true") return true;
                if (attr === "false") return false;
                return Boolean(ServicesSvc?.prefs?.getBoolPref?.("zen.tabs.vertical.right-side", false));
            } catch (_) {
                return false;
            }
        }

        function isAiConfigured() {
            try {
                const client = typeof createAiClient === "function" ? createAiClient() : null;
                if (typeof client?.isEffectiveReady === "function") {
                    return Boolean(client.isEffectiveReady());
                }
            } catch (_) {}
            return false;
        }

        function isStoredAiPromptDefault(raw, defOverride = null) {
            const trimmed = String(raw || "").replace(/\r\n?/g, "\n").trim();
            if (!trimmed) return true;
            const def = (typeof defOverride === "string" ? defOverride : getDefaultAiPrompt()).trim();
            if (def && trimmed === def) return true;
            try {
                return Boolean(createAiClient?.()?.isBuiltInDefaultPrompt?.(trimmed));
            } catch (_) {
                return false;
            }
        }

        function isAiPromptCustomized() {
            return !isStoredAiPromptDefault(readStringPref("aiPrompt", ""));
        }

        function setBrowserShortcutsPaused(paused) {
            try {
                const winEnum = ServicesSvc?.wm?.getEnumerator?.("navigator:browser");
                while (winEnum?.hasMoreElements?.()) {
                    const w = winEnum.getNext();
                    if (w && !w.closed) {
                        w.gTabsTree?.setShortcutsPaused?.(paused);
                    }
                }
            } catch (_) {}
        }

        function getAllShortcutDefs() {
            const s = i18n?.strings || {};
            return (i18n?.shortcuts?.DEFS || []).map((def) => ({
                ...def,
                title: s.shortcuts?.[def.titleKey] || def.actionId,
                desc: s.settingDescriptions?.[def.prefProp] || "",
                group:
                    def.prefProp === "shortcutNavigator"
                        ? "navigator-keys"
                        : def.prefProp.startsWith("shortcutTab")
                          ? "history-keys"
                          : "tree-keys",
            }));
        }

        function readCanonicalShortcut(def) {
            if (!def?.prefProp || typeof i18n?.shortcuts?.readPref !== "function") return "";
            return i18n.shortcuts.readPref(ServicesSvc, def);
        }

        // ---- 主题模式、多语言下拉、提示与剪贴板（1:1 复刻 Tab Repository） ----

        function applyThemeMode(themeType = readThemeType()) {
            const normalized = normalizeThemeType(themeType);
            let isDark = false;
            if (normalized === "dark") {
                isDark = true;
            } else if (normalized === "light") {
                isDark = false;
            } else {
                try {
                    isDark = Boolean(window?.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
                } catch (_) {}
            }
            const bgHex = isDark ? "#2a2a2a" : "#f5f5f5";
            const root = document?.documentElement;
            if (root) {
                root.classList?.toggle?.("dark", isDark);
                root.classList?.toggle?.("light", !isDark);
                if (root.style) {
                    root.style.colorScheme = isDark ? "dark" : "light";
                    root.style.backgroundColor = bgHex;
                }
            }
            try {
                const embedder = window?.browsingContext?.embedderElement;
                if (embedder?.style) {
                    embedder.style.backgroundColor = bgHex;
                }
            } catch (_) {}
            try {
                window?.localStorage?.setItem?.(THEME_STORAGE_KEY, normalized);
            } catch (_) {}
        }

        function syncThemeToggleBtn() {
            const themeBtn = document?.getElementById?.("tt-header-theme-toggle-btn");
            if (!themeBtn) return;
            const ui = getPageUiStrings(i18n?.locale);
            const currentType = readThemeType();
            const iconName = currentType === "dark" ? "moon" : currentType === "light" ? "sun" : "sun-moon";
            const nextTheme = currentType === "dark" ? "light" : currentType === "light" ? "auto" : "dark";
            const tooltipText =
                nextTheme === "dark"
                    ? ui.themeSwitchToDark
                    : nextTheme === "light"
                      ? ui.themeSwitchToLight
                      : ui.themeSwitchToAuto;
            themeBtn.replaceChildren(icon(iconName, 15));
            themeBtn.setAttribute("data-tooltip", tooltipText);
            themeBtn.setAttribute("aria-label", tooltipText);
        }

        function resetPositionedMenu(menu) {
            if (!menu) return;
            if (menu._resetTimer) {
                clearTimeout(menu._resetTimer);
                menu._resetTimer = null;
            }
            for (const prop of ["position", "top", "left", "right", "bottom", "margin", "max-height", "overflow-y", "transform-origin"]) {
                menu.style?.removeProperty?.(prop);
            }
        }

        function closeLocaleMenu(immediate = false) {
            const menu = document?.getElementById?.("tt-header-locale-menu");
            const btn = document?.getElementById?.("tt-header-locale-btn");
            btn?.setAttribute?.("aria-expanded", "false");
            if (!menu || !menu.classList?.contains?.("show")) return;
            menu.classList.remove("show");
            if (immediate) {
                resetPositionedMenu(menu);
            } else {
                if (menu._resetTimer) clearTimeout(menu._resetTimer);
                menu._resetTimer = setTimeout(() => {
                    menu._resetTimer = null;
                    if (!menu.classList?.contains?.("show")) {
                        resetPositionedMenu(menu);
                    }
                }, 160);
            }
        }

        function positionDropdownToAnchor(menu, trigger) {
            if (!menu || !trigger || typeof trigger.getBoundingClientRect !== "function") {
                menu?.classList?.add?.("show");
                return;
            }
            const rect = trigger.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) {
                menu.classList?.add?.("show");
                return;
            }
            resetPositionedMenu(menu);
            const vw = window?.innerWidth || document?.documentElement?.clientWidth || 1280;
            const vh = window?.innerHeight || document?.documentElement?.clientHeight || 800;
            const margin = 8;

            menu.style.position = "fixed";
            const measuredW = Math.max(menu.offsetWidth || 0, menu.scrollWidth || 0, 148);
            const isRtl = Boolean(i18n?.isRtl);
            let left = isRtl ? Math.round(rect.left) : Math.round(rect.right - measuredW);
            left = Math.max(margin, Math.min(vw - measuredW - margin, left));
            const top = Math.round(rect.bottom + 4);
            const availBelow = Math.min(440, Math.max(160, vh - top - margin));

            menu.style.top = `${top}px`;
            menu.style.left = `${left}px`;
            menu.style.transformOrigin = isRtl ? "top left" : "top right";
            if ((menu.scrollHeight || 0) > availBelow) {
                menu.style.maxHeight = `${availBelow}px`;
                menu.style.overflowY = "auto";
            }
            menu.classList?.add?.("show");
            try {
                const activeEl = menu.querySelector?.(".header-dropdown-item.active");
                activeEl?.scrollIntoView?.({ block: "nearest" });
            } catch (_) {}
        }

        function syncLocaleDropdownUI() {
            const localeBtn = document?.getElementById?.("tt-header-locale-btn");
            const menu = document?.getElementById?.("tt-header-locale-menu");
            const ui = getPageUiStrings(i18n?.locale);
            if (localeBtn) {
                localeBtn.replaceChildren(icon("languages", 15));
                localeBtn.setAttribute("data-tooltip", ui.switchLanguage);
                localeBtn.setAttribute("aria-label", ui.switchLanguage);
            }
            if (!menu) return;

            const currentLang = readLanguagePref();
            const items = LANGUAGE_OPTIONS.map((opt) => {
                const isActive = currentLang === opt.key;
                const label = opt.autoLabel ? ui.langAutoLabel : opt.label;
                return el("div", {
                    className: `header-dropdown-item${isActive ? " active" : ""}`,
                    dataset: { key: opt.key },
                    role: "menuitemradio",
                    "aria-checked": isActive ? "true" : "false",
                    onClick: (e) => {
                        e?.stopPropagation?.();
                        if (opt.key === readLanguagePref()) {
                            closeLocaleMenu();
                            return;
                        }
                        writeStringPref("language", opt.key);
                        closeLocaleMenu();
                        i18n?.refresh?.();
                        renderActiveRoute();
                        const nextUi = getPageUiStrings(i18n?.locale);
                        showToast(nextUi.switchLanguageSuccess, "info", 2400, "languages");
                    },
                }, [
                    el("span", { className: "menu-item-icon" }, [
                        isActive
                            ? icon("check", 14)
                            : el("span", { style: "display:inline-block;width:14px;" }),
                    ]),
                    el("span", { className: "menu-item-label", textContent: label }),
                ]);
            });
            menu.replaceChildren(...items);
        }

        function syncDocumentLocaleMeta() {
            i18n?.refresh?.();
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const root = document?.documentElement;
            if (root) {
                root.setAttribute?.("lang", i18n?.locale || "zh-CN");
                if (i18n?.isRtl) {
                    root.setAttribute?.("dir", "rtl");
                } else {
                    root.removeAttribute?.("dir");
                }
            }
            const topNav = document?.getElementById?.("tt-top-nav");
            topNav?.setAttribute?.("aria-label", ui.navAriaLabel);

            const modName = s.modName || "标签树";
            const nextTitle = ui.pageTitleFmt.replace("{name}", modName);
            if (document && document.title !== nextTitle) {
                document.title = nextTitle;
            }
            const labelMap = {
                general: ui.navGeneral,
                panels: ui.navPanels,
                ai: ui.navAi,
                shortcuts: ui.navShortcuts,
            };
            for (const [routeId, text] of Object.entries(labelMap)) {
                const span = document?.querySelector?.(`[data-tt-nav-label="${routeId}"]`);
                if (span && span.textContent !== text) {
                    span.textContent = text;
                }
            }
            syncThemeToggleBtn();
            syncLocaleDropdownUI();
        }

        function showToast(message, tone = "success", duration = 3600, iconOverride = "") {
            if (destroyed) return;
            const container = document?.getElementById?.("tt-toast-container");
            if (!container) return;
            if (toastTimer) {
                clearTimeout(toastTimer);
                toastTimer = null;
            }
            if (toastFadeTimer) {
                clearTimeout(toastFadeTimer);
                toastFadeTimer = null;
            }
            container.textContent = "";

            const toneMap = {
                ok: { cls: "td-toast-success", icon: "check-circle" },
                success: { cls: "td-toast-success", icon: "check-circle" },
                warn: { cls: "td-toast-warning", icon: "alert-triangle" },
                warning: { cls: "td-toast-warning", icon: "alert-triangle" },
                err: { cls: "td-toast-error", icon: "x-circle" },
                error: { cls: "td-toast-error", icon: "x-circle" },
                info: { cls: "td-toast-info", icon: "info" },
            };
            const spec = toneMap[tone] || toneMap.success;

            const toastNode = el("div", { className: `td-toast ${spec.cls}` }, [
                el("span", { className: "td-toast-icon" }, [icon(iconOverride || spec.icon, 16)]),
                el("span", { className: "td-toast-text", textContent: message }),
            ]);
            container.appendChild(toastNode);

            toastTimer = setTimeout(() => {
                toastTimer = null;
                if (destroyed) return;
                toastNode.classList?.add?.("td-toast-fadeout");
                toastFadeTimer = setTimeout(() => {
                    toastFadeTimer = null;
                    if (!destroyed && container.contains?.(toastNode)) {
                        container.removeChild(toastNode);
                    }
                }, 260);
            }, duration);
        }

        async function copyTextToClipboard(text) {
            const value = String(text ?? "");
            if (!value) return false;
            try {
                if (window?.navigator?.clipboard?.writeText) {
                    await window.navigator.clipboard.writeText(value);
                    return true;
                }
            } catch (_) {}
            try {
                const topChrome = window?.browsingContext?.topChromeWindow || window?.opener || null;
                const CcObj = globalThis.Cc || window?.Cc || topChrome?.Cc;
                const CiObj = globalThis.Ci || window?.Ci || topChrome?.Ci;
                const helper = CcObj?.["@mozilla.org/widget/clipboardhelper;1"]?.getService?.(CiObj?.nsIClipboardHelper);
                if (helper && typeof helper.copyString === "function") {
                    helper.copyString(value);
                    return true;
                }
            } catch (_) {}
            return false;
        }

        function attachClickToCopy(node, { label, getValue, isSecret = false, listenControl = null }) {
            const readVal = () => String(getValue?.() ?? "");
            const syncState = () => {
                const ui = getPageUiStrings(i18n?.locale);
                const v = readVal();
                node.classList?.toggle?.("is-copyable", Boolean(v));
                if (!v) {
                    node.removeAttribute?.("title");
                } else {
                    node.setAttribute?.(
                        "title",
                        isSecret ? ui.clickToCopyFmt.replace("{label}", label) : `${ui.clickToCopyFmt.replace("{label}", label)}: ${v}`
                    );
                }
            };
            node.addEventListener?.("click", async (e) => {
                const sel = window?.getSelection?.();
                const selected = String(sel?.toString?.() || "");
                if (selected && (node.contains?.(sel?.anchorNode) || node.contains?.(sel?.focusNode))) return;
                const val = readVal();
                if (!val) return;
                e?.stopPropagation?.();
                const ui = getPageUiStrings(i18n?.locale);
                const ok = await copyTextToClipboard(val);
                if (ok) {
                    showToast(ui.copiedFmt.replace("{label}", label), "success", 2400);
                } else {
                    showToast(ui.copyFailedFmt.replace("{label}", label), "error", 3000);
                }
            });
            if (listenControl) {
                listenControl.addEventListener?.("input", syncState);
                listenControl.addEventListener?.("change", syncState);
            }
            syncState();
            node._ttSyncCopyState = syncState;
            return node;
        }

        // ---- 顶栏高亮同步与切页滑动动画 ----

        function syncHeaderChrome() {
            syncDocumentLocaleMeta();
            const navBtns = Array.from(document?.querySelectorAll?.(".navbar-menu-item[data-route]") || []);
            for (const btn of navBtns) {
                const isMatch = btn.getAttribute("data-route") === activeRoute;
                btn.classList?.toggle?.("active", isMatch);
                btn.setAttribute?.("aria-selected", isMatch ? "true" : "false");
                if (isMatch) {
                    btn.setAttribute?.("aria-current", "page");
                } else {
                    btn.removeAttribute?.("aria-current");
                }
            }
        }

        function triggerMainContentSlide(direction) {
            routeSlideCleanup?.();
            const mount = document?.getElementById?.("tt-main-content");
            if (!mount) return;
            const reduced = window?.matchMedia?.("(prefers-reduced-motion: reduce)");
            if (reduced?.matches) return;

            const targets = [];
            const rightPane = mount.querySelector?.(".settings-main-pane");
            const leftNav = mount.querySelector?.(".settings-nav-sidebar");
            if (leftNav && rightPane) {
                targets.push(leftNav, rightPane);
            } else if (rightPane) {
                targets.push(rightPane);
            } else if (mount.firstElementChild) {
                targets.push(mount.firstElementChild);
            }
            if (!targets.length || typeof targets[0]?.animate !== "function") return;

            const offset = direction === "from-right" ? 32 : -32;
            const animations = [];
            for (const element of targets) {
                element.classList?.add?.("td-route-entering");
                const animation = element.animate([
                    { opacity: 0.001, transform: `translate3d(${offset}px, 0, 0)` },
                    { opacity: 1, transform: "translate3d(0, 0, 0)" },
                ], {
                    duration: 240,
                    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
                    fill: "both",
                });
                animation.pause?.();
                animations.push({ element, animation });
            }

            let frameId = null;
            let playFrameId = null;
            let cleaned = false;

            const cleanup = () => {
                if (cleaned) return;
                cleaned = true;
                window?.cancelAnimationFrame?.(frameId);
                window?.cancelAnimationFrame?.(playFrameId);
                for (const { element, animation } of animations) {
                    try { animation.cancel?.(); } catch (_) {}
                    element.classList?.remove?.("td-route-entering");
                }
                window?.removeEventListener?.("wheel", cleanup);
                window?.removeEventListener?.("resize", cleanup);
                if (routeSlideCleanup === cleanup) routeSlideCleanup = null;
            };

            routeSlideCleanup = cleanup;
            window?.addEventListener?.("wheel", cleanup, { passive: true });
            window?.addEventListener?.("resize", cleanup, { passive: true });
            Promise.all(animations.map((a) => a.animation?.finished?.catch?.(() => null))).then(cleanup, cleanup);

            if (typeof window?.requestAnimationFrame === "function") {
                frameId = window.requestAnimationFrame(() => {
                    playFrameId = window.requestAnimationFrame(() => {
                        if (cleaned) {
                            cleanup();
                            return;
                        }
                        for (const { animation } of animations) animation.play?.();
                    });
                });
            } else {
                cleanup();
            }
        }

        function stopActiveShortcutRecordings() {
            const activeRecorders = document?.querySelectorAll?.('.tt-shortcut-recorder[data-recording="1"]') || [];
            for (const rec of activeRecorders) {
                rec._ttStopRecording?.(false);
            }
            setBrowserShortcutsPaused(false);
        }

        function setRoute(rawTarget, { silentHash = false } = {}) {
            if (destroyed) return;
            stopActiveShortcutRecordings();
            closeLocaleMenu(true);
            const parsed = typeof rawTarget === "object" && rawTarget
                ? rawTarget
                : parseRouteSpec(rawTarget);
            const nextRoute = VALID_ROUTES.includes(parsed.route) ? parsed.route : "general";
            const prevIdx = VALID_ROUTES.indexOf(activeRoute);
            const nextIdx = VALID_ROUTES.indexOf(nextRoute);
            const routeChanged = prevIdx !== nextIdx;
            const slideDirection = routeChanged ? (nextIdx > prevIdx ? "from-right" : "from-left") : null;

            activeRoute = nextRoute;
            if (parsed.subSection && (SUBSECTIONS_BY_ROUTE[nextRoute] || []).includes(parsed.subSection)) {
                activeSubByRoute[nextRoute] = parsed.subSection;
            }

            if (!silentHash) {
                const sub = activeSubByRoute[nextRoute];
                const defaultSub = SUBSECTIONS_BY_ROUTE[nextRoute]?.[0];
                const nextHash = sub && sub !== defaultSub ? `#/${nextRoute}/${sub}` : `#/${nextRoute}`;
                try {
                    window?.history?.replaceState?.(null, "", nextHash);
                } catch (_) {
                    try {
                        if (window?.location) window.location.hash = nextHash;
                    } catch (_) {}
                }
            }

            if (routeChanged && typeof window?.scrollTo === "function") {
                try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (_) {}
            }

            syncHeaderChrome();
            renderActiveRoute();
            if (slideDirection) {
                triggerMainContentSlide(slideDirection);
            } else if (parsed.subSection && (nextRoute === "ai" || nextRoute === "shortcuts")) {
                scrollToStackedCard(parsed.subSection);
            }
        }

        function scrollToStackedCard(subId) {
            const cardIdMap = {
                service: "tt-card-ai-service",
                prompt: "tt-card-ai-prompt",
                "tree-keys": "tt-card-shortcuts-tree",
                "history-keys": "tt-card-shortcuts-history",
                "navigator-keys": "tt-card-shortcuts-navigator",
            };
            const targetEl = document?.getElementById?.(cardIdMap[subId] || "");
            targetEl?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        }

        // ---- 通用表单构建助手 ----

        function createSwitchRow({ prefProp, title, desc, isSubRow = false, hidden = false, onAfterChange = null }) {
            const checked = readBoolPref(prefProp);
            const rowId = `tt-row-${prefProp}`;
            const input = el("input", {
                type: "checkbox",
                checked,
                "aria-labelledby": `${rowId}-title`,
                ...(desc ? { "aria-describedby": `${rowId}-details` } : {}),
                onChange: (e) => {
                    const next = Boolean(e.target.checked);
                    writeBoolPref(prefProp, next);
                    onAfterChange?.(next);
                },
            });
            const row = el("div", {
                id: rowId,
                className: `td-form-row${isSubRow ? " is-sub-row" : ""}`,
                ...(hidden ? { hidden: true } : {}),
                dataset: { prefProp },
            }, [
                el("div", {}, [
                    el("div", { id: `${rowId}-title`, className: "td-form-label", textContent: title }),
                    desc ? el("div", { id: `${rowId}-details`, className: "td-form-desc", textContent: desc }) : null,
                ]),
                el("label", { className: "td-switch" }, [
                    input,
                    el("span", { className: "td-switch-slider" }),
                ]),
            ]);
            row._ttSyncFromPref = () => {
                input.checked = readBoolPref(prefProp);
            };
            return row;
        }

        function createSelectRow({ prefProp, title, desc, options, currentValue, isSubRow = false, hidden = false, wide = false, onSelectChange }) {
            const rowId = `tt-row-${prefProp}`;
            const select = el("select", {
                className: `td-select${wide ? " td-form-control-wide" : ""}`,
                value: currentValue,
                "aria-labelledby": `${rowId}-title`,
                ...(desc ? { "aria-describedby": `${rowId}-details` } : {}),
                onChange: (e) => {
                    const val = String(e.target.value);
                    writeStringPref(prefProp, val);
                    onSelectChange?.(val);
                },
            }, options.map((opt) =>
                el("option", {
                    value: opt.value,
                    textContent: opt.label,
                    selected: opt.value === currentValue,
                })
            ));
            const row = el("div", {
                id: rowId,
                className: `td-form-row${isSubRow ? " is-sub-row" : ""}`,
                ...(hidden ? { hidden: true } : {}),
                dataset: { prefProp },
            }, [
                el("div", {}, [
                    el("div", { id: `${rowId}-title`, className: "td-form-label", textContent: title }),
                    desc ? el("div", { id: `${rowId}-details`, className: "td-form-desc", textContent: desc }) : null,
                ]),
                select,
            ]);
            row._ttSyncFromPref = () => {
                const live =
                    prefProp === "maxDepth"
                        ? readMaxDepthValue()
                        : prefProp === "treeStandaloneOrder"
                          ? readTreeStandaloneOrderValue()
                          : readStringPref(prefProp);
                if (select.value !== live) {
                    select.value = live;
                }
            };
            return row;
        }

        function createSubNavButton(item, activeId, onActivate) {
            const isActive = activeId === item.id;
            return el("button", {
                type: "button",
                className: `settings-nav-item${isActive ? " active" : ""}`,
                dataset: { subSection: item.id },
                role: "tab",
                "aria-selected": isActive ? "true" : "false",
                onClick: onActivate,
            }, [
                el("span", { className: "settings-nav-title", textContent: item.label }),
            ]);
        }

        function syncSubNavButtons(navButtons, selectedId) {
            for (const btn of navButtons) {
                const matched = btn.getAttribute("data-sub-section") === selectedId;
                btn.classList?.toggle?.("active", matched);
                btn.setAttribute?.("aria-selected", matched ? "true" : "false");
            }
        }

        // ---- 路由 1：常规与外观（general: tree | appearance | sorting） ----

        function renderGeneralPane(pane) {
            pane.textContent = "";
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const sub = activeSubByRoute.general || "tree";

            if (sub === "tree") {
                const treeBoolKeys = [
                    "virtualGroup",
                    "virtualDestroyOnEmpty",
                    "dblclickToggle",
                    "hoverAutoExpand",
                    "hoverPreview",
                    "statusDot",
                    "restoreScrollPosition",
                ];
                const isTreeAtDefault = () =>
                    readMaxDepthValue() === "4" &&
                    treeBoolKeys.every((k) => readBoolPref(k) === BOOLEAN_DEFAULTS[k]);

                const resetBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    disabled: isTreeAtDefault(),
                    onClick: () => {
                        writeStringPref("maxDepth", "4");
                        for (const k of treeBoolKeys) writeBoolPref(k, BOOLEAN_DEFAULTS[k]);
                        renderGeneralPane(pane);
                        showToast(ui.restoredToast, "success", 2400);
                    },
                }, [icon("rotate-ccw", 13), ui.resetSection]);

                const syncResetBtn = () => { resetBtn.disabled = isTreeAtDefault(); };
                activePaneMetaSync = syncResetBtn;

                const maxDepthOptions = [
                    { value: "0", label: s.optUnlimited || "Unlimited" },
                    { value: "2", label: i18n?.formatLevel?.(2, false) || "2" },
                    { value: "4", label: i18n?.formatLevel?.(4, true) || "4" },
                    { value: "6", label: i18n?.formatLevel?.(6, false) || "6" },
                    { value: "8", label: i18n?.formatLevel?.(8, false) || "8" },
                ];

                pane.appendChild(el("section", { className: "td-card-section", id: "tt-card-general-tree" }, [
                    el("div", { className: "td-section-title-wrap" }, [
                        el("div", { className: "td-section-title-main" }, [
                            icon("layers", 18),
                            el("span", { textContent: s.sepTree || "树结构与虚拟分支" }),
                        ]),
                        el("div", { className: "td-section-title-actions" }, [resetBtn]),
                    ]),
                    createSelectRow({
                        prefProp: "maxDepth",
                        title: s.maxDepthTitle || "最大分支数",
                        desc: s.settingDescriptions?.maxDepth || "",
                        options: maxDepthOptions,
                        currentValue: readMaxDepthValue(),
                        onSelectChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "virtualGroup",
                        title: s.virtualGroupTitle || "自动建立虚拟分支",
                        desc: s.settingDescriptions?.virtualGroup || "",
                        onAfterChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "virtualDestroyOnEmpty",
                        title: s.destroyEmptyTitle || "自动关闭空虚拟分支",
                        desc: s.settingDescriptions?.virtualDestroyOnEmpty || "",
                        isSubRow: true,
                        onAfterChange: syncResetBtn,
                    }),
                    el("div", { className: "tt-form-group-title", textContent: ui.grpInteraction }),
                    createSwitchRow({
                        prefProp: "dblclickToggle",
                        title: s.dblclickTitle || "双击展开或折叠分支",
                        desc: s.settingDescriptions?.dblclickToggle || "",
                        onAfterChange: syncResetBtn,
                    }),
                    ...(() => {
                        let hoverExpandRow = null;
                        let hoverPreviewRow = null;
                        hoverExpandRow = createSwitchRow({
                            prefProp: "hoverAutoExpand",
                            title: s.hoverAutoExpandTitle || "悬停折叠标签自动展开",
                            desc: s.settingDescriptions?.hoverAutoExpand || "",
                            onAfterChange: (enabled) => {
                                if (enabled && readBoolPref("hoverPreview")) {
                                    writeBoolPref("hoverPreview", false);
                                    hoverPreviewRow?._ttSyncFromPref?.();
                                }
                                syncResetBtn();
                            },
                        });
                        hoverPreviewRow = createSwitchRow({
                            prefProp: "hoverPreview",
                            title: s.hoverPreviewTitle || "悬停折叠标签显示树形预览",
                            desc: s.settingDescriptions?.hoverPreview || "",
                            onAfterChange: (enabled) => {
                                if (enabled && readBoolPref("hoverAutoExpand")) {
                                    writeBoolPref("hoverAutoExpand", false);
                                    hoverExpandRow?._ttSyncFromPref?.();
                                }
                                syncResetBtn();
                            },
                        });
                        return [hoverExpandRow, hoverPreviewRow];
                    })(),
                    createSwitchRow({
                        prefProp: "statusDot",
                        title: s.statusDotTitle || "折叠时提示分支内状态",
                        desc: s.settingDescriptions?.statusDot || "",
                        onAfterChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "restoreScrollPosition",
                        title: s.restoreScrollPositionTitle || "打开窗口时恢复标签栏滚动位置",
                        desc: s.settingDescriptions?.restoreScrollPosition || "",
                        onAfterChange: syncResetBtn,
                    }),
                ]));
                return;
            }

            if (sub === "appearance") {
                const appBoolKeys = [
                    "showGuideLines",
                    "tintGuideLines",
                    "showParentMarker",
                    "showCollapsedCount",
                    "includeParentInCount",
                    "tintCollapsedCount",
                ];
                const isAppAtDefault = () =>
                    readStringPref("treeColor", "auto") === "auto" &&
                    readStringPref("parentMarkerScope", "top") === "top" &&
                    appBoolKeys.every((k) => readBoolPref(k) === BOOLEAN_DEFAULTS[k]);

                const resetBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    disabled: isAppAtDefault(),
                    onClick: () => {
                        writeStringPref("treeColor", "auto");
                        writeStringPref("parentMarkerScope", "top");
                        for (const k of appBoolKeys) writeBoolPref(k, BOOLEAN_DEFAULTS[k]);
                        renderGeneralPane(pane);
                        showToast(ui.restoredToast, "success", 2400);
                    },
                }, [icon("rotate-ccw", 13), ui.resetSection]);

                const syncResetBtn = () => { resetBtn.disabled = isAppAtDefault(); };
                activePaneMetaSync = syncResetBtn;

                const currentColor = readStringPref("treeColor", "auto") || "auto";
                const colorRowId = "tt-row-treeColor";

                const swatchButtons = TREE_COLOR_ITEMS.map((item) => {
                    const labelText = s.appearance?.[item.value] || item.value;
                    const dot = el("span", {
                        className: `tt-color-swatch-dot${item.value === "auto" ? " is-auto" : ""}`,
                        ...(item.hex ? { style: `background-color: ${item.hex};` } : {}),
                    });
                    return el("button", {
                        type: "button",
                        className: `tt-color-swatch${item.value === currentColor ? " is-active" : ""}`,
                        dataset: { colorValue: item.value },
                        "data-tooltip": labelText,
                        "aria-label": labelText,
                        "aria-pressed": item.value === currentColor ? "true" : "false",
                        onClick: () => applyColorChoice(item.value),
                    }, [dot]);
                });

                const syncColorVisuals = (val) => {
                    for (const btn of swatchButtons) {
                        const active = btn.getAttribute("data-color-value") === val;
                        btn.classList?.toggle?.("is-active", active);
                        btn.setAttribute?.("aria-pressed", active ? "true" : "false");
                    }
                };

                const applyColorChoice = (val) => {
                    writeStringPref("treeColor", val);
                    syncColorVisuals(val);
                    syncResetBtn();
                };

                const colorRow = el("div", {
                    id: colorRowId,
                    className: "td-form-row",
                    dataset: { prefProp: "treeColor" },
                }, [
                    el("div", {}, [
                        el("div", { id: `${colorRowId}-title`, className: "td-form-label", textContent: s.appearance?.treeColor || "标签树配色" }),
                        el("div", { id: `${colorRowId}-details`, className: "td-form-desc", textContent: s.settingDescriptions?.treeColor || "" }),
                    ]),
                    el("div", { className: "tt-color-swatches", role: "group", "aria-labelledby": `${colorRowId}-title` }, swatchButtons),
                ]);
                colorRow._ttSyncFromPref = () => {
                    syncColorVisuals(readStringPref("treeColor", "auto") || "auto");
                };

                const markerEnabled = readBoolPref("showParentMarker");
                const scopeOptions = [
                    { value: "top", label: s.appearance?.parentMarkerOptions?.top || "Root tabs only" },
                    { value: "all", label: s.appearance?.parentMarkerOptions?.all || "All branches" },
                ];
                const markerScopeRow = createSelectRow({
                    prefProp: "parentMarkerScope",
                    title: s.appearance?.parentMarkerScope || "指示条显示范围",
                    desc: s.settingDescriptions?.parentMarkerScope || "",
                    options: scopeOptions,
                    currentValue: readStringPref("parentMarkerScope", "top") || "top",
                    isSubRow: true,
                    hidden: !markerEnabled,
                    onSelectChange: syncResetBtn,
                });

                const showMarkerRow = createSwitchRow({
                    prefProp: "showParentMarker",
                    title: s.appearance?.showParentMarker || "显示分支指示条",
                    desc: s.settingDescriptions?.showParentMarker || "",
                    onAfterChange: (enabled) => {
                        markerScopeRow.hidden = !enabled;
                        if (!enabled) markerScopeRow.setAttribute?.("hidden", "");
                        else markerScopeRow.removeAttribute?.("hidden");
                        syncResetBtn();
                    },
                });
                const origSyncMarker = showMarkerRow._ttSyncFromPref;
                showMarkerRow._ttSyncFromPref = () => {
                    origSyncMarker?.();
                    const enabled = readBoolPref("showParentMarker");
                    markerScopeRow.hidden = !enabled;
                    if (!enabled) markerScopeRow.setAttribute?.("hidden", "");
                    else markerScopeRow.removeAttribute?.("hidden");
                };

                pane.appendChild(el("section", { className: "td-card-section", id: "tt-card-general-appearance" }, [
                    el("div", { className: "td-section-title-wrap" }, [
                        el("div", { className: "td-section-title-main" }, [
                            icon("palette", 18),
                            el("span", { textContent: s.appearance?.heading || "外观" }),
                        ]),
                        el("div", { className: "td-section-title-actions" }, [resetBtn]),
                    ]),
                    colorRow,
                    el("div", { className: "tt-form-group-title", textContent: ui.grpGuideLines }),
                    createSwitchRow({
                        prefProp: "showGuideLines",
                        title: s.appearance?.showGuideLines || "显示树引导线",
                        desc: s.settingDescriptions?.showGuideLines || "",
                        onAfterChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "tintGuideLines",
                        title: s.appearance?.tintGuideLines || "引导线跟随标签树配色",
                        desc: s.settingDescriptions?.tintGuideLines || "",
                        isSubRow: true,
                        onAfterChange: syncResetBtn,
                    }),
                    el("div", { className: "tt-form-group-title", textContent: ui.grpParentMarkers }),
                    showMarkerRow,
                    markerScopeRow,
                    el("div", { className: "tt-form-group-title", textContent: ui.grpCountBadges }),
                    createSwitchRow({
                        prefProp: "showCollapsedCount",
                        title: s.appearance?.showCollapsedCount || "折叠时显示数量角标",
                        desc: s.settingDescriptions?.showCollapsedCount || "",
                        onAfterChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "includeParentInCount",
                        title: s.appearance?.includeParentInCount || "数量角标计入分支标签",
                        desc: s.settingDescriptions?.includeParentInCount || "",
                        isSubRow: true,
                        onAfterChange: syncResetBtn,
                    }),
                    createSwitchRow({
                        prefProp: "tintCollapsedCount",
                        title: s.appearance?.tintCollapsedCount || "数量角标跟随标签树配色",
                        desc: s.settingDescriptions?.tintCollapsedCount || "",
                        isSubRow: true,
                        onAfterChange: syncResetBtn,
                    }),
                ]));
                return;
            }

            const sortBoolKeys = ["toolbarShowTabBack", "toolbarShowTabForward", "autoSortByViewCount"];
            const isSortAtDefault = () =>
                readTreeStandaloneOrderValue() === "mixed" &&
                readStringPref("viewCountWindow", "7d") === "7d" &&
                sortBoolKeys.every((k) => readBoolPref(k) === BOOLEAN_DEFAULTS[k]);

            const resetBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-sm td-btn-secondary",
                disabled: isSortAtDefault(),
                onClick: () => {
                    writeStringPref("treeStandaloneOrder", "mixed");
                    writeStringPref("viewCountWindow", "7d");
                    for (const k of sortBoolKeys) writeBoolPref(k, BOOLEAN_DEFAULTS[k]);
                    renderGeneralPane(pane);
                    showToast(ui.restoredToast, "success", 2400);
                },
            }, [icon("rotate-ccw", 13), ui.resetSection]);

            const syncResetBtn = () => { resetBtn.disabled = isSortAtDefault(); };
            activePaneMetaSync = syncResetBtn;

            const treeStandaloneOpts = [
                {
                    value: "mixed",
                    label: s.tabSort?.treeStandaloneOptions?.mixed || "混合排列（默认）",
                },
                {
                    value: "trees-first",
                    label: s.tabSort?.treeStandaloneOptions?.["trees-first"] || "标签树在上方",
                },
                {
                    value: "standalone-first",
                    label: s.tabSort?.treeStandaloneOptions?.["standalone-first"] || "独立标签页在上方",
                },
            ];

            const viewWindowOpts = ["1h", "1d", "3d", "7d"].map((k) => ({
                value: k,
                label: s.tabSort?.viewWindowOptions?.[k] || k,
            }));

            pane.appendChild(el("section", { className: "td-card-section", id: "tt-card-general-sorting" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("arrow-up-down", 18),
                        el("span", { textContent: ui.sideSorting }),
                    ]),
                    el("div", { className: "td-section-title-actions" }, [resetBtn]),
                ]),
                el("div", { className: "tt-form-group-title", textContent: ui.grpToolbarHistory }),
                createSwitchRow({
                    prefProp: "toolbarShowTabBack",
                    title: s.tabHistory?.toolbarBackTitle || "工具栏显示上一个访问过的标签页按钮",
                    desc: s.settingDescriptions?.toolbarShowTabBack || "",
                    onAfterChange: syncResetBtn,
                }),
                createSwitchRow({
                    prefProp: "toolbarShowTabForward",
                    title: s.tabHistory?.toolbarForwardTitle || "工具栏显示下一个访问过的标签页按钮",
                    desc: s.settingDescriptions?.toolbarShowTabForward || "",
                    onAfterChange: syncResetBtn,
                }),
                el("div", { className: "tt-form-group-title", textContent: ui.grpViewSorting }),
                createSelectRow({
                    prefProp: "treeStandaloneOrder",
                    title: s.tabSort?.treeStandaloneOrderTitle || "标签树与独立标签页位置",
                    desc: s.settingDescriptions?.treeStandaloneOrder || "",
                    options: treeStandaloneOpts,
                    currentValue: readTreeStandaloneOrderValue(),
                    onSelectChange: syncResetBtn,
                }),
                createSelectRow({
                    prefProp: "viewCountWindow",
                    title: s.tabSort?.viewCountWindowTitle || "访问次数统计时段",
                    desc: s.settingDescriptions?.viewCountWindow || "",
                    options: viewWindowOpts,
                    currentValue: readStringPref("viewCountWindow", "7d") || "7d",
                    onSelectChange: syncResetBtn,
                }),
                createSwitchRow({
                    prefProp: "autoSortByViewCount",
                    title: s.tabSort?.autoSortByViewCountTitle || "自动按访问次数排列标签页",
                    desc: s.settingDescriptions?.autoSortByViewCount || "",
                    onAfterChange: syncResetBtn,
                }),
            ]));
        }

        function renderGeneralRoute() {
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const pane = el("div", { className: "settings-main-pane" });
            const sidebar = el("aside", { className: "settings-nav-sidebar", role: "tablist" });

            const items = [
                { id: "tree", label: s.sepTree || "树结构与虚拟分支" },
                { id: "appearance", label: s.appearance?.heading || "外观" },
                { id: "sorting", label: ui.sideSorting },
            ];

            const navButtons = items.map((item) =>
                createSubNavButton(item, activeSubByRoute.general, () => {
                    if (activeSubByRoute.general === item.id) return;
                    activeSubByRoute.general = item.id;
                    const nextHash = item.id === "tree" ? "#/general" : `#/general/${item.id}`;
                    try { window?.history?.replaceState?.(null, "", nextHash); } catch (_) {}
                    syncSubNavButtons(navButtons, item.id);
                    try { window?.scrollTo?.({ top: 0, behavior: "auto" }); } catch (_) {}
                    renderGeneralPane(pane);
                })
            );

            sidebar.appendChild(el("div", { className: "settings-nav-group" }, navButtons));
            renderGeneralPane(pane);
            return el("div", { className: "settings-split-wrapper" }, [sidebar, pane]);
        }

        // ---- 路由 2：面板与菜单（panels: navigator | context-menu） ----

        function renderPanelsPane(pane) {
            pane.textContent = "";
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const sub = activeSubByRoute.panels || "navigator";
            const setNodeHidden = (node, hidden) => {
                if (!node) return;
                node.hidden = Boolean(hidden);
                if (hidden) node.setAttribute?.("hidden", "");
                else node.removeAttribute?.("hidden");
            };
            const sourcePrefForMore = (morePref) =>
                String(morePref).replace(/^(navigator|menu)MoreShow/, "$1Show");

            const buildMoreContentCard = ({
                cardId,
                heading,
                desc,
                disabledHint,
                emptyHint,
                masterPref = null,
                moreTogglePref,
                groups,
                titleMap,
                descMap,
            }) => {
                const badgeNode = el("span", { className: "ach-badge is-muted", textContent: "0 / 0" });
                const disabledBanner = el("div", {
                    className: "ach-inline-banner is-warn tt-conditional-block",
                    textContent: disabledHint || "",
                });
                const emptyBanner = el("div", {
                    className: "ach-inline-banner is-muted tt-conditional-block",
                    textContent: emptyHint || "",
                });
                const rowsHost = el("div", {});
                const itemsBlock = el("div", { className: "tt-conditional-block" }, [
                    desc ? el("div", { className: "td-form-desc", style: "margin-bottom: 10px;", textContent: desc }) : null,
                    rowsHost,
                ].filter(Boolean));

                let sync = () => {};
                const rowMap = new Map();
                for (const grp of groups) {
                    for (const prefProp of grp.prefs) {
                        rowMap.set(
                            prefProp,
                            createSwitchRow({
                                prefProp,
                                title: titleMap?.[prefProp] || prefProp,
                                desc: descMap?.[prefProp] || "",
                                onAfterChange: () => sync(),
                            })
                        );
                    }
                }

                const getCandidates = () =>
                    groups.flatMap((grp) => grp.prefs.filter((prefProp) => !readBoolPref(sourcePrefForMore(prefProp))));

                const applyBatch = (val) => {
                    for (const prefProp of getCandidates()) writeBoolPref(prefProp, val);
                    sync();
                };

                const defaultBoolOf = (prefProp) => BOOLEAN_DEFAULTS[prefProp] !== false;

                const resetMoreToDefaults = () => {
                    for (const prefProp of getCandidates()) {
                        writeBoolPref(prefProp, defaultBoolOf(prefProp));
                    }
                    sync();
                    showToast(ui.restoredToast, "success", 2400);
                };

                const selectAllBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    onClick: () => applyBatch(true),
                }, [ui.selectAll]);
                const clearAllBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    onClick: () => applyBatch(false),
                }, [ui.clearAll]);
                const resetBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    onClick: resetMoreToDefaults,
                }, [icon("rotate-ccw", 13), ui.resetSection]);

                const card = el("section", { className: "td-card-section", id: cardId }, [
                    el("div", { className: "td-section-title-wrap" }, [
                        el("div", { className: "td-section-title-main" }, [
                            icon("more-vertical", 18),
                            el("div", { className: "td-section-title", style: "margin-bottom: 0;" }, [
                                el("span", { textContent: heading }),
                                badgeNode,
                            ]),
                        ]),
                        el("div", { className: "td-section-title-actions" }, [
                            selectAllBtn,
                            clearAllBtn,
                            resetBtn,
                        ]),
                    ]),
                    disabledBanner,
                    emptyBanner,
                    itemsBlock,
                ]);

                sync = () => {
                    const masterEnabled = masterPref ? readBoolPref(masterPref) : true;
                    const moreEnabled = readBoolPref(moreTogglePref);
                    const candidates = getCandidates();
                    const enabledCount = candidates.filter((k) => readBoolPref(k)).length;
                    const hasCandidates = candidates.length > 0;

                    badgeNode.textContent = `${enabledCount} / ${candidates.length}`;
                    const actionsDisabled = !masterEnabled || !moreEnabled || !hasCandidates;
                    selectAllBtn.disabled = actionsDisabled;
                    clearAllBtn.disabled = actionsDisabled;
                    resetBtn.disabled = actionsDisabled || candidates.every((k) => readBoolPref(k) === defaultBoolOf(k));

                    setNodeHidden(card, !masterEnabled);
                    setNodeHidden(disabledBanner, moreEnabled);
                    setNodeHidden(emptyBanner, !moreEnabled || hasCandidates);
                    setNodeHidden(itemsBlock, !moreEnabled || !hasCandidates);

                    if (moreEnabled && hasCandidates) {
                        const nodes = [];
                        for (const grp of groups) {
                            const visiblePrefs = grp.prefs.filter((prefProp) => !readBoolPref(sourcePrefForMore(prefProp)));
                            if (!visiblePrefs.length) continue;
                            if (grp.title) {
                                nodes.push(el("div", { className: "tt-form-group-title", textContent: grp.title }));
                            }
                            for (const prefProp of visiblePrefs) {
                                const row = rowMap.get(prefProp);
                                row?._ttSyncFromPref?.();
                                if (row) nodes.push(row);
                            }
                        }
                        rowsHost.replaceChildren(...nodes);
                    } else {
                        rowsHost.replaceChildren();
                    }
                };
                sync();
                return { card, sync };
            };

            if (sub === "navigator") {
                const navTitleMap = {
                    navigatorShowMore: s.navigator?.showMoreTitle,
                    navigatorShowTabBack: s.navigator?.showTabBackTitle,
                    navigatorShowTabForward: s.navigator?.showTabForwardTitle,
                    navigatorShowAi: s.navigator?.showAiTitle,
                    navigatorShowSortView: s.navigator?.showSortViewTitle,
                    navigatorShowCollapse: s.navigator?.showCollapseTitle,
                    navigatorShowExpand: s.navigator?.showExpandTitle,
                    navigatorShowClearWorkspace: s.navigator?.showClearWorkspaceTitle,
                    navigatorShowLock: s.navigator?.showLockTitle,
                };

                const countEnabledBtns = () => NAVIGATOR_BUTTON_PREFS.filter((k) => readBoolPref(k)).length;
                const isNavAtDefault = () =>
                    readBoolPref("navigatorEnabled") === (BOOLEAN_DEFAULTS.navigatorEnabled !== false) &&
                    readBoolPref("toolbarShowNavigatorToggle") === (BOOLEAN_DEFAULTS.toolbarShowNavigatorToggle === true) &&
                    NAVIGATOR_BUTTON_PREFS.every((k) => readBoolPref(k) === (BOOLEAN_DEFAULTS[k] !== false));

                const badgeNode = el("span", {
                    className: "ach-badge is-muted",
                    textContent: `${countEnabledBtns()} / ${NAVIGATOR_BUTTON_PREFS.length}`,
                });

                const selectAllBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    onClick: () => {
                        writeBoolPref("navigatorEnabled", true);
                        for (const k of NAVIGATOR_BUTTON_PREFS) writeBoolPref(k, true);
                        renderPanelsPane(pane);
                    },
                }, [ui.selectAll]);

                const clearBtnsBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    onClick: () => {
                        for (const k of NAVIGATOR_BUTTON_PREFS) writeBoolPref(k, false);
                        renderPanelsPane(pane);
                    },
                }, [ui.clearAll]);

                const resetBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-sm td-btn-secondary",
                    disabled: isNavAtDefault(),
                    onClick: () => {
                        writeBoolPref("navigatorEnabled", BOOLEAN_DEFAULTS.navigatorEnabled !== false);
                        writeBoolPref("toolbarShowNavigatorToggle", BOOLEAN_DEFAULTS.toolbarShowNavigatorToggle === true);
                        for (const k of NAVIGATOR_BUTTON_PREFS) writeBoolPref(k, BOOLEAN_DEFAULTS[k] !== false);
                        renderPanelsPane(pane);
                        showToast(ui.restoredToast, "success", 2400);
                    },
                }, [icon("rotate-ccw", 13), ui.resetSection]);

                const { card: navMoreCard, sync: syncNavMoreCard } = buildMoreContentCard({
                    cardId: "tt-card-navigator-more",
                    heading: s.navigatorMoreSettings?.heading || "「更多」按钮显示内容",
                    desc: s.navigatorMoreSettings?.desc || "",
                    disabledHint: s.navigatorMoreSettings?.disabledHint || "",
                    emptyHint: s.navigatorMoreSettings?.emptyHint || "",
                    masterPref: "navigatorEnabled",
                    moreTogglePref: "navigatorShowMore",
                    groups: [{ title: null, prefs: NAVIGATOR_MORE_ITEM_PREFS }],
                    titleMap: s.navigatorMoreSettings?.titles,
                    descMap: s.navigatorMoreSettings?.descs,
                });

                const syncNavMeta = () => {
                    const enabled = readBoolPref("navigatorEnabled");
                    badgeNode.textContent = `${countEnabledBtns()} / ${NAVIGATOR_BUTTON_PREFS.length}`;
                    resetBtn.disabled = isNavAtDefault();
                    setNodeHidden(disabledBanner, enabled);
                    setNodeHidden(buttonsContainer, !enabled);
                    syncNavMoreCard();
                };
                activePaneMetaSync = syncNavMeta;

                const navMasterEnabled = readBoolPref("navigatorEnabled");
                const disabledBanner = el("div", {
                    className: "ach-inline-banner is-warn tt-conditional-block",
                    ...(navMasterEnabled ? { hidden: true } : {}),
                    textContent: ui.navDisabledHint,
                });

                const buttonRows = NAVIGATOR_BUTTON_PREFS.map((prefProp) =>
                    createSwitchRow({
                        prefProp,
                        title: navTitleMap[prefProp] || prefProp,
                        desc: s.settingDescriptions?.[prefProp] || "",
                        isSubRow: true,
                        onAfterChange: syncNavMeta,
                    })
                );

                const buttonsContainer = el("div", {
                    className: "tt-conditional-block",
                    ...(!navMasterEnabled ? { hidden: true } : {}),
                }, [
                    el("div", { className: "tt-form-group-title", textContent: ui.grpNavTopbar }),
                    ...buttonRows,
                ]);

                const rightSide = isBrowserRightSideTabs();
                const masterRow = createSwitchRow({
                    prefProp: "navigatorEnabled",
                    title: s.navigator?.enableTitle || "启用标签树导航面板",
                    desc: rightSide
                        ? (s.navigator?.enableDescRight || s.settingDescriptions?.navigatorEnabled || "")
                        : (s.settingDescriptions?.navigatorEnabled || ""),
                    onAfterChange: syncNavMeta,
                });
                const origMasterSync = masterRow._ttSyncFromPref;
                masterRow._ttSyncFromPref = () => {
                    origMasterSync?.();
                    syncNavMeta();
                };

                const toolbarToggleRow = createSwitchRow({
                    prefProp: "toolbarShowNavigatorToggle",
                    title: s.navigatorToolbar?.toggleTitle || "Show Navigator toggle button on toolbar",
                    desc: s.settingDescriptions?.toolbarShowNavigatorToggle || "",
                    onAfterChange: syncNavMeta,
                });
                const origToolbarToggleSync = toolbarToggleRow._ttSyncFromPref;
                toolbarToggleRow._ttSyncFromPref = () => {
                    origToolbarToggleSync?.();
                    syncNavMeta();
                };

                const navHeaderIcon = icon("panel-left", 18);
                if (rightSide && navHeaderIcon?.style) {
                    navHeaderIcon.style.transform = "scaleX(-1)";
                }

                pane.appendChild(el("section", { className: "td-card-section", id: "tt-card-navigator" }, [
                    el("div", { className: "td-section-title-wrap" }, [
                        el("div", { className: "td-section-title-main" }, [
                            navHeaderIcon,
                            el("div", { className: "td-section-title", style: "margin-bottom: 0;" }, [
                                el("span", { textContent: ui.sideNavigator }),
                                badgeNode,
                            ]),
                        ]),
                        el("div", { className: "td-section-title-actions" }, [
                            selectAllBtn,
                            clearBtnsBtn,
                            resetBtn,
                        ]),
                    ]),
                    masterRow,
                    toolbarToggleRow,
                    disabledBanner,
                    buttonsContainer,
                ]));
                pane.appendChild(navMoreCard);
                return;
            }

            const countEnabledMenus = () => CONTEXT_MENU_ALL_PREFS.filter((k) => readBoolPref(k)).length;
            const isCtxAtDefault = () =>
                CONTEXT_MENU_ALL_PREFS.every((k) => readBoolPref(k) === (BOOLEAN_DEFAULTS[k] !== false));

            const badgeNode = el("span", {
                className: "ach-badge is-muted",
                textContent: `${countEnabledMenus()} / ${CONTEXT_MENU_ALL_PREFS.length}`,
            });

            const setAllMenuPrefs = (val) => {
                for (const k of CONTEXT_MENU_ALL_PREFS) writeBoolPref(k, val);
                renderPanelsPane(pane);
            };
            const restoreMenuDefaults = () => {
                for (const k of CONTEXT_MENU_ALL_PREFS) writeBoolPref(k, BOOLEAN_DEFAULTS[k] !== false);
                renderPanelsPane(pane);
                showToast(ui.restoredToast, "success", 2400);
            };

            const resetBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-sm td-btn-secondary",
                disabled: isCtxAtDefault(),
                onClick: restoreMenuDefaults,
            }, [icon("rotate-ccw", 13), ui.resetSection]);

            const groupHeadingMap = {
                "move-fold": ui.grpCtxMoveFold,
                close: ui.grpCtxClose,
                structure: ui.grpCtxStructure,
                "batch-ai": ui.grpCtxBatchAi,
                "color-bookmark": s.contextMenuSettings?.groups?.["color-bookmark"] || "Colors & Bookmarks",
                "sort-clear": ui.grpCtxSortClear,
                more: ui.grpCtxMore,
            };

            const { card: ctxMoreCard, sync: syncCtxMoreCard } = buildMoreContentCard({
                cardId: "tt-card-context-menu-more",
                heading: s.contextMenuMoreSettings?.heading || "「更多操作」菜单显示内容",
                desc: s.contextMenuMoreSettings?.desc || "",
                disabledHint: s.contextMenuMoreSettings?.disabledHint || "",
                emptyHint: s.contextMenuMoreSettings?.emptyHint || "",
                moreTogglePref: "menuShowMore",
                groups: CONTEXT_MENU_MORE_GROUPS.map((grp) => ({
                    title: groupHeadingMap[grp.id] || grp.id,
                    prefs: grp.prefs,
                })),
                titleMap: s.contextMenuMoreSettings?.titles,
                descMap: s.contextMenuMoreSettings?.descs,
            });

            const syncCtxMeta = () => {
                badgeNode.textContent = `${countEnabledMenus()} / ${CONTEXT_MENU_ALL_PREFS.length}`;
                resetBtn.disabled = isCtxAtDefault();
                syncCtxMoreCard();
            };
            activePaneMetaSync = syncCtxMeta;

            const groupChildren = [];
            for (const grp of CONTEXT_MENU_GROUPS) {
                groupChildren.push(el("div", { className: "tt-form-group-title", textContent: groupHeadingMap[grp.id] || grp.id }));
                for (const prefProp of grp.prefs) {
                    groupChildren.push(createSwitchRow({
                        prefProp,
                        title: s.contextMenuSettings?.titles?.[prefProp] || prefProp,
                        desc: s.settingDescriptions?.[prefProp] || "",
                        onAfterChange: syncCtxMeta,
                    }));
                }
            }

            pane.appendChild(el("section", { className: "td-card-section", id: "tt-card-context-menu" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("menu", 18),
                        el("div", { className: "td-section-title", style: "margin-bottom: 0;" }, [
                            el("span", { textContent: s.contextMenuSettings?.heading || "右键菜单" }),
                            badgeNode,
                        ]),
                    ]),
                    el("div", { className: "td-section-title-actions" }, [
                        el("button", {
                            type: "button",
                            className: "td-btn td-btn-sm td-btn-secondary",
                            onClick: () => setAllMenuPrefs(true),
                        }, [ui.selectAll]),
                        el("button", {
                            type: "button",
                            className: "td-btn td-btn-sm td-btn-secondary",
                            onClick: () => setAllMenuPrefs(false),
                        }, [ui.clearAll]),
                        resetBtn,
                    ]),
                ]),
                ...groupChildren,
            ]));

            pane.appendChild(ctxMoreCard);
        }

        function renderPanelsRoute() {
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const pane = el("div", { className: "settings-main-pane" });
            const sidebar = el("aside", { className: "settings-nav-sidebar", role: "tablist" });

            const items = [
                { id: "navigator", label: ui.sideNavigator },
                { id: "context-menu", label: s.contextMenuSettings?.heading || "右键菜单" },
            ];

            const navButtons = items.map((item) =>
                createSubNavButton(item, activeSubByRoute.panels, () => {
                    if (activeSubByRoute.panels === item.id) return;
                    activeSubByRoute.panels = item.id;
                    const nextHash = item.id === "navigator" ? "#/panels" : `#/panels/${item.id}`;
                    try { window?.history?.replaceState?.(null, "", nextHash); } catch (_) {}
                    syncSubNavButtons(navButtons, item.id);
                    try { window?.scrollTo?.({ top: 0, behavior: "auto" }); } catch (_) {}
                    renderPanelsPane(pane);
                })
            );

            sidebar.appendChild(el("div", { className: "settings-nav-group" }, navButtons));
            renderPanelsPane(pane);
            return el("div", { className: "settings-split-wrapper" }, [sidebar, pane]);
        }

        // ---- 路由 3：AI 智能整理（ai: service + prompt） ----

        function renderAiRoute() {
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const pane = el("div", { className: "settings-main-pane" });
            const sidebar = el("aside", { className: "settings-nav-sidebar", role: "tablist" });

            const statusBadgeNode = el("span", { className: "ach-badge" });
            const promptBadgeNode = el("span", { className: "ach-badge" });

            const syncAiBadges = () => {
                const rawProv = readStringPref("aiProvider", "deepseek") || "deepseek";
                const provider = Object.hasOwn(AI_PROVIDER_MAP, rawProv) ? rawProv : "deepseek";
                const configured = isAiConfigured();
                let badgeText = ui.aiMissingKey;
                let badgeCls = "is-warn";
                if (provider === "ollama") {
                    badgeText = ui.aiLocalKeyless;
                    badgeCls = "is-ok";
                } else if (configured) {
                    badgeText = ui.aiReady;
                    badgeCls = "is-ok";
                }
                statusBadgeNode.className = `ach-badge ${badgeCls}`;
                statusBadgeNode.textContent = badgeText;

                const customPrompt = isAiPromptCustomized();
                promptBadgeNode.className = `ach-badge ${customPrompt ? "is-ok" : "is-muted"}`;
                promptBadgeNode.textContent = customPrompt ? ui.aiPromptCustom : ui.aiPromptDefault;
            };

            const rawCurProvider = readStringPref("aiProvider", "deepseek") || "deepseek";
            const curProvider = Object.hasOwn(AI_PROVIDER_MAP, rawCurProvider) ? rawCurProvider : "deepseek";
            const providerRowId = "tt-row-aiProvider";
            const providerSelect = el("select", {
                className: "td-select td-form-control-wide",
                value: curProvider,
                "aria-labelledby": `${providerRowId}-title`,
                "aria-describedby": `${providerRowId}-details`,
            }, AI_PROVIDER_OPTIONS.map((opt) =>
                el("option", {
                    value: opt.value,
                    textContent: opt.labelKey ? (s.ai?.[opt.labelKey] || opt.fallbackLabel) : opt.label,
                    selected: opt.value === curProvider,
                })
            ));

            const baseUrlRowId = "tt-row-aiBaseUrl";
            const baseUrlInput = el("input", {
                id: "tt-ai-base-url-input",
                type: "url",
                className: "td-input is-mono td-form-control-wide",
                value: readStringPref("aiBaseUrl", ""),
                autocomplete: "off",
                spellcheck: "false",
                "aria-labelledby": `${baseUrlRowId}-title`,
                "aria-describedby": `${baseUrlRowId}-details`,
            });
            const baseUrlTitleSpan = el("span", { textContent: s.ai?.baseUrlTitle || "API 地址（可选）" });
            attachClickToCopy(baseUrlTitleSpan, {
                label: s.ai?.baseUrlTitle || "API URL",
                listenControl: baseUrlInput,
                getValue: () => baseUrlInput.value,
            });

            const apiKeyRowId = "tt-row-aiApiKey";
            const apiKeyInput = el("input", {
                id: "tt-ai-api-key-input",
                type: "text",
                className: "td-input is-mono td-form-control-wide",
                value: readStringPref("aiApiKey", ""),
                autocomplete: "off",
                spellcheck: "false",
                "aria-labelledby": `${apiKeyRowId}-title`,
                "aria-describedby": `${apiKeyRowId}-details`,
            });
            const apiKeyTitleSpan = el("span", { textContent: s.ai?.apiKeyTitle || "API 密钥" });
            attachClickToCopy(apiKeyTitleSpan, {
                label: s.ai?.apiKeyTitle || "API Key",
                isSecret: true,
                listenControl: apiKeyInput,
                getValue: () => apiKeyInput.value,
            });

            const modelRowId = "tt-row-aiModel";
            const modelInput = el("input", {
                id: "tt-ai-model-input",
                type: "text",
                className: "td-input is-mono td-form-control-wide",
                value: readStringPref("aiModel", ""),
                autocomplete: "off",
                spellcheck: "false",
                "aria-labelledby": `${modelRowId}-title`,
                "aria-describedby": `${modelRowId}-details`,
            });
            const modelTitleSpan = el("span", { textContent: s.ai?.modelTitle || "模型名称（可选）" });
            attachClickToCopy(modelTitleSpan, {
                label: s.ai?.modelTitle || "Model",
                listenControl: modelInput,
                getValue: () => modelInput.value,
            });

            const syncPlaceholders = () => {
                const rawActive = providerSelect.value || readStringPref("aiProvider", "deepseek") || "deepseek";
                const activeProv = Object.hasOwn(AI_PROVIDER_MAP, rawActive) ? rawActive : "deepseek";
                const pDef = AI_PROVIDER_MAP[activeProv] || AI_PROVIDER_MAP.deepseek;
                const keyHint = activeProv === "ollama" ? (s.ai?.apiKeyOptional || "") : (pDef.keyHint || "");
                apiKeyInput.setAttribute("placeholder", keyHint);
                baseUrlInput.setAttribute("placeholder", pDef.base || "");
                modelInput.setAttribute("placeholder", pDef.model || "");
            };
            syncPlaceholders();

            const isServiceAtDefault = () => {
                const rawProv = readStringPref("aiProvider", "deepseek") || "deepseek";
                const normProv = Object.hasOwn(AI_PROVIDER_MAP, rawProv) ? rawProv : "deepseek";
                return (
                    normProv === "deepseek" &&
                    !readStringPref("aiApiKey", "") &&
                    !readStringPref("aiBaseUrl", "") &&
                    !readStringPref("aiModel", "") &&
                    readBoolPref("autoRenameTreeOnChange") === true
                );
            };

            let autoRenameRow = null;

            const resetServiceBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-sm td-btn-secondary",
                disabled: isServiceAtDefault(),
                onClick: () => {
                    writeStringPref("aiProvider", "deepseek");
                    writeStringPref("aiApiKey", "");
                    writeStringPref("aiBaseUrl", "");
                    writeStringPref("aiModel", "");
                    writeBoolPref("autoRenameTreeOnChange", true);
                    providerSelect.value = "deepseek";
                    apiKeyInput.value = "";
                    baseUrlInput.value = "";
                    modelInput.value = "";
                    baseUrlTitleSpan._ttSyncCopyState?.();
                    apiKeyTitleSpan._ttSyncCopyState?.();
                    modelTitleSpan._ttSyncCopyState?.();
                    autoRenameRow?._ttSyncFromPref?.();
                    clearTestStatus();
                    syncPlaceholders();
                    syncAiBadges();
                    resetServiceBtn.disabled = true;
                    showToast(ui.restoredToast, "success", 2400);
                },
            }, [icon("rotate-ccw", 13), ui.resetSection]);

            const testBtnLabelNode = document.createTextNode(
                aiTesting ? (s.ai?.testingBtn || "Testing…") : (s.ai?.testBtn || "Test connection")
            );
            const testStatusEl = el("span", {
                id: "tt-ai-test-status",
                className: "tt-ai-test-status",
                role: "status",
                "aria-live": "polite",
                hidden: true,
            });

            const syncTestStatusUI = () => {
                if (!aiTestBannerState) {
                    testStatusEl.hidden = true;
                    testStatusEl.setAttribute?.("hidden", "");
                    testStatusEl.removeAttribute?.("data-state");
                    testStatusEl.textContent = "";
                    return;
                }
                testStatusEl.hidden = false;
                testStatusEl.removeAttribute?.("hidden");
                testStatusEl.className = `tt-ai-test-status ${aiTestBannerState.ok ? "is-ok" : "is-err"}`;
                testStatusEl.setAttribute?.("data-state", aiTestBannerState.ok ? "ok" : "error");
                testStatusEl.textContent = aiTestBannerState.text;
            };
            syncTestStatusUI();

            const testBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-primary",
                disabled: aiTesting,
                onClick: async () => {
                    if (aiTesting || destroyed || typeof createAiClient !== "function") return;
                    aiTesting = true;
                    testBtn.disabled = true;
                    const gen = ++aiTestGeneration;
                    const liveStrings = i18n?.strings || {};
                    testBtnLabelNode.textContent = liveStrings.ai?.testingBtn || "Testing…";
                    aiTestBannerState = null;
                    syncTestStatusUI();

                    try { aiTestAbortController?.abort?.(); } catch (_) {}
                    aiTestAbortController = pageAbortCtor ? new pageAbortCtor() : null;

                    let client = null;
                    try {
                        client = createAiClient();
                        const result = await client.testConnection({
                            configOverride: {
                                provider: providerSelect.value || "deepseek",
                                apiKey: apiKeyInput.value || "",
                                baseUrl: baseUrlInput.value || "",
                                model: modelInput.value || "",
                            },
                            signal: aiTestAbortController?.signal,
                        });
                        if (destroyed || gen !== aiTestGeneration) return;
                        const okMsg = (i18n?.strings?.ai?.testOk || "Connected ({model})").replace("{model}", result?.model || "");
                        aiTestBannerState = { ok: true, text: okMsg };
                        syncTestStatusUI();
                        showToast(okMsg, "success", 3800);
                    } catch (err) {
                        if (destroyed || gen !== aiTestGeneration) return;
                        const errText = typeof client?.formatErrorMessage === "function"
                            ? client.formatErrorMessage(err, i18n?.strings?.ai)
                            : (err?.message || "Error");
                        const failMsg = (i18n?.strings?.ai?.testFail || "Connection failed: {err}").replace("{err}", errText);
                        aiTestBannerState = { ok: false, text: failMsg };
                        syncTestStatusUI();
                        showToast(failMsg, "error", 5200);
                    } finally {
                        if (gen === aiTestGeneration) {
                            aiTesting = false;
                            if (!destroyed) {
                                testBtn.disabled = false;
                                testBtnLabelNode.textContent = i18n?.strings?.ai?.testBtn || "Test connection";
                            }
                        }
                    }
                },
            }, [icon("zap", 14), testBtnLabelNode]);

            const clearTestStatus = () => {
                aiTestGeneration += 1;
                try { aiTestAbortController?.abort?.(); } catch (_) {}
                aiTestAbortController = null;
                if (aiTesting) {
                    aiTesting = false;
                    testBtn.disabled = false;
                    testBtnLabelNode.textContent = i18n?.strings?.ai?.testBtn || "Test connection";
                }
                if (aiTestBannerState) {
                    aiTestBannerState = null;
                    syncTestStatusUI();
                }
            };

            const onServiceFieldEdited = (clearResult = true) => {
                if (clearResult) clearTestStatus();
                resetServiceBtn.disabled = isServiceAtDefault();
                syncAiBadges();
            };

            providerSelect.addEventListener("change", () => {
                writeStringPref("aiProvider", providerSelect.value);
                syncPlaceholders();
                onServiceFieldEdited();
            });
            baseUrlInput.addEventListener("input", () => {
                writeStringPref("aiBaseUrl", baseUrlInput.value);
                onServiceFieldEdited();
            });
            apiKeyInput.addEventListener("input", () => {
                writeStringPref("aiApiKey", apiKeyInput.value);
                onServiceFieldEdited();
            });
            modelInput.addEventListener("input", () => {
                writeStringPref("aiModel", modelInput.value);
                onServiceFieldEdited();
            });

            const providerRow = el("div", { id: providerRowId, className: "td-form-row", dataset: { prefProp: "aiProvider" } }, [
                el("div", {}, [
                    el("div", { id: `${providerRowId}-title`, className: "td-form-label", textContent: s.ai?.providerTitle || "AI 服务提供商" }),
                    el("div", { id: `${providerRowId}-details`, className: "td-form-desc", textContent: s.settingDescriptions?.aiProvider || "" }),
                ]),
                providerSelect,
            ]);
            providerRow._ttSyncFromPref = () => {
                const rawLive = readStringPref("aiProvider", "deepseek") || "deepseek";
                const live = Object.hasOwn(AI_PROVIDER_MAP, rawLive) ? rawLive : "deepseek";
                const changed = providerSelect.value !== live;
                if (changed) providerSelect.value = live;
                syncPlaceholders();
                onServiceFieldEdited(changed);
            };

            const baseUrlRow = el("div", { id: baseUrlRowId, className: "td-form-row", dataset: { prefProp: "aiBaseUrl" } }, [
                el("div", {}, [
                    el("label", { id: `${baseUrlRowId}-title`, className: "td-form-label", for: "tt-ai-base-url-input" }, [baseUrlTitleSpan]),
                    el("div", { id: `${baseUrlRowId}-details`, className: "td-form-desc", textContent: s.settingDescriptions?.aiBaseUrl || "" }),
                ]),
                baseUrlInput,
            ]);
            baseUrlRow._ttSyncFromPref = () => {
                const live = readStringPref("aiBaseUrl", "");
                let changed = false;
                if (document.activeElement !== baseUrlInput && baseUrlInput.value !== live) {
                    baseUrlInput.value = live;
                    baseUrlTitleSpan._ttSyncCopyState?.();
                    changed = true;
                }
                onServiceFieldEdited(changed);
            };

            const apiKeyRow = el("div", { id: apiKeyRowId, className: "td-form-row", dataset: { prefProp: "aiApiKey" } }, [
                el("div", {}, [
                    el("label", { id: `${apiKeyRowId}-title`, className: "td-form-label", for: "tt-ai-api-key-input" }, [apiKeyTitleSpan]),
                    el("div", { id: `${apiKeyRowId}-details`, className: "td-form-desc", textContent: s.settingDescriptions?.aiApiKey || "" }),
                ]),
                apiKeyInput,
            ]);
            apiKeyRow._ttSyncFromPref = () => {
                const live = readStringPref("aiApiKey", "");
                let changed = false;
                if (document.activeElement !== apiKeyInput && apiKeyInput.value !== live) {
                    apiKeyInput.value = live;
                    apiKeyTitleSpan._ttSyncCopyState?.();
                    changed = true;
                }
                onServiceFieldEdited(changed);
            };

            const modelRow = el("div", { id: modelRowId, className: "td-form-row", dataset: { prefProp: "aiModel" } }, [
                el("div", {}, [
                    el("label", { id: `${modelRowId}-title`, className: "td-form-label", for: "tt-ai-model-input" }, [modelTitleSpan]),
                    el("div", { id: `${modelRowId}-details`, className: "td-form-desc", textContent: s.settingDescriptions?.aiModel || "" }),
                ]),
                modelInput,
            ]);
            modelRow._ttSyncFromPref = () => {
                const live = readStringPref("aiModel", "");
                let changed = false;
                if (document.activeElement !== modelInput && modelInput.value !== live) {
                    modelInput.value = live;
                    modelTitleSpan._ttSyncCopyState?.();
                    changed = true;
                }
                onServiceFieldEdited(changed);
            };

            autoRenameRow = createSwitchRow({
                prefProp: "autoRenameTreeOnChange",
                title: s.ai?.autoRenameTitle || "当标签树内容变动超过 30% 时自动重命名",
                desc: s.settingDescriptions?.autoRenameTreeOnChange || s.ai?.autoRenameDesc || "",
                onAfterChange: () => onServiceFieldEdited(false),
            });

            const serviceCard = el("section", { className: "td-card-section", id: "tt-card-ai-service" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("sparkles", 18),
                        el("div", { className: "td-section-title", style: "margin-bottom: 0;" }, [
                            el("span", { textContent: s.ai?.heading || "AI 配置" }),
                            statusBadgeNode,
                        ]),
                    ]),
                    el("div", { className: "td-section-title-actions" }, [resetServiceBtn]),
                ]),
                providerRow,
                baseUrlRow,
                apiKeyRow,
                modelRow,
                autoRenameRow,
                el("div", { id: "tt-ai-test-bar", className: "tt-ai-test-bar" }, [testBtn, testStatusEl]),
            ]);

            const defaultPrompt = getDefaultAiPrompt();
            const storedPrompt = readStringPref("aiPrompt", "").replace(/\r\n?/g, "\n");
            const initialCustom = !isStoredAiPromptDefault(storedPrompt, defaultPrompt);
            const promptRowId = "tt-row-aiPrompt";

            const promptTextarea = el("textarea", {
                className: "td-textarea is-mono is-primary-prompt",
                rows: 10,
                value: initialCustom ? storedPrompt : defaultPrompt,
                "aria-labelledby": "tt-card-ai-prompt-title",
                "aria-describedby": `${promptRowId}-details`,
            });

            const promptResetBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-sm td-btn-secondary",
                disabled: !initialCustom,
                onClick: () => {
                    const def = getDefaultAiPrompt();
                    writeStringPref("aiPrompt", "");
                    promptTextarea.value = def;
                    promptResetBtn.disabled = true;
                    syncAiBadges();
                    showToast(ui.restoredToast, "success", 2400);
                },
            }, [icon("rotate-ccw", 13), s.ai?.promptReset || ui.resetSection]);

            const syncPromptFromEditor = (restoreIfBlank) => {
                const def = getDefaultAiPrompt();
                const norm = String(promptTextarea.value || "").replace(/\r\n?/g, "\n");
                const trimmed = norm.trim();
                const isDef = isStoredAiPromptDefault(trimmed, def);
                writeStringPref("aiPrompt", isDef ? "" : norm);
                promptResetBtn.disabled = isDef;
                if (restoreIfBlank && !trimmed && def) {
                    promptTextarea.value = def;
                }
                syncAiBadges();
            };

            promptTextarea.addEventListener("input", () => syncPromptFromEditor(false));
            promptTextarea.addEventListener("change", () => syncPromptFromEditor(true));
            promptTextarea.addEventListener("blur", () => syncPromptFromEditor(true));

            const promptRow = el("div", {
                id: promptRowId,
                className: "td-form-row is-column",
                dataset: { prefProp: "aiPrompt" },
            }, [
                el("div", { id: `${promptRowId}-details`, className: "td-form-desc tt-card-prompt-desc", textContent: s.settingDescriptions?.aiPrompt || "" }),
                promptTextarea,
            ]);
            promptRow._ttSyncFromPref = () => {
                const def = getDefaultAiPrompt();
                const stored = readStringPref("aiPrompt", "").replace(/\r\n?/g, "\n");
                const custom = !isStoredAiPromptDefault(stored, def);
                if (document.activeElement !== promptTextarea) {
                    const nextVal = custom ? stored : def;
                    if (promptTextarea.value !== nextVal) promptTextarea.value = nextVal;
                }
                promptResetBtn.disabled = !custom;
                syncAiBadges();
            };

            const promptCard = el("section", { className: "td-card-section", id: "tt-card-ai-prompt" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("file-text", 18),
                        el("div", { className: "td-section-title", style: "margin-bottom: 0;" }, [
                            el("span", { id: "tt-card-ai-prompt-title", textContent: ui.sideAiPrompt }),
                            promptBadgeNode,
                        ]),
                    ]),
                    el("div", { className: "td-section-title-actions" }, [promptResetBtn]),
                ]),
                promptRow,
            ]);

            syncAiBadges();
            activePaneMetaSync = () => {
                resetServiceBtn.disabled = isServiceAtDefault();
                syncAiBadges();
            };
            pane.append(serviceCard, promptCard);

            const sideItems = [
                { id: "service", label: ui.sideAiService },
                { id: "prompt", label: ui.sideAiPrompt },
            ];
            const navButtons = sideItems.map((item) =>
                createSubNavButton(item, activeSubByRoute.ai, () => {
                    activeSubByRoute.ai = item.id;
                    syncSubNavButtons(navButtons, item.id);
                    scrollToStackedCard(item.id);
                })
            );

            sidebar.appendChild(el("div", { className: "settings-nav-group" }, navButtons));
            return el("div", { className: "settings-split-wrapper" }, [sidebar, pane]);
        }

        // ---- 路由 4：快捷键（shortcuts: 树操作 + 历史切换 + 导航面板） ----

        function renderShortcutsRoute() {
            const s = i18n?.strings || {};
            const ui = getPageUiStrings(i18n?.locale);
            const pane = el("div", { className: "settings-main-pane" });
            const sidebar = el("aside", { className: "settings-nav-sidebar", role: "tablist" });

            const allDefs = getAllShortcutDefs();
            const rowRefreshers = [];
            let syncMasterResetBtn = () => {};

            const createRecorderRow = (def) => {
                const rowId = `tt-row-${def.prefProp}`;
                const recBtn = el("button", {
                    type: "button",
                    id: `tt-shortcut-btn-${def.actionId}`,
                    className: "tt-shortcut-recorder",
                    "aria-labelledby": `${rowId}-title`,
                    ...(def.desc ? { "aria-describedby": `${rowId}-details` } : {}),
                });

                const clearTitle = s.shortcuts?.clearTitle || "Clear shortcut";
                const resetTitle = s.shortcuts?.resetBtn || "Restore default";

                const clearBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-icon",
                    "aria-label": clearTitle,
                    "data-tooltip": clearTitle,
                }, [icon("eraser", 15)]);

                const resetBtn = el("button", {
                    type: "button",
                    className: "td-btn td-btn-icon",
                    "aria-label": resetTitle,
                    "data-tooltip": resetTitle,
                }, [icon("rotate-ccw", 15)]);

                const feedbackEl = el("div", { className: "tt-shortcut-feedback" });

                const setFeedback = (msg) => {
                    if (msg) {
                        feedbackEl.textContent = msg;
                        feedbackEl.setAttribute?.("data-visible", "1");
                    } else {
                        feedbackEl.textContent = "";
                        feedbackEl.removeAttribute?.("data-visible");
                    }
                };

                let recording = false;

                const refreshRow = () => {
                    const liveStrings = i18n?.strings || {};
                    const spec = readCanonicalShortcut(def);
                    if (!recording) {
                        const display = spec
                            ? (i18n?.shortcuts?.format?.(spec, { spaced: true }) || spec)
                            : (liveStrings.shortcuts?.recordPlaceholder || "Click to record");
                        recBtn.textContent = display;
                    }
                    if (!spec) {
                        recBtn.setAttribute?.("data-empty", "1");
                    } else {
                        recBtn.removeAttribute?.("data-empty");
                    }
                    clearBtn.disabled = !spec;
                    clearBtn.setAttribute?.("aria-disabled", !spec ? "true" : "false");
                    const atDefault = spec === (def.defaultSpec || "");
                    resetBtn.disabled = atDefault;
                    resetBtn.setAttribute?.("aria-disabled", atDefault ? "true" : "false");
                    syncMasterResetBtn();
                };

                const stopRecording = (keepFocus = true) => {
                    if (!recording) return;
                    recording = false;
                    recBtn.removeAttribute?.("data-recording");
                    setBrowserShortcutsPaused(false);
                    refreshRow();
                    if (!keepFocus) recBtn.blur?.();
                };
                recBtn._ttStopRecording = stopRecording;

                const startRecording = () => {
                    for (const other of pane.querySelectorAll?.('.tt-shortcut-recorder[data-recording="1"]') || []) {
                        if (other !== recBtn) other._ttStopRecording?.(false);
                    }
                    setFeedback("");
                    recording = true;
                    recBtn.setAttribute?.("data-recording", "1");
                    setBrowserShortcutsPaused(true);
                    recBtn.textContent = i18n?.strings?.shortcuts?.recordingPrompt || "Press shortcut…";
                };

                const findConflictTitle = (candidateSpec) => {
                    if (!candidateSpec) return "";
                    for (const otherDef of getAllShortcutDefs()) {
                        if (otherDef.prefProp === def.prefProp) continue;
                        const otherSpec = readCanonicalShortcut(otherDef);
                        if (otherSpec && otherSpec === candidateSpec) {
                            return otherDef.title;
                        }
                    }
                    return "";
                };

                const commitValue = (nextSpec) => {
                    const liveStrings = i18n?.strings || {};
                    if (nextSpec) {
                        const conflict = findConflictTitle(nextSpec);
                        if (conflict) {
                            const tpl = liveStrings.shortcuts?.conflictFmt || "Already assigned to “{action}”";
                            setFeedback(tpl.replace("{action}", conflict));
                            return false;
                        }
                    }
                    setFeedback("");
                    writeStringPref(def.prefProp, nextSpec);
                    for (const fn of rowRefreshers) fn();
                    return true;
                };

                recBtn.addEventListener("click", () => {
                    if (recording) stopRecording(true);
                    else startRecording();
                });

                recBtn.addEventListener("keydown", (ev) => {
                    if (!recording) {
                        if (ev.key === "Enter" || ev.key === " ") {
                            ev.preventDefault?.();
                            ev.stopPropagation?.();
                            startRecording();
                        } else if (ev.key === "Backspace" || ev.key === "Delete") {
                            ev.preventDefault?.();
                            ev.stopPropagation?.();
                            commitValue("");
                        }
                        return;
                    }
                    ev.preventDefault?.();
                    ev.stopPropagation?.();
                    const res = i18n?.shortcuts?.fromKeyEvent?.(ev);
                    if (!res) return;
                    if (res.pending) {
                        recBtn.textContent = res.preview
                            ? `${res.preview} + ...`
                            : (i18n?.strings?.shortcuts?.recordingPrompt || "Press shortcut…");
                        return;
                    }
                    if (res.cancel) {
                        setFeedback("");
                        stopRecording(true);
                        return;
                    }
                    if (res.clear) {
                        stopRecording(true);
                        commitValue("");
                        return;
                    }
                    if (res.invalid) {
                        setFeedback(
                            i18n?.strings?.shortcuts?.[res.invalid] ||
                            i18n?.strings?.shortcuts?.needModifier ||
                            "Include Ctrl, Alt, Shift, or Meta"
                        );
                        return;
                    }
                    if (res.ok && commitValue(res.spec)) {
                        stopRecording(true);
                    }
                });

                recBtn.addEventListener("keyup", (ev) => {
                    if (!recording) return;
                    const res = i18n?.shortcuts?.fromKeyEvent?.({
                        key: "Control",
                        ctrlKey: !!ev.ctrlKey,
                        altKey: !!ev.altKey,
                        shiftKey: !!ev.shiftKey,
                        metaKey: !!ev.metaKey,
                    });
                    recBtn.textContent = res?.preview
                        ? `${res.preview} + ...`
                        : (i18n?.strings?.shortcuts?.recordingPrompt || "Press shortcut…");
                });

                recBtn.addEventListener("blur", () => {
                    if (recording) stopRecording(false);
                });

                clearBtn.addEventListener("click", () => {
                    if (clearBtn.disabled) return;
                    stopRecording(false);
                    commitValue("");
                });

                resetBtn.addEventListener("click", () => {
                    if (resetBtn.disabled) return;
                    stopRecording(false);
                    commitValue(def.defaultSpec || "");
                });

                const row = el("div", {
                    id: rowId,
                    className: "td-form-row is-shortcut-row",
                    dataset: { prefProp: def.prefProp },
                }, [
                    el("div", {}, [
                        el("div", { id: `${rowId}-title`, className: "td-form-label", textContent: def.title }),
                        def.desc ? el("div", { id: `${rowId}-details`, className: "td-form-desc", textContent: def.desc }) : null,
                    ]),
                    el("div", { className: "tt-shortcut-controls" }, [recBtn, clearBtn, resetBtn]),
                    feedbackEl,
                ]);
                row._ttSyncFromPref = refreshRow;
                rowRefreshers.push(refreshRow);
                refreshRow();
                return row;
            };

            const treeDefs = allDefs.filter((d) => d.group === "tree-keys");
            const historyDefs = allDefs.filter((d) => d.group === "history-keys");
            const navigatorDefs = allDefs.filter((d) => d.group === "navigator-keys");

            const areAllShortcutsDefault = () =>
                allDefs.every((d) => readCanonicalShortcut(d) === (d.defaultSpec || ""));

            const masterResetBtn = el("button", {
                type: "button",
                className: "td-btn td-btn-sm td-btn-secondary",
                disabled: true,
                onClick: () => {
                    stopActiveShortcutRecordings();
                    for (const d of allDefs) writeStringPref(d.prefProp, d.defaultSpec || "");
                    for (const fn of rowRefreshers) fn();
                    syncMasterResetBtn();
                    showToast(ui.restoredToast, "success", 2400);
                },
            }, [icon("rotate-ccw", 13), ui.resetAllShortcuts]);

            syncMasterResetBtn = () => {
                masterResetBtn.disabled = areAllShortcutsDefault();
            };

            const treeRows = treeDefs.map(createRecorderRow);
            const historyRows = historyDefs.map(createRecorderRow);
            const navigatorRows = navigatorDefs.map(createRecorderRow);
            syncMasterResetBtn();
            activePaneMetaSync = syncMasterResetBtn;

            const treeCard = el("section", { className: "td-card-section", id: "tt-card-shortcuts-tree" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("keyboard", 18),
                        el("span", { textContent: ui.sideTreeKeys }),
                    ]),
                    el("div", { className: "td-section-title-actions" }, [masterResetBtn]),
                ]),
                ...treeRows,
            ]);

            const historyCard = el("section", { className: "td-card-section", id: "tt-card-shortcuts-history" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        icon("arrow-up-down", 18),
                        el("span", { textContent: ui.sideHistoryKeys }),
                    ]),
                ]),
                ...historyRows,
            ]);

            const navKeyIcon = icon("panel-left", 18);
            if (isBrowserRightSideTabs() && navKeyIcon?.style) {
                navKeyIcon.style.transform = "scaleX(-1)";
            }

            const navigatorCard = el("section", { className: "td-card-section", id: "tt-card-shortcuts-navigator" }, [
                el("div", { className: "td-section-title-wrap" }, [
                    el("div", { className: "td-section-title-main" }, [
                        navKeyIcon,
                        el("span", { textContent: ui.sideNavigator }),
                    ]),
                ]),
                ...navigatorRows,
            ]);

            pane.append(treeCard, historyCard, navigatorCard);

            const sideItems = [
                { id: "tree-keys", label: ui.sideTreeKeys },
                { id: "history-keys", label: ui.sideHistoryKeys },
                { id: "navigator-keys", label: ui.sideNavigator },
            ];
            const navButtons = sideItems.map((item) =>
                createSubNavButton(item, activeSubByRoute.shortcuts, () => {
                    activeSubByRoute.shortcuts = item.id;
                    syncSubNavButtons(navButtons, item.id);
                    scrollToStackedCard(item.id);
                })
            );

            sidebar.appendChild(el("div", { className: "settings-nav-group" }, navButtons));
            return el("div", { className: "settings-split-wrapper" }, [sidebar, pane]);
        }

        function renderActiveRoute() {
            const mount = document?.getElementById?.("tt-main-content");
            if (!mount) return;
            activePaneMetaSync = null;
            i18n?.refresh?.();
            syncHeaderChrome();
            mount.textContent = "";
            if (activeRoute === "panels") {
                mount.appendChild(renderPanelsRoute());
            } else if (activeRoute === "ai") {
                mount.appendChild(renderAiRoute());
            } else if (activeRoute === "shortcuts") {
                mount.appendChild(renderShortcutsRoute());
            } else {
                mount.appendChild(renderGeneralRoute());
            }
        }

        // ---- 外部 Pref 变更实时同步 ----

        function syncMountedControlsFromPrefs() {
            if (destroyed) return;
            applyThemeMode();
            syncThemeToggleBtn();
            const mount = document?.getElementById?.("tt-main-content");
            if (!mount) return;
            const rows = mount.querySelectorAll?.("[data-pref-prop]") || [];
            for (const row of rows) {
                row._ttSyncFromPref?.();
            }
            activePaneMetaSync?.();
        }

        function scheduleExternalPrefSync() {
            if (destroyed || prefSyncScheduled) return;
            prefSyncScheduled = true;
            const schedule = window?.queueMicrotask || globalThis.queueMicrotask || ((fn) => setTimeout(fn, 0));
            schedule(() => {
                prefSyncScheduled = false;
                if (!destroyed) syncMountedControlsFromPrefs();
            });
        }

        // ---- 悬浮提示、顶栏操作按钮绑定与非编辑区右键策略 ----

        function initTooltips() {
            const body = document?.body;
            if (!body || typeof body.appendChild !== "function") return;
            const popup = el("div", { className: "td-tooltip-popup" }, [
                el("div", { className: "td-tooltip-inner" }),
            ]);
            body.appendChild(popup);
            const inner = popup.children[0];
            let activeTarget = null;

            const showTip = (target) => {
                if (target === activeTarget) return;
                const text = target?.getAttribute?.("data-tooltip");
                if (!text || typeof target.getBoundingClientRect !== "function") return;
                activeTarget = target;
                inner.textContent = text;
                popup.classList?.add?.("show");
                const rect = target.getBoundingClientRect();
                const popRect = popup.getBoundingClientRect();
                const vw = window?.innerWidth || 1280;
                const left = Math.max(8, Math.min(vw - popRect.width - 8, rect.left + rect.width / 2 - popRect.width / 2));
                const top = rect.bottom + 8;
                popup.style.left = `${Math.round(left)}px`;
                popup.style.top = `${Math.round(top)}px`;
            };

            const hideTip = () => {
                if (!activeTarget) return;
                activeTarget = null;
                popup.classList?.remove?.("show");
            };
            hideActiveTooltip = hideTip;

            const onMouseOver = (e) => {
                const target = e.target?.closest?.("[data-tooltip]");
                if (target) showTip(target);
                else if (activeTarget) hideTip();
            };
            const onMouseOut = (e) => {
                if (activeTarget && !activeTarget.contains?.(e.relatedTarget)) hideTip();
            };

            document?.addEventListener?.("mouseover", onMouseOver);
            document?.addEventListener?.("mouseout", onMouseOut);
            document?.addEventListener?.("click", hideTip, true);
            window?.addEventListener?.("scroll", hideTip, { passive: true });

            lifecycleCleanups.push(() => {
                hideActiveTooltip = () => {};
                try { document?.removeEventListener?.("mouseover", onMouseOver); } catch (_) {}
                try { document?.removeEventListener?.("mouseout", onMouseOut); } catch (_) {}
                try { document?.removeEventListener?.("click", hideTip, true); } catch (_) {}
                try { window?.removeEventListener?.("scroll", hideTip, { passive: true }); } catch (_) {}
                try { popup.remove?.(); } catch (_) {}
            });
        }

        function bindHeaderUtilityControls() {
            const themeBtn = document?.getElementById?.("tt-header-theme-toggle-btn");
            if (themeBtn) {
                const onThemeClick = () => {
                    hideActiveTooltip();
                    const currentType = readThemeType();
                    const nextTheme = currentType === "dark" ? "light" : currentType === "light" ? "auto" : "dark";
                    writeStringPref("themeType", nextTheme);
                    applyThemeMode(nextTheme);
                    syncThemeToggleBtn();
                    const ui = getPageUiStrings(i18n?.locale);
                    const nextLabel =
                        nextTheme === "dark"
                            ? ui.themeDark
                            : nextTheme === "light"
                              ? ui.themeLight
                              : ui.themeAuto;
                    showToast(ui.themeCurrentFmt.replace("{theme}", nextLabel), "info", 2400, "sun-moon");
                };
                themeBtn.addEventListener?.("click", onThemeClick);
                lifecycleCleanups.push(() => {
                    try { themeBtn.removeEventListener?.("click", onThemeClick); } catch (_) {}
                });
            }

            const localeBtn = document?.getElementById?.("tt-header-locale-btn");
            const localeMenu = document?.getElementById?.("tt-header-locale-menu");
            if (localeBtn && localeMenu) {
                const onLocaleBtnClick = (e) => {
                    e?.stopPropagation?.();
                    hideActiveTooltip();
                    const willShow = !localeMenu.classList?.contains?.("show");
                    if (willShow) {
                        localeBtn.setAttribute?.("aria-expanded", "true");
                        positionDropdownToAnchor(localeMenu, localeBtn);
                    } else {
                        closeLocaleMenu();
                    }
                };
                const onDocClick = (e) => {
                    if (!e?.target?.closest?.("#tt-locale-dropdown-container")) {
                        closeLocaleMenu();
                    }
                };
                const onKeyDown = (e) => {
                    if (e?.key === "Escape") closeLocaleMenu();
                };
                const onResize = () => closeLocaleMenu(true);

                localeBtn.addEventListener?.("click", onLocaleBtnClick);
                document?.addEventListener?.("click", onDocClick);
                document?.addEventListener?.("keydown", onKeyDown);
                window?.addEventListener?.("resize", onResize);

                lifecycleCleanups.push(() => {
                    closeLocaleMenu(true);
                    try { localeBtn.removeEventListener?.("click", onLocaleBtnClick); } catch (_) {}
                    try { document?.removeEventListener?.("click", onDocClick); } catch (_) {}
                    try { document?.removeEventListener?.("keydown", onKeyDown); } catch (_) {}
                    try { window?.removeEventListener?.("resize", onResize); } catch (_) {}
                });
            }
        }

        function installContextMenuPolicy() {
            const TEXT_TYPES = new Set(["", "text", "url", "search", "email", "password", "tel", "number"]);
            const onContextMenu = (e) => {
                const elem = e?.target?.closest?.("input, textarea, [contenteditable]");
                if (elem) {
                    const tag = String(elem.tagName || "").toUpperCase();
                    if (tag === "TEXTAREA") return;
                    if (tag === "INPUT") {
                        const type = String(elem.getAttribute?.("type") ?? elem.type ?? "text").toLowerCase().trim();
                        if (TEXT_TYPES.has(type)) return;
                    } else if (String(elem.getAttribute?.("contenteditable") ?? "").toLowerCase() !== "false") {
                        return;
                    }
                }
                const sel = window?.getSelection?.();
                if (sel && !sel.isCollapsed && String(sel.toString?.() || "").trim()) return;
                e?.preventDefault?.();
            };
            document?.addEventListener?.("contextmenu", onContextMenu);
            lifecycleCleanups.push(() => {
                try { document?.removeEventListener?.("contextmenu", onContextMenu); } catch (_) {}
            });
        }

        function bindEventsAndObservers() {
            initTooltips();
            bindHeaderUtilityControls();
            installContextMenuPolicy();

            const navBtns = Array.from(document?.querySelectorAll?.(".navbar-menu-item[data-route]") || []);
            for (const btn of navBtns) {
                const onClick = () => {
                    const r = btn.getAttribute("data-route");
                    if (r) setRoute(r);
                };
                btn.addEventListener?.("click", onClick);
                lifecycleCleanups.push(() => {
                    try { btn.removeEventListener?.("click", onClick); } catch (_) {}
                });
            }

            const onHashChange = () => {
                if (!destroyed) {
                    setRoute(window?.location?.hash || "", { silentHash: true });
                }
            };
            window?.addEventListener?.("hashchange", onHashChange);
            lifecycleCleanups.push(() => {
                try { window?.removeEventListener?.("hashchange", onHashChange); } catch (_) {}
            });

            const mql = window?.matchMedia?.("(prefers-color-scheme: dark)");
            if (mql?.addEventListener) {
                const onSystemThemeChange = () => {
                    if (!destroyed && readThemeType() === "auto") {
                        applyThemeMode("auto");
                    }
                };
                mql.addEventListener("change", onSystemThemeChange);
                lifecycleCleanups.push(() => {
                    try { mql.removeEventListener("change", onSystemThemeChange); } catch (_) {}
                });
            }

            const prefObserver = {
                observe(_subject, topic, data) {
                    if (destroyed || topic !== "nsPref:changed") return;
                    const key = String(data || "");
                    if (key === "intl.locale.requested" || (key === `${PREF_BRANCH}language` && selfWritingDepth === 0)) {
                        renderActiveRoute();
                        return;
                    }
                    if (key.startsWith(PREF_BRANCH) && selfWritingDepth === 0) {
                        scheduleExternalPrefSync();
                    }
                },
            };
            const appLocaleObserver = {
                observe() {
                    if (!destroyed) renderActiveRoute();
                },
            };

            try { ServicesSvc?.prefs?.addObserver?.(PREF_BRANCH, prefObserver); } catch (_) {}
            try { ServicesSvc?.prefs?.addObserver?.("intl.locale.requested", prefObserver); } catch (_) {}
            try { ServicesSvc?.obs?.addObserver?.(appLocaleObserver, "intl:app-locales-changed"); } catch (_) {}

            lifecycleCleanups.push(() => {
                try { ServicesSvc?.prefs?.removeObserver?.(PREF_BRANCH, prefObserver); } catch (_) {}
                try { ServicesSvc?.prefs?.removeObserver?.("intl.locale.requested", prefObserver); } catch (_) {}
                try { ServicesSvc?.obs?.removeObserver?.(appLocaleObserver, "intl:app-locales-changed"); } catch (_) {}
            });

            const onUnload = () => destroy();
            window?.addEventListener?.("pagehide", onUnload, { once: true });
            window?.addEventListener?.("unload", onUnload, { once: true });
            lifecycleCleanups.push(() => {
                try { window?.removeEventListener?.("pagehide", onUnload); } catch (_) {}
                try { window?.removeEventListener?.("unload", onUnload); } catch (_) {}
            });
        }

        function init() {
            if (destroyed) return;
            applyThemeMode();
            bindEventsAndObservers();
            renderActiveRoute();
        }

        function destroy() {
            if (destroyed) return;
            destroyed = true;
            stopActiveShortcutRecordings();
            try { routeSlideCleanup?.(); } catch (_) {}
            routeSlideCleanup = null;
            try { aiTestAbortController?.abort?.(); } catch (_) {}
            aiTestAbortController = null;
            if (toastTimer) {
                clearTimeout(toastTimer);
                toastTimer = null;
            }
            if (toastFadeTimer) {
                clearTimeout(toastFadeTimer);
                toastFadeTimer = null;
            }
            while (lifecycleCleanups.length > 0) {
                const fn = lifecycleCleanups.pop();
                try { fn(); } catch (_) {}
            }
        }

        function prepareUninstall() {
            destroy();
            try {
                window?.localStorage?.removeItem?.(THEME_STORAGE_KEY);
            } catch (_) {}
            try {
                delete window.__tabsTreeSettingsApp;
            } catch (_) {}
        }

        return Object.freeze({
            init,
            destroy,
            prepareUninstall,
            setRoute,
            refresh: renderActiveRoute,
        });
    }

    globalThis.__tabsTreeSettingsFactory = createSettingsApp;

    function bootStandalonePage() {
        const rt = resolveChromeRuntime(window);
        ensureHostTabFavicon(window, rt.topWin);
        if (!rt.Services?.scriptloader) return;

        const i18n = loadSubmoduleFromChrome(rt.Services, window, "i18n.js", {
            Services: rt.Services,
        });

        let cachedAiClient = null;
        const createAiClient = () => {
            if (cachedAiClient) return cachedAiClient;
            const netWin =
                rt.topWin ||
                rt.Services.wm?.getMostRecentWindow?.("navigator:browser") ||
                rt.Services.appShell?.hiddenDOMWindow ||
                window;
            cachedAiClient = loadSubmoduleFromChrome(rt.Services, window, "ai.js", {
                Services: rt.Services,
                i18n,
                fetch: (netWin.fetch || window.fetch)?.bind(netWin.fetch ? netWin : window),
                AbortController: netWin.AbortController || window.AbortController,
            });
            return cachedAiClient;
        };

        const app = createSettingsApp({
            Services: rt.Services,
            i18n,
            createAiClient,
            window,
            document,
        });
        window.__tabsTreeSettingsApp = app;
        app.init();
    }

    if (typeof document !== "undefined" && document.getElementById?.("tt-main-content")) {
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", bootStandalonePage, { once: true });
        } else {
            bootStandalonePage();
        }
    }
})();
