import type { ChipsSummary } from '@tickside/core/compute/stock-features/chips-summary'
import type { Found } from '@tickside/core/compute/stock-features/find'

import type { StateText } from './state-lines'

/**
 * A stock's chips in a sentence or two, above every 籌碼 sub-tab (owner 2026-12-23: 「直接幫忙
 * 總結跟自己分析出是兩回事」). In the words an investor would use; `null` with nothing to tell.
 */
const LEANS = { up: '籌碼偏多', down: '籌碼偏空', split: '籌碼分歧' } as const

const figure = (found: Found, metric: string) =>
  Math.abs(found.facts.find((fact) => fact.metric === metric)?.value ?? 0)
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`

function phrase(found: Found): string {
  const { family, name, slots } = found
  if (family === 'holders') return `${name} ${figure(found, 'holder-run')} 週`
  if (family === 'brokers') {
    return `主力近 ${slots.days} 天${found.side === 'up' ? '買超' : '賣超'}`
  }
  if (family === 'margin') {
    return `融資近 ${slots.days} 天${name.replace('融資', '')} ${percent(figure(found, 'margin-change-ratio'))}`
  }
  return found.id.endsWith('-run') ? `${name} ${figure(found, 'flow-run')} 天` : name
}

export function chipsLine(
  { found, lean }: ChipsSummary,
  /** Datasets that did not come: what is known is told, but not what it amounts to. */
  missing: readonly string[] = [],
): StateText | null {
  const of = (side: Found['side']) => found.filter((one) => one.side === side).map(phrase)
  const [up, down, rest] = [of('up'), of('down'), of('none')]
  // The side with more to say first, then what goes against it.
  const [first, second] = down.length > up.length ? [down, up] : [up, down]
  const large = [first, second].filter((side) => side.length > 0).map((side) => side.join('、'))
  const note = missing.length > 0 ? `（${missing.join('、')}沒讀到）` : ''
  if (large.length === 0 && rest.length === 0) return null
  const called = lean !== null && missing.length === 0
  const sentences: (string | { strong: string })[] = []
  if (large.length > 0) {
    if (called) sentences.push({ strong: LEANS[lean] }, `：${large.join('；但')}。`)
    else sentences.push({ strong: large.join('；但') }, '。')
  }
  if (rest.length > 0) sentences.push(`${rest.join('、')}。`)
  return note ? [...sentences, note] : sentences
}
