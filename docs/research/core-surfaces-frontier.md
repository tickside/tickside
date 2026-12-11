# 高頻畫面的能力邊界：自選、詳情、大盤、類股與排行

探索日期：2026-12-08（週二，台股收盤後 14:30–15:10）。範圍是 M0–M3 的畫面，**不含籌碼與提醒**（見 [chips-frontier.md](chips-frontier.md)、[tdcc-history-frontier.md](tdcc-history-frontier.md)）。

驗證方式：從 macOS 用 `curl` 直接打端點（不帶 cookie），同一主機的請求間隔 1.5–3 秒，共約 110 個請求。Yahoo 的資源名稱來自 Yahoo 股市前端 chunk（`Quote`、`Screener`、`Rank` 等，2026-12-08 版本）裡的 `service.read("…")`，**都是非官方介面**。盤中專屬欄位因為是收盤後，大多只能看到收盤時的值，這類標成 `[推論]`。

每一項另外標兩件事：

- **畫面／頻率**：自選、詳情、大盤、類股、排行、期貨、美股；每天、每週、偶爾。
- **類別**：`有資料缺 UI`（已在打的回應裡，或 core 已能取得）、`新端點`、`自行累積`。

## 1. 一句話結論

高頻畫面目前只用了已打端點的一小部分。**最大的空白是詳情頁「基本」分頁與盤中深度**：Yahoo 有一整組不需登入的 JSON（月營收 60 個月、季 EPS 20 季、股利回到 1992 年、法說會與除權息行事曆、本益比河流、分價量表、5 秒成交明細、概念股與集團股成分），而且已打的 `stockList` 回應裡就有期貨的委託筆數與口數、大盤的委買委賣量、鎖漲停家數、昨量、近二月與小台代號，只是沒有解析。真正做不到的只有幾項：美股盤前盤後、免登入的完整選股結果、全市場逐筆成交。

## 2. 能力清單

### 2.1 已在打的端點裡沒用到的欄位

#### Yahoo `StockServices.stockList`（core：`data/sources/yahoo/stock-list.ts`）

- `[已驗證 2026-12-08]` **`fields=` 參數沒有作用**：不帶 `fields` 也會回傳 `orderbook`、`avgPrice`；帶 `preMarketPrice`、`postMarketPrice`、`dividendYield`、`sharesOutstanding` 等也不會多出欄位。台股、ETF 一筆 55 個欄位，指數 53 個，期貨 61 個，美股 43 個。
- `[已驗證 2026-12-08]` **批次上限介於 50 與 100 之間**：50 檔上市股回傳 50 筆（97 KB），100 檔回 400。所以「自選盤中檢視只能單檔抓」不是端點的限制：`fetchYahooQuoteExtras` 本來就接受陣列，是擴充功能的 `queries/fundamentals.ts` 只傳一檔。
- 沒有解析的欄位（2330、0050、6488、`^TWII`、`WTX&`、`AAPL` 實測）：

| 欄位 | 值（12/08 收盤後） | 意義 | 驗證 | 畫面／頻率 | 類別 |
|---|---|---|---|---|---|
| `previousVolume` / `previousVolumeK` | 2330：31,143,000 股／31,143 張 | 昨日成交量 | `[已驗證]` 等於日 K 12/07 那根的 31,143 張 | 自選、詳情／每天 | 有資料缺 UI |
| `singleVolume(K)` | 2330：63 張 | 最後一筆（單量） | `[推論]` 盤後看到的是最後一盤以外的值，語意待盤中確認 | 詳情／每天 | 有資料缺 UI |
| `inMarketPercentage` / `outMarketPercentage` | 26.94% / 73.06% | 內外盤比 | `[已驗證]` 與 `inMarket`、`outMarket` 相符 | 自選／每天 | 有資料缺 UI（可自算） |
| `sumBidVolK` / `sumAskVolK` | 4,712 / 1,784 | 五檔委買／委賣量合計 | `[已驗證]` 等於 `orderbook` 五檔加總，沒有新資訊 | — | — |
| `holdingType` | EQUITY / ETF / INDEX / FUTURE_INDEX | 商品類型 | `[已驗證]` | 搜尋、詳情 | 有資料缺 UI |
| `sectorId` / `sectorName` | 40 半導體、153 櫃半導體、26 ETF | 所屬類股 | `[已驗證]` `sectorName` 已解析，`sectorId` 可直接連到類股成分頁 | 詳情／每天 | 有資料缺 UI |
| `relatedSymbol` | `WTX&` → `^TWII`；`WTF&` → `^TFNI`；`WTE&` → `^TELI` | 期貨的標的指數 | `[已驗證]` | 期貨／每天 | 有資料缺 UI |
| `priceDiff` | `WTX&` 36.19、`WTX@` 143.19、`WMT&` 46.19 | 期貨的價差 | `[未驗證]` 語意：13:45 收盤 39,069 − 現貨 38,976.81 = 92.19，不等於 36.19；推測是某個時點的期現貨價差，要盤中同時抓 `WTX&` 與 `^TWII` 比對 | 期貨／每天 | 待確認 |
| `hisHighPrice` / `hisLowPrice` | `WTX&` 50,560 / 27,382 | 合約的歷史高低 | `[推論]` | 期貨／偶爾 | 有資料缺 UI |
| `virtualBid1` / `virtualAsk1`（及 Size） | 收盤後都是 0 | 期貨試撮的買賣價 | `[推論]` | 期貨／每天 | 待盤前確認 |
| `marketState`（美股） | `PREPRE` | 美股的盤前盤後狀態 | `[已驗證]` 有狀態，**沒有**盤前盤後價格 | 美股／每天 | 有資料缺 UI |
| `fiftyTwoWeekHigh/Low`、`marketCap`、`trailingPE`、`epsTrailingTwelveMonths` | 台股都是 `null`；美股有值（AAPL 360.83 / 243.42、5.078T、38.92、8.98） | | `[已驗證]` | 美股／每天 | core 已解析 |

