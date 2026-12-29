import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DayChanges, MarketDay } from '../../domain/market-day'
import tpexClosed from '../../../tests/fixtures/tpex/otc-closed.json'
import tpexCloses from '../../../tests/fixtures/tpex/otc-20261221-partial.json'
import tpexDividends from '../../../tests/fixtures/tpex/ex-daily-q-partial.json'
import tpexParValue from '../../../tests/fixtures/tpex/pv-chg-rslt-partial.json'
import tpexReductions from '../../../tests/fixtures/tpex/revivt-partial.json'
import tpexSplits from '../../../tests/fixtures/tpex/etf-split-rslt-empty.json'
import twseClosed from '../../../tests/fixtures/twse/mi-index-closed.json'
import twseCloses from '../../../tests/fixtures/twse/mi-index-20261221-partial.json'
import twseDividends from '../../../tests/fixtures/twse/twt49u-partial.json'
import twseParValue from '../../../tests/fixtures/twse/twtb8u.json'
import twseReductions from '../../../tests/fixtures/twse/twtauu-partial.json'
import twseSplits from '../../../tests/fixtures/twse/twtcau-partial.json'
import { SourceError } from '../http/errors'
import { parseJson } from '../http/request'
import {
  fetchTpexAdjustments,
  fetchTpexShareChanges,
  normalizeTpexAdjustments,
  normalizeTpexDayChanges,
  normalizeTpexMarketDay,
  tpexTableSchema,
} from './tpex/market-day'
import {
  fetchTwseMarketDay,
  fetchTwseShareChanges,
  normalizeTwseAdjustments,
  normalizeTwseDayChanges,
  normalizeTwseMarketDay,
  twseClosesSchema,
  twseEventsSchema,
} from './twse/market-day'

// The pace of a host has its own tests; nine requests would take twenty seconds here.
vi.mock('../http/rate-limiter', async (original) => ({
  ...(await original<object>()),
  createRateLimiter: () => ({ schedule: (task: () => Promise<unknown>) => task() }),
}))

const DATE = '2026-12-21'
const twse = (json: unknown) =>
  parseJson(JSON.stringify(json), twseClosesSchema, { source: 'twse' })
const tpex = (json: unknown) => parseJson(JSON.stringify(json), tpexTableSchema, { source: 'tpex' })
const twseEvents = (json: unknown) =>
  parseJson(JSON.stringify(json), twseEventsSchema, { source: 'twse' })

const row = (day: MarketDay | null, code: string) => {
  const at = day!.codes.indexOf(code)
  const { open, high, low, close, volume, turnover } = day!
  return [open, high, low, close, volume, turnover].map((column) => column[at])
}

afterEach(() => vi.unstubAllGlobals())

const changeOf = (day: DayChanges | null, code: string) => day!.get(code)?.change

describe("each security's change on a day", () => {
  it("reads TWSE's sign from its own column, and X as not compared", () => {
    const day = normalizeTwseDayChanges(twse(twseCloses), DATE)
    expect(day!.get('0050')).toEqual({ close: 93.15, change: 3.15, volume: 137_785_525 })
    // 除息: the table says 0.00, which is not a flat day.
    expect(changeOf(day, '00713')).toBeNull()
    // Did not trade.
    expect(day!.has('00625K')).toBe(false)

    const falling = structuredClone(twseCloses)
    const closes = falling.tables.find((t) => t.fields?.includes('證券代號'))!
    const row0050 = closes.data!.find(([code]) => code === '0050')!
    row0050[9] = '<p style= color:green>-</p>'
    expect(changeOf(normalizeTwseDayChanges(twse(falling), DATE), '0050')).toBe(-3.15)
    row0050[9] = '<p> </p>'
    row0050[10] = '0.00'
    expect(changeOf(normalizeTwseDayChanges(twse(falling), DATE), '0050')).toBe(0)
    // A sign it has never used: an error, not a guess.
    row0050[9] = '<p>?</p>'
    expect(() => normalizeTwseDayChanges(twse(falling), DATE)).toThrow(SourceError)
  })

  it("reads TPEx's signed change, and a word in its place as not compared", () => {
    const day = normalizeTpexDayChanges(tpex(tpexCloses), DATE)
    expect(day!.get('6488')).toEqual({ close: 569, change: 40, volume: 8_565_000 })
    expect(changeOf(day, '5309')).toBe(-0.2)
    expect(changeOf(day, '00697B')).toBeNull()
    expect(day!.has('00982B')).toBe(false)
  })

  it('has nothing for a closed day', () => {
    expect(normalizeTwseDayChanges(twse(twseClosed), DATE)).toBeNull()
    expect(normalizeTpexDayChanges(tpex(tpexClosed), DATE)).toBeNull()
  })
})

