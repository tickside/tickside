# 效能

popup 每次點開都會重新建立整個頁面，**冷啟動速度就是使用者體感**。本文記錄效能預算、按需原則、查詢快取策略與開發模式注意事項。

## 預算

| 項目 | 預算 | 現況 | 如何檢查 |
|---|---|---|---|
| popup / side panel 首次載入 JS + CSS（gzip） | ≤ 150 KB（防呆門檻） | 135.9 KB（2026-12-30） | `pnpm check:bundle`（含在 `verify`） |
| 開啟到 networkidle（headless、本機） | 觀察值，未設硬門檻 | 約 700 ms（含一次台股報價請求） | `pnpm smoke` |
| 首次載入 bundle 組成 | — | Vue、TanStack Query、tailwind-merge、reka-ui 基礎元件為主 | `pnpm analyze`（`.output/analyze.html`） |

- **2026-12-04 使用者裁決**：首次載入以 150 KB 作為**防呆門檻**（防止誤將圖表庫等大型套件打進首屏），不逐 KB 斤斤計較，重點是持續延遲載入。2026-12-30 再次確認：首次載入不是重點；實際用起來只有**選股**會卡，效能工夫先花在那裡。

## 按需原則與首次載入

產品硬性要求：**沒有使用的功能不產生執行成本**（[vision.md](../vision.md)）——不抓資料、不計算、不載入程式碼。

- **首屏以外一律延遲載入**：詳情頁、K 線圖（lightweight-charts ~55 KB gzip）、設定頁、帳務（庫存／已實現分拆）、群組管理、類股與排行、搜尋 Combobox、分組名稱（201 組約 2 KB gzip）、自選整組漲跌等，全部拆獨立 chunk。
- **開啟先顯示快取**（`queries/persistence.ts`）：mount 前還原上次資料並保留原 `updatedAt`，由正常輪詢接續更新；資料更新後 2 秒合併寫入，頁面隱藏時立即寫入。
  - 持久化的 query 改動資料形狀時，**必須調高該 query key 版本號或 `CACHE_VERSION`**，避免舊形狀直接進 `select`／元件。
  - `PERSISTED` 涵蓋：`quotes`、`candles`（只有 1 分 K；其他週期一檔一筆存在 `post-close-db.ts`）、`extras`、`concept-ranking`、`notices`（24h）；`directory`、`technical`、`company`（12h）；`calendars`（7d）。大型整表與盤後資料（本益比／除權息全市場表、籌碼、CMoney 整頁）不進 `query-cache` 快照，避免每次報價更新整份重寫；新的盤後資料用 `queries/post-close.ts` 存 IndexedDB。
- **不下載網路字型**：只用系統字型，避免公司網路擋 CDN。
- **依賴體積控管**：驗證用 `zod/mini`，引入大型套件前先跑 `pnpm analyze`。

## 網路、輪詢與快取總覽

### 硬規則

- **只在可能變動時輪詢**：由 `domain/market.ts` 的 `isQuoteWindow` 分市場判斷。一律用 `queries/poll.ts` 的 `usePollWhileOpen`（每分鐘重算的反應式值，**不可寫成函式**——TanStack Query 在休市回傳 `false` 後不會在開盤時自動重算函式型 `refetchInterval`）。
- **合併請求與共用限流**：同畫面同來源代號批次查詢；同一主機共用限流器，頁面透過 `localStorage` 跨 popup／side panel 共享額度（MIS 5 秒 4 次、Yahoo 5 秒 18 次、期交所 3 秒 2 次、證交所／櫃買 10 秒 4 次、集保查詢 3 秒 1 次）。
- **`staleTime` 至少等於輪詢間隔**，避免 HMR 或反覆切換分頁重發請求。
- **雙開取捨**：popup 與 side panel 同時開著時各自輪詢，超量由限流器排隊（[ADR 0005](../decisions/0005-polling-in-pages.md)）。

### 各類資料策略速查

