---
name: tickside
description: 台股看盤瀏覽器擴充功能：原生桌面金融工具的精緻度，裝在 popup 與 side panel 裡的行情表。
colors:
  background: "oklch(0.993 0.001 260)"
  surface: "oklch(1 0 0)"
  surface-sunken: "oklch(0.962 0.003 260)"
  surface-raised: "oklch(1 0 0)"
  overlay: "oklch(0.2 0.01 260 / 0.4)"
  foreground: "oklch(0.23 0.008 260)"
  muted-foreground: "oklch(0.47 0.01 260)"
  subtle-foreground: "oklch(0.51 0.008 260)"
  border: "oklch(0.925 0.003 260)"
  border-strong: "oklch(0.86 0.005 260)"
  input: "oklch(0.88 0.004 260)"
  ring: "oklch(0.58 0.15 255)"
  primary: "oklch(0.55 0.15 255)"
  primary-foreground: "oklch(0.99 0 0)"
  accent: "oklch(0.955 0.004 260)"
  accent-foreground: "oklch(0.23 0.008 260)"
  selection: "oklch(0.89 0.05 255)"
  selected: "color-mix(in oklab, oklch(0.55 0.15 255) 12%, oklch(0.993 0.001 260))"
  danger: "oklch(0.55 0.2 15)"
  danger-soft: "oklch(0.95 0.03 15)"
  warning: "oklch(0.7 0.15 70)"
  warning-soft: "oklch(0.96 0.05 85)"
  info: "oklch(0.58 0.14 250)"
  info-soft: "oklch(0.95 0.03 250)"
  up: "oklch(0.55 0.21 27)"
  down: "oklch(0.52 0.14 150)"
  flat: "oklch(0.52 0 0)"
  up-soft: "color-mix(in oklab, oklch(0.55 0.21 27) 14%, oklch(1 0 0))"
  down-soft: "color-mix(in oklab, oklch(0.52 0.14 150) 14%, oklch(1 0 0))"
  limit-up: "oklch(0.55 0.21 27)"
  limit-up-foreground: "oklch(1 0 0)"
  limit-down: "oklch(0.52 0.14 150)"
  limit-down-foreground: "oklch(1 0 0)"
  heat-up-1: "color-mix(in oklab, oklch(0.55 0.21 27) 18%, oklch(1 0 0))"
  heat-up-2: "color-mix(in oklab, oklch(0.55 0.21 27) 40%, oklch(1 0 0))"
  heat-up-3: "color-mix(in oklab, oklch(0.55 0.21 27) 65%, oklch(1 0 0))"
  heat-up-4: "oklch(0.55 0.21 27)"
  heat-down-1: "color-mix(in oklab, oklch(0.52 0.14 150) 18%, oklch(1 0 0))"
  heat-down-2: "color-mix(in oklab, oklch(0.52 0.14 150) 40%, oklch(1 0 0))"
  heat-down-3: "color-mix(in oklab, oklch(0.52 0.14 150) 65%, oklch(1 0 0))"
  heat-down-4: "oklch(0.52 0.14 150)"
  chart-grid: "oklch(0.945 0.003 260)"
  chart-axis: "oklch(0.47 0.01 260)"
  chart-crosshair: "oklch(0.6 0 0)"
  candle-up: "oklch(0.55 0.21 27)"
  candle-down: "oklch(0.52 0.14 150)"
  volume-up: "color-mix(in oklab, oklch(0.55 0.21 27) 45%, transparent)"
  volume-down: "color-mix(in oklab, oklch(0.52 0.14 150) 45%, transparent)"
  series-1: "oklch(0.7 0.15 75)"
  series-2: "oklch(0.6 0.15 250)"
  series-3: "oklch(0.6 0.2 320)"
  series-4: "oklch(0.65 0.12 200)"
  series-5: "oklch(0.55 0.12 50)"
  series-6: "oklch(0.55 0.02 270)"
typography:
  headline:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: "1.625rem"
    fontFeature: "tnum"
  title:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
    fontFeature: "tnum"
  body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.125rem"
    fontFeature: "tnum"
  label:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
    fontFeature: "tnum"
  caption:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: "0.875rem"
    fontFeature: "tnum"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  "0.5": "2px"
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
components:
  search-field:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "32px"
  search-field-focus:
    backgroundColor: "{colors.surface}"
  index-tile:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    padding: "8px 12px"
  index-tile-hover:
    backgroundColor: "{colors.accent}"
  group-tab:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "24px"
  group-tab-active:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.foreground}"
  view-menu-trigger:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 4px 0 8px"
    height: "24px"
  column-header:
    backgroundColor: "{colors.background}"
    textColor: "{colors.subtle-foreground}"
    typography: "{typography.caption}"
    padding: "0 12px"
    height: "24px"
  watchlist-row:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    padding: "0 12px"
    height: "44px"
  watchlist-row-hover:
    backgroundColor: "{colors.accent}"
  price-cell:
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    padding: "0 4px"
  price-cell-limit-up:
    backgroundColor: "{colors.limit-up}"
    textColor: "{colors.limit-up-foreground}"
  price-cell-limit-down:
    backgroundColor: "{colors.limit-down}"
    textColor: "{colors.limit-down-foreground}"
  row-more-button:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.subtle-foreground}"
    rounded: "{rounded.md}"
    size: "24px"
  row-more-button-hover:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
  menu:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "4px"
  menu-item:
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "28px"
  menu-item-highlighted:
    backgroundColor: "{colors.accent}"
  menu-item-danger:
    textColor: "{colors.danger}"
  menu-item-danger-highlighted:
    backgroundColor: "{colors.danger-soft}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-ghost:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-ghost-hover:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
  button-ghost-sm:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "24px"
  status-bar:
    backgroundColor: "{colors.background}"
    textColor: "{colors.subtle-foreground}"
    typography: "{typography.caption}"
    padding: "0 6px 0 12px"
    height: "32px"
  notice:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