// Recorded 2026-12-22 for the session of 12-21 (after the close); a few rows of each table.
describe('whole-market closes', () => {
  it('reads TWSE, whose closes are one table among ten', () => {
    const day = normalizeTwseMarketDay(twse(twseCloses), DATE)
    expect(day).toMatchObject({ venue: 'tse', date: DATE })
    expect(day!.codes).toEqual([
      '00400A',
      '0050',
      '00625K',
      '00713',
      '01010T',
      '020012',
      '1101',
      '1441',
      '2330',
      '2881A',
      '9105',
    ])
    expect(row(day, '00400A')).toEqual([11.06, 11.11, 10.9, 11.04, 34_119_438, 376_181_650])
    expect(row(day, '2330')[3]).toBe(2195)
  })

  it('reads TPEx, whose column names carry stray spaces', () => {
    const day = normalizeTpexMarketDay(tpex(tpexCloses), DATE)
    expect(day).toMatchObject({ venue: 'otc', date: DATE })
    expect(row(day, '5309')).toEqual([48.95, 48.95, 47.1, 47.65, 1_539_000, 73_353_550])
    expect(row(day, '6488').slice(0, 4)).toEqual([530, 580, 516, 569])
  })

  it('has no prices, not zeros, for a security that did not trade', () => {
    expect(row(normalizeTwseMarketDay(twse(twseCloses), DATE), '00625K')).toEqual([
      NaN,
      NaN,
      NaN,
      NaN,
      0,
      0,
    ])
    expect(row(normalizeTpexMarketDay(tpex(tpexCloses), DATE), '00982B')[3]).toBeNaN()
    // 2007-07-02 writes them as 0.00 (4801; live test).
    const early = structuredClone(tpexCloses)
    early.tables[0]!.data[2]![2] = '0.00'
    expect(row(normalizeTpexMarketDay(tpex(early), DATE), '00982B')[3]).toBeNaN()
  })

  it('is null on a day the exchange has nothing for', () => {
    expect(normalizeTwseMarketDay(twse(twseClosed), '2026-10-23')).toBeNull()
    expect(normalizeTpexMarketDay(tpex(tpexClosed), '2026-10-23')).toBeNull()
  })

  it('rejects an answer for another date than the one asked for', () => {
    expect(() => normalizeTwseMarketDay(twse(twseCloses), '2026-12-18')).toThrow(SourceError)
    expect(() => normalizeTpexMarketDay(tpex(tpexCloses), '2026-12-18')).toThrow(SourceError)
  })

  it('fails whole when a price does not read or a column is renamed', () => {
    const odd = structuredClone(tpexCloses)
    odd.tables[0]!.data[3]![2] = '暫停'
    expect(() => normalizeTpexMarketDay(tpex(odd), DATE)).toThrow(/5309.*暫停/)
    const renamed = structuredClone(tpexCloses)
    renamed.tables[0]!.fields[7] = '股數'
    expect(() => normalizeTpexMarketDay(tpex(renamed), DATE)).toThrow(/成交股數/)
  })

  it('reports an error status as the upstream’s, not as a day without data', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ stat: '查詢過於頻繁' })))
    await expect(fetchTwseMarketDay(DATE)).rejects.toMatchObject({ kind: 'upstream' })
  })
})

