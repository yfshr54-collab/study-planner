import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Bell, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { db, alive, uid, type PlannedSession, type ScheduleRule } from '../db/db'
import { Badge, Button, Card, Chips, Empty, Field, IconBtn, Input, Modal, PageHeader, Segmented, Select, SubjectIcon, Toggle, cx, toast } from '../components/ui'
import PlannedActions from '../components/PlannedActions'
import { WEEKDAYS, WEEKDAYS_SHORT, addDays, dur, fmtDate, minutesOfDay, num, orderedWeekdays, parseDay, timeLabel, today, weekStartKey } from '../lib/dates'
import { actualFor, deleteRule, isLate, saveRule, useEnsurePlan } from '../lib/plan'
import { useSettings } from '../lib/settings'

type View = 'day' | 'week' | 'rules'

export default function Schedule() {
  const [params] = useSearchParams()
  const [view, setView] = useState<View>(params.get('subject') ? 'rules' : 'day')
  const [date, setDate] = useState(today())
  const st = useSettings()
  const nav = useNavigate()
  return (
    <div>
      <PageHeader title="جدول المذاكرة" actions={<IconBtn label="التنبيهات" onClick={() => nav('/settings#notify')} className={st.notify.enabled ? 'text-brand-600' : ''}><Bell size={20} /></IconBtn>} />
      <Segmented<View> value={view} onChange={setView} options={[{ value: 'day', label: 'اليوم' }, { value: 'week', label: 'الأسبوع' }, { value: 'rules', label: 'المواعيد الثابتة' }]} />
      <div className="mt-4">
        {view === 'day' && <DayView date={date} setDate={setDate} />}
        {view === 'week' && <WeekView onPick={(d) => { setDate(d); setView('day') }} />}
        {view === 'rules' && <RulesView filter={params.get('subject')} />}
      </div>
    </div>
  )
}

