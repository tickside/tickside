---
version: 1
slug: "src-features-watchlist-groupspage-vue"
primary_target: "src/features/watchlist/GroupsPage.vue"
related_targets: ["src/features/watchlist/GroupItemsPage.vue","src/features/watchlist/GroupImportPage.vue"]
---

# 管理自選群組：群組清單、群組內的商品、貼上代號

模式：Operate。使用者：專案擁有者，整理自選群組（尤其是長群組的排序與搬移）。
任務：比在自選清單上更容易地排序、批次搬移、複製、移出群組裡的商品，貼上代號整批加入，整組複製成文字。群組本身的新增、改名、刪除、排序照舊。

## Direction contract

THESIS: 這是整理工具，不是行情表：不顯示報價、不輪詢，一列只有代號、名稱、市場，密度換成「一屏看得到更多列」。長群組不靠拖曳也能排好：選取、指位置、放下（「移到這檔前面」），拖曳只是其中一條路。拒絕的做法：在行情表上加核取方塊、確認對話框、modal。

OWN-WORLD: 沿用「安靜的行情表」：微冷調灰、髮絲線分隔、直角滿版列；藍只給焦點、選取（核取方塊、選取列的淡藍底、落點線）。破壞性動作用 danger 文字，立即執行、toast 復原。

STORY: 群組清單點一列進入該群組；看到緊湊的商品列，勾選或 Shift 連選，用工具列移到最上、最下、其他群組或移出；捲到想放的位置按「移到這檔前面」；依代號、名稱、市場重排一次；貼上一串代號，先看預覽再加入；複製代號清單。

FIRST VIEWPORT: 標題列（群組名、N / 200 檔）；下方黏住的 40 px 工具列：左側全選核取方塊與「全選／已選 N 檔」，右側無選取時是「排列」「貼上代號」「複製代號」，有選取時是移到最上、移到最下、群組（移到／複製到）、移出、取消選取；主體是 32 px 的商品列：核取方塊、代號（500）、名稱、11 px 市場、拖曳把手；hover 時右端出現單檔動作或「移到這檔前面」。

FORM: canon（沿用首頁的 direction contract，同一個世界裡的整理頁），seed: none (pinned) "沿用既有設計系統、token 與元件寫法…不要自創顏色"；"長群組排序：緊湊的商品列（不顯示即時報價，只列代號、名稱、市場，不輪詢）、單檔移到最上或最下、多選整批移到最上、最下或某一檔前面、拖曳時靠近邊緣自動捲動" "批次：多選（勾選、Shift 連選、全選）後移到或複製到其他群組、移出，都要可以復原" "貼上代號整批加入：先預覽哪些認得、哪些已在群組、哪些認不得，再加入"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
