import { safeParse, type $ZodType, type output } from 'zod/v4/core'

import { SourceError } from './errors'
import { holdingSkippedRows } from './skipped-rows'
import type { RateLimiter } from './rate-limiter'

export interface RequestOptions {
  /** Short source label used in errors and logs, e.g. `mis`, `yahoo`. */
  source: string
  signal?: AbortSignal
  timeoutMs?: number
  limiter?: RateLimiter
  init?: RequestInit
}

const DEFAULT_TIMEOUT_MS = 10_000

/** Sees every upstream request before it is sent; apps use it to log requests in development. */
export type RequestObserver = (source: string, url: string) => void

let observer: RequestObserver | null = null

export function setRequestObserver(next: RequestObserver | null): void {
  observer = next
}

/**
 * Why a fetch failed, for the error message. Node puts the reason (DNS, reset, TLS) in the
 * `cause` chain under a generic "fetch failed"; browsers give no detail at all.
 */
function failureDetail(error: unknown): string {
  const parts: string[] = []
  let current = error
  while (current instanceof Error && parts.length < 4) {
    const code = 'code' in current && typeof current.code === 'string' ? current.code : ''
    parts.push(current.message.includes(code) ? current.message : `${code} ${current.message}`)
    current = current.cause
  }
  return parts.length > 0 ? parts.join(': ') : String(error)
}

async function send(url: string, options: RequestOptions): Promise<Response> {
  const { source, signal, timeoutMs = DEFAULT_TIMEOUT_MS, limiter, init } = options

  const doFetch = async () => {
    // The clock starts when the request goes out, not while it waits its turn in the limiter:
    // paging back through history queues requests for far longer than one may take.
    const timeout = AbortSignal.timeout(timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    observer?.(source, url)
    try {
      return await fetch(url, { ...init, signal: combined })
    } catch (cause) {
      if (signal?.aborted) throw cause
      if (timeout.aborted) {
        throw new SourceError('timeout', source, `no response within ${timeoutMs}ms`, {
          url,
          cause,
        })
      }
      throw new SourceError('network', source, `request failed (${failureDetail(cause)})`, {
        url,
        cause,
      })
    }
  }

  const response = await (limiter ? limiter.schedule(doFetch, signal) : doFetch())
  if (!response.ok) {
    throw new SourceError('http', source, `HTTP ${response.status}`, {
      url,
      status: response.status,
    })
  }
  // TPEx sends a request it does not take to a page of its own, with a 200 (data-sources §19).
  if (response.redirected && new URL(response.url).pathname.endsWith('/errors')) {
    throw new SourceError('http', source, 'sent to an error page', { url })
  }
  return response
}

/** The raw body, for sources that are not UTF-8 (TAIFEX downloads are Big5). */
export async function requestBytes(url: string, options: RequestOptions): Promise<Uint8Array> {
  const response = await send(url, options)
  return new Uint8Array(await response.arrayBuffer())
}

/** The body and the response headers, for sources that carry a session in a cookie. */
export async function requestPage(
  url: string,
  options: RequestOptions,
): Promise<{ text: string; headers: Headers }> {
  const response = await send(url, options)
  return { text: await response.text(), headers: response.headers }
}

export async function requestText(url: string, options: RequestOptions): Promise<string> {
  const response = await send(url, options)
  return response.text()
}

/** Fetches JSON and validates it against `schema`; returns the schema's output type. */
export async function requestJson<S extends $ZodType>(
  url: string,
  schema: S,
  options: RequestOptions,
): Promise<output<S>> {
  const text = await requestText(url, options)
  return parseJson(text, schema, { source: options.source, url })
}

export function parseJson<S extends $ZodType>(
  text: string,
  schema: S,
  context: { source: string; url?: string },
): output<S> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (cause) {
    throw new SourceError('parse', context.source, 'response is not JSON', { ...context, cause })
  }
  return holdingSkippedRows(() => {
    const result = safeParse(schema, raw)
    if (!result.success) {
      throw new SourceError('schema', context.source, result.error.message, {
        ...context,
        cause: result.error,
      })
    }
    return result.data
  })
}
