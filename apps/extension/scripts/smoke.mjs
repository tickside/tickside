// Loads the built extension into Chromium, opens each extension page, and saves screenshots plus
// console errors to .output/smoke/. Run after `pnpm build`. Used to verify UI changes visually.
//
//   pnpm smoke              # popup + sidepanel at their native sizes
//   pnpm smoke --dark       # same, with prefers-color-scheme: dark
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { chromium } from 'playwright'

const OUTPUT = resolve(import.meta.dirname, '../../../.output')
const EXTENSION = join(OUTPUT, 'chrome-mv3')
const OUT = join(OUTPUT, 'smoke')
const dark = process.argv.includes('--dark')
// Popup is fixed at 400 × 560; the side panel is as wide as the user drags it.
const PAGES = [
  { name: 'popup', viewport: { width: 400, height: 560 } },
  { name: 'sidepanel', viewport: { width: 380, height: 800 } },
  { name: 'sidepanel', label: 'sidepanel-narrow', viewport: { width: 320, height: 800 } },
  { name: 'sidepanel', label: 'sidepanel-wide', viewport: { width: 640, height: 800 } },
  // The widths where four pinned tiles used to truncate prices (critique F1, 2026-12-04), and
  // the narrowest width that gets four columns (≈ the popup minus a classic Windows scrollbar).
  { name: 'sidepanel', label: 'sidepanel-360', viewport: { width: 360, height: 800 } },
  { name: 'sidepanel', label: 'sidepanel-384', viewport: { width: 384, height: 800 } },
]

// Fresh folder and per-run file names: image viewers (and agents' readers) may cache by path.
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const RUN = Date.now().toString(36)
const context = await chromium.launchPersistentContext(
  join(tmpdir(), `tickside-smoke-${Date.now()}`),
  {
    channel: 'chromium',
    headless: true,
    colorScheme: dark ? 'dark' : 'light',
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  },
)

let worker = context.serviceWorkers()[0]
let extensionId
if (worker) extensionId = new URL(worker.url()).host
if (!extensionId) {
  // No background entrypoint yet: read the id from the extensions page instead.
  const page = await context.newPage()
  await page.goto('chrome://extensions')
  extensionId = await page.evaluate(async () => {
    const items = await chrome.management.getAll()
    return items.find((item) => item.name === 'tickside')?.id
  })
  await page.close()
}
if (!extensionId) throw new Error('Extension did not load')

const report = []
for (const { name, label = name, viewport } of PAGES) {
  const page = await context.newPage()
  await page.setViewportSize(viewport)
  const errors = []
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  page.on('pageerror', (error) => errors.push(String(error)))
  const started = Date.now()
  await page.goto(`chrome-extension://${extensionId}/${name}.html`)
  await page.waitForLoadState('networkidle')
  const loadMs = Date.now() - started
  // Prices must never be cut off: pinned tiles and list prices are the reason the panel exists.
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label="置頂"] button > div:nth-of-type(2)')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim()),
  )
  for (const text of clipped) errors.push(`clipped price in the pinned strip: ${text}`)
  const file = join(OUT, `${label}${dark ? '-dark' : ''}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: label, loadMs, screenshot: file, errors })
  await page.close()
}

// A chart scrolled under the sticky detail header must stay under it: lightweight-charts gives
// its canvases z-index 2, which once painted the crosshair over the header and ate its clicks.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 380, height: 420 })
  const errors = []
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await page.waitForLoadState('networkidle')
  await page.locator('[aria-label="置頂"] button').first().click()
  await page.waitForSelector('canvas', { timeout: 15000 })
  await page.waitForTimeout(1500) // let the detail page settle its layout before measuring
  const hits = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const tab = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '走勢',
    )
    if (!canvas || !tab) return ['missing chart or tab']
    let scroller = canvas.parentElement
    while (
      scroller &&
      !(
        scroller.scrollHeight > scroller.clientHeight + 1 &&
        getComputedStyle(scroller).overflowY !== 'visible'
      )
    )
      scroller = scroller.parentElement
    scroller ??= document.scrollingElement
    scroller.scrollTop = canvas.getBoundingClientRect().top - tab.getBoundingClientRect().top + 10
    await new Promise((done) => setTimeout(done, 300))
    const r = tab.getBoundingClientRect()
    const c = canvas.getBoundingClientRect()
    if (c.top > r.top || c.bottom < r.bottom)
      return [
        `chart did not scroll under the header (chart ${c.top}–${c.bottom}, tab ${r.top}–${r.bottom})`,
      ]
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit && tab.contains(hit) ? [] : [`header tab covered by <${hit?.tagName.toLowerCase()}>`]
  })
  errors.push(...hits)
  const file = join(OUT, `detail-scrolled${dark ? '-dark' : ''}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: 'detail-scrolled', loadMs: 0, screenshot: file, errors })
  await page.close()
}

await context.close()
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2))
for (const { page, loadMs, screenshot, errors } of report) {
  console.log(`${errors.length ? '✘' : '✔'} ${page}: networkidle in ${loadMs}ms → ${screenshot}`)
  for (const error of errors) console.log(`    ${error}`)
}
process.exit(report.some((r) => r.errors.length) ? 1 : 0)
