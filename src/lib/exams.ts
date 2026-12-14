/**
 * Exam timetable + automatic study plan.
 * Pure on-device logic: no network, no AI service, no paid API.
 */
import { db, uid, type Exam, type ExamDifficulty, type ExamTask } from '../db/db'
import { addDays, daysBetween, minutesOfDay, nowMinutes, pad, parseDay, today } from './dates'

export interface ExamSettings {
  minutesByWeekday: Record<number, number> // 0 = Sunday … 6 = Saturday; 0 minutes = rest day
  startTime: string // HH:MM, daily study start
  blockMinutes: number // length of one study block
  breakMinutes: number // break between blocks
  finalReview: boolean // final review block on the last day before each exam
  studyOnExamDay: boolean // study later exams on an exam day (half the usual time)
}

export const DEFAULT_EXAM_SETTINGS: ExamSettings = {
  minutesByWeekday: { 0: 180, 1: 180, 2: 180, 3: 180, 4: 180, 5: 120, 6: 180 },
  startTime: '16:00',
  blockMinutes: 45,
  breakMinutes: 10,
  finalReview: true,
  studyOnExamDay: true,
}

export const DIFFICULTY_LABEL: Record<ExamDifficulty, string> = { 1: 'سهلة', 2: 'متوسطة', 3: 'صعبة' }
export const DEFAULT_HOURS: Record<ExamDifficulty, number> = { 1: 6, 2: 10, 3: 16 }

export async function loadExamSettings(): Promise<ExamSettings> {
  const row = await db.kv.get('examSettings')
  const v = (row?.value || {}) as Partial<ExamSettings>
  return { ...DEFAULT_EXAM_SETTINGS, ...v, minutesByWeekday: { ...DEFAULT_EXAM_SETTINGS.minutesByWeekday, ...(v.minutesByWeekday || {}) } }
}

export async function saveExamSettings(s: ExamSettings) {
  await db.kv.put({ key: 'examSettings', value: s })
}

/** Minutes of study still needed before readiness is counted. */
export const needMinutes = (e: Exam) => Math.round(e.hours * 60 * (1 - Math.min(100, Math.max(0, e.readiness)) / 100))

export const doneMinutes = (e: Exam, tasks: ExamTask[]) =>
  tasks.filter((t) => t.examId === e.id && t.status === 'done').reduce((a, t) => a + t.minutes, 0)

export function daysLeft(e: Exam, from = today()) {
  return daysBetween(from, e.date)
}

export function countdownLabel(e: Exam, num: (n: number) => string) {
  const d = daysLeft(e)
  if (d < 0) return 'انتهى'
  if (d === 0) return 'اليوم'
  if (d === 1) return 'غدًا'
  if (d === 2) return 'بعد يومين'
  return `بعد ${num(d)} ${d <= 10 ? 'أيام' : 'يومًا'}`
}

/** Gap in days between each upcoming exam and the one before it (the first one: from today). */
export function examGaps(exams: Exam[]): Map<string, number> {
  const list = exams.filter((e) => !e.deletedAt && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))
  const m = new Map<string, number>()
  let prev = today()
  for (const e of list) {
    m.set(e.id, daysBetween(prev, e.date))
    prev = e.date
  }
  return m
}

const hhmm = (m: number) => `${pad(Math.floor((m % 1440) / 60))}:${pad(m % 60)}`
const roundUp5 = (m: number) => Math.ceil(m / 5) * 5

export interface PlanResult {
  created: number
  shortages: { examId: string; minutes: number }[]
  needMinutes: number
  capacityMinutes: number
}

/**
 * Build (or rebuild) the study plan from today.
 * Keeps: done/skipped tasks (history) and manual tasks dated today or later.
 * Replaces: every automatic task not done yet, and overdue unfinished tasks (their time goes back into the pool).
 */
