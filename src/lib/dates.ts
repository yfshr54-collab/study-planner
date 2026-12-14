import { getSettings } from './settings'

export const pad = (n: number) => String(n).padStart(2, '0')

export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number): string {
  const d = parseDay(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export const today = () => dayKey()

export function weekStartKey(key: string = today()): string {
  const ws = getSettings().weekStart
  const d = parseDay(key)
  const diff = (d.getDay() - ws + 7) % 7
  return addDays(key, -diff)
}

export function monthStartKey(key: string = today()): string {
  return key.slice(0, 8) + '01'
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
}

export function rangeDays(from: string, to: string): string[] {
  const out: string[] = []
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k)
  return out
}

const loc = () => (getSettings().numerals === 'latn' ? 'ar-EG-u-nu-latn' : 'ar-EG')

export function num(n: number, digits = 0): string {
  return new Intl.NumberFormat(loc(), { maximumFractionDigits: digits }).format(n)
}

export function fmtDate(key: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return new Intl.DateTimeFormat(loc(), opts).format(parseDay(key))
}

export function hijri(key: string = today()): string {
  const d = parseDay(key)
  d.setDate(d.getDate() + (getSettings().hijriOffset || 0))
  try {
    const nu = getSettings().numerals === 'latn' ? '-nu-latn' : ''
    return new Intl.DateTimeFormat(`ar-SA-u-ca-islamic-umalqura${nu}`, { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
  } catch {
    return ''
  }
}

export const WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
export const WEEKDAYS_SHORT = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']

export function orderedWeekdays(): number[] {
  const ws = getSettings().weekStart
  return Array.from({ length: 7 }, (_, i) => (ws + i) % 7)
}

/** 3725 sec => "1:02:05" ; mm:ss under an hour */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const str = h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
  return getSettings().numerals === 'latn' ? str : str.replace(/\d/g, (c) => '٠١٢٣٤٥٦٧٨٩'[+c])
}

/** minutes => "١ س ٢٠ د" */
export function dur(minutes: number): string {
  const m = Math.round(minutes)
  if (m < 60) return `${num(m)} د`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${num(h)} س ${num(r)} د` : `${num(h)} س`
}

export function hours(minutes: number): string {
  return num(minutes / 60, 1)
}

export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return new Intl.DateTimeFormat(loc(), { hour: 'numeric', minute: '2-digit' }).format(d)
}

export function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function nowMinutes(): number {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

export function addMinutesHHMM(hhmm: string, add: number): string {
  const t = (minutesOfDay(hhmm) + add + 1440) % 1440
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${num(bytes)} بايت`
  if (bytes < 1024 * 1024) return `${num(bytes / 1024, 0)} ك.ب`
  return `${num(bytes / 1024 / 1024, 1)} م.ب`
}
