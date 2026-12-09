<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Logo AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <strong>Français</strong> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Transformez la barre verticale de Zen Browser en une arborescence d’onglets repliable avec imbrication automatique, panneau de navigation latéral, tri sémantique par IA et localisation native en 42 langues</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Version"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Licence"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#guide-dutilisation"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 langues"></a>
  </p>

  <p>
    <a href="#interface-et-démonstration">Interface et Démo</a> ·
    <a href="#guide-dutilisation">Guide d’Utilisation</a> ·
    <a href="#guide-développeur">Développeurs</a> ·
    <a href="#soutenir-le-projet">Soutenir</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Signaler un problème</a>
  </p>
</div>

AI Tabs Tree transforme la barre latérale verticale de Zen Browser en une hiérarchie claire et réactive. Chaque lien ouvert depuis une page ou un aperçu Glance se range automatiquement sous son onglet d’origine avec des lignes guides arrondies, des indicateurs de branche et des compteurs en pilule ; effleurer le bord extérieur fait apparaître le panneau navigateur permettant de prévisualiser tous les sous-onglets sans déplier les branches repliées. L’IA intégrée regroupe les onglets par thème dans des branches virtuelles colorées, met à jour leur titre lorsque plus de 30 % du contenu évolue et met en avant les pages les plus récentes et les plus consultées.

# Interface et démonstration

[![Panneau de navigation et aperçu hiérarchique AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Vidéo de démonstration complète (4K 60fps · Effets sonores tactiles)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Soutenir le projet

Si AI Tabs Tree vous fait gagner du temps dans vos recherches et l’organisation de dizaines d’onglets sur Zen Browser, vous pouvez soutenir l’auteur via l’un des QR codes ci-dessous :

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="QR code de don WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="QR code de don Alipay">
</p>

# Guide d’utilisation

## 1. Installation via Sine

1. Installez [Sine](https://github.com/CosmoCreeper/Sine) dans Zen Browser.
2. Dans **Paramètres → Sine Mods**, recherchez **AI Tabs Tree** dans le Sine Store ou activez `sine.allow-unsafe-js` puis saisissez `realSilasYang/AI-Tabs-Tree` (archive légère `< 1 Mo`).
3. Le module s’active immédiatement sans redémarrage ; cliquez sur l’en-tête du panneau navigateur pour ouvrir la page dédiée des paramètres.

## 2. Raccourcis clavier

| Raccourci | Contexte | Action |
| --- | --- | --- |
| `Alt+Shift+→` | Onglet actif | Imbriquer sous l’onglet de même niveau situé au-dessus |
| `Alt+Shift+←` | Onglet actif | Remonter la branche actuelle d’un niveau |
| `Alt+Shift+↑` | Sous-onglet | Sélectionner la branche parente directe |
| `Alt+Shift+↓` | Branche | Replier ou déplier la branche actuelle |
| `Alt+↑` / `Alt+↓` | Fenêtre | Onglet consulté précédent / suivant (clic droit sur le bouton pour l’historique) |
| `Alt+A` | Fenêtre | Afficher ou masquer le panneau navigateur de l’arborescence |

## 3. Fonctionnalités clés

- **Imbrication automatique et garde-fous au glisser-déposer** : Imbrique automatiquement les nouveaux liens (profondeur par défaut de 4 niveaux, réglable sur illimitée ou `2 / 4 / 6 / 8`). Déposez au centre d’une ligne (`25%–75%`) pour imbriquer ou déplacez horizontalement dans l’interstice (`14px` par niveau) pour choisir la profondeur ; les dépôts invalides sont bloqués avec une notification discrète en bas à droite.
- **Panneau latéral et tri des onglets** : Survolez le bord extérieur pour parcourir toutes les branches avec aperçu sur une seule ligne, verrouiller le panneau et consulter ou trier les onglets par date de création, dernière visite ou nombre de visites tout en préservant ou en aplatissant les arbres.
- **Branches virtuelles et tri par IA** : Ouvrir au moins 2 onglets depuis une même icône Essentials ou un onglet épinglé crée une branche virtuelle dotée d’une page de synthèse interactive. **✨ Organiser par IA** regroupe et nomme par sujet en priorisant les onglets récents et fréquents (ordre mixte ou groupé), et renomme automatiquement dès que plus de **30 %** du groupe change.
- **Restauration multigénérationnelle et désinstallation propre** : Conserve toute la chaîne d’ancêtres dans `SessionStore` afin que `Ctrl+Shift+T` rétablisse la hiérarchie même si le parent direct a été fermé, mémorise le défilement vertical et nettoie intégralement l’état à la désinstallation.

# Guide développeur

L’unique point d’entrée `JS/Tabs_Tree.uc.js` charge à la demande 12 sous-modules dans `JS/tabs_tree/` via `Services.scriptloader` et injecte ses styles via `AUTHOR_SHEET` avec déchargement à chaud complet. Consultez [`README.en.md`](./README.en.md) et [`AGENTS.md`](../AGENTS.md) pour l’architecture détaillée. Licence : [MIT License](../LICENSE).

# Historique des Stars

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
