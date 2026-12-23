import { CHIP_DAYS } from '@tickside/core/compute/stock-features/history'
import type { Found, FoundFact } from '@tickside/core/compute/stock-features/find'
import type { RelativeMove } from '@tickside/core/compute/relative-move'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import { formatMagnitude } from '@/ui/format'

/**
 * A feature in words (ADR 0027): what happened, compared with what, and how unusual that is;
 * never whether it is good. One without its own wording here reads as its name and its figures.
 */
export interface FeatureText {
  /** For a line shared with other stocks. */
  brief: string
  /** What happened. */
  title: string
  /** Compared with what; a line break between two parts if long. */
  detail: string
}

export interface TextContext {
  /** The market is trading, so a side of an average or the size of a move is not final. */
  open?: boolean
  against?: RelativeMove | null
  /** Whether the price scale changed in the last `days` days: its past prices are then not the chart's. */
  isAdjusted?: (days: number) => boolean
  /** Newest first. */
  revenue?: readonly MonthlyRevenue[]
}

/** Below this a market, or what was to be expected, went nowhere. */
const DRIFT = 0.003
const signed = (ratio: number) =>
  Math.abs(ratio) < 0.00005
    ? '平盤'
    : `${ratio > 0 ? '漲' : '跌'} ${formatMagnitude(Math.abs(ratio))}`
const times = (value: number) => value.toFixed(1)
const count = (value: number) => Math.abs(value).toLocaleString('en-US')
const lots = (value: number) => `${count(value)} 張`
const percent = (ratio: number) => `${(Math.abs(ratio) * 100).toFixed(1)}%`

/** NT$ in 億, or 萬 for a small company. */
const money = (value: number) =>
  Math.abs(value) >= 1e8
    ? `${(value / 1e8).toFixed(1)} 億元`
    : `${Math.round(value / 1e4).toLocaleString('en-US')} 萬元`

const FORMATS: Readonly<Record<FoundFact['unit'], (value: number) => string>> = {
  price: (value) => value.toFixed(2),
  lots,
  days: (value) => `${count(value)} 天`,
  weeks: (value) => `${count(value)} 週`,
  times: (value) => `${times(Math.abs(value))} 倍`,
  ratio: percent,
  money,
  index: (value) => value.toFixed(1),
}
const plain = ({ facts }: Found) =>
  facts
    .flatMap(({ label, unit, value }) =>
      value === null ? [] : [`${label} ${FORMATS[unit](value)}`],
    )
    .join('，')

/** The move the usual ties to market and sector would have given, as one reads it. */
const expectedText = (ratio: number) =>
  Math.abs(ratio) < 0.0005
    ? '大約不漲不跌'
    : `大約會${ratio > 0 ? '漲' : '跌'} ${(Math.abs(ratio) * 100).toFixed(1)}%`

/** How a move differs from the usual one: short of it, the other way, or further. */
function relativeTitle(ratio: number, { market, peers, expected, excess }: RelativeMove): string {
  const move = signed(ratio)
  if (move === '平盤') return `平盤 平常會${excess > 0 ? '跌' : '漲'}`
  if (ratio * excess < 0) return `只${move}`
  if (ratio * expected <= 0) {
    // Against the market itself, unless this one usually goes against it (an inverse ETF).
    const around = market ?? peers ?? 0
    if (Math.abs(around) >= DRIFT && ratio * around < 0) return `逆勢${move}`
    if (Math.abs(expected) >= DRIFT) return `反而${move}`
  }
  return `${move} 特別${excess > 0 ? '強' : '弱'}`
}

function relativeText(ratio: number, move: RelativeMove): FeatureText {
  const { market, peers, expected } = move
  const title = relativeTitle(ratio, move)
  const index = move.index === 'otc:o00' ? '櫃買指數' : '大盤'
  const around = [
    ...(market === null ? [] : [`${index}${signed(market)}`]),
    ...(peers === null ? [] : [`${move.sector}同族群${signed(peers)}`]),
  ].join('，')
  return {
    brief: title,
    title,
    detail: `${around}\n照它平常的反應${expectedText(expected)}，這次差距是平常的 ${times(move.times)} 倍`,
  }
}

