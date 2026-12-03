# Roadmap

**本文是進度的唯一來源。** 每個任務結束時更新本文：勾掉完成項目、調整下一步、增刪未決事項。

已完成的里程碑壓縮成一行摘要，細節交給 git log 與架構文件。

里程碑的順序是 agent 提出的建議，**使用者可以重新排序**。功能來源見 [feature-gaps.md](feature-gaps.md)。

## 目前狀態

- **M0 基礎建設：完成**（2026-12-03）。
- **下一步：M1 自選股與報價核心。**

### 已完成

- **調查**：競品拆解、免費資料來源目錄（報價、K 線、法人、融資券、集保、大盤總覽、排行，皆已實測）。
- **M0 基礎建設**：
  - 專案骨架：WXT、Vue、TypeScript、Tailwind 4、reka-ui、TanStack Query。
  - 工具：oxlint／oxfmt、Vitest（unit、live）、bundle 預算檢查、Playwright smoke 截圖。
  - 分層架構與 lint 強制規則。
  - 資料層：request、限流、`SourceError`、zod/mini 驗證；已接上 MIS 報價與 Yahoo K 線兩個來源。
  - 領域模型：`SecurityId`、`Quote`、`Candle`、交易時段。
  - 骨架畫面：popup 與 side panel 顯示加權、櫃買指數，可互相切換。
  - 文件體系：AGENTS、架構文件、ADR 0001–0005。

## 里程碑

### M1 自選股與報價核心

- [ ] **使用者資料儲存**：決定自選、分組、持股、設定的資料結構與 storage 分配。
  - 要考慮 `chrome.storage.sync` 的容量限制（單一 key 8 KB、總量 100 KB）與版本遷移。
  - 可以考慮 WXT 的 `wxt/utils/storage`（`defineItem` 支援版本與遷移）。
  - 做出決定後寫成 ADR。
- [ ] **股票清單與搜尋**：
  - 資料來自證交所 `STOCK_DAY_ALL` 與櫃買 `tpex_mainboard_quotes`，每日快取。
  - 支援代號、名稱、全形輸入；要能找到 ETF 與指數。
- [ ] **自選清單 UI**：分組、拖曳排序、報價列（價格、漲跌、量、迷你走勢）、漲跌停標示、價格變動閃爍。
- [ ] **開啟時先顯示快取**：把 TanStack Query 快取存進 `chrome.storage.local`，開啟時還原，再背景更新（見 performance.md）。
- [ ] **版面**：popup 與 side panel 的資訊密度與寬度規則。
- [ ] **交易所休市日**：讀取證交所 `holidaySchedule`，接進 `domain/market-session.ts`。

### M2 個股詳情

- [ ] 分時圖：lightweight-charts，延遲載入。
- [ ] K 棒（日、週、月），可縮放與拖曳，含成交量副圖。
- [ ] 技術指標：均線、KD、MACD、RSI、布林通道，寫成 `domain/` 純函式並附測試。
- [ ] 五檔、內外盤、均價（Yahoo `stockList`）。
- [ ] 本益比、殖利率、淨值比、除權息、新聞。

### M3 大盤總覽與排行

- [ ] 加權與櫃買的分時、漲跌家數（`indexMeta`）、成交值。
- [ ] 類股漲跌。
- [ ] 排行：漲跌幅、成交量、成交值、振幅、法人買超（`StockServices.rank`）。

### M4 背景、提醒、badge

- [ ] 建立 background service worker，用 `chrome.alarms` 排程。
- [ ] 提醒條件：價格、漲跌幅、爆量、漲停打開、碰到均線。
- [ ] 工具列 badge 與 tooltip：不用打開視窗就能看到大盤。

### M5 籌碼

- [ ] 三大法人（個股歷史、連買連賣）。
- [ ] 融資融券。
- [ ] 集保大戶比例：每週在背景抓取，自己累積歷史。

### M6 延伸

- [ ] 台指期與夜盤、美股：需擴充 `SecurityId` 的 venue。
- [ ] 持股損益：計算最低手續費、當沖稅率、債券 ETF 等規則。
- [ ] 在網頁上選取股票代號時跳出報價卡（content script）。
- [ ] 設定頁：主題、漲跌配色、字級。

## 未決事項

| 事項 | 類型 | 所在文件 |
|---|---|---|
| 美股、期貨是否提前到 M1 或 M2 | 產品決策 | [vision.md](vision.md) |
| 是否支援 Firefox | 產品決策 | [vision.md](vision.md) |
| 使用者資料的儲存結構 | 技術 | [architecture/overview.md](architecture/overview.md) |
| 需要 cookie 的端點能否在擴充功能內使用 | 技術（未驗證） | [architecture/data-layer.md](architecture/data-layer.md) |
| MIS `pz`、`ps` 等欄位的確切含意 | 外部事實（未驗證） | [research/data-sources.md](research/data-sources.md) §1.1 |
| 交易所休市日 | 技術 | [architecture/overview.md](architecture/overview.md) |
