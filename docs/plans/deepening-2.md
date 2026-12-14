# 深化第二期：基本面、注意處置、分價與明細、概念股

- **狀態**：批次 A、B 完成（2026-12-10），批次 C、D 完成（2026-12-11）；收尾批次 E、F 進行中（見「收尾」）。使用者 2026-12-10：「開始吧」。這是 [core-surfaces.md](core-surfaces.md)「順序」的第 5 步；詳情頁的資訊架構已定（使用者 2026-12-09：「詳情頁先這樣」），新區塊依 [ADR 0017](../decisions/0017-detail-dual-zone-registry.md) 的表登記進 `layout.ts`。
- 能力與端點的事實見 [research/core-surfaces-frontier.md](../research/core-surfaces-frontier.md) §2.2、§2.3、§2.5、§5.2（排序 11、12、14、15、16，都是 `[已驗證 2026-12-08]`，以 2330 實測）。
- 進度以 [roadmap.md](../roadmap.md) 為準。本檔只放還沒做的部分；做完併入架構文件、DESIGN.md、mcp.md 與 ADR，然後刪除。

## 決策（agent，可推翻）

1. **基本面的歷史只用 Yahoo。** 月營收 60 個月、季 EPS 20 季、股利回到 1992、行事曆、本益比河流，只有 Yahoo `StockServices` 有；證交所與櫃買 OpenAPI 只有最新一期。
   - 不做官方備援：備援只能補最新一期，畫面上的歷史還是會壞，多一條路徑換不到多少可用性。官方資料只拿來在契約測試裡核對數字（月營收與累計 EPS，frontier §2.3 已核對過一次）。
   - Yahoo 被收掉時：基本分頁的歷史失效，顯示來源錯誤；評價（本益比、殖利率、淨值比）與除權息仍走證交所與櫃買，不受影響。
   - 寫成 [ADR 0019](../decisions/0019-company-history-from-yahoo.md)（`provisional`）。
2. **打開子分頁才抓，長期快取。** 基本面一天最多變一次，`staleTime` 12 小時、不輪詢；注意與處置一天一次；分價與明細只在分頁開著、而且在交易時段才輪詢。
3. **美股不擴充基本面。** 台灣 Yahoo 的 `revenues` 對美股回 404、`symbolCalendars` 回空；美股的〔評價〕維持現狀。

## 批次 A：基本分頁（台股個股、ETF）

| 子分頁 | 內容 | 端點 |
|---|---|---|
| 〔評價〕 | 既有的本益比、殖利率、淨值比；加上本益比河流（月均價對 6 條倍數線） | `perRiver` |
| 〔營收〕 | 月營收、月增、年增、累計年增；近 12 個月的長條 | `revenues;period=month` |
| 〔獲利〕 | 季 EPS、季增、年增、近四季合計 | `revenues;period=quarter` |
| 〔股利〕 | 每年的現金與股票股利、殖利率、填息天數；除權息從〔評價〕搬過來（ADR 0017 已定）；**填息進度**（除息前收盤對現價，在 `compute/`） | `dividendsByYear`＋報價 |
| 〔公司〕 | 行事曆：除權息、法說會、股東會、停券 | `symbolCalendars` |
| ETF〔概況〕〔成分〕〔配息〕 | 資料卡（規模、經理費、標的指數、報酬）；前十大持股與產業權重；配息歷史 | `etfInfo` |

- **core＋MCP 完成（2026-12-10）**：`data/sources/yahoo/fundamentals.ts`、`domain/fundamentals.ts` 的型別、`compute/dividends.ts` 的填息進度、`services/fundamentals.ts`、MCP 的 `get_fundamentals`。端點的事實（8 檔各類型的實測）見 data-sources §13。
- **介面完成（2026-12-10）**：個股〔評價〕（加本益比河流）〔營收〕〔獲利〕〔股利〕〔公司〕、ETF〔配息〕的歷史；規則在 DESIGN.md「基本分頁」，寫法在 frontend.md「基本分頁」。
- **還沒做**：
  - popup 半區的〔評價〕，河流只露出約 50 px，要捲動才看得到；等使用者操作後再決定要不要把評價三格收成一列。