---

# Design System: tickside

本檔是 tickside **跨畫面視覺設計系統**的唯一來源：token、字級、間距、形狀、基礎元件與共享規則。實作在 `apps/extension/src/styles/main.css`；兩者不一致時以 build 為準並修正本檔。

**邊界**：各畫面的具體版面、欄位排列、計算公式與文案以程式碼與實際畫面為準，不在此重複記載。

## Overview

**Creative North Star: "安靜的行情表（The Quiet Tape）"**

tickside 看起來像一套成熟的原生桌面金融工具被縮進瀏覽器側邊：高密度、對齊精準、幾乎不出聲的行情表。辨識度來自排版、資訊組織與操作手感，不來自主題。介面上唯一大聲的是價格與損益的紅綠；其他一切（灰階、線條、藍色焦點）都退到它們後面。

結構是平面的。區塊之間用髮絲線與底色深淺區分，沒有卡片牆、沒有靜止陰影；只有浮在內容上方的選單與搜尋結果才有陰影。中性色帶極輕冷調（hue 260、彩度 ≤ 0.01），淺色與深色兩套主題同等完整，預設跟隨系統。

拒絕的方向（使用者確認）：紙質感、復古或報刊裝飾、卡片牆、裝飾性色彩、過度留白、平級四宮格儀表板，以及任何和紅綠漲跌語意競爭注意力的顏色。

**Key Characteristics:**

- 微冷調中性灰，淺色與深色兩套；唯一 UI 強調色是克制的藍，只用在焦點、選取與主要按鈕。
- 紅綠只代表價格、損益與市場方向，預設台灣慣例紅漲綠跌，可切換。
- 平面結構：髮絲線與底色深淺，陰影只給浮動層。
- 數字一律等寬（tabular figures）、右對齊；價格 600 字重。
- 13 px 內文、11 px 最小字級，對比下限 4.5:1。
- 以 container query 依面板寬度增減欄位。
- 動態只表達狀態（價格閃爍），尊重 `prefers-reduced-motion`。

## Colors

一套近乎無彩的冷灰，加上一個只管焦點的藍，以及只管價格與方向的紅與綠。元件只使用語意 token（如 `bg-surface`、`text-up`），所有主題與漲跌慣例只在 `main.css` 根元素一處切換。

### Primary

- **克制藍（Restrained Blue）**（`primary`、`ring`、`selection`、`selected`）：系統裡唯一有彩度的 UI 顏色。用在鍵盤焦點外框、輸入框聚焦邊框、拖曳落點指示線、文字選取、群組管理的核取方塊與選取列淡底，以及主要按鈕。目前選中的分頁用中性 `accent` 底，不用藍。

### Neutral

- **冷紙白 / 炭墨**（`background`、`foreground`）：頁面底色與主要文字；清單列直接坐在 `background` 上。
- **凹陷灰**（`surface-sunken`）：凹陷輸入欄位靜止底色與載入骨架。
- **白紙面 / 浮起面**（`surface`、`surface-raised`）：聚焦輸入框與浮動層（深色模式下 `surface-raised` 比底色亮一階）。
- **次要 / 極次要文字**（`muted-foreground`、`subtle-foreground`）：標籤與次要資訊／代號、表頭、狀態列、圖示。
- **髮絲線與懸停**（`border`、`border-strong`、`input`、`accent`、`accent-raised`）：1 px 分隔線與 hover 底；浮動層內高亮一律用 `accent-raised`。

### Market（行情色）

- **漲 / 跌 / 平**（`up`、`down`、`flat`）：由 `trendClass()` 依正負決定，0 與無值用 `flat`；漲跌一律同時帶正負號（U+2212 減號）。
- **淡漲 / 淡跌**（`up-soft`、`down-soft`）：價格閃爍、五檔量條、零軸走勢填色。
- **漲停 / 跌停**（`limit-up`、`limit-down`，各有 `-foreground`）：漲跌停價反白。
- **熱力階**（`heat-up-1…4`、`heat-down-1…4`）：熱力圖預留色階。

### Status

- **危險 / 警告 / 資訊**（`danger`、`warning`、`info`，各有 `-soft`）：只表示 app 狀態。**`warning` 不當文字色**（淺色對比僅 2.7:1），警示一律用 `warning` 圖示配中性文字。`danger` 只用在破壞性動作文字，不出現在數字旁。

### Chart

- **圖表結構**（`chart-grid`、`chart-axis`、`chart-crosshair`）、**K 棒與量**（`candle-up/down`、`volume-up/down`）、**疊加線**（`series-1…6`，刻意避開純紅純綠，供均線、比較線與本益比河流帶使用）。
- **型態的線**（選股的小圖與詳情頁〔技術〕相同）：走勢是 `series-2` 實線，突破價或跌破價是 `foreground` 虛線，粗 2 px（清單的小圖 1.5 px）。畫在有疊加線的 K 線圖上時，疊加線退到 45%（其中一條同色），圖例用同樣的實線與虛線當記號，沒畫出來時記號變灰。軸上的突破價標籤用 `border-strong` 底，比現價安靜。
- 圖表透過 `src/ui/chart/colors.ts` 讀取並轉換 CSS 變數；**數值文字不用 `series-*` 上色**（淺色 `series-1` 僅 2.7:1），圖例改用色線配 `foreground` 文字。

