import { describe, expect, it } from 'vitest'

import { questionOf } from './condition-options'
import { catalogue, fieldsOf, withSlot } from './screen-conditions'

const asked = catalogue()
  .flatMap(({ entries }) => entries)
  .flatMap((condition) =>
    fieldsOf(condition).flatMap((field) => {
      const question = questionOf(condition, field.key, field.unit)
      return question
        ? [{ condition, field, question, id: `${condition.feature}.${field.key}` }]
        : []
    }),
  )

describe('the usual numbers', () => {
  it('have the one a condition starts with among them', () => {
    const without = asked.filter(
      ({ field, question }) => !question.options.some(({ value }) => value === field.value),
    )
    expect(without.map(({ id, field }) => `${id} ${field.value}`)).toEqual([])
  })

  it('are each kept as pressed, and shown as chosen after', () => {
    for (const { condition, field, question, id } of asked) {
      for (const { value } of question.options) {
        const after = withSlot(condition, field.key, String(value))
        const shown = fieldsOf(after).find(({ key }) => key === field.key)!.value
        expect([id, shown]).toEqual([id, value])
      }
    }
  })

  it('are there for all but what only makes sense together, which is typed', () => {
    const typed = catalogue()
      .flatMap(({ entries }) => entries)
      .flatMap((one) =>
        fieldsOf(one)
          .filter(({ key, unit }) => !questionOf(one, key, unit))
          .map(({ key }) => key),
      )
    expect(new Set(typed)).toEqual(
      new Set(['short', 'middle', 'long', 'fast', 'slow', 'signal', 'from', 'to']),
    )
  })
})

it('calls lengths what they are called, and has none for what it does not know', () => {
  const above = catalogue()[0]!.entries.find(({ feature }) => feature === 'above-ma')!
  expect(questionOf(above, 'days', '天')!.options.map(({ label }) => label)).toEqual([
    '5 日',
    '10 日',
    '月線',
    '季線',
    '半年線',
    '年線',
  ])
  expect(questionOf({ feature: 'from-later', slots: {} }, 'days', '天')).toBeNull()
})
