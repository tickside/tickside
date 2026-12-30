import { defineAsyncComponent, h } from 'vue'

import Spinner from '@/ui/loading/Spinner.vue'

/** 選股 loads on the first visit: the patterns and what finds them come with it (ADR 0008). */
export const ScreenPanel = defineAsyncComponent({
  loader: () => import('./ScreenPanel.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})

export const ScreenConditionsPage = defineAsyncComponent({
  loader: () => import('./ScreenConditionsPage.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})

export const ScreenCataloguePage = defineAsyncComponent({
  loader: () => import('./ScreenCataloguePage.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})
