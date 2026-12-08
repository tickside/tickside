# 美股延長交易時段的能力邊界：盤前、盤後與 23/5 夜間時段

探索日期：2026-12-08（週二）台北 16:10–17:20，也就是美東 03:10–04:20。前段在 **23/5 夜間時段**內（上線後第二個夜間時段），後段跨過 04:00 進入**盤前**。

驗證方式：

- 一般請求從 macOS 用 Python `urllib`、Node 24 `fetch` 直接打端點；除了 §2.2 的 crumb 測試，都不帶 cookie。同一主機的請求間隔 2–3 秒，共約 70 個請求。
- 擴充功能環境：在 Playwright 的 Chromium 載入一個只有 `host_permissions` 的 MV3 測試擴充功能（scratchpad，不在 repo），從 service worker 裡 `fetch`。
- 英文 Yahoo 的 crumb：在 Playwright 的一般分頁（`query1.finance.yahoo.com` 同源）裡試一次。

延續 [core-surfaces-frontier.md](core-surfaces-frontier.md) §2.7。那一節「Yahoo 台灣沒有盤前盤後欄位」「英文 Yahoo 用 curl 回 429」的結論沿用。本報告發現 **429 是 curl／Python 的連線指紋造成的，不是 IP 被擋**：同一台機器用 Node `fetch` 或瀏覽器打同一個 URL 都是 200。

## 1. 一句話結論

美股盤前盤後與夜間時段**有免費、不需登入的即時來源**，不再是「真正的限制」：

- **Nasdaq `api.nasdaq.com`**：報價（20 檔一批）、當前時段的 1 分鐘走勢、市場時段表都有，標示為即時（實測可能有數分鐘內的快取，見 §2.2）。
- **CNBC**：報價會把延長時段的價格和正規收盤分開給；1D 與 5D 的分 K 涵蓋夜間、盤前、正規、盤後四段，是唯一有**夜間 OHLCV 分 K** 的免費來源。
- **英文 Yahoo `v8/finance/chart`**：盤前盤後分 K 有 OHLCV，免 crumb；但**沒有夜間的 K 棒**。

這三個來源在擴充功能與 Node 都能用，各有一個環境上的條件（見 §2.5）。

接下來的工作主要在 tickside 自己的模型：

- `MARKETS.us` 要能表達「多段時段，而且夜間時段算**下一個**交易日」。現有的 `locateSession` 把跨午夜的時段算在**開盤那天**，套到美股夜間會算錯（週日晚上算成休市、週五晚上算成交易）。
- 報價要能把「正規收盤」和「延長時段的最新價」並存。

## 2. 能力清單

### 2.1 時段事實（官方來源）

`[已驗證 2026-12-08]`。來源：

- NYSE Regulation〈Extended Hours Trading (Arca Equities)〉監理備忘（2026-11-10，PDF）。
- SEC 核准 Nasdaq 23/5 的公告（Federal Register 2026-04-15，2026-07259）。
- Nasdaq Data News #2026-8（2026-09-24）。
- `api.nasdaq.com/api/market-info` 的實際回應（見 §2.2）。

| 時段（ET） | Nasdaq 的名稱 | NYSE Arca 的名稱 | 交易日（trade date） | 備註 |
|---|---|---|---|---|
| 21:00–24:00 | Night Session（API 叫 `PRE_MID_GT`） | Overnight Trading Session | **下一個日曆日** | 只收限價單；沒有開盤競價，21:00 直接連續撮合 |
| 00:00–04:00 | Night Session（API 叫 `POST_MID_GT`） | 同上 | 當天 | 同上 |
| 04:00–09:30 | Pre-Market（屬 Day Session） | Early Trading Session | 當天 | Arca 的盤前也不收市價單 |
| 09:30–16:00 | Regular Market | Core Trading Session | 當天 | 有開盤、收盤競價 |
| 16:00–20:00 | Post-Market | Late Trading Session | 當天 | |
| 20:00–21:00 | Day-to-Night Pause | 交易暫停 | — | 週一到週四。Nasdaq 在 20:00 取消簿上所有委託 |

- **一週的起訖**：週日 21:00 開始（屬週一的交易日），週五 20:00 結束。**週五晚上沒有夜間時段。**
  - Arca 原文：「NYSE Arca's first trading day of the week will operate from 9 p.m. ET Sunday until 8 p.m. ET Monday」。
- **交易日的切分**：Arca 備忘的表格寫明，12/7 21:00–23:59 的成交，trade date 是 12/8；12/8 00:00–04:00 的成交，trade date 也是 12/8。所以**整段夜間時段都屬於下一個交易日**，只是 21:00–24:00 那一段的執行日期還是前一天。
- **休市日**：
  - Nasdaq：休市「as of 8:00 p.m. ET on the calendar day prior to the closure date」，並在休市日當天 21:00 重新開始（若休市日是週五，延到週日 21:00）。
  - Arca 的例子：元旦是週四時，12/31（週三）盤後做到 20:00，1/1（週四）21:00 開始夜間時段。
  - 換句話說，**休市日前一晚沒有夜間時段；休市日當晚有**（屬下一個交易日）。