### Token 目錄

淺色值即 frontmatter；深色值套用在 `<html class="dark">`。`color-mix` 衍生 token 在深色主題沿用同一公式。

| 群組 | Token | 淺色 | 深色 | 用途 |
|---|---|---|---|---|
| 表面 | `background` | `oklch(0.993 0.001 260)` | `oklch(0.175 0.004 260)` | 頁面底色、清單列、釘選格 |
| | `surface` | `oklch(1 0 0)` | `oklch(0.195 0.004 260)` | 聚焦中的輸入框 |
| | `surface-sunken` | `oklch(0.962 0.003 260)` | `oklch(0.225 0.005 260)` | 搜尋框與輸入欄靜止底、載入骨架 |
| | `surface-raised` | `oklch(1 0 0)` | `oklch(0.235 0.005 260)` | 選單、搜尋結果等浮動層 |
| | `overlay` | `oklch(0.2 0.01 260 / 0.4)` | `oklch(0 0 0 / 0.6)` | 遮罩（預留） |
| 文字 | `foreground` | `oklch(0.23 0.008 260)` | `oklch(0.95 0.003 260)` | 主要文字、價格 |
| | `muted-foreground` | `oklch(0.47 0.01 260)` | `oklch(0.72 0.008 260)` | 標籤、未選取分頁、次要標題 |
| | `subtle-foreground` | `oklch(0.51 0.008 260)` | `oklch(0.64 0.008 260)` | 代號、欄位標題、狀態列、placeholder、圖示 |
| 線條與焦點 | `border` | `oklch(0.925 0.003 260)` | `oklch(0.27 0.005 260)` | 所有髮絲線 |
| | `border-strong` | `oklch(0.86 0.005 260)` | `oklch(0.36 0.006 260)` | 走勢昨收虛線、中性標籤框、捲軸 |
| | `input` | `oklch(0.88 0.004 260)` | `oklch(0.32 0.006 260)` | outline 按鈕框線 |
| | `ring` | `oklch(0.58 0.15 255)` | `oklch(0.68 0.13 255)` | 焦點外框、聚焦邊框、拖曳落點線 |
| 互動 | `primary` / `primary-foreground` | `oklch(0.55 0.15 255)` / `oklch(0.99 0 0)` | `oklch(0.66 0.14 255)` / `oklch(0.16 0.01 260)` | 主要按鈕 |
| | `accent` / `accent-foreground` | `oklch(0.955 0.004 260)` / `oklch(0.23 0.008 260)` | `oklch(0.235 0.005 260)` / `oklch(0.95 0.003 260)` | hover、焦點列、選中分頁 |
| | `accent-raised` | `oklch(0.955 0.004 260)` | `oklch(0.3 0.006 260)` | 浮動層內高亮項與選中項 |
| | `accent-hover` | `foreground` 7% 混入 `accent`（oklab） | 10%（`--hover-step`） | 有底控制項的 hover；在使用處計算，浮動層內跟著 `accent-raised` |
| | `selection` | `oklch(0.89 0.05 255)` | `oklch(0.38 0.08 255)` | 文字選取 |
| | `selected` | `primary` 12% 混入 `background`（oklab） | 同公式 | 多選列、選中的多選按鈕的淡底 |
| | `selected-hover` | `foreground` 7% 混入 `selected`（oklab） | 10%（`--hover-step`） | 上面那些的 hover |
| 狀態 | `danger` / `danger-soft` | `oklch(0.55 0.2 15)` / `oklch(0.95 0.03 15)` | `oklch(0.68 0.18 15)` / `oklch(0.3 0.07 15)` | 破壞性動作文字與其高亮底 |
| | `warning` / `warning-soft` | `oklch(0.7 0.15 70)` / `oklch(0.96 0.05 85)` | `oklch(0.78 0.14 75)` / `oklch(0.32 0.06 75)` | 警示圖示、警告 toast |
| | `info` / `info-soft` | `oklch(0.58 0.14 250)` / `oklch(0.95 0.03 250)` | `oklch(0.7 0.12 250)` / `oklch(0.3 0.06 250)` | 一般提示（預留） |
| 行情 | `up` | `oklch(0.55 0.21 27)` | `oklch(0.7 0.18 25)` | 漲（`green-up` 時與 `down` 互換） |
| | `down` | `oklch(0.52 0.14 150)` | `oklch(0.72 0.15 150)` | 跌 |
| | `flat` | `oklch(0.52 0 0)` | `oklch(0.7 0 0)` | 平盤、無值 |
| | `up-soft` / `down-soft` | `up` / `down` 14% 混入 `surface`（oklab） | 同公式 | 價格閃爍、五檔條、零軸走勢填色 |
| | `limit-up` / `limit-down` | 等於 `up` / `down` | 等於 `up` / `down` | 漲跌停反白底 |
| | `limit-*-foreground` | `oklch(1 0 0)` | `oklch(0.16 0 0)` | 漲跌停反白文字 |
| | `heat-up-1…4` / `heat-down-1…4` | 18% / 40% / 65% 混入 `surface`、4 = 原色 | 同公式 | 熱力圖色階（預留） |
| 圖表 | `chart-grid` / `chart-axis` / `chart-crosshair` | `oklch(0.945 0.003 260)` / `muted-foreground` / `oklch(0.6 0 0)` | `oklch(0.24 0.004 260)` / `muted-foreground` / `oklch(0.55 0 0)` | 格線、座標軸、十字線 |
| | `candle-up` / `candle-down` | 等於 `up` / `down` | 同左 | K 棒 |
| | `candle-up-body` | 等於 `candle-up` | 同左 | 漲 K 棒實體（低調模式為 transparent，即空心） |
| | `volume-up` / `volume-down` | `up` / `down` 45% 混入 transparent | 同公式 | 成交量柱、成長率長條 |
| | `series-1…6` | `oklch(0.7 0.15 75)`、`oklch(0.6 0.15 250)`、`oklch(0.6 0.2 320)`、`oklch(0.65 0.12 200)`、`oklch(0.55 0.12 50)`、`oklch(0.55 0.02 270)` | `oklch(0.8 0.14 80)`、`oklch(0.72 0.13 250)`、`oklch(0.72 0.17 320)`、`oklch(0.76 0.11 200)`、`oklch(0.7 0.12 55)`、`oklch(0.7 0.02 270)` | 均線、比較線、本益比河流帶 |

