import { defineAsyncComponent, h } from 'vue'

const loading = () =>
  h('p', { class: 'py-10 text-center text-xs text-muted-foreground' }, '載入中…')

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
