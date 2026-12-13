/** One thing the pencil does: a stroke along a mask path, or (without one) a dab that lands a dot. */
export type Step = { name: string; ms: number; lift: number; dab?: [number, number] }

const NS = 'http://www.w3.org/2000/svg'
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c) }
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3

function add(parent: Element, name: string, attrs: Record<string, string | number>) {
  const e = document.createElementNS(NS, name)
  for (const k in attrs) e.setAttribute(k, String(attrs[k]))
  parent.append(e)
  return e
}

/** How far along a path the hand is at a share of its time: slower round bends and at both ends. */
function pace(path: SVGPathElement, len: number) {
  const n = 160
  const pt = Array.from({ length: n + 1 }, (_, i) => path.getPointAtLength((len * i) / n))
  const at = [0]
  for (let i = 1; i <= n; i++) {
    const [a, b, c] = [pt[Math.max(0, i - 4)], pt[i], pt[Math.min(n, i + 4)]]
    let turn = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x))
    if (turn > Math.PI) turn = 2 * Math.PI - turn
    const end = Math.min(i, n - i) / n
    at.push(at[i - 1] + 0.55 + Math.cbrt(turn) * 0.9 + (end < 0.06 ? (0.06 - end) * 9 : 0))
  }
  return (share: number) => {
    const x = clamp(share) * at[n]
    let lo = 0
    let hi = n
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= x) lo = m; else hi = m }
    return (lo + clamp((x - at[lo]) / (at[hi] - at[lo]))) / n
  }
}

function drawPencil(svg: SVGSVGElement) {
  const shadow = add(svg, 'path', { d: 'M0 0L54 -20H470V20H54Z', fill: '#07180e' })
  const pencil = add(svg, 'g', {})
  for (const [d, fill] of [
    ['M66 -27H470V-9H66Z', '#2b8a58'], ['M66 -9H470V10H66Z', '#1c6d42'], ['M66 10H470V27H66Z', '#115231'], // barrel
    ['M0 0L66 -27Q74 -18 66 -9Q76 0 66 10Q74 19 66 27Z', '#ecd0a0'], ['M0 0L66 10Q74 19 66 27Z', '#d3b078'], // wood
    ['M-1 0L24 -10Q28 0 24 10Z', '#0f4a2b'], // lead
    ['M470 -28H508V28H470Z', '#e3b866'], ['M479 -28H484V28H479ZM493 -28H498V28H493Z', '#b98c3c'], // ferrule
    ['M508 -26H534Q548 -26 548 -12V12Q548 26 534 26H508Z', '#e99a8c'], // eraser
  ]) add(pencil, 'path', { d, fill })
  return { pencil, shadow }
}

/**
 * A pencil writes the word in `svg`: it uncovers the mask paths marked data-step, lands the dots
 * marked the same way, and sheds crumbs that the hand then sweeps off. `small` is for the header,
 * where only fewer and bigger crumbs can be seen. Returns a stop that leaves the word finished.
 */
