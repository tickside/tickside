/**
 * Canonical identity for a tradable instrument, independent of any upstream source.
 *
 * Format: `${venue}:${code}`. Sources each have their own spelling (MIS `tse_2330.tw`,
 * Yahoo `2330.TW`); conversion lives here so no other module parses source-specific ids.
 *
 * Only TWSE/TPEx securities and their two headline indices are modelled so far. Futures and
 * US stocks will add venues (e.g. `fut`, `us`) — extend `Venue` rather than overloading codes.
 */
export type Venue = 'tse' | 'otc'

export type SecurityId = `${Venue}:${string}`

export const TAIEX: SecurityId = 'tse:t00'
export const TPEX_INDEX: SecurityId = 'otc:o00'

const YAHOO_INDEX: ReadonlyMap<SecurityId, string> = new Map([
  [TAIEX, '^TWII'],
  [TPEX_INDEX, '^TWOII'],
])

const CODE_PATTERN = /^[0-9A-Za-z]{2,7}$/

/**
 * Codes are case-sensitive upstream (MIS rejects `00631l`, and index codes are lower-case `t00`),
 * so securities are normalised to upper case and the known indices to their lower-case form.
 */
export function securityId(venue: Venue, code: string): SecurityId {
  if (!CODE_PATTERN.test(code)) throw new Error(`Invalid security code: ${code}`)
  const index: SecurityId = `${venue}:${code.toLowerCase()}`
  return YAHOO_INDEX.has(index) ? index : `${venue}:${code.toUpperCase()}`
}

export function parseSecurityId(id: string): { venue: Venue; code: string } {
  const [venue, code] = id.split(':')
  if ((venue !== 'tse' && venue !== 'otc') || !code || !CODE_PATTERN.test(code)) {
    throw new Error(`Invalid security id: ${id}`)
  }
  return { venue, code }
}

export function isIndex(id: SecurityId): boolean {
  return YAHOO_INDEX.has(id)
}

/** MIS `ex_ch` channel, e.g. `tse_2330.tw`, `tse_t00.tw`. */
export function toMisChannel(id: SecurityId): string {
  const { venue, code } = parseSecurityId(id)
  return `${venue}_${code}.tw`
}

/** Inverse of {@link toMisChannel}; accepts MIS's `ex` + `ch` fields. */
export function fromMisChannel(ex: string, ch: string): SecurityId | null {
  if (ex !== 'tse' && ex !== 'otc') return null
  const code = ch.replace(/\.tw$/i, '')
  return CODE_PATTERN.test(code) ? securityId(ex, code) : null
}

/** Yahoo Taiwan symbol, e.g. `2330.TW`, `6488.TWO`, `^TWII`. */
export function toYahooSymbol(id: SecurityId): string {
  const index = YAHOO_INDEX.get(id)
  if (index) return index
  const { venue, code } = parseSecurityId(id)
  return `${code}.${venue === 'tse' ? 'TW' : 'TWO'}`
}

export function fromYahooSymbol(symbol: string): SecurityId | null {
  for (const [id, yahoo] of YAHOO_INDEX) {
    if (yahoo === symbol) return id
  }
  const match = /^([0-9A-Za-z]+)\.(TW|TWO)$/.exec(symbol)
  if (!match) return null
  const [, code, suffix] = match
  return securityId(suffix === 'TW' ? 'tse' : 'otc', code!)
}
