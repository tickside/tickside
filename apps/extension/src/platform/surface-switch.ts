import { browser } from 'wxt/browser'

/** The extension page the app is rendered in. Both share one Vue app; layout adapts to width. */
export type Surface = 'popup' | 'sidepanel'

/**
 * `sidePanel.open` must run inside the user gesture, so the window id is resolved eagerly when the
 * page loads instead of awaiting it in the click handler.
 */
let windowId: number | undefined
void browser.windows.getCurrent().then((win) => {
  windowId = win.id
})

export async function switchSurface(to: Surface): Promise<void> {
  if (windowId === undefined) return
  if (to === 'sidepanel') {
    await browser.sidePanel.open({ windowId })
    window.close()
  } else {
    await browser.action.openPopup({ windowId })
    await browser.sidePanel.close({ windowId })
  }
}
