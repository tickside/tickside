---
version: 1
slug: "src-features-holdings-holdingspanel-vue"
primary_target: "src/features/holdings/HoldingsPanel.vue"
related_targets: ["src/features/holdings/PositionsView.vue","src/features/holdings/RealizedView.vue","src/features/holdings/HoldingPage.vue","src/features/holdings/TradeEditor.vue","src/features/holdings/HoldingsSettingsPage.vue"]
---

# 帳務：庫存、已實現、單檔紀錄、交易輸入、庫存設定

模式：Operate。使用者：專案擁有者，記下自己的台股買賣，盤中瞄一眼部位與損益，盤後對帳、看一段期間（多半是年度：報稅與二代健保）的已實現與股利。規格與口徑在 docs/decisions/0020-holdings.md。

## Direction contract

THESIS: 帳務（庫存與已實現）是行情表的延伸，不是理財 app 的儀表板：每一頁先問要回答使用者什麼，再定主次。〔庫存〕回答「現在賺賠多少、今天動了多少」，〔已實現〕回答「這段期間到今天實現了多少與股利」，單檔頁回答「這一檔賺賠多少」。拒絕平級的數字格、大數字 hero、圓餅圖、卡片牆與彩色分類；每個衍生數字都要寫出口徑或日期。

OWN-WORLD: 沿用「安靜的行情表」：微冷調灰、髮絲線、直角滿版列；紅綠只給損益與價格方向（台灣慣例紅賺綠賠）；藍只給焦點、選取與主要按鈕。表單沿用提醒編輯頁：左欄標籤、凹陷底色欄位、底部黏住的摘要句與動作列。

STORY: 區塊頂端分〔庫存〕與〔已實現〕兩頁（右側 ＋ 記一筆、設定）。〔庫存〕第一列是合計列，下面是 44 px 部位列；〔已實現〕依期間（年份、全部、自訂）查已實現損益與股利，合計與各檔可展開看算式與每筆賣出。點一檔進單檔頁：標題列右側顯示未實現為主數字，下面兩行摘要、停損停利折疊列，以及紀錄／股利／年度分頁；刪除整檔走就地確認，其餘刪除靠復原。

FIRST VIEWPORT: 置頂區下方是 40 px 的兩頁分頁列與動作鈕；〔庫存〕接 24 px 欄位標題、合計列與部位列；〔已實現〕接 32 px 期間列、欄位標題、合計列與每檔一列。有黏底動作列的頁面，toast 浮在動作列上方。

FORM: canon（沿用首頁 brief 的 direction contract，同一個世界裡的新區塊），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
