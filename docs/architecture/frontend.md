# 前端慣例

本文描述**現況**。技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)。

## Vue

- 一律使用 `<script setup lang="ts">` 加 Composition API。
- props 用 TypeScript 型別宣告（`defineProps<Props>()`），可選的 prop 不必給預設值。
- 元件命名：
  - `features/` 裡用多個單字的 PascalCase，例如 `IndexStrip.vue`。
  - `ui/` 的基礎元件以它包裝的元素命名，例如 `Button.vue`。
- **WXT 的自動 import 已關閉**（`imports: false`），所有東西都要明確 import，方便 lint、型別檢查與閱讀。
- 路徑別名：`@/` 指向 `src/`。
- 狀態管理：
  - **上游資料**（報價、K 線…）用 TanStack Query（`queries/`）。
  - **使用者狀態**（自選、設定、UI 狀態）用 `stores/` 的單例 store，例如 `useWatchlist()`、`useSettings()`；會自動持久化並跨頁面同步，見 [ADR 0007](../decisions/0007-user-data-storage.md)。
  - 只在單一元件內用到的暫時狀態，就用元件內的 `ref`。
  - 不使用 Pinia。
- 主題：`app/theme.ts` 依 `settings.theme` 與 `settings.trend` 設定 `<html>` 的 `.dark` 與 `data-trend`；mount 前會先等設定載入，避免畫面閃爍。

## UI 元件（`src/ui/`）

- 採 shadcn-vue 的模式：以 reka-ui 的 primitive 為基礎，用 `cva` 定義樣式變體，用 `cn()` 合併 class。
- 一個元件一個資料夾，例如 `ui/button/`：
  - `Button.vue`
  - `variants.ts`
  - `index.ts`：統一 export
- `ui/` **不取資料、不碰瀏覽器 API**：只接收 props、送出 events。
- 需要 Dialog、Popover、Tooltip、Tabs、Select 等互動元件時，**先找 reka-ui 有沒有對應元件**，不要自己寫。
- `ui/sparkline/`：清單用的迷你走勢，純 SVG，不依賴圖表庫。x 軸是時間區間，所以盤中只畫到現在的位置；顏色由 `trend`（即時漲跌）決定，與價格欄一致。
- `ui/chart/`：lightweight-charts 的共用基礎。
  - `colors.ts`：`resolveColor('--token', alpha)` 把 oklch / color-mix token 轉成函式庫能解析的 rgba；`onThemeChange` 監看 `<html>` 的 class 與 `data-trend`。
  - `time.ts`：座標軸與十字線用商品所屬市場的時區顯示。
  - `base-options.ts`：所有圖表共用的外觀。
  - `IntradayChart.vue`：分時圖。資料後方補 whitespace 到收盤時間，再用 `setVisibleLogicalRange` 固定整個時段（`fitContent` 會忽略尾端的 whitespace）。
  - `CandleChart.vue`：K 棒、成交量、疊加線（`overlays`，顏色用 `series-*` token）。只有 `viewKey`（商品＋週期）改變時才重設可視範圍，輪詢更新不會打斷使用者的縮放。
  - 切換週期時，`keepPreviousData` 的舊資料屬於前一個週期，畫面要用 `isPlaceholderData` 擋掉，否則新圖會先畫舊資料。
  - 圖表元件只接收資料 props，不取資料；畫面由 feature（例如 `features/instrument-detail/ChartPanel.vue`）組合。
- 圖示用 `@lucide/vue`，個別 import（`import { PanelRight } from '@lucide/vue'`），不要整包引入。
- **較重的 reka-ui 元件**，例如 Combobox（連同 floating-ui 約 35 KB gzip），如果出現在首屏，要用 `defineAsyncComponent` 拆成獨立 chunk，並提供外觀相同的 placeholder。範例：`features/search/index.ts`。
- **選單內的危險動作**（例如刪除群組）用「再按一次確認」，不開 modal dialog。
- **從選單觸發需要輸入焦點的動作**（例如改名）時，要在選單關閉、`close-auto-focus` 時 `preventDefault` 後才觸發，否則焦點回到 trigger 會讓輸入框立刻失焦。範例：`GroupMenu.vue`。
- **清單列的選單**只建立一個實例（`RowMenu.vue`，第一次使用才載入），用 reka `DropdownMenuContent` 的 `reference` 錨定在 ⋯ 按鈕，或右鍵時錨定在游標位置的虛擬元素。不要每列各放一個選單元件。
- **排序**用原生 HTML5 drag and drop（`WatchlistTable.vue`），不引入拖曳函式庫。
- **使用者可見的限制錯誤**（`WatchlistError`）由 feature 元件以 `error` 事件往上送，`App.vue` 用頁面底部的提示列顯示 3 秒。之後需要更完整的通知系統時再抽成元件。

## 樣式與設計 token

- Tailwind CSS 4，入口是 `src/styles/main.css`。
- **只用語意 token，不用調色盤原色**（例如不要寫 `bg-red-500`）。
  - 現有 token 不夠時，先在 `main.css` 新增，並更新下表，再使用。
- 每個 token 都有對應的 Tailwind 類別，例如 `--up` 對應 `text-up`、`bg-up`、`border-up`。

### Token 目錄

