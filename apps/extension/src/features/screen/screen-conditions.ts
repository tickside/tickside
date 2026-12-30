import { CANDLE_BY_ID } from '@tickside/core/compute/patterns/candlesticks'
import { datasetsOf, type Condition } from '@tickside/core/compute/stock-features/condition'
import { FEATURES, slotsOf, type Slot } from '@tickside/core/compute/stock-features/features'
import { isCompanyDataset } from '@/queries/companies'
import { isSheet } from '@/queries/market-sheets'

/**
 * 選股's conditions: what there is to choose from, how each reads, and keeping what was stored
 * within what core knows (ADR 0027). A feature core adds that takes closes alone turns up under
 * 其他 by itself; a line here gives it a place, and its own wording is optional.
 */
export type Slots = Readonly<Record<string, number>>
export interface ScreenCondition {
  feature: string
  slots: Slots
  /** 加分: keeps no stock out, only puts those that meet it first; otherwise 必要. */
  bonus?: boolean | undefined
}

export const asCondition = ({ feature, slots }: ScreenCondition): Condition => ({ feature, slots })

/** Whole-market prices (ADR 0025), its daily reports, and what is told of every company. */
const isCompany = (id: string) => [...datasetsOf({ feature: id })].some(isCompanyDataset)
/** Of the market's daily reports: institutions, margin, day trades. */
const isReport = (id: string) => [...datasetsOf({ feature: id })].some(isSheet)
function isOffered(id: string): boolean {
  const datasets = datasetsOf({ feature: id })
  return (
    datasets.size > 0 &&
    [...datasets].every((one) => one === 'prices' || isSheet(one) || isCompanyDataset(one))
  )
}

export const defaultsOf = (id: string, given: Slots = {}): ScreenCondition => ({
  feature: id,
  slots: Object.fromEntries(
    Object.entries(slotsOf(FEATURES.get(id)!, given)).map(([key, value]) => [key, Number(value)]),
  ),
})

type Entry = readonly [feature: string, slots?: Slots]
/**
 * Two to a line, opposites side by side with the rising one first; `null` where one has no other
 * side and what follows does. 站上季線 asks for a longer stay on the other side, as the tags do.
 */
