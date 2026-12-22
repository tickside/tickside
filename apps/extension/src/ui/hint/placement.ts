export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface Placement {
  side: 'above' | 'below'
  left: number
  top: number
  /** The arrow's centre, from the bubble's left edge. */
  arrowX: number
}

/** Space between the bubble and its target, room for the arrow. */
export const GAP = 10
/** Kept clear at the viewport's edges. */
export const EDGE = 8
/** The arrow keeps this far from the bubble's corners. */
const ARROW_INSET = 14

/**
 * Where a bubble of `size` goes to point at `target` inside a `viewport` wide and tall: below it
 * when it fits there (else above, else whichever side has more room), centred on the target but
 * kept inside the viewport, with the arrow on the target's centre.
 */
export function placeBubble(
  target: Box,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = GAP,
): Placement {
  const roomBelow = viewport.height - (target.top + target.height) - gap - EDGE
  const roomAbove = target.top - gap - EDGE
  const side =
    roomBelow >= size.height
      ? 'below'
      : roomAbove >= size.height || roomAbove > roomBelow
        ? 'above'
        : 'below'
  const top = side === 'below' ? target.top + target.height + gap : target.top - gap - size.height
  const centre = target.left + target.width / 2
  const maxLeft = Math.max(EDGE, viewport.width - EDGE - size.width)
  const left = Math.min(Math.max(centre - size.width / 2, EDGE), maxLeft)
  const arrowX = Math.min(
    Math.max(centre - left, ARROW_INSET),
    Math.max(ARROW_INSET, size.width - ARROW_INSET),
  )
  return { side, left, top: Math.max(EDGE, top), arrowX }
}
