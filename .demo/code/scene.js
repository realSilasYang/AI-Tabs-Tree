"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const zenIcons = "chrome://browser/skin/zen-icons/";

// The navigator snaps its edge to device pixels. In the recording those are the canvas pixels.
Object.defineProperty(window, "devicePixelRatio", { value: demoScale });

function chromeButton(id, source = profileChrome.icons[id]) {
    const button = document.createElement("span");
    button.className = "toolbar-button";
    button.id = id;
    const icon = document.createElement("span");
    icon.className = "toolbar-icon";
    if (source.startsWith("chrome:") || id === "reopen-tabs_yxl_com-browser-action") {
        icon.style.maskImage = `url("${source}")`;
        icon.classList.add("native-icon");
    } else {
        const image = document.createElement("img");
        image.src = source;
        image.alt = "";
        icon.append(image);
    }
    button.append(icon);
    return button;
}

$("#zen-sidebar-top-buttons").append(...profileChrome.top.map(id => chromeButton(id)));
const navBar = $("#nav-bar");
for (const id of [...profileChrome.nav, "nav-bar-overflow-button", "PanelUI-menu-button"]) {
    if (id.startsWith("customizableui-special-spring")) {
        const spring = document.createElement("span");
        spring.className = "toolbar-spring";
        navBar.append(spring);
    } else {
        navBar.append(chromeButton(id));
    }
}
$("#page-action-buttons").append(chromeButton("copy-url"), chromeButton("zen-site-data-icon-button"));
const switcher = document.createElement("span");
switcher.id = "zen-workspaces-button";
for (const emoji of profileChrome.spaces) {
    const item = document.createElement("span");
    item.textContent = emoji;
    switcher.append(item);
}
$("#zen-sidebar-foot-buttons").append(...profileChrome.foot.map(id =>
    id === switcher.id ? switcher : chromeButton(id)
));
$("#PersonalToolbar").hidden = !profileChrome.bookmarksVisible;
for (const title of profileChrome.folders) {
    const folder = document.createElement("span");
    folder.className = "bookmark-item";
    folder.textContent = title;
    $("#PlacesToolbarItems").append(folder);
}
document.documentElement.style.setProperty("--workspace-grain", profileChrome.grain);

const pref = new Map([["sine.tabs-tree.tintCollapsedCount", true]]);
const services = {
    io: Services.io,
    locale: { appLocaleAsBCP47: "zh-CN" },
    wm: { getEnumerator: () => [window] },
    prefs: {
        getBoolPref: (key, fallback) => pref.get(key) ?? fallback,
        getStringPref: (key, fallback) => pref.get(key) ?? fallback,
        getIntPref: (key, fallback) => pref.get(key) ?? fallback,
    },
};
const tabStrip = $("#tabbrowser-tabs");
window.gBrowser = {
    tabContainer: tabStrip,
    isTab: el => el?.matches(".tabbrowser-tab"),
    isTabGroup: () => false,
    moveTabsAfter(nodes, target) {
        for (const node of [...nodes].reverse()) target.after(node);
    },
    selectedBrowser: $("#page"),
    selectedTab: null,
};
const load = (file, deps) => {
    Services.scriptloader.loadSubScriptWithOptions("chrome://ttmod/content/" + file, {target: window});
    const result = window.__tabsTreeModFactory(deps);
    delete window.__tabsTreeModFactory;
    return result;
};
const i18n = load("i18n.js", { Services: services });
const C = load("constants.js", { SCRIPT_NAME: "Tabs_Tree", Services: services, document, i18n });
window.windowUtils.loadSheet(C.STYLE_URI, window.windowUtils.AUTHOR_SHEET);
const deps = { C, Services: services, document, window, gBrowser };
const Tree = load("tree.js", deps);
const Renderer = load("renderer.js", deps);
const createNavigator = load("navigator.js", deps);
const { createNoticeToast } = load("ui.js", deps);
const tree = new Tree();
const renderer = new Renderer(tree);
const noticeToast = createNoticeToast();

