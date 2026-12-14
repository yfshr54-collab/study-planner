/**
 * Turns OCR text of an exam timetable into rows {title, date, time}.
 * Local rules only (no AI): dates in many Arabic/English forms, d/m before m/d (Egypt).
 */

export interface ParsedExam {
  title: string
  date: string // YYYY-MM-DD ('' when not found)
  time: string // HH:MM or ''
  source: string // the text line(s) it came from
}

const MONTHS: [RegExp, number][] = [
  [/^(يناير|كانون\s*الثاني|jan(uary)?)$/i, 1],
  [/^(فبراير|شباط|feb(ruary)?)$/i, 2],
  [/^(مارس|آذار|اذار|mar(ch)?)$/i, 3],
  [/^(ابريل|أبريل|إبريل|نيسان|apr(il)?)$/i, 4],
  [/^(مايو|ايار|أيار|may)$/i, 5],
  [/^(يونيو|يونية|حزيران|jun(e)?)$/i, 6],
  [/^(يوليو|يولية|تموز|jul(y)?)$/i, 7],
  [/^(اغسطس|أغسطس|آب|اب|aug(ust)?)$/i, 8],
  [/^(سبتمبر|أيلول|ايلول|sep(t(ember)?)?)$/i, 9],
  [/^(اكتوبر|أكتوبر|تشرين\s*الأول|تشرين\s*الاول|oct(ober)?)$/i, 10],
  [/^(نوفمبر|تشرين\s*الثاني|nov(ember)?)$/i, 11],
  [/^(ديسمبر|كانون\s*الأول|كانون\s*الاول|dec(ember)?)$/i, 12],
]
const MONTH_WORDS = 'يناير|فبراير|مارس|ابريل|أبريل|إبريل|مايو|يونيو|يونية|يوليو|يولية|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر|كانون\\s*الثاني|كانون\\s*الأول|كانون\\s*الاول|شباط|آذار|اذار|نيسان|أيار|ايار|حزيران|تموز|آب|أيلول|ايلول|تشرين\\s*الأول|تشرين\\s*الاول|تشرين\\s*الثاني|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'

