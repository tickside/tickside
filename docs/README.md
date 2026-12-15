# 文件索引

每份文件的定位與維護規則見 [AGENTS.md](../AGENTS.md)「知識地圖」與「文件規則」。

## 產品與進度

| 文件 | 內容 |
|---|---|
| [vision.md](vision.md) | 產品定位、目標、非目標 |
| [roadmap.md](roadmap.md) | **目前進度、下一步、未決事項（唯一來源）** |
| [feature-gaps.md](feature-gaps.md) | 候選功能與資料可行性 |
| [distribution.md](distribution.md) | 試用版的打包、安裝與更新步驟 |
| [../PRODUCT.md](../PRODUCT.md) | 設計用的產品脈絡與視覺方向的承諾 |
| [../DESIGN.md](../DESIGN.md) | 視覺規範與 token 目錄 |

## 架構（描述現況）

| 文件 | 內容 |
|---|---|
| [architecture/overview.md](architecture/overview.md) | Workspace（core、extension、mcp）、分層（data → compute → features）、目錄、資料流、按需原則 |
| [architecture/data-layer.md](architecture/data-layer.md) | 來源模組、驗證、限流、錯誤、測試；新增來源的步驟 |
| [architecture/mcp.md](architecture/mcp.md) | MCP server 的工具、給 LLM 的格式規則、註冊方式、新增工具的步驟 |
| [architecture/performance.md](architecture/performance.md) | 效能預算、輪詢、K 線、大型資料、量測方式 |
| [architecture/frontend.md](architecture/frontend.md) | Vue、UI 元件、樣式與設計 token |

## 決策紀錄

| ADR | 標題 | 狀態 |
|---|---|---|
| [0001](decisions/0001-extension-stack.md) | 擴充功能技術棧 | accepted（owner）＋ provisional |
| [0002](decisions/0002-typescript-6-alias.md) | TypeScript 6 別名 | provisional |
| [0003](decisions/0003-zod-mini-at-source-boundary.md) | 在來源邊界用 zod/mini 驗證 | provisional |
| [0004](decisions/0004-lightweight-charts.md) | K 線圖表用 lightweight-charts | provisional |
| [0005](decisions/0005-polling-in-pages.md) | 由 UI 頁面輪詢，背景只負責排程工作 | provisional |
| [0006](decisions/0006-multi-market-from-m1.md) | 多市場（台股、台指期、美股）從 M1 一起做 | accepted（owner）＋ provisional |
| [0007](decisions/0007-user-data-storage.md) | 使用者資料：儲存配置與本地狀態 | provisional |
| [0008](decisions/0008-state-navigation.md) | 狀態式導覽：底部區塊切換加堆疊，不用 router | provisional |
| [0009](decisions/0009-background-alerts.md) | 背景工作：每 30 秒的 tick、單次觸發的提醒、工具列 badge | provisional，部分被 0011 取代 |
| [0010](decisions/0010-detail-tabs-and-chart-panes.md) | 詳情頁改為分頁；技術圖支援多個可調整的副圖 | accepted（owner）；分頁部分 superseded by 0017 |
| [0011](decisions/0011-alerts-v2.md) | 提醒 v2：指標登錄表、提醒對象、頻率模式、一個提醒一個 item | accepted（owner）＋ provisional |
| [0012](decisions/0012-monorepo-core-and-mcp.md) | Monorepo：資料與計算拆成 `@tickside/core`，新增 MCP server | accepted（owner）＋ provisional |
| [0013](decisions/0013-core-services.md) | core 的 services 層：跨來源與計算的組合 | provisional；報價路由 superseded by 0018 |
| [0014](decisions/0014-optional-host-permissions.md) | 只有部分使用者會用到的來源，走選用 host 權限 | accepted（owner） |
| [0015](decisions/0015-trial-distribution.md) | 給同事試用：固定擴充功能 ID，提供資料備份 | accepted（owner） |
| [0016](decisions/0016-us-extended-hours.md) | 美股延長時段：多段時段、報價分開、選用的 Nasdaq 權限 | accepted（owner），部分 provisional |
| [0017](decisions/0017-detail-dual-zone-registry.md) | 詳情頁改為上下雙區，分頁依商品類型登記 | accepted（owner）＋ provisional |
| [0018](decisions/0018-taiwan-quotes-from-yahoo.md) | 台股報價改以 Yahoo 為主，MIS 降為備援 | provisional |
| [0019](decisions/0019-company-history-from-yahoo.md) | 公司歷史（營收、EPS、股利、行事曆、河流）只用 Yahoo | provisional |
| [0020](decisions/0020-holdings.md) | 庫存：交易制、一檔一個 sync item、平均成本含買進手續費 | accepted（owner）＋ provisional |

