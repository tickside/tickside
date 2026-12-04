# 架構總覽

本文描述**現況**。結構改變時同步更新本文。

技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)。

## 執行環境

| 環境 | 入口 | 存活時間 | 用途 |
|---|---|---|---|
| popup | `src/entrypoints/popup/` | 開啟時才存在，點旁邊就銷毀 | 隨點隨看 |
| side panel | `src/entrypoints/sidepanel/` | 側邊欄開著就一直存在 | 常駐看盤 |
| background（service worker） | `src/entrypoints/background/` | 閒置約 30 秒就會被瀏覽器終止 | 每 30 秒的 tick：提醒、badge（[ADR 0009](../decisions/0009-background-alerts.md)） |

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
      queries/                       stores/
      TanStack Query：上游資料，       使用者狀態：自選、設定、UI 狀態
      接起「資料」和「計算」           （持久化到 extension storage）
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
                        型別與最基本的規則：InstrumentId、市場資料表、Quote、Candle、手續費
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
| `queries/` | 下層全部、Vue、TanStack | `stores/`、`ui/`、`features/`、`app/`、`wxt/browser` |
| `stores/` | `domain/`、`compute/`、`platform/`、Vue | `data/`、`ui/`、`features/`、`app/`、`wxt/browser` |
| `ui/` | `domain/`（型別）、reka-ui、Vue | `data/`、`compute/`、`platform/`、`queries/` |
| `features/` | `queries/`、`stores/`、`compute/`、`ui/`、`domain/`、`platform/` | `data/`（必須經由 `queries/`）、`app/` |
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
- 自選欄位的「欄位登錄表」（`features/watchlist/columns.ts`）：每個欄位定義 id、名稱、寬度、依賴的資料（`needs`）。清單依勾選的欄位決定要啟動哪些 query，例如沒有勾「走勢」就不抓 1 分 K。
  - 新增欄位的步驟：登錄表加一筆；`WatchlistCell.vue` 加一個分支；需要新資料時，在 `DataNeed` 加型別，並在 `WatchlistPanel.vue` 用 `columnsNeed()` 控制對應 query 的 `enabled`。

## 目錄

```
src/
  entrypoints/        WXT 入口（popup、sidepanel、background/：tick 流程與 badge）
  app/                App.vue、mount.ts
  features/           每個功能一個資料夾，例如 market-overview/、alerts/（總覽、編輯頁、提醒文字）
  queries/            query-client.ts、各資料的 useXxx()
  stores/             persisted-state.ts、watchlist.ts、settings.ts、alerts.ts、alert-log.ts
  compute/            衍生計算的純函式：series.ts（降採樣）、quote-metrics.ts（振幅、漲跌停）、alert-*.ts 與 alerts.ts（提醒）
  ui/                 cn.ts、format.ts、button/、menu/…（shadcn-vue 風格：一個元件一個資料夾）
  platform/           storage.ts、surface-switch.ts、user-data/（各類使用者資料的儲存格式）
  data/
    http/             request.ts、rate-limiter.ts、errors.ts
    sources/<source>/ client.ts（host、限流器） + 各端點模組
  domain/             instrument.ts、market.ts、quote.ts、candle.ts
  styles/main.css     Tailwind 入口與設計 token
tests/fixtures/       錄製的上游回應（單元測試用）
scripts/              check-bundle.mjs、smoke.mjs、build-icons.sh
design/icon.svg       圖示原稿
```

## 資料流（以報價為例）

```
PinnedStrip.vue ──useQuotes(ids)──▶ queries/quotes.ts
                                     │  依 venue 分成兩組（quoteSourceOf）：
                                     │    tse / otc → MIS；fut / us → Yahoo stockList
                                     │  每組一個 query：key ['quotes', source, 排序後的 ids]
                                     │  refetchInterval：組內任一市場在輪詢時段內才每 5 秒輪詢（domain/market）
                                     │  staleTime 5 秒：重新掛載（含 dev HMR）不會多發請求
                                     ▼
                 data/sources/mis/stock-info.ts      data/sources/yahoo/stock-list.ts
                                     │  各自的限流器（popup 與 side panel 共用額度）
                                     │  requestJson + zod schema → SourceError
                                     │  normalize → Record<InstrumentId, Quote>
                                     ▼
                         queries 以 mergeNewer 合併，舊快照不會覆蓋新資料；
                         兩組結果合併回傳，錯誤分組回報，一組失敗不影響另一組
```

## 導覽

- 沒有 router，決策見 [ADR 0008](../decisions/0008-state-navigation.md)。`App.vue` 保存兩個狀態：
  - `section`：底部狀態列切換的區塊（自選、類股、排行），存在本機 `ui.section`。
  - `stack`：疊在區塊上的頁面（個股詳情、類股成分股），只渲染最上層；返回鍵或 Esc pop 一層，切換區塊時清空。
- 指數列在每個區塊頂部都顯示；點指數卡片開啟該指數的詳情頁，也就是大盤總覽。
- 區塊與 stack 頁面都是延遲載入的 chunk（`features/market/index.ts`、`features/instrument-detail/index.ts`）。離開的頁面直接卸載，它的 query 不再輪詢；不用 `<KeepAlive>`。

## 使用者資料

