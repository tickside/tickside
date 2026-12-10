# 0013 core 的 services 層：跨來源與計算的組合

- **狀態**：provisional；台股報價的路由（MIS 為主、Yahoo 備援）superseded by [ADR 0018](0018-taiwan-quotes-from-yahoo.md)
  - 使用者在 2026-12-07 提出疑慮：core 開始出現大量跨來源、跨 compute 的組合需求時，可能要引入 services 或 queries 層。同一天裁決「先補齊 core 的基本資料」（[plans/core-data.md](../plans/core-data.md)）。
  - 這一層的形式、名稱與邊界由 agent 決定。
- **日期**：2026-12-07

## 背景

- [ADR 0012](0012-monorepo-core-and-mcp.md) 把 core 切成 `domain → data / compute`。`data/` 的規則是一個端點一個模組，只負責抓取、驗證與正規化。
- 有第二個使用端之後，兩個 app 開始各自寫同一段組合程式：
  - 證券清單：固定項目加上證交所、櫃買兩份清單，一份失敗時仍回傳另一份。
  - 休市日：今年加明年，明年抓不到時不算失敗；美股在本機計算。
  - 報價依市場分組：放在 `data/sources/quotes.ts`。它其實是跨來源的路由，不是某一個來源。
- 接下來的需求都是組合，而且兩個 app 都會用到：
  - 指數報價在 MIS 失敗時改用 Yahoo。
  - 大盤快照：指數、漲跌家數、法人合計、期貨法人、Put/Call 比、國際指數。
  - 個股籌碼的歷史。

## 決策

- core 新增 `src/services/`，分層變成 `domain → data / compute → services`。
  - services 可以 import `domain/`、`data/`、`compute/`。
  - 下面三層不能 import services。
  - 使用端以子路徑 import，例如 `@tickside/core/services/quotes`。
- **services 放什麼**：
  - 跨來源的路由與備援。
  - 從多個來源組出一份結果。
  - 把資料接上 compute，得到衍生結果。
  - 判斷準則：只碰一個端點的，放 `data/`；碰兩個以上來源，或把資料和計算接起來的，放 `services/`。
- **services 不做的事**：
  - 不快取、不輪詢、不保存狀態。擴充功能交給 TanStack Query，MCP 用自己的程序內快取。
  - 這些都是 async 函式，參數可以帶 `AbortSignal`。
- **錯誤**：
  - 回傳單一答案的 service 失敗時，拋出 `SourceError`。
  - 由互相獨立的部分組成的 service（例如大盤快照），每一部分各自回報成功或失敗。一部分失敗不影響其他部分。
  - 有備援的 service，在結果中註明這次用的是備援。
- **名稱**：叫 `services`，不叫 `queries`。擴充功能的 `queries/` 已經代表 TanStack Query 的 hook，同名會混淆。
- 擴充功能裡，services 和 `data/` 一樣只能由 `queries/`、`entrypoints/`、`app/` 使用。`features/`、`ui/`、`stores/`、`platform/` 不能直接 import，lint 會擋。

## 替代方案

- **各 app 自己組合**（現況）：重複的程式會隨著來源變多而增加，兩邊的行為也會不一致。例如證券清單兩份都失敗時，擴充功能會報錯，MCP 卻只回固定項目。
- **在 core 做一個有狀態的 `MarketDataClient` 類別，內建快取**：會和擴充功能的 TanStack Query 搶著管快取與輪詢。service worker 與頁面的生命週期也不同，同一套快取策略套不上去。
- **把組合邏輯放進 `data/`**：`data/` 會同時有「一個端點」和「多個來源」兩種模組，新增來源的規則（data-layer.md）就不成立了。

## 後果

- `data/sources/quotes.ts` 搬到 `services/quotes.ts`，並加上 MIS 失敗時改用 Yahoo 的備援。
- 證券清單與休市日的組合從兩個 app 收進 `services/`。
- 新的大盤快照直接寫成 service，讓 MCP 和擴充功能共用。
- **接縫的實際用法**：要快取的資料由使用端以參數傳入載入函式，services 本身仍然不保存狀態。
  - 例：`fetchStockChips` 的 `shareholderTable`。集保 CSV 有 2.4 MB，MCP 傳入程序內快取 12 小時的版本。
- 個股籌碼的歷史改用 Yahoo 的單檔資料（一次 210 個交易日，data-sources §11），所以目前不需要永久快取。
  - 之後若要全市場逐日資料（例如選股），再處理證交所逐日檔案的累積與儲存。

## 何時重新檢討

- 某個 service 需要跨呼叫保存狀態，例如合併多次請求或增量更新時。
- services 之間開始互相大量呼叫，形成第二層組合時。
- 有第三個使用端，而它的快取模型和兩個 app 都不同時。