## 批次 B：注意股、處置股

- **core＋MCP 完成（2026-12-10）**：證交所 RWD 與櫃買網站的注意、處置頁（不用 OpenAPI，原因見 data-sources §14），`services/trading-notices.ts`（4 個請求）、`compute/trading-flags.ts`、MCP `get_quotes` 的 `flags`。擴充功能的 `queries/trading-notices.ts`（`useTradingFlags`）。
- **介面完成（2026-12-10）**：自選列（一個標籤，處置優先）與詳情頁名稱後的標籤（點開說明：期間、撮合間隔、交易所原文）；名單沒取到時說明。規則在 DESIGN.md「注意股、處置股」，寫法在 frontend.md。
- **還沒做**：
  - 置頂格、排行、類股成分、搜尋結果沒有標籤；要加就沿用 `FlagTag` 與 `features/watchlist/trading-flags.ts`，但會讓更多畫面觸發抓名單。
  - 「近期已達注意標準累計次數」（證交所 `notetrans`、櫃買 `tpex_trading_warning_note`，可能被處置的預告）沒有接。

## 批次 C：分價與成交明細

- 下排新分頁「分價」：`priceByVolumes` 當日每個成交過的價位（一個請求），可切換近一季的價格區間。
- 上排新分頁「明細」：`priceByTimes` 第一頁，最新 30 筆 5 秒快照（不是逐筆，frontier §4），往回翻按需載入。
- 兩者只在分頁開著、而且在交易時段才輪詢。
- **core＋MCP 完成（2026-12-11）**：`data/sources/yahoo/trade-detail.ts`、`domain/trade-detail.ts`、`compute/trade-detail.ts`（翻頁去重、最大量價位、現價上下的量）、`services/trade-detail.ts`；MCP `get_volume_profile`、`get_time_and_sales`。端點的事實（盤中實測）見 data-sources §15。
- **介面完成（2026-12-11）**：上排「明細」（第一頁每 5 秒輪詢，往回按需載入，翻頁不快取）、下排「分價」（當日／近一季切換，現價列標底色）；規則在 DESIGN.md「明細」「分價」，寫法在 frontend.md。
- **還沒做**：
  - 收盤後端點仍回當天（2026-12-11 驗證，data-sources §15）；開盤前（08:30–09:00）回哪一天還沒驗證，「不是今天」只用假時鐘驗證過。
  - 權證也有這兩個分頁，MCP 實際取得 030001 的明細（2026-12-11）；但頂部搜尋找不到權證，介面上不易到達，沒在畫面上試過。
  - 分價的期間要不要跨頁面記住，等使用者用過再說。
  - 明細往回載入到全天（約 3,000 列）時沒有虛擬化（performance.md 已記）。
- 不在範圍：五檔放大版的盤口視覺化（feature-gaps B24，使用者 2026-12-08：這次不做）；全天明細的累積（§5.3 的大項）。

## 批次 D：概念股與集團股

