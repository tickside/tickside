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
            TanStack Query：query key、輪詢條件、快取合併
                │
            platform/
            瀏覽器 API 包裝（side panel、storage、alarms…）
                │
            data/
            http/（request、限流、錯誤） + sources/<source>/（抓取、zod 驗證、正規化）
                │
            domain/
            純型別與純函式：SecurityId、Quote、Candle、交易時段、手續費、指標
```

| 層 | 可以 import | 不可以 |
|---|---|---|
| `domain/` | 無 | 任何框架、zod、其他層 |
| `data/` | `domain/`、zod | Vue、TanStack、`wxt/*` |
| `platform/` | `domain/`、`data/`、`wxt/browser` | Vue、TanStack |
| `queries/` | 下層全部、Vue、TanStack | `ui/`、`features/`、`app/`、`wxt/browser` |
| `ui/` | `domain/`（型別）、reka-ui、Vue | 資料層、`platform/`、`queries/` |
| `features/` | `queries/`、`ui/`、`domain/`、`platform/` | `data/`（必須經由 `queries/`）、`app/` |
| `app/` | 全部 | — |

- 以上規則由 `.oxlintrc.json` 的 `no-restricted-imports` 強制執行，違反時 `pnpm lint` 會失敗。
- 下三層（`domain/`、`data/`、`platform/`）不依賴框架，未來 background service worker 可以直接重用同一套來源模組與領域邏輯。

## 目錄

```
src/
  entrypoints/        WXT 入口（popup、sidepanel；之後加 background）
  app/                App.vue、mount.ts
  features/           每個功能一個資料夾，例如 market-overview/
  queries/            query-client.ts、各資料的 useXxx()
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
- 期貨、美股要加新的 venue，例如 `fut:`、`us:`，不要把它們塞進現有格式。

## 開放問題

- **交易所休市日**尚未建模。休市日仍會照常輪詢，浪費請求但結果不會錯。資料來源候選見 data-sources §10。
- **background service worker** 尚未建立。預計放入提醒（`chrome.alarms`）、工具列 badge、每週抓 TDCC。
- **使用者資料的儲存結構**（自選、分組、持股、設定）尚未設計。要避開 `chrome.storage.sync` 的容量限制（單一 key 8 KB、總量 100 KB），見 roadmap M1。
