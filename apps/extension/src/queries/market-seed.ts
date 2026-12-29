import type { QueryClient } from '@tanstack/vue-query'
import { shallowRef } from 'vue'

import type { HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue, type MarketDay } from '@tickside/core/domain/market-day'
import {
  seedMarketDays,
  type VenueFailures,
  type MarketFetchProgress,
} from '@tickside/core/services/market-seed'
import { takeTurn } from '@/platform/exclusive'
import { marketDaysDb } from '@/platform/market-days-db'

/**
 * The first download of the whole market's history (ADR 0030), one for the page whoever wants it.
 * Once begun it runs to its end, some 12 seconds, though its screen is left: it saves nothing
 * until then, so stopping would only mean starting over.
 */

/** How far it is; `null` when none is under way in this page. */
export const seedProgress = shallowRef<MarketFetchProgress | null>(null)
/** The most traded stocks' days, to show until all are saved. */
export const seedPreview = shallowRef<Readonly<Record<ListingVenue, MarketDay[]>> | null>(null)

/** What a download was of, and why there is nothing of some of those. */
export interface Seeded {
  venues: readonly ListingVenue[]
  failures: VenueFailures
}

let running: Promise<Seeded> | null = null
/** Settled once the exchanges have given the lists it starts from, or it is over. */
let listed = Promise.resolve()

/** Everything made of an exchange's days, see `madeOfMarketDays`. */
const refresh = (client: QueryClient) =>
  Promise.all(
    LISTING_VENUES.map((venue) =>
      client.invalidateQueries({ queryKey: ['market-days-made', venue] }),
    ),
  )

async function seed(
  client: QueryClient,
  holidays: HolidayCalendar,
  needed: () => Promise<readonly ListingVenue[]>,
  onListed: () => void,
): Promise<Seeded> {
  try {
    return await takeTurn('market-seed', { onHandover: () => {} }, async () => {
      // Another page may have done it while this one waited.
      const venues = await needed()
      if (venues.length === 0) return { venues, failures: {} }
      seedProgress.value = { stocks: 0, total: 0 }
      const failures = await seedMarketDays({
        venues,
        store: marketDaysDb,
        holidays,
        onProgress: (progress) => {
          onListed()
          seedProgress.value = progress
        },
        onFirst: (days) => {
          seedPreview.value = days
          void refresh(client)
        },
      })
      return { venues, failures }
    })
  } finally {
    seedProgress.value = null
    seedPreview.value = null
    running = null
    void refresh(client)
  }
}

/**
 * When other requests to the exchanges no longer hold the download up: it cannot begin before their
 * latest day is in, and TWSE lets four requests through every ten seconds.
 */
export const seedListed = () => listed

/**
 * Resolves once the history is saved; rejects when none can be had, or `signal` aborts. `needed`:
 * the exchanges to have it of. One under way is joined, though it may not be of the same ones.
 */
export async function seedMarket(
  client: QueryClient,
  {
    holidays,
    needed,
    signal,
  }: {
    holidays: HolidayCalendar
    needed: () => Promise<readonly ListingVenue[]>
    signal: AbortSignal
  },
): Promise<Seeded> {
  if (!running) {
    const { promise, resolve } = Promise.withResolvers<void>()
    listed = promise
    running = seed(client, holidays, needed, resolve).finally(resolve)
    // Whoever still waits is told; nobody may be.
    running.catch(() => {})
  }
  const left = new Promise<never>((_, reject) => {
    const leave = () => reject(new DOMException('left', 'AbortError'))
    signal.addEventListener('abort', leave, { once: true })
  })
  return Promise.race([running, left])
}
