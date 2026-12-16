import type { InstrumentId } from './instrument'

/**
 * A row of a list left out because it could not be read (ADR 0022): the other rows stand. Only
 * lists whose rows are independent skip a row; a series fails whole.
 */
export interface SkippedRow {
  /** Source label, as in `SourceError` (`twse`, `yahoo`). */
  source: string
  /** Which list (`announcement/punish`, `stockList`). */
  list: string
  /** Why, short: the field and what it held. */
  reason: string
  /** The instrument the row was about, when its code could be read. */
  id?: InstrumentId
}
