# 效能

popup 每次點開都會重新建立整個頁面。這和一般網頁不同，**冷啟動速度就是使用者體感**。本文列出預算、規則與量測方式。

## 預算

| 項目 | 預算 | 現況（2026-12-03） | 如何檢查 |
|---|---|---|---|
| popup / side panel 首次載入的 JS + CSS（gzip） | ≤ 150 KB（防呆門檻） | 86.1 KB（2026-12-04） | `pnpm check:bundle`，已包含在 `verify` |
| 開啟到 networkidle（headless、本機） | 觀察值，尚未設門檻 | 約 700 ms，含一次台股報價請求 | `pnpm smoke` 的輸出 |
| 首次載入 bundle 的組成 | — | Vue 執行時期、TanStack Query、tailwind-merge、reka-ui（基礎元件）最大 | `pnpm analyze`，報告在 `.output/analyze.html` |

- 超過預算時，優先把新程式碼改成延遲載入。
- 真的要調高預算，要在本表寫下理由。
- **2026-12-04 使用者裁決**：首次載入不必卡在一個緊的上限，實際使用沒有感到卡頓，重點是持續延遲載入。所以門檻從 90 KB 放寬到 150 KB，改為**防呆用途**：用來攔下誤把大型套件（例如圖表庫，約 55 KB）打進首頁 chunk 的情況，而不是逐 KB 斤斤計較的目標。

## 按需取得、按需計算

產品原則是：**沒有使用的功能，不產生任何執行成本**（見 [vision.md](../vision.md)「設計原則」）。

- **不抓資料**：功能或欄位沒有啟用時，對應的 query 不啟動（`enabled: false`，或根本不呼叫 `useXxx()`）。
- **不計算**：衍生計算只對畫面上看得到的列、啟用的欄位與指標執行。
- **不載入程式碼**：進階功能用延遲載入的 chunk。
- 自選清單的「欄位登錄表」與「指標登錄表」會把這三點變成結構上的保證，見 [overview.md](overview.md)「按需取得、按需計算」。
- **全市場計算**（例如「站上均線的個股比例」）需要約 1,800 檔的歷史資料：
  - Yahoo 每次可批次查 50 檔，約需 36 個請求。
  - 只在使用者啟用該功能時，於背景每日跑一次，結果快取起來。

## 首次載入

- **首屏以外的東西一律延遲載入。** 用 `defineAsyncComponent` 或動態 `import()`，例如：
  - 個股詳情頁
  - K 線圖：lightweight-charts v5 本身約 55 KB gzip，一定要延遲載入（在詳情頁的 `IntradayPanel`、`TechnicalPanel` chunk 裡，標題與下半區會先出現）
  - 設定頁
- 擴充功能的延遲載入 chunk 是從本機讀取，沒有網路成本，主要成本是解析與執行。
- **先顯示快取。** popup 開啟時立即顯示上次的資料，再由正常輪詢更新（`queries/persistence.ts`）。
  - 還原的資料不會經過 `queryFn`。持久化的 query 改了資料形狀時，query key 也要跟著改（例如加上版本號，`['directory', 'tw', 2]`），否則舊形狀會直接進到 `select` 和元件。
  - 哪些 query 會保存，由 key 的第一段決定：`quotes`、`candles`、`extras`（自選的盤中統計）最多 24 小時，`directory`、`technical`、`company`（基本分頁的公司歷史）12 小時，`calendars` 7 天。新增需要保存的 query 時，加進 `PERSISTED`。
