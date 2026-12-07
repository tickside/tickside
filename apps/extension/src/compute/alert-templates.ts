import type { AlertCondition, AlertOp } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { METRICS, type MetricValue } from './alert-metrics'

/**
 * The conditions the editor offers. A template is a metric plus an operator, presented in plain
 * words with one number to fill in (and sometimes a parameter). Templates are a view over the
 * condition model: a stored condition maps back to its template by (metric, op).
 */

export type TemplateCategory = '價格' | '漲跌' | '盤中走勢' | '成交量' | '漲跌停'
export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = [
  '價格',
  '漲跌',
  '盤中走勢',
  '成交量',
  '漲跌停',
]

/** How the editor's number maps to the stored value: percent inputs are fractions, signs flip. */
export type InputUnit = 'price' | 'percent' | 'volume'

export interface TemplateParam {
  key: string
  label: string
  options: readonly number[]
  default: number
}

export interface AlertTemplate {
  id: string
  category: TemplateCategory
  /** Short label, read as a sentence with the number: `價格 ≥` 1,000. */
  label: string
  hint: string
  metric: string
  op: AlertOp
  input?: { unit: InputUnit; sign: 1 | -1; suffix?: string; default: number }
  param?: TemplateParam
}

const MINUTES: TemplateParam = {
  key: 'minutes',
  label: '分鐘',
  options: [1, 3, 5, 10, 15],
  default: 5,
}

export const TEMPLATES: readonly AlertTemplate[] = [
  {
    id: 'price-above',
    category: '價格',
    label: '價格 ≥',
    hint: '成交價漲到這個價位以上',
    metric: 'price',
    op: 'gte',
    input: { unit: 'price', sign: 1, default: 0 },
  },
  {
    id: 'price-below',
    category: '價格',
    label: '價格 ≤',
    hint: '成交價跌到這個價位以下',
    metric: 'price',
    op: 'lte',
    input: { unit: 'price', sign: 1, default: 0 },
  },
  {
    id: 'change-up',
    category: '漲跌',
    label: '漲幅 ≥',
    hint: '相對昨收的漲幅',
    metric: 'change',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'change-down',
    category: '漲跌',
    label: '跌幅 ≥',
    hint: '相對昨收的跌幅',
    metric: 'change',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 3 },
  },
  {
    id: 'surge',
    category: '漲跌',
    label: '急漲 ≥',
    hint: '最近幾分鐘內的漲幅（背景每 30 秒取樣）',
    metric: 'move',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 1 },
    param: MINUTES,
  },
  {
    id: 'plunge',
    category: '漲跌',
    label: '急跌 ≥',
    hint: '最近幾分鐘內的跌幅（背景每 30 秒取樣）',
    metric: 'move',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 1 },
    param: MINUTES,
  },
  {
    id: 'gap-up',
    category: '漲跌',
    label: '開盤跳空漲 ≥',
    hint: '開盤價相對昨收',
    metric: 'gap',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 2 },
  },
  {
    id: 'gap-down',
    category: '漲跌',
    label: '開盤跳空跌 ≥',
    hint: '開盤價相對昨收',
    metric: 'gap',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 2 },
  },
  {
    id: 'new-high',
    category: '盤中走勢',
    label: '創今日新高',
    hint: '今天的最高價又被刷新',
    metric: 'new-high',
    op: 'true',
  },
  {
    id: 'new-low',
    category: '盤中走勢',
    label: '創今日新低',
    hint: '今天的最低價又被刷新',
    metric: 'new-low',
    op: 'true',
  },
  {
    id: 'drawdown',
    category: '盤中走勢',
    label: '從今日高點回落 ≥',
    hint: '盤中移動停損：現價距今天最高價',
    metric: 'drawdown',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'rebound',
    category: '盤中走勢',
    label: '從今日低點反彈 ≥',
    hint: '現價距今天最低價',
    metric: 'rebound',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'amplitude',
    category: '盤中走勢',
    label: '振幅 ≥',
    hint: '（最高 − 最低）÷ 昨收',
    metric: 'amplitude',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 5 },
  },
  {
    id: 'volume',
    category: '成交量',
    label: '成交量 ≥',
    hint: '今天累積的成交量',
    metric: 'volume',
    op: 'gte',
    input: { unit: 'volume', sign: 1, default: 1000 },
  },
  {
    id: 'limit-up',
    category: '漲跌停',
    label: '觸及漲停',
    hint: '成交價來到漲停價',
    metric: 'at-limit-up',
    op: 'true',
  },
  {
    id: 'limit-down',
    category: '漲跌停',
    label: '觸及跌停',
    hint: '成交價來到跌停價',
    metric: 'at-limit-down',
    op: 'true',
  },
  {
    id: 'limit-up-opened',
    category: '漲跌停',
    label: '漲停打開',
    hint: '上一次檢查在漲停，這一次不在',
    metric: 'limit-up-opened',
    op: 'true',
  },
  {
    id: 'limit-up-thin',
    category: '漲跌停',
    label: '漲停委買 ≤',
    hint: '鎖在漲停時，漲停價的委買量變少（打開的前兆）',
    metric: 'limit-up-bid',
    op: 'lte',
    input: { unit: 'volume', sign: 1, default: 500 },
  },
]

