import { CANDLES } from '../patterns/candlesticks'
import type { Condition, MetricRef } from './condition'
import type { Params, Unit } from './metrics'

/**
 * Named conditions with slots to fill in (ADR 0027): what the tags, the watchlist, the summaries,
 * alerts and screening all mean by 「外資連買」. A new one is one more entry; each surface has
 * its own list of those it shows. Ids and slot names are stored in what users save: never rename.
 */
export interface Feature {
  id: string
  /** As an investor would put it, without the figures. */
  name: (slots: Params) => string
  /** The side it is usually read as favouring, not a forecast; `none` for neither. */
  side: 'up' | 'down' | 'none'
  /** Those that say much the same: a surface short of room shows one of each. */
  family: string
  slots: Readonly<Record<string, Slot>>
  /** Slots that only make sense each below the next: a shorter average against a longer. */
  ascending?: readonly string[]
  /** Slots that are the two ends of a range. */
  range?: readonly [from: string, to: string]
  when: (slots: Params) => Condition
  /** The figures behind it. */
  facts: (slots: Params) => readonly Fact[]
}

export interface Slot {
  label: string
  unit: Unit
  default: number
  min: number
  max: number
}

export interface Fact extends MetricRef {
  label: string
  /** The figure of so many days earlier. */
  before?: number
}

/** The slots given, the rest at their defaults. */
export function slotsOf(feature: Feature, given: Params = {}): Params {
  const slots: Record<string, number | string> = {}
  for (const [key, slot] of Object.entries(feature.slots)) slots[key] = given[key] ?? slot.default
  return slots
}

const slot = (label: string, unit: Unit, value: number, min: number, max: number): Slot => ({
  label,
  unit,
  default: value,
  min,
  max,
})
const days = (label: string, value: number, min: number, max: number) =>
  slot(label, 'days', value, min, max)
const n = (slots: Params, key: string) => Number(slots[key])

type Side = 'up' | 'down'
const SIDES = ['up', 'down'] as const
/** `>` for up and `<` for down, and a threshold of that sign. */
const beyond = { up: '>', down: '<' } as const
const atLeast = { up: '>=', down: '<=' } as const
const sign = { up: 1, down: -1 } as const
const opposite = { up: 'down', down: 'up' } as const

const lineName = (length: number) =>
  ({ 20: '月線', 60: '季線', 120: '半年線', 240: '年線' })[length] ?? ` ${length} 日線`
const spanName = (length: number) => (length === 250 ? '一年' : ` ${length} 日`)

const closeAgainstMa = (side: Side, length: number): Condition => ({
  metric: 'close',
  op: beyond[side],
  than: { metric: 'ma', params: { days: length } },
})

/** The three averages of a feature that compares them. */
const AVERAGES = ['short', 'middle', 'long'] as const
const WITHIN = days('幾天內發生', 1, 1, 20)
/** Went over to one side within the last days, and is still there: going back undoes it. */
const crossing = (within: number, there: Condition, before: Condition): Condition => ({
  all: [there, { within, of: { all: [there, { before: 1, of: before }] } }],
})

