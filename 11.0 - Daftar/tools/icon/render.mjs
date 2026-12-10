// Renders tools/icon/icon.html (the word دَفْتَر, centred on its ink) into every icon Daftar ships: the Android launcher icons (legacy,
// round and both adaptive layers) per density, the web favicon, the in-app wordmark and docs/icon.png for the README. Uses installed Chrome (CHROME overrides the path).
//   node tools/icon/render.mjs
import { chromium } from 'playwright-core'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const res = join(root, 'android', 'app', 'src', 'main', 'res')
const page = pathToFileURL(join(here, 'icon.html')).href

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
const jobs = []
for (const [d, k] of Object.entries(densities)) {
  const dir = join(res, `mipmap-${d}`)
  jobs.push({ mode: 'icon', w: 48 * k, out: join(dir, 'ic_launcher.png') })
  jobs.push({ mode: 'round', w: 48 * k, out: join(dir, 'ic_launcher_round.png') })
  jobs.push({ mode: 'background', w: 108 * k, out: join(dir, 'ic_launcher_background.png') })
  jobs.push({ mode: 'foreground', w: 108 * k, out: join(dir, 'ic_launcher_foreground.png') })
}
jobs.push({ mode: 'icon', w: 512, out: join(root, 'docs', 'icon.png') })
jobs.push({ mode: 'icon', w: 64, out: join(root, 'public', 'favicon.png') })
// in-app wordmark, 3x its 64x30 CSS box
jobs.push({ mode: 'wordmark', w: 192, h: 90, out: join(root, 'public', 'wordmark.png') })

const browser = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
for (const j of jobs) {
  const p = await browser.newPage({ viewport: { width: Math.round(j.w), height: Math.round(j.h ?? j.w) } })
  await p.goto(`${page}#${j.mode}`)
  await p.waitForFunction(() => document.body.dataset.ready === '1')
  // the background layer has no word, so the font is never requested there
  const amiri = j.mode === 'background' || await p.evaluate(() => document.fonts.check('700 40px Amiri', 'دَفْتَر'))
  if (!amiri) throw new Error('Amiri did not load (it comes from Google Fonts, so this needs internet)')
  await p.screenshot({ path: j.out, omitBackground: true })
  await p.close()
}
await browser.close()
console.log(`wrote ${jobs.length} images`)