- **`indexMeta` 的其他欄位**（core 只解析了漲跌家數）：

| 欄位 | `^TWII` 12/08 | `^TWOII` 12/08 | 意義 | 驗證 |
|---|---|---|---|---|
| `bidCount` / `askCount` | 33,025,785 / 32,448,271 | 9,055,124 / 8,486,195 | 全市場累計委買／委賣筆數 | `[推論]` 依名稱；與證交所 `MI_5MINS` 的量級一致（12/07 收盤 34,195,947 / 33,130,969） |
| `bidVolumeK` / `askVolumeK` | 24,074,370 / 11,327,892 | 5,205,344 / 2,116,920 | 累計委買／委賣張數 | 同上 |
| `dealCount` / `dealVolumeK` | 2,050,280 / 8,424,101 | 491,051 / 1,396,969 | 成交筆數／張數 | `[已驗證]` `dealVolumeK` 等於 `volumeK` |
| `avgBidVolumeK` / `avgAskVolumeK` / `avgDealVolumeK` | 0.7 / 0.3 / 4.1 | | 每筆平均張數 | `[推論]` |
| `onlyBidCount` / `onlyBidLimitCount` | 16 / 16 | 51 / 24 | 只有買單（漲停只有買單）的家數 | `[推論]` 漲停 19 家中 16 家「只有買單」，即鎖漲停 |
| `onlyAskCount` / `onlyAskLimitCount` | 0 / 0 | 28 / 6 | 只有賣單（跌停只有賣單） | `[推論]` |
| `dealOnBidCount` / `dealOnAskCount` | 677 / 640 | 451 / 650 | `[推論]` 最後一筆成交在內盤／外盤的家數 | |

- **期貨也有 `indexMeta`**：`WTX&` 收盤後 `bidCount` 43,539、`askCount` 43,091、`bidVolumeK` 58.559、`askVolumeK` 57.694（千口）。這就是台指期常用的「委買委賣筆數、口數」指標（筆數差、口數差、每筆平均口數）。`[推論]` 語意依名稱；14:51 夜盤開盤前 `WTX&` 的值已經重新從個位數起算（7 / 10 筆），所以每個時段各自累計。**畫面：期貨詳情、置頂／每天。類別：有資料缺 UI。**
- **期貨代號**：`[已驗證 2026-12-08]` 除了 `WTX&`，`WTX@`（台指期近二，未平倉 3,601）、`WMT&`（小型台指近一）、`WTM&`（微型台指近一）、`WTF&`（金融期近一）、`WTE&`（電子期近一）都能放進同一個批次。`WTXL6`、`WTXA7` 這種特定月份代號查不到。

#### Yahoo `FinanceChartService.ApacLibraCharts`（core：`data/sources/yahoo/chart.ts`）

- `[已驗證 2026-12-08]` **回應裡每檔都附一個 `quote` 物件**：`price`、`bid`、`ask`、`openPrice`、`previousClose`、`dayHighPrice`、`dayLowPrice`、`volume`、`previousVolume`、`turnoverM`、`avgPrice`、`inMarket`、`outMarket`、`limitUp/Down`、`marketStatus`、`refreshedTs`。自選清單的迷你走勢本來就是一個批次的 1 分 K 請求，**同一個回應已經有每檔的均價、內外盤、昨量**，「盤中」檢視可以不加請求。期貨在 14:5x 也是 `"-"`，和 `stockList` 一樣。**畫面：自選／每天。類別：有資料缺 UI。**
- `meta` 另有 `limitUpPrice`、`limitDownPrice`；美股有 `currentTradingPeriod.pre/regular/post` 的起訖時刻（可以顯示「盤前 16:00 開始」這類狀態），但 K 線本身只有正規時段。
- `[已驗證 2026-12-08]` 日 K 仍固定 361 根：加 `range=5y` 回 400，加 `periodEnd=2024-06-30` 被忽略（回傳的仍是最新 361 根）。前端 chunk 裡也沒有其他區間參數。

#### 證交所 MIS `getStockInfo.jsp`（core：`data/sources/mis/stock-info.ts`）

收盤後（14:40）2330、0050、6488 的完整回應，與證交所報表交叉核對：

