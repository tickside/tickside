import { SourceError } from '../../http/errors'

// Nuxt 2 pages carry their state as a script, not JSON:
//
//   window.__NUXT__=(function(a,b,…){a.x=…;…;return {…,dtno:{classStockOverviewMap:new Map([…])}}}("…",1,…));
//
// Values repeated in the state are hoisted into the parameters. Extension pages cannot `eval`
// (MV3 CSP), and running a page's script would be wrong anyway, so this reads it as data: it
// tokenizes the script, binds the parameters to the arguments, and parses the literal
// expressions that follow the requested property names. The statements before `return` are not
// run: they fill objects the requested values do not use (data-sources §18).

type Token =
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'name'; value: string }
  | { kind: 'punct'; value: string }

const PUNCT = new Set(['{', '}', '[', ']', '(', ')', ',', ':', ';', '.', '=', '!', '-', '+'])
const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  0: '\0',
}

const fail = (source: string, detail: string): never => {
  throw new SourceError('parse', source, `page state: ${detail}`)
}

function tokenize(script: string, source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < script.length) {
    const c = script[i]!
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') {
      i++
    } else if (c === '"' || c === "'") {
      let value = ''
      i++
      while (i < script.length && script[i] !== c) {
        if (script[i] === '\\') {
          const e = script[i + 1] ?? ''
          if (e === 'u') {
            value += String.fromCharCode(Number.parseInt(script.slice(i + 2, i + 6), 16))
            i += 6
          } else if (e === 'x') {
            value += String.fromCharCode(Number.parseInt(script.slice(i + 2, i + 4), 16))
            i += 4
          } else {
            value += ESCAPES[e] ?? e
            i += 2
          }
        } else {
          value += script[i]
          i++
        }
      }
      if (i >= script.length) fail(source, 'unterminated string')
      i++
      tokens.push({ kind: 'string', value })
    } else if (/[\d.]/.test(c) && /\d/.test(script[i + (c === '.' ? 1 : 0)] ?? '')) {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(script.slice(i, i + 40))!
      tokens.push({ kind: 'number', value: Number(match[0]) })
      i += match[0].length
    } else if (/[A-Za-z_$]/.test(c)) {
      const match = /^[\w$]+/.exec(script.slice(i, i + 200))!
      tokens.push({ kind: 'name', value: match[0] })
      i += match[0].length
    } else if (PUNCT.has(c)) {
      tokens.push({ kind: 'punct', value: c })
      i++
    } else {
      fail(source, `unexpected ${JSON.stringify(c)}`)
    }
  }
  return tokens
}

const isPunct = (token: Token | undefined, value: string) =>
  token?.kind === 'punct' && token.value === value

class Parser {
  pos = 0
  constructor(
    readonly tokens: Token[],
    readonly scope: Map<string, unknown>,
    readonly source: string,
  ) {}

  private next(): Token {
    const token = this.tokens[this.pos++]
    return token ?? fail(this.source, 'unexpected end')
  }

  private expect(value: string) {
    if (!isPunct(this.next(), value)) fail(this.source, `expected ${value}`)
  }

  /** Items up to `close`, separated by commas. */
  private list<T>(close: string, item: () => T): T[] {
    const items: T[] = []
    while (!isPunct(this.tokens[this.pos], close)) {
      items.push(item())
      if (isPunct(this.tokens[this.pos], ',')) this.pos++
      else break
    }
    this.expect(close)
    return items
  }

  /** `( expr, … )` */
  arguments(): unknown[] {
    this.expect('(')
    return this.list(')', () => this.expression())
  }

