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

本檔是 tickside 視覺系統的唯一來源：色彩、字級、間距、圓角、元件樣式與完整的 token 目錄。實作在 `apps/extension/src/styles/main.css`（本檔其他 `src/` 路徑也都相對於 `apps/extension/`）；兩者不一致時，以實際 build 為準並修正本檔。frontmatter 是淺色主題的正規值，深色值列在下方「Token 目錄」。

## Overview

**Creative North Star: "安靜的行情表（The Quiet Tape）"**

tickside 看起來應該像一套成熟的原生桌面金融工具被縮進瀏覽器側邊：一張高密度、對齊精準、幾乎不出聲的行情表。辨識度來自排版、資訊組織與操作手感，不來自主題。介面上唯一大聲的東西是價格變動的紅與綠；其他一切（灰階、線條、藍色焦點）都退到它們後面。

結構是平面的。區塊之間用髮絲線與底色深淺區分，沒有卡片、沒有陰影卡片牆；只有浮在內容上方的選單與搜尋結果才有陰影。中性色帶極輕的冷調（hue 260、彩度 ≤ 0.01），讓所有灰色讀起來是同一家族；淺色與深色兩套主題同等完整，預設跟隨系統。

密度是刻意的：16 px 根字級、13 px 內文、44 px 列高，在 400 px 寬的 popup 裡放得下名稱與三個數字欄，在 640 px 的 side panel 裡則展開更多欄位，靠 container query 而不是視窗斷點。所有數字等寬、右對齊，每 5 秒更新時版面不跳動。

拒絕的方向（使用者確認）：紙質感、復古或報刊裝飾、卡片牆、裝飾性色彩、過度留白，以及任何和紅綠漲跌語意競爭注意力的顏色。

**Key Characteristics:**

- 微冷調中性灰，淺色與深色兩套；唯一的 UI 強調色是克制的藍，只用在焦點、選取與目前狀態。
- 紅綠只代表價格與方向（範圍見 The Price-Only Red/Green Rule），預設台灣慣例紅漲綠跌，可切換。
- 平面結構：髮絲線與底色深淺，陰影只給浮動層。
- 數字一律等寬（tabular figures）、右對齊；價格 600 字重。
- 13 px 內文、11 px 最小字級，對比下限 4.5:1。
- 以 container query 依面板寬度增減欄位。
- 動態只表達狀態（價格閃爍），尊重 `prefers-reduced-motion`。

## Colors

一套近乎無彩的冷灰，加上一個只管焦點的藍，以及只管價格與方向的紅與綠。

元件只使用語意 token（Tailwind 類別如 `bg-surface`、`text-up`、`border-border`），每個 token 在 `@theme inline` 對應一組 `--color-*`，所以主題與漲跌慣例只在 `main.css` 一處切換。

### Primary

- **克制藍（Restrained Blue）** (`primary`；焦點色 `ring` 是同色相略亮的版本)：系統裡唯一有彩度的 UI 顏色。用在鍵盤焦點外框、輸入框聚焦邊框、群組改名輸入框的邊框、拖曳排序的落點指示線、文字選取底色（`selection`）、群組管理的核取方塊與選取列的淡底（`selected`），以及主要按鈕。首頁目前沒有主要按鈕；「目前狀態」（例如選中的群組分頁）用中性的 `accent` 底色表示，不用藍。

### Neutral

- **冷紙白 / 炭墨（Cool Paper / Graphite Ink）** (`background`、`foreground`)：頁面底色與主要文字。清單列直接坐在 `background` 上，沒有另一層卡片底。
- **凹陷灰（Sunken Grey）** (`surface-sunken`)：凹進去的區塊，目前是搜尋框靜止時的底色與載入骨架。
- **白紙面 / 浮起面** (`surface`、`surface-raised`)：`surface` 是聚焦中的輸入框與改名輸入框；`surface-raised` 是選單、搜尋結果等浮動層（深色主題下它比 `background` 亮一階，是深色模式裡唯一的「高度」線索）。
- **次要 / 極次要文字** (`muted-foreground`、`subtle-foreground`)：`muted` 給標籤、未選取的分頁、指數名稱；`subtle` 給代號行、欄位標題、狀態列、placeholder、圖示。
- **髮絲線** (`border`、`border-strong`、`input`)：`border` 是所有分隔線的預設（base layer 把 `*` 的 border-color 設為它）；`border-strong` 給走勢圖的昨收虛線與捲軸；`input` 給 outline 按鈕框線。
- **懸停底色** (`accent`、`accent-foreground`)：hover、鍵盤焦點列、選中的群組分頁。浮動層內改用 `accent-raised`。

### Market（行情色）

- **漲 / 跌 / 平** (`up`、`down`、`flat`)：價格、漲跌幅、漲跌點數、走勢線的顏色，由 `trendClass()`（`src/ui/format.ts`）依數值正負決定，0 與無值用 `flat`。基本分頁的公司數字依「顯示的」數字決定（寫成 0.0% 的不上色），用 `fundamentals-format.ts` 的 `growthTrend`、`trendText`，中性同樣是 `flat`（「續虧」例外，用 `muted-foreground`）。漲跌一律同時帶正負號（使用 U+2212 減號），不只靠顏色。
- **淡漲 / 淡跌** (`up-soft`、`down-soft`)：價格閃爍的起始底色、五檔等漲跌背景條、零軸走勢圖（期貨法人未平倉淨額）在零軸上下的填色。
- **漲停 / 跌停** (`limit-up`、`limit-down`，各有 `-foreground`)：漲跌停時價格反白，底色等於 `up` / `down`，文字淺色主題為白、深色主題為近黑。
- **熱力階** (`heat-up-1…4`、`heat-down-1…4`)：熱力圖色階，1 最淡、4 等於 `up` / `down`。已定義，目前沒有畫面使用。

### Status

- **危險 / 警告 / 資訊** (`danger`、`warning`、`info`，各有 `-soft` 背景)：只表示 app 狀態。`danger` 給刪除類選單項；`warning` 給狀態列「連線失敗」前與提醒表單的警示圖示，`warning-soft` 給警告 toast；**`warning` 不當文字色**：淺色主題下 11 px 文字對 `background` 只有 2.7:1（2026-12-04 換算），所以警示一律是 `warning` 色的圖示加上可讀的中性文字；`info` 已定義，目前未使用。`danger` 的色相（15）刻意和 `up` 的紅（27）分開，但兩者仍同屬紅色系，所以 `danger` 只出現在破壞性動作的文字上，不出現在數字旁。

### Chart

- **圖表結構** (`chart-grid`、`chart-axis`、`chart-crosshair`)：格線、座標軸文字（等於 `muted-foreground`）、十字線。
- **K 棒與量** (`candle-up` / `candle-down` 等於 `up` / `down`；`volume-up` / `volume-down` 是 45% 透明的漲跌色)。基本分頁的營收與 EPS 長條也用這一組（依年增，見「基本分頁」）。
- **疊加線** (`series-1…6`)：均線、比較線，以及本益比河流的帶（低透明度）。刻意避開純紅、純綠，避免和漲跌混淆。
- 圖表畫在 canvas 上，透過 `src/ui/chart/colors.ts` 讀 CSS 變數並在主題切換時重新套用（細節見 `docs/architecture/frontend.md`）。

### Token 目錄

淺色值即 frontmatter；深色值套用在 `<html class="dark">`。`color-mix` 衍生 token 在深色主題沿用同一公式，只是代入深色的 `up` / `down` / `surface`。

| 群組 | Token | 淺色 | 深色 | 用途 |
|---|---|---|---|---|
| 表面 | `background` | `oklch(0.993 0.001 260)` | `oklch(0.175 0.004 260)` | 頁面底色、清單列、指數格 |
| | `surface` | `oklch(1 0 0)` | `oklch(0.195 0.004 260)` | 聚焦中的輸入框 |
| | `surface-sunken` | `oklch(0.962 0.003 260)` | `oklch(0.225 0.005 260)` | 搜尋框靜止底色、載入骨架 |
| | `surface-raised` | `oklch(1 0 0)` | `oklch(0.235 0.005 260)` | 選單、搜尋結果等浮動層 |
| | `overlay` | `oklch(0.2 0.01 260 / 0.4)` | `oklch(0 0 0 / 0.6)` | Dialog 背後的遮罩（目前未使用） |
| 文字 | `foreground` | `oklch(0.23 0.008 260)` | `oklch(0.95 0.003 260)` | 主要文字、價格 |
| | `muted-foreground` | `oklch(0.47 0.01 260)` | `oklch(0.72 0.008 260)` | 標籤、未選取分頁、指數名稱 |
| | `subtle-foreground` | `oklch(0.51 0.008 260)` | `oklch(0.64 0.008 260)` | 代號行、欄位標題、狀態列、placeholder、圖示 |
| 線條與焦點 | `border` | `oklch(0.925 0.003 260)` | `oklch(0.27 0.005 260)` | 所有髮絲線（`*` 預設） |
| | `border-strong` | `oklch(0.86 0.005 260)` | `oklch(0.36 0.006 260)` | 走勢圖昨收虛線、捲軸 |
| | `input` | `oklch(0.88 0.004 260)` | `oklch(0.32 0.006 260)` | outline 按鈕框線 |
| | `ring` | `oklch(0.58 0.15 255)` | `oklch(0.68 0.13 255)` | 焦點外框、聚焦邊框、拖曳落點線 |
| 互動 | `primary` / `primary-foreground` | `oklch(0.55 0.15 255)` / `oklch(0.99 0 0)` | `oklch(0.66 0.14 255)` / `oklch(0.16 0.01 260)` | 主要按鈕 |
| | `accent` / `accent-foreground` | `oklch(0.955 0.004 260)` / `oklch(0.23 0.008 260)` | `oklch(0.235 0.005 260)` / `oklch(0.95 0.003 260)` | hover、焦點列、選中分頁 |
| | `accent-raised` | `oklch(0.955 0.004 260)` | `oklch(0.3 0.006 260)` | 浮動層（選單、搜尋結果、toast）裡的高亮項與選中項。深色主題的 `surface-raised` 與 `accent` 同亮度，直接用 `accent` 會完全看不見（2026-12-04 設計審查 F2） |
| | `selection` | `oklch(0.89 0.05 255)` | `oklch(0.38 0.08 255)` | 文字選取（`::selection`） |
| | `selected` | `primary` 12% 混入 `background`（oklab） | 同公式 | 選取的列（群組管理）。11 px `subtle-foreground` 在上面淺色 4.8:1、深色 5.0:1（2026-12-15 換算） |
| 狀態 | `danger` / `danger-soft` | `oklch(0.55 0.2 15)` / `oklch(0.95 0.03 15)` | `oklch(0.68 0.18 15)` / `oklch(0.3 0.07 15)` | 破壞性動作文字與其高亮底 |
| | `warning` / `warning-soft` | `oklch(0.7 0.15 70)` / `oklch(0.96 0.05 85)` | `oklch(0.78 0.14 75)` / `oklch(0.32 0.06 75)` | 連線失敗、資料過期、警告 toast |
| | `info` / `info-soft` | `oklch(0.58 0.14 250)` / `oklch(0.95 0.03 250)` | `oklch(0.7 0.12 250)` / `oklch(0.3 0.06 250)` | 一般提示（目前未使用） |
| 行情 | `up` | `oklch(0.55 0.21 27)` | `oklch(0.7 0.18 25)` | 漲（`green-up` 時與 `down` 互換） |
| | `down` | `oklch(0.52 0.14 150)` | `oklch(0.72 0.15 150)` | 跌 |
| | `flat` | `oklch(0.52 0 0)` | `oklch(0.7 0 0)` | 平盤、無值 |
| | `up-soft` / `down-soft` | `up` / `down` 14% 混入 `surface`（oklab） | 同公式 | 價格閃爍、漲跌背景條、零軸走勢圖的填色 |
| | `limit-up` / `limit-down` | 等於 `up` / `down` | 等於 `up` / `down` | 漲跌停反白底 |
| | `limit-*-foreground` | `oklch(1 0 0)` | `oklch(0.16 0 0)` | 漲跌停反白文字 |
| | `heat-up-1…4` / `heat-down-1…4` | 18% / 40% / 65% 混入 `surface`、4 = 原色 | 同公式 | 熱力圖色階（未使用） |
| 圖表 | `chart-grid` | `oklch(0.945 0.003 260)` | `oklch(0.24 0.004 260)` | 格線 |
| | `chart-axis` | 等於 `muted-foreground` | 等於 `muted-foreground` | 座標軸文字 |
| | `chart-crosshair` | `oklch(0.6 0 0)` | `oklch(0.55 0 0)` | 十字線 |
| | `candle-up` / `candle-down` | 等於 `up` / `down` | 同左 | K 棒 |
| | `volume-up` / `volume-down` | `up` / `down` 45% 混入 transparent | 同公式 | 成交量柱；營收與 EPS 長條（依年增） |
| | `series-1…6` | `oklch(0.7 0.15 75)`、`oklch(0.6 0.15 250)`、`oklch(0.6 0.2 320)`、`oklch(0.65 0.12 200)`、`oklch(0.55 0.12 50)`、`oklch(0.55 0.02 270)` | `oklch(0.8 0.14 80)`、`oklch(0.72 0.13 250)`、`oklch(0.72 0.17 320)`、`oklch(0.76 0.11 200)`、`oklch(0.7 0.12 55)`、`oklch(0.7 0.02 270)` | 均線、比較線；本益比河流的帶（`series-4`、`2`、`3`、`5`、`1`，透明度由便宜到貴遞增） |

字級與圓角 token 見「Typography」與「Shapes」。

### 主題與漲跌慣例的切換

- `.dark` 與 `data-trend="green-up"` **只設定在 `<html>` 上**。衍生 token（`*-soft`、`heat-*`、`volume-*`）是在宣告它們的根元素上計算的，設在子元素上不會重新計算。
- `data-trend="green-up"` 只互換 `up` 與 `down` 兩個值，所有衍生色自動跟著改。

### 對比

11–12 px 的數字與文字，對比下限是 4.5:1，包括在 hover 列（`accent` 底）上。已驗證（2026-12-04，以 OKLCH → sRGB 換算相對亮度）：

| 文字 | 在 `background` | 在 `accent`（hover 列） |
|---|---|---|
| 淺色 `up` `oklch(0.55 0.21 27)` | 5.3:1 | 4.7:1 |
| 淺色 `down` `oklch(0.52 0.14 150)` | 5.1:1 | 4.5:1 |
| 淺色 `subtle-foreground` `oklch(0.51 0.008 260)` | 5.6:1 | 5.0:1 |
| 深色 `up` / `down` | 6.6:1 / 8.1:1 | 5.8:1 / 7.1:1 |
| 深色 `subtle-foreground` `oklch(0.64 0.008 260)` | 5.6:1 | 5.0:1 |

### Named Rules

**The Semantic-Only Rule.** 元件只寫語意 token（`bg-surface`、`text-up`），不寫調色盤原色（`bg-red-500`、`text-zinc-400`）。現有 token 不夠時，先在 `main.css` 新增並更新本檔的 Token 目錄，再使用。

**The Price-Only Red/Green Rule.** 紅與綠（`up`、`down` 及其衍生色）只代表價格變動，以及市場與法人的方向：漲跌家數、鎖漲停／鎖跌停家數、內外盤（含自選的外盤比，以 50% 為界）、委買／委賣、漲停打開／跌停打開、法人買超／賣超、期貨淨多／淨空、主力（分點）買賣超與集中度、期貨未平倉淨額的增減、選擇權的偏多偏空，以及公司數字的變化：營收的月增、年增、累計年增，EPS 的季增、年增（「轉盈」漲色、「轉虧」跌色、「續虧」不上色），填息進度（使用者裁決 2026-12-10，accepted（owner），推翻 agent 原本不上色的選擇；營收與 EPS 的金額本身不上色，虧損靠負號；本益比河流的帶是估值區間不是方向，用疊加色不用紅綠），ETF 各期間的市價與淨值報酬（是一段期間的價格變動），新高、新低家數（新高漲色、新低跌色，同漲停、跌停家數；這兩項是 agent 的延伸 2026-12-11，可推翻），站上、跌破均線家數（站上漲色、跌破跌色，主 agent 依市場慣例指定 2026-12-14；站上比例是比率，不上色）。庫存的損益（未實現、已實現、今日損益、報酬率、每筆賣出的已實現）依正負上漲跌色，台灣慣例紅賺綠賠（市場慣例，agent 依慣例套用 2026-12-15）；庫存的市值、成本、平均成本、權重、股利、稅費不上色，交易的「買進／賣出」字樣也不上色（是使用者的動作，不是方向）。ETF 與產業的權重、持股比重、規模、週轉率、市值不上色。餘額、餘額增減、比率、持股變化、價差、分位數、選擇權的買權與賣權淨額（淨多賣權是偏空，依正負上色會誤導）不上色（使用者確認 2026-12-07：方向的配色依台灣市場慣例，買超、淨多紅，賣超、淨空綠；主力、未平倉增減與偏多偏空的上色是 agent 依同一慣例的延伸，2026-12-07；外盤比、委買委賣、鎖漲跌停與漲跌停打開是 agent 的延伸，使用者確認 2026-12-08）。委買／委賣比、今／昨量、成交比重、期現與近遠月價差、ETF 的折溢價屬於比率與價差，不上色（折溢價同期現價差，帶正負號與「溢價／折價」二字）。紅綠永遠不用在 app 狀態。錯誤用 `danger`，資料過期與連線失敗用 `warning`。

**The Blue-Means-Focus Rule.** 藍色（`primary`、`ring`、`selection`）只用在焦點、選取與目前狀態的指示。不用藍色做裝飾、標題、連結點綴或分類標記。

**The Oklab Mix Rule.** 由 `up` / `down` 衍生的顏色一律用 `color-mix(in oklab, …)`。不要用 `in oklch`：和無彩度的表面色混合時，oklch 的色相內插會讓綠色偏向黃色。

## Typography

**Body Font:** 系統字體堆疊 `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans TC', sans-serif`
**Display / Mono Font:** 無；全系統只用一組無襯線系統字，數字靠 tabular figures 對齊，不另用等寬字體。

**Character:** 原生、中性、零下載：在 macOS 上是 SF + 蘋方，在 Windows 上是 Segoe UI + 微軟正黑體，看起來就像作業系統自己的工具。不下載網路字體，離線也一致、沒有 CDN 依賴。

### Hierarchy

根字級維持瀏覽器的 16 px，所以 rem 間距落在 4 px 格線上；內文 13 px 設在 `body`。Tailwind 預設字級在 `@theme inline` 重新定義如下：

| Token | 大小 / 行高 | 角色 | 用在哪裡 |
|---|---|---|---|
| `text-2xs` | 11 px / 14 px | Caption | 代號與市場狀態行、欄位標題、狀態列、指數格標題行、漲跌點數、量的單位、選單標題、搜尋結果的市場標籤 |
| `text-xs` | 12 px / 16 px | Label | 群組分頁、檢視模式、漲跌幅（500）、次要數字欄（量、開高低、技術欄）、toast、空狀態文字 |
| `text-sm` | 13 px / 18 px | Body | 內文預設、名稱（500）、搜尋輸入、選單項、按鈕 |
| `text-base` | 14 px / 20 px | Title | 價格（600），清單的成交欄與指數格的指數 |
| `text-lg` | 16 px / 22 px | — | 已定義，目前未使用 |
| `text-xl` | 20 px / 26 px | Headline | 詳情頁的大字價格、群組頁的平均漲跌、庫存單檔頁的未實現（600）：一頁只有一個 |
| `text-2xl` | 24 px / 30 px | — | 已定義，目前未使用 |

- **字重只用三階**：400 一般、500（`font-medium`）給名稱、選中的分頁與排序中的欄位標題、漲跌幅、600（`font-semibold`）只給價格。
- 價格和內文只差 1 px 字級，層級主要靠字重拉開。

### Named Rules

**The Tabular Figures Rule.** `body` 設 `font-variant-numeric: tabular-nums`，所有數字都等寬；價格每 5 秒更新，欄位絕不能因數字寬度改變而晃動。不要在任何地方關掉它。

**The Weight-Before-Size Rule.** 價格的份量來自 600 字重，而不是放大字級。清單中最大的字是 14 px；要更強調時先調字重。

**The 11 px Floor Rule.** `text-2xs`（11 px）是最小字級。不寫 `text-[10px]` 這類更小的任意值。

## Layout

- **兩種外殼，一套版面**：popup 固定 400 × 560 px；side panel 寬度由使用者拖曳（約 320–640 px），高度等於視窗。結構相同：頂部搜尋、可捲動的主體（指數列、群組分頁、自選清單）、底部 32 px 狀態列。只有主體捲動，搜尋與狀態列固定。
- **單一水平邊距**：所有區塊左右內距都是 12 px（`px-3`），讓搜尋框、指數格文字、分頁、清單名稱與欄位標題對齊在同一條左緣。
- **4 px 格線**：實際用到的間距是 2、4、6、8、10、12 px。元件高度也落在格線上：24 px（分頁、小按鈕、圖示按鈕、欄位標題列）、28 px（選單項、走勢圖）、32 px（搜尋框、搜尋結果項、預設按鈕、狀態列）、40 px（分頁列）、44 px（清單列）。
- **Container query，不用視窗斷點**：寬度變化來自 side panel 被拖曳，不是視窗，所以用 `@container`。目前的門檻：
  - `@[21rem]`（336 px）：指數列由 2 × 2 變成 4 欄。
  - `@[22rem]`（352 px）：走勢欄 48 → 64 px、成交欄 64 → 80 px，並顯示成交量與 52 週欄。
  - `@[32rem]`（512 px）：走勢欄 128 px、成交欄 96 px、漲跌欄 80 px。
  - `@[36rem]`（576 px）：指數格在漲跌幅後加上漲跌點數。
  - 具名容器（量的是那一格，不是整張表）：自選列的名稱儲存格 `@container/name`，有美股延長時段的成交時，`@[7.5rem]/name` 起才顯示代號、`@[9.5rem]/name` 起才顯示延長時段的價格；詳情頁的標題區 `@container/header`，`@[30rem]/header` 起顯示延長時段的成交時間。見「美股延長時段」。