| 資料 | 觸發條件 | 輪詢頻率（交易時段） | `staleTime` / 持久化 |
|---|---|---|---|
| 報價、五檔 | 畫面可見 | 5 秒（CMoney 族群成分頁 30 秒） | 5 秒 / 持久化 24h |
| 分時走勢（1m） | 勾選走勢欄或詳情走勢 | 60 秒；開盤前 5 分鐘無首根時每 15 秒追趕 | 60 秒 / 持久化 24h |
| 個股 K 線（1 分 K 以外） | 詳情頁〔技術〕可見 | 盤中 60 秒 | 60 秒 / 不當成定稿：重開先顯示 72 小時內存的，同時重問（ADR 0029）；存 IndexedDB（`post-close-db.ts`） |
| 自選盤中統計（`extras`） | 選盤中檢視或自訂欄位 | 15 秒（每 50 檔一批） | 15 秒 / 持久化 24h |
| 自選技術參考（日 K 縮減 ~25 數） | 選技術檢視或自訂欄位 | 不輪詢（即時報價重算） | 30 分 / 持久化 12h |
| 自選「今日焦點」與詳情頁的特徵標籤 | 自選清單或詳情頁顯示中，且設定沒有關掉（關掉不掛載） | 價格用即時報價重算；大盤與同族群的漲跌盤中 60 秒（每 50 檔一個請求）；法人、融資每檔各一個請求（和籌碼分頁共用同一個查詢，`queries/chip-days.ts`），一次問一個、間隔 0.7 秒；該出未出或失敗從 5 分起遞增重試 | 台股依交易日、其餘 30 分 / 日 K 存 IndexedDB（`platform/daily-history-db.ts`，每檔一份約 10 KB，各群組與詳情頁共用；不放進查詢快取，因為盤中每幾秒就會整份重寫），籌碼序列與各類股的連動係數 24h |
| 個股籌碼總結 | 籌碼分頁可見 | 四個子分頁的查詢各一次，切過去時不必再抓 | 同各子分頁 |
| 個股法人、資券、主力、千張大戶（含往前載入的） | 籌碼分頁可見（法人、資券另供標籤與今日焦點） | 依公布時間：可能公布時 5 分、未定稿或遲到 30 分、定稿後不問；千張大戶 12 小時（[ADR 0029](../decisions/0029-post-close-store.md)） | 存 IndexedDB（`platform/post-close-db.ts`），7 天沒問就刪 |
| 詳情分價／5 秒明細 | 該分頁可見 | 當日分價 10 秒、近一季 60 秒、明細第一頁 5 秒（往回翻不快取） | 同輪詢 / 不持久化 |
| 零股／ETF 淨值 | 零股分頁或 ETF 概況／折溢價 | 盤中零股與淨值 30 秒；盤後零股 14:31–15:30 每分直到有結果 | 30 秒 / 不持久化 |
| 美股延長時段（Nasdaq） | 選用 `extended: true` 且有權限 | 延長時段 30 秒（正規時段不抓） | 30 秒 / 獨立 chunk |
| 排行／類股／概念排行 | 切到該區塊可見 | 類股指數 15 秒、排行與成分 30 秒、概念 101 組 3 分（41 請求分批排隊）；法人買賣超排行依公布時間（ADR 0029） | 同輪詢 / 概念排行持久化 24h；法人排行存 IndexedDB（`post-close-db.ts`） |
| CMoney 族群 | 切到族群且有權限 | 未拿最新收盤時最多 30 分重抓 | 獨立存 `cmoney-groups`（~70 KB） |
| 公司歷史／ETF 資料卡 | 對應基本子分頁或報價統計可見 | 不輪詢（股利 key 帶台北日期） | 12h / 公司歷史持久化 |
| 注意／處置／注意累計名單 | 畫面有台股證券（各頁共用一份） | 公布時刻後至雙所皆更新前每 30 分（失敗 5 分重試） | 依日期與時段 / 持久化 24h |
| 新高新低家數 | 漲跌家數分頁可見 | 5 分 | 5 分 / 不持久化 |
| 站上均線家數（全市場每日收盤） | 漲跌家數分頁**捲到這一區**（`WhenSeen`：預設分頁裡的大型下載，看到才開始） | 不輪詢；第一次從 Yahoo 抓全市場一年半，約 12 秒（[ADR 0030](../decisions/0030-market-history-from-yahoo.md)），更早的、以及 Yahoo 連不上時逐日向交易所補（每天 1 個請求，約 2.5 秒），當天未公布時 10 分重問 | IndexedDB（ADR 0025）；要載入幾天存 `ui.breadthDays` |
| 選股（全市場每日收盤） | 選股區塊可見 | 同上，不輪詢；Yahoo 連不上時先說明要幾分鐘、按了才逐日向交易所下載。60 分 K 切到「60 分」才抓（全市場約 12 秒） | 和站上均線家數共用 IndexedDB，還原後的序列與組好的 K 線離開 1 分鐘就放掉，在那之前返回不必重算；60 分 K 存在自己的 IndexedDB（`platform/market-hours-db.ts`，72 萬根），下次打開不必下載；盤中開著時滿 30 分重抓（從上次抓的時間算，不是從打開算）、收盤後再抓一次，之後到下次開盤都不抓，失敗每 2 分重試；記憶體裡的離開 5 分鐘放掉。打開時整理與比對全市場仍有 150–490 ms 的停頓（2026-12-30 量，日 K 約 50–140 ms）。開盤到當天收盤公布之間，列出來的前 100 檔每 30 秒問一次報價 |
| 選股的籌碼條件（全市場法人、外資持股、融資券、當沖，逐日） | 選了用到的條件 | 不輪詢；每 10 分檢查一次有沒有該抓的（還沒公布 30–60 分重問，隔天 06:00 後再確認一次；當沖在兩個交易日後的隔天）。6 天以內直接抓，更多要先同意 | IndexedDB（`platform/market-sheets-db.ts`，每天每個市場約 20–60 KB，留 200 天） |
| 選股的主力、大戶增減（一檔一個請求） | 選了用到的條件，而且其他條件都算完；只問符合其他條件的股票 | 不輪詢；5 秒最多 12 個、同時 4 個（Yahoo 總額度的三分之二）。要問的超過 100 檔要先同意，同意後換畫面也會問完。主力：有判斷的那一天就不再問（沒有收盤的日子不會問），18:00 後仍沒有的 30 分重問，之後的修正不追。大戶：上一週的日期滿 6 天後，每 12 小時問一次。連續 5 檔失敗就停 | IndexedDB（`platform/stock-rows-db.ts`，每檔不到 1 KB，14 天沒再問就刪），popup 與側邊欄共用；同一檔用 Web Lock 輪流，兩邊同時開也只問一次 |
| 選股的大戶比例（集保全市場表） | 選了用到的條件 | 每週一次；上一週的日期滿 6 天後，每 12 小時問一次 | IndexedDB（`post-close-db.ts`，2.4 MB 只留約 40 KB） |
| 大盤籌碼（法人、期權、P/C） | 該籌碼子分頁可見 | 依公布時間（ADR 0029）；法人的週、月與當天日報 30 分 | 存 IndexedDB（`post-close-db.ts`）；法人定稿的歷史存分桶 |
| 本益比表、除權息表（一個市場一份） | 評價、股利子分頁可見 | 本益比表依公布時間（60 分）；除權息表 6 小時 | 存 IndexedDB（`post-close-db.ts`） |
| 集保（CSV＋歷史分級） | 集保子分頁可見（完整分級需授權） | 不輪詢（CSV 6 天內用切片；完整分級逐週按需查） | 切片存 `holders-cache`、週別存 `tdcc-weeks:*` |
| 帳務（庫存／已實現） | 帳務區塊或單檔頁可見 | 庫存報價 5 秒；已實現不輪詢報價；股利沿用公司歷史 key | 除權息 12h 持久化 |
| 背景 tick（service worker） | 每 30 秒 `chrome.alarms` | 只抓未觸發提醒與 badge 指數（開盤前試撮不觸發提醒）；K 線提醒每日一次；籌碼提醒每 20 分探測一檔 | K 線快取於 `alert-history`（~7 KB／檔） |

