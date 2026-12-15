import { onScopeDispose, watch, type Ref } from 'vue'

/** The CSS variable a page's sticky action bar publishes its height in. */
export const PAGE_FOOTER_HEIGHT = '--page-footer-height'

/** Which bar set each host's variable: a bar leaving must not clear its successor's. */
const owners = new WeakMap<HTMLElement, object>()

/**
 * Publishes the height of `footer` (a page's sticky action bar) on the element around its scroll
 * region, where the toast host sits beside `main`: the toast then floats above the bar instead of
 * over its buttons (DESIGN.md「狀態列與 toast」). Kept current as the bar wraps; removed when the
 * bar goes. The counterpart of `header-offset.ts`.
 */
export function usePageFooterOffset(footer: Readonly<Ref<HTMLElement | null | undefined>>): void {
  const owner = {}
  let host: HTMLElement | null = null
  let observer: ResizeObserver | null = null

  const release = () => {
    observer?.disconnect()
    observer = null
    if (host && owners.get(host) === owner) {
      host.style.removeProperty(PAGE_FOOTER_HEIGHT)
      owners.delete(host)
    }
    host = null
  }

  watch(
    footer,
    (el) => {
      release()
      host = el?.closest<HTMLElement>('.scroll-y')?.parentElement ?? null
      if (!el || !host) return
      const target = host
      const publish = () => {
        owners.set(target, owner)
        target.style.setProperty(PAGE_FOOTER_HEIGHT, `${el.getBoundingClientRect().height}px`)
      }
      publish()
      observer = new ResizeObserver(publish)
      observer.observe(el)
    },
    { flush: 'post', immediate: true },
  )
  onScopeDispose(release)
}