- **欄寬**定義在 `src/features/watchlist/columns.ts`，表頭與儲存格共用同一組寬度類別，確保對齊。名稱欄吃掉剩餘寬度（`flex-1`、超出截斷），數字欄固定寬度、右對齊，欄距 8 px。
- **檢視模式**：預設欄位組（走勢、報價、盤中、技術）都控制在 400 px popup 裡名稱旁放得下的數量；更多欄位由「自訂」開啟。「盤中」是成交、漲跌、外盤比、今/昨量；今/昨量和成交量一樣在 22rem 以下讓位。

### Named Rules

**The One Gutter Rule.** 水平內距一律 12 px。新區塊不另開邊距系統，否則左緣對齊會斷掉。

**The Container-First Rule.** 響應式一律用 `@container` 與 rem 門檻，不用 `sm:`、`md:` 這類視窗斷點。

## Elevation & Depth

系統是平面的。區塊之間的層次用三種方式表達：髮絲線（1 px `border`）、底色深淺（`background` → `surface-sunken` → `accent`），以及深色主題下 `surface-raised` 比底色亮一階。指數列的直向分隔線來自格線容器上 1 px 的 gap 透出 `border` 底色，不是邊框。清單沒有卡片、沒有圓角容器，列與列之間只有髮絲線。

陰影只屬於浮在內容上方的層：下拉選單、子選單、搜尋結果。

### Shadow Vocabulary

- **浮動層**（`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`，Tailwind `shadow-lg`）：選單與搜尋結果，搭配 1 px `border` 與 `surface-raised`。
- **拖曳落點線**（`box-shadow: inset 0 2px 0 var(--ring)` 或 `inset 0 -2px 0 var(--ring)`）：不是高度，是用 inset 陰影畫的 2 px 藍線，標示放開後的位置。

### Named Rules

**The Flat-By-Default Rule.** 靜止的內容沒有陰影。只有浮在內容上方、會關閉的層才有陰影；其他層次一律用髮絲線與底色。

## Shapes

圓角小而一致，像原生控制項而不是網頁卡片：

- `radius-sm`（4 px）：價格儲存格的閃爍與漲跌停反白底、欄位標題的排序按鈕、載入骨架。
- `radius-md`（6 px）：所有互動控制項：搜尋框、分頁、按鈕、圖示按鈕、選單項、搜尋結果項。
- `radius-lg`（8 px）：浮動層（選單、搜尋結果）。

清單列、指數格、表頭都是直角滿版，用髮絲線分隔；沒有 pill 形狀、沒有全圓角。圖示一律用 Lucide 線條圖示，控制項內 14 px（`size-3.5`），搜尋框內 16 px，排序箭頭 12 px。

## Components

元件的手感是「精確、安靜、立即」：靜止時幾乎沒有框線與底色，hover 時才出現 `accent` 底，焦點時出現藍色外框。

### Buttons

- **Shape:** 柔和小圓角（6 px），內容間距 4 px，`transition-colors`。
- **Primary:** `primary` 底、`primary-foreground` 字，高 32 px、左右 12 px、13 px 字；hover 時底色 90% 不透明度。首頁目前沒有使用。
- **Ghost:** `muted-foreground` 字、無底；hover 時 `accent` 底與 `accent-foreground` 字。狀態列右側的「側邊欄 / 彈出視窗」切換是 `sm` 尺寸（高 24 px、左右 8 px、12 px 字、14 px 圖示）。
- **Outline:** 1 px `input` 框線，hover 同 ghost。
- **Icon:** 24 × 24 px。
- **Focus / Disabled:** `focus-visible` 時 2 px `ring`；停用時 50% 不透明度並取消指標事件。
- **Cursor:** 可點的按鈕（`button`、`role=button`、`role=tab`、`select`）一律是手形游標，在 `main.css` 的 base 層全域設定（Tailwind 4 的 preflight 不再設定）；停用時是預設游標。個別元件要不同游標時用 `cursor-*` utility 覆蓋。

### Inputs / Fields

**搜尋框**（`InstrumentSearch.vue`）

- **Style:** 高 32 px、6 px 圓角、左右 10 px、內容間距 8 px；靜止時 `surface-sunken` 底、透明框線，看起來是凹進去的一塊而不是框起來的欄位。左側 16 px 搜尋圖示（`subtle-foreground`），輸入文字 13 px，placeholder 用 `subtle-foreground`；有輸入時右側出現 14 px 清除鈕。
- **Focus:** 框線變 `ring`、底色變 `surface`，底色轉換有 `transition-colors`。
- **結果層:** 在搜尋框下方 36 px 處展開，最大高度 320 px，8 px 圓角、1 px 框線、`surface-raised`、浮動層陰影、內距 4 px。每列高 32 px、左右 8 px、6 px 圓角，依序是 64 px 寬的代號（500）、名稱（截斷）、11 px 市場標籤、14 px 的 ＋ 或 ✓；高亮列為 `accent` 底。空狀態置中、12 px、`muted-foreground`。

**群組改名輸入框**：雙擊選中的分頁（或從群組選單選「重新命名群組」）原地變成輸入框，高 24 px、寬 96 px、1 px `ring` 框線、`surface` 底、12 px 字。

### Navigation

**群組分頁列**（`GroupTabs.vue`）

- 列高 40 px、左右 12 px、分頁間距 4 px；分頁區可水平捲動且隱藏捲軸，右側固定放檢視模式與群組選單。
- **分頁:** 高 24 px、左右 8 px、6 px 圓角、12 px 字。未選取為 `muted-foreground`，hover 時 `accent` 底與 `foreground` 字；選中為 `accent` 底、`foreground` 字、500 字重（目前狀態用中性底色，不用藍）。
- **新增分頁 ＋ / 群組選單 ⋯:** 24 × 24 px 圖示按鈕、14 px 圖示、`subtle-foreground`，hover 同分頁；選單打開時保持 `accent` 底。
- **分頁右鍵:** 任何分頁按右鍵（或選單鍵、Shift+F10）都會先切到該群組，再在指標處（鍵盤時在分頁下方）打開同一份群組選單；關閉後焦點回到分頁，分頁被刪除時回到目前的分頁。

**檢視模式觸發鈕**（`ViewMenu.vue`）

- 高 24 px、左 8 px 右 4 px、6 px 圓角、12 px `muted-foreground` 字，文字是目前的檢視名稱，後接 14 px 向下箭頭，間距 2 px；hover 與打開時 `accent` 底。
- 選單延遲載入時，佔位元素和觸發鈕同尺寸、同文字，載入完成不位移。

### Menus

選單、子選單、右鍵選單共用同一組樣式（`ViewMenu.vue`、`GroupMenu.vue`、`RowMenu.vue`）：

- **容器:** `surface-raised` 底、1 px `border`、8 px 圓角、內距 4 px、浮動層陰影、13 px 字；最小寬度 144 px（檢視模式）或 160 px（群組與列選單）；與觸發點距離 4 px（右鍵時 2 px），離視窗邊緣至少 8 px。
- **選項:** 高 28 px、左右 8 px、圖示與文字間距 8 px、6 px 圓角；鍵盤或滑鼠高亮時 `accent` 底。單選與勾選項左內距 28 px，✓ 放在左側 8 px 處。子選單入口右側放 14 px 的 `subtle-foreground` 向右箭頭。
- **分隔線:** 1 px `border`，上下各 4 px。
- **破壞性選項:** `danger` 字，高亮時 `danger-soft` 底。選單裡的「刪除群組」選了就關閉選單：空群組直接刪除（toast 復原），有商品的群組在分頁列下方就地確認，見「刪除的確認」。
- **停用:** 50% 不透明度、預設游標。
- **列選單標題:** 第一行是該商品名稱，11 px `subtle-foreground`、左右 8 px、上下 4 px，說明這個選單作用在哪一列。
- **群組清單只有一層捲動:** 群組最多 20 個，清單一律是選單裡唯一的捲動區，高度用到視窗剩下的空間（`membership-menu.ts`），標題與置頂固定不動。自選列選單的頂層保持短：移到最上方、移到群組 ›、自選群組 ›（勾選清單）、置頂（右側 ✓）、從群組移除；群組清單都放在子選單。

### Signature: 置頂區（`PinnedStrip.vue`）

- 使用者置頂的商品（預設為加權、櫃買、台指期、那指；可放任何指數、個股、期貨、美股，最多 6 個）的平面格線，底部 1 px 髮絲線。分隔線是 1 px 的格線 gap 透出 `border`。
  - 欄數：336 px 以下兩欄；以上一到三格排成一列；四格要 384 px 以上才排成一列（以下 2 × 2）；五、六格排成兩列三欄；576 px 以上全部排成一列。沒有置頂時整區不顯示。格子左 12 px、右 8 px（文字對齊 app 左緣，右側給價格空間）。
  - 管理：拖曳格子調整順序（插入位置是格子左或右緣 2 px 的 `primary` 線，被拖的格子半透明）；右鍵（或選單鍵）出現「往前移、往後移、取消置頂」；從自選列選單、市場清單右鍵或詳情頁星號加入。
  - 自選列可以直接拖上來置頂：落點依指標在格子的左半或右半，插在該格前或後（同一條 `primary` 線）；已置頂的商品改成移到那裡；滿 6 個時 warning toast「置頂最多 6 個」；成功時 toast「已把台積電置頂」附「復原」。拖曳中如果置頂區是空的，頁面頂部暫時浮出一列 44 px 的「拖到這裡置頂」（疊在上面、不推動下方版面，否則拖曳中的列會被換掉；`surface-sunken` 底，拖到上面時 `accent` 底，下方髮絲線）。
  - Hover 文字（原生 `title`，「提示與可發現性」第 4 條）：短名稱、價格、漲跌點與漲跌幅、市場狀態，第二行是操作（點一下開啟 · 拖曳調整順序 · 右鍵更多選項）。台指期、小台、微台在加權也置頂時，中間多一行「期現價差 +52.19 點（正價差）」；加權不在交易時改成「對加權收盤 +159.19 點（加權收盤，含收盤後的漲跌）」（用置頂已有的報價，不另發請求）。窄面板省略的漲跌點在這裡補回來。美股有延長時段的成交時，再加一行它的說明（同自選列的 hover）。
- **置頂格:** `background` 底、左右 12 px、上下 8 px、靠左對齊；hover 時 `accent` 底。整格是按鈕，點擊進入詳情。
  - 第一行 11 px：左側短名稱（`tileLabel`：加權、費半、台指期、台積電；500、`muted-foreground`、可截斷），右側市場狀態（盤中為 `muted-foreground`，收盤等非交易狀態為 `subtle-foreground`）；有注意、處置時右側改放標籤（見「注意股、處置股」）。
  - 第二行：價格，14 px、600，上方間距 2 px。
  - 第三行：12 px 漲跌幅，帶漲跌色；576 px 以上再接漲跌點數。
  - 載入中是兩條 `surface-sunken` 骨架（64 × 14 px 與 40 × 10 px，4 px 圓角）；取不到資料時顯示 13 px「無法取得」（`subtle-foreground`）。

### Signature: 自選清單（`WatchlistTable.vue`、`WatchlistCell.vue`）

**欄位標題列**

- 高 24 px、上下各一條髮絲線、`background` 底、左右 12 px、欄距 8 px、11 px `subtle-foreground`；捲動時黏在頂部。
- 名稱欄靠左，數字欄右對齊。可排序的欄位標題是按鈕：hover 時變 `foreground`；排序中變 500 字重的 `foreground`，文字前加 12 px 的上或下箭頭（升冪 / 降冪）。不排序時沒有箭頭、不佔位置；滑鼠移到表頭列時，所有可排序的欄位前都出現 12 px 的 ↕（`ArrowUpDown`），讓人看得出可以點（「提示與可發現性」第 2 條）。

**清單列**

- 高 44 px、左右 12 px、欄距 8 px，列與列之間一條髮絲線，直接坐在 `background` 上。hover 與鍵盤焦點時 `accent` 底；焦點外框內縮 2 px，不會被相鄰列遮住。
- **名稱儲存格:** 第一行名稱 13 px、500、超出截斷；第二行 11 px `subtle-foreground`，依序是代號、注意／處置標籤（見「注意股、處置股」）與市場狀態（只有非交易時段才顯示，如「收盤」）、提醒鈴鐺、美股延長時段的成交（見「美股延長時段」），間距 6 px、不換行。
- **數字儲存格:** 一律右對齊、等寬數字。
  - 成交價：14 px、600，左右各有 4 px 內距與 4 px 圓角（右側以負邊距抵銷，數字仍對齊欄緣），作為閃爍與漲跌停反白的底；漲跌停時 `limit-*` 反白。
  - 漲跌：兩行，上行漲跌幅 12 px、500，下行漲跌點數 11 px，都帶漲跌色。
  - 其他數字欄（量、開高低、昨收、振幅、技術欄、盤中欄）：12 px；成交量與昨量後接 11 px `subtle-foreground` 的單位。
  - 盤中欄：均價（不上色，同開高低）；外盤比是整數百分比，以 50% 為界上漲跌色（同內外盤）；昨量；今/昨量是整數百分比、不上色。欄位標題的 hover 寫出定義與限制（今/昨量沒有依時間校正）。期貨在日盤以外（夜盤與夜盤後到日盤開盤前）今/昨量顯示「—」，hover 說明夜盤只算夜盤的量；昨量此時是最近一個日盤，hover 也說明。資料第一次載入時，這幾欄是骨架。
  - 沒有值時顯示 `subtle-foreground` 的「—」。
- **走勢欄:** 高 28 px 的 SVG 折線，線寬 1.25 px（不隨縮放變粗），顏色依漲跌；昨收以 `border-strong` 的 2-2 虛線標示。x 軸是該時段的真實時間範圍，盤中只畫到目前時間。
- **⋯ 覆蓋按鈕:** 疊在名稱儲存格的右端，靜止時完全透明、不佔寬度，也不會蓋到數字欄。列 hover 或鍵盤焦點時出現：24 × 24 px、6 px 圓角、`accent` 底、14 px `subtle-foreground` 圖示（與 hover 列同色，看起來像嵌在列裡）；指向它時變 `background` 底與 `foreground` 字；選單打開時保持顯示。右鍵或選單鍵也開同一個選單。
- **拖曳排序:** 被拖的列 40% 不透明度；落點以列上緣或下緣 2 px 的 `ring` 線標示。排序中的清單不能拖曳調整順序，但列仍可以拖上置頂區。
- **整組漲跌（`WatchlistBreadth.vue`）:** 群組裡有 3 檔以上有報價的台股（上市、上櫃的股票、ETF 與 TDR）時，最後一列下方是整個群組的強弱，給 Yahoo 沒有的自訂族群（例如 ABF 載板）用，和概念的成分股頁同一套：上方髮絲線，一列 28 px 小標題（左「整組漲跌」11 px 500 `muted-foreground`，右側 11 px `subtle-foreground` 的「台股 13 檔 · 另 5 檔不計」），下面是 `GroupBreadthStrip`（漲跌家數、漲跌停、比例條、簡單平均與中位數，見「類股」的整組漲跌）。指數、期貨、美股不算：漲跌停與交易時段不同，加在一起沒有意義；權證也不算：槓桿後的漲跌幅會把簡單平均拉偏。「另 N 檔不計」包含這些和還沒有報價的台股，所以兩個數字加起來是群組的檔數；小標題的 hover 說明。小標題的 `<section>` 已經命名，裡面的漲跌條不再是另一個同名區塊。用清單已有的報價，不多發請求。放在清單下面而不是上面：短的自訂群組一眼就看得到，長的群組不必為它讓出頂部的一列（agent 的決定 2026-12-11，可推翻）。
- **從置頂拖下來:** 置頂格拖到清單上會加入目前群組（置頂保留）：落點依指標在列的上半或下半，插在該列前或後（同一條 `ring` 線）；排序中加在最後、不顯示落點線；已在群組裡的改成移到那裡，但排序中不移（看不到的順序不偷偷改），只 toast「「自選」已經有台指期」。新加入時 toast「已把那斯達克加入「自選」」附「復原」。群組是空的時，空狀態的說明文字也接受放下（拖到上面時 `accent` 底），說明文字順帶寫出這個操作。

### 詳情頁（`features/instrument-detail/`）

結構見 [ADR 0017](docs/decisions/0017-detail-dual-zone-registry.md)（雙區，取代 ADR 0010 的頂部分頁；多副圖仍是 0010）。各類商品有哪些分頁寫在 `layout.ts`。

- **標題列（`PageHeader`）:** 左右 12 px、上下 4 px、最小高 44 px，`background` 底、黏在捲動區頂端（疊加的頁面多半是長清單，返回鍵與標題一直看得到；清單的表頭黏在它下方，使用者 2026-12-14 要求）；名稱 14 px／20 px 行高。個股詳情頁收起頂部搜尋列（其他疊加頁面保留），標題列上方多 8 px、最右是 28 × 28 px 的搜尋按鈕（`/` 亦可），點了在頂部展開搜尋列，失焦後收起。24 × 24 px 返回鈕（16 px 箭頭、`subtle-foreground`）；名稱 14 px 600，後面接注意／處置標籤（見「注意股、處置股」；名稱截斷、標籤不截斷）；第二行 11 px `subtle-foreground` 依序是代號、市場、產業、市場狀態，產業在標題區 22rem 以下不顯示（市場的 hover 有），顯示時超出截斷。右側價格 20 px 600、下方 12 px 500 漲跌點數與幅度，整塊用漲跌色；美股有延長時段的成交時，再下一行是它（見「美股延長時段」）；最右是 28 × 28 px 的「加入自選」星號（已在任一群組時填滿、`primary` 色），選單裡勾選群組與置頂。報價未到時，價格位置是兩條骨架。
- **雙區（`InstrumentDetail.vue`、`UpperZone.vue`、`LowerZone.vue`）:** 標題列下面是上下兩區，各有一排分頁；整頁不捲動，兩區各自捲動。上半區放圖與分析（走勢、明細、技術、基本、籌碼），下半區放盤口、即時細節與使用者自己的東西（報價、五檔、分價、零股、漲跌家數、委買委賣、價差、新聞、提醒）。兩區高度只看頁面大小（`zoneHeights`：下半區取可用高度的 40%，介於 179 與 300 px，頁面很矮時下限降為 45%），切換分頁不移動分界。popup 是上 216、下 177 px；side panel 400 × 900 是 440、293 px。
- **分頁列（`ZoneTabRow.vue`）:** 上排高 36 px、下方髮絲線；下排 37 px、上下各一條髮絲線（隔開上半區）。左右 12 px、分頁間距 20 px、12 px 文字。未選 `muted-foreground`；選中 500 字重 `foreground`，下方 2 px `foreground` 底線壓在髮絲線上。「提醒」後面接 11 px `primary` 的監看中數量。
- **放大這一區:** 再點一次已選中的分頁就放大，再點一次還原（使用者 2026-12-09：原本分頁後面另有一顆獨立按鈕，把分頁列撐開，又和分頁底線不協調）。選中的分頁在名稱後面帶一個 12 px 的斜向箭頭（`Maximize2`，`subtle-foreground`），放大時換成 `Minimize2`（`foreground`），看得出哪一區、哪一頁放大中。圖示不佔分頁的寬度，疊在分頁後面的間距裡（左邊空 2 px），所以分頁選中與否寬度都一樣，滑鼠換分頁時後面的分頁不會左右移動（使用者 2026-12-09：從右往左點時，原本左邊的分頁會因圖示消失而變窄）；hover 說明「再點一次放大下半區（Shift+Z）」或「再點一次還原」。鍵盤：選中的分頁上按 Enter 或 Space，或在頁面任何地方按 `Z`／`Shift+Z`。放大時另一區與它的分頁列隱藏（下排會移到標題列下方），這一區的組合也會變：上半區的走勢加上報價統計；技術加上使用者的副圖；明細多一列區塊標題（「成交明細」，右側寫每 5 秒一列與今天的列數）；下半區關於價格的分頁（報價、五檔、分價、零股、漲跌家數、委買委賣、價差）最上方多一張 150 px 的分時圖；其他分頁只是變高。放大只**加**內容，不是看完整內容的唯一路徑：半區裡的表格與清單都是完整的，往下捲就看得到（使用者 2026-12-09）。放大不記住，同一排切換分頁時維持放大。
- **半區的尺寸:** 區塊標題列 28 px（放大與全螢幕是 32 px），子分頁列與技術的週期列 32 px。區裡第一個區塊不畫上方髮絲線（分頁列已經畫了）。
- **區塊:** 滿版、彼此以髮絲線分隔，沒有卡片。區塊標題列左右 12 px、11 px 500 `muted-foreground`（例如「報價」「最佳五檔」），高度見上一條。只有一個區塊的分頁（五檔）在半區不顯示標題，分頁名稱就是標題。
- **走勢（分時圖）:** 半區裡圖填滿這一區，圖例（11 px：時間、價格、漲跌點數與幅度、量）疊在圖的左上角，價格線讓出 20 px；放大時圖高 240 px、圖例是獨立的 24 px 列。
- **技術分頁:** 週期列高 32 px（5分、15分、60分、日、週、月，按鈕同群組分頁），右側「指標 ▾」與 24 × 24 px 的「全螢幕」按鈕（14 px 四角框 `Maximize`／`Minimize`，和放大這一區的斜向箭頭不同）；下方圖表填滿剩餘高度，上方一條髮絲線。半區裡是預覽：只畫 K 棒與成交量副圖（沒有副圖選單），圖例只有開高低收一列，疊加線照畫；放大或全螢幕才有使用者的全部副圖，且圖至少 288 px。全螢幕收起標題列與兩排分頁，`Esc` 還原。
  - 主圖圖例疊在 K 棒區左上角（左 12 px、右側讓開價格座標 56 px、上 4 px、11 px）：第一列是十字線所在 K 棒（無十字線時為最新一根）的時間與開高低收（依前一根收盤上漲跌色）；第二列是疊加線：10 × 2 px 的 `series-*` 色短線、`muted-foreground` 名稱、`foreground` 數值，可換行；均線後接「扣」與扣抵值。**數值不用系列色當文字色**：淺色主題下 `series-1` 只有 2.7:1（2026-12-04 審查 F12）。K 棒區上方保留圖例的高度。全螢幕時圖例上方多一列 12 px 的名稱、價格與漲跌幅。
  - 副圖圖例疊在每個副圖左上角，`background` 85% 不透明的 4 px 圓角底：可點的副圖名稱（500、`muted-foreground`、▾，選單可換指標、上移、下移、移除），後面是同主圖格式的色線、名稱與數值（OSC 依正負上漲跌色）。
  - 副圖之間是 1 px `border` 分隔線，hover 時 `border-strong`，可拖曳調整高度。副圖參考線為 `border-strong` 虛線。成交量依 K 棒方向用 `volume-up` / `volume-down`，座標軸用萬／億。
