import { describe, expect, it } from 'vitest'

import {
  activeSession,
  regularSessions,
  isQuoteWindow,
  latestSessionDate,
  marketDate,
  MARKETS,
  sessionBounds,
  marketPhase,
  taipeiDate,
  zonedClock,
} from './market'

/** Instant from Taipei wall-clock time, independent of the test machine's zone. */
const taipei = (iso: string) => new Date(`${iso}:00+08:00`)
/** Instant from New York wall-clock time with an explicit offset (EST −05:00 / EDT −04:00). */
const newYork = (iso: string, offset: '-05:00' | '-04:00') => new Date(`${iso}:00${offset}`)

const sessionName = (venue: keyof typeof MARKETS, at: Date) =>
  activeSession(MARKETS[venue], at)?.name ?? null

describe('zonedClock', () => {
  it('reads wall-clock time in the requested zone', () => {
    const at = new Date('2026-12-03T16:30:00Z')
    expect(zonedClock(at, 'Asia/Taipei')).toEqual({ weekday: 5, minutes: 30, date: '2026-12-04' })
    expect(zonedClock(at, 'America/New_York')).toEqual({
      weekday: 4,
      minutes: 690,
      date: '2026-12-03',
    })
  })
})

describe('Taiwan stocks', () => {
  it.each([
    ['2026-12-03T08:59', null],
    ['2026-12-03T09:00', '盤中'],
    ['2026-12-03T13:29', '盤中'],
    ['2026-12-03T13:30', null],
    ['2026-12-05T10:00', null], // Saturday
  ])('%s Taipei -> %s', (time, name) => {
    expect(sessionName('tse', taipei(time))).toBe(name)
  })

  it('polls from the 08:30 pre-open auction until Yahoo has had time to post the close', () => {
    expect(isQuoteWindow('tse', taipei('2026-12-03T08:29'))).toBe(false)
    expect(isQuoteWindow('tse', taipei('2026-12-03T08:30'))).toBe(true)
    // Yahoo posted 2454's closing auction at 13:44 on 2026-12-10.
    expect(isQuoteWindow('otc', taipei('2026-12-03T13:45'))).toBe(true)
    expect(isQuoteWindow('otc', taipei('2026-12-03T13:49'))).toBe(true)
    expect(isQuoteWindow('otc', taipei('2026-12-03T13:50'))).toBe(false)
  })
})

describe('TAIEX futures', () => {
  it.each([
    ['2026-12-03T08:45', '日盤'],
    ['2026-12-03T13:44', '日盤'],
    ['2026-12-03T14:00', null],
    ['2026-12-03T15:00', '夜盤'],
    ['2026-12-03T23:59', '夜盤'],
    ['2026-12-04T04:59', '夜盤'], // Thursday's night session, after midnight
    ['2026-12-04T05:00', null],
    ['2026-12-05T02:00', '夜盤'], // Saturday early morning = Friday's night session
    ['2026-12-05T15:00', null], // no Saturday night session
    ['2026-12-07T02:00', null], // Monday early morning: Sunday had no session
  ])('%s Taipei -> %s', (time, name) => {
    expect(sessionName('fut', taipei(time))).toBe(name)
  })
})

describe('US stocks', () => {
  it('follows New York time across daylight saving', () => {
    // Winter (EST, UTC−5): 09:30 New York = 22:30 Taipei
    expect(sessionName('us', newYork('2026-12-03T09:30', '-05:00'))).toBe('盤中')
    expect(sessionName('us', newYork('2026-12-03T09:29', '-05:00'))).toBeNull()
    // Summer (EDT, UTC−4): 09:30 New York = 21:30 Taipei
    expect(sessionName('us', newYork('2026-07-08T09:30', '-04:00'))).toBe('盤中')
    expect(sessionName('us', taipei('2026-07-08T21:29'))).toBeNull()
  })

  it('keeps polling 20 minutes after the close for the delayed feed', () => {
    expect(isQuoteWindow('us', newYork('2026-12-03T16:19', '-05:00'))).toBe(true)
    expect(isQuoteWindow('us', newYork('2026-12-03T16:20', '-05:00'))).toBe(false)
  })
})

