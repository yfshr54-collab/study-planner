/**
 * Image helpers for reading exam timetables on the device (no network).
 * Pure functions on grayscale bytes, so they run in the browser and in tests.
 */

export interface Rect { x: number; y: number; w: number; h: number }

export function toGray(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h)
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000
  return g
}

/** The part of the image that is not a dark margin (phone screenshots of a photo have black bars). */
export function contentBox(g: Uint8Array, w: number, h: number): Rect {
  const rowMean = (y: number, x0 = 0, x1 = w) => { let s = 0; for (let x = x0; x < x1; x++) s += g[y * w + x]; return s / (x1 - x0) }
  let top = 0, bot = h - 1
  while (top < h - 1 && rowMean(top) < 60) top++
  while (bot > top && rowMean(bot) < 60) bot--
  const colMean = (x: number) => { let s = 0; for (let y = top; y <= bot; y++) s += g[y * w + x]; return s / (bot - top + 1) }
  let left = 0, right = w - 1
  while (left < w - 1 && colMean(left) < 60) left++
  while (right > left && colMean(right) < 60) right--
  if (bot - top < 20 || right - left < 20) return { x: 0, y: 0, w, h }
  return { x: left, y: top, w: right - left + 1, h: bot - top + 1 }
}

/** Local-mean threshold (box of k×k pixels): 1 = ink. Handles shadows and grey paper in photos. */
export function binarize(g: Uint8Array, w: number, h: number, k = 31, C = 12): Uint8Array {
  const W = w + 1
  const ii = new Float64Array(W * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += g[y * w + x]
      ii[(y + 1) * W + x + 1] = ii[y * W + x + 1] + row
    }
  }
  const r = k >> 1
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const sum = ii[y1 * W + x1] - ii[y0 * W + x1] - ii[y1 * W + x0] + ii[y0 * W + x0]
      const mean = sum / ((y1 - y0) * (x1 - x0))
      out[y * w + x] = g[y * w + x] < mean - C ? 1 : 0
    }
  }
  return out
}

/**
 * Table cells = white regions enclosed by ruling lines. Returns them in reading order
 * (rows top to bottom, cells right to left), or [] when the image is not a ruled table.
 */
/** Thicken ink by r pixels (closes small breaks in ruling lines). */
export function dilate(ink: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let last = -1e9
    for (let x = 0; x < w; x++) { if (ink[y * w + x]) last = x; if (x - last <= r) tmp[y * w + x] = 1 }
    last = 1e9
    for (let x = w - 1; x >= 0; x--) { if (ink[y * w + x]) last = x; if (last - x <= r) tmp[y * w + x] = 1 }
  }
  const out = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) {
    let last = -1e9
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= r) out[y * w + x] = 1 }
    last = 1e9
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 1 }
  }
  return out
}

export function findCells(inkIn: Uint8Array, w: number, h: number, gap = 3): Rect[][] {
  const ink = gap ? dilate(inkIn, w, h, gap) : inkIn
  const label = new Int32Array(w * h).fill(-1)
  const cells: (Rect & { area: number })[] = []
  const stack = new Int32Array(w * h)
  let id = 0
  for (let start = 0; start < w * h; start++) {
    if (ink[start] || label[start] >= 0) continue
    let sp = 0
    stack[sp++] = start
    label[start] = id
    let area = 0, minX = w, minY = h, maxX = 0, maxY = 0
    while (sp) {
      const p = stack[--sp]
      area++
      const x = p % w, y = (p - x) / w
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0 && !ink[p - 1] && label[p - 1] < 0) { label[p - 1] = id; stack[sp++] = p - 1 }
      if (x < w - 1 && !ink[p + 1] && label[p + 1] < 0) { label[p + 1] = id; stack[sp++] = p + 1 }
      if (y > 0 && !ink[p - w] && label[p - w] < 0) { label[p - w] = id; stack[sp++] = p - w }
      if (y < h - 1 && !ink[p + w] && label[p + w] < 0) { label[p + w] = id; stack[sp++] = p + w }
    }
    id++
    const bw = maxX - minX + 1, bh = maxY - minY + 1
    // a cell: big enough for a word, mostly white inside its box, not the whole page
    if (bw >= 40 && bh >= 24 && area >= bw * bh * 0.5 && bw * bh <= w * h * 0.5) cells.push({ x: minX, y: minY, w: bw, h: bh, area })
  }
  if (cells.length < 4) return []
  // rows: cells whose vertical centres are within half a typical cell height
  const hs = cells.map((c) => c.h).sort((a, b) => a - b)
  const mh = hs[Math.floor(hs.length / 2)]
  const cy = (c: Rect) => c.y + c.h / 2
  cells.sort((a, b) => cy(a) - cy(b))
  const rows: Rect[][] = []
  for (const c of cells) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(cy(c) - cy(row[0])) <= mh * 0.5) row.push(c)
    else rows.push([c])
  }
  for (const r of rows) r.sort((a, b) => b.x - a.x)
  // a real table has several rows with more than one cell
  if (rows.filter((r) => r.length >= 2).length < 2) return []
  return rows.map((r) => r.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })))
}
