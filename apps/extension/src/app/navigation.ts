import { computed, shallowRef } from 'vue'

import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { SECTORS, type Sector } from '@tickside/core/domain/sectors'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import type { PageMemory } from '@/ui/page/page-memory'

/** Pages stacked over the current section (ADR 0008). */
export type Page =
  /**
   * `tab`: opened for what that tab shows, whichever was last in use. `pattern`: the one drawn on
   * its chart, as 選股 found it or picked since.
   */
  | { kind: 'instrument'; id: InstrumentId; tab?: 'technical'; pattern?: string }
  | { kind: 'sector'; sector: Sector }
  /** A concept, business group or electronics industry (Yahoo's groups, no index). */
  | { kind: 'group'; group: StockGroup }
  /** One of CMoney's groups (`C50020`); the name is shown before the groups load. */
  | { kind: 'cmoney-group'; id: string; name: string }
  | { kind: 'groups' }
  /** One watchlist group's items, managed (group management's second level). */
  | { kind: 'group-items'; groupId: string }
  /** Pasting codes into a watchlist group. */
  | { kind: 'group-import'; groupId: string }
  /** 選股 asked for something on a stock's page (找像它的): over that page, which back returns to. */
  | { kind: 'screen' }
  /** What 選股 asks of a stock besides its shape: the conditions picked. */
  | { kind: 'screen-conditions' }
  /** Every condition there is, to add to those; `section` is the kind to start with. */
  | { kind: 'screen-catalogue'; section?: string }
  | { kind: 'about' }
  | { kind: 'settings' }
  | { kind: 'alerts' }
  /** Edits `alertId`, or creates an alert (for `instrumentId` when given). */
  | { kind: 'alert-editor'; alertId?: string; instrumentId?: InstrumentId }
  /** One holding: its position, trades, dividends and stop alerts (ADR 0020). */
  | { kind: 'holding'; id: InstrumentId }
  /**
   * Records a trade (of `id`, or of an instrument picked on the page; starting as `side`), or
   * edits the trade at `index` of `id`'s history. `adjust` records a split or capital reduction,
   * which only an instrument already held can have: it needs `id`.
   */
  | { kind: 'trade-editor'; id?: InstrumentId; index?: number; side?: 'buy' | 'sell' | 'adjust' }
  /** The commission schedule and how cash dividends count. */
  | { kind: 'holdings-settings' }

/**
 * Pages read back from storage (a popup ⇄ side panel handoff). Anything unrecognised is dropped;
 * sectors are looked up again by id rather than trusted as stored. A group keeps its stored name
 * when its kind is known: checking the name against the lists would pull every group name into
 * the first load, and a name Yahoo no longer has only opens an empty page that says so.
 */
