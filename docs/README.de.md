<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="AI Tabs Tree Logo">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <strong>Deutsch</strong> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Verwandelt die vertikale Tableiste von Zen Browser in einen einklappbaren Tab-Baum mit automatischer Verschachtelung, seitlichem Navigationspanel, KI-Sortierung und nativer Lokalisierung in 42 Sprachen</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Version"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Lizenz"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#benutzerhandbuch"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 Sprachen"></a>
  </p>

  <p>
    <a href="#oberfläche-und-demo">Oberfläche &amp; Demo</a> ·
    <a href="#benutzerhandbuch">Benutzerhandbuch</a> ·
    <a href="#entwicklerleitfaden">Entwickler</a> ·
    <a href="#projekt-unterstützen">Unterstützen</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Problem melden</a>
  </p>
</div>

AI Tabs Tree verwandelt die vertikale Seitenleiste von Zen Browser in eine übersichtliche, reaktionsschnelle Hierarchie. Aus einer Seite oder Glance-Vorschau geöffnete Links ordnen sich automatisch mit abgerundeten Führungslinien, Zweigindikatoren und Kapsel-Zählern unter ihrem Ursprungstab ein; beim Gleiten an den Außenrand erscheint das Navigationspanel und zeigt sämtliche Untertabs als Vorschau, ohne eingeklappte Zweige aufzuklappen. Die integrierte KI bündelt Tabs thematisch in farbige virtuelle Zweige, aktualisiert deren Namen ab 30 % Inhaltsänderung und priorisiert die neuesten sowie meistbesuchten Seiten.

# Oberfläche und Demo

[![Navigationspanel und mehrstufige Vorschau von AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Vollständiges Demovideo (4K 60fps · Taktiles Sounddesign)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Projekt unterstützen

Wenn Ihnen AI Tabs Tree bei Recherchen und der Organisation Dutzender Tabs in Zen Browser Zeit spart, können Sie den Autor über einen der folgenden QR-Codes unterstützen:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="WeChat Pay Spenden-QR-Code">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Alipay Spenden-QR-Code">
</p>

# Benutzerhandbuch

## 1. Installation über Sine

1. Installieren Sie [Sine](https://github.com/CosmoCreeper/Sine) in Zen Browser.
2. Öffnen Sie **Einstellungen → Sine Mods**, suchen Sie im Sine Store nach **AI Tabs Tree** oder aktivieren Sie `sine.allow-unsafe-js` und geben Sie `realSilasYang/AI-Tabs-Tree` ein (schlankes Laufzeitpaket `< 1 MB`).
3. Das Modul ist sofort ohne Neustart aktiv; ein Klick auf die Überschrift des Navigationspanels öffnet die eigenständige Einstellungsseite.

## 2. Tastenkürzel

| Tastenkürzel | Kontext | Aktion |
| --- | --- | --- |
| `Alt+Shift+→` | Aktiver Tab | Unter den direkt darüberliegenden Tab gleicher Ebene einrücken |
| `Alt+Shift+←` | Aktiver Tab | Aktuellen Zweig eine Ebene höher stufen |
| `Alt+Shift+↑` | Untertab | Direkten übergeordneten Zweig fokussieren |
| `Alt+Shift+↓` | Zweig | Aktuellen Zweig ein- oder ausklappen |
| `Alt+↑` / `Alt+↓` | Fenster | Vorheriger / nächster besuchter Tab (Rechtsklick auf die Schaltfläche zeigt den Verlauf) |
| `Alt+A` | Fenster | Navigationspanel des Tab-Baums ein- oder ausblenden |

## 3. Kernfunktionen

- **Automatische Verschachtelung & Drag-and-Drop-Schutz**: Verschachtelt geöffnete Links automatisch (standardmäßig bis 4 Ebenen, wahlweise unbegrenzt oder `2 / 4 / 6 / 8`). Auf die Zeilenmitte (`25%–75%`) ziehen zum Unterordnen oder im Zwischenraum horizontal bewegen (`14px` je Ebene) zur Tiefenwahl; ungültige Züge werden mit einem dezenten Hinweis unten rechts abgefangen.
- **Seitenrand-Navigator & Tabs sortieren**: Am Außenrand alle Zweige mit einzeiliger Untertab-Vorschau überblicken, das Panel anheften und Tabs nach Erstellungszeit, letztem Besuch oder Besuchshäufigkeit betrachten bzw. unter Erhalt oder Glättung der Baumstruktur sortieren.
- **Virtuelle Zweige & KI-Organisation**: Ab 2 Tabs aus demselben Essentials-Symbol oder angehefteten Tab entsteht automatisch ein virtueller Zweig mit interaktiver Übersichtskarte. **✨ KI-Organisation** gruppiert und benennt thematisch mit Vorrang für neue und häufig besuchte Tabs (gemischt oder getrennt angeordnet) und benennt Gruppen ab **30 %** Änderung automatisch um.
- **Mehrstufige Wiederherstellung & saubere Deinstallation**: Speichert die vollständige Vorfahrenkette im `SessionStore`, sodass `Ctrl+Shift+T` die Hierarchie selbst nach dem Schließen des direkten Elterntabs wiederherstellt, merkt sich die Scrollposition und entfernt bei Deinstallation restlos alle Daten.

# Entwicklerleitfaden

Der einzige Einstiegspunkt `JS/Tabs_Tree.uc.js` lädt bei Bedarf 12 Untermodule unter `JS/tabs_tree/` über `Services.scriptloader` und registriert `AUTHOR_SHEET`-Stylesheets mit vollständigem Hot-Unload ohne Neustart. Details finden Sie in [`README.en.md`](./README.en.md) und [`AGENTS.md`](../AGENTS.md). Lizenz: [MIT License](../LICENSE).

# Star-Verlauf

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
