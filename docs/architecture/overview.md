# 架構總覽

本文描述**現況**。結構改變時同步更新本文。

技術選型的理由見 [ADR 0001](../decisions/0001-extension-stack.md)；monorepo 的切法見 [ADR 0012](../decisions/0012-monorepo-core-and-mcp.md)。

## Workspace

pnpm workspace，根目錄放共用的 lint、format、測試設定與文件。

| 套件 | 路徑 | 內容 |
|---|---|---|
| `@tickside/core` | `packages/core/` | 市場資料與客觀計算：`domain/`、`data/`、`compute/`。只發佈 TypeScript 原始碼，由使用端編譯 |
| `@tickside/extension` | `apps/extension/` | 瀏覽器擴充功能（WXT + Vue），本文其餘段落主要描述它 |
| `tickside-mcp` | `apps/mcp/` | stdio MCP server，見 [mcp.md](mcp.md)；唯一會發布到 npm 的套件（[ADR 0032](../decisions/0032-publish-mcp-to-npm.md)） |

- 使用端用子路徑 import core，一個檔一個入口，例如 `@tickside/core/services/quotes`、`@tickside/core/domain/market`。
- **core 只放客觀事實與計算**：上游資料、市場規則、指標。使用者狀態與產品邏輯留在 app：自選、釘選、提醒的模型在 `apps/extension/src/domain/`，提醒的條件引擎在 `apps/extension/src/compute/`；它的日 K 與籌碼條件用的是 core 的特徵。
- core 內部只用相對路徑，不能 import 任何 app、`@/` 別名或 UI 框架；也不能用 `import.meta.env` 這類只有特定環境才有的東西。dev 下印請求是由擴充功能透過 `setRequestObserver()` 掛上的。
- 擴充功能的 build 產物在根目錄的 `.output/`，不在 `apps/extension/` 底下。擴充功能 ID 由 manifest 的 `key` 固定（[ADR 0015](../decisions/0015-trial-distribution.md)），不再隨資料夾路徑改變；`storage.sync` 以 ID 區分，所以不要改動或移除這個 `key`。

## 執行環境

以下路徑相對於 `apps/extension/`。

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
            services/（core）
            跨來源的路由與備援、多來源組合、資料接上計算（ADR 0013）
                │
      data/（core）                  compute/（core ＋ 擴充功能的提醒引擎）
      取得基本資料：                  衍生計算：
      http/ + sources/<source>/       K 線聚合、技術指標、相對強弱、
      （抓取、zod 驗證、正規化）       區間報酬、相關性、條件引擎…
                │                        │
                └──────────┬─────────────┘
                        domain/（core ＋ 擴充功能的使用者狀態模型）
                        型別與最基本的規則：InstrumentId、市場資料表、Quote、Candle、手續費
