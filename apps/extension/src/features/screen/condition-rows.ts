import {
  candleOf,
  catalogue,
  conditionText,
  defaultsOf,
  isSame,
  type ScreenCondition,
  type Slots,
} from './screen-conditions'

/**
 * The conditions as 條件頁 lays them out: a row each, always in the same place, with its numbers
 * in it whether it is picked or not. Opposites are one row with a side to pick.
 */

/**
 * What the two sides of a row are called on it; the first feature is the one that rises. Only those
 * that go by the same numbers: RSI over 70 and under 30 are a row each, or the count on one side
 * would be of a number not shown.
 */
const OPPOSITES: readonly (readonly [
  up: string,
  down: string,
  upName: string,
  downName: string,
])[] = [
  ['ma-cross-up', 'ma-cross-down', '站上', '跌破'],
  ['above-ma', 'below-ma', '之上', '之下'],
  ['ma-bullish', 'ma-bearish', '多頭排列', '空頭排列'],
  ['new-high', 'new-low', '新高', '新低'],
  ['big-rise', 'big-fall', '大漲', '大跌'],
  ['rising-days', 'falling-days', '連漲', '連跌'],
  ['kd-golden', 'kd-dead', '黃金交叉', '死亡交叉'],
  ['band-upper', 'band-lower', '上軌', '下軌'],
]
/** Asked for more than once with other numbers: above one average and below another. */
const SEVERAL = new Set(['ma-cross-up', 'above-ma', 'new-high'])

export interface RowSide {
  /** On its button. */
  label: string
  condition: ScreenCondition
}
export interface ConditionRow {
  /** Stays the same whatever numbers are typed, which can rename the condition. */
  key: string
  section: string
  /** One, or two opposites. */
  sides: readonly RowSide[]
  /** Which of `sides` is picked; `null` for none. */
  picked: number | null
  /** Another of the kind can be added below it. */
  several: boolean
}

export const conditionOf = ({ sides, picked }: ConditionRow): ScreenCondition | null =>
  picked === null ? null : sides[picked]!.condition
/** What the row reads as: the side picked, or the first. */
export const shownOf = ({ sides, picked }: ConditionRow): ScreenCondition =>
  sides[picked ?? 0]!.condition

const sideOf = (feature: string, label: string, slots: Slots): RowSide => ({
  label,
  condition: defaultsOf(feature, slots),
})

/** Every row there is, none picked. */
export function emptyRows(): ConditionRow[] {
  const downs = new Set(OPPOSITES.map(([, down]) => down))
  return catalogue().flatMap(({ title, entries }) => {
    const seen = new Map<string, number>()
    return entries.flatMap(({ feature, slots }): ConditionRow[] => {
      if (downs.has(feature)) return []
      const pair = OPPOSITES.find(([up]) => up === feature)
      const nth = seen.get(feature) ?? 0
      seen.set(feature, nth + 1)
      const down = pair && entries.filter((one) => one.feature === pair[1])[nth]
      return [
        {
          key: `${feature}:${nth}`,
          section: title,
          sides: pair
            ? [
                sideOf(feature, pair[2], slots),
                sideOf(pair[1], pair[3], down?.slots ?? defaultsOf(pair[1]).slots),
              ]
            : [
                {
                  label: conditionText({ feature, slots }).name,
                  condition: { feature, slots },
                },
              ],
          picked: null,
          several: SEVERAL.has(feature),
        },
      ]
    })
  })
}

/** `side` given `condition`, and the other the numbers that mean the same on it. */
function withCondition(row: ConditionRow, side: number, condition: ScreenCondition): ConditionRow {
  return {
    ...row,
    sides: row.sides.map((one, i) =>
      i === side ? { ...one, condition } : { ...one, condition: carried(one.condition, condition) },
    ),
  }
}
/** What is typed for one side holds for its opposite. */
const carried = (to: ScreenCondition, { slots }: ScreenCondition): ScreenCondition => ({
  ...to,
  slots: Object.fromEntries(Object.entries(to.slots).map(([key, own]) => [key, slots[key] ?? own])),
})

/** How far the numbers of two of a kind are apart. */
const apart = (a: Slots, b: Slots) =>
  Object.keys(a).reduce((sum, key) => sum + Math.abs((a[key] ?? 0) - (b[key] ?? 0)), 0)

