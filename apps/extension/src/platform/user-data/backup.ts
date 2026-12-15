import { z } from 'zod/mini'

import { readKeys, removeKeys, writeKeys } from '../storage'
import { isAlertKey, keyOfAlert } from './alerts-storage'
import { isHoldingsKey } from './holdings-storage'
import { isSettingsKey } from './settings-storage'
import { isWatchlistKey } from './watchlist-storage'

/**
 * A backup of the user's own data: settings, watchlists, alerts and holdings, i.e. everything tickside keeps
 * in `chrome.storage.sync` (ADR 0015). Caches and per-device state
 * in `local` are left out: they are fetched or rebuilt again.
 *
 * The file holds the sync items as stored, each with its own `v`. A restored item is read by the
 * same load paths as any other, so the per-item versions and their checks stay in one place;
 * `format` versions only the envelope and the key layout. A file from a newer format is refused
 * rather than half read.
 */
export const BACKUP_FORMAT = 1
const APP = 'tickside'

export interface Backup {
  app: typeof APP
  format: typeof BACKUP_FORMAT
  exportedAt: string
  /** Extension version that wrote it, for a bug report. */
  version: string
  /**
   * Written by versions that back up holdings (ADR 0020), with or without any: its holdings,
   * none included, replace the current ones. A file without it predates holdings and leaves
   * them alone.
   */
  holdings?: true
  items: Record<string, unknown>
}

export interface BackupSummary {
  settings: boolean
  groups: number
  alerts: number
  /** Instruments with trades (closed positions included). */
  holdings: number
}

export class BackupError extends Error {
  override readonly name = 'BackupError'
}

const isUserKey = (key: string) =>
  isSettingsKey(key) || isWatchlistKey(key) || isAlertKey(key) || isHoldingsKey(key)

const userItems = (stored: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(stored).filter(([key]) => isUserKey(key)))

export async function exportBackup(version: string, now: Date = new Date()): Promise<Backup> {
  return {
    app: APP,
    format: BACKUP_FORMAT,
    exportedAt: now.toISOString(),
    version,
    holdings: true,
    items: userItems(await readKeys('sync', null)),
  }
}

export function summarizeBackup(backup: Pick<Backup, 'items'>): BackupSummary {
  const keys = Object.keys(backup.items)
  return {
    settings: keys.some(isSettingsKey),
    groups: keys.filter((key) => key.startsWith('watchlist.group.')).length,
    alerts: keys.filter(isAlertKey).length,
    holdings: keys.filter((key) => key.startsWith('holding.')).length,
  }
}

const envelopeSchema = z.object({
  app: z.literal(APP),
  format: z.number(),
  exportedAt: z.string(),
  version: z.string(),
  holdings: z.optional(z.literal(true)),
  items: z.record(z.string(), z.unknown()),
})
// Every stored item is an object carrying its layout version.
const itemSchema = z.looseObject({ v: z.number() })
// An alert is deleted by `alert.<its id>`: a key naming another id would leave an alert that
// cannot be removed.
const alertIdSchema = z.looseObject({ id: z.string() })
const alertKeyMatches = (key: string, item: unknown) => {
  const parsed = alertIdSchema.safeParse(item)
  return parsed.success && keyOfAlert(parsed.data.id) === key
}

/** Reads a backup file; throws `BackupError` with a message for the user. Touches no storage. */
export function parseBackup(text: string): Backup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new BackupError('這不是 tickside 的備份檔')
  }
  const envelope = envelopeSchema.safeParse(json)
  if (!envelope.success) throw new BackupError('這不是 tickside 的備份檔')
  if (envelope.data.format > BACKUP_FORMAT) {
    throw new BackupError('這個備份來自較新版本的 tickside，請先更新再匯入')
  }
  if (envelope.data.format !== BACKUP_FORMAT) throw new BackupError('無法讀取這個備份檔的格式')
  const items = userItems(envelope.data.items)
  const damaged = Object.entries(items).some(
    ([key, item]) =>
      !itemSchema.safeParse(item).success || (isAlertKey(key) && !alertKeyMatches(key, item)),
  )
  if (damaged) throw new BackupError('備份檔內容損毀')
  return { ...envelope.data, format: BACKUP_FORMAT, app: APP, items }
}

/**
 * Replaces the settings, watchlists, alerts and holdings with the backup's: the backup's items are written
 * in one `set`, then the user items it does not have are removed. Written first so a refused
 * write (e.g. over the sync quota, which counts the current items too) leaves the current data
 * as it was. Holdings are replaced only by a file that backs them up (`holdings`). A refused
 * removal leaves the backup's items merged with the current ones; restoring
 * again finishes it, so the error says so. Open pages and the background follow through their
 * storage listeners.
 */
export async function restoreBackup(backup: Backup): Promise<void> {
  // A file from before holdings says nothing about them: the current ones stay rather than being
  // wiped by an old file.
  const keepHoldings = backup.holdings !== true
  const current = Object.keys(userItems(await readKeys('sync', null))).filter(
    (key) => !(keepHoldings && isHoldingsKey(key)),
  )
  try {
    await writeKeys('sync', backup.items)
  } catch {
    throw new BackupError('匯入失敗，目前的資料沒有變動')
  }
  try {
    await removeKeys(
      'sync',
      current.filter((key) => !(key in backup.items)),
    )
  } catch {
    throw new BackupError('只匯入了一部分，請再匯入一次')
  }
}
