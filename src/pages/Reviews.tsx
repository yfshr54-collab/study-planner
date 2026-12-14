import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Play } from 'lucide-react'
import { db, type Review } from '../db/db'
import { Button, Card, Empty, PageHeader, SectionTitle, SubjectIcon, toast } from '../components/ui'
import { addDays, daysBetween, fmtDate, num, today } from '../lib/dates'
import { completeReview, dueReviews } from '../lib/reviews'
import { openStart } from '../lib/ui-store'

export default function Reviews() {
  const nav = useNavigate()
  const data = useLiveQuery(async () => {
    const due = await dueReviews()
    const upcoming = await db.reviews.where('dueDate').between(addDays(today(), 1), addDays(today(), 14), true, true).filter((r) => !r.doneAt).sortBy('dueDate')
    const all = [...due, ...upcoming]
    const lessons = new Map((await db.lessons.bulkGet(all.map((r) => r.lessonId))).filter(Boolean).map((l) => [l!.id, l!]))
    const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s]))
    const doneToday = await db.reviews.filter((r) => !!r.doneAt && new Date(r.doneAt).toDateString() === new Date().toDateString()).count()
    return { due, upcoming: upcoming.filter((r) => { const l = lessons.get(r.lessonId); return l && !l.deletedAt }), lessons, subjects, doneToday }
  }, [])
  if (!data) return null

  const rate = async (r: Review, res: 'easy' | 'medium' | 'hard') => {
    await completeReview(r, res)
    toast(res === 'hard' ? 'ستعود هذه المراجعة قريبًا' : 'أحسنت، تمت المراجعة ✓')
  }

  const Item = ({ r, due }: { r: Review; due: boolean }) => {
    const l = data.lessons.get(r.lessonId)!
    const s = data.subjects.get(r.subjectId)
    const late = daysBetween(r.dueDate, today())
    return (
      <Card className="!p-3">
        <div className="flex items-center gap-3">
          {s && <SubjectIcon icon={s.icon} color={s.color} size={38} />}
          <button className="min-w-0 flex-1 text-start" onClick={() => nav(`/lessons/${l.id}`)}>
            <div className="truncate font-medium">{l.title}</div>
            <div className="text-xs text-stone-500">{s?.name} · المراجعة {num(r.stage + 1)}{due && late > 0 ? ` · متأخرة ${num(late)} يوم` : !due ? ` · ${fmtDate(r.dueDate, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}</div>
          </button>
          {due && <button aria-label="ذاكر" onClick={() => openStart({ subjectId: r.subjectId, lessonId: r.lessonId, reviewId: r.id })} className="rounded-full bg-brand-50 p-2 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"><Play size={16} fill="currentColor" /></button>}
        </div>
        {due && (
          <div className="mt-3">
            <div className="mb-1.5 text-xs text-stone-500">بعد المراجعة، كيف كان تذكّرك للدرس؟</div>
            <div className="grid grid-cols-3 gap-2">
              <Button size="sm" variant="secondary" onClick={() => rate(r, 'hard')}>😓 صعب</Button>
              <Button size="sm" variant="secondary" onClick={() => rate(r, 'medium')}>🙂 متوسط</Button>
              <Button size="sm" variant="soft" onClick={() => rate(r, 'easy')}>😎 سهل</Button>
            </div>
          </div>
        )}
      </Card>
    )
  }

  return (
    <div>
      <PageHeader title="مراجعة اليوم" subtitle={data.doneToday ? `راجعت اليوم ${num(data.doneToday)}` : 'التكرار المتباعد يثبّت المعلومة'} />
      {!data.due.length ? <Empty icon="✅" title="لا توجد مراجعات مستحقة" text="عند إكمال أي درس تُجدول مراجعاته تلقائيًا (مثلًا بعد يوم ثم أسبوع ثم شهر)." /> : (
        <div className="space-y-2">{data.due.map((r) => <Item key={r.id} r={r} due />)}</div>
      )}
      {data.upcoming.length > 0 && (
        <>
          <SectionTitle>القادمة (أسبوعان)</SectionTitle>
          <div className="space-y-2">{data.upcoming.map((r) => <Item key={r.id} r={r} due={false} />)}</div>
        </>
      )}
      <p className="mt-6 text-xs text-stone-500">«صعب» يعيد الدرس لأول فترة مراجعة، «سهل» يتخطى فترة. تغيير الفترات من الإعدادات أو من بيانات كل مادة، وتغيير موعد مراجعة معيّنة من صفحة الدرس.</p>
    </div>
  )
}
