import type { InjectionKey } from 'vue'

/** Provided by the app shell where the search bar is folded away; pages' headers show a button. */
export const OPEN_SEARCH: InjectionKey<() => void> = Symbol('open-search')
