import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft } from 'lucide-react'
import { db } from '../db/db'
import { Card, cx } from './ui'
import { dur, num, timeLabel, today } from '../lib/dates'
import { countdownLabel, daysLeft } from '../lib/exams'

/** Dashboard summary of the exam plan; hidden when there are no upcoming exams. */
export default function ExamsCard() {
  const t = today()
  const data = useLiveQuery(async () => {
    const exams = (await db.exams.where('date').aboveOrEqual(t).toArray()).filter((e) => !e.deletedAt).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))
    if (!exams.length) return null
    const ids = new Set(exams.map((e) => e.id))
    const todayTasks = (await db.examTasks.where('date').equals(t).toArray()).filter((x) => ids.has(x.examId)).sort((a, b) => a.start.localeCompare(b.start))
    const overdue = await db.examTasks.where('date').below(t).filter((x) => x.status === 'todo' && ids.has(x.examId)).count()
    return { exams, todayTasks, overdue, titles: new Map(exams.map((e) => [e.id, e.title])) }
  }, [t])
  if (!data) return null
  const next = data.exams[0]
  const d = daysLeft(next)
  const left = data.todayTasks.filter((x) => x.status === 'todo')

  return (
    <Card className="mt-3 !p-3">
      <Link to="/exams?tab=plan" className="flex items-center gap-3">
        <div className={cx('flex h-11 w-11 flex-col items-center justify-center rounded-xl leading-none', d <= 3 ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200' : 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200')}>
          <span className="text-lg font-bold">{d > 0 ? num(d) : '📝'}</span>
          {d > 0 && <span className="text-[9px]">{d === 1 ? 'يوم' : 'أيام'}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">الامتحان القادم: {next.title}</div>
          <div className="text-sm text-stone-500">
            {countdownLabel(next, num)}
            {data.todayTasks.length > 0 && ` · مهام اليوم ${num(data.todayTasks.length - left.length)}/${num(data.todayTasks.length)}`}
            {data.overdue > 0 && <span className="text-amber-700 dark:text-amber-300"> · {num(data.overdue)} متأخرة</span>}
          </div>
        </div>
        <ChevronLeft size={20} className="text-stone-400" />
      </Link>
      {left.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-stone-100 pt-2 dark:border-white/5">
          {left.slice(0, 3).map((x) => (
            <div key={x.id} className="flex items-center gap-2 text-sm">
              <button aria-label="تم" onClick={() => db.examTasks.update(x.id, { status: 'done', doneAt: Date.now() })} className="flex h-6 w-6 items-center justify-center rounded-full text-transparent ring-2 ring-stone-300 hover:text-stone-400 dark:ring-white/25"><Check size={14} /></button>
              <span className="flex-1 truncate">{data.titles.get(x.examId)}{x.kind === 'final' && ' — مراجعة نهائية'}</span>
              <span className="text-xs text-stone-500">{timeLabel(x.start)} · {dur(x.minutes)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
