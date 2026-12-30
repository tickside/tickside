import {
  asksTheSame,
  catalogue,
  conditionText,
  defaultsOf,
  isEqual,
  isSame,
  type CatalogueSection,
  type ScreenCondition,
} from './screen-conditions'

/**
 * The conditions picked, in the order they were, and how they show among all there are.
 * What is picked is kept once, here; the catalogue only looks up whether it has it.
 */
type Conditions = readonly ScreenCondition[]

/** Where `one` is among those picked: with its numbers, or else by its name. */
export function placeOf(conditions: Conditions, one: ScreenCondition | null): number | null {
  if (!one) return null
  const exact = conditions.findIndex((own) => isEqual(own, one))
  const at = exact < 0 ? conditions.findIndex((own) => isSame(own, one)) : exact
  return at < 0 ? null : at
}

/** Whether letting go of `one` loses what a second press would not bring back. */
export const isTyped = (one: ScreenCondition) =>
  !catalogue().some(({ entries }) => entries.some((entry) => isEqual(entry, one)))

/**
 * `removed` again where it was, beside `stayed` and what has been picked since. One picked anew
 * meanwhile has only the numbers it began with, so it makes way.
 */
export function putBack(
  now: Conditions,
  removed: Conditions,
  { stayed = [], at = now.length }: { stayed?: Conditions; at?: number } = {},
): Conditions {
  const others = (all: Conditions) =>
    all.filter(
      (one) =>
        isTyped(one) ||
        stayed.some((own) => isEqual(own, one)) ||
        !removed.some((own) => isSame(own, one)),
    )
  return [...others(now.slice(0, at)), ...removed, ...others(now.slice(at))]
}

/**
 * Each asked for once, as a must if either is. Only when the page is left: typing passes by the
 * numbers of others on its way (↑ from 18 to 22), and a list that moves loses the next press.
 */
export const withoutRepeats = (conditions: Conditions): Conditions =>
  conditions.filter((one, i) => {
    const same = conditions.filter((other) => asksTheSame(one, other))
    return one === (same.find(({ bonus }) => !bonus) ?? same[0]) && conditions.indexOf(one) === i
  })

const has = ({ entries }: CatalogueSection, { feature }: ScreenCondition) =>
  entries.some((entry) => entry.feature === feature)
export const pickedIn = (section: CatalogueSection, conditions: Conditions) =>
  conditions.filter((one) => has(section, one))

export interface Cell {
  /** As the catalogue has it, which is what a press picks. */
  entry: ScreenCondition
  /** The one picked, with the numbers it was given. */
  own: ScreenCondition | undefined
}
/**
 * `section` as it is shown: each entry with the one picked that goes by its name. Whatever else is
 * picked, at numbers of its own (站上 10 日線) or a second of the same name, is under the entry it
 * came from and on its side, the shortest first: each side fills up from the top, so that a length
 * picked on both has its opposite beside it and neither side leaves gaps.
 */
export function cellsOf(section: CatalogueSection, conditions: Conditions): (Cell | null)[][] {
  const left = [...pickedIn(section, conditions)]
  const groups = section.groups.map((group) =>
    group.map((entry): Cell | null => {
      if (!entry) return null
      const at = placeOf(left, entry)
      return { entry, own: at === null ? undefined : left.splice(at, 1)[0] }
    }),
  )
  if (left.length === 0) return groups
  return groups.map((group) => {
    const lines = Array.from({ length: Math.ceil(group.length / 2) }, (_, i) => [
      group[i * 2] ?? null,
      group[i * 2 + 1] ?? null,
    ])
    const under = lines.map((): [Cell[], Cell[]] => [[], []])
    for (const own of left.toSorted((a, b) => (a.slots['days'] ?? 0) - (b.slots['days'] ?? 0))) {
      const isKin = (cell: Cell | null | undefined) => cell?.entry.feature === own.feature
      const at = lines.findLastIndex((line) => line.some(isKin))
      if (at >= 0) under[at]![lines[at]!.findIndex(isKin) === 0 ? 0 : 1].push({ entry: own, own })
    }
    return lines.flatMap((line, at) => {
      const [one, other] = under[at]!
      const more = Array.from({ length: Math.max(one.length, other.length) }, (_, i) => [
        one[i] ?? null,
        other[i] ?? null,
      ])
      return [...line, ...more.flat()]
    })
  })
}

