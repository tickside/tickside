import { describe, expect, it } from 'vitest'

import tpexClosed from '../../../tests/fixtures/tpex/insti-daily-trade-closed.json'
import tpexFlows from '../../../tests/fixtures/tpex/insti-daily-trade-20261229-partial.json'
import tpexMargin from '../../../tests/fixtures/tpex/margin-balance-20261229-partial.json'
import tpexDayTrades from '../../../tests/fixtures/tpex/intraday-stat-20261229-partial.json'
import tpexNoDayTrades from '../../../tests/fixtures/tpex/intraday-stat-unpublished.json'
import tpexHeld from '../../../tests/fixtures/tpex/insti-qfii-20261229-partial.json'
import twseHeld from '../../../tests/fixtures/twse/mi-qfiis-20261229-partial.json'
import twseMargin from '../../../tests/fixtures/twse/mi-margn-20261229-partial.json'
import twseNoMargin from '../../../tests/fixtures/twse/mi-margn-unpublished.json'
import twseDayTrades from '../../../tests/fixtures/twse/twtb4u-20261229-partial.json'
import twseNoDayTrades from '../../../tests/fixtures/twse/twtb4u-unpublished-partial.json'
import twseClosed from '../../../tests/fixtures/twse/t86-closed.json'
import twseFlows from '../../../tests/fixtures/twse/t86-20261229-partial.json'
import type { MarketSheet } from '../../domain/market-sheet'
import { SourceError } from '../http/errors'
import { parseJson } from '../http/request'
import { sheetSchema } from './sheet-table'
import {
  normalizeTpexDayTrades,
  normalizeTpexInstitutional,
  normalizeTpexMargin,
  normalizeTpexOwnership,
} from './tpex/market-sheets'
import {
  normalizeTwseDayTrades,
  normalizeTwseInstitutional,
  normalizeTwseMargin,
  normalizeTwseOwnership,
} from './twse/market-sheets'

const DATE = '2026-12-29'
const read = (json: unknown) => parseJson(JSON.stringify(json), sheetSchema, { source: 'test' })
const figures = (sheet: MarketSheet | null, code: string) => {
  const at = sheet!.codes.indexOf(code)
  return Object.fromEntries(
    Object.entries(sheet!.columns).map(([name, column]) => [name, column[at]]),
  )
}

// Recorded 2026-12-30. The nets are those Yahoo gives of the same day, there in lots.
describe('institutional trading of a whole exchange', () => {
  it('reads what each group bought net, in shares', () => {
    const listed = normalizeTwseInstitutional(read(twseFlows), DATE)
    expect(listed).toMatchObject({ sheet: 'institutional', venue: 'tse', date: DATE })
    expect(figures(listed, '2330')).toEqual({ foreign: -654_543, trust: 689_906, total: 988_347 })
    const otc = normalizeTpexInstitutional(read(tpexFlows), DATE)
    expect(figures(otc, '6488')).toEqual({ foreign: -282_072, trust: 41_500, total: -123_139 })
  })

  it('has nothing for a day without a session', () => {
    expect(normalizeTwseInstitutional(read(twseClosed), '2026-12-25')).toBeNull()
    expect(normalizeTpexInstitutional(read(tpexClosed), '2026-12-25')).toBeNull()
  })

  it('refuses another day’s answer', () => {
    expect(() => normalizeTwseInstitutional(read(twseFlows), '2026-12-28')).toThrow(SourceError)
    expect(() => normalizeTpexInstitutional(read(tpexFlows), '2026-12-28')).toThrow(SourceError)
  })

  it('refuses 上櫃’s nameless columns once they are not where they were', () => {
    const [table] = tpexFlows.tables
    const swapped = table!.data.map((row) => {
      const next = [...row]
      ;[next[4], next[13]] = [row[7]!, row[4]!]
      return next
    })
    const moved = { ...tpexFlows, tables: [{ ...table, data: swapped }] }
    expect(() => normalizeTpexInstitutional(read(moved), DATE)).toThrow(/does not add up/)
    const wider = { ...tpexFlows, tables: [{ ...table, fields: [...table!.fields, '新欄'] }] }
    expect(() => normalizeTpexInstitutional(read(wider), DATE)).toThrow(/25 columns/)
  })

  it('refuses a row without a number rather than taking it for no trading', () => {
    const [first, ...rest] = twseFlows.data
    const broken = { ...twseFlows, data: [first!.with(4, '--'), ...rest] }
    expect(() => normalizeTwseInstitutional(read(broken), DATE)).toThrow(SourceError)
  })
})

