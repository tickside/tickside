import { describe, expect, it } from 'vitest'

import { isQuoteWindow, marketPhase, taipeiDate } from './market-session'

/** Builds an instant from Taipei wall-clock time, independent of the test machine's zone. */
const taipei = (iso: string) => new Date(`${iso}+08:00`)

describe('marketPhase', () => {
  it.each([
    ['2026-12-03T08:29', 'closed'],
    ['2026-12-03T08:30', 'pre-open'],
    ['2026-12-03T09:00', 'continuous'],
    ['2026-12-03T13:24', 'continuous'],
    ['2026-12-03T13:25', 'closing-auction'],
    ['2026-12-03T13:30', 'closed'],
    ['2026-12-05T10:00', 'closed'], // Saturday
    ['2026-12-06T10:00', 'closed'], // Sunday
  ])('%s Taipei is %s', (time, phase) => {
    expect(marketPhase(taipei(time))).toBe(phase)
  })

  it('uses Taipei time even when the UTC date differs', () => {
    // 2026-12-04 09:30 Taipei is still 2026-12-04 01:30 UTC; 00:30 Taipei Monday is Sunday in UTC.
    expect(marketPhase(new Date('2026-12-04T01:30:00Z'))).toBe('continuous')
    expect(marketPhase(new Date('2026-12-06T17:00:00Z'))).toBe('closed')
  })
})

describe('isQuoteWindow', () => {
  it('covers pre-open through a few minutes after the close', () => {
    expect(isQuoteWindow(taipei('2026-12-03T08:29'))).toBe(false)
    expect(isQuoteWindow(taipei('2026-12-03T08:30'))).toBe(true)
    expect(isQuoteWindow(taipei('2026-12-03T13:35'))).toBe(true)
    expect(isQuoteWindow(taipei('2026-12-03T13:36'))).toBe(false)
    expect(isQuoteWindow(taipei('2026-12-05T10:00'))).toBe(false)
  })
})

describe('taipeiDate', () => {
  it('rolls over at Taipei midnight, not UTC midnight', () => {
    expect(taipeiDate(new Date('2026-12-03T15:59:00Z'))).toBe('2026-12-03')
    expect(taipeiDate(new Date('2026-12-03T16:00:00Z'))).toBe('2026-12-04')
  })
})
