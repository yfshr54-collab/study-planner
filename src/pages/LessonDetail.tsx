import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link2, Play, Plus, Trash2, Upload, X, Camera } from 'lucide-react'
import { db, alive, type LessonStatus, type LessonType, type Review } from '../db/db'
import { Badge, Button, Card, Chips, Empty, Field, IconBtn, Input, Modal, PageHeader, SectionTitle, Textarea, toast, cx } from '../components/ui'
import { Stars } from '../components/SessionEndModal'
import { STATUS_LABEL, TYPE_LABEL, setLessonProgress, setLessonStatus } from '../lib/lessons'
import { addDays, dur, fmtDate, num, today } from '../lib/dates'
import { addManualReview } from '../lib/reviews'
import { addFiles, fileIcon } from '../lib/files'
import { openStart } from '../lib/ui-store'

export default function LessonDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const lesson = useLiveQuery(() => db.lessons.get(id!), [id])
  const subject = useLiveQuery(() => (lesson ? db.subjects.get(lesson.subjectId) : undefined), [lesson?.subjectId])
  const unit = useLiveQuery(() => (lesson ? db.units.get(lesson.unitId) : undefined), [lesson?.unitId])
  const files = useLiveQuery(() => db.files.where('lessonIds').equals(id!).filter(alive).toArray(), [id])
  const reviews = useLiveQuery(() => db.reviews.where('lessonId').equals(id!).sortBy('dueDate'), [id])
  const sessions = useLiveQuery(() => db.sessions.where('lessonId').equals(id!).reverse().sortBy('startedAt'), [id])
  const [notes, setNotes] = useState('')
  const [title, setTitle] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [revDate, setRevDate] = useState<{ r?: Review; date: string } | null>(null)
  const [progress, setProgress] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const camInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (lesson) { setNotes(lesson.notes); setTitle(lesson.title); setProgress(lesson.progress) }
  }, [lesson?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (lesson) setProgress(lesson.progress) }, [lesson?.progress]) // eslint-disable-line react-hooks/exhaustive-deps

  if (lesson === undefined) return null
  if (!lesson || lesson.deletedAt) return <Empty icon="🔍" title="الدرس غير موجود" action={<Button onClick={() => nav(-1)}>رجوع</Button>} />

  const upload = async (fl: FileList | null) => {
    if (!fl?.length) return
    await addFiles(fl, { subjectId: lesson.subjectId, folderId: null, lessonIds: [lesson.id] })
    toast('تمت إضافة الملفات ✓')
  }
  const unlink = async (fid: string) => {
    const f = await db.files.get(fid)
    if (f) await db.files.update(fid, { lessonIds: f.lessonIds.filter((x) => x !== lesson.id) })
  }
  const pending = (reviews || []).filter((r) => !r.doneAt)
  const done = (reviews || []).filter((r) => r.doneAt)
  const totalMin = (sessions || []).reduce((a, s) => a + s.focusSeconds, 0) / 60

  return (
    <div>
      <PageHeader back title={lesson.title} subtitle={<button onClick={() => nav(`/subjects/${lesson.subjectId}`)}>{subject?.icon} {subject?.name}{unit ? ` › ${unit.title}` : ''}</button>}
        actions={<IconBtn label="حذف الدرس" onClick={async () => { if (confirm('نقل الدرس إلى سلة المحذوفات؟')) { await db.lessons.update(lesson.id, { deletedAt: Date.now() }); nav(-1) } }}><Trash2 size={19} /></IconBtn>} />

      <Button className="mb-4 w-full" size="lg" onClick={() => openStart({ subjectId: lesson.subjectId, lessonId: lesson.id })}><Play size={18} fill="currentColor" /> ذاكر هذا الدرس</Button>

      <Card className="space-y-4">
        <Field label="عنوان الدرس"><Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== lesson.title && db.lessons.update(lesson.id, { title: title.trim() })} /></Field>
        <div>
          <div className="mb-1.5 text-sm font-medium text-stone-600 dark:text-stone-300">الحالة</div>
          <Chips options={(['not_started', 'in_progress', 'done', 'review'] as LessonStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} value={lesson.status} onChange={(s) => setLessonStatus(lesson, s)} />
        </div>
        <div>
          <div className="mb-1 flex justify-between text-sm font-medium text-stone-600 dark:text-stone-300"><span>نسبة الإنجاز</span><span>{num(progress)}٪</span></div>
          <input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(+e.target.value)} onPointerUp={() => setLessonProgress(lesson, progress)} onKeyUp={() => setLessonProgress(lesson, progress)} className="w-full accent-brand-600" />
        </div>
        <div>
          <div className="mb-1.5 text-sm font-medium text-stone-600 dark:text-stone-300">نوع الدرس <span className="text-xs font-normal text-stone-400">(يحدد فترات المراجعة الافتراضية)</span></div>
          <Chips options={(['understand', 'memorize', 'practice'] as LessonType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }))} value={lesson.type} onChange={(t) => db.lessons.update(lesson.id, { type: t })} />
        </div>
        <div>
          <div className="mb-1 text-sm font-medium text-stone-600 dark:text-stone-300">تقييمي لفهم الدرس</div>
          <Stars value={lesson.understanding} onChange={(v) => db.lessons.update(lesson.id, { understanding: v })} />
        </div>
        <Field label="ملاحظاتي"><Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== lesson.notes && db.lessons.update(lesson.id, { notes })} placeholder="أهم النقاط، الأسئلة، ما يحتاج تركيزًا..." /></Field>
      </Card>

      <SectionTitle action={
        <div className="flex gap-1">
          <IconBtn label="تصوير ملاحظة" onClick={() => camInput.current?.click()}><Camera size={18} /></IconBtn>
          <IconBtn label="رفع ملف" onClick={() => fileInput.current?.click()}><Upload size={18} /></IconBtn>
          <IconBtn label="ربط ملف من المكتبة" onClick={() => setLinkOpen(true)}><Link2 size={18} /></IconBtn>
        </div>}>الملفات والملخصات</SectionTitle>
      <input ref={fileInput} type="file" multiple accept="application/pdf,image/*" hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
      <input ref={camInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
      {!files?.length ? <p className="text-sm text-stone-500">لا توجد ملفات مرتبطة. ارفع ملخص PDF أو صوّر ملاحظاتك.</p> : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {files.map((f) => (
            <Card key={f.id} className="relative !p-3" onClick={() => nav(`/file/${f.id}`)}>
              <div className="text-2xl">{fileIcon(f)}</div>
              <div className="mt-1 truncate text-sm font-medium">{f.name}</div>
              <button aria-label="إلغاء الربط" onClick={(e) => { e.stopPropagation(); unlink(f.id) }} className="absolute left-2 top-2 rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10"><X size={14} /></button>
            </Card>
          ))}
        </div>
      )}

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => setRevDate({ date: addDays(today(), 1) })}><Plus size={16} /> موعد مراجعة</Button>}>المراجعات</SectionTitle>
      {!reviews?.length && <p className="text-sm text-stone-500">ستُجدول المراجعات تلقائيًا عند اكتمال الدرس، ويمكنك إضافة موعد يدويًا.</p>}
      <div className="space-y-2">
        {pending.map((r) => (
          <Card key={r.id} className="flex items-center gap-3 !p-3">
            <span className="text-lg">🔁</span>
            <div className="flex-1">
              <div className="font-medium">{fmtDate(r.dueDate)}</div>
              <div className="text-xs text-stone-500">المراجعة رقم {num(r.stage + 1)}{r.dueDate < today() ? ' · متأخرة' : r.dueDate === today() ? ' · اليوم' : ''}</div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setRevDate({ r, date: r.dueDate })}>تغيير</Button>
          </Card>
        ))}
        {done.length > 0 && <div className="text-xs text-stone-500">مراجعات سابقة: {done.map((r) => `${fmtDate(r.dueDate, { day: 'numeric', month: 'short' })} (${r.result === 'easy' ? 'سهل' : r.result === 'hard' ? 'صعب' : 'متوسط'})`).join(' · ')}</div>}
      </div>

      <SectionTitle>جلسات هذا الدرس {totalMin > 0 && <span className="text-sm font-normal text-stone-500">· {dur(totalMin)}</span>}</SectionTitle>
      {!sessions?.length ? <p className="text-sm text-stone-500">لا توجد جلسات بعد.</p> : (
        <div className="space-y-2">
          {sessions.map((s) => (
            <Card key={s.id} className="!p-3">
              <div className="flex justify-between text-sm"><span>{fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>{dur(s.focusSeconds / 60)}</b></div>
              {s.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-stone-600 dark:text-stone-400">{s.notes}</p>}
            </Card>
          ))}
        </div>
      )}

      <LinkFilesModal open={linkOpen} onClose={() => setLinkOpen(false)} subjectId={lesson.subjectId} lessonId={lesson.id} />
      <Modal open={!!revDate} onClose={() => setRevDate(null)} title={revDate?.r ? 'تغيير موعد المراجعة' : 'موعد مراجعة جديد'}
        footer={<>
          {revDate?.r && <Button variant="danger" onClick={async () => { await db.reviews.delete(revDate.r!.id); setRevDate(null) }}><Trash2 size={16} /></Button>}
          <Button className="flex-1" onClick={async () => {
            if (!revDate) return
            if (revDate.r) await db.reviews.update(revDate.r.id, { dueDate: revDate.date })
            else await addManualReview(lesson, revDate.date)
            setRevDate(null); toast('تم الحفظ')
          }}>حفظ</Button>
        </>}>
        <div className="mb-3 flex flex-wrap gap-2">
          {[1, 3, 7, 14, 30].map((d) => <Badge key={d} className={cx('cursor-pointer px-3 py-1 text-sm', revDate?.date === addDays(today(), d) ? 'bg-brand-600 text-white' : 'bg-stone-100 dark:bg-white/10')}><button onClick={() => revDate && setRevDate({ ...revDate, date: addDays(today(), d) })}>بعد {num(d)} {d === 1 ? 'يوم' : d <= 10 ? 'أيام' : 'يومًا'}</button></Badge>)}
        </div>
        <Input type="date" value={revDate?.date || ''} onChange={(e) => revDate && setRevDate({ ...revDate, date: e.target.value })} />
      </Modal>
    </div>
  )
}

