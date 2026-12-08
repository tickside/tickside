import { fetchMisAfterHoursOddLots, fetchMisOddLots } from '../data/sources/mis/odd-lot'
import { isIndex, venueOf, type InstrumentId } from '../domain/instrument'
import type { OddLotAfterHours, OddLotIntraday } from '../domain/odd-lot'
import { settle, type Part } from './part'

export interface OddLot {
  intraday: Part<OddLotIntraday>
  afterHours: Part<OddLotAfterHours>
}

/** Whether a security trades in odd lots: TWSE / TPEx stocks and ETFs, not indices. */
export function hasOddLots(id: InstrumentId): boolean {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}

/**
 * Both odd-lot sessions of one security, from two MIS requests. Each fails on its own: the
 * after-hours auction has nothing to report before its first match.
 */
export async function fetchOddLot(id: InstrumentId, signal?: AbortSignal): Promise<OddLot> {
  if (!hasOddLots(id)) throw new Error(`No odd-lot trading for ${id}`)
  const [intraday, afterHours] = await Promise.all([
    settle(async () => (await fetchMisOddLots([id], signal))[id], 'MIS listed no odd-lot book'),
    settle(
      async () => (await fetchMisAfterHoursOddLots([id], signal))[id],
      'no after-hours odd-lot auction yet',
    ),
  ])
  return { intraday, afterHours }
}
