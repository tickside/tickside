import { describe, expect, it } from 'vitest'

import { sessionsMissing } from './market-hours'

const holidays = new Set(['2026-12-25'])
const missing = (at: string, now: string) =>
  sessionsMissing(new Date(`${at}:00+08:00`), new Date(`${now}:00+08:00`), holidays)

describe('sessionsMissing', () => {
  it('has none for bars asked for after the close until the next open', () => {
    expect(missing('2026-12-29T13:50', '2026-12-29T23:00')).toBe(0)
    expect(missing('2026-12-29T13:50', '2026-12-30T08:59')).toBe(0)
    // Over Christmas and a weekend.
    expect(missing('2026-12-24T14:30', '2026-12-28T08:00')).toBe(0)
    expect(missing('2026-12-24T14:30', '2026-12-28T09:00')).toBe(1)
  })

  it('counts a day that was not over when they were asked for', () => {
    expect(missing('2026-12-29T10:00', '2026-12-29T10:20')).toBe(1)
    expect(missing('2026-12-29T08:40', '2026-12-29T15:00')).toBe(1)
    // The closing auction may still be missing.
    expect(missing('2026-12-29T13:31', '2026-12-29T15:00')).toBe(1)
    expect(missing('2026-12-29T10:00', '2026-12-30T09:30')).toBe(2)
    expect(missing('2026-12-23T18:00', '2026-12-29T18:00')).toBe(3)
  })
})