- **提早收盤日**：Nasdaq 的規則是同一個日曆日 21:00 照常開始夜間時段，週五的規則同上。`[未驗證]` 提早收盤日盤後時段（13:00 之後）到幾點，兩家的文件沒有讀到。
- **參與的證券**：
  - Arca：「All National Market System ("NMS") securities will be eligible to trade, including all U.S. exchange listed common stocks, ADRs, and ETPs」。
  - Nasdaq：「All NMS Stocks would be eligible to trade during the proposed Night Session」。
  - 所以是**全部上市股票與 ETF 都可以交易**，但「可以交易」不等於「有成交」。`[已驗證 2026-12-08 03:15 ET]` BRK.A 最後一筆成交還停在 12/7 19:31，夜間沒有任何成交；GME、KO、JPM 都有。
- **價格保護**：LULD 的 Overnight Price Bands 是靜態的，等於「官方收盤價或 19:30 前最後一筆整股成交」上下 20%。收盤價 $1 以上的證券最少 ±$3，槓桿 ETP 依倍數放大。夜間不會自動暫停交易，超出範圍的委託會被拒絕。
- **誰能下單**：只有兩家交易所的會員券商。散戶要透過券商，券商不一定開放；這不影響行情資料。
- **行情**：Nasdaq 的核准文件寫明夜間時段的報價與成交都會送進 SIP（consolidated quote/trade）。
- **不參與的交易所**：NYSE 本身（主板）不延長時段，NYSE 上市的股票是在 Arca 等其他交易所做夜間交易。Nasdaq PSX、NYSE Texas 不參與 12/6 的首波上線。

`[已驗證 2026-12-08]` 時段已實際上線：12/6（週日）21:00 起，CNBC 的 AAPL 1 分 K 有夜間成交（第一根 21:00，量 12,057 股），Nasdaq 的 market-info 回 `is235Enabled: true`。

### 2.2 報價來源

#### Nasdaq `api.nasdaq.com`（非官方的網站 API）

所有端點都不需要 cookie 或 token，回應帶 `Cache-Control: no-cache, no-store`。

| 端點 | 內容 | 驗證 |
|---|---|---|
| `GET /api/quote/{SYM}/info?assetclass=stocks\|etf` | 單檔報價。`primaryData` 是**當前時段**的最新價，`secondaryData` 是**上一個正規收盤** | `[已驗證 2026-12-08 03:12 ET]` AAPL：`primaryData` 348.22、−1.24、`"Dec 8, 2026 3:12 AM ET"`、`isRealTime: true`、買賣價與量；`secondaryData` 349.46、`"Closed at Dec 7, 2026 4:00 PM ET"`。`marketStatus` 是 `"Global Trading Session"` |
| `GET /api/quote/watchlist?symbol=aapl%7cstocks&symbol=spy%7cetf…` | **批次報價**，最多 20 檔 | `[已驗證]` 送 25 檔回 20 檔。每筆有 `lastSalePrice`、`netChange`、`lastTradeTimestamp`（`"Dec 8, 2026 3:13 AM ET"`，成交時間，到分鐘）、`lastTradeTimestampDateTime`、`previousClosePrice`、`marketStatus`（`POST_MID_GT`）。**`lastTradeTimestampDateTime` 不是成交時間**：三檔都是同一個值，而且等於請求當下（03:27:09），要用 `lastTradeTimestamp`。資產類別寫錯時的行為見 data-sources §1.4（2026-12-08 05:21 ET 重測：只有全部寫錯才回 400） |
| `GET /api/quote/{SYM}/chart?assetclass=stocks` | **當前交易日**（從前一晚 21:00 起）的 1 分鐘走勢 | `[已驗證]` 夜間時段回 21:00 起的 331 點（AAPL）；04:18 回 21:00 到 04:17 的 387 點，**夜間與盤前是同一條連續的序列**，和官方的 trade date 一致。只有價格，沒有 OHLC；`volumeChart` 的值和價格相同，**不是量**。`x` 是「把美東牆鐘時間當成 UTC」的毫秒數（21:00 ET → `…T21:00:00Z`），解析時要注意 |
| `GET /api/market-info` | 市場狀態與今天各時段的起訖 | `[已驗證]` 回 `marketIndicator: "POST_MID_GT"`、`trade_Date: "2026-12-08"`、`preMidOpeningTime: "Dec 7, 2026 09:00 PM ET"`、`postMidClosingTime: "Dec 8, 2026 04:00 AM ET"`、`preMarketOpeningTime`、`afterHoursMarketClosingTime`、`isBusinessDay`、`is235Enabled: true`。**可以當作美股時段與休市日的官方核對來源** |
| `GET /api/quote/{SYM}/extended-trading?assetclass=stocks&markettype=pre\|post` | 盤前／盤後的逐筆成交（最近 100 筆，或依半小時篩選） | `[已驗證]` `post` 回 12/7 19:59:57 往回的成交（價、股數）；夜間時段時 `pre` 回「This page will resume updating on Dec 8, 2026 04:00 AM ET」。**沒有夜間的版本** |
| `GET /api/quote/{SYM}/historical?assetclass=stocks&fromdate=…&todate=…&limit=…` | 日 K | `[已驗證]` 只有正規時段（12/7 高 352.16、低 345.33，與 Yahoo 的 `regularMarketDayHigh/Low` 相同）。量 30,017,580 |
| `GET /api/quote/{SYM}/realtime-trades` | 正規時段的逐筆 | `[已驗證]` 夜間回「Real-Time trades not available」，但 `topTable` 有 NLS 量 44,553 |

