import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

/**
 * A cache of entries that never change once known (a past period's report, a past week's
 * distribution), in `chrome.storage.local`, grouped into buckets so loading one more page rewrites
 * one bucket rather than everything. Each page reads a bucket once; saves are written a moment
 * later in one write per changed bucket, and at once when the page hides (popup closed, tab
 * hidden).
 *
 * Two pages (popup and side panel) each hold their own copy of a bucket; a write reads the bucket
 * again and merges, so neither drops what the other saved. Two writes in the same instant can
 * still race; the loser's entries are simply fetched again.
 *
 * Kept apart from the query snapshot (`query-cache`), which is rewritten on every quote update.
 */
export interface BucketStore<T> {
  /** The stored entry, or `undefined` when never stored. */
  load(bucket: string, id: string): Promise<T | undefined>
  /** Every entry of a bucket, by id. */
  entries(bucket: string): Promise<Readonly<Record<string, T>>>
  save(bucket: string, id: string, value: T): Promise<void>
  /** Writes the changed buckets now. */
  flush(): Promise<void>
  /** Forgets the in-memory buckets (tests). */
  reset(): void
  /** The storage key of a bucket. */
  key(bucket: string): string
}

const FLUSH_DELAY_MS = 1_000

/**
 * `prefix` names the store's keys (`<prefix>:<bucket>`); bump `version` when a stored entry's
 * meaning or shape changes: older buckets are then ignored. An entry failing `entry` drops its
 * whole bucket, so a shape change can never reach the screen.
 */
export function createBucketStore<T>(options: {
  prefix: string
  version: number
  entry: z.ZodMiniType<T>
  /** Names what is stored, for the console when a write fails. */
  label: string
}): BucketStore<T> {
  const schema = z.object({
    v: z.literal(options.version),
    entries: z.record(z.string(), options.entry),
  })
  const key = (bucket: string) => `${options.prefix}:${bucket}`

  // One read per bucket per page; concurrent lookups share it.
  const buckets = new Map<string, Promise<Record<string, T>>>()
  const pending = new Set<string>()
  let flushTimer: ReturnType<typeof setTimeout> | undefined
  let hideListening = false

  async function read(storageKey: string): Promise<Record<string, T>> {
    const parsed = schema.safeParse((await readKeys('local', [storageKey]))[storageKey])
    return parsed.success ? parsed.data.entries : {}
  }

  function bucketOf(storageKey: string): Promise<Record<string, T>> {
    let loaded = buckets.get(storageKey)
    if (!loaded) {
      loaded = read(storageKey)
      buckets.set(storageKey, loaded)
    }
    return loaded
  }

  const onHide = () => {
    if (pending.size > 0) void flush()
  }
  function flushOnHide() {
    if (hideListening || typeof document === 'undefined') return
    hideListening = true
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onHide()
    })
    addEventListener('pagehide', onHide)
  }

  async function flush(): Promise<void> {
    clearTimeout(flushTimer)
    flushTimer = undefined
    const keys = [...pending]
    pending.clear()
    const items: Record<string, unknown> = {}
    for (const storageKey of keys) {
      const entries = await bucketOf(storageKey)
      for (const [id, stored] of Object.entries(await read(storageKey))) {
        if (!Object.hasOwn(entries, id)) entries[id] = stored
      }
      items[storageKey] = { v: options.version, entries }
    }
    try {
      await writeKeys('local', items)
    } catch (error) {
      // Quota or a closed context: the entries are only a cache and will be fetched again.
      console.error(`[tickside] failed to save ${options.label}`, error)
    }
  }

  return {
    async load(bucket, id) {
      const entries = await bucketOf(key(bucket))
      return Object.hasOwn(entries, id) ? entries[id] : undefined
    },
    entries: (bucket) => bucketOf(key(bucket)),
    async save(bucket, id, value) {
      const storageKey = key(bucket)
      const entries = await bucketOf(storageKey)
      entries[id] = value
      pending.add(storageKey)
      flushTimer ??= setTimeout(() => void flush(), FLUSH_DELAY_MS)
      flushOnHide()
    },
    flush,
    reset() {
      buckets.clear()
      pending.clear()
      clearTimeout(flushTimer)
      flushTimer = undefined
    },
    key,
  }
}
