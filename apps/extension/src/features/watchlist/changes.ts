import {
  findFeatures,
  priceDay,
  type Found,
  type PriceDay,
  type Wanted,
} from '@tickside/core/compute/stock-features/find'
import { holds } from '@tickside/core/compute/stock-features/condition'
import {
  isRescaled,
  type DailyHistory,
  type Series,
  type StockHistory,
} from '@tickside/core/compute/stock-features/history'
import type { CompanionMoves, RelativeReference } from '@tickside/core/compute/relative-move'
import { displayLabel } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import { latestSessionDate, marketDate, type HolidayCalendar } from '@tickside/core/domain/market'
import {
  latestDue,
  previousTaiwanTradingDate,
  publicationStatus,
} from '@tickside/core/domain/publication'
import type { Quote } from '@tickside/core/domain/quote'
import { FOCUS, OWN_MOVES, targetOf, type FeatureTarget } from '@/features/stock-features/shown'
import { featureText, type FeatureText } from '@/features/stock-features/text'

/**
 * The watchlist's 今日焦點 (ADR 0026, 0027): which stocks have a feature today that they did not
 * have before, their own first and what mostly came with the market apart.
 */

const isOwnMove = (feature: string) => OWN_MOVES.some((move) => move.feature === feature)

/** A price feature that is mostly the stock's usual share of its market's and sector's move. */
function followsMarket({ family, side, date }: Found, history: StockHistory): boolean {
  if (family !== 'price' || side === 'none') return false
  const feature = side === 'up' ? 'rising-with-market' : 'falling-with-market'
  return holds({ feature }, history, date) === true
}

export interface ChangeRow extends FeatureText {
  found: Found
  target: FeatureTarget
  /** Of an earlier session than the market's latest: chips come out in the evening. */
  earlier: boolean
  /** Its trading date, when it is not {@link ChangesView.day}'s. */
  date: string | null
}

export interface ChangedStock {
  id: InstrumentId
  name: string
  /** The latest session's, then earlier ones. */
  rows: ChangeRow[]
  /** The user holds it: told first. */
  held: boolean
  /** The rarest of the latest session, or `null` when it had none. */
  brief: Pick<ChangeRow, 'brief' | 'date'> | null
}

export interface ChangesView {
  /** The session the line speaks of, and whether that is today's. */
  day: string
  isToday: boolean
  stocks: ChangedStock[]
  /** Those whose changes of the session are all mostly their market's and sector's. */
  following: ChangedStock[]
  /** How many of `stocks` have something of their market's latest session. */
  changed: number
  /** Something is still being fetched. */
  checking: boolean
  /** What did not arrive or cannot be compared, and whose. */
  gaps: string[]
  /** Whether the group has anything judged by price alone (US, futures, indices). */
  priceOnly: boolean
  /** What is not there yet and need not be: chips not published, securities not traded. */
  notYet: string[]
}

export interface ChangesInput {
  ids: readonly InstrumentId[]
  /** What to look for, most telling first; the watchlist's news unless given. */
  wanted?: readonly Wanted[]
  quotes: Partial<Record<InstrumentId, Quote>>
  histories: Partial<Record<InstrumentId, DailyHistory>>
  priceStates: readonly { ids: readonly InstrumentId[]; pending: boolean; failed: boolean }[]
  chips: readonly {
    id: InstrumentId
    dataset: 'institutional' | 'margin'
    data: Series<'institutional'> | Series<'margin'> | null | undefined
    failed: boolean
  }[]
  /** What Taiwan stocks share with market and sector, those companions' moves now, and how that goes. */
  relatives: Partial<Record<InstrumentId, RelativeReference>>
  companions: CompanionMoves
  relativeStates: readonly { ids: readonly InstrumentId[]; pending: boolean; failed: boolean }[]
  held: ReadonlySet<InstrumentId>
  /** The quotes of exactly these instruments are still on their way. */
  quotesPending: boolean
  /** Whether the instrument's market is trading now. */
  isOpen: (id: InstrumentId) => boolean
  /** Whether it is a security of a Taiwan exchange. */
  isListed: (id: InstrumentId) => boolean
  now: Date
  calendars: Readonly<Record<Venue, HolidayCalendar>>
}

