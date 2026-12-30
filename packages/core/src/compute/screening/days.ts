/**
 * Which day the market is judged on. All that is judged together is judged on one day, the latest
 * that everything it takes is there for: an exchange, or one of its reports, may be a day behind.
 */

/**
 * The latest of `dates` (trading days, newest first) that is `saved`: at most one before the
 * newest, as a report from longer ago says nothing of now.
 */
export const latestSaved = (dates: readonly string[], saved: ReadonlySet<string>) =>
  dates.slice(0, 2).find((date) => saved.has(date))

/** How many of `dates` (newest first) are `saved` without a gap, back from `day`. */
export function unbrokenTo(
  dates: readonly string[],
  saved: ReadonlySet<string>,
  day: string,
): number {
  const at = dates.indexOf(day)
  if (at < 0) return 0
  const back = dates.slice(at)
  const gap = back.findIndex((date) => !saved.has(date))
  return gap < 0 ? back.length : gap
}

/** The day that all have come to, of the latest each has; `null` without any. */
export const sharedDay = (latest: readonly string[]): string | null => latest.toSorted()[0] ?? null

/**
 * The day to judge: `closed`, the last there are closes of, or the day before while the reports a
 * condition takes are only `told` up to that. They come out hours after the closes.
 */
export const judgedDay = (closed: string | null, told: string | null) =>
  closed !== null && told !== null && told < closed ? told : closed
