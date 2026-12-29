import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { isBarInProgress } from '@tickside/core/compute/live-bars'
import type { Line } from '@tickside/core/compute/patterns/outline'
import { ownPatterns, type OwnPattern } from '@tickside/core/compute/patterns/own'
import type { PatternPeriod } from '@tickside/core/compute/patterns/patterns'
import type { Rescales } from '@tickside/core/compute/price-scale'
import { isRescaled } from '@tickside/core/compute/stock-features/history'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketDate, marketOf } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import {
  drawnOf,
  lengthText,
  levelHint,
  matchText,
  stageHint,
  stageText,
  type LaterPrice,
} from '@/features/patterns/pattern-text'
import { useCandles } from '@/queries/candles'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import { useUi } from '@/stores/ui'
import { formatPriceOf } from '@/ui/format'

import { oneOf, STRICTNESSES } from '../screen/screen-choice'
import { shortDate } from './chips/chips-format'

/** A pattern the chart ends in or has just left, as it is told of and drawn. */
export interface ShownPattern {
  id: string
  name: string
  /** 「還差 2.1% 突破 52.3」; empty for one that is completed at no price. */
  stage: string
  stageHint: string
  /** Close to its price, or past it. */
  loud: boolean
  /** 「像 87」 or 「碰過 4 次」, and 「30 天」. */
  likeness: string
  long: string
  /** 「碰過 4 次」 alone: likeness only orders a list, which this is not one of. */
  touches: string
  /** An ex-dividend falls within it, at which its lines step with a price as traded. */
  steps: boolean
  /** Bars it takes, up to the last one gone by. */
  length: number
  /** The first candle of the chart in it. */
  from: number
  /** For the chart, a price for each of its candles; `null` where a line does not run. */
  lines: (number | null)[][]
  level: (number | null)[] | null
  levelHint: string
  /** 「52.3」, the price that completes it; empty where there is none. */
  price: string
}

/** Months would take years of ex-dividends to adjust by. */
const periodOfPatterns = (period: CandlePeriod): PatternPeriod | null =>
  period === 'm' || period === '1m' || period === '30m' ? null : period
const MINUTES: Partial<Record<PatternPeriod, string>> = { '5m': '5', '15m': '15', '60m': '60' }

/**
 * What patterns a security is in on the chart of `period`, whose candles are `shown`. Found as 選股
 * finds them (docs/decisions/0031「單一個股」): on adjusted prices, by the bars that are over, and
 * as strictly as it was last asked to be, so that the two never disagree about a stock.
 */
