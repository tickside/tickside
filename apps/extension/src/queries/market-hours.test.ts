import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ListingVenue } from '@tickside/core/domain/market-day'
import type { VenueHours } from '@/platform/market-hours-db'

import { renewHours, withSavedHours } from './market-hours'

const disk = vi.hoisted((): { hours: Record<string, VenueHours>; broken: boolean } => ({
  hours: {},
  broken: false,
}))
async function saved(venue: string) {
  if (disk.broken) throw new Error('no database')
  return disk.hours[venue] ?? null
}
vi.mock('@/platform/market-hours-db', () => ({
  marketHoursDb: {
    at: async (venue: string) => (await saved(venue))?.at ?? null,
    load: (venue: string) => saved(venue),
    save: async (venue: string) => {
      await saved(venue)
    },
  },
}))
const source = vi.hoisted(() => ({ down: false }))
vi.mock('@tickside/core/services/market-hours', () => ({
  fetchMarketHours: async ({ venues }: { venues: readonly ListingVenue[] }) => {
    if (source.down) throw new Error('down')
    return { bars: new Map(venues.map((venue) => [`${venue}:1101`, []])), failures: {} }
  },
}))

const hours = (at: number): VenueHours => ({ at, bars: new Map() })
const any = () => true
const renew = (before: Parameters<typeof renewHours>[0], isGood: (at: number) => boolean) =>
  renewHours(before, {
    isGood,
    holidays: new Set(),
    signal: new AbortController().signal,
    onProgress: () => {},
  })

beforeEach(() => {
  disk.hours = {}
  disk.broken = false
  source.down = false
})

describe('withSavedHours', () => {
  it('takes what another page saved since, and what failed here is no news any more', async () => {
    disk.hours = { tse: hours(1), otc: hours(9) }
    const before = { of: { tse: hours(5), otc: hours(5) }, failures: { tse: 'a', otc: 'b' } }
    const now = await withSavedHours(before, any)
    expect([now?.of.tse?.at, now?.of.otc?.at]).toEqual([5, 9])
    expect(now?.failures).toEqual({ tse: 'a' })
  })

  it('goes without what it cannot read, and without what is too old', async () => {
    disk.hours = { tse: hours(1) }
    expect(await withSavedHours(undefined, () => false)).toBeUndefined()
    disk.broken = true
    expect(await withSavedHours(undefined, any)).toBeUndefined()
  })
})

describe('renewHours', () => {
  it('has the bars though they cannot be saved', async () => {
    disk.broken = true
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { of, failures } = await renew(undefined, any)
    expect(Object.keys(of)).toEqual(['tse', 'otc'])
    expect(failures).toEqual({})
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(2))
    warn.mockRestore()
  })

  it('keeps those of before when none come, and throws when there are none', async () => {
    source.down = true
    const before = { of: { tse: hours(5) }, failures: {} }
    const { of, failures } = await renew(before, () => false)
    expect(of).toEqual(before.of)
    expect(Object.keys(failures)).toEqual(['tse', 'otc'])
    await expect(renew(undefined, any)).rejects.toThrow('down')
  })
})
