import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { ShareholderDistribution } from '@tickside/core/domain/chips'

import {
  flushWeeks,
  hasStoredWeeks,
  loadWeek,
  markRequested,
  resetWeeks,
  saveWeek,
  wasRequested,
  weeksKey,
} from './tdcc-weeks-storage'

const week = (date: string, seed = 1): ShareholderDistribution => ({
  date,
  // Out of order on purpose: storage keeps levels by number, not by position.
  levels: Array.from({ length: 15 }, (_, i) => ({
    level: 15 - i,
    holders: (15 - i) * 100 + seed,
    shares: (15 - i) * 1_000_000,
    ratio: (15 - i) / 120,
  })),
  totalHolders: 3_343_339,
  totalShares: 25_932_000_000,
})
const byLevel = (d: ShareholderDistribution) => d.levels.toSorted((a, b) => a.level - b.level)

beforeEach(() => {
  fakeBrowser.reset()
  resetWeeks()
})

describe('TDCC weeks storage', () => {
  it('gives back every level of a week on another page, per code and per week', async () => {
    await saveWeek('2330', '2026-11-23', week('2026-11-27'))
    await flushWeeks()
    resetWeeks() // a new page: only storage remains

    const loaded = await loadWeek('2330', '2026-11-23')
    expect(loaded?.date).toBe('2026-11-27')
    expect(loaded?.levels).toEqual(byLevel(week('2026-11-27')))
    expect(loaded?.totalHolders).toBe(3_343_339)
    expect(await loadWeek('2330', '2026-11-16')).toBeUndefined()
    expect(await loadWeek('2317', '2026-11-23')).toBeUndefined()
    expect(await hasStoredWeeks('2330')).toBe(true)
    expect(await hasStoredWeeks('2317')).toBe(false)
  })

  it('does not store a week missing a level, so a partial table is never shown as complete', async () => {
    const partial = { ...week('2026-11-27'), levels: week('2026-11-27').levels.slice(1) }
    await saveWeek('2330', '2026-11-23', partial)
    await flushWeeks()
    expect(await fakeBrowser.storage.local.get(weeksKey('2330'))).toEqual({})
  })

  it('ignores a stored week whose columns are not 15 long', async () => {
    await fakeBrowser.storage.local.set({
      [weeksKey('2330')]: {
        v: 1,
        entries: {
          '2026-11-23': {
            date: '2026-11-27',
            holders: [1, 2],
            shares: [1, 2],
            ratio: [0.5, 0.5],
            totalHolders: 3,
            totalShares: 3,
          },
        },
      },
    })
    expect(await loadWeek('2330', '2026-11-23')).toBeUndefined()
  })
})

describe('requested codes', () => {
  it('remembers a request until it is withdrawn, and counts stored weeks as requested', async () => {
    fakeBrowser.reset()
    resetWeeks()
    expect(await wasRequested('2330')).toBe(false)
    await markRequested('2330', true)
    expect(await wasRequested('2330')).toBe(true)
    expect(await wasRequested('0050')).toBe(false)
    await markRequested('2330', false)
    expect(await wasRequested('2330')).toBe(false)
  })
})