export function templateOf(condition: AlertCondition): AlertTemplate | undefined {
  return TEMPLATES.find((t) => t.metric === condition.metric && t.op === condition.op)
}

export function templatesFor(ids: readonly InstrumentId[]): AlertTemplate[] {
  return TEMPLATES.filter((t) => {
    const metric = METRICS.get(t.metric)
    return metric !== undefined && ids.every((id) => metric.appliesTo(id))
  })
}

/** The stored value for what the user typed (`3` in a 跌幅 field is −0.03). */
export function toStoredValue(template: AlertTemplate, input: number): number | undefined {
  if (!template.input) return undefined
  const value = template.input.unit === 'percent' ? input / 100 : input
  return template.input.sign * value
}

/** What the editor shows for a stored value (the inverse of {@link toStoredValue}). */
export function toInputValue(template: AlertTemplate, stored: number | undefined): number | null {
  if (!template.input || stored === undefined) return null
  const value = template.input.sign * stored
  return template.input.unit === 'percent' ? Number((value * 100).toFixed(4)) : value
}

export function buildCondition(
  template: AlertTemplate,
  input: number | null,
  param?: number,
): AlertCondition {
  const condition: AlertCondition = { metric: template.metric, op: template.op }
  if (template.input && input !== null) condition.value = toStoredValue(template, input)
  if (template.param) condition.params = { [template.param.key]: param ?? template.param.default }
  return condition
}

/** Number formatting supplied by the caller (compute/ has no UI imports). */
export interface ConditionFormat {
  price: (value: number) => string
  /** A magnitude, e.g. `3.00%` for 0.03 or −0.03. */
  percent: (ratio: number) => string
  volume: (value: number) => string
}

/** Plain-language condition, e.g. `跌幅 ≥ 3.00%`, `5 分鐘急漲 ≥ 1.00%`. */
export function describeCondition(condition: AlertCondition, format: ConditionFormat): string {
  const template = templateOf(condition)
  if (!template) return `${condition.metric} ${condition.op} ${condition.value ?? ''}`.trim()
  const minutes = template.param ? condition.params?.[template.param.key] : undefined
  const label = minutes === undefined ? template.label : `${minutes} 分鐘內${template.label}`
  if (!template.input || condition.value === undefined) return label
  return `${label} ${formatInput(template, condition.value, format)}`
}

function formatInput(template: AlertTemplate, stored: number, format: ConditionFormat): string {
  switch (template.input?.unit) {
    case 'price':
      return format.price(stored)
    case 'percent': {
      // `format.percent` is a magnitude; show a sign only against the template's direction
      // (漲幅 ≥ −2%: "not down more than 2 %").
      const against = template.input.sign * stored < 0
      return `${against ? '−' : ''}${format.percent(stored)}`
    }
    case 'volume':
      return format.volume(stored)
    default:
      return String(stored)
  }
}

/** The metric's value as the notification and preview show it, e.g. `量 12,345 張`. */
export function describeValue(
  condition: AlertCondition,
  value: MetricValue,
  format: ConditionFormat,
): string | null {
  if (value === null || typeof value === 'boolean') return null
  const template = templateOf(condition)
  if (!template?.input) return null
  switch (condition.metric) {
    case 'price':
      return null // the notification always shows the price
    case 'change':
      return null // and the change
    case 'move':
      return `${condition.params?.minutes ?? 5} 分鐘 ${signed(value, format)}`
    case 'gap':
      return `開盤 ${signed(value, format)}`
    case 'drawdown':
      return `回落 ${format.percent(value)}`
    case 'rebound':
      return `反彈 ${format.percent(value)}`
    case 'amplitude':
      return `振幅 ${format.percent(value)}`
    case 'volume':
      return `量 ${format.volume(value)}`
    case 'limit-up-bid':
      return `漲停委買 ${format.volume(value)}`
    default:
      return formatInput(template, value, format)
  }
}

const signed = (ratio: number, format: ConditionFormat) =>
  `${ratio > 0 ? '+' : ratio < 0 ? '−' : ''}${format.percent(ratio)}`
