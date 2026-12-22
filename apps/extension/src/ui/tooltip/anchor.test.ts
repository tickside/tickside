import { describe, expect, it } from 'vitest'

import { anchorBox } from './anchor'

const pointer = { x: 300, y: 400 }

describe('anchorBox', () => {
  it('is the element for a button, or without a pointer', () => {
    const button = { left: 10, top: 20, width: 24, height: 24 }
    expect(anchorBox(button, pointer)).toEqual(button)
    const row = { left: 0, top: 380, width: 380, height: 44 }
    expect(anchorBox(row, null)).toEqual(row)
  })

  it('follows the pointer along a row, but stays clear of the row itself', () => {
    const row = { left: 0, top: 380, width: 380, height: 44 }
    expect(anchorBox(row, pointer)).toEqual({ left: 300, width: 0, top: 380, height: 44 })
  })

  it('follows the pointer down a tall section, leaving room for the pointer', () => {
    const box = anchorBox({ left: 0, top: 100, width: 380, height: 420 }, pointer)
    expect(box.top).toBeLessThan(400)
    expect(box.top + box.height).toBeGreaterThan(416)
    expect(box.top + box.height).toBeLessThan(440)
  })
})
