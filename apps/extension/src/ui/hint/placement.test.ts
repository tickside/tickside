import { describe, expect, it } from 'vitest'

import { EDGE, GAP, placeBubble } from './placement'

const popup = { width: 400, height: 560 }
const bubble = { width: 240, height: 90 }

describe('placeBubble', () => {
  it('goes under a target near the top, centred on it, arrow on its centre', () => {
    const target = { left: 150, top: 12, width: 100, height: 32 }
    const placed = placeBubble(target, bubble, popup)
    expect(placed.side).toBe('below')
    expect(placed.top).toBe(12 + 32 + GAP)
    expect(placed.left).toBe(200 - 120)
    expect(placed.left + placed.arrowX).toBe(200)
  })

  it('goes above a target in the footer, kept inside the right edge, arrow still on the target', () => {
    // The side-panel button at the popup's bottom-right corner.
    const target = { left: 366, top: 530, width: 24, height: 24 }
    const placed = placeBubble(target, bubble, popup)
    expect(placed.side).toBe('above')
    expect(placed.top + bubble.height).toBe(530 - GAP)
    expect(placed.left + bubble.width).toBe(popup.width - EDGE)
    expect(placed.left + placed.arrowX).toBe(378)
  })

  it('keeps the arrow off the bubble’s rounded corner when the target is at the very edge', () => {
    const target = { left: 0, top: 100, width: 4, height: 20 }
    const placed = placeBubble(target, bubble, popup)
    expect(placed.left).toBe(EDGE)
    expect(placed.arrowX).toBeGreaterThanOrEqual(14)
  })

  it('takes the side with more room when it fits on neither', () => {
    const tall = { width: 240, height: 400 }
    const target = { left: 100, top: 400, width: 40, height: 20 }
    expect(placeBubble(target, tall, popup).side).toBe('above')
  })
})
