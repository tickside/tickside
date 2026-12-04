import { defineAsyncComponent } from 'vue'

/** Group management is a page pushed over the section (ADR 0008), loaded on first visit. */
export const GroupsPage = defineAsyncComponent(() => import('./GroupsPage.vue'))