- **報價統計:** 兩欄（容器 ≥ 30rem 時四欄），標籤 12 px `muted-foreground`、數值靠右；開高低依昨收上漲跌色。半區與放大都列出全部的數字，半區放不下就捲動。ETF 多一格「折溢價」（帶正負號、不上色，後接 11 px `subtle-foreground` 的「溢價／折價」，hover 指向基本〔概況〕的淨值）。台股的普通股（四碼代號；不含 ETF、特別股、權證、ETN，也不含 Yahoo 產業寫「存託憑證」的 TDR：它的股數是原公司的總股本，不是在台的單位數，Yahoo 自己也不給 TDR 市值）多「週轉率」（今/昨量之後，兩位小數的百分比）與「市值」（成交值之後，「52.1兆元」），都不上色：已發行股數來自 Yahoo 的公司資料（和基本〔公司〕同一個請求，報價看得見時才抓，12 小時內不重抓），乘上頁面的成交價；今天還沒成交的冷門股改用昨收，hover 寫「今天還沒有成交，以昨收計」；沒有量時週轉率照實寫 0.00%（同成交量寫 0）。hover 寫出算法與股數的更新日期（「成交價 × 已發行 259.3億 股（Yahoo 12/11 更新）」）。股數還沒到時這兩格不出現（不放骨架，格線只是少兩格）。
- **明細（上半區，`TradeSnapshotsPanel.vue`，台股個股與 ETF）:** Yahoo 的成交明細是**每 5 秒彙總一列，不是逐筆**，每列只有一個代表價（同 5 秒裡的其他成交價看不到），也不分內外盤（data-sources §15），所以表頭第一格寫「每 5 秒一列」而不是「時間」（只寫「每 5 秒」會被讀成每 5 秒更新，finish review 2026-12-11），量的欄寫「量（張）」；表頭的 hover 說完整的限制並指向「分價」看各價位的量。半區沒有區塊標題（分頁名稱就是標題），表頭 24 px、黏在區頂；每列 20 px、12 px 字：台北時間（`muted-foreground`，`10:35:05`）、成交（依漲跌上色，漲跌停價用 `limit-*` 反白，漲跌停以報價的漲停、跌停價判斷，不用上游的旗標）、漲跌（對當天參考價，帶正負號、同色）、量（`foreground`）。數字欄固定寬度、右對齊，時間欄吃掉剩餘寬度。新的列加在最上面；往下捲著看時，瀏覽器的捲動錨定讓畫面停在原本看的列。09:00:05 與 13:30:00 這兩列可能含開盤、收盤集合競價的成交，只在該列的 hover 說「可能」，畫面上照樣寫時間（推論，未證實）。資料不是今天的（開盤前、休市日）時，表頭上方一列 24 px、11 px `subtle-foreground` 的「12/10 的成交明細」，和表頭一起黏在區頂，往下捲也看得到日期。同一欄的價格與漲跌用同一個小數位數（整欄最多的那個，`columnDecimals`）：跳動單位在 500 元換檔，逐格決定會讓 504 和 499.5 的個位數錯開；分價的價位同。最後一列下方是 28 px 的「載入更早 30 列 · 已載入 60／3,012 列」（同籌碼的展開列款式），載入中「載入中…」，到底時「已到今天的第一列 · 共 3,012／3,012 列」；失敗時同一列寫原因與「重試」。沒有任何一列時寫「今天還沒有成交」（或「這天沒有成交明細」）。不用明細的列推算當天高低或某價位的量。
- **分價（下半區，`VolumeProfileSection.vue`，台股個股與 ETF）:** 頂部一列 32 px（黏在區頂、不隨價位捲動）：左側「當日／近一季」兩段（同子分頁按鈕），右側 11 px `subtle-foreground` 的「合計 17,502 張」；當日的資料不是今天時前面加日期（「12/10 · 合計…」），近一季寫「至 12/11 · 合計…」，hover 說明涵蓋範圍、更新頻率與單位。下面是由高價到低價的價位梯，每列 20 px：價格（當日依對參考價上漲跌色，漲跌停價 `limit-*` 反白；近一季是「1,970–2,030」的區間、不上色）、量的長條（以最大量為滿格，高 12 px、2 px 圓角；當日依價格方向用 `volume-up` / `volume-down`，平盤價與近一季的區間用 `border-strong`）、量（12 px，整欄達百萬張時用萬）、11 px `subtle-foreground` 的占比（10% 以上取整數，以下一位小數，不到 0.1% 寫「<0.1%」）。現價所在的那一列整列 `accent` 底、價格 500 字重（讀屏另有「現價」）。打開時（每檔、每個期間一次）如果現價那一列在半區外，捲到它在中間，並落在列的邊界上（期間列下方不露出半列；捲到底時往下取整）；之後每 10 秒的更新不移動捲動位置。梯子下方 11 px `subtle-foreground`：「高於現價 12,758 張（72%） · 低於 1,242 張（7.0%）」、近一季另有「Yahoo 估的支撐 2,000 · 壓力 2,150」，最後一句說明（當日：「每個成交價今天累計的量；底色那一列是現價，虛線是參考價 2,110。沒有內外盤的拆分。」）。各價位的量以分價為準，不和明細對帳。
  - **參考線:** 當日在參考價（資料是今天時才有，同漲跌色的條件）、近一季在 Yahoo 估的支撐與壓力，各畫一條 1 px `muted-foreground` 虛線，只橫過長條那一欄、畫在長條上面（近一季的長條是 `border-strong`，最大的一條滿格，畫在下面會看不見）。價位梯不是等距的價格座標，所以線的位置是：價格落在某一列（或某個區間）裡就穿過那一列的中間，落在兩列之間就畫在兩列的交界；超出整個梯子時（大跌日的參考價高於當天所有成交價）在梯子的最上或最下多一列 20 px：價格欄是 `muted-foreground` 的那個價格、長條欄中間是同一條虛線、占比欄是 11 px `subtle-foreground` 的「參考價」「支撐」「壓力」，hover 寫「高於今天所有成交價」。只畫在邊緣會被讀成剛好在最後一列外面（2,110 貼在 2,035 上方，finish review 2026-12-11）。範圍內的線不在線上標字；那一列的 hover 多一行「虛線：參考價 2,110」，註腳寫出參考價，近一季的支撐壓力那一行後接「（虛線）」（agent 的決定 2026-12-11，可推翻；候選來自 2026-12-11 的 finish review）。
- **五檔分頁:** 半區裡是合計列、五檔與內外盤（`PressureBar.vue`，和報價統計下的是同一個元件），沒有標題；popup 的半區要捲一點才看到內外盤。報價沒有委買委賣時寫 12 px `muted-foreground` 的「目前沒有委買委賣」，分頁不消失。
- **報價統計的盤中數字:** 成交量後接昨量（期貨在日盤以外改名「日盤量」）與今/昨量（期貨日盤以外不顯示）；台股個股與指數最後是 52週高、52週低（日 K 加上今天的即時高低，同自選「52週」欄的規則）。縮寫與衍生數字整列有 hover 說明。
- **內外盤:** 報價統計下方 12 px 處；一列 11 px 文字（左側內盤用 `down`、右側外盤用 `up`，各附量與比例），下方 4 px 高、4 px 圓角的比例條（`down` / `up` 實色，中間 1 px 間隙）。hover 說明歸類方式：盤中依主動方，集合競價各家算法不同，Yahoo 不計開盤競價、收盤競價大多算成外盤，收盤後外盤比偏高（使用者 2026-12-10：說明即可，不調整數字；自選的「外盤比」欄位提示同）。
- **基本分頁（上半區，`FundamentalsZone.vue`、`fundamentals/`）:** 台股個股有〔評價〕〔營收〕〔獲利〕〔股利〕〔公司〕五個子分頁（320 px 也放得下一列），ETF 是〔概況〕〔成分〕〔配息〕（證交所與櫃買的本益比表不含 ETF，2026-12-11 驗證，所以 ETF 沒有評價、也不抓那張表），美股只有〔評價〕（不顯示子分頁列）。子分頁列同籌碼。半區與放大是同樣的內容，區內捲動；放大時只有本益比河流變高（128 → 200 px）。公司歷史來自 Yahoo（[ADR 0019](docs/decisions/0019-company-history-from-yahoo.md)），每個區塊的註腳最後寫「來自 Yahoo 股市」。
  - **〔評價〕**：「評價」（美股為「基本資料」）標題列右側用 11 px `subtle-foreground` 註明計算日期（「依 12/3 收盤價」）；數值同報價統計的格線但不上色。台股個股下方是「本益比河流」：標題列右側是期間（「2022/1–2026/12」）；一列 24 px 的讀數（月份、「均價 2,222」、`muted-foreground` 的「近四季 EPS 98.27 · 22.6 倍」，指向圖時換成那個月、月份變 `foreground`）；圖高 128 px（放大 200 px；畫不出圖時標題列右側不寫期間），五條帶由便宜到貴依序是 `series-4`、`series-2`、`series-3`、`series-5`、`series-1`（青、藍、紫、橙、琥珀，色相沿色環單向走，冷是便宜、暖是貴），透明度也由便宜到貴遞增：淺色 10%、15%、20%、25%、45%，深色 18%、24%、30%、36%、42%（同一個透明度時琥珀帶比最便宜的還淡，深色主題則會發灰；換算相對亮度後兩個主題都單調）；帶是估值區間，不是方向，所以不用紅綠（agent 依使用者同意的方向 2026-12-10，可推翻）。倍數線是 `border-strong` 髮絲線，月均價是 1.5 px `foreground` 線，十字線 `chart-crosshair`；右側 36 px 是 11 px `subtle-foreground` 的倍數（「34.9倍」，彼此不到 14 px 時只留最低與最高）；下方 16 px 是每年一月的年份。近四季 EPS 不是正數或資料不齊時不畫圖，一行 12 px `muted-foreground` 說明原因（「近四季 EPS −4.47 元，不是正數，畫不出本益比河流。」）。
  - **〔營收〕**：「月營收」標題列右側（`PostCloseHeading`）寫下一個月何時公布與資料月份：「11月營收 12/10 前公布 · 2026/10 資料」；10 日遇假日（含週末）順延到下一個交易日（2027-01-10 是週日，寫「1/11 前公布」）；過了期限還沒有時改成 `warning` 三角加 `foreground` 的「11月營收尚未公布」（同籌碼的公布時刻）。讀數列（月份、營收與單位、`muted-foreground` 的月增與年增）下面是近 12 個月的 48 px 長條（`fundamentals/HistoryBars.vue`：每根依那個月的年增正負用 `volume-up` / `volume-down`，讀數描述的那一根用實色 `up` / `down`；年增未知或四捨五入是 0.0% 的用 `foreground` 20%（讀數那根 70%）；零線 `border-strong`；指向換讀數；註腳寫「長條用漲、跌的顏色標出那個月年增的正負」，不寫紅綠，因為漲跌色可以切換）。讀數列的月增、年增數字同表格上色，「月增」「年增」字樣仍是 `muted-foreground`。表格同籌碼的格線：「單位 億元」、營收、月增、年增、累計年增，先 12 個月、展開到全部（60 個月），跨年插年份列（第一列上方也有）。單位以整張表決定：有任何一個月達 10 億用億元一位小數，否則用萬元整數（小公司不會變成 0.0 億）。月增、年增、累計年增依正負上漲跌色，以顯示的數字為準：寫成 0.0% 與「—」的用 `flat`（使用者裁決 2026-12-10）。成長率 100% 以下一位小數、以上取整數（金融股的淨收益可能 +3185%，兩位小數在 320 px 放不下）。成長率的位數、依整張表切換億元／萬元，使用者 2026-12-10 確認。產業是金融時註腳先說明營收是淨收益、波動很大。
  - **〔獲利〕**：「每股盈餘（EPS）」標題列右側「2026 Q3 資料」。上方兩格：近四季合計與今年累計（「2026 前三季」「上半年」「全年」，少一季就不顯示，不用較少的季數湊）。讀數列與近 8 季的長條（同營收，依那一季 EPS 的年增上色：轉盈算漲、轉虧算跌，續虧與沒有比較季的不上色；虧損的季仍掛在零線下方）。表格：「單位 元」、EPS、季增、年增、近四季（該季往前四季的合計），先 8 季、展開到 20 季，跨年插年份列（第一列上方也有）。季增、年增的百分比依正負上漲跌色（同營收）。前後有一季虧損時，季增、年增不寫百分比，改寫「轉盈」（`up`）、「轉虧」（`down`）、「續虧」（`muted-foreground`，虧損縮小也還是虧損）（Yahoo 對虧損縮小給的是正百分比，看起來像成長；上色是使用者裁決 2026-12-10）；EPS 剛好是 0 的不算虧損，比較的那一季是 0 時寫「—」。最舊幾列的比較季不在清單裡時只用 Yahoo 的比率，而且只到 +100%：超過時前一季可能是虧損（2409 從 −0.12 到 0.21 是 +275%），寫「—」。每股金額（EPS、股利）兩到四位小數，照公告的位數（ETF 的 0.045 不會變成 0.04）。
  - **〔股利〕（ETF 是〔配息〕，文字的「股利」換成「配息」）**：最上方是證交所與櫃買公告的「除權息」：12 px 500 的「除息 12/30」、11 px `subtle-foreground` 的倒數天數、右側 `muted-foreground` 的金額；沒有公告時顯示「近期沒有除權息公告」。下面是「股利歷史」：
    - 最新一次除息還沒填息時，最上方是填息進度：「2026/12/10 除息 7.00 元」與右側 500 字重的「填息 42%」，下方 4 px 的進度條（`border` 底、`up` 填色，寬度同顯示的整數百分比）；百分比與進度條依正負上漲跌色，0% 用 `flat`（使用者裁決 2026-12-10）。現價低於除息參考價（除息前收盤減股利）是貼息：右側改「貼息 −4.87%」（現價相對參考價的漲跌幅，跌色，同報價的兩位小數；不用「股利的幾倍」，那會變成 −1471% 這種沒有意義的數字，使用者回饋 2026-12-11），進度條留空，說明行改「除息參考價 2,113（除息前收盤 2,120 減股利），現價 2,010，低於參考價 103 元：貼息。」；表格的填息欄寫「貼息」（跌色）（agent 的決定，可推翻），再下一行 11 px `subtle-foreground` 的「除息前收盤 2,120，現價 2,110；回到除息前收盤算填息。」。價格用頁面報價的最後成交，而且只用除息日當天或之後的成交：除息日開盤前，最後成交還是除息前的收盤，會被讀成已填息（審查 2026-12-10），這時不顯示進度、表格寫「未填息」。同時配股的不算進度（參考價還要除以新股數）。
    - 每次發放的表格：「單位 元」、現金、殖利率、填息；標籤欄是完整的除息日（「2026/12/10」，多數公司一年配一次，用年份列會讓表格加倍；不插年份列，使用者 2026-12-10 確認），22rem 以上後接 11 px `subtle-foreground` 的所屬期間（「2025 全年」「2026 Q2」「2026 H1」；半年期寫 H1／H2，使用者 2026-12-10 確認），較窄時只在 hover 與讀屏。已公告、還沒除息的日期 500 字重，殖利率「—」，填息「已公告」；填息欄是「2 天」（交易日）、進行中的百分比（同上方的填息進度上色），或「未填息」，文字類的用 `muted-foreground`，hover 說明。有股票股利的列下方多一行 11 px `subtle-foreground`：「配股 0.25 元（每千股 25 股）· 9/25 除權」。先 8 次，展開到全部。
    - 「每年合計（依現金發放年度）」小標題：「單位 元」、現金、股票、殖利率，先 5 年、展開到全部；含已公告發放的年份在年份後寫 11 px「含已公告」。合計四捨五入到三位小數再照每股金額的規則顯示：Yahoo 的年度合計在第四位有誤差（2330 的 11.2496 是 2.75 × 3 + 3）。註腳說明殖利率與填息的定義、去年第四季的股利算在今年、股票股利以面額計。
  - **ETF〔概況〕**：最上方是「淨值」（見下方「淨值」），下面隔 12 px 加髮絲線是「基金資料」與「報酬」（`fundamentals/EtfProfileSection.vue`，Yahoo 的 ETF 資料卡，和〔成分〕同一個請求）。
    - **基金資料**：標題列右側是規模的日期（「12/11 資料」）。第一行 12 px 的基金全名（會換行，債券 ETF 的全名很長），下一行 11 px `muted-foreground` 的「指數型 · 追蹤臺灣50指數 · 元大投信」（主動型一律不寫「追蹤」：公開說明書有寫指標時是「主動型 · 績效指標 發行量加權股價指數 · 統一投信」，hover 說明那是績效比較指標、不是追蹤對象（00981A），沒有時寫「不追蹤指數」；投信的「證券投資信託股份有限公司」縮成「投信」，hover 是全名）。再下面同報價統計的格線：規模（「2.4兆元」，hover 寫日期）、經理費（「0.32%」，hover 說明每年、已反映在淨值）、配息（每月、每季、每半年、每年；Yahoo 沒有列出頻率的寫「不配息」）、成立（「2003/6/25」）、「12/10 折溢價」（前一個交易日收盤的折溢價，日期寫在標籤上，因為「前日」在週末與收盤後讀不出是哪天；帶正負號、不上色，22rem 以上後接「溢價／折價」，hover 指向上方即時的折溢價）。
    - **報酬**：標題列右側「12/10 資料」（Yahoo 算到前一個交易日）。同籌碼的格線，標籤跨前三欄、最後兩欄是「市價」「淨值」（hover 說明：市價是含息、已調整分割的總報酬；兩者的差距來自折溢價）；每個期間一列 24 px：近一週、近一月、近三月、近半年、今年以來、近一年、近兩年、近三年、近五年、近十年（來源有的才列），兩年以上在標籤後接 11 px `subtle-foreground` 的「年化」。數字帶正負號、依正負上漲跌色（寫成 0.00% 的不上色）。註腳說明市價與淨值報酬的差別、「兩年以上是年化，依數字推算，Yahoo 沒有標明」（data-sources §16 的推論）。
  - **ETF〔成分〕**（`fundamentals/EtfHoldingsSection.vue`）：三個區塊，各自的標題列寫出**自己的日期**，因為三者的揭露日不同、都不是今天：
    - **前十大持股**：標題列右側「10/1 資料 · 約每季揭露」。24 px 欄位標題（名稱、比重），每檔一列 28 px：名稱 12 px 後接 11 px `subtle-foreground` 的代號、比重的長條、比重（「57.57%」）、`›`。長條是 12 px 高、2 px 圓角的軌道（`border` 底）裡填 `border-strong`，**寬度是占整個基金的比例**（不像分價以最大量為滿格：債券 ETF 只有一個 2.34% 的產業，以最大值為滿格會畫成滿條）。台股持股整列是按鈕（hover `accent` 底），點了打開那一檔；海外持股（ISIN）不是按鈕、不寫代號（代號在 hover），沒有 `›`。最後一列是 500 字重的「前十大合計 77.80%」。註腳：「前十大持股是投信 10/1 揭露的，不是今天的持股；約每季更新一次。點台股那一列打開它的頁面。」（沒有台股持股時沒有第二句）。
    - **產業權重**：標題列右側「12/5 資料」，每個產業一列 24 px（名稱、同款長條、權重），先 5 個、展開到全部（同籌碼的展開列）。
    - **資產配置**：標題列右側「12/5 資料」，同報價統計的格線：股票、債券、現金、其他。最後一行註腳「產業權重與資產配置約每週更新。來自 Yahoo 股市。」（只寫有出現的那幾塊）。三塊都沒有時（黃金、期貨類 ETF，例如 00635U）只寫一行「Yahoo 沒有這檔的持股、產業與資產配置資料」；只有前十大沒有時，那一塊寫「Yahoo 沒有這檔的前十大持股」，其他照常。
  - **〔公司〕**：由上而下是「所屬概念」（`fundamentals/ConceptsSection.vue`）、「公司資料」、「持有這檔的 ETF」、公司行事曆，彼此隔 12 px 加髮絲線。概念在最上（E 批的決定）；公司資料緊接在後，讓不熟的股票先看得到它做什麼；行事曆最長，放最後（agent 的決定 2026-12-11，可推翻）。
    - **公司資料**（`fundamentals/CompanyProfileSection.vue`，Yahoo `fundamental`，和報價統計的市值、週轉率同一個請求）：標題列右側 11 px `subtle-foreground` 的「12/11 更新」（Yahoo 每天更新一次，時刻不固定：看過台北 02:00 與 08:02）。同報價統計的格線：董事長、總經理、發言人、成立、掛牌（第一次上市或上櫃的日期，所以不寫「上市」：可能是轉上市前的上櫃日）、資本額（「2,593.2億元」，實收）、已發行（「259.3億股」，hover 是完整股數並說明市值、週轉率用它）、董監持股。下面是 28 px 小標題「主要業務」與 12 px 的內文，收合時最多三行；Yahoo 的文字是固定寬度硬斷行的，所以接成一段，只有以「1.」「（2）」「三、」開頭的行另起一段（`businessParagraphs`）。最後是展開列，只在有東西可展開時出現（有聯絡資料，或主要業務超過三行；文字依內容是「顯示全部：主要業務全文、網址與聯絡資料」「顯示網址與聯絡資料」「顯示主要業務全文」），展開後內文不截斷，下面多一張標籤 56 px 的清單：網址（`foreground` 連結，hover 底線，後接 12 px `subtle-foreground` 的外部連結圖示，開新分頁）、英文名、電話、地址、會計師、股務代理；收合時寫「收合」。Yahoo 寫「N/A」的欄位當成沒有。特別股、權證、ETN 這類 Yahoo 全部欄位都空的，整塊只寫一行「Yahoo 沒有這檔的公司資料」，不排一整格「—」。
    - **持有這檔的 ETF**（`fundamentals/EtfHoldersSection.vue`，Yahoo `relatedETFs`）：標題列右側「11/30 資料 · 共 70 檔」（約月底的資料）。24 px 欄位標題（ETF、比重、規模 億元，hover 說明），每檔一列 28 px 的整列按鈕：名稱 12 px 與 11 px 代號、比重（這檔股票占那檔 ETF 的比重，依此由大到小）、規模（整數億元，整欄同一個單位、不帶小數，不到半億寫「<1」）、`›`；點了打開那檔 ETF。先 5 檔、展開到全部。註腳說明比重的意思、約每月底更新、不是今天的持股。沒有 ETF 持有時寫「Yahoo 沒有列出持有這檔的 ETF」。
    - **所屬概念**：Yahoo 只回這檔所屬概念中當天最強的最多 5 個（data-sources §8.2.2）。標題列右側 11 px `subtle-foreground`：回了 5 個時寫「當天最強 5 個 · 12:42」（hover 說明可能還有其他概念），不到 5 個時寫「共 2 個 · 12:42」；不在盤中時時間換成「最近交易日」（回應沒有日期）。下面一列 24 px 的欄位標題（「概念」「今日」「近20日」，數字欄各 56 px，hover 說明定義），每個概念一列 32 px 的整列按鈕（同類股的強弱排行）：名稱 13 px、今日 12 px 500 與近20日 12 px 400（都帶漲跌色）、`›`；點了打開那個概念的成分股頁。註腳 11 px `subtle-foreground`：「只列出當天最強的 5 個，這檔可能還屬於其他概念。今日與近20日都是成分股的簡單平均（含興櫃），近20日是對 20 個交易日前的收盤。來自 Yahoo 股市。」（不到 5 個時沒有第一句）。近20日是 Yahoo 的 `categoryRankMonth`：成分股收盤對 20 個交易日前收盤漲跌幅的簡單平均（data-sources §8.2.2，2026-12-14 驗證）。Yahoo 沒有回任何概念時寫「Yahoo 沒有把這檔列進任何概念」。ETF 沒有〔公司〕，所以沒有這一塊。
    - **公司行事曆**：「公司行事曆」，標題列右側是來源給的筆數（「最近 30 筆」，Yahoo 最多 30 筆，合併停券前的數目）。每個事件一列（上下 6 px、髮絲線分隔）：左側 40 px 的日期（還沒到的 500 字重 `foreground`，過去的 `muted-foreground`），右側第一行是事件（除息、除權、除權息、法說會、股東會、停券、恢復交易等來源給的名稱）與 11 px 的「還有 91 天」「今天」「進行中」，下面 11 px `subtle-foreground` 的細節（金額與發放日；時刻、國內外、地點；停止過戶期間），法說會的說明與股東會的地點最多兩行。跨年插年份列（第一列上方也有）。連續的停券日、連續的暫停交易合成一列，寫出期間與交易日數（2330 的 30 筆裡有 13 筆停券）：相隔不超過 4 天（週末與假日）算同一段，中間同一天的其他事件（例如法說會）不會把它切斷，合成的列標第一天，依第一天排序。其他同名事件（董監質押、增資股上市）各自是一筆，不合併。
  - 每個區塊各自載入，載入、失敗、沒有資料沿用籌碼的 `ChipsState`；沒有資料寫成說明（「這檔還沒有配發過股利」「Yahoo 沒有這檔的月營收」），不是錯誤。
