import {
  asksTheSame,
  catalogue,
  conditionText,
  defaultsOf,
  isEqual,
  isSame,
  type ScreenCondition,
} from './screen-conditions'

/**
 * The conditions as 條件頁 lists them: a row each, by name. Picking one opens its own numbers under
 * it. Those of the catalogue are always there; others of a kind (站上 10 日線) are added, and gone
 * once let go.
 */
export interface ConditionRow {
  /** Stays the same whatever numbers are typed, which can rename the condition. */
  key: string
  section: string
  /** With the numbers in use; as the catalogue has it while not picked. */
  condition: ScreenCondition
  picked: boolean
  /** As the catalogue has it; `null` for one that was added. */
  preset: ScreenCondition | null
}

/** Those asked for at other lengths too, with the lengths to start from, the usual ones first. */
interface Kind {
  features: readonly { feature: string; more: string }[]
  days: readonly number[]
}
const AVERAGES = [10, 5, 120, 240, 20, 60]
const KINDS: readonly Kind[] = [
  {
    features: [
      { feature: 'ma-cross-up', more: '站上其他均線' },
      { feature: 'ma-cross-down', more: '跌破其他均線' },
    ],
    days: AVERAGES,
  },
  {
    features: [
      { feature: 'above-ma', more: '在其他均線之上' },
      { feature: 'below-ma', more: '在其他均線之下' },
    ],
    days: AVERAGES,
  },
  {
    features: [
      { feature: 'new-high', more: '其他天數新高' },
      { feature: 'new-low', more: '其他天數新低' },
    ],
    days: [20, 120, 10, 5, 60, 250],
  },
]
const kindOf = ({ condition }: ConditionRow) =>
  KINDS.find(({ features }) => features.some(({ feature }) => feature === condition.feature))

/** What can be added below `rows[at]`: only after the last of its kind. */
export function moreAfter(rows: readonly ConditionRow[], at: number): Kind['features'] {
  const kind = kindOf(rows[at]!)
  const next = rows[at + 1]
  return kind && !(next && kindOf(next) === kind) ? kind.features : []
}

/** Every row there is, none picked. */
export const emptyRows = (): ConditionRow[] =>
  catalogue().flatMap(({ title, entries }) => {
    const seen = new Map<string, number>()
    return entries.map((condition): ConditionRow => {
      const nth = seen.get(condition.feature) ?? 0
      seen.set(condition.feature, nth + 1)
      return {
        key: `${condition.feature}:${nth}`,
        section: title,
        condition,
        picked: false,
        preset: condition,
      }
    })
  })

/** Let go: back to how the catalogue has it, and gone if it is not in there. */
const letGo = (row: ConditionRow): ConditionRow[] =>
  row.preset ? [{ ...row, condition: row.preset, picked: false }] : []

/** `rows` and one more for `condition`, below the last of its kind. */
function withOne(rows: readonly ConditionRow[], condition: ScreenCondition): ConditionRow[] {
  const { feature } = condition
  const like = rows.find((row) => row.condition.feature === feature)
  if (!like) return [...rows]
  const kind = kindOf(like)
  const last = rows.findLastIndex((row) =>
    kind ? kindOf(row) === kind : row.condition.feature === feature,
  )
  const numbers = rows
    .filter(({ key }) => key.startsWith(`${feature}:`))
    .map(({ key }) => Number(key.slice(feature.length + 1)))
  return rows.toSpliced(last + 1, 0, {
    key: `${feature}:${Math.max(...numbers) + 1}`,
    section: like.section,
    condition,
    picked: true,
    preset: null,
  })
}

/** `rows` with exactly `conditions` picked: each where it is already, or else in a row by itself. */
export function place(
  rows: readonly ConditionRow[],
  conditions: readonly ScreenCondition[],
): ConditionRow[] {
  const left = [...conditions]
  const take = (own: ScreenCondition) => {
    const equal = left.findIndex((one) => isEqual(one, own))
    const at = equal < 0 ? left.findIndex((one) => isSame(one, own)) : equal
    return at < 0 ? undefined : left.splice(at, 1)[0]
  }
  // Rows in use first: one typed to 100 days keeps them, rather than going back to 20.
  const kept = rows.flatMap((row) => {
    const condition = row.picked ? take(row.condition) : undefined
    return condition ? [{ ...row, condition }] : letGo(row)
  })
  const placed = kept.map((row) => {
    const condition = row.picked ? undefined : take(row.condition)
    return condition ? { ...row, condition, picked: true } : row
  })
  return left.reduce<ConditionRow[]>(withOne, placed)
}

/** Picks a row, or lets go of it. */
export const toggle = (rows: readonly ConditionRow[], key: string): ConditionRow[] =>
  rows.flatMap((row) => {
    if (row.key !== key) return [row]
    return row.picked ? letGo(row) : [{ ...row, picked: true }]
  })

/**
 * Other numbers for a row. No other row is touched, also when both now ask for the same: typing
 * passes by other numbers on its way (↑ from 18 to 22), and a list that moves loses the next press.
 */
export const change = (
  rows: readonly ConditionRow[],
  key: string,
  condition: ScreenCondition,
): ConditionRow[] =>
  rows.map((row) => (row.key === key ? { ...row, condition, picked: true } : row))

/** One more of `feature`, picked, at a length none has yet. */
export function addRow(rows: readonly ConditionRow[], feature: string): ConditionRow[] {
  const days = KINDS.find(({ features }) => features.some((one) => one.feature === feature))?.days
  const free = (condition: ScreenCondition) =>
    !rows.some(
      (row) =>
        isSame(row.condition, condition) || (row.preset !== null && isSame(row.preset, condition)),
    )
  const every = [...(days ?? []), ...Array.from({ length: 236 }, (_, i) => i + 5)]
  const condition = every.map((length) => defaultsOf(feature, { days: length })).find(free)
  return condition ? withOne(rows, condition) : [...rows]
}

/** Other numbers than it started with, which letting go of it loses. */
export const isTyped = ({ condition, preset }: ConditionRow): boolean =>
  preset === null || !isEqual(condition, preset)

/** What is picked; the same asked for in two rows is asked for once, as a must if either is. */
export const conditionsOf = (rows: readonly ConditionRow[]): ScreenCondition[] =>
  rows
    .flatMap(({ picked, condition }) => (picked ? [condition] : []))
    .filter((one, i, all) => {
      const same = all.filter((other) => asksTheSame(one, other))
      return one === (same.find(({ bonus }) => !bonus) ?? same[0]) && all.indexOf(one) === i
    })

export const nameOfRow = ({ condition }: ConditionRow) => conditionText(condition).name