### 主題切換與對比

- `.dark` 與 `data-trend="green-up"` **只能設在 `<html>` 上**（衍生 token 在根元素計算）。
- **低調模式**（`settings.workMode` → `<html data-mode="work">`）：上班時讓旁人看不出在看股票（使用者 2026-12-21：「看不出這是股票的方向」）。整套換成 **terminal 主題**：
  - **全域（純 CSS）**：中性色（chroma 0，主色藍改成深灰）、等寬系統字型（`ui-monospace`、Menlo、Consolas，CJK 落回系統字型；`@theme inline` 會展開 `--font-sans`，所以直接設 `font-family`）、直角。`up`／`down`／`flat` 為中性灰（漲深、跌淺），方向靠正負號，漲 K 棒空心。`series-*` 疊加線不改，否則分不出各條均線。
  - **自選首頁是偽裝本身**：`WatchlistPanel` 的資料與欄位邏輯照用，只把表格換成 `TerminalTable`（`top` 式文字表格：欄位跟著使用者的檢視，欄名換成不帶市場用語的英文縮寫、hover 顯示中文；走勢圖用 `▁…█` 字元；量用英文 compact）。釘選列換成 `top - 時間 load …` 狀態列，下方是當天提醒的 `WARN` log，搜尋列是 `$ grep` 提示字，頁尾區塊是 `watch／sect／rank／acct`。族群寬度、注意／處置、延長盤提示在 terminal 中不顯示；列不能拖曳，改順序用 Alt+↑↓／Home／End（和一般表格相同）。
  - **代稱**（`workAlias`，預設開，使用者 2026-12-21 要求可選）：每檔由 `InstrumentId` 雜湊出固定的服務名稱（`domain/work-alias.ts`，例如 `north-api-7f3`，像 pod 名稱），免設定、跨電腦一致，也不隨所在群組改變（約 130 萬個名字，20 檔的群組撞名機率約 0.02%；萬一撞名，同畫面依 id 順序加 `-2`）。游標所在列（或鍵盤焦點列）才露出真名與代號。群組分頁改成 `0:*`、`1:-` 編號，hover 顯示群組名；提醒 toast 也用代稱。
  - **其他頁面不偽裝**（使用者 2026-12-21：「列表頁就好」），只套主題；圖表、中文標籤照常。`workCoverAway`（預設關）：側邊欄中游標離開 0.4 秒後蓋上 terminal 自選，移回立刻恢復；只在那時才掛載，輪詢成本與待在自選頁相同。取代原本的模糊（使用者：模糊的畫面本身可疑）。
  - 遮帳務金額（`workMaskAmounts`）、工具列不顯示數字（`workHideBadge`）照舊；工具列圖示在低調模式換成背景程式畫的灰底 `>_`（`platform/background-apis.ts`）。側邊欄頂端那列由 Chrome 繪製，Side Panel API 改不了標題與圖示（2026-12-21 查官方文件）；它顯示 manifest 的 `short_name`，所以 `short_name` 設為 `tickside`，不帶「看盤」字樣（使用者 2026-12-21 實測確認；商店名稱 `name` 不變）。那列的「T」圖示執行時換不了，維持原樣。
  - **只存在這台電腦**（`chrome.storage.local` 的 `work`，使用者 2026-12-21 裁決），不跟著 `settings` 同步。
  - **切換入口**：側邊欄頁尾最右是 `SquareTerminal` 按鈕（開著時反白，`aria-pressed`），取代「改回彈出視窗」，後者移進側邊欄的「⋯」；彈出視窗的頁尾仍是「在側邊欄開啟」，低調模式在它的「⋯」裡（使用者 2026-12-21 選定：低調模式主要用在一直開著的側邊欄，頁尾不再加寬）。
  - 不做：冒充 Gmail 等品牌介面（Chrome Web Store〈Impersonation〉政策）；「資料更新時局部清楚」「自訂遮罩」「文字淡化」（只要自己瞄得到，旁人也瞄得到，軟體分不出是誰在看；淡化效果只是推論）。
