import { CANDLE_BY_ID } from '@tickside/core/compute/patterns/candlesticks'
import { datasetsOf, type Condition } from '@tickside/core/compute/stock-features/condition'
import { FEATURES, slotsOf, type Slot } from '@tickside/core/compute/stock-features/features'

/**
 * 選股's conditions: what there is to choose from, how each reads, and keeping what was stored
 * within what core knows (ADR 0027). A feature core adds that takes closes alone turns up under
 * 其他 by itself; a line here gives it a place, and its own wording is optional.
 */
export type Slots = Readonly<Record<string, number>>
export interface ScreenCondition {
  feature: string
  slots: Slots
}

export const asCondition = ({ feature, slots }: ScreenCondition): Condition => ({ feature, slots })

/** Only whole-market prices are at hand (ADR 0025): no comparison, chips or revenue yet. */
function isOffered(id: string): boolean {
  const datasets = datasetsOf({ feature: id })
  return datasets.size > 0 && [...datasets].every((dataset) => dataset === 'prices')
}

export const defaultsOf = (id: string, given: Slots = {}): ScreenCondition => ({
  feature: id,
  slots: Object.fromEntries(
    Object.entries(slotsOf(FEATURES.get(id)!, given)).map(([key, value]) => [key, Number(value)]),
  ),
})

