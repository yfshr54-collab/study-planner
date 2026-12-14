import { db, uid, type Lesson, type Review } from '../db/db'
import { addDays, today } from './dates'
import { getSettings } from './settings'

export async function intervalsFor(lesson: Lesson): Promise<number[]> {
  const s = await db.subjects.get(lesson.subjectId)
  if (s?.reviewIntervals && s.reviewIntervals.length) return s.reviewIntervals
  return getSettings().intervals[lesson.type] || [1, 7, 30]
}

/** Called when a lesson becomes completed: schedule first review if none pending. */
export async function scheduleFirstReview(lesson: Lesson) {
  const pending = await db.reviews.where('lessonId').equals(lesson.id).filter((r) => !r.doneAt).count()
  if (pending) return
  const iv = await intervalsFor(lesson)
  if (!iv.length) return
  await db.reviews.add({
    id: uid(), lessonId: lesson.id, subjectId: lesson.subjectId, stage: 0, dueDate: addDays(today(), iv[0]),
  })
}

export async function completeReview(r: Review, result: 'easy' | 'medium' | 'hard') {
  const lesson = await db.lessons.get(r.lessonId)
  await db.reviews.update(r.id, { doneAt: Date.now(), result })
  if (!lesson) return
  const iv = await intervalsFor(lesson)
  let next = result === 'hard' ? 0 : result === 'easy' ? r.stage + 2 : r.stage + 1
  let days: number | null
  if (next < iv.length) days = iv[next]
  else if (lesson.type === 'memorize') {
    // Memorisation keeps a periodic maintenance review at the last interval
    next = iv.length - 1
    days = iv[iv.length - 1]
  } else days = null
  if (days != null) {
    await db.reviews.add({ id: uid(), lessonId: lesson.id, subjectId: lesson.subjectId, stage: next, dueDate: addDays(today(), days) })
  }
  if (result === 'hard') await db.lessons.update(lesson.id, { status: 'review' })
  else if (lesson.status === 'review') await db.lessons.update(lesson.id, { status: 'done' })
}

export async function addManualReview(lesson: Lesson, date: string) {
  await db.reviews.add({ id: uid(), lessonId: lesson.id, subjectId: lesson.subjectId, stage: 0, dueDate: date })
}

export async function dueReviews(): Promise<Review[]> {
  const t = today()
  const list = await db.reviews.where('dueDate').belowOrEqual(t).filter((r) => !r.doneAt).toArray()
  const lessons = new Map((await db.lessons.bulkGet(list.map((r) => r.lessonId))).filter(Boolean).map((l) => [l!.id, l!]))
  const ok = list.filter((r) => {
    const l = lessons.get(r.lessonId)
    return l && !l.deletedAt
  })
  ok.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const lim = getSettings().reviewDailyLimit
  return lim > 0 ? ok.slice(0, lim) : ok
}
