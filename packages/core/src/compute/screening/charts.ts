import type { Candle } from '../../domain/candle'
import type { InstrumentId } from '../../domain/instrument'
import type { ListingVenue, PriceAdjustment } from '../../domain/market-day'
import { isBarInProgress } from '../live-bars'
import { hourlyReader } from '../patterns/bars'
import { chartOf, type Chart } from '../patterns/patterns'
import { chartsOn } from '../patterns/search'
import { byId, codeOf, type Stocks } from './judge'

/** What shapes are looked for in, by stock; those not to be compared left out. */
export type Charts = ReadonlyMap<InstrumentId, Chart>

/** Of days or weeks, up to `day`. */
export const dailyCharts = (
  venue: ListingVenue,
  stocks: Stocks,
  day: string,
  period: 'd' | 'w',
): Charts => new Map(byId(venue, chartsOn(stocks, day, period)))

/** Of an exchange's hourly bars, by the hours that are over, as a stock's own page goes by. */
export function hourlyCharts(
  { bars: all, at }: { bars: ReadonlyMap<InstrumentId, readonly Candle[]>; at: number },
  {
    day,
    adjustments,
    exDates,
  }: {
    /** The last day there are closes of. */
    day: string
    adjustments: readonly PriceAdjustment[]
    /** Days announced on which a price goes ex. */
    exDates: ReadonlyMap<string, readonly string[]>
  },
): Charts {
  const asked = new Date(at)
  const over = (id: InstrumentId, candles: readonly Candle[]) => {
    const end = candles.at(-1)
    return end && isBarInProgress(id, '60m', end, asked, true) ? candles.slice(0, -1) : candles
  }
  const read = hourlyReader()
  const events = Map.groupBy(adjustments, ({ code }) => code)
  const known = [...all].flatMap(([id, candles]) => {
    const bars = read(over(id, candles), events.get(codeOf(id)) ?? [])
    return bars ? [{ id, bars, last: bars.date.at(-1)!.slice(0, 10) }] : []
  })
  // The latest day that most have traded on: minutes after the open only a few have.
  const days = known.map((one) => one.last).toSorted()
  const last = days[days.length >> 1] ?? ''
  return new Map(
    known
      // One that has not traded today would be compared by where it ended days ago; and what a
      // price going ex today is worth against yesterday's is only published after the close.
      .filter((one) => one.last >= last)
      .filter((one) => !exDates.get(one.id)?.some((on) => on > day && on <= one.last))
      .map(({ id, bars }) => [id, chartOf(bars)]),
  )
}
