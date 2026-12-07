// Fails when the JS/CSS an extension page loads up front exceeds its gzip budget.
// Budgets and rationale: docs/architecture/performance.md. Run after `pnpm build`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const OUT = join(import.meta.dirname, '../../../.output/chrome-mv3')
// A tripwire for accidental heavy imports (e.g. the chart library), not a target: docs/architecture/performance.md.
const BUDGET_KB = { popup: 150, sidepanel: 150 }

let failed = false
for (const [page, budget] of Object.entries(BUDGET_KB)) {
  const html = readFileSync(join(OUT, `${page}.html`), 'utf8')
  const assets = [...html.matchAll(/(?:src|href)="\/?([^"]+\.(?:js|css))"/g)].map((m) => m[1])
  let total = 0
  const rows = assets.map((asset) => {
    const size = gzipSync(readFileSync(join(OUT, asset))).length
    total += size
    return `    ${(size / 1024).toFixed(1).padStart(7)} KB  ${asset}`
  })
  const totalKb = total / 1024
  const ok = totalKb <= budget
  failed ||= !ok
  console.log(`${ok ? '✔' : '✘'} ${page}: ${totalKb.toFixed(1)} KB gzip (budget ${budget} KB)`)
  console.log(rows.join('\n'))
}

if (failed) {
  console.error(
    '\nInitial bundle over budget. Lazy-load the new code or raise the budget with a reason.',
  )
  process.exit(1)
}
