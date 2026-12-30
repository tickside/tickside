/**
 * For a horizontally scrolling strip with a hidden scrollbar (group tabs, group chips): a plain
 * vertical wheel scrolls it sideways, otherwise its overflow is only reachable by dragging or
 * trackpad gestures. Bind as `@wheel="wheelToHorizontal"` (not passive).
 */
export function wheelToHorizontal(event: WheelEvent): void {
  const strip = event.currentTarget
  if (!(strip instanceof HTMLElement) || strip.scrollWidth <= strip.clientWidth) return
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
  strip.scrollLeft += event.deltaY
  event.preventDefault()
}

/**
 * Scrolls `strip` sideways just enough to show its `[data-active]` item. Only the strip moves:
 * `scrollIntoView` would also scroll the page up to a strip that is out of view. The strip must
 * be positioned (`relative`) so its items' `offsetLeft` is measured from it. `beside`: how much of
 * what is next to it to show too, where the strip has to move at all.
 */
export function revealInStrip(strip: HTMLElement | null | undefined, beside = 0): void {
  const item = strip?.querySelector<HTMLElement>('[data-active]')
  if (!strip || !item) return
  const left = item.offsetLeft
  const right = left + item.offsetWidth
  if (left < strip.scrollLeft) strip.scrollLeft = left - beside
  else if (right > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = right - strip.clientWidth + beside
}
