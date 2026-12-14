import { browser } from 'wxt/browser'

/**
 * Optional host permissions (ADR 0014): sources only an optional feature needs are listed under
 * `optional_host_permissions` and asked for when the user turns the feature on. The user can
 * revoke them at any time (chrome://extensions), so check before every use.
 */

/** TDCC's query form, for the full distribution history (data-sources §7.2). */
export const TDCC_QUERY_ORIGINS = ['https://www.tdcc.com.tw/*']

/** Nasdaq's quote API, for US extended-hours prices (ADR 0016, data-sources §1.4). */
export const NASDAQ_ORIGINS = ['https://api.nasdaq.com/*']

/** CMoney's forum pages, for its groups and their index changes (data-sources §18). */
export const CMONEY_ORIGINS = ['https://www.cmoney.tw/*']

export async function hasHostAccess(origins: string[]): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins })
  } catch {
    return false
  }
}

/**
 * Shows the browser's permission prompt. Must be called straight from a click handler (before
 * any `await`): the browser refuses a request without a user gesture. Resolves `false` when the
 * user declines.
 */
export function requestHostAccess(origins: string[]): Promise<boolean> {
  return browser.permissions.request({ origins })
}

/** Calls `listener` whenever any permission is granted or revoked, from any page. */
export function onPermissionsChanged(listener: () => void): () => void {
  browser.permissions.onAdded.addListener(listener)
  browser.permissions.onRemoved.addListener(listener)
  return () => {
    browser.permissions.onAdded.removeListener(listener)
    browser.permissions.onRemoved.removeListener(listener)
  }
}