describe('US extended hours (us-extended-hours-frontier §2.1)', () => {
  const us = MARKETS.us
  // 2026-11-26 is Thanksgiving (Thursday).
  const holidays = new Set(['2026-11-26'])
  const extended = (at: Date) => activeSession(us, at, { holidays, extended: true })?.name ?? null
  const label = (at: Date) => marketPhase(us, at, holidays, { extended: true })
  const padded = (at: Date) =>
    activeSession(us, at, { extended: true, padding: us.quotePadding })?.name ?? null

  it('runs pre-market, regular, post-market and overnight, with a pause at 20:00', () => {
    expect(extended(newYork('2026-12-08T04:00', '-05:00'))).toBe('盤前')
    expect(extended(newYork('2026-12-08T09:30', '-05:00'))).toBe('盤中')
    expect(extended(newYork('2026-12-08T16:00', '-05:00'))).toBe('盤後')
    expect(extended(newYork('2026-12-08T20:30', '-05:00'))).toBeNull()
    expect(extended(newYork('2026-12-08T21:00', '-05:00'))).toBe('夜間')
    expect(extended(newYork('2026-12-09T03:59', '-05:00'))).toBe('夜間')
  })

  it('opens the week Sunday 21:00 and closes it Friday 20:00', () => {
    expect(extended(newYork('2026-12-06T21:00', '-05:00'))).toBe('夜間')
    expect(extended(newYork('2026-12-07T02:00', '-05:00'))).toBe('夜間')
    expect(extended(newYork('2026-12-06T20:59', '-05:00'))).toBeNull()
    // No overnight session on Friday evening, nor after midnight into Saturday.
    expect(extended(newYork('2026-12-11T19:59', '-05:00'))).toBe('盤後')
    expect(extended(newYork('2026-12-11T21:00', '-05:00'))).toBeNull()
    expect(extended(newYork('2026-12-12T02:00', '-05:00'))).toBeNull()
  })

  it('skips the overnight session on a holiday’s eve and runs it on the holiday evening', () => {
    // Wednesday evening before Thanksgiving: post-market until 20:00, then nothing.
    expect(extended(newYork('2026-11-25T21:00', '-05:00'))).toBeNull()
    expect(extended(newYork('2026-11-26T02:00', '-05:00'))).toBeNull()
    expect(extended(newYork('2026-11-26T10:00', '-05:00'))).toBeNull()
    // Thanksgiving evening opens Friday's trade date.
    expect(extended(newYork('2026-11-26T21:00', '-05:00'))).toBe('夜間')
  })

  it('reads the opening on New York time in the week daylight saving ends', () => {
    // Sunday 2026-11-01: clocks fell back at 02:00. 21:00 EST that evening = 10:00 Taipei Monday.
    expect(extended(taipei('2026-11-02T10:00'))).toBe('夜間')
    expect(extended(taipei('2026-11-02T09:59'))).toBeNull()
  })

  it('keeps the day, polling and charts on the regular session unless asked', () => {
    expect(regularSessions(us).map((s) => s.name)).toEqual(['盤中'])
    expect(activeSession(us, newYork('2026-12-08T05:00', '-05:00'))).toBeNull()
    expect(isQuoteWindow('us', newYork('2026-12-08T05:00', '-05:00'))).toBe(false)
    expect(
      isQuoteWindow('us', newYork('2026-12-08T05:00', '-05:00'), undefined, { extended: true }),
    ).toBe(true)
    expect(sessionBounds(us, newYork('2026-12-08T17:00', '-05:00'))).toBeNull()
  })

  it('names the session running, not a padded neighbour', () => {
    expect(padded(newYork('2026-12-08T09:27', '-05:00'))).toBe('盤前')
    expect(padded(newYork('2026-12-08T20:10', '-05:00'))).toBe('盤後')
  })

  it('does not name extended sessions by default: the regular close is what shows', () => {
    expect(marketPhase(us, newYork('2026-12-08T05:00', '-05:00'), holidays)).toEqual({
      trading: false,
      label: '未開盤',
    })
    expect(marketPhase(us, newYork('2026-12-08T17:00', '-05:00'), holidays).label).toBe('收盤')
  })

  it('labels extended sessions without calling them trading', () => {
    expect(label(newYork('2026-12-08T05:00', '-05:00'))).toEqual({
      trading: false,
      label: '盤前',
      extended: true,
    })
    expect(label(newYork('2026-12-08T10:00', '-05:00'))).toEqual({ trading: true, label: '盤中' })
    expect(label(newYork('2026-12-08T20:30', '-05:00')).label).toBe('收盤')
    expect(label(newYork('2026-12-06T21:30', '-05:00')).label).toBe('夜間')
    expect(label(newYork('2026-12-12T10:00', '-05:00')).label).toBe('休市')
  })
})

