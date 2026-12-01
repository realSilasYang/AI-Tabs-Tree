/**
 * 标签栏左缘的父标签页导航面板。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = ({ C, Services, document, window, gBrowser }) => {
        const { ATTR, TREE_TOOL_ICON_POINTS, adaptSvgUriForImg, i18n, prettySourceHost } = C;
        const EDGE_WIDTH = 1;
        const SYSTEM_CAPTURE = { capture: true, mozSystemGroup: true };
        const SETTINGS_URI = Services.io.newURI("about:preferences#sineMods");
        const SETTINGS_CARD = '.sineItem[mod-id="tabs-tree"]';
        const SVG_NS = "http://www.w3.org/2000/svg";
        const DEFAULT_FAVICON = "chrome://global/skin/icons/defaultFavicon.svg";
        const BLANK_FAVICON = "chrome://browser/skin/zen-icons/blank.svg";
        const FAVICON_PAINT = ["fill", "fill-opacity", "stroke", "stroke-opacity"];
        const FAVICON_STYLES = [
            "width", "height", "object-fit", "object-position", "color", "color-scheme",
            "background-color", "background-image", "background-position", "background-repeat",
            "background-size", "image-rendering", ...FAVICON_PAINT,
        ];
        const TAB_LABEL_STYLES = [
            "font-family", "font-size", "font-style", "font-weight", "font-stretch", "line-height",
            "letter-spacing", "word-spacing",
        ];
        const CLOSE_BUTTON_STYLES = [
            "--size-item-medium", "padding", "border-radius", "corner-shape", "color", "color-scheme",
        ];
        const create = (name, className, text) => {
            const element = document.createElementNS("http://www.w3.org/1999/xhtml", name);
            if (className) element.className = className;
            if (text) element.textContent = text;
            return element;
        };
        const tabLabel = tab => tab.label || tab.getAttribute("label") || tab.linkedBrowser?.currentURI?.spec || "";

        function createTreeTool(action) {
            const button = create("button", "tt-nav-tool");
            button.type = "button";
            button.dataset.action = action;
            const icon = document.createElementNS(SVG_NS, "svg");
            icon.setAttribute("class", "tt-nav-tool-icon");
            icon.setAttribute("viewBox", "0 0 18 18");
            icon.setAttribute("aria-hidden", "true");
            const lines = [TREE_TOOL_ICON_POINTS.divider, ...TREE_TOOL_ICON_POINTS[action]];
            for (const [index, points] of lines.entries()) {
                const line = document.createElementNS(SVG_NS, "polyline");
                line.setAttribute("points", points);
                line.classList.toggle("tt-nav-tool-chevron", index > 0);
                icon.append(line);
            }
            button.append(icon);
            return button;
        }

        function animateTreeTool(button, collapsed) {
            const upperShift = collapsed ? 1.5 : -1.5;
            const chevrons = button.querySelectorAll(".tt-nav-tool-chevron");
            for (const [index, chevron] of chevrons.entries()) {
                for (const animation of chevron.getAnimations()) animation.cancel();
                const shift = index === 0 ? upperShift : -upperShift;
                chevron.animate([
                    { translate: "0 0", easing: "ease-out" },
                    { translate: `0 ${shift}px`, offset: 0.34, easing: "ease-out" },
                    { translate: "0 0" },
                ], 240);
            }
        }

        return function createParentNavigator() {
            const tabStrip = gBrowser.tabContainer;
            const toolbox = tabStrip.closest("#navigator-toolbox");
            const toolbarBackground = document.getElementById("zen-toolbar-background");
            const browserBackground = document.getElementById("zen-browser-background");
            const appWrapper = document.getElementById("zen-main-app-wrapper");
            const essentials = document.getElementById("zen-essentials");
            const footer = document.getElementById("zen-sidebar-foot-buttons");
            const tabViewport = tabStrip.querySelector("#zen-tabs-wrapper");
            let targets = new WeakMap();
            let pointerAtEdge = false;
            let releaseContextMenu = null;
            let previewRow = null;
            let openingSettings = false;
            const panel = create("aside");
            panel.id = "tt-parent-navigator";
            panel.inert = true;
            const material = create("div", "tt-nav-material");
            material.setAttribute("aria-hidden", "true");
            const surface = create("div", "tt-nav-surface");
            const heading = create("header", "tt-nav-heading");
            const title = create("h2", "tt-nav-title");
            title.id = "tt-parent-navigator-title";
            const titleButton = create("button", "tt-nav-title-button");
            titleButton.type = "button";
            titleButton.setAttribute("aria-haspopup", "dialog");
            title.append(titleButton);
            panel.setAttribute("aria-labelledby", title.id);
            const controls = create("div", "tt-nav-controls");
            const collapseAll = createTreeTool("collapse");
            const expandAll = createTreeTool("expand");
            const lockButton = create("button", "tt-nav-lock");
            lockButton.type = "button";
            const lockIcon = document.createElementNS(SVG_NS, "svg");
            lockIcon.setAttribute("class", "tt-nav-lock-icon");
            lockIcon.setAttribute("viewBox", "0 0 16 16");
            lockIcon.setAttribute("aria-hidden", "true");
            const shackle = document.createElementNS(SVG_NS, "path");
            shackle.setAttribute("class", "tt-nav-lock-shackle");
            const lockBody = document.createElementNS(SVG_NS, "rect");
            lockBody.setAttribute("x", "3.25");
            lockBody.setAttribute("y", "7");
            lockBody.setAttribute("width", "9.5");
            lockBody.setAttribute("height", "6.75");
            lockBody.setAttribute("rx", "1.75");
            const keyhole = document.createElementNS(SVG_NS, "path");
            keyhole.setAttribute("d", "M8 9.9v1.2");
            lockIcon.append(shackle, lockBody, keyhole);
            lockButton.append(lockIcon);
            controls.append(collapseAll, expandAll, lockButton);
            heading.append(title, controls);
            const scroll = create("div", "tt-nav-scroll");
            surface.append(heading, scroll);
            panel.append(material, surface);
            const preview = create("div", "tt-nav-preview");
            preview.id = "tt-parent-navigator-preview";
            preview.setAttribute("role", "tooltip");
            const previewScroll = create("div", "tt-nav-preview-scroll");
            preview.append(previewScroll);
            preview.hidden = true;
            document.documentElement.append(panel, preview);
            const isLocked = () => panel.hasAttribute("locked");

            const resizeObserver = new window.ResizeObserver(() => {
                if (!panel.hasAttribute("open")) return;
                const bounds = measureBounds();
                if (bounds) placePanel(bounds);
                else dismiss();
            });

            function appendGroup(list, kind, name, activeTab) {
                const item = create("li");
                const row = create("div", "tt-nav-group");
                row.dataset.kind = kind;
                row.append(create("bdi", "tt-nav-group-name", name));
                if (activeTab) {
                    const detail = create("span", "tt-nav-group-detail");
                    detail.append(" · ", create("bdi", null, activeTab));
                    row.append(detail);
                }
                row.title = row.textContent;
                const children = create("ul");
                item.append(row, children);
                list.append(item);
                return children;
            }

            function tabFavicon(tab, owner) {
                const icon = create("img", "tt-nav-favicon");
                icon.alt = "";
                const original = tab.iconImage || tab.querySelector(".tab-icon-image");
                const style = original && owner.getComputedStyle(original);
                if (style) {
                    for (const property of FAVICON_STYLES) {
                        icon.style.setProperty(property, style.getPropertyValue(property));
                    }
                    icon.style.setProperty("--tt-nav-icon-margin-start", style.marginInlineStart);
                    icon.style.setProperty("--tt-nav-icon-margin-end", style.marginInlineEnd);
                }
                // Gecko 的 CSSOM 不提供这个特权属性，用样式声明显式传递 SVG 的颜色。
                icon.style.cssText += "; -moz-context-properties: " + FAVICON_PAINT.join(", ");

                // CSS content 是实际显示的替代图标，优先于仍留在 img 上的 src。
                const replacement = /^url\("((?:\\.|[^"\\])*)"\)/.exec(style?.content)?.[1]
                    ?.replace(/\\(["\\])/g, "$1");
                const src = original?.src;
                const loaded = original?.currentSrc || src;
                const broken = original?.matches(":-moz-broken");
                const browserIcon = tab.linkedBrowser?.mIconURL;
                const candidates = [
                    replacement, loaded, tab.getAttribute("image"),
                    typeof browserIcon === "string" ? browserIcon : browserIcon?.spec,
                ];
                const sources = replacement === DEFAULT_FAVICON
                    ? [DEFAULT_FAVICON]
                    : [...new Set(candidates.filter(url =>
                        url && url !== BLANK_FAVICON && url !== "about:blank" && url !== DEFAULT_FAVICON &&
                        (!broken || (url !== loaded && url !== src))
                    )), DEFAULT_FAVICON];
                const paint = style && Object.fromEntries(FAVICON_PAINT.map(property =>
                    [property, style.getPropertyValue(property)]
                ));
                const loadNext = () => {
                    icon.src = adaptSvgUriForImg(sources.shift(), paint);
                    if (sources.length) icon.addEventListener("error", loadNext, { once: true });
                };
                loadNext();
                return icon;
            }

            function syncTabLayout(item, row, text, tab, owner) {
                const nativeLabel = tab.querySelector(".tab-label");
                if (nativeLabel) {
                    const style = owner.getComputedStyle(nativeLabel);
                    for (const property of TAB_LABEL_STYLES) {
                        text.style.setProperty(property, style.getPropertyValue(property));
                    }
                }

                const background = tab.querySelector(".tab-background");
                const content = tab.querySelector(".tab-content");
                if (!background || !content) return;
                const backgroundStyle = owner.getComputedStyle(background);
                const contentStyle = owner.getComputedStyle(content);
                const px = value => Number.parseFloat(value) || 0;
                // 折叠隐藏或位于其他工作区的标签也能读取背景的最小高度。
                const height = Math.max(px(backgroundStyle.height), px(backgroundStyle.minHeight));
                if (height) row.style.setProperty("--tt-nav-tab-height", height + "px");
                row.style.borderRadius = backgroundStyle.borderRadius;
                row.style.setProperty("corner-shape", backgroundStyle.getPropertyValue("corner-shape"));
                row.style.setProperty("--tt-nav-tab-column-gap", contentStyle.columnGap);
                const spacing = px(backgroundStyle.marginBlockStart) + px(backgroundStyle.marginBlockEnd);
                item.style.setProperty("--tt-nav-row-gap", spacing + "px");

                // 以可见背景边缘为基准，扣掉背景与原生标签行外缘之间的距离。
                for (const side of ["block-start", "block-end", "inline-start", "inline-end"]) {
                    const padding = px(contentStyle.getPropertyValue("padding-" + side));
                    const margin = px(backgroundStyle.getPropertyValue("margin-" + side));
                    row.style.setProperty("--tt-nav-tab-padding-" + side, Math.max(0, padding - margin) + "px");
                }
            }

            function tabRow(tab, owner, item) {
                const row = create("div", "tt-nav-tab");
                const label = tabLabel(tab);
                const text = create("bdi", "tt-nav-label", label);
                text.setAttribute("aria-hidden", "true");
                const select = create("button", "tt-nav-select");
                select.type = "button";
                select.setAttribute("aria-label", label);
                const closeButton = create("button", "tt-nav-close tab-close-button close-icon");
                closeButton.type = "button";
                closeButton.setAttribute("fadein", "true");
                closeButton.setAttribute("aria-label", i18n.strings.closeTree);
                const nativeClose = tab.querySelector(".tab-close-button");
                if (nativeClose) {
                    const style = owner.getComputedStyle(nativeClose);
                    for (const property of CLOSE_BUTTON_STYLES) {
                        closeButton.style.setProperty(property, style.getPropertyValue(property));
                    }
                    const line = owner.getComputedStyle(nativeClose, "::before");
                    if (line.content !== "none") {
                        closeButton.style.setProperty("--tt-nav-close-line", line.width);
                    }
                }
                const action = create("span", "tt-nav-action");
                const count = tab.querySelector(".tt-count")?.textContent;
                const badge = create("span", "tt-count", count);
                badge.setAttribute("aria-hidden", "true");
                action.append(badge, closeButton);
                row.append(tabFavicon(tab, owner), text, select, action);
                syncTabLayout(item, row, text, tab, owner);

                targets.set(row, { tab, owner });
                return row;
            }

            function refreshSelection() {
                const tree = window.gTabsTree?.tree;
                if (!tree) return;
                const selected = gBrowser.selectedTab;
                const activeNodes = new Set();
                let node = tree.nodeOf(selected);
                const section = node?.parentElement;
                while (node && node.parentElement === section && !activeNodes.has(node)) {
                    activeNodes.add(node);
                    node = tree.parentOf(node);
                }
                for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                    const { tab, owner } = targets.get(row);
                    const fromCurrentWindow = owner === window;
                    row.toggleAttribute("data-active-branch", fromCurrentWindow && activeNodes.has(tree.nodeOf(tab)));
                    const select = row.querySelector(".tt-nav-select");
                    if (fromCurrentWindow && tab === selected) select.setAttribute("aria-current", "true");
                    else select.removeAttribute("aria-current");
                }
            }

            function setPreviewRow(row) {
                if (row === previewRow) return;
                previewRow?.querySelector(".tt-nav-select").removeAttribute("aria-describedby");
                preview.hidden = true;
                previewRow = row;
                if (row) showPreview(row);
            }

            function placePreview(bounds) {
                const rightSpace = window.innerWidth - bounds.right;
                const useLeft = rightSpace < 220 && bounds.left > rightSpace;
                const maxWidth = Math.min(420, useLeft ? bounds.left : rightSpace);
                preview.style.setProperty("--tt-nav-preview-width", maxWidth + "px");
                preview.style.setProperty("--tt-nav-preview-height", bounds.bottom - bounds.top + "px");
                preview.style.left = useLeft ? "auto" : bounds.right + "px";
                preview.style.right = useLeft ? window.innerWidth - bounds.left + "px" : "auto";
                const rowTop = previewRow.getBoundingClientRect().top;
                const previewHeight = preview.getBoundingClientRect().height;
                preview.style.top = Math.max(bounds.top, Math.min(rowTop, bounds.bottom - previewHeight)) + "px";
            }

            function isInPreviewArea({ clientX, clientY }) {
                if (preview.hidden) return false;
                const bounds = preview.getBoundingClientRect();
                if (clientY < bounds.top || clientY >= bounds.bottom) return false;
                // 把标签行到预览之间的侧栏留白也算作预览的鼠标区域。
                const row = previewRow.getBoundingClientRect();
                return clientX >= Math.min(bounds.left, row.right) &&
                    clientX < Math.max(bounds.right, row.left);
            }

            function showPreview(row) {
                const target = targets.get(row);
                if (!target || !row.isConnected || target.owner.closed || target.tab.closing) return;
                const tree = target.owner.gTabsTree?.tree;
                if (!tree) return;
                const node = tree.nodeOf(target.tab);
                const children = tree.descendantsOf(node, true);
                if (!children.length) return;

                const list = create("ul");
                const tabPanel = target.owner.gBrowser.tabContainer.previewPanel?.tabPanel;
                const rootDepth = tree.depthOf(node);
                let maxIndent = 1;
                for (const entry of [node, ...children]) {
                    const depth = Math.max(0, tree.depthOf(entry) - rootDepth);
                    maxIndent = Math.max(maxIndent, depth);
                    for (const tab of tree.membersOf(entry)) {
                        const item = create("li");
                        item.style.setProperty("--tt-nav-preview-depth", depth);
                        if (entry === node) item.setAttribute("data-self", "");
                        item.append(create("bdi", "tt-nav-preview-title", tabLabel(tab)));
                        const uri = tab.linkedBrowser?.currentURI;
                        if (uri?.spec && !uri.schemeIs("data")) {
                            const address = tabPanel?.getPrettyURI?.(uri.spec) ?? prettySourceHost(uri.spec);
                            if (address) {
                                const location = create("bdi", "tt-nav-preview-url", address);
                                location.dir = "ltr";
                                item.append(location);
                            }
                        }
                        list.append(item);
                    }
                }
                preview.dir = panel.dir;
                preview.lang = panel.lang;
                list.style.setProperty("--tt-nav-preview-max-depth", maxIndent);
                previewScroll.replaceChildren(list);
                preview.hidden = false;
                previewScroll.scrollTop = 0;
                placePreview(panel.getBoundingClientRect());
                row.querySelector(".tt-nav-select").setAttribute("aria-describedby", preview.id);
            }

            function syncLockButton() {
                const { lock, unlock } = i18n.strings.navigator;
                const locked = isLocked();
                lockButton.setAttribute("aria-pressed", String(locked));
                lockButton.setAttribute("aria-label", lock);
                lockButton.title = locked ? unlock : lock;
            }

            function syncBulkState() {
                const tree = window.gTabsTree?.tree;
                const parents = tree?.allNodes().filter(node => node.hasAttribute(ATTR.hasChildren)) ?? [];
                const hasParents = parents.length > 0;
                collapseAll.setAttribute("aria-pressed", String(hasParents && parents.every(node => tree.hasCollapsedAttr(node))));
                expandAll.setAttribute("aria-pressed", String(hasParents && parents.every(node => !tree.hasCollapsedAttr(node))));
            }

            function populate(scrollTop = 0) {
                setPreviewRow(null);
                const strings = i18n.strings;
                const { window: windowLabel, workspace: workspaceLabel, empty } = strings.navigator;
                panel.lang = i18n.locale;
                panel.dir = i18n.isRtl ? "rtl" : "ltr";
                titleButton.textContent = strings.menu;
                title.dir = panel.dir;
                collapseAll.setAttribute("aria-label", strings.collapseAll);
                collapseAll.title = strings.collapseAll;
                expandAll.setAttribute("aria-label", strings.expandAll);
                expandAll.title = strings.expandAll;
                syncLockButton();
                syncBulkState();
                const list = create("ul", "tt-nav-windows");
                const windows = Services.wm.getEnumerator("navigator:browser");
                const number = new Intl.NumberFormat(i18n.locale, { useGrouping: false });
                let windowIndex = 0;

                for (const owner of windows) {
                    const tree = owner.gTabsTree?.tree;
                    if (owner.closed || !tree) continue;
                    windowIndex++;
                    let windowList;
                    let workspaceIndex = 0;
                    for (const section of tree.sections()) {
                        workspaceIndex++;
                        const parents = Array.from(section.children).filter(node =>
                            node.hasAttribute(ATTR.hasChildren) && tree.isNode(node) && !tree.isTransparent(node)
                        );
                        if (!parents.length) continue;
                        if (!windowList) {
                            const activeTab = owner.gBrowser.selectedTab?.label;
                            const name = windowLabel.replace("{n}", number.format(windowIndex));
                            windowList = appendGroup(list, "window", name, activeTab);
                        }

                        const workspaceId = section.getAttribute("zen-workspace-id") || section.closest("zen-workspace")?.id;
                        const name = owner.gZenWorkspaces?.getWorkspaceFromId?.(workspaceId)?.name;
                        const workspaceList = appendGroup(
                            windowList,
                            "workspace",
                            name || workspaceLabel.replace("{n}", number.format(workspaceIndex))
                        );
                        workspaceList.className = "tt-nav-roots";
                        const parentItems = new Map();
                        for (const node of parents) {
                            const tab = tree.leadOf(node);
                            if (!tab || tab.closing) continue;
                            const parentItem = parentItems.get(tree.parentOf(node));
                            const item = create("li");
                            const color = owner.document.documentElement.style.getPropertyValue("--tt-fixed-tree-color") ||
                                tab.style.getPropertyValue("--tt-tree-color");
                            if (color) item.style.setProperty("--tt-nav-tree-color", color);
                            item.append(tabRow(tab, owner, item));
                            let branch = workspaceList;
                            if (parentItem) {
                                branch = parentItem.querySelector(":scope > ul");
                                if (!branch) {
                                    branch = create("ul");
                                    parentItem.append(branch);
                                }
                            }
                            if (branch === workspaceList && color) {
                                branch.lastElementChild?.style.setProperty("--tt-nav-next-tree-color", color);
                            }
                            branch.append(item);
                            parentItems.set(node, item);
                        }
                    }
                }

                scroll.replaceChildren(list.childElementCount ? list : create("p", "tt-nav-empty", empty));
                scroll.scrollTop = scrollTop;
                refreshSelection();
            }

            function edgeBounds(x) {
                const getBounds = element => window.windowUtils.getBoundsWithoutFlushing(element);
                const stripBounds = getBounds(tabStrip);
                if (!stripBounds.width || !stripBounds.height) return null;

                const sidebarBounds = toolbox ? getBounds(toolbox) : stripBounds;
                const left = Math.max(0, Math.min(stripBounds.left, sidebarBounds.left));
                if (x < left || x >= left + EDGE_WIDTH) return null;

                const bounds = measureBounds();
                return bounds && x >= bounds.left && x < Math.min(bounds.right, bounds.left + EDGE_WIDTH)
                    ? bounds
                    : null;
            }

            function firstTabRowTop() {
                const workspaces = window.gZenWorkspaces;
                const indicator = workspaces?.activeWorkspaceIndicator;
                const indicatorBounds = indicator?.getBoundingClientRect();
                let start = indicatorBounds?.height && window.getComputedStyle(indicator).visibility === "visible"
                    ? indicatorBounds.top
                    : Infinity;

                const scrollbox = workspaces?.activeScrollbox;
                const viewport = (scrollbox?.scrollbox ?? scrollbox)?.getBoundingClientRect();
                if (!viewport?.height || start <= viewport.top) return start;

                const newTab = scrollbox.querySelector("#tabs-newtab-button");
                const newTabBounds = newTab?.getBoundingClientRect();
                if (newTabBounds?.height && newTabBounds.bottom > viewport.top && newTabBounds.top < viewport.bottom &&
                    window.getComputedStyle(newTab).visibility === "visible") {
                    start = Math.min(start, Math.max(viewport.top, newTabBounds.top));
                }
                for (const row of scrollbox.querySelectorAll(".tabbrowser-tab, tab-group, zen-folder")) {
                    const background = row.querySelector(":scope > .tab-stack > .tab-background");
                    const bounds = (background ?? row).getBoundingClientRect();
                    if (!bounds.height || bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) continue;
                    if (window.getComputedStyle(row).visibility !== "visible") continue;
                    start = Math.min(start, Math.max(viewport.top, bounds.top));
                    break;
                }
                return start;
            }

            function measureBounds() {
                const strip = tabStrip.getBoundingClientRect();
                const sidebar = toolbox?.getBoundingClientRect() ?? strip;
                if (!strip.width || !strip.height) return null;

                const left = Math.max(0, Math.min(strip.left, sidebar.left));
                const right = Math.min(window.innerWidth, sidebar.right);
                if (left >= right) return null;

                let top = Math.max(0, strip.top);
                let hasVisibleEssentials = false;
                if (essentials) {
                    // Zen 的 Essentials 网格是绝对定位，外层容器可能没有高度。
                    top = Math.max(top, essentials.getBoundingClientRect().bottom);
                    for (const grid of essentials.querySelectorAll(".zen-essentials-container:not([hidden])")) {
                        const gridBounds = grid.getBoundingClientRect();
                        if (!gridBounds.height || gridBounds.left >= right || gridBounds.right <= left) continue;
                        top = Math.max(top, gridBounds.bottom);
                        for (const tab of grid.querySelectorAll(".tabbrowser-tab[zen-essential]:not([hidden])")) {
                            const tabBounds = tab.getBoundingClientRect();
                            if (!tabBounds.height) continue;
                            hasVisibleEssentials = true;
                            const background = tab.querySelector(".tab-background");
                            top = Math.max(
                                top, tabBounds.bottom, background?.getBoundingClientRect().bottom ?? 0
                            );
                        }
                    }
                }
                // 保留 Essentials 与工作区首行之间由侧栏样式决定的留白。
                if (hasVisibleEssentials) {
                    const rowTop = firstTabRowTop();
                    if (Number.isFinite(rowTop)) top = Math.max(top, rowTop);
                }
                const scale = window.devicePixelRatio;
                top = Math.ceil(top * scale) / scale;

                // 按底栏顺序找第一个实际显示的按钮，避免较高的工作区切换器提前截断面板。
                let buttonTop = Infinity;
                const controls = footer?.querySelectorAll(
                    ":scope > :is(toolbarbutton, button, menulist)," +
                    ":scope > :is(toolbaritem, zen-workspace-icons) :is(toolbarbutton, button, menulist)"
                );
                for (const control of controls ?? []) {
                    const rect = control.getBoundingClientRect();
                    if (!rect.width || !rect.height || rect.top <= strip.top || rect.left >= right || rect.right <= left) continue;
                    const style = window.getComputedStyle(control);
                    if (style.visibility === "visible" && style.position !== "absolute" && style.position !== "fixed") {
                        buttonTop = rect.top;
                        break;
                    }
                }
                const viewportBottom = tabViewport?.getBoundingClientRect().bottom ?? strip.bottom;
                const tabAreaBottom = Number.isFinite(buttonTop) ? buttonTop : Math.max(strip.bottom, viewportBottom);
                const bottom = Math.min(window.innerHeight, tabAreaBottom, sidebar.bottom);
                if (top >= bottom) return null;

                return { left, right, top, bottom };
            }

            function close() {
                if (!panel.hasAttribute("open")) return;
                setPreviewRow(null);
                panel.removeAttribute("open");
                panel.inert = true;
                window.removeEventListener("mousemove", onContentPointer, SYSTEM_CAPTURE);
                window.removeEventListener("mouseover", onContentPointer, SYSTEM_CAPTURE);
                resizeObserver.disconnect();
                targets = new WeakMap();
            }

            function dismiss() {
                if (!releaseContextMenu && !isLocked()) close();
            }

            function leaveWindow(event) {
                if (releaseContextMenu || (event.type === "mouseout" && isInPreviewArea(event))) return;
                pointerAtEdge = false;
                setPreviewRow(null);
                dismiss();
            }

            function onContentPointer(event) {
                const source = event.target?.ownerDocument?.defaultView;
                if (!event.isTrusted || !source || source === window || releaseContextMenu) return;

                // 同进程页面可能直接收到移动事件，且页面缩放与浏览器界面独立。
                const scale = source.devicePixelRatio / window.devicePixelRatio;
                const clientX = event.screenX * scale - window.mozInnerScreenX;
                const clientY = event.screenY * scale - window.mozInnerScreenY;
                const bounds = window.windowUtils.getBoundsWithoutFlushing(panel);
                if (clientX >= bounds.left && clientX < bounds.right &&
                    clientY >= bounds.top && clientY < bounds.bottom) return;
                if (isInPreviewArea({ clientX, clientY })) return;

                pointerAtEdge = false;
                setPreviewRow(null);
                dismiss();
            }

            function matchSidebarBackground(bounds) {
                const layers = [];
                // 保留 Zen 背景的原始尺寸与窗口坐标，避免渐变在面板内重新拉伸。
                for (const element of [toolbarBackground, browserBackground]) {
                    if (!element) continue;
                    const rect = element.getBoundingClientRect();
                    if (!rect.width || !rect.height || window.getComputedStyle(element).visibility !== "visible") continue;
                    const position = (rect.left - bounds.left) + "px " + (rect.top - bounds.top) + "px";
                    const size = rect.width + "px " + rect.height + "px";
                    layers.push("-moz-element(#" + element.id + ") " + position + " / " + size + " no-repeat");
                }
                if (appWrapper) {
                    const color = window.getComputedStyle(appWrapper).backgroundColor;
                    layers.push("linear-gradient(" + color + ", " + color + ")");
                }
                // 在半透明主题下隔开底层标签文字。
                layers.push("Canvas");
                material.style.background = layers.join(", ");
            }

            function placePanel(bounds) {
                panel.style.left = bounds.left + "px";
                panel.style.top = bounds.top + "px";
                panel.style.width = bounds.right - bounds.left + "px";
                panel.style.height = bounds.bottom - bounds.top + "px";
                matchSidebarBackground(bounds);
                if (!preview.hidden) placePreview(bounds);
            }

            function open(bounds) {
                placePanel(bounds);
                populate();
                panel.inert = false;
                panel.setAttribute("open", "");
                window.addEventListener("mousemove", onContentPointer, SYSTEM_CAPTURE);
                window.addEventListener("mouseover", onContentPointer, SYSTEM_CAPTURE);
                const workspaces = window.gZenWorkspaces;
                for (const element of [
                    tabStrip, tabViewport, toolbox, footer, essentials,
                    workspaces?.activeWorkspaceIndicator, workspaces?.activeScrollbox,
                    ...(footer?.children ?? []), ...(essentials?.children ?? []),
                ]) {
                    if (element) resizeObserver.observe(element, { box: "border-box" });
                }
            }

            function move(event) {
                // 同进程的 about: 页面也会把鼠标事件传到这里，其坐标相对于页面。
                if (event.target?.ownerDocument !== document) return false;
                const popup = event.target.closest?.("panel, menupopup, dialog[open]");
                if (releaseContextMenu && popup) return true;

                const bounds = edgeBounds(event.clientX);
                const atEdge = !!bounds && event.clientY >= bounds.top && event.clientY < bounds.bottom;
                const enteredEdge = atEdge && !pointerAtEdge;
                // 面板出现或移开时，同一像素可能再次发出 mouseover；等光标离开后才重新触发。
                pointerAtEdge = atEdge;
                if (panel.hasAttribute("open")) {
                    if (enteredEdge) {
                        if (!isLocked()) close();
                        return true;
                    }
                    if (releaseContextMenu) return true;
                    if (preview.contains(event.target)) return true;
                    const inPanel = panel.contains(event.target);
                    const row = inPanel ? event.target.closest?.(".tt-nav-tab") : null;
                    if (row) {
                        setPreviewRow(row);
                        return true;
                    }
                    if (isInPreviewArea(event)) return true;
                    setPreviewRow(null);
                    if (inPanel) return true;
                    if (isLocked()) return false;
                    const rect = panel.getBoundingClientRect();
                    if (event.clientX >= rect.left && event.clientX < rect.right &&
                        event.clientY >= rect.top && event.clientY < rect.bottom) return true;
                    close();
                }
                if (releaseContextMenu || event.buttons || popup) {
                    return false;
                }

                if (!enteredEdge) return false;
                open(bounds);
                return true;
            }

            function onKeyDown(event) {
                if (event.key !== "Escape" || !panel.hasAttribute("open") || releaseContextMenu) return;
                if (isLocked() && !previewRow) return;
                setPreviewRow(null);
                if (!isLocked()) close();
                event.preventDefault();
                event.stopPropagation();
            }

            function toggleLock() {
                const locked = panel.toggleAttribute("locked");
                // 本次点击先展示锁定状态，下次移入按钮时再预览解锁。
                lockButton.toggleAttribute("data-just-locked", locked && lockButton.matches(":hover"));
                syncLockButton();
            }

            async function openSettings() {
                if (openingSettings) return;
                openingSettings = true;
                dismiss();
                try {
                    const isSettingsTab = tab => !tab.closing &&
                        /^about:preferences(?:[?#]|$)/.test(tab.linkedBrowser?.currentURI?.spec);
                    let tab = gBrowser.selectedTab;
                    if (!isSettingsTab(tab)) {
                        tab = Array.from(gBrowser.tabs).find(isSettingsTab);
                    }
                    if (tab) {
                        await window.gTabsTree?.focusTab(tab);
                        if (!panel.isConnected || gBrowser.selectedTab !== tab || tab.closing) return;
                        const browser = tab.linkedBrowser;
                        if (!SETTINGS_URI.equals(browser.currentURI)) {
                            browser.loadURI(SETTINGS_URI, {
                                triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
                            });
                        }
                    } else {
                        tab = gBrowser.addTrustedTab(SETTINGS_URI.spec, { inBackground: false });
                        gBrowser.selectedTab = tab;
                    }

                    // Sine 在设置页加载后异步读取模组配置，等真正的设置项出现再打开弹窗。
                    const deadline = window.performance.now() + 10000;
                    while (panel.isConnected && tab === gBrowser.selectedTab && !tab.closing &&
                        window.performance.now() < deadline) {
                        const doc = tab.linkedBrowser.contentDocument;
                        if (doc?.location.hash === "#sineMods") {
                            const card = doc.querySelector(SETTINGS_CARD);
                            const configure = card?.querySelector(".sineItemConfigureButton");
                            const dialog = card?.querySelector(".sineItemPreferenceDialog");
                            if (dialog?.open) return;
                            if (configure?.getClientRects().length &&
                                dialog?.querySelector(".sineItemPreferenceLabel")) {
                                configure.click();
                                return;
                            }
                        }
                        await new Promise(resolve => window.setTimeout(resolve, 50));
                    }
                } finally {
                    openingSettings = false;
                }
            }

            titleButton.addEventListener("click", () => {
                openSettings().catch(error => window.console.error(error));
            });
            lockButton.addEventListener("click", toggleLock);
            lockButton.addEventListener("pointerleave", () => lockButton.removeAttribute("data-just-locked"));
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
            for (const [button, collapsed] of [[collapseAll, true], [expandAll, false]]) {
                button.addEventListener("click", () => {
                    if (!reduceMotion.matches) animateTreeTool(button, collapsed);
                    window.gTabsTree?.setAllCollapsed(collapsed);
                    if (panel.hasAttribute("open")) populate(scroll.scrollTop);
                });
            }
            scroll.addEventListener("scroll", () => setPreviewRow(null), { passive: true });
            panel.addEventListener("focusin", event => {
                if (event.target.matches(".tt-nav-select:focus-visible")) {
                    setPreviewRow(event.target.closest(".tt-nav-tab"));
                }
            });
            panel.addEventListener("focusout", event => {
                if (event.target.matches(".tt-nav-select:focus-visible") &&
                    !previewRow?.matches(":hover") && !preview.matches(":hover")) {
                    setPreviewRow(null);
                }
            });
            panel.addEventListener("click", async (event) => {
                const hit = event.target;
                const row = hit.closest?.(".tt-nav-tab");
                const target = targets.get(row);
                if (!target) {
                    const blank = hit === panel || hit === surface || hit === scroll ||
                        hit.matches?.(".tt-nav-scroll ul, .tt-nav-scroll li");
                    const scrollbar = event.originalTarget?.closest?.("scrollbar");
                    if (blank && !scrollbar && event.button === 0 && !event.defaultPrevented &&
                        !releaseContextMenu && panel.hasAttribute("open")) {
                        toggleLock();
                    }
                    return;
                }
                const { tab, owner } = target;
                const closeButton = hit.closest(".tt-nav-close");
                if (closeButton) {
                    const controller = owner.gTabsTree;
                    if (!controller || owner.closed || !tab.isConnected || tab.closing) return;
                    const closeButtons = [...scroll.querySelectorAll(".tt-nav-close")];
                    const focusIndex = event.detail === 0 ? closeButtons.indexOf(closeButton) : -1;
                    closeButton.disabled = true;
                    setPreviewRow(null);
                    try {
                        controller.closeTree(controller.tree.nodeOf(tab));
                    } finally {
                        window.requestAnimationFrame(() => {
                            if (!panel.hasAttribute("open") || !row.isConnected) return;
                            populate(scroll.scrollTop);
                            if (focusIndex >= 0) {
                                const remaining = scroll.querySelectorAll(".tt-nav-close");
                                (remaining[Math.min(focusIndex, remaining.length - 1)] ?? lockButton)
                                    .focus({ preventScroll: true });
                            }
                        });
                    }
                    return;
                }
                setPreviewRow(null);
                dismiss();
                if (!owner.closed && tab.isConnected && !tab.closing) {
                    owner.focus();
                    await owner.gTabsTree?.focusTab(tab);
                    if (isLocked() && panel.hasAttribute("open")) populate(scroll.scrollTop);
                }
            });
            panel.addEventListener("contextmenu", (event) => {
                const target = targets.get(event.target.closest?.(".tt-nav-tab"));
                if (!target) return;
                event.preventDefault();
                const { tab, owner } = target;
                if (releaseContextMenu || owner.closed || !tab.isConnected || tab.closing) return;
                const menu = owner.document.getElementById("tabContextMenu");
                const controller = owner.gTabsTree;
                if (!menu || !controller) return;
                setPreviewRow(null);

                const release = () => {
                    menu.removeEventListener("popuphidden", onPopupHidden);
                    owner.removeEventListener("unload", release);
                    if (releaseContextMenu === release) releaseContextMenu = null;
                };
                const onPopupHidden = (popupEvent) => {
                    if (popupEvent.target !== menu) return;
                    release();
                    window.requestAnimationFrame(() => {
                        if (panel.hasAttribute("open") && !releaseContextMenu) populate(scroll.scrollTop);
                    });
                };
                releaseContextMenu = release;
                menu.addEventListener("popuphidden", onPopupHidden);
                owner.addEventListener("unload", release);
                try {
                    controller.openTreeContextMenu(tab, event.screenX, event.screenY);
                } catch (error) {
                    release();
                    window.console.error(error);
                } finally {
                    if (menu.state === "closed") release();
                }
            });
            function leavePreviewArea(event) {
                if (panel.contains(event.relatedTarget) || preview.contains(event.relatedTarget) ||
                    isInPreviewArea(event)) return;
                setPreviewRow(null);
                dismiss();
            }
            panel.addEventListener("mouseleave", leavePreviewArea, { mozSystemGroup: true });
            preview.addEventListener("mouseleave", leavePreviewArea, { mozSystemGroup: true });
            window.addEventListener("blur", leaveWindow);
            window.addEventListener("keydown", onKeyDown, true);
            return {
                move,
                leaveWindow,
                refreshBulkState() {
                    if (panel.hasAttribute("open")) syncBulkState();
                },
                refreshSelection() {
                    if (panel.hasAttribute("open")) refreshSelection();
                },
                refreshCounts() {
                    if (!panel.hasAttribute("open")) return;
                    for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                        const source = targets.get(row)?.tab.querySelector(".tt-count");
                        const badge = row.querySelector(".tt-count");
                        if (source && badge.textContent !== source.textContent) {
                            badge.textContent = source.textContent;
                        }
                    }
                },
                destroy() {
                    releaseContextMenu?.();
                    close();
                    window.removeEventListener("keydown", onKeyDown, true);
                    window.removeEventListener("blur", leaveWindow);
                    panel.remove();
                    preview.remove();
                },
            };
        };
    };
})();
