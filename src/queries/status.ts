import { useQueryClient } from '@tanstack/vue-query'
import { onScopeDispose, shallowRef } from 'vue'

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
