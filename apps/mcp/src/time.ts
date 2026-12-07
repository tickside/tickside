/**
 * Wall-clock time in a market's own zone with its UTC offset, e.g. `2026-12-07T11:04:43+08:00`,
 * so a reader never has to guess which zone a timestamp is in.
 */
export function isoInZone(ms: number, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'longOffset',
    })
      .formatToParts(new Date(ms))
      .map((part) => [part.type, part.value]),
  )
  const name = parts.timeZoneName ?? 'GMT'
  const offset = name === 'GMT' ? '+00:00' : name.slice(3)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`
}

/** Calendar date (`YYYY-MM-DD`) in a market's zone. */
export function dateInZone(ms: number, timeZone: string): string {
  return isoInZone(ms, timeZone).slice(0, 10)
}
