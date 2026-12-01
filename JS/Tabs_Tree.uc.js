// ==UserScript==
// @name           标签页树 (Tabs Tree)
// @description    在 Zen 原生垂直标签栏中提供树状标签页：自动嵌套、折叠/展开、层级引导线、拖拽挂载、分屏视图、虚拟分组与会话持久化
// @author         阳熙来
// @include        chrome://browser/content/browser.xhtml
// @shutdown       window.__tabsTreeController?.destroy()
// ==/UserScript==
/**
 * ============================================================================
 * 标签页树 (Tabs Tree) - 独立 Sine Mod 入口脚本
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
    const SCRIPT_CHROME_URI =
        RESOLVED_SCRIPT_URI || `chrome://sine/content/${MOD_ID}/JS/${SCRIPT_NAME}.uc.js`;
    const ACTIVE_SHEET_KEY = "__tabsTreeActiveStyleURI";
    const STORE_KEY = "TabsTree";
    const PREF_BRANCH = "sine.tabs-tree.";
    const UNINSTALL_WATCHER_KEY = Symbol.for("tabs-tree.uninstallWatcher");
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
        if (el.attributes) {
            for (const attr of [...el.attributes]) {
                if (attr.name.startsWith("tt-")) {
                    el.removeAttribute(attr.name);
                }
            }
        }
        el.classList?.remove?.("tt-twisty-hover");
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
        if (tabData.extData && Object.hasOwn(tabData.extData, STORE_KEY)) {
            delete tabData.extData[STORE_KEY];
            changed = true;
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
                "tt-toast",
                "tt-context-separator-above",
                "tt-context-menu",
                "tt-context-popup",
                "tt-context-separator-below",
                "tt-keyset",
                "tt-commandset",
                "tt-i18n-settings-style",
                "theme-Tabs-Tree",
            ]) {
                doc.getElementById(id)?.remove?.();
            }
            for (const el of doc.querySelectorAll?.(
                ".tt-twisty, .tt-count, .tt-status-dot, .tt-child-audio, .tt-guides"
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
    }

    function purgeBrowserWindow(win) {
        removeWindowOverlaysAndStyles(win);
        const gb = win.gBrowser;
        const ss = win.SessionStore;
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
            if (isVirtualTab(win, tab)) {
                virtualTabs.push(tab);
                virtualSet.add(tab);
            }
            try {
                ss?.deleteCustomTabValue?.(tab, STORE_KEY);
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
                if (!isVirtualTabState(entry?.state)) {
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

    function scheduleFallbackUninstallCheck() {
        let attempts = 0;
        const delays = [120, 400, 1200];
        const checkNext = () => {
            const delay = delays[attempts++];
            if (delay === undefined) {
                return;
            }
            try {
                const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
                timer.initWithCallback(
                    {
                        async notify() {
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
            } catch (_) {}
        };
        checkNext();
    }

    const MOD_FACTORY_KEY = "__tabsTreeModFactory";
    const SUBMOD_BASE_URI = `chrome://sine/content/${MOD_ID}/JS/tabs_tree/`;
    const SUBMOD_CACHE_BUSTER = Date.now();

    /** 通过 Services.scriptloader 按需加载内部子模块并注入最小依赖，避免多文件全局命名冲突。 */
    function loadSubmodule(filename, deps) {
        delete globalThis[MOD_FACTORY_KEY];
        try {
            Services.scriptloader.loadSubScriptWithOptions(
                `${SUBMOD_BASE_URI}${filename}?v=${SUBMOD_CACHE_BUSTER}`,
                { target: window, ignoreCache: true }
            );
            const factory = globalThis[MOD_FACTORY_KEY];
            if (typeof factory !== "function") {
                throw new Error(`[Sine:${SCRIPT_NAME}] 子模块未导出有效工厂函数: ${filename}`);
            }
            return factory(deps);
        } finally {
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
        const localePrefObs = {
            observe: (subject, topic, data) => {
                if (!settingsStopped && topic === "nsPref:changed" && data === "intl.locale.requested") {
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
            Services.obs.addObserver?.(appLocaleObs, "intl:app-locales-changed");
        } catch (_) {}

        const destroySettingsI18n = () => {
            if (settingsStopped) {
                return;
            }
            settingsStopped = true;
            window.removeEventListener("unload", destroySettingsI18n);
            try {
                Services.prefs.removeObserver?.("intl.locale.requested", localePrefObs);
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
    const C = loadSubmodule("constants.js", { SCRIPT_NAME, Services, document, i18n });
    const {
        ATTR,
        STATUS_ATTRS,
        CHILD_ATTENTION_SELECTOR,
        tabNeedsAttention,
        INDENT_PX,
        MAX_DEPTH_WALK,
        INCLUDE_PARENT_IN_COUNT,
        NAVIGATOR_ENABLED,
        PREF_MAX_DEPTH,
        DEFAULT_MAX_DEPTH,
        getMaxTreeDepth,
        isOptEnabled,
        TAB_EVENTS,
        VIRTUAL_GROUP_ICON,
        VIRTUAL_PAGE_FALLBACK_ICON,
        CHILD_PAGE_FALLBACK_ICON,
        unwrapTabIcon,
        isDummyTabIcon,
        isTabStripSafeIcon,
        needsAsyncIconResolution,
        prettySourceHost,
        adaptSvgTextForImg,
        adaptSvgUriForImg,
        arrayBufferToBase64,
        getVirtualPageMarker,
        formatNoticeTooltip,
        makeVirtualGroupURI,
        STYLE_URI,
        setAttr,
        isSidebarExpanded,
    } = C;

    const Tree = loadSubmodule("tree.js", { C, gBrowser });
    const Renderer = loadSubmodule("renderer.js", { C, window, document, gBrowser });
    const Store = loadSubmodule("store.js", { C, document, SessionStore });
    const DragAndDrop = loadSubmodule("dnd.js", { C, SCRIPT_NAME, patchMethod, document, gBrowser });
    const createParentNavigator = loadSubmodule("navigator.js", { C, Services, document, window, gBrowser });
    const { createTreeMenu, createShortcuts, createNoticeToast } = loadSubmodule("ui.js", {
        C,
        window,
        document,
        gBrowser,
        Services,
    });

    // =========================================================================
    // 【模块 6：主控制器 (TabsTree)】
    // =========================================================================

    const MAX_CLOSED_META = 128;
    const TAB_HOVER_EXPAND_DELAY_MS = 500;

    class TabsTree {
        scriptURL = SCRIPT_CHROME_URI;
        tree = new Tree();
        renderer = new Renderer(this.tree);
        store = new Store(
            () => this.scheduleFlush(),
            (tab) => this.#ancestorIdsForStore(tab),
            (tab, state) => this.#onVirtualRestore(tab, state),
            (tab) => this.#getVirtualMeta(tab, false),
            (tab) => this.#waitingTargetsForStore(tab)
        );
        dnd = new DragAndDrop(
            this.tree,
            (nodes) => {
                if (nodes) {
                    for (const n of nodes) {
                        this.#clearWaiter(n);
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
        #statusRefreshQueued = false;
        #twistyHoverTab = null;
        #parentNavigator = null;
        #treeMenu = null;
        #noticeToast = createNoticeToast();
        #hoverExpandTarget = null;
        #hoverExpandTimer = null;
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
        #closeSeq = 0;
        #waitSeq = 0;
        #ownerOnClose = new WeakMap();
        #pendingOwners = new WeakMap();
        #lastRelatedFrom = new WeakMap();
        #spawnChain = new WeakMap();

        // -------- 固定页虚拟分组状态与图标解析缓存 --------
        #pinnedGroups = new WeakMap();
        #virtualMeta = new WeakMap();
        #lastCardPayloads = new WeakMap();
        #virtualChildTargets = new WeakMap();
        #populatedVirtualGroups = new WeakSet();
        #refreshedVirtualTabs = new WeakSet();
        #creatingVirtualGroup = false;
        #cleaningVirtualGroups = false;
        #applyingVirtualVisuals = false;
        #activeVirtualSyncQueued = false;
        #virtualRepairTimers = new Map();
        #virtualIconTokens = new WeakMap();
        #iconDataUriCache = new Map();
        #iconInflight = new Map();

        // -------- 焦点、预览悬停与通信桥接生命周期 --------
        #activeTab = null;
        #previewTab = null;
        #virtualFrameBridge = null;
        #delayedSwitchBridge = null;
        #expandingClose = false;
        #expandingRemoveTabs = false;
        #suppressCloseFlush = 0;
        #pendingFlushAfterCloseBatch = false;
        #silentCloseTabs = new WeakSet();
        #deferredCloseBatches = new WeakMap();
        #activeCloseBatchParents = new WeakMap();
        #closeBatchCleanups = new Set();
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

        /** 初始化事件监听、Zen 原生补丁、快捷键/右键菜单，并恢复当前窗口已有会话树状态。 */
        init() {
            this.#activeTab = gBrowser.selectedTab;
            const syncParentNavigator = () => {
                if (isOptEnabled(NAVIGATOR_ENABLED)) {
                    this.#parentNavigator ??= createParentNavigator();
                } else {
                    this.#parentNavigator?.destroy();
                    this.#parentNavigator = null;
                }
            };
            syncParentNavigator();
            this.#cleanups.push(() => {
                this.#parentNavigator?.destroy();
                this.#parentNavigator = null;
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
                        if (data === PREF_BRANCH + NAVIGATOR_ENABLED) {
                            syncParentNavigator();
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
            window.addEventListener("click", this, true);
            window.addEventListener("dblclick", this, true);
            window.addEventListener("mouseover", this, true);
            window.addEventListener("mousemove", this, true);
            window.addEventListener("mouseout", this, true);
            this.#cleanups.push(
                () => {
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
                    window.removeEventListener("click", this, true);
                    window.removeEventListener("dblclick", this, true);
                    window.removeEventListener("mouseover", this, true);
                    window.removeEventListener("mousemove", this, true);
                    window.removeEventListener("mouseout", this, true);
                    this.#setTwistyHover(null);
                    this.#setHoverExpandTarget(null);
                    this.tree.hoverExpanded.clear();
                },
                this.#attachClosePatches(),
                this.#attachOpenAnimationPatch(),
                this.#attachPreviewHook(),
                this.#attachVirtualFrameBridge(),
                this.#attachDelayedSwitchBridge(),
                this.dnd.attach(),
                (this.#treeMenu = createTreeMenu(this)).destroy,
                createShortcuts(this),
                () => this.#noticeToast?.destroy()
            );

            for (const tab of gBrowser.tabs) {
                this.store.restore(tab);
            }
            for (const tab of gBrowser.tabs) {
                this.store.pull(tab);
            }
            // 会话重启后若仍保留“等待已关闭父节点撤销还原”的提升子节点，为其续种内存等待队列
            for (const tab of gBrowser.tabs) {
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
            for (const node of this.tree.allNodes()) {
                if (node.hasAttribute(ATTR.virtualGroup)) {
                    if (this.tree.hasChildren(node)) {
                        this.#populatedVirtualGroups.add(node);
                    }
                    const meta = this.#getVirtualMeta(node, true);
                    this.#ensureVirtualTabVisuals(node, true);
                    this.#refreshVirtualPageIfStale(node, meta);
                    if (
                        meta &&
                        (meta.hasFallbackIcon ||
                            needsAsyncIconResolution(meta.rawOpenerIcon || meta.tabIcon) ||
                            meta.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON)
                    ) {
                        void this.#syncVirtualIconAsync(node, meta);
                    }
                }
            }
            this.rebuild();
            this.#delayedSwitchBridge?.syncAll?.();
            this.#refreshOpenSettingsDocs();
        }

        /** 同步更新当前窗口中已打开的 about:preferences#sineMods 设置页文案。 */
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
                    this.#refreshedVirtualTabs.delete(t);
                    const meta = this.#getVirtualMeta(t, true);
                    if (meta) {
                        const rawSrc =
                            meta.sourceTitle && meta.sourceTitle !== i18n.strings.sourceTab
                                ? meta.sourceTitle
                                : "";
                        meta.autoTitle = i18n.formatVirtualTitle(rawSrc);
                        if (!meta.customTitle) {
                            meta.groupTitle = meta.autoTitle;
                        }
                        this.#ensureVirtualTabVisuals(t, true);
                        this.#refreshVirtualPageIfStale(t, meta);
                        touched = true;
                    }
                }
            }
            if (touched) {
                this.store.persistAll();
            }
            this.#refreshOpenSettingsDocs();
        }

        /** 停用控制器并全面释放定时器、动画帧、弱引用映射表、通信桥与 DOM 补丁。 */
        uninit() {
            this.#stopped = true;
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
            this.#pendingGrouped.clear();
            this.#pendingFlashes.clear();
            this.#waitingForParent.clear();
            this.#waiterEntry = new WeakMap();
            this.#closedMeta.clear();
            this.#closedChildCounts.clear();
            this.#ownerOnClose = new WeakMap();
            this.#pendingOwners = new WeakMap();
            this.#lastRelatedFrom = new WeakMap();
            this.#spawnChain = new WeakMap();
            this.#pinnedGroups = new WeakMap();
            this.#virtualMeta = new WeakMap();
            this.#lastCardPayloads = new WeakMap();
            this.#virtualChildTargets = new WeakMap();
            this.#populatedVirtualGroups = new WeakSet();
            this.#refreshedVirtualTabs = new WeakSet();
            this.#virtualIconTokens = new WeakMap();
            this.#activeVirtualSyncQueued = false;
            this.#iconDataUriCache.clear();
            this.#iconInflight.clear();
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

            return () => {
                for (const h of handles.reverse()) {
                    try {
                        h.remove();
                    } catch (_) {}
                }
            };
        }

        /** 修正 Zen 垂直标签打开动画在隐藏子树或中途插入时的 margin-bottom 起止帧，消除闪烁跳动。 */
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
                            return;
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
                    }
                    this.#recordOpenerCandidate(target);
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
                    this.#lastRelatedFrom.delete(next);
                    if (prev && prev !== next) {
                        this.#spawnChain.delete(prev);
                        this.#spawnChain.delete(this.nodeOf(prev));
                        this.#spawnChain.delete(next);
                        this.#spawnChain.delete(this.nodeOf(next));
                        this.#ownerOnClose.delete(prev);
                        if (this.#pendingOwners.get(next) === prev) {
                            this.#ownerOnClose.set(next, prev);
                            this.#pendingOwners.delete(next);
                        } else {
                            const prevRel = this.#lastRelatedFrom.get(prev);
                            if (prevRel) {
                                this.#pendingOwners.delete(prevRel.tab);
                                this.#lastRelatedFrom.delete(prev);
                            }
                        }
                    }
                    if (next) {
                        const node = this.nodeOf(next);
                        this.#keepSelectedHoverBranchesOpen(node);
                        if (node?.hasAttribute(ATTR.hidden)) {
                            this.#expandAncestors(node);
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
                    const value = this.store.sessionValueOf(target);
                    const alreadyCurrent =
                        this.store.hasSaved(target) && this.store.savedValue(target) === value;
                    if (!alreadyCurrent) {
                        this.store.restore(target);
                        this.#pendingRestores.add(target);
                        this.scheduleFlush();
                    }
                    if (target?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#ensureVirtualTabVisuals(target, true);
                    }
                    break;
                }
                case "SSTabRestored":
                    if (target?.hasAttribute?.(ATTR.virtualGroup)) {
                        this.#ensureVirtualTabVisuals(target, true);
                        this.#refreshVirtualPageIfStale(target);
                    }
                    break;
                case "TabAttrModified": {
                    if (!gBrowser.isTab(target) || target.closing) {
                        break;
                    }
                    const changed = event.detail?.changed;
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
                        this.#ensureVirtualTabVisuals(target, false);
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
                                (a) => a === "image" || a === "zen-static-icon" || a === "pending" || STATUS_ATTRS.has(a)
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
                    if (this.#parentNavigator?.move(event)) {
                        this.#setTwistyHover(null);
                        this.#restoreHoverCollapsed();
                        break;
                    }
                    this.#setTwistyHover(isSidebarExpanded() ? this.#expandedTwistyTab(event) : null);
                    if (gBrowser.tabContainer.contains(target)) {
                        const tab = target.closest?.(".tabbrowser-tab");
                        this.#setHoverExpandTarget(event.buttons || !tab ? null : this.nodeOf(tab));
                    } else {
                        this.#restoreHoverCollapsed();
                    }
                    break;
                case "mouseout":
                    if (!event.relatedTarget) {
                        this.#setTwistyHover(null);
                        if (target?.ownerDocument === document) this.#parentNavigator?.leaveWindow(event);
                    }
                    if (gBrowser.tabContainer.contains(target) && !gBrowser.tabContainer.contains(event.relatedTarget)) {
                        this.#restoreHoverCollapsed();
                    }
                    break;
                case "mousedown":
                    clearTimeout(this.#hoverExpandTimer);
                    this.#hoverExpandTimer = null;
                    this.#onTwistyMouse(event);
                    break;
                case "click":
                    this.#onTwistyMouse(event);
                    break;
                case "dblclick":
                    this.#onTabDblClick(event);
                    break;
            }
        }

        /** 记录当前焦点页刚打开子页的“唯一未切走期间”归属关系，用于刚点开即关时回跳来源页。 */
        #recordOpenerCandidate(tab) {
            const active = this.#activeTab ?? gBrowser.selectedTab;
            if (!active || active === tab || !tab?.openerTab) {
                return;
            }
            let opener = tab.openerTab;
            if (opener.hasAttribute("zen-glance-tab")) {
                opener = window.gZenGlanceManager?.getTabOrGlanceParent?.(opener) ?? opener;
            }
            const activeNode = this.nodeOf(active);
            const openerNode = this.nodeOf(opener);
            if (opener !== active && (!this.tree.isNode(activeNode) || openerNode !== activeNode)) {
                return;
            }
            const rel = this.#lastRelatedFrom.get(active);
            if (rel) {
                this.#pendingOwners.delete(rel.tab);
                this.#ownerOnClose.delete(rel.tab);
                rel.count++;
                rel.tab = tab;
            } else {
                this.#lastRelatedFrom.set(active, { count: 1, tab });
                this.#pendingOwners.set(tab, active);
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
                if (tree.isCollapsed(p)) {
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
         * 严格以 Zen Browser 本身已经加载和显示在标签栏/Essentials 中的图标为首选
         * （第 1 轮直取已渲染位图/原生安全图标，第 2 轮本地 URI/SVG 优先于远程 HTTP URL）。
         */
        #extractSyncTabIcon(tab) {
            if (!tab) {
                return "";
            }
            let rawBrowserIcon = "";
            try {
                rawBrowserIcon =
                    typeof gBrowser.getIcon === "function"
                        ? gBrowser.getIcon(tab)
                        : tab.linkedBrowser?.mIconURL;
            } catch (_) {}
            let domImgSrc = "";
            try {
                domImgSrc =
                    tab.iconImage?.currentSrc ||
                    tab.iconImage?.getAttribute?.("src") ||
                    tab.querySelector?.(".tab-icon-image")?.getAttribute?.("src") ||
                    "";
            } catch (_) {}
            let essentialCssIcon = "";
            try {
                const cssVal = tab.style?.getPropertyValue?.("--zen-essential-tab-icon") || "";
                const m = cssVal.match(/^\s*url\(\s*["']?(.+?)["']?\s*\)\s*$/i);
                if (m) {
                    essentialCssIcon = m[1];
                }
            } catch (_) {}
            const candidates = [
                rawBrowserIcon,
                tab.getAttribute?.("image"),
                domImgSrc,
                tab.linkedBrowser?.mIconURL,
                tab.zenStaticIcon,
                tab.getAttribute?.("zen-static-icon"),
                tab._zenPinnedInitialState?.image,
                tab.linkedBrowser?.__SS_restore_data?.image,
                essentialCssIcon,
            ];
            let firstLocal = "";
            let firstSvg = "";
            let firstRemote = "";
            for (const raw of candidates) {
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

        /** 缓存并复用图标拉取结果（带并发合并与 4s 超时保护），将远程或 chrome/page-icon 转为內联 Data URI。 */
        async #fetchAsDataUri(iconUrl) {
            if (!iconUrl) {
                return "";
            }
            if (/^data:image\//i.test(iconUrl)) {
                return adaptSvgUriForImg(iconUrl);
            }
            const cached = this.#iconDataUriCache.get(iconUrl);
            if (cached !== undefined) {
                return cached;
            }
            const inflight = this.#iconInflight.get(iconUrl);
            if (inflight) {
                return inflight;
            }
            const task = (async () => {
                if (iconUrl.startsWith("page-icon:")) {
                    const innerUrl = iconUrl.slice("page-icon:".length);
                    const fromPlaces = await this.#placesFaviconForUrl(innerUrl);
                    if (fromPlaces) {
                        return fromPlaces;
                    }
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
                        return "";
                    }
                    const ctype = (resp.headers?.get?.("content-type") || "").toLowerCase();
                    if (ctype.includes("svg") || /\.svg(?:[?#]|$)/i.test(iconUrl)) {
                        const svgText = await resp.text();
                        return adaptSvgTextForImg(svgText) || "";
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
                    return "";
                } finally {
                    if (abortTimer) {
                        clearTimeout(abortTimer);
                    }
                }
            })();

            this.#iconInflight.set(iconUrl, task);
            try {
                const resolved = await task;
                if (resolved && !this.#stopped) {
                    if (this.#iconDataUriCache.size >= 64) {
                        const oldestKey = this.#iconDataUriCache.keys().next().value;
                        this.#iconDataUriCache.delete(oldestKey);
                    }
                    this.#iconDataUriCache.set(iconUrl, resolved);
                }
                return resolved;
            } finally {
                this.#iconInflight.delete(iconUrl);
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

        /** 从 Firefox Places 本地历史图标库按完整 URL 或站点根域名查询 Favicon Data URI（不触发网络请求）。 */
        async #placesFaviconForUrl(url) {
            if (!url || !/^https?:/i.test(url) || typeof ChromeUtils === "undefined") {
                return "";
            }
            const cacheKey = `places:${url.split("#")[0]}`;
            const cached = this.#iconDataUriCache.get(cacheKey);
            if (cached !== undefined) {
                return cached;
            }
            try {
                const { PlacesUtils } = ChromeUtils.importESModule(
                    "resource://gre/modules/PlacesUtils.sys.mjs"
                );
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
                            const normalized = adaptSvgUriForImg(dataSpec);
                            if (normalized && !this.#stopped) {
                                if (this.#iconDataUriCache.size >= 64) {
                                    const oldestKey = this.#iconDataUriCache.keys().next().value;
                                    this.#iconDataUriCache.delete(oldestKey);
                                }
                                this.#iconDataUriCache.set(cacheKey, normalized);
                            }
                            return normalized;
                        }
                    } catch (_) {}
                }
                return "";
            } catch (_) {
                return "";
            }
        }

        /** 同步阶段分别解析适合标签栏小图与页面跳转卡片使用的图标。 */
        #resolveSyncIcons(opener, tab = null, savedIcon = "") {
            const openerRaw = opener && !opener.closing ? this.#extractSyncTabIcon(opener) : "";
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
            const pageDataCandidate = [openerRaw, tabRaw, savedSafe].find(
                (icon) => icon && /^data:image\//i.test(icon)
            );
            const pageIcon = pageDataCandidate
                ? adaptSvgUriForImg(pageDataCandidate)
                : VIRTUAL_PAGE_FALLBACK_ICON;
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
            const sourceTitle =
                inferredSourceTitle || prettySourceHost(sourceUrl) || i18n.strings.sourceTab;
            const autoTitle = i18n.formatVirtualTitle(inferredSourceTitle);
            const customTitle =
                state?.virtualCustomTitle ||
                (tab.zenStaticLabel &&
                tab.zenStaticLabel !== autoTitle &&
                tab.zenStaticLabel !== rawLabel
                    ? tab.zenStaticLabel
                    : rawLabel && !strippedSource && !i18n.isDefaultGroupTitle(rawLabel)
                      ? rawLabel
                      : "");
            const groupTitle = customTitle || autoTitle;
            const icons = this.#resolveSyncIcons(openerEl, tab, state?.virtualIcon || "");
            return {
                openerEl,
                meta: {
                    groupTitle,
                    autoTitle,
                    customTitle,
                    sourceTitle,
                    sourceUrl,
                    openerId,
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
            this.#applyVirtualGroupVisuals(tab, meta);
            if (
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
                this.#pushVirtualCardUpdate(tab);
                this.store.persistAll();
            } else if (!staticLabel && meta.customTitle) {
                meta.customTitle = "";
                meta.groupTitle =
                    meta.autoTitle || i18n.formatVirtualTitle(meta.sourceTitle);
                this.#applyVirtualGroupVisuals(tab, meta);
                this.#pushVirtualCardUpdate(tab);
                this.store.persistAll();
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

        /** 解除虚拟父标签在来源固定页分组表中的占用记录（供关闭与取消虚拟化路径复用）。 */
        #detachPinnedGroupRef(tab) {
            const openerId = tab.getAttribute?.(ATTR.virtualOpener);
            if (!openerId) {
                return;
            }
            const opener = document.getElementById(openerId);
            const bySection = opener ? this.#pinnedGroups.get(opener) : null;
            if (bySection) {
                const sec = tab.parentElement;
                const rec = sec ? bySection.get(sec) : null;
                if (rec && rec.groupTab === tab) {
                    rec.groupTab = null;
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
            this.#refreshedVirtualTabs.delete(tab);
            this.#virtualIconTokens.delete(tab);
            this.#clearVirtualRepairTimer(tab);
            tab.removeAttribute?.(ATTR.virtualGroup);
            tab.removeAttribute?.(ATTR.virtualOpener);
            tab.removeAttribute?.(ATTR.virtualFallbackIcon);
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
            const candidateIcon =
                meta?.tabIcon &&
                !isDummyTabIcon(meta.tabIcon) &&
                (isTabStripSafeIcon(meta.tabIcon) || /^data:image\/svg\+xml/i.test(meta.tabIcon))
                    ? meta.tabIcon
                    : "";
            const isFallback = !candidateIcon || candidateIcon === VIRTUAL_GROUP_ICON;
            const finalIcon = isFallback ? VIRTUAL_GROUP_ICON : candidateIcon;

            this.#applyingVirtualVisuals = true;
            try {
                tab.zenStaticLabel = finalTitle;
                tab._zenChangeLabelFlag = true;
                setAttr(tab, "label", finalTitle);
                try {
                    gBrowser._setTabLabel?.(tab, finalTitle, {
                        isContentTitle: true,
                        _zenChangeLabelFlag: true,
                    });
                } catch (_) {}

                tab.toggleAttribute(ATTR.virtualFallbackIcon, isFallback);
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
                if (!appliedImg || isDummyTabIcon(appliedImg)) {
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
            const expectedTabIcon = meta.tabIcon || VIRTUAL_GROUP_ICON;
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
                isDummyTabIcon(curImage) ||
                curSrc !== curImage ||
                !curSrc ||
                isBroken ||
                tab.zenStaticIcon !== expectedTabIcon ||
                tab.getAttribute("label") !== meta.groupTitle;
            if (needRepair) {
                this.#applyVirtualGroupVisuals(tab, meta);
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

            const opener =
                openerHint && gBrowser.isTab(openerHint) && !openerHint.closing && openerHint.isConnected
                    ? openerHint
                    : this.#resolveJumpTargetTab(groupTab, false);
            const rawOpener = opener ? this.#extractSyncTabIcon(opener) : "";
            const initialRaw =
                rawOpener ||
                (meta.rawOpenerIcon && !isDummyTabIcon(meta.rawOpenerIcon) && meta.rawOpenerIcon !== VIRTUAL_GROUP_ICON
                    ? meta.rawOpenerIcon
                    : "");

            let dataCandidate = "";
            if (initialRaw && /^data:image\//i.test(initialRaw)) {
                dataCandidate = adaptSvgUriForImg(initialRaw);
            } else if (
                initialRaw &&
                !isDummyTabIcon(initialRaw) &&
                initialRaw !== VIRTUAL_GROUP_ICON &&
                !/^https?:/i.test(initialRaw)
            ) {
                // 优先读取本地 chrome:/resource:/page-icon: 等已有图标资源，暂不触发远程 HTTP 请求
                dataCandidate = await this.#fetchAsDataUri(initialRaw);
            }
            if (isStale()) {
                return;
            }
            if (!dataCandidate && meta.sourceUrl) {
                // 优先查询 Zen / Firefox 本地 Places 缓存图标库，其次才回退请求远程 URL
                const placesIcon = await this.#placesFaviconForUrl(meta.sourceUrl);
                if (placesIcon) {
                    dataCandidate = adaptSvgUriForImg(placesIcon);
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
                dataCandidate = await this.#fetchAsDataUri(initialRaw);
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
                    meta.autoTitle = i18n.formatVirtualTitle(freshTitle);
                    if (!meta.customTitle) {
                        meta.groupTitle = meta.autoTitle;
                    }
                    updated = true;
                }
                if (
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
            let fallback = null;
            for (const t of gBrowser.tabs) {
                if (t.closing || t === virtualTab || t.hasAttribute(ATTR.virtualGroup)) {
                    continue;
                }
                if (this.#extractOpenerUrl(t) !== sourceUrl) {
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

        focusTab(target) {
            if (!target?.isConnected || target.closing) {
                return;
            }
            const node = this.nodeOf(target);
            if (node?.hasAttribute(ATTR.hidden)) {
                this.#expandAncestors(node);
            }
            if (typeof window.gZenWorkspaces?.switchTabIfNeeded === "function") {
                return Promise.resolve(window.gZenWorkspaces.switchTabIfNeeded(target)).catch(() => {
                    if (target.isConnected && !target.closing) {
                        gBrowser.selectedTab = target;
                    }
                });
            }
            gBrowser.selectedTab = target;
        }

        openTreeContextMenu(tab, screenX, screenY) {
            if (!this.#stopped) this.#treeMenu?.open(tab, screenX, screenY);
        }

        #jumpToVirtualOpener(virtualTab) {
            if (!virtualTab || virtualTab.closing || this.#stopped) {
                return;
            }
            const target = this.#resolveJumpTargetTab(virtualTab, true);
            if (target) {
                this.focusTab(target);
                return;
            }
            const meta = this.#getVirtualMeta(virtualTab, true);
            const sourceUrl = meta?.sourceUrl;
            if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
                if (typeof gBrowser.addWebTab === "function") {
                    gBrowser.selectedTab = gBrowser.addWebTab(sourceUrl, { inBackground: false });
                } else if (typeof gBrowser.addTrustedTab === "function") {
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
            const items = [];
            for (const node of rawDescendants) {
                if (node.closing || !tree.isNode(node)) {
                    continue;
                }
                const lead = tree.leadOf(node);
                if (!lead || lead.closing) {
                    continue;
                }
                const members = tree.membersOf(node);
                items.push({
                    node,
                    depth: Math.max(1, tree.depthOf(node) - virtualDepth),
                    lead,
                    members,
                });
            }
            if (!items.length) {
                this.#virtualChildTargets.delete(virtualTab);
                return [];
            }
            const targetMap = new Map();
            const pendingTasks = [];
            const depths = items.map((x) => x.depth);
            const children = [];
            const selectedTab = gBrowser.selectedTab;
            const includeParent = isOptEnabled(INCLUDE_PARENT_IN_COUNT, true);
            for (let i = 0; i < items.length; i++) {
                const { node, depth, lead, members } = items[i];
                const continues = new Array(depth).fill(false);
                for (let col = 0; col < depth; col++) {
                    for (let j = i + 1; j < items.length; j++) {
                        if (depths[j] < col + 1) {
                            break;
                        }
                        if (depths[j] === col + 1) {
                            continues[col] = true;
                            break;
                        }
                    }
                }
                const stub = i + 1 < items.length && depths[i + 1] > depth;
                const collapsed = tree.isCollapsed(node);
                let foldCount = 0;
                if (collapsed) {
                    foldCount = includeParent ? 1 : 0;
                    for (let j = i + 1; j < items.length && depths[j] > depth; j++) {
                        foldCount++;
                    }
                }
                const key = String(i);
                targetMap.set(key, lead);

                let rawIcon = "";
                for (const m of members) {
                    rawIcon = this.#extractSyncTabIcon(m);
                    if (rawIcon) {
                        break;
                    }
                }
                const url = this.#extractOpenerUrl(lead);
                let iconUrl = "";
                if (rawIcon) {
                    if (/^data:image\//i.test(rawIcon)) {
                        iconUrl = adaptSvgUriForImg(rawIcon);
                    } else {
                        const cached = this.#iconDataUriCache.get(rawIcon);
                        if (cached) {
                            iconUrl = cached;
                        }
                    }
                }
                if (!iconUrl && url && /^https?:/i.test(url)) {
                    const placesCached = this.#iconDataUriCache.get(`places:${url.split("#")[0]}`);
                    if (placesCached) {
                        iconUrl = placesCached;
                    }
                }
                if (!iconUrl && ((rawIcon && !isDummyTabIcon(rawIcon)) || (url && /^https?:/i.test(url)))) {
                    pendingTasks.push({ rawIcon, url });
                }

                const title =
                    members.length > 1
                        ? members
                              .map((m) => this.#extractDisplayLabel(m) || prettySourceHost(this.#extractOpenerUrl(m)))
                              .filter(Boolean)
                              .join(" | ")
                        : this.#extractDisplayLabel(lead) || prettySourceHost(url) || url || i18n.strings.sourceTab;

                children.push({
                    key,
                    depth,
                    continues,
                    stub,
                    title,
                    url: prettySourceHost(url) || url,
                    iconUrl: iconUrl || CHILD_PAGE_FALLBACK_ICON,
                    selected: members.some((m) => m === selectedTab || m.selected),
                    sound: members.some((m) => m.hasAttribute("soundplaying") && !m.hasAttribute("muted")),
                    collapsed,
                    foldCount,
                    pending: members.every((m) => m.hasAttribute("pending")),
                });
            }
            this.#virtualChildTargets.set(virtualTab, targetMap);
            if (pendingTasks.length && virtualTab === selectedTab) {
                void this.#resolveChildIconsAsync(virtualTab, pendingTasks);
            }
            return children;
        }

        /** 异步将当前可见虚拟父标签页下未内联的子标签图标转为 Data URI（优先本地 Places/chrome 缓存）。 */
        async #resolveChildIconsAsync(virtualTab, tasks) {
            if (!tasks?.length || this.#stopped || virtualTab !== gBrowser.selectedTab) {
                return;
            }
            let resolvedAny = false;
            const seen = new Set();
            for (const { rawIcon, url } of tasks) {
                const dedupKey = rawIcon || url;
                if (!dedupKey || seen.has(dedupKey)) {
                    continue;
                }
                seen.add(dedupKey);
                let data = "";
                if (rawIcon && !/^https?:/i.test(rawIcon)) {
                    data = await this.#fetchAsDataUri(rawIcon);
                }
                if (!data && url && /^https?:/i.test(url)) {
                    data = await this.#placesFaviconForUrl(url);
                }
                if (!data && rawIcon && /^https?:/i.test(rawIcon)) {
                    data = await this.#fetchAsDataUri(rawIcon);
                }
                if (data) {
                    if (rawIcon && !this.#iconDataUriCache.has(rawIcon) && !this.#stopped) {
                        if (this.#iconDataUriCache.size >= 64) {
                            const oldestKey = this.#iconDataUriCache.keys().next().value;
                            this.#iconDataUriCache.delete(oldestKey);
                        }
                        this.#iconDataUriCache.set(rawIcon, data);
                    }
                    resolvedAny = true;
                }
            }
            if (resolvedAny && !this.#stopped && virtualTab.isConnected && !virtualTab.closing && virtualTab === gBrowser.selectedTab) {
                this.#scheduleActiveVirtualSync();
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
            const payload = {
                pageTitle: meta.groupTitle,
                sourceTitle: meta.sourceTitle,
                iconUrl: meta.pageIcon || VIRTUAL_PAGE_FALLBACK_ICON,
                notice: formatNoticeTooltip(i18n.strings.virtualNotice),
                children,
            };
            const signature = JSON.stringify(payload);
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

        #refreshVirtualPageIfStale(tab, metaHint = null) {
            if (
                !tab?.isConnected ||
                tab.closing ||
                tab.hasAttribute("pending") ||
                !tab.linkedPanel ||
                !tab.hasAttribute(ATTR.virtualGroup) ||
                this.#refreshedVirtualTabs.has(tab)
            ) {
                return false;
            }
            const browser = tab.linkedBrowser;
            const curSpec = browser?.currentURI?.spec || "";
            if (!curSpec.startsWith("data:text/html") || curSpec.includes(getVirtualPageMarker())) {
                return false;
            }
            const meta = metaHint ?? this.#getVirtualMeta(tab, true);
            if (!meta) {
                return false;
            }
            const children = this.#collectVirtualChildren(tab);
            const nextUri = makeVirtualGroupURI(meta.groupTitle, meta.sourceTitle, meta.pageIcon, children);
            const principal = Services.scriptSecurityManager?.getSystemPrincipal?.();
            if (typeof browser.loadURI !== "function" || !principal) {
                return false;
            }
            this.#refreshedVirtualTabs.add(tab);
            try {
                browser.loadURI(Services.io.newURI(nextUri), {
                    triggeringPrincipal: principal,
                });
                this.#ensureVirtualTabVisuals(tab, true);
                return true;
            } catch (_) {
                return false;
            }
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
                const onReady = (event) => {
                    const doc = event.target;
                    if (doc?.documentElement?.hasAttribute?.("data-tt-virtual-group")) {
                        sendAsyncMessage(ch, { token: tok, action: "cardReady" });
                    }
                };
                const onClick = (event) => {
                    if (!event.isTrusted || event.button !== 0) {
                        return;
                    }
                    const doc = event.target?.ownerDocument ?? content?.document;
                    if (!doc?.documentElement?.hasAttribute?.("data-tt-virtual-group")) {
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
                const renderChildren = (doc, children) => {
                    const section = doc.querySelector("[data-tt-children-section]");
                    const list = section?.querySelector(".tree-list");
                    if (!section || !list) {
                        return;
                    }
                    const items = Array.isArray(children) ? children : [];
                    const sig = JSON.stringify(items);
                    if (list._ttSig === sig) {
                        return;
                    }
                    list._ttSig = sig;
                    const prevScroll = section.scrollTop;
                    section.hidden = items.length === 0;
                    const rows = [];
                    const colX = (col) => (col === 0 ? 19 : col * 28 + 17);
                    const addLine = (guides, cls, x) => {
                        const line = doc.createElement("span");
                        line.className = cls;
                        line.style.insetInlineStart = `${x}px`;
                        guides.appendChild(line);
                    };
                    for (const item of items) {
                        const row = doc.createElement("div");
                        row.className = "tree-row";
                        const depth = Math.max(1, Number(item.depth) || 1);
                        const guides = doc.createElement("div");
                        guides.className = "tree-guides";
                        guides.style.width = `${depth * 28 + 4}px`;
                        const cont = Array.isArray(item.continues) ? item.continues : [];
                        for (let col = 0; col < depth - 1; col++) {
                            if (cont[col]) {
                                addLine(guides, "tl-full", colX(col));
                            }
                        }
                        const ownX = colX(depth - 1);
                        if (cont[depth - 1]) {
                            addLine(guides, "tl-full", ownX);
                        }
                        if (!cont[depth - 1] || item.selected) {
                            addLine(guides, depth >= 2 ? "tl-elbow tl-elbow-deep" : "tl-elbow", ownX);
                        }
                        if (item.stub) {
                            addLine(guides, "tl-stub", colX(depth));
                        }
                        const btn = doc.createElement("button");
                        btn.type = "button";
                        btn.className = "tree-item";
                        btn.setAttribute("data-tt-switch-child", String(item.key ?? ""));
                        const tip = item.url ? `${item.title || ""}\n${item.url}` : (item.title || "");
                        btn.setAttribute("title", tip);
                        if (item.selected) {
                            btn.setAttribute("data-active", "");
                        }
                        if (item.pending) {
                            btn.setAttribute("data-pending", "");
                        }
                        const img = doc.createElement("img");
                        img.className = "item-favicon";
                        img.setAttribute("alt", "");
                        if (item.iconUrl) {
                            img.setAttribute("src", item.iconUrl);
                        }
                        const titleEl = doc.createElement("span");
                        titleEl.className = "item-title";
                        titleEl.textContent = item.title || "";
                        btn.appendChild(img);
                        btn.appendChild(titleEl);
                        if (item.sound) {
                            const soundDot = doc.createElement("span");
                            soundDot.className = "item-sound";
                            soundDot.setAttribute("aria-hidden", "true");
                            btn.appendChild(soundDot);
                        }
                        if (item.collapsed) {
                            const foldBadge = doc.createElement("span");
                            foldBadge.className = "item-fold";
                            foldBadge.setAttribute("aria-hidden", "true");
                            const foldCount = Number(item.foldCount) || 0;
                            foldBadge.textContent = foldCount > 99 ? "99+" : foldCount > 0 ? String(foldCount) : "•••";
                            btn.appendChild(foldBadge);
                        }
                        row.appendChild(guides);
                        row.appendChild(btn);
                        rows.push(row);
                    }
                    list.replaceChildren(...rows);
                    section.scrollTop = prevScroll;
                };
                const onMsg = ({ data }) => {
                    if (!data || data.token !== tok) {
                        return;
                    }
                    if (data.action === "stop") {
                        removeEventListener("DOMContentLoaded", onReady, true);
                        removeEventListener("click", onClick, true);
                        removeMessageListener(ch, onMsg);
                        return;
                    }
                    if (data.action === "updateCard") {
                        const doc = content?.document;
                        if (!doc?.documentElement?.hasAttribute?.("data-tt-virtual-group")) {
                            return;
                        }
                        if (typeof data.pageTitle === "string" && data.pageTitle && doc.title !== data.pageTitle) {
                            doc.title = data.pageTitle;
                        }
                        const img = doc.querySelector(".source-favicon");
                        if (img && data.iconUrl && img.getAttribute("src") !== data.iconUrl) {
                            img.setAttribute("src", data.iconUrl);
                        }
                        const titleEl = doc.querySelector(".source-title");
                        if (titleEl && typeof data.sourceTitle === "string" && data.sourceTitle && titleEl.textContent !== data.sourceTitle) {
                            titleEl.textContent = data.sourceTitle;
                        }
                        if (typeof data.notice === "string" && data.notice) {
                            const tipEl = doc.querySelector(".info-tooltip");
                            if (tipEl && tipEl.textContent !== data.notice) {
                                tipEl.textContent = data.notice;
                            }
                            const infoBtn = doc.querySelector(".info-btn");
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
                if (!tab || tab.closing || !tab.hasAttribute(ATTR.virtualGroup)) {
                    return;
                }
                if (data.action === "jumpOpener") {
                    this.#jumpToVirtualOpener(tab);
                } else if (data.action === "switchChild") {
                    this.#switchToVirtualChild(tab, data.childKey);
                } else if (data.action === "cardReady") {
                    this.#ensureVirtualTabVisuals(tab, true);
                    if (this.#refreshVirtualPageIfStale(tab)) {
                        return;
                    }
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

        /** 在首个独立子标签前方即时创建激活的虚拟分组父标签（createLazyBrowser:false 以确保 favicon/卡片可立即可见）。 */
        #createVirtualGroupTab(opener, anchorNode, section) {
            const tree = this.tree;
            const anchorTab = tree.leadOf(anchorNode);
            if (!anchorTab) {
                return null;
            }
            const sourceTitle = this.#extractDisplayLabel(opener);
            const groupTitle = i18n.formatVirtualTitle(sourceTitle);
            const sourceUrl = this.#extractOpenerUrl(opener);
            const icons = this.#resolveSyncIcons(opener);
            const cardSourceTitle = sourceTitle || prettySourceHost(sourceUrl) || i18n.strings.sourceTab;
            const groupUri = makeVirtualGroupURI(groupTitle, cardSourceTitle, icons.pageIcon);
            let triggeringPrincipal;
            try {
                triggeringPrincipal = Services.scriptSecurityManager?.getSystemPrincipal?.();
            } catch (_) {}

            let groupTab = null;
            this.#creatingVirtualGroup = true;
            try {
                const opts = {
                    inBackground: true,
                    createLazyBrowser: false,
                    noInitialLabel: true,
                    skipAnimation: true,
                    skipBackgroundNotify: true,
                    skipRoute: true,
                    bulkOrderedOpen: true,
                    relatedToCurrent: false,
                    tabIndex: anchorTab.index,
                    userContextId: anchorTab.userContextId ?? opener.userContextId ?? 0,
                };
                if (typeof gBrowser.addTrustedTab === "function") {
                    groupTab = gBrowser.addTrustedTab(groupUri, opts);
                } else if (typeof gBrowser.addTab === "function") {
                    if (triggeringPrincipal) {
                        opts.triggeringPrincipal = triggeringPrincipal;
                    }
                    groupTab = gBrowser.addTab(groupUri, opts);
                }
            } catch (err) {
                console.error(`[Sine:${SCRIPT_NAME}] 创建虚拟分组父标签失败:`, err);
                groupTab = null;
            } finally {
                this.#creatingVirtualGroup = false;
            }

            if (!groupTab || !groupTab.isConnected || groupTab.closing) {
                return null;
            }

            const wsId = anchorTab.getAttribute("zen-workspace-id");
            if (wsId && groupTab.getAttribute("zen-workspace-id") !== wsId) {
                groupTab.setAttribute("zen-workspace-id", wsId);
            }
            groupTab.setAttribute(ATTR.entering, "");
            groupTab.setAttribute(ATTR.virtualGroup, "");
            if (opener.id) {
                groupTab.setAttribute(ATTR.virtualOpener, opener.id);
            }
            this.#notifyIgnoreVirtualTab(groupTab);
            const meta = {
                groupTitle,
                autoTitle: groupTitle,
                customTitle: "",
                sourceTitle: cardSourceTitle,
                sourceUrl,
                openerId: opener.id || "",
                ...icons,
            };
            this.#virtualMeta.set(groupTab, meta);
            this.#applyVirtualGroupVisuals(groupTab, meta);

            if (groupTab.parentElement !== section || tree.nextNode(groupTab) !== anchorNode) {
                tree.moveNodesBefore([groupTab], anchorNode);
            }
            if (!tree.isNode(groupTab) || groupTab.parentElement !== section) {
                this.#virtualMeta.delete(groupTab);
                try {
                    gBrowser.removeTab(groupTab, { ttAlreadyExpanded: true, animate: false });
                } catch (_) {}
                return null;
            }
            if (
                icons.hasFallbackIcon ||
                needsAsyncIconResolution(icons.rawOpenerIcon) ||
                icons.pageIcon === VIRTUAL_PAGE_FALLBACK_ICON
            ) {
                void this.#syncVirtualIconAsync(groupTab, meta, opener);
            }
            this.#ensureVirtualTabVisuals(groupTab, true);
            return groupTab;
        }

        #attachUnderVirtualGroup(tab, tabNode, groupTab) {
            const tree = this.tree;
            const maxDepth = getMaxTreeDepth();
            let targetParent = groupTab;
            if (maxDepth > 0 && tree.depthOf(groupTab) >= maxDepth) {
                let ancestor = groupTab;
                for (let steps = tree.depthOf(groupTab) - maxDepth; steps > 0 && ancestor; steps--) {
                    ancestor = tree.parentOf(ancestor);
                }
                const capped = ancestor ? tree.parentOf(ancestor) : null;
                if (capped) {
                    targetParent = capped;
                }
            }
            tree.setParent(tab, targetParent);
            const last = tree.contiguousTailOf(targetParent, new Set([tabNode]));
            if (tree.nextNode(last) !== tabNode) {
                tree.moveNodesAfter([tab], last);
            }
            this.#populatedVirtualGroups.add(groupTab);
            this.#applyCollapsedParentOnOpen(targetParent, tabNode);
        }

        /** 新建标签主决策流程：普通页跟随 opener 嵌套并遵循深度上限；Essentials/Pinned 触发虚拟分组；独立页防插队重定位。 */
        #onTabOpen(tab, relocatedTails, entering) {
            const tree = this.tree;
            if (!tree.isNode(tab) || tab.hasAttribute(ATTR.parent)) {
                return;
            }
            const tabNode = tree.nodeOf(tab);
            const section = tabNode.parentElement;
            let opener = tab.openerTab;
            if (opener?.hasAttribute("zen-glance-tab")) {
                opener = window.gZenGlanceManager?.getTabOrGlanceParent?.(opener) ?? opener;
            }
            if (opener && !opener.closing) {
                const openerNode = tree.nodeOf(opener);
                if (tree.isNode(openerNode) && openerNode.parentElement === section) {
                    const maxDepth = getMaxTreeDepth();
                    const openerDepth = maxDepth > 0 ? tree.depthOf(openerNode) : 0;
                    if (maxDepth > 0 && openerDepth >= maxDepth) {
                        // 达到最大缩进深度后不再继续右缩：挂为触发上限同级祖先的兄弟并顺排在其后
                        let capChild = openerNode;
                        for (let steps = openerDepth - maxDepth; steps > 0 && capChild; steps--) {
                            capChild = tree.parentOf(capChild);
                        }
                        const capParent = capChild ? tree.parentOf(capChild) : null;
                        if (capParent) {
                            tree.setParent(tab, capParent);
                            const prevSpawn = this.#findSpawnAnchor(openerNode, section, capParent);
                            const anchor = tree.contiguousTailOf(
                                prevSpawn ?? capChild,
                                new Set([tabNode])
                            );
                            if (tree.nextNode(anchor) !== tabNode) {
                                tree.moveNodesAfter([tab], anchor);
                            }
                            this.#recordSpawnNode(openerNode, tabNode, tab);
                            this.#applyCollapsedParentOnOpen(capParent, tabNode);
                            return;
                        }
                    }
                    tree.setParent(tab, openerNode);
                    const last = tree.contiguousTailOf(openerNode, new Set([tabNode]));
                    if (tree.nextNode(last) !== tabNode) {
                        tree.moveNodesAfter([tab], last);
                    }
                    this.#applyCollapsedParentOnOpen(openerNode, tabNode);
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
                        const groupTab = this.#createVirtualGroupTab(opener, rec.standalone, section);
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
            if (!tab || !gBrowser.isTab(tab) || !tab.isConnected) {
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
                    seq: ++this.#closeSeq,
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
            const tree = this.tree;
            this.#pendingOpens.delete(tab);
            this.#pendingRestores.delete(tab);
            this.#pendingOwners.delete(tab);
            this.#ownerOnClose.delete(tab);
            this.#lastRelatedFrom.delete(tab);
            this.#spawnChain.delete(tab);
            this.#spawnChain.delete(tree.nodeOf(tab));
            this.#pinnedGroups.delete(tab);
            this.#virtualMeta.delete(tab);
            this.#virtualChildTargets.delete(tab);
            this.#virtualIconTokens.delete(tab);
            this.#clearVirtualRepairTimer(tab);
            if (this.#previewTab === tab) {
                this.#previewTab = null;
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
                const parentWaiter = this.#getActiveWaiterForTab(node, tab, parentId);
                const parentWaiterTargets = parentWaiter?.targets ?? [];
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
                    this.#deferWaiter(child, targets, metaOverride, parentId);
                }
            }
            this.scheduleFlush();
        }

        #canSelectTab(tab) {
            if (!tab?.isConnected || tab.closing || tab.hidden) {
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
            this.#cleaningVirtualGroups = true;
            try {
                gBrowser.removeTabs(doomed, {
                    ttAlreadyExpanded: true,
                    animate: false,
                    closeWindowWithLastTab: false,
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

        /**
         * 决策当前选中标签页关闭后的下一焦点标签（_findTabToBlurTo 补丁）：
         * 1) 若关闭后关联虚拟父页将变空级联自毁，先提前纳入排除集；
         * 2) 分屏另一存活窗格 > 瞬时开闭回跳来源页 > 首个可见子页 > 同支后续兄弟/父级分支 > 回退 Zen 原生逻辑（屏蔽折叠隐藏页）。
         */
        #resolveCloseSuccessor(aTab, aExcludeTabs, origFind) {
            const tree = this.tree;
            const excludeSet = new Set(aExcludeTabs);
            for (const t of gBrowser.tabs) {
                if (t.closing) {
                    excludeSet.add(t);
                }
            }
            for (const t of window.gZenWorkspaces?.getTabsToExclude?.(aTab) ?? []) {
                excludeSet.add(t);
            }
            for (const doomedNode of this.#collectDoomedVirtualParents(excludeSet, aTab)) {
                for (const m of tree.membersOf(doomedNode)) {
                    excludeSet.add(m);
                }
            }
            excludeSet.add(aTab);

            // 若已有外部设置的非隐藏后继标签，尊重原有后继逻辑
            const explicit = gBrowser.getSuccessor?.(aTab);
            if (explicit && !excludeSet.has(explicit) && explicit.isConnected && !explicit.closing) {
                const expNode = tree.nodeOf(explicit);
                if (!tree.isNode(expNode) || !tree.ancestorsCollapsed(expNode)) {
                    return origFind.call(gBrowser, aTab, aExcludeTabs);
                }
            }

            const node = tree.nodeOf(aTab);
            if (!tree.isNode(node)) {
                const hidden = this.#hiddenTreeTabs(excludeSet);
                return origFind.call(gBrowser, aTab, [...excludeSet, ...hidden]);
            }

            // 1. 分屏视图中仅关闭单个窗格时，留在本组另一活着的窗格上
            const mate = tree.membersOf(node).find((m) => !m.closing && !excludeSet.has(m));
            if (mate && this.#canSelectTab(mate)) {
                return mate;
            }

            // 2. 从某页点开新页看一眼立刻关闭且中途未切去他处：回到打开它的原页面
            const owner = this.#ownerOnClose.get(aTab);
            if (owner && !excludeSet.has(owner) && this.#canSelectTab(owner)) {
                const ownerNode = tree.nodeOf(owner);
                const visibleOwner =
                    (tree.isNode(ownerNode) &&
                        ownerNode.parentElement === node.parentElement &&
                        !tree.ancestorsCollapsed(ownerNode)) ||
                    owner.pinned;
                if (visibleOwner) {
                    return owner;
                }
            }

            const section = node.parentElement;
            const { entries, byNode } = tree.buildSectionIndex(section);
            const curEntry = byNode.get(node);
            const livingTabOf = (entryNode) =>
                tree
                    .membersOf(entryNode)
                    .find((t) => !excludeSet.has(t) && this.#canSelectTab(t)) ?? null;
            const isDescendant = (ancestorNode, candidateNode) => {
                if (!ancestorNode) {
                    return true;
                }
                return candidateNode !== ancestorNode && tree.isAncestor(ancestorNode, candidateNode);
            };

            if (curEntry) {
                // 3. 展开父标签关闭时：优先选定第一个可见且留存的子标签
                for (let i = curEntry.idx + 1; i < entries.length; i++) {
                    const e = entries[i];
                    if (!isDescendant(curEntry.node, e.node)) {
                        break;
                    }
                    if (e.visible) {
                        const t = livingTabOf(e.node);
                        if (t) {
                            return t;
                        }
                    }
                }

                // 4. 沿树分支先向后找同级可见兄弟，再向同分支上方/父级找可见页（不绕开未加载休眠标签）
                let cur = curEntry;
                while (cur) {
                    const p = cur.parent;
                    for (let i = cur.idx + 1; i < entries.length; i++) {
                        const e = entries[i];
                        if (p && !isDescendant(p, e.node)) {
                            break;
                        }
                        if (e.parent === p && e.visible) {
                            const t = livingTabOf(e.node);
                            if (t) {
                                return t;
                            }
                        }
                    }
                    const minIdx = p && byNode.has(p) ? byNode.get(p).idx : 0;
                    for (let i = cur.idx - 1; i >= minIdx; i--) {
                        const e = entries[i];
                        if (e.visible) {
                            const t = livingTabOf(e.node);
                            if (t) {
                                return t;
                            }
                        }
                    }
                    cur = p ? byNode.get(p) : null;
                }
            }

            // 5. 当前常规标签区已无剩余可见标签时，回退 Zen 原生逻辑并屏蔽折叠隐藏子节点
            const hidden = this.#hiddenTreeTabs(excludeSet);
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
         * 协调本轮恢复标签（及认领到的等待子标签）：
         * 优先按由近及远选择存活祖先并建立兜底挂载，同时保留缺失更近祖先后的二次优先回迁队列，
         * 并在需要时纠正 DOM 插入顺序或触发折叠祖先提示动画。
         */
        #reconcileRestored(
            restores,
            relocatedTails,
            restoredFromOpen = new Set(),
            dupOriginals = null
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
                const anchor = dupTarget
                    ? tree.contiguousTailOf(dupTarget, exclude)
                    : tree.contiguousTailOf(parent, exclude);
                const needsMove = dupTarget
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

        #setTwistyHover(tab) {
            if (tab === this.#twistyHoverTab) {
                return;
            }
            this.#twistyHoverTab?.removeAttribute("tt-twisty-hover");
            this.#twistyHoverTab = tab;
            tab?.setAttribute("tt-twisty-hover", "");
        }

        #setHoverExpandTarget(node) {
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
                    tree.isNode(node) &&
                    node.matches(":hover") &&
                    tree.isCollapsed(node) &&
                    node.hasAttribute(ATTR.hasChildren) &&
                    !node.hasAttribute(ATTR.hidden)
                ) {
                    tree.hoverExpanded.add(node);
                    this.rebuild(true);
                }
            }, TAB_HOVER_EXPAND_DELAY_MS);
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
            const tab = isSidebarExpanded()
                ? this.#expandedTwistyTab(event)
                : event.target.closest?.(".tt-count")?.closest(`.tabbrowser-tab[${ATTR.twisty}]`);
            if (!tab) {
                return;
            }
            event.stopPropagation();
            event.preventDefault();
            if (event.type === "click") {
                this.toggleCollapsed(this.nodeOf(tab));
            }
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
                    ".tab-icon-stack, .tt-count, .tab-close-button, .tab-reset-button, .tab-reset-pin-button, .tab-audio-button, .tab-note-icon, .tab-editor-container, #tab-label-input, button, moz-button, input"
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
            queueMicrotask(() => this.#flush());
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
                    this.store.pull(tab);
                    // SessionStore.undoCloseTab 会先派发 TabOpen 并随即写入 TAB_CUSTOM_VALUES，
                    // 而 SSTabRestoring 需等待子进程异步 IPC 返回。此处提前识别并走恢复对齐，
                    // 避免首轮微任务误判为无关新页移出原树或被 persistAll 清空自定义会话值。
                    if (!tab.hasAttribute(ATTR.parent) && this.store.sessionValueOf(tab)) {
                        this.store.restore(tab);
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

                collapsedAdopted = this.#reconcileRestored(
                    filteredRestores,
                    relocatedTails,
                    restoredFromOpen,
                    dupOriginals
                );

                const grouped = [...this.#pendingGrouped];
                this.#pendingGrouped.clear();
                for (const tab of grouped) {
                    if (tab.isConnected && tab.group && !this.tree.splitGroupOf(tab)) {
                        this.#clearWaiter(this.tree.nodeOf(tab));
                        this.#clearWaiter(tab);
                        this.tree.detach(tab);
                    }
                }

                const moved = new Set();
                for (const el of this.#pendingMoves) {
                    if (el.isConnected) {
                        moved.add(gBrowser.isTab(el) ? this.nodeOf(el) : el);
                    }
                }
                this.#pendingMoves.clear();
                const sortDomAsc = (a, b) =>
                    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
                const movedRoots = [...moved].filter((n) => n.isConnected).sort(sortDomAsc);
                for (const node of movedRoots) {
                    this.#syncMovedSubtree(node);
                }
                const reconciledOrder = movedRoots.filter((n) => n.isConnected).sort(sortDomAsc);
                // 逆序（自后向前）对齐父关系：保证同批移动的多选标签可顺次继承尾部真实祖先而不互相断树
                for (let i = reconciledOrder.length - 1; i >= 0; i--) {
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
            this.#parentNavigator?.refreshBulkState();
            this.store.persistAll();
            if (selected?.isConnected && !selected.closing && selected.hasAttribute(ATTR.virtualGroup)) {
                this.#pushVirtualCardUpdate(selected);
            }
        }

        /** 展开指定分支，并定位原先显示绿点的分支里第一个需要关注的后代标签。 */
        #expandBranches(nodes, candidates = nodes) {
            const tree = this.tree;
            let target = null;
            if (isOptEnabled("statusDot", true)) {
                for (const node of candidates) {
                    if (
                        node.hasAttribute(ATTR.hidden) ||
                        !tree.isCollapsed(node) ||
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
            const tree = this.tree;
            if (collapsed === tree.isCollapsed(node)) {
                return;
            }
            if (!collapsed) {
                this.#expandBranches([node]);
                return;
            }
            if (tree.isAncestor(node, this.nodeOf(gBrowser.selectedTab))) {
                gBrowser.selectedTab = tree.leadOf(node);
            }
            tree.setCollapsedAttr(node, true);
            this.rebuild(true);
        }

        toggleCollapsed(node) {
            this.setCollapsed(node, !this.tree.isCollapsed(node));
        }

        setAllCollapsed(collapsed) {
            const tree = this.tree;
            const parents = tree.allNodes().filter((node) => node.hasAttribute(ATTR.hasChildren));
            const selected = this.nodeOf(gBrowser.selectedTab);
            if (!collapsed) {
                const activeSection =
                    window.gZenWorkspaces?.activeWorkspaceStrip ?? selected?.parentElement;
                this.#expandBranches(
                    parents,
                    parents.filter((node) => node.parentElement === activeSection)
                );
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
            const unique = [...new Set(list.filter((n) => n && tree.isNode(n)))];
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

        nestTargetForNodes(nodes) {
            const roots = this.normalizeActionRoots(nodes);
            const first = roots[0];
            if (!first) {
                return null;
            }
            const rootSet = new Set(roots);
            let candidate = this.tree.previousSibling(first);
            while (candidate && rootSet.has(candidate)) {
                candidate = this.tree.previousSibling(candidate);
            }
            return candidate;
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
            const collapse = parents.some((n) => !tree.isCollapsed(n));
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

        nestNodesUnder(nodes, target) {
            const tree = this.tree;
            const roots = this.normalizeActionRoots(nodes);
            if (!this.canNestNodesUnder(roots, target)) {
                const reason = this.#explainNestRejection(nodes, target);
                if (reason) {
                    this.notifyInvalid(reason);
                }
                return;
            }
            for (const r of roots) {
                this.#clearWaiter(r);
                tree.setParent(r, target);
                const subtree = tree.subtreeOf(r);
                const tail = tree.contiguousTailOf(target, new Set(subtree));
                if (tree.nextNode(tail) !== r) {
                    tree.moveNodesAfter(subtree, tail);
                }
            }
            tree.setCollapsedAttr(target, false);
            this.rebuild();
        }

        nestUnderSiblingAbove(node) {
            if (!this.tree.isNode(node)) {
                this.notifyInvalid({ code: "pinnedCannotNest" });
                return;
            }
            const sibling = this.tree.previousSibling(node);
            if (!sibling) {
                this.notifyInvalid({ code: "noSiblingAbove" });
                return;
            }
            this.nestNodesUnder([node], sibling);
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

        moveOutOfParent(node) {
            this.moveNodesOut([node]);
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

        detachFromTree(node) {
            this.detachNodesFromTree([node]);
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

        closeChildren(node) {
            this.closeChildrenOfNodes([node]);
        }

        nodeOf(tab) {
            return this.tree.nodeOf(tab);
        }

        descendantsOf(node) {
            return this.tree.descendantsOf(node);
        }

        receiveState(tab, value) {
            this.store.receive(tab, value);
        }

        stateOf(tab) {
            return this.store.stateOf(tab);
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
        })().catch((err) => {
            console.error(`[Sine:${SCRIPT_NAME}] 启动失败:`, err);
            stop();
        });
    }

    function stop() {
        enabled = false;
        generation++;
        cancelStartupWait?.();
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

    function destroy() {
        if (destroyed) {
            return;
        }
        destroyed = true;
        window.removeEventListener("unload", destroy);
        stop();
        if (globalThis[CONTROLLER_KEY]?.destroy === destroy) {
            delete globalThis[CONTROLLER_KEY];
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
