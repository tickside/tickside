---
version: 1
slug: "src-features-screen-screenpanel-vue"
primary_target: "src/features/screen/ScreenPanel.vue"
related_targets: ["src/features/screen/ScreenConditionsPage.vue", "src/features/screen/ConditionTuner.vue", "src/features/screen/DrawPad.vue", "src/features/market/QuoteRows.vue"]
---

# 選股

模式：Operate。使用者：收盤後想從全市場挑出走勢值得看的股票；盤中也會打開，但看的是前一天的收盤。
任務：選一個型態、自己畫一條線，或拿一檔股票當樣子，看哪些股票長得像，再用條件篩掉不要的，一檔一檔翻過去，留下的加進群組。

## Direction contract

THESIS: 打開就有結果，用圖找圖。「想要的樣子」和「找到的股票」都是線和 K 棒，擺在同一頁上下，改了上面，下面立刻跟著變。拒絕按下「開始選股」的表單、分數排行榜，也拒絕把相似度說成機率、勝率或信號。

OWN-WORLD: 沿用「安靜的行情表」：中性灰、髮絲線、11–14 px、數字右對齊。紅綠只用在漲跌；要找的線與疊在 K 棒上的線都用 `series-2`，讓人一眼對上；型態走完的那條價位（突破價、跌破價）是 `foreground` 虛線。

STORY: 先有一個型態和找到的股票；打開型態選單，每種都寫著今天幾檔，挑有的看。想要別的就自己畫，或從找到的一檔「找像它的」接著找。找不到時直接說拿掉哪個條件會有幾檔。

FIRST VIEWPORT: 看盤工具，不是表單：改了立刻有結果，所以控制項靜止時無底，和排行、類股、清單工具同一類（使用者 2026-12-28：「為啥是做的像表單下拉選單的樣式」）。第一列是型態（圖示加 14 px 600，這一頁的主角）、週期、自己畫；第二列是一行條件摘要「上市 · 在季線之上、大漲 +4　條件 ›」，選幾個都不換行。下面是「23 檔走勢像 W 底」一句結論、清單的頭與 K 線圖列。兩段靠大小與間距分開，不用色塊、外框或橫線。型態選單與畫板按下才出現。

條件是一頁（使用者 2026-12-30，`ScreenConditionsPage.vue`），由摘要按下推進。標題列右側是市場與搜條件；下面一組分頁，第一個「已選」每個條件一列、用一句話寫出要什麼，其餘 11 個分類一列兩個、反向的並排，兩邊右側都是單獨符合幾檔。調整區（`ConditionTuner.vue`）固定在清單下面，每個分頁共用：一行已選的標籤，按一個就在原地調，高度可拖。最底下是現在符合幾檔與唯一的「看結果」；0 檔時在調整區上方直接說是哪個條件卡住，旁邊就能拿掉。拒絕在清單裡展開設定、為了調整而換頁。

FORM: canon（沿用首頁的 direction contract，底部的第三個區塊）。畫板是這一頁唯一的新元件；結果列沿用行情列的解剖，中間換成把它選出來的那張圖，seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
