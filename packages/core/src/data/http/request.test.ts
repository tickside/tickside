import { afterEach, describe, expect, it, vi } from 'vitest'

import { SourceError } from './errors'
import { createRateLimiter } from './rate-limiter'
import { requestText } from './request'

afterEach(() => {
  vi.unstubAllGlobals()
})

function failWith(error: unknown) {
  vi.stubGlobal('fetch', () => Promise.reject(error))
}

async function failure(): Promise<SourceError> {
  const error: unknown = await requestText('https://example.test/x', { source: 'mis' }).catch(
    (e: unknown) => e,
  )
  if (!(error instanceof SourceError))
    throw new Error(`expected a SourceError, got ${String(error)}`)
  return error
}

describe('requestText network failures', () => {
  it('names the underlying reason from the cause chain, as Node reports it', async () => {
    const reset = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
    failWith(new TypeError('fetch failed', { cause: reset }))
    const error = await failure()
    expect(error.kind).toBe('network')
    expect(error.message).toBe('[mis] network: request failed (fetch failed: read ECONNRESET)')
    expect(error.details.url).toBe('https://example.test/x')
  })

  it('adds the error code when the message does not already contain it', async () => {
    const tls = Object.assign(new Error('certificate has expired'), { code: 'CERT_HAS_EXPIRED' })
    failWith(new TypeError('fetch failed', { cause: tls }))
    expect((await failure()).message).toContain(
      'fetch failed: CERT_HAS_EXPIRED certificate has expired',
    )
  })

  it('keeps the browser message when there is no cause', async () => {
    failWith(new TypeError('Failed to fetch'))
    expect((await failure()).message).toBe('[mis] network: request failed (Failed to fetch)')
  })
})

describe('requestText answers', () => {
  it('takes a page of errors it was sent to for a failure, not for an answer', async () => {
    vi.stubGlobal('fetch', async () =>
      Object.defineProperties(new Response('<!DOCTYPE html>'), {
        redirected: { value: true },
        url: { value: 'https://example.test/errors' },
      }),
    )
    expect((await failure()).kind).toBe('http')
  })
})

describe('requestText timeout', () => {
  it('counts only the request itself, not the wait for its turn in the limiter', async () => {
    let clock = 0
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 1000,
      now: () => clock,
      // The wait passes on the injected clock while real time lets a 50 ms timeout fire.
      sleep: async (ms) => {
        await new Promise((resolve) => setTimeout(resolve, 80))
        clock += ms
      },
    })
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
      init.signal?.aborted
        ? Promise.reject(init.signal.reason)
        : Promise.resolve(new Response('ok')),
    )
    const options = { source: 'twse', limiter, timeoutMs: 50 }
    const [first, second] = await Promise.all([
      requestText('https://example.test/1', options),
      requestText('https://example.test/2', options),
    ])
    expect([first, second]).toEqual(['ok', 'ok'])
  })

  it('still fails a request that itself takes too long', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        }),
    )
    const error: unknown = await requestText('https://example.test/slow', {
      source: 'twse',
      timeoutMs: 20,
    }).catch((e: unknown) => e)
    expect(error instanceof SourceError && error.kind).toBe('timeout')
  })
})
