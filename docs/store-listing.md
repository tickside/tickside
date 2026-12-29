# Chrome Web Store 上架與對外文案素材

本檔集中維護 Chrome Web Store（與 Edge Add-ons）上架所需的介紹文案、權限用途說明與隱私權摘要，與 [apps/extension/wxt.config.ts](../apps/extension/wxt.config.ts) 及 [AboutPage.vue](../apps/extension/src/features/about/AboutPage.vue) 保持同步。

## 文案原則（使用者裁決 2026-12-16）

- 對外文字（商店、README、產品內說明）寫給使用者看，不寫給工程師看：不用 `chrome.storage`、API、badge 這類詞。
- 從「什麼時候會用到它」寫，不逐項列功能。功能清單交給截圖與產品本身。
- 語氣自然，用「你」稱呼使用者。
- 授權相關的說明要寫出確切網址（例如 api.nasdaq.com），讓使用者在 Chrome 跳出授權視窗前就知道是哪個網站。

## 基本欄位

- **名稱（Name）**：`tickside — 全免費深度看盤助手`（使用者指定 2026-12-16）
- **簡短描述（Summary，上限 132 字元，即 manifest 的 `description`）**：
  > 上班開著瀏覽器，就能順手看盤。台股、台指期夜盤、美股都在側邊欄，想深入看 K 線和籌碼也不用另開網站。不收費、沒有廣告。
  - 名稱裡沒有「台股」，搜尋與第一眼要靠簡短描述帶出「台股、台指期、美股」。
- **分類**：生產力工具（Productivity）
- **語系**：繁體中文（台灣）

## 商店詳細介紹

```text
上班的時候，瀏覽器整天開著，手機卻不方便一直拿起來看。tickside 讓你直接在瀏覽器裡看盤：點一下工具列圖示，瞄一眼就關；或把它放在側邊欄，邊工作邊盯著。

它不只有報價。看到哪檔在動，點進去就有 K 線和技術指標、法人與主力的進出、營收和股利。盤後想多看一層，大盤的籌碼和期貨選擇權的法人部位也都在這裡。平常畫面保持精簡，要深入時再展開。

想找新標的，就用選股：挑一種線型，或直接畫出你要的走勢，再加上技術和基本面條件，從上市櫃約 2,000 檔裡找出來。

台股、台指期（含夜盤）和美股放在同一份自選裡。白天看台股，晚上接著看夜盤和美股，不用換工具。

不想一直盯著，就交給提醒：只要 Chrome 開著，價格到了、急漲急跌，或你設的技術條件成立時，桌面通知會告訴你，點一下就打開那一檔。買賣也可以順手記下來，庫存損益和已實現獲利會自動算好。

完全免費，沒有廣告，也沒有付費功能。tickside 沒有伺服器：行情由你的瀏覽器直接向證交所、期交所、Yahoo 股市等公開來源查詢；你的自選、提醒和帳務只存在你自己的瀏覽器和 Google 帳號裡，開發者看不到，也不蒐集。

※ 資料來自公開來源，可能延遲或有誤，僅供參考，不構成投資建議。
```

## 商店圖片