export async function generateExamPlan(opts: { keepManual?: boolean } = {}): Promise<PlanResult> {
  const keepManual = opts.keepManual !== false
  const st = await loadExamSettings()
  const t = today()
  const allExams = (await db.exams.toArray()).filter((e) => !e.deletedAt)
  const exams = allExams.filter((e) => e.date > t).sort((a, b) => a.date.localeCompare(b.date))
  const tasks = await db.examTasks.toArray()

  // 1) clear what will be recomputed
  const examIds = new Set(exams.map((e) => e.id))
  const drop = tasks.filter((x) => examIds.has(x.examId) && x.status === 'todo' && (!x.manual || !keepManual || x.date < t))
  const kept = tasks.filter((x) => !drop.includes(x))
  if (!exams.length) {
    await db.examTasks.bulkDelete(drop.map((x) => x.id))
    return { created: 0, shortages: [], needMinutes: 0, capacityMinutes: 0 }
  }
  const lastDay = addDays(exams[exams.length - 1].date, -1)

  // 2) remaining need per exam
  const rem = new Map<string, number>()
  for (const e of exams) {
    const done = kept.filter((x) => x.examId === e.id && x.status === 'done').reduce((a, x) => a + x.minutes, 0)
    const manual = kept.filter((x) => x.examId === e.id && x.status === 'todo').reduce((a, x) => a + x.minutes, 0)
    rem.set(e.id, Math.max(0, needMinutes(e) - done - manual))
  }

  // 3) capacity per day
  const days: string[] = []
  for (let d = t; d <= lastDay; d = addDays(d, 1)) days.push(d)
  const examDays = new Set(allExams.map((e) => e.date))
  const cap = new Map<string, number>()
  const dayStart = new Map<string, number>()
  const nowM = nowMinutes()
  for (const d of days) {
    let c = st.minutesByWeekday[parseDay(d).getDay()] ?? 0
    if (examDays.has(d)) c = st.studyOnExamDay ? Math.floor(c / 2) : 0
    let start = minutesOfDay(st.startTime)
    if (d === t) {
      // today: only the time that is left
      const end = start + c + Math.floor(c / st.blockMinutes) * st.breakMinutes
      if (nowM > start) {
        start = roundUp5(nowM + 5)
        c = Math.max(0, Math.min(c, end - start))
      }
      if (start >= 23 * 60 + 30) c = 0
    }
    // manual tasks already booked that day
    const booked = kept.filter((x) => x.date === d && x.status === 'todo')
    c = Math.max(0, c - booked.reduce((a, x) => a + x.minutes, 0))
    const lastBooked = booked.reduce((m, x) => Math.max(m, minutesOfDay(x.start) + x.minutes + st.breakMinutes), 0)
    cap.set(d, c)
    dayStart.set(d, Math.max(start, lastBooked))
  }
  const capacityTotal = [...cap.values()].reduce((a, b) => a + b, 0)
  const needTotal = [...rem.values()].reduce((a, b) => a + b, 0)

  // allocation: day -> ordered list of [examId, minutes, kind]
  const alloc = new Map<string, { examId: string; minutes: number; kind: 'study' | 'final' }[]>()
  const push = (d: string, examId: string, minutes: number, kind: 'study' | 'final') => {
    if (minutes <= 0) return
    const list = alloc.get(d) || []
    list.push({ examId, minutes, kind })
    alloc.set(d, list)
    cap.set(d, (cap.get(d) || 0) - minutes)
    rem.set(examId, (rem.get(examId) || 0) - minutes)
  }

  // 4) final review on the last available day before each exam
  if (st.finalReview) {
    for (const e of exams) {
      const r = rem.get(e.id) || 0
      if (r <= 0) continue
      for (let d = addDays(e.date, -1); d >= t; d = addDays(d, -1)) {
        const c = cap.get(d) || 0
        if (c >= 20) {
          const want = Math.min(120, Math.max(45, Math.round((r * 0.15) / 5) * 5), r)
          push(d, e.id, Math.min(want, c), 'final')
          break
        }
      }
    }
  }

  // 5) day by day: the exam under most time pressure gets the next block
  const minBlock = 15
  for (let i = 0; i < days.length; i++) {
    const d = days[i]
    const usedToday = new Map<string, number>()
    for (let guard = 0; guard < 40; guard++) {
      const avail = cap.get(d) || 0
      if (avail < minBlock) break
      let best: Exam | null = null
      let bestScore = -1
      for (const e of exams) {
        const r = rem.get(e.id) || 0
        if (r <= 0 || e.date <= d) continue
        let future = 0
        for (let j = i; j < days.length && days[j] < e.date; j++) future += cap.get(days[j]) || 0
        let score = r / Math.max(future, 1)
        // spread subjects: the more of one exam already today, the lower its priority
        const u = usedToday.get(e.id) || 0
        if (u >= st.blockMinutes * 2) score *= 0.5
        else if (u >= st.blockMinutes) score *= 0.8
        if (score > bestScore) { bestScore = score; best = e }
      }
      if (!best) break
      const r = rem.get(best.id) || 0
      let block = Math.min(st.blockMinutes, r, avail)
      if (r - block > 0 && r - block < minBlock) block = Math.min(r, avail) // don't leave crumbs
      push(d, best.id, block, 'study')
      usedToday.set(best.id, (usedToday.get(best.id) || 0) + block)
    }
  }

  // 6) merge neighbours, give clock times, write
  const created: ExamTask[] = []
  for (const d of days) {
    const list = alloc.get(d)
    if (!list) continue
    const merged: typeof list = []
    // study blocks first in allocation order, final review last in the day
    // interleave subjects within the day (A B A C …) rather than one subject back to back
    const groups = new Map<string, typeof list>()
    for (const y of list.filter((y) => y.kind === 'study')) groups.set(y.examId, [...(groups.get(y.examId) || []), y])
    const queues = [...groups.values()].sort((a, b) => b.length - a.length)
    const study: typeof list = []
    let lastId = ''
    while (queues.some((q) => q.length)) {
      const q = queues.filter((q) => q.length).sort((a, b) => b.length - a.length).find((q) => q[0].examId !== lastId) || queues.find((q) => q.length)!
      const y = q.shift()!
      study.push(y)
      lastId = y.examId
    }
    for (const x of [...study, ...list.filter((y) => y.kind === 'final')]) {
      const last = merged[merged.length - 1]
      // join only small pieces: a session stays about one block long (fits focus mode)
      if (last && last.examId === x.examId && last.kind === x.kind && last.minutes + x.minutes <= st.blockMinutes + 15) last.minutes += x.minutes
      else merged.push({ ...x })
    }
    let clock = dayStart.get(d) || minutesOfDay(st.startTime)
    for (const x of merged) {
      created.push({ id: uid(), examId: x.examId, date: d, start: hhmm(clock), minutes: x.minutes, kind: x.kind, status: 'todo', manual: 0 })
      clock += x.minutes + st.breakMinutes
    }
  }

  const fp = await planFingerprint()
  await db.transaction('rw', db.examTasks, db.kv, async () => {
    await db.examTasks.bulkDelete(drop.map((x) => x.id))
    await db.examTasks.bulkAdd(created)
    await db.kv.put({ key: 'examPlanInputs', value: fp })
  })

  const shortages = exams.filter((e) => (rem.get(e.id) || 0) > 0).map((e) => ({ examId: e.id, minutes: rem.get(e.id)! }))
  return { created: created.length, shortages, needMinutes: needTotal, capacityMinutes: capacityTotal }
}

