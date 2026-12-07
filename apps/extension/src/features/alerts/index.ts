import { defineAsyncComponent } from 'vue'

/** Alert pages are pushed over the section (ADR 0008) and load on first visit. */
export const AlertsPage = defineAsyncComponent(() => import('./AlertsPage.vue'))
export const AlertEditor = defineAsyncComponent(() => import('./AlertEditor.vue'))
