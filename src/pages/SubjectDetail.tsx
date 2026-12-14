import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArrowDown, ArrowUp, ChevronDown, Pencil, Play, Plus, Trash2, MoreVertical, ArchiveRestore } from 'lucide-react'
import { db, alive, uid, type Lesson, type Unit } from '../db/db'
import { Badge, Button, Card, Empty, IconBtn, Input, Modal, PageHeader, ProgressBar, ProgressRing, Segmented, SubjectIcon, cx, toast } from '../components/ui'
import SubjectForm from '../components/SubjectForm'
import LibraryBrowser from '../components/LibraryBrowser'
import { STATUS_CLASS, STATUS_LABEL } from '../lib/lessons'
import { lessonProgress, subjectProgress } from '../lib/stats'
import { WEEKDAYS, addDays, dur, fmtDate, num, timeLabel, today, weekStartKey } from '../lib/dates'
import { openStart } from '../lib/ui-store'

type Tab = 'overview' | 'lessons' | 'files'

export default function SubjectDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const [tab, setTab] = useState<Tab>('lessons')
  const [edit, setEdit] = useState(false)
  const [menu, setMenu] = useState(false)
  const subject = useLiveQuery(() => db.subjects.get(id!), [id])
  const units = useLiveQuery(() => db.units.where('subjectId').equals(id!).filter(alive).sortBy('order'), [id])
  const lessons = useLiveQuery(() => db.lessons.where('subjectId').equals(id!).filter(alive).sortBy('order'), [id])

  if (subject === undefined) return null
  if (!subject || subject.deletedAt) return <Empty icon="🔍" title="المادة غير موجودة" action={<Button onClick={() => nav('/subjects')}>موادي</Button>} />

  const progress = subjectProgress(lessons || [])
  const remove = async () => {
    if (!confirm(`نقل «${subject.name}» إلى سلة المحذوفات؟ يمكنك استعادتها خلال 30 يومًا.`)) return
    await db.subjects.update(subject.id, { deletedAt: Date.now() })
    toast('نُقلت إلى سلة المحذوفات')
    nav('/subjects')
  }

  return (
    <div>
      <PageHeader back="/subjects" title={<span className="flex items-center gap-2"><SubjectIcon icon={subject.icon} color={subject.color} size={36} /> {subject.name}</span>}
        actions={<IconBtn label="خيارات" onClick={() => setMenu(true)}><MoreVertical size={20} /></IconBtn>} />

      <Card className="mb-4 flex items-center gap-4">
        <ProgressRing value={progress} size={72} stroke={7} color={subject.color}><span className="font-bold">{num(progress)}٪</span></ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="text-sm text-stone-500">{num((lessons || []).filter((l) => l.status === 'done' || l.status === 'review').length)} من {num(lessons?.length || 0)} درس مكتمل</div>
          {subject.dailyMinutes > 0 && <div className="text-sm text-stone-500">الوقت اليومي: {dur(subject.dailyMinutes)}</div>}
          <Button className="mt-2" size="sm" onClick={() => openStart({ subjectId: subject.id })}><Play size={16} fill="currentColor" /> ابدأ المذاكرة</Button>
        </div>
      </Card>

      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'overview', label: 'نظرة عامة' }, { value: 'lessons', label: 'الدروس' }, { value: 'files', label: 'الملفات' }]} />
      <div className="mt-4">
        {tab === 'overview' && <Overview subjectId={subject.id} />}
        {tab === 'lessons' && <LessonsTab subjectId={subject.id} units={units || []} lessons={lessons || []} />}
        {tab === 'files' && <LibraryBrowser subjectId={subject.id} />}
      </div>

      <SubjectForm open={edit} onClose={() => setEdit(false)} subject={subject} />
      <Modal open={menu} onClose={() => setMenu(false)} title="خيارات المادة">
        <div className="space-y-2">
          <Button variant="secondary" className="w-full" onClick={() => { setMenu(false); setEdit(true) }}><Pencil size={18} /> تعديل بيانات المادة</Button>
          <Button variant="secondary" className="w-full" onClick={() => { setMenu(false); nav(`/schedule?subject=${subject.id}`) }}>🗓️ مواعيد المادة في الجدول</Button>
          <Button variant="secondary" className="w-full" onClick={async () => { await db.subjects.update(subject.id, { archived: subject.archived ? 0 : 1 }); setMenu(false); toast(subject.archived ? 'أُعيدت المادة' : 'أُرشفت المادة') }}>
            {subject.archived ? <><ArchiveRestore size={18} /> إلغاء الأرشفة</> : <><Archive size={18} /> أرشفة (إخفاء دون حذف)</>}
          </Button>
          <Button variant="danger" className="w-full" onClick={remove}><Trash2 size={18} /> حذف المادة</Button>
        </div>
      </Modal>
    </div>
  )
}

