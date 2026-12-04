import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'

import { useSubmenuIntent } from './submenu-intent'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function trigger() {
  const focus = vi.fn<() => void>()
  return {
    focus,
    event: { pointerType: 'mouse', currentTarget: Object.assign(new EventTarget(), { focus }) },
  }
}

function setup() {
  const scope = effectScope()
  const intent = scope.run(() => useSubmenuIntent<'move' | 'groups'>(150))!
  return { intent, stop: () => scope.stop() }
}

describe('useSubmenuIntent', () => {
  it('opens the submenu of a trigger the pointer rests on, closing the other one', () => {
    const { intent } = setup()
    intent.setOpen('move', true)
    const groups = trigger()
    intent.enter('groups', groups.event)
    vi.advanceTimersByTime(149)
    expect(intent.isOpen('move')).toBe(true)
    vi.advanceTimersByTime(1)
    expect(intent.isOpen('groups')).toBe(true)
    expect(intent.isOpen('move')).toBe(false)
    expect(groups.focus).toHaveBeenCalledOnce()
  })

  it('does nothing when the pointer only passes over a trigger', () => {
    const { intent } = setup()
    intent.setOpen('move', true)
    const groups = trigger()
    intent.enter('groups', groups.event)
    vi.advanceTimersByTime(100)
    intent.leave()
    vi.advanceTimersByTime(500)
    expect(intent.isOpen('move')).toBe(true)
    expect(groups.focus).not.toHaveBeenCalled()
  })

  it('ignores touch and pen, which open submenus by tapping', () => {
    const { intent } = setup()
    const groups = trigger()
    intent.enter('groups', { ...groups.event, pointerType: 'touch' })
    vi.advanceTimersByTime(500)
    expect(intent.isOpen('groups')).toBe(false)
  })

  it('a close from one submenu does not close the other', () => {
    const { intent } = setup()
    intent.setOpen('groups', true)
    intent.setOpen('move', false)
    expect(intent.isOpen('groups')).toBe(true)
  })

  it('drops a pending open when the menu goes away', () => {
    const { intent, stop } = setup()
    const groups = trigger()
    intent.enter('groups', groups.event)
    stop()
    vi.advanceTimersByTime(500)
    expect(groups.focus).not.toHaveBeenCalled()
  })
})