  expression(): unknown {
    const token = this.next()
    if (token.kind === 'string' || token.kind === 'number') return token.value
    if (token.kind === 'punct') {
      if (token.value === '-') return -Number(this.expression())
      if (token.value === '+') return Number(this.expression())
      if (token.value === '!') return !this.expression()
      if (token.value === '[') return this.list(']', () => this.expression())
      if (token.value === '{') {
        const entries = this.list('}', () => {
          const key = this.next()
          if (key.kind === 'punct') fail(this.source, 'bad key')
          this.expect(':')
          return [String(key.value), this.expression()] as const
        })
        return Object.fromEntries(entries)
      }
      return fail(this.source, `unexpected ${token.value}`)
    }
    switch (token.value) {
      case 'true':
        return true
      case 'false':
        return false
      case 'null':
        return null
      case 'void':
        this.expression()
        return undefined
      case 'new': {
        const kind = this.next()
        const [items = []] = this.arguments()
        if (!Array.isArray(items))
          return fail(this.source, `new ${String(kind.value)} of a non-array`)
        if (kind.value === 'Set') return new Set(items)
        if (kind.value !== 'Map') return fail(this.source, `new ${String(kind.value)}`)
        return new Map(
          items.map((pair: unknown) =>
            Array.isArray(pair) ? ([pair[0], pair[1]] as const) : fail(this.source, 'Map entry'),
          ),
        )
      }
      case 'Object': {
        // Object.create(null, { key: { value, writable, … } }): a null-prototype object.
        this.expect('.')
        const method = this.next()
        const [, descriptors] = this.arguments()
        if (method.value !== 'create') fail(this.source, `Object.${String(method.value)}`)
        if (typeof descriptors !== 'object' || descriptors === null) return {}
        return Object.fromEntries(
          Object.entries(descriptors).map(([key, d]: [string, unknown]) => [
            key,
            typeof d === 'object' && d !== null && 'value' in d ? d.value : undefined,
          ]),
        )
      }
      default:
        if (!this.scope.has(token.value)) fail(this.source, `unknown name ${token.value}`)
        return this.scope.get(token.value)
    }
  }
}

/** Index just past the bracket that closes the one at `open`. */
function skipBalanced(tokens: Token[], open: number, source: string): number {
  let depth = 0
  for (let i = open; i < tokens.length; i++) {
    const t = tokens[i]!
    if (t.kind !== 'punct') continue
    if (t.value === '{' || t.value === '[' || t.value === '(') depth++
    else if (t.value === '}' || t.value === ']' || t.value === ')') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  return fail(source, 'unbalanced brackets')
}

/**
 * The values of the properties `keys` in a page's `window.__NUXT__` state, wherever they are
 * nested (the first occurrence of each). A key that is missing is left out.
 */
export function readNuxtProperties(
  html: string,
  keys: readonly string[],
  source: string,
): Record<string, unknown> {
  const start = html.indexOf('window.__NUXT__=')
  if (start < 0) fail(source, 'no window.__NUXT__')
  const end = html.indexOf('</script>', start)
  const tokens = tokenize(html.slice(start, end < 0 ? undefined : end), source)

  const fn = tokens.findIndex((t) => t.kind === 'name' && t.value === 'function')
  if (fn < 0 || !isPunct(tokens[fn + 1], '(')) fail(source, 'not a Nuxt IIFE')
  const params: string[] = []
  let i = fn + 2
  for (; !isPunct(tokens[i], ')'); i++) {
    const t = tokens[i]!
    if (t.kind === 'name') params.push(t.value)
  }
  const bodyStart = i + 1
  if (!isPunct(tokens[bodyStart], '{')) fail(source, 'no function body')
  const bodyEnd = skipBalanced(tokens, bodyStart, source)
  if (!isPunct(tokens[bodyEnd], '(')) fail(source, 'no arguments')

  // The arguments are plain literals: they are evaluated before any parameter exists.
  const argParser = new Parser(tokens, new Map(), source)
  argParser.pos = bodyEnd
  const values = argParser.arguments()
  const scope = new Map(params.map((name, k) => [name, values[k]]))

  const found: Record<string, unknown> = {}
  for (const key of keys) {
    const at = tokens.findIndex(
      (t, k) =>
        k > bodyStart &&
        k < bodyEnd &&
        t.kind === 'name' &&
        t.value === key &&
        isPunct(tokens[k + 1], ':'),
    )
    if (at < 0) continue
    const parser = new Parser(tokens, scope, source)
    parser.pos = at + 2
    found[key] = parser.expression()
  }
  return found
}
