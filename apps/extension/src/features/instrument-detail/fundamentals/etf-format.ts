import type { DistributionFrequency, EtfHolding, EtfReturn } from '@tickside/core/domain/etf'
import type { CompanyProfile } from '@tickside/core/domain/fundamentals'
import { trendClass } from '@/ui/format'

import { formatSignedRatio, shortDate } from '../chips/chips-format'

/**
 * Display rules for an ETF's 〔概況〕〔成分〕 and a stock's 「持有這檔的 ETF」 and 公司資料
 * (DESIGN.md「基本分頁」): pure, so the labels, the colouring and the bar lengths are tested
 * without a page.
 */

/** `元大證券投資信託股份有限公司` → `元大投信`; the full name stays in the hover. */
export function shortIssuer(name: string): string {
  const short = name.replace(/證券投資信託(股份)?有限公司$/, '投信')
  return short.length > 0 ? short : name
}

/**
 * The line under an ETF's name: its kind, what it follows, the issuer. An index ETF tracks its
 * benchmark; an active one tracks nothing, and a benchmark it names is only the yardstick its
 * performance is compared with (00981A: 發行量加權股價指數), so it is never 「追蹤」.
 */
export function fundLineage(profile: {
  category: string | null
  benchmark: string | null
  issuer: string | null
}): string[] {
  const active = profile.category?.includes('主動') ?? false
  const follows = active
    ? profile.benchmark
      ? `績效指標 ${profile.benchmark}`
      : '不追蹤指數'
    : profile.benchmark
      ? `追蹤${profile.benchmark}`
      : null
  return [profile.category, follows, profile.issuer ? shortIssuer(profile.issuer) : null].filter(
    (part): part is string => Boolean(part),
  )
}

const FREQUENCIES: Record<DistributionFrequency, string> = {
  monthly: '每月',
  quarterly: '每季',
  semiannual: '每半年',
  annual: '每年',
}

/** Yahoo lists no frequency for an ETF that does not distribute (00631L). */
export const distributionLabel = (frequency: DistributionFrequency | null) =>
  frequency ? FREQUENCIES[frequency] : '不配息'

const PERIOD_LABELS: Record<EtfReturn['period'], string> = {
  '1w': '近一週',
  '1m': '近一月',
  '3m': '近三月',
  '6m': '近半年',
  ytd: '今年以來',
  '1y': '近一年',
  '2y': '近兩年',
  '3y': '近三年',
  '5y': '近五年',
  '10y': '近十年',
}

export interface ReturnRow {
  key: string
  label: string
  /** 年化 after the label: two years and longer are yearly rates [推論, data-sources §16]. */
  annualized: boolean
  price: { text: string; tone: string }
  nav: { text: string; tone: string }
}

/** A return is a price move over the period, so it takes the up / down colours like a change. */
const figure = (ratio: number | null) => {
  const text = formatSignedRatio(ratio)
  // Coloured by what is shown: 0.00% reads as flat, like the company figures (fundamentals-format).
  const shown = ratio === null || text === '0.00%' ? null : ratio
  return { text, tone: trendClass(shown) }
}

export function returnRows(periods: readonly EtfReturn[]): ReturnRow[] {
  return periods.map((p) => ({
    key: p.period,
    label: PERIOD_LABELS[p.period],
    annualized: p.annualized,
    price: figure(p.price),
    nav: figure(p.nav),
  }))
}

/** A weight in a fund: `57.57%`, two decimals like Yahoo's. */
export const formatWeight = (ratio: number) => `${(ratio * 100).toFixed(2)}%`

export interface WeightRow<T> {
  item: T
  weight: string
  /**
   * Bar length as the share of the whole fund, not against the heaviest row (分價 does that): a
   * bond ETF's only industry row is 2.34% of the fund and must not draw a full bar.
   */
  width: string
}

export function weightRows<T extends { weight: number }>(items: readonly T[]): WeightRow<T>[] {
  return items.map((item) => ({
    item,
    weight: formatWeight(item.weight),
    width: `${Math.min(100, Math.max(0, item.weight * 100))}%`,
  }))
}

/** The sum of the shown weights, e.g. the top ten's share of the fund. */
export const totalWeight = (items: readonly { weight: number }[]) =>
  items.reduce((sum, item) => sum + item.weight, 0)

/**
 * A fund's size in whole 億元 for a column (0050's 24,246, a small fund's 17), so the digits line
 * up and one column never mixes 兆 and 億 or decimals; under half a 億 is `<1`.
 */
