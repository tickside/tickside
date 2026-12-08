import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { movePinned, pin, pinAt, resolvePinned, shiftPinned, unpin } from '@/domain/pinned'

import { useSettings } from './settings'

/** The pinned strip (synced settings). `pin` throws PinnedError when the strip is full. */
export function usePinned() {
  const settings = useSettings()
  const list = computed(() => resolvePinned(settings.settings.value?.pinned ?? null))
  const save = (next: InstrumentId[]) => settings.set('pinned', next)
  return {
    list,
    has: (id: InstrumentId) => list.value.includes(id),
    pin: (id: InstrumentId) => save(pin(list.value, id)),
    /** Pins (or moves) `id` in front of the tile now at `before`; throws PinnedError when full. */
    pinAt: (id: InstrumentId, before: number) => save(pinAt(list.value, id, before)),
    unpin: (id: InstrumentId) => save(unpin(list.value, id)),
    shift: (id: InstrumentId, step: -1 | 1) => save(shiftPinned(list.value, id, step)),
    move: (from: number, to: number) => save(movePinned(list.value, from, to)),
    /** Restores an earlier list (undo). */
    replace: (next: readonly InstrumentId[]) => save([...next]),
  }
}
