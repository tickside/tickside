import { defineAsyncComponent } from 'vue'

export const SettingsPage = defineAsyncComponent(() => import('./SettingsPage.vue'))
/** Work mode's own page: over the settings, or straight from the toast that says it is on. */
export const WorkSettingsPage = defineAsyncComponent(() => import('./WorkSettingsPage.vue'))
