import { defineAsyncComponent } from 'vue'

import SearchPlaceholder from './SearchPlaceholder.vue'

/**
 * The search box is split out of the initial bundle: reka-ui's Combobox and floating-ui add
 * ~35 KB gzip that the first paint (quotes) should not wait for. It loads right after mount.
 */
export const InstrumentSearch = defineAsyncComponent({
  loader: () => import('./InstrumentSearch.vue'),
  loadingComponent: SearchPlaceholder,
  delay: 0,
})
