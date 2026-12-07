import { afterEach, describe, expect, it, vi } from 'vitest'

import { SourceError } from './errors'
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
