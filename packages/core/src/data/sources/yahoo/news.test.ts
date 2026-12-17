import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { SourceError } from '../../http/errors'
import { parseNewsRss } from './news'

const xml = readFileSync(
  new URL('../../../../tests/fixtures/yahoo/rss-2330.xml', import.meta.url),
  'utf8',
)

// The feed's shape and dates are recorded (2026-12-04 13:15 Taipei); titles, links and summaries are
// replaced with sample text, since the articles belong to their publishers.
describe('parseNewsRss (2330 feed, recorded 2026-12-04 13:15 Taipei)', () => {
  const items = parseNewsRss(xml)

  it('reads all 20 items with CDATA unwrapped', () => {
    expect(items).toHaveLength(20)
    expect(items[0]).toMatchObject({
      title: '示範新聞標題 1：台積電與供應鏈動態',
      publishedAt: Date.parse('2026-12-04T04:23:56Z'),
    })
    expect(items[0]!.url).toMatch(/^https:\/\/tw\.stock\.yahoo\.com\/news\//)
    expect(items[0]!.summary).toContain('台積電（2330）')
  })

  it('does not take the channel title for an item', () => {
    expect(items.some((item) => item.title === 'Yahoo股市 - 最新新聞')).toBe(false)
  })
})

const feed = (items: string) =>
  `<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`

describe('parseNewsRss (synthetic edge cases)', () => {
  it('decodes entities, strips markup and drops items without a valid link or date', () => {
    const items = parseNewsRss(
      feed(`
        <item><title>A &amp; B</title><link>https://x.test/1</link><pubDate>Fri, 04 Dec 2026 04:00:00 GMT</pubDate><description><![CDATA[<p>hello</p>]]></description></item>
        <item><title>no link</title><pubDate>Fri, 04 Dec 2026 04:00:00 GMT</pubDate></item>
        <item><title>bad date</title><link>https://x.test/2</link><pubDate>soon</pubDate></item>`),
    )
    expect(items).toEqual([
      {
        title: 'A & B',
        url: 'https://x.test/1',
        publishedAt: Date.parse('2026-12-04T04:00:00Z'),
        summary: 'hello',
      },
    ])
  })

  it('rejects a non-RSS response (e.g. an HTML error page)', () => {
    expect(() => parseNewsRss('<!DOCTYPE html><html></html>')).toThrow(SourceError)
  })
})
