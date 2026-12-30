# 免費資料來源目錄

本文列出所有不用付費、不用登入就能取得的資料端點。

- 大部分是**非官方、沒有文件**的介面，格式可能改變，也可能被限流。
- 擴充功能只要在 `host_permissions` 列出主機，就能跨網域請求，不受 CORS 限制。
- 驗證方式：從 macOS 用 `curl` 直接打端點（不帶 cookie）。這只能證明端點「可以」被呼叫，不代表在插件裡的長期穩定性。

## 1. 即時報價

### 1.1 證交所 MIS：`getStockInfo.jsp`

```
GET https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_2330.tw|otc_6488.tw|tse_t00.tw&json=1&delay=0&_=<timestamp>
```

- **tickside 的用法**：只在 Yahoo 失敗時用它報台股（[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)）。
- **驗證**：[已驗證 2026-12-03] 上市、上櫃個股、加權指數 `tse_t00.tw`、櫃買指數 `otc_o00.tw`、寶島指數 `tse_FRMSA.tw` 都有回應。多檔股票用 `|` 串在同一個請求。
- **代號格式**：`{tse|otc}_{代號}.tw`。
- **代號不存在**：[已驗證 2026-12-23] 不是空陣列，而是一列佔位資料 `{"tv":"-","s":"-","c":"","z":"-"}`，沒有 `ex`、`ch`；`rtcode` 仍是 `0000`。core 把 `c` 是空字串的列當成查無此檔，不算讀不懂。Yahoo `stockList` 則是直接少回那一檔，單獨查時回 `[]`。
- **回應**：`msgArray[]`，每檔一個物件。常用欄位如下（含意依實際回應比對）：

