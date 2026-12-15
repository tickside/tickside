import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import {
  buildCondition,
  choiceOf,
  choicesFor,
  combinableWith,
  CONDITION_CHOICES,
  comparatorOf,
  describeCondition,
  describeValue,
  nextTemplate,
  switchDirection,
  TEMPLATE_CATEGORIES,
  TEMPLATES,
  templateOf,
  templatesFor,
  toInputValue,
  type AlertTemplate,
  type ConditionFormat,
} from './alert-templates'

const format: ConditionFormat = {
  price: (v) => v.toLocaleString('en-US'),
  percent: (r) => `${Number((Math.abs(r) * 100).toFixed(2))}%`,
  volume: (v) => `${v.toLocaleString('en-US')} 張`,
}
const byId = (id: string) => TEMPLATES.find((t) => t.id === id)!

describe('templates', () => {
  it('map back from the stored condition, one template per metric and operator', () => {
    const keys = TEMPLATES.map((t) => `${t.metric}|${t.op}`)
    expect(new Set(keys).size).toBe(keys.length)
    for (const t of TEMPLATES) {
      expect(templateOf(buildCondition(t, 3, t.param?.default))?.id).toBe(t.id)
    }
  })

  it('store what the user typed in the metric unit, with the sign the template implies', () => {
    const drop = buildCondition(byId('change-down'), 3)
    expect(drop).toEqual({ metric: 'change', op: 'lte', value: -0.03 })
    expect(toInputValue(byId('change-down'), drop.value)).toBe(3)
    expect(buildCondition(byId('price-above'), 2300)).toEqual({
      metric: 'price',
      op: 'gte',
      value: 2300,
    })
    expect(buildCondition(byId('plunge'), 1.5, 3)).toEqual({
      metric: 'move',
      op: 'lte',
      value: -0.015,
      params: { minutes: 3 },
    })
    expect(buildCondition(byId('limit-up'), null)).toEqual({ metric: 'at-limit-up', op: 'true' })
  })

  it('offer only what applies to every picked instrument', () => {
    const forIndex = templatesFor(['tse:t00']).map((t) => t.id)
    expect(forIndex).toContain('change-up')
    expect(forIndex).not.toContain('limit-up')
    expect(forIndex).not.toContain('volume')
    expect(templatesFor(['tse:2330', 'tse:t00']).map((t) => t.id)).not.toContain('limit-up')
    expect(templatesFor(['tse:2330']).map((t) => t.id)).toContain('limit-up-thin')
  })
})

describe('describeCondition', () => {
  it('reads naturally', () => {
    expect(describeCondition({ metric: 'price', op: 'gte', value: 2300 }, format)).toBe(
      '價格 ≥ 2,300',
    )
    expect(describeCondition({ metric: 'change', op: 'lte', value: -0.03 }, format)).toBe(
      '跌幅 ≥ 3%',
    )
    expect(
      describeCondition({ metric: 'move', op: 'gte', value: 0.01, params: { minutes: 5 } }, format),
    ).toBe('5 分鐘內急漲 ≥ 1%')
    expect(describeCondition({ metric: 'limit-up-opened', op: 'true' }, format)).toBe('漲停打開')
    expect(describeCondition({ metric: 'volume', op: 'gte', value: 5000 }, format)).toBe(
      '成交量 ≥ 5,000 張',
    )
  })

  it('shows values the price line does not already cover', () => {
    const move = { metric: 'move', op: 'lte', value: -0.01, params: { minutes: 3 } } as const
    expect(describeValue(move, -0.0123, format)).toBe('3 分鐘 −1.23%')
    expect(describeValue({ metric: 'volume', op: 'gte', value: 1 }, 12345, format)).toBe(
      '量 12,345 張',
    )
    expect(describeValue({ metric: 'price', op: 'gte', value: 1 }, 101, format)).toBeNull()
    expect(describeValue({ metric: 'new-high', op: 'true' }, true, format)).toBeNull()
  })
})

const say = (id: string, input: number | null, param?: number) =>
  describeCondition(buildCondition(byId(id), input, param), format)
const offeredFor = (list: InstrumentId[]) => templatesFor(list).map((t) => t.id)

