import { watch, type Ref } from 'vue'

import type { UiState } from '@/platform/user-data/ui-state-storage'
import type { UiStore } from '@/stores/ui'
import { restoreScroll } from '@/ui/page/page-memory'

import type { Navigation, Page } from './navigation'

/** All that 選股 goes by: what it looks for and where, and the order it lists them in. */
const QUESTION = [
  'screenShape',
  'screenConditions',
  'screenPeriod',
  'screenStrictness',
  'screenStage',
  'screenIndustries',
  'screenSort',
  'twMarket',
] as const satisfies readonly (keyof UiState)[]

const ASKING: ReadonlySet<Page['kind']> = new Set([
  'screen',
  'screen-conditions',
  'screen-catalogue',
])

/**
 * Has every page of `nav` be as it was left when it is come back to (ADR 0008), as far as the page
 * does not see to that itself: where `region`, the one they all scroll in, was; and what 選股
 * looked for, which is one for the whole app while 找像它的 on a stock's page asks another.
 */
export function followVisits(
  nav: Navigation,
  app: {
    region: Readonly<Ref<HTMLElement | undefined>>
    section: Readonly<Ref<string>>
    ui: { state: Readonly<Ref<UiState>>; set: UiStore['set'] }
  },
) {
  const { region, section, ui } = app
  let stop: (() => boolean) | undefined
  function scrollBack(to: () => number) {
    stop?.()
    stop = restoreScroll(() => region.value, to)
  }
  /** 選股, or its conditions: both are about the one question. */
  const asks = (page: Page | undefined) =>
    page ? ASKING.has(page.kind) : section.value === 'screen'
  const questions = new WeakMap<object, UiState>()

  // At once: before the pages change places, and before the next one reads what it looks for.
  watch(
    [nav.memory, nav.top] as const,
    ([now, page], [before, pageBefore]) => {
      if (now === before) return
      // Left again before its content was back: where it is to go stays what it was.
      if (!stop?.()) before.scroll = region.value?.scrollTop ?? 0
      if (region.value) region.value.scrollTop = 0
      if (asks(pageBefore) !== asks(page)) {
        if (asks(pageBefore)) questions.set(before, ui.state.value)
        const question = questions.get(now)
        if (question) for (const key of QUESTION) ui.set(key, question[key])
      }
      // Read when it gets there: a page that lists something else by now starts at its top.
      if (now.scroll > 0) scrollBack(() => now.scroll)
    },
    { flush: 'sync' },
  )
  return { scrollBack, stop: () => void stop?.() }
}
