import { computed, readonly, shallowRef } from 'vue'

import {
  canOfferHint,
  markHintSeen,
  NEW_ONBOARDING,
  type HintId,
  type OnboardingState,
} from '@/domain/onboarding'
import {
  loadOnboarding,
  onOnboardingChanged,
  saveOnboarding,
} from '@/platform/user-data/onboarding-storage'

import { createPersistedState } from './persisted-state'

export interface ShownHint {
  hint: HintId
  /** `data-onboarding` value of the element the bubble points at. */
  anchor: string
}

/**
 * Onboarding (ADR 0023): the synced progress, plus the one hint on screen in this page. A hint
 * counts as seen the moment it shows, so closing the popup on it does not bring it back.
 */
export function createOnboardingStore() {
  const persisted = createPersistedState<OnboardingState>({
    load: loadOnboarding,
    save: saveOnboarding,
    subscribe: onOnboardingChanged,
  })
  const state = computed(() => persisted.state.value ?? NEW_ONBOARDING)
  const shown = shallowRef<ShownHint | null>(null)
  const loaded = () => persisted.state.value !== undefined

  return {
    state,
    ready: persisted.ready,
    flush: persisted.flush,
    /** `false` until the stored progress is read: nothing shows before then. */
    loaded: computed(loaded),
    hint: readonly(shown),
    /** Shows `hint` at `anchor` when it may be offered now (one at a time, once ever). */
    offer(hint: HintId, anchor: string) {
      void persisted.ready.then(() => {
        if (shown.value || !canOfferHint(state.value, hint)) return
        shown.value = { hint, anchor }
        persisted.update((current) => markHintSeen(current, hint))
      })
    },
    /** The user did what the hint would point out: it is pointless from now on. */
    retire(hint: HintId) {
      if (shown.value?.hint === hint) shown.value = null
      void persisted.ready.then(() => persisted.update((current) => markHintSeen(current, hint)))
    },
    dismissHint() {
      shown.value = null
    },
    setTourStep(step: number) {
      persisted.update((current) =>
        current.tourStep === step ? current : { ...current, tourStep: step },
      )
    },
    finishTour() {
      persisted.update((current) => (current.tourDone ? current : { ...current, tourDone: true }))
    },
    /** From the settings page: the tour plays again from the start next time home shows. */
    replayTour() {
      shown.value = null
      void persisted.ready.then(() =>
        persisted.update((current) => ({ ...current, tourDone: false, tourStep: 0 })),
      )
    },
  }
}

export type OnboardingStore = ReturnType<typeof createOnboardingStore>

let store: OnboardingStore | undefined

export function useOnboarding(): OnboardingStore {
  store ??= createOnboardingStore()
  return store
}
