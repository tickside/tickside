import type { CandleId } from '@tickside/core/compute/patterns/candlesticks'

/**
 * A sample of each candlestick pattern to show it by, defined for the side read as favouring a
 * rise; the other is its mirror image. `lead`: bars it needs before it that are not drawn. The
 * tests hold every sample against core's own definition.
 */
export type Candle = readonly [open: number, high: number, low: number, close: number]

const SAMPLES: readonly { ids: readonly [CandleId, CandleId]; lead?: number; bars: Candle[] }[] = [
  { ids: ['long-up', 'long-down'], bars: [[100, 107, 99, 106]] },
  {
    ids: ['engulfing-up', 'engulfing-down'],
    lead: 5,
    bars: [
      [118, 119, 115, 116],
      [116, 117, 113, 114],
      [114, 115, 111, 112],
      [112, 113, 109, 110],
      [110, 111, 107, 108],
      [106, 107, 101, 102],
      [101, 109, 100, 108],
    ],
  },
  {
    ids: ['island-bottom', 'island-top'],
    bars: [
      [110, 111, 105, 106],
      [101, 103, 99, 102],
      [105, 111, 104, 110],
    ],
  },
  {
    ids: ['three-swallowed-up', 'three-swallowed-down'],
    bars: [
      [110, 111, 106, 107],
      [108, 109, 104, 105],
      [106, 107, 102, 103],
      [102, 112, 101, 111],
    ],
  },
  {
    ids: ['inside-up', 'inside-down'],
    bars: [
      [110, 111, 101, 102],
      [104, 108, 103, 107],
      [106, 113, 105, 112],
    ],
  },
  {
    ids: ['morning-star', 'evening-star'],
    bars: [
      [110, 111, 101, 102],
      [101, 103, 98, 100.5],
      [102, 110, 101, 109],
    ],
  },
  {
    ids: ['three-up', 'three-down'],
    bars: [
      [100, 104, 99, 103],
      [102, 107, 101, 106],
      [105, 110, 104, 109],
    ],
  },
  { ids: ['lower-shadow', 'upper-shadow'], bars: [[104, 105.3, 98, 105]] },
]

const mirror = ([open, high, low, close]: Candle): Candle => [
  210 - open,
  210 - low,
  210 - high,
  210 - close,
]

export interface CandleSample {
  bars: readonly Candle[]
  lead: number
}
export const CANDLE_SAMPLES: ReadonlyMap<string, CandleSample> = new Map<string, CandleSample>([
  ...SAMPLES.flatMap(({ ids, lead = 0, bars }) => [
    [ids[0], { bars, lead }] as const,
    [ids[1], { bars: bars.map(mirror), lead }] as const,
  ]),
  ['doji', { bars: [[104, 107, 101, 104.1]], lead: 0 }],
])
