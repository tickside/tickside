import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchYahooCandles } from '../data/sources/yahoo/chart'
import { fetchYahooSectorConstituents } from '../data/sources/yahoo/sectors'
import { fetchYahooQuoteExtras, fetchYahooQuotes } from '../data/sources/yahoo/stock-list'
import type { Candle } from '../domain/candle'
import type { QuoteExtras } from '../domain/fundamentals'
import type { InstrumentId } from '../domain/instrument'
import type { AdjustmentRecord, MarketDayStore } from '../domain/market-day'
import type { Quote } from '../domain/quote'
import { sectorNamed } from '../domain/sectors'
import {
  fetchCompanionMoves,
  fetchDailyHistories,
  fetchMarketShares,
  fetchSectorIds,
  fetchSectorShares,
} from './stock-changes'

vi.mock('../data/sources/yahoo/chart', () => ({
  fetchYahooCandles: vi.fn<typeof fetchYahooCandles>(),
}))
vi.mock('../data/sources/yahoo/sectors', () => ({
  fetchYahooSectorConstituents: vi.fn<typeof fetchYahooSectorConstituents>(),
}))
vi.mock('../data/sources/yahoo/stock-list', () => ({
  fetchYahooQuoteExtras: vi.fn<typeof fetchYahooQuoteExtras>(),
  fetchYahooQuotes: vi.fn<typeof fetchYahooQuotes>(),
}))

const DAY = 86_400_000
const NOW = new Date('2026-12-22T18:00:00+08:00')
/** 70 days in a row through 12-22; `n` counts back from the last. */
const candles = (closeOf: (n: number) => number): Candle[] =>
  Array.from({ length: 70 }, (_, i) => {
    const n = 69 - i
    const close = closeOf(n)
    const time = (Date.parse('2026-12-22T09:00:00+08:00') - n * DAY) / 1000
    return { time, open: close, high: close, low: close, close, volume: 1 }
  })
const wave = (seed: number) => candles((n) => 100 + Math.sin(n * seed) * 2)

/** Holds these adjustments for every date asked for, so none are fetched. */
const storeOf = (events: AdjustmentRecord['events'] = []): MarketDayStore => ({
  adjustments: async () => ({ from: '2020-01-01', to: '2030-01-01', events }),
  saveAdjustments: async () => {},
  dates: async () => new Map(),
  days: async () => [],
  saveDay: async () => {},
  saveClosed: async () => {},
})

const extras = (sector: string): QuoteExtras => ({
  avgPrice: null,
  inside: null,
  outside: null,
  turnover: null,
  sector,
  openInterest: null,
  eps: null,
  pe: null,
  marketCap: null,
  high52: null,
  low52: null,
  prevVolume: null,
  breadth: null,
  orderFlow: null,
})

const quote = (id: InstrumentId, more: Partial<Quote> = {}): Quote => ({
  id,
  name: id,
  price: 99,
  prevClose: 100,
  open: 99,
  high: 99,
  low: 99,
  volume: 1,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: Date.parse('2026-12-22T13:30:00+08:00'),
  ...more,
})

beforeEach(() => {
  vi.mocked(fetchYahooCandles).mockImplementation(async (ids) =>
    Object.fromEntries(
      ids.map((id, i) => [
        id,
        id === 'otc:o00' ? wave(1.7) : id === 'tse:t00' ? wave(0.9) : wave(2.3 + i / 9),
      ]),
    ),
  )
})

describe('fetchDailyHistories', () => {
  const event = { code: '0056', date: '2026-12-15', before: 100, reference: 95 }

  it('gives each security its own price adjustments', async () => {
    const other = { ...event, code: '0050', date: '2026-12-16' }
    const source = { store: storeOf([event, other]), now: NOW }
    const found = await fetchDailyHistories(['tse:0056', 'tse:2330'], { venue: 'tse', ...source })
    expect(found['tse:0056']!.rescales).toEqual([{ date: '2026-12-15', factor: 0.95 }])
    expect(found['tse:2330']!.rescales).toEqual([])
    // Not an exchange's security: no report to go by.
    expect(
      (await fetchDailyHistories(['us:AAPL'], { venue: null, ...source }))['us:AAPL']!.rescales,
    ).toEqual([])
  })

  it('makes do with what is known when told to, asking for nothing', async () => {
    const save = vi.fn<MarketDayStore['saveAdjustments']>(async () => {})
    const old: MarketDayStore = {
      ...storeOf(),
      adjustments: async () => ({ from: '2025-01-01', to: '2026-12-16', events: [event] }),
      saveAdjustments: save,
    }
    const found = await fetchDailyHistories(['tse:0056'], {
      venue: 'tse',
      store: old,
      now: NOW,
      knownOnly: true,
    })
    expect(found['tse:0056']!.rescales).toHaveLength(1)
    expect(save).not.toHaveBeenCalled()
  })
})

