import { useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { DirectoryEntry } from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { useLocalDirectory } from './directory'
import { quoteKeys } from './quotes'

/**
 * Names for instruments on a screen that shows no quotes (group management): whatever the quote
 * cache already holds (persisted, so the watchlist's last names, US stocks included), else the
 * local securities list. Nothing is fetched for the names but that list, and only while
 * `enabled`. The cache is read once per call, which is enough for a page that does not poll.
 */
export function useKnownNames(enabled: MaybeRefOrGetter<boolean> = true) {
  const client = useQueryClient()
  const quoted = new Map<InstrumentId, string>()
  for (const [, data] of client.getQueriesData<Record<InstrumentId, Quote>>({
    queryKey: quoteKeys.all,
  })) {
    for (const quote of Object.values(data ?? {})) {
      if (quote?.name) quoted.set(quote.id, quote.name)
    }
  }
  const directory = useLocalDirectory(() => toValue(enabled))
  const listed = computed(
    () =>
      new Map((directory.data.value ?? []).map((entry: DirectoryEntry) => [entry.id, entry.name])),
  )
  return {
    /** The name to show, or `undefined` when nothing on hand knows it. */
    nameOf: (id: InstrumentId): string | undefined => quoted.get(id) ?? listed.value.get(id),
    directory,
  }
}
