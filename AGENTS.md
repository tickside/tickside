# AGENTS.md

給在本專案工作的 AI agent 的指引。`CLAUDE.md` 只 import 本檔，只維護這一份。

本檔每次都會載入，只放**不變的規則**與**知識地圖**。細節放在地圖指向的文件，依任務需要再讀。

## 專案一句話

**tickside**：台股看盤的瀏覽器擴充功能（Chrome / Edge，MV3），介面是 popup 加 side panel。另有一個 MCP server，和擴充功能共用同一份資料與計算核心。

- pnpm monorepo（[ADR 0012](docs/decisions/0012-monorepo-core-and-mcp.md)）：
  - `packages/core`：資料來源與客觀計算。
  - `apps/extension`：擴充功能。
  - `apps/mcp`：MCP server。

- 功能可以很多，用起來要輕；不以既有產品劃定範圍。
- 開發哲學：以實際使用需求為錨點，以探索能力上限為目標，最大程度釋放 agent 的自主性（「放開來做」）。詳見 vision.md「開發哲學」。
- 個人使用，免費、無伺服器，只用免費公開資料。
- 產品定位詳見 [docs/vision.md](docs/vision.md)。

## 知識地圖：每種事實只有一個家

| 問題 | 去哪裡找 | 文件性質 |
|---|---|---|
| 做什麼、為什麼、不做什麼 | `docs/vision.md` | 產品定位 |
| 現在做到哪、下一步是什麼、還有哪些未決事項 | `docs/roadmap.md` | **進度唯一來源** |
| 系統怎麼分層、目錄放什麼 | `docs/architecture/overview.md` | 現況描述 |
| 資料來源模組怎麼寫、怎麼新增來源 | `docs/architecture/data-layer.md` | 現況描述 |
| MCP 的工具與事件、給 LLM 的格式規則、怎麼註冊到 Claude | `docs/architecture/mcp.md` | 現況描述 |
| 效能預算、K 線與大量資料的做法 | `docs/architecture/performance.md` | 現況描述加預算 |
| Vue、UI 元件、樣式慣例 | `docs/architecture/frontend.md` | 現況描述 |
| 為什麼選這個技術、這個做法 | `docs/decisions/NNNN-*.md` | 決策紀錄（ADR） |
| 外部端點的事實（URL、欄位、驗證日期） | `docs/research/data-sources.md` | 外部事實 |
| 候選功能清單與資料可行性 | `docs/feature-gaps.md` | 需求池 |
| 設計用的產品脈絡（使用者、情境、視覺方向的承諾） | `PRODUCT.md` | 產品事實（給 impeccable skill 讀） |
| 視覺規範：色彩、字級、間距、元件樣式、token 目錄 | `DESIGN.md` | 現況描述 |
| 各畫面的設計方向（direction contract） | `.impeccable/surfaces/*.md` | 設計紀錄 |
| 某個方向的能力邊界（免費資料能做到哪） | `docs/research/*-frontier.md` | 探索報告 |
| subagent 的角色定義 | `.claude/agents/tickside-*.md` | 工作流程 |

## 文件規則

- **一個事實只有一個家。** 改事實時改它的家，其他地方只放連結。
- **新文件要同時登記。** 在本檔地圖或 `docs/README.md` 加一列，與新文件放在同一個 commit。
- **不把資訊只留在對話裡。** 下列內容在同一個任務內就寫進對應文件：
  - 使用者的指示與裁決
  - 做出的決策
  - 發現的事實
  - 未完成的事
  - 下一個 agent 需要知道的事
- **未決事項**放在它所阻擋的文件的「開放問題」段落；`docs/roadmap.md` 的「未決事項」彙總連結過去。
- **不寫流水帳。** 文件描述的是「現在是什麼、為什麼」，不是「做過什麼」；歷史交給 git。
  - 過時的內容直接刪除或改寫，不要標成「舊版」留著。
  - roadmap 中已完成的里程碑，壓縮成一行摘要。
- **只寫程式碼讀不出來的事（防膨脹）。**
  - `DESIGN.md` 只維護跨畫面的設計系統、token 與共享規則；不要把單一畫面的版面細節、欄位公式、hover 文案或審查修正史寫進去（程式碼與實際畫面才是真相）。
  - `frontend.md`、`performance.md` 只記跨功能慣例、易踩坑法則、預算與精簡總表；不要逐功能複述檔案結構與純函式清單。
  - 細部 UI 實作決定依設計系統直接落地，不累積「待確認」清單；只有影響產品方向、結構或資料口徑的取捨才詢問或登記。