export function parsePages(value: unknown): Page[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown): Page[] => {
    if (typeof item !== 'object' || item === null || !('kind' in item)) return []
    if (
      item.kind === 'groups' ||
      item.kind === 'about' ||
      item.kind === 'settings' ||
      item.kind === 'alerts' ||
      item.kind === 'screen' ||
      item.kind === 'screen-conditions' ||
      item.kind === 'holdings-settings'
    ) {
      return [{ kind: item.kind }]
    }
    if (item.kind === 'screen-catalogue') {
      // The page starts with its first kind where it does not know this one.
      const section = 'section' in item && typeof item.section === 'string' ? item.section : null
      return [{ kind: 'screen-catalogue', ...(section ? { section } : {}) }]
    }
    if (item.kind === 'alert-editor') {
      const alertId =
        'alertId' in item && typeof item.alertId === 'string' ? item.alertId : undefined
      const instrument = 'instrumentId' in item ? item.instrumentId : undefined
      const instrumentId =
        typeof instrument === 'string' && isInstrumentId(instrument) ? instrument : undefined
      return [{ kind: 'alert-editor', alertId, instrumentId }]
    }
    if (item.kind === 'holding' && 'id' in item && typeof item.id === 'string') {
      return isInstrumentId(item.id) ? [{ kind: 'holding', id: item.id }] : []
    }
    if (item.kind === 'trade-editor') {
      const stored = 'id' in item ? item.id : undefined
      const id = typeof stored === 'string' && isInstrumentId(stored) ? stored : undefined
      const rawIndex = 'index' in item ? item.index : undefined
      const index =
        typeof rawIndex === 'number' && Number.isInteger(rawIndex) && rawIndex >= 0
          ? rawIndex
          : undefined
      // Editing a trade needs to know whose: an index alone is dropped (the page then records).
      if (index !== undefined && !id) return []
      const rawSide = 'side' in item ? item.side : undefined
      const side =
        rawSide === 'buy' || rawSide === 'sell' || (rawSide === 'adjust' && id)
          ? rawSide
          : undefined
      return [
        {
          kind: 'trade-editor',
          ...(id ? { id } : {}),
          ...(index !== undefined ? { index } : {}),
          ...(side ? { side } : {}),
        },
      ]
    }
    if ((item.kind === 'group-items' || item.kind === 'group-import') && 'groupId' in item) {
      // Group ids are short generated strings; a group deleted since opens a page that says so.
      const { groupId } = item
      if (typeof groupId !== 'string' || !/^[\w-]{1,40}$/.test(groupId)) return []
      return [{ kind: item.kind, groupId }]
    }
    if (item.kind === 'instrument' && 'id' in item && typeof item.id === 'string') {
      if (!isInstrumentId(item.id)) return []
      const technical = 'tab' in item && item.tab === 'technical'
      // One unknown draws nothing; checking the name here would load every pattern at the start.
      const pattern =
        'pattern' in item && typeof item.pattern === 'string' && /^[a-z-]{1,40}$/.test(item.pattern)
          ? item.pattern
          : undefined
      return [
        {
          kind: 'instrument',
          id: item.id,
          ...(technical ? { tab: 'technical' } : {}),
          ...(pattern ? { pattern } : {}),
        },
      ]
    }
    if (item.kind === 'sector' && 'sector' in item) {
      const stored = item.sector
      const id = typeof stored === 'object' && stored !== null && 'id' in stored ? stored.id : null
      const sector = SECTORS.find((s) => s.id === id)
      return sector ? [{ kind: 'sector', sector }] : []
    }
    if (item.kind === 'group' && 'group' in item) {
      const stored = item.group
      if (typeof stored !== 'object' || stored === null) return []
      const kind = 'kind' in stored ? stored.kind : null
      const name = 'name' in stored ? stored.name : null
      if (kind !== 'concept' && kind !== 'conglomerate' && kind !== 'electronics') return []
      if (typeof name !== 'string' || name === '' || name.length > 40) return []
      return [{ kind: 'group', group: { kind, name } }]
    }
    if (item.kind === 'cmoney-group' && 'id' in item && 'name' in item) {
      const { id, name } = item
      if (typeof id !== 'string' || !/^C\d{1,8}$/.test(id)) return []
      if (typeof name !== 'string' || name === '' || name.length > 40) return []
      return [{ kind: 'cmoney-group', id, name }]
    }
    return []
  })
}

/** A stock is one page whichever tab it was opened on. */
const samePage = (a: Page | undefined, b: Page) =>
  a?.kind === 'instrument' && b.kind === 'instrument'
    ? a.id === b.id
    : JSON.stringify(a) === JSON.stringify(b)

const blank = (): PageMemory => ({ scroll: 0, state: new Map() })

/**
 * A page stack with browser-like back and forward. Pushing a new page drops the forward
 * history; pushing the page already on top is a no-op (e.g. clicking the same row twice).
 * Every page in the history, and the section under them, keeps its own memory.
 */