- **詳情頁的盤中統計與評價**（`queries/fundamentals.ts`）：均價、內外盤、昨量、委買委賣、漲跌家數等每 15 秒（只在盤中），同一個請求；本益比與除權息是整個市場一張表（每張 110–150 KB），只有打開「基本」分頁時才抓（`FundamentalsZone.vue`），同一個頁面 6 小時內不重抓。這兩張表**不寫入**開啟時的快照：快照每次報價更新都會整份重寫，放進去會讓寫入量加倍。
- **詳情頁的公司歷史**（基本〔評價〕的本益比河流、〔營收〕〔獲利〕〔股利〕〔配息〕〔公司〕，`queries/company-history.ts` 的 `companyKeys`，ADR 0019）：每個子分頁只抓自己的那一部分，各一個 Yahoo 請求（原始回應 5–30 KB），不輪詢，`staleTime` 12 小時。持久化（key `['company', 1, 部分, id]`，形狀改了要加版本），所以 popup 12 小時內再打開同一檔不必再發請求。快照只帶最近用過的（沒有觀察者的 query 5 分鐘後被回收），解析後每部分約 2.5–15 KB（2330 的股利 59 次發放約 15 KB，已量測 2026-12-10）。股利的 key 另帶台北日期：core 依抓取當天判斷「已公告、還沒除息」，跨日要重抓，否則除息日當天看不到填息進度。
- **排行與類股**：只有切到該區塊才抓，離開就停止（ADR 0008）。排行一次 30 名、盤中每 30 秒；法人排行一天一次（1 小時內不重抓）。類股一個請求查完同一市場的所有類股指數，盤中每 15 秒；成分股每 30 檔一個請求，盤中每 30 秒。
- **背景**：每 30 秒醒來一次；只抓「有未觸發提醒的商品」加上 badge 的三個指數，而且只限正在交易的市場。開盤前的集合競價（台股 08:30–09:00、期貨開盤前 15 分鐘，`MARKETS` 的 `preOpenAuction`）照樣抓報價給 badge，但不判斷提醒、不記樣本：那時的價格是試撮價，不是成交（2026-12-10 00632R 在 08:30 以 −9.40% 觸發跌幅提醒）。例外是選了「含盤前、盤後與夜間」的美股提醒：美股延長時段開著、而且有 Nasdaq 權限時，也抓這些美股（Yahoo 一個請求加 Nasdaq 每 20 檔一個請求，ADR 0016）；沒有權限連 Yahoo 都不抓。夜間與假日（且已經顯示過 badge）時只讀一次 storage 就結束。
  - 有 K 線條件的提醒時，另外為它的商品抓日 K 或 5 分 K：每檔每個交易日一次（每 50 檔一個請求；只在該市場可報價的時段），失敗時 10 分鐘後再試，報價暫缺時不重抓，結果存在 `storage.local` 的 `alert-history`（每檔日 K 約 7 KB）。沒有這類提醒時不讀、不抓；最後一個刪掉後清除。
  - 有籌碼條件的提醒時，每 20 分鐘（任何時段）做一次盤後檢查：每檔每種資料一個 Yahoo 請求，同一天的資料只抓一次；公布前只用一檔探測（每種資料每 20 分鐘 1 個請求），見 [plans/alerts-v2.md](../plans/alerts-v2.md)「D 的實作」。