| 欄位 | 意義 | 備註 |
|---|---|---|
| `c` / `n` / `nf` | 代號 / 簡稱 / 全名 | |
| `ex` / `ch` | 市場（tse/otc）/ 頻道（`2330.tw`） | `${ex}_${ch}` 可當每檔的 key |
| `z` | 最新成交價 | [已驗證 2026-12-10 盤中] **盤中大多是 `-`**，只有剛好在快照時刻成交的那幾檔才有值（此時 `trade.t` 等於快照時間）。core 的取法是 `z → trade.z → pz`，都沒有就視為今日尚無成交 |
| `y` | 昨收（參考價） | |
| `o` / `h` / `l` | 開 / 高 / 低 | |
| `v` | 累積成交量（張） | |
| `tv` | 當盤成交量 | [推論] |
| `u` / `w` | 漲停 / 跌停價 | |
| `a` / `f` | 五檔賣價 / 賣量，用 `_` 分隔 | [推論] 鎖跌停時的市價委賣與 `b` 相同，以 `0.0000` 排在第一檔，未實測 |
| `b` / `g` | 五檔買價 / 買量，用 `_` 分隔 | [已驗證 2026-12-07 盤中] 市價委買以價格 `0.0000` 排在第一檔，常見於鎖漲停：3051 `b=0.0000_21.0500_…`、`g=1668_188_…`（市價 1668 張、漲停價 188 張）；沒有市價單時第一檔就是漲停價（2314）。tickside 解析成 `price: 'market'` 的一檔，錄製回應見 `packages/core/tests/fixtures/mis/stock-info-limit-up.json` |
| `t` / `tlong` | 成交時間字串 / 毫秒時間戳 | 可用 `tlong` 防止舊快照覆蓋較新的資料 |
| `trade{}` | `z` 價、`t` 時間、`v` 量、`ft` | [已驗證 2026-12-10 盤中，22 檔熱門股] **不是最後一筆成交**，可能舊好幾分鐘：2454 的 `trade` 停在 10:33:16 的 3,785，到 10:42 五檔已是 3,765／3,770、Yahoo 3,765；3008 落後 17 分鐘、差 50 元；同一輪有 8–9 檔落後超過 60 秒。`v` 大多是 1–4 張。2026-12-04 記成「真正的最後成交價」是錯的。確切語意不明。tickside 因此改以 Yahoo 為台股報價主來源（[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)） |
| `pz`、`ps` | 試撮的價與量 | [已驗證 2026-12-10 11:12 盤中，處置股，單日觀測] 處置股在兩次撮合之間 `ts` 是 `1`，`pz` 是試撮價，和最後一筆成交（`trade`）不同（華通 `pz` 225.5、`trade` 225），撮合後 `z` 等於 `trade`。一般股盤中都是 `-`。[推論] 開盤前（08:30–09:00）還沒有成交時只有 `pz`：2026-12-10 08:30 的 00632R 提醒以 10.31（−9.40%）觸發，當時 core 的取價是 `z → trade.z → pz`。**`pz` 不是成交價**，core 已不拿它當價格（報價與盤中零股都是） |
| `ts` | 試算中 | [推論，同上的觀測] `1` 時 `pz`／`ps` 有試撮的值；處置股兩次撮合之間、一般股盤中為 `0` |
| `p` | [推論] 處置等級 | [已觀測 2026-12-10] 一般股 `0`；第一次處置的華通、兆赫、驊陞、美吉吉是 `2`，第二次處置的聯茂、高力是 `4`。和撮合間隔的對應沒有查證 |
| `oz` / `ov` / `ob` / `oa` / `ot` | **盤後零股**的成交價 / 成交股數 / 最後買價 / 最後賣價 / 撮合時間 | [已驗證 2026-12-08] 和證交所 `TWT53U` 相同：2330 成交 42,794 股、價 2,140、買 2,140、賣 2,145、`14:30:00`。盤後零股的價格範圍「同當日普通交易」，也就是以當日開盤參考價（同一列的 `y`）為基準（[證交所 introduce008](https://www.twse.com.tw/downloads/zh/trading/introduce/introduce008.pdf)，2005 年的說明，當時幅度是 7%，現行普通交易是 10%），所以漲跌對 `y`；[推論] 上櫃適用同樣的規則，沒有找到櫃買中心的出處。當晚實測成交價不一定等於收盤或參考價（2454：`y` 3,725、`z` 3,775、`oz` 3,780）。`TWT53U` 本身沒有漲跌欄。日期取同列的 `d`（`20261208`）。[已觀察 2026-12-07 11:04，3 檔] 當天撮合前沒有 `oz`、`ov`、`ot` 這些鍵，不會留著前一天的值（`tests/fixtures/mis/stock-info-limit-up.json`）；[已驗證 2026-12-09 08:30–09:00，2330，7 次] 開盤前也沒有這些鍵。[已驗證 2026-12-09，2330，每分鐘一次] 14:25 起先出現 `ob`／`oa`（2,125／2,130）、`oz` `"0.0000"`、`ov` `"-"`、`ot` `14:25:00`（撮合前的揭示，core 的 `positive` 把 0 當成沒有成交）；撮合結果 `ot` `14:30:00`、`oz` 2,130、`ov` 38,380 股在 14:31:14 還沒有，14:32:14 才讀到，所以「14:31 後每分鐘重問一次」是必要的。core 以 `d` + `ot` 標時間，讓畫面看得出是哪一天 |
| `d` | 交易日 `YYYYMMDD` | |

- **快照落後且會倒退**：[已驗證 2026-12-10 10:37–10:44 盤中，單日觀測] 快照時間（`%`、`tlong`）比牆上時間落後約 10 秒到 2 分鐘（10:37:43 讀到 10:35:56）；連續請求時會倒退，例如 2330 的 `v` 從 11,129 變回 11,118 張、快照從 10:42:36 退回 10:42:05。同一時間 Yahoo `stockList` 只落後 2–6 秒，成交量一路遞增。[推論] MIS 背後有多台伺服器，各自延遲不同。沒有跨日觀測，不知道是不是常態。
- **偶發空回應**：[已驗證 2026-12-04] 連續請求時偶爾回傳空 body，會被當成 `parse` 錯誤，下一次輪詢就會恢復。
- **限流**：證交所實際的封鎖門檻未知。core 保守地自我限制為「任意 5 秒內最多 4 次」，所有 MIS 請求排成單一佇列（`data/sources/mis/client.ts`）。

- **盤中零股 `getOddInfo.jsp`**：[已驗證 2026-12-08] 同樣的 `ex_ch` 格式、同樣的欄位，不需要 cookie；但 `v` 與五檔的量單位是**股**（2330 當日累計 1,980,708 股、最後成交 2,140、第一檔買 2,135 × 2,024 股）。`y` 是盤中零股的參考價（昨收）。上市、上櫃、ETF 都有。core：`data/sources/mis/odd-lot.ts`、`services/odd-lot.ts`。[已驗證 2026-12-09，2330] 13:30:00 之後不再變動（最後 `z` 2,115、`v` 1,596,302 股），一直到 14:45 都是同樣的值。

### 1.2 證交所 MIS：ETF 淨值 `all_etf.txt`

```
GET https://mis.twse.com.tw/stock/data/all_etf.txt?_=<timestamp>
```

- **tickside 的用法**：`data/sources/mis/etf-nav.ts`。
- **回應**：`a1[]` 每個發行商一組，`a1[].msgArray[]` 每檔一列，約 65 KB、374 檔（2026-12-08）。不需 cookie。
- **欄位**：[已驗證 2026-12-08，和 MIS 成交價與自算折溢價核對]

| 欄位 | 意義 | 驗證 |
|---|---|---|
| `a` / `b` | 代號 / 名稱 | |
| `c` / `d` | 已發行受益權單位總數 / 與前日差異數 | [已驗證 2026-12-08] 0050 為 26,618,500,000、+21,000,000，和元大 0050 PCF（2026/12/09 公告、計算基準日 12/8）的「已發行受益權單位總數」「與前日已發行單位差異數」相同 |
| `e` | 發行商比較用的市價 | 0050 91.30、00878 28.50，都等於 MIS 的 `z` |
| `f` | 預估淨值 | |
| `g` | 折溢價 %，即 `e ÷ f − 1` | 0050 (91.3 ÷ 91.23 − 1) = 0.08 % |
| `h` | 前一次公告的淨值 | 新上市還沒估值的寫「未結出」，其餘欄位都是空字串（00423A、00425A）。[已驗證 2026-12-08 20:30] 收盤當晚還沒換成當天的：0050 的 `h` 仍是 91.31，元大 16:00 已在 PCF 公布 12/8 淨值 91.23。[已驗證 2026-12-09，每 10 分鐘一次，單日觀測] **隔天早上才換**：12/9 08:30 仍是 91.31，08:40 讀到 91.23（`j` 08:39:30）；12/10 10:11 讀到 90.44（12/9 淨值）。所以收盤後到隔天約 08:40 之間，`h` 都是前一天的淨值 |
| `i` / `j` | 日期 `YYYYMMDD` / 時間 | 元大收盤後停在 13:30:45；多數發行商收盤後仍持續更新時間 |
| `k` | 分類 | [未驗證] 值為 1–4，意義不明，core 不用 |

- **格式不一致**：數字有的是 number，有的是字串，有的有千分位（富邦 `"1,969,040,000"`）；發行商之間 `rtCode`／`rtcode`、`userDelay` 的型別也不同。
- **不分市場**：檔案沒有寫 ETF 在上市還是上櫃（00679B 等債券 ETF 在櫃買），core 用代號比對呼叫端給的 id。

### 1.3 Yahoo 股市：`StockServices.stockList`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.stockList;fields=avgPrice%2Corderbook;symbols=2330.TW
```

- **tickside 的用法**：
  - 台股、期貨與美股報價的主來源（`packages/core/src/data/sources/yahoo/stock-list.ts`，[ADR 0018](../decisions/0018-taiwan-quotes-from-yahoo.md)）。
  - [已驗證 2026-12-10 盤中，審查時實測 3 檔] 今天還沒成交的台股，`price`、`regularMarketTime`、`limitUpPrice`、`limitDownPrice` 都是 `"-"`（MIS 同時有漲跌停價），所以 tickside 在第一筆成交前沒有漲跌停價。`regularMarketTime` 是最後一筆成交的時間，冷門股會比現在早很多（9941A 在 10:53 時是 09:20:38），不能當成「現在」用。
  - [已驗證 2026-12-10 13:23–13:44，6 檔，單日觀測] **收盤集合競價**：
    - 13:25–13:30 的試撮期間，`price` 停在連續交易的最後一筆（2330 13:24:58 的 2,120），不跟試撮價；同時 MIS 的 `z` 是最後成交、`pz` 是試撮價（2,105），`ts=1`。
    - 收盤撮合的結果多數在 13:30:00 就有（2330 2,110、00632R、華通），但 **2454 晚了約 14 分鐘**：13:43:31 仍是 13:24:59 的 3,815、5,387 張，13:44:33 才變成 3,795、5,897 張（MIS 在 13:30:59 已有）。所以台股收盤後輪詢到 13:50（`MARKETS` 的 `quotePadding.after` 20 分鐘）。
    - MIS 收盤後也會倒退：13:31:45 又回到 13:29:58 的試撮快照。
  - [已驗證 2026-12-10 11:12–11:14 盤中，6 檔處置股] **`price` 只跟著成交，不跟試撮**：華通 11:12:19 撮合出 224，Yahoo 的 `price`、`volumeK`（7,531 → 7,595）跟著變，之後一分多鐘都停在 224，同時 MIS 的試撮價是 225.5；高力撮合出 1,245，Yahoo 比 MIS 早一步更新。開盤前（08:30–09:00）也不給試撮價，見下一點；收盤前見上一點。
  - [已觀測 2026-12-24 盤前，經 MCP，[issue #6](https://github.com/tickside/tickside/issues/6)、[#8](https://github.com/tickside/tickside/issues/8)，單日] **開盤前不是同時換日**：08:25 上市股票的 `price` 仍是前一交易日收盤（`regularMarketPreviousClose` 是再前一日的），指數、上櫃股票與 ETF 已經沒有 `price`、`regularMarketPreviousClose` 換成前一交易日收盤；08:36 一組概念股（上市、上櫃都有）全部沒有價格。
  - [已驗證 2026-12-28 07:30–09:05，每 5 分鐘一次，10 檔，單日觀測] **來源分批清除，08:27 起全部沒有價格，直到開盤**：08:17 以前都是前一交易日（12/24）的收盤；指數、0050、00679B、3324、6488 在 08:17–08:22 之間清掉，2330、2317、1101、8069 在 08:22–08:27 之間清掉，所以不是單純依上市、上櫃分批。清掉的同時 `regularMarketPreviousClose` 換成 12/24 的收盤。08:27–08:57 的 7 次取樣 `price` 都是空的，**沒有試撮價**；09:02 已是當天的成交。
- **[已驗證 2026-12-03] 細節**：
  - 回應順序和請求順序不一定相同。
  - 美股有 `exchangeDataDelayedBy: 15`（延遲 15 分鐘），台股與期貨為 0。
  - 台股的 `volume` 單位是股；期貨的 `volume` 與 `orderbook[].bidVol` 單位是口。
  - 數字欄位 `raw` 是字串（例如 `"2315"`）。沒有值時是 `"-"`，例如美股與指數沒有 `limitUpPrice`。
  - 美股指數 `^GSPC`、`^IXIC`、`^DJI`、`^SOX` 都查得到。
- **驗證**：[已驗證 2026-12-03]
  - 可查：台股 `2330.TW`、上櫃 `.TWO`、指數 `^TWII` / `^TWOII`、期貨 `WTX&`（15:00 後有夜盤報價）、美股 `AAPL`。
  - 這個 JSON 端點直接支援美股，不必爬報價頁的 HTML。
- **回應欄位**：
  - 價格：`price`、`change`、`changePercent`、`bid` / `ask`、`regularMarketOpen` / `DayHigh` / `DayLow` / `PreviousClose`
  - 漲跌停：`limitUp` / `limitDown`（布林）、`limitUpPrice` / `limitDownPrice`
  - 量與金額：`volume`（股）、`previousVolume`、`turnoverM`（百萬元）、`avgPrice`
  - 內外盤：`inMarket`（內盤）/ `outMarket`（外盤）、`inMarketPercentage`
  - [已驗證 2026-12-04] 這些統計欄位**不是** `{ raw, fmt }` 物件，而是字串或數字，不適用時為 `"-"` 或 `null`：
    - `avgPrice`（字串，期貨為 `"-"`）、`turnoverM`（百萬元，字串）、`sectorName`。
    - `inMarket` / `outMarket` 的單位是「原始成交量單位的千分之一」：台股是張（與 `volumeK` 相同），期貨是千口（`57.305` = 57,305 口）。內盤 + 外盤 ≈ `totalMarketVolK`，略小於總量。
      - [已驗證 2026-12-09 盤中，單日觀測] 台股的差額整天固定：2330 從 09:00 到 10:20 的四次記錄，`volumeK` − (`inMarket` + `outMarket`) 都是 1,722–1,723 張。[推論] 差額就是 09:00 開盤集合競價的成交量（不能判定內外盤）；沒有另外查到這筆競價量來核對。
      - [已驗證 2026-12-09 盤中，單日觀測] 期貨 `WTX&` 的差額不固定：09:00 是 0.29 千口，10:20 增加到 0.54 千口。[推論] 盤中還有其他無法判定內外盤的成交（例如組合單），原因沒查。
    - [已驗證 2026-12-08，單次觀測] 收盤後晚間的值和另一套看盤軟體（券商 App）不同：2330 在 23:16 是內盤 8,983、外盤 24,363（合計 33,346，總量 36,557）；同一天 21:14 擴充功能顯示約 1.9 萬／1.7 萬，該軟體 21:46 是 18,823／17,734（合計正好等於總量）。
    - [已驗證 2026-12-09，每 10 分鐘一次，單日觀測] **2330 的內外盤在 13:30 收盤那一刻跳一次，之後到 23:58 都不再變**：13:20 是 6,354／8,212，13:30 變成 7,187／15,665，也就是 13:20–13:30 增加的 8,286 張（含 13:25–13:30 收盤集合競價）有 7,453 張算進外盤。14:40 起 `volumeK` 多了 31 張（盤後定價交易），內外盤不變。晚間沒有再改，12/8「晚間某個時刻改變」沒有重現。
      - [推論] Yahoo 把收盤集合競價大多算成外盤，該軟體則把全部成交量分進內外盤（合計等於總量），兩邊口徑不同；12/8 21:14 擴充功能看到的 1.9 萬／1.7 萬接近該軟體，原因沒查清楚（可能是當天收盤後 Yahoo 晚一點才併入收盤競價）。沒有 12/9 該軟體的數字可以核對。
      - 影響：收盤後的內外盤比會明顯偏向外盤（12/9：外盤 68.5%，盤中 13:20 是 56.4%）。
      - 沒有客觀標準：內外盤依每筆成交的主動方歸類，集合競價（開盤、收盤，處置股的分盤撮合）一次撮合、沒有主動方，證交所也不公布內外盤（MIS 沒有這個欄位），所以各家看盤軟體自訂。使用者裁決（2026-12-10）：照用 Yahoo 的數字，只在 hover 說明（`PressureBar.vue`、自選「外盤比」）；收盤後很少看，處置股也不必另外處理。
    - 期貨有 `openInterest`（未平倉，口，字串）。
    - [已驗證 2026-12-09 盤中，單日觀測] 期貨的 `priceDiff`（字串）**不能當期現價差用**：它和同一個回應裡的 `WTX&` 價格減 `^TWII` 價格差了 4–43 點，正負也會不同（09:00 是 −266.66 對 −270.66；10:00 是 +66.76 對 +23.81；10:10 是 +4.04 對 +44.34；10:20 是 −32.68 對 −8.67）。[推論] Yahoo 用的是兩邊不同時刻的價格。tickside 的期現價差自己用同一批報價計算（`compute/`），不讀這個欄位。
    - 美股有 `epsTrailingTwelveMonths`、`trailingPE`、`marketCap`（如 `"3.636T"`）、`fiftyTwoWeekHigh` / `fiftyTwoWeekLow`；台股這些欄位為 `null`。
    - tickside 用法：`fetchYahooQuoteExtras`，詳情頁每 15 秒（盤中）。
  - 五檔：`orderbook[]`，每檔有 `bid`、`ask`、`bidVol`、`askVol`、`bidVolK`、`askVolK`
    - [已驗證 2026-12-10 盤中，4 檔漲停股] 市價委託排在第一檔，`bid` 是字串 `市價`（量和 MIS 的 `0.0000` 檔相同：3715 是 9,125 張）；鎖漲停時賣方各檔是 `-`。core 解析成 `price: 'market'`，錄製回應見 `packages/core/tests/fixtures/yahoo/stock-list-limit-up.json`
    - [已驗證 2026-12-11 11:33 盤中，3 檔跌停股] **鎖跌停時的市價委賣不是標 `市價`，而是 `ask: "-"` 帶量**，排在第一檔：2465 第一檔 `-`／366 張、再來 95.4／121 張，同一分鐘 MIS 是 `a=0.0000_95.4000_…`、`f=370_120_…`；3189 `-`／598 張（MIS 599）。沒有市價單時第一檔就是跌停價（4722）。空的檔位也是 `-`，但量是 0。core 把第一檔的 `-` 帶量也解析成 `price: 'market'`；錄製回應見 `stock-list-limit-down.json`。在這之前（ADR 0018 改用 Yahoo 以後）跌停股的市價委賣都被略過。
  - 其他：`sectorName`、`marketStatus`、`exchange`（TAI / TWO / TFE / NMS…）、`holdingType`、`openInterest`（期貨）
  - **指數專屬 `indexMeta`**（`^TWII`、`^TWOII`，不用另外指定 fields 也會回傳）：見 §8.1，含漲跌家數。
- **批次**：[已驗證 2026-12-03] `symbols=` 用逗號分隔可一次查多檔，例如 `symbols=^TCMI,^TWII,2330.TW` 回傳 3 筆。[已驗證 2026-12-08] 上限依檔數而定、不是 URL 長度：70 檔正常、75 檔以上 HTTP 400（64 檔長代號也正常）。core 保守地每 50 檔切一個請求（`STOCK_LIST_BATCH`）。

### 1.4 Nasdaq：`api.nasdaq.com/api/quote/watchlist`（美股延長時段）

```
GET https://api.nasdaq.com/api/quote/watchlist?symbol=aapl%7cstocks&symbol=spy%7cetf
```

- 非官方的網站 API，不需要 cookie 或 token。調查與其他端點見 [us-extended-hours-frontier.md](us-extended-hours-frontier.md) §2.2。
- **每檔要帶資產類別**（`stocks` 或 `etf`），一個請求最多 20 檔（送 25 檔回 20 檔）。
- [已驗證 2026-12-08 05:21 ET] **資產類別寫錯時**：
  - 只有部分寫錯：`rCode: 200`，寫對的照常回傳，寫錯的列在 `status.bCodeMessage`（`"Symbol not exists or bad symbol. SPY"`）。
  - 全部寫錯：`rCode: 400`、`data: null`，`bCodeMessage` 逐檔列出。
  - 這和 frontier 調查時記下的「寫錯任何一檔整批 400」不同，[推論] 是 400 只出現在全部寫錯的情況。
  - core 的做法：先當 `stocks` 查，被拒的改用 `etf` 重查一次，並記住每檔的類別（`data/sources/nasdaq/watchlist.ts`）。
- 欄位：
  - `lastSalePrice`（`$348.5298`）。
  - `lastTradeTimestamp`（`Dec 8, 2026 5:21 AM ET`）是成交時間，到分鐘。`lastTradeTimestampDateTime` 是請求時間，每列相同，不能用。
  - **漲跌欄位都不能直接用**：
    - `netChange` 的基準是「最後一筆成交所屬交易日」的前一個收盤，不一定是最近一次正規收盤。[已驗證 2026-12-08 05:31 ET，reviewer 對照 Yahoo] AAPL、NVDA、SPY 這類盤前有成交的，基準是 12/7 收盤；NVR、MKL、BRK.A 這類最後成交停在 12/7 19:30 的，`lastSalePrice` 等於 12/7 收盤，`netChange` 卻是 12/7 全天的漲跌（NVR −98.26，基準是 12/4 收盤）。[推論] 整段盤後（16:00–20:00）每一檔的 `netChange` 都是「全天漲跌加上盤後變動」，尚未在盤後實測。
    - `previousClosePrice` 也不可靠：12/8 盤前 SPY 回 728.08，實際 12/7 收盤 721.14。`openingPrice` 不可用。
    - core 的做法：只取價格與成交時間，漲跌由 `services/quotes` 用 Yahoo 的正規收盤自己算；Yahoo 的報價不是這筆成交之前的最近一次收盤時（例如 16:00 後 Yahoo 還延遲在盤中），就不附延長時段價格。
  - `volume` 是前一個正規交易日的量（AAPL 30,017,583，和 12/7 日 K 相同）。
  - `assetClass` 回 `STOCKS` 或 `ETF`。
- 最後成交可能落在更早的時段：12/8 盤前時，BRK.A 的最後成交是 12/7 19:31，價格等於 12/7 收盤；NVR、MKL 等冷門股停在 19:30，同樣等於收盤。[推論] 19:30 這筆可能不是真實成交（夜間價格帶取參考價的時間），未驗證。core 依成交時間判斷屬於哪個延長時段（這幾檔會標「盤後」、漲跌 0）；落在正規時段的不附。
- Node 端不必帶任何標頭；headless Chromium 會被擋（frontier §2.5）。
- tickside 用法：`fetchNasdaqExtended`（ADR 0016）。MCP 由 `services/quotes` 在美股正規時段以外附到報價的 `extended`，整段查詢共用 3 秒期限；擴充功能用獨立的 query（`queries/extended-quotes.ts`），延長時段每 30 秒。某批失敗只少那一批。資產類別以 Nasdaq 回應的 `assetClass` 為準才記住；兩種類別都被拒的代號一小時內不再查。

## 2. 走勢與 K 線

### 2.1 Yahoo 股市：`FinanceChartService.ApacLibraCharts`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/FinanceChartService.ApacLibraCharts;period=d;symbols=%5B%222330.TW%22%5D
```

- **`symbols` 參數**：JSON 陣列，可一次查多檔，整個自選清單可以放進同一個請求。
- **一檔不認得，整批 404**：[已驗證 2026-12-21] `["2330.TW","2314.TW"]`（2314 當天終止上市）、`["2330.TW","NVDA","9999.TW"]` 都回 404 `{"message":"request failed"}`，2330 也拿不到。`stockList` 不會這樣，只是少回那一檔。core 的 `fetchYahooCandles` 在一次呼叫第一次遇到 404 時，先查加權指數 `^TWII` 確認 Yahoo 正常：這個也 404 就當作 Yahoo 故障，照常拋出、什麼都不記住；正常的話才把這批拆半重查，找出不認得的代號並略過，之後一小時內不再放進請求。要的代號全部都不認得時，拋出帶 `reason: 'unknown-instrument'` 的錯誤，擴充功能顯示「可能已下市或暫停交易」（不是所有 Yahoo 的 404 都這樣說）。
- **回應**：`[{ symbol, chart: { meta, timestamp[], indicators.quote[0]{open,high,low,close,volume} } }]`。
- **[已驗證 2026-12-03] 各 period 實測**（2330.TW）：

| period | 筆數 | 涵蓋範圍 |
|---|---|---|
| `1m` | 266 | 當日 09:00–13:30 |
| `5m` | 432 | 約 7 個交易日 |
| `d` | 361 | 約 1.5 年（2025-06 起） |
| `w` | 361 | 2019-12 起 |
| `m` | 361 | 1996-12 起 |

- **[已驗證 2026-12-03] 其他 period 與市場**：

| 代號 | period | 筆數 | 涵蓋範圍 |
|---|---|---|---|
| 2330.TW | `15m` | 378 | 約 1 個月 |
| 2330.TW | `30m` | 369 | 約 2 個月 |
| 2330.TW | `60m` | 365 | 約 3.5 個月 |
| AAPL | `d` | 501 | 約 2 年（美股比台股多） |
| AAPL | `1m` | 391 | 美股一個完整交易日 |
| WTX&（台指期近一） | `d` | 107 | 2026-07 起，[推論] 連續月合約只有約 5 個月歷史 |
| WTX& | `1m` / `5m` | 148 / 486 | 當日夜盤 15:00 起 / 約 3 天 |

- **期貨空窗時的分時**：[已驗證 2026-12-10，14:38／14:43／14:52／14:59／15:02 各抓一次，單日觀測] `WTX&` 的 `1m` 在 14:38 還是整個交易日（前一晚 15:01 起到日盤 13:45）；14:43 起已換到下一個交易日（`tradingPeriods` 從當天 15:00 起），`timestamp` 是空陣列，`previousClose` 換成日盤結算價 38,968；15:02 夜盤有成交後才有 K 棒。`5m` 跨好幾天，空窗時仍有剛收的日盤：把 12/9 15:05 到 12/10 13:45 的 5 分 K 加總，開 38,669、高 39,736、低 38,527、量 107.103 千口，和 14:38 `stockList` 報價的開高低量完全相同；其中日盤（08:50–13:45，60 根）的量 58.646 千口等於期交所日盤 14:38 的 `CTotalVolume` 58,646。擴充功能的分時圖在期貨 `1m` 為空、報價的成交在一個已經收盤的盤時，改用 `5m` 畫那一盤（`IntradayPanel.vue`）。

- **5 分 K 的涵蓋與單位**：[已驗證 2026-12-04 17:30，週五盤後] `2330.TW` 的 `5m` 回傳 432 根，涵蓋 11/25–12/4 共 8 個交易日，每天 54 根（最後一根是 13:30）。台股的量單位是**張**，每天加總等於日 K 的量（12/4 都是 26,667）。可以用來算「過去 N 日同一時刻的累積量」（量比）。
- **期貨與美股的量單位**：[已驗證 2026-12-07 11:37 盤中] `WTX&` 的 K 線量單位是**千口**：日 K 的量 `99.44`，同一時間 `stockList` 報價的量是 99,442 口；5 分 K 也一樣（`0.401`）。`fetchYahooCandles` 會換算成口，與報價和 `MARKETS.fut.volumeUnit` 一致。美股的 K 線量單位是股（NVDA 日 K 341,870,600，報價 345,830,899）。
- **分 K 的時間戳記是 K 棒的結束時間**：[已驗證 2026-12-07 11:57 盤中，`^TWII` 與 `2330.TW` 相同]
  - 1 分 K 第一根是 09:01；5 分 K 是 09:05；30 分 K 是 09:30；60 分 K 是 10:00。
  - 盤中最後一根是還沒走完的 K 棒，時間標在它的結束時刻：11:57 查詢時，5、30、60 分 K 的最後一根都標 12:00。
  - [已驗證 2026-12-10] 期貨 `WTX&` 也是結束時間（日盤第一根 08:46）。**美股不同，1 分 K 以開始時間標記**：`AAPL` 第一根是 09:30（量 1,552,018，是開盤競價的量），最後一根 16:00（量 0、價格等於收盤），共 391 根。5 分 K（09:30 起 78 根加 16:00）與 60 分 K（09:30、10:30…15:30 加 16:00）也是開始時間。core 的 `intradayBarLabel`（`domain/candle.ts`）記下這個差異，分時圖跟著即時報價推動最後一根時用它（`compute/live-bars.ts`）。
  - 收盤日的最後一根是 13:30。60 分 K 共 5 根：10:00、11:00、12:00、13:00、13:30，最後一根只有 30 分鐘。
  - 日、週、月 K 不受影響，只取日期。
- **日 K 沒有還原現金股利**：[已驗證 2026-12-22] 00919、0056 在 2026 年 9、10 月的日收盤和證交所原始收盤完全相同，期間各除息一次（9/16、10/22）。美股的分割有還原（NFLX 在 2025-11 的 1 拆 10 沒有跳空）。
- **除息當天報價的昨收仍是前一天的收盤，漲跌停卻以參考價計算**：[已驗證 2026-12-22] 1727、4562、6924 當天除權息，`stockList` 的昨收是 62.4、28、119.5（參考價 60.99、26.7、117.33），跌停價 54.9、24.05、106 都低於昨收的九成；沒有除權息的 8 檔沒有這個情形。
- **指數的 K 線量是成交值（百萬元）**：[已驗證 2026-12-07 盤中] `^TWII` 日 K 當日的量 495,802，同時間 `stockList` 的 `turnoverM` 是 496,278；`^TWOII` 是 93,118 對 93,183，差距來自兩次查詢的時間差。
  - 12/4 的值是 852,666，證交所 `FMTQIK` 的全市場成交金額是 883,371 百萬元。[推論] 指數的成交值只計入指數成分股，不含 ETF 等其他證券，所以略小。
- **批次上限**：[已驗證 2026-12-03] 一個請求放 50 檔日 K 可以正常回傳 50 筆。實際上限未測，所以 `fetchYahooCandles` 每 50 檔切一個請求。[已驗證 2026-12-28] 全市場 1,992 檔日 K 共 40 個請求，依現有限流 12.3 秒、傳輸 6.0 MB，全部 200；60 分 K 11.5 秒。
- **日 K 和交易所收盤一致**：[已驗證 2026-12-28] 三個交易日、兩所全部普通股，收盤全部相同，開高低每天 0–6 檔差一檔左右。成交量上櫃相同，上市中位數是交易所的 0.986–0.990，最低 1% 的股票 0.79–0.93（[推論] Yahoo 不含鉅額等交易）。用在 [ADR 0030](../decisions/0030-market-history-from-yahoo.md)。
- **觀察**：
  - 台股日、週、月 K 都固定回傳 361 筆，美股日 K 則是 501 筆。[推論] 伺服器依市場設定了不同的筆數上限。
  - 15、30、60 分 K 有原生 period，不必從 1 分 K 聚合；1 分 K 只有當日，自行聚合只適合做 3 分、10 分這類非標準週期。
  - 有完整 OHLC，可以畫 K 棒、算技術指標。
  - 日線最長只有約 1.5 年，長週期指標（例如 240 日均線）的資料仍夠用；要更長的日線得另找來源。

- [已驗證 2026-12-04 16:07，週五夜盤] **期貨夜盤的分 K 時間戳記被標成「下一個交易日的前一個日曆日」**：週五 15:01 的 `WTX&` 1 分 K 回傳成 12/6（週日）15:01；`meta.tradingPeriods` 也從週日 15:00 開始。
  - [推論，未在平日夜盤實測] 週一到週四的夜盤，前一個日曆日就是實際日期，所以不受影響；週五與假日前的夜盤才會被標到非交易日。
  - tickside 的處理：`compute/futures-night.ts` 的 `realignNightBars` 把起始日不是交易日的夜盤 K 棒移回前一個交易日（只用在期貨的分鐘週期；MCP 經由 core 的 `services/candles.ts`，擴充功能在 `queries/candles.ts` 的 `select`）。錄製的回應在 `packages/core/tests/fixtures/yahoo/chart-1m-fut-friday-night.json`。

- [已驗證 2026-12-07 15:21，週一夜盤] **期貨日 K 在夜盤開始後就多一根下一個交易日的 K 棒**：`WTX&` 日 K 最後一根是 12/08（開 39,041，量 1,761 口），12/07 那根已經收完。也就是夜盤算在下一個交易日的日 K 裡，和期交所的交易日定義一致。
  - tickside 的處理：MCP `get_candles` 的 `lastBarInProgress` 把日期在今天之後的 K 棒也算成進行中（`apps/mcp/src/views.ts`）。

- [已驗證 2026-12-07 盤中，台灣時間；美股週五已收盤] **美股的週 K、月 K 末尾多一根最新交易日的 K 棒**：
  - `AAPL` 週 K 最後三根是 11/23、11/30（週一 00:00 美東）、12/4（週五 16:00 美東，收盤時刻）。12/4 那根的收盤 345.87 和 11/30 那根相同，量只有當天的 34.4M，11/30 那根是整週的 199.4M。`MSFT`、`^VIX` 一樣；月 K 是 12/1 與 12/4 兩根。
  - 台股（`2330.TW`、`WTX&`）的週 K 以該週最後交易日標記，沒有重複。
  - tickside 的處理：`normalizeCharts` 對週、月 K 把落在同一週（週一起算）或同一月的末尾 K 棒併回前一根：高低點與收盤延伸，量保留整個週期的值。錄製的回應在 `packages/core/tests/fixtures/yahoo/chart-w-us-aapl.json`、`chart-m-us-aapl.json`。
  - [推論，未在美股盤中實測] 美股盤中時，週期那根可能還沒包含當天，量會少算當天的部分。

### 2.2 Yahoo 股市：搜尋 `AutocompleteService`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/AutocompleteService;query=<關鍵字>
```

- **用途**：把代號或名稱轉成 Yahoo symbol。
- **回應**：`ResultSet.Result[]`，每筆有 `symbol`、`name`。
- **驗證**：[未驗證]

## 3. 新聞

| 端點 | 說明 |
|---|---|
| `https://tw.stock.yahoo.com/rss?s=2330.TW` | RSS XML，用正規表示式解析 `<item>`，快取 10 分鐘 |
| `https://tw.stock.yahoo.com/quote/{sym}/news` | 爬 HTML 中的 `root.App.main` JSON，取 `StreamStore`。比較脆弱 |
| `https://tw.stock.yahoo.com/_td-stock/api/resource/ApacStreamService;...` | 期貨新聞。參數要先從期貨頁 HTML 的 `YDC-Stream` 設定組出來 |

- [已驗證 2026-12-04] RSS `rss?s=` 收 `2330`、`2330.TW`、`6488.TWO`、`0050` 都回傳 20 則；`NVDA`、`WTX&` 回傳 0 則（feed 本身仍是合法的 RSS）。
  - 標題與摘要包在 CDATA 裡；標題常用全形空白（U+3000）當分隔，解析時不能把它併成半形空白。
  - `content-type: text/xml`，沒有 CORS 標頭；擴充功能有 host 權限，所以可以直接抓。
- [已驗證 2026-12-04] 英文 Yahoo Finance 的 `feeds.finance.yahoo.com/rss/2.0/headline?s=NVDA` 回 404，美股與期貨新聞目前沒有找到可用的免費 JSON／RSS 來源，候選見 §10。
- tickside 用法：`packages/core/src/data/sources/yahoo/news.ts`（用正規表示式解析，因為 service worker 沒有 `DOMParser`），只有台股與 ETF；詳情頁捲到新聞區才抓，10 分鐘內不重抓。

## 4. 證交所 OpenAPI（盤後、靜態資料）

主機：`https://openapi.twse.com.tw/v1/`

| 路徑 | 內容 | 驗證 |
|---|---|---|
| `exchangeReport/STOCK_DAY_ALL` | 上市個股日成交（可當股票清單） | [已驗證 2026-12-21] 1,405 列，是**前一交易日**有成交的證券。所以終止上市的股票在下市當天仍在清單裡：台揚 2314 於 2026-12-21 終止上市（證交所 `company/suspendListingCsvAndHtml`），12/18 是最後交易日；12/21 盤中這份清單仍是 12/18 的資料、列有 2314，Yahoo `stockList` 卻已經回空陣列、K 線回 404，MIS 回的那一列各欄都是 `-`。終止上市名單：`www.twse.com.tw/rwd/zh/company/suspendListingCsvAndHtml?type=html`（終止上市日期、公司名稱、代號），tickside 未使用 |
| `exchangeReport/BWIBBU_ALL` | 本益比、殖利率、淨值比 | [已驗證 2026-12-04] 約 1,087 列、110 KB；`Date` 是民國年 `1151203`，為前一交易日收盤計算；無值為空字串；欄位 `PEratio`、`DividendYield`（%）、`PBratio`；ETF 不在其中 |
| `opendata/t187ap03_L` | 上市公司基本資料（含發行股數） | 未驗證 |
| `exchangeReport/TWT48U_ALL` | 除權除息預告 | [已驗證 2026-12-04] 約 64 列，涵蓋前後數週（含剛過去的日期）；`Exdividend` 為 息／權／權息；`CashDividend`（元／股，未定時為空）、`StockDividendRatio`（股／股）、`SubscriptionRatio` 與 `SubscriptionPricePerShare`（現金增資）|
| `exchangeReport/MI_MARGN` | 融資融券 | [已驗證 2026-12-03] 200，約 470 KB |
| `fund/T86_ALL` | 三大法人 | [已驗證 2026-12-03] **已失效**，302 轉到 404 頁 |

- [已驗證 2026-12-23 16:04–16:12，單次觀測] `BWIBBU_ALL` 與櫃買 `tpex_mainboard_peratio_analysis`（本益比、殖利率、淨值比）的日期仍是前一個交易日 12/22，整份同一天；當天的幾點出現沒有量過。

### 4.1 證交所網站 RWD JSON（OpenAPI 沒有的資料）

```
GET https://www.twse.com.tw/rwd/zh/fund/T86?date=20261202&selectType=ALLBUT0999&response=json
```

- 三大法人買賣超日報。
- [已驗證 2026-12-03]
  - 帶前一交易日 `20261202` 時回傳 `stat: "OK"` 與資料。
  - 當日 15:00 左右查詢回「沒有符合條件的資料」，[推論] 資料在收盤後稍晚才公布。

```
GET https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261204&response=json
```

- 三大法人買賣金額的全市場合計（上市）。
- tickside 用法：`packages/core/src/data/sources/twse/institutional-totals.ts`（大盤總覽）。
- [已驗證 2026-12-07]
  - **不帶 `dayDate` 時回傳最新一個已發布的交易日**，`date` 欄位是 `20261204` 這種格式。
  - 帶上還沒發布的日期（12/7 12:25 查當天）或休市日（12/6），都回傳 `stat: "很抱歉，沒有符合條件的資料!"`，沒有 `data`。tickside 把這種情況當成「沒有資料」，不當成錯誤。
  - 欄位：`單位名稱`、`買進金額`、`賣出金額`、`買賣差額`，單位是元，數值是帶千分位的字串。
  - 列：自營商（自行買賣）、自營商（避險）、投信、外資及陸資（不含外資自營商）、外資自營商、合計。
  - 12/4：外資 −412.2 億、投信 +74.1 億、合計 −387.3 億。
  - [已驗證 2026-12-07] 也有週、月合計，一個請求一週或一個月，欄位相同，區間寫在 `title`（`115年11月30日至115年12月04日 …`）。例：`type=week&weekDate=20261130`（回傳 11/30–12/04）、`type=month&monthDate=20261101`（回傳整個 11 月）。
  - [已驗證 2026-12-07，reviewer 與主 agent 實測] **週合計只認該週的第一個交易日**：
    - `weekDate=20260929`（週二，週一 9/28 休市）回 9/29–10/02；同一週的 `20261001`、`20261002` 都回「沒有符合條件的資料」。
    - `weekDate=20260928`（休市的週一）也沒有資料，所以拿週一去查，遇到週一休市的週會整週漏掉。
    - `weekDate=20261207`（今天週一，當天的日報已經公布）回的是**上一週** 11/30–12/04。
    - tickside 的週錨點是「該週第一個交易日」（`domain/report-periods.ts`，需要休市表），並核對回傳的區間是否在錨點那一週內，不在就當成沒有資料（`spanWithin`）。休市表沒列到的停市日（例如颱風假）如果剛好是週一，那一週會缺（推論，沒有實測）。
  - [已驗證 2026-12-07] 本月的月合計落後日報：`monthDate=20261201` 回 12/01–12/04，不含已公布的 12/07。[推論] 一期剛結束時，週、月合計也可能還缺最後幾天，所以只有涵蓋到該期最後一個交易日的報表才算定案（`services/institutional-totals.ts` 的 `isFinalReport`），其他的不要永久快取。
  - 起點那一週、那一月只有部分日子的資料。tickside 不列「開始於來源起點之前」的週與月（週從 2004-04-12、月從 2004-05 起），避免把部分合計當成整期。
  - [已驗證 2026-12-07] **舊年份格式不同**，抽樣的列名：
    - 2004-04-07：自營商、投信、外資、合計。
    - 2010-03-04、2012-05-02：自營商、投信、外資及陸資、合計。
    - 2015-01-05：自營商（自行買賣）、自營商（避險）、投信、外資及陸資、合計。
    - 2018-01-02 起：再多「外資自營商」，外資列改名「外資及陸資(不含外資自營商)」。
    - 確切的改版日沒有找；tickside 依列名辨識（`data/sources/institutional-rows.ts`），沒有的列是 `null`。
  - 歷史從 2004-04-07 開始（chips-frontier §2 Q2；2026-12-07 再查 `dayDate=20040405`、`20040406` 都沒有資料，但 `weekDate=20040405` 有 04/05–04/09 的週合計）。一次只能查一天，`twseLimiter` 每 10 秒 4 個請求，所以 20 天約 50 秒、一年日資料約 10 分鐘；長區間要用週、月合計。
  - [已驗證 2026-12-09，每 5 分鐘一次，單日觀測] **當天的日報約 15:00–15:05 公布，晚上會再修正**：15:00 還是 12/8，15:05 已有 12/9；晚上投信從 +19.92 億改成 +21.49 億（合計 −354.94 → −353.37 億）。修正發生在 19:10–19:45 之間（筆電休眠，抓不到更準的時間）。同一段時間櫃買的投信也從 +23.95 億改成 +22.44 億。所以當天的大盤法人金額在晚上之前都可能再變。
  - [已驗證 2026-12-24，[issue #5](https://github.com/tickside/tickside/issues/5)] **修正可以更晚，也不只投信**：12/23 的上市數字在當晚 19:36 仍是外資 +103.90、投信 −77.19、合計 −32.04 億（和媒體報導一致），隔天 08:25 已是外資 +104.37、投信 −95.12、合計 −49.49 億；10:1x 直接查 `BFI82U` 相同。自營商沒變。修正的確切時刻不知道（19:36 到隔天 08:25 之間）。
  - [已驗證 2026-12-24 15:00 到 12-25 09:00，每 10 分鐘一次，單日觀測] **12/24 只在晚上修正一次，午夜之後沒有再變**：上市投信 −27.09 → −49.90 億（合計 246.59 → 223.79），在 19:41–19:51 之間；櫃買投信 −38.37 → −57.31 億（三大法人合計 28.84 → 9.90），在 19:31–19:41 之間。外資與自營商沒變。12/28 07:32–09:02 再讀 12/24 的數字仍相同。20:11–20:46 筆電休眠沒有取樣，前後的數字一樣。12/09 兩邊的投信一增一減，12/24 兩邊都減少，所以不能說成上市、上櫃之間的歸屬調整；原因不明。
  - tickside 用法：`fetchTwseInstitutionalSpan`（週、月），`services/institutional-totals.ts` 的 `fetchInstitutionalHistory` 依期間往回翻頁。
  - [已驗證 2026-12-07] 找過能一次查一段區間的來源：Yahoo 大盤法人頁（`/institutional-trading`）的 HTML 內嵌 `StockInstitutionalTradingStore`，上市（`TAI`）、上櫃（`TWO`）各 30 天，百萬元，12/04 外資 −41,218 百萬與 BFI82U 一致。但 16:30 時最新只到 12/04（證交所已有 12/07），而且要解析約 250 KB 的 HTML；6 個猜測的 JSON 資源名稱都回 400。所以沒有採用，只留作「一次補 30 天」的備案。

```
GET https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261201&response=json
```

- 大盤每日成交統計，一次回傳整個月。
- [已驗證 2026-12-07] 欄位：日期（民國年）、成交股數、成交金額（元）、成交筆數、發行量加權股價指數、漲跌點數。

### 4.2 證交所休市日：RWD JSON

```
GET https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?date=20260101&response=json
```

- [已驗證 2026-12-04] 依年份查詢，回傳 `{ stat: "ok", fields: [日期, 名稱, 說明], data: [[ISO 日期, 名稱, 說明], ...] }`。
- 清單同時列出長假前後的「最後交易日」「開始交易日」，**這兩種是交易日**，要排除；名稱含「市場無交易，僅辦理結算交割作業」的日子不交易。
- 尚未公布的年份回傳 `stat: "ok"`、空的 `data`（實測 2028）。12 月時已可查到次年（2027）。
- [已驗證 2026-12-07] **只查得到 2021 年以後**：2021 有 27 筆、2022 有 20 筆；2020、2015、2010、2004 都是 `stat: "ok"` 加空的 `data`，看起來和「沒有休市日」一樣，不能當成那年沒放假。擴充功能與 MCP 只載入今年與明年（MCP 的法人歷史另載前一年），所以往回翻法人歷史時，更早的年份都沒有休市表：
  - 日資料遇到平日休市，多一個回空的請求，那天不列。
  - 週資料錨點可能落在休市的週一，證交所會回空的。`fetchInstitutionalReport` 對已結束的週，會改用同一週的下一個工作日重查（颱風假也靠這個）。
  - 結束在不知道的休市日的週、月，`isFinalReport` 靠「結束超過 7 天」判定為定案，不會每次都重抓；結束超過 7 天、仍沒有資料的期間（`isSettledPeriod`），也不必再查。
- [已驗證 2026-12-07，reviewer 實測] **2020 年以前有星期六補行交易**：`BFI82U type=day&dayDate=20181222`（星期六）回 `stat: "OK"`。`periodAnchors('d')` 只列平日，所以日歷史會缺這些日子；週、月合計由交易所計算，不受影響。2021 年起的休市表是否列出補行交易日、補行交易是否已經停止，都還沒查。
- OpenAPI 版 `openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule` 只回傳單一年份（2026-12 時已是 2027 年），而且不能指定年份，所以不用。
- tickside 用法：查今年與明年，期貨與台股共用（[推論] 期交所休市日與證交所一致，尚未逐日核對）。美股休市日依 NYSE 規則在本機計算（`domain/us-holidays.ts`）。

## 5. 櫃買中心 OpenAPI

主機：`https://www.tpex.org.tw/openapi/v1/`

| 路徑 | 內容 | 驗證 |
|---|---|---|
| `tpex_mainboard_quotes` | 上櫃個股行情（可當股票清單） | 未驗證 |
| `tpex_mainboard_peratio_analysis` | 本益比、殖利率、淨值比 | [已驗證 2026-12-04] 約 897 列、150 KB；無值為 `N/A`；欄位 `PriceEarningRatio`、`YieldRatio`（%）、`PriceBookRatio`、`DividendPerShare`；[已驗證 2026-12-11] 不含 ETF（沒有 `00` 開頭的代號），同證交所 `BWIBBU_ALL` |
| `mopsfin_t187ap03_O` | 上櫃公司基本資料 | 未驗證 |
| `tpex_exright_prepost` | 除權除息 | [已驗證 2026-12-04] 約 67 列；`ExRrightsExDividend` 為 除息／除權；沒有的數值填 `0.00000000`；「除權」也包含現金增資（`SubscriptionRatioToNewSharesIssued`，認購價可能是「註4」這類文字）|
| `tpex_3insti_daily_trading` | 三大法人 | [已驗證 2026-12-03] 200，約 830 KB |

## 6. 期交所 MIS

```
POST https://mis.taifex.com.tw/futures/api/getQuoteList
Content-Type: application/json
{"MarketType":"1","SymbolType":"F","KindID":"1","CID":"TXF","ExpireMonth":"","RowSize":"全部","PageNo":"","SortColumn":"","AscDesc":"A"}
```

- [已驗證 2026-12-03] 回傳 `RtData.QuoteList[]`，含臺指現貨與各月合約。
- 欄位有 `CLastPrice`、`CRefPrice`、`COpenPrice`、`CHighPrice`、`CLowPrice`、`CTotalVolume`、`CCeilPrice`／`CFloorPrice`（漲跌停）、`CBidPrice1`／`CBidSize1`、`CAskPrice1`／`CAskSize1`、`OpenInterest`、`SettlementPrice`、`CTestPrice`／`CTestTime`（試撮）、`CDate`、`CTime`（`HHMMSS`）。全部是字串，`""` 與 `"0.00"` 都表示沒有值。
- [已驗證 2026-12-08] `MarketType` `0` 是日盤、`1` 是夜盤。日盤列代號 `TXFL6-F`、夜盤 `TXFL6-M`；現貨列 `TXF-S`（日盤）、`TXF-P`（夜盤）。列依到期月份排序。夜盤的 `CRefPrice` 是日盤結算價（12/08 為 39,043）。
- [已驗證 2026-12-08] **小台（`MXF`）的清單夾著週契約**（`MX2L6-F`，小臺指期 W2），排在月契約前面，所以近月要用 `^{CID}[A-L]\d-[FM]$` 只挑月契約。
- 商品代號：[已驗證 2026-12-08] Yahoo `WTX`→`TXF`、`WMT`→`MXF`、`WTM`→`TMF`、`WTE`→`EXF`、`WTF`→`FXF`、`WXI`→`XIF`、`WGT`→`GTF`。
- [推論] 夜盤的 `CDate` 是開盤那天（16:51 讀到 `20261208`），所以 15:00 之前的夜盤時間屬於隔天；未在午夜後實測。
- [已驗證 2026-12-08 17:00] 櫃買期 `GTF`、非金電 `XIF` 沒有夜盤：`MarketType 1` 回 `RtCode "2"`（查無資料）。曾回過一次 Cloudflare 525。
- [已驗證 2026-12-09 14:41–14:51，單日觀測] **日盤（`MarketType 0`）的開高低只算日盤**：空窗補價時讀到 `COpenPrice` 38,880、`CHighPrice` 38,981、`CLowPrice` 38,281，和 Yahoo 日盤的 60 分 K 一致（08:45 那根開 38,880，日盤最高 38,980）。
- [已驗證 2026-12-10，兩天觀測] **日盤的 `CTotalVolume` 在 14:40 前後換口徑**：14:38 是日盤自己的量 58,646（等於 Yahoo 日盤 5 分 K 的加總），14:43 起變成 108,259，比整個交易日（Yahoo 107,103）多 1,156 口。12/9 空窗讀到的 90,627（比 Yahoo 89,427 多 1,200）也是換口徑之後的值。[推論] 多出的一千多口可能是價差委託的成交；沒查到規則。
- [已驗證 2026-12-10 14:38，兩天觀測的第二天] **夜盤（`MarketType 1`）在空窗前就換到新的一盤**：14:38 已是當晚的夜盤（`CRefPrice` 38,968，其餘欄位空白），前一晚夜盤的開高低量查不到；同一天 10:35 還查得到。所以空窗時無法用期交所的日盤加夜盤組出 Yahoo 的交易日口徑。
- tickside 用途：`data/sources/taifex/mis-quotes.ts`。只在交易日 13:45–15:00（Yahoo 14:41 起不給期貨價格的空窗，見 roadmap）、而且 Yahoo 沒有價格時，`services/quotes.ts` 用它補日盤的最後成交，逾時 3 秒。其他時段 Yahoo 沒有價格代表沒有成交（冷門合約），期交所也一樣，所以不查。

### 6.1 期交所 OpenAPI（盤後）

主機：`https://openapi.taifex.com.tw/v1/`，不需要 cookie。回應的 `content-type` 是 `application/octet-stream`，內容是 JSON，沒有 BOM [已驗證 2026-12-07]。tickside 用法：`packages/core/src/data/sources/taifex/`（大盤總覽）。

| 路徑 | 內容 | 驗證 |
|---|---|---|
| `PutCallRatio` | 選擇權 Put/Call 比 | [已驗證 2026-12-07] 23 列，每列一天，最新的在前；欄位 `Date`（`20261204`）、`PutVolume`、`CallVolume`、`PutCallVolumeRatio%`、`PutOI`、`CallOI`、`PutCallOIRatio%`；數值是字串 |
| `MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate` | 三大法人期貨的交易量與未平倉，依契約分列 | [已驗證 2026-12-07] 66 列，只有最新一天；契約名稱是中文（`臺股期貨`），身分是 `自營商`、`投信`、`外資及陸資`；欄位有多空交易口數與金額、未平倉口數與契約金額，金額單位是千元 |

## 7. 集保戶股權分散表（TDCC）

### 7.1 最新一週：開放資料 CSV

```
GET https://opendata.tdcc.com.tw/getOD.ashx?id=1-5
```

- [已驗證 2026-12-03] 200，`text/csv; charset=UTF-8`（開頭有 BOM），約 2.4 MB、約 7 萬列。全市場**只有最新一週**（當時資料日期 20261127，週五）。
- 欄位：`資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%`。
- 證券代號**右側補空白**（`2330  `），解析時要 trim。
- 持股分級：1–15 是持股級距（1 = 1–999 股 … 15 = 1,000,001 股以上），16 是差異數調整，17 是合計。
- 回應標頭 `Cache-Control: no-cache`，沒有 ETag，無法用條件請求省流量。
- `smart.tdcc.com.tw/opendata/getOD.ashx?id=1-5` 內容相同。
- [已驗證 2026-12-07] 不接受日期參數：`getOD.ashx?id=1-5&date=20261127` 照樣回最新一週（20261204）。`HEAD` 請求回 `302 Security Redirect`，所以也拿不到 `Last-Modified`。
- [已驗證 2026-12-07，curl] 第一列資料就帶資料日期，可以只讀開頭幾百位元組就中斷連線（curl `head -c 200`）。[推論] 擴充功能可用 `response.body.getReader()` 讀到第一列後 `cancel()`，用很小的代價判斷「有沒有新的一週」，有新週別才下載整份。
- **效能**：2.4 MB 不能在 popup 開啟時就抓。擴充功能只在打開籌碼分頁時下載，每個代號存一份約 1 KB 的切片（做法見 performance.md）。
- tickside 用法：`packages/core/src/data/sources/tdcc/distribution.ts` 解析整份 CSV。core 不快取，由使用端把有快取的載入函式傳給 `fetchStockChips` 的 `shareholderTable`；MCP 在程序內保留 12 小時。
- [已驗證 2026-12-07] 資料日期 20261204。2330 第 15 級是 1,469 人、84.17%，合計 3,343,339 人。
- **發布時間** [未驗證]：官方文件（data.gov.tw 11452 的 metadata、`openapi.tdcc.com.tw` 規格）都沒寫，`updateFrequency` 甚至標成「每 1 月」。第三方說法不一：「週六 08:30」（CMoney，2019）、「週五 16:00 後」。單次觀測只能確定：週一 12/07 拿到的是 12/04（週五）。要量測得在週五晚上到週六早上之間定時讀第一列（見上一點）。

### 7.2 歷史週別：查詢頁 HTML 表單

```
GET  https://www.tdcc.com.tw/portal/zh/smWeb/qryStock          → 取 JSESSIONID 與 SYNCHRONIZER_TOKEN
POST https://www.tdcc.com.tw/portal/zh/smWeb/qryStock          （帶同一個 JSESSIONID）
     SYNCHRONIZER_TOKEN=<上一個回應的 token>&SYNCHRONIZER_URI=/portal/zh/smWeb/qryStock&method=submit
     &firDate=20261204&scaDate=20261127&sqlMethod=StockNo&stockNo=2330&stockName=
```

驗證方式：2026-12-07 17:33–17:42 共 30 個請求，間隔 3 秒以上。curl 4 個；dev Chrome 158 的擴充功能頁 1 個；另外 25 個在 scratchpad 的測試擴充功能裡發出（Playwright Chromium 159，MV3，`host_permissions` 只有 `https://www.tdcc.com.tw/*`），擴充功能頁與 service worker 各測一次。

- **在擴充功能裡** [已驗證 2026-12-07]：
  - 目前的 `wxt.config.ts` 沒有這個 host，擴充功能頁 `fetch` 被 CORS 擋下（`net::ERR_FAILED`）。要用就得加 `https://www.tdcc.com.tw/*`。
  - 有 host permission 時，擴充功能頁與 service worker 都能用 `credentials: 'include'` 完成 GET、POST。`JSESSIONID` 沒有 `SameSite` 屬性（Chrome 當成 `Lax`，`path=/portal`），擴充功能發出的跨站 POST 仍然會帶上。
  - **cookie 是必要的**：同一個 token 改用 `credentials: 'omit'` 送出，回「查無此資料」。
  - 沒有驗證碼、登入或 Cloudflare 一類的挑戰。
  - [未驗證] 使用者封鎖第三方 cookie 時是否仍可用。
  - [推論] 擴充功能和使用者在同一個 profile 開的集保網頁共用 `JSESSIONID`，兩邊同時查詢可能互相讓 token 失效。
- **Token** [已驗證 2026-12-07]：
  - 一次性。同一個 token 第二次 POST 回「查無此資料」，不是錯誤頁。
  - 每個 POST 回應（包括「查無此資料」）都附上下一個 token，可以一路串下去。所以一檔 N 週 = 1 個 GET + N 個 POST。
  - token 綁在 session 上：另一個 session 的請求不會讓這個 session 的 token 失效。
  - [推論] 同一個 session 一次只有一個有效的 token，所以同一個 session 的查詢要排成單一佇列，不能並行。
- **回應格式** [已驗證 2026-12-07]：
  - 一律 200、`text/html;charset=UTF-8`；GET 約 56–70 KB，POST 約 63 KB。伺服器是 `HiNetCDN`。延遲 70–180 ms。
  - 查到資料時，表格上方有 `證券代號：2330`、`證券名稱：台積電`、`資料日期：115年11月27日`（民國日期）。要用這個日期確認回來的是哪一週。
  - 表格欄位：`序`、`持股/單位數分級`、`人數`、`股數/單位數`、`占集保庫存數比例 (%)`。數字有千分位逗號，比例到小數兩位。單位是股（ETF 是受益單位數）。
  - 列數會變：1–15 是級距；`差異數調整（說明4）` 只在有差異時出現（人數欄是空的，比例可能是 `-0.00`）；最後是 `合　計`（中間是全形空白 U+3000）。所以合計可能是第 16 列，也可能是第 17 列，解析時要依名稱，不能依序號。例：2330 的 20261127、20251212 有 17 列；20251205、20260213、2024 年以前的週有 16 列。
  - 查不到時表格只有一列 `查無此資料`。以下情況都長這樣，回應本身分不出來：token 用過、沒帶 cookie、不是資料日（例如一般週的週四 20251204）、超出資料範圍。
- **週別** [已驗證 2026-12-07]：
  - 下拉選單有 51 個 `<option value="YYYYMMDD">`，最新的在前，範圍是 20251212 到 20261204。隱藏欄位 `firDate` 是最新一週。
  - 日期是集保**每週最後一個營業日**，不一定是週五。例如 20261022、20260924、20260709、20260402、20260226 都是週四。
  - 營業日不等於交易日：2026 年春節前的週別是 20260213，但最後交易日是 02/11（02/12、02/13 只交割）。沒有營業日的週直接沒有週別（沒有 20260220 那週）。
- **歷史範圍** [已驗證 2026-12-07]：
  - 頁面寫「本歷史檔案資料自97年7月份起建置，資料保存期間為一年」，但伺服器接受下拉選單以外的日期：20251205、20250103、20240105、20231208、20231201 都有資料；20230901、20230602、20230106、20220107、20210108、20200103 都查無。
  - 所以目前可查到約三年。[已驗證 2026-12-07，MCP stdio] 2330 往回翻：2023-09-15 有資料，2023-09-08、09-01 都查無。
  - 資料日是那週最後一個營業日，不一定是週五或週四：2330 的 20240207（春節前）、20240403、20250402（兒童節與清明）都有資料，那三週的週四、週五都休市（reviewer 實測 2026-12-07）。所以清單以外的週要從週五往前試到週一。
- **session 過期** [已驗證 2026-12-07，reviewer]：帶一個不存在的 `JSESSIONID` 送 POST，回「查無此資料」，並在 `Set-Cookie` 給新的 `JSESSIONID`。也就是說過期的 session 看起來就像「沒有資料」。[推論] 一般 servlet 閒置 30 分鐘就過期；tickside 的 session 開了 10 分鐘就重開。把連續兩週查無判定為範圍起點前，先查一個已知有資料的週：查得到時，只信同一個 session 回答的空週，其他 session（過期重開、popup 與側邊欄換手、MCP 並行的呼叫換掉的）回答的空週在這個 session 重查；查不到就換新 session，從那段空週的第一週重查（`recheckEmptyWeeks`）。TDCC 那端換掉 cookie 時 tickside 分辨不出是不同 session，那一次查無仍會被當成同一個 session 的答案（已知缺口）。
  - [已驗證 2026-12-07，reviewer] 過期的 cookie 會自己恢復：帶不存在的 `JSESSIONID` 送 POST，回「查無此資料」，同時給新的 cookie 與 token；用它們再查 20251212 就有資料。GET 之後閒置 9 分 30 秒再 POST 仍然有效，cookie 也沒換。伺服器實際的逾時還沒量到。
  - [推論] 這是沒有寫在文件上的行為。範圍可能隨時間往前滾，也可能哪天被收緊到一年，實作時要能退回 51 週。
- **交叉核對** [已驗證 2026-12-07]：
  - 2330 20261204：1,469 人、84.17%、合計 3,343,339 人，和 §7.1 CSV 相同。
  - 2330 20251212（1,529、86.46）、20260213（1,534、86.34）、6488 20261204（43、64.43），都和 §7.3 Yahoo 同一週相同。
  - 0050 20261127：第 15 級 299 人、21.73%。上市、上櫃、ETF 都查得到。
- **限流** [已驗證 2026-12-07，有限樣本]：30 個請求、約 9 分鐘內沒有遇到 429、驗證碼、變慢或被封。這個樣本不足以推出上限。[未驗證] robots.txt 與網站使用條款。
- **代價**：一檔一年約 52 個請求，以 3 秒一個計約 2.6 分鐘、3.3 MB；三年約 8 分鐘、10 MB。

### 7.3 千張大戶歷史：Yahoo `StockServices.holderStats`

- tickside 用法：`data/sources/yahoo/holder-stats.ts`；`services/shareholders.ts` 的 `fetchMajorHolderHistory` 一次兩年往回翻。集保查詢頁（7.2）是 `data/sources/tdcc/query.ts` 的 `createTdccQuerySession`，由 `fetchDistributionHistory` 逐週查。

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.holderStats;symbol=2330.TW;sortBy=-date;limit=100;date=<起>-<迄>
    date 是兩個 ISO 時間用 - 相連，整段 URL encode：2023-11-01T00:00:00+08:00-2026-12-07T23:59:59+08:00
```

- 資源名稱的來源：Yahoo 前端 chunk `Quote.<hash>.modern.js` 的 `e.service.read("StockServices.holderStats", {date, includedFields, limit, sortBy, symbol})`。「大戶籌碼」頁本身用的參數是 `includedFields=quoteStats;limit=52;sortBy=-date`，`date` 是「現在往前 52 週」到現在。**非官方，可能隨時失效。**
- [已驗證 2026-12-07]
  - 不需要 cookie。dev Chrome 158 的擴充功能頁直接 `fetch` 成功，現有的 host permission 就夠。
  - 每列有 `startDate`、`endDate`（`2026-12-04T00:00:00+08:00`）、`mainHolderCount`、`mainHoldPercent`（千張大戶，等於集保第 15 級）、`foreignHoldPercent`（外資持股比例）、`dirSupHoldPercent`（董監持股比例）。`quoteStats`（週量、收盤價）只在 `includedFields=quoteStats` 時才有。數值是字串。
  - **歷史深度**：外資持股比例從 2019-11-01 開始，千張大戶從 2019-12-06 開始。
  - **筆數**：沒有 `date` 時，`limit=52` 回 100 筆；有 `date`、`limit=100` 時回 120 筆；有 `date`、沒有 `limit` 時回 30 筆。`limit=200` 回 400。`limit` 的語意不明，所以用 `date` 分段（一段兩年以內），下一段的終點是這一段起點的前一天。
  - **`date` 依週的起始日篩選** [已驗證 2026-12-07，reviewer]：`2025-12-01..2025-12-09` 回了 12-12 那週（起始日 12-08），`2025-12-10..12-20` 沒有回它。所以分段時用起點的前一天接續，不重疊也不漏；最新一週可能結束在 `to` 之後幾天。
  - 沒有 `sortBy=-date` 時由舊到新。`pagination.nextOffset` 是 JSON 字串，但帶 `offset=` 回 400，所以不能用它翻頁。
  - 一次只能查一檔：`symbol=2330.TW,2317.TW` 回 404。上櫃要寫 `.TWO`（6488.TWO 可以）。
  - **ETF 沒有千張大戶**：0050 的 `mainHolderCount`、`mainHoldPercent` 都是 `null`。ETF 只能用 §7.2。
  - **週別標的是最後交易日**，集保標的是最後營業日，數值相同。2026 春節週 Yahoo 是 02-11，集保是 20260213；2024 年 Yahoo 是 02-05。合併兩個來源時，要用「同一週」對齊，不能比日期字串。
  - **有缺週**：2330 在 2024-03-29、2026-07-09 的 `mainHoldPercent` 是 `null`，集保同一週有資料（20260709 在下拉選單裡）。
  - 和集保交叉核對一致的週別見 §7.2。

## 8. 大盤總覽

### 8.1 漲跌家數：Yahoo `stockList` 的 `indexMeta`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.stockList;symbols=^TWII,^TWOII
```

[已驗證 2026-12-03] 查詢指數時，回應裡附帶 `indexMeta`。欄位值的格式是 `{raw, fmt}`：

| 欄位 | 意義 |
|---|---|
| `upCount` / `limitUpCount` | 上漲家數 / 漲停家數 |
| `downCount` / `limitDownCount` | 下跌家數 / 跌停家數 |
| `unchangeCount` / `noDealCount` | 平盤家數 / 未成交家數 |
| `bidCount` / `askCount` / `dealCount` | 委買筆數 / 委賣筆數 / 成交筆數 |
| `bidVolumeK` / `askVolumeK` / `dealVolumeK` | 委買張數 / 委賣張數 / 成交張數 |
| `onlyBidCount` / `onlyAskCount` 等 | 只有買方或只有賣方的家數 [推論] |
| `onlyBidLimitCount` / `onlyAskLimitCount` | 鎖漲停 / 鎖跌停家數 [推論]：2026-12-08 加權漲停 19 家，其中 16 家只有買單。**不是漲停／跌停家數的子集**：同日櫃買鎖跌停 6、跌停 4，推論是包含還沒成交、只有跌停價賣單的股票 |

收盤後實測值：加權 1124 家上漲、47 家漲停、168 家下跌；櫃買 910 家上漲、189 家下跌。

- [已驗證 2026-12-04] 盤中也有值（加權 273 漲、1007 跌）。同一個回應的 `turnoverM` 是指數的成交值（百萬元），`bidVolumeK` 等的單位是張。
- [已驗證 2026-12-08] **期貨也有 `indexMeta`**：漲跌家數全是 0，`bidCount`、`askCount`、`bidVolumeK`、`askVolumeK`、`dealVolumeK` 有值，日盤與夜盤各自從 0 累計（13:45 收盤後、15:00 夜盤開盤前就重新起算）。欄位語意 [推論，依名稱]：該合約本時段的委託筆數與千口（`WTX&` 夜盤 16:36：委買 2,545 筆、3.937 千口）；`dealCount` 是 null。core 解析成 `QuoteExtras.orderFlow`（指數為張、期貨為口）。
- 個股的 `previousVolume` 是前一交易日的量（股；2330 12/08 為 31,143,000，等於 12/07 日 K），期貨是口，指數是空的。期貨在夜盤時，前一交易日是當天日盤（`WTX&` 16:36 為 98,886）。
  - [已驗證 2026-12-09，單日觀測] `WTX&` 的 `previousVolume` 從 12/8 夜盤開始到 12/9 日盤收盤都是 98,886（08:26、08:46、09:00、13:30–14:40 都一樣），也就是「前一個交易日」以期交所的交易日計（夜盤算下一天）。14:41–15:00 空窗時是 `"-"`；15:00:05 夜盤第一筆就換成 89,427（= 12/9 收盤時的 `volumeK` 89.427 千口），`volumeK` 從 0.054 重新累計。
  - [已驗證 2026-12-09，單日觀測] **`WTX&` 報價的開高低與量是整個交易日（含前一晚夜盤），不是日盤**：日盤開盤前 08:26 的 `volumeK` 已經是 30.03（夜盤的量）；日盤中報價的開盤是 39,100、最高 39,159，日盤的 60 分 K 卻是 08:45 開 38,880、最高 38,980。[推論] 39,100 是 12/8 15:00 夜盤的開盤。期交所日盤報價（§ 期交所 MIS）的開高低只算日盤，所以 14:41–15:00 補價時，詳情頁的開盤、最高、振幅會換成日盤口徑（例如開盤 39,100 → 38,880）。
- tickside 用法：`fetchYahooQuoteExtras` 的 `breadth`，在加權、櫃買指數的詳情頁顯示。

### 8.1.1 跨市場：Yahoo `stockList` 的其他代號

- [已驗證 2026-12-07] `^VIX`、`^SOX`、`USDTWD=X`（美元兌台幣）、`ES=F`（S&P 500 期貨）都能放進同一個 `stockList` 請求批次查詢，回傳價格與 `regularMarketTime`。
- [未驗證] 這些代號放進 `InstrumentId` 時要用哪個 venue。匯率與美股期貨不屬於現有任何市場，交易時段與幣別也和 `us` 不同。

### 8.2 類股指數：Yahoo 類股代號加上 `stockList`

- 類股清單：[已驗證] `https://tw.stock.yahoo.com/class` 頁面 HTML 中 `root.App.main` 的 `StockClassesStore`。
  - 上市類股有 Yahoo 代號，例如水泥 `^TCMI`、半導體 `^NTSEMI`、金融 `^TFNI`、綠能環保 `IX0185.TW`。
  - 上櫃類股只有部分有代號（例如 `IX0044.TWO`），其餘欄位是空的。
- 報價：把類股代號放進 `stockList` 批次查詢即可 [已驗證 `^TCMI`]。
- [推論] 類股代號清單很少變動，可以寫死在程式裡，定期跟頁面比對。
- [已驗證 2026-12-04] **要用 `canonicalId` 查，不是 `symbolId`**：例如半導體的 `symbolId` 是 `^NTSEMI`，但 `stockList` 只回應 `SEC.TW`（`canonicalId`），用 `symbolId` 查就會漏掉。上櫃類股的 `canonicalId` 是 `^NOSEMI`、`^OTII` 這類代號。53 個有代號的類股一次批次查詢都有回應。
- tickside 寫死在 `packages/core/src/domain/sectors.ts`（`id` 是 Yahoo 類股 id，`symbol` 是 `canonicalId`）。
- [已驗證 2026-12-04] Python `urllib` 預設的 User-Agent 會被 Yahoo 回 404，curl 與瀏覽器正常；用腳本實測時要注意。

### 8.2.1 類股成分股：Yahoo `StockServices.getClassQuotes`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.getClassQuotes;sectorId=40;exchange=TAI;offset=0
```

- [已驗證 2026-12-04] 回傳 `{ list, pagination: { resultsTotal, nextOffset } }`，`list` 的每一筆與 `stockList` 的欄位相同（價格、漲跌停、五檔、內外盤等）。
  - 每頁固定 30 筆，`limit` 參數無效；`nextOffset` 為 `null` 表示最後一頁。上市半導體 96 檔要 4 個請求。
  - `exchange` 為 `TAI`（上市）或 `TWO`（上櫃），`sectorId` 是類股頁的 `id`（例如上櫃半導體 `153`）。
  - 這個資源名稱沒有出現在 Yahoo 的前端程式碼中，是依命名規則猜測後實測確認的，可能隨時失效；契約測試會偵測。
- tickside 用法：`fetchYahooSectorConstituents`，類股成分股頁每 30 秒（盤中）。

### 8.2.2 概念股、集團股、電子產業細分：`getClassQuotes` 帶 `categoryLabel`、`categoryName`

```
GET …/StockServices.getClassQuotes;categoryLabel=概念股;categoryName=AI人工智慧;offset=0   （中文要編碼）
GET …/StockServices.categoryRanks;label=概念股
```

- **清單**：[已驗證 2026-12-11] 類股頁 `StockClassesStore` 的 `CONCEPT_STOCK`（101 組）、`CONSORTIUM_STOCK`（65 組）、`ELECTRONICS_INDUSTRY`（35 組），每組只有 `{label, name}`，沒有 id、沒有指數。tickside 寫死在 `packages/core/src/domain/stock-groups.ts`，`pnpm test:live` 抓頁面比對（`parseStockClassesStore`，頁面約 270 KB，執行時不抓）。
- **成分**：[已驗證 2026-12-11 盤中] 回應和 §8.2.1 相同（`list` 是 `stockList` 的列，每頁 30 筆，`nextOffset` 翻頁），上市與上櫃混在一起（台積電集團：2330.TW、3374.TWO…）。
  - **要帶 `categoryLabel`**：只帶 `categoryName=台積電` 回 70 筆，是概念股（65）與集團股（5）的聯集。名稱裡的 `/`（`遠東/亞東`）編碼成 `%2F` 可以用。不存在的名稱回 `list: []`、`resultsTotal: 0`。
  - frontier §2.5 寫的 `category=…` 參數不需要。
  - **含興櫃股**：[已驗證 2026-12-11 11:58] 每列有 `exchange`：`TAI` 上市、`TWO` 上櫃、`OES` 興櫃，興櫃的代號也是 `.TWO`（凱鈿 `7737.TWO`）。AI人工智慧 62 檔裡 5 檔興櫃、低軌衛星 50 檔裡 3 檔、PCB 58 檔裡 4 檔、新掛牌 16 檔裡 5 檔；類股（`sectorId`）沒有。興櫃沒有漲跌停價（`limitUpPrice` 是 `-`），量以股計、常不滿一張（凱鈿 `volume` 100）。tickside 的代號只有上市、上櫃，興櫃會被當成上櫃，所以 core 的 `normalizeClassQuotes` 略過 `OES` 的列（agent 的決定，2026-12-11）。
- **`categoryRanks`**：只有概念股有（集團股、電子產業回 400），只回 5 筆 `{categoryName, categoryRankDay: "-1.06%", categoryRankMonth: null}`，是今天漲跌幅最好的 5 個概念。[已驗證 2026-12-11 11:40，tickside-reviewer 同時抓排行與 5 組成分] `categoryRankDay` 是**有成交成分**漲跌幅的簡單平均：五組自算都相符（雙十一 −0.86／−0.86、新掛牌 −1.11／−1.11、夏日飲料 −1.39／−1.40…）；米其林摘星有 1 檔未成交，算成 0% 會是 −1.38，剔除後才是 Yahoo 的 −1.57。不是市值加權、也不是中位數。另抽 12 組概念都沒有比第 5 名好。這個平均**含興櫃股**（驗證時尚未略過興櫃）；tickside 略過興櫃後自算的平均會不同（米其林摘星 Yahoo −1.66%，只算上市櫃 −1.92%，tickside-reviewer 12:0x 驗證）。
- **`categoryRanks` 帶 `symbol`**（反查所屬概念）：`…/StockServices.categoryRanks;label=概念股;symbol=2330.TW`（`sortBy=-changePercent` 可省；Yahoo 個股頁「相關概念股」用的就是它）。[已驗證 2026-12-11 12:2x]
  - 回這檔股票**所屬概念中當天最強的最多 5 個**，形狀同上，`categoryRankMonth` 有值（例如 `-6.11%`，同一概念對不同股票的值相同，所以是整組的數字）。[已驗證 2026-12-14 盤後] `categoryRankMonth` 是成分「今天收盤對 20 個交易日前收盤」漲跌幅的簡單平均：植物工廠 −10.35%、人臉辨識 −8.64%，用日 K 自算 20 個交易日完全相同（19、21 日都不同）。
  - 不是完整清單：2330 也在 AI人工智慧、5G（`getClassQuotes` 成分裡有它），但沒出現在回應中。回不到 5 個時應是全部（1101 回 2 個：海外掛牌、一帶一路；2881 回 1 個）［推論，依「上限 5 個」］。
  - ETF（0050）回 `{"stockList":[]}`；不存在的代號（9999.TW）回 404。升冪（`sortBy=changePercent`）回 400。集團股、電子產業帶 `symbol` 也是 400，沒有反查。
  - core：`fetchYahooConceptsOf`（`complete` = 不到 5 個）。
  - **見證股排行**（core `services/concept-ranking.ts`）：所屬概念不超過 5 個的股票，回應就列出它的全部概念。`packages/core/scripts/concept-witnesses.mjs` 讀一次全部 101 組的成分（145 頁、約 1 分鐘），用貪婪法挑出 41 檔涵蓋全部 101 組（每輪挑新涵蓋最多的；平手時才優先挑所屬概念不超過 4 個、留一格餘裕的。2026-12-14 有 9 檔已經屬於 5 個概念，29 組只靠它們回報：它們再多屬一個概念，當天最弱的那組就會落進 `missing`），寫成 `domain/concept-witnesses.ts`。執行時每輪 41 個請求、約 15 秒，一次只排 4 個進 Yahoo 的佇列，讓報價可以插隊。[已驗證 2026-12-14 盤後] 41 檔都列出預期的概念，101 組全拿到，同一概念從不同見證股拿到的值相同。成分異動讓某組沒被列出時，回報在 `missing`；`pnpm test:live` 檢查覆蓋率，失敗就重跑腳本。
- tickside 用法：core `fetchYahooGroupConstituents`、`fetchYahooTopConcepts`（`data/sources/yahoo/sectors.ts`），整組的強弱用 `compute/group-breadth.ts`；全部概念的排行用 `services/concept-ranking.ts`；MCP `get_sector_constituents`、`get_group_ranking`。

### 8.3 委託與成交統計：MIS `getStatis.jsp`

```
GET https://mis.twse.com.tw/stock/api/getStatis.jsp?ex=tse&delay=0&_=<timestamp>     （需帶 JSESSIONID cookie）
```

- [已驗證 2026-12-03]
  - 沒帶 cookie 時回 `{"rtcode":"9999"}`。
  - 先打任一 MIS API 拿到 `JSESSIONID` 後再請求，就回傳 `detail`。
  - 在擴充功能裡要設定 `credentials: 'include'`，能否成功：[未驗證]。
- 內容是成交值、成交量、成交筆數，以及委買賣量與筆數、漲跌停委買賣，**不含漲跌家數**。
- 欄位命名規則（依 MIS 前端 `refactorEntrustData` 解讀）：
  - 前綴：`t` 整體、`f` / `s` 股票與基金（MIS 自己的對應有交錯）、`n` 創新板、`c` 認購權證、`b` 認售權證。
  - 後綴：`z` 金額、`v` 量、`r` 筆數；`1`–`4` 是委賣筆、委買筆、委賣量、委買量。
  - 中間碼：`u` 漲停、`w` 跌停。
- 大盤需求多半能用 §8.1 滿足，這個端點列為備援。

### 8.4 大盤分時：MIS `mis_ohlc_*.txt`

```
GET https://mis.twse.com.tw/stock/data/mis_ohlc_TSE.txt      （另有 _OTC、_FRMSA、_TW50 等）
```

- [已驗證 2026-12-03] 不需要 cookie。
- `ohlcArray[]` 是每分鐘的指數（`c` 收盤、`s` 量、`t` 毫秒時間戳），`staticObj` 是累計成交量、成交值、成交筆數。
- 可以當作加權指數分時圖的來源，與 Yahoo `1m` 互為備援。

## 9. 排行

### 9.1 Yahoo `StockServices.rank`（JSON）

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.rank;exchange=TAI;limit=100;offset=0;period=1D;sortBy=-changePercent
```

- [已驗證 2026-12-03]
  - 回傳 JSON `{ list: [...] }`，30 筆約 20 KB。
  - 這個資源名稱沒有出現在 Yahoo 前端程式碼中，是依排行頁 SSR 資料裡的 `params` 推得後實測確認的。
- 參數：
  - `exchange`：`TAI`（上市）、`TWO`（上櫃）或 `ALL`（上市櫃合併，[已驗證 2026-12-08] 一份清單混合 `.TW` 與 `.TWO`）。
  - `limit` / `offset`：分頁，見下方「名次與分頁」。
  - `period`：`1D`。
  - `sortBy`：欄位名稱，前面加 `-` 表示遞減。
- [已驗證 2026-12-08] 每列有 `dayHighLimitUp`、`dayLowLimitDown`（今天曾觸及漲停、跌停）。和 `limitUp: false` 一起就是「漲停打開」：12/04 13:19 的漲幅排行有 8 檔（例如 6533 最高 251 碰到漲停、現價 248）；12/08 上市櫃合併的跌幅排行有 8 檔跌停打開（例如 8272 跌停價 103.0 等於當日最低）。core 解析成 `limitUpOpened`／`limitDownOpened`，法人排行（前一交易日）一律是 false。
- 已實測的 `sortBy`：

| sortBy | 排行 | 資料時間 |
|---|---|---|
| `-changePercent` / `changePercent` | 漲幅 / 跌幅 | 盤中（`rankTime` 為當日 14:35） |
| `-volume` | 成交量 | 盤中 |
| `-turnoverK` | 成交值 | 盤中 |
| `-dayHighLowDiff` | 振幅 | 盤中 |
| `-foreignOverbought` | 外資買超 | 前一交易日 |
| `-investmentTrustOverbought` | 投信買超 | 前一交易日 |
| `-dealerOverbought` | 自營商買超 | 前一交易日 |

- 每筆欄位：
  - 行情：`symbol`、`symbolName`、`price`、`change`、`changePercent`、`volume`、`turnoverK`、`dayHigh`、`dayLow`、`limitUp`、`limitDown`
  - 法人排行另有：`boughtK`、`soldK`、`overboughtK`、`holdK`、`holdPercent`
- 排行頁 HTML（`/rank/change-up?exchange=TAI`，約 570 KB）的 SSR 資料內容相同，可作為 JSON 失效時的備援，但頁面太大，不適合常態使用。
- 法人買賣超「排行」可以用這個端點；個股法人歷史仍以 §4.1、§5 為主。
- [已驗證 2026-12-04] 單位與格式（tickside 用法：`packages/core/src/data/sources/yahoo/rank.ts`）：
  - 數值是字串，`changePercent` 帶 `%` 與正負號（`"+10%"`）；`volume` 單位是股、`turnoverK` 是千元、`overboughtK` 是張（成交量 603,607 張的 ETF 買超 260,376 張）。
  - 法人排行的當日欄位（`price`、`change`、`changePercent`）是 `null`，要改讀 `previousClose`、`previousChange`、`previousChangePercent`；`rankTime` 是前一交易日 00:00。
- **名次與分頁** [已驗證 2026-12-21 盤中，漲幅、跌幅、成交量、振幅、外資、自營商排行]：
  - 每頁 `limit` 最多 100：`limit=100` 回 100 筆（約 68 KB），`101`、`200`、`500` 都回 400。
  - `pagination.resultsTotal` 是整份排行的名次數，**不是固定值**：上市、上櫃各自都是 100；上市櫃合併（`ALL`）在盤中可達數百名，而且會變（漲幅 254→258、跌幅 240、成交量 445–450、外資 393）。12/08 盤後錄的合併排行是 229、238。
  - **上市的 100 名是 `TAI` 端點自己的上限，不是上市股只有這麼多**（tickside-reviewer 實測 2026-12-21 11:50）：`ALL` 成交量排行 448 名裡有 348 檔 `.TW`、漲幅排行有 151 檔，`TAI` 卻只給 100 名。`ALL` 裡的 `.TWO` 剛好就是 `TWO` 自己的前 100 名（100 檔完全一致），所以上櫃沒辦法再延伸。
  - 每一列有 `rank`（字串，例如 `"101"`），是 Yahoo 給的名次。
  - **每個請求是各自的快照**（tickside-reviewer 實測 2026-12-21 盤中）：相隔約 1 秒查 `ALL` 漲幅 3 頁，`rankTime` 是 11:51:58、11:51:58、11:50:18，`resultsTotal` 是 255、255、250，250 列裡有 3 檔重複。`TAI` 成交量也看過兩個請求的 `rankTime` 分別是 11:46:57、11:49:28。
  - `offset` 往下翻：上市漲幅 `offset=90;limit=30` 回 10 筆，`offset=100` 回空清單；合併排行 `offset=200;limit=100` 回 58 筆。
  - 最後一頁剛好填滿時，`nextOffset` 仍然會給下一個 offset（100 名的清單用 `limit=100` 查，回 `nextOffset: "100"`），所以要以 `resultsTotal` 判斷是否已經到底。
  - tickside 用法：`fetchYahooRanking` 依 `offset`、`count` 取名次，超過 100 名時分次請求；重複出現的股票只列一次，`asOf` 取最舊一頁的時間，`total` 取第一頁的。名次直接用 `rank`；下一頁從 Yahoo 的 `nextOffset` 開始，不用「已列筆數」推算，因為讀不到的列（ADR 0022）與重複的股票也占名次。擴充功能每次多載 30 名，MCP 的 `get_ranking` 用 `offset` 翻頁。上市排行到 `TAI` 的 100 名為止，不從 `ALL` 篩出上市股往下補（篩出來的順序和上市排行不是同一份清單，而且要多抓約一倍資料）；列表底端改提示到「全部」看更多上市股（使用者 2026-12-21）。

## 10. 候選來源（尚未調查）

- 公開資訊觀測站：月營收、重大訊息。
- 美股與期貨新聞：Yahoo 台灣的 `ApacStreamService`（Y 用於期貨，參數要從 HTML 組出來）、`quote/{sym}/news` 的內嵌 JSON；都比 RSS 脆弱，尚未實測。

## 11. 個股籌碼：Yahoo `tradesWithQuoteStats`、`creditsWithQuoteStats`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.tradesWithQuoteStats;limit=210;period=day;symbol=2330.TW
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.creditsWithQuoteStats;limit=210;period=day;symbol=2330.TW
```

- 用途：單一個股的三大法人日資料，以及融資、融券、借券賣出的日資料。一個請求就拿到一段歷史，不必逐日抓全市場的 `T86`、`MI_MARGN`。
- tickside 用法：`packages/core/src/data/sources/yahoo/chips.ts`，由 `services/stock-chips.ts` 組合。
- [已驗證 2026-12-07]
  - 資源名稱的來源：Yahoo 個股「法人買賣」「資券變化」頁面的嵌入資料（`institutionBuySell…`、`marginBalance…`），依命名規則試出來的；前端程式碼裡找不到這兩個名稱。**可能隨時失效**，`pnpm test:live` 會偵測。
  - 一個請求只能查一檔：用逗號分隔多檔時回傳 400。`limit` 最多 210（約 10 個月），500 會被拒絕。上市、上櫃、ETF 都可以查。
  - [已驗證 2026-12-21，`tradesWithQuoteStats`] Yahoo 存有更早的日資料，但只拿得到兩端：帶 `sortBy=date` 時改成由舊到新，2330 從 2015-01-05 開始；`offset`、`date`、`startDate`、`endDate` 都被忽略。所以日資料只能拿到最新或最舊的 210 天，中間的拿不到；要更長的期間只能改用週、月彙總（[chips-frontier.md](chips-frontier.md) §3.4「法人與資券的週、月彙總」）。
  - 回應格式：
    - `tradesWithQuoteStats` 回傳 `{ list, refreshedTs }`，最新一天在前。
    - `creditsWithQuoteStats` 回傳 `{ data: { result: { credits, pagination, trend } } }`。
    - 日期格式是 `2026-12-04T00:00:00+08:00`。
  - **單位是張**：欄位名稱的 `VolK` 是千股。和證交所官方 12/4 的報表逐欄核對：
    - 2330 的法人與 `T86` 一致：外資 −6,848（`T86` 外陸資不含外資自營商 −6,848,017 股）、投信 −337、自營商 −634、合計 −7,819。四捨五入到張。
    - 2330、0050 的融資券與 `MI_MARGN` 一致：融資買、賣、現償、餘額、限額；融券買、賣、現券償還、餘額。
    - `dayTradingVolK` 是資券互抵（0050：40）；`shortFinancingPercent` 是券資比（%）。
  - `foreignHoldPercent` 是外資持股比例（%）。
  - [已驗證 2026-12-07 16:41] **當天的法人資料先出現，`foreignHoldPercent` 晚一點才補**：2330 的 12/07 列已有外資 −3,972 張，`foreignHoldPercent` 是 `null`。MCP 改給最近一個有值的日子並附日期（`foreignHoldingDate`），擴充功能在沒有值時不顯示這一列。
  - [已驗證 2026-12-09，經 `get_stock_chips`（`limit=21`），每 5 分鐘一次，單日觀測] **公布時刻**，`domain/publication.ts` 的 `PUBLISHED_BY` 依此設定並留安全邊際：
    - 法人：0050 16:45、2330 16:50 第一次出現 12/9（12/07 那次在 16:41 已有）。**剛公布的幾分鐘會新舊交替**：0050 在 16:45 是 12/9、16:50 又回到 12/8、17:00 再變成 12/9，之後穩定。[推論] Yahoo 後端或快取節點的更新時間不一致。`PUBLISHED_BY.institutional` 是 17:30。
      - [已驗證 2026-12-23，2330] 16:36 還是 12/22，16:50 已是 12/23，和前兩次一致（三天觀測）。
    - `foreignHoldPercent`：當天值 17:50（2330 67.49%）、17:55（0050 2.71%）補上，17:25–18:05 間 0050 也在「有值／`null`」之間交替；**23:25–23:30 又改了一次**（2330 → 67.51%、0050 → 2.82%），12/10 早上仍是改過的值。[推論] 傍晚的是暫估值，晚上才換成正式值；沒有和證交所外資持股報表核對。
    - 資券、借券（`creditsWithQuoteStats`）：2330 21:15、0050 21:45。`PUBLISHED_BY.margin` 是 22:30。
    - 影響：公布後的幾分鐘內，同一個網址可能先拿到新的、下一次又拿到舊的。擴充功能的處理：詳情頁的法人、資券、主力查詢與背景提醒的補抓，都只接受「日期不比現在舊」的回應（`platform/post-close-db.ts` 的 `newerAnswer`、`background/history.ts`），同一天的修正照收。MCP 每次呼叫都直接問來源，沒有前一次的結果可比，所以在這幾分鐘內仍可能回傳舊的一天。
  - [已驗證 2026-12-07 16:41] **不同的 `limit` 更新時間不同**：同一時間 `limit=2` 最新是 12/04，`limit=30` 已有 12/07。[推論] 回應依完整 URL 各自快取。所以「Yahoo 幾點有當天資料」要以實際使用的 URL 量測。
  - [推論] 外資欄位等於 `T86` 的「外陸資（不含外資自營商）」。兩檔的外資自營商都是 0，所以還分不出 Yahoo 有沒有把外資自營商算進去。
- Yahoo「大戶籌碼」頁的每週千張大戶資料，JSON 資源是 `StockServices.holderStats`，見 §7.3。

## 12. 籌碼擴充：期交所下載端點、櫃買法人金額、Yahoo 主力進出

端點格式、參數上限、歷史深度與交叉核對都在 [chips-frontier.md](chips-frontier.md) §3.1、§3.3、§3.4，這裡只記 tickside 的用法與實作時補驗證的事實。

- 期交所下載端點（`POST www.taifex.com.tw/cht/3/…`）：`packages/core/src/data/sources/taifex/downloads.ts`。
  - 接了 `futContractsDateDown`（TXF、MXF、TMF）、`callsAndPutsDateDown`（TXO）、`optDataDown`（`down_type=1`、TXO 單日）。
  - 和 OpenAPI 分開限流：每 3 秒最多 2 個請求（`taifex/client.ts`）。
  - [已驗證 2026-12-07，Chrome 158 擴充功能頁] 擴充功能直接 `fetch` POST 下載端點可用，不帶 cookie；host 已加進 `apps/extension/wxt.config.ts` 的 `DATA_SOURCE_HOSTS`。
  - [已驗證 2026-12-07] 法人 CSV 的金額欄單位是千元；`optDataDown` 的未平倉只在 `一般` 交易時段的列有值，`盤後` 的列是 `-`。
  - [已驗證 2026-12-07] 查沒有資料的日子（週末、還沒公布）時回傳只有表頭的 CSV，不是錯誤頁；`fetchTaifexOptionsDaily` 回 `null`。
  - [已驗證 2026-12-08 10:16，curl] 法人下載（`futContractsDateDown`、`callsAndPutsDateDown`）的**結束日不能晚於最新已公布的交易日**：當天資料公布前（約 14:45），結束日填今天或之後會回 `alert("日期時間錯誤 DateTime error")`，填前一個交易日就正常。開始日超過三年也是同一句訊息。`dlPcRatioDown` 與 `optDataDown` 沒有這個限制。tickside 的做法：只有結束日在最近兩週內時，被拒絕才往前退一個工作日重查（`downloads.ts` 的 `downloadUpToLatest`）。
- 櫃買 `insti/summary?type=Daily&response=json`：`packages/core/src/data/sources/tpex/institutional-totals.ts`。
  - [已驗證 2026-12-07] 子項目的名稱前面用全形空白（U+3000）縮排，合計列是 `三大法人合計*`；還沒公布時 `tables[0].data` 是空陣列。
  - [已驗證 2026-12-07，單日觀測] 12/07 的資料 15:11 已經出現。[已驗證 2026-12-09] 12/09 在 15:00–15:05 之間出現；[已驗證 2026-12-24] 12/24 在 15:00–15:10 之間出現。兩天晚上投信都被修正（見 §4 BFI82U）。
  - [未驗證] 公布前不帶日期查詢回傳什麼（空資料，或前一交易日）。
  - [已驗證 2026-12-07] 週、月合計：`type=Weekly`、`type=Monthly`，區間寫在 `tables[0].subtitle`（`115年11月01日 ~ 115年11月30日…`）。回應的 `date` 欄位不是區間的起點（月合計是 `20261107`），不要用。當月查詢給的是月初到今天。
    - 週合計用同一週的任何交易日查都可以（9/29、10/02 都回 9/29–10/02；今天 12/07 回 12/07–12/07）。但用**休市日**查，會回上一週：`date=2026/09/28` 回 09/21–09/24。tickside 用和證交所相同的錨點與區間核對。
  - [已驗證 2026-12-07] **完整資料從 2018-01-15 開始**：2017 年與 2018-01-02 沒有表格；2018-01-08、01-10 只有投信與自營商，沒有外資與合計；01-12 是空的；01-15 起八列齊全。tickside 不查 `TPEX_INSTITUTIONAL_FROM` 之前的日期，也不列開始於它之前的週與月（2018 年 1 月的月合計只含部分外資資料，推論），解析器遇到缺外資的報表會拋錯，不會當成 0。
- 期交所 `dlPcRatioDown`（Put/Call 比歷史）：`fetchTaifexPutCallHistory`，由 `services/derivatives.ts` 的 `fetchPutCallHistory` 切段。
  - [已驗證 2026-12-07] 一次最多 30 天：超過時錯誤頁寫「查詢區間不可超過30日!」。資料從 2001-12-24（臺指選擇權上市日）開始，2005、2010 年也都有（reviewer 實測）。只含週末的區間回只有表頭的 CSV。CSV 欄位與 OpenAPI `PutCallRatio` 相同，但比 OpenAPI 新：16:30 已有 12/07，OpenAPI 還是 12/04。
- Yahoo `StockServices.brokerTrades`：`packages/core/src/data/sources/yahoo/broker-trades.ts`。
  - [已驗證 2026-12-09，經 `get_stock_chips`，每 5 分鐘一次，單日觀測] 當天的資料 17:20–17:30 出現（0050 17:25、2330 17:30）。`PUBLISHED_BY.brokers` 是 18:00。之後會不會修正沒有量過。
  - [已驗證 2026-12-30，單日觀測] **這天早得多，而且各檔時間不同**：16:24 隨機 240 檔裡有 33 檔已有當天，16:30 另外追蹤的 8 檔（上市 5、上櫃 3）全部都有，16:18 都還沒有。所以選股用固定的 18:00 決定看哪一天。
  - [已驗證 2026-12-30] **一次只能查一檔**：`symbol` 放兩檔回 404，`symbols` 回 400，`holderStats` 也一樣。選股器有「連續 N 日主力買超」「千張大戶持股比率」等條件，但未登入只給 2 筆（§17）。
  - [已驗證 2026-12-30] **連續查很多檔**：5 秒 12 個、同時 4 個，主力與 `holderStats` 各 240 檔都沒有錯誤，各約 97 秒；中位 0.4 秒。主力 30 天壓縮後約 7 KB，大戶 30 週約 0.6 KB。推算全市場約 13 分鐘、15 MB。
  - 賣超分點的 `volume` 是正數（賣超量）；tickside 一律換成「淨額 = 買 − 賣」，賣超為負。
  - 集中度的分母用 Yahoo 日 K 的成交量（張），在 `services/stock-chips.ts` 組合；12/04 的 2330 算出 −8.27%，和 Yahoo 的 `tradeVolumeRate` 0.0827 一致（Yahoo 不帶正負號）。

## 13. 公司歷史：Yahoo `revenues`、`dividendsByYear`、`symbolCalendars`、`perRiver`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.revenues;period=month;symbol=2330.TW
GET …/StockServices.revenues;period=quarter;symbol=2330.TW
GET …/StockServices.dividendsByYear;symbol=2330.TW
GET …/StockServices.symbolCalendars;symbol=2330.TW
GET …/StockServices.perRiver;symbol=2330.TW
```

- **誰在用**：tickside（core `data/sources/yahoo/fundamentals.ts`，[ADR 0019](../decisions/0019-company-history-from-yahoo.md)）。非官方端點，從 Yahoo 前端程式找到；只支援台股（美股 `revenues` 回 404、`symbolCalendars` 回空，frontier §2.3）。
- **涵蓋** [已驗證 2026-12-10 11:40，8 檔，都是 HTTP 200]：上市（2330）、上櫃（6488）、金融（2881）、KY（8466）五個端點都有資料。ETF（0050、00878）的 `revenues` 是空陣列，股利與行事曆有，`perRiver` 沒有倍數線（`pers` 是 null）。剛上市的 7823 只有 11 個月營收、沒有股利。虧損的 6550 沒有股利，`perRiver` 沒有倍數線、`avgPrice` 有 null、`epsAcc4Q` 是負數。
- **`revenues`**：`data.result.revenues[]`，新到舊。數字都是字串，百分比是百分數（`"59.71"`）。
  - 月：60 個月，`date` 是月初（`2026-10-01T00:00:00+08:00`）；`revenue`（元）、`revenueAcc`（累計）、`revenueMoM`、`revenueQoQ`、`revenueYoY`、`revenueYoYAcc`；`lastYear` 是去年同月的同組欄位；`eps` 在月資料裡是 `"0.00"`，不用。[已驗證 2026-12-08] 2330 10 月 586,890,319,000 元、年增 59.71%，與證交所 `t187ap05_L` 相同。
  - 季：20 季，`date` 是季末月的月初（`2026-09-01` 是 Q3）；`eps` 是**單季**，不是累計：2026 Q1–Q3 為 22.08、27.25、29.43，合計 78.76，證交所 `t187ap14_L` 的累計 78.75（四捨五入差）。
  - 各檔的最新月份不同：12/10 時 2330 到 10 月、6488 與 7823 已有 11 月（月營收在次月 10 日前公布）。
  - 金融股的 `revenue` 是淨收益，季增可能很大（2881 去年同季的季增 3185%）。
- **`dividendsByYear`**：`dividendByYear[]`，新到舊，2330 有 68 列，回到 1992 年。三種列：
  - `recordType: "YEAR"` 而且沒有 `exDate`：年度彙總，通常是一年配多次的那幾年（也有沒配息的年度：2881 的 `yearBySort` 2009、`cash` 是 `"-"`），`yearBySort` 是**現金發放年度**（2330 的 2026 Q2 在 2026-12-10 除息、2027-01-07 發放，算進 2027），`exDividend.cash`、`exRight.stock`、`ytmCashByExDate`（殖利率，百分數）。
  - `"SUB"`：一次發放。`year`（所屬年度）、`period`（`FY`、`H1`、`H2`、`Q1`…`Q4`）、`exDate`、`exDatePreviousClose`（`{raw}`，早年是 `"-"`）、`exDividend`（`cash`、`cashPayDate`、`date` 除息日、`recoveryDays` 填息天數、`recoveryExpired`）、`exRight`（`stock`、`stockPayDate`、`date` 除權日、`fromCapitalReserve`、`fromRetainedEarning`）。
  - `"YEAR"` 而且有 `exDate`：一年只配一次，同時是彙總與發放。
  - 配股與配息的日期可以不同：2881 2024 年度配息 2025-07-01 除息、配股 0.25 元 2025-09-25 除權。`stock` 的單位是元（以面額計）。
  - [已驗證 2026-12-10，審查時用證交所 STOCK_DAY 核對] **`exDatePreviousClose` 是列上 `exDate` 前一個交易日的收盤，`exDate` 是兩個日期裡較晚的那個**：2881 2024 年度的 `exDatePreviousClose` 是 89（09/24，除權前），除息前（06/30）是 87.30；`ytmCashByExDate` 4.87 卻是 4.25 ÷ 87.30，用的是除息前收盤。2023 年度同樣。所以兩個日期不同時，core 不採用這個收盤（`previousClose` 為 null），殖利率照用。
  - **已公告、還沒除息的列**：`exDatePreviousClose` 與 `ytmCashByExDate` 是錄製當時的最新收盤與以它算的殖利率（2330 2026 Q3 除息日 2027-03-11，`exDatePreviousClose` 2120），`isUpcoming` 卻是 false，不可靠。core 依日期自己判斷 `upcoming`，這時不給收盤與殖利率。
  - [推論] `recoveryDays` 是除息後回到除息前收盤的交易日數，null 是還沒填息；`recoveryExpired` 的意思沒有查證。
- **`symbolCalendars`**：`calendars[]` 最多 30 筆，新到舊，`pagination` 是 null。`eventType`：`dividend`（`detail` 有 `exDate`、`payDate`、`cash`、`stock`）、`earningsCall`（`date` 含時刻、`corpReviewName` 國內／國外、`place`、`information`）、`shareHoldersMeeting`（`date`、`place`、`startOfNonTransfer`／`endOfNonTransfer` 停止過戶）、`stopLon`（停券：停止融券賣出，通常在股東會與除權息前後；沒有 `detail`）。2330 的 30 筆裡有 13 筆停券。
- **`perRiver`**：`date`（`2022/01`…`2026/12`，舊到新，60 個月）、`avgPrice`（月均價）、`epsAcc4Q`（近四季 EPS）、`pers`（6 個倍數，例如 12.5 … 34.9）、`"0"`…`"5"`（各倍數的價格，等於倍數 × 近四季 EPS：12.5 × 23.01 ≈ 287.63）。都是字串。近四季 EPS 不是正數或資料不夠時，`pers` 是 null，也沒有 `"0"`…`"5"`。
- 資料量：月營收約 29 KB、季 9 KB、股利 7–31 KB、行事曆 12 KB、河流 5 KB。

### 13.1 公司基本資料：`StockServices.fundamental`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.fundamental;symbol=2330.TW
```

- Yahoo 個股「基本資料」頁的 `QuoteFundamental` 就是它（頁面 HTML 裡內嵌同一份）。core：`fetchYahooCompany`（`services/fundamentals.ts` 的 `company` 部分）。[已驗證 2026-12-11 12:50：2330、6488、2881、0050；錄製 `fundamental-2330.json`、`-0050.json`]
- `data.result`：`nameUs`、`sectorName`、`foundedDate`／`listingDate`（`19870221`）、`director`（董事長）、`president`、`spokesperson`、`business`（主要業務，內含 `\r\n`）、`url`、`address`、`phone`、`cpa`（簽證會計師事務所）、`serveAgent`（股務代理）、`capital`（實收資本額，元）、`capitalShares`（已發行股數）、`marketValue`、`dirSupSHRt`（董監持股 %）、`updatedTs`（每天 08:02 左右），另有本益比、近年殖利率、股東會、除權息、`trendPrice`、`trendTrade`（法人連買連賣）、`ma5Trend` 等。
  - **`marketValue` 是百萬元、以前一日收盤計**：2330 的 54,717,288.04 = 25,932,364,970 股 × 12/10 收盤 2,110（差 2 百萬是四捨五入）。tickside 用 `capitalShares` 乘現價自算（`compute/quote-metrics.ts` 的 `marketValue`、`turnoverRate`）。
  - 2330 的 `capitalShares` = `capital` ÷ 面額 10。[未驗證] 面額不是 10 元的公司（部分 KY 股）是否仍是實際股數。
  - ETF（0050）回投信的人名與地址，`capitalShares`、`marketValue`、`business` 都是 null。
- 約 3.6 KB。所以市值、週轉率不需要證交所 `t187ap03_L`（1.3 MB）。

## 14. 注意股、處置股：證交所 RWD `announcement/notice`、`punish`，櫃買 `bulletin/attention`、`disposal`

```
GET https://www.twse.com.tw/rwd/zh/announcement/notice?startDate=20261208&endDate=20261210&response=json
GET https://www.twse.com.tw/rwd/zh/announcement/punish?startDate=20261210&endDate=20261224&response=json
GET https://www.tpex.org.tw/www/zh-tw/bulletin/attention?startDate=2026/12/08&endDate=2026/12/10&response=json
GET https://www.tpex.org.tw/www/zh-tw/bulletin/disposal?startDate=2026/12/10&endDate=2026/12/24&response=json
```

- 用途：注意股與處置股的標示（自選列、詳情標題、MCP `get_quotes` 的 `flags`）。
- tickside 用法：`packages/core/src/data/sources/{twse,tpex}/announcements.ts`，由 `services/trading-notices.ts` 組合（注意從前一個交易日到今天、處置從今天起 14 天，共 4 個請求），`compute/trading-flags.ts` 算某一天的標示。
- 為什麼不用 OpenAPI（`openapi.twse.com.tw/v1/announcement/notice`、`punish`，櫃買 `tpex_trading_warning_information`、`tpex_disposal_information`）：[已驗證 2026-12-10 16:54] 都只有「最新一份」、不能指定日期；證交所的 `notice` 在當天名單公布前只回一列全空的佔位（`Code: ""`），連前一天的也看不到；櫃買的 `Last-Modified` 是 16:00，內容仍是前一天。RWD 頁可以查區間，一次拿到前一天與今天。
- [已驗證 2026-12-10，錄製 `tests/fixtures/{twse,tpex}/` 的 `notice-*`、`punish-*`、`attention-*`、`disposal-*`]
  - 區間的意義不同：**注意依公告日**篩選；**處置依處置期間重疊**篩選（查 12/10–01/10 會回 12/03 公告、期間 12/04–12/10 的華通），所以今天公告、明天才開始的處置也查得到。
  - 證交所：`fields` 加 `data`（列是陣列，第一格「編號」是數字）。注意的日期是 `115.12.09`，處置的公布日期是 `115/12/09`、期間是 `115/12/10～115/12/16`（全形波浪號）。[已驗證 2026-12-16，錄製 `twse/punish-20261216-marked.json`] 處置的公布日期**可能前置星號**：`*115/12/16`（911868 同方友友-DR，當天公告、隔天起處置；同查詢的其他 4 列沒有）。證交所頁面沒有說明星號的意思 [未驗證]；tickside 去掉星號照常解析。解析失敗會讓證交所整個市場的注意、處置都標成取不到。沒有資料時 `stat: "OK"`、`data: []`。注意含權證（6 碼代號）。
  - 櫃買：`tables[0]` 的 `fields` 加 `data`，`stat: "ok"`。期間是 `115/12/10~115/12/18`（半形）。處置的「證券名稱」格夾著連結（`同亨(../../mainboard/...)`）；「注意交易資訊」多款時以 `<br>` 分隔。**沒有新處置的日子會插一列佔位**：代號空白、「處置內容」是「本日無處置資料」（查 11/10–12/10 看到 5 列），tickside 略過代號空白的列。
  - 注意的期間：兩所都沒有寫一則注意公告「算到哪天」。櫃買標題的「公布注意期間為 X 至 Y」只是回顯查詢的 startDate、endDate（查 12/01–12/09 就回 12/01 至 12/09，tickside-reviewer 2026-12-10 驗證），不是規則。tickside 的慣例：公告日當天（公布後）與下一個交易日都顯示「注意」，因為公告在收盤後，下一個交易日是投資人實際要留意的那天。[推論] 其他看盤軟體也大致如此，未查證。
  - 撮合間隔寫在處置全文裡：證交所「約每二分鐘撮合一次」（國字，也看過「約每十分鐘」「約每四十五分鐘」以分盤集合競價），櫃買「約每2分鐘」。一個月內的處置都是 2 分鐘，只有措施寫「人工管制撮合」的兩筆不同。**全文可能寫兩個不同的間隔**（2026 全年證交所 4 筆、櫃買 17 筆，tickside-reviewer 驗證）：可轉債同時寫自己的與標的股票的（76101：5 與 20 分鐘），8 月新制的修正附註也寫新舊兩個，先後順序不固定；tickside 此時回 `null`，不猜。
  - 處置措施：證交所有「第一次處置」「第二次處置」「人工管制撮合」；櫃買有「第一次處置」「再次處置」。同一檔可能同時有兩筆期間重疊的處置（櫃買 68702 騰雲二：12/04 公告的到 12/11、12/09 公告的再次處置 12/10 起）。
  - 大小：證交所注意兩天約 2–7 KB、處置約 12 KB；櫃買注意兩天約 12 KB、處置約 24 KB（處置全文佔大部分）。一個月的證交所注意約 500 列。
  - [已驗證 2026-12-10，從 16:56 起每 5 分鐘查一次，單日觀測] **公布時刻**：證交所注意在 17:41–17:46 之間出現（17:46 已有 13 筆）；櫃買注意與當天公告的處置在 17:46–17:51 之間（26 筆、4 筆）。證交所當天沒有公告新處置（隔天查 12/10 公告的是 0 筆），所以證交所處置的時刻沒量到；[推論] 和注意同一批公布。`PUBLISHED_BY.notices` 是 18:30，比觀測晚約 40 分鐘，和法人同樣的邊際；晚於這個時刻還沒出現時，擴充功能每 30 分鐘重抓（performance.md「網路與輪詢」）。
- **注意累計（處置預告）**：「公布注意累計次數可能達處置標準之有價證券」，交易所的說明是：名單上的證券**下一個交易日再被公布注意，就會公告處置**（實際以次一營業日公告為準）。[已驗證 2026-12-11 12:40，錄製 `twse/notetrans-20261210.json`、`tpex/warning-note-20261210.json`]
  - 證交所：`GET https://www.twse.com.tw/rwd/zh/announcement/notetrans?response=json`。**只有最新一份**，`date` 參數被忽略；日期只在 `title`（「115年12月10日 公布注意累計次數…」），列是 `[編號, 證券代號, 證券名稱, 近期達本公司「公布注意交易資訊」標準之情形]`（「115年12月9日至115年12月10日連續二次」）。12/10 的名單 2 檔（含 TDR 911868）。OpenAPI `announcement/notetrans` 內容相同但沒有日期。
  - 櫃買：沒有找到 bulletin 頁（猜的幾個路徑都 302），用 OpenAPI `GET https://www.tpex.org.tw/openapi/v1/tpex_trading_warning_note`：陣列，每列 `Date`（`20261210`）、`SecuritiesCompanyCode`、`CompanyName`、`AccumulationSituation`；含權證。12/10 的名單 7 檔，`Last-Modified` 是 12/10 23:30（台北），[未驗證] 實際的更新時刻。
  - 大小各約 1 KB。tickside 用 `services/trading-notices.ts` 和注意、處置一起抓（共 6 個請求），名單日與下一個交易日顯示（同注意的慣例）。名單失敗只影響注意累計，不影響該市場的注意、處置；每份名單的日期另外回傳（`warningLists`），證交所空名單也有標題日期，櫃買空名單沒有日期。
  - [已驗證 2026-12-11 14:02，tickside-reviewer] 櫃買 OpenAPI 的 `Last-Modified` 已是 14:00，內容仍是 12/10：`Last-Modified` 不代表名單更新。兩所新名單的實際公布時刻未量。

## 15. 分價與成交明細：Yahoo `priceByVolumes`、`priceByTimes`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.priceByVolumes;symbol=2330.TW
GET …/StockServices.priceByVolumes;period=quarter;symbol=2330.TW
GET …/StockServices.priceByTimes;symbol=2330.TW
GET …/StockServices.priceByTimes;symbol=2330.TW;offset=30
```

- **誰在用**：tickside（core `data/sources/yahoo/trade-detail.ts`、`services/trade-detail.ts`；MCP `get_volume_profile`、`get_time_and_sales`；詳情頁的「分價」「明細」）。非官方端點，從 Yahoo 前端程式找到。
- **涵蓋** [已驗證 2026-12-11 10:31–10:38 盤中]：上市（2330）、上櫃（6488）、ETF（0050）、權證（030001）都有。指數（`^TWII`）回 HTTP 400、美股與不存在的代號回 404，錯誤本文都是 `{"message":"request failed"}`。期貨（`WTX&`）兩個都有資料（量的單位是千口，`"0.010"` = 10 口），但分價出現了 39,433 這種遠離當天日盤價位（約 36,600）的價格，[推論] 含前一晚的夜盤，未查證；tickside 不用在期貨。
- **`priceByVolumes`**：`date`（交易日，`2026-12-11T00:00:00+08:00`）、`support`、`resistance`、`priceByVolumes[]`（`price`、`priceFrom`、`priceTo`、`volumeK` 張，都是字串）、`pagination`。
  - 當日：**每個成交過的價位各一列**，高價在前，不是固定 10 個（2330 當時 7 個、6488 28 個、0050 38 個；frontier §2.5 的「10 個價位」是 12/08 那天剛好成交了 10 個價位）。`priceFrom`、`priceTo`、`support`、`resistance` 都是 null。**盤中即時**：2330 加總 16,331 張，同一時間報價的成交量 16,334 張。沒有內外盤的拆分。
  - 近一季（`period=quarter`）：10 個價格區間（`priceFrom`–`priceTo`，`price` 是 null），區間之間有缺口（2530–2590、2485–2525）；`support` 1990、`resistance` 2150。**含當天的成交**：最低的區間在 1 分多鐘內從 155,842 增加到 155,934 張，同期間 2330 在 2,000–2,005 成交。
- **`priceByTimes`**：`priceByTimes[]`（`time` UTC ISO、`price`、`change` 對昨收、`volumeK` 張、`limitUp`、`limitDown`）、`pagination`（`resultsTotal`、`nextOffset`）。
  - **5 秒彙總的快照，不是逐筆**：時間都對齊 5 秒，沒有成交的 5 秒不列出（8478 漲停時幾分鐘一列）。新到舊，每頁固定 30 列；`limit`、`time` 參數都被忽略（`time=` 帶今天或前一天都回最新一頁）。
  - **最新一列在它的 5 秒結束前就出現，之後同一列會被改寫** [已驗證 2026-12-11 11:04–11:05，tickside-reviewer 以 1.5 秒間隔輪詢 2409]：`03:04:40Z` 先是 22.50／1 張、之後 6 張；`03:05:10Z` 從 22.50／4 張變成 22.55／14 張。時間標在 5 秒區間的尾端。合併新舊頁時要以後抓的為準。
  - **每列只有一個價格，同一個 5 秒裡的其他成交價看不到** [已驗證 2026-12-11 約 10:45，tickside-reviewer 抓整天比對]：總量和當日分價一致（2905 都是 413 張、1234 都是 69 張），但各價位的量對不上（2905 的 12.80：分價 93 張、明細 45 張），1234 在分價有 30.80（5 張），明細沒有任何一列是 30.80。所以各列價格的最高最低不一定是實際的高低。[推論] 列的價格是那 5 秒的最後成交價，未驗證。
  - `change` 對當天的參考價；[推論] 除權息日是除權息參考價而不是昨收，未在除權息日核對。
  - 2330 在 10:32 有 1,014 列；最早一列是 09:00:05，量 4,258 張，[推論] 是開盤集合競價。frontier §2.5（12/08 盤後）的最後一列是 13:30:00、6,626 張，等於收盤集合競價。
  - **翻頁用 `offset`，從最新一列往回算**：盤中有新列時，同一個 offset 指向的列會往後移，所以接著翻的頁會和前一頁重疊幾列（10:31 的第一頁結束在 02:28:30Z，隨後 `offset=30` 的第一列是 02:28:35Z），不會漏列。core 以 `time` 去重（`compute/trade-detail.ts` 的 `mergeSnapshots`）。超過最後一頁時回空陣列。
  - **`limitUp`、`limitDown` 不可信**：8478 在漲停價 112 成交的列都是 false（當時 `rank` 的 `limitUp` 是 true）。core 不讀這兩個欄位。
- **收盤後**仍是當天的資料 [已驗證 2026-12-11 14:00，2330]：`priceByVolumes` 的 `date` 是 12/11，各價位加總 32,658 張等於報價的成交量；`priceByTimes` 第一列是 `05:30:00Z`（13:30:00）2,010／3,296 張，即收盤集合競價，當天共 2,741 列。[未驗證] 開盤前（08:30–09:00）回哪一天，要在那個時段看。
- 資料量：當日分價 0.6–3 KB、近一季 0.8 KB、明細每頁約 3.4 KB。

## 16. ETF 資料卡與持有個股的 ETF：Yahoo `etfInfo`、`relatedETFs`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/ApacFinanceServices.etfInfo;etfRegion=tw;etfSymbol=0050.TW
GET …/StockServices.relatedETFs;symbol=2330.TW
```

- **誰在用**：tickside（core `data/sources/yahoo/etf.ts`，`services/fundamentals.ts` 的 `etf`、`etfHolders` 部分；MCP `get_fundamentals`）。非官方端點。
- **`etfInfo`** [已驗證 2026-12-11 12:30 盤中，0050、00878、00679B（上櫃債券）、00631L（槓桿）、00919、00400A（主動）；錄製 `etf-info-0050.json`、`-00679B`、`-00400A`]：
  - `basicInfo`：基金全名（`fundDisplayName.local`）、投信（`providerCompanyName.local`）、標的指數（`primaryProspectusBenchmark`；主動型可能是空字串（00400A），也可能寫績效比較指標（00981A「發行量加權股價指數」，不是追蹤對象；tickside-reviewer 2026-12-11 驗證））、`category`（指數型、主動型、一般型股票）、`inceptionDate`（`2003/06/25`）、`totalAssets`（元，字串）與 `totalAssetsDate`（當天）、`managementfee`（`0.3200%`）、`divCashFreq`（`Monthly`、`Quarterly`、`Semi-Annual`；00631L 是 null）、經理人、保管費文字。
  - `performance`：`totalReturn`（`price_1w`…`price_1y`、`priceYtd`、`price_2yl`…`price_10yl`）、`navReturn`（`nav_…`）、`priceReturn`，`returnDate` 是前一個交易日；`premiumDiscount`（前一日折溢價 %）。
    - **`priceReturn` 不處理分割**：0050 2025 年 1 拆 4，`priceReturn.price_2yl` 是 −31.47，換算成兩年累計約 −53%，正好是拆分造成的；tickside 用 `totalReturn`（含息、已調整）。
    - **2 年以上（`_2yl`）是年化** [推論，依數字反推]：0050 `totalReturn.price_2yl` 39.67，累計解讀要 +39.67%，但兩年前約 49.25（拆分後）到 12/10 約 92 是 +87%，年化約 37%，含息後接近 39.67。`changeData` 的數字前後矛盾（`price: 0.47`、`percent: -0.52`），不用。
  - `portfolio`：`assetAllocation`（股、債、現金、其他 %，週資料 12/05）、`investIndustryWeights.detail`（產業權重，12/05）、`top10Holdings.holdingDetail`（前十大，**10/01**，約一季揭露一次；`ticker` 是 `2330.TW`，海外持股是 ISIN 例如 `US912810UK24`）。各自帶日期。00631L 的前十大只有 1 筆、產業 2 筆。沒有的清單是 **null**，不是空陣列：00635U（黃金期貨）的 `assetAllocation` 與兩個清單都是 null，00632R 的 `top10Holdings.holdingDetail` 是 null（2026-12-11 15:40 驗證，錄製 `etf-info-00635U.json`、`-00632R.json`）。
  - `dividend.historical`：配息歷史（tickside 的〔配息〕已用 `dividendsByYear`，不讀這裡）。
  - 個股（2330）與不存在的代號都回 **HTTP 500** `{"message":"request failed"}`；core 只對 ETF 呼叫。
- **`relatedETFs`** [已驗證 2026-12-11 12:35；錄製 `related-etfs-2330.json`]：陣列，每列 `symbol`、`name`、`investRate`（這檔股票在該 ETF 的比重 %）、`totalAssetsM`（ETF 規模，百萬元）、`updatedTs`（`2026-11-30T15:00:59Z`，台北 11/30 23:00，約月底的資料）。2330 有 70 檔（0052 64.85%、0050 57.57%…）、6488 4 檔、1101 與 0050 是空陣列。`symbols=` 或 `ApacFinanceServices` 前綴回 400。
- 資料量：`etfInfo` 約 5 KB，`relatedETFs` 2330 約 9 KB。

## 17. 全市場家數：Yahoo 選股器 `fetchScreenerResult`

```
GET https://tw.stock.yahoo.com/_td-stock/api/resource/StockServices.fetchScreenerResult;criteria=<雙重 JSON 字串化>;offset=0;limit=50
GET …/StockServices.screenerCriteria
```

- **誰在用**：tickside（core `data/sources/yahoo/screener.ts`，`services/market-overview.ts` 的 `fetchHighLowCounts`、`fetchMaBreadth`；MCP `get_market_overview` 的 `highsLows`、`postClose.maBreadth`）。非官方端點，從 Yahoo 選股器頁的程式（`Screener.*.js`）找到。
- **參數**：`criteria` 是 `JSON.stringify(JSON.stringify({criteria:[{id, values}]}))` 再 URL 編碼（頁面就是這樣送）。條件清單來自 `screenerCriteria`（約 38 KB，每個條件 `id`、`title`、`matrix` 的可選值）。
- **未登入時只回 2 筆**，但 `screenerResultQuotesTotal` 是完整家數；`screenerResultDataTime`（`2026/12/11 12:36`，台北）是結果時間，各條件各自快取，時間可能差十幾分鐘。[已驗證 2026-12-11 12:20–12:40 盤中]
  - [已觀測 2026-12-24 08:25，經 MCP，[issue #9](https://github.com/tickside/tickside/issues/9)] 收盤後不一定會重算到收盤：隔天開盤前，新高新低四個條件中最舊的結果時間仍是前一天盤中的 11:41。
- 可當家數用的條件（2026-12-11 12:3x 的值）：
  - `highestPrice`：`highestPriceIn3Days`／`5Days`／`20Days`（54）／`60Days`／`240Days`（10）。盤中會變（frontier 12/08 盤後是 14:30 的結果）。
  - `lowestPrice`：只有 `lowestPriceIn240Days`（79）。
  - `limitUp`（14）、`limitDown`（97），`values` 是空陣列。
  - `priceMaUp`／`priceMaDown`：`price5MaResult`、`price20MaResult`（站上 1007、跌破 980）、`price60MaResult`（316、1680）。**用前一交易日收盤**：回應的 `screenerResultFields` 是 `{"price1D":"股價(前一日)"}`，列出的兩筆各附 `price1D`；1460 現價 6.00 低於自算 20MA 6.04，但前一日 6.13 在上，被算進站上。站上加跌破約 1,990 檔，就是選股器的母體（上市加上櫃，[推論] 不含 ETF，未逐檔核對）。
    - [已驗證 2026-12-14 14:39，週一；錄製 `screener-ma20-up.json`] `price1D` 是上週五 12/11 的收盤（1460 是 6.09、8099 是 177，和 Yahoo 日 K 相同；8099 的 177 高於截至 12/11 的 20MA 171.35，被算進站上）。值：5 日 381／1590、20 日 537／1455、60 日 227／1770，三條線的站上加跌破是 1971、1992、1997，不完全相同（[推論] 上市不足 N 日或剛好等於均線的不算）。
    - **結果時間不是資料日期**：各條件各自快取（同一刻有 13:30、14:30），Yahoo 換成新的收盤時也不更新它；2026-12-15 整個盤中，站上 5 日線那一條都停在「12/14 12:56」。
    - **換日的時刻** [已驗證 2026-12-14 14:40 到 12-15 15:46，每 15 分鐘記錄六個條件]：
      - 盤中穩定：12/15 09:08–14:45 六個家數完全不變（1595、548、1445、245、1749 等），是 12/14 收盤的狀態；12/14 14:40–14:55 也不變。
      - 收盤後換成當天的收盤：12/14 從約 15:10 開始，各台伺服器先後換（同一刻連續請求會在新舊值之間交替，例如 60 日跌破 1770 與 1758）；18:13–20:00 出現離譜的值（5 日跌破 890、20 日站上 207、60 日站上 92），約 21:54 穩定成 12/14 收盤的值，之後整晚到隔天盤中都不變。12/15 從 15:15 開始變。
      - 先前把 12/14 15:0x 的新舊值交替推論成「伺服器各自的結果、差約 1%」，其實是換日的開始。
    - core 的 `maBreadthDate` 因此依**抓取時刻**推日期：交易日 22:00 以前是前一交易日，22:00 以後是當天（只看過一晚）；只有交易日 09:00–14:30 抓到的才標 `dateConfirmed`（`MA_DATE_VERIFIED`），擴充功能只存這些。
    - `pnpm test:live` 檢查 `price1D` 仍是「股價(前一日)」。
  - `changePercentUp`（`changePercent1D`…`10D` × 1/3/5/9%）：1D 漲幅 > 1% 有 1067 檔，大跌日不合理，[推論] 是前一日的漲跌，未查證；tickside 不用。
- 不分上市、上櫃；沒有市場條件。
- 資料量：每個請求約 1 KB。

## 18. CMoney 族群：股市爆料同學會概念頁的 Nuxt 狀態

```
GET https://www.cmoney.tw/forum/concept/C50020   （任一概念頁都一樣；約 960 KB HTML）
```

- **誰在用**：tickside（core `data/sources/cmoney/groups.ts`、`services/cmoney-groups.ts`；MCP `get_group_ranking`（source: cmoney）、`get_sector_constituents`（kind: cmoney））。
- **限制**：`robots.txt` 是 `Allow: /`（只擋 `/member/` 等）；前端的 `POST /forum/api/dtno` 未登入回 401，不嘗試。成分只在 tickside 內顯示與計算，不轉載、不散布。
- **資料在哪** [已驗證 2026-12-14 17:43]：頁面的 `window.__NUXT__` 不是 JSON，是 Nuxt 2 的 IIFE（`(function(a,b,…){a.x=…;return {…}}("…",1,…))`，重複的值提到參數）。`state.dtno` 裡：
  - `classStockSortDataMap`（`new Map`，315 組）：`{id, constituentStocks: "3037、3189、8046", name}`。`id` 的前兩碼分家族：`C5` 概念（157，名稱 `概念股_CoWoS`）、`C6` 集團（71，`集團股_台塑`）、`C1`–`C3` 細產業（87，`電子上游-ABF`、`傳產-水泥`）。成分只有代號、沒有市場；共約 2,000 檔，含 TDR（`910322`）。
  - `classStockOverviewMap`（244 組，概念加細產業；集團沒有）：`closingPrice`（族群指數）、`increase`（日漲跌 %）、`weeklyIncrease`、`monthlyIncrease`、`relativeIncrease`、`quotePrice`、`quoteAmount`（後兩者單位未查）。7 組的週、月、相對是 `null`（含電子上游-IC-設計 83 檔、PCB-製造，不像新組；原因未查）。
  - 概念索引頁（`/forum/concept`，570 KB）的兩個 Map 是空的，所以要抓個別概念頁。
- **解析**：擴充功能不能 `eval`（MV3 CSP），core 的 `nuxt-state.ts` 把腳本當資料讀：斷詞、把參數綁到引數、只解析指定屬性後面的字面值（陣列、物件、`new Map`、`!0`、`void 0`、`Object.create(null, …)`）。單元測試以「在 Node 實際執行錄製的腳本」為對照，兩個 Map 逐筆相同。前端改版（不再用 Nuxt 2、改名）就會失效，`pnpm test:live` 會偵測。
- **漲跌的意義**：
  - `increase` 是 CMoney 族群指數的漲跌，不是成分的簡單平均。[已驗證 2026-12-14] ABF（3037、3189、8046）是 −1.65%，三檔等權平均 −2.91%（+0.17、−2.22、−6.69）；[推論] 依市值加權。
  - `relativeIncrease` ＝ `increase` − 加權指數當日漲跌。[已驗證 2026-12-14] 237 組的差全部是 0.58，等於加權當天 +0.58%。
  - 週、月的計算區間 CMoney 沒有說明（ABF 週 −24.01% 大於三檔各自五日的跌幅，未查證）。
- **日期**：頁面沒有任何日期。盤中顯示前一交易日的值（[已驗證 2026-12-11 12:3x，frontier]），收盤後換成當天：[已驗證 2026-12-15，09:07–15:56 每 30 分鐘記錄 ABF、水泥、水資源] 13:56 仍是 12/14 的值，14:26 已是 12/15 的值（ABF −6.70%），之後不再變；盤中完全不動（只看過一天）。core 用上一點推日期：各組隱含的加權漲跌（`increase − relativeIncrease`）比對加權日 K 最近 3 個交易日的漲跌（容許 CMoney 兩位小數的誤差），取最新相符的一天（`compute/session-by-change.ts`）；對不到就是 `null`。
- 資料量：每天約 1 MB（HTML 960 KB，狀態腳本 364 KB）。限流每 10 秒 2 個。

## 19. 全市場每日收盤與還原事件（證交所、櫃買 RWD）

- **誰在用**：core `services/market-days.ts`（每日收盤的回補）。用途與儲存見 [ADR 0025](../decisions/0025-market-days-indexeddb.md)。
- 以下 [已驗證 2026-12-22]，查 2026-12-21 與往前 62 個交易日。

| 內容 | 端點 | 事實 |
|---|---|---|
| 上市收盤 | `www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=YYYYMMDD&type=ALLBUT0999&response=json` | 約 250 KB；`tables` 裡列數最多的那張是個股（約 1,400 列）。沒成交的價格是 `--` |
| 上櫃收盤 | `www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=YYYY/MM/DD&type=EW&response=json` | 約 147 KB，約 1,020 列。沒成交的價格是 `----` |
| 上市除權息 | `rwd/zh/exRight/TWT49U?startDate=YYYYMMDD&endDate=…&response=json` | 一次可查一段期間；有除權息前收盤價與參考價。日期是 `115年09月01日` |
| 上櫃除權息 | `www/zh-tw/bulletin/exDailyQ?startDate=YYYY/MM/DD&endDate=…&response=json` | 同上，日期是 `115/09/01` |
| 上市減資 | `rwd/zh/reducation/TWTAUU?startDate=…&endDate=…`（路徑就是這個拼法） | 停止買賣前收盤價與恢復買賣參考價 |
| 上櫃減資 | `www/zh-tw/bulletin/revivt?startDate=…&endDate=…` | 同上，日期是 `1150630` |
| 上市面額變更、ETF 分割 | `rwd/zh/change/TWTB8U`、`rwd/zh/split/TWTCAU`（同樣的期間參數） | 同上 |
| 上櫃面額變更、ETF 分割 | `www/zh-tw/bulletin/pvChgRslt`、`etfSplitRslt` | 同上；查 2025 年起上櫃 ETF 分割是 0 列，欄位未對照過實際資料 |

- **除權息表很慢，而且和期間長短無關**：`TWT49U` 查 1 到 6 個月花 4 到 17 秒；一年的有時 1.2 秒，有時超過 20 秒；四年的超過 12 秒沒有回應。所以一次最多查 180 天，逾時放寬到 60 秒，並且和收盤同時抓。
- **減資、面額變更、分割可以一次查很多年**：[已驗證 2026-12-29] 上市 2011-01-03 至今三張表共 432 筆，各不到 1 秒。上櫃減資 2013 年至今 301 筆約 11 秒，約一年一秒；面額變更 15 筆 0.1 秒，但**起日早於約 2011 年會回 0 筆、不報錯**，所以從 2013 年查。
- **櫃買有時把請求轉到 `/errors`**：[已驗證 2026-12-29 晚間，同一個網址時好時壞] 302 之後是狀態 200 的網頁，不是 JSON。`request.ts` 當成連線失敗（`http`）處理。原因未知，可能是請求太密集。
- **沒有單一股票的查詢**：[已驗證 2026-12-29] `TWT49U` 的 `stockNo`、`exDailyQ` 的 `code` 都不生效，回整個市場；上櫃 2010 年至今 12,635 列、2.6 MB、12 秒，上市一年 7 秒。
- **Yahoo 的 K 棒沒有還原台股的分割與減資**：[已驗證 2026-12-29] 0050（2025-06）、8070（2020-08）、6548（2019-09）、2412（2011-01）的月 K 都有跳空。
- **含現金增資的除權日有兩個參考價**：[已驗證 2026-12-28，`TWT49U` 2026 年至今 960 筆普通股] 902 筆的漲跌停都是除權息參考價的 ±10%、向內取到跳動單位；另外 58 筆的 `減除股利參考價` 不同（現金增資），漲停用兩者較高的算、跌停用較低的算，全部吻合。上櫃的表有同名欄位，還沒對照過實際的現金增資。
- **最早的資料**：上市收盤 2004-02-11、上櫃 2007-07-02，欄位名稱和現在相同。上市減資表（`TWTAUU`）的起日早於 2011-01-01 會回「查詢開始日期小於100年1月1日」，所以程式只用 2011-01-03 以後的上市資料。上櫃早年把沒成交的價格寫成 `0.00`（2007-07-02 的 4801）。
- **沒有資料的日子**：證交所 `stat` 是「很抱歉，沒有符合條件的資料!」且沒有 `tables`；櫃買是 `stat: ok`、0 列。休市、當天尚未公布、臨時停市都長這樣，要靠日期分辨。2026-10-23 兩所都沒有資料，但不在證交所的休市日清單裡（[推論] 臨時停市）。
- **當天的收盤幾點有、幾點不再變**：[已驗證 2026-12-22，13:30–16:30 每 5 分鐘、之後到約 18:10 每 15 分鐘一次，單日觀測] 上市 14:00 第一次出現（1,406 檔），內容在 14:10、14:45 之前各改一次，17:25–17:40 之間又改一次；上櫃 14:05 第一次出現（1,024 檔），之後沒有再變。只比對了整份內容是否相同，沒有記下改了哪些欄位；[推論] 17 點後那次是鉅額交易計入成交量。
- **證交所漲跌欄的 `X` 是「不比價」，不只是除權息**：62 個交易日裡，股票與 ETF 的 `X` 不是當天除權息，就是前一個交易日沒有成交或沒有列出，沒有例外。櫃買除權息日的漲跌欄寫「除息」等文字；[已驗證 2026-12-24，抽樣 5 天] 只看過「除息」「除權」「除權息」。`X` 的漲跌價差是 `0.00`，OpenAPI 的 `STOCK_DAY_ALL` 也只寫 `0.0000`、沒有 `X`，和平盤分不出來，所以要漲跌時用這份收盤表（`fetchTwseDayChanges`、`fetchTpexDayChanges`）。

## 20. 全市場單日籌碼與基本面（選股用）

- 以下 [已驗證 2026-12-28] 各打一次，都是 200，不需要 cookie；日期型的查 2026-12-24。大小是未壓縮的。規劃見 [plans/screening.md](../plans/screening.md)。

| 內容 | 上市（`www.twse.com.tw/rwd/zh/`） | 上櫃（`www.tpex.org.tw/www/zh-tw/`） |
|---|---|---|
| 三大法人 | `fund/T86`，187 KB | `insti/dailyTrade`，137 KB |
| 融資融券 | `marginTrading/MI_MARGN?selectType=ALL`，130 KB | `margin/balance`，108 KB |
| 外資持股比例 | `fund/MI_QFIIS?selectType=ALLBUT0999`，171 KB | `insti/qfii`，83 KB |
| 本益比、殖利率、淨值比 | `afterTrading/BWIBBU_d?selectType=ALL`，67 KB | `afterTrading/peQryDate`，71 KB |
| 當沖量 | `dayTrading/TWTB4U?selectType=All`，74 KB | `intraday/stat?date=YYYY/MM/DD&type=Daily`，49 KB |

| 內容（只有最新一期） | 上市（`openapi.twse.com.tw/v1/opendata/`） | 上櫃（`www.tpex.org.tw/openapi/v1/`） |
|---|---|---|
| 月營收（含月增、年增） | `t187ap05_L`，612 KB | `mopsfin_t187ap05_O`，503 KB |
| 累計 EPS、營業利益、淨利 | `t187ap14_L`，408 KB | `mopsfin_t187ap14_O`，330 KB |
| 毛利率、營益率、淨利率 | `t187ap17_L`，387 KB | `mopsfin_187ap17_O`（沒有 `t`），203 KB，896 家 |
| 綜合損益表（一般業，累計） | `t187ap06_L_ci`，1,057 家 | `mopsfin_t187ap06_O_ci`，896 家 |
| 資產負債表（一般業） | `t187ap07_L_ci`，1,057 家 | `mopsfin_t187ap07_O_ci`，896 家 |
| 發行股數、上市櫃日期 | `t187ap03_L`（`上市日期`），1.3 MB，1,102 家 | `mopsfin_t187ap03_O`（`DateOfListing`、`IssueShares`），1.1 MB，903 家 |

- **三大法人**：[已驗證 2026-12-30] 查 12-29 與之前 25 個交易日。
  - 只列當天法人有買賣的證券。沒列出的，Yahoo 個股資料記 0；當天沒成交的也記 0，所以連買會中斷。
  - 換成張數時四捨五入，正負都是五入，和 Yahoo 個股的數字完全相同（7 檔、25 天的外資與投信，共 286 筆）。
  - 上櫃的欄名只有重複七次的 `買進股數、賣出股數、買賣超股數`，沒寫是誰的；順序是外資、外資自營商、兩者合計、投信、自營商自行買賣、避險、自營商合計，最後是三大法人合計。程式逐列驗算加總，順序變了就會失敗。
- **外資持股**：[已驗證 2026-12-30] 用持有股數除以發行股數，和表上的比例一致，且比它的兩位小數精細。公布時刻還沒量過。
- **融資融券**：[已驗證 2026-12-30] 查 12-15 到 12-29 共 10 個交易日。單位是張。
  - 兩個市場的每一列都符合「前日餘額＋買－賣－償還＝今日餘額」（22,516 列）；2330、6488 的融資、融券餘額與資券互抵和 Yahoo 個股相同。
  - 只列可以信用交易的證券。12-29 普通股上市有 31 檔、上櫃有 91 檔不在表上。名單會變：剛開放的從 0 張開始，取消的先標停止融資融券、幾天後移出。
  - 融資與融券的限額都相同；限額是 0 的正好是註記有 `O`（停止融資）的，餘額可以還沒清完。`X`（停止融券）可以單獨出現，這時限額照印，所以可不可以融券要看註記。`!`（停止買賣）也一樣，10 天有 8 列，例如 6870 在 12-16、當天還有成交。註記說的是**下一個交易日**。
  - 上市的欄名重複兩次（先融資、後融券），表在 `tables[1]`；上櫃在 `tables[0]`，註記混著其他代碼（`11OX   C`）。
- **現股當沖**：[已驗證 2026-12-30] 單位是股，都是整張。兩個市場都在第二張表，欄名相同。
  - 只列當天可以現股當沖的證券。12-29 普通股上市有 89 檔、上櫃有 158 檔不在表上（例如處置股），每天都有進出。
  - **還沒公布時，上市照樣回 `stat: OK` 與名單**（14:22 有 1,256 檔），只是沒有股數與金額三欄；休市日也是。上櫃是空表。
  - 當沖率用當沖股數除以每日收盤表的成交股數，10 天、兩個市場都沒有超過 100%。
  - 註明 T 日與 T+1 的數字供參考，T+2 更新的才是最終數。會改多少還沒量過。
- **融資券與當沖的公布時刻**還沒量過：盤中都沒有當天的；Yahoo 的資券在 21:15 出現（§11）。
- **逐日抓的速度**：[已驗證 2026-12-30] 每個請求 0.1–0.5 秒，時間都花在自我限流。擴充功能實測：法人 3 天 1.4 秒，外資持股 6 天 10 秒；60 天約 2.5 分鐘〔推論〕。
- **財報表**：[已驗證 2026-12-29] 損益是當年累計，不是單季。毛利率表沒有金融業。資產負債表依行業分檔：`ci` 一般、`bd` 證券、`mim` 異業有流動資產與流動負債，`basi` 銀行、`fh` 金控、`ins` 保險沒有；上櫃只有 `ci`、`bd` 有資料，其他是一列空白。
  - 同一件事的欄名不一：`資產總計`／`資產總額`、`負債總計`／`負債總額`；代號是 `公司代號` 或 `SecuritiesCompanyCode`，年與季是 `年度`／`Year`、`季別`／`Season`，連同一所的不同表都不同。
- **任一天的本益比**：[已驗證 2026-12-29] `BWIBBU_d` 與 `peQryDate` 每列都有 `財報年/季`（`115/3`、`115Q3`），是本益比用到的最新一季。虧損時上市寫 `-`、上櫃寫 `N/A`。只有上市那張有收盤價。
- **任一天的發行股數**：[已驗證 2026-12-29] 上市在外資持股表（`MI_QFIIS`），上櫃在每日收盤表（`afterTrading/otc`，外資持股表 `insti/qfii` 也有）。一年間變動超過 10% 的：上市 1,061 檔中 85 檔，上櫃 866 檔中 103 檔。
- **月營收**另有 `累計營業收入-當月累計營收`（千元）與 `累計營業收入-前期比較增減(%)`。
- **上櫃個股當沖**：[已驗證 2026-12-29] `intraday/stat` 的第二張表是每檔的當沖股數、買進與賣出金額（12-28 有 861 檔），第一張是全市場占比；最早查到 2014-01-06。
- **上市櫃日期**：[已驗證 2026-12-28] 每家都是 `YYYYMMDD`。轉板的股票是轉到現在這一所的日期（5236：2026-07-16）。這兩張表包含停牌中的公司，每日收盤表沒有。
- **證交所除權息表有時很慢**：[已驗證 2026-12-28 下午，單日觀測] `TWT49U` 一個月 27 秒、半年 60 秒沒有回應；同一天稍早，半年的 13 秒內就回來。
- **產業別**：[已驗證 2026-12-28] 月營收兩張表都有 `產業別`，上市 33 種、上櫃 28 種，名稱一致，只有上櫃的 `金融業` 在上市叫 `金融保險業`。去年同月沒有營收時增減欄是空字串；營收可以是負數（證券業）。單位是千元。

## 風險整理

| 風險 | 程度 | 對策 |
|---|---|---|
| 非官方端點改格式或下線（例如 T86_ALL 已失效） | 必然會發生 | 資料層依來源拆開；解析失敗時保留最後一次的有效資料並標示時間 |
| MIS 限流、封 IP | 中 | 單一佇列加自我限流；只在盤中輪詢；所有自選合併成一個請求 |
| 爬 HTML（例如報價頁、新聞頁） | 高 | 優先使用 JSON 端點，例如 `stockList` 可直接查美股 |
| Yahoo 日線只有約 1.5 年 | 低 | 長週期改用週、月線；需要時再找其他日線來源 |
| 需要 cookie 的端點（MIS `getStatis`、TDCC 歷史查詢） | 中 | 優先選不需 cookie 的替代來源（§8.1、§7.1、§7.3）；TDCC 查詢頁已在擴充功能環境實測可用（§7.2），但要加 host permission，查詢要排成單一佇列 |
| 大型檔案（TDCC 2.4 MB、OpenAPI 數百 KB） | 中 | 背景定期抓取，只保留需要的部分，不在 popup 開啟路徑上 |

## 使用條款與 robots.txt

[已驗證 2026-12-29，`curl` 讀取]

| 主機 | `robots.txt` |
|---|---|
| `tw.stock.yahoo.com` | 對所有爬蟲禁止 `/_td-stock`（tickside 主要使用的路徑）、`/api` 等；另外點名 `ClaudeBot`、`GPTBot` 等 AI 爬蟲，全站禁止 |
| `mis.twse.com.tw` | 全站禁止 |
| `www.twse.com.tw` | 允許，只擋 `/epaper/`、`/FTSE/` |
| `www.cmoney.tw` | 允許，只擋 `/member/` 等 |
| `www.taifex.com.tw`、`www.tpex.org.tw`、`openapi.twse.com.tw`、`openapi.taifex.com.tw`、`mis.taifex.com.tw`、`opendata.tdcc.com.tw`、`www.tdcc.com.tw` | 沒有（回錯誤頁或轉址） |
| `api.nasdaq.com` | 這次沒有回應；先前讀到的是全站禁止（[us-extended-hours-frontier.md](us-extended-hours-frontier.md)） |

- **Yahoo 服務條款**（[legal.yahoo.com](https://legal.yahoo.com/tw/zh-hant/yahoo/terms/otos/index.html)）：禁止基於未獲明確事前允許的目的，以任何自動化方式存取或收集服務中的資料；也不得因商業目的存取或重複使用。
- [未驗證] 證交所 MIS、期交所、櫃買、集保、CMoney、Nasdaq 的使用條款沒有讀過。
- [未驗證] `robots.txt` 與上述條款是否適用於使用者自己觸發的本機工具，沒有法律意見。

## 契約測試

- `packages/core/src/data/sources/sources.live.test.ts` 會對真實端點跑一輪，執行指令是 `pnpm test:live`。
- 修改任何來源模組，或重新驗證本文件時，都要跑一次。
- 失敗代表上游改了格式或擋了請求，不一定是程式退化。
- 單元測試用的是錄製下來的回應，放在 `packages/core/tests/fixtures/<source>/`。