- **跨過 04:00 時的狀態字串**（`[已驗證 2026-12-08 04:02 ET]`）：
  - `market-info` 的 `marketIndicator` 從 `POST_MID_GT` 變成 `Pre Market`（`uiMarketIndicator` 仍是 `"Global Trading Session"`）。
  - `watchlist` 的 `marketStatus` 變成 `"Pre Market"`，價格是盤前價。
  - 但 `info` 的 `marketStatus` 到 04:18 都還是 `"Global Trading Session"`。`[推論]` `info` 用這個字串泛指正規時段以外的所有時段。各端點的狀態字串不一致，**時段要由 tickside 依時間自己判斷**，不要依賴這些字串。
  - `extended-trading?markettype=pre`：04:02 還是「沒有成交」；04:18 有了，`infoTable` 是「Pre-Market Consolidated Last Trade」$348.7、量 31,123、高 $348.71（04:07:31）、**低 $348（02:31:01 AM）**。低點落在夜間，所以這個「盤前」統計**包含夜間時段**。但逐筆列表只到 04:02:05、最新價 348.7，同一時間 `info` 已是 04:18 的 348.48，這個端點落後十幾分鐘，只適合拿盤前高低。
- **價格的範圍**：`isRealTime: true`。`[未驗證]` 是否為全市場合併價：Nasdaq 網站的逐筆頁標示「Nasdaq Last Sale (NLS) Plus Volume」，NLS 原本只含 Nasdaq 自己的成交；但同一時間 Nasdaq 的 JPM（NYSE 上市）每隔幾分鐘就有新價，CNBC（標示 `Last NASDAQ LS`）卻停在 02:49。兩者的成交範圍不同，哪一個是合併價，本次無法確定。
- **漲跌的基準**：`info` 的 `netChange` 是相對**最近一次正規收盤**（348.22 − 349.46 = −1.24）。`watchlist` 的 `netChange` 對這檔也是（−1.2208），但同一筆的 `previousClosePrice` 卻是**再前一天**的收盤 345.87。所以不能自己用 `lastSalePrice − previousClosePrice` 算漲跌。後來發現 `watchlist` 的 `netChange` 對最後成交停在前一晚的冷門股並不是相對最近一次收盤，見 data-sources §1.4。
- **已知的錯值**：
  - `[已驗證]` JPM 的 `info.secondaryData` 回 316.17、+1.39，和 `primaryData` 一模一樣；實際 12/7 收盤是 314.78（CNBC、Yahoo 台灣都是）。**NYSE 上市股票的 `secondaryData` 不可信**。
  - `[已驗證]` `watchlist` 的 `openingPrice`：JPM 344.23、SPY 763.06，和實際價格差 10% 以上，不可用。
  - `[已驗證]` SPY 的收盤：Nasdaq `secondaryData` 721.05，CNBC 與 Yahoo 台灣都是 721.14（Arca 收盤競價的官方收盤價）。`[推論]` Nasdaq 給的是 16:00 的最後一筆，不是官方收盤價。
- **量**：`info.primaryData.volume` 是 `"44,250.050145"` 這種帶 6 位小數的字串；`[推論]` 是 NLS 在當前時段的累積股數，小數是零股或格式問題。
- **延遲與頻率**：Nasdaq 網站寫「This page refreshes every 30 seconds」。`[已驗證]` 03:22:51 抓到的時間戳是 03:22；但 03:27:03 抓到的 AAPL 是 03:24 的 348.20，9 秒後 CNBC 給的是 03:27:12 的 348.54。`[推論]` Nasdaq API 有數分鐘以內的快取，CNBC 較即時；兩者都標成即時。
- **限流**：沒有看到限流標頭。前端是 Akamai，`[已驗證]` **UA 含 `HeadlessChrome` 的請求會一直不回應**（逾時），一般 Chrome UA 立即回 200。
- **CORS**：只對 `Origin: https://www.nasdaq.com` 回 `Access-Control-Allow-Origin`。擴充功能要靠 `host_permissions`。
- `robots.txt` 是 `Disallow: /`。

#### CNBC `quote.cnbc.com` 與 `ts-api.cnbc.com`（非官方）

