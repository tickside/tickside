import { fetchYahooConceptsOf, type GroupChange } from '../data/sources/yahoo/sectors'
import { CONCEPT_WITNESSES } from '../domain/concept-witnesses'
import { STOCK_GROUP_NAMES } from '../domain/stock-groups'

/**
 * Every Yahoo concept's change today and over 20 trading days (data-sources §8.2.2), best today
 * first. Both are Yahoo's equal-weighted means over the members, emerging-market (興櫃) members
 * included; today's counts only members that traded.
 */
export interface ConceptRanking {
  /** Concepts without a change today (none traded yet) last. */
  concepts: GroupChange[]
  /**
   * Concepts no witness reported: a request failed, or the membership changed since the witnesses
   * were picked (rerun packages/core/scripts/concept-witnesses.mjs).
   */
  missing: string[]
  /** Witness requests that failed. */
  failed: number
}

/** Best change first; no change (nothing traded yet) last. */
const byChange = (a: GroupChange, b: GroupChange) =>
  (b.changeRatio ?? Number.NEGATIVE_INFINITY) - (a.changeRatio ?? Number.NEGATIVE_INFINITY)

/**
 * Witness requests queued at once. Yahoo's limiter runs one request at a time from a FIFO queue
 * shared with the quotes, so queueing all 41 would hold a watchlist refresh back for the whole
 * ~15 s; a few at a time lets other requests in between.
 */
const IN_FLIGHT = 4

/**
 * One `categoryRanks;symbol=` request per witness (41, data-sources §8.2.2): each lists all the
 * concepts its stock is in, so together they cover all 101 without reading any member list.
 * Fails only when every request fails.
 */
export async function fetchConceptRanking(signal?: AbortSignal): Promise<ConceptRanking> {
  const witnesses = CONCEPT_WITNESSES.map((w) => w.id)
  const known = new Set(STOCK_GROUP_NAMES.concept)
  const found = new Map<string, GroupChange>()
  const errors: unknown[] = []

  let next = 0
  const worker = async () => {
    while (next < witnesses.length) {
      const id = witnesses[next++]!
      try {
        const { concepts } = await fetchYahooConceptsOf(id, signal)
        for (const change of concepts) {
          if (known.has(change.group.name)) found.set(change.group.name, change)
        }
      } catch (error) {
        if (signal?.aborted) throw error
        errors.push(error)
      }
    }
  }
  await Promise.all(Array.from({ length: IN_FLIGHT }, worker))
  if (errors.length === witnesses.length) throw errors[0]

  return {
    concepts: [...found.values()].toSorted(byChange),
    missing: STOCK_GROUP_NAMES.concept.filter((name) => !found.has(name)),
    failed: errors.length,
  }
}
