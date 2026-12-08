import type { OddLotAfterHours } from '@tickside/core/domain/odd-lot'

/**
 * The after-hours odd-lot match's move against the day's reference price (`y`, the base of its
 * price limits as of the regular session: data-sources §1.1). `null` without a match or reference.
 */
export function auctionMove(
  auction: Pick<OddLotAfterHours, 'price' | 'prevClose'>,
): { points: number; ratio: number } | null {
  const { price, prevClose } = auction
  if (price === null || prevClose === null || prevClose === 0) return null
  const points = price - prevClose
  return { points, ratio: points / prevClose }
}
