import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * Made-up service names for work mode's terminal watchlist (`north-api-7f3`, like a pod name): a
 * security keeps the same name everywhere and on every computer, with nothing to set up or store,
 * and whatever else is on the screen. The words are generic plumbing, not market terms, so a name
 * says nothing to someone reading over a shoulder. The hex tail makes ~1.3 million names, so two
 * securities sharing one is rare enough (≈0.02% for a 20-row group) to settle per screen.
 */
const FIRST = [
  'north',
  'south',
  'core',
  'edge',
  'auth',
  'cache',
  'report',
  'batch',
  'sync',
  'billing',
  'search',
  'notify',
  'ledger',
  'gateway',
  'index',
  'media',
  'audit',
  'config',
  'session',
  'metrics',
  'queue',
  'export',
  'import',
  'render',
  'upload',
  'profile',
  'policy',
  'stream',
  'archive',
  'deploy',
  'webhook',
  'catalog',
] as const

const SECOND = [
  'api',
  'svc',
  'job',
  'worker',
  'db',
  'proxy',
  'cron',
  'store',
  'feed',
  'node',
] as const

/**
 * FNV-1a, 32-bit, then MurmurHash3's finaliser: stable across runs and machines, unlike anything
 * seeded. The finaliser spreads codes that differ in one digit (2330, 2331) across all the bits.
 */
function hash(text: string): number {
  let value = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 0x01000193)
  }
  value ^= value >>> 16
  value = Math.imul(value, 0x85ebca6b)
  value ^= value >>> 13
  value = Math.imul(value, 0xc2b2ae35)
  value ^= value >>> 16
  return value >>> 0
}

/** The alias of one security, before any clash with another on the same screen is resolved. */
export function baseAlias(id: InstrumentId): string {
  const h = hash(id)
  const first = FIRST[h % FIRST.length]
  const second = SECOND[Math.floor(h / FIRST.length) % SECOND.length]
  // The top 12 bits, unused by the words above.
  const tail = (h >>> 20).toString(16).padStart(3, '0')
  return `${first}-${second}-${tail}`
}

/**
 * Aliases for the securities on one screen, all different. In the rare case two base aliases
 * clash, they are numbered in the order of their ids (`core-db-1a2`, `core-db-1a2-2`), so the
 * result does not depend on the list's order or sort.
 */
export function aliasesFor(ids: readonly InstrumentId[]): Map<InstrumentId, string> {
  const byBase = new Map<string, InstrumentId[]>()
  for (const id of new Set(ids)) {
    const base = baseAlias(id)
    const group = byBase.get(base)
    if (group) group.push(id)
    else byBase.set(base, [id])
  }
  const result = new Map<InstrumentId, string>()
  for (const [base, group] of byBase) {
    group.sort()
    group.forEach((id, index) => result.set(id, index === 0 ? base : `${base}-${index + 1}`))
  }
  return result
}
