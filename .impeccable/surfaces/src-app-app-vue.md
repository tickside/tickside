---
version: 1
slug: "src-app-app-vue"
primary_target: "src/app/App.vue"
related_targets: ["src/features/watchlist/WatchlistPanel.vue","src/features/market-overview/IndexStrip.vue"]
---

# 首頁：指數列與自選清單（popup 與 side panel）

模式：Operate。使用者：專案擁有者，上班時盯盤（side panel）或偶爾瞄一眼（popup）。
任務：一眼看到自選股與大盤的價格與漲跌，必要時排序、整理群組、點進詳情。

## Direction contract

THESIS: 原生桌面金融工具的精緻度，辨識度來自排版、資訊組織與操作手感，而不是主題。拒絕卡片牆、裝飾色、復古紙感，也拒絕和紅綠語意搶注意力的任何顏色。

OWN-WORLD: 微冷調中性灰（hue 260，極低彩度），淺色與深色兩套；唯一強調色是克制的藍，只用在焦點、選取與目前狀態。紅綠只代表價格變動。結構用髮絲線與底色深淺，不用陰影卡片。數字一律等寬、右對齊，價格 600 字重。

STORY: 打開就看到四個市場與自選股的最新價格；看得出哪一列是哪個市場、是否收盤或延遲；點欄位標題排序，右鍵或「⋯」整理群組，點列進入詳情。

FIRST VIEWPORT: 頂部是凹陷底色的搜尋框；下面是平面的四欄指數列，以直向細線分隔；再下面是群組分頁與檢視模式；主體是滿版的自選列，以髮絲線分隔，名稱在左、數字欄右對齊；底部狀態列顯示更新時間。

FORM: canon（業界標準，使用者選擇，品質參考 Apple Stocks、Raycast、Linear、TradingView），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

2026-12-08：自選清單加入「盤中」檢視（外盤比、今/昨量；均價與昨量在自訂欄位），排行加「全部」與漲停打開／跌停打開，類股加成交比重；規範寫在 DESIGN.md。

2026-12-10：注意股、處置股的標籤加進自選列的名稱儲存格第二行（代號後、狀態前，只放一個，處置優先）；名單沒取到時清單最下面一行說明；規範寫在 DESIGN.md「注意股、處置股」。

2026-12-11：類股區加入「概念」「集團」「電子產業」（Yahoo 的分組，上市櫃合併、沒有指數）：分組清單只有名稱，靠篩選、「今日最強」（概念）與「最近看過」找；打開一組看成分，標題列是成分股的簡單平均（標明非指數），下方整組漲跌家數與中位數。類股成分股頁也加上同一條整組漲跌。五檔的漲跌停價反白。規範寫在 DESIGN.md「類股」「最佳五檔」。

2026-12-11（收尾 E）：注意、處置標籤延伸到置頂格（取代市場狀態的位置）、市場清單（代號後，窄排行時代號讓位）與搜尋結果（名稱後），並加上第四種「注意累計」（處置預告，優先序在將處置之後、注意之前）；頂部搜尋找得到概念、集團、電子產業的名稱（類別寫在代號欄、最右是 ›），完全符合的商品仍排第一；自選群組有 3 檔以上台股時，最後一列下方是同類股的整組漲跌（只算台股）。規範寫在 DESIGN.md「注意股、處置股」「搜尋」「自選清單」。