const sample = [
    ["reading", "网页性能笔记", "web.dev", "W", "#2c539c", null],
    ["vitals", "核心网页指标", "web.dev", "V", "#3264aa", "reading"],
    ["inp", "交互延迟与 INP", "web.dev", "I", "#315b8a", "vitals"],
    ["timing", "Performance API · MDN", "developer.mozilla.org", "M", "#422e75", "reading"],
    ["css", "CSS 布局参考", "developer.mozilla.org", "M", "#5e4785", null],
    ["grid", "网格布局指南", "developer.mozilla.org", "G", "#7854a0", "css"],
    ["anchor", "CSS 锚点定位", "developer.mozilla.org", "A", "#375e80", "css"],
    ["docs", "设计资料", "notes.example", "D", "#81573c", null],
    ["type", "界面字体与排版", "notes.example", "T", "#72524a", "docs"],
    ["draft", "无障碍检查清单", "notes.example", "✓", "#386655", null],
    ["tools", "浏览器工具", "notes.example", "B", "#4a543b", null, 2],
    ["inspect", "检查布局与样式", "notes.example", "L", "#426367", "tools", 2],
    ["selector", "CSS 选择器索引", "developer.mozilla.org", "S", "#765494", null],
    ["cascade", "层叠与优先级", "developer.mozilla.org", "C", "#5e477f", null],
];
const placeholderLayouts = { inp: "stack", tools: "cards", css: "cards", selector: "stack" };
const virtualSource = "ChatGPT";
const entries = new Map(sample.map(entry => [entry[0], entry]));
const tabs = new Map();
const workspaces = [1, 2].map(index => {
    const section = document.createElement("div");
    section.className = C.SECTION_CLASS;
    section.setAttribute("zen-workspace-id", index);
    $("#zen-tabs-wrapper").append(section);
    return section;
});
const tabIcons = {
    reading: "github", vitals: "zen-browser.app", inp: "zen-browser.app", docs: "github",
    tools: "zen-browser.app", inspect: "developer.mozilla.org", virtual: "developer.mozilla.org",
};

function addTab(entry, before = null) {
    const [id, label, host, , , parent, workspace = 1] = entry;
    const tab = document.createElement("div");
    tab.id = id;
    tab.className = "tabbrowser-tab";
    tab.label = label;
    tab.closing = false;
    tab.pinned = false;
    tab.selected = false;
    tab.linkedBrowser = { currentURI: Services.io.newURI("https://" + host) };
    tab.innerHTML = '<div class="tab-stack"><div class="tab-background"></div><div class="tab-content"><div class="tab-icon-stack"><img class="tab-icon-image" fadein="true"></div><div class="tab-label-container"><span class="tab-label tab-text"></span></div><button class="tab-close-button"></button></div></div>';
    tab.iconImage = $(".tab-icon-image", tab);
    tab.iconImage.src = new URL(profileChrome.favicons[tabIcons[id] ?? host] ?? profileChrome.favicons.globe, document.baseURI).href;
    $(".tab-label", tab).textContent = label;
    const section = workspaces[workspace - 1];
    section.insertBefore(tab, before);
    if (parent) tree.setParent(tab, tabs.get(parent));
    tabs.set(id, tab);
    return tab;
}
for (const entry of sample) {
    if (!["inp", "selector", "cascade"].includes(entry[0])) addTab(entry);
}
tree.setCollapsedAttr(tabs.get("css"), true);
tree.setCollapsedAttr(tabs.get("docs"), true);
for (const [index, source] of profileChrome.essentials.entries()) {
    const slot = document.createElement("div");
    slot.className = "tabbrowser-tab";
    slot.setAttribute("zen-essential", "true");
    if (index === profileChrome.essentials.length - 1) slot.id = "virtual-source-essential";
    const icon = document.createElement("img");
    icon.src = source;
    icon.className = "tab-icon-image";
    icon.alt = "";
    slot.append(icon);
    if (index === 3) {
        const badge = document.createElement("span");
        badge.className = "essential-media";
        slot.append(badge);
    }
    $("#essentials-grid").append(slot);
}

