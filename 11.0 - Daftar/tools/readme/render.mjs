// Renders the README's pictures from the app itself into docs/: the What's New animations and the
// opening as looping WebP, and the screenshots. Run it when one of those changes. Needs a build served on PORT, and
// Python with Pillow to pack the frames (pack.py).
//   npm run build && npm run preview -- --port 4190     then: node tools/readme/render.mjs
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const docs = join(here, '..', '..', 'docs')
const url = `http://127.0.0.1:${process.env.PORT || 4190}/`
const STEP = 40 // ms a frame
const now = new Date(2026, 11, 14, 16, 17)

const names = {
  en: ['Rami Khalil', 'Huda Salem', 'Amal Youssef', 'Khaled Omar', 'Sami Nasser', 'Lina Haddad'],
  ar: ['رامي خليل', 'هدى سالم', 'أمل يوسف', 'خالد عمر', 'سامي ناصر', 'لينا حداد'],
}

/** Two weeks of December at a small business, with two people on shift. */
function notebook(lang) {
  const day = (d) => `2026-12-${String(d).padStart(2, '0')}`
  const employees = names[lang].map((name, i) => ({ id: `e${i}`, name, ...(i ? {} : { phone: '0599 123 456' }) }))
  const hours = [['08:00', '16:00'], ['08:00', '15:30'], ['09:00', '17:00'], ['08:00', '15:00'], ['12:00', '18:00'], ['09:00', '16:30']]
  const entries = []
  for (let d = 1; d < now.getDate(); d++) {
    if (new Date(2026, 11, d).getDay() === 5) continue // closed on Fridays
    employees.forEach((e, i) => {
      if (i && (d + i) % 4 === 0) return // a day off
      const [start, end] = hours[i]
      entries.push({ id: `${d}-${i}`, empId: e.id, date: day(d), start, end: (d + i) % 6 === 2 ? '18:30' : end }) // now and then someone stays late
    })
  }
  const paid = entries.filter((e) => Number(e.date.slice(8)) <= 5).map((e) => ({ empId: e.empId, date: e.date, at: '2026-12-06T10:00:00.000Z' }))
  entries.push({ id: 'a', empId: 'e0', date: day(14), start: '07:55' }, { id: 'b', empId: 'e1', date: day(14), start: '09:10' }, { id: 'c', empId: 'e4', date: day(14), start: '08:00', end: '12:00' })
  return { settings: { lang, rate: 30, dayStart: '08:00', weekStart: 6, theme: 'light' }, employees, entries, paid, deleted: [] }
}

const browser = await chromium.launch()
async function open({ lang = 'en', width, height, scale = 2, android = false, first = false }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'light' })
  await page.clock.install({ time: new Date(now - 1000) })
  await page.clock.pauseAt(now) // it moves only when told to
  await page.route('https://api.github.com/**', (r) => r.abort())
  await page.addInitScript(({ state, android, first }) => {
    localStorage.setItem('daftar.v1', JSON.stringify(state))
    if (!first) for (const [k, v] of [['opened', '1'], ['guide', 'done'], ['newsSeen', '99.0.0']]) localStorage.setItem(`daftar.${k}`, v)
    if (android) window.androidBridge = { postMessage() {} }
  }, { state: notebook(lang), android, first })
  await page.goto(url)
  return page
}
const settle = async (page) => { await page.clock.runFor(6000); await page.evaluate(() => document.getAnimations().forEach((a) => a.finish())) }
const pack = (...args) => execFileSync('python', [join(here, 'pack.py'), ...args.map(String)], { stdio: 'inherit' })
const frames = () => { const dir = mkdtempSync(join(tmpdir(), 'daftar-')); let n = 0; return { dir, next: () => join(dir, `${String(n++).padStart(4, '0')}.png`) } }
/** Puts the CSS animations at `t`; they are held there until the next call. */
const seek = (page, t) => page.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t }), t)

mkdirSync(join(docs, 'animations'), { recursive: true })

// ---------- What's New ----------
{
  const page = await open({ width: 432, height: 820, android: true })
  await page.locator('nav button').last().click()
  await page.getByRole('button', { name: "What's new" }).click()
  await settle(page)
  const pages = page.locator('.news-page')
  for (let i = 0; i < await pages.count(); i++) {
    if (i) { await page.getByRole('button', { name: 'Next' }).click(); await pages.nth(i).evaluate((e) => e.scrollIntoView({ inline: 'start' })) }
    await page.waitForFunction((i) => document.querySelectorAll('.news-page')[i].classList.contains('is-now'), i)
    const end = await page.evaluate(() => Math.max(...document.getAnimations().map((a) => Number(a.effect.getComputedTiming().endTime)).filter(Number.isFinite)))
    const { dir, next } = frames()
    for (let t = 0; t <= end + STEP; t += STEP) {
      await seek(page, t)
      await pages.nth(i).locator('.news-stage').screenshot({ path: next() })
    }
    const name = ['widget-out', 'widget', 'auto-close', 'reminder', 'backups', 'report'][i]
    pack('loop', dir, join(docs, 'animations', name), STEP, 2200, 32)
    rmSync(dir, { recursive: true })
  }
  await page.close()
}

// ---------- the opening: the cover opens, the pencil writes the name, the cover shuts ----------
{
  const page = await open({ width: 960, height: 400, scale: 1.75, first: true })
  const { dir, next } = frames()
  const OPEN = 880 // the cover is out of the way (cover-open in src/index.css)
  await page.locator('.opening-cover').waitFor()
  let t = 0
  for (; ; t += STEP) {
    await seek(page, t)
    const shot = next()
    await page.screenshot({ path: shot })
    await page.clock.runFor(STEP)
    if (await page.locator('.opening.is-leaving').count()) break
  }
  const written = t
  await page.locator('.opening').evaluate((e) => e.classList.remove('is-leaving'))
  for (let t = OPEN; t >= 0; t -= STEP) {
    await page.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = a.animationName === 'cover-open' ? t : 0 }), t)
    await page.screenshot({ path: next() })
  }
  // held on the cover, and on the written page
  pack('loop', dir, join(docs, 'animations', 'opening'), STEP, 900, 28, written / STEP, 2600)
  rmSync(dir, { recursive: true })
  await page.close()
}

// ---------- screenshots ----------
for (const lang of ['en', 'ar']) {
  const page = await open({ lang, width: 412, height: 839 })
  const tab = (i) => page.locator('nav button').nth(i).click()
  const shot = async (name) => {
    await settle(page)
    const path = join(docs, 'screenshots', `${name}-${lang}.png`)
    await page.screenshot({ path })
    pack('phone', path)
  }
  await shot('today')
  await tab(1); await shot('calendar')
  await tab(2); await shot('employees')
  await page.getByText(names[lang][0]).first().click(); await shot('employee')
  await page.close()
}
await browser.close()