function revenueText(found: Found, months: readonly MonthlyRevenue[]): FeatureText {
  const latest = months[0]
  if (!latest) return { brief: found.name, title: found.name, detail: plain(found) }
  const growth =
    latest.yoy === null ? '' : `，年${latest.yoy < 0 ? '減' : '增'} ${percent(latest.yoy)}`
  return {
    brief: found.name,
    title: `${Number(latest.month.slice(5))} 月營收創近 ${Math.floor(months.length / 12)} 年新高`,
    detail: `${money(latest.revenue)}${growth}`,
  }
}

/** Every day asked for is in the run, so it may have begun earlier. */
const orMore = (days: number) => (Math.abs(days) >= CHIP_DAYS ? '以上' : '')

const same = (title: string, detail: string): FeatureText => ({ brief: title, title, detail })

export function featureText(
  found: Found,
  { open = false, against = null, isAdjusted = () => false, revenue = [] }: TextContext = {},
): FeatureText {
  const { id, name, slots } = found
  const of = (metric: string) => found.facts.find((fact) => fact.metric === metric)?.value ?? null

  if (found.family === 'move') {
    const ratio = of('relative-ratio')
    if (ratio !== null && against) return relativeText(ratio, against)
    const [change, size] = [of('change'), of('change-times')]
    if (change !== null && size) {
      const usual = percent(change / size)
      return same(signed(change), `它平常一天漲跌約 ${usual}，這次是 ${times(Math.abs(size))} 倍`)
    }
  }
  if (id === 'ma-cross-up' || id === 'ma-cross-down') {
    const up = id === 'ma-cross-up'
    const line = name.replace(/^(站上|跌破)/, '')
    return same(
      `${open ? '盤中' : ''}${name}`,
      `之前至少 ${slots.held} 天都在${line}（${slots.days} 日均線）${up ? '之下' : '之上'}`,
    )
  }
  if (id === 'new-high' || id === 'new-low') {
    const note = isAdjusted(Number(slots.days)) ? '（還原除權息後）' : ''
    return same(name, `${plain(found)}${note}`)
  }
  if (id === 'volume-surge') {
    const size = times(of('volume-times') ?? 0)
    return {
      brief: `量 ${size} 倍`,
      title: `成交量${open ? '已經' : ''}是平常的 ${size} 倍`,
      detail: `和近 ${slots.days} 天的平均比`,
    }
  }
  const run = of('flow-run')
  const net = of('flow')
  if (id.endsWith('-run') && run !== null) {
    const total = of('flow-run-lots')
    const trade = run > 0 ? '買' : '賣'
    return {
      brief: name,
      title: `${name} ${count(run)} 天${orMore(run)}`,
      detail: total === null ? '' : `這段期間共${trade}超 ${lots(total)}`,
    }
  }
  if (id.endsWith('-turn') && run !== null && net !== null) {
    const before = run > 0 ? '買超' : '賣超'
    return {
      brief: `${name}超`,
      title: `${name}超 ${lots(net)}`,
      detail: `之前連續${before} ${count(run)} 天${orMore(run)}`,
    }
  }
  if (id.endsWith('-record') && net !== null) {
    const who = `${name.replace(/大[買賣]$/, '')}${net > 0 ? '買超' : '賣超'}`
    return {
      brief: `${who} ${slots.days} 日最大`,
      title: `${who} ${lots(net)}`,
      detail: `近 ${slots.days} 天單日買賣超最大的一次`,
    }
  }
  if (id === 'margin-surge' || id === 'margin-drop') {
    const up = id === 'margin-surge'
    return {
      brief: `融資 ${slots.days} 天大${up ? '增' : '減'}`,
      title: `融資 ${slots.days} 天${up ? '增加' : '減少'} ${lots(of('margin-change') ?? 0)}`,
      detail: '近 60 天增減最大的一次',
    }
  }
  if (id === 'revenue-record') return revenueText(found, revenue)
  return same(name, plain(found))
}

const LARGE_MOVE = 0.03
/** The tag itself: the name alone, its figures are a press away (owner 2026-12-23). */
export function tagText({ id, name, facts }: Found): string {
  if (id !== 'big-rise' && id !== 'big-fall') return name
  // Rare for a bond ETF can be 0.3%: only a move that is large in itself is called so.
  const change = facts.find((fact) => fact.metric === 'change')?.value ?? 0
  if (Math.abs(change) >= LARGE_MOVE) return name
  return change > 0 ? '漲幅少見' : '跌幅少見'
}
