import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'wxt'

// Host permissions are the allowlist of upstream data sources (docs/research/data-sources.md).
// Adding a source means adding its host here and a row in that document.
const DATA_SOURCE_HOSTS = [
  'https://mis.twse.com.tw/*',
  'https://www.twse.com.tw/*',
  'https://openapi.twse.com.tw/*',
  'https://www.tpex.org.tw/*',
  'https://mis.taifex.com.tw/*',
  'https://openapi.taifex.com.tw/*',
  // Download pages (POST forms answering Big5 CSV): institutional history, TXO daily report.
  'https://www.taifex.com.tw/*',
  'https://tw.stock.yahoo.com/*',
  'https://opendata.tdcc.com.tw/*',
]

export default defineConfig({
  srcDir: 'src',
  // Builds stay in the repository's `.output/` (ADR 0012).
  outDir: '../../.output',
  // `pnpm zip` → .output/tickside-<version>-chrome.zip (docs/distribution.md); the package name
  // would give `ticksideextension`.
  zip: { name: 'tickside' },
  modules: ['@wxt-dev/module-vue'],
  imports: false,
  manifest: {
    name: 'tickside — 全免費深度看盤助手',
    // The side panel's header shows this, not `name`: without the market words, for work mode
    // (DESIGN.md 低調模式; owner-checked 2026-12-21). The store keeps `name`.
    short_name: 'tickside',
    // Fixes the extension id at bidlfgkkedlnjidghfloomndglogdgbm (Chrome Web Store public key,
    // ADR 0015) so local builds share the store's id and `storage.sync`. Public key only.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtTy6KkliP4Qq9jBGaCRh1cXjj5PNpF05WoV2xJvm/Y0q+jy5IgLnXNWs9Gg0/5MI7+Fbs60G+cohUjU1aJ+k1Ug2p36kwR2lIsLcHUNFOgJI2RwoeasIooqYQdLQIWvHJnJRvFtZ6XgiXW3gtWCaR5bZ16ihWdCpfKJRYOxdFtX7iq1rv7VqPzEjE2DVX+hrARrhiXZBGRyyUzD0+uBNBfOaGe+T9RxRp220k1XrY3RLI1P+IOPENN0nVD7Nn/57pC38AN/Giy3gfABUE90NQRSARwvPh0qil3H0ACi8x2EKiD4uFsvp3/D67QcysQpZDkq11piHX9ToH3Yj2fAsIwIDAQAB',
    // Doubles as the Chrome Web Store summary (132 characters at most; docs/store-listing.md).
    description:
      '上班開著瀏覽器，就能順手看盤。台股、台指期夜盤、美股都在側邊欄，想深入看 K 線和籌碼也不用另開網站。不收費、沒有廣告。',
    permissions: ['storage', 'alarms', 'notifications', 'sidePanel'],
    host_permissions: DATA_SOURCE_HOSTS,
    // Sources only an optional feature needs, asked for when the user turns it on (ADR 0014):
    // TDCC's query form (full shareholding distribution history), Nasdaq (US extended hours,
    // ADR 0016), and CMoney (supply-chain concept groups).
    optional_host_permissions: [
      'https://www.tdcc.com.tw/*',
      'https://api.nasdaq.com/*',
      'https://www.cmoney.tw/*',
    ],
    action: { default_title: 'tickside' },
    // Shortcuts work from anywhere in the browser; users can rebind them at
    // chrome://extensions/shortcuts.
    commands: {
      // The toolbar icon: the popup, or the side panel opened and closed, whichever the user
      // last switched to (src/platform/entry-surface.ts).
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+K' },
      },
      // Name kept in step with WORK_MODE_COMMAND (src/platform/background-apis.ts).
      'toggle-work-mode': {
        suggested_key: { default: 'Alt+Shift+L' },
        description: '切換低調模式',
      },
    },
  },
  // `pnpm dev` browser: a persistent profile so extension storage (watchlists, settings) survives
  // restarts. Lives under .wxt/ (git-ignored); delete the folder for a clean profile.
  webExt: {
    chromiumArgs: ['--user-data-dir=./.wxt/chrome-data'],
  },
  vite: () => ({
    plugins: [tailwindcss()],
    // `pnpm analyze` builds with source maps to attribute bundle bytes to packages.
    build: { sourcemap: process.env.ANALYZE === '1' },
  }),
})
