# 前端慣例

本文只描述擴充功能；路徑相對於 `apps/extension/`。

本文描述**現況**。技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)。

## Vue

- 一律使用 `<script setup lang="ts">` 加 Composition API。
- props 用 TypeScript 型別宣告（`defineProps<Props>()`），可選的 prop 不必給預設值。
- 元件命名：
  - `features/` 裡用多個單字的 PascalCase，例如 `PinnedStrip.vue`。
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
  - `BaselineSparkline.vue`：以零為基準的序列（例如期貨法人的未平倉淨額），零軸以上用漲色、以下用跌色填色；x 軸是索引（每個交易日一格），刻度一定包含零。會回報指標所在的索引（`hover`）並畫出 `highlight` 的十字線，所以多張圖可以共用一條十字線。幾何計算在 `baseline.ts`（有單元測試）。只在用到的 chunk 直接 import 這個檔，不從 `ui/sparkline/index.ts` 匯出，免得進到首頁的 chunk。
  - `LineSparkline.vue`：沒有漲跌意義的序列（Put/Call 比對 100%、持股比例對期間第一週）對一條參考水準的折線，中性色、刻度一定包含參考水準；值可以是 `null`（來源缺的那一點），折線在那裡斷開，不補 0、不內插。`minSpan` 是高度至少代表的範圍，幾乎沒動的序列才不會被各列自己的刻度放大成整列高的斷崖。`hover`／`highlight` 同上。幾何在 `line.ts`（有單元測試），同樣直接 import。
- `ui/chart/`：lightweight-charts 的共用基礎。
  - `colors.ts`：`resolveColor('--token', alpha)` 把 oklch / color-mix token 轉成函式庫能解析的 rgba；`onThemeChange` 監看 `<html>` 的 class 與 `data-trend`。
  - `time.ts`：座標軸與十字線用商品所屬市場的時區顯示。
  - `base-options.ts`：所有圖表共用的外觀。圖上不顯示 TradingView 標誌：授權要求的聲明與連結放在「關於」頁（`features/about/AboutPage.vue`，README 授權段落允許放在使用者看得到的任一頁）。
  - `IntradayChart.vue`：分時圖。資料後方補 whitespace 到收盤時間，再用 `setVisibleLogicalRange` 固定整個時段（`fitContent` 會忽略尾端的 whitespace）。`minBarSpacing` 調到 0.05：期貨夜盤有 840 個一分鐘格，預設 0.5 px 需要 420 px，popup 放不下時前幾個小時會被切掉（2026-12-04 實測）。
  - `CandleChart.vue`：K 棒、主圖疊加線（`overlays`）與任意數量的副圖（`panes`，用 lightweight-charts v5 的 pane；[ADR 0010](../decisions/0010-detail-tabs-and-chart-panes.md)）。線條是 `ChartLine`（顏色用 token；`kind: 'histogram'` 依正負上漲跌色，`'volume'` 依 K 棒方向上色）；副圖可指定固定刻度（`range`）、參考線（`levels`）與高度比例（`weight`，即 stretch factor）。
    - 事件：`hover`（十字線所在的 K 棒索引）、`layout`（各 pane 在容器內的位置，給疊在圖上的圖例用）、`resize`（使用者拖曳分隔線後的新高度比例，由 feature 存檔）。
    - `topInset`：主圖上方要留給圖例的 px 高度；會換算成 K 棒價格座標的 `scaleMargins`（以主 pane 的高度為基準）。
    - 圖上的 HTML 圖例要設 `z-index`，否則會被圖表的 canvas 蓋住而點不到。
    - 兩個圖表元件的容器都設 `isolate`（獨立的 stacking context）：lightweight-charts 的 canvas 帶 `z-index: 2`，沒有隔離時捲到置頂標題列下方會蓋過標題、吃掉點擊（2026-12-08 修正，`pnpm smoke` 的 `detail-scrolled` 會擋）。
    - 只有 `viewKey`（商品＋週期）改變時才重設可視範圍，輪詢更新不會打斷使用者的縮放。
    - 價格格式設在各 series 的 `priceFormat`（custom formatter），**不要用全域 `localization.priceFormatter`**：它會連副圖刻度都當成價格格式化。
    - 給圖表的回呼（例如 `autoscaleInfoProvider`）要在建立當下捕捉值，不要在回呼裡讀 props：圖表可能在 props 已經換掉之後才呼叫它。
  - 切換週期時，`keepPreviousData` 的舊資料屬於前一個週期，畫面要用 `isPlaceholderData` 擋掉，否則新圖會先畫舊資料。
  - 圖表元件只接收資料 props，不取資料；畫面由 feature 組合（`features/instrument-detail/IntradayPanel.vue`、`TechnicalPanel.vue`）。
- `ui/loading/`：`Skeleton`（版面固定的內容）與 `Spinner`（版面不固定的內容，例如圖表）。兩者在 `prefers-reduced-motion` 時都不動。`ErrorState` 是載入失敗：標題、一行原因（`queries/errors.ts` 的 `describeFailure`，寫出來源與畫面資料的時間）與「重試」。
- `features/watchlist/CurrentGroupPicker.vue`：在看不到自選清單的地方（排行、類股成分股）顯示並切換目前群組。
- `ui/page/PageHeader.vue`：疊在區塊上的頁面共用的標題列。App 只在個股詳情頁收起頂部搜尋列，透過 `PAGE_SEARCH`（provide／inject，含 `folded` 與 `open`）讓標題列顯示搜尋按鈕；`/` 在任何頁面都會開啟並聚焦搜尋。收起狀態下搜尋框失焦就再收起，所以結果清單要擋掉 `mousedown`，避免點選結果時輸入框先失焦、清單先被卸載。
- **popup ⇄ 側欄交接**：切換時把頁面堆疊與捲動位置寫進 local `navigation.handoff`（不 await，`sidePanel.open` 必須在點擊的 user gesture 內呼叫），另一邊啟動時還原。交接內容帶寄件方（`from`），寄件方自己的監聽要忽略，否則會在對方讀到之前就把它取走。[已驗證 2026-12-04，真實 Chrome] popup 開著台積電切到側欄，側欄直接開在台積電。
- 圖示用 `@lucide/vue`，個別 import（`import { PanelRight } from '@lucide/vue'`），不要整包引入。
- **較重的 reka-ui 元件**，例如 Combobox（連同 floating-ui 約 35 KB gzip），如果出現在首屏，要用 `defineAsyncComponent` 拆成獨立 chunk，並提供外觀相同的 placeholder。範例：`features/search/index.ts`。
- **Esc**：規則見 [ADR 0008](../decisions/0008-state-navigation.md)，實作在 `app/navigation.ts`。元件自己處理 Esc 時（例如關閉搜尋下拉、取消改名），一定要 `preventDefault`，否則 Chrome 會把整個 popup 關掉。沒被處理的 Esc 落在輸入框時，只會讓輸入框失焦。
- **破壞性動作立即執行，用 toast 提供「復原」**（例如刪除空群組、從群組移除），不再用「再按一次確認」，也不開 modal dialog。
  - 例外是復原擋不住損失的兩種：刪除有商品的群組（`features/watchlist/actions.ts` 的 `useGroupDeletion`），以及刪除一檔的全部庫存紀錄。這兩種先在原處顯示 `ui/confirm/InlineConfirm.vue`：寫出後果，焦點在「取消」，Esc 取消。確認後照常刪除並附復原。規則與文字見 DESIGN.md「刪除的確認」。
  - 從選單發起時，要等選單關閉（`close-auto-focus`）後才顯示確認，否則焦點會被選單還給 trigger。範例：`GroupMenu.vue`。
