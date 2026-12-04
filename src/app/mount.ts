import '@/styles/main.css'

import { VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'

import type { Surface } from '@/platform/surface-switch'
import { persistQueryCache, restoreQueryCache } from '@/queries/persistence'
import { createQueryClient } from '@/queries/query-client'
import { useSettings } from '@/stores/settings'

import App from './App.vue'
import { applyTheme } from './theme'

export async function mountApp(surface: Surface): Promise<void> {
  const settings = useSettings()
  const queryClient = createQueryClient()
  // Both come from local disk in a few ms. Waiting avoids a light-theme flash in dark mode and
  // lets the first paint show the last known quotes instead of loading placeholders.
  await Promise.all([settings.ready, restoreQueryCache(queryClient)])
  persistQueryCache(queryClient)
  applyTheme(settings)
  createApp(App, { surface }).use(VueQueryPlugin, { queryClient }).mount('#app')
}
