import { usePreferredDark } from '@vueuse/core'
import { watchEffect } from 'vue'

import { DEFAULT_SETTINGS, type SettingsStore } from '@/stores/settings'

/** Reflects theme, up/down colour and work-mode settings onto <html> (tokens: src/styles/main.css). */
export function applyTheme(store: SettingsStore): void {
  const prefersDark = usePreferredDark()
  const root = document.documentElement
  watchEffect(() => {
    const { theme, trend, workMode, workDim, workBlurAway } =
      store.settings.value ?? DEFAULT_SETTINGS
    root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && prefersDark.value))
    if (trend === 'green-up') root.dataset.trend = 'green-up'
    else delete root.dataset.trend
    if (workMode) root.dataset.mode = 'work'
    else delete root.dataset.mode
    if (workMode && workDim) root.dataset.dim = ''
    else delete root.dataset.dim
    if (workMode && workBlurAway) root.dataset.blurAway = ''
    else delete root.dataset.blurAway
  })
}
