import { describe, expect, it } from 'vitest'

import { latestFuturesSession, MARKETS, preOpenSession } from './market'

/** Taipei wall-clock time on a given date (UTC+8, no DST). */
const taipei = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`)

describe('latestFuturesSession', () => {
  it('names the session in progress', () => {
    expect(latestFuturesSession(taipei('2026-12-08', '10:00')).name).toBe('日盤')
    expect(latestFuturesSession(taipei('2026-12-08', '20:00')).name).toBe('夜盤')
    expect(latestFuturesSession(taipei('2026-12-09', '03:00')).name).toBe('夜盤')
  })

  it('names the session that ended last between sessions', () => {
    // After the day close, before the night opens.
    expect(latestFuturesSession(taipei('2026-12-08', '14:30')).name).toBe('日盤')
    // After the night close, before the day opens (pre-open included).
    expect(latestFuturesSession(taipei('2026-12-09', '06:00')).name).toBe('夜盤')
    expect(latestFuturesSession(taipei('2026-12-09', '08:40')).name).toBe('夜盤')
    // The weekend after Friday night, through Monday's pre-open.
    expect(latestFuturesSession(taipei('2026-12-12', '14:30')).name).toBe('夜盤')
    expect(latestFuturesSession(taipei('2026-12-14', '08:00')).name).toBe('夜盤')
  })

  it('reads a weekday holiday as the night of its eve', () => {
    // Wednesday 12/9 a holiday: Tuesday's night ran into it, nothing traded since.
    const holidays = new Set(['2026-12-09'])
    expect(latestFuturesSession(taipei('2026-12-09', '10:00'), holidays).name).toBe('夜盤')
    expect(latestFuturesSession(taipei('2026-12-09', '14:30'), holidays).name).toBe('夜盤')
    // Without the calendar the same hours read as a weekday.
    expect(latestFuturesSession(taipei('2026-12-09', '10:00')).name).toBe('日盤')
    // The night on the holiday's eve still counts while it runs.
    expect(latestFuturesSession(taipei('2026-12-09', '03:00'), holidays).name).toBe('夜盤')
  })
})

describe('preOpenSession', () => {
  const fut = MARKETS.fut

  it('names the session inside its pre-open padding', () => {
    expect(preOpenSession(fut, taipei('2026-12-08', '14:50'))?.name).toBe('夜盤')
    expect(preOpenSession(fut, taipei('2026-12-09', '08:35'))?.name).toBe('日盤')
  })

  it('is null in a session, after it, before the padding, and on a holiday', () => {
    expect(preOpenSession(fut, taipei('2026-12-08', '15:00'))).toBeNull()
    expect(preOpenSession(fut, taipei('2026-12-08', '13:50'))).toBeNull()
    expect(preOpenSession(fut, taipei('2026-12-08', '14:40'))).toBeNull()
    expect(preOpenSession(fut, taipei('2026-12-12', '08:35'))).toBeNull()
    expect(preOpenSession(fut, taipei('2026-12-09', '08:35'), new Set(['2026-12-09']))).toBeNull()
  })
})
