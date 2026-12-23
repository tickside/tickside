/**
 * Sliding-window limiter: at most `limit` task starts within any `windowMs` span, started in FIFO
 * order, `concurrency` of them running at a time. Tasks of a {@link background} signal go after all
 * others, on a share of the budget of their own.
 *
 * The start timestamps live in a {@link LimiterStore} so that separate extension pages (popup and
 * side panel) can share one budget per upstream host.
 */
export interface LimiterStore {
  read(): number[]
  write(timestamps: number[]): void
}

export function memoryLimiterStore(): LimiterStore {
  let timestamps: number[] = []
  return {
    read: () => timestamps,
    write: (next) => {
      timestamps = next
    },
  }
}

/**
 * Backed by `localStorage`, which extension pages of the same origin share. Service workers have
 * no `localStorage`; there the store degrades to per-context memory.
 */
export function sharedLimiterStore(key: string): LimiterStore {
  const storage = typeof localStorage === 'undefined' ? null : localStorage
  if (!storage) return memoryLimiterStore()
  const fallback = memoryLimiterStore()
  return {
    read() {
      try {
        const parsed: unknown = JSON.parse(storage.getItem(key) ?? '[]')
        return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : []
      } catch {
        return fallback.read()
      }
    },
    write(timestamps) {
      fallback.write(timestamps)
      try {
        storage.setItem(key, JSON.stringify(timestamps))
      } catch {
        // Quota or privacy mode: the in-memory copy still limits this context.
      }
    },
  }
}

const backgroundSignals = new WeakSet<AbortSignal>()
/**
 * The same signal for work nobody is waiting for: whatever is requested under it gives way to what
 * the user just asked for. A signal, because every layer down to the limiter passes it on already.
 */
export function background(signal: AbortSignal): AbortSignal {
  const own = AbortSignal.any([signal])
  backgroundSignals.add(own)
  return own
}

/** Told when a background signal is not one any more. */
const onHurry = new Set<() => void>()
/** The user is waiting for it after all: what still queues under this signal joins the others. */
export function hurry(signal: AbortSignal): void {
  if (backgroundSignals.delete(signal)) for (const tell of onHurry) tell()
}

export interface RateLimiterOptions {
  limit: number
  windowMs: number
  /**
   * How many may run at once; 1 unless given, for hosts that take offence or keep a session. The
   * same number of requests goes out either way, only without waiting for each other's answers.
   */
  concurrency?: number
  /**
   * Starts of background tasks within a window, `limit` still holding for all together; as many
   * unless given. Their own count, so that a busy screen slows them down but never stops them.
   */
  backgroundLimit?: number
  store?: LimiterStore
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export interface RateLimiter {
  schedule<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T>
}

/** Milliseconds to wait before another start is allowed; 0 when one is allowed now. */
export function waitTime(timestamps: number[], now: number, limit: number, windowMs: number) {
  const recent = timestamps.filter((t) => now - t < windowMs).toSorted((a, b) => a - b)
  if (recent.length < limit) return 0
  return recent[recent.length - limit]! + windowMs - now
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

interface Job {
  signal: AbortSignal | undefined
  /** Runs the task; settles when it has ended, never rejects. */
  start: () => Promise<void>
  drop: (reason: unknown) => void
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { limit, windowMs, concurrency = 1, backgroundLimit = limit } = options
  const store = options.store ?? memoryLimiterStore()
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? defaultSleep
  const urgent: Job[] = []
  const later: Job[] = []
  let running = 0
  let runningLater = 0
  let startsLater: number[] = []
  /** Slow answers nobody waits for must not take every place. */
  const concurrencyLater = Math.max(1, concurrency >> 1)
  let pumping = false
  /** Wakes the pump when a task ends or an urgent one arrives. */
  let wake: (() => void) | undefined
  const news = () => new Promise<void>((resolve) => (wake = resolve))

  /** Starts what may start, in order, until nothing is left. */
  async function pump() {
    if (pumping) return
    pumping = true
    for (let queue = next(); queue; queue = next()) {
      const changed = news()
      const isLater = queue === later
      if (running >= concurrency || (isLater && runningLater >= concurrencyLater)) {
        await changed
        continue
      }
      const wait = Math.max(
        waitTime(store.read(), now(), limit, windowMs),
        isLater ? waitTime(startsLater, now(), backgroundLimit, windowMs) : 0,
      )
      if (wait > 0) {
        await (isLater ? Promise.race([sleep(wait), changed]) : sleep(wait))
        continue
      }
      const job = queue.shift()!
      if (job.signal?.aborted) {
        job.drop(job.signal.reason)
        continue
      }
      const started = now()
      store.write([...store.read().filter((t) => started - t < windowMs), started])
      running++
      if (isLater) {
        runningLater++
        startsLater = [...startsLater.filter((t) => started - t < windowMs), started]
      }
      void job.start().then(() => {
        running--
        if (isLater) runningLater--
        wake?.()
      })
    }
    pumping = false
  }
  const next = () => {
    const hurried = later.findIndex(({ signal }) => !signal || !backgroundSignals.has(signal))
    if (hurried >= 0) urgent.push(...later.splice(hurried, 1))
    return urgent.length > 0 ? urgent : later.length > 0 ? later : null
  }
  onHurry.add(() => wake?.())

  return {
    schedule: (task, signal) =>
      new Promise((resolve, reject) => {
        const queue = signal && backgroundSignals.has(signal) ? later : urgent
        queue.push({
          signal,
          start: async () => {
            try {
              resolve(await task())
            } catch (error) {
              reject(error)
            }
          },
          drop: reject,
        })
        if (queue === urgent) wake?.()
        // After this turn, so that what is asked for together is put in order together.
        void Promise.resolve().then(pump)
      }),
  }
}
