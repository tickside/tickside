import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Candle } from '@tickside/core/domain/candle'
import type { InstrumentId } from '@tickside/core/domain/instrument'

/** A page of the extension: its own module state over the database every page shares. */
async function openPage() {
  vi.resetModules()
  return (await import('./market-hours-db')).marketHoursDb
}
const candles = (n: number, base: number): Candle[] =>
  Array.from({ length: n }, (_, i) => ({
    time: 1_766_970_000 + i * 3600,
    open: base + 0.01,
    high: base + 0.35,
    low: base - 0.05,
    close: base + i / 100,
    volume: i * 7,
  }))

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})

describe('marketHoursDb', () => {
  it('gives another page the very bars of each stock, however many it has', async () => {
    const bars = new Map<InstrumentId, readonly Candle[]>([
      ['tse:2330', candles(3, 2135)],
      ['tse:1101', []],
      ['tse:2317', candles(2, 226.5)],
    ])
    await (await openPage()).save('tse', { bars, at: 5 })
    const other = await openPage()
    const found = await other.load('tse')
    expect(found).toEqual({ bars, at: 5 })
    // In the order they came: the most traded first.
    expect([...found!.bars.keys()]).toEqual([...bars.keys()])
    expect(await other.load('otc')).toBeNull()
  })

  it('tells when they were asked for, and keeps only the latest of an exchange', async () => {
    const page = await openPage()
    expect(await page.at('tse')).toBeNull()
    await page.save('otc', { bars: new Map([['otc:6488', candles(1, 500)]]), at: 9 })
    await page.save('tse', { bars: new Map([['tse:2330', candles(1, 2135)]]), at: 5 })
    await page.save('tse', { bars: new Map([['tse:2317', candles(1, 226)]]), at: 7 })
    expect([await page.at('tse'), await page.at('otc')]).toEqual([7, 9])
    expect([...(await page.load('tse'))!.bars.keys()]).toEqual(['tse:2317'])
  })
})