const price = (side: Side): Feature[] => {
  const up = side === 'up'
  return [
    {
      id: `ma-cross-${side}`,
      name: (s) => `${up ? '站上' : '跌破'}${lineName(n(s, 'days'))}`,
      side,
      family: 'price',
      slots: {
        days: days('均線', 20, 5, 240),
        held: days('先前在另一側', 10, 1, 60),
        within: WITHIN,
      },
      when: (s) =>
        crossing(n(s, 'within'), closeAgainstMa(side, n(s, 'days')), {
          lasting: n(s, 'held'),
          of: closeAgainstMa(opposite[side], n(s, 'days')),
        }),
      facts: (s) => [
        { label: '收盤', metric: 'close' },
        { label: lineName(n(s, 'days')).trim(), metric: 'ma', params: { days: n(s, 'days') } },
      ],
    },
    {
      id: up ? 'new-high' : 'new-low',
      name: (s) => `創${spanName(n(s, 'days'))}新${up ? '高' : '低'}`,
      side,
      family: 'price',
      slots: { days: days('期間', 60, 5, 250) },
      when: (s) => ({
        metric: up ? 'high' : 'low',
        op: beyond[side],
        than: { metric: up ? 'prior-high' : 'prior-low', params: { days: n(s, 'days') } },
      }),
      facts: (s) => [
        {
          label: `先前最${up ? '高' : '低'}`,
          metric: up ? 'prior-high' : 'prior-low',
          params: { days: n(s, 'days') },
        },
      ],
    },
    // Standing states: true half of the time, so for screening rather than for a tag.
    {
      id: up ? 'above-ma' : 'below-ma',
      name: (s) => `在${lineName(n(s, 'days'))}之${up ? '上' : '下'}`,
      side,
      family: 'trend',
      slots: { days: days('均線', 20, 5, 240) },
      when: (s) => closeAgainstMa(side, n(s, 'days')),
      facts: (s) => [
        { label: lineName(n(s, 'days')).trim(), metric: 'ma', params: { days: n(s, 'days') } },
      ],
    },
    {
      id: up ? 'ma-bullish' : 'ma-bearish',
      name: () => `均線${up ? '多頭' : '空頭'}排列`,
      side,
      family: 'trend',
      slots: {
        short: days('短期均線', 5, 3, 20),
        middle: days('中期均線', 20, 10, 60),
        long: days('長期均線', 60, 40, 240),
      },
      ascending: AVERAGES,
      when: (s) => ({
        all: (
          [
            ['short', 'middle'],
            ['middle', 'long'],
          ] as const
        ).map(([a, b]) => ({
          metric: 'ma',
          params: { days: n(s, a) },
          op: beyond[side],
          than: { metric: 'ma', params: { days: n(s, b) } },
        })),
      }),
      facts: (s) =>
        ['short', 'middle', 'long'].map((key) => ({
          label: `${n(s, key)} 日線`,
          metric: 'ma',
          params: { days: n(s, key) },
        })),
    },
    {
      id: up ? 'rising-days' : 'falling-days',
      name: () => (up ? '連漲' : '連跌'),
      side,
      family: 'trend',
      slots: { days: days('連續', 3, 2, 20) },
      when: (s) => ({ metric: 'close-run', op: atLeast[side], than: sign[side] * n(s, 'days') }),
      facts: () => [{ label: '連續', metric: 'close-run' }],
    },
    {
      id: up ? 'kd-golden' : 'kd-dead',
      name: () => `KD ${up ? '黃金' : '死亡'}交叉`,
      side,
      family: 'indicator',
      slots: { period: days('週期', 9, 5, 60), within: WITHIN },
      when: (s) => {
        const d = { metric: 'kd-d', params: { period: n(s, 'period') } }
        const k = { ...d, metric: 'kd-k' }
        return crossing(
          n(s, 'within'),
          { ...k, op: beyond[side], than: d },
          { ...k, op: atLeast[opposite[side]], than: d },
        )
      },
      facts: (s) => [
        { label: 'K', metric: 'kd-k', params: { period: n(s, 'period') } },
        { label: 'D', metric: 'kd-d', params: { period: n(s, 'period') } },
      ],
    },
    ...macdOf(side),
    // Read both ways, as strength and as having gone too far, so neither side's.
    {
      id: up ? 'kd-high' : 'kd-low',
      name: () => `KD ${up ? '高檔' : '低檔'}`,
      side: 'none',
      family: 'indicator',
      slots: {
        period: days('週期', 9, 5, 60),
        value: slot(up ? '以上' : '以下', 'index', up ? 80 : 20, 1, 99),
      },
      when: (s) => ({
        metric: 'kd-k',
        params: { period: n(s, 'period') },
        op: atLeast[side],
        than: n(s, 'value'),
      }),
      facts: (s) => [{ label: 'K', metric: 'kd-k', params: { period: n(s, 'period') } }],
    },
    {
      id: up ? 'cci-high' : 'cci-low',
      name: () => `CCI 偏${up ? '高' : '低'}`,
      side: 'none',
      family: 'indicator',
      slots: {
        period: days('週期', 14, 5, 60),
        value: slot(up ? '以上' : '以下', 'index', sign[side] * 100, -500, 500),
      },
      when: (s) => ({
        metric: 'cci',
        params: { period: n(s, 'period') },
        op: atLeast[side],
        than: n(s, 'value'),
      }),
      facts: (s) => [{ label: 'CCI', metric: 'cci', params: { period: n(s, 'period') } }],
    },
    {
      id: up ? 'bias-high' : 'bias-low',
      name: () => `${up ? '正' : '負'}乖離偏大`,
      side: 'none',
      family: 'indicator',
      slots: { days: days('均線', 20, 5, 240), ratio: slot('幅度', 'ratio', 0.1, 0.01, 1) },
      when: (s) => ({
        metric: 'bias',
        params: { days: n(s, 'days') },
        op: atLeast[side],
        than: sign[side] * n(s, 'ratio'),
      }),
      facts: (s) => [{ label: '乖離率', metric: 'bias', params: { days: n(s, 'days') } }],
    },
    {
      id: up ? 'rsi-high' : 'rsi-low',
      name: () => `RSI 偏${up ? '高' : '低'}`,
      side: 'none',
      family: 'indicator',
      slots: {
        period: days('週期', 14, 5, 60),
        value: slot(up ? '以上' : '以下', 'index', up ? 70 : 30, 1, 99),
      },
      when: (s) => ({
        metric: 'rsi',
        params: { period: n(s, 'period') },
        op: atLeast[side],
        than: n(s, 'value'),
      }),
      facts: (s) => [{ label: 'RSI', metric: 'rsi', params: { period: n(s, 'period') } }],
    },
    {
      id: up ? 'band-upper' : 'band-lower',
      name: () => `觸及布林${up ? '上軌' : '下軌'}`,
      side: 'none',
      family: 'indicator',
      slots: {
        period: days('週期', 20, 5, 60),
        width: slot('標準差', 'times', 2, 1, 4),
      },
      when: (s) => ({
        metric: 'close',
        op: atLeast[side],
        than: { metric: up ? 'band-upper' : 'band-lower', params: s },
      }),
      facts: (s) => [
        { label: up ? '上軌' : '下軌', metric: up ? 'band-upper' : 'band-lower', params: s },
      ],
    },
    ...rangeOf(side),
    /** Against its own ordinary day, for what has no market and sector to compare with. */
    {
      id: up ? 'big-rise' : 'big-fall',
      name: () => (up ? '大漲' : '大跌'),
      side,
      family: 'move',
      slots: { times: slot('平常的幾倍', 'times', 2.5, 1, 10) },
      when: (s) => ({
        metric: 'change-times',
        op: atLeast[side],
        than: sign[side] * n(s, 'times'),
      }),
      facts: () => [
        { label: '漲跌', metric: 'change' },
        { label: '是平常的', metric: 'change-times' },
      ],
    },
  ]
}