| 端點 | 內容 | 驗證 |
|---|---|---|
| `GET https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=AAPL%7CJPM%7CSPY&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1` | 批次報價。正規時段的欄位（`last`、`change`、`previous_day_closing`、`volume`）加上 `ExtendedMktQuote` | `[已驗證 2026-12-08 03:14 ET]` AAPL：`last` 349.46（12/7 收盤），`ExtendedMktQuote` 348.24、−1.22、`last_time: "2026-12-08T03:13:11.040-0500"`、量 21,887、`source: "Last NASDAQ LS, VOL From CTA"`。`Access-Control-Allow-Origin: *`、`Cache-Control: max-age=5` |
| `GET https://ts-api.cnbc.com/harmony/app/charts/1D.json?symbol=AAPL` | 1 分 K，OHLCV | `[已驗證]` 1,096 根，**從 12/6 21:00 起，涵蓋兩個夜間時段、盤前、正規、盤後**。`tradeTimeinMills` 是真正的 epoch，`tradeTime` 是美東時間字串。夜間沒有成交的分鐘沒有 K 棒。`[已驗證]` 03:27 抓到的最後一根是 03:18（夜間成交稀疏）；盤前 04:18 抓到的最後一根是 04:16，延遲約 2 分鐘 |
| `…/charts/5D.json?symbol=AAPL` | 5 分 K，5 個交易日 | `[已驗證]` 1,294 根；11/30 起每天有盤前 66 根、正規 78 根、盤後 47–48 根；12/6 起加上夜間 |
| `…/charts/1Y.json?symbol=AAPL` | 日 K | `[已驗證]` 500 根（約 2 年），12/7 那根高 352.16、低 345.33，**只有正規時段** |

- **夜間時段被標成盤前**：`curmktstatus` 與 `ExtendedMktQuote.type` 在夜間都是 `PRE_MKT`，04:00 之後也是 `PRE_MKT`，兩段分不出來。tickside 要自己依時間判斷是夜間還是盤前。
- **跨過 04:00 時價格是連續的**：`[已驗證]` 04:02 時 `ExtendedMktQuote` 已是盤前的價（SPY 725.16，04:02:02），1D 分 K 接著 04:00、04:01 往下長，夜間與盤前在同一個序列。
- **冷門股的延長時段價可能很舊**：`[已驗證]` JPM 的 `ExtendedMktQuote` 從 03:14 到 04:02 都是 02:49 的 315.20；同一時間 Nasdaq 的 JPM 已經是 315.44–315.65。`[推論]` CNBC 只含部分場所的成交，NYSE 上市股票在延長時段的價格以 Nasdaq 為準。
- **漲跌的基準**：`ExtendedMktQuote.change` 是相對**最近一次正規收盤**（348.24 − 349.46 = −1.22）。
- **即時性**：`realTime: "true"`，AAPL 的時間戳比抓取時間早不到 1 分鐘。`[已驗證]` 期貨 `@SP.1` 的 `realTime: "false"`，時間戳晚 10 分鐘。
- **量不可信**：
  - `[已驗證]` 1D 分 K 在盤後有大量異常值：16:01 那根 1,292,246,927 股，之後很多根都是 4,750,xxx 的倍數，盤後合計 20.6 億股。
  - 正規時段加總只有 1,734 萬股，Yahoo 的日量是 2,990 萬。
  - 所以 CNBC 的價可以用，**量只能參考**。
- **Node 要帶 UA**：`[已驗證]` Node `fetch` 的預設 UA（`node`）會拿到 `{}`（200 但沒有資料）；帶任何自訂 UA（例如 `tickside/0.1`）就正常。擴充功能沒有這個問題。
- `quote.cnbc.com/robots.txt` 回 403，查不到政策。

#### 英文 Yahoo `query1.finance.yahoo.com`（非官方）

| 端點 | 是否需要 crumb | 內容 | 驗證 |
|---|---|---|---|
| `GET /v8/finance/chart/{SYM}?interval=1m&range=1d\|5d&includePrePost=true` | 不需要 | OHLCV 分 K 含盤前、盤後；`meta.tradingPeriods`、`meta.currentTradingPeriod` 給各段起訖 | `[已驗證 2026-12-08]` AAPL 5 天：每天盤前 222–271 根、正規 390、盤後 135–179 根。**沒有任何夜間 K 棒**：12/7 最後一根是 19:58:43 |
| `GET /v7/finance/spark?symbols=AAPL,JPM&range=1d&interval=5m&includePrePost=true` | 不需要 | 多檔的走勢與 `meta`，可批次 | `[已驗證]` 一次 2 檔成功；`Cache-Control: public, max-age=300` |
| `GET /v7/finance/quote?symbols=…` | **需要** | `preMarketPrice`、`postMarketPrice`、`marketState` 等 | `[已驗證]` 沒有 crumb 回 401。瀏覽器同源分頁取得 crumb 後是 200：有 `postMarketPrice` 348.7999、`postMarketTime`，**沒有夜間的欄位** |
| `GET /v10/finance/quoteSummary/{SYM}` | **需要** | | `[已驗證]` 401 `Invalid Crumb` |
| `GET /v1/test/getcrumb` | — | 取得 crumb | `[已驗證]` Node 帶 `fc.yahoo.com` 給的 A3 cookie 仍回 429；擴充功能 service worker（無 cookie）回 401 `Invalid Cookie`；只有瀏覽器分頁成功 |

- **`meta.fulldayPrice`**（新欄位）：`[已驗證]` 夜間時段時，chart 與 spark 的 `meta.fulldayPrice` 會跟著夜間價格變（AAPL 348.19 → 348.16，NVDA 133.42 與 Nasdaq 同一時間的價相同）。但：
  - 沒有對應的時間戳，不知道延遲多久；
  - 夜間時段時，`fulldayChange` 的基準是**再前一天**的收盤（NVDA：133.42 − 138.81 = −5.39，而不是相對 12/7 收盤 130.87）。**04:00 一過，基準就換成 12/7 收盤**（AAPL 04:02：348.525、−0.935）。也就是 Yahoo 把夜間時段算在**前一個**交易日，和交易所的 trade date（下一個交易日）相反；
  - 同一時間 `v7/quote` 的 `fulldayPrice` 卻等於正規收盤 349.46。
  - 結論：語意和官方定義不一致，`[推論]` 不建議當作夜間價格的來源。
