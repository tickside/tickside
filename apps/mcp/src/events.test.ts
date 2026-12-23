import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

import { CHECK_INTERVAL_MS, createEvents, type EventData } from './events'
import type { QuoteBatch } from './market-data'

const at = (time: string) => new Date(`2026-12-07T${time}+08:00`)
const MONDAY_11AM = at('11:00:00')
/** As the event's description promises; not imported, so changing it there fails here. */
const COOLDOWN_MS = 10 * 60_000

const quote = (id: InstrumentId, price: number | null, extra: Partial<Quote> = {}): Quote => ({
  id,
  name: `名稱 ${id}`,
  price,
  prevClose: 100,
  open: 100,
  high: price,
  low: 100,
  volume: 1234,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: Date.now(),
  ...extra,
})

/** A market whose prices the test sets; records every request that reaches upstream. */
function market(prices: Record<string, number | null>) {
  const requests: InstrumentId[][] = []
  const state = { prices, override: undefined as Partial<QuoteBatch> | undefined, time: 0 }
  const data = {
    quotes: async (ids: readonly InstrumentId[]): Promise<QuoteBatch> => {
      requests.push([...ids])
      return {
        quotes: Object.fromEntries(
          ids
            .filter((id) => id in state.prices)
            .map((id) => [
              id,
              quote(id, state.prices[id] ?? null, state.time ? { time: state.time } : {}),
            ]),
        ),
        failed: [],
        fallbacks: [],
        ...state.override,
      }
    },
    holidays: async () => new Set(['2026-12-25']),
  } satisfies EventData
  return { state, requests, data }
}

const cleanups: (() => Promise<void>)[] = []

/** A server process and a client connected to it over the real protocol. */
async function connect(data: EventData) {
  const events = createEvents(data, () => new Date())
  const handler = createMcpHandler(
    () => new McpServer({ name: 'test', version: '0' }, { extensions: [events] }),
  )
  const extension = new EventsClientExtension()
  const client = new Client(
    { name: 'test', version: '0' },
    { versionNegotiation: { mode: 'auto' }, extensions: [extension] },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  )
  cleanups.push(async () => {
    await client.close()
    await handler.close()
  })
  const poll = (args: Record<string, unknown>, cursor: string | null) =>
    client.request(
      { method: 'events/poll', params: { name: 'price.reached', arguments: args, cursor } },
      pollResult,
    )
  return { client, extension, poll }
}

const pollResult = z.object({
  events: z.array(
    z.object({
      eventId: z.string(),
      timestamp: z.string(),
      data: z.record(z.string(), z.unknown()),
    }),
  ),
  cursor: z.string().nullable(),
  truncated: z.boolean(),
  nextPollMs: z.number(),
})

const BELOW = { id: 'tse:3017', direction: 'below', price: 2200 }

/** Polls once per given price, a check interval apart; returns each poll's events. */
async function follow(
  { poll }: Awaited<ReturnType<typeof connect>>,
  m: ReturnType<typeof market>,
  args: typeof BELOW,
  prices: number[],
) {
  let { cursor } = await poll(args, null)
  const seen = []
  for (const price of prices) {
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
    m.state.prices[args.id] = price
    const result = await poll(args, cursor)
    cursor = result.cursor
    seen.push(result.events)
  }
  return { seen, cursor }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: MONDAY_11AM })
})
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  vi.useRealTimers()
})

