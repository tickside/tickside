import { defineAsyncComponent, h } from 'vue'

import Spinner from '@/ui/loading/Spinner.vue'

const loading = () => h(Spinner, { class: 'py-10' })

/** Market sections load on first visit (ADR 0008). */
export const RankingsPanel = defineAsyncComponent({
  loader: () => import('./RankingsPanel.vue'),
  loadingComponent: loading,
  delay: 100,
})

export const SectorsPanel = defineAsyncComponent({
  loader: () => import('./SectorsPanel.vue'),
  loadingComponent: loading,
  delay: 100,
})

export const SectorPage = defineAsyncComponent({
  loader: () => import('./SectorPage.vue'),
  loadingComponent: loading,
  delay: 100,
})

export const GroupPage = defineAsyncComponent({
  loader: () => import('./GroupPage.vue'),
  loadingComponent: loading,
  delay: 100,
})

export const CmoneyGroupPage = defineAsyncComponent({
  loader: () => import('./CmoneyGroupPage.vue'),
  loadingComponent: loading,
  delay: 100,
})
