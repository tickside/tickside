# 前端慣例

本文描述擴充功能（`apps/extension/`）的**跨功能慣例與易踩坑法則**。技術選型見 [ADR 0001](../decisions/0001-extension-stack.md)，視覺規範與 token 見 [DESIGN.md](../../DESIGN.md)；各功能的具體元件結構與函式清單以程式碼為準。

## Vue 與狀態管理

- 一律使用 `<script setup lang="ts">` 加 Composition API；props 用 TypeScript 型別宣告（`defineProps<Props>()`）。
- **WXT 自動 import 已關閉**（`imports: false`），所有符號必須明確 import；路徑別名 `@/` 指向 `src/`。
- 命名：`features/` 用多字 PascalCase（`PinnedStrip.vue`）；`ui/` 以基礎元素命名（`Button.vue`）。
- 狀態分三層，不使用 Pinia：
  - **上游資料**：TanStack Query（`queries/`）。
  - **使用者狀態**：`stores/` 的單例 store（`useWatchlist()`、`useSettings()`、`useHoldings()` 等），自動持久化並跨頁同步（[ADR 0007](../decisions/0007-user-data-storage.md)）。
  - **元件暫時狀態**：元件內 `ref`。
- 主題由 `app/theme.ts` 依 `settings.theme` 與 `settings.trend` 在 mount 前設於 `<html>`，避免閃爍。

## UI 元件（`src/ui/`）與圖表

- 採 shadcn-vue 模式：reka-ui primitive ＋ `cva` ＋ `cn()`，一個元件一個資料夾（`Xxx.vue`、`variants.ts`、`index.ts`）。`ui/` **不取資料、不碰瀏覽器 API**。
- 需要互動元件（Select、Popover、Tabs 等）優先用 reka-ui；表單下拉一律用 `ui/select/SelectField.vue`，不用原生 `<select>`。
- **提示一律用 `<Tooltip text="…">` 包住元素**（`ui/tooltip/`），不寫原生 `title`，ESLint 會擋。
  - 它只在子元素加上屬性，不多一層 DOM；整頁共用 `App.vue` 裡的一個 `TooltipHost`，所以列表的每一格都可以放。不用 reka 的 Tooltip，因為它每個提示各建一組元件與浮層。
  - `v-if`、`v-for`、`key` 寫在 `Tooltip` 上，不寫在裡面的元素。巢狀時顯示最內層有文字的那個；`text` 是 `undefined` 時等於沒有。
  - 提示對讀屏是「說明」，不是名稱，所以只有圖示的按鈕仍要自己寫 `aria-label`。
- 圖示用 `@lucide/vue` 個別 import，不要整包引入。
- **首屏體積隔離**：
  - 較重的 reka-ui 元件（如 Combobox＋floating-ui 約 35 KB gzip）若出現在首屏，以 `defineAsyncComponent` 拆 chunk 並提供同尺寸佔位（範例：`features/search/index.ts`）。
  - 非首屏專用模組（`BaselineSparkline`、`LineSparkline`、`queries/company-history.ts`、`core/domain/stock-groups`、`trade-detail-format.ts`、`batch-actions.ts`）不要從首屏會 import 的 barrel 匯出或靜態引入，以免拉胖首次載入 chunk。
- **圖表（`ui/chart/`，lightweight-charts v5）**：
  - 顏色一律透過 `ui/chart/colors.ts` 的 `resolveColor` 把 oklch / color-mix 轉成 rgba，並用 `onThemeChange` 監看主題切換。
  - 容器一律加 `isolate` 建立獨立 stacking context（lightweight-charts canvas 帶 `z-index: 2`，否則捲動會蓋過置頂標題列）；疊在圖上的 HTML 圖例須設 `z-index`。
  - 分時圖 `minBarSpacing` 設為 `0.05`（期貨夜盤 840 根在 popup 不會被截斷）；補 whitespace 到收盤並以 `setVisibleLogicalRange` 固定時段。
  - 價格格式設在各 series 的 `priceFormat`，**不要用全域 `localization.priceFormatter`**（會影響副圖刻度）。
  - 傳給圖表的回呼（如 `autoscaleInfoProvider`）須在建立當下捕捉值，不要在回呼內讀 props。
  - 跟著報價每 5 秒變的文字，不要和畫在圖上的資料包成同一個新物件，否則整張圖每 5 秒重畫。資料沒變就沿用原本的物件（範例：`TechnicalPanel.vue` 的 `drawing`）。
  - 要讓圖自己移動可視範圍（例如把整個型態帶進畫面），只能由使用者的動作或第一次打開觸發（`CandleChart` 的 `reveal`），資料更新時不行。
  - 切換週期時用 `isPlaceholderData` 擋掉前一個週期的舊資料；只在 `viewKey`（商品＋週期）改變時重設可視範圍。
  - TradingView 授權聲明放於「關於」頁，不在圖上顯示標誌。