- **從選單觸發需要輸入焦點的動作**（例如改名）時，要在選單關閉、`close-auto-focus` 時 `preventDefault` 後才觸發，否則焦點回到 trigger 會讓輸入框立刻失焦。範例：`GroupMenu.vue`。
- **表單裡的下拉**用 `ui/select/SelectField.vue`（reka Select，可分組），與其他欄位同樣的凹陷樣式；不要用原生 `<select>`，展開後的樣式無法統一。範例：`features/alerts/AlertEditor.vue`。
- **相鄰的子選單入口**要用 `ui/menu/submenu-intent.ts` 控制開關。reka 會忽略「往已開子選單移動途中」的指標事件；子選單很高時，這個範圍會蓋住相鄰的入口，結果是指標停在第二個入口上卻什麼都不發生（已用 Playwright 重現，2026-12-04）。範例：`RowMenu.vue`。
- **清單列的選單**只建立一個實例（`RowMenu.vue`，第一次使用才載入），用 reka `DropdownMenuContent` 的 `reference` 錨定在 ⋯ 按鈕，或右鍵時錨定在游標位置的虛擬元素。不要每列各放一個選單元件。
- **排序**用原生 HTML5 drag and drop（`WatchlistTable.vue`），不引入拖曳函式庫。
- **跨區拖放**（`ui/instrument-drag.ts`）：自選列與置頂格可以互相拖放。各區仍用自己的索引排序，這個模組只放「同一頁正在拖的商品」（模組層級的 `shallowRef`，popup 與側欄是不同文件，各有一份），讓另一區在 `dragover`（還讀不到 `DataTransfer` 內容時）決定要不要接受、落點畫在哪。離開一區要用 `leftArea(event)` 判斷，不要用 `@dragleave.self`：從子元素離開時 `.self` 收不到，落點線會殘留。加入群組的回饋集中在 `features/watchlist/actions.ts` 的 `dropIntoGroup`。和 toast 一樣是 `ui/` 裡少數帶狀態的模組；要再加第三個可拖放的區域時沿用它。
- **Toast**（`ui/toast/`）：全 app 共用一個，新的取代舊的。`toast(message, { tone, action })`，`tone: 'warning'` 用於限制與失敗；有 `action`（例如「復原」）時顯示 6 秒，否則 3 秒。`ToastHost` 由 `App.vue` 放在主體底部；頁面有黏底的動作列時（提醒編輯、交易、貼上代號），動作列用 `ui/page/footer-offset.ts` 的 `usePageFooterOffset` 把高度寫成 `--page-footer-height`，toast 浮在它上方。新的黏底動作列也要呼叫它。元件直接呼叫 `toast()`，不再用 `error` 事件往上送。
- **「目前群組」只有一個**（使用者裁決 2026-12-04）：就是自選頁選中的群組（`ui.activeGroupId`）。所有快速加入（市場清單的＋、搜尋列的＋與 Shift+Enter）都加到它；搜尋下拉底部的群組按鈕切換的也是它。右鍵（市場清單的列）與詳情頁星號開同一份選單（`MembershipItems.vue`：各群組勾選＋置頂），從選單加入某群組時，它就成為目前群組。
- **盤後資料要標出它描述的交易日**（法人、資券、集保、主力、期貨與選擇權法人、Put/Call 比、選擇權未平倉）；同一張表裡某個值比其他值舊（個股外資持股晚於法人買賣出現），就在該值旁寫出它的日期：盤中最新的是前一個交易日，不能讓人以為是今天。區塊標題列右側用 `features/instrument-detail/chips/PostCloseHeading.vue` 顯示「12/4 資料」（單位寫在表格的第一個欄位標題）；個股法人、資券與大盤法人金額另外用 `chips/chips-format.ts` 的 `postCloseNote`，依 core 的 `publicationStatus` 加上「今日 18:00 後公布」，或在來源落後時加上 `warning` 圖示與「12/7 尚未公布」；其他區塊的來源還沒列進 `PUBLISHED_BY`，只標日期（roadmap M5）。
  - 上市、上櫃法人金額不帶日期查詢；萬一查不到（櫃買公布前的行為未驗證），改查前一個交易日（core 的 `services/institutional-totals.ts`）；選擇權未平倉結構不列已結算的到期日（`openExpiries`）。
