# 產品定位

## 一句話

一個**插件形態**的看盤工具，以台股為主，也涵蓋台指期與美股。**功能可以很多，用起來要輕**：只要免費資料拿得到就做，但預設克制，沒用到的功能不增加操作，也不產生成本。

- 使用者裁決（2026-12-07）：不以 yStock、三竹等既有產品劃定功能範圍。它們只是使用情境的參照，見「背景」。

## 背景

- 使用者平常用三竹（手機、Windows）看盤，瀏覽器端目前用 yStock。
- 上班時不會一直盯著手機，也不會一直切到看盤軟體；瀏覽器是一整天都開著的地方。
- 現有台股插件都只是「輕量報價」等級，見 [research/competitors.md](research/competitors.md)。

## 目標

1. **單純的插件**：工具列 popup 隨點隨看，side panel 常駐；不做成網頁應用。
2. **市場**：台股（上市、上櫃、ETF、指數）、台指期（含夜盤）、美股。三者從 M1 起一起支援，見 [ADR 0006](decisions/0006-multi-market-from-m1.md)。
3. **桌面跨平台**：Chrome 與 Edge，在 Windows 與 macOS 上使用，設定可跨電腦同步。手機不在範圍內。
4. **只用免費資料**：yStock、盯盤拿得到的資料這裡都拿得到，還會組合更多公開來源，見 [research/data-sources.md](research/data-sources.md)。
5. **無伺服器**：所有請求都從使用者的瀏覽器直接發出，資料也存在瀏覽器裡。
6. **不卡**：popup 每次打開都要快。效能預算見 [architecture/performance.md](architecture/performance.md)。

## 設計原則：功能多，不代表產品臃腫

要分開看四種複雜度：

| 複雜度 | 目標 | 做法 |
|---|---|---|
| 功能複雜度 | **追求完整** | 只要基本資料取得到，衍生計算可以有很多玩法，見 [feature-gaps.md](feature-gaps.md) §D |
| 工程複雜度 | **追求共用** | 新功能盡量由「資料層 → 計算層 → 功能」組合出來，不另開一條獨立管線，見 [architecture/overview.md](architecture/overview.md) |
| 介面複雜度 | **追求克制** | 預設只顯示最常用的資訊，例如自選清單預設只有股價、漲跌幅、分時走勢；進階欄位與功能由使用者自行加入 |
| 使用複雜度 | **追求克制** | 沒有使用的功能，不增加操作負擔，**也不產生任何執行成本**：不抓資料、不計算、不載入程式碼 |

最後一條是工程上的硬性要求，做法見 [architecture/performance.md](architecture/performance.md)「按需取得、按需計算」。

## 非目標（使用者已明確表示）

- 不收費、不商業化。
- 不使用付費授權的資料，例如交易所即時資訊授權、付費 API。
- 不用「值不值得做」來取捨。用 agent 開發成本很低，只要資料能免費取得就做。

## 使用情境

- 上班時點開 popup，瞄一眼自選股與大盤。
- 側邊欄開著，邊工作邊看分時走勢。
- 價格到了或條件觸發時，收到桌面通知。
- 盤後在插件裡看 K 線、指標、法人籌碼，不必另開網站。
- 晚上看台指期夜盤與美股。

## 開放問題

### 是否支援 Firefox（產品決策，尚未決定）

需要少量適配。大部分差異 WXT 會處理，剩下的集中在 `platform/`。以下依 2026-12-03 實測 `wxt build -b firefox` 與 MDN 文件整理：

| 差異 | 誰處理 |
|---|---|
| Firefox 預設產出 MV2，`side_panel` 會自動轉成 `sidebar_action` | WXT 自動處理（已實測） |
| 背景程式改成 event page，不是 service worker | WXT 自動處理 |
| 切換側邊欄要改用 `browser.sidebarAction.open()`，Firefox 沒有 `sidePanel` API | 要改 `platform/surface-switch.ts` |
| 上架 AMO 必須提供 `browser_specific_settings.gecko.id` 與 `data_collection_permissions`；`storage.sync` 也需要 add-on ID | 要改 `apps/extension/wxt.config.ts` |
| MV3 的 host 權限，使用者可以隨時撤銷 | 要用 `permissions.contains` 檢查，缺少時提示使用者重新授權 |
| `pnpm smoke` 只支援 Chromium | 要另外用 `web-ext run` 手動測試 |

- 估計工作量：小到中，主要是 `platform/` 的分支處理加上手動測試。
- 建議：維持「不阻斷」，也就是瀏覽器 API 一律走 `platform/`。等確定要支援時，再一次補齊上述差異。
