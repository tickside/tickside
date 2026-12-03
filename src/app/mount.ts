import '@/styles/main.css'

import { VueQueryPlugin } from '@tanstack/vue-query'
import { createApp } from 'vue'

import type { Surface } from '@/platform/surface-switch'
import { createQueryClient } from '@/queries/query-client'

import App from './App.vue'

function applySystemTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => document.documentElement.classList.toggle('dark', media.matches)
  apply()
  media.addEventListener('change', apply)
}

export function mountApp(surface: Surface): void {
  applySystemTheme()
  createApp(App, { surface })
    .use(VueQueryPlugin, { queryClient: createQueryClient() })
    .mount('#app')
}