```

核心想法是 **data → compute → features**：

- `data/` 只負責把**基本資料**（報價、K 線、法人、融資券、集保…）可靠地取回來，並轉成 `domain/` 型別。
- `compute/` 是一組**純函式**，把基本資料轉成衍生資訊，不知道資料從哪裡來。
- `services/` 組合多個來源與計算，例如報價的備援、大盤快照。只碰一個端點的放 `data/`；碰兩個以上來源，或把資料接上計算的，放 `services/`。services 不快取、不輪詢，這些由使用端負責（[ADR 0013](../decisions/0013-core-services.md)）。
- `features/` 透過 `queries/` 取得資料，自己不直接抓資料。
  - 多個畫面共用、或成本較高的計算放在 `queries/`，用 `select` 或 `computed` 快取。
  - 只在單一畫面用到的輕量計算，可以在 feature 內直接呼叫 `compute/`。
- 新功能大多只是「新的計算」加上「新的畫面」，見 [feature-gaps.md](../feature-gaps.md) §D。

| 層 | 可以 import | 不可以 |
|---|---|---|
| `domain/` | 無 | 任何框架、zod、其他層 |
| `compute/` | `domain/` | 任何框架、zod、`data/` 與其上各層 |
| `data/` | `domain/`、zod | Vue、TanStack、`wxt/*`、`compute/` |
| `services/`（core） | `domain/`、`data/`、`compute/` | 任何框架、任何 app |
| `platform/` | `domain/`、`data/`、`wxt/browser` | Vue、TanStack、`compute/`、`services/` |
| `queries/` | 下層全部、Vue、TanStack | `stores/`、`ui/`、`features/`、`app/`、`wxt/browser` |
| `stores/` | `domain/`、`compute/`、`platform/`、Vue | `data/`、`services/`、`ui/`、`features/`、`app/`、`wxt/browser` |
| `ui/` | `domain/`（型別）、reka-ui、Vue | `data/`、`services/`、`compute/`、`platform/`、`queries/` |
| `features/` | `queries/`、`stores/`、`compute/`、`ui/`、`domain/`、`platform/` | `data/`、`services/`（必須經由 `queries/`）、`app/` |
| `app/` | 全部 | — |
| `entrypoints/` | 全部（background 直接使用 `services/`、`data/` 與 `compute/`） | — |

- 以上規則由 `.oxlintrc.json` 的 `no-restricted-imports` 強制執行，違反時 `pnpm lint` 會失敗。core 與擴充功能的 `domain/`、`compute/` 各有一組規則；`@tickside/core/data/…`、`@tickside/core/services/…` 這類路徑同樣受「不可以」欄限制。core 的 `domain/`、`data/`、`compute/` 不能 import `services/`。
  - oxlint 的同一條規則在多個 override 同時符合時，後面的會整個蓋掉前面的，所以 core 的各層 override 都各自帶上 core 共通的限制。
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
packages/core/
  src/domain/         instrument.ts、market.ts、quote.ts、candle.ts、tick.ts（跳動單位）、dates.ts（日期加減、星期；不要在各檔自己寫）、directory.ts（證券清單與搜尋）、report-periods.ts（日、週、月報表的期間與翻頁）…
  src/compute/        indicators.ts、technical.ts、quote-metrics.ts（振幅、漲跌停）、series.ts（降採樣）、futures-night.ts、chips.ts、derivatives.ts、options.ts（最大痛點、未平倉牆）、stock-features/（特徵：指標與特徵的登錄表、條件判斷、插槽的合法範圍、籌碼總結、全市場篩選、歷史檢驗；怎麼新增見 ADR 0027）、patterns/（線型與 K 線型態的比對，ADR 0031）、screening/（全市場選股的規則，ADR 0027「選股」）、price-scale.ts（還原權息，ADR 0033）
  src/data/
    http/             request.ts、rate-limiter.ts、errors.ts
    sources/<source>/ client.ts（host、限流器） + 各端點模組
  src/services/       quotes.ts（台股與其他分兩組，都以 Yahoo 為主，台股失敗改用 MIS）、directory.ts、calendars.ts、market-overview.ts、stock-chips.ts、derivatives.ts（期貨與選擇權法人、TXO 未平倉結構、P/C 歷史）、institutional-totals.ts（大盤法人金額的最新與歷史）、shareholders.ts（千張大戶與集保分級的歷史）、fundamentals.ts（公司歷史的各部分，各自成敗）、market-days.ts（全市場每日收盤的回補與讀取，存放處由呼叫端傳入）、market-seed.ts（第一次從 Yahoo 抓全市場歷史，ADR 0030）、market-hours.ts（全市場 60 分 K）、chips-by-stock.ts（選股逐檔問的主力與大戶：限流、哪一天、何時再問）、company-months.ts（各公司產業與最新月營收）
  tests/fixtures/     錄製的上游回應（單元測試用）
apps/mcp/             src/tools.ts（工具定義）、events.ts（可訂閱的事件）、views.ts（給 LLM 的格式）、market-data.ts（接 core）
apps/extension/src/
  entrypoints/        WXT 入口（popup、sidepanel、background/：tick 流程與 badge）
  app/                App.vue、mount.ts
  features/           每個功能一個資料夾，例如 market-overview/、alerts/（總覽、編輯頁、提醒文字）
  queries/            query-client.ts、各資料的 useXxx()
  stores/             persisted-state.ts、watchlist.ts、settings.ts、alerts.ts、alert-log.ts、holdings.ts
  compute/            提醒的條件引擎：alert-metrics.ts、alert-templates.ts、alerts.ts
  ui/                 cn.ts、format.ts、button/、menu/…（shadcn-vue 風格：一個元件一個資料夾）
  platform/           storage.ts、surface-switch.ts、dev-request-log.ts、database.ts（IndexedDB 的開啟與重連，下列 `*-db.ts` 共用）、market-days-db.ts（全市場每日收盤，IndexedDB）、daily-history-db.ts（看過的每檔日 K，IndexedDB）、post-close-db.ts（看過的盤後資料：個股與大盤籌碼、本益比表、除權息表，以及個股 K 線，IndexedDB，ADR 0029）、market-hours-db.ts（全市場 60 分 K，IndexedDB）、market-sheets-db.ts（全市場逐日籌碼，IndexedDB）、stock-rows-db.ts（選股逐檔問來的主力與大戶，IndexedDB）、user-data/（各類使用者資料的儲存格式）
  domain/             alerts.ts、watchlist.ts、pinned.ts（使用者狀態的模型）
  styles/main.css     Tailwind 入口與設計 token
apps/extension/scripts/    check-bundle.mjs、smoke.mjs、build-icons.sh
apps/extension/design/     icon.svg（圖示原稿）
```

## 資料流（以報價為例）

```
PinnedStrip.vue ──useQuotes(ids)──▶ queries/quotes.ts
                                     │  依 venue 分成兩組（services/quotes 的 quoteGroupOf）：
                                     │    tw（tse / otc）、other（fut / us），都打 Yahoo stockList
                                     │  每組一個 query：key ['quotes', group, 排序後的 ids]
                                     │  防倒退（mergeNewer）只在同一個來源的兩次回應之間比
                                     │  refetchInterval：組內任一市場在輪詢時段內才每 5 秒輪詢（domain/market）
                                     │  staleTime 5 秒：重新掛載（含 dev HMR）不會多發請求
                                     ▼
                         services/quotes.ts 的 fetchQuoteGroup：台股那組 Yahoo 失敗時改用 MIS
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
  - `section`：底部狀態列切換的區塊（自選、類股、排行、帳務），存在本機 `ui.section`。
  - `stack`：疊在區塊上的頁面（個股詳情、類股成分股、群組管理、帳務單檔／交易頁等），只渲染最上層；返回鍵或 Esc pop 一層，切換區塊時清空。每一頁的捲動位置與頁內狀態跟著歷程保留，返回時還原。
- 釘選區在每個區塊頂部都顯示；點釘選格開啟該商品的詳情頁。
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
| `us` | America/New_York | USD | 股 | 盤中 09:30–16:00；延長時段：盤前 04:00–09:30、盤後 16:00–20:00、夜間 21:00–04:00 | 前 5 分、後 20 分（Yahoo 美股延遲 15 分） |

- 時段數字是一般公開的時刻表。
- **休市日**：`HolidayCalendar`（市場時區的日期集合）由 `queries/calendars.ts` 的 `useMarketCalendars()` 提供，傳給 `activeSession` / `isQuoteWindow`。
  - 台股與期貨使用證交所的休市日清單（今年加明年，快取 7 天）。
  - 美股依 NYSE 規則在本機計算（`domain/us-holidays.ts`），半日市不建模。
  - 台指期夜盤屬於開盤那一天：休市日當晚沒有夜盤，休市日前一晚的夜盤照常跨過午夜。
- `activeSession` 處理跨夜時段，依時段的 `runsFor` 看哪一天要是交易日：
  - 台指期夜盤看開盤那天，所以週六 02:00 仍算週五的夜盤。
  - 美股夜間（`runsFor: 'next'`）看下一個日曆日，所以週日 21:00 開始、週五晚上沒有，休市日前一晚沒有；休市日當晚在隔天是交易日時有（週五的休市日延到週日晚上）。
- **延長時段**（`kind: 'extended'`，[ADR 0016](../decisions/0016-us-extended-hours.md)）：`activeSession`、`isQuoteWindow` 預設只看正規時段，傳 `extended: true` 才算進來。`marketPhase` 預設也只看正規時段；呼叫端真的顯示延長時段的價格時，才傳 `extended: true` 取得時段名稱（標 `extended`，`trading` 仍只代表正規時段），因為停住的正規收盤配上「夜間」會誤導，指數也沒有延長時段。一天的漲跌、K 線、提醒以正規時段為準（`regularSessions`）。
- `zonedClock` 用 `Intl` 計算當地時間，夏令時間由瀏覽器處理。
- `Quote.volume`、五檔的數量與 `Candle.volume` 都使用該市場的單位。上游單位不同時在 normalize 換算：Yahoo 報價的台股量是股，換成張；Yahoo K 線的期貨量是千口，換成口（data-sources §2.1）。指數的量是來源自己的單位。

## 背景（service worker）

- 排程、badge、通知點擊見 [ADR 0009](../decisions/0009-background-alerts.md)；提醒的模型、頻率、儲存見 [ADR 0011](../decisions/0011-alerts-v2.md)。流程在 `entrypoints/background/tick.ts` 的 `runTick`，所有外部依賴（storage、自選群組、抓資料、通知、紀錄、badge、時間）都用參數注入，測試不需要瀏覽器。
- 背景直接使用 core：`services/quotes.ts` 的 `fetchQuoteBatch` 依市場分流並有備援，與頁面共用來源與限流器；計算則用 `compute/`：
  - `compute/alert-metrics.ts`：提醒的指標登錄表（每個指標宣告適用對象與算法）與樣本。日 K 與籌碼指標直接讀 core 的 `stock-features`，和標籤、今日焦點用同一份還原過的價格；只有需要盤中取樣或個人庫存的自己算。
  - `entrypoints/background/daily-history.ts`：日 K 需要的還原事件在 tick 之外補，tick 最多等 3 秒，不拖住報價提醒；報表失敗時用已知的還原事件。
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
