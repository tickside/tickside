import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const NOW = Date.parse('2026-12-16T18:00:00+08:00')
const DAY = 86_400_000
const record = (asOf: string, at: number, data = asOf, asked = at) => ({ data, asOf, at, asked })
const page = async () => {
  vi.resetModules()
  return (await import('./post-close-db')).postCloseDb
}

describe('postCloseDb', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  })

  it('keeps one record of each, which the next page finds', async () => {
    const popup = await page()
    await popup.save('margin:tse:2330', 1, record('2026-12-21', NOW - DAY), NOW)
    await popup.save('margin:tse:2330', 1, record('2026-12-22', NOW), NOW)
    await popup.save('margin:tse:2317', 1, record('2026-12-21', NOW), NOW)
    const later = await page()
    expect(await later.load('margin:tse:2330', 1)).toMatchObject(record('2026-12-22', NOW))
    expect((await later.load('margin:tse:2317', 1))?.asOf).toBe('2026-12-21')
    expect(await later.load('brokers:tse:2330', 1)).toBeUndefined()
  })

  it('never lets one page put an older day over what another page kept', async () => {
    const [popup, panel] = [await page(), await page()]
    await Promise.all([
      popup.save('margin:tse:2330', 1, record('2026-12-22', NOW), NOW),
      panel.save('margin:tse:2330', 1, record('2026-12-21', NOW + 5), NOW),
    ])
    // The newer day stays, with its own time, and with when the source was last asked.
    expect(await popup.load('margin:tse:2330', 1)).toMatchObject(
      record('2026-12-22', NOW, '2026-12-22', NOW + 5),
    )
  })

  it('takes a correction of the same day, but not an earlier answer about it', async () => {
    const db = await page()
    await db.save('margin:tse:2330', 1, record('2026-12-22', NOW, 'first'), NOW)
    await db.save('margin:tse:2330', 1, record('2026-12-22', NOW + 5, 'corrected'), NOW + 9)
    await db.save('margin:tse:2330', 1, record('2026-12-22', NOW + 1, 'slow'), NOW + 9)
    expect((await db.load('margin:tse:2330', 1))?.data).toBe('corrected')
  })

  it('has nothing in another shape, and replaces it whatever its day', async () => {
    const db = await page()
    await db.save('margin:tse:2330', 1, record('2026-12-22', NOW, 'old shape'), NOW)
    expect(await db.load('margin:tse:2330', 2)).toBeUndefined()
    await db.save('margin:tse:2330', 2, record('2026-12-21', NOW, 'new shape'), NOW)
    expect((await db.load('margin:tse:2330', 2))?.data).toBe('new shape')
  })

  it('neither has nor keeps what was asked for while the clock was ahead', async () => {
    const db = await page()
    const tomorrow = Date.now() + DAY
    await db.save('margin:tse:2330', 1, record('2026-12-22', tomorrow, 'ahead'), tomorrow)
    expect(await db.load('margin:tse:2330', 1)).toBeUndefined()
    await db.save('margin:tse:2330', 1, record('2026-12-22', NOW, 'right'))
    expect((await db.load('margin:tse:2330', 1))?.data).toBe('right')
  })

  it('drops those not asked for in a week', async () => {
    const db = await page()
    await db.save('margin:tse:1101', 1, record('a', NOW - 8 * DAY), NOW - 8 * DAY)
    await db.save('margin:tse:1102', 1, record('a', NOW - 8 * DAY, 'a', NOW - DAY), NOW - 8 * DAY)
    await db.save('margin:tse:2330', 1, record('a', NOW), NOW)
    expect(await db.load('margin:tse:1101', 1)).toBeUndefined()
    expect(await db.load('margin:tse:1102', 1)).toBeDefined()
  })

  it('keeps what replaces one that was not asked for in a week', async () => {
    const db = await page()
    await db.save('margin:tse:2330', 1, record('2026-12-08', NOW - 8 * DAY), NOW - 8 * DAY)
    await db.save('margin:tse:2330', 1, record('2026-12-16', NOW), NOW)
    expect((await db.load('margin:tse:2330', 1))?.asOf).toBe('2026-12-16')
  })
})
