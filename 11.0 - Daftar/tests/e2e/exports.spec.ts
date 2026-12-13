import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { daysAgoIso, employee, entry, makeState } from '../helpers/state.ts'
import { gotoTab, seedState, sharedTexts, stubShareApis } from './helpers/seed.ts'

const BIZ = 'Acme Co'
const BIZ_PHONE = '0599 555 123'

/** Waits for the download that clicking `act` causes and returns its bytes. */
async function downloadBytes(page: Page, act: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download'), act()])
  const name = download.suggestedFilename()
  const path = await download.path()
  if (path) return { name, bytes: await readFile(path) }
  const tmpPath = join(tmpdir(), `daftar-e2e-download-${Date.now()}-${name}`)
  await download.saveAs(tmpPath)
  return { name, bytes: await readFile(tmpPath) }
}

/** Concatenated text of every XML entry in a zip (an xlsx), decompressed. */
function unzipXmlText(buf: Buffer): string {
  let eocd = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip: no end-of-central-directory')
  const count = buf.readUInt16LE(eocd + 10)
  let off = buf.readUInt32LE(eocd + 16)
  const parts: string[] = []
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break
    const method = buf.readUInt16LE(off + 10)
    const compSize = buf.readUInt32LE(off + 20)
    const localOff = buf.readUInt32LE(off + 42)
    const nameLen = buf.readUInt16LE(off + 28)
    const extraLen = buf.readUInt16LE(off + 30)
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString('utf8')
    off += 46 + nameLen + extraLen + buf.readUInt16LE(off + 32)
    if (!name.endsWith('.xml')) continue
    const dataOff = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28)
    const data = buf.subarray(dataOff, dataOff + compSize)
    parts.push(method === 8 ? inflateRawSync(data).toString('utf8') : data.toString('utf8'))
  }
  return parts.join('\n')
}

async function seed(page: Page) {
  await stubShareApis(page)
  await seedState(page, makeState({
    settings: { rate: 20, bizName: BIZ, bizPhone: BIZ_PHONE },
    employees: [employee({ id: 'e1', name: 'Rami' }), employee({ id: 'e2', name: 'Huda' })],
    entries: [
      entry({ id: 'x1', empId: 'e1', date: daysAgoIso(1), hours: 8 }),
      entry({ id: 'x2', empId: 'e2', date: daysAgoIso(1), hours: 6 }),
    ],
  }))
  await page.goto('/')
}

const formatRow = (page: Page, label: string) =>
  page.locator('dialog[open] .format-row').filter({ hasText: label })

test.beforeEach(async ({ page }) => {
  await seed(page)
})

test('text export for one employee carries the business header and omits the other employee', async ({ page }) => {
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: /Rami/ }).click()
  await page.getByRole('button', { name: 'Export' }).click()
  await formatRow(page, 'Share as text').click()

  await expect.poll(async () => (await sharedTexts(page)).length).toBeGreaterThan(0)
  const texts = await sharedTexts(page)
  const text = texts[texts.length - 1]
  expect(text).toContain(BIZ)
  expect(text).toContain(BIZ_PHONE)
  expect(text).toContain('Rami')
  expect(text).not.toContain('Huda')
})

test('text export for everyone carries the business header and both names', async ({ page }) => {
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: 'Export all' }).click()
  await formatRow(page, 'Share as text').click()

  await expect.poll(async () => (await sharedTexts(page)).length).toBeGreaterThan(0)
  const texts = await sharedTexts(page)
  const text = texts[texts.length - 1]
  expect(text).toContain(BIZ)
  expect(text).toContain('Rami')
  expect(text).toContain('Huda')
})

test('CSV export has no business header', async ({ page }) => {
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: 'Export all' }).click()

  const { name, bytes } = await downloadBytes(page, () => formatRow(page, 'CSV').click())
  expect(name).toMatch(/\.csv$/)
  const csv = bytes.toString('utf8').replace(/^\uFEFF/, '')
  expect(csv).not.toContain(BIZ)
  expect(csv).not.toContain(BIZ_PHONE)
  expect(csv).toContain('Rami')
  expect(csv).toContain('Huda')
})

test('Excel export carries the business name inside the workbook', async ({ page }) => {
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: 'Export all' }).click()

  const { name, bytes } = await downloadBytes(page, () => formatRow(page, 'Excel').click())
  expect(name).toMatch(/\.xlsx$/)
  expect(bytes.length).toBeGreaterThan(1000)
  expect(unzipXmlText(bytes)).toContain(BIZ)
})

test('PDF export downloads a non-trivial PDF (pages are canvas JPEGs, so text is not in the bytes)', async ({ page }) => {
  await gotoTab(page, 'Employees')
  await page.getByRole('button', { name: 'Export all' }).click()

  const { name, bytes } = await downloadBytes(page, () => formatRow(page, 'PDF').click())
  expect(name).toMatch(/\.pdf$/)
  expect(bytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
  // The business name is drawn onto a canvas and embedded as a JPEG image (see src/lib/pdf.ts),
  // so it cannot be found in the raw bytes.
  expect(bytes.length).toBeGreaterThan(5000)
})
