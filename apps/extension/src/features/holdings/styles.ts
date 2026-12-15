/**
 * The totals strip, shared by 庫存 (the portfolio) and a holding's page (that position), so the
 * two read as the same figures: flat hairline cells (the gap shows `border`, like the index strip),
 * each an 11 px label with its unit, a 14 px 600 figure, and an 11 px second line.
 */

/** The grid: 2 × 2, one row of four from 30rem (`@container/totals` on an ancestor). */
export const totalsGrid = 'grid grid-cols-2 gap-px border-y bg-border @[30rem]/totals:grid-cols-4'

export const totalCell = 'flex min-w-0 flex-col gap-0.5 bg-background px-3 py-1.5'

export const totalLabel = 'truncate text-2xs text-muted-foreground'