## 渲染與 K 線圖

- **長清單虛擬化**：超過約 50 列且量測有感時使用 `@tanstack/vue-virtual`（明細載滿全天 ~3,000 列等項目目前延後至有感再做）。
- **避免深層 reactive**：K 棒與分時陣列用 `shallowRef` 或直接交給圖表；圖表實例用 `markRaw`，元件 unmount 時必須呼叫 `chart.remove()` 防止 popup 反覆開關累積記憶體。
- **動畫與迷你走勢**：價格閃爍走 CSS animation；清單迷你走勢用純 SVG `polyline` 搭配 `downsampleMinMax` 降到 80 點內，不逐列建圖表實例。
- **列上的小 K 線圖**用 canvas（`features/screen/canvas-in-view.ts`）：全部的圖共用一個 `IntersectionObserver`，看得到才畫，離開就把畫布縮成 0 釋放記憶體。列本身用 `v-memo` 加上不變的列物件，清單接著往下長時，已經在畫面上的列不重算（2026-12-28 量過 1,955 列，同時有像素的畫布 14 張）。
- **分時圖即時更新**：兩次 1m 重抓間用每 5 秒報價推最後一根（`compute/live-bars.ts`）；目前 ~270 點整批 `setData`，若量測出瓶頸再改 `series.update`。

