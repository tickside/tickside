import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { addToGroup, removeFromGroup } from '@/features/watchlist/actions'
import { flagsView, type FlagsView } from '@/features/watchlist/trading-flags'
import { useMarketCalendars } from '@/queries/calendars'
import { useTradingFlags } from '@/queries/trading-notices'
import { useWatchlist } from '@/stores/watchlist'

/**
 * What every row of a market list does, however it is laid out (`QuoteRows`, 選股's rows with
 * charts): 注意、處置 tags, ＋ for the current group, and the right-click menu to pick another one.
 */
interface Named {
  id: InstrumentId
  name: string
}

export function useRowActions<T extends Named>(rows: MaybeRefOrGetter<readonly T[]>) {
  const trading = useTradingFlags(() => toValue(rows).map((row) => row.id))
  const calendars = useMarketCalendars()
  const flags = computed(() => {
    const result = new Map<InstrumentId, FlagsView>()
    for (const { id } of toValue(rows)) {
      const view = flagsView(trading.flagsOf.value(id), calendars.value.tse)
      if (view) result.set(id, view)
    }
    return result
  })

  const watchlist = useWatchlist()
  const inGroup = computed(() => new Set(watchlist.activeGroup.value?.items ?? []))
  const groupName = computed(() => watchlist.activeGroup.value?.name ?? '自選')
  function toggle(row: T) {
    const groupId = watchlist.activeGroup.value?.id
    if (!groupId) return
    if (inGroup.value.has(row.id)) removeFromGroup(row.id, groupId, row.name)
    else addToGroup(row.id, groupId, row.name)
  }

  const menu = shallowRef<{
    row: T
    reference: Element | { getBoundingClientRect: () => DOMRect }
    returnFocus: HTMLElement | null
  } | null>(null)
  function openMenuAt(event: MouseEvent, row: T) {
    const { clientX: x, clientY: y } = event
    const target = event.currentTarget
    menu.value = {
      row,
      reference: { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) },
      returnFocus: target instanceof HTMLElement ? target : null,
    }
  }
  function onRowKeydown(event: KeyboardEvent, row: T) {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
    event.preventDefault()
    const element = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
    if (element) menu.value = { row, reference: element, returnFocus: element }
  }

  return { flags, inGroup, groupName, toggle, menu, openMenuAt, onRowKeydown }
}