- **盤中但可能過期的數字**（ETF 預估淨值、盤中零股）：標題列右側用 `features/instrument-detail/stamps.ts` 的 `stampLabel` 寫更新時間，今天只寫時間，較早的日子帶日期，所以隔天開盤前看到的不會被當成今天的。盤後零股用同檔的 `auctionNote`，一定帶日期，不是今天的結果時再說明今天的何時出來。零股的五檔沿用 `OrderBook.vue`（傳 `unit="股"`）。
- **詳情頁的分頁登記**（[ADR 0017](../decisions/0017-detail-dual-zone-registry.md)）：哪類商品有哪些分頁、放在上區或下區、有哪些子分頁、預設是什麼，一律寫在 `features/instrument-detail/layout.ts`（純資料與純函式，有單元測試），不在元件裡用 `v-if` 判斷商品類型。
  - `detailKindOf(id)` 把商品分成 `stock`、`etf`、`taiex`、`tpex`、`txNear`、`future`、`us`、`usIndex`；`resolveLayout(id, memory)` 回傳這檔的上下兩排分頁、要打開的分頁與子分頁；`zoneHeights(available)` 是兩區的高度規則。
  - 新增分頁或子分頁：在 `TABS` 加一筆（穩定的 id、區、適用類型），再在 view 裡把 id 對應到元件。分頁只依類型決定；個別商品缺某個非預設分頁時才用 `only`。
  - 記憶存在 `ui.detailLayout[kind]`（`platform/user-data/ui-state-storage.ts`），每台電腦各自記住，id 由 `resolveLayout` 檢查，不存在就退回預設；寫入用 `remember(all, kind, change)`，只改這個類型的這一欄。
  - **view**：`InstrumentDetail.vue` 是標題列與兩個 `TabsRoot`（各一個 `ZoneTabRow.vue` 與一個 `TabsContent`），量測頁面與標題列的高度後用 `zoneHeights` 分配；`UpperZone.vue`、`LowerZone.vue` 把分頁 id 對應到元件（基本是 `FundamentalsZone.vue`，籌碼是 `chips/ChipsZone.vue`）。放大（`expanded`）與全螢幕（`fullscreen`）是頁面自己的狀態，不記住。一般與放大是兩組內容：元件收到 `compact`（或 `preview`、`height`）決定顯示哪一組，只掛載看得見的區塊。
  - **只在看得見時才發的請求**放在那個區塊裡：本益比表在 `FundamentalsZone` 的〔評價〕（ETF 沒有，兩所的表都不含 ETF）、除權息表在〔股利〕〔配息〕；公司歷史（營收、EPS、股利、行事曆、本益比河流）在各自的 `fundamentals/*Section.vue`；52 週高低的日 K、ETF 的預估淨值（折溢價）與個股的公司資料（市值、週轉率要的股數）在 `QuoteBlock.vue`；加權、櫃買的新高新低家數在「漲跌家數」的 `HighLowSection.vue`（延遲載入的 chunk，`queries/high-low.ts` 用 core 的 `services/market-overview` 的 `fetchHighLowCounts`，只打進這個 chunk）；站上均線家數在它下面的 `MaBreadthSection.vue`（另一個延遲載入的 chunk，`queries/ma-breadth.ts` 的 `useMaBreadth`、`useMaBreadthHistory`；core 的 `MA_BREADTH_PERIODS` 與 `MaBreadth` 型別由 `queries/ma-breadth.ts` 轉出，features 不直接 import services）。每天的快照存在 `platform/user-data/ma-breadth-storage.ts`（只存 core 標為 `dateConfirmed` 的、同一個日期先寫入者為準、最多 400 個資料日；缺口用 `useHistoryHolidays` 的今年加去年休市表計算），比例、缺口列與日期格式是 `ma-breadth-view.ts` 的純函式（有單元測試）；期貨價差要比的商品（`spreadPeersOf`）只在「價差」分頁看得見時，才併進標題列的報價請求。
  - **鍵盤**是 `keys.ts` 的純函式 `detailKeyAction`（有單元測試），頁面只負責略過輸入框與開著的選單，再套用結果；`Esc` 的順序靠它在 `window` 的冒泡階段先處理並 `preventDefault`，`app/navigation.ts` 看到已處理就不返回。
- **基本分頁**：`FundamentalsZone.vue` 把子分頁 id 對應到區塊，公司歷史的區塊在 `features/instrument-detail/fundamentals/`（`PeRiverSection`、`RevenueSection`、`EarningsSection`、`DividendHistorySection`、`CompanyCalendarSection`），每個區塊自己呼叫 `queries/company-history.ts` 的 query（`useMonthlyRevenue`、`useQuarterlyResults`、`useDividendHistory`、`useCompanyCalendar`、`usePeRiver`，各一個 Yahoo 請求，直接用 core 的 `data/sources/yahoo/fundamentals`，理由同籌碼：各區塊各自出現、錯誤保留原本的 `SourceError`）。這些 query 不放在 `queries/fundamentals.ts`：自選清單會 import 那個檔，放在一起會把 Yahoo 公司歷史的解析器打進 popup 的首次載入 chunk（約多 1.6 KB gzip，仍在預算內，`check:bundle` 擋不到，所以靠這條規則；確認方式是在 `.output/chrome-mv3/chunks/` 找 `dividendsByYear`，只應出現在 core 解析器自己的 `fundamentals-*.js`）。
  - 公司資料（`queries/company-profile.ts` 的 `useCompanyProfile`）是例外：報價統計（詳情頁本身的 chunk）也要用它的股數，所以 core 的解析器在 `queryFn` 裡動態 import，解析器因此是獨立的 `fundamentals-*.js`，〔公司〕與報價誰先用到誰載入。key、`staleTime` 與「只限台股」的判斷放在不 import 任何來源的 `queries/company-keys.ts`，兩個 query 檔共用（`company-history.ts` 照舊 re-export `companyKeys`）。ETF 的資料卡與持有個股的 ETF 是 `company-history.ts` 的 `useEtfProfile`、`useEtfHolders`（core `data/sources/yahoo/etf`），只在 `FundamentalsZone` 的 chunk 裡。
  - ETF〔概況〕〔成分〕、〔公司〕的公司資料與持有的 ETF 的顯示規則在 `fundamentals/etf-format.ts`（有單元測試）：投信簡稱、配息頻率、報酬列的上色（`returnRows`）、權重長條（`weightRows`，寬度是占整個基金的比例）、整欄同單位的規模（`formatYiColumn`）、持有 ETF 的資料日（`holdersDate`）、主要業務的分段（`businessParagraphs`）、網址（`websiteHref`，只接受 http(s)）。
  - 從基本分頁打開另一檔（ETF 的前十大持股、持有這檔的 ETF）經 `FundamentalsZone` → `UpperZone` → `InstrumentDetail` 的 `openInstrument` 事件交給 `App.vue`，推入新的詳情頁（同 `openGroup`）。
  - 個股的〔股利〕與 ETF 的〔配息〕是同一個子分頁 id（`dividends`），在 `layout.ts` 各登記一筆、標籤不同；同一類型裡子分頁 id 不重複（測試會擋）。
  - 顯示用的規則是 `fundamentals/fundamentals-format.ts` 的純函式（有單元測試）：成長率的格式與上色方向（`formatGrowth`、`growthTrend`，方向依顯示的數字，0.0% 不上色）、整張表的金額單位（`moneyUnit`）、跨虧損的 EPS 變化與方向（`epsChange`、`quarterRows`，回傳 `{ text, trend }`）、今年累計（`yearToDate`）、下個月營收的公布期限（`nextRevenue`）、填息進度與填息欄（`fillInProgress`、`fillPercent`、`fillLabel`，進度本身用 core 的 `compute/dividends` 的 `fillProgress`）、行事曆的停券合併（`foldCalendar`）、河流與長條的幾何（`riverGeometry`、`riverLabels`、`barGeometry`）。
  - 區塊的載入、失敗、沒有資料沿用籌碼的 `chips/ChipsState.vue`，標題列用 `chips/PostCloseHeading.vue`，格線用 `chips/grid.ts`。
