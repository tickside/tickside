import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { createOnboardingStore } from './onboarding'

beforeEach(() => {
  fakeBrowser.reset()
})

/** `offer` and `retire` wait for the stored progress; let that settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

async function afterTour() {
  await fakeBrowser.storage.sync.set({ onboarding: { v: 1, tourDone: true } })
  const store = createOnboardingStore()
  await store.ready
  return store
}

describe('onboarding store', () => {
  it('starts with the tour for someone with nothing stored, and shows no hint meanwhile', async () => {
    const store = createOnboardingStore()
    await store.ready
    expect(store.state.value.tourDone).toBe(false)
    store.offer('pin', 'pin')
    await settle()
    expect(store.hint.value).toBeNull()
  })

  it('shows a hint once ever: it counts as seen the moment it shows, in synced storage', async () => {
    const store = await afterTour()
    store.offer('pin', 'pin')
    await settle()
    expect(store.hint.value).toEqual({ hint: 'pin', anchor: 'pin' })
    store.dismissHint()
    store.offer('pin', 'pin')
    await settle()
    expect(store.hint.value).toBeNull()

    await store.flush()
    const reopened = createOnboardingStore()
    await reopened.ready
    reopened.offer('pin', 'pin')
    await settle()
    expect(reopened.hint.value).toBeNull()
  })

  it('shows one hint at a time; the other stays unseen for later', async () => {
    const store = await afterTour()
    store.offer('pin', 'pin')
    store.offer('zone-expand', 'zone-upper')
    await settle()
    expect(store.hint.value?.hint).toBe('pin')
    store.dismissHint()
    store.offer('zone-expand', 'zone-upper')
    await settle()
    expect(store.hint.value?.hint).toBe('zone-expand')
  })

  it('never shows a hint once the user has done the thing it points at', async () => {
    const store = await afterTour()
    store.retire('side-panel')
    await settle()
    store.offer('side-panel', 'side-panel')
    await settle()
    expect(store.hint.value).toBeNull()
  })

  it('resumes the tour where it was left, and replays it from the start on request', async () => {
    const store = createOnboardingStore()
    await store.ready
    store.setTourStep(2)
    await store.flush()
    const reopened = createOnboardingStore()
    await reopened.ready
    expect(reopened.state.value).toMatchObject({ tourDone: false, tourStep: 2 })

    reopened.finishTour()
    reopened.replayTour()
    await settle()
    expect(reopened.state.value).toMatchObject({ tourDone: false, tourStep: 0 })
  })
})
