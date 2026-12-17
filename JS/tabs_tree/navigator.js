/**
 * 标签栏左缘的父标签页导航面板。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = ({ C, Services, document, window, gBrowser, openModSettings }) => {
        const {
            ATTR,
            PREF_BRANCH,
            NAVIGATOR_ENABLED,
            TREE_TOOL_ICON_POINTS,
            AI_TOOL_ICON_SPEC,
            SORT_VIEW_TOOL_ICON_SPEC,
            SORT_TABS_TOOL_ICON_SPEC,
            MORE_TOOL_ICON_SPEC,
            CLEAR_WORKSPACE_TOOL_ICON_SPEC,
            TAB_HISTORY_ARROW_PATH,
            TAB_HISTORY_ROTATIONS,
            TAB_SORT_MODES,
            DEFAULT_SORT_MODE,
            parseSortModeSpec,
            TAB_FAVICON_PAINT_PROPS,
            TAB_FAVICON_STYLE_PROPS,
            resolveTabFaviconSpec,
            adaptSvgUriForImg,
            isOptEnabled,
            i18n,
            prettySourceHost,
        } = C;
        const EDGE_WIDTH = 1;
        const RIGHT_EDGE_WIDTH = 3;
        const RIGHT_WINDOW_BORDER_TOLERANCE = 6;
        const SYSTEM_CAPTURE = { capture: true, mozSystemGroup: true };
        const SVG_NS = "http://www.w3.org/2000/svg";
        const FAVICON_PAINT = TAB_FAVICON_PAINT_PROPS;
        const FAVICON_STYLES = TAB_FAVICON_STYLE_PROPS;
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

        function createSpecTool(action, spec, { xul = false } = {}) {
            const button = xul
                ? document.createXULElement("toolbarbutton")
                : create("button", "tt-nav-tool");
            button.className = "tt-nav-tool";
            if (xul) {
                button.setAttribute("role", "button");
                button.setAttribute("context", "");
                button.setAttribute("tabindex", "0");
            } else {
                button.type = "button";
            }
            button.dataset.action = action;
            const icon = document.createElementNS(SVG_NS, "svg");
            icon.setAttribute("class", "tt-nav-tool-icon");
            icon.setAttribute("viewBox", spec.viewBox);
            icon.setAttribute("aria-hidden", "true");
            for (const [tag, attrs] of spec.elements) {
                const el = document.createElementNS(SVG_NS, tag);
                for (const [key, value] of Object.entries(attrs)) {
                    el.setAttribute(key, value);
                }
                icon.append(el);
            }
            button.append(icon);
            return button;
        }

        function createTabHistoryTool(direction) {
            const button = document.createXULElement("toolbarbutton");
            button.className = "tt-nav-tool";
            button.setAttribute("role", "button");
            button.setAttribute("context", "");
            button.setAttribute("tabindex", "0");
            button.dataset.action = direction === "back" ? "tabBack" : "tabForward";
            const icon = document.createElementNS(SVG_NS, "svg");
            icon.setAttribute("class", "tt-nav-tool-icon tt-nav-tab-history-icon");
            icon.setAttribute("viewBox", "0 0 18 18");
            icon.setAttribute("aria-hidden", "true");
            const deg = TAB_HISTORY_ROTATIONS[direction];
            const path = document.createElementNS(SVG_NS, "path");
            path.setAttribute("d", TAB_HISTORY_ARROW_PATH);
            path.setAttribute("transform", `rotate(${deg} 9 9)`);
            icon.append(path);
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
            let previewTargets = new WeakMap();
            let pointerAtEdge = false;
            let releaseContextMenu = null;
            let previewRow = null;
            let previewAimTimer = 0;
            let lastPointerX = NaN;
            let lastPointerY = NaN;
            let displayedSection = null;
            let viewMode = "tree";
            const VIEW_SORT_PREF = `${PREF_BRANCH}navSortViewMode`;
            const ZEN_RIGHT_SIDE_PREF = "zen.tabs.vertical.right-side";
            const HOLD_OPEN_DELAY_MS = 450;
            const PULL_OPEN_DELTA_PX = 6;
            const SORT_MENU_ID = "tt-nav-sort-menu";
            const MORE_MENU_ID = "tt-nav-more-menu";
            const SORT_VIEW_TOOLTIP_ID = "tt-nav-sort-view-tooltip";

            const readSortPref = (prefKey) => {
                try {
                    const raw = Services?.prefs?.getStringPref?.(prefKey, DEFAULT_SORT_MODE);
                    return parseSortModeSpec(raw).id;
                } catch (_) {
                    return DEFAULT_SORT_MODE;
                }
            };
            const writeSortPref = (prefKey, modeId) => {
                try {
                    Services?.prefs?.setStringPref?.(prefKey, parseSortModeSpec(modeId).id);
                } catch (_) {}
            };

            const panel = create("aside");
            panel.id = "tt-parent-navigator";
            panel.inert = true;
            const material = create("div", "tt-nav-material");
            material.setAttribute("aria-hidden", "true");
            const surface = create("div", "tt-nav-surface");
            const heading = create("header", "tt-nav-heading");
            heading.title = "";
            const title = create("h2", "tt-nav-title");
            title.id = "tt-parent-navigator-title";
            const titleButton = create("button", "tt-nav-title-button");
            titleButton.type = "button";
            titleButton.setAttribute("aria-haspopup", "dialog");
            title.append(titleButton);
            panel.setAttribute("aria-labelledby", title.id);
            const controls = create("div", "tt-nav-controls");
            const moreButton = createSpecTool("more", MORE_TOOL_ICON_SPEC);
            moreButton.setAttribute("aria-haspopup", "menu");
            moreButton.setAttribute("aria-expanded", "false");
            const tabBack = createTabHistoryTool("back");
            const tabForward = createTabHistoryTool("forward");
            const sortView = createSpecTool("sortView", SORT_VIEW_TOOL_ICON_SPEC, { xul: true });
            sortView.setAttribute("tooltip", SORT_VIEW_TOOLTIP_ID);
            const aiButton = createSpecTool("ai", AI_TOOL_ICON_SPEC);
            const collapseAll = createTreeTool("collapse");
            const expandAll = createTreeTool("expand");
            const clearWorkspace = createSpecTool("clearWorkspace", CLEAR_WORKSPACE_TOOL_ICON_SPEC);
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
            controls.append(
                moreButton,
                tabBack,
                tabForward,
                aiButton,
                sortView,
                collapseAll,
                expandAll,
                clearWorkspace,
                lockButton
            );
            heading.append(title, controls);
            const sortBar = create("div", "tt-nav-sort-bar");
            sortBar.hidden = true;
            sortBar.title = "";
            const sortModeBtn = create("button", "tt-nav-sort-mode-btn");
            sortModeBtn.type = "button";
            sortModeBtn.setAttribute("aria-haspopup", "menu");
            const sortApplyBtn = create("button", "tt-nav-sort-apply-btn");
            sortApplyBtn.type = "button";
            const sortApplyIcon = document.createElementNS(SVG_NS, "svg");
            sortApplyIcon.setAttribute("class", "tt-nav-sort-apply-icon");
            sortApplyIcon.setAttribute("viewBox", SORT_TABS_TOOL_ICON_SPEC.viewBox);
            sortApplyIcon.setAttribute("aria-hidden", "true");
            for (const [tag, attrs] of SORT_TABS_TOOL_ICON_SPEC.elements) {
                const el = document.createElementNS(SVG_NS, tag);
                for (const [key, value] of Object.entries(attrs)) {
                    el.setAttribute(key, value);
                }
                sortApplyIcon.append(el);
            }
            const sortApplyLabel = create("span", "tt-nav-sort-apply-label");
            sortApplyBtn.append(sortApplyIcon, sortApplyLabel);
            sortBar.append(sortModeBtn, sortApplyBtn);
            const controlSpecs = [
                { key: "tabBack", button: tabBack, prefName: "navigatorShowTabBack", morePrefName: "navigatorMoreShowTabBack", group: 0 },
                { key: "tabForward", button: tabForward, prefName: "navigatorShowTabForward", morePrefName: "navigatorMoreShowTabForward", group: 0 },
                { key: "ai", button: aiButton, prefName: "navigatorShowAi", morePrefName: "navigatorMoreShowAi", group: 1 },
                { key: "sortView", button: sortView, prefName: "navigatorShowSortView", morePrefName: "navigatorMoreShowSortView", group: 2 },
                { key: "collapse", button: collapseAll, prefName: "navigatorShowCollapse", morePrefName: "navigatorMoreShowCollapse", group: 3 },
                { key: "expand", button: expandAll, prefName: "navigatorShowExpand", morePrefName: "navigatorMoreShowExpand", group: 3 },
                { key: "clearWorkspace", button: clearWorkspace, prefName: "navigatorShowClearWorkspace", morePrefName: "navigatorMoreShowClearWorkspace", group: 4 },
                { key: "lock", button: lockButton, prefName: "navigatorShowLock", morePrefName: "navigatorMoreShowLock", group: 5 },
            ];
            const optOn = name => (typeof isOptEnabled === "function" ? isOptEnabled(name) : true);
            const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
            const canClearWorkspace = () => Boolean(window.gTabsTree?.getClearContextAvailability?.()?.canWorkspace);
            function getWorkspaceParents() {
                const tree = window.gTabsTree?.tree;
                if (!tree) return [];
                const activeSection = resolveCurrentSection();
                return activeSection
                    ? Array.from(activeSection.children).filter(
                          (node) =>
                              !node.closing &&
                              tree.isNode(node) &&
                              !tree.isTransparent(node) &&
                              node.hasAttribute(ATTR.hasChildren)
                      )
                    : tree.allNodes().filter((node) => node.hasAttribute(ATTR.hasChildren));
            }
            const isControlClickable = (key, { canClear, hasParents }) => {
                if (key === "clearWorkspace") return canClear;
                if (key === "collapse" || key === "expand") return hasParents;
                return true;
            };
            const allTopBarButtons = [moreButton, ...controlSpecs.map((s) => s.button)];
            function spawnButtonExitGhost(btn, btnRect, hostEl, hostRect) {
                if (!btnRect?.width || !btnRect?.height || !hostRect?.width) return;
                const isLockBtn = btn === lockButton;
                const ghost = create("div", isLockBtn ? "tt-nav-lock tt-nav-control-ghost" : "tt-nav-tool tt-nav-control-ghost");
                ghost.setAttribute("aria-hidden", "true");
                if (btn.dataset?.action) ghost.dataset.action = btn.dataset.action;
                const pressed = btn.getAttribute("aria-pressed");
                if (pressed) ghost.setAttribute("aria-pressed", pressed);
                const svg = btn.querySelector?.("svg");
                if (svg?.cloneNode) {
                    ghost.append(svg.cloneNode(true));
                }
                ghost.style.position = "absolute";
                ghost.style.left = `${btnRect.left - hostRect.left}px`;
                ghost.style.top = `${btnRect.top - hostRect.top}px`;
                ghost.style.width = `${btnRect.width}px`;
                ghost.style.height = `${btnRect.height}px`;
                ghost.style.margin = "0";
                ghost.style.pointerEvents = "none";
                hostEl.append(ghost);
                const anim = ghost.animate(
                    [
                        { opacity: 1, scale: "1" },
                        { opacity: 0.85, scale: "1.08", offset: 0.22 },
                        { opacity: 0, scale: "0.22" },
                    ],
                    {
                        duration: 240,
                        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
                        fill: "forwards",
                    }
                );
                const cleanup = () => ghost.remove();
                anim.onfinish = cleanup;
                anim.oncancel = cleanup;
            }
            function syncControlsVisibility() {
                const canClear = canClearWorkspace();
                const hasParents = getWorkspaceParents().length > 0;
                let hasMoreItems = false;
                let hasVisible = false;
                const nextHidden = new Map();
                for (const { key, button, prefName, morePrefName } of controlSpecs) {
                    const clickable = isControlClickable(key, { canClear, hasParents });
                    const prefShown = optOn(prefName);
                    const show = prefShown && clickable;
                    nextHidden.set(button, !show);
                    if (show) hasVisible = true;
                    else if (!prefShown && clickable && optOn(morePrefName)) hasMoreItems = true;
                }
                const showMore = optOn("navigatorShowMore") && hasMoreItems;
                nextHidden.set(moreButton, !showMore);
                const nextControlsHidden = !showMore && !hasVisible;

                let anyChanged = controls.hidden !== nextControlsHidden;
                if (!anyChanged) {
                    for (const btn of allTopBarButtons) {
                        if (btn.hidden !== nextHidden.get(btn)) {
                            anyChanged = true;
                            break;
                        }
                    }
                }

                if (anyChanged) {
                    const canAnimate =
                        panel.hasAttribute("open") &&
                        !reduceMotion.matches &&
                        typeof moreButton.animate === "function";

                    if (!canAnimate) {
                        for (const [btn, hide] of nextHidden) btn.hidden = hide;
                        controls.hidden = nextControlsHidden;
                    } else {
                        const headingRect = heading.getBoundingClientRect();
                        const firstRects = new Map();
                        for (const btn of allTopBarButtons) {
                            if (!btn.hidden) {
                                firstRects.set(btn, btn.getBoundingClientRect());
                            }
                        }
                        for (const [btn, hide] of nextHidden) {
                            if (hide && firstRects.has(btn)) {
                                spawnButtonExitGhost(btn, firstRects.get(btn), heading, headingRect);
                            }
                            if (btn._ttFlipAnim) {
                                btn._ttFlipAnim.cancel();
                                btn._ttFlipAnim = null;
                            }
                            btn.hidden = hide;
                        }
                        controls.hidden = nextControlsHidden;

                        for (const [btn, hide] of nextHidden) {
                            if (hide) continue;
                            if (firstRects.has(btn)) {
                                const first = firstRects.get(btn);
                                const last = btn.getBoundingClientRect();
                                const dx = first.left - last.left;
                                const dy = first.top - last.top;
                                if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
                                    const anim = btn.animate(
                                        [
                                            { translate: `${dx}px ${dy}px` },
                                            { translate: "0px 0px" },
                                        ],
                                        {
                                            duration: 420,
                                            easing: "cubic-bezier(0.32, 1.58, 0.58, 1)",
                                        }
                                    );
                                    btn._ttFlipAnim = anim;
                                    const clearRef = () => {
                                        if (btn._ttFlipAnim === anim) btn._ttFlipAnim = null;
                                    };
                                    anim.onfinish = clearRef;
                                    anim.oncancel = clearRef;
                                }
                            } else {
                                const anim = btn.animate(
                                    [
                                        { opacity: 0, scale: "0.24" },
                                        { opacity: 1, scale: "1" },
                                    ],
                                    {
                                        duration: 380,
                                        easing: "cubic-bezier(0.32, 1.58, 0.58, 1)",
                                    }
                                );
                                btn._ttFlipAnim = anim;
                                const clearRef = () => {
                                    if (btn._ttFlipAnim === anim) btn._ttFlipAnim = null;
                                };
                                anim.onfinish = clearRef;
                                anim.oncancel = clearRef;
                            }
                        }
                    }
                }

                if (!showMore) {
                    const moreMenu = document?.getElementById?.(MORE_MENU_ID);
                    if (moreMenu?.state === "open" || moreMenu?.state === "showing") {
                        moreMenu.hidePopup?.();
                    }
                }
            }
            syncControlsVisibility();
            syncMoreButton();
            const scroll = create("div", "tt-nav-scroll");
            surface.append(material, heading, sortBar, scroll);
            panel.append(surface);
            const preview = create("div", "tt-nav-preview");
            preview.id = "tt-parent-navigator-preview";
            preview.setAttribute("role", "tooltip");
            const previewScroll = create("div", "tt-nav-preview-scroll");
            preview.append(previewScroll);
            preview.hidden = true;
            document.documentElement.append(panel, preview);

            function isRightSideTabs() {
                const rootAttr = document.documentElement?.getAttribute?.("zen-right-side");
                if (rootAttr === "true") return true;
                if (rootAttr === "false") return false;
                const boxAttr = toolbox?.getAttribute?.("zen-right-side");
                if (boxAttr === "true") return true;
                if (boxAttr === "false") return false;
                try {
                    if (typeof Services?.prefs?.getBoolPref === "function") {
                        return Boolean(Services.prefs.getBoolPref(ZEN_RIGHT_SIDE_PREF, false));
                    }
                } catch (_) {}
                return false;
            }

            function resolvePopupPosition(anchor) {
                if (!isRightSideTabs()) return "after_start";
                if (anchor === sortModeBtn) return "after_start";
                return "after_end";
            }

            const MAX_FAVICON_CACHE = 256;
            const faviconUriCache = new Map();
            let cachedBounds = null;
            let cachedBoundsKey = "";
            let cachedBoundsTime = 0;
            let lastAppliedBounds = null;
            let lastMaterialBg = "";
            let lastTreeSignature = "";
            let slidingOpen = false;
            let slideSettleTimer = 0;
            let pendingSlidePreviewRow = null;
            let shortcutSummoned = false;
            let manualDrawer = false;
            let scrollbarFadeTimer = 0;
            let scrollbarRestoreTimer = 0;
            let topClipRestoreTimer = 0;
            let clippedScrollHost = null;
            const fadedScrollbars = new Set();
            let nextNodeUid = 1;
            const nodeUidMap = new WeakMap();
            function getNodeUid(node) {
                if (!node || typeof node !== "object") return 0;
                let id = nodeUidMap.get(node);
                if (!id) {
                    id = nextNodeUid++;
                    nodeUidMap.set(node, id);
                }
                return id;
            }
            function invalidateBoundsCache() {
                cachedBounds = null;
                cachedBoundsKey = "";
                cachedBoundsTime = 0;
                lastTreeSignature = "";
            }

            function syncSideState({ reposition = false } = {}) {
                const side = isRightSideTabs() ? "right" : "left";
                const changed = panel.dataset.side !== side || preview.dataset.side !== side;
                if (!changed) return;
                panel.dataset.side = side;
                preview.dataset.side = side;
                pointerAtEdge = false;
                invalidateBoundsCache();
                setPreviewRow(null);
                for (const popupId of [SORT_MENU_ID, MORE_MENU_ID]) {
                    const popupEl = document?.getElementById?.(popupId);
                    if (popupEl?.state === "open" || popupEl?.state === "showing") {
                        popupEl.hidePopup?.();
                    }
                }
                if (reposition && panel.hasAttribute("open")) {
                    window.requestAnimationFrame(() => {
                        if (!panel.hasAttribute("open")) return;
                        if (!isLocked()) {
                            close();
                            return;
                        }
                        const bounds = measureBounds({ manual: manualDrawer });
                        if (bounds) placePanel(bounds);
                        else close();
                    });
                }
            }
            syncSideState();

            function recordPointer(ev) {
                if (ev && Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)) {
                    lastPointerX = ev.clientX;
                    lastPointerY = ev.clientY;
                }
            }
            function clearSlideSettleTimer() {
                if (slideSettleTimer) {
                    window.clearTimeout(slideSettleTimer);
                    slideSettleTimer = 0;
                }
            }
            function clearScrollbarFadeTimers() {
                if (scrollbarFadeTimer) {
                    window.clearTimeout(scrollbarFadeTimer);
                    scrollbarFadeTimer = 0;
                }
                if (scrollbarRestoreTimer) {
                    window.clearTimeout(scrollbarRestoreTimer);
                    scrollbarRestoreTimer = 0;
                }
            }
            function collectUnderlyingTabScrollbars() {
                const inspector = window.InspectorUtils || globalThis.InspectorUtils;
                if (typeof inspector?.getChildrenForNode !== "function") return [];
                const workspaces = window.gZenWorkspaces;
                const candidates = new Set([
                    workspaces?.activeScrollbox,
                    tabStrip?.arrowScrollbox,
                    tabViewport,
                    tabStrip,
                ]);
                for (const el of tabStrip?.querySelectorAll?.("arrowscrollbox, scrollbox") ?? []) {
                    candidates.add(el);
                }
                const scrollbars = [];
                for (const host of candidates) {
                    if (!host) continue;
                    const targetsToInspect = [host];
                    if (host.scrollbox && host.scrollbox !== host) targetsToInspect.push(host.scrollbox);
                    if (host.shadowRoot) {
                        const partBox = host.shadowRoot.querySelector?.("scrollbox");
                        if (partBox && !targetsToInspect.includes(partBox)) targetsToInspect.push(partBox);
                    }
                    for (const box of targetsToInspect) {
                        let kids;
                        try {
                            kids = inspector.getChildrenForNode(box, true);
                        } catch (_) {
                            kids = null;
                        }
                        if (!kids) continue;
                        for (let i = 0; i < kids.length; i++) {
                            const child = kids[i];
                            if (child?.localName === "scrollbar" && !scrollbars.includes(child)) {
                                scrollbars.push(child);
                            }
                        }
                    }
                }
                return scrollbars;
            }
            function scheduleTabScrollbarIdleFade() {
                clearScrollbarFadeTimers();
                let fadeDelay = 650;
                let fadeDuration = 350;
                try {
                    const d = Services?.prefs?.getIntPref?.("ui.scrollbarFadeBeginDelay", 650);
                    if (Number.isFinite(d) && d > 0) fadeDelay = Math.min(1200, Math.max(350, d));
                    const dur = Services?.prefs?.getIntPref?.("ui.scrollbarFadeDuration", 350);
                    if (Number.isFinite(dur) && dur > 0) fadeDuration = Math.min(800, Math.max(150, dur));
                } catch (_) {}
                scrollbarFadeTimer = window.setTimeout(() => {
                    scrollbarFadeTimer = 0;
                    if (!panel.hasAttribute("open")) return;
                    for (const sb of collectUnderlyingTabScrollbars()) {
                        if (!sb?.style) continue;
                        if (!reduceMotion.matches) {
                            sb.style.setProperty("transition", `opacity ${fadeDuration}ms ease-out`, "important");
                        }
                        sb.style.setProperty("opacity", "0", "important");
                        fadedScrollbars.add(sb);
                    }
                }, fadeDelay);
            }
            function restoreUnderlyingTabScrollbars({ immediate = false } = {}) {
                clearScrollbarFadeTimers();
                if (!fadedScrollbars.size) return;
                const overlayMode = Boolean(window.matchMedia?.("(-moz-overlay-scrollbars)")?.matches);
                if (immediate || overlayMode || reduceMotion.matches) {
                    for (const sb of fadedScrollbars) {
                        try {
                            sb.style?.removeProperty?.("opacity");
                            sb.style?.removeProperty?.("transition");
                        } catch (_) {}
                    }
                    fadedScrollbars.clear();
                    return;
                }
                const pending = [...fadedScrollbars];
                fadedScrollbars.clear();
                for (const sb of pending) {
                    try {
                        sb.style?.setProperty?.("transition", "opacity 200ms ease-out");
                        sb.style?.removeProperty?.("opacity");
                    } catch (_) {}
                }
                scrollbarRestoreTimer = window.setTimeout(() => {
                    scrollbarRestoreTimer = 0;
                    for (const sb of pending) {
                        try {
                            sb.style?.removeProperty?.("transition");
                        } catch (_) {}
                    }
                }, 220);
            }
            function clearTopClipRestoreTimer() {
                if (topClipRestoreTimer) {
                    window.clearTimeout(topClipRestoreTimer);
                    topClipRestoreTimer = 0;
                }
            }
            function clearUnderlyingTopClip() {
                clearTopClipRestoreTimer();
                if (clippedScrollHost) {
                    try {
                        clippedScrollHost.style?.removeProperty?.("clip-path");
                    } catch (_) {}
                    clippedScrollHost = null;
                }
            }
            function applyUnderlyingTopClip(bounds, preReadHostRect = null) {
                clearTopClipRestoreTimer();
                const host = window.gZenWorkspaces?.activeScrollbox ?? tabStrip?.arrowScrollbox ?? tabViewport;
                if (clippedScrollHost && clippedScrollHost !== host) {
                    try {
                        clippedScrollHost.style?.removeProperty?.("clip-path");
                    } catch (_) {}
                    clippedScrollHost = null;
                }
                if (!host?.style) return;
                const hostRect = preReadHostRect ?? host.getBoundingClientRect?.();
                if (!hostRect?.height) {
                    host.style.removeProperty("clip-path");
                    return;
                }
                const scale = window.devicePixelRatio || 1;
                const clipPx = Math.max(0, Math.ceil((bounds.top - hostRect.top + 1) * scale) / scale);
                if (clipPx > 0) {
                    host.style.setProperty("clip-path", `inset(${clipPx}px -16px -16px -16px)`);
                    clippedScrollHost = host;
                } else {
                    host.style.removeProperty("clip-path");
                    clippedScrollHost = null;
                }
            }
            function scheduleUnderlyingTopClipRestore({ immediate = false } = {}) {
                clearTopClipRestoreTimer();
                if (!clippedScrollHost) return;
                if (immediate || reduceMotion.matches) {
                    clearUnderlyingTopClip();
                    return;
                }
                topClipRestoreTimer = window.setTimeout(() => {
                    topClipRestoreTimer = 0;
                    if (!panel.hasAttribute("open")) {
                        clearUnderlyingTopClip();
                    }
                }, 260);
            }
            function finishOpenSlide() {
                clearSlideSettleTimer();
                slidingOpen = false;
                const row = pendingSlidePreviewRow;
                pendingSlidePreviewRow = null;
                if (row && panel.hasAttribute("open") && !releaseContextMenu && row.isConnected) {
                    if (typeof row.matches !== "function" || row.matches(":hover")) {
                        setPreviewRow(row);
                    }
                }
            }
            surface.addEventListener("transitionend", (ev) => {
                if (ev.target !== surface || ev.propertyName !== "translate") return;
                if (slidingOpen) {
                    finishOpenSlide();
                } else if (!panel.hasAttribute("open")) {
                    clearUnderlyingTopClip();
                }
            });
            function getCachedAdaptedFavicon(rawUri, paint, paintKey = "") {
                if (!rawUri) return "";
                if (!/^data:image\/svg\+xml/i.test(rawUri)) return rawUri;
                const key = `${rawUri}\0${paintKey}`;
                const hit = faviconUriCache.get(key);
                if (hit) return hit.uri;
                const adapted = adaptSvgUriForImg(rawUri, paint);
                let preload = null;
                if (adapted && typeof window.Image === "function") {
                    try {
                        preload = new window.Image();
                        preload.decoding = "sync";
                        preload.src = adapted;
                    } catch (_) {
                        preload = null;
                    }
                }
                if (faviconUriCache.size >= MAX_FAVICON_CACHE) {
                    const oldest = faviconUriCache.keys().next().value;
                    faviconUriCache.delete(oldest);
                }
                faviconUriCache.set(key, { uri: adapted, preload });
                return adapted;
            }

            function getPanelMetrics() {
                if (panel.hasAttribute("open") && lastAppliedBounds) {
                    const w = lastAppliedBounds.right - lastAppliedBounds.left;
                    const h = lastAppliedBounds.bottom - lastAppliedBounds.top;
                    if (w > 0 && h > 0) {
                        return {
                            left: lastAppliedBounds.left,
                            top: lastAppliedBounds.top,
                            right: lastAppliedBounds.right,
                            bottom: lastAppliedBounds.bottom,
                            width: w,
                            height: h,
                        };
                    }
                }
                const rect = panel.getBoundingClientRect();
                const w = rect.width || parseFloat(panel.style.width) || 0;
                const h = rect.height || parseFloat(panel.style.height) || 0;
                const left = rect.width ? rect.left : (parseFloat(panel.style.left) || 0);
                const top = rect.height ? rect.top : (parseFloat(panel.style.top) || 0);
                return { left, top, right: left + w, bottom: top + h, width: w, height: h };
            }

            function isAtOuterPanelEdge(x, y) {
                if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
                const m = getPanelMetrics();
                if (m.width <= 0 || m.height <= 0 || y < m.top || y >= m.bottom) return false;
                return isRightSideTabs()
                    ? x >= m.right - RIGHT_EDGE_WIDTH - 1 && x <= Math.max(m.right, window.innerWidth) + RIGHT_WINDOW_BORDER_TOLERANCE
                    : x >= -2 && x <= m.left + EDGE_WIDTH;
            }

            function isPointInPanel(x, y) {
                if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
                const m = getPanelMetrics();
                const rightPad = isRightSideTabs() ? RIGHT_WINDOW_BORDER_TOLERANCE : 0;
                if (m.width > 0 && m.height > 0 && x >= m.left && x <= m.right + rightPad && y >= m.top && y < m.bottom) {
                    return true;
                }
                return isInPreviewArea({ clientX: x, clientY: y });
            }

            let sessionGraceUntil = 0;

            function createPanelMenuSession() {
                let activeRelease = null;
                return {
                    open({ keepPreview = false } = {}) {
                        if (!keepPreview) setPreviewRow(null);
                        activeRelease?.();
                        const release = () => {
                            if (releaseContextMenu === release) {
                                releaseContextMenu = null;
                            }
                            if (activeRelease === release) {
                                activeRelease = null;
                            }
                        };
                        activeRelease = release;
                        releaseContextMenu = release;
                    },
                    close({ keepOpen = false, skipLockedPopulate = false } = {}) {
                        activeRelease?.();
                        sessionGraceUntil = Date.now() + 120;
                        if (!panel.hasAttribute("open")) return;
                        window.requestAnimationFrame(() => {
                            if (!panel.hasAttribute("open") || releaseContextMenu) return;
                            syncControlsVisibility();
                            syncMoreButton();
                            syncSortState();
                            syncLockButton();
                            syncBulkState();
                            syncClearWorkspaceButton();
                            syncAiButton();
                            if (isLocked() && !skipLockedPopulate) {
                                populate(scroll.scrollTop);
                            } else if (
                                !keepOpen &&
                                !shortcutSummoned &&
                                !panel.matches(":hover") &&
                                !preview.matches(":hover") &&
                                !isPointInPanel(lastPointerX, lastPointerY)
                            ) {
                                dismiss();
                            }
                        });
                    },
                };
            }

            function ensureSortTooltip(id, getCopy) {
                if (!document?.documentElement || typeof document.createXULElement !== "function") {
                    return null;
                }
                let tip = document.getElementById(id);
                if (!tip) {
                    tip = document.createXULElement("tooltip");
                    tip.id = id;
                    tip.setAttribute("orient", "vertical");
                    const line1 = document.createXULElement("description");
                    line1.className = "tooltip-label";
                    const line2 = document.createXULElement("description");
                    line2.className = "tooltip-label";
                    tip.append(line1, line2);
                    tip.addEventListener("popupshowing", () => {
                        const copy = getCopy();
                        line1.setAttribute("value", copy.primary || "");
                        line2.setAttribute("value", copy.secondary || "");
                        line2.hidden = !copy.secondary;
                    });
                    document.documentElement.append(tip);
                }
                return tip;
            }

            const getSortModeLabel = (modeId, { short = false } = {}) => {
                const mode = parseSortModeSpec(modeId);
                const ts = i18n.strings.tabSort || {};
                return (short ? ts[mode.shortKey] : ts[mode.labelKey]) || mode.id;
            };

            const getViewTooltipCopy = () => {
                const ts = i18n.strings.tabSort || {};
                const activeMode = viewMode !== "tree" ? viewMode : readSortPref(VIEW_SORT_PREF);
                const shortModeLabel = getSortModeLabel(activeMode, { short: true });
                const primary = viewMode !== "tree"
                    ? (ts.viewTipActivePrimary || "Sorted view: {mode} (click to return to tree)").replace("{mode}", shortModeLabel)
                    : (ts.navSortViewTip || ts.viewTipPrimary || "View / Sort: {mode}").replace("{mode}", shortModeLabel);
                return {
                    primary,
                    secondary: ts.viewTipSecondary || "Right-click or pull down to choose sort order",
                };
            };

            ensureSortTooltip(SORT_VIEW_TOOLTIP_ID, getViewTooltipCopy);

            const sortMenuSession = createPanelMenuSession();
            const moreMenuSession = createPanelMenuSession();
            const sortConfirmSession = createPanelMenuSession();
            const inlineRenameSession = createPanelMenuSession();
            let activeInlineRename = null;
            let sortMenuPicked = false;
            let moreMenuPicked = false;

            function activateAiOrganize() {
                setPreviewRow(null);
                if (!panel.hasAttribute("open")) return;
                Promise.resolve(window.gTabsTree?.aiOrganizeFromNavigator?.())
                    .catch(error => window.console.error(error))
                    .finally(() => syncAiButton());
            }

            function activateBulkCollapse(collapsed, animButton = null) {
                if (animButton && !reduceMotion.matches) animateTreeTool(animButton, collapsed);
                window.gTabsTree?.setAllCollapsed(collapsed);
                if (panel.hasAttribute("open")) populate(scroll.scrollTop);
            }

            function activateClearWorkspace() {
                if (clearWorkspace.getAttribute("aria-disabled") === "true") return;
                setPreviewRow(null);
                try {
                    window.gTabsTree?.clearWorkspaceTreeInfo?.();
                } catch (error) {
                    window.console?.error?.(error);
                }
                syncClearWorkspaceButton();
                if (panel.hasAttribute("open")) populate(scroll.scrollTop);
            }

            function activateTabHistory(direction) {
                if (direction === "back") return window.gTabsTree?.goBackSelectedTab?.();
                return window.gTabsTree?.goForwardSelectedTab?.();
            }

            function applySortChoice(value) {
                if (value === "tree") {
                    viewMode = "tree";
                } else {
                    const mode = parseSortModeSpec(value).id;
                    writeSortPref(VIEW_SORT_PREF, mode);
                    viewMode = mode;
                }
                if (panel.hasAttribute("open")) populate(0);
            }

            function ensureSortMenu() {
                if (!document?.documentElement) {
                    return null;
                }
                let menu = document.getElementById(SORT_MENU_ID);
                if (!menu) {
                    menu = document.createXULElement("menupopup");
                    menu.id = SORT_MENU_ID;
                    menu.setAttribute("context", "");
                    menu.addEventListener("command", (ev) => {
                        const value = ev.target?.getAttribute?.("data-sort-value");
                        if (!value) return;
                        ev.stopPropagation();
                        sortMenuPicked = true;
                        applySortChoice(value);
                    });
                    menu.addEventListener("popuphidden", (ev) => {
                        if (ev.target !== menu) return;
                        const picked = sortMenuPicked;
                        sortMenuPicked = false;
                        sortMenuSession.close({ keepOpen: picked });
                    });
                    document.documentElement.append(menu);
                }
                return menu;
            }

            function populateSortMenu(menu) {
                menu.replaceChildren();
                const ts = i18n.strings.tabSort || {};
                for (const mode of TAB_SORT_MODES) {
                    const item = document.createXULElement("menuitem");
                    item.className = "in-menulist tt-sort-view-item";
                    item.setAttribute("role", "menuitemradio");
                    item.setAttribute("label", ts[mode.labelKey] || mode.id);
                    item.setAttribute("data-sort-value", mode.id);
                    const isChecked = viewMode === mode.id;
                    item.setAttribute("aria-checked", String(isChecked));
                    if (isChecked) {
                        item.setAttribute("data-tt-checked", "true");
                    }
                    menu.append(item);
                }
                menu.append(document.createXULElement("menuseparator"));
                const resetItem = document.createXULElement("menuitem");
                resetItem.className = "in-menulist tt-sort-view-item";
                resetItem.setAttribute("role", "menuitemradio");
                resetItem.setAttribute("label", ts.viewTreeReset || "Return to tree view");
                resetItem.setAttribute("data-sort-value", "tree");
                const isTreeChecked = viewMode === "tree";
                resetItem.setAttribute("aria-checked", String(isTreeChecked));
                if (isTreeChecked) {
                    resetItem.setAttribute("data-tt-checked", "true");
                }
                menu.append(resetItem);
            }

            function openSortMenuAt(anchor) {
                if (!anchor || !panel.hasAttribute("open")) return false;
                const menu = ensureSortMenu();
                if (!menu) return false;
                sortMenuPicked = false;
                populateSortMenu(menu);
                sortMenuSession.open();
                try {
                    menu.openPopup(anchor, resolvePopupPosition(anchor), 0, 0, false, false);
                    if (menu.state === "closed") {
                        sortMenuSession.close();
                        return false;
                    }
                } catch (_) {
                    sortMenuSession.close();
                    return false;
                }
                return true;
            }

            function ensureMoreMenu() {
                if (!document?.documentElement) {
                    return null;
                }
                let menu = document.getElementById(MORE_MENU_ID);
                if (!menu) {
                    menu = document.createXULElement("menupopup");
                    menu.id = MORE_MENU_ID;
                    menu.setAttribute("context", "");
                    menu.addEventListener("command", (ev) => {
                        const sortValue = ev.target?.getAttribute?.("data-sort-value");
                        if (sortValue) {
                            ev.stopPropagation();
                            moreMenuPicked = true;
                            applySortChoice(sortValue);
                            return;
                        }
                        const action = ev.target?.getAttribute?.("data-more-action");
                        if (!action || ev.target?.disabled || ev.target?.getAttribute?.("disabled") === "true") {
                            return;
                        }
                        ev.stopPropagation();
                        moreMenuPicked = true;
                        if (action === "tabBack") void activateTabHistory("back");
                        else if (action === "tabForward") void activateTabHistory("forward");
                        else if (action === "ai") activateAiOrganize();
                        else if (action === "collapse") activateBulkCollapse(true);
                        else if (action === "expand") activateBulkCollapse(false);
                        else if (action === "clearWorkspace") activateClearWorkspace();
                        else if (action === "lock") toggleLock();
                    });
                    menu.addEventListener("popuphidden", (ev) => {
                        if (ev.target !== menu) return;
                        moreButton.setAttribute("aria-expanded", "false");
                        const picked = moreMenuPicked;
                        moreMenuPicked = false;
                        moreMenuSession.close({ keepOpen: picked });
                    });
                    document.documentElement.append(menu);
                }
                return menu;
            }

            function makeMoreMenuItem(id, label, { disabled = false, tooltip = "", action = "" } = {}) {
                const item = document.createXULElement("menuitem");
                item.id = id;
                item.setAttribute("label", label);
                if (action) item.setAttribute("data-more-action", action);
                if (disabled) {
                    item.disabled = true;
                    item.setAttribute("disabled", "true");
                }
                if (tooltip) item.setAttribute("tooltiptext", tooltip);
                return item;
            }

            function populateMoreMenu(menu) {
                menu.replaceChildren();
                const strings = i18n.strings;
                const ts = strings.tabSort || {};
                const th = strings.tabHistory || {};
                const aiStrings = strings.ai || {};
                let showIcons = true;
                try {
                    showIcons = Services?.prefs?.getIntPref?.("cmi-Switch-Icon-Package", 1) !== 0;
                } catch (_) {}
                menu.toggleAttribute?.("tt-menu-icons", showIcons);

                syncSortState();
                syncLockButton();
                syncBulkState();
                syncClearWorkspaceButton();
                syncAiButton();
                window.gTabsTree?.syncTabHistoryUI?.();

                const canClear = canClearWorkspace();
                const hasParents = getWorkspaceParents().length > 0;
                const hiddenSpecs = controlSpecs.filter(
                    ({ key, prefName, morePrefName }) =>
                        !optOn(prefName) && isControlClickable(key, { canClear, hasParents }) && optOn(morePrefName)
                );
                if (!hiddenSpecs.length) return false;

                let lastGroup = null;
                for (const { key, group } of hiddenSpecs) {
                    if (lastGroup !== null && group !== lastGroup) {
                        menu.append(document.createXULElement("menuseparator"));
                    }
                    lastGroup = group;

                    if (key === "tabBack") {
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-tabBack",
                            th.backLabel || tabBack.getAttribute("aria-label") || "Previous visited tab",
                            { disabled: tabBack.getAttribute("aria-disabled") === "true", action: "tabBack" }
                        ));
                    } else if (key === "tabForward") {
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-tabForward",
                            th.forwardLabel || tabForward.getAttribute("aria-label") || "Next visited tab",
                            { disabled: tabForward.getAttribute("aria-disabled") === "true", action: "tabForward" }
                        ));
                    } else if (key === "sortView") {
                        const sub = document.createXULElement("menu");
                        sub.id = "tt-nav-more-sortView";
                        const baseLabel = ts.navSortViewLabel || ts.viewMenuSubmenu || "View / Sort";
                        sub.setAttribute(
                            "label",
                            viewMode !== "tree"
                                ? `${baseLabel} · ${getSortModeLabel(viewMode, { short: true })}`
                                : baseLabel
                        );
                        const subPopup = document.createXULElement("menupopup");
                        subPopup.id = "tt-nav-more-sortView-popup";
                        populateSortMenu(subPopup);
                        sub.append(subPopup);
                        menu.append(sub);
                    } else if (key === "ai") {
                        const disabled = aiButton.getAttribute("aria-disabled") === "true";
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-ai",
                            aiButton.getAttribute("aria-label") || aiStrings.navTooltip || "AI Organize",
                            { disabled, tooltip: disabled ? (aiStrings.missingConfig || "") : "", action: "ai" }
                        ));
                    } else if (key === "collapse") {
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-collapse",
                            strings.collapseAll,
                            { action: "collapse" }
                        ));
                    } else if (key === "expand") {
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-expand",
                            strings.expandAll,
                            { action: "expand" }
                        ));
                    } else if (key === "clearWorkspace") {
                        menu.append(makeMoreMenuItem(
                            "tt-nav-more-clearWorkspace",
                            strings.clearTree?.menuWorkspace || "解散全部标签树",
                            {
                                disabled: clearWorkspace.getAttribute("aria-disabled") === "true",
                                action: "clearWorkspace",
                            }
                        ));
                    } else if (key === "lock") {
                        const locked = isLocked();
                        const item = makeMoreMenuItem(
                            "tt-nav-more-lock",
                            locked ? strings.navigator.unlock : strings.navigator.lock,
                            { action: "lock" }
                        );
                        item.toggleAttribute?.("data-locked", locked);
                        menu.append(item);
                    }
                }
                return true;
            }

            function openMoreMenuAt(anchor) {
                if (!anchor || !panel.hasAttribute("open") || !optOn("navigatorShowMore")) return false;
                const menu = ensureMoreMenu();
                if (!menu || !populateMoreMenu(menu)) return false;
                moreMenuPicked = false;
                moreMenuSession.open();
                moreButton.setAttribute("aria-expanded", "true");
                try {
                    if (typeof menu.openPopup === "function") {
                        menu.openPopup(anchor, resolvePopupPosition(anchor), 0, 0, false, false);
                        if (menu.state === "closed") {
                            moreButton.setAttribute("aria-expanded", "false");
                            moreMenuSession.close();
                            return false;
                        }
                    } else {
                        moreButton.setAttribute("aria-expanded", "false");
                        moreMenuSession.close();
                        return false;
                    }
                } catch (_) {
                    moreButton.setAttribute("aria-expanded", "false");
                    moreMenuSession.close();
                    return false;
                }
                return true;
            }

            moreButton.addEventListener("click", (ev) => {
                if (ev.button !== 0) return;
                ev.stopPropagation();
                const menu = document.getElementById(MORE_MENU_ID);
                if (menu?.state === "open" || menu?.state === "showing") {
                    menu.hidePopup?.();
                    return;
                }
                openMoreMenuAt(moreButton);
            });
            moreButton.addEventListener("keydown", (ev) => {
                if (ev.key !== "Enter" && ev.key !== " " && ev.key !== "ArrowDown") return;
                ev.preventDefault();
                ev.stopPropagation();
                openMoreMenuAt(moreButton);
            });

            function bindSortToolButton(button, { onActivate }) {
                let holdTimer = null;
                let holdOpened = false;
                let downY = null;
                const clearHold = () => {
                    if (holdTimer !== null) {
                        clearTimeout(holdTimer);
                        holdTimer = null;
                    }
                };
                button.addEventListener("mousedown", (ev) => {
                    if (ev.button !== 0) return;
                    holdOpened = false;
                    downY = ev.clientY;
                    clearHold();
                    holdTimer = setTimeout(() => {
                        holdTimer = null;
                        if (downY !== null && openSortMenuAt(button)) {
                            holdOpened = true;
                        }
                    }, HOLD_OPEN_DELAY_MS);
                });
                button.addEventListener("mousemove", (ev) => {
                    if (downY === null || !holdTimer) return;
                    if (ev.clientY - downY >= PULL_OPEN_DELTA_PX) {
                        clearHold();
                        if (openSortMenuAt(button)) {
                            holdOpened = true;
                        }
                    }
                });
                const endPress = () => {
                    clearHold();
                    downY = null;
                };
                button.addEventListener("mouseup", endPress);
                button.addEventListener("mouseleave", endPress);
                button.addEventListener("click", (ev) => {
                    if (ev.button !== 0) return;
                    if (holdOpened) {
                        holdOpened = false;
                        ev.preventDefault();
                        ev.stopPropagation();
                        return;
                    }
                    ev.stopPropagation();
                    onActivate();
                });
                button.addEventListener("keydown", (ev) => {
                    if (ev.key !== "Enter" && ev.key !== " ") return;
                    ev.preventDefault();
                    ev.stopPropagation();
                    onActivate();
                });
                button.addEventListener("contextmenu", (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    clearHold();
                    downY = null;
                    openSortMenuAt(button);
                });
            }

            bindSortToolButton(sortView, {
                onActivate: () => {
                    viewMode = viewMode === "tree" ? readSortPref(VIEW_SORT_PREF) : "tree";
                    if (panel.hasAttribute("open")) populate(0);
                },
            });
            sortModeBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                openSortMenuAt(sortModeBtn);
            });
            sortApplyBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                recordPointer(ev);
                if (viewMode === "tree" || sortApplyBtn.hidden) return;
                const mode = parseSortModeSpec(viewMode).id;
                sortConfirmSession.open();
                let closedHandled = false;
                const opened = window.gTabsTree?.requestSortWorkspaceTabs?.(mode, null, {
                    anchor: "navigator",
                    onClose: () => {
                        closedHandled = true;
                        sortConfirmSession.close();
                        if (panel.hasAttribute("open")) populate(scroll.scrollTop);
                    },
                });
                if (!opened && !closedHandled) {
                    sortConfirmSession.close();
                }
            });

            function bindTabHistoryButton(button, direction) {
                const session = createPanelMenuSession();
                window.gTabsTree?.registerNavigatorHistoryButton?.(button, direction, {
                    onMenuOpen: () => session.open(),
                    onMenuClose: () => session.close(),
                });
            }
            bindTabHistoryButton(tabBack, "back");
            bindTabHistoryButton(tabForward, "forward");
            const isLocked = () => panel.hasAttribute("locked");

            let observedBoxSizes = new WeakMap();
            const readObservedEntrySize = (entry) => {
                const box = Array.isArray(entry?.borderBoxSize) ? entry.borderBoxSize[0] : entry?.borderBoxSize;
                if (box && Number.isFinite(box.inlineSize) && Number.isFinite(box.blockSize)) {
                    return { w: box.inlineSize, h: box.blockSize };
                }
                const rect = entry?.contentRect;
                if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)) {
                    return { w: rect.width, h: rect.height };
                }
                return null;
            };
            const resizeObserver = new window.ResizeObserver((entries) => {
                if (Array.isArray(entries) && entries.length > 0) {
                    let anySizeChanged = false;
                    for (const entry of entries) {
                        const target = entry?.target;
                        const size = target ? readObservedEntrySize(entry) : null;
                        if (!target || !size) {
                            anySizeChanged = true;
                            continue;
                        }
                        const prev = observedBoxSizes.get(target);
                        observedBoxSizes.set(target, size);
                        if (prev && (Math.abs(size.w - prev.w) >= 0.5 || Math.abs(size.h - prev.h) >= 0.5)) {
                            anySizeChanged = true;
                        }
                    }
                    if (!anySizeChanged) return;
                }
                invalidateBoundsCache();
                if (!panel.hasAttribute("open")) return;
                const bounds = measureBounds({ manual: manualDrawer });
                if (!bounds) {
                    releaseContextMenu?.();
                    close();
                    return;
                }
                if (
                    lastAppliedBounds &&
                    Math.abs(bounds.left - lastAppliedBounds.left) < 0.5 &&
                    Math.abs(bounds.top - lastAppliedBounds.top) < 0.5 &&
                    Math.abs(bounds.right - lastAppliedBounds.right) < 0.5 &&
                    Math.abs(bounds.bottom - lastAppliedBounds.bottom) < 0.5
                ) {
                    return;
                }
                placePanel(bounds);
            });

            function readSharedTabChromeMetrics(sampleTab, owner) {
                if (!sampleTab || !owner) return null;
                let labelProps = null;
                const nativeLabel = sampleTab.querySelector(".tab-label");
                if (nativeLabel) {
                    const style = owner.getComputedStyle(nativeLabel);
                    labelProps = TAB_LABEL_STYLES.map(prop => [prop, style.getPropertyValue(prop)]);
                }
                let closeProps = null;
                let closeLineWidth = "";
                const nativeClose = sampleTab.querySelector(".tab-close-button");
                if (nativeClose) {
                    const style = owner.getComputedStyle(nativeClose);
                    closeProps = CLOSE_BUTTON_STYLES.map(prop => [prop, style.getPropertyValue(prop)]);
                    const line = owner.getComputedStyle(nativeClose, "::before");
                    if (line.content !== "none") {
                        closeLineWidth = line.width || "";
                    }
                }
                return { labelProps, closeProps, closeLineWidth };
            }

            function readRowMetrics(tab, owner, sharedChrome) {
                const spec = resolveTabFaviconSpec(tab, owner);
                let faviconProps = null;
                let iconMarginStart = "";
                let iconMarginEnd = "";
                if (spec.style) {
                    faviconProps = FAVICON_STYLES.map(prop => [prop, spec.style.getPropertyValue(prop)]);
                    iconMarginStart = spec.style.marginInlineStart;
                    iconMarginEnd = spec.style.marginInlineEnd;
                }
                let layout = null;
                const background = tab.querySelector(".tab-background");
                const content = tab.querySelector(".tab-content");
                if (background && content) {
                    const backgroundStyle = owner.getComputedStyle(background);
                    const contentStyle = owner.getComputedStyle(content);
                    const px = value => Number.parseFloat(value) || 0;
                    const height = Math.max(px(backgroundStyle.height), px(backgroundStyle.minHeight));
                    const paddings = ["block-start", "block-end", "inline-start", "inline-end"].map(side => {
                        const padding = px(contentStyle.getPropertyValue("padding-" + side));
                        const margin = px(backgroundStyle.getPropertyValue("margin-" + side));
                        return [side, Math.max(0, padding - margin) + "px"];
                    });
                    layout = {
                        height,
                        borderRadius: backgroundStyle.borderRadius,
                        cornerShape: backgroundStyle.getPropertyValue("corner-shape"),
                        columnGap: contentStyle.columnGap,
                        spacing: px(backgroundStyle.marginBlockStart) + px(backgroundStyle.marginBlockEnd),
                        paddings,
                    };
                }
                return {
                    spec,
                    faviconProps,
                    iconMarginStart,
                    iconMarginEnd,
                    layout,
                    sharedChrome,
                };
            }

            function tabFaviconFromMetrics(metrics) {
                const icon = create("img", "tt-nav-favicon");
                icon.alt = "";
                icon.decoding = "sync";
                const { spec, faviconProps, iconMarginStart, iconMarginEnd } = metrics;
                const { paint, paintKey, borderRadius } = spec;
                if (faviconProps) {
                    for (const [property, val] of faviconProps) {
                        icon.style.setProperty(property, val);
                    }
                    if (borderRadius) {
                        icon.style.setProperty("border-radius", borderRadius);
                    }
                    icon.style.setProperty("--tt-nav-icon-margin-start", iconMarginStart);
                    icon.style.setProperty("--tt-nav-icon-margin-end", iconMarginEnd);
                }
                // Gecko 的 CSSOM 不提供这个特权属性，用样式声明显式传递 SVG 的颜色。
                icon.style.cssText += "; -moz-context-properties: " + FAVICON_PAINT.join(", ");

                const sources = [...spec.sources];
                const loadNext = () => {
                    icon.src = getCachedAdaptedFavicon(sources.shift(), paint, paintKey);
                    if (sources.length) icon.addEventListener("error", loadNext, { once: true });
                };
                loadNext();
                return icon;
            }

            function applyTabLayoutMetrics(item, row, text, closeButton, metrics) {
                const { sharedChrome, layout } = metrics;
                if (sharedChrome?.labelProps) {
                    for (const [property, val] of sharedChrome.labelProps) {
                        text.style.setProperty(property, val);
                    }
                }
                if (sharedChrome?.closeProps) {
                    for (const [property, val] of sharedChrome.closeProps) {
                        closeButton.style.setProperty(property, val);
                    }
                    if (sharedChrome.closeLineWidth) {
                        closeButton.style.setProperty("--tt-nav-close-line", sharedChrome.closeLineWidth);
                    }
                }
                if (!layout) return;
                if (layout.height) row.style.setProperty("--tt-nav-tab-height", layout.height + "px");
                row.style.borderRadius = layout.borderRadius;
                row.style.setProperty("corner-shape", layout.cornerShape);
                row.style.setProperty("--tt-nav-tab-column-gap", layout.columnGap);
                item.style.setProperty("--tt-nav-row-gap", layout.spacing + "px");
                for (const [side, val] of layout.paddings) {
                    row.style.setProperty("--tt-nav-tab-padding-" + side, val);
                }
            }

            function formatShortTime(ts) {
                if (!Number.isFinite(ts) || ts <= 0) return "";
                const date = new Date(ts);
                const now = new Date();
                const sameDay =
                    date.getFullYear() === now.getFullYear() &&
                    date.getMonth() === now.getMonth() &&
                    date.getDate() === now.getDate();
                try {
                    return new Intl.DateTimeFormat(
                        i18n.locale,
                        sameDay
                            ? { hour: "2-digit", minute: "2-digit" }
                            : { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }
                    ).format(date);
                } catch (_) {
                    return date.toLocaleTimeString();
                }
            }

            function formatFullTime(ts) {
                if (!Number.isFinite(ts) || ts <= 0) return "";
                try {
                    return new Intl.DateTimeFormat(i18n.locale, {
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                    }).format(new Date(ts));
                } catch (_) {
                    return new Date(ts).toLocaleString();
                }
            }

            function tabRow(tab, owner, item, { timeValue = "", timeTitle = "", hideCount = false, preReadMetrics = null, countTextOverride = null } = {}) {
                const metrics = preReadMetrics || readRowMetrics(tab, owner, readSharedTabChromeMetrics(tab, owner));
                const row = create("div", "tt-nav-tab");
                const label = tabLabel(tab);
                const text = create("bdi", "tt-nav-label", label);
                text.setAttribute("aria-hidden", "true");
                const select = create("button", "tt-nav-select");
                select.type = "button";
                select.setAttribute("aria-label", label);
                if (timeTitle) {
                    select.title = `${label}\n${timeTitle}`;
                }
                const closeButton = create("button", "tt-nav-close tab-close-button close-icon");
                closeButton.type = "button";
                closeButton.setAttribute("fadein", "true");
                closeButton.setAttribute(
                    "aria-label",
                    hideCount ? (i18n.strings.tabSort?.closeTab || i18n.strings.closeTree) : i18n.strings.closeTree
                );
                const action = create("span", "tt-nav-action");
                const count = hideCount
                    ? ""
                    : (countTextOverride !== null ? countTextOverride : tab.querySelector(".tt-count")?.textContent);
                const badge = create("span", "tt-count", count);
                badge.setAttribute("aria-hidden", "true");
                if (hideCount) badge.hidden = true;
                if (timeValue) {
                    const timeEl = create("span", "tt-nav-time", timeValue);
                    timeEl.setAttribute("aria-hidden", "true");
                    action.append(badge, timeEl, closeButton);
                } else {
                    action.append(badge, closeButton);
                }
                row.title = "";
                row.append(tabFaviconFromMetrics(metrics), text, select, action);
                applyTabLayoutMetrics(item, row, text, closeButton, metrics);

                targets.set(row, { tab, owner });
                return row;
            }

            function applySelectionHighlight() {
                const tree = window.gTabsTree?.tree;
                if (!tree) return;
                const selected = gBrowser.selectedTab;
                const activeNodes = new Set();
                if (viewMode === "tree") {
                    let node = tree.nodeOf(selected);
                    const section = node?.parentElement;
                    while (node && node.parentElement === section && !activeNodes.has(node)) {
                        activeNodes.add(node);
                        node = tree.parentOf(node);
                    }
                }
                for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                    const { tab } = targets.get(row);
                    const active = viewMode === "tree"
                        ? activeNodes.has(tree.nodeOf(tab))
                        : tab === selected;
                    row.toggleAttribute("data-active-branch", active);
                    const select = row.querySelector(".tt-nav-select");
                    if (tab === selected) select.setAttribute("aria-current", "true");
                    else select.removeAttribute("aria-current");
                }
            }

            function clearPreviewAimTimer() {
                if (previewAimTimer) {
                    window.clearTimeout(previewAimTimer);
                    previewAimTimer = 0;
                }
            }

            function setPreviewRow(row) {
                clearPreviewAimTimer();
                if (row === previewRow) return;
                previewRow?.querySelector(".tt-nav-select")?.removeAttribute("aria-describedby");
                preview.hidden = true;
                previewTargets = new WeakMap();
                previewRow = row;
                if (row) showPreview(row);
            }

            function placePreview(bounds) {
                const rightSpace = window.innerWidth - bounds.right;
                const useLeft = isRightSideTabs()
                    ? bounds.left >= 160 || bounds.left >= rightSpace
                    : rightSpace < 220 && bounds.left > rightSpace;
                const maxWidth = Math.min(420, Math.max(0, (useLeft ? bounds.left : rightSpace) - 6));
                preview.dataset.previewSide = useLeft ? "left" : "right";
                preview.style.setProperty("--tt-nav-preview-width", maxWidth + "px");
                preview.style.setProperty("--tt-nav-preview-height", bounds.bottom - bounds.top + "px");
                preview.style.left = useLeft ? "auto" : bounds.right + "px";
                preview.style.right = useLeft ? window.innerWidth - bounds.left + "px" : "auto";
                const rowTop = previewRow.getBoundingClientRect().top;
                const previewHeight = preview.getBoundingClientRect().height;
                preview.style.top = Math.max(bounds.top, Math.min(rowTop, bounds.bottom - previewHeight)) + "px";
            }

            function isInPreviewArea({ clientX, clientY }) {
                if (preview.hidden || !previewRow) return false;
                const bounds = preview.getBoundingClientRect();
                if (clientY < bounds.top || clientY >= bounds.bottom) return false;
                // 把标签行到预览之间的侧栏留白也算作预览的鼠标区域。
                const row = previewRow.getBoundingClientRect();
                return clientX >= Math.min(bounds.left, row.right) &&
                    clientX < Math.max(bounds.right, row.left);
            }

            function showPreview(row) {
                if (viewMode !== "tree") return;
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
                        previewTargets.set(item, { tab, owner: target.owner });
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
                const { lock, unlock, clickToLock, clickToUnlock } = i18n.strings.navigator;
                const locked = isLocked();
                lockButton.setAttribute("aria-pressed", String(locked));
                lockButton.setAttribute("aria-label", lock);
                lockButton.title = locked ? unlock : lock;
                const blankTip = locked ? (clickToUnlock || unlock) : (clickToLock || lock);
                panel.title = blankTip;
                surface.title = blankTip;
                scroll.title = blankTip;
            }

            function syncMoreButton() {
                const label = i18n.strings.moreActions || i18n.strings.navigator?.more || "More actions";
                moreButton.setAttribute("aria-label", label);
                moreButton.title = label;
            }

            function syncClearWorkspaceButton() {
                const label = i18n.strings.clearTree?.menuWorkspace || "解散全部标签树";
                clearWorkspace.setAttribute("aria-label", label);
                clearWorkspace.title = label;
                const canClear = canClearWorkspace();
                clearWorkspace.setAttribute("aria-disabled", canClear ? "false" : "true");
                syncControlsVisibility();
            }

            function resolveCurrentSection() {
                const tree = window.gTabsTree?.tree;
                return (
                    window.gTabsTree?.resolveActiveWorkspaceSection?.() ||
                    (() => {
                        const strip = window.gZenWorkspaces?.activeWorkspaceStrip;
                        if (strip?.classList?.contains?.("zen-workspace-normal-tabs-section")) {
                            return strip;
                        }
                        const candidate = strip?.querySelector?.(".zen-workspace-normal-tabs-section");
                        if (candidate) return candidate;
                        const selNode = tree?.nodeOf?.(gBrowser.selectedTab);
                        return selNode?.parentElement || tree?.sections?.()?.[0] || null;
                    })()
                );
            }

            function syncBulkState() {
                const tree = window.gTabsTree?.tree;
                const parents = getWorkspaceParents();
                const hasParents = parents.length > 0;
                collapseAll.setAttribute("aria-pressed", String(hasParents && parents.every(node => tree.hasCollapsedAttr(node))));
                expandAll.setAttribute("aria-pressed", String(hasParents && parents.every(node => !tree.hasCollapsedAttr(node))));
                syncControlsVisibility();
            }

            function syncAiButton() {
                const aiStrings = i18n.strings.ai || {};
                const state = window.gTabsTree?.getAiButtonState?.() || {
                    busy: false,
                    configured: true,
                    selectedCount: 0,
                };
                const busy = Boolean(state.busy);
                const configured = state.configured !== false;
                if (busy) aiButton.setAttribute("data-busy", "true");
                else aiButton.removeAttribute("data-busy");
                if (!busy && !configured) aiButton.setAttribute("data-unconfigured", "true");
                else aiButton.removeAttribute("data-unconfigured");
                aiButton.setAttribute("aria-busy", busy ? "true" : "false");
                aiButton.setAttribute("aria-disabled", !busy && !configured ? "true" : "false");
                let label;
                if (busy) {
                    label = aiStrings.navBusy || aiStrings.navTooltip || "AI 智能整理";
                } else {
                    const base = aiStrings.navTooltip || "AI 智能整理";
                    label = !configured && aiStrings.navUnconfiguredSuffix
                        ? `${base}${aiStrings.navUnconfiguredSuffix}`
                        : base;
                }
                aiButton.setAttribute("aria-label", label);
                aiButton.title = label;
            }

            function syncSortState() {
                const ts = i18n.strings.tabSort || {};
                const activeViewMode = viewMode !== "tree" ? parseSortModeSpec(viewMode) : null;
                sortView.setAttribute("aria-pressed", activeViewMode ? "true" : "false");
                sortView.setAttribute("aria-label", getViewTooltipCopy().primary);
                const avail = window.gTabsTree?.getSortWorkspaceAvailability?.() || { canSort: false, count: 0 };
                const canSort = Boolean(avail.canSort);
                const canAnimate =
                    panel.hasAttribute("open") &&
                    !reduceMotion.matches &&
                    typeof sortBar.animate === "function";
                const wasBarHidden = sortBar.hidden;
                const wasApplyHidden = sortApplyBtn.hidden;

                if (activeViewMode) {
                    const shortLabel = getSortModeLabel(activeViewMode.id, { short: true });
                    const scrollFirstTop = canAnimate && wasBarHidden ? scroll.getBoundingClientRect().top : NaN;
                    const prevApplyRect =
                        canAnimate && !wasBarHidden && !wasApplyHidden && !canSort
                            ? sortApplyBtn.getBoundingClientRect()
                            : null;
                    const barRectBefore = prevApplyRect ? sortBar.getBoundingClientRect() : null;

                    sortBar.hidden = false;
                    sortModeBtn.textContent = `${(ts.barPrefix || "View: {mode}").replace("{mode}", shortLabel)} \u25BE`;
                    sortApplyLabel.textContent = ts.barSortBtn || "Sort";
                    const sortTip = (ts.barSortTooltip || "Sort tabs: {mode}").replace(
                        "{mode}",
                        getSortModeLabel(activeViewMode.id)
                    );
                    sortApplyBtn.title = sortTip;
                    sortApplyBtn.setAttribute("aria-label", sortTip);

                    if (prevApplyRect && barRectBefore?.width && sortApplyBtn.cloneNode) {
                        const applyGhost = sortApplyBtn.cloneNode(true);
                        applyGhost.classList.add("tt-nav-control-ghost");
                        applyGhost.setAttribute("aria-hidden", "true");
                        applyGhost.tabIndex = -1;
                        applyGhost.style.position = "absolute";
                        applyGhost.style.left = `${prevApplyRect.left - barRectBefore.left}px`;
                        applyGhost.style.top = `${prevApplyRect.top - barRectBefore.top}px`;
                        applyGhost.style.margin = "0";
                        applyGhost.style.pointerEvents = "none";
                        sortBar.append(applyGhost);
                        const gAnim = applyGhost.animate(
                            [
                                { opacity: 1, scale: "1" },
                                { opacity: 0, scale: "0.3" },
                            ],
                            { duration: 220, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" }
                        );
                        gAnim.onfinish = () => applyGhost.remove();
                        gAnim.oncancel = () => applyGhost.remove();
                    }

                    sortApplyBtn.hidden = !canSort;

                    if (canAnimate && wasBarHidden) {
                        sortBar.animate(
                            [
                                { opacity: 0, translate: "0 -6px", scale: "0.96" },
                                { opacity: 1, translate: "0 0", scale: "1" },
                            ],
                            { duration: 340, easing: "cubic-bezier(0.32, 1.48, 0.58, 1)" }
                        );
                        const dy = scrollFirstTop - scroll.getBoundingClientRect().top;
                        if (Math.abs(dy) > 0.5) {
                            scroll.animate(
                                [{ translate: `0 ${dy}px` }, { translate: "0 0" }],
                                { duration: 360, easing: "cubic-bezier(0.32, 1.48, 0.58, 1)" }
                            );
                        }
                    } else if (canAnimate && !wasBarHidden && wasApplyHidden && canSort) {
                        sortApplyBtn.animate(
                            [
                                { opacity: 0, scale: "0.28" },
                                { opacity: 1, scale: "1" },
                            ],
                            { duration: 360, easing: "cubic-bezier(0.32, 1.58, 0.58, 1)" }
                        );
                    }
                } else {
                    if (canAnimate && !wasBarHidden) {
                        const barRect = sortBar.getBoundingClientRect();
                        const surfRect = surface.getBoundingClientRect();
                        const scrollFirstTop = scroll.getBoundingClientRect().top;
                        if (barRect.width > 0 && surfRect.width > 0 && sortBar.cloneNode) {
                            const barGhost = sortBar.cloneNode(true);
                            barGhost.classList.add("tt-nav-control-ghost");
                            barGhost.setAttribute("aria-hidden", "true");
                            barGhost.style.position = "absolute";
                            barGhost.style.left = `${barRect.left - surfRect.left}px`;
                            barGhost.style.top = `${barRect.top - surfRect.top}px`;
                            barGhost.style.width = `${barRect.width}px`;
                            barGhost.style.height = `${barRect.height}px`;
                            barGhost.style.margin = "0";
                            barGhost.style.pointerEvents = "none";
                            surface.append(barGhost);
                            const gAnim = barGhost.animate(
                                [
                                    { opacity: 1, translate: "0 0", scale: "1" },
                                    { opacity: 0, translate: "0 -6px", scale: "0.96" },
                                ],
                                { duration: 200, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" }
                            );
                            gAnim.onfinish = () => barGhost.remove();
                            gAnim.oncancel = () => barGhost.remove();
                        }
                        sortBar.hidden = true;
                        const dy = scrollFirstTop - scroll.getBoundingClientRect().top;
                        if (Math.abs(dy) > 0.5) {
                            scroll.animate(
                                [{ translate: `0 ${dy}px` }, { translate: "0 0" }],
                                { duration: 360, easing: "cubic-bezier(0.32, 1.48, 0.58, 1)" }
                            );
                        }
                    } else {
                        sortBar.hidden = true;
                    }
                }
                panel.dataset.viewMode = viewMode;
            }

            function computeTreeSignature(section, parentEntries, fixedTreeColor) {
                const expanded = document.documentElement?.getAttribute?.("zen-sidebar-expanded") || "";
                const parts = [
                    i18n.locale || "",
                    i18n.isRtl ? "rtl" : "ltr",
                    expanded,
                    fixedTreeColor || "",
                    String(getNodeUid(section)),
                ];
                for (const { node, tab, parentNode, countText, treeColor } of parentEntries) {
                    parts.push(
                        `${getNodeUid(node)}:${getNodeUid(tab)}:${getNodeUid(parentNode)}:` +
                        `${tabLabel(tab)}\u0001${countText || ""}\u0001${treeColor || ""}\u0001` +
                        `${tab.getAttribute?.("image") || ""}\u0001${tab.iconImage?.getAttribute?.("src") || tab.iconImage?.src || ""}\u0001` +
                        `${tab.getAttribute?.("data-custom-favicon") || ""}\u0001${tab.getAttribute?.("pending") || ""}`
                    );
                }
                return parts.join("\u0002");
            }

            function populate(scrollTop = 0, { force = false } = {}) {
                const prevSection = displayedSection;
                const strings = i18n.strings;
                const { empty } = strings.navigator;
                const tree = window.gTabsTree?.tree;
                const section = !window.closed && tree ? resolveCurrentSection() : null;
                if (
                    !force &&
                    activeInlineRename &&
                    section === prevSection &&
                    activeInlineRename.tab?.isConnected &&
                    !activeInlineRename.tab.closing
                ) {
                    return;
                }
                pendingSlidePreviewRow = null;
                setPreviewRow(null);
                displayedSection = section;
                if (panel.hasAttribute("open") && section !== prevSection) {
                    const ws = window.gZenWorkspaces;
                    for (const el of [ws?.activeWorkspaceIndicator, ws?.activeScrollbox]) {
                        if (el) {
                            try {
                                resizeObserver.observe(el, { box: "border-box" });
                            } catch (_) {}
                        }
                    }
                    invalidateBoundsCache();
                    const nextBounds = measureBounds({ manual: manualDrawer });
                    if (!nextBounds) {
                        releaseContextMenu?.();
                        close();
                        return;
                    }
                    placePanel(nextBounds);
                }

                // 第一阶段（纯读取）：在修改任何面板 DOM / 属性前集中读取标签计算样式，避免读写交替触发强制同步重排。
                let treeEntries = null;
                let sortedRenderPlan = null;
                let canReuseTreeDom = false;
                let nextTreeSig = "";
                const fixedTreeColor = document.documentElement?.style?.getPropertyValue?.("--tt-fixed-tree-color") || "";

                if (section && tree) {
                    if (viewMode === "tree") {
                        const parents = Array.from(section.children).filter(node =>
                            !node.closing &&
                            (node.hasAttribute(ATTR.hasChildren) || node.hasAttribute(ATTR.virtualGroup)) &&
                            tree.isNode(node) &&
                            !tree.isTransparent(node)
                        );
                        const rawEntries = [];
                        for (const node of parents) {
                            const tab = tree.leadOf(node);
                            if (!tab || tab.closing) continue;
                            const customTreeColor = tab.style?.getPropertyValue?.("--tt-custom-tree-color") || "";
                            rawEntries.push({
                                node,
                                tab,
                                parentNode: tree.parentOf(node),
                                countText: tab.querySelector(".tt-count")?.textContent || "",
                                treeColor: customTreeColor || fixedTreeColor || tab.style?.getPropertyValue?.("--tt-tree-color") || "",
                            });
                        }
                        nextTreeSig = computeTreeSignature(section, rawEntries, fixedTreeColor);
                        const existingChild = scroll.children?.[0] || scroll.firstElementChild;
                        const existingMatchesState = rawEntries.length > 0
                            ? Boolean(existingChild?.classList?.contains?.("tt-nav-roots"))
                            : Boolean(existingChild?.classList?.contains?.("tt-nav-empty") && existingChild.textContent === empty);
                        if (!force && nextTreeSig && nextTreeSig === lastTreeSignature && existingMatchesState) {
                            canReuseTreeDom = true;
                        } else {
                            const sharedChrome = rawEntries.length > 0
                                ? readSharedTabChromeMetrics(rawEntries[0].tab, window)
                                : null;
                            treeEntries = rawEntries.map(entry => ({
                                ...entry,
                                metrics: readRowMetrics(entry.tab, window, sharedChrome),
                            }));
                        }
                    } else {
                        lastTreeSignature = "";
                        const sorted = window.gTabsTree?.getSortedTabsInSection?.(section, viewMode);
                        const entries = (sorted?.items || []).filter(e => e?.tab && !e.tab.closing);
                        const sharedChrome = entries.length > 0
                            ? readSharedTabChromeMetrics(entries[0].tab, window)
                            : null;
                        sortedRenderPlan = {
                            isViewCountMode: sorted?.mode?.field === "views",
                            entries: entries.map(entry => ({
                                entry,
                                metrics: readRowMetrics(entry.tab, window, sharedChrome),
                            })),
                        };
                    }
                } else {
                    lastTreeSignature = "";
                }

                // 第二阶段（纯写入）：批量更新控件状态与滚动列表 DOM。
                const nextDir = i18n.isRtl ? "rtl" : "ltr";
                if (panel.lang !== i18n.locale) panel.lang = i18n.locale;
                if (panel.dir !== nextDir) panel.dir = nextDir;
                if (titleButton.textContent !== strings.menu) titleButton.textContent = strings.menu;
                if (title.dir !== nextDir) title.dir = nextDir;
                if (collapseAll.getAttribute("aria-label") !== strings.collapseAll) {
                    collapseAll.setAttribute("aria-label", strings.collapseAll);
                    collapseAll.title = strings.collapseAll;
                }
                if (expandAll.getAttribute("aria-label") !== strings.expandAll) {
                    expandAll.setAttribute("aria-label", strings.expandAll);
                    expandAll.title = strings.expandAll;
                }
                syncControlsVisibility();
                syncMoreButton();
                syncSortState();
                syncLockButton();
                syncBulkState();
                syncClearWorkspaceButton();
                syncAiButton();
                window.gTabsTree?.syncTabHistoryUI?.();

                if (canReuseTreeDom) {
                    scroll.scrollTop = scrollTop;
                    applySelectionHighlight();
                    return;
                }

                targets = new WeakMap();
                const list = create("ul", "tt-nav-roots");
                if (treeEntries) {
                    const parentItems = new Map();
                    for (const { node, tab, parentNode, countText, treeColor, metrics } of treeEntries) {
                        const parentItem = parentItems.get(parentNode);
                        const item = create("li");
                        if (treeColor) item.style.setProperty("--tt-nav-tree-color", treeColor);
                        item.append(tabRow(tab, window, item, {
                            preReadMetrics: metrics,
                            countTextOverride: countText,
                        }));
                        let branch = list;
                        if (parentItem) {
                            branch = parentItem.querySelector(":scope > ul");
                            if (!branch) {
                                branch = create("ul");
                                const parentRow = parentItem.querySelector(":scope > .tt-nav-tab");
                                const parentIcon = parentRow?.querySelector(":scope > .tt-nav-favicon");
                                const pad = parentRow?.style.getPropertyValue("--tt-nav-tab-padding-inline-start")?.trim();
                                const margin = parentIcon?.style.getPropertyValue("--tt-nav-icon-margin-start")?.trim();
                                branch.style.setProperty("--tt-nav-parent-padding-inline-start", pad || "7px");
                                branch.style.setProperty(
                                    "--tt-nav-parent-icon-margin-start",
                                    margin && /^-?\d+(?:\.\d+)?px$/.test(margin) ? margin : "0px"
                                );
                                parentItem.append(branch);
                            }
                        }
                        branch.append(item);
                        parentItems.set(node, item);
                    }
                    lastTreeSignature = nextTreeSig;
                } else if (sortedRenderPlan) {
                    const { isViewCountMode, entries } = sortedRenderPlan;
                    const tsStrings = strings.tabSort || {};
                    const number = new Intl.NumberFormat(i18n.locale, { useGrouping: false });
                    const winKey = isViewCountMode ? window.gTabsTree?.getViewCountWindowInfo?.()?.key : "";
                    const rawWinLabel = (winKey && tsStrings.viewWindowOptions?.[winKey]) || "";
                    const cleanWinLabel = rawWinLabel.replace(/\s*[（(][^）)]*[）)]\s*$/u, "").trim();
                    for (const { entry, metrics } of entries) {
                        const { tab, timestamp, viewCount } = entry;
                        const count = Number.isFinite(viewCount) ? viewCount : 0;
                        const countTooltip = (tsStrings.viewCountTooltipFmt || "Views: {n}").replace(
                            "{n}",
                            number.format(count)
                        );
                        const item = create("li");
                        item.append(tabRow(tab, window, item, {
                            preReadMetrics: metrics,
                            timeValue: isViewCountMode
                                ? (tsStrings.viewCountBadgeFmt || "{n}").replace("{n}", number.format(count))
                                : formatShortTime(timestamp),
                            timeTitle: isViewCountMode
                                ? (cleanWinLabel ? `${countTooltip} · ${cleanWinLabel}` : countTooltip)
                                : formatFullTime(timestamp),
                            hideCount: true,
                        }));
                        list.append(item);
                    }
                }

                scroll.replaceChildren(list.childElementCount ? list : create("p", "tt-nav-empty", empty));
                scroll.scrollTop = scrollTop;
                applySelectionHighlight();
            }

            function getCachedOrMeasureBounds(stripBounds, sidebarBounds) {
                const rightSide = isRightSideTabs();
                const key =
                    `${rightSide ? 1 : 0}|${window.innerWidth}x${window.innerHeight}|` +
                    `${Math.round(stripBounds.left)},${Math.round(stripBounds.top)},${Math.round(stripBounds.right)},${Math.round(stripBounds.bottom)}|` +
                    `${Math.round(sidebarBounds.left)},${Math.round(sidebarBounds.top)},${Math.round(sidebarBounds.right)},${Math.round(sidebarBounds.bottom)}`;
                const now = Date.now();
                if (
                    cachedBounds &&
                    cachedBoundsKey === key &&
                    (panel.hasAttribute("open") || now - cachedBoundsTime < 120)
                ) {
                    return cachedBounds;
                }
                const measured = measureBounds();
                cachedBounds = measured;
                cachedBoundsKey = key;
                cachedBoundsTime = now;
                return measured;
            }

            function edgeBounds(x, extraRightSlack = 0) {
                syncSideState();
                const getBounds = element => window.windowUtils.getBoundsWithoutFlushing(element);
                const stripBounds = getBounds(tabStrip);
                if (!stripBounds.width || !stripBounds.height) return null;

                const sidebarBounds = toolbox ? getBounds(toolbox) : stripBounds;
                if (isRightSideTabs()) {
                    const width = RIGHT_EDGE_WIDTH + extraRightSlack;
                    let rawRight = Math.min(window.innerWidth, Math.max(stripBounds.right, sidebarBounds.right));
                    if (window.innerWidth - rawRight > 0 && window.innerWidth - rawRight <= 12) {
                        rawRight = window.innerWidth;
                    }
                    const preStart = Math.max(0, Math.floor(rawRight) - width);
                    if (x < preStart || x > Math.ceil(rawRight) + RIGHT_WINDOW_BORDER_TOLERANCE) return null;

                    const bounds = getCachedOrMeasureBounds(stripBounds, sidebarBounds);
                    if (!bounds) return null;
                    const outerRight =
                        window.innerWidth - bounds.right >= 0 && window.innerWidth - bounds.right <= 12
                            ? window.innerWidth
                            : bounds.right;
                    const edgeStart = Math.max(bounds.left, Math.floor(bounds.right) - width);
                    return x >= edgeStart && x <= Math.ceil(outerRight) + RIGHT_WINDOW_BORDER_TOLERANCE ? bounds : null;
                }

                const left = Math.max(0, Math.min(stripBounds.left, sidebarBounds.left));
                if (x < left || x >= left + EDGE_WIDTH) return null;

                const bounds = getCachedOrMeasureBounds(stripBounds, sidebarBounds);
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
                const wrapperBounds = tabViewport?.getBoundingClientRect?.();
                const clipTop = wrapperBounds?.height ? Math.max(viewport.top, wrapperBounds.top) : viewport.top;

                const newTab = scrollbox.querySelector("#tabs-newtab-button");
                const newTabBounds = newTab?.getBoundingClientRect();
                if (newTabBounds?.height && newTabBounds.bottom > clipTop && newTabBounds.top < viewport.bottom &&
                    window.getComputedStyle(newTab).visibility === "visible") {
                    start = Math.min(start, Math.max(clipTop, newTabBounds.top));
                }
                for (const row of scrollbox.querySelectorAll(".tabbrowser-tab, tab-group, zen-folder")) {
                    const background = row.querySelector(":scope > .tab-stack > .tab-background");
                    const bounds = (background ?? row).getBoundingClientRect();
                    if (!bounds.height || bounds.bottom <= clipTop || bounds.top >= viewport.bottom) continue;
                    if (window.getComputedStyle(row).visibility !== "visible") continue;
                    start = Math.min(start, Math.max(clipTop, bounds.top));
                    break;
                }
                return start;
            }

            function computeCompactFallbackTop() {
                const navBar = document.getElementById("nav-bar");
                if (navBar) {
                    const st = window.getComputedStyle(navBar);
                    const nr = navBar.getBoundingClientRect();
                    if (
                        st.visibility === "visible" &&
                        nr.height > 0 &&
                        nr.bottom > 0 &&
                        nr.bottom < window.innerHeight * 0.45 &&
                        nr.right > 24 &&
                        nr.left < window.innerWidth - 24
                    ) {
                        return Math.max(6, Math.ceil(nr.bottom) + 6);
                    }
                }
                const tabbox = document.getElementById("tabbrowser-tabbox");
                const tr = tabbox?.getBoundingClientRect?.();
                if (tr && Number.isFinite(tr.top) && tr.top >= 0 && tr.top < window.innerHeight * 0.45) {
                    return Math.max(6, Math.ceil(tr.top) + 6);
                }
                return 6;
            }

            function measureBounds({ manual = manualDrawer } = {}) {
                const rightSide = isRightSideTabs();
                const expandedSidebar = document.documentElement?.getAttribute?.("zen-sidebar-expanded") === "true";
                const strip = tabStrip.getBoundingClientRect();
                const sidebar = toolbox?.getBoundingClientRect() ?? strip;
                const offscreen =
                    !strip.width ||
                    !strip.height ||
                    (rightSide
                        ? Math.min(strip.left, sidebar.left) >= window.innerWidth - 12
                        : Math.max(strip.right, sidebar.right) <= 12);

                if (offscreen) {
                    if (!manual) return null;
                    const drawerWidth = Math.min(280, Math.max(236, Math.round(window.innerWidth * 0.24)));
                    const edgeInset = 6;
                    const left = rightSide
                        ? Math.max(16, window.innerWidth - edgeInset - drawerWidth)
                        : edgeInset;
                    const right = rightSide
                        ? Math.max(left + 120, window.innerWidth - edgeInset)
                        : Math.min(window.innerWidth - 16, left + drawerWidth);
                    const top = computeCompactFallbackTop();
                    const bottom = Math.max(top + 120, window.innerHeight - 6);
                    return { left, right, top, bottom, drawerExpanded: true, floatingDrawer: true };
                }

                let left = Math.max(0, Math.min(strip.left, sidebar.left));
                let right = Math.min(window.innerWidth, Math.max(strip.right, sidebar.right));
                if (rightSide && window.innerWidth - right > 0 && window.innerWidth - right <= 2) {
                    right = window.innerWidth;
                }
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
                const scale = window.devicePixelRatio || 1;
                top = Math.max(0, Math.ceil(top * scale) / scale - 1);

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

                let drawerExpanded = false;
                let floatingDrawer = false;
                if (!expandedSidebar && manual) {
                    const targetWidth = Math.min(
                        Math.max(right - left, 260),
                        Math.max(200, window.innerWidth - 24)
                    );
                    if (rightSide) {
                        left = Math.max(8, right - targetWidth);
                    } else {
                        right = Math.min(window.innerWidth - 8, left + targetWidth);
                    }
                    drawerExpanded = true;
                    floatingDrawer = true;
                }

                return { left, right, top, bottom, drawerExpanded, floatingDrawer };
            }

            function onChromePointer(event) {
                if (event.target?.ownerDocument !== document) {
                    return;
                }
                recordPointer(event);
                if (
                    event.type === "mousedown" &&
                    shortcutSummoned &&
                    !isLocked() &&
                    !releaseContextMenu &&
                    panel.hasAttribute("open")
                ) {
                    const hit = event.target;
                    if (
                        !panel.contains(hit) &&
                        !preview.contains(hit) &&
                        !hit?.closest?.("menupopup, panel, dialog, #tt-sort-confirm-overlay, #tt-navigator-toggle-button")
                    ) {
                        shortcutSummoned = false;
                        dismiss();
                    }
                }
            }

            function onContentMouseDown(event) {
                const source = event.target?.ownerDocument?.defaultView;
                if (
                    !event.isTrusted ||
                    !source ||
                    source === window ||
                    releaseContextMenu ||
                    isLocked() ||
                    !panel.hasAttribute("open")
                ) {
                    return;
                }
                if (shortcutSummoned) {
                    shortcutSummoned = false;
                    dismiss();
                }
            }

            function close() {
                for (const popupId of [SORT_MENU_ID, MORE_MENU_ID]) {
                    const popup = document?.getElementById?.(popupId);
                    if (popup && popup.state && popup.state !== "closed") {
                        try {
                            popup.hidePopup?.();
                        } catch (_) {}
                    }
                }
                activeInlineRename?.cancel?.();
                cancelActiveDrag();
                clearPreviewAimTimer();
                clearSlideSettleTimer();
                restoreUnderlyingTabScrollbars();
                scheduleUnderlyingTopClipRestore();
                slidingOpen = false;
                pendingSlidePreviewRow = null;
                shortcutSummoned = false;
                manualDrawer = false;
                lastAppliedBounds = null;
                lastPointerX = NaN;
                lastPointerY = NaN;
                document.documentElement?.removeAttribute?.("tt-nav-open");
                const toggleBtn = document?.getElementById?.("tt-navigator-toggle-button");
                if (toggleBtn) {
                    toggleBtn.removeAttribute("open");
                    toggleBtn.removeAttribute("checked");
                    toggleBtn.setAttribute("aria-pressed", "false");
                }
                panel.removeAttribute("data-drawer");
                panel.removeAttribute("data-floating-drawer");
                if (!panel.hasAttribute("open")) {
                    return;
                }
                for (const ghost of panel.querySelectorAll(".tt-nav-control-ghost")) {
                    ghost.remove();
                }
                setPreviewRow(null);
                panel.removeAttribute("open");
                panel.inert = true;
                window.removeEventListener("mousemove", onContentPointer, SYSTEM_CAPTURE);
                window.removeEventListener("mouseover", onContentPointer, SYSTEM_CAPTURE);
                window.removeEventListener("mousedown", onContentMouseDown, SYSTEM_CAPTURE);
                window.removeEventListener("mousedown", onChromePointer, true);
                window.removeEventListener("mouseup", onChromePointer, true);
                window.removeEventListener("click", onChromePointer, true);
                resizeObserver.disconnect();
                observedBoxSizes = new WeakMap();
            }

            function dismiss() {
                if (!releaseContextMenu && !isLocked()) close();
            }

            function leaveWindow(event) {
                if (releaseContextMenu) return;
                if (event?.type === "mouseout") {
                    if (!event.target?.isConnected) return;
                    if (event.target?.closest?.("menupopup, panel, dialog, #tt-sort-confirm-overlay")) return;
                    if (!panel.hasAttribute("open")) {
                        if (
                            isRightSideTabs() &&
                            !event.buttons &&
                            (typeof isOptEnabled !== "function" || isOptEnabled(NAVIGATOR_ENABLED, true))
                        ) {
                            const bounds = Number.isFinite(event.clientX)
                                ? edgeBounds(event.clientX, RIGHT_WINDOW_BORDER_TOLERANCE)
                                : null;
                            if (bounds && event.clientY >= bounds.top && event.clientY < bounds.bottom) {
                                pointerAtEdge = true;
                                lastPointerX = event.clientX;
                                lastPointerY = event.clientY;
                                open(bounds);
                                return;
                            }
                        }
                        pointerAtEdge = false;
                        return;
                    }
                    if (isInPreviewArea(event) || isPointInPanel(event.clientX, event.clientY) || shortcutSummoned) return;
                    if (
                        Date.now() < sessionGraceUntil &&
                        Number.isFinite(event.clientX) &&
                        event.clientX > 0 &&
                        event.clientX < window.innerWidth &&
                        event.clientY > 0 &&
                        event.clientY < window.innerHeight
                    ) {
                        return;
                    }
                }
                pointerAtEdge = false;
                invalidateBoundsCache();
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
                const rightPad = isRightSideTabs() ? RIGHT_WINDOW_BORDER_TOLERANCE : 0;
                if (clientX >= bounds.left && clientX <= bounds.right + rightPad &&
                    clientY >= bounds.top && clientY < bounds.bottom) {
                    shortcutSummoned = false;
                    return;
                }
                if (isInPreviewArea({ clientX, clientY })) {
                    shortcutSummoned = false;
                    return;
                }
                if (shortcutSummoned) return;

                pointerAtEdge = false;
                invalidateBoundsCache();
                setPreviewRow(null);
                dismiss();
            }

            const MATERIAL_OVERSCAN_PX = 2;
            function parseRgbLuminance(colorStr) {
                const m = String(colorStr || "").match(/rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)(?:\s*[,/]\s*([\d.]+))?/i);
                if (!m) return null;
                const alpha = m[4] !== undefined ? Number(m[4]) : 1;
                if (Number.isFinite(alpha) && alpha < 0.15) return null;
                return 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
            }
            function resolveSidebarColorScheme() {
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
                const browserBox = document.getElementById?.("browser") || null;
                // 先检查显式 --toolbar-color-scheme 与侧栏文字实际亮度（避免网页浅色偏好继承覆盖深色侧栏）
                for (const el of [toolbox, tabStrip, browserBox, root]) {
                    if (!el) continue;
                    const st = window.getComputedStyle(el);
                    const customScheme = st?.getPropertyValue?.("--toolbar-color-scheme")?.trim();
                    if (customScheme === "dark" || customScheme === "light") {
                        return customScheme;
                    }
                    const fgLum =
                        parseRgbLuminance(st?.getPropertyValue?.("--toolbox-textcolor")) ??
                        parseRgbLuminance(st?.color);
                    if (fgLum !== null) {
                        return fgLum >= 140 ? "dark" : "light";
                    }
                }
                if (browserBox) {
                    const bScheme = window.getComputedStyle(browserBox)?.colorScheme?.trim();
                    if (bScheme === "dark" || bScheme === "light") {
                        return bScheme;
                    }
                }
                return "dark";
            }

            function computeSidebarBackground(bounds) {
                const scheme = resolveSidebarColorScheme();
                const solidFallback = scheme === "light" ? "#f4f4f6" : "#1c1b22";
                const layers = [];
                // .tt-nav-material 外扩 MATERIAL_OVERSCAN_PX (2px)，偏移同等像素以保持 Zen 背景在窗口坐标系严格对齐，消除边缘亚像素采样渗白。
                for (const element of [toolbarBackground, browserBackground]) {
                    if (!element) continue;
                    const rect = element.getBoundingClientRect();
                    if (!rect.width || !rect.height || window.getComputedStyle(element).visibility !== "visible") continue;
                    if (
                        bounds.floatingDrawer &&
                        (rect.left > bounds.left + 2 || rect.right < bounds.right - 2)
                    ) {
                        continue;
                    }
                    const posX = rect.left - bounds.left + MATERIAL_OVERSCAN_PX;
                    const posY = rect.top - bounds.top + MATERIAL_OVERSCAN_PX;
                    const position = posX + "px " + posY + "px";
                    const size = rect.width + "px " + rect.height + "px";
                    layers.push("-moz-element(#" + element.id + ") " + position + " / " + size + " no-repeat");
                }
                if (appWrapper) {
                    const color = window.getComputedStyle(appWrapper).backgroundColor;
                    if (color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)") {
                        layers.push("linear-gradient(" + color + ", " + color + ")");
                    }
                }
                // 底层必须以 100% 不透明实心色收尾，在 Mica / 半透明主题下彻底隔绝底层标签栏且不渗出亮白边。
                layers.push(solidFallback);
                return { bg: layers.join(", "), scheme };
            }

            function placePanel(bounds, precomputedState = null, preReadClipHostRect = null) {
                const { bg: nextBg, scheme } = precomputedState ?? computeSidebarBackground(bounds);
                if (panel.dataset.colorScheme !== scheme) {
                    panel.dataset.colorScheme = scheme;
                }
                if (preview.dataset.colorScheme !== scheme) {
                    preview.dataset.colorScheme = scheme;
                }
                if (bounds.drawerExpanded) {
                    panel.dataset.drawer = "expanded";
                } else {
                    panel.removeAttribute("data-drawer");
                }
                if (bounds.floatingDrawer) {
                    panel.dataset.floatingDrawer = "true";
                } else {
                    panel.removeAttribute("data-floating-drawer");
                }
                lastAppliedBounds = {
                    left: bounds.left,
                    top: bounds.top,
                    right: bounds.right,
                    bottom: bounds.bottom,
                };
                cachedBounds = bounds;
                cachedBoundsTime = Date.now();
                panel.style.left = bounds.left + "px";
                panel.style.top = bounds.top + "px";
                panel.style.width = bounds.right - bounds.left + "px";
                panel.style.height = bounds.bottom - bounds.top + "px";
                if (nextBg !== lastMaterialBg) {
                    lastMaterialBg = nextBg;
                    material.style.background = nextBg;
                }
                if (bounds.floatingDrawer) {
                    clearUnderlyingTopClip();
                } else {
                    applyUnderlyingTopClip(bounds, preReadClipHostRect);
                }
                if (!preview.hidden) placePreview(bounds);
            }

            function open(bounds) {
                // 立即强制收起原生标签悬停预览，避免其 100ms 黏滞定时器恰好在面板滑出至 3/4 处销毁原生 XUL 弹窗引发卡顿。
                try {
                    gBrowser.tabContainer?.previewPanel?.deactivate?.(null, { force: true });
                } catch (_) {}
                syncSideState();
                // 先在干净样式树上一次性完成背景与列表测量，再统一写入面板尺寸与 DOM，避免展开首帧同步重排。
                const clipHost = window.gZenWorkspaces?.activeScrollbox ?? tabStrip?.arrowScrollbox ?? tabViewport;
                const clipHostRect = clipHost?.getBoundingClientRect?.() ?? null;
                const nextBg = computeSidebarBackground(bounds);
                populate(0);
                placePanel(bounds, nextBg, clipHostRect);
                clearSlideSettleTimer();
                pendingSlidePreviewRow = null;
                slidingOpen = !reduceMotion.matches;
                if (slidingOpen) {
                    slideSettleTimer = window.setTimeout(finishOpenSlide, 260);
                }
                document.documentElement?.setAttribute?.("tt-nav-open", "");
                const toggleBtn = document?.getElementById?.("tt-navigator-toggle-button");
                if (toggleBtn) {
                    toggleBtn.setAttribute("open", "true");
                    toggleBtn.setAttribute("checked", "true");
                    toggleBtn.setAttribute("aria-pressed", "true");
                }
                panel.inert = false;
                panel.setAttribute("open", "");
                scheduleTabScrollbarIdleFade();
                window.addEventListener("mousemove", onContentPointer, SYSTEM_CAPTURE);
                window.addEventListener("mouseover", onContentPointer, SYSTEM_CAPTURE);
                window.addEventListener("mousedown", onContentMouseDown, SYSTEM_CAPTURE);
                window.addEventListener("mousedown", onChromePointer, true);
                window.addEventListener("mouseup", onChromePointer, true);
                window.addEventListener("click", onChromePointer, true);
                const workspaces = window.gZenWorkspaces;
                for (const element of [
                    document.documentElement,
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
                const popup = event.target.closest?.("panel, menupopup, dialog[open], #tt-sort-confirm-overlay");
                if (releaseContextMenu && popup) {
                    if (panel.hasAttribute("open")) recordPointer(event);
                    return true;
                }

                const bounds = edgeBounds(event.clientX);
                const atEdge = !!bounds && event.clientY >= bounds.top && event.clientY < bounds.bottom;
                const enteredEdge = atEdge && !pointerAtEdge;
                // 面板出现或移开时，同一像素可能再次发出 mouseover；等光标离开后才重新触发。
                pointerAtEdge = atEdge;
                if (panel.hasAttribute("open")) {
                    const dx = Number.isFinite(lastPointerX) ? event.clientX - lastPointerX : 0;
                    lastPointerX = event.clientX;
                    lastPointerY = event.clientY;
                    if (enteredEdge) {
                        if (!isLocked()) close();
                        return true;
                    }
                    if (releaseContextMenu) return true;
                    if (preview.contains(event.target)) {
                        shortcutSummoned = false;
                        clearPreviewAimTimer();
                        return true;
                    }
                    const inPanel = panel.contains(event.target);
                    if (inPanel) shortcutSummoned = false;
                    const row = inPanel ? event.target.closest?.(".tt-nav-tab") : null;
                    if (row) {
                        if (slidingOpen) {
                            pendingSlidePreviewRow = row;
                            return true;
                        }
                        if (!preview.hidden && previewRow && row !== previewRow) {
                            const pRect = preview.getBoundingClientRect();
                            const rRect = previewRow.getBoundingClientRect();
                            const previewOnRight = pRect.left >= rRect.left;
                            const movingTowardPreview =
                                (previewOnRight ? dx > 1.5 : dx < -1.5) &&
                                event.clientY >= pRect.top - 16 &&
                                event.clientY <= pRect.bottom + 16;
                            if (movingTowardPreview) {
                                clearPreviewAimTimer();
                                previewAimTimer = window.setTimeout(() => {
                                    previewAimTimer = 0;
                                    if (panel.hasAttribute("open") && row.isConnected && row.matches(":hover")) {
                                        setPreviewRow(row);
                                    }
                                }, 100);
                                return true;
                            }
                        }
                        setPreviewRow(row);
                        return true;
                    }
                    pendingSlidePreviewRow = null;
                    if (isInPreviewArea(event)) {
                        shortcutSummoned = false;
                        clearPreviewAimTimer();
                        return true;
                    }
                    setPreviewRow(null);
                    if (inPanel) return true;
                    if (isLocked() || shortcutSummoned) return false;
                    const m = getPanelMetrics();
                    const rightPad = isRightSideTabs() ? RIGHT_WINDOW_BORDER_TOLERANCE : 0;
                    if (event.clientX >= m.left && event.clientX <= m.right + rightPad &&
                        event.clientY >= m.top && event.clientY < m.bottom) return true;
                    close();
                }
                if (releaseContextMenu || event.buttons || popup) {
                    return false;
                }
                if (typeof isOptEnabled === "function" && !isOptEnabled(NAVIGATOR_ENABLED, true)) {
                    return false;
                }

                if (!enteredEdge) return false;
                open(bounds);
                return true;
            }

            function onKeyDown(event) {
                if (event.key === "Escape" && dragState?.active) {
                    cancelActiveDrag();
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                if (event.key !== "Escape" || !panel.hasAttribute("open") || releaseContextMenu) return;
                if (isLocked() && !previewRow) return;
                setPreviewRow(null);
                if (!isLocked()) close();
                event.preventDefault();
                event.stopPropagation();
            }

            function toggleLock() {
                shortcutSummoned = false;
                const locked = panel.toggleAttribute("locked");
                // 本次点击先展示锁定状态，下次移入按钮时再预览解锁。
                lockButton.toggleAttribute("data-just-locked", locked && lockButton.matches(":hover"));
                syncLockButton();
            }

            titleButton.addEventListener("click", () => {
                dismiss();
                const opener = openModSettings || window.gTabsTree?.openSettings;
                Promise.resolve(opener?.()).catch(error => window.console.error(error));
            });
            aiButton.addEventListener("click", activateAiOrganize);
            clearWorkspace.addEventListener("click", activateClearWorkspace);
            lockButton.addEventListener("click", toggleLock);
            lockButton.addEventListener("pointerleave", () => lockButton.removeAttribute("data-just-locked"));
            for (const [button, collapsed] of [[collapseAll, true], [expandAll, false]]) {
                button.addEventListener("click", () => activateBulkCollapse(collapsed, button));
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
            const navDragSession = createPanelMenuSession();
            let dragState = null;
            let dragAutoScrollRaf = 0;
            let dragHoverPreviewTimer = 0;
            let dragHoverPreviewCandidate = null;
            let suppressClickUntil = 0;
            let dropIndicatorEl = null;
            let dragGhostEl = null;

            function ensureDropIndicator() {
                if (dropIndicatorEl?.isConnected) return dropIndicatorEl;
                dropIndicatorEl = document.getElementById("tt-nav-drop-indicator") || create("div");
                dropIndicatorEl.id = "tt-nav-drop-indicator";
                dropIndicatorEl.setAttribute("aria-hidden", "true");
                dropIndicatorEl.hidden = true;
                document.documentElement.append(dropIndicatorEl);
                return dropIndicatorEl;
            }

            function ensureDragGhost() {
                if (dragGhostEl?.isConnected) return dragGhostEl;
                dragGhostEl = document.getElementById("tt-nav-drag-ghost") || create("div");
                dragGhostEl.id = "tt-nav-drag-ghost";
                dragGhostEl.setAttribute("aria-hidden", "true");
                dragGhostEl.hidden = true;
                document.documentElement.append(dragGhostEl);
                return dragGhostEl;
            }

            function clearDragHoverPreviewTimer() {
                if (dragHoverPreviewTimer) {
                    window.clearTimeout(dragHoverPreviewTimer);
                    dragHoverPreviewTimer = 0;
                }
                dragHoverPreviewCandidate = null;
            }

            function stopDragAutoScroll() {
                if (dragAutoScrollRaf && typeof window.cancelAnimationFrame === "function") {
                    window.cancelAnimationFrame(dragAutoScrollRaf);
                }
                dragAutoScrollRaf = 0;
            }

            function clearDropVisuals() {
                if (dropIndicatorEl) {
                    dropIndicatorEl.hidden = true;
                    dropIndicatorEl.removeAttribute("data-invalid");
                }
                for (const el of panel.querySelectorAll("[data-drop-inside], [data-drop-invalid]")) {
                    el.removeAttribute("data-drop-inside");
                    el.removeAttribute("data-drop-invalid");
                }
                for (const el of preview.querySelectorAll("[data-drop-inside], [data-drop-invalid]")) {
                    el.removeAttribute("data-drop-inside");
                    el.removeAttribute("data-drop-invalid");
                }
            }

            function resolveItemNode(itemEl, inPreview) {
                const entry = inPreview ? previewTargets.get(itemEl) : targets.get(itemEl);
                const tab = entry?.tab;
                const tree = window.gTabsTree?.tree;
                if (!tab || !tab.isConnected || tab.closing || entry?.owner !== window || !tree) return null;
                const node = tree.nodeOf(tab);
                return node && tree.isNode(node) && !tree.isTransparent(node) ? node : null;
            }

            function buildAncestorChain(tree, node, section) {
                const chain = [];
                let cur = node;
                const seen = new Set();
                while (cur && !seen.has(cur) && chain.length < 64) {
                    seen.add(cur);
                    chain.push(cur);
                    const p = tree.parentOf(cur);
                    if (!p || p.parentElement !== section) break;
                    cur = p;
                }
                chain.reverse();
                return chain;
            }

            function resolveDropPlan(clientX, clientY) {
                const controller = window.gTabsTree;
                const tree = controller?.tree;
                if (!controller || !tree || !dragState?.sourceNode?.isConnected || dragState.sourceNode.closing) {
                    return null;
                }
                const sourceNode = dragState.sourceNode;
                const section = sourceNode.parentElement;
                if (!section) return null;

                let inPreview = false;
                if (!preview.hidden) {
                    const pRect = preview.getBoundingClientRect();
                    if (
                        pRect.width > 0 &&
                        pRect.height > 0 &&
                        clientX >= pRect.left &&
                        clientX <= pRect.right &&
                        clientY >= pRect.top &&
                        clientY <= pRect.bottom
                    ) {
                        inPreview = true;
                    }
                }
                if (!inPreview) {
                    const m = getPanelMetrics();
                    const scrollRect = scroll.getBoundingClientRect();
                    if (
                        m.width <= 0 ||
                        clientX < m.left ||
                        clientX > m.right ||
                        clientY < Math.max(m.top, scrollRect.top - 6) ||
                        clientY > m.bottom
                    ) {
                        return null;
                    }
                }

                const rawItems = inPreview
                    ? [...previewScroll.querySelectorAll("li")]
                    : [...scroll.querySelectorAll(".tt-nav-tab")];
                const items = [];
                const seenNodes = new Set();
                for (const el of rawItems) {
                    const n = resolveItemNode(el, inPreview);
                    if (!n || seenNodes.has(n)) continue;
                    seenNodes.add(n);
                    items.push({ el, node: n, rect: el.getBoundingClientRect() });
                }
                if (!items.length) return null;

                const containerRect = (inPreview ? previewScroll : scroll).getBoundingClientRect();
                const previewRootNode = inPreview ? items[0].node : null;
                const previewRootDepth = previewRootNode ? tree.depthOf(previewRootNode) : 0;

                // 判定命中行或行间缝隙
                let mode = "gap";
                let insideItem = null;
                let aboveIdx = -1;
                let belowIdx = -1;

                const first = items[0];
                const last = items[items.length - 1];
                if (clientY < first.rect.top + first.rect.height * 0.25) {
                    aboveIdx = -1;
                    belowIdx = 0;
                } else if (clientY > last.rect.bottom - last.rect.height * 0.25) {
                    aboveIdx = items.length - 1;
                    belowIdx = -1;
                } else {
                    let matched = items.length - 1;
                    for (let i = 0; i < items.length; i++) {
                        const nextTop = i + 1 < items.length ? items[i + 1].rect.top : items[i].rect.bottom;
                        const boundaryY = (items[i].rect.bottom + nextTop) / 2;
                        if (clientY <= boundaryY) {
                            matched = i;
                            break;
                        }
                    }
                    const target = items[matched];
                    const ratio = target.rect.height > 0 ? (clientY - target.rect.top) / target.rect.height : 0.5;
                    if (ratio >= 0.25 && ratio <= 0.75) {
                        mode = "inside";
                        insideItem = target;
                    } else if (ratio < 0.25) {
                        aboveIdx = matched - 1;
                        belowIdx = matched;
                    } else {
                        aboveIdx = matched;
                        belowIdx = matched + 1 < items.length ? matched + 1 : -1;
                    }
                }

                if (mode === "inside" && insideItem) {
                    const spec = { mode: "inside", targetNode: insideItem.node };
                    const check = controller.canDropInNavigator(sourceNode, spec);
                    return {
                        inPreview,
                        visualKind: "inside",
                        targetEl: insideItem.el,
                        targetNode: insideItem.node,
                        spec,
                        check,
                    };
                }

                // 缝隙模式（支持水平位移实时选择目标层级深度）
                clearDragHoverPreviewTimer();
                const stepPx = inPreview ? 14 : 16;
                const baseLeft = (containerRect.width > 0 ? containerRect.left : first.rect.left) + (inPreview ? 12 : 14);
                const maxRight = (containerRect.width > 0 ? containerRect.right : first.rect.right) - (inPreview ? 10 : 12);

                let spec;
                let visualDepth = 0;
                let indicatorY = first.rect.top;

                if (aboveIdx < 0) {
                    const below = items[belowIdx];
                    const chosenParent = tree.parentOf(below.node);
                    const chosenDepth = tree.depthOf(below.node);
                    visualDepth = inPreview ? Math.max(0, chosenDepth - previewRootDepth) : chosenDepth;
                    indicatorY = below.rect.top - 1;
                    spec = { mode: "before", targetNode: below.node, parentNode: chosenParent };
                } else {
                    const above = items[aboveIdx];
                    const below = belowIdx >= 0 ? items[belowIdx] : null;
                    const aboveChain = buildAncestorChain(tree, above.node, section);
                    const aboveDepth = aboveChain.length - 1;
                    const belowDepth = below ? tree.depthOf(below.node) : 0;

                    const minDepth = inPreview && !below
                        ? previewRootDepth + 1
                        : belowDepth;
                    let rawMaxDepth;
                    if (below && tree.isAncestor(above.node, below.node)) {
                        rawMaxDepth = aboveDepth + 1;
                    } else if (inPreview && aboveIdx === 0 && !below) {
                        rawMaxDepth = aboveDepth + 1;
                    } else {
                        rawMaxDepth = Math.max(minDepth, aboveDepth);
                    }

                    const pointerRelDepth = Math.max(0, Math.floor((clientX - baseLeft + stepPx * 0.35) / stepPx));
                    const pointerWorkspaceDepth = inPreview ? previewRootDepth + pointerRelDepth : pointerRelDepth;
                    const chosenDepth = Math.max(minDepth, Math.min(rawMaxDepth, pointerWorkspaceDepth));
                    visualDepth = inPreview ? Math.max(0, chosenDepth - previewRootDepth) : chosenDepth;
                    indicatorY = below ? (above.rect.bottom + below.rect.top) / 2 : above.rect.bottom + 1;

                    if (chosenDepth === 0) {
                        spec = {
                            mode: "after",
                            anchorNode: aboveChain[0],
                            parentNode: null,
                            afterHeadOnly: false,
                        };
                    } else if (chosenDepth <= aboveDepth) {
                        spec = {
                            mode: "after",
                            anchorNode: aboveChain[chosenDepth],
                            parentNode: aboveChain[chosenDepth - 1],
                            afterHeadOnly: false,
                        };
                    } else if (below && tree.parentOf(below.node) === above.node) {
                        spec = {
                            mode: "before",
                            targetNode: below.node,
                            parentNode: above.node,
                        };
                    } else {
                        spec = {
                            mode: "after",
                            anchorNode: above.node,
                            parentNode: above.node,
                            afterHeadOnly: true,
                        };
                    }
                }

                const check = controller.canDropInNavigator(sourceNode, spec);
                const lineLeft = Math.min(maxRight - 20, baseLeft + visualDepth * stepPx);
                const lineWidth = Math.max(20, maxRight - lineLeft);
                return {
                    inPreview,
                    visualKind: "gap",
                    lineLeft,
                    lineTop: Math.round(indicatorY),
                    lineWidth,
                    spec,
                    check,
                };
            }

            function updateDragAutoScroll(clientX, clientY) {
                let scrollHost = null;
                if (!preview.hidden) {
                    const pRect = preview.getBoundingClientRect();
                    if (
                        pRect.width > 0 &&
                        clientX >= pRect.left &&
                        clientX <= pRect.right &&
                        clientY >= pRect.top &&
                        clientY <= pRect.bottom
                    ) {
                        scrollHost = previewScroll;
                    }
                }
                if (!scrollHost) {
                    const sRect = scroll.getBoundingClientRect();
                    if (
                        sRect.width > 0 &&
                        clientX >= sRect.left &&
                        clientX <= sRect.right &&
                        clientY >= sRect.top &&
                        clientY <= sRect.bottom
                    ) {
                        scrollHost = scroll;
                    }
                }
                if (!scrollHost) {
                    stopDragAutoScroll();
                    return;
                }
                const rect = scrollHost.getBoundingClientRect();
                const edgeZone = 28;
                let delta = 0;
                if (clientY < rect.top + edgeZone) {
                    delta = -Math.ceil(((rect.top + edgeZone - clientY) / edgeZone) * 7);
                } else if (clientY > rect.bottom - edgeZone) {
                    delta = Math.ceil(((clientY - (rect.bottom - edgeZone)) / edgeZone) * 7);
                }
                if (!delta) {
                    stopDragAutoScroll();
                    return;
                }
                dragState.scrollHost = scrollHost;
                dragState.scrollDelta = delta;
                if (!dragAutoScrollRaf && typeof window.requestAnimationFrame === "function") {
                    const step = () => {
                        if (!dragState?.active || !dragState.scrollDelta || !dragState.scrollHost) {
                            dragAutoScrollRaf = 0;
                            return;
                        }
                        dragState.scrollHost.scrollTop += dragState.scrollDelta;
                        dragAutoScrollRaf = window.requestAnimationFrame(step);
                    };
                    dragAutoScrollRaf = window.requestAnimationFrame(step);
                }
            }

            function renderDragFeedback(clientX, clientY) {
                const ghost = ensureDragGhost();
                const gx = Math.min(window.innerWidth - 60, Math.max(4, clientX + 12));
                const gy = Math.min(window.innerHeight - 32, Math.max(4, clientY + 10));
                ghost.style.translate = `${gx}px ${gy}px`;

                updateDragAutoScroll(clientX, clientY);
                const plan = resolveDropPlan(clientX, clientY);
                dragState.currentPlan = plan;
                clearDropVisuals();

                if (!plan) {
                    clearDragHoverPreviewTimer();
                    return;
                }

                if (plan.visualKind === "inside") {
                    if (
                        !plan.inPreview &&
                        plan.targetEl !== previewRow &&
                        plan.check?.ok
                    ) {
                        if (dragHoverPreviewCandidate !== plan.targetEl) {
                            clearDragHoverPreviewTimer();
                            dragHoverPreviewCandidate = plan.targetEl;
                            dragHoverPreviewTimer = window.setTimeout(() => {
                                dragHoverPreviewTimer = 0;
                                if (dragState?.active && plan.targetEl?.isConnected) {
                                    setPreviewRow(plan.targetEl);
                                }
                            }, 360);
                        }
                    } else if (!plan.inPreview) {
                        clearDragHoverPreviewTimer();
                    }
                    if (plan.check?.noop) return;
                    if (plan.check?.ok) {
                        plan.targetEl.setAttribute("data-drop-inside", "true");
                    } else if (plan.check?.reason) {
                        plan.targetEl.setAttribute("data-drop-invalid", "true");
                    }
                    return;
                }

                if (plan.check?.noop) return;
                const ind = ensureDropIndicator();
                ind.style.left = `${plan.lineLeft}px`;
                ind.style.top = `${plan.lineTop}px`;
                ind.style.width = `${plan.lineWidth}px`;
                if (!plan.check?.ok && plan.check?.reason) {
                    ind.setAttribute("data-invalid", "true");
                } else if (!plan.check?.ok) {
                    ind.hidden = true;
                    return;
                } else {
                    ind.removeAttribute("data-invalid");
                }
                ind.hidden = false;
            }

            function startActiveDrag(ev) {
                dragState.active = true;
                navDragSession.open({ keepPreview: Boolean(dragState.fromPreview) });
                panel.setAttribute("data-tt-dragging", "true");
                preview.setAttribute("data-tt-dragging", "true");
                dragState.sourceEl?.setAttribute("data-dragging", "true");

                const ghost = ensureDragGhost();
                const icon = create("img", "tt-nav-drag-ghost-icon");
                icon.alt = "";
                const spec = resolveTabFaviconSpec(dragState.sourceTab, window);
                icon.src = getCachedAdaptedFavicon(spec.primarySource, spec.paint, spec.paintKey);
                const label = create("span", "tt-nav-drag-ghost-label", tabLabel(dragState.sourceTab));
                const children = [icon, label];
                const tree = window.gTabsTree?.tree;
                const descCount = tree
                    ? tree.descendantsOf(dragState.sourceNode, true).filter((d) => !d.hasAttribute?.(ATTR.virtualGroup)).length
                    : 0;
                if (descCount > 0) {
                    const isVirtualSource = Boolean(
                        dragState.sourceNode?.hasAttribute?.(ATTR.virtualGroup) ||
                            dragState.sourceTab?.hasAttribute?.(ATTR.virtualGroup)
                    );
                    children.push(
                        create("span", "tt-nav-drag-ghost-badge", isVirtualSource ? String(descCount) : `+${descCount}`)
                    );
                }
                ghost.replaceChildren(...children);
                ghost.hidden = false;
                renderDragFeedback(ev.clientX, ev.clientY);
            }

            function finishDragCleanup({ keepOpen = false } = {}) {
                if (!dragState) return;
                const wasActive = dragState.active;
                clearDragHoverPreviewTimer();
                stopDragAutoScroll();
                clearDropVisuals();
                dragState.sourceEl?.removeAttribute("data-dragging");
                panel.removeAttribute("data-tt-dragging");
                preview.removeAttribute("data-tt-dragging");
                if (dragGhostEl) dragGhostEl.hidden = true;
                window.removeEventListener("mousemove", onDragMouseMove, true);
                window.removeEventListener("mouseup", onDragMouseUp, true);
                dragState = null;
                if (wasActive) {
                    navDragSession.close({ keepOpen, skipLockedPopulate: true });
                }
            }

            function cancelActiveDrag() {
                if (!dragState) return;
                if (dragState.active) {
                    suppressClickUntil = Date.now() + 80;
                }
                finishDragCleanup({ keepOpen: true });
            }

            function onDragMouseMove(ev) {
                if (!dragState) return;
                recordPointer(ev);
                if (!dragState.active) {
                    if (Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY) < 5) {
                        return;
                    }
                    startActiveDrag(ev);
                    return;
                }
                ev.preventDefault?.();
                renderDragFeedback(ev.clientX, ev.clientY);
            }

            function onDragMouseUp(ev) {
                if (!dragState) return;
                recordPointer(ev);
                if (!dragState.active) {
                    finishDragCleanup({ keepOpen: true });
                    return;
                }
                ev.preventDefault?.();
                ev.stopPropagation?.();
                suppressClickUntil = Date.now() + 80;
                renderDragFeedback(ev.clientX, ev.clientY);
                const plan = dragState.currentPlan;
                const sourceNode = dragState.sourceNode;
                const prevPreviewTab = !preview.hidden && previewRow ? targets.get(previewRow)?.tab : null;
                const prevPreviewScrollTop = previewScroll.scrollTop;

                finishDragCleanup({ keepOpen: true });

                if (!plan || plan.check?.noop) return;
                const res = window.gTabsTree?.repositionNodeFromNavigator?.(sourceNode, plan.spec);
                if (res?.ok && panel.hasAttribute("open")) {
                    const reopenPreviewTab = plan.inPreview
                        ? prevPreviewTab
                        : (plan.visualKind === "inside" && !preview.hidden ? prevPreviewTab : null);
                    if (reopenPreviewTab?.isConnected && !reopenPreviewTab.closing) {
                        for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                            if (targets.get(row)?.tab === reopenPreviewTab) {
                                setPreviewRow(row);
                                previewScroll.scrollTop = prevPreviewScrollTop;
                                break;
                            }
                        }
                    }
                }
            }

            function beginPotentialDrag(event, fromPreview) {
                if (
                    viewMode !== "tree" ||
                    !panel.hasAttribute("open") ||
                    releaseContextMenu ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.shiftKey ||
                    event.metaKey
                ) {
                    return;
                }
                if (event.originalTarget?.closest?.("scrollbar")) return;
                if (!fromPreview && event.target?.closest?.(".tt-nav-close, .tt-nav-heading, .tt-nav-sort-bar")) {
                    return;
                }
                const sourceEl = fromPreview
                    ? event.target?.closest?.("li")
                    : event.target?.closest?.(".tt-nav-tab");
                if (!sourceEl) return;
                const entry = fromPreview ? previewTargets.get(sourceEl) : targets.get(sourceEl);
                const sourceNode = resolveItemNode(sourceEl, fromPreview);
                if (!entry?.tab || !sourceNode) return;

                event.preventDefault?.();
                finishDragCleanup({ keepOpen: true });
                dragState = {
                    active: false,
                    fromPreview,
                    sourceEl,
                    sourceTab: entry.tab,
                    sourceNode,
                    startX: event.clientX,
                    startY: event.clientY,
                    currentPlan: null,
                    scrollHost: null,
                    scrollDelta: 0,
                };
                window.addEventListener("mousemove", onDragMouseMove, true);
                window.addEventListener("mouseup", onDragMouseUp, true);
            }

            panel.addEventListener("mousedown", (ev) => beginPotentialDrag(ev, false));
            preview.addEventListener("mousedown", (ev) => beginPotentialDrag(ev, true));

            panel.addEventListener("click", async (event) => {
                if (Date.now() < suppressClickUntil) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                const hit = event.target;
                if (hit?.closest?.(".tt-nav-rename-input")) {
                    return;
                }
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
                        if (viewMode !== "tree") {
                            owner.gBrowser.removeTab(tab, { animate: true });
                        } else {
                            controller.closeTree(controller.tree.nodeOf(tab));
                        }
                    } finally {
                        window.requestAnimationFrame(() => {
                            if (!panel.hasAttribute("open")) return;
                            if (row.isConnected) {
                                populate(scroll.scrollTop);
                            }
                            if (focusIndex >= 0) {
                                const remaining = scroll.querySelectorAll(".tt-nav-close");
                                const fallbackControl = [...controls.children].findLast((el) => !el.hidden) || titleButton;
                                (remaining[Math.min(focusIndex, remaining.length - 1)] ?? fallbackControl)
                                    ?.focus?.({ preventScroll: true });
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
            preview.addEventListener("click", async (event) => {
                if (Date.now() < suppressClickUntil) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                if (event.button !== 0 || event.defaultPrevented || releaseContextMenu) return;
                if (event.originalTarget?.closest?.("scrollbar")) return;
                const item = event.target?.closest?.("li");
                const target = item ? previewTargets.get(item) : null;
                if (!target) return;
                event.preventDefault();
                event.stopPropagation();
                const { tab, owner } = target;
                setPreviewRow(null);
                dismiss();
                if (!owner.closed && tab.isConnected && !tab.closing) {
                    owner.focus();
                    await owner.gTabsTree?.focusTab(tab);
                    if (isLocked() && panel.hasAttribute("open")) populate(scroll.scrollTop);
                }
            });
            function openItemContextMenu(target, screenX, screenY, { branch = true, keepPreview = false } = {}) {
                const { tab, owner } = target || {};
                if (!tab || !owner || releaseContextMenu || owner.closed || !tab.isConnected || tab.closing) return;
                const menu = owner.document.getElementById("tabContextMenu");
                const controller = owner.gTabsTree;
                if (!menu || !controller) return;
                if (!keepPreview) setPreviewRow(null);

                const release = () => {
                    menu.removeEventListener("popuphidden", onPopupHidden);
                    owner.removeEventListener("unload", release);
                    if (releaseContextMenu === release) releaseContextMenu = null;
                };
                const onPopupHidden = (popupEvent) => {
                    if (popupEvent.target !== menu) return;
                    release();
                    window.requestAnimationFrame(() => {
                        if (panel.hasAttribute("open") && !releaseContextMenu) {
                            const prevTargetTab = keepPreview && previewRow ? targets.get(previewRow)?.tab : null;
                            populate(scroll.scrollTop);
                            if (prevTargetTab?.isConnected && !prevTargetTab.closing && preview.matches(":hover")) {
                                for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                                    if (targets.get(row)?.tab === prevTargetTab) {
                                        setPreviewRow(row);
                                        break;
                                    }
                                }
                            }
                        }
                    });
                };
                releaseContextMenu = release;
                menu.addEventListener("popuphidden", onPopupHidden);
                owner.addEventListener("unload", release);
                try {
                    controller.openTreeContextMenu(tab, screenX, screenY, { branch });
                } catch (error) {
                    release();
                    window.console.error(error);
                } finally {
                    if (menu.state === "closed") release();
                }
            }
            panel.addEventListener("contextmenu", (event) => {
                const target = targets.get(event.target.closest?.(".tt-nav-tab"));
                if (!target) return;
                event.preventDefault();
                openItemContextMenu(target, event.screenX, event.screenY, {
                    branch: viewMode === "tree" || Boolean(target.tab?.hasAttribute?.(ATTR.virtualGroup)),
                    keepPreview: false,
                });
            });
            preview.addEventListener("contextmenu", (event) => {
                if (event.originalTarget?.closest?.("scrollbar")) return;
                const item = event.target?.closest?.("li");
                const target = item ? previewTargets.get(item) : null;
                if (!target) return;
                event.preventDefault();
                event.stopPropagation();
                const isSelf = item.hasAttribute("data-self");
                const ctrl = target.owner?.gTabsTree;
                const node = ctrl?.tree?.nodeOf?.(target.tab);
                const isVirtual = Boolean(
                    target.tab?.hasAttribute?.(ATTR.virtualGroup) || node?.hasAttribute?.(ATTR.virtualGroup)
                );
                const useBranch = Boolean(
                    isSelf ||
                        isVirtual ||
                        (node &&
                            (ctrl?.tree?.hasCollapsedAttr?.(node) ?? ctrl?.tree?.isCollapsed?.(node)) &&
                            ctrl?.tree?.hasChildren?.(node))
                );
                openItemContextMenu(target, event.screenX, event.screenY, {
                    branch: useBranch,
                    keepPreview: true,
                });
            });
            function leavePreviewArea(event) {
                if (
                    releaseContextMenu ||
                    panel.contains(event.relatedTarget) ||
                    preview.contains(event.relatedTarget) ||
                    isInPreviewArea(event) ||
                    (!event.relatedTarget && isAtOuterPanelEdge(event.clientX, event.clientY))
                ) {
                    return;
                }
                shortcutSummoned = false;
                setPreviewRow(null);
                dismiss();
            }
            panel.addEventListener("mouseleave", leavePreviewArea, { mozSystemGroup: true });
            preview.addEventListener("mouseleave", leavePreviewArea, { mozSystemGroup: true });
            const rightSidePrefObs = {
                observe: (_subj, topic, data) => {
                    if (topic === "nsPref:changed" && data === ZEN_RIGHT_SIDE_PREF) {
                        syncSideState({ reposition: true });
                    }
                },
            };
            try {
                Services?.prefs?.addObserver?.(ZEN_RIGHT_SIDE_PREF, rightSidePrefObs);
            } catch (_) {}

            const sideMutationObs = typeof window.MutationObserver === "function"
                ? new window.MutationObserver((mutations) => {
                      const changedLayout = mutations.some(
                          (m) =>
                              m.attributeName === "zen-sidebar-expanded" ||
                              m.attributeName === "zen-compact-mode"
                      );
                      syncSideState({ reposition: true });
                      if (changedLayout && panel.hasAttribute("open")) {
                          window.requestAnimationFrame(() => {
                              if (!panel.hasAttribute("open")) return;
                              invalidateBoundsCache();
                              const bounds = measureBounds({ manual: manualDrawer });
                              if (bounds) placePanel(bounds);
                              else if (!isLocked()) close();
                          });
                      }
                  })
                : null;
            if (sideMutationObs) {
                try {
                    if (document.documentElement) {
                        sideMutationObs.observe(document.documentElement, {
                            attributes: true,
                            attributeFilter: ["zen-right-side", "zen-sidebar-expanded", "zen-compact-mode"],
                        });
                    }
                    if (toolbox && toolbox !== document.documentElement) {
                        sideMutationObs.observe(toolbox, {
                            attributes: true,
                            attributeFilter: ["zen-right-side"],
                        });
                    }
                } catch (_) {}
            }

            window.addEventListener("blur", leaveWindow);
            window.addEventListener("keydown", onKeyDown, true);
            return {
                move,
                leaveWindow,
                getHoveredTarget() {
                    if (!panel.hasAttribute("open")) return null;
                    if (!preview.hidden) {
                        const hoveredLi = preview.querySelector("li:hover");
                        const pTarget = hoveredLi ? previewTargets.get(hoveredLi) : null;
                        if (pTarget?.tab?.isConnected && !pTarget.tab.closing) {
                            const isSelf = hoveredLi.hasAttribute("data-self");
                            return {
                                tab: pTarget.tab,
                                owner: window,
                                fromPreviewItem: !isSelf,
                                fromNavigatorRow: false,
                                viewMode,
                            };
                        }
                    }
                    const hoveredRow = scroll.querySelector(".tt-nav-tab:hover");
                    const rTarget = hoveredRow ? targets.get(hoveredRow) : null;
                    if (rTarget?.tab?.isConnected && !rTarget.tab.closing) {
                        return {
                            tab: rTarget.tab,
                            owner: window,
                            fromPreviewItem: false,
                            fromNavigatorRow: true,
                            viewMode,
                        };
                    }
                    return null;
                },
                isOpen() {
                    return panel.hasAttribute("open");
                },
                startInlineRename(targetTab) {
                    if (!panel.hasAttribute("open") || !targetTab?.isConnected || targetTab.closing) {
                        return false;
                    }
                    activeInlineRename?.cancel?.();
                    const findRow = () => {
                        for (const candidate of scroll.querySelectorAll(".tt-nav-tab")) {
                            if (targets.get(candidate)?.tab === targetTab) {
                                return candidate;
                            }
                        }
                        return null;
                    };
                    let row = findRow();
                    if (!row && viewMode === "tree") {
                        lastTreeSignature = "";
                        populate(scroll.scrollTop, { force: true });
                        row = findRow();
                    }
                    if (!row) return false;
                    const labelEl = row.querySelector(".tt-nav-label");
                    const selectEl = row.querySelector(".tt-nav-select");
                    if (!labelEl) return false;
                    const initialTitle = tabLabel(targetTab);
                    const input = create("input", "tt-nav-rename-input");
                    input.type = "text";
                    input.value = initialTitle;
                    input.setAttribute("aria-label", initialTitle);
                    labelEl.hidden = true;
                    if (selectEl) selectEl.hidden = true;
                    labelEl.after(input);
                    inlineRenameSession.open();

                    let finished = false;
                    const finish = (commit) => {
                        if (finished) return;
                        finished = true;
                        suppressClickUntil = Math.max(suppressClickUntil, Date.now() + 180);
                        if (activeInlineRename?.input === input) {
                            activeInlineRename = null;
                        }
                        const nextName = commit ? (input.value.trim() || initialTitle) : initialTitle;
                        input.remove();
                        labelEl.hidden = false;
                        if (selectEl) selectEl.hidden = false;
                        if (commit && targetTab.isConnected && !targetTab.closing) {
                            window.gTabsTree?.renameManualVirtualFolder?.(targetTab, nextName);
                        }
                        inlineRenameSession.close({ keepOpen: true, skipLockedPopulate: true });
                        if (panel.hasAttribute("open")) {
                            lastTreeSignature = "";
                            populate(scroll.scrollTop, { force: true });
                        }
                    };
                    activeInlineRename = {
                        input,
                        tab: targetTab,
                        cancel: () => finish(false),
                    };
                    input.addEventListener("keydown", (ev) => {
                        if (ev.isComposing || ev.keyCode === 229) {
                            return;
                        }
                        if (ev.key === "Enter") {
                            ev.preventDefault();
                            ev.stopPropagation();
                            finish(true);
                        } else if (ev.key === "Escape") {
                            ev.preventDefault();
                            ev.stopPropagation();
                            finish(false);
                        }
                    });
                    input.addEventListener("blur", () => finish(false), { once: true });
                    row.scrollIntoView?.({ block: "nearest" });
                    input.focus?.({ preventScroll: true });
                    input.select?.();
                    return true;
                },
                refresh() {
                    lastTreeSignature = "";
                    if (panel.hasAttribute("open")) populate(scroll.scrollTop, { force: true });
                },
                refreshControls() {
                    syncControlsVisibility();
                    syncMoreButton();
                    syncSortState();
                    syncClearWorkspaceButton();
                    const moreMenu = document?.getElementById?.(MORE_MENU_ID);
                    if ((moreMenu?.state === "open" || moreMenu?.state === "showing") && !moreButton.hidden) {
                        if (!populateMoreMenu(moreMenu)) {
                            moreMenu.hidePopup?.();
                        }
                    }
                },
                refreshSortState() {
                    if (panel.hasAttribute("open")) syncSortState();
                },
                openInSortMode(modeOrOpts = DEFAULT_SORT_MODE, { lock = true } = {}) {
                    const mode = parseSortModeSpec(modeOrOpts).id;
                    writeSortPref(VIEW_SORT_PREF, mode);
                    viewMode = mode;
                    shortcutSummoned = false;
                    manualDrawer = true;
                    if (lock) panel.setAttribute("locked", "");
                    if (!panel.hasAttribute("open")) {
                        const bounds = measureBounds({ manual: true });
                        if (!bounds) {
                            manualDrawer = false;
                            return false;
                        }
                        open(bounds);
                    } else {
                        syncLockButton();
                        populate(0);
                    }
                    return true;
                },
                toggleFromShortcut() {
                    if (panel.hasAttribute("open")) {
                        if (isLocked()) {
                            panel.removeAttribute("locked");
                            syncLockButton();
                        }
                        close();
                        return false;
                    }
                    manualDrawer = true;
                    const bounds = measureBounds({ manual: true });
                    if (!bounds) {
                        manualDrawer = false;
                        return false;
                    }
                    pointerAtEdge = false;
                    shortcutSummoned = true;
                    open(bounds);
                    return true;
                },
                refreshBulkState() {
                    if (panel.hasAttribute("open")) {
                        syncBulkState();
                        syncClearWorkspaceButton();
                    }
                },
                refreshAiState() {
                    if (panel.hasAttribute("open")) syncAiButton();
                },
                refreshSelection() {
                    if (!panel.hasAttribute("open")) return;
                    if (
                        viewMode.startsWith("accessed") ||
                        viewMode.startsWith("views") ||
                        resolveCurrentSection() !== displayedSection
                    ) {
                        populate(scroll.scrollTop);
                        return;
                    }
                    applySelectionHighlight();
                    syncBulkState();
                    syncClearWorkspaceButton();
                    syncAiButton();
                    syncSortState();
                },
                refreshCounts() {
                    if (!panel.hasAttribute("open") || viewMode !== "tree") return;
                    let changed = false;
                    for (const row of scroll.querySelectorAll(".tt-nav-tab")) {
                        const source = targets.get(row)?.tab.querySelector(".tt-count");
                        const badge = row.querySelector(".tt-count");
                        if (source && badge && badge.textContent !== source.textContent) {
                            badge.textContent = source.textContent;
                            changed = true;
                        }
                    }
                    if (changed) {
                        lastTreeSignature = "";
                    }
                },
                destroy() {
                    releaseContextMenu?.();
                    close();
                    clearUnderlyingTopClip();
                    restoreUnderlyingTabScrollbars({ immediate: true });
                    faviconUriCache.clear();
                    targets = new WeakMap();
                    try {
                        Services?.prefs?.removeObserver?.(ZEN_RIGHT_SIDE_PREF, rightSidePrefObs);
                    } catch (_) {}
                    sideMutationObs?.disconnect?.();
                    window.removeEventListener("keydown", onKeyDown, true);
                    window.removeEventListener("blur", leaveWindow);
                    document.getElementById(SORT_MENU_ID)?.remove();
                    document.getElementById(MORE_MENU_ID)?.remove();
                    document.getElementById(SORT_VIEW_TOOLTIP_ID)?.remove();
                    dropIndicatorEl?.remove();
                    dragGhostEl?.remove();
                    panel.remove();
                    preview.remove();
                },
            };
        };
    };
})();