const SECTIONS: readonly { title: string; groups: readonly (readonly (Entry | null)[])[] }[] = [
  {
    title: '均線',
    groups: [
      [
        ['ma-cross-up'],
        ['ma-cross-down'],
        ['ma-cross-up', { days: 60, held: 20 }],
        ['ma-cross-down', { days: 60, held: 20 }],
        ['above-ma'],
        ['below-ma'],
        ['above-ma', { days: 60 }],
        ['below-ma', { days: 60 }],
        ['ma-bullish'],
        ['ma-bearish'],
        ['tangle-up'],
        ['tangle-down'],
        ['ma-tangle'],
      ],
    ],
  },
  {
    title: '價格',
    groups: [
      [
        ['new-high'],
        ['new-low'],
        ['new-high', { days: 250 }],
        ['new-low', { days: 250 }],
        ['near-high'],
        ['near-low'],
        ['range-high'],
        ['range-low'],
        ['rebound'],
        ['pullback'],
        ['gain'],
        ['loss'],
        ['big-rise'],
        ['big-fall'],
        ['gap-up'],
        ['gap-down'],
        ['rising-days'],
        ['falling-days'],
        ['price-between'],
      ],
    ],
  },
  {
    title: '成交量',
    groups: [[['average-volume'], null, ['volume-surge'], ['volume-shrink']]],
  },
  {
    title: '指標',
    groups: [
      [
        ['kd-golden'],
        ['kd-dead'],
        ['kd-high'],
        ['kd-low'],
        ['macd-golden'],
        ['macd-dead'],
        ['macd-zero-up'],
        ['macd-zero-down'],
        ['macd-above-zero'],
        ['macd-below-zero'],
        ['rsi-high'],
        ['rsi-low'],
        ['cci-high'],
        ['cci-low'],
        ['band-upper'],
        ['band-lower'],
        ['bias-high'],
        ['bias-low'],
      ],
    ],
  },
  {
    title: 'K 棒',
    groups: [
      [
        ['candle-long-up'],
        ['candle-long-down'],
        ['candle-engulfing-up'],
        ['candle-engulfing-down'],
        ['candle-three-swallowed-up'],
        ['candle-three-swallowed-down'],
        ['candle-inside-up'],
        ['candle-inside-down'],
        ['candle-island-bottom'],
        ['candle-island-top'],
        ['candle-morning-star'],
        ['candle-evening-star'],
        ['candle-three-up'],
        ['candle-three-down'],
        ['candle-lower-shadow'],
        ['candle-upper-shadow'],
        ['candle-doji'],
      ],
    ],
  },
  {
    title: '籌碼',
    // Runs and turns by themselves, a few days to download: against what is usual takes 60.
    groups: [
      ...['foreign', 'trust'].map((who): Entry[] => [
        [`${who}-buy-run`, { times: 0 }],
        [`${who}-sell-run`, { times: 0 }],
        [`${who}-buy-turn`, { times: 0 }],
        [`${who}-sell-turn`, { times: 0 }],
        [`${who}-buy-share`],
        [`${who}-sell-share`],
        [`${who}-buy-record`],
        [`${who}-sell-record`],
      ]),
      [['total-buy-share'], ['total-sell-share']],
      [
        ['foreign-holding-high'],
        ['foreign-holding-low'],
        ['foreign-holding-rising'],
        ['foreign-holding-falling'],
      ],
      // Of a few lots, one more is a tenth: a size is asked for besides.
      [
        ['margin-up', { lots: 100 }],
        ['margin-down', { lots: 100 }],
        ['margin-rising'],
        ['margin-falling'],
        ['margin-surge', { lots: 100 }],
        ['margin-drop', { lots: 100 }],
        ['margin-use-high'],
        ['margin-use-low'],
      ],
      [
        ['short-up'],
        ['short-down'],
        ['short-rising'],
        ['short-falling'],
        ['short-surge'],
        ['short-drop'],
        ['short-to-margin-high'],
        ['short-use-high'],
        ['margin-offset'],
        null,
        ['margin-allowed'],
        ['short-allowed'],
      ],
      [['day-trade-high'], ['day-trade-low'], ['day-trade-lots'], ['day-trade-allowed']],
    ],
  },
  {
    title: '估值',
    groups: [[['pe-between'], ['pb-between'], ['ps-between'], ['yield-high']]],
  },
  {
    title: '財報',
    groups: [
      [
        ['profitable'],
        ['losing'],
        ['eps-growth'],
        ['eps-decline'],
        ['eps-turned'],
        ['eps-ytd'],
        ['roe-high'],
        ['gross-margin-high'],
        ['operating-margin-high'],
        ['net-margin-high'],
        ['debt-low'],
        ['current-high'],
      ],
    ],
  },
  {
    title: '營收',
    groups: [
      [
        ['revenue-yoy-up'],
        ['revenue-yoy-down'],
        ['revenue-mom-up'],
        ['revenue-mom-down'],
        ['revenue-ytd-up'],
        ['revenue-ytd-down'],
      ],
    ],
  },
  {
    title: '規模',
    groups: [[['cap-large'], ['cap-small'], ['capital-large'], ['capital-small']]],
  },
]

export interface CatalogueSection {
  title: string
  /** Two to a line; `null` leaves its half empty. */
  groups: (ScreenCondition | null)[][]
  entries: ScreenCondition[]
}

export function catalogue(): CatalogueSection[] {
  const placed = new Set(
    SECTIONS.flatMap(({ groups }) => groups.flat().flatMap((one) => (one ? [one[0]] : []))),
  )
  const rest = [...FEATURES.keys()].filter((id) => !placed.has(id)).map((id): Entry => [id])
  return [...SECTIONS, { title: '其他', groups: [rest] }]
    .map(({ title, groups }) => {
      const own = groups.map((group) =>
        group
          .filter((one) => one === null || (FEATURES.has(one[0]) && isOffered(one[0])))
          .map((one) => one && defaultsOf(one[0], one[1])),
      )
      return { title, groups: own, entries: own.flat().filter((one) => one !== null) }
    })
    .filter(({ entries }) => entries.length > 0)
}

const nameOf = ({ feature, slots }: ScreenCondition) =>
  FEATURES.get(feature)?.name(slots) ?? feature
/**
 * The same by name: 爆量 at three times is still the 爆量 of the catalogue, while 在月線之上 and
 * 在年線之上 are two and can both be picked.
 */
export const isSame = (a: ScreenCondition, b: ScreenCondition) =>
  a.feature === b.feature && nameOf(a) === nameOf(b)

/** With the same numbers. */
export const asksTheSame = (a: ScreenCondition, b: ScreenCondition) =>
  a.feature === b.feature &&
  Object.keys({ ...a.slots, ...b.slots }).every((key) => a.slots[key] === b.slots[key])
/** And as much of a must. */
export const isEqual = (a: ScreenCondition, b: ScreenCondition) =>
  asksTheSame(a, b) && !a.bonus === !b.bonus