| 欄位 | 2330 | 意義 | 驗證 |
|---|---|---|---|
| `oz` / `ov` / `ob` / `oa` / `ot` | 2140 / 42,794 / 2140 / 2145 / 14:30:00 | **盤後零股**的成交價、成交股數、最後買價、最後賣價、撮合時間 | `[已驗證 2026-12-08]` 和證交所 `TWT53U?date=20261208` 相同：2330 成交 42,794 股、價 2,140、最後買 2,140、賣 2,145；0050 58,913 股、91.65 |
| `pz` / `ps` | 2125 / 6,536 | 收盤後的值與最後成交（2130、6,626 張）不同 | `[推論]` 最後一次試撮的價與量（集合競價期間才有值，盤中觀察到 `-`） |
| `tv` / `s` | 6,626 | 當盤成交量 | `[已驗證]` 等於 Yahoo 成交明細 13:30 那一列的 6,626 張 |
| `i` | 24 | 產業代碼 | `[已驗證]` 與證交所 `t187ap03_L` 的 `產業別` 24（半導體）相同 |
| `it` | 12（股票）、02（ETF） | 證券類別 | `[推論]` |
| `nu` | 0050：元大的即時淨值網址 | ETF 的發行商即時淨值頁 | `[已驗證]` 只有 ETF 有 |
| `p` | 2330：0；華通（處置）2、聯茂（處置）5、聯一光（櫃處置）4、天方能源（櫃注意）1 | `[未驗證]` 注意、處置股是非零值，但數值和處置的撮合間隔（都是約 2 分鐘）對不起來，語意不明 | |
| `fv`、`bp`、`ip`、`mt`、`ts` | 63、0、0、000000、0 | `[未驗證]` | |

- `[已驗證 2026-12-08]` **批次 150 檔一次回傳 150 筆**（115 KB），上限未測。200 檔的自選清單最多 2 個請求。
- `[已驗證 2026-12-08]` **盤中零股 `getOddInfo.jsp`**（同樣的 `ex_ch` 格式，不需 cookie）：2330 當日累計 1,980,708 股、最後成交 2,140，五檔的單位是股。**畫面：詳情／每天（存股族）。類別：新端點（同主機）。**

### 2.2 詳情頁：盤中深度

| 能力 | 端點 | 驗證與事實 | 畫面／頻率 | 類別 |
|---|---|---|---|---|
| **成交明細（5 秒快照）** | Yahoo `StockServices.priceByTimes;symbol=2330.TW;time=<ISO>`，`offset` 翻頁 | `[已驗證 2026-12-08]` 每列 `time`、`price`、`change`、`volumeK`（張）、`limitUp/Down`。每 5 秒一列、只列有成交的區間：12/08 的 2330 共 3,030 列，第一列 09:00:05，最後一列 13:30:00（6,626 張，等於收盤集合競價）。每頁固定 30 列（`limit=500` 被忽略），最新的在前，`pagination.nextOffset` 翻頁。美股 404。期貨 12/08 14:5x 回空陣列，12/11 盤中有資料（data-sources §15） | 詳情／每天 | 新端點 |
| **分價量表** | Yahoo `StockServices.priceByVolumes;symbol=2330.TW`（當日）、`;period=quarter`（近一季） | `[已驗證 2026-12-08]` 當日：每個成交過的價位各一列（12/08 是 10 個，不是固定 10 個，data-sources §15），`volumeK` 加總 36,557 張，等於當日成交量。近一季：10 個價格區間（`priceFrom`–`priceTo`），另有 `support` 2020、`resistance` 2280。期貨 12/08 回空。盤中會更新（`[已驗證 2026-12-11]`，data-sources §15） | 詳情／每天 | 新端點 |
| 盤後零股、盤後定價 | MIS `getStockInfo` 的 `oz/ov`（14:30 後）；證交所 `TWT53U`、`BFT41U` | `[已驗證]` 見 2.1。盤後定價的價格固定是收盤價（`BFT41U` 12/07：2330 91 張 @ 2,140，12/07 收盤 2,140），所以只有量有資訊 | 詳情／每天 | 有資料缺 UI（零股）、新端點（定價） |
| 試撮 | MIS `pz/ps`；期貨 `virtualBid1`；期交所 `CTestPrice` | MIS 與 Yahoo `[推論]`；期交所 `[已驗證 2026-12-08 14:51]` 夜盤開盤前 `CTestPrice` 38,999、`CTestTime` 145100 | 詳情、期貨／每天 | 有資料缺 UI |
| 內外盤比、均價、昨量、量比 | 已打的 `stockList` 或 K 線的 `quote` | `[已驗證]` 見 2.1。量比 = 今日累積量 ÷ 過去 N 日同一時刻的累積量（5 分 K 每天 54 根，data-sources §2.1） | 自選、詳情／每天 | 有資料缺 UI |
| 漲停打開 | Yahoo `rank` 的 `dayHighLimitUp` 與 `limitUp` | `[已驗證]` 欄位存在：盤中曾漲停（`dayHighLimitUp: true`）而目前未漲停（`limitUp: false`）就是打開。單檔也可用 `high === limitUp && price < limitUp` 自算 | 排行／每天 | 有資料缺 UI |
| 注意股、處置股（B13） | 證交所 OpenAPI `announcement/punish`、`announcement/notice`、`announcement/notetrans`；RWD `rwd/zh/announcement/notice?startDate=&endDate=`；櫃買 `tpex_disposal_information`、`tpex_trading_warning_information`、`tpex_trading_warning_note` | `[已驗證 2026-12-08]` 處置：證交所 10 檔（代號、處置期間 `115/12/04～115/12/10`、第幾次處置、全文），櫃買 12 檔。注意：櫃買 27 檔（資料日 12/07）；證交所 OpenAPI 與 RWD 在 14:53 查 12/08 都是空的（RWD 的 12/01–12/07 有 133 筆，含權證），[推論] 當天的注意股收盤後稍晚才公布，時刻未量。每份 1–15 KB | 自選、詳情／每天 | 新端點 |
| 停券、停資 | Yahoo `symbolCalendars` 的 `stopLon` 事件；證交所 `BFI84U` | Yahoo `[已驗證]`（2330 12/08、12/09 停券）；`BFI84U` `[未驗證]` | 詳情／偶爾 | 新端點 |
| 鉅額交易 | 證交所 `block/BFIAUU_d`、櫃買 `tpex_daily_trading_block` | `[未驗證]` 只在 swagger 看到 | 詳情／偶爾 | 新端點 |