/** One more of `feature` at another length, for those asked for at several at once. */
export interface More {
  feature: string
  more: string
}
/** Both sides, and the lengths to begin with: the usual ones the catalogue does not have first. */
const KINDS: readonly { sides: readonly [More, More]; days: readonly number[] }[] = [
  {
    sides: [
      { feature: 'ma-cross-up', more: '站上其他均線' },
      { feature: 'ma-cross-down', more: '跌破其他均線' },
    ],
    days: [10, 5, 120, 240],
  },
  {
    sides: [
      { feature: 'above-ma', more: '在其他均線之上' },
      { feature: 'below-ma', more: '在其他均線之下' },
    ],
    days: [10, 5, 120, 240],
  },
  {
    sides: [
      { feature: 'new-high', more: '其他天數新高' },
      { feature: 'new-low', more: '其他天數新低' },
    ],
    days: [20, 120, 10, 5],
  },
]
/** `groups` with a line to add another length by, under the last of each kind that has several. */
export function withMore(groups: readonly (readonly (Cell | null)[])[]): (Cell | More | null)[][] {
  return groups.map((group) => {
    const cells: (Cell | More | null)[] = [...group]
    for (const { sides } of KINDS) {
      const last = cells.findLastIndex(
        (cell) =>
          cell && 'entry' in cell && sides.some(({ feature }) => feature === cell.entry.feature),
      )
      // After the whole line, whichever side of it that is.
      if (last >= 0) cells.splice(last - (last % 2) + 2, 0, ...sides)
    }
    return cells
  })
}
/** Another of `feature`, at a length that is neither picked nor in the catalogue. */
export function another(feature: string, conditions: Conditions): ScreenCondition | null {
  const days = KINDS.find(({ sides }) => sides.some((one) => one.feature === feature))?.days ?? []
  const taken = [...conditions, ...catalogue().flatMap(({ entries }) => entries)]
  return (
    [...days, ...Array.from({ length: 236 }, (_, i) => i + 5)]
      .map((length) => defaultsOf(feature, { days: length }))
      .find((one) => !taken.some((own) => isSame(own, one))) ?? null
  )
}

/** Without the spaces a name is set with, and whichever width and case it is typed in. */
const plain = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll(/\s+/g, '')
/** Whether `texts` have every word of `term` between them. */
export function matches(term: string, texts: readonly string[]): boolean {
  const within = texts.map(plain)
  return term
    .split(/\s+/)
    .map(plain)
    .every((word) => within.some((one) => one.includes(word)))
}

/**
 * What of `section` goes by `term`, in its name or in what it says it asks. Opposites stay side by
 * side; where only ever one of the two is meant (連買), the halves left empty are filled up.
 */
export function cellsMatching(
  term: string,
  section: CatalogueSection,
  conditions: Conditions,
): (Cell | null)[][] {
  const fits = (cell: Cell | null) =>
    cell &&
    [cell.entry, ...(cell.own ? [cell.own] : [])].some((one) => {
      const { name, detail } = conditionText(one)
      return matches(term, [name, detail])
    })
      ? cell
      : null
  return cellsOf(section, conditions).flatMap((group) => {
    const pairs = group.flatMap((cell, i) =>
      i % 2 === 0 ? [[fits(cell), fits(group[i + 1] ?? null)]] : [],
    )
    const found = pairs.filter((pair) => pair.some(Boolean))
    if (found.length === 0) return []
    const both = found.some((pair) => pair.every(Boolean))
    return [both ? found.flat() : found.flat().filter(Boolean)]
  })
}
