/** What a `?` explains: the question the figures answer, how to read them, and their limits. */
export interface Help {
  title: string
  /** One or two sentences: what this is for, in plain words. */
  answers: string
  /** What you may see, and what it usually means. */
  readings: readonly { see: string; means: string }[]
  /** When the reading does not hold. */
  caution: string
}