export function createNavigation() {
  const stack = shallowRef<Page[]>([])
  const ahead = shallowRef<Page[]>([])
  const home = shallowRef(blank())
  const memories = new WeakMap<Page, PageMemory>()
  const memoryOf = (page: Page) => {
    const memory = memories.get(page) ?? blank()
    memories.set(page, memory)
    return memory
  }

  return {
    stack,
    top: computed(() => stack.value.at(-1)),
    /** Of the page on top, or of the section: another object with every page opened or returned to. */
    memory: computed(() => {
      const top = stack.value.at(-1)
      return top ? memoryOf(top) : home.value
    }),
    canGoForward: computed(() => ahead.value.length > 0),
    push(page: Page) {
      if (samePage(stack.value.at(-1), page)) return
      stack.value = [...stack.value, page]
      ahead.value = []
    },
    /**
     * Swaps the top page for `page` (a page switching what it shows, e.g. group management's
     * group switcher), so back still leads where it did. With nothing open it pushes.
     */
    replace(page: Page) {
      stack.value = [...stack.value.slice(0, -1), page]
      ahead.value = []
    },
    /** The top page as it is now, after the user changed what it was opened with; history stays. */
    amend(page: Page) {
      const top = stack.value.at(-1)
      if (top) memories.set(page, memoryOf(top))
      stack.value = [...stack.value.slice(0, -1), page]
    },
    /** Returns false when already at the section (nothing to go back to). */
    back(): boolean {
      const top = stack.value.at(-1)
      if (!top) return false
      stack.value = stack.value.slice(0, -1)
      ahead.value = [top, ...ahead.value]
      return true
    },
    forward(): boolean {
      const [next, ...rest] = ahead.value
      if (!next) return false
      stack.value = [...stack.value, next]
      ahead.value = rest
      return true
    },
    /** Replaces the whole stack (restoring a handoff). */
    restore(pages: Page[]) {
      stack.value = pages
      ahead.value = []
    },
    /** Back to the bare section, forgetting both directions (switching sections). */
    reset() {
      home.value = blank()
      stack.value = []
      ahead.value = []
    },
  }
}

export type Navigation = ReturnType<typeof createNavigation>

const isTextField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement &&
  (target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable)

/**
 * Keyboard and mouse bindings for `nav`. Returns a cleanup function.
 *
 * - Mouse back / forward buttons (3 / 4), Alt+← / Alt+→ and ⌘[ / ⌘] move through the history.
 *   Extension pages have no browser history of their own, so these are handled directly.
 * - Esc: the innermost thing first. Whatever consumes it calls `preventDefault`, because Chrome
 *   closes the popup on an Esc the page did not handle (verified 2026-12-04). reka closes its
 *   menus and dropdowns from its own `window` listener and skips that when the event is already
 *   prevented, so the decision is made at the end of the dispatch, after reka has run.
 */
export function bindNavigationInputs(nav: Navigation): () => void {
  const onMouse = (event: MouseEvent) => {
    if (event.button !== 3 && event.button !== 4) return
    event.preventDefault()
    if (event.type !== 'mouseup') return
    if (event.button === 3) nav.back()
    else nav.forward()
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onEscapeCapture(event)
    if (isTextField(event.target)) return
    const backKey =
      (event.altKey && event.key === 'ArrowLeft') || (event.metaKey && event.key === '[')
    const forwardKey =
      (event.altKey && event.key === 'ArrowRight') || (event.metaKey && event.key === ']')
    if (backKey && nav.back()) event.preventDefault()
    if (forwardKey && nav.forward()) event.preventDefault()
  }

  const onEscapeCapture = (event: KeyboardEvent) => {
    const layerOpen = document.querySelector('[data-dismissable-layer]') !== null
    // A listener added to the window during capture runs in its bubble phase, after reka's.
    const afterOthers = (later: Event) => {
      window.removeEventListener('keydown', afterOthers)
      // Propagation was stopped: this is already a later keystroke, not ours.
      if (later !== event || event.defaultPrevented) return
      if (layerOpen) return event.preventDefault()
      // An unhandled Esc in a text field leaves the field; it never navigates.
      if (isTextField(event.target)) {
        event.preventDefault()
        return event.target.blur()
      }
      if (nav.back()) event.preventDefault()
    }
    window.addEventListener('keydown', afterOthers)
  }

  window.addEventListener('mousedown', onMouse)
  window.addEventListener('mouseup', onMouse)
  window.addEventListener('keydown', onKey, { capture: true })
  return () => {
    window.removeEventListener('mousedown', onMouse)
    window.removeEventListener('mouseup', onMouse)
    window.removeEventListener('keydown', onKey, { capture: true })
  }
}
