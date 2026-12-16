import { describe, expect, it } from 'vitest'

import type { TradingNotices } from '@tickside/core/services/trading-notices'

import {
  hasTodaysNotices,
  hasTodaysWarningLists,
  noticePhase,
  noticeRefetchMs,
} from './trading-notices'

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
  unread: [],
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

describe('hasTodaysWarningLists', () => {
  it('waits until both 注意累計 lists count to today', () => {
    const lists = (tse: string | null, otc: string | null) =>
      notices({
        warningLists: [
          { market: 'tse', date: tse },
          { market: 'otc', date: otc },
        ],
      })
    expect(hasTodaysWarningLists(lists('2026-12-10', '2026-12-10'))).toBe(true)
    expect(hasTodaysWarningLists(lists('2026-12-10', '2026-12-09'))).toBe(false)
    // TPEx's empty list has no date: not known to be today's.
    expect(hasTodaysWarningLists(lists('2026-12-10', null))).toBe(false)
    expect(hasTodaysWarningLists(notices({ warningLists: [] }))).toBe(false)
  })

  it('does not take a failed list as arrived', () => {
    expect(
      hasTodaysWarningLists(
        notices({
          warningLists: [
            { market: 'tse', date: '2026-12-10' },
            { market: 'otc', date: null, failed: '[tpex] http: 503' },
          ],
        }),
      ),
    ).toBe(false)
  })
})

describe('noticeRefetchMs', () => {
  const evening = { trading: true, phase: 'after' as const }
  const todays = [
    { market: 'tse' as const, date: '2026-12-10' },
    { market: 'otc' as const, date: '2026-12-10' },
  ]
  const yesterday = notices({
    attention: [{ id: 'tse:2330', reason: '', announced: '2026-12-09' }],
    warningLists: todays,
  })
  const announced = notices({
    attention: [
      { id: 'tse:2330', reason: '', announced: '2026-12-10' },
      { id: 'otc:6488', reason: '', announced: '2026-12-10' },
    ],
  })

  it('keeps asking on a trading evening until the 注意累計 lists are today’s as well', () => {
    expect(noticeRefetchMs({ ...announced, warningLists: todays }, evening)).toBe(false)
    expect(
      noticeRefetchMs(
        {
          ...announced,
          warningLists: [
            { market: 'tse', date: '2026-12-10' },
            { market: 'otc', date: '2026-12-09' },
          ],
        },
        evening,
      ),
    ).toBe(30 * 60_000)
    expect(
      noticeRefetchMs(
        {
          ...announced,
          warningLists: [
            { market: 'tse', date: '2026-12-10' },
            { market: 'otc', date: null },
          ],
        },
        evening,
      ),
    ).toBe(30 * 60_000)
  })

  it('retries a failed 注意累計 list soon, though the market’s other lists arrived', () => {
    const failed = {
      ...announced,
      warningLists: [todays[0]!, { market: 'otc' as const, date: null, failed: 'x' }],
    }
    expect(noticeRefetchMs(failed, evening)).toBe(5 * 60_000)
    expect(noticeRefetchMs(failed, { trading: true, phase: 'before' })).toBe(5 * 60_000)
  })

  it('asks again every half hour, any time, while rows of a list could not be read', () => {
    const unread = {
      ...announced,
      warningLists: todays,
      unread: [
        { source: 'twse', list: 'announcement/punish', reason: 'x', market: 'tse' as const },
      ],
    }
    expect(noticeRefetchMs(unread, evening)).toBe(30 * 60_000)
    expect(noticeRefetchMs(unread, { trading: false, phase: 'after' })).toBe(30 * 60_000)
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
