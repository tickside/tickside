# Monorepo 拆分與 MCP（進行中）

- 決策見 [ADR 0012](../decisions/0012-monorepo-core-and-mcp.md)。完成後把結論併入架構文件並刪除本檔。

## 步驟

| 步 | 內容 | 狀態 |
|---|---|---|
| 1 | 搬移：`packages/core`、`apps/extension`，行為不變，`pnpm verify` 通過，smoke 截圖不變 | 進行中 |
| 2 | `apps/mcp`：搜尋、報價、K 線加指標、排行；單元測試與一次真實 stdio 呼叫 | |
| 3 | 文件：overview、data-layer、performance、AGENTS 指令與地圖、README | |
