// Packs tickside-mcp as npm would receive it, installs the tarball in an empty folder with npm,
// starts it through its bin and calls every tool against the real upstreams. Run before
// publishing: the tests import the sources, so they cannot see a package that does not install.
//
//   pnpm check:mcp-package
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, resolve } from 'node:path'

import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const PACKAGE = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8'))
const TOOL_TIMEOUT_MS = 90_000

/** Arguments for one call of each tool; a tool missing here fails the check. */
const CALLS = {
  search_instruments: { query: '台積電' },
  get_quotes: { ids: ['tse:2330', 'otc:6488', 'fut:WTX&', 'us:AAPL'] },
  get_candles: { id: 'tse:2330', period: 'd', limit: 5 },
  get_ranking: { kind: 'gainers', limit: 5 },
  get_sector_constituents: { kind: 'concept', name: '蘋果200大供應商' },
  get_group_ranking: { source: 'cmoney', limit: 5 },
  get_stock_chips: { id: 'tse:2330', days: 5 },
  get_major_holder_history: { id: 'tse:2330' },
  get_fundamentals: { id: 'tse:2330' },
  get_volume_profile: { id: 'tse:2330' },
  get_time_and_sales: { id: 'tse:2330' },
  get_shareholder_distribution_history: { id: 'tse:2330' },
  get_derivatives_positioning: {},
  get_institutional_totals: { count: 1 },
  get_put_call_history: { days: 5 },
  get_options_open_interest: {},
  get_market_overview: {},
  get_market_status: {},
}

/** What a result says when a source failed but the tool still answered with the rest. */
const DEGRADED = new Set([
  'directoryNote',
  'failedSources',
  'fallbackSources',
  'flagsUnavailable',
  'noQuote',
  'previousSessionUnavailable',
  'unavailable',
  'unknownInputs',
])

/** The signs of a failed source anywhere in a result. */
function degraded(value, found = []) {
  if (value === null || typeof value !== 'object') return found
  for (const [key, inner] of Object.entries(value)) {
    const empty = inner === null || (typeof inner === 'object' && Object.keys(inner).length === 0)
    if ((DEGRADED.has(key) && !empty) || (key === 'holidaysKnown' && inner === false))
      found.push(`${key}: ${JSON.stringify(inner)}`)
    else degraded(inner, found)
  }
  return found
}

/** What is wrong with a tool's answer; empty when it holds what was asked for. */
function faults(name, result) {
  const text = result.content[0]?.text ?? ''
  if (result.isError) return [text]
  const answer = JSON.parse(text)
  const found = degraded(answer)
  if (name === 'get_quotes' && answer.quotes.length !== CALLS.get_quotes.ids.length)
    found.push(`${answer.quotes.length} of ${CALLS.get_quotes.ids.length} quotes`)
  if (name === 'search_instruments' && !text.includes('tse:2330')) found.push('no tse:2330')
  return found
}

/** Files the packed scripts import by relative path, lazily or not, that were not packed. */
function missingImports(root, files) {
  return files
    .filter((file) => file.endsWith('.js'))
    .flatMap((file) =>
      [
        ...readFileSync(join(root, file), 'utf8').matchAll(
          /(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g,
        ),
      ]
        .map(([, path]) => posix.join(posix.dirname(file), path))
        .filter((path) => !files.includes(path)),
    )
}

/** Runs a command, showing what it printed only when it fails. */
function run(command, args, cwd) {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' })
  } catch (error) {
    throw new Error(`${command} ${args[0]} failed\n${error.stdout ?? ''}${error.stderr ?? ''}`, {
      cause: error,
    })
  }
}

async function check(dir, client, problems) {
  run('pnpm', ['pack', '--pack-destination', dir], PACKAGE)
  const tarball = join(
    dir,
    readdirSync(dir).find((name) => name.endsWith('.tgz')),
  )
  const files = run('tar', ['-tzf', tarball])
    .trim()
    .split('\n')
    .map((path) => path.replace(/^package\//, ''))
  for (const file of ['README.md', 'LICENSE', 'dist/server.js'])
    if (!files.includes(file)) problems.push(`the package lacks ${file}`)
  const extra = files.filter((f) => !/^(package\.json|README\.md|LICENSE|dist\/.+\.js)$/.test(f))
  if (extra.length > 0) problems.push(`the package has unexpected files: ${extra.join(', ')}`)

  writeFileSync(join(dir, 'package.json'), '{ "private": true }')
  run('npm', ['install', '--no-audit', '--no-fund', tarball], dir)
  // A missing lazy chunk makes no tool fail: the extended-hours price is just left out.
  for (const path of missingImports(join(dir, 'node_modules', manifest.name), files))
    problems.push(`the package lacks ${path}, which its code imports`)

  await client.connect(
    new StdioClientTransport({ command: join(dir, 'node_modules/.bin', manifest.name) }),
  )
  const reported = client.getServerVersion()?.version
  if (reported !== manifest.version)
    problems.push(`the server reports version ${reported}, package.json says ${manifest.version}`)

  const { tools } = await client.listTools()
  const names = tools.map((tool) => tool.name)
  for (const name of Object.keys(CALLS))
    if (!names.includes(name)) problems.push(`the server lacks ${name}`)
  await Promise.all(
    names.map(async (name) => {
      if (!CALLS[name]) {
        problems.push(`no call for ${name}: add one to CALLS`)
        return
      }
      const start = Date.now()
      try {
        const result = await client.callTool(
          { name, arguments: CALLS[name] },
          { timeout: TOOL_TIMEOUT_MS },
        )
        const found = faults(name, result)
        if (found.length > 0) problems.push(`${name}: ${found.join('; ')}`)
        else console.log(`ok ${name} (${Date.now() - start} ms)`)
      } catch (error) {
        problems.push(`${name}: ${error.message}`)
      }
    }),
  )
}

const problems = []
const dir = mkdtempSync(join(tmpdir(), 'tickside-mcp-'))
const client = new Client({ name: 'check-package', version: '0.0.0' })
try {
  await check(dir, client, problems)
} catch (error) {
  problems.push(error.message)
} finally {
  await client.close().catch(() => {})
  rmSync(dir, { recursive: true, force: true })
}

if (problems.length > 0) {
  console.error(problems.map((problem) => `FAILED ${problem}`).join('\n'))
  process.exit(1)
}
console.log(`${manifest.name}@${manifest.version} on Node ${process.versions.node}: ok`)
