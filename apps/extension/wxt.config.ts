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
    // Fixes the extension id at jklldbnjjfhjepicopcghnpogejpdikc wherever the folder is loaded from
    // (ADR 0015): the id keys `storage.sync`, and without a key Chrome derives it from the path.
    // Only the public key; nothing is signed with it.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAoL8LjwGqkYdLBT/msWeBKhbEJoGKKbZaFT2lLrE2UwZua8U4JFFexGYez/ydSnpFe2J6cj2NlJK4kd0aTo7O3U8r8+lDxoH8/Kvgkun8fmxUHgY1d71mqOzlsNtdCsfk8H8/eDeZncWir3RdX+7tTrn2y3AnV4hxJyLwuKw793zjVtf1rmOoTEKa7mhydLcEcMhRubu4g3Ul6Y2hVgzqS4IlRT/7mOriTEGaAQBwViLCvFLrMw3uxbncWcQoh6hLaZEKcUoNindL0ff8O5kvz6Ud3oSDv4+Ww41M5Ajv63kO6gW8kl2nYQ1Tx2eH2BUK6ftv3rckpmwnhF9vl9jBbwIDAQAB',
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
