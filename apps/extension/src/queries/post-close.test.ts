// @vitest-environment happy-dom
import { onlineManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import { createRateLimiter } from '@tickside/core/data/http/rate-limiter'
import { postCloseDue } from '@tickside/core/domain/publication'

import { askPostClose, usePostClose, type PostCloseSource } from './post-close'

vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set(['2026-12-25']) })),
}))

vi.stubGlobal('indexedDB', new IDBFactory())
vi.stubGlobal('IDBKeyRange', IDBKeyRange)

interface Days {
  date: string
  figure: number
}
/** What the source answers now; an error when it is down. */
let answer: Days | Error | null
let asked = 0
const source = (more: Partial<PostCloseSource<Days | null>> = {}) =>
  ({
    name: 'institutional',
    shape: 1,
    fetch: async () => {
      asked++
      if (answer instanceof Error) throw answer
      return { data: answer }
    },
    asOf: (data) => data?.date ?? '',
    due: (known, now, holidays) => postCloseDue('institutional', known, now, holidays),
    ...more,
  }) satisfies PostCloseSource<Days | null>

/** A page of the extension with nothing in memory, as a popup opened again. */
function open(of = source()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let query!: ReturnType<typeof usePostClose<Days | null, Days | null>>
  const wrapper = mount(
    defineComponent({
      setup() {
        query = usePostClose(of, 'tse:2330', (data) => data)
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  return { client, query, close: () => wrapper.unmount() }
}
/** The database answers over a few macrotasks. */
const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await flushPromises()
  }
}
const at = (iso: string) => vi.setSystemTime(new Date(`${iso}+08:00`))
/** Opens the page at `iso`, lets it settle, and says what it shows and how often it asked. */
async function visit(iso: string, of = source()) {
  at(iso)
  asked = 0
  const page = open(of)
  await settle()
  const shown = page.query.data.value
  page.close()
  return { shown, asked }
}

const TUE = { date: '2026-12-08', figure: 1 }
const WED = { date: '2026-12-09', figure: 2 }

describe('post-close data', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    answer = TUE
  })
  afterEach(() => {
    onlineManager.setOnline(true)
    vi.useRealTimers()
  })

  // One database for all of them, as in the browser: a name per test keeps them apart.
  let test = 0
  const own = (more: Partial<PostCloseSource<Days | null>> = {}) => {
    const name = `test-${++test}`
    return () => source({ name, ...more })
  }

  it('is shown on the next visit without a request, until the next day may be out', async () => {
    const of = own()
    expect(await visit('2026-12-09T09:00:00', of())).toEqual({ shown: TUE, asked: 1 })
    answer = WED
    expect(await visit('2026-12-09T13:00:00', of())).toEqual({ shown: TUE, asked: 0 })
    expect(await visit('2026-12-09T16:29:00', of())).toEqual({ shown: TUE, asked: 0 })
    expect(await visit('2026-12-09T16:50:00', of())).toEqual({ shown: WED, asked: 1 })
  })

  it('takes the correction of the night, then leaves the day alone', async () => {
    const of = own()
    answer = WED
    await visit('2026-12-09T18:00:00', of())
    const corrected = { ...WED, figure: 3 }
    answer = corrected
    expect(await visit('2026-12-09T23:40:00', of())).toEqual({ shown: corrected, asked: 1 })
    expect(await visit('2026-12-10T08:00:00', of())).toEqual({ shown: corrected, asked: 1 })
    expect(await visit('2026-12-10T12:00:00', of())).toEqual({ shown: corrected, asked: 0 })
  })

  it('is shown before the source has answered', async () => {
    const release: (() => void)[] = []
    let next = TUE
    const of = own({
      fetch: async () => {
        await new Promise<void>((resolve) => release.push(resolve))
        return { data: next }
      },
    })
    at('2026-12-09T09:00:00')
    const first = open(of())
    await settle()
    release.shift()!()
    await settle()
    first.close()
    at('2026-12-09T17:00:00')
    next = WED
    const { query, close } = open(of())
    await settle()
    expect([query.data.value, query.isFetching.value]).toEqual([TUE, true])
    release.shift()!()
    await settle()
    expect([query.data.value, query.isFetching.value]).toEqual([WED, false])
    close()
  })

  it('never goes back to an older day, on this visit or the next', async () => {
    const of = own()
    answer = WED
    await visit('2026-12-09T16:50:00', of())
    answer = TUE
    expect(await visit('2026-12-09T17:25:00', of())).toEqual({ shown: WED, asked: 1 })
    expect(await visit('2026-12-09T17:30:00', of())).toEqual({ shown: WED, asked: 0 })
  })

  it('stays when the source is down, and is asked for again', async () => {
    const of = own()
    await visit('2026-12-09T09:00:00', of())
    answer = new Error('offline')
    at('2026-12-09T17:00:00')
    asked = 0
    const { query, close } = open(of())
    await settle()
    expect([query.data.value, query.isLoadingError.value, asked]).toEqual([TUE, false, 1])
    answer = WED
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    await settle()
    expect(asked).toBe(1)
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    await settle()
    expect([query.data.value, asked]).toEqual([WED, 2])
    close()
  })

  it('changes by itself on a page left open, and is not asked for meanwhile', async () => {
    const of = own()
    at('2026-12-09T09:00:00')
    asked = 0
    const { query, close } = open(of())
    await settle()
    answer = WED
    await vi.advanceTimersByTimeAsync(7 * 60 * 60_000)
    await settle()
    expect([query.data.value, asked]).toEqual([TUE, 1])
    await vi.advanceTimersByTimeAsync(31 * 60_000)
    await settle()
    expect(query.data.value).toEqual(WED)
    close()
  })

  it('is really asked for when done by hand, however final it is', async () => {
    const of = own()
    at('2026-12-09T09:00:00')
    asked = 0
    const { query, close } = open(of())
    await settle()
    const corrected = { ...TUE, figure: 9 }
    answer = corrected
    await query.refetch()
    expect([query.data.value, asked]).toEqual([corrected, 2])
    close()
  })

  it('does not keep that there is nothing, nor a partial answer', async () => {
    const nothing = own()
    answer = null
    await visit('2026-12-09T09:00:00', nothing())
    answer = TUE
    expect(await visit('2026-12-09T09:01:00', nothing())).toEqual({ shown: TUE, asked: 1 })

    const partly = own({
      fetch: async () => {
        asked++
        return { data: WED, partial: true }
      },
    })
    expect(await visit('2026-12-10T09:00:00', partly())).toEqual({ shown: WED, asked: 1 })
    expect(await visit('2026-12-10T09:01:00', partly())).toEqual({ shown: WED, asked: 1 })
  })

  it('takes what another page asked for since instead of asking too', async () => {
    const of = own()
    at('2026-12-09T09:00:00')
    const panel = open(of())
    await settle()
    // Not before the panel's own turn: its clock ticks once a minute.
    at('2026-12-09T16:50:10')
    answer = WED
    await visit('2026-12-09T16:50:10', of())
    asked = 0
    await vi.advanceTimersByTimeAsync(60_000)
    await settle()
    expect([panel.query.data.value, asked]).toEqual([WED, 0])
    panel.close()
  })

  it('is not asked for on a holiday', async () => {
    const of = own()
    answer = { date: '2026-12-24', figure: 1 }
    await visit('2026-12-25T08:00:00', of())
    expect(await visit('2026-12-25T18:00:00', of())).toEqual({ shown: answer, asked: 0 })
  })

  it('is not asked for while the page is hidden, but as soon as it is shown again', async () => {
    const of = own()
    at('2026-12-09T16:00:00')
    const { query, close } = open(of())
    await settle()
    asked = 0
    answer = WED
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await vi.advanceTimersByTimeAsync(3 * 60 * 60_000)
    await settle()
    expect(asked).toBe(0)
    visibility.mockReturnValue('visible')
    // Where the browser sends it, and TanStack's focus manager listens.
    window.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect([query.data.value, asked]).toEqual([WED, 1])
    visibility.mockRestore()
    close()
  })

  it('shows the newer day when another page got it while this one was given the older', async () => {
    const release: ((data: Days) => void)[] = []
    const of = own({
      fetch: async () => ({ data: await new Promise<Days>((resolve) => release.push(resolve)) }),
    })
    at('2026-12-09T16:50:00')
    const [panel, popup] = [open(of()), open(of())]
    await settle()
    release[1]!(WED)
    await settle()
    release[0]!(TUE)
    await settle()
    expect([popup.query.data.value, panel.query.data.value]).toEqual([WED, WED])
    panel.close()
    popup.close()
  })

  it('is shown without a connection', async () => {
    const of = own()
    await visit('2026-12-09T09:00:00', of())
    onlineManager.setOnline(false)
    expect((await visit('2026-12-09T10:00:00', of())).shown).toEqual(TUE)
  })

  it('is asked for again after the clock was ahead for a while', async () => {
    const of = own()
    at('2026-12-12T10:00:00')
    const { query, close } = open(of())
    await settle()
    at('2026-12-09T17:00:00')
    asked = 0
    answer = WED
    await vi.advanceTimersByTimeAsync(3 * 60_000)
    await settle()
    // Once, not every minute until the clock gets there.
    expect([query.data.value, asked]).toEqual([WED, 1])
    close()
  })

  it('is one request for the tab and the tags, which leaving the tab does not cancel', async () => {
    let release!: () => void
    const of = own({
      shared: true,
      fetch: async () => {
        asked++
        await new Promise<void>((resolve) => (release = resolve))
        return { data: TUE }
      },
    })
    at('2026-12-09T09:00:00')
    asked = 0
    const { client, close } = open(of())
    await settle()
    const tags = askPostClose(client, of(), 'tse:2330')
    close()
    release()
    await expect(tags).resolves.toEqual(TUE)
    expect(asked).toBe(1)
  })

  it('is asked for more often by one who needs a day that is late', async () => {
    const of = own()
    at('2026-12-09T18:00:00')
    asked = 0
    const client = new QueryClient()
    const ask = (needs?: string) => askPostClose(client, of(), 'tse:2330', { needs })
    await ask()
    at('2026-12-09T18:05:00')
    expect([await ask(), asked]).toEqual([TUE, 1])
    answer = WED
    expect([await ask('2026-12-09'), asked]).toEqual([WED, 2])
    at('2026-12-09T18:10:00')
    expect([await ask('2026-12-09'), asked]).toEqual([WED, 2])
  })

  it('does not keep one who opens a stock behind the group it is queued with', async () => {
    /** One background start a minute, and plenty for the rest. */
    const limiter = createRateLimiter({ limit: 99, backgroundLimit: 1, windowMs: 60_000 })
    const of = own({
      shared: true,
      fetch: (_client, _id, signal) =>
        limiter.schedule(async () => {
          asked++
          return { data: TUE }
        }, signal),
    })()
    at('2026-12-09T09:00:00')
    asked = 0
    const { client, close } = open(source({ name: 'elsewhere' }))
    await settle()
    asked = 0
    await askPostClose(client, of, 'tse:1101', { unhurried: true })
    const queued = askPostClose(client, of, 'tse:2330', { unhurried: true })
    await settle()
    expect(asked).toBe(1)
    // The same request, which now goes out at once instead of in a minute.
    await expect(askPostClose(client, of, 'tse:2330')).resolves.toEqual(TUE)
    await expect(queued).resolves.toEqual(TUE)
    expect(asked).toBe(2)
    close()
  })
})
