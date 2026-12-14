import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, ArrowDown, ArrowUp, Camera, Check, Clock, Plus, RefreshCw, Settings2, Play, CalendarClock } from 'lucide-react'
import { db, uid, alive, type Exam, type ExamDifficulty, type ExamTask, type Subject } from '../db/db'
import { Badge, Button, Card, Chips, Empty, Field, Input, Modal, PageHeader, ProgressBar, SectionTitle, Segmented, Select, SubjectIcon, Textarea, Toggle, cx, toast } from '../components/ui'
import { HBars } from '../components/Charts'
import { WEEKDAYS, addDays, dur, fmtDate, hours, num, orderedWeekdays, timeLabel, today } from '../lib/dates'
import {
  DEFAULT_HOURS, DIFFICULTY_LABEL, countdownLabel, daysLeft, deleteExam, doneMinutes, examColor, examGaps, generateExamPlan,
  loadExamSettings, needMinutes, planIsStale, reflowDay, saveExamSettings, type ExamSettings, type PlanResult,
} from '../lib/exams'
import { openStart } from '../lib/ui-store'

type Tab = 'exams' | 'plan' | 'progress'

export function useExamData() {
  return useLiveQuery(async () => {
    const [exams, tasks, subjects] = await Promise.all([db.exams.toArray(), db.examTasks.toArray(), db.subjects.toArray()])
    return {
      exams: exams.filter((e) => !e.deletedAt).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '')),
      tasks,
      subjects: subjects.filter(alive),
    }
  }, [])
}

export default function Exams() {
  const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') as Tab) || 'exams'
  const setTab = (t: Tab) => setSp(t === 'exams' ? {} : { tab: t }, { replace: true })
  const data = useExamData()
  const [edit, setEdit] = useState<Exam | 'new' | null>(null)

  useEffect(() => {
    if (sp.get('new') === '1') { setEdit('new'); setSp({}, { replace: true }) }
  }, [sp, setSp])

  if (!data) return null
  const sMap = new Map(data.subjects.map((s) => [s.id, s]))
  const color = (e: Exam) => examColor(e, e.subjectId ? sMap.get(e.subjectId)?.color : undefined)

  return (
    <div>
      <PageHeader title="الامتحانات" subtitle="جدول الامتحانات وخطة المذاكرة — يعمل على جهازك بالكامل" />
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'exams', label: 'الامتحانات' }, { value: 'plan', label: 'خطة المذاكرة' }, { value: 'progress', label: 'التقدم' }]} />
      <div className="mt-4">
        {tab === 'exams' && <ExamsTab data={data} color={color} sMap={sMap} onEdit={setEdit} />}
        {tab === 'plan' && <PlanTab data={data} color={color} sMap={sMap} goExams={() => setTab('exams')} />}
        {tab === 'progress' && <ProgressTab data={data} color={color} />}
      </div>
      {edit && <ExamForm exam={edit === 'new' ? null : edit} subjects={data.subjects} onClose={() => setEdit(null)} />}
    </div>
  )
}

type Data = NonNullable<ReturnType<typeof useExamData>>
type ColorFn = (e: Exam) => string

function urgencyCls(d: number) {
  if (d <= 3) return 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
  if (d <= 7) return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
  return 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'
}

/* ───────────────────────── Exams list ───────────────────────── */

