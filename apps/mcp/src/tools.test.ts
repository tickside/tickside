import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it } from 'vitest'

import { SourceError } from '@tickside/core/data/http/errors'
import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import type { MarketData } from './market-data'
import { isoInZone } from './time'
import { registerTools } from './tools'

const MONDAY_11AM = new Date('2026-12-07T11:00:00+08:00')

const quote = (id: InstrumentId, price: number, extra: Partial<Quote> = {}): Quote => ({
  id,
  name: id,
  price,
  prevClose: 100,
  open: 100,
  high: price,
  low: 100,
  volume: 1234,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: MONDAY_11AM.getTime(),
  ...extra,
})

function fakeData(overrides: Partial<MarketData> = {}): MarketData {
  return {
    quotes: async (ids) => ({
      quotes: Object.fromEntries(ids.map((id) => [id, quote(id, 110)])),
      failed: [],
    }),
    candles: async () => [],
    ranking: async () => ({ entries: [], asOf: 0 }),
    directory: async () => [
      { id: 'tse:2330', code: '2330', name: '台積電' },
      { id: 'tse:3051', code: '3051', name: '力特' },
    ],
    searchUs: async () => [],
    holidays: async () => new Set(),
    ...overrides,
  }
}

async function call(
  data: MarketData,
  name: string,
  args: Record<string, unknown>,
  now = MONDAY_11AM,
) {
  const server = new McpServer({ name: 'test', version: '0' })
  registerTools(server, data, () => now)
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const result = await client.callTool({ name, arguments: args })
  await client.close()
  const [first]: unknown[] = Array.isArray(result.content) ? result.content : []
  const text =
    typeof first === 'object' && first !== null && 'text' in first && typeof first.text === 'string'
      ? first.text
      : ''
  return { isError: result.isError === true, text, json: () => JSON.parse(text) }
}

describe('get_quotes', () => {
  it('resolves bare codes, reports unknown inputs, and states change as percent', async () => {
    const { json } = await call(fakeData(), 'get_quotes', { ids: ['3051', 'nope'] })
    const result = json()
    expect(result.unknownInputs).toEqual(['nope'])
    expect(result.quotes).toHaveLength(1)
    expect(result.quotes[0]).toMatchObject({
      id: 'tse:3051',
      changePercent: 10,
      change: 10,
      volumeUnit: '張',
      limitState: 'limit-up',
      marketStatus: '盤中',
      trading: true,
      quoteTime: '2026-12-07T11:00:00+08:00',
    })
  })

  it('labels market orders and keeps a failing source from hiding the others', async () => {
    const data = fakeData({
      quotes: async () => ({
        quotes: {
          'tse:3051': quote('tse:3051', 110, {
            bids: [
              { price: 'market', size: 1668 },
              { price: 110, size: 188 },
            ],
          }),
        },
        failed: [{ ids: ['us:NVDA'], reason: '[yahoo] timeout: no response within 10000ms' }],
      }),
    })
    const result = (await call(data, 'get_quotes', { ids: ['tse:3051', 'us:NVDA'] })).json()
    expect(result.quotes[0].orderBook.bids).toEqual([
      { price: '市價', size: 1668 },
      { price: 110, size: 188 },
    ])
    expect(result.failedSources).toEqual([
      { ids: ['us:NVDA'], reason: '[yahoo] timeout: no response within 10000ms' },
    ])
    expect(result.noQuote).toBeUndefined()
  })

  it('reads the holiday calendar for the market status', async () => {
    const data = fakeData({ holidays: async () => new Set(['2026-12-07']) })
    const result = (await call(data, 'get_quotes', { ids: ['tse:2330'] })).json()
    expect(result.quotes[0]).toMatchObject({ marketStatus: '休市', trading: false })
  })
})

// Yahoo labels intraday bars with their close time: the 11:30 bar covers 11:00–11:30.
const thirtyMinute = (closes: string[]): Candle[] =>
  closes.map((hhmm) => ({
    time: Date.parse(`2026-12-07T${hhmm}:00+08:00`) / 1000,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume: 1,
  }))

