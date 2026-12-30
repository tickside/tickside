import { describe, expect, it } from 'vitest'

import { judgedDay, latestSaved, sharedDay, unbrokenTo } from './days'

/** Newest first. */
const DATES = ['2026-12-30', '2026-12-29', '2026-12-28', '2026-12-25']
const all = (...days: string[]) => new Set(days)

describe('the day the market is judged on', () => {
  it('may be one before the newest, and no older', () => {
    expect(latestSaved(DATES, all('2026-12-29', '2026-12-28'))).toBe('2026-12-29')
    expect(latestSaved(DATES, all('2026-12-28', '2026-12-25'))).toBeUndefined()
  })

  it('is one that every exchange and report has come to', () => {
    expect(sharedDay(['2026-12-30', '2026-12-29'])).toBe('2026-12-29')
    expect(sharedDay([])).toBeNull()
    expect(judgedDay('2026-12-30', '2026-12-29')).toBe('2026-12-29')
    // A report may be out before the closes of the other exchange are.
    expect(judgedDay('2026-12-29', '2026-12-30')).toBe('2026-12-29')
    expect(judgedDay('2026-12-30', null)).toBe('2026-12-30')
    expect(judgedDay(null, '2026-12-30')).toBeNull()
  })

  it('has only the days without a gap behind it', () => {
    const saved = all('2026-12-29', '2026-12-28')
    expect(unbrokenTo(DATES, saved, '2026-12-29')).toBe(2)
    expect(unbrokenTo(DATES, saved, '2026-12-30')).toBe(0)
    expect(unbrokenTo(DATES, all(...DATES), '2026-12-28')).toBe(2)
    expect(unbrokenTo(DATES, all(...DATES), '2026-12-27')).toBe(0)
  })
})
