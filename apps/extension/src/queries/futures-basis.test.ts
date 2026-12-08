import { describe, expect, it } from 'vitest'

import { basisLabel } from './futures-basis'

describe('basisLabel', () => {
  it('names the sign of a spread', () => {
    expect(basisLabel(60.19)).toBe('正價差')
    expect(basisLabel(-12)).toBe('逆價差')
    expect(basisLabel(0)).toBe('平價')
  })
})
