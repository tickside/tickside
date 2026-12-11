import { describe, expect, it } from 'vitest'

import type { TradingNotices } from '@tickside/core/services/trading-notices'

import { hasTodaysNotices, noticePhase, noticeRefetchMs } from './trading-notices'

const at = (iso: string) => new Date(`${iso}+08:00`)

describe('noticePhase', () => {
  it('splits a trading day at the publication time', () => {
    expect(noticePhase(at('2026-12-10T13:30:00'))).toEqual({
      date: '2026-12-10',
      trading: true,
      phase: 'before',
    })
    expect(noticePhase(at('2026-12-10T23:00:00')).phase).toBe('after')
  })

  it('has nothing to wait for on a weekend or a holiday', () => {
    expect(noticePhase(at('2026-12-12T09:00:00')).phase).toBe('after')
    expect(noticePhase(at('2026-12-10T09:00:00'), new Set(['2026-12-10'])).phase).toBe('after')
  })
})

const notices = (over: Partial<TradingNotices>): TradingNotices => ({
  date: '2026-12-10',
  attention: [],
  dispositions: [],
  warnings: [],
  warningLists: [],
  failed: [],
  ...over,
})

describe('hasTodaysNotices', () => {
  const today = { reason: '', announced: '2026-12-10' }
  const yesterday = { reason: '', announced: '2026-12-09' }

  it('waits until both markets list something announced today', () => {
    expect(hasTodaysNotices(notices({ attention: [{ id: 'tse:2330', ...yesterday }] }))).toBe(false)
    expect(hasTodaysNotices(notices({ attention: [{ id: 'tse:2330', ...today }] }))).toBe(false)
    expect(
      hasTodaysNotices(
        notices({
          attention: [
            { id: 'tse:2330', ...today },
            { id: 'otc:6488', ...today },
          ],
        }),
      ),
    ).toBe(true)
  })

  it('counts a disposition announced today, and not a failed market as arrived', () => {
    const disposition = {
      id: 'otc:5490' as const,
      ...today,
      from: '2026-12-11',
      to: '2026-12-17',
      measure: '第一次處置',
      matchEveryMinutes: 2,
    }
    expect(
      hasTodaysNotices(
        notices({
          attention: [{ id: 'tse:2330', ...today }],
          dispositions: [disposition],
        }),
      ),
    ).toBe(true)
    expect(
      hasTodaysNotices(
        notices({
          attention: [{ id: 'tse:2330', ...today }],
          failed: [{ market: 'otc', reason: 'x' }],
        }),
      ),
    ).toBe(false)
  })
})

describe('noticeRefetchMs', () => {
  const evening = { trading: true, phase: 'after' as const }
  const yesterday = notices({
    attention: [{ id: 'tse:2330', reason: '', announced: '2026-12-09' }],
  })

  it('asks again on a trading evening until today’s lists are out', () => {
    expect(noticeRefetchMs(yesterday, evening)).toBe(30 * 60_000)
    expect(noticeRefetchMs(yesterday, { trading: true, phase: 'before' })).toBe(false)
  })

  it('does not poll a weekend, which announces nothing', () => {
    const saturday = { ...yesterday, date: '2026-12-12' }
    expect(noticeRefetchMs(saturday, { trading: false, phase: 'after' })).toBe(false)
  })

  it('retries a failed market soon, whatever the phase', () => {
    const failed = notices({ failed: [{ market: 'otc', reason: '[tpex] http: 503' }] })
    expect(noticeRefetchMs(failed, { trading: true, phase: 'before' })).toBe(5 * 60_000)
    expect(noticeRefetchMs(failed, { trading: false, phase: 'after' })).toBe(5 * 60_000)
  })
})