- 11–12 px 文字與數字對 `background` 與 `accent`（hover 列）對比下限為 **4.5:1**（淺色 `up` 4.7:1、`down` 4.5:1、`subtle-foreground` 5.0:1；深色均 ≥ 5.0:1；`selected` 上 `subtle-foreground` 淺 4.8:1／深 5.0:1）。

### Named Rules

- **The Semantic-Only Rule.** 元件只用語意 token，不寫調色盤原色；缺 token 先補進 `main.css` 與本檔。
- **The Price-Only Red/Green Rule.** 紅綠只用於三類「有方向性」的金融數值：① 價格、報酬、損益（含帳務未實現／已實現／今日損益與報酬率）；② 市場與籌碼方向（內外盤、委買賣、漲跌與新高新低家數、站上／跌破均線家數、法人與主力買賣超、期貨淨多空與增減、選擇權偏多偏空）；③ 公司成長方向（營收／EPS 成長率、轉盈／轉虧、填息進度，依顯示值判斷，0.0% 與「續虧」不上色）。金額、市值、成本、股利、餘額、比率、價差、折溢價、權重、估值區間（本益比河流）、交易動作字樣（買進／賣出）與 app 狀態一律不上漲跌色。
- **The Blue-Means-Focus Rule.** 藍色只用於焦點、選取與主要按鈕，不做裝飾、標題或分類標記。
- **The Oklab Mix Rule.** 由 `up` / `down` 衍生的混合色一律用 `color-mix(in oklab, …)`，避免 `in oklch` 讓綠色偏黃。

## Typography

- **Body Font:** `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif`（零下載系統字，不另用等寬字體）。

### Hierarchy

根字級 16 px（對齊 4 px rem 格線），`body` 設 13 px：

| Token | 大小 / 行高 | 角色 | 用途 |
|---|---|---|---|
| `text-2xs` | 11 px / 14 px | Caption | 代號、狀態、欄位標題、狀態列、單位、副標與註腳 |
| `text-xs` | 12 px / 16 px | Label | 分頁、漲跌幅（500）、次要數字欄、toast、空狀態 |
| `text-sm` | 13 px / 18 px | Body | 內文、名稱（500）、輸入框、選單、按鈕 |
| `text-base` | 14 px / 20 px | Title | 清單與釘選格價格、合計列主要數字（600） |
| `text-xl` | 20 px / 26 px | Headline | 單頁唯一主數字：詳情大字價格、單檔帳務未實現、分組平均漲跌（600） |

- **字重只用三階**：400 一般、500 名稱／選中分頁／排序表頭／漲跌幅、600 主要價格與合計。

### Named Rules

- **The Tabular Figures Rule.** 全域 `tabular-nums`，不可關閉；每 5 秒報價更新不能讓欄位晃動。
- **The Weight-Before-Size Rule.** 清單層級靠字重（600 vs 500 vs 400）拉開，而不是放大字級。
- **The 11 px Floor Rule.** `text-2xs`（11 px）是最小字級，不用更小的任意值。

## Layout

- **一套版面服務兩種外殼**：popup 固定 400 × 560 px；side panel 寬度可拖曳（約 320–640 px）、高度滿視窗。頂部搜尋與底部 32 px 狀態列固定，只有主體捲動（例外：詳情頁雙區各自捲動；選股條件頁只捲調整區上面的清單）。
- **4 px 格線與固定高度**：常用高度為 24 px（表頭、分頁、小按鈕）、28 px（選單項、小標題）、32 px（搜尋、標準按鈕、狀態列、子分頁列、緊湊整理列）、40 px（頂部分頁列）、44 px（行情列）。
- **Container query 門檻**：響應式一律用 `@container` 與 rem 門檻（常用 `21rem`、`22rem`、`30rem`、`32rem`、`36rem`），單一儲存格或標題區使用具名容器（如 `@container/name`、`@container/list`）。
- **資訊主次原則**：先問這一頁要回答使用者什麼，再定主次；同一寬度下每個數字只出現在一個位置，讓位的次要數字在 hover、展開列或下一層補回（不堆平級四宮格）。

### Named Rules

- **The One Gutter Rule.** 所有區塊水平內距一律 12 px（`px-3`），確保左緣垂直對齊。
- **The Container-First Rule.** 響應式一律用 `@container` 與 rem 門檻，不用 `sm:`、`md:` 等視窗斷點。

## Elevation & Depth

系統是平面的。層次只用髮絲線（1 px `border`）、底色深淺（`background` → `surface-sunken` → `accent`）與深色模式的 `surface-raised` 表達；沒有卡片牆、沒有靜止陰影。

### Shadow Vocabulary

- **浮動層**（`shadow-lg`）：選單與搜尋結果，搭配 1 px `border` 與 `surface-raised`。
- **拖曳落點線**（`inset 0 2px 0 var(--ring)` 或底緣）：2 px 藍線標示拖放落點。

### Named Rules

- **The Flat-By-Default Rule.** 靜止內容沒有陰影，只有浮在內容上方且可關閉的層才有陰影。

## Shapes

- `radius-sm`（4 px）：漲跌停反白、閃爍底、排序鈕、中性狀態標籤、骨架。
- `radius-md`（6 px）：搜尋框、按鈕、分頁、選單項、就地確認框。
- `radius-lg`（8 px）：浮動層（選單、搜尋結果）。
- 清單列、表頭、釘選格皆為直角滿版，以髮絲線分隔，不用 pill 或全圓角。圖示一律用 Lucide 線條圖示（控制項內 14 px、搜尋 16 px、排序與小標示 12 px）。

## Components