- **價差**（期貨，`SpreadSection.vue`）：區塊標題「價差」，同報價統計的格線：期現價差（只有台指期、小台、微台，對加權指數）與近遠月價差（近二減近一），數值帶正負號、不上色，22rem 以上後接 11 px `subtle-foreground` 的「正價差／逆價差」（窄面板只靠 hover；指標名稱本身不截斷）。加權不在交易（收盤、未開盤、休市）時，第一列改名「對加權收盤」、不寫正／逆價差（這時的差大多是收盤後期貨的漲跌，不是期現價差），下方一行 11 px `subtle-foreground` 說明。
- **委買委賣**（指數與期貨，`OrderFlowSection.vue`）：標題列右側 11 px `subtle-foreground` 寫出涵蓋範圍：指數盤中「今日累計」、收盤後「12/8 全日」；期貨盤中「夜盤累計」「日盤累計」，收盤後「12/8 夜盤全場」（夜盤寫開盤那天），hover 說明單位與日夜盤各自從 0 算。內容和左右都同上方的內外盤（11 px 一列加 4 px 比例條）：賣方（委賣，`down`）在左、買方（委買，`up`）在右，同一頁兩條比例條讀法一致（使用者確認 2026-12-08：和五檔、漲跌家數的方向相反也可以，顏色已經分得清楚，三竹也是賣方在左）；下方是同報價統計的格線：委賣筆數、委買筆數、委買/委賣（兩位小數、不上色），指數另有成交筆數。指數的成交量放在報價統計（取自報價；報價改用 MIS 備援時沒有量，改用這組統計的成交量，兩者單位相同）。
- **新高、新低家數**（加權、櫃買的「漲跌家數」分頁，`HighLowSection.vue`）：漲跌家數下方隔 12 px 加髮絲線，標題「新高、新低家數」，右側 11 px `subtle-foreground` 的「上市櫃合計 · 13:30」（Yahoo 選股器的結果時間，較早的日子帶日期；hover 說明各條件各自更新、可能差十幾分鐘）。同報價統計的格線：20日新高、60日新高、240日新高（`up`）、240日新低（`down`），數字 500 字重；選股器只有 240 日新低，所以不湊 20 日、60 日新低。下面一行 11 px `subtle-foreground`：「上市、上櫃合計，加權與櫃買看到的是同一組數字。來自 Yahoo 選股器。」選股器不分市場，所以兩個指數的分頁顯示同一組數字，而不是只放在加權（agent 的決定 2026-12-11，可推翻）。
- **站上均線家數**（同上，`MaBreadthSection.vue`，緊接在新高、新低之後）：同樣隔 12 px 加髮絲線，標題「站上均線家數」，右側 11 px `subtle-foreground` 的「上市櫃合計 · 12/11 收盤」：選股器比的是**前一個交易日的收盤**，所以寫的是那個收盤日，不是抓取時間（hover 說明盤中不會變，並寫 Yahoo 的結果時間）。core 沒能確認日期時（`dateConfirmed` 為假）寫「上市櫃合計 · 推定 12/11 收盤」，hover 說明可能差一個交易日、不記進每日紀錄。同籌碼的格線：表頭「單位 家」、（空）、站上、跌破、站上比例；每條線一列 24 px：「5日線」「20日線」「60日線」（hover 補「週線／月線／季線」）、第二欄是 4 px 高的比例條（同漲跌家數：`up` 在左、`down` 在右、中間 1 px 間隙，沒有分母時是 `border` 空軌）、站上（`up`、500）、跌破（`down`、500）、站上比例（不上色，同外盤比以外的比率；10% 以上取整數、以下一位小數，分母是那條線自己的站上 + 跌破，為 0 時寫「—」不寫 0%）。下面是「每日站上比例」（28 px 小標題，右側 11 px `subtle-foreground` 的「有打開的日子才記錄」，hover 說明）：表頭第一格「收盤日」（跨前兩欄），後三欄是 5日線、20日線、60日線；第一列是上表那一天（500 字重 `foreground`），讓每條線從當天沿自己那一欄往下讀（finish review 2026-12-14：只在上表時，比較要在兩張表之間轉置）；之後每個有紀錄的日子一列 24 px（「12/10」`muted-foreground`，比例不上色）；中間沒有紀錄的交易日是一列 24 px、11 px `subtle-foreground` 的「12/7–12/8 沒有紀錄（2 個交易日）」（只缺一天時「12/9 沒有紀錄」），不補數字、不畫成連續；先 5 天，展開列（同籌碼）「顯示全部 7 天」。只有當天時不顯示這一塊，註腳多一句「打開這裡的日子會記下當天的數字，之後列在上方」。註腳：「比的是 12/11 的收盤價，盤中不會變。站上比例是站上 ÷（站上 + 跌破）；上市、上櫃合計，加權與櫃買是同一組數字。來自 Yahoo 選股器。」歷史只列比例不列家數、不畫圖：之後會由證交所與櫃買的全市場收盤回補完整歷史，這裡保持輕量（agent 的決定 2026-12-14，可推翻）。
- **漲跌家數的鎖漲跌停:** 未成交家數那一列的右側：「鎖漲停 16 · 鎖跌停 0」，數字用 `up` / `down`。不和漲停家數畫成部分與整體（鎖跌停可能比跌停多，含還沒成交的股票），hover 說明。
- **最佳五檔:** 每檔 24 px 高；委買在左、委賣在右，量條用 `up-soft` / `down-soft`，以兩側最大量為 100%。價格等於漲停價或跌停價的那一檔用 `limit-*` 反白（同明細與分價：4 px 圓角、左右 4 px，以負邊距抵銷，數字仍對齊欄緣），hover 寫「漲停價」「跌停價」；鎖跌停時賣方第一檔是「市價」、第二檔才是跌停價，「市價」沒有自己的價格，不反白。判斷用報價的 `limitUp`／`limitDown`；盤中零股的五檔用零股自己的漲跌停價（和整股相同）（使用者 2026-12-11 要求加標記，樣式沿用既有規則）。上方合計列寫出單位（「委買 4,712 張」，期貨是口、零股是股）；兩側的量各是一欄，同一欄有任一檔達百萬時整欄用萬（一位小數），不逐格切換。
- **淨值**（ETF，`EtfNavSection.vue`，在基本〔概況〕最上方，基金資料在它下方）：標題列右側 11 px `subtle-foreground` 是發行商最後一次更新的時間（今天只寫「13:30 更新」，較早的日子寫「12/7 13:30 更新」），hover 說明是發行商各自估算、各自決定更新頻率。下方同報價統計的格線：預估淨值、折溢價、公告淨值、單位數，都不上色（公告淨值的日期來源沒有寫，hover 照實說明，見 data-sources §1.2）；單位數是已發行受益權單位總數，用萬／億簡寫，22rem 以上後接 11 px `subtle-foreground` 的和前一日差異（帶正負號，不上色：申贖是資金流向，不是價格漲跌），hover 寫完整的總數與差異，以及「增加代表申購、減少代表買回」；折溢價同價差，帶正負號，22rem 以上後接 11 px `subtle-foreground` 的「溢價／折價」。折溢價用頁面的即時成交價計算（比發行商的數字新），成交價和預估淨值不是同一天時改用發行商公布的數字，hover 說明是哪一種。發行商還沒估值的新 ETF 寫一行「發行商還沒有公布這檔的預估淨值」。
- **盤中零股**（台股個股與 ETF，`OddLotSection.vue`，下半區「零股」分頁；半區裡沒有零股的五檔，放大才有）：標題列右側同淨值寫「13:30 更新」或「12/7 13:30 更新」，hover 說明時段、約每分鐘撮合一次、量的單位是股。格線是成交（依參考價上漲跌色）、漲跌幅、成交量（「773.4萬 股」）；下方是同最佳五檔的五檔（`OrderBook.vue`，量是股，合計列寫「委買 18.6萬 股」）。量一律寫出「股」，不讓人當成張。
- **盤後零股**（同上，盤中零股下方）：盤後資料，所以標題列右側一定寫日期：「12/8 14:30 撮合」；顯示的不是今天的結果時，交易日 14:30 前後接「 · 今日 14:30 後更新」，14:31–15:30 還沒有今天的結果時接「 · 今日結果尚未公布，每分鐘重查」。格線是成交、成交量（股）、委買價、委賣價（撮合後剩下的最佳價）。成交價對當日參考價（昨收）上紅綠色，後接 11 px 同色的漲跌幅：盤後零股的價格範圍同當日普通交易，以開盤參考價為基準（data-sources §1.1），所以不對當日收盤；hover 寫出參考價。沒有成交時寫「沒有成交」。

- **籌碼分頁（上半區，`chips/ChipsZone.vue`）:** 台股個股與 ETF 是該檔的籌碼，加權指數與台指期近月是大盤的籌碼，櫃買指數是上櫃法人金額；其他商品沒有這個分頁。
  - **子分頁**：上半區頂部一列 32 px、左右 12 px、間距 4 px 的子分頁，按鈕同技術分頁的週期列（24 px、6 px 圓角、12 px，選中 `accent` 底 500 字重），不隨內容捲動。個股：法人、資券、集保、主力；大盤：現貨、期貨、選擇權。只掛載選中的子分頁；上次的子分頁依商品類型記住。櫃買指數只有一個子分頁，不顯示子分頁列。
  - **半區與放大是同樣的內容**：子分頁的全部表格與往回載入都在，半區裡往下捲（使用者 2026-12-09：只能放大才看得到，等於少了一條看的路徑）。
  - **區塊標題列**（`chips/PostCloseHeading.vue`）：左側標題同其他區塊；右側 11 px `subtle-foreground`，依序是狀態註記、「12/4 資料」、更新頻率（集保「每週更新」），以「 · 」分隔，窄面板時截斷這段文字（單位不放這裡，所以不會被截掉）。盤中最新的是前一個交易日，所以一定寫出日期；當天的資料還沒到公布時刻時加「今日 18:00 後公布」，來源超過時刻仍未更新時改成 12 px `warning` 三角圖示加 `foreground` 的「12/7 尚未公布」（同狀態列的警示寫法）。同一個子分頁有多個區塊時，區塊之間上方 12 px 加髮絲線。
  - **小標題:** 區塊內的第二張表用 28 px 高、11 px 500 `muted-foreground` 的小標題（「每日買賣超」「未平倉淨額增減」「期現價差」）；小標題右側可以放同款按鈕的期間切換（主力的「1 日／5 日／20 日／30 日」）。
  - **數字表格:** 整個分頁共用一組格線（`chips/grid.ts` 的 `CHIPS_GRID`）：每列 24 px、左右 12 px、欄距 8 px、不換行；第一欄是 12 px `muted-foreground` 標籤（至少 48 px，吃掉剩餘寬度），其後是四個等寬、右對齊的數字欄，每欄最寬 96 px（6rem），寬面板時數字靠右聚在一起。數字少於四欄的表格空出前面的欄（標籤跨欄），券資比、外資持股、股東人數、Put/Call 比也放在同一組欄上，所以整個分頁的右緣都對齊。例外：同一區塊裡和上一張表同義的欄要上下對齊時（「未平倉口數」的買權、賣權淨額對齊上方億元表的同名欄），可以空出後面的欄。欄位標題列同高、11 px `subtle-foreground`，第一格寫單位（「單位 張」「單位 億元」「單位 口」「單位 點」）。合計列上方一條髮絲線，標籤 500 字重 `foreground`；數字不加粗（320 px 時放不下）。
  - **上色:** 法人的方向（買超／賣超、期貨淨多／淨空，包括交易淨額與未平倉淨額及其增減）、主力買賣超與集中度、選擇權的偏多偏空沿用內外盤的先例用漲跌色，並一律帶正負號；資券餘額與增減、券資比、持股比例與其變化、Put/Call 比、期現價差、分位數、選擇權的買權與賣權淨額不上色，只帶正負號。連續天數寫成文字（「連買 3」「連賣 2」，未平倉是「連增 4」「連減 2」），`muted-foreground`。
  - **張數:** 千分位整數。同一欄只要有一個值達到一百萬張（ETF 的 20 日合計），整欄改用萬、一位小數（「−133.7萬」「−98.5萬」），讓 320 px 面板也放得下；以欄為單位決定，不會在同一欄混用，否則右對齊的欄裡大的數看起來反而短。金額以億元、一位小數。
  - **註腳:** 數字的定義與限制（近似值、坊間讀法、不含當天到期）寫在區塊最後，11 px `subtle-foreground`、上方 8 px，一句說完；不用 tooltip。
  - **展開列:** 「顯示近 20 日」這類展開是 28 px 高的整列文字按鈕（11 px `subtle-foreground`，hover `accent` 底與 `foreground` 字），收合時寫「只看近 5 日」。
  - **往回載入**（vision.md「資料的深度」，`chips/HistoryFooter.vue`）：有歷史的表格先給第一段，底下同一列 28 px：左側（需要時）是展開／收合，右側是「載入更早 10 日」「載入更早兩個月」這類按鈕（以日數計的按鈕不和左側「顯示已載入的 76 日」的交易日數混在同一種單位），一路到來源的起點。載入中這一格換成 11 px `subtle-foreground` 的進度、剩餘時間與一句白話原因（「載入中 4／10，約 15 秒（受證交所查詢頻率限制）；看長期改用週、月較快」「載入中，約 5 秒（受期交所查詢頻率限制）」；剩餘時間無條件進位，見「提示與可發現性」第 5 條與 vision.md「使用者感受得到的限制要主動說明」）；整個區塊還沒有資料時，同一句寫在骨架下方，到起點時換成「已到證交所資料的起點（2004/4/7）」；週、月另說明「第一週不完整，所以不列」。這段文字可以換行、不截斷。資料邊到邊出現：還沒到的列先顯示日期與四條骨架，查不到的列寫「休市，沒有資料」「還沒有週合計」「交易所沒有這週的合計」，失敗的列寫可點的「無法取得 · 重試」（兩者都是 11 px `subtle-foreground`），都不讓整張表等待。
  - **個股外資持股:** Yahoo 當天的法人先出，持股晚一點才補，所以這一列用最近一個有值的日子；和法人的日期不同時，數值右側先寫「12/4 資料 · 」再接「較前日」。
  - 個股：
    - 法人：三大法人（買賣超、連續、5 日、20 日；外資持股與「較前日 ±0.02 百分點」（持股落後時前面加「12/4 資料」）；「每日買賣超」小標題下先顯示近 5 日，展開到近 20 日）。
    - 資券：融資、融券、借券賣出的餘額、當日增減、5 日、20 日；下方髮絲線後是券資比與融資使用率，數值放在餘額那一欄。
    - 集保：1,000 張以上、400 張以上、10 張以下的占集保比例與人數，加股東人數；人數欄標題是「人數（人）」，數字不再逐格加「人」（320 px 時三百多萬人放不下）。
    - 集保的「大戶與持股比例」（Yahoo，每週）：表頭第一格是已載入的期間與週數（「2024/12/13–12/4，102 週」），最右欄是最新一週的日期；每個數字一列 32 px：標籤（千張大戶、大戶人數、外資持股、董監持股）、跨三欄的 24 px 折線（`LineSparkline`，中性色，虛線是期間第一週的水準，各列各自的刻度；比例的高度至少代表 1 個百分點、人數至少 5%，幾乎沒動的數字畫成平線，不會被放大成斷崖）、最右是最新一週的值。四列共用十字線：指向時最右欄換成那一週的日期（`foreground`）與數字，來源缺的那一週寫 11 px `subtle-foreground` 的「沒有資料」。來源缺的週在折線上是斷點，不補 0、不內插。下面「每週」小標題：週、千張大戶、人數、外資、董監，先 8 週，展開到已載入的全部，跨年插年份列；整列都缺時寫「沒有資料」，單格缺時是 `subtle-foreground` 的「—」。往回載入每次兩年，到起點時寫出各數字的起點（「千張大戶從 2019/12/6、外資持股從 2019/11/1 起」）。ETF 沒有的數字（千張大戶、人數、董監）整列、整欄不顯示，上方一行 12 px `muted-foreground` 說明 Yahoo 不提供 ETF 的千張大戶與董監歷史（上方最新一週的表格仍有千張以上，所以寫「歷史」），並指向完整分級；表格的數字欄仍靠右，標籤欄跨過空出的欄。
    - 集保的「完整分級歷史」（集保查詢頁，選用權限，[ADR 0014](docs/decisions/0014-optional-host-permissions.md)）：沒授權或這檔還沒要求過時，區塊內先是 12 px `muted-foreground` 的說明（查什麼、為什麼要授權、Chrome 視窗會寫什麼），下方 24 px 的 outline 小按鈕（「允許並載入近 12 週」；已授權時「載入近 12 週」；授權被撤銷時「重新允許並繼續」），再下面 11 px `subtle-foreground` 寫出代價（「12 週約 40 秒（集保要一週一週查）」）與「不授權也能看上方的最新一週與大戶歷史」；拒絕時這一行換成「沒有取得授權，所以沒有向集保查詢」。表格同買賣超歷史的寫法：週、400張以上、10張以下（占集保）、股東人數（完整位數，和上方表格一致）；千張以上已在上方逐週畫出，所以只有 ETF（Yahoo 沒有千張大戶）才多一欄「千張以上」；每列可展開成 15 個級距（展開的範圍從表頭到合計鋪 `bg-accent/50`，和展開列的 `bg-accent` 連成一塊；由大到小，欄是人數、占集保、較上週百分點，不上色），合計列在最後；前一週沒有資料時說明沒有較上週。資料邊到邊出現，查無的週寫「集保查無這週的資料」。底部載入列：「載入中 4／12，約 25 秒（集保要一週一週查）」，翻到清單以外的空週時換成「集保沒有這週的資料，正在確認是不是已經到最早的一週，約 35 秒」，到起點時「集保最早只到 2023/9/15，更早只看得到上方的千張大戶」（ETF 是「更早的查不到」）。表頭用「400張以上」「10張以下」不加空白，是為了 320 px 時放得下。
    - 主力（Yahoo 主力進出）：「主力買賣超」（張）與「集中度」兩列，欄是 1 日、5 日、20 日。「分點排行」小標題右側切換 1／5／20／30 日（資料不足的期間不顯示）。下面是「買超分點（張）」「賣超分點（張）」兩張表（之間 8 px），各先顯示 5 名、展開到 15 名：1 日的欄是買進、賣出、買賣超；多日的欄是「上榜」（「11 天」，`muted-foreground`）與買賣超。註腳說明主力與集中度的定義；多日時加一句「多日合計只算分點擠進前 15 名的那幾天，是近似值，可能高估也可能低估」；成交量取不到時加一句集中度暫缺。
  - 大盤：
    - 現貨：三大法人買賣（上市，買進、賣出、買賣超，億元）；櫃買指數同一張表，標題是「（上櫃）」。下面是「買賣超歷史」：小標題右側切換日／週／月（同主力的期間切換，每台電腦記住上次的期間），表頭第一格是「日期」「週」「月」，欄是外資、投信、自營商、合計的買賣超（億元、漲跌色）。週在 32rem 以下只寫週一（「11/30」），以上寫「11/30–12/4」；本週、本月寫「本週」「本月」，32rem 以上加上交易所合計涵蓋到哪天（「本月 至 12/4」：證交所的週、月合計比日報晚更新），註腳在所有寬度都寫出「本月目前公布到 12/4」；被藏起的後半段仍留給讀屏（`sr-only`）；跨年時在該年第一列上方插一列 24 px、11 px 500 `subtle-foreground` 的年份（「2025」），標籤不重複寫年。每列可展開（同未平倉結構的 › 列），展開後是那一期的完整報表：買進、賣出、買賣超，列出外資、外資自營商、投信、自營商與縮排的自行買賣、避險、合計；表頭第一格是週、月合計涵蓋的日期（「11/1–11/30」）。舊報表沒有的列（2014 年 12 月前的自營商拆分、2017 年 12 月前的外資自營商）照樣列出、數字是 `subtle-foreground` 的「—」，下方一行註明「這份報表沒有分列…」，不當成 0。
    - 期貨：台指期法人（交易淨額、多單、空單、未平倉淨額，未平倉淨額 500 字重）；「未平倉淨額增減」（1 日、5 日、20 日、連續）；「未平倉淨額近一年」：每個法人一列 32 px，標籤後跨三欄的 24 px 高零軸走勢圖（`ui/sparkline/BaselineSparkline.vue`：零軸以上 `up-soft` 填色、`up` 線，以下 `down-soft`、`down`，零軸是 `border-strong` 2-2 虛線，各列各自的刻度、一定包含零），表頭第一格「單位 口」，最右欄是「一年分位」（整數百分比，不上色）。各列刻度不同，所以註腳寫明「各列刻度不同、都含零軸」，圖的無障礙名稱帶出該列一年的最低與最高值。三張圖共用十字線（1 px `chart-crosshair`）：指向任一張時，欄標題換成那一天的日期（`foreground`），三列換成當天的淨額（帶漲跌色）。註腳先說「多單、空單是未平倉口數」，再寫出期間起點、交易日數與分位的讀法。下方「期現價差」小標題另起一張表（台指期近月、加權指數、價差，列名「即時」），因為它是即時資料，不屬於上方標題的盤後日期。
    - 選擇權：「台指選擇權法人」（億元：買權淨額、賣權淨額、偏多偏空，偏多偏空 500 字重）、「未平倉口數」（口：買權淨額、賣權淨額）、「每日偏多偏空」（外資、投信、自營商、合計，先 5 日、展開到 20 日），註腳說明金額是權利金價值、偏多偏空是坊間讀法；其下「選擇權 Put/Call 比」（未平倉與成交量，最新一日與前一日，前一日 `muted-foreground`）、「未平倉比走勢」（28 px 小標題，右側 11 px `subtle-foreground` 寫已載入的期間與日數，指向圖時換成 `foreground` 的那一天與比率；下方 40 px 高、左右 12 px 的折線 `ui/sparkline/LineSparkline.vue`：`foreground` 1.25 px 線、100% 是 `border-strong` 2-2 虛線、刻度一定包含 100%，不上漲跌色）、「每日」（單位 口：賣權、買權未平倉，未平倉比、成交量比，成交量比 `muted-foreground`；先 5 日，跨年插年份列，日期不在今年時寫「2025/12/4」）；再下「選擇權未平倉結構」：每個到期日一列 24 px 的按鈕（左側 12 px `subtle-foreground` 的 › 與「12/9 週三」「12/16 月」，然後最大痛點（500）、買權牆、賣權牆），展開時該列 `accent` 底、› 轉 90°，下方縮排 10 px 列出前三大買權與賣權的履約價與口數、全部履約價的未平倉合計與該到期日的 Put/Call 比。最近的到期日預設展開；先顯示 4 個到期日，展開看全部。
  - 每個區塊各自載入：版面固定，所以載入中是骨架；失敗是區塊內的 `ErrorState`；沒有資料時一行 12 px `muted-foreground` 說明（「集保沒有這檔的股權分散資料」）。三種狀態由 `chips/ChipsState.vue` 統一。
