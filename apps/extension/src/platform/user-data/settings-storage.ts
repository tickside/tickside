import { z } from 'zod/mini'

import { onKeysChanged, readKeys } from '../storage'
import { readFields, writeChangedFields } from './compat'

/**
 * User preferences. Most follow the account (`chrome.storage.sync`, key `settings`); the work-mode
 * fields (`WORK_FIELDS`) stay on this device (`chrome.storage.local`, key `work`), since the office
 * computer is the one that wants them (owner 2026-12-21).
 */
export interface Settings {
  theme: 'system' | 'light' | 'dark'
  /** `red-up` is the Taiwan convention; `green-up` the Western one. */
  trend: 'red-up' | 'green-up'
  /** Watchlist view id (validated by the feature); `null` = not chosen yet. */
  watchlistView: string | null
  /** Columns of the custom view; `null` = the app's default set. Ids are validated by the feature. */
  watchlistColumns: string[] | null
  /** What is out of the ordinary, above the watchlist and under a security's header; off, it fetches nothing. */
  watchlistChanges: boolean
  /** Indicators drawn on the candles (ids validated by the feature); `null` = default set. */
  chartOverlays: string[] | null
  /**
   * Indicator panes under the candles, top to bottom, with their height weights (ids validated
   * by the feature); `null` = the default (volume only).
   */
  chartPanes: ChartPaneSetting[] | null
  /** Height weight of the candle pane against `chartPanes`; `null` = default. */
  chartMainWeight: number | null
  /** Pinned strip (ids validated by domain/pinned); `null` = the default four. */
  pinned: string[] | null
  /**
   * Low-profile mode for the office (per device): the terminal theme, whose watchlist reads as a
   * program's output, and price moves without red or green (overriding `trend`), plus what the
   * `work*` options below choose. The options apply only while it is on.
   */
  workMode: boolean
  /** Work mode masks 帳務's amounts and share counts until revealed for the session. */
  workMaskAmounts: boolean
  /** Work mode leaves the toolbar badge blank. */
  workHideBadge: boolean
  /** Work mode shows the watchlist's securities under stable made-up names (`north-api`). */
  workAlias: boolean
  /** Work mode covers other pages with the terminal watchlist while the pointer is elsewhere. */
  workCoverAway: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  trend: 'red-up',
  watchlistView: null,
  watchlistColumns: null,
  watchlistChanges: true,
  chartOverlays: null,
  chartPanes: null,
  chartMainWeight: null,
  pinned: null,
  workMode: false,
  workMaskAmounts: true,
  workHideBadge: true,
  workAlias: true,
  workCoverAway: false,
}

/** The fields kept on this device rather than synced. */
export const WORK_FIELDS = [
  'workMode',
  'workMaskAmounts',
  'workHideBadge',
  'workAlias',
  'workCoverAway',
] as const
type WorkField = (typeof WORK_FIELDS)[number]
const isWorkField = (field: string): field is WorkField =>
  (WORK_FIELDS as readonly string[]).includes(field)

export interface ChartPaneSetting {
  id: string
  weight: number
}

const KEY = 'settings'
const WORK_KEY = 'work'
/** Whether a sync key holds the settings (for the backup). */
export const isSettingsKey = (key: string) => key === KEY

// Read field by field (ADR 0021): a field this version cannot read, such as an enum value or a
// nested field a newer version added, shows its default and stays in storage. Nested objects are
// strict so such a field makes its own field unreadable rather than being dropped.
const settingsSchema = z.object({
  v: z.literal(1),
  theme: z.optional(z.enum(['system', 'light', 'dark'])),
  trend: z.optional(z.enum(['red-up', 'green-up'])),
  watchlistView: z.optional(z.nullable(z.string())),
  watchlistColumns: z.optional(z.nullable(z.array(z.string()))),
  watchlistChanges: z.optional(z.boolean()),
  chartOverlays: z.optional(z.nullable(z.array(z.string()))),
  chartPanes: z.optional(
    z.nullable(z.array(z.strictObject({ id: z.string(), weight: z.number().check(z.positive()) }))),
  ),
  chartMainWeight: z.optional(z.nullable(z.number().check(z.positive()))),
  pinned: z.optional(z.nullable(z.array(z.string()))),
})

// Per device, read the same way. Work fields an unreleased build left in the synced item are
// not read (the synced schema no longer lists them) and stay there untouched.
const workSchema = z.object({
  v: z.literal(1),
  workMode: z.optional(z.boolean()),
  workMaskAmounts: z.optional(z.boolean()),
  workHideBadge: z.optional(z.boolean()),
  workAlias: z.optional(z.boolean()),
  workCoverAway: z.optional(z.boolean()),
})

export async function loadSettings(): Promise<Settings> {
  const [synced, local] = await Promise.all([
    readKeys('sync', [KEY]),
    readKeys('local', [WORK_KEY]),
  ])
  const fields: Partial<Settings> = readFields(synced[KEY], 1, settingsSchema.shape)
  const work: Partial<Settings> = readFields(local[WORK_KEY], 1, workSchema.shape)
  return { ...DEFAULT_SETTINGS, ...fields, ...work }
}

const split = (settings: Settings) => {
  const synced: Record<string, unknown> = {}
  const work: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(settings)) {
    if (isWorkField(field)) work[field] = value
    else synced[field] = value
  }
  return { synced, work }
}

/** Writes only the fields that changed from `previous`, onto what storage holds (ADR 0021). */
export async function saveSettings(next: Settings, previous: Settings): Promise<void> {
  const after = split(next)
  const before = split(previous)
  await Promise.all([
    writeChangedFields(KEY, 1, after.synced, before.synced),
    writeChangedFields(WORK_KEY, 1, after.work, before.work, 'local'),
  ])
}

export function onSettingsChanged(listener: () => void): () => void {
  const offSync = onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
  const offLocal = onKeysChanged('local', (keys) => {
    if (keys.includes(WORK_KEY)) listener()
  })
  return () => {
    offSync()
    offLocal()
  }
}
