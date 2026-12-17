// ==UserScript==
// @name           AI 标签树
// @description    在 Zen 原生垂直标签栏中提供树状标签页：自动归树、折叠/展开、树引导线、拖拽归入、分屏视图、AI 智能整理、虚拟分支与会话持久化
// @author         阳熙来
// @include        chrome://browser/content/browser.xhtml
// @include        about:preferences*
// @include        chrome://browser/content/preferences/*
// @shutdown       window.__tabsTreeController?.destroy()
// ==/UserScript==
/**
 * ============================================================================
 * 标签页树 - 独立 Sine Mod 入口脚本
 * ============================================================================
 *
 * 目录与加载方式：
 *   - 清单与配置：theme.json / preferences.json
 *   - 入口脚本：chrome://sine/content/tabs-tree/JS/Tabs_Tree.uc.js
 *   - 内部子模块：chrome://sine/content/tabs-tree/JS/tabs_tree/*.js（按需加载）
 *   - 生命周期：对接 Sine 原生 window.addUnloadListener，支持免重启禁用/卸载/重载
 * ============================================================================
 */
(function () {
    "use strict";

    const RESOLVED_SCRIPT_URI = (() => {
        try {
            return String(Components.stack?.filename || new Error().fileName || "").split("?")[0];
        } catch (_) {
            return "";
        }
    })();
    const MOD_ID =
        RESOLVED_SCRIPT_URI.match(/^chrome:\/\/sine\/content\/([^/]+)\//)?.[1] || "tabs-tree";
    const SCRIPT_NAME = "Tabs_Tree";
    const CONTROLLER_KEY = "__tabsTreeController";
    const PREFS_I18N_CONTROLLER_KEY = "__tabsTreePrefsI18nController";
    const MOD_CONTENT_PREFIX = `chrome://sine/content/${MOD_ID}/`;
    const SETTINGS_BASE_URI = `${MOD_CONTENT_PREFIX}settings.html`;
    const ACTIVE_SHEET_KEY = "__tabsTreeActiveStyleURI";
    const STORE_KEY = "TabsTree";
    const CREATED_AT_STORE_KEY = "TabsTreeCreatedAt";
    const HISTORY_WINDOW_STORE_KEY = "TabsTreeHistory";
    const SCROLL_WINDOW_STORE_KEY = "TabsTreeScroll";
    const HISTORY_TAB_ID_STORE_KEY = "TabsTreeHistoryId";
    const VIEW_COUNT_STORE_KEY = "TabsTreeViewCount";
    const TAB_DEPOSIT_EXT_ID = "tab-deposit@yxl.com";
    const TAB_DEPOSIT_TREE_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_tabs_tree`;
    const TAB_DEPOSIT_SOURCE_GROUP_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_source_group`;
    const TAB_DEPOSIT_CONTEXT_KEY = `extension:${TAB_DEPOSIT_EXT_ID}:td_tt_context_branch`;
    const PREF_BRANCH = "sine.tabs-tree.";
    const SCROLL_FALLBACK_PREF = `${PREF_BRANCH}lastScrollState`;
    const UNINSTALL_WATCHER_KEY = Symbol.for("tabs-tree.uninstallWatcher");
    const AI_HUB_MOD_BRIDGES_KEY = Symbol.for("sine.ai-config-hub.modBridges");
    const AI_HUB_MOD_BRIDGE_TOPIC = "sine-mod-ai-bridge-changed";
    const SYNTHETIC_TAB_ID_RE = /^tt-\d+-\d+$/;

    if (window.closed) {
        return;
    }

    // 自包含洋葱模型方法补丁工具：支持多层协同挂钩与无损卸载恢复（兼容 __sineOwnedPatchV2 协议）
    function createPatchSlot(target, key) {
        const hasOwn = Object.hasOwn(target, key);
        const base = target[key];
        const slot = { target, key, base, hasOwn, layers: [] };
        slot.dispatch = function (...args) {
            const layer = slot.layers.at(-1);
            return (layer?.fn || base).apply(this, args);
        };
        Object.defineProperty(slot.dispatch, "__sineOwnedPatchV2", { value: slot });
        return slot;
    }

    function patchMethod(target, key, factory) {
        if (typeof target?.[key] !== "function") {
            throw new TypeError(`[Sine:${SCRIPT_NAME}] Missing method: ${key}`);
        }
        let slot = target[key].__sineOwnedPatchV2;
        if (!slot || slot.target !== target || slot.key !== key) {
            slot = createPatchSlot(target, key);
        }
        const layer = { next: slot.layers.at(-1) || null, fn: null };
        const forward = function (...args) {
            return (layer.next?.fn || slot.base).apply(this, args);
        };
        layer.fn = factory(forward);
        slot.layers.push(layer);
        target[key] = slot.dispatch;

        let removed = false;
        return Object.freeze(
            Object.assign(forward, {
                remove() {
                    if (removed) {
                        return;
                    }
                    removed = true;
                    const index = slot.layers.indexOf(layer);
                    if (index >= 0) {
                        for (const item of slot.layers) {
                            if (item.next === layer) {
                                item.next = layer.next;
                            }
                        }
                        slot.layers.splice(index, 1);
                    }
                    layer.fn = null;
                    if (!slot.layers.length && target[key] === slot.dispatch) {
                        if (slot.hasOwn) {
                            target[key] = slot.base;
                        } else {
                            delete target[key];
                        }
                    }
                },
            })
        );
    }

    function stripTtAttributesAndVars(el) {
        if (!el) {
            return;
        }
        if (el.hasAttribute?.("tt-undiscardable")) {
            try {
                el.undiscardable = false;
            } catch (_) {}
            el.removeAttribute?.("undiscardable");
        }
        try {
            delete el._ttAutoStaticIcon;
            delete el._ttIconEditPending;
        } catch (_) {}
        if (el.attributes) {
            for (const attr of [...el.attributes]) {
                if (attr.name.startsWith("tt-")) {
                    el.removeAttribute(attr.name);
                }
            }
        }
        if (el.style?.length) {
            for (let i = el.style.length - 1; i >= 0; i--) {
                const prop = el.style[i];
                if (prop?.startsWith("--tt-")) {
                    el.style.removeProperty(prop);
                }
            }
        }
    }

    function isVirtualGroupUrl(url) {
        if (typeof url !== "string" || !url.startsWith("data:text/html")) {
            return false;
        }
        if (url.includes("data-tt-virtual-group")) {
            return true;
        }
        try {
            return decodeURIComponent(url).includes("data-tt-virtual-group");
        } catch (_) {
            return false;
        }
    }

    function hasVirtualCustomState(raw) {
        if (!raw) {
            return false;
        }
        try {
            return !!JSON.parse(raw)?.virtual;
        } catch (_) {
            return false;
        }
    }

    function isVirtualTabState(state) {
        if (!state || typeof state !== "object") {
            return false;
        }
        if (hasVirtualCustomState(state.extData?.[STORE_KEY])) {
            return true;
        }
        if (state.attributes && Object.hasOwn(state.attributes, "tt-virtual-group")) {
            return true;
        }
        return Array.isArray(state.entries) && state.entries.some((e) => isVirtualGroupUrl(e?.url));
    }

    function isVirtualTab(win, tab) {
        if (!tab) {
            return false;
        }
        if (tab.hasAttribute?.("tt-virtual-group")) {
            return true;
        }
        try {
            if (hasVirtualCustomState(win.SessionStore?.getCustomTabValue?.(tab, STORE_KEY))) {
                return true;
            }
        } catch (_) {}
        try {
            if (isVirtualGroupUrl(tab.linkedBrowser?.currentURI?.spec || "")) {
                return true;
            }
        } catch (_) {}
        try {
            const rawState = win.SessionStore?.getTabState?.(tab);
            if (rawState && isVirtualTabState(JSON.parse(rawState))) {
                return true;
            }
        } catch (_) {}
        return false;
    }

    function scrubTabDataEntry(tabData) {
        let changed = false;
        if (!tabData || typeof tabData !== "object") {
            return false;
        }
        if (tabData.extData) {
            for (const key of [
                STORE_KEY,
                CREATED_AT_STORE_KEY,
                HISTORY_TAB_ID_STORE_KEY,
                VIEW_COUNT_STORE_KEY,
                TAB_DEPOSIT_TREE_KEY,
                TAB_DEPOSIT_SOURCE_GROUP_KEY,
                TAB_DEPOSIT_CONTEXT_KEY,
            ]) {
                if (Object.hasOwn(tabData.extData, key)) {
                    delete tabData.extData[key];
                    changed = true;
                }
            }
            if (!Object.keys(tabData.extData).length) {
                delete tabData.extData;
            }
        }
        if (tabData.attributes) {
            for (const key of Object.keys(tabData.attributes)) {
                if (key.startsWith("tt-")) {
                    delete tabData.attributes[key];
                    changed = true;
                }
            }
        }
        return changed;
    }

    function isModOwnedUrl(url) {
        return typeof url === "string" && url.startsWith(MOD_CONTENT_PREFIX);
    }

    function isModOwnedTabState(state) {
        if (!state || typeof state !== "object" || !Array.isArray(state.entries)) {
            return false;
        }
        return state.entries.some((e) => isModOwnedUrl(e?.url));
    }

    function isModOwnedTab(win, tab) {
        if (!tab) {
            return false;
        }
        try {
            if (isModOwnedUrl(tab.linkedBrowser?.currentURI?.spec || "")) {
                return true;
            }
        } catch (_) {}
        try {
            if (isModOwnedUrl(tab.linkedBrowser?.contentWindow?.location?.href || "")) {
                return true;
            }
        } catch (_) {}
        try {
            const rawState = win.SessionStore?.getTabState?.(tab);
            if (rawState && isModOwnedTabState(JSON.parse(rawState))) {
                return true;
            }
        } catch (_) {}
        return false;
    }

    function scrubTabStateArray(list) {
        if (!Array.isArray(list) || !list.length) {
            return { list, changed: false };
        }
        let changed = false;
        const filtered = [];
        for (const item of list) {
            const state = item?.state ?? item;
            if (isVirtualTabState(state)) {
                changed = true;
                continue;
            }
            if (Array.isArray(state?.entries) && state.entries.length > 0) {
                const activeIdx = Math.max(0, Math.min(state.entries.length - 1, (Number(state.index) || 1) - 1));
                const activeUrl = String(state.entries[activeIdx]?.url || "");
                const nonModEntries = state.entries.filter((e) => !isModOwnedUrl(e?.url));
                if (nonModEntries.length === 0 || isModOwnedUrl(activeUrl)) {
                    changed = true;
                    continue;
                }
                if (nonModEntries.length !== state.entries.length) {
                    state.entries = nonModEntries;
                    state.index = Math.min(Math.max(1, Number(state.index) || 1), nonModEntries.length);
                    changed = true;
                }
            }
            if (scrubTabDataEntry(state)) {
                changed = true;
            }
            filtered.push(item);
        }
        return { list: filtered, changed };
    }

    function removeWindowOverlaysAndStyles(win) {
        if (!win) {
            return;
        }
        try {
            win[CONTROLLER_KEY]?.destroy?.();
        } catch (_) {}
        try {
            win.gTabsTree?.stop?.();
        } catch (_) {}
        try {
            win[PREFS_I18N_CONTROLLER_KEY]?.destroy?.();
        } catch (_) {}
        const sheetUri = win[ACTIVE_SHEET_KEY];
        if (sheetUri && win.windowUtils) {
            try {
                win.windowUtils.removeSheet(sheetUri, win.windowUtils.AUTHOR_SHEET);
            } catch (_) {}
        }
        const doc = win.document;
        if (doc) {
            for (const id of [
                "tt-parent-navigator",
                "tt-parent-navigator-preview",
                "tt-sidebar-tree-preview",
                "tt-nav-drop-indicator",
                "tt-nav-drag-ghost",
                "tt-toast",
                "tt-tab-back-tooltip",
                "tt-tab-forward-tooltip",
                "tt-tab-history-menu",
                "tt-tab-back-button",
                "tt-tab-forward-button",
                "tt-navigator-toggle-button",
                "tt-navigator-toggle-tooltip",
                "tt-nav-sort-menu",
                "tt-nav-more-menu",
                "tt-nav-sort-view-tooltip",
                "tt-sort-confirm-overlay",
                "tt-context-separator-above",
                "tt-context-menu",
                "tt-context-separator-below",
                "tt-keyset",
                "tt-commandset",
            ]) {
                doc.getElementById(id)?.remove?.();
            }
            for (const el of doc.querySelectorAll?.(
                ".tt-twisty, .tt-count, .tt-status-dot, .tt-child-audio, .tt-folder-icon, .tt-guides"
            ) || []) {
                el.remove();
            }
            stripTtAttributesAndVars(doc.documentElement);
            for (const container of [
                doc.getElementById("tabbrowser-tabs"),
                doc.getElementById("tabContextMenu"),
            ]) {
                if (!container) {
                    continue;
                }
                for (const el of container.querySelectorAll?.("*") || []) {
                    stripTtAttributesAndVars(el);
                }
            }
        }
        for (const key of [
            "gTabsTree",
            CONTROLLER_KEY,
            PREFS_I18N_CONTROLLER_KEY,
            "__tabsTreeModFactory",
            ACTIVE_SHEET_KEY,
        ]) {
            try {
                delete win[key];
            } catch (_) {}
        }
        if (win === window) {
            try {
                delete globalThis.__tabsTreeModFactory;
            } catch (_) {}
        }
    }

    function purgeBrowserWindow(win) {
        removeWindowOverlaysAndStyles(win);
        const gb = win.gBrowser;
        const ss = win.SessionStore;
        try {
            ss?.deleteCustomWindowValue?.(win, HISTORY_WINDOW_STORE_KEY);
            ss?.deleteCustomWindowValue?.(win, SCROLL_WINDOW_STORE_KEY);
            ss?.deleteCustomWindowValue?.(win, TAB_DEPOSIT_CONTEXT_KEY);
        } catch (_) {}
        if (!gb) {
            return;
        }

        const allTabs = [...(gb.tabs || [])];
        const virtualTabs = [];
        const virtualSet = new Set();
        for (const tab of allTabs) {
            if (!tab || tab.closing) {
                continue;
            }
            if (isVirtualTab(win, tab) || isModOwnedTab(win, tab)) {
                try {
                    tab.linkedBrowser?.contentWindow?.__tabsTreeSettingsApp?.prepareUninstall?.();
                } catch (_) {}
                virtualTabs.push(tab);
                virtualSet.add(tab);
            }
            try {
                ss?.deleteCustomTabValue?.(tab, STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, CREATED_AT_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, HISTORY_TAB_ID_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, VIEW_COUNT_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_TREE_KEY);
                ss?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
            } catch (_) {}
        }

        if (virtualTabs.length) {
            const aliveNormal = allTabs.filter(
                (t) =>
                    t &&
                    t.isConnected &&
                    !t.closing &&
                    !virtualSet.has(t) &&
                    !t.hasAttribute?.("zen-empty-tab")
            );
            if (!aliveNormal.length && typeof gb.addTrustedTab === "function") {
                try {
                    const fallback = gb.addTrustedTab("about:newtab", {
                        skipAnimation: true,
                        inBackground: false,
                    });
                    if (fallback) {
                        aliveNormal.push(fallback);
                    }
                } catch (_) {}
            }
            if (virtualSet.has(gb.selectedTab) && aliveNormal.length) {
                const selectedWs = gb.selectedTab?.getAttribute?.("zen-workspace-id");
                const vIds = new Set(virtualTabs.map((v) => v.id).filter(Boolean));
                const nextSelection =
                    aliveNormal.find((t) => vIds.has(t.getAttribute?.("tt-parent"))) ||
                    (selectedWs
                        ? aliveNormal.find(
                              (t) => t.getAttribute?.("zen-workspace-id") === selectedWs
                          )
                        : null) ||
                    aliveNormal[0];
                if (nextSelection) {
                    try {
                        gb.selectedTab = nextSelection;
                    } catch (_) {}
                }
            }
            for (const vTab of virtualTabs) {
                if (!vTab.isConnected || vTab.closing) {
                    continue;
                }
                try {
                    ss?.deleteCustomTabValue?.(vTab, STORE_KEY);
                    ss?.deleteCustomTabValue?.(vTab, CREATED_AT_STORE_KEY);
                    ss?.deleteCustomTabValue?.(vTab, HISTORY_TAB_ID_STORE_KEY);
                    ss?.deleteCustomTabValue?.(vTab, VIEW_COUNT_STORE_KEY);
                    ss?.deleteCustomTabValue?.(vTab, TAB_DEPOSIT_TREE_KEY);
                } catch (_) {}
                try {
                    gb.removeTab(vTab, {
                        animate: false,
                        suppressWarnAboutClosingWindow: true,
                        skipPermitUnload: true,
                        closeWindowWithLastTab: false,
                        skipSessionStore: true,
                    });
                } catch (_) {}
            }
        }

        for (const tab of [...(gb.tabs || [])]) {
            try {
                ss?.deleteCustomTabValue?.(tab, STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, CREATED_AT_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, HISTORY_TAB_ID_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, VIEW_COUNT_STORE_KEY);
                ss?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_TREE_KEY);
                ss?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
            } catch (_) {}
            stripTtAttributesAndVars(tab);
            if (SYNTHETIC_TAB_ID_RE.test(tab.id || "")) {
                tab.removeAttribute("id");
            }
            try {
                const cw = tab.linkedBrowser?.contentWindow;
                const href = String(cw?.location?.href || "");
                if (
                    cw &&
                    (href.startsWith("about:preferences") ||
                        href.startsWith("chrome://browser/content/preferences/"))
                ) {
                    removeWindowOverlaysAndStyles(cw);
                }
            } catch (_) {}
        }

        for (const group of win.document?.querySelectorAll?.("tab-group") || []) {
            stripTtAttributesAndVars(group);
        }

        try {
            const closedTabs = ss?.getClosedTabDataForWindow?.(win) || [];
            for (let i = closedTabs.length - 1; i >= 0; i--) {
                const entry = closedTabs[i];
                if (!isVirtualTabState(entry?.state) && !isModOwnedTabState(entry?.state)) {
                    continue;
                }
                if (entry?.closedId != null && typeof ss.forgetClosedTabById === "function") {
                    try {
                        ss.forgetClosedTabById(entry.closedId, win);
                    } catch (_) {
                        ss.forgetClosedTab?.(win, i);
                    }
                } else if (typeof ss.forgetClosedTab === "function") {
                    ss.forgetClosedTab(win, i);
                }
            }
        } catch (err) {
            console.warn(`[Sine:${SCRIPT_NAME}] 清理已关闭虚拟标签失败:`, err);
        }
    }

    function scrubClosedSessionState(anyBrowserWin) {
        const ss = anyBrowserWin?.SessionStore || window.SessionStore;
        if (!ss) {
            return;
        }
        try {
            const closedWins = ss.getClosedWindowData?.();
            if (Array.isArray(closedWins) && closedWins.length && anyBrowserWin) {
                let anyChanged = false;
                const cleaned = [];
                for (const cw of closedWins) {
                    if (
                        cw?.extData &&
                        (Object.hasOwn(cw.extData, HISTORY_WINDOW_STORE_KEY) ||
                            Object.hasOwn(cw.extData, SCROLL_WINDOW_STORE_KEY) ||
                            Object.hasOwn(cw.extData, TAB_DEPOSIT_CONTEXT_KEY))
                    ) {
                        delete cw.extData[HISTORY_WINDOW_STORE_KEY];
                        delete cw.extData[SCROLL_WINDOW_STORE_KEY];
                        delete cw.extData[TAB_DEPOSIT_CONTEXT_KEY];
                        if (!Object.keys(cw.extData).length) {
                            delete cw.extData;
                        }
                        anyChanged = true;
                    }
                    const tabsRes = scrubTabStateArray(cw?.tabs);
                    const closedTabsRes = scrubTabStateArray(cw?._closedTabs);
                    if (tabsRes.changed) {
                        cw.tabs = tabsRes.list;
                        anyChanged = true;
                    }
                    if (closedTabsRes.changed) {
                        cw._closedTabs = closedTabsRes.list;
                        anyChanged = true;
                    }
                    if (Array.isArray(cw?.tabs) && cw.tabs.length > 0) {
                        cleaned.push(cw);
                    } else if (cw) {
                        anyChanged = true;
                    }
                }
                if (anyChanged && typeof ss.setWindowState === "function") {
                    ss.setWindowState(anyBrowserWin, { _closedWindows: cleaned }, false);
                }
            }
        } catch (_) {}

        try {
            for (const g of ss.getSavedTabGroups?.() || []) {
                const live = ss.getSavedTabGroup?.(g.id);
                if (!live?.tabs) {
                    continue;
                }
                const res = scrubTabStateArray(live.tabs);
                if (res.changed) {
                    live.tabs = res.list;
                }
            }
        } catch (_) {}
    }

    function clearModPreferences() {
        const prefixes = MOD_ID === "tabs-tree" ? [PREF_BRANCH] : [PREF_BRANCH, `sine.${MOD_ID}.`];
        for (const prefix of prefixes) {
            try {
                Services.prefs.deleteBranch(prefix);
            } catch (_) {}
            try {
                for (const key of Services.prefs.getChildList(prefix)) {
                    try {
                        Services.prefs.clearUserPref(key);
                    } catch (_) {}
                }
            } catch (_) {}
        }
        try {
            Services.prefs.savePrefFile(null);
        } catch (_) {}
    }

    async function performFullUninstallCleanup() {
        try {
            if (typeof removeWidgetsForUninstall === "function") {
                removeWidgetsForUninstall(Services);
            }
        } catch (_) {}
        clearModPreferences();

        const browserWindows = [];
        try {
            const winEnum = Services.wm.getEnumerator(null);
            while (winEnum.hasMoreElements()) {
                const win = winEnum.getNext();
                if (!win || win.closed) {
                    continue;
                }
                if (win.gBrowser && win.location?.href === "chrome://browser/content/browser.xhtml") {
                    browserWindows.push(win);
                    purgeBrowserWindow(win);
                } else {
                    removeWindowOverlaysAndStyles(win);
                }
            }
        } catch (_) {}

        if (browserWindows[0]) {
            scrubClosedSessionState(browserWindows[0]);
        }

        try {
            const { SessionSaver } = ChromeUtils.importESModule(
                "moz-src:///browser/components/sessionstore/SessionSaver.sys.mjs"
            );
            await SessionSaver?.run?.();
        } catch (_) {}

        try {
            delete getExtensionParent()?.[Symbol.for("TabsTree.TabDepositConsumed.v1")];
        } catch (_) {}
        try {
            delete Services[Symbol.for("TabsTree.TabDepositConsumed.v1")];
        } catch (_) {}
        clearAiHubModBridge();
    }

    let cachedExtensionParent;
    function getExtensionParent() {
        if (cachedExtensionParent !== undefined) {
            return cachedExtensionParent;
        }
        try {
            cachedExtensionParent =
                ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs")
                    ?.ExtensionParent ?? null;
        } catch (_) {
            cachedExtensionParent = null;
        }
        return cachedExtensionParent;
    }

    function getSineManager() {
        try {
            if (window.SineAPI?.manager && typeof window.SineAPI.manager.removeMod === "function") {
                return window.SineAPI.manager;
            }
        } catch (_) {}
        try {
            const mod = ChromeUtils.importESModule(
                "chrome://userscripts/content/core/manager.sys.mjs"
            );
            if (mod?.default && typeof mod.default.removeMod === "function") {
                return mod.default;
            }
        } catch (_) {}
        return null;
    }

    async function isModDisabledOrRemovedOnDisk() {
        try {
            const { default: utils } = ChromeUtils.importESModule(
                "chrome://userscripts/content/core/utils.sys.mjs"
            );
            const mods = await utils.getMods();
            if (!mods || !Object.hasOwn(mods, MOD_ID)) {
                return true;
            }
            if (mods[MOD_ID]?.enabled === false) {
                return true;
            }
            const folder = utils.getModFolder?.(MOD_ID);
            if (folder && !(await IOUtils.exists(folder))) {
                return true;
            }
            return false;
        } catch (_) {
            return false;
        }
    }

    function closeModSettingsTabsInWindow(targetWin) {
        const gb = targetWin?.gBrowser;
        if (!gb || targetWin.closed) {
            return;
        }
        const modTabs = Array.from(gb.tabs || []).filter(
            (tab) => tab && tab.isConnected && !tab.closing && isModOwnedTab(targetWin, tab)
        );
        if (!modTabs.length) {
            return;
        }
        for (const tab of modTabs) {
            try {
                tab.linkedBrowser?.contentWindow?.__tabsTreeSettingsApp?.destroy?.();
            } catch (_) {}
        }
        const closeSet = new Set(modTabs);
        const remaining = Array.from(gb.tabs || []).filter(
            (t) => t && t.isConnected && !t.closing && !closeSet.has(t) && !t.hasAttribute?.("zen-empty-tab")
        );
        if (!remaining.length && typeof gb.addTrustedTab === "function") {
            try {
                const fallback = gb.addTrustedTab("about:newtab", {
                    skipAnimation: true,
                    inBackground: false,
                });
                if (fallback) {
                    remaining.push(fallback);
                }
            } catch (_) {}
        }
        if (closeSet.has(gb.selectedTab) && remaining[0]) {
            try {
                gb.selectedTab = remaining[0];
            } catch (_) {}
        }
        for (const tab of modTabs) {
            if (!tab.isConnected || tab.closing) {
                continue;
            }
            try {
                gb.removeTab(tab, {
                    animate: false,
                    suppressWarnAboutClosingWindow: true,
                    skipPermitUnload: true,
                    closeWindowWithLastTab: false,
                });
            } catch (_) {}
        }
    }

    async function isModRemovedFromDisk() {
        try {
            const { default: utils } = ChromeUtils.importESModule(
                "chrome://userscripts/content/core/utils.sys.mjs"
            );
            const mods = await utils.getMods();
            if (!mods || !Object.hasOwn(mods, MOD_ID)) {
                return true;
            }
            const folder = utils.getModFolder?.(MOD_ID);
            if (folder && !(await IOUtils.exists(folder))) {
                return true;
            }
            return false;
        } catch (_) {
            return false;
        }
    }

    function ensureUninstallWatcher(preferOwner = false) {
        const manager = getSineManager();
        if (!manager) {
            return null;
        }
        let watcher = manager[UNINSTALL_WATCHER_KEY];
        if (!watcher) {
            watcher = {
                owner: null,
                handle: null,
                windows: new Map(),
                unloadListeners: new Map(),
                cleaning: false,
                cleaned: false,
                disposed: false,
                quitObs: {
                    observe(_subject, topic) {
                        if (topic === "quit-application") {
                            watcher.dispose();
                        }
                    },
                },
                disposeCurrentHook() {
                    try {
                        watcher.handle?.remove?.();
                    } catch (_) {}
                    watcher.handle = null;
                    watcher.owner = null;
                },
                dispose() {
                    if (watcher.disposed) {
                        return;
                    }
                    watcher.disposed = true;
                    watcher.disposeCurrentHook();
                    for (const [win, onUnload] of watcher.unloadListeners) {
                        try {
                            win.removeEventListener("unload", onUnload);
                        } catch (_) {}
                    }
                    watcher.unloadListeners.clear();
                    watcher.windows.clear();
                    try {
                        Services.obs.removeObserver(watcher.quitObs, "quit-application");
                    } catch (_) {}
                    if (manager[UNINSTALL_WATCHER_KEY] === watcher) {
                        delete manager[UNINSTALL_WATCHER_KEY];
                    }
                },
            };
            try {
                Services.obs.addObserver(watcher.quitObs, "quit-application");
            } catch (_) {}
            manager[UNINSTALL_WATCHER_KEY] = watcher;
        }

        const armFromCurrentWindow = () => {
            if (watcher.disposed) {
                return;
            }
            watcher.disposeCurrentHook();
            watcher.owner = window;
            watcher.handle = patchMethod(
                manager,
                "removeMod",
                (orig) =>
                    async function (id, ...rest) {
                        try {
                            return await orig.call(this, id, ...rest);
                        } finally {
                            if (
                                id === MOD_ID &&
                                !watcher.cleaned &&
                                !watcher.cleaning &&
                                (await isModRemovedFromDisk())
                            ) {
                                watcher.cleaning = true;
                                try {
                                    await performFullUninstallCleanup();
                                    watcher.cleaned = true;
                                } catch (err) {
                                    console.error(`[Sine:${SCRIPT_NAME}] 卸载彻底清理异常:`, err);
                                } finally {
                                    watcher.cleaning = false;
                                    watcher.dispose();
                                }
                            }
                        }
                    }
            );
        };

        const prevUnload = watcher.unloadListeners.get(window);
        if (prevUnload) {
            try {
                window.removeEventListener("unload", prevUnload);
            } catch (_) {}
        }
        const onWindowUnload = () => {
            watcher.windows.delete(window);
            watcher.unloadListeners.delete(window);
            if (watcher.owner !== window) {
                return;
            }
            let nextEntry = null;
            for (const entry of watcher.windows) {
                if (entry[0] && !entry[0].closed) {
                    nextEntry = entry;
                    if (entry[0].location?.href === "chrome://browser/content/browser.xhtml") {
                        break;
                    }
                }
            }
            if (nextEntry) {
                nextEntry[1]();
            } else {
                watcher.dispose();
            }
        };
        watcher.windows.set(window, armFromCurrentWindow);
        watcher.unloadListeners.set(window, onWindowUnload);
        window.addEventListener("unload", onWindowUnload, { once: true });

        if (!watcher.handle || watcher.owner === window || (preferOwner && watcher.owner?.location?.href !== "chrome://browser/content/browser.xhtml")) {
            armFromCurrentWindow();
        }
        return watcher;
    }

    let activeFallbackUninstallTimer = null;
    function scheduleFallbackUninstallCheck() {
        let attempts = 0;
        const delays = [120, 400, 1200];
        const checkNext = () => {
            const delay = delays[attempts++];
            if (delay === undefined) {
                activeFallbackUninstallTimer = null;
                return;
            }
            try {
                const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
                activeFallbackUninstallTimer = timer;
                timer.initWithCallback(
                    {
                        async notify() {
                            if (activeFallbackUninstallTimer === timer) {
                                activeFallbackUninstallTimer = null;
                            }
                            if (await isModRemovedFromDisk()) {
                                await performFullUninstallCleanup();
                                return;
                            }
                            checkNext();
                        },
                    },
                    delay,
                    Ci.nsITimer.TYPE_ONE_SHOT
                );
            } catch (_) {
                activeFallbackUninstallTimer = null;
            }
        };
        checkNext();
    }

    const MOD_FACTORY_KEY = "__tabsTreeModFactory";
    const SUBMOD_BASE_URI = `chrome://sine/content/${MOD_ID}/JS/tabs_tree/`;
    const SUBMOD_CACHE_BUSTER = Date.now();

    /** 通过 Services.scriptloader 按需加载内部子模块并注入最小依赖，避免多文件全局命名冲突。 */
    function loadSubmodule(filename, deps) {
        delete window[MOD_FACTORY_KEY];
        delete globalThis[MOD_FACTORY_KEY];
        try {
            Services.scriptloader.loadSubScriptWithOptions(
                `${SUBMOD_BASE_URI}${filename}?v=${SUBMOD_CACHE_BUSTER}`,
                { target: window, ignoreCache: true }
            );
            const factory = window[MOD_FACTORY_KEY] || globalThis[MOD_FACTORY_KEY];
            if (typeof factory !== "function") {
                throw new Error(`[Sine:${SCRIPT_NAME}] 子模块未导出有效工厂函数: ${filename}`);
            }
            return factory(deps);
        } finally {
            delete window[MOD_FACTORY_KEY];
            delete globalThis[MOD_FACTORY_KEY];
        }
    }

    // -------------------------------------------------------------------------
    // 分支一：设置页 (about:preferences) — 仅挂接轻量多语言观察器翻译模组卡片与配置弹窗
    // -------------------------------------------------------------------------
    const pageHref = String(window.location?.href || "");
    const isSettingsWindow =
        pageHref.startsWith("about:preferences") ||
        pageHref.startsWith("chrome://browser/content/preferences/");

    if (isSettingsWindow) {
        try {
            globalThis[PREFS_I18N_CONTROLLER_KEY]?.destroy?.();
        } catch (_) {}

        const watcher = ensureUninstallWatcher(false);
        const i18n = loadSubmodule("i18n.js", { Services });
        let settingsStopped = false;
        const unwatchSettings = i18n.watchSettingsDoc(document, window.MutationObserver);
        const resolveSettingsHostCtx = () => {
            const topBrowserWin =
                window.browsingContext?.topChromeWindow ||
                Services.wm?.getMostRecentWindow?.("navigator:browser") ||
                null;
            const ctrl = topBrowserWin?.gTabsTree || null;
            const embedder = window.browsingContext?.embedderElement || null;
            const hostTab =
                (embedder && topBrowserWin?.gBrowser?.getTabForBrowser?.(embedder)) || null;
            return { ctrl, hostTab };
        };
        const isSineInteractTarget = (target) =>
            typeof target?.closest === "function" &&
            Boolean(
                target.closest(
                    "#sineInstalledGroup, #sineInstallationGroup, #SineModsCategory, .sineItem, .sineItemPreferenceDialog"
                )
            );
        const onSinePointerGesture = (event) => {
            if (settingsStopped || (event.button != null && event.button > 1)) {
                return;
            }
            const { ctrl, hostTab } = resolveSettingsHostCtx();
            if (!ctrl) {
                return;
            }
            if (hostTab && isSineInteractTarget(event.target)) {
                ctrl.noteSinePrefsOpenerTab?.(hostTab);
            } else {
                ctrl.clearSinePrefsOpenerTab?.();
            }
        };
        const onSineKeydownGesture = (event) => {
            if (settingsStopped) {
                return;
            }
            const { ctrl, hostTab } = resolveSettingsHostCtx();
            if (!ctrl) {
                return;
            }
            if (
                !event.ctrlKey &&
                !event.metaKey &&
                !event.altKey &&
                (event.key === "Enter" || event.key === " ")
            ) {
                if (hostTab && isSineInteractTarget(event.target)) {
                    ctrl.noteSinePrefsOpenerTab?.(hostTab);
                }
                return;
            }
            if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Escape") {
                ctrl.clearSinePrefsOpenerTab?.();
            }
        };
        const onSineConfigureClick = (event) => {
            if (settingsStopped) {
                return;
            }
            const { ctrl, hostTab } = resolveSettingsHostCtx();
            if (!ctrl) {
                return;
            }
            if (hostTab && isSineInteractTarget(event.target)) {
                ctrl.noteSinePrefsOpenerTab?.(hostTab);
            }
            const card = event.target?.closest?.(".sineItem");
            const btn = card ? event.target?.closest?.(".sineItemConfigureButton") : null;
            if (btn && card.getAttribute("mod-id") === MOD_ID && ctrl.openSettings) {
                event.preventDefault();
                event.stopImmediatePropagation();
                void ctrl.openSettings();
            }
        };
        window.addEventListener("pointerdown", onSinePointerGesture, true);
        window.addEventListener("mousedown", onSinePointerGesture, true);
        window.addEventListener("keydown", onSineKeydownGesture, true);
        window.addEventListener("click", onSineConfigureClick, true);
        const localePrefObs = {
            observe: (_subject, topic, data) => {
                if (
                    !settingsStopped &&
                    topic === "nsPref:changed" &&
                    (data === "intl.locale.requested" || data === `${PREF_BRANCH}language`)
                ) {
                    i18n.applyToSettingsDoc(document);
                }
            },
        };
        const appLocaleObs = {
            observe: () => {
                if (!settingsStopped) {
                    i18n.applyToSettingsDoc(document);
                }
            },
        };
        try {
            Services.prefs.addObserver?.("intl.locale.requested", localePrefObs);
            Services.prefs.addObserver?.(`${PREF_BRANCH}language`, localePrefObs);
            Services.obs.addObserver?.(appLocaleObs, "intl:app-locales-changed");
        } catch (_) {}

        const destroySettingsI18n = () => {
            if (settingsStopped) {
                return;
            }
            settingsStopped = true;
            window.removeEventListener("unload", destroySettingsI18n);
            window.removeEventListener("pointerdown", onSinePointerGesture, true);
            window.removeEventListener("mousedown", onSinePointerGesture, true);
            window.removeEventListener("keydown", onSineKeydownGesture, true);
            window.removeEventListener("click", onSineConfigureClick, true);
            try {
                Services.prefs.removeObserver?.("intl.locale.requested", localePrefObs);
                Services.prefs.removeObserver?.(`${PREF_BRANCH}language`, localePrefObs);
                Services.obs.removeObserver?.(appLocaleObs, "intl:app-locales-changed");
            } catch (_) {}
            unwatchSettings();
            if (globalThis[PREFS_I18N_CONTROLLER_KEY]?.destroy === destroySettingsI18n) {
                delete globalThis[PREFS_I18N_CONTROLLER_KEY];
            }
            if (!watcher?.handle && !window.closed) {
                scheduleFallbackUninstallCheck();
            }
        };
        globalThis[PREFS_I18N_CONTROLLER_KEY] = Object.freeze({ destroy: destroySettingsI18n });
        window.addEventListener("unload", destroySettingsI18n, { once: true });
        try {
            (window.addUnloadListener || globalThis.addUnloadListener)?.(destroySettingsI18n);
        } catch (_) {}
        return;
    }

    // -------------------------------------------------------------------------
    // 分支二：主浏览器窗口 (browser.xhtml) — 启动树标签页完整控制器
    // -------------------------------------------------------------------------
    if (pageHref !== "chrome://browser/content/browser.xhtml" || !window.gBrowser) {
        return;
    }

    const browserWatcher = ensureUninstallWatcher(true);

    // 若窗口中已存在旧控制器（如热重载直接执行本文件），先彻底卸载旧实例
    try {
        globalThis[CONTROLLER_KEY]?.destroy?.();
    } catch (err) {
        console.error(`[Sine:${SCRIPT_NAME}] 清理旧实例失败:`, err);
        return;
    }

    // =========================================================================
    // 【加载模块化子文件：本地化、常量/样式、树模型、渲染器、持久化、拖拽与 UI】
    // =========================================================================

    const i18n = loadSubmodule("i18n.js", { Services });
    let aiOrganizerInstance = null;
    const getAiOrganizer = () => {
        if (!aiOrganizerInstance) {
            aiOrganizerInstance = loadSubmodule("ai.js", {
                Services,
                i18n,
                fetch: window.fetch?.bind(window),
                AbortController: window.AbortController,
            });
        }
        return aiOrganizerInstance;
    };
    const C = loadSubmodule("constants.js", { SCRIPT_NAME, Services, document, i18n });
    const {
        ATTR,
        STATUS_ATTRS,
        CHILD_ATTENTION_SELECTOR,
        tabNeedsAttention,
        INDENT_PX,
        MAX_DEPTH_WALK,
        SECTION_CLASS,
        TREE_COLORS,
        INCLUDE_PARENT_IN_COUNT,
        NAVIGATOR_ENABLED,
        SIDEBAR_PREVIEW_ID,
        TAB_FAVICON_PAINT_PROPS,
        TAB_FAVICON_STYLE_PROPS,
        FIXED_TREE_COLORS,
        getFixedTreeColor,
        getMaxTreeDepth,
        getTreeStandaloneOrder,
        isOptEnabled,
        SHORTCUTS,
        TAB_EVENTS,
        VIRTUAL_GROUP_ICON,
        VIRTUAL_PAGE_VERSION,
        VIRTUAL_PAGE_FALLBACK_ICON,
        CHILD_PAGE_FALLBACK_ICON,
        TAB_DEPOSIT_INTENT_KEY,
        TAB_SORT_MODES,
        DEFAULT_SORT_MODE,
        VIEW_COUNT_RETENTION_MS,
        DEFAULT_VIEW_COUNT_WINDOW,
        resolveViewCountWindow,
        parseSortModeSpec,
        resolveGroupColorHex,
        makeTintedFolderDataUri,
        unwrapTabIcon,
        isDummyTabIcon,
        isTabStripSafeIcon,
        needsAsyncIconResolution,
        prettySourceHost,
        DEFAULT_TAB_FAVICON,
        resolveTabFaviconSpec,
        adaptSvgTextForImg,
        adaptSvgUriForImg,
        arrayBufferToBase64,
        formatNoticeTooltip,
        makeVirtualGroupURI,
        STYLE_URI,
        setAttr,
        isSidebarExpanded,
        isSidebarRtl,
    } = C;

    const Tree = loadSubmodule("tree.js", { C, document, gBrowser });
    const Renderer = loadSubmodule("renderer.js", { C, window, document, gBrowser });
    const Store = loadSubmodule("store.js", { C, window, document, gBrowser, Services, SessionStore });
    const DragAndDrop = loadSubmodule("dnd.js", { C, SCRIPT_NAME, patchMethod, window, document, gBrowser });
    const {
        createTreeMenu,
        createShortcuts,
        createNoticeToast,
        openModSettings,
        applySettingsTabIcon,
        findExistingSettingsEntry,
    } = loadSubmodule(
        "ui.js",
        {
            C,
            MOD_ID,
            window,
            document,
            gBrowser,
            Services,
            SessionStore,
        }
    );
    const createParentNavigator = loadSubmodule("navigator.js", {
        C,
        Services,
        document,
        window,
        gBrowser,
        openModSettings,
    });
    const { createTabHistoryFeature, removeWidgetsForUninstall } = loadSubmodule("history.js", {
        C,
        Services,
        document,
        window,
        gBrowser,
        SessionStore,
    });

    // =========================================================================
    // 【模块 6：主控制器 (TabsTree)】
    // =========================================================================

    const MAX_CLOSED_META = 128;
    const MAX_TAB_VIEW_EVENTS = 5000;
    const TAB_HOVER_EXPAND_DELAY_MS = 500;
    const TD_CONSUMED_STORE_KEY = Symbol.for("TabsTree.TabDepositConsumed.v1");
    const TD_INTENT_TTL_MS = 90000;

    function getTdConsumedStore() {
        const ep = getExtensionParent();
        const host = ep || Services;
        if (!host[TD_CONSUMED_STORE_KEY]) {
            host[TD_CONSUMED_STORE_KEY] = new Map();
        }
        return host[TD_CONSUMED_STORE_KEY];
    }

    const NAVIGATOR_TOGGLE_WIDGET_ID = "tt-navigator-toggle-button";
    const NAVIGATOR_TOGGLE_PREF = "toolbarShowNavigatorToggle";

    function getNavigatorToggleCUI() {
        if (window.CustomizableUI) {
            return window.CustomizableUI;
        }
        try {
            return (
                globalThis.ChromeUtils?.importESModule?.(
                    "resource:///modules/CustomizableUI.sys.mjs"
                )?.CustomizableUI ?? null
            );
        } catch (_) {
            return null;
        }
    }

    function scrubWidgetFromUiCustomizationState(widgetId) {
        if (!widgetId) {
            return;
        }
        try {
            const raw = Services.prefs.getStringPref("browser.uiCustomization.state", "");
            if (!raw || !raw.includes(widgetId)) {
                return;
            }
            const parsed = JSON.parse(raw);
            let changed = false;
            if (parsed?.placements && typeof parsed.placements === "object") {
                for (const [area, list] of Object.entries(parsed.placements)) {
                    if (Array.isArray(list) && list.includes(widgetId)) {
                        parsed.placements[area] = list.filter((id) => id !== widgetId);
                        changed = true;
                    }
                }
            }
            if (Array.isArray(parsed?.seen) && parsed.seen.includes(widgetId)) {
                parsed.seen = parsed.seen.filter((id) => id !== widgetId);
                changed = true;
            }
            if (changed) {
                Services.prefs.setStringPref("browser.uiCustomization.state", JSON.stringify(parsed));
            }
        } catch (_) {}
    }

    function getNavigatorToggleButtonText() {
        const navLabel =
            i18n?.strings?.navigatorToolbar?.buttonLabel ||
            i18n?.strings?.navigator?.title ||
            i18n?.strings?.menu ||
            "Navigation Panel";
        let shortcutText = "";
        try {
            const navDef = SHORTCUTS?.DEFS?.find?.((d) => d.actionId === "navigator" || d.prefProp === "shortcutNavigator");
            const spec = navDef ? SHORTCUTS.readPref(Services, navDef) : null;
            shortcutText = spec ? SHORTCUTS.format(spec) : "";
        } catch (_) {}
        const tooltip = shortcutText ? `${navLabel} (${shortcutText})` : navLabel;
        return { label: navLabel, tooltip };
    }

    function updateNavigatorToggleButtonEl(doc, btn) {
        if (!doc || !btn) {
            return;
        }
        const { label, tooltip } = getNavigatorToggleButtonText();
        btn.setAttribute("label", label);
        btn.setAttribute("aria-label", label);
        btn.setAttribute("tooltiptext", tooltip);
        const isOpen = Boolean(doc.documentElement?.hasAttribute?.("tt-nav-open"));
        if (isOpen) {
            btn.setAttribute("open", "true");
            btn.setAttribute("checked", "true");
            btn.setAttribute("aria-pressed", "true");
        } else {
            btn.removeAttribute("open");
            btn.removeAttribute("checked");
            btn.setAttribute("aria-pressed", "false");
        }
    }

    function syncAllNavigatorToggleButtons() {
        try {
            const winEnum = Services?.wm?.getEnumerator?.("navigator:browser");
            while (winEnum?.hasMoreElements?.()) {
                const win = winEnum.getNext();
                if (!win || win.closed) {
                    continue;
                }
                const btn = win.document?.getElementById?.(NAVIGATOR_TOGGLE_WIDGET_ID);
                if (btn) {
                    updateNavigatorToggleButtonEl(win.document, btn);
                }
            }
        } catch (_) {}
    }

    function buildNavigatorToggleButton(doc) {
        const btn = doc.createXULElement("toolbarbutton");
        btn.id = NAVIGATOR_TOGGLE_WIDGET_ID;
        btn.className = "toolbarbutton-1 chromeclass-toolbar-additional";
        btn.setAttribute("removable", "true");
        btn.setAttribute("overflows", "false");
        btn.setAttribute("context", "");
        updateNavigatorToggleButtonEl(doc, btn);
        btn.addEventListener("command", () => {
            doc?.defaultView?.gTabsTree?.toggleNavigatorFromToolbar?.();
        });
        return btn;
    }

    function removeNavigatorToolbarWidget({ clearPlacement = false } = {}) {
        const cui = getNavigatorToggleCUI();
        if (cui) {
            if (clearPlacement) {
                try {
                    cui.removeWidgetFromArea?.(NAVIGATOR_TOGGLE_WIDGET_ID);
                } catch (_) {}
            }
            try {
                cui.destroyWidget?.(NAVIGATOR_TOGGLE_WIDGET_ID);
            } catch (_) {}
        }
        if (clearPlacement) {
            scrubWidgetFromUiCustomizationState(NAVIGATOR_TOGGLE_WIDGET_ID);
        }
        try {
            const winEnum = Services?.wm?.getEnumerator?.("navigator:browser");
            while (winEnum?.hasMoreElements?.()) {
                const win = winEnum.getNext();
                win?.document?.getElementById?.(NAVIGATOR_TOGGLE_WIDGET_ID)?.remove?.();
                win?.document?.getElementById?.("tt-navigator-toggle-tooltip")?.remove?.();
            }
        } catch (_) {}
        document?.getElementById?.(NAVIGATOR_TOGGLE_WIDGET_ID)?.remove?.();
        document?.getElementById?.("tt-navigator-toggle-tooltip")?.remove?.();
    }

    function syncNavigatorToolbarWidget() {
        if (!isOptEnabled(NAVIGATOR_TOGGLE_PREF, false)) {
            removeNavigatorToolbarWidget({ clearPlacement: true });
            return;
        }
        const cui = getNavigatorToggleCUI();
        if (!cui) {
            return;
        }
        const hadPlacement = Boolean(cui.getPlacementOfWidget?.(NAVIGATOR_TOGGLE_WIDGET_ID));
        const existing = cui.getWidget?.(NAVIGATOR_TOGGLE_WIDGET_ID);
        if (!existing || existing.provider !== cui.PROVIDER_API) {
            try {
                cui.createWidget({
                    id: NAVIGATOR_TOGGLE_WIDGET_ID,
                    type: "custom",
                    defaultArea: cui.AREA_NAVBAR,
                    onBuild: (doc) => buildNavigatorToggleButton(doc),
                });
            } catch (_) {}
        }
        if (!hadPlacement && !cui.getPlacementOfWidget?.(NAVIGATOR_TOGGLE_WIDGET_ID)) {
            const anchorPlacement =
                cui.getPlacementOfWidget?.("sidebar-button") ||
                cui.getPlacementOfWidget?.("forward-button") ||
                cui.getPlacementOfWidget?.("back-button");
            const insertPos =
                anchorPlacement?.area === cui.AREA_NAVBAR
                    ? anchorPlacement.position + 1
                    : undefined;
            try {
                cui.addWidgetToArea?.(NAVIGATOR_TOGGLE_WIDGET_ID, cui.AREA_NAVBAR, insertPos);
            } catch (_) {}
        }
        syncAllNavigatorToggleButtons();
    }

    class TabsTree {
        tree = new Tree();
        renderer = new Renderer(this.tree);
        store = new Store(
            () => this.scheduleFlush(),
            (tab) => this.#ancestorIdsForStore(tab),
            (tab, state) => this.#onVirtualRestore(tab, state),
            (tab) => this.#getVirtualMeta(tab, false),
            (tab) => this.#waitingTargetsForStore(tab),
            (tab) => this.#getPersistedAiNamedTitle(tab),
            (tab, title) => this.#onAiNamedRegularRestore(tab, title)
        );
        dnd = new DragAndDrop(
            this.tree,
            (nodes) => {
                if (nodes) {
                    for (const n of nodes) {
                        this.#clearWaiter(n);
                        if (this.tree.parentOf(n)) {
                            this.#clearCustomTreeColorAttrs(n);
                        }
                    }
                }
                this.scheduleFlush();
            },
            (node) => {
                this.tree.setCollapsedAttr(node, false);
                this.rebuild(true);
            },
            () => this.rebuild(true),
            (reason, options) => {
                if (reason) {
                    this.notifyInvalid(reason, options);
                } else {
                    this.#noticeToast?.hide();
                }
            }
        );

        // -------- 微任务批处理队列与运行态标志 --------
        #flushQueued = false;
        #flushGeneration = 0;
        #statusRefreshQueued = false;
        #twistyHoverTab = null;
        #collapsedTabHoverEl = null;
        #collapsedCountPress = null;
        #parentNavigator = null;
        #tabHistory = null;
        #treeMenu = null;
        #shortcuts = null;
        #noticeToast = createNoticeToast();
        #hoverExpandTarget = null;
        #hoverExpandTimer = null;
        #hoverPreviewTarget = null;
        #hoverPreviewTimer = null;
        #hoverPreviewHideTimer = null;
        #hoverPreviewAnchorNode = null;
        #hoverPreviewRootEl = null;
        #hoverPreviewScrollEl = null;
        #hoverPreviewTargets = new WeakMap();
        #hoverPreviewTrackingCleanup = null;
        #deferredHoverRestoreTimer = null;
        #scrollRevealToken = 0;
        #pendingOpens = new Set();
        #pendingRestores = new Set();
        #pendingMoves = new Set();
        #pendingGrouped = new Set();
        #pendingFlashes = new Set();

        // -------- 跨时序恢复、关闭兜底与待认领队列 --------
        #waitingForParent = new Map();
        #waiterEntry = new WeakMap();
        #closedMeta = new Map();
        #closedChildCounts = new Map();
        #waitSeq = 0;
        #spawnChain = new WeakMap();

        // -------- 固定页虚拟分组状态与图标解析缓存 --------
        #pinnedGroups = new WeakMap();
        #sourceGroups = new Map();
        #tdBoundTabs = new WeakSet();
        #tdBatchTabs = new Map();
        #tdWaitingChildren = new Map();
        #tdPendingCollapsed = new WeakSet();
        #tabInitialUrls = new WeakMap();
        #tabOpenTimes = new WeakMap();
        #tabCreatedTimes = new WeakMap();
        #tabCreatedSeq = new WeakMap();
        #tabLastAccessTimes = new WeakMap();
        #tabViewCounts = new WeakMap();
        #nextCreatedSeq = 1;
        #virtualMeta = new WeakMap();
        #lastCardPayloads = new WeakMap();
        #virtualChildTargets = new WeakMap();
        #populatedVirtualGroups = new WeakSet();
        #closedVirtualSnapshots = new Map();
        #revivingVirtualAncestors = false;
        #creatingVirtualGroup = false;
        #cleaningVirtualGroups = false;
        #applyingVirtualVisuals = false;
        #activeVirtualSyncQueued = false;
        #virtualRepairTimers = new Map();
        #virtualIconTokens = new WeakMap();
        #iconDataUriCache = new Map();
        #iconInflight = new Map();
        #placesUtilsRef = undefined;
        #tabFaviconSpecCache = new WeakMap();
        #adaptedSvgUriCache = new Map();
        #virtualIconSigIds = new Map();
        #nextVirtualIconSigId = 1;

        // -------- 焦点、预览悬停与通信桥接生命周期 --------
        #activeTab = null;
        #previewTab = null;
        #hoveredVirtualCardItem = null;
        #virtualFrameBridge = null;
        #delayedSwitchBridge = null;
        #scrollPersistence = null;
        #restoringStartupScroll = false;
        #expandingClose = false;
        #expandingRemoveTabs = false;
        #expandingTreeMove = false;
        #explicitMovedNodes = new Set();
        #explicitMovedTreeParents = new WeakMap();
        #adoptingOutTabs = new WeakSet();
        #adoptingOutAdoptedIds = new Set();
        #adoptingOutStateSnapshots = new WeakMap();
        #pendingAdoptedOutClosures = [];
        #suppressCloseFlush = 0;
        #pendingFlushAfterCloseBatch = false;
        #silentCloseTabs = new WeakSet();
        #deferredCloseBatches = new WeakMap();
        #activeCloseBatchParents = new WeakMap();
        #closeBatchCleanups = new Set();
        #aiOrganizing = false;
        #aiAbortController = null;
        #aiBatchSeq = 0;
        #manualFolderColorCursor = 0;
        #inlineRenameTimer = null;
        #activeFallbackRename = null;
        #tabAutoIds = new WeakMap();
        #nextTabAutoId = 1;
        #treeAutoRenameStates = new Map();
        #aiNamedRegularTabs = new WeakSet();
        #aiNamedRegularTitles = new WeakMap();
        #pendingInitialAiNameRoots = new WeakSet();
        #autoRenameQueue = [];
        #autoRenameActiveCount = 0;
        #pendingPrefsOpenerTab = null;
        #pendingPrefsOpenerTimer = null;
        #creatingTabOpenerOverride = null;
        #pendingRafs = new Set();
        #cleanups = [];
        #stopped = false;
        #onStop;
        #onBeforeTabClose = (event) => {
            if (!this.#stopped && event.target) {
                this.#beforeTabClose(event.target);
            }
        };

        constructor(onStop) {
            this.#onStop = onStop;
        }

        stop() {
            this.#onStop?.();
        }

        #ensureParentNavigator() {
            if (this.#stopped) {
                return null;
            }
            this.#parentNavigator ??= createParentNavigator();
            return this.#parentNavigator;
        }

        /** 初始化事件监听、Zen 原生补丁、快捷键/右键菜单，并恢复当前窗口已有会话树状态。 */
        init() {
            syncNavigatorToolbarWidget();
            this.#activeTab = gBrowser.selectedTab;
            this.#tabHistory = createTabHistoryFeature(this);
            const syncParentNavigator = () => {
                if (isOptEnabled(NAVIGATOR_ENABLED) || isOptEnabled(NAVIGATOR_TOGGLE_PREF, false)) {
                    this.#ensureParentNavigator();
                } else {
                    this.#parentNavigator?.destroy();
                    this.#parentNavigator = null;
                }
            };
            syncParentNavigator();
            this.#cleanups.push(() => {
                this.#cancelPendingInlineRename();
                this.#closeSortConfirmModal?.();
                this.#parentNavigator?.destroy();
                this.#parentNavigator = null;
                this.#tabHistory?.destroy?.();
                this.#tabHistory = null;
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
                    removeNavigatorToolbarWidget({ clearPlacement: false });
                }
            });
            document.documentElement.style.setProperty("--tt-indent-step", `${INDENT_PX}px`);
            const syncCmiZenUiFlag = () => {
                let isZenUi = false;
                try {
                    isZenUi = Services.prefs.getIntPref("cmi-Switch-Icon-Package", 0) === 2;
                } catch (_) {}
                document.documentElement.toggleAttribute("tt-cmi-zenui", isZenUi);
            };
            syncCmiZenUiFlag();
            const cmiPrefObs = {
                observe: (subject, topic, data) => {
                    if (!this.#stopped && topic === "nsPref:changed" && data === "cmi-Switch-Icon-Package") {
                        syncCmiZenUiFlag();
                    }
                },
            };
            const optPrefObs = {
                observe: (subject, topic, data) => {
                    if (
                        !this.#stopped &&
                        topic === "nsPref:changed" &&
                        typeof data === "string" &&
                        data.startsWith(PREF_BRANCH)
                    ) {
                        if (data === `${PREF_BRANCH}language`) {
                            this.#onLocaleChanged();
                            return;
                        }
                        if (data === `${PREF_BRANCH}themeType`) {
                            return;
                        }
                        if (data === PREF_BRANCH + NAVIGATOR_ENABLED) {
                            syncParentNavigator();
                            return;
                        }
                        if (data === PREF_BRANCH + NAVIGATOR_TOGGLE_PREF) {
                            syncNavigatorToolbarWidget();
                            syncParentNavigator();
                            return;
                        }
                        if (
                            data.startsWith(`${PREF_BRANCH}navigatorShow`) ||
                            data.startsWith(`${PREF_BRANCH}navigatorMoreShow`)
                        ) {
                            this.#parentNavigator?.refreshControls?.();
                            return;
                        }
                        if (
                            data.startsWith(`${PREF_BRANCH}menuShow`) ||
                            data.startsWith(`${PREF_BRANCH}menuMoreShow`)
                        ) {
                            return;
                        }
                        if (data === `${PREF_BRANCH}sortTabsMode` || data === `${PREF_BRANCH}navSortViewMode`) {
                            this.#parentNavigator?.refreshSortState?.();
                            return;
                        }
                        if (data === `${PREF_BRANCH}viewCountWindow`) {
                            this.#parentNavigator?.refreshSortState?.();
                            this.#parentNavigator?.refresh?.();
                            this.#parentNavigator?.refreshSelection?.();
                            return;
                        }
                        if (data === `${PREF_BRANCH}autoSortByViewCount`) {
                            return;
                        }
                        if (data === `${PREF_BRANCH}hoverAutoExpand`) {
                            if (!isOptEnabled("hoverAutoExpand", false) || isOptEnabled("hoverPreview", true)) {
                                this.#restoreHoverCollapsed();
                            }
                            return;
                        }
                        if (data === `${PREF_BRANCH}hoverPreview`) {
                            if (isOptEnabled("hoverPreview", true)) {
                                this.#restoreHoverCollapsed();
                            } else {
                                this.#hideSidebarTreePreview({ immediate: true });
                            }
                            return;
                        }
                        if (data === `${PREF_BRANCH}restoreScrollPosition`) {
                            this.#scrollPersistence?.onPrefChanged?.();
                            return;
                        }
                        if (data === SCROLL_FALLBACK_PREF) {
                            return;
                        }
                        if (data.startsWith(`${PREF_BRANCH}toolbarShowTab`)) {
                            this.#tabHistory?.syncUI?.();
                            return;
                        }
                        if (data.startsWith(`${PREF_BRANCH}shortcut`)) {
                            this.#shortcuts?.refresh?.();
                            this.#treeMenu?.syncShortcuts?.();
                            this.#tabHistory?.syncUI?.();
                            syncAllNavigatorToggleButtons();
                            return;
                        }
                        if (data.startsWith(`${PREF_BRANCH}ai`)) {
                            this.#parentNavigator?.refreshAiState?.();
                            this.#syncAllTreesAutoRename();
                            return;
                        }
                        this.rebuild();
                        if (data === PREF_BRANCH + INCLUDE_PARENT_IN_COUNT) {
                            // 等其他窗口也刷新侧栏角标后，再同步当前打开的面板。
                            queueMicrotask(() => this.#parentNavigator?.refreshCounts());
                        }
                    }
                },
            };
            const localePrefObs = {
                observe: (subject, topic, data) => {
                    if (!this.#stopped && topic === "nsPref:changed" && data === "intl.locale.requested") {
                        this.#onLocaleChanged();
                    }
                },
            };
            const appLocaleObs = {
                observe: () => {
                    if (!this.#stopped) {
                        this.#onLocaleChanged();
                    }
                },
            };
            try {
                Services.prefs.addObserver("cmi-Switch-Icon-Package", cmiPrefObs);
                Services.prefs.addObserver(PREF_BRANCH, optPrefObs);
                Services.prefs.addObserver?.("intl.locale.requested", localePrefObs);
                Services.obs.addObserver?.(appLocaleObs, "intl:app-locales-changed");
            } catch (_) {}
            // 在捕获阶段先于 tabContainer 上的 SessionStore.#onTabClose 执行，确保 extData/关闭顺序完整
            window.addEventListener("TabClose", this.#onBeforeTabClose, true);
            for (const type of TAB_EVENTS) {
                window.addEventListener(type, this);
            }
            window.addEventListener("mousedown", this, true);
            window.addEventListener("mouseup", this, true);
            window.addEventListener("click", this, true);
            window.addEventListener("dblclick", this, true);
            window.addEventListener("contextmenu", this, true);
            window.addEventListener("mouseover", this, true);
            window.addEventListener("mousemove", this, true);
            window.addEventListener("mouseout", this, true);
            const customIconObserver =
                typeof window.MutationObserver === "function"
                    ? new window.MutationObserver((mutations) => {
                          if (this.#stopped) {
                              return;
                          }
                          const selected = gBrowser.selectedTab;
                          if (!selected?.hasAttribute?.(ATTR.virtualGroup)) {
                              return;
                          }
                          for (const m of mutations) {
                              if (m.target && m.target !== selected) {
                                  this.#scheduleActiveVirtualSync();
                                  break;
                              }
                          }
                      })
                    : null;
            try {
                customIconObserver?.observe(gBrowser.tabContainer, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: [
                        "data-custom-favicon",
                        "data-custom-favicon-type",
                        "data-td-icon-tone",
                    ],
                });
            } catch (_) {}
            const onWindowBlurHidePreview = () => {
                this.#collapsedCountPress = null;
                this.#setTwistyHover(null);
                this.#setCollapsedTabHover(null);
                this.#hideSidebarTreePreview({ immediate: true });
            };
            const onTabStripWheelHidePreview = () => {
                this.#collapsedCountPress = null;
                this.#setTwistyHover(null);
                this.#setCollapsedTabHover(null);
                this.#hideSidebarTreePreview({ immediate: true });
            };
            window.addEventListener("blur", onWindowBlurHidePreview);
            gBrowser.tabContainer?.addEventListener?.("wheel", onTabStripWheelHidePreview, { passive: true });
            this.#cleanups.push(
                () => {
                    window.removeEventListener("blur", onWindowBlurHidePreview);
                    gBrowser.tabContainer?.removeEventListener?.("wheel", onTabStripWheelHidePreview);
                    this.#destroySidebarTreePreview();
                    try {
                        customIconObserver?.disconnect();
                    } catch (_) {}
                    try {
                        Services.prefs.removeObserver("cmi-Switch-Icon-Package", cmiPrefObs);
                        Services.prefs.removeObserver(PREF_BRANCH, optPrefObs);
                        Services.prefs.removeObserver?.("intl.locale.requested", localePrefObs);
                        Services.obs.removeObserver?.(appLocaleObs, "intl:app-locales-changed");
                    } catch (_) {}
                    document.documentElement.removeAttribute("tt-cmi-zenui");
                    window.removeEventListener("TabClose", this.#onBeforeTabClose, true);
                    for (const type of TAB_EVENTS) {
                        window.removeEventListener(type, this);
                    }
                    window.removeEventListener("mousedown", this, true);
                    window.removeEventListener("mouseup", this, true);
                    window.removeEventListener("click", this, true);
                    window.removeEventListener("dblclick", this, true);
                    window.removeEventListener("contextmenu", this, true);
                    window.removeEventListener("mouseover", this, true);
                    window.removeEventListener("mousemove", this, true);
                    window.removeEventListener("mouseout", this, true);
                    this.#collapsedCountPress = null;
                    this.#setTwistyHover(null);
                    this.#setCollapsedTabHover(null);
                    this.#setHoverExpandTarget(null);
                    clearTimeout(this.#deferredHoverRestoreTimer);
                    this.#deferredHoverRestoreTimer = null;
                    this.tree.hoverExpanded.clear();
                },
                this.#attachClosePatches(),
                this.#attachTreeMovePatches(),
                this.#attachVirtualNoUnloadPatches(),
                this.#attachVirtualLabelAndIconPatches(),
                this.#attachSineModsOpenerPatch(),
                this.#attachFocusableItemsPatch(),
                this.#attachOpenAnimationPatch(),
                this.#attachPreviewHook(),
                this.#attachVirtualFrameBridge(),
                this.#attachDelayedSwitchBridge(),
                () => {
                    this.#scrollPersistence?.destroy?.();
                    this.#scrollPersistence = null;
                },
                this.dnd.attach(),
                (this.#treeMenu = createTreeMenu(this)).destroy,
                (this.#shortcuts = createShortcuts(this)).destroy,
                () => this.#noticeToast?.destroy(),
                this.#attachSettingsTabWatcher()
            );

            const allKnownTabs = [
                ...new Set([
                    ...(gBrowser.tabs || []),
                    ...(window.gZenWorkspaces?.allStoredTabs || []),
                ]),
            ].filter((t) => gBrowser.isTab(t) && !t.closing);

            for (const tab of allKnownTabs) {
                this.store.restore(tab);
            }
            for (const tab of allKnownTabs) {
                this.store.pull(tab);
            }
            // 会话重启后若仍保留“等待已关闭父节点撤销还原”的提升子节点，为其续种内存等待队列
            for (const tab of allKnownTabs) {
                const waiting = this.store.waitingOf(tab);
                if (!waiting.length) {
                    continue;
                }
                const node = this.tree.nodeOf(tab);
                if (!this.tree.isNode(node) || this.#waiterEntry.has(node)) {
                    continue;
                }
                const missing = waiting.filter((id) => {
                    const el = document.getElementById(id);
                    return !el || el.closing;
                });
                if (missing.length) {
                    this.#deferWaiter(node, missing, null, this.tree.parentIdOf(node) ?? null);
                }
            }
            const seenVirtualTabs = new Set();
            for (const tab of [...allKnownTabs, ...this.tree.tabsOf(this.tree.allNodes())]) {
                if (!tab || tab.closing || seenVirtualTabs.has(tab) || !tab.hasAttribute?.(ATTR.virtualGroup)) {
                    continue;
                }
                seenVirtualTabs.add(tab);
                const node = this.tree.nodeOf(tab);
                if (this.tree.isNode(node) && this.tree.hasChildren(node)) {
                    this.#populatedVirtualGroups.add(node);
                }
                const meta = this.#getVirtualMeta(tab, true);
                this.#ensureVirtualTabForceLoaded(tab);
                this.#ensureVirtualTabVisuals(tab, true);
                if (
                    meta &&
                    (Boolean(meta.customIcon && !/^data:image\//i.test(meta.customIcon)) ||
                        meta.hasFallbackIcon ||
                        needsAsyncIconResolution(meta.rawOpenerIcon || meta.tabIcon) ||
                        meta.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON)
                ) {
                    void this.#syncVirtualIconAsync(tab, meta);
                }
            }
            const initNow = Date.now();
            for (const tab of [...(gBrowser.tabs || [])]) {
                if (!this.#tabOpenTimes.has(tab)) {
                    this.#tabOpenTimes.set(tab, initNow);
                }
                this.#ensureTabCreatedAt(tab, { fallbackTs: 0 });
                const isSelected = tab === gBrowser.selectedTab;
                if (isSelected) {
                    this.#recordTabLastAccess(tab, initNow);
                }
                this.#ensureTabViewEvents(tab, { initialCount: isSelected ? 1 : 0, now: initNow });
            }
            {
                const entering = new Set();
                const relocatedTails = new Map();
                for (const tab of allKnownTabs) {
                    if (
                        !this.tree.isNode(tab) ||
                        tab.hasAttribute(ATTR.parent) ||
                        tab.hasAttribute(ATTR.virtualGroup) ||
                        this.#tdBoundTabs.has(tab)
                    ) {
                        // 清理旧会话遗留的一次性《标签页仓库》恢复交接键，防止解散标签树后重启被陈旧元数据误重建
                        this.#purgeStaleTabDepositSourceMeta(tab);
                        continue;
                    }
                    const tdInfo = this.#consumeTabDepositContext(tab);
                    if (this.#shouldAttachTabDepositContext(tdInfo)) {
                        const tabNode = this.tree.nodeOf(tab);
                        if (tabNode?.parentElement) {
                            this.#attachTabDepositGroup(
                                tab,
                                tabNode,
                                tabNode.parentElement,
                                tdInfo,
                                relocatedTails,
                                entering
                            );
                        }
                    }
                }
            }
            if (
                !this.#pendingOpens.size &&
                !this.#pendingRestores.size &&
                !this.#pendingMoves.size &&
                !this.#pendingGrouped.size
            ) {
                this.#flushQueued = false;
                this.#flushGeneration++;
            }
            this.rebuild();
            this.#scrollPersistence = this.#attachScrollPositionPersistence();
            this.#delayedSwitchBridge?.syncAll?.();
            this.#refreshOpenSettingsDocs();
        }

        /** 记忆并在打开窗口时恢复垂直标签栏各工作区的滚动浏览位置（受 restoreScrollPosition 开关控制，默认开启）。 */
        #attachScrollPositionPersistence() {
            const self = this;
            let disposed = false;
            let applyingScroll = false;
            let persistTimer = null;
            let settleTimer = null;
            let safetyTimer = null;
            let rafId1 = null;
            let rafId2 = null;
            let recheckRafId = null;
            let readyPromisesSettled = false;
            let startupScrollLocked = false;
            let startupLockedTab = null;
            let startupLockedWorkspaceId = "";
            const lockedScrollTargets = new Map();
            let startupScrollBtnState = null;
            let lastSavedJson = "";
            let hasRestoredInitialSnapshot = false;
            let tabSelectPatch = null;
            const hookedScrollers = new Set();
            const lastLiveScroll = new Map();
            const pendingTargets = new Map();
            let lastActiveDefaultTop = 0;

            const isPrivateWin = () => {
                try {
                    if (window.PrivateBrowsingUtils?.isWindowPrivate?.(window)) {
                        return true;
                    }
                } catch (_) {}
                return document.documentElement?.getAttribute?.("privatebrowsingmode") === "temporary";
            };

            const isAdoptedTabStartupWindow = () => {
                try {
                    const arg0 = window.arguments?.[0];
                    return Boolean(
                        arg0 &&
                            typeof arg0 === "object" &&
                            (arg0.localName === "tab" || arg0.classList?.contains?.("tabbrowser-tab"))
                    );
                } catch (_) {
                    return false;
                }
            };

            const hasOtherOpenNormalBrowserWindows = () => {
                try {
                    const enumerator = Services.wm?.getEnumerator?.("navigator:browser");
                    while (enumerator?.hasMoreElements?.()) {
                        const other = enumerator.getNext();
                        if (!other || other === window || other.closed) {
                            continue;
                        }
                        const otherPriv =
                            other.PrivateBrowsingUtils?.isWindowPrivate?.(other) ||
                            other.document?.documentElement?.getAttribute?.("privatebrowsingmode") === "temporary";
                        if (!otherPriv) {
                            return true;
                        }
                    }
                } catch (_) {}
                return false;
            };

            const resolveInnerScroller = (host) => {
                if (!host) {
                    return null;
                }
                if (host.scrollbox && host.scrollbox !== host) {
                    return host.scrollbox;
                }
                if (host.shadowRoot) {
                    const partBox = host.shadowRoot.querySelector?.("scrollbox");
                    if (partBox) {
                        return partBox;
                    }
                }
                return host;
            };

            const collectScrollEntries = () => {
                const entries = [];
                const seenScrollers = new Set();
                const activeWsId = String(window.gZenWorkspaces?.activeWorkspace || "").trim();
                const wsElements = [...(document.querySelectorAll?.("zen-workspace") || [])];
                for (const wsEl of wsElements) {
                    const wsId = String(wsEl?.id || wsEl?.getAttribute?.("id") || "").trim();
                    const arrow = wsEl?.scrollbox || wsEl?.querySelector?.("arrowscrollbox") || null;
                    const scroller = resolveInnerScroller(arrow);
                    if (!wsId || !scroller || seenScrollers.has(scroller)) {
                        continue;
                    }
                    seenScrollers.add(scroller);
                    const isActive = Boolean(
                        wsEl.hasAttribute?.("active") ||
                            wsEl.active === true ||
                            (activeWsId && activeWsId === wsId)
                    );
                    entries.push({ key: wsId, wsId, arrow, scroller, isActive });
                }
                if (!entries.length) {
                    for (const sec of this.tree.sections()) {
                        const wsId = String(sec?.getAttribute?.("zen-workspace-id") || "").trim();
                        const arrow =
                            (wsId && window.gZenWorkspaces?.workspaceElement?.(wsId)?.scrollbox) ||
                            sec?.closest?.("arrowscrollbox") ||
                            null;
                        const scroller = resolveInnerScroller(arrow);
                        if (!wsId || !scroller || seenScrollers.has(scroller)) {
                            continue;
                        }
                        seenScrollers.add(scroller);
                        const isActive = !activeWsId || activeWsId === wsId;
                        entries.push({ key: wsId, wsId, arrow, scroller, isActive });
                    }
                }
                const fallbackArrow =
                    window.gZenWorkspaces?.activeScrollbox || gBrowser?.tabContainer?.arrowScrollbox || null;
                const fallbackScroller = resolveInnerScroller(fallbackArrow);
                if (fallbackScroller && !seenScrollers.has(fallbackScroller)) {
                    seenScrollers.add(fallbackScroller);
                    entries.push({
                        key: "__default__",
                        wsId: "",
                        arrow: fallbackArrow,
                        scroller: fallbackScroller,
                        isActive: true,
                    });
                }
                const wrapper =
                    document.getElementById?.("zen-tabs-wrapper") || window.gZenUIManager?.tabsWrapper || null;
                if (wrapper && !seenScrollers.has(wrapper)) {
                    seenScrollers.add(wrapper);
                    entries.push({
                        key: "__wrapper__",
                        wsId: "",
                        arrow: null,
                        scroller: wrapper,
                        isActive: true,
                    });
                }
                return entries;
            };

            const normalizeScrollNumber = (val) => {
                const n = Number(val);
                return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
            };

            const parseSnapshot = (raw) => {
                if (!raw || typeof raw !== "string") {
                    return null;
                }
                try {
                    const obj = JSON.parse(raw);
                    if (!obj || typeof obj !== "object") {
                        return null;
                    }
                    const map = new Map();
                    if (obj.workspaces && typeof obj.workspaces === "object") {
                        for (const [k, v] of Object.entries(obj.workspaces)) {
                            const cleanKey = String(k || "").trim();
                            const num = normalizeScrollNumber(v);
                            if (cleanKey && num !== null) {
                                map.set(cleanKey, num);
                            }
                        }
                    }
                    const defTop = normalizeScrollNumber(obj.defaultTop);
                    if (defTop !== null) {
                        map.set("__default__", defTop);
                    }
                    const wrapTop = normalizeScrollNumber(obj.wrapperTop);
                    if (wrapTop !== null && wrapTop > 0) {
                        map.set("__wrapper__", wrapTop);
                    }
                    return map.size ? map : null;
                } catch (_) {
                    return null;
                }
            };

            const readInitialSnapshot = () => {
                let winRaw = "";
                try {
                    winRaw = String(SessionStore?.getCustomWindowValue?.(window, SCROLL_WINDOW_STORE_KEY) || "");
                } catch (_) {}
                const fromWin = parseSnapshot(winRaw);
                if (fromWin) {
                    return fromWin;
                }
                if (isPrivateWin() || isAdoptedTabStartupWindow()) {
                    return null;
                }
                const allowFallback =
                    !hasOtherOpenNormalBrowserWindows() ||
                    Boolean(window.gZenWorkspaces?.currentWindowIsSyncing);
                if (!allowFallback) {
                    return null;
                }
                let prefRaw = "";
                try {
                    prefRaw = String(Services.prefs.getStringPref?.(SCROLL_FALLBACK_PREF, "") || "");
                } catch (_) {}
                return parseSnapshot(prefRaw);
            };

            const clearPersistTimer = () => {
                if (persistTimer !== null) {
                    clearTimeout(persistTimer);
                    persistTimer = null;
                }
            };

            const captureLiveScrollPositions = () => {
                for (const { key, arrow, scroller, isActive } of collectScrollEntries()) {
                    if (pendingTargets.has(key)) {
                        if (!lastLiveScroll.has(key)) {
                            lastLiveScroll.set(key, pendingTargets.get(key));
                        }
                        continue;
                    }
                    if (!scroller || (!scroller.isConnected && !arrow?.isConnected)) {
                        continue;
                    }
                    const clientH = Number(scroller.clientHeight) || 0;
                    const scrollH = Number(scroller.scrollHeight) || 0;
                    if (clientH <= 0 && scrollH <= 0) {
                        continue;
                    }
                    const liveTop = normalizeScrollNumber(scroller.scrollTop) ?? 0;
                    lastLiveScroll.set(key, liveTop);
                    if (isActive && key !== "__wrapper__") {
                        lastActiveDefaultTop = liveTop;
                    }
                }
            };

            const persistNow = ({ forceGlobalPref = false } = {}) => {
                clearPersistTimer();
                if (disposed || this.#stopped || !isOptEnabled("restoreScrollPosition", true)) {
                    return;
                }
                captureLiveScrollPositions();
                const workspaces = {};
                for (const [k, v] of lastLiveScroll) {
                    if (k === "__default__" || k === "__wrapper__") {
                        continue;
                    }
                    workspaces[k] = v;
                }
                const payload = {
                    v: 1,
                    workspaces,
                    defaultTop: lastLiveScroll.get("__default__") ?? lastActiveDefaultTop ?? 0,
                };
                const wrapVal = lastLiveScroll.get("__wrapper__") ?? 0;
                if (wrapVal > 0) {
                    payload.wrapperTop = wrapVal;
                }
                const json = JSON.stringify(payload);
                if (json === lastSavedJson && !forceGlobalPref) {
                    return;
                }
                lastSavedJson = json;
                try {
                    SessionStore?.setCustomWindowValue?.(window, SCROLL_WINDOW_STORE_KEY, json);
                } catch (_) {}
                const startupReady = window.gBrowserInit?.delayedStartupFinished !== false;
                const canWriteGlobalPref =
                    !isPrivateWin() &&
                    !isAdoptedTabStartupWindow() &&
                    (forceGlobalPref || (startupReady && !hasOtherOpenNormalBrowserWindows()));
                if (canWriteGlobalPref) {
                    try {
                        Services.prefs.setStringPref?.(SCROLL_FALLBACK_PREF, json);
                    } catch (_) {}
                }
            };

            const schedulePersist = (delayMs = 160) => {
                if (disposed || this.#stopped || !isOptEnabled("restoreScrollPosition", true)) {
                    return;
                }
                clearPersistTimer();
                persistTimer = setTimeout(() => {
                    persistTimer = null;
                    persistNow();
                }, delayMs);
            };

            const onScrollerScroll = () => {
                if (
                    disposed ||
                    this.#stopped ||
                    applyingScroll ||
                    !isOptEnabled("restoreScrollPosition", true)
                ) {
                    return;
                }
                if (this.#restoringStartupScroll) {
                    if (pendingTargets.size) {
                        applyPending({ settleCompleted: false });
                        if (readyPromisesSettled) {
                            armQuietSettle(450);
                        }
                    }
                    return;
                }
                if (startupScrollLocked && lockedScrollTargets.size) {
                    applyLockedTargets();
                    return;
                }
                captureLiveScrollPositions();
                schedulePersist(160);
                if (startupScrollBtnState) {
                    syncStartupScrollToTabButton({ allowCreate: false });
                }
            };

            const syncScrollerListeners = () => {
                if (disposed || this.#stopped) {
                    return;
                }
                for (const { scroller } of collectScrollEntries()) {
                    if (scroller && !hookedScrollers.has(scroller)) {
                        hookedScrollers.add(scroller);
                        scroller.addEventListener?.("scroll", onScrollerScroll, {
                            capture: true,
                            passive: true,
                        });
                    }
                }
            };

            const applyPending = ({ settleCompleted = false } = {}) => {
                if (
                    disposed ||
                    this.#stopped ||
                    !pendingTargets.size ||
                    !isOptEnabled("restoreScrollPosition", true)
                ) {
                    return;
                }
                applyingScroll = true;
                try {
                    for (const { key, arrow, scroller, isActive } of collectScrollEntries()) {
                        let targetKey = null;
                        if (pendingTargets.has(key)) {
                            targetKey = key;
                        } else if (
                            isActive &&
                            key !== "__wrapper__" &&
                            pendingTargets.has("__default__")
                        ) {
                            targetKey = "__default__";
                        }
                        if (!targetKey || !scroller || (!scroller.isConnected && !arrow?.isConnected)) {
                            continue;
                        }
                        const targetTop = pendingTargets.get(targetKey) ?? 0;
                        const clientH = Number(scroller.clientHeight) || 0;
                        const scrollH = Number(scroller.scrollHeight) || 0;
                        if (clientH <= 0 && scrollH <= 0) {
                            continue;
                        }
                        const maxScroll = Math.max(0, scrollH - clientH);
                        if (targetTop <= 0) {
                            if ((Number(scroller.scrollTop) || 0) !== 0) {
                                scroller.scrollTop = 0;
                            }
                            lastLiveScroll.set(key, 0);
                            if (isActive && key !== "__wrapper__") {
                                lastActiveDefaultTop = 0;
                            }
                            if (settleCompleted || !this.#restoringStartupScroll) {
                                pendingTargets.delete(targetKey);
                                pendingTargets.delete(key);
                            }
                            continue;
                        }
                        if (maxScroll <= 0) {
                            if (
                                isActive &&
                                (settleCompleted || (!this.#restoringStartupScroll && clientH > 0))
                            ) {
                                lastLiveScroll.set(key, 0);
                                pendingTargets.delete(targetKey);
                                pendingTargets.delete(key);
                            }
                            continue;
                        }
                        const desired = Math.min(targetTop, maxScroll);
                        if (Math.abs((Number(scroller.scrollTop) || 0) - desired) > 0.5) {
                            scroller.scrollTop = desired;
                        }
                        lastLiveScroll.set(key, desired);
                        if (isActive && key !== "__wrapper__") {
                            lastActiveDefaultTop = desired;
                        }
                        if (
                            (settleCompleted && isActive) ||
                            (!this.#restoringStartupScroll && (isActive || desired >= targetTop - 1))
                        ) {
                            pendingTargets.delete(targetKey);
                            pendingTargets.delete(key);
                        }
                    }
                } finally {
                    applyingScroll = false;
                }
            };

            const clearStartupTimers = () => {
                if (settleTimer !== null) {
                    clearTimeout(settleTimer);
                    settleTimer = null;
                }
                if (safetyTimer !== null) {
                    clearTimeout(safetyTimer);
                    safetyTimer = null;
                }
                if (rafId1 !== null) {
                    window.cancelAnimationFrame?.(rafId1);
                    rafId1 = null;
                }
                if (rafId2 !== null) {
                    window.cancelAnimationFrame?.(rafId2);
                    rafId2 = null;
                }
                if (recheckRafId !== null) {
                    window.cancelAnimationFrame?.(recheckRafId);
                    recheckRafId = null;
                }
            };

            const armQuietSettle = (delayMs = 650) => {
                if (disposed || this.#stopped || !this.#restoringStartupScroll) {
                    return;
                }
                if (settleTimer !== null) {
                    clearTimeout(settleTimer);
                }
                settleTimer = setTimeout(() => {
                    settleTimer = null;
                    if (!disposed && !this.#stopped && this.#restoringStartupScroll) {
                        finishStartupRestore(false);
                    }
                }, delayMs);
            };

            const scheduleScrollSnapBack = () => {
                if (
                    disposed ||
                    this.#stopped ||
                    !pendingTargets.size ||
                    !isOptEnabled("restoreScrollPosition", true)
                ) {
                    return;
                }
                applyPending({ settleCompleted: false });
                if (typeof window.requestAnimationFrame === "function" && recheckRafId === null) {
                    recheckRafId = window.requestAnimationFrame(() => {
                        recheckRafId = null;
                        if (
                            !disposed &&
                            !this.#stopped &&
                            this.#restoringStartupScroll &&
                            pendingTargets.size &&
                            isOptEnabled("restoreScrollPosition", true)
                        ) {
                            applyPending({ settleCompleted: false });
                        }
                    });
                }
            };

            const applyLockedTargets = () => {
                if (
                    disposed ||
                    this.#stopped ||
                    !startupScrollLocked ||
                    !lockedScrollTargets.size ||
                    !isOptEnabled("restoreScrollPosition", true)
                ) {
                    return;
                }
                applyingScroll = true;
                try {
                    for (const { key, arrow, scroller, isActive } of collectScrollEntries()) {
                        if (!isActive || !scroller || (!scroller.isConnected && !arrow?.isConnected)) {
                            continue;
                        }
                        const targetTop = lockedScrollTargets.has(key)
                            ? lockedScrollTargets.get(key)
                            : key !== "__wrapper__" && lockedScrollTargets.has("__default__")
                              ? lockedScrollTargets.get("__default__")
                              : undefined;
                        if (targetTop === undefined) {
                            continue;
                        }
                        const clientH = Number(scroller.clientHeight) || 0;
                        const scrollH = Number(scroller.scrollHeight) || 0;
                        if (clientH <= 0 && scrollH <= 0) {
                            continue;
                        }
                        const maxScroll = Math.max(0, scrollH - clientH);
                        const desired = Math.min(Math.max(0, targetTop), maxScroll);
                        if (Math.abs((Number(scroller.scrollTop) || 0) - desired) > 0.5) {
                            scroller.scrollTop = desired;
                        }
                    }
                } finally {
                    applyingScroll = false;
                }
            };

            const unlockStartupScroll = ({ hideButton = false } = {}) => {
                if (startupScrollLocked) {
                    startupScrollLocked = false;
                    startupLockedTab = null;
                    startupLockedWorkspaceId = "";
                    lockedScrollTargets.clear();
                }
                if (hideButton) {
                    clearStartupScrollBtn(true);
                }
            };

            const onStartupScrollBtnClick = () => {
                unlockStartupScroll({ hideButton: true });
            };

            const clearStartupScrollBtn = (hide = true) => {
                if (!startupScrollBtnState) {
                    return;
                }
                const { button, animRaf1, animRaf2 } = startupScrollBtnState;
                startupScrollBtnState = null;
                if (animRaf1 !== null && animRaf1 !== undefined) {
                    window.cancelAnimationFrame?.(animRaf1);
                }
                if (animRaf2 !== null && animRaf2 !== undefined) {
                    window.cancelAnimationFrame?.(animRaf2);
                }
                try {
                    button?.removeEventListener?.("click", onStartupScrollBtnClick, true);
                } catch (_) {}
                if (button?.isConnected) {
                    button.style?.removeProperty?.("opacity");
                    if (hide) {
                        button.hidden = true;
                    }
                }
            };

            const syncStartupScrollToTabButton = ({ allowCreate = false } = {}) => {
                if (disposed || this.#stopped || this.#restoringStartupScroll) {
                    return;
                }
                let showPref = true;
                try {
                    showPref = Services.prefs.getBoolPref("zen.view.show-scroll-to-selected-tab", true);
                } catch (_) {}
                if (!showPref) {
                    clearStartupScrollBtn(true);
                    return;
                }
                const wsEl =
                    window.gZenWorkspaces?.activeWorkspaceElement ||
                    document.querySelector?.("zen-workspace[active]");
                if (!wsEl || !wsEl.active || !wsEl.overflows || wsEl._showScrollToSelectedTab === false) {
                    clearStartupScrollBtn(true);
                    return;
                }
                const button = wsEl.querySelector?.(".zen-workspace-scroll-to-tab");
                const scrollbox = wsEl.scrollbox;
                const selected = gBrowser?.selectedTab;
                const owner = window.gZenGlanceManager?.getTabOrGlanceParent?.(selected) || selected;
                if (
                    !button ||
                    !scrollbox ||
                    !owner ||
                    owner.hidden ||
                    owner.getAttribute?.("zen-workspace-id") !== wsEl.id ||
                    (typeof scrollbox._canScrollToElement === "function" &&
                        !scrollbox._canScrollToElement(owner))
                ) {
                    clearStartupScrollBtn(true);
                    return;
                }
                const portRect =
                    scrollbox.scrollClientRect || scrollbox.scrollbox?.getBoundingClientRect?.();
                const tabRect = owner.getBoundingClientRect?.();
                const spaceRect =
                    window.windowUtils?.getBoundsWithoutFlushing?.(wsEl) ||
                    wsEl.getBoundingClientRect?.();
                if (
                    !portRect ||
                    !tabRect ||
                    !spaceRect ||
                    portRect.height <= 0 ||
                    tabRect.height <= 0
                ) {
                    return;
                }
                const isIntersecting =
                    tabRect.bottom > portRect.top + 1 && tabRect.top < portRect.bottom - 1;
                if (isIntersecting) {
                    clearStartupScrollBtn(true);
                    return;
                }
                if (!startupScrollBtnState && !allowCreate) {
                    return;
                }
                if (
                    startupScrollBtnState &&
                    (startupScrollBtnState.tab !== owner || startupScrollBtnState.button !== button)
                ) {
                    clearStartupScrollBtn(true);
                    if (!allowCreate) {
                        return;
                    }
                }
                const direction = tabRect.bottom <= portRect.top + 1 ? "up" : "down";
                button.style.setProperty(
                    "--zen-scroll-to-tab-top",
                    `${Math.round(portRect.top - spaceRect.top)}px`
                );
                button.style.setProperty(
                    "--zen-scroll-to-tab-bottom",
                    `${Math.round(spaceRect.bottom - portRect.bottom)}px`
                );
                const iconEl = button.querySelector?.(".zen-workspace-scroll-to-tab-icon");
                if (iconEl) {
                    try {
                        iconEl.src = gBrowser.getIcon?.(owner) ?? "";
                    } catch (_) {}
                }
                button.setAttribute("direction", direction);
                const wasHidden = button.hidden;
                const reduceMotion =
                    Boolean(window.gReduceMotion) ||
                    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
                if (!startupScrollBtnState) {
                    startupScrollBtnState = {
                        wsEl,
                        button,
                        tab: owner,
                        animRaf1: null,
                        animRaf2: null,
                    };
                    button.addEventListener?.("click", onStartupScrollBtnClick, true);
                }
                if (wasHidden && !reduceMotion && typeof button.animate === "function" && typeof window.requestAnimationFrame === "function") {
                    button.style.opacity = "0";
                    button.hidden = false;
                    const stateRef = startupScrollBtnState;
                    const fromY = direction === "up" ? -10 : 10;
                    stateRef.animRaf1 = window.requestAnimationFrame(() => {
                        if (startupScrollBtnState !== stateRef || disposed || this.#stopped) {
                            return;
                        }
                        stateRef.animRaf1 = null;
                        stateRef.animRaf2 = window.requestAnimationFrame(() => {
                            if (startupScrollBtnState !== stateRef || disposed || this.#stopped) {
                                return;
                            }
                            stateRef.animRaf2 = null;
                            button.style.removeProperty("opacity");
                            try {
                                button.animate(
                                    [
                                        { transform: `translateY(${fromY}px) scale(0.5)`, opacity: 0 },
                                        { transform: "translateY(0px) scale(1)", opacity: 1 },
                                    ],
                                    {
                                        duration: 260,
                                        easing: "cubic-bezier(0.22, 1.35, 0.36, 1)",
                                        fill: "backwards",
                                    }
                                );
                            } catch (_) {}
                        });
                    });
                } else {
                    button.style.removeProperty("opacity");
                    button.hidden = false;
                }
            };

            const finishStartupRestore = (abortedByUser = false) => {
                clearStartupTimers();
                if (!this.#restoringStartupScroll && !abortedByUser) {
                    return;
                }
                if (!abortedByUser) {
                    applyPending({ settleCompleted: true });
                } else {
                    for (const { key, isActive } of collectScrollEntries()) {
                        if (isActive) {
                            pendingTargets.delete(key);
                            pendingTargets.delete("__default__");
                        }
                    }
                    unlockStartupScroll({ hideButton: false });
                }
                this.#restoringStartupScroll = false;
                if (!abortedByUser) {
                    lockedScrollTargets.clear();
                    for (const { key, isActive } of collectScrollEntries()) {
                        if (isActive && lastLiveScroll.has(key)) {
                            lockedScrollTargets.set(key, lastLiveScroll.get(key));
                        }
                    }
                    if (lockedScrollTargets.size) {
                        startupScrollLocked = true;
                        startupLockedTab = gBrowser?.selectedTab || null;
                        startupLockedWorkspaceId =
                            window.gZenWorkspaces?.activeWorkspace ||
                            window.gZenWorkspaces?.activeWorkspaceElement?.id ||
                            "";
                    }
                    syncStartupScrollToTabButton({ allowCreate: true });
                }
                schedulePersist(80);
            };

            const onTabStripUserInteract = (event) => {
                if (disposed || this.#stopped) {
                    return;
                }
                if (event?.type === "keydown") {
                    const k = event.key;
                    if (
                        k !== "PageDown" &&
                        k !== "PageUp" &&
                        k !== "Home" &&
                        k !== "End" &&
                        k !== "ArrowUp" &&
                        k !== "ArrowDown"
                    ) {
                        return;
                    }
                }
                if (this.#restoringStartupScroll) {
                    finishStartupRestore(true);
                } else {
                    if (startupScrollLocked) {
                        const clickedScrollBtn = Boolean(
                            event?.target?.closest?.(".zen-workspace-scroll-to-tab")
                        );
                        unlockStartupScroll({ hideButton: clickedScrollBtn });
                    }
                    if (pendingTargets.size) {
                        for (const { key, isActive } of collectScrollEntries()) {
                            if (isActive) {
                                pendingTargets.delete(key);
                                pendingTargets.delete("__default__");
                            }
                        }
                    }
                }
            };

            const onStartupLayoutEvent = () => {
                if (disposed || this.#stopped || !isOptEnabled("restoreScrollPosition", true)) {
                    return;
                }
                syncScrollerListeners();
                if (!hasRestoredInitialSnapshot) {
                    let lateWinRaw = "";
                    try {
                        lateWinRaw = String(
                            SessionStore?.getCustomWindowValue?.(window, SCROLL_WINDOW_STORE_KEY) || ""
                        );
                    } catch (_) {}
                    const lateMap = parseSnapshot(lateWinRaw);
                    if (lateMap?.size) {
                        hasRestoredInitialSnapshot = true;
                        for (const [k, v] of lateMap) {
                            pendingTargets.set(k, v);
                            lastLiveScroll.set(k, v);
                            if (k === "__default__") {
                                lastActiveDefaultTop = v;
                            }
                        }
                    }
                }
                if (pendingTargets.size) {
                    scheduleScrollSnapBack();
                } else if (startupScrollLocked) {
                    const curWsId =
                        window.gZenWorkspaces?.activeWorkspace ||
                        window.gZenWorkspaces?.activeWorkspaceElement?.id ||
                        "";
                    if (startupLockedWorkspaceId && curWsId && curWsId !== startupLockedWorkspaceId) {
                        unlockStartupScroll({ hideButton: true });
                    } else {
                        applyLockedTargets();
                        syncStartupScrollToTabButton({ allowCreate: true });
                    }
                }
                if (this.#restoringStartupScroll && readyPromisesSettled) {
                    armQuietSettle(450);
                }
            };

            const onStartupTabRestoreEvent = (event) => {
                if (disposed || this.#stopped) {
                    return;
                }
                if (!this.#restoringStartupScroll) {
                    if (event?.type === "TabSelect") {
                        if (startupScrollLocked && gBrowser?.selectedTab !== startupLockedTab) {
                            unlockStartupScroll({ hideButton: true });
                        } else if (startupScrollLocked) {
                            applyLockedTargets();
                            syncStartupScrollToTabButton({ allowCreate: true });
                        } else if (startupScrollBtnState) {
                            clearStartupScrollBtn(true);
                        }
                    } else if (startupScrollLocked) {
                        applyLockedTargets();
                        syncStartupScrollToTabButton({ allowCreate: true });
                    }
                    return;
                }
                if (!isOptEnabled("restoreScrollPosition", true)) {
                    return;
                }
                syncScrollerListeners();
                if (pendingTargets.size) {
                    scheduleScrollSnapBack();
                }
                if (readyPromisesSettled) {
                    armQuietSettle(450);
                }
            };

            const onWindowClosingFlush = () => {
                if (disposed || this.#stopped) {
                    return;
                }
                persistNow({ forceGlobalPref: true });
            };

            const quitObs = {
                observe(_subject, topic) {
                    if (topic === "quit-application-requested") {
                        onWindowClosingFlush();
                    }
                },
            };

            if (typeof gBrowser?.tabContainer?._handleTabSelect === "function") {
                tabSelectPatch = patchMethod(
                    gBrowser.tabContainer,
                    "_handleTabSelect",
                    (orig) =>
                        function (...args) {
                            if (
                                !self.#stopped &&
                                !disposed &&
                                isOptEnabled("restoreScrollPosition", true)
                            ) {
                                if (self.#restoringStartupScroll) {
                                    scheduleScrollSnapBack();
                                    if (readyPromisesSettled) {
                                        armQuietSettle(450);
                                    }
                                    return;
                                }
                                if (startupScrollLocked && gBrowser?.selectedTab === startupLockedTab) {
                                    applyLockedTargets();
                                    syncStartupScrollToTabButton({ allowCreate: true });
                                    return;
                                }
                            }
                            return orig.apply(this, args);
                        }
                );
            }

            const tabContainer = gBrowser?.tabContainer;
            tabContainer?.addEventListener?.("wheel", onTabStripUserInteract, {
                capture: true,
                passive: true,
            });
            tabContainer?.addEventListener?.("pointerdown", onTabStripUserInteract, {
                capture: true,
                passive: true,
            });
            tabContainer?.addEventListener?.("mousedown", onTabStripUserInteract, true);
            tabContainer?.addEventListener?.("touchstart", onTabStripUserInteract, {
                capture: true,
                passive: true,
            });
            tabContainer?.addEventListener?.("keydown", onTabStripUserInteract, true);
            tabContainer?.addEventListener?.("overflow", onStartupLayoutEvent, true);
            tabContainer?.addEventListener?.("TabSelect", onStartupTabRestoreEvent, true);
            tabContainer?.addEventListener?.("SSTabRestored", onStartupTabRestoreEvent, true);
            window.addEventListener?.("SSWindowStateReady", onStartupLayoutEvent);
            window.addEventListener?.("SSWindowRestored", onStartupLayoutEvent);
            window.addEventListener?.("ZenWorkspaceAttached", onStartupLayoutEvent);
            window.addEventListener?.("SSWindowClosing", onWindowClosingFlush);
            window.addEventListener?.("beforeunload", onWindowClosingFlush);
            try {
                Services.obs?.addObserver?.(quitObs, "quit-application-requested");
            } catch (_) {}

            syncScrollerListeners();

            if (isOptEnabled("restoreScrollPosition", true)) {
                const initialMap = readInitialSnapshot();
                if (initialMap?.size) {
                    hasRestoredInitialSnapshot = true;
                    for (const [k, v] of initialMap) {
                        pendingTargets.set(k, v);
                        lastLiveScroll.set(k, v);
                        if (k === "__default__") {
                            lastActiveDefaultTop = v;
                        }
                    }
                    this.#restoringStartupScroll = true;
                    applyPending({ settleCompleted: false });
                    if (typeof window.requestAnimationFrame === "function") {
                        rafId1 = window.requestAnimationFrame(() => {
                            rafId1 = null;
                            if (!disposed && !this.#stopped && this.#restoringStartupScroll) {
                                syncScrollerListeners();
                                applyPending({ settleCompleted: false });
                            }
                        });
                    }
                    safetyTimer = setTimeout(() => {
                        safetyTimer = null;
                        if (!disposed && !this.#stopped && this.#restoringStartupScroll) {
                            finishStartupRestore(false);
                        }
                    }, 8000);

                    const readyPromises = [
                        window.gZenStartup?.promiseInitialized,
                        window.gZenWorkspaces?.promiseInitialized,
                        SessionStore?.promiseAllWindowsRestored,
                    ].filter((p) => p && typeof p.then === "function");

                    Promise.allSettled(readyPromises).then(() => {
                        if (disposed || this.#stopped || !this.#restoringStartupScroll) {
                            return;
                        }
                        readyPromisesSettled = true;
                        syncScrollerListeners();
                        scheduleScrollSnapBack();
                        const scheduleFinalSettle = () => {
                            if (disposed || this.#stopped || !this.#restoringStartupScroll) {
                                return;
                            }
                            scheduleScrollSnapBack();
                            armQuietSettle(450);
                        };
                        if (typeof window.requestAnimationFrame === "function") {
                            rafId2 = window.requestAnimationFrame(() => {
                                rafId2 = null;
                                scheduleFinalSettle();
                            });
                        } else {
                            scheduleFinalSettle();
                        }
                    });
                } else {
                    persistNow();
                }
            }

            return {
                refreshTargets() {
                    if (disposed || self.#stopped) {
                        return;
                    }
                    syncScrollerListeners();
                    if (pendingTargets.size && isOptEnabled("restoreScrollPosition", true)) {
                        applyPending({ settleCompleted: false });
                    }
                },
                flushNow() {
                    persistNow({ forceGlobalPref: true });
                },
                onPrefChanged() {
                    if (disposed || self.#stopped) {
                        return;
                    }
                    if (!isOptEnabled("restoreScrollPosition", true)) {
                        finishStartupRestore(true);
                        clearPersistTimer();
                        pendingTargets.clear();
                        lastSavedJson = "";
                        try {
                            SessionStore?.deleteCustomWindowValue?.(window, SCROLL_WINDOW_STORE_KEY);
                        } catch (_) {}
                        try {
                            Services.prefs.clearUserPref?.(SCROLL_FALLBACK_PREF);
                        } catch (_) {}
                    } else {
                        syncScrollerListeners();
                        persistNow();
                    }
                },
                destroy() {
                    if (disposed) {
                        return;
                    }
                    if (!self.#stopped && windowUnloading && isOptEnabled("restoreScrollPosition", true)) {
                        persistNow();
                    }
                    disposed = true;
                    self.#restoringStartupScroll = false;
                    unlockStartupScroll({ hideButton: true });
                    clearStartupTimers();
                    clearPersistTimer();
                    try {
                        tabSelectPatch?.remove?.();
                    } catch (_) {}
                    tabSelectPatch = null;
                    for (const scroller of hookedScrollers) {
                        try {
                            scroller.removeEventListener?.("scroll", onScrollerScroll, true);
                        } catch (_) {}
                    }
                    hookedScrollers.clear();
                    tabContainer?.removeEventListener?.("wheel", onTabStripUserInteract, true);
                    tabContainer?.removeEventListener?.("pointerdown", onTabStripUserInteract, true);
                    tabContainer?.removeEventListener?.("mousedown", onTabStripUserInteract, true);
                    tabContainer?.removeEventListener?.("touchstart", onTabStripUserInteract, true);
                    tabContainer?.removeEventListener?.("keydown", onTabStripUserInteract, true);
                    tabContainer?.removeEventListener?.("overflow", onStartupLayoutEvent, true);
                    tabContainer?.removeEventListener?.("TabSelect", onStartupTabRestoreEvent, true);
                    tabContainer?.removeEventListener?.("SSTabRestored", onStartupTabRestoreEvent, true);
                    window.removeEventListener?.("SSWindowStateReady", onStartupLayoutEvent);
                    window.removeEventListener?.("SSWindowRestored", onStartupLayoutEvent);
                    window.removeEventListener?.("ZenWorkspaceAttached", onStartupLayoutEvent);
                    window.removeEventListener?.("SSWindowClosing", onWindowClosingFlush);
                    window.removeEventListener?.("beforeunload", onWindowClosingFlush);
                    try {
                        Services.obs?.removeObserver?.(quitObs, "quit-application-requested");
                    } catch (_) {}
                },
            };
        }

        /** 同步更新当前窗口中已打开的 about:preferences#sineMods 设置页文案，并维护独立设置页图标与单例状态。 */
        #attachSettingsTabWatcher() {
            const closingDupBrowsers = new WeakSet();
            const hookedPrefWins = new WeakSet();
            const prefWinCleanups = new Set();
            const stripFrag = (spec) => String(spec || "").split(/[?#]/)[0];
            const isPrefsSpec = (spec) =>
                /^about:(preferences|settings)/i.test(spec) ||
                String(spec || "").startsWith("chrome://browser/content/preferences/");
            const isSineInteractTarget = (target) =>
                typeof target?.closest === "function" &&
                Boolean(
                    target.closest(
                        "#sineInstalledGroup, #sineInstallationGroup, #SineModsCategory, .sineItem, .sineItemPreferenceDialog"
                    )
                );
            const resolveHostTab = (event) => {
                const view = event.target?.ownerDocument?.defaultView || event.currentTarget || null;
                const embedder = view?.browsingContext?.embedderElement || null;
                return (embedder && gBrowser.getTabForBrowser?.(embedder)) || null;
            };

            const onPrefPointerGesture = (event) => {
                if (this.#stopped || window.closed || (event.button != null && event.button > 1)) {
                    return;
                }
                const hostTab = resolveHostTab(event);
                if (hostTab && isSineInteractTarget(event.target)) {
                    this.noteSinePrefsOpenerTab(hostTab);
                } else {
                    this.clearSinePrefsOpenerTab();
                }
            };

            const onPrefKeydownGesture = (event) => {
                if (this.#stopped || window.closed) {
                    return;
                }
                if (
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.altKey &&
                    (event.key === "Enter" || event.key === " ")
                ) {
                    const hostTab = resolveHostTab(event);
                    if (hostTab && isSineInteractTarget(event.target)) {
                        this.noteSinePrefsOpenerTab(hostTab);
                    }
                    return;
                }
                if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Escape") {
                    this.clearSinePrefsOpenerTab();
                }
            };

            const onPrefWinClick = (event) => {
                if (this.#stopped || window.closed) {
                    return;
                }
                const hostTab = resolveHostTab(event);
                if (hostTab && isSineInteractTarget(event.target)) {
                    this.noteSinePrefsOpenerTab(hostTab);
                }
                const card = event.target?.closest?.(".sineItem");
                const btn = card ? event.target?.closest?.(".sineItemConfigureButton") : null;
                if (btn && card.getAttribute("mod-id") === MOD_ID) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    void openModSettings();
                }
            };

            const hookPrefsWin = (browser, spec = "") => {
                const targetSpec = spec || browser?.currentURI?.spec || "";
                if (!isPrefsSpec(targetSpec)) {
                    return;
                }
                const docWin = browser?.contentWindow || browser?.contentDocument?.defaultView || null;
                if (!docWin || hookedPrefWins.has(docWin) || docWin[PREFS_I18N_CONTROLLER_KEY]) {
                    return;
                }
                hookedPrefWins.add(docWin);
                let unwatchDoc = null;
                if (docWin.document) {
                    try {
                        unwatchDoc = i18n.watchSettingsDoc(
                            docWin.document,
                            docWin.MutationObserver || window.MutationObserver
                        );
                    } catch (_) {}
                }
                docWin.addEventListener("pointerdown", onPrefPointerGesture, true);
                docWin.addEventListener("mousedown", onPrefPointerGesture, true);
                docWin.addEventListener("keydown", onPrefKeydownGesture, true);
                docWin.addEventListener("click", onPrefWinClick, true);
                const cleanup = () => {
                    prefWinCleanups.delete(cleanup);
                    try {
                        unwatchDoc?.();
                    } catch (_) {}
                    unwatchDoc = null;
                    try {
                        docWin.removeEventListener("pointerdown", onPrefPointerGesture, true);
                        docWin.removeEventListener("mousedown", onPrefPointerGesture, true);
                        docWin.removeEventListener("keydown", onPrefKeydownGesture, true);
                        docWin.removeEventListener("click", onPrefWinClick, true);
                    } catch (_) {}
                    try {
                        docWin.removeEventListener("pagehide", cleanup);
                    } catch (_) {}
                    hookedPrefWins.delete(docWin);
                };
                prefWinCleanups.add(cleanup);
                try {
                    docWin.addEventListener("pagehide", cleanup, { once: true });
                } catch (_) {}
            };

            const styledSettingsBrowsers = new WeakSet();
            const clearSettingsBrowserBgIfLeft = (browser, targetSpec) => {
                if (browser && styledSettingsBrowsers.has(browser) && stripFrag(targetSpec) !== SETTINGS_BASE_URI) {
                    styledSettingsBrowsers.delete(browser);
                    try {
                        browser.style?.removeProperty?.("background-color");
                    } catch (_) {}
                }
            };

            const checkBrowser = (browser, spec = "") => {
                if (!browser || this.#stopped) {
                    return;
                }
                const targetSpec = spec || browser.currentURI?.spec || "";
                clearSettingsBrowserBgIfLeft(browser, targetSpec);
                if (isPrefsSpec(targetSpec)) {
                    hookPrefsWin(browser, targetSpec);
                    return;
                }
                if (stripFrag(targetSpec) !== SETTINGS_BASE_URI) {
                    return;
                }
                styledSettingsBrowsers.add(browser);
                const tab = gBrowser.getTabForBrowser?.(browser);
                if (tab && !tab.closing) {
                    applySettingsTabIcon?.(tab, window);
                }
                const existing = findExistingSettingsEntry?.(browser);
                if (!existing || closingDupBrowsers.has(browser)) {
                    return;
                }
                closingDupBrowsers.add(browser);
                let requestedRoute = "";
                try {
                    requestedRoute = String(targetSpec.split("#")[1] || "").replace(/^\/+/, "");
                } catch (_) {}
                (window.setTimeout || setTimeout)(() => {
                    if (this.#stopped || window.closed) {
                        return;
                    }
                    void openModSettings({ targetSectionId: requestedRoute });
                    if (tab && tab.isConnected && !tab.closing && tab !== existing.tab) {
                        try {
                            gBrowser.removeTab(tab, {
                                animate: false,
                                skipSessionStore: true,
                                closeWindowWithLastTab: false,
                            });
                        } catch (_) {}
                    }
                }, 0);
            };

            const progressListener = {
                onLocationChange(aBrowser, _aWebProgress, _aRequest, aLocation) {
                    checkBrowser(aBrowser, aLocation?.spec || "");
                },
                onStateChange(aBrowser, aWebProgress, _aRequest, aStateFlags) {
                    if (aWebProgress?.isTopLevel && (aStateFlags & 0x00000010)) {
                        checkBrowser(aBrowser);
                    }
                },
            };

            const onSettingsTabRestoredOrAttr = (event) => {
                if (this.#stopped || window.closed) return;
                const tab = event?.target;
                const browser = tab?.linkedBrowser;
                if (!tab || tab.closing || !browser) return;
                const curSpec = stripFrag(browser.currentURI?.spec || "");
                if (curSpec !== SETTINGS_BASE_URI) return;
                if (event.type === "TabAttrModified") {
                    const changed = event.detail?.changed;
                    if (Array.isArray(changed) && !changed.includes("image") && !changed.includes("zen-static-icon")) {
                        return;
                    }
                    const img = tab.getAttribute?.("image") || "";
                    if (img && img.startsWith("data:image/svg+xml") && img.includes("M21%2012h-8")) {
                        return;
                    }
                }
                styledSettingsBrowsers.add(browser);
                applySettingsTabIcon?.(tab, window);
            };

            try {
                gBrowser.addTabsProgressListener(progressListener);
            } catch (_) {}
            gBrowser.tabContainer?.addEventListener?.("SSTabRestored", onSettingsTabRestoredOrAttr);
            gBrowser.tabContainer?.addEventListener?.("TabAttrModified", onSettingsTabRestoredOrAttr);
            for (const tab of gBrowser.tabs || []) {
                if (tab?.linkedBrowser) {
                    checkBrowser(tab.linkedBrowser);
                }
            }

            return () => {
                try {
                    gBrowser.removeTabsProgressListener(progressListener);
                } catch (_) {}
                gBrowser.tabContainer?.removeEventListener?.("SSTabRestored", onSettingsTabRestoredOrAttr);
                gBrowser.tabContainer?.removeEventListener?.("TabAttrModified", onSettingsTabRestoredOrAttr);
                for (const fn of [...prefWinCleanups]) {
                    fn();
                }
            };
        }

        /** 同步更新当前窗口中已打开的 about:preferences#sineMods 与独立设置页文案。 */
        #refreshOpenSettingsDocs() {
            try {
                for (const t of gBrowser.tabs || []) {
                    const cw = t.linkedBrowser?.contentWindow;
                    const cHref = String(cw?.location?.href || "");
                    if (
                        cw?.document &&
                        (cHref.startsWith("about:preferences") ||
                            cHref.startsWith("chrome://browser/content/preferences/"))
                    ) {
                        i18n.applyToSettingsDoc(cw.document);
                    } else if (cHref.startsWith(SETTINGS_BASE_URI)) {
                        cw?.__tabsTreeSettingsApp?.refresh?.();
                    }
                }
            } catch (_) {}
        }

        /** 响应浏览器界面语言切换：刷新虚拟分组默认标题、卡片内容并同步设置页翻译。 */
        #onLocaleChanged() {
            i18n.refresh();
            let touched = false;
            for (const node of this.tree.allNodes()) {
                if (!node.hasAttribute(ATTR.virtualGroup)) {
                    continue;
                }
                for (const t of this.tree.membersOf(node)) {
                    if (!t.isConnected || t.closing) {
                        continue;
                    }
                    const meta = this.#getVirtualMeta(t, true);
                    if (meta) {
                        if (meta.sourceKey?.startsWith("ai:")) {
                            const name = meta.groupName || meta.groupTitle;
                            meta.sourceTitle = i18n.formatAiCardTitle(name);
                            meta.autoTitle =
                                name || i18n.strings.ai?.heading || i18n.strings.virtualGroup;
                        } else if (meta.sourceKey?.startsWith("manual:")) {
                            const name = meta.groupName || meta.groupTitle;
                            meta.sourceTitle = i18n.formatManualCardTitle(name);
                            meta.autoTitle =
                                name || i18n.strings.manualFolder?.defaultName || i18n.strings.virtualGroup;
                        } else if (meta.sourceKey?.startsWith("td:")) {
                            const name = meta.groupName || meta.groupTitle;
                            if (!meta.sourceTitle && name) {
                                meta.sourceTitle = name;
                            }
                            meta.autoTitle = name || i18n.strings.virtualGroup;
                        } else {
                            const rawSrc =
                                meta.groupName ||
                                (meta.sourceTitle && meta.sourceTitle !== i18n.strings.sourceTab
                                    ? meta.sourceTitle
                                    : "");
                            meta.autoTitle = i18n.formatVirtualTitle(rawSrc);
                        }
                        if (!meta.customTitle) {
                            meta.groupTitle = meta.autoTitle;
                        }
                        this.#ensureVirtualTabVisuals(t, true);
                        this.#pushVirtualCardUpdate(t, true);
                        touched = true;
                    }
                }
            }
            if (touched) {
                this.store.persistAll();
            }
            this.#tabHistory?.syncUI?.();
            syncAllNavigatorToggleButtons();
            this.#parentNavigator?.refreshSortState?.();
            this.#parentNavigator?.refresh?.();
            this.#refreshOpenSettingsDocs();
            notifyAiHubBridgeChanged();
        }

        setShortcutsPaused(paused) {
            if (!this.#stopped) {
                this.#shortcuts?.setPaused?.(paused);
            }
        }

        bindToolbarHistoryButton(button, direction) {
            if (!this.#stopped) {
                this.#tabHistory?.bindToolbarButton?.(button, direction);
            }
        }

        buildToolbarHistoryButton(doc, direction) {
            if (this.#stopped) {
                return null;
            }
            return this.#tabHistory?.buildToolbarButton?.(doc, direction) ?? null;
        }

        registerNavigatorHistoryButton(button, direction, callbacks) {
            if (!this.#stopped) {
                this.#tabHistory?.registerNavigatorButton?.(button, direction, callbacks);
            }
        }

        syncTabHistoryUI() {
            if (!this.#stopped) {
                this.#tabHistory?.syncUI?.();
            }
        }

        goBackSelectedTab() {
            if (this.#stopped) {
                return Promise.resolve(false);
            }
            return this.#tabHistory?.goBack?.() ?? Promise.resolve(false);
        }

        goForwardSelectedTab() {
            if (this.#stopped) {
                return Promise.resolve(false);
            }
            return this.#tabHistory?.goForward?.() ?? Promise.resolve(false);
        }

        /** 停用控制器并全面释放定时器、动画帧、弱引用映射表、通信桥与 DOM 补丁。 */
        uninit() {
            if (windowUnloading && isOptEnabled("restoreScrollPosition", true)) {
                this.#scrollPersistence?.flushNow?.();
            }
            this.#stopped = true;
            this.#activeFallbackRename?.cancel?.();
            this.#activeFallbackRename = null;
            this.#closeSortConfirmModal("uninit");
            this.#shortcuts?.setPaused?.(false);
            this.cancelAiOrganize(true);
            this.clearSinePrefsOpenerTab();
            this.#creatingTabOpenerOverride = null;
            this.#clearAllAutoRenameStates();
            if (!windowUnloading) {
                for (const tab of [
                    ...new Set([
                        ...(gBrowser.tabs || []),
                        ...(window.gZenWorkspaces?.allStoredTabs || []),
                    ]),
                ]) {
                    if (tab?.hasAttribute?.("tt-undiscardable")) {
                        tab.removeAttribute("tt-undiscardable");
                        try {
                            tab.undiscardable = false;
                        } catch (_) {}
                        tab.removeAttribute?.("undiscardable");
                    }
                    if (this.#aiNamedRegularTabs.has(tab)) {
                        this.#aiNamedRegularTabs.delete(tab);
                        this.#aiNamedRegularTitles.delete(tab);
                        this.#restoreRegularTabTitle(tab);
                    }
                    try {
                        const cw = tab?.linkedBrowser?.contentWindow;
                        const cHref = String(cw?.location?.href || "");
                        if (
                            cw &&
                            !cw.closed &&
                            cw.document &&
                            (cHref.startsWith("about:preferences") ||
                                cHref.startsWith("chrome://browser/content/preferences/"))
                        ) {
                            cw[PREFS_I18N_CONTROLLER_KEY]?.destroy?.();
                        }
                    } catch (_) {}
                }
            }
            this.#aiNamedRegularTabs = new WeakSet();
            this.#aiNamedRegularTitles = new WeakMap();
            this.#pendingInitialAiNameRoots = new WeakSet();
            for (const id of this.#pendingRafs) {
                try {
                    window.cancelAnimationFrame?.(id);
                } catch (_) {}
            }
            this.#pendingRafs.clear();
            this.#pendingOpens.clear();
            this.#statusRefreshQueued = false;
            this.#pendingRestores.clear();
            this.#pendingMoves.clear();
            this.#explicitMovedNodes.clear();
            this.#adoptingOutAdoptedIds.clear();
            this.#pendingAdoptedOutClosures.length = 0;
            this.#pendingGrouped.clear();
            this.#pendingFlashes.clear();
            this.#waitingForParent.clear();
            this.#waiterEntry = new WeakMap();
            this.#closedMeta.clear();
            this.#closedChildCounts.clear();
            this.#spawnChain = new WeakMap();
            this.#pinnedGroups = new WeakMap();
            this.#sourceGroups.clear();
            this.#tdBoundTabs = new WeakSet();
            this.#tdBatchTabs.clear();
            this.#tdWaitingChildren.clear();
            this.#tdPendingCollapsed = new WeakSet();
            this.#tabInitialUrls = new WeakMap();
            this.#tabOpenTimes = new WeakMap();
            this.#tabCreatedTimes = new WeakMap();
            this.#tabCreatedSeq = new WeakMap();
            this.#tabLastAccessTimes = new WeakMap();
            this.#tabViewCounts = new WeakMap();
            this.#virtualMeta = new WeakMap();
            this.#lastCardPayloads = new WeakMap();
            this.#virtualChildTargets = new WeakMap();
            this.#populatedVirtualGroups = new WeakSet();
            this.#virtualIconTokens = new WeakMap();
            this.#activeVirtualSyncQueued = false;
            this.#iconDataUriCache.clear();
            this.#iconInflight.clear();
            this.#adaptedSvgUriCache.clear();
            this.#virtualIconSigIds.clear();
            for (const timer of this.#virtualRepairTimers.values()) {
                clearTimeout(timer);
            }
            this.#virtualRepairTimers.clear();
            for (const release of [...this.#closeBatchCleanups]) {
                try {
                    release();
                } catch (_) {}
            }
            this.#closeBatchCleanups.clear();
            this.#suppressCloseFlush = 0;
            this.#pendingFlushAfterCloseBatch = false;
            this.#silentCloseTabs = new WeakSet();
            this.#deferredCloseBatches = new WeakMap();
            this.#activeCloseBatchParents = new WeakMap();
            this.#activeTab = null;
            this.#previewTab = null;
            this.#hoveredVirtualCardItem = null;
            this.#virtualFrameBridge = null;
            for (const cleanup of this.#cleanups.reverse()) {
                try {
                    cleanup();
                } catch (e) {
                    console.error(`[Sine:${SCRIPT_NAME}] 卸载清理异常:`, e);
                }
            }
            this.#cleanups = [];
            this.renderer.clear();
            document.documentElement.style.removeProperty("--tt-indent-step");
        }

        /** 在关闭整组批次结束前抑制中间态 #flush，避免选中的折叠父页因后代先关闭而在退场动画前重绘失去折叠角标与连线。 */
        #runWithSuppressedFlush(fn) {
            this.#suppressCloseFlush++;
            try {
                return fn();
            } finally {
                this.#suppressCloseFlush--;
                if (!this.#suppressCloseFlush && this.#pendingFlushAfterCloseBatch && !this.#stopped) {
                    this.#pendingFlushAfterCloseBatch = false;
                    this.scheduleFlush();
                }
            }
        }

        /**
         * 协调折叠父标签组关闭时的动画隔离：
         * 1) 若触发 Zen 原生单标签关闭动画，仅让可见父标签播放该动画，所有隐藏子标签跳过 motion 动画并延后至父标签消失后静默卸载，杜绝掉帧卡顿；
         * 2) 否则（无动画/减弱动效/后台页等）对隐藏子标签强制 animate: false 直接静默移除。
         */
        #runCollapsedCloseBatch(descTabs, visibleParents, animate, fn) {
            const hiddenDesc = descTabs.filter((t) => t && !t.closing);
            if (!hiddenDesc.length) {
                return fn();
            }
            const parents = visibleParents.filter(
                (p) =>
                    p &&
                    !p.closing &&
                    !p.hasAttribute(ATTR.hidden) &&
                    !p.hasAttribute("zen-essential") &&
                    !p.pinned &&
                    !p.group?.hasAttribute("split-view-group")
            );
            const mgr = window.gZenVerticalTabsManager;
            const canNativeAnimate =
                animate !== false &&
                typeof mgr?.animateItemClose === "function" &&
                !window.gReduceMotion &&
                !document.hidden &&
                !(window.gZenUIManager?.testingEnabled && !window.gZenUIManager?.profilingEnabled) &&
                parents.length > 0;
            if (!canNativeAnimate) {
                for (const d of hiddenDesc) {
                    this.#silentCloseTabs.add(d);
                }
                return this.#runWithSuppressedFlush(fn);
            }

            let released = false;
            let safetyTimer = null;
            let afterTimer = null;
            let resolvePromise = null;
            const batch = {
                parentPromises: [],
                promise: new Promise((r) => {
                    resolvePromise = r;
                }),
            };
            const release = () => {
                if (released) {
                    return;
                }
                released = true;
                if (safetyTimer !== null) {
                    clearTimeout(safetyTimer);
                    safetyTimer = null;
                }
                if (afterTimer !== null) {
                    clearTimeout(afterTimer);
                    afterTimer = null;
                }
                this.#closeBatchCleanups.delete(release);
                for (const d of hiddenDesc) {
                    if (this.#deferredCloseBatches.get(d) === batch) {
                        this.#deferredCloseBatches.delete(d);
                    }
                }
                for (const p of parents) {
                    if (this.#activeCloseBatchParents.get(p) === batch) {
                        this.#activeCloseBatchParents.delete(p);
                    }
                }
                resolvePromise();
            };
            this.#closeBatchCleanups.add(release);
            for (const d of hiddenDesc) {
                this.#deferredCloseBatches.set(d, batch);
            }
            for (const p of parents) {
                this.#activeCloseBatchParents.set(p, batch);
            }
            try {
                return this.#runWithSuppressedFlush(fn);
            } finally {
                for (const p of parents) {
                    if (this.#activeCloseBatchParents.get(p) === batch) {
                        this.#activeCloseBatchParents.delete(p);
                    }
                }
                if (!batch.parentPromises.length) {
                    release();
                } else {
                    safetyTimer = setTimeout(release, 1500);
                    Promise.allSettled(batch.parentPromises).then(() => {
                        if (!released) {
                            // 等父标签 _endRemoveTab 彻底完成移除，再在下一宏任务卸载隐藏后代
                            afterTimer = setTimeout(release, 0);
                        }
                    });
                }
            }
        }

        /**
         * 挂载标签关闭相关补丁：
         * 1) removeTab / removeTabs / animateItemClose：关闭折叠父标签时连带静默关闭隐藏子孙（仅父标签播放 Zen 原生消失动画），跳过多标签确认框；
         * 2) _findTabToBlurTo：接管激活页关闭后的后继焦点顺位选择。
         */
        #attachClosePatches() {
            const self = this;
            const handles = [];

            if (typeof window.gZenVerticalTabsManager?.animateItemClose === "function") {
                handles.push(
                    patchMethod(
                        window.gZenVerticalTabsManager,
                        "animateItemClose",
                        (orig) => function (aItem, ...rest) {
                            if (!self.#stopped && aItem) {
                                const batch = self.#deferredCloseBatches.get(aItem);
                                if (batch) {
                                    return batch.promise;
                                }
                                if (self.#silentCloseTabs.has(aItem) || aItem.hasAttribute?.(ATTR.hidden)) {
                                    return Promise.resolve();
                                }
                                const parentBatch = self.#activeCloseBatchParents.get(aItem);
                                const res = orig.call(this, aItem, ...rest);
                                if (parentBatch && res && typeof res.then === "function") {
                                    parentBatch.parentPromises.push(res);
                                }
                                return res;
                            }
                            return orig.call(this, aItem, ...rest);
                        }
                    )
                );
            }

            if (typeof gBrowser.removeTab === "function") {
                handles.push(
                    patchMethod(gBrowser, "removeTab", (orig) => function (aTab, options = {}) {
                        if (self.#stopped || !aTab) {
                            return orig.call(this, aTab, options);
                        }
                        if (
                            options?.animate !== false &&
                            !self.#deferredCloseBatches.has(aTab) &&
                            (self.#silentCloseTabs.has(aTab) ||
                                (aTab.hasAttribute?.(ATTR.hidden) &&
                                    !aTab.hasAttribute?.(ATTR.animating)))
                        ) {
                            return orig.call(this, aTab, { ...options, animate: false });
                        }
                        if (
                            self.#expandingClose ||
                            options?.inMultiselection ||
                            aTab.closing ||
                            aTab.pinned
                        ) {
                            return orig.call(this, aTab, options);
                        }
                        const tree = self.tree;
                        const node = tree.nodeOf(aTab);
                        if (tree.isNode(node) && tree.isCollapsed(node)) {
                            const matesAlive = tree
                                .membersOf(node)
                                .some((m) => m !== aTab && !m.closing);
                            if (!matesAlive) {
                                const descendants = tree.descendantsOf(node, true);
                                if (descendants.length > 0) {
                                    // 先从深层后代由下往上静默关闭，仅让父节点播放原生消失动画，跳过确认框
                                    const members = tree.membersOf(node);
                                    const nodeTabs =
                                        members.length > 1
                                            ? [...members.filter((m) => m !== aTab), aTab]
                                            : members;
                                    const descTabs = tree.tabsOf(descendants).reverse();
                                    const allTabs = [...descTabs, ...nodeTabs];
                                    const closeWindowPref =
                                        options?.closeWindowWithLastTab ??
                                        (window.gZenWorkspaces?.workspaceEnabled
                                            ? window.gZenWorkspaces.shouldCloseWindow?.()
                                            : undefined);
                                    const animateClose = options?.animate ?? true;
                                    self.#expandingClose = true;
                                    try {
                                        return self.#runCollapsedCloseBatch(
                                            descTabs,
                                            nodeTabs,
                                            animateClose,
                                            () =>
                                                gBrowser.removeTabs(allTabs, {
                                                    animate: animateClose,
                                                    suppressWarnAboutClosingWindow: true,
                                                    skipPermitUnload: options?.skipPermitUnload,
                                                    closeWindowWithLastTab: closeWindowPref,
                                                    skipSessionStore: options?.skipSessionStore,
                                                    metricsContext: options?.metricsContext,
                                                    ttAlreadyExpanded: true,
                                                })
                                        );
                                    } finally {
                                        self.#expandingClose = false;
                                    }
                                }
                            }
                        }
                        return orig.call(this, aTab, options);
                    })
                );
            }

            if (typeof gBrowser.removeTabs === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "removeTabs",
                        (orig) => function (tabs, options = {}) {
                            if (
                                self.#stopped ||
                                self.#expandingRemoveTabs ||
                                options?.ttAlreadyExpanded ||
                                !Array.isArray(tabs) ||
                                !tabs.length
                            ) {
                                return orig.call(this, tabs, options);
                            }
                            const {
                                tabs: expanded,
                                extraDescTabs,
                                collapsedParents,
                            } = self.#expandCollapsedInCloseBatch(tabs);
                            if (expanded === tabs) {
                                return orig.call(this, tabs, options);
                            }
                            self.#expandingRemoveTabs = true;
                            try {
                                return self.#runCollapsedCloseBatch(
                                    extraDescTabs,
                                    collapsedParents,
                                    options?.animate ?? true,
                                    () =>
                                        orig.call(this, expanded, {
                                            ...options,
                                            suppressWarnAboutClosingWindow:
                                                options?.suppressWarnAboutClosingWindow ?? true,
                                            ttAlreadyExpanded: true,
                                        })
                                );
                            } finally {
                                self.#expandingRemoveTabs = false;
                            }
                        }
                    )
                );
            }

            if (typeof gBrowser._findTabToBlurTo === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "_findTabToBlurTo",
                        (orig) => function (aTab, aExcludeTabs = []) {
                            if (self.#stopped || !aTab?.selected) {
                                return orig.call(this, aTab, aExcludeTabs);
                            }
                            try {
                                return self.#resolveCloseSuccessor(aTab, aExcludeTabs, orig);
                            } catch (e) {
                                console.error(`[Sine:${SCRIPT_NAME}] 切页顺位计算异常:`, e);
                                return orig.call(this, aTab, aExcludeTabs);
                            }
                        }
                    )
                );
            }

            if (typeof gBrowser.addTab === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "addTab",
                        (orig) => function (aURI, aOptions, ...rest) {
                            const tab = orig.call(this, aURI, aOptions, ...rest);
                            if (!self.#stopped && tab && !self.#creatingVirtualGroup) {
                                const rawUrl =
                                    typeof aURI === "string"
                                        ? aURI
                                        : aURI?.displaySpec || aURI?.spec || "";
                                if (rawUrl && rawUrl !== "about:blank") {
                                    self.#tabInitialUrls.set(tab, rawUrl);
                                }
                            }
                            return tab;
                        }
                    )
                );
            }

            if (typeof gBrowser.addTabsProgressListener === "function") {
                const tdProgressListener = {
                    QueryInterface: ChromeUtils.generateQI([
                        "nsIWebProgressListener",
                        "nsISupportsWeakReference",
                    ]),
                    onLocationChange(aBrowser, aWebProgress, _aRequest, aLocation) {
                        if (self.#stopped || !aWebProgress?.isTopLevel) {
                            return;
                        }
                        const tab = gBrowser.getTabForBrowser?.(aBrowser);
                        if (!tab || tab.closing) {
                            return;
                        }
                        const spec = aLocation?.displaySpec || aLocation?.spec || "";
                        if (tab.hasAttribute(ATTR.virtualGroup)) {
                            if (
                                !self.#creatingVirtualGroup &&
                                spec &&
                                spec !== "about:blank" &&
                                !isVirtualGroupUrl(spec)
                            ) {
                                self.#cleanupVirtualTab(tab);
                                try {
                                    delete tab.zenStaticLabel;
                                    delete tab._zenChangeLabelFlag;
                                    delete tab.zenStaticIcon;
                                    tab.removeAttribute?.("zen-static-icon");
                                    const naturalTitle = aBrowser?.contentTitle || spec;
                                    if (naturalTitle) {
                                        setAttr(tab, "label", naturalTitle);
                                        gBrowser._setTabLabel?.(tab, naturalTitle, {
                                            isContentTitle: true,
                                        });
                                    }
                                    gBrowser._tabAttrModified?.(tab, ["label", "image"]);
                                } catch (_) {}
                                self.store.persistAll();
                                self.scheduleFlush();
                            }
                            return;
                        }
                        if (self.#tdBoundTabs.has(tab) || !isOptEnabled("virtualGroup", true)) {
                            return;
                        }
                        const openedAt = self.#tabOpenTimes.get(tab) || 0;
                        let hasExplicitTdMeta = false;
                        try {
                            hasExplicitTdMeta = Boolean(
                                SessionStore?.getCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY)
                            );
                        } catch (_) {}
                        const maxAttachAge = hasExplicitTdMeta ? TD_INTENT_TTL_MS : 5000;
                        if (!openedAt || Date.now() - openedAt > maxAttachAge) {
                            return;
                        }
                        if (!spec || spec === "about:blank") {
                            return;
                        }
                        self.#tabInitialUrls.set(tab, spec);
                        const node = self.tree.nodeOf(tab);
                        if (
                            !self.tree.isNode(node) ||
                            tab.hasAttribute(ATTR.parent) ||
                            self.tree.parentOf(node) ||
                            !node.parentElement
                        ) {
                            return;
                        }
                        const tdInfo = self.#consumeTabDepositContext(tab);
                        if (self.#shouldAttachTabDepositContext(tdInfo)) {
                            const entering = new Set();
                            if (
                                self.#attachTabDepositGroup(
                                    tab,
                                    node,
                                    node.parentElement,
                                    tdInfo,
                                    null,
                                    entering
                                )
                            ) {
                                self.scheduleFlush();
                            }
                        }
                    },
                };
                try {
                    gBrowser.addTabsProgressListener(tdProgressListener);
                    handles.push({
                        remove() {
                            try {
                                gBrowser.removeTabsProgressListener(tdProgressListener);
                            } catch (_) {}
                        },
                    });
                } catch (_) {}
            }

            return () => {
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
            };
        }

        /** 跨窗口领养源标签即将关闭前预固化树状态快照，避免同批迁移的父页先关导致后续子页丢失父关系。 */
        notifyTabAdoptingOut(tab) {
            if (this.#stopped || !tab || !gBrowser.isTab(tab)) {
                return "";
            }
            if (this.#adoptingOutStateSnapshots.has(tab)) {
                return this.#adoptingOutStateSnapshots.get(tab) || "";
            }
            const rawState = this.store.stateOf(tab) || this.store.sessionValueOf(tab) || "";
            let finalState = rawState;
            if (rawState) {
                try {
                    const parsed = JSON.parse(rawState);
                    const parentId = parsed?.parent || null;
                    if (parentId && !this.#adoptingOutAdoptedIds.has(parentId)) {
                        const parentEl = document.getElementById(parentId);
                        const parentStayingHere =
                            parentEl && !parentEl.closing && !this.#adoptingOutTabs.has(parentEl);
                        if (parentStayingHere) {
                            parsed.parent = null;
                            delete parsed.ancestors;
                            delete parsed.waiting;
                            finalState = JSON.stringify(parsed);
                        }
                    } else if (Array.isArray(parsed?.ancestors)) {
                        const keptAnc = parsed.ancestors.filter((id) =>
                            this.#adoptingOutAdoptedIds.has(id)
                        );
                        if (keptAnc.length > 1) {
                            parsed.ancestors = keptAnc;
                        } else {
                            delete parsed.ancestors;
                        }
                        delete parsed.waiting;
                        finalState = JSON.stringify(parsed);
                    }
                    SessionStore?.setCustomTabValue?.(tab, STORE_KEY, finalState);
                } catch (_) {}
            }
            this.#adoptingOutTabs.add(tab);
            if (tab.id) {
                this.#adoptingOutAdoptedIds.add(tab.id);
            }
            this.#adoptingOutStateSnapshots.set(tab, finalState);
            return finalState;
        }

        /** 将包含虚拟分支或折叠父节点的待移动标签列表按 DOM 前序扩展为完整子树标签集合。 */
        #expandTabsForTreeMove(rawTabs) {
            const tree = this.tree;
            const liveInput = (Array.isArray(rawTabs) ? rawTabs : []).filter(
                (t) => t && t.isConnected && !t.closing
            );
            if (!liveInput.length) {
                return { tabs: liveInput, changed: false };
            }
            const inputNodeSet = new Set(liveInput.map((t) => tree.nodeOf(t)).filter(Boolean));
            const picked = [];
            const seen = new Set();
            const addTab = (member) => {
                if (member && member.isConnected && !member.closing && !seen.has(member)) {
                    seen.add(member);
                    picked.push(member);
                }
            };
            for (const tab of liveInput) {
                const node = tree.nodeOf(tab);
                const validNode = Boolean(node && tree.isNode(node));
                const isVirt = Boolean(
                    tab.hasAttribute?.(ATTR.virtualGroup) ||
                        node?.hasAttribute?.(ATTR.virtualGroup) ||
                        (validNode && tree.leadOf(node)?.hasAttribute?.(ATTR.virtualGroup))
                );
                if (isVirt && validNode) {
                    for (const member of tree.tabsOf([node, ...tree.descendantsOf(node, true)])) {
                        addTab(member);
                    }
                    continue;
                }
                addTab(tab);
                if (validNode && tree.hasCollapsedAttr(node)) {
                    const descNodes = tree.descendantsOf(node, true);
                    if (!descNodes.some((d) => inputNodeSet.has(d))) {
                        for (const member of tree.tabsOf(descNodes)) {
                            addTab(member);
                        }
                    }
                }
            }
            const allTabs = Array.isArray(gBrowser.tabs) ? gBrowser.tabs : [];
            if (allTabs.length && picked.length > 1) {
                const orderMap = new Map();
                for (let i = 0; i < allTabs.length; i++) {
                    orderMap.set(allTabs[i], i);
                }
                picked.sort(
                    (a, b) =>
                        (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) -
                        (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
                );
            }
            const changed =
                picked.length !== liveInput.length || picked.some((t, idx) => t !== liveInput[idx]);
            return { tabs: picked, changed };
        }

        /** 在整棵树移动执行前登记子树内部父子映射，并在子虚拟分支脱离外层树时固化其继承色。 */
        #registerExplicitTreeMove(tabs, { workspaceMove = false } = {}) {
            const tree = this.tree;
            const movedNodes = [];
            const movedNodeSet = new Set();
            for (const tab of Array.isArray(tabs) ? tabs : []) {
                const node = tab?.isConnected && !tab.closing ? tree.nodeOf(tab) : null;
                if (node && tree.isNode(node) && !movedNodeSet.has(node)) {
                    movedNodeSet.add(node);
                    movedNodes.push(node);
                }
            }
            if (!movedNodes.length) {
                return;
            }
            for (const node of movedNodes) {
                const curParent = tree.parentOf(node);
                const parentAlsoMoved = Boolean(curParent && movedNodeSet.has(curParent));
                if (!parentAlsoMoved && curParent) {
                    const lead = tree.leadOf(node);
                    if (lead?.hasAttribute?.(ATTR.virtualGroup)) {
                        const meta = this.#getVirtualMeta(lead, true);
                        const inheritedColor = this.#resolveEffectiveVirtualFolderColor(lead, meta);
                        if (inheritedColor && !meta?.groupColor) {
                            if (meta) {
                                meta.groupColor = inheritedColor;
                            }
                            lead.setAttribute(ATTR.virtualGroupColor, inheritedColor);
                            lead.style?.setProperty?.("--tt-tree-color", inheritedColor);
                        }
                    }
                }
                this.#explicitMovedNodes.add(node);
                this.#explicitMovedTreeParents.set(node, {
                    parent: parentAlsoMoved ? curParent : null,
                    detachedRoot: !parentAlsoMoved,
                    workspaceMove: Boolean(workspaceMove),
                });
            }
        }

        #prepareTabsForCrossWindowAdopt(tabs) {
            this.store.persistAll();
            for (const tab of Array.isArray(tabs) ? tabs : []) {
                this.notifyTabAdoptingOut(tab);
            }
        }

        #withTemporaryMoveSelection(expandedTabs, contextTab, fn) {
            const restore = [];
            const overrideProp = (obj, key, get) => {
                if (!obj) return;
                const orig = Object.getOwnPropertyDescriptor(obj, key);
                const setter = (orig ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(obj), key))?.set;
                Object.defineProperty(obj, key, { configurable: true, get, set: setter });
                restore.push(() => {
                    if (orig) Object.defineProperty(obj, key, orig);
                    else delete obj[key];
                });
            };
            const liveTabs = () => expandedTabs.filter((t) => t && t.isConnected && !t.closing);
            const leadTab =
                contextTab && expandedTabs.includes(contextTab) ? contextTab : expandedTabs[0];
            let savedTcm = null;
            const tcm = window.TabContextMenu;
            let cleaned = false;
            const cleanup = () => {
                if (cleaned) return;
                cleaned = true;
                if (tcm && savedTcm) {
                    if (savedTcm.hasContextTab) tcm.contextTab = savedTcm.contextTab;
                    if (savedTcm.hasContextTabs) tcm.contextTabs = savedTcm.contextTabs;
                    else delete tcm.contextTabs;
                    if (savedTcm.hasMultiselected) tcm.multiselected = savedTcm.multiselected;
                    else delete tcm.multiselected;
                }
                for (const undo of restore.reverse()) {
                    try {
                        undo();
                    } catch (_) {}
                }
            };
            let asyncPending = false;
            try {
                for (const t of new Set([contextTab, ...expandedTabs].filter(Boolean))) {
                    overrideProp(t, "multiselected", () => liveTabs().length > 1);
                }
                overrideProp(gBrowser, "selectedTabs", liveTabs);
                overrideProp(gBrowser, "multiSelectedTabsCount", () => {
                    const count = liveTabs().length;
                    return count > 1 ? count : 0;
                });
                overrideProp(gBrowser, "selectedElements", () => {
                    const els = new Set();
                    for (const member of liveTabs()) {
                        els.add(member.splitview ?? member);
                    }
                    return [...els];
                });
                if (tcm && typeof tcm === "object" && (!contextTab || tcm.contextTab === contextTab)) {
                    savedTcm = {
                        hasContextTab: Object.hasOwn(tcm, "contextTab"),
                        contextTab: tcm.contextTab,
                        hasContextTabs: Object.hasOwn(tcm, "contextTabs"),
                        contextTabs: tcm.contextTabs,
                        hasMultiselected: Object.hasOwn(tcm, "multiselected"),
                        multiselected: tcm.multiselected,
                    };
                    if (leadTab) tcm.contextTab = leadTab;
                    if (savedTcm.hasContextTabs || "contextTabs" in tcm) {
                        tcm.contextTabs = liveTabs();
                    }
                    if (savedTcm.hasMultiselected || "multiselected" in tcm) {
                        tcm.multiselected = liveTabs().length > 1;
                    }
                }
                const res = fn(leadTab);
                if (res && typeof res.then === "function") {
                    asyncPending = true;
                    return res.finally(cleanup);
                }
                return res;
            } finally {
                if (!asyncPending) {
                    cleanup();
                }
            }
        }

        /** 拦截移至开头/末尾、移至工作区及跨窗口迁移，确保虚拟分支（含子虚拟分支）与折叠子树整棵树协同移动。 */
        #attachTreeMovePatches() {
            const self = this;
            const handles = [];

            const wrapContextMove = (methodName, { crossWindow = false } = {}) => {
                if (typeof gBrowser?.[methodName] !== "function") {
                    return;
                }
                handles.push(
                    patchMethod(
                        gBrowser,
                        methodName,
                        (orig) =>
                            function (aContextTab, ...rest) {
                                if (self.#stopped || self.#expandingTreeMove || !aContextTab) {
                                    return orig.call(this, aContextTab, ...rest);
                                }
                                const rawTabs = aContextTab.multiselected
                                    ? Array.from(gBrowser.selectedTabs || [])
                                    : [aContextTab];
                                const { tabs: expandedTabs, changed } = self.#expandTabsForTreeMove(rawTabs);
                                if (!expandedTabs.length) {
                                    return orig.call(this, aContextTab, ...rest);
                                }
                                if (crossWindow) {
                                    const allWinTabs = [
                                        ...new Set([
                                            ...(Array.isArray(gBrowser.tabs) ? gBrowser.tabs : []),
                                            ...(window.gZenWorkspaces?.allStoredTabs || []),
                                        ]),
                                    ].filter(
                                        (t) =>
                                            t &&
                                            t.isConnected &&
                                            !t.closing &&
                                            !t.hasAttribute?.("zen-empty-tab")
                                    );
                                    if (expandedTabs.length >= allWinTabs.length) {
                                        return null;
                                    }
                                    self.#prepareTabsForCrossWindowAdopt(expandedTabs);
                                } else {
                                    self.#registerExplicitTreeMove(expandedTabs);
                                }
                                if (!changed && expandedTabs[0] === aContextTab) {
                                    return orig.call(this, aContextTab, ...rest);
                                }
                                self.#expandingTreeMove = true;
                                let asyncMove = false;
                                try {
                                    const res = self.#withTemporaryMoveSelection(
                                        expandedTabs,
                                        aContextTab,
                                        (leadTab) => orig.call(this, leadTab, ...rest)
                                    );
                                    if (res && typeof res.then === "function") {
                                        asyncMove = true;
                                        return res.finally(() => {
                                            self.#expandingTreeMove = false;
                                        });
                                    }
                                    return res;
                                } finally {
                                    if (!asyncMove) {
                                        self.#expandingTreeMove = false;
                                    }
                                }
                            }
                    )
                );
            };

            wrapContextMove("moveTabsToStart");
            wrapContextMove("moveTabsToEnd");
            wrapContextMove("replaceTabsWithWindow", { crossWindow: true });
            wrapContextMove("replaceTabWithWindow", { crossWindow: true });

            if (typeof gBrowser?.swapBrowsersAndCloseOther === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "swapBrowsersAndCloseOther",
                        (orig) =>
                            function (aOurTab, aOtherTab, ...rest) {
                                let snapState = "";
                                if (!self.#stopped && aOtherTab) {
                                    try {
                                        const sourceCtrl = aOtherTab.ownerGlobal?.gTabsTree || null;
                                        if (sourceCtrl && sourceCtrl !== self) {
                                            snapState = sourceCtrl.notifyTabAdoptingOut?.(aOtherTab) || "";
                                        }
                                    } catch (_) {}
                                }
                                const result = orig.call(this, aOurTab, aOtherTab, ...rest);
                                if (!self.#stopped && aOurTab?.isConnected && !aOurTab.closing) {
                                    try {
                                        const currentVal = self.store.sessionValueOf(aOurTab);
                                        if (snapState && currentVal !== snapState) {
                                            SessionStore?.setCustomTabValue?.(
                                                aOurTab,
                                                STORE_KEY,
                                                snapState
                                            );
                                        }
                                        if (self.store.sessionValueOf(aOurTab)) {
                                            self.store.restore(aOurTab);
                                            self.#pendingRestores.add(aOurTab);
                                            if (aOurTab.hasAttribute?.(ATTR.virtualGroup)) {
                                                self.#ensureVirtualTabForceLoaded(aOurTab);
                                                self.#ensureVirtualTabVisuals(aOurTab, true);
                                            }
                                            self.scheduleFlush();
                                        }
                                    } catch (_) {}
                                }
                                return result;
                            }
                    )
                );
            }

            const ws = window.gZenWorkspaces;
            if (typeof ws?.changeTabWorkspace === "function") {
                handles.push(
                    patchMethod(
                        ws,
                        "changeTabWorkspace",
                        (orig) =>
                            function (workspaceId, ...rest) {
                                const ctxTab = window.TabContextMenu?.contextTab;
                                if (self.#stopped || self.#expandingTreeMove || !ctxTab) {
                                    return orig.call(this, workspaceId, ...rest);
                                }
                                const rawTabs = ctxTab.multiselected
                                    ? Array.from(gBrowser.selectedTabs || [])
                                    : [ctxTab];
                                const { tabs: expandedTabs, changed } = self.#expandTabsForTreeMove(rawTabs);
                                if (!expandedTabs.length) {
                                    return orig.call(this, workspaceId, ...rest);
                                }
                                self.#registerExplicitTreeMove(expandedTabs, { workspaceMove: true });
                                self.store.persistAll();
                                if (!changed && expandedTabs[0] === ctxTab) {
                                    return orig.call(this, workspaceId, ...rest);
                                }
                                self.#expandingTreeMove = true;
                                let asyncWsMove = false;
                                try {
                                    const res = self.#withTemporaryMoveSelection(expandedTabs, ctxTab, () =>
                                        orig.call(this, workspaceId, ...rest)
                                    );
                                    if (res && typeof res.then === "function") {
                                        asyncWsMove = true;
                                        return res.finally(() => {
                                            self.#expandingTreeMove = false;
                                        });
                                    }
                                    return res;
                                } finally {
                                    if (!asyncWsMove) {
                                        self.#expandingTreeMove = false;
                                    }
                                }
                            }
                    )
                );
            }

            if (typeof ws?.moveTabsToWorkspace === "function") {
                handles.push(
                    patchMethod(
                        ws,
                        "moveTabsToWorkspace",
                        (orig) =>
                            function (tabs, workspaceId, ...rest) {
                                if (self.#stopped || !Array.isArray(tabs) || !tabs.length) {
                                    return orig.call(this, tabs, workspaceId, ...rest);
                                }
                                const wsContainer =
                                    typeof this.workspaceElement === "function"
                                        ? this.workspaceElement(workspaceId)
                                        : null;
                                const isExplicitCrossWorkspaceTab = (t) => {
                                    if (
                                        !t ||
                                        !t.isConnected ||
                                        t.closing ||
                                        t.initializing ||
                                        t.hasAttribute?.("change-workspace") ||
                                        self.#pendingOpens.has(t) ||
                                        self.#pendingRestores.has(t) ||
                                        self.#adoptingOutTabs.has(t)
                                    ) {
                                        return false;
                                    }
                                    const node = self.tree.nodeOf(t);
                                    if (!self.tree.isNode(node)) {
                                        return false;
                                    }
                                    const targetContainer = t.pinned
                                        ? wsContainer?.pinnedTabsContainer
                                        : wsContainer?.tabsContainer;
                                    if (targetContainer?.contains?.(t)) {
                                        return false;
                                    }
                                    const curWs = t.getAttribute?.("zen-workspace-id") || "";
                                    if (workspaceId && curWs === workspaceId && !targetContainer) {
                                        return false;
                                    }
                                    return true;
                                };
                                const eligibleInput = tabs.filter(isExplicitCrossWorkspaceTab);
                                if (!eligibleInput.length) {
                                    return orig.call(this, tabs, workspaceId, ...rest);
                                }
                                const { tabs: expandedEligible } = self.#expandTabsForTreeMove(eligibleInput);
                                if (!expandedEligible.length) {
                                    return orig.call(this, tabs, workspaceId, ...rest);
                                }
                                self.#registerExplicitTreeMove(expandedEligible, { workspaceMove: true });
                                self.store.persistAll();
                                const expandedTabs =
                                    eligibleInput.length === tabs.length
                                        ? expandedEligible
                                        : [...new Set([...tabs, ...expandedEligible])];
                                return orig.call(this, expandedTabs, workspaceId, ...rest);
                            }
                    )
                );
            }

            return () => {
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
            };
        }

        /** 修正 Zen 垂直标签打开动画在隐藏子树或中途插入时的 margin-bottom 起止帧，消除闪烁跳动。 */
        #invalidateNativeFocusableItems() {
            try {
                gBrowser.tabContainer?._invalidateCachedVisibleTabs?.();
            } catch (_) {}
        }

        /**
         * 过滤掉被折叠隐藏（[tt-hidden]）的 0×0 节点，防止 Zen 原生 ZenDragAndDrop._animateTabMove
         * 在二分查找重叠项（getOverlappedElement）或计算边界（endBound / ariaFocusableItems.at(-1)）时
         * 因 0 屏幕坐标破坏单调性而使 #zen-drag-indicator 飞至窗口左上角 (0, 0) 或远端旧标签。
         */
        #attachFocusableItemsPatch() {
            const tabContainer = gBrowser.tabContainer;
            if (!tabContainer) {
                return () => {};
            }
            let proto = tabContainer;
            let desc = null;
            while (proto && !desc) {
                desc = Object.getOwnPropertyDescriptor(proto, "ariaFocusableItems");
                if (!desc) {
                    proto = Object.getPrototypeOf(proto);
                }
            }
            if (typeof desc?.get !== "function") {
                return () => {};
            }
            const self = this;
            const origGet = desc.get;
            const hadOwn = Object.prototype.hasOwnProperty.call(tabContainer, "ariaFocusableItems");
            const prevOwnDesc = hadOwn
                ? Object.getOwnPropertyDescriptor(tabContainer, "ariaFocusableItems")
                : null;

            Object.defineProperty(tabContainer, "ariaFocusableItems", {
                configurable: true,
                enumerable: desc.enumerable ?? true,
                get() {
                    const raw = origGet.call(this);
                    if (self.#stopped || !Array.isArray(raw) || !raw.length) {
                        return raw;
                    }
                    let hasHidden = false;
                    for (let i = 0; i < raw.length; i++) {
                        const item = raw[i];
                        if (
                            item &&
                            (item.hasAttribute?.(ATTR.hidden) ||
                                Boolean(item.closest?.(`[${ATTR.hidden}]`)))
                        ) {
                            hasHidden = true;
                            break;
                        }
                    }
                    if (!hasHidden) {
                        for (let i = 0; i < raw.length; i++) {
                            if (raw[i]) {
                                raw[i].elementIndex = i;
                            }
                        }
                        return raw;
                    }
                    const visible = [];
                    for (let i = 0; i < raw.length; i++) {
                        const item = raw[i];
                        if (!item) {
                            continue;
                        }
                        if (
                            item.hasAttribute?.(ATTR.hidden) ||
                            Boolean(item.closest?.(`[${ATTR.hidden}]`))
                        ) {
                            item.elementIndex = visible.length;
                            continue;
                        }
                        item.elementIndex = visible.length;
                        visible.push(item);
                    }
                    return visible;
                },
            });
            this.#invalidateNativeFocusableItems();

            return () => {
                try {
                    if (hadOwn && prevOwnDesc) {
                        Object.defineProperty(tabContainer, "ariaFocusableItems", prevOwnDesc);
                    } else {
                        delete tabContainer.ariaFocusableItems;
                    }
                    tabContainer._invalidateCachedVisibleTabs?.();
                } catch (_) {}
            };
        }

        /** 判断指定标签页当前是否正处于 Sine 模组管理面板（about:preferences#sineMods）。 */
        #isSineModsTab(tab) {
            if (
                !tab ||
                !tab.isConnected ||
                tab.closing ||
                !gBrowser.isTab(tab) ||
                tab.hasAttribute?.("zen-empty-tab") ||
                tab.hasAttribute?.(ATTR.virtualGroup)
            ) {
                return false;
            }
            const browser = tab.linkedBrowser;
            const spec = String(
                browser?.currentURI?.spec || browser?.contentWindow?.location?.href || ""
            );
            if (
                !/^about:(preferences|settings)/i.test(spec) &&
                !spec.startsWith("chrome://browser/content/preferences/")
            ) {
                return false;
            }
            const doc = browser?.contentDocument;
            if (doc) {
                const sineRoots = [
                    doc.getElementById?.("sineInstalledGroup"),
                    doc.getElementById?.("SineModsCategory"),
                    doc.getElementById?.("sineInstallationGroup"),
                ].filter(Boolean);
                if (sineRoots.length > 0) {
                    return sineRoots.some((el) => !el.hidden && !el.hasAttribute?.("hidden"));
                }
                const catItem = doc.getElementById?.("category-sine-mods");
                if (catItem && (catItem.selected || catItem.hasAttribute?.("selected"))) {
                    return true;
                }
                const categories = doc.getElementById?.("categories");
                if (categories?.currentView === "paneSineMods") {
                    return true;
                }
            }
            return /#(?:sineMods|zenMarketplace)\b/i.test(spec);
        }

        /**
         * 统一补齐从 Sine 模组标签页打开的任意模组设置新标签页（含第三方模组在 win/doc 捕获阶段
         * stopImmediatePropagation 后调用 gBrowser.addTrustedTab / addTab 的情形）的 openerTab 归属。
         */
        #isProtectedVirtualTab(tab) {
            return Boolean(
                tab &&
                    !tab.closing &&
                    gBrowser?.isTab?.(tab) &&
                    tab.hasAttribute?.(ATTR.virtualGroup)
            );
        }

        #ensureVirtualTabForceLoaded(tab, { deferInsert = false } = {}) {
            if (this.#stopped || !this.#isProtectedVirtualTab(tab)) {
                return;
            }
            if (!tab.hasAttribute("undiscardable")) {
                tab.setAttribute("tt-undiscardable", "1");
                try {
                    tab.undiscardable = true;
                } catch (_) {}
                if (!tab.hasAttribute("undiscardable")) {
                    tab.setAttribute("undiscardable", "");
                }
            }
            if (tab.hasAttribute("discarded")) {
                tab.removeAttribute("discarded");
            }
            if (tab.hasAttribute("discarded-skip-on-close")) {
                tab.removeAttribute("discarded-skip-on-close");
            }

            const currentVersionEncoded = encodeURIComponent(
                `data-tt-virtual-group="${VIRTUAL_PAGE_VERSION}"`
            );
            const currentVersionRaw = `data-tt-virtual-group="${VIRTUAL_PAGE_VERSION}"`;
            const isOutdatedVirtualUri = (spec) =>
                typeof spec === "string" &&
                spec.startsWith("data:text/html") &&
                !spec.includes(currentVersionEncoded) &&
                !spec.includes(currentVersionRaw);

            const loadVirtualFallbackPageIfNeeded = () => {
                if (this.#stopped || !this.#isProtectedVirtualTab(tab) || !tab.isConnected) {
                    return;
                }
                const browser = tab.linkedBrowser;
                const curSpec = browser?.currentURI?.spec || "";
                const stillUnloaded =
                    tab.hasAttribute("pending") ||
                    (!tab.hasAttribute("busy") &&
                        (!curSpec || curSpec === "about:blank" || isOutdatedVirtualUri(curSpec)));
                if (!stillUnloaded) {
                    return;
                }
                const meta = this.#getVirtualMeta(tab, true);
                if (!meta) {
                    return;
                }
                const principal = Services.scriptSecurityManager?.getSystemPrincipal?.();
                if (typeof browser?.loadURI !== "function" || !principal) {
                    return;
                }
                const isAi = meta.sourceKey?.startsWith("ai:");
                const isManual = meta.sourceKey?.startsWith("manual:");
                const openerForStyle =
                    !meta.sourceKey && meta.openerId ? this.#resolveJumpTargetTab(tab, false) : null;
                const sourceSpec = openerForStyle ? this.#getCachedTabFaviconSpec(openerForStyle) : null;
                const uriOpts = {
                    ...(isAi
                        ? {
                              noticeText: i18n.strings.ai?.notice || i18n.strings.virtualNotice,
                              jumpTitle: i18n.strings.ai?.jumpTitle || i18n.strings.virtualJumpTitle,
                          }
                        : isManual
                          ? {
                                noticeText: i18n.strings.manualFolder?.notice || i18n.strings.virtualNotice,
                                jumpTitle: i18n.strings.ai?.jumpTitle || i18n.strings.virtualJumpTitle,
                            }
                          : {}),
                    sourceIconFilter: sourceSpec?.filter || "",
                    sourceIconRadius:
                        sourceSpec?.borderRadius && sourceSpec.borderRadius !== "4px"
                            ? sourceSpec.borderRadius
                            : "",
                };
                const uri = makeVirtualGroupURI(
                    meta.groupTitle,
                    meta.sourceTitle,
                    meta.pageIcon,
                    this.#collectVirtualChildren(tab),
                    uriOpts
                );
                tab.removeAttribute("pending");
                tab.removeAttribute("discarded");
                tab.removeAttribute("discarded-skip-on-close");
                try {
                    browser.loadURI(Services.io.newURI(uri), { triggeringPrincipal: principal });
                } catch (_) {}
            };

            const forceInsertAndLoad = () => {
                if (this.#stopped || !this.#isProtectedVirtualTab(tab) || !tab.isConnected) {
                    return;
                }
                if (!tab.linkedPanel) {
                    try {
                        gBrowser.insertBrowser?.(tab);
                    } catch (_) {}
                }
                if (tab.hasAttribute("discarded")) {
                    tab.removeAttribute("discarded");
                }
                if (tab.hasAttribute("discarded-skip-on-close")) {
                    tab.removeAttribute("discarded-skip-on-close");
                }
                const curSpec = tab.linkedBrowser?.currentURI?.spec || "";
                if (
                    tab.linkedPanel &&
                    (tab.hasAttribute("pending") ||
                        (!tab.hasAttribute("busy") &&
                            (!curSpec || curSpec === "about:blank" || isOutdatedVirtualUri(curSpec))))
                ) {
                    const schedule =
                        window.queueMicrotask ||
                        (typeof queueMicrotask === "function"
                            ? queueMicrotask
                            : (fn) => setTimeout(fn, 0));
                    schedule(loadVirtualFallbackPageIfNeeded);
                }
            };

            if (deferInsert || !tab.isConnected) {
                const schedule =
                    window.queueMicrotask ||
                    (typeof queueMicrotask === "function"
                        ? queueMicrotask
                        : (fn) => setTimeout(fn, 0));
                schedule(forceInsertAndLoad);
            } else {
                forceInsertAndLoad();
            }
        }

        /** 彻底禁止虚拟分支标签页进入休眠或被手动/批量/工作区卸载。 */
        #attachVirtualNoUnloadPatches() {
            const self = this;
            const handles = [];
            if (typeof gBrowser?.discardBrowser === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "discardBrowser",
                        (orig) =>
                            function (aTab, ...rest) {
                                if (!self.#stopped && self.#isProtectedVirtualTab(aTab)) {
                                    self.#ensureVirtualTabForceLoaded(aTab);
                                    return false;
                                }
                                return orig.call(this, aTab, ...rest);
                            }
                    )
                );
            }
            if (typeof gBrowser?.prepareDiscardBrowser === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "prepareDiscardBrowser",
                        (orig) =>
                            function (aTab, ...rest) {
                                if (!self.#stopped && self.#isProtectedVirtualTab(aTab)) {
                                    return Promise.resolve(false);
                                }
                                return orig.call(this, aTab, ...rest);
                            }
                    )
                );
            }
            if (typeof gBrowser?.explicitUnloadTabs === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "explicitUnloadTabs",
                        (orig) =>
                            function (tabs, ...rest) {
                                if (!self.#stopped) {
                                    const filtered = Array.from(tabs || []).filter(
                                        (t) => !self.#isProtectedVirtualTab(t)
                                    );
                                    if (!filtered.length) {
                                        return Promise.resolve(true);
                                    }
                                    return orig.call(this, filtered, ...rest);
                                }
                                return orig.call(this, tabs, ...rest);
                            }
                    )
                );
            }
            return () => {
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
            };
        }

        /** 拦截虚拟分支标签页通过原生更改标签/更改图标触发的 setTabTitle 与 setIcon，同步持久化自身标题与自定义图标。 */
        #attachVirtualLabelAndIconPatches() {
            const self = this;
            const handles = [];
            if (typeof gBrowser?.setIcon === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "setIcon",
                        (orig) =>
                            function (aTab, aIconURL, ...rest) {
                                const res = orig.call(this, aTab, aIconURL, ...rest);
                                if (
                                    !self.#stopped &&
                                    !self.#applyingVirtualVisuals &&
                                    aTab?.isConnected &&
                                    !aTab.closing &&
                                    aTab.hasAttribute?.(ATTR.virtualGroup)
                                ) {
                                    self.#syncVirtualUserIcon(aTab, ["image"], aIconURL);
                                    self.#ensureVirtualTabVisuals(aTab, false);
                                }
                                return res;
                            }
                    )
                );
            }
            if (typeof gBrowser?.setTabTitle === "function") {
                handles.push(
                    patchMethod(
                        gBrowser,
                        "setTabTitle",
                        (orig) =>
                            function (aTab, ...rest) {
                                const res = orig.call(this, aTab, ...rest);
                                if (
                                    !self.#stopped &&
                                    !self.#applyingVirtualVisuals &&
                                    aTab?.isConnected &&
                                    !aTab.closing &&
                                    aTab.hasAttribute?.(ATTR.virtualGroup)
                                ) {
                                    self.#syncVirtualUserLabel(aTab, ["label"]);
                                    self.#ensureVirtualTabVisuals(aTab, false);
                                }
                                return res;
                            }
                    )
                );
            }
            return () => {
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
            };
        }

        #attachSineModsOpenerPatch() {
            if (typeof gBrowser?.addTab !== "function") {
                return () => {};
            }
            const self = this;
            const handle = patchMethod(
                gBrowser,
                "addTab",
                (orig) =>
                    function (aURI, options, ...rest) {
                        if (!self.#stopped && !self.#creatingVirtualGroup) {
                            const opts = options && typeof options === "object" ? options : {};
                            const hasExplicitRelation =
                                opts.relatedToCurrent != null ||
                                Boolean(opts.openerBrowser) ||
                                Boolean(opts.openerTab) ||
                                Boolean(opts.pinned) ||
                                Boolean(opts.essential) ||
                                Boolean(opts._forZenEmptyTab) ||
                                Boolean(opts.bulkOrderedOpen) ||
                                Boolean(opts.createLazyBrowser) ||
                                Boolean(opts.skipLoad) ||
                                Boolean(opts.fromExternal);
                            if (!hasExplicitRelation) {
                                const uriStr =
                                    typeof aURI === "string"
                                        ? aURI.trim()
                                        : String(aURI?.spec || "").trim();
                                const isSineModUri =
                                    /^chrome:\/\/(?:sine|userscripts)\/content\//i.test(uriStr);
                                const isBlank =
                                    !uriStr ||
                                    uriStr === "about:blank" ||
                                    uriStr === "about:newtab" ||
                                    uriStr === "about:home" ||
                                    Boolean(window.isBlankPageURL?.(uriStr));
                                let sineOpenerTab = null;
                                const now = Date.now();
                                if (self.#pendingPrefsOpenerTab) {
                                    const pending = self.#pendingPrefsOpenerTab;
                                    if (
                                        now - pending.ts <= 1500 &&
                                        self.#isSineModsTab(pending.tab)
                                    ) {
                                        if (!isBlank || isSineModUri) {
                                            sineOpenerTab = pending.tab;
                                            self.clearSinePrefsOpenerTab();
                                        }
                                    } else {
                                        self.clearSinePrefsOpenerTab();
                                    }
                                }
                                if (
                                    !sineOpenerTab &&
                                    isSineModUri &&
                                    self.#isSineModsTab(this.selectedTab)
                                ) {
                                    sineOpenerTab = this.selectedTab;
                                }
                                if (sineOpenerTab) {
                                    const patchedOpts = { ...opts };
                                    if (this.selectedTab === sineOpenerTab) {
                                        patchedOpts.relatedToCurrent = true;
                                    }
                                    const lowerUri = uriStr.toLowerCase();
                                    const isInternalPrivileged =
                                        lowerUri.startsWith("about:") ||
                                        lowerUri.startsWith("chrome://") ||
                                        lowerUri.startsWith("resource://") ||
                                        lowerUri.startsWith("moz-extension://");
                                    if (
                                        patchedOpts.userContextId == null &&
                                        !isInternalPrivileged &&
                                        sineOpenerTab.userContextId
                                    ) {
                                        patchedOpts.userContextId = sineOpenerTab.userContextId;
                                    }
                                    if (
                                        patchedOpts.tabGroup === undefined &&
                                        sineOpenerTab.group?.hasAttribute?.("split-view-group")
                                    ) {
                                        patchedOpts.tabGroup = null;
                                    }
                                    const prevOverride = self.#creatingTabOpenerOverride;
                                    self.#creatingTabOpenerOverride = sineOpenerTab;
                                    try {
                                        const createdTab = orig.call(this, aURI, patchedOpts, ...rest);
                                        if (
                                            createdTab &&
                                            createdTab !== sineOpenerTab &&
                                            createdTab.openerTab !== sineOpenerTab
                                        ) {
                                            try {
                                                createdTab.openerTab = sineOpenerTab;
                                            } catch (_) {}
                                        }
                                        return createdTab;
                                    } finally {
                                        self.#creatingTabOpenerOverride = prevOverride;
                                    }
                                }
                            }
                        }
                        return orig.call(this, aURI, options, ...rest);
                    }
            );
            return () => {
                try {
                    handle.remove();
                } catch (_) {}
            };
        }

        #attachOpenAnimationPatch() {
            const mgr = window.gZenVerticalTabsManager;
            if (typeof mgr?._startItemOpenAnimation !== "function") {
                return () => {};
            }
            const self = this;
            const handle = patchMethod(
                mgr,
                "_startItemOpenAnimation",
                (orig) => function (aItem, marginBottom) {
                    if (!self.#stopped && aItem?.isConnected && gBrowser.isTab(aItem)) {
                        if (aItem.hasAttribute(ATTR.hidden)) {
                            aItem.style.removeProperty("margin-bottom");
                            aItem.style.removeProperty("opacity");
                            return Promise.resolve();
                        }
                        if (Array.isArray(marginBottom) && marginBottom.length === 2) {
                            const visibleItems = gBrowser.tabContainer?.ariaFocusableItems;
                            if (visibleItems?.length) {
                                const isLastNow = visibleItems[visibleItems.length - 1] === aItem;
                                if (!isLastNow && marginBottom[0] === "0px") {
                                    const h =
                                        window.windowUtils?.getBoundsWithoutFlushing?.(aItem)
                                            ?.height ||
                                        aItem.getBoundingClientRect?.().height ||
                                        0;
                                    if (h > 0) {
                                        const start = `-${Math.round(h)}px`;
                                        aItem.style.marginBottom = start;
                                        marginBottom = [start, "0px"];
                                    }
                                } else if (isLastNow && marginBottom[0] !== "0px") {
                                    aItem.style.marginBottom = "0px";
                                    marginBottom = ["0px", "0px"];
                                }
                            }
                        }
                    }
                    return orig.call(this, aItem, marginBottom);
                }
            );
            return () => {
                try {
                    handle.remove();
                } catch (_) {}
            };
        }

        /** 批量关闭（removeTabs）前置展开：把入参中的折叠父标签尚未关闭的隐藏后代一并补入待关闭列表。 */
        #expandCollapsedInCloseBatch(tabs) {
            const tree = this.tree;
            const inBatch = new Set(tabs);
            const extraDescTabs = [];
            const collapsedParents = [];
            let changed = false;
            for (const tab of tabs) {
                if (!tab || tab.closing || tab.pinned) {
                    continue;
                }
                const node = tree.nodeOf(tab);
                if (!tree.isNode(node) || !tree.isCollapsed(node)) {
                    continue;
                }
                const matesAlive = tree
                    .membersOf(node)
                    .some((m) => !m.closing && !inBatch.has(m));
                if (matesAlive) {
                    continue;
                }
                let addedForNode = false;
                for (const descTab of tree.tabsOf(tree.descendantsOf(node, true)).reverse()) {
                    if (!descTab.closing && !inBatch.has(descTab)) {
                        inBatch.add(descTab);
                        extraDescTabs.push(descTab);
                        changed = true;
                        addedForNode = true;
                    }
                }
                if (addedForNode) {
                    for (const m of tree.membersOf(node)) {
                        if (!m.closing) {
                            collapsedParents.push(m);
                        }
                    }
                }
            }
            return {
                tabs: changed ? [...extraDescTabs, ...tabs] : tabs,
                extraDescTabs,
                collapsedParents,
            };
        }

        /** 浏览器标签生命周期与指针交互总分发器（大量高频率变更均汇入微任务 #flush 批处理）。 */
        handleEvent(event) {
            if (this.#stopped) {
                return;
            }
            const target = event.target;
            switch (event.type) {
                case "TabOpen":
                    if (this.#creatingVirtualGroup) {
                        break;
                    }
                    if (gBrowser.isTab(target)) {
                        // 在 animateItemOpen 强制测高前禁用 margin-inline-start 过渡，避免新建/恢复时先未缩进再右滑
                        target.setAttribute(ATTR.entering, "");
                        const openNow = Date.now();
                        this.#tabOpenTimes.set(target, openNow);
                        this.#ensureTabCreatedAt(target, { fallbackTs: openNow });
                        if (!target.openerTab && this.#creatingTabOpenerOverride) {
                            const overrideTab = this.#creatingTabOpenerOverride;
                            if (
                                overrideTab?.isConnected &&
                                !overrideTab.closing &&
                                overrideTab !== target &&
                                !target.pinned &&
                                !target.hasAttribute?.("zen-empty-tab")
                            ) {
                                try {
                                    target.openerTab = overrideTab;
                                } catch (_) {}
                            }
                        }
                    }
                    this.#pendingOpens.add(target);
                    this.scheduleFlush();
                    break;
                case "TabClose":
                    this.#onTabClose(target);
                    break;
                case "TabMove":
                case "TabUngrouped":
                case "ZenSplitViewTabsSplit":
                case "ZenTabRemovedFromSplit":
                    if (!this.tree.internalMoves && !this.#isMirroredChange()) {
                        this.#pendingMoves.add(target);
                    }
                    this.scheduleFlush();
                    break;
                case "TabGrouped":
                    this.#pendingGrouped.add(target);
                    this.scheduleFlush();
                    break;
                case "TabGroupRemoved":
                    setTimeout(() => {
                        if (!this.#stopped) {
                            this.scheduleFlush();
                        }
                    }, 0);
                    break;
                case "TabSelect": {
                    const prev = this.#activeTab;
                    const next =
                        target && gBrowser.isTab(target) ? target : gBrowser.selectedTab;
                    this.#activeTab = next;
                    if (prev !== next) {
                        this.#hoveredVirtualCardItem = null;
                    }
                    if (this.#pendingPrefsOpenerTab && next !== this.#pendingPrefsOpenerTab.tab) {
                        this.clearSinePrefsOpenerTab();
                    }
                    if (prev && prev !== next) {
                        this.#spawnChain.delete(prev);
                        this.#spawnChain.delete(this.nodeOf(prev));
                        this.#spawnChain.delete(next);
                        this.#spawnChain.delete(this.nodeOf(next));
                    }
                    if (next) {
                        const selectNow = Date.now();
                        this.#recordTabLastAccess(next);
                        if (!prev || prev !== next || !this.#tabViewCounts.has(next)) {
                            this.#incrementTabViewCount(next, selectNow);
                            if (prev && prev !== next) {
                                this.#maybeAutoPromoteByViewCount(next, selectNow);
                            }
                        }
                        this.#tabHistory?.recordSelection(next);
                        const node = this.nodeOf(next);
                        this.#keepSelectedHoverBranchesOpen(node);
                        if (node?.hasAttribute(ATTR.hidden)) {
                            this.#expandAncestors(node);
                            this.#scheduleEnsureTabVisible(next, { waitExpand: true });
                        }
                        if (next.hasAttribute(ATTR.virtualGroup)) {
                            this.#ensureVirtualTabVisuals(next, true);
                            this.#scheduleActiveVirtualSync();
                        }
                    }
                    this.#parentNavigator?.refreshSelection();
                    this.scheduleFlush();
                    break;
                }
                case "TabPinned":
                    this.#pinnedGroups.delete(target);
                    if (target?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#cleanupVirtualTab(target);
                    }
                    this.#clearWaiter(this.tree.nodeOf(target));
                    this.#clearWaiter(target);
                    this.tree.detach(target);
                    this.scheduleFlush();
                    break;
                case "TabUnpinned":
                    this.#pinnedGroups.delete(target);
                    this.scheduleFlush();
                    break;
                case "SSTabRestoring": {
                    const savedCreated = this.#readSavedCreatedAt(target);
                    if (savedCreated > 0) {
                        this.#tabCreatedTimes.set(target, savedCreated);
                    }
                    const savedViews = this.#readSavedViewEvents(target);
                    if (savedViews) {
                        const existing = this.#tabViewCounts.get(target) || [];
                        const merged = this.#mergeViewEvents(savedViews.events, existing);
                        this.#tabViewCounts.set(target, merged);
                        if (savedViews.dirty || merged.length !== savedViews.events.length) {
                            this.#writeSavedViewEvents(target, merged);
                        }
                    }
                    this.#recordTabLastAccess(target, Number(target?.lastAccessed) || 0);
                    this.#tabHistory?.handleTabRestoring?.(target);
                    const value = this.store.rawSessionValueOf(target);
                    const alreadyCurrent =
                        this.store.hasSaved(target) && this.store.savedValue(target) === value;
                    if (!alreadyCurrent) {
                        this.store.restore(target);
                        this.#pendingRestores.add(target);
                        this.scheduleFlush();
                    }
                    if (target?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#ensureVirtualTabForceLoaded(target);
                        this.#ensureVirtualTabVisuals(target, true);
                    } else if (
                        target &&
                        !target.closing &&
                        !this.#tdBoundTabs.has(target) &&
                        !target.hasAttribute?.(ATTR.parent)
                    ) {
                        let hasTdSource = false;
                        try {
                            hasTdSource = Boolean(
                                SessionStore?.getCustomTabValue?.(target, TAB_DEPOSIT_SOURCE_GROUP_KEY)
                            );
                        } catch (_) {}
                        if (hasTdSource) {
                            this.#pendingOpens.add(target);
                            this.scheduleFlush();
                        }
                    }
                    break;
                }
                case "SSTabRestored":
                    if (target?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#ensureVirtualTabForceLoaded(target);
                        this.#ensureVirtualTabVisuals(target, true);
                        this.#pushVirtualCardUpdate(target, true);
                    }
                    break;
                case "TabAttrModified": {
                    if (!gBrowser.isTab(target) || target.closing) {
                        break;
                    }
                    const changed = event.detail?.changed;
                    if (
                        target.hasAttribute(ATTR.virtualGroup) &&
                        (!Array.isArray(changed) ||
                            !changed.length ||
                            changed.some(
                                (a) => a === "pending" || a === "discarded" || a === "undiscardable"
                            ))
                    ) {
                        this.#ensureVirtualTabForceLoaded(target);
                    }
                    const attrTouched =
                        !Array.isArray(changed) ||
                        !changed.length ||
                        changed.some((a) => a === "image" || a === "zen-static-icon" || a === "label");
                    const openerTouched =
                        attrTouched || (Array.isArray(changed) && changed.includes("style"));
                    if (openerTouched && (target.pinned || target.hasAttribute("zen-essential"))) {
                        this.#onOpenerAttrModified(target, changed);
                    }
                    if (
                        attrTouched &&
                        !this.#applyingVirtualVisuals &&
                        target.hasAttribute(ATTR.virtualGroup)
                    ) {
                        this.#syncVirtualUserLabel(target, changed);
                        this.#syncVirtualUserIcon(target, changed);
                        this.#ensureVirtualTabVisuals(target, false);
                    }
                    if (
                        !this.#applyingVirtualVisuals &&
                        (!Array.isArray(changed) ||
                            !changed.length ||
                            changed.some((a) => a === "label" || a === "busy" || a === "pending"))
                    ) {
                        const changedNode = this.nodeOf(target);
                        if (this.tree.isNode(changedNode)) {
                            for (let anc = changedNode; anc; anc = this.tree.parentOf(anc)) {
                                if (anc.hasAttribute?.(ATTR.hasChildren)) {
                                    this.#evaluateTreeAutoRename(anc);
                                }
                            }
                        }
                    }
                    const node = this.nodeOf(target);
                    const selectedTab = gBrowser.selectedTab;
                    if (
                        selectedTab &&
                        selectedTab !== target &&
                        selectedTab.hasAttribute?.(ATTR.virtualGroup) &&
                        (!Array.isArray(changed) ||
                            !changed.length ||
                            changed.some(
                                (a) =>
                                    a === "label" ||
                                    a === "image" ||
                                    a === "zen-static-icon" ||
                                    a === "pending" ||
                                    STATUS_ATTRS.has(a)
                            ))
                    ) {
                        const selectedNode = this.nodeOf(selectedTab);
                        if (this.tree.isNode(selectedNode) && this.tree.isNode(node) && this.tree.isAncestor(selectedNode, node)) {
                            this.#scheduleActiveVirtualSync();
                        }
                    }
                    if (
                        Array.isArray(changed) &&
                        changed.length &&
                        !changed.some((a) => STATUS_ATTRS.has(a))
                    ) {
                        break;
                    }
                    if (this.tree.isNode(node) && this.tree.ancestorsCollapsed(node)) {
                        this.#scheduleStatusRefresh();
                    }
                    break;
                }
                case "mouseover":
                case "mousemove":
                    if (this.#hoverPreviewRootEl?.contains(target)) {
                        this.#clearHoverPreviewTimers();
                        this.#setTwistyHover(null);
                        this.#setCollapsedTabHover(null);
                        this.#setHoverExpandTarget(null);
                        break;
                    }
                    if (this.#parentNavigator?.move(event)) {
                        this.#hideSidebarTreePreview({ immediate: true });
                        this.#setTwistyHover(null);
                        this.#setCollapsedTabHover(null);
                        this.#setHoverExpandTarget(null);
                        if (this.tree.hoverExpanded.size) {
                            if (document.documentElement.hasAttribute("tt-nav-open")) {
                                if (!this.#deferredHoverRestoreTimer) {
                                    this.#deferredHoverRestoreTimer = setTimeout(() => {
                                        this.#deferredHoverRestoreTimer = null;
                                        if (!this.#stopped) this.#restoreHoverCollapsed();
                                    }, 340);
                                }
                            } else {
                                this.#restoreHoverCollapsed();
                            }
                        }
                        break;
                    }
                    if (isSidebarExpanded()) {
                        this.#setCollapsedTabHover(null);
                        this.#setTwistyHover(this.#expandedTwistyTab(event));
                        if (gBrowser.tabContainer.contains(target)) {
                            const tab = target.closest?.(".tabbrowser-tab");
                            const node = event.buttons || !tab ? null : this.nodeOf(tab);
                            this.#setHoverExpandTarget(node);
                            this.#handleSidebarPreviewHover(event, target, tab, node);
                        } else {
                            this.#restoreHoverCollapsed();
                            this.#handleSidebarPreviewHover(event, target, null, null);
                        }
                    } else if (event.buttons) {
                        if (!this.#collapsedCountPress) {
                            this.#setTwistyHover(null);
                            this.#setCollapsedTabHover(null);
                        }
                        this.#setHoverExpandTarget(null);
                        this.#handleSidebarPreviewHover(event, target, null, null);
                    } else {
                        const hit = this.#collapsedPointHit(event.clientX, event.clientY, target);
                        this.#setTwistyHover(hit.countTab);
                        this.#setCollapsedTabHover(hit.tab);
                        if (hit.tab || gBrowser.tabContainer.contains(target)) {
                            const tab = hit.tab;
                            const node = !tab ? null : this.nodeOf(tab);
                            this.#setHoverExpandTarget(node);
                            this.#handleSidebarPreviewHover(event, target, tab, node);
                        } else {
                            this.#restoreHoverCollapsed();
                            this.#handleSidebarPreviewHover(event, target, null, null);
                        }
                    }
                    break;
                case "mouseout": {
                    const collapsedRelHit =
                        !isSidebarExpanded() && event.relatedTarget
                            ? this.#collapsedPointHit(event.clientX, event.clientY, event.relatedTarget)
                            : null;
                    if (
                        this.#hoverPreviewTimer &&
                        (!event.relatedTarget ||
                            (this.#hoverPreviewTarget?.contains?.(target) &&
                                !this.#hoverPreviewTarget?.contains?.(event.relatedTarget) &&
                                collapsedRelHit?.tab !== this.tree.leadOf(this.#hoverPreviewTarget)))
                    ) {
                        clearTimeout(this.#hoverPreviewTimer);
                        this.#hoverPreviewTimer = null;
                        this.#hoverPreviewTarget = null;
                    }
                    if (this.#hoverPreviewRootEl && !this.#hoverPreviewRootEl.hidden) {
                        const previewAnchor = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                        const rel = event.relatedTarget;
                        const tabMenu = document.getElementById("tabContextMenu");
                        const menuOpen = tabMenu?.state === "open" || tabMenu?.state === "showing";
                        if (!menuOpen) {
                            if (!rel) {
                                if (!this.#hoverPreviewRootEl.contains(target) && !this.#hoverPreviewRootEl.matches?.(":hover")) {
                                    if (this.#isPointerInSidebarPreviewBridge(event, previewAnchor)) {
                                        this.#scheduleHideSidebarPreview(65);
                                    } else {
                                        this.#hideSidebarTreePreview({ immediate: true });
                                    }
                                }
                            } else if (
                                ((previewAnchor &&
                                    previewAnchor.contains(target) &&
                                    !previewAnchor.contains(rel) &&
                                    collapsedRelHit?.tab !== previewAnchor) ||
                                    (gBrowser.tabContainer.contains(target) && !gBrowser.tabContainer.contains(rel))) &&
                                !this.#hoverPreviewRootEl.contains(rel)
                            ) {
                                if (this.#isPointerInSidebarPreviewBridge(event, previewAnchor)) {
                                    this.#scheduleHideSidebarPreview(65);
                                } else {
                                    this.#hideSidebarTreePreview({ immediate: true });
                                }
                            }
                        }
                    }
                    if (!event.relatedTarget) {
                        this.#setTwistyHover(null);
                        this.#setCollapsedTabHover(null);
                        if (target?.ownerDocument === document) this.#parentNavigator?.leaveWindow(event);
                    }
                    if (
                        gBrowser.tabContainer.contains(target) &&
                        !gBrowser.tabContainer.contains(event.relatedTarget)
                    ) {
                        this.#setTwistyHover(null);
                        this.#setCollapsedTabHover(null);
                        if (this.tree.hoverExpanded.size && document.documentElement.hasAttribute("tt-nav-open")) {
                            if (!this.#deferredHoverRestoreTimer) {
                                this.#deferredHoverRestoreTimer = setTimeout(() => {
                                    this.#deferredHoverRestoreTimer = null;
                                    if (!this.#stopped) this.#restoreHoverCollapsed();
                                }, 340);
                            }
                        } else {
                            this.#restoreHoverCollapsed();
                        }
                    }
                    break;
                }
                case "mousedown":
                    clearTimeout(this.#hoverExpandTimer);
                    this.#hoverExpandTimer = null;
                    if (!this.#hoverPreviewRootEl?.contains(target)) {
                        this.#hideSidebarTreePreview({ immediate: true });
                    }
                    this.#onTwistyMouse(event);
                    break;
                case "mouseup":
                    this.#onTwistyMouse(event);
                    break;
                case "click":
                    this.#onTwistyMouse(event);
                    break;
                case "dblclick":
                    this.#onTabDblClick(event);
                    break;
                case "contextmenu":
                    this.#onParentCloseContextMenu(event);
                    break;
            }
        }

        /** 获取同一触发源连续打开同类子标签时的上一个紧邻落点，使新开页按打开顺序顺排聚拢。 */
        #findSpawnAnchor(openerKey, section, expectedParent) {
            const list = this.#spawnChain.get(openerKey);
            if (!list?.length) {
                return null;
            }
            const tree = this.tree;
            const alive = [];
            for (const n of list) {
                if (
                    n.isConnected &&
                    tree.isNode(n) &&
                    n.parentElement === section &&
                    tree.parentOf(n) === (expectedParent ?? null)
                ) {
                    alive.push(n);
                }
            }
            if (alive.length !== list.length) {
                if (alive.length) {
                    this.#spawnChain.set(openerKey, alive);
                } else {
                    this.#spawnChain.delete(openerKey);
                }
            }
            return alive.at(-1) ?? null;
        }

        #recordSpawnNode(openerKey, node, tab) {
            if (!openerKey || !node || (this.#activeTab ?? gBrowser.selectedTab) === tab) {
                return;
            }
            let list = this.#spawnChain.get(openerKey);
            if (!list) {
                list = [];
                this.#spawnChain.set(openerKey, list);
            }
            if (!list.includes(node)) {
                list.push(node);
            }
        }

        /** 沿指定节点向上展开所有处于折叠状态的祖先节点（不主动触发重排，供批处理链路统一刷新）。 */
        #expandAncestorChain(startNode) {
            const tree = this.tree;
            for (let p = startNode, i = 0; p && i < MAX_DEPTH_WALK; p = tree.parentOf(p), i++) {
                this.#tdPendingCollapsed.delete(p);
                if (tree.hasCollapsedAttr(p) || tree.hoverExpanded.has(p)) {
                    tree.setCollapsedAttr(p, false);
                }
            }
        }

        #applyCollapsedParentOnOpen(parent, tabNode) {
            const tree = this.tree;
            if (!tree.isCollapsed(parent) && !tree.ancestorsCollapsed(parent)) {
                return;
            }
            const selectedNode = gBrowser.selectedTab ? tree.nodeOf(gBrowser.selectedTab) : null;
            if (selectedNode === tabNode) {
                this.#expandAncestorChain(parent);
            } else {
                // 在已折叠父标签下后台打开子页时保持折叠，并在最外层可见折叠父节点的数量徽标上播放放大与阴影提示
                this.#pendingFlashes.add(tree.highestCollapsedAncestor(parent) ?? parent);
            }
        }

        /** 优先读取 Zen Browser 已渲染在标签页上的标题文本，避免冗余网页信息抓取。 */
        #extractDisplayLabel(tab) {
            if (!tab) {
                return "";
            }
            const raw =
                tab.zenStaticLabel ||
                tab.getAttribute?.("label") ||
                tab.label ||
                tab.querySelector?.(".tab-text")?.textContent ||
                tab.linkedBrowser?.contentTitle ||
                "";
            return String(raw).trim();
        }

        /** 提取来源或子标签页当前有效 URL（兼顾延迟加载/固定初始状态/会话备份）。 */
        #extractOpenerUrl(opener) {
            if (!opener) {
                return "";
            }
            let url = "";
            try {
                url =
                    opener.linkedBrowser?.currentURI?.displaySpec ||
                    opener.linkedBrowser?.currentURI?.spec ||
                    "";
            } catch (_) {}
            if (!url || url === "about:blank") {
                url =
                    opener.getAttribute?.("zen-tab-url") ||
                    opener.getAttribute?.("url") ||
                    opener._zenPinnedInitialState?.entry?.url ||
                    opener._zenPinnedInitialState?.url ||
                    opener.linkedBrowser?.__SS_restore_data?.entries?.at?.(-1)?.url ||
                    "";
            }
            return url && url !== "about:blank" ? url : "";
        }

        /**
         * 同步抽取标签页已有图标候选：
         * 与导航面板共用 resolveTabFaviconSpec 候选序列（含 CSS content 替代图标、DOM src、image 属性等），
         * 第 1 轮直取已渲染位图/原生安全图标，第 2 轮本地 URI/SVG 优先于远程 HTTP URL。
         */
        #extractSyncTabIcon(tab) {
            if (!tab) {
                return "";
            }
            const spec = resolveTabFaviconSpec(tab, window);
            let firstLocal = "";
            let firstSvg = "";
            let firstRemote = "";
            for (const raw of spec.sources) {
                const icon = unwrapTabIcon(raw);
                if (!icon || icon === VIRTUAL_GROUP_ICON || isDummyTabIcon(icon)) {
                    continue;
                }
                if (isTabStripSafeIcon(icon)) {
                    return icon;
                }
                if (/^data:image\/svg\+xml/i.test(icon)) {
                    if (!firstSvg) {
                        firstSvg = icon;
                    }
                    continue;
                }
                if (/^https?:/i.test(icon)) {
                    if (!firstRemote) {
                        firstRemote = icon;
                    }
                    continue;
                }
                if (!firstLocal) {
                    firstLocal = icon;
                }
            }
            return firstLocal || firstSvg || firstRemote;
        }

        #makeIconCacheKey(iconUrl, paintKey = "") {
            return paintKey ? `${iconUrl}@@${paintKey}` : iconUrl;
        }

        #storeIconCacheEntry(cacheKey, dataUri) {
            if (!cacheKey || !dataUri || this.#stopped) {
                return;
            }
            if (this.#iconDataUriCache.has(cacheKey)) {
                this.#iconDataUriCache.delete(cacheKey);
            } else if (this.#iconDataUriCache.size >= 128) {
                const oldestKey = this.#iconDataUriCache.keys().next().value;
                this.#iconDataUriCache.delete(oldestKey);
            }
            this.#iconDataUriCache.set(cacheKey, dataUri);
        }

        /** 通过特权 Image + offscreen canvas 兜底解码 moz-icon: 或 fetch 受限图片资源为 PNG Data URI。 */
        async #decodeImageUrlViaCanvas(iconUrl, maxSize = 32) {
            if (
                !iconUrl ||
                typeof Image === "undefined" ||
                typeof document.createElementNS !== "function"
            ) {
                return "";
            }
            return new Promise((resolve) => {
                const img = new Image();
                let done = false;
                const finish = (val) => {
                    if (done) {
                        return;
                    }
                    done = true;
                    clearTimeout(timer);
                    img.onload = img.onerror = null;
                    resolve(val);
                };
                const timer = setTimeout(() => finish(""), 1500);
                img.onerror = () => finish("");
                img.onload = () => {
                    const w = img.naturalWidth || 16;
                    const h = img.naturalHeight || 16;
                    if (w > 4096 || h > 4096) {
                        return finish("");
                    }
                    try {
                        const canvas = document.createElementNS(
                            "http://www.w3.org/1999/xhtml",
                            "canvas"
                        );
                        const scale = Math.min(1, maxSize / Math.max(w, h));
                        canvas.width = Math.max(1, Math.round(w * scale));
                        canvas.height = Math.max(1, Math.round(h * scale));
                        const ctx = canvas.getContext("2d", { willReadFrequently: true });
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = "high";
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                        let visible = false;
                        for (let i = 3; i < pixels.length; i += 4) {
                            if (pixels[i] > 10) {
                                visible = true;
                                break;
                            }
                        }
                        if (!visible) {
                            return finish("");
                        }
                        const pngData = canvas.toDataURL("image/png");
                        finish(pngData?.startsWith("data:image/png") ? pngData : "");
                    } catch (_) {
                        finish("");
                    }
                };
                img.src = iconUrl;
            });
        }

        /** 缓存并复用图标拉取结果（带并发合并与 4s 超时保护），将远程或 chrome/page-icon/moz-icon 转为内联 Data URI。 */
        async #fetchAsDataUri(iconUrl, contextPaint = null, paintKey = "") {
            if (!iconUrl) {
                return "";
            }
            if (/^data:image\//i.test(iconUrl)) {
                return adaptSvgUriForImg(iconUrl, contextPaint);
            }
            const cacheKey = this.#makeIconCacheKey(iconUrl, paintKey);
            const cached = this.#iconDataUriCache.get(cacheKey);
            if (cached !== undefined) {
                return cached;
            }
            const inflight = this.#iconInflight.get(cacheKey);
            if (inflight) {
                return inflight;
            }
            const task = (async () => {
                if (iconUrl.startsWith("page-icon:")) {
                    const innerUrl = iconUrl.slice("page-icon:".length);
                    const fromPlaces = await this.#placesFaviconForUrl(innerUrl, contextPaint, paintKey);
                    if (fromPlaces) {
                        return fromPlaces;
                    }
                }
                if (/^moz-icon:/i.test(iconUrl)) {
                    return this.#decodeImageUrlViaCanvas(iconUrl);
                }
                if (
                    typeof fetch !== "function" ||
                    !/^(?:chrome|resource|about|https?|moz-extension|blob|page-icon):/i.test(iconUrl)
                ) {
                    return "";
                }
                let controller = null;
                let abortTimer = 0;
                try {
                    if (typeof AbortController === "function") {
                        controller = new AbortController();
                        abortTimer = setTimeout(() => {
                            try {
                                controller.abort();
                            } catch (_) {}
                        }, 4000);
                    }
                    const resp = await (controller
                        ? fetch(iconUrl, { signal: controller.signal })
                        : fetch(iconUrl));
                    if (!resp?.ok) {
                        return this.#decodeImageUrlViaCanvas(iconUrl);
                    }
                    const ctype = (resp.headers?.get?.("content-type") || "").toLowerCase();
                    if (ctype.includes("svg") || /\.svg(?:[?#]|$)/i.test(iconUrl)) {
                        const svgText = await resp.text();
                        return adaptSvgTextForImg(svgText, contextPaint) || "";
                    }
                    const buf = await resp.arrayBuffer();
                    if (!buf?.byteLength || buf.byteLength > 524288) {
                        return "";
                    }
                    let mime = ctype.split(";")[0].trim();
                    if (!mime || !mime.startsWith("image/")) {
                        if (/\.ico(?:[?#]|$)/i.test(iconUrl)) {
                            mime = "image/x-icon";
                        } else if (/\.jpe?g(?:[?#]|$)/i.test(iconUrl)) {
                            mime = "image/jpeg";
                        } else if (/\.webp(?:[?#]|$)/i.test(iconUrl)) {
                            mime = "image/webp";
                        } else if (/\.gif(?:[?#]|$)/i.test(iconUrl)) {
                            mime = "image/gif";
                        } else {
                            mime = "image/png";
                        }
                    }
                    const b64 = arrayBufferToBase64(buf);
                    return b64 ? `data:${mime};base64,${b64}` : "";
                } catch (_) {
                    return this.#decodeImageUrlViaCanvas(iconUrl);
                } finally {
                    if (abortTimer) {
                        clearTimeout(abortTimer);
                    }
                }
            })();

            this.#iconInflight.set(cacheKey, task);
            try {
                const resolved = await task;
                if (resolved) {
                    this.#storeIconCacheEntry(cacheKey, resolved);
                }
                return resolved;
            } finally {
                this.#iconInflight.delete(cacheKey);
            }
        }

        /** 通过 offscreen canvas 将矢量 SVG 图标光栅化为 32px PNG Data URI（避开侧边栏 XUL image 绘制矢量模糊或 context-fill 失效问题）。 */
        async #rasterizeToPngDataUri(dataUri, maxSize = 32) {
            if (!dataUri || !/^data:image\/svg\+xml/i.test(dataUri)) {
                return dataUri;
            }
            if (typeof Image === "undefined" || typeof document.createElementNS !== "function") {
                return dataUri;
            }
            const srcToLoad = adaptSvgUriForImg(dataUri);
            return new Promise((resolve) => {
                const img = new Image();
                let done = false;
                const finish = (val) => {
                    if (done) {
                        return;
                    }
                    done = true;
                    clearTimeout(timer);
                    img.onload = img.onerror = null;
                    resolve(val);
                };
                const timer = setTimeout(() => finish(dataUri), 1200);
                img.onerror = () => finish(dataUri);
                img.onload = () => {
                    const w = img.naturalWidth || 16;
                    const h = img.naturalHeight || 16;
                    if (w > 4096 || h > 4096) {
                        return finish(dataUri);
                    }
                    try {
                        const canvas = document.createElementNS(
                            "http://www.w3.org/1999/xhtml",
                            "canvas"
                        );
                        const scale = Math.min(1, maxSize / Math.max(w, h));
                        canvas.width = Math.max(1, Math.round(w * scale));
                        canvas.height = Math.max(1, Math.round(h * scale));
                        const ctx = canvas.getContext("2d", { willReadFrequently: true });
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = "high";
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                        let visible = false;
                        for (let i = 3; i < pixels.length; i += 4) {
                            if (pixels[i] > 10) {
                                visible = true;
                                break;
                            }
                        }
                        if (!visible) {
                            return finish(dataUri);
                        }
                        const pngData = canvas.toDataURL("image/png");
                        finish(pngData?.startsWith("data:image/png") ? pngData : dataUri);
                    } catch (_) {
                        finish(dataUri);
                    }
                };
                img.src = srcToLoad;
            });
        }

        #getPlacesUtils() {
            if (this.#placesUtilsRef !== undefined) {
                return this.#placesUtilsRef;
            }
            if (typeof ChromeUtils === "undefined" || typeof ChromeUtils?.importESModule !== "function") {
                this.#placesUtilsRef = null;
                return null;
            }
            try {
                const { PlacesUtils } = ChromeUtils.importESModule(
                    "resource://gre/modules/PlacesUtils.sys.mjs"
                );
                this.#placesUtilsRef = PlacesUtils || null;
            } catch (_) {
                this.#placesUtilsRef = null;
            }
            return this.#placesUtilsRef;
        }

        #getCachedAdaptedSvgUri(uri, contextPaint = null, paintKey = "") {
            if (!uri || !/^data:image\/svg\+xml/i.test(uri)) {
                return uri || "";
            }
            const key = `${uri}\x00${paintKey}`;
            const hit = this.#adaptedSvgUriCache.get(key);
            if (hit !== undefined) {
                return hit;
            }
            const adapted = adaptSvgUriForImg(uri, contextPaint);
            if (this.#adaptedSvgUriCache.size >= 256) {
                const oldest = this.#adaptedSvgUriCache.keys().next().value;
                this.#adaptedSvgUriCache.delete(oldest);
            }
            this.#adaptedSvgUriCache.set(key, adapted);
            return adapted;
        }

        #getCachedTabFaviconSpec(tab) {
            if (!tab || typeof tab !== "object") {
                return resolveTabFaviconSpec(tab, window);
            }
            const original = tab.iconImage || tab.querySelector?.(".tab-icon-image") || null;
            let broken = false;
            try {
                broken = Boolean(original?.matches?.(":-moz-broken"));
            } catch (_) {}
            const rawBrowserIcon = tab.linkedBrowser?.mIconURL;
            const bIcon = typeof rawBrowserIcon === "string" ? rawBrowserIcon : rawBrowserIcon?.spec || "";
            const dark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "1" : "0";
            const sig =
                `${original?.getAttribute?.("src") || original?.src || ""}\x01` +
                `${tab.getAttribute?.("image") || ""}\x01` +
                `${tab.getAttribute?.("zen-static-icon") || ""}\x01` +
                `${bIcon}\x01` +
                `${tab.zenStaticIcon || ""}\x01` +
                `${tab.hasAttribute?.("pending") ? 1 : 0}${tab.hasAttribute?.("busy") ? 1 : 0}${tab.hasAttribute?.("zen-essential") ? 1 : 0}${broken ? 1 : 0}${dark}\x01` +
                `${tab.getAttribute?.("style") || ""}\x01` +
                `${original?.getAttribute?.("style") || ""}`;
            const cached = this.#tabFaviconSpecCache.get(tab);
            if (cached && cached.sig === sig) {
                return cached.spec;
            }
            const spec = resolveTabFaviconSpec(tab, window);
            this.#tabFaviconSpecCache.set(tab, { sig, spec });
            return spec;
        }

        #iconSigToken(iconUrl) {
            if (!iconUrl) return "0";
            let id = this.#virtualIconSigIds.get(iconUrl);
            if (id === undefined) {
                if (this.#virtualIconSigIds.size >= 512) {
                    this.#virtualIconSigIds.clear();
                    this.#nextVirtualIconSigId = 1;
                }
                id = this.#nextVirtualIconSigId++;
                this.#virtualIconSigIds.set(iconUrl, id);
            }
            return String(id);
        }

        #computeVirtualCardSignature(payload) {
            let out =
                `${payload.pageTitle || ""}\x1f` +
                `${payload.sourceTitle || ""}\x1f` +
                `${this.#iconSigToken(payload.iconUrl)}\x1f` +
                `${payload.sourceIconFilter || ""}\x1f` +
                `${payload.sourceIconRadius || ""}\x1f` +
                `${payload.notice || ""}\x1e`;
            const children = payload.children || [];
            for (let i = 0; i < children.length; i++) {
                const c = children[i];
                out +=
                    `${c.key}\x1d${c.depth}\x1d${(c.continues || []).map((v) => (v ? 1 : 0)).join("")}\x1d` +
                    `${c.stub ? 1 : 0}${c.selected ? 1 : 0}${c.sound ? 1 : 0}${c.collapsed ? 1 : 0}${c.pending ? 1 : 0}\x1d` +
                    `${c.foldCount || 0}\x1d${this.#iconSigToken(c.iconUrl)}\x1d` +
                    `${c.iconFilter || ""}\x1d${c.iconRadius || ""}\x1d${c.iconFit || ""}\x1d${c.iconRendering || ""}\x1d` +
                    `${c.title || ""}\x1d${c.url || ""}\x1e`;
            }
            return out;
        }

        /** 从 Firefox Places 本地历史图标库按完整 URL 或站点根域名查询 Favicon Data URI（带并发合并，不触发网络请求）。 */
        async #placesFaviconForUrl(url, contextPaint = null, paintKey = "") {
            if (!url || !/^https?:/i.test(url)) {
                return "";
            }
            const cacheKey = this.#makeIconCacheKey(`places:${url.split("#")[0]}`, paintKey);
            const cached = this.#iconDataUriCache.get(cacheKey);
            if (cached !== undefined) {
                return cached;
            }
            const inflight = this.#iconInflight.get(cacheKey);
            if (inflight) {
                return inflight;
            }
            const PlacesUtils = this.#getPlacesUtils();
            if (!PlacesUtils) {
                return "";
            }
            const task = (async () => {
                const candidates = [url.split("#")[0]];
                try {
                    const u = new URL(url);
                    if (u.origin) {
                        candidates.push(`${u.origin}/`);
                    }
                } catch (_) {}
                for (const candidateUrl of new Set(candidates)) {
                    try {
                        const favicon = await PlacesUtils.favicons.getFaviconForPage(
                            Services.io.newURI(candidateUrl)
                        );
                        const dataSpec = favicon?.dataURI?.spec || "";
                        if (dataSpec && /^data:image\//i.test(dataSpec) && !isDummyTabIcon(dataSpec)) {
                            const normalized = this.#getCachedAdaptedSvgUri(dataSpec, contextPaint, paintKey);
                            if (normalized) {
                                this.#storeIconCacheEntry(cacheKey, normalized);
                            }
                            return normalized;
                        }
                    } catch (_) {}
                }
                return "";
            })();
            this.#iconInflight.set(cacheKey, task);
            try {
                return await task;
            } finally {
                this.#iconInflight.delete(cacheKey);
            }
        }

        /** 同步阶段分别解析适合标签栏小图与页面跳转卡片使用的图标。 */
        #resolveSyncIcons(opener, tab = null, savedIcon = "") {
            const openerAlive = opener && !opener.closing ? opener : null;
            const openerSpec = openerAlive ? resolveTabFaviconSpec(openerAlive, window) : null;
            const openerRaw = openerAlive ? this.#extractSyncTabIcon(openerAlive) : "";
            const tabRaw = tab ? this.#extractSyncTabIcon(tab) : "";
            const savedSafe =
                savedIcon && isTabStripSafeIcon(savedIcon) && savedIcon !== VIRTUAL_GROUP_ICON
                    ? savedIcon
                    : "";
            const rawOpenerIcon = openerRaw || tabRaw || savedSafe;
            const tabSafeCandidate = [openerRaw, tabRaw, savedSafe].find(
                (icon) => isTabStripSafeIcon(icon) && icon !== VIRTUAL_GROUP_ICON
            );
            const tabIcon = tabSafeCandidate || VIRTUAL_GROUP_ICON;
            let pageIcon = "";
            if (openerSpec) {
                for (const src of openerSpec.sources) {
                    if (!src || src === VIRTUAL_GROUP_ICON) {
                        continue;
                    }
                    if (/^data:image\//i.test(src)) {
                        pageIcon = adaptSvgUriForImg(src, openerSpec.customPaint);
                        break;
                    }
                    const cached = this.#iconDataUriCache.get(
                        this.#makeIconCacheKey(src, openerSpec.customPaintKey)
                    );
                    if (cached) {
                        pageIcon = cached;
                        break;
                    }
                }
            }
            if (!pageIcon) {
                const pageDataCandidate = [openerRaw, tabRaw, savedSafe].find(
                    (icon) => icon && /^data:image\//i.test(icon)
                );
                pageIcon = pageDataCandidate
                    ? adaptSvgUriForImg(pageDataCandidate, openerSpec?.customPaint || null)
                    : VIRTUAL_PAGE_FALLBACK_ICON;
            }
            return {
                rawOpenerIcon,
                tabIcon,
                pageIcon,
                hasFallbackIcon: tabIcon === VIRTUAL_GROUP_ICON,
            };
        }

        /** 构建或还原虚拟分组父标签的标题、来源标题、来源 URL、openerId 与双端图标元数据。 */
        #buildVirtualMeta(tab, state = {}) {
            const rawLabel =
                state?.virtualTitle || tab.zenStaticLabel || tab.getAttribute("label") || "";
            const strippedSource = i18n.stripKnownPrefix(rawLabel);
            const sourceKey = state?.virtualSourceKey || tab.getAttribute(ATTR.virtualSourceKey) || "";
            const isAiGroup = sourceKey.startsWith("ai:");
            const isManualGroup = sourceKey.startsWith("manual:");
            const isTdGroup = sourceKey.startsWith("td:");
            const isNamedFolder = isAiGroup || isManualGroup || isTdGroup;
            const groupColor = resolveGroupColorHex(
                state?.virtualGroupColor || tab.getAttribute(ATTR.virtualGroupColor) || ""
            );
            const rawGroupName = state?.virtualGroupName || "";
            const inferredSourceTitle = state?.virtualSourceTitle || strippedSource;
            const openerId = state?.virtualOpener || tab.getAttribute(ATTR.virtualOpener) || "";
            let sourceUrl = state?.virtualUrl || "";
            let openerEl = null;
            if (openerId) {
                const candidate = document.getElementById(openerId);
                if (candidate && gBrowser.isTab(candidate) && !candidate.closing && candidate !== tab) {
                    openerEl = candidate;
                    if (!sourceUrl) {
                        sourceUrl = this.#extractOpenerUrl(openerEl);
                    }
                }
            }
            const groupName = isNamedFolder
                ? rawGroupName || strippedSource || rawLabel || inferredSourceTitle
                : sourceKey
                  ? rawGroupName || strippedSource || inferredSourceTitle
                  : "";
            const sourceTitle = isAiGroup
                ? state?.virtualSourceTitle || i18n.formatAiCardTitle(groupName)
                : isManualGroup
                  ? state?.virtualSourceTitle || i18n.formatManualCardTitle(groupName)
                  : (sourceKey ? state?.virtualSourceTitle || groupName : "") ||
                    inferredSourceTitle ||
                    prettySourceHost(sourceUrl) ||
                    i18n.strings.sourceTab;
            const autoTitle =
                isAiGroup || isTdGroup
                    ? groupName || i18n.strings.virtualGroup
                    : isManualGroup
                      ? groupName || i18n.strings.manualFolder?.defaultName || i18n.strings.virtualGroup
                      : i18n.formatVirtualTitle(sourceKey ? groupName : inferredSourceTitle);
            const customTitle = isManualGroup
                ? state?.virtualCustomTitle || tab.zenStaticLabel || groupName || autoTitle
                : isAiGroup || isTdGroup
                  ? state?.virtualCustomTitle ||
                    (tab.zenStaticLabel && tab.zenStaticLabel !== autoTitle ? tab.zenStaticLabel : "")
                  : state?.virtualCustomTitle ||
                    (tab.zenStaticLabel &&
                    tab.zenStaticLabel !== autoTitle &&
                    tab.zenStaticLabel !== rawLabel
                        ? tab.zenStaticLabel
                        : rawLabel && !strippedSource && !i18n.isDefaultGroupTitle(rawLabel)
                          ? rawLabel
                          : "");
            const groupTitle = customTitle || autoTitle;
            const rawCustomIcon =
                typeof state?.virtualCustomIcon === "string" ? state.virtualCustomIcon.trim() : "";
            const isAutoFolderCustom =
                rawCustomIcon === VIRTUAL_GROUP_ICON ||
                ((isAiGroup || isManualGroup || isTdGroup) &&
                    rawCustomIcon.startsWith("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAAS"));
            const customIcon = isAutoFolderCustom ? "" : rawCustomIcon;
            const icons = this.#resolveSyncIcons(openerEl, tab, state?.virtualIcon || "");
            if (customIcon) {
                icons.tabIcon = customIcon;
                icons.hasFallbackIcon = false;
                icons.pageIcon = /^data:image\//i.test(customIcon)
                    ? adaptSvgUriForImg(customIcon)
                    : icons.pageIcon || VIRTUAL_PAGE_FALLBACK_ICON;
            } else if (
                sourceKey &&
                groupColor &&
                (!icons.pageIcon || icons.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON)
            ) {
                const tintedSvg = makeTintedFolderDataUri(groupColor);
                if (tintedSvg) {
                    icons.pageIcon = adaptSvgUriForImg(tintedSvg);
                }
            }
            return {
                openerEl,
                meta: {
                    groupTitle,
                    autoTitle,
                    customTitle,
                    customIcon,
                    sourceTitle,
                    sourceUrl,
                    openerId,
                    sourceKey,
                    groupName,
                    groupColor,
                    ...icons,
                },
            };
        }

        #getVirtualMeta(tab, createIfMissing = true) {
            if (!tab || !tab.hasAttribute(ATTR.virtualGroup)) {
                return null;
            }
            let meta = this.#virtualMeta.get(tab);
            if (meta || !createIfMissing) {
                if (meta && !meta.sourceUrl) {
                    const opener = this.#resolveJumpTargetTab(tab, false);
                    const openerUrl = this.#extractOpenerUrl(opener);
                    if (openerUrl) {
                        meta.sourceUrl = openerUrl;
                    }
                }
                return meta ?? null;
            }
            let saved = {};
            try {
                const raw = this.store.sessionValueOf(tab);
                if (raw) {
                    saved = JSON.parse(raw);
                }
            } catch (_) {}
            meta = this.#buildVirtualMeta(tab, saved).meta;
            this.#virtualMeta.set(tab, meta);
            return meta;
        }

        #onVirtualRestore(tab, state) {
            if (!tab) {
                return;
            }
            this.#notifyIgnoreVirtualTab(tab);
            const { openerEl, meta } = this.#buildVirtualMeta(tab, state || {});
            this.#virtualMeta.set(tab, meta);
            this.#ensureVirtualTabForceLoaded(tab, { deferInsert: true });
            this.#applyVirtualGroupVisuals(tab, meta);
            if (
                Boolean(meta.customIcon && !/^data:image\//i.test(meta.customIcon)) ||
                meta.hasFallbackIcon ||
                needsAsyncIconResolution(meta.rawOpenerIcon) ||
                meta.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON
            ) {
                void this.#syncVirtualIconAsync(tab, meta, openerEl);
            }
        }

        #syncVirtualUserLabel(tab, changed) {
            if (Array.isArray(changed) && changed.length && !changed.includes("label")) {
                return;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return;
            }
            const staticLabel = (tab.zenStaticLabel || "").trim();
            if (staticLabel && staticLabel !== meta.groupTitle) {
                meta.customTitle = staticLabel;
                meta.groupTitle = staticLabel;
                if (meta.sourceKey?.startsWith("manual:")) {
                    meta.groupName = staticLabel;
                    meta.autoTitle = staticLabel;
                    meta.sourceTitle = i18n.formatManualCardTitle(staticLabel);
                } else if (meta.sourceKey?.startsWith("ai:")) {
                    meta.groupName = staticLabel;
                    meta.sourceTitle = i18n.formatAiCardTitle(staticLabel);
                }
                this.#pushVirtualCardUpdate(tab);
                this.#notifyAncestorVirtualCards(tab);
                this.store.persistAll();
                this.#parentNavigator?.refresh?.();
            } else if (!staticLabel && meta.customTitle) {
                if (meta.sourceKey?.startsWith("manual:")) {
                    const fallback =
                        meta.autoTitle || i18n.strings.manualFolder?.defaultName || i18n.strings.virtualGroup;
                    meta.customTitle = fallback;
                    meta.groupTitle = fallback;
                    meta.groupName = fallback;
                    meta.sourceTitle = i18n.formatManualCardTitle(fallback);
                } else {
                    meta.customTitle = "";
                    meta.groupTitle =
                        meta.autoTitle ||
                        (meta.sourceKey?.startsWith("td:")
                            ? meta.groupName || meta.sourceTitle || i18n.strings.virtualGroup
                            : i18n.formatVirtualTitle(meta.sourceTitle));
                    if (meta.sourceKey?.startsWith("ai:")) {
                        meta.sourceTitle = i18n.formatAiCardTitle(meta.groupTitle);
                    }
                }
                this.#applyVirtualGroupVisuals(tab, meta);
                this.#pushVirtualCardUpdate(tab);
                this.#notifyAncestorVirtualCards(tab);
                this.store.persistAll();
                this.#parentNavigator?.refresh?.();
            }
        }

        #setVirtualCustomIcon(tab, rawIcon) {
            const clean = typeof rawIcon === "string" ? rawIcon.trim() : "";
            if (!clean || !tab?.isConnected || tab.closing || !tab.hasAttribute?.(ATTR.virtualGroup)) {
                return false;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return false;
            }
            tab._ttIconEditPending = false;
            tab._ttAutoStaticIcon = "";
            meta.customIcon = clean;
            meta.tabIcon = clean;
            meta.hasFallbackIcon = false;
            if (/^data:image\//i.test(clean)) {
                meta.pageIcon = adaptSvgUriForImg(clean);
            }
            this.#applyVirtualGroupVisuals(tab, meta);
            this.#pushVirtualCardUpdate(tab, true);
            this.#notifyAncestorVirtualCards(tab);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            if (!/^data:image\//i.test(clean)) {
                void this.#syncVirtualIconAsync(tab, meta);
            }
            return true;
        }

        #clearVirtualCustomIcon(tab) {
            if (!tab?.isConnected || tab.closing || !tab.hasAttribute?.(ATTR.virtualGroup)) {
                return false;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return false;
            }
            tab._ttIconEditPending = false;
            meta.customIcon = "";
            meta.renderedFolderColor = "";
            try {
                delete tab.zenStaticIcon;
            } catch (_) {}
            tab.removeAttribute?.("zen-static-icon");
            const isColoredFolderSource = Boolean(
                meta.sourceKey?.startsWith("td:") ||
                    meta.sourceKey?.startsWith("ai:") ||
                    meta.sourceKey?.startsWith("manual:")
            );
            if (isColoredFolderSource) {
                meta.tabIcon = VIRTUAL_GROUP_ICON;
                meta.pageIcon = VIRTUAL_PAGE_FALLBACK_ICON;
                meta.hasFallbackIcon = true;
                this.#syncInheritedVirtualFolderColors();
                if (meta.hasFallbackIcon) {
                    this.#applyVirtualGroupVisuals(tab, meta);
                    void this.#syncVirtualIconAsync(tab, meta);
                }
            } else {
                const openerEl = this.#resolveJumpTargetTab(tab, false);
                const icons = this.#resolveSyncIcons(openerEl, null, "");
                meta.rawOpenerIcon = icons.rawOpenerIcon;
                meta.tabIcon = icons.tabIcon;
                meta.pageIcon = icons.pageIcon;
                meta.hasFallbackIcon = icons.hasFallbackIcon;
                this.#applyVirtualGroupVisuals(tab, meta);
                void this.#syncVirtualIconAsync(tab, meta, openerEl);
            }
            this.#pushVirtualCardUpdate(tab, true);
            this.#notifyAncestorVirtualCards(tab);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            return true;
        }

        #syncVirtualUserIcon(tab, changed, explicitIconArg = undefined) {
            if (
                Array.isArray(changed) &&
                changed.length &&
                !changed.some((a) => a === "image" || a === "zen-static-icon")
            ) {
                return;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return;
            }
            const staticProp = typeof tab.zenStaticIcon === "string" ? tab.zenStaticIcon.trim() : "";
            const staticAttr =
                typeof tab.getAttribute === "function"
                    ? (tab.getAttribute("zen-static-icon") || "").trim()
                    : "";
            const staticIcon = staticProp || staticAttr;
            const autoStatic = typeof tab._ttAutoStaticIcon === "string" ? tab._ttAutoStaticIcon : "";
            const pickerOpen = Boolean(
                tab._ttIconEditPending ||
                    tab.iconImage?.hasAttribute?.("zen-emoji-open") ||
                    tab.hasAttribute?.("zen-emoji-open")
            );
            if (explicitIconArg === null || explicitIconArg === "") {
                if (!staticIcon && meta.customIcon) {
                    this.#clearVirtualCustomIcon(tab);
                }
                return;
            }
            const explicitChosen =
                typeof explicitIconArg === "string" &&
                explicitIconArg.trim() !== "" &&
                explicitIconArg.trim() === staticIcon;
            const isColoredFolderSource = Boolean(
                meta.sourceKey?.startsWith("td:") ||
                    meta.sourceKey?.startsWith("ai:") ||
                    meta.sourceKey?.startsWith("manual:")
            );
            const isAutoFolderStatic =
                staticIcon === VIRTUAL_GROUP_ICON ||
                (isColoredFolderSource &&
                    staticIcon.startsWith("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAAS"));
            if (staticIcon) {
                if (isAutoFolderStatic && !(pickerOpen && explicitChosen)) {
                    if (meta.customIcon && meta.customIcon === staticIcon) {
                        this.#clearVirtualCustomIcon(tab);
                    }
                    return;
                }
                if (meta.customIcon) {
                    if (staticIcon !== meta.customIcon) {
                        this.#setVirtualCustomIcon(tab, staticIcon);
                    }
                } else if (staticIcon !== autoStatic || (pickerOpen && explicitChosen)) {
                    this.#setVirtualCustomIcon(tab, staticIcon);
                }
            } else if (meta.customIcon) {
                this.#clearVirtualCustomIcon(tab);
            }
        }

        /** 清理指定虚拟父标签挂起的延迟图标校准定时器。 */
        #clearVirtualRepairTimer(tab) {
            const repairTimer = this.#virtualRepairTimers.get(tab);
            if (repairTimer !== undefined) {
                clearTimeout(repairTimer);
                this.#virtualRepairTimers.delete(tab);
            }
        }

        /** 解除虚拟父标签在来源固定页分组表及扩展来源分组表中的占用记录（供关闭与取消虚拟化路径复用）。 */
        #detachPinnedGroupRef(tab) {
            const sourceKey = tab.getAttribute?.(ATTR.virtualSourceKey);
            if (sourceKey) {
                const bySec = this.#sourceGroups.get(sourceKey);
                if (bySec) {
                    for (const [secKey, rec] of [...bySec.entries()]) {
                        if (!rec) {
                            bySec.delete(secKey);
                            continue;
                        }
                        if (rec.groupTab === tab) {
                            rec.groupTab = null;
                        }
                        if (rec.standalone === tab) {
                            rec.standalone = null;
                        }
                        if (!rec.groupTab && (!rec.standalone || rec.standalone.closing || !rec.standalone.isConnected)) {
                            bySec.delete(secKey);
                        }
                    }
                    if (!bySec.size) {
                        this.#sourceGroups.delete(sourceKey);
                    }
                }
            }
            const openerId = tab.getAttribute?.(ATTR.virtualOpener);
            if (!openerId) {
                return;
            }
            const opener = document.getElementById(openerId);
            const bySection = opener ? this.#pinnedGroups.get(opener) : null;
            if (bySection) {
                for (const [secKey, rec] of [...bySection.entries()]) {
                    if (!rec) {
                        bySection.delete(secKey);
                        continue;
                    }
                    if (rec.groupTab === tab) {
                        rec.groupTab = null;
                    }
                    if (rec.standalone === tab) {
                        rec.standalone = null;
                    }
                    if (!rec.groupTab && (!rec.standalone || rec.standalone.closing || !rec.standalone.isConnected)) {
                        bySection.delete(secKey);
                    }
                }
            }
        }

        /** 当虚拟父标签被用户手动固定等操作退出虚拟分组形态时，清理关联元数据与属性。 */
        #cleanupVirtualTab(tab) {
            if (!tab) {
                return;
            }
            this.#detachPinnedGroupRef(tab);
            this.#populatedVirtualGroups.delete(tab);
            this.#virtualMeta.delete(tab);
            this.#virtualChildTargets.delete(tab);
            this.#virtualIconTokens.delete(tab);
            this.#clearVirtualRepairTimer(tab);
            try {
                delete tab._ttAutoStaticIcon;
                delete tab._ttIconEditPending;
            } catch (_) {}
            if (tab.hasAttribute?.("tt-undiscardable")) {
                tab.removeAttribute("tt-undiscardable");
                try {
                    tab.undiscardable = false;
                } catch (_) {}
                tab.removeAttribute?.("undiscardable");
            }
            tab.removeAttribute?.(ATTR.virtualGroup);
            tab.removeAttribute?.(ATTR.virtualOpener);
            tab.removeAttribute?.(ATTR.virtualSourceKey);
            tab.removeAttribute?.(ATTR.virtualGroupColor);
            tab.removeAttribute?.(ATTR.virtualFallbackIcon);
            tab.removeAttribute?.(ATTR.virtualFolderIcon);
            tab.style?.removeProperty?.("--tt-folder-color");
            tab.querySelector?.(".tt-folder-icon")?.remove?.();
        }

        #syncVirtualFolderIconOverlay(tab, { useAnimatedFolder = false, folderColor = "" } = {}) {
            if (!tab) {
                return;
            }
            if (!useAnimatedFolder) {
                tab.removeAttribute?.(ATTR.virtualFolderIcon);
                tab.style?.removeProperty?.("--tt-folder-color");
                tab.querySelector?.(".tt-folder-icon")?.remove?.();
                return;
            }
            const mode = folderColor ? "colored" : "mono";
            setAttr(tab, ATTR.virtualFolderIcon, mode);
            if (folderColor) {
                if (tab.style?.getPropertyValue?.("--tt-folder-color") !== folderColor) {
                    tab.style?.setProperty?.("--tt-folder-color", folderColor);
                }
            } else {
                tab.style?.removeProperty?.("--tt-folder-color");
            }
            const stack = tab.querySelector?.(".tab-icon-stack");
            if (!stack || stack.querySelector?.(".tt-folder-icon")) {
                return;
            }
            const SVG_NS = "http://www.w3.org/2000/svg";
            const wrap = document.createElement("span");
            wrap.className = "tt-folder-icon";
            wrap.setAttribute("aria-hidden", "true");
            const svg = document.createElementNS(SVG_NS, "svg");
            svg.setAttribute("width", "16");
            svg.setAttribute("height", "16");
            svg.setAttribute("viewBox", "0 0 18 18");
            const back = document.createElementNS(SVG_NS, "path");
            back.setAttribute("class", "tt-folder-back");
            back.setAttribute(
                "d",
                "M6.075 2a2.75 2.75 0 0 1 2.096.969L9.47 4.5h4.28a2.75 2.75 0 0 1 2.75 2.75v5.5a2.75 2.75 0 0 1-2.75 2.75h-9.5a2.75 2.75 0 0 1-2.75-2.75v-8A2.75 2.75 0 0 1 4.25 2z"
            );
            const front = document.createElementNS(SVG_NS, "rect");
            front.setAttribute("class", "tt-folder-front");
            front.setAttribute("x", "1.5");
            front.setAttribute("y", "5.75");
            front.setAttribute("width", "15");
            front.setAttribute("height", "9.75");
            front.setAttribute("rx", "2.75");
            svg.append(back, front);
            wrap.appendChild(svg);
            const twisty = stack.querySelector?.(".tt-twisty");
            if (twisty && twisty.parentNode === stack) {
                stack.insertBefore(wrap, twisty);
            } else {
                stack.appendChild(wrap);
            }
        }

        /** 将内存中的虚拟分组标题与图标同步写入 XUL 标签元素（title/image/mIconURL/.tab-icon-image）。 */
        #applyVirtualGroupVisuals(tab, titleOrMeta) {
            if (!tab) {
                return;
            }
            const meta =
                titleOrMeta && typeof titleOrMeta === "object"
                    ? titleOrMeta
                    : this.#getVirtualMeta(tab, true);
            const titleStr = typeof titleOrMeta === "string" ? titleOrMeta : meta?.groupTitle;
            const finalTitle =
                titleStr ||
                tab.zenStaticLabel ||
                tab.getAttribute("label") ||
                i18n.strings.virtualGroup;
            const hasCustomIcon = Boolean(meta?.customIcon);
            const candidateIcon = hasCustomIcon
                ? meta.customIcon
                : meta?.tabIcon &&
                    !isDummyTabIcon(meta.tabIcon) &&
                    (isTabStripSafeIcon(meta.tabIcon) || /^data:image\/svg\+xml/i.test(meta.tabIcon))
                  ? meta.tabIcon
                  : "";
            const isFallback = !hasCustomIcon && (!candidateIcon || candidateIcon === VIRTUAL_GROUP_ICON);
            const finalIcon = isFallback ? VIRTUAL_GROUP_ICON : candidateIcon;

            this.#applyingVirtualVisuals = true;
            try {
                tab.zenStaticLabel = finalTitle;
                tab._zenChangeLabelFlag = true;
                setAttr(tab, "label", finalTitle);
                try {
                    if ("label" in tab && tab.label !== finalTitle) {
                        tab.label = finalTitle;
                    }
                } catch (_) {}
                try {
                    gBrowser._setTabLabel?.(tab, finalTitle, {
                        isContentTitle: true,
                        _zenChangeLabelFlag: true,
                    });
                } catch (_) {}

                tab.toggleAttribute(ATTR.virtualFallbackIcon, isFallback);
                const isColoredFolderSource = Boolean(
                    meta?.sourceKey?.startsWith("td:") ||
                        meta?.sourceKey?.startsWith("ai:") ||
                        meta?.sourceKey?.startsWith("manual:")
                );
                const isAutoFolderCustom =
                    hasCustomIcon &&
                    (meta.customIcon === VIRTUAL_GROUP_ICON ||
                        (isColoredFolderSource &&
                            meta.customIcon.startsWith("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAAS")));
                const hasRealCustomIcon = hasCustomIcon && !isAutoFolderCustom;
                const folderColor = !hasRealCustomIcon
                    ? resolveGroupColorHex(
                          meta?.renderedFolderColor ||
                              (isColoredFolderSource
                                  ? meta?.groupColor || tab.getAttribute(ATTR.virtualGroupColor) || ""
                                  : "")
                      )
                    : "";
                this.#syncVirtualFolderIconOverlay(tab, {
                    useAnimatedFolder: !hasRealCustomIcon && (isFallback || isColoredFolderSource || Boolean(folderColor)),
                    folderColor,
                });
                tab._ttAutoStaticIcon = hasCustomIcon ? "" : finalIcon;
                tab.zenStaticIcon = finalIcon;
                try {
                    if (typeof gBrowser.setIcon === "function") {
                        gBrowser.setIcon(tab, finalIcon);
                    } else {
                        setAttr(tab, "image", finalIcon);
                    }
                } catch (_) {
                    setAttr(tab, "image", finalIcon);
                }

                let appliedImg = tab.getAttribute("image") || "";
                if (!appliedImg || (!hasCustomIcon && isDummyTabIcon(appliedImg))) {
                    setAttr(tab, "image", finalIcon);
                    appliedImg = finalIcon;
                }
                if (tab.linkedBrowser && tab.linkedBrowser.mIconURL !== finalIcon) {
                    tab.linkedBrowser.mIconURL = finalIcon;
                }
                const iconImg = tab.iconImage || tab.querySelector?.(".tab-icon-image");
                if (iconImg) {
                    const curSrc = iconImg.getAttribute("src") || "";
                    const isBroken =
                        typeof iconImg.matches === "function" && iconImg.matches(":-moz-broken");
                    if (curSrc !== appliedImg || isBroken) {
                        iconImg.removeAttribute("src");
                        iconImg.setAttribute("src", appliedImg);
                    }
                }
                try {
                    gBrowser._tabAttrModified?.(tab, ["image", "label"]);
                } catch (_) {}
            } finally {
                this.#applyingVirtualVisuals = false;
            }
        }

        #ensureVirtualTabVisuals(tab, withDelayedCheck = false) {
            if (!tab?.isConnected || tab.closing || this.#stopped || !tab.hasAttribute(ATTR.virtualGroup)) {
                return;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return;
            }
            const curImage = tab.getAttribute("image") || "";
            const iconImg = tab.iconImage || tab.querySelector?.(".tab-icon-image");
            const curSrc = iconImg?.getAttribute?.("src") || "";
            const isBroken = typeof iconImg?.matches === "function" && iconImg.matches(":-moz-broken");
            const hasCustomIcon = Boolean(meta.customIcon);
            const expectedTabIcon = (hasCustomIcon ? meta.customIcon : meta.tabIcon) || VIRTUAL_GROUP_ICON;
            const curBrowserIcon = tab.linkedBrowser?.mIconURL || "";
            const imageMatches =
                curImage === expectedTabIcon ||
                (expectedTabIcon.startsWith("data:image/svg+xml") &&
                    unwrapTabIcon(curImage) === expectedTabIcon);
            const browserMatches =
                !tab.linkedBrowser ||
                curBrowserIcon === expectedTabIcon ||
                (expectedTabIcon.startsWith("data:image/svg+xml") &&
                    unwrapTabIcon(curBrowserIcon) === expectedTabIcon);
            const needRepair =
                !imageMatches ||
                !browserMatches ||
                (!hasCustomIcon && isDummyTabIcon(curImage)) ||
                curSrc !== curImage ||
                !curSrc ||
                isBroken ||
                tab.zenStaticIcon !== expectedTabIcon ||
                tab.getAttribute("label") !== meta.groupTitle;
            if (needRepair) {
                this.#applyVirtualGroupVisuals(tab, meta);
            } else {
                const isFallbackIcon = !hasCustomIcon && expectedTabIcon === VIRTUAL_GROUP_ICON;
                const isColoredFolderSource = Boolean(
                    meta?.sourceKey?.startsWith("td:") ||
                        meta?.sourceKey?.startsWith("ai:") ||
                        meta?.sourceKey?.startsWith("manual:")
                );
                const isAutoFolderCustom =
                    hasCustomIcon &&
                    (meta.customIcon === VIRTUAL_GROUP_ICON ||
                        (isColoredFolderSource &&
                            meta.customIcon.startsWith("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAAS")));
                const hasRealCustomIcon = hasCustomIcon && !isAutoFolderCustom;
                const folderColor = !hasRealCustomIcon
                    ? resolveGroupColorHex(
                          meta?.renderedFolderColor ||
                              (isColoredFolderSource
                                  ? meta?.groupColor || tab.getAttribute(ATTR.virtualGroupColor) || ""
                                  : "")
                      )
                    : "";
                this.#syncVirtualFolderIconOverlay(tab, {
                    useAnimatedFolder: !hasRealCustomIcon && (isFallbackIcon || isColoredFolderSource || Boolean(folderColor)),
                    folderColor,
                });
            }
            if (withDelayedCheck) {
                const prevTimer = this.#virtualRepairTimers.get(tab);
                if (prevTimer !== undefined) {
                    clearTimeout(prevTimer);
                }
                const timer = setTimeout(() => {
                    this.#virtualRepairTimers.delete(tab);
                    if (!this.#stopped && tab.isConnected && !tab.closing && tab.hasAttribute(ATTR.virtualGroup)) {
                        this.#ensureVirtualTabVisuals(tab, false);
                    }
                }, 180);
                this.#virtualRepairTimers.set(tab, timer);
            }
        }

        /**
         * 异步补全虚拟父标签页图标：按标签独立递增代际令牌防止并发竞态覆写，
         * 并对矢量 SVG 进行安全光栅化以确保侧边栏 XUL image 稳定呈现。
         */
        async #syncVirtualIconAsync(groupTab, meta, openerHint = null) {
            if (!groupTab || !meta || this.#stopped) {
                return;
            }
            const token = (this.#virtualIconTokens.get(groupTab) ?? 0) + 1;
            this.#virtualIconTokens.set(groupTab, token);
            const isStale = () =>
                this.#stopped ||
                !groupTab.isConnected ||
                groupTab.closing ||
                this.#virtualIconTokens.get(groupTab) !== token ||
                this.#virtualMeta.get(groupTab) !== meta;

            if (meta.customIcon) {
                const customSrc = meta.customIcon;
                const customPageIcon = /^data:image\//i.test(customSrc)
                    ? adaptSvgUriForImg(customSrc)
                    : await this.#fetchAsDataUri(customSrc);
                if (isStale() || meta.customIcon !== customSrc) {
                    return;
                }
                let changed = false;
                if (meta.tabIcon !== customSrc || meta.hasFallbackIcon) {
                    meta.tabIcon = customSrc;
                    meta.hasFallbackIcon = false;
                    changed = true;
                }
                if (customPageIcon && meta.pageIcon !== customPageIcon) {
                    meta.pageIcon = customPageIcon;
                    changed = true;
                }
                if (changed) {
                    this.#applyVirtualGroupVisuals(groupTab, meta);
                    this.#pushVirtualCardUpdate(groupTab, true);
                    this.#notifyAncestorVirtualCards(groupTab);
                    this.store.persistAll();
                    this.#parentNavigator?.refresh?.();
                }
                return;
            }

            const isColoredFolderSource = Boolean(
                meta.sourceKey?.startsWith("td:") ||
                    meta.sourceKey?.startsWith("ai:") ||
                    meta.sourceKey?.startsWith("manual:")
            );
            const effectiveFolderColor = isColoredFolderSource
                ? this.#resolveEffectiveVirtualFolderColor(groupTab, meta)
                : "";
            if (isColoredFolderSource && effectiveFolderColor) {
                const tintedSvg = makeTintedFolderDataUri(effectiveFolderColor);
                if (tintedSvg) {
                    const pageSvg = adaptSvgUriForImg(tintedSvg);
                    const pngIcon = await this.#rasterizeToPngDataUri(tintedSvg);
                    if (isStale()) {
                        return;
                    }
                    meta.renderedFolderColor = effectiveFolderColor;
                    let changed = false;
                    if (pngIcon && (meta.tabIcon !== pngIcon || meta.hasFallbackIcon)) {
                        meta.tabIcon = pngIcon;
                        meta.hasFallbackIcon = false;
                        changed = true;
                    }
                    if (pageSvg && meta.pageIcon !== pageSvg) {
                        meta.pageIcon = pageSvg;
                        changed = true;
                    }
                    if (changed) {
                        this.#applyVirtualGroupVisuals(groupTab, meta);
                        this.#pushVirtualCardUpdate(groupTab);
                        this.store.persistAll();
                    }
                    return;
                }
            }

            const opener =
                openerHint && gBrowser.isTab(openerHint) && !openerHint.closing && openerHint.isConnected
                    ? openerHint
                    : this.#resolveJumpTargetTab(groupTab, false);
            const openerSpec = opener ? resolveTabFaviconSpec(opener, window) : null;
            const openerPaint = openerSpec?.customPaint || null;
            const openerPaintKey = openerSpec?.customPaintKey || "";
            const rawOpener = opener ? this.#extractSyncTabIcon(opener) : "";
            const extFallbackIcon =
                meta.sourceKey?.startsWith("td:")
                    ? getExtensionParent()?.GlobalManager?.getExtension?.(TAB_DEPOSIT_EXT_ID)?.iconURL || ""
                    : "";
            const initialRaw =
                rawOpener ||
                (meta.rawOpenerIcon && !isDummyTabIcon(meta.rawOpenerIcon) && meta.rawOpenerIcon !== VIRTUAL_GROUP_ICON
                    ? meta.rawOpenerIcon
                    : extFallbackIcon);

            let dataCandidate = "";
            if (initialRaw && /^data:image\//i.test(initialRaw)) {
                dataCandidate = adaptSvgUriForImg(initialRaw, openerPaint);
            } else if (
                initialRaw &&
                !isDummyTabIcon(initialRaw) &&
                initialRaw !== VIRTUAL_GROUP_ICON &&
                !/^https?:/i.test(initialRaw)
            ) {
                // 优先读取本地 chrome:/resource:/page-icon: 等已有图标资源，暂不触发远程 HTTP 请求
                dataCandidate = await this.#fetchAsDataUri(initialRaw, openerPaint, openerPaintKey);
            }
            if (isStale()) {
                return;
            }
            if (!dataCandidate && meta.sourceUrl) {
                // 优先查询 Zen / Firefox 本地 Places 缓存图标库，其次才回退请求远程 URL
                const placesIcon = await this.#placesFaviconForUrl(
                    meta.sourceUrl,
                    openerPaint,
                    openerPaintKey
                );
                if (placesIcon) {
                    dataCandidate = adaptSvgUriForImg(placesIcon, openerPaint);
                }
            }
            if (isStale()) {
                return;
            }
            if (
                !dataCandidate &&
                initialRaw &&
                /^https?:/i.test(initialRaw) &&
                !isDummyTabIcon(initialRaw)
            ) {
                dataCandidate = await this.#fetchAsDataUri(initialRaw, openerPaint, openerPaintKey);
            }
            if (!dataCandidate && openerSpec) {
                for (const fallbackSrc of openerSpec.sources) {
                    if (!fallbackSrc || fallbackSrc === VIRTUAL_GROUP_ICON || fallbackSrc === initialRaw) {
                        continue;
                    }
                    dataCandidate = await this.#fetchAsDataUri(
                        fallbackSrc,
                        openerPaint,
                        openerPaintKey
                    );
                    if (dataCandidate || isStale()) {
                        break;
                    }
                }
            }
            if (isStale()) {
                return;
            }

            const existingSafe =
                isTabStripSafeIcon(meta.tabIcon) && meta.tabIcon !== VIRTUAL_GROUP_ICON ? meta.tabIcon : "";
            const nextPageIcon =
                dataCandidate ||
                (meta.pageIcon && meta.pageIcon !== VIRTUAL_PAGE_FALLBACK_ICON ? meta.pageIcon : "");
            let nextTabIcon = dataCandidate || existingSafe;
            if (!nextTabIcon && initialRaw && isTabStripSafeIcon(initialRaw) && initialRaw !== VIRTUAL_GROUP_ICON) {
                nextTabIcon = initialRaw;
            }
            if (nextTabIcon && /^data:image\/svg\+xml/i.test(nextTabIcon)) {
                nextTabIcon = await this.#rasterizeToPngDataUri(nextTabIcon);
            }
            if (isStale()) {
                return;
            }

            let changed = false;
            if (initialRaw && meta.rawOpenerIcon !== initialRaw) {
                meta.rawOpenerIcon = initialRaw;
            }
            if (
                nextTabIcon &&
                nextTabIcon !== VIRTUAL_GROUP_ICON &&
                !isDummyTabIcon(nextTabIcon) &&
                (isTabStripSafeIcon(nextTabIcon) || /^data:image\/svg\+xml/i.test(nextTabIcon))
            ) {
                if (meta.tabIcon !== nextTabIcon || meta.hasFallbackIcon) {
                    meta.tabIcon = nextTabIcon;
                    meta.hasFallbackIcon = false;
                    changed = true;
                }
            }
            if (nextPageIcon && nextPageIcon !== meta.pageIcon) {
                meta.pageIcon = nextPageIcon;
                changed = true;
            }
            if (changed) {
                this.#applyVirtualGroupVisuals(groupTab, meta);
                this.#pushVirtualCardUpdate(groupTab);
                this.store.persistAll();
            }
        }

        /** 当来源固定/Essentials 标签页的标题或图标更新时，增量联动刷新其派生的虚拟分组父标签。 */
        #onOpenerAttrModified(opener, changed) {
            if (!opener?.id) {
                return;
            }
            const freshIcon = this.#extractSyncTabIcon(opener);
            const freshTitle = this.#extractDisplayLabel(opener);
            const freshUrl = this.#extractOpenerUrl(opener);
            const iconChanged =
                !Array.isArray(changed) ||
                changed.includes("image") ||
                changed.includes("zen-static-icon") ||
                changed.includes("style");
            for (const tab of gBrowser.tabs) {
                if (
                    tab.closing ||
                    !tab.hasAttribute(ATTR.virtualGroup) ||
                    tab.hasAttribute(ATTR.virtualSourceKey) ||
                    tab.getAttribute(ATTR.virtualOpener) !== opener.id
                ) {
                    continue;
                }
                const meta = this.#getVirtualMeta(tab, true);
                if (!meta) {
                    continue;
                }
                const sameOriginOrFallback = (() => {
                    if (meta.hasFallbackIcon || !meta.sourceUrl || !freshUrl) {
                        return true;
                    }
                    try {
                        return new URL(meta.sourceUrl).origin === new URL(freshUrl).origin;
                    } catch (_) {
                        return meta.sourceUrl === freshUrl;
                    }
                })();
                if (!sameOriginOrFallback) {
                    continue;
                }
                let updated = false;
                if (
                    (!Array.isArray(changed) || changed.includes("label")) &&
                    freshTitle &&
                    freshTitle !== meta.sourceTitle &&
                    (!meta.sourceUrl || freshUrl === meta.sourceUrl)
                ) {
                    meta.sourceTitle = freshTitle;
                    if (!meta.groupName) {
                        meta.autoTitle = i18n.formatVirtualTitle(freshTitle);
                        if (!meta.customTitle) {
                            meta.groupTitle = meta.autoTitle;
                        }
                    }
                    updated = true;
                }
                if (iconChanged && freshIcon && meta.customIcon) {
                    meta.rawOpenerIcon = freshIcon;
                } else if (
                    iconChanged &&
                    freshIcon &&
                    (freshIcon !== meta.rawOpenerIcon ||
                        meta.hasFallbackIcon ||
                        needsAsyncIconResolution(meta.tabIcon))
                ) {
                    meta.rawOpenerIcon = freshIcon;
                    if (isTabStripSafeIcon(freshIcon) && freshIcon !== VIRTUAL_GROUP_ICON) {
                        meta.tabIcon = freshIcon;
                        meta.hasFallbackIcon = false;
                        meta.pageIcon = adaptSvgUriForImg(freshIcon);
                        updated = true;
                    } else {
                        void this.#syncVirtualIconAsync(tab, meta, opener);
                    }
                }
                if (updated) {
                    this.#applyVirtualGroupVisuals(tab, meta);
                    this.#pushVirtualCardUpdate(tab);
                    this.store.persistAll();
                }
            }
        }

        #resolveJumpTargetTab(virtualTab, allowAnyTab = true) {
            if (!virtualTab) {
                return null;
            }
            const openerId = virtualTab.getAttribute(ATTR.virtualOpener);
            if (openerId) {
                const direct = document.getElementById(openerId);
                if (
                    direct &&
                    gBrowser.isTab(direct) &&
                    direct.isConnected &&
                    !direct.closing &&
                    direct !== virtualTab
                ) {
                    return direct;
                }
            }
            const meta = this.#virtualMeta.get(virtualTab);
            let sourceUrl = meta?.sourceUrl || "";
            if (!sourceUrl) {
                try {
                    const raw = this.store.sessionValueOf(virtualTab);
                    if (raw) {
                        sourceUrl = JSON.parse(raw).virtualUrl || "";
                    }
                } catch (_) {}
            }
            if (!sourceUrl) {
                return null;
            }
            const sourceBase = sourceUrl.startsWith("moz-extension://") ? sourceUrl.split("#")[0] : "";
            let fallback = null;
            for (const t of gBrowser.tabs) {
                if (t.closing || t === virtualTab || t.hasAttribute(ATTR.virtualGroup)) {
                    continue;
                }
                const tabUrl = this.#extractOpenerUrl(t);
                const matches =
                    tabUrl === sourceUrl ||
                    (sourceBase && tabUrl && tabUrl.split("#")[0] === sourceBase);
                if (!matches) {
                    continue;
                }
                if (t.pinned || t.hasAttribute("zen-essential")) {
                    return t;
                }
                if (allowAnyTab && !fallback) {
                    fallback = t;
                }
            }
            return fallback;
        }

        #nextFrameOrTimeout(callback, fallbackMs = 24) {
            let fired = false;
            let rafId = 0;
            let timerId = 0;
            const run = () => {
                if (fired) {
                    return;
                }
                fired = true;
                if (rafId) {
                    window.cancelAnimationFrame?.(rafId);
                }
                if (timerId) {
                    clearTimeout(timerId);
                }
                if (!this.#stopped && !window.closed) {
                    callback();
                }
            };
            rafId = window.requestAnimationFrame?.(run) || 0;
            timerId = setTimeout(run, fallbackMs);
        }

        /**
         * 将目标标签页滚动至垂直标签栏可视区域内（兼容 .workspace-arrowscrollbox::part(scrollbox) 与 #zen-tabs-wrapper 双层容器）。
         */
        #scrollTabIntoStripView(target, behavior = "auto") {
            if (
                this.#stopped ||
                !target?.isConnected ||
                target.closing ||
                gBrowser.selectedTab !== target ||
                target.hasAttribute("zen-essential")
            ) {
                return;
            }
            const ownerTab =
                window.gZenGlanceManager?.getTabOrGlanceParent?.(target) || target;
            if (!ownerTab?.isConnected || ownerTab.closing) {
                return;
            }
            const node = this.nodeOf(ownerTab);
            const tabRectProbe = ownerTab.getBoundingClientRect();
            const el = tabRectProbe.height > 0 ? ownerTab : node;
            if (!el?.isConnected) {
                return;
            }

            const scrollers = [];
            const seen = new Set();
            const addScroller = (sc) => {
                if (sc && sc.isConnected && !seen.has(sc)) {
                    seen.add(sc);
                    scrollers.push(sc);
                }
            };
            let arrow = el.closest?.("arrowscrollbox");
            while (arrow) {
                addScroller(arrow.scrollbox);
                arrow = arrow.parentElement?.closest?.("arrowscrollbox") || null;
            }
            const toolbox = document.getElementById("navigator-toolbox");
            for (let anc = el.parentElement; anc && anc !== toolbox && anc !== document.documentElement; anc = anc.parentElement) {
                addScroller(anc);
            }
            addScroller(document.getElementById("zen-tabs-wrapper") || window.gZenUIManager?.tabsWrapper);

            let scrolledAny = false;
            let absorbedDelta = 0;
            for (const sc of scrollers) {
                const maxScrollTop = sc.scrollHeight - sc.clientHeight;
                if (!(maxScrollTop > 1)) {
                    continue;
                }
                const portRect = sc.getBoundingClientRect();
                const rawItemRect = el.getBoundingClientRect();
                if (!(portRect.height > 0 && rawItemRect.height > 0)) {
                    continue;
                }
                const effTop = rawItemRect.top - absorbedDelta;
                const effBottom = rawItemRect.bottom - absorbedDelta;
                const pad = Math.min(8, Math.max(0, (portRect.height - rawItemRect.height) / 4));
                let delta = 0;
                if (effTop < portRect.top + pad) {
                    delta = effTop - (portRect.top + pad);
                } else if (effBottom > portRect.bottom - pad) {
                    delta = effBottom - (portRect.bottom - pad);
                }
                if (Math.abs(delta) <= 0.5) {
                    continue;
                }
                const clamped =
                    delta > 0
                        ? Math.min(delta, Math.max(0, maxScrollTop - sc.scrollTop))
                        : Math.max(delta, -Math.max(0, sc.scrollTop));
                if (Math.abs(clamped) > 0.5) {
                    const prevTop = sc.scrollTop;
                    sc.scrollBy({ top: clamped, behavior });
                    const immediateMoved = sc.scrollTop - prevTop;
                    absorbedDelta += clamped - immediateMoved;
                    scrolledAny = true;
                }
            }

            if (!scrolledAny) {
                const refBox =
                    (window.gZenWorkspaces?.activeScrollbox?.scrollbox ??
                        window.gZenWorkspaces?.activeScrollbox ??
                        document.getElementById("zen-tabs-wrapper"))?.getBoundingClientRect?.() || null;
                const itemRect = el.getBoundingClientRect();
                if (
                    refBox &&
                    refBox.height > 0 &&
                    itemRect.height > 0 &&
                    (itemRect.top < refBox.top || itemRect.bottom > refBox.bottom)
                ) {
                    el.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior });
                }
            }
        }

        /**
         * 切换标签页后调度视口可见性对齐：
         * - 先在下一帧刷新布局后执行首轮定位（解决刚移除 [tt-hidden] 或关闭导航面板时未 flush 布局导致原生跳过滚动）；
         * - 若涉及折叠祖先展开动画，待展开动画全部结算（子行撑开到真实高度）后再补齐最终滚动偏移。
         */
        #scheduleEnsureTabVisible(target, { waitExpand = false } = {}) {
            if (!target?.isConnected || target.closing || this.#restoringStartupScroll) {
                return;
            }
            const token = ++this.#scrollRevealToken;
            const hasAnim = waitExpand || Boolean(this.renderer?.hasActiveAnimations?.());
            const reduced = Boolean(
                window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
            );
            const finalBehavior = reduced ? "instant" : "auto";

            this.#nextFrameOrTimeout(() => {
                if (this.#stopped || token !== this.#scrollRevealToken) {
                    return;
                }
                this.#scrollTabIntoStripView(target, hasAnim ? "instant" : finalBehavior);
                if (!hasAnim) {
                    return;
                }
                const settledPromise = Promise.race([
                    Promise.resolve(this.renderer?.whenAnimationsSettled?.()),
                    new Promise((resolve) => setTimeout(resolve, 320)),
                ]);
                settledPromise.then(() => {
                    if (this.#stopped || token !== this.#scrollRevealToken) {
                        return;
                    }
                    this.#nextFrameOrTimeout(() => {
                        if (this.#stopped || token !== this.#scrollRevealToken) {
                            return;
                        }
                        this.#scrollTabIntoStripView(target, finalBehavior);
                    }, 20);
                });
            }, 24);
        }

        async focusTab(target) {
            if (!target?.isConnected || target.closing) {
                return;
            }
            const node = this.nodeOf(target);
            const wasHidden = Boolean(node?.hasAttribute(ATTR.hidden));
            if (wasHidden) {
                this.#expandAncestors(node);
            }
            if (typeof window.gZenWorkspaces?.switchTabIfNeeded === "function") {
                try {
                    await window.gZenWorkspaces.switchTabIfNeeded(target);
                } catch (_) {
                    if (target.isConnected && !target.closing) {
                        gBrowser.selectedTab = target;
                    }
                }
            } else {
                gBrowser.selectedTab = target;
            }
            this.#scheduleEnsureTabVisible(target, { waitExpand: wasHidden });
        }

        openTreeContextMenu(tab, screenX, screenY, options) {
            if (!this.#stopped) this.#treeMenu?.open(tab, screenX, screenY, options);
        }

        getHoveredNavigatorTarget() {
            if (this.#stopped) return null;
            return this.#parentNavigator?.getHoveredTarget?.() || null;
        }

        getHoveredVirtualCardTarget() {
            if (this.#stopped) return null;
            const info = this.#hoveredVirtualCardItem;
            if (!info?.virtualTab?.isConnected || info.virtualTab.closing) return null;
            if (gBrowser.selectedTab !== info.virtualTab) return null;
            const linkedBrowser = info.virtualTab.linkedBrowser;
            if (linkedBrowser && typeof linkedBrowser.matches === "function" && !linkedBrowser.matches(":hover")) {
                return null;
            }
            if (info.childKey) {
                const childTab = this.#virtualChildTargets.get(info.virtualTab)?.get(info.childKey);
                if (childTab?.isConnected && !childTab.closing) {
                    return {
                        tab: childTab,
                        virtualTab: info.virtualTab,
                        isOpener: false,
                    };
                }
                return null;
            }
            if (info.isOpener) {
                const openerTab = this.#resolveJumpTargetTab(info.virtualTab, false);
                const meta = this.#getVirtualMeta(info.virtualTab, true);
                if (openerTab?.isConnected && !openerTab.closing) {
                    return {
                        tab: openerTab,
                        virtualTab: info.virtualTab,
                        isOpener: true,
                    };
                }
                if (meta?.sourceUrl) {
                    return {
                        tab: null,
                        virtualTab: info.virtualTab,
                        isOpener: true,
                        sourceUrl: meta.sourceUrl,
                        sourceTitle: meta.sourceTitle || meta.groupTitle || "",
                    };
                }
            }
            return null;
        }

        #jumpToVirtualOpener(virtualTab) {
            if (!virtualTab || virtualTab.closing || this.#stopped) {
                return;
            }
            const meta = this.#getVirtualMeta(virtualTab, true);
            if (meta?.sourceKey?.startsWith("ai:") || meta?.sourceKey?.startsWith("manual:")) {
                const vNode = this.tree.nodeOf(virtualTab);
                const descNodes = vNode ? this.tree.descendantsOf(vNode) : [];
                const firstChild =
                    descNodes.find((d) => !d.hasAttribute?.(ATTR.virtualGroup)) || descNodes[0] || null;
                const childLead = firstChild ? this.tree.leadOf(firstChild) : null;
                if (childLead && !childLead.closing) {
                    this.focusTab(childLead);
                }
                return;
            }
            const target = this.#resolveJumpTargetTab(virtualTab, true);
            if (target) {
                this.focusTab(target);
                return;
            }
            const sourceUrl = meta?.sourceUrl;
            if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
                if (typeof gBrowser.addWebTab === "function") {
                    gBrowser.selectedTab = gBrowser.addWebTab(sourceUrl, { inBackground: false });
                } else if (typeof gBrowser.addTrustedTab === "function") {
                    gBrowser.selectedTab = gBrowser.addTrustedTab(sourceUrl, { inBackground: false });
                }
            } else if (sourceUrl && /^moz-extension:\/\//i.test(sourceUrl)) {
                if (typeof gBrowser.addTrustedTab === "function") {
                    gBrowser.selectedTab = gBrowser.addTrustedTab(sourceUrl, { inBackground: false });
                }
            }
        }

        /** 按树顺序汇总虚拟父标签页下的所有子孙节点与引导线几何信息，供内容页展示与点击切换。 */
        #collectVirtualChildren(virtualTab) {
            const tree = this.tree;
            const virtualNode = tree.nodeOf(virtualTab);
            if (!tree.isNode(virtualNode)) {
                this.#virtualChildTargets.delete(virtualTab);
                return [];
            }
            const virtualDepth = tree.depthOf(virtualNode);
            const rawDescendants = tree.descendantsOf(virtualNode);
            const entries = [];
            for (let i = 0; i < rawDescendants.length; i++) {
                const node = rawDescendants[i];
                if (node.closing || !tree.isNode(node)) {
                    continue;
                }
                entries.push({
                    node,
                    depth: Math.max(1, tree.depthOf(node) - virtualDepth),
                });
            }
            return this.#buildVirtualChildItemsFromEntries(entries, virtualTab).children;
        }

        #buildVirtualChildItemsFromEntries(entries, virtualTab = null) {
            const tree = this.tree;
            const items = [];
            for (let i = 0; i < entries.length; i++) {
                const { node, depth } = entries[i];
                if (!node || node.closing || !tree.isNode(node)) {
                    continue;
                }
                const lead = tree.leadOf(node);
                if (!lead || lead.closing) {
                    continue;
                }
                items.push({
                    node,
                    depth: Math.max(1, Number(depth) || 1),
                    lead,
                    members: tree.membersOf(node),
                });
            }
            if (!items.length) {
                if (virtualTab) {
                    this.#virtualChildTargets.delete(virtualTab);
                }
                return { children: [], targetMap: new Map(), pendingTasks: [] };
            }

            const n = items.length;
            const depths = new Array(n);
            for (let i = 0; i < n; i++) {
                depths[i] = items[i].depth;
            }

            // O(N·D) 单趟逆向扫描计算每一列引导线是否向下延续，以及各节点非虚拟子树跨度用于折叠计数
            const continuesList = new Array(n);
            const subtreeEndIdx = new Array(n);
            const nonVirtualPrefix = new Array(n + 1);
            nonVirtualPrefix[0] = 0;
            for (let i = 0; i < n; i++) {
                const isVirt = items[i].node.hasAttribute?.(ATTR.virtualGroup) || items[i].lead.hasAttribute?.(ATTR.virtualGroup);
                nonVirtualPrefix[i + 1] = nonVirtualPrefix[i] + (isVirt ? 0 : 1);
            }
            const nextSameBeforeLess = [];
            const depthStack = [];
            for (let i = n - 1; i >= 0; i--) {
                const d = depths[i];
                while (depthStack.length && depths[depthStack[depthStack.length - 1]] > d) {
                    depthStack.pop();
                }
                subtreeEndIdx[i] = depthStack.length ? depthStack[depthStack.length - 1] : n;
                depthStack.push(i);

                const cont = new Array(d);
                for (let col = 0; col < d; col++) {
                    cont[col] = Boolean(nextSameBeforeLess[col + 1]);
                }
                continuesList[i] = cont;
                nextSameBeforeLess.length = d + 1;
                nextSameBeforeLess[d] = true;
            }

            const targetMap = new Map();
            const pendingTasks = [];
            const children = new Array(n);
            const selectedTab = gBrowser.selectedTab;
            const includeParent = isOptEnabled(INCLUDE_PARENT_IN_COUNT, true);

            for (let i = 0; i < n; i++) {
                const { node, depth, lead, members } = items[i];
                const continues = continuesList[i];
                const stub = i + 1 < n && depths[i + 1] > depth;
                const collapsed = tree.isCollapsed(node);
                const isVirtualItem = Boolean(node.hasAttribute?.(ATTR.virtualGroup) || lead.hasAttribute?.(ATTR.virtualGroup));
                const realSubDescCount = Math.max(0, nonVirtualPrefix[subtreeEndIdx[i]] - nonVirtualPrefix[i + 1]);
                const foldCount = collapsed
                    ? (includeParent && !isVirtualItem ? 1 : 0) + realSubDescCount
                    : 0;
                const key = String(i);
                targetMap.set(key, lead);

                let spec = null;
                for (let mIdx = 0; mIdx < members.length; mIdx++) {
                    const candidateSpec = this.#getCachedTabFaviconSpec(members[mIdx]);
                    if (!spec) {
                        spec = candidateSpec;
                    }
                    if (
                        candidateSpec.primarySource &&
                        candidateSpec.primarySource !== DEFAULT_TAB_FAVICON
                    ) {
                        spec = candidateSpec;
                        break;
                    }
                }
                if (!spec) {
                    spec = this.#getCachedTabFaviconSpec(lead);
                }
                const url = this.#extractOpenerUrl(lead);
                const paint = spec.customPaint || null;
                const paintKey = spec.customPaintKey || "";
                let iconUrl = "";
                let unresolvedSources = [];
                for (let sIdx = 0; sIdx < spec.sources.length; sIdx++) {
                    const candidateUrl = spec.sources[sIdx];
                    if (!candidateUrl) {
                        continue;
                    }
                    if (/^data:image\//i.test(candidateUrl)) {
                        iconUrl = this.#getCachedAdaptedSvgUri(candidateUrl, paint, paintKey);
                        break;
                    }
                    const cached = this.#iconDataUriCache.get(
                        this.#makeIconCacheKey(candidateUrl, paintKey)
                    );
                    if (cached) {
                        iconUrl = cached;
                        break;
                    }
                    if (
                        candidateUrl === DEFAULT_TAB_FAVICON &&
                        url &&
                        /^https?:/i.test(url)
                    ) {
                        const placesCached = this.#iconDataUriCache.get(
                            this.#makeIconCacheKey(`places:${url.split("#")[0]}`, paintKey)
                        );
                        if (placesCached) {
                            iconUrl = placesCached;
                            break;
                        }
                    }
                    unresolvedSources = spec.sources.slice(sIdx);
                    break;
                }
                if (unresolvedSources.length) {
                    const defaultCached = this.#iconDataUriCache.get(
                        this.#makeIconCacheKey(DEFAULT_TAB_FAVICON, paintKey)
                    );
                    if (!iconUrl && defaultCached) {
                        iconUrl = defaultCached;
                    }
                    pendingTasks.push({
                        sources: unresolvedSources,
                        paint,
                        paintKey,
                        url,
                    });
                }

                const title =
                    members.length > 1
                        ? members
                              .map((m) => this.#extractDisplayLabel(m) || prettySourceHost(this.#extractOpenerUrl(m)))
                              .filter(Boolean)
                              .join(" | ")
                        : this.#extractDisplayLabel(lead) || prettySourceHost(url) || url || i18n.strings.sourceTab;

                const childItem = {
                    key,
                    depth,
                    continues,
                    stub,
                    title,
                    url: prettySourceHost(url) || url,
                    iconUrl: iconUrl || CHILD_PAGE_FALLBACK_ICON,
                    iconAlreadyAdapted: true,
                    selected: members.some((m) => m === selectedTab || m.selected),
                    sound: members.some((m) => m.hasAttribute("soundplaying") && !m.hasAttribute("muted")),
                    collapsed,
                    foldCount,
                    pending: members.every((m) => m.hasAttribute("pending")),
                };
                if (spec.filter) {
                    childItem.iconFilter = spec.filter;
                }
                if (spec.borderRadius && spec.borderRadius !== "4px") {
                    childItem.iconRadius = spec.borderRadius;
                }
                if (spec.objectFit && spec.objectFit !== "contain" && spec.objectFit !== "fill") {
                    childItem.iconFit = spec.objectFit;
                }
                if (spec.imageRendering && spec.imageRendering !== "auto") {
                    childItem.iconRendering = spec.imageRendering;
                }
                children[i] = childItem;
            }
            if (virtualTab) {
                this.#virtualChildTargets.set(virtualTab, targetMap);
                if (
                    pendingTasks.length &&
                    virtualTab.isConnected &&
                    !virtualTab.closing &&
                    !virtualTab.hasAttribute("pending")
                ) {
                    void this.#resolveChildIconsAsync(virtualTab, pendingTasks);
                }
            }
            return { children, targetMap, pendingTasks };
        }

        /** 并发按候选顺序将虚拟父标签页下未内联的子标签图标转为 Data URI（本地快速源优先立刷，不阻塞在慢速远程请求后）。 */
        async #resolveChildIconsAsync(virtualTab, tasks) {
            if (
                !tasks?.length ||
                this.#stopped ||
                !virtualTab?.isConnected ||
                virtualTab.closing
            ) {
                return;
            }
            const uniqueTasks = [];
            const seen = new Set();
            for (let i = 0; i < tasks.length; i++) {
                const t = tasks[i];
                if (!Array.isArray(t?.sources) || !t.sources.length) {
                    continue;
                }
                const dedupKey = `${t.sources.join("\x1f")}||${t.paintKey || ""}||${t.url || ""}`;
                if (seen.has(dedupKey)) {
                    continue;
                }
                seen.add(dedupKey);
                uniqueTasks.push(t);
            }
            if (!uniqueTasks.length) {
                return;
            }

            const flushIfAlive = () => {
                if (this.#stopped || !virtualTab.isConnected || virtualTab.closing) {
                    return;
                }
                if (virtualTab === gBrowser.selectedTab) {
                    this.#scheduleActiveVirtualSync();
                } else {
                    this.#pushVirtualCardUpdate(virtualTab);
                }
            };

            const resolveOneTask = async ({ sources, paint = null, paintKey = "", url = "" }) => {
                for (let sIdx = 0; sIdx < sources.length; sIdx++) {
                    const srcUrl = sources[sIdx];
                    if (!srcUrl) {
                        continue;
                    }
                    if (/^data:image\//i.test(srcUrl)) {
                        return true;
                    }
                    const cacheKey = this.#makeIconCacheKey(srcUrl, paintKey);
                    if (this.#iconDataUriCache.has(cacheKey)) {
                        return true;
                    }
                    if (srcUrl === DEFAULT_TAB_FAVICON && url && /^https?:/i.test(url)) {
                        const fromPlaces = await this.#placesFaviconForUrl(url, paint, paintKey);
                        if (fromPlaces) {
                            return true;
                        }
                    }
                    let data = "";
                    if (/^https?:/i.test(srcUrl) && url && /^https?:/i.test(url)) {
                        data =
                            (await this.#placesFaviconForUrl(url, paint, paintKey)) ||
                            (await this.#fetchAsDataUri(srcUrl, paint, paintKey));
                    } else {
                        data = await this.#fetchAsDataUri(srcUrl, paint, paintKey);
                    }
                    if (data) {
                        this.#storeIconCacheEntry(cacheKey, data);
                        return true;
                    }
                }
                return false;
            };

            const runPool = async (poolTasks, concurrency = 8) => {
                if (!poolTasks.length) return false;
                let resolvedAny = false;
                let cursor = 0;
                const workerCount = Math.min(concurrency, poolTasks.length);
                const workers = new Array(workerCount);
                for (let w = 0; w < workerCount; w++) {
                    workers[w] = (async () => {
                        while (cursor < poolTasks.length) {
                            if (this.#stopped || !virtualTab.isConnected || virtualTab.closing) {
                                return;
                            }
                            const item = poolTasks[cursor++];
                            if (await resolveOneTask(item)) {
                                resolvedAny = true;
                            }
                        }
                    })();
                }
                await Promise.all(workers);
                return resolvedAny;
            };

            const fastLocalTasks = [];
            const remoteCapableTasks = [];
            for (let i = 0; i < uniqueTasks.length; i++) {
                const t = uniqueTasks[i];
                const primary = t.sources[0] || "";
                if (/^https?:/i.test(primary)) {
                    remoteCapableTasks.push(t);
                } else {
                    fastLocalTasks.push(t);
                }
            }

            if (fastLocalTasks.length && remoteCapableTasks.length) {
                const remotePromise = runPool(remoteCapableTasks, 6);
                const fastResolved = await runPool(fastLocalTasks, 8);
                if (fastResolved) {
                    flushIfAlive();
                }
                const remoteResolved = await remotePromise;
                if (remoteResolved) {
                    flushIfAlive();
                }
            } else {
                const anyResolved = await runPool(uniqueTasks, 8);
                if (anyResolved) {
                    flushIfAlive();
                }
            }
        }

        /** 合并同步当前激活虚拟父标签页的子标签树内容到内容页 DOM。 */
        #scheduleActiveVirtualSync() {
            if (this.#activeVirtualSyncQueued || this.#stopped) {
                return;
            }
            this.#activeVirtualSyncQueued = true;
            queueMicrotask(() => {
                this.#activeVirtualSyncQueued = false;
                if (this.#stopped) {
                    return;
                }
                const active = gBrowser.selectedTab;
                if (active?.isConnected && !active.closing && active.hasAttribute(ATTR.virtualGroup)) {
                    this.#pushVirtualCardUpdate(active);
                }
            });
        }

        /** 从虚拟父标签页面中点击某个子标签项时，切换到对应真实子标签页（自动展开折叠祖先与跨工作区）。 */
        #switchToVirtualChild(virtualTab, childKey) {
            if (!virtualTab || virtualTab.closing || this.#stopped || !childKey) {
                return;
            }
            const target = this.#virtualChildTargets.get(virtualTab)?.get(childKey);
            if (target?.isConnected && !target.closing) {
                this.focusTab(target);
            }
        }

        #pushVirtualCardUpdate(virtualTab, force = false) {
            if (
                !this.#virtualFrameBridge ||
                !virtualTab?.isConnected ||
                virtualTab.closing ||
                !virtualTab.linkedPanel ||
                virtualTab.hasAttribute("pending")
            ) {
                return;
            }
            const meta = this.#getVirtualMeta(virtualTab, true);
            if (!meta) {
                return;
            }
            const children = this.#collectVirtualChildren(virtualTab);
            const isAi = meta.sourceKey?.startsWith("ai:");
            const isManual = meta.sourceKey?.startsWith("manual:");
            const openerForStyle =
                !meta.sourceKey && meta.openerId ? this.#resolveJumpTargetTab(virtualTab, false) : null;
            const sourceSpec = openerForStyle ? this.#getCachedTabFaviconSpec(openerForStyle) : null;
            const payload = {
                pageTitle: meta.groupTitle,
                sourceTitle: meta.sourceTitle,
                iconUrl: meta.pageIcon || VIRTUAL_PAGE_FALLBACK_ICON,
                sourceIconFilter: sourceSpec?.filter || "",
                sourceIconRadius:
                    sourceSpec?.borderRadius && sourceSpec.borderRadius !== "4px"
                        ? sourceSpec.borderRadius
                        : "",
                notice: formatNoticeTooltip(
                    isAi
                        ? i18n.strings.ai?.notice || i18n.strings.virtualNotice
                        : isManual
                          ? i18n.strings.manualFolder?.notice || i18n.strings.virtualNotice
                          : i18n.strings.virtualNotice
                ),
                children,
            };
            const signature = this.#computeVirtualCardSignature(payload);
            if (!force && this.#lastCardPayloads.get(virtualTab) === signature) {
                return;
            }
            this.#lastCardPayloads.set(virtualTab, signature);
            try {
                virtualTab.linkedBrowser?.messageManager?.sendAsyncMessage?.(
                    this.#virtualFrameBridge.channel,
                    {
                        token: this.#virtualFrameBridge.token,
                        action: "updateCard",
                        ...payload,
                    }
                );
            } catch (_) {}
        }

        #attachPreviewHook() {
            const self = this;
            const handles = [];
            const patchedPanels = new WeakSet();
            const tc = gBrowser.tabContainer;
            const patchTabPanel = (panelSet) => {
                const tabPanel = panelSet?.tabPanel;
                if (!tabPanel || typeof tabPanel.activate !== "function" || patchedPanels.has(tabPanel)) {
                    return;
                }
                patchedPanels.add(tabPanel);
                handles.push(
                    patchMethod(tabPanel, "activate", (orig) => function (tab) {
                        self.#previewTab = tab || null;
                        if (self.#shouldSuppressNativeTabPreview(tab)) {
                            try {
                                panelSet.deactivate?.(null, { force: true });
                            } catch (_) {}
                            return;
                        }
                        return orig.call(this, tab);
                    })
                );
            };
            if (tc?.previewPanel) {
                patchTabPanel(tc.previewPanel);
            }
            if (typeof tc?.ensureTabPreviewPanelLoaded === "function") {
                handles.push(
                    patchMethod(tc, "ensureTabPreviewPanelLoaded", (orig) => function () {
                        const res = orig.apply(this, arguments);
                        patchTabPanel(this.previewPanel);
                        return res;
                    })
                );
            }
            const onHoverStart = (event) => {
                if (self.#stopped) {
                    return;
                }
                const tab = event.target?.closest?.(".tabbrowser-tab") ?? event.target;
                if (gBrowser.isTab(tab)) {
                    self.#previewTab = tab;
                    if (self.#shouldSuppressNativeTabPreview(tab)) {
                        try {
                            tc?.previewPanel?.deactivate?.(null, { force: true });
                        } catch (_) {}
                    }
                }
            };
            const onPreviewUpdated = (event) => {
                if (self.#stopped) {
                    return;
                }
                const panel = event.target;
                if (!panel || (panel.id && panel.id !== "tab-preview-panel")) {
                    return;
                }
                const tab = self.#previewTab;
                if (!tab?.isConnected || tab.closing || !tab.hasAttribute(ATTR.virtualGroup)) {
                    return;
                }
                const uriEl = panel.querySelector?.(".tab-preview-uri");
                if (!uriEl) {
                    return;
                }
                const meta = self.#getVirtualMeta(tab, true);
                const sourceUrl = meta?.sourceUrl || "";
                if (!sourceUrl) {
                    return;
                }
                const tabPanel = gBrowser.tabContainer?.previewPanel?.tabPanel;
                let displayUri = "";
                try {
                    displayUri = tabPanel?.getPrettyURI?.(sourceUrl) || "";
                } catch (_) {}
                if (!displayUri) {
                    displayUri = prettySourceHost(sourceUrl);
                }
                if (displayUri) {
                    uriEl.textContent = displayUri;
                }
            };
            tc?.addEventListener?.("TabHoverStart", onHoverStart, true);
            window.addEventListener("TabPreviewUpdated", onPreviewUpdated, true);
            return () => {
                tc?.removeEventListener?.("TabHoverStart", onHoverStart, true);
                window.removeEventListener("TabPreviewUpdated", onPreviewUpdated, true);
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
                this.#previewTab = null;
            };
        }

        /** 通过全局 frame script 双向通道在子进程内容页与主浏览器父标签间同步卡片点击跳转与实时更新。 */
        #attachVirtualFrameBridge() {
            const manager = window.messageManager;
            if (!manager || typeof manager.loadFrameScript !== "function") {
                return () => {};
            }
            const channel = `Sine:${SCRIPT_NAME}:VirtualTab`;
            let token = "";
            try {
                token = Services.uuid?.generateUUID?.().toString?.() || "";
            } catch (_) {}
            if (!token) {
                token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            }
            const frameFn = function (ch, tok) {
                let hoveredKey = "";
                const isVirtualCardDoc = (doc) => {
                    if (!doc?.documentElement?.hasAttribute?.("data-tt-virtual-group")) {
                        return false;
                    }
                    const uri = doc?.documentURI ?? doc?.URL ?? content?.location?.href;
                    return typeof uri !== "string" || !uri || uri.startsWith("data:text/html");
                };
                const updateHover = (nextChildKey, nextOpener) => {
                    const sig = nextChildKey ? `c:${nextChildKey}` : nextOpener ? "o:1" : "";
                    if (sig === hoveredKey) return;
                    hoveredKey = sig;
                    sendAsyncMessage(ch, {
                        token: tok,
                        action: "hoverItem",
                        childKey: nextChildKey || "",
                        isOpener: Boolean(nextOpener),
                    });
                };
                const onReady = (event) => {
                    const doc = event.target;
                    if (isVirtualCardDoc(doc)) {
                        sendAsyncMessage(ch, { token: tok, action: "cardReady" });
                    }
                };
                const onPointerOver = (event) => {
                    const doc = event.target?.ownerDocument ?? content?.document;
                    if (!isVirtualCardDoc(doc)) {
                        return;
                    }
                    const childBtn = event.target?.closest?.("[data-tt-switch-child]");
                    if (childBtn) {
                        updateHover(childBtn.getAttribute("data-tt-switch-child") || "", false);
                        return;
                    }
                    const openerBtn = event.target?.closest?.("[data-tt-jump-opener]");
                    if (openerBtn) {
                        updateHover("", true);
                        return;
                    }
                    updateHover("", false);
                };
                const onPointerLeave = () => {
                    if (hoveredKey) {
                        updateHover("", false);
                    }
                };
                const onContextMenu = (event) => {
                    if (!event.isTrusted) {
                        return;
                    }
                    const doc = event.target?.ownerDocument ?? content?.document;
                    if (!isVirtualCardDoc(doc)) {
                        return;
                    }
                    const childBtn = event.target?.closest?.("[data-tt-switch-child]");
                    if (childBtn) {
                        event.preventDefault();
                        event.stopPropagation();
                        sendAsyncMessage(ch, {
                            token: tok,
                            action: "contextMenuChild",
                            childKey: childBtn.getAttribute("data-tt-switch-child") || "",
                            screenX: event.screenX,
                            screenY: event.screenY,
                        });
                    }
                };
                const onClick = (event) => {
                    if (!event.isTrusted || event.button !== 0) {
                        return;
                    }
                    const doc = event.target?.ownerDocument ?? content?.document;
                    if (!isVirtualCardDoc(doc)) {
                        return;
                    }
                    const childBtn = event.target?.closest?.("[data-tt-switch-child]");
                    if (childBtn) {
                        event.preventDefault();
                        event.stopPropagation();
                        sendAsyncMessage(ch, {
                            token: tok,
                            action: "switchChild",
                            childKey: childBtn.getAttribute("data-tt-switch-child") || "",
                        });
                        return;
                    }
                    const btn = event.target?.closest?.("[data-tt-jump-opener]");
                    if (!btn) {
                        return;
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    sendAsyncMessage(ch, { token: tok, action: "jumpOpener" });
                };
                const getRefs = (doc) => {
                    let refs = doc._ttRefs;
                    if (refs && refs.list?.isConnected) {
                        return refs;
                    }
                    const section = doc.querySelector("[data-tt-children-section]");
                    refs = {
                        section,
                        list: section?.querySelector(".tree-list") || null,
                        sourceImg: doc.querySelector(".source-favicon"),
                        sourceTitle: doc.querySelector(".source-title"),
                        infoTip: doc.querySelector(".info-tooltip"),
                        infoBtn: doc.querySelector(".info-btn"),
                    };
                    doc._ttRefs = refs;
                    return refs;
                };
                const colX = (col) => (col === 0 ? 19 : col * 28 + 17);
                const syncGuides = (doc, guides, item, depth) => {
                    const cont = Array.isArray(item.continues) ? item.continues : [];
                    const gSig = `${depth}|${cont.map((v) => (v ? 1 : 0)).join("")}|${item.selected ? 1 : 0}|${item.stub ? 1 : 0}`;
                    if (guides._ttGuideSig === gSig) {
                        return;
                    }
                    guides._ttGuideSig = gSig;
                    const expectedWidth = `${depth * 28 + 4}px`;
                    if (guides.style.width !== expectedWidth) {
                        guides.style.width = expectedWidth;
                    }
                    const spans = [];
                    const pushLine = (cls, x) => {
                        const line = doc.createElement("span");
                        line.className = cls;
                        line.style.insetInlineStart = `${x}px`;
                        spans.push(line);
                    };
                    for (let col = 0; col < depth - 1; col++) {
                        if (cont[col]) {
                            pushLine("tl-full", colX(col));
                        }
                    }
                    const ownX = colX(depth - 1);
                    if (cont[depth - 1]) {
                        pushLine("tl-full", ownX);
                    }
                    if (!cont[depth - 1] || item.selected) {
                        pushLine(depth >= 2 ? "tl-elbow tl-elbow-deep" : "tl-elbow", ownX);
                    }
                    if (item.stub) {
                        pushLine("tl-stub", colX(depth));
                    }
                    guides.replaceChildren(...spans);
                };
                const syncRow = (doc, row, item) => {
                    const depth = Math.max(1, Number(item.depth) || 1);
                    const cont = Array.isArray(item.continues) ? item.continues : [];
                    const rSig =
                        `${item.key}|${depth}|${cont.map((v) => (v ? 1 : 0)).join("")}|` +
                        `${item.stub ? 1 : 0}${item.selected ? 1 : 0}${item.pending ? 1 : 0}${item.sound ? 1 : 0}${item.collapsed ? 1 : 0}|` +
                        `${item.foldCount || 0}|${item.iconUrl || ""}|${item.iconFilter || ""}|${item.iconRadius || ""}|${item.iconFit || ""}|${item.iconRendering || ""}|` +
                        `${item.title || ""}|${item.url || ""}`;
                    if (row._ttRowSig === rSig) {
                        return;
                    }
                    row._ttRowSig = rSig;

                    let guides = row._ttGuides || row.children?.[0] || row.querySelector?.(".tree-guides");
                    let btn = row._ttBtn || row.children?.[1] || row.querySelector?.(".tree-item");
                    if (!guides || !btn) {
                        guides = doc.createElement("div");
                        guides.className = "tree-guides";
                        btn = doc.createElement("button");
                        btn.type = "button";
                        btn.className = "tree-item";
                        const img = doc.createElement("img");
                        img.className = "item-favicon";
                        img.decoding = "async";
                        img.setAttribute("alt", "");
                        const titleEl = doc.createElement("span");
                        titleEl.className = "item-title";
                        btn.appendChild(img);
                        btn.appendChild(titleEl);
                        row.replaceChildren(guides, btn);
                        row._ttImg = img;
                        row._ttTitle = titleEl;
                    }
                    row._ttGuides = guides;
                    row._ttBtn = btn;

                    syncGuides(doc, guides, item, depth);

                    const keyStr = String(item.key ?? "");
                    if (btn.getAttribute("data-tt-switch-child") !== keyStr) {
                        btn.setAttribute("data-tt-switch-child", keyStr);
                    }
                    const tip = item.url ? `${item.title || ""}\n${item.url}` : (item.title || "");
                    if (btn.getAttribute("title") !== tip) {
                        btn.setAttribute("title", tip);
                    }
                    if (item.selected) {
                        if (!btn.hasAttribute("data-active")) btn.setAttribute("data-active", "");
                    } else if (btn.hasAttribute("data-active")) {
                        btn.removeAttribute("data-active");
                    }
                    if (item.pending) {
                        if (!btn.hasAttribute("data-pending")) btn.setAttribute("data-pending", "");
                    } else if (btn.hasAttribute("data-pending")) {
                        btn.removeAttribute("data-pending");
                    }

                    const img = row._ttImg || (row._ttImg = btn.querySelector(".item-favicon"));
                    if (img) {
                        if (item.iconUrl && img.getAttribute("src") !== item.iconUrl) {
                            img.setAttribute("src", item.iconUrl);
                        }
                        if (item.iconFilter === "invert(1)") {
                            if (!img.hasAttribute("data-mono-invert")) img.setAttribute("data-mono-invert", "");
                            if (img.style.filter) img.style.filter = "";
                        } else {
                            if (img.hasAttribute("data-mono-invert")) img.removeAttribute("data-mono-invert");
                            const nextFilter =
                                item.iconFilter && item.iconFilter !== "none" ? String(item.iconFilter) : "";
                            if ((img.style.filter || "") !== nextFilter) img.style.filter = nextFilter;
                        }
                        const nextRadius =
                            item.iconRadius && item.iconRadius !== "4px" ? String(item.iconRadius) : "";
                        if ((img.style.borderRadius || "") !== nextRadius) img.style.borderRadius = nextRadius;
                        const nextFit =
                            item.iconFit && item.iconFit !== "contain" && item.iconFit !== "fill"
                                ? String(item.iconFit)
                                : "";
                        if ((img.style.objectFit || "") !== nextFit) img.style.objectFit = nextFit;
                        const nextRender =
                            item.iconRendering && item.iconRendering !== "auto"
                                ? String(item.iconRendering)
                                : "";
                        if ((img.style.imageRendering || "") !== nextRender) img.style.imageRendering = nextRender;
                    }

                    const titleEl = row._ttTitle || (row._ttTitle = btn.querySelector(".item-title"));
                    const nextTitle = item.title || "";
                    if (titleEl && titleEl.textContent !== nextTitle) {
                        titleEl.textContent = nextTitle;
                    }

                    let soundDot = row._ttSound !== undefined ? row._ttSound : (row._ttSound = btn.querySelector(".item-sound"));
                    if (item.sound) {
                        if (!soundDot) {
                            soundDot = doc.createElement("span");
                            soundDot.className = "item-sound";
                            soundDot.setAttribute("aria-hidden", "true");
                            const foldRef = row._ttFold !== undefined ? row._ttFold : btn.querySelector(".item-fold");
                            if (foldRef && foldRef.parentNode === btn) {
                                btn.insertBefore(soundDot, foldRef);
                            } else {
                                btn.appendChild(soundDot);
                            }
                            row._ttSound = soundDot;
                        }
                    } else if (soundDot) {
                        soundDot.remove();
                        row._ttSound = null;
                    }

                    let foldBadge = row._ttFold !== undefined ? row._ttFold : (row._ttFold = btn.querySelector(".item-fold"));
                    if (item.collapsed) {
                        const foldCount = Number(item.foldCount) || 0;
                        const foldText = foldCount > 99 ? "99+" : foldCount > 0 ? String(foldCount) : "•••";
                        if (!foldBadge) {
                            foldBadge = doc.createElement("span");
                            foldBadge.className = "item-fold";
                            foldBadge.setAttribute("aria-hidden", "true");
                            foldBadge.textContent = foldText;
                            btn.appendChild(foldBadge);
                            row._ttFold = foldBadge;
                        } else if (foldBadge.textContent !== foldText) {
                            foldBadge.textContent = foldText;
                        }
                    } else if (foldBadge) {
                        foldBadge.remove();
                        row._ttFold = null;
                    }
                };
                const renderChildren = (doc, children) => {
                    const { section, list } = getRefs(doc);
                    if (!section || !list) {
                        return;
                    }
                    const items = Array.isArray(children) ? children : [];
                    section.hidden = items.length === 0;
                    if (!items.length) {
                        if (list.children?.length || list.firstChild) {
                            list.replaceChildren();
                        }
                        return;
                    }
                    const existingCount = list.children ? list.children.length : 0;
                    const sharedCount = Math.min(existingCount, items.length);
                    for (let i = 0; i < sharedCount; i++) {
                        syncRow(doc, list.children[i], items[i]);
                    }
                    if (items.length > existingCount) {
                        const frag = typeof doc.createDocumentFragment === "function" ? doc.createDocumentFragment() : null;
                        const newRows = [];
                        for (let i = existingCount; i < items.length; i++) {
                            const row = doc.createElement("div");
                            row.className = "tree-row";
                            syncRow(doc, row, items[i]);
                            if (frag) {
                                frag.appendChild(row);
                            } else {
                                newRows.push(row);
                            }
                        }
                        if (frag) {
                            list.appendChild(frag);
                        } else {
                            for (const r of newRows) list.appendChild(r);
                        }
                    } else if (existingCount > items.length) {
                        for (let i = existingCount - 1; i >= items.length; i--) {
                            list.children[i]?.remove?.();
                        }
                    }
                };
                const onMsg = ({ data }) => {
                    if (!data || data.token !== tok) {
                        return;
                    }
                    if (data.action === "stop") {
                        removeEventListener("DOMContentLoaded", onReady, true);
                        removeEventListener("click", onClick, true);
                        removeEventListener("mouseover", onPointerOver, true);
                        removeEventListener("pagehide", onPointerLeave, true);
                        removeEventListener("contextmenu", onContextMenu, true);
                        removeMessageListener(ch, onMsg);
                        return;
                    }
                    if (data.action === "updateCard") {
                        const doc = content?.document;
                        if (!isVirtualCardDoc(doc)) {
                            return;
                        }
                        if (typeof data.pageTitle === "string" && data.pageTitle && doc.title !== data.pageTitle) {
                            doc.title = data.pageTitle;
                        }
                        const refs = getRefs(doc);
                        const img = refs.sourceImg;
                        if (img) {
                            if (data.iconUrl && img.getAttribute("src") !== data.iconUrl) {
                                img.setAttribute("src", data.iconUrl);
                            }
                            if (data.sourceIconFilter === "invert(1)") {
                                if (!img.hasAttribute("data-mono-invert")) img.setAttribute("data-mono-invert", "");
                                if (img.style.filter) img.style.filter = "";
                            } else {
                                if (img.hasAttribute("data-mono-invert")) img.removeAttribute("data-mono-invert");
                                const nextFilter =
                                    data.sourceIconFilter && data.sourceIconFilter !== "none"
                                        ? String(data.sourceIconFilter)
                                        : "";
                                if ((img.style.filter || "") !== nextFilter) img.style.filter = nextFilter;
                            }
                            const nextRadius =
                                data.sourceIconRadius && data.sourceIconRadius !== "4px"
                                    ? String(data.sourceIconRadius)
                                    : "";
                            if ((img.style.borderRadius || "") !== nextRadius) img.style.borderRadius = nextRadius;
                        }
                        const titleEl = refs.sourceTitle;
                        if (titleEl && typeof data.sourceTitle === "string" && data.sourceTitle && titleEl.textContent !== data.sourceTitle) {
                            titleEl.textContent = data.sourceTitle;
                        }
                        if (typeof data.notice === "string" && data.notice) {
                            const tipEl = refs.infoTip;
                            if (tipEl && tipEl.textContent !== data.notice) {
                                tipEl.textContent = data.notice;
                            }
                            const infoBtn = refs.infoBtn;
                            if (infoBtn && infoBtn.getAttribute("aria-label") !== data.notice) {
                                infoBtn.setAttribute("aria-label", data.notice);
                            }
                        }
                        if (Array.isArray(data.children)) {
                            renderChildren(doc, data.children);
                        }
                    }
                };
                addEventListener("DOMContentLoaded", onReady, true);
                addEventListener("click", onClick, true);
                addEventListener("mouseover", onPointerOver, true);
                addEventListener("pagehide", onPointerLeave, true);
                addEventListener("contextmenu", onContextMenu, true);
                addMessageListener(ch, onMsg);
            };
            const script =
                "data:application/javascript," +
                encodeURIComponent(`(${frameFn})(${JSON.stringify(channel)}, ${JSON.stringify(token)});`);
            const onMessage = ({ target, data }) => {
                if (this.#stopped || !data || data.token !== token) {
                    return;
                }
                const tab = gBrowser.getTabForBrowser?.(target);
                if (
                    !tab ||
                    tab.closing ||
                    !tab.hasAttribute(ATTR.virtualGroup) ||
                    !isVirtualGroupUrl(target?.currentURI?.spec || "")
                ) {
                    return;
                }
                if (data.action === "jumpOpener") {
                    this.#jumpToVirtualOpener(tab);
                } else if (data.action === "switchChild") {
                    this.#switchToVirtualChild(tab, data.childKey);
                } else if (data.action === "hoverItem") {
                    if (data.childKey || data.isOpener) {
                        this.#hoveredVirtualCardItem = {
                            virtualTab: tab,
                            childKey: String(data.childKey || ""),
                            isOpener: Boolean(data.isOpener),
                        };
                    } else if (this.#hoveredVirtualCardItem?.virtualTab === tab) {
                        this.#hoveredVirtualCardItem = null;
                    }
                } else if (data.action === "contextMenuChild") {
                    const childTab = this.#virtualChildTargets.get(tab)?.get(String(data.childKey || ""));
                    if (childTab?.isConnected && !childTab.closing) {
                        const childNode = this.tree.nodeOf(childTab);
                        const useBranch = Boolean(
                            childNode &&
                                this.tree.isCollapsed(childNode) &&
                                this.tree.hasChildren(childNode)
                        );
                        this.openTreeContextMenu(
                            childTab,
                            Number(data.screenX) || 0,
                            Number(data.screenY) || 0,
                            { branch: useBranch }
                        );
                    }
                } else if (data.action === "cardReady") {
                    this.#ensureVirtualTabVisuals(tab, true);
                    this.#pushVirtualCardUpdate(tab, true);
                    const meta = this.#getVirtualMeta(tab, false);
                    if (
                        meta &&
                        (meta.hasFallbackIcon ||
                            needsAsyncIconResolution(meta.rawOpenerIcon || meta.tabIcon))
                    ) {
                        void this.#syncVirtualIconAsync(tab, meta);
                    }
                }
            };
            this.#virtualFrameBridge = { channel, token };
            try {
                manager.addMessageListener(channel, onMessage);
                manager.loadFrameScript(script, true);
            } catch (err) {
                console.error(`[Sine:${SCRIPT_NAME}] 注册虚拟分组页通信脚本失败:`, err);
            }
            return () => {
                this.#virtualFrameBridge = null;
                try {
                    manager.removeMessageListener(channel, onMessage);
                    manager.removeDelayedFrameScript?.(script);
                    manager.broadcastAsyncMessage?.(channel, { token, action: "stop" });
                } catch (_) {}
            };
        }

        /**
         * 通知「延迟切换到新标签页 (delayed-switch-tab@example.com)」扩展静默忽略虚拟父标签页：
         * 虚拟父标签虽然以非休眠激活态创建以便立即可见，但其自身只是层级组织载体，不得进入扩展的创建链或自动切换目标。
         */
        #notifyIgnoreVirtualTab(tabOrTabs) {
            this.#delayedSwitchBridge?.notify?.(tabOrTabs);
        }

        #attachDelayedSwitchBridge() {
            const TARGET_EXT_ID = "delayed-switch-tab@example.com";
            if (typeof ChromeUtils === "undefined" || typeof ChromeUtils?.importESModule !== "function") {
                return () => {};
            }
            let ExtensionParent;
            let BroadcastConduit;
            try {
                ({ ExtensionParent } = ChromeUtils.importESModule(
                    "resource://gre/modules/ExtensionParent.sys.mjs"
                ));
                ({ BroadcastConduit } = ChromeUtils.importESModule(
                    "resource://gre/modules/ConduitsParent.sys.mjs"
                ));
            } catch (_) {
                return () => {};
            }
            const apiManager = ExtensionParent?.apiManager;
            const GlobalManager = ExtensionParent?.GlobalManager;
            if (!apiManager || !GlobalManager || typeof BroadcastConduit !== "function") {
                return () => {};
            }

            let conduit;
            try {
                const conduitId =
                    `${SCRIPT_NAME}:DelayedSwitch:${window.windowGlobalChild?.innerWindowId ?? Date.now()}`;
                conduit = new BroadcastConduit({}, { id: conduitId, cast: ["RuntimeMessage"] });
            } catch (_) {
                return () => {};
            }

            let extension = null;
            let stopped = false;

            const resolveTabId = (tab) => {
                if (!tab?.isConnected || tab.closing) {
                    return -1;
                }
                try {
                    const id = apiManager.global?.tabTracker?.getId?.(tab);
                    return Number.isInteger(id) && id >= 0 ? id : -1;
                } catch (_) {
                    return -1;
                }
            };

            const resolveWindowId = () => {
                try {
                    const id = apiManager.global?.windowTracker?.getId?.(window);
                    return Number.isInteger(id) && id >= 0 ? id : null;
                } catch (_) {
                    return null;
                }
            };

            const sendIgnorePayload = async (tabs) => {
                if (stopped || this.#stopped || !extension) {
                    return;
                }
                const list = (Array.isArray(tabs) ? tabs : [tabs]).filter(
                    (t) => t?.isConnected && !t.closing
                );
                if (!list.length) {
                    return;
                }
                const tabIds = [];
                for (const t of list) {
                    const id = resolveTabId(t);
                    if (id >= 0) {
                        tabIds.push(id);
                    }
                }
                if (!tabIds.length) {
                    return;
                }
                const ext = extension;
                if (ext.backgroundState !== "running") {
                    try {
                        await ext.wakeupBackground?.();
                    } catch (_) {
                        return;
                    }
                }
                if (
                    stopped ||
                    this.#stopped ||
                    extension !== ext ||
                    ext.backgroundState !== "running"
                ) {
                    return;
                }
                const innerWindowId =
                    ext.backgroundContext?.browsingContext?.currentWindowContext?.innerWindowId;
                if (!innerWindowId) {
                    return;
                }
                const payload = {
                    type: "ignoreTabs",
                    tabIds,
                    windowId: resolveWindowId(),
                };
                const holder =
                    typeof StructuredCloneHolder === "function"
                        ? new StructuredCloneHolder(SCRIPT_NAME, null, payload)
                        : payload;
                try {
                    conduit.castRuntimeMessage("frame", {
                        query: true,
                        extensionId: TARGET_EXT_ID,
                        innerWindowId,
                        holder,
                        sender: { id: TARGET_EXT_ID, frameId: 0 },
                    });
                } catch (_) {}
            };

            const syncAllVirtualTabs = () => {
                const virtualTabs = [];
                for (const tab of gBrowser.tabs || []) {
                    if (!tab.closing && tab.hasAttribute?.(ATTR.virtualGroup)) {
                        virtualTabs.push(tab);
                    }
                }
                if (virtualTabs.length) {
                    void sendIgnorePayload(virtualTabs);
                }
            };

            const detachExtension = () => {
                try {
                    extension?.off?.("background-script-started", syncAllVirtualTabs);
                } catch (_) {}
                extension = null;
            };

            const onExtensionReady = (_event, addon) => {
                if (addon?.id !== TARGET_EXT_ID || extension === addon) {
                    return;
                }
                detachExtension();
                extension = addon;
                try {
                    addon.on?.("background-script-started", syncAllVirtualTabs);
                } catch (_) {}
                syncAllVirtualTabs();
            };

            const onExtensionShutdown = (_event, addon) => {
                if (addon === extension) {
                    detachExtension();
                }
            };

            this.#delayedSwitchBridge = {
                notify: (tabOrTabs) => {
                    if (!stopped) {
                        void sendIgnorePayload(tabOrTabs);
                    }
                },
                syncAll: syncAllVirtualTabs,
            };

            try {
                apiManager.on?.("ready", onExtensionReady);
                apiManager.on?.("shutdown", onExtensionShutdown);
                const currentExt = GlobalManager.getExtension?.(TARGET_EXT_ID);
                if (currentExt) {
                    onExtensionReady(null, currentExt);
                }
            } catch (_) {}

            return () => {
                stopped = true;
                this.#delayedSwitchBridge = null;
                detachExtension();
                try {
                    apiManager.off?.("ready", onExtensionReady);
                    apiManager.off?.("shutdown", onExtensionShutdown);
                    conduit.close?.();
                } catch (_) {}
            };
        }

        /** 为“同一 Essentials / Pinned 来源 + 同一普通标签区”维护单组状态机（首个独立页 / 已生成虚拟父页）。 */
        #getPinnedGroupRecord(opener, section) {
            const tree = this.tree;
            let bySection = this.#pinnedGroups.get(opener);
            if (!bySection) {
                bySection = new WeakMap();
                this.#pinnedGroups.set(opener, bySection);
            }
            let rec = bySection.get(section);
            if (!rec) {
                rec = { standalone: null, groupTab: null };
                bySection.set(section, rec);
            }
            if (
                rec.groupTab &&
                (!rec.groupTab.isConnected ||
                    rec.groupTab.closing ||
                    !tree.isNode(rec.groupTab) ||
                    rec.groupTab.parentElement !== section ||
                    !rec.groupTab.hasAttribute(ATTR.virtualGroup))
            ) {
                rec.groupTab = null;
            }
            if (!rec.groupTab && opener.id) {
                for (const el of section.children) {
                    if (
                        !el.closing &&
                        tree.isNode(el) &&
                        el.hasAttribute(ATTR.virtualGroup) &&
                        !el.hasAttribute(ATTR.virtualSourceKey) &&
                        el.getAttribute(ATTR.virtualOpener) === opener.id
                    ) {
                        rec.groupTab = el;
                        break;
                    }
                }
            }
            if (
                rec.standalone &&
                (!rec.standalone.isConnected ||
                    rec.standalone.closing ||
                    !tree.isNode(rec.standalone) ||
                    rec.standalone.parentElement !== section ||
                    tree.parentOf(rec.standalone) !== null)
            ) {
                rec.standalone = null;
            }
            return rec;
        }

        /** 按独立来源分组键（如 Tab Repository 的 groupId）在每个标签区内维护隔离的虚拟分组父标签。 */
        #getSourceGroupRecord(sourceKey, section) {
            const tree = this.tree;
            let bySection = this.#sourceGroups.get(sourceKey);
            if (!bySection) {
                bySection = new WeakMap();
                this.#sourceGroups.set(sourceKey, bySection);
            }
            let rec = bySection.get(section);
            if (!rec) {
                rec = { groupTab: null };
                bySection.set(section, rec);
            }
            if (
                rec.groupTab &&
                (!rec.groupTab.isConnected ||
                    rec.groupTab.closing ||
                    !tree.isNode(rec.groupTab) ||
                    rec.groupTab.parentElement !== section ||
                    !rec.groupTab.hasAttribute(ATTR.virtualGroup) ||
                    rec.groupTab.getAttribute(ATTR.virtualSourceKey) !== sourceKey)
            ) {
                rec.groupTab = null;
            }
            if (!rec.groupTab && sourceKey) {
                for (const el of section.children) {
                    if (
                        !el.closing &&
                        tree.isNode(el) &&
                        el.hasAttribute(ATTR.virtualGroup) &&
                        el.getAttribute(ATTR.virtualSourceKey) === sourceKey
                    ) {
                        rec.groupTab = el;
                        break;
                    }
                }
            }
            return rec;
        }

        #expandInitialVirtualEntries(directNodes) {
            if (!Array.isArray(directNodes) || !directNodes.length) {
                return [];
            }
            const tree = this.tree;
            const out = [];
            const seen = new Set();
            for (const root of directNodes) {
                if (!root || root.closing || !tree.isNode(root) || seen.has(root)) {
                    continue;
                }
                const baseDepth = tree.depthOf(root);
                for (const sub of tree.subtreeOf(root)) {
                    if (!sub || sub.closing || !tree.isNode(sub) || seen.has(sub)) {
                        continue;
                    }
                    seen.add(sub);
                    out.push({
                        node: sub,
                        depth: Math.max(1, tree.depthOf(sub) - baseDepth + 1),
                    });
                }
            }
            return out;
        }

        /** 创建虚拟分组父标签底层实现，供固定页来源与扩展标签组来源共用。 */
        #createVirtualGroupTabCore({
            opener = null,
            anchorNode,
            afterNode = null,
            section,
            groupTitle,
            cardSourceTitle,
            sourceUrl = "",
            sourceKey = "",
            groupName = "",
            groupColor = "",
            customTitle = "",
            icons,
            forceAsyncIcon = false,
            initialEntries = null,
        }) {
            const tree = this.tree;
            const anchorTab = tree.leadOf(anchorNode);
            const validAfterNode =
                afterNode && afterNode.isConnected && !afterNode.closing && afterNode.parentElement === section
                    ? afterNode
                    : null;
            const afterMembers = validAfterNode ? tree.membersOf(validAfterNode) : [];
            const afterTailTab = afterMembers.length
                ? afterMembers[afterMembers.length - 1]
                : tree.leadOf(validAfterNode);
            const refTab = afterTailTab || anchorTab;
            if (!refTab) {
                return null;
            }
            const openerAlive = opener && !opener.closing ? opener : null;
            const sourceSpec = !sourceKey && openerAlive ? this.#getCachedTabFaviconSpec(openerAlive) : null;
            const uriOpts = {
                ...(sourceKey?.startsWith("ai:")
                    ? {
                          noticeText: i18n.strings.ai?.notice || i18n.strings.virtualNotice,
                          jumpTitle: i18n.strings.ai?.jumpTitle || i18n.strings.virtualJumpTitle,
                      }
                    : sourceKey?.startsWith("manual:")
                      ? {
                            noticeText: i18n.strings.manualFolder?.notice || i18n.strings.virtualNotice,
                            jumpTitle: i18n.strings.ai?.jumpTitle || i18n.strings.virtualJumpTitle,
                        }
                      : {}),
                sourceIconFilter: sourceSpec?.filter || "",
                sourceIconRadius:
                    sourceSpec?.borderRadius && sourceSpec.borderRadius !== "4px"
                        ? sourceSpec.borderRadius
                        : "",
            };
            const prebuilt = Array.isArray(initialEntries) && initialEntries.length
                ? this.#buildVirtualChildItemsFromEntries(initialEntries, null)
                : null;
            const groupUri = makeVirtualGroupURI(
                groupTitle,
                cardSourceTitle,
                icons.pageIcon,
                prebuilt ? prebuilt.children : [],
                uriOpts
            );
            let groupTab = null;
            this.#creatingVirtualGroup = true;
            try {
                groupTab = gBrowser.addTrustedTab(groupUri, {
                    inBackground: true,
                    createLazyBrowser: false,
                    noInitialLabel: true,
                    skipAnimation: true,
                    skipBackgroundNotify: true,
                    skipRoute: true,
                    bulkOrderedOpen: true,
                    relatedToCurrent: false,
                    tabIndex: afterTailTab ? afterTailTab.index + 1 : anchorTab.index,
                    userContextId: refTab.userContextId ?? opener?.userContextId ?? 0,
                });
            } catch (err) {
                console.error(`[Sine:${SCRIPT_NAME}] 创建虚拟分组父标签失败:`, err);
                groupTab = null;
            } finally {
                this.#creatingVirtualGroup = false;
            }

            if (!groupTab || !groupTab.isConnected || groupTab.closing) {
                return null;
            }

            const wsId = refTab.getAttribute("zen-workspace-id");
            if (wsId && groupTab.getAttribute("zen-workspace-id") !== wsId) {
                groupTab.setAttribute("zen-workspace-id", wsId);
            }
            if (refTab.hidden && !groupTab.hidden) {
                groupTab.hidden = true;
            }
            groupTab.setAttribute(ATTR.entering, "");
            groupTab.setAttribute(ATTR.virtualGroup, "");
            this.#ensureVirtualTabForceLoaded(groupTab);
            if (opener?.id) {
                groupTab.setAttribute(ATTR.virtualOpener, opener.id);
            }
            if (sourceKey) {
                groupTab.setAttribute(ATTR.virtualSourceKey, sourceKey);
            }
            if (groupColor) {
                groupTab.setAttribute(ATTR.virtualGroupColor, groupColor);
            }
            this.#notifyIgnoreVirtualTab(groupTab);
            const meta = {
                groupTitle,
                autoTitle: groupTitle,
                customTitle: customTitle || "",
                sourceTitle: cardSourceTitle,
                sourceUrl,
                openerId: opener?.id || "",
                sourceKey,
                groupName,
                groupColor,
                ...icons,
            };
            this.#virtualMeta.set(groupTab, meta);
            this.#applyVirtualGroupVisuals(groupTab, meta);

            if (validAfterNode) {
                if (groupTab.parentElement !== section || tree.nextNode(validAfterNode) !== groupTab) {
                    tree.moveNodesAfter([groupTab], validAfterNode);
                }
            } else if (groupTab.parentElement !== section || tree.nextNode(groupTab) !== anchorNode) {
                tree.moveNodesBefore([groupTab], anchorNode);
            }
            if (!tree.isNode(groupTab) || groupTab.parentElement !== section) {
                this.#virtualMeta.delete(groupTab);
                try {
                    gBrowser.removeTab(groupTab, { ttAlreadyExpanded: true, animate: false });
                } catch (_) {}
                return null;
            }
            if (prebuilt) {
                this.#virtualChildTargets.set(groupTab, prebuilt.targetMap);
                if (prebuilt.pendingTasks.length && !groupTab.hasAttribute("pending")) {
                    void this.#resolveChildIconsAsync(groupTab, prebuilt.pendingTasks);
                }
            }
            if (
                forceAsyncIcon ||
                icons.hasFallbackIcon ||
                needsAsyncIconResolution(icons.rawOpenerIcon) ||
                icons.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON
            ) {
                void this.#syncVirtualIconAsync(groupTab, meta, opener);
            }
            this.#ensureVirtualTabVisuals(groupTab, true);
            return groupTab;
        }

        /** 在首个独立子标签前方即时创建激活的虚拟分组父标签（createLazyBrowser:false 以确保 favicon/卡片可立即可见）。 */
        #createVirtualGroupTab(opener, anchorNode, section, initialDirectNodes = null) {
            const sourceTitle = this.#extractDisplayLabel(opener);
            const groupTitle = i18n.formatVirtualTitle(sourceTitle);
            const sourceUrl = this.#extractOpenerUrl(opener);
            const icons = this.#resolveSyncIcons(opener);
            const cardSourceTitle = sourceTitle || prettySourceHost(sourceUrl) || i18n.strings.sourceTab;
            const initialEntries = this.#expandInitialVirtualEntries(
                initialDirectNodes || (anchorNode ? [anchorNode] : [])
            );
            const groupTab = this.#createVirtualGroupTabCore({
                opener,
                anchorNode,
                section,
                groupTitle,
                cardSourceTitle,
                sourceUrl,
                icons,
                initialEntries,
            });
            if (groupTab) {
                this.#pendingInitialAiNameRoots.add(groupTab);
            }
            return groupTab;
        }

        /** 解析虚拟分组图标并按分组颜色着色文件夹标签栏与页面图标。 */
        #resolveColoredFolderIcons(opener, fallbackIcon = "", groupColor = "") {
            const icons = this.#resolveSyncIcons(opener, null, fallbackIcon);
            if (groupColor) {
                const tintedSvg = makeTintedFolderDataUri(groupColor);
                if (tintedSvg) {
                    const adapted = this.#getCachedAdaptedSvgUri(tintedSvg);
                    icons.pageIcon = adapted;
                    if (!opener) {
                        icons.tabIcon = adapted;
                        icons.hasFallbackIcon = false;
                        icons.renderedFolderColor = groupColor;
                    }
                }
            }
            return icons;
        }

        /** 解析虚拟文件夹当前实际生效的着色（优先级：单树自定义色 > 全局固定树色 > 虚拟分组自身配色 > 自动色）。 */
        #resolveEffectiveVirtualFolderColor(tabOrNode, meta = null) {
            const tree = this.tree;
            const node = tree.isNode(tabOrNode) ? tabOrNode : tree.nodeOf(tabOrNode);
            const tab = node ? tree.leadOf(node) : tabOrNode;
            const isNested = Boolean(node && tree.isNode(node) && tree.parentOf(node) !== null);
            const topRoot = isNested ? this.#topTreeRootOf(node) : node;
            const topLead = topRoot ? tree.leadOf(topRoot) : tab;
            const userTreeColor = resolveGroupColorHex(
                topLead?.getAttribute?.(ATTR.customTreeColor) ||
                    topRoot?.getAttribute?.(ATTR.customTreeColor) ||
                    ""
            );
            if (userTreeColor) {
                return userTreeColor;
            }
            const fixedColor = getFixedTreeColor();
            if (fixedColor) {
                return fixedColor;
            }
            if (isNested) {
                return (
                    resolveGroupColorHex(tab?.style?.getPropertyValue?.("--tt-tree-color") || "") ||
                    resolveGroupColorHex(topLead?.style?.getPropertyValue?.("--tt-tree-color") || "") ||
                    resolveGroupColorHex(topLead?.getAttribute?.(ATTR.virtualGroupColor) || "") ||
                    TREE_COLORS[0]
                );
            }
            return (
                resolveGroupColorHex(
                    meta?.groupColor ||
                        tab?.getAttribute?.(ATTR.virtualGroupColor) ||
                        tab?.style?.getPropertyValue?.("--tt-tree-color") ||
                        ""
                ) || TREE_COLORS[0]
            );
        }

        /** 在渲染器完成树色计算后，同步所有虚拟文件夹与子虚拟文件夹的继承色及文件夹彩色图标。 */
        #syncInheritedVirtualFolderColors() {
            const tree = this.tree;
            for (const section of tree.sections()) {
                for (const node of section.children) {
                    if (
                        !node ||
                        node.closing ||
                        !node.hasAttribute?.(ATTR.virtualGroup) ||
                        !tree.isNode(node) ||
                        tree.isTransparent(node)
                    ) {
                        continue;
                    }
                    const tab = tree.leadOf(node);
                    if (!tab || tab.closing) {
                        continue;
                    }
                    const meta = this.#getVirtualMeta(tab, true);
                    if (
                        !meta?.sourceKey ||
                        (!meta.sourceKey.startsWith("manual:") &&
                            !meta.sourceKey.startsWith("ai:") &&
                            !meta.sourceKey.startsWith("td:"))
                    ) {
                        continue;
                    }
                    const isNested = tree.parentOf(node) !== null;
                    if (isNested) {
                        this.#clearCustomTreeColorAttrs(node);
                        if (tab.hasAttribute(ATTR.virtualGroupColor) || meta.groupColor) {
                            tab.removeAttribute(ATTR.virtualGroupColor);
                            if (node !== tab) {
                                node.removeAttribute?.(ATTR.virtualGroupColor);
                            }
                            meta.groupColor = "";
                        }
                    } else {
                        const explicitUserColor = resolveGroupColorHex(
                            tab.getAttribute?.(ATTR.customTreeColor) ||
                                node.getAttribute?.(ATTR.customTreeColor) ||
                                ""
                        );
                        if (explicitUserColor) {
                            meta.groupColor = explicitUserColor;
                            tab.setAttribute(ATTR.virtualGroupColor, explicitUserColor);
                            tab.style?.setProperty?.("--tt-custom-tree-color", explicitUserColor);
                            tab.style?.setProperty?.("--tt-tree-color", explicitUserColor);
                        } else if (!meta.groupColor) {
                            const promotedColor =
                                resolveGroupColorHex(tab.style?.getPropertyValue?.("--tt-tree-color") || "") ||
                                resolveGroupColorHex(meta.renderedFolderColor || "") ||
                                this.#pickNextManualFolderColor(section, null);
                            meta.groupColor = promotedColor;
                            tab.setAttribute(ATTR.virtualGroupColor, promotedColor);
                            tab.style?.setProperty?.("--tt-tree-color", promotedColor);
                        }
                    }
                    const targetColor = this.#resolveEffectiveVirtualFolderColor(tab, meta);
                    if (meta.customIcon) {
                        if (targetColor) {
                            meta.renderedFolderColor = targetColor;
                        }
                        continue;
                    }
                    if (
                        targetColor &&
                        (meta.renderedFolderColor !== targetColor ||
                            meta.hasFallbackIcon ||
                            tab.hasAttribute(ATTR.virtualFallbackIcon))
                    ) {
                        const tintedSvg = makeTintedFolderDataUri(targetColor);
                        if (tintedSvg) {
                            const adapted = this.#getCachedAdaptedSvgUri(tintedSvg);
                            meta.renderedFolderColor = targetColor;
                            meta.pageIcon = adapted;
                            meta.tabIcon = adapted;
                            meta.hasFallbackIcon = false;
                            this.#applyVirtualGroupVisuals(tab, meta);
                            this.#pushVirtualCardUpdate(tab);
                            void this.#syncVirtualIconAsync(tab, meta);
                        }
                    }
                }
            }
        }

        #createSourceGroupVirtualTab(tdInfo, anchorNode, section, opener = null) {
            const vg = tdInfo.virtualGroup;
            const groupName = vg?.name || tdInfo.groupName || tdInfo.tagName || tdInfo.sourceTitle || "标签组";
            const groupTitle = groupName;
            const sourceUrl = vg?.sourceUrl || tdInfo.sourceUrl || this.#extractOpenerUrl(opener) || "";
            const groupColor = resolveGroupColorHex(vg?.color || tdInfo.groupColor);
            const cardSourceTitle = vg
                ? vg.sourceTitle || groupName
                : tdInfo.tagName
                  ? `${tdInfo.tagName} · ${groupName}`
                  : groupName;
            const sourceKey = tdInfo.resolvedSourceKey || `td:${tdInfo.groupId}`;
            const extFallbackIcon =
                getExtensionParent()?.GlobalManager?.getExtension?.(TAB_DEPOSIT_EXT_ID)?.iconURL || "";
            const icons = this.#resolveColoredFolderIcons(opener, extFallbackIcon, groupColor);
            const initialEntries = anchorNode ? this.#expandInitialVirtualEntries([anchorNode]) : null;
            const groupTab = this.#createVirtualGroupTabCore({
                opener,
                anchorNode,
                section,
                groupTitle,
                cardSourceTitle,
                sourceUrl,
                sourceKey,
                groupName,
                groupColor,
                icons,
                forceAsyncIcon: !vg?.customIcon,
                initialEntries,
            });
            if (groupTab && vg?.customIcon) {
                this.#setVirtualCustomIcon(groupTab, vg.customIcon);
            }
            return groupTab;
        }

        /** 计算并执行节点挂入目标父节点的通用路径，遵循最大缩进深度限制。 */
        #attachUnderParentCapped(tab, tabNode, parentNode, section, { openerForSpawn = null } = {}) {
            const tree = this.tree;
            const maxDepth = getMaxTreeDepth();
            const parentDepth = maxDepth > 0 ? tree.depthOf(parentNode) : 0;
            let targetParent = parentNode;
            let fallbackChild = parentNode;
            if (maxDepth > 0 && parentDepth >= maxDepth) {
                let ancestor = parentNode;
                for (let steps = parentDepth - maxDepth; steps > 0 && ancestor; steps--) {
                    ancestor = tree.parentOf(ancestor);
                }
                const capped = ancestor ? tree.parentOf(ancestor) : null;
                if (capped) {
                    targetParent = capped;
                    fallbackChild = ancestor;
                }
            }
            tree.setParent(tab, targetParent);
            const prevSpawn =
                openerForSpawn && targetParent !== parentNode
                    ? this.#findSpawnAnchor(openerForSpawn, section, targetParent)
                    : null;
            const tailAnchor = tree.contiguousTailOf(
                prevSpawn ?? (targetParent === parentNode ? targetParent : fallbackChild),
                new Set([tabNode])
            );
            if (tree.nextNode(tailAnchor) !== tabNode) {
                tree.moveNodesAfter([tab], tailAnchor);
            }
            if (openerForSpawn && targetParent !== parentNode) {
                this.#recordSpawnNode(openerForSpawn, tabNode, tab);
            }
            this.#applyCollapsedParentOnOpen(targetParent, tabNode);
            return targetParent;
        }

        #attachUnderVirtualGroup(tab, tabNode, groupTab) {
            this.#attachUnderParentCapped(tab, tabNode, groupTab, tabNode.parentElement);
            this.#populatedVirtualGroups.add(groupTab);
        }

        #extractTabCandidateUrl(tab) {
            let url = this.#extractOpenerUrl(tab);
            if (!url) {
                url = this.#tabInitialUrls.get(tab) || "";
            }
            if (!url && typeof SessionStore?.getLazyTabValue === "function") {
                try {
                    url = SessionStore.getLazyTabValue(tab, "url") || "";
                } catch (_) {}
            }
            if (!url && tab && typeof SessionStore?.getTabState === "function") {
                try {
                    const state = JSON.parse(SessionStore.getTabState(tab));
                    const entries = Array.isArray(state?.entries) ? state.entries : [];
                    if (entries.length) {
                        const idx = Math.min(
                            entries.length - 1,
                            Math.max(0, (Number(state.index) || entries.length) - 1)
                        );
                        url = entries[idx]?.url || entries[entries.length - 1]?.url || "";
                    }
                } catch (_) {}
            }
            if (!url && gBrowser.tabs[0] === tab && typeof window.arguments?.[0] === "string") {
                url = window.arguments[0];
            }
            return url && url !== "about:blank" ? url : "";
        }

        #extractAiTabCandidateUrl(tab) {
            let url = this.#extractTabCandidateUrl(tab);
            if (!url && tab && typeof SessionStore?.getTabState === "function") {
                try {
                    const state = JSON.parse(SessionStore.getTabState(tab));
                    const entries = Array.isArray(state?.entries) ? state.entries : [];
                    if (entries.length) {
                        const idx = Math.min(
                            entries.length - 1,
                            Math.max(0, (Number(state.index) || entries.length) - 1)
                        );
                        url = entries[idx]?.url || entries[entries.length - 1]?.url || "";
                    }
                } catch (_) {}
            }
            for (let hop = 0; hop < 3 && url; hop++) {
                try {
                    const u = new URL(url);
                    if (
                        (u.protocol === "about:" && u.pathname === "reader") ||
                        (u.protocol === "moz-extension:" && u.pathname.endsWith("/restore-bridge.html"))
                    ) {
                        const inner = u.searchParams.get("url");
                        if (inner) {
                            url = inner.trim();
                            continue;
                        }
                    }
                } catch (_) {}
                break;
            }
            return url && url !== "about:blank" ? url : "";
        }

        #normalizeTdMatchUrl(rawUrl) {
            const trimmed = String(rawUrl || "").trim();
            if (!trimmed) {
                return "";
            }
            try {
                const u = new URL(trimmed);
                if (
                    (u.protocol === "moz-extension:" && u.pathname.endsWith("/restore-bridge.html")) ||
                    (u.protocol === "about:" && u.pathname === "reader")
                ) {
                    const inner = u.searchParams.get("url");
                    if (inner) {
                        return this.#normalizeTdMatchUrl(inner);
                    }
                }
                if (u.protocol === "http:" || u.protocol === "https:") {
                    return `${u.origin}${u.pathname.replace(/\/+$/, "") || ""}${u.search}`;
                }
                return u.href;
            } catch (_) {
                return trimmed;
            }
        }

        #tdEntryMatchesTab(entry, tabUrl, normTabUrl) {
            if (!Array.isArray(entry?.urls) || !entry.urls.length || !tabUrl) {
                return false;
            }
            for (const candidate of entry.urls) {
                const raw = String(candidate || "").trim();
                if (!raw || raw === "about:blank") {
                    continue;
                }
                if (raw === tabUrl) {
                    return true;
                }
                if (normTabUrl && this.#normalizeTdMatchUrl(raw) === normTabUrl) {
                    return true;
                }
            }
            return false;
        }

        #shouldAttachTabDepositContext(tdInfo) {
            return Boolean(
                tdInfo &&
                    (tdInfo.hasTabsTree ||
                        Boolean(tdInfo.aiNamedTitle) ||
                        (isOptEnabled("virtualGroup", true) &&
                            tdInfo.groupId &&
                            tdInfo.mode !== "single" &&
                            !tdInfo.suppressVirtualWrap))
            );
        }

        #purgeStaleTabDepositSourceMeta(tab, now = Date.now()) {
            if (!tab || tab.closing) {
                return;
            }
            try {
                const rawMeta = SessionStore?.getCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
                if (!rawMeta) {
                    return;
                }
                let isFresh = false;
                try {
                    const parsed = JSON.parse(rawMeta);
                    const metaTs = Number(parsed?.ts);
                    isFresh =
                        parsed?.extId === TAB_DEPOSIT_EXT_ID &&
                        Boolean(parsed.groupId) &&
                        Number.isFinite(metaTs) &&
                        metaTs > 0 &&
                        now - metaTs <= TD_INTENT_TTL_MS;
                } catch (_) {}
                if (!isFresh) {
                    SessionStore?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
                }
            } catch (_) {}
        }

        #consumeTabDepositContext(tab) {
            if (!tab || tab.closing) {
                return null;
            }
            const tabUrl = this.#extractTabCandidateUrl(tab);
            const normTabUrl = tabUrl ? this.#normalizeTdMatchUrl(tabUrl) : "";
            const sharedStore = getTdConsumedStore();
            const now = Date.now();
            for (const [k, rec] of sharedStore) {
                if (!rec || now - rec.ts > TD_INTENT_TTL_MS) {
                    sharedStore.delete(k);
                }
            }

            try {
                const rawMeta = SessionStore?.getCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
                if (rawMeta) {
                    try {
                        SessionStore?.deleteCustomTabValue?.(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
                    } catch (_) {}
                    const parsed = JSON.parse(rawMeta);
                    const metaTs = Number(parsed?.ts);
                    if (
                        parsed?.extId === TAB_DEPOSIT_EXT_ID &&
                        parsed.groupId &&
                        Number.isFinite(metaTs) &&
                        metaTs > 0 &&
                        now - metaTs <= TD_INTENT_TTL_MS
                    ) {
                        return {
                            ...parsed,
                            hasTabsTree: !!parsed.hasTabsTree,
                            tabCollapsed: !!parsed.collapsed,
                            virtualGroup: parsed.virtualGroup || null,
                            virtualAncestors: Array.isArray(parsed.virtualAncestors) ? parsed.virtualAncestors : null,
                            aiNamedTitle: typeof parsed.aiNamedTitle === "string" ? parsed.aiNamedTitle : "",
                            suppressVirtualWrap: !!parsed.suppressVirtualWrap,
                        };
                    }
                }
            } catch (_) {}

            if (!tabUrl || tabUrl === "about:blank") {
                return null;
            }

            const currentWinId = getExtensionParent()?.apiManager?.global?.windowTracker?.getId?.(window) ?? null;
            const winCandidates = [];
            const seenWins = new Set([window]);
            const collectWin = (win, isCurrent) => {
                let raw = "";
                try {
                    raw = SessionStore?.getCustomWindowValue?.(win, TAB_DEPOSIT_INTENT_KEY) || "";
                } catch (_) {}
                if (!raw) {
                    return;
                }
                let list;
                try {
                    list = JSON.parse(raw);
                } catch (_) {
                    return;
                }
                if (!Array.isArray(list) || !list.length) {
                    return;
                }
                for (let i = list.length - 1; i >= 0; i--) {
                    const intent = list[i];
                    if (
                        !intent ||
                        intent.extId !== TAB_DEPOSIT_EXT_ID ||
                        !intent.groupId ||
                        !Number.isFinite(intent.ts) ||
                        now - intent.ts > TD_INTENT_TTL_MS
                    ) {
                        continue;
                    }
                    const targetMatch =
                        currentWinId != null && intent.targetWindowId != null
                            ? intent.targetWindowId === currentWinId
                            : isCurrent || !!intent.inNewWindow;
                    if (!targetMatch && !isCurrent && !intent.inNewWindow) {
                        continue;
                    }
                    winCandidates.push({ intent, priority: isCurrent || intent.targetWindowId === currentWinId ? 2 : 1 });
                }
            };
            collectWin(window, true);
            try {
                const winEnum = Services.wm.getEnumerator("navigator:browser");
                while (winEnum.hasMoreElements()) {
                    const w = winEnum.getNext();
                    if (!w || w.closed || seenWins.has(w)) {
                        continue;
                    }
                    seenWins.add(w);
                    collectWin(w, false);
                }
            } catch (_) {}

            winCandidates.sort((a, b) => b.priority - a.priority || b.intent.ts - a.intent.ts);
            for (const { intent } of winCandidates) {
                const consumedRec = sharedStore.get(intent.token) || { indices: new Set(), ts: now };
                for (const entry of intent.tabs || []) {
                    if (entry.pinned || consumedRec.indices.has(entry.index)) {
                        continue;
                    }
                    if (this.#tdEntryMatchesTab(entry, tabUrl, normTabUrl)) {
                        consumedRec.indices.add(entry.index);
                        consumedRec.ts = now;
                        sharedStore.set(intent.token, consumedRec);
                        return {
                            ...intent,
                            batchToken: intent.token,
                            itemId: entry.itemId || "",
                            openerItemId: entry.openerItemId || "",
                            hasTabsTree: entry.hasTabsTree ?? !!intent.hasTabsTree,
                            tabCollapsed: !!entry.collapsed,
                            virtualGroup: entry.virtualGroup || null,
                            virtualAncestors: Array.isArray(entry.virtualAncestors) ? entry.virtualAncestors : null,
                            aiNamedTitle: typeof entry.aiNamedTitle === "string" ? entry.aiNamedTitle : "",
                            suppressVirtualWrap: Boolean(entry.suppressVirtualWrap || intent.suppressVirtualWrap),
                        };
                    }
                }
            }
            return null;
        }

        #resolveTabDepositOpener(tdInfo) {
            if (Number.isInteger(tdInfo?.sourceTabId)) {
                try {
                    const direct = getExtensionParent()?.apiManager?.global?.tabTracker?.getTab?.(
                        tdInfo.sourceTabId,
                        null
                    );
                    if (
                        direct &&
                        direct.ownerGlobal === window &&
                        gBrowser.isTab(direct) &&
                        direct.isConnected &&
                        !direct.closing
                    ) {
                        return direct;
                    }
                } catch (_) {}
            }
            const sourceUrl = tdInfo?.sourceUrl || "";
            if (sourceUrl) {
                const sourceBase = sourceUrl.split("#")[0];
                for (const t of gBrowser.tabs) {
                    if (t.closing || t.hasAttribute(ATTR.virtualGroup)) {
                        continue;
                    }
                    const u = this.#extractOpenerUrl(t);
                    if (u && (u === sourceUrl || (sourceBase && u.split("#")[0] === sourceBase))) {
                        return t;
                    }
                }
            }
            return null;
        }

        #queueTdWaitingChild(parentKey, tab, groupTab = null) {
            if (!parentKey) {
                return;
            }
            let waitingList = this.#tdWaitingChildren.get(parentKey);
            if (!waitingList) {
                waitingList = [];
                this.#tdWaitingChildren.set(parentKey, waitingList);
            }
            waitingList.push({ tab, groupTab, ts: Date.now() });
        }

        #adoptTdWaitingChildren(ownKey, parentTab, parentNode, section) {
            const tree = this.tree;
            const waiters = ownKey ? this.#tdWaitingChildren.get(ownKey) : null;
            if (!waiters?.length) {
                return false;
            }
            this.#tdWaitingChildren.delete(ownKey);
            let adoptedAny = false;
            for (const entry of waiters) {
                const childTab = entry.tab;
                if (!childTab?.isConnected || childTab.closing || childTab === parentTab) {
                    continue;
                }
                const childNode = tree.nodeOf(childTab);
                const matchesPlaceholder = entry.groupTab
                    ? tree.parentOf(childNode) === entry.groupTab
                    : !tree.parentOf(childNode);
                if (
                    tree.isNode(childNode) &&
                    childNode.parentElement === section &&
                    !tree.isAncestor(childNode, parentNode) &&
                    matchesPlaceholder
                ) {
                    this.#attachUnderParentCapped(childTab, childNode, parentNode, section);
                    adoptedAny = true;
                }
            }
            return adoptedAny;
        }

        #applyPendingCollapsed(parentNode, childTab) {
            if (
                parentNode &&
                this.#tdPendingCollapsed.has(parentNode) &&
                gBrowser.selectedTab !== childTab
            ) {
                this.tree.setCollapsedAttr(parentNode, true);
            }
        }

        #attachTabDepositGroup(tab, tabNode, section, tdInfo, relocatedTails, entering) {
            const tree = this.tree;
            this.#tdBoundTabs.add(tab);
            const batchToken = tdInfo.batchToken || tdInfo.token || "";
            const ownKey = batchToken && tdInfo.itemId ? `${batchToken}:${tdInfo.itemId}` : "";
            if (ownKey) {
                this.#tdBatchTabs.set(ownKey, { tab, ts: Date.now() });
            }

            const vg = tdInfo.virtualGroup;
            const hasVirtualSpec = !!(vg && (vg.key || vg.name));
            const rawVirtualChain =
                Array.isArray(tdInfo.virtualAncestors) && tdInfo.virtualAncestors.length
                    ? tdInfo.virtualAncestors.filter((v) => v && (v.key || v.name))
                    : hasVirtualSpec
                      ? [vg]
                      : [];
            const useOuterGroupWrap =
                !rawVirtualChain.length &&
                !tdInfo.hasTabsTree &&
                !tdInfo.suppressVirtualWrap &&
                tdInfo.mode !== "single";
            const useVirtualGroup =
                isOptEnabled("virtualGroup", true) &&
                (rawVirtualChain.length > 0 || useOuterGroupWrap);
            const parentKey =
                batchToken && tdInfo.openerItemId ? `${batchToken}:${tdInfo.openerItemId}` : "";
            const intraParent = parentKey ? this.#tdBatchTabs.get(parentKey)?.tab : null;
            const intraParentNode =
                intraParent && intraParent.isConnected && !intraParent.closing && intraParent !== tab
                    ? tree.nodeOf(intraParent)
                    : null;
            const canAttachIntra =
                tree.isNode(intraParentNode) &&
                intraParentNode.parentElement === section &&
                !tree.isAncestor(tabNode, intraParentNode);

            if (useVirtualGroup) {
                let innerGroupTab = null;
                if (rawVirtualChain.length > 0) {
                    const openerEl = this.#resolveTabDepositOpener(tdInfo);
                    let parentGroupTab = null;
                    for (let idx = 0; idx < rawVirtualChain.length; idx++) {
                        const vSpec = rawVirtualChain[idx];
                        const baseKey = `td:${tdInfo.groupId}:vg:${vSpec.key || vSpec.name}`;
                        const sourceKey =
                            tdInfo.mode === "group" && batchToken
                                ? `${baseKey}:${batchToken}`
                                : baseKey;
                        const rec = this.#getSourceGroupRecord(sourceKey, section);
                        if (!rec.groupTab) {
                            if (idx === 0 && !vSpec.parentItemId) {
                                this.#relocateOutOfTree(tab, relocatedTails);
                            }
                            const createdGroupTab = this.#createSourceGroupVirtualTab(
                                { ...tdInfo, virtualGroup: vSpec, resolvedSourceKey: sourceKey },
                                tabNode,
                                section,
                                openerEl
                            );
                            if (!createdGroupTab) {
                                return false;
                            }
                            entering?.add(createdGroupTab);
                            rec.groupTab = createdGroupTab;
                            const createdGroupNode = tree.nodeOf(createdGroupTab);
                            if (parentGroupTab) {
                                this.#attachUnderVirtualGroup(createdGroupTab, createdGroupNode, parentGroupTab);
                            } else if (batchToken && vSpec.parentItemId) {
                                const vParentKey = `${batchToken}:${vSpec.parentItemId}`;
                                const vParentTab = this.#tdBatchTabs.get(vParentKey)?.tab;
                                const vParentNode =
                                    vParentTab && vParentTab.isConnected && !vParentTab.closing
                                        ? tree.nodeOf(vParentTab)
                                        : null;
                                if (
                                    tree.isNode(vParentNode) &&
                                    vParentNode.parentElement === section &&
                                    !tree.isAncestor(createdGroupNode, vParentNode)
                                ) {
                                    this.#attachUnderParentCapped(
                                        createdGroupTab,
                                        createdGroupNode,
                                        vParentNode,
                                        section
                                    );
                                    this.#applyPendingCollapsed(vParentNode, createdGroupTab);
                                } else {
                                    this.#relocateOutOfTree(createdGroupTab, relocatedTails);
                                    this.#queueTdWaitingChild(vParentKey, createdGroupTab, null);
                                }
                            }
                        }
                        const curGroupTab = rec.groupTab;
                        if (vSpec.collapsed) {
                            this.#tdPendingCollapsed.add(curGroupTab);
                        }
                        if (parentGroupTab) {
                            this.#applyPendingCollapsed(parentGroupTab, curGroupTab);
                        }
                        parentGroupTab = curGroupTab;
                    }
                    innerGroupTab = parentGroupTab;
                } else {
                    const sourceKey = `td:${tdInfo.groupId}`;
                    const rec = this.#getSourceGroupRecord(sourceKey, section);
                    if (!rec.groupTab) {
                        const openerEl = this.#resolveTabDepositOpener(tdInfo);
                        this.#relocateOutOfTree(tab, relocatedTails);
                        const groupTab = this.#createSourceGroupVirtualTab(
                            { ...tdInfo, virtualGroup: null, resolvedSourceKey: sourceKey },
                            tabNode,
                            section,
                            openerEl
                        );
                        if (!groupTab) {
                            return false;
                        }
                        entering?.add(groupTab);
                        rec.groupTab = groupTab;
                    }
                    innerGroupTab = rec.groupTab;
                }

                if (
                    canAttachIntra &&
                    (intraParentNode === innerGroupTab || tree.isAncestor(innerGroupTab, intraParentNode))
                ) {
                    this.#attachUnderParentCapped(tab, tabNode, intraParentNode, section);
                    this.#applyPendingCollapsed(intraParentNode, tab);
                    this.#populatedVirtualGroups.add(innerGroupTab);
                } else {
                    this.#attachUnderVirtualGroup(tab, tabNode, innerGroupTab);
                    const openerOwnsVirtual = rawVirtualChain.some(
                        (v) => v?.parentItemId && v.parentItemId === tdInfo.openerItemId
                    );
                    if (!openerOwnsVirtual) {
                        this.#queueTdWaitingChild(parentKey, tab, innerGroupTab);
                    }
                }
                this.#applyPendingCollapsed(innerGroupTab, tab);
            } else if (canAttachIntra) {
                this.#attachUnderParentCapped(tab, tabNode, intraParentNode, section);
                this.#applyPendingCollapsed(intraParentNode, tab);
            } else {
                this.#relocateOutOfTree(tab, relocatedTails);
                this.#queueTdWaitingChild(parentKey, tab, null);
            }

            if (tdInfo.aiNamedTitle) {
                this.#onAiNamedRegularRestore(tab, tdInfo.aiNamedTitle);
            }

            const adoptedAny = this.#adoptTdWaitingChildren(ownKey, tab, tabNode, section);
            if (tdInfo.tabCollapsed) {
                this.#tdPendingCollapsed.add(tabNode);
                if ((tree.hasChildren(tabNode) || adoptedAny) && gBrowser.selectedTab !== tab) {
                    tree.setCollapsedAttr(tabNode, true);
                }
            }
            return true;
        }

        /** 新建标签主决策流程：扩展来源分组独立建树；普通页跟随 opener 嵌套并遵循深度上限；Essentials/Pinned 触发虚拟分组；独立页防插队重定位。 */
        #onTabOpen(tab, relocatedTails, entering) {
            const tree = this.tree;
            if (!tree.isNode(tab) || tab.hasAttribute(ATTR.parent)) {
                return;
            }
            const tabNode = tree.nodeOf(tab);
            const section = tabNode.parentElement;
            if (!this.#tdBoundTabs.has(tab)) {
                const tdInfo = this.#consumeTabDepositContext(tab);
                if (this.#shouldAttachTabDepositContext(tdInfo)) {
                    this.#attachTabDepositGroup(tab, tabNode, section, tdInfo, relocatedTails, entering);
                    return;
                }
            }
            let opener = tab.openerTab;
            if (opener?.hasAttribute("zen-glance-tab")) {
                opener = window.gZenGlanceManager?.getTabOrGlanceParent?.(opener) ?? opener;
            }
            if (opener && !opener.closing) {
                const openerNode = tree.nodeOf(opener);
                if (tree.isNode(openerNode) && openerNode.parentElement === section) {
                    this.#attachUnderParentCapped(tab, tabNode, openerNode, section, {
                        openerForSpawn: openerNode,
                    });
                    return;
                }
                // 从 Essentials / Pinned 点开一组新标签时：第 1 个暂作独立根；第 >= 2 个自动创建空白“虚拟分组父标签”归入同组
                if (
                    isOptEnabled("virtualGroup", true) &&
                    (opener.pinned || opener.hasAttribute("zen-essential"))
                ) {
                    const rec = this.#getPinnedGroupRecord(opener, section);
                    if (rec.groupTab) {
                        this.#attachUnderVirtualGroup(tab, tabNode, rec.groupTab);
                        return;
                    }
                    if (rec.standalone) {
                        const groupTab = this.#createVirtualGroupTab(opener, rec.standalone, section, [
                            rec.standalone,
                            tabNode,
                        ]);
                        if (groupTab) {
                            entering?.add(groupTab);
                            tree.setParent(rec.standalone, groupTab);
                            this.#attachUnderVirtualGroup(tab, tabNode, groupTab);
                            rec.standalone = null;
                            rec.groupTab = groupTab;
                            return;
                        }
                    }
                    this.#relocateOutOfTree(tab, relocatedTails);
                    rec.standalone = tabNode;
                    return;
                }
                // 其他非树节点区来源（如文件夹内标签）连续后台开外链时按打开顺序紧挨聚拢
                if (!tree.isNode(openerNode)) {
                    const prevSpawn = this.#findSpawnAnchor(opener, section, null);
                    if (prevSpawn) {
                        const anchor = tree.contiguousTailOf(prevSpawn, new Set([tabNode]));
                        if (tree.nextNode(anchor) !== tabNode) {
                            tree.moveNodesAfter([tab], anchor);
                        }
                    } else {
                        this.#relocateOutOfTree(tab, relocatedTails);
                    }
                    this.#recordSpawnNode(opener, tabNode, tab);
                    return;
                }
            }
            this.#relocateOutOfTree(tab, relocatedTails);
        }

        #rootInSameSection(node) {
            const tree = this.tree;
            const section = node?.parentElement;
            if (!section) {
                return null;
            }
            let current = node;
            for (let i = 0; i < MAX_DEPTH_WALK; i++) {
                const parent = tree.parentOf(current);
                if (!parent || parent.parentElement !== section) {
                    return current;
                }
                current = parent;
            }
            return current;
        }

        /** 将无父级的新开独立标签移出被误插队的现有连续子树，放到被中断根树的整棵子树末尾之后。 */
        #relocateOutOfTree(tab, relocatedTails) {
            const tree = this.tree;
            const node = tree.nodeOf(tab);
            const section = node?.parentElement;
            if (!section) {
                return;
            }
            const subtree = tree.subtreeOf(node);
            const subtreeSet = new Set(subtree);
            let interrupted = null;
            for (const neighbor of [tree.previousNode(node), tree.nextNode(node)]) {
                if (!neighbor) {
                    continue;
                }
                const root = this.#rootInSameSection(neighbor);
                if (
                    root &&
                    root !== node &&
                    root.parentElement === section &&
                    (root.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
                ) {
                    const last = tree.descendantsOf(root).filter((n) => !subtreeSet.has(n)).at(-1) ?? root;
                    if (
                        last !== node &&
                        (node.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING)
                    ) {
                        interrupted = { root, last };
                        break;
                    }
                }
            }
            if (!interrupted) {
                return;
            }
            const { root: interruptedRoot, last: lastDescendant } = interrupted;
            const tail = relocatedTails?.get(interruptedRoot);
            const anchor =
                tail &&
                tail.isConnected &&
                tail.parentElement === section &&
                (lastDescendant.compareDocumentPosition(tail) & Node.DOCUMENT_POSITION_FOLLOWING)
                    ? tail
                    : lastDescendant;
            if (tree.nextNode(anchor) !== node) {
                tree.moveNodesAfter(tree.tabsOf(subtree), anchor);
            }
            relocatedTails?.set(interruptedRoot, subtree.at(-1) ?? node);
            for (const t of tree.tabsOf(subtree)) {
                this.#pendingMoves.delete(t);
            }
        }

        #nextSiblingInParent(node, parent) {
            const tree = this.tree;
            for (let el = tree.nextNode(node); el; el = tree.nextNode(el)) {
                if (parent && !tree.isAncestor(parent, el)) {
                    return null;
                }
                if (tree.parentOf(el) === parent) {
                    return el;
                }
            }
            return null;
        }

        #ancestorIdsForStore(tab) {
            const tree = this.tree;
            const node = tree.nodeOf(tab);
            if (tree.isNode(node)) {
                return tree.ancestorIdsOf(node);
            }
            const parentId = tab?.getAttribute?.(ATTR.parent) || null;
            if (!parentId) {
                return [];
            }
            const parentTab = document.getElementById(parentId);
            const parentNode = parentTab && gBrowser.isTab(parentTab) ? tree.nodeOf(parentTab) : null;
            return parentNode && tree.isNode(parentNode)
                ? [parentId, ...tree.ancestorIdsOf(parentNode)].slice(0, C.MAX_PERSISTENT_ANCESTORS)
                : [parentId];
        }

        /** 返回节点仍有效匹配当前 parentId 的激活等待队列条目。 */
        #getActiveWaiter(node, currentParentId = this.tree.parentIdOf(node) ?? null) {
            if (!node) {
                return null;
            }
            const entry = this.#waiterEntry.get(node);
            if (!entry || (currentParentId ?? null) !== (entry.attachedId ?? null)) {
                return null;
            }
            return entry;
        }

        /** 兼容单独标签与分屏末位关闭场景，统一读取当前匹配的激活等待队列条目。 */
        #getActiveWaiterForTab(node, tab, currentParentId) {
            return (
                this.#getActiveWaiter(node, currentParentId) ??
                (node !== tab ? this.#getActiveWaiter(tab, currentParentId) : null)
            );
        }

        /** 供 Store 读取某标签页正在等待回归的更近已关闭祖先 ID 列表。 */
        #waitingTargetsForStore(tab) {
            const node = this.tree.nodeOf(tab);
            const currentParentId = this.#closingParentIdOf(node, tab);
            const entry = this.#getActiveWaiterForTab(node, tab, currentParentId);
            return entry?.targets?.length ? [...entry.targets] : [];
        }

        /** 获取节点当前对外父 ID（兼容分屏末位标签已标 closing 导致 membersOf 为空）。 */
        #closingParentIdOf(node, tab) {
            const id = this.tree.isNode(node) ? this.tree.parentIdOf(node) : null;
            return id ?? (tab?.getAttribute?.(ATTR.parent) || null);
        }

        /** 收集即将关闭节点当下仍存活的直属子节点，供销毁前提升与跨关闭等待重收编复用。 */
        #directChildrenOfClosing(node, tab) {
            const tree = this.tree;
            const children = node ? tree.childrenOf(node) : [];
            if (tab && tab !== node) {
                const seen = new Set(children);
                for (const child of tree.childrenOf(tab)) {
                    if (!seen.has(child)) {
                        seen.add(child);
                        children.push(child);
                    }
                }
            }
            return children;
        }

        #closingIdsOf(tab, children) {
            const ids = [];
            if (tab?.id) {
                ids.push(tab.id);
            }
            if (children?.length) {
                for (const child of children) {
                    const refId = this.tree.parentIdOf(child);
                    if (refId && !ids.includes(refId)) {
                        ids.push(refId);
                    }
                }
            }
            return ids;
        }

        #recordClosedMeta(entry) {
            if (!entry.id) {
                return;
            }
            this.#deleteClosedMeta(entry.id);
            this.#closedMeta.set(entry.id, entry);
            const watched = entry.ancestors?.length
                ? entry.ancestors
                : entry.parentId
                  ? [entry.parentId]
                  : [];
            for (const ancId of watched) {
                this.#closedChildCounts.set(ancId, (this.#closedChildCounts.get(ancId) ?? 0) + 1);
            }
            if (this.#closedMeta.size > MAX_CLOSED_META) {
                const oldestKey = this.#closedMeta.keys().next().value;
                this.#deleteClosedMeta(oldestKey);
            }
        }

        #deleteClosedMeta(id) {
            const prev = this.#closedMeta.get(id);
            if (!prev) {
                return;
            }
            this.#closedMeta.delete(id);
            const watched = prev.ancestors?.length
                ? prev.ancestors
                : prev.parentId
                  ? [prev.parentId]
                  : [];
            for (const ancId of watched) {
                const count = (this.#closedChildCounts.get(ancId) ?? 0) - 1;
                if (count > 0) {
                    this.#closedChildCounts.set(ancId, count);
                } else {
                    this.#closedChildCounts.delete(ancId);
                }
            }
        }

        /** 在 TabClose 捕获阶段提前记录拓扑位置快照并补写 SessionStore，供“按撤销关闭恢复父节点后重收编等待子树”使用。 */
        #beforeTabClose(tab) {
            if (!tab || !gBrowser.isTab(tab) || !tab.isConnected || this.#adoptingOutTabs.has(tab)) {
                return;
            }
            const tree = this.tree;
            const node = tree.nodeOf(tab);
            const validNode = tree.isNode(node);
            const parentId = this.#closingParentIdOf(node, tab);
            const baseAncestors = this.#ancestorIdsForStore(tab);
            const waiter = this.#getActiveWaiterForTab(node, tab, parentId);
            const ancestors = waiter
                ? [...new Set([...waiter.targets, ...baseAncestors])]
                : baseAncestors;
            let prevSibId = null;
            let nextSibId = null;
            if (validNode) {
                const parent = tree.parentOf(node);
                if (parent || !parentId) {
                    prevSibId = tree.leadOf(tree.previousSibling(node))?.id ?? null;
                    nextSibId = tree.leadOf(this.#nextSiblingInParent(node, parent))?.id ?? null;
                }
            }
            if (tab.id) {
                this.#recordClosedMeta({
                    id: tab.id,
                    parentId,
                    ancestors,
                    prevSibId,
                    nextSibId,
                });
            }
            const needsId =
                !!tab.id &&
                ((this.#closedChildCounts.get(tab.id) ?? 0) > 0 ||
                    this.#waitingForParent.has(tab.id) ||
                    (!tab.hasAttribute(ATTR.hasChildren) &&
                        (validNode
                            ? tree.hasChildren(node)
                            : this.#directChildrenOfClosing(node, tab).length > 0)));
            this.store.syncBeforeClose(tab, needsId);
        }

        /** 注册“父节点尚未打开”的孤立恢复节点，等待目标祖先或更近祖先随后恢复时按优先级逐级认领。 */
        #deferWaiter(node, targets, metaOverride = null, attachedId = null) {
            this.#clearWaiter(node);
            const targetList = Array.isArray(targets)
                ? [...new Set(targets.filter((id) => typeof id === "string" && id))]
                : targets
                  ? [targets]
                  : [];
            if (!node || !targetList.length) {
                return;
            }
            const leadId = this.tree.leadOf(node)?.id ?? null;
            const entry = {
                node,
                targets: targetList,
                attachedId,
                seq: ++this.#waitSeq,
                meta: metaOverride ?? (leadId ? (this.#closedMeta.get(leadId) ?? null) : null),
            };
            this.#waiterEntry.set(node, entry);
            for (const targetId of targetList) {
                let group = this.#waitingForParent.get(targetId);
                if (!group) {
                    group = new Map();
                    this.#waitingForParent.set(targetId, group);
                }
                group.set(node, entry);
            }
        }

        #clearWaiter(node) {
            if (!node) {
                return;
            }
            const entry = this.#waiterEntry.get(node);
            if (!entry) {
                return;
            }
            this.#waiterEntry.delete(node);
            for (const targetId of entry.targets) {
                const group = this.#waitingForParent.get(targetId);
                if (group) {
                    group.delete(node);
                    if (!group.size) {
                        this.#waitingForParent.delete(targetId);
                    }
                }
            }
        }

        #forgetWaitingParentId(parentId) {
            if (!parentId) {
                return;
            }
            const group = this.#waitingForParent.get(parentId);
            if (!group) {
                return;
            }
            this.#waitingForParent.delete(parentId);
            for (const [waiterNode, entry] of [...group.entries()]) {
                const remaining = entry.targets.filter((tid) => tid !== parentId);
                if (!remaining.length) {
                    this.#waiterEntry.delete(waiterNode);
                } else {
                    entry.targets = remaining;
                }
            }
        }

        #pruneAssignedWaiters() {
            for (const [parentId, group] of this.#waitingForParent) {
                for (const [node, entry] of [...group.entries()]) {
                    const currentParentId = this.tree.parentIdOf(node) ?? null;
                    if (
                        !node.isConnected ||
                        node.closing ||
                        !this.tree.isNode(node) ||
                        currentParentId !== (entry.attachedId ?? null)
                    ) {
                        this.#clearWaiter(node);
                    }
                }
                if (!group.size) {
                    this.#waitingForParent.delete(parentId);
                }
            }
        }

        #orderWaiters(entries) {
            if (entries.length <= 1) {
                return entries;
            }
            const byId = new Map();
            for (const entry of entries) {
                const id = this.tree.leadOf(entry.node)?.id ?? entry.meta?.id;
                if (id) {
                    byId.set(id, entry);
                }
            }
            const outEdges = new Map(entries.map((e) => [e, new Set()]));
            const inDegree = new Map(entries.map((e) => [e, 0]));
            const addEdge = (from, to) => {
                if (!from || !to || from === to || outEdges.get(from).has(to)) {
                    return;
                }
                outEdges.get(from).add(to);
                inDegree.set(to, inDegree.get(to) + 1);
            };
            for (const entry of entries) {
                if (entry.meta?.prevSibId) {
                    addEdge(byId.get(entry.meta.prevSibId), entry);
                }
                if (entry.meta?.nextSibId) {
                    addEdge(entry, byId.get(entry.meta.nextSibId));
                }
            }
            const ordered = [];
            const used = new Set();
            const remaining = [...entries].sort((a, b) => a.seq - b.seq);
            while (ordered.length < entries.length) {
                let next = remaining.find((e) => !used.has(e) && inDegree.get(e) === 0);
                if (!next) {
                    next = remaining.find((e) => !used.has(e));
                }
                used.add(next);
                ordered.push(next);
                for (const dep of outEdges.get(next)) {
                    inDegree.set(dep, inDegree.get(dep) - 1);
                }
            }
            return ordered;
        }

        #adoptWaitingChildren(parentId, parentNode) {
            const group = this.#waitingForParent.get(parentId);
            if (!group?.size) {
                return [];
            }
            const section = parentNode.parentElement;
            const candidates = [];
            for (const entry of [...group.values()]) {
                const idx = entry.targets.indexOf(parentId);
                if (idx < 0) {
                    continue;
                }
                if (
                    entry.node.isConnected &&
                    this.tree.isNode(entry.node) &&
                    entry.node.parentElement === section &&
                    entry.node !== parentNode &&
                    !this.tree.isAncestor(entry.node, parentNode)
                ) {
                    candidates.push({ entry, closerTargets: entry.targets.slice(0, idx) });
                } else {
                    this.#clearWaiter(entry.node);
                }
            }
            const ordered = this.#orderWaiters(candidates.map((c) => c.entry));
            const closerByEntry = new Map(candidates.map((c) => [c.entry, c.closerTargets]));
            const adopted = [];
            for (const entry of ordered) {
                const { node, meta } = entry;
                const closerTargets = closerByEntry.get(entry) ?? [];
                this.tree.setParent(node, parentNode);
                if (closerTargets.length) {
                    // 已暂挂到祖辈兜底节点上，但仍保留更近缺席祖先的优先等待队列
                    this.#deferWaiter(node, closerTargets, meta, parentId);
                } else {
                    this.#clearWaiter(node);
                }
                adopted.push(node);
            }
            return adopted;
        }

        /** 标签页关闭时的树清理与分屏继承交接。 */
        #onTabClose(tab) {
            this.#tabHistory?.handleTabClose(tab);
            const tree = this.tree;
            const closedNode = tree.nodeOf(tab);
            this.#pendingOpens.delete(tab);
            this.#pendingRestores.delete(tab);
            this.#pendingMoves.delete(tab);
            if (closedNode) {
                this.#pendingMoves.delete(closedNode);
                this.#pendingFlashes.delete(closedNode);
            }
            this.#pendingGrouped.delete(tab);
            this.#pendingFlashes.delete(tab);
            this.#spawnChain.delete(tab);
            this.#spawnChain.delete(closedNode);
            this.#pinnedGroups.delete(tab);
            this.#tdBoundTabs.delete(tab);
            this.#tabInitialUrls.delete(tab);
            this.#tabOpenTimes.delete(tab);
            this.#tabCreatedTimes.delete(tab);
            this.#tabCreatedSeq.delete(tab);
            this.#tabLastAccessTimes.delete(tab);
            this.#tabViewCounts.delete(tab);
            const now = Date.now();
            for (const [key, entry] of this.#tdBatchTabs) {
                if (!entry || entry.tab === tab || now - entry.ts > TD_INTENT_TTL_MS) {
                    this.#tdBatchTabs.delete(key);
                }
            }
            for (const [key, waiters] of this.#tdWaitingChildren) {
                const kept = [];
                for (const w of waiters) {
                    if (!w?.tab || w.tab === tab || now - w.ts > TD_INTENT_TTL_MS) {
                        continue;
                    }
                    if (w.groupTab === tab) {
                        w.groupTab = null;
                    }
                    kept.push(w);
                }
                if (kept.length) {
                    this.#tdWaitingChildren.set(key, kept);
                } else {
                    this.#tdWaitingChildren.delete(key);
                }
            }
            this.#virtualMeta.delete(tab);
            this.#virtualChildTargets.delete(tab);
            this.#virtualIconTokens.delete(tab);
            this.#clearVirtualRepairTimer(tab);
            if (this.#previewTab === tab) {
                this.#previewTab = null;
            }
            if (this.#hoveredVirtualCardItem?.virtualTab === tab) {
                this.#hoveredVirtualCardItem = null;
            }
            if (this.#activeFallbackRename?.tab === tab) {
                this.#activeFallbackRename.cancel?.();
            }
            this.#detachPinnedGroupRef(tab);
            const others = (this.renderer.splitMates.get(tab) ?? []).filter(
                (t) => t.isConnected && !t.closing
            );
            if (others.length) {
                const heir = others[0];
                const isOutside = (id) => id && id !== tab.id && !others.some((t) => t.id === id);
                const ownParentId = tab.getAttribute(ATTR.parent);
                const parentId = isOutside(ownParentId)
                    ? ownParentId
                    : (others.map((t) => t.getAttribute(ATTR.parent)).find(isOutside) ?? null);
                const collapsed =
                    tab.hasAttribute(ATTR.collapsed) ||
                    others.some((t) => t.hasAttribute(ATTR.collapsed));
                for (const t of gBrowser.tabs) {
                    if (t.getAttribute(ATTR.parent) === tab.id) {
                        tree.setParent(t, heir);
                    }
                }
                for (const member of others) {
                    tree.setParentId(member, parentId);
                    member.toggleAttribute(ATTR.collapsed, collapsed);
                }
            } else {
                const node = tree.nodeOf(tab);
                const parentId = this.#closingParentIdOf(node, tab);
                const children = this.#directChildrenOfClosing(node, tab);
                const closedIds = this.#closingIdsOf(tab, children);
                if (this.#adoptingOutTabs.has(tab)) {
                    this.#clearWaiter(node);
                    this.#clearWaiter(tab);
                    if (children.length) {
                        this.#pendingAdoptedOutClosures.push({
                            closedIds: new Set(closedIds),
                            fallbackParentId: parentId,
                            children,
                        });
                    }
                    this.scheduleFlush();
                    return;
                }
                const parentWaiter = this.#getActiveWaiterForTab(node, tab, parentId);
                const parentWaiterTargets = parentWaiter?.targets ?? [];
                const parentCustomColor = !parentId
                    ? resolveGroupColorHex(
                          tab.getAttribute?.(ATTR.customTreeColor) ||
                              node?.getAttribute?.(ATTR.customTreeColor) ||
                              ""
                      )
                    : "";
                this.#clearWaiter(node);
                this.#clearWaiter(tab);
                // 展开态关闭父标签时：先让直属存活子标签上提一级保持树不散架，同时登记原父节点等待队列以便撤销关闭时原位重收编
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    const childWaiter = this.#getActiveWaiter(child);
                    const targets = [
                        ...(childWaiter?.targets ?? []),
                        ...closedIds,
                        ...parentWaiterTargets,
                    ];
                    const childId = tree.leadOf(child)?.id ?? null;
                    const prevChildId = i > 0 ? (tree.leadOf(children[i - 1])?.id ?? null) : null;
                    const nextChildId =
                        i + 1 < children.length ? (tree.leadOf(children[i + 1])?.id ?? null) : null;
                    const baseMeta = childWaiter?.meta;
                    const metaOverride = baseMeta
                        ? {
                              ...baseMeta,
                              prevSibId: baseMeta.prevSibId ?? prevChildId,
                              nextSibId: baseMeta.nextSibId ?? nextChildId,
                          }
                        : childId || prevChildId || nextChildId
                          ? { id: childId, prevSibId: prevChildId, nextSibId: nextChildId }
                          : null;
                    tree.setParentId(child, parentId);
                    if (
                        parentCustomColor &&
                        !parentId &&
                        (tree.hasChildren(child) || child.hasAttribute?.(ATTR.virtualGroup))
                    ) {
                        for (const member of [child, ...tree.membersOf(child)]) {
                            member?.setAttribute?.(ATTR.customTreeColor, parentCustomColor);
                        }
                    }
                    this.#deferWaiter(child, targets, metaOverride, parentId);
                }
            }
            this.scheduleFlush();
        }

        #canSelectTab(tab) {
            if (
                !tab?.isConnected ||
                tab.closing ||
                tab.hidden ||
                tab.hasAttribute("zen-empty-tab")
            ) {
                return false;
            }
            return (
                !window.gZenWorkspaces?._shouldChangeToTab ||
                window.gZenWorkspaces._shouldChangeToTab(tab)
            );
        }

        /**
         * 预判某轮关闭后将因“后代全部失去存活节点”而级联自毁的虚拟父标签集合，
         * 供切页顺位决策提前排除即将同批销毁的虚拟父页。
         */
        #collectDoomedVirtualParents(excludeSet, extraClosingTab) {
            const doomed = new Set();
            if (!isOptEnabled("virtualDestroyOnEmpty", true)) {
                return doomed;
            }
            const tree = this.tree;
            // 先单遍收集已承载过子树的虚拟父标签候选，避免存在级联判断时反复全量扫描工作区
            const candidates = [];
            for (const section of tree.sections()) {
                for (const node of section.children) {
                    if (
                        node.hasAttribute(ATTR.virtualGroup) &&
                        !tree.isTransparent(node) &&
                        tree.isNode(node) &&
                        this.#populatedVirtualGroups.has(node) &&
                        !this.#waitingForParent.has(node.id)
                    ) {
                        candidates.push(node);
                    }
                }
            }
            if (!candidates.length) {
                return doomed;
            }
            const simClosing = new Set(excludeSet);
            if (extraClosingTab) {
                simClosing.add(extraClosingTab);
            }
            let changed = true;
            while (changed) {
                changed = false;
                for (const node of candidates) {
                    if (doomed.has(node)) {
                        continue;
                    }
                    const descTabs = tree.tabsOf(tree.descendantsOf(node));
                    const hasSurvivor = descTabs.some((t) => !t.closing && !simClosing.has(t));
                    if (!hasSurvivor) {
                        doomed.add(node);
                        for (const m of tree.membersOf(node)) {
                            simClosing.add(m);
                        }
                        changed = true;
                    }
                }
            }
            return doomed;
        }

        #recordClosedVirtualSnapshot(vTab) {
            if (!vTab?.id || !vTab.hasAttribute?.(ATTR.virtualGroup)) {
                return;
            }
            const serialized = this.store.stateOf(vTab) || this.store.rawSessionValueOf(vTab);
            if (!serialized) {
                return;
            }
            this.#closedVirtualSnapshots.delete(vTab.id);
            this.#closedVirtualSnapshots.set(vTab.id, {
                id: vTab.id,
                serialized,
                workspaceId: vTab.getAttribute?.("zen-workspace-id") || "",
            });
            if (this.#closedVirtualSnapshots.size > MAX_CLOSED_META) {
                const oldestKey = this.#closedVirtualSnapshots.keys().next().value;
                this.#closedVirtualSnapshots.delete(oldestKey);
            }
        }

        /** 清理所有曾接收过子标签、但当前已无任何存活子节点的虚拟分组父标签。 */
        #cleanupEmptyVirtualGroups() {
            if (this.#cleaningVirtualGroups) {
                return;
            }
            const destroyEmpty = isOptEnabled("virtualDestroyOnEmpty", true);
            const tree = this.tree;
            const doomed = [];
            for (const section of tree.sections()) {
                for (const node of section.children) {
                    if (
                        !node.hasAttribute(ATTR.virtualGroup) ||
                        tree.isTransparent(node) ||
                        !tree.isNode(node)
                    ) {
                        continue;
                    }
                    if (tree.hasChildren(node)) {
                        this.#populatedVirtualGroups.add(node);
                        continue;
                    }
                    if (
                        destroyEmpty &&
                        this.#populatedVirtualGroups.has(node) &&
                        !this.#waitingForParent.has(node.id)
                    ) {
                        doomed.push(...tree.membersOf(node));
                    }
                }
            }
            if (!doomed.length) {
                return;
            }
            for (const vTab of doomed) {
                this.#recordClosedVirtualSnapshot(vTab);
            }
            this.#cleaningVirtualGroups = true;
            try {
                gBrowser.removeTabs(doomed, {
                    ttAlreadyExpanded: true,
                    animate: false,
                    closeWindowWithLastTab: false,
                    skipSessionStore: true,
                });
            } finally {
                this.#cleaningVirtualGroups = false;
            }
        }

        #hiddenTreeTabs(excludeSet) {
            const hidden = [];
            for (const node of this.tree.allNodes()) {
                if (this.tree.ancestorsCollapsed(node)) {
                    for (const m of this.tree.membersOf(node)) {
                        if (!excludeSet?.has(m)) {
                            hidden.push(m);
                        }
                    }
                }
            }
            return hidden;
        }

        #shouldPreferMruOnClose() {
            try {
                if (Services.prefs.getBoolPref("browser.tabs.selectMRUOnClose", false)) {
                    return true;
                }
                return Services.prefs.getBoolPref("zen.tabs.select-recently-used-on-close", true);
            } catch (_) {
                return true;
            }
        }

        /**
         * 判断标签页当前是否实际显示在浏览器标签栏可视视口内（未被树/分组折叠隐藏且未滚出滚动区）。
         */
        #isTabInTabBarViewport(tab) {
            const displayTab =
                window.gZenGlanceManager?.getTabOrGlanceParent?.(tab) || tab;
            if (
                !displayTab?.isConnected ||
                displayTab.hidden ||
                displayTab.hasAttribute("zen-empty-tab")
            ) {
                return false;
            }
            const tree = this.tree;
            const node = tree.nodeOf(displayTab);
            if (
                displayTab.hasAttribute?.(ATTR.hidden) ||
                node?.hasAttribute?.(ATTR.hidden) ||
                (tree.isNode(node) && tree.ancestorsCollapsed(node))
            ) {
                return false;
            }
            for (let grp = displayTab.group; grp; grp = grp.group) {
                if (grp.collapsed) {
                    return false;
                }
            }

            const tabRect = displayTab.getBoundingClientRect?.();
            const el =
                tabRect && tabRect.height > 0 && tabRect.width > 0 ? displayTab : node;
            const itemRect =
                el === displayTab ? tabRect : el?.getBoundingClientRect?.();
            if (!itemRect || !(itemRect.height > 0 && itemRect.width > 0)) {
                return false;
            }

            const minVisibleHeight = Math.min(itemRect.height * 0.5, 14);
            const minVisibleWidth = Math.min(itemRect.width * 0.5, 14);
            const checked = new Set();
            const checkBox = (box) => {
                if (!box || !box.isConnected || checked.has(box)) {
                    return true;
                }
                checked.add(box);
                const portRect = box.getBoundingClientRect?.();
                if (!portRect || !(portRect.height > 0 && portRect.width > 0)) {
                    return true;
                }
                const overlapY =
                    Math.min(itemRect.bottom, portRect.bottom) -
                    Math.max(itemRect.top, portRect.top);
                const overlapX =
                    Math.min(itemRect.right, portRect.right) -
                    Math.max(itemRect.left, portRect.left);
                return overlapY >= minVisibleHeight && overlapX >= minVisibleWidth;
            };

            let arrow = el.closest?.("arrowscrollbox");
            while (arrow) {
                if (!checkBox(arrow.scrollbox || arrow)) {
                    return false;
                }
                arrow = arrow.parentElement?.closest?.("arrowscrollbox") || null;
            }

            const tabsWrapper =
                document.getElementById("zen-tabs-wrapper") ||
                window.gZenUIManager?.tabsWrapper;
            if (tabsWrapper?.contains?.(el) && !checkBox(tabsWrapper)) {
                return false;
            }

            const toolbox =
                document.getElementById("navigator-toolbox") ||
                document.getElementById("TabsToolbar");
            if (toolbox?.contains?.(el) && !checkBox(toolbox)) {
                return false;
            }

            for (
                let anc = el.parentElement;
                anc && anc !== toolbox && anc !== document.documentElement;
                anc = anc.parentElement
            ) {
                if (anc.scrollHeight - anc.clientHeight > 1 && !checkBox(anc)) {
                    return false;
                }
            }

            return true;
        }

        /**
         * 直接复用 history.js（TabSelectionHistory）已维护的选中跳转栈，定位“上一个访问的标签页”。
         */
        #findPreviousVisitedTabOnClose(aTab, closingSet) {
            return this.#tabHistory?.getPreviousTab?.(aTab, closingSet) ?? null;
        }

        #findAdjacentVisibleTabOnClose(aTab, excludeSet, hiddenSet) {
            const allTabs = gBrowser.tabs;
            const curIdx = allTabs.indexOf(aTab);
            const isEligible = (t) =>
                t !== aTab &&
                !excludeSet.has(t) &&
                !hiddenSet.has(t) &&
                t.visible &&
                this.#canSelectTab(t);

            if (curIdx >= 0) {
                for (let i = curIdx + 1; i < allTabs.length; i++) {
                    if (isEligible(allTabs[i])) {
                        return allTabs[i];
                    }
                }
                for (let i = curIdx - 1; i >= 0; i--) {
                    if (isEligible(allTabs[i])) {
                        return allTabs[i];
                    }
                }
            } else {
                for (const t of allTabs) {
                    if (isEligible(t)) {
                        return t;
                    }
                }
            }
            return null;
        }

        /**
         * 决策当前选中标签页关闭后的下一焦点标签（_findTabToBlurTo 补丁）：
         * 1) 若关闭后关联虚拟父页将变空级联自毁，先提前纳入排除集；
         * 2) 分屏视图仅关闭单窗格时优先留在同组另一存活窗格；
         * 3) 复用 TabSelectionHistory 定位“上一个访问的标签页”：若其与被关闭标签页关闭前同时显示在标签栏视口内，则优先切回该页；
         * 4) 否则按标签栏视觉顺序切换到下一个可见标签页（若已处末尾则回退至上一个可见标签页，屏蔽折叠隐藏子节点）。
         */
        #resolveCloseSuccessor(aTab, aExcludeTabs, origFind) {
            const tree = this.tree;
            const closingSet = new Set(aExcludeTabs);
            if (window.FirefoxViewHandler?.tab) {
                closingSet.add(window.FirefoxViewHandler.tab);
            }
            for (const t of gBrowser.tabs) {
                if (t.closing) {
                    closingSet.add(t);
                }
            }
            const excludeSet = new Set(closingSet);
            for (const t of window.gZenWorkspaces?.getTabsToExclude?.(aTab) ?? []) {
                excludeSet.add(t);
            }
            for (const doomedNode of this.#collectDoomedVirtualParents(excludeSet, aTab)) {
                for (const m of tree.membersOf(doomedNode)) {
                    closingSet.add(m);
                    excludeSet.add(m);
                }
            }
            closingSet.add(aTab);
            excludeSet.add(aTab);

            // 若已有外部设置的非隐藏后继标签，尊重原有后继逻辑
            const explicit = gBrowser.getSuccessor?.(aTab);
            if (explicit && !excludeSet.has(explicit) && explicit.isConnected && !explicit.closing) {
                const expNode = tree.nodeOf(explicit);
                if (!tree.isNode(expNode) || !tree.ancestorsCollapsed(expNode)) {
                    return origFind.call(gBrowser, aTab, aExcludeTabs);
                }
            }

            // 1. 分屏视图中仅关闭单个窗格时，留在本组另一活着的窗格上
            const node = tree.nodeOf(aTab);
            const mate = tree.membersOf(node).find((m) => !m.closing && !excludeSet.has(m));
            if (mate && this.#canSelectTab(mate)) {
                return mate;
            }

            // 2. 优先切换到上一个访问的标签页（前提：其与被关闭标签页此前同时显示在标签栏可视区域内）
            if (this.#shouldPreferMruOnClose()) {
                const prevVisitedTab = this.#findPreviousVisitedTabOnClose(aTab, closingSet);
                if (
                    prevVisitedTab &&
                    !excludeSet.has(prevVisitedTab) &&
                    !prevVisitedTab.hasAttribute("discarded") &&
                    this.#canSelectTab(prevVisitedTab) &&
                    this.#isTabInTabBarViewport(aTab) &&
                    this.#isTabInTabBarViewport(prevVisitedTab)
                ) {
                    return window.gZenWorkspaces?.findTabToBlur?.(prevVisitedTab) ?? prevVisitedTab;
                }
            }

            // 3. 上一个访问的标签页与被关闭标签页不同屏（或无记录/未开启）时，切换到下一个可见标签页（末尾回退上一个）
            const hidden = this.#hiddenTreeTabs(excludeSet);
            const hiddenSet = new Set(hidden);
            const nextTab = this.#findAdjacentVisibleTabOnClose(aTab, excludeSet, hiddenSet);
            if (nextTab) {
                return window.gZenWorkspaces?.findTabToBlur?.(nextTab) ?? nextTab;
            }

            // 4. 当前工作区已无剩余可见标签时，回退 Zen 原生逻辑并屏蔽折叠隐藏子节点
            return origFind.call(gBrowser, aTab, [...excludeSet, ...hidden]);
        }

        #clearPendingMoves(nodes) {
            for (const n of nodes) {
                this.#pendingMoves.delete(n);
                for (const t of this.tree.tabsOf([n])) {
                    this.#pendingMoves.delete(t);
                }
            }
        }

        #orderRestoreNodes(nodes, adoptBatches) {
            const domSorted = [...nodes].sort((a, b) =>
                a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
            );
            const domRank = new Map(domSorted.map((n, i) => [n, i]));
            const sortKeys = new Map(domSorted.map((n, i) => [n, i]));
            for (const batch of adoptBatches) {
                if (batch.length <= 1) {
                    continue;
                }
                const baseRank = Math.min(...batch.map((n) => domRank.get(n) ?? 0));
                for (let i = 0; i < batch.length; i++) {
                    sortKeys.set(batch[i], baseRank + (i + 1) / (batch.length + 2));
                }
            }
            const seenSet = new Set(nodes);
            const ordered = [];
            const visited = new Set();
            const visit = (node, depth = 0) => {
                if (visited.has(node) || depth > MAX_DEPTH_WALK) {
                    return;
                }
                const parent = this.tree.parentOf(node);
                if (parent && seenSet.has(parent)) {
                    visit(parent, depth + 1);
                }
                visited.add(node);
                ordered.push(node);
            };
            [...nodes]
                .sort((a, b) => (sortKeys.get(a) ?? 0) - (sortKeys.get(b) ?? 0))
                .forEach((n) => visit(n));
            return ordered;
        }

        /**
         * 当恢复的子标签所指向的已关闭祖先中包含“因变空自动销毁”或“随整棵树关闭但用户单独从历史恢复子页”的虚拟分支时，
         * 按从外层根虚拟分支到内层子虚拟分支的顺序原地重建/唤醒，确保子标签恢复后不丢失原虚拟分支归属。
         */
        #tryReviveClosedVirtualAncestors(missingIds, anchorNode, section, reconciledNodeSet = null) {
            if (this.#revivingVirtualAncestors || !Array.isArray(missingIds) || !missingIds.length) {
                return [];
            }
            const tree = this.tree;
            const anchorTab = tree.leadOf(anchorNode);
            if (!anchorTab || !section) {
                return [];
            }
            const targetWs =
                anchorTab.getAttribute?.("zen-workspace-id") ||
                section.getAttribute?.("zen-workspace-id") ||
                "";

            const parseVirtualExtState = (raw) => {
                if (!raw || typeof raw !== "string") {
                    return null;
                }
                try {
                    const parsed = JSON.parse(raw);
                    return parsed?.virtual && typeof parsed.id === "string" && parsed.id
                        ? parsed
                        : null;
                } catch (_) {
                    return null;
                }
            };

            const findClosedSessionVirtualEntry = (wantId) => {
                try {
                    const closedTabs = SessionStore?.getClosedTabDataForWindow?.(window) || [];
                    for (let i = 0; i < closedTabs.length; i++) {
                        const entry = closedTabs[i];
                        const st = entry?.state;
                        const ext = st?.extData;
                        const raw = ext?.[STORE_KEY] || ext?.[TAB_DEPOSIT_TREE_KEY] || "";
                        const parsed = parseVirtualExtState(raw);
                        if (!parsed || parsed.id !== wantId) {
                            continue;
                        }
                        if (targetWs && st?.zenWorkspace && st.zenWorkspace !== targetWs) {
                            continue;
                        }
                        return { entry, index: i, parsed, serialized: raw };
                    }
                } catch (_) {}
                return null;
            };

            const plan = [];
            const plannedIds = new Set();
            const collectChain = (wantId, depth = 0) => {
                if (!wantId || plannedIds.has(wantId) || depth > MAX_DEPTH_WALK) {
                    return;
                }
                const liveEl = document.getElementById(wantId);
                if (liveEl && !liveEl.closing) {
                    return;
                }
                const snap = this.#closedVirtualSnapshots.get(wantId);
                if (snap && (!targetWs || !snap.workspaceId || snap.workspaceId === targetWs)) {
                    const parsed = parseVirtualExtState(snap.serialized);
                    if (parsed) {
                        plannedIds.add(wantId);
                        if (parsed.parent) {
                            collectChain(parsed.parent, depth + 1);
                        }
                        plan.push({ kind: "snapshot", id: wantId, snap, parsed });
                        return;
                    }
                }
                const closedHit = findClosedSessionVirtualEntry(wantId);
                if (closedHit) {
                    plannedIds.add(wantId);
                    if (closedHit.parsed.parent) {
                        collectChain(closedHit.parsed.parent, depth + 1);
                    }
                    plan.push({ kind: "session", id: wantId, closedHit, parsed: closedHit.parsed });
                }
            };

            for (const missingId of missingIds) {
                collectChain(missingId, 0);
            }
            if (!plan.length) {
                return [];
            }

            const revivedNodes = [];
            const prevSelected = gBrowser.selectedTab;
            let restoreSelectionNeeded = false;
            this.#revivingVirtualAncestors = true;
            try {
                for (const item of plan) {
                    const alreadyAlive = document.getElementById(item.id);
                    if (alreadyAlive && !alreadyAlive.closing) {
                        continue;
                    }
                    let vTab = null;
                    if (item.kind === "snapshot") {
                        this.#closedVirtualSnapshots.delete(item.id);
                        this.#creatingVirtualGroup = true;
                        try {
                            vTab = gBrowser.addTrustedTab("about:blank", {
                                inBackground: true,
                                createLazyBrowser: false,
                                noInitialLabel: true,
                                skipAnimation: true,
                                skipBackgroundNotify: true,
                                skipRoute: true,
                                bulkOrderedOpen: true,
                                relatedToCurrent: false,
                                tabIndex: anchorTab.index,
                                userContextId: anchorTab.userContextId ?? 0,
                            });
                        } catch (_) {
                            vTab = null;
                        } finally {
                            this.#creatingVirtualGroup = false;
                        }
                        if (!vTab || !vTab.isConnected || vTab.closing) {
                            continue;
                        }
                        if (targetWs && vTab.getAttribute("zen-workspace-id") !== targetWs) {
                            vTab.setAttribute("zen-workspace-id", targetWs);
                        }
                        if (anchorTab.hidden && !vTab.hidden) {
                            vTab.hidden = true;
                        }
                        vTab.setAttribute(ATTR.entering, "");
                        if (vTab.parentElement !== section || tree.nextNode(vTab) !== anchorNode) {
                            tree.moveNodesBefore([vTab], anchorNode);
                        }
                        try {
                            SessionStore?.setCustomTabValue?.(vTab, STORE_KEY, item.snap.serialized);
                        } catch (_) {}
                        this.store.restore(vTab);
                    } else if (item.kind === "session") {
                        const hit = findClosedSessionVirtualEntry(item.id);
                        if (!hit) {
                            continue;
                        }
                        try {
                            if (
                                hit.entry?.closedId != null &&
                                typeof SessionStore?.undoCloseById === "function"
                            ) {
                                vTab = SessionStore.undoCloseById(hit.entry.closedId, true, window);
                            } else if (typeof SessionStore?.undoCloseTab === "function") {
                                vTab = SessionStore.undoCloseTab(window, hit.index);
                            }
                        } catch (_) {
                            vTab = null;
                        }
                        if (!vTab || !vTab.isConnected || vTab.closing) {
                            continue;
                        }
                        this.#pendingOpens.delete(vTab);
                        this.#pendingRestores.delete(vTab);
                        this.#explicitMovedNodes.delete(vTab);
                        this.#pendingMoves.delete(vTab);
                        if (gBrowser.selectedTab === vTab && prevSelected && prevSelected !== vTab) {
                            restoreSelectionNeeded = true;
                        }
                        this.store.restore(vTab);
                        if (vTab.parentElement !== section || tree.nextNode(vTab) !== anchorNode) {
                            tree.moveNodesBefore([vTab], anchorNode);
                        }
                    }

                    const vNode = vTab ? tree.nodeOf(vTab) : null;
                    if (!vNode || !tree.isNode(vNode) || vNode.parentElement !== section) {
                        continue;
                    }
                    if (item.parsed.parent) {
                        const pEl = document.getElementById(item.parsed.parent);
                        const pNode =
                            pEl && !pEl.closing && gBrowser.isTab(pEl) ? tree.nodeOf(pEl) : null;
                        if (pNode && tree.isNode(pNode) && pNode.parentElement === section) {
                            tree.setParent(vNode, pNode);
                            this.#populatedVirtualGroups.add(pNode);
                        } else {
                            tree.setParentId(vNode, null);
                        }
                    } else {
                        tree.setParentId(vNode, null);
                    }
                    if (item.parsed.virtualOpener) {
                        const opener = document.getElementById(item.parsed.virtualOpener);
                        if (opener && !opener.closing && (opener.pinned || opener.hasAttribute?.("zen-essential"))) {
                            const rec = this.#getPinnedGroupRecord(opener, section);
                            if (!rec.groupTab) {
                                rec.groupTab = vTab;
                            }
                        }
                    }
                    this.#populatedVirtualGroups.add(vNode);
                    this.#ensureVirtualTabForceLoaded(vTab);
                    this.#ensureVirtualTabVisuals(vTab, true);
                    this.#clearPendingMoves([vNode]);
                    reconciledNodeSet?.add(vNode);
                    revivedNodes.push(vNode);
                }
                if (
                    restoreSelectionNeeded &&
                    prevSelected?.isConnected &&
                    !prevSelected.closing
                ) {
                    try {
                        gBrowser.selectedTab = prevSelected;
                    } catch (_) {}
                }
            } finally {
                this.#revivingVirtualAncestors = false;
            }
            return revivedNodes;
        }

        /**
         * 协调本轮恢复标签（及认领到的等待子标签）：
         * 优先按由近及远选择存活祖先并建立兜底挂载，同时保留缺失更近祖先后的二次优先回迁队列，
         * 并在需要时纠正 DOM 插入顺序或触发折叠祖先提示动画。
         */
        #reconcileRestored(
            restores,
            relocatedTails,
            restoredFromOpen = new Set(),
            dupOriginals = null,
            reconciledNodeSet = null
        ) {
            if (!restores.length) {
                return false;
            }
            const tree = this.tree;
            const nodes = [];
            const seen = new Set();
            for (const tab of restores) {
                if (!tab.isConnected || tab.closing || !tree.isNode(tab)) {
                    continue;
                }
                const node = tree.nodeOf(tab);
                if (!seen.has(node)) {
                    seen.add(node);
                    nodes.push(node);
                }
            }
            if (!nodes.length) {
                return false;
            }

            // 父节点恢复后，认领更早恢复但当时找不到父节点的等待子标签（如扩展按从旧到新顺序批量恢复）
            const adoptBatches = [];
            const adoptQueue = [...nodes];
            while (adoptQueue.length) {
                const node = adoptQueue.shift();
                for (const member of tree.membersOf(node)) {
                    if (!member.id) {
                        continue;
                    }
                    const adopted = this.#adoptWaitingChildren(member.id, node);
                    if (!adopted.length) {
                        continue;
                    }
                    adoptBatches.push(adopted);
                    for (const childNode of adopted) {
                        if (!seen.has(childNode)) {
                            seen.add(childNode);
                            nodes.push(childNode);
                            adoptQueue.push(childNode);
                        }
                    }
                }
            }

            const ordered = this.#orderRestoreNodes(nodes, adoptBatches);
            const selectedNode = gBrowser.selectedTab ? tree.nodeOf(gBrowser.selectedTab) : null;
            let collapsedAdopted = false;

            for (let idx = 0; idx < ordered.length; idx++) {
                const node = ordered[idx];
                reconciledNodeSet?.add(node);
                const section = node.parentElement;
                const parentId = tree.parentIdOf(node);
                const leadId = tree.leadOf(node)?.id ?? null;
                const existingWaiter = this.#waiterEntry.get(node);
                const waiterActive =
                    !!existingWaiter &&
                    (parentId ?? null) === (existingWaiter.attachedId ?? null);

                // 按优先级从近到远汇总候选祖先 ID：活跃/持久化的更近等待祖先 > 直接 parentId > 持久化长辈名单
                const ancestors = [];
                const seenAnc = new Set();
                const ownIds = new Set(tree.membersOf(node).map((m) => m.id).filter(Boolean));
                const pushAnc = (id) => {
                    if (id && typeof id === "string" && !seenAnc.has(id) && !ownIds.has(id)) {
                        seenAnc.add(id);
                        ancestors.push(id);
                    }
                };
                if (waiterActive) {
                    for (const id of existingWaiter.targets) {
                        pushAnc(id);
                    }
                }
                for (const m of tree.membersOf(node)) {
                    for (const w of this.store.waitingOf(m)) {
                        pushAnc(w);
                    }
                }
                pushAnc(parentId);
                for (const m of tree.membersOf(node)) {
                    for (const a of this.store.ancestorsOf(m)) {
                        pushAnc(a);
                    }
                }
                const closedAncestors = leadId ? this.#closedMeta.get(leadId)?.ancestors : null;
                if (closedAncestors?.length) {
                    for (const a of closedAncestors) {
                        pushAnc(a);
                    }
                }

                if (!section || !ancestors.length) {
                    this.#clearWaiter(node);
                    if (leadId) {
                        this.#deleteClosedMeta(leadId);
                    }
                    if (section) {
                        this.#relocateOutOfTree(tree.leadOf(node) ?? node, relocatedTails);
                    }
                    this.#clearPendingMoves(tree.subtreeOf(node));
                    continue;
                }

                const closerMissingIds = [];
                let chosen = null;
                const resolveChosenAncestor = () => {
                    closerMissingIds.length = 0;
                    chosen = null;
                    for (let k = 0; k < ancestors.length; k++) {
                        const candId = ancestors[k];
                        const candTab = document.getElementById(candId);
                        if (!candTab || candTab.closing) {
                            closerMissingIds.push(candId);
                            continue;
                        }
                        const candNode = gBrowser.isTab(candTab) ? tree.nodeOf(candTab) : null;
                        if (
                            candNode &&
                            tree.isNode(candNode) &&
                            candNode.parentElement === section &&
                            candNode !== node &&
                            !tree.isAncestor(node, candNode)
                        ) {
                            chosen = { id: candId, parent: candNode };
                            break;
                        }
                    }
                };
                resolveChosenAncestor();
                if (closerMissingIds.length) {
                    const revived = this.#tryReviveClosedVirtualAncestors(
                        closerMissingIds,
                        node,
                        section,
                        reconciledNodeSet
                    );
                    if (revived.length) {
                        resolveChosenAncestor();
                    }
                }

                if (!chosen) {
                    const capturedMeta =
                        (waiterActive ? existingWaiter.meta : null) ??
                        (leadId ? (this.#closedMeta.get(leadId) ?? null) : null);
                    if (closerMissingIds.length) {
                        // 声明祖先目前全部尚未打开：按由近及远顺序加入待认领队列并暂置顶层
                        this.#deferWaiter(node, closerMissingIds, capturedMeta, null);
                    } else {
                        // 所有候选祖先均为跨工作区或非法指向：永久清理失效绑定
                        this.#clearWaiter(node);
                    }
                    if (leadId) {
                        this.#deleteClosedMeta(leadId);
                    }
                    tree.setParentId(node, null);
                    this.#relocateOutOfTree(tree.leadOf(node) ?? node, relocatedTails);
                    this.#clearPendingMoves(tree.subtreeOf(node));
                    continue;
                }

                const parent = chosen.parent;
                if (tree.parentOf(node) !== parent || tree.parentIdOf(node) !== chosen.id) {
                    tree.setParent(node, parent);
                }
                if (parent.hasAttribute?.(ATTR.virtualGroup)) {
                    this.#populatedVirtualGroups.add(parent);
                }
                const capturedMeta =
                    (waiterActive ? existingWaiter.meta : null) ??
                    (leadId ? (this.#closedMeta.get(leadId) ?? null) : null);
                if (closerMissingIds.length) {
                    // 直属父标签缺席时先挂载到存活祖辈兜底，同时保留更近缺失祖先恢复后的优先回迁机会
                    this.#deferWaiter(node, closerMissingIds, capturedMeta, chosen.id);
                } else {
                    this.#clearWaiter(node);
                }
                if (leadId) {
                    this.#deleteClosedMeta(leadId);
                }

                const laterSubtrees = new Set();
                for (let j = idx + 1; j < ordered.length; j++) {
                    if (tree.parentOf(ordered[j]) === parent) {
                        for (const s of tree.subtreeOf(ordered[j])) {
                            laterSubtrees.add(s);
                        }
                    }
                }
                const outOfSiblingOrder = [...laterSubtrees].some(
                    (later) => later.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
                );

                const subtree = tree.subtreeOf(node);
                const exclude = new Set([...subtree, ...laterSubtrees]);
                const origTab = dupOriginals?.get(node);
                const origNode =
                    origTab && origTab.isConnected && !origTab.closing
                        ? tree.nodeOf(origTab)
                        : null;
                const dupTarget =
                    origNode &&
                    origNode !== node &&
                    tree.isNode(origNode) &&
                    origNode.parentElement === section &&
                    tree.parentOf(origNode) === parent
                        ? origNode
                        : null;
                let hasSiblingHint = false;
                const resolveSiblingAnchor = () => {
                    if (capturedMeta?.prevSibId) {
                        const prevEl = document.getElementById(capturedMeta.prevSibId);
                        const prevNode =
                            prevEl && !prevEl.closing && gBrowser.isTab(prevEl)
                                ? tree.nodeOf(prevEl)
                                : null;
                        if (
                            prevNode &&
                            !exclude.has(prevNode) &&
                            tree.isNode(prevNode) &&
                            prevNode.parentElement === section &&
                            tree.parentOf(prevNode) === parent
                        ) {
                            hasSiblingHint = true;
                            return tree.contiguousTailOf(prevNode, exclude);
                        }
                    }
                    if (capturedMeta?.nextSibId) {
                        const nextEl = document.getElementById(capturedMeta.nextSibId);
                        const nextNode =
                            nextEl && !nextEl.closing && gBrowser.isTab(nextEl)
                                ? tree.nodeOf(nextEl)
                                : null;
                        if (
                            nextNode &&
                            !exclude.has(nextNode) &&
                            tree.isNode(nextNode) &&
                            nextNode.parentElement === section &&
                            tree.parentOf(nextNode) === parent
                        ) {
                            hasSiblingHint = true;
                            let beforeNext = tree.previousNode(nextNode);
                            while (beforeNext && exclude.has(beforeNext)) {
                                beforeNext = tree.previousNode(beforeNext);
                            }
                            if (
                                beforeNext &&
                                (beforeNext === parent || tree.isAncestor(parent, beforeNext))
                            ) {
                                return beforeNext;
                            }
                            return parent;
                        }
                    }
                    return tree.contiguousTailOf(parent, exclude);
                };
                const anchor = dupTarget
                    ? tree.contiguousTailOf(dupTarget, exclude)
                    : resolveSiblingAnchor();
                const needsMove =
                    dupTarget || hasSiblingHint
                        ? tree.nextNode(anchor) !== node
                        : outOfSiblingOrder || !this.#hasValidRestoredSlot(node, parent);
                if (needsMove) {
                    const descs = subtree.slice(1);
                    const descsContiguous = descs.every(
                        (d, k) => tree.nextNode(k ? descs[k - 1] : node) === d
                    );
                    if (tree.nextNode(anchor) !== node || !descsContiguous) {
                        tree.moveNodesAfter(tree.tabsOf(subtree), anchor);
                    }
                }
                this.#clearPendingMoves(subtree);

                const wasHidden = tree.isCollapsed(parent) || tree.ancestorsCollapsed(parent);
                if (wasHidden) {
                    if (
                        selectedNode &&
                        (selectedNode === node || tree.isAncestor(node, selectedNode))
                    ) {
                        this.#expandAncestorChain(parent);
                    } else if (restoredFromOpen.has(tree.leadOf(node))) {
                        this.#pendingFlashes.add(tree.highestCollapsedAncestor(parent) ?? parent);
                    } else if (!node.hasAttribute(ATTR.hidden)) {
                        collapsedAdopted = true;
                    }
                }
            }
            return collapsedAdopted;
        }

        /** 检查恢复节点及其后代是否已按前序紧邻落在原父节点连续子树内且未劈开其他子枝。 */
        #hasValidRestoredSlot(node, parent) {
            const tree = this.tree;
            if (parent.parentElement !== node.parentElement) {
                return false;
            }
            if (!(parent.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) {
                return false;
            }
            for (let el = tree.nextNode(parent); el && el !== node; el = tree.nextNode(el)) {
                if (!tree.isAncestor(parent, el)) {
                    return false;
                }
            }
            let cursor = node;
            for (const desc of tree.descendantsOf(node)) {
                if (tree.nextNode(cursor) !== desc) {
                    return false;
                }
                cursor = desc;
            }
            const next = tree.nextNode(cursor);
            if (!next) {
                return true;
            }
            return tree.parentOf(next) === parent || !tree.isAncestor(parent, next);
        }

        #syncMovedSubtree(node) {
            const tree = this.tree;
            if (!tree.isNode(node)) {
                return;
            }
            this.#clearWaiter(node);
            const descendants = tree.descendantsOf(node);
            if (!descendants.length) {
                return;
            }
            if (descendants.some((d) => d.parentElement !== node.parentElement)) {
                tree.promoteChildren(node);
                tree.setCollapsedAttr(node, false);
                return;
            }
            const inPlace = descendants.every(
                (d, i) => tree.nextNode(i ? descendants[i - 1] : node) === d
            );
            if (!inPlace) {
                tree.moveNodesAfter(descendants, node);
            }
        }

        #reconcileMovedParent(node) {
            const tree = this.tree;
            if (!tree.isNode(node) || this.dnd.intent?.nodes.has(node)) {
                return;
            }
            const last = tree.lastDescendantOf(node);
            const next = tree.nextNode(last);
            const nextParent = next ? tree.parentOf(next) : null;
            const oldParent = tree.parentOf(node);
            let newParent = nextParent;
            if (oldParent && tree.isInsideSubtree(node, oldParent)) {
                newParent =
                    nextParent && tree.isAncestor(oldParent, nextParent) ? nextParent : oldParent;
            }
            if (
                newParent !== oldParent ||
                (!newParent && tree.parentIdOf(node)) ||
                !gBrowser.isTab(node)
            ) {
                tree.setParent(node, newParent);
            }
        }

        #isMirroredChange() {
            const active = Services.focus.activeWindow;
            return !!active && active !== window && !!active.gTabsTree;
        }

        /** 以原生背景和标题为边界，同时保留其中的原生按钮行为。 */
        #expandedTwistyTab(event) {
            const target = event.target;
            const tab = target.closest?.(`.tabbrowser-tab[${ATTR.twisty}]`);
            if (
                !tab ||
                document.documentElement.hasAttribute("zen-renaming-tab") ||
                target.closest?.(".tab-audio-button, .tab-reset-pin-button, .tab-note-icon, button, moz-button, input")
            ) {
                return null;
            }
            const background = tab.querySelector(":scope > .tab-stack > .tab-background");
            if (!background) {
                return null;
            }
            const utils = window.windowUtils;
            const rect = utils.getBoundsWithoutFlushing(background);
            const { clientX, clientY } = event;
            if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
                return null;
            }
            const label = tab.querySelector(".tab-label-container");
            const labelRect = label && utils.getBoundsWithoutFlushing(label);
            if (!labelRect?.width) {
                return target.closest?.(".tab-icon-stack") ? tab : null;
            }
            const beforeLabel = getComputedStyle(tab).direction === "rtl"
                ? clientX >= labelRect.right
                : clientX < labelRect.left;
            return beforeLabel ? tab : null;
        }

        /**
         * 折叠侧栏模式下按几何坐标穿透滚动容器透明 overlay 滚动条轨道（<slider>/<thumb>），
         * 精确命中标签右下角 .tt-count 角标与所属标签页，保证 360° 任意角度进入均可触发箭头与点击切换。
         */
        #collapsedPointHit(clientX, clientY, target) {
            const directCount = target?.closest?.(".tt-count");
            if (directCount) {
                const countTab = directCount.closest?.(`.tabbrowser-tab[${ATTR.twisty}]`) || null;
                if (countTab && !countTab.closing && gBrowser.tabContainer?.contains(countTab)) {
                    return { tab: countTab, countTab, directCount: true };
                }
            }
            if (
                document.documentElement?.hasAttribute("zen-renaming-tab") ||
                gBrowser?.tabContainer?.hasAttribute("movingtab") ||
                target?.closest?.(".tab-close-button, .tab-reset-button, .tab-reset-pin-button")
            ) {
                return {
                    tab: target?.closest?.(".tabbrowser-tab") || null,
                    countTab: null,
                    directCount: false,
                };
            }
            if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || !gBrowser?.tabContainer) {
                return {
                    tab: target?.closest?.(".tabbrowser-tab") || null,
                    countTab: null,
                    directCount: false,
                };
            }
            const utils = window.windowUtils;
            const containerRect = utils.getBoundsWithoutFlushing(gBrowser.tabContainer);
            if (
                !containerRect.width ||
                !containerRect.height ||
                clientX < containerRect.left - 4 ||
                clientX > containerRect.right + 4 ||
                clientY < containerRect.top - 4 ||
                clientY > containerRect.bottom + 4
            ) {
                return { tab: null, countTab: null, directCount: false };
            }
            let hoveredTab = null;
            for (const t of gBrowser.tabs) {
                if (
                    !t ||
                    t.closing ||
                    t.hidden ||
                    t.hasAttribute(ATTR.hidden) ||
                    t.hasAttribute("zen-essential")
                ) {
                    continue;
                }
                const tr = utils.getBoundsWithoutFlushing(t);
                if (!tr.width || !tr.height || clientY < tr.top - 3 || clientY > tr.bottom + 4) {
                    continue;
                }
                if (t.hasAttribute(ATTR.twisty)) {
                    const badge =
                        t.querySelector(":scope > .tab-stack > .tab-content > .tt-count") ||
                        t.querySelector(".tt-count");
                    const br = badge ? utils.getBoundsWithoutFlushing(badge) : null;
                    let bLeft = 0;
                    let bTop = 0;
                    let bRight = 0;
                    let bBottom = 0;
                    let hasBox = false;
                    if (br && br.width > 0 && br.height > 0) {
                        bLeft = br.left;
                        bTop = br.top;
                        bRight = br.right;
                        bBottom = br.bottom;
                        hasBox = true;
                    } else if (t.getAttribute(ATTR.twisty) === "open") {
                        const isRtl = getComputedStyle(t).direction === "rtl";
                        bLeft = isRtl ? tr.left - 2 : tr.right - 13;
                        bRight = bLeft + 15;
                        bTop = tr.bottom - 14;
                        bBottom = tr.bottom + 1;
                        hasBox = true;
                    }
                    if (hasBox) {
                        const pad = 1.5;
                        if (
                            clientX >= bLeft - pad &&
                            clientX <= bRight + pad &&
                            clientY >= bTop - pad &&
                            clientY <= bBottom + pad
                        ) {
                            return { tab: t, countTab: t, directCount: false };
                        }
                    }
                }
                if (
                    !hoveredTab &&
                    clientX >= tr.left - 2 &&
                    clientX <= tr.right + 2 &&
                    clientY >= tr.top &&
                    clientY < tr.bottom
                ) {
                    hoveredTab = t;
                }
            }
            const domTab = target?.closest?.(".tabbrowser-tab");
            return {
                tab: domTab && gBrowser.tabContainer.contains(domTab) ? domTab : hoveredTab,
                countTab: null,
                directCount: false,
            };
        }

        #setTwistyHover(tab) {
            const collapsedCountActive = Boolean(tab && !isSidebarExpanded());
            if (
                document.documentElement?.hasAttribute("tt-collapsed-count-hover") !==
                collapsedCountActive
            ) {
                document.documentElement?.toggleAttribute(
                    "tt-collapsed-count-hover",
                    collapsedCountActive
                );
            }
            if (tab === this.#twistyHoverTab && (!tab || tab.hasAttribute("tt-twisty-hover"))) {
                return;
            }
            this.#twistyHoverTab?.removeAttribute("tt-twisty-hover");
            this.#twistyHoverTab = tab;
            tab?.setAttribute("tt-twisty-hover", "");
        }

        #setCollapsedTabHover(tab) {
            const next = !isSidebarExpanded() ? tab : null;
            if (
                next === this.#collapsedTabHoverEl &&
                (!next || next.hasAttribute("tt-collapsed-tab-hover"))
            ) {
                return;
            }
            this.#collapsedTabHoverEl?.removeAttribute("tt-collapsed-tab-hover");
            this.#collapsedTabHoverEl = next;
            next?.setAttribute("tt-collapsed-tab-hover", "");
        }

        #setHoverExpandTarget(node) {
            if (!isOptEnabled("hoverAutoExpand", false) || isOptEnabled("hoverPreview", true)) {
                clearTimeout(this.#hoverExpandTimer);
                this.#hoverExpandTimer = null;
                this.#hoverExpandTarget = null;
                return;
            }
            if (node === this.#hoverExpandTarget) {
                return;
            }
            clearTimeout(this.#hoverExpandTimer);
            this.#hoverExpandTimer = null;
            this.#hoverExpandTarget = node;
            const tree = this.tree;
            if (!tree.isCollapsed(node) || !node.hasAttribute(ATTR.hasChildren)) {
                return;
            }
            this.#hoverExpandTimer = setTimeout(() => {
                this.#hoverExpandTimer = null;
                if (
                    isOptEnabled("hoverAutoExpand", false) &&
                    !isOptEnabled("hoverPreview", true) &&
                    tree.isNode(node) &&
                    (node.matches(":hover") ||
                        node.hasAttribute?.("tt-collapsed-tab-hover") ||
                        tree.leadOf(node)?.hasAttribute?.("tt-collapsed-tab-hover")) &&
                    tree.isCollapsed(node) &&
                    node.hasAttribute(ATTR.hasChildren) &&
                    !node.hasAttribute(ATTR.hidden)
                ) {
                    tree.hoverExpanded.add(node);
                    this.rebuild(true);
                }
            }, TAB_HOVER_EXPAND_DELAY_MS);
        }

        #isCollapsedBranchForPreview(node) {
            const tree = this.tree;
            const tab = node ? tree.leadOf(node) : null;
            return Boolean(
                !this.#stopped &&
                tab &&
                !tab.closing &&
                tree.isNode(node) &&
                tree.isCollapsed(node) &&
                node.hasAttribute(ATTR.hasChildren) &&
                !node.hasAttribute(ATTR.hidden)
            );
        }

        #shouldSuppressNativeTabPreview(tab) {
            if (
                this.#stopped ||
                !tab ||
                !isOptEnabled("hoverPreview", true) ||
                document.documentElement?.hasAttribute?.("tt-nav-open") ||
                document.documentElement?.hasAttribute?.("zen-renaming-tab")
            ) {
                return false;
            }
            const node = this.nodeOf(tab);
            return this.#isCollapsedBranchForPreview(node);
        }

        #isPointerInSidebarPreviewBridge(event, anchorTab) {
            const root = this.#hoverPreviewRootEl;
            if (!root || root.hidden || !anchorTab?.isConnected) {
                return false;
            }
            const { clientX, clientY } = event || {};
            if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
                return false;
            }
            const tabRect = anchorTab.getBoundingClientRect();
            const previewRect = root.getBoundingClientRect();
            if (!tabRect.width || !tabRect.height || !previewRect.width || !previewRect.height) {
                return false;
            }
            if (clientY < tabRect.top - 1 || clientY > tabRect.bottom + 1) {
                return false;
            }
            if (root.dataset.previewSide === "left") {
                const gapLeft = Math.min(tabRect.left, previewRect.right);
                const gapRight = Math.max(tabRect.left, previewRect.right);
                return gapRight - gapLeft <= 20 && clientX >= gapLeft - 1 && clientX <= tabRect.left + 1;
            }
            const gapLeft = Math.min(tabRect.right, previewRect.left);
            const gapRight = Math.max(tabRect.right, previewRect.left);
            return gapRight - gapLeft <= 20 && clientX >= tabRect.right - 1 && clientX <= gapRight + 1;
        }

        #detachSidebarPreviewTracking() {
            const cleanup = this.#hoverPreviewTrackingCleanup;
            if (cleanup) {
                this.#hoverPreviewTrackingCleanup = null;
                cleanup();
            }
        }

        #attachSidebarPreviewTracking() {
            if (this.#hoverPreviewTrackingCleanup) {
                return;
            }
            const sysCapture = { capture: true, mozSystemGroup: true };
            const onSystemPointer = (ev) => {
                if (this.#stopped || !this.#hoverPreviewRootEl || this.#hoverPreviewRootEl.hidden) {
                    this.#detachSidebarPreviewTracking();
                    return;
                }
                const tabMenu = document.getElementById("tabContextMenu");
                if (tabMenu?.state === "open" || tabMenu?.state === "showing") {
                    return;
                }
                const sourceView = ev.target?.ownerDocument?.defaultView;
                const sameWin = !sourceView || sourceView === window;
                let clientX = ev.clientX;
                let clientY = ev.clientY;
                if (!sameWin) {
                    const scale = (sourceView.devicePixelRatio || 1) / (window.devicePixelRatio || 1);
                    clientX = ev.screenX * scale - window.mozInnerScreenX;
                    clientY = ev.screenY * scale - window.mozInnerScreenY;
                }
                if (sameWin && this.#hoverPreviewRootEl.contains(ev.target)) {
                    this.#clearHoverPreviewTimers();
                    return;
                }
                const anchorTab = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                const overAnchorViaGeom =
                    sameWin &&
                    !isSidebarExpanded() &&
                    anchorTab &&
                    this.#collapsedPointHit(clientX, clientY, ev.target).tab === anchorTab;
                if ((sameWin && anchorTab?.contains?.(ev.target)) || overAnchorViaGeom) {
                    if (ev.target?.closest?.(".tab-close-button, .tab-reset-button, .tab-reset-pin-button")) {
                        this.#hideSidebarTreePreview({ immediate: true });
                    } else {
                        this.#clearHoverPreviewTimers();
                    }
                    return;
                }
                if (this.#isPointerInSidebarPreviewBridge({ clientX, clientY }, anchorTab)) {
                    this.#scheduleHideSidebarPreview(65);
                    return;
                }
                this.#hideSidebarTreePreview({ immediate: true });
            };
            const onDragStart = () => this.#hideSidebarTreePreview({ immediate: true });
            const onKeyDown = (ev) => {
                if (ev.key === "Escape") {
                    this.#hideSidebarTreePreview({ immediate: true });
                }
            };
            const tabMenu = document.getElementById("tabContextMenu");
            const onContextHidden = (ev) => {
                if (ev.target !== tabMenu || this.#stopped || !this.#hoverPreviewRootEl || this.#hoverPreviewRootEl.hidden) {
                    return;
                }
                const anchorTab = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                if (!this.#hoverPreviewRootEl.matches?.(":hover") && !anchorTab?.matches?.(":hover")) {
                    this.#hideSidebarTreePreview({ immediate: true });
                }
            };
            window.addEventListener("mousemove", onSystemPointer, sysCapture);
            window.addEventListener("mouseover", onSystemPointer, sysCapture);
            window.addEventListener("keydown", onKeyDown, true);
            gBrowser.tabContainer?.addEventListener?.("dragstart", onDragStart, true);
            tabMenu?.addEventListener?.("popuphidden", onContextHidden);
            this.#hoverPreviewTrackingCleanup = () => {
                window.removeEventListener("mousemove", onSystemPointer, sysCapture);
                window.removeEventListener("mouseover", onSystemPointer, sysCapture);
                window.removeEventListener("keydown", onKeyDown, true);
                gBrowser.tabContainer?.removeEventListener?.("dragstart", onDragStart, true);
                tabMenu?.removeEventListener?.("popuphidden", onContextHidden);
            };
        }

        #clearHoverPreviewTimers() {
            clearTimeout(this.#hoverPreviewTimer);
            this.#hoverPreviewTimer = null;
            clearTimeout(this.#hoverPreviewHideTimer);
            this.#hoverPreviewHideTimer = null;
        }

        #hideSidebarTreePreview({ immediate = false } = {}) {
            clearTimeout(this.#hoverPreviewTimer);
            this.#hoverPreviewTimer = null;
            this.#hoverPreviewTarget = null;
            if (immediate) {
                clearTimeout(this.#hoverPreviewHideTimer);
                this.#hoverPreviewHideTimer = null;
                this.#detachSidebarPreviewTracking();
                if (this.#hoverPreviewRootEl) {
                    this.#hoverPreviewRootEl.hidden = true;
                    this.#hoverPreviewScrollEl?.replaceChildren?.();
                }
                this.#hoverPreviewAnchorNode = null;
                this.#hoverPreviewTargets = new WeakMap();
            } else {
                this.#scheduleHideSidebarPreview(65);
            }
        }

        #scheduleHideSidebarPreview(delayMs = 65) {
            if (!this.#hoverPreviewRootEl || this.#hoverPreviewRootEl.hidden) {
                return;
            }
            clearTimeout(this.#hoverPreviewHideTimer);
            this.#hoverPreviewHideTimer = setTimeout(() => {
                this.#hoverPreviewHideTimer = null;
                if (this.#stopped || !this.#hoverPreviewRootEl) {
                    return;
                }
                const tabMenu = document.getElementById("tabContextMenu");
                if (tabMenu?.state === "open" || tabMenu?.state === "showing") {
                    return;
                }
                const anchorTab = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                if (
                    this.#hoverPreviewRootEl.matches?.(":hover") ||
                    ((anchorTab?.matches?.(":hover") ||
                        anchorTab?.hasAttribute?.("tt-collapsed-tab-hover")) &&
                        !anchorTab.querySelector?.(":is(.tab-close-button, .tab-reset-button, .tab-reset-pin-button):hover"))
                ) {
                    return;
                }
                this.#hideSidebarTreePreview({ immediate: true });
            }, delayMs);
        }

        #destroySidebarTreePreview() {
            this.#detachSidebarPreviewTracking();
            this.#clearHoverPreviewTimers();
            this.#hoverPreviewTarget = null;
            this.#hoverPreviewAnchorNode = null;
            this.#hoverPreviewTargets = new WeakMap();
            this.#hoverPreviewRootEl?.remove?.();
            this.#hoverPreviewRootEl = null;
            this.#hoverPreviewScrollEl = null;
        }

        #resolveSidebarPreviewScheme() {
            const root = document.documentElement;
            if (
                root?.getAttribute?.("lwthemetextcolor") === "bright" ||
                root?.getAttribute?.("zen-should-be-dark-mode") === "true" ||
                root?.getAttribute?.("zen-private-window") === "true"
            ) {
                return "dark";
            }
            if (root?.getAttribute?.("lwthemetextcolor") === "dark") {
                return "light";
            }
            try {
                const toolbox = document.getElementById("navigator-toolbox");
                for (const el of [toolbox, gBrowser.tabContainer, root]) {
                    const cs = el ? window.getComputedStyle(el) : null;
                    const scheme = cs?.getPropertyValue?.("--toolbar-color-scheme")?.trim()?.toLowerCase();
                    if (scheme === "dark" || scheme === "light") {
                        return scheme;
                    }
                    const colorScheme = cs?.colorScheme?.trim()?.toLowerCase();
                    if (colorScheme === "dark" || colorScheme === "light") {
                        return colorScheme;
                    }
                }
            } catch (_) {}
            return "dark";
        }

        #ensureSidebarPreviewElements() {
            if (this.#hoverPreviewRootEl?.isConnected) {
                return { root: this.#hoverPreviewRootEl, scroll: this.#hoverPreviewScrollEl };
            }
            const htmlCreate = (tag, className, text) => {
                const el = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
                if (className) el.className = className;
                if (text) el.textContent = text;
                return el;
            };
            const root = htmlCreate("div", "tt-nav-preview tt-sidebar-tree-preview");
            root.id = SIDEBAR_PREVIEW_ID;
            root.setAttribute("role", "tooltip");
            root.hidden = true;
            const scroll = htmlCreate("div", "tt-nav-preview-scroll tt-sidebar-tree-preview-scroll");
            root.append(scroll);
            document.documentElement.append(root);

            root.addEventListener("mouseenter", () => {
                this.#clearHoverPreviewTimers();
            });
            root.addEventListener("mouseleave", (ev) => {
                const anchorTab = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                if (
                    anchorTab?.contains?.(ev.relatedTarget) ||
                    anchorTab === ev.relatedTarget
                ) {
                    this.#clearHoverPreviewTimers();
                    return;
                }
                const tabMenu = document.getElementById("tabContextMenu");
                if (tabMenu?.state === "open" || tabMenu?.state === "showing") {
                    return;
                }
                if (this.#isPointerInSidebarPreviewBridge(ev, anchorTab)) {
                    this.#scheduleHideSidebarPreview(65);
                    return;
                }
                this.#hideSidebarTreePreview({ immediate: true });
            });
            root.addEventListener("click", (ev) => {
                if (this.#stopped || ev.button !== 0 || ev.defaultPrevented) {
                    return;
                }
                if (ev.originalTarget?.closest?.("scrollbar")) {
                    return;
                }
                const closeBtn = ev.target?.closest?.(".tt-sidebar-preview-close");
                const li = ev.target?.closest?.("li");
                const targetTab = li ? this.#hoverPreviewTargets.get(li) : null;
                if (!targetTab || !targetTab.isConnected || targetTab.closing) {
                    return;
                }
                ev.preventDefault();
                ev.stopPropagation();
                if (closeBtn) {
                    try {
                        gBrowser.removeTab(targetTab, { animate: true });
                    } catch (_) {}
                    window.requestAnimationFrame(() => {
                        if (!this.#stopped) {
                            this.#refreshSidebarTreePreviewIfOpen();
                        }
                    });
                    return;
                }
                this.#hideSidebarTreePreview({ immediate: true });
                this.focusTab(targetTab);
            });
            root.addEventListener("contextmenu", (ev) => {
                const li = ev.target?.closest?.("li");
                const targetTab = li ? this.#hoverPreviewTargets.get(li) : null;
                if (!targetTab || !targetTab.isConnected || targetTab.closing) {
                    return;
                }
                ev.preventDefault();
                ev.stopPropagation();
                const node = this.tree.nodeOf(targetTab);
                const isSelf = li.hasAttribute("data-self");
                const branch = Boolean(
                    isSelf ||
                    targetTab.hasAttribute(ATTR.virtualGroup) ||
                    (node && this.tree.isCollapsed(node) && this.tree.hasChildren(node))
                );
                this.openTreeContextMenu(targetTab, ev.screenX, ev.screenY, { branch });
            });

            this.#hoverPreviewRootEl = root;
            this.#hoverPreviewScrollEl = scroll;
            return { root, scroll };
        }

        #placeSidebarTreePreview(anchorTab) {
            const root = this.#hoverPreviewRootEl;
            if (!root || !anchorTab?.isConnected) {
                return;
            }
            const tabRect = anchorTab.getBoundingClientRect();
            const sidebarEl = document.getElementById("navigator-toolbox") || gBrowser.tabContainer;
            const sidebarRect = sidebarEl?.getBoundingClientRect?.() ?? tabRect;
            let isRight = document.documentElement?.getAttribute?.("zen-right-side") === "true";
            if (!isRight) {
                try {
                    isRight = Boolean(Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false));
                } catch (_) {}
            }
            const anchorLeft = Math.min(tabRect.left, sidebarRect.left);
            const anchorRight = Math.max(tabRect.right, sidebarRect.right);
            const rightSpace = Math.max(0, window.innerWidth - anchorRight);
            const leftSpace = Math.max(0, anchorLeft);
            const useLeft = isRight
                ? leftSpace >= 160 || leftSpace >= rightSpace
                : rightSpace < 220 && leftSpace > rightSpace;
            const maxWidth = Math.min(360, Math.max(160, (useLeft ? leftSpace : rightSpace) - 8));
            const maxHeight = Math.min(440, Math.max(120, window.innerHeight - 16));
            root.dataset.previewSide = useLeft ? "left" : "right";
            root.style.setProperty("--tt-nav-preview-width", `${maxWidth}px`);
            root.style.setProperty("--tt-nav-preview-height", `${maxHeight}px`);
            root.style.left = useLeft ? "auto" : `${anchorRight}px`;
            root.style.right = useLeft ? `${Math.max(0, window.innerWidth - anchorLeft)}px` : "auto";
            root.style.top = "8px";
            const previewHeight = root.getBoundingClientRect().height || 0;
            const clampedTop = Math.max(8, Math.min(tabRect.top, window.innerHeight - previewHeight - 8));
            root.style.top = `${clampedTop}px`;
        }

        #showSidebarTreePreview(node) {
            if (
                this.#stopped ||
                !isOptEnabled("hoverPreview", true) ||
                document.documentElement?.hasAttribute?.("tt-nav-open") ||
                document.documentElement?.hasAttribute?.("zen-renaming-tab") ||
                gBrowser.tabContainer?.hasAttribute?.("movingtab") ||
                !this.#isCollapsedBranchForPreview(node)
            ) {
                this.#hideSidebarTreePreview({ immediate: true });
                return;
            }
            const tabMenu = document.getElementById("tabContextMenu");
            if (tabMenu?.state === "open" || tabMenu?.state === "showing") {
                return;
            }
            const tree = this.tree;
            const anchorTab = tree.leadOf(node);
            const descendants = tree.descendantsOf(node, true);
            if (!anchorTab || !descendants.length) {
                this.#hideSidebarTreePreview({ immediate: true });
                return;
            }
            try {
                gBrowser.tabContainer?.previewPanel?.deactivate?.(null, { force: true });
            } catch (_) {}

            const { root, scroll } = this.#ensureSidebarPreviewElements();
            const htmlCreate = (tag, className, text) => {
                const el = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
                if (className) el.className = className;
                if (text) el.textContent = text;
                return el;
            };
            const list = htmlCreate("ul");
            const tabPanel = gBrowser.tabContainer?.previewPanel?.tabPanel;
            const rootDepth = tree.depthOf(node);
            const selectedTab = gBrowser.selectedTab;
            let maxIndent = 1;
            const nextTargets = new WeakMap();
            const closeLabel = i18n?.strings?.tabSort?.closeTab || "Close tab";

            const applyFavicon = (img, tab) => {
                const spec = resolveTabFaviconSpec(tab, window);
                const paint = spec?.customPaint || spec?.paint || null;
                const candidates = Array.isArray(spec?.sources) && spec.sources.length
                    ? spec.sources
                    : [DEFAULT_TAB_FAVICON];
                if (Array.isArray(TAB_FAVICON_PAINT_PROPS) && TAB_FAVICON_PAINT_PROPS.length) {
                    img.style.cssText += `; -moz-context-properties: ${TAB_FAVICON_PAINT_PROPS.join(", ")}`;
                }
                let idx = 0;
                const tryNext = () => {
                    while (idx < candidates.length) {
                        const raw = candidates[idx++];
                        const adapted = paint ? adaptSvgUriForImg(raw, paint) : raw;
                        if (adapted) {
                            img.src = adapted;
                            return;
                        }
                    }
                    img.src = DEFAULT_TAB_FAVICON;
                };
                img.addEventListener("error", tryNext);
                tryNext();
            };

            for (const entry of [node, ...descendants]) {
                const depth = Math.max(0, tree.depthOf(entry) - rootDepth);
                maxIndent = Math.max(maxIndent, depth);
                for (const tab of tree.membersOf(entry)) {
                    if (!tab || tab.closing) {
                        continue;
                    }
                    const item = htmlCreate("li");
                    item.style.setProperty("--tt-nav-preview-depth", depth);
                    if (entry === node) {
                        item.setAttribute("data-self", "");
                    }
                    if (tab === selectedTab) {
                        item.setAttribute("data-active", "true");
                    }
                    const fav = htmlCreate("img", "tt-sidebar-preview-favicon");
                    fav.alt = "";
                    fav.decoding = "async";
                    applyFavicon(fav, tab);

                    const body = htmlCreate("div", "tt-sidebar-preview-body");
                    const label = this.#extractDisplayLabel(tab) || tab.label || tab.getAttribute?.("label") || "Tab";
                    body.append(htmlCreate("bdi", "tt-nav-preview-title", label));
                    let address = "";
                    if (tab.hasAttribute(ATTR.virtualGroup)) {
                        const meta = this.#getVirtualMeta(tab, true);
                        if (meta?.sourceUrl) {
                            address = tabPanel?.getPrettyURI?.(meta.sourceUrl) ?? prettySourceHost(meta.sourceUrl);
                        }
                    } else {
                        const uri = tab.linkedBrowser?.currentURI;
                        if (uri?.spec && !uri.schemeIs("data")) {
                            address = tabPanel?.getPrettyURI?.(uri.spec) ?? prettySourceHost(uri.spec);
                        }
                    }
                    if (address) {
                        const loc = htmlCreate("bdi", "tt-nav-preview-url", address);
                        loc.dir = "ltr";
                        body.append(loc);
                    }
                    item.append(fav, body);

                    if (entry === node) {
                        const countText = anchorTab.querySelector(".tt-count")?.textContent?.trim() || String(descendants.length);
                        item.append(htmlCreate("span", "tt-sidebar-preview-badge", countText));
                    } else {
                        const closeBtn = htmlCreate("button", "tt-sidebar-preview-close");
                        closeBtn.type = "button";
                        closeBtn.setAttribute("aria-label", closeLabel);
                        closeBtn.title = closeLabel;
                        item.append(closeBtn);
                    }
                    nextTargets.set(item, tab);
                    list.append(item);
                }
            }

            const prevScroll = this.#hoverPreviewAnchorNode === node ? scroll.scrollTop : 0;
            this.#hoverPreviewTargets = nextTargets;
            this.#hoverPreviewAnchorNode = node;
            root.dataset.colorScheme = this.#resolveSidebarPreviewScheme();
            root.dir = isSidebarRtl() ? "rtl" : "ltr";
            root.lang = i18n?.locale || "";
            list.style.setProperty("--tt-nav-preview-max-depth", maxIndent);
            scroll.replaceChildren(list);
            root.hidden = false;
            scroll.scrollTop = prevScroll;
            this.#placeSidebarTreePreview(anchorTab);
            this.#attachSidebarPreviewTracking();
        }

        #refreshSidebarTreePreviewIfOpen() {
            if (!this.#hoverPreviewRootEl || this.#hoverPreviewRootEl.hidden) {
                return;
            }
            const node = this.#hoverPreviewAnchorNode;
            if (!isOptEnabled("hoverPreview", true) || !this.#isCollapsedBranchForPreview(node)) {
                this.#hideSidebarTreePreview({ immediate: true });
                return;
            }
            this.#showSidebarTreePreview(node);
        }

        #handleSidebarPreviewHover(event, target, tab, node) {
            if (!isOptEnabled("hoverPreview", true)) {
                if (this.#hoverPreviewRootEl && !this.#hoverPreviewRootEl.hidden) {
                    this.#hideSidebarTreePreview({ immediate: true });
                }
                clearTimeout(this.#hoverPreviewTimer);
                this.#hoverPreviewTimer = null;
                this.#hoverPreviewTarget = null;
                return;
            }
            if (
                document.documentElement?.hasAttribute?.("tt-nav-open") ||
                document.documentElement?.hasAttribute?.("zen-renaming-tab") ||
                gBrowser.tabContainer?.hasAttribute?.("movingtab") ||
                event.buttons
            ) {
                this.#hideSidebarTreePreview({ immediate: true });
                return;
            }
            const onIgnoredChildControl = Boolean(
                target?.closest?.(".tab-close-button, .tab-reset-button, .tab-reset-pin-button")
            );
            const previewVisible = Boolean(this.#hoverPreviewRootEl && !this.#hoverPreviewRootEl.hidden);
            if (previewVisible) {
                const anchorTab = this.tree.leadOf(this.#hoverPreviewAnchorNode);
                if (tab && tab === anchorTab && !onIgnoredChildControl) {
                    clearTimeout(this.#hoverPreviewHideTimer);
                    this.#hoverPreviewHideTimer = null;
                    try {
                        gBrowser.tabContainer?.previewPanel?.deactivate?.(null, { force: true });
                    } catch (_) {}
                    return;
                }
                if (!tab && this.#isPointerInSidebarPreviewBridge(event, anchorTab)) {
                    this.#scheduleHideSidebarPreview(65);
                    return;
                }
                this.#hideSidebarTreePreview({ immediate: true });
            }
            if (tab && !onIgnoredChildControl && this.#isCollapsedBranchForPreview(node)) {
                try {
                    gBrowser.tabContainer?.previewPanel?.deactivate?.(null, { force: true });
                } catch (_) {}
                if (node === this.#hoverPreviewTarget && this.#hoverPreviewTimer) {
                    return;
                }
                clearTimeout(this.#hoverPreviewTimer);
                this.#hoverPreviewTimer = null;
                this.#hoverPreviewTarget = node;
                this.#hoverPreviewTimer = setTimeout(() => {
                    this.#hoverPreviewTimer = null;
                    if (
                        isOptEnabled("hoverPreview", true) &&
                        !this.#stopped &&
                        this.#hoverPreviewTarget === node &&
                        (node.matches?.(":hover") ||
                            node.hasAttribute?.("tt-collapsed-tab-hover") ||
                            this.tree.leadOf(node)?.hasAttribute?.("tt-collapsed-tab-hover")) &&
                        this.#isCollapsedBranchForPreview(node)
                    ) {
                        this.#showSidebarTreePreview(node);
                    }
                }, 320);
                return;
            }
            clearTimeout(this.#hoverPreviewTimer);
            this.#hoverPreviewTimer = null;
            this.#hoverPreviewTarget = null;
        }

        #keepSelectedHoverBranchesOpen(selectedNode) {
            const tree = this.tree;
            for (const node of tree.hoverExpanded) {
                if (tree.isAncestor(node, selectedNode)) {
                    tree.setCollapsedAttr(node, false);
                }
            }
        }

        #restoreHoverCollapsed() {
            clearTimeout(this.#deferredHoverRestoreTimer);
            this.#deferredHoverRestoreTimer = null;
            this.#setHoverExpandTarget(null);
            if (!this.tree.hoverExpanded.size) {
                return;
            }
            this.#keepSelectedHoverBranchesOpen(this.nodeOf(gBrowser.selectedTab));
            this.tree.hoverExpanded.clear();
            this.rebuild(true);
        }

        #onTwistyMouse(event) {
            if (event.button !== 0) {
                return;
            }
            if (isSidebarExpanded()) {
                if (event.type === "mouseup") {
                    return;
                }
                const tab = this.#expandedTwistyTab(event);
                if (!tab) {
                    return;
                }
                event.stopPropagation();
                event.preventDefault();
                if (event.type === "click") {
                    this.#hideSidebarTreePreview({ immediate: true });
                    this.toggleCollapsed(this.nodeOf(tab));
                }
                return;
            }
            const hit = this.#collapsedPointHit(event.clientX, event.clientY, event.target);
            if (hit.directCount && hit.countTab) {
                this.#collapsedCountPress = null;
                event.stopPropagation();
                event.preventDefault();
                if (event.type === "click") {
                    this.#hideSidebarTreePreview({ immediate: true });
                    this.toggleCollapsed(this.nodeOf(hit.countTab));
                    this.#setTwistyHover(hit.countTab);
                }
                return;
            }
            if (event.type === "mousedown") {
                if (!hit.countTab) {
                    this.#collapsedCountPress = null;
                    return;
                }
                const origName = (
                    event.originalTarget?.localName ||
                    event.originalTarget?.nodeName ||
                    ""
                ).toLowerCase();
                const sb = hit.countTab.closest?.("arrowscrollbox");
                const savedScrollTop = sb ? sb.scrollTop : null;
                this.#collapsedCountPress = {
                    tab: hit.countTab,
                    startX: event.clientX,
                    startY: event.clientY,
                    origName,
                    sb,
                    savedScrollTop,
                };
                if (origName === "slider" && sb && savedScrollTop !== null) {
                    requestAnimationFrame(() => {
                        if (this.#collapsedCountPress?.sb === sb && sb.scrollTop !== savedScrollTop) {
                            sb.scrollTop = savedScrollTop;
                        }
                    });
                }
                return;
            }
            if (event.type === "mouseup") {
                const press = this.#collapsedCountPress;
                if (!press) {
                    return;
                }
                this.#collapsedCountPress = null;
                const moved = Math.hypot(
                    event.clientX - press.startX,
                    event.clientY - press.startY
                );
                if (
                    moved <= 5 &&
                    hit.countTab === press.tab &&
                    press.tab?.isConnected &&
                    !press.tab.closing
                ) {
                    if (press.origName === "slider" && press.sb && press.savedScrollTop !== null) {
                        press.sb.scrollTop = press.savedScrollTop;
                    }
                    this.#hideSidebarTreePreview({ immediate: true });
                    this.toggleCollapsed(this.nodeOf(press.tab));
                    this.#setTwistyHover(press.tab);
                }
                return;
            }
            if (event.type === "click") {
                this.#collapsedCountPress = null;
            }
        }

        /** 在浏览器标签栏父标签页的关闭按钮上右键单击时，拦截右键菜单并直接关闭整棵树。 */
        #onParentCloseContextMenu(event) {
            if (
                this.#stopped ||
                !gBrowser?.tabContainer ||
                document.documentElement?.hasAttribute("zen-renaming-tab") ||
                (typeof MouseEvent !== "undefined" &&
                    event.mozInputSource === MouseEvent.MOZ_SOURCE_KEYBOARD)
            ) {
                return;
            }
            const rawTarget = event.composedTarget || event.target;
            const closeBtn = rawTarget?.closest?.(".tab-close-button");
            const tab = closeBtn?.closest?.(".tabbrowser-tab");
            if (
                !tab ||
                tab.closing ||
                tab.pinned ||
                !gBrowser.isTab(tab) ||
                !gBrowser.tabContainer.contains(tab)
            ) {
                return;
            }
            const node = this.tree.nodeOf(tab);
            if (!node || !this.tree.isNode(node) || !this.tree.hasChildren(node)) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            this.#setHoverExpandTarget(null);
            this.closeTree(node);
        }

        /** 仅当被双击标签所属节点存在子标签树时接管双击，用于切换展开/收起；无子树时放行给浏览器原生处理。 */
        #onTabDblClick(event) {
            if (
                !isOptEnabled("dblclickToggle", true) ||
                event.button !== 0 ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey ||
                event.metaKey ||
                !isSidebarExpanded() ||
                document.documentElement?.hasAttribute("zen-renaming-tab")
            ) {
                return;
            }
            const target = event.target;
            const tab = target?.closest?.(".tabbrowser-tab");
            if (!tab || !gBrowser.isTab(tab)) {
                return;
            }
            // 展开箭头的点击区域已由单击接管，按钮和编辑框保持原生交互。
            if (
                this.#expandedTwistyTab(event) ||
                target.closest(
                    ".tab-icon-stack, .tt-count, .tab-close-button, .tab-reset-button, .tab-reset-pin-button, .tab-audio-button, .tab-note-icon, .tab-editor-container, #tab-label-input, .tt-inline-rename-input, button, moz-button, input"
                )
            ) {
                return;
            }
            const node = this.nodeOf(tab);
            if (!node || !this.tree.isNode(node) || !node.hasAttribute(ATTR.hasChildren)) {
                return;
            }
            event.stopPropagation();
            event.preventDefault();
            this.toggleCollapsed(node);
        }

        scheduleFlush() {
            if (this.#suppressCloseFlush > 0) {
                this.#pendingFlushAfterCloseBatch = true;
                return;
            }
            if (this.#flushQueued || this.#stopped) {
                return;
            }
            this.#flushQueued = true;
            const gen = ++this.#flushGeneration;
            const schedule =
                typeof window.queueMicrotask === "function"
                    ? window.queueMicrotask.bind(window)
                    : queueMicrotask;
            schedule(() => {
                if (this.#flushQueued && this.#flushGeneration === gen) {
                    this.#flush();
                }
            });
        }

        #scheduleStatusRefresh() {
            if (this.#statusRefreshQueued || this.#flushQueued || this.#stopped) {
                return;
            }
            this.#statusRefreshQueued = true;
            queueMicrotask(() => {
                this.#statusRefreshQueued = false;
                if (this.#stopped || this.#flushQueued) {
                    return;
                }
                this.renderer.refreshStatusDots();
            });
        }

        #scheduleClearEntering(elements) {
            const items = [...elements];
            const clearAll = () => {
                if (this.#stopped) {
                    return;
                }
                for (const el of items) {
                    if (el?.isConnected && el.hasAttribute(ATTR.entering)) {
                        el.removeAttribute(ATTR.entering);
                    }
                }
            };
            if (typeof window.requestAnimationFrame === "function") {
                let raf2 = 0;
                const raf1 = window.requestAnimationFrame(() => {
                    this.#pendingRafs.delete(raf1);
                    if (this.#stopped) {
                        return;
                    }
                    raf2 = window.requestAnimationFrame(() => {
                        this.#pendingRafs.delete(raf2);
                        clearAll();
                    });
                    this.#pendingRafs.add(raf2);
                });
                this.#pendingRafs.add(raf1);
            } else {
                clearAll();
            }
        }

        /** 微任务合批总入口：按 开窗 -> 会话恢复重连 -> 组变更 -> 手动移动子树 对齐顺序并最终触发渲染与持久化。 */
        #flush() {
            this.#flushQueued = false;
            if (this.#stopped) {
                return;
            }
            if (this.#suppressCloseFlush > 0) {
                this.#pendingFlushAfterCloseBatch = true;
                return;
            }
            const entering = new Set();
            let collapsedAdopted = false;
            try {
                const opens = [...this.#pendingOpens];
                this.#pendingOpens.clear();
                this.#statusRefreshQueued = false;
                const restores = [...this.#pendingRestores];
                this.#pendingRestores.clear();
                for (const tab of opens) {
                    if (tab?.isConnected && gBrowser.isTab(tab)) {
                        entering.add(tab);
                        entering.add(this.tree.nodeOf(tab));
                    }
                }
                for (const tab of restores) {
                    if (tab?.isConnected && gBrowser.isTab(tab)) {
                        entering.add(tab);
                        entering.add(this.tree.nodeOf(tab));
                    }
                }
                const restoreSet = new Set(restores);
                const restoredFromOpen = new Set();
                const relocatedTails = new Map();
                const dupOriginals = new Map();
                const virtualCloneTabs = new Set();
                const absorbDuplicateClone = (tab) => {
                    const dupInfo = this.store.consumeDuplicateClone(tab);
                    if (!dupInfo) {
                        return false;
                    }
                    if (dupInfo.wasVirtual) {
                        virtualCloneTabs.add(tab);
                        return true;
                    }
                    if (dupInfo.existing) {
                        dupOriginals.set(this.tree.nodeOf(tab), dupInfo.existing);
                    }
                    return false;
                };
                for (const tab of opens) {
                    if (!tab.isConnected || tab.closing) {
                        continue;
                    }
                    // SessionStore.undoCloseTab 会先派发 TabOpen 并随即写入 TAB_CUSTOM_VALUES，
                    // 而 SSTabRestoring 需等待子进程异步 IPC 返回；且多窗口同步（ZenWindowSync）下
                    // 另一窗口刚同步生成的新镜像标签尚未带树状态。故必须先于 store.pull 识别本地恢复状态，
                    // 避免被空白镜像覆盖清空或误判为无关新页移出原树。
                    const rawOpenVal = this.store.rawSessionValueOf(tab);
                    if (rawOpenVal && (!this.store.hasSaved(tab) || this.store.savedValue(tab) !== rawOpenVal)) {
                        this.store.restore(tab);
                        if (tab.hasAttribute?.(ATTR.virtualGroup)) {
                            this.#ensureVirtualTabForceLoaded(tab);
                            this.#ensureVirtualTabVisuals(tab, true);
                        }
                        if (absorbDuplicateClone(tab)) {
                            this.#relocateOutOfTree(tab, relocatedTails);
                            continue;
                        }
                        restoredFromOpen.add(tab);
                        if (!restoreSet.has(tab)) {
                            restoreSet.add(tab);
                            restores.push(tab);
                        }
                        continue;
                    }
                    this.store.pull(tab);
                    this.#onTabOpen(tab, relocatedTails, entering);
                }

                const filteredRestores = [];
                for (const tab of restores) {
                    if (!tab.isConnected || tab.closing) {
                        continue;
                    }
                    if (virtualCloneTabs.has(tab) || absorbDuplicateClone(tab)) {
                        if (!virtualCloneTabs.has(tab)) {
                            this.#relocateOutOfTree(tab, relocatedTails);
                        }
                        continue;
                    }
                    filteredRestores.push(tab);
                }

                const reconciledRestoreNodes = new Set();
                collapsedAdopted = this.#reconcileRestored(
                    filteredRestores,
                    relocatedTails,
                    restoredFromOpen,
                    dupOriginals,
                    reconciledRestoreNodes
                );
                if (reconciledRestoreNodes.size) {
                    for (const restoredNode of reconciledRestoreNodes) {
                        this.#explicitMovedNodes.delete(restoredNode);
                        this.#clearPendingMoves([restoredNode]);
                    }
                }

                const grouped = [...this.#pendingGrouped];
                this.#pendingGrouped.clear();
                for (const tab of grouped) {
                    if (tab.isConnected && tab.group && !this.tree.splitGroupOf(tab)) {
                        this.#clearWaiter(this.tree.nodeOf(tab));
                        this.#clearWaiter(tab);
                        this.tree.detach(tab);
                    }
                }

                if (this.#pendingAdoptedOutClosures.length || this.#adoptingOutAdoptedIds.size) {
                    const closures = this.#pendingAdoptedOutClosures.splice(0);
                    this.#adoptingOutAdoptedIds.clear();
                    for (const { closedIds, fallbackParentId, children } of closures) {
                        for (const child of children) {
                            if (!child?.isConnected || child.closing || !this.tree.isNode(child)) {
                                continue;
                            }
                            if (
                                this.#adoptingOutTabs.has(child) ||
                                this.tree.membersOf(child).some((m) => this.#adoptingOutTabs.has(m))
                            ) {
                                continue;
                            }
                            const curPid = this.tree.parentIdOf(child);
                            if (curPid && closedIds.has(curPid)) {
                                const stillHere = document.getElementById(curPid);
                                if (!stillHere || stillHere.closing) {
                                    this.tree.setParentId(child, fallbackParentId);
                                }
                            }
                        }
                    }
                }

                const sortDomAsc = (a, b) =>
                    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
                const explicitSet = new Set();
                if (this.#explicitMovedNodes.size) {
                    const rawExplicit = [...this.#explicitMovedNodes];
                    this.#explicitMovedNodes.clear();
                    for (const node of rawExplicit) {
                        if (
                            node?.isConnected &&
                            !node.closing &&
                            !reconciledRestoreNodes.has(node) &&
                            this.tree.isNode(node)
                        ) {
                            explicitSet.add(node);
                        }
                    }
                    for (const node of explicitSet) {
                        const info = this.#explicitMovedTreeParents.get(node);
                        if (!info) {
                            continue;
                        }
                        const validParent =
                            info.parent &&
                            explicitSet.has(info.parent) &&
                            info.parent.parentElement === node.parentElement
                                ? info.parent
                                : null;
                        this.tree.setParent(node, validParent);
                    }
                }

                const moved = new Set();
                for (const el of this.#pendingMoves) {
                    if (el.isConnected) {
                        moved.add(gBrowser.isTab(el) ? this.nodeOf(el) : el);
                    }
                }
                this.#pendingMoves.clear();
                const movedRoots = [...moved].filter((n) => n.isConnected).sort(sortDomAsc);
                for (const node of movedRoots) {
                    this.#syncMovedSubtree(node);
                }
                if (explicitSet.size) {
                    const orderedExplicitRoots = [...explicitSet]
                        .filter((n) => n.isConnected && this.tree.parentOf(n) === null)
                        .sort(sortDomAsc);
                    for (const rootNode of orderedExplicitRoots) {
                        const info = this.#explicitMovedTreeParents.get(rootNode);
                        if (!info?.workspaceMove || !info.detachedRoot) {
                            continue;
                        }
                        const block = [rootNode, ...this.tree.descendantsOf(rootNode, true)];
                        const blockTail = block[block.length - 1];
                        const afterNode = this.tree.nextNode(blockTail);
                        let cur = afterNode ? this.tree.parentOf(afterNode) : null;
                        let splitOwner = null;
                        const seenAnc = new Set();
                        while (cur && !seenAnc.has(cur)) {
                            seenAnc.add(cur);
                            if (
                                !explicitSet.has(cur) &&
                                cur.parentElement === rootNode.parentElement &&
                                (cur.compareDocumentPosition(rootNode) & Node.DOCUMENT_POSITION_FOLLOWING)
                            ) {
                                splitOwner = cur;
                            }
                            cur = this.tree.parentOf(cur);
                        }
                        if (splitOwner) {
                            const safeAnchor = this.tree.lastDescendantOf(splitOwner, explicitSet);
                            if (
                                safeAnchor &&
                                safeAnchor !== blockTail &&
                                (rootNode.compareDocumentPosition(safeAnchor) &
                                    Node.DOCUMENT_POSITION_FOLLOWING)
                            ) {
                                this.tree.moveNodesAfter(this.tree.tabsOf(block), safeAnchor);
                                this.#clearPendingMoves(block);
                            }
                        }
                    }
                }
                const reconciledOrder = movedRoots.filter((n) => n.isConnected).sort(sortDomAsc);
                // 逆序（自后向前）对齐父关系：保证同批移动的多选标签可顺次继承尾部真实祖先而不互相断树
                for (let i = reconciledOrder.length - 1; i >= 0; i--) {
                    if (
                        explicitSet.has(reconciledOrder[i]) ||
                        reconciledRestoreNodes.has(reconciledOrder[i])
                    ) {
                        continue;
                    }
                    this.#reconcileMovedParent(reconciledOrder[i]);
                }
            } catch (e) {
                console.error(`[Sine:${SCRIPT_NAME}] 刷新队列处理异常:`, e);
            }
            this.dnd.intent = null;
            const restoredCollapsed = this.dnd.reconcileHoverExpanded();
            this.rebuild(restoredCollapsed || collapsedAdopted);
            if (entering.size) {
                this.#scheduleClearEntering(entering);
            }
            if (this.#pendingFlashes.size) {
                const flashes = [...this.#pendingFlashes];
                this.#pendingFlashes.clear();
                for (const node of flashes) {
                    this.renderer.flashNode(node);
                }
            }
        }

        /** 全量重构闭环：修剪失效等待者 -> 回收空虚拟父页 -> 渲染可见性与引导线 -> 增量持久化到 SessionStore -> 同步激活虚拟页子树。 */
        rebuild(animate = false) {
            this.#pruneAssignedWaiters();
            this.#cleanupEmptyVirtualGroups();
            const selected = gBrowser.selectedTab;
            this.renderer.render(selected ? this.nodeOf(selected) : null, { animate });
            this.#syncInheritedVirtualFolderColors();
            this.#invalidateNativeFocusableItems();
            this.#parentNavigator?.refreshBulkState();
            this.#scrollPersistence?.refreshTargets?.();
            this.#refreshSidebarTreePreviewIfOpen();
            this.store.persistAll();
            for (const t of gBrowser.tabs || []) {
                if (t && !t.closing && this.#adoptingOutTabs.has(t)) {
                    const snap = this.#adoptingOutStateSnapshots.get(t);
                    if (snap) {
                        try {
                            SessionStore?.setCustomTabValue?.(t, STORE_KEY, snap);
                            SessionStore?.setCustomTabValue?.(t, TAB_DEPOSIT_TREE_KEY, snap);
                        } catch (_) {}
                    }
                }
            }
            if (selected?.isConnected && !selected.closing && selected.hasAttribute(ATTR.virtualGroup)) {
                this.#pushVirtualCardUpdate(selected);
            }
            this.#syncAllTreesAutoRename();
            try {
                window.dispatchEvent(new window.CustomEvent("TabsTreeUpdated"));
            } catch (_) {}
        }

        /** 展开指定分支，并定位原先显示绿点的分支里第一个需要关注的后代标签。 */
        #expandBranches(nodes, candidates = nodes) {
            const tree = this.tree;
            let target = null;
            if (isOptEnabled("statusDot", true)) {
                for (const node of candidates) {
                    if (
                        node.hasAttribute(ATTR.hidden) ||
                        !tree.hasCollapsedAttr(node) ||
                        !tree.leadOf(node)?.matches(CHILD_ATTENTION_SELECTOR)
                    ) {
                        continue;
                    }
                    target = tree.descendantsOf(node, true)
                        .flatMap((descendant) => tree.membersOf(descendant))
                        .find(tabNeedsAttention);
                    if (target) {
                        break;
                    }
                }
            }
            for (const node of nodes) {
                tree.setCollapsedAttr(node, false);
                for (
                    let anc = tree.parentOf(node), step = 0;
                    anc && step < MAX_DEPTH_WALK;
                    anc = tree.parentOf(anc), step++
                ) {
                    if (tree.hoverExpanded.has(anc)) {
                        this.#tdPendingCollapsed.delete(anc);
                        tree.setCollapsedAttr(anc, false);
                    }
                }
            }
            if (target) {
                this.#expandAncestorChain(tree.parentOf(this.nodeOf(target)));
            }
            this.rebuild(true);
            if (target) {
                this.focusTab(target);
            }
        }

        setCollapsed(node, collapsed) {
            this.#tdPendingCollapsed.delete(node);
            const tree = this.tree;
            if (collapsed === tree.hasCollapsedAttr(node) && !tree.hoverExpanded.has(node)) {
                return;
            }
            if (!collapsed) {
                this.#expandBranches([node]);
                return;
            }
            if (tree.isAncestor(node, this.nodeOf(gBrowser.selectedTab))) {
                gBrowser.selectedTab = tree.leadOf(node);
            }
            clearTimeout(this.#hoverExpandTimer);
            this.#hoverExpandTimer = null;
            this.#hoverExpandTarget = node?.matches?.(":hover") ? node : null;
            tree.setCollapsedAttr(node, true);
            this.rebuild(true);
        }

        toggleCollapsed(node) {
            this.setCollapsed(node, !this.tree.hasCollapsedAttr(node));
        }

        resolveActiveWorkspaceSection(preferredSection = null) {
            return this.#resolveActiveWorkspaceSection(preferredSection);
        }

        setAllCollapsed(collapsed, contextNodes = null) {
            const tree = this.tree;
            const list = Array.isArray(contextNodes)
                ? contextNodes
                : contextNodes
                  ? [contextNodes]
                  : [];
            const firstSection = list
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const activeSection = this.#resolveActiveWorkspaceSection(firstSection);
            if (!activeSection) {
                return;
            }
            const parents = [...activeSection.children].filter(
                (node) =>
                    !node.closing &&
                    tree.isNode(node) &&
                    !tree.isTransparent(node) &&
                    node.hasAttribute(ATTR.hasChildren)
            );
            if (!parents.length) {
                return;
            }
            const selected = this.nodeOf(gBrowser.selectedTab);
            if (!collapsed) {
                this.#expandBranches(parents, parents);
                return;
            }
            for (const node of parents) {
                if (tree.isAncestor(node, selected) && !tree.parentOf(node)) {
                    gBrowser.selectedTab = tree.leadOf(node);
                }
                tree.setCollapsedAttr(node, true);
            }
            this.rebuild(true);
        }

        /** 在当前激活网页右下角显示操作无效/受限的轻量提示气泡。 */
        notifyInvalid(reason, options = {}) {
            if (this.#stopped || !reason?.code) {
                return;
            }
            const notices = i18n.strings?.notices || {};
            const template = notices[reason.code] || "";
            if (!template) {
                return;
            }
            const depthVal = String(reason.maxDepth ?? getMaxTreeDepth() ?? "");
            const message = template.replaceAll("{n}", depthVal);
            const icon = options.icon || (reason.code === "maxDepth" ? "error" : "cancel");
            this.#noticeToast?.show(message, { ...options, icon });
        }

        #explainNestRejection(nodes, target) {
            const tree = this.tree;
            const list = Array.isArray(nodes) ? nodes : [nodes];
            const roots = this.normalizeActionRoots(list);
            if (!roots.length || !target || !tree.isNode(target)) {
                return { code: "pinnedCannotNest" };
            }
            const rootSet = new Set(roots);
            if (rootSet.has(target) || roots.some((r) => tree.isAncestor(r, target))) {
                return { code: "selfDescendant" };
            }
            if (roots.some((r) => r.parentElement !== target.parentElement)) {
                return { code: "crossWorkspace" };
            }
            const maxDepth = getMaxTreeDepth();
            if (maxDepth > 0) {
                const targetDepth = tree.depthOf(target);
                if (
                    targetDepth >= maxDepth ||
                    roots.some((r) => targetDepth + 1 + tree.subtreeHeightOf(r) > maxDepth)
                ) {
                    return { code: "maxDepth", maxDepth };
                }
            }
            return null;
        }

        selectParentNode(node) {
            const selected = node ?? gBrowser.selectedTab;
            const targetNode = this.tree.isNode(selected) ? selected : this.nodeOf(selected);
            if (!targetNode || !this.tree.isNode(targetNode)) {
                if (selected) {
                    this.notifyInvalid({ code: "pinnedCannotNest" });
                }
                return false;
            }
            const parent = this.tree.parentOf(targetNode);
            const tab = parent ? this.tree.leadOf(parent) : null;
            if (!tab?.isConnected || tab.closing) {
                this.notifyInvalid({ code: "noParentTab" });
                return false;
            }
            this.focusTab(tab);
            return true;
        }

        /** 展开指定节点的所有折叠祖先并触发带动画的重排（用于定位隐藏选中标签）。 */
        #expandAncestors(node) {
            this.#expandAncestorChain(this.tree.parentOf(node));
            this.rebuild(true);
        }

        /** 对多选输入节点去重、过滤掉已选祖先包裹的子孙，并按 DOM 顺序归一化为互不重叠的操作根节点集合。 */
        normalizeActionRoots(nodes) {
            const tree = this.tree;
            const list = Array.isArray(nodes) ? nodes : [nodes];
            const unique = [...new Set(list.filter((n) => n && !n.closing && tree.isNode(n)))];
            unique.sort((a, b) =>
                a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
            );
            const set = new Set(unique);
            return unique.filter((node) => {
                for (let p = tree.parentOf(node); p; p = tree.parentOf(p)) {
                    if (set.has(p)) {
                        return false;
                    }
                }
                return true;
            });
        }

        /** 按当前父级拆解多选节点，分别为各同级分组解析上方目标节点及不可执行原因。 */
        #planSiblingAboveNestGroups(nodes) {
            const tree = this.tree;
            const list = Array.isArray(nodes) ? nodes : [nodes];
            const roots = this.normalizeActionRoots(list);
            if (!roots.length) {
                const hadInput = list.some((n) => Boolean(n));
                return {
                    roots,
                    executable: [],
                    rejection: hadInput ? { code: "pinnedCannotNest" } : null,
                };
            }

            const rootSet = new Set(roots);
            const groupsByParent = new Map();
            for (const r of roots) {
                const parent = tree.parentOf(r);
                let bucket = groupsByParent.get(parent);
                if (!bucket) {
                    bucket = [];
                    groupsByParent.set(parent, bucket);
                }
                bucket.push(r);
            }

            const executable = [];
            let firstRejection = null;
            for (const groupRoots of groupsByParent.values()) {
                const first = groupRoots[0];
                let candidate = tree.previousSibling(first);
                while (candidate && rootSet.has(candidate)) {
                    candidate = tree.previousSibling(candidate);
                }
                if (!candidate) {
                    if (!firstRejection) {
                        firstRejection = { code: "noSiblingAbove" };
                    }
                    continue;
                }
                if (!this.canNestNodesUnder(groupRoots, candidate)) {
                    const reason = this.#explainNestRejection(groupRoots, candidate);
                    if (reason && (!firstRejection || firstRejection.code === "noSiblingAbove")) {
                        firstRejection = reason;
                    }
                    continue;
                }
                executable.push({ target: candidate, roots: groupRoots });
            }

            return { roots, executable, rejection: firstRejection };
        }

        /** 检查目标父节点及被移动树高叠加后是否仍满足用户配置的最大缩进层级约束。 */
        canNestUnder(node, target) {
            const tree = this.tree;
            if (!target || !tree.isNode(node) || !tree.isNode(target)) {
                return false;
            }
            const maxDepth = getMaxTreeDepth();
            if (maxDepth <= 0) {
                return true;
            }
            return tree.depthOf(target) + 1 + tree.subtreeHeightOf(node) <= maxDepth;
        }

        canNestNodesUnder(nodes, target) {
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length || !target || !this.tree.isNode(target)) {
                return false;
            }
            const rootSet = new Set(roots);
            if (rootSet.has(target)) {
                return false;
            }
            return roots.every(
                (r) =>
                    r.parentElement === target.parentElement &&
                    !this.tree.isAncestor(r, target) &&
                    this.canNestUnder(r, target)
            );
        }

        toggleCollapsedNodes(nodes) {
            const tree = this.tree;
            const list = Array.isArray(nodes) ? nodes : [nodes];
            const parents = [...new Set(list)].filter(
                (n) => tree.isNode(n) && n.hasAttribute(ATTR.hasChildren)
            );
            if (!parents.length) {
                return;
            }
            const collapse = parents.some((n) => !tree.hasCollapsedAttr(n));
            if (!collapse) {
                parents.sort((a, b) =>
                    a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
                );
                this.#expandBranches(parents);
                return;
            }
            const selectedNode = this.nodeOf(gBrowser.selectedTab);
            for (const n of parents) {
                if (selectedNode && tree.isAncestor(n, selectedNode)) {
                    const topCollapsed =
                        parents.find((p) => !tree.parentOf(p) && tree.isAncestor(p, selectedNode)) ??
                        n;
                    gBrowser.selectedTab = tree.leadOf(topCollapsed);
                }
                tree.setCollapsedAttr(n, true);
            }
            this.rebuild(true);
        }

        #clearCustomTreeColorAttrs(nodeOrTab) {
            if (!nodeOrTab) {
                return;
            }
            const tree = this.tree;
            const items = tree?.isNode?.(nodeOrTab)
                ? [...new Set([nodeOrTab, ...tree.membersOf(nodeOrTab)])]
                : [nodeOrTab];
            for (const item of items) {
                item?.removeAttribute?.(ATTR.customTreeColor);
                item?.style?.removeProperty?.("--tt-custom-tree-color");
            }
        }

        #applyNestBatch(roots, target) {
            const tree = this.tree;
            for (const r of roots) {
                this.#clearWaiter(r);
                this.#clearCustomTreeColorAttrs(r);
                tree.setParent(r, target);
                const subtree = tree.subtreeOf(r);
                const tail = tree.contiguousTailOf(target, new Set(subtree));
                if (tree.nextNode(tail) !== r) {
                    tree.moveNodesAfter(subtree, tail);
                }
            }
            tree.setCollapsedAttr(target, false);
        }

        nestNodesUnder(nodes, target) {
            const roots = this.normalizeActionRoots(nodes);
            if (!this.canNestNodesUnder(roots, target)) {
                const reason = this.#explainNestRejection(nodes, target);
                if (reason) {
                    this.notifyInvalid(reason);
                }
                return false;
            }
            this.#applyNestBatch(roots, target);
            this.rebuild();
            return true;
        }

        /** 将节点或选区移入当前工作区指定父节点层级树的最下方，并自动展开沿途被折叠的祖先以便可见。 */
        moveNodesToTreeBottom(nodes, target) {
            const roots = this.normalizeActionRoots(nodes);
            if (!this.canNestNodesUnder(roots, target)) {
                const reason = this.#explainNestRejection(nodes, target);
                if (reason) {
                    this.notifyInvalid(reason);
                }
                return;
            }
            this.#expandAncestorChain(target);
            this.nestNodesUnder(roots, target);
        }

        canNestUnderSiblingAbove(nodes) {
            return this.#planSiblingAboveNestGroups(nodes).executable.length > 0;
        }

        nestNodesUnderSiblingAbove(nodes) {
            const plan = this.#planSiblingAboveNestGroups(nodes);
            if (!plan.executable.length) {
                if (plan.rejection) {
                    this.notifyInvalid(plan.rejection);
                }
                return false;
            }
            for (const { target, roots } of plan.executable) {
                this.#applyNestBatch(roots, target);
            }
            this.rebuild();
            return true;
        }

        moveNodesOut(nodes) {
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                this.notifyInvalid({ code: "pinnedCannotNest" });
                return;
            }
            const targets = roots.filter((r) => !!tree.parentOf(r)).reverse();
            if (!targets.length) {
                this.notifyInvalid({ code: "alreadyTopLevel" });
                return;
            }
            for (const r of targets) {
                const parent = tree.parentOf(r);
                this.#clearWaiter(r);
                this.#moveSubtreeAfterTree(r, parent);
                tree.setParentId(r, tree.parentIdOf(parent));
            }
            this.rebuild();
        }

        detachNodesFromTree(nodes) {
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                this.notifyInvalid({ code: "pinnedCannotNest" });
                return;
            }
            const targets = roots.filter((r) => !!tree.parentOf(r)).reverse();
            if (!targets.length) {
                this.notifyInvalid({ code: "notInTree" });
                return;
            }
            for (const r of targets) {
                this.#clearWaiter(r);
                let root = r;
                while (tree.parentOf(root)) {
                    root = tree.parentOf(root);
                }
                this.#moveSubtreeAfterTree(r, root);
                tree.setParent(r, null);
            }
            this.rebuild();
        }

        #moveSubtreeAfterTree(node, ancestor) {
            const tree = this.tree;
            const subtree = tree.subtreeOf(node);
            const last = tree.contiguousTailOf(ancestor, new Set(subtree));
            if (tree.nextNode(last) !== node) {
                tree.moveNodesAfter(subtree, last);
            }
        }

        closeTrees(nodes) {
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                return;
            }
            const seen = new Set();
            const tabs = [];
            const collapsedHidden = [];
            const collapsedRoots = [];
            for (const r of [...roots].reverse()) {
                const isCollapsedRoot = tree.isCollapsed(r);
                const rootMembers = tree.membersOf(r);
                const descTabs = tree.tabsOf(tree.descendantsOf(r, true)).reverse();
                if (isCollapsedRoot && descTabs.length) {
                    collapsedRoots.push(...rootMembers.filter((m) => !m.closing));
                }
                for (const t of [...descTabs, ...rootMembers]) {
                    if (!seen.has(t) && !t.closing) {
                        seen.add(t);
                        tabs.push(t);
                        if (isCollapsedRoot && t.hasAttribute(ATTR.hidden)) {
                            collapsedHidden.push(t);
                        }
                    }
                }
            }
            if (tabs.length) {
                this.#runCollapsedCloseBatch(collapsedHidden, collapsedRoots, true, () =>
                    gBrowser.removeTabs(tabs, {
                        suppressWarnAboutClosingWindow: true,
                        closeWindowWithLastTab: window.gZenWorkspaces?.workspaceEnabled
                            ? window.gZenWorkspaces.shouldCloseWindow?.()
                            : undefined,
                        ttAlreadyExpanded: true,
                    })
                );
            }
        }

        closeTree(node) {
            this.closeTrees([node]);
        }

        closeChildrenOfNodes(nodes) {
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                return;
            }
            const seen = new Set();
            const tabs = [];
            for (const r of [...roots].reverse()) {
                for (const t of tree.tabsOf(tree.descendantsOf(r)).reverse()) {
                    if (!seen.has(t) && !t.closing) {
                        seen.add(t);
                        tabs.push(t);
                    }
                }
            }
            if (tabs.length) {
                gBrowser.removeTabs(tabs, {
                    suppressWarnAboutClosingWindow: true,
                    ttAlreadyExpanded: true,
                });
            }
        }

        #notifyAncestorVirtualCards(nodeOrTab) {
            const tree = this.tree;
            const start = tree.isNode(nodeOrTab) ? nodeOrTab : tree.nodeOf(nodeOrTab);
            if (!start) {
                return;
            }
            const guard = new Set([start]);
            let anc = tree.parentOf(start);
            while (anc && !guard.has(anc)) {
                guard.add(anc);
                if (anc.hasAttribute?.(ATTR.virtualGroup)) {
                    this.#pushVirtualCardUpdate(anc);
                }
                anc = tree.parentOf(anc);
            }
        }

        #pickNextManualFolderColor(section, parentNode = null) {
            const palette = Array.isArray(TREE_COLORS) && TREE_COLORS.length
                ? TREE_COLORS
                : ["#5b9bf8", "#34c77b", "#a970ff", "#f28b50", "#f06292", "#26c6da"];
            const usedBySiblings = new Set();
            if (section?.children) {
                for (const el of section.children) {
                    if (
                        !el ||
                        el.closing ||
                        !this.tree.isNode(el) ||
                        !el.hasAttribute?.(ATTR.virtualGroup) ||
                        this.tree.parentOf(el) !== (parentNode || null)
                    ) {
                        continue;
                    }
                    const hex = resolveGroupColorHex(
                        this.tree.leadOf(el)?.getAttribute?.(ATTR.virtualGroupColor) ||
                            el.getAttribute?.(ATTR.virtualGroupColor) ||
                            ""
                    );
                    if (hex) {
                        usedBySiblings.add(hex.toLowerCase());
                    }
                }
            }
            for (let step = 0; step < palette.length; step++) {
                const candidate = palette[(this.#manualFolderColorCursor + step) % palette.length];
                if (!usedBySiblings.has(String(candidate).toLowerCase())) {
                    this.#manualFolderColorCursor = (this.#manualFolderColorCursor + step + 1) % palette.length;
                    return candidate;
                }
            }
            const fallback = palette[this.#manualFolderColorCursor % palette.length];
            this.#manualFolderColorCursor = (this.#manualFolderColorCursor + 1) % palette.length;
            return fallback;
        }

        canWrapInManualVirtualFolder(nodes) {
            if (this.#stopped) {
                return false;
            }
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                return false;
            }
            const section = roots[0]?.parentElement;
            if (!section?.classList?.contains?.(SECTION_CLASS)) {
                return false;
            }
            for (const r of roots) {
                const lead = tree.leadOf(r);
                if (
                    !r.isConnected ||
                    r.closing ||
                    r.parentElement !== section ||
                    !tree.isNode(r) ||
                    tree.isTransparent(r) ||
                    !lead ||
                    lead.closing ||
                    lead.pinned
                ) {
                    return false;
                }
            }
            const firstParent = tree.parentOf(roots[0]);
            const commonParent = roots.every((r) => tree.parentOf(r) === firstParent) ? firstParent : null;
            const maxDepth = getMaxTreeDepth();
            if (maxDepth > 0) {
                const folderDepth = commonParent ? tree.depthOf(commonParent) + 1 : 0;
                if (
                    folderDepth >= maxDepth ||
                    roots.some((r) => folderDepth + 1 + tree.subtreeHeightOf(r) > maxDepth)
                ) {
                    return false;
                }
            }
            return true;
        }

        canCreateManualSubVirtualFolder(nodes) {
            if (this.#stopped) {
                return false;
            }
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (roots.length !== 1) {
                return false;
            }
            const target = roots[0];
            const lead = tree.leadOf(target);
            if (
                !target?.isConnected ||
                target.closing ||
                !target.parentElement?.classList?.contains?.(SECTION_CLASS) ||
                !tree.isNode(target) ||
                tree.isTransparent(target) ||
                !lead ||
                lead.closing ||
                lead.pinned
            ) {
                return false;
            }
            const maxDepth = getMaxTreeDepth();
            if (maxDepth > 0 && tree.depthOf(target) + 1 >= maxDepth) {
                return false;
            }
            return true;
        }

        createManualVirtualFolderWrapping(nodes, options = {}) {
            if (this.#stopped) {
                return null;
            }
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!roots.length) {
                this.notifyInvalid({ code: "pinnedCannotNest" });
                return null;
            }
            if (!this.canWrapInManualVirtualFolder(roots)) {
                const firstParent = tree.parentOf(roots[0]);
                const commonParent = roots.every((r) => tree.parentOf(r) === firstParent) ? firstParent : null;
                const maxDepth = getMaxTreeDepth();
                const folderDepth = commonParent ? tree.depthOf(commonParent) + 1 : 0;
                if (
                    maxDepth > 0 &&
                    (folderDepth >= maxDepth ||
                        roots.some((r) => folderDepth + 1 + tree.subtreeHeightOf(r) > maxDepth))
                ) {
                    this.notifyInvalid({ code: "maxDepth", maxDepth });
                } else {
                    this.notifyInvalid({ code: "pinnedCannotNest" });
                }
                return null;
            }
            const section = roots[0].parentElement;
            const firstParent = tree.parentOf(roots[0]);
            const commonParent = roots.every((r) => tree.parentOf(r) === firstParent) ? firstParent : null;
            const defaultTitle =
                String(options?.title || i18n.strings.manualFolder?.defaultName || i18n.strings.virtualGroup || "New Branch").trim();
            const isSubFolder = Boolean(commonParent);
            const rootCustomColors = !isSubFolder
                ? roots.map((r) => {
                      const lead = tree.leadOf(r);
                      return resolveGroupColorHex(
                          lead?.getAttribute?.(ATTR.customTreeColor) || r.getAttribute?.(ATTR.customTreeColor) || ""
                      );
                  })
                : [];
            const inheritedWrapperCustomColor =
                !isSubFolder &&
                rootCustomColors.length > 0 &&
                rootCustomColors[0] &&
                rootCustomColors.every((c) => c === rootCustomColors[0])
                    ? rootCustomColors[0]
                    : "";
            const ownGroupColor = isSubFolder
                ? ""
                : resolveGroupColorHex(options?.color || "") ||
                  inheritedWrapperCustomColor ||
                  this.#pickNextManualFolderColor(section, null);
            const initialTintColor = isSubFolder
                ? this.#resolveEffectiveVirtualFolderColor(commonParent)
                : ownGroupColor;
            const icons = this.#resolveColoredFolderIcons(null, "", initialTintColor);
            const sourceKey = `manual:${Date.now().toString(36)}_${++this.#aiBatchSeq}`;
            const initialEntries = this.#expandInitialVirtualEntries(roots);
            const folderTab = this.#createVirtualGroupTabCore({
                opener: null,
                anchorNode: roots[0],
                section,
                groupTitle: defaultTitle,
                cardSourceTitle: i18n.formatManualCardTitle(defaultTitle),
                sourceUrl: "",
                sourceKey,
                groupName: defaultTitle,
                groupColor: ownGroupColor,
                customTitle: defaultTitle,
                icons,
                forceAsyncIcon: true,
                initialEntries,
            });
            if (!folderTab) {
                return null;
            }
            if (inheritedWrapperCustomColor) {
                folderTab.setAttribute(ATTR.customTreeColor, inheritedWrapperCustomColor);
            }
            if (commonParent) {
                tree.setParent(folderTab, commonParent);
                if (commonParent.hasAttribute?.(ATTR.virtualGroup)) {
                    this.#populatedVirtualGroups.add(commonParent);
                }
                if (tree.hasCollapsedAttr(commonParent) || tree.hoverExpanded.has(commonParent)) {
                    tree.setCollapsedAttr(commonParent, false);
                }
            }
            let tailNode = folderTab;
            for (const r of roots) {
                this.#clearWaiter(r);
                this.#clearCustomTreeColorAttrs(r);
                const subtree = tree.subtreeOf(r).filter((n) => n && n.isConnected && !n.closing);
                if (!subtree.length) {
                    continue;
                }
                if (tree.nextNode(tailNode) !== subtree[0]) {
                    const movingMembers = tree.tabsOf(subtree);
                    tree.moveNodesAfter(movingMembers.length ? movingMembers : subtree, tailNode);
                }
                tree.setParent(r, folderTab);
                tailNode = subtree[subtree.length - 1];
            }
            this.#populatedVirtualGroups.add(folderTab);
            tree.setCollapsedAttr(folderTab, false);
            this.rebuild(true);
            this.#pushVirtualCardUpdate(folderTab, true);
            this.#notifyAncestorVirtualCards(folderTab);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            if (options?.startRename !== false) {
                this.startInlineRenameForTab(folderTab, { immediate: Boolean(options?.immediateRename) });
            }
            return folderTab;
        }

        createManualSubVirtualFolder(nodes, options = {}) {
            if (this.#stopped) {
                return null;
            }
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            const parentNode = roots[0] || null;
            if (!this.canCreateManualSubVirtualFolder(roots)) {
                const maxDepth = getMaxTreeDepth();
                if (parentNode && maxDepth > 0 && tree.depthOf(parentNode) + 1 >= maxDepth) {
                    this.notifyInvalid({ code: "maxDepth", maxDepth });
                } else if (!roots.length) {
                    this.notifyInvalid({ code: "pinnedCannotNest" });
                }
                return null;
            }
            const section = parentNode.parentElement;
            if (tree.hasCollapsedAttr(parentNode) || tree.hoverExpanded.has(parentNode)) {
                tree.setCollapsedAttr(parentNode, false);
            }
            this.#expandAncestorChain(parentNode);
            const tailNode = tree.contiguousTailOf(parentNode);
            const defaultTitle =
                String(options?.title || i18n.strings.manualFolder?.defaultName || i18n.strings.virtualGroup || "New Branch").trim();
            const inheritedTintColor = this.#resolveEffectiveVirtualFolderColor(parentNode);
            const icons = this.#resolveColoredFolderIcons(null, "", inheritedTintColor);
            const sourceKey = `manual:${Date.now().toString(36)}_${++this.#aiBatchSeq}`;
            const folderTab = this.#createVirtualGroupTabCore({
                opener: null,
                anchorNode: parentNode,
                afterNode: tailNode,
                section,
                groupTitle: defaultTitle,
                cardSourceTitle: i18n.formatManualCardTitle(defaultTitle),
                sourceUrl: "",
                sourceKey,
                groupName: defaultTitle,
                groupColor: "",
                customTitle: defaultTitle,
                icons,
                forceAsyncIcon: true,
                initialEntries: [],
            });
            if (!folderTab) {
                return null;
            }
            tree.setParent(folderTab, parentNode);
            if (parentNode.hasAttribute?.(ATTR.virtualGroup)) {
                this.#populatedVirtualGroups.add(parentNode);
            }
            this.rebuild(true);
            this.#notifyAncestorVirtualCards(folderTab);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            if (options?.startRename !== false) {
                this.startInlineRenameForTab(folderTab, { immediate: Boolean(options?.immediateRename) });
            }
            return folderTab;
        }

        renameManualVirtualFolder(tab, rawName) {
            if (this.#stopped || !tab?.isConnected || tab.closing || !tab.hasAttribute?.(ATTR.virtualGroup)) {
                return false;
            }
            const clean = String(rawName || "")
                .replace(/[\r\n\t]+/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            if (!clean) {
                return false;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (!meta) {
                return false;
            }
            meta.customTitle = clean;
            meta.groupTitle = clean;
            meta.groupName = clean;
            if (meta.sourceKey?.startsWith("manual:")) {
                meta.autoTitle = clean;
                meta.sourceTitle = i18n.formatManualCardTitle(clean);
            } else if (meta.sourceKey?.startsWith("ai:")) {
                meta.sourceTitle = i18n.formatAiCardTitle(clean);
            }
            this.#applyVirtualGroupVisuals(tab, meta);
            this.#pushVirtualCardUpdate(tab, true);
            this.#notifyAncestorVirtualCards(tab);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            return true;
        }

        #cancelPendingInlineRename() {
            if (this.#inlineRenameTimer !== null) {
                clearTimeout(this.#inlineRenameTimer);
                this.#inlineRenameTimer = null;
            }
            if (this.#activeFallbackRename) {
                const prev = this.#activeFallbackRename;
                this.#activeFallbackRename = null;
                prev.cancel?.();
            }
        }

        #mountFallbackTabInlineRename(tab) {
            if (!tab?.isConnected || tab.closing) {
                return false;
            }
            const meta = this.#getVirtualMeta(tab, true);
            const initialTitle =
                String(meta?.groupTitle || tab.zenStaticLabel || tab.getAttribute?.("label") || "").trim();
            const host = tab.querySelector?.(".tab-label-container") || tab;
            const labelEls = [...(host.querySelectorAll?.(".tab-label, .tab-text") || [])];
            const input =
                typeof document.createElementNS === "function"
                    ? document.createElementNS("http://www.w3.org/1999/xhtml", "input")
                    : document.createElement("input");
            input.type = "text";
            input.className = "tt-inline-rename-input";
            input.value = initialTitle;
            input.setAttribute?.("aria-label", initialTitle);
            for (const el of labelEls) {
                el.hidden = true;
            }
            document.documentElement?.setAttribute?.("zen-renaming-tab", "true");
            host.append(input);

            let settled = false;
            const finish = (commit) => {
                if (settled) {
                    return;
                }
                settled = true;
                if (this.#activeFallbackRename?.input === input) {
                    this.#activeFallbackRename = null;
                }
                const nextName = commit ? (String(input.value || "").trim() || initialTitle) : initialTitle;
                input.remove?.();
                for (const el of labelEls) {
                    el.hidden = false;
                }
                document.documentElement?.removeAttribute?.("zen-renaming-tab");
                if (commit && tab.isConnected && !tab.closing) {
                    this.renameManualVirtualFolder(tab, nextName);
                }
            };
            this.#activeFallbackRename = {
                tab,
                input,
                cancel: () => finish(false),
                commit: () => finish(true),
            };
            input.addEventListener?.("keydown", (ev) => {
                if (ev.isComposing || ev.keyCode === 229) {
                    return;
                }
                if (ev.key === "Enter") {
                    ev.preventDefault?.();
                    ev.stopPropagation?.();
                    finish(true);
                } else if (ev.key === "Escape") {
                    ev.preventDefault?.();
                    ev.stopPropagation?.();
                    finish(false);
                }
            });
            input.addEventListener?.("blur", () => finish(false), { once: true });
            input.focus?.({ preventScroll: true });
            input.select?.();
            return true;
        }

        isNavigatorOpen() {
            return Boolean(this.#parentNavigator?.isOpen?.());
        }

        hasActiveFallbackInlineRename() {
            return Boolean(this.#activeFallbackRename);
        }

        hasActiveInlineRename() {
            return Boolean(
                this.#activeFallbackRename || document.querySelector?.(".tt-nav-rename-input")
            );
        }

        prepareTabForInlineEdit(tab) {
            if (this.#stopped || !tab?.isConnected || tab.closing) {
                return false;
            }
            const node = this.tree.nodeOf(tab);
            if (node) {
                const parent = this.tree.parentOf(node);
                if (parent && this.tree.ancestorsCollapsed(node)) {
                    this.#expandAncestorChain(parent);
                    this.rebuild(true);
                }
            }
            if (tab.hasAttribute?.(ATTR.virtualGroup)) {
                const meta = this.#getVirtualMeta(tab, true);
                if (meta?.groupTitle) {
                    setAttr(tab, "label", meta.groupTitle);
                    try {
                        if ("label" in tab && tab.label !== meta.groupTitle) {
                            tab.label = meta.groupTitle;
                        }
                    } catch (_) {}
                }
            }
            this.#scrollTabIntoStripView(tab, "instant");
            return true;
        }

        prepareTabForIconEdit(tab) {
            if (!this.prepareTabForInlineEdit(tab)) {
                return false;
            }
            if (!tab.hasAttribute?.(ATTR.virtualGroup)) {
                return true;
            }
            const meta = this.#getVirtualMeta(tab, true);
            if (meta && !meta.customIcon) {
                const autoIcon = tab._ttAutoStaticIcon || tab.zenStaticIcon || "";
                tab._ttAutoStaticIcon = autoIcon;
                tab._ttIconEditPending = true;
                try {
                    delete tab.zenStaticIcon;
                } catch (_) {}
                const schedule =
                    typeof window.queueMicrotask === "function"
                        ? window.queueMicrotask.bind(window)
                        : (fn) => Promise.resolve().then(fn);
                schedule(() => {
                    tab._ttIconEditPending = false;
                    if (
                        !this.#stopped &&
                        tab.isConnected &&
                        !tab.closing &&
                        tab.hasAttribute?.(ATTR.virtualGroup) &&
                        !meta.customIcon &&
                        !tab.zenStaticIcon &&
                        autoIcon
                    ) {
                        tab.zenStaticIcon = autoIcon;
                    }
                });
            }
            return true;
        }

        startInlineRenameForTab(tab, { immediate = false } = {}) {
            if (this.#stopped || !tab?.isConnected || tab.closing) {
                return false;
            }
            this.#cancelPendingInlineRename();
            const activate = () => {
                this.#inlineRenameTimer = null;
                if (this.#stopped || !tab?.isConnected || tab.closing) {
                    return false;
                }
                if (this.#parentNavigator?.isOpen?.() && this.#parentNavigator.startInlineRename?.(tab)) {
                    return true;
                }
                const node = this.tree.nodeOf(tab);
                if (node) {
                    const parent = this.tree.parentOf(node);
                    if (parent && this.tree.ancestorsCollapsed(node)) {
                        this.#expandAncestorChain(parent);
                        this.rebuild(true);
                    }
                }
                this.#scrollTabIntoStripView(tab, "instant");
                if (isSidebarExpanded() && typeof window.gZenTabRenamer?.start === "function") {
                    try {
                        window.gZenTabRenamer.start({ target: tab, explicit: true });
                    } catch (_) {}
                    if (document.getElementById?.("tab-label-input")) {
                        return true;
                    }
                }
                return this.#mountFallbackTabInlineRename(tab);
            };
            if (immediate) {
                return activate();
            }
            this.#inlineRenameTimer = setTimeout(activate, 40);
            return true;
        }

        nodeOf(tab) {
            return this.tree.nodeOf(tab);
        }

        receiveState(tab, value) {
            this.store.receive(tab, value);
        }

        stateOf(tab) {
            return this.store.stateOf(tab);
        }

        clearSinePrefsOpenerTab() {
            if (this.#pendingPrefsOpenerTimer !== null) {
                clearTimeout(this.#pendingPrefsOpenerTimer);
                this.#pendingPrefsOpenerTimer = null;
            }
            this.#pendingPrefsOpenerTab = null;
        }

        noteSinePrefsOpenerTab(tab) {
            if (!this.#isSineModsTab(tab)) {
                return;
            }
            if (this.#pendingPrefsOpenerTimer !== null) {
                clearTimeout(this.#pendingPrefsOpenerTimer);
            }
            this.#pendingPrefsOpenerTab = { tab, ts: Date.now() };
            this.#pendingPrefsOpenerTimer = setTimeout(() => {
                this.#pendingPrefsOpenerTimer = null;
                this.#pendingPrefsOpenerTab = null;
            }, 1500);
        }

        openSettings(targetSectionId = "") {
            return openModSettings({ targetSectionId });
        }

        cancelAiOrganize(silent = false) {
            const controller = this.#aiAbortController;
            this.#aiAbortController = null;
            if (!controller) {
                this.#aiOrganizing = false;
                return false;
            }
            if (silent) {
                controller._ttSilentCancel = true;
            }
            try {
                controller.abort();
            } catch (_) {}
            this.#aiOrganizing = false;
            this.#parentNavigator?.refreshAiState?.();
            return true;
        }

        #isAiOrganizeEligibleNode(node) {
            if (
                !node ||
                !node.isConnected ||
                node.closing ||
                !this.tree.isNode(node) ||
                this.tree.isTransparent(node) ||
                node.hasAttribute(ATTR.virtualGroup)
            ) {
                return false;
            }
            const lead = this.tree.leadOf(node);
            return Boolean(lead && !lead.closing && !lead.pinned);
        }

        #resolveActiveWorkspaceSection(preferredSection = null) {
            const sections = [...this.tree.sections()];
            if (preferredSection && sections.includes(preferredSection)) {
                return preferredSection;
            }
            const wsStrip = window.gZenWorkspaces?.activeWorkspaceStrip;
            if (wsStrip) {
                const candidate = wsStrip.classList?.contains?.(SECTION_CLASS)
                    ? wsStrip
                    : wsStrip.querySelector?.(`.${SECTION_CLASS}`);
                if (candidate && sections.includes(candidate)) {
                    return candidate;
                }
            }
            const selNode = this.nodeOf(gBrowser.selectedTab);
            if (selNode?.parentElement && sections.includes(selNode.parentElement)) {
                return selNode.parentElement;
            }
            return sections[0] || null;
        }

        #collectAiTargetNodes(scope = "workspace", contextNodes = null) {
            const tree = this.tree;
            const list = Array.isArray(contextNodes) ? contextNodes : [];
            const firstNodeSection = list
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const section = this.#resolveActiveWorkspaceSection(firstNodeSection);
            if (!section) {
                return { section: null, nodes: [] };
            }

            const picked = new Set();
            if (scope === "selected") {
                const rawNodes = list.length
                    ? list
                    : (Array.isArray(gBrowser.selectedTabs) && gBrowser.selectedTabs.length
                          ? gBrowser.selectedTabs
                          : [gBrowser.selectedTab]
                      )
                          .map((t) => tree.nodeOf(t))
                          .filter(Boolean);
                for (const node of rawNodes) {
                    if (node.parentElement !== section || node.closing || !tree.isNode(node)) {
                        continue;
                    }
                    if (node.hasAttribute(ATTR.virtualGroup)) {
                        for (const desc of tree.descendantsOf(node)) {
                            if (this.#isAiOrganizeEligibleNode(desc)) {
                                picked.add(desc);
                            }
                        }
                        continue;
                    }
                    if (this.#isAiOrganizeEligibleNode(node)) {
                        picked.add(node);
                    }
                }
            } else {
                for (const el of section.children) {
                    if (this.#isAiOrganizeEligibleNode(el)) {
                        picked.add(el);
                    }
                }
            }

            // 按标签栏当前 DOM 顺序返回去重后的节点，便于稳定计算插入锚点
            const ordered = [];
            for (const el of section.children) {
                if (picked.has(el)) {
                    ordered.push(el);
                }
            }
            return { section, nodes: ordered };
        }

        getAiContextAvailability(contextNodes) {
            const rawNodes = Array.isArray(contextNodes) ? contextNodes : [];
            const treeCtx = this.getContextTreeInfo(rawNodes);
            const currentTreeRoot = treeCtx.currentTreeRoot;
            const renameTargetRoot = treeCtx.renameTargetRoot || currentTreeRoot;
            const currentTreeEligible = currentTreeRoot
                ? [currentTreeRoot, ...this.tree.descendantsOf(currentTreeRoot)].filter((n) =>
                      this.#isAiOrganizeEligibleNode(n)
                  )
                : [];
            const renameTreeEligible = renameTargetRoot
                ? [renameTargetRoot, ...this.tree.descendantsOf(renameTargetRoot)].filter((n) =>
                      this.#isAiOrganizeEligibleNode(n)
                  )
                : [];
            const otherExistingTreeCount = currentTreeRoot
                ? this.#collectOtherExistingTrees(currentTreeRoot.parentElement, currentTreeRoot).length
                : 0;
            const canRenameTree = Boolean(renameTargetRoot && renameTreeEligible.length >= 1);
            const canReorganizeTree = Boolean(
                currentTreeRoot &&
                    (currentTreeEligible.length >= 2 ||
                        (currentTreeEligible.length >= 1 && otherExistingTreeCount >= 1))
            );
            const selectedTargets =
                rawNodes.length > 1
                    ? this.#collectAiTargetNodes("selected", rawNodes).nodes
                    : [];
            const workspaceTargets = this.#collectAiTargetNodes("workspace", rawNodes).nodes;
            const ai = getAiOrganizer();
            const configured = Boolean(ai.readConfig()?.isConfigured);
            return {
                canRenameTree,
                isSubBranchRename: Boolean(treeCtx.isSubBranchRename),
                canReorganizeTree,
                canSelected: rawNodes.length > 1 && selectedTargets.length >= 2,
                selectedCount: rawNodes.length <= 1 ? rawNodes.length : selectedTargets.length,
                canWorkspace: workspaceTargets.length >= 2,
                configured,
                busy: this.#aiOrganizing,
                currentTreeBadge: treeCtx.currentTreeBadge,
            };
        }

        getAiButtonState() {
            const selectedTabs = Array.isArray(gBrowser.selectedTabs) ? gBrowser.selectedTabs : [];
            let selectedCount = 0;
            if (selectedTabs.length > 1) {
                const nodes = selectedTabs.map((t) => this.tree.nodeOf(t)).filter(Boolean);
                const targets = this.#collectAiTargetNodes("selected", nodes).nodes;
                if (targets.length >= 2) {
                    selectedCount = targets.length;
                }
            }
            const ai = getAiOrganizer();
            const configured = Boolean(ai.readConfig()?.isConfigured);
            return {
                busy: this.#aiOrganizing,
                configured,
                selectedCount,
            };
        }

        aiOrganizeNodes(contextNodes) {
            return this.#runAiOrganize({ scope: "selected", contextNodes });
        }

        aiOrganizeWorkspace(contextNodes = null) {
            return this.#runAiOrganize({ scope: "workspace", contextNodes });
        }

        aiRenameCurrentTree(contextNodes = null) {
            return this.#runAiRenameTree({ contextNodes, silent: false });
        }

        aiReorganizeCurrentTree(contextNodes = null) {
            return this.#runAiReorganizeTree({ contextNodes });
        }

        #topTreeRootOf(node) {
            const tree = this.tree;
            if (!node || !node.isConnected || node.closing || !tree.isNode(node)) {
                return null;
            }
            let cur = node;
            const guard = new Set();
            while (cur && !guard.has(cur)) {
                guard.add(cur);
                const parent = tree.parentOf(cur);
                if (!parent || !parent.isConnected || parent.closing || parent.parentElement !== cur.parentElement) {
                    break;
                }
                cur = parent;
            }
            return cur;
        }

        getNodeNavigatorCountBadge(node) {
            const tree = this.tree;
            if (
                !node ||
                !node.isConnected ||
                node.closing ||
                !tree.isNode(node) ||
                !node.hasAttribute(ATTR.hasChildren)
            ) {
                return null;
            }
            const lead = tree.leadOf(node);
            if (!lead || lead.closing) {
                return null;
            }
            let countText = lead.querySelector?.(".tt-count")?.textContent?.trim() || "";
            if (!countText) {
                const realDescCount = tree
                    .descendantsOf(node)
                    .filter((d) => !d.hasAttribute?.(ATTR.virtualGroup)).length;
                if (realDescCount > 0) {
                    const isVirtualSelf = Boolean(
                        node.hasAttribute?.(ATTR.virtualGroup) || lead.hasAttribute?.(ATTR.virtualGroup)
                    );
                    const total =
                        isOptEnabled(INCLUDE_PARENT_IN_COUNT, true) && !isVirtualSelf
                            ? realDescCount + 1
                            : realDescCount;
                    countText = total > 99 ? "99+" : String(total);
                }
            }
            if (!countText) {
                return null;
            }
            const userCustomColor =
                lead.style?.getPropertyValue?.("--tt-custom-tree-color")?.trim() ||
                node.style?.getPropertyValue?.("--tt-custom-tree-color")?.trim() ||
                lead.getAttribute?.(ATTR.customTreeColor)?.trim() ||
                node.getAttribute?.(ATTR.customTreeColor)?.trim() ||
                "";
            const fixedColor =
                document.documentElement?.style?.getPropertyValue?.("--tt-fixed-tree-color")?.trim() || "";
            const treeColor =
                userCustomColor ||
                fixedColor ||
                lead.style?.getPropertyValue?.("--tt-tree-color")?.trim() ||
                node.style?.getPropertyValue?.("--tt-tree-color")?.trim() ||
                "";
            return { countText, treeColor, node };
        }

        getContextTreeInfo(contextNodes = null) {
            const tree = this.tree;
            const rawList = Array.isArray(contextNodes) && contextNodes.length
                ? contextNodes
                : gBrowser.selectedTab
                  ? [tree.nodeOf(gBrowser.selectedTab)]
                  : [];
            const firstSection = rawList
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const section = this.#resolveActiveWorkspaceSection(firstSection);
            const validNodes = [];
            const seen = new Set();
            for (const n of rawList) {
                if (
                    n &&
                    !seen.has(n) &&
                    n.isConnected &&
                    !n.closing &&
                    (!section || n.parentElement === section) &&
                    tree.isNode(n) &&
                    !tree.isTransparent(n)
                ) {
                    seen.add(n);
                    validNodes.push(n);
                }
            }
            const topRoots = [];
            const seenTopRoots = new Set();
            for (const n of validNodes) {
                const top = this.#topTreeRootOf(n);
                if (top && !seenTopRoots.has(top)) {
                    seenTopRoots.add(top);
                    if (top.hasAttribute(ATTR.hasChildren) || this.#nodeHasTreeInfo(n)) {
                        topRoots.push(top);
                    }
                }
            }
            const currentTreeRoot =
                topRoots.length === 1 && topRoots[0].hasAttribute(ATTR.hasChildren)
                    ? topRoots[0]
                    : null;
            const directVirtualTarget =
                validNodes.length === 1 &&
                validNodes[0].hasAttribute(ATTR.virtualGroup) &&
                validNodes[0].hasAttribute(ATTR.hasChildren)
                    ? validNodes[0]
                    : null;
            const renameTargetRoot = directVirtualTarget || currentTreeRoot;
            const isSubBranchRename = Boolean(
                directVirtualTarget && tree.parentOf(directVirtualTarget) !== null
            );
            const directParentNodes = validNodes.filter((n) => n.hasAttribute(ATTR.hasChildren));
            const branchNode =
                directParentNodes.length === 1
                    ? directParentNodes[0]
                    : !directParentNodes.length && currentTreeRoot
                      ? currentTreeRoot
                      : null;
            return {
                section,
                validNodes,
                topRoots,
                currentTreeRoot,
                renameTargetRoot,
                isSubBranchRename,
                branchNode,
                branchTargets: directParentNodes.length
                    ? directParentNodes
                    : currentTreeRoot
                      ? [currentTreeRoot]
                      : [],
                branchBadge: branchNode ? this.getNodeNavigatorCountBadge(branchNode) : null,
                currentTreeBadge: currentTreeRoot
                    ? this.getNodeNavigatorCountBadge(currentTreeRoot)
                    : null,
                renameTargetBadge: renameTargetRoot
                    ? this.getNodeNavigatorCountBadge(renameTargetRoot)
                    : null,
            };
        }

        aiOrganizeFromNavigator() {
            if (this.#aiOrganizing) {
                this.cancelAiOrganize(false);
                return Promise.resolve(false);
            }
            const state = this.getAiButtonState();
            if (state.selectedCount >= 2) {
                const nodes = (gBrowser.selectedTabs || [])
                    .map((t) => this.tree.nodeOf(t))
                    .filter(Boolean);
                return this.aiOrganizeNodes(nodes);
            }
            return this.aiOrganizeWorkspace();
        }

        #hasTtAttribute(el) {
            if (!el?.attributes) {
                return false;
            }
            for (const attr of el.attributes) {
                const name = attr?.name ?? (Array.isArray(attr) ? attr[0] : "");
                if (typeof name === "string" && name.startsWith("tt-")) {
                    return true;
                }
            }
            return false;
        }

        #hasStoredTreeInfo(raw) {
            if (!raw) {
                return false;
            }
            try {
                const s = JSON.parse(raw);
                return Boolean(
                    s &&
                        (s.parent ||
                            s.collapsed ||
                            s.aiNamedTitle ||
                            s.virtual ||
                            s.virtualSourceKey ||
                            s.virtualOpener ||
                            s.virtualGroupColor ||
                            s.customTreeColor ||
                            (Array.isArray(s.waiting) && s.waiting.length > 0) ||
                            (Array.isArray(s.ancestors) && s.ancestors.length > 0))
                );
            } catch (_) {
                return false;
            }
        }

        #nodeHasTreeInfo(node) {
            if (!node || !node.isConnected || node.closing || !this.tree.isNode(node)) {
                return false;
            }
            if (
                this.#hasTtAttribute(node) ||
                this.tree.parentOf(node) !== null ||
                this.tree.hasChildren(node) ||
                this.#waiterEntry.has(node) ||
                (node.id && this.#waitingForParent.has(node.id))
            ) {
                return true;
            }
            for (const tab of this.tree.membersOf(node)) {
                if (
                    this.#hasTtAttribute(tab) ||
                    this.#virtualMeta.has(tab) ||
                    this.#hasStoredTreeInfo(this.store.sessionValueOf(tab))
                ) {
                    return true;
                }
            }
            return false;
        }

        getClearContextAvailability(contextNodes) {
            const treeCtx = this.getContextTreeInfo(contextNodes);
            const section = treeCtx.section;
            const disbandRoots = treeCtx.topRoots.filter(
                (r) => r.hasAttribute(ATTR.hasChildren) || this.#nodeHasTreeInfo(r)
            );
            const canSelected =
                disbandRoots.length > 0 ||
                treeCtx.validNodes.some((n) => this.#nodeHasTreeInfo(n));
            let canWorkspace = false;
            if (section) {
                for (const el of section.children) {
                    if (this.#nodeHasTreeInfo(el)) {
                        canWorkspace = true;
                        break;
                    }
                }
            }
            return {
                canSelected,
                targetCount: disbandRoots.length || (canSelected ? 1 : 0),
                isSingleCurrentTree: Boolean(treeCtx.currentTreeRoot && disbandRoots.length === 1),
                currentTreeBadge:
                    treeCtx.currentTreeRoot && disbandRoots.length === 1
                        ? treeCtx.currentTreeBadge
                        : null,
                canWorkspace,
            };
        }

        disbandTrees(contextNodes) {
            return this.#clearTreeInfo({ scope: "selected", contextNodes, wholeTree: true });
        }

        clearWorkspaceTreeInfo(contextNodes = null) {
            return this.#clearTreeInfo({ scope: "workspace", contextNodes, wholeTree: true });
        }

        getTreeColorContext(contextNodes = null) {
            const tree = this.tree;
            const ctx = this.getContextTreeInfo(contextNodes);
            const roots = ctx.topRoots.filter(
                (r) => r.hasAttribute(ATTR.hasChildren) || r.hasAttribute(ATTR.virtualGroup)
            );
            if (!roots.length) {
                return { canSetColor: false, roots: [], activeColor: "", isAuto: true };
            }
            const colors = roots.map((r) => {
                const lead = tree.leadOf(r);
                return resolveGroupColorHex(
                    lead?.getAttribute?.(ATTR.customTreeColor) ||
                        r.getAttribute?.(ATTR.customTreeColor) ||
                        ""
                );
            });
            const first = colors[0] || "";
            const allSame = colors.every((c) => c === first);
            return {
                canSetColor: true,
                roots,
                activeColor: allSame ? first : null,
                isAuto: allSame && !first,
            };
        }

        setTreeColor(contextNodes = null, colorChoice = "") {
            if (this.#stopped) {
                return 0;
            }
            const tree = this.tree;
            const { roots } = this.getTreeColorContext(contextNodes);
            if (!roots.length) {
                return 0;
            }
            const hex = colorChoice ? resolveGroupColorHex(colorChoice) : "";
            for (const root of roots) {
                const targets = [...new Set([root, ...tree.membersOf(root)])];
                const lead = tree.leadOf(root) || root;
                for (const item of targets) {
                    if (hex) {
                        item?.setAttribute?.(ATTR.customTreeColor, hex);
                    } else {
                        item?.removeAttribute?.(ATTR.customTreeColor);
                    }
                }
                if (root.hasAttribute(ATTR.virtualGroup) || lead.hasAttribute?.(ATTR.virtualGroup)) {
                    const meta = this.#getVirtualMeta(lead, true);
                    if (hex) {
                        lead.setAttribute(ATTR.virtualGroupColor, hex);
                        if (meta) {
                            meta.groupColor = hex;
                            meta.renderedFolderColor = "";
                        }
                    } else {
                        lead.removeAttribute(ATTR.virtualGroupColor);
                        if (meta) {
                            meta.groupColor = "";
                            meta.renderedFolderColor = "";
                        }
                    }
                }
            }
            this.rebuild(true);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            return roots.length;
        }

        #nodeDisplayTitleForBookmark(node) {
            const tree = this.tree;
            const lead = tree.leadOf(node) || node;
            const meta = lead?.hasAttribute?.(ATTR.virtualGroup) ? this.#getVirtualMeta(lead, false) : null;
            const title = String(
                meta?.customTitle ||
                    meta?.groupTitle ||
                    lead?.zenStaticLabel ||
                    lead?.getAttribute?.("zen-static-label") ||
                    lead?.linkedBrowser?.contentTitle ||
                    lead?.label ||
                    lead?.getAttribute?.("label") ||
                    node?.label ||
                    node?.getAttribute?.("label") ||
                    ""
            ).trim();
            return title || i18n.strings.virtualGroup || "Tabs Tree";
        }

        #extractBookmarkableTabInfo(tab, PlacesUtilsRef) {
            if (!tab || tab.closing || tab.hasAttribute?.(ATTR.virtualGroup) || tab.hasAttribute?.("zen-empty-tab")) {
                return null;
            }
            let rawUrl = "";
            try {
                rawUrl = String(tab.linkedBrowser?.currentURI?.spec || "").trim();
            } catch (_) {}
            if (!rawUrl || rawUrl === "about:blank") {
                try {
                    const ssRestore = tab.linkedBrowser?.__SS_restore_data;
                    if (Array.isArray(ssRestore?.entries) && ssRestore.entries.length) {
                        const idx = Math.max(
                            0,
                            Math.min(ssRestore.entries.length - 1, (Number(ssRestore.index) || 1) - 1)
                        );
                        rawUrl = String(ssRestore.entries[idx]?.url || "").trim();
                    }
                } catch (_) {}
            }
            if (!rawUrl || rawUrl === "about:blank") {
                try {
                    const rawState = SessionStore?.getTabState?.(tab);
                    const parsed = rawState ? JSON.parse(rawState) : null;
                    if (Array.isArray(parsed?.entries) && parsed.entries.length) {
                        const idx = Math.max(
                            0,
                            Math.min(parsed.entries.length - 1, (Number(parsed.index) || 1) - 1)
                        );
                        rawUrl = String(parsed.entries[idx]?.url || "").trim();
                    }
                } catch (_) {}
            }
            if (!rawUrl || rawUrl === "about:blank") {
                rawUrl = String(
                    tab._zenPinnedInitialState?.url || tab.getAttribute?.("zen-pinned-entry-url") || ""
                ).trim();
            }
            if (
                !rawUrl ||
                rawUrl === "about:blank" ||
                rawUrl === "about:newtab" ||
                rawUrl === "about:home" ||
                isVirtualGroupUrl(rawUrl) ||
                isModOwnedUrl(rawUrl)
            ) {
                return null;
            }
            let uri = null;
            try {
                uri = Services.io.newURI(rawUrl);
                uri = Services.io.createExposableURI(uri);
            } catch (_) {
                return null;
            }
            const spec = String(uri?.spec || "").trim();
            if (
                !spec ||
                spec === "about:blank" ||
                spec === "about:newtab" ||
                spec === "about:home" ||
                spec.startsWith("javascript:") ||
                spec.startsWith("place:") ||
                isVirtualGroupUrl(spec) ||
                isModOwnedUrl(spec)
            ) {
                return null;
            }
            try {
                new window.URL(spec);
            } catch (_) {
                return null;
            }
            const title =
                String(
                    tab.zenStaticLabel ||
                        tab.getAttribute?.("zen-static-label") ||
                        tab.linkedBrowser?.contentTitle ||
                        tab.label ||
                        tab.getAttribute?.("label") ||
                        ""
                ).trim() || spec;
            return {
                type: PlacesUtilsRef.bookmarks.TYPE_BOOKMARK,
                url: spec,
                title,
            };
        }

        #buildBookmarkEntriesForNode(node, PlacesUtilsRef) {
            if (!node || !node.isConnected || node.closing) {
                return [];
            }
            const tree = this.tree;
            const childEntries = tree
                .childrenOf(node)
                .flatMap((child) => this.#buildBookmarkEntriesForNode(child, PlacesUtilsRef));
            const lead = tree.leadOf(node) || node;
            const isVirtual = Boolean(
                node.hasAttribute?.(ATTR.virtualGroup) || lead?.hasAttribute?.(ATTR.virtualGroup)
            );
            if (isVirtual) {
                if (!childEntries.length) {
                    return [];
                }
                return [
                    {
                        type: PlacesUtilsRef.bookmarks.TYPE_FOLDER,
                        title: this.#nodeDisplayTitleForBookmark(node),
                        children: childEntries,
                    },
                ];
            }
            const ownBookmarks = tree
                .membersOf(node)
                .map((m) => this.#extractBookmarkableTabInfo(m, PlacesUtilsRef))
                .filter(Boolean);
            if (childEntries.length) {
                return [
                    {
                        type: PlacesUtilsRef.bookmarks.TYPE_FOLDER,
                        title: this.#nodeDisplayTitleForBookmark(node),
                        children: [...ownBookmarks, ...childEntries],
                    },
                ];
            }
            return ownBookmarks;
        }

        #resolveBookmarkTreeTarget(contextNodes = null) {
            const tree = this.tree;
            const ctx = this.getContextTreeInfo(contextNodes);
            const roots = this.normalizeActionRoots(ctx.validNodes);
            const hasTreeTarget = ctx.topRoots.some(
                (r) => r.hasAttribute(ATTR.hasChildren) || r.hasAttribute(ATTR.virtualGroup)
            );
            if (!hasTreeTarget || !roots.length) {
                return { canBookmark: false, defaultTitle: "", planNodes: [], singleTarget: null };
            }
            if (roots.length === 1) {
                const only = roots[0];
                const target =
                    only.hasAttribute(ATTR.hasChildren) || only.hasAttribute(ATTR.virtualGroup)
                        ? only
                        : ctx.currentTreeRoot || only;
                if (!target || (!target.hasAttribute(ATTR.hasChildren) && !target.hasAttribute(ATTR.virtualGroup))) {
                    return { canBookmark: false, defaultTitle: "", planNodes: [], singleTarget: null };
                }
                return {
                    canBookmark: true,
                    defaultTitle: this.#nodeDisplayTitleForBookmark(target),
                    planNodes: [target],
                    singleTarget: target,
                    badge: this.getNodeNavigatorCountBadge(target),
                };
            }
            const bmStrings = i18n.strings.bookmarkTree || {};
            const defaultTitle =
                ctx.topRoots.length === 1
                    ? this.#nodeDisplayTitleForBookmark(ctx.topRoots[0])
                    : bmStrings.multiDefaultName || i18n.strings.menu || "Tab Trees";
            return {
                canBookmark: true,
                defaultTitle,
                planNodes: roots,
                singleTarget: null,
                badge: null,
            };
        }

        getBookmarkTreeAvailability(contextNodes = null) {
            const resolved = this.#resolveBookmarkTreeTarget(contextNodes);
            return {
                canBookmark: resolved.canBookmark,
                isMulti: Boolean(resolved.planNodes.length > 1),
                badge: resolved.badge || null,
            };
        }

        async bookmarkTrees(contextNodes = null, dialogOptions = null) {
            if (this.#stopped) {
                return false;
            }
            const resolved = this.#resolveBookmarkTreeTarget(contextNodes);
            if (!resolved.canBookmark) {
                return false;
            }
            const bmStrings = i18n.strings.bookmarkTree || {};
            let PlacesUtilsRef = window.PlacesUtils;
            if (!PlacesUtilsRef) {
                try {
                    PlacesUtilsRef = ChromeUtils?.importESModule?.(
                        "resource://gre/modules/PlacesUtils.sys.mjs"
                    )?.PlacesUtils;
                } catch (_) {}
            }
            let PlacesUIUtilsRef = window.PlacesUIUtils;
            if (!PlacesUIUtilsRef) {
                for (const modUrl of [
                    "moz-src/browser/components/places/PlacesUIUtils.sys.mjs",
                    "resource:///modules/PlacesUIUtils.sys.mjs",
                ]) {
                    try {
                        PlacesUIUtilsRef = ChromeUtils?.importESModule?.(modUrl)?.PlacesUIUtils;
                        if (PlacesUIUtilsRef) {
                            break;
                        }
                    } catch (_) {}
                }
            }
            if (!PlacesUtilsRef?.bookmarks || !PlacesUIUtilsRef?.showBookmarkDialog) {
                return false;
            }
            const tree = this.tree;
            let children = [];
            if (resolved.singleTarget) {
                const target = resolved.singleTarget;
                const lead = tree.leadOf(target) || target;
                const isVirtual = Boolean(
                    target.hasAttribute?.(ATTR.virtualGroup) || lead?.hasAttribute?.(ATTR.virtualGroup)
                );
                const ownBookmarks = isVirtual
                    ? []
                    : tree
                          .membersOf(target)
                          .map((m) => this.#extractBookmarkableTabInfo(m, PlacesUtilsRef))
                          .filter(Boolean);
                const childEntries = tree
                    .childrenOf(target)
                    .flatMap((c) => this.#buildBookmarkEntriesForNode(c, PlacesUtilsRef));
                children = [...ownBookmarks, ...childEntries];
            } else {
                children = resolved.planNodes.flatMap((r) =>
                    this.#buildBookmarkEntriesForNode(r, PlacesUtilsRef)
                );
            }
            if (!children.length) {
                this.#noticeToast?.show(bmStrings.toastEmpty || "", { icon: "warn" });
                return false;
            }

            let folderGuid = "";
            if (dialogOptions?.skipDialog && dialogOptions?.parentGuid) {
                const created = await PlacesUtilsRef.bookmarks.insert({
                    type: PlacesUtilsRef.bookmarks.TYPE_FOLDER,
                    parentGuid: dialogOptions.parentGuid,
                    title: dialogOptions.title || resolved.defaultTitle,
                });
                folderGuid = created?.guid || "";
            } else {
                folderGuid = await PlacesUIUtilsRef.showBookmarkDialog(
                    {
                        action: "add",
                        type: "folder",
                        title: resolved.defaultTitle,
                        hiddenRows: [],
                    },
                    window.top || window
                );
            }
            if (!folderGuid) {
                return false;
            }

            try {
                await PlacesUtilsRef.bookmarks.insertTree({ guid: folderGuid, children });
            } catch (err) {
                try {
                    await PlacesUtilsRef.bookmarks.remove(folderGuid);
                } catch (_) {}
                console.error(`[Sine:${SCRIPT_NAME}] 收藏标签树失败:`, err);
                this.#noticeToast?.show(bmStrings.toastFailed || "", { icon: "warn" });
                return false;
            }

            let folderCount = 1;
            let bookmarkCount = 0;
            const countItems = (list) => {
                for (const entry of list) {
                    if (entry.type === PlacesUtilsRef.bookmarks.TYPE_FOLDER) {
                        folderCount++;
                        if (Array.isArray(entry.children)) {
                            countItems(entry.children);
                        }
                    } else if (entry.type === PlacesUtilsRef.bookmarks.TYPE_BOOKMARK) {
                        bookmarkCount++;
                    }
                }
            };
            countItems(children);
            const msg = (bmStrings.toastSuccess || "")
                .replace("{folders}", String(folderCount))
                .replace("{count}", String(bookmarkCount));
            if (msg) {
                this.#noticeToast?.show(msg, { icon: "success" });
            }
            return { guid: folderGuid, folderCount, bookmarkCount };
        }

        #resetClearedPinnedAndSourceRefs(tab, node, section) {
            const sourceKey = tab?.getAttribute?.(ATTR.virtualSourceKey);
            if (sourceKey) {
                this.#sourceGroups.get(sourceKey)?.delete?.(section);
            }
            const openerId = tab?.getAttribute?.(ATTR.virtualOpener);
            if (openerId) {
                const opener = document.getElementById(openerId);
                const rec = opener ? this.#pinnedGroups.get(opener)?.get?.(section) : null;
                if (rec?.groupTab === node || rec?.groupTab === tab) {
                    rec.groupTab = null;
                }
            }
            for (const pinnedTab of gBrowser.tabs || []) {
                if (!pinnedTab.pinned) {
                    continue;
                }
                const rec = this.#pinnedGroups.get(pinnedTab)?.get?.(section);
                if (!rec) {
                    continue;
                }
                if (rec.groupTab === node || rec.groupTab === tab) {
                    rec.groupTab = null;
                }
                if (rec.standalone === node || rec.standalone === tab) {
                    rec.standalone = null;
                }
            }
        }

        #stripNodeDecorativeDom(el) {
            if (!el) {
                return;
            }
            for (const badge of el.querySelectorAll?.(
                ".tt-twisty, .tt-count, .tt-status-dot, .tt-child-audio, .tt-folder-icon, .tt-guides"
            ) || []) {
                badge.remove();
            }
        }

        #clearTreeInfo({ scope = "workspace", contextNodes = null, wholeTree = true } = {}) {
            if (this.#stopped) {
                return 0;
            }
            const tree = this.tree;
            const list = Array.isArray(contextNodes) ? contextNodes : [];
            const firstSection = list
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const section = this.#resolveActiveWorkspaceSection(firstSection);
            const clearStrings = i18n.strings.clearTree || {};
            if (!section) {
                this.#noticeToast?.show(clearStrings.toastEmpty || "", { icon: "warn" });
                return 0;
            }

            let rawTargets;
            let disbandedTreeCount = 0;
            if (scope === "selected") {
                const fallbackSel = (
                    Array.isArray(gBrowser.selectedTabs) && gBrowser.selectedTabs.length
                        ? gBrowser.selectedTabs
                        : [gBrowser.selectedTab]
                )
                    .map((t) => tree.nodeOf(t))
                    .filter(Boolean);
                const candidates = list.length ? list : fallbackSel;
                const seen = new Set();
                rawTargets = [];
                if (wholeTree) {
                    const topRoots = [];
                    const seenRoots = new Set();
                    for (const node of candidates) {
                        if (
                            !node ||
                            !node.isConnected ||
                            node.closing ||
                            node.parentElement !== section ||
                            !tree.isNode(node) ||
                            tree.isTransparent(node)
                        ) {
                            continue;
                        }
                        const top = this.#topTreeRootOf(node);
                        if (top && !seenRoots.has(top)) {
                            seenRoots.add(top);
                            topRoots.push(top);
                        }
                    }
                    disbandedTreeCount = topRoots.length;
                    for (const root of topRoots) {
                        for (const memberNode of [root, ...tree.descendantsOf(root)]) {
                            if (
                                memberNode &&
                                !seen.has(memberNode) &&
                                memberNode.isConnected &&
                                !memberNode.closing &&
                                memberNode.parentElement === section &&
                                tree.isNode(memberNode) &&
                                !tree.isTransparent(memberNode)
                            ) {
                                seen.add(memberNode);
                                rawTargets.push(memberNode);
                            }
                        }
                    }
                } else {
                    for (const node of candidates) {
                        if (
                            node &&
                            !seen.has(node) &&
                            node.isConnected &&
                            !node.closing &&
                            node.parentElement === section &&
                            tree.isNode(node) &&
                            !tree.isTransparent(node)
                        ) {
                            seen.add(node);
                            rawTargets.push(node);
                        }
                    }
                }
            } else {
                rawTargets = [...section.children].filter(
                    (el) => !el.closing && tree.isNode(el) && !tree.isTransparent(el)
                );
            }

            const targetSet = new Set(rawTargets);
            const dirtyTargets = rawTargets.filter((n) => this.#nodeHasTreeInfo(n));
            if (!dirtyTargets.length) {
                this.#noticeToast?.show(clearStrings.toastEmpty || "", { icon: "warn" });
                return 0;
            }

            const willDestroyVirtual = wholeTree && isOptEnabled("virtualDestroyOnEmpty", true);
            const virtualTabsToClose = [];
            if (willDestroyVirtual) {
                for (const node of rawTargets) {
                    if (node.hasAttribute?.(ATTR.virtualGroup)) {
                        virtualTabsToClose.push(node);
                    }
                }
            }
            const virtualCloseSet = new Set(virtualTabsToClose);
            if (virtualCloseSet.has(gBrowser.selectedTab)) {
                const nextReal = rawTargets
                    .filter((n) => !virtualCloseSet.has(n))
                    .flatMap((n) => tree.membersOf(n))
                    .find((t) => t && t.isConnected && !t.closing && !t.hasAttribute?.(ATTR.virtualGroup));
                if (nextReal) {
                    try {
                        gBrowser.selectedTab = nextReal;
                    } catch (_) {}
                }
            }

            // 先展开/取消隐藏受影响分支，避免标签在移除树属性后仍保留 tt-hidden 不可见
            for (const node of rawTargets) {
                this.#clearAutoRenameState(node);
                if (tree.hasCollapsedAttr(node)) {
                    tree.setCollapsedAttr(node, false);
                }
                for (const desc of tree.descendantsOf(node)) {
                    desc.removeAttribute(ATTR.hidden);
                    desc.removeAttribute(ATTR.animating);
                    for (const m of tree.membersOf(desc)) {
                        m.removeAttribute(ATTR.hidden);
                        m.removeAttribute(ATTR.animating);
                    }
                }
            }

            // 局部清空（scope === "selected"）时，先记录并更新未选中直接子节点的幸存祖先指针；
            // 实际位置搬移延后到目标节点树属性清空后执行，避免已清空节点夹在幸存父子之间。
            const promotedChildren = [];
            if (scope === "selected") {
                for (const node of rawTargets) {
                    for (const child of tree.childrenOf(node)) {
                        if (targetSet.has(child)) {
                            continue;
                        }
                        let nextParent = tree.parentOf(node);
                        while (nextParent && targetSet.has(nextParent)) {
                            nextParent = tree.parentOf(nextParent);
                        }
                        tree.setParent(child, nextParent);
                        if (nextParent?.hasAttribute?.(ATTR.virtualGroup)) {
                            this.#populatedVirtualGroups.add(nextParent);
                        }
                        if (nextParent) {
                            promotedChildren.push({ child, nextParent });
                        }
                    }
                }
            }

            let clearedTabCount = 0;
            const touchedOldVirtualParents = new Set();
            const candidateSynthIds = [];

            for (const node of rawTargets) {
                const hadInfo = this.#nodeHasTreeInfo(node);
                const isVirtualShell = node.hasAttribute?.(ATTR.virtualGroup);
                const oldParent = tree.parentOf(node);
                if (oldParent && !targetSet.has(oldParent) && oldParent.hasAttribute?.(ATTR.virtualGroup)) {
                    touchedOldVirtualParents.add(oldParent);
                }

                // 必须先从 #populatedVirtualGroups 移除，再按需销毁空虚拟壳或保留
                this.#populatedVirtualGroups.delete(node);
                this.#clearWaiter(node);
                if (node.id) {
                    this.#forgetWaitingParentId(node.id);
                }

                const itemsToClean = [...new Set([node, ...tree.membersOf(node)])];
                const members = tree.membersOf(node);
                if (hadInfo && !isVirtualShell) {
                    clearedTabCount += members.length || 1;
                }

                const keepAliveVirtualShell = isVirtualShell && !virtualCloseSet.has(node);
                if (keepAliveVirtualShell) {
                    tree.setParent(node, null);
                    tree.setCollapsedAttr(node, false);
                    for (const item of itemsToClean) {
                        this.#resetClearedPinnedAndSourceRefs(item, node, section);
                        this.#populatedVirtualGroups.delete(item);
                        this.#virtualChildTargets.delete(item);
                        this.#lastCardPayloads.delete(item);
                        this.#pendingMoves.delete(item);
                        this.#pendingGrouped.delete(item);
                        this.#pendingFlashes.delete(item);
                        for (const attr of [
                            ATTR.parent,
                            ATTR.collapsed,
                            ATTR.customTreeColor,
                            ATTR.depth,
                            ATTR.hasChildren,
                            ATTR.hidden,
                            ATTR.animating,
                            ATTR.entering,
                            ATTR.twisty,
                            ATTR.guides,
                            ATTR.childStatus,
                            ATTR.dropTarget,
                        ]) {
                            item.removeAttribute?.(attr);
                        }
                        this.#stripNodeDecorativeDom(item);
                    }
                    continue;
                }

                for (const item of itemsToClean) {
                    const repairTimer = this.#virtualRepairTimers.get(item);
                    if (repairTimer !== undefined) {
                        clearTimeout(repairTimer);
                        this.#virtualRepairTimers.delete(item);
                    }
                    this.#resetClearedPinnedAndSourceRefs(item, node, section);
                    this.#populatedVirtualGroups.delete(item);
                    this.#virtualMeta.delete(item);
                    this.#lastCardPayloads.delete(item);
                    this.#virtualChildTargets.delete(item);
                    this.#virtualIconTokens.delete(item);
                    this.#spawnChain.delete(item);
                    this.#pendingMoves.delete(item);
                    this.#pendingGrouped.delete(item);
                    this.#pendingOpens.delete(item);
                    this.#pendingRestores.delete(item);
                    this.#pendingFlashes.delete(item);
                    for (const [bKey, bEntry] of [...this.#tdBatchTabs.entries()]) {
                        if (bEntry?.tab === item) {
                            this.#tdBatchTabs.delete(bKey);
                        }
                    }
                    for (const [wKey, waiters] of [...this.#tdWaitingChildren.entries()]) {
                        const kept = [];
                        for (const w of waiters) {
                            if (!w?.tab || w.tab === item) {
                                continue;
                            }
                            if (w.groupTab === item) {
                                w.groupTab = null;
                            }
                            kept.push(w);
                        }
                        if (kept.length) {
                            this.#tdWaitingChildren.set(wKey, kept);
                        } else {
                            this.#tdWaitingChildren.delete(wKey);
                        }
                    }
                    if (this.#aiNamedRegularTabs.has(item)) {
                        this.#aiNamedRegularTabs.delete(item);
                        this.#aiNamedRegularTitles.delete(item);
                        this.#restoreRegularTabTitle(item);
                    }
                    if (item.id) {
                        this.#forgetWaitingParentId(item.id);
                        this.#closedVirtualSnapshots.delete(item.id);
                        this.#deleteClosedMeta(item.id);
                        if (SYNTHETIC_TAB_ID_RE.test(item.id)) {
                            candidateSynthIds.push(item);
                        }
                    }

                    if (gBrowser.isTab(item)) {
                        try {
                            item.openerTab = null;
                        } catch (_) {}
                        this.store.clearTabState(item);
                    }
                    stripTtAttributesAndVars(item);
                    this.#stripNodeDecorativeDom(item);
                }
            }

            try {
                SessionStore?.deleteCustomWindowValue?.(window, TAB_DEPOSIT_INTENT_KEY);
            } catch (_) {}

            if (virtualTabsToClose.length) {
                let remainingRealTabs = [...(gBrowser.tabs || [])].filter(
                    (t) =>
                        t &&
                        t.isConnected &&
                        !t.closing &&
                        !virtualCloseSet.has(t) &&
                        !t.hasAttribute?.("zen-empty-tab")
                );
                if (remainingRealTabs.length === 0) {
                    try {
                        const fallbackUrl = window.BROWSER_NEW_TAB_URL || "about:newtab";
                        const fallbackTab =
                            typeof gBrowser.addTrustedTab === "function"
                                ? gBrowser.addTrustedTab(fallbackUrl, { inBackground: false })
                                : gBrowser.addTab?.(fallbackUrl, {
                                      inBackground: false,
                                      triggeringPrincipal:
                                          Services.scriptSecurityManager.getSystemPrincipal(),
                                  });
                        if (fallbackTab) {
                            gBrowser.selectedTab = fallbackTab;
                            remainingRealTabs = [fallbackTab];
                        }
                    } catch (_) {}
                }
                if (remainingRealTabs.length > 0) {
                    for (const vTab of virtualTabsToClose) {
                        if (vTab.isConnected && !vTab.closing) {
                            try {
                                gBrowser.removeTab(vTab, {
                                    animate: false,
                                    suppressWarnAboutClosingWindow: true,
                                    closeWindowWithLastTab: false,
                                });
                            } catch (_) {}
                        }
                    }
                }
            }

            for (const vp of touchedOldVirtualParents) {
                this.#populatedVirtualGroups.add(vp);
            }

            for (const el of candidateSynthIds) {
                const sid = el.id;
                if (!sid) {
                    continue;
                }
                const escaped = typeof CSS?.escape === "function" ? CSS.escape(sid) : sid;
                const stillReferenced = document.querySelector?.(`[tt-parent="${escaped}"]`);
                if (!stillReferenced) {
                    el.removeAttribute("id");
                }
            }

            for (const { child, nextParent } of promotedChildren) {
                if (
                    !child.isConnected ||
                    child.closing ||
                    !nextParent.isConnected ||
                    nextParent.closing ||
                    child.parentElement !== section ||
                    nextParent.parentElement !== section
                ) {
                    continue;
                }
                const subtree = tree.subtreeOf(child);
                const tail = tree.contiguousTailOf(nextParent, new Set(subtree));
                if (tree.nextNode(tail) !== child) {
                    tree.moveNodesAfter(subtree, tail);
                }
            }

            this.rebuild(true);
            this.#parentNavigator?.refresh?.();
            this.#parentNavigator?.refreshBulkState?.();
            this.#parentNavigator?.refreshAiState?.();

            const effectiveCount = Math.max(1, clearedTabCount);
            const tpl =
                scope === "selected"
                    ? disbandedTreeCount === 1 && clearStrings.toastCurrent
                        ? clearStrings.toastCurrent
                        : clearStrings.toastSelected || "Disbanded tab tree ({n} tabs)"
                    : clearStrings.toastWorkspace || "Disbanded all tab trees ({n} tabs)";
            this.#noticeToast?.show(tpl.replace("{n}", String(effectiveCount)), {
                icon: "success",
                duration: 2800,
            });
            return effectiveCount;
        }

        #readSavedCreatedAt(tab) {
            try {
                const raw = SessionStore?.getCustomTabValue?.(tab, CREATED_AT_STORE_KEY);
                const val = Number(raw);
                return Number.isFinite(val) && val > 0 ? val : 0;
            } catch (_) {
                return 0;
            }
        }

        #writeSavedCreatedAt(tab, ts) {
            if (!tab || tab.closing || !Number.isFinite(ts) || ts <= 0) {
                return;
            }
            try {
                SessionStore?.setCustomTabValue?.(tab, CREATED_AT_STORE_KEY, String(Math.round(ts)));
            } catch (_) {}
        }

        #ensureTabCreatedAt(tab, { fallbackTs = 0, overwrite = false } = {}) {
            if (!tab || !gBrowser.isTab(tab)) {
                return 0;
            }
            if (!this.#tabCreatedSeq.has(tab)) {
                this.#tabCreatedSeq.set(tab, this.#nextCreatedSeq++);
            }
            if (!overwrite) {
                const cached = this.#tabCreatedTimes.get(tab);
                if (Number.isFinite(cached) && cached > 0) {
                    return cached;
                }
                const saved = this.#readSavedCreatedAt(tab);
                if (saved > 0) {
                    this.#tabCreatedTimes.set(tab, saved);
                    return saved;
                }
            }
            const nativeAccess = Number(tab.lastAccessed);
            const now = Date.now();
            const ts =
                fallbackTs > 0
                    ? fallbackTs
                    : Number.isFinite(nativeAccess) && nativeAccess > 0 && nativeAccess < now
                      ? nativeAccess
                      : now;
            this.#tabCreatedTimes.set(tab, ts);
            this.#writeSavedCreatedAt(tab, ts);
            return ts;
        }

        #recordTabLastAccess(tab, ts = Date.now()) {
            if (!tab || !gBrowser.isTab(tab)) {
                return 0;
            }
            const nativeAccess = Number(tab.lastAccessed);
            const resolved = Math.max(
                Number.isFinite(nativeAccess) && nativeAccess > 0 ? nativeAccess : 0,
                Number.isFinite(ts) && ts > 0 ? ts : 0,
                this.#tabLastAccessTimes.get(tab) || 0
            );
            if (resolved > 0) {
                this.#tabLastAccessTimes.set(tab, resolved);
            }
            return resolved;
        }

        #getViewCountWindow() {
            let raw = DEFAULT_VIEW_COUNT_WINDOW;
            try {
                raw = Services?.prefs?.getStringPref?.(
                    `${PREF_BRANCH}viewCountWindow`,
                    DEFAULT_VIEW_COUNT_WINDOW
                );
            } catch (_) {}
            return resolveViewCountWindow(raw);
        }

        getViewCountWindowInfo() {
            return this.#getViewCountWindow();
        }

        #pruneViewEventsList(events, now = Date.now()) {
            const list = Array.isArray(events) ? events : [];
            const cutoff = now - VIEW_COUNT_RETENTION_MS;
            const maxFuture = now + 60000;
            const kept = [];
            let dirty = false;
            let prev = -Infinity;
            let sorted = true;
            for (let i = 0; i < list.length; i++) {
                const rawTs = Number(list[i]);
                if (!Number.isFinite(rawTs) || rawTs < cutoff || rawTs > maxFuture) {
                    dirty = true;
                    continue;
                }
                const ts = Math.round(rawTs);
                if (ts < prev) {
                    sorted = false;
                }
                prev = ts;
                kept.push(ts);
            }
            if (!sorted) {
                kept.sort((a, b) => a - b);
                dirty = true;
            }
            if (kept.length > MAX_TAB_VIEW_EVENTS) {
                kept.splice(0, kept.length - MAX_TAB_VIEW_EVENTS);
                dirty = true;
            }
            return { events: kept, dirty };
        }

        #mergeViewEvents(a, b, now = Date.now()) {
            if (!b?.length) {
                return this.#pruneViewEventsList(a, now).events;
            }
            if (!a?.length) {
                return this.#pruneViewEventsList(b, now).events;
            }
            const lastSaved = a[a.length - 1];
            const combined = [...a, ...b.filter((ts) => ts > lastSaved)];
            return this.#pruneViewEventsList(combined, now).events;
        }

        #readSavedViewEvents(tab, now = Date.now()) {
            try {
                const raw = SessionStore?.getCustomTabValue?.(tab, VIEW_COUNT_STORE_KEY);
                if (raw === "" || raw === null || raw === undefined) {
                    return null;
                }
                const str = String(raw).trim();
                if (!str.startsWith("{")) {
                    return null;
                }
                const parsed = JSON.parse(str);
                if (!parsed || typeof parsed !== "object" || !Number.isFinite(parsed.b)) {
                    return null;
                }
                let cur = Math.round(parsed.b);
                const rawEvents = [cur];
                let droppedDelta = false;
                if (Array.isArray(parsed.d)) {
                    for (const delta of parsed.d) {
                        if (Number.isFinite(delta) && delta >= 0) {
                            cur += Math.round(delta);
                            rawEvents.push(cur);
                        } else {
                            droppedDelta = true;
                        }
                    }
                }
                const { events, dirty } = this.#pruneViewEventsList(rawEvents, now);
                return { events, dirty: dirty || droppedDelta };
            } catch (_) {
                return null;
            }
        }

        #writeSavedViewEvents(tab, events) {
            if (!tab || tab.closing || window.closed || this.#stopped) {
                return;
            }
            try {
                if (!Array.isArray(events) || !events.length) {
                    SessionStore?.deleteCustomTabValue?.(tab, VIEW_COUNT_STORE_KEY);
                    return;
                }
                const list = events.length > MAX_TAB_VIEW_EVENTS
                    ? events.slice(events.length - MAX_TAB_VIEW_EVENTS)
                    : events;
                const b = Math.round(list[0]);
                const d = [];
                let prev = b;
                for (let i = 1; i < list.length; i++) {
                    const cur = Math.max(prev, Math.round(list[i]));
                    d.push(cur - prev);
                    prev = cur;
                }
                const payload = d.length ? { v: 2, b, d } : { v: 2, b };
                SessionStore?.setCustomTabValue?.(
                    tab,
                    VIEW_COUNT_STORE_KEY,
                    JSON.stringify(payload)
                );
            } catch (_) {}
        }

        #ensureTabViewEvents(tab, { initialCount = 0, now = Date.now() } = {}) {
            if (!tab || !gBrowser.isTab(tab)) {
                return [];
            }
            const cached = this.#tabViewCounts.get(tab);
            if (Array.isArray(cached)) {
                const { events, dirty } = this.#pruneViewEventsList(cached, now);
                if (dirty) {
                    this.#tabViewCounts.set(tab, events);
                    this.#writeSavedViewEvents(tab, events);
                }
                return events;
            }
            const saved = this.#readSavedViewEvents(tab, now);
            if (saved) {
                this.#tabViewCounts.set(tab, saved.events);
                if (saved.dirty) {
                    this.#writeSavedViewEvents(tab, saved.events);
                }
                return saved.events;
            }
            const count =
                Number.isFinite(initialCount) && initialCount > 0
                    ? Math.min(MAX_TAB_VIEW_EVENTS, Math.floor(initialCount))
                    : 0;
            const events = count > 0 ? Array(count).fill(Math.round(now)) : [];
            this.#tabViewCounts.set(tab, events);
            if (events.length) {
                this.#writeSavedViewEvents(tab, events);
            }
            return events;
        }

        #countViewEventsInWindow(events, { now = Date.now(), windowMs = this.#getViewCountWindow().ms } = {}) {
            if (!Array.isArray(events) || !events.length) {
                return 0;
            }
            const winMs = Number.isFinite(windowMs) && windowMs > 0
                ? Math.min(VIEW_COUNT_RETENTION_MS, windowMs)
                : VIEW_COUNT_RETENTION_MS;
            const cutoff = Math.max(now - VIEW_COUNT_RETENTION_MS, now - winMs);
            let count = 0;
            for (let i = events.length - 1; i >= 0; i--) {
                if (events[i] >= cutoff) {
                    count++;
                } else {
                    break;
                }
            }
            return count;
        }

        #incrementTabViewCount(tab, ts = Date.now()) {
            if (!tab || !gBrowser.isTab(tab) || tab.closing || window.closed || this.#stopped) {
                return 0;
            }
            const now = Number.isFinite(ts) && ts > 0 ? Math.round(ts) : Date.now();
            const current = this.#ensureTabViewEvents(tab, { initialCount: 0, now });
            const nextList = [...current, now];
            const { events } = this.#pruneViewEventsList(nextList, now);
            this.#tabViewCounts.set(tab, events);
            this.#writeSavedViewEvents(tab, events);
            return this.#countViewEventsInWindow(events, { now });
        }

        getTabViewCount(tab, opts = {}) {
            if (!tab || !gBrowser.isTab(tab)) {
                return 0;
            }
            const now = Number.isFinite(opts?.now) ? opts.now : Date.now();
            const windowMs = Number.isFinite(opts?.windowMs)
                ? opts.windowMs
                : this.#getViewCountWindow().ms;
            const events = this.#ensureTabViewEvents(tab, {
                initialCount: tab === gBrowser?.selectedTab ? 1 : 0,
                now,
            });
            return this.#countViewEventsInWindow(events, { now, windowMs });
        }

        #maybeAutoPromoteByViewCount(tab, now = Date.now()) {
            if (
                this.#stopped ||
                window.closed ||
                !isOptEnabled("autoSortByViewCount", false) ||
                !tab ||
                !gBrowser.isTab(tab) ||
                tab.closing ||
                tab.initializing ||
                this.#pendingOpens.has(tab) ||
                (this.#pendingRestores.has(tab) && Boolean(this.store.rawSessionValueOf(tab))) ||
                !tab.isConnected ||
                tab.pinned ||
                tab.hasAttribute("zen-essential")
            ) {
                return false;
            }
            const tree = this.tree;
            const node = tree.nodeOf(tab);
            if (
                !node ||
                !tree.isNode(node) ||
                tree.isTransparent(node) ||
                node.hasAttribute(ATTR.virtualGroup)
            ) {
                return false;
            }
            const lead = tree.leadOf(node);
            if (!lead || lead.closing || lead.pinned) {
                return false;
            }
            const section = node.parentElement;
            if (!section?.classList?.contains?.(SECTION_CLASS)) {
                return false;
            }
            const windowMs = this.#getViewCountWindow().ms;
            const nodeViewCount = (targetNode) => {
                const members = tree.membersOf(targetNode).filter((m) => m && m.isConnected && !m.closing);
                if (!members.length) {
                    return 0;
                }
                return Math.max(...members.map((m) => this.getTabViewCount(m, { now, windowMs })));
            };
            const myCount = nodeViewCount(node);
            if (myCount <= 0) {
                return false;
            }
            const myParent = tree.parentOf(node);
            const topPlacementOrder = !myParent ? getTreeStandaloneOrder() : "mixed";
            const iAmRootTree = !myParent && Boolean(node.hasAttribute(ATTR.virtualGroup) || tree.hasChildren(node));
            let insertBeforeNode = null;
            for (let cur = node.previousElementSibling; cur; cur = cur.previousElementSibling) {
                if (cur.closing || !tree.isNode(cur) || tree.isTransparent(cur)) {
                    continue;
                }
                if (myParent && cur === myParent) {
                    break;
                }
                const curLead = tree.leadOf(cur);
                if (!curLead || curLead.closing || curLead.pinned || cur.hasAttribute(ATTR.virtualGroup)) {
                    break;
                }
                if (tree.parentOf(cur) !== myParent) {
                    continue;
                }
                if (!myParent && topPlacementOrder !== "mixed") {
                    const curIsRootTree = Boolean(cur.hasAttribute(ATTR.virtualGroup) || tree.hasChildren(cur));
                    if (topPlacementOrder === "trees-first" && !iAmRootTree && curIsRootTree) {
                        break;
                    }
                    if (topPlacementOrder === "standalone-first" && iAmRootTree && !curIsRootTree) {
                        break;
                    }
                }
                if (nodeViewCount(cur) < myCount) {
                    insertBeforeNode = cur;
                } else {
                    break;
                }
            }
            if (!insertBeforeNode) {
                return false;
            }
            const subtree = tree.subtreeOf(node).filter((n) => n && n.isConnected && !n.closing);
            if (!subtree.length || subtree.includes(insertBeforeNode)) {
                return false;
            }
            tree.moveNodesBefore(subtree, insertBeforeNode);
            this.rebuild(true);
            this.store.persistAll();
            this.#parentNavigator?.refresh?.();
            return true;
        }

        getTabSortTimestamp(tab, field = "accessed") {
            const created = this.#ensureTabCreatedAt(tab);
            const seq = this.#tabCreatedSeq.get(tab) || 0;
            if (field === "created") {
                return { ts: created, seq };
            }
            const nativeAccess = Number(tab?.lastAccessed);
            const cachedAccess = this.#tabLastAccessTimes.get(tab) || 0;
            const accessed = Math.max(
                Number.isFinite(nativeAccess) && nativeAccess > 0 ? nativeAccess : 0,
                cachedAccess,
                created
            );
            return { ts: accessed, seq };
        }

        getTabSortMetric(tab, field = "accessed") {
            const viewCount = this.getTabViewCount(tab);
            const timeKey = this.getTabSortTimestamp(tab, field === "created" ? "created" : "accessed");
            if (field === "views") {
                return {
                    primary: viewCount,
                    sub: timeKey.ts,
                    seq: timeKey.seq,
                    timestamp: timeKey.ts,
                    viewCount,
                };
            }
            return {
                primary: timeKey.ts,
                sub: 0,
                seq: timeKey.seq,
                timestamp: timeKey.ts,
                viewCount,
            };
        }

        #compareSortKeys(aKey, bKey, order) {
            const aVal = aKey.primary ?? aKey.ts ?? 0;
            const bVal = bKey.primary ?? bKey.ts ?? 0;
            const diff = order === "asc" ? aVal - bVal : bVal - aVal;
            if (diff !== 0) {
                return diff;
            }
            const aSub = aKey.sub ?? 0;
            const bSub = bKey.sub ?? 0;
            const subDiff = order === "asc" ? aSub - bSub : bSub - aSub;
            if (subDiff !== 0) {
                return subDiff;
            }
            const seqDiff = order === "asc" ? aKey.seq - bKey.seq : bKey.seq - aKey.seq;
            return seqDiff || aKey.domIdx - bKey.domIdx;
        }

        #collectSortableWorkspaceContext(contextNodes = null) {
            const tree = this.tree;
            const list = Array.isArray(contextNodes) ? contextNodes : [];
            const firstSection = list
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const section = this.#resolveActiveWorkspaceSection(firstSection);
            if (!section) {
                return { section: null, allSectionNodes: [], sortableNodes: [], virtualNodes: [] };
            }
            const allSectionNodes = [...section.children].filter(
                (el) => !el.closing && tree.isNode(el) && !tree.isTransparent(el)
            );
            const sortableNodes = [];
            const virtualNodes = [];
            for (const node of allSectionNodes) {
                if (node.hasAttribute(ATTR.virtualGroup)) {
                    virtualNodes.push(node);
                    continue;
                }
                const lead = tree.leadOf(node);
                if (lead && !lead.closing && !lead.pinned) {
                    sortableNodes.push(node);
                }
            }
            return { section, allSectionNodes, sortableNodes, virtualNodes };
        }

        getSortedTabsInSection(section, modeOrOpts = DEFAULT_SORT_MODE) {
            const tree = this.tree;
            const mode = parseSortModeSpec(modeOrOpts);
            if (!section) {
                return { mode, items: [] };
            }
            const items = [];
            let domIdx = 0;
            for (const el of section.children) {
                if (
                    el.closing ||
                    !tree.isNode(el) ||
                    tree.isTransparent(el) ||
                    el.hasAttribute(ATTR.virtualGroup)
                ) {
                    continue;
                }
                for (const tab of tree.membersOf(el)) {
                    if (!tab || tab.closing || tab.pinned) {
                        continue;
                    }
                    const metric = this.getTabSortMetric(tab, mode.field);
                    items.push({
                        tab,
                        viewCount: metric.viewCount,
                        timestamp: metric.timestamp,
                        primary: metric.primary,
                        ts: metric.primary,
                        sub: metric.sub,
                        seq: metric.seq,
                        domIdx: domIdx++,
                    });
                }
            }
            items.sort((a, b) => this.#compareSortKeys(a, b, mode.order));
            return { mode, items };
        }

        getSortViewAvailability(contextNodes = null) {
            if (this.#stopped) {
                return { canView: false };
            }
            const { sortableNodes } = this.#collectSortableWorkspaceContext(contextNodes);
            if (sortableNodes.length > 0) {
                return { canView: true };
            }
            for (const sec of this.tree.sections()) {
                if (this.getSortedTabsInSection(sec).items.length > 0) {
                    return { canView: true };
                }
            }
            return { canView: false };
        }

        openSortViewInNavigator(modeOrOpts = DEFAULT_SORT_MODE) {
            if (this.#stopped) {
                return false;
            }
            const nav = this.#ensureParentNavigator();
            if (!nav?.openInSortMode) {
                return false;
            }
            const openNow = () => {
                if (!this.#stopped) {
                    nav.openInSortMode(modeOrOpts, { lock: true });
                }
            };
            if (typeof window.requestAnimationFrame === "function") {
                const rafId = window.requestAnimationFrame(() => {
                    this.#pendingRafs.delete(rafId);
                    openNow();
                });
                this.#pendingRafs.add(rafId);
                return true;
            }
            return Boolean(openNow());
        }

        toggleNavigatorFromShortcut() {
            if (this.#stopped) {
                return false;
            }
            const nav = this.#ensureParentNavigator();
            return Boolean(nav?.toggleFromShortcut?.());
        }

        toggleNavigatorFromToolbar() {
            return this.toggleNavigatorFromShortcut();
        }

        canDropInNavigator(rawSource, spec = {}) {
            if (this.#stopped || !rawSource || !spec) {
                return { ok: false };
            }
            const tree = this.tree;
            const sourceNode = tree.isNode(rawSource) ? rawSource : tree.nodeOf(rawSource);
            if (!sourceNode?.isConnected || sourceNode.closing || !tree.isNode(sourceNode) || tree.isTransparent(sourceNode)) {
                return { ok: false };
            }
            const section = sourceNode.parentElement;
            if (!section?.classList?.contains?.(SECTION_CLASS)) {
                return { ok: false };
            }
            const movingSubtree = tree.subtreeOf(sourceNode).filter((n) => n && n.isConnected && !n.closing);
            const movingSet = new Set(movingSubtree);
            const maxDepth = getMaxTreeDepth();
            const subtreeHeight = tree.subtreeHeightOf(sourceNode);
            const resolveNode = (raw) => (raw ? (tree.isNode(raw) ? raw : tree.nodeOf(raw)) : null);

            if (spec.mode === "inside") {
                const targetNode = resolveNode(spec.targetNode);
                if (!targetNode?.isConnected || targetNode.closing || !tree.isNode(targetNode)) {
                    return { ok: false };
                }
                if (targetNode === sourceNode) {
                    return { ok: false, noop: true };
                }
                if (targetNode.parentElement !== section) {
                    return { ok: false, reason: { code: "crossWorkspace" } };
                }
                if (movingSet.has(targetNode) || tree.isAncestor(sourceNode, targetNode)) {
                    return { ok: false, reason: { code: "selfDescendant" } };
                }
                const targetDepth = tree.depthOf(targetNode);
                if (maxDepth > 0 && targetDepth + 1 + subtreeHeight > maxDepth) {
                    return { ok: false, reason: { code: "maxDepth", maxDepth } };
                }
                return { ok: true, sourceNode, targetNode, chosenParent: targetNode, movingSubtree, movingSet };
            }

            if (spec.mode === "before" || spec.mode === "after") {
                const refNode = resolveNode(spec.mode === "before" ? spec.targetNode : spec.anchorNode);
                const chosenParent = resolveNode(spec.parentNode);
                if (!refNode?.isConnected || refNode.closing || !tree.isNode(refNode)) {
                    return { ok: false };
                }
                if (refNode.parentElement !== section || (chosenParent && chosenParent.parentElement !== section)) {
                    return { ok: false, reason: { code: "crossWorkspace" } };
                }
                if (refNode === sourceNode && tree.parentOf(sourceNode) === chosenParent) {
                    return { ok: false, noop: true };
                }
                if (
                    movingSet.has(refNode) ||
                    (chosenParent && (movingSet.has(chosenParent) || tree.isAncestor(sourceNode, chosenParent)))
                ) {
                    return { ok: false, reason: { code: "selfDescendant" } };
                }
                const newDepth = chosenParent ? tree.depthOf(chosenParent) + 1 : 0;
                if (maxDepth > 0 && newDepth + subtreeHeight > maxDepth) {
                    return { ok: false, reason: { code: "maxDepth", maxDepth } };
                }
                return {
                    ok: true,
                    sourceNode,
                    refNode,
                    chosenParent,
                    afterHeadOnly: Boolean(spec.afterHeadOnly),
                    movingSubtree,
                    movingSet,
                };
            }

            return { ok: false };
        }

        repositionNodeFromNavigator(rawSource, spec = {}) {
            const check = this.canDropInNavigator(rawSource, spec);
            if (!check.ok) {
                if (check.reason && !check.noop) {
                    this.notifyInvalid(check.reason);
                }
                return check;
            }
            const tree = this.tree;
            const { sourceNode, chosenParent, movingSubtree, movingSet } = check;
            if (!movingSubtree.length) {
                return { ok: false };
            }

            const oldParent = tree.parentOf(sourceNode);
            this.#clearWaiter(sourceNode);

            if (spec.mode === "inside") {
                const { targetNode } = check;
                const tail = tree.contiguousTailOf(targetNode, movingSet);
                if (tree.nextNode(tail) !== sourceNode) {
                    tree.moveNodesAfter(movingSubtree, tail);
                }
                tree.setParent(sourceNode, targetNode);
            } else if (spec.mode === "before") {
                const { refNode } = check;
                if (tree.nextNode(movingSubtree.at(-1)) !== refNode) {
                    tree.moveNodesBefore(movingSubtree, refNode);
                }
                tree.setParent(sourceNode, chosenParent);
            } else if (spec.mode === "after") {
                const { refNode, afterHeadOnly } = check;
                const anchor = afterHeadOnly ? refNode : tree.contiguousTailOf(refNode, movingSet);
                if (tree.nextNode(anchor) !== sourceNode) {
                    tree.moveNodesAfter(movingSubtree, anchor);
                }
                tree.setParent(sourceNode, chosenParent);
            }
            if (tree.parentOf(sourceNode)) {
                this.#clearCustomTreeColorAttrs(sourceNode);
            }

            // 若原虚拟父分组因此清空且配置了自动销毁，标记为曾承载子标签以便 rebuild 回收
            if (oldParent && oldParent !== chosenParent && oldParent.hasAttribute?.(ATTR.virtualGroup)) {
                if (!tree.hasChildren(oldParent)) {
                    this.#resetClearedPinnedAndSourceRefs(oldParent, oldParent, sourceNode.parentElement);
                    if (isOptEnabled("virtualDestroyOnEmpty", true)) {
                        this.#populatedVirtualGroups.add(oldParent);
                    } else {
                        this.#populatedVirtualGroups.delete(oldParent);
                    }
                }
            }

            const selectedNode = gBrowser.selectedTab ? tree.nodeOf(gBrowser.selectedTab) : null;
            if (chosenParent && selectedNode && movingSet.has(selectedNode)) {
                this.#expandAncestorChain(chosenParent);
            }

            this.rebuild(true);
            this.#parentNavigator?.refresh?.();
            return { ok: true, leadTab: tree.leadOf(sourceNode) };
        }

        getSortWorkspaceAvailability(contextNodes = null) {
            const { sortableNodes } = this.#collectSortableWorkspaceContext(contextNodes);
            return {
                canSort: sortableNodes.length >= 2,
                count: sortableNodes.length,
            };
        }

        #activeSortConfirmCleanup = null;

        #closeSortConfirmModal(reason = "dismiss") {
            const fn = this.#activeSortConfirmCleanup;
            this.#activeSortConfirmCleanup = null;
            if (typeof fn === "function") {
                try {
                    fn(reason);
                } catch (_) {}
            }
        }

        #resolveSortConfirmAnchor(anchor = "tabbar") {
            if (anchor === "navigator") {
                return document.getElementById("tt-parent-navigator") || null;
            }
            return (
                document.getElementById("navigator-toolbox") ||
                document.getElementById("zen-tabs-wrapper") ||
                document.getElementById("tabbrowser-tabs") ||
                gBrowser?.tabContainer ||
                null
            );
        }

        requestSortWorkspaceTabs(modeOrOpts = DEFAULT_SORT_MODE, contextNodes = null, opts = {}) {
            if (this.#stopped) {
                return false;
            }
            const mode = parseSortModeSpec(modeOrOpts);
            const sortStrings = i18n.strings.tabSort || {};
            const { section, allSectionNodes, sortableNodes, virtualNodes } =
                this.#collectSortableWorkspaceContext(contextNodes);
            if (!section || sortableNodes.length < 2) {
                this.#noticeToast?.show(sortStrings.sortEmpty || "", { icon: "warn" });
                return false;
            }

            const onClose = typeof opts?.onClose === "function" ? opts.onClose : null;
            const hasWorkspaceTrees =
                virtualNodes.length > 0 ||
                allSectionNodes.some(
                    (n) => n.hasAttribute(ATTR.hasChildren) || Boolean(this.tree.parentOf(n))
                );
            if (!hasWorkspaceTrees) {
                this.#closeSortConfirmModal("replace");
                this.sortWorkspaceTabs(mode.id, contextNodes, { preserveTree: false });
                if (onClose) {
                    try {
                        onClose("direct");
                    } catch (_) {}
                }
                return true;
            }

            this.#closeSortConfirmModal("replace");

            const anchorKind = opts?.anchor === "navigator" ? "navigator" : "tabbar";
            const anchorEl = this.#resolveSortConfirmAnchor(anchorKind);

            const create = (tag, className, text) => {
                const el = document.createElement(tag);
                if (className) el.className = className;
                if (text !== undefined) el.textContent = text;
                return el;
            };

            const overlay = create("div", "tt-sort-confirm-overlay");
            overlay.id = "tt-sort-confirm-overlay";
            overlay.setAttribute("role", "dialog");
            overlay.setAttribute("aria-modal", "true");
            overlay.setAttribute("data-anchor", anchorKind);
            overlay.lang = i18n.locale;
            overlay.dir = i18n.isRtl ? "rtl" : "ltr";

            const card = create("div", "tt-sort-confirm-card");
            const header = create("div", "tt-sort-confirm-header");
            const titleEl = create("div", "tt-sort-confirm-title", sortStrings.confirmTitle || sortStrings.menuSubmenu || "Sort tabs");
            const modeLabel = sortStrings[mode.labelKey] || mode.id;
            const subtitleEl = create(
                "div",
                "tt-sort-confirm-subtitle",
                (sortStrings.confirmModeFmt || "{mode}").replace("{mode}", modeLabel)
            );
            header.append(titleEl, subtitleEl);

            const optionsEl = create("div", "tt-sort-confirm-options");
            const makeOption = (choice, titleText, descText) => {
                const btn = create("button", "tt-sort-confirm-option");
                btn.type = "button";
                btn.setAttribute("data-choice", choice);
                const optTitle = create("span", "tt-sort-confirm-option-title", titleText);
                const optDesc = create("span", "tt-sort-confirm-option-desc", descText);
                btn.append(optTitle, optDesc);
                return btn;
            };

            const preserveBtn = makeOption(
                "preserve",
                sortStrings.confirmPreserveTitle || "Keep tree structure",
                sortStrings.confirmPreserveDesc || "Sort trees as whole units, then sort siblings within each parent using subtree totals."
            );
            const flattenBtn = makeOption(
                "flatten",
                sortStrings.confirmFlattenTitle || "Disband trees and sort",
                sortStrings.confirmFlattenDesc || "Flatten all trees in the workspace and sort all tabs linearly."
            );
            optionsEl.append(preserveBtn, flattenBtn);

            const footer = create("div", "tt-sort-confirm-footer");
            const cancelBtn = create(
                "button",
                "tt-sort-confirm-cancel",
                sortStrings.confirmCancel || i18n.strings.ai?.cancel || "Cancel"
            );
            cancelBtn.type = "button";
            footer.append(cancelBtn);

            card.append(header, optionsEl, footer);
            overlay.append(card);

            const positionOverlay = () => {
                if (anchorKind === "navigator") {
                    overlay.setAttribute("data-side", anchorEl?.dataset?.side || "left");
                }
                const rect = anchorEl?.getBoundingClientRect?.();
                if (rect && rect.width > 0 && rect.height > 0) {
                    overlay.style.left = `${Math.round(rect.left)}px`;
                    overlay.style.top = `${Math.round(rect.top)}px`;
                    overlay.style.width = `${Math.round(rect.width)}px`;
                    overlay.style.height = `${Math.round(rect.height)}px`;
                    overlay.style.right = "auto";
                    overlay.style.bottom = "auto";
                } else {
                    overlay.style.left = "0";
                    overlay.style.top = "0";
                    overlay.style.right = "0";
                    overlay.style.bottom = "0";
                    overlay.style.width = "";
                    overlay.style.height = "";
                }
            };
            positionOverlay();

            if (anchorEl) {
                anchorEl.setAttribute("tt-sort-confirm-blur", "true");
            }
            document.documentElement.append(overlay);

            let closed = false;
            const onKeyDown = (ev) => {
                if (ev.key !== "Escape") return;
                ev.preventDefault();
                ev.stopPropagation();
                finish("cancel");
            };
            const onResize = () => positionOverlay();
            const finish = (outcome) => {
                if (closed) return;
                closed = true;
                if (this.#activeSortConfirmCleanup === finish) {
                    this.#activeSortConfirmCleanup = null;
                }
                window.removeEventListener("keydown", onKeyDown, true);
                window.removeEventListener("resize", onResize);
                if (anchorEl) {
                    anchorEl.removeAttribute("tt-sort-confirm-blur");
                }
                overlay.remove();
                if (outcome === "preserve") {
                    this.sortWorkspaceTabs(mode.id, contextNodes, { preserveTree: true });
                } else if (outcome === "flatten") {
                    this.sortWorkspaceTabs(mode.id, contextNodes, { preserveTree: false });
                }
                if (onClose) {
                    try {
                        onClose(outcome);
                    } catch (_) {}
                }
            };

            this.#activeSortConfirmCleanup = finish;
            window.addEventListener("keydown", onKeyDown, true);
            window.addEventListener("resize", onResize);

            overlay.addEventListener("click", (ev) => {
                if (ev.target === overlay) {
                    ev.stopPropagation();
                    finish("cancel");
                }
            });
            card.addEventListener("click", (ev) => ev.stopPropagation());
            preserveBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                finish("preserve");
            });
            flattenBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                finish("flatten");
            });
            cancelBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                finish("cancel");
            });

            try {
                preserveBtn.focus?.({ preventScroll: true });
            } catch (_) {}

            return true;
        }

        sortWorkspaceTabs(modeOrOpts = DEFAULT_SORT_MODE, contextNodes = null, { preserveTree = false } = {}) {
            if (this.#stopped) {
                return 0;
            }
            const tree = this.tree;
            const mode = parseSortModeSpec(modeOrOpts);
            const sortStrings = i18n.strings.tabSort || {};
            const { section, allSectionNodes, sortableNodes, virtualNodes } =
                this.#collectSortableWorkspaceContext(contextNodes);
            if (!section || sortableNodes.length < 2) {
                this.#noticeToast?.show(sortStrings.sortEmpty || "", { icon: "warn" });
                return 0;
            }

            let tabCount = 0;

            if (preserveTree) {
                const treeNodes = allSectionNodes.filter((node) => {
                    if (node.hasAttribute(ATTR.virtualGroup)) return true;
                    const lead = tree.leadOf(node);
                    return Boolean(lead && !lead.closing && !lead.pinned);
                });
                const treeNodeSet = new Set(treeNodes);
                const domIndexMap = new Map();
                treeNodes.forEach((node, idx) => domIndexMap.set(node, idx));

                const childrenByParent = new Map();
                const roots = [];
                for (const node of treeNodes) {
                    const parent = tree.parentOf(node);
                    if (parent && parent !== node && treeNodeSet.has(parent)) {
                        let kids = childrenByParent.get(parent);
                        if (!kids) {
                            kids = [];
                            childrenByParent.set(parent, kids);
                        }
                        kids.push(node);
                    } else {
                        roots.push(node);
                    }
                }

                const collectSubtreeTabs = (node, acc) => {
                    if (!node.hasAttribute(ATTR.virtualGroup)) {
                        for (const m of tree.membersOf(node)) {
                            if (m && m.isConnected && !m.closing && !m.pinned) {
                                acc.push(m);
                            }
                        }
                    }
                    const kids = childrenByParent.get(node);
                    if (kids) {
                        for (const child of kids) {
                            collectSubtreeTabs(child, acc);
                        }
                    }
                };

                const subtreeKeys = new Map();
                for (const node of treeNodes) {
                    const subtreeTabs = [];
                    collectSubtreeTabs(node, subtreeTabs);
                    const metricTabs = subtreeTabs.length
                        ? subtreeTabs
                        : tree.membersOf(node).filter((m) => m && m.isConnected && !m.closing);
                    const metrics = metricTabs.map((m) => this.getTabSortMetric(m, mode.field));
                    let primary = 0;
                    let sub = 0;
                    let seq = 0;
                    if (metrics.length) {
                        if (mode.field === "views") {
                            primary = metrics.reduce((sum, m) => sum + m.primary, 0);
                            sub = Math.max(...metrics.map((m) => m.sub));
                            seq = Math.max(...metrics.map((m) => m.seq));
                        } else if (mode.order === "asc") {
                            primary = Math.min(...metrics.map((m) => m.primary));
                            sub = Math.min(...metrics.map((m) => m.sub));
                            seq = Math.min(...metrics.map((m) => m.seq));
                        } else {
                            primary = Math.max(...metrics.map((m) => m.primary));
                            sub = Math.max(...metrics.map((m) => m.sub));
                            seq = Math.max(...metrics.map((m) => m.seq));
                        }
                    }
                    subtreeKeys.set(node, {
                        primary,
                        sub,
                        seq,
                        domIdx: domIndexMap.get(node) ?? 0,
                    });
                }

                const orderedNodes = [];
                const visit = (node) => {
                    orderedNodes.push(node);
                    const kids = childrenByParent.get(node);
                    if (kids && kids.length > 1) {
                        kids.sort((a, b) =>
                            this.#compareSortKeys(subtreeKeys.get(a), subtreeKeys.get(b), mode.order)
                        );
                    }
                    if (kids) {
                        for (const child of kids) visit(child);
                    }
                };
                const placementOrder = getTreeStandaloneOrder();
                const isRootTree = (node) =>
                    Boolean(node.hasAttribute(ATTR.virtualGroup) || (childrenByParent.get(node)?.length > 0));
                roots.sort((a, b) => {
                    if (placementOrder !== "mixed") {
                        const aTree = isRootTree(a);
                        const bTree = isRootTree(b);
                        if (aTree !== bTree) {
                            return placementOrder === "trees-first" ? (aTree ? -1 : 1) : (aTree ? 1 : -1);
                        }
                    }
                    return this.#compareSortKeys(subtreeKeys.get(a), subtreeKeys.get(b), mode.order);
                });
                for (const root of roots) visit(root);

                const firstAnchor = treeNodes.find((n) => n.isConnected && n.parentElement === section);
                if (orderedNodes.length) {
                    const firstMembers = tree
                        .membersOf(orderedNodes[0])
                        .filter((m) => m && m.isConnected && !m.closing);
                    if (firstAnchor && firstAnchor !== orderedNodes[0] && firstMembers.length) {
                        tree.moveNodesBefore(firstMembers, firstAnchor);
                    }
                    for (let i = 1; i < orderedNodes.length; i++) {
                        const prevNode = orderedNodes[i - 1];
                        const curNode = orderedNodes[i];
                        const curMembers = tree
                            .membersOf(curNode)
                            .filter((m) => m && m.isConnected && !m.closing);
                        if (
                            prevNode?.isConnected &&
                            curMembers.length &&
                            tree.nextNode(prevNode) !== curNode
                        ) {
                            tree.moveNodesAfter(curMembers, prevNode);
                        }
                    }
                }

                tabCount = sortableNodes.reduce((sum, node) => {
                    const members = tree.membersOf(node).filter((m) => m && m.isConnected && !m.closing);
                    return sum + (members.length || 1);
                }, 0);
            } else {
                const entries = sortableNodes.map((node, domIdx) => {
                    const members = tree.membersOf(node).filter((m) => m && m.isConnected && !m.closing);
                    const metrics = members.map((m) => this.getTabSortMetric(m, mode.field));
                    const pick = mode.field === "created" ? Math.min : Math.max;
                    const primary = pick(...metrics.map((m) => m.primary));
                    const sub = pick(...metrics.map((m) => m.sub));
                    const seq = pick(...metrics.map((m) => m.seq));
                    return { node, members, key: { primary, sub, seq, domIdx } };
                });
                entries.sort((a, b) => this.#compareSortKeys(a.key, b.key, mode.order));

                const willDestroyVirtual = isOptEnabled("virtualDestroyOnEmpty", true);
                const firstLead = tree.leadOf(entries[0].node);
                if (
                    willDestroyVirtual &&
                    firstLead &&
                    virtualNodes.includes(gBrowser.selectedTab)
                ) {
                    try {
                        gBrowser.selectedTab = firstLead;
                    } catch (_) {}
                }

                // 按要求展平当前工作区树关系并展开所有被折叠分支，以便严格按顺序重排
                for (const node of allSectionNodes) {
                    this.#clearWaiter(node);
                    if (node.id) {
                        this.#forgetWaitingParentId(node.id);
                    }
                    if (tree.hasCollapsedAttr(node)) {
                        tree.setCollapsedAttr(node, false);
                    }
                    node.removeAttribute(ATTR.hidden);
                    node.removeAttribute(ATTR.animating);
                    node.removeAttribute(ATTR.entering);
                    for (const m of tree.membersOf(node)) {
                        m.removeAttribute(ATTR.hidden);
                        m.removeAttribute(ATTR.animating);
                        m.removeAttribute(ATTR.entering);
                        this.#spawnChain.delete(m);
                    }
                    if (tree.parentOf(node)) {
                        tree.setParent(node, null);
                    }
                }
                for (const vNode of virtualNodes) {
                    if (willDestroyVirtual) {
                        this.#populatedVirtualGroups.add(vNode);
                    } else {
                        this.#populatedVirtualGroups.delete(vNode);
                    }
                    this.#resetClearedPinnedAndSourceRefs(vNode, vNode, section);
                }

                const firstAnchor = sortableNodes.find((n) => n.isConnected && n.parentElement === section);
                if (firstAnchor && firstAnchor !== entries[0].node && entries[0].members.length) {
                    tree.moveNodesBefore(entries[0].members, firstAnchor);
                }
                for (let i = 1; i < entries.length; i++) {
                    const prevNode = entries[i - 1].node;
                    const cur = entries[i];
                    if (
                        prevNode?.isConnected &&
                        cur.members.length &&
                        tree.nextNode(prevNode) !== cur.node
                    ) {
                        tree.moveNodesAfter(cur.members, prevNode);
                    }
                }
                tabCount = entries.reduce((sum, e) => sum + (e.members.length || 1), 0);
            }

            try {
                Services.prefs.setStringPref(`${PREF_BRANCH}sortTabsMode`, mode.id);
            } catch (_) {}

            this.rebuild(true);
            this.#parentNavigator?.refresh?.();
            this.#parentNavigator?.refreshBulkState?.();
            this.#parentNavigator?.refreshAiState?.();
            this.#parentNavigator?.refreshSortState?.();

            const modeLabel = sortStrings[mode.labelKey] || mode.id;
            const tpl = sortStrings.sortSuccessFmt || "Sorted {n} tabs by {mode}";
            this.#noticeToast?.show(
                tpl.replace("{n}", String(tabCount)).replace("{mode}", modeLabel),
                { icon: "success", duration: 2800 }
            );
            return tabCount;
        }

        #formatAiErrorMessage(err) {
            try {
                return getAiOrganizer().formatErrorMessage(err, i18n.strings.ai);
            } catch (fmtErr) {
                return String(err?.message || err || fmtErr?.message || "Unknown AI error").slice(0, 240);
            }
        }

        /**
         * 捕获发起 AI 请求时刻的标签快照（锚定底层真实 <tab> 元素、所属工作区、初始父节点与全量已存标签集合），
         * 确保在漫长的推理期间若发生：关闭标签、新建子标签/独立标签、固定标签、切换工作区、跨工作区移动、
         * 分屏组合/拆分或用户手动拖拽归组，落盘应用阶段均能无损协调而不产生幽灵组或误伤新标签。
         */
        #captureAiRunSnapshot(section, nodes, extraAllowedParents = null) {
            const tree = this.tree;
            const preExistingTabs = new Set(gBrowser.tabs || []);
            const snapshotNodeSet = new Set(nodes || []);
            const allowedInitialParents = new Set(nodes || []);
            if (extraAllowedParents) {
                for (const p of extraAllowedParents) {
                    if (p) allowedInitialParents.add(p);
                }
            }
            for (const el of section?.children || []) {
                if (el?.hasAttribute?.(ATTR.virtualGroup)) {
                    allowedInitialParents.add(el);
                }
            }
            let targetWorkspaceId = "";
            for (const n of nodes || []) {
                const ws = tree.leadOf(n)?.getAttribute?.("zen-workspace-id") || "";
                if (ws) {
                    targetWorkspaceId = ws;
                    break;
                }
            }
            const records = (nodes || []).map((node, idx) => {
                const members = tree.membersOf(node).filter(Boolean);
                const lead = members[0] || tree.leadOf(node) || null;
                return {
                    id: idx + 1,
                    initialNode: node,
                    tabs: members,
                    leadTab: lead,
                    initialParentNode: tree.parentOf(node),
                    initialWorkspaceId: lead?.getAttribute?.("zen-workspace-id") || targetWorkspaceId,
                };
            });
            return {
                section,
                targetWorkspaceId,
                preExistingTabs,
                snapshotNodeSet,
                allowedInitialParents,
                records,
            };
        }

        #resolveLiveAiSnapshot(snapshot) {
            const tree = this.tree;
            const section = snapshot?.section;
            const nodeById = new Map();
            const aliveSet = new Set();
            const claimedNodes = new Set();
            const unsplitPeersByPrimary = new Map();
            if (!section?.isConnected || !Array.isArray(snapshot?.records)) {
                return { nodeById, aliveSet, unsplitPeersByPrimary };
            }
            const targetWs = snapshot.targetWorkspaceId || "";
            for (const rec of snapshot.records) {
                const liveNodesForEntry = [];
                for (const t of rec.tabs || []) {
                    if (
                        !t ||
                        !t.isConnected ||
                        t.closing ||
                        !gBrowser.isTab(t) ||
                        t.pinned ||
                        t.hasAttribute?.("zen-essential") ||
                        t.hasAttribute?.("zen-empty-tab") ||
                        t.hasAttribute?.("zen-glance-tab")
                    ) {
                        continue;
                    }
                    const curWs = t.getAttribute?.("zen-workspace-id") || "";
                    if (targetWs && curWs && curWs !== targetWs) {
                        continue;
                    }
                    const liveNode = tree.nodeOf(t);
                    if (
                        !liveNode ||
                        !liveNode.isConnected ||
                        liveNode.closing ||
                        liveNode.parentElement !== section ||
                        !tree.isNode(liveNode) ||
                        liveNode.hasAttribute?.(ATTR.virtualGroup)
                    ) {
                        continue;
                    }
                    const curParent = tree.parentOf(liveNode);
                    if (
                        curParent &&
                        curParent !== rec.initialParentNode &&
                        !snapshot.allowedInitialParents.has(curParent)
                    ) {
                        // AI 运行期间用户已主动将该标签拖入外部新建树，尊重用户最新操作，不再覆盖其归属
                        continue;
                    }
                    if (!liveNodesForEntry.includes(liveNode)) {
                        liveNodesForEntry.push(liveNode);
                    }
                }
                const unclaimed = liveNodesForEntry.filter((n) => !claimedNodes.has(n));
                if (!unclaimed.length) {
                    continue;
                }
                const primary = unclaimed[0];
                claimedNodes.add(primary);
                nodeById.set(rec.id, primary);
                aliveSet.add(primary);
                if (unclaimed.length > 1) {
                    const extras = unclaimed.slice(1);
                    for (const exNode of extras) {
                        claimedNodes.add(exNode);
                        aliveSet.add(exNode);
                    }
                    unsplitPeersByPrimary.set(primary, extras);
                }
            }
            return { nodeById, aliveSet, unsplitPeersByPrimary };
        }

        #collectSpawnedAndPromoteExternalChildren(survivingOrdered, aliveSet, snapshot) {
            const tree = this.tree;
            const section = snapshot?.section;
            const preExistingTabs = snapshot?.preExistingTabs;
            const spawnedBranchesByParent = new Map();
            const isNewlyOpenedNode = (n) => {
                if (!preExistingTabs || !preExistingTabs.size) return false;
                const l = tree.leadOf(n);
                return Boolean(l && !preExistingTabs.has(l));
            };
            for (const node of survivingOrdered) {
                for (const child of tree.childrenOf(node)) {
                    if (aliveSet.has(child)) {
                        continue;
                    }
                    if (
                        isNewlyOpenedNode(child) &&
                        child.isConnected &&
                        !child.closing &&
                        child.parentElement === section
                    ) {
                        const branchNodes = tree
                            .subtreeOf(child)
                            .filter(
                                (sub) =>
                                    sub &&
                                    sub.isConnected &&
                                    !sub.closing &&
                                    sub.parentElement === section &&
                                    !aliveSet.has(sub)
                            );
                        if (branchNodes.length) {
                            let list = spawnedBranchesByParent.get(node);
                            if (!list) {
                                list = [];
                                spawnedBranchesByParent.set(node, list);
                            }
                            list.push({ rootChild: child, branchNodes });
                            continue;
                        }
                    }
                    let nextParent = tree.parentOf(node);
                    while (nextParent && aliveSet.has(nextParent)) {
                        nextParent = tree.parentOf(nextParent);
                    }
                    tree.setParent(child, nextParent);
                    if (nextParent?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#populatedVirtualGroups.add(nextParent);
                    }
                }
            }
            return spawnedBranchesByParent;
        }

        #attachUnsplitAndSpawnedAfterNode({
            node,
            parentForPeers,
            parentForSpawned,
            placementTail,
            section,
            unsplitPeersByPrimary,
            spawnedBranchesByParent,
        }) {
            const tree = this.tree;
            let tail = placementTail;
            const extras = unsplitPeersByPrimary?.get(node) || [];
            for (const peer of extras) {
                if (!peer.isConnected || peer.closing || peer.parentElement !== section) {
                    continue;
                }
                const peerMembers = tree.membersOf(peer);
                tree.setParent(peer, parentForPeers);
                if (tail?.isConnected && tree.nextNode(tail) !== peer) {
                    tree.moveNodesAfter(peerMembers, tail);
                }
                tail = peerMembers[peerMembers.length - 1] || peer;
            }
            const spawnedList = spawnedBranchesByParent?.get(node) || [];
            for (const { rootChild, branchNodes } of spawnedList) {
                const validSub = branchNodes.filter(
                    (sub) => sub.isConnected && !sub.closing && sub.parentElement === section
                );
                if (!validSub.length || !rootChild.isConnected || rootChild.closing) {
                    continue;
                }
                tree.setParent(rootChild, parentForSpawned);
                const flatTabs = tree.tabsOf(validSub);
                if (flatTabs.length && tail?.isConnected) {
                    if (tree.nextNode(tail) !== validSub[0]) {
                        tree.moveNodesAfter(validSub, tail);
                    }
                    const lastSub = validSub[validSub.length - 1];
                    const lastMembers = tree.membersOf(lastSub);
                    tail = lastMembers[lastMembers.length - 1] || lastSub;
                }
            }
            return tail;
        }

        #applyAiOrganizedGroups({
            section,
            sourceNodes,
            snapshot = null,
            groups,
            ungrouped = [],
            scope = "workspace",
        }) {
            const tree = this.tree;
            if (!section?.isConnected) {
                return { groupCount: 0, tabCount: 0 };
            }
            const effectiveSnapshot =
                snapshot || this.#captureAiRunSnapshot(section, sourceNodes);
            const { nodeById, aliveSet, unsplitPeersByPrimary } =
                this.#resolveLiveAiSnapshot(effectiveSnapshot);
            if (aliveSet.size < 2) {
                return { groupCount: 0, tabCount: aliveSet.size };
            }

            // 按存活节点过滤计划树：若有标签页在请求期间被关闭/固定/移往其他工作区，安全提升其存活子节点到上一层
            const countFilteredReal = (list) =>
                (list || []).reduce(
                    (acc, entry) =>
                        acc +
                        (entry.folder
                            ? countFilteredReal(entry.children)
                            : 1 + countFilteredReal(entry.children)),
                    0
                );
            const filterItems = (items) => {
                const out = [];
                for (const item of items || []) {
                    const children = filterItems(item.children);
                    if (item.folder) {
                        if (countFilteredReal(children) >= 2) {
                            out.push({
                                folder: true,
                                name: item.name,
                                children,
                            });
                        } else if (children.length) {
                            out.push(...children);
                        }
                        continue;
                    }
                    if (nodeById.has(item.id)) {
                        out.push({ id: item.id, children });
                    } else {
                        out.push(...children);
                    }
                }
                return out;
            };

            const targetWs = effectiveSnapshot.targetWorkspaceId || "";
            const survivingOrdered = [];
            const existingVirtualNodes = [];
            for (const el of section.children) {
                if (aliveSet.has(el)) {
                    survivingOrdered.push(el);
                } else if (!el.closing && el.hasAttribute?.(ATTR.virtualGroup)) {
                    const elWs = el.getAttribute?.("zen-workspace-id") || "";
                    if (!targetWs || !elWs || elWs === targetWs) {
                        existingVirtualNodes.push(el);
                    }
                }
            }
            const spawnedBranchesByParent = this.#collectSpawnedAndPromoteExternalChildren(
                survivingOrdered,
                aliveSet,
                effectiveSnapshot
            );

            const countEffectiveBranchItems = (items) =>
                (items || []).reduce((acc, it) => {
                    if (it.folder) {
                        return acc + countEffectiveBranchItems(it.children);
                    }
                    const node = nodeById.get(it.id);
                    const extraCnt = (unsplitPeersByPrimary.get(node)?.length || 0) +
                        (spawnedBranchesByParent.get(node)?.length || 0);
                    return acc + 1 + extraCnt + countEffectiveBranchItems(it.children);
                }, 0);

            const validGroups = [];
            const validUngrouped = filterItems(ungrouped);
            for (const g of groups || []) {
                const items = filterItems(g.items);
                if (!items.length) {
                    continue;
                }
                // 全工作区整理模式下，若某组因中途关页仅剩孤立单标签（且无新衍生子页），直接转为独立标签避免单标签空壳组
                if (
                    scope === "workspace" &&
                    countEffectiveBranchItems(items) === 1 &&
                    (groups.length > 1 || validUngrouped.length > 0)
                ) {
                    validUngrouped.push(...items);
                    continue;
                }
                validGroups.push({ name: g.name, color: g.color, items });
            }
            if (!validGroups.length && validUngrouped.length < 2) {
                return { groupCount: 0, tabCount: 0, sortedStandalone: false };
            }

            let insertAfter = null;
            let insertBefore = null;
            let topAncestor = survivingOrdered[0] || null;
            while (topAncestor) {
                const parent = tree.parentOf(topAncestor);
                if (!parent || parent.parentElement !== section) {
                    break;
                }
                topAncestor = parent;
            }
            if (topAncestor && !aliveSet.has(topAncestor)) {
                insertAfter = tree.contiguousTailOf(topAncestor, aliveSet);
            } else {
                insertBefore = topAncestor;
            }

            const selectedBefore = gBrowser.selectedTab;
            const touchedOldVirtualParents = new Set();
            for (const node of survivingOrdered) {
                this.#clearWaiter(node);
                tree.hoverExpanded?.delete?.(node);
                for (let anc = tree.parentOf(node); anc; anc = tree.parentOf(anc)) {
                    if (anc.hasAttribute(ATTR.virtualGroup)) {
                        this.#populatedVirtualGroups.add(anc);
                        touchedOldVirtualParents.add(anc);
                    }
                }
                if (tree.hasCollapsedAttr(node)) {
                    tree.setCollapsedAttr(node, false);
                }
                const itemsToClean = [...new Set([node, ...tree.membersOf(node)])];
                for (const item of itemsToClean) {
                    if (this.#aiNamedRegularTabs.has(item)) {
                        this.#aiNamedRegularTabs.delete(item);
                        this.#aiNamedRegularTitles.delete(item);
                        this.#restoreRegularTabTitle(item);
                    }
                    item.removeAttribute(ATTR.hidden);
                    item.removeAttribute(ATTR.animating);
                    item.removeAttribute(ATTR.entering);
                    this.#resetClearedPinnedAndSourceRefs(item, node, section);
                    this.#spawnChain.delete(item);
                    this.#pendingMoves.delete(item);
                    this.#pendingGrouped.delete(item);
                    this.#pendingFlashes.delete(item);
                    if (item.id) {
                        this.#waitingForParent.delete(item.id);
                    }
                }
                tree.setParent(node, null);
            }

            const willDestroyVirtual = isOptEnabled("virtualDestroyOnEmpty", true);
            const candidateEmptyVirtuals =
                scope === "workspace"
                    ? existingVirtualNodes
                    : [...touchedOldVirtualParents];
            if (scope === "workspace") {
                for (const vNode of candidateEmptyVirtuals) {
                    if (tree.parentOf(vNode)?.hasAttribute?.(ATTR.virtualGroup)) {
                        tree.setParent(vNode, null);
                    }
                }
            } else {
                const emptySet = new Set(candidateEmptyVirtuals.filter((v) => !tree.hasChildren(v)));
                for (const vNode of emptySet) {
                    if (emptySet.has(tree.parentOf(vNode))) {
                        tree.setParent(vNode, null);
                    }
                }
            }
            for (const vNode of candidateEmptyVirtuals) {
                if (!tree.hasChildren(vNode)) {
                    this.#resetClearedPinnedAndSourceRefs(vNode, vNode, section);
                    if (willDestroyVirtual) {
                        this.#populatedVirtualGroups.add(vNode);
                    } else {
                        this.#populatedVirtualGroups.delete(vNode);
                    }
                }
            }

            const liveMaxDepth = getMaxTreeDepth();
            const maxSubDepth = liveMaxDepth > 0 ? liveMaxDepth : Infinity;
            const batchId = `${Date.now().toString(36)}_${++this.#aiBatchSeq}`;
            const {
                createdGroupCount,
                firstCreatedGroupTab,
                firstPlacedLead,
                iconPromises,
            } = this.#materializeAiGroupsAndStandalone({
                groups: validGroups,
                ungrouped: validUngrouped,
                section,
                nodeById,
                maxSubDepth,
                batchId,
                insertAfter,
                insertBefore,
                unsplitPeersByPrimary,
                spawnedBranchesByParent,
            });

            if (
                selectedBefore?.hasAttribute?.(ATTR.virtualGroup) &&
                !tree.hasChildren(selectedBefore) &&
                (firstPlacedLead || firstCreatedGroupTab)
            ) {
                try {
                    gBrowser.selectedTab = firstPlacedLead || firstCreatedGroupTab;
                } catch (_) {}
            }

            this.rebuild(true);
            for (const el of section.children) {
                if (el.hasAttribute?.(ATTR.virtualGroup) && el.getAttribute?.(ATTR.virtualSourceKey)?.startsWith(`ai:${batchId}_`)) {
                    this.#pushVirtualCardUpdate(el, true);
                    this.#recordTreeAutoRenameBaseline(el);
                }
            }
            return {
                groupCount: createdGroupCount,
                tabCount: aliveSet.size,
                sortedStandalone: createdGroupCount === 0 && validUngrouped.length >= 2,
                iconPromises,
            };
        }

        #buildOrderedAiTopPlan({
            groups,
            ungrouped,
            section,
            nodeById,
            unsplitPeersByPrimary,
            spawnedBranchesByParent,
            placementOrder = getTreeStandaloneOrder(),
        }) {
            const tree = this.tree;
            const now = Date.now();
            const windowMs = this.#getViewCountWindow?.()?.ms || 0;
            const selectedTab = gBrowser?.selectedTab || null;

            const collectNodeTabs = (node, out) => {
                if (!node || !node.isConnected || node.closing || node.parentElement !== section) {
                    return;
                }
                for (const m of tree.membersOf(node)) {
                    if (m && m.isConnected && !m.closing && !m.pinned) {
                        out.push(m);
                    }
                }
                for (const peer of unsplitPeersByPrimary?.get(node) || []) {
                    if (peer && peer.isConnected && !peer.closing) {
                        for (const m of tree.membersOf(peer)) {
                            if (m && m.isConnected && !m.closing && !m.pinned) {
                                out.push(m);
                            }
                        }
                    }
                }
                for (const branchSubtree of spawnedBranchesByParent?.get(node) || []) {
                    for (const sn of Array.isArray(branchSubtree) ? branchSubtree : [branchSubtree]) {
                        if (sn && sn.isConnected && !sn.closing && !sn.hasAttribute?.(ATTR.virtualGroup)) {
                            for (const m of tree.membersOf(sn)) {
                                if (m && m.isConnected && !m.closing && !m.pinned) {
                                    out.push(m);
                                }
                            }
                        }
                    }
                }
            };

            const computeTabsMetric = (tabs) => {
                if (!tabs.length) {
                    return {
                        createdTs: 0,
                        createdSeq: 0,
                        maxViews: 0,
                        sumViews: 0,
                        effectiveViews: 0,
                        accessedTs: 0,
                        hasActive: false,
                    };
                }
                let createdTs = 0;
                let createdSeq = 0;
                let maxViews = 0;
                let sumViews = 0;
                let accessedTs = 0;
                let hasActive = false;
                for (const t of tabs) {
                    const cKey = this.getTabSortTimestamp(t, "created");
                    const aKey = this.getTabSortTimestamp(t, "accessed");
                    const vCnt = this.getTabViewCount(t, windowMs > 0 ? { now, windowMs } : { now });
                    if (cKey.ts > createdTs) createdTs = cKey.ts;
                    if (cKey.seq > createdSeq) createdSeq = cKey.seq;
                    if (aKey.ts > accessedTs) accessedTs = aKey.ts;
                    if (vCnt > maxViews) maxViews = vCnt;
                    sumViews += vCnt;
                    if (selectedTab && t === selectedTab) hasActive = true;
                }
                return {
                    createdTs,
                    createdSeq,
                    maxViews,
                    sumViews,
                    effectiveViews: maxViews + 0.35 * (sumViews - maxViews),
                    accessedTs,
                    hasActive,
                };
            };

            const computeTiedRankNorm = (values, epsilon) => {
                const n = values.length;
                const out = new Array(n).fill(0);
                if (n <= 1) return out;
                const idxs = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
                let start = 0;
                while (start < n) {
                    let end = start;
                    while (end + 1 < n && Math.abs(values[idxs[end + 1]] - values[idxs[start]]) <= epsilon) {
                        end++;
                    }
                    const avgRank = (start + end) / (2 * (n - 1));
                    for (let k = start; k <= end; k++) {
                        out[idxs[k]] = avgRank;
                    }
                    start = end + 1;
                }
                return out;
            };

            const sortSiblings = (entries) => {
                if (entries.length <= 1) return entries;
                const createdList = entries.map((e) => e.metrics.createdTs);
                const viewsList = entries.map((e) => e.metrics.effectiveViews);
                const minC = Math.min(...createdList);
                const maxC = Math.max(...createdList);
                const minV = Math.min(...viewsList);
                const maxV = Math.max(...viewsList);
                const hasCreatedSpread = maxC - minC > 5;
                const hasViewsSpread = maxV - minV > 1e-9;

                const createdScores = new Array(entries.length).fill(0);
                if (hasCreatedSpread) {
                    const cRanks = computeTiedRankNorm(createdList, 5);
                    const decays = createdList.map(
                        (ts) => 1 / (1 + Math.log1p(Math.max(0, now - ts) / 60000))
                    );
                    const minD = Math.min(...decays);
                    const maxD = Math.max(...decays);
                    for (let i = 0; i < entries.length; i++) {
                        const dNorm = maxD - minD > 1e-12 ? (decays[i] - minD) / (maxD - minD) : cRanks[i];
                        createdScores[i] = 0.55 * cRanks[i] + 0.45 * dNorm;
                    }
                }

                const viewsScores = new Array(entries.length).fill(0);
                if (hasViewsSpread) {
                    const vRanks = computeTiedRankNorm(viewsList, 1e-9);
                    const logMin = Math.log1p(Math.max(0, minV));
                    const logMax = Math.log1p(Math.max(0, maxV));
                    for (let i = 0; i < entries.length; i++) {
                        const logNorm =
                            logMax - logMin > 1e-12
                                ? (Math.log1p(Math.max(0, viewsList[i])) - logMin) / (logMax - logMin)
                                : vRanks[i];
                        viewsScores[i] = 0.65 * logNorm + 0.35 * vRanks[i];
                    }
                }

                const visitWeight =
                    hasCreatedSpread && hasViewsSpread
                        ? 0.5 * Math.min(1, Math.log1p(Math.max(0, maxV - minV)) / Math.log1p(5))
                        : 0.5;
                const createdWeight = 1 - visitWeight;

                const scored = entries.map((entry, i) => {
                    let primaryScore = 0;
                    if (hasCreatedSpread && hasViewsSpread) {
                        primaryScore = createdWeight * createdScores[i] + visitWeight * viewsScores[i];
                    } else if (hasCreatedSpread) {
                        primaryScore = createdScores[i];
                    } else if (hasViewsSpread) {
                        primaryScore = viewsScores[i];
                    }
                    return { ...entry, primaryScore };
                });

                scored.sort((a, b) => {
                    const scoreDiff = b.primaryScore - a.primaryScore;
                    if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
                    if (Math.abs(a.metrics.createdTs - b.metrics.createdTs) > 5) {
                        return b.metrics.createdTs - a.metrics.createdTs;
                    }
                    if (Math.abs(a.metrics.effectiveViews - b.metrics.effectiveViews) > 1e-9) {
                        return b.metrics.effectiveViews - a.metrics.effectiveViews;
                    }
                    if (a.metrics.hasActive !== b.metrics.hasActive) {
                        return a.metrics.hasActive ? -1 : 1;
                    }
                    if (Math.abs(a.metrics.accessedTs - b.metrics.accessedTs) > 5) {
                        return b.metrics.accessedTs - a.metrics.accessedTs;
                    }
                    return a.aiOrder - b.aiOrder;
                });
                return scored;
            };

            const sortBranchItems = (branchItems) => {
                if (!Array.isArray(branchItems) || !branchItems.length) {
                    return { items: [], tabs: [] };
                }
                const rawEntries = branchItems.map((item, idx) => {
                    const childSorted = item.children?.length
                        ? sortBranchItems(item.children)
                        : { items: [], tabs: [] };
                    const ownTabs = [];
                    if (!item.folder) {
                        collectNodeTabs(nodeById.get(item.id), ownTabs);
                    }
                    const combinedTabs = [...ownTabs, ...childSorted.tabs];
                    const nextItem = item.folder
                        ? { ...item, children: childSorted.items }
                        : { id: item.id, children: childSorted.items };
                    return {
                        item: nextItem,
                        tabs: combinedTabs,
                        metrics: computeTabsMetric(combinedTabs),
                        aiOrder: idx,
                    };
                });
                const ordered = sortSiblings(rawEntries);
                return {
                    items: ordered.map((e) => e.item),
                    tabs: ordered.flatMap((e) => e.tabs),
                };
            };

            const topRaw = [];
            let aiSeq = 0;
            for (let idx = 0; idx < (groups || []).length; idx++) {
                const g = groups[idx];
                const sortedBranch = sortBranchItems(g.items);
                topRaw.push({
                    kind: "group",
                    group: { ...g, items: sortedBranch.items },
                    groupIndex: idx,
                    metrics: computeTabsMetric(sortedBranch.tabs),
                    aiOrder: aiSeq++,
                });
            }
            for (const u of ungrouped || []) {
                const sortedU = sortBranchItems([u]);
                const uItem = sortedU.items[0] || u;
                topRaw.push({
                    kind: "standalone",
                    item: uItem,
                    metrics: computeTabsMetric(sortedU.tabs),
                    aiOrder: aiSeq++,
                });
            }

            const rankedTop = sortSiblings(topRaw);
            if (placementOrder === "trees-first") {
                return [
                    ...rankedTop.filter((e) => e.kind === "group"),
                    ...rankedTop.filter((e) => e.kind === "standalone"),
                ];
            }
            if (placementOrder === "standalone-first") {
                return [
                    ...rankedTop.filter((e) => e.kind === "standalone"),
                    ...rankedTop.filter((e) => e.kind === "group"),
                ];
            }
            return rankedTop;
        }

        #materializeAiGroupsAndStandalone({
            groups,
            ungrouped,
            section,
            nodeById,
            maxSubDepth,
            batchId,
            insertAfter = null,
            insertBefore = null,
            unsplitPeersByPrimary,
            spawnedBranchesByParent,
            iconPromises = [],
            initialPlacedLead = null,
            subSeqRef = { value: 0 },
            placementOrder = getTreeStandaloneOrder(),
        }) {
            const tree = this.tree;
            let cursorAfter = insertAfter;
            let firstAnchorBefore = insertBefore;
            let firstCreatedGroupTab = null;
            let firstPlacedLead = initialPlacedLead;
            let createdGroupCount = 0;

            const collectAiInitial = (branchItems, subDepth, targetOut) => {
                for (const item of branchItems || []) {
                    if (item.folder) {
                        const d = Math.min(subDepth, maxSubDepth);
                        if (item.children?.length) {
                            collectAiInitial(item.children, Math.min(d + 1, maxSubDepth), targetOut);
                        }
                        continue;
                    }
                    const node = nodeById.get(item.id);
                    if (!node || !node.isConnected || node.closing || node.parentElement !== section) {
                        continue;
                    }
                    const d = Math.min(subDepth, maxSubDepth);
                    targetOut.push({ node, depth: d });
                    if (item.children?.length) {
                        collectAiInitial(item.children, Math.min(d + 1, maxSubDepth), targetOut);
                    }
                }
            };

            const placeStandaloneTreeItems = (branchItems) => {
                for (const item of branchItems || []) {
                    if (item.folder) {
                        if (item.children?.length) {
                            placeStandaloneTreeItems(item.children);
                        }
                        continue;
                    }
                    const node = nodeById.get(item.id);
                    if (!node || !node.isConnected || node.closing || node.parentElement !== section) {
                        continue;
                    }
                    const lead = tree.leadOf(node);
                    if (lead && !firstPlacedLead) {
                        firstPlacedLead = lead;
                    }
                    const members = tree.membersOf(node);
                    tree.setParent(node, null);
                    if (
                        cursorAfter?.isConnected &&
                        !cursorAfter.closing &&
                        cursorAfter.parentElement === section
                    ) {
                        if (tree.nextNode(cursorAfter) !== node) {
                            tree.moveNodesAfter(members, cursorAfter);
                        }
                    } else if (
                        firstAnchorBefore?.isConnected &&
                        !firstAnchorBefore.closing &&
                        firstAnchorBefore.parentElement === section
                    ) {
                        if (firstAnchorBefore !== node) {
                            tree.moveNodesBefore(members, firstAnchorBefore);
                        }
                        firstAnchorBefore = null;
                    }
                    cursorAfter = members[members.length - 1] || node;
                    cursorAfter = this.#attachUnsplitAndSpawnedAfterNode({
                        node,
                        parentForPeers: null,
                        parentForSpawned: maxSubDepth >= 1 ? node : null,
                        placementTail: cursorAfter,
                        section,
                        unsplitPeersByPrimary,
                        spawnedBranchesByParent,
                    });
                    if (item.children?.length) {
                        placeStandaloneTreeItems(item.children);
                    }
                }
            };

            const orderedPlan = this.#buildOrderedAiTopPlan({
                groups,
                ungrouped,
                section,
                nodeById,
                unsplitPeersByPrimary,
                spawnedBranchesByParent,
                placementOrder,
            });

            let emittedGroupIdx = 0;
            for (const planEntry of orderedPlan) {
                if (planEntry.kind === "standalone") {
                    placeStandaloneTreeItems([planEntry.item]);
                    continue;
                }

                const g = planEntry.group;
                const idx = emittedGroupIdx++;
                const colorHex =
                    resolveGroupColorHex(g.color) || TREE_COLORS[idx % TREE_COLORS.length];
                const icons = this.#resolveColoredFolderIcons(null, "", colorHex);
                const groupTitle = g.name;
                const cardSourceTitle = i18n.formatAiCardTitle(groupTitle);
                const useAfter =
                    cursorAfter &&
                    cursorAfter.isConnected &&
                    !cursorAfter.closing &&
                    cursorAfter.parentElement === section
                        ? cursorAfter
                        : null;
                const useBefore =
                    !useAfter &&
                    firstAnchorBefore &&
                    firstAnchorBefore.isConnected &&
                    !firstAnchorBefore.closing &&
                    firstAnchorBefore.parentElement === section
                        ? firstAnchorBefore
                        : null;
                const anchorCandidate =
                    useBefore || useAfter || tree.nodesInSection(section).at(-1);

                const aiInitialEntries = [];
                collectAiInitial(g.items, 1, aiInitialEntries);

                const groupTab = this.#createVirtualGroupTabCore({
                    opener: null,
                    anchorNode: anchorCandidate,
                    afterNode: useAfter,
                    section,
                    groupTitle,
                    cardSourceTitle,
                    sourceUrl: "",
                    sourceKey: `ai:${batchId}_${idx + 1}`,
                    groupName: groupTitle,
                    groupColor: colorHex,
                    icons,
                    forceAsyncIcon: false,
                    initialEntries: aiInitialEntries,
                });
                if (!groupTab) {
                    continue;
                }
                createdGroupCount++;
                firstCreatedGroupTab ??= groupTab;

                let placementTail = groupTab;
                const attachBranch = (branchItems, parentNode, subDepth, parentColorHex = colorHex) => {
                    for (const item of branchItems) {
                        if (item.folder) {
                            if (subDepth >= maxSubDepth) {
                                if (item.children?.length) {
                                    attachBranch(item.children, parentNode, subDepth, parentColorHex);
                                }
                                continue;
                            }
                            subSeqRef.value++;
                            const subTitle = item.name || groupTitle;
                            const subIcons = this.#resolveColoredFolderIcons(null, "", parentColorHex);
                            const subInitialEntries = [];
                            collectAiInitial(item.children, 1, subInitialEntries);
                            const subFolderTab = this.#createVirtualGroupTabCore({
                                opener: null,
                                anchorNode: placementTail,
                                afterNode: placementTail,
                                section,
                                groupTitle: subTitle,
                                cardSourceTitle: i18n.formatAiCardTitle(subTitle),
                                sourceUrl: "",
                                sourceKey: `ai:${batchId}_${idx + 1}_s${subSeqRef.value}`,
                                groupName: subTitle,
                                groupColor: "",
                                icons: subIcons,
                                forceAsyncIcon: false,
                                initialEntries: subInitialEntries,
                            });
                            if (!subFolderTab) {
                                if (item.children?.length) {
                                    attachBranch(item.children, parentNode, subDepth, parentColorHex);
                                }
                                continue;
                            }
                            tree.setParent(subFolderTab, parentNode);
                            placementTail = subFolderTab;
                            if (item.children?.length) {
                                attachBranch(item.children, subFolderTab, subDepth + 1, parentColorHex);
                            }
                            this.#populatedVirtualGroups.add(subFolderTab);
                            const subMeta = this.#getVirtualMeta(subFolderTab, true);
                            if (subMeta) {
                                iconPromises.push(this.#syncVirtualIconAsync(subFolderTab, subMeta, null));
                            }
                            continue;
                        }
                        const node = nodeById.get(item.id);
                        if (!node || !node.isConnected || node.closing || node.parentElement !== section) {
                            continue;
                        }
                        const lead = tree.leadOf(node);
                        if (lead && !firstPlacedLead) {
                            firstPlacedLead = lead;
                        }
                        let effectiveParent = parentNode;
                        let effectiveDepth = subDepth;
                        while (effectiveDepth > maxSubDepth && effectiveParent && effectiveParent !== groupTab) {
                            effectiveParent = tree.parentOf(effectiveParent) || groupTab;
                            effectiveDepth--;
                        }
                        const members = tree.membersOf(node);
                        if (effectiveParent) {
                            this.#clearCustomTreeColorAttrs(node);
                        }
                        tree.setParent(node, effectiveParent);
                        if (tree.nextNode(placementTail) !== node) {
                            tree.moveNodesAfter(members, placementTail);
                        }
                        placementTail = members[members.length - 1] || node;
                        const childMountParent = effectiveDepth < maxSubDepth ? node : effectiveParent;
                        placementTail = this.#attachUnsplitAndSpawnedAfterNode({
                            node,
                            parentForPeers: effectiveParent,
                            parentForSpawned: childMountParent,
                            placementTail,
                            section,
                            unsplitPeersByPrimary,
                            spawnedBranchesByParent,
                        });
                        if (item.children?.length) {
                            attachBranch(
                                item.children,
                                childMountParent,
                                Math.min(effectiveDepth + 1, maxSubDepth),
                                parentColorHex
                            );
                        }
                    }
                };
                attachBranch(g.items, groupTab, 1);
                this.#populatedVirtualGroups.add(groupTab);
                const groupMeta = this.#getVirtualMeta(groupTab, true);
                if (groupMeta) {
                    iconPromises.push(this.#syncVirtualIconAsync(groupTab, groupMeta, null));
                }
                cursorAfter = placementTail;
                firstAnchorBefore = null;
            }

            return {
                createdGroupCount,
                firstCreatedGroupTab,
                firstPlacedLead,
                iconPromises,
            };
        }

        #extractSessionNavContext(tab) {
            if (!tab || typeof SessionStore?.getTabState !== "function") {
                return { prevTitle: "", navSteps: 0 };
            }
            try {
                const state = JSON.parse(SessionStore.getTabState(tab));
                const entries = Array.isArray(state?.entries) ? state.entries : [];
                if (entries.length < 2) {
                    return { prevTitle: "", navSteps: entries.length };
                }
                const curIdx = Math.min(
                    entries.length - 1,
                    Math.max(0, (Number(state.index) || entries.length) - 1)
                );
                const prevTitle =
                    curIdx >= 1
                        ? String(entries[curIdx - 1]?.title || "").replace(/\s+/g, " ").trim().slice(0, 80)
                        : "";
                return { prevTitle, navSteps: entries.length };
            } catch (_) {}
            return { prevTitle: "", navSteps: 0 };
        }

        #resolveTabContainerLabel(tab) {
            const rawCid = Number.parseInt(String(tab?.getAttribute?.("usercontextid") || "0"), 10);
            if (!Number.isInteger(rawCid) || rawCid <= 0) {
                return "";
            }
            try {
                const cis = window.ContextualIdentityService || globalThis.ContextualIdentityService;
                if (typeof cis?.getUserContextLabel === "function") {
                    const label = String(cis.getUserContextLabel(rawCid) || "").trim();
                    if (label) return label.slice(0, 32);
                }
                const ident = cis?.getPublicIdentityFromId?.(rawCid);
                if (ident?.name) {
                    return String(ident.name).trim().slice(0, 32);
                }
            } catch (_) {}
            return "";
        }

        static #formatCompactAge(deltaMs) {
            if (!Number.isFinite(deltaMs) || deltaMs < 0) {
                return "";
            }
            if (deltaMs < 60_000) {
                return "now";
            }
            const mins = Math.round(deltaMs / 60_000);
            if (mins < 60) {
                return `${mins}m`;
            }
            const hours = Math.round(deltaMs / 3_600_000);
            if (hours < 48) {
                return `${hours}h`;
            }
            const days = Math.round(deltaMs / 86_400_000);
            return `${days}d`;
        }

        async #collectRichAiEntries(
            nodes,
            { rootNode = null, includeNodeRef = false, ignoreSyntheticAiLineage = false, signal = null } = {}
        ) {
            const tree = this.tree;
            const now = Date.now();
            const viewWindowMs = this.#getViewCountWindow?.()?.ms || 0;
            const selectedTab = gBrowser?.selectedTab || null;
            const indexByNode = new Map(nodes.map((n, idx) => [n, idx + 1]));
            const entries = nodes.map((node, idx) => {
                const lead = tree.leadOf(node);
                const members = tree.membersOf(node);
                let hasAiVirtualAncestor = false;
                for (let p = tree.parentOf(node); p; p = tree.parentOf(p)) {
                    if (
                        p.hasAttribute?.(ATTR.virtualGroup) &&
                        String(p.getAttribute?.(ATTR.virtualSourceKey) || "").startsWith("ai:")
                    ) {
                        hasAiVirtualAncestor = true;
                        break;
                    }
                }
                const inSyntheticAiGroup = ignoreSyntheticAiLineage && hasAiVirtualAncestor;

                let parentId = 0;
                if (!inSyntheticAiGroup) {
                    let anc = tree.parentOf(node);
                    while (anc && (!rootNode || anc !== rootNode)) {
                        if (indexByNode.has(anc)) {
                            parentId = indexByNode.get(anc);
                            break;
                        }
                        anc = tree.parentOf(anc);
                    }
                    if (
                        !parentId &&
                        rootNode &&
                        anc === rootNode &&
                        !rootNode.hasAttribute?.(ATTR.virtualGroup) &&
                        indexByNode.has(rootNode)
                    ) {
                        parentId = indexByNode.get(rootNode);
                    }
                }
                if (!parentId && lead?.openerTab) {
                    const relNode = tree.nodeOf(lead.openerTab);
                    if (relNode && relNode !== node && indexByNode.has(relNode)) {
                        parentId = indexByNode.get(relNode);
                    }
                }
                let openedFrom = "";
                if (!parentId || parentId === idx + 1) {
                    const extTab = lead?.openerTab || null;
                    if (extTab && !extTab.closing) {
                        openedFrom = String(this.#extractDisplayLabel(extTab) || "").trim().slice(0, 80);
                    } else if (!inSyntheticAiGroup) {
                        const directParent = tree.parentOf(node);
                        if (
                            directParent?.hasAttribute?.(ATTR.virtualGroup) &&
                            !String(directParent.getAttribute?.(ATTR.virtualSourceKey) || "").startsWith("ai:")
                        ) {
                            const rawParentTitle = String(this.#extractTreeDisplayName(directParent) || "").trim();
                            openedFrom = (i18n.stripKnownPrefix(rawParentTitle) || rawParentTitle).slice(0, 80);
                        }
                    }
                }

                const aliveMembers = members.filter((m) => m && m.isConnected && !m.closing);
                const recentClicks = aliveMembers.length
                    ? Math.max(
                          0,
                          ...aliveMembers.map((m) =>
                              this.getTabViewCount(m, viewWindowMs > 0 ? { now, windowMs: viewWindowMs } : { now })
                          )
                      )
                    : 0;
                const lastAccessedTs = aliveMembers.length
                    ? Math.max(0, ...aliveMembers.map((m) => this.getTabSortTimestamp(m, "accessed")?.ts || 0))
                    : 0;
                const createdCandidates = aliveMembers
                    .map((m) => this.getTabSortTimestamp(m, "created")?.ts || 0)
                    .filter((ts) => ts > 0);
                const createdTs = createdCandidates.length ? Math.min(...createdCandidates) : 0;
                const lastActive =
                    lastAccessedTs > 0 ? TabsTree.#formatCompactAge(Math.max(0, now - lastAccessedTs)) : "";
                const openedAgo =
                    createdTs > 0 ? TabsTree.#formatCompactAge(Math.max(0, now - createdTs)) : "";
                const isActive = Boolean(selectedTab && aliveMembers.includes(selectedTab));
                const playingMedia = aliveMembers.some((m) =>
                    Boolean(m.hasAttribute?.("soundplaying") || m.hasAttribute?.("activemedia-blocked"))
                );
                const { prevTitle, navSteps } = this.#extractSessionNavContext(lead);

                const entryObj = {
                    title:
                        members.length > 1
                            ? members.map((m) => this.#extractDisplayLabel(m)).join(" | ")
                            : this.#extractDisplayLabel(lead),
                    url: this.#extractAiTabCandidateUrl(lead),
                    splitTitles:
                        members.length > 1 ? members.map((m) => this.#extractDisplayLabel(m)) : null,
                    parentId: parentId !== idx + 1 ? parentId : 0,
                    openedFrom,
                    prevTitle,
                    navSteps: navSteps >= 2 ? navSteps : 0,
                    container: this.#resolveTabContainerLabel(lead),
                    recentClicks,
                    lastActive,
                    openedAgo,
                    isActive,
                    playingMedia,
                    bookmarked: false,
                    isPending: Boolean(lead?.hasAttribute?.("pending")),
                    excerpt: "",
                    siteName: "",
                };
                if (includeNodeRef) {
                    entryObj.node = node;
                }
                return entryObj;
            });

            const PlacesUtils = this.#getPlacesUtils();
            const hasPlacesMeta = typeof PlacesUtils?.history?.fetch === "function";
            const hasPlacesBookmarks = typeof PlacesUtils?.bookmarks?.fetch === "function";
            const hasAnyLiveExtractor = nodes.some((node) => {
                const lead = tree.leadOf(node);
                return (
                    lead &&
                    !lead.hasAttribute?.("pending") &&
                    typeof lead.linkedBrowser?.browsingContext?.currentWindowGlobal?.getActor === "function"
                );
            });
            if (!hasPlacesMeta && !hasPlacesBookmarks && !hasAnyLiveExtractor) {
                return entries;
            }

            const raceTimeout = async (promise, ms) => {
                let timer = null;
                try {
                    return await Promise.race([
                        promise,
                        new Promise((resolve) => {
                            timer = setTimeout(() => resolve(null), ms);
                        }),
                    ]);
                } catch (_) {
                    return null;
                } finally {
                    if (timer !== null) {
                        clearTimeout(timer);
                    }
                }
            };

            const startedAt = Date.now();
            const OVERALL_BUDGET_MS = 1400;
            const CONCURRENCY = 24;
            let cursor = 0;

            const worker = async () => {
                while (cursor < entries.length) {
                    if (this.#stopped || signal?.aborted || Date.now() - startedAt > OVERALL_BUDGET_MS) {
                        break;
                    }
                    const i = cursor++;
                    const entry = entries[i];
                    const url = entry.url;
                    if (!url || !/^https?:/i.test(url)) {
                        continue;
                    }
                    const lead = tree.leadOf(nodes[i]);
                    let metaDesc = "";
                    let siteName = "";
                    let bodyText = "";
                    let isBookmarked = false;

                    const tasks = [];
                    if (hasPlacesMeta) {
                        tasks.push(
                            raceTimeout(PlacesUtils.history.fetch(url, { includeMeta: true }), 260).then((info) => {
                                if (info && typeof info === "object") {
                                    metaDesc = String(info.description || "").replace(/\s+/g, " ").trim();
                                    siteName = String(info.siteName || "").replace(/\s+/g, " ").trim();
                                }
                            })
                        );
                    }
                    if (hasPlacesBookmarks) {
                        tasks.push(
                            raceTimeout(PlacesUtils.bookmarks.fetch({ url }), 200).then((bm) => {
                                if (bm) {
                                    isBookmarked = true;
                                }
                            })
                        );
                    }
                    if (lead && !entry.isPending) {
                        try {
                            const actor =
                                lead.linkedBrowser?.browsingContext?.currentWindowGlobal?.getActor?.("PageExtractor");
                            if (typeof actor?.getText === "function") {
                                tasks.push(
                                    raceTimeout(actor.getText({ sufficientLength: 260 }), 420).then((res) => {
                                        const rawTxt = typeof res === "string" ? res : res?.text || "";
                                        bodyText = String(rawTxt).replace(/\s+/g, " ").trim();
                                    })
                                );
                            }
                        } catch (_) {}
                    }
                    if (tasks.length) {
                        await Promise.allSettled(tasks);
                    }
                    if (isBookmarked) {
                        entry.bookmarked = true;
                    }
                    if (siteName) {
                        entry.siteName = siteName.slice(0, 48);
                    }
                    const combined =
                        metaDesc && bodyText && !bodyText.toLowerCase().includes(metaDesc.toLowerCase().slice(0, 36))
                            ? `${metaDesc} · ${bodyText}`
                            : bodyText || metaDesc;
                    if (combined) {
                        entry.excerpt = combined.slice(0, 240);
                    }
                }
            };

            const workerCount = Math.min(CONCURRENCY, entries.length);
            await Promise.allSettled(Array.from({ length: workerCount }, () => worker()));
            return entries;
        }

        async #runAiOrganize({ scope = "workspace", contextNodes = null }) {
            if (this.#stopped) {
                return false;
            }
            if (this.#aiOrganizing) {
                this.cancelAiOrganize(false);
                return false;
            }

            let controller = null;
            const aiStrings = i18n.strings.ai || {};
            try {
                const { section, nodes } = this.#collectAiTargetNodes(scope, contextNodes);
                if (!section || nodes.length < 2) {
                    this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                    return false;
                }

                const ai = getAiOrganizer();
                const cfg = ai.readConfig();
                if (!cfg.isConfigured) {
                    const msg =
                        aiStrings[cfg.missingReason] ||
                        aiStrings.missingConfig ||
                        "Please configure AI API settings";
                    this.#noticeToast?.show(msg, { icon: "warn", duration: 3600 });
                    void this.openSettings("ai");
                    return false;
                }

                const runSnapshot = this.#captureAiRunSnapshot(section, nodes);
                this.#cancelAllPendingAutoRenames();
                const AbortCtor = window.AbortController || globalThis.AbortController;
                controller = AbortCtor ? new AbortCtor() : { abort() {}, signal: null };
                this.#aiOrganizing = true;
                this.#aiAbortController = controller;
                this.#parentNavigator?.refreshAiState?.();
                const extractMsg = (aiStrings.extractingToast || aiStrings.loadingToast || "AI reading {n} tabs...").replace(
                    "{n}",
                    String(nodes.length)
                );
                this.#noticeToast?.show(extractMsg, { icon: "loading", duration: 0 });

                const entries = await this.#collectRichAiEntries(nodes, {
                    ignoreSyntheticAiLineage: true,
                    signal: controller.signal,
                });
                if (this.#stopped || window.closed || controller.signal?.aborted) {
                    return false;
                }

                const baseLoadingMsg = (aiStrings.loadingToast || "AI organizing {n} tabs...").replace(
                    "{n}",
                    String(entries.length)
                );
                let activeBatchSuffix = "";
                this.#noticeToast?.show(baseLoadingMsg, { icon: "loading", duration: 0 });

                const res = await ai.organizeNodes({
                    entries,
                    maxDepth: getMaxTreeDepth(),
                    locale: i18n.locale,
                    otherGroupLabel: aiStrings.otherGroup,
                    scope,
                    signal: controller.signal,
                    onProgress: ({ batchIndex, totalBatches }) => {
                        if (
                            !this.#stopped &&
                            !controller.signal?.aborted &&
                            Number.isFinite(batchIndex) &&
                            Number.isFinite(totalBatches) &&
                            totalBatches > 1
                        ) {
                            activeBatchSuffix = (aiStrings.batchProgressFmt || " (Batch {cur}/{total})")
                                .replace("{cur}", String(batchIndex))
                                .replace("{total}", String(totalBatches));
                            this.#noticeToast?.show(`${baseLoadingMsg}${activeBatchSuffix}`, {
                                icon: "loading",
                                duration: 0,
                            });
                        }
                    },
                    onStatus: ({ phase }) => {
                        if (this.#stopped || controller.signal?.aborted) {
                            return;
                        }
                        if (phase === "investigating") {
                            const invMsg = aiStrings.investigatingToast || baseLoadingMsg;
                            this.#noticeToast?.show(`${invMsg}${activeBatchSuffix}`, {
                                icon: "loading",
                                duration: 0,
                            });
                        } else if (phase === "analyzing") {
                            this.#noticeToast?.show(`${baseLoadingMsg}${activeBatchSuffix}`, {
                                icon: "loading",
                                duration: 0,
                            });
                        }
                    },
                });
                if (this.#stopped || window.closed || controller.signal?.aborted) {
                    return false;
                }
                const applied = this.#applyAiOrganizedGroups({
                    section,
                    sourceNodes: nodes,
                    snapshot: runSnapshot,
                    groups: res.groups,
                    ungrouped: res.ungrouped || [],
                    scope,
                });
                if (applied.iconPromises?.length) {
                    await Promise.allSettled(applied.iconPromises);
                }
                if (this.#stopped || controller.signal?.aborted) {
                    return false;
                }
                if (applied.groupCount > 0) {
                    this.#noticeToast?.show(
                        (aiStrings.successToast || "Organized {n} tabs into {g} groups")
                            .replace("{n}", String(applied.tabCount))
                            .replace("{g}", String(applied.groupCount)),
                        { icon: "success", duration: 3200 }
                    );
                    return true;
                }
                if (applied.sortedStandalone && applied.tabCount >= 2) {
                    this.#noticeToast?.show(
                        (aiStrings.sortedStandaloneToast || "Sorted {n} standalone tabs").replace(
                            "{n}",
                            String(applied.tabCount)
                        ),
                        { icon: "success", duration: 2800 }
                    );
                    return true;
                }
                this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                return false;
            } catch (err) {
                if (err?.name === "AbortError" || controller?.signal?.aborted || this.#stopped) {
                    if (!controller?._ttSilentCancel && !this.#stopped) {
                        this.#noticeToast?.show(aiStrings.canceledToast || "", {
                            icon: "cancel",
                            duration: 2200,
                        });
                    }
                    return false;
                }
                this.#noticeToast?.show(this.#formatAiErrorMessage(err), {
                    icon: "error",
                    duration: 6500,
                });
                return false;
            } finally {
                if (controller && this.#aiAbortController === controller) {
                    this.#aiAbortController = null;
                    this.#aiOrganizing = false;
                }
                if (!this.#stopped) {
                    this.#parentNavigator?.refresh?.();
                    this.#parentNavigator?.refreshAiState?.();
                    this.#pumpAutoRenameQueue();
                }
            }
        }

        #getTabAutoId(tab) {
            if (!tab) {
                return 0;
            }
            let id = this.#tabAutoIds.get(tab);
            if (!id) {
                id = this.#nextTabAutoId++;
                this.#tabAutoIds.set(tab, id);
            }
            return id;
        }

        #getPersistedAiNamedTitle(tab) {
            if (!tab || !this.#aiNamedRegularTabs.has(tab) || tab.hasAttribute?.(ATTR.virtualGroup)) {
                return "";
            }
            const assigned = (this.#aiNamedRegularTitles.get(tab) || "").trim();
            if (!assigned) {
                return "";
            }
            const curStatic = (tab.zenStaticLabel || "").trim();
            if (curStatic && curStatic !== assigned) {
                return "";
            }
            return assigned;
        }

        #onAiNamedRegularRestore(tab, aiTitle) {
            const clean = String(aiTitle || "").trim();
            if (!tab || !clean || tab.closing || tab.hasAttribute?.(ATTR.virtualGroup)) {
                return;
            }
            const curStatic = (tab.zenStaticLabel || "").trim();
            if (curStatic && curStatic !== clean) {
                return;
            }
            this.#aiNamedRegularTabs.add(tab);
            this.#aiNamedRegularTitles.set(tab, clean);
            if (!curStatic) {
                this.#applyingVirtualVisuals = true;
                try {
                    tab.zenStaticLabel = clean;
                    tab._zenChangeLabelFlag = true;
                    setAttr(tab, "label", clean);
                    try {
                        gBrowser._setTabLabel?.(tab, clean, {
                            isContentTitle: true,
                            _zenChangeLabelFlag: true,
                        });
                    } catch (_) {}
                } finally {
                    this.#applyingVirtualVisuals = false;
                }
            }
        }

        #restoreRegularTabTitle(tab) {
            if (!tab || !gBrowser.isTab(tab) || tab.closing || tab.hasAttribute?.(ATTR.virtualGroup)) {
                return;
            }
            this.#aiNamedRegularTitles.delete(tab);
            try {
                delete tab.zenStaticLabel;
                delete tab._zenChangeLabelFlag;
                const naturalTitle =
                    tab.linkedBrowser?.contentTitle ||
                    tab.linkedBrowser?.currentURI?.spec ||
                    "";
                if (naturalTitle) {
                    setAttr(tab, "label", naturalTitle);
                    gBrowser._setTabLabel?.(tab, naturalTitle, { isContentTitle: true });
                }
                gBrowser._tabAttrModified?.(tab, ["label"]);
            } catch (_) {}
        }

        #applyTreeRootName(rootNode, rawTitle, { clearCustomTitle = false } = {}) {
            const newTitle = String(rawTitle || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
            if (!rootNode || !rootNode.isConnected || rootNode.closing || !newTitle) {
                return false;
            }
            this.#pendingInitialAiNameRoots.delete(rootNode);
            if (rootNode.hasAttribute?.(ATTR.virtualGroup)) {
                const meta = this.#getVirtualMeta(rootNode, true);
                if (!meta) {
                    return false;
                }
                if (!clearCustomTitle && meta.customTitle) {
                    return false;
                }
                const prevTitle = meta.groupTitle;
                meta.groupName = newTitle;
                meta.autoTitle = newTitle;
                meta.groupTitle = newTitle;
                if (clearCustomTitle) {
                    meta.customTitle = "";
                }
                if (meta.sourceKey?.startsWith("ai:")) {
                    meta.sourceTitle = i18n.formatAiCardTitle(newTitle);
                } else if (meta.sourceKey?.startsWith("manual:")) {
                    meta.sourceTitle = i18n.formatManualCardTitle(newTitle);
                } else if (meta.sourceKey || (!meta.openerId && !meta.sourceUrl)) {
                    meta.sourceTitle = newTitle;
                }
                if (prevTitle !== newTitle || clearCustomTitle) {
                    this.#applyVirtualGroupVisuals(rootNode, meta);
                    this.#pushVirtualCardUpdate(rootNode, true);
                    this.#notifyAncestorVirtualCards(rootNode);
                    this.store.persistAll();
                    this.#parentNavigator?.refresh?.();
                } else {
                    this.store.persistAll();
                }
            } else {
                const lead = this.tree.leadOf(rootNode);
                if (!lead || lead.closing || lead.pinned) {
                    return false;
                }
                if (!clearCustomTitle && this.#aiNamedRegularTabs.has(lead)) {
                    const prevAiTitle = (this.#aiNamedRegularTitles.get(lead) || "").trim();
                    const curStatic = (lead.zenStaticLabel || "").trim();
                    if (prevAiTitle && curStatic && curStatic !== prevAiTitle) {
                        this.#aiNamedRegularTabs.delete(lead);
                        this.#aiNamedRegularTitles.delete(lead);
                        return false;
                    }
                }
                this.#applyingVirtualVisuals = true;
                try {
                    lead.zenStaticLabel = newTitle;
                    lead._zenChangeLabelFlag = true;
                    setAttr(lead, "label", newTitle);
                    try {
                        gBrowser._setTabLabel?.(lead, newTitle, {
                            isContentTitle: true,
                            _zenChangeLabelFlag: true,
                        });
                    } catch (_) {}
                    try {
                        gBrowser._tabAttrModified?.(lead, ["label"]);
                    } catch (_) {}
                } finally {
                    this.#applyingVirtualVisuals = false;
                }
                this.#aiNamedRegularTabs.add(lead);
                this.#aiNamedRegularTitles.set(lead, newTitle);
                this.store.persistAll();
                this.#parentNavigator?.refresh?.();
            }
            this.#recordTreeAutoRenameBaseline(rootNode);
            return true;
        }

        #isAutoRenameEligibleRoot(rootNode) {
            if (
                !rootNode ||
                !rootNode.isConnected ||
                rootNode.closing ||
                !this.tree.isNode(rootNode) ||
                (!rootNode.hasAttribute(ATTR.virtualGroup) && this.tree.parentOf(rootNode) !== null) ||
                !rootNode.hasAttribute(ATTR.hasChildren)
            ) {
                return false;
            }
            if (rootNode.hasAttribute(ATTR.virtualGroup)) {
                const meta = this.#getVirtualMeta(rootNode, true);
                if (meta?.customTitle) {
                    return false;
                }
                return true;
            }
            const lead = this.tree.leadOf(rootNode);
            if (!lead || !this.#aiNamedRegularTabs.has(lead)) {
                return false;
            }
            const prevAiTitle = (this.#aiNamedRegularTitles.get(lead) || "").trim();
            const curStatic = (lead.zenStaticLabel || "").trim();
            if (prevAiTitle && curStatic && curStatic !== prevAiTitle) {
                this.#aiNamedRegularTabs.delete(lead);
                this.#aiNamedRegularTitles.delete(lead);
                return false;
            }
            return true;
        }

        #isAnyTabDragActive() {
            return Boolean(
                gBrowser.tabContainer?.hasAttribute?.("movingtab") ||
                    document.getElementById?.("tt-parent-navigator")?.hasAttribute?.("data-tt-dragging")
            );
        }

        #computeTreeContentSnapshot(rootNode) {
            const tree = this.tree;
            const sigs = new Set();
            let hasBusy = false;
            let hasTransientBlank = false;
            const now = Date.now();
            const allNodes = [rootNode, ...tree.descendantsOf(rootNode)];
            for (const n of allNodes) {
                if (!this.#isAiOrganizeEligibleNode(n)) {
                    continue;
                }
                for (const m of tree.membersOf(n)) {
                    if (!m || !m.isConnected || m.closing || m.pinned) {
                        continue;
                    }
                    if (m.hasAttribute("busy")) {
                        hasBusy = true;
                    }
                    const rawUrl = String(this.#extractAiTabCandidateUrl(m) || "").trim();
                    const lowerUrl = rawUrl.toLowerCase();
                    const isBlankUrl =
                        !rawUrl ||
                        lowerUrl === "about:blank" ||
                        lowerUrl === "about:newtab" ||
                        lowerUrl === "about:home" ||
                        lowerUrl.startsWith("chrome://browser/content/blanktab");
                    let host = "";
                    let pathKey = "";
                    try {
                        if (rawUrl && !isBlankUrl && !/^data:/i.test(rawUrl)) {
                            const u = new URL(rawUrl);
                            host = u.hostname.replace(/^www\./i, "").toLowerCase();
                            const segs = (u.pathname || "").split("/").filter(Boolean).slice(0, 2);
                            if (segs.length) {
                                pathKey = `/${segs.join("/").toLowerCase().slice(0, 40)}`;
                            }
                        }
                    } catch (_) {}
                    const cleanLabel = String(this.#extractDisplayLabel(m) || "")
                        .replace(/^(?:\(\d+\+?\)|\[\d+\+?\]|（\d+\+?）|【\d+\+?】|[•●▶⏸🔊🔔])\s*/g, "")
                        .replace(/\s+/g, " ")
                        .trim()
                        .toLowerCase()
                        .slice(0, 48);
                    const isBlankLabel =
                        !cleanLabel ||
                        cleanLabel === "new tab" ||
                        cleanLabel === "about:blank" ||
                        cleanLabel === "about:newtab" ||
                        cleanLabel === "新建标签页" ||
                        cleanLabel === "新分頁";
                    if (isBlankUrl && isBlankLabel) {
                        const openedAt = this.#tabOpenTimes.get(m) || 0;
                        if (m.hasAttribute("busy") || m.hasAttribute("pending") || (openedAt > 0 && now - openedAt < 5000)) {
                            hasTransientBlank = true;
                        }
                        continue;
                    }
                    if (!host && isBlankLabel && (m.hasAttribute("busy") || m.hasAttribute("pending"))) {
                        hasBusy = true;
                        continue;
                    }
                    sigs.add(`${this.#getTabAutoId(m)}::${host}${pathKey}::${cleanLabel}`);
                }
            }
            return { sigs, hasBusy: hasBusy || hasTransientBlank };
        }

        static computeTreeChangeRatio(baselineSigs, currentSigs) {
            if (typeof baselineSigs?.has !== "function" || !baselineSigs.size) {
                return 0;
            }
            if (typeof currentSigs?.has !== "function" || !currentSigs.size) {
                return 0;
            }
            let unchanged = 0;
            for (const s of currentSigs) {
                if (baselineSigs.has(s)) {
                    unchanged++;
                }
            }
            return (Math.max(baselineSigs.size, currentSigs.size) - unchanged) / baselineSigs.size;
        }

        static areSigSetsClose(sigsA, sigsB, threshold = 0.3) {
            if (!sigsA?.size || !sigsB?.size) {
                return false;
            }
            return TabsTree.computeTreeChangeRatio(sigsA, sigsB) <= threshold;
        }

        #recordTreeAutoRenameBaseline(rootNode) {
            if (!rootNode || !rootNode.isConnected || rootNode.closing) {
                return;
            }
            this.#pendingInitialAiNameRoots.delete(rootNode);
            const snap = this.#computeTreeContentSnapshot(rootNode);
            if (!snap.sigs.size) {
                return;
            }
            let state = this.#treeAutoRenameStates.get(rootNode);
            if (!state) {
                state = {
                    baselineSigs: new Set(snap.sigs),
                    inFlightSigs: null,
                    queued: false,
                    needsInitialName: false,
                    timer: null,
                    abortController: null,
                    busyRetries: 0,
                    cooldownUntil: 0,
                };
                this.#treeAutoRenameStates.set(rootNode, state);
            } else {
                state.baselineSigs = new Set(snap.sigs);
                state.needsInitialName = false;
                state.busyRetries = 0;
                if (state.timer !== null) {
                    clearTimeout(state.timer);
                    state.timer = null;
                }
            }
        }

        #cancelPendingAutoRename(rootNode) {
            const state = this.#treeAutoRenameStates.get(rootNode);
            if (!state) {
                return;
            }
            if (state.timer !== null) {
                clearTimeout(state.timer);
                state.timer = null;
            }
            if (state.queued) {
                state.queued = false;
                const qIdx = this.#autoRenameQueue.indexOf(rootNode);
                if (qIdx >= 0) {
                    this.#autoRenameQueue.splice(qIdx, 1);
                }
            }
            if (state.abortController) {
                try {
                    state.abortController._ttSilentCancel = true;
                    state.abortController.abort();
                } catch (_) {}
                state.abortController = null;
            }
            state.inFlightSigs = null;
        }

        #cancelAllPendingAutoRenames() {
            this.#autoRenameQueue.length = 0;
            for (const rootNode of [...this.#treeAutoRenameStates.keys()]) {
                this.#cancelPendingAutoRename(rootNode);
            }
        }

        #clearAutoRenameState(rootNode) {
            this.#pendingInitialAiNameRoots.delete(rootNode);
            this.#cancelPendingAutoRename(rootNode);
            this.#treeAutoRenameStates.delete(rootNode);
        }

        #clearAllAutoRenameStates() {
            this.#autoRenameQueue.length = 0;
            for (const rootNode of [...this.#treeAutoRenameStates.keys()]) {
                this.#clearAutoRenameState(rootNode);
            }
            this.#treeAutoRenameStates.clear();
        }

        #syncAllTreesAutoRename() {
            if (this.#stopped) {
                return;
            }
            const aliveEligible = new Set();
            for (const sec of this.tree.sections()) {
                for (const el of sec.children) {
                    if (this.#isAutoRenameEligibleRoot(el)) {
                        aliveEligible.add(el);
                        this.#evaluateTreeAutoRename(el);
                    }
                }
            }
            for (const tracked of [...this.#treeAutoRenameStates.keys()]) {
                if (!aliveEligible.has(tracked)) {
                    this.#clearAutoRenameState(tracked);
                }
            }
        }

        #scheduleAutoRenameDispatch(rootNode, state, delayMs) {
            if (state.timer !== null) {
                clearTimeout(state.timer);
            }
            state.timer = setTimeout(() => {
                state.timer = null;
                this.#enqueueAutoRename(rootNode);
            }, delayMs);
        }

        #enqueueAutoRename(rootNode) {
            if (
                this.#stopped ||
                !isOptEnabled("autoRenameTreeOnChange", true) ||
                !this.#isAutoRenameEligibleRoot(rootNode)
            ) {
                return;
            }
            const state = this.#treeAutoRenameStates.get(rootNode);
            if (!state) {
                return;
            }
            if (this.#isAnyTabDragActive() || this.#aiOrganizing) {
                this.#scheduleAutoRenameDispatch(rootNode, state, this.#aiOrganizing ? 1200 : 450);
                return;
            }
            const snap = this.#computeTreeContentSnapshot(rootNode);
            if (snap.hasBusy && state.busyRetries < 8) {
                state.busyRetries++;
                this.#scheduleAutoRenameDispatch(rootNode, state, 900);
                return;
            }
            if (state.abortController) {
                if (state.inFlightSigs && TabsTree.areSigSetsClose(state.inFlightSigs, snap.sigs)) {
                    return;
                }
                this.#cancelPendingAutoRename(rootNode);
            }
            if (!state.queued) {
                state.queued = true;
                state.inFlightSigs = snap.sigs.size ? new Set(snap.sigs) : null;
                this.#autoRenameQueue.push(rootNode);
            }
            this.#pumpAutoRenameQueue();
        }

        #pumpAutoRenameQueue() {
            const MAX_CONCURRENT_AUTO_RENAMES = 2;
            while (
                !this.#stopped &&
                !this.#aiOrganizing &&
                this.#autoRenameActiveCount < MAX_CONCURRENT_AUTO_RENAMES &&
                this.#autoRenameQueue.length > 0
            ) {
                const nextRoot = this.#autoRenameQueue.shift();
                const st = this.#treeAutoRenameStates.get(nextRoot);
                if (!st || !st.queued) {
                    continue;
                }
                st.queued = false;
                this.#autoRenameActiveCount++;
                void this.#executeAutoRenameForTree(nextRoot).finally(() => {
                    this.#autoRenameActiveCount = Math.max(0, this.#autoRenameActiveCount - 1);
                    if (!this.#stopped) {
                        this.#pumpAutoRenameQueue();
                    }
                });
            }
        }

        #evaluateTreeAutoRename(rootNode) {
            if (this.#stopped || !this.#isAutoRenameEligibleRoot(rootNode)) {
                return;
            }
            const snap = this.#computeTreeContentSnapshot(rootNode);
            const wantsInitial = this.#pendingInitialAiNameRoots.has(rootNode);
            let state = this.#treeAutoRenameStates.get(rootNode);
            if (!state) {
                state = {
                    baselineSigs: !wantsInitial && !snap.hasBusy && snap.sigs.size >= 1 ? new Set(snap.sigs) : null,
                    inFlightSigs: null,
                    queued: false,
                    needsInitialName: wantsInitial,
                    timer: null,
                    abortController: null,
                    busyRetries: 0,
                    cooldownUntil: 0,
                };
                this.#treeAutoRenameStates.set(rootNode, state);
                if (!wantsInitial) {
                    if (snap.hasBusy) {
                        state.busyRetries = 1;
                        state.timer = setTimeout(() => {
                            state.timer = null;
                            this.#evaluateTreeAutoRename(rootNode);
                        }, 750);
                    }
                    return;
                }
            } else if (wantsInitial) {
                state.needsInitialName = true;
            }

            if (!state.needsInitialName && (!state.baselineSigs || state.baselineSigs.size === 0)) {
                if (!snap.hasBusy && snap.sigs.size >= 1) {
                    state.baselineSigs = new Set(snap.sigs);
                    state.busyRetries = 0;
                } else if (snap.hasBusy && state.busyRetries < 10 && state.timer === null) {
                    state.busyRetries++;
                    state.timer = setTimeout(() => {
                        state.timer = null;
                        this.#evaluateTreeAutoRename(rootNode);
                    }, 750);
                }
                return;
            }

            if (!isOptEnabled("autoRenameTreeOnChange", true)) {
                if (state.needsInitialName && !snap.hasBusy && snap.sigs.size >= 1) {
                    this.#recordTreeAutoRenameBaseline(rootNode);
                }
                return;
            }

            if (snap.sigs.size < 1 || (state.needsInitialName && snap.sigs.size < 2 && snap.hasBusy)) {
                if (snap.hasBusy && state.busyRetries < 10 && state.timer === null) {
                    state.busyRetries++;
                    state.timer = setTimeout(() => {
                        state.timer = null;
                        this.#evaluateTreeAutoRename(rootNode);
                    }, 800);
                }
                return;
            }

            const shouldTrigger = state.needsInitialName
                ? snap.sigs.size >= 1
                : TabsTree.computeTreeChangeRatio(state.baselineSigs, snap.sigs) > 0.3;

            if (!shouldTrigger) {
                if (state.timer !== null && !snap.hasBusy) {
                    clearTimeout(state.timer);
                    state.timer = null;
                }
                return;
            }

            // 关键防活锁：若当前树已有同内容（变动 <= 30%）的请求正在排队或飞行中，绝不重复重置定时器或自杀中断
            if ((state.abortController || state.queued) && state.inFlightSigs?.size) {
                if (TabsTree.areSigSetsClose(state.inFlightSigs, snap.sigs)) {
                    return;
                }
                this.#cancelPendingAutoRename(rootNode);
            }

            const now = Date.now();
            const cooldownWait = state.cooldownUntil > now ? state.cooldownUntil - now : 0;
            const baseDelay = snap.hasBusy && state.busyRetries < 8 ? 1050 : 650;
            if (snap.hasBusy) {
                state.busyRetries++;
            }
            this.#scheduleAutoRenameDispatch(rootNode, state, Math.max(baseDelay, cooldownWait));
        }

        async #executeAutoRenameForTree(rootNode) {
            if (
                this.#stopped ||
                !isOptEnabled("autoRenameTreeOnChange", true) ||
                !this.#isAutoRenameEligibleRoot(rootNode)
            ) {
                return false;
            }
            const state = this.#treeAutoRenameStates.get(rootNode);
            if (!state || (!state.needsInitialName && !state.baselineSigs?.size)) {
                return false;
            }
            const now = Date.now();
            if (now < state.cooldownUntil) {
                this.#scheduleAutoRenameDispatch(rootNode, state, state.cooldownUntil - now + 60);
                return false;
            }
            if (this.#aiOrganizing || this.#isAnyTabDragActive()) {
                this.#scheduleAutoRenameDispatch(rootNode, state, this.#aiOrganizing ? 1200 : 450);
                return false;
            }
            const snap = this.#computeTreeContentSnapshot(rootNode);
            if (snap.hasBusy && state.busyRetries < 8) {
                state.busyRetries++;
                this.#scheduleAutoRenameDispatch(rootNode, state, 900);
                return false;
            }
            state.busyRetries = 0;
            if (snap.sigs.size < 1) {
                return false;
            }
            if (!state.needsInitialName) {
                const ratio = TabsTree.computeTreeChangeRatio(state.baselineSigs, snap.sigs);
                if (ratio <= 0.3) {
                    state.inFlightSigs = null;
                    return false;
                }
            }
            const ai = getAiOrganizer();
            if (!ai.readConfig()?.isConfigured) {
                if (state.needsInitialName && !snap.hasBusy && snap.sigs.size >= 1) {
                    state.baselineSigs = new Set(snap.sigs);
                }
                state.inFlightSigs = null;
                return false;
            }

            if (state.abortController) {
                try {
                    state.abortController._ttSilentCancel = true;
                    state.abortController.abort();
                } catch (_) {}
            }
            const AbortCtor = window.AbortController || globalThis.AbortController;
            const ac = AbortCtor ? new AbortCtor() : { abort() {}, signal: null };
            state.abortController = ac;
            const attemptedSigs = new Set(snap.sigs);
            state.inFlightSigs = attemptedSigs;
            try {
                const eligibleNodes = [rootNode, ...this.tree.descendantsOf(rootNode)].filter((n) =>
                    this.#isAiOrganizeEligibleNode(n)
                );
                if (!eligibleNodes.length) {
                    return false;
                }
                const entries = await this.#collectRichAiEntries(eligibleNodes, {
                    rootNode,
                    signal: ac.signal,
                });
                if (this.#stopped || ac.signal?.aborted || !entries.length) {
                    return false;
                }
                const res = await ai.renameTree({
                    entries,
                    locale: i18n.locale,
                    signal: ac.signal,
                });
                if (
                    this.#stopped ||
                    window.closed ||
                    this.#aiOrganizing ||
                    ac.signal?.aborted ||
                    !this.#isAutoRenameEligibleRoot(rootNode)
                ) {
                    return false;
                }
                const postSnap = this.#computeTreeContentSnapshot(rootNode);
                if (!postSnap.sigs.size) {
                    return false;
                }
                // 若在自动重命名推理期间树内容再次发生 >30% 变动，丢弃已过时的旧结果并立即针对新内容重排期
                if (TabsTree.computeTreeChangeRatio(attemptedSigs, postSnap.sigs) > 0.3) {
                    if (state.abortController === ac) {
                        state.abortController = null;
                        state.inFlightSigs = null;
                    }
                    this.#evaluateTreeAutoRename(rootNode);
                    return false;
                }
                if (res?.name) {
                    this.#applyTreeRootName(rootNode, res.name, { clearCustomTitle: false });
                    return true;
                }
                this.#pendingInitialAiNameRoots.delete(rootNode);
                state.needsInitialName = false;
                state.baselineSigs = attemptedSigs;
                return false;
            } catch (_) {
                if (!ac.signal?.aborted) {
                    this.#pendingInitialAiNameRoots.delete(rootNode);
                    state.needsInitialName = false;
                    state.baselineSigs = attemptedSigs;
                    state.cooldownUntil = Date.now() + 15000;
                }
                return false;
            } finally {
                if (state.abortController === ac) {
                    state.abortController = null;
                    state.inFlightSigs = null;
                }
            }
        }

        #extractTreeDisplayName(rootNode) {
            if (!rootNode) {
                return "";
            }
            if (rootNode.hasAttribute?.(ATTR.virtualGroup)) {
                const meta = this.#getVirtualMeta(rootNode, true);
                return String(meta?.groupTitle || meta?.groupName || "").trim();
            }
            const lead = this.tree.leadOf(rootNode);
            return lead ? this.#extractDisplayLabel(lead) : "";
        }

        #collectEligibleNodesInTree(rootNode) {
            return [rootNode, ...this.tree.descendantsOf(rootNode)].filter((n) =>
                this.#isAiOrganizeEligibleNode(n)
            );
        }

        #collectOtherExistingTrees(section, excludeRoot) {
            const tree = this.tree;
            if (!section?.isConnected) {
                return [];
            }
            const out = [];
            let seq = 1;
            for (const el of section.children) {
                if (
                    el === excludeRoot ||
                    el.closing ||
                    !tree.isNode(el) ||
                    tree.isTransparent(el) ||
                    tree.parentOf(el) !== null ||
                    !el.hasAttribute(ATTR.hasChildren)
                ) {
                    continue;
                }
                const treeNodes = [el, ...tree.descendantsOf(el)].filter((n) =>
                    this.#isAiOrganizeEligibleNode(n)
                );
                if (!treeNodes.length && !el.hasAttribute(ATTR.virtualGroup)) {
                    continue;
                }
                const name = this.#extractTreeDisplayName(el);
                const tabs = treeNodes.slice(0, 8).map((n) => {
                    const lead = tree.leadOf(n);
                    const members = tree.membersOf(n);
                    return {
                        title:
                            members.length > 1
                                ? members.map((m) => this.#extractDisplayLabel(m)).join(" | ")
                                : this.#extractDisplayLabel(lead),
                        url: this.#extractAiTabCandidateUrl(lead),
                    };
                });
                out.push({
                    treeKey: `E${seq++}`,
                    rootNode: el,
                    name,
                    tabs,
                });
            }
            return out;
        }

        async #runAiRenameTree({ contextNodes = null, silent = false } = {}) {
            if (this.#stopped) {
                return false;
            }
            if (this.#aiOrganizing) {
                if (!silent) {
                    this.cancelAiOrganize(false);
                }
                return false;
            }
            const aiStrings = i18n.strings.ai || {};
            const treeCtx = this.getContextTreeInfo(contextNodes);
            const rootNode = treeCtx.renameTargetRoot || treeCtx.currentTreeRoot;
            if (!rootNode) {
                if (!silent) {
                    this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                }
                return false;
            }
            const eligibleNodes = this.#collectEligibleNodesInTree(rootNode);
            if (!eligibleNodes.length) {
                if (!silent) {
                    this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                }
                return false;
            }

            const ai = getAiOrganizer();
            const cfg = ai.readConfig();
            if (!cfg.isConfigured) {
                if (!silent) {
                    const msg =
                        aiStrings[cfg.missingReason] ||
                        aiStrings.missingConfig ||
                        "Please configure AI API settings";
                    this.#noticeToast?.show(msg, { icon: "warn", duration: 3600 });
                    void this.openSettings("ai");
                }
                return false;
            }

            let controller = null;
            try {
                this.#cancelPendingAutoRename(rootNode);
                const AbortCtor = window.AbortController || globalThis.AbortController;
                controller = AbortCtor ? new AbortCtor() : { abort() {}, signal: null };
                this.#aiOrganizing = true;
                this.#aiAbortController = controller;
                this.#parentNavigator?.refreshAiState?.();
                const baseRenameMsg =
                    aiStrings.renamingTreeToast ||
                    aiStrings.loadingToast?.replace("{n}", String(eligibleNodes.length)) ||
                    "Renaming tab tree...";
                if (!silent) {
                    this.#noticeToast?.show(baseRenameMsg, { icon: "loading", duration: 0 });
                }
                const richEntries = await this.#collectRichAiEntries(eligibleNodes, {
                    rootNode,
                    signal: controller.signal,
                });
                if (this.#stopped || window.closed || controller.signal?.aborted) {
                    return false;
                }
                const requestSnap = this.#computeTreeContentSnapshot(rootNode);
                const res = await ai.renameTree({
                    entries: richEntries,
                    locale: i18n.locale,
                    signal: controller.signal,
                    onStatus: ({ phase }) => {
                        if (silent || this.#stopped || controller.signal?.aborted) {
                            return;
                        }
                        if (phase === "investigating") {
                            this.#noticeToast?.show(aiStrings.investigatingToast || baseRenameMsg, {
                                icon: "loading",
                                duration: 0,
                            });
                        } else if (phase === "analyzing") {
                            this.#noticeToast?.show(baseRenameMsg, { icon: "loading", duration: 0 });
                        }
                    },
                });
                if (
                    this.#stopped ||
                    window.closed ||
                    controller.signal?.aborted ||
                    !rootNode.isConnected ||
                    rootNode.closing
                ) {
                    return false;
                }
                if (rootNode.hasAttribute?.(ATTR.virtualGroup) && !this.tree.hasChildren(rootNode)) {
                    return false;
                }
                const applied = this.#applyTreeRootName(rootNode, res.name, { clearCustomTitle: true });
                if (applied) {
                    const postSnap = this.#computeTreeContentSnapshot(rootNode);
                    if (
                        requestSnap.sigs.size > 0 &&
                        postSnap.sigs.size > 0 &&
                        TabsTree.computeTreeChangeRatio(requestSnap.sigs, postSnap.sigs) > 0.3
                    ) {
                        const st = this.#treeAutoRenameStates.get(rootNode);
                        if (st) {
                            st.baselineSigs = new Set(requestSnap.sigs);
                        }
                        this.#evaluateTreeAutoRename(rootNode);
                    }
                    if (!silent) {
                        this.#noticeToast?.show(
                            (aiStrings.renamedTreeSuccessToast || "Renamed tab tree to “{name}”").replace(
                                "{name}",
                                res.name
                            ),
                            { icon: "success", duration: 2800 }
                        );
                    }
                }
                return applied;
            } catch (err) {
                if (err?.name === "AbortError" || controller?.signal?.aborted || this.#stopped) {
                    if (!silent && !controller?._ttSilentCancel && !this.#stopped) {
                        this.#noticeToast?.show(aiStrings.canceledToast || "", {
                            icon: "cancel",
                            duration: 2200,
                        });
                    }
                    return false;
                }
                if (!silent) {
                    this.#noticeToast?.show(this.#formatAiErrorMessage(err), {
                        icon: "error",
                        duration: 6500,
                    });
                }
                return false;
            } finally {
                if (controller && this.#aiAbortController === controller) {
                    this.#aiAbortController = null;
                    this.#aiOrganizing = false;
                }
                if (!this.#stopped) {
                    this.#parentNavigator?.refresh?.();
                    this.#parentNavigator?.refreshAiState?.();
                    this.#pumpAutoRenameQueue();
                }
            }
        }

        #applyAiReorganizedTree({
            section,
            currentTreeRoot,
            sourceNodes,
            snapshot = null,
            existingTrees,
            existingAssignments,
            newGroups,
            ungrouped = [],
        }) {
            const tree = this.tree;
            if (!section?.isConnected) {
                return { movedToExistingCount: 0, createdGroupCount: 0, tabCount: 0 };
            }
            const effectiveSnapshot =
                snapshot ||
                this.#captureAiRunSnapshot(section, sourceNodes, currentTreeRoot ? [currentTreeRoot] : null);
            const { nodeById, aliveSet, unsplitPeersByPrimary } =
                this.#resolveLiveAiSnapshot(effectiveSnapshot);
            if (!aliveSet.size) {
                return { movedToExistingCount: 0, createdGroupCount: 0, tabCount: 0 };
            }

            const countReorgReal = (list) =>
                (list || []).reduce(
                    (acc, entry) =>
                        acc +
                        (entry.folder
                            ? countReorgReal(entry.children)
                            : 1 + countReorgReal(entry.children)),
                    0
                );
            const filterItems = (items) => {
                const out = [];
                for (const item of items || []) {
                    const children = filterItems(item.children);
                    if (item.folder) {
                        if (countReorgReal(children) >= 2) {
                            out.push({
                                folder: true,
                                name: item.name,
                                children,
                            });
                        } else if (children.length) {
                            out.push(...children);
                        }
                        continue;
                    }
                    if (nodeById.has(item.id)) {
                        out.push({ id: item.id, children });
                    } else {
                        out.push(...children);
                    }
                }
                return out;
            };

            const targetWs = effectiveSnapshot.targetWorkspaceId || "";
            const existingRootByKey = new Map();
            const existingNameByKey = new Map();
            for (const ex of existingTrees || []) {
                if (ex?.treeKey) {
                    existingNameByKey.set(ex.treeKey, ex.name || "");
                }
                const rootEl = ex?.rootNode;
                if (
                    rootEl &&
                    rootEl !== currentTreeRoot &&
                    rootEl.isConnected &&
                    !rootEl.closing &&
                    rootEl.parentElement === section &&
                    tree.isNode(rootEl) &&
                    (rootEl.hasAttribute?.(ATTR.virtualGroup) || rootEl.hasAttribute?.(ATTR.hasChildren))
                ) {
                    const exWs = tree.leadOf(rootEl)?.getAttribute?.("zen-workspace-id") || "";
                    if (!targetWs || !exWs || exWs === targetWs) {
                        existingRootByKey.set(ex.treeKey, rootEl);
                    }
                }
            }

            const validExisting = [];
            const rescuedGroups = [];
            for (const ex of existingAssignments || []) {
                const items = filterItems(ex.items);
                if (!items.length) {
                    continue;
                }
                const targetRoot = existingRootByKey.get(ex.treeKey);
                if (targetRoot) {
                    validExisting.push({ targetRoot, items });
                } else {
                    // 若目标已有标签树在 AI 整理期间被关闭或解散，保留其原语义树名建立新分组，避免退化为“其他”
                    rescuedGroups.push({
                        name: existingNameByKey.get(ex.treeKey) || i18n.strings.ai?.otherGroup || "Group",
                        color: "",
                        items,
                    });
                }
            }

            const validNewGroups = [];
            const validUngrouped = filterItems(ungrouped);
            for (const g of [...(newGroups || []), ...rescuedGroups]) {
                const items = filterItems(g.items);
                if (items.length) {
                    validNewGroups.push({ name: g.name, color: g.color, items });
                }
            }
            if (!validExisting.length && !validNewGroups.length && !validUngrouped.length) {
                return { movedToExistingCount: 0, createdGroupCount: 0, tabCount: 0 };
            }

            const insertBefore =
                currentTreeRoot &&
                currentTreeRoot.isConnected &&
                !currentTreeRoot.closing &&
                currentTreeRoot.parentElement === section
                    ? currentTreeRoot
                    : [...section.children].find((n) => aliveSet.has(n)) || null;

            const selectedBefore = gBrowser.selectedTab;
            const survivingOrdered = [];
            for (const el of section.children) {
                if (aliveSet.has(el)) {
                    survivingOrdered.push(el);
                }
            }

            const spawnedBranchesByParent = this.#collectSpawnedAndPromoteExternalChildren(
                survivingOrdered,
                aliveSet,
                effectiveSnapshot
            );

            // 先解绑原当前标签树中的所有参与节点；若原树根或内部嵌套子虚拟文件夹清空后无新开子节点残留，交由虚拟分组回收机制销毁
            const oldTreeVirtualNodes = currentTreeRoot
                ? [currentTreeRoot, ...tree.descendantsOf(currentTreeRoot)].filter((n) =>
                      n?.hasAttribute?.(ATTR.virtualGroup)
                  )
                : [];
            for (const vNode of oldTreeVirtualNodes) {
                this.#clearAutoRenameState(vNode);
                this.#resetClearedPinnedAndSourceRefs(vNode, vNode, section);
                if (vNode !== currentTreeRoot) {
                    tree.setParent(vNode, null);
                }
                if (isOptEnabled("virtualDestroyOnEmpty", true)) {
                    this.#populatedVirtualGroups.add(vNode);
                } else {
                    this.#populatedVirtualGroups.delete(vNode);
                }
            }
            for (const node of survivingOrdered) {
                this.#clearWaiter(node);
                tree.hoverExpanded?.delete?.(node);
                if (tree.hasCollapsedAttr(node)) {
                    tree.setCollapsedAttr(node, false);
                }
                for (const item of [...new Set([node, ...tree.membersOf(node)])]) {
                    if (this.#aiNamedRegularTabs.has(item)) {
                        this.#aiNamedRegularTabs.delete(item);
                        this.#aiNamedRegularTitles.delete(item);
                        this.#restoreRegularTabTitle(item);
                    }
                    item.removeAttribute(ATTR.hidden);
                    item.removeAttribute(ATTR.animating);
                    item.removeAttribute(ATTR.entering);
                    this.#resetClearedPinnedAndSourceRefs(item, node, section);
                    this.#spawnChain.delete(item);
                    this.#pendingMoves.delete(item);
                    this.#pendingGrouped.delete(item);
                    this.#pendingFlashes.delete(item);
                    if (item.id) {
                        this.#waitingForParent.delete(item.id);
                    }
                }
                tree.setParent(node, null);
            }

            const liveMaxDepth = getMaxTreeDepth();
            const maxSubDepth = liveMaxDepth > 0 ? liveMaxDepth : Infinity;
            let firstPlacedLead = null;
            let movedToExistingCount = 0;

            const countItemsRecursive = (items) =>
                (items || []).reduce(
                    (acc, it) => acc + (it.folder ? 0 : 1) + countItemsRecursive(it.children),
                    0
                );
            const batchId = `${Date.now().toString(36)}_${++this.#aiBatchSeq}`;
            let reorgSubFolderSeq = 0;
            const iconPromises = [];

            // 1) 将归入已有标签树的条目挂载到对应已有树末尾，保持层级深度约束与选中页可见性
            for (const { targetRoot, items } of validExisting) {
                if (!targetRoot.isConnected || targetRoot.closing) {
                    continue;
                }
                movedToExistingCount += countItemsRecursive(items);
                let placementTail = tree.contiguousTailOf(targetRoot);
                const baseDepth = tree.depthOf(targetRoot) + 1;
                let containsActiveTab = false;

                const attachToExisting = (branchItems, parentNode, depthNow) => {
                    for (const item of branchItems) {
                        if (item.folder) {
                            if (depthNow >= maxSubDepth) {
                                if (item.children?.length) {
                                    attachToExisting(item.children, parentNode, depthNow);
                                }
                                continue;
                            }
                            reorgSubFolderSeq++;
                            const inheritedExistingColor = this.#resolveEffectiveVirtualFolderColor(parentNode);
                            const subTitle = item.name || i18n.strings.virtualGroup;
                            const subIcons = this.#resolveColoredFolderIcons(null, "", inheritedExistingColor);
                            const subFolderTab = this.#createVirtualGroupTabCore({
                                opener: null,
                                anchorNode: placementTail,
                                afterNode: placementTail,
                                section,
                                groupTitle: subTitle,
                                cardSourceTitle: i18n.formatAiCardTitle(subTitle),
                                sourceUrl: "",
                                sourceKey: `ai:${batchId}_ex_s${reorgSubFolderSeq}`,
                                groupName: subTitle,
                                groupColor: "",
                                icons: subIcons,
                                forceAsyncIcon: true,
                                initialEntries: [],
                            });
                            if (!subFolderTab) {
                                if (item.children?.length) {
                                    attachToExisting(item.children, parentNode, depthNow);
                                }
                                continue;
                            }
                            tree.setParent(subFolderTab, parentNode);
                            placementTail = subFolderTab;
                            if (item.children?.length) {
                                attachToExisting(item.children, subFolderTab, depthNow + 1);
                            }
                            this.#populatedVirtualGroups.add(subFolderTab);
                            const subMeta = this.#getVirtualMeta(subFolderTab, true);
                            if (subMeta) {
                                iconPromises.push(this.#syncVirtualIconAsync(subFolderTab, subMeta, null));
                            }
                            continue;
                        }
                        const node = nodeById.get(item.id);
                        if (!node || !node.isConnected || node.closing || node.parentElement !== section) {
                            continue;
                        }
                        const members = tree.membersOf(node);
                        if (members.includes(selectedBefore)) {
                            containsActiveTab = true;
                        }
                        const lead = tree.leadOf(node);
                        if (lead && !firstPlacedLead) {
                            firstPlacedLead = lead;
                        }
                        let effectiveParent = parentNode;
                        let effectiveDepth = depthNow;
                        while (effectiveDepth > maxSubDepth && effectiveParent && effectiveParent !== targetRoot) {
                            effectiveParent = tree.parentOf(effectiveParent) || targetRoot;
                            effectiveDepth--;
                        }
                        tree.setParent(node, effectiveParent);
                        if (tree.nextNode(placementTail) !== node) {
                            tree.moveNodesAfter(members, placementTail);
                        }
                        placementTail = members[members.length - 1] || node;
                        const childMountParent = effectiveDepth < maxSubDepth ? node : effectiveParent;
                        placementTail = this.#attachUnsplitAndSpawnedAfterNode({
                            node,
                            parentForPeers: effectiveParent,
                            parentForSpawned: childMountParent,
                            placementTail,
                            section,
                            unsplitPeersByPrimary,
                            spawnedBranchesByParent,
                        });
                        for (const sp of spawnedBranchesByParent.get(node) || []) {
                            if (tree.tabsOf(sp.branchNodes).includes(selectedBefore)) {
                                containsActiveTab = true;
                            }
                        }
                        if (item.children?.length) {
                            attachToExisting(
                                item.children,
                                childMountParent,
                                Math.min(effectiveDepth + 1, maxSubDepth)
                            );
                        }
                    }
                };
                attachToExisting(items, targetRoot, Math.min(baseDepth, maxSubDepth));
                if (containsActiveTab && tree.isCollapsed(targetRoot)) {
                    tree.setCollapsedAttr(targetRoot, false);
                }
                if (targetRoot.hasAttribute?.(ATTR.virtualGroup)) {
                    this.#populatedVirtualGroups.add(targetRoot);
                }
            }

            // 2) 为新建主题树创建 AI 虚拟父标签并挂载分支
            const materialized = this.#materializeAiGroupsAndStandalone({
                groups: validNewGroups,
                ungrouped: validUngrouped,
                section,
                nodeById,
                maxSubDepth,
                batchId,
                insertAfter: null,
                insertBefore,
                unsplitPeersByPrimary,
                spawnedBranchesByParent,
                iconPromises,
                initialPlacedLead: firstPlacedLead,
                subSeqRef: { value: reorgSubFolderSeq },
            });
            const createdGroupCount = materialized.createdGroupCount;
            const firstCreatedGroupTab = materialized.firstCreatedGroupTab;
            firstPlacedLead = materialized.firstPlacedLead;

            if (
                selectedBefore?.hasAttribute?.(ATTR.virtualGroup) &&
                !tree.hasChildren(selectedBefore) &&
                (firstPlacedLead || firstCreatedGroupTab)
            ) {
                try {
                    gBrowser.selectedTab = firstPlacedLead || firstCreatedGroupTab;
                } catch (_) {}
            }

            this.rebuild(true);
            for (const el of section.children) {
                if (
                    el.hasAttribute?.(ATTR.virtualGroup) &&
                    el.getAttribute?.(ATTR.virtualSourceKey)?.startsWith(`ai:${batchId}_`)
                ) {
                    this.#pushVirtualCardUpdate(el, true);
                    this.#recordTreeAutoRenameBaseline(el);
                }
            }
            for (const { targetRoot } of validExisting) {
                if (targetRoot.isConnected && targetRoot.hasAttribute?.(ATTR.virtualGroup)) {
                    this.#pushVirtualCardUpdate(targetRoot, true);
                }
            }
            return {
                movedToExistingCount,
                createdGroupCount,
                tabCount: aliveSet.size,
                iconPromises,
            };
        }

        async #runAiReorganizeTree({ contextNodes = null } = {}) {
            if (this.#stopped) {
                return false;
            }
            if (this.#aiOrganizing) {
                this.cancelAiOrganize(false);
                return false;
            }
            const aiStrings = i18n.strings.ai || {};
            const treeCtx = this.getContextTreeInfo(contextNodes);
            const currentTreeRoot = treeCtx.currentTreeRoot;
            const section = treeCtx.section;
            if (!section || !currentTreeRoot) {
                this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                return false;
            }

            const sourceNodes = this.#collectEligibleNodesInTree(currentTreeRoot);
            const existingTrees = this.#collectOtherExistingTrees(section, currentTreeRoot);
            if (
                sourceNodes.length < 1 ||
                (sourceNodes.length < 2 && existingTrees.length < 1)
            ) {
                this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                return false;
            }

            const ai = getAiOrganizer();
            const cfg = ai.readConfig();
            if (!cfg.isConfigured) {
                const msg =
                    aiStrings[cfg.missingReason] ||
                    aiStrings.missingConfig ||
                    "Please configure AI API settings";
                this.#noticeToast?.show(msg, { icon: "warn", duration: 3600 });
                void this.openSettings("ai");
                return false;
            }

            let controller = null;
            try {
                const runSnapshot = this.#captureAiRunSnapshot(
                    section,
                    sourceNodes,
                    currentTreeRoot ? [currentTreeRoot] : null
                );
                this.#cancelAllPendingAutoRenames();
                const AbortCtor = window.AbortController || globalThis.AbortController;
                controller = AbortCtor ? new AbortCtor() : { abort() {}, signal: null };
                this.#aiOrganizing = true;
                this.#aiAbortController = controller;
                this.#parentNavigator?.refreshAiState?.();
                const baseLoadingMsg = (
                    aiStrings.reorganizingTreeToast ||
                    aiStrings.loadingToast ||
                    "AI reorganizing {n} tabs..."
                ).replace("{n}", String(sourceNodes.length));
                this.#noticeToast?.show(baseLoadingMsg, { icon: "loading", duration: 0 });

                const richEntries = await this.#collectRichAiEntries(sourceNodes, {
                    rootNode: currentTreeRoot,
                    includeNodeRef: true,
                    ignoreSyntheticAiLineage: true,
                    signal: controller.signal,
                });
                if (this.#stopped || window.closed || controller.signal?.aborted) {
                    return false;
                }

                const res = await ai.reorganizeTree({
                    entries: richEntries,
                    existingTrees,
                    maxDepth: getMaxTreeDepth(),
                    locale: i18n.locale,
                    otherGroupLabel: aiStrings.otherGroup,
                    signal: controller.signal,
                    onStatus: ({ phase }) => {
                        if (this.#stopped || controller.signal?.aborted) {
                            return;
                        }
                        if (phase === "investigating") {
                            this.#noticeToast?.show(aiStrings.investigatingToast || baseLoadingMsg, {
                                icon: "loading",
                                duration: 0,
                            });
                        } else if (phase === "analyzing") {
                            this.#noticeToast?.show(baseLoadingMsg, { icon: "loading", duration: 0 });
                        }
                    },
                });
                if (this.#stopped || window.closed || controller.signal?.aborted) {
                    return false;
                }

                const applied = this.#applyAiReorganizedTree({
                    section,
                    currentTreeRoot,
                    sourceNodes,
                    snapshot: runSnapshot,
                    existingTrees,
                    existingAssignments: res.existingAssignments,
                    newGroups: res.newGroups,
                    ungrouped: res.ungrouped || [],
                });
                if (applied.iconPromises?.length) {
                    await Promise.allSettled(applied.iconPromises);
                }
                if (this.#stopped || controller.signal?.aborted) {
                    return false;
                }
                if (applied.movedToExistingCount > 0 || applied.createdGroupCount > 0) {
                    const toastMsg = (
                        aiStrings.reorganizedTreeSuccessToast ||
                        "Reorganized {n} tabs ({e} to existing trees, {g} new groups)"
                    )
                        .replace("{n}", String(applied.tabCount))
                        .replace("{e}", String(applied.movedToExistingCount))
                        .replace("{g}", String(applied.createdGroupCount));
                    this.#noticeToast?.show(toastMsg, { icon: "success", duration: 3200 });
                    return true;
                }
                this.#noticeToast?.show(aiStrings.notEnoughTabs || "", { icon: "warn" });
                return false;
            } catch (err) {
                if (err?.name === "AbortError" || controller?.signal?.aborted || this.#stopped) {
                    if (!controller?._ttSilentCancel && !this.#stopped) {
                        this.#noticeToast?.show(aiStrings.canceledToast || "", {
                            icon: "cancel",
                            duration: 2200,
                        });
                    }
                    return false;
                }
                this.#noticeToast?.show(this.#formatAiErrorMessage(err), {
                    icon: "error",
                    duration: 6500,
                });
                return false;
            } finally {
                if (controller && this.#aiAbortController === controller) {
                    this.#aiAbortController = null;
                    this.#aiOrganizing = false;
                }
                if (!this.#stopped) {
                    this.#parentNavigator?.refresh?.();
                    this.#parentNavigator?.refreshAiState?.();
                    this.#pumpAutoRenameQueue();
                }
            }
        }
    }

    // =========================================================================
    // 【生命周期调度：启动、热停用与彻底销毁】
    // =========================================================================

    let destroyed = false;
    let enabled = false;
    let generation = 0;
    let activeInstance = null;
    let sheetLoaded = false;
    let cancelStartupWait = null;

    function loadAuthorSheet() {
        if (sheetLoaded || !window.windowUtils) {
            return;
        }
        const prevURI = window[ACTIVE_SHEET_KEY];
        if (prevURI) {
            try {
                window.windowUtils.removeSheet(prevURI, window.windowUtils.AUTHOR_SHEET);
            } catch (_) {}
        }
        try {
            window.windowUtils.removeSheet(STYLE_URI, window.windowUtils.AUTHOR_SHEET);
        } catch (_) {}
        window.windowUtils.loadSheet(STYLE_URI, window.windowUtils.AUTHOR_SHEET);
        window[ACTIVE_SHEET_KEY] = STYLE_URI;
        sheetLoaded = true;
    }

    function removeAuthorSheet() {
        if (!window.windowUtils) {
            sheetLoaded = false;
            return;
        }
        const activeURI = window[ACTIVE_SHEET_KEY];
        if (activeURI) {
            try {
                window.windowUtils.removeSheet(activeURI, window.windowUtils.AUTHOR_SHEET);
            } catch (_) {}
            delete window[ACTIVE_SHEET_KEY];
        }
        if (sheetLoaded) {
            try {
                window.windowUtils.removeSheet(STYLE_URI, window.windowUtils.AUTHOR_SHEET);
            } catch (_) {}
            sheetLoaded = false;
        }
    }

    /** 等待 Zen 启动就绪后再实例化主控制器，防止在标签容器/工作区未挂稳前误改树结构。 */
    async function waitUntilZenReady(token) {
        if (!window.gZenStartup && window.gBrowserInit?.delayedStartupFinished === false) {
            await new Promise((resolve) => {
                let settled = false;
                const done = () => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    cancelStartupWait = null;
                    try {
                        Services.obs.removeObserver(obs, "browser-delayed-startup-finished");
                    } catch (_) {}
                    window.removeEventListener("unload", done);
                    resolve();
                };
                const obs = (subject, topic) => {
                    if (topic === "browser-delayed-startup-finished" && subject === window) {
                        done();
                    }
                };
                cancelStartupWait = done;
                try {
                    Services.obs.addObserver(obs, "browser-delayed-startup-finished");
                    window.addEventListener("unload", done, { once: true });
                } catch (_) {
                    done();
                }
            });
            if (destroyed || !enabled || token !== generation || window.closed) {
                return false;
            }
        }
        await window.gZenStartup?.promiseInitialized;
        return !destroyed && enabled && token === generation && !window.closed;
    }

    function notifyAiHubBridgeChanged() {
        try {
            Services.obs?.notifyObservers?.(null, AI_HUB_MOD_BRIDGE_TOPIC, MOD_ID);
        } catch (_) {}
    }

    function buildAiHubSnapshot() {
        const aiOrg = getAiOrganizer();
        const defaultPrompt = String(aiOrg?.getDefaultPrompt?.(i18n?.locale) || "").replace(/\r\n?/g, "\n");
        let storedPrompt = "";
        try {
            storedPrompt = String(Services.prefs.getStringPref(`${PREF_BRANCH}aiPrompt`, "") || "").replace(/\r\n?/g, "\n");
        } catch (_) {}
        const isDefault = !storedPrompt.trim() || Boolean(aiOrg?.isBuiltInDefaultPrompt?.(storedPrompt));
        const aiPrompt = isDefault ? defaultPrompt : storedPrompt;
        return {
            modId: MOD_ID,
            prompts: { aiPrompt },
            defaultPrompts: { aiPrompt: defaultPrompt },
            isDefaultPrompt: (key, val) =>
                key === "aiPrompt" && (!String(val ?? "").trim() || Boolean(aiOrg?.isBuiltInDefaultPrompt?.(val))),
        };
    }

    function getAiHubBridgeHosts() {
        const hosts = [];
        const seen = new Set();
        const addHost = (obj) => {
            if (obj && (typeof obj === "object" || typeof obj === "function") && !seen.has(obj)) {
                seen.add(obj);
                hosts.push(obj);
            }
        };
        try { addHost(getExtensionParent()); } catch (_) {}
        try { addHost(getSineManager()); } catch (_) {}
        try { addHost(Services); } catch (_) {}
        return hosts;
    }

    function isAiHubBridgeMap(val) {
        return Boolean(
            val
            && typeof val === "object"
            && typeof val.get === "function"
            && typeof val.set === "function"
            && typeof val.delete === "function"
        );
    }

    function registerAiHubBridge() {
        if (destroyed || !enabled || window.closed) {
            return;
        }
        for (const host of getAiHubBridgeHosts()) {
            try {
                let bridges = host[AI_HUB_MOD_BRIDGES_KEY];
                if (!isAiHubBridgeMap(bridges)) {
                    bridges = new Map();
                    host[AI_HUB_MOD_BRIDGES_KEY] = bridges;
                }
                let modEntries = bridges.get(MOD_ID);
                if (!isAiHubBridgeMap(modEntries)) {
                    modEntries = new Map();
                    bridges.set(MOD_ID, modEntries);
                }
                modEntries.set(window, {
                    getSnapshot: buildAiHubSnapshot,
                });
                notifyAiHubBridgeChanged();
                return;
            } catch (_) {}
        }
    }

    function unregisterAiHubBridge() {
        let removed = false;
        for (const host of getAiHubBridgeHosts()) {
            try {
                const bridges = host[AI_HUB_MOD_BRIDGES_KEY];
                if (isAiHubBridgeMap(bridges)) {
                    const modEntries = bridges.get(MOD_ID);
                    if (isAiHubBridgeMap(modEntries)) {
                        removed = modEntries.delete(window) || removed;
                        if (modEntries.size === 0) {
                            bridges.delete(MOD_ID);
                        }
                    }
                    if (bridges.size === 0) {
                        delete host[AI_HUB_MOD_BRIDGES_KEY];
                    }
                }
            } catch (_) {}
        }
        if (removed) {
            notifyAiHubBridgeChanged();
        }
    }

    function clearAiHubModBridge() {
        let removed = false;
        for (const host of getAiHubBridgeHosts()) {
            try {
                const bridges = host[AI_HUB_MOD_BRIDGES_KEY];
                if (isAiHubBridgeMap(bridges)) {
                    removed = bridges.delete(MOD_ID) || removed;
                    if (bridges.size === 0) {
                        delete host[AI_HUB_MOD_BRIDGES_KEY];
                    }
                }
            } catch (_) {}
        }
        if (removed) {
            notifyAiHubBridgeChanged();
        }
    }

    function start() {
        if (destroyed || enabled || window.closed) {
            return;
        }
        enabled = true;
        const token = ++generation;

        (async () => {
            if (!(await waitUntilZenReady(token))) {
                return;
            }
            if (window.gTabsTree && window.gTabsTree !== activeInstance) {
                try {
                    window.gTabsTree.stop?.();
                } catch (_) {}
            }
            const instance = new TabsTree(() => stop());
            activeInstance = instance;
            window.gTabsTree = instance;
            loadAuthorSheet();
            instance.init();
            if (enabled && !destroyed && token === generation && activeInstance === instance) {
                registerAiHubBridge();
            }
        })().catch((err) => {
            console.error(`[Sine:${SCRIPT_NAME}] 启动失败:`, err);
            stop();
        });
    }

    function stop() {
        enabled = false;
        generation++;
        cancelStartupWait?.();
        unregisterAiHubBridge();
        const instance = activeInstance;
        activeInstance = null;
        if (instance) {
            try {
                instance.uninit();
            } catch (err) {
                console.error(`[Sine:${SCRIPT_NAME}] 停止异常:`, err);
            }
            if (window.gTabsTree === instance) {
                delete window.gTabsTree;
            }
        }
        removeAuthorSheet();
    }

    let windowUnloading = false;
    const onBeforeWindowUnload = () => {
        windowUnloading = true;
    };
    window.addEventListener("beforeunload", onBeforeWindowUnload);

    function destroy() {
        if (destroyed) {
            return;
        }
        destroyed = true;
        window.removeEventListener("beforeunload", onBeforeWindowUnload);
        window.removeEventListener("unload", destroy);
        stop();
        if (globalThis[CONTROLLER_KEY]?.destroy === destroy) {
            delete globalThis[CONTROLLER_KEY];
        }
        if (!window.closed && !windowUnloading) {
            isModDisabledOrRemovedOnDisk()
                .then((disabledOrRemoved) => {
                    const globalDisabled =
                        Services.prefs.getBoolPref?.("sine.mods.disable-all", false) ?? false;
                    if (!window.closed && !windowUnloading && (disabledOrRemoved || globalDisabled)) {
                        closeModSettingsTabsInWindow(window);
                    }
                })
                .catch(() => {});
        }
        if (!browserWatcher?.handle && !window.closed) {
            scheduleFallbackUninstallCheck();
        }
    }

    globalThis[CONTROLLER_KEY] = Object.freeze({ destroy });
    window.addEventListener("unload", destroy, { once: true });
    try {
        // 直接在入口脚本顶层调用 addUnloadListener，确保 Components.stack.caller 精准绑定本 Mod URI
        (window.addUnloadListener || globalThis.addUnloadListener)?.(destroy);
    } catch (err) {
        console.error(`[Sine:${SCRIPT_NAME}] 注册 Sine 卸载回调失败:`, err);
    }

    start();
})();
