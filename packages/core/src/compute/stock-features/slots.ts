import { FEATURES, slotsOf, type Feature, type Slot } from './features'

/** Numbers for a feature's slots, brought to what it can be asked. */

export type Slots = Readonly<Record<string, number>>

/** Days, weeks and an index are whole. */
export const isWhole = ({ unit }: Slot) => !['times', 'ratio', 'price', 'money'].includes(unit)

/** `value` as the slot takes it: within its bounds, whole where it counts something. */
export function fit(slot: Slot, value: number): number {
  if (!Number.isFinite(value)) return slot.default
  const near = isWhole(slot) ? Math.round(value) : Number(value.toFixed(4))
  return Math.min(slot.max, Math.max(slot.min, near))
}

/** A feature's slot `key` as the numbers beside it leave it. */
export function boundedBy(
  { slots: all, ascending = [] }: Feature,
  key: string,
  slots: Slots,
): Slot {
  const slot = all[key]!
  const at = ascending.indexOf(key)
  if (at < 0) return slot
  const [below, above] = [slots[ascending[at - 1] ?? ''], slots[ascending[at + 1] ?? '']]
  return {
    ...slot,
    min: Math.max(slot.min, below === undefined ? slot.min : below + 1),
    max: Math.min(slot.max, above === undefined ? slot.max : above - 1),
  }
}

const areInOrder = ({ ascending = [], range }: Feature, slots: Slots) =>
  (!range || slots[range[0]]! <= slots[range[1]]!) &&
  ascending.every((key, i) => i === 0 || slots[ascending[i - 1]!]! < slots[key]!)

export const defaultSlots = (feature: Feature, given: Slots = {}): Slots =>
  Object.fromEntries(
    Object.entries(slotsOf(feature, given)).map(([key, value]) => [key, Number(value)]),
  )

/**
 * The slots of the feature `id` from numbers of anywhere, as what was stored: each within its
 * bounds, those left out at their defaults, and all of them where together they make no sense.
 * `null`: there is no such feature.
 */
export function usableSlots(id: string, given: Slots): Slots | null {
  const feature = FEATURES.get(id)
  if (!feature) return null
  const slots = Object.fromEntries(
    Object.entries(feature.slots).map(([key, slot]) => [
      key,
      fit(slot, given[key] ?? slot.default),
    ]),
  )
  return areInOrder(feature, slots) ? slots : defaultSlots(feature)
}
