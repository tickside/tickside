import type { DividendPayout } from '../domain/fundamentals'

/**
 * How far the price has come back after a cash dividend (填息進度): 0 at the ex-dividend
 * reference (the close before minus the dividend), 1 back at the close before. `null` before the
 * ex date, without the close before or a price, and with a stock dividend, whose reference price
 * divides by the new shares as well; past 1 it is recovered (`recoveryDays` then says when).
 * Below 0 the price is under the reference (貼息): −0.5 is half the dividend further down.
 */
export function fillProgress(payout: DividendPayout, price: number | null): number | null {
  if (payout.upcoming || payout.stock) return null
  if (!payout.cash || payout.previousClose === null || price === null) return null
  const reference = payout.previousClose - payout.cash.amount
  return (price - reference) / payout.cash.amount
}
