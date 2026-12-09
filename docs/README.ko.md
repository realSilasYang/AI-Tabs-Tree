<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="AI Tabs Tree 로고">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <a href="./README.vi.md">Tiếng Việt</a> · <strong>한국어</strong> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree（탭 트리）</h1>

  <p><strong>Zen Browser 세로 탭 바를 깔끔한 접이식 트리로 업그레이드 — 자동 하위 중첩, 가장자리 탐색 패널, AI 스마트 정리 및 42개 언어 원어민 수준 현지화 지원</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="버전"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="라이선스"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#사용자-가이드"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42개 언어"></a>
  </p>

  <p>
    <a href="#화면-및-데모">화면 및 데모</a> ·
    <a href="#사용자-가이드">사용자 가이드</a> ·
    <a href="#개발자-가이드">개발자 가이드</a> ·
    <a href="#후원하기">후원하기</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">이슈 제보</a>
  </p>
</div>

AI Tabs Tree는 Zen Browser의 세로 사이드바를 위해 설계된 가벼운 계층형 탭 관리 모드입니다. 현재 페이지나 Glance 미리보기에서 연 링크는 자동으로 원본 탭 아래에 중첩되며, 둥근 안내선·브랜치 표시줄·접힘 개수 배지로 맥락을 한눈에 보여줍니다. 사이드바 바깥쪽 가장자리에 마우스를 대면 탐색 패널이 나타나 접힌 브랜치를 펼치지 않고도 하위 구조를 미리 볼 수 있으며, AI 주제별 그룹화 및 30% 이상 변경 시 자동 이름 갱신, 최신 생성·최다 방문 우선 정렬, 닫은 탭 다세대 복원, Split View 동기화, 흔적 없는 핫 언로드까지 지원합니다.

# 화면 및 데모

[![AI Tabs Tree 탐색 패널 및 하위 탭 미리보기](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 전체 데모 영상 (4K 60fps · 조작 사운드 포함)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# 후원하기

AI Tabs Tree와 AI 정리 기능으로 자료 조사와 탭 정리에 드는 시간을 아끼셨다면 아래 QR 코드로 개발자를 후원해 주세요:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="WeChat Pay 후원 QR 코드">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Alipay 후원 QR 코드">
</p>

# 사용자 가이드

## 1. 설치 방법

1. [Sine 설치 가이드](https://github.com/CosmoCreeper/Sine)에 따라 Zen Browser에 Sine을 설치합니다.
2. **설정 → Sine Mods**에서 **AI Tabs Tree**를 검색해 설치하거나, `sine.allow-unsafe-js`를 켜고 `realSilasYang/AI-Tabs-Tree`를 입력해 설치합니다(`< 1 MB` 런타임 파일만 다운로드됩니다).
3. 재시작 없이 즉시 적용되며, 탐색 패널 상단의 제목을 클릭하면 독립 설정 페이지로 이동합니다.

## 2. 기본 단축키

| 단축키 | 범위 | 동작 |
| --- | --- | --- |
| `Alt+Shift+→` | 현재 탭 | 바로 위 같은 단계 탭의 하위 탭으로 편입 |
| `Alt+Shift+←` | 현재 탭 | 현재 브랜치를 한 단계 위로 승격 |
| `Alt+Shift+↑` | 하위 탭 | 상위 부모 브랜치로 포커스 이동 |
| `Alt+Shift+↓` | 브랜치 탭 | 현재 브랜치 접기 / 펼치기 전환 |
| `Alt+↑` / `Alt+↓` | 창 전체 | 이전 / 다음 방문한 탭으로 이동(버튼 우클릭 시 방문 기록 표시) |
| `Alt+A` | 창 전체 | 탭 트리 탐색 패널 열기 / 닫기 |

## 3. 핵심 기능

- **자동 트리 구성 및 드래그 보호**: 링크로 연 탭을 자동 중첩(기본 최대 4단계, 무제한 또는 `2 / 4 / 6 / 8`단계 설정 가능). 행 중앙(`25%–75%`)에 놓아 하위로 넣고, 경계 틈새에서 좌우로 움직여(`14px` 단위) 삽입 깊이를 고를 수 있습니다. 상위 브랜치를 자신의 하위 탭으로 끌어놓는 실수는 우측 하단 토스트 알림과 함께 안전하게 차단됩니다.
- **가장자리 탐색 패널 및 탭 정렬**: 사이드바 외곽에 마우스를 가져가면 모든 브랜치를 모아 보고 한 줄 호버 미리보기로 계층을 확인합니다. 패널 고정은 물론 생성 시각·최근 방문·방문 횟수 기준 보기와 트리 유지/해체 정렬을 지원합니다.
- **가상 브랜치 및 AI 스마트 정리**: 동일한 Essentials/고정 탭에서 일반 탭을 2개 이상 열면 절전 해제되지 않는 가상 브랜치와 트리 요약 카드가 자동 생성됩니다. **✨ AI 정리**는 주제별로 묶고 이름을 붙이며 최신 생성·최다 방문 탭을 우선 배치(혼합 배치 / 상단 고정 선택 가능)하고, 내부 탭이 **30%** 넘게 바뀌면 이름을 자동 갱신합니다.
- **다세대 복원 및 깔끔한 제거**: `SessionStore`에 조상 체인을 저장해 `Ctrl+Shift+T` 복원 시 부모 탭이 닫혔더라도 가장 가까운 상위 브랜치로 자동 복구하며, 모드 제거 시 모든 속성과 설정을 깨끗이 정리합니다.

# 개발자 가이드

단일 진입점 `JS/Tabs_Tree.uc.js`가 `Services.scriptloader`를 통해 `JS/tabs_tree/*.js` 하위 12개 모듈을 필요 시점에 로드하며, `windowUtils.loadSheet`로 `AUTHOR_SHEET`를 동적 주입합니다. 자세한 아키텍처와 4K 데모 파이프라인은 [`README.en.md`](./README.en.md) 및 [`AGENTS.md`](../AGENTS.md)를 참고하세요. 라이선스: [MIT License](../LICENSE).

# Star 추이

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
