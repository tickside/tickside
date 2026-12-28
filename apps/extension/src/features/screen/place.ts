import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * Where the results were left for a stock's detail page, for as long as this page lives: the
 * screen is gone by then, and starting from the top each time would make going through a list of
 * candidates a chore. Only for the very same question.
 */
interface Place {
  /** Rows listed. */
  count: number
  /** The one shown large, if they were gone through one by one. */
  flipped: InstrumentId | null
  scroll: number
}

let last: { key: string; place: Place } | null = null

export const rememberPlace = (key: string, place: Place) => {
  last = { key, place }
}
/** Once: coming here another way starts from the top. */
export function recallPlace(key: string): Place | null {
  const place = last?.key === key ? last.place : null
  last = null
  return place
}

let away = false
/** 選股 is left for the page of its conditions; asked once on the way back, for the keyboard. */
export const leaveForConditions = () => (away = true)
export function backFromConditions(): boolean {
  const back = away
  away = false
  return back
}
