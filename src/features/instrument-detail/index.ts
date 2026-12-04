import { defineAsyncComponent, h } from 'vue'

import Spinner from '@/ui/loading/Spinner.vue'

/** The detail view (and later its charts) loads only when an instrument is opened. */
export const InstrumentDetail = defineAsyncComponent({
  loader: () => import('./InstrumentDetail.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})
