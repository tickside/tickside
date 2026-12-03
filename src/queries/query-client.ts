import { QueryClient } from '@tanstack/vue-query'

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Upstreams are unofficial and rate-limited; a failed poll is retried by the next tick.
        retry: false,
        refetchOnWindowFocus: false,
        gcTime: 5 * 60_000,
      },
    },
  })
}