- 類股頁加「概念」「集團」：清單 101 組與 65 組，來自 `tw.stock.yahoo.com/class` HTML 裡的 `StockClassesStore`；成分用 `getClassQuotes` 帶 `categoryLabel` 與 `categoryName`，按需抓、每頁 30 檔附報價。
- **core＋MCP 完成（2026-12-11）**：`domain/stock-groups.ts`（概念、集團，另加電子產業細分 35 組，同一個機制，agent 的決定）、`data/sources/yahoo/sectors.ts` 的 `fetchYahooGroupConstituents`、`fetchYahooTopConcepts`（Yahoo 今天最強的 5 個概念）、`compute/group-breadth.ts`（漲跌家數、平均與中位數）；MCP `get_sector_constituents`。端點的事實見 data-sources §8.2.2。分組的成分略過興櫃股（Yahoo 混在裡面、代號也是 `.TWO`，會被當成上櫃；agent 的決定，要納入得先讓代號區分興櫃）。
- **介面完成（2026-12-11）**：類股區的分類列加「概念」「集團」「電子產業」（名稱清單、篩選、Yahoo 當天最強 5 個概念、最近看過；列名稱不發請求），分組成分股頁（簡單平均、漲跌家數、中位數），類股頁也加整組漲跌；成分列補上漲停打開／跌停打開。規則在 DESIGN.md「類股」。
- 同一批另做（使用者 2026-12-11）：五檔的漲停價、跌停價反白（含零股的五檔），市價那一檔不標；core 修正鎖跌停時 Yahoo 的市價委賣（data-sources §1.3）。
- **還沒做**：
  - 101 組的強弱排行（族群輪動，frontier §5.3）。
  - 詳情頁顯示「所屬概念」（要反查，或查 Yahoo 個股頁有沒有）。
  - 頂部搜尋找得到概念名稱。
  - 興櫃股：使用者 2026-12-11 裁決**先不做**（要先讓代號區分興櫃，等於新增一個市場）。
  - 五檔漲停那一側、半區與盤中零股五檔的標記，還沒在實際畫面看過（12/11 沒有鎖漲停的股票）。
  - 使用者想要更細的族群（例如 ABF 載板，Yahoo 沒有）：可找更細分類的免費來源，或讓自選群組套用同樣的強弱計算；尚未決定。
- 清單是解析 HTML，比 JSON 端點脆弱：清單寫成 core 的常數，`test:live` 和線上比對差異，差異出現時再更新；不在執行時抓 HTML。
- 只做「打開一組看成分」；101 組全部算強弱排行是 §5.3 的族群輪動，另估成本。
- MCP：`get_sector_constituents`（類股、概念、集團共用）。

## 收尾：批次 E、F（使用者 2026-12-11：「E、F 都做」）

盤點各批「還沒做」後的分組。E 是資料已有或幾乎不花請求的；F 要接新端點。

- **E（介面完成 2026-12-11）**：所屬概念在基本〔公司〕最上方；搜尋聚焦時載入分組名稱；自選群組有 3 檔以上台股時顯示整組漲跌；注意累計標籤與標籤延伸到置頂、市場清單、搜尋結果（放不下時標籤讓位）。規則在 DESIGN.md。
  - 開放：名單沒取到時置頂、市場清單、搜尋結果不另外說明；「近一月」的語意是推論；從搜尋或所屬概念打開的分組不記進「最近看過」，等使用者用過再說。
  1. 詳情頁「所屬概念」：`categoryRanks;label=概念股;symbol=2330.TW` 回這檔所屬概念中當天最強的 5 個（含 `categoryRankMonth`）［已驗證 2026-12-11：2330 也在 AI人工智慧、5G，但沒出現在回應裡，所以**最多 5 個、不是完整清單**］；完整反查要約 200 個請求，不做。MCP 一起加。
  2. 頂部搜尋找得到概念、集團、電子產業的名稱。
  3. 自選群組的整組強弱（`groupBreadth`），作為 ABF 這類自訂族群的做法。
  4. 注意、處置標籤延伸到置頂格、排行、類股成分、搜尋結果；接「累計次數」（證交所 `notetrans`、櫃買 `tpex_trading_warning_note`）。
  5. 月營收公布期限遇假日順延；填息進度顯示貼息（負值）。
  6. ~~盤後零股改從報價的 `getStockInfo` 回應一併解析~~：不適用。ADR 0018 之後台股報價的主來源是 Yahoo，MIS `getStockInfo` 只在備援時打，沒有可以共用的回應（2026-12-11 確認 `services/quotes.ts`）。
