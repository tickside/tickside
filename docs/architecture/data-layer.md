# 資料層

本文描述**現況**。資料層在 `@tickside/core`（`packages/core/`），擴充功能與 MCP 共用（[ADR 0012](../decisions/0012-monorepo-core-and-mcp.md)）。端點本身的事實（URL、欄位、驗證日期）記在 [research/data-sources.md](../research/data-sources.md)，不在本文。

## 組成

```
packages/core/src/data/
  http/
    errors.ts        SourceError（kind: network | timeout | http | parse | schema | upstream）
    request.ts       requestJson / requestText：逾時、限流、JSON 解析、zod 驗證
    rate-limiter.ts  滑動視窗限流、同時進行數、背景工作讓路、可共用的計數儲存
  sources/
    mis/             證交所 MIS：client.ts（host、misLimiter）、stock-info.ts（台股報價的備援、盤後零股）
    yahoo/           Yahoo 股市：client.ts（yahooLimiter、{raw} 數字解析）、
                     stock-list.ts（台股、期貨、美股報價）、chart.ts（各市場 K 線）、
                     autocomplete.ts（美股搜尋）、fundamentals.ts（月營收、單季 EPS、股利、
                     公司行事曆、本益比河流，ADR 0019）、trade-detail.ts（分價量表、
                     5 秒成交明細）、sectors.ts（類股指數與成分、概念股與集團股的成分）
    twse/            證交所 OpenAPI：stock-day-all.ts（上市證券清單）；RWD：announcements.ts（注意、處置）、
                     institutional.ts（大盤法人日週月）、holidays.ts（休市日）
    tpex/            櫃買 OpenAPI：mainboard-quotes.ts（上櫃證券清單）；網站 JSON：announcements.ts、institutional.ts
    taifex/          期交所 MIS（日盤補價）、OpenAPI 與下載端點（期權法人、TXO 未平倉、Put/Call 歷史）
    tdcc/            集保開放資料 CSV（最新一週）與查詢頁表單（歷史完整 15 級，需選用權限與 cookie session）
    nasdaq/          Nasdaq 美股延長時段報價（需選用權限）
    announcement-table.ts  兩所公告表共用的讀法：依欄名取欄、逐列讀取（`readEach`）、民國日期與期間、撮合間隔的國字數字
    cmoney/          CMoney 股市爆料同學會：client.ts、nuxt-state.ts（讀 Nuxt 2 頁面狀態，不執行）、
                     groups.ts（族群成分與族群指數漲跌，需選用權限）
```

- **頁面內嵌的狀態**（目前只有 CMoney，data-sources §18）：有些網站把資料放在頁面腳本裡（`window.__NUXT__=(function(…){…}(…))`），不是 JSON。擴充功能不能 `eval`（MV3 CSP），執行別人的腳本也不對，所以 `nuxt-state.ts` 把它當資料讀：斷詞、把參數綁到引數、只解析要的屬性後面的字面值；遇到不認得的語法就拋 `SourceError('parse')`，不猜。測試以「在 Node 的 `vm` 實際執行錄製的腳本」為對照。

## 一個來源模組的寫法

以 `sources/mis/stock-info.ts` 為例，每個端點模組都包含四個部分：

1. **schema**：用 `zod/mini` 定義上游回應的形狀，只列出實際用到的欄位。原因見 [ADR 0003](../decisions/0003-zod-mini-at-source-boundary.md)。
2. **normalize**：純函式，把驗證過的回應轉成 `domain/` 型別。
   - 上游的怪異寫法在這裡處理掉，例如 `-` 表示沒有值、數字以字串傳回、代號右側補空白。
   - normalize 之後不會再出現上游格式。
3. **fetch 函式**：組 URL，呼叫 `requestJson(url, schema, { source, signal, limiter })`。
   - 上游自己的錯誤格式要轉成 `SourceError('upstream')`。
4. **測試**：
   - 以 `packages/core/tests/fixtures/<source>/` 錄製的回應測試 normalize。
   - 用假的 `fetch` 測錯誤路徑：上游錯誤格式、回應形狀改變。
   - 在 `sources.live.test.ts` 加一個打真實端點的契約測試。

## 規則

- **只能在 `data/sources/` 發出 HTTP 請求。** features 與 queries 只能呼叫 fetch 函式。
- **一次請求查多檔。** 能批次就批次（MIS 用 `|` 分隔，Yahoo 用 JSON 陣列或逗號），不要每檔各發一個請求。
- **同一個主機共用一個限流器**，在該來源的 `client.ts` 建立。一個來源有兩個主機時各用一個（證交所與期交所的 OpenAPI 和網站）。
  - MIS 使用 `sharedLimiterStore`，存在 `localStorage`，所以 popup 與 side panel 共用同一份額度。
  - service worker 沒有 `localStorage`，會退回到記憶體計數。
