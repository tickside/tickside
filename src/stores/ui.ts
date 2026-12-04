import { computed } from 'vue'

import {
  DEFAULT_UI_STATE,
  loadUiState,
  saveUiState,
  type UiState,
} from '@/platform/user-data/ui-state-storage'

import { createPersistedState } from './persisted-state'

/** Per-device UI state shared by features (active group, sort, section, ranking choices). */
export function createUiStore() {
  const ui = createPersistedState<UiState>({ load: loadUiState, save: saveUiState })
  return {
    state: computed(() => ui.state.value ?? DEFAULT_UI_STATE),
    ready: ui.ready,
    flush: ui.flush,
    set<K extends keyof UiState>(key: K, value: UiState[K]) {
      ui.update((current) => (current[key] === value ? current : { ...current, [key]: value }))
    },
  }
}

export type UiStore = ReturnType<typeof createUiStore>

let store: UiStore | undefined

export function useUi(): UiStore {
  store ??= createUiStore()
  return store
}