let workspaceIndex = 1;
window.gZenWorkspaces = {
    getWorkspaceFromId: id => ({ name: id === "1" ? "阅读工作区" : "工具工作区" }),
    get activeWorkspaceIndicator() { return null; },
    get activeScrollbox() { return $("#zen-tabs-wrapper"); },
};
let navigatorPanel;
function render(animate = false) {
    document.documentElement.getBoundingClientRect();
    renderer.render(gBrowser.selectedTab, { animate });
    navigatorPanel?.refreshSelection();
    navigatorPanel?.refreshBulkState();
    navigatorPanel?.refreshCounts();
}

function select(id) {
    const [, label, host, , color, , sectionIndex = 1] = entries.get(id);
    const placeholder = $(".page-placeholder");
    placeholder.hidden = id === "virtual";
    placeholder.dataset.layout = placeholderLayouts[id] ?? "default";
    placeholder.style.setProperty("--accent", `color-mix(in srgb, ${color} 32%, #29282e)`);
    $(".virtual")?.remove();
    workspaceIndex = sectionIndex;
    gBrowser.selectedTab?.removeAttribute("selected");
    if (gBrowser.selectedTab) gBrowser.selectedTab.selected = false;
    const tab = tabs.get(id);
    gBrowser.selectedTab = tab;
    tab.selected = true;
    tab.setAttribute("selected", "true");
    workspaces.forEach((section, index) => {
        section.hidden = index + 1 !== workspaceIndex;
    });
    [...switcher.children].forEach((item, index) => item.toggleAttribute("selected", index + 1 === workspaceIndex));
    $("#address").textContent = id === "virtual" ? "新建标签页" : host;
    if (id === "virtual") {
        const page = document.createElement("div");
        page.className = "virtual";
        const uri = C.makeVirtualGroupURI(label, virtualSource, tab.iconImage.src, ["selector", "cascade"].map((childId, index) => ({
            key: childId, title: tabs.get(childId).label, icon: tabs.get(childId).iconImage.src,
            depth: 0, hasNextSibling: index === 0,
        })));
        const markup = new DOMParser().parseFromString(decodeURIComponent(uri.split(",")[1]), "text/html");
        const shadow = page.attachShadow({mode: "open"});
        const style = document.createElement("style");
        style.textContent = $("style", markup).textContent
            .replace(":root{", ":host{")
            .replace("body{", ".virtual-body{")
            .replace("min-height:100vh", "min-height:100%")
            .replaceAll("100vw", "100%");
        const body = document.createElement("div");
        body.className = "virtual-body";
        body.append(...markup.body.childNodes);
        shadow.append(style, body);
        $("#page").append(page);
    }
    render();
}

window.gTabsTree = {
    tree,
    focusTab: tab => select(tab.id),
    setAllCollapsed(value) {
        for (const tab of tree.allNodes()) {
            if (tab.hasAttribute(C.ATTR.hasChildren)) tree.setCollapsedAttr(tab, value);
        }
        render(true);
    },
};
select("vitals");
navigatorPanel = createNavigator();
const panel = $("#tt-parent-navigator");
const preview = $(".tt-nav-preview");

function setCollapsed(id, collapsed) {
    tree.setCollapsedAttr(tabs.get(id), collapsed);
    render(true);
}

function openTab(id, before = null) {
    const tab = addTab(entries.get(id), before);
    select(id);
    // Match Zen's vertical tab open effect after the tree has placed the row.
    const height = tab.getBoundingClientRect().height;
    const rows = [...tab.parentElement.children];
    const hasFollowingTab = rows.slice(rows.indexOf(tab) + 1).some(row => row.getClientRects().length);
    tab.animate(
        [
            { opacity: 0, transform: "scale(0.95)", marginBottom: hasFollowingTab ? `-${height}px` : "0px" },
            { opacity: 1, transform: "scale(1)", marginBottom: "0px" },
        ],
        { duration: 120, easing: "ease-out", fill: "backwards" },
    );
}

function virtualGroup() {
    const entry = ["virtual", `来自：${virtualSource}`, "notes.example", "M", "#5d4a87", null];
    entries.set(entry[0], entry);
    const tab = addTab(entry);
    tab.iconImage.src = $("#virtual-source-essential img").src;
    const section = workspaces[0];
    section.insertBefore(tab, tabs.get("selector"));
    const children = [tabs.get("selector"), addTab(entries.get("cascade"))];
    tree.moveNodesAfter(children, tab);
    children.forEach(child => tree.setParent(child, tab));
    tree.setCollapsedAttr(tab, false);
    select("virtual");
}

