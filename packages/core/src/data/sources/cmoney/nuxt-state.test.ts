import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

import { describe, expect, it } from 'vitest'

import { readNuxtProperties } from './nuxt-state'

// A synthetic page in the shape of CMoney's state script (/forum/concept/C50020, as read on
// 2026-12-14): the group names and members are made up, since the grouping is CMoney's editorial
// work and the real page also carries forum members' profiles. The figures imply that day's
// TAIEX move, +0.58%. `pnpm test:live` reads the real page,
// hundreds of groups in a ~1 MB script.
const page = readFileSync(
  new URL('../../../../tests/fixtures/cmoney/concept-page-state.html', import.meta.url),
  'utf8',
)

const NUXT = '__NUXT__'
const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
/** A Map from any realm (the vm context has its own `Map`). */
const isMap = (value: unknown): value is Map<unknown, unknown> =>
  Object.prototype.toString.call(value) === '[object Map]'

/**
 * What a browser would get by running the script, as the oracle (in this test only, on a
 * recorded fixture): the page's `state.dtno`.
 */
function runScript(html: string): unknown {
  const start = html.indexOf(`window.${NUXT}=`)
  const context = { window: {} }
  runInNewContext(html.slice(start, html.indexOf('</script>', start)), context)
  return field(field(field(context.window, NUXT), 'state'), 'dtno')
}

const KEYS = ['classStockSortDataMap', 'classStockOverviewMap'] as const

describe('readNuxtProperties', () => {
  it('reads the same values as running the recorded script', () => {
    const read = readNuxtProperties(page, KEYS, 'cmoney')
    const dtno = runScript(page)
    for (const key of KEYS) {
      const ours = read[key]
      const theirs = field(dtno, key)
      if (!(ours instanceof Map) || !isMap(theirs)) throw new Error(`${key} not a Map`)
      expect(ours.size).toBeGreaterThan(5)
      // The vm context has its own Map and Object, so compare the entries as plain JSON.
      expect(JSON.stringify([...ours])).toBe(JSON.stringify([...theirs]))
    }
  })

  it('binds parameters, reads escapes, minified literals and null-prototype objects', () => {
    const html =
      '<script>window.__NUXT__=(function(a,b,c){a.x=1;return {s:{m:new Map([[a,{n:b,u:"\\u002Fx\\n"}]]),' +
      'f:[!0,!1,void 0,-.5,1e3,null],o:Object.create(null,{k:{writable:true,value:c}})}}}("id","名",-2));</script>'
    expect(readNuxtProperties(html, ['m', 'f', 'o', 'absent'], 'cmoney')).toEqual({
      m: new Map([['id', { n: '名', u: '/x\n' }]]),
      f: [true, false, undefined, -0.5, 1000, null],
      o: { k: -2 },
    })
  })

  it('fails as a parse error on what it does not read, instead of guessing', () => {
    expect(() => readNuxtProperties('<html></html>', ['m'], 'cmoney')).toThrow(/window\.__NUXT__/)
    const call = '<script>window.__NUXT__=(function(a){return {m:fetch(a)}}(1));</script>'
    expect(() => readNuxtProperties(call, ['m'], 'cmoney')).toThrow(/unknown name fetch/)
  })
})
