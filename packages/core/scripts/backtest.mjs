// Looks at what prices did after each feature began to hold, over the whole market (ADR 0027
// 「信號的門檻」). Results are recorded in docs/research/feature-backtest.md.
//
//   pnpm backtest           # fetches what is missing (about 3 minutes), then about 30 seconds
//
// The data is kept in .output/backtest/; delete the folder to fetch it again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { resolve } from 'node:path'

// Core's sources import each other without extensions, as its bundlers read them.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (error) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context)
      throw error
    }
  },
})
const core = (path) => import(`../src/${path}.ts`)
const [twse, tpex, chart, chips, { isCommonStockCode }, { listingVenueOf }] = await Promise.all([
  core('data/sources/twse/market-day'),
  core('data/sources/tpex/market-day'),
  core('data/sources/yahoo/chart'),
  core('data/sources/yahoo/chips'),
  core('domain/market-day'),
  core('services/stock-changes'),
])
const { latestMarketDay } = await core('services/market-days')
const { adjusted, institutionalSeries } = await core('compute/stock-features/history')
const { backtest, isSignal } = await core('compute/stock-features/backtest')
const { FEATURES } = await core('compute/stock-features/features')
const { datasetsOf } = await core('compute/stock-features/condition')

const DIR = resolve(import.meta.dirname, '../../../.output/backtest')
mkdirSync(DIR, { recursive: true })
async function kept(name, fetch) {
  const path = `${DIR}/${name}.json`
  if (!existsSync(path)) {
    console.log(`fetching ${name}…`)
    writeFileSync(path, JSON.stringify(await fetch()))
  }
  return JSON.parse(readFileSync(path, 'utf8'))
}
const shift = (date, days) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
const taipei = (seconds) => new Date(seconds * 1000 + 8 * 3_600_000).toISOString().slice(0, 10)

/** Common stocks listed on the latest day, the most traded first. */
const ids = await kept('ids', async () => {
  const day = latestMarketDay(new Date())
  const both = await Promise.all([twse.fetchTwseMarketDay(day), tpex.fetchTpexMarketDay(day)])
  return both
    .flatMap((d) =>
      d.codes.map((code, i) => ({ id: `${d.venue}:${code}`, code, by: d.turnover[i] })),
    )
    .filter(({ code }) => isCommonStockCode(code))
    .toSorted((a, b) => (b.by || 0) - (a.by || 0))
    .map(({ id }) => id)
})
const bars = await kept('bars', async () => {
  const all = {}
  for (let i = 0; i < ids.length; i += 250) {
    Object.assign(all, await chart.fetchYahooCandles(ids.slice(i, i + 250), 'd'))
  }
  return all
})
/** An exchange's price adjustments of the last year and a half. */
const adjustmentsFrom = async (fetch) => {
  const found = []
  // Half a year at a time: the exchanges time out on more.
  for (let to = taipei(Date.now() / 1000), n = 0; n < 3; n++, to = shift(to, -180)) {
    found.push(...(await fetch({ from: shift(to, -179), to })))
  }
  return found
}
const events = await kept('events', async () => {
  const [tse, otc] = await Promise.all([
    adjustmentsFrom(twse.fetchTwseAdjustments),
    adjustmentsFrom(tpex.fetchTpexAdjustments),
  ])
  return { tse, otc }
})
/** One request a stock, so only the most traded; by today's trading, which favours past winners. */
const FLOW_STOCKS = 200
const flows = await kept('flows', async () => {
  const top = ids.slice(0, FLOW_STOCKS)
  const days = await Promise.all(top.map((id) => chips.fetchYahooInstitutionalHistory(id, 210)))
  return Object.fromEntries(top.map((id, i) => [id, institutionalSeries(days[i])]))
})

const eventsOf = Map.groupBy(
  Object.entries(events).flatMap(([venue, list]) => list.map((e) => ({ ...e, venue }))),
  (event) => `${event.venue}:${event.code}`,
)
const histories = ids.flatMap((id) => {
  const own = bars[id] ?? []
  if (own.length === 0 || !listingVenueOf(id)) return []
  const column = (key) => own.map((bar) => bar[key])
  const prices = adjusted(
    {
      date: own.map((bar) => taipei(bar.time)),
      open: column('open'),
      high: column('high'),
      low: column('low'),
      close: column('close'),
      volume: column('volume'),
    },
    (eventsOf.get(id) ?? [])
      .map(({ date, before, reference }) => ({ date, factor: reference / before }))
      .toSorted((a, b) => a.date.localeCompare(b.date)),
  )
  return [{ id, prices, institutional: flows[id] ?? null }]
})

const HORIZONS = [5, 10, 20]
const daysOf = (list, dataset, warmUp) =>
  [...new Set(list.flatMap((history) => history[dataset]?.date ?? []))]
    .toSorted((a, b) => a.localeCompare(b))
    .slice(warmUp, -(HORIZONS.at(-1) + 2))
const percent = (ratio) => `${(ratio * 100).toFixed(2)}%`
function report(title, list, days, conditions) {
  console.log(
    `\n${title}: ${list.length} stocks, ${days[0]} to ${days.at(-1)} (${days.length} days)`,
  )
  for (const [name, condition] of conditions) {
    const cells = backtest(list, days, condition, HORIZONS).map(
      (r) =>
        `${percent(r.excess)} (${r.halves.map(percent).join(', ')}) t ${r.t.toFixed(1)}${isSignal(r) ? ' SIGNAL' : ''}`,
    )
    console.log(`${name} | ${cells.join(' | ')}`)
  }
}
const reading = (wanted) =>
  [...FEATURES.keys()]
    .filter((id) => [...datasetsOf({ feature: id })].every((dataset) => dataset === wanted))
    .map((id) => [id, { feature: id }])
// Every third stock: as good a sample of the market, in a third of the time.
const sample = histories.filter((_, i) => i % 3 === 0)
report('prices', sample, daysOf(sample, 'prices', 80), reading('prices'))
const traded = histories.filter((history) => history.institutional)
const both = (side) => ({
  all: [{ feature: `foreign-${side}-run` }, { feature: `trust-${side}-run` }],
})
report('institutional', traded, daysOf(traded, 'institutional', 62), [
  ...reading('institutional'),
  ['foreign and trust buying', both('buy')],
  ['foreign and trust selling', both('sell')],
])
