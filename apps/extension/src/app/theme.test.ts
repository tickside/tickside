// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { createSettingsStore } from '@/stores/settings'

import { applyTheme } from './theme'

const root = document.documentElement

async function themed(stored: Record<string, unknown>) {
  await fakeBrowser.storage.sync.set({ settings: { v: 1, ...stored } })
  const store = createSettingsStore()
  await store.ready
  applyTheme(store)
  await flushPromises()
  return store
}

beforeEach(() => {
  fakeBrowser.reset()
  delete root.dataset.mode
  delete root.dataset.dim
  delete root.dataset.blurAway
})

describe('applyTheme, work mode', () => {
  it('marks <html> for work mode, and dims only when that option is on too', async () => {
    const store = await themed({ workMode: true })
    expect(root.dataset.mode).toBe('work')
    expect(root.dataset.dim).toBeUndefined()

    store.set('workDim', true)
    await flushPromises()
    expect(root.dataset.dim).toBe('')
  })

  it('does not dim outside work mode, whatever the option', async () => {
    const store = await themed({ workMode: true, workDim: true })
    store.set('workMode', false)
    await flushPromises()
    expect(root.dataset.mode).toBeUndefined()
    expect(root.dataset.dim).toBeUndefined()
  })

  it('blurs away from the pointer only in work mode with that option', async () => {
    const store = await themed({ workBlurAway: true })
    expect(root.dataset.blurAway).toBeUndefined()
    store.set('workMode', true)
    await flushPromises()
    expect(root.dataset.blurAway).toBe('')
    store.set('workBlurAway', false)
    await flushPromises()
    expect(root.dataset.blurAway).toBeUndefined()
  })
})
