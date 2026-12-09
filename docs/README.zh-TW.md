<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="分頁樹 Logo">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <strong>繁體中文（台灣）</strong> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>分頁樹</h1>

  <p><strong>將 Zen Browser 原生垂直分頁列升級為脈絡分明的樹狀分頁，支援自動上下層歸樹、側緣導覽面板、AI 智慧整理與 42 種語言母語級在地化</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="最新版本"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="開源授權"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-%E5%9E%82%E7%9B%B4%E5%88%86%E9%A0%81%E5%88%97-1f1d23?style=flat-square" alt="Zen Browser 平台"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-%E6%94%AF%E6%8F%B4%E7%86%B1%E5%8D%B8%E8%BC%89-3b82f6?style=flat-square" alt="Sine 模組支援"></a>
    <a href="#使用者指南"><img src="https://img.shields.io/badge/i18n-42%20%E7%A8%AE%E8%AA%9E%E8%A8%80-10b981?style=flat-square" alt="內建 42 種語言"></a>
  </p>

  <p>
    <a href="#介面與展示">介面與展示</a> ·
    <a href="#使用者指南">使用者指南</a> ·
    <a href="#開發者指南">開發者指南</a> ·
    <a href="#贊助支持">贊助支持</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">問題回報</a>
  </p>
</div>

分頁樹（AI Tabs Tree）專為 Zen Browser 垂直側邊欄打造，讓從目前頁面或 Glance 預覽點開的連結自動縮排成為下層子分頁，並透過圓角樹引導線、分支指示條與膠囊計數角標清楚呈現階層脈絡；游標貼近側欄外緣即可喚出導覽面板並懸停預覽完整下層結構。內建 AI 可依主題自動歸類建立帶配色的虛擬分支，在內容變動超過 30% 時自動更新名稱，並優先依最新建立時間與最多造訪次數排序；結合關閉分頁多代回溯還原、分割畫面同步、右下角氣泡防呆提醒與零殘留熱卸載，讓大量分頁始終井然有序。

# 介面與展示

[![分頁樹導覽面板與下層懸停預覽](../.demo/output/preview.png)](../.demo/output/preview.png)

### 🎬 完整操作展示影片（4K 60fps · 含擬真操作音效）

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/ffee630f-b43b-4ecd-b338-3a0863e50b77

<!-- tabs-tree-demo-video:end -->

# 贊助支持

如果分頁樹與 AI 智慧整理為您節省了研究資料與管理大量網頁的時間，歡迎透過下方 QR Code 贊助支持作者：

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="微信支付贊助 QR Code">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="支付寶贊助 QR Code">
</p>

# 使用者指南

## 1. 安裝與啟用

1. 依照 [Sine 安裝指南](https://github.com/CosmoCreeper/Sine) 在 Zen Browser 安裝 Sine 模組管理器。
2. 前往 **設定 → Sine Mods**：於 Sine Store 搜尋 **AI Tabs Tree** 點擊安裝，或開啟 `sine.allow-unsafe-js` 後輸入 `realSilasYang/AI-Tabs-Tree` 安裝（僅下載 `< 1 MB` 精簡執行檔）。
3. 安裝後立即生效無需重啟；點擊導覽面板頂端的 **分頁樹** 標題即可開啟獨立設定頁。

## 2. 常用快捷鍵

| 按鍵 | 作用範圍 | 操作 |
| --- | --- | --- |
| `Alt+Shift+→` | 目前分頁 | 歸入上方同層分頁成為子分頁 |
| `Alt+Shift+←` | 目前分頁 | 將目前分支向上提升一層 |
| `Alt+Shift+↑` | 樹內分頁 | 聚焦並切換至直接上層分支 |
| `Alt+Shift+↓` | 分支分頁 | 切換目前分支摺疊／展開 |
| `Alt+↑` / `Alt+↓` | 全域視窗 | 返回上一個／前往下一個造訪過的分頁（右鍵或下拉按鈕可檢視歷史清單） |
| `Alt+A` | 全域視窗 | 喚出或收起分頁樹導覽面板 |

## 3. 核心功能重點

- **自動歸樹與拖曳選層**：點開連結自動歸入下層（預設上限 4 層，可改為不限或 `2 / 4 / 6 / 8` 層）。拖曳至目標列中央（`25%–75%`）可歸入分支，拖至間隙並左右微移（每 `14px` 一層）可指定插入深度；誤將上層分支拖進自身子分頁時會自動攔截並於網頁右下角溫和提醒。
- **側緣導覽、懸停預覽與排列分頁**：游標移至側欄外緣即浮現導覽面板，懸停即可單行預覽完整下層結構；支援常駐鎖定，以及依建立時間、最近造訪或造訪次數檢視並執行「保留分頁樹結構／解散分頁樹」重排。
- **虛擬分支與 AI 智慧整理**：從同一常駐（Essentials）或釘選分頁連續開啟第 2 個一般分頁時自動建立不休眠的虛擬分支卡片；點擊 **✨ AI 智慧整理** 可一鍵依主題歸類命名（優先將最新開啟與最常造訪的分支排在前面，支援混合排列或分區置頂），並在組內分頁變動超過 **30%** 時自動重新命名。
- **多代還原與零殘留卸載**：持久化多代祖先鏈，`Ctrl+Shift+T` 復原關閉分頁時即使原父分頁已關閉也能自動接回最近存活的上層分支；支援側欄捲動位置記憶與 Sine 熱卸載徹底清理。

# 開發者指南

主入口 `JS/Tabs_Tree.uc.js` 透過 `Services.scriptloader` 按需載入 `JS/tabs_tree/` 下的 12 個子模組，並以 `windowUtils.loadSheet` 動態註冊 `AUTHOR_SHEET` 樣式表以支援無重啟熱卸載。完整架構、即時同步工具（`scripts/sync_runtime.py`）與雙語 4K 渲染流程請見根目錄 `README.md`、`AGENTS.md` 與 `.demo/README.md`。授權條款：[MIT License](../LICENSE)。

# Star 歷史趨勢

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star 歷史趨勢圖">
    </picture>
  </a>
</div>
