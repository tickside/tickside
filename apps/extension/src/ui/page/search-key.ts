import type { ComputedRef, InjectionKey } from 'vue'

/**
 * Provided by the app shell. Where it folds the search bar away (the instrument detail page, to
 * give the chart the height), `folded` is true and page headers show a search button.
 */
export interface PageSearch {
  folded: ComputedRef<boolean>
  open: () => void
}

export const PAGE_SEARCH: InjectionKey<PageSearch> = Symbol('page-search')
