// Fills a `pnpm dev` browser with a rich set of user data: watchlist groups, alerts and holdings
// from scripts/dev-seed.json (a backup file, the format of 設定 → 資料備份).
//
//   pnpm seed:dev                                 # this checkout's dev profile (browser closed)
//   pnpm seed:dev --cdp http://127.0.0.1:9333     # a dev browser that is running with that port
//   pnpm seed:dev --file <backup.json>            # any backup, e.g. one this script saved
//   pnpm seed:dev --profile <dir>                 # another closed profile
//
// Like 匯入 (restoreBackup in src/platform/user-data/backup.ts), the file's watchlists, alerts
// and holdings replace the browser's; its settings too, but a file without settings (the dev
// seed) keeps the browser's own. Caches in `chrome.storage.local` are left alone. What the
// browser held before is saved first under apps/extension/.wxt/seed-backups/, restorable with
// --file.
//
// A closed profile is opened headless in the system Chrome (the one `pnpm dev` runs), and the
// built extension loaded with CDP `Extensions.loadUnpacked` (branded Chrome ignores
// --load-extension). A running browser is reached over its debugging port (the local
// web-ext.config.ts, docs/architecture/performance.md). Either way the data is written from the
// extension's service worker, whose id comes from the manifest key: the id `pnpm dev` uses.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { chromium } from 'playwright'

const PACKAGE = resolve(import.meta.dirname, '..')
const OUTPUT = resolve(PACKAGE, '../../.output')
const BACKUPS = join(PACKAGE, '.wxt/seed-backups')
// `pnpm seed:dev` from the root runs here in apps/extension: paths given on the command line are
// read from where the command was typed (pnpm's INIT_CWD).
const CALLER = process.env.INIT_CWD ?? process.cwd()

const { values } = parseArgs({
  options: {
    profile: { type: 'string', default: join(PACKAGE, '.wxt/chrome-data') },
    cdp: { type: 'string' },
    file: { type: 'string', default: join(import.meta.dirname, 'dev-seed.json') },
  },
})

class SeedError extends Error {}
/** Stops with a message for the user; an opened browser is closed on the way out. */
function fail(message) {
  throw new SeedError(message)
}

/** The user's data, as `isUserKey` in src/platform/user-data/backup.ts has it. */
const isUserKey = (key) =>
  key === 'settings' ||
  key === 'holdings' ||
  ['watchlist.', 'alert.', 'holding.'].some((prefix) => key.startsWith(prefix))

function readBackup(file) {
  const backup = JSON.parse(readFileSync(file, 'utf8'))
  if (backup.app !== 'tickside' || backup.format !== 1 || typeof backup.items !== 'object') {
    fail(`${file} is not a tickside backup (format 1)`)
  }
  return backup
}

/** The built extension and its id (the manifest key's: Chrome's SHA-256, first 32 digits, a–p). */
function builtExtension() {
  // The dev build is the one `pnpm dev` registers in its profile; a production build works too.
  const dir = ['chrome-mv3-dev', 'chrome-mv3']
    .map((name) => join(OUTPUT, name))
    .find((candidate) => existsSync(join(candidate, 'manifest.json')))
  if (!dir) fail(`No build in ${OUTPUT}: run \`pnpm build\` (or \`pnpm dev\` once) first.`)
  const { key } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  if (!key) fail(`${dir}/manifest.json has no key: the extension id would not be stable.`)
  const id = createHash('sha256')
    .update(Buffer.from(key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .replaceAll(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)))
  return { dir, id }
}

/** The pid holding a profile open, or null. Chrome's lock links to `<host>-<pid>`. */
function openedBy(profile) {
  let target
  try {
    target = readlinkSync(join(profile, 'SingletonLock'))
  } catch {
    return null
  }
  const pid = Number(target.split('-').at(-1))
  try {
    process.kill(pid, 0)
    return pid
  } catch {
    return null // A stale lock, from a crash.
  }
}

const findWorker = (context, id) =>
  context.serviceWorkers().find((worker) => worker.url().startsWith(`chrome-extension://${id}/`))