/** Days, weeks and an index are whole. */
const isWhole = ({ unit }: Slot) => !['times', 'ratio', 'price', 'money'].includes(unit)
/** A ratio in percent, NT$ in 億. */
const scaleOf = ({ unit }: Slot) => (unit === 'ratio' ? 100 : unit === 'money' ? 1e-8 : 1)

/** `value` as the slot takes it: within its bounds, whole where it counts something. */
export function fit(slot: Slot, value: number): number {
  if (!Number.isFinite(value)) return slot.default
  const near = isWhole(slot) ? Math.round(value) : Number(value.toFixed(4))
  return Math.min(slot.max, Math.max(slot.min, near))
}

/** Slots that only make sense in this order: a shorter average against a longer. */
const ASCENDING: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(
    ['ma-bullish', 'ma-bearish', 'ma-tangle', 'tangle-up', 'tangle-down'].map((id) => [
      id,
      ['short', 'middle', 'long'],
    ]),
  ),
  ...Object.fromEntries(
    ['golden', 'dead', 'zero-up', 'zero-down', 'above-zero', 'below-zero'].map((id) => [
      `macd-${id}`,
      ['fast', 'slow'],
    ]),
  ),
}
/** The ends of a range: one typed past the other takes it along. */
const RANGES: Readonly<Record<string, readonly [from: string, to: string]>> = {
  'price-between': ['from', 'to'],
  'pe-between': ['from', 'to'],
  'pb-between': ['from', 'to'],
  'ps-between': ['from', 'to'],
}
/** `slot` as the numbers beside it leave it. */
function boundedBy(id: string, key: string, slot: Slot, slots: Slots): Slot {
  const order = ASCENDING[id] ?? []
  const at = order.indexOf(key)
  if (at < 0) return slot
  const [below, above] = [slots[order[at - 1] ?? ''], slots[order[at + 1] ?? '']]
  return {
    ...slot,
    min: Math.max(slot.min, below === undefined ? slot.min : below + 1),
    max: Math.min(slot.max, above === undefined ? slot.max : above - 1),
  }
}
const inOrder = (id: string, slots: Slots) =>
  (!RANGES[id] || slots[RANGES[id][0]]! <= slots[RANGES[id][1]]!) &&
  (ASCENDING[id] ?? []).every((key, i, order) => i === 0 || slots[order[i - 1]!]! < slots[key]!)

/** What was stored, as far as this version can judge it: the rest is left out. */
export function restore(stored: readonly ScreenCondition[] | null): ScreenCondition[] {
  return (stored ?? []).flatMap(({ feature: id, slots, bonus }) => {
    const feature = FEATURES.get(id)
    if (!feature || !isOffered(id)) return []
    const kept = Object.fromEntries(
      Object.entries(feature.slots).map(([key, slot]) => [
        key,
        fit(slot, slots[key] ?? slot.default),
      ]),
    )
    const own = inOrder(id, kept) ? { feature: id, slots: kept } : defaultsOf(id)
    return [bonus ? { ...own, bonus } : own]
  })
}

const UNITS: Partial<Record<Slot['unit'], string>> = {
  days: '天',
  weeks: '週',
  times: '倍',
  ratio: '%',
  lots: '張',
  price: '元',
  money: '億',
}

export interface SlotField {
  key: string
  /** By itself, for screen readers. */
  label: string
  unit: string
  /** The words around the number: all of a condition's in a row say what it takes. */
  before: string
  after: string
  /** Of the lesser ones, for a line of their own. */
  more: boolean
  /** As typed: a ratio in percent. */
  value: number
  min: number
  max: number
  step: number
}

/** Where core's label needs the condition's name beside it to be understood. */
const LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'ma-cross-up': { held: '之前在均線下方', within: '最近幾天內站上' },
  'ma-cross-down': { held: '之前在均線上方', within: '最近幾天內跌破' },
  'rsi-high': { value: 'RSI 至少' },
  'rsi-low': { value: 'RSI 最多' },
  'kd-high': { value: 'K 至少' },
  'kd-low': { value: 'K 最多' },
  'cci-high': { value: 'CCI 至少' },
  'cci-low': { value: 'CCI 最多' },
}