export function usePatterns(
  id: MaybeRefOrGetter<InstrumentId>,
  chartPeriod: MaybeRefOrGetter<CandlePeriod>,
  shown: MaybeRefOrGetter<readonly Candle[]>,
  quote: MaybeRefOrGetter<Quote | undefined>,
  /** When `shown` were fetched (epoch ms): whether the last was over is told by that, not by now. */
  shownAt: MaybeRefOrGetter<number>,
  /** What the price scale changed by, `undefined` until known (`queries/price-scale.ts`). */
  rescales: MaybeRefOrGetter<Rescales | undefined>,
  /** What the chart multiplies the closes of `shown` by; `null` where it has them as traded. */
  factors: MaybeRefOrGetter<readonly number[] | null> = null,
) {
  const ui = useUi()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 30_000) })
  const period = computed(() => periodOfPatterns(toValue(chartPeriod)))
  const strictness = computed(() => oneOf(STRICTNESSES, ui.state.value.screenStrictness, 'normal'))
  const scale = computed(() => toValue(rescales))
  // Weeks are made of days, as in 選股: so a day going ex falls between two of them.
  const weekly = computed(() => period.value === 'w')
  const days = useCandles(() => [toValue(id)], 'd', weekly)
  const daysIn = computed(() => (days.isPlaceholderData.value ? undefined : days.data.value))
  const basis = computed(() => (weekly.value ? daysIn.value?.[toValue(id)] : toValue(shown)))

  const dateOf = (time: number) => marketDate(venueOf(toValue(id)), new Date(time))
  /** Its price scale changed today, and by how much is only published after the close. */
  const wentEx = computed(() => {
    const live = toValue(quote)
    if (!live || live.time <= 0 || listingVenueOf(toValue(id)) === null || !isRescaled(live))
      return null
    const today = dateOf(live.time)
    return scale.value?.some(({ date }) => date === today) ? null : today
  })
  const forming = computed(() => {
    const last = basis.value?.at(-1)
    if (!last || !period.value) return false
    const own = toValue(id)
    const at = weekly.value ? days.dataUpdatedAt.value : toValue(shownAt)
    if (MINUTES[period.value]) return isBarInProgress(own, period.value, last, new Date(at), true)
    // The closing auction can come in late: a day is not over before its quotes are.
    const { after } = marketOf(own).quotePadding
    return isBarInProgress(own, 'd', last, new Date(at - after * 60_000), true)
  })
  const finished = computed(() => {
    const over = forming.value ? basis.value!.slice(0, -1) : (basis.value ?? [])
    const ex = wentEx.value
    return ex === null ? over : over.filter(({ time }) => dateOf(time * 1000) < ex)
  })

  const own = computed(() =>
    period.value === null || scale.value === undefined
      ? null
      : ownPatterns({
          period: period.value,
          timeZone: marketOf(toValue(id)).timeZone,
          shown: toValue(shown),
          finished: finished.value,
          rescales: scale.value,
          strictness: strictness.value,
        }),
  )
  /**
   * What the price scale has changed by since the last bar gone by: that of a stock ex today, by
   * its dividend. What was found is told on today's scale, as the price beside it is.
   */
  const since = computed(() => {
    const last = own.value?.last.slice(0, 10)
    return (scale.value ?? []).reduce(
      (all, { date, factor }) => (last !== undefined && date > last ? all * factor : all),
      1,
    )
  })
  /** The price in the header, where that is later than the last bar gone by. */
  const later = computed((): LaterPrice | null => {
    const live = toValue(quote)
    const last = own.value?.last
    if (!live || live.price === null || last === undefined || wentEx.value !== null) return null
    if (MINUTES[period.value!]) return forming.value ? { price: live.price, day: '現在' } : null
    const day = dateOf(live.time)
    if (day <= last) return null
    return { price: live.price, day: day === dateOf(now.value.getTime()) ? '今天' : shortDate(day) }
  })
  /** Whose close it goes by, to begin a sentence with. */
  const lastText = computed(() => {
    const last = own.value?.last
    if (last === undefined) return ''
    const minutes = MINUTES[period.value!]
    return minutes
      ? `${shortDate(last.slice(0, 10))} ${last.slice(11)} 的 ${minutes} 分 K `
      : `${shortDate(last)} `
  })

  // Apart from the words, which follow the price: the chart is then not drawn again with each quote.
  const drawings = computed(() =>
    own.value?.found.map(({ match }) => {
      const { candleAt } = own.value!
      const by = toValue(factors)
      const trace = (line: Line) => {
        const prices = own.value!.trace(line)
        // A week that a day of went ex today is itself on today's scale, its days gone by not.
        const mixed = weekly.value
          ? own.value!.candleAt(own.value!.chart.bars.close.length - 1)
          : -1
        const factorAt = (i: number) =>
          i === mixed && by?.[i] === 1 ? since.value : (by?.[i] ?? 1)
        return by ? prices.map((price, i) => price && price * factorAt(i)) : prices
      }
      const { lines, level } = drawnOf(match)
      return {
        from: candleAt(match.from),
        lines: lines.map(trace),
        level: level.length > 0 ? trace(level) : null,
      }
    }),
  )
  const show = ({ pattern, match }: OwnPattern, i: number): ShownPattern => {
    const { chart } = own.value!
    const stage = match.stage && { ...match.stage, price: match.stage.price * since.value }
    const price = stage && formatPriceOf(toValue(id), stage.price)
    const along = stage && price ? stageText(stage, price, period.value!, later.value) : null
    const count = chart.bars.close.length
    return {
      id: pattern.id,
      name: pattern.name,
      stage: along?.text ?? '',
      stageHint: stage && price ? stageHint(stage, price, period.value!, lastText.value) : '',
      loud: along?.loud ?? false,
      likeness: matchText(match),
      touches: match.touches === undefined ? '' : matchText(match),
      steps:
        toValue(factors) === null &&
        (scale.value ?? []).some(({ date }) => date > chart.bars.date[match.from]!),
      long: lengthText(count, match, period.value!),
      length: count - match.from,
      ...drawings.value![i]!,
      levelHint: stage && price ? levelHint(stage, price) : '',
      price: price ?? '',
    }
  }
  const nothingYet = computed(() => period.value !== null && own.value === null)
  /** The days that weeks are made of. */
  const daysMissing = computed(() => weekly.value && daysIn.value === undefined)
  return {
    /** Nearest to its price first; `null` while there is nothing to go by, or never in months. */
    patterns: computed(() => own.value?.found.map(show) ?? null),
    /** This period is looked at for patterns at all. */
    supported: computed(() => period.value !== null),
    /** On its way: told from a security too newly listed to see anything in. */
    waiting: computed(
      () =>
        nothingYet.value &&
        (scale.value === undefined || (daysMissing.value && !days.isError.value)),
    ),
    /** What to look at did not come, though the chart itself did. */
    failed: computed(() => nothingYet.value && daysMissing.value && days.isError.value),
    retry: () => void days.refetch(),
    /** 「12/28 」: what it goes by. */
    lastText,
    chart: computed(() => own.value?.chart ?? null),
  }
}
