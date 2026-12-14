import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  loadMaBreadthHistory,
  MAX_DAYS,
  recordMaBreadth,
  type MaBreadthRecord,
} from './ma-breadth-storage'

const day = (date: string, above5 = 381): MaBreadthRecord => ({
  date,
  lines: [
    { period: 5, above: above5, below: 1590 },
    { period: 20, above: 537, below: 1455 },
    { period: 60, above: 227, below: 1770 },
  ],
})

/** `2026-01-01` plus `n` days, as `YYYY-MM-DD`. */
const nthDay = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)

beforeEach(() => {
  fakeBrowser.reset()
})

describe('ma breadth history', () => {
  it('keeps the first snapshot of a date: a later one for the same date is not written', async () => {
    expect(await recordMaBreadth(day('2026-12-11', 381))).toBe(true)
    expect(await recordMaBreadth(day('2026-12-11', 999))).toBe(false)

    const history = await loadMaBreadthHistory()
    expect(history).toHaveLength(1)
    expect(history[0]!.lines[0]).toEqual({ period: 5, above: 381, below: 1590 })
  })

  it('reads days back newest first, whatever order they were recorded in', async () => {
    await recordMaBreadth(day('2026-12-09'))
    await recordMaBreadth(day('2026-12-11'))
    await recordMaBreadth(day('2026-12-10'))
    await recordMaBreadth(day('2025-12-31'))

    expect((await loadMaBreadthHistory()).map((d) => d.date)).toEqual([
      '2026-12-11',
      '2026-12-10',
      '2026-12-09',
      '2025-12-31',
    ])
  })

  it(`keeps the newest ${MAX_DAYS} dates, dropping the oldest`, async () => {
    // Seed MAX_DAYS days directly, then record one more after them.
    const days = Object.fromEntries(
      Array.from({ length: MAX_DAYS }, (_, i) => [nthDay(i), day(nthDay(i)).lines]),
    )
    await fakeBrowser.storage.local.set({ 'ma-breadth-history': { v: 1, days } })

    expect(await recordMaBreadth(day(nthDay(MAX_DAYS)))).toBe(true)
    const history = await loadMaBreadthHistory()
    expect(history).toHaveLength(MAX_DAYS)
    expect(history[0]!.date).toBe(nthDay(MAX_DAYS))
    expect(history.at(-1)!.date).toBe(nthDay(1))
  })

  it('drops an entry in an unknown shape alone, and keeps it out when writing', async () => {
    await fakeBrowser.storage.local.set({
      'ma-breadth-history': {
        v: 1,
        days: { '2026-12-10': day('2026-12-10').lines, '2026-12-09': [{ period: 7 }] },
      },
    })
    expect((await loadMaBreadthHistory()).map((d) => d.date)).toEqual(['2026-12-10'])

    await recordMaBreadth(day('2026-12-11'))
    expect((await loadMaBreadthHistory()).map((d) => d.date)).toEqual(['2026-12-11', '2026-12-10'])
  })

  it('ignores a store from another version', async () => {
    await fakeBrowser.storage.local.set({
      'ma-breadth-history': { v: 2, days: { '2026-12-10': day('2026-12-10').lines } },
    })
    expect(await loadMaBreadthHistory()).toEqual([])
  })
})
