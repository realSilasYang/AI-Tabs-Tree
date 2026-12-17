/**
 * Tabs_Tree 持久化与跨窗口同步存储 (Store)：SessionStore 状态读写与副本识别
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const {
            C,
            document,
            SessionStore,
            window = globalThis.window,
            gBrowser = globalThis.gBrowser,
            Services = globalThis.Services,
        } = deps;
        const {
            ATTR,
            STORE_KEY,
            TAB_DEPOSIT_TREE_KEY,
            TAB_DEPOSIT_SOURCE_GROUP_KEY,
            VIRTUAL_GROUP_ICON,
            isTabStripSafeIcon,
        } = C;

    // =========================================================================
    // 【模块 3：持久化与跨窗口同步 (Store)】
    // =========================================================================

    class Store {
        #saved = new WeakMap();
        #savedTd = new WeakMap();
        #restoredAncestors = new WeakMap();
        #restoredWaiting = new WeakMap();
        #duplicateClones = new WeakMap();
        #onRemoteChange;
        #getAncestors;
        #onVirtualRestore;
        #getVirtualMeta;
        #getWaitingTargets;
        #getAiNamedTitle;
        #onAiNamedRestore;

        constructor(
            onRemoteChange,
            getAncestors = null,
            onVirtualRestore = null,
            getVirtualMeta = null,
            getWaitingTargets = null,
            getAiNamedTitle = null,
            onAiNamedRestore = null
        ) {
            this.#onRemoteChange = onRemoteChange;
            this.#getAncestors = getAncestors;
            this.#onVirtualRestore = onVirtualRestore;
            this.#getVirtualMeta = getVirtualMeta;
            this.#getWaitingTargets = getWaitingTargets;
            this.#getAiNamedTitle = getAiNamedTitle;
            this.#onAiNamedRestore = onAiNamedRestore;
        }

        consumeDuplicateClone(tab) {
            const info = this.#duplicateClones.get(tab) ?? null;
            this.#duplicateClones.delete(tab);
            return info;
        }

        ancestorsOf(tab) {
            return this.#restoredAncestors.get(tab) ?? [];
        }

        waitingOf(tab) {
            return this.#restoredWaiting.get(tab) ?? [];
        }

        #normalizeIdList(list, excludeId = null) {
            if (!Array.isArray(list) || !list.length) {
                return [];
            }
            return [
                ...new Set(
                    list.filter((a) => typeof a === "string" && a.length > 0 && a !== excludeId)
                ),
            ];
        }

        /** 若目标 ID 仍挂在正播放关闭退场动画的旧标签上，提前剥离其 DOM ID 以免阻塞立即恢复。 */
        #reclaimClosingDomId(doc, id, ownerTab) {
            const existing = id ? doc?.getElementById?.(id) : null;
            if (existing && existing !== ownerTab && existing.closing) {
                existing.removeAttribute?.("id");
                if (existing.id) {
                    existing.id = "";
                }
                return null;
            }
            return existing;
        }

        /** 序列化单个标签页的树状态（无任何树关系、非折叠且非虚拟父页时直接返回空串以跳过写盘）。 */
        stateOf(tab) {
            const parent = tab.getAttribute(ATTR.parent);
            const collapsed = tab.hasAttribute(ATTR.collapsed);
            const splitGroup = tab.group?.hasAttribute?.("split-view-group") ? tab.group : null;
            const isParent =
                tab.hasAttribute(ATTR.hasChildren) ||
                Boolean(splitGroup?.hasAttribute?.(ATTR.hasChildren));
            const virtual = tab.hasAttribute(ATTR.virtualGroup);
            const inGroup = !!tab.group;
            const liveWaiting = this.#getWaitingTargets?.(tab);
            const waiting = this.#normalizeIdList(
                Array.isArray(liveWaiting) && liveWaiting.length
                    ? liveWaiting
                    : this.#restoredWaiting.get(tab),
                parent
            );
            const aiNamedTitle = !virtual ? (this.#getAiNamedTitle?.(tab) || "") : "";
            const customTreeColor = tab.getAttribute(ATTR.customTreeColor) || "";
            if (!parent && !collapsed && !isParent && !virtual && !inGroup && !waiting.length && !aiNamedTitle && !customTreeColor) {
                return "";
            }
            const virtualOpener = virtual ? (tab.getAttribute(ATTR.virtualOpener) || null) : null;
            const virtualSourceKey = virtual ? (tab.getAttribute(ATTR.virtualSourceKey) || null) : null;
            const virtualGroupColor = virtual ? (tab.getAttribute(ATTR.virtualGroupColor) || null) : null;
            // 仅在存在直接父节点或隶属分屏组时回溯祖先链，避免对大量顶层平铺标签执行无谓查树与 Set 分配
            const ancestors = parent || inGroup ? (this.#getAncestors?.(tab) ?? []) : [];
            const id =
                tab.id && (parent || collapsed || isParent || virtual || waiting.length > 0 || Boolean(aiNamedTitle) || Boolean(customTreeColor))
                    ? tab.id
                    : null;
            if (
                !id &&
                !parent &&
                !collapsed &&
                !virtual &&
                ancestors.length <= 1 &&
                !waiting.length &&
                !aiNamedTitle &&
                !customTreeColor
            ) {
                return "";
            }
            const payload = { id, parent: parent || null, collapsed };
            if (customTreeColor) {
                payload.customTreeColor = customTreeColor;
            }
            if (aiNamedTitle) {
                payload.aiNamedTitle = aiNamedTitle;
            }
            if (waiting.length) {
                payload.waiting = waiting;
            }
            if (ancestors.length > 1) {
                payload.ancestors = ancestors;
            }
            if (virtual) {
                payload.virtual = true;
                const vMeta = this.#getVirtualMeta?.(tab) ?? null;
                const virtualTitle =
                    vMeta?.groupTitle || tab.zenStaticLabel || tab.getAttribute("label") || "";
                if (virtualTitle) {
                    payload.virtualTitle = virtualTitle;
                }
                if (vMeta?.customTitle) {
                    payload.virtualCustomTitle = vMeta.customTitle;
                }
                if (vMeta?.sourceTitle) {
                    payload.virtualSourceTitle = vMeta.sourceTitle;
                }
                if (vMeta?.sourceUrl) {
                    payload.virtualUrl = vMeta.sourceUrl;
                }
                if (virtualOpener) {
                    payload.virtualOpener = virtualOpener;
                }
                if (virtualSourceKey) {
                    payload.virtualSourceKey = virtualSourceKey;
                }
                if (vMeta?.groupName) {
                    payload.virtualGroupName = vMeta.groupName;
                }
                const effectiveGroupColor =
                    virtualGroupColor || vMeta?.groupColor || vMeta?.renderedFolderColor || "";
                if (effectiveGroupColor) {
                    payload.virtualGroupColor = effectiveGroupColor;
                }
                if (
                    vMeta?.customIcon &&
                    typeof vMeta.customIcon === "string" &&
                    vMeta.customIcon.length <= 65536
                ) {
                    payload.virtualCustomIcon = vMeta.customIcon;
                    if (
                        !/^data:image\//i.test(vMeta.customIcon) &&
                        typeof vMeta.pageIcon === "string" &&
                        /^data:image\//i.test(vMeta.pageIcon) &&
                        vMeta.pageIcon.length <= 65536
                    ) {
                        payload.virtualCustomPageIcon = vMeta.pageIcon;
                    }
                }
                if (
                    vMeta?.tabIcon &&
                    (isTabStripSafeIcon(vMeta.tabIcon) ||
                        (vMeta.customIcon && /^data:image\/svg\+xml/i.test(vMeta.tabIcon))) &&
                    vMeta.tabIcon !== VIRTUAL_GROUP_ICON &&
                    vMeta.tabIcon.length <= 65536
                ) {
                    payload.virtualIcon = vMeta.tabIcon;
                }
            }
            return JSON.stringify(payload);
        }

        sessionValueOf(tab) {
            return SessionStore.getCustomTabValue(tab, STORE_KEY) || "";
        }

        rawSessionValueOf(tab) {
            return (
                this.sessionValueOf(tab) ||
                SessionStore.getCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY) ||
                ""
            );
        }

        hasSaved(tab) {
            return this.#saved.has(tab);
        }

        savedValue(tab) {
            return this.#saved.get(tab) ?? "";
        }

        #applyState(tab, value) {
            let state = {};
            try {
                state = value ? JSON.parse(value) : {};
            } catch (_) {}
            const prevId = tab.id;
            const existingOriginal = this.#reclaimClosingDomId(document, state.id, tab);
            const isLiveDuplicate = Boolean(
                existingOriginal && existingOriginal !== tab && !existingOriginal.closing
            );
            // ZenWindowSync 在 TabOpen 阶段会先赋新 ID；只要当前窗口尚无存活的同 ID 原标签（非复制标签页）就还原之
            if (state.id && prevId !== state.id && !existingOriginal) {
                const mirrors = prevId ? [...this.#mirrorsOf(tab)] : [];
                tab.id = state.id;
                for (const mirror of mirrors) {
                    if (!this.#reclaimClosingDomId(mirror.ownerDocument, state.id, mirror)) {
                        mirror.id = state.id;
                    }
                }
            }
            if (isLiveDuplicate) {
                this.#duplicateClones.set(tab, {
                    existing: existingOriginal,
                    wasVirtual: !!state.virtual,
                });
                if (state.virtual) {
                    tab.removeAttribute(ATTR.parent);
                    tab.removeAttribute(ATTR.collapsed);
                    tab.removeAttribute(ATTR.virtualGroup);
                    tab.removeAttribute(ATTR.virtualOpener);
                    tab.removeAttribute(ATTR.virtualSourceKey);
                    tab.removeAttribute(ATTR.virtualGroupColor);
                    tab.removeAttribute(ATTR.customTreeColor);
                    tab.removeAttribute(ATTR.virtualFallbackIcon);
                    this.#restoredAncestors.delete(tab);
                    this.#restoredWaiting.delete(tab);
                    try {
                        SessionStore.deleteCustomTabValue(tab, STORE_KEY);
                        SessionStore.deleteCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY);
                        this.#savedTd.set(tab, "");
                    } catch (_) {}
                    return;
                }
            } else {
                this.#duplicateClones.delete(tab);
            }
            if (state.parent) {
                tab.setAttribute(ATTR.parent, state.parent);
            } else {
                tab.removeAttribute(ATTR.parent);
            }
            const waiting = isLiveDuplicate
                ? []
                : this.#normalizeIdList(state.waiting, state.parent);
            if (waiting.length) {
                this.#restoredWaiting.set(tab, waiting);
            } else {
                this.#restoredWaiting.delete(tab);
            }
            const ancestors = this.#normalizeIdList([
                ...waiting,
                state.parent,
                ...(Array.isArray(state.ancestors) ? state.ancestors : []),
            ]);
            if (ancestors.length) {
                this.#restoredAncestors.set(tab, ancestors);
            } else {
                this.#restoredAncestors.delete(tab);
            }
            tab.toggleAttribute(ATTR.collapsed, !isLiveDuplicate && !!state.collapsed);
            if (state.virtual) {
                tab.setAttribute(ATTR.virtualGroup, "");
                if (state.virtualOpener) {
                    tab.setAttribute(ATTR.virtualOpener, state.virtualOpener);
                } else {
                    tab.removeAttribute(ATTR.virtualOpener);
                }
                if (state.virtualSourceKey) {
                    tab.setAttribute(ATTR.virtualSourceKey, state.virtualSourceKey);
                } else {
                    tab.removeAttribute(ATTR.virtualSourceKey);
                }
                if (state.virtualGroupColor) {
                    tab.setAttribute(ATTR.virtualGroupColor, state.virtualGroupColor);
                } else {
                    tab.removeAttribute(ATTR.virtualGroupColor);
                }
                this.#onVirtualRestore?.(tab, state);
            } else {
                tab.removeAttribute(ATTR.virtualGroup);
                tab.removeAttribute(ATTR.virtualOpener);
                tab.removeAttribute(ATTR.virtualSourceKey);
                tab.removeAttribute(ATTR.virtualGroupColor);
                if (!isLiveDuplicate && state.aiNamedTitle) {
                    this.#onAiNamedRestore?.(tab, String(state.aiNamedTitle));
                }
            }
            if (!isLiveDuplicate && state.customTreeColor) {
                tab.setAttribute(ATTR.customTreeColor, String(state.customTreeColor));
            } else {
                tab.removeAttribute(ATTR.customTreeColor);
            }
        }

        restore(tab) {
            const value = this.rawSessionValueOf(tab);
            this.#applyState(tab, value);
            const effectiveValue =
                this.sessionValueOf(tab) ||
                (value && !this.#duplicateClones.get(tab)?.wasVirtual ? value : "");
            this.#saved.set(tab, effectiveValue);
            this.#syncSessionKeys(tab, effectiveValue);
            return !!effectiveValue;
        }

        /** 在 SessionStore.#onTabClose 采集 extData 前补写仍被已关闭子标签引用的 ID 或尚未刷盘的树状态。 */
        syncBeforeClose(tab, keepIdFallback = false) {
            let value = this.stateOf(tab);
            if (!value && keepIdFallback && tab?.id) {
                value = JSON.stringify({ id: tab.id, parent: null, collapsed: false });
            }
            if (!value) {
                return;
            }
            const prevStoreVal = this.sessionValueOf(tab);
            const prevTdVal = SessionStore.getCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY) || "";
            if (prevStoreVal === value && prevTdVal === value) {
                this.#saved.set(tab, value);
                this.#savedTd.set(tab, value);
                return;
            }
            this.#saved.set(tab, value);
            this.#savedTd.set(tab, value);
            if (prevStoreVal !== value) {
                SessionStore.setCustomTabValue(tab, STORE_KEY, value);
            }
            if (prevTdVal !== value) {
                SessionStore.setCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY, value);
            }
        }

        /** 将所有发生变化的状态批量写入 SessionStore，并仅在存在其他启用窗体时执行跨窗镜像同步。 */
        persistAll() {
            let mirrorPresence;
            const hasMirrors = () => (mirrorPresence ??= this.#hasMirrorWindows());
            const storedTabs = window?.gZenWorkspaces?.allStoredTabs;
            const allTabs =
                Array.isArray(storedTabs) && storedTabs.length
                    ? new Set([...(gBrowser.tabs || []), ...storedTabs])
                    : gBrowser.tabs || [];
            for (const tab of allTabs) {
                if (tab && (typeof gBrowser?.isTab !== "function" || gBrowser.isTab(tab))) {
                    this.#persist(tab, hasMirrors);
                }
            }
        }

        #hasMirrorWindows() {
            for (const win of Services.wm.getEnumerator("navigator:browser")) {
                if (win !== window && !win.closed && win.gTabsTree) {
                    return true;
                }
            }
            return false;
        }

        #syncSessionKeys(tab, value) {
            if (!tab || tab.closing) {
                return;
            }
            try {
                if (value) {
                    if (this.sessionValueOf(tab) !== value) {
                        SessionStore.setCustomTabValue(tab, STORE_KEY, value);
                    }
                    if ((SessionStore.getCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY) || "") !== value) {
                        SessionStore.setCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY, value);
                    }
                    this.#savedTd.set(tab, value);
                } else {
                    SessionStore.deleteCustomTabValue(tab, STORE_KEY);
                    SessionStore.deleteCustomTabValue(tab, TAB_DEPOSIT_TREE_KEY);
                    SessionStore.deleteCustomTabValue(tab, TAB_DEPOSIT_SOURCE_GROUP_KEY);
                    this.#savedTd.set(tab, "");
                }
            } catch (_) {}
        }

        #persist(tab, hasMirrors = null) {
            const value = this.stateOf(tab);
            const prev = this.#saved.get(tab);
            const tdSynced = this.#savedTd.has(tab) && this.#savedTd.get(tab) === value;
            if (prev === value) {
                if (!tdSynced && !tab.closing && value) {
                    this.#syncSessionKeys(tab, value);
                }
                return;
            }
            this.#saved.set(tab, value);
            if (!value) {
                this.#restoredAncestors.delete(tab);
                this.#restoredWaiting.delete(tab);
            } else {
                const parent = tab.getAttribute(ATTR.parent);
                const liveWaiting = this.#normalizeIdList(this.#getWaitingTargets?.(tab), parent);
                if (liveWaiting.length) {
                    this.#restoredWaiting.set(tab, liveWaiting);
                } else {
                    this.#restoredWaiting.delete(tab);
                }
                const nextAncestors = this.#normalizeIdList([
                    ...liveWaiting,
                    parent,
                    ...(parent || tab.group ? (this.#getAncestors?.(tab) ?? []) : []),
                ]);
                if (nextAncestors.length) {
                    this.#restoredAncestors.set(tab, nextAncestors);
                } else {
                    this.#restoredAncestors.delete(tab);
                }
            }
            if (tab.closing || (!value && !prev)) {
                if (!value) {
                    this.#savedTd.set(tab, "");
                }
                return;
            }
            this.#syncSessionKeys(tab, value);
            if (tab.id && (!hasMirrors || hasMirrors())) {
                for (const mirror of this.#mirrorsOf(tab)) {
                    mirror.ownerDocument.defaultView.gTabsTree.receiveState(mirror, value);
                }
            }
        }

        pull(tab) {
            for (const mirror of this.#mirrorsOf(tab)) {
                const remoteValue = mirror.ownerDocument.defaultView.gTabsTree.stateOf(mirror);
                if (!remoteValue && this.rawSessionValueOf(tab)) {
                    return;
                }
                this.#applyState(tab, remoteValue);
                this.#saved.set(tab, remoteValue);
                this.#syncSessionKeys(tab, remoteValue);
                return;
            }
        }

        receive(tab, value) {
            const changed = this.stateOf(tab) !== value;
            if (changed) {
                this.#applyState(tab, value);
            }
            this.#saved.set(tab, value);
            this.#syncSessionKeys(tab, value);
            if (changed) {
                this.#onRemoteChange();
            }
        }

        clearTabState(tab) {
            if (!tab) {
                return;
            }
            this.#restoredAncestors.delete(tab);
            this.#restoredWaiting.delete(tab);
            this.#duplicateClones.delete(tab);
            this.#saved.set(tab, "");
            this.#syncSessionKeys(tab, "");
            if (tab.id && this.#hasMirrorWindows()) {
                for (const mirror of this.#mirrorsOf(tab)) {
                    mirror.ownerDocument.defaultView.gTabsTree.receiveState(mirror, "");
                }
            }
        }

        *#mirrorsOf(tab) {
            if (!tab.id) {
                return;
            }
            for (const win of Services.wm.getEnumerator("navigator:browser")) {
                if (win === window || !win.gTabsTree || win.closed) {
                    continue;
                }
                const mirror = win.document?.getElementById?.(tab.id);
                if (mirror && (typeof win.gBrowser?.isTab !== "function" || win.gBrowser.isTab(mirror))) {
                    yield mirror;
                }
            }
        }
    }


        return Store;
    };
})();