- **不吞錯誤。** 失敗一律拋出 `SourceError`。要不要保留舊資料、怎麼顯示，由 queries 與 UI 決定。
- **唯一的例外：每列獨立的清單略過讀不懂的列**（[ADR 0022](../decisions/0022-partial-source-failure.md)）。
  - 結構改變（少欄、欄位改名、不是 JSON、**沒有任何一列讀得出來**）仍然整份失敗。列與列互相依賴的序列，以及缺一列會被加總、計數或說成「沒有」的清單（成分股、證券清單、除權息、行事曆、ETF 持股權重），一列壞就整份失敗；分類表在 ADR 0022。不確定歸哪類時，當成整份失敗。
  - 寫法：schema 裡清單那一層用 `rowsOf(rowSchema, { source, list })`（`data/http/skipped-rows.ts`），逐項驗證、略過不合的並回報，輸出仍是陣列。normalize 逐列丟錯的清單用 `readEach`。
  - 每一列略過都經 `setSkippedRowObserver` 回報：擴充功能顯示在底部狀態列（`platform/skipped-rows.ts`），MCP 寫到 stderr。
  - 「沒有這一列」本身有意義的清單（注意、處置、注意累計）另外把略過的列放進結果（`TradingNotices.unread`），畫面與 MCP 只把那幾檔、或讀不出代號時那個市場標成不確定。
  - 新增清單類來源時，先判斷屬於哪一類，並為「一列壞掉、其他照常」寫測試。
- **schema 驗證失敗**（`kind: 'schema'`）代表上游改了格式。處理順序：
  1. 跑 `pnpm test:live` 確認。契約測試同時斷言沒有略過任何列，所以單列的格式改變也會讓它失敗。
  2. 更新 schema、fixture、data-sources.md。
- `requestJson` 預設逾時 10 秒，不會自動重試。重試交給輪詢的下一次執行。
- core 不印任何東西。擴充功能的 dev build 透過 `setRequestObserver()`（`platform/dev-request-log.ts`）用 `console.debug` 印出每個請求，見 [performance.md](performance.md)「開發模式」。MCP 不掛 observer，因為 stdout 是協定通道。
- **同時進行數**預設是 1（前一個回來才送下一個），適合證交所、集保這類會擋或有 session 的主機。Yahoo 是 8，剛好讓一檔籌碼需要的請求同一輪回來。
- **使用者正在等的先走**：沒有人在等的工作（同族群資料、整組自選的籌碼）用 `background(signal)` 包住 signal，會排在其他請求之後，用自己的份額（Yahoo 每 5 秒 4 個，仍算在總數 18 個之內），所以畫面再忙也輪得到。使用者後來點到正在排隊的那一筆時，用 `hurry(signal)` 升級。
- 限流計數：擴充功能的頁面共用 `localStorage`；service worker 與 MCP（Node）沒有 `localStorage`，各自用記憶體計數，所以每個 MCP 程序各有一份額度。
- **Yahoo 的回應用請求的 ids 對回 id**（`yahooLookup`），不要解析 Yahoo 代號。回應順序也不保證和請求一致。

## 主動發現格式改變

- 逐列略過讓 app 照常運作，但格式改變不能等使用者撞見（[ADR 0022](../decisions/0022-partial-source-failure.md)）。契約測試（`pnpm test:live`）查最近的資料，而且只要有一列被略過就失敗。
- `scripts/live-check.sh` 跑一次契約測試；失敗時發 macOS 通知，紀錄留在 `~/Library/Logs/tickside/`（成功的紀錄 14 天後刪除）。
- 每天排程是使用者電腦上的設定，不由 repo 自動安裝。用 launchd 的做法：
  1. 建 `~/Library/LaunchAgents/com.tickside.live-check.plist`，`ProgramArguments` 指向 repo 裡的 `scripts/live-check.sh`，`StartCalendarInterval` 設每天 08:00（開盤前）。
  2. `launchctl load ~/Library/LaunchAgents/com.tickside.live-check.plist`。電腦在排定時間睡著時，launchd 會在醒來後補跑。
  3. 取消：`launchctl unload` 同一個檔案，再刪掉它。

## 跨來源的組合：`services/`

