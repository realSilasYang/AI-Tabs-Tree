/**
 * Tabs_Tree 持久化与跨窗口同步存储 (Store)：SessionStore 状态读写与副本识别
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, document, SessionStore } = deps;
        const { ATTR, STORE_KEY, VIRTUAL_GROUP_ICON, isTabStripSafeIcon } = C;

    // =========================================================================
    // 【模块 3：持久化与跨窗口同步 (Store)】
    // =========================================================================

    class Store {
        #saved = new WeakMap();
        #restoredAncestors = new WeakMap();
        #duplicateClones = new WeakMap();
        #onRemoteChange;
        #getAncestors;
        #onVirtualRestore;
        #getVirtualMeta;

        constructor(
            onRemoteChange,
            getAncestors = null,
            onVirtualRestore = null,
            getVirtualMeta = null
        ) {
            this.#onRemoteChange = onRemoteChange;
            this.#getAncestors = getAncestors;
            this.#onVirtualRestore = onVirtualRestore;
            this.#getVirtualMeta = getVirtualMeta;
        }

        consumeDuplicateClone(tab) {
            const info = this.#duplicateClones.get(tab) ?? null;
            this.#duplicateClones.delete(tab);
            return info;
        }

        ancestorsOf(tab) {
            return this.#restoredAncestors.get(tab) ?? [];
        }

        /** 序列化单个标签页的树状态（无任何树关系、非折叠且非虚拟父页时直接返回空串以跳过写盘）。 */
        stateOf(tab) {
            const parent = tab.getAttribute(ATTR.parent);
            const collapsed = tab.hasAttribute(ATTR.collapsed);
            const isParent = tab.hasAttribute(ATTR.hasChildren);
            const virtual = tab.hasAttribute(ATTR.virtualGroup);
            const inGroup = !!tab.group;
            if (!parent && !collapsed && !isParent && !virtual && !inGroup) {
                return "";
            }
            const virtualOpener = virtual ? (tab.getAttribute(ATTR.virtualOpener) || null) : null;
            // 仅在存在直接父节点或隶属分屏组时回溯祖先链，避免对大量顶层平铺标签执行无谓查树与 Set 分配
            const ancestors = parent || inGroup ? (this.#getAncestors?.(tab) ?? []) : [];
            const id = tab.id && (parent || collapsed || isParent || virtual) ? tab.id : null;
            if (!id && !parent && !collapsed && !virtual && ancestors.length <= 1) {
                return "";
            }
            const payload = { id, parent: parent || null, collapsed };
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
                if (
                    vMeta?.tabIcon &&
                    isTabStripSafeIcon(vMeta.tabIcon) &&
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
            const existingOriginal = state.id ? document.getElementById(state.id) : null;
            const isLiveDuplicate = Boolean(
                existingOriginal && existingOriginal !== tab && !existingOriginal.closing
            );
            // ZenWindowSync 在 TabOpen 阶段会先赋新 ID；只要旧 ID 在当前窗口尚未被占用（非复制标签页）就还原之
            if (state.id && prevId !== state.id && !existingOriginal) {
                const mirrors = prevId ? [...this.#mirrorsOf(tab)] : [];
                tab.id = state.id;
                for (const mirror of mirrors) {
                    if (!mirror.ownerDocument.getElementById(state.id)) {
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
                    tab.removeAttribute(ATTR.virtualFallbackIcon);
                    this.#restoredAncestors.delete(tab);
                    try {
                        SessionStore.deleteCustomTabValue(tab, STORE_KEY);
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
            const ancestors = Array.isArray(state.ancestors)
                ? [
                      ...new Set(
                          [state.parent, ...state.ancestors].filter(
                              (a) => typeof a === "string" && a.length > 0
                          )
                      ),
                  ]
                : state.parent
                  ? [state.parent]
                  : [];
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
                this.#onVirtualRestore?.(tab, state);
            } else {
                tab.removeAttribute(ATTR.virtualGroup);
                tab.removeAttribute(ATTR.virtualOpener);
            }
        }

        restore(tab) {
            const value = this.sessionValueOf(tab);
            this.#applyState(tab, value);
            this.#saved.set(tab, value);
            return !!value;
        }

        /** 在 SessionStore.#onTabClose 采集 extData 前补写仍被已关闭子标签引用的 ID 或尚未刷盘的树状态。 */
        syncBeforeClose(tab, keepIdFallback = false) {
            let value = this.stateOf(tab);
            if (!value && keepIdFallback && tab?.id) {
                value = JSON.stringify({ id: tab.id, parent: null, collapsed: false });
            }
            if (!value || this.sessionValueOf(tab) === value) {
                return;
            }
            this.#saved.set(tab, value);
            SessionStore.setCustomTabValue(tab, STORE_KEY, value);
        }

        /** 将所有发生变化的状态批量写入 SessionStore，并仅在存在其他启用窗体时执行跨窗镜像同步。 */
        persistAll() {
            let mirrorPresence;
            const hasMirrors = () => (mirrorPresence ??= this.#hasMirrorWindows());
            for (const tab of gBrowser.tabs) {
                this.#persist(tab, hasMirrors);
            }
        }

        #hasMirrorWindows() {
            for (const win of Services.wm.getEnumerator("navigator:browser")) {
                if (win !== window && !win.closed && win.gZenTreeTabs) {
                    return true;
                }
            }
            return false;
        }

        #persist(tab, hasMirrors = null) {
            const value = this.stateOf(tab);
            const prev = this.#saved.get(tab);
            if (prev === value) {
                return;
            }
            this.#saved.set(tab, value);
            if (tab.closing || (!value && !prev)) {
                return;
            }
            if (value) {
                SessionStore.setCustomTabValue(tab, STORE_KEY, value);
            } else {
                SessionStore.deleteCustomTabValue(tab, STORE_KEY);
            }
            if (tab.id && (!hasMirrors || hasMirrors())) {
                for (const mirror of this.#mirrorsOf(tab)) {
                    mirror.ownerDocument.defaultView.gZenTreeTabs.receiveState(mirror, value);
                }
            }
        }

        pull(tab) {
            for (const mirror of this.#mirrorsOf(tab)) {
                this.#applyState(
                    tab,
                    mirror.ownerDocument.defaultView.gZenTreeTabs.stateOf(mirror)
                );
                return;
            }
        }

        receive(tab, value) {
            if (this.stateOf(tab) !== value) {
                this.#applyState(tab, value);
                this.#onRemoteChange();
            }
        }

        *#mirrorsOf(tab) {
            if (!tab.id) {
                return;
            }
            for (const win of Services.wm.getEnumerator("navigator:browser")) {
                if (win === window || !win.gZenTreeTabs || win.closed) {
                    continue;
                }
                const mirror = win.document.getElementById(tab.id);
                if (mirror && win.gBrowser.isTab(mirror)) {
                    yield mirror;
                }
            }
        }
    }


        return Store;
    };
})();
