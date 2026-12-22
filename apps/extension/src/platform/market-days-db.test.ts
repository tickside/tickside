import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ListingVenue, MarketDay, MarketDayStore } from '@tickside/core/domain/market-day'

/** A page of the extension: its own module state over the database every page shares. */
async function openPage(): Promise<MarketDayStore> {
  vi.resetModules()
  return (await import('./market-days-db')).marketDaysDb
}

const day = (venue: ListingVenue, date: string, close = 10): MarketDay => {
  const prices = Float64Array.of(close, NaN)
  return {
    venue,
    date,
    codes: ['2330', '00625K'],
    open: prices,
    high: prices,
    low: prices,
    close: prices,
    volume: Float64Array.of(1000, 0),
    turnover: Float64Array.of(10_000, 0),
  }
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})

describe('marketDaysDb', () => {
  it('gives another page back exactly what one saved', async () => {
    const saved = day('tse', '2026-12-21', 47.65)
    await (await openPage()).saveDay(saved, 'final')
    // `toEqual` tells NaN (no trade) from 0, and a typed array from a plain one.
    const [read] = await (await openPage()).days('tse', '2026-12-21', '2026-12-21')
    expect(read).toEqual({ ...saved, state: 'final' })
  })

  it('reads a range oldest first, both ends in, one exchange only', async () => {
    const db = await openPage()
    for (const date of ['2026-12-21', '2026-12-16', '2026-12-18', '2026-12-17']) {
      await db.saveDay(day('tse', date), 'final')
    }
    await db.saveDay(day('otc', '2026-12-17'), 'final')
    const dates = (await db.days('tse', '2026-12-17', '2026-12-21')).map((d) => d.date)
    expect(dates).toEqual(['2026-12-17', '2026-12-18', '2026-12-21'])
  })

  it('tells saved dates from closed ones, per exchange', async () => {
    const db = await openPage()
    await db.saveDay(day('tse', '2026-10-22'), 'final')
    await db.saveClosed('tse', '2026-10-23')
    await db.saveClosed('otc', '2026-10-26')
    expect(await db.dates('tse')).toEqual(
      new Map([
        ['2026-10-22', 'final'],
        ['2026-10-23', 'closed'],
      ]),
    )
    expect([...(await db.dates('otc'))]).toEqual([['2026-10-26', 'closed']])
  })

  it('replaces an early day by its final figures', async () => {
    const db = await openPage()
    await db.saveDay(day('tse', '2026-12-21', 10), 'early')
    await db.saveDay(day('tse', '2026-12-18'), 'final')
    await db.saveDay(day('otc', '2026-12-18'), 'early')
    const states = async () => Object.fromEntries(await db.dates('tse'))
    expect(await states()).toEqual({ '2026-12-18': 'final', '2026-12-21': 'early' })
    await db.saveDay(day('tse', '2026-12-21', 11), 'final')
    expect(await states()).toEqual({ '2026-12-18': 'final', '2026-12-21': 'final' })
    const saved = await db.days('tse', '2026-12-21', '2026-12-21')
    expect(saved.map((d) => d.close[0])).toEqual([11])
  })

  it('keeps one adjustment record per exchange, the last one saved', async () => {
    const db = await openPage()
    expect(await db.adjustments('tse')).toBeNull()
    const event = { code: '2330', date: '2026-12-10', before: 2000, reference: 1995 }
    await db.saveAdjustments('tse', { from: '2026-12-01', to: '2026-12-10', events: [] })
    await db.saveAdjustments('tse', { from: '2026-12-01', to: '2026-12-21', events: [event] })
    expect(await db.adjustments('tse')).toEqual({
      from: '2026-12-01',
      to: '2026-12-21',
      events: [event],
    })
    expect(await db.adjustments('otc')).toBeNull()
  })

  it('does not hold up a newer version, and opens again after it lets go', async () => {
    const db = await openPage()
    await db.saveDay(day('tse', '2026-12-21'), 'final')
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('tickside-market-days')
      request.addEventListener('success', () => resolve())
      request.addEventListener('blocked', () => reject(new Error('blocked by the open page')))
    })
    expect((await db.dates('tse')).size).toBe(0)
  })

  it('tries to open again after failing to', async () => {
    const working = indexedDB
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('no storage')
      },
    })
    const db = await openPage()
    await expect(db.dates('tse')).rejects.toThrow('no storage')
    vi.stubGlobal('indexedDB', working)
    expect((await db.dates('tse')).size).toBe(0)
  })
})
