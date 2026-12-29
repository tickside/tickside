#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'

import { setSkippedRowObserver } from '@tickside/core/data/http/skipped-rows'

import { version } from '../package.json'
import { createEvents } from './events'
import { liveMarketData } from './market-data'
import { registerTools } from './tools'

// A list row left out because it could not be read (ADR 0022): the rest of the list stands, and
// stderr says which source may have changed its format.
setSkippedRowObserver((row) =>
  console.error(
    `[tickside] skipped a row of ${row.source} ${row.list}${row.id ? ` (${row.id})` : ''}: ${row.reason}`,
  ),
)

const now = () => new Date()
const data = liveMarketData()
const events = createEvents(data, now)

// stdout carries the MCP protocol: nothing else may write to it (lint bans console.log here).
// The factory serves clients of either protocol generation; only 2026-07-28 ones see events.
serveStdio(
  () => {
    const server = new McpServer(
      { name: 'tickside', version },
      {
        instructions:
          '台股、台指期、美股的免費公開行情（Yahoo 股市、證交所、櫃買中心、期交所、集保等）。商品 id 格式 venue:code（tse:2330、otc:6488、fut:WTX&、us:AAPL），不確定時先 search_instruments。漲跌幅一律是百分比；量的單位寫在 volumeUnit；時間帶有市場時區。資料僅供參考，不是投資建議。',
        extensions: [events],
      },
    )
    registerTools(server, data, now)
    return server
  },
  { onerror: (error) => console.error(`[tickside] ${error.message}`) },
)