| 群組 | Token | 用途 |
|---|---|---|
| 表面 | `background` | 頁面底色 |
| | `surface` | 卡片、清單列 |
| | `surface-sunken` | 輸入框、表格斑馬紋、內嵌區塊 |
| | `surface-raised` | Popover、選單、Tooltip |
| | `overlay` | Dialog 背後的遮罩 |
| 文字 | `foreground` | 主要文字 |
| | `muted-foreground` | 次要文字、標籤 |
| | `subtle-foreground` | placeholder、停用狀態、極次要資訊 |
| 線條 | `border` | 一般分隔線（`*` 預設） |
| | `border-strong` | 需要強調的邊框 |
| | `input` | 輸入元件邊框 |
| | `ring` | 鍵盤焦點外框 |
| 互動 | `primary` / `primary-foreground` | 主要按鈕 |
| | `accent` / `accent-foreground` | hover、選中列的背景 |
| | `selection` | 文字選取 |
| 狀態 | `danger`、`warning`、`info`，各有 `-soft` 背景 | 錯誤、資料過期、提示。**不可用來表示漲跌** |
| 行情 | `up` / `down` / `flat` | 漲、跌、平的文字與圖示 |
| | `up-soft` / `down-soft` | 價格閃爍、漲跌背景條 |
| | `limit-up` / `limit-down`，各有 `-foreground` | 漲停、跌停的反白底與文字 |
| | `heat-up-1…4` / `heat-down-1…4` | 熱力圖色階（1 最淡，4 最深） |
| 圖表 | `chart-grid`、`chart-axis`、`chart-crosshair` | 格線、座標軸文字、十字線 |
| | `candle-up` / `candle-down` | K 棒，預設等於 `up` / `down` |
| | `volume-up` / `volume-down` | 成交量柱（半透明） |
| | `series-1…6` | 均線、比較線等疊加線。刻意避開純紅、純綠 |
| 字級 | `text-2xs`（0.7rem） | 座標軸、徽章、次要數字 |
| 圓角 | `radius-sm` / `md` / `lg` | 元件圓角 |

### 規則

- **漲跌色**依台灣慣例紅漲綠跌，`up`、`down` 是唯一來源。衍生的 `*-soft`、`heat-*`、`candle-*`、`volume-*` 都由這兩個 token 用 `color-mix(in oklab, …)` 算出。不要改用 `in oklch`：和無彩度的表面色混合時色相會偏移，例如綠色會變黃。
  - 在 `<html>` 設定 `data-trend="green-up"`，就會切換成綠漲紅跌，所有衍生色跟著改變。
  - **只能設定在 `<html>` 上**，因為衍生 token 是在根元素上計算的。
- **狀態色與行情色分開。** 錯誤要用 `danger`，不要借用 `up` 的紅色；資料過期用 `warning`。
- **深色模式**：在 `<html>` 加上 `.dark` class 時套用。
  - 目前跟隨系統設定（`app/mount.ts` 的 `applySystemTheme`）。
  - 之後改由使用者設定控制。
- **圖表顏色**：lightweight-charts 是在 canvas 上畫，不吃 Tailwind class。要用 `getComputedStyle` 讀取 CSS 變數，主題切換時重新套用。
  - token 是 oklch 與 `color-mix`，圖表函式庫不一定能解析。接上圖表時要寫一個轉換工具：把顏色畫到 1px canvas 再讀回 RGBA，轉成函式庫看得懂的格式。
- 數字欄位一律加 `tabular-nums`，讓位數對齊、跳動時不會晃。
- 根字級維持瀏覽器的 16 px（rem 間距是 4 px 格線），內文 13 px 設在 `body`；字級階層見 DESIGN.md。

## 格式化（`src/ui/format.ts`）

| 函式 | 用途 | 範例 |
|---|---|---|
| `formatPrice` | 價格，固定小數位（預設兩位） | `2,315.00` |
| `formatPriceOf` / `priceFormatterOf` | 依商品跳動單位決定小數位（`domain/tick.ts`） | `2,275`、`97.55`、`41,431` |
| `formatChangeOf` | 漲跌點數，小數位同上 | `−40`、`−2.5` |
| `formatSigned` | 漲跌，帶正負號 | `+5.00`、`−3.20`（使用 U+2212 減號） |
| `formatPercent` | 比例轉百分比 | `+1.92%` |
| `trendClass` | 依數值正負回傳 `text-up`、`text-down` 或 `text-flat` | — |

- 沒有值時一律顯示 `—`。

## 介面尺寸與版面

| 介面 | 尺寸 | 版面 |
|---|---|---|
| popup | 固定 400 × 560（`App.vue`；Chrome 的 popup 上限是 800 × 600） | 搜尋列、指數列（一列四格）、自選清單，footer 顯示資料狀態 |
| side panel | 寬度由使用者拖曳，常見 320–640 px；高度等於視窗 | 同 popup，但清單可以更長 |

- **共用同一個 App**：popup 與 side panel 的差異只靠寬度，不寫兩套畫面。
- **元件依容器寬度調整**：用 Tailwind 4 的 container query（`@container`、`@[26rem]:…`），不要用視窗寬度（`sm:`、`md:`）。原因是同一個元件可能放在寬度不同的區塊裡。
  - 範例：`IndexStrip.vue` 在 21rem（336 px）以上一列四格，以下 2 × 2；36rem 以上多顯示漲跌點數。自選清單在 22rem 以下隱藏走勢欄（`columns.ts` 的 `width`）。
- **捲動**：只有 `main` 捲動，搜尋列與 footer 固定。
- **截圖檢查**：`pnpm smoke` 會截 popup（400 × 560）與 side panel 的 380、320、640 三種寬度。

## 元件測試

- 純邏輯優先抽到 `domain/` 或 `queries/`，用單元測試。
- 真的需要測元件時，在檔案開頭加 `// @vitest-environment happy-dom`，搭配 `@vue/test-utils`。
- 視覺檢查以 `pnpm smoke` 的截圖為準。