const dif = ({ fast, slow }: Params) => ({
  metric: 'macd-dif',
  params: { fast: fast!, slow: slow! },
})
const line = ({ fast, slow, signal }: Params) => ({
  metric: 'macd-signal',
  params: { fast: fast!, slow: slow!, signal: signal! },
})
const difFact = (s: Params): Fact => ({ label: 'DIF', ...dif(s) })
/** DIF against its own average, and against nothing: 零軸, where the two averages meet. */
const macdOf = (side: Side): Feature[] => {
  const up = side === 'up'
  const slots = {
    fast: days('快線', 12, 3, 30),
    slow: days('慢線', 26, 10, 48),
    signal: days('訊號線', 9, 3, 20),
  }
  const zero = { fast: slots.fast, slow: slots.slow }
  const common = { side, family: 'indicator', ascending: ['fast', 'slow'] }
  return [
    {
      ...common,
      id: up ? 'macd-golden' : 'macd-dead',
      name: () => `MACD ${up ? '黃金' : '死亡'}交叉`,
      slots: { ...slots, within: WITHIN },
      // With the numbers of the other line, so that both are worked out at once.
      when: (s) =>
        crossing(
          n(s, 'within'),
          { ...line(s), metric: 'macd-dif', op: beyond[side], than: line(s) },
          { ...line(s), metric: 'macd-dif', op: atLeast[opposite[side]], than: line(s) },
        ),
      facts: (s) => [difFact(s), { label: 'MACD', ...line(s) }],
    },
    {
      ...common,
      id: up ? 'macd-zero-up' : 'macd-zero-down',
      name: () => `MACD ${up ? '上穿' : '跌破'}零軸`,
      slots: { ...zero, within: WITHIN },
      when: (s) =>
        crossing(
          n(s, 'within'),
          { ...dif(s), op: beyond[side], than: 0 },
          { ...dif(s), op: atLeast[opposite[side]], than: 0 },
        ),
      facts: (s) => [difFact(s)],
    },
    {
      ...common,
      id: up ? 'macd-above-zero' : 'macd-below-zero',
      name: () => `MACD 在零軸之${up ? '上' : '下'}`,
      slots: zero,
      when: (s) => ({ ...dif(s), op: beyond[side], than: 0 }),
      facts: (s) => [difFact(s)],
    },
  ]
}

const span = (s: Params) => ({ days: n(s, 'days') })
const SPAN = days('期間', 250, 20, 250)
/** Where the price is in what it has been through, and how far it has come. */
const rangeOf = (side: Side): Feature[] => {
  const up = side === 'up'
  const end = up ? '高' : '低'
  const fromEnd = up ? 'from-high' : 'from-low'
  const endFact = (s: Params): Fact => ({ label: `離${end}點`, metric: fromEnd, params: span(s) })
  return [
    {
      id: up ? 'near-high' : 'near-low',
      name: (s) => `接近${spanName(n(s, 'days'))}${end}點`,
      side,
      family: 'price',
      slots: { days: SPAN, ratio: slot('相差', 'ratio', 0.05, 0.005, 0.5) },
      when: (s) => ({
        metric: fromEnd,
        params: span(s),
        op: up ? '>=' : '<=',
        than: -sign[side] * n(s, 'ratio'),
      }),
      facts: (s) => [endFact(s)],
    },
    {
      id: up ? 'range-high' : 'range-low',
      name: (s) => `在${spanName(n(s, 'days'))}${end}檔`,
      side: 'none',
      family: 'price',
      slots: { days: SPAN, share: slot('位置', 'ratio', up ? 0.8 : 0.2, 0.01, 0.99) },
      when: (s) => ({
        metric: 'range-place',
        params: span(s),
        op: atLeast[side],
        than: n(s, 'share'),
      }),
      facts: (s) => [{ label: '位置', metric: 'range-place', params: span(s) }],
    },
    // The other way from the same end: down from the high, up from the low.
    {
      id: up ? 'pullback' : 'rebound',
      name: (s) => `從${spanName(n(s, 'days'))}${end}點${up ? '拉回' : '反彈'}`,
      side: 'none',
      family: 'price',
      slots: {
        days: SPAN,
        ratio: slot('幅度', 'ratio', 0.3, 0.01, up ? 0.99 : 10),
      },
      when: (s) => ({
        metric: fromEnd,
        params: span(s),
        op: up ? '<=' : '>=',
        than: -sign[side] * n(s, 'ratio'),
      }),
      facts: (s) => [endFact(s)],
    },
    {
      id: up ? 'gain' : 'loss',
      name: (s) =>
        `${n(s, 'days') === 1 ? '單日' : `近 ${n(s, 'days')} 日`}${up ? '上漲' : '下跌'}`,
      side,
      family: 'move',
      slots: {
        days: days('幾天', 5, 1, 240),
        ratio: slot('幅度', 'ratio', 0.1, 0.005, up ? 10 : 0.99),
      },
      when: (s) => ({
        metric: 'change-over',
        params: span(s),
        op: atLeast[side],
        than: sign[side] * n(s, 'ratio'),
      }),
      facts: (s) => [{ label: '漲跌', metric: 'change-over', params: span(s) }],
    },
    {
      id: up ? 'gap-up' : 'gap-down',
      name: () => `跳空${up ? '上漲' : '下跌'}`,
      side,
      family: 'move',
      slots: { ratio: slot('缺口', 'ratio', 0.01, 0.001, 0.2) },
      when: (s) => ({ metric: 'gap', op: atLeast[side], than: sign[side] * n(s, 'ratio') }),
      facts: () => [{ label: '缺口', metric: 'gap' }],
    },
    // Prices that go nowhere bring the averages together; which way they leave is what counts.
    {
      id: up ? 'tangle-up' : 'tangle-down',
      name: () => `均線糾結後${up ? '突破' : '跌破'}`,
      side,
      family: 'trend',
      slots: { ...tangleSlots, within: WITHIN },
      ascending: AVERAGES,
      when: (s) => {
        const out: Condition = {
          all: [
            { before: 1, of: tangled(s) },
            {
              metric: 'close',
              op: beyond[side],
              than: {
                metric: up ? 'prior-high' : 'prior-low',
                params: { days: n(s, 'held') + 1 },
              },
            },
          ],
        }
        // Still beyond all three.
        return {
          all: [
            ...(['short', 'middle', 'long'] as const).map((key) => closeAgainstMa(side, n(s, key))),
            { within: n(s, 'within'), of: out },
          ],
        }
      },
      facts: () => [{ label: '漲跌', metric: 'change' }],
    },
  ]
}
const tangleSlots = {
  short: days('短期均線', 5, 3, 20),
  middle: days('中期均線', 20, 10, 60),
  long: days('長期均線', 60, 40, 240),
  ratio: slot('相差', 'ratio', 0.03, 0.005, 0.2),
  held: days('持續', 5, 1, 60),
}
const spreadOf = (s: Params) => ({
  metric: 'ma-spread',
  params: { short: n(s, 'short'), middle: n(s, 'middle'), long: n(s, 'long') },
})
const tangled = (s: Params): Condition => ({
  lasting: n(s, 'held'),
  of: { ...spreadOf(s), op: '<=', than: n(s, 'ratio') },
})

