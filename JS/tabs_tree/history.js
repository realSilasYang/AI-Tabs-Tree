/**
 * Tabs_Tree 标签页选中顺序历史（上一/下一选中标签跳转、工具栏与导航栏按钮、历史右键列表）
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 加载，不作为独立脚本暴露。
 */
(() => {
    "use strict";

    function createBaseToolbarHistoryButton(doc, widgetId, tooltipId) {
        const btn = doc.createXULElement("toolbarbutton");
        btn.id = widgetId;
        btn.className =
            "toolbarbutton-1 chromeclass-toolbar-additional tt-tab-history-toolbarbutton";
        btn.setAttribute("removable", "true");
        btn.setAttribute("overflows", "false");
        btn.setAttribute("context", "");
        btn.setAttribute("tooltip", tooltipId);
        btn.setAttribute("disabled", "true");
        return btn;
    }

    function makeHistoryWidgetOnBuild(direction, widgetId, tooltipId) {
        return (doc) => {
            try {
                const built = doc?.defaultView?.gTabsTree?.buildToolbarHistoryButton?.(doc, direction);
                if (built) {
                    return built;
                }
            } catch (_) {}
            return createBaseToolbarHistoryButton(doc, widgetId, tooltipId);
        };
    }

    globalThis.__tabsTreeModFactory = ({ C, Services, document, window, gBrowser, SessionStore }) => {
        const {
            ATTR,
            isOptEnabled,
            i18n,
            SHORTCUTS,
            HISTORY_WINDOW_STORE_KEY,
            HISTORY_TAB_ID_STORE_KEY,
        } = C;

        const TAB_BACK_WIDGET_ID = "tt-tab-back-button";
        const TAB_FORWARD_WIDGET_ID = "tt-tab-forward-button";
        const TAB_BACK_TOOLTIP_ID = "tt-tab-back-tooltip";
        const TAB_FORWARD_TOOLTIP_ID = "tt-tab-forward-tooltip";
        const TAB_HISTORY_MENU_ID = "tt-tab-history-menu";
        const TOOLBAR_BACK_PREF = "toolbarShowTabBack";
        const TOOLBAR_FORWARD_PREF = "toolbarShowTabForward";
        const MAX_HISTORY_ENTRIES = 200;
        const MAX_HISTORY_MENU_ITEMS = 200;
        const HOLD_OPEN_DELAY_MS = 450;
        const PULL_OPEN_DELTA_PX = 6;

        function getCustomizableUI() {
            if (window.CustomizableUI) {
                return window.CustomizableUI;
            }
            try {
                return globalThis.ChromeUtils?.importESModule?.(
                    "resource:///modules/CustomizableUI.sys.mjs"
                )?.CustomizableUI ?? null;
            } catch (_) {
                return null;
            }
        }

        function readUiCustSeenSet(ServicesRef) {
            try {
                const raw = ServicesRef?.prefs?.getStringPref?.("browser.uiCustomization.state", "");
                if (!raw) {
                    return new Set();
                }
                const parsed = JSON.parse(raw);
                return new Set(Array.isArray(parsed?.seen) ? parsed.seen : []);
            } catch (_) {
                return new Set();
            }
        }

        function safeUrlForCss(raw) {
            if (!raw || typeof raw !== "string") {
                return "";
            }
            return raw.replace(/["\\\n\r\f]/g, (ch) => encodeURIComponent(ch));
        }

        function tabUri(tab) {
            if (tab?.hasAttribute?.(ATTR.virtualGroup)) {
                return "";
            }
            try {
                const spec = tab?.linkedBrowser?.currentURI?.spec || "";
                if (spec) {
                    return spec;
                }
            } catch (_) {}
            return "";
        }

        function tabDisplayLabel(tab) {
            const raw = (
                tab?.zenStaticLabel ||
                tab?.getAttribute?.("zen-static-label") ||
                tab?.label ||
                tab?.getAttribute?.("label") ||
                ""
            ).trim();
            if (raw) {
                return raw;
            }
            if (tab?.hasAttribute?.(ATTR.virtualGroup)) {
                return i18n?.strings?.virtualGroup?.defaultName || "新分支";
            }
            const uri = tabUri(tab);
            return uri || "Tab";
        }

        function tabMenuIconValue(tab, uri) {
            const rawImg =
                tab?.zenStaticIcon ||
                tab?.image ||
                tab?.getAttribute?.("image") ||
                (tab?.hasAttribute?.(ATTR.virtualGroup) ? C.VIRTUAL_GROUP_ICON || "" : "");
            if (
                rawImg &&
                (rawImg.startsWith("data:") ||
                    rawImg.startsWith("chrome:") ||
                    rawImg.startsWith("moz-extension:"))
            ) {
                return `url("${safeUrlForCss(rawImg)}")`;
            }
            if (uri && !uri.startsWith("data:") && !uri.startsWith("about:blank")) {
                return `url("page-icon:${safeUrlForCss(uri)}")`;
            }
            if (rawImg) {
                return `url("${safeUrlForCss(rawImg)}")`;
            }
            return "";
        }

        /** 按激活顺序维护当前窗口标签页跳转栈，并在标签关闭或重连时无损整理游标。 */
        class TabSelectionHistory {
            #entries = [];
            #cursor = -1;
            #pendingJumpTabs = new Map();
            #focusTab;
            #onChange;
            #maxEntries;

            constructor({ focusTab, onChange, maxEntries = MAX_HISTORY_ENTRIES } = {}) {
                this.#focusTab = typeof focusTab === "function" ? focusTab : null;
                this.#onChange = typeof onChange === "function" ? onChange : null;
                this.#maxEntries = Math.max(2, Number(maxEntries) || MAX_HISTORY_ENTRIES);
            }

            #isLiveTab(tab, closingTab = null) {
                if (
                    !tab ||
                    tab === closingTab ||
                    tab.closing ||
                    !tab.isConnected ||
                    tab.hasAttribute?.("zen-empty-tab")
                ) {
                    return false;
                }
                if (typeof gBrowser?.isTab === "function" && !gBrowser.isTab(tab)) {
                    return false;
                }
                return true;
            }

            #deletePendingJumpTab(tab) {
                const timer = this.#pendingJumpTabs.get(tab);
                if (timer !== undefined) {
                    if (timer) {
                        clearTimeout(timer);
                    }
                    this.#pendingJumpTabs.delete(tab);
                }
            }

            #clearPendingJump() {
                for (const timer of this.#pendingJumpTabs.values()) {
                    if (timer) {
                        clearTimeout(timer);
                    }
                }
                this.#pendingJumpTabs.clear();
            }

            #prune(closingTab = null) {
                const next = [];
                let nextCursor = -1;
                for (let i = 0; i < this.#entries.length; i++) {
                    const t = this.#entries[i];
                    if (!this.#isLiveTab(t, closingTab)) {
                        continue;
                    }
                    if (next.length && next[next.length - 1] === t) {
                        if (i === this.#cursor) {
                            nextCursor = next.length - 1;
                        }
                        continue;
                    }
                    next.push(t);
                    if (i <= this.#cursor) {
                        nextCursor = next.length - 1;
                    }
                }
                if (next.length && nextCursor < 0) {
                    nextCursor = 0;
                }
                const changed =
                    next.length !== this.#entries.length ||
                    nextCursor !== this.#cursor ||
                    next.some((t, idx) => t !== this.#entries[idx]);
                this.#entries = next;
                this.#cursor = next.length ? nextCursor : -1;
                return changed;
            }

            get length() {
                this.#prune();
                return this.#entries.length;
            }

            canGoBack() {
                this.#prune();
                return this.#cursor > 0;
            }

            /**
             * 获取当前游标之前的“上一个访问过的标签页”（只读查询，不移动历史游标）：
             * 自动跳过已失效或正在同批关闭（closingTab / closingSet）的标签页。
             */
            getPreviousTab(closingTab = null, closingSet = null) {
                this.#prune();
                if (this.#cursor <= 0 || !this.#entries.length) {
                    return null;
                }
                let startIdx = this.#cursor - 1;
                if (closingTab && this.#entries[this.#cursor] !== closingTab) {
                    const foundIdx = this.#entries.lastIndexOf(closingTab, this.#cursor);
                    if (foundIdx >= 0) {
                        startIdx = foundIdx - 1;
                    }
                }
                for (let i = startIdx; i >= 0; i--) {
                    const candidate = this.#entries[i];
                    if (!this.#isLiveTab(candidate, closingTab)) {
                        continue;
                    }
                    if (closingSet?.has?.(candidate)) {
                        continue;
                    }
                    return candidate;
                }
                return null;
            }

            canGoForward() {
                this.#prune();
                return this.#cursor >= 0 && this.#cursor < this.#entries.length - 1;
            }

            canShowMenu() {
                this.#prune();
                return this.#entries.length > 1;
            }

            recordSelection(tab) {
                if (!this.#isLiveTab(tab)) {
                    if (this.#prune()) {
                        this.#onChange?.();
                    }
                    return false;
                }
                this.#prune();
                if (this.#pendingJumpTabs.has(tab)) {
                    this.#deletePendingJumpTab(tab);
                    this.#onChange?.();
                    return false;
                }
                this.#clearPendingJump();
                if (this.#cursor >= 0 && this.#entries[this.#cursor] === tab) {
                    this.#onChange?.();
                    return false;
                }
                this.#entries.length = Math.max(0, this.#cursor + 1);
                this.#entries.push(tab);
                if (this.#entries.length > this.#maxEntries) {
                    const drop = this.#entries.length - this.#maxEntries;
                    this.#entries.splice(0, drop);
                }
                this.#cursor = this.#entries.length - 1;
                this.#onChange?.();
                return true;
            }

            handleTabClose(tab) {
                this.#deletePendingJumpTab(tab);
                if (this.#prune(tab)) {
                    this.#onChange?.();
                }
            }

            async goBack() {
                if (!this.canGoBack()) {
                    return false;
                }
                return this.goToIndex(this.#cursor - 1);
            }

            async goForward() {
                if (!this.canGoForward()) {
                    return false;
                }
                return this.goToIndex(this.#cursor + 1);
            }

            async goToIndex(index) {
                this.#prune();
                if (index < 0 || index >= this.#entries.length) {
                    this.#onChange?.();
                    return false;
                }
                const targetTab = this.#entries[index];
                if (!this.#isLiveTab(targetTab)) {
                    this.#onChange?.();
                    return false;
                }
                const sameEntry = index === this.#cursor;
                this.#cursor = index;
                if (!sameEntry) {
                    this.#deletePendingJumpTab(targetTab);
                    const timer = setTimeout(() => {
                        this.#deletePendingJumpTab(targetTab);
                    }, 1500);
                    this.#pendingJumpTabs.set(targetTab, timer);
                }
                this.#onChange?.();
                await Promise.resolve(this.#focusTab?.(targetTab));
                if (!sameEntry && this.#pendingJumpTabs.has(targetTab) && gBrowser?.selectedTab === targetTab) {
                    this.#deletePendingJumpTab(targetTab);
                }
                return true;
            }

            getMenuEntries(maxItems = MAX_HISTORY_MENU_ITEMS) {
                this.#prune();
                const count = this.#entries.length;
                if (count <= 1) {
                    return [];
                }
                const cursor = this.#cursor;
                const half = Math.floor(maxItems / 2);
                let start = Math.max(cursor - half, 0);
                const end = Math.min(start === 0 ? maxItems : cursor + half + 1, count);
                if (end === count) {
                    start = Math.max(count - maxItems, 0);
                }
                const items = [];
                for (let j = end - 1; j >= start; j--) {
                    const tab = this.#entries[j];
                    const uri = tabUri(tab);
                    items.push({
                        index: j,
                        tab,
                        label: tabDisplayLabel(tab),
                        uri,
                        iconCss: tabMenuIconValue(tab, uri),
                        direction: j < cursor ? "back" : j > cursor ? "forward" : "current",
                        selected: j === cursor,
                    });
                }
                return items;
            }

            getState() {
                this.#prune();
                return {
                    entries: [...this.#entries],
                    cursor: this.#cursor,
                };
            }

            restoreEntries(tabs, cursor = -1) {
                this.#clearPendingJump();
                this.#entries = Array.isArray(tabs) ? [...tabs] : [];
                this.#cursor = Number.isInteger(cursor) ? cursor : this.#entries.length - 1;
                if (this.#entries.length > this.#maxEntries) {
                    const drop = this.#entries.length - this.#maxEntries;
                    this.#entries.splice(0, drop);
                    this.#cursor = Math.max(0, this.#cursor - drop);
                }
                this.#prune();
                this.#onChange?.();
                return this.#entries.length > 0;
            }

            reset() {
                this.#clearPendingJump();
                this.#entries = [];
                this.#cursor = -1;
            }
        }

        function createTabHistoryFeature(ctrl) {
            let destroyed = false;
            let unloading = false;
            let suppressPersist = false;
            let lastPersistedJson = "";
            let pendingRestoreSnapshot = null;
            let hasUserModifiedHistory = false;
            let idSeq = 0;
            const idPrefix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-`;
            const tabHistoryIds = new WeakMap();
            const toolbarButtons = new Map();
            const navButtonEntries = [];

            const getSessionStore = () => SessionStore || window?.SessionStore || null;
            const isTearingDown = () => destroyed || unloading || Boolean(window?.closed);

            const getAllWindowTabs = () => {
                const seen = new Set();
                const out = [];
                for (const list of [gBrowser?.tabs, window?.gZenWorkspaces?.allStoredTabs]) {
                    if (!list) {
                        continue;
                    }
                    for (const t of list) {
                        if (
                            !t ||
                            seen.has(t) ||
                            t.closing ||
                            !t.isConnected ||
                            t.hasAttribute?.("zen-empty-tab")
                        ) {
                            continue;
                        }
                        seen.add(t);
                        out.push(t);
                    }
                }
                return out;
            };

            const findLiveTabOwner = (id, ignoreTab = null) => {
                if (!id) {
                    return null;
                }
                const ss = getSessionStore();
                for (const t of getAllWindowTabs()) {
                    if (t === ignoreTab) {
                        continue;
                    }
                    let tid = tabHistoryIds.get(t);
                    if (!tid && ss) {
                        try {
                            tid = String(
                                ss.getCustomTabValue?.(t, HISTORY_TAB_ID_STORE_KEY) || ""
                            ).trim();
                        } catch (_) {}
                    }
                    if (tid === id) {
                        if (!tabHistoryIds.has(t)) {
                            tabHistoryIds.set(t, tid);
                        }
                        return t;
                    }
                }
                return null;
            };

            const readStoredTabHistoryId = (tab) => {
                if (!tab) {
                    return "";
                }
                const cached = tabHistoryIds.get(tab);
                if (cached) {
                    return cached;
                }
                const ss = getSessionStore();
                let raw = "";
                try {
                    raw = String(ss?.getCustomTabValue?.(tab, HISTORY_TAB_ID_STORE_KEY) || "").trim();
                } catch (_) {}
                if (!raw || findLiveTabOwner(raw, tab)) {
                    return "";
                }
                tabHistoryIds.set(tab, raw);
                return raw;
            };

            const ensureTabHistoryId = (tab) => {
                const existing = readStoredTabHistoryId(tab);
                if (existing) {
                    return existing;
                }
                const ss = getSessionStore();
                let nextId = "";
                do {
                    nextId = `${idPrefix}${(++idSeq).toString(36)}`;
                } while (findLiveTabOwner(nextId, tab));
                tabHistoryIds.set(tab, nextId);
                try {
                    ss?.setCustomTabValue?.(tab, HISTORY_TAB_ID_STORE_KEY, nextId);
                } catch (_) {}
                return nextId;
            };

            const parseSessionSnapshot = (raw) => {
                if (!raw || typeof raw !== "string") {
                    return null;
                }
                try {
                    const parsed = JSON.parse(raw);
                    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.entries)) {
                        return null;
                    }
                    const entries = parsed.entries
                        .map((id) => (typeof id === "string" ? id.trim() : ""))
                        .filter(Boolean);
                    if (!entries.length) {
                        return null;
                    }
                    const cursor = Number.isInteger(parsed.cursor)
                        ? Math.max(0, Math.min(entries.length - 1, parsed.cursor))
                        : entries.length - 1;
                    return { entries, cursor };
                } catch (_) {
                    return null;
                }
            };

            const persistToSession = () => {
                if (suppressPersist || isTearingDown()) {
                    return;
                }
                const ss = getSessionStore();
                if (!ss) {
                    return;
                }
                const { entries, cursor } = history.getState();
                const ids = entries.map((tab) => ensureTabHistoryId(tab));
                const payload = ids.length ? JSON.stringify({ v: 1, entries: ids, cursor }) : "";
                if (payload === lastPersistedJson) {
                    return;
                }
                lastPersistedJson = payload;
                try {
                    if (payload) {
                        ss.setCustomWindowValue?.(window, HISTORY_WINDOW_STORE_KEY, payload);
                    } else {
                        ss.deleteCustomWindowValue?.(window, HISTORY_WINDOW_STORE_KEY);
                    }
                } catch (_) {}
            };

            const restoreFromSession = () => {
                if (isTearingDown()) {
                    return false;
                }
                const ss = getSessionStore();
                if (!ss) {
                    return false;
                }
                let raw = "";
                try {
                    raw = String(ss.getCustomWindowValue?.(window, HISTORY_WINDOW_STORE_KEY) || "");
                } catch (_) {}
                const snapshot = parseSessionSnapshot(raw);
                if (!snapshot) {
                    return false;
                }
                const byId = new Map();
                for (const tab of getAllWindowTabs()) {
                    let id = tabHistoryIds.get(tab) || "";
                    if (!id) {
                        try {
                            id = String(
                                ss.getCustomTabValue?.(tab, HISTORY_TAB_ID_STORE_KEY) || ""
                            ).trim();
                        } catch (_) {}
                    }
                    if (id && !byId.has(id)) {
                        tabHistoryIds.set(tab, id);
                        byId.set(id, tab);
                    }
                }
                const resolvedTabs = [];
                let resolvedCursor = -1;
                let unresolvedCount = 0;
                for (let i = 0; i < snapshot.entries.length; i++) {
                    const tab = byId.get(snapshot.entries[i]);
                    if (!tab) {
                        unresolvedCount++;
                        continue;
                    }
                    resolvedTabs.push(tab);
                    if (i <= snapshot.cursor) {
                        resolvedCursor = resolvedTabs.length - 1;
                    }
                }
                if (resolvedTabs.length && resolvedCursor < 0) {
                    resolvedCursor = 0;
                }
                lastPersistedJson = raw;
                if (!resolvedTabs.length) {
                    pendingRestoreSnapshot = snapshot;
                    return false;
                }
                pendingRestoreSnapshot = unresolvedCount > 0 ? snapshot : null;
                suppressPersist = true;
                try {
                    history.restoreEntries(resolvedTabs, resolvedCursor);
                } finally {
                    suppressPersist = false;
                }
                return true;
            };

            const history = new TabSelectionHistory({
                focusTab: (tab) => ctrl.focusTab(tab),
                onChange: () => {
                    persistToSession();
                    syncAllUI();
                },
            });
            const origGoToIndex = history.goToIndex.bind(history);
            history.goToIndex = (index) => {
                if (isTearingDown()) {
                    return Promise.resolve(false);
                }
                hasUserModifiedHistory = true;
                pendingRestoreSnapshot = null;
                return origGoToIndex(index);
            };

            const getShortcutLabel = (direction) => {
                const actionId = direction === "back" ? "tabBack" : "tabForward";
                const def = SHORTCUTS?.DEFS?.find?.((d) => d.actionId === actionId);
                if (!def) {
                    return direction === "back" ? "Alt+↑" : "Alt+↓";
                }
                const spec = SHORTCUTS.readPref(Services, def);
                return spec ? SHORTCUTS.format(spec, { spaced: false }) : "";
            };

            const getDirectionCopy = (direction) => {
                const thStrings = i18n.strings?.tabHistory || {};
                const shortcutText = getShortcutLabel(direction);
                const base =
                    direction === "back"
                        ? thStrings.backTooltip || "返回上一个访问过的标签页"
                        : thStrings.forwardTooltip || "前往下一个访问过的标签页";
                const primary = shortcutText ? `${base} (${shortcutText})` : base;
                const secondary = thStrings.historyInstruction || "右击或下拉显示历史";
                const shortLabel =
                    direction === "back"
                        ? thStrings.backLabel || base
                        : thStrings.forwardLabel || base;
                return { primary, secondary, shortLabel };
            };

            const ensureTooltipEl = (id, direction) => {
                if (!document?.documentElement || typeof document.createXULElement !== "function") {
                    return null;
                }
                let tip = document.getElementById(id);
                if (!tip) {
                    tip = document.createXULElement("tooltip");
                    tip.id = id;
                    const line1 = document.createXULElement("description");
                    line1.className = "tooltip-label";
                    const line2 = document.createXULElement("description");
                    line2.className = "tooltip-label";
                    tip.append(line1, line2);
                    tip.addEventListener("popupshowing", () => {
                        const copy = getDirectionCopy(direction);
                        line1.setAttribute("value", copy.primary);
                        line2.setAttribute("value", copy.secondary);
                    });
                    document.documentElement.append(tip);
                }
                return tip;
            };

            const backTip = ensureTooltipEl(TAB_BACK_TOOLTIP_ID, "back");
            const forwardTip = ensureTooltipEl(TAB_FORWARD_TOOLTIP_ID, "forward");

            let menuActiveCleanup = null;
            const ensureHistoryMenu = () => {
                if (!document?.documentElement || typeof document.createXULElement !== "function") {
                    return null;
                }
                let menu = document.getElementById(TAB_HISTORY_MENU_ID);
                if (!menu) {
                    menu = document.createXULElement("menupopup");
                    menu.id = TAB_HISTORY_MENU_ID;
                    menu.setAttribute("context", "");
                    menu.addEventListener("DOMMenuItemActive", (ev) => {
                        const target = ev.target;
                        if (target?.hasAttribute?.("checked")) {
                            return;
                        }
                        const uri = target?.getAttribute?.("uri") || "";
                        if (uri && !uri.startsWith("data:")) {
                            window.XULBrowserWindow?.setOverLink?.(uri);
                        }
                    });
                    menu.addEventListener("DOMMenuItemInactive", () => {
                        window.XULBrowserWindow?.setOverLink?.("");
                    });
                    menu.addEventListener("command", (ev) => {
                        const idx = Number.parseInt(ev.target?.getAttribute?.("index") ?? "", 10);
                        if (Number.isInteger(idx)) {
                            void history.goToIndex(idx);
                        }
                        ev.stopPropagation();
                    });
                    menu.addEventListener("popuphidden", (ev) => {
                        if (ev.target !== menu) {
                            return;
                        }
                        window.XULBrowserWindow?.setOverLink?.("");
                        const cb = menuActiveCleanup;
                        menuActiveCleanup = null;
                        cb?.();
                    });
                    document.documentElement.append(menu);
                }
                return menu;
            };

            const populateHistoryMenu = (menu) => {
                menu.replaceChildren();
                const items = history.getMenuEntries(MAX_HISTORY_MENU_ITEMS);
                if (!items.length) {
                    return false;
                }
                const thStrings = i18n.strings?.tabHistory || {};
                const tipBack = thStrings.menuItemBack || "跳转到此标签页";
                const tipCurrent = thStrings.menuItemCurrent || "当前所在标签页";
                const tipForward = thStrings.menuItemForward || "跳转到此标签页";

                for (const entry of items) {
                    const item = document.createXULElement("menuitem");
                    item.setAttribute("label", entry.label);
                    item.setAttribute("uri", entry.uri);
                    item.setAttribute("index", String(entry.index));
                    if (!entry.selected && entry.iconCss) {
                        item.style.setProperty("--menuitem-icon", entry.iconCss);
                    }
                    if (entry.direction === "back") {
                        item.className = "unified-nav-back menuitem-iconic menuitem-with-favicon";
                        item.setAttribute("tooltiptext", tipBack);
                    } else if (entry.selected) {
                        item.setAttribute("type", "radio");
                        item.setAttribute("checked", "true");
                        item.className = "unified-nav-current";
                        item.setAttribute("tooltiptext", tipCurrent);
                    } else {
                        item.className = "unified-nav-forward menuitem-iconic menuitem-with-favicon";
                        item.setAttribute("tooltiptext", tipForward);
                    }
                    menu.append(item);
                }
                return true;
            };

            const openHistoryMenuAt = (anchor, { onHidden } = {}) => {
                if (destroyed || !anchor) {
                    return false;
                }
                const menu = ensureHistoryMenu();
                if (!menu || !populateHistoryMenu(menu)) {
                    return false;
                }
                if (menuActiveCleanup) {
                    const prev = menuActiveCleanup;
                    menuActiveCleanup = null;
                    prev();
                }
                menuActiveCleanup = typeof onHidden === "function" ? onHidden : null;
                try {
                    const navPanel = anchor.closest?.("#tt-parent-navigator");
                    const popupPos = navPanel?.dataset?.side === "right" ? "after_end" : "after_start";
                    menu.openPopup(anchor, popupPos, 0, 0, false, false);
                    return true;
                } catch (_) {
                    const cb = menuActiveCleanup;
                    menuActiveCleanup = null;
                    cb?.();
                    return false;
                }
            };

            const isActionEnabled = (direction) =>
                direction === "back" ? history.canGoBack() : history.canGoForward();

            const runDirection = (direction) =>
                direction === "back" ? history.goBack() : history.goForward();

            const bindNavigationButton = (btn, direction, { onMenuOpen, onMenuClose, isDisabled } = {}) => {
                if (!btn || typeof btn._ttHistoryUnbind === "function") {
                    return;
                }
                const listeners = [];
                const listen = (type, fn) => {
                    btn.addEventListener(type, fn);
                    listeners.push([type, fn]);
                };
                let holdTimer = null;
                let holdOpened = false;
                let downY = null;

                const clearHold = () => {
                    if (holdTimer) {
                        clearTimeout(holdTimer);
                        holdTimer = null;
                    }
                };
                btn._ttHistoryUnbind = () => {
                    clearHold();
                    downY = null;
                    holdOpened = false;
                    for (const [type, fn] of listeners) {
                        try {
                            btn.removeEventListener?.(type, fn);
                        } catch (_) {}
                    }
                    listeners.length = 0;
                    try {
                        delete btn._ttHistoryUnbind;
                    } catch (_) {
                        btn._ttHistoryUnbind = null;
                    }
                };
                const openMenuFromBtn = () => {
                    if (!history.canShowMenu()) {
                        return false;
                    }
                    const opened = openHistoryMenuAt(btn, { onHidden: onMenuClose });
                    if (opened) {
                        onMenuOpen?.(ensureHistoryMenu());
                    }
                    return opened;
                };

                listen("mousedown", (ev) => {
                    if (destroyed || ev.button !== 0 || !history.canShowMenu()) {
                        return;
                    }
                    holdOpened = false;
                    downY = ev.clientY;
                    clearHold();
                    holdTimer = setTimeout(() => {
                        holdTimer = null;
                        if (downY !== null && openMenuFromBtn()) {
                            holdOpened = true;
                        }
                    }, HOLD_OPEN_DELAY_MS);
                });
                listen("mousemove", (ev) => {
                    if (downY === null || !holdTimer) {
                        return;
                    }
                    if (ev.clientY - downY >= PULL_OPEN_DELTA_PX) {
                        clearHold();
                        if (openMenuFromBtn()) {
                            holdOpened = true;
                        }
                    }
                });
                const endPress = () => {
                    clearHold();
                    downY = null;
                };
                listen("mouseup", endPress);
                listen("mouseleave", endPress);
                listen("click", (ev) => {
                    if (destroyed || ev.button !== 0) {
                        return;
                    }
                    if (holdOpened) {
                        holdOpened = false;
                        ev.preventDefault();
                        ev.stopPropagation();
                        return;
                    }
                    if (typeof isDisabled === "function" ? isDisabled() : btn.disabled || btn.hasAttribute("disabled")) {
                        return;
                    }
                    ev.stopPropagation();
                    void runDirection(direction);
                });
                if (btn.localName === "toolbarbutton" && btn.classList?.contains?.("tt-nav-tool")) {
                    listen("keydown", (ev) => {
                        if (destroyed || (ev.key !== "Enter" && ev.key !== " ")) {
                            return;
                        }
                        ev.preventDefault();
                        ev.stopPropagation();
                        if (typeof isDisabled === "function" ? isDisabled() : btn.disabled || btn.hasAttribute("disabled")) {
                            return;
                        }
                        void runDirection(direction);
                    });
                }
                listen("contextmenu", (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    clearHold();
                    downY = null;
                    if (!destroyed) {
                        openMenuFromBtn();
                    }
                });
            };

            const syncToolbarButton = (btn, direction) => {
                if (!btn?.isConnected) {
                    return;
                }
                const enabled = isActionEnabled(direction);
                const visible = isOptEnabled(
                    direction === "back" ? TOOLBAR_BACK_PREF : TOOLBAR_FORWARD_PREF,
                    true
                );
                const copy = getDirectionCopy(direction);
                btn.hidden = !visible;
                if (visible) {
                    btn.removeAttribute?.("hidden");
                } else {
                    btn.setAttribute?.("hidden", "true");
                }
                btn.disabled = !enabled;
                if (enabled) {
                    btn.removeAttribute("disabled");
                } else {
                    btn.setAttribute("disabled", "true");
                }
                btn.setAttribute("label", copy.shortLabel);
                btn.setAttribute("aria-label", copy.primary);
                btn.setAttribute("tooltip", direction === "back" ? TAB_BACK_TOOLTIP_ID : TAB_FORWARD_TOOLTIP_ID);
            };

            const syncNavButton = (entry) => {
                const { button, direction } = entry;
                if (!button?.isConnected) {
                    return;
                }
                const enabled = isActionEnabled(direction);
                const copy = getDirectionCopy(direction);
                button.setAttribute("aria-disabled", enabled ? "false" : "true");
                button.setAttribute("aria-label", copy.primary);
                button.setAttribute("tooltip", direction === "back" ? TAB_BACK_TOOLTIP_ID : TAB_FORWARD_TOOLTIP_ID);
            };

            const widgetIds = {
                back: TAB_BACK_WIDGET_ID,
                forward: TAB_FORWARD_WIDGET_ID,
            };

            const syncAllUI = () => {
                if (destroyed) {
                    return;
                }
                for (const [direction, btn] of toolbarButtons.entries()) {
                    const live = btn?.isConnected ? btn : document?.getElementById?.(widgetIds[direction]);
                    if (live && live !== btn) {
                        toolbarButtons.set(direction, live);
                    }
                    syncToolbarButton(live, direction);
                }
                for (const entry of navButtonEntries) {
                    syncNavButton(entry);
                }
            };

            const bindToolbarButton = (btn, direction) => {
                if (!btn) {
                    return;
                }
                toolbarButtons.set(direction, btn);
                bindNavigationButton(btn, direction);
                syncToolbarButton(btn, direction);
            };

            const registerNavigatorButton = (button, direction, { onMenuOpen, onMenuClose } = {}) => {
                if (!button) {
                    return;
                }
                const entry = { button, direction };
                navButtonEntries.push(entry);
                bindNavigationButton(button, direction, {
                    onMenuOpen,
                    onMenuClose,
                    isDisabled: () => button.getAttribute("aria-disabled") === "true",
                });
                syncNavButton(entry);
            };

            const buildToolbarButton = (doc, direction) => {
                const isBack = direction === "back";
                const btn = createBaseToolbarHistoryButton(
                    doc,
                    isBack ? TAB_BACK_WIDGET_ID : TAB_FORWARD_WIDGET_ID,
                    isBack ? TAB_BACK_TOOLTIP_ID : TAB_FORWARD_TOOLTIP_ID
                );
                const copy = getDirectionCopy(direction);
                btn.setAttribute("label", copy.shortLabel);
                if (doc === document) {
                    bindToolbarButton(btn, direction);
                } else {
                    doc.defaultView?.gTabsTree?.bindToolbarHistoryButton?.(btn, direction);
                }
                return btn;
            };

            const ensureWidgets = () => {
                const CUI = getCustomizableUI();
                if (!CUI) {
                    return;
                }
                const widgetDefs = [
                    { id: TAB_BACK_WIDGET_ID, direction: "back" },
                    { id: TAB_FORWARD_WIDGET_ID, direction: "forward" },
                ];
                const seenSet = readUiCustSeenSet(Services);
                const needsFirstPlacement = Object.fromEntries(
                    widgetDefs.map(({ id }) => [
                        id,
                        !CUI.getPlacementOfWidget?.(id) && !seenSet.has(id),
                    ])
                );
                let createdAny = false;
                for (const { id, direction } of widgetDefs) {
                    const existing = CUI.getWidget?.(id);
                    if (existing && existing.provider === CUI.PROVIDER_API) {
                        continue;
                    }
                    try {
                        CUI.createWidget({
                            id,
                            type: "custom",
                            defaultArea: CUI.AREA_NAVBAR,
                            onBuild: makeHistoryWidgetOnBuild(
                                direction,
                                id,
                                direction === "back" ? TAB_BACK_TOOLTIP_ID : TAB_FORWARD_TOOLTIP_ID
                            ),
                        });
                        createdAny = true;
                    } catch (_) {}
                }
                if (createdAny) {
                    // 初次安装（用户尚未自定义拖拽位置）时紧邻原生前进/后退按钮右侧
                    const fwdPlacement = CUI.getPlacementOfWidget?.("forward-button");
                    const backPlacement = fwdPlacement || CUI.getPlacementOfWidget?.("back-button");
                    if (backPlacement?.area === CUI.AREA_NAVBAR) {
                        let insertPos = backPlacement.position + 1;
                        for (const { id } of widgetDefs) {
                            if (needsFirstPlacement[id]) {
                                try {
                                    CUI.moveWidgetWithinArea?.(id, insertPos);
                                    insertPos++;
                                } catch (_) {}
                            }
                        }
                    }
                }
                for (const { id, direction } of widgetDefs) {
                    const el = document?.getElementById?.(id);
                    if (el) {
                        bindToolbarButton(el, direction);
                    }
                }
            };

            const destroyWidgets = () => {
                const CUI = getCustomizableUI();
                if (CUI) {
                    for (const id of [TAB_BACK_WIDGET_ID, TAB_FORWARD_WIDGET_ID]) {
                        try {
                            CUI.destroyWidget?.(id);
                        } catch (_) {}
                    }
                }
                for (const id of [TAB_BACK_WIDGET_ID, TAB_FORWARD_WIDGET_ID]) {
                    document?.getElementById?.(id)?.remove?.();
                }
            };

            ensureWidgets();
            const cuiListener = {
                onCustomizeEnd: () => syncAllUI(),
                onWidgetAfterDOMChange: (node) => {
                    if (node?.id === TAB_BACK_WIDGET_ID || node?.id === TAB_FORWARD_WIDGET_ID) {
                        syncAllUI();
                    }
                },
            };
            try {
                getCustomizableUI()?.addListener?.(cuiListener);
            } catch (_) {}

            const onWindowUnload = () => {
                unloading = true;
            };
            const onWindowStateReady = () => {
                if (isTearingDown() || hasUserModifiedHistory) {
                    return;
                }
                const hadPending = Boolean(pendingRestoreSnapshot);
                if (restoreFromSession() && !hadPending && gBrowser?.selectedTab) {
                    suppressPersist = Boolean(pendingRestoreSnapshot);
                    try {
                        history.recordSelection(gBrowser.selectedTab);
                    } finally {
                        suppressPersist = false;
                    }
                    if (!pendingRestoreSnapshot && history.length > 0) {
                        persistToSession();
                    }
                }
            };
            try {
                window?.addEventListener?.("unload", onWindowUnload, { once: true });
                window?.addEventListener?.("SSWindowStateReady", onWindowStateReady, { once: true });
            } catch (_) {}

            restoreFromSession();
            if (gBrowser?.selectedTab) {
                suppressPersist = Boolean(pendingRestoreSnapshot);
                try {
                    history.recordSelection(gBrowser.selectedTab);
                } finally {
                    suppressPersist = false;
                }
                if (!pendingRestoreSnapshot && history.length > 0) {
                    persistToSession();
                }
            }

            const recordSelection = (tab) => {
                if (isTearingDown()) {
                    return false;
                }
                const changed = history.recordSelection(tab);
                if (changed) {
                    hasUserModifiedHistory = true;
                    if (pendingRestoreSnapshot) {
                        pendingRestoreSnapshot = null;
                        persistToSession();
                    }
                }
                return changed;
            };

            const handleTabClose = (tab) => {
                if (isTearingDown()) {
                    return;
                }
                hasUserModifiedHistory = true;
                if (pendingRestoreSnapshot) {
                    pendingRestoreSnapshot = null;
                }
                history.handleTabClose(tab);
                persistToSession();
            };

            const handleTabRestoring = (tab) => {
                if (isTearingDown() || hasUserModifiedHistory || !pendingRestoreSnapshot || !tab) {
                    return;
                }
                const id = readStoredTabHistoryId(tab);
                if (id && pendingRestoreSnapshot.entries.includes(id)) {
                    restoreFromSession();
                }
            };

            const goBack = () => {
                if (isTearingDown()) {
                    return Promise.resolve(false);
                }
                hasUserModifiedHistory = true;
                if (pendingRestoreSnapshot) {
                    pendingRestoreSnapshot = null;
                }
                return history.goBack();
            };

            const goForward = () => {
                if (isTearingDown()) {
                    return Promise.resolve(false);
                }
                hasUserModifiedHistory = true;
                if (pendingRestoreSnapshot) {
                    pendingRestoreSnapshot = null;
                }
                return history.goForward();
            };

            const destroy = () => {
                if (destroyed) {
                    return;
                }
                destroyed = true;
                unloading = true;
                try {
                    window?.removeEventListener?.("unload", onWindowUnload);
                    window?.removeEventListener?.("SSWindowStateReady", onWindowStateReady);
                } catch (_) {}
                try {
                    getCustomizableUI()?.removeListener?.(cuiListener);
                } catch (_) {}
                history.reset();
                for (const btn of [
                    ...toolbarButtons.values(),
                    document?.getElementById?.(TAB_BACK_WIDGET_ID),
                    document?.getElementById?.(TAB_FORWARD_WIDGET_ID),
                ]) {
                    btn?._ttHistoryUnbind?.();
                }
                for (const entry of navButtonEntries) {
                    entry?.button?._ttHistoryUnbind?.();
                }
                toolbarButtons.clear();
                navButtonEntries.length = 0;
                if (menuActiveCleanup) {
                    const cb = menuActiveCleanup;
                    menuActiveCleanup = null;
                    cb();
                }
                backTip?.remove?.();
                forwardTip?.remove?.();
                document?.getElementById?.(TAB_HISTORY_MENU_ID)?.remove?.();

                let anyOtherAlive = false;
                try {
                    const winEnum = Services?.wm?.getEnumerator?.("navigator:browser");
                    while (winEnum?.hasMoreElements?.()) {
                        const w = winEnum.getNext();
                        if (w && w !== window && !w.closed && w.gTabsTree) {
                            anyOtherAlive = true;
                            break;
                        }
                    }
                } catch (_) {}
                if (!anyOtherAlive) {
                    destroyWidgets();
                }
            };

            return {
                recordSelection,
                handleTabClose,
                handleTabRestoring,
                getPreviousTab: (closingTab = null, closingSet = null) =>
                    isTearingDown() ? null : history.getPreviousTab(closingTab, closingSet),
                goBack,
                goForward,
                bindToolbarButton,
                buildToolbarButton,
                registerNavigatorButton,
                syncUI: syncAllUI,
                destroy,
            };
        }

        return {
            createTabHistoryFeature,
            removeWidgetsForUninstall(ServicesRef, CUI) {
                const c = CUI || getCustomizableUI();
                const allWidgetIds = [TAB_BACK_WIDGET_ID, TAB_FORWARD_WIDGET_ID, "tt-navigator-toggle-button"];
                if (c) {
                    for (const id of allWidgetIds) {
                        try {
                            c.removeWidgetFromArea?.(id);
                        } catch (_) {}
                        try {
                            c.destroyWidget?.(id);
                        } catch (_) {}
                    }
                }
                try {
                    const raw = ServicesRef?.prefs?.getStringPref?.("browser.uiCustomization.state", "");
                    if (raw && allWidgetIds.some((id) => raw.includes(id))) {
                        const parsed = JSON.parse(raw);
                        const removeIds = new Set(allWidgetIds);
                        if (parsed?.placements && typeof parsed.placements === "object") {
                            for (const [area, list] of Object.entries(parsed.placements)) {
                                if (Array.isArray(list)) {
                                    parsed.placements[area] = list.filter((x) => !removeIds.has(x));
                                }
                            }
                        }
                        if (Array.isArray(parsed?.seen)) {
                            parsed.seen = parsed.seen.filter((x) => !removeIds.has(x));
                        }
                        ServicesRef.prefs.setStringPref("browser.uiCustomization.state", JSON.stringify(parsed));
                    }
                } catch (_) {}
            },
        };
    };
})();
