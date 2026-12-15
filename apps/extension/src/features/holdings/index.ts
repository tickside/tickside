import { defineAsyncComponent, h } from 'vue'

import Spinner from '@/ui/loading/Spinner.vue'

const loading = () => h(Spinner, { class: 'py-10' })

/**
 * 帳務 (ADR 0020): the section and its pages load on first visit, so the holdings store, the
 * position maths and the trade form stay out of the first load.
 */
export const HoldingsPanel = defineAsyncComponent({
  loader: () => import('./HoldingsPanel.vue'),
  loadingComponent: loading,
  delay: 100,
})
export const HoldingPage = defineAsyncComponent(() => import('./HoldingPage.vue'))
export const TradeEditor = defineAsyncComponent(() => import('./TradeEditor.vue'))
export const HoldingsSettingsPage = defineAsyncComponent(() => import('./HoldingsSettingsPage.vue'))