const relativeSlots = { times: slot('平常差距的幾倍', 'times', 2.5, 1, 10) }
const relativeFacts = (): Fact[] => [
  { label: '漲跌', metric: 'relative-ratio' },
  { label: '大盤', metric: 'relative-around' },
  { label: '照平常大約', metric: 'relative-expected' },
  { label: '差距是平常的', metric: 'relative-times' },
]
/** Below this the market went nowhere, so nothing goes against it. */
const DRIFT = 0.003

/** A move the market and the sector do not account for (`compute/relative-move.ts`). */
const relative = (side: Side): Feature[] => {
  const up = side === 'up'
  const apart = (s: Params): Condition[] => [
    { metric: 'relative-times', op: '>=', than: n(s, 'times') },
    { metric: 'relative-excess', op: beyond[side], than: 0 },
  ]
  const moved: Condition = { metric: 'relative-ratio', op: beyond[side], than: 0 }
  const against: Condition = {
    all: [
      { metric: 'relative-around', op: atLeast[opposite[side]], than: -sign[side] * DRIFT },
      // Not for one that usually goes against the market, such as an inverse ETF.
      { metric: 'relative-expected', op: atLeast[opposite[side]], than: 0 },
    ],
  }
  const common = { family: 'move', slots: relativeSlots, facts: relativeFacts }
  return [
    {
      ...common,
      id: up ? 'against-market-up' : 'against-market-down',
      name: () => `逆勢${up ? '上漲' : '下跌'}`,
      side,
      when: (s) => ({ all: [...apart(s), moved, against] }),
    },
    {
      ...common,
      id: up ? 'stronger-than-market' : 'weaker-than-market',
      name: () => `相對${up ? '強勢' : '弱勢'}`,
      side,
      when: (s) => ({ all: [...apart(s), moved, { not: against }] }),
    },
    // Fell, only less than it should have, or rose too little: no side against the price's.
    {
      ...common,
      id: up ? 'falling-less' : 'rising-less',
      name: () => (up ? '相對抗跌' : '漲勢落後'),
      side: 'none',
      when: (s) => ({ all: [...apart(s), { not: moved }] }),
    },
    // Not worth a word itself: it tells the other price features apart from the market's.
    {
      id: up ? 'rising-with-market' : 'falling-with-market',
      name: () => `跟著大盤${up ? '漲' : '跌'}`,
      side,
      family: 'with-market',
      slots: { ...relativeSlots, share: slot('平常的反應占', 'ratio', 0.5, 0.1, 1) },
      when: (s) => ({
        all: [
          { metric: 'relative-times', op: '<', than: n(s, 'times') },
          moved,
          {
            metric: 'relative-ratio',
            op: atLeast[opposite[side]],
            than: { metric: 'relative-expected', times: 1 / n(s, 'share') },
          },
        ],
      }),
      facts: relativeFacts,
    },
  ]
}

const GROUPS = { foreign: '外資', trust: '投信' } as const

/** Of all that was traded, so that it means the same for a large stock and a small one. */
const flowShare = (group: keyof typeof GROUPS | 'total', side: Side): Feature => {
  const verb = side === 'up' ? '買' : '賣'
  const share = (s: Params) => ({ metric: 'flow-share', params: { group, days: n(s, 'days') } })
  return {
    id: `${group}-${side === 'up' ? 'buy' : 'sell'}-share`,
    name: () => `${group === 'total' ? '三大法人' : GROUPS[group]}${verb}超占比高`,
    side,
    family: group,
    slots: {
      days: days('幾天合計', 5, 1, 60),
      share: slot('占成交量', 'ratio', group === 'trust' ? 0.1 : 0.2, 0.01, 1),
    },
    when: (s) => ({ ...share(s), op: atLeast[side], than: sign[side] * n(s, 'share') }),
    facts: (s) => [{ label: `近 ${n(s, 'days')} 天占成交量`, ...share(s) }],
  }
}

