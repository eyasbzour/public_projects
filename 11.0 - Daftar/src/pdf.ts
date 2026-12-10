// Report PDFs. Each A4 page is drawn on a canvas with the browser's own text engine (so Arabic
// joins and runs right to left correctly, which PDF libraries' built-in fonts can't do), then the
// pages are written into a minimal PDF as JPEG images. The text isn't selectable; it is right.

export type Align = 'start' | 'end'
export type Table = { columns: { label: string; width: number; align: Align }[]; rows: string[][]; totals?: string[][] }
export type Section = { title: string; subtitle?: string; table: Table }

const PAGE_W = 595.28, PAGE_H = 841.89 // A4 in points
const SCALE = 2 // canvas pixels per point
const MARGIN = 40, ROW = 22, HEAD = 26

type Style = { rtl: boolean; font: string; ink: string; muted: string; line: string; shade: string; accent: string }

/** Lays the sections out over as many pages as they need and returns each page as a canvas. */
export function drawPages(heading: string, subheading: string, sections: Section[], rtl: boolean): HTMLCanvasElement[] {
  const s: Style = {
    rtl,
    font: 'system-ui, "Noto Sans", "Noto Sans Arabic", sans-serif',
    ink: '#1d211f', muted: '#5d6661', line: '#d9dfdb', shade: '#eef2ef', accent: '#1d6b43',
  }
  const pages: HTMLCanvasElement[] = []
  let ctx!: CanvasRenderingContext2D
  let y = 0
  const width = PAGE_W - MARGIN * 2

  const newPage = () => {
    const c = document.createElement('canvas')
    c.width = Math.round(PAGE_W * SCALE)
    c.height = Math.round(PAGE_H * SCALE)
    ctx = c.getContext('2d')!
    ctx.scale(SCALE, SCALE)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, PAGE_W, PAGE_H)
    ctx.direction = rtl ? 'rtl' : 'ltr'
    pages.push(c)
    y = MARGIN
    // running header on every page
    text(heading, 0, width, 'start', 18, 700, s.accent, y + 18)
    text(subheading, 0, width, 'end', 11, 400, s.muted, y + 16)
    y += 36
    hline(y)
    y += 18
  }

  /** x0/x1 are measured from the start edge (left in LTR, right in RTL). */
  const text = (str: string, x0: number, x1: number, align: Align, size: number, weight: number, color: string, baseline: number) => {
    ctx.font = `${weight} ${size}px ${s.font}`
    ctx.fillStyle = color
    ctx.textAlign = align
    const edge = align === 'start' ? x0 + 4 : x1 - 4
    const x = rtl ? PAGE_W - MARGIN - edge : MARGIN + edge
    ctx.fillText(fit(ctx, str, x1 - x0 - 8), x, baseline)
  }
  const hline = (at: number) => {
    ctx.fillStyle = s.line
    ctx.fillRect(MARGIN, at, width, 0.75)
  }
  const row = (cells: string[], cols: Table['columns'], opts: { size: number; weight: number; color: string; fill?: string; height: number }) => {
    if (opts.fill) {
      ctx.fillStyle = opts.fill
      ctx.fillRect(MARGIN, y, width, opts.height)
    }
    let x = 0
    cells.forEach((cell, i) => {
      const w = cols[i].width * width
      text(cell, x, x + w, cols[i].align, opts.size, opts.weight, opts.color, y + opts.height / 2 + opts.size * 0.36)
      x += w
    })
    y += opts.height
  }
  const tableHead = (cols: Table['columns']) => row(cols.map((c) => c.label), cols, { size: 9.5, weight: 700, color: s.muted, fill: s.shade, height: HEAD })

  newPage()
  for (const sec of sections) {
    // keep a title with at least its header and two rows
    if (y + 40 + HEAD + ROW * 2 > PAGE_H - MARGIN) newPage()
    text(sec.title, 0, width, 'start', 14, 700, s.ink, y + 14)
    if (sec.subtitle) text(sec.subtitle, 0, width, 'end', 10, 400, s.muted, y + 13)
    y += 24
    tableHead(sec.table.columns)
    for (const r of sec.table.rows) {
      if (y + ROW > PAGE_H - MARGIN) {
        newPage()
        tableHead(sec.table.columns)
      }
      row(r, sec.table.columns, { size: 10, weight: 400, color: s.ink, height: ROW })
      hline(y)
    }
    for (const total of sec.table.totals ?? []) {
      if (y + ROW > PAGE_H - MARGIN) newPage()
      row(total, sec.table.columns, { size: 10.5, weight: 700, color: s.ink, fill: s.shade, height: ROW + 2 })
    }
    y += 26
  }
  return pages
}

/** Shortens a string with an ellipsis until it fits the width. */
function fit(ctx: CanvasRenderingContext2D, str: string, max: number) {
  if (ctx.measureText(str).width <= max) return str
  let s = str
  while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1)
  return s + '…'
}

/** A minimal PDF: one full-page JPEG per page. Returns the file as base64. */
export function pagesToPdf(pages: HTMLCanvasElement[]): string {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? enc.encode(b) : b
    chunks.push(bytes)
    size += bytes.length
  }
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = size
    push(`${n} 0 obj\n`)
    if (typeof body === 'string') push(body)
    else body()
    push('\nendobj\n')
  }

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  const pageIds = pages.map((_, i) => 3 + i * 3)
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  pages.forEach((canvas, i) => {
    const page = 3 + i * 3, content = page + 1, image = page + 2
    const jpeg = Uint8Array.from(atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]), (c) => c.charCodeAt(0))
    const draw = `q ${PAGE_W} 0 0 ${PAGE_H} 0 0 cm /Im0 Do Q`
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`)
    obj(content, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
    obj(image, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
      push(jpeg)
      push('\nendstream')
    })
  })
  const count = 3 + pages.length * 3
  const xref = size
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const all = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    all.set(c, at)
    at += c.length
  }
  let bin = ''
  for (let i = 0; i < all.length; i += 0x8000) bin += String.fromCharCode(...all.subarray(i, i + 0x8000))
  return btoa(bin)
}
