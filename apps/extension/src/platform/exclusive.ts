/**
 * One page of the extension at a time (popup, side panel, options), in request order, through the
 * Web Lock `name` that every page of the same origin shares. TDCC's query form needs this: the
 * pages share the browser's TDCC cookie, so one page's request spends the token another page holds
 * (data-sources §7.2). `onHandover` runs before `task` when another page held the turn last, so
 * the page can drop what that page made stale (its TDCC session's token).
 *
 * Without Web Locks (tests, Node) the task simply runs.
 */
const PAGE = typeof crypto === 'undefined' ? String(Math.random()) : crypto.randomUUID()

export function takeTurn<T>(
  name: string,
  { signal, onHandover }: { signal?: AbortSignal; onHandover: () => void },
  task: () => Promise<T>,
): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks) return task()
  return locks.request(name, { signal }, async () => {
    const holder = `${name}:holder`
    try {
      if (localStorage.getItem(holder) !== PAGE) {
        localStorage.setItem(holder, PAGE)
        onHandover()
      }
    } catch {
      // No localStorage (a worker): the lock alone still keeps the pages apart.
    }
    return task()
  })
}

/** `task` once no other page of the extension is at `name`; at once without Web Locks. */
export function oneAtATime<T>(name: string, task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request(name, task) : task()
}
