import type { CompanionMoves, RelativeReference } from '@tickside/core/compute/relative-move'
import {
  isRescaled,
  priceChanges,
  type ChangeReference,
  type ChipChanges,
  type StockChange,
} from '@tickside/core/compute/stock-changes'
import { displayLabel } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import { latestSessionDate, marketDate, type HolidayCalendar } from '@tickside/core/domain/market'
import {
  latestDue,
  previousTaiwanTradingDate,
  publicationStatus,
} from '@tickside/core/domain/publication'
import type { Quote } from '@tickside/core/domain/quote'
import { formatMagnitude } from '@/ui/format'

/**
 * The watchlist's changes in words (ADR 0026): what happened and against which period, never
 * whether it is good: what happened, compared with what, how unusual.
 */

/** Rarest and most telling first; the closed line has room for one per security. */
const ORDER = [
  'relative',
  '1y',
  '60d',
  'ma60',
  'move',
  'volume',
  'ma20',
  'flow-turn',
  'flow-record',
  'margin-record',
] as const

function rankOf(change: StockChange): number {
  const key =
    change.kind === 'extreme'
      ? change.span
      : change.kind === 'ma-cross'
        ? (`ma${change.days}` as const)
        : change.kind
  return ORDER.indexOf(key)
}

/** Below this a market, or what was to be expected, went nowhere. */
const DRIFT = 0.003
const signed = (ratio: number) =>
  Math.abs(ratio) < 0.00005
    ? '平盤'
    : `${ratio > 0 ? '漲' : '跌'} ${formatMagnitude(Math.abs(ratio))}`

const times = (value: number) => value.toFixed(1)
const lots = (value: number) => `${value.toLocaleString('en-US')} 張`
const GROUPS = { foreign: '外資', trust: '投信' } as const
const TRADES = { buy: '買超', sell: '賣超' } as const

export interface ChangeText {
  /** For the closed line. */
  brief: string
  /** What happened. */
  title: string
  /** Compared with what, and how unusual that makes it; a line break between the two if long. */
  detail: string
}

/** The move the usual ties to market and sector would have given, as one reads it. */
const expectedText = (ratio: number) =>
  Math.abs(ratio) < 0.0005
    ? '大約不漲不跌'
    : `大約會${ratio > 0 ? '漲' : '跌'} ${(Math.abs(ratio) * 100).toFixed(1)}%`

/** How a move differs from the usual one: short of it, the other way, or further. */
function relativeTitle({ ratio, market, peers, expected, excess }: RelativeChange): string {
  const move = signed(ratio)
  if (move === '平盤') return `平盤 平常會${excess > 0 ? '跌' : '漲'}`
  if (ratio * excess < 0) return `只${move}`
  if (ratio * expected <= 0) {
    // Against the market itself, unless this one usually goes against it (an inverse ETF).
    const around = market ?? peers ?? 0
    if (Math.abs(around) >= DRIFT && ratio * around < 0) return `逆勢${move}`
    if (Math.abs(expected) >= DRIFT) return `反而${move}`
  }
  return `${move} 特別${excess > 0 ? '強' : '弱'}`
}
type RelativeChange = Extract<StockChange, { kind: 'relative' }>

/** `open`: the market is trading, so a side of an average or the size of a move is not final. */
export function changeText(change: StockChange, { open }: { open: boolean }): ChangeText {
  switch (change.kind) {
    case 'ma-cross': {
      const line = change.days === 20 ? '月線' : '季線'
      const title = `${open ? '盤中' : ''}${change.side === 'up' ? '站上' : '跌破'}${line}`
      const held = change.days === 20 ? 10 : 20
      return {
        brief: title,
        title,
        detail: `之前至少 ${held} 天都在${line}（${change.days} 日均線）${change.side === 'up' ? '之下' : '之上'}`,
      }
    }
    case 'extreme': {
      const title = `創${change.span === '1y' ? '一年' : ' 60 日'}新${change.side === 'high' ? '高' : '低'}`
      return { brief: title, title, detail: '近 20 天第一次' }
    }
    case 'move': {
      const title = signed(change.ratio)
      return {
        brief: title,
        title,
        detail: `它平常一天漲跌約 ${((Math.abs(change.ratio) / change.times) * 100).toFixed(1)}%，這次是 ${times(change.times)} 倍`,
      }
    }
    case 'relative': {
      const { market, expected, peers } = change
      const title = relativeTitle(change)
      const index = change.index === 'otc:o00' ? '櫃買指數' : '大盤'
      const around = [
        ...(market === null ? [] : [`${index}${signed(market)}`]),
        ...(peers === null ? [] : [`${change.sector}同族群${signed(peers)}`]),
      ].join('，')
      return {
        brief: title,
        title,
        detail: `${around}\n照它平常的反應${expectedText(expected)}，這次差距是平常的 ${times(change.times)} 倍`,
      }
    }
    case 'volume':
      return {
        brief: `量 ${times(change.times)} 倍`,
        title: `成交量${open ? '已經' : ''}是平常的 ${times(change.times)} 倍`,
        detail: '和近 20 天的平均比',
      }
    case 'flow-turn': {
      const title = `${GROUPS[change.group]}轉${TRADES[change.side]}`
      return {
        brief: title,
        title,
        detail: `之前連續${change.side === 'buy' ? '賣超' : '買超'} ${change.after} 天`,
      }
    }
    case 'flow-record': {
      const who = `${GROUPS[change.group]}${TRADES[change.side]}`
      return {
        brief: `${who} 60 日最大`,
        title: `${who} ${lots(change.lots)}`,
        detail: '近 60 天單日買賣超最大的一次',
      }
    }
    default:
      return {
        brief: `融資 5 天大${change.side === 'up' ? '增' : '減'}`,
        title: `融資 5 天${change.side === 'up' ? '增加' : '減少'} ${lots(change.lots)}`,
        detail: '近 60 天增減最大的一次',
      }
  }
}

