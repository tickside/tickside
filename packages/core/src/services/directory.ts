import { fetchTpexDirectory } from '../data/sources/tpex/mainboard-quotes'
import { fetchTwseDirectory } from '../data/sources/twse/stock-day-all'
import { STATIC_ENTRIES, type DirectoryEntry } from '../domain/directory'

export interface TaiwanDirectory {
  entries: DirectoryEntry[]
  /** Exchanges whose list failed this time: callers should cache a partial list only briefly. */
  missing: ('twse' | 'tpex')[]
}

/**
 * Taiwan securities (TWSE + TPEx, ~2,400) after the static indices and futures. One exchange
 * failing still yields the other, named in `missing`; throws only when both fail.
 */
export async function fetchTaiwanDirectory(signal?: AbortSignal): Promise<TaiwanDirectory> {
  const [twse, tpex] = await Promise.all([
    fetchTwseDirectory(signal).then(
      (entries) => ({ ok: true as const, entries }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    fetchTpexDirectory(signal).then(
      (entries) => ({ ok: true as const, entries }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ])
  if (!twse.ok && !tpex.ok) throw twse.error
  return {
    entries: [
      ...STATIC_ENTRIES,
      ...(twse.ok ? twse.entries : []),
      ...(tpex.ok ? tpex.entries : []),
    ],
    missing: [...(twse.ok ? [] : ['twse' as const]), ...(tpex.ok ? [] : ['tpex' as const])],
  }
}