/** `more`: a lesser number, said after the rest. */
type Phrase = readonly [key: string, before: string, after: string, more?: 'more']
const RECENT: Phrase = ['within', '最近', '天內發生']
const MACD_LINES: readonly Phrase[] = [
  ['fast', '快線', '日，', 'more'],
  ['slow', '慢線', '日', 'more'],
]
const MACD_ALL: readonly Phrase[] = [
  ['fast', '快線', '日，', 'more'],
  ['slow', '慢線', '日，', 'more'],
  ['signal', '訊號線', '日', 'more'],
]
const TANGLE: readonly Phrase[] = [
  ['short', '', '、', 'more'],
  ['middle', '', '、', 'more'],
  ['long', '', '日均線', 'more'],
]
const FLOW_PHRASES: Readonly<Record<string, readonly Phrase[]>> = Object.fromEntries(
  Object.entries({ foreign: '外資', trust: '投信', total: '三大法人' }).flatMap(([group, who]) =>
    (
      [
        ['buy', '買', '賣'],
        ['sell', '賣', '買'],
      ] as const
    ).flatMap(([trade, verb, other]): (readonly [string, readonly Phrase[]])[] => [
      [
        `${group}-${trade}-run`,
        [
          ['days', `${who}連續`, `天以上${verb}超`],
          ['times', '平均每天是平常的', '倍以上', 'more'],
        ],
      ],
      [
        `${group}-${trade}-turn`,
        [
          ['days', `${who}先前連續`, `天以上${other}超，當天轉為${verb}超`],
          ['times', `當天${verb}超是平常的`, '倍以上', 'more'],
        ],
      ],
      [`${group}-${trade}-record`, [['days', `${who}當天${verb}超是近`, '天最多']]],
      [
        `${group}-${trade}-share`,
        [
          ['days', `${who}近`, `天合計${verb}超`],
          ['share', '占成交量', '% 以上'],
        ],
      ],
    ]),
  ),
)
const CREDIT = [
  ['margin', '融資'],
  ['short', '融券'],
] as const
const CREDIT_PHRASES: Readonly<Record<string, readonly Phrase[]>> = Object.fromEntries(
  CREDIT.flatMap(([kind, what]) =>
    (
      [
        ['up', 'rising', 'surge', '增加'],
        ['down', 'falling', 'drop', '減少'],
      ] as const
    ).flatMap(([by, run, record, change]): (readonly [string, readonly Phrase[]])[] => {
      const least: Phrase = ['lots', '至少', '張', 'more']
      return [
        [`${kind}-${by}`, [['days', '近', '天'], ['ratio', `${what}${change}`, '% 以上'], least]],
        [`${kind}-${run}`, [['days', `${what}連續`, `天以上${change}`]]],
        [`${kind}-${record}`, [['days', '近', `天${what}${change}，增減是 60 天來最大`], least]],
      ]
    }),
  ),
)
const DAY_TRADES = (side: string): readonly Phrase[] => [
  ['days', '近', '天合計'],
  ['share', '當沖占成交量', side],
]
/** A condition in words around its numbers, in the order they are said. */
const PHRASES: Readonly<Record<string, readonly Phrase[]>> = {
  ...FLOW_PHRASES,
  ...CREDIT_PHRASES,
  'margin-use-high': [['ratio', '融資餘額是限額的', '% 以上']],
  'margin-use-low': [['ratio', '融資餘額是限額的', '% 以下']],
  'short-use-high': [['ratio', '融券餘額是限額的', '% 以上']],
  'short-to-margin-high': [['value', '融券餘額是融資餘額的', '% 以上']],
  'margin-offset': [['value', '當天資券互抵', '張以上']],
  'day-trade-high': DAY_TRADES('% 以上'),
  'day-trade-low': DAY_TRADES('% 以下'),
  'day-trade-lots': [
    ['days', '近', '天平均每天當沖'],
    ['lots', '', '張以上'],
  ],
  'foreign-holding-high': [['ratio', '外資持有', '% 以上的股份']],
  'foreign-holding-low': [['ratio', '外資持有', '% 以下的股份']],
  'foreign-holding-rising': [
    ['days', '近', '天外資持股比例'],
    ['points', '增加', '個百分點以上'],
  ],
  'foreign-holding-falling': [
    ['days', '近', '天外資持股比例'],
    ['points', '減少', '個百分點以上'],
  ],
  'ma-cross-up': [
    ['days', '站上', '日均線，'],
    ['within', '最近', '天內發生'],
    ['held', '站上前至少', '天都在均線下', 'more'],
  ],
  'ma-cross-down': [
    ['days', '跌破', '日均線，'],
    ['within', '最近', '天內發生'],
    ['held', '跌破前至少', '天都在均線上', 'more'],
  ],
  'above-ma': [['days', '收盤在', '日均線之上']],
  'below-ma': [['days', '收盤在', '日均線之下']],
  'ma-bullish': [
    ['short', '', '日線在上，'],
    ['middle', '', '日線居中，'],
    ['long', '', '日線在下'],
  ],
  'ma-bearish': [
    ['short', '', '日線在下，'],
    ['middle', '', '日線居中，'],
    ['long', '', '日線在上'],
  ],
  'new-high': [['days', '盤中最高價是近', '天最高']],
  'new-low': [['days', '盤中最低價是近', '天最低']],
  'big-rise': [['times', '漲幅是平常的', '倍以上']],
  'big-fall': [['times', '跌幅是平常的', '倍以上']],
  'rising-days': [['days', '連續', '天以上收漲']],
  'falling-days': [['days', '連續', '天以上收跌']],
  'kd-golden': [['period', '', '日 KD，K 往上穿過 D，'], RECENT],
  'kd-dead': [['period', '', '日 KD，K 往下穿過 D，'], RECENT],
  'kd-high': [
    ['period', '', '日 KD，K 在'],
    ['value', '', '以上'],
  ],
  'kd-low': [
    ['period', '', '日 KD，K 在'],
    ['value', '', '以下'],
  ],
  'macd-golden': [['within', 'DIF 往上穿過 MACD，最近', '天內發生'], ...MACD_ALL],
  'macd-dead': [['within', 'DIF 往下穿過 MACD，最近', '天內發生'], ...MACD_ALL],
  'macd-zero-up': [['within', 'DIF 由負轉正，最近', '天內發生'], ...MACD_LINES],
  'macd-zero-down': [['within', 'DIF 由正轉負，最近', '天內發生'], ...MACD_LINES],
  'macd-above-zero': [
    ['fast', 'DIF 是正的，快線', '日，'],
    ['slow', '慢線', '日'],
  ],
  'macd-below-zero': [
    ['fast', 'DIF 是負的，快線', '日，'],
    ['slow', '慢線', '日'],
  ],
  'cci-high': [
    ['period', '', '日 CCI 在'],
    ['value', '', '以上'],
  ],
  'cci-low': [
    ['period', '', '日 CCI 在'],
    ['value', '', '以下'],
  ],
  'bias-high': [
    ['days', '收盤比', '日均線'],
    ['ratio', '高', '% 以上'],
  ],
  'bias-low': [
    ['days', '收盤比', '日均線'],
    ['ratio', '低', '% 以上'],
  ],
  'ma-tangle': [['ratio', '三條均線相差', '% 以內，'], ['held', '至少', '天'], ...TANGLE],
  'tangle-up': [
    ['within', '收盤突破糾結期間最高、站上三條均線，最近', '天內發生'],
    ['ratio', '三條均線相差', '% 以內，', 'more'],
    ['held', '至少', '天，', 'more'],
    ...TANGLE,
  ],
  'tangle-down': [
    ['within', '收盤跌破糾結期間最低、三條均線，最近', '天內發生'],
    ['ratio', '三條均線相差', '% 以內，', 'more'],
    ['held', '至少', '天，', 'more'],
    ...TANGLE,
  ],
  'near-high': [
    ['days', '離近', '天最高價'],
    ['ratio', '', '% 以內'],
  ],
  'near-low': [
    ['days', '離近', '天最低價'],
    ['ratio', '', '% 以內'],
  ],
  pullback: [
    ['days', '從近', '天最高價'],
    ['ratio', '下跌', '% 以上'],
  ],
  rebound: [
    ['days', '從近', '天最低價'],
    ['ratio', '上漲', '% 以上'],
  ],
  'range-high': [
    ['days', '近', '天最低價當 0、最高價當 100，'],
    ['share', '現在在', '以上'],
  ],
  'range-low': [
    ['days', '近', '天最低價當 0、最高價當 100，'],
    ['share', '現在在', '以下'],
  ],
  gain: [
    ['days', '近', '天'],
    ['ratio', '漲', '% 以上'],
  ],
  loss: [
    ['days', '近', '天'],
    ['ratio', '跌', '% 以上'],
  ],
  'gap-up': [['ratio', '當天最低價比前一天最高價高', '% 以上']],
  'gap-down': [['ratio', '當天最高價比前一天最低價低', '% 以上']],
  'price-between': [
    ['from', '收盤價', '到'],
    ['to', '', '元'],
  ],
  'pe-between': [
    ['from', '本益比', '到'],
    ['to', '', '倍'],
  ],
  'pb-between': [
    ['from', '股價淨值比', '到'],
    ['to', '', '倍'],
  ],
  'ps-between': [
    ['from', '股價營收比', '到'],
    ['to', '', '倍'],
  ],
  'yield-high': [['value', '現金殖利率', '% 以上']],
  'eps-growth': [['value', '近四季 EPS 成長', '% 以上']],
  'eps-decline': [['value', '近四季 EPS 衰退', '% 以上']],
  'eps-ytd': [['value', '最新財報的累計 EPS', '元以上']],
  'roe-high': [['value', '近四季 ROE', '% 以上']],
  'gross-margin-high': [['value', '最新財報的累計毛利率', '% 以上']],
  'operating-margin-high': [['value', '最新財報的累計營益率', '% 以上']],
  'net-margin-high': [['value', '最新財報的累計稅後淨利率', '% 以上']],
  'debt-low': [['value', '負債比', '% 以下']],
  'current-high': [['value', '流動比', '% 以上']],
  'revenue-yoy-up': [['value', '最新月營收年增', '% 以上']],
  'revenue-yoy-down': [['value', '最新月營收年減', '% 以上']],
  'revenue-mom-up': [['value', '最新月營收月增', '% 以上']],
  'revenue-mom-down': [['value', '最新月營收月減', '% 以上']],
  'revenue-ytd-up': [['value', '今年累計營收年增', '% 以上']],
  'revenue-ytd-down': [['value', '今年累計營收年減', '% 以上']],
  'cap-large': [['value', '市值', '億元以上']],
  'cap-small': [['value', '市值', '億元以下']],
  'capital-large': [['value', '實收資本額', '億元以上']],
  'capital-small': [['value', '實收資本額', '億元以下']],
  'rsi-high': [
    ['period', '', '日 RSI 在'],
    ['value', '', '以上'],
  ],
  'rsi-low': [
    ['period', '', '日 RSI 在'],
    ['value', '', '以下'],
  ],
  'band-upper': [
    ['period', '收盤到', '日布林上軌，'],
    ['width', '寬度', '倍標準差'],
  ],
  'band-lower': [
    ['period', '收盤到', '日布林下軌，'],
    ['width', '寬度', '倍標準差'],
  ],
  'average-volume': [
    ['days', '近', '天平均每天'],
    ['lots', '', '張以上'],
  ],
  'volume-surge': [
    ['days', '成交量是前', '天平均的'],
    ['times', '', '倍以上'],
  ],
  'volume-shrink': [
    ['days', '成交量是前', '天平均的'],
    ['times', '', '倍以下'],
  ],
}
/** One without words of its own yet makes do with core's label and unit. */
function phrasesOf(id: string): readonly Phrase[] {
  if (candleOf(id)) return [['within', '最近', '天內出現']]
  return (
    PHRASES[id] ??
    Object.entries(FEATURES.get(id)?.slots ?? {}).map(([key, { label, unit }]): Phrase => [
      key,
      label,
      UNITS[unit] ?? '',
    ])
  )
}