- **鍵盤（`keys.ts`）:** `1`–`9` 切上排第 n 個分頁，`Shift+1`–`9` 切下排（依 `event.code`）；選到被藏起的那一排時，先離開全螢幕或還原另一區的放大。`[`／`]` 切上半區的子分頁，在技術分頁則切週期。`Z`／`Shift+Z` 放大或還原上／下半區（全螢幕時不作用）。`Esc` 依序：關閉選單 → 離開全螢幕 → 還原放大 → 返回。按著 Meta、Ctrl、Alt 時這些鍵都不作用（⌘[、⌘] 是上一頁、下一頁），輸入框有焦點時也不作用。
- **新聞分頁:** 區塊標題「最新新聞」右側是 11 px `subtle-foreground` 的「Yahoo 股市 ↗」外部連結。每則是滿版連結列（左右 12 px、上下 8 px、髮絲線分隔、hover `accent` 底）：標題 13 px 最多兩行，下方 11 px `subtle-foreground` 相對時間（一天內「55 分鐘前」，之後顯示日期）。顯示 RSS 的全部（約 20 則）。
- **載入狀態:** 版面固定的內容（報價統計、評價、新聞列表、價格）用 `surface-sunken` 骨架；圖表等版面不固定的內容用 spinner（`ui/loading/`）。

### 市場清單（`features/market/QuoteRows.vue`）

排行與類股成分股共用：與自選清單同樣的列結構（44 px、名稱與代號、14 px 600 價格、漲跌幅與點數），可選的名次欄（20 px 寬、11 px `subtle-foreground` 靠右）與一個額外數值欄（64 px、12 px）。漲跌停的價格用 `limit-up` / `limit-down` 反白底；今天曾漲跌停、現在已打開的，價格改成同色的 1 px 內框（反白是「鎖著」，內框是「打開了」），hover 說明，容器 22rem 以上代號後面再寫「漲停打開」「跌停打開」（11 px、漲跌色）。上市櫃合併的清單（排行的「全部」、概念、集團、電子產業的成分股）在代號後寫「上市」「上櫃」（22rem 以上；旁邊有打開標示或注意、處置標籤時要 32rem 以上；放不下時以省略號截斷，不切半個字）。代號後面是注意、處置標籤（見「注意股、處置股」）。hover 或焦點時，名稱儲存格右端出現＋覆蓋按鈕，加入或移出目前群組（已在時顯示 ✓）；在列上按右鍵開啟群組選單（同詳情頁星號）。載入中是同欄位的骨架，標題列已寫出欄名（`RowsSkeleton`）；類股指數清單用自己 40 px 列的骨架。

- **排行控制列:** 第一列是上市／上櫃／全部（上市櫃合併，hover 說明）分段，1 px 高 16 px 的 `border` 直線，價量／法人分段（都同群組分頁款式），右側是「加入：自選 ▾」（`CurrentGroupPicker`：12 px，群組名 500 `foreground`，選單可切換目前群組）；第二列是該類別的排行種類（價量 5 個、法人 3 個，不需捲動），右側 11 px `subtle-foreground` 的資料時間（「13:22 排行」或法人排行的「12/3 資料」；21rem 以下只留時間或日期，hover 補全）。21rem 以下兩列的按鈕左右內距從 8 px 縮成 6 px，「加入：」前綴也省略（title 仍寫出會加入哪個群組），320 px 才放得下。類股和排行共用市場選擇；類股沒有合併，選「全部」時類股顯示上市。類股成分股頁在標題列下方有一列 36 px：左側 11 px「成分股」，右側同一個 `CurrentGroupPicker`。
- **已在目前群組:** 代號後面常駐 12 px `primary` 的 ✓（hover 才出現的＋／✓ 按鈕之外）。
- **載入失敗（`ErrorState`）:** 置中，12 px `foreground` 標題（「無法取得排行」）、11 px `muted-foreground` 原因（「Yahoo 股市沒有回應 · 畫面是 15:31 的資料」）、24 px 高的「↻ 重試」ghost 按鈕。

### 類股（`features/market/SectorsPanel.vue`、`SectorIndexList.vue`、`StockGroupList.vue`、`ConceptRanking.vue`、`CmoneyGroupsPanel.vue`、`GroupRankList.vue`、`SectorPage.vue`、`GroupPage.vue`、`CmoneyGroupPage.vue`）

- **分類列:** 40 px，按鈕同排行（21rem 以下左右內距縮成 6 px）：「上市」「上櫃」、1 px 高 16 px 的 `border` 直線、「概念」「集團」「電子產業」，和 Yahoo 類股頁的分頁相同（電子產業是比電子類股指數細的 35 組）、再一條直線、「族群」（CMoney 的族群，選用來源）。第一條直線左邊是一個市場的類股指數，中間是 Yahoo 的分組（上市櫃合併、沒有指數），右邊是 CMoney；hover 說明各是什麼。上市／上櫃沿用排行共用的市場選擇；選了哪一類存在這台電腦（`ui.sectorKind`）。只有看得見的那一類會抓資料。
- **類股列:** 40 px 高的整列按鈕。左側 80 px：類股名 13 px 500、下方 11 px `subtle-foreground` 指數值。中間是以零軸為中心的長條：1 px `border` 零軸，漲往右（`up`）、跌往左（`down`），高 10 px、2 px 圓角，長度以當下最大的漲跌幅為滿格。右側 48 px 的漲跌幅（12 px 500、漲跌色）、56 px 的成交比重（上行 12 px 百分比，10% 以上取整數、以下一位小數、不到 0.1% 寫「<0.1%」；下行 11 px `muted-foreground` 成交值），最右 14 px 的 `›`。成交比重的分母是清單裡列出的各類股成交值合計，不是整個市場（各列加起來是 100%；不含 ETF、權證等沒有類股指數的商品，上櫃還少了沒有 Yahoo 指數的類股，比重因此偏高），欄位標題與儲存格的 hover 都說明。依漲跌幅由高到低排序。
- **分組清單（概念、集團、電子產業）:** 集團、電子產業只有名稱、沒有報價，列出來不發任何請求；概念是全部 101 組的強弱排行（見下方「強弱排行」）。由上而下：
  - 篩選框：同搜尋框的凹陷樣式（32 px），左側 14 px 的 `ListFilter` 圖示（和頂部搜尋的放大鏡區分：這裡只篩名稱），placeholder「篩選 101 個概念」；比對名稱的一部分，不分大小寫、全半形與空白。Enter 打開第一個結果，Esc 先清空、再按才離開。有字時下面只剩結果，小標題「符合的概念 3 個」；沒有結果寫「沒有名稱含「xx」的概念」（12 px `muted-foreground`）。
  - 「最近看過」：從這裡打開過的組（同一類，新的在前，全部類別合計最多 8 個，存在這台電腦的 `ui.recentGroups`），格式同下方的全部。
  - 概念：「強弱排行 · 101 個」（下方「強弱排行」）。排行失敗、又沒有上次的結果時，退回名稱的格子。
  - 集團、電子產業：「全部 65 個 · 依筆畫」：名稱的格子，兩欄（容器 32rem 以上三欄），每格 32 px、13 px、左 12 px 右 8 px、下方髮絲線，右端 14 px `subtle-foreground` 的 `›`（和類股列、強弱排行一樣是進入成分股頁的入口），hover `accent` 底，名稱截斷時 hover 有全名。最後一列不滿時補空格（`gridFillers`，依兩欄或三欄），髮絲線一律滿版。數字開頭的排最前，中文依筆畫（台灣索引的慣例），英文名稱排在最後；Yahoo 自己的順序沒有規則可循（agent 的決定，可推翻）。
- **強弱排行（`GroupRankList.vue`，概念與族群共用）:** 28 px 小標題「強弱排行 · 101 個」，右側 11 px `subtle-foreground` 寫口徑與時間：概念是「簡單平均 · 11:44」（盤中抓的時間；不在盤中寫「12/11 收盤」），族群是「族群指數 · 12/14 收盤」。兩種口徑不同（Yahoo 是成分的簡單平均、即時；CMoney 是自編指數、盤後），所以口徑一定寫在標題列，hover 說明。表頭 24 px、固定在捲動區頂端：名次、名稱、數字欄（概念「今日」「近20日」，盤外與開盤前「今日」改寫「當日」；族群「日」「週」「月」），點表頭排序（數字欄先由強到弱、名稱依筆畫，再點反向），選擇存在這台電腦（`ui.conceptRankSort`、`ui.cmoneyRankSort`）。每列 32 px：名次（依目前排序欄由強到弱算，平手同名次，由弱到強排時寫 101、100…）、名稱、以零軸為中心的長條（排序欄的值；概念 22rem、族群 32rem 以上才有）、數字欄（12 px、漲跌色）、`›`。沒有數字的（還沒成交、CMoney 沒給週月）排在有數字的後面，這次沒取到的（`missing`）再排在最後並寫明，兩者不論升降冪都在最後，不會被讀成最弱。窄面板（22rem 以下）族群只留「日」和排序中的那一欄。agent 的決定 2026-12-14，可推翻。
  - 概念的載入：一輪要約 15 秒，所以持久化上次的排行、先顯示並標時間；第一次打開時先列 Yahoo 當天最強 5 個（一個小請求），標明其餘還在載入（只有依今日由強到弱排時這樣做，其他排序等全部到齊）。
- **族群（CMoney，`CmoneyGroupsPanel.vue`）:** 選用來源，第一次打開時說明並請使用者授權 `www.cmoney.tw`（`CmoneyAccessGate.vue`，同集保、美股延長時段）。分類列下方再一列 36 px 的「概念」「細產業」「集團」（`ui.cmoneyKind`）、篩選框，然後是強弱排行（集團沒有族群指數，改列名稱的格子，右側寫「沒有族群指數」）。細產業的名稱拆成兩段：產業本身在前（`IC-設計`），所在的鏈（`電子上游`）以 11 px `subtle-foreground` 跟在後面，hover 有全名；依名稱排序時用前一段，篩選比對全名（打「電子上游」找得到）。日期用 `cmoneyDateLabel`：「12/14 收盤」；收盤後 CMoney 還沒換成當天時加「· 今天的還沒更新」（`foreground`，提醒不是今天的）；core 對不出日期時寫「日期無法確定」。下載失敗而有上次存下的頁面時，照樣顯示並在下方寫「無法更新：… · 顯示的是 12/11 收盤的數字」與重試。
- **族群的成分股頁（`CmoneyGroupPage.vue`）:** 同分組的成分股頁：標題列右側是成分股即時報價的簡單平均（「簡單平均 · 非指數」），副標「CMoney 細產業 · 3 檔」。下方先一列 28 px 的「族群指數 · 12/14 收盤」與「日 −1.65% 週 −24.01% 月 −17.40%」（11 px，數字漲跌色，hover 說明是 CMoney 自編、推測依市值加權、盤後），再下面是整組漲跌與成分股。CMoney 的成分只有代號：用證券清單對應上市或上櫃，對不到的在最後一行列出（「可能是興櫃或已下市」）。
- **成分股頁:** 標題列同個股詳情（名稱、「上市類股 · 96 檔」、右側類股指數與漲跌幅，hover 說明指數是發行量加權），下方是整組漲跌（見下），再下面是「成分股」與 `CurrentGroupPicker` 一列、市場清單；額外欄「成交張」。漲跌停反白依報價的漲跌停價，和整組漲跌的漲停、跌停家數用同一條規則，所以數得起來。
- **分組的成分股頁（`GroupPage.vue`）:** 從類股的分組清單、頂部搜尋或詳情頁的所屬概念打開（只有從類股打開的會記進「最近看過」）。沒有指數，所以標題列右側是成分股漲跌幅的**簡單平均**（20 px 600、漲跌色），下面 11 px `subtle-foreground` 寫「簡單平均 · 非指數」，hover 說明每檔權重相同、大型股和小型股一樣重、還沒成交的不算。副標「概念股 · 62 檔 · 上市櫃合併」；清單的代號後寫上市／上櫃。Yahoo 沒有列出成分時寫一行說明，不是錯誤。
- **整組漲跌（`GroupBreadthStrip.vue`，類股與分組的成分股頁、自選群組共用）:** 同詳情頁的漲跌家數：一列 12 px，左「上漲 5 漲停 0」（`up`）、中「平盤 1」（`muted-foreground`）、右「跌停 4 下跌 26」（`down`），上漲、下跌的數字 600、漲停與跌停 11 px，下方 4 px 的上漲／平盤／下跌比例條（`up`／`border-strong`／`down`，什麼都還沒成交時只剩 `border` 底），再下一列 11 px `subtle-foreground`：左側「簡單平均 −6.23% · 中位數 −6.41%」（數字依正負上漲跌色，各有 hover 定義；分組頁的平均已在標題列，這裡只寫中位數），右側有未成交的才寫「未成交 2 檔」。類股頁同時有指數與簡單平均：兩者差很多（半導體 2026-12-11 盤中指數 −5.31%、簡單平均 −6.23%）代表大型股和多數股票走得不一樣，所以兩個都給。

### 提醒（`features/alerts/`、`features/instrument-detail/AlertsSection.vue`）

設計見 [ADR 0011](docs/decisions/0011-alerts-v2.md)。

- **詳情頁的「提醒」分頁**：標題列右側是「全部提醒 ›」與「＋ 新增」兩個文字按鈕。列出所有涵蓋這一檔的提醒，包括多檔與群組的提醒。每列上下 4 px：
  - 14 px 鈴鐺：監看中用 `primary`，其他狀態用 `subtle-foreground` 的關閉鈴鐺。
  - 條件描述 12 px，非監看中時用 `muted-foreground`，最多兩行（多個條件以「，且 」串接，一行放不下）；第二行 11 px `subtle-foreground`：自己的提醒是頻率，多檔或群組的提醒是「對象 · 頻率」。點文字進入編輯頁。
  - 右側 11 px 狀態（監看中、已暫停、這一檔已暫停、「12/4 13:42 已通知」）與 24 × 24 px 圖示按鈕：自己的提醒是重新啟用、刪除；多檔或群組的提醒是「這一檔暫停／恢復」（另有這一檔的重新啟用）。
- **提醒總覽頁**（`AlertsPage.vue`）：標題「提醒」，副標題「N 個監看中 · M / 100」，右側「＋ 新增」。
  - 「最近通知」：每則一列，6 px 圓點（未讀為 `primary`，已讀透明）、12 px 500 商品名稱、`muted-foreground` 條件、第二行 11 px `subtle-foreground` 的當時數值、右側時間。最多先顯示 8 則，下方 28 px 的「顯示全部 N 則」。進入頁面即標成已讀（未讀以進頁前的時間判斷，所以這一次仍看得到圓點）。
  - 有啟用中的提醒含美股延長時段、這台電腦卻沒有 Nasdaq 權限時（權限不跟著同步），「全部提醒」標題下方一行 11 px `muted-foreground` 說明那些時段不會檢查，右側 outline「允許」。
  - 「全部提醒」：每個提醒一列，下方髮絲線；監看中的排在前面。對象 12 px 500 加上條件（最多兩行），下一行頻率與上次通知時間；右側狀態（監看中、已通知、已暫停、群組已刪除）與 24 × 24 px 的暫停／繼續（或已通知時的重新啟用）、刪除。點列進入編輯頁。