- **詳情頁的分頁**：上下兩區各只掛載選中的分頁（ADR 0017），放大時另一區卸載，所以新聞、評價、K 線只有打開該分頁時才抓；新聞 10 分鐘內不重抓。
- **籌碼分頁**（`queries/chips.ts`、`queries/market-chips.ts`）：分頁的程式是獨立 chunk（`chips/ChipsZone.vue`），詳情頁只用 `layout.ts` 判斷要不要顯示這個分頁，不會把資料來源打進詳情頁的 chunk。分頁內再分子分頁，**只有選中的子分頁會掛載並抓資料**。切走再切回同一個分頁時用快取，不會再發請求（各 query 的 `staleTime` 不短於它的輪詢間隔；2026-12-09 實測：籌碼、新聞、基本切回時 0 個請求）。
  - 個股：法人與資券各一個 Yahoo 請求（21 個交易日，夠算 20 日合計）；集保另一個 query，見下方「大型資料」；主力是一個 Yahoo `brokerTrades` 請求（30 個交易日），集中度的分母（每日成交量）用日 K：以技術分頁同一個 query key 取（`candleKeys.list('d', [id])`，也會被持久化），一分鐘內抓過就直接用，否則抓一次；取不到時只有集中度變成「—」，分點照常顯示。
  - 大盤（加權、台指期近月）：現貨是證交所法人金額一個小請求。期貨是期交所下載端點的一年台指期法人（一個 POST，約 750 列 CSV，query 只留每天三個淨額與摘要），期現價差用頁面原本就在輪詢的報價，只多一個商品的報價請求。選擇權是三個 query：法人買賣權（一個 POST，約 54 個日曆日）、Put/Call 比（下載端點，見下方）、未平倉結構（`optDataDown` 一天約 600 KB；還沒公布時先查到只有表頭的空回應，再往前一天）。
  - 櫃買指數：櫃買法人金額一個小請求。
  - **大盤法人的歷史**（現貨子分頁與櫃買指數的「買賣超歷史」）：一期一個請求，證交所、櫃買各自每 10 秒 4 個，所以第一段只給 10 日、8 週或 12 個月（冷快取約 20–30 秒），「載入更早」每次再一段。載入時頁尾寫出進度與原因，日資料另提示「看長期改用週、月較快」。最新一日沿用上方表格那個請求的結果（`setQueryData`），不重抓；它定案時（盤中顯示的前一日）也一併存起來。
    - 每一期的 query 由 `queries/institutional-history.ts` 的 `reportQueryOptions` 建立：
      - 期間已結束時先讀 `platform/user-data/institutional-reports-storage.ts`，有就不發請求。
      - 抓到的報表經 core 的 `isFinalReport` 判定定案才存：日是今天以前；週、月要結束而且合計涵蓋到最後一個交易日，或結束超過 7 天（core 的 `isSettledPeriod`）。
      - `null`（查不到）一律不存；但期間結束超過 7 天後也視為不再改變（`staleTime` Infinity、不輪詢），所以過去年份的平日休市日、整週休市的農曆年週只在這個頁面查一次，不會每 30 分鐘重查。
      - 其餘（本期、還沒補齊的週月、最近查不到的期間）照盤後資料 30 分鐘重抓。
    - core 對已結束卻查不到的週，會用同一週的下一個工作日重查（證交所的休市表只有 2021 年以後，更早的週一假日週要靠重查）；一個這樣的週最多 5 個請求，結束超過 7 天後不再重查。
    - 儲存：`chrome.storage.local`，依市場、期間、年份分桶，鍵如 `insti-reports:twse:d:2025`；一日約 490 bytes，一年日資料約 120 KB，證交所日資料全部（2004 年起）約 2.7 MB。存入延後 1 秒合併成一次寫入，頁面隱藏（`visibilitychange`、`pagehide`）時立刻寫。不放進 `query-cache` 快照：快照每次報價更新都整份重寫。
    - popup 與側欄各自在記憶體裡持有分桶。寫入前會重新讀一次該分桶、把對方存的期間併進來再寫，所以開著的側欄不會蓋掉 popup 這段時間存的期間；只剩兩邊在同一瞬間寫同一分桶時的競爭，輸的一方那幾期下次重抓。
  - **Put/Call 比**：期交所 `dlPcRatioDown`，比 OpenAPI 新（16:30 已有當天）。頁是從 TXO 第一天（2001-12-24）起算、固定的 60 天區塊（兩個請求，30 天一個），最新一頁是最後一個區塊起點到今天（`putCallPages`）。
    - 最新一頁的 query key 另外標成 live，30 分鐘重抓；日期跨過區塊邊界時，它變成較舊的頁、換成新的 key 再完整抓一次，不會缺最後一天。較舊的頁 key 不變、不重抓。
    - 第一段：最新一頁已有 30 天以上就只抓它（1–2 個請求），否則連前一頁（約 1–3 個月、最多 3 個請求）；之後每次一頁。請求很便宜，所以不另外持久化。
    - 和未平倉結構（約 600 KB）共用期交所的限流，第一次打開可能要十幾秒；載入時骨架下方與頁尾寫出還有幾段與原因。
  - 「今天」用每分鐘更新的時鐘（`useNow`），側欄跨過午夜開著時，本週、本月與 Put/Call 的最新一頁會跟著換日。
  - 都是盤後資料：分頁開著時 30 分鐘重抓一次，`staleTime` 也是 30 分鐘；選擇權未平倉結構因為每次約 600 KB，改成 60 分鐘。都不寫入開啟時的快照，query 只保留畫面要的摘要（原始 CSV 在 queryFn 裡解析完就丟）。
  - 期交所下載端點（`www.taifex.com.tw`）是另一個主機，有自己的限流器（每 3 秒 2 個請求）；期貨與選擇權子分頁同時有兩到三個請求，可能要排隊一下。
