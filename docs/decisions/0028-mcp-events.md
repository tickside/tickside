# 0028 MCP Events：由 server 看價，到價才通知 agent

- **狀態**：accepted（owner）＋ provisional
  - 使用者裁決（2026-12-23）：讓常駐的 agent 能監控行情；用 MCP Events，做成通用規格，client 怎麼接、怎麼喚醒 agent 不在 tickside 的範圍。
  - 事件的語意、檢查間隔、cursor 內容由 agent 決定，標為 provisional。
- **日期**：2026-12-23

## 背景

- MCP 工具是一問一答。agent 要監控行情只能定時叫模型來查，多數時候沒有變化，仍要付一次模型的費用。
- [已驗證 2026-12-23，官方規格與文件] 可選的機制：
  - **Resource 訂閱**（2026-07-28 版改為 `subscriptions/listen`）：只通知某個 URI 變了，沒有參數、內容，也不能續傳。
  - **MCP Events**（[SEP-3415](https://modelcontextprotocol.io/seps/3415-events-extension)，擴充 `io.modelcontextprotocol/events`）：具名事件，有訂閱參數、內容 schema 與 cursor。SEP 已定案，擴充規格仍在 Beta。
  - **Claude Code channels**：只有 Claude Code 能用，仍是 research preview。

## 決策

### 採用 MCP Events

- SDK 從 `@modelcontextprotocol/sdk` 1.x 換成 `@modelcontextprotocol/server` 2.x，它內建 Events。
- stdio 改用 `serveStdio`，同時服務新舊協定。舊協定（2025-11-25 以前）的 client 照常使用工具，只是看不到事件。
- 提供 `events/poll` 與 `events/stream`，同一份 `check` 供兩者使用。不提供 webhook：stdio server 沒有訂閱者的身分可以驗證，也沒有需要。

### 第一個事件 `price.reached`

- 參數是 `id`、`direction`（above、below）、`price`。只接受 `venue:code`，不像工具也收單純的代號：訂閱會長期存在，不該取決於當時證券清單有沒有抓到。
- **穿越才通知**：價格先離開門檻、再回來才再通知，兩次至少間隔 10 分鐘。間隔內回到門檻的，滿 10 分鐘時仍到價就補通知。擴充功能提醒的 `rearm` 不補發（[ADR 0011](0011-alerts-v2.md)）；這裡要補，因為 agent 沒有畫面可看，之後一路續跌也不會再收到任何通知。
- **換日不重設**，也和擴充功能的提醒不同：昨天已通知、今天仍在門檻外，沒有新的事情；喚醒 agent 的成本也比桌面通知高。
- **訂閱時已到價**（或訂閱後第一次取得當日報價時已到價）：通知一次，標 `alreadyReached: true`。
- **只看當日的真實成交**：開盤前試撮、當天第一筆成交前、收盤與休市都不判斷。收盤與休市時的檢查不打上游；訂閱當下會查一次報價，用來拒絕不存在的代號：任何一個來源（含備援）有回應、但沒有這一檔，就拒絕。所有來源都失敗時分不出來，回一般錯誤（不是 `invalidParams`）：client 會知道還沒訂閱成功，SDK 的 client 會當成暫時失敗自動重試。
- **看不到資料要說出來**：來源失敗時回報錯誤，不當成沒有事件；cursor 不動，恢復後接著判斷。
- **備援報價當成看不到**：MIS 的最後成交價可能舊了十幾分鐘，時間卻是現在（data-sources §1.1），切過去再切回來會看起來像穿越。代價是 Yahoo 故障期間台股的監控中斷，client 會收到錯誤。

### 狀態放在 cursor

- cursor 記錄訂閱參數、開始時間、上次是否到價、已通知幾次、上次通知時間。server 不保存訂閱，重啟或每次輪詢都開新程序都能接續。
- `eventId` 由訂閱參數、開始時間與序號組成：同一個 cursor 重送時不變，client 可以去重；重新訂閱則不會撞號。
- cursor 讀不懂，或屬於別組參數時，重新開始並回 `truncated: true`。

### 請求量

- 交易時段每 15 秒檢查一次。同一個程序裡的所有訂閱共用報價，合併成每個間隔約一個請求。

## 替代方案

- **Resource 訂閱**：client 收到通知還要再讀一次，也沒辦法表達「跌破 2200」。
- **把擴充功能的條件引擎搬進 core 一起用**：條件豐富得多，但第一版只需要一種條件，而搬移會動到擴充功能的儲存格式。事件種類變多時再考慮（ADR 0012 已預留）。
- **在 server 保存訂閱**：stdio 程序隨 client 結束，保存了也沒有人在跑。

## 後果

- **會漏掉短暫的到價**：只看檢查當下的最近成交價，兩次檢查之間或斷線期間到價又離開的，不會通知。事件說明裡有寫明。
- 一筆事件送出後，client 如果遺失回應、帶舊 cursor 再問，而價格已經離開門檻，那筆事件不會再出現。
- SDK 的 Events API 標為 experimental，小版本就可能改。
- 每個 MCP 程序各自輪詢，多個 session 訂閱時請求量會相加（見 [mcp.md](../architecture/mcp.md)「開放問題」）。

## 何時重新檢討

- 漏掉短暫到價造成困擾：可以比較報價裡當日的高低價，不必多打請求；期貨的高低價跨日夜盤怎麼算，要先查證。
- 要第三種以上的事件，或組合條件：考慮把條件引擎搬進 core。
- Events 擴充離開 Beta，或 SDK 改 API。
