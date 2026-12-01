/**
 * Tabs_Tree 常量定义、首选项工具、42 语言 UI 代理、虚拟分组页模板与 Author Sheet 样式表
 * 由 Tabs_Tree.uc.js 通过 Services.scriptloader 按需加载，不作为独立 .uc.js 脚本暴露给 Sine。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps) => {
        const { SCRIPT_NAME, Services, document, i18n } = deps;

    const ATTR = {
        // 树结构本体属性（持久化保存于 SessionStore）
        parent: "tt-parent",
        collapsed: "tt-collapsed",
        virtualGroup: "tt-virtual-group",
        virtualOpener: "tt-virtual-opener",
        virtualFallbackIcon: "tt-virtual-fallback-icon",
        // 渲染器派生状态属性（位于节点元素上）
        depth: "tt-depth",
        hasChildren: "tt-has-children",
        hidden: "tt-hidden",
        animating: "tt-animating",
        entering: "tt-entering",
        // 渲染器派生装饰属性（位于节点代表标签页上）
        twisty: "tt-twisty", // "open" | "closed"
        guides: "tt-guides",
        childStatus: "tt-child-status", // 折叠子节点存在放音/阻塞/提醒时："sound" | "blocked" | "attention" 空格组合
        // 拖拽放置目标高亮反馈
        dropTarget: "tt-drop-target",
    };

    const NODE_COMPUTED_ATTRS = [
        ATTR.depth,
        ATTR.hasChildren,
        ATTR.hidden,
        ATTR.animating,
        ATTR.entering,
        ATTR.childStatus,
    ];
    const CHILD_ATTENTION_SELECTOR =
        `.tabbrowser-tab[${ATTR.twisty}="closed"][${ATTR.childStatus}~="attention"]` +
        `:not([${ATTR.childStatus}~="sound"], [${ATTR.childStatus}~="blocked"])`;
    const tabNeedsAttention = (tab) => !tab.selected && tab.hasAttribute("attention");
    const STATUS_ATTRS = new Set([
        "soundplaying",
        "muted",
        "activemedia-blocked",
        "attention",
        "label",
    ]);
    const STORE_KEY = "TabsTree";
    const SECTION_CLASS = "zen-workspace-normal-tabs-section";
    const TAB_DROP_TYPE = "application/x-moz-tabbrowser-tab";
    const INDENT_PX = 28;
    const CHILD_DROP_ZONE = [0.25, 0.75]; // 行高中间 25% ~ 75% 区域触发“挂载为子标签”
    const DROP_LVL_STEP_PX = 14; // 跨缩进边界悬停时左右微晃切换目标层级的灵敏度步长（像素）
    const HOVER_EXPAND_DELAY_MS = 450; // 拖拽悬停在已折叠父节点中部的自动展开延迟
    const MAX_DEPTH_WALK = 1000;
    const MAX_PERSISTENT_ANCESTORS = 16;
    const PREF_BRANCH = "sine.tabs-tree.";
    const INCLUDE_PARENT_IN_COUNT = "includeParentInCount";
    const NAVIGATOR_ENABLED = "navigatorEnabled";
    const PREF_MAX_DEPTH = `${PREF_BRANCH}maxDepth`;
    const DEFAULT_MAX_DEPTH = 4;
    const TREE_COLORS = [
        "#faad14", "#5aa5ff", "#44c783", "#ad82ff", "#ff747a",
        "#39cacc", "#ed75bb", "#ff8a4c", "#7889f8", "#a9c84e",
    ];

    function getFixedTreeColor() {
        const colors = {
            yellow: TREE_COLORS[0],
            blue: TREE_COLORS[1],
            green: TREE_COLORS[2],
            purple: TREE_COLORS[3],
            gray: "#8e929e",
        };
        try {
            const choice = Services.prefs.getStringPref(`${PREF_BRANCH}treeColor`, "auto");
            return Object.hasOwn(colors, choice) ? colors[choice] : "";
        } catch (_) {
            return "";
        }
    }

    function getMaxTreeDepth() {
        try {
            const prefType = Services.prefs.getPrefType?.(PREF_MAX_DEPTH);
            if (prefType === Services.prefs.PREF_STRING && typeof Services.prefs.getStringPref === "function") {
                const parsed = Number.parseInt(Services.prefs.getStringPref(PREF_MAX_DEPTH, ""), 10);
                if (Number.isFinite(parsed) && parsed >= 0) {
                    return parsed;
                }
            }
            if (typeof Services.prefs.getIntPref === "function") {
                const val = Services.prefs.getIntPref(PREF_MAX_DEPTH, DEFAULT_MAX_DEPTH);
                return Number.isFinite(val) && val >= 0 ? val : DEFAULT_MAX_DEPTH;
            }
        } catch (_) {}
        return DEFAULT_MAX_DEPTH;
    }

    function showNestedParentMarkers() {
        try {
            return Services.prefs.getStringPref(`${PREF_BRANCH}parentMarkerScope`, "top") === "all";
        } catch (_) {
            return false;
        }
    }

    function isOptEnabled(name, fallback = true) {
        try {
            if (typeof Services.prefs.getBoolPref === "function") {
                return Services.prefs.getBoolPref(`${PREF_BRANCH}${name}`, fallback);
            }
        } catch (_) {}
        return fallback;
    }

    const TAB_EVENTS = [
        "TabOpen",
        "TabClose",
        "TabMove",
        "TabSelect",
        "TabPinned",
        "TabUnpinned",
        "TabGrouped",
        "TabUngrouped",
        "TabAttrModified",
        "ZenSplitViewTabsSplit",
        "ZenTabRemovedFromSplit",
        "TabGroupRemoved",
        "SSTabRestoring",
        "SSTabRestored",
    ];

    const UI_LABELS = new Proxy(
        {},
        {
            get(_, prop) {
                return i18n?.strings?.[prop] ?? "";
            },
        }
    );

    const VIRTUAL_GROUP_ICON = "chrome://browser/skin/zen-icons/folder.svg";

    const VIRTUAL_PAGE_FALLBACK_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><style>path{fill:#1d1e22}@media(prefers-color-scheme:dark){path{fill:#ececf0}}</style><path d="M6.075 2a2.75 2.75 0 0 1 2.096.969L9.47 4.5h4.28a2.75 2.75 0 0 1 2.75 2.75v5.5a2.75 2.75 0 0 1-2.75 2.75h-9.5a2.75 2.75 0 0 1-2.75-2.75v-8A2.75 2.75 0 0 1 4.25 2zM4.25 3.5C3.56 3.5 3 4.06 3 4.75v8c0 .69.56 1.25 1.25 1.25h9.5c.69 0 1.25-.56 1.25-1.25v-5.5C15 6.56 14.44 6 13.75 6H9.123a.75.75 0 0 1-.571-.265L7.027 3.94a1.25 1.25 0 0 0-.952-.44z"/></svg>'
    )}`;

    const CHILD_PAGE_FALLBACK_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><style>path,circle{stroke:#5a5d66;fill:none}@media(prefers-color-scheme:dark){path,circle{stroke:#a2a5b0}}</style><circle cx="8" cy="8" r="5.75" stroke-width="1.3"/><path d="M2.6 8h10.8M8 2.25c1.65 1.55 2.4 3.55 2.4 5.75S9.65 12.2 8 13.75C6.35 12.2 5.6 10.2 5.6 8S6.35 3.8 8 2.25z" stroke-width="1.15"/></svg>'
    )}`;

    /** HTML 文本转义字符表，避免在正则回调内重复分配临时对象。 */
    const HTML_ESCAPE_MAP = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    };
    const escapeHtml = (str) =>
        String(str ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);

    const unwrapTabIcon = (icon) => {
        if (!icon || typeof icon !== "string") {
            return "";
        }
        if (icon.startsWith("moz-remote-image:")) {
            try {
                const raw = new URL(icon).searchParams.get("url");
                if (raw) {
                    return raw;
                }
            } catch (_) {}
        }
        return icon;
    };

    const isDummyTabIcon = (icon) => {
        if (!icon || typeof icon !== "string" || icon === "about:blank") {
            return true;
        }
        if (
            icon.includes("blank.svg") ||
            /^chrome:\/\/global\/skin\/icons\/(?:defaultFavicon|page-portrait|globe)/i.test(icon) ||
            /^chrome:\/\/browser\/skin\/zen-icons\/selectable\/(?:globe|default|window)/i.test(icon) ||
            /^chrome:\/\/sine\/content\/.*\/icons\/(?:www|globe|page-portrait)\.svg/i.test(icon)
        ) {
            return true;
        }
        return false;
    };

    const isTabStripSafeIcon = (icon) =>
        Boolean(
            icon &&
                !isDummyTabIcon(icon) &&
                (/^data:image\/(?!svg\+xml)/i.test(icon) ||
                    icon === VIRTUAL_GROUP_ICON ||
                    (/^chrome:\/\/browser\/skin\/zen-icons\/selectable\//i.test(icon) &&
                        !/globe/i.test(icon)))
        );

    const needsAsyncIconResolution = (icon) =>
        Boolean(icon && !isDummyTabIcon(icon) && !isTabStripSafeIcon(icon));

    const prettySourceHost = (url) => {
        if (!url || typeof url !== "string") {
            return "";
        }
        try {
            const u = new URL(url);
            if (u.protocol === "about:") {
                return u.href;
            }
            return u.hostname ? u.hostname.replace(/^w{3}\./i, "") : url;
        } catch (_) {
            return url;
        }
    };

    const adaptSvgTextForImg = (svgText) => {
        if (!svgText || !/<svg[\s>]/i.test(svgText)) {
            return "";
        }
        let adapted = svgText
            .replace(/context-fill-opacity/gi, "1")
            .replace(/context-stroke-opacity/gi, "1")
            .replace(/context-fill/gi, "currentColor")
            .replace(/context-stroke/gi, "currentColor");
        if (!/prefers-color-scheme:\s*dark/i.test(adapted)) {
            adapted = adapted.replace(
                /(<svg\b[^>]*>)/i,
                "$1<style>:root{color:#1d1e22}@media(prefers-color-scheme:dark){:root{color:#ececf0}}</style>"
            );
        }
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(adapted)}`;
    };

    const adaptSvgUriForImg = (svgUri, contextPaint) => {
        if (!svgUri || !/^data:image\/svg\+xml/i.test(svgUri)) {
            return svgUri;
        }
        try {
            const comma = svgUri.indexOf(",");
            if (comma < 0) return svgUri;
            const payload = svgUri.slice(comma + 1);
            const svg = /;base64$/i.test(svgUri.slice(0, comma))
                ? new TextDecoder().decode(Uint8Array.from(atob(payload), char => char.charCodeAt(0)))
                : decodeURIComponent(payload.replace(/%(?![\da-f]{2})/gi, "%25"));
            if (contextPaint) {
                // data: SVG 不接收 Gecko 的上下文颜色，保留固定色与 SVG 内部的 currentColor。
                const adapted = svg.replace(
                    /((?<![\w-])(?:fill|stroke)(?:-opacity)?\s*(?:=\s*["']|:)\s*)context-(fill|stroke)(-opacity)?\b[^"'<>;!}]*/gi,
                    (value, prefix, property, opacity = "") => {
                        const paint = contextPaint[property.toLowerCase() + opacity.toLowerCase()];
                        return paint ? prefix + paint : value;
                    }
                );
                return adapted === svg ? svgUri : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(adapted)}`;
            }
            if (/context-(?:fill|stroke)|currentColor/i.test(svg)) {
                return adaptSvgTextForImg(svg) || svgUri;
            }
        } catch (_) {}
        return svgUri;
    };

    const arrayBufferToBase64 = (buffer) => {
        if (typeof btoa !== "function") {
            return "";
        }
        const bytes = new Uint8Array(buffer);
        const chunk = 0x8000;
        let binary = "";
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(binary);
    };

    const VIRTUAL_STUB_MASK = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="64" viewBox="0 0 2 64"><path d="M1 1V64" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>'
    )}")`;
    const treeGuideElbowPath = (width, height) => {
        const endX = width - 1;
        const endY = height - 1;
        const radius = Math.min(7, endX - 1);
        return `M 1 -2 V ${endY - radius} A ${radius} ${radius} 0 0 0 ${1 + radius} ${endY} H ${endX}`;
    };
    const makeTreeGuideElbowMask = (width, height) =>
        `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${treeGuideElbowPath(width, height)}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`
        )}")`;
    const VIRTUAL_ELBOW_MASK_12 = makeTreeGuideElbowMask(12, 256);
    const VIRTUAL_ELBOW_MASK_14 = makeTreeGuideElbowMask(14, 256);
    const NAV_ELBOW_WIDTH = 10;
    const NAV_ELBOW_HEIGHT = 10;
    const NAV_COMPACT_ELBOW_WIDTH = 5;

    const VIRTUAL_PAGE_VERSION = "13";
    const getVirtualPageMarker = () =>
        encodeURIComponent(
            `data-tt-virtual-group="${VIRTUAL_PAGE_VERSION}" data-tt-lang="${i18n?.locale || "zh-CN"}"`
        );

    /** 将虚拟页提示按句/分句拆分为“一行一句”，配合 white-space:pre-line 与紧凑气泡展示。 */
    const formatNoticeTooltip = (notice) =>
        String(notice ?? "")
            .replace(/\s*[；;؛·]\s*|。(?=\S)|\. (?=\S)| (?=และจะ)/g, "\n")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, idx) => (idx > 0 ? line.replace(/^[a-z]/, (ch) => ch.toUpperCase()) : line))
            .join("\n");

    /** 将初始子标签树节点列表序列化为 HTML（仅包含本页按钮树，具体实时增删更新由 frame script 增量刷新）。 */
    const renderInitialVirtualChildrenHtml = (children) => {
        if (!Array.isArray(children) || !children.length) {
            return "";
        }
        const colX = (col) => (col === 0 ? 19 : col * 28 + 17);
        return children
            .map((item) => {
                const depth = Math.max(1, Number(item.depth) || 1);
                const continues = Array.isArray(item.continues) ? item.continues : [];
                let guidesHtml = "";
                for (let col = 0; col < depth - 1; col++) {
                    if (continues[col]) {
                        guidesHtml += `<span class="tl-full" style="inset-inline-start:${colX(col)}px"></span>`;
                    }
                }
                const ownX = colX(depth - 1);
                if (continues[depth - 1]) {
                    guidesHtml += `<span class="tl-full" style="inset-inline-start:${ownX}px"></span>`;
                }
                if (!continues[depth - 1] || item.selected) {
                    const cls = depth >= 2 ? "tl-elbow tl-elbow-deep" : "tl-elbow";
                    guidesHtml += `<span class="${cls}" style="inset-inline-start:${ownX}px"></span>`;
                }
                if (item.stub) {
                    guidesHtml += `<span class="tl-stub" style="inset-inline-start:${colX(depth)}px"></span>`;
                }
                const icon =
                    item.iconUrl && /^data:image\//i.test(item.iconUrl)
                        ? adaptSvgUriForImg(item.iconUrl)
                        : CHILD_PAGE_FALLBACK_ICON;
                const safeTitle = escapeHtml(item.title || "");
                const safeTip = escapeHtml(
                    item.url ? `${item.title || ""}\n${item.url}` : item.title || ""
                );
                const safeKey = escapeHtml(item.key || "");
                const activeAttr = item.selected ? " data-active" : "";
                const pendingAttr = item.pending ? " data-pending" : "";
                const foldCount = Number(item.foldCount) || 0;
                const foldText = foldCount > 99 ? "99+" : foldCount > 0 ? String(foldCount) : "•••";
                const metaHtml =
                    (item.sound ? '<span class="item-sound" aria-hidden="true"></span>' : "") +
                    (item.collapsed ? `<span class="item-fold" aria-hidden="true">${foldText}</span>` : "");
                return `<div class="tree-row"><div class="tree-guides" style="width:${depth * 28 + 4}px">${guidesHtml}</div><button type="button" class="tree-item" data-tt-switch-child="${safeKey}" title="${safeTip}"${activeAttr}${pendingAttr}><img class="item-favicon" src="${escapeHtml(icon)}" alt=""><span class="item-title">${safeTitle}</span>${metaHtml}</button></div>`;
            })
            .join("");
    };

    const makeVirtualGroupURI = (groupTitle, sourceTitle = "", iconUrl = "", children = []) => {
        const s = i18n?.strings || {};
        const locale = i18n?.locale || "zh-CN";
        const dir = i18n?.isRtl ? "rtl" : "ltr";
        const safeLang = escapeHtml(locale);
        const safePageTitle = escapeHtml(groupTitle || s.virtualGroup || "虚拟标签组");
        const safeSourceTitle = escapeHtml(sourceTitle || s.sourceTab || "来源标签页");
        const safeJumpTitle = escapeHtml(s.virtualJumpTitle || "点击跳转到来源标签页");
        const rawNotice =
            s.virtualNotice ||
            "此页面为标签树自动生成的虚拟分组父标签；子标签页全部关闭或移出后将自动销毁";
        const safeNotice = escapeHtml(rawNotice);
        const safeTooltip = escapeHtml(formatNoticeTooltip(rawNotice));
        const pageIcon =
            iconUrl && /^data:image\//i.test(iconUrl) ? adaptSvgUriForImg(iconUrl) : VIRTUAL_PAGE_FALLBACK_ICON;
        const safeIcon = escapeHtml(pageIcon);
        const childrenHtml = renderInitialVirtualChildrenHtml(children);
        const childrenHidden = childrenHtml ? "" : " hidden";
        const css =
            ":root{font-family:system-ui,-apple-system,sans-serif;background:light-dark(#f6f7f9,#202020);color:light-dark(#1d1e22,#e2e2e2)}" +
            "[hidden]{display:none !important}" +
            "body{margin:0;min-height:100vh;padding:36px 24px 64px;box-sizing:border-box;display:flex;align-items:center;justify-content:center}" +
            "main{width:min(380px,calc(100vw - 48px));display:flex;flex-direction:column;align-items:stretch;gap:0}" +
            ".source-card{appearance:none;font:inherit;width:100%;min-height:36px;display:flex;align-items:center;gap:9px;padding:6px 11px;box-sizing:border-box;border-radius:9px;background:light-dark(#e3e5ea,#464645);color:light-dark(#1d1e22,#e2e2e2);border:1px solid light-dark(rgba(0,0,0,.06),rgba(255,255,255,.055));box-shadow:none;text-shadow:none;text-align:start;cursor:pointer;transition:background-color .15s ease,color .15s ease,transform .12s ease}" +
            ".source-card:hover{background:light-dark(#d7dae1,#50504f);color:light-dark(#111215,#ffffff)}" +
            ".source-card:active{transform:scale(.992)}" +
            ".source-card:focus-visible,.tree-item:focus-visible,.info-btn:focus-visible{outline:2px solid light-dark(#2c2e33,#8f9199);outline-offset:2px}" +
            ".source-card>*,.tree-item>*,.info-btn>*{pointer-events:none}" +
            ".source-favicon{width:16px;height:16px;flex-shrink:0;border-radius:4px;object-fit:contain;display:block}" +
            ".source-title{flex:1;font-size:13.5px;font-weight:500;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}" +
            ".children-section{width:100%;max-height:min(62vh,520px);overflow-y:auto;scrollbar-width:thin;padding:0;margin:0;box-sizing:border-box;background:transparent;border:none}" +
            ".tree-list{position:relative;display:flex;flex-direction:column;padding-top:2px}" +
            `.tree-list::before{content:"";position:absolute;inset-inline-start:19px;top:1px;width:2px;height:1px;pointer-events:none;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_STUB_MASK} left top/2px 64px no-repeat}` +
            ".tree-row{position:relative;display:flex;align-items:stretch;min-height:38px}" +
            ".tree-guides{position:relative;flex-shrink:0;pointer-events:none}" +
            ".tl-full{position:absolute;top:0;bottom:0;width:2px;background:light-dark(#cfd2da,#48484f)}" +
            `.tl-elbow{position:absolute;top:0;height:calc(50% + 1px);width:12px;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_ELBOW_MASK_12} left bottom/12px 256px no-repeat}` +
            `.tl-elbow.tl-elbow-deep{width:14px;mask-image:${VIRTUAL_ELBOW_MASK_14};mask-size:14px 256px}` +
            ".tl-elbow:dir(rtl){scale:-1 1}" +
            `.tl-stub{position:absolute;top:calc(100% - 1px);bottom:0;width:2px;background:light-dark(#cfd2da,#48484f);mask:${VIRTUAL_STUB_MASK} left top/2px 64px no-repeat}` +
            ".tree-item{appearance:none;font:inherit;flex:1;min-width:0;min-height:34px;border:1px solid transparent;background:transparent;color:light-dark(#1d1e22,#dcdce0);display:flex;align-items:center;gap:9px;padding:6px 11px 6px 5px;margin:2px 0;box-sizing:border-box;border-radius:9px;cursor:pointer;text-align:start;transition:background-color .14s ease,color .14s ease}" +
            ".tree-item:hover{background:light-dark(rgba(0,0,0,.055),#303030);color:light-dark(#111215,#f0f0f3)}" +
            ".tree-item:active{transform:scale(.995)}" +
            ".tree-item[data-active]{background:light-dark(rgba(0,0,0,.075),#393939);color:light-dark(#111215,#ffffff)}" +
            ".tree-item[data-pending] .item-title{opacity:.68}" +
            ".item-favicon{width:16px;height:16px;flex-shrink:0;border-radius:4px;object-fit:contain;display:block}" +
            ".item-title{flex:1;min-width:0;font-size:13.5px;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
            ".item-sound{width:6px;height:6px;border-radius:50%;flex-shrink:0;background:#4ac26b}" +
            ".item-fold{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;height:19px;min-width:19px;padding:0 7px;box-sizing:border-box;border-radius:9999px;corner-shape:round;background:light-dark(rgb(0 0 0 / .065),#2a2a2c);color:light-dark(#57606a,rgb(255 255 255 / .58));font-size:12px;font-weight:normal;font-variant-numeric:tabular-nums;line-height:1}" +
            ".tree-item[data-active] .item-fold{background:light-dark(rgb(0 0 0 / .08),#242424)}" +
            ".info-wrap{position:fixed;right:16px;bottom:16px;z-index:20}" +
            ".info-btn{appearance:none;width:20px;height:20px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:transparent;color:light-dark(#6c6e75,#aeaeac);border:none;box-shadow:none;cursor:pointer;transition:color .15s ease}" +
            ".info-wrap:hover .info-btn,.info-btn:focus-visible{background:transparent;border:none;box-shadow:none;color:light-dark(#2c2e33,#ececf0)}" +
            ".info-tooltip{position:absolute;right:0;bottom:calc(100% + 4px);width:max-content;max-width:calc(100vw - 32px);white-space:pre-line;padding:6px 10px;border-radius:8px;font-size:12px;line-height:1.45;text-align:start;background:light-dark(#e8eaef,#2b2b2e);color:light-dark(#2c2e33,#d8d9de);border:none;box-shadow:none;opacity:0;visibility:hidden;transform:translateY(2px);pointer-events:none;transition:opacity .15s ease,transform .15s ease,visibility .15s ease}" +
            ".info-wrap:hover .info-tooltip,.info-btn:focus-visible+.info-tooltip{opacity:1;visibility:visible;transform:translateY(0)}" +
            ".autocopy-notification,.autocopy-notification.hide{display:none !important;position:fixed !important;width:0 !important;height:0 !important;margin:0 !important;padding:0 !important;overflow:hidden !important;visibility:hidden !important;pointer-events:none !important}";
        const infoIconSvg =
            '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.5"/><circle cx="8" cy="4.75" r=".6" fill="currentColor" stroke="none"/></svg>';
        const html = `<!doctype html><html data-tt-virtual-group="${VIRTUAL_PAGE_VERSION}" data-tt-lang="${safeLang}" lang="${safeLang}" dir="${dir}"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="darkreader-lock"><title>${safePageTitle}</title><style>${css}</style></head><body><main><button type="button" class="source-card" data-tt-jump-opener title="${safeJumpTitle}"><img class="source-favicon" src="${safeIcon}" alt=""><span class="source-title">${safeSourceTitle}</span></button><section class="children-section" data-tt-children-section${childrenHidden}><div class="tree-list" role="tree">${childrenHtml}</div></section></main><div class="info-wrap"><button type="button" class="info-btn" aria-label="${safeNotice}" aria-describedby="tt-info-tip">${infoIconSvg}</button><div id="tt-info-tip" class="info-tooltip" role="tooltip">${safeTooltip}</div></div></body></html>`;
        return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    };

    const zenUiMenuIcon = (body) =>
        `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><g fill="none" stroke="context-fill" stroke-opacity="context-fill-opacity" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`
        )}")`;

    const TREE_TOOL_ICON_POINTS = {
        divider: "2.75 9 15.25 9",
        collapse: ["5.75 2.75 9 6 12.25 2.75", "5.75 15.25 9 12 12.25 15.25"],
        expand: ["5.75 5.75 9 2.5 12.25 5.75", "5.75 12.25 9 15.5 12.25 12.25"],
    };
    const treeToolMenuIcon = (action) => zenUiMenuIcon(
        [TREE_TOOL_ICON_POINTS.divider, ...TREE_TOOL_ICON_POINTS[action]]
            .map(points => `<polyline points="${points}"/>`)
            .join("")
    );

    const MENU_ICON_SVGS = {
        menu: zenUiMenuIcon(
            '<rect x="2.25" y="2.25" width="4.5" height="4.5" rx="1.35"/><line x1="9.25" y1="4.5" x2="15.75" y2="4.5"/><path d="M4.5 6.75v6a1.5 1.5 0 0 0 1.5 1.5h1.25"/><path d="M4.5 7.75v.25a1.5 1.5 0 0 0 1.5 1.5h1.25"/><line x1="10" y1="9.5" x2="15.75" y2="9.5"/><line x1="10" y1="14.25" x2="15.75" y2="14.25"/>'
        ),
        collapseTree: zenUiMenuIcon(
            '<line x1="3" y1="3.5" x2="15" y2="3.5"/><path d="M9 15V7.25"/><polyline points="5.5 10.5 9 7 12.5 10.5"/>'
        ),
        expandTree: zenUiMenuIcon(
            '<line x1="3" y1="3.5" x2="15" y2="3.5"/><path d="M9 7v7.75"/><polyline points="5.5 11.5 9 15 12.5 11.5"/>'
        ),
        closeTree: zenUiMenuIcon(
            '<path d="M5.75 2.25h7.5a2 2 0 0 1 2 2v4"/><path d="M8.5 15.25H4.25a2 2 0 0 1-2-2v-6.5a2 2 0 0 1 2-2h6.5a2 2 0 0 1 2 2v1.75"/><line x1="11.25" y1="11.25" x2="15.5" y2="15.5"/><line x1="15.5" y1="11.25" x2="11.25" y2="15.5"/>'
        ),
        closeChildren: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><path d="M5.25 3.5v6.75a2 2 0 0 0 2 2h1.25"/><line x1="11" y1="10" x2="15.25" y2="14.25"/><line x1="15.25" y1="10" x2="11" y2="14.25"/>'
        ),
        nest: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><line x1="9.75" y1="8.75" x2="15.25" y2="8.75"/><line x1="9.75" y1="14" x2="15.25" y2="14"/><line x1="2.25" y1="11.375" x2="6.75" y2="11.375"/><polyline points="4.75 9.125 7 11.375 4.75 13.625"/>'
        ),
        moveOut: zenUiMenuIcon(
            '<line x1="2.75" y1="3.5" x2="15.25" y2="3.5"/><line x1="9.75" y1="8.75" x2="15.25" y2="8.75"/><line x1="9.75" y1="14" x2="15.25" y2="14"/><line x1="2.5" y1="11.375" x2="7" y2="11.375"/><polyline points="4.5 9.125 2.25 11.375 4.5 13.625"/>'
        ),
        detach: zenUiMenuIcon(
            '<path d="M9.75 4.75l1.5-1.5a2.475 2.475 0 0 1 3.5 3.5l-1.5 1.5"/><path d="M8.25 13.25l-1.5 1.5a2.475 2.475 0 0 1-3.5-3.5l1.5-1.5"/><line x1="5.75" y1="2.5" x2="5.75" y2="4.75"/><line x1="2.5" y1="5.75" x2="4.75" y2="5.75"/><line x1="12.25" y1="13.25" x2="12.25" y2="15.5"/><line x1="13.25" y1="12.25" x2="15.5" y2="12.25"/>'
        ),
        collapseAll: treeToolMenuIcon("collapse"),
        expandAll: treeToolMenuIcon("expand"),
    };

    // Author Sheet 样式表：柔和圆角 2px 树线风格、外缘贴合不侵入标签高亮背景、箭头居中与展开收起动画
    const TREE_TABS_CSS = `
:root {
  --tt-guide-color: light-dark(#cfd2da, #464850);
  --tt-guide-active-color: light-dark(#9499a6, #5a5d66);
  --tt-press-scale: var(--zen-active-tab-scale, 0.985);
  --tt-twisty-inset: 0px;
  --tt-bg-bottom-inset: 0px;
}

/* ------------------------------------------- inactive window scroll snapping */
/* 避免滚动状态下整条 #TabsToolbar 进入 opacity<1 离屏合成层，在非整数缩放下产生 1px 纵向像素吸附抖动；改为仅淡化内部非滚动子节点以保留失焦视觉反馈 */
:root[customtitlebar] #TabsToolbar {
  will-change: auto;

  &:-moz-window-inactive {
    opacity: 1;
  }
}

:root[customtitlebar] #TabsToolbar:-moz-window-inactive :is(
  .tabbrowser-tab:not([tt-animating]),
  zen-folder > .tab-group-label-container,
  tab-group > .tab-group-label-container,
  .zen-current-workspace-indicator,
  .pinned-tabs-container-separator,
  #tabbrowser-arrowscrollbox-periphery > toolbarbutton,
  .zen-workspace-scroll-to-tab,
  #vertical-tabs-newtab-button,
  #zen-media-controls-toolbar,
  #TabsToolbar-customization-target > :is(toolbarbutton, toolbaritem):not(#tabbrowser-tabs),
  .titlebar-buttonbox-container,
  .private-browsing-indicator-with-label,
  .content-analysis-indicator,
  #zen-sidebar-top-buttons,
  #zen-sidebar-foot-buttons
) {
  opacity: var(--inactive-titlebar-opacity, 0.8);
}

/* ------------------------------------------------------------ indentation */

:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-depth]:not([zen-glance-tab]) {
  margin-inline-start: calc(var(--zen-folder-indent, 0px) + var(--tt-depth) * var(--tt-indent-step)) !important;
}

/* 所有有父级标签页的标签页，将内部 favicon 左侧空白在减半基准上加 0.75px（跳过分屏瓷砖内置 4px 紧凑边距） */
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs .tabbrowser-tab[tt-depth]:not([zen-glance-tab], tab-group[split-view-group] .tabbrowser-tab) > .tab-stack > .tab-content {
  padding-inline-start: max(
    0px,
    calc((var(--tab-padding-inline, 8px) + var(--tab-margin-block, 2px) - var(--toolbarbutton-padding-inner, 6px) / 3) / 2 + 0.75px)
  );
}

/* 新建或恢复的标签页在首帧渲染前就位到目标缩进，抑制 margin-inline-start 从 0 滑入的滞后过渡 */
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-entering]:not([zen-glance-tab]) {
  transition: scale 0.1s ease !important;
}

#tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-hidden]:not([tt-animating]) {
  display: none !important;
}

#tabbrowser-tabs :is(.tabbrowser-tab, tab-group[split-view-group])[tt-animating] {
  min-height: 0 !important;
  max-height: none !important;
  overflow: visible !important;
  clip-path: inset(0px -4px 0px calc(-1 * (var(--tt-depth, 0) * var(--tt-indent-step) + 8px))) !important;
  transition: none !important;
  pointer-events: none !important;
  will-change: height, opacity;
}

/* 指示条在图标下方居中并贴住背景下沿，独立于休眠标签的变灰层。 */
@supports (anchor-scope: --tt-parent-background) and (top: anchor(center)) {
  :root:not([tt-hide-parent-marker]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty]:where(
    :root[tt-show-nested-parent-markers] *,
    :not([tt-depth], tab-group[split-view-group][tt-depth] *)
  ) {
    anchor-scope: --tt-parent-background, --tt-parent-icon;

    & > .tab-stack > .tab-background {
      anchor-name: --tt-parent-background;
    }

    & > .tab-stack > .tab-content > .tab-icon-stack > :is(.tab-icon-image, .tab-throbber) {
      anchor-name: --tt-parent-icon;
    }

    &::after {
      content: "";
      position: absolute;
      position-anchor: --tt-parent-icon;
      inset-block-end: anchor(--tt-parent-background end);
      left: anchor(center);
      translate: -50% 0;
      inline-size: 12px;
      block-size: 3px;
      border-radius: 999px;
      background-color: var(--tt-fixed-tree-color, var(--tt-tree-color, ${TREE_COLORS[0]}));
      pointer-events: none;
      z-index: 2;
    }
  }
}

/* -------------------------------------------------- parent tab navigator */

#tt-parent-navigator {
  --tt-nav-close-duration: 280ms;
  --tt-nav-open-duration: 320ms;
  --tt-nav-slide-easing: cubic-bezier(0.22, 1, 0.36, 1);
  --tt-nav-radius: 6px;
  --tt-nav-gutter: 10px;
  --tt-nav-group-inset: 7px;
  --tt-nav-row-gap: 2px;
  --tt-nav-indent: 15px;
  --tt-nav-branch-offset: -9px;
  --tt-nav-branch-width: ${NAV_ELBOW_WIDTH}px;
  --tt-nav-elbow-height: ${NAV_ELBOW_HEIGHT}px;
  --tt-nav-elbow-mask: ${makeTreeGuideElbowMask(NAV_ELBOW_WIDTH, NAV_ELBOW_HEIGHT)};
  --tt-nav-row-size: max(30px, 2.2em);
  --tt-nav-neutral-line: light-dark(#777, #828282);
  --tt-nav-pill-color: color-mix(in srgb, var(--zen-primary-color, AccentColor) 26%,
    color-mix(in srgb, currentColor 12%, transparent));
  container: tt-nav-panel / inline-size;
  position: fixed;
  z-index: 10000;
  overflow: clip;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity var(--tt-nav-close-duration) var(--tt-nav-slide-easing),
    visibility 0s var(--tt-nav-close-duration);
  font: menu;
  color-scheme: var(--toolbar-color-scheme, inherit);
  color: #e2e2e2;

  &[open] {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transition: opacity var(--tt-nav-open-duration) var(--tt-nav-slide-easing);
  }
}

/* 材质固定在侧栏上，滑动时只改变露出的区域。 */
.tt-nav-material {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  background-color: Canvas;
  mask-image: linear-gradient(to right, black calc(100% - 2px), transparent);
  clip-path: inset(0 100% 0 0 round var(--tt-nav-radius));
  transition: clip-path var(--tt-nav-close-duration) var(--tt-nav-slide-easing);
}

#tt-parent-navigator[open] .tt-nav-material {
  clip-path: inset(0 round var(--tt-nav-radius));
  transition-duration: var(--tt-nav-open-duration);
}

.tt-nav-surface {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  translate: -100% 0;
  transition: translate var(--tt-nav-close-duration) var(--tt-nav-slide-easing);
}

#tt-parent-navigator[open] .tt-nav-surface {
  translate: 0;
  transition-duration: var(--tt-nav-open-duration);
}

.tt-nav-heading {
  direction: ltr;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin: 12px var(--tt-nav-gutter) 4px;
}

.tt-nav-controls {
  display: flex;
  flex: none;
  gap: 2px;
  justify-content: end;
  max-inline-size: 100%;
}

.tt-nav-tool,
.tt-nav-lock {
  display: grid;
  place-items: center;
  inline-size: 24px;
  min-inline-size: 0;
  block-size: 24px;
  padding: 0;
  border: 0;
  border-radius: 9999px;
  corner-shape: round;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background-color 150ms ease-out;

  &:is(:hover, :focus-visible) {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }

  &[aria-pressed="true"] {
    background: var(--tt-nav-pill-color);
  }
}

.tt-nav-tool:active {
  background: color-mix(in srgb, currentColor 18%, transparent);
}

.tt-nav-tool-icon {
  display: block;
  inline-size: min(16px, 100%);
  block-size: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5px;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

.tt-nav-lock {
  &:active .tt-nav-lock-icon {
    scale: 0.88;
  }
}

.tt-nav-lock-icon {
  display: block;
  width: 16px;
  height: 16px;
  max-inline-size: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3px;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
  transition: scale 150ms var(--tt-nav-slide-easing);
}

/* 锁梁左端与锁身相连，右端打开时沿曲线抬起。 */
.tt-nav-lock-shackle {
  d: path("M5.25 7 L5.25 4.5 C5.25 2.98 6.48 1.75 8 1.75 C9.13 1.75 10.12 2.42 10.56 3.4 L10.73 4.1");
  transition: d 210ms cubic-bezier(0.2, 0.65, 0.35, 1);
}

.tt-nav-lock[aria-pressed="true"]:is(:not(:hover), [data-just-locked]) .tt-nav-lock-shackle {
  d: path("M5.25 7 L5.25 5 C5.25 3.48 6.48 2.25 8 2.25 C9.52 2.25 10.75 3.48 10.75 5 L10.75 7");
}

.tt-nav-title {
  flex: 1 1 auto;
  min-inline-size: 0;
  margin: 0;
  padding-block: 4px;
  font-size: 1.3em;
  font-weight: 650;
  line-height: 1.25;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-nav-title-button {
  display: block;
  max-inline-size: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
}

@container tt-nav-panel (width < 150px) {
  .tt-nav-heading {
    flex-direction: column;
    align-items: stretch;
    margin-block-start: 4px;
  }

  .tt-nav-controls {
    order: -1;
  }
}

.tt-nav-scroll {
  flex: 1 1 auto;
  min-block-size: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding: 8px var(--tt-nav-gutter) 12px;
  padding-inline-start: max(0px, calc(var(--tt-nav-gutter) - var(--tt-nav-group-inset)));

  &:has(> .tt-nav-empty) {
    display: flex;
    flex-direction: column;
    padding-inline: var(--tt-nav-gutter);
  }
}

.tt-nav-scroll ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.tt-nav-scroll li {
  position: relative;
  min-inline-size: 0;
  container: tt-nav-item / inline-size;
}

.tt-nav-scroll li:has(> .tt-nav-tab) {
  padding-block-start: var(--tt-nav-row-gap);
}

.tt-nav-scroll ul ul {
  padding-inline-start: clamp(0px, calc(100% - 42px), var(--tt-nav-indent));

  > li {
    --tt-nav-line: color-mix(in srgb, var(--tt-nav-tree-color, var(--tt-nav-neutral-line)) 62%, var(--tt-nav-neutral-line));
    --tt-nav-stem: var(--tt-nav-line);
    --tt-nav-elbow-start: calc(50% + 1px - var(--tt-nav-elbow-height));
  }

  > li > :is(.tt-nav-group, .tt-nav-tab) {
    position: relative;
  }

  > li:not(:last-child)::before,
  > li:is(:last-child, :where(.tt-nav-roots > li)) > :is(.tt-nav-group, .tt-nav-tab)::before,
  > li > :is(.tt-nav-group, .tt-nav-tab)::after {
    content: "";
    position: absolute;
    inset-inline-start: var(--tt-nav-branch-offset);
    box-sizing: border-box;
    pointer-events: none;
  }

  /* 相邻段重叠 1px，避免缩放时在接缝处露出背景。 */
  > li:not(:last-child)::before,
  > li:is(:last-child, :where(.tt-nav-roots > li)) > :is(.tt-nav-group, .tt-nav-tab)::before {
    inset-block: 0 -1px;
    inline-size: 2px;
    background: var(--tt-nav-stem);
  }

  > li:first-child:not(:last-child)::before,
  > li:only-child > :is(.tt-nav-group, .tt-nav-tab)::before,
  > li:first-child:is(.tt-nav-roots > li) > .tt-nav-tab::before {
    border-start-start-radius: 1px;
    border-start-end-radius: 1px;
    corner-shape: round;
  }

  /* 拐角以当前行的实际高度居中，子级列表的高度不参与计算。 */
  > li > :is(.tt-nav-group, .tt-nav-tab)::after {
    inset-block-start: var(--tt-nav-elbow-start);
    inline-size: var(--tt-nav-branch-width);
    block-size: var(--tt-nav-elbow-height);
    background: linear-gradient(to right, var(--tt-nav-stem) 2px, var(--tt-nav-line) 0);
    mask: var(--tt-nav-elbow-mask) center / 100% 100% no-repeat;
  }

  > li:dir(rtl) > :is(.tt-nav-group, .tt-nav-tab)::after {
    scale: -1 1;
  }

  > li:last-child > :is(.tt-nav-group, .tt-nav-tab)::before {
    /* 从行底定位直线末端，与圆弧重叠 1px。行间距只影响直线的起点。 */
    inset-block-end: calc(100% - var(--tt-nav-elbow-start) - 1px);
  }

  > li:last-child > .tt-nav-tab::before {
    inset-block-start: calc(-1 * var(--tt-nav-row-gap));
  }
}

.tt-nav-scroll .tt-nav-roots > li:not(:last-child) {
  /* 从当前分叉的中心到下一处分叉，竖线使用下一棵树的颜色。 */
  &::before {
    inset-block-start: 1px;
    background: color-mix(in srgb, var(--tt-nav-next-tree-color, var(--tt-nav-neutral-line)) 62%, var(--tt-nav-neutral-line));
  }

  & > .tt-nav-tab::before {
    inset-block: calc(-1 * var(--tt-nav-row-gap)) 50%;
  }
}

.tt-nav-windows > li + li {
  margin-block-start: 9px;
}

.tt-nav-group,
.tt-nav-tab {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  border-radius: 7px;
}

.tt-nav-group {
  min-block-size: var(--tt-nav-row-size);
  padding-inline: var(--tt-nav-group-inset);
  font-weight: 600;
  line-height: 1.4;
}

.tt-nav-tab {
  --tt-tree-color: var(--tt-nav-tree-color);
  --tt-nav-tab-height: var(--tab-min-height, 30px);
  --tt-nav-tab-padding-block-start: 0px;
  --tt-nav-tab-padding-block-end: 0px;
  --tt-nav-tab-padding-inline-start: 7px;
  --tt-nav-tab-padding-inline-end: 7px;
  column-gap: var(--tt-nav-tab-column-gap, 0px);
  inline-size: 100%;
  min-block-size: var(--tt-nav-tab-height);
  padding-block: var(--tt-nav-tab-padding-block-start) var(--tt-nav-tab-padding-block-end);
  padding-inline: var(--tt-nav-tab-padding-inline-start) var(--tt-nav-tab-padding-inline-end);
  background: transparent;
  color: inherit;
  border: 0;
  font: inherit;
  line-height: 1.4;
  text-align: start;
  cursor: pointer;

  &:is(:hover, :focus-within, [data-active-branch]) {
    background: color-mix(in srgb, currentColor 10%, transparent);
  }

  > .tt-nav-favicon {
    width: 16px;
    height: 16px;
    flex: none;
    margin-inline: var(--tt-nav-icon-margin-start, 0px) var(--tt-nav-icon-margin-end, 8px);
    object-fit: contain;
    border-radius: 4px;
    corner-shape: round;
    fill: currentColor;
  }
}

.tt-nav-tab > .tt-nav-label {
  flex: 1;
  padding-block: max(0px, (var(--tt-nav-tab-height) - 1lh
    - var(--tt-nav-tab-padding-block-start) - var(--tt-nav-tab-padding-block-end)) / 2);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-nav-select {
  appearance: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  corner-shape: inherit;
}

.tt-nav-action {
  z-index: 2;
  display: grid;
  flex: none;
  place-items: center;
  pointer-events: none;

  > * {
    grid-area: 1 / 1;
  }
}

.tt-nav-action > .tt-nav-close {
  display: block;
  position: relative;
  margin-inline: 0;
  appearance: none;
  border: 0;
  box-sizing: border-box;
  cursor: pointer;
  opacity: 0;

  @media not (prefers-reduced-motion: reduce) {
    transition: scale 0.1s ease;
  }

  &::before,
  &::after {
    content: "";
    position: absolute;
    inset: 50% auto auto 50%;
    inline-size: var(--tt-nav-close-line, 15px);
    block-size: 1.5px;
    border-radius: 1px;
    background: currentColor;
    translate: -50% -50%;
    rotate: 45deg;

    @media not (prefers-reduced-motion: reduce) {
      transition: rotate 0.12s ease, width 0.12s ease;
    }
  }

  &::after {
    rotate: -45deg;
  }

  &:focus-visible:not(:hover) {
    outline: 2px solid AccentColor !important;
  }

  &:active {
    scale: 0.97;
  }
}

.tt-nav-tab:is(:hover, :focus-within) .tt-nav-action > .tt-nav-close {
  pointer-events: auto;
  opacity: 1;
}

.tt-nav-preview {
  position: fixed;
  z-index: 10001;
  width: max-content;
  max-inline-size: var(--tt-nav-preview-width);
}

/* 外层保留完整的鼠标响应区域，内层负责圆角与滚动。 */
.tt-nav-preview-scroll {
  box-sizing: border-box;
  max-block-size: var(--tt-nav-preview-height);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 5px 10px;
  border-radius: 12px;
  color-scheme: dark;
  background: #2b2b2e;
  color: #e2e2e2;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.23);
  font: menu;
  line-height: 1.33;
  overflow-wrap: anywhere;

  > ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    --tt-nav-preview-indent: min(14px, var(--tt-nav-preview-width) * 0.4 / var(--tt-nav-preview-max-depth));
    padding-block: 2px;
    padding-inline-start: calc(var(--tt-nav-preview-depth) * var(--tt-nav-preview-indent));
  }

  li[data-self]:has(+ li:not([data-self])) {
    padding-block-end: 5px;
    margin-block-end: 3px;
    border-block-end: 1px dashed rgb(255 255 255 / 0.16);
  }
}

.tt-nav-preview-title,
.tt-nav-preview-url {
  display: block;
  text-align: match-parent;
}

.tt-nav-preview-title {
  color: #fbfbfe;
  font-weight: var(--font-weight-heading, 600);
}

.tt-nav-preview-url {
  color: var(--text-color-deemphasized, color-mix(in srgb, currentColor 69%, transparent));
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tt-nav-label {
  min-inline-size: 0;
}

.tt-nav-group-name,
.tt-nav-group-detail {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tt-nav-group-name {
  flex-shrink: 0;
  box-sizing: border-box;
  max-inline-size: 100%;
  padding-inline: 7px;
  font-size: 12px;
  font-weight: 400;
  line-height: 19px;
  white-space: nowrap;
  corner-shape: round;
}

.tt-nav-group[data-kind="window"] > .tt-nav-group-name {
  background-color: light-dark(rgba(250, 173, 20, 0.14), #2b2111);
  color: #d48806;
  border-radius: 4px;
}

.tt-nav-group[data-kind="workspace"] > .tt-nav-group-name {
  background-color: light-dark(rgba(184, 146, 81, 0.14), #28231b);
  color: light-dark(#9c6c2e, #b89251);
  border-radius: 6px;
}

.tt-nav-group-detail {
  white-space: nowrap;
}

.tt-nav-empty {
  box-sizing: border-box;
  max-inline-size: 100%;
  margin: auto;
  padding: 10px 5px;
  text-align: center;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

:root:not([zen-sidebar-expanded="true"]) {
  & #tt-parent-navigator {
    --tt-nav-gutter: 4px;
    --tt-nav-group-inset: 3px;
    --tt-nav-indent: 6px;
    --tt-nav-branch-offset: -4px;
    --tt-nav-branch-width: ${NAV_COMPACT_ELBOW_WIDTH}px;
    --tt-nav-elbow-mask: ${makeTreeGuideElbowMask(NAV_COMPACT_ELBOW_WIDTH, NAV_ELBOW_HEIGHT)};
  }
}

@container tt-nav-item (width < 72px) {
  .tt-nav-scroll .tt-nav-tab {
    column-gap: 3px;
    padding-inline: min(3px, var(--tt-nav-tab-padding-inline-start))
      min(2px, var(--tt-nav-tab-padding-inline-end));

    > .tt-nav-favicon {
      margin-inline: 0;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  #tt-parent-navigator,
  #tt-parent-navigator[open],
  .tt-nav-tool,
  .tt-nav-material,
  #tt-parent-navigator[open] .tt-nav-material,
  .tt-nav-surface,
  #tt-parent-navigator[open] .tt-nav-surface,
  .tt-nav-lock,
  .tt-nav-lock-icon,
  .tt-nav-lock-shackle {
    transition: none;
  }
}

/* ------------------------------------------------------------ guide lines */

.tabbrowser-tab[tt-guides] {
  isolation: isolate;
  overflow-clip-margin: calc(var(--tt-depth, 0) * var(--tt-indent-step) + 4px);
}

.tabbrowser-tab[tt-guides] > .tab-stack {
  position: relative;
  z-index: 1;
}

.tt-guides {
  position: absolute;
  inset-block: 0;
  z-index: 0;
  pointer-events: none;
}

.tt-line {
  --tt-guide-accent: var(--tt-fixed-tree-color, var(--tt-tree-color));
  --_line-color: color-mix(in srgb, var(--tt-guide-color) 80%, var(--tt-guide-accent, var(--tt-guide-color)));
  position: absolute;
  inset-block: 0;
  overflow: hidden;
  pointer-events: none;

  &[lit] {
    --_line-color: color-mix(in srgb, var(--tt-guide-active-color) 75%, var(--tt-guide-accent, var(--tt-guide-active-color)));
    z-index: 1;
  }

  :root[tt-gray-guides] & {
    --tt-guide-accent: initial;
  }

  &[kind="full"] {
    width: 2px;
  }

  &[kind="stub"] {
    top: calc(100% - var(--tt-bg-bottom-inset, 0px) + 1px);
    width: 2px;
  }

  &[kind="elbow"] {
    bottom: auto;
    height: calc(50% + 1px);
  }
}

.tt-line-svg {
  position: absolute;
  inset-inline-start: 0;
  display: block;
  pointer-events: none;
}

.tt-line[kind="full"] > .tt-line-svg {
  inset-block: 0;
  height: 100%;
}

.tt-line[kind="stub"] > .tt-line-svg {
  inset-block-start: 0;
}

.tt-line[kind="elbow"] > .tt-line-svg {
  inset-block-end: 0;
}

.tt-line[kind="elbow"]:dir(rtl) > .tt-line-svg {
  scale: -1 1;
}

.tt-line-svg :is(path, line) {
  fill: none;
  stroke: var(--_line-color);
  stroke-width: 2;
}

.tt-line-svg path {
  stroke-linecap: round;
}

@media not (prefers-reduced-motion: reduce) {
  .tt-line-svg :is(path, line) {
    transition: stroke 0.2s ease;
  }
}

:root:not([zen-renaming-tab="true"]) #tabbrowser-tabs:not([movingtab]) {
  & .tabbrowser-tab[tt-guides]:active,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]):active,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]) > .tab-group-container:active {
    scale: none !important;
  }

  & .tabbrowser-tab[tt-guides]:active:not(:has(.tab-content > image:active)) > .tab-stack,
  & tab-group[split-view-group]:has(.tabbrowser-tab[tt-guides]):active > .tab-group-container > .tabbrowser-tab > .tab-stack {
    scale: var(--tt-press-scale);
    transform-origin: left center;
  }
}

@media not (prefers-reduced-motion: reduce) {
  .tabbrowser-tab[tt-guides] > .tab-stack,
  tab-group[split-view-group] > .tab-group-container > .tabbrowser-tab > .tab-stack {
    transition: scale 0.1s ease;
  }
}

:root:not([zen-sidebar-expanded="true"]) .tt-guides,
:root[tt-hide-guides] .tt-guides {
  display: none;
}

/* ----------------------------------------------------- twisty on favicon */

.tt-twisty {
  display: none;
  justify-self: start;
  align-self: center;
  margin-inline-start: var(--tt-twisty-inset, 0px);
  width: 16px;
  height: 16px;
  list-style-image: url("chrome://browser/skin/zen-icons/arrow-down.svg");
  -moz-context-properties: fill, fill-opacity;
  fill: currentColor;
  fill-opacity: 0.88;
  opacity: 0;
  scale: 0.72;
  rotate: 0deg;
  pointer-events: none;
}

:root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-twisty {
  display: flex;
}

.tabbrowser-tab[tt-twisty="closed"] .tt-twisty {
  rotate: -90deg;
}

.tabbrowser-tab[tt-twisty] .tab-icon-stack {
  position: relative;
}

:root[zen-sidebar-expanded="true"]:not([zen-renaming-tab]) .tabbrowser-tab[tt-twisty][tt-twisty-hover]:hover .tab-icon-stack {
  & > .tt-twisty {
    opacity: 1;
    scale: 1;
    fill-opacity: 1;
  }
  & > :not(.tt-twisty, .tt-status-dot, .tt-child-audio) {
    opacity: 0 !important;
  }
  & > :not(.tt-twisty, .tt-status-dot, .tt-child-audio, .tab-icon-image, .tab-throbber) {
    scale: 0.76;
  }
  /* SuperPins 可能覆盖休眠 favicon 的透明度，裁剪图标以保留黄色横条的定位锚点。 */
  & > .tab-icon-image[pending] {
    clip-path: inset(50%);
  }
  & > .tt-status-dot,
  & > .tt-child-audio {
    opacity: 0;
    scale: 0.65;
  }
}

@media not (prefers-reduced-motion: reduce) {
  :root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tab-icon-stack > * {
    transition:
      opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.18s cubic-bezier(0.22, 1, 0.36, 1),
      rotate 0.2s cubic-bezier(0.22, 1, 0.36, 1),
      fill-opacity 0.15s ease;
  }
  :root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-count {
    transition:
      opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1),
      scale 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

/* 折叠子标签数量胶囊角标（展开模式下位于关闭按钮处，悬停时与关闭按钮互斥切换） */
.tt-count {
  --tt-count-background: light-dark(rgb(0 0 0 / 0.065), #2a2a2c);
  display: none;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  height: 16.5px;
  min-width: 16.5px;
  padding: 0 5px;
  margin-inline: 4px 2px;
  box-sizing: border-box;
  border-radius: 9999px;
  corner-shape: round;
  background: var(--tt-count-background);
  color: light-dark(#57606a, rgb(255 255 255 / 0.58));
  border: none;
  box-shadow: none;
  font-size: 11px;
  font-weight: normal;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-align: center;
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
  opacity: 0;
  scale: 0.75;
}

.tabbrowser-tab[tt-twisty="closed"] .tt-count {
  display: inline-flex;
  opacity: 1;
  scale: 1;
  @starting-style {
    opacity: 0;
    scale: 0.75;
  }
}

.tt-nav-action > .tt-count {
  display: inline-flex;
  justify-self: end;
  opacity: 1;
  scale: 1;
}

.tt-nav-tab:is(:hover, :focus-within) .tt-count {
  opacity: 0;
}

:is(.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]), .tt-nav-tab[data-active-branch]) .tt-count {
  --tt-count-background: light-dark(rgb(0 0 0 / 0.08), #242424);
}

/* 展开侧栏悬停时显示原生关闭/重置按钮、隐藏数量角标；未悬停时保持关闭/重置按钮折叠避免并排 */
:root[zen-sidebar-expanded="true"][tt-hide-count] .tabbrowser-tab[tt-twisty] .tt-count,
:root[zen-sidebar-expanded="true"] #tabbrowser-tabs :is(
  .tabbrowser-tab[tt-twisty="closed"]:hover,
  tab-group[split-view-group]:hover > .tabbrowser-tab[tt-twisty="closed"]
) .tt-count {
  display: none;
}

:root[zen-sidebar-expanded="true"]:not([tt-hide-count]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty="closed"]:not(:hover):not(tab-group[split-view-group]:hover > .tabbrowser-tab) > .tab-stack > .tab-content > :is(.tab-close-button, .tab-reset-button) {
  visibility: collapse !important;
}

:root[zen-sidebar-expanded="true"]:not([tt-hide-count]) #tabbrowser-tabs .tabbrowser-tab[tt-twisty="closed"]:not(:hover) .tab-note-icon {
  margin-inline-end: var(--tab-note-icon-end-margin, 4px);
}

/* 紧凑窄侧栏模式无行尾按钮槽：悬浮于右下角保持可点击以展开/折叠子树 */
:root:not([zen-sidebar-expanded="true"]) :is(.tabbrowser-tab[tt-twisty="closed"], .tt-nav-tab) .tt-count {
  --tt-count-background: light-dark(#e9eaee, #242424);
  height: 12.25px;
  min-width: 12.25px;
  padding: 0 3.75px;
  margin: 0;
  font-size: 9px;
}

:root:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty="closed"] .tt-count {
  position: absolute;
  inset-inline-end: -1px;
  inset-block-end: -1px;
  z-index: 3;
  pointer-events: auto;
  cursor: pointer;
}

:root[tt-tint-count] .tt-count {
  background: color-mix(in srgb, var(--tt-count-background) 75%, var(--tt-fixed-tree-color, var(--tt-tree-color, ${TREE_COLORS[0]})));
  color: light-dark(#30343b, #f5f6f8);
}

/* 隐藏数字后，窄侧栏仍通过原位置的小箭头展开分支。 */
:root[tt-hide-count]:not([zen-sidebar-expanded="true"]) .tabbrowser-tab[tt-twisty="closed"] .tt-count {
  width: 14px;
  height: 14px;
  padding: 0;
  font-size: 0;

  &::before {
    content: "";
    width: 4px;
    height: 4px;
    border: solid currentColor;
    border-width: 1px 1px 0 0;
    rotate: 45deg;
  }
}

.tt-status-dot {
  display: none;
  position: absolute;
  inset-inline-start: calc(var(--tt-twisty-inset, 0px) + 11px);
  inset-block-start: -2px;
  width: 6px;
  height: 6px;
  box-sizing: border-box;
  border-radius: 9999px;
  corner-shape: round;
  background: #54ffbd;
  box-shadow:
    0 0 0 1.5px #1f1f24,
    0 1px 2.5px rgb(0 0 0 / 0.55);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  scale: 0.65;
}

:root[zen-sidebar-expanded="true"] .tabbrowser-tab[tt-twisty] .tt-status-dot,
.tabbrowser-tab[tt-twisty="closed"] .tt-status-dot {
  display: block;
}

${CHILD_ATTENTION_SELECTOR} .tt-status-dot {
  opacity: 1;
  scale: 1;
}

.tt-child-audio {
  display: none;
  position: absolute;
  inset-block-start: -7px;
  inset-inline-start: calc(var(--tt-twisty-inset, 0px) + 7px);
  width: var(--icon-size, 16px);
  height: var(--icon-size, 16px);
  box-sizing: border-box;
  padding: 2px;
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  scale: 0.65;
  --audio-overlay-extra-background: transparent;
  background-color: var(--lwt-accent-color);
  -moz-context-properties: fill;
  fill: currentColor;
  color-scheme: var(--tab-selected-color-scheme);
  border-radius: var(--border-radius-circle, 9999px);
  corner-shape: round;
  outline: var(--border-width, 1px) solid var(--button-border-color, transparent);
  outline-offset: calc(-1 * var(--border-width, 1px));
  background-image: image(var(--audio-overlay-extra-background)), image(var(--toolbox-background-color));
  color: var(--toolbox-text-color);
}

.tabbrowser-tab[tt-twisty="closed"]:is([tt-child-status~="sound"], [tt-child-status~="blocked"]) .tt-child-audio {
  display: block;
  opacity: 1;
  scale: 1;
  @starting-style {
    opacity: 0;
    scale: 0.65;
  }
}

.tabbrowser-tab[tt-twisty="closed"][tt-child-status~="blocked"] .tt-child-audio {
  list-style-image: url("chrome://browser/skin/zen-icons/tab-audio-blocked-small.svg");
}

.tabbrowser-tab[tt-twisty="closed"][tt-child-status~="sound"] .tt-child-audio {
  list-style-image: url("chrome://browser/skin/zen-icons/tab-audio-playing-small.svg");
}

/* CMI ZenUI 图标切换由 JS 读取 cmi-Switch-Icon-Package 后通过 :root[tt-cmi-zenui] 控制（data: Author Sheet 不使用 chrome-only 媒体查询） */
:root[tt-cmi-zenui] .tabbrowser-tab[tt-twisty="closed"][tt-child-status~="blocked"] .tt-child-audio {
  list-style-image: url("chrome://sine/content/context-menu-icons/CMI/ZenUI/tab-audio-blocked-small.svg");
}

:root[tt-cmi-zenui] .tabbrowser-tab[tt-twisty="closed"][tt-child-status~="sound"] .tt-child-audio {
  list-style-image: url("chrome://sine/content/context-menu-icons/CMI/ZenUI/tab-audio-playing-small.svg");
}

.tabbrowser-tab[tt-twisty="closed"]:-moz-window-inactive .tt-child-audio {
  background-image: image(var(--audio-overlay-extra-background)), image(var(--toolbox-background-color-inactive));
  color: var(--toolbox-text-color-inactive);
}

.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]) .tt-child-audio {
  background-image: image(var(--audio-overlay-extra-background)), image(var(--tab-background-color-selected)), image(var(--toolbox-background-color));
  color: var(--tab-text-color-selected);
}

.tabbrowser-tab[tt-twisty="closed"]:is([selected], [visuallyselected]):-moz-window-inactive .tt-child-audio {
  background-image:
    image(var(--audio-overlay-extra-background)), image(var(--tab-background-color-selected)), image(var(--toolbox-background-color-inactive));
  color: var(--tab-text-color-selected);
}

/* -------------------------------------------------- drop as child (drag) */

:root[tt-dropping-child] #zen-drag-indicator {
  opacity: 0 !important;
}

.tabbrowser-tab[tt-drop-target] .tab-background,
tab-group[split-view-group][tt-drop-target] .tab-background {
  outline: 1.5px solid color-mix(in srgb, currentColor 60%, transparent) !important;
  outline-offset: -1.5px;
  background-color: color-mix(in srgb, currentColor 12%, transparent) !important;
}

.tabbrowser-tab[tt-virtual-group][tt-virtual-fallback-icon] .tab-icon-image {
  -moz-context-properties: fill, fill-opacity, stroke !important;
  fill: currentColor !important;
  fill-opacity: 0.9 !important;
}

/* ------------------------------------------- context menu (CMI ZenUI style) */

/* 图标开关由 JS 读取 cmi-Switch-Icon-Package 后通过 [tt-menu-icons] 属性控制（data: Author Sheet 不使用 chrome-only 媒体查询） */
#tt-context-menu[tt-menu-icons] {
  --menu-image: ${MENU_ICON_SVGS.menu};
}

#tt-context-popup[tt-menu-icons] > menuitem {
  padding-inline-start: calc(
    var(--fp-contextmenu-menuitem-padding-inline, 10px)
    + var(--menuitem-padding-extra, 8px)
    + var(--fp-contextmenu-menuicon-margin-inline, 12px)
  ) !important;
  background-image: var(--menu-image) !important;
  background-size: var(--fp-contextmenu-menuitem-icon-size, 16px) !important;
  background-position: var(--zen-contextmenu-menuitem-padding-inline, var(--fp-contextmenu-menuitem-padding-inline, 6px)) center !important;
  background-repeat: no-repeat !important;
  -moz-context-properties: fill, fill-opacity !important;
  fill: currentColor !important;
}

#tt-context-toggle {
  --menu-image: ${MENU_ICON_SVGS.collapseTree};
}
#tt-context-toggle[tt-collapsed] {
  --menu-image: ${MENU_ICON_SVGS.expandTree};
}
#tt-context-closeTree {
  --menu-image: ${MENU_ICON_SVGS.closeTree};
}
#tt-context-closeChildren {
  --menu-image: ${MENU_ICON_SVGS.closeChildren};
}
#tt-context-nest {
  --menu-image: ${MENU_ICON_SVGS.nest};
}
#tt-context-moveOut {
  --menu-image: ${MENU_ICON_SVGS.moveOut};
}
#tt-context-detach {
  --menu-image: ${MENU_ICON_SVGS.detach};
}
#tt-context-collapseAll {
  --menu-image: ${MENU_ICON_SVGS.collapseAll};
}
#tt-context-expandAll {
  --menu-image: ${MENU_ICON_SVGS.expandAll};
}
`;

    const STYLE_URI = Services.io.newURI(
        `data:text/css;charset=utf-8,${encodeURIComponent(TREE_TABS_CSS)}`
    );

    const setAttr = (el, name, value) => {
        if (el.getAttribute(name) !== value) {
            el.setAttribute(name, value);
        }
    };

    const setDepthVar = (el, depth) => {
        const value = depth ? String(depth) : "";
        if (el.style.getPropertyValue("--tt-depth") !== value) {
            if (value) {
                el.style.setProperty("--tt-depth", value);
            } else {
                el.style.removeProperty("--tt-depth");
            }
        }
    };

    const isSidebarExpanded = () =>
        document.documentElement.getAttribute("zen-sidebar-expanded") === "true";


        return {
            ATTR,
            NODE_COMPUTED_ATTRS,
            STATUS_ATTRS,
            CHILD_ATTENTION_SELECTOR,
            tabNeedsAttention,
            STORE_KEY,
            SECTION_CLASS,
            TAB_DROP_TYPE,
            INDENT_PX,
            CHILD_DROP_ZONE,
            DROP_LVL_STEP_PX,
            HOVER_EXPAND_DELAY_MS,
            MAX_DEPTH_WALK,
            MAX_PERSISTENT_ANCESTORS,
            PREF_BRANCH,
            INCLUDE_PARENT_IN_COUNT,
            NAVIGATOR_ENABLED,
            PREF_MAX_DEPTH,
            DEFAULT_MAX_DEPTH,
            TREE_COLORS,
            getMaxTreeDepth,
            showNestedParentMarkers,
            getFixedTreeColor,
            isOptEnabled,
            TAB_EVENTS,
            i18n,
            UI_LABELS,
            VIRTUAL_GROUP_ICON,
            VIRTUAL_PAGE_FALLBACK_ICON,
            CHILD_PAGE_FALLBACK_ICON,
            escapeHtml,
            unwrapTabIcon,
            isDummyTabIcon,
            isTabStripSafeIcon,
            needsAsyncIconResolution,
            prettySourceHost,
            adaptSvgTextForImg,
            adaptSvgUriForImg,
            arrayBufferToBase64,
            VIRTUAL_PAGE_VERSION,
            getVirtualPageMarker,
            formatNoticeTooltip,
            makeVirtualGroupURI,
            treeGuideElbowPath,
            zenUiMenuIcon,
            TREE_TOOL_ICON_POINTS,
            MENU_ICON_SVGS,
            TREE_TABS_CSS,
            STYLE_URI,
            setAttr,
            setDepthVar,
            isSidebarExpanded,
        };
    };
})();
