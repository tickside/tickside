import { beforeEach, describe, expect, it, vi } from 'vitest'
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
      watchlistChanges: true,
      chartOverlays: null,
      chartPanes: null,
      chartMainWeight: null,
      pinned: null,
      workMode: false,
      workMaskAmounts: true,
      workHideBadge: true,
      workAlias: true,
      workCoverAway: false,
    })
  })

  it('reads work mode from this device, not from the synced record', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, workMode: true } })
    await fakeBrowser.storage.local.set({ work: { v: 1, workMaskAmounts: false } })
    const store = createSettingsStore()
    await store.ready
    expect(store.settings.value?.workMode).toBe(false)
    expect(store.settings.value?.workMaskAmounts).toBe(false)
  })

  it('keeps work mode on this device: switching it writes nothing to sync', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, theme: 'dark' } })
    const store = createSettingsStore()
    await store.ready
    store.set('workMode', true)
    await store.flush()
    expect((await fakeBrowser.storage.sync.get('settings')).settings).toEqual({
      v: 1,
      theme: 'dark',
    })
    expect((await fakeBrowser.storage.local.get('work')).work).toEqual({
      v: 1,
      workMode: true,
      workMaskAmounts: true,
      workHideBadge: true,
      workAlias: true,
      workCoverAway: false,
    })
  })

  it('reloads when another page switches work mode', async () => {
    const store = createSettingsStore()
    await store.ready
    await fakeBrowser.storage.local.set({ work: { v: 1, workMode: true } })
    await vi.waitFor(() => expect(store.settings.value?.workMode).toBe(true))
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
      watchlistChanges: true,
      chartOverlays: null,
      chartPanes: null,
      chartMainWeight: null,
      pinned: null,
    })
  })
})
