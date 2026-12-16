import type { InstrumentId } from './instrument'
import type { SkippedRow } from './skipped-row'

/**
 * One 公布注意交易資訊 announcement (TWSE, TPEx): the security met an attention criterion on the
 * trading day `announced`. Neither exchange states how long it counts; tickside shows it that day
 * and the next trading day (a product convention, data-sources §14).
 */
export interface AttentionNotice {
  id: InstrumentId
  /** `YYYY-MM-DD`. */
  announced: string
  /** The criterion met, as the exchange words it. */
  reason: string
}

/**
 * One security on the 注意累計 list (公布注意累計次數可能達處置標準, TWSE `notetrans`, TPEx
 * warning note): as of the trading day `listed` it has met the attention criteria often enough
 * that one more attention announcement on the next trading day brings a disposition. The lists
 * are published with the day's attention announcements (data-sources §14).
 */
export interface AttentionWarning {
  id: InstrumentId
  /** `YYYY-MM-DD`, the trading day the count runs to. */
  listed: string
  /** 「115年12月9日至115年12月10日連續二次」, as the exchange words it. */
  situation: string
}

/**
 * One exchange's latest 注意累計 list. `date` is the trading day it counts to, `null` when the
 * exchange does not say (TPEx dates only its rows, so an empty list has none): neither exchange
 * takes a date, so this is how a caller tells a new list from yesterday's.
 */
export interface AttentionWarningList {
  date: string | null
  warnings: AttentionWarning[]
  /** Rows that could not be read (ADR 0022): those securities may be on the list. */
  skipped: SkippedRow[]
}

/**
 * One 處置 (disposition): from `from` to `to` (trading days, inclusive) the security trades by
 * periodic call auction and buyers must prepay.
 */
export interface Disposition {
  id: InstrumentId
  /** `YYYY-MM-DD`, the day it was announced; it takes effect the next trading day. */
  announced: string
  from: string
  to: string
  /** 第一次處置、第二次處置、再次處置、人工管制撮合…, as the exchange words it. */
  measure: string
  /** Why: 連續三次、最近十個營業日已有六次…, as the exchange words it. */
  reason: string
  /** Minutes between matches (「約每二分鐘撮合一次」); `null` when the text does not say. */
  matchEveryMinutes: number | null
}