### 2.3 詳情頁：「基本」分頁

全部 `[已驗證 2026-12-08]`，以 2330 實測；Yahoo 的都只支援台股（美股 `revenues` 回 404，`symbolCalendars` 回空）。

| 能力 | 端點 | 內容、歷史、單位 | 交叉核對 | 頻率 |
|---|---|---|---|---|
| **月營收** | Yahoo `StockServices.revenues;period=month;symbol=2330.TW`（29 KB） | 60 個月（到 2021-11），每列 `revenue`（元）、`revenueAcc`、`MoM`、`QoQ`、`YoY`、`YoYAcc`（%），加上去年同月的同組欄位 | 10 月營收 586,890,319,000 元、YoY 59.71%，與證交所 `t187ap05_L`（586,890,319 千元、59.709…%）相同 | 每月（10 日前後） |
| **季 EPS** | 同上 `period=quarter`（9 KB） | 20 季，`eps`、`epsQoQ`、`epsYoY`、季營收 | 2026 Q1–Q3 為 22.08、27.25、29.43，合計 78.76；證交所 `t187ap14_L` 的累計 EPS 78.75（四捨五入差） | 每季 |
| **股利** | Yahoo `StockServices.dividendsByYear;symbol=2330.TW`（31 KB） | 68 列，回到 1992 年；每期的除息日、發放日、現金與股票股利、除息前一日收盤、殖利率、`recoveryDays`（填息天數）；年度彙總列 | 未與官方逐筆核對 | 每週 |
| **公司行事曆** | Yahoo `StockServices.symbolCalendars;symbol=2330.TW`（12 KB） | 30 筆事件：`dividend`（除權息，含發放日）、`earningsCall`（法說會，含時間、地點、國內外）、`shareHoldersMeeting`（股東會，含停止過戶日）、`stopLon`（停券） | — | 每週 |
| **本益比河流** | Yahoo `StockServices.perRiver;symbol=2330.TW`（5 KB） | 60 個月（2022/01 起），6 條本益比倍數線（12.5–34.9 倍）的價格、月均價、近四季 EPS | 可用季 EPS 與月 K 自算核對 | 每週 |
| 淨值比河流 | Yahoo `StockServices.pbrRiver` | `[推論]` 與 `perRiver` 同形狀，未實測 | | 偶爾 |
| 多空指標 | Yahoo `StockServices.bullBearIndicator` | 21 個布林旗標（創 240 日高、外資連 3 買、站上月線、月營收年增 > 10%…） | 多數可由已有資料自算 | 每週 |
| 個股健診 | Yahoo `StockServices.symbolAnalysis` | 營收成長、財務穩定兩組，每組通過幾項、類股平均、百分位 | — | 偶爾 |
| 持有此股的 ETF | Yahoo `StockServices.relatedETFs` | 每檔 ETF 的持股比重（`investRate`）、規模（百萬元），資料日 11/30 | — | 偶爾 |
| 公司基本資料 | 證交所 `opendata/t187ap03_L`（1.3 MB，1,098 家）、櫃買 `mopsfin_t187ap03_O` | 產業、董事長、成立與上市日期、實收資本額、**已發行普通股數**（2330：25,932,364,970 股） | — | 偶爾 |
| 主要業務 | Yahoo `/quote/{sym}/profile` 的 HTML（346 KB） | `business`、`groupName`（集團）、類股平均本益比、連續配息年數、價格與法人的連續天數 | 猜了 2 個 JSON 資源名稱都 400，只有 HTML | 偶爾 |
| 股利分派（官方） | 證交所 `opendata/t187ap45_L`（2.5 MB） | 董事會、股東會日期、盈餘與公積配發 | 檔案大，只適合背景或 MCP | 偶爾 |

- 不能用的：`StockServices.priceValuations`（股價評價）帶 `symbol` 回 500；`FinanceChartService.SparkCharts` 用逗號或 JSON 陣列都失敗。

### 2.4 ETF