function DayView({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const [action, setAction] = useState<PlannedSession | null>(null)
  const [adding, setAdding] = useState(false)
  useEnsurePlan([date])
  const data = useLiveQuery(async () => {
    const planned = (await db.planned.where('date').equals(date).toArray()).sort((a, b) => a.order - b.order)
    const sessions = await db.sessions.where('date').equals(date).toArray()
    const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s]))
    return { planned: planned.filter((p) => { const s = subjects.get(p.subjectId); return s && alive(s) }), sessions, subjects }
  }, [date])

  const move = async (i: number, d: number) => {
    if (!data) return
    const list = data.planned.filter((p) => p.status !== 'postponed')
    const j = i + d
    if (j < 0 || j >= list.length) return
    const a = list[i], b = list[j]
    // swap time slots so the order and times stay consistent
    await db.transaction('rw', db.planned, async () => {
      await db.planned.update(a.id, { start: b.start, order: b.order, custom: 1 })
      await db.planned.update(b.id, { start: a.start, order: a.order, custom: 1 })
    })
  }

  const list = data?.planned.filter((p) => p.status !== 'postponed') || []
  const postponed = data?.planned.filter((p) => p.status === 'postponed') || []
  const total = list.filter((p) => p.status !== 'skipped').reduce((a, p) => a + p.duration, 0)
  const actual = (data?.sessions || []).reduce((a, s) => a + s.focusSeconds, 0) / 60

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <IconBtn label="اليوم السابق" onClick={() => setDate(addDays(date, -1))}><ChevronRight size={22} /></IconBtn>
        <button onClick={() => setDate(today())} className="text-center">
          <div className="font-semibold">{date === today() ? 'اليوم' : date === addDays(today(), 1) ? 'غدًا' : fmtDate(date, { weekday: 'long' })}</div>
          <div className="text-sm text-stone-500">{fmtDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </button>
        <IconBtn label="اليوم التالي" onClick={() => setDate(addDays(date, 1))}><ChevronLeft size={22} /></IconBtn>
      </div>
      <div className="mb-3 flex justify-between text-sm text-stone-500">
        <span>المخطط: <b className="text-stone-700 dark:text-stone-200">{dur(total)}</b></span>
        <span>الفعلي: <b className="text-brand-700 dark:text-brand-300">{dur(actual)}</b></span>
      </div>
      {!list.length && <Empty icon="🗓️" title="لا توجد جلسات في هذا اليوم" text="أضف مواعيد ثابتة أسبوعية، أو جلسة لهذا اليوم فقط." />}
      <div className="space-y-2">
        {list.map((p, i) => {
          const s = data!.subjects.get(p.subjectId)!
          const a = actualFor(p, data!.sessions)
          return (
            <Card key={p.id} className={cx('flex items-center gap-3 !p-3', (p.status === 'done' || p.status === 'skipped') && 'opacity-60')}>
              <div className="w-14 text-center text-sm font-semibold tabular">{timeLabel(p.start)}</div>
              <button className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => setAction(p)}>
                <SubjectIcon icon={s.icon} color={s.color} size={36} />
                <div className="min-w-0">
                  <div className={cx('truncate font-medium', p.status === 'skipped' && 'line-through')}>{s.name}</div>
                  <div className="text-xs text-stone-500">{dur(p.duration)}{a > 0 ? ` · ذاكرت ${dur(a)}` : ''}</div>
                </div>
              </button>
              {p.status === 'done' && <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">منجزة</Badge>}
              {p.status === 'skipped' && <Badge className="bg-stone-100 text-stone-600 dark:bg-white/10 dark:text-stone-300">متخطاة</Badge>}
              {isLate(p) && <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">متأخرة</Badge>}
              <div className="flex flex-col">
                <button aria-label="أعلى" onClick={() => move(i, -1)} className="p-0.5 text-stone-400 disabled:opacity-20" disabled={i === 0}><ArrowUp size={16} /></button>
                <button aria-label="أسفل" onClick={() => move(i, 1)} className="p-0.5 text-stone-400 disabled:opacity-20" disabled={i === list.length - 1}><ArrowDown size={16} /></button>
              </div>
            </Card>
          )
        })}
      </div>
      {postponed.length > 0 && <p className="mt-2 text-xs text-stone-500">أُجّلت من هذا اليوم: {postponed.map((p) => data!.subjects.get(p.subjectId)?.name).join('، ')}</p>}
      <Button variant="secondary" className="mt-4 w-full" onClick={() => setAdding(true)}><Plus size={18} /> جلسة لهذا اليوم فقط</Button>
      <PlannedActions p={action} subject={action ? data?.subjects.get(action.subjectId) : undefined} onClose={() => setAction(null)} />
      <OneOffModal open={adding} date={date} onClose={() => setAdding(false)} />
    </div>
  )
}

