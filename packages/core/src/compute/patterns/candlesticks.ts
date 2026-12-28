import type { Bars } from './bars'

/**
 * Candlestick patterns: one to four bars, the last of them the day asked about, some
 * after a rise or a fall over the days before. Ids are stored in
 * what users save: never rename one.
 */
export type CandleId =
  | 'long-up'
  | 'long-down'
  | 'engulfing-up'
  | 'engulfing-down'
  | 'island-bottom'
  | 'island-top'
  | 'three-swallowed-up'
  | 'three-swallowed-down'
  | 'inside-up'
  | 'inside-down'
  | 'morning-star'
  | 'evening-star'
  | 'three-up'
  | 'three-down'
  | 'lower-shadow'
  | 'upper-shadow'
  | 'doji'

export interface CandlePattern {
  id: CandleId
  name: string
  side: 'up' | 'down' | 'none'
  /** What it takes, for the hover. */
  detail: string
  /** Bars it reads, the last included. */
  bars: number
  holds: (bar: (back: number) => Bar) => boolean
}

interface Bar {
  open: number
  high: number
  low: number
  close: number
}

/** A body this large (of the opening price) is a long one. */
const LONG = 0.03
/** A body this small is hardly one. */
const SMALL = 0.012

const body = ({ open, close }: Bar) => Math.abs(close - open)
const size = (bar: Bar) => body(bar) / bar.open
const range = ({ high, low }: Bar) => high - low

/** The mirror image, so that each pair is defined once: high for low, up for down. */
const mirrored = ({ open, high, low, close }: Bar): Bar => ({
  open: -open,
  high: -low,
  low: -high,
  close: -close,
})
const long = (bar: Bar) => body(bar) / Math.abs(bar.open) >= LONG
const small = (bar: Bar) => body(bar) / Math.abs(bar.open) <= SMALL
const up = ({ open, close }: Bar) => close > open
const down = ({ open, close }: Bar) => close < open