- **F（介面完成 2026-12-11）**：ETF〔概況〕加基金資料與報酬、新子分頁〔成分〕，ETF 不再有〔評價〕（兩所本益比表都不含 ETF）；個股〔公司〕加公司資料與持有的 ETF；報價統計加週轉率與市值（TDR、特別股、權證不算）；加權、櫃買的漲跌家數分頁加新高新低；分價的參考價、支撐、壓力虛線。規則在 DESIGN.md。
  - 開放：債券 ETF 的前十大比重都在 3–5%，長條幾乎看不出差別，要不要改畫法；參考價落在價位梯中間、盤中新高新低的重抓、主動型 ETF 的〔概況〕只有單元測試或 fixture，沒在畫面上看過。
  1. ETF〔概況〕〔成分〕（`etfInfo`）、0050 的評價顯示；MCP 加持有這檔的 ETF（`relatedETFs`）。
  2. 新高、新低家數（frontier §5.2 第 18 項）。
  3. 市值、週轉率與〔公司〕的公司資料：Yahoo `stockList` 的 `marketCap` 對台股是 null，但 Yahoo `StockServices.fundamental`（3.6 KB）有已發行股數與公司資料，不需要 `t187ap03_L`（data-sources §13.1，2026-12-11）。
  4. 分價的參考價髮絲線、近一季的支撐壓力線。
- **只等時段驗證**：明細與分價的開盤前；五檔漲停側；開盤追趕（`c890f9a`：開盤後前 5 分鐘，每 15 秒抓分 K 直到這一盤的第一根）在下一次開盤（週一 08:45 期貨、09:00 台股）看實際畫面。
- **CMoney 供應鏈族群：使用者 2026-12-11 同意個人使用**（accepted（owner）；條款要記進 data-sources）。
- **scout 估完（2026-12-11）**：[market-wide-frontier.md](../research/market-wide-frontier.md)。概念股輪動每輪 37 個請求可行；站上均線家數用選股器每天 6 個請求可行；明細累積每檔每分鐘 1 個請求；個股逐筆做不到（期貨逐筆可，隔天）；供應鏈族群只有 CMoney 有（新來源，**待使用者決定要不要用**）。之後請使用者排序。
- **先不做，等使用者用過**：分價期間的記憶、半區〔評價〕收成一列、明細虛擬化。

## 插在批次之間的小項

- 新高、新低家數（frontier §5.2 第 18 項）：漲跌家數分頁，收盤後 4 個請求。
- 市值、週轉率（第 17 項）：報價統計；股數來自 `t187ap03_L`（1.3 MB），只在需要時抓、長期快取，不在背景定期抓（「沒有啟用的功能不能產生執行成本」）。

## 順序與每批的流程

順序 A → B → C → D，依 frontier §5.2 的「頻率 × 價值 ÷ 成本」。B 的公布時刻要在交易日下午量，所以可以在 A 進行時先量。

每一批：

1. core：先實測，錄 fixture，寫解析器、測試與 `test:live`。
2. 跑一次 MCP 工具（stdio）。
3. 派 designer 做介面。
4. 主 agent 整合：`pnpm verify`，再到 dev 瀏覽器看一次。
5. 派 `tickside-reviewer`。
6. 提交，更新 roadmap。

## §5.3 大項（使用者 2026-12-11 選定）

使用者選了：概念股輪動、站上均線家數、明細累積、全市場收盤資料（「做吧」）、CMoney 供應鏈族群（同意個人使用）；期貨逐筆問「不做 UI 嗎」，agent 依此納入介面（可推翻）。成本見 [market-wide-frontier.md](../research/market-wide-frontier.md)。E、F 收尾完成後開始，順序由 agent 提議：

1. 站上均線家數：選股器 `priceMaUp`／`priceMaDown`（data-sources §17），6 個請求，存每日快照。
   - **完成（2026-12-14）**：core `services/market-overview.ts` 的 `fetchMaBreadth`（`date` 是前一交易日，只有結果時間落在已驗證時段 `MA_DATE_VERIFIED` 時 `dateConfirmed`）、MCP `get_market_overview` 的 `postClose.maBreadth`（日期未確認時附 `dateNote`）、擴充功能「漲跌家數」的「站上均線家數」與「每日站上比例」（打開時才抓、只存日期已確認的快照、同日期先寫入者為準、不在背景抓）。規則在 DESIGN.md、performance.md。
   - **還沒做**：量選股器換成當天收盤的時刻（12/14 14:40 起每 15 分鐘記錄到 12/15 上午）。量到之後放寬 `MA_DATE_VERIFIED`（目前只有 12:20–14:30，其他時段打開不會存快照）；收盤當晚就換日的話，`maBreadthDate` 也要改。
   - 開放：歷史只列比例、第一列放當天、比例條沿用漲跌家數樣式、週線／月線／季線別名只在 hover（designer 的決定，可推翻）；放大後的下半區、載入與錯誤狀態沒有截圖。
