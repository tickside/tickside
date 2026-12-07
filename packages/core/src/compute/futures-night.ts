import type { Candle, CandlePeriod } from '../domain/candle'
import { isInstrumentId, venueOf, type InstrumentId } from '../domain/instrument'
import { zonedClock, type HolidayCalendar } from '../domain/market'

const DAY_S = 86_400
/** Night session: 15:00 to 05:00 the next morning, Taipei time. */
const NIGHT_START = 15 * 60
const NIGHT_END = 5 * 60

const isTradingDay = (date: string, holidays: HolidayCalendar) => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return weekday >= 1 && weekday <= 5 && !holidays.has(date)
}

/**
 * Yahoo stamps TAIEX-futures night bars with the calendar day before the trading day they belong
 * to (verified 2026-12-04: Friday's 15:01 bar came back as Sunday 12/6 15:01). After Monday to
 * Thursday that is the real date; after a Friday or before a holiday it is a weekend day or a
 * holiday, on which no night session can have started. Such bars move back to the previous
 * trading day, keeping their clock time.
 */
export function realignNightBars(bars: readonly Candle[], holidays: HolidayCalendar): Candle[] {
  return bars.map((bar) => {
    const { minutes, date } = zonedClock(new Date(bar.time * 1000), 'Asia/Taipei')
    const night = minutes >= NIGHT_START || minutes < NIGHT_END
    if (!night) return bar
    // The date the night session started: after midnight, the day before.
    let start = minutes < NIGHT_END ? shiftDate(date, -1) : date
    let shift = 0
    while (!isTradingDay(start, holidays) && shift < 10) {
      start = shiftDate(start, -1)
      shift += 1
    }
    return shift === 0 ? bar : { ...bar, time: bar.time - shift * DAY_S }
  })
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** {@link realignNightBars} over a multi-instrument result: futures minute series only. */
export function realignFuturesNights(
  data: Partial<Record<InstrumentId, Candle[]>>,
  period: CandlePeriod,
  holidays: HolidayCalendar,
): Partial<Record<InstrumentId, Candle[]>> {
  if (!period.endsWith('m') || period === 'm') return data
  const result = { ...data }
  for (const [id, bars] of Object.entries(data)) {
    if (bars && isInstrumentId(id) && venueOf(id) === 'fut') {
      result[id] = realignNightBars(bars, holidays)
    }
  }
  return result
}