- **明細與分價**（台股個股與 ETF；上排「明細」`TradeSnapshotsPanel.vue`、下排「分價」`VolumeProfileSection.vue`，兩者各自是延遲載入的 chunk）：資料是 `queries/trade-detail.ts`，直接用 core 的 `data/sources/yahoo/trade-detail`（理由同籌碼：各分頁只抓自己的部分、錯誤保留原本的 `SourceError`；`services/trade-detail` 一次抓兩個期間、又是給 MCP 一頁頁往回抓的）。
  - `useVolumeProfile(id, period)`：當日或近一季一個 query（`['volume-profile', id, period]`）。
  - `useTradeSnapshots(id)`：最新一頁是輪詢的 query（`['trade-snapshots', id]`）；往回載入的頁不進快取，由 composable 保存「已載入的一串」（`SnapshotRun`）：offset 從最新一列算起、盤中會位移，快取的頁之後就不是同一批列。接法是純函式（有單元測試）：`withLatest` 在新的第一頁和既有的列重疊時併入（同一列以新抓的為準：最新一列在 5 秒結束前就出現、之後會被改寫，data-sources §15）、完全比既有的新（面板被藏起來時進來超過一頁、或換日）時從新的一頁重來，免得中間留洞；`olderOffset` 是已載入的列數（之後新增的列只會讓較舊的頁和既有的重疊，被 `mergeSnapshots` 去重，不會跳過）；`withOlder` 接上較舊的頁，`nextOffset` 為 `null` 時到這天的第一列。換商品時取消進行中的請求、清掉已載入的列；較舊的頁回來時，若這串已經從新的一頁重來，就丟掉那頁。分價與明細的漲跌色、漲跌停標記只在資料所屬的交易日和報價的交易日相同時才用報價的參考價與漲跌停價（`quoteOfDay`）。
  - 顯示用的規則在 `features/instrument-detail/trade-detail-format.ts`（有單元測試）：參考線在價位梯上的位置（`ladderLine`：穿過含那個價格的列、兩列的交界或梯子的上下緣）、漲跌停以報價的 `limitUp`／`limitDown` 判斷（上游的旗標不可信，data-sources §15）、資料不是今天時的日期（`otherDay`）、分價每列的顏色、長條、占比與現價所在的那一列（`profileRows`）、現價上下的量（`aroundNote`，用 core 的 `summarizeVolumeProfile`）。
- **籌碼分頁**：程式在 `features/instrument-detail/chips/`。台股個股與 ETF 是該檔的籌碼，加權指數與台指期近月是大盤的籌碼，櫃買指數是上櫃法人金額；哪類有、有哪些子分頁寫在 `layout.ts`。
  - `chips/ChipsZone.vue` 把子分頁 id 對應到區塊；子分頁列由 `UpperZone.vue` 畫。只掛載選中的子分頁，所以只有它的 query 會啟動。半區與放大顯示同樣的內容（使用者 2026-12-09），區塊不分精簡版。
  - 每個區塊是一個元件（`Stock*Section.vue`、`FuturesSection.vue`、`Options*Section.vue`…），自己呼叫自己的 query；共用的格線、小標題與展開列的 class 在 `grid.ts`，載入、失敗、沒有資料三種狀態用 `ChipsState.vue`。新增區塊時沿用這個結構，掛到對應的子分頁。
  - 資料各自走 `queries/` 的獨立 query，不呼叫 core 的 `services/stock-chips`、`services/market-overview`、`services/derivatives` 的組合函式：擴充功能要讓每個區塊各自出現、各自快取；services 把失敗收成字串（`Part`），區塊的 `ErrorState` 需要原本的 `SourceError` 才能說出是哪個來源出錯；大盤快照裡的即時報價頁面已經在輪詢（ADR 0013 允許使用端直接用 `data/`）。例外是 `services/derivatives` 的 `fetchOptionsStructure`：它只負責「往回找最近一個有資料的交易日」，錯誤會原樣拋出，所以直接用。衍生數字（集中度、分點排行、期貨分位）一律用 core 的 `compute/`，擴充功能只做組合與顯示用的切片（`queries/chips.ts` 的 `brokersView`、`brokerRanking`，`queries/market-chips.ts` 的 `futuresPositioningView`、`optionsPositioningView`、`expiryLabel`，都有單元測試）。
  - **往回載入的歷史**（vision.md「資料的深度」）：先給第一段，使用者按「載入更早」再一段一段往回，直到來源起點；不在某個天數封死。
    - 每一期（或每一段）是一個 query，用 `useQueries` 依「要顯示幾期」算出的錨點清單建立，所以資料邊到邊出現，切換期間或離開分頁時，排在限流器裡還沒送出的請求會被取消。範例：`queries/institutional-history.ts`（大盤法人，一期一個請求）、`queries/market-chips.ts` 的 `usePutCallHistory`（Put/Call 比，60 天一頁，頁界由日期固定，只有最新一頁會重抓）。
    - 底部的載入列、進度與起點說明統一用 `chips/HistoryFooter.vue`。
    - **集保子分頁的歷史**（`queries/holder-history.ts`）：「大戶與持股比例」是 Yahoo 一頁兩年（`useMajorHolderHistory`，頁界和 core 的 `fetchMajorHolderHistory` 一樣切，所以不必等前一頁），只接已載入的連續頁，中間有一頁失敗就不往後接，免得兩年的洞看起來像連續的歷史。「完整分級歷史」是集保查詢頁一週一個 query（`useDistributionHistory`，每週用 core 的 `fetchDistributionWeek`）：
      - 週別由 core 的 `distributionCandidates` 決定（清單內沒有營業日的週不查）；最新一週如果就是 CSV 那一週，直接用 `useStockHolders` 的資料，不發請求。
      - 各週一次只查一週（`oneWeekAtATime`），由新到舊。session 只排單一請求，不這樣做的話，舊週的週五會排在新週的週四前面，起點要等所有排隊的週都問完才看得出來。
      - 跨頁面（popup 與側欄共用瀏覽器的集保 cookie，一邊的請求會用掉另一邊的 token）用 Web Lock 輪流：`platform/exclusive.ts` 的 `takeTurn`；換手時（上一個持有者是別的頁面）先 `reset()` 自己的 session。
      - 起點的判定與確認都用 core 的同一份規則：`distributionEndAt` 找到起點後，先停止往後查（排隊中的請求被取消），再用 `recheckEmptyWeeks` 確認；重查查到的週直接寫回那一週的 query（不論畫面是不是還在這檔）。確認被中斷（換股票、關分頁）時，那段空週的 query 標成過期，下次顯示時重查，因為它們可能是失效 session 的回答；確認本身失敗時不當成起點，底部改成「無法確認是否已到集保的起點 · 重試」。擴充功能不另寫規則（`distribution-history.test.ts` 用假的 session 跑真的 core）。
      - 使用者按下載入時先記下「這檔要求過」（`tdcc-weeks-storage` 的 `markRequested`，在 `permissions.request` 之前、不 await），所以在 popup 裡授權、popup 因失焦關閉後，下次打開直接載入；拒絕時清掉。
      - 整個頁面只有一個 `TdccQuerySession`（模組層級，第一次查時才建立）。
    - **選用權限**（[ADR 0014](../decisions/0014-optional-host-permissions.md)）：瀏覽器 API 在 `platform/permissions.ts`（`hasHostAccess`、`requestHostAccess`、`onPermissionsChanged`）。`useTdccAccess` 把「有沒有權限」做成一個 query，任何頁面授予或撤銷時（`permissions.onAdded`／`onRemoved`）都會重查；`request()` 一定要在點擊的處理函式裡、任何 `await` 之前呼叫。每個請求前 queryFn 都再用 `permissions.contains` 檢查一次，沒有權限時丟 `TdccAccessError`，畫面回到說明與授權按鈕。
  - 載入與快取見 performance.md「籌碼分頁」「大型資料」。
