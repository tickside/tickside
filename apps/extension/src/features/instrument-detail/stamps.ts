import { taipeiDate } from '@tickside/core/domain/market'
import type { OddLotAfterHours } from '@tickside/core/domain/odd-lot'
import type { AuctionPlan } from '@/queries/odd-lot'

const dayFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})
const clockFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const fullFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** `12/8` in Taipei. */
export const dayLabel = (time: number) => dayFormat.format(time)

/**
 * When a Taipei-market figure was last updated: `13:24` today, `12/7 13:30` on an earlier day, so
 * yesterday's figure is never read as today's. `null` without a time.
 */
export function stampLabel(time: number, now: Date): string | null {
  if (!(time > 0)) return null
  const clock = clockFormat.format(time)
  return taipeiDate(new Date(time)) === taipeiDate(now) ? clock : `${dayLabel(time)} ${clock}`
}

/** `12/8 13:30:45`, for hover text. */
export const fullStamp = (time: number) => fullFormat.format(time)

/**
 * The 盤後零股 heading's note: which day's auction is on screen (always with its date: it is
 * post-close data) and, when that is not today's, when today's comes.
 */
export function auctionNote(
  plan: AuctionPlan,
  auction: OddLotAfterHours | null,
): { label: string; pending: string | null } {
  const today = auction !== null && taipeiDate(new Date(auction.time)) === plan.today
  const label = auction ? `${dayLabel(auction.time)} ${clockFormat.format(auction.time)} 撮合` : ''
  if (today || !plan.tradingDay) return { label, pending: null }
  if (!plan.due) return { label, pending: '今日 14:30 後更新' }
  return { label, pending: plan.waiting ? '今日結果尚未公布，每分鐘重查' : null }
}