const NAMES_SHOWN = 3
const listed = (names: readonly string[]) =>
  names.length > NAMES_SHOWN
    ? `${names.slice(0, NAMES_SHOWN).join('、')}等 ${names.length} 檔`
    : names.join('、')

/** One stock's chips no older than the session before the latest. */
function chipsOfStock(
  id: InstrumentId,
  chips: ChangesInput['chips'],
  from: string,
): Pick<StockHistory, 'institutional' | 'margin'> {
  return Object.fromEntries(
    chips.flatMap((chip) =>
      chip.id === id && chip.data && chip.data.date.at(-1)! >= from
        ? [[chip.dataset, chip.data]]
        : [],
    ),
  )
}

/** The market the group is about: the line names its day. */
const PRIMARY: readonly Venue[] = ['tse', 'otc', 'fut', 'us']

export function changesView(input: ChangesInput): ChangesView {
  const { wanted = FOCUS } = input
  const { ids, quotes, histories, priceStates, chips, now, calendars } = input
  const nameOf = (id: InstrumentId) => displayLabel(id, quotes[id]?.name).name
  const pricePending = new Set(priceStates.filter((s) => s.pending).flatMap((s) => s.ids))
  const priceFailed = new Set(priceStates.filter((s) => s.failed).flatMap((s) => s.ids))
  const relativePending = new Set(
    input.relativeStates.filter((s) => s.pending).flatMap((s) => s.ids),
  )
  const relativeFailed = new Set(input.relativeStates.filter((s) => s.failed).flatMap((s) => s.ids))
  const sessions = new Map(
    [...new Set(ids.map(venueOf))].map((venue) => [
      venue,
      latestSessionDate(venue, now, calendars[venue]),
    ]),
  )
  const primary = PRIMARY.find((venue) => sessions.has(venue)) ?? 'tse'
  const day = sessions.get(primary) ?? marketDate(primary, now)
  const chipsFrom = previousTaiwanTradingDate(
    latestSessionDate('tse', now, calendars.tse),
    calendars.tse,
  )

  const unquoted: InstrumentId[] = []
  const untraded: InstrumentId[] = []
  const rescaled: InstrumentId[] = []
  const unknown: InstrumentId[] = []
  const comparing: InstrumentId[] = []
  const incomparable: InstrumentId[] = []
  const found: (ChangedStock & { rank: number; follows: boolean })[] = []
  for (const id of ids) {
    const venue = venueOf(id)
    const session = sessions.get(venue)!
    const open = input.isOpen(id)
    const quote = quotes[id]
    const daily = histories[id]
    const shared = input.relatives[id]
    const at = quote && quote.time > 0 ? marketDate(venue, new Date(quote.time)) : null
    const prices: PriceDay | null =
      daily && quote
        ? priceDay(
            daily,
            { quote, day: at },
            {
              listed: input.isListed(id),
              relative: shared && { reference: shared, today: input.companions },
            },
          )
        : null
    // Not traded this session (thin, halted, not opened yet): the last day it did was told then.
    const traded = prices !== null && prices.date >= session
    if (!quote) {
      if (!input.quotesPending) unquoted.push(id)
    } else if (!pricePending.has(id) && !priceFailed.has(id) && !traded) {
      if (prices) untraded.push(id)
      else if (daily && isRescaled(quote)) rescaled.push(id)
      else unknown.push(id)
    }
    // The market or the peers have no move of today yet: seconds after the open, else a gap.
    const missing = traded && prices.uncompared && !relativePending.has(id)
    const waiting = missing && open
    if (missing) (open ? comparing : incomparable).push(id)
    const history: StockHistory = {
      ...(traded && prices.history),
      ...chipsOfStock(id, chips, chipsFrom),
    }
    // Against its own past only: when there is nothing better, and none on its way.
    const alone = traded && !prices.against && !relativePending.has(id) && !waiting
    const news = findFeatures(history, wanted).filter((one) => alone || !isOwnMove(one.id))
    const latest = news.filter(({ date }) => date >= session)
    const rows = [...latest, ...news.filter(({ date }) => date < session)].map(
      (one): ChangeRow => ({
        ...featureText(one, {
          open: open && one.date >= session,
          against: prices?.against,
          isAdjusted: (days) =>
            daily !== undefined &&
            daily.rescales.some(({ date }) => date > (daily.date.at(-days) ?? '')),
        }),
        found: one,
        target: targetOf(one.family),
        earlier: one.date < session,
        date: one.date === day ? null : one.date,
      }),
    )
    if (rows.length > 0) {
      found.push({
        id,
        name: nameOf(id),
        rows,
        brief: latest.length > 0 ? { brief: rows[0]!.brief, date: rows[0]!.date } : null,
        held: input.held.has(id),
        rank: latest[0]?.rank ?? wanted.length,
        follows: latest.length > 0 && latest.every((one) => followsMarket(one, history)),
      })
    }
  }

  const chipsOf = (test: (chip: ChangesInput['chips'][number]) => boolean) => {
    const those = new Set(chips.filter(test).map((chip) => chip.id))
    return ids.filter((id) => those.has(id))
  }
  const overdue = (dataset: 'institutional' | 'margin') =>
    chipsOf(
      (chip) =>
        chip.dataset === dataset &&
        !!chip.data &&
        chip.data.date.at(-1)! < latestDue(dataset, now, calendars.tse),
    )
  const gaps = (
    [
      ['查不到報價', unquoted],
      ['價格的歷史沒讀到', ids.filter((id) => priceFailed.has(id))],
      [
        '大盤或同族群沒讀到，漲跌只和自己比',
        ids.filter((id) => relativeFailed.has(id) || incomparable.includes(id)),
      ],
      ['法人或融資沒讀到', chipsOf((chip) => chip.failed)],
      ['最新一天的法人還沒拿到', overdue('institutional')],
      ['最新一天的融資還沒拿到', overdue('margin')],
      ['除權息或股本變動，等參考價公布才能比對價格', rescaled],
      ['沒有可以比對的價格歷史', unknown],
    ] as const
  ).flatMap(([what, whose]) => (whose.length > 0 ? [`${what}：${listed(whose.map(nameOf))}`] : []))

  // What happened today before what only did yesterday, then the user's own, then the rarest.
  const told = found.toSorted(
    (a, b) =>
      Number(a.brief === null) - Number(b.brief === null) ||
      Number(b.held) - Number(a.held) ||
      a.rank - b.rank,
  )
  const listOf = (follows: boolean): ChangedStock[] =>
    told
      .filter((stock) => stock.follows === follows)
      .map(({ id, name, rows, brief, held }) => ({ id, name, rows, brief, held }))
  const stocks = listOf(false)
  return {
    day,
    isToday: day === marketDate(primary, now),
    stocks,
    following: listOf(true),
    changed: stocks.filter((stock) => stock.brief !== null).length,
    checking:
      pricePending.size > 0 ||
      relativePending.size > 0 ||
      comparing.length > 0 ||
      input.quotesPending ||
      chips.some((chip) => chip.data === undefined && !chip.failed),
    gaps,
    priceOnly: ids.some((id) => !input.isListed(id)),
    notYet: [
      ...pendingChips(chips, now, calendars.tse),
      ...(untraded.length > 0 ? [`還沒有成交：${listed(untraded.map(nameOf))}`] : []),
    ],
  }
}

const DATASET_NAMES = { institutional: '法人', margin: '融資' } as const

function pendingChips(
  chips: ChangesInput['chips'],
  now: Date,
  holidays?: HolidayCalendar,
): string[] {
  const due = (['institutional', 'margin'] as const).flatMap((dataset) => {
    const latest = chips
      .filter((chip) => chip.dataset === dataset && chip.data)
      .map((chip) => chip.data!.date.at(-1)!)
      .toSorted()
      .at(-1)
    const pending = latest && publicationStatus(dataset, latest, now, holidays).pending
    return pending ? [`${DATASET_NAMES[dataset]} ${pending.dueBy} 後`] : []
  })
  return due.length > 0 ? [`今天的${due.join('、')}公布，還沒算進來`] : []
}