- 儲存配置與狀態模型見 [ADR 0007](../decisions/0007-user-data-storage.md)。
- 資料流：

```
元件 ──useWatchlist().add(id)──▶ stores/watchlist.ts ──domain/watchlist.addItem（純函式、檢查上限）
                                    │ 立即更新記憶體（畫面馬上反映）
                                    │ 300 ms 合併寫入；頁面隱藏時立即寫入
                                    ▼
                    platform/user-data/watchlist-storage.ts ── 只寫有變動的群組 ──▶ chrome.storage.sync
                                    ▲
             storage.onChanged（其他頁面或其他裝置）── 本地無未存修改時重新載入
```

## 識別碼

全程式使用 `InstrumentId`，格式是 `venue:code`（`domain/instrument.ts`），設計見 [ADR 0006](../decisions/0006-multi-market-from-m1.md)。

| venue | 範例 | 代號規則 |
|---|---|---|
| `tse` / `otc` | `tse:2330`、`tse:00631L`、`tse:t00` | 英數 2–7 碼；證券轉大寫，指數 `t00` / `o00` 維持小寫 |
| `fut` | `fut:WTX&`、`fut:WTXU6` | Yahoo 期貨代號，`&` 是近一、`@` 是近二 |
| `us` | `us:AAPL`、`us:BRK-B`、`us:^IXIC` | ticker；指數帶 `^` |

- 上游代號**區分大小寫**：MIS 不接受 `00631l`。
- 轉換函式：
  - 轉成 MIS 代號用 `toMisChannel`，只適用 `tse` / `otc`。
  - 轉成 Yahoo 代號用 `toYahooSymbol`，所有 venue 都適用。
- Yahoo 的代號單獨看會有歧義，例如 `WTX&` 和美股 ticker 分不出來。所以回應一律用 `yahooLookup(請求的 ids)` 對回原本的 id，不要直接解析代號。

## 市場資料表

`domain/market.ts` 的 `MARKETS` 是各市場差異的唯一來源：

| venue | 時區 | 幣別 | 量的單位 | 時段 | 輪詢延伸 |
|---|---|---|---|---|---|
| `tse` / `otc` | Asia/Taipei | TWD | 張 | 09:00–13:30 | 前 30 分（試撮）、後 5 分 |
| `fut` | Asia/Taipei | TWD | 口 | 日盤 08:45–13:45、夜盤 15:00–05:00 | 前 15 分、後 5 分 |
| `us` | America/New_York | USD | 股 | 09:30–16:00 | 前 5 分、後 20 分（Yahoo 美股延遲 15 分） |

- 時段數字是一般公開的時刻表。
- **休市日**：`HolidayCalendar`（市場時區的日期集合）由 `queries/calendars.ts` 的 `useMarketCalendars()` 提供，傳給 `activeSession` / `isQuoteWindow`。
  - 台股與期貨使用證交所的休市日清單（今年加明年，快取 7 天）。
  - 美股依 NYSE 規則在本機計算（`domain/us-holidays.ts`），半日市不建模。
  - 夜盤屬於開盤那一天：休市日當晚沒有夜盤，休市日前一晚的夜盤照常跨過午夜。
- `activeSession` 處理跨夜時段：夜盤屬於開盤那一天，所以週六 02:00 仍算週五的夜盤。
- `zonedClock` 用 `Intl` 計算當地時間，夏令時間由瀏覽器處理。
- `Quote.volume` 與五檔的數量都使用該市場的單位。Yahoo 回傳的台股量是「股」，normalize 時會換算成「張」。

## 背景（service worker）

- 排程、badge、通知點擊見 [ADR 0009](../decisions/0009-background-alerts.md)；提醒的模型、頻率、儲存見 [ADR 0011](../decisions/0011-alerts-v2.md)。流程在 `entrypoints/background/tick.ts` 的 `runTick`，所有外部依賴（storage、自選群組、抓資料、通知、紀錄、badge、時間）都用參數注入，測試不需要瀏覽器。
- 背景直接組合 `data/`（`data/sources/quotes.ts` 的 `fetchQuotes` 依市場分流，與頁面共用來源與限流器）與 `compute/`：
  - `compute/alert-metrics.ts`：指標登錄表（每個指標宣告適用對象與算法）與樣本。
  - `compute/alert-templates.ts`：編輯頁的條件樣板、條件的文字描述。
  - `compute/alerts.ts`：`evaluateAlerts`（每個「提醒 × 商品」是否成立）與 `shouldNotify`（頻率模式）。
- 通知與紀錄的文字由 `features/alerts/text.ts` 組出（純 TS，頁面與背景共用）。
- 瀏覽器 API 包在 `platform/background-apis.ts`（鬧鐘、通知、badge、打開 side panel）。
- 頁面與背景之間只透過 storage 溝通：
  - 提醒（sync `alert.<id>`）：頁面新增、編輯、暫停；背景只寫各商品的通知時間。
  - 背景暫存（local `background`）、觸發紀錄（local `alerts.log`，只有背景寫）。
  - 通知點擊後要開啟的商品或提醒總覽（local `navigation.pending`，App 用 `watchPendingTarget` 監看）。

## 開放問題

- **期貨指定月份合約**（例如 `WTXU6`）的代號格式已支援，但還沒有換月與到期資料。