function OneOffModal({ open, date, onClose }: { open: boolean; date: string; onClose: () => void }) {
  const subjects = useLiveQuery(() => db.subjects.orderBy('order').filter((s) => alive(s) && !s.archived).toArray(), [])
  const [sid, setSid] = useState('')
  const [start, setStart] = useState('17:00')
  const [duration, setDuration] = useState(30)
  const save = async () => {
    const subjectId = sid || subjects?.[0]?.id
    if (!subjectId) return toast('أضف مادة أولًا')
    await db.planned.add({ id: uid(), date, ruleId: null, subjectId, start, duration, status: 'planned', order: minutesOfDay(start), custom: 1 })
    toast('أُضيفت الجلسة'); onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={`جلسة يوم ${fmtDate(date)}`} footer={<Button className="flex-1" onClick={save}>إضافة</Button>}>
      <Field label="المادة"><Select value={sid} onChange={(e) => setSid(e.target.value)}>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}</Select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="البداية"><Input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="المدة (دقيقة)"><Input type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(+e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

function WeekView({ onPick }: { onPick: (d: string) => void }) {
  const [ws, setWs] = useState(weekStartKey())
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(ws, i)), [ws])
  useEnsurePlan(days)
  const data = useLiveQuery(async () => {
    const planned = await db.planned.where('date').between(days[0], days[6], true, true).toArray()
    const sessions = await db.sessions.where('date').between(days[0], days[6], true, true).toArray()
    const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s]))
    return { planned: planned.filter((p) => p.status !== 'postponed' && subjects.get(p.subjectId) && alive(subjects.get(p.subjectId)!)), sessions, subjects }
  }, [ws])
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <IconBtn label="الأسبوع السابق" onClick={() => setWs(addDays(ws, -7))}><ChevronRight size={22} /></IconBtn>
        <button onClick={() => setWs(weekStartKey())} className="font-semibold">{fmtDate(days[0], { day: 'numeric', month: 'short' })} – {fmtDate(days[6], { day: 'numeric', month: 'short' })}</button>
        <IconBtn label="الأسبوع التالي" onClick={() => setWs(addDays(ws, 7))}><ChevronLeft size={22} /></IconBtn>
      </div>
      <div className="space-y-2">
        {days.map((d) => {
          const ps = (data?.planned || []).filter((p) => p.date === d).sort((a, b) => a.order - b.order)
          const planned = ps.filter((p) => p.status !== 'skipped').reduce((a, p) => a + p.duration, 0)
          const actual = (data?.sessions || []).filter((s) => s.date === d).reduce((a, s) => a + s.focusSeconds, 0) / 60
          return (
            <Card key={d} onClick={() => onPick(d)} className={cx('!p-3', d === today() && 'ring-2 ring-brand-400')}>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold">{WEEKDAYS[parseDay(d).getDay()]} <span className="text-sm font-normal text-stone-500">{fmtDate(d, { day: 'numeric', month: 'short' })}</span></span>
                <span className="text-xs text-stone-500">{planned ? `${dur(planned)}` : ''}{actual ? ` · فعلي ${dur(actual)}` : ''}</span>
              </div>
              {ps.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {ps.map((p) => {
                    const s = data!.subjects.get(p.subjectId)!
                    return <span key={p.id} className={cx('rounded-lg px-2 py-0.5 text-xs', p.status === 'done' && 'line-through opacity-60')} style={{ background: s.color + '22', color: s.color }}>{s.icon} {s.name} · {timeLabel(p.start)}</span>
                  })}
                </div>
              ) : <div className="text-xs text-stone-400">لا جلسات</div>}
            </Card>
          )
        })}
      </div>
    </div>
  )
}

function RulesView({ filter }: { filter: string | null }) {
  const [edit, setEdit] = useState<{ rule?: ScheduleRule; subjectId?: string } | null>(null)
  const data = useLiveQuery(async () => {
    const subjects = await db.subjects.orderBy('order').filter((s) => alive(s) && !s.archived).toArray()
    const rules = await db.rules.toArray()
    return { subjects, rules }
  }, [])
  if (!data) return null
  const subjects = filter ? data.subjects.filter((s) => s.id === filter) : data.subjects
  const weekTotal = data.rules.filter((r) => r.active).reduce((a, r) => a + r.duration, 0)
  return (
    <div>
      <p className="mb-3 text-sm text-stone-500">المواعيد الثابتة تتكرر كل أسبوع وتولّد خطة كل يوم تلقائيًا. المجموع الأسبوعي: <b>{dur(weekTotal)}</b></p>
      {!subjects.length && <Empty icon="📚" title="لا توجد مواد" text="أضف مادة أولًا ثم حدّد مواعيدها." />}
      <div className="space-y-3">
        {subjects.map((s) => {
          const rs = data.rules.filter((r) => r.subjectId === s.id).sort((a, b) => orderedWeekdays().indexOf(a.weekday) - orderedWeekdays().indexOf(b.weekday))
          return (
            <Card key={s.id}>
              <div className="mb-2 flex items-center gap-2">
                <SubjectIcon icon={s.icon} color={s.color} size={34} />
                <div className="flex-1 font-semibold">{s.name}</div>
                <Button size="sm" variant="soft" onClick={() => setEdit({ subjectId: s.id })}><Plus size={16} /> موعد</Button>
              </div>
              {!rs.length && <div className="text-sm text-stone-400">لا توجد مواعيد.</div>}
              <div className="divide-y divide-stone-100 dark:divide-white/5">
                {rs.map((r) => (
                  <button key={r.id} onClick={() => setEdit({ rule: r })} className={cx('flex w-full items-center gap-3 py-2 text-start', !r.active && 'opacity-50')}>
                    <span className="w-20 font-medium">{WEEKDAYS[r.weekday]}</span>
                    <span className="flex-1 text-sm text-stone-600 dark:text-stone-300">{timeLabel(r.start)} · {dur(r.duration)}</span>
                    {!r.active && <Badge className="bg-stone-100 dark:bg-white/10">موقوف</Badge>}
                  </button>
                ))}
              </div>
            </Card>
          )
        })}
      </div>
      <RuleModal state={edit} subjects={data.subjects} onClose={() => setEdit(null)} />
    </div>
  )
}