元件手感是「精確、安靜、立即」：靜止時盡量無框無底，hover 出現 `accent` 底，焦點出現藍色 `ring`。以下只記跨畫面共用的基礎元件與系統模式；各頁面實作細節見 `apps/extension/src/features/`。

### Buttons

- **Shape:** 6 px 圓角，內容間距 4 px，`transition-colors`；所有可點控制項於 `main.css` 設手形游標。
- **Primary:** `primary` 底、`primary-foreground` 字，高 32 px、左右 12 px、13 px 字。
- **Ghost / Outline / Icon:** Ghost 無底、`muted-foreground` 字，hover 變 `accent` 底；Outline 加 1 px `input` 框；Icon 為 24 × 24 px；小尺寸（`sm`）高 24 px、12 px 字。
- **Hover：** 每個能按的東西都要看得出 hover。靜止無底的用 `accent`；**本來就有底的**（欄位、標籤、按下中的鈕、選單裡選中的項目）用 `accent-hover`，因為 `accent` 和它們的底色肉眼分不出來。改完要比對靜止與 hover 的截圖，不能只看 class。
- **Focus / Disabled:** `focus-visible` 2 px `ring`；停用 50% 不透明度。

### Inputs / Fields

- **凹陷輸入欄：** 高 32 px、6 px 圓角、靜止時 `surface-sunken` 底與透明框線；聚焦時變 `surface` 底加 `ring` 框線（搜尋框、提醒／交易表單共用）。
- **欄位還是工具（使用者 2026-12-28）：** 要按「儲存」才算數的編輯頁（提醒、交易、設定）用有底的欄位；一改就有結果的工具列（選股、排行、清單的排序與檢視）**靜止時無底**，用字、圖示和位置分主次，hover 才出現底色。把工具做成欄位，會像一張還沒送出的表單。`SelectField` 用 `look="field"`／`look="tool"` 區分，自己做的觸發鈕用同一組 `selectTrigger`。
- **可移除的標籤（`RemovableChip`）：** 高 24 px、`accent` 底，代表「已經選了」；右側的 × 有自己的 hover。只放選了就沒有別的可以改的東西；帶設定、又會越選越多的（選股條件）放進自己的一頁。
- **選項多、又各有設定時換一頁，不用浮動層（使用者 2026-12-28）：** 先選再調。原本的頁面只留固定一行摘要，放不下的收成「+N」，按下進那一頁。
- **「我選的」和「有什麼可選」是同一頁的分頁（使用者 2026-12-30）：** 兩者要的排法相反，所以各有各的列，但切換不換頁，返回一次就回到原本的地方。
  - **我選的**（第一個分頁）：一項一列，名稱下面用一句話寫出它的設定，右側 × 拿掉，都能復原。
  - **有什麼可選**：一列兩個，反向的放同一列、偏多的在左；沒有外框也沒有空的勾選框，數字靠右對齊。名稱不能截斷，放不下時讓位的是數字（hover 補回）。
- **調整區固定在底部，不在清單裡展開（使用者 2026-12-30）：** 展開會推走使用者正要按的下一列。選好的排成一行標籤，按一個就在下面調它；平常收成一行，打開後高度由使用者拖曳，在項目之間切換時高度與標籤位置都不變。它是版面的一部分：髮絲線隔開，沒有陰影與遮罩。會忽然出現的訊息放在它上面，不推動它。
  - 拖曳把手用 `role="separator"`，方向鍵、Home、End 也能調；高度要記住，並替上面的清單留下至少幾列。
  - 問句已經講清楚要什麼，不再重複那項的說明句。
- **頁內搜尋：** 頁面自己有東西要搜時（選股條件），標題列的放大鏡與 `/` 都屬於它（`useOwnSearch`），不同時出現股票搜尋；輸入框站在標題的位置，不多佔一列。
- **設定給常用值按，不是先給輸入框（使用者 2026-12-30）：** 一個問題一組選項，最後是「自己填」；很少改的收進「更多設定」；要一起看才有意義的數字（一段範圍、MACD 的三個天數）才直接用輸入框。
- **術語照用，操作才簡化（使用者 2026-12-30）：** 股票用語（多頭排列、KD 黃金交叉、買超）維持原樣；我們自己的規則（加分、檔數怎麼算）寫出白話；同一個畫面有兩種檔數時，欄頭要寫出是哪一種（「單獨符合檔數」）。
- **選中的樣子：** 可以同時選好幾個的格子用 `selected` 淡底、名稱 500 加勾號；單獨一個開關用勾選框（14 px，選中 `primary` 底）；只能選一個的都用 `accent` 底加 500：分頁、單選、一組常用值與自己填的值。藍底只給多選。
- **分類多到要換行的分頁：** 每格等寬、文字靠左對齊，整格都能按（使用者 2026-12-30）；22rem 以下最長的那一欄可以稍寬，兩排仍逐欄對齊。
- **先看一句結論（選股）：** 靠大小、字重與間距分主次，不靠外框、色塊或橫線；結果以一句結論開頭。橫線只屬於清單（表頭與列）。第一層只放目前的選擇（使用者 2026-12-28）。
- **設定頁一項一列（使用者 2026-12-31）：** 左邊名稱，下面最多一句說明，右邊是狀態與控制項（`SettingRow`／`SettingCheckRow`）；新增一個設定就是多一列。有細項的設定推進自己的一頁，不在列裡展開；主頁那一列留下開關，說明句寫出目前開了哪些細項。
  - 同一列有「進子頁」和「開關」時，是並排的兩個控制項：文字區是按鈕，名稱後面接 `ChevronRight`；右邊是勾選框。各有自己的 hover 與 Tab 停點。