- **盤中衍生數字**：外盤比、昨量、今/昨量用 core `compute/quote-metrics.ts` 的 `intradayFigures`；市值、週轉率用同檔的 `marketValue`、`turnoverRate`（`quote-rows.ts` 組進報價統計，股數由 `QuoteBlock` 傳入），自選的盤中欄位與詳情頁的報價統計共用，所以兩邊對「什麼時候不顯示、為什麼」說法一致。期貨在日盤以外，今量只有夜盤、昨量是最近的日盤，所以不給今/昨量；判斷依 core 的 `latestFuturesSession`，會傳入休市日。擴充功能每分鐘用 `useNow` 重算一次時間。52 週高低（`week52Range`）、期貨價差的配對（`domain/futures.ts`）也在 core，擴充功能只組裝。
- **美股延長時段**（[ADR 0016](../decisions/0016-us-extended-hours.md)）：只有顯示它的畫面選用 `useQuotes(ids, { extended: true })`，目前是自選清單（`WatchlistPanel.vue`）、置頂區（`PinnedStrip.vue`）、詳情頁（`InstrumentDetail.vue`）與提醒編輯頁（`AlertEditor.vue`，選了「含盤前、盤後與夜間」時預覽用 `extendedSessionQuote` 判斷）；提醒總覽、排行沒有選用，不會為它們查 Nasdaq。每個畫面的 id 組合是各自的 query，所以同時開著時 Nasdaq 會各自請求（每 30 秒；Nasdaq 一次最多 20 檔，超過的群組會分成幾個請求），可接受。顯示用的文字（時段、價格、相對正規收盤的漲跌幅、台北時間的成交時間、hover 說明）統一由 `ui/extended-hours.ts` 的 `extendedView` 產生（有單元測試）。詳情頁標題有延長時段成交時，副標的市場狀態用 `useMarketPhases()` 的 `phaseOf(id, { extended: true })`（「盤前／盤後／夜間」）；自選列改由成交所屬的時段取代市場狀態；其餘照舊只看正規時段。授權入口是 `features/watchlist/ExtendedHoursPrompt.vue`（群組分頁列下方、清單上方，可「不再提示」，存在 `ui.nasdaqPromptDismissed`）與設定頁的 `features/settings/ExtendedHoursSection.vue`；`useNasdaqAccess().request()` 和 TDCC 一樣要在 click 裡、任何 `await` 之前呼叫。版面與文案規則見 DESIGN.md「美股延長時段」。
- **注意股、處置股**（含注意累計）：資料是 `queries/trading-notices.ts` 的 `useTradingFlags(ids)`（畫面上有台股證券才抓，見 performance.md）。每個顯示標籤的畫面各呼叫一次，傳自己畫面上的代號：自選清單（`WatchlistPanel.vue`，傳給 `WatchlistTable.vue` 的 `flags`）、詳情頁（`InstrumentDetail.vue`）、置頂區（`PinnedStrip.vue`）、市場清單（`features/market/QuoteRows.vue` 自己呼叫，所以排行、類股與分組的成分股都有）、搜尋結果（`InstrumentSearch.vue`）。query key 只有日期與時段、不含代號，所以不論幾個畫面開著都只抓一份。顯示用的文字（標籤、優先序、事實行、hover、名單沒取到的說明）統一由 `features/watchlist/trading-flags.ts` 的 `flagsView`、`unknownMarkets`、`unknownNote` 產生（有單元測試；放在 features 而不是 `ui/`，因為它讀 core `compute/` 的型別，`ui/` 不能）。標籤元件是 `ui/flag-tag/FlagTag.vue`，只收 `{ kind, text }`。詳情頁的標籤放在 `PageHeader` 的 `marks` slot（名稱後面，名稱截斷、標籤不截斷）。版面與文案見 DESIGN.md「注意股、處置股」。
  - 窄格子裡標籤讓位：`trading-flags.ts` 的 `leadAndTagWidth`（代號或短名稱加標籤的估計寬度）與 `tagRoomFor`（換成 `TAG_ROOMS` 的一階，4rem 到 9rem、每階半個 rem）有單元測試；`QuoteRows`、`WatchlistTable`、`PinnedStrip` 各有一張把每一階對應到容器查詢 class 的表（Tailwind 要看到完整字串，所以不能組字串）。`not-sr-only` 會把 padding 歸零、把 white-space 改回 normal，所以 sr-only 的切換套在包住 `FlagTag`（或狀態文字）的外層，裡面再保持不換行。置頂格是 `@container/tile`，所以置頂區改成具名的 `@container/strip`，格子裡的 `@[36rem]` 寫成 `/strip`。
  - 注意累計名單可以單獨失敗（core 的 `warningLists`），`useTradingFlags` 的 `warningsUnavailable` 列出這些市場，`unknownNote(markets, warningMarkets)` 產生說明。
  - `QuoteRows.vue` 的表格是具名容器 `@container/list`，名稱儲存格是 `@container/name`：一個元素裡有兩層容器時，沒有名字的 `@[22rem]:` 會量到最近的那一層，所以表格層的門檻一律寫 `/list`。
  - 某個市場的名單失敗（`unavailable` 非空）時，hook 5 分鐘後重抓，持久化的失敗結果也當成過期；`isError` 只在沒有任何舊資料可顯示時為真（重抓失敗時 TanStack 保留舊資料，畫面照舊顯示標籤）。core 的抓取與解析在 `queryFn` 裡動態載入，不進首屏 chunk。
