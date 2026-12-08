import { describe, expect, it } from 'vitest'

import type { HolidayCalendar } from '@tickside/core/domain/market'

import type { MarketCalendars } from './calendars'
import { extrasPollInterval } from './fundamentals'

/** Taipei wall-clock time on a given date (UTC+8, no DST). */
const taipei = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`)

const none: HolidayCalendar = new Set()
const calendars: MarketCalendars = { tse: none, otc: none, fut: none, us: none }

describe('extrasPollInterval', () => {
  it('polls while a Taiwan market in the list trades', () => {
    expect(
      extrasPollInterval(['tse:2330', 'us:AAPL'], calendars, taipei('2026-12-08', '10:00')),
    ).toBe(15_000)
    // The night session keeps a futures row moving.
    expect(extrasPollInterval(['fut:WTX&'], calendars, taipei('2026-12-08', '22:30'))).toBe(15_000)
  })

  it('does not poll for US rows alone, which have none of the figures', () => {
    // 22:30 Taipei on a Tuesday: the US regular session, Taiwan stocks closed.
    expect(
      extrasPollInterval(['tse:2330', 'us:AAPL'], calendars, taipei('2026-12-08', '22:30')),
    ).toBe(false)
  })

  it('does not poll on a Taiwan holiday', () => {
    const holiday: MarketCalendars = { ...calendars, tse: new Set(['2026-12-08']) }
    expect(extrasPollInterval(['tse:2330'], holiday, taipei('2026-12-08', '10:00'))).toBe(false)
  })
})
