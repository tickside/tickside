import { browser } from 'wxt/browser'

import { rememberEntrySurface, type Surface } from './entry-surface'

export type { Surface }

/**
 * `sidePanel.open` must run inside the user gesture, so the window id is resolved eagerly when the
 * page loads instead of awaiting it in the click handler.
 */
let windowId: number | undefined
void browser.windows.getCurrent().then((win) => {
  windowId = win.id
})

/**
 * Moves the app to the other surface, which the toolbar icon then opens (`entry-surface.ts`):
 * whoever works in the side panel gets there in one click, not through the popup. Going back to
 * the popup runs in the side panel, which stays alive through it: it repoints the icon itself.
 */
export async function switchSurface(to: Surface): Promise<void> {
  if (windowId === undefined) return
  if (to === 'sidepanel') {
    // First, while the click is still a user gesture. The panel then points the toolbar icon at
    // itself (`claimEntrySurface`): Chrome closes this popup as soon as the panel takes the focus.
    await browser.sidePanel.open({ windowId })
    window.close()
  } else {
    // The icon must have its popup again before it can be opened.
    await rememberEntrySurface('popup')
    await browser.action.openPopup({ windowId })
    await browser.sidePanel.close({ windowId })
  }
}