- **表單結構：** 編輯頁（提醒、交易）採左欄標籤、凹陷欄位、底部黏住摘要句與動作列，不用 modal。

### Navigation

- **區塊頂部分頁（群組／帳務／週期／子分頁）：** 24 px 高、6 px 圓角、12 px 字，選中為 `accent` 底＋500 `foreground`（中性底，不用藍）。分頁上會變的數字要固定留位置（`SegmentedControl` 的 `count`），數字出現時不能把別的分頁推走。
- **詳情底線分頁：** 高 36–37 px、12 px 字，選中為 500 `foreground` 加 2 px `foreground` 底線壓在髮絲線上。
- **推進頁標題列（`PageHeader`）：** 黏在捲動區頂端（`--page-header-height`），下方若有黏性表頭則緊接其下。

### Menus

- 浮動容器：`surface-raised` 底、1 px `border`、8 px 圓角、4 px 內距、`shadow-lg`；選項高 28 px、6 px 圓角，高亮一律用 `accent-raised`（破壞性選項用 `danger` 字＋`danger-soft` 底）。
- 選中的項目左側打勾；項目本身帶圖示、排成多欄而沒有打勾的位置時，用 `accent-raised` 底加 500。
- 按鈕背後的一個小問題（例如加到哪個群組）用 `PanelPopover`，表面和選單相同。浮動層裡放控制項時加 `on-raised`（`PanelPopover` 已加），欄位與 hover 底才會改用 `accent-raised`：深色的 `surface-sunken` 和浮起面幾乎同色。

### Signature: 行情列與表格

- **行情列（自選、市場清單、帳務部位）：** 44 px 高、直角滿版、髮絲線分隔；名稱欄靠左截斷、數字欄右對齊；漲跌停價以 `limit-*` 反白（負邊距抵銷內距，對齊欄緣）；列操作「⋯」疊於名稱右端，靜止透明、hover／焦點才出現。每列附一張 K 線圖的清單（選股）高 64 px，數字改成一欄直排，其餘動作相同。
- **清單的頭：** 黏在捲動區頂端，上下各一條髮絲線。有欄位標題的高 24 px；放排序與檢視工具的高 32 px，左邊寫資料日期。
- **合計列：** 置於表格第一列，數字字重比明細高一階（600 vs 500），靠位置與「合計」區分，不另加底色帶。
- **數字表格（籌碼、基本、帳務）：** 單位寫在欄位標題第一格（「單位 張／億元／元」）；同一欄達百萬級時整欄切「萬」，不逐格混用；歷史表格先給第一段，底部「展開／載入更早」為 28 px 整列文字鈕。

### Signature: 狀態標記、資料時效與延長時段

- **中性狀態標籤（`FlagTag`，注意／處置／注意累計）：** 11 px `foreground`、1 px `border-strong`（將處置為虛線）、4 px 圓角、高 14 px；不用紅綠、不用 `warning`、不用藍。窄格放不下時標籤讓位（保留給 hover 與讀屏），不擠掉代號。
- **特徵標籤（`StockTags`，詳情頁標題下）：** 11 px 500、4 px 圓角、沒有外框，和交易所公告的 `FlagTag`（有框、中性）分開。偏多用 `up` 字配 8% 底、偏空用 `down`，沒有方向的用 `accent` 底。**只寫名稱**，天數、倍數、日期、月份都在 hover 與展開後（使用者 2026-12-23）；同一類只留一個，最多三個，其餘收成「+N」。沒有特徵就沒有這一行。點標籤到對應的圖或表，箭頭展開全部，依偏多、偏空、中性分組。
- **盤後與延遲資料：** 區塊標題列右側必標資料所屬日期（「12/4 資料」或「13:30 更新」），盤中不假裝是今天；超過公布時刻仍未更新用 `warning` 圖示加中性文字。
- **美股延長時段：** 主數字維持正規收盤，延長時段（盤前／盤後／夜間）另起一行，降為 11 px 400（時段 `subtle-foreground`、價 `muted-foreground`、漲跌幅帶漲跌色），成交時間一律顯示台北時間。

### 刪除的確認與 Toast

- **預設立即執行＋復原：** 一般刪除立即生效，由底部共用 `ToastHost` 提供 6 秒「復原」鈕（一般訊息 3 秒）。有黏底動作列的頁面透過 `--page-footer-height` 讓 toast 浮在其上。
- **就地確認例外（`InlineConfirm`）：** 僅用於復原擋不住同步損失的操作——刪除整檔庫存紀錄、刪除有商品的群組，以及以備份取代現有資料。就地取代原位置（不開 dialog），寫出後果與跨電腦同步影響，預設焦點在「取消」、Esc 取消；確認後仍保留復原 toast（以備份取代沒有復原，訊息要說明）。
- **一次加入很多檔：** 先在浮動層說明幾檔、加到哪個群組、放不放得下，按了才加入（使用者 2026-12-28）；之後照樣有復原。

### 提示與可發現性（使用者裁決 2026-12-08）