- **盤前 K 棒的延遲**：`[已驗證 2026-12-08 04:02 ET]` 04:00 一過，`range=1d` 就換成 12/8，AAPL 有 04:00、04:01 兩根，SPY 04:02:24 抓到 04:02:27 的最後一根（進行中的那一根）。所以 Nasdaq 上市股票與 Arca 的 ETF，盤前 K 棒**接近即時**，不是 `exchangeDataDelayedBy` 的 15 分鐘。JPM（NYSE 上市，`exchangeDataDelayedBy: 20`）到 04:18 仍是 0 根，`fulldayPrice` 停在 315.51；同一時間 Nasdaq 的 JPM 是 315.53。`[推論]` NYSE 上市股票的盤前 K 棒有延遲，或要等 NYSE 系統的盤前開始。
- **為什麼前一份報告看到 429**：`[已驗證]` 同一台機器、同一個 URL：curl 與 Python（就算帶瀏覽器 UA 和 A3 cookie）都是 429；Node `fetch` 不帶任何標頭是 200；Playwright 的 Chromium 也是 200。`[推論]` Yahoo 依 TLS／HTTP 指紋擋，不是依 IP。
- **延遲**：`exchangeDataDelayedBy` AAPL 15、JPM 20、SPY 0（與 Yahoo 台灣相同）。`[推論]` 盤前盤後 K 棒同樣有延遲。
- `robots.txt` 是 `Disallow: /`。

#### Yahoo 台灣 `StockServices.stockList`（tickside 現用）

- `[已驗證 2026-12-08 03:1x ET]` 夜間時段時 `marketState` 是 `PREPRE`，價格仍是 12/7 收盤，`regularMarketTime` 是 `2026-12-07T21:00:0xZ`（16:00 ET）。和前一份報告相同，**沒有延長時段的價格**。
- `[已驗證 04:02 ET]` 04:00 之後 `marketState` 變成 `PRE`，價格仍是 12/7 收盤。`[推論]` 依 Yahoo 的慣例，正規時段是 `REGULAR`、盤後是 `POST`、20:00 之後到隔天 04:00 是 `POSTPOST`／`PREPRE`；`marketState` 分不出夜間時段，本次夜間看到的是 `PREPRE`。
- 可以繼續當正規時段的主來源（52 週、市值、本益比都在這裡）。

### 2.3 K 線

| 問題 | 結論 | 驗證 |
|---|---|---|
| 盤前盤後的分 K | **有**：英文 Yahoo v8 chart（1m、5m…，OHLCV，免 crumb）；CNBC 1D（1 分）、5D（5 分） | `[已驗證 2026-12-08]` |
| 夜間時段的分 K | **只有 CNBC 有 OHLCV**；Nasdaq `chart` 有當前交易日（21:00 起，夜間加盤前）的 1 分鐘價格（沒有 OHLC 與量） | `[已驗證]` Yahoo v8 沒有夜間的 K 棒 |
| 夜間時段的歷史 | CNBC 5D 從 12/6 開始有。`[推論]` 能保留到 5 個交易日；更長的要自己累積 | `[已驗證]` 5D 的範圍 |
| 日 K 是否含延長時段 | **不含**。Nasdaq historical、Yahoo（`includePrePost=true` 的日 K）、CNBC 1Y 的 12/7 高低都是 352.16／345.33，等於正規時段 | `[已驗證]` |
| 日 K 的量 | 各來源略有差異：Nasdaq 30,017,580、Yahoo 日 K 29,988,900、Yahoo 報價 29,904,146、CNBC 29,713,783 | `[已驗證]` 都是正規時段的合併量，`[推論]` 差在收盤競價與更正成交的處理 |
| Yahoo 台灣 `ApacLibraCharts` | 只有正規時段（前一份報告） | 沿用 |

### 2.4 匯率與美股期貨（M6 的懸案）

| 代號 | 來源 | 驗證 |
|---|---|---|
| `USDTWD=X` | Yahoo 台灣 `stockList` | `[已驗證 2026-12-08]` 有價格（32.967、`regularMarketTime` 08:19Z），但**偶爾整筆回 `price: null`**：11 次請求裡 2 次，不論單獨查或和股票、期貨一起查都會發生；兩次請求間的價格也可能不同（32.967／32.981）。queries 要把 `null` 當作「保留上一次的值」 |
| `USDTWD=X` | 英文 Yahoo v8 chart | `[已驗證]` 1 分 K 486 根，`regularMarketPrice` 32.967，`currentTradingPeriod` 是 GMT 的整天 |
| `TWD=` | CNBC | `[已驗證]` 32.969、`realTime: "true"` |
| `ES=F`、`NQ=F` | Yahoo 台灣 `stockList` | `[已驗證]` 7,256、7,231.25（前日結算）、`exchangeDataDelayedBy: 10`、`marketState: "REGULAR"`（CME 幾乎 23 小時交易） |
| `ES=F` | 英文 Yahoo v8 chart | `[已驗證]` 5 分 K 38 根（當天 CME 交易日從 18:00 ET 起） |
| `@SP.1`、`@ND.1`、`@DJ.1` | CNBC | `[已驗證]` 7,256.50、`realTime: "false"`，時間戳晚 10 分鐘 |
| `US10Y` | CNBC | `[已驗證]` 5.008%、`realTime: "true"` |