describe('price adjustments', () => {
  it('keeps the price with only dividends off where new shares are sold as well', () => {
    const events = normalizeTwseAdjustments(twseEvents(twseDividends), 'TWT49U')
    const of = (wanted: string) => events.find(({ code }) => code === wanted)
    expect(of('2442')).toMatchObject({ reference: 24.12, dividendsOnly: 24.8 })
    expect(of('1312')).toMatchObject({ reference: 13.4, dividendsOnly: 13.2 })
    expect(of('1817')).not.toHaveProperty('dividendsOnly')
  })

  it('reads each TWSE report’s own column names and dates', () => {
    expect(normalizeTwseAdjustments(twseEvents(twseDividends), 'TWT49U')).toContainEqual({
      code: '00713',
      date: '2026-12-21',
      before: 59.1,
      reference: 57.85,
    })
    expect(normalizeTwseAdjustments(twseEvents(twseReductions), 'TWTAUU')).toContainEqual({
      code: '2380',
      date: '2026-06-29',
      before: 6.6,
      reference: 23.86,
    })
    expect(normalizeTwseAdjustments(twseEvents(twseParValue), 'TWTB8U')).toContainEqual({
      code: '6949',
      date: '2026-09-07',
      before: 1490,
      reference: 74.5,
    })
    expect(normalizeTwseAdjustments(twseEvents(twseSplits), 'TWTCAU')).toContainEqual({
      code: '0053',
      date: '2026-12-08',
      before: 214.75,
      reference: 26.84,
    })
  })

  it('reads each TPEx report’s own column names and dates', () => {
    expect(normalizeTpexAdjustments(tpex(tpexDividends), 'exDailyQ')).toContainEqual({
      code: '00697B',
      date: '2026-12-21',
      before: 36.35,
      reference: 36.02,
    })
    expect(normalizeTpexAdjustments(tpex(tpexReductions), 'revivt')).toEqual([
      { code: '3152', date: '2026-06-30', before: 208, reference: 360.24 },
    ])
    expect(normalizeTpexAdjustments(tpex(tpexParValue), 'pvChgRslt')).toContainEqual({
      code: '5314',
      date: '2025-03-31',
      before: 1390,
      reference: 69.5,
    })
  })

  it('has none for a period without events', () => {
    expect(normalizeTpexAdjustments(tpex(tpexSplits), 'etfSplitRslt')).toEqual([])
    expect(
      normalizeTwseAdjustments(twseEvents({ stat: '很抱歉，沒有符合條件的資料!' }), 'TWT49U'),
    ).toEqual([])
  })

  it('fails when one of the four reports fails, rather than leave its events out', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('revivt')
        ? new Response('busy', { status: 503 })
        : new Response(JSON.stringify(tpexSplits)),
    )
    await expect(fetchTpexAdjustments({ from: DATE, to: DATE })).rejects.toMatchObject({
      kind: 'http',
    })
  })

  it('asks for the years of reductions and splits no further back than each exchange answers', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return new Response(
        JSON.stringify(url.includes('tpex') ? tpexSplits : { stat: '很抱歉，沒有符合條件的資料!' }),
      )
    })
    const span = { from: '2000-01-01', to: DATE }
    await Promise.all([fetchTwseShareChanges(span), fetchTpexShareChanges(span)])
    const spans = (report: string) =>
      urls
        .filter((url) => url.includes(report))
        .map((url) => new URL(url).searchParams)
        .map((params) => `${params.get('startDate')}-${params.get('endDate')}`)
    expect(spans('TWTAUU')).toEqual(['20110103-20261221'])
    // Without a day between them left out.
    const parts = ['2013/01/01-2019/12/31', '2020/01/01-2026/12/21']
    expect(spans('revivt')).toEqual(parts)
    expect(spans('pvChgRslt')).toEqual(parts)
    // The ex-dividends are what takes minutes.
    expect(urls.some((url) => /TWT49U|exDailyQ/.test(url))).toBe(false)
  })
})