function ExamsTab({ data, color, sMap, onEdit }: { data: Data; color: ColorFn; sMap: Map<string, Subject>; onEdit: (e: Exam | 'new') => void }) {
  const nav = useNavigate()
  const t = today()
  const upcoming = data.exams.filter((e) => e.date >= t)
  const past = data.exams.filter((e) => e.date < t).reverse()
  const gaps = examGaps(data.exams)

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button onClick={() => onEdit('new')}><Plus size={18} /> إضافة امتحان</Button>
        <Button variant="secondary" onClick={() => nav('/exams/import')}><Camera size={18} /> من صورة الجدول</Button>
      </div>

      {upcoming.length === 0 ? (
        <Empty icon="📝" title="لا توجد امتحانات قادمة" text="أضف مواعيد امتحاناتك يدويًا أو صوّر جدول الامتحانات، ثم أنشئ خطة مذاكرة تلقائية حسب وقتك المتاح." />
      ) : (
        <div className="space-y-1">
          {upcoming.map((e, i) => {
            const d = daysLeft(e)
            const need = needMinutes(e)
            const done = doneMinutes(e, data.tasks)
            const pct = need ? Math.min(100, (done / need) * 100) : 100
            const s = e.subjectId ? sMap.get(e.subjectId) : undefined
            const gap = gaps.get(e.id) ?? 0
            return (
              <div key={e.id}>
                {i > 0 && (
                  <div className="flex items-center gap-2 py-1 pe-2 ps-6 text-xs text-stone-500">
                    <span className="h-4 border-s-2 border-dashed border-stone-300 dark:border-white/15" />
                    {gap === 0 ? 'في نفس اليوم' : `فاصل ${num(gap)} ${gap === 1 ? 'يوم' : gap <= 10 ? 'أيام' : 'يومًا'}`}
                  </div>
                )}
                <Card onClick={() => onEdit(e)} className="!p-3">
                  <div className="flex items-center gap-3">
                    {s ? <SubjectIcon icon={s.icon} color={s.color} size={44} /> : <div className="h-11 w-11 shrink-0 rounded-xl" style={{ background: color(e) + '22', borderInlineStart: `4px solid ${color(e)}` }} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold">{e.title}</span>
                        <Badge className="bg-stone-100 text-stone-600 dark:bg-white/10 dark:text-stone-300">{DIFFICULTY_LABEL[e.difficulty]}</Badge>
                      </div>
                      <div className="text-sm text-stone-500">{fmtDate(e.date)}{e.time && ` · ${timeLabel(e.time)}`}</div>
                    </div>
                    <Badge className={cx('!px-2.5 !py-1 !text-sm', urgencyCls(d))}>{countdownLabel(e, num)}</Badge>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs text-stone-500">
                    <ProgressBar value={pct} color={color(e)} className="!h-1.5" />
                    <span className="shrink-0">{dur(done)} / {dur(need)}</span>
                  </div>
                </Card>
              </div>
            )
          })}
        </div>
      )}

      {past.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold text-stone-600 dark:text-stone-300">امتحانات سابقة ({num(past.length)})</summary>
          <div className="mt-2 space-y-2">
            {past.map((e) => (
              <Card key={e.id} onClick={() => onEdit(e)} className="!p-3 opacity-70">
                <div className="flex justify-between gap-2"><span className="font-medium">{e.title}</span><span className="text-sm text-stone-500">{fmtDate(e.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
              </Card>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

function ExamForm({ exam, subjects, onClose }: { exam: Exam | null; subjects: Subject[]; onClose: () => void }) {
  const [f, setF] = useState<Exam>(() =>
    exam ? { ...exam } : { id: uid(), title: '', subjectId: null, date: addDays(today(), 14), time: null, difficulty: 2, hours: DEFAULT_HOURS[2], readiness: 0, notes: '', createdAt: Date.now() },
  )
  const [hoursTouched, setHoursTouched] = useState(!!exam)
  const set = (p: Partial<Exam>) => setF((o) => ({ ...o, ...p }))

  const onTitle = (title: string) => {
    const match = subjects.find((s) => s.name.trim() === title.trim())
    set({ title, ...(match && !f.subjectId ? { subjectId: match.id } : {}) })
  }
  const save = async () => {
    if (!f.title.trim()) return toast('اكتب اسم المادة')
    if (!f.date) return toast('اختر تاريخ الامتحان')
    await db.exams.put({ ...f, title: f.title.trim(), hours: Math.max(0, Number(f.hours) || 0) })
    toast(exam ? 'تم الحفظ' : 'أُضيف الامتحان')
    onClose()
  }
  const remove = async () => {
    if (!exam || !confirm(`حذف امتحان «${exam.title}»؟ ستُحذف مهامه غير المنجزة من الخطة.`)) return
    await deleteExam(exam.id)
    toast('تم الحذف')
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={exam ? 'تعديل الامتحان' : 'امتحان جديد'} footer={
      <>
        <Button className="flex-1" onClick={save}>حفظ</Button>
        {exam && <Button variant="danger" onClick={remove}>حذف</Button>}
      </>
    }>
      <Field label="المادة">
        <Input list="exam-subjects" value={f.title} onChange={(e) => onTitle(e.target.value)} placeholder="مثال: الكيمياء" autoFocus={!exam} />
        <datalist id="exam-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
      </Field>
      {subjects.length > 0 && (
        <Field label="ربط بمادة من موادي (اختياري)" hint="يتيح بدء المؤقت مباشرة من مهام الخطة">
          <Select value={f.subjectId || ''} onChange={(e) => set({ subjectId: e.target.value || null })}>
            <option value="">بدون ربط</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="التاريخ"><Input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="الساعة (اختياري)"><Input type="time" value={f.time || ''} onChange={(e) => set({ time: e.target.value || null })} /></Field>
      </div>
      <Field group label="صعوبة المادة">
        <Chips<ExamDifficulty> value={f.difficulty} onChange={(d) => set({ difficulty: d, ...(hoursTouched ? {} : { hours: DEFAULT_HOURS[d] }) })} options={([1, 2, 3] as ExamDifficulty[]).map((d) => ({ value: d, label: DIFFICULTY_LABEL[d] }))} />
      </Field>
      <Field label="ساعات المذاكرة المطلوبة" hint="تقدير لما تحتاجه المادة كلها؛ تقسمه الخطة على الأيام المتاحة.">
        <Input type="number" min={0} step={0.5} inputMode="decimal" value={f.hours} onChange={(e) => { setHoursTouched(true); set({ hours: Number(e.target.value) }) }} />
      </Field>
      <Field label={`مستوى الاستعداد الحالي: ${num(f.readiness)}٪`} hint="ما أنجزته مسبقًا يُخصم من الساعات المطلوبة.">
        <input type="range" min={0} max={100} step={5} value={f.readiness} onChange={(e) => set({ readiness: Number(e.target.value) })} className="w-full accent-brand-600" />
      </Field>
      <Field label="ملاحظات"><Textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="المقرر، القاعة، أدوات…" /></Field>
    </Modal>
  )
}

/* ───────────────────────── Study plan ───────────────────────── */

const KIND_LABEL = { study: 'مذاكرة', final: 'مراجعة نهائية' }

function PlanTab({ data, color, sMap, goExams }: { data: Data; color: ColorFn; sMap: Map<string, Subject>; goExams: () => void }) {
  const t = today()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<PlanResult | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [taskEdit, setTaskEdit] = useState<ExamTask | 'new' | null>(null)
  const [showPast, setShowPast] = useState(false)
  const stale = useLiveQuery(() => planIsStale(), [data])
  const hasPlan = useLiveQuery(async () => !!(await db.kv.get('examPlanInputs')), [data])
  const st = useLiveQuery(() => loadExamSettings(), [])

  const eMap = useMemo(() => new Map(data.exams.map((e) => [e.id, e])), [data.exams])
  const upcoming = data.exams.filter((e) => e.date > t)
  const tasks = data.tasks.filter((x) => eMap.has(x.examId))
  const overdue = tasks.filter((x) => x.status === 'todo' && x.date < t && eMap.get(x.examId)!.date > t)

  // what is still not scheduled anywhere (live, not only after generating)
  const shortages = upcoming
    .map((e) => {
      const own = tasks.filter((x) => x.examId === e.id)
      const done = own.filter((x) => x.status === 'done').reduce((a, x) => a + x.minutes, 0)
      const planned = own.filter((x) => x.status === 'todo' && x.date >= t).reduce((a, x) => a + x.minutes, 0)
      return { e, miss: needMinutes(e) - done - planned }
    })
    .filter((x) => x.miss >= 15)

  const run = async (keepManual = true) => {
    setBusy(true)
    try {
      const r = await generateExamPlan({ keepManual })
      setLast(r)
      toast(r.created ? `تم توزيع ${num(r.created)} مهمة على الأيام` : 'لا توجد مهام جديدة لإضافتها')
    } catch (e) {
      console.error(e)
      toast('تعذّر إنشاء الخطة')
    } finally {
      setBusy(false)
    }
  }

  const byDay = new Map<string, ExamTask[]>()
  for (const x of tasks) {
    if (!showPast && x.date < t) continue
    const l = byDay.get(x.date) || []
    l.push(x)
    byDay.set(x.date, l)
  }
  const days = [...byDay.keys()].sort()
  const examsOn = (d: string) => data.exams.filter((e) => e.date === d)

  if (!upcoming.length && !tasks.length) {
    return <Empty icon="🗓️" title="أضف امتحاناتك أولًا" text="بعد إضافة مواعيد الامتحانات تُنشأ خطة مذاكرة يومية تلقائيًا حسب الوقت المتاح لك." action={<Button onClick={goExams}>الامتحانات</Button>} />
  }

  return (
    <div>
      <Card className="!p-3">
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1 whitespace-nowrap" disabled={busy || !upcoming.length} onClick={() => run()}>
            <RefreshCw size={17} className={busy ? 'animate-spin' : ''} /> {hasPlan ? 'إعادة التوزيع' : 'إنشاء خطة المذاكرة'}
          </Button>
          <Button variant="secondary" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /> أوقاتي</Button>
          <Button variant="secondary" onClick={() => setTaskEdit('new')} disabled={!upcoming.length} aria-label="مهمة يدوية"><Plus size={17} /> مهمة</Button>
        </div>
        <p className="mt-2 text-xs text-stone-500">التوزيع يحسب الأيام المتبقية لكل امتحان والوقت المتاح يوميًا، ويعطي الأولوية للمادة الأقرب والأثقل. المهام المنجزة والمعدّلة يدويًا لا تتغير.</p>
        {last && (
          <p className="mt-2 text-sm">المطلوب {dur(last.needMinutes)} · المتاح حتى آخر امتحان {dur(last.capacityMinutes)}</p>
        )}
      </Card>

      {overdue.length > 0 && (
        <Card className="mt-3 flex items-center gap-3 !bg-amber-50 !p-3 dark:!bg-amber-900/20">
          <AlertTriangle size={20} className="shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="flex-1 text-sm">تأخرت {num(overdue.length)} {overdue.length === 1 ? 'مهمة' : 'مهام'} ({dur(overdue.reduce((a, x) => a + x.minutes, 0))}). أعد توزيعها على الأيام القادمة.</div>
          <Button size="sm" disabled={busy} onClick={() => run()}>إعادة التوزيع</Button>
        </Card>
      )}
      {!overdue.length && stale && (
        <Card className="mt-3 flex items-center gap-3 !bg-sky-50 !p-3 dark:!bg-sky-900/20">
          <CalendarClock size={20} className="shrink-0 text-sky-700 dark:text-sky-300" />
          <div className="flex-1 text-sm">تغيّرت الامتحانات أو أوقاتك بعد إنشاء الخطة.</div>
          <Button size="sm" disabled={busy} onClick={() => run()}>تحديث الخطة</Button>
        </Card>
      )}
      {hasPlan && shortages.length > 0 && (
        <Card className="mt-3 !bg-rose-50 !p-3 text-sm dark:!bg-rose-900/20">
          <div className="mb-1 flex items-center gap-2 font-semibold text-rose-800 dark:text-rose-200"><AlertTriangle size={18} /> الوقت المتاح لا يكفي</div>
          <ul className="list-inside list-disc space-y-0.5">
            {shortages.map(({ e, miss }) => <li key={e.id}>{e.title}: ينقصها {dur(miss)}</li>)}
          </ul>
          <div className="mt-1 text-xs text-stone-600 dark:text-stone-300">زد دقائق المذاكرة اليومية من «أوقاتي»، أو قلّل الساعات المطلوبة للمادة، ثم أعد التوزيع.</div>
        </Card>
      )}

      <div className="mt-4 flex items-center justify-between">
        <h2 className="font-semibold">الأيام</h2>
        {tasks.some((x) => x.date < t) && <button className="text-sm text-brand-700 dark:text-brand-300" onClick={() => setShowPast(!showPast)}>{showPast ? 'إخفاء الأيام السابقة' : 'عرض الأيام السابقة'}</button>}
      </div>

      {!days.length && <p className="mt-3 text-sm text-stone-500">{hasPlan ? 'لا توجد مهام قادمة.' : 'اضغط «إنشاء خطة المذاكرة» لتوزيع المواد على الأيام.'}</p>}

      <div className="mt-2 space-y-4">
        {days.map((d) => {
          const list = byDay.get(d)!.sort((a, b) => a.start.localeCompare(b.start))
          const total = list.reduce((a, x) => a + x.minutes, 0)
          const doneM = list.filter((x) => x.status === 'done').reduce((a, x) => a + x.minutes, 0)
          const exs = examsOn(d)
          return (
            <section key={d} data-day={d}>
              <div className="mb-1.5 flex items-center justify-between px-1">
                <div className={cx('font-semibold', d === t && 'text-brand-700 dark:text-brand-300')}>
                  {d === t ? 'اليوم · ' : d === addDays(t, 1) ? 'غدًا · ' : ''}{fmtDate(d)}
                </div>
                <div className="text-xs text-stone-500">{dur(doneM)} / {dur(total)}</div>
              </div>
              {exs.map((e) => (
                <div key={e.id} className="mb-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold text-white" style={{ background: color(e) }}>📝 امتحان {e.title}{e.time && ` · ${timeLabel(e.time)}`}</div>
              ))}
              <div className="space-y-1.5">
                {list.map((x, i) => {
                  const e = eMap.get(x.examId)!
                  const s = e.subjectId ? sMap.get(e.subjectId) : undefined
                  const done = x.status === 'done'
                  const skipped = x.status === 'skipped'
                  const late = x.status === 'todo' && x.date < t
                  const move = async (dir: -1 | 1) => {
                    const j = i + dir
                    if (j < 0 || j >= list.length || !st) return
                    const order = [...list]
                    ;[order[i], order[j]] = [order[j], order[i]]
                    await reflowDay(order, st.breakMinutes)
                  }
                  return (
                    <Card key={x.id} className={cx('!p-2.5', (done || skipped) && 'opacity-60')}>
                      <div className="flex items-center gap-2.5">
                        <button
                          aria-label={done ? 'إلغاء الإنجاز' : 'تم'}
                          onClick={() => db.examTasks.update(x.id, done ? { status: 'todo', doneAt: null } : { status: 'done', doneAt: Date.now() })}
                          className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-2', done ? 'bg-emerald-500 text-white ring-emerald-500' : 'text-transparent ring-stone-300 dark:ring-white/25')}
                        >
                          <Check size={18} />
                        </button>
                        <button className="min-w-0 flex-1 text-start" onClick={() => setTaskEdit(x)}>
                          <div className="flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color(e) }} />
                            <span className={cx('truncate font-medium', skipped && 'line-through')}>{e.title}</span>
                            {x.kind === 'final' && <Badge className="bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200">{KIND_LABEL.final}</Badge>}
                            {late && <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">متأخرة</Badge>}
                            {!!x.manual && <span className="text-xs text-stone-400">✎</span>}
                          </div>
                          <div className="text-xs text-stone-500"><Clock size={11} className="inline" /> {timeLabel(x.start)} · {dur(x.minutes)}{x.note && ` · ${x.note}`}</div>
                        </button>
                        {list.length > 1 && (
                          <div className="flex flex-col">
                            <button aria-label="تقديم" disabled={i === 0} onClick={() => move(-1)} className="p-0.5 text-stone-400 disabled:opacity-25"><ArrowUp size={15} /></button>
                            <button aria-label="تأخير" disabled={i === list.length - 1} onClick={() => move(1)} className="p-0.5 text-stone-400 disabled:opacity-25"><ArrowDown size={15} /></button>
                          </div>
                        )}
                        {s && !done && !skipped && (
                          <button aria-label={`ابدأ ${s.name}`} onClick={() => openStart({ subjectId: s.id })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white"><Play size={16} fill="currentColor" /></button>
                        )}
                      </div>
                    </Card>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>

      {settingsOpen && st && <AvailabilityModal initial={st} onClose={() => setSettingsOpen(false)} onRebuild={() => run(false)} />}
      {taskEdit && <TaskModal task={taskEdit === 'new' ? null : taskEdit} exams={taskEdit === 'new' ? upcoming : data.exams} onClose={() => setTaskEdit(null)} />}
    </div>
  )
}

function TaskModal({ task, exams, onClose }: { task: ExamTask | null; exams: Exam[]; onClose: () => void }) {
  const [f, setF] = useState<ExamTask>(() => task ? { ...task } : { id: uid(), examId: exams[0]?.id || '', date: today(), start: '17:00', minutes: 45, kind: 'study', status: 'todo', manual: 1 })
  const set = (p: Partial<ExamTask>) => setF((o) => ({ ...o, ...p }))
  const save = async () => {
    if (!f.examId) return toast('اختر الامتحان')
    if (!f.date || !f.start || !(f.minutes > 0)) return toast('أكمل البيانات')
    await db.examTasks.put({ ...f, minutes: Math.round(f.minutes), manual: 1, doneAt: f.status === 'done' ? f.doneAt || Date.now() : null })
    toast('تم الحفظ')
    onClose()
  }
  const remove = async () => {
    if (!task || !confirm('حذف هذه المهمة من الخطة؟')) return
    await db.examTasks.delete(task.id)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={task ? 'تعديل المهمة' : 'مهمة يدوية'} footer={
      <>
        <Button className="flex-1" onClick={save}>حفظ</Button>
        {task && <Button variant="danger" onClick={remove}>حذف</Button>}
      </>
    }>
      <Field label="الامتحان">
        <Select value={f.examId} onChange={(e) => set({ examId: e.target.value })}>
          {exams.map((e) => <option key={e.id} value={e.id}>{e.title} — {fmtDate(e.date, { day: 'numeric', month: 'short' })}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="اليوم"><Input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="البداية"><Input type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} /></Field>
      </div>
      <Field label="المدة (دقيقة)"><Input type="number" min={5} step={5} inputMode="numeric" value={f.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} /></Field>
      <Field group label="النوع">
        <Chips value={f.kind} onChange={(k) => set({ kind: k })} options={[{ value: 'study', label: KIND_LABEL.study }, { value: 'final', label: KIND_LABEL.final }]} />
      </Field>
      <Field group label="الحالة">
        <Chips value={f.status} onChange={(s) => set({ status: s })} options={[{ value: 'todo', label: 'لم تُنجز' }, { value: 'done', label: 'أُنجزت' }, { value: 'skipped', label: 'تخطيت' }]} />
      </Field>
      <Field label="ملاحظة (مثل: الفصل الثالث)"><Input value={f.note || ''} onChange={(e) => set({ note: e.target.value })} /></Field>
      <p className="text-xs text-stone-500">المهام المعدّلة يدويًا تبقى كما هي عند إعادة التوزيع.</p>
    </Modal>
  )
}

function AvailabilityModal({ initial, onClose, onRebuild }: { initial: ExamSettings; onClose: () => void; onRebuild: () => void }) {
  const [f, setF] = useState<ExamSettings>(initial)
  const set = (p: Partial<ExamSettings>) => setF((o) => ({ ...o, ...p }))
  const total = Object.values(f.minutesByWeekday).reduce((a, b) => a + (Number(b) || 0), 0)
  const save = async () => {
    await saveExamSettings(f)
    toast('تم الحفظ')
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="أوقات المذاكرة المتاحة" footer={<Button className="flex-1" onClick={save}>حفظ</Button>}>
      <p className="mb-2 text-sm text-stone-500">دقائق المذاكرة المتاحة في كل يوم (٠ = راحة). المجموع أسبوعيًا: <b>{hours(total)} س</b></p>
      <div className="mb-3 space-y-1.5">
        {orderedWeekdays().map((wd) => (
          <div key={wd} className="flex items-center gap-2">
            <span className="w-20 text-sm">{WEEKDAYS[wd]}</span>
            <Input type="number" min={0} step={15} inputMode="numeric" className="!py-1.5" value={f.minutesByWeekday[wd] ?? 0} onChange={(e) => set({ minutesByWeekday: { ...f.minutesByWeekday, [wd]: Math.max(0, Number(e.target.value) || 0) } })} />
            <span className="w-14 shrink-0 text-xs text-stone-500">{dur(f.minutesByWeekday[wd] || 0)}</span>
          </div>
        ))}
      </div>
      <Field label="أبدأ المذاكرة يوميًا الساعة"><Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value || '16:00' })} /></Field>
      <Field group label="طول الجلسة الواحدة"><Chips value={f.blockMinutes} onChange={(v) => set({ blockMinutes: v })} options={[30, 45, 60, 90].map((v) => ({ value: v, label: `${num(v)} د` }))} /></Field>
      <Field group label="الاستراحة بين الجلسات"><Chips value={f.breakMinutes} onChange={(v) => set({ breakMinutes: v })} options={[5, 10, 15].map((v) => ({ value: v, label: `${num(v)} د` }))} /></Field>
      <Toggle checked={f.finalReview} onChange={(v) => set({ finalReview: v })} label="مراجعة نهائية قبل كل امتحان" hint="جلسة مراجعة في آخر يوم متاح قبل الامتحان" />
      <Toggle checked={f.studyOnExamDay} onChange={(v) => set({ studyOnExamDay: v })} label="المذاكرة يوم الامتحان" hint="لامتحانات تالية، بنصف الوقت المعتاد" />
      <div className="mt-4 border-t border-stone-200 pt-3 dark:border-white/10">
        <Button variant="ghost" size="sm" onClick={async () => {
          if (!confirm('إعادة بناء الخطة من الصفر؟ ستُحذف التعديلات اليدوية على المهام غير المنجزة (المنجزة تبقى).')) return
          await saveExamSettings(f)
          onRebuild()
          onClose()
        }}>إعادة بناء الخطة من الصفر</Button>
      </div>
    </Modal>
  )
}

/* ───────────────────────── Progress ───────────────────────── */

function ProgressTab({ data, color }: { data: Data; color: ColorFn }) {
  const t = today()
  const live = new Set(data.exams.map((e) => e.id))
  const tasks = data.tasks.filter((x) => live.has(x.examId))
  const upcoming = data.exams.filter((e) => e.date >= t)
  const pastTasks = tasks.filter((x) => x.date < t || (x.date === t && x.status !== 'todo'))
  const pastDone = pastTasks.filter((x) => x.status === 'done').reduce((a, x) => a + x.minutes, 0)
  const pastAll = pastTasks.reduce((a, x) => a + x.minutes, 0)
  const adherence = pastAll ? Math.round((pastDone / pastAll) * 100) : null
  const doneCount = tasks.filter((x) => x.status === 'done').length
  const todoCount = tasks.filter((x) => x.status === 'todo' && x.date >= t).length
  const lateCount = tasks.filter((x) => x.status === 'todo' && x.date < t).length

  if (!tasks.length && !upcoming.length) return <Empty icon="📊" title="لا توجد بيانات بعد" text="أضف امتحاناتك وأنشئ الخطة، ثم سجّل المهام المنجزة لتظهر متابعتك هنا." />

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['مهام منجزة', num(doneCount)],
          ['متبقية', num(todoCount)],
          ['متأخرة', num(lateCount)],
          ['الالتزام بالخطة', adherence === null ? '—' : `${num(adherence)}٪`],
        ].map(([l, v]) => (
          <Card key={l} className="!p-3 text-center">
            <div className="text-lg font-bold">{v}</div>
            <div className="text-xs text-stone-500">{l}</div>
          </Card>
        ))}
      </div>

      {upcoming.length > 0 && (
        <>
          <SectionTitle>الاستعداد لكل امتحان</SectionTitle>
          <Card>
            <div className="space-y-3">
              {upcoming.map((e) => {
                const need = needMinutes(e)
                const done = doneMinutes(e, tasks)
                const total = e.hours * 60
                const ready = total ? Math.min(100, Math.round(((total - need + Math.min(done, need)) / total) * 100)) : 100
                return (
                  <div key={e.id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium">{e.title} <span className="font-normal text-stone-500">· {countdownLabel(e, num)}</span></span>
                      <span className="font-semibold">{num(ready)}٪</span>
                    </div>
                    <ProgressBar value={ready} color={color(e)} />
                    <div className="mt-0.5 text-xs text-stone-500">ذاكرت {dur(done)} من {dur(need)} مطلوبة</div>
                  </div>
                )
              })}
            </div>
          </Card>

          <SectionTitle>ساعات المذاكرة المنجزة</SectionTitle>
          <Card>
            <HBars format={(v) => dur(v)} rows={upcoming.map((e) => ({ key: e.id, label: e.title, color: color(e), value: doneMinutes(e, tasks) }))} />
          </Card>
        </>
      )}
      <p className="mt-4 text-center text-xs text-stone-500">
        <Link to="/stats" className="text-brand-700 dark:text-brand-300">إحصائيات المذاكرة العامة</Link>
      </p>
    </div>
  )
}