| 能力 | 端點 | 驗證與事實 | 畫面／頻率 | 類別 |
|---|---|---|---|---|
| **即時預估淨值、折溢價**（A 基本盤，目前沒做） | MIS `stock/data/all_etf.txt` | `[已驗證 2026-12-08]` 一個請求 374 檔，分 25 組（`a1[].msgArray[]`）。欄位：`a` 代號、`b` 名稱、`c` 已發行單位數、`d` 單位數增減、`e` 市價、`f` 預估淨值、`g` 折溢價 %、`h` 前一日淨值、`i` 日期、`j` 時間、`k` 類別。**型別不一致**：同一份檔案裡有的是數字，有的是帶千分位的字串（0050 `c` 是 26597500000，006208 是 `"1,969,040,000"`），解析要兩種都收。0050：市價 91.3、淨值 91.23、溢價 0.08%（自算 0.077%） | 自選、詳情／每天 | 新端點（同主機） |
| ETF 資料卡 | Yahoo `ApacFinanceServices.etfInfo;etfRegion=tw;etfSymbol=0050.TW` | `[已驗證]` 規模、成立日、經理費、標的指數、各區間的市價與淨值報酬、前一日折溢價（12/07 0.37%）、前十大持股（10/01）、產業權重（11/28）、配息歷史 | 詳情／每週 | 新端點 |

### 2.5 大盤、類股、排行

| 能力 | 端點 | 驗證與事實 | 畫面／頻率 | 類別 |
|---|---|---|---|---|
| 大盤委買委賣、鎖漲停家數 | `indexMeta`（見 2.1） | 已在打，未解析 | 大盤／每天 | 有資料缺 UI |
| **類股成交比重（盤中）** | 類股指數的 `turnoverM` ÷ `^TWII` 的 `turnoverM` | `[已驗證]` core 的 `fetchYahooSectorQuotes` 已解析 `turnover`（電子類 464,570 百萬、半導體 214,308、金融 15,668）。Yahoo 另有 `StockServices.tradeWeights;exchange=TAI`，但 14:39 時仍是 12/07 的資料 | 類股／每天 | 有資料缺 UI |
| 類股的漲跌家數 | — | `[已驗證]` 類股指數**沒有** `indexMeta`。要從成分股自算（成分股頁已抓） | 類股／每天 | 有資料缺 UI（只在成分頁） |
| **概念股、集團股** | 清單：`tw.stock.yahoo.com/class` HTML 的 `StockClassesStore`；成分：`StockServices.getClassQuotes;category=<名稱>;categoryLabel=概念股;categoryName=<名稱>;offset=0` | `[已驗證 2026-12-08]` 概念股 101 組、集團股 65 組、電子產業細分 35 組（只有名稱，沒有代號）。成分要帶 `categoryName`，只帶 `category` 回空：「AI人工智慧」62 檔，每頁 30 檔附完整報價。另有 `StockServices.categoryRanks;label=概念股`，只回當日漲幅前 5 名的概念（大數據2.0 +4.17%…），加 `limit` 回 400 | 類股／每天 | 新端點 |
| **創新高、新低家數** | Yahoo `StockServices.fetchScreenerResult`，條件 `highestPrice`、`lowestPrice`、`limitUp` | `[已驗證 2026-12-08]` 未登入時只回前 2 筆結果，但 `screenerResultQuotesTotal` 是完整的家數：創 240 日新高 13 家、創 20 日新高 55、創 240 日新低 26、漲停 49（`^TWII` 19 + `^TWOII` 27 = 46，差額推論是 ETF 等）。結果時間 14:30（新低是 13:30）。一個條件一個請求 | 大盤／每天 | 新端點（只用家數） |
| 全市場收盤行情、漲跌證券數 | 證交所 RWD `afterTrading/MI_INDEX?date=YYYYMMDD&type=ALLBUT0999`（246 KB）、`type=MS`（1.5 KB） | `[已驗證 2026-12-08 14:47]` **當天收盤後就有**：56 個證交所指數、大盤統計、漲跌證券數（股票：上漲 795〔漲停 19〕、下跌 214），以及 1,396 檔的開高低收、最後揭示買賣與本益比。注意證交所的「股票」家數和 Yahoo `^TWII` 的 946 漲不同，[推論] Yahoo 含 ETF 等 | 大盤／每天 | 新端點 |
| 排行深度 | Yahoo `StockServices.rank` | `[已驗證 2026-12-08]` `limit=100` 回 100 筆，但 `resultsTotal` 固定 100、`offset=100` 回空，**最多前 100 名**；`limit=200` 回 400。`exchange=ALL` 是上市櫃合併排行（core 目前只有 TAI、TWO）。`period=5D`、`exchange=US` 都回 400。網頁另有「股價」排行（`/rank/price`） | 排行／每天 | 有資料缺 UI（合併、前 100） |
| 每 5 秒委託成交統計 | 證交所 OpenAPI `exchangeReport/MI_5MINS`（653 KB，3,241 列） | `[已驗證]` 欄位：累計委買委賣筆數與張數、成交筆數、量、值。OpenAPI 給的是前一交易日（收盤 13:30 成交值 660,636 百萬）。盤中的即時版本就是 `indexMeta` | 大盤／偶爾（MCP） | 新端點 |
| 漲跌證券數 OpenAPI | 證交所 `opendata/twtazu_od` | `[已驗證]` **已停更**：出表日期 1150605 | — | 不用 |
| 市場時段 | Yahoo `StockServices.marketTime` | `[已驗證]` 台股、美股的開收盤時刻與狀態（`will_open`）。tickside 已在本機計算，只能當核對 | — | 不需要 |

### 2.6 台指期

