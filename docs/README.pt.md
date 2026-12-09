<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Logotipo do AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <strong>Português</strong> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Transforme a barra vertical do Zen Browser em uma árvore de abas recolhível com aninhamento automático, painel lateral de navegação, organização por IA e localização nativa em 42 idiomas</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Versão"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Licença"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#guia-de-uso"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 idiomas"></a>
  </p>

  <p>
    <a href="#interface-e-demonstração">Interface e Demo</a> ·
    <a href="#guia-de-uso">Guia de Uso</a> ·
    <a href="#guia-para-desenvolvedores">Desenvolvedores</a> ·
    <a href="#apoie-o-projeto">Apoiar</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Relatar problema</a>
  </p>
</div>

O AI Tabs Tree transforma a barra lateral vertical do Zen Browser em uma hierarquia limpa e fluida. Links abertos a partir de qualquer página ou prévia Glance são aninhados automaticamente sob a aba de origem com linhas-guia arredondadas, marcadores de ramo e contadores em cápsula; ao encostar o cursor na borda externa, surge o painel navegador com pré-visualização de todas as subabas sem precisar expandir ramos recolhidos. A IA integrada agrupa abas por tema em ramos virtuais coloridos, atualiza o título quando mais de 30% do conteúdo muda e prioriza as páginas mais recentes e mais visitadas.

# Interface e demonstração

[![Painel de navegação e pré-visualização hierárquica do AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Vídeo completo de demonstração (4K 60fps · Efeitos sonoros táteis)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Apoie o projeto

Se o AI Tabs Tree economiza seu tempo ao organizar pesquisas e dezenas de abas no Zen Browser, considere apoiar o autor por meio de um dos QR codes abaixo:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="QR code de doação WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="QR code de doação Alipay">
</p>

# Guia de uso

## 1. Instalação via Sine

1. Instale o [Sine](https://github.com/CosmoCreeper/Sine) no Zen Browser.
2. Em **Configurações → Sine Mods**, procure **AI Tabs Tree** na Sine Store ou ative `sine.allow-unsafe-js` e informe `realSilasYang/AI-Tabs-Tree` (pacote enxuto `< 1 MB`).
3. O módulo entra em vigor imediatamente sem reiniciar; clique no título do painel navegador para abrir a página independente de configurações.

## 2. Atalhos de teclado

| Atalho | Contexto | Ação |
| --- | --- | --- |
| `Alt+Shift+→` | Aba ativa | Aninhar sob a aba de mesmo nível logo acima |
| `Alt+Shift+←` | Aba ativa | Subir o ramo atual em um nível |
| `Alt+Shift+↑` | Subaba | Focar o ramo pai direto |
| `Alt+Shift+↓` | Ramo | Recolher ou expandir o ramo atual |
| `Alt+↑` / `Alt+↓` | Janela | Aba visitada anterior / seguinte (clique direito no botão para ver o histórico) |
| `Alt+A` | Janela | Mostrar ou ocultar o painel navegador da árvore |

## 3. Recursos principais

- **Aninhamento automático e proteção ao arrastar**: Aninha novos links automaticamente (limite padrão de 4 níveis, configurável para ilimitado ou `2 / 4 / 6 / 8`). Solte no centro da linha (`25%–75%`) para aninhar ou mova horizontalmente na fresta entre linhas (`14px` por nível) para escolher a profundidade; movimentos inválidos são bloqueados com aviso discreto no canto inferior direito.
- **Painel lateral e ordenação de abas**: Passe o mouse na borda externa para explorar todos os ramos com prévia em linha única, fixar o painel e consultar ou ordenar abas por data de criação, última visita ou frequência de acesso mantendo ou nivelando as árvores.
- **Ramos virtuais e organização por IA**: Abrir 2 ou mais abas a partir do mesmo ícone Essentials ou aba fixada cria um ramo virtual com cartão interativo de visão geral. **✨ Organizar com IA** agrupa e nomeia por tópico priorizando abas recentes e frequentes (em ordem mista ou separada), renomeando automaticamente quando mais de **30%** do grupo é alterado.
- **Recuperação multigeracional e desinstalação limpa**: Preserva toda a cadeia de ancestrais no `SessionStore` para que `Ctrl+Shift+T` restaure a hierarquia mesmo se o pai direto tiver sido fechado, lembra a posição de rolagem vertical e remove todo o estado ao desinstalar.

# Guia para desenvolvedores

O ponto único de entrada `JS/Tabs_Tree.uc.js` carrega sob demanda 12 submódulos em `JS/tabs_tree/` via `Services.scriptloader` e registra folhas `AUTHOR_SHEET` com suporte completo a descarregamento a quente. Veja [`README.en.md`](./README.en.md) e [`AGENTS.md`](../AGENTS.md) para detalhes da arquitetura. Licença: [MIT License](../LICENSE).

# Histórico de Stars

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
