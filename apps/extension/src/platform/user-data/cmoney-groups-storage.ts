import { z } from 'zod/mini'

import type { CmoneyGroup } from '@tickside/core/data/sources/cmoney/groups'

import { readKeys, writeKeys } from '../storage'

/**
 * The last CMoney groups page, as parsed (`chrome.storage.local`, key `cmoney-groups`, ~70 KB).
 * The page is ~1 MB and its figures change once a day, so a popup opened again reads this instead
 * of downloading it. Kept out of the query snapshot, which is rewritten on every quote update.
 */
export interface StoredCmoneyGroups {
  groups: CmoneyGroup[]
  /** The session the figures describe (core's `fetchDatedCmoneyGroups`); `null` when unknown. */
  date: string | null
  /** When the page was downloaded (epoch ms). */
  fetchedAt: number
}

const KEY = 'cmoney-groups'

const nullableNumber = z.nullable(z.number())
const groupSchema = z.object({
  id: z.string(),
  kind: z.enum(['concept', 'industry', 'conglomerate']),
  name: z.string(),
  codes: z.array(z.string()),
  change: z.nullable(
    z.object({ day: nullableNumber, week: nullableNumber, month: nullableNumber }),
  ),
  marketChange: nullableNumber,
})
const storedSchema = z.object({
  v: z.literal(1),
  groups: z.array(groupSchema),
  date: z.nullable(z.string()),
  fetchedAt: z.number(),
})

export async function loadCmoneyGroups(): Promise<StoredCmoneyGroups | null> {
  const parsed = storedSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return null
  const { groups, date, fetchedAt } = parsed.data
  return { groups, date, fetchedAt }
}

export async function saveCmoneyGroups(value: StoredCmoneyGroups): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...value } })
}