- 規格（[已查證 2026-12-16](https://developer.chrome.com/docs/webstore/images)）：截圖 1280×800 或 640×400，至少 1 張、最多 5 張；小型宣傳圖 440×280；商店圖示 128×128（即 `public/icon/128.png`）。大型宣傳圖 1400×560 選填。官方文件對小型宣傳圖是否必填說法不一，以後台為準。
- `pnpm store-images` 把 `docs/assets/` 的 README 截圖排成 `docs/assets/store/screenshot-*.png` 與 `promo-small.png`。每張圖的標題與說明寫在 `apps/extension/scripts/store-images.mjs`；換掉 `docs/assets/` 的截圖後重跑即可。

## 上架狀態與步驟

- **已於 2026-12-18 上架 Chrome Web Store**：<https://chromewebstore.google.com/detail/bidlfgkkedlnjidghfloomndglogdgbm>（Extension ID：`bidlfgkkedlnjidghfloomndglogdgbm`）。
- **公鑰與後續更新**：首次上傳移除 `wxt.config.ts` 的 `key`，上架後已把商店 `Package` 分頁的公鑰換回 `wxt.config.ts`，讓本機開發版與手動包和商店版同一個 ID。更新時直接上傳帶 `key` 的 zip（1.1.0 實測可通過，2026-12-21），步驟見 [distribution.md](distribution.md)「發版」。
- **試用者的資料要手動搬**：同步資料依擴充功能 ID 分開存，早期試用版（`jklldbnjjfhjepicopcghnpogejpdikc`）的資料不會出現在商店版（`bidlfgkkedlnjidghfloomndglogdgbm`）：先在試用版匯出備份，裝好商店版後匯入，再移除試用版。

## 權限用途說明（供商店審核表單填寫）

### Single Purpose（單一用途）
> 提供瀏覽器 popup 與側邊欄介面的跨市場看盤工具，讓使用者在瀏覽器內查詢台股、台指期與美股公開行情、技術圖表、籌碼、基本面、設定條件提醒與記錄個人庫存帳務。

### API 權限

| 權限 | 用途說明 |
|---|---|
| `storage` | 以 `chrome.storage.sync` 跨裝置同步使用者的設定、自選群組、提醒條件與帳務紀錄；以 `chrome.storage.local` 暫存報價與盤後歷史快取以加快開啟速度。 |
| `alarms` | 透過 Manifest V3 service worker 每 30 秒檢查一次已啟用的價格／技術／籌碼條件提醒，並更新工具列大盤漲跌幅 badge（非交易時段且無待檢查項目時不發請求）。 |
| `notifications` | 當使用者自訂的提醒條件成立時顯示桌面通知，點擊通知後開啟對應商品頁面。 |
| `sidePanel` | 提供常駐於瀏覽器側邊的看盤面板，並支援與工具列 popup 之間無縫切換。 |

### 必要主機權限（`host_permissions`）

所有主機僅用於直接抓取公開行情、基本面與籌碼資料，不注入任何網頁腳本（無 content script）、不讀取使用者的網頁瀏覽內容：

- `https://tw.stock.yahoo.com/*`：台股／期貨／美股報價、K 線、個股籌碼、公司歷史、分價明細、類股與概念排行、搜尋。
- `https://mis.twse.com.tw/*`：台股報價備援、盤中／盤後零股報價、ETF 預估淨值。
- `https://www.twse.com.tw/*`、`https://openapi.twse.com.tw/*`：上市證券清單、每日收盤行情、本益比、除權息與減資、月營收與財報、外資持股、休市日、大盤三大法人、注意與處置公告。
- `https://www.tpex.org.tw/*`：上櫃證券清單、每日收盤行情、本益比、除權息與減資、月營收與財報、上櫃三大法人、注意與處置公告。
- `https://mis.taifex.com.tw/*`、`https://openapi.taifex.com.tw/*`、`https://www.taifex.com.tw/*`：台指期日盤收盤補價、期貨與選擇權法人歷史、TXO 未平倉結構與 Put/Call 比歷史。
- `https://opendata.tdcc.com.tw/*`：集保股權分散表最新一週開放資料 CSV。

### 選用主機權限（`optional_host_permissions`，預設未啟用）

僅在使用者主動點擊授權該功能時才透過 `chrome.permissions.request` 請求：

- `https://www.tdcc.com.tw/*`：使用者主動載入集保完整 15 級歷史週別時查詢。
- `https://api.nasdaq.com/*`：使用者主動開啟美股盤前、盤後與夜間成交價格時查詢。
- `https://www.cmoney.tw/*`：使用者主動切至「族群」（供應鏈細產業與概念）分頁時查詢。

### 遠端程式碼聲明（Remote Code）
> 不使用任何遠端載入的程式碼。所有腳本與樣式皆於建置時打包在擴充功能內，頁面內嵌資料（CMoney）以純資料解析器讀取，不使用 `eval` 或動態執行遠端腳本。

## 隱私權政策摘要（Privacy Practices）

- **資料蒐集**：不蒐集、不傳送、不出售任何個人身分、財務帳號、瀏覽紀錄或使用遙測資料。
- **無後端伺服器**：tickside 沒有任何開發者伺服器；所有行情查詢直接由使用者瀏覽器送往上述公開資料來源（目標網站會看到使用者 IP，如同自行開啟該網站）。
- **本機與帳號儲存**：自選股、設定、提醒與帳務紀錄存於瀏覽器 `chrome.storage.sync`（若開啟 Chrome 同步則由使用者自己的 Google 帳號加密同步）與本機快取 `chrome.storage.local`，使用者可隨時匯出備份或移除擴充功能清除。
