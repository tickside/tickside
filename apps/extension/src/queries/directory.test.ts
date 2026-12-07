import { describe, expect, it } from 'vitest'

import { directoryStaleTime } from './directory'

describe('directoryStaleTime', () => {
  it('keeps a full list for 12 hours but retries a partial one after minutes', () => {
    expect(directoryStaleTime({ entries: [], missing: [] })).toBe(12 * 60 * 60_000)
    expect(directoryStaleTime({ entries: [], missing: ['tpex'] })).toBe(5 * 60_000)
  })
})
