import { describe, expect, it } from 'vitest'

import { hasNewsFeed } from './news'

describe('hasNewsFeed', () => {
  it('covers Taiwan securities only', () => {
    expect(hasNewsFeed('tse:2330')).toBe(true)
    expect(hasNewsFeed('otc:6488')).toBe(true)
    expect(hasNewsFeed('tse:t00')).toBe(false)
    expect(hasNewsFeed('us:NVDA')).toBe(false)
    expect(hasNewsFeed('fut:WTX&')).toBe(false)
  })
})
