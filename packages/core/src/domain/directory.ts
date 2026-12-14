import {
  isIndex,
  NASDAQ,
  parseInstrumentId,
  SOX,
  SP500,
  TAIEX,
  TPEX_INDEX,
  venueOf,
  type InstrumentId,
} from './instrument'

/** A searchable instrument: what the user types to find it and how it is labelled. */
export interface DirectoryEntry {
  id: InstrumentId
  /** Display code, e.g. `2330`, `WTX&`, `AAPL`. */
  code: string
  name: string
}

/**
 * Instruments no list endpoint returns: headline indices and the TAIFEX continuous contracts
 * (Yahoo's futures catalogue, verified 2026-12-04). `&` = near month, `@` = next month.
 */
const FUTURES: readonly [code: string, name: string][] = [
  ['WTX', '台指期'],
  ['WMT', '小型台指'],
  ['WTM', '微型台指'],
  ['WTE', '電子期'],
  ['WTF', '金融期'],
  ['WXI', '非金電'],
  ['WGT', '櫃買期'],
]

export const STATIC_ENTRIES: readonly DirectoryEntry[] = [
  { id: TAIEX, code: 't00', name: '加權指數' },
  { id: TPEX_INDEX, code: 'o00', name: '櫃買指數' },
  ...FUTURES.flatMap(([code, name]): DirectoryEntry[] => [
    { id: `fut:${code}&`, code: `${code}&`, name: `${name}近一` },
    { id: `fut:${code}@`, code: `${code}@`, name: `${name}近二` },
  ]),
  { id: SP500, code: '^GSPC', name: 'S&P 500' },
  { id: NASDAQ, code: '^IXIC', name: '那斯達克' },
  { id: 'us:^DJI', code: '^DJI', name: '道瓊工業' },
  { id: SOX, code: '^SOX', name: '費城半導體' },
]

const FUTURES_NAME: ReadonlyMap<string, string> = new Map(FUTURES)

/**
 * How a row names an instrument: a readable name plus a short secondary code. Futures show the
 * product and the contract (`台指期` / `近月`) rather than Yahoo's `WTX&`; indices drop the
 * source-specific code.
 */
export function displayLabel(
  id: InstrumentId,
  sourceName?: string,
): { name: string; code: string } {
  const { venue, code } = parseInstrumentId(id)
  if (venue === 'fut') {
    const product = FUTURES_NAME.get(code.replace(/[&@]$/, ''))
    const contract = code.endsWith('&') ? '近月' : code.endsWith('@') ? '次月' : code
    return { name: product ?? sourceName ?? code, code: contract }
  }
  if (isIndex(id)) {
    const entry = STATIC_ENTRIES.find((e) => e.id === id)
    return { name: entry?.name ?? sourceName ?? code, code: '指數' }
  }
  return { name: sourceName ?? code, code }
}

const TILE_LABELS: ReadonlyMap<InstrumentId, string> = new Map([
  [TAIEX, '加權'],
  [TPEX_INDEX, '櫃買'],
  [SP500, '標普'],
  [NASDAQ, '那指'],
  ['us:^DJI', '道瓊'],
  [SOX, '費半'],
])

/**
 * The shortest name that still reads unambiguously, for narrow tiles: `加權`, `台指期`, `台積電`,
 * `NVDA`.
 */
export function tileLabel(id: InstrumentId, sourceName?: string): string {
  const fixed = TILE_LABELS.get(id)
  if (fixed) return fixed
  const { name, code } = displayLabel(id, sourceName)
  // US company names run long ("NVIDIA Corporation"); the ticker is what people say.
  if (venueOf(id) === 'us') return code
  return venueOf(id) === 'fut' && code === '次月' ? `${name}次月` : name
}

/** Extra keywords for entries whose names users rarely type verbatim. */
const ALIASES: ReadonlyMap<InstrumentId, string> = new Map([
  [TAIEX, '大盤 加權 TAIEX'],
  [TPEX_INDEX, '大盤 櫃買 OTC'],
  ['fut:WTX&', '台指 TX 期貨'],
  ['fut:WMT&', '小台 MTX'],
  ['fut:WTM&', '微台'],
  [NASDAQ, 'NASDAQ 那指'],
  [SP500, '標普 SPX'],
  ['us:^DJI', '道瓊 DOW'],
  [SOX, '費半 SOX'],
])

/** Full-width to half-width (NFKC), trimmed, upper-cased: `２３３０` and `aapl` both match. */
export function normalizeQuery(query: string): string {
  return query.normalize('NFKC').trim().toUpperCase()
}

