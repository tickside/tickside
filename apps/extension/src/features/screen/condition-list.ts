import {
  asksTheSame,
  catalogue,
  isEqual,
  isSame,
  type CatalogueSection,
  type ScreenCondition,
} from './screen-conditions'

/**
 * The conditions picked, in the order they were, and how 加條件 shows them among all there are.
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
 * `section` as it is shown: each entry with the one picked that goes by its name, and after them
 * whatever else is picked, at numbers of its own (站上 10 日線) or a second of the same name.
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
  return left.length > 0 ? [...groups, left.map((own) => ({ entry: own, own }))] : groups
}