describe('price.reached', () => {
  it('is listed with poll and push delivery', async () => {
    const { extension } = await connect(market({}).data)
    const { events } = await extension.list()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ name: 'price.reached', delivery: ['poll', 'push'] })
  })

  it('reports a crossing once, with what was seen, and not while the price stays there', async () => {
    const m = market({ 'tse:3017': 2210 })
    const { seen } = await follow(await connect(m.data), m, BELOW, [2205, 2200, 2190, 2195])
    expect(seen.map((events) => events.length)).toEqual([0, 1, 0, 0])
    expect(seen[1]![0]).toMatchObject({
      timestamp: '2026-12-07T03:00:30.000Z',
      data: {
        id: 'tse:3017',
        name: '名稱 tse:3017',
        direction: 'below',
        threshold: 2200,
        price: 2200,
        changePercent: 2100,
        marketStatus: '盤中',
        quoteTime: '2026-12-07T11:00:30+08:00',
        observedAt: '2026-12-07T11:00:30+08:00',
        alreadyReached: false,
      },
    })
  })

  it('reports an upward crossing for `above`, not a fall', async () => {
    const m = market({ 'tse:2330': 1010 })
    const args = { id: 'tse:2330', direction: 'above', price: 1000 }
    const { seen } = await follow(await connect(m.data), m, args, [990, 1000])
    expect(seen.map((events) => events.map((e) => e.data.alreadyReached))).toEqual([[], [false]])
  })

  it('says when the price was already there on the first check', async () => {
    const m = market({ 'tse:3017': 2100 })
    const { seen } = await follow(await connect(m.data), m, BELOW, [2100, 2090])
    expect(seen.map((events) => events.map((e) => e.data.alreadyReached))).toEqual([[true], []])
  })

  it('tells a crossing right after subscribing from a price that was already there', async () => {
    const m = market({ 'tse:3017': 2210 })
    const { seen } = await follow(await connect(m.data), m, BELOW, [2190])
    expect(seen.map((events) => events.map((e) => e.data.alreadyReached))).toEqual([[false]])
  })

  it('reports a return only after the cool-down, under a new event id', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { seen, cursor } = await follow(server, m, BELOW, [2210, 2190, 2210, 2190, 2210])
    expect(seen.map((events) => events.length)).toEqual([0, 1, 0, 0, 0])

    vi.setSystemTime(Date.now() + COOLDOWN_MS)
    m.state.prices['tse:3017'] = 2190
    const { events } = await server.poll(BELOW, cursor)
    expect(events).toHaveLength(1)
    expect(events[0]!.eventId).not.toBe(seen[1]![0]!.eventId)
  })

  it('holds a return inside the cool-down back until it ends, if the price is still there', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const start = await follow(server, m, BELOW, [2190, 2210, 2190])
    expect(start.seen.map((events) => events.length)).toEqual([1, 0, 0])
    const fired = Date.parse(start.seen[0]![0]!.timestamp)

    vi.setSystemTime(fired + COOLDOWN_MS - 1000)
    const early = await server.poll(BELOW, start.cursor)
    expect(early.events).toEqual([])
    vi.setSystemTime(fired + COOLDOWN_MS + CHECK_INTERVAL_MS)
    const due = await server.poll(BELOW, early.cursor)
    expect(due.events.map((e) => e.data.alreadyReached)).toEqual([false])
    vi.setSystemTime(Date.now() + COOLDOWN_MS)
    expect((await server.poll(BELOW, due.cursor)).events).toEqual([])
  })

  it('goes on from the cursor in a new process: a crossing in between, and no repeat', async () => {
    const m = market({ 'tse:3017': 2210 })
    const before = await follow(await connect(m.data), m, BELOW, [2210])

    vi.setSystemTime(Date.now() + 60_000)
    m.state.prices['tse:3017'] = 2190
    const crossed = await (await connect(m.data)).poll(BELOW, before.cursor)
    expect(crossed.events.map((e) => e.data.alreadyReached)).toEqual([false])

    // The answer was lost: the same cursor again gives the same id, so the client can drop it.
    vi.setSystemTime(Date.now() + 60_000)
    const again = await (await connect(m.data)).poll(BELOW, before.cursor)
    expect(again.events[0]!.eventId).toBe(crossed.events[0]!.eventId)

    vi.setSystemTime(Date.now() + COOLDOWN_MS)
    const after = await (await connect(m.data)).poll(BELOW, crossed.cursor)
    expect(after.events).toEqual([])
  })

  it('gives a later subscription to the same threshold its own event ids', async () => {
    const m = market({ 'tse:3017': 2190 })
    const server = await connect(m.data)
    const first = await follow(server, m, BELOW, [2190])
    const second = await follow(server, m, BELOW, [2190])
    expect(second.seen[0]![0]!.eventId).not.toBe(first.seen[0]![0]!.eventId)
  })

  it('starts over and says so when the cursor is not this subscription’s', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { cursor } = await server.poll({ ...BELOW, price: 1000 }, null)
    for (const foreign of [cursor, 'garbage']) {
      const result = await server.poll(BELOW, foreign)
      expect(result).toMatchObject({ events: [], truncated: true })
      expect(result.cursor).not.toBe(foreign)
      vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
      m.state.prices['tse:3017'] = 2190
      expect((await server.poll(BELOW, result.cursor)).events).toHaveLength(1)
    }
  })
})

