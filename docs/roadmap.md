# Roadmap

**本文是進度的唯一來源。** 每個任務結束時更新本文：勾掉完成項目、調整下一步、增刪未決事項。

已完成的里程碑壓縮成一行摘要，細節交給 git log 與架構文件。

里程碑順序由 agent 提出，**使用者已同意依此順序進行**（2026-12-03）。功能來源見 [feature-gaps.md](feature-gaps.md)。

## 目前狀態

- **M0 基礎建設：完成**（2026-12-03）。
- **M1 進行中**：多市場識別碼、市場資料表、Yahoo 報價來源、使用者資料儲存、搜尋、自選清單（含欄位登錄表與迷你走勢）已完成。
- **下一步：交易所休市日**，接著是版面規則（popup 與 side panel 的資訊密度），然後 M1 收尾、進入 M2。

### 已完成

- **調查**：競品拆解、免費資料來源目錄。報價、K 線（含 15、30、60 分 K 與美股、期貨）、法人、融資券、集保、大盤總覽、排行皆已實測。
- **M0 基礎建設**：
  - 專案骨架：WXT、Vue、TypeScript、Tailwind 4、reka-ui、TanStack Query。
  - 工具：oxlint／oxfmt、Vitest（unit、live）、bundle 預算檢查、Playwright smoke 截圖。
  - 分層架構與 lint 強制規則，包含 `compute/` 層的規則。
  - 資料層：request、限流、`SourceError`、zod/mini 驗證；已接上 MIS 報價與 Yahoo K 線。
  - 領域模型：`Quote`、`Candle`。
  - 設計 token：表面、文字、狀態、行情、熱力圖、圖表、疊加線色票，可切換紅漲綠跌與綠漲紅跌。
  - 骨架畫面：popup 與 side panel 顯示加權、櫃買指數，可互相切換。
  - 文件體系：AGENTS、架構文件、ADR 0001–0006。

## 里程碑

### M1 自選股與報價核心（台股、台指期、美股一起做）

- [x] **多市場識別碼與市場資料表**（[ADR 0006](decisions/0006-multi-market-from-m1.md)）：`InstrumentId` 支援 `tse`、`otc`、`fut`、`us`；`MARKETS` 記錄時段（含夜盤、夏令時間）、幣別、量的單位、輪詢延伸。
- [x] **Yahoo `stockList` 報價來源**：期貨、美股的主來源；報價 query 依 venue 分流，各市場只在自己的時段輪詢。
- [x] **dev 防暴量**：報價 `staleTime`、Yahoo 限流器、dev 請求記錄、固定的 dev 瀏覽器 profile。
- [x] **使用者資料儲存**（[ADR 0007](decisions/0007-user-data-storage.md)）：一個群組一個 sync item、只寫差異、版本號與驗證；`stores/` 層的持久化狀態（樂觀更新、合併寫入、外部變更合併）；設定（主題、漲跌配色）已接到 `<html>`。持股與提醒的儲存沿用同一模式，屆時再實作。
- [x] **股票清單與搜尋**：
  - 台股清單來自證交所 `STOCK_DAY_ALL` 與櫃買 `tpex_mainboard_quotes`，第一次輸入時才抓，快取 12 小時。
  - 指數與台指期連續月寫在 `domain/directory.ts` 的靜態清單（Yahoo 搜尋找不到台灣期貨）。
  - 美股用 Yahoo `AutocompleteService`，只在輸入像 ticker 的英文時查詢。
  - 支援代號、名稱、全形、省略前導 0、別名（大盤、小台、費半…）。
  - 搜尋框是延遲載入的 chunk（reka Combobox 太大，不放進首次載入）。
- [ ] **自選清單 UI**：
  - 已完成：群組分頁、新增群組、改名（雙擊或選單）、刪除（選單內二次確認，至少保留一組）、拖曳排序（原生 HTML5 drag and drop）、移除、表頭、迷你走勢（依各市場時段的實際時間比例，期貨只畫最新一盤）、漲跌停反白、價格變動閃爍（尊重 reduced-motion）、成交量附單位。
  - 未完成：長清單虛擬化（200 檔上限下尚未需要，等量測再做）、鍵盤排序。