/** Where on the detail page the change can be looked at. */
export type ChangeTarget = 'candles' | 'institutional' | 'margin'
const targetOf = (change: StockChange): ChangeTarget =>
  change.kind === 'margin-record'
    ? 'margin'
    : change.kind === 'flow-turn' || change.kind === 'flow-record'
      ? 'institutional'
      : 'candles'

export interface ChangeRow extends ChangeText {
  change: StockChange
  target: ChangeTarget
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
  quotes: Partial<Record<InstrumentId, Quote>>
  references: Partial<Record<InstrumentId, ChangeReference>>
  priceStates: readonly { ids: readonly InstrumentId[]; pending: boolean; failed: boolean }[]
  chips: readonly {
    id: InstrumentId
    dataset: 'institutional' | 'margin'
    data: ChipChanges | null | undefined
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

/** The market the group is about: the line names its day. */
const PRIMARY: readonly Venue[] = ['tse', 'otc', 'fut', 'us']

export function changesView(input: ChangesInput): ChangesView {
  const { ids, quotes, references, priceStates, chips, now, calendars } = input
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
    const reference = references[id]
    const shared = input.relatives[id]
    const at = quote && quote.time > 0 ? marketDate(venue, new Date(quote.time)) : null
    const prices =
      reference && quote
        ? priceChanges(reference, quote, at, {
            listed: input.isListed(id),
            relative: shared && { reference: shared, today: input.companions },
          })
        : null
    // Not traded this session (thin, halted, not opened yet): the last day it did was told then.
    const traded = prices !== null && prices.date >= session
    if (!quote) {
      if (!input.quotesPending) unquoted.push(id)
    } else if (!pricePending.has(id) && !priceFailed.has(id) && !traded) {
      if (prices) untraded.push(id)
      else if (reference && isRescaled(quote)) rescaled.push(id)
      else unknown.push(id)
    }
    // The market or the peers have no move of today yet: seconds after the open, else a gap.
    const missing = traded && prices.uncompared === true && !relativePending.has(id)
    const waiting = missing && open
    if (missing) (open ? comparing : incomparable).push(id)
    const rowOf = (change: StockChange, date: string): ChangeRow => ({
      ...changeText(change, { open: open && date >= session }),
      change,
      target: targetOf(change),
      earlier: date < session,
      date: date === day ? null : date,
    })
    const published = chips.flatMap(({ id: of, data }) =>
      of === id && data && data.date >= chipsFrom
        ? data.changes.map((change) => ({ change, date: data.date }))
        : [],
    )
    const latest = [
      ...(traded ? prices.changes : [])
        // Against its own past only: not said while the better comparison is on its way.
        .filter((change) => change.kind !== 'move' || !(relativePending.has(id) || waiting))
        .map((change) => ({ change, date: prices!.date })),
      ...published.filter(({ date }) => date >= session),
    ].toSorted((a, b) => rankOf(a.change) - rankOf(b.change))
    const rows = [...latest, ...published.filter(({ date }) => date < session)].map(
      ({ change, date }) => rowOf(change, date),
    )
    if (rows.length > 0) {
      found.push({
        id,
        name: nameOf(id),
        rows,
        brief: latest.length > 0 ? { brief: rows[0]!.brief, date: rows[0]!.date } : null,
        held: input.held.has(id),
        rank: latest.length > 0 ? rankOf(latest[0]!.change) : ORDER.length,
        follows:
          latest.length > 0 &&
          latest.every(({ change }) => 'follows' in change && change.follows === true),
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
        chip.data.date < latestDue(dataset, now, calendars.tse),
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
      .map((chip) => chip.data!.date)
      .toSorted()
      .at(-1)
    const pending = latest && publicationStatus(dataset, latest, now, holidays).pending
    return pending ? [`${DATASET_NAMES[dataset]} ${pending.dueBy} 後`] : []
  })
  return due.length > 0 ? [`今天的${due.join('、')}公布，還沒算進來`] : []
}