export function fieldsOf({ feature: id, slots }: ScreenCondition): SlotField[] {
  return phrasesOf(id).map(([key, before, after, more]) => {
    const own = FEATURES.get(id)!.slots[key]!
    const slot = boundedBy(id, key, own, slots)
    const typed = (value: number) => Number((value * scaleOf(slot)).toFixed(4))
    return {
      key,
      label: LABELS[id]?.[key] ?? slot.label,
      // Of a share that is in percent itself, 1% more could be taken either way.
      unit: key === 'points' ? '個百分點' : (UNITS[slot.unit] ?? ''),
      before,
      after,
      more: more !== undefined,
      value: typed(slots[key] ?? slot.default),
      min: typed(slot.min),
      max: typed(slot.max),
      step: isWhole(slot) ? 1 : slot.unit === 'ratio' ? 1 : 0.5,
    }
  })
}

/** `condition` with one number typed anew, brought within bounds; nothing typed changes nothing. */
export function withSlot(condition: ScreenCondition, key: string, typed: string): ScreenCondition {
  const slot = FEATURES.get(condition.feature)?.slots[key]
  if (!slot || typed.trim() === '' || !Number.isFinite(Number(typed))) return condition
  const bounded = boundedBy(condition.feature, key, slot, condition.slots)
  const value = fit(bounded, Number(typed) / scaleOf(slot))
  const slots = { ...condition.slots, [key]: value }
  const [from, to] = RANGES[condition.feature] ?? []
  if (from && to && slots[from]! > slots[to]!) slots[key === from ? to : from] = value
  return { ...condition, slots }
}