/** Whole-word match that works for Arabic too (\b is ASCII-only in JS). */
const words = (alts: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${alts})(?![\\p{L}\\p{M}])`, 'giu')
const WEEKDAY_WORDS = words('(?:ال)?(?:سبت|أحد|احد|اثنين|إثنين|اثنان|ثلاثاء|ثلاثا|أربعاء|اربعاء|أربعا|خميس|جمعة|جمعه)|(?:sat|sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri)(?:day)?')
// "التاريخ" is also a subject (History): only treated as a label on lines without a date
const DATE_LABEL = words('التاريخ|تاريخ')
const NOISE_WORDS = words('يوم|اليوم|الموافق|الساعة|الساعه|ساعة|الزمن|المدة|المده|من|إلى|الى|حتى|المادة|الماده|مادة|ماده|الفترة|الفتره|صباحا|صباحًا|مساء|مساءً|ص|م|am|pm|date|time|day|subject|exam')
const MONTH_RE = words(MONTH_WORDS)

export function normalizeDigits(s: string) {
  return s
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/ـ/g, '') // tatweel
    .replace(/[‏‎؜]/g, '')
    .replace(/[٫]/g, '.')
    .replace(/[٬،]/g, ',')
}

const pad = (n: number) => String(n).padStart(2, '0')

function validDate(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(y, m - 1, d)
  return dt.getMonth() === m - 1 && dt.getDate() === d
}

/** A date without a year means its next occurrence (from 60 days ago, to keep a just-started season). */
function withYear(m: number, d: number, ref: Date) {
  const y = ref.getFullYear()
  const cand = new Date(y, m - 1, d)
  const back = new Date(ref)
  back.setDate(back.getDate() - 60)
  return cand < back ? y + 1 : y
}

function fixYear(y: number) {
  return y < 100 ? 2000 + y : y
}

interface Found { date: string; index: number; length: number }

export function findDate(line: string, ref = new Date()): Found | null {
  const s = line
  // yyyy-mm-dd / yyyy/mm/dd
  let m = s.match(/(\d{4})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{1,2})/)
  if (m && validDate(+m[1], +m[2], +m[3])) return { date: `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`, index: m.index!, length: m[0].length }
  // dd/mm/yyyy (or mm/dd when the first part is > 12)
  m = s.match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{2,4})/)
  if (m) {
    let d = +m[1], mo = +m[2]
    const y = fixYear(+m[3])
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]
    if (validDate(y, mo, d)) return { date: `${y}-${pad(mo)}-${pad(d)}`, index: m.index!, length: m[0].length }
  }
  // d + month name (+ year)
  const re = new RegExp(`(\\d{1,2})\\s*(?:من\\s*)?(?:شهر\\s*)?(${MONTH_WORDS})\\.?\\s*,?\\s*(\\d{4})?`, 'i')
  m = s.match(re)
  if (m) {
    const mo = MONTHS.find(([r]) => r.test(m![2].replace(/\s+/g, ' ').trim()))?.[1]
    const d = +m[1]
    if (mo) {
      const y = m[3] ? +m[3] : withYear(mo, d, ref)
      if (validDate(y, mo, d)) return { date: `${y}-${pad(mo)}-${pad(d)}`, index: m.index!, length: m[0].length }
    }
  }
  // month name + d (+ year)  e.g. "January 12, 2027"
  const re2 = new RegExp(`(${MONTH_WORDS})\\.?\\s*(\\d{1,2})(?:\\s*,?\\s*(\\d{4}))?`, 'i')
  m = s.match(re2)
  if (m) {
    const mo = MONTHS.find(([r]) => r.test(m![1].replace(/\s+/g, ' ').trim()))?.[1]
    const d = +m[2]
    if (mo) {
      const y = m[3] ? +m[3] : withYear(mo, d, ref)
      if (validDate(y, mo, d)) return { date: `${y}-${pad(mo)}-${pad(d)}`, index: m.index!, length: m[0].length }
    }
  }
  // dd/mm without year
  m = s.match(/(?<![\d:])(\d{1,2})\s*[/\-]\s*(\d{1,2})(?![\d/\-:])/)
  if (m) {
    let d = +m[1], mo = +m[2]
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]
    const y = withYear(mo, d, ref)
    if (validDate(y, mo, d)) return { date: `${y}-${pad(mo)}-${pad(d)}`, index: m.index!, length: m[0].length }
  }
  return null
}

export function findTime(line: string): { time: string; index: number; length: number } | null {
  const m = line.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*(ص|م|صباحا|صباحًا|مساء|مساءً|am|pm)?/i)
  if (m) {
    let h = +m[1]
    const min = +m[2]
    if (h > 23 || min > 59) return null
    const ap = (m[3] || '').toLowerCase()
    if ((ap.startsWith('م') || ap === 'pm') && h < 12) h += 12
    if ((ap.startsWith('ص') || ap === 'am') && h === 12) h = 0
    return { time: `${pad(h)}:${pad(min)}`, index: m.index!, length: m[0].length }
  }
  const m2 = line.match(/الساع[ةه]\s*(\d{1,2})\s*(ص|م|صباحا|صباحًا|مساء|مساءً)?/)
  if (m2) {
    let h = +m2[1]
    if ((m2[2] || '').startsWith('م') && h < 12) h += 12
    if (h > 23) return null
    return { time: `${pad(h)}:00`, index: m2.index!, length: m2[0].length }
  }
  return null
}

export function cleanTitle(s: string, lineHasDate = false) {
  const arabic = /\p{Script=Arabic}/u.test(s)
  return (lineHasDate ? s : s.replace(DATE_LABEL, ' '))
    .replace(arabic ? /(?<![A-Za-z])[A-Za-z]{1,2}(?![A-Za-z])/g : /$^/, ' ')
    .replace(WEEKDAY_WORDS, ' ')
    .replace(MONTH_RE, ' ')
    .replace(NOISE_WORDS, ' ')
    .replace(/[0-9]+/g, ' ')
    .replace(/[|_\-–—:;,.()[\]{}/\\'"«»*•●▪◦~=+<>!?؟]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function lev(a: string, b: string) {
  const m = a.length, n = b.length
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[m][n]
}
/** Index = JS weekday (0 Sunday … 6 Saturday). */
const WEEKDAY_STEMS = ['احد', 'اثنين', 'ثلاثاء', 'اربعاء', 'خميس', 'جمعة', 'سبت']
const EN_WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** Arabic letters only, with Persian/variant forms folded (OCR with the Persian model gives ی ک). */
const arLetters = (s: string) =>
  s.replace(/[^\p{Script=Arabic}]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/[یى]/g, 'ي').replace(/ک/g, 'ك').replace(/ه$/, 'ة').replace(/^ال?/, '')

function weekdayOfToken(tok: string): number | null {
  const en = tok.toLowerCase().match(/^(sun|mon|tue|wed|thu|fri|sat)/)
  if (en) return EN_WEEKDAYS.indexOf(en[1])
  let best: number | null = null
  let bestD = 9
  // OCR sometimes returns an Arabic word with its letters reversed (السبت -> تبسلا)
  for (const t of [tok, [...tok].reverse().join('')]) {
    const l = arLetters(t)
    if (l.length < 3) continue
    WEEKDAY_STEMS.forEach((w, i) => {
      const d = lev(l, w)
      if (d <= (w.length >= 5 ? 2 : 1) && d < bestD) { best = i; bestD = d }
    })
  }
  return best
}

/** Weekday named anywhere in the text (tokens), or null. */
export function weekdayIn(text: string): number | null {
  for (const tok of text.split(/[^\p{L}]+/u)) {
    const w = weekdayOfToken(tok)
    if (w !== null) return w
  }
  return null
}

/** A cell that is only a (mis-read) weekday name, e.g. "لأربعا H". */
function isWeekdayLike(cell: string) {
  if (cell.replace(/[\p{Script=Arabic}\s]/gu, '').length > 2) return false
  return weekdayOfToken(cell.replace(/[^\p{Script=Arabic}]/gu, '')) !== null
}

const hasLetters = (s: string) => /[\p{L}]{2,}/u.test(s)

export function parseExamText(text: string, ref = new Date()): ParsedExam[] {
  const lines = normalizeDigits(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out: ParsedExam[] = []
  const pendingNames: string[] = [] // names seen without a date
  let pendingDate: { date: string; time: string; source: string } | null = null

  for (const raw of lines) {
    // cells: "|" comes from rowsFromWords (wide gaps), tabs/2+ spaces from plain text
    const cells = raw.split(/\s*\|\s*|\t+|\s{3,}/).filter((c) => c.trim())
    let d: Found | null = null
    let tm: ReturnType<typeof findTime> = null
    const names: string[] = []
    for (const cell of cells) {
      let rest = cell
      const cd: Found | null = d ? null : findDate(rest, ref)
      if (cd) {
        d = cd
        rest = rest.slice(0, cd.index) + ' ' + rest.slice(cd.index + cd.length)
      }
      const ct: ReturnType<typeof findTime> = tm ? null : findTime(rest)
      if (ct) {
        tm = ct
        rest = rest.slice(0, ct.index) + ' ' + rest.slice(ct.index + ct.length)
      }
      const c = cleanTitle(rest, !!d)
      // the rest of a date/time cell is OCR noise (e.g. "ص" read as "we")
      if ((cd || ct) && c.length <= 3) continue
      if (!c || isWeekdayLike(c)) continue
      names.push(c)
    }
    const time = tm?.time || ''
    const name = names.join(' ').replace(/\s+/g, ' ').trim()
    const named = hasLetters(name) && name.length >= 2

    if (d && named) {
      out.push({ title: name, date: d.date, time, source: raw })
      pendingDate = null
    } else if (d) {
      // date line without a name: pair with a name seen just before, else wait for the next one
      const prev = pendingNames.pop()
      if (prev) out.push({ title: prev, date: d.date, time, source: raw })
      else pendingDate = { date: d.date, time, source: raw }
    } else if (named) {
      if (pendingDate) {
        out.push({ title: name, date: pendingDate.date, time: pendingDate.time || time, source: `${pendingDate.source} / ${raw}` })
        pendingDate = null
      } else if (tm && out.length && !out[out.length - 1].time) {
        out[out.length - 1].time = time
      } else {
        pendingNames.splice(0, pendingNames.length, name)
      }
    } else if (tm && out.length && !out[out.length - 1].time) {
      out[out.length - 1].time = time
    }
  }

  // drop header-like rows and duplicates
  const seen = new Set<string>()
  return out.filter((r) => {
    if (/^(جدول|امتحانات|الامتحانات|exam|schedule|timetable)/i.test(r.title) && r.title.length < 25 && !r.date) return false
    const k = r.title + '|' + r.date
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export interface OcrWord { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }
export interface OcrCell { text: string; x0: number; x1: number }
export interface OcrRow { cy: number; h: number; cells: OcrCell[] }

/**
 * Rebuild visual rows from word boxes: a table read column by column becomes one line per row again.
 * Words whose vertical centres fall within about half a line height are one row; right-to-left order,
 * with runs of Latin words put back left-to-right; wide gaps split cells.
 */
export function rowsDetailed(words: OcrWord[]): OcrRow[] {
  const ws = words.filter((w) => w.text.trim())
  if (!ws.length) return []
  const hs = ws.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)
  const h = hs[Math.floor(hs.length / 2)] || 10
  const items = ws.map((w) => ({ w, cy: (w.bbox.y0 + w.bbox.y1) / 2 })).sort((a, b) => a.cy - b.cy)
  const rows: { cy: number; ws: OcrWord[] }[] = []
  for (const it of items) {
    const r = rows.find((x) => Math.abs(x.cy - it.cy) <= h * 0.55)
    if (r) {
      r.ws.push(it.w)
      r.cy = (r.cy * (r.ws.length - 1) + it.cy) / r.ws.length
    } else rows.push({ cy: it.cy, ws: [it.w] })
  }
  rows.sort((a, b) => a.cy - b.cy)
  const latin = (t: string) => /^[A-Za-z][A-Za-z.&'-]*$/.test(t)
  return rows.map((r) => {
    const sorted = r.ws.sort((a, b) => b.bbox.x1 - a.bbox.x1)
    const cells: OcrCell[] = []
    let cur: OcrWord[] = []
    const flushCell = () => {
      if (!cur.length) return
      const out: string[] = []
      let run: string[] = []
      for (const w of cur) {
        if (latin(w.text)) run.push(w.text)
        else { out.push(...run.reverse(), w.text); run = [] }
      }
      out.push(...run.reverse())
      cells.push({ text: out.join(' '), x0: Math.min(...cur.map((w) => w.bbox.x0)), x1: Math.max(...cur.map((w) => w.bbox.x1)) })
      cur = []
    }
    let prev: OcrWord | null = null
    for (const w of sorted) {
      if (prev && prev.bbox.x0 - w.bbox.x1 > h * 1.5) flushCell()
      prev = w
      // table borders read as "|" or "[": cell separators, not text
      const t = w.text.trim()
      if (/^[|[\]¦]+$/.test(t)) { flushCell(); continue }
      const lead = /^[|[\]]/.test(t)
      const trail = /[|[\]]$/.test(t)
      const clean = t.replace(/^[|[\]]+|[|[\]]+$/g, '')
      // right-to-left: the right end of the word comes first
      if (trail) flushCell()
      if (clean) cur.push({ ...w, text: clean })
      if (lead) flushCell()
    }
    flushCell()
    return { cy: r.cy, h, cells }
  })
}

export function rowsFromWords(words: OcrWord[]): string {
  return rowsDetailed(words).map((r) => r.cells.map((c) => c.text).join(' | ')).join('\n')
}

const DAY = 86400000
/**
 * OCR often confuses digits (2026 read 2029, 9 read 4, 1 read 11). Use the weekday printed next to the date and a
 * plausible window (−3 … +18 months) to pick the nearest valid reading. Returns '' if nothing fits.
 */
export function fixDate(iso: string, weekday: number | null, ref = new Date()): string {
  const [Y, M, D] = iso.split('-').map(Number)
  const lo = ref.getTime() - 90 * DAY
  const hi = ref.getTime() + 550 * DAY
  const ok = (y: number, m: number, d: number) => {
    if (!validDate(y, m, d)) return false
    const t = new Date(y, m - 1, d).getTime()
    return t >= lo && t <= hi && (weekday === null || new Date(y, m - 1, d).getDay() === weekday)
  }
  if (ok(Y, M, D)) return iso
  const yPlausible = Y >= ref.getFullYear() - 1 && Y <= ref.getFullYear() + 2
  const uniq = (a: number[]) => [...new Set(a)].filter((n) => n > 0)
  const years = uniq([Y, ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1, ref.getFullYear() + 2])
  // look-alike digits between Arabic-Indic and Persian/Latin shapes (٣/۴, ٦/۹, ٢/7)
  const CONF: Record<string, string> = { '3': '4', '4': '3', '6': '9', '9': '6', '2': '7', '7': '2' }
  const swaps = (n: number) => {
    const t = String(n)
    return [...t].flatMap((ch, i) => (CONF[ch] ? [Number(t.slice(0, i) + CONF[ch] + t.slice(i + 1))] : []))
  }
  const months = uniq([M, M % 10, Math.floor(M / 10), M - 10, ...swaps(M)]).filter((m) => m <= 12)
  const days = uniq([D, D % 10, Math.floor(D / 10), D - 10, D - 20, D - 30, ...swaps(D)]).filter((d) => d <= 31)
  let best = ''
  let bestCost = 3.1
  for (const y of years) for (const m of months) for (const d of days) {
    if (!ok(y, m, d)) continue
    const t = new Date(y, m - 1, d).getTime()
    // tie-break: the date nearer to today
    const cost = (y !== Y ? (yPlausible ? 1 : 0.2) : 0) + (m !== M ? 1.5 : 0) + (d !== D ? 1.5 : 0) + (Math.abs(t - ref.getTime()) / DAY) * 0.0001
    if (cost < bestCost) { bestCost = cost; best = `${y}-${pad(m)}-${pad(d)}` }
  }
  if (best) return best
  // weekday unreadable or misleading: plausibility alone
  return weekday !== null ? fixDate(iso, null, ref) : ''
}

export interface TableRow { date: string; time: string; cols: string[]; source: string }
export interface ParsedTable { rows: TableRow[]; columns: { label: string; sample: string }[] }

interface Line { cy: number; h: number; date: Found | null; dateCellText: string; latinDate: boolean; wd: number | null; time: string; names: { text: string; xc: number }[]; source: string }

const fold = (s: string) => s.replace(/ی/g, 'ي').replace(/ک/g, 'ك').replace(/[ًٌٍَُِّْ]/g, '')
const hasArabic = (s: string) => /\p{Script=Arabic}{2,}/u.test(s)

function toLine(r: OcrRow, ref: Date): Line {
  const texts = r.cells.map((c) => fold(normalizeDigits(c.text)))
  let date: Found | null = null
  let dateCellText = ''
  let latinDate = false
  let time = ''
  const names: Line['names'] = []
  r.cells.forEach((c, i) => {
    let rest = texts[i]
    const d = findDate(rest, ref)
    if (d && !date) { date = d; dateCellText = rest; latinDate = !/[٠-٩۰-۹]/.test(c.text) }
    if (d) rest = rest.slice(0, d.index) + ' ' + rest.slice(d.index + d.length)
    const t = findTime(rest)
    if (t) {
      if (!time) time = t.time
      rest = rest.slice(0, t.index) + ' ' + rest.slice(t.index + t.length)
    }
    let name = cleanTitle(rest, !!d)
    // weekday words at the edges of a name cell (date and name cells read as one)
    const toks = name.split(' ')
    while (toks.length && weekdayOfToken(toks[0]) !== null) toks.shift()
    while (toks.length && weekdayOfToken(toks[toks.length - 1]) !== null) toks.pop()
    name = toks.join(' ')
    if ((d || t) && name.length <= 3) return
    if (!hasLetters(name) || isWeekdayLike(name)) return
    names.push({ text: name, xc: (c.x0 + c.x1) / 2 })
  })
  const first = texts[0] || ''
  const last = texts[texts.length - 1] || ''
  const wd = weekdayIn(dateCellText) ?? weekdayIn(first) ?? weekdayIn(last) ?? weekdayIn(texts.filter((t) => isWeekdayLike(t)).join(' '))
  return { cy: r.cy, h: r.h, date, dateCellText, latinDate, wd, time, names, source: r.cells.map((c) => c.text).join(' | ') }
}

/** Cost of reading a date: 0 = exactly plausible (and on the printed weekday), higher = needed fixing. */
function dateCost(found: Found, wd: number | null, ref: Date) {
  const iso = fixDate(found.date, wd, ref)
  if (!iso) return { iso, cost: 99 }
  // off the printed weekday: only plausibility was used
  const wdMiss = wd !== null && parseDay(iso).getDay() !== wd ? 2 : 0
  const Y = Number(found.date.slice(0, 4))
  // an impossible year means the digits were misread
  const badYear = Y < ref.getFullYear() - 1 || Y > ref.getFullYear() + 2 ? 0.5 : 0
  const a = found.date.split('-'), b = iso.split('-')
  const changed = a.reduce((n, x, i) => n + (x !== b[i] ? 1 : 0), 0)
  // tie-break: the nearer date
  const dist = Math.abs(parseDay(iso).getTime() - ref.getTime()) / (400 * DAY)
  return { iso, cost: changed + wdMiss + badYear + dist * 0.1 }
}
const parseDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }

/**
 * Structured parse of OCR rows. `altRows` (optional) is a second OCR pass (Persian model: better with ٠١٢٣ digits):
 * each of its rows helps the nearest main row with its date, and with names the main pass could not read.
 * Subject cells are grouped into columns by position, e.g. one column per department.
 */
export function parseOcrTable(rows: OcrRow[], altRows: OcrRow[] = [], ref = new Date()): ParsedTable {
  let lines = rows.map((r) => toLine(r, ref))
  const alts = altRows.map((r) => toLine(r, ref))
  const nearestLine = (cy: number, h: number) => {
    let bi = -1
    lines.forEach((l, i) => {
      if (Math.abs(l.cy - cy) <= Math.max(l.h, h) * 0.9 && (bi < 0 || Math.abs(l.cy - cy) < Math.abs(lines[bi].cy - cy))) bi = i
    })
    return bi
  }
  const altFor = new Map<number, Line[]>()
  for (const a of alts) {
    const i = nearestLine(a.cy, a.h)
    if (i >= 0) altFor.set(i, [...(altFor.get(i) || []), a])
  }

  // dates: the main reading or any other reading of the same row, whichever needs the least fixing
  const iso: string[] = lines.map((l, i) => {
    const as = altFor.get(i) || []
    // clear Latin digits with a sensible year are taken as written (the digit look-alike fixes are for ٠١٢٣ digits)
    if (l.date && l.latinDate) {
      const y = Number((l.date as Found).date.slice(0, 4))
      if (y >= ref.getFullYear() - 1 && y <= ref.getFullYear() + 2) return (l.date as Found).date
    }
    const wd = l.wd ?? as.find((a) => a.wd !== null)?.wd ?? null
    const opts = [l.date, ...as.map((a) => a.date)].filter(Boolean).map((f) => dateCost(f as Found, wd, ref))
    opts.sort((x, y) => x.cost - y.cost)
    return opts[0] && opts[0].cost < 99 ? opts[0].iso : ''
  })

  type L = Line & { iso: string; alt?: Line[] }
  let ls: L[] = lines.map((l, i) => ({ ...l, iso: iso[i], alt: altFor.get(i) || [] })).filter((l) => l.iso || l.names.length || l.time)

  // date-only line + nearby name-only line (cells are often top-aligned while the date is centred)
  const near = (a: Line, b: Line) => Math.abs(a.cy - b.cy) <= Math.max(a.h, b.h) * 2.2
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]
    if (!l.iso || l.names.length) continue
    const cands = [ls[i - 1], ls[i + 1]].filter((x) => x && near(x, l) && x.names.length && (!x.iso || x.iso === l.iso))
    const pick = cands.sort((a, b) => Math.abs(a.cy - l.cy) - Math.abs(b.cy - l.cy))[0]
    if (pick && !pick.iso) {
      l.names = pick.names
      l.alt = [...(l.alt || []), ...(pick.alt || [])]
      l.time = l.time || pick.time
      l.source = `${pick.source} / ${l.source}`
      ls.splice(ls.indexOf(pick), 1)
      i = -1
    } else if (pick) {
      ls.splice(i, 1) // same date already on the row with the names
      i = -1
    }
  }
  const firstDated = ls.findIndex((l) => l.iso)
  if (firstDated < 0) return { rows: [], columns: [] }
  const headerA = ls.slice(0, firstDated).filter((l) => !l.iso)
  const headerB = alts.filter((a) => a.cy < ls[firstDated].cy - ls[firstDated].h * 0.9)
  // wrapped second lines of cells: append to the dated row just above
  const dated: L[] = []
  for (const l of ls.slice(firstDated)) {
    if (l.iso) dated.push(l)
    else if (dated.length && near(dated[dated.length - 1], l)) dated[dated.length - 1].names.push(...l.names.filter((n) => n.text.length > 2))
  }
  lines = []
  ls = []

  const allNames = dated.flatMap((l) => l.names.map((n) => n.text))
  const arabicTable = allNames.filter(hasArabic).length >= allNames.length * 0.6
  // in an Arabic table, Latin fragments inside names are OCR noise
  const tidy = (t: string) => (arabicTable && hasArabic(t) ? t.replace(/(?<![\p{L}])[A-Za-z][A-Za-z.]*(?![\p{L}])/gu, ' ').replace(/\s+/g, ' ').trim() : t)
  const usable = (t: string) => !!t && (!arabicTable || hasArabic(t))

  // columns: cluster name centres (right to left)
  const W = Math.max(1, ...rows.flatMap((r) => r.cells.map((c) => c.x1)))
  const h = dated[0].h
  const xs = dated.flatMap((l) => l.names.filter((n) => usable(tidy(n.text))).map((n) => n.xc)).sort((a, b) => b - a)
  const clusters: number[][] = []
  for (const x of xs) {
    const last = clusters[clusters.length - 1]
    if (last && last[last.length - 1] - x <= Math.max(h * 4, W * 0.08)) last.push(x)
    else clusters.push([x])
  }
  const big = clusters.filter((c) => c.length >= Math.max(1, Math.ceil(dated.length * 0.3)))
  const centers = (big.length ? big : clusters).map((c) => c.reduce((a, b) => a + b, 0) / c.length)
  if (!centers.length) centers.push(W / 2)
  const colOf = (x: number) => centers.reduce((bi, c, i) => (Math.abs(c - x) < Math.abs(centers[bi] - x) ? i : bi), 0)

  const out: TableRow[] = dated.map((l) => {
    const cols = centers.map(() => [] as string[])
    for (const n of l.names) { const t = tidy(n.text); if (usable(t)) cols[colOf(n.xc)].push(t) }
    // fill unreadable cells from the second pass
    cols.forEach((c, i) => {
      if (c.length) return
      for (const a of l.alt || []) {
        const b = a.names.filter((n) => colOf(n.xc) === i).map((n) => tidy(n.text)).filter(usable)
        if (b.length) { c.push(...b); break }
      }
    })
    return { date: l.iso, time: l.time, cols: cols.map((c) => c.join(' ').replace(/\s+/g, ' ').trim()), source: l.source }
  }).filter((r) => r.cols.some(Boolean) || dated.every((l) => !l.names.length))

  // labels: header names closest above the table, per column
  const columns = centers.map((c, i) => {
    let label = ''
    for (const hl of [...headerA.slice().reverse(), ...headerB.slice().reverse()]) {
      for (const n of hl.names) {
        const t = tidy(n.text)
        if (!label && usable(t) && arLetters(t).length + (t.match(/[A-Za-z]/g)?.length || 0) >= 3 && colOf(n.xc) === i && Math.abs(n.xc - c) < W * 0.1) label = t
      }
    }
    // the longest reading is usually the clearest example of what the column holds
    const sample = out.map((r) => r.cols[i]).filter(Boolean).sort((a, b) => b.length - a.length)[0] || ''
    return { label, sample }
  })
  return { rows: out, columns }
}