/** Writes the backup from the extension's service worker; returns what was there before. */
async function write(worker, backup) {
  return worker.evaluate(
    async ({ items, holdings }) => {
      // Serialised into the worker: it cannot use anything from this module's scope.
      // oxlint-disable-next-line unicorn/consistent-function-scoping
      const kind = (key) =>
        key === 'settings'
          ? 'settings'
          : key.startsWith('watchlist.')
            ? 'watchlist'
            : key.startsWith('alert.')
              ? 'alerts'
              : key === 'holdings' || key.startsWith('holding.')
                ? 'holdings'
                : null
      const before = await chrome.storage.sync.get(null)
      const incoming = Object.fromEntries(Object.entries(items).filter(([key]) => kind(key)))
      const keepSettings = !('settings' in incoming)
      const replaced = (key) =>
        kind(key) !== null &&
        !(kind(key) === 'settings' && keepSettings) &&
        !(kind(key) === 'holdings' && holdings !== true)
      // Written first, then the rest removed, as restoreBackup does.
      await chrome.storage.sync.set(incoming)
      await chrome.storage.sync.remove(
        Object.keys(before).filter((key) => replaced(key) && !(key in incoming)),
      )
      return { before, after: await chrome.storage.sync.get(null), keepSettings }
    },
    { items: backup.items, holdings: backup.holdings },
  )
}

function saveBefore(before) {
  mkdirSync(BACKUPS, { recursive: true })
  const file = join(BACKUPS, `before-${new Date().toISOString().replaceAll(':', '-')}.json`)
  const items = Object.fromEntries(Object.entries(before).filter(([key]) => isUserKey(key)))
  const backup = {
    app: 'tickside',
    format: 1,
    exportedAt: new Date().toISOString(),
    version: 'seed-dev backup',
    holdings: true,
    items,
  }
  writeFileSync(file, `${JSON.stringify(backup, null, 2)}\n`)
  return file
}

const counts = (items) => ({
  groups: Object.keys(items).filter((key) => key.startsWith('watchlist.group.')).length,
  alerts: Object.keys(items).filter((key) => key.startsWith('alert.')).length,
  holdings: Object.keys(items).filter((key) => key.startsWith('holding.')).length,
})

async function main() {
  const backup = readBackup(resolve(CALLER, values.file))
  const extension = builtExtension()
  let where
  let result

  if (values.cdp) {
    // A running dev browser: write into it, then only disconnect.
    const browser = await chromium.connectOverCDP(values.cdp).catch(() => {
      fail(`Nothing answers CDP at ${values.cdp}. Is the dev browser running with that port?`)
    })
    try {
      const worker = browser
        .contexts()
        .map((context) => findWorker(context, extension.id))
        .find(Boolean)
      if (!worker) {
        fail(`tickside (${extension.id}) is not running in the browser at ${values.cdp}.`)
      }
      result = await write(worker, backup)
      where = values.cdp
    } finally {
      await browser.close()
    }
  } else {
    const profile = resolve(CALLER, values.profile)
    const pid = openedBy(profile)
    if (pid !== null) {
      fail(
        `${profile} is open in Chrome (pid ${pid}). Close the dev browser, or write into it ` +
          'with --cdp <its debugging URL>, e.g. http://127.0.0.1:9333.',
      )
    }
    if (!existsSync(profile)) console.log(`• ${profile} does not exist yet: it will be created.`)
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chrome',
      headless: true,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--enable-unsafe-extension-debugging'],
    })
    try {
      const cdp = await context.browser().newBrowserCDPSession()
      const { id } = await cdp.send('Extensions.loadUnpacked', { path: extension.dir })
      if (id !== extension.id) fail(`Loaded as ${id}, expected ${extension.id}`)
      const worker =
        findWorker(context, id) ??
        (await context.waitForEvent('serviceworker', {
          predicate: (candidate) => candidate.url().startsWith(`chrome-extension://${id}/`),
          timeout: 15_000,
        }))
      result = await write(worker, backup)
      where = profile
    } finally {
      await context.close()
    }
  }

  const saved = saveBefore(result.before)
  console.log(`✔ ${where} (tickside ${extension.id})`)
  console.log(`  before: ${JSON.stringify(counts(result.before))}, saved to ${saved}`)
  console.log(
    `  now:    ${JSON.stringify(counts(result.after))}, settings ${result.keepSettings ? 'kept' : 'replaced'}`,
  )
}

main().catch((error) => {
  console.error(error instanceof SeedError ? `✘ ${error.message}` : error)
  process.exitCode = 1
})
