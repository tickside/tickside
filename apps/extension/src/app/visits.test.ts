// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'

import { DEFAULT_UI_STATE, type UiState } from '@/platform/user-data/ui-state-storage'
import { DEFAULT_CHOICE } from '@/features/screen/screen-choice'

import { createNavigation } from './navigation'
import { followVisits } from './visits'

const stock = (id: `tse:${string}`) => ({ kind: 'instrument', id }) as const
const looking = (pattern: string): UiState['screenShape'] => ({
  ...DEFAULT_CHOICE,
  kind: 'pattern',
  pattern,
})
const [Q1, Q2] = [looking('double-bottom'), looking('box')]

let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  scope = effectScope()
})
afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

function open(at: string) {
  const el = document.createElement('main')
  const content = { height: 5000 }
  Object.defineProperties(el, {
    clientHeight: { get: () => 500 },
    scrollHeight: { get: () => content.height },
  })
  const state = shallowRef<UiState>({ ...DEFAULT_UI_STATE, screenShape: Q1, twMarket: 'tse' })
  const ui = {
    state,
    set<K extends keyof UiState>(key: K, value: UiState[K]) {
      state.value = { ...state.value, [key]: value }
    },
  }
  const nav = createNavigation()
  scope.run(() => followVisits(nav, { region: ref(el), section: ref(at), ui }))
  return { nav, el, content, ui, settle: () => vi.advanceTimersByTime(100) }
}

describe('where a page was', () => {
  it('is where it is again on the way back and forward; a new page starts at its top', () => {
    const { nav, el, settle } = open('rankings')
    el.scrollTop = 1200
    nav.push(stock('tse:2330'))
    expect(el.scrollTop).toBe(0)
    settle()
    expect(el.scrollTop).toBe(0)
    el.scrollTop = 300
    nav.back()
    settle()
    expect(el.scrollTop).toBe(1200)
    nav.forward()
    settle()
    expect(el.scrollTop).toBe(300)
  })

  it('is kept when the page is left again before its content was back', () => {
    const { nav, el, content, settle } = open('rankings')
    el.scrollTop = 1200
    nav.push(stock('tse:2330'))
    content.height = 600
    nav.back()
    settle()
    expect(el.scrollTop).toBe(0)
    nav.forward()
    content.height = 5000
    nav.back()
    settle()
    expect(el.scrollTop).toBe(1200)
  })

  it('is the top where the page itself says so: it lists something else by now', () => {
    const { nav, el, settle } = open('screen')
    el.scrollTop = 1200
    nav.push({ kind: 'screen-conditions' })
    nav.back()
    nav.memory.value.scroll = 0
    settle()
    expect(el.scrollTop).toBe(0)
  })
})

describe('what 選股 looks for', () => {
  it('is what each visit asked, on the way back and forward', () => {
    const { nav, ui } = open('screen')
    nav.push(stock('tse:2330'))
    // 找像它的, and then more asked and another market on that page.
    ui.set('screenShape', Q2)
    nav.push({ kind: 'screen' })
    ui.set('screenConditions', [])
    ui.set('twMarket', 'otc')
    nav.back()
    nav.back()
    expect(ui.state.value).toMatchObject({
      screenShape: Q1,
      screenConditions: null,
      twMarket: 'tse',
    })
    nav.forward()
    nav.forward()
    expect(ui.state.value).toMatchObject({
      screenShape: Q2,
      screenConditions: [],
      twMarket: 'otc',
    })
  })

  it('is one question with its conditions, also when a stock was opened from their page', () => {
    const { nav, ui } = open('screen')
    nav.push({ kind: 'screen-conditions' })
    nav.push({ kind: 'screen-catalogue' })
    ui.set('screenConditions', [])
    nav.back()
    // Picked on the page of all there are, and still there on the one it came from.
    expect(ui.state.value.screenConditions).toEqual([])
    nav.push(stock('tse:2330'))
    ui.set('screenShape', Q2)
    ui.set('screenConditions', null)
    nav.push({ kind: 'screen' })
    nav.back()
    nav.back()
    expect(ui.state.value).toMatchObject({ screenShape: Q1, screenConditions: [] })
    // Changed on their page: that is what 選股 goes by, not what it was left with.
    ui.set('screenStage', 'near')
    nav.back()
    expect(ui.state.value).toMatchObject({
      screenShape: Q1,
      screenConditions: [],
      screenStage: 'near',
    })
  })

  it('stays as asked last where 選股 was not come from', () => {
    const { nav, ui } = open('watchlist')
    nav.push(stock('tse:2330'))
    ui.set('screenShape', Q2)
    nav.push({ kind: 'screen' })
    nav.back()
    nav.back()
    expect(ui.state.value.screenShape).toEqual(Q2)
  })
})
