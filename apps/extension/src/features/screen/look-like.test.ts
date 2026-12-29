import { describe, expect, it } from 'vitest'
import { computed, shallowRef } from 'vue'

import { chartOf } from '@tickside/core/compute/patterns/patterns'
import { DEFAULT_UI_STATE } from '@/platform/user-data/ui-state-storage'
import type { useUi } from '@/stores/ui'

import { askForLikeness } from './look-like'
import { DEFAULT_CHOICE, restoreChoice } from './screen-choice'

type Ui = ReturnType<typeof useUi>
function uiWith(stored: Partial<Ui['state']['value']>) {
  const state = shallowRef({ ...DEFAULT_UI_STATE, ...stored })
  const set: Ui['set'] = (key, value) => {
    state.value = { ...state.value, [key]: value }
  }
  return { state: computed(() => state.value), set }
}
/** Down over a hundred bars, then up over thirty. */
const closes = Float64Array.from({ length: 130 }, (_, i) => (i < 100 ? 200 - i : 100 + (i - 100)))
const chart = chartOf({
  date: Array.from(closes, () => ''),
  open: closes,
  high: closes,
  low: closes,
  close: closes,
  volume: closes,
})
const wish = { id: 'tse:2330', period: 'd', length: 28, chart } as const

describe('askForLikeness', () => {
  it('looks for the bars the pattern took, in the bars it was seen in', () => {
    const ui = uiWith({})
    askForLikeness(ui, { ...wish, period: 'w', length: 24 })
    expect(ui.state.value.screenPeriod).toBe('w')
    const { kind, like } = restoreChoice(ui.state.value.screenShape)
    // Of the spans there are, the nearest.
    expect([kind, like?.id, like?.length]).toEqual(['like', 'tse:2330', 26])
    // Only up over so few: nothing of the fall before.
    expect(like!.points[0]![1]).toBeLessThan(0.1)
    expect(like!.points.at(-1)![1]).toBeGreaterThan(0.9)
  })

  it('keeps what was looked for before, to go back to', () => {
    const before = { ...DEFAULT_CHOICE, pattern: 'box' }
    const ui = uiWith({ screenShape: before })
    askForLikeness(ui, wish)
    askForLikeness(ui, { ...wish, id: 'tse:1101' })
    const { pattern, like } = restoreChoice(ui.state.value.screenShape)
    expect([pattern, like?.id, like?.from]).toEqual(['box', 'tse:1101', 'pattern'])
  })
})