export function writeWord(svg: SVGSVGElement, steps: Step[], { speed, small, wait = 0, onDone }: { speed: number; small?: boolean; wait?: number; onDone?: () => void }) {
  const part = (name: string) => svg.querySelector<SVGPathElement>(`[data-step="${name}"]`)!
  let clock = 420 // the pencil comes in
  const moves = steps.map((s) => {
    const el = part(s.name)
    const from = clock + s.lift
    clock = from + s.ms
    if (s.dab) {
      const p = { x: s.dab[0], y: s.dab[1] }
      return { el, from, to: clock, len: 0, along: (x: number) => x, at: () => p, a: p, b: p }
    }
    const len = el.getTotalLength()
    const along = pace(el, len)
    const at = (x: number) => el.getPointAtLength(len * along(x))
    el.style.strokeDasharray = `${len + 4} ${len + 400}`
    return { el, from, to: clock, len, along, at, a: at(0), b: at(1) }
  })
  const end = clock
  const total = end + 720

  const dust = add(svg, 'g', { fill: 'currentColor' })
  const crumbs = moves.flatMap((m) => {
    const n = m.len ? Math.round(m.len / (small ? 40 : 14)) : small ? 2 : 4
    return Array.from({ length: n }, (_, i) => {
      const x = (i + Math.random()) / n
      const [q, next] = [m.at(x), m.at(Math.min(1, x + 0.02))]
      const angle = Math.atan2(q.y - next.y, q.x - next.x) + (Math.random() - 0.5) * 2.4
      const throwBy = 18 + Math.random() * Math.random() * 105
      const r = (3.6 + Math.random() * Math.random() * 9.5) * (small ? 1.9 : 1)
      return {
        t: m.from + x * (m.to - m.from), x: q.x + (Math.random() - 0.5) * 34, y: q.y + (Math.random() - 0.5) * 30,
        dx: Math.cos(angle) * throwBy, dy: Math.sin(angle) * throwBy * 0.6 + 38 + Math.random() * 46,
        turn: Math.random() * 360, spin: (Math.random() - 0.5) * 420, shade: 0.5 + Math.random() * 0.45, late: Math.random(),
        el: add(dust, 'path', { opacity: 0, d: `M${-r} ${-r * 0.35}L${r * 0.2} ${-r * 0.6}L${r} ${r * 0.15}L${-r * 0.1} ${r * 0.55}Z` }),
      }
    })
  })
  const { pencil, shadow } = drawPencil(svg)
  const [first, last] = [moves[0], moves[moves.length - 1]]

  /** Where the tip is, how high off the paper (0 to 1), and how solid. */
  const tip = (t: number) => {
    if (t < first.from) {
      const x = easeOut(t / first.from)
      return { x: first.a.x + 250 * (1 - x), y: first.a.y - 210 * (1 - x), up: 1 - x, shown: smooth(t / 180) }
    }
    if (t >= end) {
      const x = smooth((t - end - 60) / 420)
      return { x: last.b.x + 330 * x, y: last.b.y - 190 * x, up: x, shown: 1 - smooth((t - end - 230) / 250) }
    }
    const i = moves.findIndex((m) => t < m.to)
    const m = moves[i]
    if (t >= m.from) {
      const x = (t - m.from) / (m.to - m.from)
      const p = m.at(x)
      return { x: p.x, y: p.y, up: m.len ? 0 : Math.abs(x - 0.5) * 0.16, shown: 1 }
    }
    const p = moves[i - 1]
    const x = smooth((t - p.to) / (m.from - p.to))
    return { x: p.b.x + (m.a.x - p.b.x) * x, y: p.b.y + (m.a.y - p.b.y) * x, up: Math.sin(Math.PI * x) * 0.34, shown: 1 }
  }

  const draw = (t: number) => {
    for (const m of moves) {
      const x = clamp((t - m.from) / (m.to - m.from))
      if (m.len) {
        m.el.style.strokeDashoffset = String((m.len + 4) * (1 - m.along(x)))
        m.el.style.visibility = t < m.from ? 'hidden' : ''
      } else m.el.style.opacity = String(smooth((t - m.from) / 70))
    }
    const q = tip(t)
    const lean = -50 - (q.x - 500) / 55 + Math.sin(t / 190) * 1.1
    pencil.setAttribute('transform', `translate(${q.x + q.up * 44} ${q.y - q.up * 64}) rotate(${lean})`)
    pencil.setAttribute('opacity', String(q.shown))
    shadow.setAttribute('transform', `translate(${q.x + 6 + q.up * 70} ${q.y + 8 + q.up * 40}) rotate(${lean + 9})`)
    shadow.setAttribute('opacity', String(0.15 * q.shown * (1 - q.up * 0.6)))
    for (const c of crumbs) {
      const age = t - c.t
      if (age < 0) continue
      const k = 1 - Math.exp(-age / 150)
      const swept = smooth((t - end - 60 - c.late * 200) / 440)
      c.el.setAttribute('transform', `translate(${c.x + c.dx * k + swept * (90 + c.late * 150)} ${c.y + c.dy * k - swept * (20 + c.late * 60)}) rotate(${c.turn + c.spin * k + swept * 160})`)
      c.el.setAttribute('opacity', String(c.shade * (1 - swept)))
    }
  }

  let frame = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    for (const e of [dust, pencil, shadow]) e.remove()
    for (const m of moves) m.el.removeAttribute('style')
  }
  let began = 0
  const tick = (now: number) => {
    began ||= now
    const t = Math.max(0, now - began - wait) * speed
    if (t >= total) { stop(); onDone?.(); return }
    draw(t)
    frame = requestAnimationFrame(tick)
  }
  draw(0)
  frame = requestAnimationFrame(tick)
  return stop
}