- **編輯頁**（`AlertEditor.vue`，使用者裁決 2026-12-04：緊湊表單，參考 TradingView 的建立警示）：一個條件時一個畫面看完，不必捲動；三個條件加上多檔對象時，popup 可能要捲動，底部動作列固定。頁面收起頂部搜尋列（同詳情頁）。
  - 表單是兩欄格線：左欄 40 px 的 12 px `muted-foreground` 標籤（對象、條件、頻率），右欄是控制項；列距 20 px，上方髮絲線。
  - 對象：「指定商品／自選群組」兩段切換（同群組分頁款式）。指定商品時是 24 px 高的商品 chip（`accent` 底、× 移除）加「＋ 加入」，按了才出現凹陷底色的搜尋框（還沒選任何商品時直接顯示），結果在下方（28 px 一列：代號、名稱、市場、＋），搜尋中、找不到、清單載入失敗各有一行 11 px 說明；自選群組時是群組下拉（「自選（6 檔）」）。
  - 條件（全部成立才通知，最多 `MAX_CONDITIONS` 個）：每個條件一組，第一組的標籤是「條件」，之後每組是「且」（同一個左欄、同樣的 12 px `muted-foreground`），組與組之間 12 px（比區塊間的 20 px 近，看得出是同一段）。
    - 兩個以上時，每組控制列的最右側有 32 × 32 px 的 × 移除鈕（`subtle-foreground`，hover `accent` 底），移除後焦點移到「加條件」（沒有時移到前一組的數值欄或下拉），toast 提供「復原」；被移除的條件已經不能和現有的條件組合時，不復原並以警告 toast 說明。只剩一個時沒有移除鈕。新增的一組取得焦點：有數值欄時選取其中的預設值，否則是它的下拉。
    - 有多組時，下拉與方向切換的無障礙名稱帶組序（「第 2 個條件」「第 2 個條件的方向」）；目前值清單緊接在說明下方（不留上方的 4 px），組內比組距緊。
    - 最後一組下方是「＋ 加條件」文字按鈕（同對象的「＋ 加入」款式）與 11 px 說明「全部成立才通知，最多 3 個」；到上限時整行不顯示。
    - 新增的條件從「最能確認第一個條件」的項目開始：盤中條件依序是量比 ≥ 2 倍、振幅 ≥ 5%、成交量；籌碼條件是另一個法人的連買／連賣（方向跟第一個條件）、買超／賣超、融資。跳過和既有條件同一件事的項目（外資連買不會加在外資賣超旁邊、成交量與量比算同一件事），以及用預覽資料判斷已經成立的項目（`compute/alert-templates.ts` 的 `nextTemplate`）。
    - 盤後的籌碼條件只能和籌碼條件組合（`canCombine`）：有其他條件時，每組的下拉只列出能和其他組組合的項目，選單底部固定一行 11 px `subtle-foreground`（上方髮絲線，不隨選項捲動）說明原因與做法（「籌碼條件在收盤後判斷，只能和籌碼條件組合。要改用籌碼條件，先移除其他條件。」）。不會因為某一組換了類別而改掉其他組。
    - 改了對象使某組條件不再適用時，該組換成第一個適用且相容的項目；沒有任何可用的項目時移除那一組，並以警告 toast 說明。
    - 較新版本建立、這一版不認得的條件：以它的描述顯示成唯讀的一組，儲存時原樣寫回。
  - 每一組條件是一列控制項，分成兩半，窄面板時以「半」為單位換行：
    - 前半是條件下拉（依類別分組，選單同其他浮動層），共 24 項。成對的反向條件在選單裡只有一項，標籤多半寫出兩個方向（「漲幅／跌幅」「外資連買／連賣」；價格、RSI、開盤跳空、KD 交叉只寫名稱），旁邊是方向的兩段切換（同頻率的款式，選中 `accent` 底 500 字重；文字是各自的關鍵詞：漲幅／跌幅、以上／以下、跳空漲／跳空跌、黃金交叉／死亡交叉）。沒有反向的條件（振幅、成交量、量比、漲停打開、漲停委買）沒有切換。配對表在 `compute/alert-templates.ts` 的 `CONDITION_CHOICES`，儲存的仍是各方向自己的 (metric, op)。
    - 後半是需要時的參數下拉（「5 分鐘內」「20 日線」）與數值欄位（凹陷底色、右對齊；前綴 12 px `muted-foreground` 的 ≥ 或 ≤，後綴 % 或量的單位）。
    - 前半依內容決定寬度：放得下就整列一行，否則後半換到下一行；最窄（320 px）時，長標籤的方向切換也會換到選單下方，標籤不被截斷。
    - 切換方向時保留參數與已輸入的數字；數字還是原方向的預設值時（RSI 70、價格現價 +1%），改成新方向的預設值（RSI 30、現價 −1%）。換到另一個條件項時，從它的第一個方向與預設值開始。
    - 控制項下方是 11 px `subtle-foreground` 的所選條件說明，再下方是這個條件的「目前值」：3 檔以內每檔一列（名稱、「目前」與數值，這個條件已符合的加粗並標「已符合」）。超過 3 檔時，最後一組下方是一句摘要（「目前 5 檔都還不符合」或列出已符合的；多個條件時寫「符合全部條件」），多個條件時每組另有一行「目前 7 檔中 2 檔符合這個條件」。
    - 全部條件都已成立時，顯示 `warning` 圖示加中性文字的提示（放在最後一組下方）；有條件要和前幾次檢查比較（急漲急跌、創今日新高低、漲停打開）時無法預覽，不顯示。盤中條件是「目前已經符合，盤中下一次檢查就會通知。」；盤後條件新增時是「最近一個資料日已經符合，新增後下一次檢查就會通知。」，編輯時只寫「最近一個資料日已經符合。」（編輯過的提醒只在條件改過時才重新判斷）。
  - 頻率：三段切換（一次、每天一次、每次成立），下方一行說明；「每次成立」時說明後面接「間隔」下拉。盤後提醒（籌碼條件）以資料日計，「每次成立」沒有間隔：不顯示間隔下拉，說明改成「前一個資料日不成立、這個資料日成立才通知」，摘要句與清單的頻率也不寫間隔。
  - 時段（目標有美股、不含指數時才出現，[ADR 0016](docs/decisions/0016-us-extended-hours.md)）：同頻率的兩段切換「正規時段／含盤前、盤後與夜間」，預設正規時段（使用者裁決）；下方一行說明。條件有價格、漲跌幅以外的（量、振幅、K 線、籌碼）時第二段停用（50% 不透明度），說明改成「延長時段只判斷價格與漲跌幅；這些條件只在正規時段檢查。」。沒有 Nasdaq 權限時，點第二段會在同一次點擊裡請求權限，被拒絕時維持正規時段並出 warning toast。摘要句在「時通知」後接「（含盤前、盤後與夜間）」，清單的頻率後接「 · 含盤前、盤後與夜間」，通知內文的「現價」換成那筆成交的時段（「盤前 212.00（+12.00，+6.00%）」，漲跌對前一次正規收盤）。
  - 底部黏住的動作列：上面一行 12 px `muted-foreground` 的整句摘要（「台積電 2330 跌幅 ≥ 3% 時通知，只通知一次」；多個條件以「，且 」串接）；有數值沒填或不合理時，同一行改成說明，多組時寫出是哪一組（「第 2 個條件還沒有填數值」「條件的價格或量要大於 0」），下面是動作：編輯時左側 `danger` 色的「刪除」，右側「取消」與 `primary` 實心的「新增提醒／儲存」。
  - 從商品頁進入時預設「價格 ≥ 現價 +1%」（依跳動單位進位），游標停在數值欄並選取，輸入後按 Enter 即可儲存。
  - 下拉一律用 `ui/select/SelectField.vue`（reka Select，32 px 凹陷底色，選單同浮動層），不混用原生 `<select>`。選單需要說明為什麼少了某些項目時，用它的 `note`：固定在選單底部的一行 11 px `subtle-foreground`（上方髮絲線，不是選項），同時以 `aria-describedby` 掛在 trigger 上。
- 數字欄位不顯示瀏覽器原生的上下箭頭。
- 自選列有個別指定的提醒（不含群組提醒，否則整個群組每列都有）時，代號列尾端顯示 12 px 的 `primary` 鈴鐺。
- App 開著時觸發提醒會跳 toast（單檔：「名稱：條件」與「查看」；多檔：「N 則提醒通知」）。

### 狀態列與 toast（`App.vue`）

- **狀態列:** 高 36 px、上方一條髮絲線、左右 6 px。左側是區塊切換（自選、類股、排行、庫存），按鈕與群組分頁同款（24 px、選中 `accent` 底 500 字重）；狀態列寬度在 22rem 以下（320 px 的側欄）時，按鈕左右內距 6 px、項目間距 4 px，時間後面的「更新」移到 hover，時間本身不被截斷；中間靠右是 11 px `subtle-foreground` 的「HH:MM:SS 更新」，連線失敗時改為 `foreground` 的「連線失敗 HH:MM:SS」，前面是 12 px `warning` 色的三角警示圖示；最右是 24 × 24 px 的介面切換圖示按鈕。區塊切換放在底部，是為了不佔頂部的垂直空間（ADR 0008）。
- **狀態列的鈴鐺**：狀態文字與「⋯」之間的 24 × 24 px 圖示按鈕，打開提醒總覽頁（所在時為 `accent` 底）。有未讀通知時右上角是 6 px 的 `primary` 圓點，外加 2 px `background` 外框與圖示分開；數量只放在無障礙名稱裡。
- **狀態列的「⋯」**：狀態文字與介面切換按鈕之間的 24 × 24 px 圖示按鈕，往上展開選單：管理自選群組、關於 tickside。之後的設定也放這裡。
- **關於頁**（`features/about/AboutPage.vue`）：標題列下依序是「免費與隱私」「資料來源」「第三方授權」三個區塊，區塊標題同詳情頁（32 px、11 px 500 `muted-foreground`），以髮絲線分隔；聲明是 12 px 的條列句子，照實寫 tickside 做了什麼（沒有伺服器與遙測、資料存在哪裡、請求直接送到哪些來源），行為改變時才改文字。
- **Toast:** 浮在主體底部、狀態列上方 8 px（頁面有黏底的動作列時，浮在動作列上方 8 px，不蓋住按鈕），水平置中，左右至少留 12 px。高 32 px、8 px 圓角、髮絲線、`shadow-lg`（屬於浮動層）、12 px 文字。一般訊息用 `surface-raised` 底；警告（限制、失敗）用 `warning-soft` 底、無邊框。右側可有一個 `primary` 色 500 字重的文字動作（「復原」），最右是 24 × 24 px 的關閉按鈕。一次只有一個，新的取代舊的；有動作時停留 6 秒，否則 3 秒。

### 搜尋（`features/search/InstrumentSearch.vue`）

- 結果列 32 px：代號（64 px、500）、名稱（後面接注意、處置標籤）、11 px `subtle-foreground` 市場標籤，最右是 28 × 28 px 的切換按鈕：不在目標群組時是 `muted-foreground` 的＋，已在時是 `primary` 的 ✓（按了會移出）。
- 也找得到概念、集團、電子產業的名稱（不分大小寫、全半形與空白；完全相同、開頭相同、包含，依序；一個字只比完全相同的名稱，最多 4 個）。分組的列同高：代號欄是 13 px `muted-foreground` 的類別（「概念」「集團」「電子產業」），名稱，最右 28 px 的地方是 14 px `subtle-foreground` 的 `›`（沒有加入可言）；選了打開分組的成分股頁。位置：完全符合代號或名稱的商品排在最前面，分組接在它們後面、其他商品前面，所以「台積電」按 Enter 仍然打開台積電，下一列是概念與集團的「台積電」；「AI人工」沒有這樣的商品，概念排第一（agent 的決定 2026-12-11，可推翻）。
- 下拉底部 36 px、上方髮絲線：11 px `subtle-foreground` 的「目前群組」，後面是可橫向捲動的群組按鈕（同群組分頁款式，選中為 `accent` 底）；切換的是全 app 共用的目前群組。
- 點結果或 Enter 開啟詳情頁；Shift+Enter 把反白的結果加入目標群組。

### 群組管理（`features/watchlist/GroupsPage.vue`、`GroupItemsPage.vue`、`GroupImportPage.vue`）

整理用的頁面，不是行情表：不顯示報價、不輪詢。兩層（加上貼上代號一頁），popup 與各寬度的側欄都是同一個版面。以下除了「破壞性動作立即執行、toast 復原」與刪除有商品的群組先確認（見「刪除的確認」）以外，都是 agent 的設計決定（2026-12-15），使用者可以推翻。

- **入口與返回（使用者裁決 2026-12-15）:** 狀態列「⋯」的「管理自選群組」與群組列「⋯」的「管理所有群組…」進群組清單，從清單點進群組的商品，返回回到清單；分頁右鍵的「管理這個群組…」直接進**那個群組的商品**，返回回到自選。商品頁的標題就是群組切換下拉，切換時替換這一頁、不疊一層，所以返回仍回到進來的地方。進入某個群組的商品頁時，它就成為目前群組（同舊版管理頁點群組的行為），所以上方搜尋加入的就是正在管理的群組。
- **群組清單:** 每個群組一列 44 px、下方髮絲線：16 px 拖曳把手（`subtle-foreground`）、群組名 13 px 500、下方 11 px「N 檔 · 目前群組」，右側 28 × 28 px 的改名與刪除圖示按鈕（刪除 hover 為 `danger-soft` 底、`danger` 色；群組裡有商品時，按刪除或 Delete 鍵，那一列換成就地確認，取消後焦點回到那一列，確認後到原位置的下一列），最右是 14 px `subtle-foreground` 的 `›`，表示點一下會進去管理商品（Enter 同）。拖曳或 Alt+↑↓ 排序，插入位置是 2 px 的 `ring` 線（同商品頁與自選清單）。清單下方是 44 px 的「＋ 新增群組」整列按鈕，再下面一行 11 px `subtle-foreground` 的操作說明（各段不在字中間斷行，只在「·」之間換行）。群組名截斷時 hover 有全名。
- **群組的商品**（第二層）：
  - 標題列是群組名加 16 px `subtle-foreground` 的 ▾（hover `accent` 底），點開是全部群組的單選清單（目前這個打勾），選別的就換成管理那個群組；副標「53 / 200 檔 · 目前群組」。
  - **工具列**：40 px、上下髮絲線，黏在標題列下方（`top-[var(--page-header-height)]`）。左側是全選核取方塊（24 px 點擊區，方框和列的方框對齊在 12 px 左緣）與 12 px 的「全選」或 500 字重的「已選 N 檔」。右側是 24 px 的 ghost 按鈕（12 px 字、14 px 圖示）：
    - 沒有選取時：「排列 ▾」（依代號、依名稱、依市場；選單第一行說明「排列一次，存成群組的順序」）、「貼上代號」、「複製代號」。
    - 有選取時：移到最上、移到最下（圖示按鈕）、「群組 ▾」（移到群組 ›、複製到群組 ›、複製代號）、「移出」（hover `danger-soft` 底、`danger` 字）、✕ 取消選取。
  - **商品列**：32 px、下方髮絲線、左右 12 / 8 px，比自選清單的 44 px 矮，一屏多放約四成的列。依序是 14 px 核取方塊（4 px 圓角、`border-strong` 框；選取時 `primary` 底、`primary-foreground` 勾）、64 px 寬的代號（13 px 500；期貨寫「近月」、指數寫「指數」，同自選列）、名稱（13 px，截斷）、11 px `subtle-foreground` 的市場（加權、櫃買指數寫「台股」，因為它們不是在交易所掛牌的商品）、14 px 拖曳把手。列的 hover（原生 `title`）是完整的名稱、代號與市場，加上操作說明（名稱會截斷，hover 時列上的動作也會蓋住名稱尾端）。名稱來自報價快取，沒有時用證券清單；證券清單載入中時是骨架，沒取到時名稱留白、列下方一行 `warning` 圖示說明。從沒報價過的美股只有代號。
  - **選取列**的底色是 `selected`（`primary` 12% 混入 `background`），和 hover 的 `accent` 分得開；選取列 hover 不變色。點列（不必點方框）切換選取，Shift 點選連選（範圍內都變成被點那列的新狀態），Ctrl／⌘+A 全選，Esc 先清掉選取、再按才返回。
  - **列上的動作**疊在市場標籤上，hover 或鍵盤焦點時出現（不佔寬度，底色跟列一樣）：沒有選取、或這列是選取的一部分時是「上移」「下移」「⋯」（使用者裁決 2026-12-15：上下移一格才是常用的，移到最上、最下放在「⋯」與 Alt+Home／End）。按了上移、下移，清單不捲動，列在畫面上實際移一格，被移的列短暫（0.9 秒）以 `accent-raised` 底加左緣 2 px `ring` 線標出，移出可見範圍時捲到看得見（使用者 2026-12-15：原本清單跟著捲、讓列留在指標下，看起來像沒移動、只有捲軸在動）；有選取而這列沒被選時是「移到這檔前面」與「⋯」，指標移到它上面時，這列上緣先出現 2 px `ring` 落點線。右鍵、選單鍵、Shift+F10 打開同一個選單：標題（名稱或「已選 N 檔」）、移到〔這檔〕前面（有選取時）、移到最上、移到最下（右側 11 px 快捷鍵）、移到群組 ›、複製到群組 ›（子選單列出其他群組與檔數，滿了寫「已滿」）、複製代號、移出群組（`danger`）。
  - **作用對象一條規則**：從選取的列發起（拖曳、列上按鈕、選單、鍵盤）就作用在整個選取；從沒被選的列發起只作用在那一列。工具列一律作用在選取。
  - **鍵盤**：↑↓ 移動焦點（Shift 同時選取）、Home／End、Space 或 Enter 切換選取、Alt+↑↓ 移一格（多列時每列各移一格，像編輯器移動多行）、Alt+Home／End 移到頭尾、Delete 移出。鍵盤操作後焦點跟著那一列走並捲到看得見的地方；用滑鼠按的動作，焦點留在原本的位置（那個位置上現在的列），畫面不跳。
  - **拖曳**：被拖的列 40% 不透明度，拖選取的列會拖整個選取（拖曳圖示是浮動層樣式的「N 檔」小標籤）。落點是列上緣（或最後一列下緣）2 px `ring` 線；放下後不會有變化的位置不畫線。指標靠近清單可見範圍的上緣（工具列下方）或下緣 48 px 內會自動捲動，越靠邊越快，超出邊緣時全速。拖到其他程式的文字欄位，得到一行一檔的代號。
  - **回饋**：移到最上、最下、這檔前面，重新排列、移出、移到或複製到其他群組都 toast 並附「復原」（復原放回原本的位置與順序）；看得到的移動（單列拖曳、Alt+↑↓）不 toast，但一次移動多列時仍附「復原」。單列的安靜移動會收起還在顯示的 toast：復原是整份放回先前的順序，留著的話會連這次移動一起撤掉。移到其他群組的復原是一次更新兩個群組，原本的群組放不下時整個不做（warning toast），商品不會兩邊都不見。複製代號 toast「已複製 N 檔的代號，一行一檔」。目標群組放不下時整批不做，warning toast 說明還剩幾個空位。
  - 群組是空的時，中間是「「X」還沒有商品。」與 outline 的「貼上代號整批加入」；是目前群組時再加一行「也可以用上方的搜尋加入」。列表下方一行 11 px `subtle-foreground` 的操作說明。
- **貼上代號**（第三層）：標題「貼上代號」，副標「加入「自選」 · 還有 147 個空位」。
  - 凹陷底色的多行輸入框（同搜尋框：聚焦時 `ring` 框、`surface` 底），下方 11 px 說明只認完整的代號或名稱、不猜開頭相同的。
  - 預覽（輸入停 200 ms 後更新）：「認得 N 檔」小標題（28 px、11 px 500 `muted-foreground`，右側「N 檔已在群組，不會重複加入」），下面每檔一列 28 px（代號、名稱、已在群組的標「已在群組」並用 `muted-foreground`、市場）；「認不得 N 個」一段列出原字（以「、」分隔）。本機清單沒有的英文字逐一查美股，只接受代號完全相同的結果；查詢中寫出正在查哪些，查詢失敗時 `warning` 圖示說明它們可能其實認得。英文字超過 30 個時後面的不查，也寫出來。
  - 底部黏住的動作列（同提醒編輯頁）：一行 12 px 摘要「可以加入 9 檔 · 3 檔已在群組 · 2 個認不得」，或放不下時 `warning` 圖示加「「自選」只剩 5 個空位，這次有 9 檔要加入」；右側「取消」與 `primary` 的「加入 N 檔」（Ctrl／⌘+Enter）。證券清單載入中、美股查詢中、放不下時停用。證券清單沒取到時（離線、交易所失敗），指數與期貨照樣認得，「認不得」一段下方用 `warning` 圖示寫出哪個市場（上市、上櫃）的清單沒取到、這些代號暫時認不得。加入後回到商品頁，toast 附「復原」。
- 頁面標題列（`ui/page/PageHeader.vue`）：返回鍵、14 px 600 標題、11 px `subtle-foreground` 副標，右側可放其他內容；所有疊在區塊上的頁面共用，捲動時黏在頂端。