const holdingChange = (s: Params) => ({
  metric: 'foreign-holding-change',
  params: { days: n(s, 'days') },
})
const ownership = (side: Side): Feature[] => {
  const up = side === 'up'
  return [
    {
      id: up ? 'foreign-holding-high' : 'foreign-holding-low',
      name: () => `外資持股${up ? '高' : '低'}`,
      side: 'none',
      family: 'ownership',
      slots: { ratio: slot(up ? '至少' : '最多', 'ratio', up ? 0.3 : 0.05, 0, 1) },
      when: (s) => ({ metric: 'foreign-holding', op: atLeast[side], than: n(s, 'ratio') }),
      facts: () => [{ label: '外資持股', metric: 'foreign-holding' }],
    },
    {
      id: up ? 'foreign-holding-rising' : 'foreign-holding-falling',
      name: () => `外資持股${up ? '增加' : '減少'}`,
      side,
      family: 'ownership',
      slots: {
        days: days('幾天的增減', 5, 1, 60),
        points: slot('增減幅度', 'ratio', 0.01, 0.001, 1),
      },
      when: (s) => ({ ...holdingChange(s), op: atLeast[side], than: sign[side] * n(s, 'points') }),
      facts: (s) => [{ label: `${n(s, 'days')} 天${up ? '增加' : '減少'}`, ...holdingChange(s) }],
    },
  ]
}

const flows = (group: keyof typeof GROUPS, side: Side): Feature[] => {
  const verb = side === 'up' ? '買' : '賣'
  const trade = side === 'up' ? 'buy' : 'sell'
  const of = { group }
  const net: Condition = { metric: 'flow', params: of, op: beyond[side], than: 0 }
  const common = { side, family: group }
  return [
    {
      ...common,
      id: `${group}-${trade}-run`,
      name: () => `${GROUPS[group]}連${verb}`,
      slots: {
        days: days('連續', 3, 2, 60),
        // Three days of a few lots are no run worth a word. 0 asks for the run alone: what is
        // ordinary takes 60 days to tell.
        times: slot('平均每天是平常的幾倍', 'times', 0.5, 0, 10),
      },
      when: (s) => ({
        all: [
          { metric: 'flow-run', params: of, op: atLeast[side], than: sign[side] * n(s, 'days') },
          ...(n(s, 'times') > 0
            ? [{ metric: 'flow-run-times', params: of, op: '>=' as const, than: n(s, 'times') }]
            : []),
        ],
      }),
      facts: () => [
        { label: '連續', metric: 'flow-run', params: of },
        { label: `共${verb}超`, metric: 'flow-run-lots', params: of },
      ],
    },
    {
      ...common,
      id: `${group}-${trade}-turn`,
      name: () => `${GROUPS[group]}轉${verb}`,
      slots: {
        days: days('先前連續', 5, 2, 60),
        // A few lots the other way do not end a run: at least an ordinary day.
        times: slot('當天是平常的幾倍', 'times', 1, 0, 10),
      },
      when: (s) => ({
        all: [
          net,
          {
            before: 1,
            of: {
              metric: 'flow-run',
              params: of,
              op: atLeast[opposite[side]],
              than: -sign[side] * n(s, 'days'),
            },
          },
          ...(n(s, 'times') > 0
            ? [{ metric: 'flow-times', params: of, op: '>=' as const, than: n(s, 'times') }]
            : []),
        ],
      }),
      facts: () => [
        { label: `${verb}超`, metric: 'flow', params: of },
        { label: '先前連續', metric: 'flow-run', params: of, before: 1 },
      ],
    },
    {
      ...common,
      id: `${group}-${trade}-record`,
      name: () => `${GROUPS[group]}大${verb}`,
      slots: { days: days('期間', 60, 10, 60) },
      when: (s) => ({
        all: [
          net,
          {
            metric: 'flow-of-largest',
            params: { group, days: n(s, 'days') },
            op: '>',
            than: 1,
          },
        ],
      }),
      facts: () => [{ label: `${verb}超`, metric: 'flow', params: of }],
    },
  ]
}

const CREDIT = { margin: '融資', short: '融券' } as const
/** So many lots at least: of a few, one more is a large part. 0 asks for no size. */
const leastLots = (value: number) => slot('增減至少', 'lots', value, 0, 100_000)

