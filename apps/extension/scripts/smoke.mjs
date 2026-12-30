// Loads the built extension into Chromium, opens each extension page, and saves screenshots plus
// console errors to .output/smoke/. Run after `pnpm build`. Used to verify UI changes visually.
//
//   pnpm smoke              # popup + sidepanel at their native sizes
//   pnpm smoke --dark       # same, with prefers-color-scheme: dark
//   pnpm smoke --work       # same, in work mode (低調模式, settings.workMode); combines with --dark
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { chromium } from 'playwright'

const OUTPUT = resolve(import.meta.dirname, '../../../.output')
const EXTENSION = join(OUTPUT, 'chrome-mv3')
const OUT = join(OUTPUT, 'smoke')
const dark = process.argv.includes('--dark')
const work = process.argv.includes('--work')
/** File name suffix of a run's screenshots. */
const SUFFIX = `${dark ? '-dark' : ''}${work ? '-work' : ''}`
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
    return items.find((item) => item.name.startsWith('tickside'))?.id
  })
  await page.close()
}
if (!extensionId) throw new Error('Extension did not load')

/** Writes extension storage from the popup, once the popup's own first writes have settled. */
async function seedStorage(area, items) {
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  await page.waitForTimeout(1000)
  await page.evaluate(([where, values]) => chrome.storage[where].set(values), [area, items])
  await page.close()
}
const ALL_HINTS = ['side-panel', 'pin', 'zone-expand']
// The pages below are checked as they are: the first-run tour and the hints (ADR 0023) are over,
// and get their own run at the end.
await seedStorage('sync', { onboarding: { v: 1, tourDone: true, hintsSeen: ALL_HINTS } })
// Work mode is kept per device (settings-storage.ts `work`).
if (work) await seedStorage('local', { work: { v: 1, workMode: true } })

/**
 * Only `main` and the detail zones scroll. A taller document means something escaped its scroll
 * region (an absolutely positioned descendant of a scroller that is not positioned, as `sr-only`
 * labels are): the panel then shows a second, outer scrollbar (frontend.md「捲動區」).
 */
const documentOverflow = (page) =>
  page.evaluate(() => {
    const root = document.documentElement
    return root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1
      ? [
          `the document scrolls (${root.scrollWidth}×${root.scrollHeight} in ${root.clientWidth}×${root.clientHeight})`,
        ]
      : []
  })

/**
 * The rule behind it, whatever the page shows: a `sr-only` label at the bottom of a tall block in
 * `main` must stay inside `main`. Lists that happen to wrap theirs in a positioned cell would hide
 * a `main` that is not positioned; this probe does not depend on them.
 */
const escapeProbe = (page) =>
  page.evaluate(() => {
    const main = document.querySelector('main')
    if (!main) return ['no main']
    const block = document.createElement('div')
    block.style.height = '3000px'
    const label = document.createElement('span')
    label.className = 'sr-only'
    label.textContent = 'probe'
    block.append(label)
    main.append(block)
    const root = document.documentElement
    const escaped = root.scrollHeight > root.clientHeight + 1
    block.remove()
    return escaped ? ['a sr-only label at the bottom of main grows the document'] : []
  })

/** Where `one` is, from the top. */
const topOf = async (one) => Math.round((await one.boundingBox()).y)

/** No requests for a moment; or, when a source hangs (as TWSE's TWT49U does some days), long enough. */
const settled = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

const report = []
for (const { name, label = name, viewport } of PAGES) {
  const page = await context.newPage()
  await page.setViewportSize(viewport)
  const errors = []
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  page.on('pageerror', (error) => errors.push(String(error)))
  const started = Date.now()
  await page.goto(`chrome-extension://${extensionId}/${name}.html`)
  await settled(page)
  const loadMs = Date.now() - started
  // Prices must never be cut off: pinned tiles and list prices are the reason the panel exists.
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label="釘選區"] button > div:nth-of-type(2)')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim()),
  )
  for (const text of clipped) errors.push(`clipped price in the pinned strip: ${text}`)
  errors.push(...(await documentOverflow(page)), ...(await escapeProbe(page)))
  const file = join(OUT, `${label}${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: label, loadMs, screenshot: file, errors })
  await page.close()
}

// The detail page (ADR 0017): two zones under the header, each with its own row of tabs, filling
// the page without scrolling it; both zones keep a usable height in the popup.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 400, height: 560 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  await settled(page)
  await page.locator('[aria-label="釘選區"] button').first().click()
  await page.waitForSelector('[aria-label="下半區分頁"]', { timeout: 15000 })
  await page.waitForTimeout(1500) // let the zones measure the page and the chart draw
  const problems = await page.evaluate(() => {
    const out = []
    const main = document.querySelector('main')
    if (main && main.scrollHeight > main.clientHeight + 1)
      out.push('the detail page scrolls as a whole')
    const panels = [...document.querySelectorAll('section[aria-label$="區"] > [role="tabpanel"]')]
    if (panels.length !== 2) out.push(`expected two zones, found ${panels.length}`)
    for (const panel of panels) {
      const height = panel.getBoundingClientRect().height
      if (height < 150) out.push(`a zone is only ${Math.round(height)} px tall`)
    }
    return out
  })
  errors.push(...problems, ...(await documentOverflow(page)))
  const file = join(OUT, `detail${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: 'detail', loadMs: 0, screenshot: file, errors })
  await page.close()
}