## 大型資料與儲存配額

- 大型檔案（TDCC 2.4 MB CSV、全市場 OpenAPI 表）**不在首屏路徑抓取**，解析後僅保留單檔切片或精簡摘要，原始文字用完即丟。
- 歷史資料（大盤法人 `insti-reports:*`、集保週別 `tdcc-weeks:*`）走 `bucket-store.ts` 分桶存入 `chrome.storage.local`（1 秒合併寫入，寫前重讀合併以降低 popup／側欄互蓋）；跨頁共享寫入以 Web Lock（`takeTurn`）序列化。
- `chrome.storage.local` 預設上限 **10 MB**（2026-12-11 實測使用 ~0.61 MB；證交所日法人全載約 2.7 MB）。全市場收盤歷史改用 IndexedDB（[ADR 0025](../decisions/0025-market-days-indexeddb.md)）。

## 開發模式（`pnpm dev`）與排錯

- `pnpm dev` 使用固定 profile（`apps/extension/.wxt/chrome-data/`）保存 storage，dev build 會於 console 印出 `[tickside] <source> <url>` 供檢查重複請求。
- **dev profile 的資料不會定期清掉**，但有兩種情況會讓它看起來是空的（2026-12-21 查證）：
  - profile 路徑是相對於 `apps/extension/` 的 `./.wxt/chrome-data`，所以**每個 checkout／worktree 各有一份**，新的 worktree 從空的開始。只有 `wxt clean` 會刪掉整個 `.wxt/`，`wxt prepare`（postinstall）不會。
  - storage 依擴充功能 ID 分開存，ID 由 manifest 的 `key` 決定。換 key 就等於換一份空的 storage：2026-12-18 改用商店 key（`bidl…`）時就發生過，試用版 key（`jkll…`）的自選與庫存還留在主 checkout profile 的 `Default/Sync Extension Settings/jklldbnjjfhjepicopcghnpogejpdikc/`。
