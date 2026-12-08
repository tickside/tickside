/**
 * Canonical identity for anything we quote, independent of any upstream source.
 *
 * Format: `${venue}:${code}`. Each source spells ids its own way (MIS `tse_2330.tw`, Yahoo
 * `2330.TW` / `WTX&` / `AAPL`); conversion lives here so no other module parses source ids.
 * Design: docs/decisions/0006-multi-market-from-m1.md.
 */
export type Venue = 'tse' | 'otc' | 'fut' | 'us'

export type InstrumentId = `${Venue}:${string}`

export const TAIEX: InstrumentId = 'tse:t00'
export const TPEX_INDEX: InstrumentId = 'otc:o00'
/** TAIEX futures, rolling near-month contract. `@` would be the next month. */
export const TX_NEAR: InstrumentId = 'fut:WTX&'
export const NASDAQ: InstrumentId = 'us:^IXIC'
export const SP500: InstrumentId = 'us:^GSPC'
export const SOX: InstrumentId = 'us:^SOX'

const TW_INDEX_YAHOO: ReadonlyMap<InstrumentId, string> = new Map([
  [TAIEX, '^TWII'],
  [TPEX_INDEX, '^TWOII'],
])

/**
 * Codes are case-sensitive upstream: MIS rejects `00631l`, TW index codes are lower-case `t00`,
 * Yahoo futures carry a month suffix (`&` near, `@` next, or `U6`-style contract months).
 */
const CODE_PATTERN: Record<Venue, RegExp> = {
  tse: /^[0-9A-Za-z]{2,7}$/,
  otc: /^[0-9A-Za-z]{2,7}$/,
  fut: /^[A-Z0-9]{2,8}[&@]?$/,
  us: /^\^?[A-Z][A-Z0-9.-]{0,9}$/,
}

function isVenue(value: string): value is Venue {
  return Object.hasOwn(CODE_PATTERN, value)
}

function normalizeCode(venue: Venue, code: string): string {
  if (venue === 'tse' || venue === 'otc') {
    const index: InstrumentId = `${venue}:${code.toLowerCase()}`
    if (TW_INDEX_YAHOO.has(index)) return code.toLowerCase()
  }
  return code.toUpperCase()
}

export function instrumentId(venue: Venue, code: string): InstrumentId {
  const normalized = normalizeCode(venue, code.trim())
  if (!CODE_PATTERN[venue].test(normalized)) {
    throw new Error(`Invalid ${venue} code: ${code}`)
  }
  return `${venue}:${normalized}`
}

export function parseInstrumentId(id: string): { venue: Venue; code: string } {
  const separator = id.indexOf(':')
  const venue = id.slice(0, separator)
  const code = id.slice(separator + 1)
  if (separator < 0 || !isVenue(venue) || !CODE_PATTERN[venue].test(code)) {
    throw new Error(`Invalid instrument id: ${id}`)
  }
  return { venue, code }
}

export function isInstrumentId(value: string): value is InstrumentId {
  const separator = value.indexOf(':')
  const venue = value.slice(0, separator)
  return separator > 0 && isVenue(venue) && CODE_PATTERN[venue].test(value.slice(separator + 1))
}

export function venueOf(id: InstrumentId): Venue {
  return parseInstrumentId(id).venue
}

export function isIndex(id: InstrumentId): boolean {
  return TW_INDEX_YAHOO.has(id) || (venueOf(id) === 'us' && id.includes('^'))
}

/** MIS `ex_ch` channel, e.g. `tse_2330.tw`, `tse_t00.tw`. Only TWSE/TPEx instruments exist on MIS. */
export function toMisChannel(id: InstrumentId): string {
  const { venue, code } = parseInstrumentId(id)
  if (venue !== 'tse' && venue !== 'otc') throw new Error(`Not a MIS instrument: ${id}`)
  return `${venue}_${code}.tw`
}

/** Inverse of {@link toMisChannel}; accepts MIS's `ex` + `ch` fields. */
export function fromMisChannel(ex: string, ch: string): InstrumentId | null {
  if (ex !== 'tse' && ex !== 'otc') return null
  try {
    return instrumentId(ex, ch.replace(/\.tw$/i, ''))
  } catch {
    return null
  }
}

/** Yahoo Taiwan symbol, e.g. `2330.TW`, `6488.TWO`, `^TWII`, `WTX&`, `AAPL`. */
export function toYahooSymbol(id: InstrumentId): string {
  const twIndex = TW_INDEX_YAHOO.get(id)
  if (twIndex) return twIndex
  const { venue, code } = parseInstrumentId(id)
  if (venue === 'tse') return `${code}.TW`
  if (venue === 'otc') return `${code}.TWO`
  return code
}

/**
 * Taiwan-listed ETFs: TWSE / TPEx codes starting with `00` (the rule the tick table uses,
 * `domain/tick.ts`). Bond ETFs such as 00679B trade on TPEx and are included.
 */
export function isEtf(id: InstrumentId): boolean {
  const { venue, code } = parseInstrumentId(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id) && code.startsWith('00')
}

/**
 * Nasdaq's symbol for a US security (`api.nasdaq.com`): Yahoo's class separator `-` is a dot
 * there (`BRK-B` → `BRK.B`). `null` for indices and anything not US, which Nasdaq does not quote.
 */
export function toNasdaqSymbol(id: InstrumentId): string | null {
  if (venueOf(id) !== 'us' || isIndex(id)) return null
  return parseInstrumentId(id).code.replaceAll('-', '.')
}

/** Taiwan securities from a Yahoo symbol (`2330.TW`, `6488.TWO`); `null` for anything else. */
export function fromYahooTwSymbol(symbol: string): InstrumentId | null {
  const match = /^([0-9A-Za-z]+)\.(TW|TWO)$/.exec(symbol)
  if (!match) return null
  try {
    return instrumentId(match[2] === 'TW' ? 'tse' : 'otc', match[1]!)
  } catch {
    return null
  }
}

/**
 * Yahoo symbols are ambiguous on their own (`WTX&` vs a US ticker), so responses are mapped back
 * through the ids that were requested rather than parsed.
 */
export function yahooLookup(ids: readonly InstrumentId[]): Map<string, InstrumentId> {
  return new Map(ids.map((id) => [toYahooSymbol(id), id]))
}
