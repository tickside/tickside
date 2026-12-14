import type { Candle } from '../domain/candle'
import { taipeiDate } from '../domain/market'

/**
 * The Taiwan session whose close-to-close change of an index was `change` (a ratio): for figures
 * a source publishes without a date but with that day's index move beside them (CMoney's
 * relative change, data-sources §18). Only the last `lookback` sessions are considered, since such
 * figures are at most a day behind. `tolerance` covers the source's rounding (CMoney gives
 * percent to two decimals). `null` when none matches, or when more than one does: in the session
 * today's bar is still moving, and its change can pass through yesterday's (once in 359 days of
 * closes, and again at every fetch while it moves), which would date yesterday's figures today.
 */
export function sessionByChange(
  candles: readonly Candle[],
  change: number,
  { lookback = 3, tolerance = 0.00006 }: { lookback?: number; tolerance?: number } = {},
): string | null {
  const matches: string[] = []
  for (let i = candles.length - 1; i >= 1 && i >= candles.length - lookback; i--) {
    const previous = candles[i - 1]!.close
    if (previous <= 0) continue
    if (Math.abs(candles[i]!.close / previous - 1 - change) <= tolerance) {
      matches.push(taipeiDate(new Date(candles[i]!.time * 1000)))
    }
  }
  return matches.length === 1 ? matches[0]! : null
}