function settings() {
    document.body.classList.remove("has-toast");
    noticeToast.destroy();
    const section = document.createElement("div");
    section.className = "sineItem";
    section.setAttribute("mod-id", "tabs-tree");
    section.innerHTML = '<div class="sineItemPreferenceDialog"><div class="sineItemPreferenceDialogTopBar"><h3 class="sineItemTitle">标签页树 (v1.2.0)</h3></div><div class="sineItemPreferenceDialogContent"></div></div>';
    const close = document.createElement("button");
    close.type = "button";
    close.className = "settings-close";
    $(".sineItemPreferenceDialogTopBar", section).append(close);
    const content = $(".sineItemPreferenceDialogContent", section);
    for (const preference of demoPrefs) {
        const row = document.createElement(preference.type === "separator" ? "div" : "hbox");
        row.id = preference.id || preference.property.replaceAll(".", "-");
        if (preference.type === "separator") {
            row.innerHTML = '<hr><span class="separator-label"></span>';
        } else {
            row.innerHTML = '<span class="sineItemPreferenceLabel"></span>';
            const value = pref.get(preference.property) ?? preference.defaultValue;
            if (preference.type === "checkbox") {
                row.className = "sineItemPreferenceCheckbox";
                const field = document.createElement("checkbox");
                const input = document.createElement("input");
                input.type = "checkbox";
                input.checked = value;
                row.toggleAttribute("checked", input.checked);
                field.append(input);
                row.append(field);
            } else {
                const field = document.createElement("menulist");
                field.textContent = preference.options.find(option => option.value === value)?.label;
                row.append(field);
            }
        }
        content.append(row);
    }
    $("#page").append(section);
    const virtualPage = $(".virtual");
    if (virtualPage) virtualPage.hidden = true;
    $("#address").textContent = "about:preferences#sineMods";
    i18n.applyToSettingsDoc(document);
    $("#caption").hidden = true;
}

