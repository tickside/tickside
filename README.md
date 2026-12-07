# tickside

台股看盤瀏覽器擴充功能（Chrome / Edge）。

點一下工具列就能看盤，也可以常駐在側邊欄。功能比 yStock、盯盤這類輕量插件多得多（K 線、技術指標、籌碼、大盤總覽、排行、條件提醒…），但仍然是插件，不是網頁應用。

- 個人使用、免費、無伺服器
- 只使用免費公開資料：證交所、櫃買中心、期交所、集保、Yahoo 股市
- 同一份資料核心也提供一個 MCP server，讓 Claude 直接查報價、K 線、指標、排行

| 套件 | 內容 |
|---|---|
| `packages/core` | 資料來源與客觀計算（`@tickside/core`） |
| `apps/extension` | 瀏覽器擴充功能 |
| `apps/mcp` | MCP server |

## 開發

需要 Node 24（見 `mise.toml`）與 pnpm 12。

```sh
pnpm install
pnpm dev          # 開一個已載入擴充功能的 Chrome，支援 HMR
pnpm build        # 產出 .output/chrome-mv3/（可在 chrome://extensions「載入未封裝項目」）與 apps/mcp/dist/server.js
pnpm verify       # 全部套件的型別、lint、格式、測試、build、bundle 預算
```

註冊 MCP server 到 Claude Code：

```sh
pnpm --filter @tickside/mcp build
claude mcp add tickside -- node "$PWD/apps/mcp/dist/server.js"
```

完整指令與工作流程見 [AGENTS.md](AGENTS.md)。

## 文件

- [產品定位](docs/vision.md)
- [進度與下一步](docs/roadmap.md)
- [架構總覽](docs/architecture/overview.md)
- [MCP server](docs/architecture/mcp.md)
- [文件索引](docs/README.md)
