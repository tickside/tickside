/**
 * Sliding-window limiter: at most `limit` task starts within any `windowMs` span, executed in FIFO
 * order through a single queue.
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

export interface RateLimiterOptions {
  limit: number
  windowMs: number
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

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { limit, windowMs } = options
  const store = options.store ?? memoryLimiterStore()
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? defaultSleep
  let queue: Promise<unknown> = Promise.resolve()

  return {
    schedule(task, signal) {
      const run = queue.then(async () => {
        for (let wait = waitTime(store.read(), now(), limit, windowMs); wait > 0;) {
          await sleep(wait)
          wait = waitTime(store.read(), now(), limit, windowMs)
        }
        signal?.throwIfAborted()
        const started = now()
        store.write([...store.read().filter((t) => started - t < windowMs), started])
        return task()
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}
