import { isIndex, parseInstrumentId, type InstrumentId } from './instrument'

/**
 * Decimal places worth showing for a price, from the exchange's tick size at that price level, so
 * `2,275` is not padded to `2,275.00` and futures points stay integers.
 *
 * - TWSE / TPEx stocks: tick 0.01 (< 10), 0.05 (< 50), 0.1 (< 100), 0.5 (< 500), 1 (< 1000), 5.
 * - ETFs (codes starting with `00`): tick 0.01 below 50, 0.05 from 50.
 * - TAIFEX index futures (the only futures supported): 1 point.
 * - Indices: two decimals. US: cents, sub-dollar prices four decimals.
 */
export function priceDecimals(id: InstrumentId, price: number | null | undefined): number {
  if (isIndex(id)) return 2
  const { venue, code } = parseInstrumentId(id)
  if (venue === 'fut') return 0
  const abs = Math.abs(price ?? 0)
  if (venue === 'us') return abs > 0 && abs < 1 ? 4 : 2
  if (code.startsWith('00')) return 2
  if (abs < 50) return 2
  if (abs < 500) return 1
  return 0
}