/** What is still open, bought on margin or sold short: neither side's, as it is read both ways. */
const credit = (kind: keyof typeof CREDIT, side: Side): Feature[] => {
  const up = side === 'up'
  const [grew, change] = [up ? '增' : '減', up ? '增加' : '減少']
  const common = { side: 'none', family: kind } as const
  const lots = leastLots(kind === 'margin' ? 0 : 100)
  const sized = (s: Params): Condition[] =>
    n(s, 'lots') > 0
      ? [
          {
            metric: `${kind}-change`,
            params: span(s),
            op: atLeast[side],
            than: sign[side] * n(s, 'lots'),
          },
        ]
      : []
  const changeFact = (metric: string, s: Params): Fact => ({
    label: `${n(s, 'days')} 天${change}`,
    metric,
    params: span(s),
  })
  return [
    {
      ...common,
      id: `${kind}-${up ? 'surge' : 'drop'}`,
      name: () => `${CREDIT[kind]}大${grew}`,
      slots: { days: days('幾天的增減', 5, 1, 5), lots },
      when: (s) => ({
        all: [
          { metric: `${kind}-change`, params: span(s), op: beyond[side], than: 0 },
          { metric: `${kind}-change-of-largest`, params: span(s), op: '>', than: 1 },
          ...sized(s),
        ],
      }),
      facts: (s) => [changeFact(`${kind}-change`, s)],
    },
    {
      ...common,
      id: `${kind}-${side}`,
      name: () => `${CREDIT[kind]}${change}`,
      slots: {
        days: days('幾天的增減', 5, 1, 60),
        ratio: slot('幅度', 'ratio', 0.1, 0.01, 1),
        lots,
      },
      when: (s) => ({
        all: [
          {
            metric: `${kind}-change-ratio`,
            params: span(s),
            op: atLeast[side],
            than: sign[side] * n(s, 'ratio'),
          },
          ...sized(s),
        ],
      }),
      facts: (s) => [changeFact(`${kind}-change-ratio`, s)],
    },
    {
      ...common,
      id: `${kind}-${up ? 'rising' : 'falling'}`,
      name: () => `${CREDIT[kind]}連${grew}`,
      slots: { days: days('連續', 3, 2, 60) },
      when: (s) => ({
        metric: `${kind}-run`,
        op: atLeast[side],
        than: sign[side] * n(s, 'days'),
      }),
      facts: () => [{ label: '連續', metric: `${kind}-run` }],
    },
  ]
}

/** How much of what may be is; none may be of one without, which is not 「使用率低」. */
const creditUse = (kind: keyof typeof CREDIT, side: Side, ratio: number): Feature => ({
  id: `${kind}-use-${side === 'up' ? 'high' : 'low'}`,
  name: () => `${CREDIT[kind]}使用率${side === 'up' ? '高' : '低'}`,
  side: 'none',
  family: kind,
  slots: { ratio: slot(side === 'up' ? '至少' : '最多', 'ratio', ratio, 0, 1) },
  when: (s) => ({
    all: [
      { metric: `${kind}-limit`, op: '>', than: 0 },
      { metric: `${kind}-use`, op: atLeast[side], than: n(s, 'ratio') },
    ],
  }),
  facts: () => [{ label: '使用率', metric: `${kind}-use` }],
})

const allowed = (id: string, name: string, metric: string, family: string): Feature => ({
  id,
  name: () => name,
  side: 'none',
  family,
  slots: {},
  when: () => ({ metric, op: '>', than: 0 }),
  facts: () => [],
})

const dayTraded = (s: Params) => ({ metric: 'day-trade-share', params: span(s) })
const dayTradeShare = (side: Side): Feature => {
  return {
    id: `day-trade-${side === 'up' ? 'high' : 'low'}`,
    name: () => `當沖率${side === 'up' ? '高' : '低'}`,
    side: 'none',
    family: 'day-trade',
    slots: {
      days: days('幾天合計', 1, 1, 60),
      share: slot('占成交量', 'ratio', side === 'up' ? 0.5 : 0.1, 0, 1),
    },
    when: (s) => ({ ...dayTraded(s), op: atLeast[side], than: n(s, 'share') }),
    facts: (s) => [{ label: '當沖率', ...dayTraded(s) }],
  }
}
const dayTrades: readonly Feature[] = [
  ...SIDES.map(dayTradeShare),
  {
    id: 'day-trade-lots',
    name: () => '當沖量大',
    side: 'none',
    family: 'day-trade',
    slots: {
      days: days('幾天平均', 1, 1, 60),
      lots: slot('平均每天至少', 'lots', 1000, 1, 1e6),
    },
    when: (s) => ({
      metric: 'day-trade-lots',
      params: { days: n(s, 'days') },
      op: '>=',
      than: n(s, 'lots'),
    }),
    facts: (s) => [{ label: '當沖量', metric: 'day-trade-lots', params: { days: n(s, 'days') } }],
  },
  allowed('day-trade-allowed', '可現股當沖', 'day-trade-allowed', 'day-trade'),
]

const holderChange = (s: Params) => ({
  metric: 'holder-change',
  params: { weeks: n(s, 'weeks') },
})
const holdings = (side: Side): Feature[] => {
  const up = side === 'up'
  const grew = up ? '增' : '減'
  return [
    {
      id: up ? 'brokers-buying' : 'brokers-selling',
      name: () => `主力${up ? '買超' : '賣超'}`,
      side,
      family: 'brokers',
      slots: {
        days: days('幾天合計', 5, 1, 20),
        share: slot('占成交量', 'ratio', 0.1, 0.01, 1),
      },
      when: (s) => ({
        metric: 'broker-share',
        params: { days: n(s, 'days') },
        op: atLeast[side],
        than: sign[side] * n(s, 'share'),
      }),
      facts: (s) => [
        {
          label: `近 ${n(s, 'days')} 天占成交量`,
          metric: 'broker-share',
          params: { days: n(s, 'days') },
        },
      ],
    },
    {
      id: up ? 'holders-rising' : 'holders-falling',
      name: () => `大戶持股連${grew}`,
      side,
      family: 'holders',
      slots: { weeks: slot('連續', 'weeks', 4, 2, 26) },
      when: (s) => ({
        metric: 'holder-run',
        op: atLeast[side],
        than: sign[side] * n(s, 'weeks'),
      }),
      facts: () => [{ label: '連續', metric: 'holder-run' }],
    },
    {
      id: `brokers-${up ? 'buy' : 'sell'}-run`,
      name: () => `主力連${up ? '買' : '賣'}`,
      side,
      family: 'brokers',
      slots: { days: days('連續', 3, 2, 20) },
      when: (s) => ({
        metric: 'broker-run',
        op: atLeast[side],
        than: sign[side] * n(s, 'days'),
      }),
      facts: () => [{ label: '連續', metric: 'broker-run' }],
    },
    {
      id: up ? 'holders-gain' : 'holders-loss',
      name: () => `大戶持股${up ? '增加' : '減少'}`,
      side,
      family: 'holders',
      slots: {
        weeks: slot('幾週的增減', 'weeks', 4, 1, 52),
        points: slot('增減幅度', 'ratio', 0.01, 0.001, 1),
      },
      when: (s) => ({ ...holderChange(s), op: atLeast[side], than: sign[side] * n(s, 'points') }),
      facts: (s) => [{ label: `${n(s, 'weeks')} 週${up ? '增加' : '減少'}`, ...holderChange(s) }],
    },
    {
      id: up ? 'holders-high' : 'holders-low',
      name: () => `大戶持股${up ? '高' : '低'}`,
      side: 'none',
      family: 'holders',
      slots: { ratio: slot(up ? '至少' : '最多', 'ratio', up ? 0.7 : 0.3, 0, 1) },
      when: (s) => ({ metric: 'holder-share', op: atLeast[side], than: n(s, 'ratio') }),
      facts: () => [{ label: '大戶持股', metric: 'holder-share' }],
    },
  ]
}

