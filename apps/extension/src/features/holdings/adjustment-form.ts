import { replayPosition } from '@tickside/core/compute/positions'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type {
  CashDividendMode,
  PositionAdjustment,
  PositionRecord,
} from '@tickside/core/domain/position'
import { MAX_RETURNED_PER_SHARE, MAX_SPLIT_RATIO } from '@/domain/holdings'

/**
 * The split / capital reduction form's rules (ADR 0020「分割與減資」): what its fields mean, what
 * it saves, and what the adjustment does to the position as recorded, for the preview. The store
 * checks the record again (`checkTrade`); these only say it in the form's words first.
 */

/** A positive number from a field (`4`, `0.85`); `null` when empty or not one. */
export function ratioFrom(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const value = Number(trimmed)
  return Number.isFinite(value) && value > 0 ? value : null
}

/** Cash per old share from its optional field: empty is 0; `null` when not a number ≥ 0. */
export function cashPerShareFrom(text: string): number | null {
  const trimmed = text.trim().replaceAll(',', '')
  if (trimmed === '') return 0
  const value = Number(trimmed)
  return Number.isFinite(value) && value >= 0 ? value : null
}

/** Why the fields do not make an adjustment, in the form's words; `null` when they do. */
export function adjustmentProblem(ratioText: string, cashText: string): string | null {
  if (ratioText.trim() === '') return '還沒有填每 1 股變成幾股。'
  const ratio = ratioFrom(ratioText)
  if (ratio === null) return '每 1 股變成幾股，要是大於 0 的數字。'
  if (ratio > MAX_SPLIT_RATIO)
    return `每 1 股最多變成 ${MAX_SPLIT_RATIO.toLocaleString('en-US')} 股。`
  const cash = cashPerShareFrom(cashText)
  if (cash === null) return '每股退還的現金要是 0 以上的數字。'
  if (cash > MAX_RETURNED_PER_SHARE) return '每股退還的現金太大。'
  if (ratio === 1 && cash === 0) return '股數與現金都沒有變動。'
  return null
}

/** The record the form saves. */
export function adjustmentOf(fields: {
  date: string
  ratio: number
  cashPerShare: number
  note: string
}): PositionAdjustment {
  const note = fields.note.trim()
  return {
    date: fields.date,
    side: 'adjust',
    ratio: fields.ratio,
    ...(fields.cashPerShare > 0 ? { cashPerShare: fields.cashPerShare } : {}),
    ...(note ? { note } : {}),
  }
}

/** 分割 when the shares grow (a split, a lower par value), 減資 when they shrink or cash is returned. */
export const adjustmentName = (adjustment: Pick<PositionAdjustment, 'ratio'>) =>
  adjustment.ratio > 1 ? '分割' : '減資'

/** `4`, `0.85`: the ratio as typed, without float noise. */
export const ratioText = (ratio: number) => String(Number(ratio.toPrecision(10)))

/**
 * What an adjustment does to the position as recorded:
 *
 * - `applied`: the shares held as it takes effect (after that day's dividends, before that day's
 *   trades), and after; the cost before and after (less the cash returned).
 * - `none`: nothing is held then, so it changes nothing (core skips it).
 * - `unknown`: the records before it do not add up (a sell of more than was held).
 */
export type AdjustmentEffect =
  | {
      state: 'applied'
      sharesBefore: number
      sharesAfter: number
      costBefore: number
      costAfter: number
      cashReturned: number
    }
  | { state: 'none' }
  | { state: 'unknown' }

export function adjustmentEffect(
  records: readonly PositionRecord[],
  adjustment: PositionAdjustment,
  options: {
    /** The record being edited: it is the one previewed, not one before it. */
    except?: number
    payouts: readonly DividendPayout[]
    cashDividends: CashDividendMode
  },
): AdjustmentEffect {
  // Everything before its day, and that day's adjustments ahead of it (a new one goes after
  // them; an edited one keeps its place). Trades of that day are in new shares: they come after.
  const { except } = options
  const earlier = records.filter(
    (record, index) =>
      index !== except &&
      (record.date < adjustment.date ||
        (record.date === adjustment.date &&
          record.side === 'adjust' &&
          (except === undefined || index < except))),
  )
  const replay = (list: readonly PositionRecord[]) =>
    replayPosition(list, {
      payouts: options.payouts,
      cashDividends: options.cashDividends,
      // Dividends going ex on its day come before it, as core orders them.
      today: adjustment.date,
    })
  const before = replay(earlier)
  if (before.oversold) return { state: 'unknown' }
  if (before.shares === 0) return { state: 'none' }
  const after = replay([...earlier, adjustment])
  const applied = after.adjustments.at(-1)
  if (!applied) return { state: 'none' }
  return {
    state: 'applied',
    sharesBefore: applied.sharesBefore,
    sharesAfter: applied.sharesAfter,
    costBefore: before.cost,
    costAfter: after.cost,
    cashReturned: applied.cashReturned,
  }
}
