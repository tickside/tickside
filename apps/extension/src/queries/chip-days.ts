import type { QueryClient, QueryKey } from '@tanstack/vue-query'

import { CHIP_DAYS } from '@tickside/core/compute/stock-features/history'
import { background, hurry } from '@tickside/core/data/http/rate-limiter'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '@tickside/core/data/sources/yahoo/chips'
import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * One request per security and dataset, whoever asks: the 籌碼 tab, the tags under the header and
 * the watchlist's 今日焦點 each keep their own reading of the same answer, on their own schedule.
 * Its own module: the watchlist's chunk must not carry the rest of `chips.ts`.
 */
/** Shorter than any caller's own pace, so asking on schedule always gets a new answer. */
const SHARED_MS = 4 * 60_000

/** Unhurried requests on their way, for one who opens that very security meanwhile. */
const quietly = new Map<string, AbortSignal>()

const shared =
  <T>(
    dataset: string,
    fetch: (id: InstrumentId, days: number, signal?: AbortSignal) => Promise<T>,
  ) =>
  /**
   * The last {@link CHIP_DAYS} days, oldest first. `caller`: the key of the query asking.
   * `unhurried`: nobody is looking at this one, so it gives way to what they do look at.
   */
  (
    client: QueryClient,
    id: InstrumentId,
    caller: QueryKey,
    { unhurried = false }: { unhurried?: boolean } = {},
  ): Promise<T> => {
    const queryKey = ['chip-days', dataset, id]
    const quiet = quietly.get(queryKey.join())
    if (!unhurried && quiet) hurry(quiet)
    const [answered = 0, seen = 0] = [queryKey, caller].map(
      (key) => client.getQueryState(key)?.dataUpdatedAt,
    )
    return client.fetchQuery({
      queryKey,
      queryFn: async ({ signal }) => {
        if (!unhurried) return fetch(id, CHIP_DAYS, signal)
        const own = background(signal)
        quietly.set(queryKey.join(), own)
        try {
          return await fetch(id, CHIP_DAYS, own)
        } finally {
          quietly.delete(queryKey.join())
        }
      },
      // One who has this answer already and asks again, by hand too, wants another.
      staleTime: seen >= answered ? 0 : SHARED_MS,
    })
  }
export const institutionalDays = shared('institutional', fetchYahooInstitutionalHistory)
export const marginDays = shared('margin', fetchYahooMarginHistory)