| 能力 | 端點 | 驗證與事實 | 畫面／頻率 | 類別 |
|---|---|---|---|---|
| **各月份合約、現貨、試撮、結算** | 期交所 MIS `POST futures/api/getQuoteList` | `[已驗證 2026-12-08]` `MarketType` `0` 是日盤、`1` 是夜盤（data-sources §6 原本是推論）。TXF 回 7 列：現貨（日盤 `TXF-S`、夜盤 `TXF-P`）加 6 個月份（12、1、2、3、6、9 月，代號 `TXFL6-F` 日盤、`TXFL6-M` 夜盤）。欄位有 `CLastPrice`、`CRefPrice`、`CTotalVolume`、`OpenInterest`、`SettlementPrice`、`CTestPrice`／`CTestTime`（試撮）、`CDiff`、`CAmpRate`。日盤 12 月合約 13:44:59 收 39,069、量 98,886 口（16:4x 重查 `CTotalVolume`，和 Yahoo 日 K 相同）；14:51 夜盤試撮 38,999 | 期貨／每天 | 新端點 |
| 13:45–15:00 的空窗 | 同上，或保留 Yahoo 最後的報價 | `[已驗證 2026-12-08 14:51]` Yahoo `WTX&` 仍是 `"-"`，但期交所夜盤列已有參考價 39,043 與試撮價。所以空窗期可以顯示「日盤收 39,069、夜盤參考 39,043、試撮 38,999」 | 期貨／每天 | 新端點 |
| **期現貨價差、近遠月價差** | `stockList` 一次批次 `WTX&`、`WTX@`、`^TWII` | `[已驗證]` 三者可同一請求。12/08 收盤：近一 39,069 − 現貨 38,976.81 = 92.19 | 期貨、置頂／每天 | 有資料缺 UI |
| 委託筆數與口數 | `WTX&` 的 `indexMeta` | 見 2.1 | 期貨／每天 | 有資料缺 UI |
| 小台、微台、電子期、金融期 | `stockList` 的 `WMT&`、`WTM&`、`WTE&`、`WTF&` | `[已驗證]` 有報價與未平倉 | 期貨／每週 | 有資料缺 UI（只缺 instrument 定義） |
| 美股期貨、匯率、費半 | `ES=F`、`NQ=F`、`USDTWD=X`、`^SOX` | `[已驗證]` 同批次可查，14:49 時 ES=F 的時間是 14:39（台北） | 夜盤、置頂／每天 | 有資料缺 UI（M6 的 venue 決定） |

### 2.7 美股

| 能力 | 驗證與事實 | 類別 |
|---|---|---|
| 52 週、市值、本益比、EPS | `[已驗證]` `stockList` 有，core 已解析並在估值區顯示 | 已完成 |
| **盤前盤後價格** | `[已驗證 2026-12-08]` Yahoo 台灣的 `stockList` 只有 `marketState`，帶 `fields=preMarketPrice,postMarketPrice` 不會多欄位；K 線只有正規時段。英文 Yahoo `query1.finance.yahoo.com/v8/finance/chart/AAPL?includePrePost=true` 用 curl 第一個請求就回 **429**，`/v7/finance/quote` 也是 429。[未驗證] 在帶有使用者 cookie 的擴充功能裡是否可用 | 真正的限制（目前來源） |
| 美股新聞 | `[已驗證 2026-12-08]` `/quote/NVDA/news` 的 HTML（499 KB）的 `StreamStore` 有新聞，但抽樣 9 則裡有 4 則是台股大盤新聞，混在一起，而且要解析含 `undefined` 的非 JSON 物件。[未驗證] 是否有只列 NVDA 的 stream | 新端點（脆弱） |
| 營收、行事曆 | Yahoo 台灣的 `revenues` 回 404、`symbolCalendars` 回空 | 不可用 |

### 2.8 搜尋與其他

- Yahoo `StockServices.symbolsInfo;q=2330` `[已驗證]`：回傳 13 筆，含權證（`032330.TW`）與股票期貨選擇權（`WTEOF7;2330C`）。tickside 的搜尋目前用本機證券清單加 Yahoo `AutocompleteService`（美股）；權證、個股期貨要做時才需要。**偶爾。新端點。**
- Yahoo 的報價推播：前端有 `createQuotePush`（protobuf `com.yahoo.twfinance.proto.PushMessage`），但未登入時頁面上的 `quotePushToken` 是 `null`。[推論] 需要登入的 token，不嘗試。

## 3. 衍生與組合的機會

