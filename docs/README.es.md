<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Logo de AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <strong>Español</strong> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Convierte la barra vertical de Zen Browser en un árbol de pestañas plegable con anidado automático, panel lateral de navegación, organización por IA y localización nativa en 42 idiomas</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Versión"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Licencia"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#guía-de-uso"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 idiomas"></a>
  </p>

  <p>
    <a href="#interfaz-y-demostración">Interfaz y Demo</a> ·
    <a href="#guía-de-uso">Guía de Uso</a> ·
    <a href="#guía-para-desarrolladores">Desarrolladores</a> ·
    <a href="#apoya-el-proyecto">Apoyar</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Informar de un problema</a>
  </p>
</div>

AI Tabs Tree transforma la barra lateral vertical de Zen Browser en una jerarquía ágil y ordenada. Los enlaces abiertos desde una página o vista previa Glance se anidan automáticamente bajo su pestaña de origen con líneas guía redondeadas, indicadores de rama y contadores tipo cápsula; al acercar el puntero al borde exterior emerge el panel navegador con vista previa de todas las subpestañas sin expandir ramas plegadas. La IA integrada agrupa pestañas por tema en ramas virtuales con color propio, actualiza el nombre cuando cambia más del 30 % del contenido y prioriza las páginas más recientes y visitadas.

# Interfaz y demostración

[![Panel de navegación y vista previa jerárquica de AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Vídeo de demostración completo (4K 60fps · Efectos de sonido táctiles)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Apoya el proyecto

Si AI Tabs Tree te ahorra tiempo organizando investigaciones y decenas de pestañas en Zen Browser, puedes apoyar al autor mediante cualquiera de los códigos QR siguientes:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="Código QR de donación WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Código QR de donación Alipay">
</p>

# Guía de uso

## 1. Instalación con Sine

1. Instala [Sine](https://github.com/CosmoCreeper/Sine) en Zen Browser.
2. En **Ajustes → Sine Mods**, busca **AI Tabs Tree** en Sine Store o activa `sine.allow-unsafe-js` e introduce `realSilasYang/AI-Tabs-Tree` (descarga filtrada de `< 1 MB`).
3. Se activa al instante sin reiniciar; haz clic en el encabezado del panel navegador para abrir la página independiente de ajustes.

## 2. Atajos de teclado

| Atajo | Contexto | Acción |
| --- | --- | --- |
| `Alt+Shift+→` | Pestaña activa | Anidar bajo la pestaña del mismo nivel situada encima |
| `Alt+Shift+←` | Pestaña activa | Subir la rama actual un nivel |
| `Alt+Shift+↑` | Subpestaña | Enfocar la rama superior directa |
| `Alt+Shift+↓` | Rama | Plegar o desplegar la rama actual |
| `Alt+↑` / `Alt+↓` | Ventana | Ir a la pestaña visitada anterior / siguiente (clic derecho en el botón para ver el historial) |
| `Alt+A` | Ventana | Mostrar u ocultar el panel navegador del árbol |

## 3. Funciones principales

- **Anidado automático y protección al arrastrar**: Anida enlaces abiertos automáticamente (límite predeterminado de 4 niveles, ajustable a ilimitado o `2 / 4 / 6 / 8`). Suelta en el centro de una fila (`25%–75%`) para anidar o mueve horizontalmente en el hueco entre ramas (`14px` por nivel) para elegir la profundidad; los arrastres inválidos se bloquean con un aviso discreto en la esquina inferior derecha.
- **Panel lateral y ordenación de pestañas**: Pasa por el borde exterior para ver todas las ramas con previsualización en una sola línea, fijar el panel y consultar u ordenar pestañas por fecha de creación, última visita o número de visitas conservando o aplanando los árboles.
- **Ramas virtuales y organización por IA**: Abrir 2 o más pestañas desde un mismo icono Essentials o pestaña fijada crea una rama virtual con tarjeta resumen interactiva. **✨ Organizar con IA** agrupa y nombra por tema priorizando pestañas nuevas y frecuentes (en orden mixto o fijadas arriba), renombrando automáticamente cuando cambia más del **30 %** del grupo.
- **Recuperación multigeneracional y desinstalación limpia**: Conserva la cadena completa de ancestros en `SessionStore` para que `Ctrl+Shift+T` restaure la jerarquía incluso si el padre directo se cerró, además de recordar el desplazamiento vertical y limpiar todo estado al desinstalar.

# Guía para desarrolladores

El único punto de entrada `JS/Tabs_Tree.uc.js` carga bajo demanda 12 submódulos en `JS/tabs_tree/` mediante `Services.scriptloader` e inyecta hojas `AUTHOR_SHEET` con soporte completo de descarga en caliente. Consulta [`README.en.md`](./README.en.md) y [`AGENTS.md`](../AGENTS.md) para más detalles. Licencia: [MIT License](../LICENSE).

# Historial de Stars

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
