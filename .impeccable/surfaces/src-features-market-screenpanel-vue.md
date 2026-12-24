---
version: 1
slug: "src-features-market-screenpanel-vue"
primary_target: "src/features/market/ScreenPanel.vue"
related_targets: ["src/features/market/RankingsPanel.vue"]
---

# 排行〔選股〕

模式：Operate。使用者：收盤後想從全市場挑出值得看的股票；盤中也會打開，但看的是前一天的收盤。
任務：選幾個條件、改數字、看哪些股票全部符合，點進詳情。

## Direction contract

THESIS: 條件與結果是同一張表：條件逐列寫出「單獨符合幾檔」，最下面是「同時符合幾檔」，一眼看出是哪個條件太嚴。拒絕表單精靈、分數與「信號」。

OWN-WORLD: 沿用「安靜的行情表」：中性灰、髮絲線、11–14 px、數字右對齊。紅綠只用在漲跌，藍色只用在勾選與主要按鈕。條件不分偏多偏空的顏色。

STORY: 沒有條件時，整份條件目錄就是空狀態，勾了就算；要下載幾分鐘時先說多久、按了才開始；結果是某一天收盤的資料，表頭寫著日期；點一列看詳情。

FIRST VIEWPORT: 排行的分頁列之下直接是目錄（相反的條件左右並排），或條件列加總數，再接結果表。主要動作在目錄頂端的「看結果」，或下載說明下的「開始下載」。

FORM: canon（沿用首頁的 direction contract，「排行」區塊裡的第三類，和〔價量〕〔法人〕並列），seed:0f267d60ad6117fe

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
