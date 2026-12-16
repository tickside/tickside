import '@/styles/main.css'

import { VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'

import { logRequestsInDev } from '@/platform/dev-request-log'
import { watchSkippedRows } from '@/platform/skipped-rows'
import type { Surface } from '@/platform/surface-switch'
import { persistQueryCache, restoreQueryCache } from '@/queries/persistence'
import { createQueryClient } from '@/queries/query-client'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'

import App from './App.vue'
import { applyTheme } from './theme'

export async function mountApp(surface: Surface): Promise<void> {
  logRequestsInDev()
  watchSkippedRows()
  const settings = useSettings()
  const queryClient = createQueryClient()
  // All come from local disk in a few ms. Waiting avoids a light-theme flash in dark mode, a
  // section switch right after first paint, and loading placeholders instead of the last quotes.
  await Promise.all([settings.ready, useUi().ready, restoreQueryCache(queryClient)])
  persistQueryCache(queryClient)
  applyTheme(settings)
  createApp(App, { surface }).use(VueQueryPlugin, { queryClient }).mount('#app')
}
