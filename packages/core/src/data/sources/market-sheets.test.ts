import { describe, expect, it } from 'vitest'

import tpexClosed from '../../../tests/fixtures/tpex/insti-daily-trade-closed.json'
import tpexFlows from '../../../tests/fixtures/tpex/insti-daily-trade-20261229-partial.json'
import tpexHeld from '../../../tests/fixtures/tpex/insti-qfii-20261229-partial.json'
import twseHeld from '../../../tests/fixtures/twse/mi-qfiis-20261229-partial.json'
import twseClosed from '../../../tests/fixtures/twse/t86-closed.json'
import twseFlows from '../../../tests/fixtures/twse/t86-20261229-partial.json'
import type { MarketSheet } from '../../domain/market-sheet'
import { SourceError } from '../http/errors'
import { parseJson } from '../http/request'
import { sheetSchema } from './sheet-table'
import { normalizeTpexInstitutional, normalizeTpexOwnership } from './tpex/market-sheets'
import { normalizeTwseInstitutional, normalizeTwseOwnership } from './twse/market-sheets'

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
