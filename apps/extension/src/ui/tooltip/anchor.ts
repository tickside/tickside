import type { Box } from '../hint/placement'

/** An element larger than this in one direction is pointed at where the pointer is instead. */
const WIDE = 160
const TALL = 48
/** Room for the pointer itself, which the panel must not sit under. */
const POINTER = 20

/**
 * What the panel is placed against: the element, except that across a whole row or section it
 * follows the pointer, or it would open far from where one is looking.
 */
export function anchorBox(target: Box, pointer: { x: number; y: number } | null): Box {
  if (!pointer) return target
  const wide = target.width > WIDE
  const tall = target.height > TALL
  return {
    left: wide ? pointer.x : target.left,
    width: wide ? 0 : target.width,
    top: tall ? pointer.y - POINTER / 2 : target.top,
    height: tall ? POINTER * 1.5 : target.height,
  }
}

/**
 * Whether the hint only repeats what the element shows in full: names that may be cut off carry
 * themselves as a hint, which is of use only while they are. `innerText`, not `textContent`: parts
 * hidden in a narrow panel are what the hint is there to give back.
 */
export function isRedundant(element: HTMLElement, text: string): boolean {
  if (element.innerText.trim() !== text.trim()) return false
  return ![element, ...element.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth)
}
