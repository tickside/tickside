import { describe, expect, it } from 'vitest'

import { conceptRankingStaleMs, CONCEPT_RANKING_POLL_MS } from './concept-ranking'
import { lastClosedSession, monthDay, settledAt, tradingFiguresLive } from './session-dates'

const taipei = (iso: string) => new Date(`${iso}+08:00`)

describe('lastClosedSession', () => {
  it('is today only once the 13:30 close has passed', () => {
    // Monday 2026-12-14.
    expect(lastClosedSession(taipei('2026-12-14T13:29:00'))).toBe('2026-12-11')
    expect(lastClosedSession(taipei('2026-12-14T13:30:00'))).toBe('2026-12-14')
    expect(lastClosedSession(taipei('2026-12-14T23:59:00'))).toBe('2026-12-14')
  })

  it('steps back over weekends and holidays', () => {
    expect(lastClosedSession(taipei('2026-12-13T10:00:00'))).toBe('2026-12-11')
    // Tuesday morning after a Monday holiday: Friday.
    const holidays = new Set(['2026-12-14'])
    expect(lastClosedSession(taipei('2026-12-15T09:30:00'), holidays)).toBe('2026-12-11')
    // A holiday afternoon is not a session either.
    expect(lastClosedSession(taipei('2026-12-14T15:00:00'), holidays)).toBe('2026-12-11')
  })

  it('crosses a month and a year', () => {
    // Monday morning; Friday 1/1 is New Year's Day.
    expect(lastClosedSession(taipei('2027-01-04T08:00:00'), new Set(['2027-01-01']))).toBe(
      '2026-12-31',
    )
  })
})

describe('settledAt', () => {
  it('is 13:50 Taipei: the close plus the quote padding', () => {
    expect(settledAt('2026-12-14')).toBe(taipei('2026-12-14T13:50:00').getTime())
  })
})

describe('monthDay', () => {
  it('drops the year and the leading zeros', () => {
    expect(monthDay('2026-01-05')).toBe('1/5')
    expect(monthDay('2026-12-14')).toBe('12/14')
  })
})

describe('tradingFiguresLive', () => {
  it('is the session and its padding, without the pre-open auction', () => {
    expect(tradingFiguresLive(taipei('2026-12-14T08:45:00'))).toBe(false)
    expect(tradingFiguresLive(taipei('2026-12-14T09:00:00'))).toBe(true)
    expect(tradingFiguresLive(taipei('2026-12-14T13:45:00'))).toBe(true)
    expect(tradingFiguresLive(taipei('2026-12-14T14:00:00'))).toBe(false)
    expect(tradingFiguresLive(taipei('2026-12-14T10:00:00'), new Set(['2026-12-14']))).toBe(false)
  })
})

describe('conceptRankingStaleMs', () => {
  it('does not poll in the pre-open auction, when nothing has traded', () => {
    const fetched = taipei('2026-12-14T14:00:00').getTime()
    expect(conceptRankingStaleMs(fetched, taipei('2026-12-15T08:45:00'))).toBe(Infinity)
  })

  it('polls while Taiwan stocks can move', () => {
    const now = taipei('2026-12-14T10:00:00')
    expect(conceptRankingStaleMs(now.getTime() - 1000, now)).toBe(CONCEPT_RANKING_POLL_MS)
  })

  it('keeps an answer fetched after the session settled until the next session', () => {
    const fetched = taipei('2026-12-14T14:00:00').getTime()
    expect(conceptRankingStaleMs(fetched, taipei('2026-12-14T21:00:00'))).toBe(Infinity)
    // The next morning before the pre-open: still that session's figures.
    expect(conceptRankingStaleMs(fetched, taipei('2026-12-15T08:00:00'))).toBe(Infinity)
    // The next session: polled again.
    expect(conceptRankingStaleMs(fetched, taipei('2026-12-15T09:10:00'))).toBe(
      CONCEPT_RANKING_POLL_MS,
    )
  })

  it('refetches outside the session an answer from before the last settle', () => {
    // Fetched mid-session, opened in the evening: the close is not in it yet.
    const fetched = taipei('2026-12-14T13:20:00').getTime()
    expect(conceptRankingStaleMs(fetched, taipei('2026-12-14T20:00:00'))).toBe(0)
    // Friday's answer on Monday evening.
    const friday = taipei('2026-12-11T15:00:00').getTime()
    expect(conceptRankingStaleMs(friday, taipei('2026-12-14T20:00:00'))).toBe(0)
  })
})
