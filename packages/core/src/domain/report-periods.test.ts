import { describe, expect, it } from 'vitest'

import { periodAnchors, periodBounds, previousAnchor, spanWithin } from './report-periods'

describe('periodAnchors', () => {
  it('lists trading days back from the latest, skipping weekends and holidays', () => {
    // Monday 12/07: Friday 12/04 comes next; 12/03 is a made-up holiday here.
    expect(periodAnchors('d', '2026-12-07', 4, { holidays: new Set(['2026-12-03']) })).toEqual([
      '2026-12-07',
      '2026-12-04',
      '2026-12-02',
      '2026-12-01',
    ])
    // A Sunday starts from the Friday before.
    expect(periodAnchors('d', '2026-12-06', 1)).toEqual(['2026-12-04'])
  })

  it('names weeks by their first trading day and months by their 1st, across a year boundary', () => {
    expect(periodAnchors('w', '2026-12-04', 3)).toEqual(['2026-11-30', '2026-11-23', '2026-11-16'])
    // 9/28 (教師節) closed: TWSE answers that week only for 9/29 (data-sources §BFI82U).
    expect(periodAnchors('w', '2026-10-02', 2, { holidays: new Set(['2026-09-28']) })).toEqual([
      '2026-09-29',
      '2026-09-21',
    ])
    // A week with no trading at all is not listed.
    const lunarNewYear = new Set([
      '2027-02-08',
      '2027-02-09',
      '2027-02-10',
      '2027-02-11',
      '2027-02-12',
    ])
    expect(periodAnchors('w', '2027-02-17', 2, { holidays: lunarNewYear })).toEqual([
      '2027-02-15',
      '2027-02-01',
    ])
    expect(periodAnchors('m', '2027-02-10', 3)).toEqual(['2027-02-01', '2027-01-01', '2026-12-01'])
  })

  it('stops at the earliest date the source has, leaving out the partial first week or month', () => {
    expect(periodAnchors('d', '2004-04-09', 5, { earliest: '2004-04-07' })).toEqual([
      '2004-04-09',
      '2004-04-08',
      '2004-04-07',
    ])
    // The week of 4/5 and the month of April 2004 hold only the days from 4/7.
    expect(periodAnchors('w', '2004-04-20', 5, { earliest: '2004-04-07' })).toEqual([
      '2004-04-19',
      '2004-04-12',
    ])
    expect(periodAnchors('m', '2004-05-20', 5, { earliest: '2004-04-07' })).toEqual(['2004-05-01'])
  })
})

describe('periodBounds and spanWithin', () => {
  it('gives Monday to Sunday and whole months, leap years included', () => {
    expect(periodBounds('w', '2026-09-29')).toEqual({ from: '2026-09-28', to: '2026-10-04' })
    expect(periodBounds('m', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })

  it('rejects the previous week that TWSE and TPEx sometimes answer with', () => {
    // Asked for the week of Monday 12/07 before it is out, TWSE answers 11/30–12/04.
    expect(spanWithin('w', '2026-12-07', { from: '2026-11-30', to: '2026-12-04' })).toBe(false)
    expect(spanWithin('w', '2026-12-07', { from: '2026-12-07', to: '2026-12-07' })).toBe(true)
    expect(spanWithin('m', '2026-12-01', { from: '2026-11-01', to: '2026-11-30' })).toBe(false)
  })
})

describe('previousAnchor', () => {
  it('steps one period back', () => {
    expect(previousAnchor('d', '2026-12-07')).toBe('2026-12-04')
    expect(previousAnchor('w', '2026-11-30')).toBe('2026-11-23')
    expect(previousAnchor('m', '2026-01-01')).toBe('2025-12-01')
  })
})