describe('fetchSectorIds', () => {
  it('knows an OTC sector by its prefixed name, and ETFs by having none', async () => {
    vi.mocked(fetchYahooQuoteExtras).mockResolvedValue({
      'otc:6488': extras('櫃半導體'),
      'otc:00679B': extras('ETF'),
    })
    expect(await fetchSectorIds(['otc:6488', 'otc:00679B', 'otc:9999'], 'otc')).toEqual({
      'otc:6488': sectorNamed('otc', '半導體')!.id,
      'otc:00679B': null,
      'otc:9999': null,
    })
    expect(sectorNamed('otc', '櫃半導體')).toMatchObject({ market: 'otc' })
    expect(sectorNamed('tse', '半導體')).toMatchObject({ market: 'tse' })
  })
})

/** What the market leaves unexplained of 0056, with these adjustments known. */
const deviation = async (events: AdjustmentRecord['events']) =>
  (await fetchMarketShares(['tse:0056'], 'tse', { store: storeOf(events), now: NOW })).members[
    'tse:0056'
  ]!.bases[1]!.deviation

describe('fetchSectorShares', () => {
  const MEMBERS = Array.from({ length: 8 }, (_, i): InstrumentId => `otc:600${i}`)

  it('measures OTC stocks against the OTC index and their own sector', async () => {
    vi.mocked(fetchYahooSectorConstituents).mockResolvedValue(MEMBERS.map((id) => quote(id)))
    const shares = await fetchSectorShares(sectorNamed('otc', '櫃半導體')!, {
      store: storeOf(),
      now: NOW,
    })
    expect(shares).toMatchObject({ index: 'otc:o00', sector: '半導體' })
    expect(shares.ranked.toSorted()).toEqual(MEMBERS)
    expect(Object.keys(shares.members).toSorted()).toEqual(MEMBERS)
    expect(shares.members['otc:6000']!.last!.date).toBe('2026-12-22')
  })

  it('takes a stock’s dividend out of its moves', async () => {
    // Flat but for falling 10% ex a dividend: nothing the index does not explain is left.
    const flat = candles((n) => (n > 20 ? 100 + (n % 2) : 90 + (n % 2) * 0.9))
    vi.mocked(fetchYahooCandles).mockImplementation(async (ids) =>
      Object.fromEntries(ids.map((id) => [id, id === 'tse:t00' ? wave(0.9) : flat])),
    )
    const date = new Date(Date.parse('2026-12-22') - 20 * DAY).toISOString().slice(0, 10)
    const event = { code: '0056', date, before: 101, reference: 90.9 }
    expect(await deviation([event])).toBeLessThan(0.012)
    expect(await deviation([])).toBeGreaterThan(0.015)
  })
})

describe('fetchMarketShares', () => {
  it('compares with the market alone, and fails without one', async () => {
    const source = { store: storeOf(), now: NOW }
    const shares = await fetchMarketShares(['tse:0050'], 'tse', source)
    expect(shares).toMatchObject({ index: 'tse:t00', sector: null, ranked: [] })
    expect(shares.members['tse:0050']!.bases[1]!.peers).toBe(0)
    vi.mocked(fetchYahooCandles).mockResolvedValue({ 'tse:0050': wave(1) })
    await expect(fetchMarketShares(['tse:0050'], 'tse', source)).rejects.toThrow('tse:t00')
  })
})

describe('fetchCompanionMoves', () => {
  it('leaves out who has not traded, and who went ex-dividend today', async () => {
    const quotes = [
      quote('tse:t00', { price: 98, limitUp: null, limitDown: null }),
      quote('tse:2330'),
      quote('tse:2454', { price: null, time: 0 }),
      // 6924 on 2026-12-22: its limits are of a reference price below the previous close.
      quote('tse:6924', { price: 113, prevClose: 119.5, limitUp: 131, limitDown: 106 }),
    ]
    vi.mocked(fetchYahooQuotes).mockResolvedValue(Object.fromEntries(quotes.map((q) => [q.id, q])))
    const moves = await fetchCompanionMoves(quotes.map((q) => q.id))
    expect(Object.keys(moves).toSorted()).toEqual(['tse:2330', 'tse:t00'])
    expect(moves['tse:t00']).toEqual({ date: '2026-12-22', ratio: expect.closeTo(-0.02, 9) })
  })
})
