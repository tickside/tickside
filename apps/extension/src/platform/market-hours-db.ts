import type { Candle } from '@tickside/core/domain/candle'
import { instrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { ListingVenue } from '@tickside/core/domain/market-day'

/**
 * The whole market's 60-minute bars in IndexedDB, for every page of the extension: some 30 MB and
 * 12 seconds of asking Yahoo, which closing the popup would otherwise throw away (ADR 0030). A
 * database of its own, so that a change of shape here empties nothing else.
 */
const NAME = 'tickside-market-hours'
/** All of it can be fetched again: a change of shape bumps this and starts empty. */
const VERSION = 1
/** The latest of each exchange, by venue; its index has when it was asked for. */
const STORE = 'hours'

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

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.addEventListener('upgradeneeded', () => {
      const db = request.result
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
      db.createObjectStore(STORE, { keyPath: 'venue' }).createIndex('at', ['venue', 'at'])
    })
    request.addEventListener('success', () => {
      const db = request.result
      // A newer version in another page, or the browser cleared the data: open again next time.
      db.addEventListener('versionchange', () => {
        db.close()
        opened = undefined
      })
      db.addEventListener('close', () => {
        opened = undefined
      })
      resolve(db)
    })
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')))
  })
  opened.catch(() => {
    opened = undefined
  })
  return opened
}

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')))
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
    const db = await open()
    // The key of the index alone: the bars themselves are megabytes.
    const range = IDBKeyRange.bound([venue], [venue, []])
    const cursor = db.transaction(STORE).objectStore(STORE).index('at').openKeyCursor(range)
    const key = (await answer(cursor))?.key
    const at = Array.isArray(key) ? key[1] : null
    return typeof at === 'number' ? at : null
  },
  async load(venue: ListingVenue): Promise<VenueHours | null> {
    const db = await open()
    const stored: Stored | undefined = await answer(
      db.transaction(STORE).objectStore(STORE).get(venue),
    )
    return stored ? unpack(stored) : null
  },
  /** In place of those there were. */
  async save(venue: ListingVenue, hours: VenueHours): Promise<void> {
    const db = await open()
    const stored = pack(venue, hours)
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite')
      const fail = () => reject(transaction.error ?? new Error('IndexedDB'))
      // Once committed, not merely accepted: a full disk fails at the commit.
      transaction.addEventListener('complete', () => resolve())
      transaction.addEventListener('abort', fail)
      transaction.addEventListener('error', fail)
      transaction.objectStore(STORE).put(stored)
    })
  },
}
