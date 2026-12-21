/**
 * Converts a design token (CSS custom property) into an `rgba()` string the canvas-based chart
 * library can parse. Tokens are oklch / color-mix, which lightweight-charts does not understand:
 * the browser resolves the token on a probe element, a 1 px canvas normalises it to RGBA.
 */
let probe: HTMLElement | null = null
let context: CanvasRenderingContext2D | null = null

export function resolveColor(token: `--${string}`, alpha = 1): string {
  probe ??= Object.assign(document.createElement('span'), { hidden: true })
  if (!probe.isConnected) document.body.append(probe)
  probe.style.color = `var(${token})`
  const resolved = getComputedStyle(probe).color

  context ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!context) return resolved
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = resolved
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 255] = context.getImageData(0, 0, 1, 1).data
  return `rgba(${r}, ${g}, ${b}, ${((a / 255) * alpha).toFixed(3)})`
}

/** Calls `apply` whenever the theme, up/down convention or work mode (dimmed or not) on <html> changes. */
export function onThemeChange(apply: () => void): () => void {
  const observer = new MutationObserver(apply)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-trend', 'data-mode', 'data-dim'],
  })
  return () => observer.disconnect()
}
