import { expect, it } from 'vitest'

import { recallPlace, rememberPlace } from './place'

it('brings back where the list was once, and only for the same question', () => {
  const place = { count: 90, flipped: null, scroll: 1200 }
  rememberPlace('W 底', place)
  expect(recallPlace('W 底')).toEqual(place)
  expect(recallPlace('W 底')).toBeNull()
  rememberPlace('W 底', place)
  expect(recallPlace('V 轉')).toBeNull()
  expect(recallPlace('W 底')).toBeNull()
})
