# 功能缺口與候選功能

本文整理「現有插件都沒有、或做得不完整」的功能，以及每項對應的免費資料來源。

- 優先順序**尚未決定**，由使用者排定。
- 資料來源細節見 [research/data-sources.md](research/data-sources.md)。
- 「現況」欄的縮寫：D = 盯盤、Y = yStock、牛 = 牛馬仔。

## A. 基本盤（現有插件已有，至少要做到同等）

| 功能 | 最佳參考 | 資料來源 |
|---|---|---|
| 自選股即時報價（每 5 秒）、五檔 | D | MIS `getStockInfo` |
| 分時走勢、成交量 | D | Yahoo ApacLibraCharts `1m` |
| ETF 預估淨值、折溢價 | D | MIS `all_etf.txt` |
| 持股損益（含手續費、證交稅） | D | 本機計算 |
| 分組、拖曳排序 | D、Y | 本機 |
| 價格、漲跌幅提醒 | D | MIS ＋ `chrome.alarms` |
| popup 與 side panel 切換 | D | `sidePanel` API |
| 跨電腦同步 | D | `chrome.storage.sync`（注意容量上限） |
| 本益比、殖利率、除權息、新聞 | D | 證交所與櫃買 OpenAPI、Yahoo RSS |

## B. 缺口：候選功能

| # | 功能 | 現況 | 資料來源 | 資料可行性 |
|---|---|---|---|---|
| B1 | **K 棒（日、週、月）、可縮放與拖曳** | D 只有折線；牛只有日 K | Yahoo ApacLibraCharts `d/w/m`（OHLCV，每次 361 筆） | [已驗證] |
| B2 | **技術指標**（均線、KD、MACD、RSI、布林通道…） | 無 | 用 B1 的 OHLCV 在本機計算 | [已驗證] 資料足夠 |
| B3 | **三大法人買賣超**（個股、連續天數） | 無 | 證交所 RWD `T86`、櫃買 `tpex_3insti_daily_trading` | [已驗證] |
| B4 | **融資融券** | 無 | 證交所 `MI_MARGN`、櫃買（待查） | 上市部分 [已驗證] |
| B5 | 集保大戶持股比例 | 無 | TDCC 開放資料 CSV（只有最新一週，約 2.4 MB）；歷史週別要逐週查詢 | [已驗證]；歷史要自己累積 |
| B6 | **台指期、夜盤** | Y 有，但需手動更新 | Yahoo `stockList`（`WTX&`）、期交所 MIS | [已驗證] |
| B7 | 美股 | Y 有，但靠爬 HTML | Yahoo `stockList` JSON（例如 `AAPL`） | [已驗證] |
| B8 | **大盤總覽**（加權、櫃買、漲跌家數、類股漲跌、成交值） | 無 | Yahoo `stockList` 的 `indexMeta`（漲跌家數）、類股代號、MIS `mis_ohlc`（分時） | [已驗證] |
| B9 | 盤中排行（漲跌幅、成交量、成交值、振幅、法人買超） | 無 | Yahoo `StockServices.rank` JSON | [已驗證] |
| B10 | **工具列 badge 或 tooltip**，不開視窗就能看 | Y 只有 tooltip | `action.setBadgeText`、`action.setTitle` | API 現成 |
| B11 | 條件提醒（爆量、漲停打開、碰到均線、法人連買） | D 只有價格；牛有量能訊號 | 組合 A 與 B1–B3 | 可行 |
| B12 | 內外盤、均價、委買賣比 | D 詳情頁有；Y 有委買賣比 | Yahoo `stockList` | [已驗證] |
| B13 | 注意股、處置股標示 | 無 | 證交所、櫃買公告 | [未驗證] |
| B14 | 在網頁上選取或雙擊股票代號就跳出報價卡 | 只有 FinLab（用自家資料） | content script ＋ A | 可行 |
| B15 | 損益計算更精確（最低手續費、當沖稅率、債券 ETF） | D 有簡化版 | 本機 | 可行 |

## C. 設計時要先處理的事項

- **同步容量**：`chrome.storage.sync` 單一 key 8 KB、總量 100 KB。自選與持股要分散到多個 key，或只同步必要欄位。（盯盤把全部放在同一個 key，見 [research/dingpan-teardown.md](research/dingpan-teardown.md)。）
- **MIS 限流**：所有對 MIS 的請求走同一條佇列並自我限流；popup、side panel、背景程式要共用同一份計數。
- **service worker 會被系統終止**：背景提醒不能依賴常駐連線，要用 `chrome.alarms`（最短 30 秒）。
- **來源失效**：每個來源獨立處理錯誤；畫面標示資料時間；失敗時保留最後一次的有效資料。
