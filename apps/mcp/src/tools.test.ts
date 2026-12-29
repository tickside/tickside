import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'

import { SourceError } from '@tickside/core/data/http/errors'
import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import type { MarketData } from './market-data'
import {
  etfInfoSchema,
  normalizeEtfInfo,
  normalizeRelatedEtfs,
  relatedEtfsSchema,
} from '@tickside/core/data/sources/yahoo/etf'
import { isoInZone } from './time'
import { registerTools } from './tools'
import {
  dividendsSchema,
  normalizeDividends,
  normalizeMonthlyRevenue,
  companySchema,
  normalizeCompany,
  normalizePeRiver,
  normalizeQuarterlyResults,
  peRiverSchema,
  revenuesSchema,
} from '@tickside/core/data/sources/yahoo/fundamentals'
import {
  normalizeTradeSnapshots,
  normalizeVolumeProfile,
  tradeSnapshotsSchema,
  volumeProfileSchema,
} from '@tickside/core/data/sources/yahoo/trade-detail'
import company2330 from '../../../packages/core/tests/fixtures/yahoo/fundamental-2330.json'
import etf0050 from '../../../packages/core/tests/fixtures/yahoo/etf-info-0050.json'
import times2330 from '../../../packages/core/tests/fixtures/yahoo/price-by-times-2330.json'
import heldBy2330 from '../../../packages/core/tests/fixtures/yahoo/related-etfs-2330.json'
import volumes2330 from '../../../packages/core/tests/fixtures/yahoo/price-by-volumes-2330.json'
import volumesQuarter2330 from '../../../packages/core/tests/fixtures/yahoo/price-by-volumes-quarter-2330.json'
import dividends2330 from '../../../packages/core/tests/fixtures/yahoo/dividends-2330.json'
import river2330 from '../../../packages/core/tests/fixtures/yahoo/per-river-2330.json'
import month2330 from '../../../packages/core/tests/fixtures/yahoo/revenues-month-2330.json'
import quarter2330 from '../../../packages/core/tests/fixtures/yahoo/revenues-quarter-2330.json'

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
      fallbacks: [],
    }),
    stockChips: async () => ({
      institutional: { ok: false, reason: 'none' },
      margin: { ok: false, reason: 'none' },
      holders: { ok: false, reason: 'none' },
      brokers: { ok: false, reason: 'none' },
    }),
    derivatives: async () => ({
      futures: { ok: false, reason: 'none' },
      options: { ok: false, reason: 'none' },
    }),
    optionsStructure: async () => null,
    fundamentals: async () => ({}),
    volumeProfiles: async () => ({
      day: { ok: false, reason: 'none' },
      quarter: { ok: false, reason: 'none' },
    }),
    tradeSnapshots: async () => ({ snapshots: [], total: 0, next: null }),
    sectorConstituents: async () => [],
    groupConstituents: async () => [],
    dayChanges: async () => null,
    topConcepts: async () => [],
    conceptsOf: async () => ({ concepts: [], complete: true }),
    conceptRanking: async () => ({ concepts: [], missing: [], failed: 0 }),
    cmoneyGroups: async () => ({ groups: [], date: null }),
    institutionalHistory: async () => ({ reports: [], next: null }),
    putCallHistory: async () => ({ days: [], next: null }),
    majorHolders: async () => ({ weeks: [], next: null }),
    distributionHistory: async () => ({ weeks: [], missing: [], next: null }),
    overview: async () => ({
      quotes: { quotes: {}, failed: [], fallbacks: [] },
      stats: { ok: true, value: {} },
      institutional: { ok: false, reason: 'none' },
      tpexInstitutional: { ok: false, reason: 'none' },
      futuresInstitutional: { ok: false, reason: 'none' },
      putCall: { ok: false, reason: 'none' },
      highsLows: { ok: false, reason: 'none' },
      maBreadth: { ok: false, reason: 'none' },
    }),
    candles: async () => [],
    scaleSources: async () => null,
    ranking: async () => ({ entries: [], asOf: 0, offset: 0, nextOffset: null, total: null }),
    directory: async () => [
      { id: 'tse:2330', code: '2330', name: '台積電' },
      { id: 'tse:3051', code: '3051', name: '力特' },
    ],
    directoryGaps: async () => [],
    searchUs: async () => [],
    holidays: async () => new Set(),
    tradingNotices: async () => ({
      date: '2026-12-07',
      attention: [],
      dispositions: [],
      warnings: [],
      warningLists: [],
      failed: [],
      unread: [],
    }),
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

  it('says an unknown code may only be missing from an incomplete list', async () => {
    const data = fakeData({ directoryGaps: async () => ['tpex'] })
    const quotes = (await call(data, 'get_quotes', { ids: ['3324', '3051'] })).json()
    expect(quotes.unknownInputs).toEqual(['3324'])
    expect(quotes.unknownInputsNote).toContain('上櫃')
    expect(quotes.unknownInputsNote).toContain('`otc:代號`')
    expect(quotes.unknownInputsNote).not.toContain('`tse:代號`')
    const candles = await call(data, 'get_candles', { id: '3324' })
    expect(candles.isError).toBe(true)
    expect(candles.text).toContain('不代表代號不存在')
    const search = (await call(data, 'search_instruments', { query: '3324' })).json()
    expect(search).toMatchObject({ results: [], directoryNote: expect.stringContaining('上櫃') })

    // Every code found, or a complete list: nothing to explain.
    const found = (await call(data, 'get_quotes', { ids: ['3051'] })).json()
    expect(found).not.toHaveProperty('unknownInputsNote')
    const complete = (await call(fakeData(), 'get_quotes', { ids: ['nope'] })).json()
    expect(complete).not.toHaveProperty('unknownInputsNote')
  })

  it('dates each price before the open, when some quotes are still the day before', async () => {
    const quotes = {
      // Friday's close, not cleared yet; and one already reset for Monday.
      'tse:2330': quote('tse:2330', 110, { time: Date.parse('2026-12-04T14:30:00+08:00') }),
      'otc:3324': quote('otc:3324', 0, { price: null, time: 0 }),
      // Friday's night session is Monday's trading day.
      'fut:WTX&': quote('fut:WTX&', 110, { time: Date.parse('2026-12-05T04:59:00+08:00') }),
    }
    const ask = async (at: string, fallback = false) =>
      (
        await call(
          fakeData({
            quotes: async () => ({
              quotes,
              failed: [],
              fallbacks: fallback
                ? [{ from: 'yahoo', to: 'mis', reason: 'down', ids: ['tse:2330'] }]
                : [],
            }),
          }),
          'get_quotes',
          { ids: Object.keys(quotes) },
          new Date(at),
        )
      ).json()
    const early = await ask('2026-12-07T08:25:00+08:00')
    expect(early.quotes.map((q: { priceDate: string | null }) => q.priceDate)).toEqual([
      '2026-12-04',
      null,
      '2026-12-07',
    ])
    expect(early.preOpenNote).toContain('priceDate')
    // MIS's time is its snapshot's: before the open it does not date the price.
    expect((await ask('2026-12-07T08:25:00+08:00', true)).quotes[0].priceDate).toBeNull()
    expect(await ask('2026-12-07T09:00:00+08:00')).not.toHaveProperty('preOpenNote')
    // Saturday: closed, not about to open.
    expect(await ask('2026-12-05T08:25:00+08:00')).not.toHaveProperty('preOpenNote')
  })

  it("dates the futures night on a holiday's eve to the next day that trades", async () => {
    const data = fakeData({
      holidays: async () => new Set(['2026-12-25']),
      quotes: async () => ({
        quotes: {
          'fut:WTX&': quote('fut:WTX&', 110, { time: Date.parse('2026-12-24T20:00:00+08:00') }),
        },
        failed: [],
        fallbacks: [],
      }),
    })
    const at = new Date('2026-12-24T20:01:00+08:00')
    const result = (await call(data, 'get_quotes', { ids: ['fut:WTX&'] }, at)).json()
    expect(result.quotes[0].priceDate).toBe('2026-12-28')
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
        failed: [
          {
            source: 'yahoo',
            ids: ['us:NVDA'],
            reason: '[yahoo] timeout: no response within 10000ms',
          },
        ],
        fallbacks: [],
      }),
    })
    const result = (await call(data, 'get_quotes', { ids: ['tse:3051', 'us:NVDA'] })).json()
    expect(result.quotes[0].orderBook.bids).toEqual([
      { price: '市價', size: 1668 },
      { price: 110, size: 188 },
    ])
    expect(result.failedSources).toEqual([
      { source: 'yahoo', ids: ['us:NVDA'], reason: '[yahoo] timeout: no response within 10000ms' },
    ])
    expect(result.noQuote).toBeUndefined()
  })

  it('says when quotes came from the fallback source', async () => {
    const data = fakeData({
      quotes: async () => ({
        quotes: { 'tse:t00': quote('tse:t00', 105) },
        failed: [],
        fallbacks: [
          { from: 'yahoo', to: 'mis', reason: '[yahoo] network: request failed', ids: ['tse:t00'] },
        ],
      }),
    })
    const result = (await call(data, 'get_quotes', { ids: ['tse:t00'] })).json()
    expect(result.quotes).toHaveLength(1)
    expect(result.fallbackSources).toEqual([
      expect.objectContaining({ from: 'yahoo', to: 'mis', ids: ['tse:t00'] }),
    ])
    expect(result.fallbackSources[0].note).toContain('落後')
  })

  it('flags Taiwan securities under attention or disposition, and only those', async () => {
    const asked: string[] = []
    const data = fakeData({
      tradingNotices: async () => {
        asked.push('notices')
        return {
          date: '2026-12-07',
          // Friday 12/04's announcement still counts on Monday 12/07; 12/02's does not.
          attention: [
            { id: 'tse:3051', announced: '2026-12-04', reason: '六日漲幅達 33%' },
            { id: 'tse:2330', announced: '2026-12-02', reason: '舊的' },
          ],
          dispositions: [
            {
              id: 'tse:3051',
              announced: '2026-12-07',
              from: '2026-12-08',
              to: '2026-12-14',
              measure: '第一次處置',
              reason: '連續三次',
              matchEveryMinutes: 2,
            },
          ],
          // Friday's list still counts on Monday.
          warnings: [{ id: 'tse:3051', listed: '2026-12-04', situation: '連續二次' }],
          warningLists: [
            { market: 'tse', date: '2026-12-04' },
            { market: 'otc', date: null, failed: '[tpex] http: 503' },
          ],
          failed: [],
          unread: [],
        }
      },
    })
    const result = (await call(data, 'get_quotes', { ids: ['tse:3051', 'tse:2330'] })).json()
    expect(result.quotes[0].flags).toEqual({
      attentionWarning: {
        listed: '2026-12-04',
        situation: '連續二次',
        meaning: expect.stringContaining('下一個交易日若再被公布注意，就會被處置'),
      },
      attention: [{ announced: '2026-12-04', reason: '六日漲幅達 33%' }],
      disposition: {
        status: '已公告、尚未開始',
        from: '2026-12-08',
        to: '2026-12-14',
        measure: '第一次處置',
        reason: '連續三次',
        matchEveryMinutes: 2,
      },
    })
    expect(result.quotes[1].flags).toBeUndefined()
    // Only the TPEx warning list failed, and only TSE ids were asked for.
    expect(result.attentionWarningUnavailable).toBeUndefined()
    // 11:00 on a trading day: today's announcements are still to come.
    expect(result.flagsNote).toContain('2026-12-07')

    await call(data, 'get_quotes', { ids: ['us:NVDA', 'tse:t00'] })
    expect(asked).toHaveLength(1)
  })

  it('says the warning list is missing apart from the attention and disposition flags', async () => {
    const data = fakeData({
      tradingNotices: async () => ({
        date: '2026-12-07',
        attention: [],
        dispositions: [],
        warnings: [],
        warningLists: [{ market: 'tse', date: null, failed: '[twse] http: 503' }],
        failed: [],
        unread: [],
      }),
    })
    const result = (await call(data, 'get_quotes', { ids: ['tse:3051'] })).json()
    expect(result.attentionWarningUnavailable).toEqual([
      { market: 'tse', reason: '[twse] http: 503' },
    ])
    expect(result.flagsUnavailable).toBeUndefined()
  })

  it('names the list rows it could not read, only for the ids asked or their market', async () => {
    const data = fakeData({
      tradingNotices: async () => ({
        date: '2026-12-16',
        attention: [],
        dispositions: [],
        warnings: [],
        warningLists: [],
        failed: [],
        unread: [
          {
            source: 'twse',
            list: 'announcement/punish',
            reason: 'date ?',
            id: 'tse:3051',
            market: 'tse',
          },
          {
            source: 'twse',
            list: 'announcement/punish',
            reason: 'date ?',
            id: 'tse:2330',
            market: 'tse',
          },
          { source: 'tpex', list: 'bulletin/disposal', reason: 'code ?', market: 'otc' },
        ],
      }),
    })
    const tse = (await call(data, 'get_quotes', { ids: ['tse:3051'] })).json()
    expect(tse.flagsUnread).toEqual([
      { market: 'tse', list: 'announcement/punish', id: 'tse:3051', reason: 'date ?' },
    ])
    expect(tse.flagsUnreadNote).toContain('略過')
    expect(tse.flagsUnavailable).toBeUndefined()
    const otc = (await call(data, 'get_quotes', { ids: ['otc:6488'] })).json()
    expect(otc.flagsUnread).toEqual([
      { market: 'otc', list: 'bulletin/disposal', reason: 'code ?' },
    ])
    const us = (await call(data, 'get_quotes', { ids: ['us:NVDA'] })).json()
    expect(us.flagsUnread).toBeUndefined()
  })

  it('keeps the quotes and says the flags are missing when the lists fail', async () => {
    const data = fakeData({
      tradingNotices: async () => ({
        date: '2026-12-07',
        attention: [],
        dispositions: [],
        warnings: [],
        warningLists: [],
        failed: [{ market: 'otc', reason: '[tpex] http: 503' }],
        unread: [],
      }),
    })
    const tse = (await call(data, 'get_quotes', { ids: ['tse:3051'] })).json()
    expect(tse.flagsUnavailable).toBeUndefined()
    const otc = (await call(data, 'get_quotes', { ids: ['otc:6488'] })).json()
    expect(otc.quotes).toHaveLength(1)
    expect(otc.flagsUnavailable).toEqual([{ markets: ['otc'], reason: '[tpex] http: 503' }])

    const broken = fakeData({
      tradingNotices: async () => {
        throw new Error('[twse] timeout')
      },
    })
    const result = (await call(broken, 'get_quotes', { ids: ['tse:3051'] })).json()
    expect(result.quotes).toHaveLength(1)
    expect(result.flagsUnavailable[0].reason).toBe('[twse] timeout')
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

/** Taiwan weekly bars carry the week's latest trading day. */
const week = (date: string): Candle[] => [
  {
    time: Date.parse(`${date}T00:00:00+08:00`) / 1000,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume: 1,
  },
]

const usBar = (et: string): Candle => ({
  time: Date.parse(`2026-12-07T${et}-05:00`) / 1000,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
  volume: 10,
})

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

  it('adjusts for dividends and splits before the indicators, unless asked not to', async () => {
    // 100 until it goes ex 10 on the 21st, 90 from then on; then one share becomes two.
    const flat = bars.map((bar, i) => {
      const close = i < 20 ? 100 : i < 25 ? 90 : 45
      return { ...bar, open: close, high: close, low: close, close }
    })
    const asked: boolean[] = []
    const data = fakeData({
      candles: async () => flat,
      scaleSources: async (_, long) => {
        asked.push(long)
        const cash = { amount: 10, exDate: '2026-11-21', payDate: null }
        return {
          record: null,
          changes: [{ code: '2330', date: '2026-11-26', before: 90, reference: 45 }],
          payouts: [
            {
              fiscalYear: '2026',
              period: 'FY',
              upcoming: false,
              cash: { ...cash, recoveryDays: null, recoveryExpired: false },
              stock: null,
              previousClose: null,
              cashYield: null,
            },
          ],
        }
      },
    })
    const options = { id: '2330', period: 'd', limit: 30, indicators: ['ma20'] }
    const result = (await call(data, 'get_candles', options)).json()
    expect(result.adjusted).toBe(true)
    expect(new Set(result.bars.map((bar: Candle) => bar.close))).toEqual(new Set([45]))
    expect(result.bars.at(-1).ma20).toBe(45)
    const raw = (await call(data, 'get_candles', { ...options, adjusted: false })).json()
    expect(raw.adjusted).toBe(false)
    expect(raw.bars[0].close).toBe(100)
    expect(asked).toEqual([false])
    await call(data, 'get_candles', { ...options, period: 'w' })
    expect(asked).toEqual([false, true])
  })

  it('has nothing of an ex day in a week that has not traded since', async () => {
    const data = fakeData({
      candles: async () =>
        ['2026-12-18', '2026-12-22'].map((date) => ({
          ...bars[0]!,
          open: 100,
          high: 100,
          low: 100,
          close: 100,
          time: Date.parse(`${date}T13:30:00+08:00`) / 1000,
        })),
      scaleSources: async () => ({
        record: null,
        changes: [{ code: '2330', date: '2026-12-23', before: 100, reference: 90 }],
        payouts: [],
      }),
    })
    const early = new Date('2026-12-23T08:00:00+08:00')
    const result = (await call(data, 'get_candles', { id: '2330', period: 'w' }, early)).json()
    expect(result.bars.map((one: Candle) => one.close)).toEqual([100, 100])
  })

  it('gives the candles as traded, and says so, when the dividends are not to be had', async () => {
    const data = fakeData({
      candles: async () => bars,
      scaleSources: () => Promise.reject(new Error('offline')),
    })
    const result = (await call(data, 'get_candles', { id: '2330', limit: 1 })).json()
    expect(result.adjusted).toBe(false)
    expect(result.priceNote).toContain('還原資料沒有取得')
    // Nothing to say of what has no dividends to adjust for.
    const index = (await call(data, 'get_candles', { id: 'tse:t00', limit: 1 })).json()
    expect(index).not.toHaveProperty('adjusted')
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

  it('reads US minute bars by their start: one begun before now is still forming', async () => {
    // Regression 2026-12-10: Yahoo labels US bars by their start (AAPL's first is 09:30).
    const data = fakeData({ candles: async () => [usBar('09:59:00'), usBar('10:00:00')] })
    const at = new Date('2026-12-07T10:00:30-05:00')
    const result = (await call(data, 'get_candles', { id: 'us:AAPL', period: '1m' }, at)).json()
    expect(result.lastBarInProgress).toBe(true)
    expect(result.note).toContain('開始')
    const later = new Date('2026-12-07T10:01:00-05:00')
    const done = (await call(data, 'get_candles', { id: 'us:AAPL', period: '1m' }, later)).json()
    expect(done.lastBarInProgress).toBe(false)
  })

  it("treats today's daily bar as forming only while the market trades", async () => {
    const today: Candle[] = [{ ...bars[0]!, time: Date.parse('2026-12-07T09:00:00+08:00') / 1000 }]
    const data = fakeData({ candles: async () => today })
    const open = (await call(data, 'get_candles', { id: 'tse:t00' })).json()
    expect(open.lastBarInProgress).toBe(true)
    expect(open.volumeUnit).toBe('百萬元（成交值，不是成交量）')

    const after = new Date('2026-12-07T13:31:00+08:00')
    expect(
      (await call(data, 'get_candles', { id: 'tse:t00' }, after)).json().lastBarInProgress,
    ).toBe(false)
  })

  it("counts the futures night session's bar, dated the next trading day, as forming", async () => {
    // Yahoo at 2026-12-07 15:21: the night session opened a bar dated 12/08.
    const night: Candle[] = [
      { ...bars[0]!, time: Date.parse('2026-12-07T08:45:00+08:00') / 1000 },
      { ...bars[0]!, time: Date.parse('2026-12-08T08:45:00+08:00') / 1000 },
    ]
    const data = fakeData({ candles: async () => night })
    const at = new Date('2026-12-07T15:21:00+08:00')
    const result = (await call(data, 'get_candles', { id: 'fut:WTX&' }, at)).json()
    expect(result.bars.at(-1).time).toBe('2026-12-08')
    expect(result.lastBarInProgress).toBe(true)
    // Still so between the night session's close and the day session's open.
    const morning = new Date('2026-12-08T07:00:00+08:00')
    expect(
      (await call(data, 'get_candles', { id: 'fut:WTX&' }, morning)).json().lastBarInProgress,
    ).toBe(true)
    // Between the day session's close and the night session's open nothing is forming.
    const dayOnly = fakeData({ candles: async () => night.slice(0, 1) })
    const gap = new Date('2026-12-07T14:30:00+08:00')
    expect(
      (await call(dayOnly, 'get_candles', { id: 'fut:WTX&' }, gap)).json().lastBarInProgress,
    ).toBe(false)
  })

  it("treats a weekly bar as forming only if it is this week's, not last Friday's", async () => {
    const monday = new Date('2026-12-07T10:00:00+08:00')
    const lastWeek = fakeData({ candles: async () => week('2026-12-04') })
    expect(
      (await call(lastWeek, 'get_candles', { id: 'tse:2330', period: 'w' }, monday)).json()
        .lastBarInProgress,
    ).toBe(false)
    const thisWeek = fakeData({ candles: async () => week('2026-12-07') })
    expect(
      (await call(thisWeek, 'get_candles', { id: 'tse:2330', period: 'w' }, monday)).json()
        .lastBarInProgress,
    ).toBe(true)
  })

  it('adds bias as percent and volume averages', async () => {
    const data = fakeData({ candles: async () => bars })
    const result = (
      await call(data, 'get_candles', { id: '2330', limit: 1, indicators: ['bias', 'volume_ma'] })
    ).json()
    // Last close 30 against SMA20 of 11…30 = 20.5.
    expect(result.bars[0].bias20Percent).toBeCloseTo((30 / 20.5 - 1) * 100, 2)
    expect(result.bars[0].bias60Percent).toBeNull()
    expect(result.bars[0]).toMatchObject({ volMa5: 10, volMa20: 10 })
    expect(result.indicatorParams.bias).toContain('百分比')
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

const rankEntry = (code: string, rank: number) => ({
  rank,
  id: `tse:${code}` as const,
  name: code,
  price: 10,
  changeRatio: 0.01,
  change: 0.1,
  volume: 1,
  turnover: null,
  amplitude: null,
  netBuy: null,
  limitUp: false,
  limitDown: false,
  limitUpOpened: false,
  limitDownOpened: false,
})

describe('get_ranking', () => {
  it('marks institutional rankings as the previous session and keeps net buys', async () => {
    const data = fakeData({
      ranking: async () => ({
        asOf: Date.parse('2026-12-03T16:00:00Z'),
        offset: 0,
        nextOffset: 30,
        total: 100,
        entries: [
          {
            rank: 1,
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
            limitUpOpened: false,
            limitDownOpened: false,
          },
        ],
      }),
    })
    const result = (await call(data, 'get_ranking', { kind: 'foreign' })).json()
    expect(result.note).toContain('前一交易日')
    expect(result.asOf).toBe('2026-12-04T00:00:00+08:00')
    expect(result.entries[0]).toMatchObject({ rank: 1, changePercent: -2.37, netBuy: 5000 })
  })

  it('ranks listed and OTC together and says when a limit-up has opened', async () => {
    const entry = {
      rank: 1,
      id: 'otc:6533' as const,
      name: '晶心科',
      price: 248,
      changeRatio: 0.0853,
      change: 19.5,
      volume: 1000,
      turnover: null,
      amplitude: null,
      netBuy: null,
      limitUp: false,
      limitDown: false,
      limitUpOpened: true,
      limitDownOpened: false,
    }
    const ranking = vi.fn<MarketData['ranking']>(async () => ({
      asOf: 0,
      offset: 0,
      nextOffset: 30,
      total: 258,
      entries: [entry],
    }))
    const result = (
      await call(fakeData({ ranking }), 'get_ranking', { kind: 'gainers', market: 'all' })
    ).json()
    expect(ranking).toHaveBeenCalledWith('gainers', 'all', { offset: 0, count: 30 })
    expect(result.market).toBe('上市櫃')
    expect(result.entries[0].limitState).toBe('limit-up-opened')
  })

  it("pages with the source's next offset and ranks, not the entries' positions", async () => {
    const ranking = vi.fn<MarketData['ranking']>(async () => ({
      asOf: 0,
      offset: 60,
      // One row from 60 could not be read: Yahoo's 62nd place fills the page, and the next starts
      // after it.
      nextOffset: 62,
      total: 100,
      entries: [rankEntry('2330', 62)],
    }))
    const data = fakeData({ ranking })
    const middle = (
      await call(data, 'get_ranking', { kind: 'volume', offset: 60, limit: 1 })
    ).json()
    expect(ranking).toHaveBeenLastCalledWith('volume', 'tse', { offset: 60, count: 1 })
    expect(middle).toMatchObject({ total: 100, next: 62, entries: [{ rank: 62, id: 'tse:2330' }] })

    ranking.mockResolvedValueOnce({
      asOf: 0,
      offset: 98,
      nextOffset: null,
      total: 100,
      entries: [rankEntry('1101', 99), rankEntry('1102', 100)],
    })
    const last = (await call(data, 'get_ranking', { kind: 'volume', offset: 98 })).json()
    expect(last.next).toBeNull()
    expect(last.entries.map((e: { rank: number }) => e.rank)).toEqual([99, 100])
  })
})

describe('get_stock_chips', () => {
  const chips = {
    institutional: {
      ok: true as const,
      value: {
        days: [
          {
            date: '2026-12-04',
            foreign: { buy: 13_967, sell: 20_815, net: -6848 },
            trust: { buy: 61, sell: 398, net: -337 },
            dealer: { buy: 311, sell: 945, net: -634 },
            total: { buy: 14_339, sell: 22_158, net: -7819 },
            foreignHolding: 0.6756,
          },
          // As Yahoo showed 12/07 at 16:41: the trading is out, the holding not yet.
          {
            date: '2026-12-07',
            foreign: { buy: 0, sell: 0, net: -3972 },
            trust: { buy: 0, sell: 0, net: 0 },
            dealer: { buy: 0, sell: 0, net: 0 },
            total: { buy: 0, sell: 0, net: -3972 },
            foreignHolding: null,
          },
        ],
        summary: {
          date: '2026-12-04',
          foreign: { net: -6848, streak: -2, net5: -8000, net20: -50_000 },
          trust: { net: -337, streak: -1, net5: null, net20: null },
          dealer: { net: -634, streak: -1, net5: null, net20: null },
          total: { net: -7819, streak: -2, net5: null, net20: null },
        },
      },
    },
    margin: {
      ok: true as const,
      value: {
        days: [],
        summary: {
          date: '2026-12-04',
          marginBalance: 42_323,
          marginChange5: -500,
          marginChange20: null,
          marginUsage: 0.0064,
          shortBalance: 792,
          shortChange5: 30,
          shortChange20: null,
          shortToMargin: 792 / 42_323,
          lendingBalance: 240_278,
          lendingChange5: null,
        },
      },
    },
    holders: {
      ok: true as const,
      value: {
        distribution: { date: '2026-12-04', levels: [], totalHolders: 3_343_339, totalShares: 1 },
        concentration: {
          date: '2026-12-04',
          over400Lots: { holders: 2619, ratio: 0.8692 },
          over1000Lots: { holders: 1469, ratio: 0.8417 },
          upTo10Lots: { holders: 3_292_655, ratio: 0.0633 },
          totalHolders: 3_343_339,
        },
      },
    },
    brokers: {
      ok: true as const,
      value: {
        days: [
          {
            date: '2026-12-04',
            topBuyers: [{ name: '臺銀證券', buy: 5228, sell: 35, net: 5193 }],
            topSellers: [{ name: '美林證券', buy: 118, sell: 3241, net: -3123 }],
            net: -2206,
          },
        ],
        concentration: { day1: null, day5: null, day20: null },
        volumeError: '[yahoo] http: HTTP 503',
        totalDays: 30,
        topBuyers: [{ name: '臺銀證券', net: 77_501, days: 18 }],
        topSellers: [{ name: '摩根士丹利', net: -53_269, days: 21 }],
      },
    },
  }
  const withChips = fakeData({ stockChips: async () => chips })

  it("dates the data and says today's figures are still to come during the session", async () => {
    const result = (await call(withChips, 'get_stock_chips', { id: '2330' })).json()
    expect(result.institutional.publication).toEqual({
      latestDate: '2026-12-04',
      upToDate: true,
      todayPending: '2026-12-07 的資料預計 17:30 後才有',
    })
    expect(result.institutional.foreignHoldingPercent).toBe(67.56)
    expect(result.institutional.foreignHoldingDate).toBe('2026-12-04')
    expect(result.institutional.summary.foreign).toMatchObject({ net: -6848, streak: -2 })
    expect(result.margin.summary).toMatchObject({
      marginBalance: 42_323,
      marginUsagePercent: 0.64,
      shortToMarginPercent: 1.87,
    })
    expect(result.margin.summary.shortToMargin).toBeUndefined()
    // Without the daily volumes the branches still come back, with the reason the ratio is missing.
    expect(result.brokers.concentrationPercent).toEqual({ day1: null, day5: null, day20: null })
    expect(result.brokers.concentrationUnavailable).toBe('[yahoo] http: HTTP 503')
    expect(result.brokers.branchTotals.days).toBe(30)
    expect(result.brokers.branchTotals.sellers[0]).toEqual({
      name: '摩根士丹利',
      net: -53_269,
      daysRanked: 21,
    })
    expect(result.brokers.note).toContain('不是上限也不是下限')
    expect(result.brokers.note).toContain('不是整檔股票的淨買賣')
    expect(result.holders).toMatchObject({
      date: '2026-12-04',
      over1000Lots: { holders: 1469, ratioPercent: 84.17 },
      upTo10Lots: { ratioPercent: 6.33 },
    })
  })

  it('flags data that should be out by now but is not', async () => {
    const late = new Date('2026-12-07T22:30:00+08:00')
    const result = (await call(withChips, 'get_stock_chips', { id: '2330' }, late)).json()
    expect(result.margin.publication).toEqual({
      latestDate: '2026-12-04',
      upToDate: false,
      expectedDate: '2026-12-07',
    })
  })

  it('refuses indices and non-Taiwan instruments instead of calling the source', async () => {
    const data = fakeData({
      stockChips: async () => {
        throw new Error('should not be called')
      },
    })
    const index = await call(data, 'get_stock_chips', { id: 'tse:t00' })
    expect(index.isError).toBe(true)
    expect(index.text).toContain('沒有籌碼資料')
    expect((await call(data, 'get_stock_chips', { id: 'us:AAPL' })).isError).toBe(true)
  })
})

describe('get_market_overview', () => {
  const overview = {
    quotes: {
      quotes: {
        'tse:t00': quote('tse:t00', 39_420, { prevClose: 40_963.46 }),
        'fut:WTX&': quote('fut:WTX&', 39_524, { prevClose: 40_686 }),
      },
      failed: [],
      fallbacks: [],
    },
    stats: {
      ok: true as const,
      value: {
        'tse:t00': {
          avgPrice: null,
          inside: null,
          outside: null,
          turnover: 495_802e6,
          sector: null,
          openInterest: null,
          eps: null,
          pe: null,
          marketCap: null,
          high52: null,
          low52: null,
          prevVolume: null,
          breadth: {
            up: 273,
            limitUp: 5,
            down: 1007,
            limitDown: 2,
            unchanged: 40,
            noTrade: 3,
            lockedLimitUp: 4,
            lockedLimitDown: 1,
          },
          orderFlow: {
            bidOrders: 33_025_785,
            askOrders: 32_448_271,
            bidVolume: 24_074_370,
            askVolume: 11_327_892,
            trades: 2_050_280,
            tradedVolume: 8_424_101,
          },
        },
      },
    },
    institutional: {
      ok: true as const,
      value: {
        date: '2026-12-04',
        foreign: { buy: 0, sell: 0, net: -41_218_359_239 },
        foreignDealer: { buy: 0, sell: 0, net: 0 },
        trust: { buy: 0, sell: 0, net: 7_405_251_221 },
        dealer: { buy: 0, sell: 0, net: -2_745_860_765 - 2_175_417_321 },
        dealerSelf: { buy: 0, sell: 0, net: -2_745_860_765 },
        dealerHedge: { buy: 0, sell: 0, net: -2_175_417_321 },
        total: { buy: 363_540_670_269, sell: 402_275_056_373, net: -38_734_386_104 },
      },
    },
    tpexInstitutional: {
      ok: true as const,
      value: {
        date: '2026-12-04',
        foreign: { buy: 0, sell: 0, net: -12_134_710_771 },
        foreignDealer: { buy: 0, sell: 0, net: 0 },
        trust: { buy: 0, sell: 0, net: 2_224_195_351 },
        dealer: { buy: 0, sell: 0, net: -174_584_345 - 1_006_107_088 },
        dealerSelf: { buy: 0, sell: 0, net: -174_584_345 },
        dealerHedge: { buy: 0, sell: 0, net: -1_006_107_088 },
        total: { buy: 0, sell: 0, net: -11_091_206_853 },
      },
    },
    futuresInstitutional: { ok: false as const, reason: '[taifex] http: HTTP 503' },
    putCall: {
      ok: true as const,
      value: {
        date: '2026-12-04',
        putVolume: 1,
        callVolume: 1,
        volumeRatio: 0.9904,
        putOpenInterest: 48_919,
        callOpenInterest: 84_482,
        openInterestRatio: 0.579,
      },
    },
    highsLows: {
      ok: true as const,
      value: {
        high20: 54,
        high60: 30,
        high240: 10,
        low240: 79,
        time: Date.parse('2026-12-11T12:36:00+08:00'),
      },
    },
    maBreadth: {
      ok: true as const,
      value: {
        date: '2026-12-11',
        dateConfirmed: true,
        lines: [
          { period: 5 as const, above: 381, below: 1590 },
          { period: 20 as const, above: 537, below: 1455 },
          { period: 60 as const, above: 0, below: 0 },
        ],
        time: Date.parse('2026-12-14T13:30:00+08:00'),
      },
    },
  }

  it('states amounts in 億元, ratios in percent, dates post-close data, and lists what is missing', async () => {
    const result = (
      await call(fakeData({ overview: async () => overview }), 'get_market_overview', {})
    ).json()
    const [taiex] = result.taiwan.indices
    expect(taiex).toMatchObject({ id: 'tse:t00', changePercent: -3.77, turnover: 4958.02 })
    expect(taiex.breadth).toMatchObject({ up: 273, down: 1007, lockedLimitUp: 4 })
    expect(taiex.orderFlow).toMatchObject({ bidVolume: 24_074_370, askVolume: 11_327_892 })
    expect(result.units.orderFlow).toContain('張')
    expect(result.taiwan.futures).toMatchObject({ id: 'fut:WTX&', basis: 104 })
    expect(result.postClose.institutional).toMatchObject({
      date: '2026-12-04',
      foreign: -412.18,
      trust: 74.05,
      total: -387.34,
    })
    expect(result.postClose.tpexInstitutional).toMatchObject({ foreign: -121.35, total: -110.91 })
    expect(result.postClose.institutional).toMatchObject({ dealer: -49.21, dealerSelf: -27.46 })
    expect(result.postClose.putCall).toMatchObject({ openInterestRatioPercent: 57.9 })
    expect(result.postClose.futuresInstitutional).toBeNull()
    expect(result.unavailable).toEqual([
      { part: 'futuresInstitutional', reason: '[taifex] http: HTTP 503' },
    ])
    expect(result.units.amounts).toContain('億元')
    expect(result.taiwan.highsLows).toMatchObject({
      newHigh20Days: 54,
      newLow240Days: 79,
      asOf: '2026-12-11T12:36:00+08:00',
    })
    expect(result.postClose.maBreadth.date).toBe('2026-12-11')
    expect(result.postClose.maBreadth.lines).toEqual([
      { movingAverageDays: 5, above: 381, below: 1590, abovePercent: 19.33 },
      { movingAverageDays: 20, above: 537, below: 1455, abovePercent: 26.96 },
      // An empty answer has no share rather than a 0% that reads as "every stock below".
      { movingAverageDays: 60, above: 0, below: 0, abovePercent: null },
    ])
  })

  it.each([
    // [asked at, result of, stale]
    ['2026-12-11T12:40:00+08:00', '2026-12-11T12:36:00+08:00', false],
    ['2026-12-11T20:00:00+08:00', '2026-12-11T14:30:00+08:00', false],
    // The case reported (#9): before the open, yesterday's result from the middle of the session.
    ['2026-12-11T08:25:00+08:00', '2026-12-10T11:41:00+08:00', true],
    ['2026-12-11T08:25:00+08:00', '2026-12-10T14:30:00+08:00', false],
    // Trading again, and still yesterday's final result.
    ['2026-12-11T09:05:00+08:00', '2026-12-10T14:30:00+08:00', true],
    // The weekend looks back at Friday.
    ['2026-12-13T10:00:00+08:00', '2026-12-11T14:30:00+08:00', false],
    ['2026-12-13T10:00:00+08:00', '2026-12-10T14:30:00+08:00', true],
    // A holiday looks back at its eve.
    ['2026-12-25T10:00:00+08:00', '2026-12-24T14:30:00+08:00', false],
  ])('at %s, new highs counted at %s: stale %s', async (at, time, stale) => {
    const data = fakeData({
      holidays: async () => new Set(['2026-12-25']),
      overview: async () => ({
        ...overview,
        highsLows: {
          ok: true,
          value: { ...overview.highsLows.value, time: Date.parse(time) },
        },
      }),
    })
    const { highsLows } = (await call(data, 'get_market_overview', {}, new Date(at))).json().taiwan
    expect(highsLows).toMatchObject({ asOf: time, tradingDate: time.slice(0, 10) })
    expect(highsLows.stale === true).toBe(stale)
    expect('staleReason' in highsLows).toBe(stale)
  })

  it('does not call new highs stale without the holiday calendar', async () => {
    const time = '2026-12-24T14:30:00+08:00'
    const data = fakeData({
      overview: async () => ({
        ...overview,
        highsLows: { ok: true, value: { ...overview.highsLows.value, time: Date.parse(time) } },
      }),
    })
    // A holiday, which an empty calendar takes for a trading day.
    const at = new Date('2026-12-25T10:00:00+08:00')
    const { highsLows } = (await call(data, 'get_market_overview', {}, at)).json().taiwan
    expect(highsLows).toMatchObject({ tradingDate: '2026-12-24' })
    expect(highsLows).not.toHaveProperty('stale')
  })

  /** The calendar `get_market_overview` hands the overview, sorted; `undefined` for none. */
  async function given(byYear: Record<number, string[]>) {
    const seen: { calls: number; calendar?: ReadonlySet<string> } = { calls: 0 }
    await call(
      fakeData({
        holidays: async (venue, year) => new Set(venue === 'tse' ? (byYear[year] ?? []) : []),
        overview: async (calendar) => {
          seen.calls += 1
          seen.calendar = calendar
          return overview
        },
      }),
      'get_market_overview',
      {},
    )
    expect(seen.calls).toBe(1)
    return seen.calendar && [...seen.calendar].toSorted((a, b) => a.localeCompare(b))
  }

  async function view(dateConfirmed: boolean) {
    const result = await call(
      fakeData({
        overview: async () => ({
          ...overview,
          maBreadth: { ok: true, value: { ...overview.maBreadth.value, dateConfirmed } },
        }),
      }),
      'get_market_overview',
      {},
    )
    return result.json().postClose.maBreadth
  }

  it('dates the moving-average counts with last and this year’s Taiwan holidays, or none if TWSE failed', async () => {
    // The fake clock is in 2026.
    expect(await given({ 2025: ['2025-12-25'], 2026: ['2026-12-25'] })).toEqual([
      '2025-12-25',
      '2026-12-25',
    ])
    // An empty calendar is TWSE failing, not a year without closures.
    expect(await given({ 2025: ['2025-12-25'] })).toBeUndefined()
  })

  it('says when the date of the moving-average counts is only inferred', async () => {
    expect((await view(true)).dateNote).toBeUndefined()
    expect((await view(false)).dateNote).toContain('推定')
  })
})

const futuresGroup = (openNet: number) => ({
  openNet,
  openNetValue: openNet * 8_000_000,
  tradedNet: 0,
  openNetChange1: 6608,
  openNetChange5: null,
  openNetChange20: null,
  changeStreak: 1,
  percentile: 0.12,
})

describe('get_derivatives_positioning', () => {
  it('labels the contract, keeps lots, converts values to 億元 and passes the request through', async () => {
    const asked: unknown[] = []
    const data = fakeData({
      derivatives: async (contract, days) => {
        asked.push([contract, days])
        return {
          futures: {
            ok: true,
            value: {
              days: [],
              summary: {
                date: '2026-12-07',
                contract: '小型臺指',
                historyFrom: '2025-12-08',
                historyDays: 245,
                foreign: futuresGroup(-96_978),
                trust: futuresGroup(97_036),
                dealer: futuresGroup(-1920),
              },
            },
          },
          options: {
            ok: true,
            value: {
              days: [],
              latest: {
                date: '2026-12-07',
                foreign: {
                  callOpenNet: 13_390,
                  putOpenNet: -5000,
                  callOpenNetValue: 1_311_202_000,
                  putOpenNetValue: -200_000_000,
                  bullishValue: 1_511_202_000,
                },
                trust: {
                  callOpenNet: 0,
                  putOpenNet: 0,
                  callOpenNetValue: 0,
                  putOpenNetValue: 0,
                  bullishValue: 0,
                },
                dealer: {
                  callOpenNet: 0,
                  putOpenNet: 0,
                  callOpenNetValue: 0,
                  putOpenNetValue: 0,
                  bullishValue: 0,
                },
              },
            },
          },
        }
      },
    })
    const result = (
      await call(data, 'get_derivatives_positioning', { contract: 'MXF', days: 5 })
    ).json()
    expect(asked).toEqual([['MXF', 5]])
    expect(result.contract).toBe('小型臺指（小台）')
    expect(result.futures.foreign).toMatchObject({ openNet: -96_978, percentile: 0.12 })
    expect(result.futures.foreign.openNetValue億元).toBe(-7758.24)
    expect(result.options.foreign.bullishValue億元).toBe(15.11)
    expect(result.unavailable).toBeUndefined()
  })
})

describe('get_options_open_interest', () => {
  it('names the expiry kind, gives the ratio in percent, and errors when TAIFEX has nothing', async () => {
    const data = fakeData({
      optionsStructure: async () => ({
        date: '2026-12-04',
        expiries: [
          {
            expiry: '202612W2',
            expiryDate: '2026-12-09',
            callOpenInterest: 27_988,
            putOpenInterest: 8333,
            putCallRatio: 0.297741,
            maxPain: 40_600,
            callWalls: [{ strike: 40_800, openInterest: 6061 }],
            putWalls: [],
          },
          {
            expiry: '202612',
            expiryDate: '2026-12-16',
            callOpenInterest: 35_584,
            putOpenInterest: 32_670,
            putCallRatio: 0.918109,
            maxPain: 42_000,
            callWalls: [],
            putWalls: [],
          },
        ],
      }),
    })
    const result = (await call(data, 'get_options_open_interest', {})).json()
    expect(result.expiries.map((e: { kind: string }) => e.kind)).toEqual([
      '週選（週三到期）',
      '月選',
    ])
    expect(result.expiries[0]).toMatchObject({ maxPain: 40_600, putCallRatioPercent: 29.77 })
    expect(result.note).toContain('排除')
    const none = await call(fakeData({}), 'get_options_open_interest', { date: '2026-12-05' })
    expect(none.isError).toBe(true)
    expect((await call(fakeData({}), 'get_options_open_interest', { date: '12/04' })).isError).toBe(
      true,
    )
  })
})

const flow = (net: number) => ({ buy: 0, sell: 0, net })

const flows = (foreign: number, dealer: number, split: boolean) => ({
  foreign: flow(foreign),
  foreignDealer: split ? flow(0) : null,
  trust: flow(0),
  dealer: flow(dealer),
  dealerSelf: split ? flow(dealer) : null,
  dealerHedge: split ? flow(0) : null,
  total: flow(foreign + dealer),
})

describe('get_institutional_totals', () => {
  it('maps the market, dates weeks by span, sums the page and leaves out rows a report lacks', async () => {
    const asked: unknown[] = []
    const data = fakeData({
      institutionalHistory: async (market, period, latest, count) => {
        asked.push([market, period, latest, count])
        return {
          reports: [
            { period: 'w', from: '2015-01-05', to: '2015-01-09', ...flows(10e8, -2e8, false) },
            { period: 'w', from: '2014-12-29', to: '2015-01-02', ...flows(5e8, 1e8, true) },
          ],
          next: '2014-12-22',
        }
      },
    })
    const result = (
      await call(data, 'get_institutional_totals', {
        market: 'otc',
        period: 'w',
        count: 2,
        latest: '2015-01-09',
      })
    ).json()
    expect(asked).toEqual([['tpex', 'w', '2015-01-09', 2]])
    expect(result.market).toBe('上櫃（櫃買中心）')
    expect(result.rows[0]).toEqual({
      from: '2015-01-05',
      to: '2015-01-09',
      foreign: 10,
      trust: 0,
      dealer: -2,
      total: 8,
    })
    expect(result.rows[1]).toMatchObject({ dealerSelf: 1, foreignDealerWithinDealer: 0 })
    expect(result.sum).toEqual({ foreign: 15, trust: 0, dealer: -1, total: 14 })
    expect(result.next).toBe('2014-12-22')
    expect(result.note).toContain('2018-01-15')
  })
})

describe('get_put_call_history', () => {
  it('gives the ratios in percent and passes the paging cursor through', async () => {
    const data = fakeData({
      putCallHistory: async (to, days) => ({
        days: [
          {
            date: to ?? '',
            putVolume: 1,
            callVolume: 1,
            volumeRatio: 0.9904,
            putOpenInterest: 48_919,
            callOpenInterest: 84_482,
            openInterestRatio: 0.579,
          },
        ],
        next: days === 30 ? '2026-11-04' : null,
      }),
    })
    const result = (await call(data, 'get_put_call_history', { to: '2026-12-04' })).json()
    expect(result.days[0]).toMatchObject({
      date: '2026-12-04',
      openInterestRatioPercent: 57.9,
      volumeRatioPercent: 99.04,
    })
    expect(result.next).toBe('2026-11-04')
  })
})

describe('shareholder history tools', () => {
  it('gives major holders in percent and keeps a skipped week as null', async () => {
    const asked: unknown[] = []
    const data = fakeData({
      majorHolders: async (id, to) => {
        asked.push([id, to])
        return {
          weeks: [
            {
              date: '2026-12-04',
              majorHolders: 1469,
              majorRatio: 0.8417,
              foreignRatio: 0.6756,
              directorRatio: 0.065,
            },
            {
              date: '2026-07-09',
              majorHolders: null,
              majorRatio: null,
              foreignRatio: 0.7,
              directorRatio: null,
            },
          ],
          next: '2024-12-07',
        }
      },
    })
    const result = (await call(data, 'get_major_holder_history', { id: 'tse:2330' })).json()
    expect(asked).toEqual([['tse:2330', undefined]])
    expect(result.weeks[0]).toEqual({
      date: '2026-12-04',
      majorHolders: 1469,
      majorPercent: 84.17,
      foreignPercent: 67.56,
      directorPercent: 6.5,
    })
    expect(result.weeks[1]).toMatchObject({ majorHolders: null, majorPercent: null })
    expect(result.next).toBe('2024-12-07')
  })

  it('passes count and latest to the TDCC history and lists the missing weeks', async () => {
    const asked: unknown[] = []
    const data = fakeData({
      distributionHistory: async (id, latest, count) => {
        asked.push([id, latest, count])
        return {
          weeks: [
            {
              date: '2025-12-25',
              levels: [{ level: 15, holders: 1500, shares: 2e10, ratio: 0.86 }],
              totalHolders: 3e6,
              totalShares: 2.5e10,
            },
          ],
          missing: ['2025-12-15'],
          next: null,
        }
      },
    })
    const result = (
      await call(data, 'get_shareholder_distribution_history', {
        id: 'tse:2330',
        count: 2,
        latest: '2025-12-28',
      })
    ).json()
    expect(asked).toEqual([['tse:2330', '2025-12-28', 2]])
    expect(result.weeks[0].levels[0]).toEqual({
      level: 15,
      holders: 1500,
      shares: 2e10,
      percent: 86,
    })
    expect(result.missingWeeks).toEqual(['2025-12-15'])
    expect(result.next).toBeNull()
  })

  it('refuses an index', async () => {
    const result = await call(fakeData({}), 'get_major_holder_history', { id: 'tse:t00' })
    expect(result.isError).toBe(true)
  })
})

describe('isoInZone', () => {
  it('writes the zone offset, including US daylight saving time', () => {
    const at = Date.parse('2026-07-01T14:30:00Z')
    expect(isoInZone(at, 'America/New_York')).toBe('2026-07-01T10:30:00-04:00')
    expect(isoInZone(at, 'Asia/Taipei')).toBe('2026-07-01T22:30:00+08:00')
  })
})

describe('get_fundamentals', () => {
  const fundamentals = vi.fn<MarketData['fundamentals']>(async () => ({
    revenue: {
      ok: true,
      value: normalizeMonthlyRevenue(revenuesSchema.parse(month2330).data.result.revenues),
    },
    earnings: {
      ok: true,
      value: normalizeQuarterlyResults(revenuesSchema.parse(quarter2330).data.result.revenues),
    },
    dividends: {
      ok: true,
      value: normalizeDividends(dividendsSchema.parse(dividends2330), '2026-12-10'),
    },
    peRiver: { ok: true, value: normalizePeRiver(peRiverSchema.parse(river2330)) },
    calendar: { ok: false, reason: '[yahoo] http: HTTP 503' },
  }))

  it('gives revenue in 億元 and changes in percent, within the asked limits', async () => {
    const result = (
      await call(fakeData({ fundamentals }), 'get_fundamentals', {
        id: '2330',
        months: 3,
        payouts: 2,
      })
    ).json()
    expect(fundamentals).toHaveBeenCalledWith('tse:2330', expect.arrayContaining(['revenue']))
    expect(result.monthlyRevenue).toHaveLength(3)
    // 586,890,319,000 元, +59.71 % (TWSE t187ap05_L agrees).
    expect(result.monthlyRevenue[0]).toMatchObject({
      month: '2026-10',
      revenue億元: 5868.9,
      yoyPercent: 59.71,
    })
    expect(result.quarterly[0]).toMatchObject({
      quarter: '2026-Q3',
      eps: 29.43,
      epsYoyPercent: 68.75,
      revenue億元: 14942.43,
    })
    expect(result.asOf).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
    expect(result.dividends.payouts).toHaveLength(2)
    // Announced for 2027-03-11: flagged, without a close or a yield yet.
    expect(result.dividends.payouts[0]).toMatchObject({
      upcoming: true,
      previousClose: null,
      cashYieldPercent: null,
    })
    expect(result.dividends.byPayYear[0]).toMatchObject({
      year: '2027',
      cash: 16,
      cashYieldPercent: 0.75,
    })
    expect(result.peRiver.months).toHaveLength(12)
    expect(result.peRiver.months.at(-1).bands).toHaveLength(6)
    expect(result.unavailable).toEqual([{ part: 'calendar', reason: '[yahoo] http: HTTP 503' }])
  })

  it("gives a company's data with its share count and capital in 億元", async () => {
    const result = (
      await call(
        fakeData({
          fundamentals: async () => ({
            company: { ok: true, value: normalizeCompany(companySchema.parse(company2330)) },
          }),
        }),
        'get_fundamentals',
        { id: '2330', parts: ['company'] },
      )
    ).json()
    expect(result.company).toMatchObject({
      chairman: '魏哲家',
      shares: 25_932_364_970,
      capital億元: 2593.24,
      directorsHoldingPercent: 6.5,
      updated: '2026-12-11T08:02:38+08:00',
    })
    expect(result.company).not.toHaveProperty('capital')
  })

  it("gives an ETF's card with dated holdings, and a stock's holders within the limit", async () => {
    const card = (
      await call(
        fakeData({
          fundamentals: async () => ({
            etf: { ok: true, value: normalizeEtfInfo(etfInfoSchema.parse(etf0050)) },
          }),
        }),
        'get_fundamentals',
        { id: 'tse:0050', parts: ['etf'] },
      )
    ).json()
    expect(card.etf).toMatchObject({
      benchmark: '臺灣50指數',
      managementFeePercent: 0.32,
      totalAssets億元: 24245.7,
      topHoldings: { date: '2026-10-01' },
    })
    expect(card.etf.topHoldings.items[0]).toEqual({
      id: 'tse:2330',
      name: '台積電',
      weightPercent: 57.57,
    })
    expect(card.etf.returns.periods.find((p: { period: string }) => p.period === '5y')).toEqual({
      period: '5y',
      annualized: true,
      pricePercent: 24.26,
      navPercent: 22.04,
    })

    const holders = (
      await call(
        fakeData({
          fundamentals: async () => ({
            etfHolders: {
              ok: true,
              value: normalizeRelatedEtfs(relatedEtfsSchema.parse(heldBy2330)),
            },
          }),
        }),
        'get_fundamentals',
        { id: '2330', parts: ['etfHolders'], payouts: 3 },
      )
    ).json()
    expect(holders.etfHolders.count).toBe(70)
    expect(holders.etfHolders.top).toHaveLength(3)
    expect(holders.etfHolders.top[0]).toMatchObject({ etf: 'tse:0052', weightPercent: 64.85 })
  })

  it('refuses an index, which has no company history', async () => {
    const result = await call(fakeData({ fundamentals }), 'get_fundamentals', { id: 'tse:t00' })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('基本面資料')
  })
})

const quotes2330: MarketData['quotes'] = async () => ({
  quotes: { 'tse:2330': quote('tse:2330', 2005, { prevClose: 2110 }) },
  failed: [],
  fallbacks: [],
})

describe('get_volume_profile', () => {
  const FRIDAY_1032 = new Date('2026-12-11T10:32:50+08:00')
  const volumeProfiles = vi.fn<MarketData['volumeProfiles']>(async () => ({
    day: { ok: true, value: normalizeVolumeProfile(volumeProfileSchema.parse(volumes2330), 'day') },
    quarter: {
      ok: true,
      value: normalizeVolumeProfile(volumeProfileSchema.parse(volumesQuarter2330), 'quarter'),
    },
  }))
  it('places today and the quarter around the price, in lots and percent', async () => {
    const result = (
      await call(
        fakeData({ volumeProfiles, quotes: quotes2330 }),
        'get_volume_profile',
        { id: '2330' },
        FRIDAY_1032,
      )
    ).json()
    expect(volumeProfiles).toHaveBeenCalledWith('tse:2330')
    expect(result).toMatchObject({ price: 2005, volumeUnit: '張', trading: true })
    expect(result.day.date).toBe('2026-12-11')
    expect(result.day.totalVolume).toBe(16_371)
    expect(result.day.peak).toEqual({ price: 2010, volume: 5975, sharePercent: 36.5 })
    // 141 + 1,848 + 2,293 + 2,068 + 5,975 above 2,005; 2,953 at it; 1,093 below.
    expect(result.day.relativeToPrice).toMatchObject({
      aboveVolume: 12_325,
      atVolume: 2953,
      belowVolume: 1093,
    })
    expect(result.day.bins[0]).toEqual({ price: 2030, volume: 141, sharePercent: 0.86 })
    expect(result.day).not.toHaveProperty('support')
    expect(result.quarter).toMatchObject({ support: 1990, resistance: 2150 })
    expect(result.quarter.bins[0]).toMatchObject({ priceFrom: 2530, priceTo: 2590 })
    expect(result.quarter.relativeToPrice.atVolume).toBe(155_934)
  })

  it('keeps the profile when the quote fails, and reports a failed part', async () => {
    const result = (
      await call(
        fakeData({
          volumeProfiles: async () => ({
            ...(await volumeProfiles('tse:2330')),
            quarter: { ok: false, reason: '[yahoo] http: HTTP 503' },
          }),
          quotes: async () => {
            throw new SourceError('network', 'yahoo', 'down')
          },
        }),
        'get_volume_profile',
        { id: '2330' },
        FRIDAY_1032,
      )
    ).json()
    expect(result.price).toBeNull()
    expect(result.day.bins).toHaveLength(7)
    expect(result.day).not.toHaveProperty('relativeToPrice')
    expect(result).not.toHaveProperty('quarter')
    expect(result.unavailable).toEqual([{ part: 'quarter', reason: '[yahoo] http: HTTP 503' }])
  })

  it('is an error when both parts fail, and refuses futures', async () => {
    const both = await call(
      fakeData({
        volumeProfiles: async () => ({
          day: { ok: false, reason: 'day down' },
          quarter: { ok: false, reason: 'quarter down' },
        }),
      }),
      'get_volume_profile',
      { id: '2330' },
    )
    expect(both.isError).toBe(true)
    expect(both.text).toContain('day down')
    expect(both.text).toContain('quarter down')
    const futures = await call(fakeData({ volumeProfiles }), 'get_volume_profile', {
      id: 'fut:WTX&',
    })
    expect(futures.isError).toBe(true)
    expect(futures.text).toContain('分價資料')
  })
})

describe('get_time_and_sales', () => {
  const page = normalizeTradeSnapshots(tradeSnapshotsSchema.parse(times2330))
  const tradeSnapshots = vi.fn<MarketData['tradeSnapshots']>(async (_id, count) => ({
    snapshots: page.snapshots.slice(0, count),
    total: page.total,
    next: 30,
  }))

  it('lists 5-second rows in Taipei time with a summary of the window', async () => {
    const result = (
      await call(fakeData({ tradeSnapshots }), 'get_time_and_sales', { id: '2330', count: 30 })
    ).json()
    expect(tradeSnapshots).toHaveBeenCalledWith('tse:2330', 30, 0)
    expect(result.snapshots).toHaveLength(30)
    expect(result.snapshots[0]).toEqual({
      time: '2026-12-11T10:32:45+08:00',
      price: 2000,
      change: -110,
      volume: 1,
    })
    expect(result.window).toEqual({
      from: '2026-12-11T10:30:10+08:00',
      to: '2026-12-11T10:32:45+08:00',
      volume: 116,
      rowPriceHigh: 2005,
      rowPriceLow: 2000,
      largest: { time: '2026-12-11T10:31:00+08:00', price: 2005, volume: 11 },
    })
    expect(result).toMatchObject({ volumeUnit: '張', next: 30, offset: 0 })
    expect(result.note).toContain('不是逐筆')
  })

  it('passes the offset through and refuses an index', async () => {
    await call(fakeData({ tradeSnapshots }), 'get_time_and_sales', { id: '2330', offset: 60 })
    expect(tradeSnapshots).toHaveBeenLastCalledWith('tse:2330', 60, 60)
    const index = await call(fakeData({ tradeSnapshots }), 'get_time_and_sales', { id: 'tse:t00' })
    expect(index.isError).toBe(true)
  })
})

const closes = (rows: [string, number, number | null][]) =>
  new Map(rows.map(([code, close, change]) => [code, { close, change, volume: 2_500_000 }]))

describe('get_sector_constituents before the open', () => {
  const PRE_OPEN = new Date('2026-12-07T08:36:00+08:00')
  const cleared = (id: InstrumentId) => quote(id, 0, { price: null, volume: null, time: 0 })
  const members = [
    // Not cleared yet: Friday's own quote, +10%.
    quote('tse:2330', 110, { time: Date.parse('2026-12-04T13:30:00+08:00') }),
    cleared('tse:3443'),
    cleared('otc:3374'),
    cleared('otc:6488'),
  ]
  const dayChanges = vi.fn<MarketData['dayChanges']>(async (venue) =>
    venue === 'tse'
      ? closes([
          ['2330', 1, 1],
          ['3443', 95, -5],
        ])
      : closes([
          ['3374', 102, 2],
          ['6488', 50, null],
        ]),
  )
  const ask = (overrides: Partial<MarketData>, at = PRE_OPEN) =>
    call(
      fakeData({ groupConstituents: async () => members, dayChanges, ...overrides }),
      'get_sector_constituents',
      { kind: 'concept', name: 'AI人工智慧' },
      at,
    )

  it("shows the previous trading day's changes, and which day they are of", async () => {
    dayChanges.mockClear()
    const result = (await ask({})).json()
    expect(dayChanges.mock.calls.toSorted(([a], [b]) => a.localeCompare(b))).toEqual([
      ['otc', '2026-12-04'],
      ['tse', '2026-12-04'],
    ])
    expect(result.tradingDate).toBe('2026-12-04')
    expect(
      result.members.map((m: { id: string; changePercent: number | null }) => [
        m.id,
        m.changePercent,
      ]),
    ).toEqual([
      ['tse:2330', 10],
      ['otc:3374', 2],
      ['tse:3443', -5],
      ['otc:6488', null],
    ])
    expect(result.members[2]).toMatchObject({ price: 95, volume: 2500 })
    // The ex-dividend member is left out and named, never counted as flat.
    expect(result.breadth).toMatchObject({ traded: 3, up: 2, down: 1, flat: 0 })
    expect(result.notCompared).toEqual(['otc:6488'])
    // Not known for the filled ones: null, not a count of zero.
    expect(result.breadth.limitUp).toBeNull()
  })

  it('keeps the other market when one closing table fails, and says so', async () => {
    const result = (
      await ask({
        dayChanges: async (venue, date) => {
          if (venue === 'otc') throw new Error('tpex down')
          return dayChanges(venue, date)
        },
      })
    ).json()
    expect(result.breadth).toMatchObject({ traded: 2, up: 1, down: 1 })
    expect(result.previousSessionUnavailable).toEqual([{ market: 'otc', reason: 'tpex down' }])
  })

  it('goes back past a closure no calendar has, and dates the figures by the day found', async () => {
    const result = (
      await ask({
        dayChanges: async (venue, date) =>
          date === '2026-12-04' ? null : date === '2026-12-03' ? dayChanges(venue, date) : null,
      })
    ).json()
    expect(result.tradingDate).toBe('2026-12-03')
    expect(result.breadth.traded).toBe(3)
    expect(result).not.toHaveProperty('previousSessionUnavailable')
  })

  it('dates members not cleared yet by their own trades when there are no closes', async () => {
    const eve = quote('tse:2330', 110, { time: Date.parse('2026-12-03T13:30:00+08:00') })
    const result = (
      await ask({
        groupConstituents: async () => [eve, cleared('tse:3443')],
        dayChanges: async () => null,
      })
    ).json()
    expect(result.tradingDate).toBe('2026-12-03')
    expect(result.previousSessionUnavailable).toMatchObject([{ market: 'tse' }])
  })

  it('asks for no closing table once the market is open', async () => {
    dayChanges.mockClear()
    const result = (await ask({}, new Date('2026-12-07T09:00:30+08:00'))).json()
    expect(dayChanges).not.toHaveBeenCalled()
    expect(result.breadth.traded).toBe(1)
  })
})

describe('get_sector_constituents', () => {
  const members = [
    quote('tse:2330', 95.5, { prevClose: 100 }),
    quote('otc:3374', 90, { prevClose: 100, limitDown: 90 }),
    quote('tse:3443', 101, { prevClose: 100 }),
    quote('tse:6789', 100, { prevClose: 100 }),
  ]

  it('looks a group up by label and name, sorts members by change and sums the breadth', async () => {
    const groupConstituents = vi.fn<MarketData['groupConstituents']>(async () => members)
    const result = (
      await call(fakeData({ groupConstituents }), 'get_sector_constituents', {
        kind: 'conglomerate',
        name: '台積電',
        limit: 3,
      })
    ).json()
    expect(groupConstituents).toHaveBeenCalledWith({ kind: 'conglomerate', name: '台積電' })
    expect(result.members.map((m: { id: string }) => m.id)).toEqual([
      'tse:3443',
      'tse:6789',
      'tse:2330',
    ])
    expect(result.members[0]).toMatchObject({ changePercent: 1, volume: 1234 })
    expect(result.omitted).toBe(1)
    // Breadth covers all four, not only the three listed.
    expect(result.breadth).toEqual({
      traded: 4,
      up: 1,
      down: 2,
      flat: 1,
      limitUp: 0,
      limitDown: 1,
      meanChangePercent: -3.38,
      medianChangePercent: -2.25,
    })
  })

  it('prefers the listed sector of a shared name and says the OTC one exists', async () => {
    const sectorConstituents = vi.fn<MarketData['sectorConstituents']>(async () => members)
    const tse = (
      await call(fakeData({ sectorConstituents }), 'get_sector_constituents', { name: '半導體' })
    ).json()
    expect(sectorConstituents).toHaveBeenLastCalledWith(expect.objectContaining({ id: '40' }))
    expect(tse.note).toContain('market: otc')
    await call(fakeData({ sectorConstituents }), 'get_sector_constituents', {
      name: '半導體',
      market: 'otc',
    })
    expect(sectorConstituents).toHaveBeenLastCalledWith(expect.objectContaining({ id: '153' }))
  })

  it('lists the names without a name, with the top concepts', async () => {
    const result = (
      await call(
        fakeData({
          topConcepts: async () => [
            {
              group: { kind: 'concept', name: '雙十一' },
              changeRatio: -0.0106,
              monthChangeRatio: null,
            },
          ],
        }),
        'get_sector_constituents',
        { kind: 'concept' },
      )
    ).json()
    expect(result.count).toBe(101)
    expect(result.groups).toContain('AI人工智慧')
    expect(result.topConcepts).toEqual([{ name: '雙十一', changePercent: -1.06 }])
  })

  it('says which kind has a name asked under the default kind', async () => {
    const result = await call(fakeData(), 'get_sector_constituents', { name: 'AI人工智慧' })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('kind: concept')
    const 台積電 = await call(fakeData(), 'get_sector_constituents', { name: '台積電' })
    expect(台積電.text).toContain('kind: concept 或 conglomerate')
  })

  it('says the other market has a sector the asked market lacks', async () => {
    const result = await call(fakeData(), 'get_sector_constituents', {
      name: '水泥',
      market: 'otc',
    })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('上櫃沒有「水泥」類股，上市有')
  })

  it('lists the names when the name is only whitespace', async () => {
    const result = (await call(fakeData(), 'get_sector_constituents', { name: '  ' })).json()
    expect(result.groups.length).toBeGreaterThan(40)
  })

  it('states the time of the quotes, not only of the call', async () => {
    const result = (
      await call(
        fakeData({
          groupConstituents: async () => [
            quote('tse:2330', 95, { time: Date.parse('2026-12-04T13:30:00+08:00') }),
            quote('tse:3443', 95, { time: Date.parse('2026-12-04T13:29:58+08:00') }),
          ],
        }),
        'get_sector_constituents',
        { kind: 'conglomerate', name: '台積電' },
        new Date('2026-12-05T10:00:00+08:00'),
      )
    ).json()
    expect(result).toMatchObject({ quotesAt: '2026-12-04T13:30:00+08:00', trading: false })
  })

  it("looks up a stock's concepts by id and says when the list may be cut", async () => {
    const conceptsOf = vi.fn<MarketData['conceptsOf']>(async () => ({
      concepts: [1, 2, 3, 4, 5].map((n) => ({
        group: { kind: 'concept' as const, name: `C${n}` },
        changeRatio: -0.01 * n,
        monthChangeRatio: null,
      })),
      complete: false,
    }))
    const result = (
      await call(fakeData({ conceptsOf }), 'get_sector_constituents', { id: 'tse:2330' })
    ).json()
    expect(conceptsOf).toHaveBeenCalledWith('tse:2330')
    expect(result).toMatchObject({ id: 'tse:2330', complete: false })
    expect(result.concepts[0]).toEqual({ name: 'C1', changePercent: -1, monthChangePercent: null })
    expect(result.note).toContain('最多回 5 個')
  })

  it('refuses a reverse lookup with a name or for groups Yahoo cannot reverse', async () => {
    const both = await call(fakeData(), 'get_sector_constituents', { id: '2330', name: '5G' })
    expect(both.isError).toBe(true)
    const group = await call(fakeData(), 'get_sector_constituents', {
      id: '2330',
      kind: 'conglomerate',
    })
    expect(group.text).toContain('只支援概念股')
    const index = await call(fakeData(), 'get_sector_constituents', { id: 'tse:t00' })
    expect(index.isError).toBe(true)
  })

  it('suggests near names for an unknown one', async () => {
    const result = await call(fakeData(), 'get_sector_constituents', {
      kind: 'concept',
      name: 'AI',
    })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('AI人工智慧')
  })
})

const concept = (name: string, day: number | null, month: number | null) => ({
  group: { kind: 'concept' as const, name },
  changeRatio: day,
  monthChangeRatio: month,
})

const cmoney = (
  id: string,
  kind: 'concept' | 'industry' | 'conglomerate',
  name: string,
  codes: string[],
  change: { day: number | null; week: number | null; month: number | null } | null,
) => ({ id, kind, name, codes, change, marketChange: change ? 0.0058 : null })

const CMONEY = {
  date: '2026-12-14',
  groups: [
    cmoney('C30021', 'industry', '電子上游-ABF', ['3037', '3189', '8046'], {
      day: -0.0165,
      week: -0.2401,
      month: -0.174,
    }),
    cmoney('C50020', 'concept', '水資源', ['1101'], { day: -0.005, week: null, month: null }),
    cmoney('C50999', 'concept', '台積電', ['2330'], { day: 0.01, week: 0.02, month: 0.03 }),
    cmoney('C51200', 'concept', 'CoWoS', ['2330', '3131'], { day: 0.021, week: 0.05, month: 0.1 }),
    cmoney('C60020', 'conglomerate', '台積電', ['2330', '3443'], null),
  ],
}

describe('get_group_ranking', () => {
  it('ranks Yahoo concepts by today or 20 sessions, in percent, naming what it could not see', async () => {
    const data = fakeData({
      conceptRanking: async () => ({
        concepts: [
          concept('AI人工智慧', 0.012, -0.05),
          concept('低軌衛星', -0.02, 0.1),
          concept('新掛牌', null, 0.01),
        ],
        missing: ['眼球商機'],
        failed: 1,
      }),
    })
    const byMonth = (await call(data, 'get_group_ranking', { sortBy: 'month' })).json()
    expect(byMonth.groups.map((g: { name: string }) => g.name)).toEqual([
      '低軌衛星',
      '新掛牌',
      'AI人工智慧',
    ])
    expect(byMonth.groups[0]).toEqual({
      name: '低軌衛星',
      dayChangePercent: -2,
      month20ChangePercent: 10,
    })
    expect(byMonth.missing).toEqual(['眼球商機'])
    expect(byMonth.note).toContain('不代表漲跌為零')
    // Weakest first still puts the concept that has not traded last.
    const weakest = (await call(data, 'get_group_ranking', { order: 'asc', limit: 2 })).json()
    expect(weakest.groups.map((g: { name: string }) => g.name)).toEqual(['低軌衛星', 'AI人工智慧'])
    expect((await call(data, 'get_group_ranking', { sortBy: 'week' })).isError).toBe(true)
  })

  it('ranks one CMoney family by its index change, dated', async () => {
    const data = fakeData({ cmoneyGroups: async () => CMONEY })
    const result = (
      await call(data, 'get_group_ranking', { source: 'cmoney', sortBy: 'week' })
    ).json()
    expect(result.date).toBe('2026-12-14')
    expect(result.family).toBe('概念')
    // Concepts only, a missing week last.
    expect(result.groups.map((g: { name: string }) => g.name)).toEqual([
      'CoWoS',
      '台積電',
      '水資源',
    ])
    const industry = (
      await call(data, 'get_group_ranking', { source: 'cmoney', kind: 'industry' })
    ).json()
    expect(industry.groups).toEqual([
      {
        name: '電子上游-ABF',
        members: 3,
        dayChangePercent: -1.65,
        weekChangePercent: -24.01,
        monthChangePercent: -17.4,
      },
    ])
  })
})

const directory = async () => [
  { id: 'tse:2330' as const, code: '2330', name: '台積電' },
  { id: 'tse:3037' as const, code: '3037', name: '欣興' },
  { id: 'otc:8046' as const, code: '8046', name: '南電' },
]

describe('get_sector_constituents with CMoney groups', () => {
  it('quotes the members in their own markets, with the group index and unplaced codes', async () => {
    let asked: readonly string[] = []
    const data = fakeData({
      cmoneyGroups: async () => CMONEY,
      directory,
      quotes: async (ids) => {
        asked = ids
        return {
          quotes: Object.fromEntries(ids.map((id) => [id, quote(id, 110)])),
          failed: [],
          fallbacks: [],
        }
      },
    })
    const result = (
      await call(data, 'get_sector_constituents', { kind: 'cmoney', name: '電子上游-abf' })
    ).json()
    expect(asked).toEqual(['tse:3037', 'otc:8046'])
    expect(result.unlistedCodes).toEqual(['3189'])
    expect(result.family).toBe('細產業')
    expect(result.groupIndex).toEqual({
      date: '2026-12-14',
      dayChangePercent: -1.65,
      weekChangePercent: -24.01,
      monthChangePercent: -17.4,
    })
    expect(result.count).toBe(2)
    expect(result.source).toContain('CMoney')
  })

  it('says which members got no quote, and fails when none did', async () => {
    const failed = { source: 'yahoo' as const, ids: ['otc:8046' as const], reason: 'HTTP 503' }
    const partial = fakeData({
      cmoneyGroups: async () => CMONEY,
      directory,
      quotes: async () => ({
        quotes: { 'tse:3037': quote('tse:3037', 110) },
        failed: [failed],
        fallbacks: [],
      }),
    })
    const result = (
      await call(partial, 'get_sector_constituents', { kind: 'cmoney', name: '電子上游-ABF' })
    ).json()
    expect(result.count).toBe(1)
    expect(result.membersWithoutQuote).toEqual(['otc:8046'])
    expect(result.failedSources).toEqual([failed])

    const none = fakeData({
      cmoneyGroups: async () => CMONEY,
      directory,
      quotes: async () => ({ quotes: {}, failed: [failed], fallbacks: [] }),
    })
    const error = await call(none, 'get_sector_constituents', {
      kind: 'cmoney',
      name: '電子上游-ABF',
    })
    expect(error.isError).toBe(true)
    expect(error.text).toContain('HTTP 503')
  })

  it('warns that unplaced codes may only be a directory gap', async () => {
    const data = fakeData({
      cmoneyGroups: async () => CMONEY,
      directory,
      directoryGaps: async () => ['tpex'],
    })
    const result = (
      await call(data, 'get_sector_constituents', { kind: 'cmoney', name: '電子上游-ABF' })
    ).json()
    expect(result.note).toContain('缺少上櫃')
  })

  it('takes the concept when a name is in two families, and says so', async () => {
    const data = fakeData({ cmoneyGroups: async () => CMONEY, directory })
    const result = (
      await call(data, 'get_sector_constituents', { kind: 'cmoney', name: '台積電' })
    ).json()
    expect(result.family).toBe('概念')
    expect(result.note).toContain('集團也有同名')
  })

  it('lists names by family, and suggests near names for an unknown one', async () => {
    const data = fakeData({ cmoneyGroups: async () => CMONEY })
    const list = (await call(data, 'get_sector_constituents', { kind: 'cmoney' })).json()
    expect(
      list.families.map((f: { family: string; count: number }) => [f.family, f.count]),
    ).toEqual([
      ['概念', 3],
      ['細產業', 1],
      ['集團', 1],
    ])
    const miss = await call(data, 'get_sector_constituents', { kind: 'cmoney', name: 'ABF' })
    expect(miss.isError).toBe(true)
    expect(miss.text).toContain('電子上游-ABF')
  })
})
