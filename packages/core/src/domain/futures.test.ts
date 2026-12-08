import { describe, expect, it } from 'vitest'

import { monthPairOf, spotIndexOf, spreadPeersOf } from './futures'
import { TAIEX } from './instrument'

describe('futures spreads', () => {
  it('maps only the TAIEX family to TAIEX', () => {
    expect(spotIndexOf('fut:WTX&')).toBe(TAIEX)
    expect(spotIndexOf('fut:WTX@')).toBe(TAIEX)
    expect(spotIndexOf('fut:WMT&')).toBe(TAIEX)
    // 電子期 tracks the electronics index, which is not quoted here.
    expect(spotIndexOf('fut:WTE&')).toBeNull()
    expect(spotIndexOf('tse:2330')).toBeNull()
    expect(spotIndexOf('fut:WTXU6')).toBeNull()
  })

  it('pairs a rolling contract with its other month', () => {
    expect(monthPairOf('fut:WTX@')).toEqual({ near: 'fut:WTX&', next: 'fut:WTX@' })
    expect(monthPairOf('fut:WTE&')).toEqual({ near: 'fut:WTE&', next: 'fut:WTE@' })
    expect(monthPairOf('us:AAPL')).toBeNull()
  })

  it('lists the quotes a contract is compared with, without itself', () => {
    expect(spreadPeersOf('fut:WTX&')).toEqual([TAIEX, 'fut:WTX@'])
    expect(spreadPeersOf('fut:WMT@')).toEqual([TAIEX, 'fut:WMT&'])
    // No index here for 電子期, but its months still pair.
    expect(spreadPeersOf('fut:WTE&')).toEqual(['fut:WTE@'])
    expect(spreadPeersOf('tse:2330')).toEqual([])
  })
})
