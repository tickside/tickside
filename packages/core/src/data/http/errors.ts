export type SourceErrorKind = 'network' | 'timeout' | 'http' | 'parse' | 'schema' | 'upstream'

/**
 * Every failure reaching an upstream source surfaces as this type, so UI and retry logic can
 * branch on `kind` instead of inspecting fetch/zod internals.
 *
 * - `schema`: the response parsed but no longer matches our contract — the upstream changed shape.
 * - `upstream`: the source answered with its own error envelope (e.g. MIS `rtcode` ≠ `0000`).
 */
export class SourceError extends Error {
  override readonly name = 'SourceError'

  constructor(
    readonly kind: SourceErrorKind,
    readonly source: string,
    message: string,
    readonly details: {
      url?: string
      status?: number
      cause?: unknown
      /** The source is up but does not know the instrument asked for (delisted, or never was). */
      reason?: 'unknown-instrument'
    } = {},
  ) {
    super(`[${source}] ${kind}: ${message}`, { cause: details.cause })
  }
}

export function isSourceError(error: unknown): error is SourceError {
  return error instanceof SourceError
}