### 刪除的確認（`ui/confirm/InlineConfirm.vue`，使用者同意 2026-12-15）

刪除預設立即執行、toast 附「復原」，包括常做、損失小的：刪一筆交易、一個提醒、移出一檔自選、群組商品的批次移出。對這些加確認，會養成不看就按的習慣。只有兩種刪除先確認，因為「復原」擋不住它們的損失：復原只顯示 6 秒，新的 toast 會蓋掉它，popup 點到外面就關掉，而且刪除會立刻同步到其他電腦。

- **哪兩種**：單檔頁的「刪除這檔的全部紀錄」，以及刪除裡面有商品的群組（群組管理的刪除鈕與 Delete 鍵、群組分頁的右鍵選單與「⋯」選單）。空群組不確認。
- **就地確認，不開對話框**：確認出現在發起的地方，取代那個按鈕或那一列。群組分頁是從選單發起的，確認出現在分頁列正下方，被刪的分頁仍看得到。樣式同資料備份的「取代」確認：1 px 髮絲線框、6 px 圓角、8 px 內距、12 px 文字。第一行寫出後果（刪什麼、多少、其他電腦也會刪），例如「刪除台積電的 15 筆紀錄？其他電腦上的也會一起刪除。」「刪除群組「自選」？裡面的 18 檔會一起移除，其他電腦上的也會一起刪除。」下面是 24 px 的 outline 按鈕（`danger` 字、hover `danger-soft` 底，「刪除全部紀錄」「刪除群組」）和 ghost 的「取消」。
- **鍵盤**：出現時焦點在「取消」，所以連按 Enter 不會刪；Esc 取消（並 `preventDefault`，不會連帶返回上一頁）。取消後焦點回到發起的按鈕或那一列。
- **確認之後**照常刪除，toast 的「復原」保留。
- 和已經拿掉的「再按一次同一顆鈕」不同：要寫出後果，而且要按另一顆鈕。
- 以上的樣式與焦點規則是 agent 的決定（2026-12-15），可推翻。

### 帳務：庫存與已實現（`features/holdings/`，[ADR 0020](docs/decisions/0020-holdings.md)）

行情表的延伸，不是理財 app 的儀表板：沒有大數字 hero、圓餅圖、卡片。以下是 agent 的設計決定（2026-12-15），使用者可以推翻。

- **使用者回饋與收斂（使用者 2026-12-15）**：原本區塊頂端與單檔頁頂端各有一組四格總計，每個數字一樣大，使用者問「到底要顯示多少資訊？使用者到底要看哪？」，單檔頁的四格是「為了遷就 UI 跟外層一致而硬塞」。問題出在畫面依「有哪些數字」排，沒有先問這一頁要回答什麼。所以兩頁都改成先定問題、再定主次，**每個數字在一頁裡只有一個位置**（換寬度時可以換位置，但同一個寬度只出現一次），也不把上一層的整組數字再列一次；精簡不能讓數字消失，讓位的數字在 hover、分頁或較低的層級找得到。「一致」指主次與行為一致，不是沿用同一個元件。
- **區塊「帳務」**（底部第四個；原本叫「庫存」）：券商 app 的「帳務」底下放庫存損益與已實現損益，這裡照做，分成「庫存」「已實現」兩頁（使用者 2026-12-15：「只有做到現在，沒有做到過去」、照券商慣例、不新增底部分頁、區塊改名；「帳務」這個名稱是 agent 的決定，可推翻）。
  - **分頁列** 40 px，同自選的群組分頁（`GroupTabs.vue`）：左 12 px，24 px 高、6 px 圓角、12 px 的「庫存」「已實現」，選中是 `accent` 底、500 `foreground`；「庫存」後面接 11 px `subtle-foreground` 的持有檔數（hover「持有 N 檔」，讀屏讀「庫存，持有 N 檔」；原本工具列的「持有 N 檔」併進來）。右側是「＋ 記一筆」與齒輪（手續費設定），兩頁都在。用 reka 的 Tabs（方向鍵切換、`role="tab"`）。區塊之間的分頁用群組分頁的款式、不用詳情頁那種底線分頁：同一層級（區塊頂端）的切換在 app 裡都是這一款（自選的群組、排行的市場與種類）。
  - **記住哪一頁**：每台電腦記在 UI 狀態（`ui.holdingsPage`），所以從單檔頁返回、popup ⇄ 側欄切換都回到原本那一頁。預設「庫存」。
  - 「已實現」是獨立的 chunk，打開才載入、才抓資料。
  - 還沒有任何紀錄時沒有分頁列，只有空狀態。
- **庫存頁**只回答「現在」：我整體賺賠多少、今天動了多少。分頁列下方依序是（有缺漏時）口徑說明、部位清單（第一列是合計）。不在置頂區下方疊一條數字格，免得和大盤搶視線。已實現、股利、已結清的部位都屬於過去，在「已實現」頁；沒有持有中的部位時，清單位置寫「目前沒有持有中的部位。按「記一筆」記下新的買進；賣掉的部位與損益在「已實現」。」
  - **合計列**（表格的合計列慣例，主 agent 提議、使用者同意 2026-12-15）：部位清單的第一列，44 px，不能點、沒有 hover 底色，hover（`title`）寫出口徑。名稱欄寫 13 px 500「合計」，並跨過現價欄（沒有合計價可言，`aria-colspan="2"`）；未實現欄 14 px 600 加 11 px 報酬率（部位列是 13 px 500），今日欄 13 px 600（部位列是 12 px 400），都上漲跌色：字重比部位列高一階，靠「合計」二字與位置區分，不加底色或分隔線。市值與成本是分母，放第二行 11 px：`@[22rem]` 以下今日欄讓位，第二行改寫「今日 −40,426 · 市值 1,892,090」（主要數字不讓位，成本移到 hover）；`@[22rem]` 起是「市值 · 成本」；`@[30rem]` 起市值回到市值欄（12 px，不加粗，權重的位置留白），第二行只剩成本。報價日期較早的檔不加進今日（同原本口徑），今日欄第二行寫 11 px「不含 N 檔」，hover 說明。只有一檔持有時沒有合計列（只會重複那一列）。
  - **口徑說明**：有檔數沒算進合計（除權息資料沒取到、紀錄對不上、還沒有報價）時，分頁列下方一行 `warning` 圖示加中性文字，寫「合計未含」（沒有合計列時不寫這四個字）。載入中是骨架。
  - **部位列** 44 px，同自選列（hover `accent`、焦點內縮外框），欄位標題列 24 px、黏在頂端，第一欄寫「名稱（金額：元）」：名稱（第二行代號、張與股）、現價／均價（現價 14 px 600 依當日漲跌上色，均價 11 px `subtle-foreground`）、未實現（13 px 500 加 11 px 報酬率）、今日（`@[22rem]` 起，12 px）、市值／權重（`@[30rem]` 起）。依市值排序。窄時讓位的欄位在列的 hover 與單檔頁都看得到。股利資料沒取到或紀錄對不上的列，代號行加 `warning` 圖示與「股利資料沒取到」「紀錄對不上」，數字欄是「—」。
- **已實現頁**（`RealizedView.vue`）照券商的「已實現損益」：選期間，看這段期間實現了多少。這一頁回答「這段期間我賣出實現了多少、報酬多少」，主要數字是合計列的已實現；股利是另一種收入，另一欄、不加進已實現（券商的已實現損益不含股利）。以下的分配與文字是 agent 的決定（2026-12-15），可推翻。
  - **期間列** 32 px（24 px 的鈕靠上，同排行的第二列）：左邊是有實現紀錄的年份（新的在前，今年一定有，選了的年份也一定有；還沒到的年份不列，例如明年一月才發放的股利），右邊是「全部」「自訂」，同一款 `aria-pressed` 的鈕。年份多時可以水平捲動。預設今年；記在 `ui.realizedPeriod`（今年存成「今年」，跨年後自動變成新的一年；選過的過去年份、自訂的日期照存）。過去的年份是 1/1–12/31 整年，已實現與股利和單檔頁「年度」分頁那一年的數字相同（手續費不同：這裡只有賣出手續費，年度分頁的「手續費與稅」含買進手續費）；今年、全部、結束日在今天以後的自訂都只算到今天（今天以後才發放的股利還沒實現，主 agent 的決定 2026-12-15），所以今年的數字是到今天為止，和單檔頁「年度」那一列差在待發放的股利；報稅與二代健保看年度，所以不提供「近一月」這類滾動期間（要的話用自訂）。
  - **自訂**：期間列下方一行兩個凹陷的日期欄（同交易頁，`w-36`）「[開始日] 至 [結束日] 含頭含尾」。切到自訂時，日期從畫面上原本的期間帶入（今年是 1/1 到今天，過去的年份是整年，全部是第一筆交易到今天）。不是日期的輸入（清空、只打了一半）不能當成期間，欄位回到目前期間的日期，畫面與數字不會不一致；開始日晚於結束日是一個期間，照存並標錯：兩欄 `aria-invalid`，下方一行 `warning` 圖示加「開始日晚於結束日，改一下其中一個日期。」，不列清單。
  - **口徑說明**：同庫存頁，寫「合計未含 N 檔：…」，除權息資料沒取到（接「重試」）與紀錄對不上分開寫，hover 列出是哪幾檔。只算「這段期間可能有實現」的檔（期間結束後才買的、期間開始一年多以前就結清的不算）。除權息資料載入中時，合計列的數字是骨架；什麼都還沒算出來時清單是三列骨架。
  - **清單**：欄位標題列 24 px、黏在頂端：「名稱（金額：元）」「已實現」「股利」，`@[30rem]` 起加「賣出成本」，最右留 14 px 給展開箭頭。表頭只給眼睛看（`aria-hidden`），每一列是一顆按鈕，讀屏依序讀出列的內容與只給讀屏的欄名（「已實現」「股利」「賣出成本」）。
  - **合計列**（同庫存頁的合計列：第一列、字重高一階）：「合計」13 px 500，第二行 11 px「賣出 N 筆」；已實現 14 px 600 加 11 px 報酬率（報酬率 = 賣出損益 ÷ 賣出成本，分割減資實現的損益算進已實現、不算進報酬率；兩者不同時報酬率前面寫看得見的「賣出」，例如「賣出 +10.00%」，因為已實現可能是 −90,000 而賣出的報酬是正的，hover 寫明不含分割減資；這條規則每檔一列也一樣），都上漲跌色；股利 13 px 500 不上色。和庫存頁不同，只有一檔也顯示：這一列是這一頁的答案，期間換了它也跟著換。可以展開（⌄／⌃，同停損停利列），展開後是這個數字的算式，每一行 28 px「標籤 … 值」，和列用同一套欄（值放在它所屬的欄，不用手算的位移）：賣出金額、賣出手續費 −、證交稅 −、賣出成本（平均成本）−（`@[30rem]` 起賣出成本在合計列自己的欄，算式裡不再列一次）；有分割、減資實現的損益時加「分割、減資實現」；期間在今天以後還有要發放的股利時，股利欄加「待發放（不在合計裡）」，那些股利不算進合計，也不出現在各檔的列。分母放在這一層，不放在第一層（使用者：一頁一個主要數字）。
  - **每檔一列**（期間內有賣出、有實現的分割減資或有股利入帳的檔，含已結清的；最近有動靜的在前）：44 px，名稱 13 px 500，第二行「代號 · 8/3 結清 · 賣出 N 筆」（窄時從後面截斷，筆數在展開後看得到；只有股利時寫「股利 N 次」）；已實現 13 px 500 加 11 px 報酬率（沒有賣出時是 `subtle-foreground` 的「—」）、股利 12 px、賣出成本 12 px（`@[30rem]` 起）。hover 寫出這一檔的已實現、報酬率、股利、賣出成本。點一下原地展開這一檔在期間裡的每一筆（新的在前，同一天賣出在前、股利在後），數字放在它所屬的欄：
    - 賣出：「**賣出** 1 張 500 股 × 612」，第二行「12/3 · 成本 900,123」（`@[30rem]` 起成本在欄裡，第二行改成手續費與稅）；已實現欄是損益與報酬率。hover 是整筆的算式（賣出金額 − 手續費 − 證交稅 − 成本 = 損益）。
    - 股利：「**股利** 每股 2 元 × 1,000 股」（`@[22rem]` 以下省略「股利」「每股」，留住數字，320 px 放得下六位數的股數），第二行「8/1 發放 · 7/1 除息」（發放日未公布時寫「7/1 除息 · 發放日未公布」，依除息日計入）；金額在股利欄。
    - 有實現損益的分割、減資：「**減資** 每股退還 N 元」，第二行說明損益怎麼來的。
    - 日期：選年份時同一年的日期不寫年份（「12/31」），其他寫完整（「2025/12/31」）。
    - 讀屏：每一行先讀一句完整的話（同 hover：賣出的算式與報酬率、股利的金額與日期），畫面上的各欄對讀屏隱藏。列上的報酬率前面有只給讀屏的「報酬率」。
    - 成本的取整和損益同方向（`−round(−成本)`），所以每一處的「賣出金額 − 賣出手續費 − 證交稅 − 成本」在畫面上加得起來，不會差 1 元。
    - 最下面一顆文字按鈕「台積電的全部紀錄 ›」到單檔頁（已結清的檔也一樣）。展開的列在 popup 或側欄開著時保留，從單檔頁返回時還是展開的；不寫進儲存。
  - **口徑註記**：清單下方 11 px `subtle-foreground`：「已實現依成交日計入，成本是平均成本（含買進手續費），報酬率 = 賣出損益 ÷ 賣出成本。股利依發放日計入（發放日未公布的依除息日），今天以後才發放的不算，是依除權息資料推算的預估值，未扣二代健保補充保費與匯費，不算進已實現。」
  - **期間沒有東西**：「2025 年沒有賣出，也沒有股利入帳。」（自訂寫「3/1–6/30 期間沒有…」，全部寫「還沒有賣出…」）。
  - 限制：刪除整檔紀錄，那檔的歷史也會從這一頁消失（ADR 0020「後果」）。
- **空狀態**（還沒有任何紀錄）：標題「還沒有庫存紀錄」、一段說明（期初部位不必補記過去的每一筆）、outline 的「＋ 記一筆交易」與 ghost 的「手續費設定」、一行同步與範圍的說明。
- **單檔頁**（`HoldingPage.vue`）：和 app 其他頁同一套結構，不是一路捲下去的長頁。從清單那一列點進來時，那一列已經有現價、均價、未實現、今日，所以這一頁回答的是：這一檔賺賠多少（一個主要數字）、要不要賣的參考（成本與兩平價）、我的紀錄（分頁）。使用者 2026-12-15 否決了「灰底區塊標題帶」與「沿用總計格的四格」；以下的分配與文字是 agent 的決定（2026-12-15），可推翻。
  - **標題列**：標題是名稱，副標「2330 · 1 張 500 股 · 持有 35 天」（「持有 N 天」`@[30rem]` 起才顯示，旁邊的數字比較需要位置；副標的 hover 是全文；結清時「2317 · 8/3 結清」）。右側是**這一頁唯一的主要數字**，位置與樣式同詳情頁的價格（20 px 600 上漲跌色，後接 12 px `muted-foreground`「元」）：持有中是未實現，下一行 12 px「未實現 +1.32%」（報酬率 500、上色）；結清時是持有以來的已實現（和年度各年相加相同），下一行「已實現」。hover 寫出算法，**賣出稅費放在這裡**（「市值 610,000 − 預估賣出手續費 243 − 證交稅 1,830 − 成本 600,000（元）」），因為它是未實現的算法，不是另一個要看的數字。數字群組是 `role="group"`、`aria-label` 是「未實現」或「已實現」。最右是文字按鈕「詳情 ›」到商品頁。
  - **兩行小字**（12 px，標籤 `muted-foreground`、值 `foreground`，一組一組以 12 px 間距排，窄時在組與組之間換行）：第一行是主要數字的組成與今天，「市值 1,600,000 元　成本 1,866,280 元　今日 −40,000 元」（今日上漲跌色；報價不是今天時寫「12/11 損益」；現金股利設成攤低成本、而且有攤到時，成本後面加「攤低成本 5,000 元 預估」）；第二行是賣出時比的價位，「平均成本 2,332.85　兩平價 2,345」。結清時只有一行「股利 21,515 元 預估」（有攤低成本時加在後面）。每一組的 hover 寫定義。兩平價是升降單位上的價格，往上取到第一個不賠的價位（602.05 寫 603，不寫 602）。報價還沒到時，要報價的值是骨架。
  - **數字搬去哪裡**：這一檔持有以來的已實現與股利在「年度」分頁（持有中、而且有一欄加總了兩年以上時有合計列）；每筆賣出的已實現在「紀錄」；每次除權息在「股利」；現價在清單與詳情頁（這一頁不再重複）。
  - **刻意重述的上下文**：清單那一列的未實現、今日、均價，這一頁仍然各出現一次。未實現是這一頁要回答的數字（同詳情頁重述清單裡的價格）；今日是它今天的變化，而且 `@[22rem]` 以下清單的今日欄讓位，這裡是鍵盤與觸控也看得到的地方；平均成本要和兩平價放在一起比。其他清單上的數字（現價、權重）不重述。這是 agent 的決定（2026-12-15），可推翻。
  - **股利資料的狀態**：載入中時主要數字與兩行小字是骨架；沒取到時兩行小字換成 `warning` 說明加「重試」；紀錄對不上時寫出哪一天賣了多少、當時持有多少，原因列出「分割或減資沒有記、除權息資料缺了配股、股數有誤」，下方是文字按鈕「記一筆分割或減資」。這三種狀態下，股利與年度分頁裡是一行 12 px `muted-foreground` 的原因（「除權息資料載入中…」「股利資料沒取到，暫時算不出來（見上方的重試）。」「交易紀錄對不上，修正後才算得出來。」）。
  - **分割的提示**：沒有自動偵測（ADR 0020）。帳上報酬率 ≤ −50%、而且這檔還沒有任何分割／減資紀錄時，兩行小字下方一行 11 px `muted-foreground`，前面 12 px `Info` 圖示（`subtle-foreground`，不用 `warning`：虧一半可能是真的）：「帳上虧損超過一半。如果持有期間這檔分割過（例如一拆四），要記一筆分割，之前買的股數與成本才會換算。」接文字按鈕「記一筆分割或減資」。忘了記一拆四，看起來就是虧 75%，所以門檻放在一半（agent 的決定 2026-12-15，可推翻）。
  - **停損停利**（`StopAlertsSection.vue`）：設定一次、很少再碰的表單，所以折成一列 32 px，樣子是「標籤 … 值」：左側 12 px `muted-foreground`「停損停利」（hover 寫持有報酬的定義），右側 12 px 的值與 14 px 的 ⌄（展開時 ⌃），整列 hover `accent`。用上下的箭頭而不是 ›：› 在這一頁是「詳情 ›」那種到別頁的意思，這一列是原地展開、是一顆 `aria-expanded` 按鈕（包在 `h2` 裡，同揭露元件的寫法）。值是設好的停損停利「停利 +20% · 停損 −10%」（持有報酬，帶正負號、去掉多餘的 0；已通知或已暫停的那個用 `muted-foreground` 並接「已通知」「已暫停」），沒有時是 `subtle-foreground` 的「未設定」。部位沒有數字、又沒有提醒時沒有東西可展開：同一列不是按鈕，右側寫簡短原因（「除權息資料載入中」「除權息資料沒有取到」「交易紀錄對不上」），hover 是完整句子。已結清而且沒有提醒時整列不顯示。展開後是原本的內容：已有的持有報酬提醒每個一列（鈴鐺、「停利：持有報酬 ≥ 20.00%」、第二行「依目前的成本，約 1,084 元」、狀態、刪除），下方「＋ 新增」文字按鈕；沒有時是兩行空白輸入（「停利 持有報酬 ≥ [ ] %」「停損 持有虧損 ≥ [ ] %」，不放 placeholder，免得看起來已經設好；範例值寫在下方說明；填了之後右側寫出約在什麼價格：升降單位上第一個讓提醒成立的價位，停利往上取、停損往下取；停損要小於 100%，填錯時右側改成 `warning` 圖示加說明、欄位 `aria-invalid`）與 outline 的「建立提醒」：一次建立填了的那一兩個，逐筆建立；其中一個被拒絕（重複、超過上限）時，建好的欄位清空、被拒的保留，`warning` toast 寫「已建立停利提醒；停損沒有建立：已經有相同的提醒」。停利或停損看條件的比較方向（≥ 是停利、≤ 是停損），不看門檻的正負號。部位沒有數字但有提醒時，展開後列出提醒，下方一行 11 px 寫出為什麼不能新增。展開不記住。做成一列而不是詳情頁那樣的「提醒」分頁：狀態（設了沒、設多少）是一眼要看到的，分頁會把它藏起來；而且從提醒進編輯頁再返回時，頁面重新掛載，分頁會跳回第一個。
  - **分頁**：和上方之間空 6 px。同詳情頁的分頁列（`ZoneTabRow.vue` 的款式，沒有放大）：高 37 px、上下各一條髮絲線、分頁間距 20 px、12 px，選中 500 `foreground` 加 2 px `foreground` 底線；名稱後面接 11 px `subtle-foreground` 的筆數（「紀錄 3」「股利 4」，股利只在算得出來時有數字）。右側是「＋ 買進」「＋ 賣出」（持有中才有）24 px 文字按鈕，不論哪個分頁都在。整列黏在標題列下方（`--page-header-height`），長的紀錄往下捲時分頁與買賣仍在。只掛載選中的分頁。打開時是「紀錄」；不記住選了哪個：只有紀錄會進到別頁再返回（返回時頁面重新掛載），股利與年度沒有往外的入口。
    - **紀錄**：新的在上，交易與分割／減資排在一起。每列兩行、三欄（日期 | 內容 | 金額），日期欄固定 4.5rem（72 px），放得下帶年份的「2025/12/11」，所以不會壓到內容，紀錄與股利兩張清單的內容欄也對齊在同一條線。內容與第二行窄時截斷，hover 有完整文字（股利列整列的 hover）。每列是一顆按鈕，讀屏依畫面順序讀出整列（前面加一個只給讀屏的「編輯」），不用 `aria-label` 蓋掉金額、已實現與「超過持有」。交易的第二行是手續費、稅、備註，右側是賣出的「已實現 ±N」（上色）或「付出／實收／成本」；紀錄對不上的那一筆右側是 `warning` 圖示「超過持有」。分割／減資那一列：「**分割** 每 1 股變成 4 股」（股數變少或只退現金時寫「減資」），右側「1 張 → 4 張」；第二行「股數調整，成本不變」或「每股退還 2 元」加備註，右側「持有股數」或「退還 2,000」；當時沒有持股時右側是「—」與「當時沒有持股」。點一列進交易頁編輯，刪除與復原同交易。
    - **股利**：每次除權息一列（除息日、現金／股票、每股金額 × 當時股數、金額或配股數；第二行發放日、攤低成本），欄寬同紀錄。清單下方一行 11 px `subtle-foreground` 的口徑：「依除權息資料與除權息前一天的持股推算；預估，未扣二代健保補充保費與匯費。」持有期間沒有除權息時寫「持有期間還沒有除權息。」
    - **年度**：表頭第一格「年度（金額：元）」（同部位清單的「名稱（金額：元）」），已實現（上色）、股利、手續費與稅（hover 分開寫）。持有中、而且至少有一欄（已實現、股利、手續費與稅）在兩個以上的年度有數字時，第一列是「合計」（同帳務〔庫存〕的合計列：放在最上面，數字 600），這一檔持有以來的已實現與股利在這裡找得到。只有一年時那一列就是合計；12 月除息、隔年發放的股利會多出一列，但每一欄都只有一年有數字，合計只會重複，也不加；結清時頁首的數字就是合計，也不另加。年度欄不截斷，已實現欄吃剩下的寬度（320 px 時仍放得下七位數）。股利依發放日計入年度，所以 12 月除息、隔年 1 月發放的股利會讓隔年先出現一列：那一年的股利全部還沒發放時，年度後面接 11 px `subtle-foreground` 的「待發放」，只有一部分沒發放時寫「含待發放」，hover 寫出多少元還沒發放。保留這一列而不是藏起來：報稅與二代健保看的是入帳那一年，而且錢確實會在那一年進來（agent 的決定 2026-12-15，可推翻）。
  - 最下面（上方髮絲線）`danger` 文字按鈕「刪除這檔的全部紀錄」，按了先就地確認（見「刪除的確認」）：「刪除台積電的 15 筆紀錄？其他電腦上的也會一起刪除。」，確認後刪除、回到區塊，toast 仍附復原。