- **`pnpm seed:dev` 補資料**：把 `apps/extension/scripts/dev-seed.json`（備份檔格式）寫進 dev profile，包括 9 個自選群組（含空群組）、12 則提醒（群組、組合、盤後籌碼、庫存停損停利、美股延長時段、停用）與 8 檔庫存（期初、加碼、零股、分割、出清、當沖、定期定額）。寫入時會取代自選、提醒與庫存，設定保留不動，寫入前的資料先存到 `.wxt/seed-backups/`，可以用 `--file` 還原。
  - dev 瀏覽器關著時，直接寫這個 checkout 的 profile。
  - dev 瀏覽器開著時，用 `--cdp http://127.0.0.1:9333` 寫進正在跑的瀏覽器（需要下一條的 CDP 設定）。
  - `--profile` 可以指定其他 profile。
  - 新的 worktree 也可以複製主 checkout 的 profile（瀏覽器要先關著），已下載的歷史會一起帶過來：`cp -Rc` 整個 `.wxt/chrome-data`，刪掉 `Default/Cache` 與 `Default/Code Cache`，第一次開啟後重新載入擴充功能（2026-12-30 實測）。`web-ext.config.ts` 要另外建，CDP 埠用別的號碼。
  - 種子是否仍能完整匯入，由 `src/app/dev-seed.test.ts` 檢查；改了儲存格式，測試會失敗，提醒要更新種子。
- **WXT reload 停用擴充功能**（WXT 0.21.5／Chrome 158 實測）：改動 background 會導致擴充功能被停用，至 `chrome://extensions` 重新啟用即可；改動 `wxt.config.ts` 可能讓擴充功能從清單消失，以 CDP `Extensions.loadUnpacked` 重載 `.output/chrome-mv3-dev` 即可保留 ID 與 storage。
- **背景程式可能跑著舊的快取版本**（Chrome 159 實測 2026-12-21）：dev 瀏覽器重新啟動後（包括 WXT 因 `wxt.config.ts` 改動而重開瀏覽器），manifest 是新的（例如新的 `commands` 已註冊），service worker 卻是 Chrome 先前快取在 profile `Service Worker/ScriptCache/` 的舊腳本。當時跑的是 12-18 版本號改成 1.0.0 時快取的那份，與磁碟上的 build 不同，症狀是快捷鍵收得到、但新的背景處理完全沒反應；頁面（popup、側邊欄）不受影響，因為它們每次都讀磁碟。
  - 推論：Chrome 只在版本號變更或擴充功能重新載入時才換掉快取的 service worker，所以商店與手動安裝的使用者（每次更新版本號都會變）不受影響；未對照 Chromium 原始碼確認。
  - 判斷：用 CDP `Debugger.getScriptSource` 取出 `background.js` 的實際內容，與 `.output/chrome-mv3-dev/background.js` 比對。
  - 解法：在 `chrome://extensions` 按 tickside 的重新載入（或在背景程式執行 `chrome.runtime.reload()`），之後即與磁碟一致。改到 background 或 `wxt.config.ts` 後，在 dev 瀏覽器驗證前先重新載入一次。
- **不經 WXT、直接用 dev profile 開 Chrome 時，要自己打開「開發人員模式」**（Chrome 159 實測 2026-12-24）：WXT 跑在背景、瀏覽器被關掉時沒有終端機可以按「o」，可以自己帶 `--user-data-dir`、`--remote-debugging-port=9333`、`--enable-unsafe-extension-debugging` 開，再用 `Extensions.loadUnpacked` 載入。剛載入時能用，之後擴充功能會被停用（頁面顯示 `ERR_BLOCKED_BY_CLIENT`，停用原因是 `unsupportedDeveloperExtension`），重新載入也沒用；到 `chrome://extensions` 打開右上角的開發人員模式就會恢復，storage 不受影響。
- **CDP 連線**：本機 git-ignored 的 `apps/extension/web-ext.config.ts` 可開 `--remote-debugging-port=9333`（搭配 `--user-data-dir=./.wxt/chrome-data`）供 chrome-devtools MCP 連接。

## 量測方式

- `pnpm check:bundle`：驗證首次載入 gzip 大小是否低於預算。
- `pnpm smoke` / `pnpm smoke:dark`：各寬度截圖與開啟至 networkidle 時間。
- `pnpm analyze`：分析 bundle 組成（`.output/analyze.html`）。
- Chrome DevTools Performance 面板：於 popup 右鍵「檢查」錄製冷啟動。