/** Defined as the one read as favouring a rise. */
const PAIRS: readonly {
  ids: readonly [CandleId, CandleId]
  names: readonly [string, string]
  details: readonly [string, string]
  bars: number
  holds: CandlePattern['holds']
}[] = [
  {
    ids: ['long-up', 'long-down'],
    names: ['長紅', '長黑'],
    details: ['紅 K 實體 3% 以上，占整根六成以上', '黑 K 實體 3% 以上，占整根六成以上'],
    bars: 1,
    holds: (bar) => up(bar(0)) && long(bar(0)) && body(bar(0)) >= range(bar(0)) * 0.6,
  },
  {
    ids: ['engulfing-up', 'engulfing-down'],
    names: ['多頭吞噬', '空頭吞噬'],
    details: [
      '下跌後，實體超過 1.2% 的紅 K 包住前一根黑 K',
      '上漲後，實體超過 1.2% 的黑 K 包住前一根紅 K',
    ],
    bars: 7,
    holds: (bar) =>
      up(bar(0)) &&
      down(bar(1)) &&
      !small(bar(0)) &&
      bar(0).open <= bar(1).close &&
      bar(0).close > bar(1).open &&
      bar(1).close < bar(6).close,
  },
  {
    ids: ['island-bottom', 'island-top'],
    names: ['孤島晨星', '孤島夜星'],
    details: ['黑 K 後跳空往下，隔天再跳空往上', '紅 K 後跳空往上，隔天再跳空往下'],
    bars: 3,
    holds: (bar) =>
      down(bar(2)) && bar(1).high < bar(2).low && bar(0).low > bar(1).high && up(bar(0)),
  },
  {
    ids: ['three-swallowed-up', 'three-swallowed-down'],
    names: ['一紅吃三黑', '一黑吃三紅'],
    details: ['一根紅 K 收過前三根黑 K 的開盤', '一根黑 K 收破前三根紅 K 的開盤'],
    bars: 4,
    holds: (bar) =>
      up(bar(0)) &&
      [1, 2, 3].every((back) => down(bar(back))) &&
      bar(0).close >= Math.max(bar(1).open, bar(2).open, bar(3).open),
  },
  {
    ids: ['inside-up', 'inside-down'],
    names: ['內困三日翻紅', '內困三日翻黑'],
    details: ['長黑後的紅 K 縮在裡面，第三天收得更高', '長紅後的黑 K 縮在裡面，第三天收得更低'],
    bars: 3,
    holds: (bar) =>
      down(bar(2)) &&
      long(bar(2)) &&
      up(bar(1)) &&
      bar(1).open >= bar(2).close &&
      bar(1).close <= bar(2).open &&
      up(bar(0)) &&
      bar(0).close > bar(2).open,
  },
  {
    ids: ['morning-star', 'evening-star'],
    names: ['晨星', '夜星'],
    details: ['長黑、小 K、紅 K 收過長黑的一半', '長紅、小 K、黑 K 收破長紅的一半'],
    bars: 3,
    holds: (bar) =>
      down(bar(2)) &&
      long(bar(2)) &&
      small(bar(1)) &&
      Math.max(bar(1).open, bar(1).close) <= bar(2).close + body(bar(2)) * 0.2 &&
      up(bar(0)) &&
      bar(0).close >= (bar(2).open + bar(2).close) / 2,
  },
  {
    ids: ['three-up', 'three-down'],
    names: ['紅三兵', '黑三兵'],
    details: [
      '連三根實體超過 1.2% 的紅 K，收盤一天比一天高',
      '連三根實體超過 1.2% 的黑 K，收盤一天比一天低',
    ],
    bars: 3,
    holds: (bar) =>
      [0, 1, 2].every((back) => up(bar(back)) && !small(bar(back))) &&
      bar(0).close > bar(1).close &&
      bar(1).close > bar(2).close,
  },
  {
    ids: ['lower-shadow', 'upper-shadow'],
    names: ['長下影線', '長上影線'],
    details: [
      '下影線 2% 以上，是實體的兩倍，上影線很短',
      '上影線 2% 以上，是實體的兩倍，下影線很短',
    ],
    bars: 1,
    holds: (bar) => {
      const { open, high, low, close } = bar(0)
      const below = Math.min(open, close) - low
      const above = high - Math.max(open, close)
      return below >= Math.abs(open) * 0.02 && below >= body(bar(0)) * 2 && above <= below * 0.3
    },
  },
]

export const CANDLES: readonly CandlePattern[] = [
  ...PAIRS.flatMap(({ ids, names, details, bars, holds }): CandlePattern[] => [
    { id: ids[0], name: names[0], detail: details[0], side: 'up', bars, holds },
    {
      id: ids[1],
      name: names[1],
      detail: details[1],
      side: 'down',
      bars,
      holds: (bar) => holds((back) => mirrored(bar(back))),
    },
  ]),
  {
    id: 'doji',
    name: '十字線',
    detail: '開盤和收盤幾乎相同，上下影線都有',
    side: 'none',
    bars: 1,
    holds: (bar) => {
      const { open, high, low, close } = bar(0)
      return (
        size(bar(0)) <= 0.002 &&
        range(bar(0)) >= open * 0.015 &&
        high > Math.max(open, close) &&
        low < Math.min(open, close)
      )
    },
  },
]
export const CANDLE_BY_ID: ReadonlyMap<string, CandlePattern> = new Map(
  CANDLES.map((pattern) => [pattern.id, pattern]),
)

type Prices = Pick<Bars, 'open' | 'high' | 'low' | 'close'>

/** Whether `pattern` ends at the `i`-th bar; `null` with too few bars before it. */
export function candleAt(
  { open, high, low, close }: { [K in keyof Prices]: ArrayLike<number | null> },
  i: number,
  pattern: CandlePattern,
): boolean | null {
  if (i - pattern.bars + 1 < 0) return null
  const bars: Bar[] = []
  for (let back = 0; back < pattern.bars; back++) {
    const [o, h, l, c] = [open[i - back], high[i - back], low[i - back], close[i - back]]
    if (o == null || h == null || l == null || c == null || !(o > 0 && l > 0 && h > 0 && c > 0)) {
      return null
    }
    bars.push({ open: o, high: h, low: l, close: c })
  }
  return pattern.holds((back) => bars[back]!)
}
