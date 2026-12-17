/**
 * Tabs_Tree 右键上下文菜单与全局键盘快捷键 (UI)
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, MOD_ID = "tabs-tree", window, document, gBrowser, Services, SessionStore = window.SessionStore } = deps;
        const { ATTR, TAB_SORT_MODES, UI_LABELS, SECTION_CLASS, TAB_DEPOSIT_CONTEXT_KEY, setAttr, isOptEnabled, i18n } = C;
        const HTML_NS = "http://www.w3.org/1999/xhtml";
        const SVG_NS = "http://www.w3.org/2000/svg";

    // =========================================================================
    // 【模块 5：右键菜单与快捷键 (UI)】
    // =========================================================================

    function createTreeMenu(ctrl) {
        const tree = ctrl.tree;
        const shortcutUtils = C.SHORTCUTS;
        const menu = document.getElementById("tabContextMenu");
        if (!menu) {
            return { open() {}, destroy() {} };
        }
        let restoreContext = null;
        let overrideTreeContextNodes = null;
        let rawTriggerWasVirtual = false;
        let rawTriggerVirtualTab = null;
        let lastCommandTarget = null;
        let deferredRestoreTimer = null;
        let contextBranchClearTimer = null;
        let setMoveScopeActive = null;
        let getActiveMoveTabs = null;

        const isInsideMovePopup = (el) => {
            if (!el) return false;
            if (el.id === "moveTabOptionsMenu") return true;
            return typeof el.closest === "function" && Boolean(el.closest("#moveTabOptionsMenu"));
        };

        const syncMoveMenuItemsDisabledState = () => {
            const moveList = getActiveMoveTabs?.() || null;
            if (!Array.isArray(moveList) || !moveList.length) {
                return;
            }
            const allTabs = Array.isArray(gBrowser.tabs) ? gBrowser.tabs : [];
            const isLiveTab = (t) =>
                Boolean(t && (t.isOpen ?? (t.isConnected && !t.closing)) && !t.hasAttribute?.("zen-empty-tab"));
            const firstTab = moveList[0];
            const targetWsId = firstTab?.getAttribute?.("zen-workspace-id") || "";
            const firstNode = tree.nodeOf(firstTab);
            const targetSection = !firstTab?.pinned ? firstNode?.parentElement : null;
            const isSameWorkspaceStrip = (t) => {
                if (targetWsId) {
                    const wsId = t.getAttribute?.("zen-workspace-id") || "";
                    if (wsId && wsId !== targetWsId) {
                        return false;
                    }
                } else if (targetSection && !t.pinned) {
                    const tSec = tree.nodeOf(t)?.parentElement;
                    if (tSec && tSec !== targetSection) {
                        return false;
                    }
                }
                return true;
            };
            const stripTabs = allTabs.filter((t) => isLiveTab(t) && !t.hidden && isSameWorkspaceStrip(t));
            if (!stripTabs.length) {
                return;
            }
            const idxMap = new Map(stripTabs.map((t, idx) => [t, idx]));
            const moveIdxs = moveList
                .map((t) => idxMap.get(t))
                .filter((idx) => typeof idx === "number")
                .sort((a, b) => a - b);
            const allAdjacent =
                moveIdxs.length === moveList.length &&
                moveIdxs.every((idx, k) => k === 0 || idx === moveIdxs[k - 1] + 1);
            const firstNormalIdx = stripTabs.findIndex((t) => !t.pinned);
            const firstSplitLead = firstTab?.splitview?.tabs?.[0] ?? firstTab;
            const startTargets = new Set(
                [stripTabs[0], firstNormalIdx >= 0 ? stripTabs[firstNormalIdx] : null].filter(Boolean)
            );
            const atStart =
                !firstTab.group && (startTargets.has(firstTab) || startTargets.has(firstSplitLead));
            const moveToStartItem = document.getElementById("context_moveToStart");
            if (moveToStartItem) {
                moveToStartItem.disabled = Boolean(atStart && allAdjacent);
            }

            const lastTab = moveList[moveList.length - 1];
            const lastSplitTail = lastTab?.splitview?.tabs?.at?.(-1) ?? lastTab;
            const lastPinnedIdx =
                firstNormalIdx > 0 ? firstNormalIdx - 1 : firstNormalIdx === -1 ? stripTabs.length - 1 : -1;
            const endTarget = firstTab.pinned
                ? lastPinnedIdx >= 0
                    ? stripTabs[lastPinnedIdx]
                    : null
                : stripTabs[stripTabs.length - 1];
            const atEnd =
                !lastTab.group && Boolean(endTarget && (lastTab === endTarget || lastSplitTail === endTarget));
            const moveToEndItem = document.getElementById("context_moveToEnd");
            if (moveToEndItem) {
                moveToEndItem.disabled = Boolean(atEnd && allAdjacent);
            }

            const allWindowLiveTabs = allTabs.filter(isLiveTab);
            const openInWindowItem = document.getElementById("context_openTabInWindow");
            if (openInWindowItem) {
                openInWindowItem.disabled = Boolean(
                    firstTab.hasAttribute?.("customizemode") || moveList.length >= allWindowLiveTabs.length
                );
            }

            const moveTabOptions = document.getElementById("context_moveTabOptions");
            if (
                moveTabOptions &&
                !firstTab.hidden &&
                (!moveToStartItem?.disabled || !moveToEndItem?.disabled || !openInWindowItem?.disabled)
            ) {
                moveTabOptions.disabled = false;
            }
        };

        const clearPendingRestoreTimer = () => {
            if (deferredRestoreTimer !== null) {
                window.clearTimeout(deferredRestoreTimer);
                deferredRestoreTimer = null;
            }
        };

        const clearDepositContextBranch = () => {
            if (contextBranchClearTimer !== null) {
                window.clearTimeout(contextBranchClearTimer);
                contextBranchClearTimer = null;
            }
            if (!TAB_DEPOSIT_CONTEXT_KEY) return;
            try {
                SessionStore?.deleteCustomWindowValue?.(window, TAB_DEPOSIT_CONTEXT_KEY);
            } catch (_) {}
        };

        const publishDepositContextBranch = ({ realTabs, protectedTabs = [], treeNodes = null, branchMenuFlag = false }) => {
            if (!TAB_DEPOSIT_CONTEXT_KEY || (!branchMenuFlag && !protectedTabs.length)) {
                clearDepositContextBranch();
                return;
            }
            try {
                ctrl.store?.persistAll?.();
            } catch (_) {}
            const nodeIdOfTab = (t) => (t && t.isConnected && !t.closing && t.id ? String(t.id) : "");
            const virtualNodeIds = [...new Set(protectedTabs.map(nodeIdOfTab).filter(Boolean))];
            const rootNodeIds = [
                ...new Set(
                    (Array.isArray(treeNodes) ? treeNodes : [])
                        .map((n) => nodeIdOfTab(tree.leadOf(n) || n))
                        .filter(Boolean)
                ),
            ];
            const realNodeIds = [...new Set(realTabs.map(nodeIdOfTab).filter(Boolean))];
            if (!virtualNodeIds.length && !rootNodeIds.length) {
                clearDepositContextBranch();
                return;
            }
            if (contextBranchClearTimer !== null) {
                window.clearTimeout(contextBranchClearTimer);
                contextBranchClearTimer = null;
            }
            try {
                SessionStore?.setCustomWindowValue?.(
                    window,
                    TAB_DEPOSIT_CONTEXT_KEY,
                    JSON.stringify({
                        ts: Date.now(),
                        branchMenu: true,
                        virtualNodeIds,
                        rootNodeIds,
                        realNodeIds,
                    })
                );
            } catch (_) {}
        };

        const isAsyncWebExtensionMenuItem = (el) => {
            if (!el || typeof el.closest !== "function") return false;
            if (el.closest("#tt-context-menu")) return false;
            const id = String(el.id || "");
            if (id === "context_zen-edit-tab-title" || id === "context_zen-edit-tab-icon") return false;
            if (id.includes("-menuitem-")) return true;
            return !el.hasAttribute?.("oncommand") && !el.hasAttribute?.("command");
        };

        const isVirtualTab = (t) => Boolean(t?.hasAttribute?.(ATTR.virtualGroup));
        const isVirtualNode = (n) =>
            Boolean(n?.hasAttribute?.(ATTR.virtualGroup) || tree.leadOf(n)?.hasAttribute?.(ATTR.virtualGroup));
        const resolveVirtualTriggerTab = (t) => {
            if (!t) return null;
            if (isVirtualTab(t)) return t;
            const node = tree.nodeOf(t);
            const lead = node ? tree.leadOf(node) : null;
            return isVirtualTab(lead) ? lead : null;
        };

        const syncVirtualSelfEditMenuItems = () => {
            if (!rawTriggerVirtualTab?.isConnected || rawTriggerVirtualTab.closing) {
                return;
            }
            const iconItem = document.getElementById("context_zen-edit-tab-icon");
            if (iconItem) {
                iconItem.hidden = false;
                iconItem.disabled = false;
            }
            const titleItem = document.getElementById("context_zen-edit-tab-title");
            if (titleItem) {
                let allowRename = true;
                try {
                    allowRename = Services.prefs.getBoolPref("zen.tabs.rename-tabs", true);
                } catch (_) {}
                const sidebarExpanded =
                    window.gZenVerticalTabsManager?._prefsSidebarExpanded !== false;
                if (allowRename && (sidebarExpanded || ctrl.isNavigatorOpen?.())) {
                    titleItem.hidden = false;
                    titleItem.disabled = false;
                }
            }
        };

        const syncUnloadMenuVisibility = () => {
            const unloadItem = document.getElementById("context_unloadTab");
            if (!unloadItem) {
                return;
            }
            const ctxTab = window.TabContextMenu?.contextTab;
            const ctxNode = ctxTab ? tree.nodeOf(ctxTab) : null;
            if (rawTriggerWasVirtual || isVirtualTab(ctxTab) || isVirtualNode(ctxNode)) {
                unloadItem.hidden = true;
                return;
            }
            const ctxTabs = window.TabContextMenu?.contextTabs;
            if (!unloadItem.hidden && Array.isArray(ctxTabs) && ctxTabs.some((t) => isVirtualTab(t))) {
                const unloadable = ctxTabs.filter(
                    (t) => !isVirtualTab(t) && t?.linkedPanel && t?.linkedBrowser?.isRemoteBrowser
                );
                unloadItem.hidden = unloadable.length === 0;
                if (unloadable.length > 0) {
                    unloadItem.setAttribute(
                        "data-l10n-args",
                        JSON.stringify({ tabCount: unloadable.length })
                    );
                }
            }
        };

        const overrideGetter = (object, key, get) => {
            const original = Object.getOwnPropertyDescriptor(object, key);
            const setter = (original ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(object), key))?.set;
            Object.defineProperty(object, key, { configurable: true, get, set: setter });
            return () => {
                if (original) Object.defineProperty(object, key, original);
                else delete object[key];
            };
        };

        const resolveShareableURI = (uri) => {
            if (!uri) {
                return null;
            }
            try {
                if (window.BrowserUtils?.getShareableURL) {
                    return window.BrowserUtils.getShareableURL(uri);
                }
            } catch (_) {}
            const spec = String(uri.spec || "");
            if (!spec || spec.length > 65535) {
                return null;
            }
            const scheme = String(uri.scheme || spec.split(":")[0] || "").toLowerCase();
            return scheme === "http" || scheme === "https" ? uri : null;
        };

        const resolveShareableTabURI = (tab) => {
            if (!tab || tab.closing || !tab.isConnected || tab.hasAttribute?.("tt-virtual-group")) {
                return null;
            }
            return resolveShareableURI(tab.linkedBrowser?.currentURI);
        };

        const getShareableTabEntries = (tabList) => {
            const entries = [];
            for (const member of Array.isArray(tabList) ? tabList : []) {
                const uri = resolveShareableTabURI(member);
                if (uri) {
                    entries.push({ tab: member, uri });
                }
            }
            return entries;
        };

        let syncPatchState = null;
        const restoreSyncPatch = () => {
            if (!syncPatchState) {
                return;
            }
            const { sync, origUpdateDesc, origPopulateDesc, wrappedUpdate, wrappedPopulate } = syncPatchState;
            syncPatchState = null;
            try {
                if (sync.updateTabContextMenu === wrappedUpdate) {
                    if (origUpdateDesc) Object.defineProperty(sync, "updateTabContextMenu", origUpdateDesc);
                    else delete sync.updateTabContextMenu;
                }
                if (sync.populateSendTabToDevicesMenu === wrappedPopulate) {
                    if (origPopulateDesc) Object.defineProperty(sync, "populateSendTabToDevicesMenu", origPopulateDesc);
                    else delete sync.populateSendTabToDevicesMenu;
                }
            } catch (_) {}
        };

        // 延迟补丁 gSync（保持 browser-sync.js 惰性加载），确保折叠分支与含虚拟/内部页的多选也能正确显示数量并打开设备子菜单
        const ensureSyncContextPatched = () => {
            let sync = null;
            try {
                sync = window.gSync || null;
            } catch (_) {
                sync = null;
            }
            if (
                !sync ||
                typeof sync.updateTabContextMenu !== "function" ||
                typeof sync.populateSendTabToDevicesMenu !== "function"
            ) {
                return;
            }
            if (
                syncPatchState &&
                syncPatchState.sync === sync &&
                sync.updateTabContextMenu === syncPatchState.wrappedUpdate &&
                sync.populateSendTabToDevicesMenu === syncPatchState.wrappedPopulate
            ) {
                return;
            }
            restoreSyncPatch();

            const origUpdateDesc = Object.getOwnPropertyDescriptor(sync, "updateTabContextMenu");
            const origPopulateDesc = Object.getOwnPropertyDescriptor(sync, "populateSendTabToDevicesMenu");
            const origUpdate = sync.updateTabContextMenu;
            const origPopulate = sync.populateSendTabToDevicesMenu;

            const wrappedUpdate = function (aPopupMenu, aTargetTab, ...rest) {
                let undoCount = null;
                if (
                    aPopupMenu === menu &&
                    menu.hasAttribute("data-tt-branch-menu") &&
                    aTargetTab?.multiselected
                ) {
                    const shareableCount = getShareableTabEntries(gBrowser.selectedTabs).length;
                    if (shareableCount > 0 && shareableCount !== gBrowser.multiSelectedTabsCount) {
                        undoCount = overrideGetter(gBrowser, "multiSelectedTabsCount", () => shareableCount);
                    }
                }
                try {
                    return origUpdate.call(this, aPopupMenu, aTargetTab, ...rest);
                } finally {
                    undoCount?.();
                }
            };

            const wrappedPopulate = function (devicesPopup, uri, title, options = {}, ...rest) {
                if (options?.contextMenuType === "tab" && options?.multiselected) {
                    const entries = getShareableTabEntries(gBrowser.selectedTabs);
                    if (!entries.length) {
                        return;
                    }
                    let nextUri = uri;
                    let nextTitle = title;
                    if (!resolveShareableURI(nextUri)) {
                        nextUri = entries[0].uri;
                        nextTitle = entries[0].tab?.linkedBrowser?.contentTitle || nextTitle;
                    }
                    const shareableTabs = entries.map(({ tab: member, uri: sUri }) => {
                        const curSpec = member?.linkedBrowser?.currentURI?.spec;
                        if (curSpec === sUri.spec) {
                            return member;
                        }
                        // 兼容 about:reader? 等经 getShareableURL 还原后的真实地址
                        return {
                            __proto__: member,
                            linkedBrowser: {
                                currentURI: sUri,
                                contentTitle: member?.linkedBrowser?.contentTitle || "",
                            },
                        };
                    });
                    const undoTabs = overrideGetter(gBrowser, "selectedTabs", () => shareableTabs);
                    try {
                        return origPopulate.call(this, devicesPopup, nextUri, nextTitle, options, ...rest);
                    } finally {
                        undoTabs();
                    }
                }
                return origPopulate.call(this, devicesPopup, uri, title, options, ...rest);
            };

            sync.updateTabContextMenu = wrappedUpdate;
            sync.populateSendTabToDevicesMenu = wrappedPopulate;
            syncPatchState = {
                sync,
                origUpdateDesc,
                origPopulateDesc,
                wrappedUpdate,
                wrappedPopulate,
            };
        };

        const applyMenuSelectionOverrides = ({
            realTabs,
            protectedTabs = [],
            moveTabs = null,
            triggerTab = null,
            forceTriggerOverride = false,
            branchMenuFlag = true,
            treeNodes = null,
        }) => {
            if (!Array.isArray(realTabs) || !realTabs.length) return false;
            if (deferredRestoreTimer !== null || restoreContext) {
                clearPendingRestoreTimer();
                restoreContext?.();
            }
            const resolvedMoveTabs =
                Array.isArray(moveTabs) && moveTabs.length ? moveTabs : realTabs;
            const hasDistinctMoveSet =
                resolvedMoveTabs.length !== realTabs.length ||
                resolvedMoveTabs.some((t, idx) => t !== realTabs[idx]);
            const restore = [];
            let moveMode = false;
            let savedTcmSnapshot = null;

            const liveReal = () =>
                realTabs.filter((member) => member && member.isConnected && !member.closing && !isVirtualTab(member));
            const liveMove = () =>
                resolvedMoveTabs.filter((member) => member && member.isConnected && !member.closing);
            const primaryReal =
                realTabs.length === 1
                    ? realTabs[0]
                    : triggerTab && !isVirtualTab(triggerTab) && realTabs.includes(triggerTab)
                      ? triggerTab
                      : realTabs[0];
            const resolvePrimaryMove = () => {
                const list = liveMove();
                if (!list.length) return primaryReal;
                return triggerTab && list.includes(triggerTab) ? triggerTab : list[0];
            };

            const toggleMoveScope = (active) => {
                const nextActive = Boolean(active && hasDistinctMoveSet);
                if (nextActive === moveMode) {
                    if (moveMode) {
                        const tcm = window.TabContextMenu;
                        if (tcm && typeof tcm === "object") {
                            const list = liveMove();
                            const lead = resolvePrimaryMove();
                            if (lead) tcm.contextTab = lead;
                            if (savedTcmSnapshot?.hasContextTabs || "contextTabs" in tcm) {
                                tcm.contextTabs = list;
                            }
                            if (savedTcmSnapshot?.hasMultiselected || "multiselected" in tcm) {
                                tcm.multiselected = list.length > 1;
                            }
                        }
                    }
                    return;
                }
                const tcm = window.TabContextMenu;
                if (nextActive) {
                    moveMode = true;
                    if (tcm && typeof tcm === "object") {
                        savedTcmSnapshot = {
                            hasContextTab: Object.hasOwn(tcm, "contextTab"),
                            contextTab: tcm.contextTab,
                            hasContextTabs: Object.hasOwn(tcm, "contextTabs"),
                            contextTabs: tcm.contextTabs,
                            hasMultiselected: Object.hasOwn(tcm, "multiselected"),
                            multiselected: tcm.multiselected,
                        };
                        const list = liveMove();
                        const lead = resolvePrimaryMove();
                        if (lead) tcm.contextTab = lead;
                        if (savedTcmSnapshot.hasContextTabs || "contextTabs" in tcm) {
                            tcm.contextTabs = list;
                        }
                        if (savedTcmSnapshot.hasMultiselected || "multiselected" in tcm) {
                            tcm.multiselected = list.length > 1;
                        }
                    }
                } else {
                    moveMode = false;
                    if (tcm && typeof tcm === "object" && savedTcmSnapshot) {
                        if (savedTcmSnapshot.hasContextTab) tcm.contextTab = savedTcmSnapshot.contextTab;
                        if (savedTcmSnapshot.hasContextTabs) tcm.contextTabs = savedTcmSnapshot.contextTabs;
                        else delete tcm.contextTabs;
                        if (savedTcmSnapshot.hasMultiselected) tcm.multiselected = savedTcmSnapshot.multiselected;
                        else delete tcm.multiselected;
                    }
                    savedTcmSnapshot = null;
                }
            };

            setMoveScopeActive = hasDistinctMoveSet ? toggleMoveScope : null;
            getActiveMoveTabs = hasDistinctMoveSet ? liveMove : null;

            restoreContext = () => {
                toggleMoveScope(false);
                setMoveScopeActive = null;
                getActiveMoveTabs = null;
                overrideTreeContextNodes = null;
                for (const undo of restore.reverse()) undo();
                restoreContext = null;
            };
            try {
                if (Array.isArray(treeNodes) && treeNodes.length) {
                    overrideTreeContextNodes = treeNodes;
                }
                publishDepositContextBranch({
                    realTabs,
                    protectedTabs,
                    treeNodes,
                    branchMenuFlag,
                });
                const isMultiReal = realTabs.length > 1;
                if (!isMultiReal || hasDistinctMoveSet || forceTriggerOverride || primaryReal !== triggerTab) {
                    restore.push(
                        overrideGetter(menu, "triggerNode", () =>
                            moveMode ? resolvePrimaryMove() : primaryReal
                        )
                    );
                }
                if (isMultiReal && branchMenuFlag) {
                    menu.setAttribute("data-tt-branch-menu", "1");
                    restore.push(() => menu.removeAttribute("data-tt-branch-menu"));
                }
                for (const t of new Set([primaryReal, ...realTabs, ...protectedTabs, ...resolvedMoveTabs])) {
                    if (t) {
                        restore.push(
                            overrideGetter(t, "multiselected", () =>
                                moveMode ? liveMove().length > 1 : isMultiReal
                            )
                        );
                    }
                }
                restore.push(
                    overrideGetter(gBrowser, "selectedTabs", () => (moveMode ? liveMove() : liveReal()))
                );
                restore.push(
                    overrideGetter(gBrowser, "multiSelectedTabsCount", () => {
                        if (moveMode) {
                            const count = liveMove().length;
                            return count > 1 ? count : 0;
                        }
                        return isMultiReal ? liveReal().length : 0;
                    })
                );
                restore.push(
                    overrideGetter(gBrowser, "selectedElements", () => {
                        const active = moveMode ? liveMove() : liveReal();
                        const selected = new Set();
                        for (const member of active) {
                            selected.add(member.splitview ?? member);
                        }
                        return [...selected];
                    })
                );
                return true;
            } catch (error) {
                restoreContext();
                throw error;
            }
        };

        const prepareBranch = (tab, useTabAsTrigger) => {
            const node = tree.nodeOf(tab);
            if (!tab?.isConnected || tab.closing || !tree.isNode(node)) return false;
            const isVirt = isVirtualTab(tab) || isVirtualNode(node);
            const allTreeTabs = tree
                .tabsOf([node, ...tree.descendantsOf(node, true)])
                .filter((member) => member.isConnected && !member.closing);
            const realTabs = allTreeTabs.filter((member) => !isVirtualTab(member));
            const protectedTabs = allTreeTabs.filter((member) => isVirtualTab(member));
            if (isVirt ? realTabs.length < 1 : realTabs.length < 2) return false;
            return applyMenuSelectionOverrides({
                realTabs,
                protectedTabs,
                moveTabs: allTreeTabs,
                triggerTab: tab,
                forceTriggerOverride: Boolean(useTabAsTrigger),
                branchMenuFlag: true,
                treeNodes: [node],
            });
        };

        const prepareSelectionExcludingVirtual = (tab) => {
            const rawSelected = (Array.isArray(gBrowser.selectedTabs) ? gBrowser.selectedTabs : []).filter(
                (t) => t && t.isConnected && !t.closing
            );
            if (!rawSelected.length) return false;
            const rawNodeSet = new Set(
                rawSelected
                    .filter((t) => Boolean(t.multiselected))
                    .map((t) => tree.nodeOf(t))
                    .filter(Boolean)
            );
            const realTabList = [];
            const seenRealTabs = new Set();
            const moveTabList = [];
            const seenMoveTabs = new Set();
            const protectedVirtualTabs = [];
            const contextNodeList = [];
            const seenCtxNodes = new Set();
            let expandedAnyBranch = false;

            const addRealTab = (member) => {
                if (member && member.isConnected && !member.closing && !isVirtualTab(member) && !seenRealTabs.has(member)) {
                    seenRealTabs.add(member);
                    realTabList.push(member);
                }
            };
            const addMoveTab = (member) => {
                if (member && member.isConnected && !member.closing && !seenMoveTabs.has(member)) {
                    seenMoveTabs.add(member);
                    moveTabList.push(member);
                }
            };
            const addCtxNode = (n) => {
                if (n && tree.isNode(n) && !seenCtxNodes.has(n)) {
                    seenCtxNodes.add(n);
                    contextNodeList.push(n);
                }
            };

            for (const selTab of rawSelected) {
                const selNode = tree.nodeOf(selTab);
                if (isVirtualTab(selTab) || isVirtualNode(selNode)) {
                    protectedVirtualTabs.push(selTab);
                    for (const member of selNode && tree.isNode(selNode) ? tree.membersOf(selNode) : [selTab]) {
                        addMoveTab(member);
                    }
                    const descNodes = selNode && tree.isNode(selNode) ? tree.descendantsOf(selNode, true) : [];
                    for (const member of tree.tabsOf(descNodes)) {
                        addMoveTab(member);
                    }
                    const hasExplicitDescendant = descNodes.some((d) => rawNodeSet.has(d));
                    if (!hasExplicitDescendant) {
                        addCtxNode(selNode);
                        expandedAnyBranch = true;
                        for (const member of tree.tabsOf(descNodes)) {
                            if (isVirtualTab(member)) protectedVirtualTabs.push(member);
                            else addRealTab(member);
                        }
                    }
                    continue;
                }
                addCtxNode(selNode);
                addRealTab(selTab);
                addMoveTab(selTab);
                if (selNode && tree.isNode(selNode) && tree.hasCollapsedAttr(selNode)) {
                    const descNodes = tree.descendantsOf(selNode, true);
                    if (!descNodes.some((d) => rawNodeSet.has(d))) {
                        expandedAnyBranch = true;
                        for (const member of tree.tabsOf(descNodes)) {
                            addMoveTab(member);
                            if (isVirtualTab(member)) protectedVirtualTabs.push(member);
                            else addRealTab(member);
                        }
                    }
                }
            }

            if (!realTabList.length) return false;
            if (Array.isArray(gBrowser.tabs) && gBrowser.tabs.length) {
                const orderMap = new Map(gBrowser.tabs.map((t, i) => [t, i]));
                realTabList.sort((a, b) => (orderMap.get(a) ?? 0) - (orderMap.get(b) ?? 0));
                moveTabList.sort((a, b) => (orderMap.get(a) ?? 0) - (orderMap.get(b) ?? 0));
            }
            return applyMenuSelectionOverrides({
                realTabs: realTabList,
                protectedTabs: protectedVirtualTabs,
                moveTabs: moveTabList,
                triggerTab: tab,
                forceTriggerOverride: false,
                branchMenuFlag: expandedAnyBranch,
                treeNodes: contextNodeList,
            });
        };

        const prepareSingle = (tab) => {
            if (!tab?.isConnected || tab.closing) return false;
            if (deferredRestoreTimer !== null || restoreContext) {
                clearPendingRestoreTimer();
                restoreContext?.();
            }
            const restore = [];
            restoreContext = () => {
                overrideTreeContextNodes = null;
                for (const undo of restore.reverse()) undo();
                restoreContext = null;
            };
            try {
                const node = tree.nodeOf(tab);
                if (node && tree.isNode(node)) {
                    overrideTreeContextNodes = [node];
                }
                restore.push(overrideGetter(menu, "triggerNode", () => tab));
                restore.push(overrideGetter(tab, "multiselected", () => false));
                restore.push(
                    overrideGetter(gBrowser, "selectedTabs", () =>
                        tab.isConnected && !tab.closing ? [tab] : []
                    )
                );
                restore.push(overrideGetter(gBrowser, "multiSelectedTabsCount", () => 0));
                restore.push(
                    overrideGetter(gBrowser, "selectedElements", () =>
                        tab.isConnected && !tab.closing ? [tab.splitview ?? tab] : []
                    )
                );
                menu.setAttribute("data-tt-single-menu", "1");
                restore.push(() => menu.removeAttribute("data-tt-single-menu"));
                return true;
            } catch (error) {
                restoreContext();
                throw error;
            }
        };

        const make = (tag, attrs = {}) => {
            const el = document.createXULElement(tag);
            for (const [k, v] of Object.entries(attrs)) {
                el.setAttribute(k, v);
            }
            return el;
        };

        const isTabInSelection = (tab) => {
            if (!tab || !(gBrowser.selectedTabs?.length > 1)) {
                return false;
            }
            if (tab.multiselected || gBrowser.selectedTabs.includes(tab)) {
                return true;
            }
            const tabNode = tree.nodeOf(tab);
            return Boolean(tabNode && gBrowser.selectedTabs.some((t) => !t.closing && tree.nodeOf(t) === tabNode));
        };

        const contextNodes = () => {
            if (Array.isArray(overrideTreeContextNodes) && overrideTreeContextNodes.length) {
                const live = overrideTreeContextNodes.filter((n) => n && n.isConnected && !n.closing && tree.isNode(n));
                if (live.length) {
                    return live;
                }
            }
            const tab = window.TabContextMenu?.contextTab;
            if (!tab) {
                return [];
            }
            if (!restoreContext && isTabInSelection(tab)) {
                const raw = gBrowser.selectedTabs
                    .filter((t) => t && !t.closing)
                    .map((t) => tree.nodeOf(t))
                    .filter((n) => n && tree.isNode(n));
                const unique = [...new Set(raw)];
                if (unique.length) {
                    return unique;
                }
            }
            const node = tree.nodeOf(tab);
            return node && tree.isNode(node) ? [node] : [];
        };

        // 防止意外残留重复菜单节点
        for (const id of [
            "tt-context-separator-above",
            "tt-context-menu",
            "tt-context-separator-below",
        ]) {
            document.getElementById(id)?.remove();
        }

        const separatorAbove = make("menuseparator", { id: "tt-context-separator-above" });
        const separatorBelow = make("menuseparator", { id: "tt-context-separator-below" });
        const submenu = make("menu", { id: "tt-context-menu", label: UI_LABELS.menu });
        const popup = make("menupopup", { id: "tt-context-popup" });
        submenu.append(popup);

        const resolveParentIconUrl = (tab) => {
            if (!tab) {
                return C.DEFAULT_TAB_FAVICON;
            }
            const spec = C.resolveTabFaviconSpec(tab, window);
            return C.adaptSvgUriForImg(spec.primarySource || C.DEFAULT_TAB_FAVICON, spec.paint);
        };

        const items = {
            moveTo: { labelKey: "moveTo", dynamicSubmenu: true, showPref: "menuShowMoveTo" },
            sep0: null,
            toggle: {
                label: UI_LABELS.collapseTree,
                showPref: "menuShowToggle",
                run: (nodes) => {
                    const targets = ctrl.getContextTreeInfo?.(nodes)?.branchTargets || nodes;
                    if (targets.length) {
                        ctrl.toggleCollapsedNodes(targets);
                    }
                },
            },
            closeTree: {
                label: UI_LABELS.closeTree,
                showPref: "menuShowCloseTree",
                run: (nodes) => {
                    const targets = ctrl.getContextTreeInfo?.(nodes)?.branchTargets || nodes;
                    if (targets.length) {
                        ctrl.closeTrees(targets);
                    }
                },
            },
            closeChildren: {
                label: UI_LABELS.closeChildren,
                showPref: "menuShowCloseChildren",
                run: (nodes) => ctrl.closeChildrenOfNodes(nodes),
            },
            sep1: null,
            newVirtualFolder: {
                label: UI_LABELS.manualFolder?.menuSelected || "",
                showPref: "menuShowNewVirtualFolder",
                run: (nodes) => ctrl.createManualVirtualFolderWrapping?.(nodes),
            },
            newSubVirtualFolder: {
                label: UI_LABELS.manualFolder?.menuNewSubFolder || "",
                showPref: "menuShowNewSubVirtualFolder",
                run: (nodes) => ctrl.createManualSubVirtualFolder?.(nodes),
            },
            nest: {
                label: UI_LABELS.nest,
                showPref: "menuShowNest",
                key: "Alt+Shift+→",
                run: (nodes) => ctrl.nestNodesUnderSiblingAbove(nodes),
            },
            moveOut: {
                label: UI_LABELS.moveOut,
                showPref: "menuShowMoveOut",
                key: "Alt+Shift+←",
                run: (nodes) => ctrl.moveNodesOut(nodes),
            },
            detach: {
                label: UI_LABELS.detach,
                showPref: "menuShowDetach",
                run: (nodes) => ctrl.detachNodesFromTree(nodes),
            },
            sep2: null,
            collapseAll: {
                label: UI_LABELS.collapseAll,
                showPref: "menuShowCollapseAll",
                run: (nodes) => ctrl.setAllCollapsed(true, nodes),
            },
            expandAll: {
                label: UI_LABELS.expandAll,
                showPref: "menuShowExpandAll",
                run: (nodes) => ctrl.setAllCollapsed(false, nodes),
            },
            sep3: null,
            aiRenameTree: {
                label: UI_LABELS.ai?.menuRenameTree || "",
                showPref: "menuShowAiRenameTree",
                run: (nodes) => ctrl.aiRenameCurrentTree?.(nodes),
            },
            aiReorganizeTree: {
                label: UI_LABELS.ai?.menuReorganizeTree || "",
                showPref: "menuShowAiReorganizeTree",
                run: (nodes) => ctrl.aiReorganizeCurrentTree?.(nodes),
            },
            aiSelected: {
                label: UI_LABELS.ai?.menuSelected || "",
                showPref: "menuShowAiSelected",
                run: (nodes) => ctrl.aiOrganizeNodes(nodes),
            },
            aiWorkspace: {
                label: UI_LABELS.ai?.menuWorkspace || "",
                showPref: "menuShowAiWorkspace",
                run: (nodes) => ctrl.aiOrganizeWorkspace(nodes),
            },
            sep4: null,
            treeColor: {
                dynamicSubmenu: true,
                getLabel: () => i18n?.strings?.treeColor?.menu || UI_LABELS.treeColor?.menu || "Tree Color",
                showPref: "menuShowTreeColor",
            },
            bookmarkTree: {
                label: UI_LABELS.bookmarkTree?.menu || "",
                showPref: "menuShowBookmarkTree",
                run: (nodes) => ctrl.bookmarkTrees?.(nodes),
            },
            sep5: null,
            sortView: {
                submenu: true,
                labelKey: "viewMenuSubmenu",
                showPref: "menuShowSortView",
                itemIds: {
                    "created-desc": "tt-context-sortViewCreatedDesc",
                    "created-asc": "tt-context-sortViewCreatedAsc",
                    "accessed-desc": "tt-context-sortViewAccessedDesc",
                    "accessed-asc": "tt-context-sortViewAccessedAsc",
                    "views-desc": "tt-context-sortViewViewsDesc",
                },
                run: (modeId) => ctrl.openSortViewInNavigator?.(modeId),
            },
            sortWorkspace: {
                submenu: true,
                labelKey: "menuSubmenu",
                showPref: "menuShowSortWorkspace",
                itemIds: {
                    "created-desc": "tt-context-sortCreatedDesc",
                    "created-asc": "tt-context-sortCreatedAsc",
                    "accessed-desc": "tt-context-sortAccessedDesc",
                    "accessed-asc": "tt-context-sortAccessedAsc",
                    "views-desc": "tt-context-sortViewsDesc",
                },
                run: (modeId, nodes) => ctrl.requestSortWorkspaceTabs(modeId, nodes, { anchor: "tabbar" }),
            },
            sep6: null,
            clearSelected: {
                label: UI_LABELS.clearTree?.menuSelected || "",
                showPref: "menuShowClearSelected",
                run: (nodes) => ctrl.disbandTrees(nodes),
            },
            clearWorkspace: {
                label: UI_LABELS.clearTree?.menuWorkspace || "",
                showPref: "menuShowClearWorkspace",
                run: (nodes) => ctrl.clearWorkspaceTreeInfo(nodes),
            },
        };
        const isMenuShown = (name) => {
            if (name === "more") {
                return isOptEnabled("menuShowMore");
            }
            const prefName = items[name]?.showPref;
            return prefName ? isOptEnabled(prefName) : true;
        };
        const isMenuMoreShown = (name) => {
            const showPref = items[name]?.showPref;
            const morePref = showPref ? showPref.replace(/^menuShow/, "menuMoreShow") : "";
            return morePref ? isOptEnabled(morePref) : true;
        };

        const elements = {};
        const separators = {};
        const sortSubmenus = [];
        const dynamicSubmenus = [];
        const dynamicPopups = {};
        for (const [name, item] of Object.entries(items)) {
            if (!item) {
                const sep = make("menuseparator", { id: `tt-context-${name}` });
                popup.append(sep);
                separators[name] = sep;
                continue;
            }
            if (item.dynamicSubmenu) {
                const label = item.getLabel
                    ? item.getLabel()
                    : i18n?.strings?.[item.labelKey] || UI_LABELS[item.labelKey] || "";
                const sub = make("menu", { id: `tt-context-${name}`, label });
                const subPopup = make("menupopup", { id: `tt-context-${name}-popup` });
                sub.append(subPopup);
                popup.append(sub);
                elements[name] = sub;
                dynamicPopups[name] = subPopup;
                dynamicSubmenus.push({
                    name,
                    sub,
                    subPopup,
                    labelKey: item.labelKey,
                    getLabel: item.getLabel || null,
                });
                continue;
            }
            if (item.submenu) {
                const label = i18n?.strings?.tabSort?.[item.labelKey] || "";
                const sub = make("menu", { id: `tt-context-${name}`, label });
                const subPopup = make("menupopup", { id: `tt-context-${name}-popup` });
                const modePairs = [];
                for (const mode of TAB_SORT_MODES || []) {
                    const modeEl = make("menuitem", {
                        id: item.itemIds?.[mode.id] || `tt-context-${name}-${mode.id}`,
                        label: i18n?.strings?.tabSort?.[mode.labelKey] || mode.id,
                    });
                    modeEl.addEventListener("command", () => {
                        const nodes = contextNodes();
                        restoreContext?.();
                        item.run(mode.id, nodes);
                    });
                    subPopup.append(modeEl);
                    modePairs.push([mode, modeEl]);
                }
                sub.append(subPopup);
                popup.append(sub);
                elements[name] = sub;
                sortSubmenus.push({ name, sub, subPopup, labelKey: item.labelKey, modePairs });
                continue;
            }
            const el = make("menuitem", { id: `tt-context-${name}`, label: item.label });
            if (item.key) {
                el.setAttribute("acceltext", item.key);
            }
            el.addEventListener("command", () => {
                const nodes = contextNodes();
                if (nodes.length) {
                    restoreContext?.();
                    item.run(nodes);
                }
            });
            popup.append(el);
            elements[name] = el;
        }

        const menuGroups = [
            ["moveTo"],
            ["toggle", "closeTree", "closeChildren"],
            ["newVirtualFolder", "newSubVirtualFolder", "nest", "moveOut", "detach"],
            ["collapseAll", "expandAll"],
            ["aiRenameTree", "aiReorganizeTree", "aiSelected", "aiWorkspace"],
            ["treeColor", "bookmarkTree"],
            ["sortView", "sortWorkspace"],
            ["clearSelected", "clearWorkspace"],
        ];
        const sepMore = make("menuseparator", { id: "tt-context-sepMore" });
        const more = make("menu", {
            id: "tt-context-more",
            label: i18n?.strings?.moreActions || UI_LABELS.moreActions || "More Actions",
        });
        const morePopup = make("menupopup", { id: "tt-context-more-popup" });
        const moreSeparators = Array.from({ length: menuGroups.length - 1 }, (_, i) => {
            const sep = make("menuseparator", { id: `tt-context-more-sep${i}` });
            morePopup.append(sep);
            return sep;
        });
        more.append(morePopup);
        popup.append(sepMore, more);

        const mainAnchors = [
            separators.sep0,
            separators.sep1,
            separators.sep2,
            separators.sep3,
            separators.sep4,
            separators.sep5,
            separators.sep6,
            sepMore,
        ];
        const moreAnchors = [...moreSeparators, null];
        const placeMenuElement = (el, targetParent, anchor) => {
            if (!el || !targetParent) {
                return;
            }
            if (el.parentNode && el.parentNode !== targetParent) {
                el.remove?.();
            }
            if (typeof targetParent.insertBefore === "function") {
                targetParent.insertBefore(el, anchor || null);
            } else {
                targetParent.append(el);
            }
        };

        // 置于顶栏快捷操作分隔线（#context_openAndOrganizeSeparator）之后，成为列表第一项并保留 CMI 对首条分隔线的 order:-1 布局
        const topSep = document.getElementById("context_openAndOrganizeSeparator");
        if (topSep?.parentNode === menu) {
            topSep.after(separatorAbove, submenu, separatorBelow);
        } else {
            menu.prepend(separatorAbove, submenu, separatorBelow);
        }

        const syncMenuIconsFlag = () => {
            let showIcons = true;
            try {
                showIcons = Services.prefs.getIntPref("cmi-Switch-Icon-Package", 1) !== 0;
            } catch (_) {}
            submenu.toggleAttribute("tt-menu-icons", showIcons);
            popup.toggleAttribute("tt-menu-icons", showIcons);
            more.toggleAttribute("tt-menu-icons", showIcons);
            morePopup.toggleAttribute("tt-menu-icons", showIcons);
            for (const entry of sortSubmenus) {
                entry.subPopup.toggleAttribute("tt-menu-icons", showIcons);
            }
            for (const entry of dynamicSubmenus) {
                entry.subPopup.toggleAttribute("tt-menu-icons", showIcons);
            }
        };
        syncMenuIconsFlag();

        const isVisible = (el) => !el.hidden && getComputedStyle(el).display !== "none";
        const needsSeparator = (from, step) => {
            for (let el = from[step]; el; el = el[step]) {
                if (isVisible(el)) {
                    return el.localName !== "menuseparator";
                }
            }
            return false;
        };

        const formatScopedMenuLabel = (pack, count) => {
            if (!pack) {
                return "";
            }
            if (count > 1 && pack.menuSelectedFmt) {
                return pack.menuSelectedFmt.replace("{n}", String(count));
            }
            if (count === 1 && pack.menuCurrent) {
                return pack.menuCurrent;
            }
            return pack.menuSelected || pack.menuSelectedFmt?.replace("{n}", String(count || 1)) || "";
        };

        const syncShortcutHints = () => {
            if (!shortcutUtils) {
                return;
            }
            const pairs = [
                ["nest", shortcutUtils.DEFS[0]],
                ["moveOut", shortcutUtils.DEFS[1]],
            ];
            for (const [elName, def] of pairs) {
                const el = elements[elName];
                if (!el || !def) {
                    continue;
                }
                const spec = shortcutUtils.readPref(Services, def);
                const accel = spec ? shortcutUtils.format(spec) : "";
                if (accel) {
                    setAttr(el, "acceltext", accel);
                } else {
                    el.removeAttribute("acceltext");
                }
            }
        };
        syncShortcutHints();

        // 按语言标签缓存静态菜单文案，避免每次右键弹出都重复写入未变化的 label 属性
        let syncedLocale = i18n?.locale ?? "";
        const syncStaticLabels = () => {
            const currentLocale = i18n?.locale ?? "";
            if (syncedLocale && currentLocale === syncedLocale) {
                return;
            }
            syncedLocale = currentLocale;
            setAttr(submenu, "label", UI_LABELS.menu);
            for (const entry of dynamicSubmenus) {
                setAttr(
                    entry.sub,
                    "label",
                    entry.getLabel
                        ? entry.getLabel()
                        : i18n?.strings?.[entry.labelKey] || UI_LABELS[entry.labelKey] || ""
                );
            }
            setAttr(elements.bookmarkTree, "label", i18n?.strings?.bookmarkTree?.menu || UI_LABELS.bookmarkTree?.menu || "");
            setAttr(elements.closeTree, "label", UI_LABELS.closeTree);
            setAttr(elements.closeChildren, "label", UI_LABELS.closeChildren);
            setAttr(elements.newSubVirtualFolder, "label", UI_LABELS.manualFolder?.menuNewSubFolder || "");
            setAttr(elements.nest, "label", UI_LABELS.nest);
            setAttr(elements.moveOut, "label", UI_LABELS.moveOut);
            setAttr(elements.detach, "label", UI_LABELS.detach);
            setAttr(elements.collapseAll, "label", UI_LABELS.collapseAll);
            setAttr(elements.expandAll, "label", UI_LABELS.expandAll);
            setAttr(elements.aiRenameTree, "label", UI_LABELS.ai?.menuRenameTree || "");
            setAttr(elements.aiReorganizeTree, "label", UI_LABELS.ai?.menuReorganizeTree || "");
            setAttr(elements.aiWorkspace, "label", UI_LABELS.ai?.menuWorkspace || "");
            for (const entry of sortSubmenus) {
                setAttr(entry.sub, "label", i18n?.strings?.tabSort?.[entry.labelKey] || "");
                for (const [mode, modeEl] of entry.modePairs) {
                    setAttr(modeEl, "label", i18n?.strings?.tabSort?.[mode.labelKey] || mode.id);
                }
            }
            setAttr(elements.clearWorkspace, "label", UI_LABELS.clearTree?.menuWorkspace || "");
            setAttr(more, "label", i18n?.strings?.moreActions || UI_LABELS.moreActions || "More Actions");
        };

        const syncMenuCountBadge = (el, badge) => {
            if (!el) {
                return;
            }
            const countText = badge?.countText ? String(badge.countText).trim() : "";
            let badgeEl = el.querySelector?.(".tt-menu-count") || null;
            if (!countText) {
                if (badgeEl) {
                    badgeEl.hidden = true;
                    badgeEl.textContent = "";
                }
                el.removeAttribute("data-tt-has-count");
                el.style?.removeProperty?.("--tt-tree-color");
                return;
            }
            // 先触发 MozMenuItem 首次内部 DOM 构建，防止其首次 popupshowing 时清空后续挂载的角标节点
            try {
                el.render?.();
            } catch (_) {}
            if (!badgeEl) {
                badgeEl = document.createElementNS(HTML_NS, "span");
                badgeEl.className = "tt-count tt-menu-count";
                badgeEl.setAttribute("aria-hidden", "true");
                el.append(badgeEl);
            }
            badgeEl.textContent = countText;
            badgeEl.hidden = false;
            el.setAttribute("data-tt-has-count", "1");
            if (badge?.treeColor) {
                el.style?.setProperty?.("--tt-tree-color", badge.treeColor);
            } else {
                el.style?.removeProperty?.("--tt-tree-color");
            }
        };

        const syncAllMenuCountBadges = (nodes) => {
            const treeCtx = ctrl.getContextTreeInfo?.(nodes) || null;
            const clearAvail = ctrl.getClearContextAvailability?.(nodes) || null;
            const bmAvail = ctrl.getBookmarkTreeAvailability?.(nodes) || null;
            const branchBadge = treeCtx?.branchBadge || null;
            const currentTreeBadge = treeCtx?.currentTreeBadge || null;
            const renameTreeBadge = treeCtx?.renameTargetBadge || currentTreeBadge;
            syncMenuCountBadge(elements.toggle, branchBadge);
            syncMenuCountBadge(elements.bookmarkTree, bmAvail?.badge || null);
            syncMenuCountBadge(elements.closeTree, branchBadge);
            syncMenuCountBadge(elements.aiRenameTree, renameTreeBadge);
            syncMenuCountBadge(elements.aiReorganizeTree, currentTreeBadge);
            syncMenuCountBadge(
                elements.clearSelected,
                clearAvail?.isSingleCurrentTree ? currentTreeBadge : null
            );
        };

        const onShowing = (event) => {
            if (event.target === popup || event.target === morePopup) {
                const liveNodes = contextNodes();
                if (liveNodes.length) {
                    syncAllMenuCountBadges(liveNodes);
                }
                return;
            }
            if (event.target !== menu) {
                return;
            }
            syncUnloadMenuVisibility();
            syncVirtualSelfEditMenuItems();
            syncMoveMenuItemsDisabledState();
            syncMenuIconsFlag();
            syncStaticLabels();
            syncShortcutHints();
            const nodes = contextNodes();
            if (!nodes.length) {
                separatorAbove.hidden = separatorBelow.hidden = submenu.hidden = true;
                return;
            }

            const treeCtx = ctrl.getContextTreeInfo?.(nodes) || null;
            const parentNodes = nodes.filter((n) => n.hasAttribute(ATTR.hasChildren));
            const branchTargets = treeCtx?.branchTargets?.length ? treeCtx.branchTargets : parentNodes;
            const hasChildren = parentNodes.length > 0;
            const hasBranchTargets = branchTargets.length > 0;
            const collapsed = hasBranchTargets && branchTargets.every((n) => tree.hasCollapsedAttr(n));
            const roots = ctrl.normalizeActionRoots(nodes);
            const hasParent = roots.some((r) => !!tree.parentOf(r));
            const canNest = ctrl.canNestUnderSiblingAbove(roots);

            // 仅统计目标当前工作区的折叠/展开及全部父节点树结构，确保与移动目标、批量操作范围一致
            let hasExpandedParent = false;
            let hasCollapsedParent = false;
            const moveToParents = [];
            const preferredSection = nodes
                .map((n) => n?.parentElement)
                .find((el) => el?.classList?.contains?.(SECTION_CLASS));
            const targetSection =
                ctrl.resolveActiveWorkspaceSection?.(preferredSection) ||
                preferredSection ||
                tree.nodeOf(gBrowser.selectedTab)?.parentElement ||
                tree.sections()[0] ||
                null;
            if (targetSection) {
                const maxDepth = typeof C.getMaxTreeDepth === "function" ? C.getMaxTreeDepth() : 0;
                for (const n of targetSection.children) {
                    const hasKids = n.hasAttribute(ATTR.hasChildren);
                    const isVirt = n.hasAttribute(ATTR.virtualGroup);
                    if (n.closing || tree.isTransparent(n) || !tree.isNode(n) || (!hasKids && !isVirt)) {
                        continue;
                    }
                    if (hasKids) {
                        if (tree.hasCollapsedAttr(n)) {
                            hasCollapsedParent = true;
                        } else {
                            hasExpandedParent = true;
                        }
                    }
                    const nodeDepth = tree.depthOf(n);
                    if (maxDepth > 0 && nodeDepth >= maxDepth) {
                        continue;
                    }
                    const lead = tree.leadOf(n);
                    if (lead && !lead.closing) {
                        moveToParents.push({ node: n, tab: lead, depth: nodeDepth });
                    }
                }
            }

            const showMoveToPref = isMenuShown("moveTo");
            const showMorePref = isMenuShown("more");
            const allowMoveTo = showMoveToPref || (showMorePref && isMenuMoreShown("moveTo"));
            const moveToPopup = dynamicPopups.moveTo || elements.moveTo?.querySelector?.("menupopup");
            let hasValidMoveTarget = false;
            if (moveToPopup) {
                moveToPopup.replaceChildren();
                const snapshotNodes = [...nodes];
                if (allowMoveTo && roots.length && moveToParents.length) {
                    for (const entry of moveToParents) {
                        const allowed = ctrl.canNestNodesUnder(roots, entry.node);
                        if (allowed) {
                            hasValidMoveTarget = true;
                        }
                        const rawLabel =
                            entry.tab.label ||
                            entry.tab.getAttribute("label") ||
                            entry.tab.linkedBrowser?.currentURI?.spec ||
                            "";
                        const iconUrl = resolveParentIconUrl(entry.tab);
                        const itemEl = make("menuitem", {
                            class: "menuitem-iconic menuitem-with-favicon tt-move-to-item",
                            label: rawLabel,
                            image: iconUrl,
                        });
                        itemEl.style.setProperty(
                            "--menuitem-icon",
                            `url("${iconUrl.replace(/["\\\r\n]/g, (c) => (c === '"' || c === "\\" ? `\\${c}` : ""))}")`
                        );
                        if (rawLabel) {
                            itemEl.setAttribute("tooltiptext", rawLabel);
                        }
                        itemEl.style.setProperty("--tt-move-depth", String(entry.depth));
                        if (!allowed) {
                            itemEl.setAttribute("disabled", "true");
                        } else {
                            itemEl.addEventListener("command", (ev) => {
                                ev.stopPropagation();
                                const liveNodes = contextNodes();
                                restoreContext?.();
                                const activeNodes = (liveNodes.length ? liveNodes : snapshotNodes).filter(
                                    (n) => n?.isConnected && !n.closing && tree.isNode(n)
                                );
                                if (activeNodes.length) {
                                    ctrl.moveNodesToTreeBottom(activeNodes, entry.node);
                                }
                            });
                        }
                        moveToPopup.append(itemEl);
                    }
                }
            }
            const canMoveTo = allowMoveTo && hasValidMoveTarget;

            const treeColorCtx = ctrl.getTreeColorContext?.(nodes) || {
                canSetColor: false,
                activeColor: "",
                isAuto: true,
            };
            const showTreeColorPref = isMenuShown("treeColor");
            const allowTreeColor = showTreeColorPref || (showMorePref && isMenuMoreShown("treeColor"));
            const treeColorPopup =
                dynamicPopups.treeColor || elements.treeColor?.querySelector?.("menupopup");
            if (treeColorPopup) {
                treeColorPopup.replaceChildren();
                if (allowTreeColor && treeColorCtx.canSetColor) {
                    const snapshotNodes = [...nodes];
                    const autoLabel =
                        i18n?.strings?.treeColor?.autoReset ||
                        UI_LABELS.treeColor?.autoReset ||
                        "Auto (Default)";
                    const autoEl = make("menuitem", {
                        id: "tt-context-treeColor-auto",
                        class: "menuitem-iconic tt-color-choice-item tt-color-auto-item",
                        label: autoLabel,
                        ...(treeColorCtx.isAuto ? { "data-tt-checked": "true" } : {}),
                    });
                    if (C.MENU_ICON_SVGS?.treeColorAuto) {
                        autoEl.style.setProperty("--menuitem-icon", C.MENU_ICON_SVGS.treeColorAuto);
                    }
                    autoEl.addEventListener("command", (ev) => {
                        ev.stopPropagation();
                        const liveNodes = contextNodes();
                        restoreContext?.();
                        const activeNodes = (liveNodes.length ? liveNodes : snapshotNodes).filter(
                            (n) => n?.isConnected && !n.closing && tree.isNode(n)
                        );
                        if (activeNodes.length) {
                            ctrl.setTreeColor?.(activeNodes, "");
                        }
                    });
                    treeColorPopup.append(autoEl, make("menuseparator"));
                    const appNames = i18n?.strings?.appearance || {};
                    for (const [colorKey, hex] of Object.entries(C.FIXED_TREE_COLORS || {})) {
                        const swatchUri = C.makeColorSwatchDataUri?.(hex) || "";
                        const colorLabel = appNames[colorKey] || colorKey;
                        const isSelected = Boolean(
                            treeColorCtx.activeColor &&
                                C.resolveGroupColorHex?.(treeColorCtx.activeColor) ===
                                    C.resolveGroupColorHex?.(hex)
                        );
                        const itemEl = make("menuitem", {
                            id: `tt-context-treeColor-${colorKey}`,
                            class: "menuitem-iconic tt-color-choice-item",
                            label: colorLabel,
                            ...(swatchUri ? { image: swatchUri } : {}),
                            ...(isSelected ? { "data-tt-checked": "true" } : {}),
                        });
                        if (swatchUri) {
                            itemEl.style.setProperty(
                                "--menuitem-icon",
                                `url("${swatchUri.replace(/["\\\r\n]/g, (c) => (c === '"' || c === "\\" ? `\\${c}` : ""))}")`
                            );
                        }
                        itemEl.addEventListener("command", (ev) => {
                            ev.stopPropagation();
                            const liveNodes = contextNodes();
                            restoreContext?.();
                            const activeNodes = (liveNodes.length ? liveNodes : snapshotNodes).filter(
                                (n) => n?.isConnected && !n.closing && tree.isNode(n)
                            );
                            if (activeNodes.length) {
                                ctrl.setTreeColor?.(activeNodes, hex);
                            }
                        });
                        treeColorPopup.append(itemEl);
                    }
                }
            }

            const bmAvail = ctrl.getBookmarkTreeAvailability?.(nodes) || {
                canBookmark: false,
            };
            const aiAvail = ctrl.getAiContextAvailability?.(nodes) || {
                canSelected: false,
                canWorkspace: false,
            };
            const clearAvail = ctrl.getClearContextAvailability?.(nodes) || {
                canSelected: false,
                canWorkspace: false,
            };
            const sortViewAvail = ctrl.getSortViewAvailability?.(nodes) || {
                canView: false,
            };
            const sortAvail = ctrl.getSortWorkspaceAvailability?.(nodes) || {
                canSort: false,
                count: 0,
            };

            const availability = {
                moveTo: canMoveTo,
                toggle: hasBranchTargets,
                treeColor: allowTreeColor && Boolean(treeColorCtx.canSetColor),
                bookmarkTree: Boolean(bmAvail.canBookmark),
                closeTree: hasBranchTargets,
                closeChildren: hasChildren,
                newVirtualFolder: Boolean(ctrl.canWrapInManualVirtualFolder?.(roots)),
                newSubVirtualFolder: Boolean(ctrl.canCreateManualSubVirtualFolder?.(roots)),
                nest: canNest,
                moveOut: hasParent,
                detach: hasParent,
                collapseAll: hasExpandedParent,
                expandAll: hasCollapsedParent,
                aiRenameTree: Boolean(aiAvail.canRenameTree),
                aiReorganizeTree: Boolean(aiAvail.canReorganizeTree),
                aiSelected: aiAvail.canSelected,
                aiWorkspace: aiAvail.canWorkspace,
                sortView: Boolean(sortViewAvail.canView),
                sortWorkspace: Boolean(sortAvail.canSort),
                clearSelected: clearAvail.canSelected,
                clearWorkspace: clearAvail.canWorkspace,
            };
            const mainShown = {};
            const moreShown = {};
            const mainGroups = menuGroups.map(() => false);
            const moreGroups = menuGroups.map(() => false);
            for (let gi = 0; gi < menuGroups.length; gi++) {
                for (const name of menuGroups[gi]) {
                    const available = Boolean(availability[name]);
                    const inMain = isMenuShown(name);
                    mainShown[name] = available && inMain;
                    moreShown[name] = available && !inMain && isMenuMoreShown(name);
                    if (mainShown[name]) {
                        mainGroups[gi] = true;
                    }
                    if (moreShown[name]) {
                        moreGroups[gi] = true;
                    }
                }
            }
            const showMoreItem = showMorePref && moreGroups.some(Boolean);
            const hasMainItems = mainGroups.some(Boolean);
            if (!hasMainItems && !showMoreItem) {
                separatorAbove.hidden = separatorBelow.hidden = submenu.hidden = true;
                return;
            }

            setAttr(
                elements.toggle,
                "label",
                collapsed ? UI_LABELS.expandTree : UI_LABELS.collapseTree
            );
            elements.toggle.toggleAttribute("tt-collapsed", collapsed);
            setAttr(
                elements.bookmarkTree,
                "label",
                i18n?.strings?.bookmarkTree?.menu || UI_LABELS.bookmarkTree?.menu || ""
            );
            setAttr(
                elements.newVirtualFolder,
                "label",
                formatScopedMenuLabel(UI_LABELS.manualFolder, roots.length)
            );
            setAttr(elements.newSubVirtualFolder, "label", UI_LABELS.manualFolder?.menuNewSubFolder || "");
            setAttr(
                elements.aiRenameTree,
                "label",
                aiAvail.isSubBranchRename
                    ? UI_LABELS.ai?.menuRenameBranch || UI_LABELS.ai?.menuRenameTree || ""
                    : UI_LABELS.ai?.menuRenameTree || ""
            );
            setAttr(elements.aiReorganizeTree, "label", UI_LABELS.ai?.menuReorganizeTree || "");
            setAttr(
                elements.aiSelected,
                "label",
                formatScopedMenuLabel(UI_LABELS.ai, aiAvail.selectedCount ?? nodes.length)
            );
            setAttr(
                elements.clearSelected,
                "label",
                formatScopedMenuLabel(UI_LABELS.clearTree, clearAvail.targetCount ?? nodes.length)
            );
            syncAllMenuCountBadges(nodes);

            const aiConfigured = aiAvail.configured !== false || aiAvail.busy;
            const aiMenuNames = new Set([
                "aiRenameTree",
                "aiReorganizeTree",
                "aiSelected",
                "aiWorkspace",
            ]);
            // 未勾选显示的可用项收入「更多操作」子菜单；不可用或彻底隐藏的项直接隐藏，并动态收起多余分隔线
            for (let gi = 0; gi < menuGroups.length; gi++) {
                for (const name of menuGroups[gi]) {
                    const el = elements[name];
                    const inMain = isMenuShown(name);
                    const visibleInSlot = inMain ? mainShown[name] : moreShown[name];
                    placeMenuElement(
                        el,
                        inMain ? popup : morePopup,
                        inMain ? mainAnchors[gi] : moreAnchors[gi]
                    );
                    const isAi = aiMenuNames.has(name);
                    const unconfigured = isAi && !aiConfigured;
                    const visible = inMain ? visibleInSlot : (showMorePref && visibleInSlot);
                    el.hidden = !visible;
                    el.disabled = !visible || unconfigured;
                    if (isAi) {
                        el.toggleAttribute("tt-unconfigured", unconfigured);
                        if (unconfigured && UI_LABELS.ai?.missingConfig) {
                            el.setAttribute("tooltiptext", UI_LABELS.ai.missingConfig);
                        } else {
                            el.removeAttribute("tooltiptext");
                        }
                    }
                }
            }

            const syncGroupSeparators = (groupFlags, sepList) => {
                let anyBefore = groupFlags[0];
                for (let i = 0; i < sepList.length; i++) {
                    sepList[i].hidden = !(anyBefore && groupFlags[i + 1]);
                    anyBefore = anyBefore || groupFlags[i + 1];
                }
            };
            syncGroupSeparators(mainGroups, [
                separators.sep0,
                separators.sep1,
                separators.sep2,
                separators.sep3,
                separators.sep4,
                separators.sep5,
                separators.sep6,
            ]);
            sepMore.hidden = !(hasMainItems && showMoreItem);
            more.hidden = !showMoreItem;
            more.disabled = !showMoreItem;
            syncGroupSeparators(moreGroups, moreSeparators);

            submenu.hidden = false;
            separatorAbove.hidden = !needsSeparator(separatorAbove, "previousElementSibling");
            separatorBelow.hidden = !needsSeparator(separatorBelow, "nextElementSibling");
        };

        const prepareCollapsedBranch = (event) => {
            if (event.target === menu) {
                lastCommandTarget = null;
                if (deferredRestoreTimer !== null || restoreContext) {
                    clearPendingRestoreTimer();
                    restoreContext?.();
                }
            }
            if (event.target === menu || event.target?.id === "context_sendTabToDevicePopupMenu") {
                ensureSyncContextPatched();
            }
            if (isInsideMovePopup(event.target)) {
                if (restoreContext && setMoveScopeActive) {
                    setMoveScopeActive(true);
                    syncMoveMenuItemsDisabledState();
                }
                return;
            }
            if (event.target !== menu || restoreContext) {
                return;
            }
            const trigger = menu.triggerNode;
            const tab = trigger?.tab || trigger?.closest?.("tab") || trigger?.closest?.(".tabbrowser-tab");
            if (!tab) {
                rawTriggerWasVirtual = false;
                rawTriggerVirtualTab = null;
                return;
            }
            const triggerNode = tree.nodeOf(tab);
            rawTriggerVirtualTab = resolveVirtualTriggerTab(tab);
            rawTriggerWasVirtual = Boolean(rawTriggerVirtualTab || isVirtualNode(triggerNode));
            let prepared = false;
            if (isTabInSelection(tab)) {
                const hasVirtualInSel =
                    isVirtualTab(tab) ||
                    (Array.isArray(gBrowser.selectedTabs) &&
                        gBrowser.selectedTabs.some((t) => {
                            if (isVirtualTab(t)) return true;
                            const n = tree.nodeOf(t);
                            return Boolean(
                                n &&
                                    tree.isNode(n) &&
                                    tree.hasCollapsedAttr(n) &&
                                    tree.tabsOf(tree.descendantsOf(n, true)).some((m) => isVirtualTab(m))
                            );
                        }));
                if (hasVirtualInSel) {
                    prepared = prepareSelectionExcludingVirtual(tab);
                }
            } else {
                if (tree.isNode(triggerNode) && (rawTriggerWasVirtual || tree.hasCollapsedAttr(triggerNode))) {
                    prepared = prepareBranch(tab, false);
                }
            }
            const scheduleMicrotask =
                typeof window.queueMicrotask === "function"
                    ? window.queueMicrotask.bind(window)
                    : (fn) => Promise.resolve().then(fn);
            if (!prepared) {
                if (rawTriggerWasVirtual) {
                    scheduleMicrotask(() => {
                        if (event.defaultPrevented) {
                            rawTriggerWasVirtual = false;
                            rawTriggerVirtualTab = null;
                        }
                    });
                }
                return;
            }
            const restore = restoreContext;
            scheduleMicrotask(() => {
                if (event.defaultPrevented && restoreContext === restore) {
                    rawTriggerWasVirtual = false;
                    rawTriggerVirtualTab = null;
                    restore();
                }
            });
        };

        const onMenuCommand = (event) => {
            lastCommandTarget = event.target || null;
            const cmdId = lastCommandTarget?.id || "";
            if (cmdId === "context_zen-edit-tab-title" || cmdId === "context_zen-edit-tab-icon") {
                const candidateTab =
                    rawTriggerVirtualTab?.isConnected && !rawTriggerVirtualTab.closing
                        ? rawTriggerVirtualTab
                        : resolveVirtualTriggerTab(window.TabContextMenu?.contextTab);
                if (candidateTab?.isConnected && !candidateTab.closing) {
                    const tcm = window.TabContextMenu;
                    if (tcm && typeof tcm === "object") {
                        tcm.contextTab = candidateTab;
                        if ("contextTabs" in tcm) {
                            tcm.contextTabs = [candidateTab];
                        }
                        if ("multiselected" in tcm) {
                            tcm.multiselected = false;
                        }
                    }
                    if (cmdId === "context_zen-edit-tab-title") {
                        if (ctrl.isNavigatorOpen?.()) {
                            event.preventDefault?.();
                            event.stopImmediatePropagation?.();
                            ctrl.startInlineRenameForTab?.(candidateTab);
                        } else {
                            ctrl.prepareTabForInlineEdit?.(candidateTab);
                            const scheduleCheck =
                                typeof window.queueMicrotask === "function"
                                    ? window.queueMicrotask.bind(window)
                                    : (fn) => Promise.resolve().then(fn);
                            scheduleCheck(() => {
                                if (!candidateTab.isConnected || candidateTab.closing) {
                                    return;
                                }
                                if (
                                    !document.getElementById("tab-label-input") &&
                                    !ctrl.hasActiveFallbackInlineRename?.()
                                ) {
                                    ctrl.startInlineRenameForTab?.(candidateTab, { immediate: true });
                                }
                            });
                        }
                    } else {
                        ctrl.prepareTabForIconEdit?.(candidateTab);
                    }
                    return;
                }
            }
            if (isInsideMovePopup(lastCommandTarget) && restoreContext && setMoveScopeActive) {
                setMoveScopeActive(true);
            } else if (TAB_DEPOSIT_CONTEXT_KEY && isAsyncWebExtensionMenuItem(lastCommandTarget)) {
                try {
                    const existingRaw = SessionStore?.getCustomWindowValue?.(window, TAB_DEPOSIT_CONTEXT_KEY);
                    if (existingRaw) {
                        const parsed = JSON.parse(existingRaw);
                        if (parsed && typeof parsed === "object") {
                            parsed.ts = Date.now();
                            SessionStore?.setCustomWindowValue?.(
                                window,
                                TAB_DEPOSIT_CONTEXT_KEY,
                                JSON.stringify(parsed)
                            );
                        }
                    }
                } catch (_) {}
            }
        };

        const onHidden = (event) => {
            if (event.target?.id === "moveTabOptionsMenu") {
                if (
                    restoreContext &&
                    setMoveScopeActive &&
                    !isInsideMovePopup(lastCommandTarget) &&
                    (menu.state === "open" || menu.state === "showing")
                ) {
                    setMoveScopeActive(false);
                }
                return;
            }
            if (event.target === menu) {
                rawTriggerWasVirtual = false;
                rawTriggerVirtualTab = null;
                const cmdTarget = lastCommandTarget;
                lastCommandTarget = null;
                if (restoreContext && isInsideMovePopup(cmdTarget)) {
                    clearPendingRestoreTimer();
                    clearDepositContextBranch();
                    setMoveScopeActive?.(true);
                    const pendingRestore = restoreContext;
                    window.queueMicrotask(() => {
                        if (restoreContext === pendingRestore) {
                            pendingRestore();
                        }
                    });
                } else if (restoreContext && isAsyncWebExtensionMenuItem(cmdTarget)) {
                    clearPendingRestoreTimer();
                    const pendingRestore = restoreContext;
                    deferredRestoreTimer = window.setTimeout(() => {
                        deferredRestoreTimer = null;
                        if (restoreContext === pendingRestore) {
                            pendingRestore();
                        }
                    }, 120);
                    if (contextBranchClearTimer !== null) {
                        window.clearTimeout(contextBranchClearTimer);
                    }
                    contextBranchClearTimer = window.setTimeout(() => {
                        contextBranchClearTimer = null;
                        clearDepositContextBranch();
                    }, 1800);
                } else {
                    clearPendingRestoreTimer();
                    clearDepositContextBranch();
                    restoreContext?.();
                }
            }
        };

        menu.addEventListener("popupshowing", prepareCollapsedBranch, true);
        menu.addEventListener("popupshowing", onShowing);
        menu.addEventListener("command", onMenuCommand, true);
        menu.addEventListener("popuphidden", onHidden);
        return {
            syncShortcuts: syncShortcutHints,
            open(tab, screenX, screenY, { branch = true } = {}) {
                if (menu.state !== "closed") return;
                lastCommandTarget = null;
                if (deferredRestoreTimer !== null || restoreContext) {
                    clearPendingRestoreTimer();
                    restoreContext?.();
                }
                const resolvedVirt = resolveVirtualTriggerTab(tab);
                const isVirtTarget = Boolean(resolvedVirt || isVirtualNode(tree.nodeOf(tab)));
                rawTriggerWasVirtual = isVirtTarget;
                rawTriggerVirtualTab = resolvedVirt;
                const forceBranch = branch || isVirtTarget;
                const prepared = forceBranch
                    ? (prepareBranch(tab, true) || prepareSingle(tab))
                    : prepareSingle(tab);
                if (!prepared) {
                    rawTriggerWasVirtual = false;
                    rawTriggerVirtualTab = null;
                    return;
                }
                try {
                    menu.openPopupAtScreen(screenX, screenY, true);
                } finally {
                    if (menu.state === "closed") {
                        rawTriggerWasVirtual = false;
                        rawTriggerVirtualTab = null;
                        clearPendingRestoreTimer();
                        clearDepositContextBranch();
                        restoreContext?.();
                    }
                }
            },
            destroy() {
                menu.removeEventListener("popupshowing", prepareCollapsedBranch, true);
                menu.removeEventListener("popupshowing", onShowing);
                menu.removeEventListener("command", onMenuCommand, true);
                menu.removeEventListener("popuphidden", onHidden);
                rawTriggerWasVirtual = false;
                rawTriggerVirtualTab = null;
                lastCommandTarget = null;
                clearPendingRestoreTimer();
                clearDepositContextBranch();
                restoreSyncPatch();
                restoreContext?.();
                separatorAbove.remove();
                separatorBelow.remove();
                submenu.remove();
            },
        };
    }

    const TOAST_ID = "tt-toast";
    const TOAST_FADE_MS = 200;
    const TOAST_DEFAULT_DURATION_MS = 2600;
    const TOAST_ICONS = {
        error: ["#f87171", "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 8v4m0 4h.01"],
        cancel: ["#fb923c", "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9l6 6m0-6-6 6"],
        warn: ["#facc15", "M10 2h4m-2 12 3-3m5 3a8 8 0 1 1-16 0 8 8 0 0 1 16 0"],
        loading: ["#38bdf8", "M21 12a9 9 0 1 1-6.219-8.56"],
        success: ["#4ade80", "M20 6 9 17l-5-5"],
    };
    const TOAST_CSS = `
:host { all: initial; position: fixed; z-index: 2147483647; pointer-events: none; }
div { display: flex; align-items: flex-start; gap: 6px; box-sizing: border-box;
      max-width: min(var(--tt-toast-width), 480px); padding: 6px 10px; border-radius: 6px;
      background: #3a3a3a; color: #f0f0f0; font: 12px/1.38 system-ui; overflow-wrap: anywhere;
      white-space: pre-line; transition: opacity 0.2s ease-in-out; }
svg { display: block; flex-shrink: 0; }
svg.spinning { animation: tt-toast-spin 1s linear infinite; }
@keyframes tt-toast-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
.text { min-width: 0; }
`.trim();

    function createToastSvg(iconType) {
        const [color, pathData] = TOAST_ICONS[iconType] || TOAST_ICONS.cancel;
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "14");
        svg.setAttribute("height", "14");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", color);
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        if (iconType === "loading") {
            svg.classList.add("spinning");
        }
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", pathData);
        svg.appendChild(path);
        return svg;
    }

    function createNoticeToast() {
        let host = null;
        let box = null;
        let iconEl = null;
        let textEl = null;
        let hideTimer = null;
        let removeTimer = null;
        let rafId = 0;

        const clearTimers = () => {
            if (hideTimer !== null) {
                clearTimeout(hideTimer);
                hideTimer = null;
            }
            if (removeTimer !== null) {
                clearTimeout(removeTimer);
                removeTimer = null;
            }
        };

        const stopPositionSync = () => {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        };

        const syncPosition = () => {
            if (!host || !host.isConnected) return false;
            const targetBrowser = gBrowser?.selectedBrowser;
            if (!targetBrowser?.getBoundingClientRect) {
                host.style.visibility = "hidden";
                return true;
            }
            const bounds = targetBrowser.getBoundingClientRect();
            const zoom = targetBrowser.browsingContext?.fullZoom || 1;
            host.style.visibility = bounds.width > 0 && bounds.height > 0 ? "visible" : "hidden";
            host.style.right = `${window.innerWidth - bounds.right}px`;
            host.style.bottom = `${window.innerHeight - bounds.bottom}px`;
            host.style.transformOrigin = "bottom right";
            host.style.transform = `scale(${zoom})`;
            host.style.setProperty("--tt-toast-width", `${bounds.width / zoom}px`);
            return true;
        };

        const schedulePositionSync = () => {
            stopPositionSync();
            const tick = () => {
                if (!syncPosition()) {
                    rafId = 0;
                    return;
                }
                rafId = requestAnimationFrame(tick);
            };
            rafId = requestAnimationFrame(tick);
        };

        const unmount = () => {
            stopPositionSync();
            document.getElementById(TOAST_ID)?.remove();
            host?.remove();
            host = null;
            box = null;
            iconEl = null;
            textEl = null;
        };

        const ensureMounted = () => {
            const existing = document.getElementById(TOAST_ID);
            if (existing && existing !== host) existing.remove();
            if (host && host.isConnected && box && iconEl && textEl) return false;

            unmount();
            host = document.createElementNS(HTML_NS, "div");
            host.id = TOAST_ID;
            const shadowRoot = host.attachShadow({ mode: "closed" });
            const style = document.createElementNS(HTML_NS, "style");
            style.textContent = TOAST_CSS;

            box = document.createElementNS(HTML_NS, "div");
            box.setAttribute("role", "status");
            box.setAttribute("aria-live", "polite");
            box.style.opacity = "0";

            iconEl = document.createElementNS(HTML_NS, "span");
            iconEl.className = "icon";
            textEl = document.createElementNS(HTML_NS, "span");
            textEl.className = "text";

            box.append(iconEl, textEl);
            shadowRoot.append(style, box);
            document.documentElement.append(host);
            return true;
        };

        const hide = () => {
            clearTimers();
            if (!box || !host?.isConnected) return;
            box.style.opacity = "0";
            removeTimer = setTimeout(() => {
                removeTimer = null;
                unmount();
            }, TOAST_FADE_MS);
        };

        const show = (message, { icon = "cancel", duration = TOAST_DEFAULT_DURATION_MS } = {}) => {
            const text = String(message ?? "").trim();
            if (!text || !document.documentElement) return;
            clearTimers();
            const newlyMounted = ensureMounted();
            iconEl.replaceChildren(createToastSvg(icon));
            textEl.textContent = text;
            syncPosition();
            schedulePositionSync();
            if (newlyMounted) {
                box.style.opacity = "0";
                void box.offsetWidth;
            }
            box.style.opacity = "1";
            if (duration > 0) {
                hideTimer = setTimeout(() => {
                    hideTimer = null;
                    hide();
                }, duration);
            }
        };

        const destroy = () => {
            clearTimers();
            unmount();
        };

        return { show, hide, destroy };
    }

    function createShortcuts(ctrl) {
        const tree = ctrl.tree;
        const shortcutUtils = C.SHORTCUTS;
        const actionHandlers = {
            nest: (nodes) => ctrl.nestNodesUnderSiblingAbove(nodes),
            moveOut: (nodes) => ctrl.moveNodesOut(nodes),
            parent: (node) => ctrl.selectParentNode(node),
            toggle: (nodes) => {
                const list = Array.isArray(nodes) ? nodes : [nodes];
                const targets = [];
                const seen = new Set();
                for (const node of list) {
                    const target = node.hasAttribute(ATTR.hasChildren) ? node : tree.parentOf(node);
                    if (target && !seen.has(target)) {
                        seen.add(target);
                        targets.push(target);
                    }
                }
                if (targets.length) {
                    ctrl.toggleCollapsedNodes(targets);
                } else {
                    ctrl.notifyInvalid?.({ code: "noChildTabs" });
                }
            },
            tabBack: () => ctrl.goBackSelectedTab?.(),
            tabForward: () => ctrl.goForwardSelectedTab?.(),
            navigator: () => ctrl.toggleNavigatorFromShortcut?.(),
        };
        const globalActions = new Set(["tabBack", "tabForward", "navigator"]);
        const batchActions = new Set(["nest", "moveOut", "toggle"]);

        const commandset = document.createXULElement("commandset");
        commandset.id = "tt-commandset";
        const keyset = document.createXULElement("keyset");
        keyset.id = "tt-keyset";

        let paused = false;
        let destroyed = false;

        const mount = () => {
            document.getElementById("tt-keyset")?.remove();
            document.getElementById("tt-commandset")?.remove();
            if (!destroyed && !paused && keyset.childElementCount > 0) {
                document.documentElement.append(commandset, keyset);
            }
        };

        const refresh = () => {
            if (destroyed) {
                return;
            }
            commandset.replaceChildren();
            keyset.replaceChildren();
            for (const def of shortcutUtils?.DEFS || []) {
                const run = actionHandlers[def.actionId];
                if (!run) {
                    continue;
                }
                const spec = shortcutUtils.readPref(Services, def);
                if (!spec) {
                    continue;
                }
                const attrs = shortcutUtils.toXulAttrs(spec);
                if (!attrs) {
                    continue;
                }

                const command = document.createXULElement("command");
                command.id = `tt-cmd-${def.actionId}`;
                command.addEventListener("command", () => {
                    if (paused || destroyed) {
                        return;
                    }
                    if (globalActions.has(def.actionId)) {
                        run();
                        return;
                    }
                    if (batchActions.has(def.actionId)) {
                        const rawTabs =
                            Array.isArray(gBrowser.selectedTabs) && gBrowser.selectedTabs.length > 1
                                ? gBrowser.selectedTabs
                                : gBrowser.selectedTab
                                  ? [gBrowser.selectedTab]
                                  : [];
                        const nodes = [
                            ...new Set(
                                rawTabs
                                    .filter((t) => t && !t.closing)
                                    .map((t) => tree.nodeOf(t))
                                    .filter((n) => n && tree.isNode(n))
                            ),
                        ];
                        if (nodes.length) {
                            run(nodes);
                        } else if (rawTabs.length || gBrowser.selectedTab) {
                            ctrl.notifyInvalid?.({ code: "pinnedCannotNest" });
                        }
                        return;
                    }
                    const selected = gBrowser.selectedTab;
                    const node = selected ? tree.nodeOf(selected) : null;
                    if (node && tree.isNode(node)) {
                        run(node);
                    } else if (selected) {
                        ctrl.notifyInvalid?.({ code: "pinnedCannotNest" });
                    }
                });
                commandset.append(command);

                const key = document.createXULElement("key");
                key.id = `tt-key-${def.actionId}`;
                if (attrs.keycode) {
                    key.setAttribute("keycode", attrs.keycode);
                } else if (attrs.key) {
                    key.setAttribute("key", attrs.key);
                }
                if (attrs.modifiers) {
                    key.setAttribute("modifiers", attrs.modifiers);
                }
                key.setAttribute("command", command.id);
                keyset.append(key);
            }
            mount();
        };

        const setPaused = (nextPaused) => {
            const flag = Boolean(nextPaused);
            if (paused === flag || destroyed) {
                return;
            }
            paused = flag;
            for (const key of keyset.children) {
                key.toggleAttribute("disabled", paused);
            }
            mount();
        };

        refresh();
        return {
            refresh,
            setPaused,
            destroy() {
                destroyed = true;
                paused = false;
                keyset.remove();
                commandset.remove();
                commandset.replaceChildren();
                keyset.replaceChildren();
            },
        };
    }


    const SETTINGS_BASE = `chrome://sine/content/${MOD_ID}/settings.html`;
    const SETTINGS_ICON_URI =
        "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23faad14%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M21%2012h-8%22%2F%3E%3Cpath%20d%3D%22M21%206H8%22%2F%3E%3Cpath%20d%3D%22M21%2018h-8%22%2F%3E%3Cpath%20d%3D%22M3%206v4c0%201.1.9%202%202%202h3%22%2F%3E%3Cpath%20d%3D%22M3%2010v6c0%201.1.9%202%202%202h3%22%2F%3E%3C%2Fsvg%3E";
    let openingSettings = false;
    let openingSettingsPromise = null;
    let pendingSettingsRoute = "";
    let faviconTimer = 0;

    function stripUrlFragment(spec) {
        return String(spec || "").split(/[?#]/)[0];
    }

    function resolveTargetRoute(targetSectionId = "") {
        return String(targetSectionId || "").trim().replace(/^#\/?/, "");
    }

    function getBrowserWindows() {
        const list = [];
        try {
            const winEnum = Services.wm?.getEnumerator?.("navigator:browser");
            while (winEnum?.hasMoreElements?.()) {
                const win = winEnum.getNext();
                if (win && !win.closed && win.gBrowser) {
                    list.push(win);
                }
            }
        } catch (_) {}
        if (!list.includes(window) && !window.closed && window.gBrowser) {
            list.unshift(window);
        }
        return list;
    }

    function findExistingSettingsEntry(excludeBrowser = null) {
        for (const win of getBrowserWindows()) {
            const tabs = win.gBrowser?.tabs || [];
            for (const tab of tabs) {
                if (!tab || tab.closing) continue;
                const browser = tab.linkedBrowser;
                if (!browser || browser === excludeBrowser) continue;
                let matches = stripUrlFragment(browser.currentURI?.spec) === SETTINGS_BASE;
                if (!matches) {
                    try {
                        matches = stripUrlFragment(browser.contentWindow?.location?.href) === SETTINGS_BASE;
                    } catch (_) {}
                }
                if (matches) {
                    return { win, tab };
                }
            }
        }
        return null;
    }

    function resolveSettingsHostBgHex(targetWin = window) {
        let mode = "auto";
        try {
            const raw = String(Services?.prefs?.getStringPref?.("sine.tabs-tree.themeType", "auto") || "auto")
                .trim()
                .toLowerCase();
            if (raw === "dark" || raw === "light") mode = raw;
        } catch (_) {}
        const isDark =
            mode === "dark" ||
            (mode !== "light" && Boolean(targetWin?.matchMedia?.("(prefers-color-scheme: dark)")?.matches));
        return isDark ? "#2a2a2a" : "#f5f5f5";
    }

    function applySettingsTabIcon(tab, targetWin = window) {
        if (!tab) return;
        const gb = targetWin?.gBrowser;
        try {
            tab.zenStaticIcon = SETTINGS_ICON_URI;
            tab.setAttribute?.("zen-static-icon", SETTINGS_ICON_URI);
            try {
                (targetWin?.SessionStore || SessionStore)?.setCustomTabValue?.(tab, "zenStaticIcon", SETTINGS_ICON_URI);
            } catch (_) {}
            gb?.setIcon?.(tab, SETTINGS_ICON_URI);
            tab.setAttribute?.("image", SETTINGS_ICON_URI);
            if (tab.linkedBrowser) {
                tab.linkedBrowser.mIconURL = SETTINGS_ICON_URI;
                if (tab.linkedBrowser.style) {
                    tab.linkedBrowser.style.backgroundColor = resolveSettingsHostBgHex(targetWin);
                }
            }
            const iconImg = tab.iconImage || tab.querySelector?.(".tab-icon-image");
            if (iconImg && iconImg.getAttribute("src") !== SETTINGS_ICON_URI) {
                iconImg.removeAttribute("src");
                iconImg.setAttribute("src", SETTINGS_ICON_URI);
            }
            gb?._tabAttrModified?.(tab, ["image", "zen-static-icon"]);
        } catch (_) {}
    }

    async function waitForStandaloneSettingsReady(tab, targetWin, route = "") {
        const deadline = (targetWin.performance?.now?.() ?? Date.now()) + 5000;
        const now = () => targetWin.performance?.now?.() ?? Date.now();
        while (!targetWin.closed && !tab.closing && now() < deadline) {
            try {
                const docWin = tab.linkedBrowser?.contentWindow;
                const app = docWin?.__tabsTreeSettingsApp;
                if (app && docWin?.document?.querySelector?.("#tt-main-content .settings-split-wrapper")) {
                    if (route) {
                        app.setRoute?.(route);
                    }
                    applySettingsTabIcon(tab, targetWin);
                    return tab;
                }
            } catch (_) {}
            await new Promise((resolve) => (targetWin.setTimeout || setTimeout)(resolve, 40));
        }
        return tab;
    }

    async function focusSettingsEntry(entry, route = "") {
        if (!entry?.win || !entry?.tab || entry.win.closed || entry.tab.closing) return null;
        const targetWin = entry.win;
        const gb = targetWin.gBrowser;
        if (!gb) return null;
        if (typeof targetWin.gTabsTree?.focusTab === "function") {
            await targetWin.gTabsTree.focusTab(entry.tab);
        } else {
            gb.selectedTab = entry.tab;
        }
        applySettingsTabIcon(entry.tab, targetWin);
        if (route) {
            try {
                const docWin = entry.tab.linkedBrowser?.contentWindow;
                if (docWin?.__tabsTreeSettingsApp?.setRoute) {
                    docWin.__tabsTreeSettingsApp.setRoute(route);
                } else if (docWin?.location) {
                    docWin.location.hash = `#/${route}`;
                }
            } catch (_) {}
        }
        targetWin.focus?.();
        return waitForStandaloneSettingsReady(entry.tab, targetWin, route);
    }

    async function openModSettings({ targetSectionId = "" } = {}) {
        if (window.closed || !gBrowser) {
            return null;
        }
        const requestedRoute = resolveTargetRoute(targetSectionId);
        if (openingSettings) {
            if (requestedRoute) {
                pendingSettingsRoute = requestedRoute;
            }
            return openingSettingsPromise;
        }
        openingSettings = true;
        pendingSettingsRoute = "";
        openingSettingsPromise = (async () => {
            try {
                const route = requestedRoute;
                const existing = findExistingSettingsEntry();
                if (existing) {
                    let ready = await focusSettingsEntry(existing, route);
                    if (pendingSettingsRoute && pendingSettingsRoute !== route) {
                        const followRoute = pendingSettingsRoute;
                        pendingSettingsRoute = "";
                        ready = await focusSettingsEntry(existing, followRoute);
                    }
                    return ready;
                }
                const targetUrl = route ? `${SETTINGS_BASE}#/${route}` : SETTINGS_BASE;
                const tab = gBrowser.addTrustedTab(targetUrl, { inBackground: false });
                if (!tab) {
                    return null;
                }
                gBrowser.selectedTab = tab;
                applySettingsTabIcon(tab, window);
                if (faviconTimer) {
                    (window.clearTimeout || clearTimeout)(faviconTimer);
                }
                faviconTimer = (window.setTimeout || setTimeout)(() => {
                    faviconTimer = 0;
                    if (!window.closed && tab?.isConnected && !tab.closing) {
                        applySettingsTabIcon(tab, window);
                    }
                }, 80);
                window.focus?.();
                let ready = await waitForStandaloneSettingsReady(tab, window, route);
                if (pendingSettingsRoute && pendingSettingsRoute !== route && !window.closed && tab.isConnected && !tab.closing) {
                    const followRoute = pendingSettingsRoute;
                    pendingSettingsRoute = "";
                    ready = await focusSettingsEntry({ win: window, tab }, followRoute);
                }
                return ready;
            } finally {
                openingSettings = false;
                openingSettingsPromise = null;
                pendingSettingsRoute = "";
            }
        })();
        return openingSettingsPromise;
    }

        return {
            createTreeMenu,
            createShortcuts,
            createNoticeToast,
            openModSettings,
            applySettingsTabIcon,
            findExistingSettingsEntry,
        };
    };
})();