function RuleModal({ state, subjects, onClose }: { state: { rule?: ScheduleRule; subjectId?: string } | null; subjects: { id: string; name: string; icon: string; dailyMinutes: number }[]; onClose: () => void }) {
  const r = state?.rule
  const [days, setDays] = useState<number[]>([])
  const [start, setStart] = useState('18:00')
  const [duration, setDuration] = useState(30)
  const [active, setActive] = useState(true)
  const [key, setKey] = useState<string>('')
  const k = state ? (r?.id || state.subjectId || '') : ''
  if (k !== key) {
    setKey(k)
    if (state) {
      setDays(r ? [r.weekday] : [])
      setStart(r?.start || '18:00')
      setDuration(r?.duration || subjects.find((s) => s.id === state.subjectId)?.dailyMinutes || 30)
      setActive(r ? !!r.active : true)
    }
  }
  if (!state) return null
  const sid = r?.subjectId || state.subjectId!
  const subj = subjects.find((s) => s.id === sid)
  const save = async () => {
    if (r) {
      await saveRule({ ...r, weekday: days[0] ?? r.weekday, start, duration, active: active ? 1 : 0 })
    } else {
      if (!days.length) return toast('اختر يومًا واحدًا على الأقل')
      for (const d of days) await saveRule({ id: uid(), subjectId: sid, weekday: d, start, duration, active: 1 })
    }
    toast('تم الحفظ'); onClose()
  }
  return (
    <Modal open onClose={onClose} title={`${subj?.icon || ''} ${r ? 'تعديل موعد' : 'موعد جديد'} — ${subj?.name || ''}`}
      footer={<>{r && <Button variant="danger" onClick={async () => { await deleteRule(r.id); onClose() }}><Trash2 size={16} /></Button>}<Button className="flex-1" onClick={save}>حفظ</Button></>}>
      <Field group label={r ? 'اليوم' : 'الأيام'}>
        <Chips multi={!r} options={orderedWeekdays().map((d) => ({ value: d, label: WEEKDAYS_SHORT[d] }))} value={r ? days[0] : days} onChange={(d) => setDays(r ? [d] : days.includes(d) ? days.filter((x) => x !== d) : [...days, d])} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="وقت البداية"><Input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="المدة (دقيقة)"><Input type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(+e.target.value)} /></Field>
      </div>
      <div className="text-sm text-stone-500">ينتهي الساعة {timeLabel(`${String(Math.floor((minutesOfDay(start) + duration) / 60) % 24).padStart(2, '0')}:${String((minutesOfDay(start) + duration) % 60).padStart(2, '0')}`)} · {num(duration)} دقيقة</div>
      {r && <Toggle checked={active} onChange={setActive} label="الموعد مفعّل" hint="أوقفه مؤقتًا دون حذفه (في الإجازات مثلًا)" />}
    </Modal>
  )
}
