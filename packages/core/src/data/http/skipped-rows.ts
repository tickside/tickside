import { z } from 'zod/mini'
import { safeParse, type $ZodType, type output } from 'zod/v4/core'

import type { SkippedRow } from '../../domain/skipped-row'

export type { SkippedRow }

export type SkippedRowObserver = (row: SkippedRow) => void

let observer: SkippedRowObserver | null = null

/**
 * Sees every row a list skipped. Apps surface them (the extension's status line, MCP's stderr);
 * core keeps no state.
 */
export function setSkippedRowObserver(next: SkippedRowObserver | null): void {
  observer = next
}

/** Rows skipped while a response is being validated, held until it is known to pass. */
let held: SkippedRow[] | null = null

/** Reports a skipped row to the observer; for lists read row by row outside `rowsOf`. */
export function reportSkippedRow(row: SkippedRow): void {
  if (held) held.push(row)
  else observer?.(row)
}

/**
 * Runs `validate` (one response's schema check), holding back the rows its lists skip: they are
 * reported only if it returns. A response failing as a whole reports its failure, not also a row
 * left out of it (a list's rows are checked before a field elsewhere fails).
 */
export function holdingSkippedRows<T>(validate: () => T): T {
  const outer = held
  held = []
  try {
    const value = validate()
    const rows = held
    held = outer
    for (const row of rows) reportSkippedRow(row)
    return value
  } finally {
    held = outer
  }
}

/** The first issue of a failed parse, short enough for a hover. */
function firstIssue(error: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[]
}) {
  const issue = error.issues[0]
  if (!issue) return 'invalid row'
  const path = issue.path.map(String).join('.')
  return `${path ? `${path}: ` : ''}${issue.message}`.slice(0, 120)
}

/**
 * An array whose items are validated one by one (ADR 0022): an item that does not match `row` is
 * left out and reported, and the others go on. When none matches, the list fails whole: that is a
 * change of shape, not an odd row. Use it only for lists whose rows are independent.
 * The output is still an array, so a normalize reading `z.array(row)` reads this unchanged.
 */
export function rowsOf<S extends $ZodType>(
  row: S,
  context: { source: string; list: string },
): z.ZodMiniPipe<z.ZodMiniArray<z.ZodMiniUnknown>, z.ZodMiniTransform<output<S>[], unknown[]>> {
  return z.pipe(
    z.array(z.unknown()),
    z.transform((items: unknown[], ctx) => {
      const rows: output<S>[] = []
      const reasons: string[] = []
      for (const item of items) {
        const result = safeParse(row, item)
        if (result.success) rows.push(result.data)
        else reasons.push(firstIssue(result.error))
      }
      // No row reads at all: the rows changed shape (a field renamed), not one odd row. The
      // whole list fails as any change of shape does, rather than showing as an empty list.
      if (items.length > 0 && rows.length === 0) {
        ctx.issues.push({
          code: 'custom',
          input: items,
          message: `${context.list}: no row reads (${reasons[0]})`,
        })
        return z.NEVER
      }
      for (const reason of reasons) reportSkippedRow({ ...context, reason })
      return rows
    }),
  )
}
