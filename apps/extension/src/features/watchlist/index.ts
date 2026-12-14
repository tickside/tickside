import { defineAsyncComponent } from 'vue'

/** Group management is a stack of pages pushed over the section (ADR 0008), loaded on first visit. */
export const GroupsPage = defineAsyncComponent(() => import('./GroupsPage.vue'))
export const GroupItemsPage = defineAsyncComponent(() => import('./GroupItemsPage.vue'))
export const GroupImportPage = defineAsyncComponent(() => import('./GroupImportPage.vue'))