| # | 能力 | 需要的資料 | 計算 | 給擴充功能 | 給 MCP |
|---|---|---|---|---|---|
| 1 | **期現貨價差、近遠月價差、逆價差** | `WTX&`、`WTX@`、`^TWII`（同一批次） | 相減；正負號即正逆價差 | 期貨詳情的一行、置頂卡的副數字 | `get_quotes` 加 `basis` |
| 2 | **期貨委託力道** | `WTX&` 的 `indexMeta` | 委買筆 − 委賣筆、委買口 − 委賣口、每筆平均口數（大單／散單） | 期貨詳情的統計區 | 原始數字加日期時段 |
| 3 | **大盤委買委賣比、鎖漲停家數** | `^TWII`、`^TWOII` 的 `indexMeta` | 委買張 ÷ 委賣張（12/08 收盤 2.13 倍）；鎖漲停 ÷ 漲停 | 大盤的廣度區 | `get_market_overview` 加欄位 |
| 4 | 量比、估計成交量 | 昨量（`previousVolume`）或過去 N 日 5 分 K | 今日累積 ÷ 同時刻平均 | 自選「盤中」欄位 | `get_quotes` |
| 5 | 市值、週轉率 | `t187ap03_L` 的發行股數 × 價格；成交量 ÷ 發行股數 | 2330：2,130 × 25,932,364,970 ≈ 55.2 兆元 | 詳情統計、自選欄位、類股內的市值排序 | 選股欄位 |
| 6 | 台股 52 週高低 | 已有的日 K（361 根 ≥ 250） | 最近 250 根的高低 | 詳情統計（美股已有） | `get_candles` 已可自算 |
| 7 | 本益比河流、殖利率河流 | `perRiver`，或季 EPS × 月 K | 近四季 EPS × 倍數 | 基本分頁的圖 | 評價區間 |
| 8 | 填息進度、殖利率 | `dividendsByYear` 加報價 | 除息前收盤 vs 現價；`recoveryDays` | 基本分頁、除權息列 | 股利歷史 |
| 9 | 族群強弱 | 概念股成分（`getClassQuotes`） | 等權重漲跌、族群內排序（D12） | 類股頁的「概念」分頁 | `get_sector_constituents` |
| 10 | 持股 ETF 反查 | `relatedETFs` | 依比重排序 | 詳情「被哪些 ETF 持有」 | 研究用 |
| 11 | **新高新低家數（廣度）** | 選股器的家數（4 個請求） | 新高 − 新低 | 大盤的廣度區 | 每日快照 |
| 12 | 站上均線比例（D13） | 證交所 `MI_INDEX ALLBUT0999` 每日一份（上市 1,396 檔收盤） | 回補 60 天後每天加一份 | 大盤的廣度區 | 每日快照 |
| 13 | 注意、處置標示 | 4 份 OpenAPI，每天各一個請求 | 代號比對、處置期間內 | 自選列與詳情標題的標籤 | `get_quotes` 的 `flags` |
| 14 | 自選事件行事曆 | 每檔一個 `symbolCalendars` | 依日期合併 | 「本週除息、法說」列表 | `get_calendar` |
| 15 | 盤後零股價差 | MIS `oz` 與收盤價 | 零股價 − 收盤 | 詳情 14:30 後 | — |

## 4. 真正的限制與證據

| 限制 | 證據 | 影響 |
|---|---|---|
| Yahoo 日 K 只有最新 361 根 | `range=5y` 回 400，`periodEnd` 被忽略（2026-12-08） | 長期河流、長期報酬要用週、月 K 或證交所月資料 |
| 成交明細是 5 秒快照，不是逐筆 | `priceByTimes` 的間隔都是 5 秒；2330 一天 3,030 列 | 全天要 101 個請求，只適合「最新 30 筆」或使用者要求時往回翻 |
| 排行只有前 100 名 | `resultsTotal` 固定 100，`offset=100` 回空 | 全市場排序要另外抓全市場資料 |
| 選股器未登入只回 2 筆，部分條件付費 | `screenerResultQuotesTotal` 13 但只回 2 筆；`priceMaUp`（站上均線）等條件的 `isSubscribed` 是 `true` | 只用家數；不繞過登入或付費條件 |
| `stockList` 一次最多約 50 檔 | 50 檔成功、100 檔 400 | 200 檔的清單要 4 個請求（MIS 150 檔一次可以） |
| 美股盤前盤後 | Yahoo 台灣沒有欄位；英文 Yahoo 用 curl 回 429 | 要另找來源（例如需要 cookie 的英文 Yahoo、Nasdaq 公開 API，都未驗證） |
| 特定月份期貨只有期交所 | Yahoo 只有 `&`（近一）、`@`（近二） | M6 的特定月份要接期交所 MIS（POST） |
| 類股指數沒有漲跌家數 | 類股代號的回應沒有 `indexMeta` | 從成分股自算 |
| 概念股排行只有前 5 名 | `categoryRanks` 只回 5 筆，加參數 400 | 全部 101 組的排行要抓成分自算（約 200 個請求），只適合按需 |
| 主要業務只在 HTML | 2 個 JSON 名稱都 400 | 一次 346 KB，只在使用者打開時抓並長期快取 |
| 證交所 `twtazu_od` 停更 | 出表日期 1150605 | 用 `MI_INDEX` 或 `indexMeta` |
| 證交所 OpenAPI 的日資料落後一天 | `STOCK_DAY_ALL`、`MI_INDEX`（OpenAPI）、`MI_5MINS` 在 12/08 14:4x 都是 12/07；同時間 RWD 的 `MI_INDEX?date=20261208` 已有 12/08 | 當天收盤資料用 RWD |

## 5. 建議的下一步

依「使用頻率 × 價值 ÷ 成本」排序。「core／MCP」表示先做成 core 能力並開 MCP 工具，「UI」表示值得做介面。

### 5.1 小而快的改進（資料已有，只缺解析或 UI）