describe('get_candles', () => {
  // 30 daily bars closing at 1, 2, …, 30.
  const bars: Candle[] = Array.from({ length: 30 }, (_, i) => ({
    time: Date.parse('2026-11-01T01:00:00Z') / 1000 + i * 86_400,
    open: i + 1,
    high: i + 1,
    low: i + 1,
    close: i + 1,
    volume: 10,
  }))

  it('computes indicators over the whole history before cutting to the last bars', async () => {
    const data = fakeData({ candles: async () => bars })
    const result = (
      await call(data, 'get_candles', { id: '2330', period: 'd', limit: 2, indicators: ['ma20'] })
    ).json()
    expect(result).toMatchObject({ id: 'tse:2330', barsAvailable: 30, barsReturned: 2 })
    // Average of closes 10…29 and 11…30: warmed up even though only two bars are returned.
    expect(result.bars.map((bar: { ma20: number }) => bar.ma20)).toEqual([19.5, 20.5])
    expect(result.bars[1].time).toBe('2026-11-30')
  })

  it('reports that a finished history has no bar in progress', async () => {
    const data = fakeData({ candles: async () => bars })
    const result = (await call(data, 'get_candles', { id: 'tse:2330', limit: 1 })).json()
    expect(result.lastBarInProgress).toBe(false)
    expect(result.volumeUnit).toBe('張')
  })

  it('flags an intraday bar that closes after now, and explains the close-time label', async () => {
    const data = fakeData({ candles: async () => thirtyMinute(['10:30', '11:00', '11:30']) })
    const result = (await call(data, 'get_candles', { id: 'tse:2330', period: '30m' })).json()
    expect(result.lastBarInProgress).toBe(true)
    expect(result.bars.at(-1).time).toBe('2026-12-07T11:30:00+08:00')
    expect(result.note).toContain('結束')

    const settled = fakeData({ candles: async () => thirtyMinute(['13:00', '13:30']) })
    const afterClose = new Date('2026-12-07T13:45:00+08:00')
    const closed = (
      await call(settled, 'get_candles', { id: 'tse:2330', period: '30m' }, afterClose)
    ).json()
    expect(closed.lastBarInProgress).toBe(false)
  })

  it("treats today's daily bar as forming only while the market trades", async () => {
    const today: Candle[] = [{ ...bars[0]!, time: Date.parse('2026-12-07T09:00:00+08:00') / 1000 }]
    const data = fakeData({ candles: async () => today })
    const open = (await call(data, 'get_candles', { id: 'tse:t00' })).json()
    expect(open.lastBarInProgress).toBe(true)
    expect(open.volumeUnit).toBe('百萬元（成交值，不是成交量）')

    const holiday = fakeData({
      candles: async () => today,
      holidays: async () => new Set(['2026-12-07']),
    })
    expect((await call(holiday, 'get_candles', { id: 'tse:t00' })).json().lastBarInProgress).toBe(
      false,
    )
  })

  it('returns a readable tool error when the source fails', async () => {
    const data = fakeData({
      candles: async () => {
        throw new SourceError('http', 'yahoo', 'HTTP 503')
      },
    })
    const result = await call(data, 'get_candles', { id: 'tse:2330' })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('[yahoo] http: HTTP 503')
  })
})

describe('get_ranking', () => {
  it('marks institutional rankings as the previous session and keeps net buys', async () => {
    const data = fakeData({
      ranking: async () => ({
        asOf: Date.parse('2026-12-03T16:00:00Z'),
        entries: [
          {
            id: 'tse:2330',
            name: '台積電',
            price: 2260,
            changeRatio: -0.0237,
            change: -55,
            volume: 26667,
            turnover: null,
            amplitude: null,
            netBuy: 5000,
            limitUp: false,
            limitDown: false,
          },
        ],
      }),
    })
    const result = (await call(data, 'get_ranking', { kind: 'foreign' })).json()
    expect(result.note).toContain('前一交易日')
    expect(result.asOf).toBe('2026-12-04T00:00:00+08:00')
    expect(result.entries[0]).toMatchObject({ rank: 1, changePercent: -2.37, netBuy: 5000 })
  })
})

describe('isoInZone', () => {
  it('writes the zone offset, including US daylight saving time', () => {
    const at = Date.parse('2026-07-01T14:30:00Z')
    expect(isoInZone(at, 'America/New_York')).toBe('2026-07-01T10:30:00-04:00')
    expect(isoInZone(at, 'Asia/Taipei')).toBe('2026-07-01T22:30:00+08:00')
  })
})
