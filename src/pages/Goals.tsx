import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { db, alive, uid, type Goal } from '../db/db'
import { Button, Card, Empty, Field, IconBtn, Input, Modal, PageHeader, ProgressBar, Select, SectionTitle, toast } from '../components/ui'
import { daysBetween, fmtDate, num, today } from '../lib/dates'

export default function Goals() {
  const [edit, setEdit] = useState<Goal | 'new' | null>(null)
  const data = useLiveQuery(async () => ({ goals: await db.goals.toArray(), subjects: (await db.subjects.toArray()).filter(alive) }), [])
  if (!data) return null
  const active = data.goals.filter((g) => !g.doneAt).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'))
  const done = data.goals.filter((g) => g.doneAt)

  const step = async (g: Goal, d: number) => {
    const current = Math.max(0, g.current + d)
    await db.goals.update(g.id, { current, doneAt: current >= g.target ? Date.now() : null })
    if (current >= g.target && !g.doneAt) toast('🎉 حققت الهدف!')
  }

  const pace = (g: Goal) => {
    if (!g.deadline) return ''
    const left = daysBetween(today(), g.deadline)
    const rem = g.target - g.current
    if (left < 0) return 'انتهى الموعد'
    if (rem <= 0) return ''
    const weeks = Math.max(1, left / 7)
    return `تحتاج ${num(rem / weeks, 1)} ${g.unit} أسبوعيًا · متبقٍ ${num(left)} يوم`
  }

  return (
    <div>
      <PageHeader title="الأهداف طويلة المدى" actions={<Button size="sm" onClick={() => setEdit('new')}><Plus size={16} /> هدف</Button>} />
      {!active.length && <Empty icon="🎯" title="لا توجد أهداف بعد" text="مثال: «حفظ جزء عمّ» — 37 سورة — بنهاية مارس. وسيحسب لك التطبيق المعدّل الأسبوعي المطلوب." action={<Button onClick={() => setEdit('new')}>إضافة هدف</Button>} />}
      <div className="space-y-3">
        {active.map((g) => {
          const s = data.subjects.find((x) => x.id === g.subjectId)
          const pct = (g.current / g.target) * 100
          return (
            <Card key={g.id}>
              <div className="flex items-start gap-2">
                <button className="min-w-0 flex-1 text-start" onClick={() => setEdit(g)}>
                  <div className="font-semibold">{s ? s.icon + ' ' : ''}{g.title}</div>
                  <div className="text-xs text-stone-500">{g.deadline ? `حتى ${fmtDate(g.deadline, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'دون موعد محدد'}</div>
                </button>
                <div className="text-lg font-bold text-brand-700 dark:text-brand-300">{num(Math.round(pct))}٪</div>
              </div>
              <ProgressBar className="my-2" value={pct} color={s?.color} />
              <div className="flex items-center justify-between">
                <span className="text-sm">{num(g.current)} / {num(g.target)} {g.unit}</span>
                <div className="flex gap-1">
                  <IconBtn label="إنقاص" onClick={() => step(g, -1)}><Minus size={16} /></IconBtn>
                  <IconBtn label="زيادة" className="bg-brand-50 text-brand-700 dark:bg-brand-900/40" onClick={() => step(g, 1)}><Plus size={16} /></IconBtn>
                </div>
              </div>
              {pace(g) && <div className="mt-1 text-xs text-stone-500">{pace(g)}</div>}
            </Card>
          )
        })}
      </div>
      {done.length > 0 && (
        <>
          <SectionTitle>أهداف محققة 🏅</SectionTitle>
          <div className="space-y-2">{done.map((g) => <Card key={g.id} className="!p-3 text-sm" onClick={() => setEdit(g)}>✓ {g.title} — {num(g.target)} {g.unit}</Card>)}</div>
        </>
      )}
      {edit && <GoalModal goal={edit === 'new' ? null : edit} subjects={data.subjects} onClose={() => setEdit(null)} />}
    </div>
  )
}

function GoalModal({ goal, subjects, onClose }: { goal: Goal | null; subjects: { id: string; name: string; icon: string }[]; onClose: () => void }) {
  const [title, setTitle] = useState(goal?.title || '')
  const [subjectId, setSubjectId] = useState(goal?.subjectId || '')
  const [target, setTarget] = useState(goal?.target || 10)
  const [current, setCurrent] = useState(goal?.current || 0)
  const [unit, setUnit] = useState(goal?.unit || 'درس')
  const [deadline, setDeadline] = useState(goal?.deadline || '')
  const save = async () => {
    if (!title.trim() || target <= 0) return toast('أكمل البيانات')
    const g: Goal = { id: goal?.id || uid(), title: title.trim(), subjectId: subjectId || null, target, current, unit: unit || 'وحدة', deadline: deadline || null, createdAt: goal?.createdAt || Date.now(), doneAt: current >= target ? goal?.doneAt || Date.now() : null }
    await db.goals.put(g); onClose()
  }
  return (
    <Modal open onClose={onClose} title={goal ? 'تعديل الهدف' : 'هدف جديد'} footer={<>{goal && <Button variant="danger" onClick={async () => { if (confirm('حذف الهدف؟')) { await db.goals.delete(goal.id); onClose() } }}><Trash2 size={16} /></Button>}<Button className="flex-1" onClick={save}>حفظ</Button></>}>
      <Field label="الهدف"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="حفظ جزء عمّ" /></Field>
      <Field label="المادة (اختياري)"><Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">—</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}</Select></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="المطلوب"><Input type="number" min={1} value={target} onChange={(e) => setTarget(+e.target.value)} /></Field>
        <Field label="المنجز"><Input type="number" min={0} value={current} onChange={(e) => setCurrent(+e.target.value)} /></Field>
        <Field label="الوحدة"><Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="سورة/صفحة/ساعة" /></Field>
      </div>
      <Field label="الموعد النهائي (اختياري)"><Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
    </Modal>
  )
}