/** Fingerprint of what the plan depends on, to tell the user when it is out of date. */
export async function planFingerprint(): Promise<string> {
  const exams = (await db.exams.toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.id.localeCompare(b.id))
  const st = await loadExamSettings()
  return JSON.stringify([exams.map((e) => [e.id, e.date, e.hours, e.readiness]), st])
}

export async function planIsStale(): Promise<boolean> {
  const row = await db.kv.get('examPlanInputs')
  if (!row) return false
  return row.value !== (await planFingerprint())
}

export async function overdueTasks(): Promise<ExamTask[]> {
  const t = today()
  const exams = new Map((await db.exams.toArray()).map((e) => [e.id, e]))
  return (await db.examTasks.where('date').below(t).filter((x) => x.status === 'todo').toArray()).filter((x) => {
    const e = exams.get(x.examId)
    return e && !e.deletedAt && e.date > t
  })
}

/** Put a day's tasks back to back in the given order, from the earliest start, with the usual break. */
export async function reflowDay(ordered: ExamTask[], breakMinutes: number) {
  if (!ordered.length) return
  let clock = Math.min(...ordered.map((x) => minutesOfDay(x.start)))
  await db.transaction('rw', db.examTasks, async () => {
    for (const x of ordered) {
      await db.examTasks.update(x.id, { start: hhmm(clock), manual: 1 })
      clock += x.minutes + breakMinutes
    }
  })
}

export async function deleteExam(id: string) {
  await db.transaction('rw', db.exams, db.examTasks, async () => {
    await db.exams.update(id, { deletedAt: Date.now() })
    await db.examTasks.where('examId').equals(id).filter((x) => x.status === 'todo').delete()
  })
}

/** Colour for an exam: its subject's colour, else a stable colour from a fixed palette. */
const PALETTE = ['#2f6f62', '#3b82a0', '#6b5b95', '#8a6d3b', '#b5654a', '#4a7c59', '#a0526b', '#4f6d8f', '#7a7a3a', '#5e6b73']
export function examColor(e: Exam, subjectColor?: string) {
  if (subjectColor) return subjectColor
  let h = 0
  for (const c of e.id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
