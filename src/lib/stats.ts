import { db, type Lesson, type StudySession } from '../db/db'
import { addDays, parseDay, today } from './dates'
import { getSettings } from './settings'

export function minutesByDay(sessions: StudySession[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of sessions) m.set(s.date, (m.get(s.date) || 0) + s.focusSeconds / 60)
  return m
}

export function lessonProgress(l: Lesson): number {
  if (l.status === 'done' || l.status === 'review') return Math.max(l.progress, 100)
  if (l.status === 'not_started') return l.progress || 0
  return l.progress
}

export function subjectProgress(lessons: Lesson[]): number {
  const ls = lessons.filter((l) => !l.deletedAt)
  if (!ls.length) return 0
  return Math.round(ls.reduce((a, l) => a + Math.min(100, lessonProgress(l)), 0) / ls.length)
}

export interface StreakInfo {
  current: number
  longest: number
  studied: Set<string>
  rest: Set<string>
  firstDay: string | null
}

export async function computeStreak(): Promise<StreakInfo> {
  const st = getSettings()
  const sessions = await db.sessions.toArray()
  const marks = await db.dayMarks.toArray()
  const byDay = minutesByDay(sessions)
  const studied = new Set([...byDay].filter(([, m]) => m >= st.minMinutesForStreak).map(([d]) => d))
  const rest = new Set(marks.filter((m) => m.type === 'rest').map((m) => m.date))
  const isRest = (d: string) => rest.has(d) || st.restWeekdays.includes(parseDay(d).getDay())

  // current streak: today counts if studied; if not studied yet today it doesn't break
  const t = today()
  let cur = 0
  let d = studied.has(t) ? t : addDays(t, -1)
  for (let guard = 0; guard < 5000; guard++) {
    if (studied.has(d)) cur++
    else if (!isRest(d)) break
    d = addDays(d, -1)
  }

  // longest
  const days = [...studied].sort()
  let longest = 0
  if (days.length) {
    let run = 0
    let k = days[0]
    const last = days[days.length - 1]
    while (k <= last) {
      if (studied.has(k)) { run++; longest = Math.max(longest, run) }
      else if (!isRest(k)) run = 0
      k = addDays(k, 1)
    }
  }
  const firstDay = sessions.length ? sessions.reduce((m, s) => (s.date < m ? s.date : m), sessions[0].date) : null
  return { current: cur, longest: Math.max(longest, cur), studied, rest, firstDay }
}
