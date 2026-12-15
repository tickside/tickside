---
version: 1
slug: "src-app-app-vue"
primary_target: "src/app/App.vue"
related_targets: ["src/features/watchlist/WatchlistPanel.vue","src/features/watchlist/PinnedStrip.vue"]
---

# 首頁：置頂區與自選清單（popup 與 side panel）

模式：Operate。使用者：專案擁有者，上班時盯盤（side panel）或偶爾瞄一眼（popup）。
任務：一眼看到置頂商品與自選股的價格與漲跌，必要時排序、整理群組、點進詳情。

## Direction contract

THESIS: 原生桌面金融工具的精緻度，辨識度來自排版、資訊組織與操作手感，而不是主題。拒絕卡片牆、裝飾色、復古紙感，也拒絕和紅綠語意搶注意力的任何顏色。

OWN-WORLD: 微冷調中性灰（hue 260，極低彩度），淺色與深色兩套；唯一強調色是克制的藍，只用在焦點、選取與目前狀態。紅綠只代表價格變動。結構用髮絲線與底色深淺，不用陰影卡片。數字一律等寬、右對齊，價格 600 字重。

STORY: 打開就看到置頂區與自選股的最新價格；看得出哪一列是哪個市場、是否收盤或延長時段、是否為注意／處置股；點欄位標題排序，右鍵或「⋯」整理群組，拖曳排序或跨區置頂，點列進入詳情。

FIRST VIEWPORT: 頂部是凹陷底色的搜尋框；下面是平面的置頂格，以直向細線分隔；再下面是群組分頁與檢視模式；主體是滿版的自選列，以髮絲線分隔，名稱在左、數字欄右對齊；底部狀態列顯示更新時間與區塊切換。

FORM: canon（業界標準，使用者選擇，品質參考 Apple Stocks、Raycast、Linear、TradingView），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
