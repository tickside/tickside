# 架構總覽

本文描述**現況**。結構改變時同步更新本文。

技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)。

## 執行環境

| 環境 | 入口 | 存活時間 | 用途 |
|---|---|---|---|
| popup | `src/entrypoints/popup/` | 開啟時才存在，點旁邊就銷毀 | 隨點隨看 |
| side panel | `src/entrypoints/sidepanel/` | 側邊欄開著就一直存在 | 常駐看盤 |
| background（service worker） | `src/entrypoints/background.ts`（**尚未建立**） | 閒置約 30 秒就會被瀏覽器終止 | 提醒、badge、定期抓大型資料 |

- popup 與 side panel 掛載**同一個 Vue app**（`src/app/mount.ts`），只差 `surface` 參數，版面依寬度調整。
- 切換方式在 `platform/surface-switch.ts`。
- 輪詢放在哪個環境的決策見 [ADR 0005](../decisions/0005-polling-in-pages.md)。

## 分層

```
            ┌───────────────────────────── app/ ─────────────────────────────┐
            │          組合 features，掛載 Vue、QueryClient、主題             │
            └────────────────────────────────────────────────────────────────┘
      features/<feature>/            ui/
      功能畫面與該功能的元件          設計系統：與資料無關的元件、cn、格式化
                │
            queries/
            TanStack Query：把「資料」和「計算」接起來，決定 key、輪詢、快取
                │
            platform/
            瀏覽器 API 包裝（side panel、storage、alarms…）
                │
      data/                          compute/
      取得基本資料：                  衍生計算：
      http/ + sources/<source>/       K 線聚合、技術指標、相對強弱、
      （抓取、zod 驗證、正規化）       區間報酬、相關性、條件引擎…
                │                        │
                └──────────┬─────────────┘
                        domain/
                        型別與最基本的規則：SecurityId、Quote、Candle、交易時段、手續費
```

核心想法是 **data → compute → features**：

- `data/` 只負責把**基本資料**（報價、K 線、法人、融資券、集保…）可靠地取回來，並轉成 `domain/` 型別。
- `compute/` 是一組**純函式**，把基本資料轉成衍生資訊，不知道資料從哪裡來。
- `features/` 透過 `queries/` 取得資料，自己不直接抓資料。
  - 多個畫面共用、或成本較高的計算放在 `queries/`，用 `select` 或 `computed` 快取。
  - 只在單一畫面用到的輕量計算，可以在 feature 內直接呼叫 `compute/`。
- 新功能大多只是「新的計算」加上「新的畫面」，見 [feature-gaps.md](../feature-gaps.md) §D。

| 層 | 可以 import | 不可以 |
|---|---|---|
| `domain/` | 無 | 任何框架、zod、其他層 |
| `compute/` | `domain/` | 任何框架、zod、`data/` 與其上各層 |
| `data/` | `domain/`、zod | Vue、TanStack、`wxt/*`、`compute/` |
| `platform/` | `domain/`、`data/`、`wxt/browser` | Vue、TanStack、`compute/` |
| `queries/` | 下層全部、Vue、TanStack | `ui/`、`features/`、`app/`、`wxt/browser` |
| `ui/` | `domain/`（型別）、reka-ui、Vue | `data/`、`compute/`、`platform/`、`queries/` |
| `features/` | `queries/`、`compute/`、`ui/`、`domain/`、`platform/` | `data/`（必須經由 `queries/`）、`app/` |
| `app/` | 全部 | — |
| `entrypoints/` | 全部（background 會直接組合 `data/` 與 `compute/`） | — |

- 以上規則由 `.oxlintrc.json` 的 `no-restricted-imports` 強制執行，違反時 `pnpm lint` 會失敗。
- `domain/`、`compute/`、`data/`、`platform/` 都不依賴框架，background service worker 可以直接重用。

### `domain/` 與 `compute/` 怎麼分

