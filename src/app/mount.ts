import '@/styles/main.css'

import { VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'

import type { Surface } from '@/platform/surface-switch'
import { createQueryClient } from '@/queries/query-client'
import { useSettings } from '@/stores/settings'

import App from './App.vue'
import { applyTheme } from './theme'

export async function mountApp(surface: Surface): Promise<void> {
  const settings = useSettings()
  // Settings come from local disk in a few ms; waiting avoids a light-theme flash in dark mode.
  await settings.ready
  applyTheme(settings)
  createApp(App, { surface })
    .use(VueQueryPlugin, { queryClient: createQueryClient() })
    .mount('#app')
}