/** Code-point order, so `WTX&` (near month) sorts before `WTX@` (next month). */
const compareCodes = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const stripLeadingZeros = (code: string) => code.replace(/^0+(?=.)/, '')

/**
 * Ranks entries for a query: exact code, code prefix, exact name, name prefix, then name/alias
 * substring. Within a rank, Taiwan stocks before other venues, then shorter codes (common stocks before warrants).
 */
export function searchDirectory(
  entries: readonly DirectoryEntry[],
  query: string,
  limit = 20,
): DirectoryEntry[] {
  const q = normalizeQuery(query)
  if (!q) return []
  const qNoZeros = stripLeadingZeros(q)

  // 0 exact code · 1 code prefix · 2 exact name · 3 name prefix · 4 name/alias substring
  const rank = (entry: DirectoryEntry): number => {
    const code = entry.code.toUpperCase()
    if (code === q || stripLeadingZeros(code) === qNoZeros) return 0
    if (code.startsWith(q)) return 1
    const name = entry.name.toUpperCase()
    if (name === q) return 2
    if (name.startsWith(q)) return 3
    return `${name} ${ALIASES.get(entry.id) ?? ''}`.toUpperCase().includes(q) ? 4 : -1
  }
  const venueOrder = (entry: DirectoryEntry) =>
    venueOf(entry.id) === 'tse' ? 0 : venueOf(entry.id) === 'otc' ? 1 : 2

  return entries
    .flatMap((entry) => {
      const r = rank(entry)
      return r < 0 ? [] : [{ entry, r }]
    })
    .toSorted(
      (a, b) =>
        a.r - b.r ||
        venueOrder(a.entry) - venueOrder(b.entry) ||
        a.entry.code.length - b.entry.code.length ||
        compareCodes(a.entry.code, b.entry.code),
    )
    .slice(0, limit)
    .map(({ entry }) => entry)
}

/** Whether a query could name a US ticker, i.e. is worth a remote lookup. */
export function looksLikeTicker(query: string): boolean {
  return /^\^?[A-Z][A-Z0-9.-]{0,9}$/.test(normalizeQuery(query))
}

/** Local matches first (instant), then remote US results that are not already listed. */
export function mergeSearchResults(
  local: readonly DirectoryEntry[],
  remote: readonly DirectoryEntry[],
  query: string,
  limit = 20,
): DirectoryEntry[] {
  const localMatches = searchDirectory(local, query, limit)
  const seen = new Set(localMatches.map((entry) => entry.id))
  return [...localMatches, ...remote.filter((entry) => !seen.has(entry.id))].slice(0, limit)
}

/** What a pasted list of codes resolved to: matches in paste order (deduplicated), and the rest. */
export interface CodeListMatch {
  entries: DirectoryEntry[]
  /** Tokens that named nothing in `entries`, as typed (deduplicated). */
  unknown: string[]
}

/**
 * Resolves a pasted list ("2330 2317、0050", one per line, `2330.TW`, `2330 台積電`) against the
 * directory. A token matches only exactly: a code (leading zeros optional, as in search, and
 * Yahoo's `.TW`/`.TWO` suffix dropped) or a whole name. Never a prefix or substring, so a typo
 * shows up as unknown instead of silently adding some other instrument.
 */
export function resolveCodeList(entries: readonly DirectoryEntry[], text: string): CodeListMatch {
  const byCode = new Map<string, DirectoryEntry>()
  const byName = new Map<string, DirectoryEntry>()
  for (const entry of entries) {
    const code = entry.code.toUpperCase()
    if (!byCode.has(code)) byCode.set(code, entry)
    const name = normalizeQuery(entry.name)
    if (!byName.has(name)) byName.set(name, entry)
  }
  // Second pass, so a real code always wins over another entry's code without its zeros.
  for (const entry of entries) {
    const bare = stripLeadingZeros(entry.code.toUpperCase())
    if (!byCode.has(bare)) byCode.set(bare, entry)
  }
  const found = new Map<InstrumentId, DirectoryEntry>()
  const unknown = new Set<string>()
  for (const raw of text.normalize('NFKC').split(/[\s,;、，；]+/)) {
    const token = normalizeQuery(raw)
    if (!token) continue
    const code = token.replace(/\.TWO?$/, '')
    const entry = byCode.get(code) ?? byName.get(token)
    if (entry) found.set(entry.id, entry)
    else unknown.add(raw.normalize('NFKC').trim())
  }
  return { entries: [...found.values()], unknown: [...unknown] }
}