// A pushed page with a long list (上市半導體, ~96 rows with `sr-only` labels): the document must
// not scroll, and scrolled to the bottom the page header and the list header still stick, one
// under the other.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 380, height: 800 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await settled(page)
  await page.getByRole('button', { name: '類股', exact: true }).first().click()
  await page.getByRole('button', { name: '上市', exact: true }).first().click()
  await page
    .getByRole('button', { name: /^半導體/ })
    .first()
    .click({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelectorAll('main li').length > 30, null, {
    timeout: 20000,
  })
  await page.evaluate(() => {
    const main = document.querySelector('main')
    main.scrollTop = main.scrollHeight
  })
  await page.waitForTimeout(300)
  errors.push(...(await documentOverflow(page)))
  const problems = await page.evaluate(() => {
    const out = []
    const main = document.querySelector('main').getBoundingClientRect()
    const header = document.querySelector('main header')?.getBoundingClientRect()
    const listHeader = [...document.querySelectorAll('main div.sticky')]
      .at(-1)
      ?.getBoundingClientRect()
    if (!header || Math.abs(header.top - main.top) > 1) out.push('the page header scrolled away')
    if (!listHeader || !header || Math.abs(listHeader.top - header.bottom) > 1)
      out.push('the list header is not right under the page header')
    return out
  })
  errors.push(...problems)
  const file = join(OUT, `sector-scrolled${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: 'sector-scrolled', loadMs: 0, screenshot: file, errors })
  await page.close()
}

// 選股 (ADR 0030, 0031) on a first visit: the five sections fit the narrowest footer, the whole
// market comes in and something is found with its chart painted; then a line drawn by hand.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 320, height: 800 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  const shoot = async (label, loadMs = 0) => {
    const file = join(OUT, `${label}${SUFFIX}-${RUN}.png`)
    await page.screenshot({ path: file })
    report.push({ page: label, loadMs, screenshot: file, errors: errors.splice(0) })
  }
  // Nothing in the footer or across the section may be cut off or pushed out, at any width.
  const checkWidth = async (width) => {
    await page.setViewportSize({ width, height: 800 })
    await page.waitForTimeout(200)
    const problems = await page.evaluate(() => {
      const out = []
      const footer = document.querySelector('footer')
      for (const el of footer.querySelectorAll('button, span')) {
        if (el.getBoundingClientRect().width < 2) continue
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')
          out.push(`cut off in the footer: ${el.textContent.trim()}`)
        if (el.getBoundingClientRect().right > innerWidth + 1)
          out.push(`outside the footer: ${el.textContent.trim()}`)
      }
      const main = document.querySelector('main')
      if (main.scrollWidth > main.clientWidth + 1) out.push('選股 is wider than the panel')
      return out
    })
    for (const problem of [...problems, ...(await documentOverflow(page))])
      errors.push(`at ${width} px: ${problem}`)
  }
  const started = Date.now()
  await page.locator('footer nav button').nth(2).click()
  const rows = page.locator('[aria-label="符合的股票"] li')
  await rows
    .first()
    .waitFor({ timeout: 90_000 })
    .catch(() => errors.push('選股 found nothing within 90 seconds'))
  const loadMs = Date.now() - started
  await page.waitForTimeout(500)
  const painted = await page.evaluate(() => {
    const canvas = document.querySelector('[aria-label="符合的股票"] li canvas')
    if (!canvas?.width) return false
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    return data.some((value) => value > 0)
  })
  if (!painted) errors.push('the first result has no chart')
  for (const width of [640, 384, 360, 320]) await checkWidth(width)
  await shoot('screen', loadMs)

  await page.getByRole('button', { name: /^要找的型態/ }).click()
  await page.waitForTimeout(200)
  await shoot('screen-patterns')
  await page.keyboard.press('Escape')

  // The conditions: those picked and all there are on one page, adjusted in one place under them.
  await page.locator('[data-conditions]').click()
  await page.locator('[data-open]').first().click()
  const lots = page.getByRole('group', { name: '每天至少幾張' })
  await lots.getByRole('button', { name: '自己填' }).click()
  await lots.locator('input').fill('800')
  await lots.locator('input').press('Enter')
  // In a field Esc only leaves it; on the page it goes back.
  await page.keyboard.press('Escape')
  if (!(await lots.isVisible())) errors.push('Esc in a number left the page of conditions')
  const kinds = page.getByRole('radiogroup', { name: '條件分類' })
  const toKind = async (name) => {
    await kinds.getByRole('radio', { name: new RegExp(`^${name}`) }).click()
    await page.waitForTimeout(150)
  }
  // More than there is room for, of several kinds: the ten that rise of 指標 and 價格.
  for (const kind of ['指標', '價格']) {
    await toKind(kind)
    for (let i = 0; i < 5; i++)
      await page
        .locator('main [role=checkbox][data-pick]')
        .nth(i * 2)
        .click()
  }
  const chips = page.locator('[data-chip]')
  /** What is cut off, or cannot be scrolled out from behind what is fixed under it. */
  const hidden = () =>
    page.evaluate(() => {
      const out = [...document.querySelectorAll('main [data-name]')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => `cut off: ${el.textContent}`)
      const main = document.querySelector('main')
      if (main.scrollHeight > main.clientHeight + 1) out.push('the page scrolls as a whole')
      const bar = document.querySelector('[data-done]').getBoundingClientRect()
      if (bar.bottom > main.getBoundingClientRect().bottom) out.push('看結果 is out of view')
      const list = document.querySelector('[data-list]')
      if (list.offsetHeight < 110) out.push(`the list is ${list.offsetHeight} px tall`)
      const scrolled = {
        'the list': list,
        'the settings': document.querySelector('#condition-settings'),
      }
      for (const [name, own] of Object.entries(scrolled)) {
        if (!own) continue
        const before = own.scrollTop
        own.scrollTop = own.scrollHeight
        const box = own.getBoundingClientRect()
        const last = [...own.querySelectorAll('button, input')].at(-1)?.getBoundingClientRect()
        if (last && last.bottom > box.bottom + 1) out.push(`the end of ${name} cannot be reached`)
        own.scrollTop = before
      }
      return out
    })
  for (const [width, height] of [
    [640, 800],
    [400, 560],
    [320, 800],
  ]) {
    const at = `the conditions at ${width}`
    await page.setViewportSize({ width, height })
    // What is pressed stays under the pointer, and so do the settings, whichever they are of.
    await toKind('已選')
    const picked = page.locator('[data-open]')
    if ((await picked.first().getAttribute('aria-expanded')) !== 'true')
      await picked.first().click()
    await page.waitForTimeout(150)
    const strip = await topOf(page.locator('[data-tune]'))
    // Between the two at the top, which are in view all along.
    for (const i of [1, 0, 1]) {
      const before = await topOf(picked.nth(i))
      await picked.nth(i).click()
      await page.waitForTimeout(100)
      const moved = (await topOf(picked.nth(i))) - before
      if (moved !== 0) errors.push(`${at}: a row pressed moved ${moved} px`)
      if ((await picked.nth(i).getAttribute('aria-expanded')) !== 'true')
        errors.push(`${at}: a row pressed is not the one adjusted`)
    }
    for (const i of [2, 1, 6, 10]) {
      const left = await chips.nth(i).evaluate((chip) => {
        const own = chip.closest('ul')
        const [box, view] = [chip.getBoundingClientRect(), own.getBoundingClientRect()]
        return box.left >= view.left && box.right <= view.right ? box.left : null
      })
      await chips.nth(i).click()
      await page.waitForTimeout(100)
      const now = await chips.nth(i).evaluate((chip) => {
        const [box, view] = [chip, chip.closest('ul')].map((el) => el.getBoundingClientRect())
        return { left: box.left, seen: box.left >= view.left - 1 && box.right <= view.right + 1 }
      })
      if (!now.seen) errors.push(`${at}: the one adjusted is out of view in its line`)
      if (left !== null && Math.abs(now.left - left) > 1)
        errors.push(`${at}: a name pressed moved sideways`)
      const moved = (await topOf(page.locator('[data-tune]'))) - strip
      if (moved !== 0) errors.push(`${at}: the settings moved ${moved} px`)
    }
    // No name may be cut off nor out of reach, whichever kind is on the page.
    for (const kind of await kinds.getByRole('radio').all()) {
      await kind.click()
      await page.waitForTimeout(150)
      const name = (await kind.textContent()).trim()
      for (const problem of await hidden()) errors.push(`${at}, ${name}: ${problem}`)
      if ((await topOf(page.locator('[data-tune]'))) !== strip)
        errors.push(`${at}, ${name}: the settings moved`)
    }
    await checkWidth(width)
    await page.setViewportSize({ width, height })
    if (width === 400) {
      // As tall as it is pulled, by hand or by key, within what leaves some of the list.
      const pull = page.locator('[data-pull]')
      const tall = () => page.locator('#condition-settings').evaluate((el) => el.offsetHeight)
      const box = await pull.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2, 60, { steps: 5 })
      await page.mouse.up()
      const most = await tall()
      for (const problem of await hidden()) errors.push(`${at}, pulled up: ${problem}`)
      await pull.press('ArrowDown')
      if ((await tall()) !== most - 16)
        errors.push(`${at}: ↓ left it ${await tall()} of ${most} px`)
      await pull.press('Home')
      if ((await tall()) !== 72) errors.push(`${at}: Home left it ${await tall()} px tall`)
      await pull.press('End')
      if ((await tall()) !== most) errors.push(`${at}: End left it ${await tall()} of ${most} px`)
      await page.locator('[data-tune]').click()
      await page.locator('[data-tune]').click()
      if ((await tall()) !== most) errors.push(`${at}: it did not open as tall as it was left`)
      await toKind('籌碼')
      await shoot('screen-conditions-popup')
      await pull.press('Home')
      for (let i = 0; i < 5; i++) await pull.press('ArrowUp')
      if ((await tall()) !== Math.min(most, 72 + 5 * 16))
        errors.push(`${at}: ↑ five times left it ${await tall()} px tall`)
      // Where it was scrolled to is there again on the way back, and not under another kind.
      const list = page.locator('[data-list]')
      const down = () => list.evaluate((el) => Math.round(el.scrollTop))
      await toKind('價格')
      await list.evaluate((el) => el.scrollTo(0, 90))
      const was = await down()
      if (was === 0) errors.push(`${at}: 價格 does not scroll`)
      await page.locator('[data-tune]').focus()
      await page.keyboard.press('Alt+ArrowLeft')
      await page.locator('[data-conditions]').waitFor({ timeout: 5_000 })
      await page.keyboard.press('Alt+ArrowRight')
      await list.waitFor({ timeout: 5_000 })
      await page.waitForTimeout(400)
      if ((await down()) !== was)
        errors.push(`${at}: come back to at ${await down()} px, left at ${was}`)
      await toKind('指標')
      await page.waitForTimeout(100)
      if ((await down()) !== 0) errors.push(`${at}: another kind begins ${await down()} px down`)
    }
  }
  await toKind('已選')
  await shoot('screen-conditions')
  await page.locator('[data-tune]').click()
  await toKind('均線')
  await page.waitForTimeout(500)
  await shoot('screen-conditions-kind')
  // `/` looks among the conditions here, not among the stocks.
  await page.keyboard.press('/')
  await page.keyboard.type('外資')
  await page.waitForTimeout(500)
  if (!(await page.getByRole('checkbox', { name: /^外資連買/ }).isVisible()))
    errors.push('/ and a word did not find a condition')
  for (const problem of await hidden()) errors.push(`searching: ${problem}`)
  await shoot('screen-conditions-search')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await toKind('已選')
  await page.getByRole('button', { name: '全部拿掉' }).click()
  await toKind('成交量')
  await page.getByRole('checkbox', { name: /成交熱絡/ }).click()
  // Once, from whichever kind.
  await page.keyboard.press('Escape')
  await page.locator('[data-conditions]').waitFor({ timeout: 5_000 })

  await page.getByRole('button', { name: '自己畫' }).click()
  const pad = await page.locator('svg[aria-label^="畫型態"]').boundingBox()
  const line = [
    [0.1, 0.8],
    [0.35, 0.1],
    [0.6, 0.6],
    [0.95, 0.2],
  ].map(([x, y]) => [pad.x + x * pad.width, pad.y + (1 - y) * pad.height])
  await page.mouse.move(...line[0])
  await page.mouse.down()
  for (const [x, y] of line.slice(1)) await page.mouse.move(x, y, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const points = await page.locator('svg[aria-label^="畫型態"] [role="slider"]').count()
  if (points !== 4) errors.push(`a line of four turns was kept as ${points} points`)
  await checkWidth(380)
  await shoot('screen-drawn')

  // Nobody goes up and down like this: whoever comes nearest is listed, not nothing.
  const zigzag = Array.from({ length: 10 }, (_, i) => [
    pad.x + (0.05 + i * 0.1) * pad.width,
    pad.y + (i % 2 ? 0.15 : 0.85) * pad.height,
  ])
  await page.mouse.move(...zigzag[0])
  await page.mouse.down()
  for (const [x, y] of zigzag.slice(1)) await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
  // Not before the whole market has been looked at.
  await page
    .getByText('最接近的是這')
    .first()
    .waitFor({ state: 'attached', timeout: 60_000 })
    .catch(() => errors.push('a line like nobody lists nobody'))
  await shoot('screen-closest')

  // Nothing to open where the closes could not be had: said above already.
  if ((await rows.count()) > 0) {
    // On the chart it was found on, whichever tab was last in use.
    await rows.first().click()
    const tab = page.getByRole('tab', { name: '技術' })
    await tab.waitFor({ timeout: 10_000 }).catch(() => {})
    if ((await tab.getAttribute('aria-selected')) !== 'true')
      errors.push('a stock found does not open on its chart')
    // Another tab picked is the one to come back to.
    await page.getByRole('tab', { name: '籌碼' }).click()
    await page.keyboard.press('Alt+ArrowLeft')
    await page.keyboard.press('Alt+ArrowRight')
    await tab.waitFor({ timeout: 10_000 }).catch(() => {})
    if ((await tab.getAttribute('aria-selected')) === 'true')
      errors.push('a stock found goes back to its chart though another tab was picked')
    await shoot('screen-opened')
  }
  await page.close()
}

// Every custom column at once in the narrowest panel: the columns scroll sideways inside the
// table, never the page; the name column keeps its 5rem and stays put, and the header follows.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 320, height: 800 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await page.getByRole('button', { name: '自選', exact: true }).first().click()
  const stored = await page.evaluate(
    async () => (await chrome.storage.sync.get('settings')).settings,
  )
  await page.evaluate(async (settings) => {
    const columns = ['sparkline', 'price', 'change', 'volume', 'open', 'high', 'low', 'prevClose']
    columns.push('amplitude', 'avgPrice', 'outsideShare', 'prevVolume', 'volumeRatio')
    columns.push('ma20Gap', 'return5d', 'range52w')
    await chrome.storage.sync.set({
      settings: { v: 1, ...settings, watchlistView: 'custom', watchlistColumns: columns },
    })
  }, stored)
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-label="自選清單"] [role="columnheader"]').length > 16,
    null,
    { timeout: 15000 },
  )
  await settled(page)
  const table = page.locator('[aria-label="自選清單"]')
  await table.locator('ul').evaluate((rows) => (rows.parentElement.scrollLeft = 200))
  await page.waitForTimeout(300)
  errors.push(...(await documentOverflow(page)))
  const problems = await table.evaluate((element) => {
    const out = []
    const main = document.querySelector('main')
    if (main.scrollWidth > main.clientWidth + 1) out.push('the page scrolls sideways')
    const rows = element.querySelector('ul').parentElement
    const header = element.querySelector('[role="row"]').parentElement
    if (rows.scrollWidth <= rows.clientWidth) out.push('the columns did not overflow the table')
    if (header.scrollLeft !== rows.scrollLeft) out.push('the header did not follow the rows')
    const tableLeft = element.getBoundingClientRect().left
    for (const cell of element.querySelectorAll('li > [role="cell"]:first-child')) {
      const box = cell.getBoundingClientRect()
      if (Math.abs(box.left - tableLeft) > 1) out.push('a name cell scrolled away')
      // 5rem for the name plus the 0.75rem of row padding it reaches over.
      if (box.width < 92 - 1) out.push(`a name cell is only ${Math.round(box.width)} px wide`)
    }
    return [...new Set(out)]
  })
  errors.push(...problems)
  const file = join(OUT, `watchlist-all-columns${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: 'watchlist-all-columns', loadMs: 0, screenshot: file, errors })
  // Back to the view the later steps expect.
  await page.evaluate(
    (settings) =>
      settings ? chrome.storage.sync.set({ settings }) : chrome.storage.sync.remove('settings'),
    stored,
  )
  await page.close()
}

