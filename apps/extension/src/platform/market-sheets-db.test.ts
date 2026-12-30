import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ListingVenue } from '@tickside/core/domain/market-day'
import type { MarketSheet, MarketSheetStore } from '@tickside/core/domain/market-sheet'

/** A page of the extension: its own module state over the database every page shares. */
async function openPage(): Promise<MarketSheetStore> {
  vi.resetModules()
  return (await import('./market-sheets-db')).marketSheetsDb
}
const held = (venue: ListingVenue, date: string, ratio = 0.5): MarketSheet => ({
  sheet: 'ownership',
  venue,
  date,
  codes: ['2330'],
  columns: { foreign: Float64Array.of(ratio) },
})

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})

describe('marketSheetsDb', () => {
  it('gives another page what one saved, of the dates and the exchange asked for', async () => {
    const page = await openPage()
    const days = ['2026-12-28', '2026-12-24', '2026-12-29']
    for (const [i, date] of days.entries()) await page.save(held('tse', date, i / 10), i)
    await page.save(held('otc', '2026-12-28'), 9)
    const other = await openPage()
    const found = await other.sheets('ownership', 'tse', '2026-12-24', '2026-12-28')
    expect(found.map(({ date }) => date)).toEqual(['2026-12-24', '2026-12-28'])
    expect(found[0]!.columns.foreign).toEqual(Float64Array.of(0.1))
    expect(await other.dates('ownership', 'tse')).toEqual(
      new Map([
        ['2026-12-24', 1],
        ['2026-12-28', 0],
        ['2026-12-29', 2],
      ]),
    )
    expect(await other.dates('institutional', 'tse')).toEqual(new Map())
  })

  it('replaces a day, and knows when the later one came', async () => {
    const page = await openPage()
    await page.save(held('tse', '2026-12-29', 0.1), 1)
    await page.save(held('tse', '2026-12-29', 0.2), 2)
    expect(await page.dates('ownership', 'tse')).toEqual(new Map([['2026-12-29', 2]]))
    const [own] = await page.sheets('ownership', 'tse', '2026-12-29', '2026-12-29')
    expect(own!.columns.foreign![0]).toBe(0.2)
  })

  it('lets go of days no condition reaches, of that exchange alone', async () => {
    const page = await openPage()
    await page.save(held('tse', '2026-01-05'), 1)
    await page.save(held('otc', '2026-01-05'), 1)
    await page.save(held('tse', '2026-12-29'), 2)
    expect([...(await page.dates('ownership', 'tse')).keys()]).toEqual(['2026-12-29'])
    expect([...(await page.dates('ownership', 'otc')).keys()]).toEqual(['2026-01-05'])
  })
})
