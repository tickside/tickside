import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'

import times2330 from '../../../../tests/fixtures/yahoo/price-by-times-2330.json'
import times2330Last from '../../../../tests/fixtures/yahoo/price-by-times-2330-last.json'
import times8478 from '../../../../tests/fixtures/yahoo/price-by-times-8478-limit-up.json'
import volumes0050 from '../../../../tests/fixtures/yahoo/price-by-volumes-0050.json'
import volumes2330 from '../../../../tests/fixtures/yahoo/price-by-volumes-2330.json'
import quarter2330 from '../../../../tests/fixtures/yahoo/price-by-volumes-quarter-2330.json'
import {
  fetchYahooTradeSnapshots,
  fetchYahooVolumeProfile,
  normalizeTradeSnapshots,
  normalizeVolumeProfile,
  tradeSnapshotsSchema,
  volumeProfileSchema,
} from './trade-detail'

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

const at = (iso: string) => Date.parse(iso)

// All recorded 2026-12-11 ~10:32 Taipei, during the session (2330 down 110 at 2,000).
describe('normalizeVolumeProfile (day)', () => {
  const profile = normalizeVolumeProfile(volumeProfileSchema.parse(volumes2330), 'day')

  it('lists every traded price, highest first, in lots, adding up to the day volume so far', () => {
    expect(profile).toMatchObject({ period: 'day', date: '2026-12-11' })
    expect(profile.bins.map((b) => b.from)).toEqual([2030, 2025, 2020, 2015, 2010, 2005, 2000])
    expect(profile.bins[4]).toEqual({ from: 2010, to: 2010, volume: 5975 })
    expect(profile.bins.reduce((sum, b) => sum + b.volume, 0)).toBe(16_371)
    expect(profile.support).toBeNull()
    expect(profile.resistance).toBeNull()
  })

  it('is not capped at ten prices (0050 traded 38)', () => {
    const etf = normalizeVolumeProfile(volumeProfileSchema.parse(volumes0050), 'day')
    expect(etf.bins).toHaveLength(38)
    expect(etf.bins[0]!.from).toBe(87.65)
    expect(etf.bins.at(-1)!.from).toBe(85.8)
  })

  it('sorts bins highest first whatever order Yahoo sends', () => {
    const reversed = { ...volumes2330, priceByVolumes: volumes2330.priceByVolumes.toReversed() }
    const sorted = normalizeVolumeProfile(volumeProfileSchema.parse(reversed), 'day')
    expect(sorted.bins).toEqual(profile.bins)
  })
})

describe('normalizeVolumeProfile (quarter)', () => {
  const profile = normalizeVolumeProfile(volumeProfileSchema.parse(quarter2330), 'quarter')

  // It includes today: the lowest range grew with the day's trading at 2,000–2,005.
  it('gives ten price ranges with support and resistance', () => {
    expect(profile.bins).toHaveLength(10)
    expect(profile.bins[0]).toEqual({ from: 2530, to: 2590, volume: 91_756 })
    expect(profile.bins.at(-1)).toEqual({ from: 1970, to: 2030, volume: 155_934 })
    expect(profile.support).toBe(1990)
    expect(profile.resistance).toBe(2150)
  })
})

describe('normalizeTradeSnapshots', () => {
  it('reads the latest 30 rows newest first with the day total and the next offset', () => {
    const page = normalizeTradeSnapshots(tradeSnapshotsSchema.parse(times2330))
    expect(page.snapshots).toHaveLength(30)
    expect(page.snapshots[0]!.time).toBeGreaterThan(page.snapshots[29]!.time)
    expect(page.snapshots.every((s) => s.change === s.price - 2110)).toBe(true)
    expect(page.nextOffset).toBe(30)
    expect(page.total).toBeGreaterThan(900)
  })

  it('ends at the opening auction, the 09:00:05 row, with no next page', () => {
    const page = normalizeTradeSnapshots(tradeSnapshotsSchema.parse(times2330Last))
    expect(page.nextOffset).toBeNull()
    expect(page.snapshots.at(-1)).toEqual({
      time: at('2026-12-11T09:00:05+08:00'),
      price: 2015,
      change: -95,
      volume: 4258,
    })
  })

  it('keeps a sparse stock at its limit-up price as plain rows', () => {
    const page = normalizeTradeSnapshots(tradeSnapshotsSchema.parse(times8478))
    expect(page.snapshots[0]).toEqual({
      time: at('2026-12-11T10:32:30+08:00'),
      price: 112,
      change: 10,
      volume: 1,
    })
    expect(page.snapshots[0]).not.toHaveProperty('limitUp')
  })

  it('drops a row without a price and rejects a broken pagination', () => {
    const page = normalizeTradeSnapshots(
      tradeSnapshotsSchema.parse({
        priceByTimes: [
          { time: '2026-12-11T02:31:05Z', price: '-', change: '-', volumeK: '1' },
          { time: '2026-12-11T02:31:00Z', price: '2005', change: '-105', volumeK: '11' },
        ],
        pagination: { resultsTotal: 2, nextOffset: null },
      }),
    )
    expect(page.snapshots.map((s) => s.price)).toEqual([2005])
    expect(() =>
      normalizeTradeSnapshots(
        tradeSnapshotsSchema.parse({ priceByTimes: [], pagination: { resultsTotal: 'many' } }),
      ),
    ).toThrow(/schema: priceByTimes/)
  })
})

describe('fetch', () => {
  it('asks for the quarter and for an offset only when wanted', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url)
        const body = url.includes('priceByTimes')
          ? times2330
          : url.includes('quarter')
            ? quarter2330
            : volumes2330
        return new Response(JSON.stringify(body))
      }),
    )
    await fetchYahooVolumeProfile('otc:6488', 'day')
    await fetchYahooVolumeProfile('tse:2330', 'quarter')
    await fetchYahooTradeSnapshots('tse:2330')
    await fetchYahooTradeSnapshots('tse:2330', 60)
    expect(urls.map((u) => u.slice(u.indexOf('StockServices')))).toEqual([
      'StockServices.priceByVolumes;symbol=6488.TWO',
      'StockServices.priceByVolumes;period=quarter;symbol=2330.TW',
      'StockServices.priceByTimes;symbol=2330.TW',
      'StockServices.priceByTimes;symbol=2330.TW;offset=60',
    ])
  })

  it("turns Yahoo's 400 for an index into a SourceError", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"message":"request failed"}', { status: 400 })),
    )
    await expect(fetchYahooVolumeProfile('tse:t00', 'day')).rejects.toMatchObject({
      name: 'SourceError',
      kind: 'http',
    })
  })
})