describe('K-line templates', () => {
  it('put the chosen period into the sentence', () => {
    expect(say('ma-above', 0, 60)).toBe('高於 60 日均線 ≥ 0%')
    expect(say('ma-below', 2, 20)).toBe('低於 20 日均線 ≥ 2%')
    expect(say('range-high', null, 250)).toBe('創 52 週新高')
    expect(say('range-low', null, 60)).toBe('創 60 日新低')
    expect(say('rsi-high', 80, 6)).toBe('RSI(6) ≥ 80')
    expect(say('up-streak', 3)).toBe('連漲 ≥ 3 天')
    expect(say('volume-ratio', 2.5)).toBe('量比 ≥ 2.5 倍')
    // The minutes of the intraday templates still read as before.
    expect(say('surge', 1, 5)).toBe('5 分鐘內急漲 ≥ 1%')
  })

  it('store plain numbers as typed', () => {
    expect(buildCondition(byId('rsi-low'), 30, 14)).toEqual({
      metric: 'rsi',
      op: 'lte',
      value: 30,
      params: { period: 14 },
    })
    expect(toInputValue(byId('volume-ratio'), 2)).toBe(2)
  })

  it('describe the value that fired', () => {
    const ma = buildCondition(byId('ma-above'), 0, 20)
    expect(describeValue(ma, 0.0312, format)).toBe('距 20 日均線 +3.12%')
    expect(describeValue(buildCondition(byId('rsi-high'), 70, 14), 72.345, format)).toBe('RSI 72.3')
  })

  it('offer the volume ratio only for Taiwan stocks', () => {
    expect(offeredFor(['tse:2330'])).toContain('volume-ratio')
    expect(offeredFor(['fut:WTX&'])).not.toContain('volume-ratio')
    expect(offeredFor(['tse:t00'])).not.toContain('volume-ratio')
    expect(offeredFor(['us:AAPL'])).toContain('ma-above')
  })
})

describe('chip templates', () => {
  it('store selling as negative and say it as the label asks', () => {
    expect(buildCondition(byId('foreign-sell'), 1000)).toEqual({
      metric: 'foreign-net',
      op: 'lte',
      value: -1000,
    })
    expect(say('foreign-sell', 1000)).toBe('外資賣超 ≥ 1,000 張')
    expect(say('trust-sell-streak', 3)).toBe('投信連賣 ≥ 3 天')
    expect(say('margin-down', 500)).toBe('融資減少 ≥ 500 張')
    expect(toInputValue(byId('foreign-sell-streak'), -5)).toBe(5)
  })

  it('describe the value that fired by its direction', () => {
    const streak = buildCondition(byId('foreign-buy-streak'), 3)
    expect(describeValue(streak, 4, format)).toBe('外資連買 4 天')
    expect(describeValue(buildCondition(byId('trust-sell'), 100), -250, format)).toBe(
      '投信賣超 250 張',
    )
  })

  it('are offered for Taiwan stocks only', () => {
    expect(offeredFor(['tse:2330'])).toContain('foreign-buy')
    expect(offeredFor(['fut:WTX&'])).not.toContain('foreign-buy')
    expect(offeredFor(['us:AAPL'])).not.toContain('margin-up')
    expect(offeredFor(['tse:t00'])).not.toContain('trust-buy')
  })
})

const directionIds = (choiceId: string) =>
  CONDITION_CHOICES.find((c) => c.id === choiceId)!.directions.map((d) => d.template.id)

