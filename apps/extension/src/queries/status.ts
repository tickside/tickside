import { useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, onScopeDispose, shallowRef, type ComputedRef } from 'vue'

import { onSkippedRows, skippedRowsSeen, type SeenSkippedRow } from '@/platform/skipped-rows'

export interface DataStatus {
  /** Most recent successful quote update (epoch ms), 0 if none yet. */
  updatedAt: number
  /** True while the latest attempt of any quote source failed. */
  failing: boolean
}

function read(client: ReturnType<typeof useQueryClient>): DataStatus {
  const quotes = client.getQueryCache().findAll({ queryKey: ['quotes'] })
  return {
    updatedAt: Math.max(0, ...quotes.map((query) => query.state.dataUpdatedAt)),
    failing: quotes.some(
      (query) => query.state.status === 'error' || query.state.fetchFailureCount > 0,
    ),
  }
}

/** Freshness of the quotes on screen, for a single page-level status line. */
export function useDataStatus() {
  const client = useQueryClient()
  const status = shallowRef<DataStatus>(read(client))
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.query.queryKey[0] === 'quotes') status.value = read(client)
  })
  onScopeDispose(unsubscribe)
  return status
}

/** How long a skipped row stays on the status line after it was last seen. */
const SKIPPED_SHOWN_MS = 30 * 60_000

const SOURCE_NAMES: Record<string, string> = {
  twse: '證交所',
  tpex: '櫃買中心',
  mis: '證交所 MIS',
  yahoo: 'Yahoo 股市',
  taifex: '期交所',
  tdcc: '集保',
  nasdaq: 'Nasdaq',
  cmoney: 'CMoney',
}

/**
 * Rows of lists left out in the last half hour because they could not be read (ADR 0022): the
 * rest of each list shows. `null` when there are none; else the line's hover, source by source.
 */
export function useSkippedRowsNote(): ComputedRef<string | null> {
  const rows = shallowRef<readonly SeenSkippedRow[]>(skippedRowsSeen())
  onScopeDispose(onSkippedRows((next) => (rows.value = next)))
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  return computed(() => skippedRowsNote(rows.value, now.value.getTime()))
}

export function skippedRowsNote(rows: readonly SeenSkippedRow[], now: number): string | null {
  const recent = rows.filter((row) => now - row.at < SKIPPED_SHOWN_MS)
  if (recent.length === 0) return null
  // Which lists, not how many rows: rows of one list skipped for the same reason are one entry.
  const lines = [
    ...new Set(recent.map((row) => `${SOURCE_NAMES[row.source] ?? row.source}（${row.list}）`)),
  ]
  return [
    '這些資料有幾筆讀不懂，已略過，其餘照常顯示：',
    ...lines,
    '可能是資料來源改了格式。',
  ].join('\n')
}
