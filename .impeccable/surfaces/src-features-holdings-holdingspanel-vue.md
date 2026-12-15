---
version: 1
slug: "src-features-holdings-holdingspanel-vue"
primary_target: "src/features/holdings/HoldingsPanel.vue"
related_targets: ["src/features/holdings/HoldingPage.vue","src/features/holdings/TradeEditor.vue","src/features/holdings/HoldingsSettingsPage.vue"]
---

# 庫存：部位清單、單檔紀錄、交易輸入、庫存設定

模式：Operate。使用者：專案擁有者，記下自己的台股買賣，盤中瞄一眼部位與損益，盤後對帳、看年度已實現與股利。規格與口徑在 docs/decisions/0020-holdings.md。

## Direction contract

THESIS: 庫存是行情表的延伸，不是理財 app 的儀表板：每一頁先問要回答使用者什麼，再定主次。區塊回答「整體賺賠多少、今天動了多少」，用部位清單第一列的合計列（表格的合計列，數字對齊各欄）；單檔頁回答「這一檔賺賠多少」，用標題列右側的一個主要數字（同詳情頁的價格），下面兩行小字。每個數字在一頁裡只有一個位置，不把上一層的整組數字再列一次（單檔頁只重述清單那一列的未實現、今日、均價當上下文，見 DESIGN.md「刻意重述的上下文」）；讓位的數字在 hover、分頁或較低層級找得到。部位是 44 px 的行情列，數字等寬右對齊；拒絕平級的數字格、大數字 hero、圓餅圖、卡片與彩色分類（使用者 2026-12-15：四格「每個資訊完全是平級的，使用者到底要看哪？」）。每個衍生數字（未實現扣預估稅費、股利預估、非今日的損益）都寫出口徑或日期。

OWN-WORLD: 沿用「安靜的行情表」：微冷調灰、髮絲線、直角滿版列；紅綠只給損益與價格方向（台灣慣例紅賺綠賠）；藍只給焦點、選取與主要按鈕。表單沿用提醒編輯頁：左欄標籤、凹陷底色欄位、底部黏住的摘要句與動作列。

STORY: 打開「庫存」先看到持有中的部位，第一列是合計（未實現與今日，字重高一階；市值、成本是第二行的分母）；今年的已實現與股利屬於另一個時間尺度，收在最下面和已結清一起（「› 已結清 1 檔 … 2026 已實現 +117,884 元」）。點一檔進單檔頁：標題列右側是這一檔的未實現（20 px，同詳情頁的價格），下面兩行小字（市值、成本、今日；平均成本、兩平價），賣出稅費是未實現的算法，放在它的 hover；停損停利折成一列「標籤 … 值 ⌄」，再下面是同詳情頁的分頁（紀錄／股利／年度，年度有一欄加總了兩年以上時有合計列），買進、賣出在分頁列右側、黏在標題下；不用加強分隔或灰底標題帶來分區塊（使用者否決，2026-12-15），也不為了和外層一致沿用同一個元件（使用者 2026-12-15）；刪除整檔與刪除有商品的群組先就地確認，其餘刪除靠復原；按「記一筆」用張與股輸入，手續費與稅自動算好、可以改；分割或減資在單檔頁記一筆「每 1 股變成 N 股」；已結清的部位收在最下面。

FIRST VIEWPORT: 置頂區下方是一列 32 px 的工具列（「持有 N 檔」、＋ 記一筆、設定），接著 24 px 的欄位標題（名稱、現價／均價、未實現，22rem 起加今日、30rem 起加市值／權重；讓位的欄位在列的 hover 與單檔頁都看得到），主體是合計列與部位列；最後一列下方是可展開的「已結清 N 檔 … 今年已實現」。有黏底動作列的頁面，toast 浮在動作列上方。

FORM: canon（沿用首頁 brief 的 direction contract，同一個世界裡的新區塊；使用者選擇的業界標準形式），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