/** A figure of the company at least, or at most, so much. */
const figure = (
  id: string,
  name: string,
  metric: string,
  way: 'least' | 'most',
  value: Slot,
  {
    side = 'none',
    family = 'company',
    sign: signed = 1,
  }: { side?: Side | 'none'; family?: string; sign?: 1 | -1 } = {},
): Feature => ({
  id,
  name: () => name,
  side,
  family,
  slots: { value },
  when: (s) => ({
    metric,
    op: way === 'least' ? '>=' : '<=',
    than: signed * n(s, 'value'),
  }),
  facts: () => [{ label: name, metric }],
})
/** Between two of them, both included. */
const between = (id: string, name: string, metric: string, from: Slot, to: Slot): Feature => ({
  id,
  name: () => name,
  side: 'none',
  family: 'value',
  slots: { from, to },
  range: ['from', 'to'],
  when: (s) => ({
    all: [
      { metric, op: '>=', than: n(s, 'from') },
      { metric, op: '<=', than: n(s, 'to') },
    ],
  }),
  facts: () => [{ label: name, metric }],
})
const times = (label: string, value: number) => slot(label, 'times', value, 0, 10_000)
const share = (label: string, value: number, max = 1) => slot(label, 'ratio', value, 0.001, max)
const money = (label: string, value: number) => slot(label, 'money', value, 1e8, 1e14)

const creditStates: readonly Feature[] = [
  creditUse('margin', 'up', 0.3),
  creditUse('margin', 'down', 0.05),
  creditUse('short', 'up', 0.01),
  figure('short-to-margin-high', '券資比高', 'short-to-margin', 'least', share('至少', 0.3, 10), {
    family: 'short',
  }),
  figure('margin-offset', '資券互抵', 'margin-offset', 'least', slot('至少', 'lots', 10, 1, 1e6), {
    family: 'short',
  }),
  allowed('margin-allowed', '可融資', 'marginable', 'margin'),
  allowed('short-allowed', '可融券', 'shortable', 'short'),
]

const company: readonly Feature[] = [
  between('pe-between', '本益比', 'pe', times('最低', 0), times('最高', 15)),
  between('pb-between', '股價淨值比', 'pb', times('最低', 0), times('最高', 1.5)),
  between('ps-between', '股價營收比', 'price-to-sales', times('最低', 0), times('最高', 1)),
  figure('yield-high', '高殖利率', 'dividend-yield', 'least', share('至少', 0.05), {
    family: 'value',
  }),
  {
    id: 'profitable',
    name: () => '近四季有賺錢',
    side: 'none',
    family: 'company',
    slots: {},
    when: () => ({ metric: 'pe', op: '<', than: Infinity }),
    facts: () => [{ label: '本益比', metric: 'pe' }],
  },
  {
    id: 'losing',
    name: () => '近四季虧損',
    side: 'none',
    family: 'company',
    slots: {},
    when: () => ({ not: { feature: 'profitable' } }),
    facts: () => [],
  },
  {
    id: 'eps-turned',
    name: () => '轉虧為盈',
    side: 'up',
    family: 'company',
    slots: {},
    when: () => ({ metric: 'eps-turned', op: '>=', than: 1 }),
    facts: () => [],
  },
  figure('eps-growth', 'EPS 成長', 'eps-growth', 'least', share('至少', 0.2, 10), { side: 'up' }),
  figure('eps-decline', 'EPS 衰退', 'eps-growth', 'most', share('至少', 0.2), {
    side: 'down',
    sign: -1,
  }),
  figure('roe-high', '高 ROE', 'roe', 'least', share('至少', 0.15, 5)),
  figure('eps-ytd', '累計 EPS', 'eps-ytd', 'least', slot('至少', 'price', 3, -1000, 10_000)),
  figure('gross-margin-high', '高毛利率', 'gross-margin', 'least', share('至少', 0.3)),
  figure('operating-margin-high', '高營益率', 'operating-margin', 'least', share('至少', 0.1)),
  figure('net-margin-high', '高淨利率', 'net-margin', 'least', share('至少', 0.1)),
  figure('debt-low', '低負債比', 'debt-ratio', 'most', share('最多', 0.4)),
  figure('current-high', '高流動比', 'current-ratio', 'least', share('至少', 2, 100)),
  ...(
    [
      ['revenue-yoy', '營收年增', '營收年減', 0.2],
      ['revenue-mom', '營收月增', '營收月減', 0.1],
      ['revenue-ytd', '累計營收年增', '累計營收年減', 0.1],
    ] as const
  ).flatMap(([id, up, down, by]) => {
    const metric = id === 'revenue-ytd' ? 'revenue-ytd-yoy' : id
    const family = 'sales'
    return [
      figure(`${id}-up`, up, metric, 'least', share('至少', by, 100), { side: 'up', family }),
      figure(`${id}-down`, down, metric, 'most', share('至少', by), {
        side: 'down',
        family,
        sign: -1,
      }),
    ]
  }),
  figure('cap-large', '大型股', 'market-cap', 'least', money('市值至少', 5e10), { family: 'size' }),
  figure('cap-small', '小型股', 'market-cap', 'most', money('市值最多', 5e9), { family: 'size' }),
  figure('capital-large', '大股本', 'capital', 'least', money('股本至少', 1e10), {
    family: 'size',
  }),
  figure('capital-small', '小股本', 'capital', 'most', money('股本最多', 1e9), { family: 'size' }),
]

