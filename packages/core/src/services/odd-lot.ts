import { fetchMisAfterHoursOddLots, fetchMisOddLots } from '../data/sources/mis/odd-lot'
import { isIndex, parseInstrumentId, venueOf, type InstrumentId } from '../domain/instrument'
import type { OddLotAfterHours, OddLotIntraday } from '../domain/odd-lot'
import { settle, type Part } from './part'

export interface OddLot {
  intraday: Part<OddLotIntraday>
  afterHours: Part<OddLotAfterHours>
}

/**
 * Whether a security trades in odd lots: TWSE / TPEx stocks (four digits, with a letter for
 * preferred shares such as 1101B) and ETFs (`00…`). Not indices, nor warrants (six digits such as
 * 084455, for which MIS has no odd-lot book, verified 2026-12-08); ETNs (`02…`) are left out too
 * until their odd-lot trading is checked.
 */
export function hasOddLots(id: InstrumentId): boolean {
  const venue = venueOf(id)
  if ((venue !== 'tse' && venue !== 'otc') || isIndex(id)) return false
  const { code } = parseInstrumentId(id)
  return code.startsWith('00') || /^\d{4}[A-Z]?$/.test(code)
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
