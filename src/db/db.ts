import Dexie, { type Table } from 'dexie'

export type LessonStatus = 'not_started' | 'in_progress' | 'done' | 'review'
export type LessonType = 'understand' | 'memorize' | 'practice'

export interface Subject {
  id: string
  name: string
  icon: string
  color: string
  description: string
  goal: string
  dailyMinutes: number
  weeklyMinutes: number
  reviewIntervals: number[] | null // null => use lesson-type defaults
  lessonType?: LessonType // default type for new lessons
  order: number
  archived: 0 | 1
  createdAt: number
  deletedAt?: number | null
}

export interface Unit {
  id: string
  subjectId: string
  title: string
  order: number
  deletedAt?: number | null
}

export interface Lesson {
  id: string
  subjectId: string
  unitId: string
  title: string
  type: LessonType
  status: LessonStatus
  progress: number
  understanding: number // 0 = not rated, 1..5
  notes: string
  order: number
  createdAt: number
  completedAt?: number | null
  deletedAt?: number | null
}

export interface Folder {
  id: string
  subjectId: string
  parentId: string | null
  name: string
  deletedAt?: number | null
}

export interface FileMeta {
  id: string
  subjectId: string
  folderId: string | null
  name: string
  description: string
  tags: string[]
  mime: string
  size: number
  lessonIds: string[]
  lastPage?: number
  createdAt: number
  deletedAt?: number | null
}

export interface FileBlob {
  id: string
  data: Blob
}

export interface ScheduleRule {
  id: string
  subjectId: string
  weekday: number // 0 = Sunday
  start: string // HH:MM
  duration: number // minutes
  active: 0 | 1
}

export type PlannedStatus = 'planned' | 'done' | 'skipped' | 'postponed'

export interface PlannedSession {
  id: string
  date: string // YYYY-MM-DD
  ruleId: string | null
  subjectId: string
  lessonId?: string | null
  start: string
  duration: number
  status: PlannedStatus
  order: number
  custom: 0 | 1 // edited manually -> not regenerated from rule
  postponedFrom?: string | null
}

export interface StudySession {
  id: string
  date: string
  subjectId: string
  lessonId?: string | null
  plannedId?: string | null
  startedAt: number
  endedAt: number
  focusSeconds: number
  pauseSeconds: number
  mode: 'free' | 'focus'
  rounds: number
  notes: string
}

export interface Review {
  id: string
  lessonId: string
  subjectId: string
  stage: number
  dueDate: string
  doneAt?: number | null
  result?: 'easy' | 'medium' | 'hard' | null
}

export interface DayMark {
  date: string
  type: 'rest'
}

export interface Goal {
  id: string
  title: string
  subjectId: string | null
  target: number
  current: number
  unit: string
  deadline: string | null
  createdAt: number
  doneAt?: number | null
}

export interface Reflection {
  week: string // date of week start
  good: string
  improve: string
}

export type ExamDifficulty = 1 | 2 | 3

export interface Exam {
  id: string
  title: string
  subjectId: string | null // optional link to an existing subject
  date: string // YYYY-MM-DD
  time: string | null // HH:MM
  difficulty: ExamDifficulty
  hours: number // study hours needed (estimate, editable)
  readiness: number // 0..100 already prepared
  notes: string
  createdAt: number
  deletedAt?: number | null
}

export type ExamTaskStatus = 'todo' | 'done' | 'skipped'

export interface ExamTask {
  id: string
  examId: string
  date: string
  start: string // HH:MM
  minutes: number
  kind: 'study' | 'final'
  status: ExamTaskStatus
  manual: 0 | 1 // added or edited by hand: kept when the plan is redistributed
  doneAt?: number | null
  note?: string
}

export interface KV {
  key: string
  value: unknown
}

export class PlannerDB extends Dexie {
  subjects!: Table<Subject, string>
  units!: Table<Unit, string>
  lessons!: Table<Lesson, string>
  folders!: Table<Folder, string>
  files!: Table<FileMeta, string>
  blobs!: Table<FileBlob, string>
  rules!: Table<ScheduleRule, string>
  planned!: Table<PlannedSession, string>
  sessions!: Table<StudySession, string>
  reviews!: Table<Review, string>
  dayMarks!: Table<DayMark, string>
  goals!: Table<Goal, string>
  reflections!: Table<Reflection, string>
  kv!: Table<KV, string>
  exams!: Table<Exam, string>
  examTasks!: Table<ExamTask, string>

  constructor() {
    super('learning-planner')
    // Bump the version and add an .upgrade() when the schema changes: data is migrated, never lost.
    this.version(1).stores({
      subjects: 'id, order, archived',
      units: 'id, subjectId, order',
      lessons: 'id, subjectId, unitId, status, order',
      folders: 'id, subjectId, parentId',
      files: 'id, subjectId, folderId, *lessonIds, createdAt',
      blobs: 'id',
      rules: 'id, subjectId, weekday',
      planned: 'id, date, ruleId, subjectId, [ruleId+date]',
      sessions: 'id, date, subjectId, lessonId, plannedId, startedAt',
      reviews: 'id, lessonId, subjectId, dueDate, doneAt',
      dayMarks: 'date',
      goals: 'id, subjectId',
      reflections: 'week',
      kv: 'key',
    })
    // v2: exam timetable + exam study plan (additive only; v1 data untouched)
    this.version(2).stores({
      exams: 'id, date, subjectId',
      examTasks: 'id, examId, date, status',
    })
  }
}

export const db = new PlannerDB()

/** Tables included in backups, in restore order. */
export const DATA_TABLES = [
  'subjects', 'units', 'lessons', 'folders', 'files', 'rules', 'planned',
  'sessions', 'reviews', 'dayMarks', 'goals', 'reflections', 'kv',
  'exams', 'examTasks',
] as const

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2))

export const alive = <T extends { deletedAt?: number | null }>(x: T) => !x.deletedAt