- **類股的分組**（概念、集團、電子產業，core `domain/stock-groups.ts`）：`SectorsPanel.vue` 只畫分類列，再依選擇掛載 `SectorIndexList.vue`（類股指數）或 `StockGroupList.vue`（分組名稱），所以沒選到的那一類不建立 query。分組的頁面是 `app/navigation.ts` 的 `{ kind: 'group', group }`，交接讀回時只檢查類別與名稱的形狀，不比對清單：比對要把 201 個名稱打進首次載入的 chunk（約 1.7 KB gzip）；名稱已不在 Yahoo 的，打開後是「沒有列出成分股」的說明。資料在 `queries/sectors.ts`：`useGroupConstituents`（`['group-constituents', kind, name]`）、`useTopConcepts`（`['top-concepts']`）。顯示用的規則在 `features/market/group-view.ts`（有單元測試）：分類列的選擇（`sectorViewOf`，類別存在 `ui.sectorKind`，市場沿用排行共用的 `ui.twMarket`）、名稱的篩選與筆畫排序（`groupList`）、最近看過（`rememberGroup`、`recentOf`，存在 `ui.recentGroups`）、成分股的列（`constituentRows`：漲跌停用 core 的 `limitState`，和 `groupBreadth` 同一條規則）。整組漲跌用 core 的 `compute/group-breadth.ts`，類股與分組的成分股頁、自選群組共用 `GroupBreadthStrip.vue`。
  - **強弱排行**：概念的排行是 `ConceptRanking.vue`（`queries/concept-ranking.ts` 的 `useConceptRanking`，key `['concept-ranking', 1]`，持久化；`staleTime` 由 `conceptRankingStaleMs` 依時段決定），族群是延遲載入的 `CmoneyGroupsPanel.vue`（`queries/cmoney-groups.ts` 的 `useCmoneyGroups`：先查選用權限，`CmoneyAccessGate.vue` 請使用者授權；解析後的頁面存在 `platform/user-data/cmoney-groups-storage.ts`，何時重抓由 `cmoneyRefetchDue` 決定），兩者共用 `GroupRankList.vue`。排序、名次、缺口與日期標示是 `rank-view.ts` 的純函式，時段判斷是 `queries/session-dates.ts`（`lastClosedSession`、`settledAt`），都有單元測試。族群的成分股頁是 `app/navigation.ts` 的 `{ kind: 'cmoney-group', id, name }`（id 須是 `C` 加數字），成分代號用 `useCmoneyMembers` 經本機證券清單對應上市、上櫃。
  - **分組的名稱不進首次載入**：`group-view.ts` import 了 core 的 `STOCK_GROUP_NAMES`（201 個名稱，約 1.9 KB gzip），所以首頁與搜尋框只能 import 不帶名稱的 `group-summary.ts`（`GROUP_NOUN`、`breadthParts`、平均與中位數的 hover）。搜尋在框聚焦時才動態 import `@tickside/core/domain/stock-groups`（`InstrumentSearch.vue`；不等第一個字：名稱晚到時分組會插到已反白的列上面，Enter 會打開別的東西），比對與排列是 `features/search/search-rows.ts` 的純函式（`matchGroups`、`searchRows`，有單元測試，名稱由呼叫端傳入）。reka 的 Combobox 只在清單從空變成有列時反白第一列，所以第一列換了（目錄在分組之後才到、美股代號在 debounce 之後才到）時，`InstrumentSearch.vue` 用 `ComboboxRoot` 的 `highlightFirstItem` 重新反白第一列，否則 Enter 會打開已經不在第一列的東西（`InstrumentSearch.test.ts` 掛真的 reka 重現這個順序）。確認方式：`.output/chrome-mv3/chunks/` 裡含「蘋果200大供應商」的只應是 `stock-groups-*.js`，`mount-*.js` 只能在預載清單裡提到它。
  - **自選群組的整組漲跌**（`features/watchlist/WatchlistBreadth.vue`，延遲載入的 chunk）：`group-strength.ts` 的 `watchlistBreadth`（有單元測試）只算台股的股票、ETF 與 TDR（`isTaiwanStockOrEtf`，不含權證），3 檔有報價才有，用 `WatchlistPanel` 已有的報價，不另發請求。
  - **詳情頁的所屬概念**（基本〔公司〕的 `fundamentals/ConceptsSection.vue`）：`queries/sectors.ts` 的 `useConceptsOf`，直接用 core 的 `fetchYahooConceptsOf`；點概念經 `FundamentalsZone` → `UpperZone` → `InstrumentDetail` 的 `openGroup` 事件交給 `App.vue` 推入分組頁（同提醒的 `editAlert` 一路往上送的寫法）。
- **五檔的漲跌停價**：`OrderBook.vue` 依 `instrument-detail/order-book.ts` 的 `levelLimit`（有單元測試）反白漲停價、跌停價那一檔，「市價」不標；props 的 `quote` 要帶 `limitUp`／`limitDown`（整股的報價或盤中零股的五檔，兩者的漲跌停價相同）。不 import `trade-detail-format.ts` 的 `limitOf`：那個模組在明細、分價的延遲 chunk 裡，五檔一 import 就會把它拉進下半區的 chunk。
- **自選清單的變更**一律經過 `features/watchlist/actions.ts`（`attempt`、`addToGroup`、`removeFromGroup`、`deleteGroupWithUndo`）。這些函式負責把限制錯誤（`WatchlistError`）轉成警告 toast，並提供復原；搜尋、詳情頁、市場清單、群組管理都用它們，回饋才會一致。
- **群組管理**（`features/watchlist/`）：三個推進頁 `GroupsPage`（群組清單）、`GroupItemsPage`（一個群組的商品）、`GroupImportPage`（貼上代號），各是延遲載入的 chunk（`features/watchlist/index.ts`），頁面是 `app/navigation.ts` 的 `groups`、`group-items`、`group-import`（後兩個帶 `groupId`，交接讀回時只檢查形狀，已刪除的群組打開後說明找不到）。
  - 規則是 `group-items.ts` 的純函式（有單元測試）：選取（`toggleOne`、Shift 連選的 `selectRange`、`extendTo`、`pruneSelection`、作用對象 `targetsOf`）、多列的一格移動（`nudge`）、重新排列（`sortedOrder`，名稱依筆畫、市場是穩定排序）、移出後的焦點（`focusAfterRemoval`）、代號文字（`codesText`，可以貼回 `resolveCodeList`）、貼上的預覽（`importPreview`、`exactUsMatch`）、拖曳時邊緣捲動的速度（`edgeScrollSpeed`）。
  - 批次變更經過 `batch-actions.ts`（不放進 `actions.ts`，那個檔在首頁的 chunk）：每個函式呼叫 store 的批次方法（`moveManyToTop`、`removeMany`、`transferMany`…），限制轉成警告 toast，並附「復原」。重排的復原一律是記下原本的 `items` 再 `reorder`；移出的復原是 `addMany` 加 `reorder`；複製、移到其他群組的復原只拿掉目標群組原本沒有的那幾檔。有單元測試（真的 store、fake storage）。
  - 頁面不取報價：名稱用 `queries/known-names.ts` 的 `useKnownNames`（讀一次已持久化的報價快取，再用證券清單補台股；只有證券清單會發請求）。貼上代號的美股查詢是 `queries/directory.ts` 的 `useUsTickers`（每個代號一個 query，和搜尋共用 `['search', 'us', 代號]` 的快取）。
  - 焦點：清單是 roving tabindex（只有一列可以 Tab 到）。Vue 移動 DOM 節點時 Chrome 會讓焦點掉到 body，所以移動後由頁面把焦點放回去（鍵盤操作跟著那一列，滑鼠操作留在原位）；`GroupItemsPage.test.ts` 在 happy-dom 裡模擬這個 blur，否則測試量不到。
