import type { Venue } from './instrument'

export type CandlePeriod = '1m' | '5m' | '15m' | '30m' | '60m' | 'd' | 'w' | 'm'

/**
 * Which end of its span Yahoo labels an intraday bar by (verified 2026-12-10 for 1, 5 and 60
 * minutes, data-sources §2.1): Taiwan stocks and futures by the close (the first 1-minute bars
 * are 09:01 and 08:46), US stocks by the start (the first is 09:30 with the opening auction's
 * volume; a last 16:00 bar marks the close with no volume).
 */
export function intradayBarLabel(venue: Venue): 'start' | 'end' {
  return venue === 'us' ? 'start' : 'end'
}

export interface Candle {
  /**
   * Epoch seconds (UTC). Intraday bars carry the time Yahoo labels them by: the close for Taiwan
   * stocks and futures, the start for US stocks (`intradayBarLabel`);
   * the last bar may still be forming (data-sources.md §2.1). For daily and longer bars read only
   * the date in the market's time zone.
   */
  time: number
  open: number
  high: number
  low: number
  close: number
  /** In the market's `volumeUnit` (張, 口, 股); indices in the source's own unit. */
  volume: number
}

/** The week (its Monday, `YYYY-MM-DD`) or month (`YYYY-MM`) that a local date falls in. */
export function periodKey(date: string, period: 'w' | 'm'): string {
  if (period === 'm') return date.slice(0, 7)
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}

/** Daily bars as traded and the changes of their price scale; small enough to store. */
export interface DailyHistory {
  date: string[]
  /** Only the whole market's days have it; what was stored for single stocks does not. */
  open?: number[]
  high: number[]
  low: number[]
  close: number[]
  volume: number[]
  /** Multipliers for the prices before each date, oldest first. */
  rescales: { date: string; factor: number }[]
}
