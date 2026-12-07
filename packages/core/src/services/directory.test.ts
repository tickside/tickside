import { afterEach, describe, expect, it, vi } from 'vitest'

import { STATIC_ENTRIES, type DirectoryEntry } from '../domain/directory'
import { fetchTaiwanDirectory } from './directory'

vi.mock('../data/sources/twse/stock-day-all', () => ({
  fetchTwseDirectory: vi.fn<(signal?: AbortSignal) => Promise<DirectoryEntry[]>>(),
}))
vi.mock('../data/sources/tpex/mainboard-quotes', () => ({
  fetchTpexDirectory: vi.fn<(signal?: AbortSignal) => Promise<DirectoryEntry[]>>(),
}))

const { fetchTwseDirectory } = await import('../data/sources/twse/stock-day-all')
const { fetchTpexDirectory } = await import('../data/sources/tpex/mainboard-quotes')

const tsmc = { id: 'tse:2330', code: '2330', name: '台積電' } as const
const otc = { id: 'otc:6488', code: '6488', name: '環球晶' } as const

afterEach(() => vi.resetAllMocks())

describe('fetchTaiwanDirectory', () => {
  it('names the exchange that failed so callers can cache the partial list briefly', async () => {
    vi.mocked(fetchTwseDirectory).mockResolvedValue([tsmc])
    vi.mocked(fetchTpexDirectory).mockRejectedValue(new Error('tpex down'))
    const result = await fetchTaiwanDirectory()
    expect(result.missing).toEqual(['tpex'])
    expect(result.entries).toEqual([...STATIC_ENTRIES, tsmc])
  })

  it('reports nothing missing when both lists arrive', async () => {
    vi.mocked(fetchTwseDirectory).mockResolvedValue([tsmc])
    vi.mocked(fetchTpexDirectory).mockResolvedValue([otc])
    expect((await fetchTaiwanDirectory()).missing).toEqual([])
  })

  it('throws when both exchanges fail', async () => {
    vi.mocked(fetchTwseDirectory).mockRejectedValue(new Error('twse down'))
    vi.mocked(fetchTpexDirectory).mockRejectedValue(new Error('tpex down'))
    await expect(fetchTaiwanDirectory()).rejects.toThrow('twse down')
  })
})
