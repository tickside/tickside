import { z } from 'zod/mini'

import type { InstitutionalSpan, InstitutionalTotals } from '@tickside/core/domain/chips'

import { createBucketStore } from './bucket-store'

/**
 * Final institutional reports (TWSE BFI82U, TPEx insti/summary; core's `isFinalReport`) the
 * chips tab has fetched, in `chrome.storage.local`. A final report never changes, and each costs
 * one rate-limited request (four per ten seconds), so a period is fetched once per device.
 *
 * Batched writes, merging what the popup and the side panel each saved, and staying out of the
 * query snapshot come from `bucket-store.ts`. Entries are bucketed by market, period and year (key
 * `insti-reports:twse:d:2025`), so loading one more page rewrites one year (~250 days, about
 * 100 KB), not the whole history. A day since 2004 is about 5,500 entries in all.
 *
 * Only reports are stored, never "no report": an empty answer may be a period not yet out or an
 * exchange answering with another period, so it is asked again next time.
 */

export type StoredReport = InstitutionalTotals | InstitutionalSpan

/** Bump when a stored field's meaning or shape changes: older buckets are then ignored. */
const VERSION = 1
const PREFIX = 'insti-reports'

const flow = z.object({ buy: z.number(), sell: z.number(), net: z.number() })
const flows = {
  foreign: flow,
  foreignDealer: z.nullable(flow),
  trust: flow,
  dealer: flow,
  dealerSelf: z.nullable(flow),
  dealerHedge: z.nullable(flow),
  total: flow,
}
const report = z.union([
  z.object({ ...flows, date: z.string() }),
  z.object({ ...flows, period: z.enum(['w', 'm']), from: z.string(), to: z.string() }),
])
const store = createBucketStore<StoredReport>({
  prefix: PREFIX,
  version: VERSION,
  entry: report,
  label: 'institutional reports',
})

/** `twse:d:2025`: one year of one market's reports of one period. */
const bucketOf = (market: string, period: string, anchor: string) =>
  `${market}:${period}:${anchor.slice(0, 4)}`

/** The storage key of the bucket holding `anchor`: `insti-reports:twse:d:2025`. */
export const bucketKey = (market: string, period: string, anchor: string) =>
  store.key(bucketOf(market, period, anchor))

/** The stored report, or `undefined` when never stored. */
export function loadReport(
  market: string,
  period: string,
  anchor: string,
): Promise<StoredReport | undefined> {
  return store.load(bucketOf(market, period, anchor), anchor)
}

/** Stores a settled report; writes are batched a moment later, one write per changed year. */
export function saveReport(
  market: string,
  period: string,
  anchor: string,
  value: StoredReport,
): Promise<void> {
  return store.save(bucketOf(market, period, anchor), anchor, value)
}

/**
 * Writes the changed buckets now, merging what another page saved since (`bucket-store.ts`).
 * Exported for tests.
 */
export const flush = (): Promise<void> => store.flush()

/** Forgets the in-memory buckets (tests). */
export const resetReportBuckets = (): void => store.reset()