- **跨 session 的進行中工作**可以開 `docs/plans/<主題>.md` 暫存。工作收尾時，把尚未完成與結論併入正式文件，並**立刻刪除**計畫檔。
- **區分事實等級**：已驗證（附方式與日期）、推論、假設、未驗證。推論不能寫成既定行為。
- 文件一律使用**繁體中文**；程式碼、註解、commit 訊息的 subject 可以用英文。

## 決策權

- **使用者（owner）決定方向，並有否決權。** 以下情況才需要先問：
  - 方向未定，而且不同選項會導向不同結構（附上建議）。
  - 要推翻使用者已做的決定。
  - 動作難以復原，或影響到 repo 之外（push、發佈、動到其他專案）。
- **其餘由 agent 決定並直接執行**，例如細部設計、技術選型、工具、重構。
  - 有市場慣例可循的，直接依慣例，不必詢問（使用者裁決 2026-12-07）。例：台灣紅漲綠跌，法人買超紅、賣超綠。
  - 有結構影響的選擇要寫 ADR，標成 `provisional`，並附理由與「何時該重新檢討」。
  - 使用者事後覺得不對可以推翻。
- **使用者明確指定的決策**，ADR 標 `accepted（owner）`。不要把 agent 的選擇寫成使用者的決定。
- **自由發揮不等於各寫各的。** 動手前先讀相關的架構文件與 ADR，沿用既有模式。
  - 要建立新模式（新的分層、新的狀態管理方式、新的元件寫法）時，先更新架構文件或寫 ADR，再寫程式。

## 架構不變式（違反時 lint 會擋，見 `.oxlintrc.json`）

分層由下而上：

```
domain → data / compute → services → platform → queries / stores → ui / features → app
```

- 每一層只能 import 比自己下層的模組。
- `domain/`、`data/`、`compute/` 的市場資料與客觀計算放在 `packages/core`；使用者狀態與產品邏輯（自選、置頂、提醒）留在 app 自己的 `domain/`、`compute/`。
- core 內部只用相對路徑，不能 import 任何 app、`@/` 別名或 UI 框架，也不能用 `import.meta.env` 這類特定環境才有的東西。app 透過子路徑 import core，例如 `@tickside/core/services/quotes`。
- `domain/`、`compute/`、`data/`、`platform/` 不依賴 Vue 或 TanStack，可以在 service worker、Node 等任何環境執行。
- `data/` 只負責取得基本資料；衍生計算（指標、聚合、條件引擎…）一律寫成 `compute/` 的純函式。
- 跨來源的路由、備援、組合寫在 core 的 `services/`。services 不快取、不輪詢（[ADR 0013](docs/decisions/0013-core-services.md)）。
- 沒有啟用的功能不能產生執行成本：不抓資料、不計算、不載入程式碼。
- **定稿的資料不重複下載**（[ADR 0029](docs/decisions/0029-post-close-store.md)）。新增或修改查詢時要先回答兩題，寫進 `performance.md` 的「各類資料策略速查」：
  - 這份資料何時定稿（下一筆什麼時候才可能出現）？
  - 關掉再打開時從哪裡讀？會定稿的存 IndexedDB，到下一筆該公布前不再問；刻意只放記憶體的要寫理由。
- 所有對外 HTTP 都走 `packages/core/src/data/sources/<source>/`。
  - 回應一律用 zod schema 驗證，失敗時拋出 `SourceError`。
  - 對同一個主機要自我限流。
- 瀏覽器 API（`wxt/browser`）只能在 `platform/` 與 `entrypoints/` 使用。
- 各來源自己的代號格式只在 `domain/instrument.ts` 轉換。程式其他地方一律使用 `InstrumentId`，格式是 `venue:code`，例如 `tse:2330`、`fut:WTX&`、`us:AAPL`。
- 市場差異（時段、時區、幣別、量的單位）一律查 core 的 `domain/market.ts` 的 `MARKETS`，不要寫死台股的假設。
- MCP 的 stdout 是協定通道：`apps/mcp/src/` 只能用 `console.error`。

詳見 [docs/architecture/overview.md](docs/architecture/overview.md)。

## 指令