- **詳情頁的 52 週高低**（台股個股與指數）：只在完整的報價統計看得見時（放大的「報價」，或夠高的半區）抓一次日 K（`QuoteBlock.vue` 的 `useDailyReferences`，單檔、縮減成約 25 個數字，30 分鐘內不重抓、不輪詢、和自選一樣持久化）；popup 第一眼不抓。期貨詳情在「價差」分頁看得見時，頁面的報價請求加入「價差」要比的商品（`spreadPeersOf`）：另一個月份併進同一個請求，加權多一個台股組的請求（台股收盤後只抓一次）。
- **詳情頁的零股與 ETF 淨值**（`queries/odd-lot.ts`、`queries/etf-nav.ts`）：零股只在「零股」分頁看得見時掛載（台股個股與 ETF，不含權證，見 core `hasOddLots`）；淨值在基本〔概況〕，或 ETF 的報價統計（折溢價）看得見時（代號 `00` 開頭的上市櫃商品），都不持久化。
  - 盤中零股：MIS `getOddInfo.jsp` 一個請求，台股可報價時每 30 秒（撮合約每分鐘一次，輪詢是它的一半）。
  - 盤後零股：MIS `getStockInfo.jsp` 一個請求，每個「時段」抓一次：query key 帶 `auctionPlan` 的 `slot`，交易日 14:31 換成新的 slot，所以開著的頁面會在撮合後自動抓一次；14:31–15:30 來源還是前一天的結果時每分鐘再問一次，拿到今天的就停（間隔是反應式的值，不是函式）。其他時候 30 分鐘內不重抓。
  - ETF 淨值：MIS `all_etf.txt`（約 65 KB，含全部 ETF）一個請求，台股可報價時每 30 秒。整份檔案一個 query（`['etf-nav']`），各 ETF 用 `select` 取出自己的一列，換一檔 ETF 不會重抓。
- **美股延長時段價格**（`queries/extended-quotes.ts`，ADR 0016）：只有呼叫 `useQuotes(ids, { extended: true })` 的畫面、有 Nasdaq 權限、有美股（不含指數）時才抓。正規時段以外打開時抓一次，延長時段進行中每 30 秒；正規時段不抓。Nasdaq 的程式碼在 popup 與 side panel 是獨立 chunk，第一次使用才載入（background 是單一檔案，仍內含）。
- **自選清單的盤中欄位**（均價、外盤比、昨量、今/昨量）：只有選到「盤中」檢視或自訂了這些欄位時才抓（`DataNeed` 的 `extras`）。整個群組一個 query（`useQuoteExtrasList`），core 每 50 檔拆一個 Yahoo 請求；任一商品的市場可報價時每 15 秒更新，否則不輪詢。持久化（key `['extras', 1, …]`，`QuoteExtras` 改形狀時加版本），所以打開 popup 先顯示上次的值。
- **自選清單的技術欄位**（距月線、5 日、52 週）：只有選到「技術」檢視或自訂了這些欄位時才抓日 K。日 K 一抓到就縮減成每檔約 25 個數字（`compute/technical.ts` 的 `dailyReference`），快取 30 分鐘、不輪詢；畫面上的數值由即時報價即時重算，所以不必反覆抓歷史資料。
  - 資料更新後 2 秒寫入一次，頁面隱藏時立即寫入；mount 前先還原，並保留原本的 `updatedAt`，所以過期的資料會先顯示、再立刻重抓。
  - 被保存的資料形狀改變時，要調高 `CACHE_VERSION`，舊快照就會被忽略。
  - 實測（2026-12-04）：斷網狀態下第二次開啟 popup，約 100 ms 就顯示完整清單與走勢。
