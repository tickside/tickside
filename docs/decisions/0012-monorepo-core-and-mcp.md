# 0012 Monorepo：資料與計算拆成 `@tickside/core`，新增 MCP server

- **狀態**：accepted（owner）＋ provisional
  - 使用者裁決（2026-12-07）：把「免費可取得的資料與客觀計算」拆成獨立套件，讓擴充功能以外的產品（先做 MCP，之後可能有 CLI）共用；採 monorepo；時機在提醒 v2 B 期之前，與第一版 MCP 一起做。這是 agent 提出、使用者同意的方案。
  - 目錄配置、core 的邊界、工具鏈、MCP 的第一批工具由 agent 決定，標為 provisional。
- **日期**：2026-12-07

## 背景

- `domain/`、`compute/`、`data/` 本來就不依賴框架，lint 會強制；背景 service worker 已經直接重用這三層。
- 使用者想用同一份資料接上不同產品，眼前最需要的是 MCP：讓 Claude 直接查台股報價、K 線、指標、排行。
- 只拆套件、沒有第二個使用端，驗證不了邊界切得對不對，所以拆分與 MCP 一起做。
- [已驗證 2026-12-07] Node 24 內建的 `fetch` 打 Yahoo `StockServices.stockList` 與 MIS `getStockInfo.jsp` 都回 200，不需要額外的 header。

## 決策

### 目錄

```
packages/core/     @tickside/core：市場資料與客觀計算
  src/domain/      商品、市場、報價、K 線、跳動單位、證券清單、基本面、新聞、排行、類股、美股休市日
  src/compute/     指標、技術參考值、報價衍生值、降採樣、期貨夜盤
  src/data/        http/（請求、限流、錯誤）與 sources/<source>/
  tests/fixtures/  錄製的上游回應
apps/extension/    瀏覽器擴充功能（WXT），原本的 src/ 其餘部分
apps/mcp/          stdio MCP server
```

- 根目錄是 pnpm workspace 的根，共用 lint、format、測試設定與文件。
- **core 只放客觀事實與計算**：上游資料、市場規則、指標。使用者狀態與產品邏輯留在使用它的 app，例如自選群組、置頂、提醒的模型與條件引擎留在擴充功能的 `src/domain/`、`src/compute/`。
  - 條件引擎若之後要給 MCP 或選股用，再搬進 core，並寫新 ADR。

### core 的形式

- **只發佈原始碼**：`package.json` 的 `exports` 用子路徑對應 `.ts` 檔，例如 `@tickside/core/data/sources/quotes`。由使用端自己編譯：擴充功能用 Vite，MCP 用 Vite 的 SSR build。
  - 子路徑一個檔一個入口，不做 barrel，擴充功能的延遲載入與 tree-shaking 才不受影響。
- core 內部一律用相對路徑 import，不用 `@/` 別名；`@/` 只屬於擴充功能。
- core 不能依賴執行環境：
  - 不用 `import.meta.env`。dev 印請求的功能改成 `setRequestObserver()`，由擴充功能在 dev build 掛上。
  - 只用標準 Web API（`fetch`、`AbortSignal`）；`localStorage` 已有不存在時的退路。
- 分層規則不變：core 內 `domain → data / compute`；擴充功能可以 import core，core 不能 import 任何 app，`package.json` 的依賴也會擋。

### MCP（`apps/mcp`）

- 用官方 TypeScript SDK 的 stdio transport（2.x，見 [ADR 0028](0028-mcp-events.md)），Vite SSR build 成單一 `dist/server.js`，以 `node` 執行。
- 第一批工具：搜尋商品、報價（含交易狀態）、K 線加技術指標、排行。
- 給 LLM 的回傳要自帶語意：單位（張、股、點、比例或百分比）、資料時間、來源、交易狀態都寫在結果裡，不要只回數字。
- 限流：每個 MCP 程序各自一份記憶體計數。

## 替代方案

- **兩個 repo，core 發佈到 npm**：每次改 domain 型別都要跨 repo 發版。2026-12-07 的 `PriceLevel` 修改就同時影響兩個使用端，monorepo 才能一次改完。
- **擴充功能留在根目錄，只加 `packages/`**：路徑搬動少，但擴充功能會變成特殊的根套件，加 CLI 之後更混亂。
- **MCP 直接 import 擴充功能的 `src/`**：沒有邊界，擴充功能的別名與 Vite 特性會滲進 MCP。
- **core 先 build 成 JS**：多一個 build 步驟和 watch；目前兩個使用端都會自己編譯 TS，不需要。

## 後果

- 擴充功能的指令改從根目錄轉呼叫（`pnpm dev` 等不變）。
- 擴充功能的 build 產物**留在根目錄的 `.output/`**（WXT 的 `outDir`）。[已驗證 2026-12-07] Chrome 用資料夾路徑算未封裝擴充功能的 ID，而 `storage.sync` 以 ID 區分。產物曾搬到 `apps/extension/.output/`，結果 dev profile 換了一個新 ID，自選與提醒都看不到；改回原路徑後恢復原本的 ID 與資料。
- 多個 MCP 程序加上瀏覽器，打的是同一個 IP，限流額度不共享。現在先用保守的額度；`LimiterStore` 可以抽換，需要時改成用檔案共享。
- core 的型別一改，兩個 app 都要跟著過 typecheck，`pnpm verify` 會一起檢查。

## 何時重新檢討

- 要把 core 給 monorepo 以外的人用（發佈到 npm）：要 build 產物與版本管理。
- MCP 的請求量讓上游開始拒絕：要做跨程序的共享限流。
- 有第三個使用端（例如 CLI），或條件引擎要共用時。
