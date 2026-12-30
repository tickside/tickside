import type { DBSchema } from 'idb'

import type { Candle } from '@tickside/core/domain/candle'
import { instrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { ListingVenue } from '@tickside/core/domain/market-day'

import { database } from './database'

/**
 * The whole market's 60-minute bars in IndexedDB, for every page of the extension: some 30 MB and
 * 12 seconds of asking Yahoo, which closing the popup would otherwise throw away (ADR 0030). A
 * database of its own, so that a change of shape here empties nothing else.
 */
/** An exchange's hourly bars, and when they were asked for (epoch ms). */
export interface VenueHours {
  bars: ReadonlyMap<InstrumentId, readonly Candle[]>
  at: number
}

/** All stocks one after another, as columns: objects would take ten times as long to read. */
interface Stored extends Record<keyof Candle, Float64Array> {
  venue: ListingVenue
  at: number
  codes: string[]
  /** Where each stock's bars end. */
  ends: Uint32Array
}

interface Schema extends DBSchema {
  /** The latest of each exchange; the index has when it was asked for. */
  hours: { key: ListingVenue; value: Stored; indexes: { at: [ListingVenue, number] } }
}

const open = database<Schema>('tickside-market-hours', 1, (db) => {
  db.createObjectStore('hours', { keyPath: 'venue' }).createIndex('at', ['venue', 'at'])
})

/** Half a frame: 700,000 bars take some 100 ms to put together. */
const STEP_MS = 8
const breath = () => new Promise<void>((resolve) => setTimeout(resolve))

async function unpack(stored: Stored): Promise<VenueHours> {
  const { venue, at, codes, ends, time, open: opens, high, low, close, volume } = stored
  const bars = new Map<InstrumentId, readonly Candle[]>()
  let until = performance.now() + STEP_MS
  let from = 0
  for (const [i, code] of codes.entries()) {
    const own: Candle[] = []
    for (let k = from; k < ends[i]!; k++) {
      own.push({
        time: time[k]!,
        open: opens[k]!,
        high: high[k]!,
        low: low[k]!,
        close: close[k]!,
        volume: volume[k]!,
      })
    }
    from = ends[i]!
    bars.set(instrumentId(venue, code), own)
    if (performance.now() > until) {
      await breath()
      until = performance.now() + STEP_MS
    }
  }
  return { bars, at }
}

function pack(venue: ListingVenue, { bars, at }: VenueHours): Stored {
  const ends = new Uint32Array(bars.size)
  let total = 0
  let i = 0
  for (const candles of bars.values()) ends[i++] = total += candles.length
  const column = () => new Float64Array(total)
  const columns = {
    time: column(),
    open: column(),
    high: column(),
    low: column(),
    close: column(),
    volume: column(),
  }
  let k = 0
  for (const candles of bars.values()) {
    for (const bar of candles) {
      columns.time[k] = bar.time
      columns.open[k] = bar.open
      columns.high[k] = bar.high
      columns.low[k] = bar.low
      columns.close[k] = bar.close
      columns.volume[k] = bar.volume
      k++
    }
  }
  return {
    venue,
    at,
    codes: [...bars.keys()].map((id) => id.slice(id.indexOf(':') + 1)),
    ends,
    ...columns,
  }
}

export const marketHoursDb = {
  /** When those saved of an exchange were asked for; `null` without any. */
  async at(venue: ListingVenue): Promise<number | null> {
    // The key of the index alone: the bars themselves are megabytes.
    const index = (await open()).transaction('hours').store.index('at')
    const cursor = await index.openKeyCursor(IDBKeyRange.bound([venue], [venue, []]))
    return cursor?.key[1] ?? null
  },
  async load(venue: ListingVenue): Promise<VenueHours | null> {
    const stored = await (await open()).get('hours', venue)
    return stored ? unpack(stored) : null
  },
  /** In place of those there were. */
  async save(venue: ListingVenue, hours: VenueHours): Promise<void> {
    await (await open()).put('hours', pack(venue, hours))
  },
}
