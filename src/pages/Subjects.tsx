import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from 'lucide-react'
import { db, alive } from '../db/db'
import { Button, Card, Empty, IconBtn, PageHeader, ProgressBar, SectionTitle, SubjectIcon } from '../components/ui'
import SubjectForm from '../components/SubjectForm'
import { subjectProgress } from '../lib/stats'
import { addDays, dur, num, weekStartKey } from '../lib/dates'

export default function Subjects() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState(false)
  const [reorder, setReorder] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  useEffect(() => {
    if (params.get('new')) { setForm(true); setParams({}, { replace: true }) }
  }, [params, setParams])

  const data = useLiveQuery(async () => {
    const subjects = await db.subjects.orderBy('order').filter(alive).toArray()
    const lessons = await db.lessons.filter(alive).toArray()
    const ws = weekStartKey()
    const sessions = await db.sessions.where('date').between(ws, addDays(ws, 6), true, true).toArray()
    return subjects.map((s) => {
      const ls = lessons.filter((l) => l.subjectId === s.id)
      return {
        s, progress: subjectProgress(ls), total: ls.length, done: ls.filter((l) => l.status === 'done' || l.status === 'review').length,
        week: sessions.filter((x) => x.subjectId === s.id).reduce((a, x) => a + x.focusSeconds, 0) / 60,
      }
    })
  }, [])

  const move = async (i: number, d: number) => {
    if (!data) return
    const list = data.filter((x) => !x.s.archived).map((x) => x.s)
    const j = i + d
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    await db.transaction('rw', db.subjects, async () => { for (let k = 0; k < list.length; k++) await db.subjects.update(list[k].id, { order: k }) })
  }

  const active = data?.filter((x) => !x.s.archived) || []
  const archived = data?.filter((x) => x.s.archived) || []

  return (
    <div>
      <PageHeader title="موادي" subtitle={data ? `${num(active.length)} مادة` : ''} actions={
        <>
          {active.length > 1 && <IconBtn label="ترتيب المواد" onClick={() => setReorder(!reorder)} className={reorder ? 'bg-brand-100 dark:bg-brand-900' : ''}><ArrowUpDown size={20} /></IconBtn>}
          <Button size="sm" onClick={() => setForm(true)}><Plus size={18} /> مادة</Button>
        </>
      } />
      {data && !active.length && <Empty icon="📚" title="لا توجد مواد بعد" text="أضف أول مادة أو مجال تريد تعلّمه — يمكنك البدء من قالب جاهز مثل التجويد أو الإنجليزية." action={<Button onClick={() => setForm(true)}><Plus size={18} /> إضافة مادة</Button>} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {active.map(({ s, progress, total, done, week }, i) => (
          <Card key={s.id} onClick={reorder ? undefined : () => nav(`/subjects/${s.id}`)}>
            <div className="flex items-center gap-3">
              <SubjectIcon icon={s.icon} color={s.color} size={48} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{s.name}</div>
                <div className="text-xs text-stone-500">{num(done)}/{num(total)} درس · هذا الأسبوع {dur(week)}{s.weeklyMinutes ? ` من ${dur(s.weeklyMinutes)}` : ''}</div>
              </div>
              {reorder ? (
                <div className="flex flex-col">
                  <IconBtn label="أعلى" onClick={() => move(i, -1)}><ArrowUp size={18} /></IconBtn>
                  <IconBtn label="أسفل" onClick={() => move(i, 1)}><ArrowDown size={18} /></IconBtn>
                </div>
              ) : (
                <div className="text-lg font-bold" style={{ color: s.color }}>{num(progress)}٪</div>
              )}
            </div>
            <ProgressBar className="mt-3" value={progress} color={s.color} />
          </Card>
        ))}
      </div>
      {archived.length > 0 && (
        <>
          <SectionTitle action={<button className="text-sm text-brand-700" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'إخفاء' : 'عرض'}</button>}>المواد المؤرشفة ({num(archived.length)})</SectionTitle>
          {showArchived && <div className="grid gap-2 sm:grid-cols-2">{archived.map(({ s }) => (
            <Card key={s.id} onClick={() => nav(`/subjects/${s.id}`)} className="flex items-center gap-3 opacity-70"><SubjectIcon icon={s.icon} color={s.color} /> {s.name}</Card>
          ))}</div>}
        </>
      )}
      <SubjectForm open={form} onClose={() => setForm(false)} onCreated={(id) => nav(`/subjects/${id}`)} />
    </div>
  )
}