- 結論：**資料不是問題**，Yahoo 台灣就夠，懸的只是 venue。`[推論]` 匯率與期貨的「交易中」判斷不適合套 `us` 的時段：CME 期貨是週日 18:00 到週五 17:00 ET、每天 17:00–18:00 休息；外匯是週一到週五 24 小時。

### 2.5 在擴充功能與 Node（MCP）裡是否可行

| 來源 | MV3 擴充功能（service worker，只有 `host_permissions`） | Node 24 `fetch`（MCP） | 需要的條件 |
|---|---|---|---|
| Nasdaq `api.nasdaq.com` | `[已驗證]` 有畫面的 Chromium：200。**headless Chromium：`Failed to fetch`** | `[已驗證]` 200，不必帶任何標頭 | Akamai 擋 `HeadlessChrome` UA。使用者的 Chrome 沒有影響；但 `pnpm smoke` 這類 headless 測試會失敗，要知道原因。偽造 UA 屬於繞過機器人偵測，不做 |
| CNBC `quote.cnbc.com`、`ts-api.cnbc.com` | `[已驗證]` 200（headless 也可以） | `[已驗證]` 要帶自訂 UA，否則回 `{}` | 帶誠實的 UA，例如 `tickside/版本` |
| 英文 Yahoo v8 chart、spark | `[已驗證]` 200（headless 也可以） | `[已驗證]` 200 | 無 |
| 英文 Yahoo v7 quote、quoteSummary（crumb） | `[已驗證]` service worker 沒有 cookie 時 `getcrumb` 回 401 | `[已驗證]` `getcrumb` 回 429 | `[推論]` 擴充功能要用 `credentials: 'include'` 帶使用者自己的 Yahoo cookie，或用 `chrome.cookies` 讀；MCP 端沒有可靠的路。代價高，而且 v7 也沒有夜間欄位，**不值得** |

`[已驗證]` 這三個 API 主機的 `robots.txt` 都是 `Disallow: /`（CNBC 的回 403）。tickside 現用的 Yahoo 台灣 `_td-stock/api` 也是非官方介面，風險等級相同：個人使用、低頻、批次，符合現有的使用政策段落（data-sources「來源的使用政策」）。`[未驗證]` Nasdaq 與 CNBC 網站使用條款的確切文字（`www.nasdaq.com` 的條款頁抓取逾時）。

## 3. 衍生與組合的機會

### 3.1 能力

| # | 能力 | 需要的資料 | 計算 | 給擴充功能 | 給 MCP |
|---|---|---|---|---|---|
| 1 | **延長時段報價**（盤前、盤後、夜間） | Nasdaq `watchlist`（20 檔一批），備援 CNBC `restQuote` | 價格、相對正規收盤的漲跌、時間戳、目前時段 | 自選列的第二行、詳情標題下的「盤前 348.22 −0.35%」 | `get_quotes` 加 `extended: { session, price, change, time }` |
| 2 | **目前時段與今天的時段表** | Nasdaq `market-info` | 直接用；與本機 `MARKETS` 的計算結果互相核對 | badge、輪詢的開關 | `get_market_status` 加美股的子時段 |
| 3 | **全時段分時圖** | CNBC 1D（1 分 OHLCV，含夜間）；或 Yahoo v8 `includePrePost`（無夜間） | 依時段分段著色；正規收盤畫成基準線 | 美股詳情的分時圖加「延長時段」切換 | `get_candles` 加 `sessions: 'regular' \| 'extended' \| 'all'` |
| 4 | **跳空的預估** | 延長時段價格加正規收盤 | （夜間或盤前的價 − 收盤）÷ 收盤 | 開盤前的自選排序 | 研究用：盤前漲跌與開盤後走勢的關係 |
| 5 | **夜間時段的流動性** | CNBC 1D 的夜間 K 棒、Nasdaq 的 NLS 量 | 夜間量 ÷ 正規量；夜間價差（買賣價） | 詳情的提示：「夜間量很少，價格參考性低」 | 夜間的價量統計 |
| 6 | 台股盤中看美股 | 冬令（美東標準時間，差 13 小時）：台股盤中 09:00–13:30 是美東 20:00–00:30，09:00–10:00 是暫停，10:00 之後是夜間時段。夏令（差 12 小時）：台股盤中是美東 21:00–01:30，**整段都在夜間時段** | 自選裡的美股在台股盤中也會動 | 台股盤中自選裡的美股也要輪詢 | — |
| 7 | 美元計價換算 | `USDTWD=X` | 價 × 匯率 | 持股（M6） | `get_quotes` 的台幣換算 |

第 6 點是 23/5 對 tickside 最大的實際影響：以前美股在台灣白天是收盤狀態，**現在台股盤中大部分時間美股都在交易**。時間換算是確定的；使用者會不會在意夜間的價格是 `[推論]`。