describe('condition menu', () => {
  it('lists every template exactly once, opposite pairs as one entry', () => {
    const listed = CONDITION_CHOICES.flatMap((c) => c.directions.map((d) => d.template.id))
    expect(listed.toSorted()).toEqual(TEMPLATES.map((t) => t.id).toSorted())
    expect(new Set(CONDITION_CHOICES.map((c) => c.id)).size).toBe(CONDITION_CHOICES.length)
    // 45 templates in 25 entries (持有報酬／虧損, ADR 0020, is the 25th): pairs stay merged.
    expect(CONDITION_CHOICES.length).toBeLessThanOrEqual(25)
    expect(directionIds('holding')).toEqual(['holding-gain', 'holding-loss'])
    // Categories keep their order, so the menu's groups read as before.
    const order = CONDITION_CHOICES.map((c) => TEMPLATE_CATEGORIES.indexOf(c.category))
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })

  it('pairs opposite directions of the same thing', () => {
    expect(directionIds('change')).toEqual(['change-up', 'change-down'])
    expect(directionIds('foreign-streak')).toEqual(['foreign-buy-streak', 'foreign-sell-streak'])
    expect(directionIds('pullback')).toEqual(['drawdown', 'rebound'])
    // Failures name the pair: each check is a list of [pair id, finding] that should be empty.
    const pairs = CONDITION_CHOICES.filter((c) => c.directions.length > 1)
    expect(pairs.filter((c) => c.directions.length !== 2).map((c) => c.id)).toEqual([])
    const differ = pairs.flatMap((choice) => {
      const a = choice.directions[0]!.template
      const b = choice.directions[1]!.template
      // Same group, number and window, so switching keeps what was typed.
      const found: string[] = []
      if (a.category !== b.category) found.push('category')
      if (a.input?.unit !== b.input?.unit) found.push('unit')
      if (a.param !== b.param) found.push('param')
      // Offered for the same instruments: a switch never lands on a missing direction.
      for (const id of ['tse:2330', 'tse:t00', 'fut:WTX&', 'us:AAPL'] as const) {
        const offered = offeredFor([id])
        if (offered.includes(a.id) !== offered.includes(b.id)) found.push(id)
      }
      // Each segment names its own direction, not the other one's: the label names it (跌幅 ≥),
      // or else the hint does (以上 for 價格 ≥).
      for (const [own, other] of [
        [choice.directions[0]!, b],
        [choice.directions[1]!, a],
      ] as const) {
        const field = own.template.label.includes(own.label) ? 'label' : 'hint'
        if (!own.template[field].includes(own.label)) found.push(`${own.label} not in its ${field}`)
        if (other[field].includes(own.label)) found.push(`${own.label} also names ${other.id}`)
      }
      return found.map((f) => [choice.id, f])
    })
    expect(differ).toEqual([])
  })

  it('restores a stored condition to its entry and direction', () => {
    for (const t of TEMPLATES) {
      const stored = buildCondition(t, 3, t.param?.default)
      const template = templateOf(stored)!
      const choice = choiceOf(template.id)!
      expect(choice.directions.map((d) => d.template.id)).toContain(t.id)
    }
    expect(choiceOf(templateOf({ metric: 'change', op: 'lte', value: -0.05 })!.id)?.label).toBe(
      '漲幅／跌幅',
    )
  })

  it('names unpaired templates without the comparator, which moves to the number field', () => {
    const volume = CONDITION_CHOICES.find((c) => c.id === 'volume')!
    expect(volume.label).toBe('成交量')
    expect(comparatorOf(volume.directions[0]!.template)).toBe('≥')
    expect(CONDITION_CHOICES.find((c) => c.id === 'limit-up-thin')!.label).toBe('漲停委買')
    expect(comparatorOf(byId('change-down'))).toBe('≥')
    expect(comparatorOf(byId('rsi-low'))).toBe('≤')
    expect(comparatorOf(byId('new-high'))).toBeNull()
    // Every template with a number has a comparator to show, and only those.
    const mismatched = TEMPLATES.filter(
      (t) => (comparatorOf(t) !== null) !== (t.input !== undefined),
    )
    expect(mismatched.map((t) => t.id)).toEqual([])
  })

  it('offers only the directions that apply', () => {
    const forIndex = choicesFor(templatesFor(['tse:t00']))
    expect(forIndex.find((c) => c.id === 'limit')).toBeUndefined()
    expect(forIndex.find((c) => c.id === 'change')!.directions).toHaveLength(2)
    expect(choicesFor(templatesFor(['fut:WTX&'])).some((c) => c.category === '籌碼')).toBe(false)
    // A direction missing from the offered list leaves the entry with the other one.
    const one = choicesFor([byId('change-down')])
    expect(one).toHaveLength(1)
    expect(one[0]!.directions.map((d) => d.template.id)).toEqual(['change-down'])
  })
})

const defaults = (t: AlertTemplate) =>
  t.id === 'price-above' ? '2285' : t.id === 'price-below' ? '2235' : String(t.input?.default ?? '')
/** Defaults after the quote moved from 2260 to 2240. */
const movedDefaults = (t: AlertTemplate) =>
  t.id === 'price-above' ? '2265' : t.id === 'price-below' ? '2215' : String(t.input?.default ?? '')

const typed = (input: string, param = 5) => ({ input, param, filled: null })

