import { setSkippedRowObserver, type SkippedRow } from '@tickside/core/data/http/skipped-rows'

/** A list row left out (ADR 0022), and when this page last saw it skipped. */
export interface SeenSkippedRow extends SkippedRow {
  at: number
}

/** Kept per page: enough to name every list at fault, bounded for a page left open for days. */
const LIMIT = 50

let seen: SeenSkippedRow[] = []
const listeners = new Set<(rows: readonly SeenSkippedRow[]) => void>()

const keyOf = (row: SkippedRow) => `${row.source}|${row.list}|${row.id ?? ''}|${row.reason}`

/**
 * Collects the rows core's lists leave out on this page, for the status line. The same row
 * skipped again on a refetch updates its time rather than counting twice. Dev builds also log it.
 */
export function watchSkippedRows(now: () => number = Date.now): void {
  setSkippedRowObserver((row) => {
    if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
      console.warn(`[tickside] skipped a row of ${row.source} ${row.list}: ${row.reason}`)
    }
    const key = keyOf(row)
    seen = [{ ...row, at: now() }, ...seen.filter((other) => keyOf(other) !== key)].slice(0, LIMIT)
    for (const listener of listeners) listener(seen)
  })
}

export function skippedRowsSeen(): readonly SeenSkippedRow[] {
  return seen
}

/** Calls `listener` with every row seen so far whenever one is added; returns the unsubscribe. */
export function onSkippedRows(listener: (rows: readonly SeenSkippedRow[]) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** For tests: forget what was seen. */
export function resetSkippedRows(): void {
  seen = []
}
