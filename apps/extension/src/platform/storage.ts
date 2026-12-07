import { browser } from 'wxt/browser'

/**
 * Thin wrapper over `chrome.storage`, the only module that touches it directly.
 *
 * - `sync`: user data that should follow the Google account (watchlists, settings).
 *   Limits: 8 KB per item, 100 KB total, 120 writes/min — keep items small and writes batched.
 * - `local`: per-device data and caches (UI state, query cache, reference data). 10 MB.
 */
export type StorageArea = 'sync' | 'local'

export async function readKeys(
  area: StorageArea,
  keys: string[] | null,
): Promise<Record<string, unknown>> {
  return browser.storage[area].get(keys)
}

/** One `set` call: counts as a single write against the sync rate limit however many keys. */
export async function writeKeys(area: StorageArea, items: Record<string, unknown>): Promise<void> {
  if (Object.keys(items).length > 0) await browser.storage[area].set(items)
}

export async function removeKeys(area: StorageArea, keys: string[]): Promise<void> {
  if (keys.length > 0) await browser.storage[area].remove(keys)
}

/** Calls `listener` with the changed keys of `area`, from any context or synced device. */
export function onKeysChanged(area: StorageArea, listener: (keys: string[]) => void): () => void {
  const handler = (changes: Record<string, unknown>, areaName: string) => {
    if (areaName === area) listener(Object.keys(changes))
  }
  browser.storage.onChanged.addListener(handler)
  return () => browser.storage.onChanged.removeListener(handler)
}
