/**
 * Classes shared by the holding page's sections (`SectionHeading.vue`). A heading band is
 * `surface-sunken`, where `accent` (hover elsewhere) all but vanishes in both themes: its buttons
 * hover to `surface` in light, and to `accent-raised` in dark (where `surface` is darker than the
 * band and would read as pressed in).
 */

/** A text button on a heading band (＋ 買進, ＋ 新增). */
export const headingAction =
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-surface hover:text-foreground dark:hover:bg-accent-raised'

/** A note on the right of a heading band (金額單位：元, 預估 · …). */
export const headingNote = 'min-w-0 truncate pr-1.5 text-2xs text-subtle-foreground'
