import { afterEach, describe, expect, it, vi } from 'vitest'

import gainers from '../../../../tests/fixtures/yahoo/rank-change-up-tai.json'
import all from '../../../../tests/fixtures/yahoo/rank-all-gainers.json'
import losers from '../../../../tests/fixtures/yahoo/rank-all-losers.json'
import foreign from '../../../../tests/fixtures/yahoo/rank-foreign-tai.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import type * as RateLimiter from '../../http/rate-limiter'
import { fetchYahooRanking, normalizeRank, RANKING_PAGE_MAX, yahooRankSchema } from './rank'

describe('normalizeRank: gainers (TWSE, recorded 2026-12-04 13:19 Taipei, in session)', () => {
  const ranking = normalizeRank(yahooRankSchema.parse(gainers))

  it('maps symbols to ids and converts units', () => {
    expect(ranking.entries).toHaveLength(30)
    expect(ranking.entries[0]).toMatchObject({
      id: 'tse:6919',
      name: '康霈*',
      price: 75.9,
      change: 6.9,
      changeRatio: 0.1,
      volume: 11_192,
      turnover: 836_550_000,
      limitUp: true,
      netBuy: null,
    })
    // 7.70 range over a 69.0 previous close
    expect(ranking.entries[0]!.amplitude).toBeCloseTo(7.7 / 69, 10)
    expect(ranking.asOf).toBe(Date.parse('2026-12-04T13:19:30+08:00'))
  })

  it("reads how many places Yahoo ranks from the page's pagination", () => {
    expect(ranking).toMatchObject({ offset: 0, total: 100 })
    expect(normalizeRank(yahooRankSchema.parse(gainers), 60).offset).toBe(60)
  })

  it('flags stocks that hit limit-up today but have left it (漲停打開)', () => {
    const opened = ranking.entries.filter((e) => e.limitUpOpened).map((e) => e.id)
    expect(opened).toEqual([
      'tse:6533',
      'tse:6225',
      'tse:3714',
      'tse:2480',
      'tse:7710',
      'tse:4919',
      'tse:6112',
      'tse:7721',
    ])
    // Still locked at the limit is not "opened".
    expect(ranking.entries[0]).toMatchObject({ limitUp: true, limitUpOpened: false })
    expect(ranking.entries.some((e) => e.limitUpOpened && e.limitUp)).toBe(false)
  })

  it('is ordered by change, descending', () => {
    const ratios = ranking.entries.map((e) => e.changeRatio!)
    expect(ratios).toEqual(ratios.toSorted((a, b) => b - a))
  })
})

describe('normalizeRank: foreign net buy (previous session)', () => {
  const ranking = normalizeRank(yahooRankSchema.parse(foreign))

  it("uses the previous session's close and move, and reads net buy in lots", () => {
    expect(ranking.entries[0]).toMatchObject({
      id: 'tse:00406A',
      price: 7.21,
      change: 0.35,
      changeRatio: 0.051,
      netBuy: 260_376,
      volume: 603_607,
    })
    expect(ranking.asOf).toBe(Date.parse('2026-12-03T00:00:00+08:00'))
  })
})

describe('normalizeRank: gainers across TWSE and TPEx (exchange=ALL, recorded 2026-12-08 after close)', () => {
  const ranking = normalizeRank(yahooRankSchema.parse(all))

  it('mixes listed and OTC stocks in one list', () => {
    expect(ranking.entries).toHaveLength(30)
    const venues = new Set(ranking.entries.map((e) => e.id.split(':')[0]))
    expect(venues).toEqual(new Set(['tse', 'otc']))
    expect(ranking.entries.find((e) => e.id === 'otc:3664')).toMatchObject({ limitUp: true })
  })

  it('ranks more than one market holds (229 places that evening, not 100)', () => {
    expect(ranking.total).toBe(229)
  })
})

describe('normalizeRank: losers across TWSE and TPEx (recorded 2026-12-08 after close)', () => {
  const ranking = normalizeRank(yahooRankSchema.parse(losers))

  it('flags stocks that hit limit-down today but have left it (跌停打開)', () => {
    expect(ranking.entries.filter((e) => e.limitDownOpened).map((e) => e.id)).toEqual([
      'tse:6614',
      'otc:7767',
      'tse:2471',
      'otc:6148',
      'otc:8272',
      'tse:6467',
      'otc:3581',
      'tse:2923',
    ])
    expect(ranking.entries.find((e) => e.id === 'otc:8155')).toMatchObject({
      limitDown: true,
      limitDownOpened: false,
    })
    expect(ranking.entries.some((e) => e.limitUpOpened)).toBe(false)
  })
})

describe('normalizeRank: institutional rankings', () => {
  it('never flags a limit as opened: those flags describe a session the list does not show', () => {
    const parsed = yahooRankSchema.parse(foreign)
    // Institutional rows have no live price; give one the day-high flag a live row would carry.
    const flagged = {
      ...parsed,
      list: parsed.list.map((row) => ({ ...row, dayHighLimitUp: true, dayLowLimitDown: true })),
    }
    expect(flagged.list[0]!.price ?? null).toBeNull()
    const ranking = normalizeRank(flagged)
    expect(ranking.entries.some((e) => e.limitUpOpened || e.limitDownOpened)).toBe(false)
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one stock and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = gainers.list
    const broken = { ...gainers, list: [first, { ...first, symbol: 2330 }, ...rest] }
    expect(normalizeRank(yahooRankSchema.parse(broken))).toEqual(
      normalizeRank(yahooRankSchema.parse(gainers)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'rank', reason: expect.stringContaining('symbol') },
    ])
  })
})

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

