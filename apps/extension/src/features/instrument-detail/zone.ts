/**
 * Classes shared by the detail page's two zones (ADR 0017). A zone scrolls on its own; its first
 * section drops the top rule (the tab row above already draws one). `relative` makes the zone the
 * containing block of absolutely positioned descendants (`sr-only` labels): otherwise one far down
 * a long list escapes the zone's clipping and makes the whole page scroll (分價's「（現價）」did).
 */
export const ZONE_SCROLL =
  'relative min-h-0 flex-1 overflow-y-auto overscroll-contain [&>section:first-child]:border-t-0'

/** A half zone: section headings are 28 px instead of 32 (DESIGN.md「詳情頁」). */
export const ZONE_COMPACT = '[&_h2]:h-7'

/** Lower tabs about the price: expanded, they open with a 150 px intraday chart on top. */
export const PRICE_TABS: ReadonlySet<string> = new Set([
  'quote',
  'book',
  'volumeProfile',
  'breadth',
  'spread',
  'orderFlow',
  'oddLot',
])