- **資料狀態**：footer 顯示報價最後更新時間；任一報價來源失敗時，改成警告色的「連線失敗，顯示 HH:mm:ss 的資料」（`queries/status.ts`）。
- **不在執行時下載字型。** 只用系統字型（`styles/main.css` 的 `--font-sans`）。盯盤從 jsDelivr 載入思源黑體，在公司網路擋 CDN 時會出問題。
- 依賴套件要算 gzip 成本：
  - zod 用 `zod/mini`，原本整包 76 KB，改用後首次載入從 224 KB 降到 159 KB（未壓縮）。
  - 搜尋框的 reka Combobox 與 floating-ui 拆成延遲載入的 chunk，首次載入因此從 99.9 KB 降到 68.4 KB（gzip）。
  - 證券清單（上游合計約 680 KB）只在第一次輸入搜尋時才抓。
  - 引入大型套件前先跑 `pnpm analyze` 確認影響。

## 網路與輪詢

- **只在可能變動時輪詢。** 依各市場的時段加上延伸時間判斷（`domain/market.ts` 的 `isQuoteWindow`）；不在時段內就停止，只顯示最後的資料。台股、期貨、美股分開判斷，所以晚上只有期貨與美股會輪詢。
  - 依時段開關的輪詢一律用 `queries/poll.ts` 的 `usePollWhileOpen`：它是每分鐘重算的反應式值，不是函式。TanStack 只在抓完一次或 options 改變時才重算函式型的 `refetchInterval`，休市時回傳的 `false` 不會在開盤時自己變回來（已驗證：讀 query-core 5.108 原始碼，並由 `poll.test.ts` 重現）。
  - 例外：美股延長時段的 Nasdaq 輪詢（`queries/extended-quotes.ts`）條件是「在延長時段、而且不在正規時段」，自己用同樣的每分鐘反應式值算；分鐘 tick 可能晚於開盤，所以 queryFn 送出前再看一次時鐘。
- **合併請求。** 一個畫面所需的所有代號合併成一個請求，用 query key 去重。
- **共用限流。** 同一主機的請求走同一個限流器；popup 與 side panel 共用同一份額度。
- **頻率分級**：

| 資料 | 頻率 |
|---|---|
| 報價、五檔 | 5 秒 |
| 分時走勢 | 60 秒 |
| 日 K | 盤中 60 秒更新最後一根，其餘快取一天 |
| 法人、融資券、主力、期貨與選擇權法人、Put/Call 比 | 盤後資料；只在籌碼的該子分頁開著時抓，30 分鐘重抓一次 |
| 選擇權未平倉結構（約 600 KB） | 只在選擇權子分頁開著時抓，60 分鐘重抓一次 |
| 集保 | 每週；每個代號存一份切片，新的一週可能出現前不重抓 |
| 注意、處置名單（4 個請求，共約 50 KB） | 畫面上有台股證券才抓；query key 帶日期與「公布時刻前／後」（`PUBLISHED_BY.notices`），一天抓兩次。交易日公布時刻後，兩個市場都看到當天公告前每 30 分鐘重抓（某所當天完全沒公告時會抓到午夜）；休市日不重抓；某個市場失敗時 5 分鐘後重抓。core 在第一次用到時才載入。持久化 24 小時 |

- popup 與 side panel 同時開著時，會各自輪詢一次，請求數變成兩倍，限流器會擋住超量。取捨見 [ADR 0005](../decisions/0005-polling-in-pages.md)。

## 渲染

- **長清單要虛擬化。** 超過約 50 列就用 `@tanstack/vue-virtual`，只渲染看得到的列。
- **大型陣列不要深層 reactive。**
  - K 棒、分時資料用 `shallowRef`，或直接交給圖表，不要放進 `reactive()`。
  - TanStack Query 的 `structuralSharing` 會深度比較資料。對幾千筆的 K 線陣列可以關掉，改用整份替換。
- **價格閃爍提示**用 CSS animation，以 class 觸發，不要用 JS 計時器逐格修改樣式。
- **清單中的迷你走勢**用 SVG `polyline`（`ui/sparkline`），點數先用 `compute/series.ts` 的 `downsampleMinMax` 降到 80 點以內。**不要每一列建立一個圖表實例。**
- 所有自選的 1 分 K 合併成一個 Yahoo 請求，每 60 秒更新，只在勾選「走勢」欄時才啟動。
- 欄位選單（reka DropdownMenu）與搜尋框一樣是延遲載入的 chunk。

## K 線圖

