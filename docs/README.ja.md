<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="タブツリー ロゴ">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <strong>日本語</strong> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree（タブツリー）</h1>

  <p><strong>Zen Browser の垂直タブバーを整理しやすい折りたたみ式ツリーへ進化。自動ネスト、端ホバーのナビゲーションパネル、AI 自動整理、42 言語ネイティブ対応</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="最新バージョン"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="ライセンス"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#ユーザーガイド"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 言語対応"></a>
  </p>

  <p>
    <a href="#画面とデモ">画面とデモ</a> ·
    <a href="#ユーザーガイド">ユーザーガイド</a> ·
    <a href="#開発者ガイド">開発者ガイド</a> ·
    <a href="#プロジェクトを支援する">支援する</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">問題を報告</a>
  </p>
</div>

AI Tabs Tree は Zen Browser の垂直サイドバー向けに設計された軽量な階層型タブ管理 Mod です。開いているページや Glance プレビューから開いたリンクは自動的に親タブの下へネストされ、角丸ガイドライン、ブランチ指標バー、折りたたみ件数バッジで文脈を一目で把握できます。サイドバー外端へカーソルを近づけるとナビゲーションパネルが現れ、折りたたんだまま下位階層をホバープレビュー可能。AI によるトピック別グループ化と 30% 超の変化に応じた自動リネーム、作成日時・閲覧回数を優先した並べ替え、閉じたタブの多世代ツリー復元、Split View 連動、ホットアンロードまで一貫して備えています。

# 画面とデモ

[![AI Tabs Tree ナビゲーションパネルと階層プレビュー](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 操作デモ動画（4K 60fps · UI 効果音付き）

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# プロジェクトを支援する

AI Tabs Tree と AI 整理機能によって日々の調査やタブ管理の時間を節約できたなら、下の QR コードから作者をご支援いただけます：

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="WeChat Pay 寄付用 QR コード">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Alipay 寄付用 QR コード">
</p>

# ユーザーガイド

## 1. インストール

1. [Sine 導入ガイド](https://github.com/CosmoCreeper/Sine) に従って Zen Browser に Sine を導入します。
2. **設定 → Sine Mods** を開き、Sine Store から **AI Tabs Tree** をインストールするか、`sine.allow-unsafe-js` を有効にして `realSilasYang/AI-Tabs-Tree` を入力してインストールします（`< 1 MB` の実行ファイルのみ配信されます）。
3. 再起動不要で即座に有効化されます。ナビゲーションパネル上部の見出しをクリックすると専用設定ページが開きます。

## 2. 主なショートカット

| キー | 対象 | 動作 |
| --- | --- | --- |
| `Alt+Shift+→` | 現在のタブ | 直上の同階層タブの子としてネスト |
| `Alt+Shift+←` | 現在のタブ | 階層を 1 段上へ昇格 |
| `Alt+Shift+↑` | 子タブ | 親ブランチへフォーカス移動 |
| `Alt+Shift+↓` | ブランチ | 折りたたみ／展開を切り替え |
| `Alt+↑` / `Alt+↓` | ウィンドウ全体 | 前／次に閲覧したタブへ移動（ボタン右クリックで履歴一覧） |
| `Alt+A` | ウィンドウ全体 | タブツリー・ナビゲーションパネルを開閉 |

## 3. 主な機能

- **自動ネストと安全なドラッグ操作**：リンクから開いたタブを自動ネスト（既定上限 4 段、無制限や `2 / 4 / 6 / 8` 段に変更可）。行の中央（`25%–75%`）へのドロップで子にし、隙間での左右ドラッグ（`14px` 単位）で挿入階層を指定可能。親を自分の子へ落とすなどの不正操作は右下トーストで穏やかに防止します。
- **端ホバーのナビゲーションとタブ並べ替え**：サイドバー外端に近づけるだけで全ブランチを一覧し、1 行プレビューで階層を確認。ピン留めや、作成日時・最終閲覧・閲覧回数での閲覧およびツリー構造を保った並べ替えに対応します。
- **仮想ブランチと AI 自動整理**：同じ Essentials／ピン留めタブから 2 つ以上の通常タブを開くと破棄されない仮想ブランチを自動生成。**✨ AI 整理** はトピックごとに命名・色分けし、新しく閲覧頻度の高いツリーを優先配置（混在／上部固定を選択可）。ブランチ内の変化が **30%** を超えると自動で名前を更新します。
- **多世代ツリー復元とクリーンな削除**：`SessionStore` に祖先チェーンを保持し、`Ctrl+Shift+T` で閉じたタブを元の親または最も近い生存祖先へ確実に復元。アンインストール時は属性や設定を残さず完全にクリーンアップします。

# 開発者ガイド

単一エントリ `JS/Tabs_Tree.uc.js` が `Services.scriptloader` で `JS/tabs_tree/*.js` の 12 モジュールをオンデマンド読込し、`windowUtils.loadSheet` で `AUTHOR_SHEET` を動的適用します。詳細な設計と双方向 4K デモ生成パイプラインは [`README.en.md`](./README.en.md)・[`AGENTS.md`](../AGENTS.md) を参照してください。ライセンス：[MIT License](../LICENSE)。

# Star 履歴

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
