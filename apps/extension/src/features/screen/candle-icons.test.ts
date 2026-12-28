import { describe, expect, it } from 'vitest'

import { candleAt, CANDLES } from '@tickside/core/compute/patterns/candlesticks'

import { CANDLE_SAMPLES } from './candle-icons'

const column = (bars: readonly (readonly number[])[], at: number) => bars.map((bar) => bar[at]!)

describe('candlestick icons', () => {
  it.each(CANDLES.map((candle) => [candle.name, candle] as const))(
    '%s shows one that core takes for it',
    (_, candle) => {
      const { bars } = CANDLE_SAMPLES.get(candle.id)!
      const prices = {
        open: column(bars, 0),
        high: column(bars, 1),
        low: column(bars, 2),
        close: column(bars, 3),
      }
      for (const [open, high, low, close] of bars) {
        expect(high).toBeGreaterThanOrEqual(Math.max(open, close))
        expect(low).toBeLessThanOrEqual(Math.min(open, close))
      }
      expect(candleAt(prices, bars.length - 1, candle)).toBe(true)
    },
  )
})
