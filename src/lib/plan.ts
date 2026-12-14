import { db, uid, type PlannedSession, type ScheduleRule, type StudySession } from '../db/db'
import { addDays, dayKey, minutesOfDay, nowMinutes, parseDay, today } from './dates'

/** Make sure planned sessions exist for every active rule on the given dates. */
export async function ensurePlan(dates: string[]) {
  const rules = (await db.rules.toArray()).filter((r) => r.active)
  const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s]))
  await db.transaction('rw', db.planned, db.kv, async () => {
    for (const date of dates) {
      const wd = parseDay(date).getDay()
      for (const r of rules) {
        if (r.weekday !== wd) continue
        const s = subjects.get(r.subjectId)
        if (!s || s.deletedAt || s.archived) continue
        const exists = await db.planned.where('[ruleId+date]').equals([r.id, date]).first()
        if (exists) continue
        // A rule removed for a single date leaves a tombstone so it isn't regenerated
        const tomb = await db.kv.get(`skip:${r.id}:${date}`)
        if (tomb) continue
        await db.planned.add({
          id: uid(), date, ruleId: r.id, subjectId: r.subjectId, start: r.start,
          duration: r.duration, status: 'planned', order: minutesOfDay(r.start), custom: 0,
        })
      }
    }
  })
}

/** When a rule changes, drop its untouched future sessions so they regenerate. */
export async function refreshRuleFuture(ruleId: string) {
  const t = today()
  const list = await db.planned.where('ruleId').equals(ruleId).toArray()
  const sessions = await db.sessions.where('plannedId').anyOf(list.map((p) => p.id)).toArray()
  const used = new Set(sessions.map((s) => s.plannedId))
  const drop = list.filter((p) => p.date >= t && p.status === 'planned' && !p.custom && !used.has(p.id))
  await db.planned.bulkDelete(drop.map((p) => p.id))
}

export async function saveRule(rule: ScheduleRule) {
  await db.rules.put(rule)
  await refreshRuleFuture(rule.id)
}

export async function deleteRule(id: string) {
  await refreshRuleFuture(id)
  await db.rules.delete(id)
}

export async function removePlannedForDay(p: PlannedSession) {
  if (p.ruleId) await db.kv.put({ key: `skip:${p.ruleId}:${p.date}`, value: 1 })
  await db.planned.delete(p.id)
}

export async function postpone(p: PlannedSession, date: string, start: string) {
  await db.planned.update(p.id, { status: 'postponed' })
  await db.planned.add({
    id: uid(), date, ruleId: null, subjectId: p.subjectId, lessonId: p.lessonId ?? null, start,
    duration: p.duration, status: 'planned', order: minutesOfDay(start), custom: 1, postponedFrom: p.id,
  })
}

export function actualFor(p: PlannedSession, sessions: StudySession[]): number {
  return sessions.filter((s) => s.plannedId === p.id).reduce((a, s) => a + s.focusSeconds, 0) / 60
}

export function isLate(p: PlannedSession): boolean {
  if (p.status !== 'planned') return false
  const t = today()
  if (p.date < t) return true
  if (p.date > t) return false
  return nowMinutes() > minutesOfDay(p.start) + 15
}

/** Pick the planned session (today) to link a new study session of this subject to. */
export async function findPlannedToLink(subjectId: string): Promise<string | null> {
  const list = await db.planned.where('date').equals(dayKey()).toArray()
  const c = list
    .filter((p) => p.subjectId === subjectId && p.status === 'planned')
    .sort((a, b) => a.order - b.order)[0]
  return c?.id ?? null
}

export async function markPlannedIfComplete(plannedId: string) {
  const p = await db.planned.get(plannedId)
  if (!p || p.status !== 'planned') return
  const s = await db.sessions.where('plannedId').equals(plannedId).toArray()
  const mins = s.reduce((a, x) => a + x.focusSeconds, 0) / 60
  if (mins >= p.duration * 0.8) await db.planned.update(plannedId, { status: 'done' })
}

export async function nextDays(n: number) {
  const t = today()
  return Array.from({ length: n }, (_, i) => addDays(t, i))
}

import { useEffect } from 'react'
/** Materialise planned sessions for these dates (outside of read-only live queries). */
export function useEnsurePlan(dates: string[]) {
  const key = dates.join(',')
  useEffect(() => {
    if (key) ensurePlan(key.split(',')).catch(console.error)
  }, [key])
}
