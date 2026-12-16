import { afterEach, describe, expect, it } from 'vitest'

import gainers from '../../../../tests/fixtures/yahoo/rank-change-up-tai.json'
import all from '../../../../tests/fixtures/yahoo/rank-all-gainers.json'
import losers from '../../../../tests/fixtures/yahoo/rank-all-losers.json'
import foreign from '../../../../tests/fixtures/yahoo/rank-foreign-tai.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import { normalizeRank, yahooRankSchema } from './rank'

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
