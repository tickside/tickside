import type { DailyHistory } from '@tickside/core/compute/stock-features/history'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { ListingVenue } from '@tickside/core/domain/market-day'

type Histories = Partial<Record<InstrumentId, DailyHistory>>

export interface DailyHistoryDeps {
  venueOf: (id: InstrumentId) => ListingVenue | null
  /** Brings the exchange's price adjustments up to date in the store: seconds to minutes. */
  fill: (venue: ListingVenue) => Promise<void>
  /** Whether any adjustments of the exchange are known. */
  knows: (venue: ListingVenue) => Promise<boolean>
  /** `knownOnly`: with the adjustments there are, asking for none. */
  fetch: (
    ids: readonly InstrumentId[],
    venue: ListingVenue | null,
    options: { knownOnly: boolean },
  ) => Promise<Histories>
}

/** How long a tick waits for the adjustments: quote alerts are judged after this. */
export const FILL_WAIT_MS = 3000

const waited = () =>
  new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), FILL_WAIT_MS))

/**
 * Daily bars with their price adjustments for K-line alerts. The adjustments come from slow
 * exchange reports, so they are filled in beside the ticks: one still at it leaves its stocks out,
 * and the next try (`HISTORY_RETRY_MS`) finds them there. When the reports fail, the adjustments
 * already known have to do: a missing day misjudges the few stocks of that day, while going
 * without would silence every K-line alert of the exchange. One exchange never holds up another.
 */
export function createDailyHistory({ venueOf, fill, knows, fetch }: DailyHistoryDeps) {
  const filling = new Map<ListingVenue, Promise<'filled' | 'failed'>>()
  const fillOnce = (venue: ListingVenue) => {
    let running = filling.get(venue)
    if (!running) {
      running = fill(venue)
        .then(
          () => 'filled' as const,
          (error: unknown) => {
            console.warn(`[tickside] price adjustments of ${venue} failed`, error)
            return 'failed' as const
          },
        )
        .finally(() => filling.delete(venue))
      filling.set(venue, running)
    }
    return running
  }

  return async (ids: readonly InstrumentId[]): Promise<Histories> => {
    const results = await Promise.allSettled(
      [...Map.groupBy(ids, venueOf)].map(async ([venue, list]): Promise<Histories> => {
        if (venue === null) return fetch(list, null, { knownOnly: false })
        const state = await Promise.race([fillOnce(venue), waited()])
        if (state === 'waiting' || (state === 'failed' && !(await knows(venue)))) return {}
        return fetch(list, venue, { knownOnly: true })
      }),
    )
    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn('[tickside] daily bars for alerts failed', result.reason)
      }
    }
    return Object.assign(
      {},
      ...results.map((result) => (result.status === 'fulfilled' ? result.value : {})),
    )
  }
}
