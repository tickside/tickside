---
version: 1
slug: "src-features-holdings-holdingspanel-vue"
primary_target: "src/features/holdings/HoldingsPanel.vue"
related_targets: ["src/features/holdings/HoldingPage.vue","src/features/holdings/TradeEditor.vue","src/features/holdings/HoldingsSettingsPage.vue"]
---

# 庫存：部位清單、單檔紀錄、交易輸入、庫存設定

模式：Operate。使用者：專案擁有者，記下自己的台股買賣，盤中瞄一眼部位與損益，盤後對帳、看年度已實現與股利。規格與口徑在 docs/decisions/0020-holdings.md。

## Direction contract

THESIS: 庫存是行情表的延伸，不是理財 app 的儀表板：總計是一條平面的四格（同指數列的髮絲線格），部位是 44 px 的行情列，數字等寬右對齊；拒絕大數字 hero、圓餅圖、卡片與彩色分類。每個衍生數字（未實現扣預估稅費、股利預估、非今日的損益）都寫出口徑或日期。

OWN-WORLD: 沿用「安靜的行情表」：微冷調灰、髮絲線、直角滿版列；紅綠只給損益與價格方向（台灣慣例紅賺綠賠）；藍只給焦點、選取與主要按鈕。表單沿用提醒編輯頁：左欄標籤、凹陷底色欄位、底部黏住的摘要句與動作列。

STORY: 打開「庫存」先看到市值、未實現、今日與今年已實現；下面是持有中的部位，點一檔進單檔頁：頂部是同一組總計格（這一檔的市值、未實現、今日、已實現），下面小一階的平均成本、兩平價、賣出稅費，停損停利折成一列「標籤 … 值 ›」，再下面是同詳情頁的分頁（紀錄／股利／年度），買進、賣出在分頁列右側、黏在標題下；不用加強分隔或灰底標題帶來分區塊（使用者否決，2026-12-15），用既有的總計格、分頁與折疊列；按「記一筆」用張與股輸入，手續費與稅自動算好、可以改；分割或減資在單檔頁記一筆「每 1 股變成 N 股」；已結清的部位收在最下面。

FIRST VIEWPORT: 置頂區下方是四格總計（窄時 2 × 2），再下面一列 32 px 的工具列（「持有 N 檔」、＋ 記一筆、設定），接著 24 px 的欄位標題（名稱、現價／均價、未實現，22rem 起加今日、30rem 起加市值／權重；讓位的欄位在列的 hover 與單檔頁都看得到），主體是部位列；最後一列下方是可展開的「已結清 N 檔」。有黏底動作列的頁面，toast 浮在動作列上方。

FORM: canon（沿用首頁 brief 的 direction contract，同一個世界裡的新區塊；使用者選擇的業界標準形式），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
