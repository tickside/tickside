/**
 * Which quotes a futures spread compares: the index a contract tracks, and its other month.
 * Only the TAIEX family is mapped: the other TAIFEX index futures (電子期, 金融期, 櫃買期…) track
 * sector indices tickside does not quote under those names.
 */
import { TAIEX, venueOf, type InstrumentId } from './instrument'

/** TAIFEX products that settle on TAIEX: 台指期, 小型台指, 微型台指. */
const ON_TAIEX: ReadonlySet<string> = new Set(['WTX', 'WMT', 'WTM'])

/** `fut:WTX&` → `WTX`; `null` for anything that is not a rolling near / next contract. */
function productOf(id: InstrumentId): string | null {
  if (venueOf(id) !== 'fut') return null
  const match = /^fut:([A-Z]+)[&@]$/.exec(id)
  return match ? match[1]! : null
}

/** The index a futures contract tracks, when that index is quoted here. */
export function spotIndexOf(id: InstrumentId): InstrumentId | null {
  const product = productOf(id)
  return product !== null && ON_TAIEX.has(product) ? TAIEX : null
}

/** The product's near (近一) and next (近二) month contracts. */
export function monthPairOf(id: InstrumentId): { near: InstrumentId; next: InstrumentId } | null {
  const product = productOf(id)
  return product === null
    ? null
    : { near: `fut:${product}&` as InstrumentId, next: `fut:${product}@` as InstrumentId }
}

/** The other quotes {@link spotIndexOf} and {@link monthPairOf} compare `id` with. */
export function spreadPeersOf(id: InstrumentId): InstrumentId[] {
  const pair = monthPairOf(id)
  const peers = [spotIndexOf(id), pair?.near ?? null, pair?.next ?? null]
  return peers.filter((peer): peer is InstrumentId => peer !== null && peer !== id)
}