ADR 格式：狀態、背景、決策、替代方案、後果、何時重新檢討。被取代的 ADR 改狀態為 `superseded by NNNN`，不要刪除。

## 進行中的計畫（收尾時併入正式文件後刪除）

| 文件 | 內容 |
|---|---|
| [plans/alerts-v2.md](plans/alerts-v2.md) | 提醒 v2 尚未實作的分期：K 線條件、組合條件、籌碼與盤後評估 |
| [plans/core-data.md](plans/core-data.md) | 補齊 core 的基本資料（大盤、籌碼、指標）與 services 層，之後才回頭做提醒 |
| [plans/core-surfaces.md](plans/core-surfaces.md) | 高頻畫面（自選、詳情、大盤、排行）的深化與優化：使用者指示、優化項目評估、可發現性規則草案、順序 |
| [plans/deepening-2.md](plans/deepening-2.md) | 深化第二期：基本分頁、注意與處置、分價與明細、概念股的決策、批次與順序 |
| [plans/holdings.md](plans/holdings.md) | 庫存管理：使用者裁決（交易制、深度、同步）與未驗證的稅費規則 |

## 外部調查

| 文件 | 內容 |
|---|---|
| [research/data-sources.md](research/data-sources.md) | 免費資料端點目錄，含欄位與驗證紀錄 |
| [research/competitors.md](research/competitors.md) | 現有台股插件比較 |
| [research/ystock-teardown.md](research/ystock-teardown.md) | yStock v2.6.1 拆解 |
| [research/dingpan-teardown.md](research/dingpan-teardown.md) | 盯盤 v1.2.0 拆解 |
| [research/chips-frontier.md](research/chips-frontier.md) | 籌碼方向的能力邊界：免費資料能做到哪（`tickside-scout` 產出） |
| [research/tdcc-history-frontier.md](research/tdcc-history-frontier.md) | 集保股權分散表的歷史週別：來源、補抓與累積的建議、補不回來的缺口（`tickside-scout` 產出） |
| [research/core-surfaces-frontier.md](research/core-surfaces-frontier.md) | 高頻畫面（自選、詳情、大盤、類股、排行）的能力邊界：沒用到的欄位、基本分頁、盤中深度（`tickside-scout` 產出） |
| [research/market-wide-frontier.md](research/market-wide-frontier.md) | 全市場的大項成本：族群輪動、全市場廣度、成交明細累積、更細的供應鏈族群來源（`tickside-scout` 產出，2026-12-11） |
| [research/us-extended-hours-frontier.md](research/us-extended-hours-frontier.md) | 美股盤前、盤後與 23/5 夜間時段：官方時段、免費即時來源（Nasdaq、CNBC、英文 Yahoo）、對 `MARKETS` 與報價模型的影響（`tickside-scout` 產出） |
| [research/mitake-detail.md](research/mitake-detail.md) | 三竹（Android）個股、加權、台指期詳情頁的版面拆解：上下兩排分頁、放大的組合、第三層以下的收法（adb 實機） |

## 標記慣例

- **[已驗證 YYYY-MM-DD]**：實際打過端點或讀過原始碼確認。
- **[推論]**：依證據合理推得，但未直接驗證。
- **[未驗證]**：只有文件或傳聞的說法，尚未確認。