- 放 `domain/`：
  - 描述「東西是什麼」的型別。
  - 少數規則性質的函式，例如漲跌計算、交易時段、手續費。
- 放 `compute/`：從資料推導出新資訊的演算法。
  - 例如均線、KD、扣抵值、N 分 K 聚合、相對強弱、相關性矩陣。
  - 條件選股、動態自選群組的條件引擎也在這裡。
- 判斷方式：如果這個函式能變成自選清單的一個欄位，或選股的一個條件，就放 `compute/`。

### 按需取得、按需計算

「沒有使用的功能不產生執行成本」的落實方式：

- 每個可選功能，例如自選清單欄位、圖表指標、提醒條件，都要**宣告它依賴的資料**，例如「需要日 K」或「需要法人資料」。
- 畫面只為**目前啟用**的功能啟動對應的 query；沒啟用就不抓、不算。程式碼也用延遲載入。
- 自選欄位會以「欄位登錄表」實作（M1）：每個欄位定義 id、名稱、依賴的 query、計算函式、格式化方式。清單依使用者勾選的欄位，組出最少的請求。

## 目錄

```
src/
  entrypoints/        WXT 入口（popup、sidepanel；之後加 background）
  app/                App.vue、mount.ts
  features/           每個功能一個資料夾，例如 market-overview/
  queries/            query-client.ts、各資料的 useXxx()
  compute/            衍生計算的純函式（尚未建立，第一個使用者是 M2 的技術指標）
  ui/                 cn.ts、format.ts、button/…（shadcn-vue 風格：一個元件一個資料夾）
  platform/           surface-switch.ts…
  data/
    http/             request.ts、rate-limiter.ts、errors.ts
    sources/<source>/ client.ts（host、限流器） + 各端點模組
  domain/             symbol.ts、quote.ts、candle.ts、market-session.ts
  styles/main.css     Tailwind 入口與設計 token
tests/fixtures/       錄製的上游回應（單元測試用）
scripts/              check-bundle.mjs、smoke.mjs、build-icons.sh
design/icon.svg       圖示原稿
```

## 資料流（以報價為例）

```
IndexStrip.vue ──useQuotes(ids)──▶ queries/quotes.ts
                                     │  queryKey ['quotes', 排序後的 ids]
                                     │  refetchInterval：盤中 5 秒，盤後停止（domain/market-session）
                                     ▼
                         data/sources/mis/stock-info.ts
                                     │  misLimiter（任意 5 秒內最多 4 次，popup 與 side panel 共用）
                                     │  requestJson + zod schema → SourceError
                                     │  normalizeStockInfo → Record<SecurityId, Quote>
                                     ▼
                         queries 以 mergeNewer 合併，舊快照不會覆蓋新資料
```

## 識別碼

- 全程式使用 `SecurityId`，格式是 `venue:code`，例如 `tse:2330`、`otc:6488`、`tse:t00`。
- MIS、Yahoo 等來源的代號格式只在 `domain/symbol.ts` 互相轉換。
- 上游的代號**區分大小寫**：MIS 不接受 `00631l`，而指數代號 `t00` 必須小寫。
- **M1 會擴充 `fut:`（台指期）與 `us:`（美股）**，並加入市場資料表（時段、幣別、單位）。設計見 [ADR 0006](../decisions/0006-multi-market-from-m1.md)。目前程式碼只有 `tse` / `otc`。

## 開放問題

- **多市場**：識別碼、市場資料表、Yahoo 報價來源尚未實作（ADR 0006，roadmap M1）。
- **交易所休市日**尚未建模。休市日仍會照常輪詢，浪費請求但結果不會錯。資料來源候選見 data-sources §10。
- **background service worker** 尚未建立。預計放入提醒（`chrome.alarms`）、工具列 badge、每週抓 TDCC。
- **使用者資料的儲存結構**（自選、分組、持股、設定）尚未設計。要避開 `chrome.storage.sync` 的容量限制（單一 key 8 KB、總量 100 KB），見 roadmap M1。