const ALL: readonly Feature[] = [
  ...SIDES.flatMap(price),
  ...SIDES.flatMap(relative),
  {
    id: 'volume-surge',
    name: () => '爆量',
    side: 'none',
    family: 'volume',
    slots: {
      times: slot('均量的幾倍', 'times', 2.5, 1, 20),
      days: days('均量天數', 20, 5, 60),
    },
    when: (s) => ({
      metric: 'volume-times',
      params: { days: n(s, 'days') },
      op: '>=',
      than: n(s, 'times'),
    }),
    facts: (s) => [
      {
        label: `近 ${n(s, 'days')} 天均量的`,
        metric: 'volume-times',
        params: { days: n(s, 'days') },
      },
    ],
  },
  {
    id: 'volume-shrink',
    name: () => '量縮',
    side: 'none',
    family: 'volume',
    slots: {
      times: slot('均量的幾倍', 'times', 0.5, 0.05, 1),
      days: days('均量天數', 20, 5, 60),
    },
    when: (s) => ({
      metric: 'volume-times',
      params: { days: n(s, 'days') },
      op: '<=',
      than: n(s, 'times'),
    }),
    facts: (s) => [
      {
        label: `近 ${n(s, 'days')} 天均量的`,
        metric: 'volume-times',
        params: { days: n(s, 'days') },
      },
    ],
  },
  {
    id: 'ma-tangle',
    name: () => '均線糾結',
    side: 'none',
    family: 'trend',
    slots: tangleSlots,
    ascending: AVERAGES,
    when: tangled,
    facts: (s) => [{ label: '均線相差', ...spreadOf(s) }],
  },
  {
    id: 'price-between',
    name: () => '股價範圍',
    side: 'none',
    family: 'price',
    slots: {
      from: slot('最低', 'price', 10, 0, 100_000),
      to: slot('最高', 'price', 100, 0.01, 100_000),
    },
    range: ['from', 'to'],
    when: (s) => ({
      all: [
        { metric: 'traded-close', op: '>=', than: n(s, 'from') },
        { metric: 'traded-close', op: '<=', than: n(s, 'to') },
      ],
    }),
    facts: () => [{ label: '收盤', metric: 'traded-close' }],
  },
  {
    id: 'average-volume',
    name: () => '成交熱絡',
    side: 'none',
    family: 'liquidity',
    slots: {
      lots: slot('平均每天至少', 'lots', 500, 1, 100_000),
      days: days('幾天平均', 5, 1, 60),
    },
    when: (s) => ({
      metric: 'average-volume',
      params: { days: n(s, 'days') },
      op: '>=',
      than: n(s, 'lots'),
    }),
    facts: (s) => [
      {
        label: `近 ${n(s, 'days')} 天平均`,
        metric: 'average-volume',
        params: { days: n(s, 'days') },
      },
    ],
  },
  ...CANDLES.map(({ id, name, side }): Feature => ({
    id: `candle-${id}`,
    name: () => name,
    side,
    family: 'candle',
    slots: { within: days('最近幾天內', 1, 1, 20) },
    when: (s) => ({
      within: n(s, 'within'),
      of: { metric: 'candle', params: { pattern: id }, op: '>=', than: 1 },
    }),
    facts: () => [],
  })),
  ...(['foreign', 'trust'] as const).flatMap((group) =>
    SIDES.flatMap((side) => flows(group, side)),
  ),
  ...(['foreign', 'trust', 'total'] as const).flatMap((group) =>
    SIDES.map((side) => flowShare(group, side)),
  ),
  ...SIDES.flatMap(ownership),
  ...(['margin', 'short'] as const).flatMap((kind) => SIDES.flatMap((side) => credit(kind, side))),
  ...creditStates,
  ...dayTrades,
  ...SIDES.flatMap(holdings),
  ...company,
  {
    id: 'revenue-record',
    name: () => '營收新高',
    side: 'up',
    family: 'revenue',
    slots: {},
    when: () => ({ metric: 'revenue-of-highest', op: '>', than: 1 }),
    facts: () => [{ label: '月營收', metric: 'revenue' }],
  },
]

export const FEATURES: ReadonlyMap<string, Feature> = new Map(ALL.map((f) => [f.id, f]))
