/** One independently fetched part of a composite result (ADR 0013). */
export type Part<T> = { ok: true; value: T } | { ok: false; reason: string }

/** Runs `load`; a thrown error or an empty value becomes a failed part instead of a rejection. */
export async function settle<T>(
  load: () => Promise<T | null | undefined>,
  empty: string,
): Promise<Part<T>> {
  try {
    const value = await load()
    return value == null ? { ok: false, reason: empty } : { ok: true, value }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}