| 排序 | 項目 | 畫面／頻率 | 做法 | 先做 |
|---|---|---|---|---|
| 1 | 自選「盤中」檢視改成批次 | 自選／每天 | 用迷你走勢那個 1 分 K 請求的 `quote`，或 `fetchYahooQuoteExtras` 每 50 檔一批 | UI（core 只要多解析 `quote` 或改呼叫方式） |
| 2 | 期現貨價差與近二月 | 期貨、置頂／每天 | `WTX@` 加進 instrument；價差在 `compute/` | core＋UI |
| 3 | 大盤委買委賣比、鎖漲停家數 | 大盤／每天 | `breadthOf` 多解析 6 個欄位 | core＋MCP＋UI |
| 4 | 期貨委託筆數與口數 | 期貨／每天 | 同一個 `indexMeta`，期貨目前被當成「沒有廣度」丟掉 | core＋UI |
| 5 | 昨量、量比欄位 | 自選、詳情／每天 | 解析 `previousVolume` | core＋UI |
| 6 | 台股 52 週高低 | 詳情／每天 | 已有日 K，自選「52週」欄已在算 | UI |
| 7 | 類股成交比重 | 類股／每天 | 已有 `turnover` | UI |
| 8 | 排行加「上市櫃合併」、漲停打開標示 | 排行／每天 | `exchange=ALL`、`dayHighLimitUp` | core＋UI |
| 9 | 盤後零股 | 詳情／每天 | 解析 MIS `oz/ov/ob/oa` | core＋UI |

### 5.2 中型功能（要接新端點）

| 排序 | 項目 | 畫面／頻率 | 做法 | 先做 |
|---|---|---|---|---|
| 10 | **ETF 預估淨值與折溢價** | 自選、詳情／每天 | MIS `all_etf.txt` 一個請求 374 檔，自選有 ETF 時才抓（A 基本盤裡唯一還沒做的報價類功能） | core＋UI |
| 11 | **基本分頁：月營收、EPS、股利、行事曆** | 詳情／每週 | Yahoo `revenues`、`dividendsByYear`、`symbolCalendars`，打開分頁才抓、長期快取 | core＋MCP 先，UI 隨後 |
| 12 | 注意、處置標示 | 自選、詳情／每天 | 4 份 OpenAPI，每天一次；先量證交所注意股的公布時刻 | core＋UI |
| 13 | 台指期 13:45–15:00 空窗與試撮 | 期貨／每天 | 期交所 MIS `getQuoteList`（同時是 M6 的備援） | core＋UI |
| 14 | 分價量表、最新成交明細 | 詳情／每天 | `priceByVolumes`（1 個請求）、`priceByTimes` 第一頁 | core＋UI |
| 15 | 概念股、集團股 | 類股／每天 | 清單一個 HTML（可寫死後定期比對），成分按需 | core＋MCP＋UI |
| 16 | 本益比河流 | 詳情／每週 | `perRiver` | core＋UI |
| 17 | 市值、週轉率 | 詳情、自選／每天 | `t187ap03_L`（1.3 MB）在背景每週一次，只存代號→股數 | core＋UI |
| 18 | 新高新低家數 | 大盤／每天 | 選股器家數 4 個請求，收盤後一次 | core＋MCP，UI 次之 |
| 19 | ETF 資料卡、持股 ETF 反查 | 詳情／偶爾 | `etfInfo`、`relatedETFs` | MCP 先 |

### 5.3 需要先決定方向的大項

| 項目 | 要決定的事 | 代價 |
|---|---|---|
| 全市場廣度（站上均線比例 D13、全市場排序、自訂排行） | 是否在背景每天抓一份證交所 `MI_INDEX ALLBUT0999`（上市；上櫃的對應報表未驗證），並存在 `chrome.storage.local` | 回補 60 天約 60 個請求、約 15 MB、依目前證交所限流約 2.5 分鐘；之後每天一個 246 KB。只存收盤價的話每天約 20 KB |
| 美股盤前盤後與美股新聞 | 是否接新來源（英文 Yahoo 需要 cookie 與 crumb，或 Nasdaq 等），以及來源的使用條款 | 都還沒驗證；可能要 `credentials: 'include'` |
| 完整的盤中成交明細與自建逐筆分析（大單追蹤） | 只做最新一頁，或在使用者看著詳情頁時持續累積 | 全天 101 個請求；持續累積要每 5–15 秒一個請求，只在詳情頁開著時 |
| 族群輪動（101 組概念股的強弱排行） | 只顯示 Yahoo 的前 5 名，還是自算全部 | 自算約 200 個請求，只能低頻或按需 |
| 用 Yahoo 的非官方基本面端點 | 和既有的 Yahoo 依賴一樣，被收掉時沒有官方替代的部分：股利歷史回到 1992、法說會、河流圖。月營收與 EPS 有證交所與櫃買 OpenAPI 可以備援 | 契約測試要涵蓋 |

## 開放問題

- `priceDiff`（期貨）的確切語意：要在盤中同一時間抓 `WTX&` 與 `^TWII` 比對。
- MIS 的 `pz/ps` 是否就是試撮、`p` 的意義：要在 08:30–09:00 或 13:25–13:30 實測。
- 證交所當天注意股的公布時刻。
- 上櫃對應 `MI_INDEX ALLBUT0999` 的全市場收盤報表（櫃買 RWD）與其歷史長度。
- 美股盤前盤後的可用來源。
