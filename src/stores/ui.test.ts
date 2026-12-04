import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { DEFAULT_UI_STATE } from '@/platform/user-data/ui-state-storage'

import { createUiStore } from './ui'

beforeEach(() => {
  fakeBrowser.reset()
})

describe('ui store', () => {
  it('loads a record written by an older version, filling new fields with defaults', async () => {
    await fakeBrowser.storage.local.set({ ui: { v: 1, activeGroupId: 'g1' } })
    const store = createUiStore()
    await store.ready
    expect(store.state.value).toEqual({ ...DEFAULT_UI_STATE, activeGroupId: 'g1' })
  })

  it('persists a change locally', async () => {
    const store = createUiStore()
    await store.ready
    store.set('section', 'rankings')
    await store.flush()
    expect((await fakeBrowser.storage.local.get('ui')).ui).toMatchObject({ section: 'rankings' })
  })
})