2. 概念股輪動與 CMoney 供應鏈族群：類股頁的族群強弱排行（概念股每輪 41 個請求；CMoney 每天 1 個網頁）。
   - **core＋MCP 完成（2026-12-14）**：`services/concept-ranking.ts`（見證股，data-sources §8.2.2；`categoryRankMonth` 驗證是近 20 個交易日）、`data/sources/cmoney/`（不 eval 的 Nuxt 狀態解析）與 `services/cmoney-groups.ts`（用加權日 K 推資料日期，data-sources §18）；MCP `get_group_ranking`、`get_sector_constituents` 的 `kind: cmoney`。
   - **介面完成（2026-12-14）**：類股〔概念〕是 101 組的強弱排行（今日／近20日、點表頭排序、持久化上次的排行，第一次先列 Yahoo 當天最強 5 個），新分類〔族群〕是 CMoney 的概念、細產業、集團（選用權限 `www.cmoney.tw`，日期標在標題列），族群的成分股頁用即時報價算簡單平均並另列 CMoney 的族群指數。designer 中途斷線（額度不足），主 agent 接手補完測試、權限與文件。規則在 DESIGN.md「類股」、performance.md「排行與類股」。
   - 開放（agent 與 designer 的決定，可推翻）：兩種口徑（Yahoo 簡單平均即時、CMoney 指數盤後）都寫在標題列；細產業名稱拆成產業與鏈兩段；沒有數字與沒取到的組不論升降冪都排在最後；`useQuotes` 的 `pollMs` 測試沒補（只是把間隔傳下去）。
   - **還沒做**：量 CMoney 換成當天值的時刻（12/15 09:00–19:00 每 30 分鐘記錄；`date` 已由加權比對推得，量到的時刻只用來決定輪詢）；CMoney 族群的盤中即時排行（成分 839 檔、每輪 17 個 `stockList` 請求，frontier §5.4）沒做，打開一組時才即時算。
3. 全市場收盤資料：上市 `MI_INDEX`、上櫃 `afterTrading/otc`，回補 60 天後每天 2 個請求；分市場的站上均線比例、全市場排序。儲存要先決定（見下）。
4. 明細累積：詳情頁開著時每檔每分鐘 1 頁，累積整天的 5 秒明細與大量成交。
5. 期貨逐筆：期交所前 30 日每筆成交（每天 2.66 MB 壓縮檔），期貨詳情的昨日分價、大單、時段分布，加 MCP。

- **儲存**：[已驗證 2026-12-11 14:20，dev 瀏覽器] `chrome.storage.local` 用了 0.61 MB／10 MB（`query-cache` 0.57 MB，其他都是 KB 級）；擴充功能的 IndexedDB 配額約 10 GB（`navigator.storage.estimate`），目前沒用。全市場收盤 60 天約 0.8（只存收盤）–3.3 MB（加量），240 天（52 週、240 日線）會到 3–13 MB。agent 的提議：全市場資料放 IndexedDB，`storage.local` 留給設定與快取；這是新的儲存模式，動手前寫 ADR。

## 之後

- frontier §5.3 的三件大事：全市場廣度、族群輪動、盤中明細的累積。使用者都想做，但要先估成本（core-surfaces.md「使用者的指示」）。第二期做完後派 `tickside-scout` 估算，再請使用者排序。
- K 線畫線（core-surfaces.md 優化第 5 項）。

## 開放問題


