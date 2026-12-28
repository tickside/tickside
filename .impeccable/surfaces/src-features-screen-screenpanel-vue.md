---
version: 1
slug: "src-features-screen-screenpanel-vue"
primary_target: "src/features/screen/ScreenPanel.vue"
related_targets: ["src/features/screen/DrawPad.vue", "src/features/market/QuoteRows.vue"]
---

# 選股

模式：Operate。使用者：收盤後想從全市場挑出走勢值得看的股票；盤中也會打開，但看的是前一天的收盤。
任務：選一個型態、自己畫一條線，或拿一檔股票當樣子，看哪些股票長得像，再用條件篩掉不要的，一檔一檔翻過去，留下的加進群組。

## Direction contract

THESIS: 打開就有結果，用圖找圖。「想要的樣子」和「找到的股票」都是線和 K 棒，擺在同一頁上下，改了上面，下面立刻跟著變。拒絕按下「開始選股」的表單、分數排行榜，也拒絕把相似度說成機率、勝率或信號。

OWN-WORLD: 沿用「安靜的行情表」：中性灰、髮絲線、11–14 px、數字右對齊。紅綠只用在漲跌；要找的線與疊在 K 棒上的線都用 `series-2`，讓人一眼對上。

STORY: 先有一個型態和它今天的檔數；每個型態旁邊都寫著幾檔，挑有的看。想要別的就自己畫，或從找到的一檔「找像它的」接著找。找不到時直接說拿掉哪個條件會有幾檔。

FIRST VIEWPORT: 第一列是「現成型態／自己畫／不限型態」和週期，接著是型態圖示或畫板，再一列市場、產業、條件，然後是一句「23 檔走勢像 W 底」和資料日期。380 px 寬時第一屏就看得到前幾檔的 K 線圖。

FORM: canon（沿用首頁的 direction contract，底部的第三個區塊）。畫板是這一頁唯一的新元件；結果列沿用行情列的解剖，中間換成把它選出來的那張圖，seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
