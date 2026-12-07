import { TickMarkType, type Time } from 'lightweight-charts'

function toDate(time: Time): Date {
  if (typeof time === 'number') return new Date(time * 1000)
  if (typeof time === 'string') return new Date(`${time}T00:00:00Z`)
  return new Date(Date.UTC(time.year, time.month - 1, time.day))
}

/**
 * Axis and crosshair labels in the instrument's market time zone. Bars use UTC timestamps
 * (seconds); lightweight-charts would otherwise label them in UTC.
 */
export function marketTimeFormat(timeZone: string, intraday: boolean) {
  const fmt = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('zh-TW', { timeZone, hourCycle: 'h23', ...options })
  const hm = fmt({ hour: '2-digit', minute: '2-digit' })
  const md = fmt({ month: 'numeric', day: 'numeric' })
  const ym = fmt({ year: 'numeric', month: 'numeric' })
  const y = fmt({ year: 'numeric' })
  const ymd = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' })
  const mdhm = fmt({ month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  return {
    tickMarkFormatter: (time: Time, type: TickMarkType) => {
      const date = toDate(time)
      switch (type) {
        case TickMarkType.Year:
          return y.format(date)
        case TickMarkType.Month:
          return ym.format(date)
        case TickMarkType.DayOfMonth:
          return md.format(date)
        default:
          return hm.format(date)
      }
    },
    timeFormatter: (time: Time) => (intraday ? mdhm : ymd).format(toDate(time)),
  }
}
