/**
 * The figure grid every 籌碼 table shares: a label column and four right-aligned number columns of
 * equal width. Number columns stop growing at 6rem, so a wide side panel keeps the figures together
 * on the right. Tables with fewer figures leave the leading number columns empty, so every right
 * edge in the tab lines up.
 */
export const CHIPS_GRID =
  'grid grid-cols-[minmax(3rem,1fr)_repeat(4,minmax(0,6rem))] items-center gap-x-2 px-3 whitespace-nowrap'

/** A sub-heading inside a section (每日買賣超, 期現價差, 分點排行). */
export const CHIPS_SUBHEADING =
  'flex h-7 items-center px-3 text-2xs font-medium text-muted-foreground'

/** A small segmented button, like the group tabs and the chart's period row. */
export const CHIPS_SEGMENT =
  'h-6 shrink-0 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground data-[state=active]:bg-accent data-[state=active]:font-medium data-[state=active]:text-foreground'

/** The 28 px full-width row that expands a list (顯示近 20 日). */
export const CHIPS_MORE =
  'h-7 w-full text-2xs text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground'
