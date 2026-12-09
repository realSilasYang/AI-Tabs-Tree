<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Логотип AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <strong>Русский</strong> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Превращает вертикальную панель Zen Browser в сворачиваемое дерево вкладок с автоматической вложенностью, выдвижной панелью навигации, умной ИИ-группировкой и нативной локализацией на 42 языка</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Версия"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Лицензия"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#руководство-пользователя"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 языка"></a>
  </p>

  <p>
    <a href="#интерфейс-и-демонстрация">Интерфейс и Демо</a> ·
    <a href="#руководство-пользователя">Руководство</a> ·
    <a href="#для-разработчиков">Разработчикам</a> ·
    <a href="#поддержать-проект">Поддержать</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Сообщить об ошибке</a>
  </p>
</div>

AI Tabs Tree превращает вертикальную боковую панель Zen Browser в наглядную многоуровневую иерархию. Ссылки, открытые со страницы или из предпросмотра Glance, автоматически вкладываются под исходную вкладку со скруглёнными направляющими линиями, маркерами веток и капсульными счётчиками; при наведении курсора на внешний край появляется панель-навигатор с предпросмотром всех дочерних вкладок без разворачивания свёрнутых веток. Встроенный ИИ объединяет вкладки по темам в цветные виртуальные ветки, обновляет название при изменении состава более чем на 30% и поднимает наверх самые свежие и часто посещаемые страницы.

# Интерфейс и демонстрация

[![Панель навигации и многоуровневый предпросмотр AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Полное демонстрационное видео (4K 60fps · Тактильное звуковое оформление)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Поддержать проект

Если AI Tabs Tree экономит ваше время при работе с исследованиями и десятками открытых вкладок в Zen Browser, вы можете поддержать автора через любой из QR-кодов ниже:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="QR-код для поддержки через WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="QR-код для поддержки через Alipay">
</p>

# Руководство пользователя

## 1. Установка через Sine

1. Установите [Sine](https://github.com/CosmoCreeper/Sine) в Zen Browser.
2. Откройте **Настройки → Sine Mods**, найдите **AI Tabs Tree** в Sine Store либо включите `sine.allow-unsafe-js` и укажите `realSilasYang/AI-Tabs-Tree` (облегчённый архив `< 1 МБ`).
3. Модуль активируется мгновенно без перезапуска; нажмите на заголовок панели-навигатора, чтобы открыть отдельную страницу настроек.

## 2. Горячие клавиши

| Сочетание | Контекст | Действие |
| --- | --- | --- |
| `Alt+Shift+→` | Активная вкладка | Вложить под соседнюю вкладку того же уровня выше |
| `Alt+Shift+←` | Активная вкладка | Поднять текущую ветку на один уровень вверх |
| `Alt+Shift+↑` | Дочерняя вкладка | Перейти к прямой родительской ветке |
| `Alt+Shift+↓` | Ветка | Свернуть или развернуть текущую ветку |
| `Alt+↑` / `Alt+↓` | Окно | Предыдущая / следующая посещённая вкладка (ПКМ по кнопке открывает список истории) |
| `Alt+A` | Окно | Показать или скрыть панель-навигатор дерева вкладок |

## 3. Ключевые возможности

- **Автовложенность и защита при перетаскивании**: Автоматически выстраивает цепочки открытых ссылок (по умолчанию до 4 уровней, можно выбрать без ограничений или `2 / 4 / 6 / 8`). Бросьте вкладку в центр строки (`25%–75%`) для вложения или сдвигайте по горизонтали между строками (`14px` на уровень) для выбора глубины; некорректные переносы блокируются с аккуратным уведомлением в правом нижнем углу.
- **Боковой навигатор и сортировка вкладок**: Наведите курсор на край окна для обзора всех веток с однострочным предпросмотром, закрепления панели, а также просмотра и сортировки вкладок по времени создания, последнему визиту или частоте посещений с сохранением или выравниванием деревьев.
- **Виртуальные ветки и ИИ-группировка**: Открытие 2 и более вкладок из одной иконки Essentials или закреплённой вкладки создаёт виртуальную ветку с интерактивной обзорной карточкой. **✨ Умная сортировка ИИ** группирует и именует вкладки по смыслу с приоритетом новых и часто открываемых страниц (в смешанном или раздельном порядке) и переименовывает группу при изменении более **30%** её состава.
- **Многоуровневое восстановление и чистое удаление**: Сохраняет полную цепочку предков в `SessionStore`, поэтому `Ctrl+Shift+T` восстанавливает место вкладки в дереве даже после закрытия прямого родителя, запоминает вертикальную прокрутку и полностью очищает состояние при удалении мода.

# Для разработчиков

Единая точка входа `JS/Tabs_Tree.uc.js` динамически загружает 12 подмодулей из `JS/tabs_tree/` через `Services.scriptloader` и регистрирует стили `AUTHOR_SHEET` с полной поддержкой горячей выгрузки без перезапуска браузера. Подробности архитектуры описаны в [`README.en.md`](./README.en.md) и [`AGENTS.md`](../AGENTS.md). Лицензия: [MIT License](../LICENSE).

# История звёзд

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