/** `rows` with `conditions` picked in them, each where it fits best; more of a kind are added. */
export function place(
  rows: readonly ConditionRow[],
  conditions: readonly ScreenCondition[],
): ConditionRow[] {
  const placed = rows.map((row) => ({ ...row, picked: null as number | null }))
  const sideFor = (row: ConditionRow, { feature }: ScreenCondition) =>
    row.sides.findIndex(({ condition }) => condition.feature === feature)
  const put = (at: number, condition: ScreenCondition) => {
    const side = sideFor(placed[at]!, condition)
    placed[at] = { ...withCondition(placed[at]!, side, condition), picked: side }
  }
  // Those with a row of their own first, or one renamed by its numbers would take it.
  const left = conditions.filter((condition) => {
    const at = placed.findIndex(
      (row) => row.picked === null && row.sides.some((side) => isSame(side.condition, condition)),
    )
    if (at >= 0) put(at, condition)
    return at < 0
  })
  for (const condition of left) {
    const free = placed
      .map((row, at) => ({ row, at, side: sideFor(row, condition) }))
      .filter(({ row, side }) => row.picked === null && side >= 0)
      .toSorted(
        (a, b) =>
          apart(a.row.sides[a.side]!.condition.slots, condition.slots) -
          apart(b.row.sides[b.side]!.condition.slots, condition.slots),
      )[0]
    if (free) {
      put(free.at, condition)
      continue
    }
    const last = placed.findLastIndex((row) => sideFor(row, condition) >= 0)
    if (last < 0) continue
    placed.splice(last + 1, 0, another(placed, placed[last]!))
    put(last + 1, condition)
  }
  // One number for all candlesticks: one picked next is as recent as those picked already.
  const within = conditions.find(({ feature }) => candleOf(feature))?.slots['within']
  return within === undefined ? placed : candlesWithin(placed, within)
}

export const isCandle = (row: ConditionRow) => candleOf(row.sides[0]!.condition.feature) !== null
const as = (row: ConditionRow, within: number): ConditionRow =>
  isCandle(row)
    ? {
        ...row,
        sides: row.sides.map((side) => ({
          ...side,
          condition: { ...side.condition, slots: { ...side.condition.slots, within } },
        })),
      }
    : row
/** The same for every candlestick, picked or not; it picks none, as it does not say which. */
export const candlesWithin = (rows: readonly ConditionRow[], within: number) =>
  rows.map((row) => as(row, within))

/** One more row like `row`, not picked, under a key of its own. */
function another(rows: readonly ConditionRow[], row: ConditionRow): ConditionRow {
  const kind = row.key.split(':')[0]!
  const numbers = rows
    .filter(({ key }) => key.startsWith(`${kind}:`))
    .map(({ key }) => Number(key.slice(kind.length + 1)))
  return { ...row, key: `${kind}:${Math.max(...numbers) + 1}`, picked: null }
}
export const addRow = (rows: readonly ConditionRow[], key: string): ConditionRow[] => {
  const last = rows.findLastIndex((one) => one.key.split(':')[0] === key.split(':')[0])
  return last < 0 ? [...rows] : rows.toSpliced(last + 1, 0, another(rows, rows[last]!))
}

/** Picks a side of a row, or lets go of the one picked. */
export function pick(rows: readonly ConditionRow[], key: string, side: number): ConditionRow[] {
  return only(
    rows.map((row) =>
      row.key === key ? { ...row, picked: row.picked === side ? null : side } : row,
    ),
    key,
  )
}

/** Numbers typed into a row put it to use: on the side picked, or else the first. */
export function change(
  rows: readonly ConditionRow[],
  key: string,
  condition: ScreenCondition,
): ConditionRow[] {
  return only(
    rows.map((row) => {
      if (row.key !== key) return row
      const side = row.picked ?? 0
      return { ...withCondition(row, side, condition), picked: side }
    }),
    key,
  )
}

/** The same asked for in another row as well is asked for once: in the one just used. */
function only(rows: readonly ConditionRow[], key: string): ConditionRow[] {
  const used = rows.find((row) => row.key === key)
  const own = used && conditionOf(used)
  if (!own) return [...rows]
  return rows.map((row) => {
    const other = conditionOf(row)
    return row.key !== key && other && isSame(other, own) ? { ...row, picked: null } : row
  })
}

export const conditionsOf = (rows: readonly ConditionRow[]): ScreenCondition[] =>
  rows.flatMap((row) => conditionOf(row) ?? [])
