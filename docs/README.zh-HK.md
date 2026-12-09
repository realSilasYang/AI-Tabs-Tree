<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="分頁樹 Logo">

  <p><a href="../README.md">简体中文</a> · <strong>繁體中文（香港）</strong> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>分頁樹</h1>

  <p><strong>將 Zen Browser 原生垂直分頁列升級為脈絡分明的樹狀分頁，支援自動上下級歸樹、側緣導覽面板、AI 智能整理與 42 種語言母語級本地化</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="最新版本"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="開源授權"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-%E5%9E%82%E7%9B%B4%E5%88%86%E9%A0%81%E5%88%97-1f1d23?style=flat-square" alt="Zen Browser 平台"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-%E6%94%AF%E6%8F%B4%E7%86%B1%E5%8D%B8%E8%BC%89-3b82f6?style=flat-square" alt="Sine 模組支援"></a>
    <a href="#用戶指南"><img src="https://img.shields.io/badge/i18n-42%20%E7%A8%AE%E8%AA%9E%E8%A8%80-10b981?style=flat-square" alt="42 種語言內置"></a>
  </p>

  <p>
    <a href="#介面與演示">介面與演示</a> ·
    <a href="#用戶指南">用戶指南</a> ·
    <a href="#開發者指南">開發者指南</a> ·
    <a href="#打賞支持">打賞支持</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">問題回報</a>
  </p>
</div>

分頁樹（AI Tabs Tree）專為 Zen Browser 垂直側邊欄而設，讓從當前頁面或 Glance 預覽開啟的連結自動縮排歸入下級，並以圓角樹引導線、分支指示條及膠囊計數角標清楚呈現結構；滑鼠貼近側欄外緣即可呼出導覽面板並懸停預覽完整下級分頁。內置 AI 可按網頁主題自動歸類建立帶配色的虛擬分支，在內容變動超過 30% 時自動更新名稱，並優先按最新建立時間及最高瀏覽次數排序；配合關閉分頁多代回溯恢復、分割畫面同步、右下角氣泡攔截提示及零殘留熱卸載，令日常多任務瀏覽井然有序。

# 介面與演示

[![分頁樹導覽面板與下級懸停預覽](../.demo/output/preview.png)](../.demo/output/preview.png)

### 🎬 完整操作演示影片（4K 60fps · 含擬真操作音效）

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/ffee630f-b43b-4ecd-b338-3a0863e50b77

<!-- tabs-tree-demo-video:end -->

# 打賞支持

如果分頁樹與 AI 智能整理為你節省了查閱資料及管理大量網頁的時間，歡迎透過下方二維碼打賞支持作者：

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="微信支付打賞二維碼">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="支付寶打賞二維碼">
</p>

# 用戶指南

## 1. 安裝與啟用

1. 先依照 [Sine 安裝指南](https://github.com/CosmoCreeper/Sine) 在 Zen Browser 安裝好 Sine 模組管理器。
2. 前往 **設定 → Sine Mods**：可直接在 Sine Store 搜尋 **AI Tabs Tree** 安裝，或開啟 `sine.allow-unsafe-js` 後貼上 `realSilasYang/AI-Tabs-Tree` 安裝（歸檔過濾確保只下載 `< 1 MB` 精簡運行檔案）。
3. 無需重啟瀏覽器即可即時生效；點擊導覽面板頂部的 **分頁樹** 標題即可打開獨立多路由設定頁。

## 2. 常用快捷鍵

| 按鍵 | 作用範圍 | 操作 |
| --- | --- | --- |
| `Alt+Shift+→` | 當前分頁 | 歸入上方同級分頁成為下級 |
| `Alt+Shift+←` | 當前分頁 | 將當前分支向上提升一級 |
| `Alt+Shift+↑` | 樹內分頁 | 聚焦並切換至直接上級分支 |
| `Alt+Shift+↓` | 分支分頁 | 切換當前分支摺疊／展開 |
| `Alt+↑` / `Alt+↓` | 全域視窗 | 返回上一個／前往下一個瀏覽過的分頁（右鍵或下拉按鈕可查看歷史清單） |
| `Alt+A` | 全域視窗 | 呼出或收起分頁樹導覽面板 |

## 3. 核心功能要點

- **自動歸樹與智能拖曳**：點擊網頁內連結自動歸入下級（預設上限 4 級，可自訂為不限或 `2 / 4 / 6 / 8` 級）。拖曳至目標行中部（`25%–75%`）可歸入分支，拖至縫隙並左右移動（每 `14px` 一級）可自選插入層級；誤將父分支拖入自身子分頁時會自動攔截並於右下角彈出氣泡提示。
- **側緣導覽、懸停預覽與排列分頁**：滑鼠貼近側欄外緣即浮現導覽面板，懸停任一分支即可單行預覽完整下級結構；支援鎖定常駐，以及按建立時間、最近瀏覽或瀏覽次數查看及執行「保留樹結構／解散樹結構」排列分頁。
- **虛擬分支與 AI 智能整理**：從同一常駐（Essentials）或固定分頁連續打開 2 個以上普通分頁會自動建立不休眠的虛擬分支卡片；點擊 **✨ AI 智能整理** 可一鍵按主題歸類命名（優先排列最新建立與最常瀏覽的分支，支援混合排列或置頂），並在組內分頁變動超過 **30%** 時自動改名。
- **多代恢復與徹底卸載**：完整記錄多代祖先身份鏈，`Ctrl+Shift+T` 復原關閉分頁時即使原父分頁已關閉仍能自動掛回最近存活祖先；支援側欄捲動位置記憶及 Sine 零殘留熱卸載。

# 開發者指南

唯一入口 `JS/Tabs_Tree.uc.js` 透過 `Services.scriptloader` 按需載入 `JS/tabs_tree/` 下的 12 個子模組，並以 `windowUtils.loadSheet` 動態掛載 `AUTHOR_SHEET` 樣式表，完全兼容熱卸載。完整架構、即時同步規程（`scripts/sync_runtime.py`）與雙語 4K 演示渲染流程請參閱根目錄 `README.md`、`AGENTS.md` 及 `.demo/README.md`。開源授權：[MIT License](../LICENSE)。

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
