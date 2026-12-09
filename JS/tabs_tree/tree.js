/**
 * Tabs_Tree 树模型 (Tree)：节点抽象、父子层级关系查询与链接编辑
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, gBrowser, document } = deps;
        const { ATTR, SECTION_CLASS, MAX_DEPTH_WALK, MAX_PERSISTENT_ANCESTORS } = C;

    // =========================================================================
    // 【模块 1：树模型 (Tree)】 - 节点抽象、关系查询与链接编辑
    // =========================================================================

    class Tree {
        /** 大于 0 表示当前正在由脚本内部调整标签页顺序，避免被误判为用户拖拽移动。 */
        internalMoves = 0;
        /** 悬停预览只影响当前窗口中的可见性，SessionStore 仍读取原折叠属性。 */
        hoverExpanded = new Set();

        splitGroupOf(tab) {
            const group = tab?.group;
            return group?.hasAttribute("split-view-group") ? group : null;
        }

        /** 返回标签页所属的树节点：若处于分屏视图组则为其分组，否则为标签页自身。 */
        nodeOf(tab) {
            return this.splitGroupOf(tab) ?? tab;
        }

        isNode(el) {
            if (!el?.parentElement?.classList.contains(SECTION_CLASS)) {
                return false;
            }
            if (gBrowser.isTab(el)) {
                return (
                    !el.pinned &&
                    !el.hasAttribute("zen-empty-tab") &&
                    !el.hasAttribute("zen-glance-tab")
                );
            }
            return (
                gBrowser.isTabGroup(el) &&
                el.hasAttribute("split-view-group") &&
                this.membersOf(el).length > 0
            );
        }

        membersOf(node) {
            if (!node) {
                return [];
            }
            return gBrowser.isTab(node) ? [node] : (node.tabs?.filter((t) => !t.closing) ?? []);
        }

        /** 包含正在关闭的分屏成员兜底列表，确保分屏组整体关闭期间仍能正确读取原父节点与折叠状态。 */
        #anyMembersOf(node) {
            const live = this.membersOf(node);
            if (live.length) {
                return live;
            }
            if (node && !gBrowser.isTab(node) && Array.isArray(node.tabs)) {
                return node.tabs;
            }
            return [];
        }

        /** 代表整个节点的主标签页（父链接指向目标、折叠箭头与引导线挂载点）。 */
        leadOf(node) {
            return this.membersOf(node)[0] ?? null;
        }

        tabsOf(nodes) {
            return nodes.flatMap((n) => this.membersOf(n));
        }

        /** 树结构遍历时应透明跨过的瞬态/隐藏元素（不影响父子邻接判断）。 */
        isTransparent(el) {
            if (gBrowser.isTabGroup(el)) {
                return el.hasAttribute("split-view-group") && !el.tabs.some((t) => !t.closing);
            }
            return (
                gBrowser.isTab(el) &&
                (el.closing ||
                    el.hidden ||
                    el.hasAttribute("zen-glance-tab") ||
                    el.hasAttribute("zen-empty-tab"))
            );
        }

        sections() {
            return document.querySelectorAll(`.${SECTION_CLASS}`);
        }

        nodesInSection(section) {
            const nodes = [];
            if (section?.classList?.contains(SECTION_CLASS)) {
                for (const el of section.children) {
                    if (!this.isTransparent(el) && this.isNode(el)) {
                        nodes.push(el);
                    }
                }
            }
            return nodes;
        }

        allNodes() {
            const nodes = [];
            for (const section of this.sections()) {
                nodes.push(...this.nodesInSection(section));
            }
            return nodes;
        }

        nextNode(node) {
            for (let el = node.nextElementSibling; el; el = el.nextElementSibling) {
                if (!this.isTransparent(el)) {
                    return this.isNode(el) ? el : null;
                }
            }
            return null;
        }

        previousNode(node) {
            for (let el = node.previousElementSibling; el; el = el.previousElementSibling) {
                if (!this.isTransparent(el)) {
                    return this.isNode(el) ? el : null;
                }
            }
            return null;
        }

        parentTabOf(tab) {
            const id = tab.getAttribute(ATTR.parent);
            if (!id) {
                return null;
            }
            const parent = document.getElementById(id);
            return parent !== tab && gBrowser.isTab(parent) ? parent : null;
        }

        parentOf(node) {
            for (const member of this.#anyMembersOf(node)) {
                const parentTab = this.parentTabOf(member);
                if (parentTab) {
                    const parent = this.nodeOf(parentTab);
                    if (parent !== node) {
                        return parent;
                    }
                }
            }
            return null;
        }

        isAncestor(ancestor, node) {
            if (!ancestor || !node || ancestor === node) {
                return false;
            }
            let current = node;
            let slow = node;
            for (let i = 0; i < MAX_DEPTH_WALK && current; i++) {
                current = this.parentOf(current);
                if (!current) {
                    return false;
                }
                if (current === ancestor) {
                    return true;
                }
                if (i & 1) {
                    slow = this.parentOf(slow);
                    if (current === slow) {
                        return false;
                    }
                }
            }
            return false;
        }

        /** 返回同工作区内的严格祖先节点数（根节点为 0）。 */
        depthOf(node) {
            const section = node?.parentElement;
            if (!section) {
                return 0;
            }
            const seen = new Set([node]);
            let depth = 0;
            let current = node;
            for (let i = 0; i < MAX_DEPTH_WALK; i++) {
                const parent = this.parentOf(current);
                if (!parent || parent.parentElement !== section || seen.has(parent)) {
                    break;
                }
                seen.add(parent);
                depth++;
                current = parent;
            }
            return depth;
        }

        /**
         * 返回节点自身向下的最大子树高度（叶子节点为 0）。
         * 通过三态记忆化（-2 访问中防环 / -1 非子树 / >=0 相对层级）单遍遍历同工作区节点，避免 O(N^2) 重复回溯。
         */
        subtreeHeightOf(node) {
            const section = node?.parentElement;
            if (!section?.classList.contains(SECTION_CLASS)) {
                return 0;
            }
            const dist = new Map([[node, 0]]);
            const path = [];
            let maxHeight = node.hasAttribute?.(ATTR.virtualGroup) ? 1 : 0;
            for (const el of section.children) {
                if (el === node || this.isTransparent(el) || !this.isNode(el)) {
                    continue;
                }
                path.length = 0;
                let cur = el;
                let baseDist = -1;
                for (let i = 0; i < MAX_DEPTH_WALK && cur; i++) {
                    const cached = dist.get(cur);
                    if (cached !== undefined) {
                        baseDist = cached === -2 ? -1 : cached;
                        break;
                    }
                    if (cur.parentElement !== section) {
                        baseDist = -1;
                        break;
                    }
                    dist.set(cur, -2);
                    path.push(cur);
                    cur = this.parentOf(cur);
                }
                for (let i = path.length - 1; i >= 0; i--) {
                    if (baseDist >= 0) {
                        baseDist++;
                        dist.set(path[i], baseDist);
                        const effectiveDist = path[i].hasAttribute?.(ATTR.virtualGroup)
                            ? baseDist + 1
                            : baseDist;
                        if (effectiveDist > maxHeight) {
                            maxHeight = effectiveDist;
                        }
                    } else {
                        dist.set(path[i], -1);
                    }
                }
                if (baseDist > maxHeight) {
                    maxHeight = baseDist;
                }
            }
            return maxHeight;
        }

        /** 按由近及远顺序返回用于跨会话兜底的祖先 ID 列表。 */
        ancestorIdsOf(node, limit = MAX_PERSISTENT_ANCESTORS) {
            const section = node?.parentElement;
            if (!section) {
                return [];
            }
            const seen = new Set([node]);
            const ids = [];
            let current = node;
            for (let i = 0; i < limit; i++) {
                const parent = this.parentOf(current);
                if (parent && parent.parentElement === section && !seen.has(parent)) {
                    seen.add(parent);
                    const pid = this.leadOf(parent)?.id;
                    if (pid && !ids.includes(pid)) {
                        ids.push(pid);
                    }
                    current = parent;
                    continue;
                }
                if (i === 0) {
                    const rawParentId = this.parentIdOf(node);
                    if (rawParentId) {
                        ids.push(rawParentId);
                    }
                }
                break;
            }
            return ids;
        }

        #targetIdSetOf(node) {
            const ids = new Set();
            if (gBrowser.isTab(node)) {
                if (node.id) {
                    ids.add(node.id);
                }
            } else if (node?.tabs) {
                for (const t of node.tabs) {
                    if (t.id) {
                        ids.add(t.id);
                    }
                }
            }
            return ids;
        }

        #hasAnyParentAttr(el) {
            if (gBrowser.isTab(el)) {
                return el.hasAttribute(ATTR.parent);
            }
            return !!el?.tabs?.some((t) => !t.closing && t.hasAttribute(ATTR.parent));
        }

        #matchesAnyParentId(el, targetIds) {
            if (!targetIds.size) {
                return false;
            }
            if (gBrowser.isTab(el)) {
                const pid = el.getAttribute(ATTR.parent);
                return !!pid && targetIds.has(pid);
            }
            return !!el?.tabs?.some(
                (t) => !t.closing && targetIds.has(t.getAttribute(ATTR.parent))
            );
        }

        /** 快速判断节点是否存在直属子节点（优先 O(1) 探测紧邻后继，再按父 ID 字符串匹配避免全树 getElementById 扫描）。 */
        hasChildren(node) {
            if (!node) {
                return false;
            }
            const next = this.nextNode(node);
            if (next && this.parentOf(next) === node) {
                return true;
            }
            const targetIds = this.#targetIdSetOf(node);
            if (!targetIds.size) {
                return false;
            }
            for (const section of this.sections()) {
                for (const el of section.children) {
                    if (
                        el !== node &&
                        !this.isTransparent(el) &&
                        this.#matchesAnyParentId(el, targetIds) &&
                        this.isNode(el)
                    ) {
                        return true;
                    }
                }
            }
            return false;
        }

        /** 按 DOM 顺序返回直接子节点（节点正在关闭时同样适用，按父 ID 字符串先筛，避免无关节点触发 getElementById）。 */
        childrenOf(node) {
            const result = [];
            const targetIds = this.#targetIdSetOf(node);
            if (!targetIds.size) {
                return result;
            }
            for (const section of this.sections()) {
                for (const el of section.children) {
                    if (
                        el !== node &&
                        !this.isTransparent(el) &&
                        this.#matchesAnyParentId(el, targetIds) &&
                        this.isNode(el)
                    ) {
                        result.push(el);
                    }
                }
            }
            return result;
        }

        /** 按 DOM 顺序返回所有后代节点（sameSectionOnly=true 时仅扫当前工作区，先跳过顶层无父级节点）。 */
        descendantsOf(node, sameSectionOnly = false) {
            const result = [];
            const section = node?.parentElement;
            const sections =
                sameSectionOnly && section?.classList?.contains(SECTION_CLASS)
                    ? [section]
                    : sameSectionOnly
                      ? []
                      : this.sections();
            for (const sec of sections) {
                for (const el of sec.children) {
                    if (
                        el !== node &&
                        !this.isTransparent(el) &&
                        this.#hasAnyParentAttr(el) &&
                        this.isNode(el) &&
                        this.isAncestor(node, el)
                    ) {
                        result.push(el);
                    }
                }
            }
            return result;
        }

        /** 返回节点自身及其全部后代（用于整树移动或整树关闭）。 */
        subtreeOf(node) {
            return [node, ...this.descendantsOf(node)];
        }

        /** 查找上方最近的同父级兄弟节点。 */
        previousSibling(node) {
            const parent = this.parentOf(node);
            let sibling = this.previousNode(node);
            while (sibling && sibling !== parent && this.parentOf(sibling) !== parent) {
                sibling = this.previousNode(sibling);
            }
            return sibling && sibling !== parent ? sibling : null;
        }

        /** 判断 node 是否仍位于 ancestor 的子树连续区间内。 */
        isInsideSubtree(node, ancestor) {
            if (ancestor.parentElement !== node.parentElement) {
                return false;
            }
            for (let el = this.nextNode(ancestor); el; el = this.nextNode(el)) {
                if (el === node) {
                    return true;
                }
                if (!this.isAncestor(ancestor, el)) {
                    return false;
                }
            }
            return false;
        }

        hasCollapsedAttr(node) {
            return this.#anyMembersOf(node).some((t) => t.hasAttribute(ATTR.collapsed));
        }

        isCollapsed(node) {
            return !this.hoverExpanded.has(node) && this.hasCollapsedAttr(node);
        }

        /** 判断节点自身是否存在处于折叠状态的严格祖先。 */
        ancestorsCollapsed(node) {
            if (!node) {
                return false;
            }
            let cur = this.parentOf(node);
            let slow = node;
            for (let i = 0; i < MAX_DEPTH_WALK && cur; i++) {
                if (cur === node || cur.parentElement !== node.parentElement) {
                    return false;
                }
                if (this.isCollapsed(cur)) {
                    return true;
                }
                cur = this.parentOf(cur);
                if (i & 1) {
                    slow = this.parentOf(slow);
                    if (cur && cur === slow) {
                        return false;
                    }
                }
            }
            return false;
        }

        /** 返回指定节点的最高层折叠祖先（用于穿透被折叠藏起的子节点）。 */
        highestCollapsedAncestor(node) {
            if (!node) {
                return null;
            }
            let highest = null;
            let cur = this.parentOf(node);
            let slow = node;
            for (let i = 0; i < MAX_DEPTH_WALK && cur; i++) {
                if (cur === node || cur.parentElement !== node.parentElement) {
                    break;
                }
                if (this.isCollapsed(cur)) {
                    highest = cur;
                }
                cur = this.parentOf(cur);
                if (i & 1) {
                    slow = this.parentOf(slow);
                    if (cur && cur === slow) {
                        break;
                    }
                }
            }
            return highest;
        }

        /** 返回节点子树中的最后一个节点（可排除正在重排或待排除的节点集合）。 */
        lastDescendantOf(node, exclude = null) {
            let last = node;
            for (const desc of this.descendantsOf(node)) {
                if (exclude?.has(desc)) {
                    continue;
                }
                last = desc;
            }
            return last;
        }

        /**
         * 沿 DOM 顺序从 node 之后连续向后扫描，返回仍紧贴归属于 node 子树的最后一个尾节点，
         * 不会误选中尚位于 node 之前的乱序后代作为插入锚点。
         */
        contiguousTailOf(node, exclude = null) {
            let tail = node;
            for (let el = this.nextNode(node); el; el = this.nextNode(el)) {
                if (exclude?.has(el)) {
                    continue;
                }
                if (!this.isAncestor(node, el)) {
                    break;
                }
                tail = el;
            }
            return tail;
        }

        idOf(tab) {
            if (!tab) {
                return null;
            }
            if (!tab.id) {
                tab.id = `tt-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
            }
            return tab.id;
        }

        /** 获取节点对外声明的父节点 ID（可能为跨空间或已失效的悬空 ID）。 */
        parentIdOf(node) {
            const members = this.#anyMembersOf(node);
            for (const member of members) {
                const id = member.getAttribute(ATTR.parent);
                if (id && !members.some((m) => m.id === id)) {
                    return id;
                }
            }
            return null;
        }

        setParentId(node, id) {
            for (const member of this.membersOf(node)) {
                if (id) {
                    member.setAttribute(ATTR.parent, id);
                } else {
                    member.removeAttribute(ATTR.parent);
                }
            }
        }

        setParent(node, parent) {
            this.setParentId(node, parent ? this.idOf(this.leadOf(parent)) : null);
        }

        setCollapsedAttr(node, collapsed) {
            this.hoverExpanded.delete(node);
            for (const member of this.membersOf(node)) {
                member.toggleAttribute(ATTR.collapsed, collapsed);
            }
        }

        /**
         * 节点移除/关闭时保持其余同级清晰：将所有直属子标签集体上提一级（继承原节点父级与位置）。
         */
        promoteAllChildren(node) {
            const parentId = this.parentIdOf(node);
            for (const child of this.childrenOf(node)) {
                this.setParentId(child, parentId);
            }
        }

        /**
         * 节点移除/关闭时保持子树聚合：首个子标签继位取代原节点位置，其余同级子标签挂到首个子标签下。
         */
        promoteChildren(node) {
            const [first, ...rest] = this.childrenOf(node);
            if (!first) {
                return;
            }
            this.setParentId(first, this.parentIdOf(node));
            this.setCollapsedAttr(first, this.hasCollapsedAttr(node));
            for (const child of rest) {
                this.setParent(child, first);
            }
        }

        /** 清理单个元素上的树结构与渲染派生属性。 */
        #clearDetachedAttrs(el) {
            el.removeAttribute(ATTR.parent);
            el.removeAttribute(ATTR.collapsed);
            el.removeAttribute(ATTR.hasChildren);
            el.removeAttribute(ATTR.twisty);
            el.removeAttribute(ATTR.hidden);
            el.removeAttribute(ATTR.depth);
            el.style?.removeProperty?.("--tt-depth");
        }

        /** 将标签页从树中剥离（如固定标签或移入文件夹），直属后代上提一级并清理节点树属性。 */
        detach(tab) {
            this.hoverExpanded.delete(tab);
            this.promoteAllChildren(tab);
            const members = this.#anyMembersOf(tab);
            for (const member of members) {
                this.#clearDetachedAttrs(member);
            }
            if (!members.includes(tab)) {
                this.#clearDetachedAttrs(tab);
            }
        }

        moveNodesBefore(nodes, target) {
            this.internalMoves++;
            try {
                gBrowser.moveTabsBefore(nodes, target);
            } finally {
                this.internalMoves--;
            }
        }

        moveNodesAfter(nodes, target) {
            this.internalMoves++;
            try {
                gBrowser.moveTabsAfter(nodes, target);
            } finally {
                this.internalMoves--;
            }
        }
    }


        return Tree;
    };
})();