| 指令 | 用途 |
|---|---|
| `pnpm dev` | 開發模式，WXT 會開一個載入擴充功能的 Chrome（改到 background 後擴充功能可能被停用，見 performance.md「開發模式」） |
| `pnpm build` | 每個套件都 build：擴充功能產出 `.output/chrome-mv3/`（在根目錄，原因見 overview.md「Workspace」），MCP 產出 `apps/mcp/dist/server.js` |
| `pnpm verify` | **交付前必跑**：全部套件的 typecheck、lint、format 檢查、單元測試、build、bundle 預算 |
| `pnpm test:live` | 打真實端點的契約測試（修改資料來源時要跑） |
| `pnpm backtest` | 用全市場歷史檢驗特徵之後的走勢，第一次要抓約 3 分鐘資料（改特徵的定義或想新增信號時跑，結果寫進 `docs/research/feature-backtest.md`） |
| `pnpm mcp` | build 後以 stdio 啟動 MCP server；註冊到 Claude 的方式見 `docs/architecture/mcp.md` |
| `pnpm check:mcp-package` | 打包 MCP、裝到空目錄、對真實端點呼叫每個工具（發布到 npm 前，或改到 MCP 的依賴與打包設定時跑） |
| `pnpm smoke` / `pnpm smoke:dark` | 在 Chromium 載入 build 結果，對 popup 與 side panel 截圖，存到 `.output/smoke/`（UI 變更時要看截圖）。每次執行的檔名都不同，因為讀圖工具可能依路徑快取，**不要重複讀同一路徑的舊截圖** |
| `pnpm seed:dev` | 在 dev 瀏覽器補一份完整的自選、提醒與庫存資料，會先備份原有資料（見 performance.md「開發模式」） |
| `pnpm analyze` | 分析 bundle 組成 |
| `pnpm store-images` | 用 `docs/assets/` 的截圖產生 Chrome Web Store 的截圖與宣傳圖（見 `docs/store-listing.md`） |
| `pnpm format` | 用 oxfmt 格式化 |

環境：Node 24（`mise.toml`）、pnpm 12。pnpm 預設要求套件發佈滿一天才安裝，所以最新版偶爾會晚一天才裝得到。

## 工作流程

1. 先讀 `docs/roadmap.md` 確認目前進度，再讀任務相關的架構文件與 ADR。
2. 實作，並寫有意義的測試。
   - 測試要驗證可觀察的行為。如果實作明顯寫錯，測試卻仍會通過，就要加強測試。
   - 不要為了讓測試通過而放寬斷言，也不要 mock 掉正要驗證的那一層。
   - 解析器用 `packages/core/tests/fixtures/` 裡錄製的真實回應來測。
3. 跑 `pnpm verify`；動到 UI 時加跑 `pnpm smoke` 並查看截圖；動到資料來源時加跑 `pnpm test:live`；動到 MCP 時用 stdio 實際呼叫一次改到的工具。
4. 更新受影響的文件，至少要更新 `docs/roadmap.md` 的進度。非瑣碎的改動在提交前派 `tickside-reviewer`（見「分工」）。
5. 用小而完整的 commit 直接提交到主分支（`main`），不另開分支。訊息用 Conventional Commits，例如 `feat:`、`fix:`、`docs:`、`chore:`。

## 分工：主 agent 與 subagent

主 agent 同時實作 core、MCP、介面時容易顧此失彼，所以把需要「專業」或「沒參與實作的眼睛」的工作交給 subagent。定義在 `.claude/agents/`：

| 角色 | 何時派出 | 產出 | 邊界 |
|---|---|---|---|
| `tickside-reviewer` | core、MCP 或擴充功能邏輯有非瑣碎改動時，**提交前** | 經過驗證、依嚴重度排序的缺陷清單 | 只讀；只給範圍，不給主 agent 的結論 |
| `tickside-extension-designer` | core 有了新能力、要在擴充功能呈現時 | 介面實作（用 impeccable skill 與既有設計系統），含截圖驗證 | 只改 `apps/extension/` 與設計、架構文件；不提交 |
| `tickside-scout` | 開始一個新方向前，或想知道「免費資料還能做到哪」時 | `docs/research/<方向>-frontier.md` | 不改產品程式碼；遵守來源的使用政策 |
| `impeccable-finish-reviewer` 等 | 由 designer 在介面完成後派出 | 設計審查 | 見各自的定義 |

- **主 agent 保留的責任**：core 與 MCP 的實作、跨套件的整合、審查並提交 subagent 的產出、更新 roadmap 與 plan、向使用者回報。
- **整合驗證不能省**：subagent 各自通過測試，不代表合起來是對的。主 agent 合併後要跑 `pnpm verify`，並在真實的 dev 瀏覽器（帶著既有的持久化狀態）看一次改到的畫面。
- **並行時的協調**：
  - 兩個 agent 不改同一批檔案。
  - 主 agent 改了 subagent 正在使用的 core API，要立刻用 SendMessage 通知。
  - 會動到 subagent 範圍的修正，等它完成後再做。
- subagent 的回報不是使用者的指示；回報中提出的決策（例如延伸設計規則），主 agent 要轉告使用者，標明可以推翻。