// A segmented choice (ui/segmented/SegmentedControl.vue) is one Tab stop and its arrow keys move
// the choice, wrapping at the end: checked here because happy-dom does not drive reka's roving
// focus. The alert editor's 頻率, nothing saved.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 380, height: 800 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await settled(page)
  await page.locator('[data-tooltip="提醒"]').first().click()
  await page.getByRole('button', { name: /新增/ }).first().click()
  const group = page.getByRole('radiogroup', { name: '頻率' })
  await group.waitFor({ timeout: 15000 })
  const checked = () =>
    group.evaluate(
      (g) => g.querySelector('[role="radio"][aria-checked="true"]')?.textContent?.trim() ?? null,
    )
  await page.getByRole('radio', { name: '一次', exact: true }).focus()
  const seen = []
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(50)
    seen.push(await checked())
  }
  if (seen.join() !== '每天一次,每次成立,一次')
    errors.push(`→ in 頻率 checked ${seen.join(' → ')}, expected 每天一次 → 每次成立 → 一次`)
  await page.keyboard.press('Tab')
  const left = await page.evaluate(() => document.activeElement?.getAttribute('role') !== 'radio')
  if (!left) errors.push('Tab stayed inside the 頻率 choice')
  const file = join(OUT, `alert-editor${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: 'alert-editor', loadMs: 0, screenshot: file, errors })
  await page.close()
}

// Group management's item page, reached the way the watchlist reaches it (the current group's
// tab → right-click → 管理這個群組…), at the popup's size and the narrowest side panel: the document must not scroll, and
// the toolbar must sit right under the page header (both are sticky).
for (const [width, height, label] of [
  [400, 560, 'group-items'],
  [320, 800, 'group-items-narrow'],
]) {
  const page = await context.newPage()
  await page.setViewportSize({ width, height })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await settled(page)
  // The section is remembered: the sector step above left it on 類股.
  await page.getByRole('button', { name: '自選', exact: true }).first().click()
  await page.locator('main nav button[data-active]').first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '管理這個群組…' }).click()
  await page.waitForSelector('main [role="listbox"] li', { timeout: 15000 })
  await page.waitForTimeout(500)
  errors.push(...(await documentOverflow(page)), ...(await escapeProbe(page)))
  const problems = await page.evaluate(() => {
    const header = document.querySelector('main header')?.getBoundingClientRect()
    const toolbar = document.querySelector('main [role="toolbar"]')
    const out = []
    if (!header || !toolbar) return ['no page header or toolbar']
    const bar = toolbar.getBoundingClientRect()
    if (Math.abs(bar.top - header.bottom) > 1) out.push('the toolbar is not under the page header')
    // Every control in the toolbar fits: nothing pushed past its right edge.
    for (const control of toolbar.querySelectorAll('button')) {
      if (control.getBoundingClientRect().right > bar.right + 1)
        out.push(`toolbar control cut off: ${control.textContent?.trim() || control.ariaLabel}`)
    }
    return out
  })
  errors.push(...problems)
  const file = join(OUT, `${label}${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  report.push({ page: label, loadMs: 0, screenshot: file, errors })
  await page.close()
}

// 庫存 (ADR 0020), seeded through sync storage the way the store writes it: the section, one
// holding's page and the trade form, at the popup's size and the narrowest side panel. The
// document must not scroll, and no figure in the totals or the position rows may be cut off.
{
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await page.evaluate(() =>
    chrome.storage.sync.set({
      holdings: { v: 1, feeDiscount: 0.28, minFee: 20, minFeeOddLot: 1, cashDividends: 'income' },
      'holding.tse:2330': {
        v: 1,
        trades: [
          {
            date: '2026-03-02',
            side: 'buy',
            shares: 1000,
            price: 900,
            fee: 0,
            tax: 0,
            opening: true,
          },
          {
            date: '2026-11-03',
            side: 'buy',
            shares: 500,
            price: 1050,
            fee: 209,
            tax: 0,
            note: '加碼',
          },
        ],
      },
      // Bought before its 2025 1-for-4 split, recorded as an adjustment (ADR 0020「分割與減資」).
      'holding.tse:0050': {
        v: 1,
        trades: [
          { date: '2025-03-03', side: 'buy', shares: 1000, price: 190, fee: 76, tax: 0 },
          { date: '2025-06-18', side: 'adjust', ratio: 4, note: '一拆四' },
          { date: '2026-05-04', side: 'buy', shares: 2300, price: 45, fee: 41, tax: 0 },
        ],
      },
      'holding.tse:2317': {
        v: 1,
        trades: [
          { date: '2026-02-02', side: 'buy', shares: 3000, price: 150, fee: 179, tax: 0 },
          { date: '2026-08-03', side: 'sell', shares: 3000, price: 190, fee: 227, tax: 1710 },
        ],
      },
      // 120 lots: its dividend lines carry a six-digit share count (the narrowest panel's test).
      'holding.tse:2884': {
        v: 1,
        trades: [
          { date: '2025-01-06', side: 'buy', shares: 120000, price: 27, fee: 1293, tax: 0 },
          { date: '2026-03-02', side: 'sell', shares: 20000, price: 30, fee: 239, tax: 1800 },
        ],
      },
      // Held across 2024 and 2025 (dividends both years), sold in two parts: 已實現's years.
      'holding.tse:2412': {
        v: 1,
        trades: [
          { date: '2024-02-01', side: 'buy', shares: 2000, price: 122, fee: 104, tax: 0 },
          { date: '2025-03-03', side: 'sell', shares: 1000, price: 128, fee: 51, tax: 384 },
          { date: '2025-09-01', side: 'sell', shares: 1000, price: 133.5, fee: 53, tax: 400 },
        ],
      },
    }),
  )
  await page.close()
}
for (const [width, height, label] of [
  [400, 560, 'holdings'],
  [320, 800, 'holdings-narrow'],
  [640, 800, 'holdings-wide'],
]) {
  const page = await context.newPage()
  await page.setViewportSize({ width, height })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await settled(page)
  await page.getByRole('button', { name: '帳務', exact: true }).first().click()
  await page.getByRole('tab', { name: /^庫存/ }).click()
  await page.waitForSelector('[aria-label="持有中的部位"] li', { timeout: 15000 })
  await settled(page)
  await page.waitForTimeout(500)
  // Quotes and payouts come from Yahoo, rate-limited across the run: wait for the figures, but a
  // slow source is not a layout failure.
  const settle = (selector) =>
    page
      .waitForFunction(
        (s) => document.querySelectorAll(`${s} .animate-pulse`).length === 0,
        selector,
        {
          timeout: 30000,
        },
      )
      .catch(() => {})
  const shoot = async (name) => {
    // The pointer stays where the last click was: off the page, so no row shows a hover.
    await page.mouse.move(0, 0)
    // Rows fade their hover (transition-colors): past it, or the shot catches it half gone.
    await page.waitForTimeout(200)
    errors.push(...(await documentOverflow(page)))
    const clipped = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '[aria-label="部位"] dd, header [role="group"] > div, [aria-label="持有中的部位"] [role="cell"] > div, [aria-label="已實現損益"] button > span.text-right, [aria-label="已實現損益"] dd',
        ),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent?.trim()),
    )
    for (const text of clipped) errors.push(`clipped figure on ${name}: ${text}`)
    const file = join(OUT, `${name}${SUFFIX}-${RUN}.png`)
    await page.screenshot({ path: file })
    report.push({ page: name, loadMs: 0, screenshot: file, errors: [...errors] })
    errors.length = 0
  }
  await settle('main')
  await shoot(label)
  // 已實現: this year, then its 合計 and a position opened, then everything, and 自訂 (popup).
  await page.getByRole('tab', { name: /^已實現/ }).click()
  await page.waitForSelector('[aria-label="期間"]', { timeout: 15000 })
  await settle('main')
  await page.waitForTimeout(300)
  await shoot(`${label}-realized`)
  await page.locator('[aria-label="已實現損益"] > li > button').nth(0).click()
  const sixDigits = page.locator('[aria-label="已實現損益"] > li > button', { hasText: '2884' })
  await sixDigits.click()
  await shoot(`${label}-realized-open`)
  // Its lines in view (under the sticky header), for the six-digit share count.
  await sixDigits.evaluate((row) => row.scrollIntoView({ block: 'center' }))
  await shoot(`${label}-realized-lines`)
  await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
  await page.getByRole('button', { name: '全部', exact: true }).click()
  await page.waitForTimeout(300)
  await shoot(`${label}-realized-all`)
  if (width === 400) {
    await page.getByRole('button', { name: '自訂', exact: true }).click()
    await page.waitForTimeout(300)
    await shoot(`${label}-realized-custom`)
  }
  // Collapsed again and this year, so a later run starts from the same screen.
  const expandedRows = page.locator('[aria-label="已實現損益"] button[aria-expanded="true"]')
  while ((await expandedRows.count()) > 0) await expandedRows.first().click()
  await page.getByRole('button', { name: '2026', exact: true }).click()
  await page.getByRole('tab', { name: /^庫存/ }).click()
  await page.waitForSelector('[aria-label="持有中的部位"] li', { timeout: 15000 })
  // The holding page: its first view, the stops opened, and each tab (ADR 0020).
  await page.locator('[aria-label="持有中的部位"] li[tabindex="0"]').first().click()
  await page.waitForSelector('#holding-stops', { timeout: 15000 })
  await settle('main')
  await shoot(`${label}-holding`)
  if (width === 640) {
    await page.close()
    continue
  }
  await page.locator('section[aria-labelledby="holding-stops"] button[aria-expanded]').click()
  await shoot(`${label}-holding-stops`)
  await page.getByRole('button', { name: '賣出', exact: true }).first().click()
  await page.waitForSelector('input[aria-label="張數"]', { timeout: 15000 })
  await page.locator('input[aria-label="張數"]').fill('1')
  await page.waitForTimeout(300)
  await shoot(`${label}-trade`)
  // The split: its row on the holding page, and its form with the preview.
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '返回' }).first().click()
  await page.locator('[aria-label="持有中的部位"] li', { hasText: '0050' }).click()
  await page.waitForSelector('#holding-stops', { timeout: 15000 })
  await settle('main')
  await shoot(`${label}-holding-split`)
  // Past the tabs' colour transition.
  await page.getByRole('tab', { name: /^股利/ }).click()
  await settle('main')
  await page.waitForTimeout(300)
  await shoot(`${label}-holding-dividends`)
  await page.getByRole('tab', { name: /^年度/ }).click()
  await page.waitForTimeout(300)
  await shoot(`${label}-holding-years`)
  await page.getByRole('tab', { name: /^紀錄/ }).click()
  await page.getByRole('button', { name: /^編輯.*分割/ }).click()
  await page.waitForSelector('input[aria-label="每 1 股變成幾股"]', { timeout: 15000 })
  await settle('main')
  await shoot(`${label}-split`)
  // A closed position's page: what it came to, no stops.
  if (width === 400) {
    await page.getByRole('button', { name: '返回' }).first().click()
    await page.getByRole('button', { name: '返回' }).first().click()
    await page.getByRole('tab', { name: /^已實現/ }).click()
    await page.locator('[aria-label="已實現損益"] > li > button', { hasText: '2317' }).click()
    await page.getByRole('button', { name: /的全部紀錄/ }).click()
    await page.waitForSelector('article [role="tablist"]', { timeout: 15000 })
    await settle('main')
    await shoot(`${label}-holding-closed`)
  }
  await page.close()
}

