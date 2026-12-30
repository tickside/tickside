/** Calendar dates as `YYYY-MM-DD`, of no time zone: which one it is somewhere is `market.ts`'s. */

const DAY_MS = 86_400_000
const startOf = (date: string) => Date.parse(`${date}T00:00:00Z`)

export const shiftDate = (date: string, days: number) =>
  new Date(startOf(date) + days * DAY_MS).toISOString().slice(0, 10)

/** Calendar days from one to the other, negative when `to` is the earlier. */
export const daysBetween = (from: string, to: string) => (startOf(to) - startOf(from)) / DAY_MS

/** 0 for a Sunday to 6 for a Saturday. */
export const weekdayOf = (date: string) => new Date(startOf(date)).getUTCDay()

export const isWeekend = (date: string) => weekdayOf(date) % 6 === 0

/** The Monday of its week, which ends on Sunday. */
export const mondayOf = (date: string) => shiftDate(date, -((weekdayOf(date) + 6) % 7))