const placeRow = (place: number, at: number) => ({
  ...gainers.list[0]!,
  rank: String(at + 1),
  symbol: `${1000 + place}.TW`,
})
const EARLIER = '2026-12-04T13:17:50+08:00'

/**
 * A list of `total` places. From `shiftAt` on, pages come from an earlier snapshot of `total -
 * shrink` places in which every stock sits `shift` places lower. `unreadable` places come back
 * with a numeric symbol, which the schema drops (ADR 0022).
 */
function serve(
  total: number,
  { shift = 0, shiftAt = Infinity, shrink = 0, unreadable = [] as number[] } = {},
) {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const [limit = 0, offset = 0] = /limit=(\d+);offset=(\d+)/.exec(url)!.slice(1).map(Number)
      asked.push(`limit=${limit};offset=${offset}`)
      const older = offset >= shiftAt
      const size = older ? total - shrink : total
      const places = Array.from({ length: size }, (_, i) => (older ? Math.max(0, i - shift) : i))
      const list = places
        .slice(offset, offset + limit)
        .map((place, i) => placeRow(place, offset + i))
        .map((row, i) => (unreadable.includes(offset + i) ? { ...row, symbol: 1 } : row))
      return new Response(
        JSON.stringify({
          list,
          rankTime: older ? EARLIER : gainers.rankTime,
          pagination: {
            resultsTotal: size,
            nextOffset: offset + limit > size ? null : String(offset + limit),
          },
        }),
      )
    }),
  )
  return asked
}

describe('fetchYahooRanking: how far a ranking goes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks for just the places wanted, the first 30 by default', async () => {
    const asked = serve(100)
    const ranking = await fetchYahooRanking('gainers', 'tse')
    expect(asked).toEqual(['limit=30;offset=0'])
    expect(ranking).toMatchObject({ offset: 0, nextOffset: 30, total: 100 })
    expect(ranking.entries).toHaveLength(30)
    expect(ranking.entries.at(-1)).toMatchObject({ rank: 30, id: 'tse:1029' })
  })

  it('pages past what one request may carry, until the count is met', async () => {
    const asked = serve(258)
    const ranking = await fetchYahooRanking('gainers', 'all', { count: 150 })
    expect(asked).toEqual([`limit=${RANKING_PAGE_MAX};offset=0`, 'limit=50;offset=100'])
    expect(ranking.entries.map((e) => e.id)).toEqual(
      Array.from({ length: 150 }, (_, i) => `tse:${1000 + i}`),
    )
    expect(ranking.total).toBe(258)
  })

  it('stops at the total even though Yahoo names a next offset on a full last page', async () => {
    const asked = serve(100)
    const ranking = await fetchYahooRanking('gainers', 'tse', { count: 300 })
    expect(asked).toEqual(['limit=100;offset=0'])
    expect(ranking.entries).toHaveLength(100)
    expect(ranking.nextOffset).toBeNull()
  })

  it("keeps Yahoo's places when a row cannot be read, and resumes after the rows it used", async () => {
    const asked = serve(100, { unreadable: [4] })
    const ranking = await fetchYahooRanking('gainers', 'tse')
    // Place 5 was dropped: one more row makes up the 30, and the next page starts after it.
    expect(asked).toEqual(['limit=30;offset=0', 'limit=1;offset=30'])
    expect(ranking.entries.map((e) => e.id)).not.toContain('tse:1004')
    expect(ranking.entries[4]).toMatchObject({ rank: 6, id: 'tse:1005' })
    expect(ranking.entries.at(-1)).toMatchObject({ rank: 31, id: 'tse:1030' })
    expect(ranking.nextOffset).toBe(31)
  })

  it('lists a stock once when the live list moves between pages, and fills the gap', async () => {
    const asked = serve(258, { shift: 1, shiftAt: 100, shrink: 3 })
    const ranking = await fetchYahooRanking('gainers', 'all', { count: 150 })
    const ids = ranking.entries.map((e) => e.id)
    expect(new Set(ids).size).toBe(150)
    // Place 99 came back again at 100; one more place was asked for to make up for it.
    expect(asked).toEqual(['limit=100;offset=0', 'limit=50;offset=100', 'limit=1;offset=150'])
    expect(ids.at(-1)).toBe('tse:1149')
    // The later pages were an older snapshot: the list is as old as its oldest page, and the
    // total stays the first page's.
    expect(ranking.asOf).toBe(Date.parse(EARLIER))
    expect(ranking.total).toBe(258)
  })

  it('starts at an offset, and past the end is an empty list, not an error', async () => {
    serve(100)
    const page = await fetchYahooRanking('gainers', 'tse', { offset: 90, count: 30 })
    expect(page).toMatchObject({ offset: 90, total: 100 })
    expect(page.entries.map((e) => e.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `tse:${1090 + i}`),
    )
    expect((await fetchYahooRanking('gainers', 'tse', { offset: 100 })).entries).toEqual([])
  })

  it('fails when the first page is empty: the source is broken, not the list short', async () => {
    serve(0)
    await expect(fetchYahooRanking('gainers', 'tse')).rejects.toThrow('empty ranking')
  })
})