### 3.2 對 tickside 模型的影響 `[推論]`

#### 時段表

現有的 `TradingSession` 只有 `name`、`open`、`close`。`locateSession` 把跨午夜的時段算在**開盤那天**（台指期的夜盤是這樣：週五 15:00 開的夜盤屬於週五）。美股夜間剛好相反：

| 情境 | 正確 | 現有邏輯套到美股的結果 |
|---|---|---|
| 週日 21:00 | 交易中（屬週一） | 週日不是交易日 → 休市（錯） |
| 週一 02:00 | 交易中（屬週一） | 時段在週日開始 → 休市（錯） |
| 週五 21:00 | 休市 | 週五是交易日 → 交易中（錯） |
| 週六 02:00 | 休市 | 時段在週五開始 → 交易中（錯） |
| 休市日前一晚 21:00 | 休市 | 交易中（錯） |
| 休市日當晚 21:00 | 交易中（屬下一個交易日） | 休市（錯） |

選項：

- **A. 時段加一個「屬於哪個交易日」的欄位**（例如 `tradingDay: 'open' | 'next'`），`locateSession` 依此檢查「開盤日」或「下一個日曆日」是否為交易日。台指期維持 `open`，美股夜間用 `next`。改動小，和 `marketDate` 的語意一致。**建議**。
  - 「下一個日曆日」要跳過週末嗎？不用：週日晚上的下一天就是週一；週五晚上的下一天是週六，不是交易日，剛好得到「休市」。休市日的情境也一樣成立。
- B. 把時段改成以交易日為單位的絕對區間清單（例如由 `tradingDays()` 產生）。比較通用，但改動大，現在沒有需要。
- C. 用 Nasdaq `market-info` 直接當真相。省事，但沒有網路就不知道時段，而且違反「沒有啟用的功能不能產生執行成本」（每次判斷都要打請求）。適合拿來**核對**本機計算，而不是取代。

時段的內容（ET）：`夜間 21:00–04:00（next）`、`盤前 04:00–09:30`、`盤中 09:30–16:00`、`盤後 16:00–20:00`。20:00–21:00 不列成時段，自然就是「暫停」。

#### 「交易中」的定義

`marketPhase` 現在只有 `trading: boolean` 加一個標籤。延長時段要分清楚兩件事：

- **價格會不會動**（要不要輪詢）：四段都會動。
- **是不是正規時段**（漲跌、K 線、成交量、提醒的基準）：只有盤中是。

選項：

- A. `TradingSession` 加 `kind: 'regular' | 'extended'`。`isQuoteWindow` 看全部時段；`marketPhase` 的標籤直接用時段名稱（`夜間`、`盤前`、`盤中`、`盤後`），另外回傳 `regular: boolean`。**建議**。
- B. 延長時段只在使用者開啟「顯示延長時段」時才算進 `isQuoteWindow`。這符合「沒有啟用的功能不能產生執行成本」：沒有美股自選的人不必在台灣白天輪詢。可以和 A 一起做。

#### 報價：正規收盤與延長時段的價格分開

市場慣例（Yahoo、Nasdaq、CNBC、Robinhood 都是）：

- 主數字是**正規收盤價**與當天正規時段的漲跌；
- 另外一行顯示「盤前／盤後／夜間 價格、相對正規收盤的漲跌、時間」。

選項：

- A. `Quote` 不動，另加 `extended?: { session: '夜間' | '盤前' | '盤後'; price; change; time }`，由 services 從 Nasdaq（或 CNBC）合併進來。漲跌的基準用**最近一次正規收盤**（三個來源都這樣算）。**建議**。
- B. 盤前盤後時把 `Quote.price` 換成延長時段的價格。簡單，但收盤價會從畫面消失，K 線、漲跌幅與提醒的基準都會亂掉。不建議。

`mergeNewer` 是用 `time` 判斷新舊；`extended` 要有自己的 `time`，不要混進 `Quote.time`。

#### 夜間時段的價格算哪一天

- 夜間價格的漲跌基準是「前一個正規收盤」，這點三個來源一致。
- 但夜間屬於**下一個交易日**：12/7 21:00 的成交是 12/8 的交易。`marketDate('us', 12/7 21:00 ET)` 應該回 12/8，現在的實作回 12/7。只有在日期會被拿來比對時才有影響，例如「今天的 K 棒」與提醒的「今天已觸發」。

#### badge 與提醒的選項

- **badge**：
  - A. 只看正規時段（現狀）。延長時段的變動不反映在 badge。
  - B. 延長時段也反映，但用不同的樣式區分（例如數字前加點）。
  - C. 由使用者在設定裡選。
  - 建議先做 A，等 UI 上有延長時段的報價後，再依使用感受決定要不要 B。
- **價格提醒**：
  - A. 只在正規時段觸發。最保守，夜間流動性低，價格容易被單筆成交拉動。
  - B. 每條提醒可以勾「含延長時段」，預設關閉。`[未查證]` 印象中券商的條件單多半預設只在正規時段，要明確選才會延伸，本次沒有查證。
  - C. 延長時段一律觸發。
  - 建議 B，預設關閉。
  - 「今天已觸發」的「今天」要用 `marketDate`（夜間算下一個交易日），不然 12/7 21:00 觸發的提醒，到 12/8 盤中會再觸發一次。
