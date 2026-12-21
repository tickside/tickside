import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

/**
 * The order of the browser calls is the contract: `sidePanel.open` only works as the first call
 * after the click (a user gesture), and `action.openPopup` only once the icon has its popup again.
 */
const calls: string[] = []
const close = vi.fn<() => void>()

async function load() {
  vi.resetModules()
  const { switchSurface } = await import('./surface-switch')
  await vi.waitFor(() => expect(calls).toContain('windows.getCurrent'))
  calls.length = 0
  return switchSurface
}

beforeEach(() => {
  fakeBrowser.reset()
  calls.length = 0
  close.mockClear()
  vi.stubGlobal('window', { close: () => (calls.push('window.close'), close()) })
  vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
    manifest_version: 3,
    name: 'tickside',
    version: '1.0.0',
    action: { default_popup: 'popup.html' },
  })
  const record = (name: string) => async (): Promise<void> => void calls.push(name)
  fakeBrowser.windows.getCurrent = async () => {
    calls.push('windows.getCurrent')
    return { id: 7, focused: true, incognito: false, alwaysOnTop: false }
  }
  fakeBrowser.sidePanel.open = record('sidePanel.open')
  fakeBrowser.sidePanel.close = record('sidePanel.close')
  fakeBrowser.sidePanel.setPanelBehavior = record('sidePanel.setPanelBehavior')
  fakeBrowser.action.setPopup = record('action.setPopup')
  fakeBrowser.action.openPopup = record('action.openPopup')
})

describe('switchSurface', () => {
  it('opens the side panel before anything else, then repoints the icon and closes the popup', async () => {
    const switchSurface = await load()
    await switchSurface('sidepanel')
    expect(calls[0]).toBe('sidePanel.open')
    expect(calls.at(-1)).toBe('window.close')
    expect(calls).toContain('action.setPopup')
    expect(await fakeBrowser.storage.local.get('entrySurface')).toEqual({
      entrySurface: 'sidepanel',
    })
  })

  it('still closes the popup when the icon cannot be repointed', async () => {
    const switchSurface = await load()
    fakeBrowser.sidePanel.setPanelBehavior = async () => {
      throw new Error('not supported here')
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await switchSurface('sidepanel')
    expect(close).toHaveBeenCalledOnce()
  })

  it('gives the icon its popup back before opening it', async () => {
    const switchSurface = await load()
    await switchSurface('popup')
    expect(calls.indexOf('action.setPopup')).toBeGreaterThanOrEqual(0)
    expect(calls.indexOf('action.setPopup')).toBeLessThan(calls.indexOf('action.openPopup'))
    expect(calls.at(-1)).toBe('sidePanel.close')
  })
})
