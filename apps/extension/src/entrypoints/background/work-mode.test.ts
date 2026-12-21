import { describe, expect, it, vi } from 'vitest'

import type { Badge } from '@/platform/background-apis'
import { DEFAULT_SETTINGS } from '@/platform/user-data/settings-storage'

import { badgeBlank, createBadgeDisplay, createWorkModeToggle } from './work-mode'

const BADGE: Badge = { text: '+2.7', color: '#d01d21', title: 'tickside\n加權 23,100 +2.67%' }

function harness(workMode: boolean, last: Badge | null = BADGE) {
  const state = { workMode, last }
  const shown: Badge[] = []
  const display = createBadgeDisplay({
    loadBlank: async () => state.workMode,
    loadLastBadge: async () => state.last,
    setBadge: async (badge) => void shown.push(badge),
  })
  return { state, shown, display }
}

describe('badge display', () => {
  it('shows a tick’s badge as it is outside work mode', async () => {
    const { shown, display } = harness(false)
    await display.show(BADGE)
    expect(shown).toEqual([BADGE])
  })

  it('shows no number in work mode, at start-up as for a tick', async () => {
    const { shown, display } = harness(true)
    await display.showLast()
    await display.show(BADGE)
    expect(shown.map((badge) => badge.text)).toEqual(['', ''])
    expect(shown.every((badge) => badge.title === 'tickside')).toBe(true)
  })

  it('blanks at once when work mode comes on, and restores the last badge when it ends', async () => {
    const { state, shown, display } = harness(false)
    state.workMode = true
    await display.showLast()
    state.workMode = false
    await display.showLast()
    expect(shown.map((badge) => badge.text)).toEqual(['', '+2.7'])
  })

  it('shows nothing before any tick has built a badge', async () => {
    const { shown, display } = harness(false, null)
    await display.showLast()
    expect(shown).toEqual([])
  })

  it('does not let a tick that read work mode before the switch put the number back', async () => {
    let workMode = false
    let reads = 0
    const { promise: gate, resolve: release } = Promise.withResolvers<void>()
    const shown: Badge[] = []
    const display = createBadgeDisplay({
      loadBlank: async () => {
        reads += 1
        return workMode
      },
      loadLastBadge: async () => BADGE,
      // The tick's write is slow to land.
      setBadge: async (badge) => {
        if (badge.text !== '') await gate
        shown.push(badge)
      },
    })
    const tick = display.show(BADGE)
    await vi.waitFor(() => expect(reads).toBe(1)) // the tick has read: off
    workMode = true
    const switched = display.showLast()
    // Let the switch go as far as it can before the tick's write lands.
    await new Promise((resolve) => setTimeout(resolve, 0))
    release()
    await Promise.all([tick, switched])
    expect(shown.at(-1)?.text).toBe('')
  })
})

describe('work mode toggle', () => {
  it('switches twice for two quick presses', async () => {
    let stored = false
    const save = vi.fn<(value: boolean) => Promise<void>>(async (value) => {
      await Promise.resolve()
      stored = value
    })
    const toggle = createWorkModeToggle(async () => stored, save)
    await Promise.all([toggle(), toggle()])
    expect(save.mock.calls.map(([value]) => value)).toEqual([true, false])
    expect(stored).toBe(false)
  })
})

describe('badgeBlank', () => {
  it('blanks the badge only in work mode with its badge option', () => {
    expect(badgeBlank({ ...DEFAULT_SETTINGS, workMode: true })).toBe(true)
    expect(badgeBlank({ ...DEFAULT_SETTINGS, workMode: true, workHideBadge: false })).toBe(false)
    expect(badgeBlank({ ...DEFAULT_SETTINGS, workMode: false, workHideBadge: true })).toBe(false)
  })
})
