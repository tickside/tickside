import { readonly, shallowRef } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * An instrument being dragged between areas of one page: a watchlist row onto the pinned strip,
 * or a pinned tile onto the watchlist. Each area still reorders its own items by index; this
 * only says what is in flight, so the other area can accept it during `dragover` (when the
 * DataTransfer payload cannot be read yet) and show where it would land.
 */
export type DragSource = 'watchlist' | 'pinned'

export interface InstrumentDrag {
  id: InstrumentId
  /** What the toast calls it, e.g. 台積電. */
  label: string
  source: DragSource
}

const current = shallowRef<InstrumentDrag | null>(null)

/** The drag in flight on this page, if any. */
export const instrumentDrag = readonly(current)

export function startInstrumentDrag(event: DragEvent, drag: InstrumentDrag): void {
  current.value = drag
  if (!event.dataTransfer) return
  event.dataTransfer.setData('text/plain', drag.id)
  // Within its own area a drag moves; into the other area it copies (a row stays in its group).
  event.dataTransfer.effectAllowed = 'copyMove'
}

export function endInstrumentDrag(): void {
  current.value = null
}

/** True while the other area's item is over this one (so this area should accept the drop). */
export function isForeignDrag(here: DragSource): boolean {
  return current.value !== null && current.value.source !== here
}

/**
 * True when a `dragleave` on an area means the pointer left the area, not just moved onto one of
 * its children (`.self` misses leaving through a child, which left a stale drop line behind).
 */
export function leftArea(event: DragEvent): boolean {
  const area = event.currentTarget
  const to = event.relatedTarget
  return !(area instanceof Node) || !(to instanceof Node) || !area.contains(to)
}
