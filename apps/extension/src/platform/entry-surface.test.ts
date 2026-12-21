import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  applyEntrySurface,
  claimEntrySurface,
  loadEntrySurface,
  rememberEntrySurface,
} from './entry-surface'

// The fake browser does not implement these: record what the icon is set to.
const icon = { popup: 'popup.html', panelOnClick: false }

beforeEach(() => {
  fakeBrowser.reset()
  icon.popup = 'popup.html'
  icon.panelOnClick = false
  vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
    manifest_version: 3,
    name: 'tickside',
    version: '1.0.0',
    action: { default_popup: 'popup.html' },
  })
  fakeBrowser.action.setPopup = async ({ popup }) => void (icon.popup = popup ?? '')
  fakeBrowser.sidePanel.setPanelBehavior = async ({ openPanelOnActionClick }) =>
    void (icon.panelOnClick = openPanelOnActionClick ?? false)
})

describe('entry surface', () => {
  it('is unset until the first switch', async () => {
    expect(await loadEntrySurface()).toBeNull()
  })

  it('makes the icon toggle the side panel once the user moved there, and remembers it', async () => {
    await rememberEntrySurface('sidepanel')
    expect(icon).toEqual({ popup: '', panelOnClick: true })
    expect(await loadEntrySurface()).toBe('sidepanel')
  })

  it('gives the icon its popup back when the user returns to it', async () => {
    await rememberEntrySurface('sidepanel')
    await rememberEntrySurface('popup')
    expect(icon).toEqual({ popup: 'popup.html', panelOnClick: false })
    expect(await loadEntrySurface()).toBe('popup')
  })

  it('applies a stored choice again, as the background does when it starts', async () => {
    await rememberEntrySurface('sidepanel')
    icon.popup = 'popup.html' // e.g. the browser restarted with the manifest's popup
    icon.panelOnClick = false
    const stored = await loadEntrySurface()
    await applyEntrySurface(stored!)
    expect(icon).toEqual({ popup: '', panelOnClick: true })
  })

  it('ignores a value it does not know', async () => {
    await fakeBrowser.storage.local.set({ entrySurface: 'window' })
    expect(await loadEntrySurface()).toBeNull()
  })

  it('is claimed by the side panel when it opens, from the popup mode', async () => {
    await rememberEntrySurface('popup')
    await claimEntrySurface('sidepanel')
    expect(icon).toEqual({ popup: '', panelOnClick: true })
    expect(await loadEntrySurface()).toBe('sidepanel')
  })

  it('is not repointed again when the side panel already has it', async () => {
    await rememberEntrySurface('sidepanel')
    const setPopup = vi.spyOn(fakeBrowser.action, 'setPopup')
    await claimEntrySurface('sidepanel')
    expect(setPopup).not.toHaveBeenCalled()
  })

  it('does not throw into the page when the browser refuses', async () => {
    fakeBrowser.sidePanel.setPanelBehavior = async () => {
      throw new Error('not supported here')
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(claimEntrySurface('sidepanel')).resolves.toBeUndefined()
  })
})