describe('foreign ownership of a whole exchange', () => {
  it('works the share out from the shares held', () => {
    const listed = normalizeTwseOwnership(read(twseHeld), DATE)
    expect(figures(listed, '2330').foreign).toBeCloseTo(0.673_806, 5)
    const otc = normalizeTpexOwnership(read(tpexHeld), DATE)
    // 30.01% as printed.
    expect(figures(otc, '6488').foreign).toBeCloseTo(158_524_037 / 528_113_725, 9)
  })
})

// The balances and the offset are those Yahoo gives of the same day.
describe('margin trading of a whole exchange', () => {
  it('tells what is bought on margin from what is sold short, which 上市 names alike', () => {
    const listed = normalizeTwseMargin(read(twseMargin), DATE)
    expect(listed).toMatchObject({ sheet: 'margin', venue: 'tse', date: DATE })
    expect(figures(listed, '2330')).toEqual({
      balance: 27_238,
      limit: 6_483_091,
      marginable: 1,
      short: 16,
      shortLimit: 6_483_091,
      shortable: 1,
      offset: 1,
    })
    const otc = normalizeTpexMargin(read(tpexMargin), DATE)
    expect(figures(otc, '6488')).toEqual({
      balance: 8025,
      limit: 132_028,
      marginable: 1,
      short: 133,
      shortLimit: 132_028,
      shortable: 1,
      offset: 8,
    })
  })

  it('knows those that may not be sold short, whatever limit is printed', () => {
    // 5483 has X beside a limit; 1310 may be neither, with 7,407 lots still open.
    const otc = figures(normalizeTpexMargin(read(tpexMargin), DATE), '5483')
    expect(otc).toMatchObject({ limit: 160_305, shortLimit: 160_305, marginable: 1, shortable: 0 })
    const listed = figures(normalizeTwseMargin(read(twseMargin), DATE), '1310')
    expect(listed).toMatchObject({ balance: 7407, limit: 0, marginable: 0, shortable: 0 })
  })

  it('knows one that will not be traded at all the next day', () => {
    // As 6870 on 2026-12-16: ! by itself, beside limits as ever.
    const [table] = tpexMargin.tables
    const data = table!.data.map((row) => (row[0] === '6488' ? row.with(19, '!') : row))
    const halted = { ...tpexMargin, tables: [{ ...table, data }] }
    const own = figures(normalizeTpexMargin(read(halted), DATE), '6488')
    expect(own).toMatchObject({ limit: 132_028, marginable: 0, shortable: 0 })
  })

  it('has nothing before it is out, and refuses columns it does not know', () => {
    expect(normalizeTwseMargin(read(twseNoMargin), '2026-12-30')).toBeNull()
    const [totals, table] = twseMargin.tables
    const fields = table!.fields.with(6, '本日餘額')
    const renamed = { ...twseMargin, tables: [totals, { ...table, fields }] }
    expect(() => normalizeTwseMargin(read(renamed), DATE)).toThrow(/今日餘額/)
  })
})

describe('day trades of a whole exchange', () => {
  it('reads the shares of each stock, not of the exchange', () => {
    const listed = normalizeTwseDayTrades(read(twseDayTrades), DATE)
    expect(listed).toMatchObject({ sheet: 'dayTrades', venue: 'tse', date: DATE })
    expect(figures(listed, '2330')).toEqual({ shares: 3_722_000 })
    const otc = normalizeTpexDayTrades(read(tpexDayTrades), DATE)
    expect(figures(otc, '6488')).toEqual({ shares: 1_140_000 })
  })

  it('takes a list of who may be day-traded, without figures, for a day not out yet', () => {
    // 上市 on 2026-12-30 at 14:22: 1,256 stocks and three columns.
    expect(normalizeTwseDayTrades(read(twseNoDayTrades), '2026-12-30')).toBeNull()
    expect(normalizeTpexDayTrades(read(tpexNoDayTrades), '2026-12-30')).toBeNull()
  })

  it('refuses figures under another name rather than taking them for not out yet', () => {
    const [totals, table] = twseDayTrades.tables
    const fields = table!.fields.with(3, '成交股數')
    const renamed = { ...twseDayTrades, tables: [totals, { ...table, fields }] }
    expect(() => normalizeTwseDayTrades(read(renamed), DATE)).toThrow(SourceError)
  })
})