lightweight-charts 用 canvas 繪製，選型理由見 [ADR 0004](../decisions/0004-lightweight-charts.md)。

- **資料量很小。** Yahoo 每個週期最多約 361 根。畫圖本身不會是瓶頸，瓶頸通常在使用方式。
- **使用規則：**
  1. 一個詳情畫面只建立一個 chart 實例。實例用 `markRaw` 包起來，不要讓 Vue 追蹤。
  2. 第一次載入用 `series.setData()`。資料每分鐘整批重抓、只有數百點時（例如分時圖），整批 `setData` 的成本可以接受。分時圖在兩次重抓之間，用每 5 秒的報價推動最後一根（core `compute/live-bars.ts`，只動價格、不動量），也是整批 `setData`：圖在最後一根之後補了到收盤的空白點來固定時間軸，`series.update` 只能改最後一筆，用不上。[推論，未量測] 每 5 秒重設約 270 點的成本很小；量到有感時，改成不補空白點、用時間軸設定固定範圍，再換成 `update`。
  3. 元件 unmount 時呼叫 `chart.remove()` 釋放資源，否則 popup 和 side panel 反覆開關會累積記憶體。
  4. 尺寸用 `autoSize: true`，交給內建的 ResizeObserver 處理。
- **技術指標**寫成 `domain/` 的純函式，接收 `Candle[]` 回傳數值陣列，時間複雜度 O(n)。
  - 依 candles 陣列的參考做 memoize。
  - 只有最後一根變動時，可以只重算最後一個值；等量測出瓶頸再做這個最佳化。
- 指標量大時（多條均線、多個副圖），先量測再考慮放進 Web Worker。目前資料量下不需要。

## 大型資料

- 適用對象：TDCC 集保 CSV（約 2.4 MB）、證交所與櫃買的 OpenAPI 全市場 JSON（數百 KB）。
- 處理原則：
  - **不在 popup 開啟的路徑上抓取或解析。**
  - 只保留需要的部分，例如單一代號的切片或精簡過的對照表，存進 `chrome.storage.local`；UI 只讀這份小資料。
  - `chrome.storage.local` 預設上限 10 MB。真的不夠時，再加 `unlimitedStorage` 權限。
- **集保的做法**（`queries/chips.ts` 的 `loadHolders`）：使用者打開某檔的籌碼分頁時才處理。
  - 先讀 `platform/user-data/holders-cache-storage.ts` 存的該代號切片（約 1 KB，最多 40 檔，依下載時間淘汰）。
  - 切片的資料日期加 6 天之前，不可能有更新的一週（假日可能讓週別落在週四），直接使用；之後最多每 12 小時重新下載一次。
  - 要下載時，整份表留在記憶體 30 分鐘（TanStack Query 的 `tdcc-distribution`），同一個頁面連續看好幾檔只下載一次。
  - 下載失敗時，用存著的舊一週（日期顯示在畫面上），沒有才顯示錯誤。
  - 集保的限流是每分鐘 2 次，短時間內看第三檔會等限流。
  - [已驗證 2026-12-07，curl] 整份約 2.4 MB，本機下載約 1.1 秒；所以第一次看某檔時，集保區塊會比法人、資券晚出現。
- **集保的歷史週別**（`queries/holder-history.ts`，只在集保子分頁掛載時）：
  - 千張大戶與持股比例：Yahoo 一個請求兩年（約 20 KB），打開子分頁時只抓最新一頁；最新一頁 12 小時內不重抓，較舊的頁不重抓（`staleTime` Infinity），只在記憶體保留 30 分鐘，不持久化（請求很便宜）。
  - 完整分級：要選用權限，而且使用者對這一檔按過「載入」（或這台電腦存過這檔的週）才會查。一週一個請求，集保每 3 秒一個（`tdccQueryLimiter`，popup 與側欄共用）；清單以外、週五休市的週要往前多試幾天，整週查無要 5 個請求；確認到集保起點約 12 個請求、35 秒。第一段 12 週（最新一週用 CSV 切片，約 11 個請求、35–40 秒），之後每次 13 週。
  - 已回答的週存在 `platform/user-data/tdcc-weeks-storage.ts`：每檔一個分桶（`tdcc-weeks:2330`），以週一為鍵，15 級存成欄（約 400 bytes／週，一檔三年約 65 KB），寫入與合併沿用 `bucket-store.ts`（和大盤法人歷史同一套）。查無的週不存（可能是 token 用過）。沒有上限：每一週都是使用者要的、3 秒一個，要接近 10 MB 約需逐檔載完 150 檔三年。
