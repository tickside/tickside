import { defineAsyncComponent, h } from 'vue'

/** The detail view (and later its charts) loads only when an instrument is opened. */
export const InstrumentDetail = defineAsyncComponent({
  loader: () => import('./InstrumentDetail.vue'),
  loadingComponent: () =>
    h('p', { class: 'py-8 text-center text-xs text-muted-foreground' }, '載入中…'),
  delay: 100,
})
