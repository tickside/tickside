import type { Candle } from '../domain/candle'
import { zonedClock } from '../domain/market'

/**
 * The average cumulative volume at each 5-minute mark of the session, over up to
 * {@link PROFILE_DAYS} trading days before `today`. `marks` are minutes since midnight in the
 * market's time zone, every 5 minutes from the open to the close (Yahoo labels intraday bars by
 * their close).
 */
export interface IntradayProfile {
  marks: number[]
  cumulative: number[]
  days: number
}

export const PROFILE_DAYS = 5
/** A day further back than this does not describe today's trading. */
const PROFILE_MAX_AGE_DAYS = 14
const MARK_MINUTES = 5

/**
 * Yahoo leaves out 5-minute bars without trades, so a thinly traded stock has fewer bars a day
 * and its window reaches further back (review 2026-12-08: 1220.TW had 9–34 bars a day). Days are
 * therefore the last {@link PROFILE_DAYS} dates with trades before `today`, within
 * {@link PROFILE_MAX_AGE_DAYS}; the oldest date in the response is left out, as it may start
 * part-way through. A mark with no bar adds nothing, as no trade did.
 */
export function intradayProfile(
  fiveMinute: readonly Candle[],
  timeZone: string,
  today: string,
  session: { open: number; close: number },
): IntradayProfile | null {
  const byDay = new Map<string, { minute: number; volume: number }[]>()
  for (const bar of fiveMinute) {
    const clock = zonedClock(new Date(bar.time * 1000), timeZone)
    if (clock.date >= today) continue
    byDay.set(clock.date, [
      ...(byDay.get(clock.date) ?? []),
      { minute: clock.minutes, volume: bar.volume },
    ])
  }
  const oldestAllowed = shiftDate(today, -PROFILE_MAX_AGE_DAYS)
  const dates = [...byDay.keys()].toSorted()
  const days = dates
    .slice(1)
    .filter((date) => date >= oldestAllowed)
    .slice(-PROFILE_DAYS)
    .map((date) => byDay.get(date)!)
  if (days.length === 0) return null
  const marks: number[] = []
  for (let m = session.open + MARK_MINUTES; m <= session.close; m += MARK_MINUTES) marks.push(m)
  const cumulative = marks.map((mark) => {
    let total = 0
    for (const bars of days) {
      for (const bar of bars) if (bar.minute <= mark) total += bar.volume
    }
    return total / days.length
  })
  return { marks, cumulative, days: days.length }
}

/**
 * Today's volume so far against the average volume by the same time of day: 2 = twice as busy.
 * Between marks the average is interpolated, except into the last one, which holds the closing
 * auction (Taiwan: no trades 13:25–13:30, then the auction): there the mark before stands.
 * `null` in the first mark of the session (the ratio swings wildly there).
 */
export function volumeRatio(
  profile: IntradayProfile,
  volume: number,
  at: number,
  timeZone: string,
): number | null {
  const minute = zonedClock(new Date(at), timeZone).minutes
  const { marks, cumulative } = profile
  if (marks.length === 0 || minute < marks[0]!) return null
  let expected = cumulative.at(-1)!
  for (let i = 0; i < marks.length - 1; i++) {
    if (minute < marks[i + 1]!) {
      const last = i + 1 === marks.length - 1
      const share = last ? 0 : (minute - marks[i]!) / (marks[i + 1]! - marks[i]!)
      expected = cumulative[i]! + (cumulative[i + 1]! - cumulative[i]!) * share
      break
    }
  }
  return expected > 0 ? volume / expected : null
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
