// Composes the Chrome Web Store images from the README screenshots in docs/assets/:
// 1280 × 800 screenshots (at most 5) and the 440 × 280 small promo tile, written to
// docs/assets/store/. Captions live here; the store copy itself is docs/store-listing.md.
//
//   pnpm store-images
//
// Replace a screenshot in docs/assets/ (420 × 700, the side panel) and rerun to refresh.
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { chromium } from 'playwright'

const ROOT = resolve(import.meta.dirname, '../../..')
const ASSETS = join(ROOT, 'docs/assets')
const OUT = join(ASSETS, 'store')

/**
 * Order is the store's order; say what it does for the user, not what the feature is called.
 * `\n` marks where a line breaks: Chinese wraps anywhere, so phrases are kept whole by hand.
 */
const SCREENSHOTS = [
  {
    image: 'watchlist-dark.png',
    title: '上班開著瀏覽器，\n就能順手看盤',
    body: '台股、台指期夜盤和美股放在同一份自選裡，\n瞄一眼就關，或常駐在側邊欄。',
  },
  {
    image: 'screen-dark.png',
    title: '畫出你要的走勢，\n找出像它的股票',
    body: '36 種現成線型，也可以自己畫，\n再加上技術和基本面條件。',
  },
  {
    image: 'detail-technical.png',
    title: '想深入，點進去就有',
    body: 'K 線會標出現在的型態，\n和五檔在同一頁上下對照。',
  },
  {
    image: 'detail-chips.png',
    title: '籌碼可以\n一路往回看',
    body: '法人、資券、千張大戶與主力進出，\n都看得到歷史。',
  },
  {
    image: 'holdings-dark.png',
    title: '買賣順手記，\n損益自動算',
    body: '庫存損益、已實現獲利和股利，\n記一筆就算好。',
  },
]

const FONT = `-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`
// The icon's own colours (apps/extension/design/icon.svg), so the store page reads as one brand.
const BACKGROUND = 'linear-gradient(180deg, #22252d 0%, #13151a 100%)'
const ACCENT = '#ee524c'

const dataUrl = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`
const icon = dataUrl(join(ROOT, 'apps/extension/design/icon.svg'), 'image/svg+xml')

const page = (body) => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body { font-family: ${FONT}; color: #f3f5f8; background: ${BACKGROUND}; overflow: hidden; }
</style></head><body>${body}</body></html>`

const lines = (text) => text.replaceAll('\n', '<br>')

const screenshot = ({ image, title, body }) =>
  page(`
  <main style="width:1280px;height:800px;display:flex;align-items:center;gap:88px;padding:0 112px">
    <section style="flex:1">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:40px">
        <img src="${icon}" width="40" height="40" />
        <span style="font-size:22px;font-weight:600;letter-spacing:0.01em">tickside</span>
      </div>
      <h1 style="font-size:46px;line-height:1.3;font-weight:700;letter-spacing:0.02em">${lines(title)}</h1>
      <div style="width:48px;height:4px;border-radius:2px;background:${ACCENT};margin:28px 0"></div>
      <p style="font-size:22px;line-height:1.7;color:#b8bec9">${lines(body)}</p>
    </section>
    <img src="${dataUrl(join(ASSETS, image), 'image/png')}" width="420" height="700"
      style="border-radius:14px;box-shadow:0 0 0 1px rgba(255,255,255,0.1),0 24px 60px rgba(0,0,0,0.5)" />
  </main>`)

const promoTile = page(`
  <main style="width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;padding:0 40px">
    <div style="display:flex;align-items:center;gap:14px">
      <img src="${icon}" width="56" height="56" />
      <span style="font-size:32px;font-weight:700">tickside</span>
    </div>
    <p style="font-size:24px;font-weight:600;margin-top:22px;letter-spacing:0.03em">全免費深度看盤助手</p>
    <p style="font-size:16px;color:#b8bec9;margin-top:8px">台股・台指期夜盤・美股</p>
  </main>`)

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium' })
const render = async (html, width, height, file) => {
  const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  await tab.setContent(html, { waitUntil: 'load' })
  await tab.screenshot({ path: join(OUT, file) })
  await tab.close()
  console.log(`✔ ${width}×${height} → docs/assets/store/${file}`)
}
for (const [index, shot] of SCREENSHOTS.entries()) {
  await render(screenshot(shot), 1280, 800, `screenshot-${index + 1}.png`)
}
await render(promoTile, 440, 280, 'promo-small.png')
await browser.close()
