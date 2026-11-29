/**
 * Tabs_Tree 右键上下文菜单与全局键盘快捷键 (UI)
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { C, window, document, gBrowser, Services } = deps;
        const { ATTR, UI_LABELS, setAttr, i18n } = C;

    // =========================================================================
    // 【模块 5：右键菜单与快捷键 (UI)】
    // =========================================================================

    function createTreeMenu(ctrl) {
        const tree = ctrl.tree;
        const menu = document.getElementById("tabContextMenu");
        if (!menu) {
            return () => {};
        }

        const make = (tag, attrs = {}) => {
            const el = document.createXULElement(tag);
            for (const [k, v] of Object.entries(attrs)) {
                el.setAttribute(k, v);
            }
            return el;
        };

        const contextNodes = () => {
            const tab = window.TabContextMenu?.contextTab;
            if (!tab) {
                return [];
            }
            if (tab.multiselected && gBrowser.selectedTabs?.length > 1) {
                const raw = gBrowser.selectedTabs
                    .filter((t) => !t.closing && tree.isNode(t))
                    .map((t) => tree.nodeOf(t));
                const unique = [...new Set(raw)];
                return unique.length ? unique : tree.isNode(tab) ? [tree.nodeOf(tab)] : [];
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

        const items = {
            toggle: { label: UI_LABELS.collapseTree, run: (nodes) => ctrl.toggleCollapsedNodes(nodes) },
            closeTree: { label: UI_LABELS.closeTree, run: (nodes) => ctrl.closeTrees(nodes) },
            closeChildren: {
                label: UI_LABELS.closeChildren,
                run: (nodes) => ctrl.closeChildrenOfNodes(nodes),
            },
            sep1: null,
            nest: {
                label: UI_LABELS.nest,
                key: "Alt+Shift+→",
                run: (nodes) => {
                    const target = ctrl.nestTargetForNodes(nodes);
                    if (target) {
                        ctrl.nestNodesUnder(nodes, target);
                    }
                },
            },
            moveOut: {
                label: UI_LABELS.moveOut,
                key: "Alt+Shift+←",
                run: (nodes) => ctrl.moveNodesOut(nodes),
            },
            detach: { label: UI_LABELS.detach, run: (nodes) => ctrl.detachNodesFromTree(nodes) },
            sep2: null,
            collapseAll: { label: UI_LABELS.collapseAll, run: () => ctrl.setAllCollapsed(true) },
            expandAll: { label: UI_LABELS.expandAll, run: () => ctrl.setAllCollapsed(false) },
        };

        const elements = {};
        const separators = {};
        for (const [name, item] of Object.entries(items)) {
            if (!item) {
                const sep = make("menuseparator", { id: `tt-context-${name}` });
                popup.append(sep);
                separators[name] = sep;
                continue;
            }
            const el = make("menuitem", { id: `tt-context-${name}`, label: item.label });
            if (item.key) {
                el.setAttribute("acceltext", item.key);
            }
            el.addEventListener("command", () => {
                const nodes = contextNodes();
                if (nodes.length) {
                    item.run(nodes);
                }
            });
            popup.append(el);
            elements[name] = el;
        }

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

        // 按语言标签缓存静态菜单文案，避免每次右键弹出都重复写入 8 个未变化的 label 属性
        let syncedLocale = i18n?.locale ?? "";
        const syncStaticLabels = () => {
            const currentLocale = i18n?.locale ?? "";
            if (syncedLocale && currentLocale === syncedLocale) {
                return;
            }
            syncedLocale = currentLocale;
            setAttr(submenu, "label", UI_LABELS.menu);
            setAttr(elements.closeTree, "label", UI_LABELS.closeTree);
            setAttr(elements.closeChildren, "label", UI_LABELS.closeChildren);
            setAttr(elements.nest, "label", UI_LABELS.nest);
            setAttr(elements.moveOut, "label", UI_LABELS.moveOut);
            setAttr(elements.detach, "label", UI_LABELS.detach);
            setAttr(elements.collapseAll, "label", UI_LABELS.collapseAll);
            setAttr(elements.expandAll, "label", UI_LABELS.expandAll);
        };

        const onShowing = (event) => {
            if (event.target !== menu) {
                return;
            }
            syncMenuIconsFlag();
            syncStaticLabels();
            const nodes = contextNodes();
            if (!nodes.length) {
                separatorAbove.hidden = separatorBelow.hidden = submenu.hidden = true;
                return;
            }

            const parentNodes = nodes.filter((n) => n.hasAttribute(ATTR.hasChildren));
            const hasChildren = parentNodes.length > 0;
            const collapsed = hasChildren && parentNodes.every((n) => tree.isCollapsed(n));
            const roots = ctrl.normalizeActionRoots(nodes);
            const hasParent = roots.some((r) => !!tree.parentOf(r));
            const nestTarget = ctrl.nestTargetForNodes(roots);
            const canNest = !!nestTarget && ctrl.canNestNodesUnder(roots, nestTarget);

            // 直接遍历 section 子元素并短路退出，避免分配 allNodes() 全量数组
            let hasExpandedParent = false;
            let hasCollapsedParent = false;
            for (const section of tree.sections()) {
                for (const n of section.children) {
                    if (tree.isTransparent(n) || !tree.isNode(n) || !n.hasAttribute(ATTR.hasChildren)) {
                        continue;
                    }
                    if (tree.isCollapsed(n)) {
                        hasCollapsedParent = true;
                    } else {
                        hasExpandedParent = true;
                    }
                    if (hasExpandedParent && hasCollapsedParent) {
                        break;
                    }
                }
                if (hasExpandedParent && hasCollapsedParent) {
                    break;
                }
            }

            const g1 = hasChildren;
            const g2 = canNest || hasParent;
            const g3 = hasExpandedParent || hasCollapsedParent;
            if (!(g1 || g2 || g3)) {
                separatorAbove.hidden = separatorBelow.hidden = submenu.hidden = true;
                return;
            }

            setAttr(
                elements.toggle,
                "label",
                collapsed ? UI_LABELS.expandTree : UI_LABELS.collapseTree
            );
            elements.toggle.toggleAttribute("tt-collapsed", collapsed);

            // 不可用项直接隐藏（不置灰），同时动态收起多余分隔线
            const visibility = {
                toggle: hasChildren,
                closeTree: hasChildren,
                closeChildren: hasChildren,
                nest: canNest,
                moveOut: hasParent,
                detach: hasParent,
                collapseAll: hasExpandedParent,
                expandAll: hasCollapsedParent,
            };
            for (const [name, available] of Object.entries(visibility)) {
                elements[name].hidden = !available;
                elements[name].disabled = !available;
            }

            separators.sep1.hidden = !(g1 && g2);
            separators.sep2.hidden = !((g1 || g2) && g3);

            submenu.hidden = false;
            separatorAbove.hidden = !needsSeparator(separatorAbove, "previousElementSibling");
            separatorBelow.hidden = !needsSeparator(separatorBelow, "nextElementSibling");
        };

        menu.addEventListener("popupshowing", onShowing);
        return () => {
            menu.removeEventListener("popupshowing", onShowing);
            separatorAbove.remove();
            separatorBelow.remove();
            submenu.remove();
        };
    }

    function createShortcuts(ctrl) {
        const tree = ctrl.tree;
        document.getElementById("tt-keyset")?.remove();
        document.getElementById("tt-commandset")?.remove();

        const keyset = document.createXULElement("keyset");
        keyset.id = "tt-keyset";
        const commandset = document.createXULElement("commandset");
        commandset.id = "tt-commandset";

        const shortcuts = [
            ["VK_RIGHT", (node) => ctrl.nestUnderSiblingAbove(node)],
            ["VK_LEFT", (node) => ctrl.moveOutOfParent(node)],
            ["VK_UP", (node) => ctrl.selectParentNode(node)],
            [
                "VK_DOWN",
                (node) => {
                    const target = node.hasAttribute(ATTR.hasChildren) ? node : tree.parentOf(node);
                    if (target) {
                        ctrl.toggleCollapsed(target);
                    }
                },
            ],
        ];

        for (const [keycode, run] of shortcuts) {
            const command = document.createXULElement("command");
            command.id = `tt-cmd-${keycode}`;
            command.addEventListener("command", () => {
                const selected = gBrowser.selectedTab;
                const node = selected ? tree.nodeOf(selected) : null;
                if (node && tree.isNode(node)) {
                    run(node);
                }
            });
            commandset.append(command);

            const key = document.createXULElement("key");
            key.id = `tt-key-${keycode}`;
            key.setAttribute("keycode", keycode);
            key.setAttribute("modifiers", "alt,shift");
            key.setAttribute("command", command.id);
            keyset.append(key);
        }

        document.documentElement.append(commandset, keyset);
        return () => {
            keyset.remove();
            commandset.remove();
        };
    }


        return { createTreeMenu, createShortcuts };
    };
})();
