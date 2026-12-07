import { z } from 'zod/mini'

import { parseInstrumentId, type InstrumentId } from '../../../domain/instrument'
import type { NewsItem } from '../../../domain/news'

import { SourceError } from '../../http/errors'
import { requestText } from '../../http/request'
import { YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §3 — RSS 2.0, 20 latest items for a Taiwan stock or ETF.
const itemSchema = z.object({
  title: z.string().check(z.minLength(1)),
  url: z.string().check(z.startsWith('https://')),
  publishedAt: z.number().check(z.positive()),
  summary: z.string(),
})

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** Text of `<tag>…</tag>`, CDATA unwrapped and entities decoded; `''` when absent. */
function tagText(xml: string, tag: string): string {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml)
  if (!match) return ''
  const raw = match[1]!.trim()
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(raw)
  const text = cdata
    ? cdata[1]!
    : raw.replace(/&(\w+);/g, (all, name: string) => ENTITIES[name] ?? all)
  return (
    text
      .replace(/<[^>]*>/g, '')
      // Only ASCII whitespace collapses: headlines use the ideographic space (U+3000) as a separator.
      .replace(/[ \t\r\n]+/g, ' ')
      .trim()
  )
}

/**
 * Regex-based on purpose: `DOMParser` does not exist in service workers, and the data layer must
 * run there too. Items that fail validation are dropped rather than failing the whole feed.
 */
export function parseNewsRss(xml: string): NewsItem[] {
  if (!/<rss[\s>]/.test(xml)) throw new SourceError('parse', YAHOO_SOURCE, 'response is not RSS')
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
    const parsed = itemSchema.safeParse({
      title: tagText(item!, 'title'),
      url: tagText(item!, 'link'),
      publishedAt: Date.parse(tagText(item!, 'pubDate')),
      summary: tagText(item!, 'description'),
    })
    return parsed.success ? [parsed.data] : []
  })
}

export async function fetchYahooNews(id: InstrumentId, signal?: AbortSignal): Promise<NewsItem[]> {
  const { code } = parseInstrumentId(id)
  const xml = await requestText(`https://tw.stock.yahoo.com/rss?s=${encodeURIComponent(code)}`, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return parseNewsRss(xml)
}
