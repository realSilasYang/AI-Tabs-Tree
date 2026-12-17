/**
 * Tabs_Tree 渲染器 (Renderer)：缩进深度、可见性、折叠箭头、角标、引导线与状态徽点
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, window, document, gBrowser } = deps;
        const {
            ATTR, NODE_COMPUTED_ATTRS, INDENT_PX, TREE_COLORS, getFixedTreeColor, isOptEnabled,
            INCLUDE_PARENT_IN_COUNT, showNestedParentMarkers, resolveGroupColorHex,
            setAttr, setDepthVar, tabNeedsAttention, treeGuideElbowPath, isSidebarRtl,
        } = C;

    const APPEARANCE_FLAGS = [
        ["tt-hide-parent-marker", "showParentMarker", false],
        ["tt-hide-count", "showCollapsedCount", false],
        ["tt-hide-guides", "showGuideLines", false],
        ["tt-gray-guides", "tintGuideLines", false],
        ["tt-tint-count", "tintCollapsedCount", true],
    ];

    // =========================================================================
    // 【模块 2：渲染器 (Renderer)】 - 缩进、可见性、折叠箭头、角标与引导线
    // =========================================================================

    class Renderer {
        #tree;
        #treeColors = new WeakMap();
        #metrics = {
            tabCenter: 19,
            childTabCenter: 15,
            tabTwistyInset: 0,
            tabBgInset: 0,
            groupCenter: 19,
            groupTwistyInset: 0,
            groupBgInset: 0,
            groupInset: 4,
            groupInsetTop: 4,
            groupInsetBottom: 4,
        };
        /** 记录上一次渲染时每个标签的分屏同伴，用于关闭成员时平稳交接树关系。 */
        splitMates = new WeakMap();
        #animations = new Map();
        #lineAnimations = new Map();
        #flashAnimations = new Map();
        /** 记录本窗口中曾经被本渲染器设置过派生属性或装饰的节点/标签，避免每次 render() 扫描整棵浏览器 DOM。 */
        #renderedElements = new Set();
        #hasRendered = false;

        constructor(tree) {
            this.#tree = tree;
        }

        render(selectedNode, { animate = false } = {}) {
            const documentRoot = document.documentElement;
            for (const [flag, preference, value] of APPEARANCE_FLAGS) {
                documentRoot.toggleAttribute(flag, isOptEnabled(preference) === value);
            }
            documentRoot.toggleAttribute("tt-show-nested-parent-markers", showNestedParentMarkers());
            const fixedColor = getFixedTreeColor();
            if (documentRoot.style.getPropertyValue("--tt-fixed-tree-color") !== fixedColor) {
                if (fixedColor) {
                    documentRoot.style.setProperty("--tt-fixed-tree-color", fixedColor);
                } else {
                    documentRoot.style.removeProperty("--tt-fixed-tree-color");
                }
            }
            const tree = this.#tree;
            const info = new Map();
            const lastChild = new Map();

            for (const section of tree.sections()) {
                let stack = [];
                for (const el of section.children) {
                    if (tree.isTransparent(el)) {
                        continue;
                    }
                    if (!tree.isNode(el)) {
                        stack = [];
                        continue;
                    }
                    const parent = tree.parentOf(el);
                    const index = parent ? stack.lastIndexOf(parent) : -1;
                    if (tree.parentIdOf(el) && (!parent || index === -1)) {
                        // 自愈纠偏：父节点已不存在、跨工作区或顺序已脱离连续子树时，清理失效 tt-parent
                        tree.setParentId(el, null);
                    }
                    stack.length = index + 1;
                    info.set(el, {
                        depth: stack.length,
                        hidden: stack.some((n) => tree.isCollapsed(n)),
                        ancestors: [...stack],
                    });
                    lastChild.set(stack.at(-1) ?? section, el);
                    stack.push(el);
                }
            }

            const descendantCounts = new Map();
            const realDescendantCounts = new Map();
            const collapsedStatuses = new Map();
            const showStatusDot = isOptEnabled("statusDot", true);
            const includeParent = isOptEnabled(INCLUDE_PARENT_IN_COUNT, true);
            for (const [node, { ancestors, hidden }] of info) {
                const isVirtualDescendant = node.hasAttribute(ATTR.virtualGroup);
                for (const a of ancestors) {
                    descendantCounts.set(a, (descendantCounts.get(a) ?? 0) + 1);
                    if (!isVirtualDescendant) {
                        realDescendantCounts.set(a, (realDescendantCounts.get(a) ?? 0) + 1);
                    }
                }
                if (hidden && showStatusDot) {
                    this.#collectNodeStatusIntoAncestors(node, ancestors, collapsedStatuses);
                }
            }
            this.#assignTreeColors(info, descendantCounts);

            this.#measure([...info.keys()]);
            const hasLaterSibling = (node) => {
                const { ancestors } = info.get(node);
                return lastChild.get(ancestors.at(-1) ?? node.parentElement) !== node;
            };

            const order = new Map([...info.keys()].map((n, i) => [n, i]));
            const path = info.has(selectedNode)
                ? [...info.get(selectedNode).ancestors, selectedNode]
                : [];
            const pathIndex = new Map(path.map((n, i) => [n, i]));
            const activeColumns = (node, ancestors) =>
                ancestors.map((a) => {
                    const next = path[pathIndex.get(a) + 1];
                    if (!next) {
                        return 0;
                    }
                    const delta = order.get(node) - order.get(next);
                    return delta < 0 ? 1 : delta === 0 ? 2 : 0;
                });

            const prefersReducedMotion =
                !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
            const animateRows = animate && !prefersReducedMotion;
            const animateLines = this.#hasRendered && !prefersReducedMotion;
            const prevStates = new Map();
            if (animateRows) {
                for (const [node, { hidden }] of info) {
                    const wasHidden = node.hasAttribute(ATTR.hidden);
                    const running = this.#animations.get(node);
                    if (wasHidden !== hidden || (running && running.targetHidden !== hidden)) {
                        const rect =
                            !wasHidden || running
                                ? window.windowUtils.getBoundsWithoutFlushing(node)
                                : null;
                        const cs = rect && rect.height > 0 ? getComputedStyle(node) : null;
                        prevStates.set(node, {
                            wasHidden,
                            wasAnimating: !!running,
                            startHeight: cs ? parseFloat(cs.height) || rect.height : 0,
                            startOpacity: cs ? parseFloat(cs.opacity) : 0,
                            cs: cs
                                ? {
                                      marginTop: cs.marginTop,
                                      marginBottom: cs.marginBottom,
                                      paddingTop: cs.paddingTop,
                                      paddingBottom: cs.paddingBottom,
                                  }
                                : null,
                        });
                    }
                }
            }

            const pendingExpanding = [];
            const expanding = [];
            const collapsing = [];

            for (const [node, { depth, hidden, ancestors }] of info) {
                const count = descendantCounts.get(node) ?? 0;
                if (depth) {
                    setAttr(node, ATTR.depth, String(depth));
                } else {
                    node.removeAttribute(ATTR.depth);
                }
                setDepthVar(node, depth);
                node.toggleAttribute(ATTR.hasChildren, count > 0);
                if (!count && tree.hasCollapsedAttr(node)) {
                    tree.setCollapsedAttr(node, false);
                }

                const prev = prevStates.get(node);
                if (prev) {
                    if (!hidden) {
                        this.#cancelAnimation(node);
                        node.removeAttribute(ATTR.hidden);
                        pendingExpanding.push({ node, prev });
                    } else {
                        if (prev.startHeight > 0) {
                            node.setAttribute(ATTR.animating, "collapse");
                        }
                        this.#cancelAnimation(node, { keepAttr: prev.startHeight > 0 });
                        node.setAttribute(ATTR.hidden, "");
                        if (prev.startHeight > 0) {
                            collapsing.push({ node, prev });
                        }
                    }
                } else {
                    const running = this.#animations.get(node);
                    if (running && running.targetHidden !== hidden) {
                        this.#cancelAnimation(node);
                    }
                    node.toggleAttribute(ATTR.hidden, hidden);
                }

                const lead = tree.leadOf(node);
                const members = tree.membersOf(node);
                const root = ancestors[0] ?? node;
                const rootLead = root ? tree.leadOf(root) : null;
                const rawUserTreeColor =
                    rootLead?.getAttribute?.(ATTR.customTreeColor) ||
                    root?.getAttribute?.(ATTR.customTreeColor) ||
                    "";
                const userTreeColor = rawUserTreeColor ? resolveGroupColorHex(rawUserTreeColor) : "";
                const rawVirtualGroupColor = rootLead?.getAttribute?.(ATTR.virtualGroupColor) || "";
                const virtualGroupColor = rawVirtualGroupColor
                    ? resolveGroupColorHex(rawVirtualGroupColor)
                    : "";
                const color =
                    descendantCounts.has(root) ||
                    Boolean(userTreeColor || virtualGroupColor) ||
                    node.hasAttribute(ATTR.virtualGroup)
                        ? userTreeColor || virtualGroupColor || TREE_COLORS[this.#treeColors.get(root)] || ""
                        : "";
                if (lead) {
                    if (lead.style.getPropertyValue("--tt-custom-tree-color") !== userTreeColor) {
                        if (userTreeColor) {
                            lead.style.setProperty("--tt-custom-tree-color", userTreeColor);
                        } else {
                            lead.style.removeProperty("--tt-custom-tree-color");
                        }
                    }
                    if (lead.style.getPropertyValue("--tt-tree-color") !== color) {
                        if (color) {
                            lead.style.setProperty("--tt-tree-color", color);
                        } else {
                            lead.style.removeProperty("--tt-tree-color");
                        }
                    }
                }
                this.#renderedElements.add(node);
                for (const member of members) {
                    this.#renderedElements.add(member);
                    this.splitMates.set(
                        member,
                        members.length > 1 ? members.filter((m) => m !== member) : []
                    );
                    if (member !== node) {
                        this.#clearComputed(member);
                    }
                    if (member !== lead) {
                        this.#removeDecorations(member);
                    }
                }
                const realCount = realDescendantCounts.get(node) ?? 0;
                const isNodeCollapsed = tree.isCollapsed(node);
                const needsGuides = ancestors.length > 0 || (count > 0 && !isNodeCollapsed);
                this.#decorate(
                    node,
                    count,
                    isNodeCollapsed,
                    ancestors,
                    needsGuides ? [...ancestors.slice(1), node].map(hasLaterSibling) : null,
                    needsGuides
                        ? {
                              columns: activeColumns(node, ancestors),
                              stub: pathIndex.has(node) && node !== selectedNode,
                          }
                        : null,
                    {
                        animateLines,
                        includeParent,
                        realCount,
                        skipLineAnim: !!prev,
                        childStatus: collapsedStatuses.get(node) ?? null,
                    }
                );
            }

            if (pendingExpanding.length) {
                for (const { node, prev } of pendingExpanding) {
                    const targetCs = getComputedStyle(node);
                    const targetRect = node.getBoundingClientRect();
                    const csHeight = parseFloat(targetCs.height);
                    const targetHeight =
                        Number.isFinite(csHeight) && csHeight > 0
                            ? csHeight
                            : targetRect.height;
                    if (targetHeight > 0) {
                        expanding.push({
                            node,
                            prev,
                            targetHeight,
                            targetCs: {
                                marginTop: targetCs.marginTop,
                                marginBottom: targetCs.marginBottom,
                                paddingTop: targetCs.paddingTop,
                                paddingBottom: targetCs.paddingBottom,
                            },
                        });
                    }
                }
            }

            if (expanding.length) {
                expanding.forEach((item, idx) =>
                    this.#runVisibilityAnimation(item, true, Math.min(idx * 14, 56))
                );
            }
            if (collapsing.length) {
                collapsing.forEach((item, idx) =>
                    this.#runVisibilityAnimation(
                        item,
                        false,
                        Math.min((collapsing.length - 1 - idx) * 8, 32)
                    )
                );
            }

            // 仅清理曾由本渲染器渲染/装饰过、但本轮已脱离树区或被移除的元素，避免全文档 querySelectorAll
            for (const el of [...this.#renderedElements]) {
                if (!el.isConnected) {
                    this.#cancelAnimation(el);
                    this.#cancelFlashAnimation(el);
                    this.#cancelGuideAnimations(el.querySelector?.(":scope > .tt-guides"));
                    this.#renderedElements.delete(el);
                    continue;
                }
                if (!info.has(el) && !(gBrowser.isTab(el) && info.has(tree.nodeOf(el)))) {
                    // 正在播放原生关闭退场动画的标签保留当前缩进/折叠角标/树线，避免首帧属性清理触发左跳或角标闪烁
                    const isClosingEl =
                        el.closing || (gBrowser.isTabGroup(el) && tree.isTransparent(el));
                    if (isClosingEl) {
                        this.#cancelAnimation(el);
                        this.#cancelFlashAnimation(el);
                        this.#cancelGuideAnimations(el.querySelector?.(":scope > .tt-guides"));
                        continue;
                    }
                    this.#clearComputed(el);
                    this.#removeDecorations(el);
                    for (const ov of el.querySelectorAll?.(
                        ".tt-twisty, .tt-status-dot, .tt-child-audio, .tt-count"
                    ) || []) {
                        ov.remove();
                    }
                    this.#renderedElements.delete(el);
                }
            }
            if (info.size) {
                this.#hasRendered = true;
            }
        }

        /** 在每个工作区内优先保留已有配色，再给新树分配使用次数最少的颜色。 */
        #assignTreeColors(info, descendantCounts) {
            const rootsBySection = new Map();
            for (const [node, { ancestors }] of info) {
                if (!ancestors.length && descendantCounts.has(node)) {
                    const section = node.parentElement;
                    if (!rootsBySection.has(section)) {
                        rootsBySection.set(section, []);
                    }
                    rootsBySection.get(section).push(node);
                }
            }
            for (const roots of rootsBySection.values()) {
                const usage = new Array(TREE_COLORS.length).fill(0);
                const maxUsage = Math.ceil(roots.length / TREE_COLORS.length);
                const unassigned = [];
                for (const root of roots) {
                    const index = this.#treeColors.get(root);
                    if (index === undefined || usage[index] >= maxUsage) {
                        unassigned.push(root);
                    } else {
                        usage[index]++;
                    }
                }
                for (const root of unassigned) {
                    const index = usage.indexOf(Math.min(...usage));
                    this.#treeColors.set(root, index);
                    usage[index]++;
                }
            }
        }

        /** 清除所有渲染装饰（保留 tt-parent / tt-collapsed 以便重新启用时恢复）。 */
        clear() {
            this.#hasRendered = false;
            for (const node of [...this.#animations.keys()]) {
                this.#cancelAnimation(node);
            }
            for (const line of [...this.#lineAnimations.keys()]) {
                this.#cancelLineAnimation(line);
            }
            for (const anim of this.#flashAnimations.values()) {
                try {
                    anim.cancel();
                } catch (_) {}
            }
            this.#flashAnimations.clear();
            for (const el of this.#renderedElements) {
                this.#clearComputed(el);
                this.#removeDecorations(el);
            }
            this.#renderedElements.clear();
            // 卸载兜底全量清扫：清除可能由入场标记残留的 tt-entering 或外部装饰节点
            for (const el of document.querySelectorAll(
                "[tt-depth], [tt-has-children], [tt-hidden], [tt-animating], [tt-entering], [tt-twisty], [tt-guides], [tt-child-status], [tt-drop-target], [tt-twisty-hover], [tt-collapsed-tab-hover]"
            )) {
                this.#clearComputed(el);
                this.#removeDecorations(el);
            }
            for (const el of document.querySelectorAll(
                ".tt-twisty, .tt-count, .tt-status-dot, .tt-child-audio, .tt-folder-icon, .tt-guides"
            )) {
                el.remove();
            }
            document.documentElement.style.removeProperty("--tt-twisty-inset");
            document.documentElement.style.removeProperty("--tt-bg-bottom-inset");
            document.documentElement.style.removeProperty("--tt-fixed-tree-color");
            document.documentElement.removeAttribute("tt-show-nested-parent-markers");
            document.documentElement.removeAttribute("tt-collapsed-count-hover");
            for (const [flag] of APPEARANCE_FLAGS) {
                document.documentElement.removeAttribute(flag);
            }
        }

        #runVisibilityAnimation(item, expanding, delay) {
            const { node, prev } = item;
            if (typeof node.animate !== "function") {
                node.removeAttribute(ATTR.animating);
                return;
            }
            node.setAttribute(ATTR.animating, expanding ? "expand" : "collapse");

            const duration = expanding ? 200 : 175;
            const easing = expanding
                ? "cubic-bezier(0.22, 1, 0.36, 1)"
                : "cubic-bezier(0.4, 0, 0.2, 1)";
            const zeroBox = {
                marginTop: "0px",
                marginBottom: "0px",
                paddingTop: "0px",
                paddingBottom: "0px",
            };

            const fromFrame = expanding
                ? {
                      height: `${prev.wasAnimating ? prev.startHeight : 0}px`,
                      ...(prev.wasAnimating && prev.cs ? prev.cs : zeroBox),
                      opacity: prev.wasAnimating ? prev.startOpacity : 0,
                  }
                : {
                      height: `${prev.startHeight}px`,
                      ...(prev.cs || zeroBox),
                      opacity: prev.startOpacity || 1,
                  };

            const toFrame = expanding
                ? {
                      height: `${item.targetHeight}px`,
                      ...item.targetCs,
                      opacity: 1,
                  }
                : {
                      height: "0px",
                      ...zeroBox,
                      opacity: 0,
                  };

            const anim = node.animate([fromFrame, toFrame], {
                duration,
                delay,
                easing,
                fill: "both",
            });

            const innerAnims = [...node.querySelectorAll(".tab-stack")].map((stack) =>
                stack.animate(
                    expanding
                        ? [{ transform: "translateY(-5px)" }, { transform: "translateY(0px)" }]
                        : [{ transform: "translateY(0px)" }, { transform: "translateY(-5px)" }],
                    { duration, delay, easing, fill: "both" }
                )
            );
            const lead = this.#tree.leadOf(node);
            const lineAnims = [];
            if (lead) {
                for (const line of lead.querySelectorAll(
                    ":scope > .tt-guides > .tt-line:not([data-exiting])"
                )) {
                    this.#cancelLineAnimation(line);
                    lineAnims.push(
                        line.animate(
                            this.#lineKeyframes(line.getAttribute("kind"), expanding),
                            { duration, delay, easing, fill: "both" }
                        )
                    );
                }
            }

            const record = { anim, innerAnims, lineAnims, targetHidden: !expanding };
            this.#animations.set(node, record);

            const cleanup = () => {
                if (this.#animations.get(node) !== record) {
                    return;
                }
                this.#animations.delete(node);
                node.removeAttribute(ATTR.animating);
                try {
                    gBrowser.tabContainer?._invalidateCachedVisibleTabs?.();
                } catch (_) {}
                for (const a of [...innerAnims, ...lineAnims]) {
                    try {
                        a.cancel();
                    } catch (_) {}
                }
                try {
                    anim.cancel();
                } catch (_) {}
            };
            anim.onfinish = cleanup;
            anim.oncancel = cleanup;
        }

        hasActiveAnimations() {
            return this.#animations.size > 0;
        }

        whenAnimationsSettled() {
            if (!this.#animations.size) {
                return Promise.resolve();
            }
            const pending = [];
            for (const rec of this.#animations.values()) {
                if (rec?.anim?.finished) {
                    pending.push(rec.anim.finished.catch(() => {}));
                }
            }
            return pending.length ? Promise.all(pending).then(() => {}) : Promise.resolve();
        }

        #cancelAnimation(node, { keepAttr = false } = {}) {
            const record = this.#animations.get(node);
            if (record) {
                this.#animations.delete(node);
                for (const a of [...record.innerAnims, ...(record.lineAnims ?? [])]) {
                    try {
                        a.cancel();
                    } catch (_) {}
                }
                try {
                    record.anim.cancel();
                } catch (_) {}
            }
            if (!keepAttr) {
                node.removeAttribute(ATTR.animating);
            }
        }

        #cancelFlashAnimation(node) {
            const anim = this.#flashAnimations.get(node);
            if (!anim) {
                return;
            }
            this.#flashAnimations.delete(node);
            try {
                anim.cancel();
            } catch (_) {}
        }

        #clearComputed(el) {
            this.#cancelAnimation(el);
            this.#cancelFlashAnimation(el);
            for (const attr of NODE_COMPUTED_ATTRS) {
                el.removeAttribute(attr);
            }
            el.removeAttribute(ATTR.dropTarget);
            el.removeAttribute("tt-twisty-hover");
            el.removeAttribute("tt-collapsed-tab-hover");
            setDepthVar(el, 0);
            el.style.removeProperty("--tt-twisty-inset");
        }

        #removeDecorations(tab) {
            tab.style.removeProperty("--tt-custom-tree-color");
            tab.style.removeProperty("--tt-tree-color");
            tab.removeAttribute(ATTR.twisty);
            tab.removeAttribute(ATTR.childStatus);
            tab.removeAttribute(ATTR.guides);
            const guides = tab.querySelector(":scope > .tt-guides");
            if (guides) {
                this.#cancelGuideAnimations(guides);
                guides.remove();
            }
        }

        #collectNodeStatusIntoAncestors(node, ancestors, collapsedStatuses) {
            const tree = this.#tree;
            let sound = false;
            let blocked = false;
            let attention = false;
            for (const tab of tree.membersOf(node)) {
                if (!tab.hasAttribute("muted")) {
                    if (tab.hasAttribute("soundplaying")) {
                        sound = true;
                    }
                    if (tab.hasAttribute("activemedia-blocked")) {
                        blocked = true;
                    }
                }
                if (tabNeedsAttention(tab)) {
                    attention = true;
                }
                if (sound && blocked && attention) {
                    break;
                }
            }
            if (!sound && !blocked && !attention) {
                return;
            }
            for (const anc of ancestors) {
                if (!tree.isCollapsed(anc)) {
                    continue;
                }
                let entry = collapsedStatuses.get(anc);
                if (!entry) {
                    entry = { sound: false, blocked: false, attention: false };
                    collapsedStatuses.set(anc, entry);
                }
                if (sound) {
                    entry.sound = true;
                }
                if (blocked) {
                    entry.blocked = true;
                }
                if (attention) {
                    entry.attention = true;
                }
            }
        }

        /** 为折叠父标签挂载图标角标/状态点及关闭按钮位置的胶囊计数角标，并保证迁移后的位置幂等。 */
        #ensureTabOverlays(tab) {
            const icon = tab.querySelector(".tab-icon-stack");
            if (icon) {
                if (!icon.querySelector(".tt-twisty")) {
                    const twisty = document.createXULElement("image");
                    twisty.className = "tt-twisty";
                    const dot = document.createElement("span");
                    dot.className = "tt-status-dot";
                    const audio = document.createXULElement("image");
                    audio.className = "tt-child-audio";
                    audio.setAttribute("role", "presentation");
                    icon.append(twisty, dot, audio);
                } else {
                    if (!icon.querySelector(".tt-status-dot")) {
                        const dot = document.createElement("span");
                        dot.className = "tt-status-dot";
                        icon.append(dot);
                    }
                    if (!icon.querySelector(".tt-child-audio")) {
                        const audio = document.createXULElement("image");
                        audio.className = "tt-child-audio";
                        audio.setAttribute("role", "presentation");
                        icon.append(audio);
                    }
                }
            }
            const content = tab.querySelector(".tab-content") || icon;
            if (!content) {
                return;
            }
            let badge = tab.querySelector(".tt-count");
            if (!badge) {
                badge = document.createElement("span");
                badge.className = "tt-count";
            }
            const closeAnchor = content.querySelector(".tab-close-button, .tab-reset-button");
            if (closeAnchor) {
                if (badge.parentNode !== content || badge.nextElementSibling !== closeAnchor) {
                    closeAnchor.before(badge);
                }
            } else if (badge.parentNode !== content) {
                content.append(badge);
            }
        }

        #applyChildStatus(tab, collapsed, childStatus) {
            if (
                !collapsed ||
                !childStatus ||
                (!childStatus.sound && !childStatus.blocked && !childStatus.attention)
            ) {
                tab.removeAttribute(ATTR.childStatus);
                return;
            }
            const tokens = [];
            if (childStatus.sound) tokens.push("sound");
            if (childStatus.blocked) tokens.push("blocked");
            if (childStatus.attention) tokens.push("attention");
            setAttr(tab, ATTR.childStatus, tokens.join(" "));
        }

        /** 轻量增量刷新所有折叠父节点的子标签音频/提醒徽点，避免触发全树重排或持久写盘。 */
        refreshStatusDots() {
            const tree = this.#tree;
            const collapsedStatuses = new Map();
            const showStatusDot = isOptEnabled("statusDot", true);
            const nodes = [];
            for (const section of tree.sections()) {
                let stack = [];
                for (const el of section.children) {
                    if (tree.isTransparent(el)) {
                        continue;
                    }
                    if (!tree.isNode(el)) {
                        stack = [];
                        continue;
                    }
                    const parent = tree.parentOf(el);
                    const index = parent ? stack.lastIndexOf(parent) : -1;
                    stack.length = index + 1;
                    nodes.push(el);
                    if (showStatusDot && stack.some((n) => tree.isCollapsed(n))) {
                        this.#collectNodeStatusIntoAncestors(el, stack, collapsedStatuses);
                    }
                    stack.push(el);
                }
            }
            for (const node of nodes) {
                const lead = tree.leadOf(node);
                if (!lead) {
                    continue;
                }
                const collapsed = tree.isCollapsed(node) && lead.hasAttribute(ATTR.twisty);
                const status = collapsed ? (collapsedStatuses.get(node) ?? null) : null;
                if (status) {
                    this.#ensureTabOverlays(lead);
                }
                this.#applyChildStatus(lead, collapsed, status);
            }
        }

        /** 用统一 stroke-width="2" 的 SVG 矢量为所有引导线绘制一致线宽与光滑圆角端帽。 */
        #syncLineSvg(el, kind, width) {
            const svgNS = "http://www.w3.org/2000/svg";
            const tag = kind === "full" ? "line" : "path";
            let svg = el.firstElementChild;
            let shape = svg?.firstElementChild;
            if (!svg || svg.localName !== "svg" || !shape || shape.localName !== tag) {
                svg = document.createElementNS(svgNS, "svg");
                svg.setAttribute("class", "tt-line-svg");
                svg.setAttribute("aria-hidden", "true");
                shape = document.createElementNS(svgNS, tag);
                svg.append(shape);
                el.replaceChildren(svg);
            }
            if (kind === "full") {
                setAttr(svg, "width", "2");
                setAttr(svg, "height", "100%");
                setAttr(shape, "x1", "1");
                setAttr(shape, "y1", "0");
                setAttr(shape, "x2", "1");
                setAttr(shape, "y2", "100%");
                return;
            }
            if (kind === "stub") {
                setAttr(svg, "width", "2");
                setAttr(svg, "height", "64");
                setAttr(svg, "viewBox", "0 0 2 64");
                setAttr(shape, "d", "M 1 1 V 64");
                return;
            }
            const svgW = Math.max(5, Number(width) || 5);
            const svgH = 512;
            setAttr(svg, "width", String(svgW));
            setAttr(svg, "height", String(svgH));
            setAttr(svg, "viewBox", `0 0 ${svgW} ${svgH}`);
            setAttr(shape, "d", treeGuideElbowPath(svgW, svgH));
        }

        #lineKeyframes(kind, growing) {
            if (kind === "elbow") {
                const rtl = isSidebarRtl();
                const startClip = rtl
                    ? "inset(0% 0% 100% calc(100% - 2px))"
                    : "inset(0% calc(100% - 2px) 100% 0%)";
                const midClip = rtl
                    ? "inset(0% 0% 0% calc(100% - 2px))"
                    : "inset(0% calc(100% - 2px) 0% 0%)";
                return growing
                    ? [
                          { clipPath: startClip, opacity: 0, offset: 0 },
                          { clipPath: midClip, opacity: 0.7, offset: 0.48 },
                          { clipPath: "inset(0% 0% 0% 0%)", opacity: 1, offset: 1 },
                      ]
                    : [
                          { clipPath: "inset(0% 0% 0% 0%)", opacity: 1, offset: 0 },
                          { clipPath: midClip, opacity: 0.16, offset: 0.78 },
                          { clipPath: startClip, opacity: 0, offset: 1 },
                      ];
            }
            return growing
                ? [
                      { clipPath: "inset(0% 0% 100% 0%)", opacity: 0 },
                      { clipPath: "inset(0% 0% 0% 0%)", opacity: 1 },
                  ]
                : [
                      { clipPath: "inset(0% 0% 0% 0%)", opacity: 1, offset: 0 },
                      { clipPath: "inset(0% 0% 60% 0%)", opacity: 0.22, offset: 0.65 },
                      { clipPath: "inset(0% 0% 100% 0%)", opacity: 0, offset: 1 },
                  ];
        }

        #cancelLineAnimation(el) {
            const record = this.#lineAnimations.get(el);
            if (!record) {
                return null;
            }
            this.#lineAnimations.delete(el);
            try {
                record.anim.cancel();
            } catch (_) {}
            return record;
        }

        #cancelGuideAnimations(guides) {
            if (!guides) {
                return;
            }
            for (const line of guides.querySelectorAll(".tt-line")) {
                this.#cancelLineAnimation(line);
            }
        }

        #startLineEnter(el) {
            if (typeof el.animate !== "function") {
                return;
            }
            this.#cancelLineAnimation(el);
            const kind = el.getAttribute("kind");
            const duration = kind === "elbow" ? 215 : kind === "stub" ? 140 : 185;
            const anim = el.animate(this.#lineKeyframes(kind, true), {
                duration,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "none",
            });
            const record = { anim, exiting: false };
            this.#lineAnimations.set(el, record);
            const cleanup = () => {
                if (this.#lineAnimations.get(el) === record) {
                    this.#lineAnimations.delete(el);
                }
            };
            anim.onfinish = cleanup;
            anim.oncancel = cleanup;
        }

        #startLineExit(el, guides, tab) {
            if (typeof el.animate !== "function" || !guides.isConnected) {
                this.#cancelLineAnimation(el);
                el.remove();
                return;
            }
            const kind = el.getAttribute("kind");
            const prevRecord = this.#lineAnimations.get(el);
            const wasEntering = prevRecord && !prevRecord.exiting;
            let interruptedStart = null;
            let enterProgress = 1;
            if (wasEntering) {
                const cs = getComputedStyle(el);
                const startOpacity = parseFloat(cs.opacity);
                const p = prevRecord.anim.effect?.getComputedTiming?.()?.progress;
                if (Number.isFinite(p)) {
                    enterProgress = p;
                }
                if (cs.clipPath?.startsWith("inset(") && Number.isFinite(startOpacity)) {
                    interruptedStart = { clipPath: cs.clipPath, opacity: startOpacity };
                }
            }
            this.#cancelLineAnimation(el);

            const frames = this.#lineKeyframes(kind, false);
            let keyframes = frames;
            let duration = kind === "elbow" ? 250 : kind === "stub" ? 185 : 210;
            if (interruptedStart) {
                if (kind === "elbow" && enterProgress > 0.45) {
                    const midClip = isSidebarRtl()
                        ? "inset(0% 0% 0% calc(100% - 2px))"
                        : "inset(0% calc(100% - 2px) 0% 0%)";
                    keyframes = [
                        interruptedStart,
                        {
                            clipPath: midClip,
                            opacity: Math.min(interruptedStart.opacity, 0.16),
                            offset: 0.72,
                        },
                        frames.at(-1),
                    ];
                } else {
                    keyframes = [interruptedStart, frames.at(-1)];
                }
                duration = Math.max(130, Math.round(duration * enterProgress));
            }
            const anim = el.animate(keyframes, {
                duration,
                easing: "cubic-bezier(0.42, 0, 0.58, 1)",
                fill: "forwards",
            });
            el.dataset.exiting = "1";
            const record = { anim, exiting: true };
            this.#lineAnimations.set(el, record);
            const cleanup = () => {
                if (this.#lineAnimations.get(el) !== record) {
                    return;
                }
                this.#lineAnimations.delete(el);
                el.remove();
                try {
                    anim.cancel();
                } catch (_) {}
                if (!guides.children.length && guides.dataset.segments === "[]") {
                    guides.remove();
                    tab.removeAttribute(ATTR.guides);
                }
            };
            anim.onfinish = cleanup;
            anim.oncancel = cleanup;
        }

        #decorate(
            node,
            count,
            collapsed,
            ancestors,
            continues,
            active,
            { animateLines = false, includeParent, realCount = count, skipLineAnim = false, childStatus = null }
        ) {
            const tab = this.#tree.leadOf(node);
            if (!tab) return;

            if (!gBrowser.isTab(node)) {
                const desiredInset =
                    this.#metrics.groupTwistyInset !== this.#metrics.tabTwistyInset
                        ? `${this.#metrics.groupTwistyInset}px`
                        : "";
                if (tab.style.getPropertyValue("--tt-twisty-inset") !== desiredInset) {
                    if (desiredInset) {
                        tab.style.setProperty("--tt-twisty-inset", desiredInset);
                    } else {
                        tab.style.removeProperty("--tt-twisty-inset");
                    }
                }
            }

            if (count) {
                this.#ensureTabOverlays(tab);
                setAttr(tab, ATTR.twisty, collapsed ? "closed" : "open");
                const badge = tab.querySelector(".tt-count");
                const isVirtualSelf = node.hasAttribute(ATTR.virtualGroup) || tab.hasAttribute(ATTR.virtualGroup);
                const total = includeParent && !isVirtualSelf ? realCount + 1 : realCount;
                const text = total <= 0 ? "" : total > 99 ? "99+" : String(total);
                if (badge && badge.textContent !== text) {
                    badge.textContent = text;
                }
                this.#applyChildStatus(tab, collapsed, childStatus);
            } else {
                tab.removeAttribute(ATTR.twisty);
                tab.removeAttribute(ATTR.childStatus);
            }

            const depth = ancestors.length;
            const stub = count > 0 && !collapsed;
            let guides = tab.querySelector(":scope > .tt-guides");
            const canAnimateLines =
                animateLines &&
                !skipLineAnim &&
                !node.hasAttribute(ATTR.hidden) &&
                tab.isConnected &&
                typeof Element.prototype.animate === "function";

            if (!depth && !stub) {
                if (!guides) {
                    tab.removeAttribute(ATTR.guides);
                    return;
                }
                const activeLines = [
                    ...guides.querySelectorAll(":scope > .tt-line:not([data-exiting])"),
                ];
                guides.dataset.segments = "[]";
                if (!canAnimateLines || guides.dataset.depth !== "0") {
                    this.#cancelGuideAnimations(guides);
                    guides.remove();
                    tab.removeAttribute(ATTR.guides);
                    return;
                }
                for (const el of activeLines) {
                    this.#startLineExit(el, guides, tab);
                }
                if (!guides.children.length) {
                    guides.remove();
                    tab.removeAttribute(ATTR.guides);
                }
                return;
            }

            const metrics = this.#metrics;
            const centerOf = (n) =>
                gBrowser.isTab(n)
                    ? n.hasAttribute(ATTR.depth)
                        ? metrics.childTabCenter
                        : metrics.tabCenter
                    : metrics.groupCenter;
            const edgeOf = (n) => (gBrowser.isTab(n) ? metrics.tabBgInset : metrics.groupBgInset);
            const isTab = gBrowser.isTab(node);
            const inset = isTab ? 0 : metrics.groupInset;
            const insetTop = isTab ? 0 : metrics.groupInsetTop;
            const insetBottom = isTab ? 0 : metrics.groupInsetBottom;
            const ownCenter = depth * INDENT_PX + centerOf(node);

            const segments = [];
            for (let k = 0; k < depth - 1; k++) {
                if (continues[k]) {
                    segments.push([
                        k * INDENT_PX + centerOf(ancestors[k]),
                        "full",
                        active.columns[k] === 1,
                    ]);
                }
            }
            const ownColumn = active.columns[depth - 1];
            if (depth) {
                const x = (depth - 1) * INDENT_PX + centerOf(ancestors.at(-1));
                if (continues[depth - 1]) {
                    segments.push([x, "full", ownColumn === 1]);
                }
                if (!continues[depth - 1] || ownColumn === 2) {
                    const elbowEnd = depth * INDENT_PX + edgeOf(node);
                    segments.push([
                        x,
                        "elbow",
                        ownColumn === 2,
                        Math.max(5, Math.round(elbowEnd - (x - 1)) - 1),
                    ]);
                }
            }
            if (stub) {
                segments.push([ownCenter, "stub", active.stub]);
            }

            const css =
                `inset-inline-start:${-(depth * INDENT_PX + inset)}px;width:${ownCenter + 2}px;` +
                `top:${-insetTop}px;bottom:${-insetBottom}px`;

            const isNewGuides = !guides;
            if (!guides) {
                guides = document.createElement("div");
                guides.className = "tt-guides";
                tab.append(guides);
            }
            const depthKey = String(depth);
            const depthChanged = !isNewGuides && guides.dataset.depth !== depthKey;
            if (isNewGuides || depthChanged) {
                guides.dataset.depth = depthKey;
            }
            if (isNewGuides || guides.dataset.css !== css) {
                guides.dataset.css = css;
                guides.style.cssText = css;
            }
            if (depthChanged) {
                this.#cancelGuideAnimations(guides);
                guides.replaceChildren();
                delete guides.dataset.segments;
            }

            const signature = JSON.stringify(segments);
            if (guides.dataset.segments !== signature || skipLineAnim) {
                guides.dataset.segments = signature;

                const keptByKey = new Map();
                const exitingByKey = new Map();
                for (const el of guides.querySelectorAll(":scope > .tt-line")) {
                    const key = el.dataset.key;
                    if (!key) {
                        this.#cancelLineAnimation(el);
                        el.remove();
                    } else if (el.hasAttribute("data-exiting")) {
                        const list = exitingByKey.get(key);
                        if (list) {
                            list.push(el);
                        } else {
                            exitingByKey.set(key, [el]);
                        }
                    } else {
                        keptByKey.set(key, el);
                    }
                }

                const nextActive = [];
                const newlyAdded = [];
                for (const [x, kind, lit, width] of segments) {
                    const key = `${kind}:${x}`;
                    const staleExiting = exitingByKey.get(key);
                    if (staleExiting) {
                        for (const old of staleExiting) {
                            this.#cancelLineAnimation(old);
                            old.remove();
                        }
                        exitingByKey.delete(key);
                    }
                    let el = keptByKey.get(key);
                    if (el) {
                        keptByKey.delete(key);
                        el.toggleAttribute("lit", lit);
                        if (width) {
                            el.style.width = `${width}px`;
                        } else {
                            el.style.removeProperty("width");
                        }
                    } else {
                        el = document.createElement("div");
                        el.className = "tt-line";
                        el.dataset.key = key;
                        el.setAttribute("kind", kind);
                        el.toggleAttribute("lit", lit);
                        el.style.insetInlineStart = `${x - 1}px`;
                        if (width) {
                            el.style.width = `${width}px`;
                        }
                        newlyAdded.push(el);
                    }
                    this.#syncLineSvg(el, kind, width);
                    nextActive.push(el);
                }

                for (const old of keptByKey.values()) {
                    if (canAnimateLines) {
                        this.#startLineExit(old, guides, tab);
                    } else {
                        this.#cancelLineAnimation(old);
                        old.remove();
                    }
                }

                let anchor = null;
                for (let i = nextActive.length - 1; i >= 0; i--) {
                    const el = nextActive[i];
                    if (el.parentNode !== guides) {
                        guides.insertBefore(el, anchor);
                    }
                    anchor = el;
                }

                if (canAnimateLines) {
                    for (const el of newlyAdded) {
                        this.#startLineEnter(el);
                    }
                } else if (skipLineAnim) {
                    for (const el of [
                        ...guides.querySelectorAll(":scope > .tt-line[data-exiting]"),
                    ]) {
                        this.#cancelLineAnimation(el);
                        el.remove();
                    }
                }
            }
            setAttr(tab, ATTR.guides, "true");
        }

        #measure(nodes) {
            const bounds = (el) => window.windowUtils.getBoundsWithoutFlushing(el);
            const isRtl = isSidebarRtl();
            const iconMetrics = (node, lead) => {
                const image = lead.querySelector(".tab-icon-image");
                const rect = image && bounds(image);
                if (!rect?.width) {
                    return null;
                }
                const nodeRect = bounds(node);
                const iconMidX = rect.left + rect.width / 2;
                const center = isRtl ? nodeRect.right - iconMidX : iconMidX - nodeRect.left;
                const stack = lead.querySelector(".tab-icon-stack");
                const stackRect = stack && bounds(stack);
                const twistyInset = stackRect?.width
                    ? Math.round(
                          (isRtl ? stackRect.right - iconMidX : iconMidX - stackRect.left) - 8
                      )
                    : 0;
                const bg =
                    lead.querySelector(".tab-background") ?? node.querySelector(".tab-background");
                const bgRect = bg && bounds(bg);
                const bgInset = bgRect?.width
                    ? Math.max(
                          0,
                          Math.round(isRtl ? nodeRect.right - bgRect.right : bgRect.left - nodeRect.left)
                      )
                    : 0;
                const bgBottomInset = bgRect?.height
                    ? Math.max(0, Math.round(nodeRect.bottom - bgRect.bottom))
                    : 0;
                return { center, twistyInset, bgInset, bgBottomInset };
            };
            // 单趟分别挑选顶层根标签、带父级子标签与分屏容器的静态代表元素，确保根/子各自对齐图标中心
            let idealRoot = null;
            let unselectedRoot = null;
            let anyRoot = null;
            let idealChild = null;
            let unselectedChild = null;
            let anyChild = null;
            let group = null;
            for (const n of nodes) {
                if (n.hasAttribute(ATTR.hidden) || n.hasAttribute(ATTR.animating)) {
                    continue;
                }
                if (gBrowser.isTab(n)) {
                    const isChild = n.hasAttribute(ATTR.depth);
                    const isStatic =
                        !n.selected &&
                        !n.hasAttribute("pending") &&
                        !n.hasAttribute("busy") &&
                        !n.hasAttribute("soundplaying") &&
                        !n.matches?.(":hover, :active");
                    if (isChild) {
                        if (!anyChild) anyChild = n;
                        if (!n.selected && !unselectedChild) unselectedChild = n;
                        if (!idealChild && isStatic) idealChild = n;
                    } else {
                        if (!anyRoot) anyRoot = n;
                        if (!n.selected && !unselectedRoot) unselectedRoot = n;
                        if (!idealRoot && isStatic) idealRoot = n;
                    }
                } else if (!group) {
                    group = n;
                }
                if (idealRoot && idealChild && group) {
                    break;
                }
            }
            const rootTab = idealRoot ?? unselectedRoot ?? anyRoot;
            const childTab = idealChild ?? unselectedChild ?? anyChild;
            const tabInfo = rootTab && iconMetrics(rootTab, rootTab);
            const childInfo = childTab && iconMetrics(childTab, childTab);
            if (tabInfo) {
                this.#metrics.tabCenter = Math.round(tabInfo.center);
                this.#metrics.tabTwistyInset = tabInfo.twistyInset;
                this.#metrics.tabBgInset = tabInfo.bgInset;
                const insetStr = `${tabInfo.twistyInset}px`;
                if (document.documentElement.style.getPropertyValue("--tt-twisty-inset") !== insetStr) {
                    document.documentElement.style.setProperty("--tt-twisty-inset", insetStr);
                }
                const bottomStr = `${tabInfo.bgBottomInset}px`;
                if (
                    document.documentElement.style.getPropertyValue("--tt-bg-bottom-inset") !==
                    bottomStr
                ) {
                    document.documentElement.style.setProperty("--tt-bg-bottom-inset", bottomStr);
                }
            }
            if (childInfo) {
                this.#metrics.childTabCenter = Math.round(childInfo.center);
            } else if (tabInfo) {
                // 首个子标签尚未完成重排前，按左内距空白微调后的几何偏移即时推算中心，避免首帧错位
                const halfGap = Math.max(0, (tabInfo.center - tabInfo.bgInset - 8) / 2);
                this.#metrics.childTabCenter = Math.round(tabInfo.center - halfGap + 0.75);
            }
            const lead = group && this.#tree.leadOf(group);
            const groupInfo = lead && iconMetrics(group, lead);
            if (groupInfo) {
                const leadRect = bounds(lead);
                const groupRect = bounds(group);
                Object.assign(this.#metrics, {
                    groupCenter: Math.round(groupInfo.center),
                    groupTwistyInset: groupInfo.twistyInset,
                    groupBgInset: groupInfo.bgInset,
                    groupInset: Math.round(
                        isRtl ? groupRect.right - leadRect.right : leadRect.left - groupRect.left
                    ),
                    groupInsetTop: Math.round(leadRect.top - groupRect.top),
                    groupInsetBottom: Math.round(groupRect.bottom - leadRect.bottom),
                });
            }
        }

        /** 在已折叠父节点的数量统计徽标上播放一次放大与阴影脉冲，提醒用户后台新加入了子标签。 */
        flashNode(node) {
            if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
                return;
            }
            const tab = this.#tree.leadOf(node);
            const badge = tab?.querySelector(".tt-count");
            if (
                !badge ||
                typeof badge.animate !== "function" ||
                !tab.isConnected ||
                node.hasAttribute(ATTR.hidden)
            ) {
                return;
            }
            const prev = this.#flashAnimations.get(node);
            if (prev) {
                try {
                    prev.cancel();
                } catch (_) {}
            }
            // 仅动画数量胶囊的缩放与轻柔暗色阴影脉冲，静止时保持扁平无边框/无阴影
            const anim = badge.animate(
                [
                    {
                        transform: "scale(1)",
                        boxShadow: "none",
                        offset: 0,
                        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                    },
                    {
                        transform: "scale(1.28)",
                        boxShadow: "0 2px 7px rgb(0 0 0 / 0.38)",
                        offset: 0.28,
                        easing: "cubic-bezier(0.37, 0, 0.63, 1)",
                    },
                    {
                        transform: "scale(1.22)",
                        boxShadow: "0 1.5px 6px rgb(0 0 0 / 0.34)",
                        offset: 0.45,
                        easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                    },
                    {
                        transform: "scale(0.96)",
                        boxShadow: "0 0.5px 1.5px rgb(0 0 0 / 0.16)",
                        offset: 0.8,
                        easing: "cubic-bezier(0.33, 1, 0.68, 1)",
                    },
                    {
                        transform: "scale(1)",
                        boxShadow: "none",
                        offset: 1,
                    },
                ],
                { duration: 950, fill: "none" }
            );
            this.#flashAnimations.set(node, anim);
            const cleanup = () => {
                if (this.#flashAnimations.get(node) === anim) {
                    this.#flashAnimations.delete(node);
                }
            };
            anim.onfinish = cleanup;
            anim.oncancel = cleanup;
        }
    }


        return Renderer;
    };
})();
