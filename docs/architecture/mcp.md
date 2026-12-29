# MCP server（`apps/mcp`）

本文描述**現況**。為什麼拆出來、怎麼切見 [ADR 0012](../decisions/0012-monorepo-core-and-mcp.md)；為什麼用 Events 見 [ADR 0028](../decisions/0028-mcp-events.md)。

## 是什麼

- stdio MCP server，讓 Claude 等 MCP client 直接查台股、台指期、美股的免費公開行情。
- 只組合 `@tickside/core`：資料、驗證、限流、指標都在 core，這裡只負責「呼叫 core → 轉成給 LLM 讀的格式」。
- `pnpm build` 會用 Vite 的 SSR build 產出 `apps/mcp/dist/server.js`（core 打包進去，延遲載入的部分在 `dist/assets/`，npm 依賴保持 external），用 `node` 執行，最低 Node 22。
- 套件名稱是 `tickside-mcp`，發布在 [npm](https://www.npmjs.com/package/tickside-mcp)（[ADR 0032](../decisions/0032-publish-mcp-to-npm.md)）；給使用者看的說明是 [apps/mcp/README.md](../../apps/mcp/README.md)，發布步驟見 [distribution.md](../distribution.md)「MCP 發布到 npm」。
- 版本號只寫在 `apps/mcp/package.json`，server 回報的版本由它帶入。

## 工具

| 工具 | 輸入 | 資料來源 |
|---|---|---|
| `search_instruments` | `query`、`limit` | 證交所與櫃買的證券清單（程序內快取 12 小時）＋固定的指數與期貨；看起來像美股 ticker 時查 Yahoo |
| `get_quotes` | `ids`（1–50） | Yahoo（台股失敗時改用 MIS，[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)）；附市場狀態與 `priceDate`（成交價所屬的交易日；沒有價格，或開盤前用備援來源時是 `null`）；台股開盤前另附 `preOpenNote`，說明 `prevClose` 在有價格與沒價格時各是哪一天的收盤。台股被列為注意、處置或在注意累計名單（`attentionWarning`，處置預告）時附 `flags`（core 的 `services/trading-notices.ts`，程序內依日期快取 30 分鐘）；名單抓失敗時附 `flagsUnavailable`，說明沒有 `flags` 不代表沒被注意；名單有列讀不懂而略過時附 `flagsUnread`（[ADR 0022](../decisions/0022-partial-source-failure.md)），有 id 的那檔、或沒有 id 時同市場的商品，`flags` 可能不完整 |
| `get_candles` | `id`、`period`（1m–60m、d、w、m）、`limit`（≤ 300）、`indicators`、`adjusted`（預設 true） | Yahoo K 線，上市櫃預設還原權息（ADR 0033）；指標用 core 的 `compute/indicators.ts`：均線、布林、KD、MACD、RSI、ATR、OBV、乖離率、均量 |
| `get_stock_chips` | `id`（台股個股、ETF）、`days`（≤ 210） | core 的 `services/stock-chips.ts`：法人與融資券（Yahoo 單檔歷史）、集保分散表（TDCC CSV，程序內快取 12 小時）、主力進出（Yahoo `brokerTrades` 30 日，集中度用日 K 的成交量當分母）；附發布狀態 |
| `get_derivatives_positioning` | `contract`（TXF、MXF、TMF）、`days`（≤ 60） | core 的 `services/derivatives.ts`：期交所下載端點的期貨法人一年歷史（增減、連續天數、分位數）與 TXO 法人買賣權；程序內快取 10 分鐘 |
| `get_institutional_totals` | `market`（tse、otc）、`period`（d、w、m）、`count`（≤ 20）、`latest` | core 的 `services/institutional-totals.ts`：上市、上櫃法人買賣金額的日、週、月歷史，附合計與往前翻頁的 `next`；最新一期已結束的頁快取 24 小時，否則 10 分鐘 |
| `get_put_call_history` | `days`（≤ 365）、`to` | core 的 `services/derivatives.ts` 的 `fetchPutCallHistory`：期交所 `dlPcRatioDown`，每 30 天一個請求，從 2001-12-24 起，附 `next` |
| `get_major_holder_history` | `id`、`to` | core 的 `services/shareholders.ts`：Yahoo 千張大戶、外資與董監持股比例，每次兩年，附 `next`；快取 12 小時 |
| `get_shareholder_distribution_history` | `id`、`count`（≤ 13）、`latest` | 同上：集保查詢頁的完整 15 級，每週一個請求、約 3 秒，每頁最多 15 個請求（約 45 秒，用完提早回傳 `next`）；程序內共用一個集保 session（10 分鐘重開）；附 `missingWeeks` 與 `next`；快取 12 小時 |
| `get_fundamentals` | `id`（台股個股、ETF）、`parts`、`months`（≤ 60）、`quarters`（≤ 20）、`payouts`（≤ 80） | core 的 `services/fundamentals.ts`：Yahoo 的月營收、單季 EPS、股利（每次發放與依發放年度彙總）、公司行事曆、本益比河流（近 12 個月）、公司基本資料（`company`，含已發行股數，data-sources §13.1）；ETF 的資料卡（`etf`，data-sources §16）與持有個股的 ETF（`etfHolders`，依比重，最多 `payouts` 筆），各只對 ETF、個股抓；金額億元、變化百分比；失敗的部分列在 `unavailable`；程序內快取 6 小時（有失敗的部分時縮短）（[ADR 0019](../decisions/0019-company-history-from-yahoo.md)） |
| `get_volume_profile` | `id`（台股個股、ETF） | core 的 `services/trade-detail.ts`：Yahoo 當日每個價位的量（盤中即時）與近一季 10 個價格區間、支撐壓力；另查一次報價，用 `compute/trade-detail.ts` 算最大量價位與現價之上、之下的量；報價失敗時只少這一段；兩部分都失敗才是錯誤；不快取 |
| `get_time_and_sales` | `id`（台股個股、ETF）、`count`（≤ 300）、`offset` | 同上：Yahoo 5 秒彙總的成交明細（不是逐筆，沒有買賣方向），每 30 列一個請求，附這次範圍的量、各列價格的高低（每列只有一個代表價，不是實際高低）、最大量的一列與 `next`；不快取 |
| `get_options_open_interest` | `date`（可省略） | core 的 `services/derivatives.ts` 的 `fetchOptionsStructure`：TXO 各到期日的最大痛點、未平倉牆、P/C 比；省略日期時往回找最近一個有資料的交易日；程序內快取 30 分鐘 |
| `get_sector_constituents` | `kind`（sector、concept、conglomerate、electronics、cmoney）、`name`（省略時列出名稱）、`market`（只用於類股）、`limit`（≤ 300）、`id`（反查一檔股票所屬的概念股，和 `name` 互斥） | core 的 `data/sources/yahoo/sectors.ts`：類股用 `sectorId`，概念股、集團股、電子產業細分用名稱（清單是 core 的常數 `domain/stock-groups.ts`）；整組的漲跌家數、漲跌停、平均與中位數漲跌幅用 `compute/group-breadth.ts`；附漲跌所屬的交易日 `tradingDate` 與成分中最新的報價時間 `quotesAt`；**開盤前**沒有價格的成分改用交易所前一交易日的收盤表（`services/market-days.ts` 的 `fetchDayChanges`、`compute/previous-session.ts`，每個需要的市場一個請求，程序內快取 24 小時；兩所都沒有那天的收盤表時視為臨時停市，再往前找，最多 4 個交易日），這時沒有漲跌停家數，交易所不給漲跌的（除權息等）列在 `notCompared`、不當成平盤，取不到收盤表的市場列在 `previousSessionUnavailable`；列名稱時概念股附 Yahoo 當天最強的 5 個概念；名稱找不到時說明哪個分類有這個名稱，並回相近的名稱；帶 `id` 時用 `fetchYahooConceptsOf`（最多 5 個，`complete` 標明是否可能不完整）；`kind: cmoney` 用 CMoney 的族群（data-sources §18）：成分代號經證券清單對應上市或上櫃（找不到的列在 `unlistedCodes`），報價走 `get_quotes` 同一條路，附 CMoney 的族群指數漲跌 `groupIndex`；同名的組依概念、細產業、集團的順序取第一個並說明；不快取報價 |
| `get_group_ranking` | `source`（yahoo、cmoney）、`kind`（cmoney 的 concept、industry）、`sortBy`（day、week、month）、`order`、`limit`（≤ 160） | yahoo：core 的 `services/concept-ranking.ts`，101 組概念的當日（即時）與近 20 個交易日漲跌（成分簡單平均，含興櫃），41 個見證股請求約 15 秒，程序內快取 1 分鐘，沒取到的組列在 `missing`。cmoney：core 的 `services/cmoney-groups.ts`，CMoney 族群指數的日、週、月漲跌，附資料所屬的交易日 `date`（用加權日 K 比對推得，推不出是 `null`），快取 30 分鐘（`date` 是 `null` 時 5 分鐘） |
| `get_ranking` | `kind`（漲跌幅、量、值、振幅、三大法人）、`market`（tse、otc、all 上市櫃合併）、`limit`（≤ 100，預設 30）、`offset` | Yahoo 排行；`total` 是 Yahoo 排行的總名次（上市、上櫃各 100，合併可達數百，會變），`rank` 是 Yahoo 給的名次，`next` 翻頁，到底時是 `null`；`limitState` 含漲停、跌停與「打開」 |
| `get_market_overview` | 無 | core 的 `services/market-overview.ts`：指數報價、漲跌家數（含鎖漲停、鎖跌停）、成交值、委買委賣筆數與量、台指期與基差及其委託統計、美股指數與 VIX、上市與上櫃的三大法人買賣金額、三大法人台指期未平倉、Put/Call 比、上市櫃創新高新低家數（Yahoo 選股器 4 個請求，data-sources §17；附 `tradingDate`，不是最近交易日的、或收盤後仍是盤中的結果時標 `stale` 與 `staleReason`，休市表取不到時不判斷）、上市櫃前一交易日收盤站上與跌破 5、20、60 日均線的家數（`postClose.maBreadth`，選股器 6 個請求，附 `date` 與 `abovePercent`；日期用台股休市日推算）。Yahoo 請求共 13 個，在每 5 秒 18 個的額度內 |
| `get_market_status` | 無 | `MARKETS` ＋證交所休市日（逐年抓、程序內快取 1 天；前一個或下一個交易日跨年時才另抓那一年）＋NYSE 規則 |

- 商品 id 是 `venue:code`；也接受單純的台股代號（`2330`），用證券清單的代號完全比對解析，找不到的列在 `unknownInputs`。證交所或櫃買的清單沒取得時，附 `unknownInputsNote`（單檔工具寫在錯誤訊息、搜尋是 `directoryNote`），說明找不到不代表代號不存在，並提示改用帶市場的 id。
- 指標參數與擴充功能的技術圖相同：MA、布林 (20, 2)、KD 9、MACD (12, 26, 9)、RSI 6／12。指標先用來源給的全部 K 棒計算，再截取最後 `limit` 根，所以回傳的第一根也已經有值。

## 事件（MCP Events）

讓 client 訂閱行情，有事才收到通知，等待期間不需要模型。實作是 SEP-3415 的擴充 `io.modelcontextprotocol/events`，寫在 `events.ts`。

- **連線條件**：協定 2026-07-28 以上。較舊的 client 看不到事件，工具不受影響。
- **傳遞方式**：`events/poll` 與 `events/stream`；沒有 webhook。
- client 怎麼保存 cursor、去重、喚醒 agent，由 client 決定。

| 事件 | 參數 | 何時發生 |
|---|---|---|
| `price.reached` | `id`（只收 `venue:code`）、`direction`（above、below，含等於）、`price` | 正規交易時段，最近成交價到達門檻。離開後再回來才會再通知，至少間隔 10 分鐘（間隔內回來的，滿 10 分鐘仍到價才通知）；訂閱時或訂閱後第一次取得當日報價時已到價，通知一次並標 `alreadyReached` |

- 內容有名稱、門檻、成交價、漲跌幅（百分比）、市場狀態、成交時間與取得報價的時間。
- 交易時段每 15 秒檢查一次；收盤、休市與開盤前試撮不檢查、不打上游（訂閱當下會查一次），`nextPollMs` 是 60 秒。
- **會漏掉的情況**：兩次檢查之間或斷線期間，到價又離開。
- 沒有報價的代號在訂閱時就拒絕（`invalidParams`）；所有來源都失敗時分不出代號存不存在，回一般錯誤，讓 client 重試。來源失敗，或台股只剩備援報價時（可能過時，不拿來判斷），poll 回錯誤，stream 送 `notifications/events/error` 後繼續檢查。
- 狀態都在 cursor 裡，server 重啟後可以接續；cursor 不屬於這個訂閱時回 `truncated: true` 並重新開始。

在 Claude Code 使用要開啟 beta，條件見[官方文件](https://code.claude.com/docs/en/mcp#mcp-events)。

## 給 LLM 的格式規則

LLM 會照字面解讀數字，所以語意要寫在結果裡：

- 漲跌幅、振幅一律是**百分比**，欄位名稱帶 `Percent`；core 內部用的是比例。
- 量的單位寫在 `volumeUnit`（張、口、股）。
  - 加權、櫃買指數的 K 線量是成交值，單位百萬元，`volumeUnit` 會明寫「不是成交量」。
  - 其他指數的量標成「來源自己的單位」，不能和個股比較。
- 時間是市場當地時間並帶時區偏移，例如 `2026-12-07T11:04:43+08:00`；日、週、月 K 只給日期。
- 分 K 的 `time` 照來源的標法：台股與期貨是 K 棒的**結束**時間，美股是**開始**時間（core `intradayBarLabel`，data-sources §2.1），在 `note` 裡寫明。
- `lastBarInProgress` 標出最後一根還沒收完：
  - 分 K：結束時間晚於現在。
  - 日、週、月 K：市場正在交易，而且最後一根涵蓋今天。
- 市場狀態（盤中、日盤、夜盤、未開盤、收盤、休市）跟著報價一起回傳。
- 美股在正規時段以外，報價另附 `extendedHours`（盤前、盤後或夜間的最後成交，漲跌相對最近一次正規收盤），其他欄位維持正規時段的值；`get_market_status` 的美股狀態會寫出目前的延長時段並標 `extendedHours`（[ADR 0016](../decisions/0016-us-extended-hours.md)）。
- 法人排行附註「前一交易日盤後資料」。
- 市價委買賣在五檔裡標成「市價」。
- 金額用**億元**，在 `units` 裡寫明。
- 盤後資料（法人、期貨未平倉、Put/Call 比）一律附上 `date`，也就是資料所屬的交易日。盤中看到的是前一交易日。大盤法人金額另註明晚上可能再修正（data-sources §4 BFI82U）。
- 個股籌碼附上 `publication`：`latestDate`、`upToDate`；今天的資料還沒到時間時，附上 `todayPending`。時刻表見 core 的 `domain/publication.ts`。
- 連買連賣用帶正負號的 `streak`，意思寫在 `units` 裡。
- 可能被 LLM 重複加總的欄位要改名並附說明。例：BFI82U 的外資自營商已含在自營商兩列裡，輸出成 `foreignDealerWithinDealer`，不和其他法人並列。
- 單位和同一區塊其他欄位不同時，把單位寫進欄位名稱，例如 `openNetValue億元`。
- 報價改用備援來源時列在 `fallbackSources`，並說明備援的限制：台股改用 MIS 時，成交價可能落後數十秒到數分鐘（[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)）。
- 上游失敗時回傳 `isError` 的工具結果並附上 `SourceError` 的訊息（網路錯誤會帶出底層原因），不丟協定錯誤。報價有多個來源時，失敗的來源列在 `failedSources`，其他來源的結果照常回傳。大盤總覽、個股籌碼、期貨法人裡失敗的部分列在 `unavailable`。
- **stdout 是協定通道**：`apps/mcp/src/` 禁止 `console.log`（lint 只允許 `console.error`）。

## 使用

一般使用：`claude mcp add tickside -- npx -y tickside-mcp`。用這個 repo 的版本：

```sh
pnpm --filter tickside-mcp build
claude mcp add tickside -- node <repo>/apps/mcp/dist/server.js
```

- 其他 MCP client（例如 Claude Desktop）設定 `command: node`、`args: ["<repo>/apps/mcp/dist/server.js"]`。
- **需要 proxy 的環境**：自己用 SDK 的 `StdioClientTransport` 啟動時，它預設只傳少數環境變數給 server，proxy 設定（`HTTPS_PROXY`、`NODE_USE_ENV_PROXY`、`NODE_EXTRA_CA_CERTS` 等）會被濾掉，所有來源因此失敗，常見訊息是 `ERR_SSL_WRONG_VERSION_NUMBER`。要在 `env` 明確傳入（[issue #2](https://github.com/tickside/tickside/issues/2)）。
- 根目錄的 `pnpm mcp` 會先 build 再以 stdio 啟動，適合手動測試。

## 測試

- `apps/mcp/src/tools.test.ts` 用 SDK 的 `InMemoryTransport` 加上真正的 `Client` 走完整的 MCP 協定，資料換成假的 `MarketData`。驗證的是給 LLM 的語意：百分比、單位、純代號解析、來源失敗的回報、指標先算再截取、休市日、時區偏移。
- 真實端點的契約由 core 的 `pnpm test:live` 負責；MCP 本身的端到端只在改動時用 stdio 實際呼叫一次。[已驗證 2026-12-07 盤中] 五個工具都對真實資料回傳正確結果。

- `pnpm check:mcp-package` 檢查「別人裝得起來」：打包、用 npm 裝到空目錄、從 `bin` 啟動，再對真實端點把每個工具各呼叫一次（約 15 秒）；工具有回答、但註明某個來源失敗的，也算不通過。測試直接 import 原始碼，看不到套件內容或依賴的錯誤。新增工具時要在 `scripts/check-package.mjs` 的 `CALLS` 補一筆，否則檢查會失敗。
- `apps/mcp/src/events.test.ts` 用真正的 `Client` 走 2026-07-28 協定（`createMcpHandler` 的 in-process fetch，因為 `InMemoryTransport` 只支援舊協定），固定時鐘、換掉報價，驗證穿越、冷卻、續傳、休市與來源失敗。[已驗證 2026-12-23 盤中] 以 stdio 對真實報價訂閱，poll 與 stream 都收到事件，重啟後帶 cursor 不重複，舊協定的 client 仍可列出全部工具。

## 新增工具

1. 資料要先在 core 有來源模組與 normalize（見 [data-layer.md](data-layer.md)）。
2. 在 `market-data.ts` 的 `MarketData` 加方法，並在 `liveMarketData()` 接上 core。要組合多個來源時，組合寫在 core 的 `services/`，不要寫在這裡。
3. 在 `views.ts` 寫給 LLM 的格式，遵守上面的格式規則。
4. 在 `tools.ts` 用 `registerTool` 註冊：輸入用 zod 定義並附說明，`annotations` 標為唯讀。
5. 在 `tools.test.ts` 透過 client 測試語意，並在 `scripts/check-package.mjs` 補一筆呼叫。
6. 更新 `apps/mcp/README.md` 的工具表；連到新的網站時，也要更新它的來源表。

## 新增事件

1. 在 `events.ts` 用 `registerEvent` 註冊，寫 `check`：從 cursor 算出新事件與下一個 cursor，狀態全部放 cursor。
2. 報價走共用的 `sharedQuotes`，不要讓每個訂閱各打一次上游；沒有東西可判斷的時段不打上游。
3. 只報改變，不報狀態：每個事件都可能喚醒一次 agent。內容遵守上面的格式規則。
4. 上游失敗要拋錯，不要回空的事件。

## 開放問題

- **跨程序的限流**：每個 MCP 程序各有一份記憶體計數，多個 Claude session 加上瀏覽器打的是同一個 IP；訂閱事件的程序還會在交易時段持續輪詢。上游開始拒絕時，把 `LimiterStore` 換成用檔案共享（ADR 0012「何時重新檢討」）。
