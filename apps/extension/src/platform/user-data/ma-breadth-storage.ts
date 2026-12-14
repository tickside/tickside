import { z } from 'zod/mini'

import { takeTurn } from '../exclusive'
import { readKeys, writeKeys } from '../storage'

/**
 * Daily snapshots of 站上均線家數 (core `fetchMaBreadth`), in `chrome.storage.local` under one
 * key, so the 漲跌家數 tab can show the days before. A day is recorded only when the section was
 * open that day (nothing fetches in the background), so the history has gaps; the screen shows
 * them as gaps.
 *
 * Callers record only counts core calls `dateConfirmed` (a wrong date would stay for good). The
 * first snapshot stored for a date wins: a later one for the same date is ignored, since Yahoo's
 * servers can answer the same day's counts a few stocks apart (data-sources §17).
 *
 * About 100 bytes a day; the newest `MAX_DAYS` dates are kept.
 */
export interface MaBreadthRecord {
  date: string
  /** Core's `MaBreadth['lines']`; a period core adds needs a new `VERSION` here. */
  lines: { period: 5 | 20 | 60; above: number; below: number }[]
}

const KEY = 'ma-breadth-history'
/** Bump when a stored day's meaning or shape changes: older entries are then ignored. */
const VERSION = 1
export const MAX_DAYS = 400

const line = z.object({
  period: z.union([z.literal(5), z.literal(20), z.literal(60)]),
  above: z.number(),
  below: z.number(),
})
const day = z.array(line)
const envelope = z.object({ v: z.literal(VERSION), days: z.record(z.string(), z.unknown()) })

/** Stored days by date. An entry in an unknown shape is dropped alone, not with the others. */
async function readDays(): Promise<Record<string, MaBreadthRecord['lines']>> {
  const parsed = envelope.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return {}
  const days: Record<string, MaBreadthRecord['lines']> = {}
  for (const [date, value] of Object.entries(parsed.data.days)) {
    const lines = day.safeParse(value)
    if (lines.success) days[date] = lines.data
  }
  return days
}

/** Every stored day, newest first. */
export async function loadMaBreadthHistory(): Promise<MaBreadthRecord[]> {
  return Object.entries(await readDays())
    .map(([date, lines]) => ({ date, lines }))
    .toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/**
 * Stores `breadth` unless its date is already stored (first write wins, see above), keeping the
 * newest `MAX_DAYS` dates. Resolves `true` when it wrote. The popup and the side panel take turns
 * (a Web Lock), so both opening on a new day still store that day once.
 */
export function recordMaBreadth(breadth: MaBreadthRecord): Promise<boolean> {
  return takeTurn(KEY, { onHandover: () => {} }, async () => {
    const days = await readDays()
    if (Object.hasOwn(days, breadth.date)) return false
    days[breadth.date] = breadth.lines.map(({ period, above, below }) => ({ period, above, below }))
    const kept = Object.keys(days)
      .toSorted()
      .slice(-MAX_DAYS)
      .map((date) => [date, days[date]] as const)
    await writeKeys('local', { [KEY]: { v: VERSION, days: Object.fromEntries(kept) } })
    return true
  })
}
