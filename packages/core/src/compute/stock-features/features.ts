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
        within: days('幾天內發生', 1, 1, 20),
      },
      when: (s) => {
        const crossed: Condition = {
          all: [
            closeAgainstMa(side, n(s, 'days')),
            {
              before: 1,
              of: { lasting: n(s, 'held'), of: closeAgainstMa(opposite[side], n(s, 'days')) },
            },
          ],
        }
        // Still on that side: crossing back within the days undoes it.
        return {
          all: [closeAgainstMa(side, n(s, 'days')), { within: n(s, 'within'), of: crossed }],
        }
      },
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
      slots: { period: days('週期', 9, 5, 60) },
      when: (s) => {
        const d = { metric: 'kd-d', params: { period: n(s, 'period') } }
        const k = { ...d, metric: 'kd-k' }
        const across = { up: '<=', down: '>=' } as const
        return {
          all: [
            { ...k, op: beyond[side], than: d },
            { before: 1, of: { ...k, op: across[side], than: d } },
          ],
        }
      },
      facts: (s) => [
        { label: 'K', metric: 'kd-k', params: { period: n(s, 'period') } },
        { label: 'D', metric: 'kd-d', params: { period: n(s, 'period') } },
      ],
    },
    // Read both ways, as strength and as having gone too far, so neither side's.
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
        // Three days of a few lots are no run worth a word.
        times: slot('平均每天是平常的幾倍', 'times', 0.5, 0, 10),
      },
      when: (s) => ({
        all: [
          { metric: 'flow-run', params: of, op: atLeast[side], than: sign[side] * n(s, 'days') },
          { metric: 'flow-run-times', params: of, op: '>=', than: n(s, 'times') },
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
      slots: { days: days('先前連續', 5, 2, 60) },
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
          // A few lots the other way do not end a run: at least an ordinary day.
          { metric: 'flow-times', params: of, op: '>=', than: 1 },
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

const holdings = (side: Side): Feature[] => {
  const up = side === 'up'
  const grew = up ? '增' : '減'
  return [
    {
      id: up ? 'margin-surge' : 'margin-drop',
      name: () => `融資大${grew}`,
      side: 'none',
      family: 'margin',
      slots: { days: days('幾天的增減', 5, 1, 5) },
      when: (s) => ({
        all: [
          { metric: 'margin-change', params: s, op: beyond[side], than: 0 },
          { metric: 'margin-change-of-largest', params: s, op: '>', than: 1 },
        ],
      }),
      facts: (s) => [
        { label: `${n(s, 'days')} 天${up ? '增加' : '減少'}`, metric: 'margin-change', params: s },
      ],
    },
    {
      id: up ? 'margin-up' : 'margin-down',
      name: () => `融資${up ? '增加' : '減少'}`,
      side: 'none',
      family: 'margin',
      slots: {
        days: days('幾天的增減', 5, 1, 60),
        ratio: slot('幅度', 'ratio', 0.1, 0.01, 1),
      },
      when: (s) => ({
        metric: 'margin-change-ratio',
        params: { days: n(s, 'days') },
        op: atLeast[side],
        than: sign[side] * n(s, 'ratio'),
      }),
      facts: (s) => [
        {
          label: `${n(s, 'days')} 天${up ? '增加' : '減少'}`,
          metric: 'margin-change-ratio',
          params: { days: n(s, 'days') },
        },
      ],
    },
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
  ]
}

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
  ...SIDES.flatMap(holdings),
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