describe('switchDirection', () => {
  it('keeps a typed number and the window', () => {
    expect(switchDirection(byId('surge'), byId('plunge'), typed('2.5', 3), defaults)).toEqual(
      typed('2.5', 3),
    )
    expect(switchDirection(byId('ma-above'), byId('ma-below'), typed('1', 60), defaults)).toEqual(
      typed('1', 60),
    )
    expect(
      switchDirection(byId('range-high'), byId('range-low'), typed('', 250), defaults),
    ).toEqual({ input: '', param: 250, filled: '' })
    expect(
      switchDirection(byId('price-above'), byId('price-below'), typed('2400'), defaults).input,
    ).toBe('2400')
  })

  it('moves an untouched default to the other direction’s default', () => {
    expect(
      switchDirection(
        byId('rsi-high'),
        byId('rsi-low'),
        { input: '70', param: 6, filled: '70' },
        defaults,
      ),
    ).toEqual({ input: '30', param: 6, filled: '30' })
    expect(
      switchDirection(
        byId('price-above'),
        byId('price-below'),
        { input: '2285', param: 5, filled: '2285' },
        defaults,
      ),
    ).toEqual({ input: '2235', param: 5, filled: '2235' })
    // An emptied field starts from the default again.
    expect(
      switchDirection(byId('change-up'), byId('change-down'), typed(' '), defaults).input,
    ).toBe('3')
  })

  it('knows the default by what was filled in, not by the quote now', () => {
    // Filled at 2260 (default 2285); the quote moved to 2240 before switching.
    expect(
      switchDirection(
        byId('price-above'),
        byId('price-below'),
        { input: '2285', param: 5, filled: '2285' },
        movedDefaults,
      ).input,
    ).toBe('2215')
    // A stored price that happens to equal today's default is the user's, and stays.
    expect(
      switchDirection(byId('price-above'), byId('price-below'), typed('2265'), movedDefaults).input,
    ).toBe('2265')
  })

  it('does not carry a number into a direction without one, or across units', () => {
    expect(switchDirection(byId('volume'), byId('limit-up'), typed('900'), defaults)).toEqual({
      input: '',
      param: 5,
      filled: '',
    })
    expect(switchDirection(byId('volume'), byId('change-up'), typed('900'), defaults)).toEqual({
      input: '3',
      param: 5,
      filled: '3',
    })
    // A window that is not the target's option falls back to its default.
    expect(switchDirection(byId('surge'), byId('ma-above'), typed('1', 3), defaults).param).toBe(20)
  })
})

const condition = (id: string) => buildCondition(byId(id), byId(id).input?.default ?? null)
const never = () => false

describe('combining conditions', () => {
  const stock = templatesFor(['tse:2330'])

  it('offers chip conditions only beside chip conditions, and everything to a lone one', () => {
    expect(combinableWith(stock, [])).toHaveLength(stock.length)
    const besidePrice = combinableWith(stock, [condition('price-above')]).map((t) => t.id)
    expect(besidePrice).toContain('volume-ratio')
    expect(besidePrice).not.toContain('foreign-buy')
    const besideChips = combinableWith(stock, [condition('foreign-sell')]).map((t) => t.id)
    expect(besideChips).toContain('margin-up')
    expect(besideChips).not.toContain('price-above')
    expect(besideChips.every((id) => byId(id).category === '籌碼')).toBe(true)
  })

  it('adds what confirms the first condition, skipping one that holds already', () => {
    expect(nextTemplate(stock, [condition('price-above')], never)?.id).toBe('volume-ratio')
    expect(
      nextTemplate(stock, [condition('price-above')], (t) => t.id === 'volume-ratio')?.id,
    ).toBe('amplitude')
    // Futures have no volume ratio.
    const futures = templatesFor(['fut:WTX&'])
    expect(nextTemplate(futures, [condition('change-down')], never)?.id).toBe('amplitude')
  })

  it('does not add another condition about the same thing', () => {
    // 成交量 and 量比 are both about volume.
    expect(nextTemplate(stock, [condition('volume')], never)?.id).toBe('amplitude')
    // 外資連買 beside 外資賣超 could never hold: the other institution, in the same direction.
    expect(nextTemplate(stock, [condition('foreign-sell')], never)?.id).toBe('trust-sell-streak')
    expect(nextTemplate(stock, [condition('trust-buy-streak')], never)?.id).toBe(
      'foreign-buy-streak',
    )
    expect(
      nextTemplate(stock, [condition('foreign-buy'), condition('trust-buy-streak')], never)?.id,
    ).toBe('margin-up')
  })

  it('still adds something when every candidate holds', () => {
    expect(nextTemplate(stock, [condition('price-above')], () => true)?.id).toBe('volume-ratio')
  })
})