## 跨功能互動與實作法則

- **導覽與 Esc（[ADR 0008](../decisions/0008-state-navigation.md)）**：元件自己處理 Esc 時必須 `preventDefault`，否則 Chrome 會關閉整個 popup；輸入框未處理的 Esc 只失焦。
- **返回時要還在的狀態**：離開的頁面會卸載，所以篩選字、展開、已載入筆數用 `usePageState`，表單用 `useKeptForm`（`ui/page/page-memory.ts`），不要用一般的 `ref` 或模組變數。`main` 的捲動位置由 `app/visits.ts` 統一處理；自己捲動的區域用 `restoreScroll`。編輯既有資料的表單要用 `fits` 確認資料沒在別處改過，否則會用舊內容蓋掉新的。
- **popup ⇄ 側欄交接**：切換前同步寫入 local `navigation.handoff`（不 `await`，`sidePanel.open` 須在 user gesture 內），帶寄件方 `from` 避免自己吃回。
- **標題列與搜尋列**：推進頁共用 `ui/page/PageHeader.vue`（`sticky top-0`，寫入 `--page-header-height`）；頁內黏性表頭用 `top-[var(--page-header-height,0px)]`，`main` 設對應 `scroll-pt`。詳情頁、編輯頁與從詳情頁進入的選股收起頂部搜尋列，標題列上方要補 `pt-2`，透過 `PAGE_SEARCH`（`/` 可展開）；頁面自己有東西要搜時用 `useOwnSearch` 接手放大鏡與 `/`；搜尋結果須擋 `mousedown` 避免失焦先卸載清單。
- **捲動區一律用 `scroll-y`**：`styles/main.css` 定義的 `position: relative`＋`overflow-y: auto`，不要直接寫 `overflow-y-auto`。否則 `sr-only` 或絕對定位子元素會跳出裁切容器撐高外層文件，出現雙捲軸（`pnpm smoke` 會驗此項）。
- **欄位放不下時只捲表格**：自選表格的欄位總寬超過面板時，表格自己左右捲動，名稱欄固定在左側（至少 5rem），頁面不橫捲。表頭在捲動容器外面才能吸頂，所以表頭與列各自捲動、互相同步（`WatchlistTable.vue`；`pnpm smoke` 的 `watchlist-all-columns` 驗此項）。
- **選單與焦點陷阱**：
  - 清單列選單全列表只建單一實例（`RowMenu.vue` 延遲載入），以 `reference` 錨定按鈕或右鍵座標，不要每列各放一個。
  - 相鄰子選單入口使用 `ui/menu/submenu-intent.ts` 避免 reka 指標移動緩衝區蓋住相鄰項。
  - 從選單發起需要搶焦點的動作（如改名、就地確認），須在 `close-auto-focus` 呼叫 `preventDefault` 後再觸發，否則焦點會被還給 trigger。
  - reka Combobox 只在清單從空變有列時反白第一列；非同步資料導致第一列更換時須呼叫 `highlightFirstItem`。
  - 表單裡挑一檔商品（提醒對象、記一筆）一律用 `ui/search/PickerSearch.vue`（reka Combobox：↑↓ 移動、Enter 選反白列、Esc 先清空；結果和頂部搜尋一樣最多 20 筆、浮在表單上，不推擠下方欄位），不要再手寫輸入框加按鈕清單。
  - 幾個選項擇一（主題、頻率、類型）一律用 `ui/segmented/SegmentedControl.vue`（reka RadioGroup：整組一個 Tab 停點、方向鍵切換；happy-dom 跑不動它的方向鍵，由 `pnpm smoke` 在 Chromium 驗），不要手寫 `role="radio"` 按鈕。
  - Vue 重排 DOM 節點時 Chrome 會讓焦點掉回 `body`，使用 roving tabindex 的可重排清單須手動還原焦點。
