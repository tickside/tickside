import { fetchTpexDirectory } from '../data/sources/tpex/mainboard-quotes'
import { fetchTwseDirectory } from '../data/sources/twse/stock-day-all'
import { STATIC_ENTRIES, type DirectoryEntry } from '../domain/directory'

/**
 * Taiwan securities (TWSE + TPEx, ~2,400) after the static indices and futures. One exchange
 * failing still yields the other; throws only when both fail.
 */
export async function fetchTaiwanDirectory(signal?: AbortSignal): Promise<DirectoryEntry[]> {
  const [twse, tpex] = await Promise.allSettled([
    fetchTwseDirectory(signal),
    fetchTpexDirectory(signal),
  ])
  if (twse.status === 'rejected' && tpex.status === 'rejected') throw twse.reason
  return [
    ...STATIC_ENTRIES,
    ...(twse.status === 'fulfilled' ? twse.value : []),
    ...(tpex.status === 'fulfilled' ? tpex.value : []),
  ]
}
