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

/** The exchange's minimum price step at `price` (same table as `priceDecimals`). */
export function tickSize(id: InstrumentId, price: number): number {
  if (isIndex(id)) return 0.01
  const { venue, code } = parseInstrumentId(id)
  if (venue === 'fut') return 1
  const abs = Math.abs(price)
  if (venue === 'us') return abs < 1 ? 0.0001 : 0.01
  if (code.startsWith('00')) return abs < 50 ? 0.01 : 0.05
  if (abs < 10) return 0.01
  if (abs < 50) return 0.05
  if (abs < 100) return 0.1
  if (abs < 500) return 0.5
  if (abs < 1000) return 1
  return 5
}

/** `price` rounded to a valid tick, up or down. */
export function roundToTick(id: InstrumentId, price: number, direction: 'up' | 'down'): number {
  const tick = tickSize(id, price)
  const steps = price / tick
  // The epsilon keeps 2300 / 5 = 459.99999… from rounding to 459 or 461.
  const whole = direction === 'up' ? Math.ceil(steps - 1e-9) : Math.floor(steps + 1e-9)
  return Number((whole * tick).toFixed(4))
}

/**
 * A Taiwan common stock's daily limits: 10% either way of the day's reference price, to the tick
 * within. Not for leveraged ETFs, those of foreign shares, or a stock's first five days.
 */
export function limitPrices(id: InstrumentId, reference: number): { up: number; down: number } {
  return {
    up: roundToTick(id, reference * 1.1, 'down'),
    down: roundToTick(id, reference * 0.9, 'up'),
  }
}