- **K 線類的條件**（均線、突破）：只用正規時段的 K 線。日 K 本來就不含延長時段（§2.3）。

## 4. 真正的限制與證據

| 限制 | 證據 | 影響 |
|---|---|---|
| 沒有確定是全市場合併的夜間價格 | CNBC 標示 `source: "Last NASDAQ LS"`，JPM 的價停在 50 分鐘前；Nasdaq 的價較新，但來源範圍沒有文件。SIP 的合併行情要付費 | 對流動性高的股票與 ETF 足夠；冷門股的延長時段價格可能是很久以前的，**要把成交時間顯示出來** |
| 英文 Yahoo 沒有夜間資料 | v8 chart 沒有夜間 K 棒；v7 quote 只有 `postMarketPrice`；`fulldayPrice` 語意不明 | 夜間只能用 Nasdaq 或 CNBC |
| 英文 Yahoo 的 crumb 在 MCP 拿不到 | Node 帶 A3 cookie 仍回 429；擴充功能要靠使用者的 Yahoo cookie | 不使用需要 crumb 的端點 |
| Nasdaq 在 headless Chromium 不能用 | `HeadlessChrome` UA 的請求逾時 | 只影響自動化測試；契約測試在 Node 跑沒問題 |
| CNBC 的量有錯值 | 1D 盤後有 12.9 億股一根的 K 棒 | 價格可用，量不可用 |
| 夜間的長期歷史 | CNBC 只給到 5D；日 K 都不含延長時段 | 長期的夜間統計要自己每天存 |
| 都是非官方介面 | 三個主機的 `robots.txt` 都禁止爬蟲 | 隨時可能改格式；要有 schema 驗證、契約測試與備援 |

## 5. 建議的下一步（依價值與成本排序）

1. **`MARKETS.us` 改成多段時段，加上「屬於下一個交易日」與「正規／延長」兩個屬性**（§3.2 的 A）。
   - core，純函式加測試；不打任何新端點。
   - 先做，因為輪詢、badge、提醒、MCP 的 `get_market_status` 都依賴它。
   - 測試要包含：週日 21:00、週五 21:00、休市日前一晚與當晚、夏令時間切換的那個週日。
   - 可以用一次 Nasdaq `market-info` 的實際回應核對。
2. **Nasdaq 來源模組**：`watchlist`（報價，20 檔一批）與 `market-info`。
   - core 加 MCP。新的 host permission：`https://api.nasdaq.com/*`。
   - 要處理：資產類別（`stocks`／`etf`）寫錯會被拒（行為見 data-sources §1.4）；漲跌要用自己的正規收盤算（data-sources §1.4）；`$` 與千分位字串；`openingPrice` 不要用。
   - 資產類別可以從 Yahoo 台灣 `stockList` 的 `holdingType` 取得：`[已驗證]` AAPL、JPM 是 `EQUITY`，SPY 是 `ETF`（ES=F 是 `FUTURE`、USDTWD=X 是 `CURRENCY`）。`[未驗證]` ADR、封閉式基金、槓桿 ETN 在 Nasdaq 那邊算 `stocks` 還是 `etf`。
3. **報價加 `extended` 欄位並顯示**：自選列的第二行與詳情標題。值得做 UI，這是使用者裁決的必做項目。
4. **CNBC 當備援，並提供全時段分時圖**：`restQuote` 是 Nasdaq 的報價備援；`1D.json` 給詳情的「延長時段」分時圖，這是唯一有夜間 OHLC 的來源。Node 端要帶 UA。
5. **提醒的「含延長時段」選項**與 `marketDate('us')` 的夜間規則。（2026-12-08 完成，規則見 ADR 0016「提醒」）
6. **`USDTWD=X`、`ES=F` 的 venue 決定**（M6）：資料已經可用，只差模型。`[推論]` 可以給一個 `fx`、`cme` 之類的 venue，或一個不參與交易時段判斷的「參考指標」類別。
7. 不建議：英文 Yahoo 的 crumb 流程、`meta.fulldayPrice`。

## 6. 開放問題

- 提早收盤日（感恩節隔天、平安夜、7/3）盤後時段到幾點，夜間時段在同一天 21:00 照常開始嗎？兩家的文件只讀到 Nasdaq「同一個日曆日 21:00 恢復」。實際驗證要等 2026-12-24。
- 21:00–24:00（`PRE_MID_GT`）時，Nasdaq `info` 的 `marketStatus` 與 CNBC 的 `curmktstatus` 是什麼字串，本次沒有看到。
- Nasdaq `watchlist` 在正規時段與盤後的 `marketStatus` 字串（本次只看到 `POST_MID_GT` 與 `Pre Market`）。
- Nasdaq `chart` 在正規時段與盤後是否也延續 21:00 起的同一條序列，或改成只有正規時段。
- NYSE 上市股票在英文 Yahoo 的盤前 K 棒何時出現（04:18 還沒有）。
- Nasdaq 與 CNBC 是否有我們沒遇到的限流門檻。本次每個主機十幾個請求，沒有被擋。
