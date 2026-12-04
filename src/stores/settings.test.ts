import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { createSettingsStore, DEFAULT_SETTINGS } from './settings'

beforeEach(() => {
  fakeBrowser.reset()
})

describe('settings store', () => {
  it('falls back to defaults when nothing is stored', async () => {
    const store = createSettingsStore()
    await store.ready
    expect(store.settings.value).toEqual(DEFAULT_SETTINGS)
  })

  it('fills fields missing from an older or partial record with defaults', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, trend: 'green-up' } })
    const store = createSettingsStore()
    await store.ready
    expect(store.settings.value).toEqual({
      theme: 'system',
      trend: 'green-up',
      watchlistView: null,
      watchlistColumns: null,
      chartOverlays: null,
      chartPanes: null,
      chartMainWeight: null,
      pinned: null,
    })
  })

  it('migrates the old single sub-chart to volume plus that indicator', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, chartPane: 'kd' } })
    const store = createSettingsStore()
    await store.ready
    expect(store.settings.value?.chartPanes).toEqual([
      { id: 'volume', weight: 1 },
      { id: 'kd', weight: 1 },
    ])
  })

  it('persists a change', async () => {
    const store = createSettingsStore()
    await store.ready
    store.set('theme', 'dark')
    await store.flush()
    expect((await fakeBrowser.storage.sync.get('settings')).settings).toEqual({
      v: 1,
      theme: 'dark',
      trend: 'red-up',
      watchlistView: null,
      watchlistColumns: null,
      chartOverlays: null,
      chartPanes: null,
      chartMainWeight: null,
      pinned: null,
    })
  })
})