- **帳務**（[ADR 0020](../decisions/0020-holdings.md)，`features/holdings/`）：底部第四個區塊 `HoldingsPanel.vue`（id 仍是 `holdings`），裡面用 reka Tabs 分〔庫存〕`PositionsView.vue` 與〔已實現〕`RealizedView.vue`（獨立 chunk），哪一頁記在 UI 狀態的 `holdingsPage`、已實現的期間記在 `realizedPeriod`（格式由 `realized-period.ts` 讀寫，讀不懂的值回到今年）；加上三個推進頁 `HoldingPage`（單檔）、`TradeEditor`（記一筆、編輯）、`HoldingsSettingsPage`（手續費與現金股利），全部是延遲載入的 chunk（`features/holdings/index.ts`）。頁面是 `app/navigation.ts` 的 `holding`（`id`）、`trade-editor`（可帶 `id`、`index`、`side`；`index` 沒有 `id` 時丟掉）、`holdings-settings`。交易頁和提醒編輯頁一樣收起頂部搜尋列。
  - 資料：使用者的紀錄是 `stores/holdings.ts` 的 `useHoldings()`（第一次用到才讀 sync），報價是 `useQuotes`，除權息是 `queries/company-history.ts` 的 `useDividendHistory`（單檔頁、交易頁）與 `useDividendHistories`（清單，一檔一個 query，和單檔用同一個 key）。features 不 import 任何來源；計算一律用 core 的 `compute/positions.ts` 與 `domain/tw-trading-costs.ts`。
  - **口徑和背景的持有報酬提醒一致**（`compute/alert-metrics.ts` 的 `holdingReturn`）：股利資料還沒到（`pending`，骨架）或沒取到（`unavailable`，警示加重試）時不算數字；交易紀錄對不上（賣出多於持有，`mismatch`）時也不算，並寫出是哪一筆。報價不是今天的（休市日）時，「今日損益」改成那個交易日的損益，標題寫出日期（`dayLabel`）；沒有時間的報價（`time` 是 0）當成今天。合計列的今日損益只加報價是同一天（各檔最新的那一天）的部位（`inDayTotal`），其他檔數放在 `dayOther`，清單的今日欄寫「—」。
  - **和背景不一致的一處**：報價今天還沒有成交（`price` 是 `null`）時，畫面用昨收估值、照樣顯示未實現與報酬率；背景的 `holdingReturn` 這時回傳 `null`，停損停利提醒不判斷，要等第一筆成交。畫面上看起來已經跌破門檻、提醒卻還沒響，是這個原因。
  - 顯示規則是 `holdings-view.ts` 的純函式（有單元測試）：每一檔的列（`positionRow`）、持有中與已結清的排序與權重（`openRows`、`closedRows`）、總計與今年已實現、股利（`portfolioTotals`，還在載入或缺資料的檔數分開算）、要抓哪些檔的除權息（`payoutsNeeded`：持有中的、去年以來有交易的，已結清清單展開時才加上其他已結清的）、張與股的文字（`sharesText`）、損益兩平價與停損停利的價格（`priceForReturn`，用真的手續費、證交稅函式二分搜尋，再對齊 core 的升降單位：兩平與停利往上取第一個報酬達標的價位，停損往下取第一個虧損達標的價位，對齊後再驗一次，被手續費的取整推到另一邊就再挪一格）、現金股利的收入與攤低成本（`dividendSums`，和 `yearTotals` 同一個口徑）。
  - 交易表單的規則是 `trade-form.ts`（有單元測試）：張與股換成股數（`sharesFrom`）、手續費與證交稅的預設（`defaultFee`、`defaultTax`，依交易日期的稅率）、賣出的手續費用 core 的 `sellCommission`（整股、零股分開下單，各有最低，和未實現估的一樣）、當天的買進（不含期初部位）扣掉當天較早的賣出之後還夠這筆賣出，才預設當沖（`defaultDayTrade`；同一天的交易依記錄的先後，新的一筆排在最後）、折數欄位（`discountFrom` 把 2.8 讀成 0.28）、存下的交易（`tradeOf`）。手續費、證交稅欄位是 `null` 時跟著預設走，使用者一改就固定成他打的數字（對帳單），可以「改回預設」；換類型時只重設會因類型改變的那一欄（用 `setKind`，不用 watcher：從存下的賣出填表時也會改類型，不能蓋掉存下的金額）。新交易的價格先帶入現價，並記住是帶入的（`filledPrice`）：切到期初部位（那一欄是每股成本）或換商品時，帶入的價格會清掉，再依新的商品、類型重新帶入；使用者打的價格不動。「目前持有」與「全部賣出」用 `today` 重播，還沒除權的配股不算（2881 先除息、後除權的情形）。
  - 寫入的規則都在 store（`HoldingsError` 的訊息直接顯示）。交易頁在除權息資料到之前停用「記下」；資料沒取到時用 `[]` 送出，這只會讓「賣出配股」被誤擋（訊息會說明），不會讓錯的紀錄寫進去。編輯時記下打開時的那一筆，存檔前比對，被其他電腦改過就不覆蓋。
  - 刪除與復原在 `holding-actions.ts`（有單元測試，真的 store）：刪除一筆的復原是把整檔放回原樣（同一天的交易保持原本的先後），而且只在那之後沒有其他變動時才做；刪除整檔的復原用 store 的 `restore`，之後又有新紀錄時 store 會拒絕，以警告 toast 顯示。刪除整檔之前，單檔頁先就地確認（見上方「破壞性動作」的例外）。
  - 停損停利（`StopAlertsSection.vue`、`stop-alerts.ts`）是一般的提醒：一個按鈕建立「持有報酬 ≥」「持有虧損 ≥」兩個（各自通知一次），列出這一檔的持有報酬提醒並寫出依目前成本約在什麼價格，點一列進提醒編輯頁。停利或停損看條件的 `op`（`stopKindOf`），不看門檻的正負號。兩個提醒逐筆建立（`addStops`）：第二個被 store 拒絕時第一個已經存在，toast 寫出哪個建立、哪個沒有與原因（`stopsMessage`），只清空建好的欄位。部位沒有數字時，沒有表單的原因由 `stopsUnavailableReason` 依列的狀態寫出。
  - `useDividendHistories` 用 `useQueries` 的 `combine` 把結果和 id 配對：`combine` 和它的結果來自同一份 queries，id 清單變了、queries 還沒跟上的那一刻，不會把一檔的配息配給另一檔；重試依 query key，不依清單位置。

