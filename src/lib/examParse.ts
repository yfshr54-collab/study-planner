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
const WEEKDAY_STEMS = ['سبت', 'احد', 'اثنين', 'ثلاثاء', 'اربعاء', 'خميس', 'جمعة']
/** A cell that is only a (mis-read) weekday name, e.g. "لأربعا H". */
function isWeekdayLike(cell: string) {
  const letters = cell.replace(/[^\p{Script=Arabic}]/gu, '').replace(/[أإآ]/g, 'ا').replace(/ه$/, 'ة').replace(/^ال?/, '')
  if (letters.length < 3 || cell.replace(/[\p{Script=Arabic}\s]/gu, '').length > 2) return false
  return WEEKDAY_STEMS.some((w) => lev(letters, w) <= (w.length >= 5 ? 2 : 1))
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

/**
 * Rebuild visual rows from word boxes: a table read column by column becomes one line per row again.
 * Words whose vertical centres fall within half a line height are one row; right-to-left order,
 * with runs of Latin words put back left-to-right.
 */
export function rowsFromWords(words: OcrWord[]): string {
  const ws = words.filter((w) => w.text.trim())
  if (!ws.length) return ''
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
  const latin = (s: string) => /^[A-Za-z][A-Za-z.&'-]*$/.test(s)
  return rows
    .map((r) => {
      const sorted = r.ws.sort((a, b) => b.bbox.x1 - a.bbox.x1)
      const out: string[] = []
      let run: string[] = []
      const flush = () => { out.push(...run.reverse()); run = [] }
      // big horizontal gaps separate table cells
      let prev: OcrWord | null = null
      for (const w of sorted) {
        const gap = prev ? prev.bbox.x0 - w.bbox.x1 : 0
        if (prev && gap > h * 1.5) { flush(); out.push('|') }
        if (latin(w.text)) run.push(w.text)
        else { flush(); out.push(w.text) }
        prev = w
      }
      flush()
      return out.join(' ')
    })
    .join('\n')
}
