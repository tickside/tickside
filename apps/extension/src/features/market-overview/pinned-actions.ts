import type { InstrumentId } from '@tickside/core/domain/instrument'
import { PinnedError } from '@/domain/pinned'
import { usePinned } from '@/stores/pinned'
import { toast } from '@/ui/toast/toast'

/** Pins or unpins with the same feedback from every entry point (row menu, detail page, tile). */
export function togglePinned(id: InstrumentId, label: string): void {
  const pinned = usePinned()
  if (pinned.has(id)) {
    const before = [...pinned.list.value]
    pinned.unpin(id)
    toast(`已取消置頂${label}`, {
      action: {
        label: '復原',
        // Put it back where it was rather than at the end.
        run: () => pinned.replace(before),
      },
    })
    return
  }
  try {
    pinned.pin(id)
    toast(`已把${label}置頂`)
  } catch (error) {
    if (!(error instanceof PinnedError)) throw error
    toast(error.message, { tone: 'warning' })
  }
}
