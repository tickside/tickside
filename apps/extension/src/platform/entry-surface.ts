import { browser } from 'wxt/browser'
import { z } from 'zod/mini'

import { onKeysChanged, readKeys, writeKeys } from './storage'

/** The extension page the app is rendered in. Both share one Vue app; layout adapts to width. */
export type Surface = 'popup' | 'sidepanel'

/**
 * What the toolbar icon (and its shortcut, `_execute_action`) opens: the surface the user last
 * switched to with the footer's button, on this device (`chrome.storage.local`). Absent until
 * the first switch: the manifest's popup.
 */
const KEY = 'entrySurface'
const surfaceSchema = z.enum(['popup', 'sidepanel'])

export async function loadEntrySurface(): Promise<Surface | null> {
  const parsed = surfaceSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  return parsed.success ? parsed.data : null
}

/**
 * Points the toolbar icon at `surface`. For the side panel the icon's popup is unset, so a click
 * toggles the panel (`openPanelOnActionClick`); for the popup it is the manifest's again. Chrome
 * keeps neither reliably across restarts [inference], so the background applies the stored
 * choice when it starts.
 */
export async function applyEntrySurface(surface: Surface): Promise<void> {
  const popup =
    surface === 'popup' ? (browser.runtime.getManifest().action?.default_popup ?? '') : ''
  await Promise.all([
    browser.action.setPopup({ popup }),
    browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: surface === 'sidepanel' }),
  ])
}

export async function rememberEntrySurface(surface: Surface): Promise<void> {
  await applyEntrySurface(surface)
  await writeKeys('local', { [KEY]: surface })
}

/**
 * Called by a surface when it opens: points the icon at it unless it already is. The side panel
 * does this rather than the popup that opened it, which Chrome closes as soon as the panel takes
 * the focus (before its own writes are done).
 */
export async function claimEntrySurface(surface: Surface): Promise<void> {
  try {
    if ((await loadEntrySurface()) !== surface) await rememberEntrySurface(surface)
  } catch (error) {
    console.error('[tickside] could not point the toolbar icon at this surface', error)
  }
}

/** Notifies when the stored choice changes (a page switched surfaces). */
export function onEntrySurfaceChanged(listener: () => void): () => void {
  return onKeysChanged('local', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