1. **僅圖示按鈕**必須有提示（tooltip 與 `aria-label` 同文）；有文字標籤不重複提示。
   - 提示一律用 `ui/tooltip/Tooltip.ts` 包住元素，不用瀏覽器原生的 `title`（使用者 2026-12-22）。樣式和選單相同（`surface-raised`、髮絲框、`shadow-lg`），11 px、最寬 256 px、沒有進場動畫。
   - 停留 0.5 秒才出現；按下、按鍵、捲動或離開就收起。整列或整區的提示跟著游標的位置，不放在整塊的正中間。
   - 提示和元素看得到的文字完全相同時，只在文字被截斷時才出現。
2. **隱藏操作**（雙擊、拖曳、右鍵、快捷鍵）必須有一條看得見的替代路徑或 hover 線索。表頭排序的 ⇅ 常駐淡色（hover 轉全色），容器窄於 22 rem 時才退回只在 hover 時出現。
3. **縮寫、衍生數字、狀態標記**在 hover 說明定義與口徑。
4. **窄寬度省略的資訊**在 hover（與讀屏）補回。
5. **狀態與等待訊息**寫白話（看到什麼、能做什麼、要等多久），不暴露底層機制（限流數字、session、端點）。
6. **功能引導（[ADR 0023](docs/decisions/0023-onboarding-hints.md)）**：入口不明顯時，先把入口改明顯；改不了才用氣泡（`ui/hint/HintBubble.vue`）。
   - 氣泡要綁在「代表需要」的行為上觸發，不用隨意的「第 N 次進來」。
   - 只出現一次；使用者自己用過該功能就作廢。
   - 同時最多一個；在氣泡外按一下或按 Esc 就關閉。
   - 不是 modal、不搶焦點、沒有進場動畫。
   - 樣式和選單相同：`surface-raised`、髮絲框、`shadow-lg`。
7. **需要解讀的圖表與數字**（使用者 2026-12-22）：標題旁放「?」（`ui/help/HelpTip.vue`），按下才展開，依序寫「回答什麼問題 → 看到什麼代表什麼 → 什麼時候不準」。
   - 只給看得到數字、卻不知道代表什麼的區塊；一看就懂的不放。
   - 用白話，寫成「通常看成」，不寫成買賣建議。定義與算法仍放在 hover 和圖下方的小字，不在這裡重複。
8. **文案寫成投資人會說的話**（使用者 2026-12-22）：不把程式檢查的條件翻成中文。「外資連買 8 天」可以，「外資、投信都沒有連續 3 天以上買超」不行。門檻與定義放在 hover。沒有事就不顯示，不列出「檢查過、沒發現」的項目；資料沒抓到則要說。
9. **狀態句**（`features/instrument-detail/StateLine.vue`）：區塊頂端用一兩句話先講結論，表格留在下面當佐證。使用者自己看得出來，不代表不用幫他總結（使用者 2026-12-23）。目前用在個股籌碼（四個子分頁共用一句）、台指期法人、站上均線家數。
   - 13 px，重點用 600 與 `foreground`，其餘 `muted-foreground`。寫事實與它們是否同方向，不用漲跌色，不預測；「代表什麼」留在「?」。

### 動態

- **價格閃爍：** 成交價變動時以 `up-soft` / `down-soft` 淡回透明（0.8 秒 ease-out）；`prefers-reduced-motion` 時關閉。
- **骨架與 hover：** 骨架用 `animate-pulse`（reduced-motion 關閉）；底色與文字色用 `transition-colors`（150 ms）。不做進場動畫或裝飾性動畫。

## Do's and Don'ts

### Do:

- **Do** 只用語意 token；需要新顏色時先加進 `main.css` 與本檔的 Token 目錄。
- **Do** 讓所有數字等寬、右對齊；價格用 14 px、600。
- **Do** 漲跌同時帶正負號（U+2212 減號）或箭頭，不只靠紅綠。
- **Do** 用 `color-mix(in oklab, …)` 從 `up` / `down` 衍生行情色。
- **Do** 把 `.dark` 與 `data-trend` 設在 `<html>` 上。
- **Do** 以 12 px 水平邊距、4 px 格線與 24 / 28 / 32 / 44 px 的元件高度排版。
- **Do** 用 `@container` 與 rem 門檻增減欄位，窄格放不下時優先讓位次要資訊並於 hover 補回。
- **Do** 用髮絲線與底色深淺區分區塊；陰影只給浮動層，浮動層高亮用 `accent-raised`。
- **Do** 確認 11–12 px 文字在 `background` 與 `accent` 上都有至少 4.5:1 對比（淺深兩套）。
- **Do** 讓動態只表達狀態，並在 `prefers-reduced-motion: reduce` 時關閉。

### Don't:

- **Don't** 寫調色盤原色類別（`bg-red-500`、`text-gray-400`）或任意色值。
- **Don't** 用 `up` / `down` 的紅綠表示錯誤、成功、交易動作或 app 狀態；也不用 `warning` 當文字色。
- **Don't** 用藍色（`primary`、`ring`）做焦點、選取與主要按鈕以外的裝飾或分類標記。
- **Don't** 用 `color-mix(in oklch, …)` 混合行情色；綠色會偏黃。
- **Don't** 在子元素上設定 `.dark` 或 `data-trend`。
- **Don't** 用卡片牆包住清單、給靜止內容加陰影、或開 modal dialog 做表單與確認。
- **Don't** 用 `sm:`、`md:` 等視窗斷點做面板寬度響應。
- **Don't** 使用小於 11 px 的字級，或下載網路字體。
- **Don't** 加紙質感、復古、報刊裝飾、進場動畫或任何和紅綠搶注意力的裝飾色。
