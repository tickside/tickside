---
version: 1
slug: "src-features-instrument-detail-instrumentdetail-vue"
primary_target: "src/features/instrument-detail/InstrumentDetail.vue"
related_targets: ["src/features/instrument-detail/UpperZone.vue","src/features/instrument-detail/LowerZone.vue","src/features/instrument-detail/ZoneTabRow.vue","src/features/instrument-detail/layout.ts","src/features/instrument-detail/chips/ChipsZone.vue","src/features/instrument-detail/chips/PostCloseHeading.vue","src/features/instrument-detail/FundamentalsZone.vue","src/features/instrument-detail/fundamentals/PeRiverSection.vue"]
---

# 詳情頁（單一商品，上下雙區：上排走勢、技術、基本、籌碼；下排報價、五檔、零股…提醒）

模式：Operate。使用者：專案擁有者，盤中盯一檔或大盤，盤後看 K 線與籌碼，不必另開網站。
任務：一眼看到價格與漲跌，同時看走勢與盤口（雙區，ADR 0017）；要深入時放大其中一區；盤後資料要清楚標出它描述的交易日。

## Direction contract

THESIS: 沿用首頁的世界（src-app-app-vue.md）：原生桌面金融工具的精緻度，辨識度來自排版與資訊組織。詳情頁不另立視覺語言。

OWN-WORLD: 同首頁。區塊滿版、以髮絲線分隔、沒有卡片；區塊標題列 32 px、11 px 500 `muted-foreground`，右側放資料日期與公布時刻（單位寫在表頭第一格）。數字一律等寬、右對齊。

STORY: 標題列下面是上下兩區，各一排分頁，整頁不捲動、兩區各自捲動（`layout.ts` 依商品類型決定有哪些分頁；`zoneHeights` 決定高度，popup 上 216、下 177 px）。再點一次選中的分頁就放大（分頁名稱後的小斜向箭頭標出可放大與放大中），放大時另一區收起、這一區多一些內容：下半區關於價格的分頁補一張 150 px 分時圖，上半區的走勢補報價統計。半區的內容不裁切，往下捲就看得到全部。技術的「全螢幕」（原最大化，四角框圖示）收起標題列與兩排分頁。籌碼與基本的子分頁列在上半區頂部（32 px，不捲動），下面的內容和放大時相同。籌碼的內容與往回載入的規則不變：個股是法人、資券、集保、主力；加權與台指期是現貨、期貨、選擇權；櫃買指數只有上櫃法人金額。有歷史的表格先給第一段，「載入更早」一路回到來源起點，資料邊到邊出現並寫出進度與限流原因（vision.md「資料的深度」）。每個區塊標題列右側寫出資料日期，盤中不假裝是今天。

FIRST VIEWPORT: 標題列（名稱、代號與市場、20 px 價格與漲跌、星號、搜尋）；上排分頁與填滿上半區的分時圖（圖例疊在左上角）；下排分頁與下半區的預設分頁（個股、ETF、期貨是五檔，指數是漲跌家數，美股是報價）。Signature：期貨子分頁（放大後）的三條近一年未平倉淨額（零軸上下以紅綠填色），共用十字線，指向時「一年分位」欄改成那一天的日期與三個法人的淨額。

FORM: canon（同首頁），表格是行情表式的數字格線：左側標籤欄、右側四個等寬數字欄（每欄最寬 6rem，寬面板時數字靠右聚在一起）；seed:0f267d60ad6117fe（首頁那份 brief 的 seed：詳情頁沿用首頁的世界，沒有另外擲；原本記成 pinned，但引用的不是使用者原話，2026-12-11 finish review 指出後更正）。

FINISH: unreviewed and undocumented is unfinished; 籌碼分頁 2026-12-07 經 finish review（修正：期現價差另起小標、單位移到表頭、萬以欄為單位、全分頁共用一組數字欄）；子分頁、主力、期貨歷史與選擇權結構於 2026-12-07 加入；大盤法人歷史、Put/Call 走勢與往回載入於同日加入；集保歷史（千張大戶趨勢、完整分級與選用權限的說明流程）與關於頁的聲明於 2026-12-07 加入；規範寫在 DESIGN.md「詳情頁」。走勢分頁的盤中深化（昨量與今/昨量、52 週高低、期貨的價差與委買委賣、指數的委買委賣與鎖漲跌停）於 2026-12-08 加入，沿用報價統計的格線與內外盤的構造，不另立樣式。ETF 淨值與折溢價、盤中零股（五檔沿用最佳五檔）與盤後零股於 2026-12-08 加入，同樣沿用報價統計的格線；時間與日期寫在區塊標題列右側。雙區版（ADR 0017）於 2026-12-08 實作：分頁登記在 `layout.ts`，放大與全螢幕兩層，半區用 28 px 區塊標題與 32 px 子分頁列；規範寫在 DESIGN.md「詳情頁」。 基本分頁的公司歷史（台股個股〔評價〕加本益比河流、〔營收〕〔獲利〕〔股利〕〔公司〕；ETF〔配息〕加配息歷史）於 2026-12-10 加入：沿用籌碼的格線、標題列與三種狀態，營收與 EPS 的成長率、轉盈轉虧與填息進度上漲跌色（使用者裁決 2026-12-10），長條依年增用 `volume-up` / `volume-down`、讀數那根實色；河流的帶是估值區間，用 `series-*` 低透明度由冷（便宜）到暖（貴），不用紅綠；半區與放大同樣內容，只有河流放大時變高。 注意股、處置股（2026-12-10）：名稱後面的中性標籤（ADR 0017 的樣式，位置從副標改到名稱後：標籤組是展開說明的控制項，副標維持和沒有旗標的商品一致），整組是一個按鈕，點了在標題列下方展開期間、撮合間隔與交易所原文；規範寫在 DESIGN.md「注意股、處置股」。

2026-12-11：台股個股與 ETF 加上上排「明細」（Yahoo 每 5 秒一列的成交，表頭寫「每 5 秒」「量（張）」，往回按需載入）與下排「分價」（當日每個成交價、近一季 10 個區間的量梯，現價那一列 `accent` 底，長條依價格方向用 `volume-up` / `volume-down`、區間用 `border-strong`）；沿用籌碼的子分頁按鈕、展開列與三種狀態，不另立樣式；規範寫在 DESIGN.md「明細」「分價」。

2026-12-11（收尾 E）：基本〔公司〕最上方加「所屬概念」（Yahoo 當天最強的最多 5 個，標題列寫明「當天最強 5 個」或「共 N 個」，列同類股的今日最強，多一欄近一月，點了打開概念的成分股頁）；標題的注意、處置標籤多一種「注意累計」，展開說明寫出哪一天再被公布注意就會處置。規範寫在 DESIGN.md「基本分頁」「注意股、處置股」。