const percent = (ratio = 0) => `${Number((ratio * 100).toFixed(2))}%`
/** For those whose words around the numbers make a sentence; without a number that asks nothing. */
const sentenceOf = (condition: ScreenCondition) =>
  fieldsOf(condition)
    .filter(({ more, value }) => !more || value !== 0)
    .map(({ before, value, after }) =>
      [before, value.toLocaleString('en-US'), after].filter(Boolean).join(' '),
    )
    .join(' ')
    .replaceAll(' %', '%')
    .replaceAll(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, '，')
const partOf = ({ share = 0 }: Slots) => Number((share * 100).toFixed(2))
/** Nothing for one that is asked of the day itself. */
const whenOf = ({ within = 1 }: Slots) => (within === 1 ? '' : `近 ${within} 天內，`)
const tangleOf = ({ short, middle, long, ratio }: Slots) =>
  `${short}、${middle}、${long} 日均線相差 ${percent(ratio)} 以內`

const togetherOf = ({ days = 1 }: Slots) => (days === 1 ? '當天' : `近 ${days} 天合計`)
const changedOf = ({ days, ratio, lots = 0 }: Slots, name: string) =>
  `近 ${days} 天${name} ${percent(ratio)} 以上${lots > 0 ? `，至少 ${lots.toLocaleString('en-US')} 張` : ''}`