- **破壞性動作與 Toast**：
  - 一般刪除立即執行並由 `ui/toast/` 提供 6 秒復原；頁面有黏底動作列時透過 `usePageFooterOffset` 寫入 `--page-footer-height` 讓 toast 浮在其上。
  - 復原擋不住同步損失的兩種刪除（刪有商品的群組、刪整檔庫存）先顯示 `ui/confirm/InlineConfirm.vue`（焦點在取消、Esc 取消、不開 dialog）。
- **功能引導（[ADR 0023](../decisions/0023-onboarding-hints.md)）**：氣泡要指的元素加上 `data-onboarding="<名稱>"`；觸發處呼叫 `useOnboarding().offer(提示, 名稱)`，使用者自己做到了就呼叫 `retire(提示)`。觸發處不引用氣泡元件。導覽每一步的目標名稱是 `tour-<步驟>`。
- **原生拖放**：排序與跨區拖放（自選列 ⇄ 釘選格）採原生 HTML5 DnD 與 `ui/instrument-drag.ts`，離開判斷用 `leftArea(event)` 而不用 `@dragleave.self`（子元素離開時 `.self` 收不到）。
- **選用 host 權限（[ADR 0014](../decisions/0014-optional-host-permissions.md)）**：`platform/permissions.ts` 包裝瀏覽器 API；`request()` 必須在點擊事件處理函式裡、**任何 `await` 之前**呼叫。跨頁面共用需 cookie 的 session（如集保查詢頁）以 `platform/exclusive.ts` 的 Web Lock（`takeTurn`）輪流並在換手時 reset。
- **詳情頁分頁登錄表（[ADR 0017](../decisions/0017-detail-dual-zone-registry.md)）**：各類商品有哪些分頁、子分頁與預設配置一律寫在 `features/instrument-detail/layout.ts`，不在元件中寫 `v-if` 判斷商品類型；只在該分頁／子分頁看得見時才啟動對應 query。
- **單一「目前群組」**：全 app 共用 `ui.activeGroupId`，所有快速加入與變更一律經過 `features/watchlist/actions.ts`（批次經 `batch-actions.ts`）以統一限制 toast 與復原。
- **query 組合選擇**：擴充功能需要區塊各自呈現與保留原始 `SourceError` 時，可直接由 `queries/` 呼叫 core 的 `data/`（ADR 0013 允許），衍生計算一律呼叫 core `compute/`。盤後資料標日期用 `PostCloseHeading.vue`，盤中延遲戳記用 `stamps.ts`。

## 樣式與格式化

- Tailwind CSS 4，入口 `src/styles/main.css`；只用語意 token，不用調色盤原色。`.dark`、`data-trend="green-up"`、`data-mode="work"`（低調模式的 terminal 主題，見 DESIGN.md）僅設在 `<html>` 上；圖表透過 `ui/chart/colors.ts` 的 `onThemeChange` 跟著它們重新上色。
- 格式化集中在 `src/ui/format.ts`：`formatPriceOf`／`formatChangeOf` 依商品跳動單位（`domain/tick.ts`）決定小數位、`formatSigned` 使用 U+2212 減號、`formatPercent`、`trendClass`；無值一律顯示 `—`。

## 介面尺寸與容器查詢

- popup 固定 400 × 560；side panel 320–640 px 可拖曳，兩者共用同一個 Vue app。
- 響應式一律用 Tailwind 4 `@container`（不用 `sm:`、`md:`）。巢狀容器（例如表格 `@container/list` 內含名稱格 `@container/name`）必須寫出容器名稱，否則無名門檻會量到內層容器；Tailwind 需要靜態完整字串，不可動態拼 class。
- `pnpm smoke` 與 `pnpm smoke:dark` 截圖驗證 popup（400 × 560）與 side panel（320、380、640 px），並自動檢查文件無外層捲軸溢出與關鍵數字不被截斷。

## 元件測試

- 純邏輯優先抽成純函式做單元測試。
- 元件測試於檔頭加 `// @vitest-environment happy-dom`，搭配 `@vue/test-utils`；網路 `queries/` 以 `vi.mock` 替換，storage 用 WXT fake browser。
- **`type="number"` 輸入框不要用 `v-model` 綁字串**（Vue 會轉成 number，空白為 `''`），改用 `:value` 加 `@input`。