function Overview({ subjectId }: { subjectId: string }) {
  const nav = useNavigate()
  const d = useLiveQuery(async () => {
    const s = (await db.subjects.get(subjectId))!
    const sessions = await db.sessions.where('subjectId').equals(subjectId).reverse().sortBy('startedAt')
    const rules = await db.rules.where('subjectId').equals(subjectId).toArray()
    const lessons = new Map((await db.lessons.where('subjectId').equals(subjectId).toArray()).map((l) => [l.id, l]))
    const reviews = await db.reviews.where('subjectId').equals(subjectId).filter((r) => !r.doneAt).count()
    return { s, sessions, rules, lessons, reviews }
  }, [subjectId])
  if (!d) return null
  const ws = weekStartKey()
  const week = d.sessions.filter((x) => x.date >= ws && x.date <= addDays(ws, 6)).reduce((a, x) => a + x.focusSeconds, 0) / 60
  const todayMin = d.sessions.filter((x) => x.date === today()).reduce((a, x) => a + x.focusSeconds, 0) / 60
  const total = d.sessions.reduce((a, x) => a + x.focusSeconds, 0) / 60
  return (
    <div className="space-y-3">
      {(d.s.description || d.s.goal) && (
        <Card>
          {d.s.description && <p className="text-stone-700 dark:text-stone-300">{d.s.description}</p>}
          {d.s.goal && <p className="mt-2 text-sm"><span className="font-semibold text-brand-700 dark:text-brand-300">🎯 الهدف: </span>{d.s.goal}</p>}
        </Card>
      )}
      <div className="grid grid-cols-3 gap-2">
        {[['اليوم', dur(todayMin), d.s.dailyMinutes ? (todayMin / d.s.dailyMinutes) * 100 : null], ['هذا الأسبوع', dur(week), d.s.weeklyMinutes ? (week / d.s.weeklyMinutes) * 100 : null], ['الإجمالي', dur(total), null]].map(([l, v, p]) => (
          <Card key={l as string} className="!p-3 text-center">
            <div className="font-bold">{v}</div>
            <div className="text-xs text-stone-500">{l}</div>
            {p != null && <ProgressBar className="mt-2 !h-1" value={p as number} color={d.s.color} />}
          </Card>
        ))}
      </div>
      <Card>
        <div className="mb-2 flex items-center justify-between"><span className="font-semibold">المواعيد</span><Link className="text-sm text-brand-700 dark:text-brand-300" to={`/schedule?subject=${subjectId}`}>تعديل</Link></div>
        {d.rules.length ? (
          <div className="flex flex-wrap gap-1.5">
            {d.rules.sort((a, b) => a.weekday - b.weekday).map((r) => <Badge key={r.id} className="bg-stone-100 text-stone-700 dark:bg-white/10 dark:text-stone-200">{WEEKDAYS[r.weekday]} {timeLabel(r.start)} · {dur(r.duration)}</Badge>)}
          </div>
        ) : <div className="text-sm text-stone-500">لا توجد مواعيد ثابتة لهذه المادة.</div>}
      </Card>
      {d.reviews > 0 && <Card onClick={() => nav('/reviews')} className="text-sm">🔁 {num(d.reviews)} مراجعة مجدولة لهذه المادة</Card>}
      <div>
        <div className="mb-2 font-semibold">آخر الجلسات</div>
        {!d.sessions.length && <div className="text-sm text-stone-500">لم تسجّل أي جلسة بعد.</div>}
        <div className="space-y-2">
          {d.sessions.slice(0, 10).map((x) => (
            <Card key={x.id} className="!p-3">
              <div className="flex justify-between text-sm">
                <span className="font-medium">{fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}{x.lessonId && d.lessons.get(x.lessonId) ? ` · ${d.lessons.get(x.lessonId)!.title}` : ''}</span>
                <span className="font-semibold text-brand-700 dark:text-brand-300">{dur(x.focusSeconds / 60)}</span>
              </div>
              {x.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-stone-600 dark:text-stone-400">{x.notes}</p>}
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}

function LessonsTab({ subjectId, units, lessons }: { subjectId: string; units: Unit[]; lessons: Lesson[] }) {
  const nav = useNavigate()
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [adding, setAdding] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [unitEdit, setUnitEdit] = useState<Unit | null | 'new'>(null)
  const [unitTitle, setUnitTitle] = useState('')
  const [reorder, setReorder] = useState(false)

  const addLesson = async (unitId: string) => {
    const titles = title.split('\n').map((t) => t.trim()).filter(Boolean)
    if (!titles.length) return
    const s = await db.subjects.get(subjectId)
    const base = lessons.filter((l) => l.unitId === unitId).length
    await db.lessons.bulkAdd(titles.map((t, i) => ({ id: uid(), subjectId, unitId, title: t, type: s?.lessonType || 'understand', status: 'not_started' as const, progress: 0, understanding: 0, notes: '', order: base + i, createdAt: Date.now() })))
    setTitle('')
    toast(titles.length > 1 ? `أُضيف ${titles.length} دروس` : 'أُضيف الدرس')
  }
  const saveUnit = async () => {
    if (!unitTitle.trim()) return
    if (unitEdit === 'new') await db.units.add({ id: uid(), subjectId, title: unitTitle.trim(), order: units.length })
    else if (unitEdit) await db.units.update(unitEdit.id, { title: unitTitle.trim() })
    setUnitEdit(null)
  }
  const deleteUnit = async (u: Unit) => {
    const n = lessons.filter((l) => l.unitId === u.id).length
    if (!confirm(n ? `حذف الوحدة «${u.title}» و${n} درس بداخلها؟ (تُنقل إلى سلة المحذوفات)` : `حذف الوحدة «${u.title}»؟`)) return
    const now = Date.now()
    await db.units.update(u.id, { deletedAt: now })
    await db.lessons.where('unitId').equals(u.id).modify({ deletedAt: now })
    setUnitEdit(null)
  }
  const moveLesson = async (unitId: string, i: number, d: number) => {
    const list = lessons.filter((l) => l.unitId === unitId)
    const j = i + d
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    await db.transaction('rw', db.lessons, async () => { for (let k = 0; k < list.length; k++) await db.lessons.update(list[k].id, { order: k }) })
  }
  const moveUnit = async (i: number, d: number) => {
    const list = [...units]
    const j = i + d
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    await db.transaction('rw', db.units, async () => { for (let k = 0; k < list.length; k++) await db.units.update(list[k].id, { order: k }) })
  }

  return (
    <div>
      <div className="mb-3 flex justify-end gap-2">
        {units.length > 0 && <Button size="sm" variant={reorder ? 'soft' : 'ghost'} onClick={() => setReorder(!reorder)}>{reorder ? 'تم' : 'ترتيب'}</Button>}
        <Button size="sm" variant="secondary" onClick={() => { setUnitTitle(''); setUnitEdit('new') }}><Plus size={16} /> وحدة</Button>
      </div>
      {!units.length && <Empty icon="🧩" title="لا توجد وحدات" text="قسّم المادة إلى وحدات، وكل وحدة إلى دروس." />}
      <div className="space-y-3">
        {units.map((u, ui) => {
          const ls = lessons.filter((l) => l.unitId === u.id)
          const done = ls.filter((l) => l.status === 'done' || l.status === 'review').length
          const isCol = collapsed[u.id]
          return (
            <Card key={u.id} className="!p-0 overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3">
                <button className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => setCollapsed({ ...collapsed, [u.id]: !isCol })}>
                  <ChevronDown size={18} className={cx('shrink-0 text-stone-400 transition', isCol && 'rotate-90')} />
                  <span className="truncate font-semibold">{u.title}</span>
                  <span className="shrink-0 text-xs text-stone-500">{num(done)}/{num(ls.length)}</span>
                </button>
                {reorder ? (
                  <>
                    <IconBtn label="أعلى" onClick={() => moveUnit(ui, -1)}><ArrowUp size={16} /></IconBtn>
                    <IconBtn label="أسفل" onClick={() => moveUnit(ui, 1)}><ArrowDown size={16} /></IconBtn>
                  </>
                ) : <IconBtn label="تعديل الوحدة" onClick={() => { setUnitTitle(u.title); setUnitEdit(u) }}><Pencil size={16} /></IconBtn>}
              </div>
              {!isCol && (
                <div className="border-t border-stone-100 dark:border-white/5">
                  {ls.map((l, li) => (
                    <div key={l.id} className="flex items-center gap-3 border-b border-stone-100 px-4 py-2.5 last:border-0 dark:border-white/5">
                      <button className="min-w-0 flex-1 text-start" onClick={() => !reorder && nav(`/lessons/${l.id}`)}>
                        <div className={cx('truncate', l.status === 'done' && 'text-stone-500')}>{l.title}</div>
                        {l.status === 'in_progress' && <ProgressBar className="mt-1 !h-1 max-w-40" value={lessonProgress(l)} />}
                      </button>
                      {reorder ? (
                        <>
                          <IconBtn label="أعلى" onClick={() => moveLesson(u.id, li, -1)}><ArrowUp size={16} /></IconBtn>
                          <IconBtn label="أسفل" onClick={() => moveLesson(u.id, li, 1)}><ArrowDown size={16} /></IconBtn>
                        </>
                      ) : <Badge className={STATUS_CLASS[l.status]}>{l.status === 'done' ? '✓ ' : ''}{STATUS_LABEL[l.status]}</Badge>}
                    </div>
                  ))}
                  {adding === u.id ? (
                    <div className="p-3">
                      <textarea autoFocus rows={2} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addLesson(u.id) } }}
                        placeholder="عنوان الدرس — أو الصق عدة عناوين، كل عنوان في سطر" className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 outline-none focus:border-brand-500 dark:border-white/15 dark:bg-ink-900" />
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" onClick={() => addLesson(u.id)}>إضافة</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setAdding(null); setTitle('') }}>إغلاق</Button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => { setAdding(u.id); setTitle('') }} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-brand-700 dark:text-brand-300"><Plus size={16} /> إضافة درس</button>
                  )}
                </div>
              )}
            </Card>
          )
        })}
      </div>
      <Modal open={!!unitEdit} onClose={() => setUnitEdit(null)} title={unitEdit === 'new' ? 'وحدة جديدة' : 'تعديل الوحدة'}
        footer={<>
          {unitEdit && unitEdit !== 'new' && <Button variant="danger" onClick={() => deleteUnit(unitEdit)}><Trash2 size={16} /></Button>}
          <Button className="flex-1" onClick={saveUnit}>حفظ</Button>
        </>}>
        <Input autoFocus value={unitTitle} onChange={(e) => setUnitTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveUnit()} placeholder="اسم الوحدة" />
      </Modal>
    </div>
  )
}
