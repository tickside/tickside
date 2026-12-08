import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PINNED,
  MAX_PINNED,
  movePinned,
  pin,
  pinAt,
  PinnedError,
  resolvePinned,
  shiftPinned,
  unpin,
} from './pinned'

describe('pinned strip', () => {
  it('defaults to the four headline instruments and drops bad or duplicate ids', () => {
    expect(resolvePinned(null)).toEqual(DEFAULT_PINNED)
    expect(resolvePinned([])).toEqual([])
    expect(resolvePinned(['tse:2330', 'nonsense', 'tse:2330', 'us:^SOX'])).toEqual([
      'tse:2330',
      'us:^SOX',
    ])
  })

  it('pins at the end, at most MAX_PINNED, and unpins', () => {
    const list = pin(['tse:t00'], 'tse:2330')
    expect(list).toEqual(['tse:t00', 'tse:2330'])
    expect(pin(list, 'tse:2330')).toEqual(list)
    const full = Array.from({ length: MAX_PINNED }, (_, i) => `tse:${1000 + i}` as const)
    expect(() => pin(full, 'tse:2330')).toThrow(PinnedError)
    expect(unpin(list, 'tse:t00')).toEqual(['tse:2330'])
  })

  it('moves a dragged tile to the drop position', () => {
    const list = ['tse:1', 'tse:2', 'tse:3'] as const
    expect(movePinned(list, 0, 2)).toEqual(['tse:2', 'tse:3', 'tse:1'])
    expect(movePinned(list, 2, 0)).toEqual(['tse:3', 'tse:1', 'tse:2'])
    expect(movePinned(list, 0, 9)).toEqual(list)
  })

  it('pins a dropped row in front of the tile it lands on, or moves it if already pinned', () => {
    const list = ['tse:1', 'tse:2', 'tse:3'] as const
    expect(pinAt(list, 'tse:9', 0)).toEqual(['tse:9', 'tse:1', 'tse:2', 'tse:3'])
    expect(pinAt(list, 'tse:9', 2)).toEqual(['tse:1', 'tse:2', 'tse:9', 'tse:3'])
    expect(pinAt(list, 'tse:9', 3)).toEqual(['tse:1', 'tse:2', 'tse:3', 'tse:9'])
    expect(pinAt([], 'tse:9', 0)).toEqual(['tse:9'])
    // Already pinned: moves in front of the target, either direction; onto itself is a no-op.
    expect(pinAt(list, 'tse:3', 0)).toEqual(['tse:3', 'tse:1', 'tse:2'])
    expect(pinAt(list, 'tse:1', 3)).toEqual(['tse:2', 'tse:3', 'tse:1'])
    expect(pinAt(list, 'tse:1', 2)).toEqual(['tse:2', 'tse:1', 'tse:3'])
    expect(pinAt(list, 'tse:2', 1)).toEqual(list)
  })

  it('refuses a new tile when full, but still moves a pinned one', () => {
    const full = Array.from({ length: MAX_PINNED }, (_, i) => `tse:${1000 + i}` as const)
    expect(() => pinAt(full, 'tse:2330', 0)).toThrow(PinnedError)
    expect(pinAt(full, full[5]!, 0)[0]).toBe(full[5])
  })

  it('shifts a tile one place, staying put at the edges', () => {
    const list = ['tse:1', 'tse:2', 'tse:3'] as const
    expect(shiftPinned(list, 'tse:2', -1)).toEqual(['tse:2', 'tse:1', 'tse:3'])
    expect(shiftPinned(list, 'tse:2', 1)).toEqual(['tse:1', 'tse:3', 'tse:2'])
    expect(shiftPinned(list, 'tse:1', -1)).toEqual(list)
    expect(shiftPinned(list, 'tse:3', 1)).toEqual(list)
  })
})