- **交易頁**（記一筆／編輯）：同提醒編輯頁的表單（左欄 56 px 標籤、凹陷欄位、列距 16 px、底部黏住的摘要句與動作列），頂部搜尋列收起。
  - 商品：從單檔頁進來是固定的；從區塊進來是凹陷搜尋框（只列台股的股票與 ETF），選了之後變成名稱加「×」。
  - 類型：「買進／賣出／期初部位」，從單檔頁進來（已經有這檔的紀錄）再加第四個「分割／減資」；從區塊進來、還沒選定持股時不提供。320 px 時四個選項折成兩行。期初部位時「價格」改成「成本」（每股成本，含買進手續費），沒有手續費欄。編輯已存的紀錄時，交易不能改成分割、分割也不能改成交易：編輯分割時不顯示類型列，標題是「編輯分割／減資」。
  - 股數：兩個欄位「[ ] 張 [ ] 股」，下方說明行寫出「共 2,500 股」；新的賣出在同一行接「目前持有 1 張 500 股」與文字按鈕「全部賣出」（持有股數已套用分割）。
  - 手續費、證交稅：預設值直接填在欄位裡，下方寫出算法（「0.1425% × 2.8 折，最低 20 元 · 手續費設定」「稅率 0.3% · 同一天有買進，預設為當沖」）；使用者改過後寫「已改成對帳單的金額 · 改回預設 N 元」。賣出時證交稅旁有「現股當沖」勾選。
  - **分割／減資**（ADR 0020「分割與減資」）：欄位換成白話的句子。日期的說明「新股開始交易的第一天；這一天以後的買賣都用新的股數記」；「股數」是「每 1 股變成 [ ] 股」（說明「一拆四填 4；減資 15% 填 0.85（每 1 股剩 0.85 股）」）；「退還」是「每股 [ ] 元」（placeholder「選填」，說明「現金減資才填：每股（舊股）退還的金額，會從成本扣掉」）；備註。摘要句讀回效果：「分割：每 1 股變成 4 股。1 張 → 4 張，平均成本 180.00 → 45.00」，有退還時接「，退還 2,000 元」；那一天沒有持股時寫「12/1 時沒有持股，這筆不會改變部位」（仍可記下），之前的紀錄對不上時寫算不出來。股數與成本是「那一天的除權息之後、那一天的交易之前」的持股，和 core 的套用順序相同。
  - 摘要句讀回整筆交易（「買進 台積電 2 張 500 股，每股 600，手續費 598 元，共付 1,500,598 元」）；不能存時改成原因；store 拒絕時是 `warning` 圖示加訊息（訊息裡的日期改寫成畫面的格式，例如 12/15）。除權息資料還沒到時「記下」停用並說明。
- **庫存設定**：手續費（折數、整股最低、零股最低，輸入正確就套用；不正確的欄位 `aria-invalid`，緊接在欄位下方是 `warning` 圖示加中性文字；下方寫算法與兩個試算例）與現金股利（兩段切換「另計股利收入／攤低成本」與說明）。

### 美股延長時段（[ADR 0016](docs/decisions/0016-us-extended-hours.md)）

主數字（成交欄、詳情頁的大字價格與漲跌）一律是正規時段的收盤（使用者裁決）；盤前、盤後、夜間的最後一筆成交另起一行，視覺上低一階。以下是 agent 的設計決定，使用者 2026-12-08 看過並接受；授權提示的位置是使用者改的。

- **層級:** 延長時段一律 11 px、400 字重：時段名稱 `subtle-foreground`、價格 `muted-foreground`、漲跌幅帶漲跌色（依台灣慣例紅漲綠跌，是價格變動，所以可以上色）。正規的價格是 14 px（清單）／20 px（詳情）600、漲跌幅 12 px 500，大小與字重都拉開，不必再加底色或框。
- **漲跌幅的基準:** 相對畫面上那個正規收盤（報價自己的 `price`），不是昨收：`change / quote.price`。所以延長時段的漲跌和主數字的漲跌是兩段，不能相加讀成「今天」。
- **自選列:** 名稱儲存格的第二行，代號（與鈴鐺）後面接「盤前 131.95 +0.83%」。
  - 這時不再寫市場狀態：時段名稱取代它，說明這不是正規時段。時段名稱是**那筆成交所屬的時段**，不一定是現在的時段（週末與週一盤前開始前，看到的是上一個盤後或夜間），hover 寫出完整時間與對哪一天的收盤。
  - 依名稱儲存格的寬度退讓，延長時段的時段與漲跌幅永遠留著：`@[9.5rem]/name` 以上是代號、時段、價格、漲跌幅（640 px 側欄）；7.5–9.5rem 省略價格（popup 400 px 的「走勢」檢視是 9rem）；7.5rem 以下再省略代號（380、320 px 側欄），因為上一行的名稱已經說明是哪一檔。省略的價格與代號留給讀屏（`sr-only`），價格也在 hover 裡（「提示與可發現性」第 4 條）。
  - 指數沒有延長時段，照舊。
- **置頂格:** 漲跌那一行下面多一行 11 px：時段名稱 `subtle-foreground` 加漲跌色的漲跌幅（「盤前 +1.79%」），價格與成交時間只在 hover（格子太窄）。格子頂端的市場狀態照舊是正規時段的（「未開盤」），因為大字價格是正規收盤；這一行的時段名稱說明它是另一段。
- **排行與提醒總覽:** 不顯示。排行只有上市櫃；提醒總覽本來就不顯示價格。美股提醒選了「含盤前、盤後與夜間」時，由提醒自己的文字說明（見「提醒」）。
- **詳情頁標題:** 右側價格區塊的第三行，靠右：「盤前 19:02 131.95 +0.83%」。副標的市場狀態改用延長時段的名稱（`marketPhase` 的 `extended`）。標題區 30rem 以上才顯示成交時間（較窄時這一行會比漲跌那行寬，把名稱擠到截斷），hover 補回。
- **成交時間用台北時間**，格式同「13:30 更新」：今天只寫時間，較早的日子寫「12/5 08:59」。理由：這個時間是讓人判斷新不新，app 其他時鐘（狀態列、ETF 淨值、零股）都是台北時間，不必再標時區；美東時間與收盤所屬的美國交易日寫在 hover（「盤後 577.00，較 12/4 收盤 +0.72（+0.12%）」「12/5 08:59 成交（台北時間）」）。走勢圖的座標軸仍是美東時間（`ui/chart/time.ts`），兩者用途不同。
- **授權入口**（選用權限 `api.nasdaq.com`）：
  - 自選目前的群組有美股（不含指數）、還沒有權限、也沒按過「不再提示」時，群組分頁列與清單之間（欄位標題上方、上方髮絲線）出現一個區塊：12 px `muted-foreground` 的說明（資料來自 Nasdaq、要允許連到哪個網站、Chrome 的視窗會寫什麼、tickside 用它做什麼、會顯示在哪裡；同集保完整分級的寫法），下面是 24 px 的 outline「允許」與 ghost「不再提示」。放在清單上方是使用者的裁決（2026-12-08）：原本放在最後一列之後，清單一長就看不到。它會把清單往下推一次，但只出現到授權或按「不再提示」為止；不是 toast。
  - 拒絕時同一列右側 11 px `subtle-foreground`「沒有取得授權。想看時再按一次。」；按「不再提示」後 toast「之後可以在「設定」開啟美股盤前、盤後與夜間的價格」。這個選擇存在這台電腦（`ui.nasdaqPromptDismissed`）。
  - 設定頁一律有「美股盤前、盤後與夜間」區塊（同設定頁的區塊標題）：沒有權限時是同樣的說明（第一句 `foreground`，Chrome 視窗的說明 `muted-foreground`）與「允許」；有權限時說明已允許、只在有美股時查詢，以及到 Chrome 擴充功能管理頁移除存取權可以取消。權限被撤銷後，清單的提示（沒按過不再提示時）與設定頁都會回到「允許」。

### 注意股、處置股

證交所與櫃買中心公告的「公布注意交易資訊」「處置有價證券」，以及「注意累計次數可能達處置標準」（處置預告，data-sources §14）。標籤是中性的狀態標記，不是價格變動，所以**不用紅綠、不用 `warning`、不用藍**（The Price-Only Red/Green Rule、The Blue-Means-Focus Rule）；樣式是 ADR 0017 定的。以下除了樣式以外，都是 agent 的設計決定（2026-12-10，注意累計與延伸到其他畫面 2026-12-11），使用者可以推翻。

- **標籤（`ui/flag-tag/FlagTag.vue`）:** 11 px 400 `foreground` 字、1 px `border-strong` 框、4 px 圓角、左右 4 px、高 14 px（和 11 px 文字行同高，放進一行不會撐高）。文字四種：「處置」（處置期間內）、「將處置」（已公告、下一個交易日才開始，框線改成虛線，文字也說明，不只靠虛線）、「注意累計」（名單日與下一個交易日：下一個交易日再被公布注意就會處置；用交易所名單的名稱，不寫「處置預告」，免得和「將處置」混淆）、「注意」（注意期間內：公告日與下一個交易日）。注意累計和注意同樣是實線框，只靠文字區分。
- **一個標籤的優先序:** 處置 → 將處置 → 注意累計 → 注意。注意累計通常和注意同時出現，它多說了「再一次就處置」，所以排在注意前面。
- **出現在哪裡:** 自選列、詳情頁標題、置頂格、市場清單（排行、類股與分組的成分股）、搜尋結果。名單一天只抓一份（見 performance.md），畫面上有台股證券時才抓；各畫面的 hover 都是同一段完整內容。
- **放不下時誰讓位（自選列、市場清單、置頂格共用 `leadAndTagWidth`）:** 依每一列的代號（置頂格是短名稱）與標籤字數估寬度（約每個數字或英文字 7 px、每個中文字 11 px，標籤的框與內距 10 px），和名稱儲存格（置頂格是格子）的寬度比，以半個 rem 為一階。放不下就**標籤讓位**（留給讀屏與那一行的 hover），代號與名稱不讓：窄面板的名稱會被截斷（「元大…」），要靠代號分辨（2026-12-11 finish review、獨立審查）。
- **自選列:** 名稱儲存格第二行，代號後面、市場狀態前面，只放一個標籤。有標籤時，市場狀態只在代號、標籤、狀態三者都放得下時才顯示（320 px 側欄一般只放得下前兩個），否則留給讀屏與 hover 的最後一行；6 碼代號加「注意累計」在 320 px 時標籤也讓位（710204 只剩代號）。都不在字中間被切掉。hover 是完整內容（每則一段：「處置：第一次處置，12/4–12/10，約每 2 分鐘撮合一次」「原因：連續三次」「注意累計：12/10 公告，12/11 再被公布注意就會處置」「累計：115年12月9日至115年12月10日連續二次」「注意：12/9 公告，注意到 12/10」與交易所原文的每一款）；點列進詳情頁，那裡有全部。列裡不加任何新控制項。
- **市場清單（`QuoteRows.vue`）:** 同自選列，代號後面一個標籤，hover 是完整內容（代號那一行的 hover 也有）。名稱儲存格放不下代號加標籤時（320 px 的排行，名稱儲存格只有約 41 px），標籤讓位、代號留著；320 px 的分組成分股（約 80 px）仍顯示「3529 處置」。有標籤時「漲停打開」與上市／上櫃要 32rem 以上才寫（沒有標籤時 22rem）。
- **置頂格:** 標籤放在第一行右側、取代市場狀態（窄格子放得下短名稱和其中一個；台股的狀態和加權那格相同，hover 仍有）。格子放不下短名稱加標籤時（popup 四欄每格內容約 79 px，「力特」加「注意累計」要 80 px），標籤讓位、市場狀態回來（標籤留給讀屏與 hover），名稱不被標籤擠成一兩個字。格子的 hover 在價格與狀態之後接完整內容。
- **搜尋結果:** 名稱後面（名稱先截斷），hover 是完整內容。
- **詳情頁標題:** 名稱後面，不在 ADR 0017 原本寫的副標（agent 的決定，可推翻）：標籤組是會展開說明的控制項，放在標題旁；副標維持代號、市場、產業、狀態，和沒有旗標的商品一致；名稱截斷時 hover 有全名。每一種都顯示一個（例如「處置」「注意累計」「注意」），標題區 22rem 以下只顯示第一個，後面接 11 px `subtle-foreground` 的「+2」，被藏的標籤留給讀屏。標籤組是一個按鈕（點擊區用 `::before` 上下延伸到 24 px，不撐高名稱行）：hover 是同一段完整內容加「點一下展開」，點了在標題列下方展開說明（`aria-expanded`），再點收起；展開中按鈕是 `accent` 底。換商品時收起，不記住。
- **展開的說明:** 標題列與上排分頁之間，上下髮絲線、左右 12 px、上下 8 px、12 px 字，最高 144 px，超出在區內捲動（標題區的高度會量測，兩區自動讓出空間）。兩欄格線：左欄是同款標籤，右欄第一行是事實（處置是措施、期間、撮合間隔；注意累計是「12/10 公告，12/11 再被公布注意就會處置」；注意是公告日與注意到哪天，`foreground`），下面每行一款交易所原文（`muted-foreground`；注意累計是「累計：」接交易所寫的情形，再一行「實際是否處置，以交易所的公告為準」）。最後一行 11 px `subtle-foreground`「來自證交所的公告」或「來自櫃買中心的公告」。日期一律 `M/D`，期間用 en dash。
- **名單沒取到:** 某個市場的名單失敗時，那個市場的股票沒有標籤不代表沒被注意或處置，所以要說，但不吵：
  - 自選清單：清單最下面一行 11 px `subtle-foreground`，前面 12 px `warning` 三角圖示：「沒有取得櫃買中心的注意、處置名單：上櫃股票沒有標示，不代表沒有被注意或處置」。只有目前群組有那個市場的股票時才出現，不是 toast、不推動清單。
  - 詳情頁：名稱後面（標籤之後；沒有標籤時就在標籤的位置）一個 12 px `warning` 三角圖示，hover 與讀屏是同一句話。
  - 只有注意累計名單失敗時（該市場的注意、處置照常顯示），同樣兩個地方說：「沒有取得櫃買中心的注意累計名單：上櫃股票沒有標示注意累計，不代表不在名單上」。整個市場的名單都失敗時只說前一句。
  - 置頂格、市場清單、搜尋結果不另外說明（自選清單與詳情頁已經說了；這些畫面的列是瀏覽用的）。
  - 沒有重試按鈕：部分失敗的名單要等 query key 換了（公布時刻前後、隔天）才重抓，見 frontend.md「注意股、處置股」的開放問題。

### 提示與可發現性（使用者裁決 2026-12-08）

任何可互動的元素，都要讓使用者知道「這能做什麼」，也找得到它。這是密度很高的工具，所以不是到處加 tooltip，而是以下五條：

1. **只有圖示的按鈕**要有提示（tooltip 與 `aria-label` 同文）。有文字標籤的不重複提示。既有元件還沒全部補齊，進度見 `docs/plans/core-surfaces.md`；動到哪個元件就順手補。
2. **隱藏操作**（雙擊、拖曳、右鍵、快捷鍵）一定要有一條看得見的替代路徑，例如選單項目。提示可以附上快捷鍵。
3. **縮寫、衍生數字、狀態標記**（「52週」「距月線」、資料日期、市場狀態）在 hover 時說明意思。
4. **因空間不足而省略的資訊**在 hover 時補回來，例如置頂卡片的漲跌點。
5. **訊息**寫使用者看到什麼、能做什麼、要等多久，不寫機制（限流數字、session、端點、逐日試查）。來源造成的限制用一句白話帶過，例如「受證交所查詢頻率限制」。這一條是 vision.md「使用者感受得到的限制要主動說明」的文案規則。

可以點擊排序的表頭也屬於第 2 條：沒有排序時，hover 要看得出可以排序。

### 動態

- **價格閃爍:** 成交價改變時，價格儲存格以 `up-soft` / `down-soft` 為起點，0.8 秒 ease-out 淡回透明。`prefers-reduced-motion: reduce` 時關閉。
- **載入骨架:** `animate-pulse`，同樣在 `prefers-reduced-motion: reduce` 時停止（`motion-reduce:animate-none`）。
- **底色轉換:** hover 與聚焦的底色、文字色使用 Tailwind `transition-colors`（150 ms）。
- 動態只表達狀態變化，不做進場動畫、不做裝飾性動畫。

## Do's and Don'ts

### Do:

- **Do** 只用語意 token；需要新顏色時先加進 `main.css` 與本檔的 Token 目錄。
- **Do** 讓所有數字等寬、右對齊；價格用 14 px、600。
- **Do** 漲跌同時帶正負號（U+2212 減號）或箭頭，不只靠紅綠。
- **Do** 用 `color-mix(in oklab, …)` 從 `up` / `down` 衍生行情色。
- **Do** 把 `.dark` 與 `data-trend` 設在 `<html>` 上。
- **Do** 以 12 px 水平邊距、4 px 格線與 24 / 28 / 32 / 44 px 的元件高度排版。
- **Do** 用 `@container` 與 rem 門檻（`@[21rem]`、`@[22rem]`、`@[32rem]`、`@[36rem]`）增減欄位。
- **Do** 用髮絲線與底色深淺區分區塊；陰影只給選單與搜尋結果這類浮動層。
- **Do** 確認 11–12 px 的文字在 `background` 與 hover 列（`accent`）上都有至少 4.5:1 的對比，淺色與深色兩套都要檢查。
- **Do** 讓動態只表達狀態，並在 `prefers-reduced-motion: reduce` 時關閉。

### Don't:

- **Don't** 寫調色盤原色類別（`bg-red-500`、`text-gray-400`）或任意色值。
- **Don't** 用 `up` / `down` 的紅綠表示錯誤、成功或任何 app 狀態；錯誤用 `danger`，過期用 `warning`。
- **Don't** 用藍色（`primary`、`ring`）做焦點、選取與目前狀態以外的事，例如裝飾、分類或標題點綴。
- **Don't** 用 `color-mix(in oklch, …)` 混合行情色；綠色會偏黃。
- **Don't** 在子元素上設定 `.dark` 或 `data-trend`。
- **Don't** 用卡片包住清單或指數，也不要給靜止內容加陰影。
- **Don't** 用 `sm:`、`md:` 這類視窗斷點做面板寬度的響應。
- **Don't** 使用小於 11 px 的字級，或下載網路字體。
- **Don't** 加紙質感、復古、報刊裝飾，或任何會和紅綠漲跌搶注意力的裝飾色。
- **Don't** 做進場動畫或裝飾性動畫。
