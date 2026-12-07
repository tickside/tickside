import { z } from 'zod/mini'

import type { ShareholderDistribution } from '@tickside/core/domain/chips'

import { readKeys, removeKeys, writeKeys } from '../storage'
import { createBucketStore } from './bucket-store'

/**
 * Past weeks of TDCC's full shareholding distribution that the chips tab has queried, in
 * `chrome.storage.local`. A week never changes once published, and each costs one request to
 * TDCC's query form (about three seconds each), so a week is queried once per device. TDCC keeps
 * about three years, so this is also what keeps a week once it slides out of TDCC's range.
 *
 * One bucket per code (`tdcc-weeks:2330`), keyed by the week's Monday. A week is stored as
 * columns of the 15 levels (about 400 bytes); three years of one code is about 65 KB. There is no
 * cap: each week is one the user asked for, three seconds apiece, so reaching the 10 MB of
 * `storage.local` would take some 150 codes loaded back three years.
 *
 * Only weeks TDCC answered are stored, never 查無此資料: TDCC gives the same answer for a spent token,
 * so an empty answer is asked again next time.
 */

const VERSION = 1
const levels = z.array(z.number())
const week = z.object({
  date: z.string(),
  holders: levels,
  shares: levels,
  ratio: levels,
  totalHolders: z.number(),
  totalShares: z.number(),
})
type StoredWeek = z.infer<typeof week>

const store = createBucketStore<StoredWeek>({
  prefix: 'tdcc-weeks',
  version: VERSION,
  entry: week,
  label: 'TDCC weeks',
})

/** Levels are stored in order 1–15; a week with other levels is not stored. */
const LEVELS = 15

function pack(d: ShareholderDistribution): StoredWeek | null {
  const sorted = d.levels.toSorted((a, b) => a.level - b.level)
  if (sorted.length !== LEVELS || sorted.some((l, i) => l.level !== i + 1)) return null
  return {
    date: d.date,
    holders: sorted.map((l) => l.holders),
    shares: sorted.map((l) => l.shares),
    ratio: sorted.map((l) => l.ratio),
    totalHolders: d.totalHolders,
    totalShares: d.totalShares,
  }
}

function unpack(w: StoredWeek): ShareholderDistribution | undefined {
  const lengths = [w.holders.length, w.shares.length, w.ratio.length]
  if (lengths.some((n) => n !== LEVELS)) return undefined
  return {
    date: w.date,
    levels: w.holders.map((holders, i) => ({
      level: i + 1,
      holders,
      shares: w.shares[i]!,
      ratio: w.ratio[i]!,
    })),
    totalHolders: w.totalHolders,
    totalShares: w.totalShares,
  }
}

/** The stored week starting on `monday`, or `undefined` when never stored. */
export async function loadWeek(
  code: string,
  monday: string,
): Promise<ShareholderDistribution | undefined> {
  const stored = await store.load(code, monday)
  return stored && unpack(stored)
}

/** Whether any week of `code` is stored: the user has asked for its full history before. */
export async function hasStoredWeeks(code: string): Promise<boolean> {
  return Object.keys(await store.entries(code)).length > 0
}

/**
 * Codes the user asked the full history for (`tdcc-requested:2330`), so the request survives the
 * popup closing while Chrome's permission prompt is open (it takes the popup's focus). One key per
 * code, written without reading first: a single storage call starts before the prompt opens.
 */
const requestedKey = (code: string) => `tdcc-requested:${code}`

export function markRequested(code: string, requested: boolean): Promise<void> {
  return requested
    ? writeKeys('local', { [requestedKey(code)]: true })
    : removeKeys('local', [requestedKey(code)])
}

/** Whether the user asked for this code's history on this device, or weeks of it are stored. */
export async function wasRequested(code: string): Promise<boolean> {
  const key = requestedKey(code)
  return (await readKeys('local', [key]))[key] === true || (await hasStoredWeeks(code))
}

/** Stores a week TDCC answered; writes are batched a moment later. */
export async function saveWeek(
  code: string,
  monday: string,
  distribution: ShareholderDistribution,
): Promise<void> {
  const packed = pack(distribution)
  if (packed) await store.save(code, monday, packed)
}

/** Exported for tests. */
export const flushWeeks = (): Promise<void> => store.flush()
export const resetWeeks = (): void => store.reset()
export const weeksKey = (code: string): string => store.key(code)
