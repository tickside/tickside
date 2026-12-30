import type { QueryClient } from '@tanstack/vue-query'

import {
  loadQueryCache,
  saveQueryCache,
  type CachedQuery,
} from '@/platform/user-data/query-cache-storage'

/**
 * Which queries survive a closed popup, by the first segment of their key, and for how long.
 * Live data (quotes, intraday bars) is shown at once and refreshed by the normal polling; the
 * directory saves a ~680 KB download per open.
 *
 * Restored data skips `queryFn`, so a persisted query whose data shape changes must change its key
 * too (e.g. append a version), or the old shape reaches `select` and the components.
 */
const PERSISTED: Record<string, number> = {
  quotes: 24 * 60 * 60_000,
  candles: 24 * 60 * 60_000,
  directory: 12 * 60 * 60_000,
  calendars: 7 * 24 * 60 * 60_000,
  technical: 12 * 60 * 60_000,
  // The watchlist's 盤中 columns (queries/fundamentals.ts `extrasKeys`), a few KB per group.
  extras: 24 * 60 * 60_000,
  // That an exchange's price adjustments were asked for again since its last closes: `true`, keyed
  // by them. The reports take seconds, and every page opened would wait for them; not kept longer,
  // as when the last event of a day is out was never measured.
  'price-adjustments': 4 * 60 * 60_000,
  // An exchange's reductions and splits since 2011 (queries/price-scale.ts): ~15 KB, up to 12 s.
  'share-changes': 7 * 24 * 60 * 60_000,
  // What a sector's stocks share with it and the market: up to ~20 KB for some ten requests, keyed
  // by the day fitted through. Each is kept as it comes, for a popup closed before the last.
  'sector-shares': 24 * 60 * 60_000,
  'stock-sectors': 24 * 60 * 60_000,
  // One security's daily chips, keyed by the day due: 1–2 KB for a request each.
  'chip-series': 24 * 60 * 60_000,
  // 基本's company history (queries/company-history.ts `companyKeys`): 5–20 KB per part shown.
  company: 12 * 60 * 60_000,
  // 注意、處置 lists (queries/trading-notices.ts `noticeKeys`), keyed by day: ~10–20 KB.
  notices: 24 * 60 * 60_000,
  // 類股〔概念〕's ranking of all 101 concepts (queries/concept-ranking.ts): ~6 KB, 41 requests.
  'concept-ranking': 24 * 60 * 60_000,
}

const SAVE_DELAY_MS = 2_000

const maxAgeOf = (key: readonly unknown[]) =>
  // Of candles today's minutes only: the charts are kept one by one (queries/candles.ts).
  typeof key[0] === 'string' && (key[0] !== 'candles' || key[1] === '1m')
    ? PERSISTED[key[0]]
    : undefined

/**
 * Seeds the client with the last snapshot. `updatedAt` is preserved, so staleness rules still
 * apply: data older than its `staleTime` is displayed and refetched immediately.
 */
export async function restoreQueryCache(client: QueryClient, now = Date.now()): Promise<void> {
  for (const { key, data, updatedAt } of await loadQueryCache()) {
    const maxAge = maxAgeOf(key)
    if (maxAge !== undefined && now - updatedAt < maxAge) {
      // Nothing observes this one, and by default it would be dropped after five minutes.
      if (key[0] === 'price-adjustments' || key[0] === 'share-changes') {
        client.setQueryDefaults([key[0]], { gcTime: maxAge })
      }
      client.setQueryData(key, data, { updatedAt })
    }
  }
}

/** Collects the persistable, successfully fetched queries. Exported for tests. */
export function snapshotQueries(client: QueryClient, now = Date.now()): CachedQuery[] {
  return client
    .getQueryCache()
    .getAll()
    .flatMap((query) => {
      const maxAge = maxAgeOf(query.queryKey)
      const { data, dataUpdatedAt, status } = query.state
      if (maxAge === undefined || status !== 'success' || data === undefined) return []
      if (now - dataUpdatedAt >= maxAge) return []
      return [{ key: [...query.queryKey], data, updatedAt: dataUpdatedAt }]
    })
}

/** Writes a snapshot a moment after persistable queries change (and when the page hides). */
export function persistQueryCache(client: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const save = () => {
    clearTimeout(timer)
    timer = undefined
    void saveQueryCache(snapshotQueries(client)).catch((error: unknown) => {
      console.error('[tickside] failed to save query cache', error)
    })
  }
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (
      event.type === 'updated' &&
      event.action.type === 'success' &&
      maxAgeOf(event.query.queryKey)
    ) {
      timer ??= setTimeout(save, SAVE_DELAY_MS)
    }
  })
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer !== undefined) save()
  }
  document.addEventListener('visibilitychange', onHide)
  return () => {
    unsubscribe()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHide)
  }
}
