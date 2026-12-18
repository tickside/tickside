# 0007 使用者資料：儲存配置與本地狀態

- **狀態**：provisional
- **日期**：2026-12-04

## 背景

- 自選群組、設定要跨電腦同步（vision 目標 3），使用者沒登入 Chrome 時，`storage.sync` 會退化成本機儲存。
- `chrome.storage.sync` 的限制：
  - 單一 item 8 KB、總量 100 KB、最多 512 個 item
  - **每分鐘 120 次寫入、每小時 1,800 次**
- 所有自選與持股放在同一個 sync key 時，股票一多就可能超過單一 key 8 KB 的上限而寫入失敗。
- popup 與 side panel 可能同時開著；另一台電腦的修改也會同步過來。
- 架構要求 `domain/` 純粹、瀏覽器 API 只在 `platform/`。

## 決策

### 儲存配置

| 區域 | key | 內容 |
|---|---|---|
| sync | `watchlist.index` | `{ v: 1, order: string[] }`：群組顯示順序 |
| sync | `watchlist.group.<id>` | `{ v: 1, name, items: InstrumentId[] }`：**一個群組一個 item** |
| sync | `settings` | `{ v: 1, theme, trend, watchlistView, watchlistColumns, chartOverlays, chartPanes, chartMainWeight, pinned }`：檢視模式、自訂欄位、圖表指標與置頂區跨電腦同步 |
| sync | `alert.<id>` | `{ v: 2, ...Alert }`：一個提醒一個 item，最多 100 個（[ADR 0011](0011-alerts-v2.md)） |
| sync | `holdings`、`holding.<InstrumentId>` | 庫存的設定，與一檔一個 item 的交易紀錄（[ADR 0020](0020-holdings.md)） |
| sync | `onboarding` | `{ v: 1, tourDone, tourStep, hintsSeen }`：新手導覽與功能提示的進度，不放進備份（[ADR 0023](0023-onboarding-hints.md)） |
| local | `background` | `{ v: 1, samples, held, holidays, badge }`：背景的暫存狀態（提醒用的近期樣本與成立狀態、休市日快取、最後的 badge） |
| local | `alerts.log` | `{ v: 1, entries }`：提醒的觸發紀錄，只有背景寫入（ADR 0011） |
| local | `navigation.pending` | `InstrumentId` 或 `alerts`：通知被點擊後要打開的商品或提醒總覽，App 讀取後刪除 |
| local | `ui` | `{ v: 1, activeGroupId, watchlistSort, section, rankingKind, twMarket, detailLayout, chartPeriod, alertsSeenAt }`：目前群組、表頭排序、區塊、排行種類、上市／上櫃、詳情頁依商品類型記住的分頁（ADR 0017）、K 線週期、提醒紀錄的已讀時間點，以及功能提示用的計數 `popupOpens`、`detailVisits`（ADR 0023）（各裝置各自記住；`stores/ui.ts`） |
| local | `query-cache` | `{ v, entries: [{ key, data, updatedAt }] }`：TanStack Query 快照（報價、1 分 K、證券清單），約 140 KB |
| local | （之後）集保等參考資料 | 可以很大，不同步 |

- **上限**：每群組最多 200 檔（約 2.4 KB，遠低於 8 KB）、最多 20 個群組、群組名稱最多 12 字。限制寫在 `domain/watchlist.ts`。
- **每筆資料都帶版本號 `v`**，讀取時用 zod 驗證。無法解析的群組會被略過，不會讓整個清單失敗。
- 新舊版本同時讀寫同一份同步資料時的規則（保留不認得的欄位、不覆寫較新版本、自選順序的重建），見 [ADR 0021](0021-user-data-compatibility.md)。
- **只寫差異**：只寫有變動的群組；順序有變才寫 index；刪除的群組才移除。一次 `set` 只算一次寫入。
- 之後的持股、提醒、筆記沿用同樣模式：
  - 持股與提醒放 sync，一個群組或一類一個 item。
  - **研究筆記放 local**，因為可能很大。

### 本地狀態（新增 `stores/` 層）

- `stores/persisted-state.ts` 提供 `createPersistedState`：
  - 修改立即反映在記憶體（樂觀更新）。
  - 300 ms 內的多次修改合併成一次寫入。頁面隱藏時，例如 popup 關閉，立即寫入。
  - 收到其他頁面或其他裝置的變更時重新載入。**本地還有未儲存的修改時，延後套用外部變更**，避免舊的通知蓋掉新的修改。
  - 兩台裝置同時修改同一個群組時，以最後寫入者為準。因為群組各自是獨立的 item，衝突範圍只限於該群組。
- 每個領域一個 store（`stores/watchlist.ts`、`stores/settings.ts`），是頁面內的單例（`useWatchlist()`）。
  - 所有修改都呼叫 `domain/` 的純函式。
  - 違反限制時拋出 `WatchlistError`，UI 負責顯示訊息。
- **不使用 Pinia。** 需求只有「持久化的共用狀態」，一個約 80 行的 helper 就能涵蓋，而且型別、測試都很直接。伺服器資料仍由 TanStack Query 管理。

## 替代方案

- **全部放在一個 sync key**：很快就會碰到 8 KB 上限。
- **WXT `storage.defineItem`**：有版本與遷移功能，但每個群組的 key 是動態的，不好套用。目前自己寫的 `v` 加 zod 已經夠用。
- **用 TanStack Query 管理 storage 狀態**（queryFn 讀取、mutation 寫入）：樂觀更新、延遲寫入、外部變更合併都要繞過它的模型，反而比較複雜。
- **Pinia**：多一個依賴與概念，沒有帶來必要的能力。之後需要 devtools 或複雜的跨 store 互動時再考慮。

## 後果

- 分層新增 `stores/`，位置與 `queries/` 同級：
  - 可以 import `domain/`、`compute/`、`platform/`、Vue。
  - 不可以 import `data/`、`ui/`、`features/`、`app/`。
- popup 關閉時，如果寫入還沒完成，可能遺失最後 300 ms 內的修改。頁面隱藏時會立即寫入，可以降低這個機率。
- 首次啟動會寫入預設自選群組。popup 與 side panel 同時首次啟動時會各寫一次，結果相同，不影響。

## 何時重新檢討

- 需要同步的資料超過約 80 KB，例如大量持股紀錄。
- 寫入頻率接近 sync 的限制，例如之後加入高頻的自動排序。
