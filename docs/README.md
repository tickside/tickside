# 文件索引

每份文件的定位與維護規則見 [AGENTS.md](../AGENTS.md)「知識地圖」與「文件規則」。

## 產品與進度

| 文件 | 內容 |
|---|---|
| [vision.md](vision.md) | 產品定位、目標、非目標 |
| [roadmap.md](roadmap.md) | **目前進度、下一步、未決事項（唯一來源）** |
| [feature-gaps.md](feature-gaps.md) | 候選功能與資料可行性 |
| [distribution.md](distribution.md) | 擴充功能的發版流程、手動安裝與更新步驟；MCP 發布到 npm 的步驟 |
| [../CHANGELOG.md](../CHANGELOG.md) | 給使用者看的各版變更（1.0.0 起） |
| [store-listing.md](store-listing.md) | Chrome Web Store 上架文案、權限用途與隱私權聲明素材 |
| [../PRODUCT.md](../PRODUCT.md) | 設計用的產品脈絡與視覺方向的承諾 |
| [../DESIGN.md](../DESIGN.md) | 視覺規範與 token 目錄 |

## 架構（描述現況）

| 文件 | 內容 |
|---|---|
| [architecture/overview.md](architecture/overview.md) | Workspace（core、extension、mcp）、分層（data → compute → features）、目錄、資料流、按需原則 |
| [architecture/data-layer.md](architecture/data-layer.md) | 來源模組、驗證、限流、錯誤、測試；新增來源的步驟 |
| [architecture/mcp.md](architecture/mcp.md) | MCP server 的工具、可訂閱的事件、給 LLM 的格式規則、註冊方式、新增工具的步驟 |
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
| [0021](decisions/0021-user-data-compatibility.md) | 公開版的資料承諾：使用者資料不會因更新而不見 | accepted（owner）＋ provisional |
| [0022](decisions/0022-partial-source-failure.md) | 來源格式異常：一列讀不懂，不拖垮整份 | accepted（owner）＋ provisional |
| [0023](decisions/0023-onboarding-hints.md) | 功能引導：首次導覽加上「需要時才出現」的提示 | accepted（owner）＋ provisional |
| [0024](decisions/0024-entry-surface.md) | 工具列圖示開啟上次使用的介面 | accepted（owner）＋ provisional |
| [0025](decisions/0025-market-days-indexeddb.md) | 全市場每日收盤：存 IndexedDB，打開時才回補 | provisional，回補部分被 0030 取代 |
| [0026](decisions/0026-watchlist-changes.md) | 自選清單的「今日焦點」：只報罕見的改變，放在清單上方一行 | provisional，部分被 0027 取代 |
| [0027](decisions/0027-features-and-signals.md) | 特徵與信號：一套定義，供標籤、清單、總結、提醒與選股共用 | accepted（owner）＋ provisional |
| [0028](decisions/0028-mcp-events.md) | MCP Events：由 server 看價，到價才通知 agent | accepted（owner）＋ provisional |
| [0029](decisions/0029-post-close-store.md) | 盤後資料：存到下一筆該公布為止 | provisional |
| [0030](decisions/0030-market-history-from-yahoo.md) | 全市場歷史：第一次從 Yahoo 一次抓完，之後每天用交易所 | provisional |
| [0031](decisions/0031-chart-patterns.md) | 型態：手繪線用轉折比對，三角與通道用趨勢線 | accepted（owner）＋ provisional |
| [0032](decisions/0032-publish-mcp-to-npm.md) | MCP server 以 `tickside-mcp` 發布到 npm，core 不發布 | accepted（owner）＋ provisional |
| [0033](decisions/0033-adjusted-chart.md) | 技術頁預設還原權息，用交易所事件加歷年股利 | accepted（owner）＋ provisional |

ADR 格式：狀態、背景、決策、替代方案、後果、何時重新檢討。被取代的 ADR 改狀態為 `superseded by NNNN`，不要刪除。

## 進行中的計畫（暫存，收尾後刪除）

| 文件 | 內容 |
|---|---|
| [plans/signalization-audit.md](plans/signalization-audit.md) | 訊號化稽核：每個畫面想辨識什麼變化、哪些可以由程式代勞、建議順序（第 1 步已實作） |
| [plans/screening.md](plans/screening.md) | 選股重新規劃：獨立區塊、畫型態、補齊條件（提案，等使用者確認） |

跨 session 工作需要暫存計畫時開 `docs/plans/<主題>.md`，完成後併入正式文件並刪除。

## 外部調查

| 文件 | 內容 |
|---|---|
| [research/data-sources.md](research/data-sources.md) | 免費資料端點目錄，含欄位與驗證紀錄 |
| [research/chips-frontier.md](research/chips-frontier.md) | 籌碼方向的能力邊界：免費資料能做到哪（`tickside-scout` 產出） |
| [research/tdcc-history-frontier.md](research/tdcc-history-frontier.md) | 集保股權分散表的歷史週別：來源、補抓與累積的建議、補不回來的缺口（`tickside-scout` 產出） |
| [research/core-surfaces-frontier.md](research/core-surfaces-frontier.md) | 高頻畫面（自選、詳情、大盤、類股、排行）的能力邊界：沒用到的欄位、基本分頁、盤中深度（`tickside-scout` 產出） |
| [research/market-wide-frontier.md](research/market-wide-frontier.md) | 全市場的大項成本：族群輪動、全市場廣度、成交明細累積、更細的供應鏈族群來源（`tickside-scout` 產出，2026-12-11） |
| [research/feature-backtest.md](research/feature-backtest.md) | 特徵的歷史檢驗：每個特徵成立後的走勢、通過的門檻、全市場篩選的速度（`pnpm backtest`） |
| [research/us-extended-hours-frontier.md](research/us-extended-hours-frontier.md) | 美股盤前、盤後與 23/5 夜間時段：官方時段、免費即時來源（Nasdaq、CNBC、英文 Yahoo）、對 `MARKETS` 與報價模型的影響（`tickside-scout` 產出） |

## 標記慣例

- **[已驗證 YYYY-MM-DD]**：實際打過端點或讀過原始碼確認。
- **[推論]**：依證據合理推得，但未直接驗證。
- **[未驗證]**：只有文件或傳聞的說法，尚未確認。
