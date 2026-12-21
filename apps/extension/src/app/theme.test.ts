// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { createSettingsStore } from '@/stores/settings'

import { applyTheme } from './theme'

const root = document.documentElement

async function themed(work: Record<string, unknown>) {
  await fakeBrowser.storage.local.set({ work: { v: 1, ...work } })
  const store = createSettingsStore()
  await store.ready
  applyTheme(store)
  await flushPromises()
  return store
}

beforeEach(() => {
  fakeBrowser.reset()
  delete root.dataset.mode
})

describe('applyTheme, work mode', () => {
  it('marks <html> for the terminal theme while work mode is on', async () => {
    const store = await themed({ workMode: true })
    expect(root.dataset.mode).toBe('work')

    store.set('workMode', false)
    await flushPromises()
    expect(root.dataset.mode).toBeUndefined()
  })
})
