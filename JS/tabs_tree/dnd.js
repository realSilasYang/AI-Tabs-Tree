/**
 * Tabs_Tree 拖拽挂载子标签 (DragAndDrop)：插入线指示、自动展开悬停与子树落点计算
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, SCRIPT_NAME, patchMethod, document, gBrowser } = deps;
        const { ATTR, SECTION_CLASS, TAB_DROP_TYPE, INDENT_PX, CHILD_DROP_ZONE, DROP_LVL_STEP_PX, HOVER_EXPAND_DELAY_MS, MAX_DEPTH_WALK, getMaxTreeDepth, isSidebarExpanded } = C;

    // =========================================================================
    // 【模块 4：拖拽挂载子标签 (DragAndDrop)】 - 通过独立洋葱补丁机制分层挂钩
    // =========================================================================

    class DragAndDrop {
        #tree;
        #onDrop;
        #onHoverExpand;
        #onHoverRestore;
        #target = null;
        #hoverTarget = null;
        #hoverTimer = null;
        #hoverExpanded = new Set();
        #lastDroppedNodes = null;
        #boundaryState = null;
        #boundaryIntent = null;
        #dragging = false;
        intent = null;

        #onInvalidAction;
        #hoverNoticeTimer = null;
        #hoverNoticeReason = null;
        #hoverNoticeActive = false;

        constructor(tree, onDrop, onHoverExpand, onHoverRestore, onInvalidAction = null) {
            this.#tree = tree;
            this.#onDrop = onDrop;
            this.#onHoverExpand = onHoverExpand;
            this.#onHoverRestore = onHoverRestore;
            this.#onInvalidAction = onInvalidAction;
        }

        attach() {
            const dnd = gBrowser.tabContainer?.tabDragAndDrop;
            if (!dnd) {
                return () => {};
            }
            const self = this;
            const patches = [];

            if (typeof dnd.handle_dragover === "function") {
                patches.push(
                    patchMethod(dnd, "handle_dragover", (orig) => function (event) {
                        const result = orig.call(this, event);
                        try {
                            self.#onDragOver(event, this);
                        } catch (e) {
                            console.error(`[Sine:${SCRIPT_NAME}] dragover 处理异常:`, e);
                        }
                        return result;
                    })
                );
            }

            if (typeof dnd.handle_dragleave === "function") {
                patches.push(
                    patchMethod(dnd, "handle_dragleave", (orig) => function (event) {
                        if (!event.relatedTarget || !gBrowser.tabContainer?.contains(event.relatedTarget)) {
                            self.#clearHoverTimer();
                            self.#clearHoverNotice({ hideActive: true });
                            self.#setTarget(null);
                            self.#clearBoundaryState();
                        }
                        return orig.call(this, event);
                    })
                );
            }

            if (typeof dnd.handle_drop === "function") {
                patches.push(
                    patchMethod(dnd, "handle_drop", (orig) => function (event) {
                        const target = self.#target;
                        const boundaryState = !target ? self.#boundaryState : null;
                        const boundaryIntent = !target ? self.#boundaryIntent : null;
                        const nodes = self.#draggedNodes(event);
                        const dragged = event.dataTransfer?.mozGetDataAt(TAB_DROP_TYPE, 0);
                        const splitting = !!document.querySelector("zen-split-fake-tab");
                        const sidebarExpanded = isSidebarExpanded();
                        let directReason = null;
                        let dropReason = null;
                        if (!target && dragged && nodes && !splitting && sidebarExpanded) {
                            const row = event.target?.closest?.(
                                ".tabbrowser-tab, tab-group[split-view-group]"
                            );
                            const dropTarget = row && self.#tree.nodeOf(row);
                            const rect = dropTarget
                                ? window.windowUtils.getBoundsWithoutFlushing(dropTarget)
                                : null;
                            const ratio =
                                rect && rect.height > 0
                                    ? (event.clientY - rect.top) / rect.height
                                    : -1;
                            const inChildZone =
                                ratio >= CHILD_DROP_ZONE[0] && ratio <= CHILD_DROP_ZONE[1];
                            directReason = self.#classifyInvalidHover({
                                dragged,
                                nodes,
                                target: dropTarget,
                                inChildZone,
                                ratio,
                                maxDepth: getMaxTreeDepth(),
                                splitting,
                            });
                            dropReason =
                                directReason ??
                                (boundaryState?.cappedMaxDepth
                                    ? {
                                          code: "maxDepth",
                                          maxDepth: getMaxTreeDepth(),
                                          clampedBoundary: true,
                                      }
                                    : null);
                        }

                        if (directReason) {
                            event.preventDefault?.();
                            event.stopPropagation?.();
                            self.#dragging = false;
                            self.#clearHoverTimer();
                            self.#clearHoverNotice({ hideActive: false });
                            self.#setTarget(null);
                            self.#clearBoundaryState();
                            self.#clearInvalidDragVisuals(this, dragged?._dragData);
                            try {
                                this._resetTabsAfterDrop?.(dragged);
                            } catch (_) {}
                            queueMicrotask(() => {
                                if (self.reconcileHoverExpanded()) {
                                    self.#onHoverRestore?.();
                                }
                            });
                            self.#onInvalidAction?.(directReason, { duration: 2600 });
                            return;
                        }

                        self.#dragging = false;
                        self.#clearHoverTimer();
                        self.#clearHoverNotice({ hideActive: !dropReason });
                        self.#setTarget(null);
                        self.#clearBoundaryState();
                        let outsideCollapsed = null;
                        if (target && nodes && !splitting) {
                            self.intent = {
                                parent: target,
                                nodes: new Set(nodes),
                                expandParent: true,
                            };
                        } else if (dragged && nodes && !splitting) {
                            outsideCollapsed = self.#fixCollapsedDropPosition(event, dragged, nodes);
                            if (boundaryIntent) {
                                self.intent = boundaryIntent;
                            }
                        }
                        try {
                            return orig.call(this, event);
                        } finally {
                            if (outsideCollapsed) {
                                self.#ensureDroppedAfterCollapsed(outsideCollapsed, nodes);
                            }
                            if (nodes?.length) {
                                self.setLastDroppedNodes(nodes);
                            }
                            self.#applyIntent();
                            if (dropReason) {
                                self.#onInvalidAction?.(dropReason, { duration: 2600 });
                            }
                        }
                    })
                );
            }

            if (typeof dnd.handle_dragend === "function") {
                patches.push(
                    patchMethod(dnd, "handle_dragend", (orig) => function (event) {
                        self.#dragging = false;
                        self.#clearHoverTimer();
                        self.#clearHoverNotice({ hideActive: true });
                        self.#setTarget(null);
                        self.#clearBoundaryState();
                        try {
                            return orig.call(this, event);
                        } finally {
                            // 若拖拽中途自动展开了折叠树但最终取消拖拽或未进入 flush，则在微任务中恢复折叠
                            queueMicrotask(() => {
                                if (self.reconcileHoverExpanded()) {
                                    self.#onHoverRestore?.();
                                }
                            });
                        }
                    })
                );
            }

            return () => {
                for (const patchHandle of patches.reverse()) {
                    try {
                        patchHandle.remove();
                    } catch (_) {}
                }
                self.#dragging = false;
                self.#clearHoverTimer();
                self.#clearHoverNotice({ hideActive: true });
                self.#hoverExpanded.clear();
                self.#lastDroppedNodes = null;
                self.#clearBoundaryState();
                self.#setTarget(null);
            };
        }

        #draggedNodes(event) {
            const dragged = event.dataTransfer?.mozGetDataAt(TAB_DROP_TYPE, 0);
            const movingTabs = dragged?._dragData?.movingTabs;
            if (!movingTabs?.length || !movingTabs.every((t) => gBrowser.isTab(t))) {
                return null;
            }
            return [...new Set(movingTabs.map((t) => this.#tree.nodeOf(t)))];
        }

        #onDragOver(event, dnd = null) {
            const tree = this.#tree;
            const dragged = event.dataTransfer?.mozGetDataAt(TAB_DROP_TYPE, 0);
            const nodes = this.#draggedNodes(event);
            if (dragged && nodes) {
                this.#dragging = true;
            }
            const row = event.target.closest?.(".tabbrowser-tab, tab-group[split-view-group]");
            const target = row && tree.nodeOf(row);
            const maxDepth = getMaxTreeDepth();
            const splitting = !!document.querySelector("zen-split-fake-tab");
            const rect = target ? window.windowUtils.getBoundsWithoutFlushing(target) : null;
            const ratio = rect && rect.height > 0 ? (event.clientY - rect.top) / rect.height : -1;
            const inChildZone = ratio >= CHILD_DROP_ZONE[0] && ratio <= CHILD_DROP_ZONE[1];

            let valid =
                nodes &&
                target &&
                isSidebarExpanded() &&
                tree.isNode(target) &&
                nodes.every(
                    (n) =>
                        tree.isNode(n) &&
                        n.parentElement === target.parentElement &&
                        n !== target &&
                        !tree.isAncestor(n, target)
                ) &&
                !splitting;

            if (valid && maxDepth > 0) {
                const targetDepth = tree.depthOf(target);
                valid =
                    targetDepth < maxDepth &&
                    nodes.every((n) => targetDepth + 1 + tree.subtreeHeightOf(n) <= maxDepth);
            }

            if (valid) {
                valid = inChildZone;
            }

            if (!valid) {
                this.#clearHoverTimer();
                this.#setTarget(null);
                const directReason = this.#classifyInvalidHover({
                    dragged,
                    nodes,
                    target,
                    inChildZone,
                    ratio,
                    maxDepth,
                    splitting,
                });
                if (directReason) {
                    this.#clearBoundaryState();
                    this.#clearInvalidDragVisuals(dnd, dragged?._dragData);
                    this.#scheduleHoverNotice(directReason);
                    return;
                }
                let boundaryReason = null;
                if (dragged && nodes && isSidebarExpanded()) {
                    this.#fixCollapsedDropPosition(event, dragged, nodes);
                    boundaryReason = this.#updateBoundaryDropDepth(event, dragged, nodes);
                } else {
                    this.#clearBoundaryState();
                }
                if (boundaryReason) {
                    this.#scheduleHoverNotice(boundaryReason);
                } else {
                    this.#clearHoverNotice({ hideActive: true });
                }
                return;
            }
            this.#clearHoverNotice({ hideActive: true });
            this.#clearBoundaryState();
            this.#setTarget(target);
            if (dragged._dragData) {
                dragged._dragData.dropElement = target;
                dragged._dragData.dropBefore = false;
            }
            this.#scheduleHoverExpand(target);
        }

        #clearInvalidDragVisuals(dnd, dragData) {
            if (dragData) {
                dragData.dropElement = null;
            }
            try {
                dnd?.clearDragOverVisuals?.();
            } catch (_) {}
            if (dnd?._tabDropIndicator) {
                dnd._tabDropIndicator.hidden = true;
            }
            try {
                window.gZenPinnedTabManager?.removeTabContainersDragoverClass?.();
            } catch (_) {}
        }

        #scheduleHoverNotice(reason) {
            if (!reason || !this.#onInvalidAction) {
                return;
            }
            const sameReason =
                this.#hoverNoticeReason?.code === reason.code &&
                this.#hoverNoticeReason?.maxDepth === reason.maxDepth;
            if (sameReason && (this.#hoverNoticeTimer || this.#hoverNoticeActive)) {
                return;
            }
            this.#clearHoverNotice({ hideActive: false });
            this.#hoverNoticeReason = reason;
            this.#hoverNoticeTimer = setTimeout(() => {
                this.#hoverNoticeTimer = null;
                if (!this.#dragging || !this.#hoverNoticeReason) {
                    return;
                }
                this.#hoverNoticeActive = true;
                this.#onInvalidAction?.(this.#hoverNoticeReason, { duration: 0 });
            }, 160);
        }

        #clearHoverNotice({ hideActive = true } = {}) {
            if (this.#hoverNoticeTimer) {
                clearTimeout(this.#hoverNoticeTimer);
                this.#hoverNoticeTimer = null;
            }
            this.#hoverNoticeReason = null;
            if (hideActive && this.#hoverNoticeActive) {
                this.#hoverNoticeActive = false;
                this.#onInvalidAction?.(null);
            } else {
                this.#hoverNoticeActive = false;
            }
        }

        #classifyInvalidHover({ dragged, nodes, target, inChildZone, ratio = -1, maxDepth, splitting }) {
            const tree = this.#tree;
            if (!dragged || !nodes?.length || !isSidebarExpanded() || splitting) {
                return null;
            }

            if (inChildZone && target && tree.isNode(target)) {
                if (nodes.some((n) => n === target)) {
                    return null;
                }
                if (nodes.some((n) => !tree.isNode(n))) {
                    return { code: "pinnedCannotNest" };
                }
                if (nodes.some((n) => tree.isAncestor(n, target))) {
                    return { code: "selfDescendant" };
                }
                if (
                    nodes.some(
                        (n) =>
                            n.ownerDocument === target.ownerDocument &&
                            n.parentElement !== target.parentElement
                    )
                ) {
                    return { code: "crossWorkspace" };
                }
                if (maxDepth > 0) {
                    const targetDepth = tree.depthOf(target);
                    if (
                        targetDepth >= maxDepth ||
                        nodes.some((n) => targetDepth + 1 + tree.subtreeHeightOf(n) > maxDepth)
                    ) {
                        return { code: "maxDepth", maxDepth };
                    }
                }
            }

            if (
                dragged._dragData &&
                nodes.some((n) => tree.isNode(n)) &&
                this.#isDropStrictlyInsideMovingSubtree(dragged._dragData, nodes, target, ratio)
            ) {
                return { code: "selfDescendant" };
            }

            return null;
        }

        #isDropStrictlyInsideMovingSubtree(dragData, nodes, fallbackTarget = null, ratio = -1) {
            const tree = this.#tree;
            const de = dragData?.dropElement ?? fallbackTarget;
            if (!de) {
                return false;
            }
            const deNode = tree.isNode(de) ? de : gBrowser.isTab(de) ? tree.nodeOf(de) : null;
            if (!deNode || !tree.isNode(deNode)) {
                return false;
            }
            const section = deNode.parentElement;
            if (!section || !section.classList?.contains(SECTION_CLASS)) {
                return false;
            }
            const movingSet = new Set(nodes.filter((n) => tree.isNode(n)));
            if (!movingSet.size) {
                return false;
            }
            const visDe = tree.ancestorsCollapsed(deNode)
                ? (tree.highestCollapsedAncestor(deNode) ?? deNode)
                : deNode;
            const siblings = section.children;
            let idx = -1;
            for (let i = 0; i < siblings.length; i++) {
                if (siblings[i] === visDe) {
                    idx = i;
                    break;
                }
            }
            if (idx < 0) {
                return false;
            }
            const findSide = (start, step) => {
                for (let i = start; i >= 0 && i < siblings.length; i += step) {
                    const el = siblings[i];
                    if (tree.isTransparent(el)) {
                        continue;
                    }
                    return el;
                }
                return null;
            };
            const dropBefore = dragData?.dropElement
                ? !!dragData.dropBefore
                : Number.isFinite(ratio) && ratio >= 0
                  ? ratio < 0.5
                  : false;
            const left = dropBefore ? findSide(idx - 1, -1) : findSide(idx, -1);
            const right = dropBefore ? findSide(idx, 1) : findSide(idx + 1, 1);
            return (
                !!left &&
                !!right &&
                tree.isNode(left) &&
                tree.isNode(right) &&
                this.#isMovingNode(left, movingSet) &&
                !movingSet.has(right) &&
                this.#isMovingNode(right, movingSet)
            );
        }

        #scheduleHoverExpand(target) {
            const tree = this.#tree;
            if (!tree.isCollapsed(target) || !tree.hasChildren(target)) {
                this.#clearHoverTimer();
                return;
            }
            if (this.#hoverTarget === target && this.#hoverTimer) {
                return;
            }
            this.#clearHoverTimer();
            this.#hoverTarget = target;
            this.#hoverTimer = setTimeout(() => {
                this.#hoverTimer = null;
                if (
                    this.#target === target &&
                    target.isConnected &&
                    tree.isCollapsed(target) &&
                    tree.hasChildren(target)
                ) {
                    this.#hoverExpanded.add(target);
                    this.#onHoverExpand?.(target);
                }
            }, HOVER_EXPAND_DELAY_MS);
        }

        #clearHoverTimer() {
            this.#hoverTarget = null;
            if (this.#hoverTimer) {
                clearTimeout(this.#hoverTimer);
                this.#hoverTimer = null;
            }
        }

        /** 单遍沿父链向上攀爬，判断节点是否隶属当前正在拖拽移动的任意分支。 */
        #isMovingNode(node, movingSet) {
            if (!movingSet?.size) {
                return false;
            }
            const tree = this.#tree;
            let cur = node;
            for (let i = 0; i < MAX_DEPTH_WALK && cur; i++) {
                if (movingSet.has(cur)) {
                    return true;
                }
                cur = tree.parentOf(cur);
            }
            return false;
        }

        /**
         * 防止把标签拖到“已折叠父节点”下边缘（或意外匹配到其 0 高度隐藏子节点）时，
         * 原生把标签插入父节点与首个隐藏子节点之间而导致其瞬间缩进并隐身。
         * 返回受保护的折叠根节点，供 drop 后进一步兜底位置校对。
         */
        #fixCollapsedDropPosition(event, dragged, nodes) {
            const dragData = dragged?._dragData;
            if (!dragData) {
                return null;
            }
            const tree = this.#tree;
            const movingSet = new Set(nodes ?? []);
            const bounds = (el) => window.windowUtils.getBoundsWithoutFlushing(el);

            const de = dragData.dropElement;
            const deNode = de && (tree.isNode(de) ? de : gBrowser.isTab(de) ? tree.nodeOf(de) : null);
            const row = event.target.closest?.(".tabbrowser-tab, tab-group[split-view-group]");
            const rowNode = row && tree.nodeOf(row);

            // 情况 1：原生命中了隐藏在某个折叠祖先内部的节点
            const hiddenParent = deNode && tree.ancestorsCollapsed(deNode)
                ? tree.highestCollapsedAncestor(deNode)
                : null;
            if (hiddenParent && !this.#isMovingNode(hiddenParent, movingSet)) {
                const rect = bounds(hiddenParent);
                if (rect.height > 0 && event.clientY < rect.top + rect.height / 2) {
                    dragData.dropElement = tree.leadOf(hiddenParent) ?? hiddenParent;
                    dragData.dropBefore = true;
                    return null;
                }
                const last = tree.lastDescendantOf(hiddenParent, movingSet);
                dragData.dropElement = tree.membersOf(last).at(-1) ?? last;
                dragData.dropBefore = false;
                return hiddenParent;
            }

            // 情况 2：原生决定“放到已折叠节点 P 之后”，重映射到 P 整棵隐藏子树的最后一个节点之后
            if (deNode && !dragData.dropBefore && tree.isCollapsed(deNode) && !this.#isMovingNode(deNode, movingSet)) {
                const last = tree.lastDescendantOf(deNode, movingSet);
                if (last && last !== deNode) {
                    dragData.dropElement = tree.membersOf(last).at(-1) ?? last;
                    dragData.dropBefore = false;
                }
                return deNode;
            }

            // 情况 3：鼠标直接落在已折叠行的下边缘 (> 75%)
            if (rowNode && tree.isNode(rowNode) && tree.isCollapsed(rowNode) && !this.#isMovingNode(rowNode, movingSet)) {
                const rect = bounds(rowNode);
                const ratio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : -1;
                if (ratio > CHILD_DROP_ZONE[1]) {
                    const last = tree.lastDescendantOf(rowNode, movingSet);
                    if (last && last !== rowNode) {
                        dragData.dropElement = tree.membersOf(last).at(-1) ?? last;
                        dragData.dropBefore = false;
                    }
                    return rowNode;
                }
            }
            return null;
        }

        /** 若原生落点（如末尾回退 elementIndex）仍将节点插进折叠父与其隐藏子孙中间，立即挪到子树末尾之后。 */
        #ensureDroppedAfterCollapsed(collapsedParent, movingNodes) {
            const tree = this.#tree;
            if (!collapsedParent?.isConnected || !tree.isCollapsed(collapsedParent)) {
                return;
            }
            const movingSet = new Set(movingNodes);
            const firstMoved = movingNodes.find(
                (n) => n.isConnected && n.parentElement === collapsedParent.parentElement
            );
            if (!firstMoved || tree.isAncestor(collapsedParent, firstMoved)) {
                return;
            }
            const lastDesc = tree.lastDescendantOf(collapsedParent, movingSet);
            if (
                lastDesc &&
                lastDesc !== collapsedParent &&
                (firstMoved.compareDocumentPosition(lastDesc) & Node.DOCUMENT_POSITION_FOLLOWING)
            ) {
                const subtreeTabs = movingNodes
                    .filter((n) => !movingNodes.some((m) => m !== n && tree.isAncestor(m, n)))
                    .flatMap((n) => tree.tabsOf(tree.subtreeOf(n)));
                if (subtreeTabs.length) {
                    tree.moveNodesAfter(subtreeTabs, lastDesc);
                }
            }
        }

        /** 若拖放前因悬停展开了折叠组，且当前不再拖拽中、又未将任何节点放入该组、且当前激活页也不在其中，则自动还原折起。 */
        reconcileHoverExpanded() {
            if (!this.#hoverExpanded.size || this.#dragging) {
                return false;
            }
            const tree = this.#tree;
            const selected = gBrowser.selectedTab ? tree.nodeOf(gBrowser.selectedTab) : null;
            let collapsedAny = false;
            for (const node of this.#hoverExpanded) {
                if (!node.isConnected || !tree.isNode(node) || tree.isCollapsed(node)) {
                    continue;
                }
                const hasSelectedDesc = selected && tree.isAncestor(node, selected);
                if (!hasSelectedDesc && !this.#hasRecentDropUnder(node)) {
                    tree.setCollapsedAttr(node, true);
                    collapsedAny = true;
                }
            }
            this.#hoverExpanded.clear();
            this.#lastDroppedNodes = null;
            return collapsedAny;
        }

        #hasRecentDropUnder(parent) {
            if (!this.#lastDroppedNodes?.length) {
                return false;
            }
            return this.#lastDroppedNodes.some(
                (n) => n.isConnected && (n === parent || this.#tree.isAncestor(parent, n))
            );
        }

        setLastDroppedNodes(nodes) {
            this.#lastDroppedNodes = nodes;
        }

        #setTarget(node) {
            if (this.#target === node) {
                return;
            }
            this.#target?.removeAttribute(ATTR.dropTarget);
            this.#target = node;
            node?.setAttribute(ATTR.dropTarget, "true");
            document.documentElement.toggleAttribute("tt-dropping-child", !!node);
        }

        #clearBoundaryState() {
            this.#boundaryState = null;
            this.#boundaryIntent = null;
        }

        /** 解析当前拖拽间隙紧邻的上下可见树节点（排除移动中节点及非树隔断）。 */
        #resolveGapBounds(event, dragData, nodes) {
            const tree = this.#tree;
            let de = dragData?.dropElement;
            let dropBefore = !!dragData?.dropBefore;
            if (!de && event?.target) {
                const fallbackRow = event.target.closest?.(
                    ".tabbrowser-tab, tab-group[split-view-group]"
                );
                if (fallbackRow) {
                    const rect = window.windowUtils?.getBoundsWithoutFlushing?.(fallbackRow);
                    de = fallbackRow;
                    dropBefore =
                        rect?.height > 0 ? event.clientY < rect.top + rect.height / 2 : true;
                }
            }
            const deNode = de && (tree.isNode(de) ? de : gBrowser.isTab(de) ? tree.nodeOf(de) : null);
            const section = deNode?.parentElement;
            if (!section || !section.classList?.contains(SECTION_CLASS)) {
                return null;
            }
            const movingSet = new Set(nodes ?? []);
            const visDe =
                tree.isNode(deNode) && tree.ancestorsCollapsed(deNode)
                    ? (tree.highestCollapsedAncestor(deNode) ?? deNode)
                    : deNode;

            // 直接按索引遍历 live HTMLCollection，避免每次 dragover 分配镜像数组
            const siblings = section.children;
            let deIdx = -1;
            for (let i = 0; i < siblings.length; i++) {
                if (siblings[i] === visDe) {
                    deIdx = i;
                    break;
                }
            }
            if (deIdx < 0) {
                return null;
            }

            let aboveNode = null;
            let belowNode = null;
            const findVisibleBackward = (startIdx) => {
                for (let i = startIdx; i >= 0; i--) {
                    const el = siblings[i];
                    if (tree.isTransparent(el)) {
                        continue;
                    }
                    if (!tree.isNode(el)) {
                        return null;
                    }
                    if (!this.#isMovingNode(el, movingSet) && !tree.ancestorsCollapsed(el)) {
                        return el;
                    }
                }
                return null;
            };
            const findVisibleForward = (startIdx) => {
                for (let i = startIdx; i < siblings.length; i++) {
                    const el = siblings[i];
                    if (tree.isTransparent(el)) {
                        continue;
                    }
                    if (!tree.isNode(el)) {
                        return null;
                    }
                    if (!this.#isMovingNode(el, movingSet) && !tree.ancestorsCollapsed(el)) {
                        return el;
                    }
                }
                return null;
            };

            if (dropBefore) {
                aboveNode = findVisibleBackward(deIdx - 1);
                belowNode = findVisibleForward(deIdx);
            } else {
                aboveNode = findVisibleBackward(deIdx);
                belowNode = findVisibleForward(deIdx + 1);
            }
            if (!aboveNode) {
                return null;
            }
            if (!dragData.dropElement) {
                dragData.dropElement = belowNode
                    ? (tree.leadOf(belowNode) ?? belowNode)
                    : (tree.membersOf(aboveNode).at(-1) ?? aboveNode);
                dragData.dropBefore = !!belowNode;
            }
            return { section, aboveNode, belowNode };
        }

        /**
         * 当拖拽落点处于“上方缩进更深、下方更浅”的边界缝隙时，根据鼠标左右位移实时选择目标深度，
         * 并同步平移 Zen 原生 #zen-drag-indicator 的左侧起笔与宽度，实现所见即所得的层级定位。
         */
        #updateBoundaryDropDepth(event, dragged, nodes) {
            const dragData = dragged?._dragData;
            if (
                !dragData ||
                document.querySelector("zen-split-fake-tab") ||
                event.target?.closest?.(
                    "#zen-essentials, .zen-essentials-container, .pinned-tabs-container-separator, tab-group:not([split-view-group])"
                )
            ) {
                this.#clearBoundaryState();
                return null;
            }
            const tree = this.#tree;
            const gap = this.#resolveGapBounds(event, dragData, nodes);
            if (!gap || !nodes.every((n) => tree.isNode(n))) {
                this.#clearBoundaryState();
                return null;
            }
            const { aboveNode, belowNode } = gap;
            const aboveChain = [];
            let cur = aboveNode;
            for (let i = 0; i < MAX_DEPTH_WALK && cur; i++) {
                aboveChain.push(cur);
                const p = tree.parentOf(cur);
                if (!p || p.parentElement !== gap.section) {
                    break;
                }
                cur = p;
            }
            aboveChain.reverse();

            const primary = nodes[0];
            const oldParent = tree.parentOf(primary);
            const aboveDepth = aboveChain.length - 1;
            const belowDepth = belowNode ? tree.depthOf(belowNode) : 0;
            const maxDepthPref = getMaxTreeDepth();
            const maxNodeHeight = Math.max(0, ...nodes.map((n) => tree.subtreeHeightOf(n)));
            // 当唯一被拖出的是上方未折叠父节点的原直属子节点时，允许在“保持为其子级”与“退为同级”之间切换
            const allowAsChildOfAbove = !tree.isCollapsed(aboveNode) && oldParent === aboveNode;
            const rawMaxDepth = allowAsChildOfAbove ? aboveDepth + 1 : aboveDepth;
            const maxGapDepth =
                maxDepthPref > 0 ? Math.min(rawMaxDepth, maxDepthPref - maxNodeHeight) : rawMaxDepth;
            const minDepth = belowDepth;
            const isDepthCapped = maxDepthPref > 0 && maxGapDepth < rawMaxDepth;

            if (minDepth >= maxGapDepth) {
                this.#clearBoundaryState();
                return null;
            }

            const oldDepth =
                primary.parentElement === gap.section ? tree.depthOf(primary) : minDepth;
            const matchesGapParent =
                oldDepth >= minDepth &&
                oldDepth <= maxGapDepth &&
                (oldDepth === 0 ? !oldParent : oldParent === aboveChain[oldDepth - 1]);
            const defaultDepth = matchesGapParent ? oldDepth : minDepth;

            const clientX = Number.isFinite(event.clientX) ? event.clientX : 0;
            let state = this.#boundaryState;
            if (
                !state ||
                state.above !== aboveNode ||
                state.below !== belowNode ||
                state.minDepth !== minDepth ||
                state.maxGapDepth !== maxGapDepth
            ) {
                const startDeltaX =
                    matchesGapParent &&
                    Number.isFinite(dragData.screenX) &&
                    Number.isFinite(event.screenX)
                        ? event.screenX - dragData.screenX
                        : 0;
                const initialDepth = Math.max(
                    minDepth,
                    Math.min(
                        maxGapDepth,
                        defaultDepth + Math.trunc(startDeltaX / DROP_LVL_STEP_PX)
                    )
                );
                state = {
                    above: aboveNode,
                    below: belowNode,
                    minDepth,
                    maxGapDepth,
                    anchorX: clientX,
                    baseDepth: initialDepth,
                    depth: initialDepth,
                    cappedMaxDepth: false,
                };
                this.#boundaryState = state;
            } else {
                const steps = Math.trunc((clientX - state.anchorX) / DROP_LVL_STEP_PX);
                const nextDepth = Math.max(
                    minDepth,
                    Math.min(maxGapDepth, state.baseDepth + steps)
                );
                if (state.depth === maxGapDepth && steps > 0 && isDepthCapped) {
                    state.cappedMaxDepth = true;
                } else if (nextDepth < maxGapDepth || !isDepthCapped) {
                    state.cappedMaxDepth = false;
                }
                if (nextDepth !== state.depth) {
                    state.depth = nextDepth;
                    state.baseDepth = nextDepth;
                    state.anchorX = clientX;
                } else if (
                    (nextDepth === minDepth && clientX < state.anchorX) ||
                    (nextDepth === maxGapDepth && clientX > state.anchorX)
                ) {
                    state.anchorX = clientX;
                }
            }

            const chosenParent = state.depth === 0 ? null : aboveChain[state.depth - 1];
            this.#boundaryIntent = {
                parent: chosenParent,
                nodes: new Set(nodes),
                expandParent: false,
            };

            const indicator =
                document.getElementById("zen-drag-indicator") ??
                (state.depth !== defaultDepth ? window.gZenPinnedTabManager?.dragIndicator : null);
            const refNode = aboveNode ?? belowNode;
            const refRect = refNode
                ? window.windowUtils?.getBoundsWithoutFlushing?.(refNode)
                : null;
            if (indicator && refRect && refRect.width > 0) {
                if (!indicator.style.getPropertyValue("--indicator-top")) {
                    const topNode = belowNode ?? aboveNode;
                    const topRect = window.windowUtils?.getBoundsWithoutFlushing?.(topNode);
                    if (topRect) {
                        const topPx = belowNode ? topRect.top : topRect.top + topRect.height;
                        indicator.setAttribute("orientation", "horizontal");
                        indicator.style.setProperty("--indicator-top", `${Math.round(topPx)}px`);
                    }
                }
                const refDepth = refNode === aboveNode ? aboveDepth : belowDepth;
                const rootLeft = refRect.left - refDepth * INDENT_PX;
                const rootWidth = refRect.width + refDepth * INDENT_PX;
                const leftStr = `${rootLeft + state.depth * INDENT_PX + 2}px`;
                const widthStr = `${Math.max(24, rootWidth - state.depth * INDENT_PX - 4)}px`;
                if (indicator.style.getPropertyValue("--indicator-left") !== leftStr) {
                    indicator.style.setProperty("--indicator-left", leftStr);
                }
                if (indicator.style.getPropertyValue("--indicator-width") !== widthStr) {
                    indicator.style.setProperty("--indicator-width", widthStr);
                }
            }
            return state.cappedMaxDepth
                ? { code: "maxDepth", maxDepth: maxDepthPref, clampedBoundary: true }
                : null;
        }

        #applyIntent() {
            const tree = this.#tree;
            const intent = this.intent;
            if (!intent) {
                return;
            }
            if (intent.parent && (!intent.parent.isConnected || !tree.isNode(intent.parent))) {
                this.intent = null;
                return;
            }
            const nodes = [...intent.nodes];
            this.#lastDroppedNodes = nodes;
            for (const node of nodes) {
                if (node.isConnected && !intent.nodes.has(tree.parentOf(node))) {
                    tree.setParent(node, intent.parent);
                }
            }
            if (intent.expandParent && intent.parent) {
                tree.setCollapsedAttr(intent.parent, false);
            }
            this.#onDrop(nodes);
        }
    }


        return DragAndDrop;
    };
})();