const DETAILS: Readonly<Record<string, (s: Slots, name: string) => string>> = {
  // Named after what they ask.
  ...Object.fromEntries(
    CREDIT.flatMap(([kind]) => ['up', 'down'].map((by) => [`${kind}-${by}`, changedOf])),
  ),
  'margin-allowed': () => '下一個交易日可以融資買進',
  'short-allowed': () => '下一個交易日可以融券賣出',
  'day-trade-high': (s) => `${togetherOf(s)}當沖占成交量 ${percent(s.share)} 以上`,
  'day-trade-low': (s) => `${togetherOf(s)}當沖占成交量 ${percent(s.share)} 以下`,
  'day-trade-lots': ({ days, lots = 0 }) =>
    `${days === 1 ? '當天' : `近 ${days} 天平均每天`}當沖 ${lots.toLocaleString('en-US')} 張以上`,
  'day-trade-allowed': () => '當天可以現股當沖',
  profitable: () => '最近四季合計賺錢',
  losing: () => '最近四季合計虧損',
  'eps-turned': () => '最近四季合計賺錢，前四季合計是虧損',
  'ma-cross-up': (s, name) => crossed(s, name, '下'),
  'ma-cross-down': (s, name) => crossed(s, name, '上'),
  'new-high': (s) => `盤中最高價是近${spanOf(s)}最高`,
  'new-low': (s) => `盤中最低價是近${spanOf(s)}最低`,
  'above-ma': (s) => `收盤高於 ${s.days} 日均線`,
  'below-ma': (s) => `收盤低於 ${s.days} 日均線`,
  'ma-bullish': (s) => `${s.short} 日 > ${s.middle} 日 > ${s.long} 日均線`,
  'ma-bearish': (s) => `${s.short} 日 < ${s.middle} 日 < ${s.long} 日均線`,
  'rising-days': (s) => `連續 ${s.days} 天以上收漲`,
  'falling-days': (s) => `連續 ${s.days} 天以上收跌`,
  'kd-golden': (s) => `${whenOf(s)}${s.period} 日 KD 的 K 往上穿過 D`,
  'kd-dead': (s) => `${whenOf(s)}${s.period} 日 KD 的 K 往下穿過 D`,
  'kd-high': (s) => `${s.period} 日 KD 的 K 在 ${s.value} 以上`,
  'kd-low': (s) => `${s.period} 日 KD 的 K 在 ${s.value} 以下`,
  'macd-golden': (s) => `${whenOf(s)}DIF 往上穿過 MACD（${s.fast}、${s.slow}、${s.signal} 日）`,
  'macd-dead': (s) => `${whenOf(s)}DIF 往下穿過 MACD（${s.fast}、${s.slow}、${s.signal} 日）`,
  'macd-zero-up': (s) => `${whenOf(s)}DIF 由負轉正（${s.fast}、${s.slow} 日）`,
  'macd-zero-down': (s) => `${whenOf(s)}DIF 由正轉負（${s.fast}、${s.slow} 日）`,
  'macd-above-zero': (s) => `DIF 是正的（${s.fast}、${s.slow} 日）`,
  'macd-below-zero': (s) => `DIF 是負的（${s.fast}、${s.slow} 日）`,
  'cci-high': (s) => `${s.period} 日 CCI 在 ${s.value} 以上`,
  'cci-low': (s) => `${s.period} 日 CCI 在 ${s.value} 以下`,
  'bias-high': (s) => `收盤比 ${s.days} 日均線高 ${percent(s.ratio)} 以上`,
  'bias-low': (s) => `收盤比 ${s.days} 日均線低 ${percent(s.ratio)} 以上`,
  'ma-tangle': (s) => `${tangleOf(s)}，至少 ${s.held} 天`,
  'tangle-up': (s) =>
    `${whenOf(s)}${tangleOf(s)}滿 ${s.held} 天後，收盤突破這段期間最高，而且站上三條均線`,
  'tangle-down': (s) =>
    `${whenOf(s)}${tangleOf(s)}滿 ${s.held} 天後，收盤跌破這段期間最低，而且跌破三條均線`,
  'near-high': (s) => `離近${spanOf(s)}最高價 ${percent(s.ratio)} 以內`,
  'near-low': (s) => `離近${spanOf(s)}最低價 ${percent(s.ratio)} 以內`,
  pullback: (s) => `從近${spanOf(s)}最高價下跌 ${percent(s.ratio)} 以上`,
  rebound: (s) => `從近${spanOf(s)}最低價上漲 ${percent(s.ratio)} 以上`,
  'range-high': (s) => `近${spanOf(s)}最低價當 0、最高價當 100，現在在 ${partOf(s)} 以上`,
  'range-low': (s) => `近${spanOf(s)}最低價當 0、最高價當 100，現在在 ${partOf(s)} 以下`,
  gain: (s) => `近 ${s.days} 天漲 ${percent(s.ratio)} 以上`,
  loss: (s) => `近 ${s.days} 天跌 ${percent(s.ratio)} 以上`,
  'gap-up': (s) => `當天最低價比前一天最高價高 ${percent(s.ratio)} 以上`,
  'gap-down': (s) => `當天最高價比前一天最低價低 ${percent(s.ratio)} 以上`,
  'price-between': (s) => `收盤價 ${s.from} 到 ${s.to} 元`,
  'rsi-high': (s) => `${s.period} 日 RSI 在 ${s.value} 以上`,
  'rsi-low': (s) => `${s.period} 日 RSI 在 ${s.value} 以下`,
  'band-upper': (s) => `收盤到 ${s.period} 日、${s.width} 倍標準差的上軌`,
  'band-lower': (s) => `收盤到 ${s.period} 日、${s.width} 倍標準差的下軌`,
  'big-rise': (s) => `漲幅是平常的 ${s.times} 倍以上`,
  'big-fall': (s) => `跌幅是平常的 ${s.times} 倍以上`,
  'average-volume': (s) => `近 ${s.days} 天均量 ${s.lots?.toLocaleString('en-US')} 張以上`,
  'volume-surge': (s) => `成交量是前 ${s.days} 天均量的 ${s.times} 倍以上`,
  'volume-shrink': (s) => `成交量是前 ${s.days} 天均量的 ${s.times} 倍以下`,
}
/** The candlestick pattern a condition asks for, if that is what it does. */
export function candleOf(feature: string): string | null {
  const id = feature.startsWith('candle-') ? feature.slice('candle-'.length) : ''
  return CANDLE_BY_ID.has(id) ? id : null
}
const sinceOf = ({ within = 1 }: Slots) => (within === 1 ? '' : `近 ${within} 天出現過：`)

/** As core names it: a year makes do with a few days fewer, so no number for it. */
const spanOf = ({ days }: Slots) => (days === 250 ? '一年' : ` ${days} 天`)
function crossed({ days, held, within }: Slots, name: string, side: string): string {
  const when = within === 1 ? '當天' : `最近 ${within} 天內`
  return `${when}${name.slice(0, 2)} ${days} 日均線，之前 ${held} 天都在均線${side}`
}

export interface ConditionText {
  name: string
  /** What it takes, with the numbers in it: they are what tells two of a kind apart. */
  detail: string
}

export function conditionText(condition: ScreenCondition): ConditionText {
  const { feature: id, slots } = condition
  const name = FEATURES.get(id)?.name(slots) ?? id
  const candle = candleOf(id)
  const detail =
    (candle && `${sinceOf(slots)}${CANDLE_BY_ID.get(candle)!.detail}`) ??
    DETAILS[id]?.(slots, name) ??
    (isCompany(id) || isReport(id) ? sentenceOf(condition) : null) ??
    fieldsOf(condition)
      .map(({ label, value, unit }) => [label, value, unit].filter((part) => part !== '').join(' '))
      .join('、')
  return { name, detail }
}
