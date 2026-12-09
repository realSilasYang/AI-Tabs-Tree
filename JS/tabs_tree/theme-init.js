/**
 * 零闪烁主题初始化：在首屏 CSS 绘制前同步从 Firefox/Zen 首选项（兼容 chrome:// 无源环境）读取主题偏好（auto | dark | light），
 * 同步写入根节点类名、内联底色与宿主 <xul:browser> 背景色，彻底消除首次加载及刷新时的白屏/顶栏闪白（0 FOUC）。
 */
(() => {
    "use strict";
    try {
        let rawMode = "";
        let topWin = null;
        try {
            topWin = window.browsingContext?.topChromeWindow || window.opener || null;
        } catch (_) {}

        let svc = null;
        try {
            if (typeof Services !== "undefined" && Services?.prefs) svc = Services;
        } catch (_) {}
        if (!svc && topWin?.Services?.prefs) svc = topWin.Services;
        if (!svc) {
            try {
                const mod = ChromeUtils?.importESModule?.("resource://gre/modules/Services.sys.mjs");
                svc = mod?.Services || (mod?.prefs ? mod : null);
            } catch (_) {}
        }

        if (svc?.prefs) {
            try {
                rawMode = String(svc.prefs.getStringPref("sine.tabs-tree.themeType", "") || "").trim().toLowerCase();
            } catch (_) {}
        }
        if (!rawMode) {
            try {
                rawMode = String(window.localStorage?.getItem?.("tt_themeType") || "").trim().toLowerCase();
            } catch (_) {}
        }

        const stored = rawMode === "dark" || rawMode === "light" ? rawMode : "auto";
        let prefersDark = false;
        try {
            prefersDark = Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
        } catch (_) {}
        if (!prefersDark && stored === "auto" && topWin) {
            try {
                prefersDark = Boolean(topWin.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
            } catch (_) {}
        }

        const isDark = stored === "dark" || (stored !== "light" && prefersDark);
        const bgHex = isDark ? "#2a2a2a" : "#f5f5f5";
        const root = document.documentElement;
        if (root) {
            root.classList.toggle("dark", isDark);
            root.classList.toggle("light", !isDark);
            if (root.style) {
                root.style.colorScheme = isDark ? "dark" : "light";
                root.style.backgroundColor = bgHex;
            }
        }
        try {
            const embedder = window.browsingContext?.embedderElement;
            if (embedder?.style) {
                embedder.style.backgroundColor = bgHex;
            }
        } catch (_) {}
    } catch (_) {}
})();