- 來源模組只碰一個端點。要用到兩個以上來源，或把資料接上計算時，寫在 `packages/core/src/services/`（[ADR 0013](../decisions/0013-core-services.md)）。
- 現有的 services：
  - `quotes.ts`：分成台股（證券與指數）與其他（期貨、美股）兩組，各發一個批次請求，都以 Yahoo 為主；台股那組失敗時改用 MIS，結果裡註明用了備援（[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)：MIS 的成交價可能落後數分鐘）。只在交易日 13:45–15:00、Yahoo 對期貨沒有給價格時（14:41 起的空窗），向期交所 MIS 補日盤的最後成交（逾時 3 秒）；補不到就保留 Yahoo 的報價。
  - `odd-lot.ts`：一檔的盤中零股與盤後零股（MIS 兩個請求，各自成敗）。
  - `directory.ts`：證券清單（固定項目、證交所、櫃買）。
  - `calendars.ts`：休市日（今年加明年；美股在本機計算）。
  - `trading-notices.ts`：證交所與櫃買的注意、處置名單（4 個請求，兩個市場各自成敗，失敗的市場列在 `failed`）；某一天的標示由 `compute/trading-flags.ts` 計算。
  - `trade-detail.ts`：一檔台股的分價量表（當日與近一季兩個請求，各自成敗），以及往回連續翻頁的成交明細（每 30 列一個請求，依序抓、以時間去重，盤中翻頁時的重疊見 data-sources §15）。
  - `market-overview.ts`：大盤快照。由五個部分組成，各自成功或失敗，用 `Part<T>` 表示。
  - `concept-ranking.ts`：Yahoo 101 組概念的排行，由 41 檔見證股的 `categoryRanks;symbol=` 合成（data-sources §8.2.2），一次只排 4 個請求進 Yahoo 的佇列；部分失敗時其他組照常，沒取到的列在 `missing`。
  - `cmoney-groups.ts`：CMoney 族群（一頁）加上加權日 K（一個 Yahoo 請求）推出資料日期；日 K 失敗時族群照常、日期是 `null`。另有 `cmoneyMemberIds` 用證券清單把 CMoney 的代號對應到上市或上櫃。
  - `market-days.ts`：把一個交易所最近 N 個交易日的收盤與還原事件補進呼叫端傳入的 `MarketDayStore`（介面在 `domain/market-day.ts`），並從中取出可以計算的連續日子（[ADR 0025](../decisions/0025-market-days-indexeddb.md)）。另有 `fetchDayChanges`：一個交易所某一天每檔的收盤與交易所公布的漲跌，不保存。
- services 不快取、不輪詢、不保存狀態。快取由使用端決定：擴充功能用 TanStack Query，MCP 用程序內快取。
- 盤後資料用「沒有資料」表示當天還沒發布或休市，例如 `fetchTwseInstitutionalTotals` 回傳 `null`；這和來源錯誤（拋出 `SourceError`）分開處理。

## 新增一個資料來源的步驟

1. 在 `docs/research/data-sources.md` 記錄端點，並附上驗證日期。
2. 把主機加入 `apps/extension/wxt.config.ts` 的 `DATA_SOURCE_HOSTS`（MCP 在 Node 執行，沒有主機白名單）。
3. 建立 `packages/core/src/data/sources/<source>/client.ts`，內容是 source 名稱、base URL、需要時的限流器。
4. 寫端點模組：schema、normalize、fetch。
5. 錄製 fixture 到 `packages/core/tests/fixtures/<source>/`，寫單元測試。
6. 在 `sources.live.test.ts` 加契約測試，跑 `pnpm test:live`。
7. 使用端：擴充功能在 `apps/extension/src/queries/` 寫對應的 `useXxx()`，決定 query key、輪詢條件、快取時間，並寫明何時定稿、重開後從哪裡讀（見 AGENTS.md「架構不變式」）；MCP 要用的話在 `apps/mcp/src/market-data.ts` 接上，再加工具。

## 錄製 fixture

用 curl 抓真實回應，存成 JSON。repo 是公開的，fixture 會跟著散布出去。注意四點：

- 不要修改欄位值。需要邊界案例時，在測試裡另外寫合成資料。
- 只有行情、籌碼這類數字事實可以原樣錄製。下列內容要先換成假的，結構、欄位與要測的邊界情況照舊：
  - 別人寫的文字，例如新聞標題與摘要（`yahoo/rss-2330.xml`、`yahoo/class-page-store.html`）。
  - 來源的編輯成果，例如 CMoney 的族群分組（`cmoney/concept-page-state.html`）與 Yahoo 頁面分類表（`yahoo/class-page-store.html`）。
  - 任何人的個人資料，例如頁面狀態裡的論壇使用者。
  - token、cookie 與 session（例如 `tdcc/qry-stock-*.html` 的 `SYNCHRONIZER_TOKEN`）。
  換過的 fixture 要在測試註解寫明是合成的；真實格式改由 `pnpm test:live` 檢查。
- 大型清單（例如全市場證券）可以只截取部分列，以縮小檔案；describe 標題要註明是部分資料。
- 檔名表達內容，例如 `chart-d.json`。測試的 describe 標題要寫錄製日期與市場狀態（盤中或盤後）。

## 開放問題

- 目前無未驗證的資料層阻斷項目。
