import { readKeys, writeKeys, type StorageArea } from '../storage'

/**
 * Reads and writes of the user data in `chrome.storage.sync` that ADR 0021 guarantees (watchlist,
 * settings, alerts, holdings). Chrome updates each computer on its own schedule, so the same synced
 * item is read and written by older and newer versions at once.
 */

/** `chrome.storage.sync`'s QUOTA_BYTES_PER_ITEM: key plus JSON value. */
const ITEM_BYTES = 8192
const encoder = new TextEncoder()
const bytesOf = (key: string, value: unknown) =>
  encoder.encode(key).length + encoder.encode(JSON.stringify(value)).length

/**
 * Writes whole items (a watchlist group, an alert, a holding):
 *
 * - top-level fields this version does not know (a newer one added them) are carried over from
 *   the stored item instead of being dropped, unless that would take the item over sync's 8 KB:
 *   then the user's edit is written without them, as before ADR 0021;
 * - an item whose stored `v` is above the one being written (a newer, incompatible layout) is left
 *   as it is.
 *
 * `known` lists the item's fields in this version, `v` included: a known optional field left out
 * on purpose (an alert's `extendedHours` turned off) stays out.
 */
export async function writeKeepingUnknown(
  records: Record<string, { v: number } & Record<string, unknown>>,
  known: (key: string) => readonly string[],
): Promise<void> {
  const keys = Object.keys(records)
  if (keys.length === 0) return
  const stored = await readKeys('sync', keys)
  const writes: Record<string, unknown> = {}
  for (const key of keys) {
    const record = records[key]!
    const merged = mergeRecord(stored[key], record, known(key))
    if (!merged) console.warn(`[tickside] not overwriting ${key}: written by a newer version`)
    else if (bytesOf(key, merged) > ITEM_BYTES) {
      console.warn(`[tickside] ${key}: a newer version's fields dropped to stay within 8 KB`)
      writes[key] = record
    } else writes[key] = merged
  }
  await writeKeys('sync', writes)
}

/** `record` with the stored item's unknown fields, or `null` when the stored item is newer. */
export function mergeRecord(
  stored: unknown,
  record: { v: number } & Record<string, unknown>,
  known: readonly string[],
): Record<string, unknown> | null {
  if (!isObject(stored)) return record
  if (isNewer(stored, record.v)) return null
  const unknown = Object.fromEntries(
    Object.entries(stored).filter(([field]) => !known.includes(field)),
  )
  return { ...unknown, ...record }
}

const isNewer = (stored: unknown, v: number): boolean =>
  isObject(stored) && typeof stored.v === 'number' && stored.v > v

/** Anything with zod's `safeParse` (a field's schema). */
interface FieldSchema {
  safeParse: (value: unknown) => { success: boolean; data?: unknown }
}

/**
 * The fields of a single settings-like item (`settings`, `holdings`) that parse on their own. A
 * field this version cannot read (a value a newer version added to an enum, a nested field) is
 * left out, so it shows its default here and is kept in storage by `writeChangedFields`. Nothing
 * is read from an item of another layout.
 */
export function readFields(
  stored: unknown,
  v: number,
  shape: Record<string, FieldSchema>,
): Record<string, unknown> {
  if (!isObject(stored) || stored.v !== v) return {}
  const fields: Record<string, unknown> = {}
  for (const [field, schema] of Object.entries(shape)) {
    if (field === 'v' || !(field in stored)) continue
    const parsed = schema.safeParse(stored[field])
    if (parsed.success) fields[field] = parsed.data
    else console.warn(`[tickside] keeping unreadable field ${field}`)
  }
  return fields
}

/**
 * Writes the fields of a settings-like item that changed from `previous` (what this page loaded)
 * onto what storage holds now (all of `next` when nothing usable is stored). Fields it could not read, fields a newer version added, and fields
 * another computer changed meanwhile all stay; an item of a newer layout is left alone.
 */
export async function writeChangedFields(
  key: string,
  v: number,
  next: Record<string, unknown>,
  previous: Record<string, unknown>,
  area: StorageArea = 'sync',
): Promise<void> {
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([field, value]) => JSON.stringify(value) !== JSON.stringify(previous[field]),
    ),
  )
  if (Object.keys(changed).length === 0) return
  const stored = (await readKeys(area, [key]))[key]
  if (isNewer(stored, v)) {
    console.warn(`[tickside] not overwriting ${key}: written by a newer version`)
    return
  }
  // Nothing usable stored yet (first save, or an unreadable item): write the whole of `next`.
  const value = isObject(stored) && stored.v === v ? { ...stored, ...changed } : next
  await writeKeys(area, { [key]: { ...value, v } })
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
