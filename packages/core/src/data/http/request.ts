import { safeParse, type $ZodType, type output } from 'zod/v4/core'

import { SourceError } from './errors'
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

async function send(url: string, options: RequestOptions): Promise<Response> {
  const { source, signal, timeoutMs = DEFAULT_TIMEOUT_MS, limiter, init } = options
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout

  const doFetch = async () => {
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
      throw new SourceError('network', source, 'request failed', { url, cause })
    }
  }

  const response = await (limiter ? limiter.schedule(doFetch, signal) : doFetch())
  if (!response.ok) {
    throw new SourceError('http', source, `HTTP ${response.status}`, {
      url,
      status: response.status,
    })
  }
  return response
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
  const result = safeParse(schema, raw)
  if (!result.success) {
    throw new SourceError('schema', context.source, result.error.message, {
      ...context,
      cause: result.error,
    })
  }
  return result.data
}
