---
version: 1
slug: "src-features-instrument-detail-instrumentdetail-vue"
primary_target: "src/features/instrument-detail/InstrumentDetail.vue"
related_targets: ["src/features/instrument-detail/chips/StockChipsPanel.vue","src/features/instrument-detail/chips/MarketChipsPanel.vue","src/features/instrument-detail/chips/PostCloseHeading.vue"]
---

# 詳情頁（單一商品的分頁：走勢、技術、基本、籌碼、新聞、提醒）

模式：Operate。使用者：專案擁有者，盤中盯一檔或大盤，盤後看 K 線與籌碼，不必另開網站。
任務：一眼看到價格與漲跌，切分頁看更深的資料；盤後資料要清楚標出它描述的交易日。

## Direction contract

THESIS: 沿用首頁的世界（src-app-app-vue.md）：原生桌面金融工具的精緻度，辨識度來自排版與資訊組織。詳情頁不另立視覺語言。

OWN-WORLD: 同首頁。區塊滿版、以髮絲線分隔、沒有卡片；區塊標題列 32 px、11 px 500 `muted-foreground`，右側放資料日期與公布時刻（單位寫在表頭第一格）。數字一律等寬、右對齊。

STORY: 標題列與分頁列固定在上方。籌碼分頁內是一列 40 px 的子分頁（同技術分頁的週期列款式），只掛載選中的子分頁：個股是法人、資券、集保（最新一週的分散，加上 Yahoo 的千張大戶、外資與董監持股週趨勢與明細，以及選用權限後逐週載入的集保完整 15 級歷史）、主力（分點：1／5／20 日主力買賣超與集中度，1／5／20／30 日分點排行，多日合計標明是近似值）；加權與台指期是現貨（上市法人金額，加上日／週／月的買賣超歷史，可一路往回載入到 2004 年）、期貨（台指期法人、未平倉淨額增減與連續天數、近一年走勢與分位、即時期現價差）、選擇權（法人買權賣權與偏多偏空、Put/Call 比與它的走勢與每日明細、各到期日的最大痛點與未平倉牆）；櫃買指數只有上櫃法人金額（含歷史）一個區塊。有歷史的表格先給第一段，「載入更早」一路回到來源起點，資料邊到邊出現並寫出進度與限流原因（vision.md「資料的深度」）。每個區塊標題列右側寫出資料日期，盤中不假裝是今天。

FIRST VIEWPORT: 標題列（名稱、代號與市場、20 px 價格與漲跌、星號、搜尋）；36 px 分頁列；籌碼分頁打開時是子分頁列，下面第一眼是該子分頁的小表格（法人、主力集中度、台指期法人）。Signature：期貨子分頁的三條近一年未平倉淨額（零軸上下以紅綠填色），共用十字線，指向時「一年分位」欄改成那一天的日期與三個法人的淨額。

FORM: canon（同首頁），表格是行情表式的數字格線：左側標籤欄、右側四個等寬數字欄（每欄最寬 6rem，寬面板時數字靠右聚在一起）；seed: none (pinned)，「沿用既有的視覺語言，不另起一套」（擴充功能設計者規範）。

FINISH: unreviewed and undocumented is unfinished; 籌碼分頁 2026-12-07 經 finish review（修正：期現價差另起小標、單位移到表頭、萬以欄為單位、全分頁共用一組數字欄）；子分頁、主力、期貨歷史與選擇權結構於 2026-12-07 加入；大盤法人歷史、Put/Call 走勢與往回載入於同日加入；集保歷史（千張大戶趨勢、完整分級與選用權限的說明流程）與關於頁的聲明於 2026-12-07 加入；規範寫在 DESIGN.md「詳情頁」。