function LinkFilesModal({ open, onClose, subjectId, lessonId }: { open: boolean; onClose: () => void; subjectId: string; lessonId: string }) {
  const files = useLiveQuery(() => db.files.where('subjectId').equals(subjectId).filter(alive).toArray(), [subjectId])
  const toggle = async (fid: string, on: boolean) => {
    const f = await db.files.get(fid)
    if (!f) return
    await db.files.update(fid, { lessonIds: on ? [...new Set([...f.lessonIds, lessonId])] : f.lessonIds.filter((x) => x !== lessonId) })
  }
  return (
    <Modal open={open} onClose={onClose} title="ربط ملفات من مكتبة المادة" footer={<Button className="flex-1" onClick={onClose}>تم</Button>}>
      {!files?.length && <p className="text-sm text-stone-500">لا توجد ملفات في مكتبة هذه المادة بعد.</p>}
      <div className="space-y-1">
        {files?.map((f) => {
          const on = f.lessonIds.includes(lessonId)
          return (
            <label key={f.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-stone-100 dark:hover:bg-white/5">
              <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={on} onChange={(e) => toggle(f.id, e.target.checked)} />
              <span>{fileIcon(f)}</span><span className="flex-1 truncate">{f.name}</span>
            </label>
          )
        })}
      </div>
    </Modal>
  )
}
