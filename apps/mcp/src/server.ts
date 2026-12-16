import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { setSkippedRowObserver } from '@tickside/core/data/http/skipped-rows'

import { liveMarketData } from './market-data'
import { registerTools } from './tools'

// stdout carries the MCP protocol: nothing else may write to it (lint bans console.log here).
const server = new McpServer(
  { name: 'tickside', version: '0.1.0' },
  {
    instructions:
      '台股、台指期、美股的免費公開行情（證交所 MIS、Yahoo 股市）。商品 id 格式 venue:code（tse:2330、otc:6488、fut:WTX&、us:AAPL），不確定時先 search_instruments。漲跌幅一律是百分比；量的單位寫在 volumeUnit；時間帶有市場時區。資料僅供參考，不是投資建議。',
  },
)
// A list row left out because it could not be read (ADR 0022): the rest of the list stands, and
// stderr says which source may have changed its format.
setSkippedRowObserver((row) =>
  console.error(
    `[tickside] skipped a row of ${row.source} ${row.list}${row.id ? ` (${row.id})` : ''}: ${row.reason}`,
  ),
)
registerTools(server, liveMarketData(), () => new Date())
await server.connect(new StdioServerTransport())
