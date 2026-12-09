<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Logo AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <strong>Italiano</strong></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Trasforma la barra verticale di Zen Browser in un albero di schede comprimibile con annidamento automatico, pannello laterale di navigazione, organizzazione tramite IA e localizzazione nativa in 42 lingue</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Versione"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Licenza"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#guida-alluso"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 lingue"></a>
  </p>

  <p>
    <a href="#interfaccia-e-dimostrazione">Interfaccia e Demo</a> ·
    <a href="#guida-alluso">Guida all’Uso</a> ·
    <a href="#guida-per-sviluppatori">Sviluppatori</a> ·
    <a href="#sostieni-il-progetto">Sostieni</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Segnala un problema</a>
  </p>
</div>

AI Tabs Tree trasforma la barra laterale verticale di Zen Browser in una gerarchia ordinata e immediata. I link aperti da una pagina o da un’anteprima Glance si annidano automaticamente sotto la scheda di origine con linee guida arrotondate, indicatori di ramo e contatori a capsula; avvicinando il cursore al bordo esterno compare il pannello navigatore con l’anteprima di tutte le sottoschede senza espandere i rami chiusi. L’IA integrata raggruppa le schede per argomento in rami virtuali colorati, aggiorna il titolo quando cambia oltre il 30% del contenuto e dà priorità alle pagine più recenti e più visitate.

# Interfaccia e dimostrazione

[![Pannello di navigazione e anteprima gerarchica di AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Video dimostrativo completo (4K 60fps · Effetti sonori tattili)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Sostieni il progetto

Se AI Tabs Tree ti fa risparmiare tempo nell’organizzare ricerche e decine di schede su Zen Browser, puoi sostenere l’autore tramite uno dei codici QR qui sotto:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="Codice QR donazione WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Codice QR donazione Alipay">
</p>

# Guida all’uso

## 1. Installazione tramite Sine

1. Installa [Sine](https://github.com/CosmoCreeper/Sine) in Zen Browser.
2. In **Impostazioni → Sine Mods**, cerca **AI Tabs Tree** nel Sine Store oppure abilita `sine.allow-unsafe-js` e inserisci `realSilasYang/AI-Tabs-Tree` (pacchetto leggero `< 1 MB`).
3. Il modulo si attiva subito senza riavvio; fai clic sull’intestazione del pannello navigatore per aprire la pagina dedicata delle impostazioni.

## 2. Scorciatoie da tastiera

| Scorciatoia | Contesto | Azione |
| --- | --- | --- |
| `Alt+Shift+→` | Scheda attiva | Annida sotto la scheda dello stesso livello situata sopra |
| `Alt+Shift+←` | Scheda attiva | Porta il ramo corrente su di un livello |
| `Alt+Shift+↑` | Sottoscheda | Seleziona il ramo genitore diretto |
| `Alt+Shift+↓` | Ramo | Comprimi o espandi il ramo corrente |
| `Alt+↑` / `Alt+↓` | Finestra | Scheda visitata precedente / successiva (clic destro sul pulsante per la cronologia) |
| `Alt+A` | Finestra | Mostra o nascondi il pannello navigatore dell’albero |

## 3. Funzionalità principali

- **Annidamento automatico e protezione nel trascinamento**: Annida automaticamente i nuovi link (limite predefinito di 4 livelli, configurabile su illimitato o `2 / 4 / 6 / 8`). Rilascia al centro della riga (`25%–75%`) per annidare oppure sposta orizzontalmente nello spazio tra le righe (`14px` per livello) per scegliere la profondità; gli spostamenti non validi vengono bloccati con un avviso discreto in basso a destra.
- **Pannello laterale e ordinamento schede**: Sfiora il bordo esterno per esplorare tutti i rami con anteprima su riga singola, bloccare il pannello e consultare o ordinare le schede per data di creazione, ultima visita o frequenza di accesso mantenendo o appiattendo gli alberi.
- **Rami virtuali e organizzazione con IA**: Aprendo 2 o più schede dalla stessa icona Essentials o scheda fissata viene creato un ramo virtuale con scheda riepilogativa interattiva. **✨ Organizza con IA** raggruppa e assegna nomi per tema dando priorità alle schede recenti e frequenti (in ordine misto o separato) e rinomina automaticamente quando cambia oltre il **30%** del gruppo.
- **Ripristino multigenerazionale e disinstallazione pulita**: Conserva l’intera catena di antenati in `SessionStore` così che `Ctrl+Shift+T` ripristini la gerarchia anche dopo la chiusura del genitore diretto, ricorda lo scorrimento verticale e rimuove ogni dato alla disinstallazione.

# Guida per sviluppatori

L’unico punto di ingresso `JS/Tabs_Tree.uc.js` carica su richiesta 12 sottomoduli in `JS/tabs_tree/` tramite `Services.scriptloader` e registra fogli `AUTHOR_SHEET` con supporto completo per lo scaricamento a caldo. Consulta [`README.en.md`](./README.en.md) e [`AGENTS.md`](../AGENTS.md) per i dettagli architetturali. Licenza: [MIT License](../LICENSE).

# Cronologia delle Star

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
