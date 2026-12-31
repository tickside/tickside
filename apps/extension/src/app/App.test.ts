// @vitest-environment happy-dom
import { VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'
import { dismissToast } from '@/ui/toast/toast'

import App from './App.vue'

// Asks which window it is in, of which there is none.
vi.mock('@/platform/surface-switch', () => ({ switchSurface: () => Promise.resolve() }))
// Its browser events have no in-memory version.
vi.mock('@/platform/permissions', async (original) => ({
  ...(await original<object>()),
  hasHostAccess: () => Promise.resolve(false),
  onPermissionsChanged: () => () => {},
}))

let wrapper: VueWrapper

async function open(surface: 'popup' | 'sidepanel') {
  wrapper = mount(App, {
    props: { surface },
    global: {
      plugins: [VueQueryPlugin],
      // What the home screen lists asks the network, and is not what is tested: only its place is
      // kept.
      stubs: {
        WatchlistPanel: { template: '<div data-page="home" />' },
        PinnedStrip: true,
        TerminalStatus: true,
        InstrumentSearch: true,
      },
    },
    attachTo: document.body,
  })
  await vi.dynamicImportSettled()
  await flushPromises()
}

const title = () => document.querySelector('main h1')?.textContent?.trim()
/** By its name; menus are portalled out of the app, so the whole document is looked through. */
function control(name: string, role = 'button') {
  const found = [...document.querySelectorAll<HTMLElement>(`${role}, [role="${role}"]`)].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent?.trim()) === name,
  )
  if (!found) throw new Error(`no ${role} named ${name}`)
  return found
}
async function press(target: HTMLElement) {
  target.click()
  await flushPromises()
  await vi.dynamicImportSettled()
  await flushPromises()
}
/** reka's menu opens from the keyboard as from the pointer; happy-dom does the former. */
async function choose(name: string, role = 'menuitem') {
  control('更多').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await flushPromises()
  await press(control(name, role))
}

beforeEach(async () => {
  fakeBrowser.reset()
  const settings = useSettings()
  await settings.ready
  settings.set('workMode', DEFAULT_SETTINGS.workMode)
})

afterEach(() => {
  wrapper.unmount()
  dismissToast()
  document.body.innerHTML = ''
})

describe('work mode turned on', () => {
  it('in the side panel: 細項設定 goes straight to its options, and back to where it was', async () => {
    await open('sidepanel')
    await press(control('低調模式'))
    await press(control('細項設定'))
    expect(title()).toBe('低調模式')
    await press(control('返回'))
    expect(title()).toBeUndefined()
    expect(document.querySelector('[data-page="home"]')).not.toBeNull()
  })

  it("in the popup's menu: 細項設定 goes straight to its options too", async () => {
    await open('popup')
    await choose('低調模式', 'menuitemcheckbox')
    await press(control('細項設定'))
    expect(title()).toBe('低調模式')
  })
})

describe('設定 in the menu', () => {
  it('opens the settings; work mode is a page over them, and back returns there first', async () => {
    await open('popup')
    await choose('設定')
    expect(title()).toBe('設定')
    await press(control('低調模式的細項設定'))
    expect(title()).toBe('低調模式')
    await press(control('返回'))
    expect(title()).toBe('設定')
    await press(control('返回'))
    expect(title()).toBeUndefined()
  })
})