- 背景排程（`chrome.alarms`）預先抓取目前沒有使用；要做全市場的計算或提醒的盤後籌碼條件時再考慮。

## 開發模式（`pnpm dev`）不要狂發請求

HMR 會反覆重新掛載元件，popup 每次打開也是重新載入。以下機制防止請求暴增：

| 機制 | 效果 |
|---|---|
| 報價 query 設定 `staleTime` 等於輪詢間隔（5 秒） | 5 秒內重新掛載會沿用快取，不重發請求 |
| 限流器的計數存在 `localStorage` | 頁面重新載入後，額度仍然延續：MIS 任意 5 秒最多 4 次，Yahoo 最多 12 次（原本 8 次，台股報價移過來後調高，ADR 0018）。首頁的置頂區與自選清單各分台股與其他兩組，每頁每 5 秒最多 4 個報價請求，兩個頁面就是 8 個，加上盤中統計與迷你走勢仍在 12 次內；自選群組超過 50 檔台股時每 50 檔多一個請求，可能開始排隊（報價變慢，不會失敗） |
| 不在輪詢時段內不輪詢 | 盤後開發台股畫面時，只會在掛載時抓一次 |
| dev build 會把每個請求印在 console（`[tickside] <source> <url>`） | 打開 popup 或 side panel 的 DevTools 就能看到有沒有重複請求 |

- 新增 query 時，`staleTime` 至少要等於它的輪詢間隔；沒有輪詢的資料（例如日 K、法人）要設成合理的快取時間。
- 新增的來源都要有自己的限流器，dev 下出錯時，打爆上游的上限就是限流額度。
- `pnpm dev` 使用固定的瀏覽器 profile（`apps/extension/.wxt/chrome-data/`），重開後擴充功能的 storage 仍會保留。要乾淨的環境時，刪除這個資料夾即可。
- [已驗證 2026-12-07，WXT 0.21.5、Chrome 158] background 的程式一改，WXT 會 reload 擴充功能，結果擴充功能變成**停用**，重開 `pnpm dev` 後也維持停用。到 `chrome://extensions` 重新啟用即可，或在該頁執行 `chrome.management.setEnabled(<id>, true)`。
- [已驗證 2026-12-07，同上] 改 `wxt.config.ts`（manifest）時更嚴重：擴充功能先被停用，接著從 `chrome.management` 消失。用 CDP 的 `Extensions.loadUnpacked` 載回 `.output/chrome-mv3-dev` 即可，id 不變，local 與 sync storage 都還在。
- 要讓 agent 用 CDP 操作 dev 瀏覽器：在 git-ignored 的 `apps/extension/web-ext.config.ts` 用 `defineWebExtConfig` 的 `chromiumArgs` 加上 `--remote-debugging-port=<port>`，並同時帶上 `--user-data-dir=./.wxt/chrome-data`。
  - 目前用的埠是 `9333`（避開日常 Chrome 常用的 9222）。Claude Code 的 chrome-devtools MCP 在本專案用 local scope 覆蓋全域設定，指向這個埠：`claude mcp add --scope local chrome-devtools -- mise exec node@26 -- npx -y chrome-devtools-mcp@latest --browserUrl http://127.0.0.1:9333`（存在 `~/.claude.json` 的本專案區塊，不進版控；全域的 `--autoConnect` 會連到日常的 Chrome）。新 session 才生效；`pnpm dev` 沒開時 MCP 連不上，屬正常。

## 量測方式

- `pnpm check:bundle`：首次載入的 gzip 大小，超過預算就失敗。
- `pnpm smoke`：每個頁面到 networkidle 的時間與截圖。
- `pnpm analyze`：bundle 組成。
- Chrome DevTools：在 popup 上按右鍵選「檢查」，用 Performance 面板錄製開啟過程。
