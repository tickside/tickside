---
version: 1
slug: "src-features-instrument-detail-instrumentdetail-vue"
primary_target: "src/features/instrument-detail/InstrumentDetail.vue"
related_targets: ["src/features/instrument-detail/ChipsPanel.vue","src/features/instrument-detail/MarketChipsPanel.vue","src/features/instrument-detail/PostCloseHeading.vue"]
---

# 詳情頁（單一商品的分頁：走勢、技術、基本、籌碼、新聞、提醒）

模式：Operate。使用者：專案擁有者，盤中盯一檔或大盤，盤後看 K 線與籌碼，不必另開網站。
任務：一眼看到價格與漲跌，切分頁看更深的資料；盤後資料要清楚標出它描述的交易日。

## Direction contract

THESIS: 沿用首頁的世界（src-app-app-vue.md）：原生桌面金融工具的精緻度，辨識度來自排版與資訊組織。詳情頁不另立視覺語言。

OWN-WORLD: 同首頁。區塊滿版、以髮絲線分隔、沒有卡片；區塊標題列 32 px、11 px 500 `muted-foreground`，右側放資料日期與公布時刻（單位寫在表頭第一格）。數字一律等寬、右對齊。

STORY: 標題列與分頁列固定在上方；籌碼分頁由上而下是三大法人（當日、連續、5 日、20 日，外資持股，每日買賣超）、融資融券（餘額與增減、券資比）、集保股權分散；加權指數與台指期的籌碼分頁是大盤的法人買賣金額、台指期法人未平倉、即時的期現價差、Put/Call 比。每個區塊標題列右側寫出資料日期，盤中不假裝是今天。

FIRST VIEWPORT: 標題列（名稱、代號與市場、20 px 價格與漲跌、星號、搜尋）；36 px 分頁列；籌碼分頁打開時第一眼是三大法人的小表格。

FORM: canon（同首頁），表格是行情表式的數字格線：左側標籤欄、右側等寬數字欄（每欄最寬 6rem，寬面板時數字靠右聚在一起）。

FINISH: unreviewed and undocumented is unfinished; 籌碼分頁 2026-12-07 經 finish review（修正：期現價差另起小標、單位移到表頭、萬以欄為單位、全分頁共用一組數字欄），規範寫在 DESIGN.md「詳情頁」。
