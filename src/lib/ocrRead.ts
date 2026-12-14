/**
 * Reading an exam timetable image on the device: cell-by-cell when it is a ruled table,
 * plus a whole-page pass that fills what the cells missed. No network, no AI service.
 */
import { findCells, type Rect } from './ocrGrid'
import { parseOcrTable, rowsDetailed, type OcrRow, type OcrWord, type ParsedTable } from './examParse'

export type Psm = '3' | '6'
/** One OCR engine (a tesseract worker with some languages). `img` is whatever makeImage returned. */
export type Recognize = (img: unknown, psm: Psm) => Promise<{ text: string; words: OcrWord[] }>

export interface ReadInput {
  ink: Uint8Array // 1 = ink, binarized
  width: number
  height: number
  main: Recognize // Arabic + English: names
  digits?: Recognize // Persian model: better with ٠١٢٣ digits
  /** image of the whole page (rect null) or of one cell with a white margin */
  makeImage: (rect: Rect | null) => unknown
  onProgress?: (done: number, total: number) => void
  ref?: Date
}

const score = (t: ParsedTable) => t.rows.filter((r) => r.date && r.cols.some(Boolean)).length + t.rows.length * 0.1

export async function readTimetable(inp: ReadInput): Promise<{ table: ParsedTable; text: string }> {
  const { ink, width, height, main, digits, makeImage, onProgress, ref = new Date() } = inp
  const grid = findCells(ink, width, height)
  const cellCount = grid.reduce((a, r) => a + r.length, 0)
  const total = (digits ? 2 : 1) + cellCount + (digits ? Math.ceil(cellCount / 3) : 0)
  let done = 0
  const tick = () => onProgress?.(++done, total)

  // whole page
  const page = makeImage(null)
  const pa = await main(page, '3'); tick()
  const pageA = rowsDetailed(pa.words)
  let pageB: OcrRow[] = []
  if (digits) { pageB = rowsDetailed((await digits(page, '3')).words); tick() }
  const pageTable = parseOcrTable(pageA, pageB, ref)
  const pageText = pageA.map((r) => r.cells.map((c) => c.text).join(' | ')).join('\n')
  if (!grid.length) return { table: pageTable, text: pageText }

  // cell by cell
  const rowsA: OcrRow[] = []
  const rowsB: OcrRow[] = []
  for (const row of grid) {
    const cy = row.reduce((a, c) => a + c.y + c.h / 2, 0) / row.length
    const h = Math.min(...row.map((c) => c.h)) * 0.4
    const ca: OcrRow['cells'] = []
    const cb: OcrRow['cells'] = []
    for (const c of row) {
      const img = makeImage(c)
      const ta = (await main(img, '6')).text.replace(/\s+/g, ' ').trim(); tick()
      ca.push({ text: ta, x0: c.x, x1: c.x + c.w })
      if (digits && (/[0-9٠-٩۰-۹/]/.test(ta) || ta.length < 3)) {
        const tb = (await digits(img, '6')).text.replace(/\s+/g, ' ').trim(); tick()
        cb.push({ text: tb, x0: c.x, x1: c.x + c.w })
      }
    }
    rowsA.push({ cy, h, cells: ca })
    if (cb.length) rowsB.push({ cy, h, cells: cb })
  }
  onProgress?.(total, total)
  // other readings of the same rows: digits pass on cells, then the whole-page passes
  const cellTable = parseOcrTable(rowsA, [...rowsB, ...pageA, ...pageB], ref)
  const cellText = rowsA.map((r) => r.cells.map((c) => c.text).filter(Boolean).join(' | ')).join('\n')
  return score(cellTable) >= score(pageTable) ? { table: cellTable, text: cellText } : { table: pageTable, text: pageText }
}