export function formatYiColumn(value: number | null): string {
  if (value === null) return '—'
  const yi = Math.round(value / 1e8)
  return yi === 0 && value > 0 ? '<1' : yi.toLocaleString('zh-TW')
}

/**
 * The day the ETF holders describe: Yahoo stamps each row (month end, data-sources §16), and the
 * latest one names the list. `12/1` in the heading; `null` with no dates at all.
 */
export function holdersDate(holders: readonly EtfHolding[]): string | null {
  const dates = holders.flatMap((holder) => (holder.date ? [holder.date] : []))
  if (dates.length === 0) return null
  return shortDate(dates.toSorted().at(-1)!)
}

/** `1987-02-21` → `1987/2/21`. */
export const fullDate = (iso: string | null) =>
  iso ? `${iso.slice(0, 4)}/${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '—'

const ENUMERATED = /^(\d+[.、．)]|[（(]\d+[)）]|[一二三四五六七八九十]+、|[A-Z]\d*[.、])/

/** Display width as a fixed-width wrap counts it: a CJK or full-width character is two. */
const widthOf = (line: string) => {
  let width = 0
  for (const char of line) width += (char.codePointAt(0) ?? 0) > 0xff ? 2 : 1
  return width
}

/** Ends mid-list or mid-clause (「LED裝飾燈、白熾裝飾燈、」), so the next line carries on. */
const CONTINUES = /[、，,；;：:（(及與和或]$/

/**
 * 主要業務 as paragraphs. Yahoo's line breaks mean two things: most companies list one business
 * per line (2603「船舶運送業、船務代理業」「貨櫃集散站經營業」), but some text is hard-wrapped at a
 * fixed width (2330「…銷售積體電路」「以及其他晶圓…」). A line joins the next only when it is cut
 * mid-clause, or when the text shows a fixed width (two or more lines within two characters of the
 * widest) and this line is one of those, not ending a sentence. An enumerated line (`1.`、`（2）`、
 * `三、`) always starts a paragraph. Latin words split across a wrap keep a space.
 */
export function businessParagraphs(text: string | null): string[] {
  if (!text) return []
  const lines = text
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter(Boolean)
  const widths = lines.map(widthOf)
  const widest = Math.max(0, ...widths)
  const full = (i: number) => widths[i]! >= widest - 4
  const fixedWidth = widths.filter((_, i) => full(i)).length >= 2
  const paragraphs: string[] = []
  lines.forEach((line, i) => {
    const last = paragraphs.at(-1)
    const previous = lines[i - 1]
    const wrapped =
      previous !== undefined &&
      !previous.endsWith('。') &&
      (CONTINUES.test(previous) || (fixedWidth && full(i - 1)))
    if (last === undefined || ENUMERATED.test(line) || !wrapped) {
      paragraphs.push(line)
    } else {
      const space = /[A-Za-z0-9,]$/.test(last) && /^[A-Za-z0-9]/.test(line) ? ' ' : ''
      paragraphs[paragraphs.length - 1] = `${last}${space}${line}`
    }
  })
  return paragraphs
}

/** Yahoo's placeholders for a missing fact (9136's chairman is 「N/A」). */
const PLACEHOLDERS = new Set(['N/A', 'NA', '-', '--', '—'])

/** A company's text fact, or `null` when Yahoo has only a placeholder. */
export const companyText = (value: string | null | undefined): string | null =>
  value && !PLACEHOLDERS.has(value.trim().toUpperCase()) ? value : null

/**
 * Whether Yahoo has any company fact to show. A preferred share (2881A), a warrant (030001) or an
 * ETN (020000) answers with every field empty: the section then says so once instead of a grid of
 * dashes.
 */
export function hasCompanyFacts(profile: CompanyProfile): boolean {
  const texts = [
    profile.chairman,
    profile.president,
    profile.spokesperson,
    profile.business,
    profile.website,
    profile.address,
    profile.phone,
    profile.auditor,
    profile.transferAgent,
    profile.nameEn,
  ]
  const figures = [
    profile.founded,
    profile.listed,
    profile.capital,
    profile.shares,
    profile.directorsHolding,
  ]
  return texts.some((text) => companyText(text) !== null) || figures.some((f) => f !== null)
}

/** A website as a link target: Yahoo sometimes gives `www.example.com` without a scheme. */
export function websiteHref(url: string | null): string | null {
  if (!url) return null
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
  try {
    return new URL(href).protocol.startsWith('http') ? href : null
  } catch {
    return null
  }
}