describe('taipeiDate', () => {
  it('rolls over at Taipei midnight, not UTC midnight', () => {
    expect(taipeiDate(new Date('2026-12-03T15:59:00Z'))).toBe('2026-12-03')
    expect(taipeiDate(new Date('2026-12-03T16:00:00Z'))).toBe('2026-12-04')
  })
})

describe('sessionBounds', () => {
  it('spans the Taiwan session for a bar inside it', () => {
    expect(sessionBounds(MARKETS.tse, taipei('2026-12-03T10:17'))).toEqual({
      start: taipei('2026-12-03T09:00'),
      end: taipei('2026-12-03T13:30'),
    })
  })

  it('includes the final 13:30 bar', () => {
    expect(sessionBounds(MARKETS.tse, taipei('2026-12-03T13:30'))?.end).toEqual(
      taipei('2026-12-03T13:30'),
    )
  })

  it('spans a night session across midnight', () => {
    expect(sessionBounds(MARKETS.fut, taipei('2026-12-04T02:00'))).toEqual({
      start: taipei('2026-12-03T15:00'),
      end: taipei('2026-12-04T05:00'),
    })
  })

  it('follows New York time for US bars', () => {
    expect(sessionBounds(MARKETS.us, newYork('2026-12-03T11:00', '-05:00'))).toEqual({
      start: newYork('2026-12-03T09:30', '-05:00'),
      end: newYork('2026-12-03T16:00', '-05:00'),
    })
  })

  it('is null outside sessions', () => {
    expect(sessionBounds(MARKETS.tse, taipei('2026-12-03T14:00'))).toBeNull()
  })
})

describe('holidays', () => {
  const twHolidays = new Set(['2026-12-25'])

  it('has no session on a holiday', () => {
    expect(
      activeSession(MARKETS.tse, taipei('2026-12-25T10:00'), { holidays: twHolidays }),
    ).toBeNull()
    expect(isQuoteWindow('tse', taipei('2026-12-25T10:00'), twHolidays)).toBe(false)
    expect(isQuoteWindow('tse', taipei('2026-12-24T10:00'), twHolidays)).toBe(true)
  })

  it('assigns a night session to the day it opened', () => {
    // Evening of the holiday: no night session; early morning after the holiday likewise.
    expect(
      activeSession(MARKETS.fut, taipei('2026-12-25T20:00'), { holidays: twHolidays }),
    ).toBeNull()
    expect(
      activeSession(MARKETS.fut, taipei('2026-12-26T02:00'), { holidays: twHolidays }),
    ).toBeNull()
    // The night session that opened the evening before the holiday still runs past midnight.
    expect(
      activeSession(MARKETS.fut, taipei('2026-12-25T02:00'), { holidays: twHolidays })?.name,
    ).toBe('夜盤')
  })

  it('checks holidays in the market time zone', () => {
    // 2026-11-26 is Thanksgiving in New York; 22:30 Taipei that day is 09:30 New York.
    const us = new Set(['2026-11-26'])
    expect(isQuoteWindow('us', newYork('2026-11-26T10:00', '-05:00'), us)).toBe(false)
    expect(isQuoteWindow('us', newYork('2026-11-27T10:00', '-05:00'), us)).toBe(true)
  })
})

describe('marketPhase', () => {
  const holidays = new Set(['2026-12-25'])
  const phase = (venue: 'tse' | 'fut' | 'us', at: Date) =>
    marketPhase(MARKETS[venue], at, holidays).label

  it('names the session while trading', () => {
    expect(phase('tse', taipei('2026-12-03T10:00'))).toBe('盤中')
    expect(phase('fut', taipei('2026-12-03T20:00'))).toBe('夜盤')
    // Saturday 02:00 still belongs to Friday's night session.
    expect(phase('fut', taipei('2026-12-05T02:00'))).toBe('夜盤')
  })

  it('distinguishes before the open, after the close and non-trading days', () => {
    expect(phase('tse', taipei('2026-12-03T08:00'))).toBe('未開盤')
    expect(phase('tse', taipei('2026-12-03T14:00'))).toBe('收盤')
    expect(phase('fut', taipei('2026-12-03T14:00'))).toBe('收盤')
    expect(phase('tse', taipei('2026-12-06T10:00'))).toBe('休市')
    expect(phase('tse', taipei('2026-12-25T10:00'))).toBe('休市')
    // Extended sessions are named only on request (below).
    expect(phase('us', newYork('2026-12-03T08:00', '-05:00'))).toBe('未開盤')
    expect(phase('us', newYork('2026-12-03T03:00', '-05:00'))).toBe('未開盤')
  })
})