describe('other markets', () => {
  it('judges a US stock in its own regular session, currency and time zone', async () => {
    vi.setSystemTime(new Date('2026-12-07T21:00:00-05:00'))
    const m = market({ 'us:AAPL': 310 })
    const server = await connect(m.data)
    const args = { id: 'us:AAPL', direction: 'above', price: 300 }
    const { cursor } = await server.poll(args, null)
    // Overnight and pre-market trading is not looked at.
    vi.setSystemTime(new Date('2026-12-08T08:00:00-05:00'))
    expect((await server.poll(args, cursor)).events).toEqual([])
    vi.setSystemTime(new Date('2026-12-08T10:00:00-05:00'))
    expect((await server.poll(args, cursor)).events[0]!.data).toMatchObject({
      currency: 'USD',
      quoteTime: '2026-12-08T10:00:00-05:00',
      alreadyReached: true,
    })
  })

  it('judges futures after midnight, and not on the day session’s price at the night open', async () => {
    vi.setSystemTime(at('13:40:00'))
    const m = market({ 'fut:WTX&': 38000 })
    const server = await connect(m.data)
    const args = { id: 'fut:WTX&', direction: 'below', price: 37500 }
    const { cursor } = await server.poll(args, null)
    m.state.prices['fut:WTX&'] = 37400
    m.state.time = at('13:44:00').getTime()
    vi.setSystemTime(at('15:00:05'))
    expect((await server.poll(args, cursor)).events).toEqual([])
    m.state.time = 0
    vi.setSystemTime(new Date('2026-12-08T02:00:00+08:00'))
    expect((await server.poll(args, cursor)).events[0]!.data).toMatchObject({
      marketStatus: '夜盤',
      alreadyReached: false,
    })
  })
})

