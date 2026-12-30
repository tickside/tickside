import { inject, onBeforeUnmount, type ComputedRef, type InjectionKey, type Ref } from 'vue'

/**
 * Provided by the app shell. Where it folds the search bar away (the instrument detail page, to
 * give the chart the height), `folded` is true and page headers show a search button.
 */
export interface PageSearch {
  folded: ComputedRef<boolean>
  open: () => void
  /** Set by a page that searches what is on it: `/` opens that, and no button leads to another. */
  own: Ref<(() => void) | null>
}

export const PAGE_SEARCH: InjectionKey<PageSearch> = Symbol('page-search')

/** Has `/` open this page's own search for as long as the page is there. */
export function useOwnSearch(open: () => void) {
  const search = inject(PAGE_SEARCH, null)
  if (!search) return
  search.own.value = open
  onBeforeUnmount(() => {
    if (search.own.value === open) search.own.value = null
  })
}