describe('marketDate', () => {
  it('dates a futures night with the next trading day, as daily bars do', () => {
    expect(marketDate('fut', taipei('2026-12-07T14:00'))).toBe('2026-12-07')
    expect(marketDate('fut', taipei('2026-12-07T15:00'))).toBe('2026-12-08')
    expect(marketDate('fut', taipei('2026-12-08T02:00'))).toBe('2026-12-08')
    // Friday night belongs to Monday.
    expect(marketDate('fut', taipei('2026-12-04T20:00'))).toBe('2026-12-07')
    expect(marketDate('fut', taipei('2026-12-05T03:00'))).toBe('2026-12-07')
  })

  it('is the local calendar date elsewhere', () => {
    expect(marketDate('tse', taipei('2026-12-07T20:00'))).toBe('2026-12-07')
    // 22:30 in Taipei is 09:30 in New York, the same day.
    expect(marketDate('us', taipei('2026-12-08T01:00'))).toBe('2026-12-07')
  })

  it('dates the US overnight session with the next trading day (ADR 0016)', () => {
    // Taipei 09:00 is New York 20:00, still Monday's 盤後; 10:00 is 21:00, Tuesday's overnight.
    expect(marketDate('us', taipei('2026-12-08T09:59'))).toBe('2026-12-07')
    expect(marketDate('us', taipei('2026-12-08T10:00'))).toBe('2026-12-08')
    // Past midnight in New York (Taipei 14:00 = 01:00) the overnight is still Tuesday's.
    expect(marketDate('us', taipei('2026-12-08T14:00'))).toBe('2026-12-08')
    // Sunday 21:00 New York (Taipei Monday 10:00) opens Monday's overnight session; Sunday
    // 20:00 is still the weekend's, dated Sunday.
    expect(marketDate('us', taipei('2026-12-07T10:00'))).toBe('2026-12-07')
    expect(marketDate('us', taipei('2026-12-07T09:00'))).toBe('2026-12-06')
  })
})

describe('latestSessionDate', () => {
  it('is today from the open on, and the trading day before until then', () => {
    expect(latestSessionDate('tse', taipei('2026-12-22T08:59'))).toBe('2026-12-21')
    expect(latestSessionDate('tse', taipei('2026-12-22T09:00'))).toBe('2026-12-22')
    expect(latestSessionDate('tse', taipei('2026-12-22T23:00'))).toBe('2026-12-22')
  })

  it('steps over weekends and holidays', () => {
    expect(latestSessionDate('tse', taipei('2026-12-20T12:00'))).toBe('2026-12-18')
    const holidays = new Set(['2026-12-21', '2026-12-22'])
    expect(latestSessionDate('tse', taipei('2026-12-22T12:00'), holidays)).toBe('2026-12-18')
  })

  it('dates futures as their bars: the night is the next trading day’s', () => {
    // Between the day session's close (13:45) and the night's open (15:00).
    expect(latestSessionDate('fut', taipei('2026-12-22T14:50'))).toBe('2026-12-22')
    expect(latestSessionDate('fut', taipei('2026-12-22T15:00'))).toBe('2026-12-23')
    // Saturday noon, after Friday's night.
    expect(latestSessionDate('fut', taipei('2026-12-19T12:00'))).toBe('2026-12-21')
  })

  it('is the US regular session, by New York’s date', () => {
    expect(latestSessionDate('us', taipei('2026-12-22T14:00'))).toBe('2026-12-21')
    expect(latestSessionDate('us', taipei('2026-12-22T22:30'))).toBe('2026-12-22')
    expect(latestSessionDate('us', taipei('2026-12-23T02:00'))).toBe('2026-12-22')
  })
})