let locked = false;
let activeHover = null;
let nativeHover = null;
function point(target) {
    if (Array.isArray(target)) return target;
    const rect = $(target).getBoundingClientRect();
    return [rect.x + rect.width * .5, rect.y + rect.height * .5];
}
function navRow(id) {
    return [...panel.querySelectorAll(".tt-nav-tab")].find(row => $(".tt-nav-select", row).getAttribute("aria-label") === tabs.get(id).label);
}
const cursor = $("#pointer");
cursor.style.width = demoCursor.width + "px";
cursor.style.height = demoCursor.height + "px";
const ring = $("#click-ring");
let cursorLocation = [640, 495];
let move = null;
let clickedAt = -Infinity;
let clickLocation = cursorLocation;
let at = 0;
function hoverAt(x, y) {
    const hit = document.elementFromPoint(x, y) || document.body;
    const row = hit.closest(".tt-nav-tab");
    if (row !== activeHover) {
        if (activeHover) InspectorUtils.removePseudoClassLock(activeHover, ":hover");
        if (row) InspectorUtils.addPseudoClassLock(row, ":hover");
        activeHover = row;
    }
    const nativeRow = hit.closest(".tabbrowser-tab");
    if (nativeRow !== nativeHover) {
        if (nativeHover) {
            InspectorUtils.removePseudoClassLock(nativeHover, ":hover");
            nativeHover.removeAttribute("tt-twisty-hover");
        }
        if (nativeRow) InspectorUtils.addPseudoClassLock(nativeRow, ":hover");
        nativeHover = nativeRow;
    }
    if (nativeRow) nativeRow.toggleAttribute("tt-twisty-hover", !!hit.closest(".tab-icon-stack"));
    navigatorPanel.move({ target: hit, clientX: x, clientY: y, buttons: 0 });
}
function glide(duration, target, track = true) {
    move = { start: at, end: at + duration, from: [...cursorLocation], to: point(typeof target === "function" ? target() : target), track };
}
function click(action) {
    clickedAt = at;
    clickLocation = [...cursorLocation];
    action();
}
function showCaption(title, body) {
    $("#caption-title").textContent = title;
    $("#caption-detail").textContent = body;
}
function targetRow(id) {
    const rect = navRow(id).getBoundingClientRect();
    return [rect.left + rect.width * .56, rect.top + rect.height * .5];
}
function previewTarget() {
    const rect = preview.getBoundingClientRect();
    return [rect.left + Math.min(96, rect.width / 2), cursorLocation[1]];
}
function button(selector) {
    return () => $(selector).click();
}
const steps = [
    [0, () => showCaption("Tabs Tree · 标签页树", "Zen 垂直标签栏中的父子层级、折叠与跨工作区导航。")],
    [2.2, () => showCaption("打开链接，自动嵌套", "从父页打开的标签进入对应分支，层级由引导线标出。")],
    [2.5, () => glide(.7, "#placeholder-link")],
    [3.3, () => click(() => openTab("inp", tabs.get("timing")))],
    [6.3, () => showCaption("折叠分支", "点击父标签图标处的箭头。折叠后，角标显示分支内的标签页总数。")],
    [6.6, () => glide(.65, "#reading .tab-icon-image")],
    [7.4, () => click(() => {
        select("reading");
        setCollapsed("reading", true);
    })],
    [8.25, () => glide(.5, [320, 310])],
    [10.4, () => showCaption("左缘打开导航面板", "面板列出各窗口、各工作区的父标签页，并显示整棵分支的数量。")],
    [10.7, () => glide(.75, [0.4, $("#zen-essentials").getBoundingClientRect().bottom + 55])],
    [14.1, () => showCaption("悬停预览子孙标签", "标题和站点按层级缩进。移入预览时，面板保持打开。")],
    [14.35, () => glide(.6, () => targetRow("reading"))],
    [16.05, () => glide(.65, previewTarget)],
    [18.65, () => glide(.55, [777, 173])],
    [19.0, () => showCaption("移出后自动收起", "预览和导航面板一起消失。")],
    [21.1, () => showCaption("锁定与批量展开", "锁定后移开鼠标，面板仍保持打开。顶栏按钮控制当前窗口的标签树。")],
    [21.35, () => glide(.58, [0.4, $("#zen-essentials").getBoundingClientRect().bottom + 55])],
    [22.65, () => glide(.65, ".tt-nav-lock")],
    [23.4, () => click(button(".tt-nav-lock"))],
    [24.1, () => glide(.4, '.tt-nav-tool[data-action="collapse"]')],
    [24.63, () => click(button('.tt-nav-tool[data-action="collapse"]'))],
    [25.45, () => glide(.4, '.tt-nav-tool[data-action="expand"]')],
    [26.0, () => click(button('.tt-nav-tool[data-action="expand"]'))],
    [28.2, () => showCaption("切换工作区", "点击另一个工作区的父标签页，即可跳到对应工作区。")],
    [28.4, () => glide(.68, () => targetRow("tools"))],
    [29.2, () => click(() => $(".tt-nav-select", navRow("tools")).click())],
    [30.5, () => glide(.52, () => targetRow("css"))],
    [31.1, () => click(() => $(".tt-nav-select", navRow("css")).click())],
    [32.4, () => showCaption("虚拟分组", "从同一个固定标签页或 Essentials 连续打开页面时，可以自动归到一个分组。")],
    [32.6, () => glide(.55, ".tt-nav-lock")],
    [33.2, () => click(button(".tt-nav-lock"))],
    [33.5, () => glide(.52, "#virtual-source-essential")],
    [34.12, () => click(() => openTab("selector"))],
    [34.78, () => click(virtualGroup)],
    [37.0, () => {
        showCaption("拦截非法拖拽并提示", "将父标签页拖入自身子标签等无效操作会被直接拒绝，并在网页右下角提示。");
        select("reading");
    }],
    [37.25, () => glide(.55, "#reading .tab-label")],
    [37.9, () => glide(.65, "#vitals .tab-label")],
    [38.65, () => click(() => {
        document.body.classList.add("has-toast");
        noticeToast.show(i18n.strings.notices.selfDescendant, { icon: "cancel", duration: 0 });
    })],
    [41.35, () => {
        document.body.classList.remove("has-toast");
        noticeToast.hide();
    }],
    [41.65, () => noticeToast.destroy()],
    [41.8, () => showCaption("从面板直达设置", "点击「标签树」，打开模组设置，调整层级、导航面板和配色。")],
    [42.05, () => glide(.7, [0.4, $("#zen-essentials").getBoundingClientRect().bottom + 55])],
    [43.3, () => glide(.56, ".tt-nav-title-button")],
    [43.95, () => click(() => {
        hoverAt(700, 100);
        settings();
    })],
    [44.35, () => glide(.44, [388, 251], false)],
];
let next = 0;
const timedAnimations = new WeakMap();
function seek(frame) {
    at = frame / 60;
    while (next < steps.length && steps[next][0] <= at) {
        steps[next][1]();
        next += 1;
    }
    if (move) {
        const fraction = Math.min(1, Math.max(0, (at - move.start) / (move.end - move.start)));
        const eased = fraction * fraction * (3 - 2 * fraction);
        cursorLocation = move.from.map((start, index) => start + (move.to[index] - start) * eased);
        if (move.track) hoverAt(...cursorLocation);
        if (fraction === 1) move = null;
    }
    cursor.style.translate = cursorLocation.map((value, index) => value - demoCursor.hotspot[index] + "px").join(" ");
    const clickAge = at - clickedAt;
    ring.hidden = clickAge >= .33;
    if (!ring.hidden) {
        const progress = clickAge / .33;
        ring.style.translate = clickLocation.map(value => value - 12 + "px").join(" ");
        ring.style.scale = .55 + progress * 1.2;
        ring.style.opacity = (1 - progress) * .85;
    }
    document.documentElement.getBoundingClientRect();
    const toastRoot = document.getElementById("tt-toast")?.openOrClosedShadowRoot;
    const animations = [
        ...document.getAnimations(),
        ...(toastRoot?.getAnimations?.() ?? []),
    ];
    for (const animation of animations) {
        if (frame === 0) {
            animation.finish();
            continue;
        }
        if (!timedAnimations.has(animation)) {
            timedAnimations.set(animation, at);
            animation.pause();
        }
        animation.currentTime = (at - timedAnimations.get(animation)) * 1000 + .01;
    }
}
window.ttDemo = {
    seek,
    inspect: () => {
        const inp = tabs.get("inp");
        const nestedTabOpacity = inp ? Number(getComputedStyle(inp).opacity) : 0;
        const collapsedCounts = [...tabStrip.querySelectorAll('[tt-twisty="closed"] .tt-count')]
            .filter(badge => badge.getClientRects().length && Number(getComputedStyle(badge).opacity) === 1)
            .map(badge => badge.textContent);
        const toastHost = document.getElementById("tt-toast");
        const toastRoot = toastHost?.openOrClosedShadowRoot ?? null;
        const toastBox = toastRoot?.querySelector("div") ?? null;
        const toastVisible = !!toastHost?.isConnected && Number(getComputedStyle(toastBox).opacity) > 0.5;
        return {
            page: gBrowser.selectedTab?.id,
            panel: panel.hasAttribute("open"),
            opacity: getComputedStyle(panel).opacity,
            preview: !preview.hidden,
            locked: panel.hasAttribute("locked"),
            rowCount: panel.querySelectorAll(".tt-nav-tab").length,
            settings: !!$(".sineItem"),
            tintedCountChecked: !!$("#sine-tabs-tree-tintCollapsedCount input")?.checked,
            markerScopeVisible: !!$("#sine-tabs-tree-parentMarkerScope")?.getClientRects().length,
            settingsCloseVisible: !!$(".settings-close")?.getClientRects().length,
            hiddenChildren: tree.allNodes().filter(tab => tab.hasAttribute(C.ATTR.hidden)).map(tab => tab.id),
            collapsedCounts,
            openingNestedTab: nestedTabOpacity > 0 && nestedTabOpacity < 1,
            toastVisible,
            toastText: toastRoot?.querySelector(".text")?.textContent || "",
        };
    },
};