describe('when a price is not judged', () => {
  it('does not take the close, on subscribing after it, for the next day’s starting side', async () => {
    vi.setSystemTime(at('20:00:00'))
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { cursor, nextPollMs } = await server.poll(BELOW, null)
    expect(nextPollMs).toBe(60_000)
    vi.setSystemTime(new Date('2026-12-08T09:01:00+08:00'))
    m.state.prices['tse:3017'] = 2190
    const { events } = await server.poll(BELOW, cursor)
    expect(events.map((e) => e.data.alreadyReached)).toEqual([true])
  })

  it('does not judge after the open a quote shared from the auction', async () => {
    vi.setSystemTime(at('08:59:55'))
    const m = market({ 'tse:3017': 2190 })
    const server = await connect(m.data)
    const { cursor } = await server.poll(BELOW, null)
    vi.setSystemTime(at('09:00:02'))
    expect((await server.poll(BELOW, cursor)).events).toEqual([])
    vi.setSystemTime(at('09:00:17'))
    expect((await server.poll(BELOW, cursor)).events).toHaveLength(1)
  })

  it.each([
    ['before the open auction', '08:20:00'],
    ['during the opening auction', '08:45:00'],
    ['in the evening', '20:00:00'],
  ])('asks no upstream %s', async (_when, time) => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { cursor } = await server.poll(BELOW, null)
    m.requests.length = 0
    m.state.prices['tse:3017'] = 2190
    vi.setSystemTime(new Date(`2026-12-08T${time}+08:00`))
    const result = await server.poll(BELOW, cursor)
    expect(result.events).toEqual([])
    expect(result.nextPollMs).toBe(60_000)
    expect(m.requests).toEqual([])
    // Still pending: the first check of the session reports it.
    vi.setSystemTime(new Date('2026-12-08T09:01:00+08:00'))
    expect((await server.poll(BELOW, result.cursor)).events).toHaveLength(1)
  })

  it('asks no upstream on a holiday', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { cursor } = await server.poll(BELOW, null)
    m.requests.length = 0
    vi.setSystemTime(new Date('2026-12-25T11:00:00+08:00'))
    expect((await server.poll(BELOW, cursor)).events).toEqual([])
    expect(m.requests).toEqual([])
  })

  it('waits for the day’s first trade instead of judging yesterday’s price', async () => {
    const m = market({ 'tse:3017': 2190 })
    const server = await connect(m.data)
    const { cursor } = await server.poll(BELOW, null)
    vi.setSystemTime(new Date('2026-12-08T09:01:00+08:00'))
    m.state.time = at('13:30:00').getTime()
    const early = await server.poll(BELOW, cursor)
    expect(early.events).toEqual([])
    m.state.time = 0
    vi.setSystemTime(new Date('2026-12-08T09:02:00+08:00'))
    expect((await server.poll(BELOW, early.cursor)).events).toHaveLength(1)
  })
})

describe('when the quote cannot be had', () => {
  const failed = {
    quotes: {},
    failed: [{ source: 'yahoo', ids: ['tse:3017'], reason: '[yahoo] network: down' }],
  } satisfies Partial<QuoteBatch>

  it('refuses an instrument no source quotes, and a malformed id', async () => {
    const { extension } = await connect(market({}).data)
    await expect(
      extension.subscribe({ name: 'price.reached', arguments: { ...BELOW, id: 'tse:9999' } }),
    ).rejects.toThrow('tse:9999')
    await expect(
      extension.subscribe({ name: 'price.reached', arguments: { ...BELOW, id: '3017' } }),
    ).rejects.toThrow('venue:code')
  })

  it('refuses it too when only the fallback answers, and does not know it either', async () => {
    const m = market({})
    m.state.override = {
      fallbacks: [{ from: 'yahoo', to: 'mis', reason: 'HTTP 403', ids: ['tse:9999'] }],
    }
    const { poll } = await connect(m.data)
    await expect(poll({ ...BELOW, id: 'tse:9999' }, null)).rejects.toThrow('tse:9999')
  })

  it('does not accept a subscription it cannot check, as a failure to retry, not a refusal', async () => {
    const m = market({ 'tse:3017': 2190 })
    m.state.override = failed
    const { poll } = await connect(m.data)
    // -32603: an Events refusal (-32602 here) would tell the client not to try again.
    await expect(poll(BELOW, null)).rejects.toMatchObject({
      code: -32603,
      message: expect.stringContaining('[yahoo] network: down'),
    })
  })

  it('is subscribed by the client’s own retry once the source is back', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: MONDAY_11AM })
    const m = market({ 'tse:3017': 2210 })
    m.state.override = failed
    const { client, extension } = await connect(m.data)
    const errors: string[] = []
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- the SDK client has no event target
    client.onerror = (error) => errors.push(error.message)
    const subscription = await extension.subscribe({ name: 'price.reached', arguments: BELOW })
    expect(errors.join()).toContain('[yahoo] network: down')
    const first = subscription[Symbol.asyncIterator]().next()

    m.state.override = undefined
    // The client waits a random while before it retries: the price moves once it is subscribed.
    const failures = m.requests.length
    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(1000)
      expect(m.requests.length).toBeGreaterThan(failures)
    })
    m.state.prices['tse:3017'] = 2190
    await vi.advanceTimersByTimeAsync(2 * CHECK_INTERVAL_MS)
    expect((await first).value).toMatchObject({ data: { price: 2190, alreadyReached: false } })
    await subscription.cancel()
  })

  it('reports a failed check, and still has the crossing to report afterwards', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const { cursor } = await server.poll(BELOW, null)
    m.state.prices['tse:3017'] = 2190
    m.state.override = failed
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
    await expect(server.poll(BELOW, cursor)).rejects.toThrow('[yahoo] network: down')
    m.state.override = undefined
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
    expect((await server.poll(BELOW, cursor)).events).toHaveLength(1)
  })

  it('does not judge the fallback’s price, which may be old: no crossing on the way in or out', async () => {
    const m = market({ 'tse:3017': 2210 })
    const server = await connect(m.data)
    const fallbacks: QuoteBatch['fallbacks'] = [
      { from: 'yahoo', to: 'mis', reason: 'timeout', ids: ['tse:3017'] },
    ]
    const before = await follow(server, m, BELOW, [2210])
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
    m.state.prices['tse:3017'] = 2195
    m.state.override = { fallbacks }
    await expect(server.poll(BELOW, before.cursor)).rejects.toThrow('備援 mis')
    m.state.override = undefined
    m.state.prices['tse:3017'] = 2210
    vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
    expect((await server.poll(BELOW, before.cursor)).events).toEqual([])
  })
})