type Entry = readonly [feature: string, slots?: Slots]
/** Opposites side by side; 站上季線 asks for a longer stay on the other side, as the tags do. */
const SECTIONS: readonly { title: string; entries: readonly Entry[] }[] = [
  {
    title: '均線',
    entries: [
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
    ],
  },
  {
    title: '價格',
    entries: [
      ['new-high'],
      ['new-low'],
      ['new-high', { days: 250 }],
      ['new-low', { days: 250 }],
      ['big-rise'],
      ['big-fall'],
      ['rising-days'],
      ['falling-days'],
    ],
  },
  { title: '成交量', entries: [['average-volume'], ['volume-surge']] },
  {
    title: '指標',
    entries: [
      ['kd-golden'],
      ['kd-dead'],
      ['rsi-high'],
      ['rsi-low'],
      ['band-upper'],
      ['band-lower'],
    ],
  },
  {
    title: 'K 棒',
    entries: [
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
  },
]

export interface CatalogueSection {
  title: string
  entries: ScreenCondition[]
}

export function catalogue(): CatalogueSection[] {
  const placed = new Set(SECTIONS.flatMap(({ entries }) => entries.map(([id]) => id)))
  const rest = [...FEATURES.keys()].filter((id) => !placed.has(id)).map((id): Entry => [id])
  return [...SECTIONS, { title: '其他', entries: rest }]
    .map(({ title, entries }) => ({
      title,
      entries: entries
        .filter(([id]) => FEATURES.has(id) && isOffered(id))
        .map(([id, slots]) => defaultsOf(id, slots)),
    }))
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

/** Days, weeks and an index are whole; a ratio is typed as a percentage. */
const isWhole = ({ unit }: Slot) => unit !== 'times' && unit !== 'ratio' && unit !== 'price'
const scaleOf = ({ unit }: Slot) => (unit === 'ratio' ? 100 : 1)

/** `value` as the slot takes it: within its bounds, whole where it counts something. */
export function fit(slot: Slot, value: number): number {
  if (!Number.isFinite(value)) return slot.default
  const near = isWhole(slot) ? Math.round(value) : Number(value.toFixed(4))
  return Math.min(slot.max, Math.max(slot.min, near))
}

/** Slots that only make sense in this order: a shorter average on the other side of a longer. */
const ASCENDING: Readonly<Record<string, readonly string[]>> = {
  'ma-bullish': ['short', 'middle', 'long'],
  'ma-bearish': ['short', 'middle', 'long'],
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
  (ASCENDING[id] ?? []).every((key, i, order) => i === 0 || slots[order[i - 1]!]! < slots[key]!)

/** What was stored, as far as this version can judge it: the rest is left out. */
export function restore(stored: readonly ScreenCondition[] | null): ScreenCondition[] {
  const known = (stored ?? []).flatMap(({ feature: id, slots }) => {
    const feature = FEATURES.get(id)
    if (!feature || !isOffered(id)) return []
    const kept = Object.fromEntries(
      Object.entries(feature.slots).map(([key, slot]) => [
        key,
        fit(slot, slots[key] ?? slot.default),
      ]),
    )
    return [inOrder(id, kept) ? { feature: id, slots: kept } : defaultsOf(id)]
  })
  // Candlesticks share the one number shown for them all.
  const candles = known.filter(({ feature }) => candleOf(feature))
  const within = candles[0]?.slots['within']
  return candles.every(({ slots }) => slots['within'] === within)
    ? known
    : known.map((one) => (candles.includes(one) ? { ...one, slots: { within: within! } } : one))
}

const UNITS: Partial<Record<Slot['unit'], string>> = {
  days: '天',
  weeks: '週',
  times: '倍',
  ratio: '%',
  lots: '張',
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
}

/** `more`: a lesser number, said after the rest. */
type Phrase = readonly [key: string, before: string, after: string, more?: 'more']
/**
 * A condition in words around its numbers, in the order they are said. Opposites share theirs: which
 * way is on the button that picks it (`condition-rows.ts`), so the words must hold for both.
 */
const PHRASES: Readonly<Record<string, readonly Phrase[]>> = Object.fromEntries(
  (
    [
      [
        ['ma-cross-up', 'ma-cross-down'],
        [
          ['days', '', '日均線'],
          ['held', '之前', '天都在另一邊，', 'more'],
          ['within', '', '天內發生', 'more'],
        ],
      ],
      [['above-ma', 'below-ma'], [['days', '收盤在', '日均線']]],
      [
        ['ma-bullish', 'ma-bearish'],
        [
          ['short', '', '、'],
          ['middle', '', '、'],
          ['long', '', '日均線'],
        ],
      ],
      [['new-high', 'new-low'], [['days', '盤中創近', '天']]],
      [['big-rise', 'big-fall'], [['times', '漲跌是平常的', '倍以上']]],
      [['rising-days', 'falling-days'], [['days', '連續', '天以上']]],
      [['kd-golden', 'kd-dead'], [['period', '', '日 KD']]],
      [
        ['rsi-high'],
        [
          ['period', '', '日 RSI 在'],
          ['value', '', '以上'],
        ],
      ],
      [
        ['rsi-low'],
        [
          ['period', '', '日 RSI 在'],
          ['value', '', '以下'],
        ],
      ],
      [
        ['band-upper', 'band-lower'],
        [
          ['period', '收盤到布林', '日、'],
          ['width', '', '倍的'],
        ],
      ],
      [
        ['average-volume'],
        [
          ['days', '近', '天平均每天'],
          ['lots', '', '張以上'],
        ],
      ],
      [
        ['volume-surge'],
        [
          ['days', '成交量是前', '天平均的'],
          ['times', '', '倍以上'],
        ],
      ],
    ] satisfies [string[], Phrase[]][]
  ).flatMap(([ids, phrases]) => ids.map((id) => [id, phrases])),
)
/** One without words of its own yet makes do with core's label and unit. */
function phrasesOf(id: string): readonly Phrase[] {
  if (candleOf(id)) return [['within', '近', '天內出現過']]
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
      unit: UNITS[slot.unit] ?? '',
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
  return { ...condition, slots: { ...condition.slots, [key]: value } }
}

const DETAILS: Readonly<Record<string, (s: Slots, name: string) => string>> = {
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
  'kd-golden': (s) => `${s.period} 日 KD，當天 K 往上穿過 D`,
  'kd-dead': (s) => `${s.period} 日 KD，當天 K 往下穿過 D`,
  'rsi-high': (s) => `${s.period} 日 RSI 在 ${s.value} 以上`,
  'rsi-low': (s) => `${s.period} 日 RSI 在 ${s.value} 以下`,
  'band-upper': (s) => `收盤到 ${s.period} 日、${s.width} 倍標準差的上軌`,
  'band-lower': (s) => `收盤到 ${s.period} 日、${s.width} 倍標準差的下軌`,
  'big-rise': (s) => `漲幅是平常的 ${s.times} 倍以上`,
  'big-fall': (s) => `跌幅是平常的 ${s.times} 倍以上`,
  'average-volume': (s) => `近 ${s.days} 天平均每天 ${s.lots?.toLocaleString('en-US')} 張以上`,
  'volume-surge': (s) => `成交量是前 ${s.days} 天平均的 ${s.times} 倍以上`,
}
/** The candlestick pattern a condition asks for, if that is what it does. */
export function candleOf(feature: string): string | null {
  const id = feature.startsWith('candle-') ? feature.slice('candle-'.length) : ''
  return CANDLE_BY_ID.has(id) ? id : null
}
const sinceOf = ({ within = 1 }: Slots) => (within === 1 ? '' : `近 ${within} 天出現過：`)

/** As core names it: a year makes do with a few days fewer, so no number for it. */
const spanOf = ({ days }: Slots) => (days === 250 ? '一年' : ` ${days} 天`)
function crossed({ held, within }: Slots, name: string, side: string): string {
  const line = name.replace(/^(站上|跌破)/, '').trim()
  const when = within === 1 ? '' : `近 ${within} 天內發生，`
  return `${when}之前 ${held} 天都在${line}之${side}`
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
    fieldsOf(condition)
      .map(({ label, value, unit }) => [label, value, unit].filter((part) => part !== '').join(' '))
      .join('、')
  return { name, detail }
}