// The holding page's other states, at the popup's size, seeded after the runs above so their
// screenshots stay as they were: a history that does not add up, payouts that failed (the
// request is refused), a history long enough to scroll under the tab row, and stops already set.
{
  const trades = Array.from({ length: 16 }, (_, i) => ({
    date: `2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${i % 2 ? '15' : '05'}`,
    side: 'buy',
    shares: 1000,
    price: 60 + i,
    fee: 25,
    tax: 0,
  }))
  const seed = await context.newPage()
  await seed.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  await seed.evaluate(
    (long) =>
      chrome.storage.sync.set({
        // A sale of more than was held (the store refuses it; storage written by hand).
        'holding.tse:2454': {
          v: 1,
          trades: [
            { date: '2026-03-02', side: 'buy', shares: 1000, price: 1200, fee: 0, tax: 0 },
            { date: '2026-04-01', side: 'sell', shares: 2000, price: 1300, fee: 0, tax: 0 },
          ],
        },
        'holding.tse:2603': {
          v: 1,
          trades: [{ date: '2026-03-02', side: 'buy', shares: 2000, price: 200, fee: 0, tax: 0 }],
        },
        'holding.tse:2882': { v: 1, trades: long },
      }),
    trades,
  )
  await seed.close()

  const page = await context.newPage()
  await page.setViewportSize({ width: 400, height: 560 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.route(/dividendsByYear.*2603/, (route) => route.abort())
  const shoot = async (name) => {
    await page.mouse.move(0, 0)
    // Rows fade their hover (transition-colors): past it, or the shot catches it half gone.
    await page.waitForTimeout(200)
    errors.push(...(await documentOverflow(page)))
    const file = join(OUT, `${name}${SUFFIX}-${RUN}.png`)
    await page.screenshot({ path: file })
    report.push({ page: name, loadMs: 0, screenshot: file, errors: [...errors] })
    errors.length = 0
  }
  const openHolding = async (code) => {
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
    await settled(page)
    await page.getByRole('button', { name: '帳務', exact: true }).first().click()
    await page.getByRole('tab', { name: /^庫存/ }).click()
    await page.locator('[aria-label="持有中的部位"] li', { hasText: code }).click()
    await page.waitForSelector('article [role="tablist"]', { timeout: 15000 })
  }

  await openHolding('2454')
  await page.waitForSelector('[role="alert"]', { timeout: 30000 })
  await shoot('holdings-holding-mismatch')

  await openHolding('2603')
  await page.getByText('股利資料沒取到', { exact: false }).first().waitFor({ timeout: 60000 })
  await shoot('holdings-holding-payouts-failed')

  await openHolding('2882')
  await page.waitForSelector('#holding-stops', { timeout: 30000 })
  await page.locator('main').evaluate((main) => main.scrollBy(0, 400))
  await page.waitForTimeout(300)
  await shoot('holdings-holding-scrolled')

  await openHolding('2330')
  await page.waitForSelector('section[aria-labelledby="holding-stops"] button[aria-expanded]', {
    timeout: 30000,
  })
  await page.locator('section[aria-labelledby="holding-stops"] button[aria-expanded]').click()
  await page.locator('input[aria-label^="停利"]').fill('20')
  await page.locator('input[aria-label^="停損"]').fill('10')
  await page.getByRole('button', { name: '建立提醒' }).click()
  await page.waitForTimeout(300)
  await shoot('holdings-holding-stops-set')
  // Folded again: the stops on the line.
  await page.locator('section[aria-labelledby="holding-stops"] button[aria-expanded]').click()
  await page.waitForTimeout(300)
  await shoot('holdings-holding-stops-folded')
  await page.close()
}

// The way back (ADR 0008): a list is where it was left, with as much of it loaded; 找像它的 on a
// stock's page opens 選股 over it, and back leads to the stock and on to what was asked before.
{
  const page = await context.newPage()
  await page.setViewportSize({ width: 400, height: 560 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`)
  // 選股 as on a first visit: the runs above left it with a line drawn by hand.
  await page.evaluate(async () => {
    const { ui } = await chrome.storage.local.get('ui')
    const first = { screenShape: null, screenConditions: null, screenPeriod: null }
    await chrome.storage.local.set({ ui: { ...ui, ...first } })
  })
  await page.reload()
  await settled(page)
  const section = (name) =>
    page.locator('nav[aria-label="區塊"]').getByRole('button', { name, exact: true }).click()
  const back = () => page.getByRole('button', { name: '返回', exact: true }).click()
  const place = () =>
    page.evaluate(() => {
      const main = document.querySelector('main')
      return `${Math.round(main.scrollTop)} px of ${main.querySelectorAll('li').length} rows`
    })
  const stockOpen = () => page.waitForSelector('[aria-label="上半區"]', { timeout: 15000 })

  await section('排行')
  await page.getByRole('button', { name: /^顯示第 31/ }).click({ timeout: 20000 })
  await page.waitForFunction(() => document.querySelectorAll('main li').length > 30)
  const row = page.locator('main li').nth(40)
  await row.scrollIntoViewIfNeeded()
  const left = await place()
  await row.click({ position: { x: 60, y: 10 } })
  await stockOpen()
  await back()
  await page.waitForTimeout(1000)
  if ((await place()) !== left) errors.push(`排行 was left at ${left}, back at ${await place()}`)

  await section('選股')
  const found = page.locator('section[aria-label="選股"]')
  await found
    .locator('li[role=row]')
    .first()
    .click({ timeout: 60000, position: { x: 40, y: 10 } })
  await stockOpen()
  const title = () => page.locator('main h1').textContent()
  const stock = await title()
  await page.getByRole('button', { name: /種型態與說明/ }).click({ timeout: 20000 })
  await page.getByRole('button', { name: '找像它的' }).first().click()
  await found
    .getByRole('button', { name: /^不找像/ })
    .first()
    .waitFor({ timeout: 15000 })
  await page.waitForTimeout(500)
  const file = join(OUT, `screen-alike${SUFFIX}-${RUN}.png`)
  await page.screenshot({ path: file })
  // The search bar is folded away here, as on the stock's page it was come to from.
  const searchButton = page.locator('main').getByRole('button', { name: '搜尋', exact: true })
  if ((await searchButton.count()) !== 1) errors.push('找像它的 has no button for the search')
  await back()
  await stockOpen()
  if ((await title()) !== stock) errors.push(`找像它的 came back to ${await title()}, not ${stock}`)
  await back()
  await found.locator('li[role=row]').first().waitFor({ timeout: 15000 })
  if ((await found.getByRole('button', { name: /^不找像/ }).count()) > 0)
    errors.push('選股 still looks for what 找像它的 asked, not for what it was left with')
  report.push({ page: 'way-back', loadMs: 0, screenshot: file, errors })
  await page.close()
}

// Onboarding (ADR 0023) in the popup: the tour's four stops, each bubble inside the window; then
// the side panel's hint on the day's third popup, and 釘選's on the third visit to a stock.
{
  await seedStorage('sync', { onboarding: { v: 1, tourDone: false, tourStep: 0, hintsSeen: [] } })
  const page = await context.newPage()
  await page.setViewportSize({ width: 400, height: 560 })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  const bubble = page.locator('[role="dialog"][aria-label="提示"]')
  let reported = 0
  const shoot = async (name) => {
    await page.waitForTimeout(400) // placed on the next frame, re-placed by the poll
    const outside = await bubble.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight
    })
    if (outside) errors.push(`${name}: the bubble leaves the window`)
    const file = join(OUT, `${name}${SUFFIX}-${RUN}.png`)
    await page.screenshot({ path: file })
    report.push({ page: name, loadMs: 0, screenshot: file, errors: errors.slice(reported) })
    reported = errors.length
  }

  await page.goto(`chrome-extension://${extensionId}/popup.html`)
  await settled(page)
  for (let stop = 1; stop <= 4; stop++) {
    await bubble.getByText(`${stop} / 4`).waitFor({ timeout: 5000 })
    await shoot(`tour-${stop}`)
    await bubble.getByRole('button', { name: stop === 4 ? '開始使用' : '下一步' }).click()
  }
  await page.waitForTimeout(500)
  if ((await bubble.count()) > 0) errors.push('the tour still shows after its last stop')
  const stored = await page.evaluate(
    async () => (await chrome.storage.sync.get('onboarding')).onboarding,
  )
  if (stored?.tourDone !== true) errors.push('the finished tour was not saved')

  // Two popups today already (Taipei's day): this reload is the third.
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())
  await page.evaluate(async (today) => {
    const { ui } = await chrome.storage.local.get('ui')
    await chrome.storage.local.set({
      ui: { v: 1, ...ui, popupOpens: { day: today, count: 2 }, detailVisits: { 'tse:2330': 2 } },
    })
  }, day)
  await page.reload()
  await settled(page)
  await bubble.getByText('側邊欄').waitFor({ timeout: 5000 })
  await shoot('hint-side-panel')
  await bubble.getByRole('button', { name: '知道了' }).click()

  // The third visit to 台積電, which is not on the strip (the runs above left the popup on 帳務).
  await page.getByRole('button', { name: '自選', exact: true }).first().click()
  await page
    .getByRole('row', { name: /台積電/ })
    .first()
    .click()
  await bubble.getByText('釘選').waitFor({ timeout: 10000 })
  await shoot('hint-pin')
  await page.close()
}

await context.close()
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2))
for (const { page, loadMs, screenshot, errors } of report) {
  console.log(`${errors.length ? '✘' : '✔'} ${page}: networkidle in ${loadMs}ms → ${screenshot}`)
  for (const error of errors) console.log(`    ${error}`)
}
process.exit(report.some((r) => r.errors.length) ? 1 : 0)