it('fetches for all subscriptions together', async () => {
  const m = market({ 'tse:3017': 2210, 'tse:2330': 990, 'otc:6488': 500 })
  const server = await connect(m.data)
  const all = Object.keys(m.state.prices).map((id) => ({ ...BELOW, id }))
  const cursors = await Promise.all(all.map((args) => server.poll(args, null)))
  m.requests.length = 0
  vi.setSystemTime(Date.now() + CHECK_INTERVAL_MS)
  await Promise.all(all.map((args, i) => server.poll(args, cursors[i]!.cursor)))
  expect(m.requests).toHaveLength(1)
  expect(m.requests[0]!.toSorted()).toEqual(['otc:6488', 'tse:2330', 'tse:3017'])
})

it('pushes the event down an open stream, past a check that failed', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: MONDAY_11AM })
  const m = market({ 'tse:3017': 2210 })
  const { client, extension } = await connect(m.data)
  const errors: string[] = []
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- the SDK client has no event target
  client.onerror = (error) => errors.push(error.message)
  const subscription = await extension.subscribe({ name: 'price.reached', arguments: BELOW })
  expect(subscription.deliveryMode).toBe('push')
  const first = subscription[Symbol.asyncIterator]().next()

  m.state.override = {
    quotes: {},
    failed: [{ source: 'yahoo', ids: ['tse:3017'], reason: '[yahoo] network: down' }],
  }
  await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS + 1000)
  await vi.waitFor(() => expect(errors.join()).toContain('[yahoo] network: down'))
  m.state.override = undefined
  m.state.prices['tse:3017'] = 2190
  await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS + 1000)
  expect((await first).value).toMatchObject({ data: { price: 2190, alreadyReached: false } })
  await subscription.cancel()
})

it('stops fetching for an instrument nobody watches any more', async () => {
  const m = market({ 'tse:3017': 2210, 'tse:2330': 990 })
  const server = await connect(m.data)
  await server.poll({ ...BELOW, id: 'tse:2330' }, null)
  const { cursor } = await server.poll(BELOW, null)
  vi.setSystemTime(Date.now() + 5 * 60_000)
  m.requests.length = 0
  await server.poll(BELOW, cursor)
  expect(m.requests).toEqual([['tse:3017']])
})
