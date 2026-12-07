import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * A fake Web Locks manager shared by "pages": FIFO per name, and a request still waiting rejects
 * when its signal aborts, as the real one does.
 */
function fakeLocks() {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    request<T>(_name: string, { signal }: { signal?: AbortSignal }, task: () => Promise<T>) {
      const run = tail.then(() => {
        signal?.throwIfAborted()
        return task()
      })
      tail = run.catch(() => undefined)
      return run
    },
  }
}

/** A page: its own module instance (its own id), sharing the locks and localStorage. */
async function page() {
  vi.resetModules()
  return import('./exclusive')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('takeTurn', () => {
  it('hands over only when another page held the turn last', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('navigator', { locks: fakeLocks() })
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
    const popup = await page()
    const panel = await page()
    const handovers: string[] = []
    const turn = (p: typeof popup, label: string) =>
      p.takeTurn('t', { onHandover: () => handovers.push(label) }, async () => label)
    await turn(popup, 'popup')
    await turn(popup, 'popup')
    await turn(panel, 'panel')
    await turn(panel, 'panel')
    await turn(popup, 'popup')
    expect(handovers).toEqual(['popup', 'panel', 'popup'])
  })

  it('does not run a task whose wait was aborted', async () => {
    vi.stubGlobal('navigator', { locks: fakeLocks() })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const { takeTurn } = await page()
    let release: (() => void) | undefined
    const first = takeTurn(
      't',
      { onHandover: () => {} },
      () => new Promise<void>((r) => (release = r)),
    )
    const controller = new AbortController()
    const task = vi.fn<() => Promise<string>>(async () => 'ran')
    const second = takeTurn('t', { signal: controller.signal, onHandover: () => {} }, task)
    await vi.waitFor(() => expect(release).toBeDefined())
    controller.abort()
    release!()
    await first
    await expect(second).rejects.toThrow('aborted')
    expect(task).not.toHaveBeenCalled()
  })

  it('runs the task directly where there are no Web Locks', async () => {
    vi.stubGlobal('navigator', {})
    const { takeTurn } = await page()
    const onHandover = vi.fn<() => void>()
    expect(await takeTurn('t', { onHandover }, async () => 'ran')).toBe('ran')
    expect(onHandover).not.toHaveBeenCalled()
  })
})
