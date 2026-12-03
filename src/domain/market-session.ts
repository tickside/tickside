/**
 * TWSE/TPEx regular-session clock, evaluated in Asia/Taipei regardless of the machine's zone.
 *
 * Exchange holidays are not modelled yet: on a weekday holiday this reports a session that has no
 * trades. Polling then returns unchanged snapshots — wasteful, not wrong.
 */
export type MarketPhase = 'pre-open' | 'continuous' | 'closing-auction' | 'closed'

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

interface TaipeiClock {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
  /** Minutes since 00:00 Taipei time. */
  minutes: number
}

export function taipeiClock(at: Date): TaipeiClock {
  const shifted = new Date(at.getTime() + TAIPEI_OFFSET_MS)
  return {
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  }
}

const at = (hours: number, minutes: number) => hours * 60 + minutes

export function marketPhase(now: Date): MarketPhase {
  const { weekday, minutes } = taipeiClock(now)
  if (weekday === 0 || weekday === 6) return 'closed'
  if (minutes >= at(8, 30) && minutes < at(9, 0)) return 'pre-open'
  if (minutes >= at(9, 0) && minutes < at(13, 25)) return 'continuous'
  if (minutes >= at(13, 25) && minutes < at(13, 30)) return 'closing-auction'
  return 'closed'
}

/**
 * Whether live quotes can change. Extends a few minutes past 13:30 so the closing auction result
 * is picked up.
 */
export function isQuoteWindow(now: Date): boolean {
  const { weekday, minutes } = taipeiClock(now)
  if (weekday === 0 || weekday === 6) return false
  return minutes >= at(8, 30) && minutes <= at(13, 35)
}

/** Taipei calendar date as `YYYY-MM-DD`. */
export function taipeiDate(now: Date): string {
  return new Date(now.getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 10)
}
