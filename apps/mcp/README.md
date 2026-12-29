# tickside-mcp

讓 Claude 等 AI 助手直接查台股、台指期（含夜盤）與美股的 MCP server：報價、K 線與技術指標、籌碼、基本面、族群排行、大盤總覽。免費，不需要帳號或 API key。

例如問：「台積電最近一個月外資的動向」、「今天哪些概念股最強」、「外資期貨淨空單在一年內算多還是少」。

*Unofficial MCP server for Taiwan stocks, TAIEX futures and US quotes, built on free public data. Tool descriptions and results are in Traditional Chinese.*

## 安裝

需要 Node 22 以上。

Claude Code：

```sh
claude mcp add tickside -- npx -y tickside-mcp
```

Claude Desktop 等其他 MCP client：

```json
{
  "mcpServers": {
    "tickside": {
      "command": "npx",
      "args": ["-y", "tickside-mcp"]
    }
  }
}
```

需要 proxy 的網路環境，要在 client 設定的 `env` 明確傳入 `HTTPS_PROXY` 與 `NODE_USE_ENV_PROXY=1`（Node 22.21 以上或 24 以上）；有些 client 不會把系統的環境變數傳給 server。公司網路使用自己的憑證時，另外傳入 `NODE_EXTRA_CA_CERTS`。

## 可以查什麼

| 類別 | 工具 |
|---|---|
| 商品與報價 | `search_instruments`、`get_quotes`、`get_market_status` |
| K 線與成交 | `get_candles`（均線、布林、KD、MACD、RSI 等；上市櫃預設還原除權息、減資與分割）、`get_volume_profile`、`get_time_and_sales` |
| 個股籌碼 | `get_stock_chips`（法人、資券、主力、集保）、`get_major_holder_history`、`get_shareholder_distribution_history` |
| 基本面 | `get_fundamentals` |
| 排行與族群 | `get_ranking`、`get_sector_constituents`、`get_group_ranking` |
| 大盤與期權籌碼 | `get_market_overview`、`get_institutional_totals`、`get_derivatives_positioning`、`get_put_call_history`、`get_options_open_interest` |

全部是唯讀，不會下單，也不連接任何券商帳戶。支援 MCP Events 的 client 另外可以訂閱到價事件 `price.reached`。

## 資料來源與隱私

server 在你的電腦上執行，直接向下列網站查詢；tickside 沒有伺服器，也不收集任何使用資料。查詢結果會交給你使用的 AI 助手，由它的服務商依其政策處理。

| 網站 | 用途 |
|---|---|
| Yahoo 奇摩股市 `tw.stock.yahoo.com` | 報價、K 線、排行、族群、個股籌碼與基本面 |
| 證交所 `www.twse.com.tw`、`openapi.twse.com.tw`、`mis.twse.com.tw` | 證券清單、休市日、大盤法人、注意與處置股、開盤前的前一日收盤、備援報價 |
| 櫃買中心 `www.tpex.org.tw` | 上櫃的同類資料 |
| 期交所 `www.taifex.com.tw`、`openapi.taifex.com.tw`、`mis.taifex.com.tw` | 期貨與選擇權的法人部位、未平倉、期貨報價 |
| 集保結算所 `opendata.tdcc.com.tw`、`www.tdcc.com.tw` | 股權分散表 |
| Nasdaq `api.nasdaq.com` | 美股盤前、盤後與夜間價格（在美股正規交易時段以外查美股時） |
| CMoney `www.cmoney.tw` | CMoney 的族群分類與指數（查這個分類時） |

## 使用前請知道

- **非官方**：與上列網站都沒有關係，也未經它們授權或背書。
- **供個人使用**：部分來源是沒有文件的網頁介面，網站條款可能限制自動化存取、商業使用與轉載。使用前請自行確認並遵守。
- **可能隨時失效**：來源改格式或拒絕存取時，相關工具會回報錯誤或註明缺少的部分；只有美股盤前盤後價格取不到時會直接省略。程式會限制自己的請求頻率，請不要大量查詢。
- **僅供參考**：資料可能延遲或有誤，不構成投資建議。

## 問題回報

[GitHub Issues](https://github.com/tickside/tickside/issues)。原始碼在 [tickside/tickside](https://github.com/tickside/tickside)，同一個專案也有 [Chrome／Edge 看盤擴充功能](https://chromewebstore.google.com/detail/bidlfgkkedlnjidghfloomndglogdgbm)。

授權：[MIT](https://github.com/tickside/tickside/blob/main/LICENSE)