- [x] **欄位登錄表**（`features/watchlist/columns.ts`）：每個欄位宣告依賴的資料（`quote`、`intraday`），清單只為勾選的欄位抓資料。預設顯示走勢、成交、漲跌；可加成交量、開高低、昨收、振幅。選擇存在 `settings.watchlistColumns`（同步）。
- [x] **開啟時先顯示快取**：報價、1 分 K、證券清單的快照存在 `storage.local`，開啟時先還原；斷網時約 100 ms 顯示上次資料。footer 顯示更新時間與連線失敗狀態。
- [ ] **版面**：popup 與 side panel 的資訊密度與寬度規則。
- [ ] **交易所休市日**：讀取證交所 `holidaySchedule`，接進交易時段。

### M2 個股詳情與計算層

- [ ] `compute/` 擴充：K 線模組與指標模組（feature-gaps §D「共用的計算模組」）。目前已有 `series.ts`（降採樣）與 `quote-metrics.ts`（振幅、漲跌停判斷）。
- [ ] 分時圖：lightweight-charts，延遲載入；圖表顏色從 token 轉換。
- [ ] K 棒：1、5、15、30、60 分 K 與日、週、月 K，可縮放與拖曳，含成交量副圖。
- [ ] 技術指標：均線、扣抵、KD、MACD、RSI、布林通道，用指標登錄表按需計算。
- [ ] 台股專屬資訊：五檔、內外盤、均價、本益比、殖利率、淨值比、除權息。
- [ ] 新聞。

### M3 大盤總覽與排行

- [ ] 加權與櫃買的分時、漲跌家數（`indexMeta`）、成交值；台指期與主要美股指數的概況。
- [ ] 類股漲跌。
- [ ] 排行：漲跌幅、成交量、成交值、振幅、法人買超（`StockServices.rank`）。

### M4 背景、提醒、badge

- [ ] 建立 background service worker，用 `chrome.alarms` 排程。
- [ ] 條件引擎（`compute/`）：提醒、動態群組、選股共用。
- [ ] 提醒條件：價格、漲跌幅、爆量、漲停打開、碰到均線。
- [ ] 工具列 badge 與 tooltip：不用打開視窗就能看到大盤。

### M5 籌碼

- [ ] 三大法人：個股歷史、連買連賣。
- [ ] 融資融券。
- [ ] 集保大戶比例：每週在背景抓取，自己累積歷史。

### M6 市場深化與延伸

- [ ] 台指期：特定月份合約、換月提示、期交所 MIS 作為備援來源。
- [ ] 美股：盤前盤後、匯率換算。
- [ ] 持股損益：最低手續費、當沖稅率、債券 ETF 等規則。
- [ ] 在網頁上選取股票代號時跳出報價卡（content script）。
- [ ] 設定頁：主題、漲跌配色（`data-trend`）、字級。

### M7 衍生分析

- [ ] feature-gaps §D 的功能，依使用者需求挑選，例如相對強弱、疊圖、熱力圖、相關性、條件選股、等權重指數、交易紀錄。

## 未決事項

| 事項 | 類型 | 所在文件 |
|---|---|---|
| 是否支援 Firefox | 產品決策 | [vision.md](vision.md) |
| 需要 cookie 的端點能否在擴充功能內使用 | 技術（未驗證） | [architecture/data-layer.md](architecture/data-layer.md) |
| MIS `pz`、`ps` 等欄位的確切含意 | 外部事實（未驗證） | [research/data-sources.md](research/data-sources.md) §1.1 |
| 交易所休市日 | 技術 | [architecture/overview.md](architecture/overview.md) |
| lightweight-charts 能否解析 oklch 顏色 | 技術（未驗證） | [architecture/frontend.md](architecture/frontend.md) |
