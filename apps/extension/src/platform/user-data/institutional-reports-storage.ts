import { z } from 'zod/mini'

import type { InstitutionalSpan, InstitutionalTotals } from '@tickside/core/domain/chips'

import { readKeys, writeKeys } from '../storage'

/**
 * Final institutional reports (TWSE BFI82U, TPEx insti/summary; core's `isFinalReport`) the
 * chips tab has fetched, in `chrome.storage.local`. A final report never changes, and each costs
 * one rate-limited request (four per ten seconds), so a period is fetched once per device.
 *
 * Two pages (popup and side panel) each hold their own copy of a bucket; a write reads the bucket
 * again and merges, so neither drops what the other saved. Two writes in the same instant can still
 * race; the loser's periods are simply fetched again.
 *
 * Kept apart from the query snapshot (`query-cache`), which is rewritten on every quote update:
 * a long history there would be rewritten with it. Entries are bucketed by market, period and
 * year (key `insti-reports:twse:d:2025`), so loading one more page rewrites one year (~250 days,
 * about 100 KB), not the whole history. A day since 2004 is about 5,500 entries in all.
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
const bucketSchema = z.object({
  v: z.literal(VERSION),
  entries: z.record(z.string(), report),
})

type Bucket = Record<string, StoredReport>

/** `twse:d:2025`: one year of one market's reports of one period. */
export const bucketKey = (market: string, period: string, anchor: string) =>
  `${PREFIX}:${market}:${period}:${anchor.slice(0, 4)}`

// One read per bucket per page; concurrent lookups for the same year share it.
const buckets = new Map<string, Promise<Bucket>>()
const pending = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | undefined
const FLUSH_DELAY_MS = 1_000

async function readBucket(key: string): Promise<Bucket> {
  const parsed = bucketSchema.safeParse((await readKeys('local', [key]))[key])
  return parsed.success ? parsed.data.entries : {}
}

function bucket(key: string): Promise<Bucket> {
  let loaded = buckets.get(key)
  if (!loaded) {
    loaded = readBucket(key)
    buckets.set(key, loaded)
  }
  return loaded
}

let hideListening = false
const onHide = () => {
  if (pending.size > 0) void flush()
}
/** Writes what is still waiting when the page goes away (popup closed, tab hidden). */
function flushOnHide() {
  if (hideListening || typeof document === 'undefined') return
  hideListening = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHide()
  })
  addEventListener('pagehide', onHide)
}

/** The stored report, or `undefined` when never stored. */
export async function loadReport(
  market: string,
  period: string,
  anchor: string,
): Promise<StoredReport | undefined> {
  const entries = await bucket(bucketKey(market, period, anchor))
  return Object.hasOwn(entries, anchor) ? entries[anchor] : undefined
}

/** Stores a settled report; writes are batched a moment later, one write per changed year. */
export async function saveReport(
  market: string,
  period: string,
  anchor: string,
  value: StoredReport,
): Promise<void> {
  const key = bucketKey(market, period, anchor)
  const entries = await bucket(key)
  entries[anchor] = value
  pending.add(key)
  flushTimer ??= setTimeout(() => void flush(), FLUSH_DELAY_MS)
  flushOnHide()
}

/**
 * Writes the changed buckets now. Each is read again first and merged, so periods another page
 * (the popup beside a side panel) saved since this page read the bucket are kept, not
 * overwritten. Exported for tests.
 */
export async function flush(): Promise<void> {
  clearTimeout(flushTimer)
  flushTimer = undefined
  const keys = [...pending]
  pending.clear()
  const items: Record<string, unknown> = {}
  for (const key of keys) {
    const entries = await bucket(key)
    for (const [anchor, stored] of Object.entries(await readBucket(key))) {
      if (!Object.hasOwn(entries, anchor)) entries[anchor] = stored
    }
    items[key] = { v: VERSION, entries }
  }
  try {
    await writeKeys('local', items)
  } catch (error) {
    // Quota or a closed context: the reports are only a cache and will be fetched again.
    console.error('[tickside] failed to save institutional reports', error)
  }
}

/** Forgets the in-memory buckets (tests). */
export function resetReportBuckets(): void {
  buckets.clear()
  pending.clear()
  clearTimeout(flushTimer)
  flushTimer = undefined
}
