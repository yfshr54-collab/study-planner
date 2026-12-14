import { db, type Lesson, type LessonStatus } from '../db/db'
import { scheduleFirstReview } from './reviews'

export const STATUS_LABEL: Record<LessonStatus, string> = {
  not_started: 'لم أبدأ',
  in_progress: 'قيد المذاكرة',
  done: 'مكتمل',
  review: 'يحتاج مراجعة',
}

export const STATUS_CLASS: Record<LessonStatus, string> = {
  not_started: 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200',
  in_progress: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
  done: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  review: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
}

export const TYPE_LABEL = { understand: 'فهم', memorize: 'حفظ', practice: 'تطبيق' } as const

export async function setLessonStatus(lesson: Lesson, status: LessonStatus) {
  const patch: Partial<Lesson> = { status }
  if (status === 'done') {
    patch.progress = 100
    patch.completedAt = lesson.completedAt || Date.now()
  }
  if (status === 'not_started') patch.progress = 0
  if (status === 'in_progress' && lesson.progress >= 100) patch.progress = 50
  if (status === 'in_progress' && !lesson.progress) patch.progress = 10
  await db.lessons.update(lesson.id, patch)
  if (status === 'done') await scheduleFirstReview({ ...lesson, ...patch })
}

export async function setLessonProgress(lesson: Lesson, progress: number) {
  const patch: Partial<Lesson> = { progress }
  if (progress >= 100 && lesson.status !== 'done' && lesson.status !== 'review') {
    await setLessonStatus(lesson, 'done')
    return
  }
  if (progress > 0 && lesson.status === 'not_started') patch.status = 'in_progress'
  if (progress < 100 && lesson.status === 'done') patch.status = 'in_progress'
  await db.lessons.update(lesson.id, patch)
}
