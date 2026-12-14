import { useEffect, useState } from 'react'
import { db, uid, type Subject, type LessonType } from '../db/db'
import { Button, Chips, Field, Input, Modal, Textarea, cx, toast } from './ui'
import { COLORS, ICONS, TEMPLATES, type Template } from '../lib/templates'
import { WEEKDAYS_SHORT, orderedWeekdays } from '../lib/dates'
import { saveRule } from '../lib/plan'

export default function SubjectForm({ open, onClose, subject, onCreated }: { open: boolean; onClose: () => void; subject?: Subject; onCreated?: (id: string) => void }) {
  const [step, setStep] = useState<'template' | 'form'>(subject ? 'form' : 'template')
  const [tpl, setTpl] = useState<Template | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('📘')
  const [color, setColor] = useState(COLORS[0])
  const [description, setDescription] = useState('')
  const [goal, setGoal] = useState('')
  const [dailyMinutes, setDaily] = useState(30)
  const [weeklyMinutes, setWeekly] = useState(0)
  const [days, setDays] = useState<number[]>([])
  const [start, setStart] = useState('18:00')
  const [customIv, setCustomIv] = useState('')
  const [lessonType, setLessonType] = useState<LessonType>('understand')

  useEffect(() => {
    if (!open) return
    setStep(subject ? 'form' : 'template')
    setTpl(null)
    setName(subject?.name || '')
    setIcon(subject?.icon || '📘')
    setColor(subject?.color || COLORS[Math.floor(Math.random() * COLORS.length)])
    setDescription(subject?.description || '')
    setGoal(subject?.goal || '')
    setDaily(subject?.dailyMinutes ?? 30)
    setWeekly(subject?.weeklyMinutes ?? 0)
    setCustomIv(subject?.reviewIntervals?.join('، ') || '')
    setDays([])
  }, [open, subject])

  const applyTpl = (t: Template | null) => {
    setTpl(t)
    if (t) {
      setName(t.name); setIcon(t.icon); setColor(t.color); setDescription(t.description); setGoal(t.goal); setLessonType(t.type)
    }
    setStep('form')
  }

  const save = async () => {
    if (!name.trim()) return toast('اكتب اسم المادة')
    const iv = customIv.trim() ? customIv.split(/[,،\s]+/).map((x) => parseInt(x.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))).filter((n) => n > 0) : null
    if (subject) {
      await db.subjects.update(subject.id, { name: name.trim(), icon, color, description, goal, dailyMinutes, weeklyMinutes, reviewIntervals: iv?.length ? iv : null })
      toast('تم الحفظ')
      onClose()
      return
    }
    const id = uid()
    const order = await db.subjects.count()
    await db.subjects.add({ id, name: name.trim(), icon, color, description, goal, dailyMinutes, weeklyMinutes, reviewIntervals: iv?.length ? iv : null, lessonType, order, archived: 0, createdAt: Date.now() })
    if (tpl) {
      let uo = 0
      for (const u of tpl.units) {
        const unitId = uid()
        await db.units.add({ id: unitId, subjectId: id, title: u.title, order: uo++ })
        await db.lessons.bulkAdd(u.lessons.map((title, i) => ({ id: uid(), subjectId: id, unitId, title, type: lessonType, status: 'not_started' as const, progress: 0, understanding: 0, notes: '', order: i, createdAt: Date.now() })))
      }
    } else {
      await db.units.add({ id: uid(), subjectId: id, title: 'الوحدة الأولى', order: 0 })
    }
    for (const wd of days) await saveRule({ id: uid(), subjectId: id, weekday: wd, start, duration: dailyMinutes || 30, active: 1 })
    toast('أُضيفت المادة ✓')
    onClose()
    onCreated?.(id)
  }

  return (
    <Modal open={open} onClose={onClose} title={subject ? 'تعديل المادة' : step === 'template' ? 'مادة جديدة' : 'بيانات المادة'}
      footer={step === 'form' ? <Button className="flex-1" onClick={save}>{subject ? 'حفظ' : 'إضافة المادة'}</Button> : undefined}>
      {step === 'template' ? (
        <div className="space-y-2">
          <button onClick={() => applyTpl(null)} className="flex w-full items-center gap-3 rounded-xl bg-brand-50 p-3 text-start ring-1 ring-brand-200 dark:bg-brand-900/30 dark:ring-brand-800">
            <span className="text-2xl">✨</span>
            <div><div className="font-semibold">مادة فارغة</div><div className="text-xs text-stone-500">أنشئ الوحدات والدروس بنفسك</div></div>
          </button>
          <div className="pt-2 text-sm text-stone-500">أو ابدأ من قالب جاهز (يمكنك تعديله لاحقًا):</div>
          {TEMPLATES.map((t) => (
            <button key={t.key} onClick={() => applyTpl(t)} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-start ring-1 ring-stone-200 dark:bg-ink-900 dark:ring-white/10">
              <span className="text-2xl">{t.icon}</span>
              <div className="flex-1">
                <div className="font-semibold">{t.name}</div>
                <div className="text-xs text-stone-500">{t.units.length} وحدات · {t.units.reduce((a, u) => a + u.lessons.length, 0)} درسًا</div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div>
          <Field label="اسم المادة"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: اللغة الإنجليزية" autoFocus={!subject} /></Field>
          <Field label="الأيقونة">
            <div className="flex flex-wrap gap-1">
              {ICONS.map((i) => <button key={i} type="button" onClick={() => setIcon(i)} className={cx('h-10 w-10 rounded-lg text-xl', icon === i ? 'bg-brand-100 ring-2 ring-brand-500 dark:bg-brand-900' : 'bg-white dark:bg-ink-900')}>{i}</button>)}
            </div>
          </Field>
          <Field label="اللون">
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={cx('h-8 w-8 rounded-full', color === c && 'ring-2 ring-offset-2 ring-stone-500 dark:ring-offset-ink-800')} style={{ background: c }} />)}
            </div>
          </Field>
          <Field label="وصف المادة"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Field label="الهدف من دراستها"><Textarea rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الوقت اليومي (دقيقة)"><Input type="number" min={0} step={5} value={dailyMinutes} onChange={(e) => setDaily(+e.target.value)} /></Field>
            <Field label="الهدف الأسبوعي (دقيقة)" hint="اختياري"><Input type="number" min={0} step={15} value={weeklyMinutes} onChange={(e) => setWeekly(+e.target.value)} /></Field>
          </div>
          {!subject && (
            <div className="mb-3 rounded-xl bg-white p-3 ring-1 ring-stone-200 dark:bg-ink-900 dark:ring-white/10">
              <div className="mb-2 text-sm font-medium">أيام المذاكرة (تُضاف إلى الجدول)</div>
              <Chips multi options={orderedWeekdays().map((d) => ({ value: d, label: WEEKDAYS_SHORT[d] }))} value={days} onChange={(d) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} />
              {days.length > 0 && (
                <div className="mt-3 flex items-center gap-2 text-sm">
                  <span>الساعة</span>
                  <Input type="time" className="!w-32" value={start} onChange={(e) => setStart(e.target.value)} />
                  <span className="text-stone-500">لمدة {dailyMinutes || 30} دقيقة</span>
                </div>
              )}
              <div className="mt-2 text-xs text-stone-500">يمكنك تخصيص وقت مختلف لكل يوم لاحقًا من صفحة الجدول.</div>
            </div>
          )}
          {!subject && tpl === null && (
            <Field group label="نوع الدروس الغالب">
              <Chips options={[{ value: 'understand' as LessonType, label: 'فهم' }, { value: 'memorize' as LessonType, label: 'حفظ' }, { value: 'practice' as LessonType, label: 'تطبيق' }]} value={lessonType} onChange={setLessonType} />
            </Field>
          )}
          <Field label="فترات المراجعة بالأيام (اختياري)" hint="مثال: 1، 3، 7، 14، 30 — اتركه فارغًا لاستخدام الإعداد الافتراضي حسب نوع الدرس.">
            <Input value={customIv} onChange={(e) => setCustomIv(e.target.value)} placeholder="1، 7، 30" />
          </Field>
        </div>
      )}
    </Modal>
  )
}