## 樣式與設計 token

- **視覺規範與 token 目錄的唯一來源是 [DESIGN.md](../../DESIGN.md)**：色彩、字級、間距、圓角、元件樣式與各項規則都在那裡。本節只記錄程式上的慣例。
- Tailwind CSS 4，入口是 `src/styles/main.css`；token 先在 `:root`／`.dark` 定義，再由 `@theme inline` 對應成 Tailwind 類別，例如 `--up` 對應 `text-up`、`bg-up`。
- **只用語意 token**，不用調色盤原色（例如不要寫 `bg-red-500`）。現有 token 不夠時，先在 `main.css` 新增，並更新 DESIGN.md 的 Token 目錄，再使用。
- `.dark`（深色）與 `data-trend="green-up"`（綠漲紅跌）**只能設在 `<html>` 上**，因為衍生色是在根元素上計算的。深色目前跟隨系統設定（`app/mount.ts` 的 `applySystemTheme`），之後改由使用者設定控制。
- **圖表顏色**：lightweight-charts 畫在 canvas 上，不吃 Tailwind class，也不一定能解析 oklch 與 `color-mix`。一律用 `ui/chart/colors.ts` 的 `resolveColor` 把 token 轉成 rgba，主題切換時重新套用。
- 根字級維持瀏覽器的 16 px（rem 間距是 4 px 格線），內文 13 px 設在 `body`；全域使用等寬數字（`tabular-nums`）。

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
  - 範例：`PinnedStrip.vue` 依格數與容器寬度決定欄數（三格以下從 21rem 起一列；四格要 24rem 以上才一列，popup 扣掉 Windows 常駐捲軸仍符合；五、六格兩列三格；36rem 以上一列放完），36rem 以上多顯示漲跌點數。自選清單在 22rem 以下隱藏走勢欄（`columns.ts` 的 `width`）。
- **捲動**：只有 `main` 捲動，搜尋列與 footer 固定（詳情頁例外：整頁不捲，兩區各自捲動）。
- **捲動區**：捲動的容器一律用 `scroll-y`（`styles/main.css` 的 utility：`position: relative` 加 `overflow-y: auto`），不直接寫 `overflow-y-auto`。
  - 原因：絕對定位的子孫（`sr-only` 的讀屏文字、長條、角標）以最近的「有定位的祖先」為包含區塊。捲動容器自己沒有定位時，它們會跳過容器的裁切，掛到更外層，把外層或整份文件撐高，面板就出現第二條、外層的捲軸。
  - 這個問題出現過不只一次：詳情頁的區塊（`85fb7a8`）、自選與成分股清單的儲存格（`QuoteRows`、`WatchlistTable` 的 `relative`）各自局部修過；`main` 一直沒有定位，直到類股的強弱排行（2026-12-14）才在 `main` 修掉。現在由 `scroll-y` 統一保證，各元件不必再在儲存格上補 `relative`。
  - `pnpm smoke` 檢查兩件事：每個截圖的頁面整份文件都不溢出；在 `main` 底部塞一個 `sr-only` 也不會撐高文件（不依賴頁面上剛好有哪種清單）。拿掉 `scroll-y` 的 `position: relative` 時這項會失敗（2026-12-14 驗證）。
- **推進頁的標題列黏在頂端**：`PageHeader` 是 `sticky top-0`，並把自己的高度寫成捲動區上的 `--page-header-height`（`ui/page/header-offset.ts`，跟著換行與尺寸更新，頁面離開時清掉，只清自己寫的）。頁內會黏住的清單表頭用 `top-[var(--page-header-height,0px)]`，黏在標題列下方；`main` 的 `scroll-pt-[var(--page-header-height,0px)]` 讓鍵盤移到的列不會被標題列蓋住。沒有標題列的區塊（自選、類股清單）變數不存在，表頭照舊黏在 0。新的黏性表頭也要用這個 `top`。`pnpm smoke` 的 `sector-scrolled` 捲到底檢查標題列與表頭都還在、上下相接。
- **截圖檢查**：`pnpm smoke` 會截 popup（400 × 560）與 side panel 的 380、320、640 三種寬度。帳務的畫面（〔庫存〕、〔已實現〕含展開、全部與自訂、單檔、交易頁）用寫進 sync 的假紀錄截圖（400、320，區塊另有 640），並檢查單檔頁的數字、兩頁的合計列與各列的數字沒有被截斷。

## 元件測試

- 純邏輯優先抽到 `domain/` 或 `queries/`，用單元測試。
- 真的需要測元件時，在檔案開頭加 `// @vitest-environment happy-dom`，搭配 `@vue/test-utils`（`vitest.config.ts` 掛了 `@vitejs/plugin-vue`）。會打網路的 `queries/` 用 `vi.mock` 換成固定資料，storage 用 WXT 的 fake browser。範例：`features/alerts/AlertEditor.test.ts`。
- **`type="number"` 的輸入框不要用 `v-model` 綁字串**：Vue 會自動轉成 number（空白時是 `''`），之後當字串處理就會出錯。用 `:value` 加 `@input` 自己綁（2026-12-04 的提醒編輯頁 bug）。
- 視覺檢查以 `pnpm smoke` 的截圖為準。
