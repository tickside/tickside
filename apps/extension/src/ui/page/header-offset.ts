import { onScopeDispose, watch, type Ref } from 'vue'

/** The CSS variable a sticky page header publishes its height in. */
export const PAGE_HEADER_HEIGHT = '--page-header-height'

/** Which header set each region's variable: a header leaving must not clear its successor's. */
const owners = new WeakMap<HTMLElement, object>()

/**
 * Publishes the height of `header` (a sticky page header) on its scroll region, the nearest
 * `.scroll-y` ancestor, as `--page-header-height`, kept current as the header wraps or grows, and
 * removed when the header goes. Set on the region rather than the page so the region's own
 * `scroll-padding-top` can read it too; descendants that stick (list headers) read it as their
 * `top`. Without a page header the variable is unset and they fall back to 0.
 */
export function usePageHeaderOffset(header: Readonly<Ref<HTMLElement | null>>): void {
  const owner = {}
  let region: HTMLElement | null = null
  let observer: ResizeObserver | null = null

  const release = () => {
    observer?.disconnect()
    observer = null
    if (region && owners.get(region) === owner) {
      region.style.removeProperty(PAGE_HEADER_HEIGHT)
      owners.delete(region)
    }
    region = null
  }

  watch(
    header,
    (el) => {
      release()
      region = el?.parentElement?.closest<HTMLElement>('.scroll-y') ?? null
      if (!el || !region) return
      const target = region
      const publish = () => {
        owners.set(target, owner)
        target.style.setProperty(PAGE_HEADER_HEIGHT, `${el.getBoundingClientRect().height}px`)
      }
      publish()
      observer = new ResizeObserver(publish)
      observer.observe(el)
    },
    { flush: 'post', immediate: true },
  )
  onScopeDispose(release)
}
