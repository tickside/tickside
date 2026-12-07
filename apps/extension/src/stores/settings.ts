import {
  DEFAULT_SETTINGS,
  loadSettings,
  onSettingsChanged,
  saveSettings,
  type Settings,
} from '@/platform/user-data/settings-storage'

import { createPersistedState } from './persisted-state'

export type { Settings }

export function createSettingsStore() {
  const settings = createPersistedState<Settings>({
    load: loadSettings,
    save: saveSettings,
    subscribe: onSettingsChanged,
  })
  return {
    settings: settings.state,
    ready: settings.ready,
    flush: settings.flush,
    set<K extends keyof Settings>(key: K, value: Settings[K]) {
      settings.update((current) =>
        current[key] === value ? current : { ...current, [key]: value },
      )
    },
  }
}

export type SettingsStore = ReturnType<typeof createSettingsStore>

let store: SettingsStore | undefined

export function useSettings(): SettingsStore {
  store ??= createSettingsStore()
  return store
}

export { DEFAULT_SETTINGS }
